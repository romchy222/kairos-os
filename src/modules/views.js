'use strict';
// Kairos OS · views.js · оболочка (боковое меню + основная область), реестр разделов.
const VIEW_TYPE = 'kairos-main';
const NAV = [
  { id: 'main', title: 'Главное', items: [
    { id: 'hq', title: 'Штаб', icon: 'home', step: 5, subtitle: 'Персонаж, атрибуты и план на сегодня' },
    { id: 'map', title: 'Карта пути', icon: 'map', step: 5, subtitle: 'Прогноз до 100 уровня' },
    { id: 'lab', title: 'Лаборатория', icon: 'flask', step: 5, subtitle: 'Сценарии и расчёт срока' }
  ] },
  { id: 'growth', title: 'Развитие', items: [
    { id: 'goals', title: 'Цели', icon: 'target', step: 6, subtitle: 'Годовые цели, проекты и показатели' },
    { id: 'habits', title: 'Привычки', icon: 'check', step: 4, subtitle: 'Ежедневные отметки' },
    { id: 'journals', title: 'Журналы', icon: 'book', step: 10, subtitle: 'Рефлексия дня, недели, года' }
  ] },
  { id: 'life', title: 'Жизнь и знания', items: [
    { id: 'body', title: 'Тело', icon: 'body', step: 7, subtitle: 'Антропометрия и динамика' },
    { id: 'training', title: 'Тренировки', icon: 'dumbbell', step: 7, subtitle: 'Подходы, рекорды, прогресс' },
    { id: 'finance', title: 'Финансы', icon: 'wallet', step: 8, subtitle: 'Счета, операции, капитал' },
    { id: 'nutrition', title: 'Питание', icon: 'dot', step: 8, subtitle: 'Калории, БЖУ и вода' },
    { id: 'health', title: 'Здоровье', icon: 'pill', step: 9, subtitle: 'Лекарства, курсы, болезни, анализы' },
    { id: 'people', title: 'Люди', icon: 'users', step: 9, subtitle: 'Контакты и взаимодействия' },
    { id: 'knowledge', title: 'Знания', icon: 'library', step: 10, subtitle: 'Заметки, ресурсы, цитаты' },
    { id: 'dictionaries', title: 'Словари', icon: 'language', step: 10, subtitle: 'Слова и повторение' }
  ] },
  { id: 'system', title: 'Система', items: [
    { id: 'profile', title: 'Профиль', icon: 'user', step: 3, subtitle: 'Личные данные и резервные копии' }
  ] }
];
let plugin = null;
function resolveM(p) {
  const m = p && p.pg && p.pg.modules;
  if (!m) return {};
  if (typeof m.get === 'function' && typeof m.forEach === 'function') {
    const o = {};
    m.forEach(function (v, k) { o[k] = v; });
    return o;
  }
  return m;
}
function msgOf(e) { return e && e.message ? e.message : String(e); }
function findSection(id) {
  for (let i = 0; i < NAV.length; i++) {
    for (let j = 0; j < NAV[i].items.length; j++) {
      if (NAV[i].items[j].id === id) return NAV[i].items[j];
    }
  }
  return null;
}
function defaultSection() {
  for (let i = 0; i < NAV.length; i++) {
    for (let j = 0; j < NAV[i].items.length; j++) {
      if (typeof NAV[i].items[j].render === 'function') return NAV[i].items[j].id;
    }
  }
  return NAV[0].items[0].id;
}
function registerSection(def) {
  if (!def || !def.id) throw new Error('registerSection: нужен id');
  const ex = findSection(def.id);
  if (ex) {
    Object.assign(ex, def);
  } else {
    let g = def.group ? NAV.find(function (x) { return x.id === def.group; }) : null;
    if (!g) g = NAV[NAV.length - 1];
    g.items.push(Object.assign({ icon: 'dot', step: 0, subtitle: '' }, def));
  }
  refreshViews();
}
function refreshViews() {
  if (!plugin) return;
  plugin.app.workspace.getLeavesOfType(VIEW_TYPE).forEach(function (leaf) {
    if (leaf.view && typeof leaf.view.rebuild === 'function') leaf.view.rebuild();
  });
}
async function openMain(sectionId) {
  if (!plugin) return;
  const ws = plugin.app.workspace;
  let leaf = ws.getLeavesOfType(VIEW_TYPE)[0];
  if (!leaf) {
    // Пустую вкладку («Новая вкладка») занимаем, а не плодим рядом ещё одну.
    const act = ws.getMostRecentLeaf ? ws.getMostRecentLeaf() : null;
    leaf = act && act.view && act.view.getViewType() === 'empty' ? act : ws.getLeaf('tab');
    await leaf.setViewState({ type: VIEW_TYPE, active: true, state: sectionId ? { section: sectionId } : {} });
  } else if (sectionId && leaf.view && typeof leaf.view.setSection === 'function') {
    leaf.view.setSection(sectionId);
  }
  ws.revealLeaf(leaf);
}
class KairosView extends obsidian.ItemView {
  constructor(leaf) {
    super(leaf);
    this.sectionId = defaultSection();
  }
  getViewType() { return VIEW_TYPE; }
  getDisplayText() {
    const sec = findSection(this.sectionId);
    return 'Kairos OS' + (sec ? ' · ' + sec.title : '');
  }
  getIcon() { return 'layout-dashboard'; }
  getState() { return { section: this.sectionId }; }
  async setState(state, result) {
    if (state && typeof state.section === 'string' && findSection(state.section)) this.sectionId = state.section;
    this.rebuild();
    await super.setState(state, result);
  }
  async onOpen() { this.rebuild(); }
  async onClose() { this.contentEl.empty(); }
  setSection(id) {
    if (!findSection(id)) return;
    this.sectionId = id;
    this.rebuild();
    if (this.leaf && typeof this.leaf.updateHeader === 'function') this.leaf.updateHeader();
    // Заголовок в шапке вкладки Obsidian сам не обновляется при смене раздела.
    if (this.titleEl && typeof this.titleEl.setText === 'function') this.titleEl.setText(this.getDisplayText());
    plugin.app.workspace.requestSaveLayout();
  }
  rebuild() {
    const M = resolveM(plugin);
    const ui = M.ui;
    const root = this.contentEl;
    root.empty();
    if (!ui) { root.setText('Модуль интерфейса не загружен. Ctrl+P → «Журнал загрузки модулей».'); return; }
    root.classList.add('kai-root', 'kai-shell');
    ui.applyAccent(root);
    ui.applyTheme(root);
    const h = ui.h;
    const sec = findSection(this.sectionId) || findSection(defaultSection());
    const bodyEl = h('div', { class: 'kai-page-body' });
    const headEl = h('header', { class: 'kai-page-head' },
      h('div', { class: 'kai-page-title', text: sec.title }),
      sec.subtitle ? h('p', { class: 'kai-page-sub', text: sec.subtitle }) : null);
    root.appendChild(this.buildNav(ui));
    root.appendChild(h('main', { class: 'kai-main' },
      h('div', { class: 'kai-page' }, headEl, bodyEl)));
    this.renderSection(bodyEl, sec, ui, M);
    watchArrange(bodyEl, headEl, sec);
  }
  buildNav(ui) {
    const h = ui.h;
    const resolved = ui.resolvedTheme();
    const themeIcon = resolved === 'light' ? 'sun' : 'moon';
    const themeLabel = resolved === 'light' ? 'Светлая тема' : 'Тёмная тема';
    const nav = h('aside', { class: 'kai-nav' },
      h('div', { class: 'kai-brand' },
        h('span', { class: 'kai-brand-mark' }, ui.icon('bolt', 20)),
        h('span', { class: 'kai-brand-text' },
          h('span', { class: 'kai-brand-name', text: 'Kairos OS' }),
          h('span', { class: 'kai-brand-sub', text: 'версия ' + (plugin.pg ? plugin.pg.version : '') })),
        h('button', {
          type: 'button', class: 'kai-theme-toggle', title: themeLabel + ' · нажмите, чтобы переключить',
          onClick: () => ui.toggleTheme()
        }, ui.icon(themeIcon, 16))),
      h('button', {
        type: 'button', class: 'kai-quick-btn', title: 'Быстрая запись',
        onClick: () => { const q = plugin.pg.modules.get('quick'); if (q) q.openQuick(); }
      }, ui.icon('bolt', 16), h('span', { text: 'Быстрая запись' })));
    NAV.forEach((g) => {
      nav.appendChild(h('div', { class: 'kai-nav-group' },
        h('div', { class: 'kai-nav-title', text: g.title }),
        g.items.map((it) => h('button', {
          type: 'button',
          class: 'kai-nav-item' + (it.id === this.sectionId ? ' is-active' : ''),
          title: it.subtitle || it.title,
          onClick: () => this.setSection(it.id)
        }, ui.icon(it.icon, 18), h('span', { text: it.title })))));
    });
    return nav;
  }
  renderSection(bodyEl, sec, ui, M) {
    if (typeof sec.render !== 'function') {
      bodyEl.appendChild(ui.card({}, ui.empty({
        icon: sec.icon,
        title: 'Раздел «' + sec.title + '» недоступен.',
        text: 'Модуль раздела не загрузился. Ctrl+P → «Журнал загрузки модулей».'
      })));
      return;
    }
    const fail = function (e) {
      console.error('[Kairos OS] ошибка раздела ' + sec.id, e);
      ui.clear(bodyEl);
      bodyEl.appendChild(ui.card({ title: 'Ошибка раздела', icon: 'alert', subtitle: sec.title },
        ui.h('p', { class: 'kai-muted', text: msgOf(e) })));
    };
    try {
      const r = sec.render(bodyEl, { plugin: plugin, view: this, ui: ui, core: M.core });
      if (r && typeof r.then === 'function') r.catch(fail);
    } catch (e) { fail(e); }
  }
}
/* Порядок блоков раздела. Модули-надстройки (recurring, finstyle, refine, kitchen…) добавляют свои карточки
   в начало раздела, и основной блок с заголовком раздела (.kai-hero) оказывался посреди страницы,
   повторяя заголовок. Поднимаем основной блок наверх и прячем дублирующую шапку страницы. */
