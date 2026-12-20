import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { REFRESH_INTERVAL_MS, getDeepSeekPeriod, getStepFunPeriod } from './core.js';
import { errorMessage } from './http.js';
import { loadCustomProviders } from './config.js';
import { BUILTIN_PROVIDERS } from './providers/index.js';

export {
  PROVIDERS,
  REFRESH_INTERVAL_MS,
  balanceLevel,
  formatMoney,
  formatPercent,
  formatQuantity,
  getDeepSeekPeriod,
  getStepFunPeriod,
  globMatch,
  modelToPlatform,
  parseDeepSeekBalance,
  parseStepfunBalance,
  parseStepfunPlan,
  planLevel,
  readPath,
  summarizeStepfunPlan,
  timestampValue,
} from './core.js';
export { compileConfig, loadCustomProviders } from './config.js';
export { BUILTIN_PROVIDERS, OPENCODE_GO_USAGE_URL, deepseekProvider, opencodeGoProvider, parseOpenCodeGoUsage, stepfunProvider } from './providers/index.js';

const dshHome = () => process.env.DSH_HOME || join(homedir(), '.dsh');

export function defaultConfigPath() {
  return join(dshHome(), 'api-usage', 'providers.json');
}

function stripQuotes(value) {
  const text = String(value || '').trim();
  if (text.length >= 2 && ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'")))) {
    return text.slice(1, -1);
  }
  return text;
}

