import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDashboard, createKeyResolver, parseOfficialDeepSeekRef, queryProvider } from '../src/index.js';

const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

function temporaryPreferences(contents) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-api-usage-prefs-'));
  const path = join(dir, 'preferences.json');
  if (contents !== undefined) writeFileSync(path, JSON.stringify(contents), 'utf8');
  return { dir, path };
}

const ALL_PROVIDERS = {
  version: 1,
  selectedIds: ['deepseek', 'stepfun', 'opencode-go', 'glm'],
  pillMode: 'auto',
  manualProviderId: null,
};

const deepseekBalance = {
  is_available: true,
  balance_infos: [{ currency: 'CNY', total_balance: '33.02', granted_balance: '0.00', topped_up_balance: '33.02' }],
};

const stepfunPlan = {
  schema_version: 1,
  observed_at_ms: 1_700_000_000_000,
  scope: 'personal_account',
  plan: { state: 'known', family: 'token', name: 'Step Plan', subscription: { expires_at_ms: 1_800_000_000_000 } },
  quota: {
    state: 'known',
    allowed: true,
    windows: [],
    credit_buckets: [{
      type: 'subscription',
      total: 100_000_000,
      remaining: 97_640_000,
      used_percent: 2.36,
      resets_at_ms: 1_750_000_000_000,
    }],
  },
};

const opencodeUsage = {
  usage: {
    rolling: { status: 'ok', percent: 10, resetsAt: '2026-12-20T07:53:35.000Z' },
    weekly: { status: 'ok', percent: 20, resetsAt: '2026-12-21T00:00:00.000Z' },
    monthly: { status: 'ok', percent: 54, resetsAt: '2027-01-19T08:20:02.000Z' },
  },
};

const glmUsage = {
  code: 200,
  msg: '操作成功',
  success: true,
  data: {
    limits: [
      { type: 'TIME_LIMIT', unit: 5, number: 1, percentage: 0, nextResetTime: '2027-01-01T00:00:00+08:00' },
      { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 37.2, nextResetTime: '2026-12-24T10:00:00+08:00' },
      { type: 'TOKENS_LIMIT', unit: 6, number: 1, percentage: 10, nextResetTime: 1792972800000 },
    ],
  },
};

test('官方 DeepSeek 凭据引用只接受官方端点', () => {
  const patch = `- id: llm-deepseek\n  name: "@deepseek-ai/dsh-llm-deepseek-api-key"\n  apiKeyEnv: DEEPSEEK_API_KEY\n  baseURL: https://api.deepseek.com`;
  assert.equal(parseOfficialDeepSeekRef(patch), 'DEEPSEEK_API_KEY');
  assert.equal(parseOfficialDeepSeekRef(patch.replace('api.deepseek.com', 'relay.example.com')), '');
});