// Сервисные блоки надстроек (справочники, обзоры) — всегда в конце раздела.
const ADDON_CLASSES = ['kai-ref-holder', 'kai-ref-card', 'kai-ov-block'];
function isAddon(el) {
  for (let i = 0; i < ADDON_CLASSES.length; i++) if (el.classList.contains(ADDON_CLASSES[i])) return true;
  return false;
}
function arrangeSection(bodyEl, headEl, sec) {
  const kids = Array.from(bodyEl.children);
  const firstAddon = kids.findIndex(isAddon);
  if (firstAddon >= 0 && kids.slice(firstAddon).some(function (k) { return !isAddon(k); })) {
    kids.filter(isAddon).forEach(function (n) { bodyEl.appendChild(n); });
  }
  let main = null;
  bodyEl.querySelectorAll('.kai-hero').forEach(function (hero) {
    if (main) return;
    const t = hero.querySelector('.kai-hero-title');
    if (t && t.textContent.trim() === sec.title) main = hero;
  });
  if (!main) return;
  let top = main;
  while (top.parentElement && top.parentElement !== bodyEl) top = top.parentElement;
  if (top.parentElement !== bodyEl) return;
  // Блоки перед основным — это надстройки: переносим их в конец, сохраняя порядок.
  const before = [];
  for (let n = bodyEl.firstElementChild; n && n !== top; n = n.nextElementSibling) before.push(n);
  const tail = Array.from(bodyEl.children).filter(isAddon);
  before.forEach(function (n) { if (tail.indexOf(n) < 0) bodyEl.insertBefore(n, tail[0] || null); });
  headEl.classList.add('kai-page-head-hidden');
}
function watchArrange(bodyEl, headEl, sec) {
  const run = function () { try { arrangeSection(bodyEl, headEl, sec); } catch (e) { console.error('[Kairos OS] arrange', e); } };
  run();
  if (typeof MutationObserver === 'undefined') return;
  const ob = new MutationObserver(run);
  ob.observe(bodyEl, { childList: true });
  setTimeout(function () { ob.disconnect(); run(); }, 4000);
}
async function init(p) {
  plugin = p;
  p.registerView(VIEW_TYPE, function (leaf) { return new KairosView(leaf); });
  p.addCommand({ id: 'open-main', name: 'Открыть Kairos OS', callback: function () { openMain(); } });
  p.addRibbonIcon('layout-dashboard', 'Открыть Kairos OS', function () { openMain(); });
  // Kairos — основной интерфейс хранилища: открывается сам при запуске Obsidian
  // (отключается в «Настройках»: «Открывать при запуске»).
  p.app.workspace.onLayoutReady(async function () {
    let d = null;
    try { d = await p.loadData(); } catch (e) { d = null; }
    if (d && d.openOnStart === false) return;
    if (!plugin) return;
    await openMain();
    const leaf = plugin.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (leaf) plugin.app.workspace.setActiveLeaf(leaf, { focus: true });
  });
}
function dispose() { plugin = null; }
module.exports = {
  /* KAI-PATCH-1210V · доступ к секции по id для хуков разделов */
  getSection: findSection,
  init: init, dispose: dispose, registerSection: registerSection, openMain: openMain,
  refreshViews: refreshViews, VIEW_TYPE: VIEW_TYPE, NAV: NAV
};