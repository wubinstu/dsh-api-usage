import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROVIDERS,
  balanceLevel,
  formatMoney,
  formatPercent,
  formatQuantity,
  getDeepSeekPeriod,
  getGlmPeriod,
  getStepFunPeriod,
  globMatch,
  parseDeepSeekBalance,
  parseStepfunBalance,
  parseStepfunPlan,
  planLevel,
  readPath,
  summarizeStepfunPlan,
  timestampValue,
} from '../src/core.js';

test('DeepSeek 余额选择主币种、跳过零余额并保持确定顺序', () => {
  const parsed = parseDeepSeekBalance({
    is_available: true,
    balance_infos: [
      { currency: 'USD', total_balance: '0.00', granted_balance: '0.00', topped_up_balance: '0.00' },
      { currency: 'CNY', total_balance: '33.02', granted_balance: '1.00', topped_up_balance: '32.02' },
    ],
  });
  assert.equal(parsed.currency, 'CNY');
  assert.equal(parsed.total, 33.02);
  assert.equal(parsed.grant, 1);
  assert.equal(parsed.topup, 32.02);

  const flipped = parseDeepSeekBalance({
    is_available: true,
    balance_infos: [
      { currency: 'CNY', total_balance: '33.02' },
      { currency: 'USD', total_balance: '0.00' },
    ],
  });
  assert.equal(flipped.currency, 'CNY');
  assert.equal(flipped.total, 33.02);
});

test('余额接口缺少有效信息时返回 null，不伪造 0', () => {
  assert.equal(parseDeepSeekBalance({}), null);
  assert.equal(parseDeepSeekBalance({ balance_infos: [] }), null);
  assert.equal(parseDeepSeekBalance({ balance_infos: [{ currency: 'CNY', total_balance: 'unknown' }] }), null);
});

test('StepFun 余额与 Step Plan 套餐摘要保持已知/未知口径', () => {
  const balance = parseStepfunBalance({ balance: '44.33' });
  assert.equal(balance.total, 44.33);
  assert.equal(balance.currency, 'CNY');

  const rawPlan = {
    schema_version: 1,
    observed_at_ms: 1_700_000_000_000,
    scope: 'personal_account',
    plan: { state: 'known', family: 'token', name: 'Step Plan', subscription: { expires_at_ms: 1_800_000_000_000 } },
    quota: {
      state: 'known',
      allowed: true,
      windows: [],
      credit_buckets: [{ type: 'subscription', total: 100_000_000, remaining: 97_640_000, used_percent: 2.36 }],
    },
  };
  const parsed = parseStepfunPlan(rawPlan);
  const summary = summarizeStepfunPlan(parsed);
  assert.equal(summary.kind, 'active');
  assert.equal(summary.planName, 'Step Plan');
  assert.equal(summary.leftPercent, 97.64);
  assert.equal(summary.rows[0].label, '订阅额度');
  assert.equal(summary.expiresAt, 1_800_000_000_000);

  const none = summarizeStepfunPlan(parseStepfunPlan({
    schema_version: 1,
    scope: 'personal_account',
    plan: { state: 'none', family: 'none' },
    quota: { state: 'known', allowed: false, windows: [], credit_buckets: [] },
  }));
  assert.equal(none.kind, 'none');
  assert.equal(summarizeStepfunPlan(parseStepfunPlan({})).kind, 'unavailable');
});

test('余额与百分比阈值与旧版保持一致', () => {
  assert.equal(balanceLevel(51), 'ok');
  assert.equal(balanceLevel(50), 'warn');
  assert.equal(balanceLevel(10), 'err');
  assert.equal(balanceLevel(null), 'na');
  assert.equal(planLevel(30), 'ok');
  assert.equal(planLevel(29.99), 'warn');
  assert.equal(planLevel(10), 'warn');
  assert.equal(planLevel(9.99), 'err');
  assert.equal(planLevel(null), 'na');
});

test('DeepSeek 峰谷时段按北京时间工作日与节假日计算', () => {
  const peak = getDeepSeekPeriod(Date.parse('2026-12-21T10:00:00+08:00'));
  assert.equal(peak.kind, 'peak');
  assert.equal(peak.label, '高峰');
  assert.equal(peak.timeZone, 'Asia/Shanghai');

  const lunch = getDeepSeekPeriod(Date.parse('2026-12-21T12:30:00+08:00'));
  assert.equal(lunch.kind, 'off-peak');
  assert.equal(lunch.nextKind, 'peak');

  const weekend = getDeepSeekPeriod(Date.parse('2026-12-20T10:00:00+08:00'));
  assert.equal(weekend.kind, 'off-peak');
  assert.equal(weekend.reason, 'weekend');

  const holiday = getDeepSeekPeriod(Date.parse('2026-10-01T10:00:00+08:00'));
  assert.equal(holiday.kind, 'off-peak');
  assert.equal(holiday.reason, 'holiday');
});

test('未收录年份返回时段未知而不是误判为低谷', () => {
  const unknown = getDeepSeekPeriod(Date.parse('2029-01-01T10:00:00+08:00'));
  assert.equal(unknown.kind, 'unknown');
  assert.equal(unknown.label, '时段未知');
  assert.equal(unknown.nextAt, null);
  assert.equal(unknown.calendarKnown, false);
});

