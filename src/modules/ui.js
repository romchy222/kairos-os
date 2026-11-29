'use strict';
// Kairos OS · ui.js · кирпичики интерфейса: h/s, иконки, кнопки, карточки, окна, темы.
const SVG_NS = 'http://www.w3.org/2000/svg';
const ACCENTS = [
  { id: 'violet', name: 'Фиолетовый', rgb: '139,92,246', cls: 'kai-accent-violet' },
  { id: 'blue', name: 'Синий', rgb: '59,130,246', cls: 'kai-accent-blue' },
  { id: 'cyan', name: 'Бирюзовый', rgb: '34,211,238', cls: 'kai-accent-cyan' },
  { id: 'emerald', name: 'Изумрудный', rgb: '16,185,129', cls: 'kai-accent-emerald' },
  { id: 'amber', name: 'Янтарный', rgb: '245,158,11', cls: 'kai-accent-amber' },
  { id: 'rose', name: 'Розовый', rgb: '244,63,94', cls: 'kai-accent-rose' }
];
const THEMES = [
  { id: 'dark', name: 'Тёмная', icon: 'moon' },
  { id: 'light', name: 'Светлая', icon: 'sun' },
  { id: 'system', name: 'Системная', icon: 'info' }
];
const ICONS = {
  dot: ['c12 12 3'],
  home: ['M3 11l9-8 9 8', 'M5 10v10h5v-6h4v6h5V10'],
  map: ['M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z', 'M9 4v14', 'M15 6v14'],
  flask: ['M9 3h6', 'M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9V3', 'M7.5 15h9'],
  target: ['c12 12 9', 'c12 12 5', 'c12 12 1'],
  check: ['c12 12 9', 'M8 12.5l3 3 5-6'],
  book: ['M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z', 'M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3'],
  body: ['c12 5 2', 'M12 8v6', 'M7 10l5-1 5 1', 'M12 14l-3 7', 'M12 14l3 7'],
  dumbbell: ['M6 7v10', 'M3.5 9.5v5', 'M18 7v10', 'M20.5 9.5v5', 'M6 12h12'],
  wallet: ['M3 7a2 2 0 0 1 2-2h13v3', 'M3 7v11a2 2 0 0 0 2 2h16V8H5a2 2 0 0 1-2-1z', 'M16.5 14h1'],
  library: ['M4 4v16', 'M9 4v16', 'M13.5 6l4-1 3 14-4 1z'],
  language: ['M4 5h9', 'M8.5 3v2', 'M6 5c0 4 3 7 6.5 8', 'M12 5c-.5 4-3.5 7.5-7.5 9', 'M13 21l4-10 4 10', 'M14.5 17.5h5'],
  user: ['c12 8 4', 'M4 21a8 8 0 0 1 16 0'],
  users: ['c9 8 3.5', 'M2.5 20a6.5 6.5 0 0 1 13 0', 'c17 9 2.5', 'M16.5 14a5.5 5.5 0 0 1 5 5.5'],
  palette: ['M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2-.6-1.2.2-2.5 1.6-2.5H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3z', 'c7.5 11 1', 'c11 7.5 1', 'c16 8.5 1'],
  sparkle: ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z', 'M19 16v4', 'M17 18h4'],
  heart: ['M12 20s-7.5-4.6-9-9.5A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 9 3.5C19.5 15.4 12 20 12 20z'],
  bulb: ['M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z'],
  briefcase: ['M3 8h18v12H3z', 'M9 8V5h6v3', 'M3 13h18'],
  coin: ['c12 12 9', 'M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.1 0-2-.4-2.5-1.2', 'M12 6.5V8', 'M12 16v1.5'],
  bolt: ['M13 2L4 14h7l-1 8 9-12h-7z'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  alert: ['M12 3l10 18H2z', 'M12 10v5', 'M12 18v.5'],
  info: ['c12 12 9', 'M12 11v6', 'M12 7.5v.5'],
  copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  bell: ['M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16z', 'M10 20a2 2 0 0 0 4 0'],
  sun: ['c12 12 4', 'M12 3v2', 'M12 19v2', 'M3 12h2', 'M19 12h2', 'M5.6 5.6l1.4 1.4', 'M17 17l1.4 1.4', 'M5.6 18.4L7 17', 'M17 7l1.4-1.4'],
  moon: ['M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z'],
  pill: ['M10.5 3.5l10 10a5 5 0 0 1-7 7l-10-10a5 5 0 0 1 7-7z', 'M7 7l10 10']
};
let current = 'violet';
let currentThemeVal = 'system';
// Плотность интерфейса ('normal' | 'compact') и масштаб в процентах (90–120).
let currentDensityVal = 'normal';
let currentScaleVal = 100;
const SCALES = [90, 100, 110, 120];
let pluginRef = null;
let mediaListener = null;
let mediaQuery = null;
const openModals = new Set();
function resolveM(plugin) {
  const m = plugin && plugin.pg && plugin.pg.modules;
  if (!m) return {};
  if (typeof m.get === 'function' && typeof m.forEach === 'function') {
    const o = {};
    m.forEach(function (v, k) { o[k] = v; });
    return o;
  }
  return m;
}
function applyStyle(el, st) {
  Object.keys(st).forEach(function (k) {
    const v = st[k];
    if (v === null || v === undefined || v === false) return;
    if (k.indexOf('-') >= 0) el.style.setProperty(k, String(v));
    else el.style[k] = v;
  });
}
function appendKids(el, kids) {
  for (let i = 0; i < kids.length; i++) {
    const k = kids[i];
    if (k === null || k === undefined || k === false || k === true) continue;
    if (Array.isArray(k)) appendKids(el, k);
    else if (k instanceof Node) el.appendChild(k);
    else el.appendChild(document.createTextNode(String(k)));
  }
}
function applyAttrs(el, attrs) {
  if (!attrs) return;
  Object.keys(attrs).forEach(function (k) {
    const v = attrs[k];
    if (v === null || v === undefined || v === false) return;
    if (k === 'value') return;
    if (k === 'class') el.setAttribute('class', String(v));
    else if (k === 'style' && typeof v === 'object') applyStyle(el, v);
    else if (k === 'dataset') Object.keys(v).forEach(function (dk) { el.dataset[dk] = v[dk]; });
    else if (k === 'text') el.textContent = String(v);
    else if (k === 'checked') el.checked = true;
    else if (/^on[A-Z]/.test(k) && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  });
}
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  applyAttrs(el, attrs);
  appendKids(el, children);
  if (attrs && attrs.value !== null && attrs.value !== undefined && attrs.value !== false) el.value = attrs.value;
  return el;
}
function s(tag, attrs, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  applyAttrs(el, attrs);
  appendKids(el, children);
  return el;
}
function clear(el) {
  while (el && el.firstChild) el.removeChild(el.firstChild);
  return el;
}
function icon(name, size) {
  size = size || 18;
  const parts = ICONS[name] || ICONS.dot;
  const svg = s('svg', {
    viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    class: 'kai-icon', 'aria-hidden': 'true'
  });
  parts.forEach(function (p) {
    if (p.charAt(0) === 'c') {
      const a = p.slice(1).split(' ');
      svg.appendChild(s('circle', { cx: a[0], cy: a[1], r: a[2] }));
    } else {
      svg.appendChild(s('path', { d: p }));
    }
  });
  return svg;
}
function button(label, o) {
  o = o || {};
  const el = h('button', {
    type: 'button',
    class: 'kai-btn kai-btn-' + (o.kind || 'secondary') + (o.small ? ' kai-btn-sm' : ''),
    title: o.title,
    disabled: o.disabled
  }, o.icon ? icon(o.icon, o.small ? 14 : 16) : null, label ? h('span', { text: label }) : null);
  if (typeof o.onClick === 'function') {
    el.addEventListener('click', function (ev) { if (!el.disabled) o.onClick(ev); });
  }
  return el;
}
function card(o, ...children) {
  o = o || {};
  const head = (o.title || o.actions) ? h('header', { class: 'kai-card-head' },
    h('div', { class: 'kai-card-title' },
      o.icon ? h('span', { class: 'kai-card-icon' }, icon(o.icon, 18)) : null,
      h('div', { class: 'kai-card-titletext' },
        h('div', { class: 'kai-card-name', text: o.title || '' }),
        o.subtitle ? h('div', { class: 'kai-card-sub', text: o.subtitle }) : null)),
    o.actions ? h('div', { class: 'kai-card-actions' }, o.actions) : null) : null;
  return h('section', { class: 'kai-card' + (o.class ? ' ' + o.class : '') }, head, h('div', { class: 'kai-card-body' }, children));
}
function stat(o) {
  o = o || {};
  return h('div', { class: 'kai-stat' + (o.tone ? ' kai-tone-' + o.tone : '') },
    h('div', { class: 'kai-stat-label' }, o.icon ? icon(o.icon, 14) : null, h('span', { text: o.label || '' })),
    h('div', { class: 'kai-stat-value', text: o.value === null || o.value === undefined ? '—' : String(o.value) }),
    o.hint ? h('div', { class: 'kai-stat-hint', text: o.hint }) : null);
}
function clamp01(v) { v = Number(v); if (!isFinite(v)) return 0; return Math.max(0, Math.min(1, v)); }
function bar(o) {
  o = o || {};
  return h('div', { class: 'kai-bar', style: { height: (o.height || 8) + 'px' } },
    h('div', { class: 'kai-bar-fill', style: { width: (clamp01(o.value) * 100).toFixed(1) + '%', background: o.color || null } }));
}
function ring(o) {
  o = o || {};
  const size = o.size || 72, st = o.stroke || 8, v = clamp01(o.value);
  const r = (size - st) / 2, c = 2 * Math.PI * r, mid = size / 2;
  const svg = s('svg', { viewBox: '0 0 ' + size + ' ' + size, width: size, height: size },
    s('circle', { cx: mid, cy: mid, r: r, fill: 'none', stroke: 'var(--kai-bg-3)', 'stroke-width': st }),
    s('circle', {
      cx: mid, cy: mid, r: r, fill: 'none', stroke: o.color || 'var(--kai-accent)', 'stroke-width': st,
      'stroke-linecap': 'round', 'stroke-dasharray': c.toFixed(2), 'stroke-dashoffset': (c * (1 - v)).toFixed(2),
      transform: 'rotate(-90 ' + mid + ' ' + mid + ')', class: 'kai-ring-arc'
    }));
  return h('div', { class: 'kai-ring', style: { width: size + 'px', height: size + 'px' } }, svg,
    o.label !== null && o.label !== undefined ? h('div', { class: 'kai-ring-label', text: String(o.label) }) : null);
}
function chip(text, o) {
  o = o || {};
  return h('span', { class: 'kai-chip' + (o.tone ? ' kai-tone-' + o.tone : '') }, o.icon ? icon(o.icon, 13) : null, h('span', { text: text }));
}
function rank(level) {
  const core = resolveM(pluginRef).core;
  const r = core ? core.rankForLevel(level) : { id: 'E', name: 'E' };
  return h('span', { class: 'kai-rank', dataset: { rank: r.id } },
    h('span', { class: 'kai-rank-badge' }, r.id === 'P' ? icon('sparkle', 16) : r.id),
    h('span', { class: 'kai-rank-name', text: r.id === 'P' ? 'Парагон' : 'Ранг ' + r.id }));
}
function empty(o) {
  o = o || {};
  let action = null;
  if (o.action instanceof Node) action = o.action;
  else if (o.action && o.action.label) action = button(o.action.label, { kind: 'primary', onClick: o.action.onClick });
  return h('div', { class: 'kai-empty' },
    h('div', { class: 'kai-empty-icon' }, icon(o.icon || 'info', 24)),
    h('div', { class: 'kai-empty-title', text: o.title || '' }),
    o.text ? h('div', { class: 'kai-empty-text', text: o.text }) : null,
    action ? h('div', { class: 'kai-empty-action' }, action) : null);
}
function accentCls() {
  for (let i = 0; i < ACCENTS.length; i++) if (ACCENTS[i].id === current) return ACCENTS[i].cls;
  return ACCENTS[0].cls;
}
function applyAccent(el) {
  ACCENTS.forEach(function (a) { el.classList.remove(a.cls); });
  el.classList.add(accentCls());
}
function currentAccent() { return current; }
function setAccent(id, opts) {
  let ok = false;
  ACCENTS.forEach(function (a) { if (a.id === id) ok = true; });
  if (!ok) return false;
  current = id;
  document.querySelectorAll('.kai-root').forEach(applyAccent);
  if (pluginRef && !(opts && opts.save === false)) {
    pluginRef.loadData().then(function (d) {
      d = d || {};
      d.accent = id;
      return pluginRef.saveData(d);
    }).catch(function (e) { console.error('[Kairos OS] не удалось сохранить акцент', e); });
  }
  return true;
}
function getSystemTheme() {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}
function resolveTheme(id) {
  if (id === 'system') return getSystemTheme();
  return id === 'light' ? 'light' : 'dark';
}
function applyTheme(el) {
  el.classList.remove('kai-theme-dark', 'kai-theme-light');
  el.classList.add('kai-theme-' + resolveTheme(currentThemeVal));
  applyLayout(el);
}
function applyLayout(el) {
  el.classList.toggle('kai-density-compact', currentDensityVal === 'compact');
  el.style.setProperty('--kai-zoom', String(currentScaleVal / 100));
}
function saveSetting(key, value) {
  if (!pluginRef) return;
  pluginRef.loadData().then(function (d) {
    d = d || {};
    d[key] = value;
    return pluginRef.saveData(d);
  }).catch(function (e) { console.error('[Kairos OS] не удалось сохранить ' + key, e); });
}
function currentDensity() { return currentDensityVal; }
function setDensity(v) {
  currentDensityVal = v === 'compact' ? 'compact' : 'normal';
  document.querySelectorAll('.kai-root').forEach(applyLayout);
  saveSetting('density', currentDensityVal);
}
function currentScale() { return currentScaleVal; }
function setScale(v) {
  const n = Number(v);
  currentScaleVal = SCALES.indexOf(n) >= 0 ? n : 100;
  document.querySelectorAll('.kai-root').forEach(applyLayout);
  saveSetting('scale', currentScaleVal);
}
function currentTheme() { return currentThemeVal; }
function resolvedTheme() { return resolveTheme(currentThemeVal); }
function setTheme(id, opts) {
  let ok = false;
  THEMES.forEach(function (t) { if (t.id === id) ok = true; });
  if (!ok) return false;
  currentThemeVal = id;
  document.querySelectorAll('.kai-root').forEach(applyTheme);
  if (pluginRef && !(opts && opts.save === false)) {
    pluginRef.loadData().then(function (d) {
      d = d || {};
      d.theme = id;
      return pluginRef.saveData(d);
    }).catch(function (e) { console.error('[Kairos OS] не удалось сохранить тему', e); });
  }
  if (pluginRef && pluginRef.pg && pluginRef.pg.modules) {
    const v = pluginRef.pg.modules.get('views');
    if (v && typeof v.refreshViews === 'function') v.refreshViews();
  }
  return true;
}
function toggleTheme() {
  const now = resolveTheme(currentThemeVal);
  setTheme(now === 'dark' ? 'light' : 'dark');
}
function openModal(o) {
  o = o || {};
  const overlay = h('div', { class: 'kai-modal-overlay kai-root' });
  applyAccent(overlay);
  applyTheme(overlay);
  const bodyEl = h('div', { class: 'kai-modal-body' });
  let closed = false;
  const api = { close: null, body: bodyEl, el: overlay };
  const onKey = function (ev) {
    if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); api.close(); }
  };
  api.close = function () {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
    openModals.delete(api);
    if (typeof o.onClose === 'function') { try { o.onClose(); } catch (e) { console.error(e); } }
  };
  const xBtn = h('button', { type: 'button', class: 'kai-modal-x', title: 'Закрыть', onClick: function () { api.close(); } }, icon('x', 16));
  const modal = h('div', { class: 'kai-modal', style: { width: (o.width || 520) + 'px' }, role: 'dialog' },
    h('header', { class: 'kai-modal-head' }, h('div', { class: 'kai-modal-title', text: o.title || '' }), xBtn),
    bodyEl);
  if (o.buttons && o.buttons.length) {
    const foot = h('footer', { class: 'kai-modal-foot' });
    o.buttons.forEach(function (b) {
      foot.appendChild(button(b.label, {
        kind: b.kind || 'secondary', icon: b.icon,
        onClick: function () { if (typeof b.onClick === 'function') b.onClick(api.close); else api.close(); }
      }));
    });
    modal.appendChild(foot);
  }
  overlay.appendChild(modal);
  if (typeof o.content === 'function') {
    const r = o.content(bodyEl, api.close, api);
    if (r instanceof Node) bodyEl.appendChild(r);
  } else if (o.content instanceof Node) bodyEl.appendChild(o.content);
  else if (o.content) bodyEl.appendChild(document.createTextNode(String(o.content)));
  overlay.addEventListener('mousedown', function (ev) { if (ev.target === overlay) api.close(); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(overlay);
  openModals.add(api);
  return api;
}
async function init(plugin) {
  pluginRef = plugin;
  const d = await plugin.loadData();
  if (d && typeof d.accent === 'string') {
    ACCENTS.forEach(function (a) { if (a.id === d.accent) current = a.id; });
  }
  if (d && (d.theme === 'dark' || d.theme === 'light' || d.theme === 'system')) {
    currentThemeVal = d.theme;
  }
  if (d && d.density === 'compact') currentDensityVal = 'compact';
  if (d && SCALES.indexOf(Number(d.scale)) >= 0) currentScaleVal = Number(d.scale);
  if (typeof window !== 'undefined' && window.matchMedia) {
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    mediaListener = function () {
      if (currentThemeVal === 'system') {
        document.querySelectorAll('.kai-root').forEach(applyTheme);
      }
    };
    if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', mediaListener);
    else if (mediaQuery.addListener) mediaQuery.addListener(mediaListener);
  }
}
function dispose() {
  Array.from(openModals).forEach(function (m) { m.close(); });
  openModals.clear();
  if (mediaListener && mediaQuery) {
    if (mediaQuery.removeEventListener) mediaQuery.removeEventListener('change', mediaListener);
    else if (mediaQuery.removeListener) mediaQuery.removeListener(mediaListener);
  }
  mediaListener = null;
  mediaQuery = null;
  pluginRef = null;
}
module.exports = {
  init: init, dispose: dispose,
  h: h, s: s, clear: clear, icon: icon, ICONS: ICONS,
  button: button, card: card, stat: stat, bar: bar, ring: ring, chip: chip, rank: rank, empty: empty,
  openModal: openModal, ACCENTS: ACCENTS, setAccent: setAccent, currentAccent: currentAccent,
  accentClass: accentCls, applyAccent: applyAccent,
  THEMES: THEMES, setTheme: setTheme, currentTheme: currentTheme, resolvedTheme: resolvedTheme,
  toggleTheme: toggleTheme, applyTheme: applyTheme, getSystemTheme: getSystemTheme,
  resolveM: resolveM,
  currentDensity: currentDensity, setDensity: setDensity, currentScale: currentScale, setScale: setScale, SCALES: SCALES
};