export function parseOfficialDeepSeekRef(text) {
  const entries = String(text || '').split(/(?=^\s*- id:)/m);
  for (const entry of entries) {
    if (!/^\s*- id:\s*["']?llm-deepseek["']?\s*$/m.test(entry)
      || !/^\s*name:\s*["']?@deepseek-ai\/dsh-llm-deepseek-api-key["']?\s*$/m.test(entry)) continue;
    const ref = entry.match(/^\s*apiKeyEnv:\s*["']?([A-Za-z_][A-Za-z0-9_]*)["']?\s*$/m)?.[1];
    const base = entry.match(/^\s*baseURL:\s*["']?([^\s"']+)/m)?.[1];
    let host = '';
    try { host = base ? new URL(base).hostname : ''; } catch { /* ignore malformed optional baseURL */ }
    if (ref && (!host || ['api.deepseek.com', 'api.deepseek.cn'].includes(host))) return ref;
  }
  return '';
}

function officialDeepSeekRef() {
  const profiles = [...new Set([
    process.env.DSH_PROFILE,
    process.env.DSHA_STARTUP_PROFILE,
    'desktop',
    'web',
  ].filter(Boolean))];
  for (const profile of profiles) {
    try {
      const ref = parseOfficialDeepSeekRef(readFileSync(join(dshHome(), 'profiles', profile, 'cordis.patch.yml'), 'utf8'));
      if (ref) return ref;
    } catch { /* try the next profile candidate */ }
  }
  return '';
}

function readCredentialFile(refs) {
  let text;
  try { text = readFileSync(join(dshHome(), '.credentials.yaml'), 'utf8'); } catch { return ''; }
  const values = new Map();
  let inRefs = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^refs:\s*$/.test(line)) { inRefs = true; continue; }
    if (!inRefs) continue;
    const match = line.match(/^  ([A-Za-z_][A-Za-z0-9_]*):\s*(.*?)\s*$/);
    if (match) values.set(match[1], stripQuotes(match[2]));
  }
  for (const ref of refs || []) {
    const value = values.get(ref);
    if (value) return value;
  }
  return '';
}

export function createKeyResolver(ctx) {
  const credentials = ctx.get('credentials');
  return async function resolveKey(refs) {
    const list = [...new Set((Array.isArray(refs) ? refs : [refs]).filter(Boolean))];
    for (const ref of list) {
      if (process.env[ref]) return process.env[ref];
    }
    for (const ref of list) {
      try {
        const resolved = await credentials?.resolve?.(ref);
        if (resolved?.value) return resolved.value;
      } catch { /* try the next credential source */ }
    }
    return readCredentialFile(list);
  };
}

function providerKeyRefs(provider) {
  const refs = [...(provider.keys || [])];
  if (provider.source === 'builtin' && provider.id === 'deepseek') refs.unshift(officialDeepSeekRef());
  return [...new Set(refs.filter(Boolean))];
}

export async function queryProvider(provider, key, fetchImpl = fetch) {
  const adapter = typeof provider === 'string'
    ? BUILTIN_PROVIDERS.find((candidate) => candidate.id === provider)
    : provider;
  if (!adapter) throw new Error('未知 provider');
  return adapter.query({ key, fetchImpl });
}

function providerMeta(provider) {
  return {
    id: provider.id,
    name: provider.name,
    order: provider.order,
    source: provider.source,
    status: 'loading',
    error: null,
    notices: [],
    blocks: [],
    summary: [],
    matches: provider.matches,
  };
}

function normalizeProvider(provider, result) {
  return {
    ...providerMeta(provider),
    status: result?.status || 'ok',
    error: result?.error || null,
    notices: Array.isArray(result?.notices) ? result.notices : [],
    blocks: Array.isArray(result?.blocks) ? result.blocks : [],
    summary: Array.isArray(result?.summary) ? result.summary : [],
  };
}

export function createDashboard(ctx, options = {}) {
  const resolveKey = options.resolveKey || createKeyResolver(ctx);
  const fetchImpl = options.fetchImpl || fetch;
  const configPath = options.configPath || defaultConfigPath();
  let cache = {
    fetchedAt: null,
    providers: BUILTIN_PROVIDERS.map(providerMeta),
    configErrors: [],
  };
  let inFlight = null;

  async function refresh() {
    if (inFlight) return inFlight;
    inFlight = (async () => {
      const custom = loadCustomProviders(configPath);
      const adapters = [...BUILTIN_PROVIDERS, ...custom.providers].sort((first, second) => first.order - second.order);
      const providers = await Promise.all(adapters.map(async (provider) => {
        let key = '';
        if (provider.requiresKey) {
          try {
            key = await resolveKey(providerKeyRefs(provider)) || '';
          } catch {
            key = '';
          }
          if (!key) {
            return { ...providerMeta(provider), status: 'no-key', error: '未找到 API Key' };
          }
        }
        try {
          const result = await provider.query({ key, fetchImpl, refs: providerKeyRefs(provider), now: Date.now() });
          return normalizeProvider(provider, result);
        } catch (error) {
          return { ...providerMeta(provider), status: 'error', error: errorMessage(error) };
        }
      }));
      cache = { fetchedAt: Date.now(), providers, configErrors: custom.errors };
      return cache;
    })().finally(() => { inFlight = null; });
    return inFlight;
  }

  async function ensureFresh() {
    if (cache.fetchedAt === null || Date.now() - cache.fetchedAt >= REFRESH_INTERVAL_MS) await refresh();
    return cache;
  }

  function liveState(state = cache, now = Date.now()) {
    const periods = {
      deepseek: getDeepSeekPeriod(now),
      stepfun: getStepFunPeriod(now),
    };
    const providers = (state.providers || []).map((provider) => {
      if (provider.source !== 'builtin') return provider;
      const period = periods[provider.id];
      if (!period) return provider;
      let hasPeriod = false;
      const blocks = (provider.blocks || []).map((block) => {
        if (block.type !== 'period') return block;
        hasPeriod = true;
        return { ...block, period };
      });
      if (!hasPeriod && provider.id === 'deepseek') blocks.push({ id: 'period', type: 'period', period });
      return { ...provider, blocks };
    });
    return { ...state, providers };
  }

  return {
    refresh,
    ensureFresh,
    snapshot: () => cache,
    liveState,
  };
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', Buffer.byteLength(payload));
  res.end(payload);
}

export function apply(ctx) {
  const dashboard = createDashboard(ctx);
  ctx.effect(() => {
    void dashboard.refresh().catch(() => {});
    const timer = setInterval(() => { void dashboard.refresh().catch(() => {}); }, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  });

  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: '/dsh-api-usage/state',
      auth: 'required',
      async handler(req, res) {
        if (!['GET', 'HEAD', 'POST'].includes(req.method || 'GET')) {
          sendJson(res, 405, { error: 'Method Not Allowed' });
          return;
        }
        try {
          const state = req.method === 'POST' ? await dashboard.refresh() : await dashboard.ensureFresh();
          sendJson(res, 200, dashboard.liveState(state));
        } catch {
          sendJson(res, 500, { error: '刷新失败' });
        }
      },
    }));
  });
}
