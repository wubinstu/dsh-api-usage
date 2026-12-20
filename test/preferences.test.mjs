import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MAX_SELECTED_PROVIDERS,
  PreferencesError,
  defaultPreferences,
  loadPreferences,
  normalizePreferences,
  writePreferences,
} from '../src/preferences.js';

test('偏好规范校验已选 Provider、顺序与手动胶囊状态', () => {
  assert.deepEqual(defaultPreferences(), {
    version: 1,
    selectedIds: [],
    pillMode: 'auto',
    manualProviderId: null,
  });
  assert.deepEqual(normalizePreferences({
    selectedIds: ['stepfun', 'deepseek'],
    pillMode: 'manual',
    manualProviderId: 'deepseek',
  }), {
    version: 1,
    selectedIds: ['stepfun', 'deepseek'],
    pillMode: 'manual',
    manualProviderId: 'deepseek',
  });
  assert.throws(() => normalizePreferences({
    selectedIds: ['deepseek', 'deepseek'],
  }), PreferencesError);
  assert.throws(() => normalizePreferences({
    selectedIds: Array.from({ length: MAX_SELECTED_PROVIDERS + 1 }, (_, index) => `p${index}`),
  }), /最多只能选择 6 个/);
  assert.throws(() => normalizePreferences({
    selectedIds: ['deepseek'],
    pillMode: 'manual',
    manualProviderId: 'stepfun',
  }), /manualProviderId 必须是已选择的 Provider/);
  assert.throws(() => normalizePreferences({
    selectedIds: ['deepseek'],
    pillMode: 'auto',
    manualProviderId: 'deepseek',
  }), /自动模式下 manualProviderId 必须为空/);
  assert.throws(() => normalizePreferences({
    selectedIds: ['deepseek'],
    unknown: true,
  }), /存在未知字段 unknown/);
});

test('偏好文件不存在时返回空面板默认值，损坏文件单独报错', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-api-usage-preferences-'));
  try {
    const path = join(dir, 'preferences.json');
    const missing = loadPreferences(path);
    assert.deepEqual(missing.preferences, defaultPreferences());
    assert.equal(missing.error, null);
    assert.equal(missing.exists, false);

    writeFileSync(path, '{not json', 'utf8');
    const broken = loadPreferences(path);
    assert.deepEqual(broken.preferences, defaultPreferences());
    assert.match(broken.error, /不是有效的 JSON/);

    writeFileSync(path, JSON.stringify({ selectedIds: 'oops' }), 'utf8');
    const invalid = loadPreferences(path);
    assert.deepEqual(invalid.preferences, defaultPreferences());
    assert.match(invalid.error, /偏好设置无效/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('偏好写入创建目录并原子替换已有文件', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-api-usage-preferences-write-'));
  try {
    const path = join(dir, 'nested', 'preferences.json');
    const first = writePreferences(path, {
      selectedIds: ['deepseek'],
      pillMode: 'auto',
      manualProviderId: null,
    });
    assert.deepEqual(first.selectedIds, ['deepseek']);
    writePreferences(path, {
      selectedIds: ['deepseek', 'stepfun'],
      pillMode: 'manual',
      manualProviderId: 'stepfun',
    });
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), {
      version: 1,
      selectedIds: ['deepseek', 'stepfun'],
      pillMode: 'manual',
      manualProviderId: 'stepfun',
    });
    assert.equal(loadPreferences(path).error, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
