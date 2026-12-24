import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../client/client.js', import.meta.url), 'utf8');

function loadPlugin(react, runtime = {}) {
  let loaded;
  globalThis.window = {
    ...(runtime.window || {}),
    __ModuleLoader__: {
      load: (entry) => { loaded = entry; },
    },
  };
  try {
    const documentStub = { hidden: false, addEventListener() {}, removeEventListener() {} };
    runInNewContext(source, {
      window: globalThis.window,
      fetch: runtime.fetchImpl || (async () => { throw new Error('unexpected fetch'); }),
      AbortController,
      document: documentStub,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      Node: function Node() {},
    });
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

function createReactRuntime({ states = {}, refs = {}, layoutEffects = null } = {}) {
  const instances = new Map();
  const Fragment = Symbol('Fragment');
  let current = null;
  let rerender = () => {};

  function instanceFor(name) {
    if (!instances.has(name)) {
      instances.set(name, {
        name,
        stateValues: [...(states[name] || [])],
        stateIndex: 0,
        refs: [],
        refIndex: 0,
        idIndex: 0,
      });
    }
    return instances.get(name);
  }

  const React = {
    Fragment,
    createElement: (type, props, ...children) => ({
      type,
      props: {
        ...props,
        ...(children.length > 0 ? { children: children.length === 1 ? children[0] : children } : {}),
      },
    }),
    useState: (initial) => {
      const instance = current;
      const index = instance.stateIndex;
      instance.stateIndex += 1;
      if (index >= instance.stateValues.length) {
        instance.stateValues[index] = typeof initial === 'function' ? initial() : initial;
      }
      const setState = (next) => {
        const value = typeof next === 'function' ? next(instance.stateValues[index]) : next;
        if (Object.is(value, instance.stateValues[index])) return;
        instance.stateValues[index] = value;
        rerender();
      };
      return [instance.stateValues[index], setState];
    },
    useRef: (initial) => {
      const instance = current;
      const index = instance.refIndex;
      instance.refIndex += 1;
      if (index >= instance.refs.length) {
        const seeded = refs[instance.name];
        const value = seeded && index < seeded.length ? seeded[index] : initial;
        instance.refs[index] = { current: value };
      }
      return instance.refs[index];
    },
    useId: () => {
      const instance = current;
      const id = `:r${instance.idIndex}:`;
      instance.idIndex += 1;
      return id;
    },
    useEffect: () => {},
    useLayoutEffect: layoutEffects ? (effect) => { layoutEffects.push(effect); } : () => {},
    useCallback: (fn) => fn,
  };

  function renderNode(node) {
    if (node === null || node === undefined || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(renderNode);
    if (typeof node.type === 'function') {
      const name = node.type.name || 'Anonymous';
      const instance = instanceFor(name);
      const previous = current;
      instance.stateIndex = 0;
      instance.refIndex = 0;
      instance.idIndex = 0;
      current = instance;
      let output;
      try {
        output = node.type(node.props || {});
      } finally {
        current = previous;
      }
      return renderNode(output);
    }
    if (node.props?.children !== undefined) {
      return { ...node, props: { ...node.props, children: renderNode(node.props.children) } };
    }
    return node;
  }

  function mount(root) {
    let tree;
    rerender = () => { tree = renderNode(root); };
    rerender();
    return {
      get tree() { return tree; },
      rerender,
    };
  }

  return { React, mount };
}

function collectText(node) {
  if (node === null || node === undefined || node === false) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join('');
  if (node.props?.children !== undefined) return collectText(node.props.children);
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
  if (node.props?.children !== undefined) return findElement(node.props.children, predicate);
  return null;
}

function findAll(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  if (node.props?.children !== undefined) findAll(node.props.children, predicate, out);
  return out;
}

const DEFAULT_PREFS = { version: 1, selectedIds: [], pillMode: 'auto', manualProviderId: null };

function providerEntry(id, name, blocks = [], extra = {}) {
  return {
    id,
    name,
    order: 1,
    source: 'builtin',
    status: 'ok',
    error: null,
    notices: [],
    blocks,
    summary: extra.summary || [],
    matches: extra.matches || { providers: [id], models: [] },
    detection: extra.detection || { key: 'found', dsh: 'available' },
    ...extra,
  };
}

function catalogEntry(id, name, detection = { key: 'found', dsh: 'available' }) {
  return {
    id,
    name,
    order: 1,
    source: 'builtin',
    requiresKey: true,
    matches: { providers: [id], models: [] },
    detection,
  };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function mountUsage({
  payload,
  preferences,
  open = false,
  pickerOpen = false,
  now = Date.parse('2026-12-20T12:28:00+08:00'),
  projection = { next: { provider: 'deepseek', model: 'deepseek-chat' } },
  fetchImpl = async () => { throw new Error('unexpected fetch'); },
}) {
  const prefs = preferences || payload?.preferences || DEFAULT_PREFS;
  const runtime = createReactRuntime({
    states: {
      StatusBar: [open, payload, false, '', prefs, false, '', now],
      Dashboard: [now, pickerOpen],
    },
    refs: {
      StatusBar: [null, null, null, false, 0, false, null, prefs, false],
    },
  });
  const registered = loadPlugin(runtime.React, { fetchImpl });
  const slot = registered.component({
    useProjection: () => projection,
    useDocumentPortal: () => 'document-portal',
  });
  return { slot, view: runtime.mount(slot), registered, prefs };
}

function pillOf(view) {
  const pill = findElement(view.tree, (node) => node.type === 'button' && node.props.className === 'dau_pill');
  assert.ok(pill);
  return pill;
}

function buttonByText(tree, text, className) {
  const button = findElement(tree, (node) => node.type === 'button'
    && (!className || node.props.className === className)
    && collectText(node).includes(text));
  assert.ok(button, `missing button ${text}`);
  return button;
}

function makePreferencesFetch(initialPreferences, statePayload) {
  const calls = [];
  let current = initialPreferences;
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
    if (url === '/dsh-api-usage/preferences') {
      current = JSON.parse(options.body);
      return jsonResponse({ preferences: current });
    }
    if (url === '/dsh-api-usage/state') {
      return jsonResponse({ ...statePayload, preferences: current, fetchedAt: Date.now() });
    }
    throw new Error(`unexpected ${url}`);
  };
  return { fetchImpl, calls };
}

test('客户端只注册 composer dock，使用 register(options, component) 契约', () => {
  const { slot, registered } = mountUsage({ payload: null });
  assert.equal(registered.options.name, 'conversation.composer.dock');
  assert.equal(registered.options.id, 'dsh-api-usage');
  assert.equal(registered.options.order, 2);
  assert.equal(registered.options.label, 'API 用量');
  assert.equal(typeof registered.component, 'function');
  assert.equal('render' in registered.options, false);
  assert.equal(slot.props.useProjection.name, 'useProjection');
  assert.equal(slot.props.useDocumentPortal.name, 'useDocumentPortal');
});

test('首次使用为空 1×1 面板，胶囊显示无提供商并提供入口', () => {
  const payload = {
    fetchedAt: 1_800_000_000_000,
    providers: [],
    catalog: [catalogEntry('deepseek', 'DeepSeek')],
    configErrors: [],
    preferences: DEFAULT_PREFS,
  };
  const { view } = mountUsage({ payload, open: true });
  const pill = pillOf(view);
  assert.equal(collectText(pill), '无提供商');
  assert.equal(pill.props['aria-label'], '无提供商');
  assert.equal(pill.props.title, '当前无提供商，请先添加一个提供商');
  assert.equal(pill.props['aria-expanded'], true);
  assert.equal(pill.props['aria-controls'], 'dsh-api-usage-panel-r0');

  const panel = findElement(view.tree, (node) => node.props?.className === 'dau_panel');
  assert.ok(panel);
  const emptySlot = findElement(panel, (node) => node.props?.className === 'dau_slot_empty');
  assert.ok(emptySlot);
  assert.match(collectText(emptySlot), /^1还没有添加提供商从内置 Provider 或 providers\.json 添加后，这里会显示额度卡片。\+ 添加提供商$/);
  const grid = findElement(panel, (node) => node.props?.className === 'dau_grid');
  assert.equal(grid.props['data-cols'], 1);
  assert.equal(grid.props['data-rows'], 1);
});

test('胶囊仅跟随已添加卡片：自动匹配当前模型，不匹配不回退第一张', () => {
  const payload = {
    fetchedAt: 1_800_000_000_000,
    providers: [
      providerEntry('deepseek', 'DeepSeek', [
        { id: 'balance', type: 'balance', label: '账户余额', valueText: '¥33.02', tone: 'warn' },
      ], { summary: [{ blockId: 'balance', text: '¥33.02', tone: 'warn' }] }),
    ],
    preferences: { version: 1, selectedIds: ['deepseek'], pillMode: 'auto', manualProviderId: null },
  };
  const matched = mountUsage({
    payload,
    projection: { next: { provider: 'deepseek', model: 'deepseek-chat' } },
  });
  assert.equal(pillOf(matched.view).props['aria-label'], 'DeepSeek ¥33.02');

  const unmatched = mountUsage({
    payload,
    projection: { next: { provider: 'opencode-go', model: 'glm-5' } },
  });
  const pill = pillOf(unmatched.view);
  assert.equal(collectText(pill), 'API 用量 · 未匹配');
  assert.equal(pill.props['aria-label'], 'API 用量 · 未匹配');
});

test('已保存的 Provider 定义丢失时保持占位卡片且胶囊不重复状态文案', () => {
  const payload = {
    fetchedAt: 1_800_000_000_000,
    providers: [],
    catalog: [],
    preferences: { version: 1, selectedIds: ['ghost'], pillMode: 'auto', manualProviderId: null },
  };
  const { view } = mountUsage({
    payload,
    open: true,
    projection: { next: { provider: 'ghost', model: 'ghost-model' } },
  });
  assert.equal(pillOf(view).props['aria-label'], 'Provider 定义不可用');
  const card = findElement(view.tree, (node) => node.type === 'section' && node.props.className === 'dau_card');
  assert.ok(card);
  assert.equal(collectText(findElement(card, (node) => node.props?.className === 'dau_card_name')), 'Provider 定义不可用');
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
      providerEntry('deepseek', 'DeepSeek', [
        { id: 'balance', type: 'balance', label: '账户余额', valueText: '¥33.02', tone: 'warn' },
        { id: 'period', type: 'period', period },
      ], { summary: [{ blockId: 'balance', text: '¥33.02', tone: 'warn' }] }),
    ],
    preferences: { version: 1, selectedIds: ['deepseek'], pillMode: 'auto', manualProviderId: null },
  };
  const { view } = mountUsage({
    payload,
    now: Date.parse('2026-12-21T10:00:05+08:00'),
    projection: { next: { provider: 'deepseek', model: 'deepseek-chat' } },
  });
  const pill = pillOf(view);
  assert.equal(collectText(pill), 'DeepSeek¥33.02·高峰');
  assert.equal(pill.props['aria-label'], 'DeepSeek ¥33.02 · 高峰');
});

test('GLM 当前模型在 pill 显示 5 小时剩余并保留峰谷标签', () => {
  const period = {
    kind: 'off-peak',
    label: '低谷',
    nextLabel: '高峰',
    nextAt: Date.parse('2026-12-21T14:00:00+08:00'),
    reason: null,
    nextCalendarKnown: true,
  };
  const payload = {
    fetchedAt: 1_800_000_000_000,
    providers: [
      providerEntry('glm', 'GLM', [
        {
          id: 'glm-five-hour',
          type: 'progress',
          label: '5 小时',
          usedPercent: 62.8,
          leftPercent: 37.2,
          tone: 'ok',
        },
        { id: 'glm-period', type: 'period', period },
      ], {
        summary: [{ blockId: 'glm-five-hour', text: '5 小时剩 37.2%', tone: 'ok' }],
        matches: { providers: ['zai-coding-cn'], models: ['glm*'] },
      }),
    ],
    preferences: { version: 1, selectedIds: ['glm'], pillMode: 'auto', manualProviderId: null },
  };
  const { view } = mountUsage({
    payload,
    now: Date.parse('2026-12-21T10:00:05+08:00'),
    projection: { next: { provider: 'zai-coding-cn', model: 'glm-5.4' } },
  });
  const pill = pillOf(view);
  assert.equal(collectText(pill), 'GLM5 小时剩 37.2%·低谷');
  assert.equal(pill.props['aria-label'], 'GLM 5 小时剩 37.2% · 低谷');
});

test('手动固定胶囊可用恢复自动，移除手动卡片回自动模式', async () => {
  const payload = {
    fetchedAt: 1_800_000_000_000,
    providers: [
      providerEntry('deepseek', 'DeepSeek', [
        { id: 'balance', type: 'balance', label: '账户余额', valueText: '¥33.02', tone: 'warn' },
      ], { summary: [{ blockId: 'balance', text: '¥33.02', tone: 'ok' }] }),
      providerEntry('stepfun', 'StepFun', [
        { id: 'balance', type: 'balance', label: '账户余额', valueText: '¥0.00', tone: 'err' },
      ], { summary: [{ blockId: 'balance', text: '¥0.00', tone: 'err' }] }),
    ],
    catalog: [catalogEntry('deepseek', 'DeepSeek'), catalogEntry('stepfun', 'StepFun')],
    preferences: { version: 1, selectedIds: ['deepseek', 'stepfun'], pillMode: 'auto', manualProviderId: null },
  };
  const mock = makePreferencesFetch(payload.preferences, payload);
  const { view } = mountUsage({
    payload,
    open: true,
    projection: { next: { provider: 'deepseek', model: 'deepseek-chat' } },
    fetchImpl: mock.fetchImpl,
  });
  assert.equal(pillOf(view).props['aria-label'], 'DeepSeek ¥33.02');

  const stepfunCard = findElement(view.tree, (node) => node.type === 'section'
    && node.props['aria-label'] === 'StepFun（位置 2）');
  const selectButton = buttonByText(stepfunCard, '选择', 'dau_card_btn');
  await selectButton.props.onClick();
  assert.deepEqual(mock.calls.at(-1).body, {
    version: 1,
    selectedIds: ['deepseek', 'stepfun'],
    pillMode: 'manual',
    manualProviderId: 'stepfun',
  });
  assert.equal(pillOf(view).props['aria-label'], 'StepFun ¥0.00');

  const restore = buttonByText(view.tree, '恢复自动', 'dau_tool');
  await restore.props.onClick();
  assert.deepEqual(mock.calls.at(-1).body, {
    version: 1,
    selectedIds: ['deepseek', 'stepfun'],
    pillMode: 'auto',
    manualProviderId: null,
  });
  assert.equal(pillOf(view).props['aria-label'], 'DeepSeek ¥33.02');

  const stepfunCardAgain = findElement(view.tree, (node) => node.type === 'section'
    && node.props['aria-label'] === 'StepFun（位置 2）');
  await buttonByText(stepfunCardAgain, '选择', 'dau_card_btn').props.onClick();
  const removeButton = findElement(view.tree, (node) => node.props?.className === 'dau_card_btn'
    && node.props['aria-label'] === '移除 StepFun');
  await removeButton.props.onClick();
  assert.deepEqual(mock.calls.at(-1).body, {
    version: 1,
    selectedIds: ['deepseek'],
    pillMode: 'auto',
    manualProviderId: null,
  });
  assert.equal(pillOf(view).props['aria-label'], 'DeepSeek ¥33.02');
  assert.equal(findElement(view.tree, (node) => node.props['aria-label'] === 'StepFun（位置 2）'), null);
});

test('卡片数量自动决定网格布局，上限 6 且空格显示编号和添加按钮', async () => {
  const ids = ['deepseek', 'stepfun', 'opencode-go', 'p1', 'p2', 'p3'];
  const names = ['DeepSeek', 'StepFun', 'OpenCode Go', 'Provider 4', 'Provider 5', 'Provider 6'];
  const catalog = ids.map((id, index) => catalogEntry(id, names[index]));
  const makePayload = (count) => {
    const selectedIds = ids.slice(0, count);
    return {
      fetchedAt: 1_800_000_000_000,
      providers: selectedIds.map((id, index) => providerEntry(id, names[index], [], {
        matches: { providers: [id], models: [] },
      })),
      catalog,
      preferences: { version: 1, selectedIds, pillMode: 'auto', manualProviderId: null },
    };
  };
  const expected = [
    { cols: 1, rows: 1, cards: 0, empty: 1, addSlots: 0 },
    { cols: 1, rows: 1, cards: 1, empty: 0, addSlots: 0 },
    { cols: 1, rows: 2, cards: 2, empty: 0, addSlots: 0 },
    { cols: 1, rows: 3, cards: 3, empty: 0, addSlots: 0 },
    { cols: 2, rows: 2, cards: 4, empty: 0, addSlots: 0 },
    { cols: 2, rows: 3, cards: 5, empty: 0, addSlots: 1 },
    { cols: 2, rows: 3, cards: 6, empty: 0, addSlots: 0 },
  ];
  for (let count = 0; count <= 6; count += 1) {
    const payload = makePayload(count);
    const { view } = mountUsage({ payload, open: true });
    const grid = findElement(view.tree, (node) => node.props?.className === 'dau_grid');
    assert.ok(grid);
    assert.equal(grid.props['data-cols'], expected[count].cols, `count ${count} cols`);
    assert.equal(grid.props['data-rows'], expected[count].rows, `count ${count} rows`);
    const cards = findAll(grid, (node) => node.type === 'section' && node.props.className === 'dau_card');
    assert.equal(cards.length, expected[count].cards, `count ${count} cards`);
    assert.equal(findAll(grid, (node) => node.props?.className === 'dau_slot_empty').length, expected[count].empty);
    const addSlots = findAll(grid, (node) => node.props?.className === 'dau_slot_add');
    assert.equal(addSlots.length, expected[count].addSlots, `count ${count} add slots`);
    if (count === 5) {
      assert.equal(collectText(addSlots[0]), '6+添加提供商');
    }
    const badgeNumbers = findAll(grid, (node) => node.props?.className === 'dau_num')
      .map((node) => collectText(node));
    if (count > 0) assert.deepEqual(badgeNumbers.slice(0, count), ids.slice(0, count).map((_, i) => String(i + 1)));
  }
});

test('前后移交换位置并重新编号，添加只来自 Provider 目录且可添加未检测到 Key 的项', async () => {
  const payload = {
    fetchedAt: 1_800_000_000_000,
    providers: [
      providerEntry('deepseek', 'DeepSeek'),
      providerEntry('stepfun', 'StepFun'),
    ],
    catalog: [
      catalogEntry('deepseek', 'DeepSeek', { key: 'found', dsh: 'available' }),
      catalogEntry('stepfun', 'StepFun', { key: 'missing', dsh: 'unavailable' }),
    ],
    preferences: { version: 1, selectedIds: ['deepseek', 'stepfun'], pillMode: 'auto', manualProviderId: null },
  };
  const mock = makePreferencesFetch(payload.preferences, payload);
  const { view } = mountUsage({ payload, open: true, fetchImpl: mock.fetchImpl });

  const firstCard = findElement(view.tree, (node) => node.props['aria-label'] === 'DeepSeek（位置 1）');
  const moveBack = findElement(firstCard, (node) => node.props?.className === 'dau_card_btn'
    && node.props['aria-label'] === '后移 DeepSeek');
  await moveBack.props.onClick();
  assert.deepEqual(mock.calls.at(-1).body.selectedIds, ['stepfun', 'deepseek']);
  const cards = findAll(view.tree, (node) => node.type === 'section' && node.props.className === 'dau_card');
  assert.deepEqual(cards.map((card) => card.props['aria-label']), ['StepFun（位置 1）', 'DeepSeek（位置 2）']);
  assert.ok(findElement(cards[0], (node) => collectText(node) === '1'));

  const removeStepfun = findElement(cards[0], (node) => node.props?.className === 'dau_card_btn'
    && node.props['aria-label'] === '移除 StepFun');
  await removeStepfun.props.onClick();
  assert.deepEqual(mock.calls.at(-1).body.selectedIds, ['deepseek']);
  const afterRemove = findAll(view.tree, (node) => node.type === 'section' && node.props.className === 'dau_card');
  assert.deepEqual(afterRemove.map((card) => card.props['aria-label']), ['DeepSeek（位置 1）']);

  const addButton = buttonByText(view.tree, '+ 添加', 'dau_tool');
  addButton.props.onClick();
  const picker = findElement(view.tree, (node) => node.props?.className === 'dau_picker');
  assert.ok(picker);
  assert.match(collectText(picker), /未检测到 Key/);
  assert.match(collectText(picker), /DSH 不可用/);
  const stepfunRow = findElement(picker, (node) => node.props?.className === 'dau_pick_row'
    && collectText(node).includes('StepFun'));
  const addStepfun = findElement(stepfunRow, (node) => node.props?.className === 'dau_pick_add');
  assert.equal(addStepfun.props.disabled, false);
  assert.equal(addStepfun.props['aria-label'], '添加 StepFun');
  await addStepfun.props.onClick();
  const lastPreferenceCall = mock.calls.filter((call) => call.url === '/dsh-api-usage/preferences').at(-1);
  assert.deepEqual(lastPreferenceCall.body.selectedIds, ['deepseek', 'stepfun']);
  const finalCards = findAll(view.tree, (node) => node.type === 'section' && node.props.className === 'dau_card');
  assert.deepEqual(finalCards.map((card) => card.props['aria-label']), ['DeepSeek（位置 1）', 'StepFun（位置 2）']);
});

test('从添加面板添加 Provider 后写入偏好并关闭选择面板', async () => {
  const payload = {
    fetchedAt: 1_800_000_000_000,
    providers: [],
    catalog: [
      catalogEntry('deepseek', 'DeepSeek', { key: 'found', dsh: 'available' }),
      catalogEntry('stepfun', 'StepFun', { key: 'missing', dsh: 'unavailable' }),
    ],
    preferences: DEFAULT_PREFS,
  };
  const mock = makePreferencesFetch(payload.preferences, payload);
  const { view } = mountUsage({
    payload,
    open: true,
    fetchImpl: mock.fetchImpl,
    projection: { next: { provider: 'stepfun', model: 'step-3' } },
  });
  buttonByText(view.tree, '+ 添加提供商', 'dau_add_cta').props.onClick();
  const picker = findElement(view.tree, (node) => node.props?.className === 'dau_picker');
  const stepfunRow = findElement(picker, (node) => node.props?.className === 'dau_pick_row'
    && collectText(node).includes('StepFun'));
  await findElement(stepfunRow, (node) => node.props?.className === 'dau_pick_add').props.onClick();
  assert.deepEqual(mock.calls.find((call) => call.url === '/dsh-api-usage/preferences').body, {
    version: 1,
    selectedIds: ['stepfun'],
    pillMode: 'auto',
    manualProviderId: null,
  });
  assert.equal(findElement(view.tree, (node) => node.props?.className === 'dau_picker'), null);
  const card = findElement(view.tree, (node) => node.type === 'section' && node.props.className === 'dau_card');
  assert.ok(card);
  assert.match(collectText(card), /StepFun/);
  assert.equal(pillOf(view).props['aria-label'], 'StepFun 查询中');
});

test('Provider 目录达到 6 个时禁止继续添加并给出上限提示', () => {
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
  const payload = {
    fetchedAt: 1,
    providers: ids.map((id) => providerEntry(id, id)),
    catalog: ids.map((id) => catalogEntry(id, id)),
    preferences: { version: 1, selectedIds: ids, pillMode: 'auto', manualProviderId: null },
  };
  const { view } = mountUsage({ payload, open: true, pickerOpen: true });
  const note = findElement(view.tree, (node) => node.props?.className === 'dau_picker_note');
  assert.equal(collectText(note), '最多添加 6 个提供商');
  const addButtons = findAll(view.tree, (node) => node.props?.className === 'dau_pick_add');
  assert.equal(addButtons.length, 6);
  assert.ok(addButtons.every((button) => button.props.disabled === true));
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
      providerEntry('stepfun', 'StepFun', [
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
      ], { summary: [
        { blockId: 'balance', text: '¥0.00', tone: 'err' },
        { blockId: 'plan-subscription', text: '用 93.42M 剩 98.83%', tone: 'ok' },
      ] }),
      providerEntry('opencode-go', 'OpenCode Go', [{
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
      }], { summary: [{ blockId: 'opencode-monthly', text: '月剩 50%', tone: 'ok' }] }),
    ],
    preferences: {
      version: 1,
      selectedIds: ['stepfun', 'opencode-go'],
      pillMode: 'auto',
      manualProviderId: null,
    },
  };
  const { view } = mountUsage({
    payload,
    open: true,
    now,
    projection: { next: { provider: 'stepfun', model: 'step-3' } },
  });
  const panel = findElement(view.tree, (node) => node.props?.className === 'dau_panel');
  assert.ok(panel);
  assert.deepEqual(
    panel.props.children.slice(0, 3).map((child) => child.props.className),
    ['dau_title', 'dau_meta', 'dau_title_rule'],
  );
  assert.equal(pillOf(view).props['aria-label'], 'StepFun ¥0.00 用 93.42M 剩 98.83%');

  const stepfunCard = findElement(view.tree, (node) => node.type === 'section'
    && node.props['aria-label'] === 'StepFun（位置 1）');
  assert.ok(stepfunCard);
  assert.equal(collectText(findElement(stepfunCard, (node) => node.props?.className === 'dau_card_name')), 'StepFun');
  const opencodeCard = findElement(view.tree, (node) => node.type === 'section'
    && node.props['aria-label'] === 'OpenCode Go（位置 2）');
  assert.ok(opencodeCard);

  const metric = findElement(stepfunCard, (node) => node.props?.className === 'dau_metric');
  assert.ok(metric);
  assert.match(collectText(metric), /订阅额度用 93\.42M 剩 98\.83%/);
  assert.doesNotMatch(collectText(metric), /已用|7,906\.58M|重置|到期/);

  const stepfunText = collectText(stepfunCard);
  assert.ok(stepfunText.indexOf('峰谷时段') >= 0);
  assert.ok(stepfunText.indexOf('峰谷时段') < stepfunText.indexOf('重置'));
  assert.ok(stepfunText.indexOf('距切换') < stepfunText.indexOf('到期'));
  assert.doesNotMatch(stepfunText, /重置：|到期：/);
  const detailRows = findAll(stepfunCard, (node) => node.props?.className === 'dau_details')
    .find((node) => collectText(node).includes('峰谷时段'));
  assert.ok(detailRows);
  assert.match(collectText(detailRows), /峰谷时段低谷（周末）/);
  assert.match(collectText(detailRows), /距切换20小时 32分（转高峰）/);
  assert.match(collectText(detailRows), /重置\d{2}\/\d{2} \d{2}:\d{2}（还有/);
  assert.match(collectText(detailRows), /到期\d{2}\/\d{2} \d{2}:\d{2}（还有/);
  const timeValues = findAll(detailRows, (node) => node.props?.className === 'dau_time');
  assert.equal(timeValues.length, 2);
  for (const value of timeValues) {
    const when = findElement(value, (node) => node.props?.className === 'dau_time_when');
    assert.match(collectText(when), /^\d{2}\/\d{2} \d{2}:\d{2}$/);
    const rest = findElement(value, (node) => node.props?.className === 'dau_time_rest');
    const tokens = findAll(rest, (node) => node.type === 'span' && node.props?.className !== 'dau_time_rest')
      .map((node) => collectText(node));
    assert.equal(tokens[0], '（还有');
    assert.equal(tokens.at(-1), '）');
    assert.equal(tokens.length, 4);
    assert.ok(tokens.slice(1, -1).every((token) => token.length > 0 && !token.includes(' ')));
  }

  const resetRows = findAll(opencodeCard, (node) => node.props?.className === 'dau_details')
    .find((node) => collectText(node).includes('重置'));
  assert.ok(resetRows);
  assert.doesNotMatch(collectText(resetRows), /2027/);
  assert.match(collectText(resetRows), /重置\d{2}\/\d{2} \d{2}:\d{2}/);
});

