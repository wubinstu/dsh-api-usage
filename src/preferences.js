import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const MAX_SELECTED_PROVIDERS = 6;
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,47}$/;

export class PreferencesError extends Error {}

export function defaultPreferences() {
  return {
    version: 1,
    selectedIds: [],
    pillMode: 'auto',
    manualProviderId: null,
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function fail(message) {
  throw new PreferencesError(message);
}

function onlyKeys(object, allowed) {
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) fail(`存在未知字段 ${key}`);
  }
}

export function normalizePreferences(raw) {
  if (!isPlainObject(raw)) fail('偏好设置根节点必须是对象');
  onlyKeys(raw, ['version', 'selectedIds', 'pillMode', 'manualProviderId']);
  if (raw.version !== undefined && raw.version !== 1) fail('仅支持 version: 1');
  if (!Array.isArray(raw.selectedIds)) fail('selectedIds 必须是数组');
  if (raw.selectedIds.length > MAX_SELECTED_PROVIDERS) {
    fail(`最多只能选择 ${MAX_SELECTED_PROVIDERS} 个 Provider`);
  }
  const selectedIds = [];
  for (const value of raw.selectedIds) {
    if (typeof value !== 'string' || !ID_PATTERN.test(value)) fail('selectedIds 中存在无效的 Provider ID');
    if (selectedIds.includes(value)) fail(`selectedIds 中存在重复的 Provider ID：${value}`);
    selectedIds.push(value);
  }

  const pillMode = raw.pillMode === undefined ? 'auto' : raw.pillMode;
  if (!['auto', 'manual'].includes(pillMode)) fail('pillMode 只能是 auto 或 manual');

  const manualProviderId = raw.manualProviderId === undefined ? null : raw.manualProviderId;
  if (manualProviderId !== null && (typeof manualProviderId !== 'string' || !ID_PATTERN.test(manualProviderId))) {
    fail('manualProviderId 无效');
  }
  if (pillMode === 'auto' && manualProviderId !== null) {
    fail('自动模式下 manualProviderId 必须为空');
  }
  if (pillMode === 'manual') {
    if (manualProviderId === null) fail('手动模式需要指定 manualProviderId');
    if (!selectedIds.includes(manualProviderId)) fail('manualProviderId 必须是已选择的 Provider');
  }

  return { version: 1, selectedIds, pillMode, manualProviderId };
}

export function loadPreferences(filePath) {
  if (!filePath) {
    return { preferences: defaultPreferences(), error: '未指定偏好设置文件路径', exists: false };
  }
  let text;
  try {
    text = readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { preferences: defaultPreferences(), error: null, exists: false };
    return { preferences: defaultPreferences(), error: '无法读取偏好设置文件，请检查文件权限', exists: false };
  }
  let raw;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { preferences: defaultPreferences(), error: '偏好设置文件不是有效的 JSON', exists: true };
  }
  try {
    return { preferences: normalizePreferences(raw), error: null, exists: true };
  } catch (error) {
    const message = error instanceof PreferencesError ? error.message : '格式无效';
    return { preferences: defaultPreferences(), error: `偏好设置无效：${message}`, exists: true };
  }
}

export function writePreferences(filePath, raw) {
  if (!filePath) throw new PreferencesError('未指定偏好设置文件路径');
  const preferences = normalizePreferences(raw);
  mkdirSync(dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, `${JSON.stringify(preferences, null, 2)}\n`, 'utf8');
    renameSync(temporary, filePath);
  } catch (error) {
    try { unlinkSync(temporary); } catch { /* temporary file may not exist */ }
    throw error;
  }
  return preferences;
}
