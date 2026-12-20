import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../client/client.js', import.meta.url), 'utf8');

function loadPlugin(react) {
  let loaded;
  globalThis.window = {
    __ModuleLoader__: {
      load: (entry) => { loaded = entry; },
    },
  };
  try {
    runInNewContext(source, { window: globalThis.window });
    const plugin = loaded.factory((id) => {
      assert.equal(id, 'react');
      return react;
    });
    let registered;
    const ctx = {
      slots: {
        inject: (key, callback) => {
          assert.equal(key, 'conversation.composer.dock');
          return callback();
        },
        register: (options, component) => {
          registered = { options, component };
          return () => {};
        },
      },
    };
    plugin.apply(ctx);
    return registered;
  } finally {
    delete globalThis.window;
  }
}

function fakeReact(stateValues = []) {
  let stateIndex = 0;
  const Fragment = Symbol('Fragment');
  const React = {
    Fragment,
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useState: (initial) => {
      const value = stateIndex < stateValues.length ? stateValues[stateIndex] : (typeof initial === 'function' ? initial() : initial);
      stateIndex += 1;
      return [value, () => {}];
    },
    useRef: (initial) => ({ current: initial }),
    useId: () => ':r0:',
    useEffect: () => {},
    useCallback: (fn) => fn,
  };
  return React;
}

function collectText(node) {
  if (node === null || node === undefined || node === false) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join('');
  if (node.type && node.type !== 'svg' && node.props?.children) return collectText(node.props.children);
  if (node.props?.children) return collectText(node.props.children);
  return '';
}

function findElement(node, predicate) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
    return null;
  }
  if (predicate(node)) return node;
  if (node.props?.children) return findElement(node.props.children, predicate);
  return null;
}

function expandNode(node, react) {
  if (node === null || node === undefined || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map((child) => expandNode(child, react));
  if (typeof node.type === 'function') return expandNode(node.type(node.props || {}), react);
  if (node.props?.children) {
    return { ...node, props: { ...node.props, children: expandNode(node.props.children, react) } };
  }
  return node;
}

test('客户端只注册 composer dock，使用 register(options, component) 契约', () => {
  const react = fakeReact();
  const registered = loadPlugin(react);
  assert.equal(registered.options.name, 'conversation.composer.dock');
  assert.equal(registered.options.id, 'dsh-api-usage');
  assert.equal(typeof registered.component, 'function');
  assert.equal('render' in registered.options, false);

  const useProjection = () => ({ next: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } });
  const useDocumentPortal = () => 'document-portal';
  const slot = registered.component({ useProjection, useDocumentPortal });
  assert.equal(slot.props.useProjection, useProjection);
  assert.equal(slot.props.useDocumentPortal, useDocumentPortal);
  const tree = slot.type(slot.props);
  assert.equal(tree.type, 'span');
  assert.equal(tree.props.className, 'dau_anchor');
  const button = findElement(tree, (node) => node.type === 'button');
  assert.equal(button.props['aria-expanded'], false);
  assert.equal(button.props['aria-controls'], undefined);
  assert.equal(button.props['aria-haspopup'], 'dialog');
});

test('模型选择器当前为 OpenCode Go 时 pill 显示月剩余百分比', () => {
  const payload = {
    fetchedAt: 1_800_000_000_000,
    providers: [
      {
        id: 'deepseek',
        name: 'DeepSeek',
        source: 'builtin',
        status: 'ok',
        blocks: [
          { id: 'balance', type: 'balance', label: '账户余额', valueText: '¥33.02', tone: 'warn' },
          { id: 'period', type: 'period', period: { label: '高峰', nextLabel: '低谷', nextAt: null } },
        ],
        summary: [{ blockId: 'balance', text: '¥33.02', tone: 'warn' }],
      },
      {
        id: 'opencode-go',
        name: 'OpenCode Go',
        source: 'builtin',
        status: 'ok',
        blocks: [
          { id: 'opencode-monthly', type: 'progress', label: '1 个月', usedPercent: 54, leftPercent: 46, tone: 'ok', percentDigits: 0, primary: 'used' },
        ],
        summary: [{ blockId: 'opencode-monthly', text: '月剩 46%', tone: 'ok' }],
      },
    ],
  };
  const react = fakeReact([false, payload, false, '', Date.now()]);
  const registered = loadPlugin(react);
  const useProjection = () => ({ next: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } });
  const slot = registered.component({ useProjection, useDocumentPortal: () => 'document-portal' });
  const tree = slot.type(slot.props);
  const button = findElement(tree, (node) => node.type === 'button' && node.props.className === 'dau_pill');
  assert.ok(button);
  assert.match(button.props['aria-label'], /OpenCode Go 月剩 46%/);
  assert.match(collectText(button), /OpenCode Go/);
  assert.match(collectText(button), /月剩 46%/);
});

