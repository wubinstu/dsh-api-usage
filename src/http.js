import { REQUEST_TIMEOUT_MS } from './core.js';

export async function fetchJson(fetchImpl, url, options = {}) {
  const {
    method = 'GET',
    headers = {},
    body,
    timeoutMs = REQUEST_TIMEOUT_MS,
  } = options;
  const requestHeaders = { Accept: 'application/json', ...headers };
  const init = {
    method,
    headers: requestHeaders,
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  };
  if (body !== undefined) init.body = body;
  const response = await fetchImpl(url, init);
  if (!response?.ok) throw new Error(`HTTP ${response?.status ?? 0}`);
  return response.json();
}

export function errorMessage(error) {
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return '请求超时';
  const message = String(error?.message || error || '请求失败');
  if (/^HTTP \d+$/.test(message)) return `接口返回 ${message.slice(5)}`;
  if (/invalid json|unexpected token|unexpected end|json/i.test(message)) return '接口响应无法解析';
  return '请求失败';
}
