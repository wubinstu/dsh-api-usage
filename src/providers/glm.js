import { formatPercent, numberOrNull, percentOrNull, planLevel, timestampValue } from '../core.js';
import { errorMessage, fetchJson } from '../http.js';

export const GLM_QUOTA_URL = 'https://open.bigmodel.cn/api/monitor/usage/quota/limit';

const WINDOWS = Object.freeze([
  { key: 'five-hour', label: '5 小时', unit: 3, number: 5 },
  { key: 'weekly', label: '7 天', unit: 6, number: 1 },
]);

function clampPercent(value) {
  return Math.min(100, Math.max(0, value));
}

function displayDigits(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Number.isInteger(Number(number.toFixed(1))) ? 0 : 1;
}

function apiError(json) {
  if (!json || typeof json !== 'object') return '接口未返回数据';
  const code = numberOrNull(json.code);
  const failed = json.success === false || (code !== null && code !== 0 && code !== 200);
  if (!failed) return null;
  if (code === 1000 || code === 401) return '身份验证失败';
  return `接口返回错误${code !== null ? `（${code}）` : ''}`;
}

function usedPercentOf(row) {
  const direct = percentOrNull(row?.percentage ?? row?.usedPercent ?? row?.used_percent);
  if (direct !== null) return direct;
  // Zhipu quota rows use `usage` for the window total and `currentValue`
  // for the consumed amount; older payloads also expose `total`/`used`.
  const total = numberOrNull(row?.total ?? row?.totalValue ?? row?.total_value ?? row?.usage);
  const used = numberOrNull(row?.currentValue ?? row?.current_value ?? row?.used);
  const remaining = numberOrNull(row?.remaining ?? row?.left ?? row?.available);
  if (total === null || total <= 0) return null;
  if (used !== null) return clampPercent((used / total) * 100);
  if (remaining !== null) return clampPercent(((total - remaining) / total) * 100);
  return null;
}

function selectWindow(limits, spec) {
  const candidates = limits
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row && typeof row === 'object')
    .filter(({ row }) => ['TOKENS_LIMIT', 'CREDIT_LIMIT'].includes(String(row.type || '').toUpperCase()))
    .filter(({ row }) => numberOrNull(row.unit) === spec.unit);
  const pool = candidates.filter(({ row }) => numberOrNull(row.number) === spec.number);
  pool.sort((first, second) => {
    const firstKnown = usedPercentOf(first.row) !== null ? 1 : 0;
    const secondKnown = usedPercentOf(second.row) !== null ? 1 : 0;
    if (firstKnown !== secondKnown) return secondKnown - firstKnown;
    const firstType = String(first.row.type || '').toUpperCase() === 'TOKENS_LIMIT' ? 0 : 1;
    const secondType = String(second.row.type || '').toUpperCase() === 'TOKENS_LIMIT' ? 0 : 1;
    if (firstType !== secondType) return firstType - secondType;
    return first.index - second.index;
  });
  return pool[0]?.row || null;
}

export function parseGlmUsage(json) {
  const data = json?.data && typeof json.data === 'object' ? json.data : json;
  const limits = Array.isArray(data?.limits) ? data.limits : [];
  const rows = [];
  for (const spec of WINDOWS) {
    const row = selectWindow(limits, spec);
    if (!row) continue;
    const usedPercent = usedPercentOf(row);
    const leftPercent = usedPercent === null ? null : 100 - usedPercent;
    const resetsAt = timestampValue(row.nextResetTime ?? row.next_reset_time)
      ?? timestampValue(row.resetsAt ?? row.resetTime);
    rows.push({
      key: spec.key,
      label: spec.label,
      usedPercent,
      leftPercent,
      resetsAt,
    });
  }
  return rows.length > 0 ? rows : null;
}

function summaryFor(rows) {
  const fiveHour = rows.find((row) => row.key === 'five-hour');
  if (!fiveHour || fiveHour.leftPercent === null) {
    return [{ blockId: 'glm-five-hour', text: '5 小时剩 —', tone: 'na' }];
  }
  return [{
    blockId: 'glm-five-hour',
    text: `5 小时剩 ${formatPercent(fiveHour.leftPercent, displayDigits(fiveHour.leftPercent))}`,
    tone: planLevel(fiveHour.leftPercent),
  }];
}

export const glmProvider = {
  id: 'glm',
  name: 'GLM',
  order: 40,
  source: 'builtin',
  keys: ['ZAI_CODING_CN_API_KEY', 'ZAI_CODING_API_KEY', 'ZHIPU_API_KEY', 'ZAI_API_KEY', 'GLM_API_KEY'],
  requiresKey: true,
  matches: {
    providers: ['zai-coding-cn', 'zai-coding', 'zhipu', 'glm', 'bigmodel'],
    models: ['glm*', 'chatglm*'],
  },
  async query({ key, fetchImpl }) {
    if (!key) return { status: 'no-key', error: '未找到 API Key', notices: [], blocks: [], summary: [] };
    try {
      const json = await fetchJson(fetchImpl, GLM_QUOTA_URL, {
        headers: { Authorization: key },
      });
      const error = apiError(json);
      if (error) return { status: 'error', error, notices: [], blocks: [], summary: [] };
      const rows = parseGlmUsage(json);
      if (!rows || !rows.some((row) => row.usedPercent !== null)) {
        return { status: 'unavailable', error: '接口未返回用量数据', notices: [], blocks: [], summary: [] };
      }
      const blocks = rows.map((row) => ({
        id: `glm-${row.key}`,
        type: 'progress',
        label: row.label,
        usedPercent: row.usedPercent,
        leftPercent: row.leftPercent,
        primary: 'used',
        percentDigits: displayDigits(row.leftPercent),
        tone: planLevel(row.leftPercent),
        usedText: null,
        totalText: null,
        remainingText: null,
        resetsAt: row.resetsAt,
        expiresAt: null,
        unlimited: false,
        limited: false,
      }));
      blocks.push({ id: 'glm-period', type: 'period' });
      const resetRows = rows.filter((row) => row.resetsAt !== null);
      for (const row of resetRows) {
        blocks.push({
          id: `glm-${row.key}-reset`,
          type: 'time',
          label: resetRows.length > 1 ? `${row.label}重置` : '重置',
          timestamp: row.resetsAt,
          expiredText: '即将重置',
          tone: 'na',
        });
      }
      return {
        status: 'ok',
        error: null,
        notices: [],
        blocks,
        summary: summaryFor(rows),
      };
    } catch (error) {
      return { status: 'error', error: errorMessage(error), notices: [], blocks: [], summary: [] };
    }
  },
};
