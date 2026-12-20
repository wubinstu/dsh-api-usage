import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDashboard, createKeyResolver, parseOfficialDeepSeekRef, queryProvider } from '../src/index.js';

const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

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
  let calls = 0;
  const dashboard = createDashboard({ get: () => undefined }, {
    resolveKey: async () => 'key',
    configPath: join(tmpdir(), 'dsh-api-usage-no-such-config.json'),
    fetchImpl: async (url) => {
      calls += 1;
      if (url.endsWith('/user/balance')) return response(deepseekBalance);
      if (url.endsWith('/v1/accounts')) return response({ balance: '20' });
      if (url.includes('/step_plan/v1/usage')) return response(stepfunPlan);
      if (url.includes('/inference/go/v1/usage')) return response(opencodeUsage);
      throw new Error(`unexpected ${url}`);
    },
  });
  const [first, second] = await Promise.all([dashboard.refresh(), dashboard.refresh()]);
  assert.equal(calls, 4);
  assert.deepEqual(first.providers.map((provider) => provider.id), ['deepseek', 'stepfun', 'opencode-go']);
  assert.deepEqual(second.providers.map((provider) => provider.status), ['ok', 'ok', 'ok']);
  const live = dashboard.liveState(first, Date.parse('2026-12-21T10:00:00+08:00'));
  const deepseek = live.providers.find((provider) => provider.id === 'deepseek');
  const periodBlock = deepseek.blocks.find((block) => block.type === 'period');
  assert.equal(periodBlock.period.kind, 'peak');
  const stepfun = live.providers.find((provider) => provider.id === 'stepfun');
  const stepfunPeriod = stepfun.blocks.find((block) => block.type === 'period');
  assert.equal(stepfunPeriod.period.kind, 'peak');
  assert.equal(stepfunPeriod.period.nextAt, Date.parse('2026-12-21T12:00:00+08:00'));
});

test('自定义配置错误会随状态返回而不影响内置 Provider', async () => {
  const dashboard = createDashboard({ get: () => undefined }, {
    resolveKey: async () => 'key',
    configPath: join(tmpdir(), 'dsh-api-usage-test-config.json'),
    fetchImpl: async (url) => {
      if (url.endsWith('/user/balance')) return response(deepseekBalance);
      if (url.endsWith('/v1/accounts')) return response({ balance: '20' });
      if (url.includes('/step_plan/v1/usage')) return response(stepfunPlan);
      return response(opencodeUsage);
    },
  });
  const state = await dashboard.refresh();
  assert.deepEqual(state.configErrors, []);
  assert.equal(state.providers.length, 3);
});
