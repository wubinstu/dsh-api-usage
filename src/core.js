export const REFRESH_INTERVAL_MS = 60_000;
export const REQUEST_TIMEOUT_MS = 8_000;

export const PROVIDERS = Object.freeze({
  deepseek: Object.freeze({
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    envKeys: Object.freeze(['DEEPSEEK_API_KEY', 'DSHA_DEEPSEEK_OFFICIAL_API_KEY']),
  }),
  stepfun: Object.freeze({
    id: 'stepfun',
    name: 'StepFun',
    baseUrl: 'https://api.stepfun.com',
    envKeys: Object.freeze(['STEPFUN_API_KEY', 'STEP_API_KEY']),
  }),
  'opencode-go': Object.freeze({
    id: 'opencode-go',
    name: 'OpenCode Go',
    baseUrl: 'https://opencode.ai',
    envKeys: Object.freeze(['OPENCODE_GO_API_KEY']),
  }),
  glm: Object.freeze({
    id: 'glm',
    name: 'GLM',
    baseUrl: 'https://open.bigmodel.cn',
    envKeys: Object.freeze([
      'ZAI_CODING_CN_API_KEY',
      'ZAI_CODING_API_KEY',
      'ZHIPU_API_KEY',
      'ZAI_API_KEY',
      'GLM_API_KEY',
    ]),
  }),
});

// DeepSeek 官方定价页：高峰为北京时间周一至周五 09:00–12:00、14:00–18:00，
// 中国法定节假日与周末全天为低谷。节假日表按国务院办公厅通知维护。
// 来源：https://api-docs.deepseek.com/zh-cn/quick_start/pricing
const CN_HOLIDAY_RANGES = Object.freeze({
  2026: Object.freeze([
    ['2026-01-01', '2026-01-03'],
    ['2026-02-15', '2026-02-23'],
    ['2026-04-04', '2026-04-06'],
    ['2026-05-01', '2026-05-05'],
    ['2026-06-19', '2026-06-21'],
    ['2026-09-25', '2026-09-27'],
    ['2026-10-01', '2026-10-07'],
  ]),
  2027: Object.freeze([
    ['2027-01-01', '2027-01-03'],
    ['2027-02-05', '2027-02-13'],
    ['2027-04-03', '2027-04-05'],
    ['2027-05-01', '2027-05-05'],
    ['2027-06-09', '2027-06-09'],
    ['2027-09-15', '2027-09-15'],
    ['2027-10-01', '2027-10-07'],
  ]),
});

