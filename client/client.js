window.__ModuleLoader__.load({
  id: 'dsh-api-usage',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;
    const useLayoutEffect = React.useLayoutEffect || React.useEffect;
    const REFRESH_MS = 60_000;
    const STATE_URL = '/dsh-api-usage/state';
    const PREFERENCES_URL = '/dsh-api-usage/preferences';
    const MAX_PROVIDERS = 6;
    const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,47}$/;

    const CSS = `
.dau_anchor { display:inline-flex; min-width:0; font-size:calc(var(--dsh-content-font-size-secondary, 13px) - 1px); line-height:calc(20px + var(--dsh-content-font-delta-secondary, 0px)); }
.dau_pill { appearance:none; display:inline-flex; align-items:center; gap:6px; box-sizing:border-box; max-width:100%; padding:1px 8px; border:none; border-radius:var(--dsw-radius-sm); background:transparent; color:var(--dsw-alias-label-tertiary); font:inherit; font-variant-numeric:tabular-nums; line-height:inherit; white-space:nowrap; cursor:pointer; }
.dau_pill svg { width:14px; height:14px; flex:none; }
@media (hover: hover) { .dau_pill:hover { background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-secondary); } }
.dau_pill[aria-expanded='true'] { background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-secondary); }
.dau_pill:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.dau_label { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dau_name { margin-right:6px; }
.dau_summary { font-variant-numeric:tabular-nums; }
.dau_sep { color:var(--dsw-alias-separator-primary); margin:0 6px; }
.dau_panel { position:fixed; z-index:1100; box-sizing:border-box; width:min(420px, calc(100vw - 24px)); min-width:min(320px, calc(100vw - 24px)); max-width:min(720px, calc(100vw - 24px)); padding:16px; border:0; border-radius:var(--dsw-radius-lg); background:var(--dsw-specific-menu); backdrop-filter:var(--dsw-menu-backdrop-filter); --dsw-elevation-stroke-color:var(--dsw-alias-border-l1); box-shadow:var(--dsw-elevation-prominent); font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); cursor:default; max-height:calc(100dvh - 12px - max(12px, var(--dsh-frame-overlay-top, 12px))); overflow-x:hidden; overflow-y:auto; --dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2); --dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2); position-area:none; top:max(12px, var(--dsh-frame-overlay-top, 12px)); bottom:calc(anchor(top) + 8px); left:anchor(left); right:12px; position-try-fallbacks:--dau-window,--dau-opposite,--dau-wide-opposite,--dau-tall,--dau-viewport; align-self:end; justify-self:start; height:fit-content; min-height:0; margin:0; }
.dau_panel:focus { outline:none; }
.dau_title { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:2px 8px; margin-bottom:2px; color:var(--dsw-alias-label-primary); font-weight:500; }
.dau_title_label { display:inline-flex; align-items:center; gap:6px; min-width:0; flex:none; }
.dau_title_label svg { width:14px; height:14px; flex:none; }
.dau_title_actions { display:inline-flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:2px; margin-left:auto; }
.dau_title_rule { margin-bottom:10px; border-top:0.5px solid var(--dsw-alias-border-l2); }
.dau_meta { margin-bottom:8px; color:var(--dsw-alias-label-tertiary); font-size:11px; overflow-wrap:anywhere; }
.dau_sr { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0, 0, 0, 0); white-space:nowrap; border:0; }
.dau_refresh, .dau_tool { border:0; border-radius:var(--dsw-radius-sm); background:transparent; color:var(--dsw-alias-label-secondary); padding:2px 6px; font:inherit; font-size:11px; line-height:16px; cursor:pointer; }
@media (hover: hover) { .dau_refresh:hover:not(:disabled), .dau_tool:hover:not(:disabled) { background:var(--dsw-alias-interactive-bg-hover); } }
.dau_refresh:disabled, .dau_tool:disabled { opacity:.55; cursor:default; }
.dau_tool[aria-expanded='true'] { background:var(--dsw-alias-interactive-bg-hover); }
.dau_config { margin:0 0 10px; padding:8px 10px; border-radius:var(--dsw-radius-sm); background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-state-warn-primary); font-size:11px; line-height:16px; }
.dau_config_title { margin-bottom:4px; color:var(--dsw-alias-label-primary); font-weight:500; }
.dau_config_line { overflow-wrap:anywhere; }
.dau_empty { padding:8px 0; color:var(--dsw-alias-label-tertiary); }
.dau_badge { flex:none; padding:0 5px; border:0.5px solid var(--dsw-alias-border-l2); border-radius:3px; color:var(--dsw-alias-label-tertiary); font-size:10px; line-height:16px; vertical-align:middle; }
.dau_notice { margin:0 0 6px; color:var(--dsw-alias-state-warn-primary); font-size:11px; line-height:16px; overflow-wrap:anywhere; }
.dau_details { display:grid; grid-template-columns:max-content minmax(0, 1fr); gap:6px 12px; margin:0; color:var(--dsw-alias-label-tertiary); }
.dau_details + .dau_details { margin-top:6px; }
.dau_details dt, .dau_details dd { min-width:0; margin:0; }
.dau_details dd { color:var(--dsw-alias-label-secondary); font-variant-numeric:tabular-nums; text-align:right; overflow-wrap:anywhere; }
.dau_time { display:inline-flex; flex-wrap:wrap; justify-content:flex-end; column-gap:2px; max-width:100%; }
.dau_time_when, .dau_time_rest > span { white-space:nowrap; }
.dau_time_rest { display:inline-flex; flex-wrap:wrap; justify-content:flex-end; column-gap:2px; min-width:0; max-width:100%; }
.dau_metric { margin-top:10px; }
.dau_card_body > .dau_metric:first-child { margin-top:0; }
.dau_metric + .dau_details { margin-top:8px; }
.dau_metric_head { display:flex; align-items:baseline; justify-content:space-between; gap:16px; }
.dau_metric_head > span { min-width:0; }
.dau_metric_label { color:var(--dsw-alias-label-tertiary); overflow-wrap:anywhere; }
.dau_metric_value { color:var(--dsw-alias-label-secondary); font-variant-numeric:tabular-nums; text-align:right; overflow-wrap:anywhere; }
.dau_bar { height:6px; margin-top:6px; border-radius:999px; background:var(--dsw-alias-border-l2); overflow:hidden; }
.dau_bar_fill { height:100%; border-radius:inherit; background:var(--dsw-alias-label-tertiary); }
.dau_bar_fill.dau_ok { background:var(--dsw-alias-state-success-primary); }
.dau_bar_fill.dau_warn { background:var(--dsw-alias-state-warn-primary); }
.dau_bar_fill.dau_err { background:var(--dsw-alias-state-error-primary); }
.dau_bar_fill.dau_na { background:var(--dsw-alias-label-tertiary); }
.dau_limit { margin-top:4px; color:var(--dsw-alias-state-error-primary); font-size:11px; line-height:16px; }
.dau_details dd.dau_ok, .dau_metric_value.dau_ok { color:var(--dsw-alias-state-success-primary); }
.dau_details dd.dau_warn, .dau_metric_value.dau_warn { color:var(--dsw-alias-state-warn-primary); }
.dau_details dd.dau_err, .dau_metric_value.dau_err { color:var(--dsw-alias-state-error-primary); }
.dau_details dd.dau_na, .dau_metric_value.dau_na { color:var(--dsw-alias-label-secondary); }
.dau_ok { color:var(--dsw-alias-state-success-primary); }
.dau_warn { color:var(--dsw-alias-state-warn-primary); }
.dau_err { color:var(--dsw-alias-state-error-primary); }
.dau_na { color:var(--dsw-alias-label-secondary); }
.dau_grid { display:grid; grid-template-columns:minmax(0, 1fr); gap:10px; align-items:stretch; }
.dau_grid[data-cols='2'] { grid-template-columns:repeat(2, minmax(0, 1fr)); }
.dau_card { min-width:0; padding:10px 12px 12px; border:0.5px solid var(--dsw-alias-border-l2); border-radius:var(--dsw-radius-md, 8px); box-sizing:border-box; }
.dau_card_head { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:4px 6px; margin-bottom:6px; }
.dau_card_title { display:flex; align-items:center; gap:6px; min-width:0; flex:1 1 88px; }
.dau_card_name { min-width:0; margin:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--dsw-alias-label-primary); font-size:12px; font-weight:400; line-height:18px; }
.dau_num { display:inline-flex; align-items:center; justify-content:center; flex:none; box-sizing:border-box; min-width:16px; height:16px; padding:0 4px; border-radius:999px; background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-tertiary); font-size:10px; line-height:16px; font-variant-numeric:tabular-nums; }
.dau_card_actions { display:inline-flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:2px; flex:none; }
.dau_card_btn { border:0; border-radius:3px; background:transparent; color:var(--dsw-alias-label-tertiary); padding:1px 3px; font:inherit; font-size:10px; line-height:16px; white-space:nowrap; cursor:pointer; }
@media (hover: hover) { .dau_card_btn:hover:not(:disabled) { background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-secondary); } }
.dau_card_btn[aria-pressed='true'] { color:var(--dsw-alias-brand-primary); background:var(--dsw-alias-interactive-bg-hover); }
.dau_card_btn:disabled { opacity:.45; cursor:default; }
.dau_card_btn:focus-visible, .dau_tool:focus-visible, .dau_add_cta:focus-visible, .dau_slot_add:focus-visible, .dau_pick_add:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
.dau_card_body { min-width:0; }
.dau_slot_empty { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; min-height:148px; padding:16px 12px; box-sizing:border-box; border:0.5px dashed var(--dsw-alias-border-l2); border-radius:var(--dsw-radius-md, 8px); color:var(--dsw-alias-label-tertiary); text-align:center; }
.dau_empty_title { color:var(--dsw-alias-label-primary); font-weight:500; }
.dau_empty_desc { max-width:260px; color:var(--dsw-alias-label-tertiary); font-size:11px; line-height:16px; }
.dau_add_cta { border:0; border-radius:var(--dsw-radius-sm); background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-secondary); padding:3px 8px; font:inherit; font-size:11px; cursor:pointer; }
.dau_slot_add { display:flex; align-items:center; justify-content:center; gap:6px; min-height:74px; padding:12px; box-sizing:border-box; border:0.5px dashed var(--dsw-alias-border-l2); border-radius:var(--dsw-radius-md, 8px); background:transparent; color:var(--dsw-alias-label-tertiary); font:inherit; font-size:11px; cursor:pointer; }
@media (hover: hover) { .dau_slot_add:hover:not(:disabled), .dau_add_cta:hover:not(:disabled) { background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-secondary); } }
.dau_slot_add:disabled, .dau_add_cta:disabled { opacity:.55; cursor:default; }
.dau_slot_plus { color:var(--dsw-alias-label-secondary); font-size:16px; line-height:16px; }
.dau_picker_head { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:4px; }
.dau_picker_title { color:var(--dsw-alias-label-primary); font-weight:500; }
.dau_picker_help { margin-bottom:4px; color:var(--dsw-alias-label-tertiary); font-size:11px; line-height:16px; }
.dau_picker_note { margin:0 0 6px; color:var(--dsw-alias-state-warn-primary); font-size:11px; line-height:16px; }
.dau_pick_row { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:8px 0; border-top:0.5px solid var(--dsw-alias-border-l2); }
.dau_pick_main { min-width:0; }
.dau_pick_name_row { display:flex; align-items:center; flex-wrap:wrap; gap:4px; }
.dau_pick_name { color:var(--dsw-alias-label-primary); overflow-wrap:anywhere; }
.dau_pick_badges { display:flex; flex-wrap:wrap; gap:2px 8px; margin-top:2px; color:var(--dsw-alias-label-tertiary); font-size:10px; line-height:14px; }
.dau_pick_badge.dau_ok { color:var(--dsw-alias-state-success-primary); }
.dau_pick_badge.dau_warn { color:var(--dsw-alias-state-warn-primary); }
.dau_pick_badge.dau_na { color:var(--dsw-alias-label-tertiary); }
.dau_pick_add { flex:none; border:0; border-radius:var(--dsw-radius-sm); background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-label-secondary); padding:2px 8px; font:inherit; font-size:11px; cursor:pointer; }
.dau_pick_add:disabled { opacity:.45; cursor:default; }
@media (hover: hover) { .dau_pick_add:hover:not(:disabled) { color:var(--dsw-alias-label-primary); } }
@media (max-width: 540px) { .dau_grid { grid-template-columns:minmax(0, 1fr) !important; } }
@position-try --dau-window { position-area:none; top:max(12px, var(--dsh-frame-overlay-top, 12px)); bottom:calc(anchor(top) + 8px); left:12px; right:12px; margin:0; align-self:safe end; justify-self:safe end; }
@position-try --dau-opposite { top:calc(anchor(bottom) + 8px); bottom:12px; align-self:start; }
@position-try --dau-wide-opposite { top:calc(anchor(bottom) + 8px); bottom:12px; left:12px; right:12px; align-self:start; justify-self:safe end; }
@position-try --dau-tall { position-area:none; top:max(12px, var(--dsh-frame-overlay-top, 12px)); bottom:12px; left:anchor(left); right:12px; margin:0; align-self:safe start; justify-self:start; }
@position-try --dau-viewport { position-area:none; inset:max(12px, var(--dsh-frame-overlay-top, 12px)) 12px 12px; margin:0; align-self:safe start; justify-self:safe end; }
`;

    function ApiIcon() {
      return h('svg', { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', {
          d: 'M2.25 4.5h9.5v7h-9.5zM11.75 6.25h1.25a1.25 1.25 0 0 1 0 2.5h-1.25M4.25 7.25h3.5',
          stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round',
        }));
    }

    function toneClass(tone) {
      return ['ok', 'warn', 'err', 'na'].includes(tone) ? `dau_${tone}` : 'dau_na';
    }

    function globMatch(pattern, value) {
      if (typeof pattern !== 'string' || !pattern) return false;
      const escaped = pattern.toLowerCase().split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
      try {
        return new RegExp(`^${escaped}$`).test(String(value || '').toLowerCase());
      } catch {
        return false;
      }
    }

    function findSelectedProvider(providers, current) {
      const list = Array.isArray(providers) ? providers : [];
      if (!current) return null;
      const providerId = String(current.provider || '').toLowerCase();
      if (providerId) {
        return list.find((provider) => String(provider.id || '').toLowerCase() === providerId
          || (provider.matches?.providers || []).some((pattern) => globMatch(pattern, providerId))) || null;
      }
      const model = String(current.model || '').toLowerCase();
      if (!model) return null;
      return list.find((provider) => (provider.matches?.models || []).some((pattern) => globMatch(pattern, model))) || null;
    }

    function readPreferences(raw) {
      const selectedIds = [];
      if (Array.isArray(raw?.selectedIds)) {
        for (const value of raw.selectedIds) {
          if (selectedIds.length >= MAX_PROVIDERS) break;
          if (typeof value !== 'string' || !ID_PATTERN.test(value) || selectedIds.includes(value)) continue;
          selectedIds.push(value);
        }
      }
      let pillMode = raw?.pillMode === 'manual' ? 'manual' : 'auto';
      let manualProviderId = pillMode === 'manual'
        && typeof raw?.manualProviderId === 'string'
        && selectedIds.includes(raw.manualProviderId)
        ? raw.manualProviderId
        : null;
      if (!manualProviderId) {
        pillMode = 'auto';
        manualProviderId = null;
      }
      return { version: 1, selectedIds, pillMode, manualProviderId };
    }

    function layoutForCount(count) {
      if (count <= 1) return { rows: 1, cols: 1 };
      if (count === 2) return { rows: 2, cols: 1 };
      if (count === 3) return { rows: 3, cols: 1 };
      if (count === 4) return { rows: 2, cols: 2 };
      return { rows: 3, cols: 2 };
    }

    function missingProvider(id, error = 'Provider 定义不可用') {
      return {
        id,
        name: id,
        order: Number.MAX_SAFE_INTEGER,
        source: 'custom',
        status: 'unavailable',
        error,
        notices: [],
        blocks: [],
        summary: [],
        matches: { providers: [id], models: [] },
        detection: { key: 'unknown', dsh: 'unknown' },
        definitionMissing: true,
      };
    }

    function providerCatalog(data) {
      if (Array.isArray(data?.catalog)) return data.catalog;
      return Array.isArray(data?.providers) ? data.providers : [];
    }

    function selectedProviderStates(data, preferences, requestError) {
      const existing = Array.isArray(data?.providers) ? data.providers : [];
      const catalog = providerCatalog(data);
      const existingById = new Map(existing.map((provider) => [provider.id, provider]));
      const catalogById = new Map(catalog.map((provider) => [provider.id, provider]));
      return preferences.selectedIds.map((id) => {
        if (existingById.has(id)) return existingById.get(id);
        const meta = catalogById.get(id);
        if (meta) {
          return {
            ...meta,
            status: requestError ? 'error' : 'loading',
            error: requestError ? '查询失败' : null,
            notices: [],
            blocks: [],
            summary: [],
          };
        }
        return missingProvider(id);
      });
    }

    function formatMoney(value, currency) {
      if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return '—';
      const code = String(currency || 'CNY').toUpperCase();
      const symbol = { CNY: '¥', JPY: '¥', USD: '$', EUR: '€', GBP: '£' }[code] || `${code} `;
      return `${symbol}${Number(value).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }

    function formatPercent(value, digits = 0) {
      if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return '—';
      const precision = Math.min(2, Math.max(0, Math.trunc(Number(digits) || 0)));
      return `${Number(value).toFixed(precision)}%`;
    }

    function durationText(milliseconds) {
      if (milliseconds === null || milliseconds === undefined || !Number.isFinite(Number(milliseconds))) return '—';
      const totalSeconds = Math.max(0, Math.ceil(Number(milliseconds) / 1000));
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;
      if (days > 0) return `${days}天 ${hours}小时`;
      if (hours > 0) return `${hours}小时 ${minutes}分`;
      if (minutes > 0) return `${minutes}分 ${seconds}秒`;
      return `${seconds}秒`;
    }

    function timestampText(timestamp, withTime = true) {
      if (timestamp === null || timestamp === undefined || !Number.isFinite(Number(timestamp))) return '—';
      const date = new Date(Number(timestamp));
      if (!withTime) return date.toLocaleDateString('zh-CN');
      const options = { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false };
      return date.toLocaleString('zh-CN', options);
    }

    function textDisplay(block) {
      if (block.format === 'date' && block.timestamp !== null && block.timestamp !== undefined) return timestampText(block.timestamp, false);
      if (block.format === 'datetime' && block.timestamp !== null && block.timestamp !== undefined) return timestampText(block.timestamp, true);
      return typeof block.value === 'string' && block.value ? block.value : '—';
    }

    function timeValue(timestamp, now, expiredText) {
      if (timestamp === null || timestamp === undefined) return null;
      const remaining = Number(timestamp) - now;
      const when = timestampText(timestamp, true);
      const restParts = remaining <= 0
        ? [`（${expiredText}）`]
        : ['（还有', ...durationText(remaining).split(' ').filter(Boolean), '）'];
      return h('span', { className: 'dau_time' },
        h('span', { className: 'dau_time_when' }, when),
        h('span', { className: 'dau_time_rest' }, restParts.map((part, index) => h('span', { key: index }, part))));
    }

    function summaryText(provider) {
      if (!provider || !Array.isArray(provider.summary)) return '';
      return provider.summary.map((segment) => segment.text).filter(Boolean).join(' ');
    }

    function shortStatus(provider) {
      if (!provider) return '';
      if (provider.definitionMissing) return '定义不可用';
      if (provider.status === 'loading') return '查询中';
      if (provider.status === 'no-key') return '未配置';
      if (provider.status === 'error') return '查询失败';
      if (provider.status === 'unavailable') return '暂不可用';
      return '';
    }

    function statusMessage(provider) {
      if (!provider) return '暂无数据';
      if (provider.definitionMissing) return 'Provider 定义不可用';
      if (provider.status === 'loading') return '正在查询…';
      if (provider.status === 'no-key') return provider.error || '未找到 API Key';
      if (provider.status === 'error') return provider.error || '查询失败';
      if (provider.status === 'unavailable') return provider.error || '暂未返回可识别的数据';
      return provider.error || '—';
    }

    function useNow() {
      const [now, setNow] = React.useState(() => Date.now());
      React.useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
      }, []);
      return now;
    }

    function useDashboardDialog() {
      const [open, setOpen] = React.useState(false);
      const rootRef = React.useRef(null);
      const panelRef = React.useRef(null);
      const triggerRef = React.useRef(null);
      const restoreFocusRef = React.useRef(false);
      const id = React.useId().replace(/[^\w-]/g, '');
      const anchorName = `--dau-${id}`;
      const panelId = `dsh-api-usage-panel-${id}`;

      React.useEffect(() => {
        if (!open) return;
        const isInside = (target) => typeof Node !== 'undefined' && target instanceof Node
          && (rootRef.current?.contains(target) === true || panelRef.current?.contains(target) === true);
        const onPointerDown = (event) => { if (!isInside(event.target)) { restoreFocusRef.current = false; setOpen(false); } };
        const onClick = (event) => { if (!isInside(event.target)) { restoreFocusRef.current = false; setOpen(false); } };
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            restoreFocusRef.current = true;
            setOpen(false);
          }
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('click', onClick, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('click', onClick, true);
          document.removeEventListener('keydown', onKeyDown);
        };
      }, [open]);

      React.useEffect(() => {
        if (open) {
          panelRef.current?.focus();
          return;
        }
        if (restoreFocusRef.current) {
          restoreFocusRef.current = false;
          triggerRef.current?.focus();
        }
      }, [open]);

      return { open, setOpen, rootRef, panelRef, triggerRef, anchorName, panelId };
    }

    function periodRows(period, now, keyPrefix) {
      if (!period) return [];
      const remaining = period.nextAt === null || period.nextAt === undefined ? null : Math.max(0, period.nextAt - now);
      const expired = remaining !== null && remaining <= 0;
      const label = expired ? period.nextLabel : period.label;
      const reason = period.reason === 'calendar-unknown' ? '节假日日历未收录'
        : expired ? ''
          : period.reason === 'holiday' ? '法定节假日'
            : period.reason === 'weekend' ? '周末' : '';
      return [
        h('dt', { key: `${keyPrefix}-dt1` }, '峰谷时段'),
        h('dd', { key: `${keyPrefix}-dd1` }, `${label || '—'}${reason ? `（${reason}）` : ''}`),
        h('dt', { key: `${keyPrefix}-dt2` }, '距切换'),
        h('dd', { key: `${keyPrefix}-dd2` }, remaining === null
          ? period.nextCalendarKnown === false ? '下一时段日历未收录' : '—'
          : expired ? '正在更新下一时段…' : `${durationText(remaining)}（转${period.nextLabel || '—'}）`),
      ];
    }

    function simpleBlockRows(block, now) {
      if (block.type === 'period') return periodRows(block.period, now, block.id);
      if (block.type === 'balance') {
        return [
          h('dt', { key: `${block.id}-dt` }, block.label || '账户余额'),
          h('dd', { key: `${block.id}-dd`, className: toneClass(block.tone) }, block.valueText || '—'),
        ];
      }
      if (block.type === 'text') {
        return [
          h('dt', { key: `${block.id}-dt` }, block.label || '说明'),
          h('dd', { key: `${block.id}-dd`, className: toneClass(block.tone) }, textDisplay(block)),
        ];
      }
      if (block.type === 'time') {
        const value = timeValue(block.timestamp, now, block.expiredText || '已过期');
        if (value === null) return [];
        return [
          h('dt', { key: `${block.id}-dt` }, block.label || '时间'),
          h('dd', { key: `${block.id}-dd`, className: toneClass(block.tone) }, value),
        ];
      }
      return [];
    }

    function progressPercent(block) {
      const value = block.primary === 'left' ? block.leftPercent : block.usedPercent;
      if (block.unlimited || value === null || value === undefined || !Number.isFinite(Number(value))) return null;
      return Math.min(100, Math.max(0, Number(value)));
    }

    function progressDetailRows(block, now) {
      const rows = [];
      const push = (label, value) => {
        const index = rows.length;
        rows.push(
          h('dt', { key: `${block.id}-dt-${index}` }, label),
          h('dd', { key: `${block.id}-dd-${index}` }, value),
        );
      };
      if (block.usedText !== null && block.usedText !== undefined || block.totalText !== null && block.totalText !== undefined) {
        push('已用', `${block.usedText ?? '—'} / ${block.totalText ?? '—'}`);
      }
      if (block.remainingText !== null && block.remainingText !== undefined) {
        push('剩余', block.remainingText);
      }
      const reset = timeValue(block.resetsAt, now, '即将重置');
      if (reset !== null) push('重置', reset);
      const expires = timeValue(block.expiresAt, now, '已过期');
      if (expires !== null) push('到期', expires);
      return rows;
    }

    function ProgressMetric({ block }) {
      const value = progressPercent(block);
      const digits = block.percentDigits === 1 || block.percentDigits === 2 ? block.percentDigits : 0;
      const mainLabel = block.unlimited ? '额度' : block.primary === 'left' ? '剩余' : '已用';
      const percentText = block.unlimited ? '不限量' : value === null ? '—' : formatPercent(value, digits);
      const headerText = typeof block.headText === 'string' && block.headText
        ? block.headText
        : `${mainLabel} ${percentText}`;

      return h('div', { className: 'dau_metric' },
        h('div', { className: 'dau_metric_head' },
          h('span', { className: 'dau_metric_label' }, block.label || '用量'),
          h('span', { className: `dau_metric_value ${toneClass(block.tone)}` }, headerText)),
        !block.unlimited && value !== null
          ? h('div', { className: 'dau_bar', 'aria-hidden': 'true' },
            h('div', { className: `dau_bar_fill ${toneClass(block.tone)}`, style: { width: `${value}%` } }))
          : null,
        block.limited ? h('div', { className: 'dau_limit' }, '已限流') : null);
    }

    function ProviderContent({ provider, now }) {
      if (provider.definitionMissing) {
        return h('dl', { className: 'dau_details' },
          h('dt', null, '状态'),
          h('dd', { className: 'dau_na' }, 'Provider 定义不可用'),
          h('dt', null, 'ID'),
          h('dd', null, provider.id));
      }
      const blocks = Array.isArray(provider.blocks) ? provider.blocks : [];
      const elements = [];
      let simpleRows = [];
      let group = 0;
      const flushRows = () => {
        if (simpleRows.length === 0) return;
        group += 1;
        elements.push(h('dl', { key: `rows-${group}`, className: 'dau_details' }, simpleRows));
        simpleRows = [];
      };

      if (provider.status === 'ok') {
        for (const block of blocks) {
          if (block.type === 'progress') {
            flushRows();
            elements.push(h(ProgressMetric, { key: block.id, block }));
            simpleRows.push(...progressDetailRows(block, now));
          } else {
            simpleRows.push(...simpleBlockRows(block, now));
          }
        }
        flushRows();
      }

      const notices = Array.isArray(provider.notices) && provider.notices.length > 0
        ? provider.notices.map((notice, index) => h('div', { key: `notice-${index}`, className: 'dau_notice' }, notice))
        : null;

      if (provider.status !== 'ok') {
        return h(React.Fragment, null,
          h('dl', { className: 'dau_details' },
            h('dt', null, '状态'),
            h('dd', { className: 'dau_na' }, statusMessage(provider))),
          notices);
      }
      return h(React.Fragment, null, elements, notices);
    }

    function ProviderCard({ provider, index, total, now, isManual, busy, onSelect, onMove, onRemove }) {
      const name = provider.definitionMissing ? 'Provider 定义不可用' : provider.name;
      return h('section', { className: 'dau_card', 'aria-label': `${name}（位置 ${index + 1}）` },
        h('div', { className: 'dau_card_head' },
          h('div', { className: 'dau_card_title' },
            h('span', { className: 'dau_num', 'aria-hidden': 'true' }, String(index + 1)),
            h('h3', { className: 'dau_card_name', title: name }, name)),
          h('div', { className: 'dau_card_actions' },
            h('button', {
              className: 'dau_card_btn',
              type: 'button',
              'aria-pressed': isManual,
              'aria-label': `${isManual ? '已选择' : '固定到胶囊'} ${name}`,
              disabled: busy || provider.definitionMissing,
              title: isManual ? '当前固定在胶囊显示' : '固定到胶囊显示',
              onClick: onSelect,
            }, isManual ? '已选择' : '选择'),
            h('button', {
              className: 'dau_card_btn',
              type: 'button',
              disabled: busy || index === 0,
              title: '前移',
              'aria-label': `前移 ${name}`,
              onClick: () => onMove(-1),
            }, '前移'),
            h('button', {
              className: 'dau_card_btn',
              type: 'button',
              disabled: busy || index === total - 1,
              title: '后移',
              'aria-label': `后移 ${name}`,
              onClick: () => onMove(1),
            }, '后移'),
            h('button', {
              className: 'dau_card_btn',
              type: 'button',
              disabled: busy,
              title: '从面板移除（不会删除 Provider 配置或凭据）',
              'aria-label': `移除 ${name}`,
              onClick: onRemove,
            }, '移除'))),
        h('div', { className: 'dau_card_body' },
          h(ProviderContent, { provider, now })));
    }

    function ProviderPicker({ id, catalog, preferences, busy, onAdd, onClose }) {
      const selectedSet = new Set(preferences.selectedIds);
      const remaining = MAX_PROVIDERS - preferences.selectedIds.length;
      const entries = Array.isArray(catalog) ? catalog : [];

      return h('div', { className: 'dau_picker', id, role: 'region', 'aria-label': '添加提供商' },
        h('div', { className: 'dau_picker_head' },
          h('span', { className: 'dau_picker_title' }, '添加提供商'),
          h('button', { className: 'dau_refresh', type: 'button', onClick: onClose }, '取消')),
        remaining <= 0
          ? h('div', { className: 'dau_picker_note', role: 'status' }, `最多添加 ${MAX_PROVIDERS} 个提供商`)
          : null,
        h('div', { className: 'dau_picker_help' }, '未检测到 API Key 的 Provider 仍可添加，配置 Key 后会自动查询。'),
        entries.length === 0
          ? h('div', { className: 'dau_empty' }, '没有可添加的 Provider')
          : null,
        entries.map((entry) => {
          const selected = selectedSet.has(entry.id);
          const disabled = busy || selected || remaining <= 0;
          const key = entry.detection?.key;
          const keyText = key === 'found' ? 'Key 已检测'
            : key === 'not-required' ? '无需 Key'
              : key === 'missing' ? '未检测到 Key' : 'Key 状态未知';
          const keyTone = key === 'found' ? 'ok' : key === 'missing' ? 'warn' : 'na';
          const dsh = entry.detection?.dsh;
          const dshText = dsh === 'available' ? 'DSH 可用'
            : dsh === 'unavailable' ? 'DSH 不可用' : 'DSH 状态未知';
          const dshTone = dsh === 'available' ? 'ok' : 'na';
          return h('div', { key: entry.id, className: 'dau_pick_row' },
            h('div', { className: 'dau_pick_main' },
              h('div', { className: 'dau_pick_name_row' },
                h('span', { className: 'dau_pick_name' }, entry.name),
                entry.source === 'custom' ? h('span', { className: 'dau_badge' }, '自定义') : null),
              h('div', { className: 'dau_pick_badges' },
                h('span', { className: `dau_pick_badge dau_${keyTone}` }, keyText),
                h('span', { className: `dau_pick_badge dau_${dshTone}` }, dshText))),
            h('button', {
              className: 'dau_pick_add',
              type: 'button',
              'aria-label': selected ? `${entry.name} 已添加` : `添加 ${entry.name}`,
              disabled,
              onClick: () => onAdd(entry.id),
            }, selected ? '已添加' : '添加'));
        }));
    }

    function ProviderGrid({ selected, preferences, now, busy, onSelect, onMove, onRemove, onAddClick }) {
      const count = selected.length;
      const layout = layoutForCount(count);
      const capacity = layout.rows * layout.cols;
      const children = [];
      for (let index = 0; index < count; index += 1) {
        const provider = selected[index];
        children.push(h(ProviderCard, {
          key: provider.id,
          provider,
          index,
          total: count,
          now,
          isManual: preferences.pillMode === 'manual' && preferences.manualProviderId === provider.id,
          busy,
          onSelect: () => onSelect(provider.id),
          onMove: (direction) => onMove(provider.id, direction),
          onRemove: () => onRemove(provider.id),
        }));
      }
      for (let index = count; index < capacity; index += 1) {
        if (count === 0) {
          children.push(h('div', { key: 'empty-slot', className: 'dau_slot_empty' },
            h('span', { className: 'dau_num', 'aria-hidden': 'true' }, String(index + 1)),
            h('div', { className: 'dau_empty_title' }, '还没有添加提供商'),
            h('div', { className: 'dau_empty_desc' }, '从内置 Provider 或 providers.json 添加后，这里会显示额度卡片。'),
            h('button', {
              className: 'dau_add_cta',
              type: 'button',
              disabled: busy,
              onClick: onAddClick,
            }, '+ 添加提供商')));
        } else {
          children.push(h('button', {
            key: `empty-slot-${index}`,
            className: 'dau_slot_add',
            type: 'button',
            disabled: busy,
            'aria-label': `在位置 ${index + 1} 添加提供商`,
            onClick: onAddClick,
          },
            h('span', { className: 'dau_num', 'aria-hidden': 'true' }, String(index + 1)),
            h('span', { className: 'dau_slot_plus', 'aria-hidden': 'true' }, '+'),
            h('span', null, '添加提供商')));
        }
      }
      return h('div', { className: 'dau_grid', 'data-cols': layout.cols, 'data-rows': layout.rows }, children);
    }

    function Dashboard({
      Portal, data, loading, requestError, panelRef, panelId, anchorName, triggerRef, onRefresh,
      preferences, onMove, onRemove, onSelect, onRestoreAuto, onAddProvider, busy, preferenceError,
    }) {
      const now = useNow();
      const prefs = preferences || readPreferences(data?.preferences);
      const selected = selectedProviderStates(data, prefs, requestError);
      const catalog = providerCatalog(data);
      const layout = layoutForCount(prefs.selectedIds.length);
      const [pickerOpen, setPickerOpen] = React.useState(false);
      const pickerId = `dsh-api-usage-picker-${React.useId().replace(/[^\w-]/g, '')}`;
      useLayoutEffect(() => {
        const panel = panelRef?.current;
        const trigger = triggerRef?.current;
        if (!panel || !trigger || typeof window === 'undefined') return;
        const position = () => {
          const width = panel.getBoundingClientRect().width;
          const rect = trigger.getBoundingClientRect();
          const margin = 12;
          const viewportWidth = window.document?.documentElement?.clientWidth || window.innerWidth;
          const left = Math.max(margin, Math.min(
            rect.left + rect.width / 2 - width / 2,
            viewportWidth - width - margin,
          ));
          const nextLeft = `${Math.round(left)}px`;
          if (panel.style.left !== nextLeft) panel.style.left = nextLeft;
          if (panel.style.right !== 'auto') panel.style.right = 'auto';
        };
        position();
        let frame = 0;
        const track = () => {
          position();
          if (typeof window.requestAnimationFrame === 'function') {
            frame = window.requestAnimationFrame(track);
          }
        };
        if (typeof window.requestAnimationFrame === 'function') {
          frame = window.requestAnimationFrame(track);
        }
        window.addEventListener('resize', position);
        window.addEventListener('scroll', position, true);
        return () => {
          if (frame && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(frame);
          }
          window.removeEventListener('resize', position);
          window.removeEventListener('scroll', position, true);
        };
      }, [layout.cols, panelRef, triggerRef]);
      const time = data?.fetchedAt ? new Date(data.fetchedAt).toLocaleTimeString('zh-CN', { hour12: false }) : '—';
      const errorNote = requestError ? (data ? '更新失败，显示缓存' : '查询失败') : '';
      const preferenceMessage = preferenceError || data?.preferencesError || '';
      const addProvider = async (id) => {
        const saved = await onAddProvider(id);
        if (saved) setPickerOpen(false);
      };

      let body;
      if (!data) {
        body = h('div', { className: 'dau_empty' }, requestError ? '查询失败' : '正在查询…');
      } else if (pickerOpen) {
        body = h(ProviderPicker, {
          id: pickerId,
          catalog,
          preferences: prefs,
          busy,
          onAdd: addProvider,
          onClose: () => setPickerOpen(false),
        });
      } else {
        body = h(ProviderGrid, {
          selected,
          preferences: prefs,
          now,
          busy,
          onSelect,
          onMove,
          onRemove,
          onAddClick: () => setPickerOpen(true),
        });
      }

      return h(Portal, null,
        h('div', {
          id: panelId,
          ref: panelRef,
          tabIndex: -1,
          className: 'dau_panel',
          role: 'dialog',
          'aria-label': 'API 用量',
          style: {
            positionAnchor: anchorName,
            width: layout.cols === 2
              ? 'min(720px, calc(100vw - 24px))'
              : 'min(420px, calc(100vw - 24px))',
          },
        },
          h('div', { className: 'dau_title' },
            h('span', { className: 'dau_title_label' }, h(ApiIcon), 'API 用量'),
            h('div', { className: 'dau_title_actions' },
              h('button', {
                className: 'dau_tool',
                type: 'button',
                disabled: busy || !data,
                'aria-expanded': pickerOpen,
                'aria-controls': pickerOpen ? pickerId : undefined,
                'aria-label': '添加提供商',
                title: prefs.selectedIds.length >= MAX_PROVIDERS ? `最多添加 ${MAX_PROVIDERS} 个提供商` : '添加提供商',
                onClick: () => setPickerOpen((value) => !value),
              }, '+ 添加'),
              prefs.pillMode === 'manual'
                ? h('button', {
                  className: 'dau_tool',
                  type: 'button',
                  disabled: busy,
                  onClick: onRestoreAuto,
                }, '恢复自动')
                : null,
              h('button', {
                className: 'dau_refresh',
                type: 'button',
                onClick: onRefresh,
                disabled: loading,
              }, loading ? '刷新中' : '刷新'))),
          h('div', { className: 'dau_meta' },
            `每 60 秒刷新 · 更新于 ${time}${errorNote ? ` · ${errorNote}` : ''}`),
          h('div', { className: 'dau_title_rule', 'aria-hidden': true }),
          h('div', { className: 'dau_sr', role: 'status', 'aria-live': 'polite' }, errorNote),
          preferenceMessage
            ? h('div', { className: 'dau_config', role: 'status' },
              h('div', { className: 'dau_config_title' }, '偏好设置'),
              h('div', { className: 'dau_config_line' }, preferenceMessage))
            : null,
          data && Array.isArray(data.configErrors) && data.configErrors.length > 0
            ? h('div', { className: 'dau_config', role: 'status' },
              h('div', { className: 'dau_config_title' }, '自定义 Provider 配置有误'),
              data.configErrors.map((error, index) => h('div', { key: index, className: 'dau_config_line' }, error)))
            : null,
          body));
    }

    function StatusBar({ useProjection, useDocumentPortal }) {
      const projection = useProjection('modelSelection');
      const Portal = useDocumentPortal();
      const dialog = useDashboardDialog();
      const [data, setData] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [requestError, setRequestError] = React.useState('');
      const [preferences, setPreferences] = React.useState(null);
      const [savingPreferences, setSavingPreferences] = React.useState(false);
      const [preferenceError, setPreferenceError] = React.useState('');
      const requestId = React.useRef(0);
      const loadingRef = React.useRef(false);
      const abortRef = React.useRef(null);
      const preferencesRef = React.useRef(null);
      const savingRef = React.useRef(false);
      const [periodNow, setPeriodNow] = React.useState(() => Date.now());

      const load = React.useCallback(async (force = false) => {
        const id = ++requestId.current;
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        loadingRef.current = true;
        setLoading(true);
        setRequestError('');
        try {
          const response = await fetch(STATE_URL, {
            method: force ? 'POST' : 'GET',
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const payload = await response.json();
          if (id !== requestId.current) return;
          setData(payload);
          if (preferencesRef.current === null) {
            const initial = readPreferences(payload.preferences);
            preferencesRef.current = initial;
            setPreferences(initial);
          }
        } catch {
          if (id === requestId.current) setRequestError('查询失败');
        } finally {
          if (id === requestId.current) {
            loadingRef.current = false;
            abortRef.current = null;
            setLoading(false);
          }
        }
      }, []);

      React.useEffect(() => {
        void load();
        const timer = setInterval(() => {
          if (!document.hidden && !loadingRef.current) void load();
        }, REFRESH_MS);
        return () => {
          clearInterval(timer);
          requestId.current += 1;
          abortRef.current?.abort();
        };
      }, [load]);

      const updatePreferences = React.useCallback(async (mutator) => {
        const current = preferencesRef.current;
        if (!current || savingRef.current) return false;
        const next = mutator(current);
        if (!next) return false;
        const previous = current;
        preferencesRef.current = next;
        setPreferences(next);
        savingRef.current = true;
        setSavingPreferences(true);
        setPreferenceError('');
        try {
          const response = await fetch(PREFERENCES_URL, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({
              version: next.version,
              selectedIds: next.selectedIds,
              pillMode: next.pillMode,
              manualProviderId: next.manualProviderId,
            }),
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const payload = await response.json();
          const saved = readPreferences(payload?.preferences || next);
          preferencesRef.current = saved;
          setPreferences(saved);
          return true;
        } catch {
          preferencesRef.current = previous;
          setPreferences(previous);
          setPreferenceError('保存偏好设置失败');
          return false;
        } finally {
          savingRef.current = false;
          setSavingPreferences(false);
        }
      }, []);

      const moveProvider = React.useCallback((id, direction) => updatePreferences((current) => {
        const index = current.selectedIds.indexOf(id);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= current.selectedIds.length) return null;
        const selectedIds = [...current.selectedIds];
        [selectedIds[index], selectedIds[target]] = [selectedIds[target], selectedIds[index]];
        return { ...current, selectedIds };
      }), [updatePreferences]);

      const removeProvider = React.useCallback((id) => updatePreferences((current) => {
        if (!current.selectedIds.includes(id)) return null;
        const selectedIds = current.selectedIds.filter((value) => value !== id);
        const manualRemoved = current.manualProviderId === id;
        return {
          ...current,
          selectedIds,
          pillMode: manualRemoved ? 'auto' : current.pillMode,
          manualProviderId: manualRemoved ? null : current.manualProviderId,
        };
      }), [updatePreferences]);

      const selectProvider = React.useCallback((id) => updatePreferences((current) => {
        if (!current.selectedIds.includes(id)) return null;
        if (current.pillMode === 'manual' && current.manualProviderId === id) return null;
        return { ...current, pillMode: 'manual', manualProviderId: id };
      }), [updatePreferences]);

      const restoreAuto = React.useCallback(() => updatePreferences((current) => {
        if (current.pillMode === 'auto' && current.manualProviderId === null) return null;
        return { ...current, pillMode: 'auto', manualProviderId: null };
      }), [updatePreferences]);

      const addProvider = React.useCallback(async (id) => {
        const current = preferencesRef.current;
        if (!current || current.selectedIds.includes(id) || current.selectedIds.length >= MAX_PROVIDERS) return false;
        const saved = await updatePreferences((previous) => {
          if (previous.selectedIds.includes(id) || previous.selectedIds.length >= MAX_PROVIDERS) return null;
          return { ...previous, selectedIds: [...previous.selectedIds, id] };
        });
        if (saved) void load(true);
        return saved;
      }, [load, updatePreferences]);

      const current = projection?.next || projection?.lastUsed || null;
      const prefs = preferences || (data ? readPreferences(data.preferences) : null);
      const selectedProviders = prefs ? selectedProviderStates(data, prefs, requestError) : [];
      let activeProvider = null;
      let pillKind = 'loading';
      if (prefs) {
        if (prefs.selectedIds.length === 0) {
          pillKind = 'empty';
        } else if (prefs.pillMode === 'manual' && prefs.manualProviderId) {
          activeProvider = selectedProviders.find((provider) => provider.id === prefs.manualProviderId) || null;
          pillKind = activeProvider ? 'matched' : 'unmatched';
        } else {
          activeProvider = findSelectedProvider(selectedProviders, current);
          pillKind = activeProvider ? 'matched' : 'unmatched';
        }
      }

      const errorSuffix = requestError ? (data ? ' · 更新失败，显示缓存' : ' · 查询失败') : '';
      const activePeriod = activeProvider?.blocks?.find((block) => block.type === 'period')?.period || null;
      const nextPeriodAt = activePeriod?.nextAt ?? null;
      React.useEffect(() => {
        if (nextPeriodAt === null || nextPeriodAt === undefined) return;
        const timer = setTimeout(() => {
          setPeriodNow(Date.now());
          void load(true);
        }, Math.max(0, nextPeriodAt - Date.now()));
        return () => clearTimeout(timer);
      }, [nextPeriodAt, load]);
      const periodExpired = activePeriod?.nextAt !== null
        && activePeriod?.nextAt !== undefined
        && periodNow >= activePeriod.nextAt;
      const periodLabel = periodExpired ? activePeriod.nextLabel : activePeriod?.label;
      const showPeriod = (activeProvider?.id === 'deepseek' || activeProvider?.id === 'glm')
        && periodLabel && periodLabel !== '时段未知';
      const periodText = showPeriod ? ` · ${periodLabel}` : '';

      let fullText = `API 用量${errorSuffix}`;
      let pillTitle = fullText;
      let labelNodes = h('span', null, 'API 用量');

      if (pillKind === 'empty') {
        fullText = '无提供商';
        pillTitle = '当前无提供商，请先添加一个提供商';
        labelNodes = h('span', null, '无提供商');
      } else if (pillKind === 'unmatched') {
        fullText = `API 用量 · 未匹配${errorSuffix}`;
        pillTitle = fullText;
        labelNodes = h('span', null, 'API 用量 · 未匹配');
      } else if (pillKind === 'matched' && activeProvider) {
        const selectedSummary = activeProvider.definitionMissing
          ? ''
          : summaryText(activeProvider) || shortStatus(activeProvider);
        const name = activeProvider.definitionMissing ? 'Provider 定义不可用' : activeProvider.name;
        fullText = `${name}${selectedSummary ? ` ${selectedSummary}` : ''}${periodText}${errorSuffix}`;
        pillTitle = fullText;
        labelNodes = [
          h('span', { key: 'name', className: 'dau_name' }, name),
          selectedSummary ? h('span', { key: 'summary', className: 'dau_summary' }, selectedSummary) : null,
          showPeriod
            ? h(React.Fragment, { key: 'period' },
              h('span', { className: 'dau_sep', 'aria-hidden': true }, '·'),
              h('span', null, periodLabel))
            : null,
        ];
      }

      return h('span', {
        ref: dialog.rootRef,
        className: 'dau_anchor',
        style: { anchorName: dialog.anchorName },
        'data-composer-stat': 'api-usage',
      },
        h('style', null, CSS),
        h('button', {
          ref: dialog.triggerRef,
          className: 'dau_pill',
          type: 'button',
          'aria-haspopup': 'dialog',
          'aria-expanded': dialog.open,
          'aria-controls': dialog.open ? dialog.panelId : undefined,
          'aria-label': fullText,
          title: pillTitle,
          onClick: () => dialog.setOpen(!dialog.open),
        },
          h(ApiIcon),
          h('span', { className: 'dau_label' }, labelNodes)),
        dialog.open ? h(Dashboard, {
          Portal,
          data,
          loading,
          requestError,
          panelRef: dialog.panelRef,
          panelId: dialog.panelId,
          anchorName: dialog.anchorName,
          triggerRef: dialog.triggerRef,
          onRefresh: () => load(true),
          preferences: prefs,
          onMove: moveProvider,
          onRemove: removeProvider,
          onSelect: selectProvider,
          onRestoreAuto: restoreAuto,
          onAddProvider: addProvider,
          busy: savingPreferences,
          preferenceError,
        }) : null);
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.composer.dock', () => {
          return ctx.slots.register({
            name: 'conversation.composer.dock',
            id: 'dsh-api-usage',
            order: 2,
            label: 'API 用量',
          }, function DashboardSlot(props) {
            return h(StatusBar, {
              useProjection: props.useProjection,
              useDocumentPortal: props.useDocumentPortal,
            });
          });
        });
      },
    };
  },
});