test('Key 解析顺序为环境变量 → credentials → 凭据文件回退', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-api-usage-key-'));
  const envKeys = ['DSH_HOME', 'TEST_USAGE_KEY'];
  const previous = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  try {
    process.env.DSH_HOME = dir;
    delete process.env.TEST_USAGE_KEY;
    const ctx = { get: () => ({ resolve: async (ref) => ref === 'TEST_USAGE_KEY' ? { value: 'from-service' } : undefined }) };
    assert.equal(await createKeyResolver(ctx)(['TEST_USAGE_KEY']), 'from-service');
    process.env.TEST_USAGE_KEY = 'from-env';
    assert.equal(await createKeyResolver(ctx)(['TEST_USAGE_KEY']), 'from-env');
  } finally {
    for (const key of envKeys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('无 Key 返回 no-key 且不发起请求', async () => {
  let called = false;
  const state = await queryProvider('deepseek', '', async () => { called = true; });
  assert.equal(state.status, 'no-key');
  assert.equal(called, false);
});

test('DeepSeek 返回余额与本地峰谷占位块', async () => {
  const state = await queryProvider('deepseek', 'secret', async (url) => {
    assert.match(url, /api\.deepseek\.com\/user\/balance$/);
    return response(deepseekBalance);
  });
  assert.equal(state.status, 'ok');
  assert.equal(state.blocks[0].type, 'balance');
  assert.equal(state.blocks[0].valueText, '¥33.02');
  assert.equal(state.blocks[0].tone, 'warn');
  assert.equal(state.blocks[1].type, 'period');
  assert.equal(state.summary[0].text, '¥33.02');
});

test('DeepSeek 请求失败不会伪造余额', async () => {
  const state = await queryProvider('deepseek', 'secret', async () => response({}, 401));
  assert.equal(state.status, 'error');
  assert.equal(state.error, '接口返回 401');
  assert.deepEqual(state.blocks, []);
});

test('StepFun 部分失败不影响余额并可展示 Step Plan 状态', async () => {
  const state = await queryProvider('stepfun', 'secret', async (url) => {
    if (url.endsWith('/v1/accounts')) return response({ balance: '44.33' });
    throw new Error('HTTP 503');
  });
  assert.equal(state.status, 'ok');
  const balance = state.blocks.find((block) => block.id === 'balance');
  assert.equal(balance.amount, 44.33);
  assert.equal(balance.valueText, '¥44.33');
  assert.equal(state.blocks.some((block) => block.id === 'plan-state'), true);
  assert.match(state.notices[0], /Step Plan/);
});

test('StepFun 账单与真实套餐响应会进入通用块结构', async () => {
  const state = await queryProvider('stepfun', 'secret', async (url) => {
    if (url.endsWith('/v1/accounts')) return response({ balance: '44.33' });
    return response(stepfunPlan);
  });
  assert.equal(state.status, 'ok');
  const plan = state.blocks.find((block) => block.id.startsWith('plan-') && block.type === 'progress');
  assert.ok(plan);
  assert.equal(plan.primary, 'left');
  assert.equal(plan.leftPercent, 97.64);
  assert.equal(plan.tone, 'ok');
  assert.equal(plan.headText, '用 2.36M 剩 97.64%');
  assert.equal(plan.usedText, null);
  assert.equal(plan.totalText, null);
  assert.equal(plan.remainingText, null);
  assert.match(state.summary.map((segment) => segment.text).join(' '), /剩 97\.64%/);
  assert.deepEqual(state.blocks.map((block) => block.id), [
    'balance',
    'plan',
    'plan-subscription',
    'plan-period',
    'plan-subscription-reset',
    'plan-expires',
  ]);
  assert.equal(state.blocks.find((block) => block.id === 'plan-period').type, 'period');
  assert.equal(state.blocks.find((block) => block.id === 'plan-subscription-reset').type, 'time');
  assert.equal(state.blocks.find((block) => block.id === 'plan-subscription-reset').timestamp, 1_750_000_000_000);
  assert.equal(state.blocks.find((block) => block.id === 'plan-subscription-reset').label, '重置');
  assert.equal(state.blocks.find((block) => block.id === 'plan-expires').type, 'time');
  assert.equal(state.blocks.find((block) => block.id === 'plan-expires').label, '到期');
  assert.equal(state.blocks.find((block) => block.id === 'plan-expires').timestamp, 1_800_000_000_000);
});

test('OpenCode Go 返回三组窗口且 pill 使用月剩余百分比', async () => {
  const state = await queryProvider('opencode-go', 'secret', async (url) => {
    assert.equal(url, 'https://opencode.ai/inference/go/v1/usage');
    return response(opencodeUsage);
  });
  assert.equal(state.status, 'ok');
  assert.deepEqual(state.blocks.map((block) => block.id), ['opencode-rolling', 'opencode-weekly', 'opencode-monthly']);
  assert.equal(state.blocks[2].usedPercent, 54);
  assert.equal(state.blocks[2].leftPercent, 46);
  assert.equal(state.summary[0].text, '月剩 46%');
  assert.equal(state.blocks[2].resetsAt, Date.parse('2027-01-19T08:20:02.000Z'));
});

test('OpenCode Go 限流状态使用错误文案但仍保留已知百分比', async () => {
  const state = await queryProvider('opencode-go', 'secret', async () => response({
    usage: { monthly: { status: 'rate-limited', percent: 100, resetsAt: '2027-01-19T08:20:02.000Z' } },
  }));
  assert.equal(state.status, 'ok');
  assert.equal(state.blocks[0].limited, true);
  assert.equal(state.blocks[0].tone, 'err');
  assert.equal(state.summary[0].text, '月剩 0%');
});

test('OpenCode Go 缺少月度窗口时 pill 显示月剩 — 而不回退到其他窗口', async () => {
  const state = await queryProvider('opencode-go', 'secret', async () => response({
    usage: {
      rolling: { status: 'ok', percent: 2, resetsAt: '2026-12-20T07:53:35.000Z' },
      weekly: { status: 'ok', percent: 5, resetsAt: '2026-12-21T00:00:00.000Z' },
    },
  }));
  assert.equal(state.status, 'ok');
  assert.equal(state.summary[0].blockId, 'opencode-monthly');
  assert.equal(state.summary[0].text, '月剩 —');
  assert.equal(state.summary[0].tone, 'na');
  assert.deepEqual(state.blocks.map((block) => block.id), ['opencode-rolling', 'opencode-weekly']);
});

test('OpenCode Go 小数剩余百分比保留 1 位，不抬高为整数', async () => {
  const state = await queryProvider('opencode-go', 'secret', async () => response({
    usage: { monthly: { status: 'ok', percent: 0.4, resetsAt: '2027-01-19T08:20:02.000Z' } },
  }));
  assert.equal(state.blocks[0].percentDigits, 1);
  assert.equal(state.summary[0].text, '月剩 99.6%');
});

test('GLM 使用原始 Authorization 查询 5 小时与 7 天额度并生成通用块', async () => {
  const state = await queryProvider('glm', 'glm-secret', async (url, options) => {
    assert.equal(url, 'https://open.bigmodel.cn/api/monitor/usage/quota/limit');
    assert.equal(options.headers.Authorization, 'glm-secret');
    return response(glmUsage);
  });
  assert.equal(state.status, 'ok');
  assert.deepEqual(state.blocks.map((block) => block.id), [
    'glm-five-hour',
    'glm-weekly',
    'glm-period',
    'glm-five-hour-reset',
    'glm-weekly-reset',
  ]);
  assert.equal(state.blocks[0].primary, 'used');
  assert.equal(state.blocks[0].usedPercent, 37.2);
  assert.equal(state.blocks[0].leftPercent, 62.8);
  assert.equal(state.blocks[0].percentDigits, 1);
  assert.equal(state.blocks[0].tone, 'ok');
  assert.equal(state.blocks[2].type, 'period');
  assert.equal(state.blocks[3].label, '5 小时重置');
  assert.equal(state.blocks[4].timestamp, 1792972800000);
  assert.equal(state.summary[0].text, '5 小时剩 62.8%');
});

test('GLM 只选取 5 小时与 7 天窗口，重复窗口按稳定规则选择', async () => {
  const state = await queryProvider('glm', 'secret', async () => response({
    data: {
      limits: [
        { type: 'TOKENS_LIMIT', unit: 3, number: 1, percentage: 1 },
        { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 20 },
        { type: 'CREDIT_LIMIT', unit: 3, number: 5, percentage: 50 },
        { type: 'TOKENS_LIMIT', unit: 6, number: 1, percentage: 10 },
        { type: 'TIME_LIMIT', unit: 5, number: 1, percentage: 0 },
      ],
    },
  }));
  assert.equal(state.status, 'ok');
  assert.deepEqual(state.blocks.filter((block) => block.type === 'progress').map((block) => [block.label, block.usedPercent]), [
    ['5 小时', 20],
    ['7 天', 10],
  ]);
});

test('GLM 接口身份验证失败时报告错误且不伪造用量', async () => {
  const state = await queryProvider('glm', 'secret', async () => response({ code: 1000, msg: '身份验证失败。', success: false }));
  assert.equal(state.status, 'error');
  assert.equal(state.error, '身份验证失败');
  assert.deepEqual(state.blocks, []);
});

test('GLM 缺少 5 小时窗口时 pill 显示 5 小时剩 —', async () => {
  const state = await queryProvider('glm', 'secret', async () => response({
    data: { limits: [{ type: 'TOKENS_LIMIT', unit: 6, number: 1, percentage: 10 }] },
  }));
  assert.equal(state.status, 'ok');
  assert.equal(state.summary[0].blockId, 'glm-five-hour');
  assert.equal(state.summary[0].text, '5 小时剩 —');
  assert.deepEqual(state.blocks.map((block) => block.id), ['glm-weekly', 'glm-period']);
});

test('GLM 的无 percentage 额度行按 usage 总额与 currentValue 已用量计算', async () => {
  const state = await queryProvider('glm', 'secret', async () => response({
    data: {
      limits: [
        { type: 'CREDIT_LIMIT', unit: 3, number: 5, usage: 12000, currentValue: 5040, remaining: 6960 },
        { type: 'CREDIT_LIMIT', unit: 6, number: 1, usage: 12000, currentValue: 10800, remaining: 1200 },
      ],
    },
  }));
  assert.equal(state.status, 'ok');
  assert.deepEqual(
    state.blocks.filter((block) => block.type === 'progress').map((block) => [block.label, block.usedPercent, block.leftPercent]),
    [['5 小时', 42, 58], ['7 天', 90, 10]],
  );
  assert.equal(state.summary[0].text, '5 小时剩 58%');
});

test('GLM 缺少 7 天窗口时只显示 5 小时额度', async () => {
  const state = await queryProvider('glm', 'secret', async () => response({
    data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 37.2 }] },
  }));
  assert.equal(state.status, 'ok');
  assert.deepEqual(state.blocks.map((block) => block.id), ['glm-five-hour', 'glm-period']);
  assert.equal(state.summary[0].text, '5 小时剩 62.8%');
});

