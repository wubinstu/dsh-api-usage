import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileConfig, loadCustomProviders } from '../src/config.js';

const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('零代码配置可定义请求、模板、块和 pill', async () => {
  const config = {
    version: 1,
    providers: [
      {
        id: 'acme',
        name: 'Acme API',
        order: 40,
        match: { providers: ['acme-official'], models: ['acme-*'] },
        keys: ['ACME_API_KEY'],
        requests: {
          account: {
            url: 'https://api.acme.test/v1/account?token={{key}}',
            headers: { 'X-Api-Key': '{{key}}' },
            auth: 'none',
          },
          usage: {
            url: 'https://api.acme.test/v1/usage',
            headers: { 'X-Api-Key': '{{key}}' },
            auth: 'none',
          },
        },
        blocks: [
          { id: 'wallet', type: 'balance', label: '账户余额', amount: 'account.balance', currency: 'USD', warnBelow: 20, errorBelow: 5 },
          { id: 'monthly', type: 'progress', label: '月额度', leftPercent: 'usage.monthly.percent', percentDigits: 1, primary: 'left', resetsAt: 'usage.monthly.resetsAt' },
          { id: 'plan', type: 'text', label: '套餐', value: 'account.plan', format: 'text' },
        ],
        pill: { block: 'wallet', type: 'balance', prefix: '' },
      },
    ],
  };
  const compiled = compileConfig(config);
  assert.deepEqual(compiled.errors, []);
  assert.equal(compiled.providers.length, 1);
  const provider = compiled.providers[0];
  assert.equal(provider.id, 'acme');
  assert.equal(provider.source, 'custom');
  assert.equal(provider.requiresKey, true);
  assert.deepEqual(provider.matches.providers, ['acme', 'acme-official']);
  assert.deepEqual(provider.matches.models, ['acme-*']);

  const seen = [];
  const result = await provider.query({
    key: 'secret+key',
    fetchImpl: async (url, init) => {
      seen.push({ url, init });
      if (url.includes('/v1/account')) return response({ balance: 12.5, plan: 'Pro' });
      return response({ monthly: { percent: 64.5, resetsAt: '2026-12-31T00:00:00Z' } });
    },
  });
  assert.equal(seen.length, 2);
  assert.match(seen[0].url, /token=secret%2Bkey/);
  assert.equal(seen[0].init.headers['X-Api-Key'], 'secret+key');
  assert.equal(seen[0].init.headers.Authorization, undefined);
  assert.equal(result.status, 'ok');
  assert.equal(result.summary[0].text, '$12.50');
  assert.equal(result.summary[0].tone, 'warn');
  const wallet = result.blocks.find((block) => block.id === 'wallet');
  assert.equal(wallet.amount, 12.5);
  const monthly = result.blocks.find((block) => block.id === 'monthly');
  assert.equal(monthly.leftPercent, 64.5);
  assert.equal(monthly.usedPercent, 35.5);
  assert.equal(monthly.resetsAt, Date.parse('2026-12-31T00:00:00Z'));
  const plan = result.blocks.find((block) => block.id === 'plan');
  assert.equal(plan.value, 'Pro');
});

test('自定义进度可由 used/total 计算并按左百分比输出 pill', async () => {
  const compiled = compileConfig({
    version: 1,
    providers: [{
      id: 'meter',
      name: 'Meter',
      requests: { data: { url: 'https://api.meter.test/usage', auth: 'none' } },
      blocks: [{
        id: 'quota',
        type: 'progress',
        label: '额度',
        used: 'data.used',
        total: 'data.total',
        unit: 'M',
        divisor: 1_000_000,
        percentDigits: 2,
      }],
      pill: { block: 'quota', type: 'left-percent', prefix: '月' },
    }],
  });
  assert.deepEqual(compiled.errors, []);
  const provider = compiled.providers[0];
  assert.equal(provider.requiresKey, false);
  const result = await provider.query({
    key: '',
    fetchImpl: async () => response({ used: 2_607_290_000, total: 8_000_000_000 }),
  });
  assert.equal(result.status, 'ok');
  assert.equal(result.blocks[0].usedPercent.toFixed(6), (2_607_290_000 / 8_000_000_000 * 100).toFixed(6));
  assert.equal(result.blocks[0].usedText, '2,607.29M');
  assert.equal(result.blocks[0].totalText, '8,000M');
  assert.equal(result.summary[0].text, '月剩 67.41%');
});