test('StepFun 峰谷按北京时间周一至周五固定时段计算', () => {
  const peak = getStepFunPeriod(Date.parse('2026-12-21T10:00:00+08:00'));
  assert.equal(peak.kind, 'peak');
  assert.equal(peak.label, '高峰');
  assert.equal(peak.nextLabel, '低谷');
  assert.equal(peak.nextAt, Date.parse('2026-12-21T12:00:00+08:00'));
  assert.equal(peak.timeZone, 'Asia/Shanghai');

  const lunch = getStepFunPeriod(Date.parse('2026-12-21T12:30:00+08:00'));
  assert.equal(lunch.kind, 'off-peak');
  assert.equal(lunch.reason, null);
  assert.equal(lunch.nextAt, Date.parse('2026-12-21T14:00:00+08:00'));

  const weekend = getStepFunPeriod(Date.parse('2026-12-20T10:00:00+08:00'));
  assert.equal(weekend.kind, 'off-peak');
  assert.equal(weekend.reason, 'weekend');
  assert.equal(weekend.nextAt, Date.parse('2026-12-21T09:00:00+08:00'));

  // StepFun 官方分时规则按周一至周五表述，未像 DeepSeek 一样单列法定节假日例外。
  const weekdayHoliday = getStepFunPeriod(Date.parse('2026-10-01T10:00:00+08:00'));
  assert.equal(weekdayHoliday.kind, 'peak');
});

test('GLM 峰谷按北京时间周一至周五 14:00–18:00 计算', () => {
  const morning = getGlmPeriod(Date.parse('2026-12-21T10:00:00+08:00'));
  assert.equal(morning.kind, 'off-peak');
  assert.equal(morning.nextAt, Date.parse('2026-12-21T14:00:00+08:00'));

  const peak = getGlmPeriod(Date.parse('2026-12-21T15:00:00+08:00'));
  assert.equal(peak.kind, 'peak');
  assert.equal(peak.label, '高峰');
  assert.equal(peak.nextAt, Date.parse('2026-12-21T18:00:00+08:00'));
  assert.equal(peak.timeZone, 'Asia/Shanghai');

  const weekend = getGlmPeriod(Date.parse('2026-12-20T15:00:00+08:00'));
  assert.equal(weekend.kind, 'off-peak');
  assert.equal(weekend.reason, 'weekend');
  assert.equal(weekend.nextAt, Date.parse('2026-12-21T14:00:00+08:00'));

  // 官方规则按周一至周五表述，不套用中国法定节假日例外。
  const weekdayHoliday = getGlmPeriod(Date.parse('2026-10-01T15:00:00+08:00'));
  assert.equal(weekdayHoliday.kind, 'peak');
});

test('StepFun 缺少已用字段时由总额与剩余推导已用量', () => {
  const summary = summarizeStepfunPlan(parseStepfunPlan({
    schema_version: 1,
    scope: 'personal_account',
    plan: { state: 'known', family: 'token', name: 'Step Plan' },
    quota: {
      state: 'known',
      allowed: true,
      windows: [],
      credit_buckets: [{
        type: 'subscription',
        total: 8_000_000_000,
        remaining: 7_906_580_000,
        used_percent: 1.16775,
      }],
    },
  }));
  assert.equal(summary.rows[0].usedM, 93.42);
});

test('通用格式化与点路径读取支持零值和未知值', () => {
  assert.equal(formatMoney(0, 'CNY'), '¥0.00');
  assert.equal(formatMoney(null, 'CNY'), '—');
  assert.equal(formatMoney(12.5, 'USD'), '$12.50');
  assert.equal(formatQuantity(2_607_290_000, 'M'), '2,607,290,000M');
  assert.equal(formatPercent(67.3889, 2), '67.39%');
  assert.equal(formatPercent(null), '—');
  assert.equal(timestampValue('2026-12-20T07:53:35.000Z'), Date.parse('2026-12-20T07:53:35.000Z'));
  assert.equal(timestampValue(1_700_000_000), 1_700_000_000_000);
  assert.equal(readPath({ a: { b: [{ c: 0 }] } }, 'a.b[0].c'), 0);
  assert.equal(readPath({ a: { b: 1 } }, 'a.c'), undefined);
  assert.equal(readPath({}, '__proto__.x'), undefined);
  assert.equal(globMatch('deepseek*', 'DeepSeek-Chat'), true);
  assert.equal(globMatch('opencode-go', 'deepseek'), false);
});

test('内置 Provider 元数据包含四个服务且顺序稳定', () => {
  assert.deepEqual(Object.keys(PROVIDERS), ['deepseek', 'stepfun', 'opencode-go', 'glm']);
  assert.deepEqual(Object.values(PROVIDERS).map((provider) => provider.name), ['DeepSeek', 'StepFun', 'OpenCode Go', 'GLM']);
  assert.equal(PROVIDERS['opencode-go'].baseUrl, 'https://opencode.ai');
  assert.equal(PROVIDERS.glm.baseUrl, 'https://open.bigmodel.cn');
});