test('GLM 非鉴权接口错误与无效响应不伪造用量', async () => {
  const apiError = await queryProvider('glm', 'secret', async () => response({ code: 1113, msg: 'quota unavailable', success: false }));
  assert.equal(apiError.status, 'error');
  assert.equal(apiError.error, '接口返回错误（1113）');
  assert.deepEqual(apiError.blocks, []);

  const malformed = await queryProvider('glm', 'secret', async () => response({ data: { limits: 'bad' } }));
  assert.equal(malformed.status, 'unavailable');
  assert.equal(malformed.error, '接口未返回用量数据');
  assert.deepEqual(malformed.blocks, []);
});

test('GLM 缺少窗口 number 的额度行不会被猜测成 5 小时或 7 天', async () => {
  const state = await queryProvider('glm', 'secret', async () => response({
    data: {
      limits: [
        { type: 'TOKENS_LIMIT', unit: 3, percentage: 20 },
        { type: 'TOKENS_LIMIT', unit: 6, number: 1, percentage: 10 },
      ],
    },
  }));
  assert.equal(state.status, 'ok');
  assert.deepEqual(state.blocks.filter((block) => block.type === 'progress').map((block) => block.id), ['glm-weekly']);
});

test('StepFun 同一到期时间只展示一次，未返回套餐名不编造', async () => {
  const state = await queryProvider('stepfun', 'secret', async (url) => {
    if (url.endsWith('/v1/accounts')) return response({ balance: '44.33' });
    return response({
      schema_version: 1,
      scope: 'personal_account',
      plan: { state: 'known', family: 'token', subscription: { expires_at_ms: 1_800_000_000_000 } },
      quota: {
        state: 'known',
        allowed: true,
        windows: [],
        credit_buckets: [{
          type: 'subscription',
          total: 100_000_000,
          remaining: 50_000_000,
          used_percent: 50,
          expires_at_ms: 1_800_000_000_000,
        }],
      },
    });
  });
  assert.equal(state.status, 'ok');
  assert.equal(state.blocks.some((block) => block.id === 'plan'), false);
  assert.equal(state.blocks.some((block) => block.id === 'plan-expires'), false);
  assert.equal(state.blocks.find((block) => block.id === 'plan-subscription').expiresAt, null);
  const expiry = state.blocks.find((block) => block.id === 'plan-subscription-expires');
  assert.equal(expiry.type, 'time');
  assert.equal(expiry.timestamp, 1_800_000_000_000);
  assert.equal(state.blocks.indexOf(expiry) > state.blocks.findIndex((block) => block.id === 'plan-period'), true);
});

