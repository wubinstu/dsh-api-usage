import { formatPercent, percentOrNull, planLevel, timestampValue } from '../core.js';
import { errorMessage, fetchJson } from '../http.js';

export const OPENCODE_GO_USAGE_URL = 'https://opencode.ai/inference/go/v1/usage';

const WINDOWS = Object.freeze([
  { key: 'rolling', label: '5 小时' },
  { key: 'weekly', label: '7 天' },
  { key: 'monthly', label: '1 个月' },
]);

function isLimitedStatus(status) {
  return /^(rate[-_ ]?limited|limited|exhausted|blocked)$/i.test(String(status || ''));
}

export function parseOpenCodeGoUsage(json) {
  const usage = json?.usage;
  if (!usage || typeof usage !== 'object') return null;
  const rows = [];
  for (const spec of WINDOWS) {
    const window = usage[spec.key];
    if (!window || typeof window !== 'object') continue;
    const usedPercent = percentOrNull(window.percent);
    const status = typeof window.status === 'string' ? window.status : '';
    rows.push({
      key: spec.key,
      label: spec.label,
      usedPercent,
      leftPercent: usedPercent === null ? null : 100 - usedPercent,
      resetsAt: timestampValue(window.resetsAt),
      status,
      limited: isLimitedStatus(status),
    });
  }
  return rows.length > 0 ? rows : null;
}

function displayDigits(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Number.isInteger(Number(number.toFixed(1))) ? 0 : 1;
}

function feedSummary(rows) {
  const monthly = rows.find((row) => row.key === 'monthly');
  if (!monthly || monthly.leftPercent === null) {
    return [{ blockId: 'opencode-monthly', text: '月剩 —', tone: 'na' }];
  }
  return [{
    blockId: 'opencode-monthly',
    text: `月剩 ${formatPercent(monthly.leftPercent, displayDigits(monthly.leftPercent))}`,
    tone: monthly.limited ? 'err' : planLevel(monthly.leftPercent),
  }];
}

export const opencodeGoProvider = {
  id: 'opencode-go',
  name: 'OpenCode Go',
  order: 30,
  source: 'builtin',
  keys: ['OPENCODE_GO_API_KEY'],
  requiresKey: true,
  matches: {
    providers: ['opencode-go'],
    models: [],
  },
  async query({ key, fetchImpl }) {
    if (!key) return { status: 'no-key', error: '未找到 API Key', notices: [], blocks: [], summary: [] };
    try {
      const json = await fetchJson(fetchImpl, OPENCODE_GO_USAGE_URL, {
        headers: { Authorization: `Bearer ${key}` },
      });
      const rows = parseOpenCodeGoUsage(json);
      if (!rows || !rows.some((row) => row.usedPercent !== null)) {
        return { status: 'unavailable', error: '接口未返回用量数据', notices: [], blocks: [], summary: [] };
      }
      const blocks = rows.map((row) => ({
        id: `opencode-${row.key}`,
        type: 'progress',
        label: row.label,
        usedPercent: row.usedPercent,
        leftPercent: row.leftPercent,
        primary: 'used',
        percentDigits: displayDigits(row.leftPercent),
        tone: row.limited ? 'err' : planLevel(row.leftPercent),
        usedText: null,
        totalText: null,
        remainingText: null,
        resetsAt: row.resetsAt,
        expiresAt: null,
        unlimited: false,
        limited: row.limited,
      }));
      return {
        status: 'ok',
        error: null,
        notices: [],
        blocks,
        summary: feedSummary(rows),
      };
    } catch (error) {
      return { status: 'error', error: errorMessage(error), notices: [], blocks: [], summary: [] };
    }
  },
};
