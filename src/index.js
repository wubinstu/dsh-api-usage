import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { REFRESH_INTERVAL_MS, getDeepSeekPeriod, getGlmPeriod, getStepFunPeriod } from './core.js';
import { errorMessage } from './http.js';
import { loadCustomProviders } from './config.js';
import { BUILTIN_PROVIDERS } from './providers/index.js';
import {
  PreferencesError,
  defaultPreferences,
  loadPreferences,
  normalizePreferences,
  writePreferences,
} from './preferences.js';

export {
  PROVIDERS,
  REFRESH_INTERVAL_MS,
  balanceLevel,
  formatMoney,
  formatPercent,
  formatQuantity,
  getDeepSeekPeriod,
  getGlmPeriod,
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
export { BUILTIN_PROVIDERS, GLM_QUOTA_URL, OPENCODE_GO_USAGE_URL, deepseekProvider, glmProvider, opencodeGoProvider, parseGlmUsage, parseOpenCodeGoUsage, stepfunProvider } from './providers/index.js';
export { MAX_SELECTED_PROVIDERS, defaultPreferences, loadPreferences, normalizePreferences, writePreferences } from './preferences.js';

const dshHome = () => process.env.DSH_HOME || join(homedir(), '.dsh');

export function defaultConfigPath() {
  return join(dshHome(), 'api-usage', 'providers.json');
}

export function defaultPreferencesPath() {
  return join(dshHome(), 'api-usage', 'preferences.json');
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

function providerDetection(provider, key, dshRoutes) {
  const keyState = !provider.requiresKey ? 'not-required' : key ? 'found' : 'missing';
  let dsh = 'unknown';
  if (dshRoutes !== null) {
    const aliases = provider.matches?.providers || [provider.id];
    dsh = aliases.some((alias) => dshRoutes.has(String(alias).toLowerCase())) ? 'available' : 'unavailable';
  }
  return { key: keyState, dsh };
}

function catalogMeta(provider, detection) {
  return {
    id: provider.id,
    name: provider.name,
    order: provider.order,
    source: provider.source,
    requiresKey: Boolean(provider.requiresKey),
    matches: provider.matches || { providers: [provider.id], models: [] },
    detection,
  };
}

function providerMeta(provider, detection = { key: 'unknown', dsh: 'unknown' }) {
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
    detection,
  };
}

function normalizeProvider(provider, result, detection) {
  return {
    ...providerMeta(provider, detection),
    status: result?.status || 'ok',
    error: result?.error || null,
    notices: Array.isArray(result?.notices) ? result.notices : [],
    blocks: Array.isArray(result?.blocks) ? result.blocks : [],
    summary: Array.isArray(result?.summary) ? result.summary : [],
  };
}

function missingProviderMeta(id) {
  return {
    id,
    name: id,
    order: Number.MAX_SAFE_INTEGER,
    source: 'custom',
    status: 'unavailable',
    error: 'Provider 定义不可用',
    notices: [],
    blocks: [],
    summary: [],
    matches: { providers: [id], models: [] },
    detection: { key: 'unknown', dsh: 'unknown' },
    definitionMissing: true,
  };
}

async function detectDshProviderRoutes(ctx) {
  try {
    const llm = ctx?.get?.('llm');
    if (!llm || typeof llm.listProviders !== 'function') return null;
    const providers = await llm.listProviders();
    if (!Array.isArray(providers)) return null;
    const routes = new Set();
    for (const entry of providers) {
      const id = typeof entry === 'string' ? entry : (entry?.id ?? entry?.provider);
      if (typeof id === 'string' && id) routes.add(id.toLowerCase());
    }
    return routes;
  } catch {
    return null;
  }
}

export function createDashboard(ctx, options = {}) {
  const resolveKey = options.resolveKey || createKeyResolver(ctx);
  const fetchImpl = options.fetchImpl || fetch;
  const configPath = options.configPath || defaultConfigPath();
  const preferencesPath = options.preferencesPath || defaultPreferencesPath();
  let cache = {
    fetchedAt: null,
    providers: [],
    catalog: [],
    configErrors: [],
    preferences: defaultPreferences(),
    preferencesError: null,
  };
  let inFlight = null;
  let preferencesRevision = 0;

  async function refresh() {
    const revision = preferencesRevision;
    if (inFlight && inFlight.revision === revision) return inFlight.promise;
    const promise = (async () => {
      const custom = loadCustomProviders(configPath);
      const preferenceResult = loadPreferences(preferencesPath);
      const dshRoutes = await detectDshProviderRoutes(ctx);
      const adapters = [...BUILTIN_PROVIDERS, ...custom.providers].sort((first, second) => first.order - second.order);
      const keys = await Promise.all(adapters.map(async (provider) => {
        let key = '';
        if (provider.requiresKey) {
          try {
            key = await resolveKey(providerKeyRefs(provider)) || '';
          } catch { /* treat as missing without exposing the resolver error */ }
        }
        return key;
      }));
      const detections = adapters.map((provider, index) => providerDetection(provider, keys[index], dshRoutes));
      const catalog = adapters.map((provider, index) => catalogMeta(provider, detections[index]));
      const adaptersById = new Map(adapters.map((provider, index) => [
        provider.id,
        { provider, key: keys[index], detection: detections[index] },
      ]));
      const selectedIds = preferenceResult.preferences.selectedIds;
      const providers = await Promise.all(selectedIds.map(async (id) => {
        const entry = adaptersById.get(id);
        if (!entry) return missingProviderMeta(id);
        const { provider, key, detection } = entry;
        if (provider.requiresKey && !key) {
          return { ...providerMeta(provider, detection), status: 'no-key', error: '未找到 API Key' };
        }
        try {
          const result = await provider.query({ key, fetchImpl, refs: providerKeyRefs(provider), now: Date.now() });
          return normalizeProvider(provider, result, detection);
        } catch (error) {
          return { ...providerMeta(provider, detection), status: 'error', error: errorMessage(error) };
        }
      }));
      // A preference save can land while older selected IDs are still being
      // fetched. Never commit that stale snapshot over the newer saved state.
      if (revision !== preferencesRevision) return cache;
      cache = {
        fetchedAt: Date.now(),
        providers,
        catalog,
        configErrors: custom.errors,
        preferences: preferenceResult.preferences,
        preferencesError: preferenceResult.error,
      };
      return cache;
    })().finally(() => {
      if (inFlight?.promise === promise) inFlight = null;
    });
    inFlight = { revision, promise };
    return promise;
  }

  async function ensureFresh() {
    if (cache.fetchedAt === null || Date.now() - cache.fetchedAt >= REFRESH_INTERVAL_MS) await refresh();
    return cache;
  }

  function liveState(state = cache, now = Date.now()) {
    const periods = {
      deepseek: getDeepSeekPeriod(now),
      stepfun: getStepFunPeriod(now),
      glm: getGlmPeriod(now),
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
      if (!hasPeriod && (provider.id === 'deepseek' || provider.id === 'glm')) blocks.push({ id: 'period', type: 'period', period });
      return { ...provider, blocks };
    });
    return { ...state, providers };
  }

  function savePreferences(raw) {
    const preferences = writePreferences(preferencesPath, raw);
    preferencesRevision += 1;
    const existing = new Map((cache.providers || []).map((provider) => [provider.id, provider]));
    cache = {
      ...cache,
      fetchedAt: null,
      preferences,
      preferencesError: null,
      providers: preferences.selectedIds.map((id) => existing.get(id)).filter(Boolean),
    };
    return preferences;
  }

  return {
    refresh,
    ensureFresh,
    snapshot: () => cache,
    liveState,
    savePreferences,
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

const MAX_PREFERENCES_BODY_BYTES = 8192;

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      size += buffer.length;
      if (size > MAX_PREFERENCES_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(buffer);
    });
    req.on('end', () => {
      if (tooLarge) {
        const error = new Error('请求体过大');
        error.statusCode = 413;
        reject(error);
        return;
      }
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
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

    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: '/dsh-api-usage/preferences',
      auth: 'required',
      async handler(req, res) {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method Not Allowed' });
          return;
        }
        let body;
        try {
          const text = await readRequestBody(req);
          try {
            body = JSON.parse(text.replace(/^\uFEFF/, ''));
          } catch {
            sendJson(res, 400, { error: '请求体不是有效的 JSON' });
            return;
          }
        } catch (error) {
          if (error?.statusCode === 413) sendJson(res, 413, { error: error.message });
          else sendJson(res, 400, { error: '无法读取请求体' });
          return;
        }
        try {
          const preferences = dashboard.savePreferences(body);
          sendJson(res, 200, { preferences });
        } catch (error) {
          if (error instanceof PreferencesError) sendJson(res, 400, { error: error.message });
          else sendJson(res, 500, { error: '保存偏好设置失败' });
        }
      },
    }));
  });
}