test('StepFun 有效套餐没有可用窗口时给出未返回提示', async () => {
  const state = await queryProvider('stepfun', 'secret', async (url) => {
    if (url.endsWith('/v1/accounts')) return response({ balance: '44.33' });
    return response({
      schema_version: 1,
      scope: 'personal_account',
      plan: { state: 'known', family: 'coding', name: 'Coding Plan' },
      quota: { state: 'known', allowed: true, windows: [] },
    });
  });
  assert.equal(state.status, 'ok');
  assert.match(state.notices.join(' '), /Step Plan：用量未返回/);
});

test('看板并发刷新共享一次抓取并按配置顺序返回', async () => {
  const preferences = temporaryPreferences(ALL_PROVIDERS);
  let calls = 0;
  try {
    const dashboard = createDashboard({ get: () => undefined }, {
      resolveKey: async () => 'key',
      configPath: join(tmpdir(), 'dsh-api-usage-no-such-config.json'),
      preferencesPath: preferences.path,
      fetchImpl: async (url) => {
        calls += 1;
        if (url.endsWith('/user/balance')) return response(deepseekBalance);
        if (url.endsWith('/v1/accounts')) return response({ balance: '20' });
        if (url.includes('/step_plan/v1/usage')) return response(stepfunPlan);
        if (url.includes('/api/monitor/usage/quota/limit')) return response(glmUsage);
        if (url.includes('/inference/go/v1/usage')) return response(opencodeUsage);
        throw new Error(`unexpected ${url}`);
      },
    });
    const [first, second] = await Promise.all([dashboard.refresh(), dashboard.refresh()]);
    assert.equal(calls, 5);
    assert.deepEqual(first.providers.map((provider) => provider.id), ['deepseek', 'stepfun', 'opencode-go', 'glm']);
    assert.deepEqual(second.providers.map((provider) => provider.status), ['ok', 'ok', 'ok', 'ok']);
    assert.deepEqual(first.catalog.map((provider) => provider.id), ['deepseek', 'stepfun', 'opencode-go', 'glm']);
    assert.equal(first.preferences.selectedIds.join(','), 'deepseek,stepfun,opencode-go,glm');
    const live = dashboard.liveState(first, Date.parse('2026-12-21T10:00:00+08:00'));
    const deepseek = live.providers.find((provider) => provider.id === 'deepseek');
    const periodBlock = deepseek.blocks.find((block) => block.type === 'period');
    assert.equal(periodBlock.period.kind, 'peak');
    const stepfun = live.providers.find((provider) => provider.id === 'stepfun');
    const stepfunPeriod = stepfun.blocks.find((block) => block.type === 'period');
    assert.equal(stepfunPeriod.period.kind, 'peak');
    assert.equal(stepfunPeriod.period.nextAt, Date.parse('2026-12-21T12:00:00+08:00'));
    const glm = live.providers.find((provider) => provider.id === 'glm');
    const glmPeriod = glm.blocks.find((block) => block.type === 'period');
    assert.equal(glmPeriod.period.kind, 'off-peak');
    assert.equal(glmPeriod.period.nextAt, Date.parse('2026-12-21T14:00:00+08:00'));
  } finally {
    rmSync(preferences.dir, { recursive: true, force: true });
  }
});