test('配置校验会报告未知字段、模板、引用和重复 provider', () => {
  const compiled = compileConfig({
    version: 1,
    providers: [
      {
        id: 'bad',
        name: 'Bad',
        bogus: true,
        requests: { req: { url: 'https://api.bad.test' } },
        blocks: [{ id: 'x', type: 'text', label: 'X', value: 'req.value' }],
      },
      {
        id: 'tpl',
        name: 'Template',
        keys: ['TPL_KEY'],
        requests: { req: { url: 'https://api.tpl.test/?key={{secret}}' } },
        blocks: [{ id: 'x', type: 'text', label: 'X', value: 'req.value' }],
      },
      {
        id: 'ref',
        name: 'Reference',
        requests: { req: { url: 'https://api.ref.test', auth: 'none' } },
        blocks: [{ id: 'x', type: 'progress', label: 'X', usedPercent: 'req.percent' }],
        pill: { block: 'missing' },
      },
      {
        id: 'deepseek',
        name: 'Conflict',
        requests: { req: { url: 'https://api.conflict.test' } },
        blocks: [{ id: 'x', type: 'text', label: 'X', value: 'req.value' }],
      },
    ],
  });
  assert.equal(compiled.providers.length, 0);
  assert.equal(compiled.errors.length, 4);
  assert.match(compiled.errors[0], /未知字段 bogus/);
  assert.match(compiled.errors[1], /不支持的模板变量/);
  assert.match(compiled.errors[2], /不存在的 block/);
  assert.match(compiled.errors[3], /与内置 provider 或别名冲突/);
});

test('自定义 provider id 不能占用内置 Provider 的匹配别名', () => {
  const compiled = compileConfig({
    version: 1,
    providers: ['deepseek-official', 'stepfun-official'].map((id) => ({
      id,
      name: id,
      requests: { req: { url: `https://api.${id}.test`, auth: 'none' } },
      blocks: [{ id: 'x', type: 'text', label: 'X', value: 'req.value' }],
    })),
  });
  assert.equal(compiled.providers.length, 0);
  assert.equal(compiled.errors.length, 2);
  assert.match(compiled.errors[0], /与内置 provider 或别名冲突/);
});

test('API Key 中的 $ 字符不会展开模板替换', async () => {
  const compiled = compileConfig({
    version: 1,
    providers: [{
      id: 'dollar',
      name: 'Dollar',
      keys: ['DOLLAR_KEY'],
      requests: {
        req: {
          url: 'https://api.dollar.test',
          headers: { 'X-Api-Key': '{{key}}' },
          auth: 'none',
        },
      },
      blocks: [{ id: 'x', type: 'text', label: 'X', value: 'req.value' }],
    }],
  });
  assert.deepEqual(compiled.errors, []);
  const result = await compiled.providers[0].query({
    key: 'x$&y$1$`',
    fetchImpl: async (url, init) => {
      assert.equal(init.headers['X-Api-Key'], 'x$&y$1$`');
      return response({ value: 'ok' });
    },
  });
  assert.equal(result.status, 'ok');
});

test('全部请求失败时错误信息保留首个请求名称', async () => {
  const compiled = compileConfig({
    version: 1,
    providers: [{
      id: 'fails',
      name: 'Fails',
      requests: { broken: { url: 'https://api.fail.test', auth: 'none' } },
      blocks: [{ id: 'x', type: 'text', label: 'X', value: 'broken.value' }],
    }],
  });
  const result = await compiled.providers[0].query({
    key: '',
    fetchImpl: async () => response({}, 403),
  });
  assert.equal(result.status, 'error');
  assert.match(result.error, /请求 broken 失败：接口返回 403/);
});

test('读取不存在配置文件是空结果，损坏 JSON 会报错', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-api-usage-config-'));
  try {
    const missing = loadCustomProviders(join(dir, 'none.json'));
    assert.equal(missing.exists, false);
    assert.deepEqual(missing.errors, []);
    const broken = join(dir, 'broken.json');
    writeFileSync(broken, '{');
    const result = loadCustomProviders(broken);
    assert.equal(result.exists, true);
    assert.match(result.errors[0], /有效的 JSON/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
