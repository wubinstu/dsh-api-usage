import { readFileSync } from 'node:fs';
import {
  formatMoney,
  formatPercent,
  formatQuantity,
  numberOrNull,
  planLevel,
  readPath,
  timestampValue,
} from './core.js';
import { errorMessage, fetchJson } from './http.js';
import { BUILTIN_PROVIDERS } from './providers/index.js';

const BUILTIN_IDS = new Set(BUILTIN_PROVIDERS.flatMap((provider) => [
  provider.id,
  ...(provider.matches?.providers || []),
]).map((value) => String(value).toLowerCase()));
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const KEY_REF_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEADER_NAME_PATTERN = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
const LIMITED_STATUS_PATTERN = /^(rate[-_ ]?limited|limited|exhausted|blocked)$/i;
const REQUEST_TIMEOUT_MIN = 1000;
const REQUEST_TIMEOUT_MAX = 30_000;
const REQUEST_TIMEOUT_DEFAULT = 8_000;

class ConfigError extends Error {}

function fail(message) {
  throw new ConfigError(message);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function onlyKeys(object, allowed, label) {
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) fail(`${label} 存在未知字段 ${key}`);
  }
}

function nonEmptyString(value, label, maxLength = 200) {
  if (typeof value !== 'string' || value.trim() === '') fail(`${label} 必须是非空字符串`);
  const text = value.trim();
  if (text.length > maxLength) fail(`${label} 过长`);
  return text;
}

function optionalString(value, label, maxLength = 200) {
  if (value === undefined) return null;
  return nonEmptyString(value, label, maxLength);
}

function pathField(object, key, label, required = false) {
  if (object[key] === undefined) {
    if (required) fail(`${label}.${key} 必填`);
    return null;
  }
  return nonEmptyString(object[key], `${label}.${key}`, 256);
}

function finiteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${label} 必须是数字`);
  return value;
}

function scanTemplates(value, label, state) {
  if (typeof value === 'string') {
    const pattern = /\{\{([^{}]*)\}\}/g;
    let match;
    while ((match = pattern.exec(value)) !== null) {
      if (match[1] !== 'key') fail(`${label} 使用了不支持的模板变量 {{${match[1]}}}`);
      state.usesKey = true;
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => scanTemplates(item, `${label}[${index}]`, state));
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) scanTemplates(item, `${label}.${key}`, state);
  }
}

function renderTemplate(value, key, mode = 'raw') {
  if (typeof value === 'string') {
    const replacement = mode === 'url' ? encodeURIComponent(key || '') : (key || '');
    return value.replace(/\{\{key\}\}/g, () => replacement);
  }
  if (Array.isArray(value)) return value.map((item) => renderTemplate(item, key, mode));
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, renderTemplate(item, key, mode)]));
  }
  return value;
}

function validateUrl(url, label) {
  const candidate = url.replace(/\{\{key\}\}/g, 'key');
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    fail(`${label} 不是有效的 URL`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) fail(`${label} 仅支持 http/https`);
}

function validateHeaders(rawHeaders, label, state) {
  if (!isPlainObject(rawHeaders)) fail(`${label} 必须是对象`);
  const entries = Object.entries(rawHeaders);
  if (entries.length > 32) fail(`${label} 请求头过多`);
  const headers = {};
  for (const [name, value] of entries) {
    if (!HEADER_NAME_PATTERN.test(name)) fail(`${label} 存在无效的请求头名称`);
    if (!['string', 'number', 'boolean'].includes(typeof value)) fail(`${label}.${name} 必须是字符串、数字或布尔值`);
    const text = String(value);
    if (text.length > 8192) fail(`${label}.${name} 过长`);
    scanTemplates(text, `${label}.${name}`, state);
    headers[name] = text;
  }
  return headers;
}

function compileRequests(rawRequests, label, keys) {
  if (!isPlainObject(rawRequests)) fail(`${label}.requests 必须是对象`);
  const entries = Object.entries(rawRequests);
  if (entries.length === 0) fail(`${label}.requests 至少需要一个请求`);
  if (entries.length > 8) fail(`${label}.requests 最多 8 个请求`);
  const templateState = { usesKey: false };
  const requests = [];
  for (const [name, rawRequest] of entries) {
    const requestLabel = `${label}.requests.${name}`;
    if (!KEY_REF_PATTERN.test(name)) fail(`${label}.requests 的请求名称 "${name}" 无效`);
    if (!isPlainObject(rawRequest)) fail(`${requestLabel} 必须是对象`);
    onlyKeys(rawRequest, ['url', 'method', 'headers', 'body', 'auth', 'timeoutMs'], requestLabel);

    const url = nonEmptyString(rawRequest.url, `${requestLabel}.url`, 2048);
    scanTemplates(url, `${requestLabel}.url`, templateState);
    validateUrl(url, `${requestLabel}.url`);

    let method = 'GET';
    if (rawRequest.method !== undefined) {
      if (typeof rawRequest.method !== 'string') fail(`${requestLabel}.method 必须是字符串`);
      method = rawRequest.method.toUpperCase();
      if (!['GET', 'POST'].includes(method)) fail(`${requestLabel}.method 只能是 GET 或 POST`);
    }

    let auth = 'bearer';
    if (rawRequest.auth !== undefined) {
      if (typeof rawRequest.auth !== 'string') fail(`${requestLabel}.auth 只能是 bearer 或 none`);
      auth = rawRequest.auth.toLowerCase();
      if (!['bearer', 'none'].includes(auth)) fail(`${requestLabel}.auth 只能是 bearer 或 none`);
    }

    const headers = rawRequest.headers === undefined
      ? {}
      : validateHeaders(rawRequest.headers, `${requestLabel}.headers`, templateState);
    if (auth === 'bearer' && Object.keys(headers).some((name) => name.toLowerCase() === 'authorization')) {
      fail(`${requestLabel} 使用 auth: bearer 时不要同时设置 Authorization 请求头`);
    }

    if (rawRequest.body !== undefined) {
      if (method === 'GET') fail(`${requestLabel} 使用 GET 时不能设置 body`);
      scanTemplates(rawRequest.body, `${requestLabel}.body`, templateState);
    }

    let timeoutMs = REQUEST_TIMEOUT_DEFAULT;
    if (rawRequest.timeoutMs !== undefined) {
      const timeout = finiteNumber(rawRequest.timeoutMs, `${requestLabel}.timeoutMs`);
      if (timeout < REQUEST_TIMEOUT_MIN || timeout > REQUEST_TIMEOUT_MAX) {
        fail(`${requestLabel}.timeoutMs 必须在 ${REQUEST_TIMEOUT_MIN}–${REQUEST_TIMEOUT_MAX} 之间`);
      }
      timeoutMs = Math.trunc(timeout);
    }

    requests.push({
      name,
      url,
      method,
      auth,
      headers,
      body: rawRequest.body,
      timeoutMs,
    });
  }
  if (templateState.usesKey && keys.length === 0) fail(`${label} 使用了 {{key}} 但未配置 keys`);
  for (const request of requests) {
    if (request.auth === 'bearer' && keys.length === 0) fail(`${label} 请求 ${request.name} 需要 API Key，但未配置 keys`);
  }
  return {
    requests,
    requiresKey: templateState.usesKey || requests.some((request) => request.auth === 'bearer'),
  };
}

function compileBalanceBlock(rawBlock, id, label) {
  onlyKeys(rawBlock, ['id', 'type', 'label', 'amount', 'currency', 'unit', 'warnBelow', 'errorBelow'], label);
  const blockLabel = rawBlock.label === undefined ? '账户余额' : nonEmptyString(rawBlock.label, `${label}.label`, 60);
  const amount = pathField(rawBlock, 'amount', label, true);
  let currency = null;
  if (rawBlock.currency !== undefined) {
    const text = nonEmptyString(rawBlock.currency, `${label}.currency`, 8);
    if (!/^[A-Za-z]{3}$/.test(text)) fail(`${label}.currency 必须是 3 位货币代码`);
    currency = text.toUpperCase();
  }
  const unit = optionalString(rawBlock.unit, `${label}.unit`, 16);
  if (currency && unit) fail(`${label} 的 currency 与 unit 不能同时设置`);
  let warnBelow = null;
  if (rawBlock.warnBelow !== undefined) warnBelow = finiteNumber(rawBlock.warnBelow, `${label}.warnBelow`);
  let errorBelow = null;
  if (rawBlock.errorBelow !== undefined) errorBelow = finiteNumber(rawBlock.errorBelow, `${label}.errorBelow`);
  if (warnBelow !== null && errorBelow !== null && errorBelow > warnBelow) {
    fail(`${label} 的 errorBelow 不能大于 warnBelow`);
  }
  return { id, type: 'balance', label: blockLabel, amount, currency, unit, warnBelow, errorBelow };
}

function compileProgressBlock(rawBlock, id, label) {
  onlyKeys(rawBlock, [
    'id', 'type', 'label', 'usedPercent', 'leftPercent', 'percentScale', 'percentDigits',
    'primary', 'used', 'total', 'remaining', 'divisor', 'unit', 'resetsAt', 'expiresAt',
    'status', 'limited', 'unlimited',
  ], label);
  const blockLabel = nonEmptyString(rawBlock.label, `${label}.label`, 60);
  const usedPercent = pathField(rawBlock, 'usedPercent', label);
  const leftPercent = pathField(rawBlock, 'leftPercent', label);
  if (usedPercent && leftPercent) fail(`${label} 不能同时设置 usedPercent 与 leftPercent`);
  const used = pathField(rawBlock, 'used', label);
  const total = pathField(rawBlock, 'total', label);
  const remaining = pathField(rawBlock, 'remaining', label);
  if (!usedPercent && !leftPercent && (!used || !total)) {
    fail(`${label} 需要 usedPercent 或 leftPercent；也可以同时提供 used 与 total 自动计算百分比`);
  }
  let percentScale = 1;
  if (rawBlock.percentScale !== undefined) {
    percentScale = finiteNumber(rawBlock.percentScale, `${label}.percentScale`);
    if (percentScale <= 0) fail(`${label}.percentScale 必须大于 0`);
  }
  let percentDigits = 0;
  if (rawBlock.percentDigits !== undefined) {
    if (!Number.isInteger(rawBlock.percentDigits) || rawBlock.percentDigits < 0 || rawBlock.percentDigits > 2) {
      fail(`${label}.percentDigits 只能是 0、1 或 2`);
    }
    percentDigits = rawBlock.percentDigits;
  }
  let primary = leftPercent ? 'left' : 'used';
  if (rawBlock.primary !== undefined) {
    if (rawBlock.primary !== 'used' && rawBlock.primary !== 'left') fail(`${label}.primary 只能是 used 或 left`);
    primary = rawBlock.primary;
  }
  let divisor = 1;
  if (rawBlock.divisor !== undefined) {
    divisor = finiteNumber(rawBlock.divisor, `${label}.divisor`);
    if (divisor <= 0) fail(`${label}.divisor 必须大于 0`);
  }
  const unit = optionalString(rawBlock.unit, `${label}.unit`, 16);
  const resetsAt = pathField(rawBlock, 'resetsAt', label);
  const expiresAt = pathField(rawBlock, 'expiresAt', label);
  const status = pathField(rawBlock, 'status', label);
  const limited = pathField(rawBlock, 'limited', label);
  const unlimited = pathField(rawBlock, 'unlimited', label);
  return {
    id,
    type: 'progress',
    label: blockLabel,
    usedPercent,
    leftPercent,
    percentScale,
    percentDigits,
    primary,
    used,
    total,
    remaining,
    divisor,
    unit,
    resetsAt,
    expiresAt,
    status,
    limited,
    unlimited,
  };
}

function compileTextBlock(rawBlock, id, label) {
  onlyKeys(rawBlock, ['id', 'type', 'label', 'value', 'format', 'tone'], label);
  const blockLabel = nonEmptyString(rawBlock.label, `${label}.label`, 60);
  const value = pathField(rawBlock, 'value', label, true);
  let format = 'text';
  if (rawBlock.format !== undefined) {
    if (!['text', 'date', 'datetime'].includes(rawBlock.format)) fail(`${label}.format 只能是 text、date 或 datetime`);
    format = rawBlock.format;
  }
  let tone = 'na';
  if (rawBlock.tone !== undefined) {
    if (!['ok', 'warn', 'err', 'na'].includes(rawBlock.tone)) fail(`${label}.tone 只能是 ok、warn、err 或 na`);
    tone = rawBlock.tone;
  }
  return { id, type: 'text', label: blockLabel, value, format, tone };
}

function compileBlocks(rawBlocks, label) {
  if (!Array.isArray(rawBlocks) || rawBlocks.length === 0) fail(`${label}.blocks 必须是非空数组`);
  if (rawBlocks.length > 24) fail(`${label}.blocks 最多 24 个`);
  const blocks = [];
  const ids = new Set();
  rawBlocks.forEach((rawBlock, index) => {
    const blockLabel = `${label}.blocks[${index}]`;
    if (!isPlainObject(rawBlock)) fail(`${blockLabel} 必须是对象`);
    if (!['balance', 'progress', 'text'].includes(rawBlock.type)) {
      fail(`${blockLabel}.type 只能是 balance、progress 或 text`);
    }
    let id;
    if (rawBlock.id === undefined) id = `block-${index + 1}`;
    else {
      id = nonEmptyString(rawBlock.id, `${blockLabel}.id`, 48);
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(id)) fail(`${blockLabel}.id 无效`);
    }
    if (ids.has(id)) fail(`${label}.blocks 中存在重复 id：${id}`);
    ids.add(id);
    if (rawBlock.type === 'balance') blocks.push(compileBalanceBlock(rawBlock, id, blockLabel));
    else if (rawBlock.type === 'progress') blocks.push(compileProgressBlock(rawBlock, id, blockLabel));
    else blocks.push(compileTextBlock(rawBlock, id, blockLabel));
  });
  return blocks;
}

function compilePill(rawPill, blocks, label) {
  if (rawPill === undefined) return null;
  if (!isPlainObject(rawPill)) fail(`${label}.pill 必须是对象`);
  onlyKeys(rawPill, ['block', 'type', 'prefix'], `${label}.pill`);
  let prefix = '';
  if (rawPill.prefix !== undefined) {
    if (typeof rawPill.prefix !== 'string' || rawPill.prefix.length > 12) fail(`${label}.pill.prefix 必须是不超过 12 个字符的字符串`);
    prefix = rawPill.prefix;
  }
  let target;
  if (rawPill.block !== undefined) {
    const blockId = nonEmptyString(rawPill.block, `${label}.pill.block`, 48);
    target = blocks.find((block) => block.id === blockId);
    if (!target) fail(`${label}.pill.block 引用了不存在的 block：${blockId}`);
  } else {
    target = blocks.find((block) => block.type === 'balance')
      || blocks.find((block) => block.type === 'progress')
      || blocks[0];
  }
  let type = rawPill.type;
  if (type !== undefined && !['balance', 'left-percent', 'used-percent', 'text'].includes(type)) {
    fail(`${label}.pill.type 只能是 balance、left-percent、used-percent 或 text`);
  }
  if (!type) {
    if (target.type === 'balance') type = 'balance';
    else if (target.type === 'progress') type = target.primary === 'left' ? 'left-percent' : 'used-percent';
    else type = 'text';
  }
  if (target.type === 'balance' && type !== 'balance') fail(`${label}.pill.type 与所引用 block 类型不匹配`);
  if (target.type === 'progress' && !['left-percent', 'used-percent'].includes(type)) {
    fail(`${label}.pill.type 与所引用 block 类型不匹配`);
  }
  if (target.type === 'text' && type !== 'text') fail(`${label}.pill.type 与所引用 block 类型不匹配`);
  return { blockId: target.id, type, prefix };
}

function compileProvider(rawProvider, index, seenIds) {
  const label = `providers[${index}]`;
  if (!isPlainObject(rawProvider)) fail('必须是对象');
  onlyKeys(rawProvider, ['id', 'name', 'order', 'match', 'keys', 'requests', 'blocks', 'pill'], label);

  const id = nonEmptyString(rawProvider.id, `${label}.id`, 48);
  if (!ID_PATTERN.test(id)) fail(`${label}.id 只能包含小写字母、数字、- 和 _，且以字母或数字开头`);
  if (BUILTIN_IDS.has(id)) fail(`${label}.id "${id}" 与内置 provider 或别名冲突`);
  if (seenIds.has(id)) fail(`${label}.id "${id}" 重复`);
  const name = nonEmptyString(rawProvider.name, `${label}.name`, 80);

  let order = 50;
  if (rawProvider.order !== undefined) {
    order = finiteNumber(rawProvider.order, `${label}.order`);
  }

  let matchProviders = [];
  let matchModels = [];
  if (rawProvider.match !== undefined) {
    if (!isPlainObject(rawProvider.match)) fail(`${label}.match 必须是对象`);
    onlyKeys(rawProvider.match, ['providers', 'models'], `${label}.match`);
    if (rawProvider.match.providers !== undefined) {
      if (!Array.isArray(rawProvider.match.providers) || rawProvider.match.providers.length > 20) {
        fail(`${label}.match.providers 必须是最多 20 项的数组`);
      }
      matchProviders = rawProvider.match.providers.map((item, itemIndex) => {
        const value = nonEmptyString(item, `${label}.match.providers[${itemIndex}]`, 64);
        if (/\s/.test(value)) fail(`${label}.match.providers[${itemIndex}] 不能包含空白字符`);
        return value;
      });
    }
    if (rawProvider.match.models !== undefined) {
      if (!Array.isArray(rawProvider.match.models) || rawProvider.match.models.length > 30) {
        fail(`${label}.match.models 必须是最多 30 项的数组`);
      }
      matchModels = rawProvider.match.models.map((item, itemIndex) => nonEmptyString(item, `${label}.match.models[${itemIndex}]`, 128));
    }
  }

  let keys = [];
  if (rawProvider.keys !== undefined) {
    if (!Array.isArray(rawProvider.keys) || rawProvider.keys.length > 10) {
      fail(`${label}.keys 必须是最多 10 项的数组`);
    }
    keys = rawProvider.keys.map((item, itemIndex) => {
      const value = nonEmptyString(item, `${label}.keys[${itemIndex}]`, 128);
      if (!KEY_REF_PATTERN.test(value)) fail(`${label}.keys[${itemIndex}] 不是有效的凭据引用名`);
      return value;
    });
  }
  keys = [...new Set(keys)];

  const { requests, requiresKey } = compileRequests(rawProvider.requests, label, keys);
  const blocks = compileBlocks(rawProvider.blocks, label);
  const pill = compilePill(rawProvider.pill, blocks, label);
  const matches = {
    providers: [...new Set([id, ...matchProviders])],
    models: matchModels,
  };

  return {
    id,
    name,
    order,
    source: 'custom',
    keys,
    requiresKey,
    matches,
    requests,
    blocks,
    pill,
    async query({ key, fetchImpl }) {
      return queryCustomProvider({ requests, blocks, pill }, key, fetchImpl);
    },
  };
}

function resolvePath(results, path) {
  if (typeof path !== 'string' || !path) return undefined;
  for (const result of results) {
    if (path === result.name) return result.ok ? result.data : undefined;
    const prefix = `${result.name}.`;
    if (path.startsWith(prefix)) {
      if (!result.ok) return undefined;
      return readPath(result.data, path.slice(prefix.length));
    }
  }
  for (const result of results) {
    if (!result.ok) continue;
    const value = readPath(result.data, path);
    if (value !== undefined) return value;
  }
  return undefined;
}

function readNumber(results, path) {
  if (!path) return null;
  return numberOrNull(resolvePath(results, path));
}

function percentOrNull(value) {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0 || value > 100) return null;
  return value;
}

function buildBalanceBlock(spec, results) {
  const amount = readNumber(results, spec.amount);
  let valueText = '—';
  if (amount !== null) {
    if (spec.currency) valueText = formatMoney(amount, spec.currency);
    else if (spec.unit) valueText = formatQuantity(amount, spec.unit);
    else valueText = amount.toLocaleString('zh-CN', { maximumFractionDigits: 4 });
  }
  let tone = 'na';
  if (amount !== null) {
    if (spec.errorBelow !== null && amount <= spec.errorBelow) tone = 'err';
    else if (spec.warnBelow !== null && amount <= spec.warnBelow) tone = 'warn';
    else if (spec.errorBelow !== null || spec.warnBelow !== null) tone = 'ok';
  }
  return {
    id: spec.id,
    type: 'balance',
    label: spec.label,
    amount,
    currency: spec.currency,
    unit: spec.unit,
    valueText,
    tone,
  };
}

function buildProgressBlock(spec, results) {
  const usedRaw = readNumber(results, spec.used);
  const totalRaw = readNumber(results, spec.total);
  const remainingRaw = readNumber(results, spec.remaining);

  let usedPercent = null;
  let leftPercent = null;
  if (spec.usedPercent) {
    usedPercent = percentOrNull((readNumber(results, spec.usedPercent) ?? NaN) * spec.percentScale);
  } else if (spec.leftPercent) {
    const rawLeft = readNumber(results, spec.leftPercent);
    const scaledLeft = rawLeft === null ? null : percentOrNull(rawLeft * spec.percentScale);
    if (scaledLeft !== null) {
      leftPercent = scaledLeft;
      usedPercent = 100 - scaledLeft;
    }
  } else if (usedRaw !== null && totalRaw !== null) {
    if (totalRaw > 0) {
      usedPercent = Math.min(100, Math.max(0, (usedRaw / totalRaw) * 100));
      leftPercent = 100 - usedPercent;
    }
  }
  if (usedPercent !== null && leftPercent === null) leftPercent = 100 - usedPercent;
  if (leftPercent !== null && usedPercent === null) usedPercent = 100 - leftPercent;

  const usedValue = usedRaw === null ? null : usedRaw / spec.divisor;
  const totalValue = totalRaw === null ? null : totalRaw / spec.divisor;
  const remainingValue = remainingRaw === null ? null : remainingRaw / spec.divisor;

  const statusValue = spec.status ? resolvePath(results, spec.status) : undefined;
  const limitedValue = spec.limited ? resolvePath(results, spec.limited) : undefined;
  const unlimitedValue = spec.unlimited ? resolvePath(results, spec.unlimited) : undefined;
  const limited = (typeof statusValue === 'string' && LIMITED_STATUS_PATTERN.test(statusValue)) || limitedValue === true;
  const unlimited = unlimitedValue === true;

  const tone = unlimited ? 'na' : limited ? 'err' : planLevel(leftPercent);

  return {
    id: spec.id,
    type: 'progress',
    label: spec.label,
    usedPercent,
    leftPercent,
    primary: spec.primary,
    percentDigits: spec.percentDigits,
    tone,
    usedText: usedValue === null ? null : formatQuantity(usedValue, spec.unit || ''),
    totalText: totalValue === null ? null : formatQuantity(totalValue, spec.unit || ''),
    remainingText: remainingValue === null ? null : formatQuantity(remainingValue, spec.unit || ''),
    resetsAt: spec.resetsAt ? timestampValue(resolvePath(results, spec.resetsAt)) : null,
    expiresAt: spec.expiresAt ? timestampValue(resolvePath(results, spec.expiresAt)) : null,
    unlimited,
    limited,
  };
}

function textDisplay(block) {
  if (block.format === 'date' && block.timestamp !== null) return new Date(block.timestamp).toLocaleDateString('zh-CN');
  if (block.format === 'datetime' && block.timestamp !== null) return new Date(block.timestamp).toLocaleString('zh-CN', { hour12: false });
  return block.value;
}

function buildTextBlock(spec, results) {
  const raw = resolvePath(results, spec.value);
  if (spec.format === 'text') {
    let value = null;
    if (raw !== undefined && raw !== null && raw !== '') {
      if (typeof raw === 'object') {
        try { value = JSON.stringify(raw); } catch { value = null; }
      } else {
        value = String(raw);
      }
      if (value && value.length > 500) value = `${value.slice(0, 500)}…`;
    }
    return {
      id: spec.id,
      type: 'text',
      label: spec.label,
      value,
      format: 'text',
      timestamp: null,
      tone: spec.tone,
    };
  }
  return {
    id: spec.id,
    type: 'text',
    label: spec.label,
    value: null,
    format: spec.format,
    timestamp: timestampValue(raw),
    tone: spec.tone,
  };
}

function hasBlockData(block) {
  if (block.type === 'balance') return block.amount !== null;
  if (block.type === 'progress') {
    return block.usedPercent !== null
      || block.leftPercent !== null
      || block.usedText !== null
      || block.totalText !== null
      || block.remainingText !== null
      || block.resetsAt !== null
      || block.expiresAt !== null
      || block.unlimited
      || block.limited;
  }
  if (block.type === 'text') return block.value !== null || block.timestamp !== null;
  return false;
}

function buildPillSummary(pill, blocks) {
  const block = blocks.find((candidate) => candidate.id === pill.blockId);
  if (!block) return null;
  const prefix = pill.prefix || '';
  if (pill.type === 'balance') {
    if (block.amount === null) return null;
    return { blockId: block.id, text: block.valueText, tone: block.tone };
  }
  if (pill.type === 'left-percent') {
    if (block.unlimited) return { blockId: block.id, text: `${prefix}不限量`, tone: 'na' };
    if (block.leftPercent === null) return null;
    return { blockId: block.id, text: `${prefix}剩 ${formatPercent(block.leftPercent, block.percentDigits)}`, tone: block.tone };
  }
  if (pill.type === 'used-percent') {
    if (block.usedPercent === null) return null;
    return { blockId: block.id, text: `${prefix}已用 ${formatPercent(block.usedPercent, block.percentDigits)}`, tone: block.tone };
  }
  if (pill.type === 'text') {
    const text = textDisplay(block);
    if (!text) return null;
    return { blockId: block.id, text: `${prefix}${text}`, tone: block.tone };
  }
  return null;
}

function fallbackSummary(blocks) {
  const balance = blocks.find((block) => block.type === 'balance' && block.amount !== null);
  if (balance) return [{ blockId: balance.id, text: balance.valueText, tone: balance.tone }];
  const progress = blocks.find((block) => block.type === 'progress'
    && (block.unlimited || block.leftPercent !== null || block.usedPercent !== null));
  if (progress) {
    if (progress.unlimited) return [{ blockId: progress.id, text: '不限量', tone: 'na' }];
    const text = progress.primary === 'left'
      ? `剩 ${formatPercent(progress.leftPercent, progress.percentDigits)}`
      : `已用 ${formatPercent(progress.usedPercent, progress.percentDigits)}`;
    return [{ blockId: progress.id, text, tone: progress.tone }];
  }
  const textBlock = blocks.find((block) => block.type === 'text' && textDisplay(block));
  if (textBlock) return [{ blockId: textBlock.id, text: textDisplay(textBlock), tone: textBlock.tone }];
  return [];
}

async function queryCustomProvider(compiled, key, fetchImpl) {
  const results = await Promise.all(compiled.requests.map(async (request) => {
    try {
      const url = renderTemplate(request.url, key, 'url');
      const headers = {};
      for (const [name, value] of Object.entries(request.headers)) {
        headers[name] = renderTemplate(value, key);
      }
      if (request.auth === 'bearer') headers.Authorization = `Bearer ${key || ''}`;
      let body;
      if (request.body !== undefined) body = JSON.stringify(renderTemplate(request.body, key));
      const data = await fetchJson(fetchImpl, url, {
        method: request.method,
        headers,
        body,
        timeoutMs: request.timeoutMs,
      });
      return { name: request.name, ok: true, data, error: null };
    } catch (error) {
      return { name: request.name, ok: false, data: null, error: errorMessage(error) };
    }
  }));

  const notices = results.filter((result) => !result.ok).map((result) => `请求 ${result.name} 失败：${result.error}`);
  if (!results.some((result) => result.ok)) {
    const failed = results.find((result) => !result.ok);
    return {
      status: 'error',
      error: failed ? `请求 ${failed.name} 失败：${failed.error}` : '请求失败',
      notices: notices.slice(1),
      blocks: [],
      summary: [],
    };
  }

  const blocks = compiled.blocks.map((spec) => {
    if (spec.type === 'balance') return buildBalanceBlock(spec, results);
    if (spec.type === 'progress') return buildProgressBlock(spec, results);
    return buildTextBlock(spec, results);
  });
  if (!blocks.some(hasBlockData)) {
    const failed = results.find((result) => !result.ok);
    return {
      status: failed ? 'error' : 'unavailable',
      error: failed ? `请求 ${failed.name} 失败：${failed.error}` : '接口未返回可识别的数据',
      notices: failed ? notices.slice(1) : notices,
      blocks: [],
      summary: [],
    };
  }

  let summary = compiled.pill ? [buildPillSummary(compiled.pill, blocks)].filter(Boolean) : [];
  if (summary.length === 0) summary = fallbackSummary(blocks);
  return {
    status: 'ok',
    error: null,
    notices,
    blocks,
    summary,
  };
}

export function compileConfig(raw) {
  const errors = [];
  const providers = [];
  if (!isPlainObject(raw)) return { providers, errors: ['配置文件根节点必须是对象'] };
  try {
    onlyKeys(raw, ['version', 'providers'], '配置文件');
  } catch (error) {
    return { providers, errors: [error.message] };
  }
  if (raw.version !== undefined && raw.version !== 1) return { providers, errors: ['仅支持 version: 1'] };
  if (!Array.isArray(raw.providers)) return { providers, errors: ['配置文件需要 providers 数组'] };
  const seenIds = new Set(BUILTIN_IDS);
  raw.providers.forEach((rawProvider, index) => {
    try {
      const provider = compileProvider(rawProvider, index, seenIds);
      providers.push(provider);
      seenIds.add(provider.id);
    } catch (error) {
      if (error instanceof ConfigError) errors.push(`providers[${index}]：${error.message}`);
      else errors.push(`providers[${index}]：配置无效`);
    }
  });
  return { providers, errors };
}

export function loadCustomProviders(filePath) {
  if (!filePath) return { providers: [], errors: ['未指定自定义 Provider 配置文件路径'], exists: false };
  let text;
  try {
    text = readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { providers: [], errors: [], exists: false };
    return { providers: [], errors: ['无法读取自定义 Provider 配置文件，请检查文件权限'], exists: false };
  }
  let raw;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { providers: [], errors: ['自定义 Provider 配置不是有效的 JSON'], exists: true };
  }
  const compiled = compileConfig(raw);
  return { ...compiled, exists: true };
}