test('自定义配置错误会随状态返回而不影响内置 Provider', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-api-usage-config-error-'));
  try {
    const preferencesPath = join(dir, 'preferences.json');
    const configPath = join(dir, 'providers.json');
    writeFileSync(preferencesPath, JSON.stringify(ALL_PROVIDERS), 'utf8');
    writeFileSync(configPath, '{not json', 'utf8');
    const dashboard = createDashboard({ get: () => undefined }, {
      resolveKey: async () => 'key',
      configPath,
      preferencesPath,
      fetchImpl: async (url) => {
        if (url.endsWith('/user/balance')) return response(deepseekBalance);
        if (url.endsWith('/v1/accounts')) return response({ balance: '20' });
        if (url.includes('/step_plan/v1/usage')) return response(stepfunPlan);
        if (url.includes('/api/monitor/usage/quota/limit')) return response(glmUsage);
        return response(opencodeUsage);
      },
    });
    const state = await dashboard.refresh();
    assert.equal(state.configErrors.length, 1);
    assert.match(state.configErrors[0], /providers\.json|JSON/);
    assert.equal(state.providers.length, 4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('默认空偏好不查询 Provider，目录仍返回 Key 与 DSH 检测状态', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-api-usage-empty-'));
  const previousDshHome = process.env.DSH_HOME;
  let fetched = false;
  try {
    process.env.DSH_HOME = dir;
    const ctx = {
      get: (name) => name === 'llm'
        ? { listProviders: async () => [{ id: 'deepseek-official', name: 'DeepSeek API' }] }
        : undefined,
    };
    const dashboard = createDashboard(ctx, {
      resolveKey: async (refs) => refs.includes('DEEPSEEK_API_KEY') || refs.includes('STEPFUN_API_KEY') || refs.includes('ZAI_CODING_CN_API_KEY') ? 'key' : '',
      configPath: join(dir, 'api-usage', 'providers.json'),
      preferencesPath: join(dir, 'api-usage', 'preferences.json'),
      fetchImpl: async () => { fetched = true; throw new Error('should not query'); },
    });
    const state = await dashboard.refresh();
    assert.equal(fetched, false);
    assert.deepEqual(state.providers, []);
    assert.deepEqual(state.preferences, {
      version: 1,
      selectedIds: [],
      pillMode: 'auto',
      manualProviderId: null,
    });
    assert.deepEqual(state.catalog.map((provider) => provider.id), ['deepseek', 'stepfun', 'opencode-go', 'glm']);
    assert.deepEqual(state.catalog[0].detection, { key: 'found', dsh: 'available' });
    assert.deepEqual(state.catalog[1].detection, { key: 'found', dsh: 'unavailable' });
    assert.deepEqual(state.catalog[2].detection, { key: 'missing', dsh: 'unavailable' });
    assert.deepEqual(state.catalog[3].detection, { key: 'found', dsh: 'unavailable' });
  } finally {
    if (previousDshHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previousDshHome;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('偏好仅查询已添加 Provider，并持久化顺序与手动胶囊', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-api-usage-preferences-server-'));
  const previousDshHome = process.env.DSH_HOME;
  try {
    process.env.DSH_HOME = dir;
    const preferencesPath = join(dir, 'api-usage', 'preferences.json');
    const configPath = join(dir, 'api-usage', 'providers.json');
    const ctx = {
      get: (name) => name === 'llm'
        ? { listProviders: async () => [{ id: 'deepseek-official' }, { id: 'stepfun' }] }
        : undefined,
    };
    const makeDashboard = (calls) => createDashboard(ctx, {
      resolveKey: async () => 'key',
      configPath,
      preferencesPath,
      fetchImpl: async (url) => {
        calls.push(url);
        if (url.endsWith('/user/balance')) return response(deepseekBalance);
        if (url.endsWith('/v1/accounts')) return response({ balance: '20' });
        if (url.includes('/step_plan/v1/usage')) return response(stepfunPlan);
        throw new Error(`unexpected ${url}`);
      },
    });

    const callsA = [];
    const dashboardA = makeDashboard(callsA);
    dashboardA.savePreferences({
      version: 1,
      selectedIds: ['stepfun', 'deepseek'],
      pillMode: 'manual',
      manualProviderId: 'deepseek',
    });
    const stateA = await dashboardA.refresh();
    assert.deepEqual(stateA.providers.map((provider) => provider.id), ['stepfun', 'deepseek']);
    assert.deepEqual(stateA.preferences, {
      version: 1,
      selectedIds: ['stepfun', 'deepseek'],
      pillMode: 'manual',
      manualProviderId: 'deepseek',
    });
    assert.equal(callsA.length, 3);
    assert.equal(callsA.some((url) => url.includes('opencode.ai')), false);

    const callsB = [];
    const dashboardB = makeDashboard(callsB);
    const stateB = await dashboardB.refresh();
    assert.deepEqual(stateB.preferences, stateA.preferences);
    assert.deepEqual(stateB.providers.map((provider) => provider.id), ['stepfun', 'deepseek']);
    assert.equal(callsB.length, 3);
    assert.deepEqual(stateB.catalog.find((provider) => provider.id === 'stepfun').detection, {
      key: 'found',
      dsh: 'available',
    });

    dashboardB.savePreferences({
      version: 1,
      selectedIds: ['stepfun'],
      pillMode: 'auto',
      manualProviderId: null,
    });
    assert.deepEqual(dashboardB.snapshot().providers.map((provider) => provider.id), ['stepfun']);
    assert.equal(dashboardB.snapshot().preferences.selectedIds.join(','), 'stepfun');
  } finally {
    if (previousDshHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previousDshHome;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('保存偏好期间仍在进行的旧刷新不会覆盖新状态', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-api-usage-preferences-race-'));
  const previousDshHome = process.env.DSH_HOME;
  try {
    process.env.DSH_HOME = dir;
    const preferencesPath = join(dir, 'preferences.json');
    const configPath = join(dir, 'providers.json');
    writeFileSync(preferencesPath, JSON.stringify({
      version: 1,
      selectedIds: ['stepfun'],
      pillMode: 'auto',
      manualProviderId: null,
    }), 'utf8');

    let releaseBlocked;
    let blockNextStepfunAccounts = false;
    const dashboard = createDashboard({ get: () => undefined }, {
      resolveKey: async () => 'key',
      configPath,
      preferencesPath,
      fetchImpl: async (url) => {
        if (url.endsWith('/user/balance')) return response(deepseekBalance);
        if (url.endsWith('/v1/accounts')) {
          if (blockNextStepfunAccounts) {
            blockNextStepfunAccounts = false;
            await new Promise((resolve) => { releaseBlocked = resolve; });
          }
          return response({ balance: '20' });
        }
        if (url.includes('/step_plan/v1/usage')) return response(stepfunPlan);
        throw new Error(`unexpected ${url}`);
      },
    });

    await dashboard.refresh();
    blockNextStepfunAccounts = true;
    const staleRefresh = dashboard.refresh();
    while (!releaseBlocked) await new Promise((resolve) => setImmediate(resolve));

    dashboard.savePreferences({
      version: 1,
      selectedIds: ['stepfun', 'deepseek'],
      pillMode: 'manual',
      manualProviderId: 'deepseek',
    });
    const live = await dashboard.refresh();
    assert.deepEqual(live.preferences, {
      version: 1,
      selectedIds: ['stepfun', 'deepseek'],
      pillMode: 'manual',
      manualProviderId: 'deepseek',
    });
    assert.deepEqual(live.providers.map((provider) => provider.id), ['stepfun', 'deepseek']);

    releaseBlocked();
    await staleRefresh;
    assert.deepEqual(dashboard.snapshot().preferences.selectedIds, ['stepfun', 'deepseek']);
    assert.equal(dashboard.snapshot().preferences.pillMode, 'manual');
    assert.equal(dashboard.snapshot().preferences.manualProviderId, 'deepseek');
    assert.deepEqual(dashboard.snapshot().providers.map((provider) => provider.id), ['stepfun', 'deepseek']);
    assert.equal(dashboard.snapshot().fetchedAt !== null, true);
  } finally {
    if (previousDshHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previousDshHome;
    rmSync(dir, { recursive: true, force: true });
  }
});