function beijingParts(timestamp) {
  const shifted = new Date(timestamp + 8 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  return {
    year,
    month,
    day,
    weekday: shifted.getUTCDay(),
    minuteOfDay: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
    ymd: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

export function isCnHoliday(ymd) {
  const ranges = CN_HOLIDAY_RANGES[Number(String(ymd).slice(0, 4))];
  return Array.isArray(ranges) && ranges.some(([from, to]) => ymd >= from && ymd <= to);
}

export function isDeepSeekPeakTime(timestamp = Date.now()) {
  const parts = beijingParts(timestamp);
  if (parts.weekday === 0 || parts.weekday === 6 || isCnHoliday(parts.ymd)) return false;
  return (parts.minuteOfDay >= 9 * 60 && parts.minuteOfDay < 12 * 60)
    || (parts.minuteOfDay >= 14 * 60 && parts.minuteOfDay < 18 * 60);
}

// StepFun 官方现行规则（北京时间）：周一至周五 09:00–12:00、14:00–18:00 为高峰，
// 其余时间为低谷。官方规则按周一至周五定义，未将法定节假日单列为低谷。
// 来源：https://platform.stepfun.com/docs/zh/step-plan/pricing
export function isStepFunPeakTime(timestamp = Date.now()) {
  const parts = beijingParts(timestamp);
  if (parts.weekday === 0 || parts.weekday === 6) return false;
  return (parts.minuteOfDay >= 9 * 60 && parts.minuteOfDay < 12 * 60)
    || (parts.minuteOfDay >= 14 * 60 && parts.minuteOfDay < 18 * 60);
}

export function getDeepSeekPeriod(timestamp = Date.now()) {
  const parts = beijingParts(timestamp);
  const calendarKnown = Array.isArray(CN_HOLIDAY_RANGES[parts.year]);
  if (!calendarKnown) {
    return {
      kind: 'unknown',
      label: '时段未知',
      nextKind: 'unknown',
      nextLabel: '时段未知',
      nextAt: null,
      remainingMs: null,
      reason: 'calendar-unknown',
      timeZone: 'Asia/Shanghai',
      calendarKnown: false,
    };
  }
  const peak = isDeepSeekPeakTime(timestamp);
  const reason = isCnHoliday(parts.ymd) ? 'holiday' : parts.weekday === 0 || parts.weekday === 6 ? 'weekend' : null;
  const label = peak ? '高峰' : '低谷';
  const nextLabel = peak ? '低谷' : '高峰';
  let nextAt = null;
  let nextCalendarKnown = true;

  // 峰谷只可能在北京时间 00:00 / 09:00 / 12:00 / 14:00 / 18:00 切换。
  // 逐个候选点检查，避免每分钟轮询，也能覆盖春节等超长假期。
  for (let offset = 0; offset <= 16 && nextAt === null && nextCalendarKnown; offset += 1) {
    const dayStart = Date.UTC(parts.year, parts.month - 1, parts.day + offset);
    for (const hour of [0, 9, 12, 14, 18]) {
      const candidate = dayStart + hour * 60 * 60 * 1000 - 8 * 60 * 60 * 1000;
      if (candidate <= timestamp) continue;
      if (!Array.isArray(CN_HOLIDAY_RANGES[beijingParts(candidate).year])) {
        nextCalendarKnown = false;
        break;
      }
      if (isDeepSeekPeakTime(candidate) !== peak) {
        nextAt = candidate;
        break;
      }
    }
  }

  return {
    kind: peak ? 'peak' : 'off-peak',
    label,
    nextKind: peak ? 'off-peak' : 'peak',
    nextLabel,
    nextAt,
    remainingMs: nextAt === null ? null : nextAt - timestamp,
    reason,
    timeZone: 'Asia/Shanghai',
    calendarKnown: true,
    nextCalendarKnown,
  };
}

export function getStepFunPeriod(timestamp = Date.now()) {
  const parts = beijingParts(timestamp);
  const peak = isStepFunPeakTime(timestamp);
  const reason = parts.weekday === 0 || parts.weekday === 6 ? 'weekend' : null;
  const label = peak ? '高峰' : '低谷';
  const nextLabel = peak ? '低谷' : '高峰';
  let nextAt = null;

  // StepFun 没有需要校正的节假日日历，候选切换点只需检查 00/09/12/14/18 点。
  // 周末跨越最多三天，循环 16 天足以覆盖所有常规情况。
  for (let offset = 0; offset <= 16 && nextAt === null; offset += 1) {
    const dayStart = Date.UTC(parts.year, parts.month - 1, parts.day + offset);
    for (const hour of [0, 9, 12, 14, 18]) {
      const candidate = dayStart + hour * 60 * 60 * 1000 - 8 * 60 * 60 * 1000;
      if (candidate <= timestamp) continue;
      if (isStepFunPeakTime(candidate) !== peak) {
        nextAt = candidate;
        break;
      }
    }
  }

  return {
    kind: peak ? 'peak' : 'off-peak',
    label,
    nextKind: peak ? 'off-peak' : 'peak',
    nextLabel,
    nextAt,
    remainingMs: nextAt === null ? null : nextAt - timestamp,
    reason,
    timeZone: 'Asia/Shanghai',
    calendarKnown: true,
    nextCalendarKnown: true,
  };
}

// GLM Coding Plan 官方规则（北京时间）：周一至周五 14:00–18:00 为高峰，
// 其余时间为低谷。规则按周一至周五表述，不套用中国法定节假日例外。
// 来源：https://docs.bigmodel.cn/cn/coding-plan/overview
export function isGlmPeakTime(timestamp = Date.now()) {
  const parts = beijingParts(timestamp);
  if (parts.weekday === 0 || parts.weekday === 6) return false;
  return parts.minuteOfDay >= 14 * 60 && parts.minuteOfDay < 18 * 60;
}

export function getGlmPeriod(timestamp = Date.now()) {
  const parts = beijingParts(timestamp);
  const peak = isGlmPeakTime(timestamp);
  const reason = parts.weekday === 0 || parts.weekday === 6 ? 'weekend' : null;
  const label = peak ? '高峰' : '低谷';
  const nextLabel = peak ? '低谷' : '高峰';
  let nextAt = null;

  for (let offset = 0; offset <= 16 && nextAt === null; offset += 1) {
    const dayStart = Date.UTC(parts.year, parts.month - 1, parts.day + offset);
    for (const hour of [0, 14, 18]) {
      const candidate = dayStart + hour * 60 * 60 * 1000 - 8 * 60 * 60 * 1000;
      if (candidate <= timestamp) continue;
      if (isGlmPeakTime(candidate) !== peak) {
        nextAt = candidate;
        break;
      }
    }
  }

  return {
    kind: peak ? 'peak' : 'off-peak',
    label,
    nextKind: peak ? 'off-peak' : 'peak',
    nextLabel,
    nextAt,
    remainingMs: nextAt === null ? null : nextAt - timestamp,
    reason,
    timeZone: 'Asia/Shanghai',
    calendarKnown: true,
    nextCalendarKnown: true,
  };
}

export function numberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function percentOrNull(value) {
  const number = numberOrNull(value);
  return number !== null && number >= 0 && number <= 100 ? number : null;
}

export function timestampOrNull(value) {
  const number = numberOrNull(value);
  return number !== null && Number.isSafeInteger(number) && number > 0 ? number : null;
}

// 自定义 provider 的响应可能使用毫秒时间戳、秒时间戳或 ISO 日期字符串。
export function timestampValue(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null;
    const milliseconds = value < 1e12 ? value * 1000 : value;
    return Number.isSafeInteger(Math.round(milliseconds)) ? Math.round(milliseconds) : null;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^\d+(?:\.\d+)?$/.test(text)) return timestampValue(Number(text));
    const parsed = Date.parse(text);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function parseDeepSeekBalance(json, preferredCurrency = 'CNY') {
  const infos = json?.balance_infos;
  if (!Array.isArray(infos)) return null;
  const usable = infos
    .map((info) => ({ info, total: numberOrNull(info?.total_balance) }))
    .filter((entry) => entry.total !== null);
  if (usable.length === 0) return null;
  const preferred = usable.find((entry) => String(entry.info?.currency || '').toUpperCase() === preferredCurrency);
  const positive = usable.find((entry) => entry.total > 0);
  const selected = preferred || positive || usable[0];
  const info = selected.info;
  const topup = numberOrNull(info?.topped_up_balance ?? info?.total_topped_up);
  const grant = numberOrNull(info?.granted_balance ?? info?.total_granted);
  return {
    total: selected.total,
    currency: info?.currency || preferredCurrency,
    available: selected.total,
    used: topup !== null && grant !== null ? Math.max(0, topup + grant - selected.total) : null,
    topup,
    grant,
  };
}

export function parseStepfunBalance(json) {
  const total = numberOrNull(json?.balance);
  if (total === null) return null;
  return { total, currency: 'CNY', available: null, used: null };
}

function parseWindow(window) {
  const total = numberOrNull(window?.total);
  const remaining = numberOrNull(window?.remaining);
  const usedPercent = percentOrNull(window?.used_percent);
  const computedPercent = total !== null && remaining !== null && total > 0
    ? Math.min(100, Math.max(0, ((total - remaining) / total) * 100))
    : null;
  return {
    key: window?.id ?? window?.key,
    label: window?.label,
    family: window?.family,
    used: numberOrNull(window?.used),
    total,
    remaining,
    usedPercent: usedPercent ?? computedPercent,
    leftPercent: usedPercent !== null || computedPercent !== null
      ? 100 - (usedPercent ?? computedPercent)
      : null,
    resetsAt: timestampOrNull(window?.resets_at_ms ?? window?.reset_at_ms),
    supported: window?.supported !== false,
    limited: typeof window?.limited === 'boolean' ? window.limited : null,
  };
}

function parseBucket(bucket) {
  const total = numberOrNull(bucket?.total);
  const remaining = numberOrNull(bucket?.remaining);
  const computedUsed = total !== null && remaining !== null
    ? Math.max(0, total - remaining)
    : null;
  const usedPercent = percentOrNull(bucket?.used_percent);
  const computedPercent = total !== null && remaining !== null && total > 0
    ? Math.min(100, Math.max(0, ((total - remaining) / total) * 100))
    : null;
  return {
    type: bucket?.type,
    used: numberOrNull(bucket?.used) ?? computedUsed,
    total,
    remaining,
    usedPercent: usedPercent ?? computedPercent,
    leftPercent: usedPercent !== null || computedPercent !== null
      ? 100 - (usedPercent ?? computedPercent)
      : null,
    resetsAt: timestampOrNull(bucket?.resets_at_ms),
    expiresAt: timestampOrNull(bucket?.expires_at_ms),
  };
}

export function parseStepfunPlan(json) {
  if (!json || typeof json !== 'object' || json.schema_version !== 1 || json.scope !== 'personal_account' || !json.plan || typeof json.plan !== 'object') {
    return null;
  }
  const plan = json.plan;
  const quota = json.quota && typeof json.quota === 'object'
    ? json.quota
    : plan.quota && typeof plan.quota === 'object' ? plan.quota : {};
  const windows = Array.isArray(quota.windows) ? quota.windows : [];
  const buckets = Array.isArray(quota.credit_buckets) ? quota.credit_buckets : [];
  return {
    planState: plan.state === 'none' || plan.state === 'unavailable' ? plan.state : 'known',
    family: plan.family === 'coding' || plan.family === 'token' || plan.family === 'none' ? plan.family : 'unknown',
    planName: typeof plan.name === 'string' && plan.name ? plan.name : null,
    expiresAt: timestampOrNull(plan.subscription?.expires_at_ms ?? plan.expires_at_ms),
    quotaState: quota.state === 'partial' ? 'partial' : 'known',
    allowed: quota.allowed === true,
    reason: typeof quota.reason === 'string' && quota.reason ? quota.reason : null,
    windows: windows
      .filter((window) => ['five_hour', 'weekly'].includes(window?.id ?? window?.key))
      .map(parseWindow),
    buckets: buckets
      .filter((bucket) => ['subscription', 'topup'].includes(bucket?.type))
      .map(parseBucket),
    observedAt: timestampOrNull(json.observed_at_ms),
  };
}

function aggregateBuckets(buckets) {
  const usable = buckets.filter((bucket) => bucket.total !== null && bucket.total > 0);
  const total = usable.reduce((sum, bucket) => sum + bucket.total, 0);
  const hasAllRemaining = usable.length > 0 && usable.every((bucket) => bucket.remaining !== null);
  const remaining = hasAllRemaining ? usable.reduce((sum, bucket) => sum + bucket.remaining, 0) : null;
  const used = hasAllRemaining
    ? usable.reduce((sum, bucket) => sum + Math.max(0, bucket.total - bucket.remaining), 0)
    : null;
  let weightedPercent = 0;
  let weightedTotal = 0;
  for (const bucket of usable) {
    if (bucket.usedPercent === null) continue;
    weightedPercent += bucket.usedPercent * bucket.total;
    weightedTotal += bucket.total;
  }
  const hasAllPercents = usable.length > 0 && usable.every((bucket) => bucket.usedPercent !== null);
  const usedPercent = hasAllPercents && weightedTotal > 0
    ? weightedPercent / weightedTotal
    : used !== null && total > 0
      ? Math.min(100, Math.max(0, (used / total) * 100))
      : null;
  return {
    total: total > 0 ? total : null,
    remaining,
    used,
    usedPercent,
    leftPercent: usedPercent === null ? null : 100 - usedPercent,
  };
}

export function summarizeStepfunPlan(plan) {
  if (!plan) return { kind: 'unavailable', rows: [] };
  const base = {
    planName: plan.planName,
    expiresAt: plan.expiresAt,
    observedAt: plan.observedAt,
    quotaState: plan.quotaState,
    family: plan.family,
    reason: plan.reason,
  };
  if (plan.planState === 'none' || plan.family === 'none') return { ...base, kind: 'none', primary: null, rows: [] };
  if (plan.planState !== 'known' || plan.allowed !== true) return { ...base, kind: 'unavailable', primary: null, rows: [] };
  if (plan.family === 'coding') {
    const rows = plan.windows
      .filter((window) => window.supported)
      .map((window) => ({
        key: window.key,
        label: window.key === 'five_hour' ? '5 小时窗口' : window.key === 'weekly' ? '周窗口' : window.label,
        usedM: window.used === null ? null : window.used / 1e6,
        totalM: window.total === null ? null : window.total / 1e6,
        leftPercent: window.leftPercent,
        resetsAt: window.resetsAt,
        unlimited: window.limited === false,
      }));
    const primary = rows.find((row) => row.key === 'five_hour') || rows[0] || null;
    return {
      ...base,
      kind: 'active',
      rows,
      primary,
      usedM: primary?.usedM ?? null,
      totalM: primary?.totalM ?? null,
      leftPercent: primary?.leftPercent ?? null,
      unlimited: primary?.unlimited ?? false,
      fiveHourLeftPercent: rows.find((row) => row.key === 'five_hour')?.leftPercent ?? null,
      weeklyLeftPercent: rows.find((row) => row.key === 'weekly')?.leftPercent ?? null,
    };
  }
  if (plan.family === 'token') {
    const aggregate = aggregateBuckets(plan.buckets);
    const rows = plan.buckets.map((bucket) => ({
      key: bucket.type,
      label: bucket.type === 'subscription' ? '订阅额度' : '加油包额度',
      usedM: bucket.used === null ? null : bucket.used / 1e6,
      totalM: bucket.total === null ? null : bucket.total / 1e6,
      remainingM: bucket.remaining === null ? null : bucket.remaining / 1e6,
      leftPercent: bucket.leftPercent,
      resetsAt: bucket.resetsAt,
      expiresAt: bucket.expiresAt,
      unlimited: false,
    }));
    return {
      ...base,
      kind: 'active',
      rows,
      primary: rows[0] || null,
      usedM: aggregate.used === null ? null : aggregate.used / 1e6,
      totalM: aggregate.total === null ? null : aggregate.total / 1e6,
      remainingM: aggregate.remaining === null ? null : aggregate.remaining / 1e6,
      leftPercent: aggregate.leftPercent,
      unlimited: false,
      fiveHourLeftPercent: null,
      weeklyLeftPercent: null,
    };
  }
  return { ...base, kind: 'unavailable', rows: [] };
}

export function balanceLevel(value) {
  const amount = numberOrNull(value);
  if (amount === null) return 'na';
  if (amount > 50) return 'ok';
  if (amount > 10) return 'warn';
  return 'err';
}

export function planLevel(value) {
  const percent = percentOrNull(value);
  if (percent === null) return 'na';
  if (percent >= 30) return 'ok';
  if (percent >= 10) return 'warn';
  return 'err';
}

export function modelToPlatform(model) {
  const value = String(model || '').toLowerCase();
  if (value.startsWith('deepseek')) return 'deepseek';
  if (value.startsWith('step') || value.startsWith('stepfun')) return 'stepfun';
  if (value.startsWith('glm') || value.startsWith('chatglm')) return 'glm';
  return '';
}

const CURRENCY_SYMBOLS = Object.freeze({ CNY: '¥', JPY: '¥', USD: '$', EUR: '€', GBP: '£' });

export function formatMoney(value, currency = 'CNY') {
  const amount = numberOrNull(value);
  if (amount === null) return '—';
  const code = String(currency || 'CNY').toUpperCase();
  const symbol = CURRENCY_SYMBOLS[code] || `${code} `;
  return `${symbol}${amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatQuantity(value, unit = '') {
  const amount = numberOrNull(value);
  if (amount === null) return null;
  return `${amount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}${unit || ''}`;
}

export function formatPercent(value, digits = 0) {
  const percent = numberOrNull(value);
  if (percent === null) return '—';
  const precision = Math.min(2, Math.max(0, Math.trunc(Number(digits) || 0)));
  return `${percent.toFixed(precision)}%`;
}

// 读取响应中的点路径 / 方括号路径，例如 usage.monthly.percent 或 items[0].used。
export function readPath(data, path) {
  if (typeof path !== 'string' || !path.trim()) return undefined;
  const tokens = [];
  const tokenPattern = /[^.[\]]+|\[(?:"([^"]*)"|'([^']*)'|(\d+))\]/g;
  let match;
  while ((match = tokenPattern.exec(path.trim())) !== null) {
    const token = match[1] ?? match[2] ?? match[3] ?? match[0];
    if (token === undefined || token === '') return undefined;
    if (['__proto__', 'prototype', 'constructor'].includes(token)) return undefined;
    tokens.push(token);
  }
  if (tokens.length === 0) return undefined;
  let current = data;
  for (const token of tokens) {
    if (current === null || current === undefined) return undefined;
    if (typeof current !== 'object' && typeof current !== 'string') return undefined;
    current = current[token];
  }
  return current;
}

export function globMatch(pattern, value) {
  if (typeof pattern !== 'string' || !pattern) return false;
  const escaped = pattern
    .toLowerCase()
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  try {
    return new RegExp(`^${escaped}$`).test(String(value || '').toLowerCase());
  } catch {
    return false;
  }
}
