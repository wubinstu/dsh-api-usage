import {
  balanceLevel,
  formatMoney,
  formatPercent,
  formatQuantity,
  parseStepfunBalance,
  parseStepfunPlan,
  planLevel,
  summarizeStepfunPlan,
} from '../core.js';
import { errorMessage, fetchJson } from '../http.js';

const BASE_URL = 'https://api.stepfun.com';

function planSummary(plan) {
  if (!plan || plan.kind !== 'active') return null;
  const parts = [];
  if (plan.usedM !== null && plan.usedM !== undefined) {
    parts.push(`用 ${formatQuantity(plan.usedM, 'M')}`);
  }
  if (plan.unlimited) parts.push('不限量');
  else if (plan.leftPercent !== null && plan.leftPercent !== undefined) {
    parts.push(`剩 ${formatPercent(plan.leftPercent, 2)}`);
  }
  if (parts.length === 0) return null;
  const blockId = plan.primary ? `plan-${plan.primary.key}` : 'plan-state';
  return {
    blockId,
    text: parts.join(' '),
    tone: plan.unlimited ? 'na' : planLevel(plan.leftPercent),
  };
}

function planBlocks(plan) {
  const blocks = [];
  if (plan.planName) {
    blocks.push({
      id: 'plan',
      type: 'text',
      label: '套餐',
      value: String(plan.planName),
      format: 'text',
      timestamp: null,
      tone: 'na',
    });
  }
  for (const row of plan.rows) {
    const headText = row.unlimited
      ? '不限量'
      : `用 ${formatQuantity(row.usedM, 'M') ?? '—'} 剩 ${formatPercent(row.leftPercent, 2)}`;
    blocks.push({
      id: `plan-${row.key}`,
      type: 'progress',
      label: row.label,
      usedPercent: row.leftPercent === null || row.leftPercent === undefined ? null : 100 - row.leftPercent,
      leftPercent: row.leftPercent ?? null,
      primary: 'left',
      percentDigits: 2,
      tone: row.unlimited ? 'na' : planLevel(row.leftPercent),
      headText,
      usedText: null,
      totalText: null,
      remainingText: null,
      resetsAt: null,
      expiresAt: null,
      unlimited: row.unlimited === true,
      limited: false,
    });
  }
  return blocks;
}

function timeBlocks(plan) {
  const blocks = [];
  const resetRows = plan.rows.filter((row) => row.resetsAt !== null && row.resetsAt !== undefined);
  const expiryRows = plan.rows.filter((row) => row.expiresAt !== null && row.expiresAt !== undefined);
  for (const row of resetRows) {
    blocks.push({
      id: `plan-${row.key}-reset`,
      type: 'time',
      label: resetRows.length > 1 ? `${row.label}重置` : '重置',
      timestamp: row.resetsAt,
      expiredText: '即将重置',
      tone: 'na',
    });
  }
  for (const row of expiryRows) {
    blocks.push({
      id: `plan-${row.key}-expires`,
      type: 'time',
      label: expiryRows.length > 1 ? `${row.label}到期` : '到期',
      timestamp: row.expiresAt,
      expiredText: '已到期',
      tone: 'na',
    });
  }
  if (plan.expiresAt && !plan.rows.some((row) => row.expiresAt === plan.expiresAt)) {
    blocks.push({
      id: 'plan-expires',
      type: 'time',
      label: '到期',
      timestamp: plan.expiresAt,
      expiredText: '已到期',
      tone: 'na',
    });
  }
  return blocks;
}

export const stepfunProvider = {
  id: 'stepfun',
  name: 'StepFun',
  order: 20,
  source: 'builtin',
  keys: ['STEPFUN_API_KEY', 'STEP_API_KEY'],
  requiresKey: true,
  matches: {
    providers: ['stepfun', 'stepfun-official'],
    models: ['step*', 'stepfun*'],
  },
  async query({ key, fetchImpl }) {
    if (!key) return { status: 'no-key', error: '未找到 API Key', notices: [], blocks: [], summary: [] };
    const headers = { Authorization: `Bearer ${key}` };
    const [balanceResult, planResult] = await Promise.allSettled([
      fetchJson(fetchImpl, `${BASE_URL}/v1/accounts`, { headers }),
      fetchJson(fetchImpl, `${BASE_URL}/step_plan/v1/usage`, { headers }),
    ]);

    const failures = [];
    const blocks = [];
    const summary = [];
    let hasData = false;

    if (balanceResult.status === 'fulfilled') {
      const balance = parseStepfunBalance(balanceResult.value);
      if (balance) {
        const tone = balanceLevel(balance.total);
        const valueText = formatMoney(balance.total, balance.currency);
        blocks.push({
          id: 'balance',
          type: 'balance',
          label: '账户余额',
          amount: balance.total,
          currency: balance.currency,
          valueText,
          tone,
        });
        summary.push({ blockId: 'balance', text: valueText, tone });
        hasData = true;
      } else {
        failures.push({ source: '账户余额', message: '接口未返回可用余额' });
      }
    } else {
      failures.push({ source: '账户余额', message: errorMessage(balanceResult.reason) });
    }

    let plan = null;
    if (planResult.status === 'fulfilled') {
      plan = summarizeStepfunPlan(parseStepfunPlan(planResult.value));
    } else {
      failures.push({ source: 'Step Plan', message: errorMessage(planResult.reason) });
    }

    if (!plan || plan.kind === 'unavailable') {
      if (planResult.status === 'fulfilled') {
        failures.push({ source: 'Step Plan', message: '暂未查询到 Step Plan' });
      }
      blocks.push({
        id: 'plan-state',
        type: 'text',
        label: 'Step Plan',
        value: '暂未查询到',
        format: 'text',
        timestamp: null,
        tone: 'na',
      });
    } else if (plan.kind === 'none') {
      hasData = true;
      blocks.push({
        id: 'plan-state',
        type: 'text',
        label: 'Step Plan',
        value: '未开通',
        format: 'text',
        timestamp: null,
        tone: 'na',
      });
    } else {
      hasData = true;
      blocks.push(...planBlocks(plan));
      blocks.push({ id: 'plan-period', type: 'period' });
      blocks.push(...timeBlocks(plan));
      if (plan.rows.length === 0) {
        failures.push({ source: 'Step Plan', message: '用量未返回' });
      }
      const planSegment = planSummary(plan);
      if (planSegment) summary.push(planSegment);
    }

    if (!hasData) {
      const first = failures[0];
      const notices = failures.slice(1).map((failure) => `${failure.source}：${failure.message}`);
      return {
        status: 'error',
        error: first ? `${first.source}：${first.message}` : '接口未返回可用数据',
        notices,
        blocks: [],
        summary: [],
      };
    }

    return {
      status: 'ok',
      error: null,
      notices: failures.map((failure) => `${failure.source}：${failure.message}`),
      blocks,
      summary,
    };
  },
};