test('DeepSeek 当前模型在 pill 保留峰谷标签，余额与时段不串用', () => {
  const period = {
    kind: 'peak',
    label: '高峰',
    nextLabel: '低谷',
    nextAt: Date.parse('2026-12-21T12:00:00+08:00'),
    reason: null,
    nextCalendarKnown: true,
  };
  const payload = {
    fetchedAt: 1_800_000_000_000,
    providers: [
      {
        id: 'deepseek',
        name: 'DeepSeek',
        source: 'builtin',
        status: 'ok',
        blocks: [
          { id: 'balance', type: 'balance', label: '账户余额', valueText: '¥33.02', tone: 'warn' },
          { id: 'period', type: 'period', period },
        ],
        summary: [{ blockId: 'balance', text: '¥33.02', tone: 'warn' }],
      },
    ],
  };
  const react = fakeReact([false, payload, false, '', Date.parse('2026-12-21T10:00:05+08:00')]);
  const registered = loadPlugin(react);
  const useProjection = () => ({ next: { provider: 'deepseek', model: 'deepseek-chat' } });
  const slot = registered.component({ useProjection, useDocumentPortal: () => 'document-portal' });
  const tree = slot.type(slot.props);
  const button = findElement(tree, (node) => node.type === 'button' && node.props.className === 'dau_pill');
  assert.match(button.props['aria-label'], /DeepSeek ¥33\.02 · 高峰/);
  assert.match(collectText(button), /DeepSeek/);
  assert.match(collectText(button), /高峰/);
});

test('未匹配 Provider 时仍显示通用 API 用量入口', () => {
  const react = fakeReact([false, { fetchedAt: 1, providers: [] }, false, '', Date.now()]);
  const registered = loadPlugin(react);
  const useProjection = () => ({ next: { provider: 'unknown-vendor', model: 'x' } });
  const slot = registered.component({ useProjection, useDocumentPortal: () => 'document-portal' });
  const tree = slot.type(slot.props);
  const button = findElement(tree, (node) => node.type === 'button' && node.props.className === 'dau_pill');
  assert.equal(button.props['aria-label'], 'API 用量');
  assert.match(collectText(button), /API 用量/);
});

test('每 60 秒刷新、支持 POST 手动刷新并取消过期请求', () => {
  assert.match(source, /REFRESH_MS = 60_000/);
  assert.match(source, /const STATE_URL = '\/dsh-api-usage\/state'/);
  assert.match(source, /force \? 'POST' : 'GET'/);
  assert.match(source, /requestId\.current/);
  assert.match(source, /abortRef\.current\?\.abort\(\)/);
  assert.match(source, /!loadingRef\.current/);
  assert.match(source, /更新失败，显示缓存/);
  assert.match(source, /if \(id !== requestId\.current\) return;/);
});

