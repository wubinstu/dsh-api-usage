import { balanceLevel, formatMoney, parseDeepSeekBalance } from '../core.js';
import { errorMessage, fetchJson } from '../http.js';

const BALANCE_URL = 'https://api.deepseek.com/user/balance';

export const deepseekProvider = {
  id: 'deepseek',
  name: 'DeepSeek',
  order: 10,
  source: 'builtin',
  keys: ['DEEPSEEK_API_KEY', 'DSHA_DEEPSEEK_OFFICIAL_API_KEY'],
  requiresKey: true,
  matches: {
    providers: ['deepseek', 'deepseek-account', 'deepseek-official'],
    models: ['deepseek*'],
  },
  async query({ key, fetchImpl }) {
    if (!key) return { status: 'no-key', error: '未找到 API Key', notices: [], blocks: [], summary: [] };
    try {
      const json = await fetchJson(fetchImpl, BALANCE_URL, {
        headers: { Authorization: `Bearer ${key}` },
      });
      const balance = parseDeepSeekBalance(json);
      if (!balance) {
        return { status: 'unavailable', error: '接口未返回可用余额', notices: [], blocks: [], summary: [] };
      }
      const tone = balanceLevel(balance.total);
      const valueText = formatMoney(balance.total, balance.currency);
      return {
        status: 'ok',
        error: null,
        notices: [],
        blocks: [
          {
            id: 'balance',
            type: 'balance',
            label: '账户余额',
            amount: balance.total,
            currency: balance.currency,
            valueText,
            tone,
          },
          { id: 'period', type: 'period' },
        ],
        summary: [{ blockId: 'balance', text: valueText, tone }],
      };
    } catch (error) {
      return { status: 'error', error: errorMessage(error), notices: [], blocks: [], summary: [] };
    }
  },
};
