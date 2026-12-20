window.__ModuleLoader__.load({
  id: 'dsh-api-usage',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;
    const REFRESH_MS = 60_000;
    const STATE_URL = '/dsh-api-usage/state';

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
.dau_panel { position:fixed; z-index:1100; box-sizing:border-box; width:max-content; min-width:min(320px, calc(100vw - 24px)); max-width:min(460px, calc(100vw - 24px)); padding:16px; border:0; border-radius:var(--dsw-radius-lg); background:var(--dsw-specific-menu); backdrop-filter:var(--dsw-menu-backdrop-filter); --dsw-elevation-stroke-color:var(--dsw-alias-border-l1); box-shadow:var(--dsw-elevation-prominent); font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); cursor:default; max-height:calc(100dvh - 12px - max(12px, var(--dsh-frame-overlay-top, 12px))); overflow-x:hidden; overflow-y:auto; --dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2); --dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2); position-area:none; top:max(12px, var(--dsh-frame-overlay-top, 12px)); bottom:calc(anchor(top) + 8px); left:anchor(left); right:12px; position-try-fallbacks:--dau-window,--dau-opposite,--dau-wide-opposite,--dau-tall,--dau-viewport; align-self:end; justify-self:start; height:fit-content; min-height:0; margin:0; }
.dau_panel:focus { outline:none; }
.dau_title { display:flex; align-items:center; justify-content:space-between; gap:16px; margin-bottom:2px; color:var(--dsw-alias-label-primary); font-weight:500; }
.dau_title_label { display:inline-flex; align-items:center; gap:6px; min-width:0; }
.dau_title_label svg { width:14px; height:14px; flex:none; }
.dau_title_rule { margin-bottom:10px; border-top:0.5px solid var(--dsw-alias-border-l2); }
.dau_meta { margin-bottom:8px; color:var(--dsw-alias-label-tertiary); font-size:11px; overflow-wrap:anywhere; }
.dau_sr { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0, 0, 0, 0); white-space:nowrap; border:0; }
.dau_refresh { border:0; border-radius:var(--dsw-radius-sm); background:transparent; color:var(--dsw-alias-label-secondary); padding:2px 6px; font:inherit; font-size:11px; cursor:pointer; }
@media (hover: hover) { .dau_refresh:hover { background:var(--dsw-alias-interactive-bg-hover); } }
.dau_refresh:disabled { opacity:.55; cursor:default; }
.dau_config { margin:0 0 10px; padding:8px 10px; border-radius:var(--dsw-radius-sm); background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-state-warn-primary); font-size:11px; line-height:16px; }
.dau_config_title { margin-bottom:4px; color:var(--dsw-alias-label-primary); font-weight:500; }
.dau_config_line { overflow-wrap:anywhere; }
.dau_empty { padding:8px 0; color:var(--dsw-alias-label-tertiary); }
.dau_section + .dau_section { margin-top:14px; padding-top:12px; border-top:0.5px solid var(--dsw-alias-border-l2); }
.dau_section_title { display:flex; align-items:baseline; justify-content:space-between; gap:16px; margin-bottom:8px; color:var(--dsw-alias-label-primary); font-weight:500; }
.dau_section_title > span:first-child { min-width:0; overflow-wrap:anywhere; }
.dau_section_value { display:inline-flex; flex-wrap:wrap; justify-content:flex-end; gap:0 8px; min-width:0; font-variant-numeric:tabular-nums; text-align:right; }
.dau_badge { margin-left:6px; padding:0 5px; border:0.5px solid var(--dsw-alias-border-l2); border-radius:3px; color:var(--dsw-alias-label-tertiary); font-size:10px; line-height:16px; vertical-align:middle; }
.dau_notice { margin:0 0 6px; color:var(--dsw-alias-state-warn-primary); font-size:11px; line-height:16px; overflow-wrap:anywhere; }
.dau_details { display:grid; grid-template-columns:minmax(76px, auto) minmax(0, 1fr); gap:6px 16px; margin:0; color:var(--dsw-alias-label-tertiary); }
.dau_details + .dau_details { margin-top:6px; }
.dau_details dt, .dau_details dd { min-width:0; margin:0; }
.dau_details dd { color:var(--dsw-alias-label-secondary); font-variant-numeric:tabular-nums; text-align:right; overflow-wrap:anywhere; }
.dau_metric { margin-top:10px; }
.dau_metric + .dau_details { margin-top:8px; }
.dau_metric_head { display:flex; align-items:baseline; justify-content:space-between; gap:16px; }
.dau_metric_head > span { min-width:0; }
.dau_metric_label { color:var(--dsw-alias-label-tertiary); overflow-wrap:anywhere; }
.dau_metric_value { color:var(--dsw-alias-label-secondary); font-variant-numeric:tabular-nums; text-align:right; }
.dau_bar { height:6px; margin-top:6px; border-radius:999px; background:var(--dsw-alias-border-l2); overflow:hidden; }
.dau_bar_fill { height:100%; border-radius:inherit; background:var(--dsw-alias-label-tertiary); }
.dau_bar_fill.dau_ok { background:var(--dsw-alias-state-success-primary); }
.dau_bar_fill.dau_warn { background:var(--dsw-alias-state-warn-primary); }
.dau_bar_fill.dau_err { background:var(--dsw-alias-state-error-primary); }
.dau_bar_fill.dau_na { background:var(--dsw-alias-label-tertiary); }
.dau_metric_details { display:flex; flex-direction:column; gap:2px; margin-top:5px; color:var(--dsw-alias-label-tertiary); font-size:11px; line-height:16px; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
.dau_limit { margin-top:4px; color:var(--dsw-alias-state-error-primary); font-size:11px; line-height:16px; }
.dau_details dd.dau_ok, .dau_metric_value.dau_ok { color:var(--dsw-alias-state-success-primary); }
.dau_details dd.dau_warn, .dau_metric_value.dau_warn { color:var(--dsw-alias-state-warn-primary); }
.dau_details dd.dau_err, .dau_metric_value.dau_err { color:var(--dsw-alias-state-error-primary); }
.dau_details dd.dau_na, .dau_metric_value.dau_na { color:var(--dsw-alias-label-secondary); }
.dau_ok { color:var(--dsw-alias-state-success-primary); }
.dau_warn { color:var(--dsw-alias-state-warn-primary); }
.dau_err { color:var(--dsw-alias-state-error-primary); }
.dau_na { color:var(--dsw-alias-label-secondary); }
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

    function timeLine(label, timestamp, now, expiredText) {
      if (timestamp === null || timestamp === undefined) return null;
      const remaining = Number(timestamp) - now;
      const when = timestampText(timestamp, true);
      if (remaining <= 0) return `${label}：${when}（${expiredText}）`;
      return `${label}：${when}（还有 ${durationText(remaining)}）`;
    }

    function summaryText(provider) {
      if (!provider || !Array.isArray(provider.summary)) return '';
      return provider.summary.map((segment) => segment.text).filter(Boolean).join(' ');
    }

    function shortStatus(provider) {
      if (!provider) return '';
      if (provider.status === 'loading') return '查询中';
      if (provider.status === 'no-key') return '未配置';
      if (provider.status === 'error') return '查询失败';
      if (provider.status === 'unavailable') return '暂不可用';
      return '';
    }

    function statusMessage(provider) {
      if (!provider) return '暂无数据';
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
      return [];
    }

    function progressPercent(block) {
      const value = block.primary === 'left' ? block.leftPercent : block.usedPercent;
      if (block.unlimited || value === null || value === undefined || !Number.isFinite(Number(value))) return null;
      return Math.min(100, Math.max(0, Number(value)));
    }

    function ProgressMetric({ block, now }) {
      const value = progressPercent(block);
      const digits = block.percentDigits === 1 || block.percentDigits === 2 ? block.percentDigits : 0;
      const mainLabel = block.unlimited ? '额度' : block.primary === 'left' ? '剩余' : '已用';
      const percentText = block.unlimited ? '不限量' : value === null ? '—' : formatPercent(value, digits);
      const headerText = typeof block.headText === 'string' && block.headText
        ? block.headText
        : `${mainLabel} ${percentText}`;
      const details = [];
      if (block.usedText !== null && block.usedText !== undefined || block.totalText !== null && block.totalText !== undefined) {
        details.push(`已用 ${block.usedText ?? '—'} / ${block.totalText ?? '—'}`);
      }
      if (block.remainingText !== null && block.remainingText !== undefined) {
        details.push(`剩 ${block.remainingText}`);
      }
      const reset = timeLine('重置', block.resetsAt, now, '即将重置');
      if (reset) details.push(reset);
      const expires = timeLine('到期', block.expiresAt, now, '已到期');
      if (expires) details.push(expires);

      return h('div', { className: 'dau_metric' },
        h('div', { className: 'dau_metric_head' },
          h('span', { className: 'dau_metric_label' }, block.label || '用量'),
          h('span', { className: `dau_metric_value ${toneClass(block.tone)}` }, headerText)),
        !block.unlimited && value !== null
          ? h('div', { className: 'dau_bar', 'aria-hidden': 'true' },
            h('div', { className: `dau_bar_fill ${toneClass(block.tone)}`, style: { width: `${value}%` } }))
          : null,
        details.length > 0
          ? h('div', { className: 'dau_metric_details' }, details.map((line, index) => h('span', { key: index }, line)))
          : null,
        block.limited ? h('div', { className: 'dau_limit' }, '已限流') : null);
    }

    function ProviderSection({ provider, now }) {
      const blocks = Array.isArray(provider.blocks) ? provider.blocks : [];
      const segments = Array.isArray(provider.summary) ? provider.summary : [];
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
            elements.push(h(ProgressMetric, { key: block.id, block, now }));
          } else {
            simpleRows.push(...simpleBlockRows(block, now));
          }
        }
        flushRows();
      }

      return h('section', { className: 'dau_section' },
        h('div', { className: 'dau_section_title' },
          h('span', null,
            provider.name,
            provider.source === 'custom' ? h('span', { className: 'dau_badge' }, '自定义') : null),
          segments.length > 0 ? h('span', { className: 'dau_section_value' },
            segments.map((segment, index) => h('span', { key: index, className: toneClass(segment.tone) }, segment.text))) : null),
        provider.status !== 'ok'
          ? h('dl', { className: 'dau_details' },
            h('dt', null, '状态'), h('dd', { className: 'dau_na' }, statusMessage(provider)))
          : null,
        elements,
        Array.isArray(provider.notices) && provider.notices.length > 0
          ? provider.notices.map((notice, index) => h('div', { key: `notice-${index}`, className: 'dau_notice' }, notice))
          : null);
    }

    function ConfigErrors({ errors }) {
      if (!Array.isArray(errors) || errors.length === 0) return null;
      return h('div', { className: 'dau_config', role: 'status' },
        h('div', { className: 'dau_config_title' }, '自定义 Provider 配置有误'),
        errors.map((error, index) => h('div', { key: index, className: 'dau_config_line' }, error)));
    }

    function Dashboard({ Portal, data, loading, requestError, panelRef, panelId, anchorName, onRefresh }) {
      const now = useNow();
      const providers = Array.isArray(data?.providers) ? data.providers : [];
      const time = data?.fetchedAt ? new Date(data.fetchedAt).toLocaleTimeString('zh-CN', { hour12: false }) : '—';
      const errorNote = requestError ? (data ? '更新失败，显示缓存' : '查询失败') : '';
      return h(Portal, null,
        h('div', {
          id: panelId,
          ref: panelRef,
          tabIndex: -1,
          className: 'dau_panel',
          role: 'dialog',
          'aria-label': 'API 用量',
          style: { positionAnchor: anchorName },
        },
          h('div', { className: 'dau_title' },
            h('span', { className: 'dau_title_label' }, h(ApiIcon), 'API 用量'),
            h('button', { className: 'dau_refresh', type: 'button', onClick: onRefresh, disabled: loading }, loading ? '刷新中' : '刷新')),
          h('div', { className: 'dau_meta' },
            `每 60 秒刷新 · 更新于 ${time}${errorNote ? ` · ${errorNote}` : ''}`),
          h('div', { className: 'dau_title_rule', 'aria-hidden': true }),
          h('div', { className: 'dau_sr', role: 'status', 'aria-live': 'polite' }, errorNote),
          data ? h(ConfigErrors, { errors: data.configErrors }) : null,
          data
            ? providers.length > 0
              ? providers.map((provider) => h(ProviderSection, { key: provider.id, provider, now }))
              : h('div', { className: 'dau_empty' }, '暂无 Provider')
            : h('div', { className: 'dau_empty' }, requestError ? '查询失败' : '正在查询…')));
    }

    function StatusBar({ useProjection, useDocumentPortal }) {
      const projection = useProjection('modelSelection');
      const Portal = useDocumentPortal();
      const dialog = useDashboardDialog();
      const [data, setData] = React.useState(null);
      const [loading, setLoading] = React.useState(true);
      const [requestError, setRequestError] = React.useState('');
      const requestId = React.useRef(0);
      const loadingRef = React.useRef(false);
      const abortRef = React.useRef(null);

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

      const current = projection?.next || projection?.lastUsed || null;
      const providers = Array.isArray(data?.providers) ? data.providers : [];
      const selected = findSelectedProvider(providers, current);
      const selectedSummary = summaryText(selected) || shortStatus(selected);
      const deepseek = providers.find((provider) => provider.id === 'deepseek' && provider.source === 'builtin');
      const period = deepseek?.blocks?.find((block) => block.type === 'period')?.period;
      const stepfun = providers.find((provider) => provider.id === 'stepfun' && provider.source === 'builtin');
      const stepfunPeriod = stepfun?.blocks?.find((block) => block.type === 'period')?.period;
      const nextPeriodAt = [period?.nextAt, stepfunPeriod?.nextAt]
        .filter((value) => value !== null && value !== undefined)
        .sort((first, second) => first - second)[0] ?? null;
      const [periodNow, setPeriodNow] = React.useState(() => Date.now());
      React.useEffect(() => {
        if (nextPeriodAt === null) return;
        const timer = setTimeout(() => {
          setPeriodNow(Date.now());
          void load(true);
        }, Math.max(0, nextPeriodAt - Date.now()));
        return () => clearTimeout(timer);
      }, [nextPeriodAt, load]);
      const periodExpired = period?.nextAt !== null && period?.nextAt !== undefined && periodNow >= period.nextAt;
      const periodLabel = periodExpired ? period.nextLabel : period?.label;
      const showPeriod = selected?.id === 'deepseek' && periodLabel && periodLabel !== '时段未知';
      const periodText = showPeriod ? ` · ${periodLabel}` : '';
      const baseText = selected
        ? `${selected.name}${selectedSummary ? ` ${selectedSummary}` : ''}${periodText}`
        : 'API 用量';
      const fullText = `${baseText}${requestError ? (data ? ' · 更新失败，显示缓存' : ' · 查询失败') : ''}`;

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
          title: fullText,
          onClick: () => dialog.setOpen(!dialog.open),
        },
          h(ApiIcon),
          h('span', { className: 'dau_label' },
            selected ? h(React.Fragment, null,
              h('span', { className: 'dau_name' }, selected.name),
              selectedSummary ? h('span', { className: 'dau_summary' }, selectedSummary) : null,
              showPeriod ? h(React.Fragment, null,
                h('span', { className: 'dau_sep', 'aria-hidden': true }, '·'),
                h('span', null, periodLabel)) : null)
            : 'API 用量')),
        dialog.open ? h(Dashboard, {
          Portal,
          data,
          loading,
          requestError,
          panelRef: dialog.panelRef,
          panelId: dialog.panelId,
          anchorName: dialog.anchorName,
          onRefresh: () => load(true),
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