test('展开面板通过 document portal 渲染且不参与 dock 布局', () => {
  assert.match(source, /useDocumentPortal/);
  assert.match(source, /h\(Portal, null,/);
  assert.match(source, /position:fixed; z-index:1100;/);
  assert.match(source, /positionAnchor: anchorName/);
  assert.match(source, /role: 'dialog'/);
  assert.match(source, /aria-controls': dialog\.open \? dialog\.panelId : undefined/);
});

test('支持 Escape 与 pointerdown/click 关闭并正确清理监听器', () => {
  assert.match(source, /addEventListener\('pointerdown', onPointerDown, true\)/);
  assert.match(source, /addEventListener\('click', onClick, true\)/);
  assert.match(source, /addEventListener\('keydown', onKeyDown\)/);
  assert.match(source, /removeEventListener\('pointerdown', onPointerDown, true\)/);
  assert.match(source, /removeEventListener\('click', onClick, true\)/);
  assert.match(source, /removeEventListener\('keydown', onKeyDown\)/);
  assert.match(source, /event\.key === 'Escape'/);
});

test('打开时聚焦面板，Escape 关闭后还原到触发按钮', () => {
  assert.match(source, /triggerRef = React\.useRef\(null\)/);
  assert.match(source, /panelRef\.current\?\.focus\(\)/);
  assert.match(source, /triggerRef\.current\?\.focus\(\)/);
  assert.match(source, /restoreFocusRef\.current = true/);
  assert.match(source, /tabIndex: -1/);
});

test('刷新时间不进入 live region，查询错误由独立状态区播报', () => {
  assert.match(source, /className: 'dau_sr', role: 'status', 'aria-live': 'polite'/);
  assert.doesNotMatch(source, /className: 'dau_meta', role: 'status'/);
});

test('状态条遵循原生可收缩 pill 布局且不撑开 dock', () => {
  assert.doesNotMatch(source, /dsu_dot|renderLogo/);
  assert.match(source, /\.dau_anchor \{ display:inline-flex; min-width:0;/);
  assert.match(source, /\.dau_label \{ min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; \}/);
  assert.match(source, /\.dau_pill svg \{ width:14px; height:14px; flex:none; \}/);
  assert.match(source, /@media \(hover: hover\) \{ \.dau_pill:hover/);
  assert.match(source, /h\('span', \{ className: 'dau_label' \}/);
  assert.doesNotMatch(source, /(?:^|[;{]\s*)width:100%;/m);
  assert.doesNotMatch(source, /font-style\s*:\s*italic/);
});

test('进度条与详情样式区分状态色并保留紧凑网格', () => {
  assert.match(source, /\.dau_details dd\.dau_ok, \.dau_metric_value\.dau_ok \{ color:var\(--dsw-alias-state-success-primary\); \}/);
  assert.match(source, /\.dau_bar_fill\.dau_warn \{ background:var\(--dsw-alias-state-warn-primary\); \}/);
  assert.match(source, /\.dau_details \{ display:grid; grid-template-columns:minmax\(76px, auto\) minmax\(0, 1fr\);/);
  assert.match(source, /\.dau_details dd \{ color:var\(--dsw-alias-label-secondary\); font-variant-numeric:tabular-nums; text-align:right;/);
  assert.match(source, /const mainLabel = block\.unlimited \? '额度' : block\.primary === 'left' \? '剩余' : '已用';/);
  assert.match(source, /leftPercent/);
  assert.match(source, /right/);
  assert.doesNotMatch(source, /dsu_/);
});

test('面板标题仅显示 Provider 名称，StepFun 详情左右对齐且峰谷在重置到期之前', () => {
  const now = Date.parse('2026-12-20T12:28:00+08:00');
  const period = {
    kind: 'off-peak',
    label: '低谷',
    nextKind: 'peak',
    nextLabel: '高峰',
    nextAt: Date.parse('2026-12-21T09:00:00+08:00'),
    nextCalendarKnown: true,
    reason: 'weekend',
  };
  const payload = {
    fetchedAt: now,
    configErrors: [],
    providers: [
      {
        id: 'stepfun',
        name: 'StepFun',
        source: 'builtin',
        status: 'ok',
        blocks: [
          { id: 'balance', type: 'balance', label: '账户余额', valueText: '¥0.00', tone: 'err' },
          {
            id: 'plan-subscription',
            type: 'progress',
            label: '订阅额度',
            leftPercent: 98.83,
            primary: 'left',
            percentDigits: 2,
            tone: 'ok',
            headText: '用 93.42M 剩 98.83%',
            usedText: null,
            totalText: null,
            remainingText: null,
            unlimited: false,
            limited: false,
          },
          { id: 'plan-period', type: 'period', period },
          {
            id: 'plan-subscription-reset',
            type: 'time',
            label: '重置',
            timestamp: Date.parse('2026-12-24T10:00:00+08:00'),
            expiredText: '即将重置',
            tone: 'na',
          },
          {
            id: 'plan-subscription-expires',
            type: 'time',
            label: '到期',
            timestamp: Date.parse('2026-12-24T10:45:00+08:00'),
            expiredText: '已到期',
            tone: 'na',
          },
        ],
        summary: [
          { blockId: 'balance', text: '¥0.00', tone: 'err' },
          { blockId: 'plan-subscription', text: '用 93.42M 剩 98.83%', tone: 'ok' },
        ],
      },
      {
        id: 'opencode-go',
        name: 'OpenCode Go',
        source: 'builtin',
        status: 'ok',
        blocks: [{
          id: 'opencode-monthly',
          type: 'progress',
          label: '1 个月',
          leftPercent: 50,
          usedPercent: 50,
          primary: 'used',
          percentDigits: 0,
          tone: 'ok',
          resetsAt: Date.parse('2027-01-19T08:20:02.000Z'),
          unlimited: false,
          limited: false,
        }],
        summary: [{ blockId: 'opencode-monthly', text: '月剩 50%', tone: 'ok' }],
      },
    ],
  };
  const react = fakeReact([true, payload, false, '', now, now]);
  const registered = loadPlugin(react);
  const slot = registered.component({
    useProjection: () => ({ next: { provider: 'stepfun', model: 'step-3' } }),
    useDocumentPortal: () => 'document-portal',
  });
  const tree = expandNode(slot.type(slot.props), react);
  const panel = findElement(tree, (node) => node.props?.className === 'dau_panel');
  assert.ok(panel);
  assert.deepEqual(
    panel.props.children.slice(0, 3).map((child) => child.props.className),
    ['dau_title', 'dau_meta', 'dau_title_rule'],
  );

  const pill = findElement(tree, (node) => node.type === 'button' && node.props.className === 'dau_pill');
  assert.ok(pill);
  assert.match(pill.props['aria-label'], /^StepFun ¥0\.00 用 93\.42M 剩 98\.83%/);

  const stepfunSection = findElement(tree, (node) => node.props?.className === 'dau_section'
    && collectText(node).includes('StepFun'));
  assert.ok(stepfunSection);
  const stepfunTitle = findElement(stepfunSection, (node) => node.props?.className === 'dau_section_title');
  assert.equal(collectText(stepfunTitle), 'StepFun');
  const opencodeSection = findElement(tree, (node) => node.props?.className === 'dau_section'
    && collectText(node).includes('OpenCode Go'));
  assert.ok(opencodeSection);
  const opencodeTitle = findElement(opencodeSection, (node) => node.props?.className === 'dau_section_title');
  assert.equal(collectText(opencodeTitle), 'OpenCode Go');

  const metric = findElement(tree, (node) => node.props?.className === 'dau_metric'
    && collectText(node).includes('订阅额度'));
  assert.ok(metric);
  assert.match(collectText(metric), /用 93\.42M 剩 98\.83%/);
  assert.doesNotMatch(collectText(metric), /已用/);
  assert.doesNotMatch(collectText(metric), /7,906\.58M/);
  assert.doesNotMatch(collectText(metric), /重置|到期/);

  const stepfunText = collectText(stepfunSection);
  assert.ok(stepfunText.indexOf('峰谷时段') >= 0);
  assert.ok(stepfunText.indexOf('峰谷时段') < stepfunText.indexOf('重置'));
  assert.ok(stepfunText.indexOf('距切换') < stepfunText.indexOf('到期'));
  assert.doesNotMatch(stepfunText, /重置：|到期：/);
  const detailRows = findElement(stepfunSection, (node) => node.props?.className === 'dau_details'
    && collectText(node).includes('峰谷时段'));
  assert.ok(detailRows);
  assert.match(collectText(detailRows), /峰谷时段低谷（周末）/);
  assert.match(collectText(detailRows), /距切换20小时 32分（转高峰）/);
  assert.match(collectText(detailRows), /重置\d{2}\/\d{2} \d{2}:\d{2}（还有 /);
  assert.match(collectText(detailRows), /到期\d{2}\/\d{2} \d{2}:\d{2}（还有 /);

  const resetRows = findElement(opencodeSection, (node) => node.props?.className === 'dau_details'
    && collectText(node).includes('重置'));
  assert.ok(resetRows);
  assert.doesNotMatch(collectText(resetRows), /2027/);
  assert.match(collectText(resetRows), /重置\d{2}\/\d{2} \d{2}:\d{2}/);
});