test('面板通过 document portal 渲染并保持可收缩的胶囊布局', () => {
  assert.match(source, /h\(Portal, null,/);
  assert.match(source, /position:fixed; z-index:1100;/);
  assert.match(source, /positionAnchor: anchorName/);
  assert.match(source, /role: 'dialog'/);
  assert.match(source, /\.dau_card_name \{[^\n]*font-weight:400/);
  assert.match(source, /aria-controls': dialog\.open \? dialog\.panelId : undefined/);
  assert.doesNotMatch(source, /(?<!max-)width:100%;/);
  assert.doesNotMatch(source, /font-style\s*:\s*italic/);
  assert.match(source, /\.dau_anchor \{ display:inline-flex; min-width:0;/);
  assert.match(source, /\.dau_pill svg \{ width:14px; height:14px; flex:none; \}/);
  assert.match(source, /addEventListener\('pointerdown', onPointerDown, true\)/);
  assert.match(source, /addEventListener\('click', onClick, true\)/);
  assert.match(source, /removeEventListener\('pointerdown', onPointerDown, true\)/);
  assert.match(source, /removeEventListener\('click', onClick, true\)/);
  assert.match(source, /event\.key === 'Escape'/);
  assert.match(source, /triggerRef\.current\?\.focus\(\)/);
  assert.match(source, /panelRef\.current\?\.focus\(\)/);
  assert.match(source, /\.dau_panel \{[^\n]*max-width:min\(720px, calc\(100vw - 24px\)\)/);
  assert.match(source, /\.dau_details \{ display:grid; grid-template-columns:max-content minmax\(0, 1fr\);/);
  assert.match(source, /\.dau_time_when, \.dau_time_rest > span \{ white-space:nowrap; \}/);
  assert.match(source, /\.dau_time_rest \{[^\n]*flex-wrap:wrap/);
  assert.match(source, /\.dau_grid \{[^\n]*align-items:stretch/);
  assert.match(source, /React\.useLayoutEffect \|\| React\.useEffect/);
  assert.match(source, /rect\.left \+ rect\.width \/ 2 - width \/ 2/);
  assert.match(source, /window\.requestAnimationFrame\(track\)/);
  assert.match(source, /'min\(720px, calc\(100vw - 24px\)\)'/);
});

test('多列面板以胶囊中线居中并在视口边缘夹紧', () => {
  const ids = ['deepseek', 'stepfun', 'opencode-go', 'glm'];
  const payload = {
    fetchedAt: 1_800_000_000_000,
    providers: ids.map((id) => providerEntry(id, id)),
    catalog: ids.map((id) => catalogEntry(id, id)),
    preferences: { version: 1, selectedIds: ids, pillMode: 'auto', manualProviderId: null },
  };
  const now = Date.parse('2026-12-24T19:00:00+08:00');
  const effects = [];
  const listeners = {};
  const removed = [];
  let frameCallback = null;
  let cancelledFrame = null;
  let triggerRect = { left: 1000, width: 160 };
  const panel = {
    style: {},
    getBoundingClientRect: () => ({ width: 720 }),
  };
  const trigger = {
    getBoundingClientRect: () => triggerRect,
  };
  const runtime = createReactRuntime({
    states: {
      StatusBar: [true, payload, false, '', payload.preferences, false, '', now],
      Dashboard: [now, false],
    },
    refs: {
      StatusBar: [null, panel, trigger, false, 0, false, null, payload.preferences, false],
    },
    layoutEffects: effects,
  });
  const registered = loadPlugin(runtime.React, {
    window: {
      innerWidth: 1600,
      addEventListener: (type, listener) => { listeners[type] = listener; },
      removeEventListener: (type, listener) => { removed.push([type, listener]); },
      requestAnimationFrame: (callback) => {
        frameCallback = callback;
        return 7;
      },
      cancelAnimationFrame: (id) => { cancelledFrame = id; },
    },
  });
  const slot = registered.component({
    useProjection: () => ({ next: { provider: 'deepseek', model: 'deepseek-chat' } }),
    useDocumentPortal: () => 'document-portal',
  });
  const view = runtime.mount(slot);
  assert.ok(view.tree);
  assert.equal(effects.length, 1);

  const cleanup = effects[0]();
  assert.equal(panel.style.left, '720px');
  assert.equal(panel.style.right, 'auto');

  triggerRect = { left: 1540, width: 100 };
  listeners.resize();
  assert.equal(panel.style.left, '868px');

  triggerRect = { left: 420, width: 200 };
  frameCallback();
  assert.equal(panel.style.left, '160px');

  triggerRect = { left: -80, width: 100 };
  listeners.resize();
  assert.equal(panel.style.left, '12px');

  cleanup();
  assert.equal(cancelledFrame, 7);
  assert.deepEqual(removed.map(([type]) => type), ['resize', 'scroll']);
});
