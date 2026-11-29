'use strict';

/* Kairos OS · 0.12.5.8 · бейджи на карточках разделов
   KAI-PATCH-1258B
   Читает данные и дописывает чипы к существующим заголовкам карточек.
   Чужие модули не редактируются. */

const KAI_MARK = 'KAI-PATCH-1258B';
const CANONICAL_YEAR = 2000;

const ATTRS = {
  health: 'Здоровье',
  intellect: 'Интеллект',
  spirit: 'Духовность',
  social: 'Социум',
  career: 'Карьера',
  finance: 'Финансы'
};

const TBL = {
  topics: 'knowledge.topics',
  topicAttrs: 'knowledge.topic_attrs',
  notes: 'knowledge.notes',
  contacts: 'people.contacts',
  social: 'people.social',
  langs: 'dict.languages',
  langcodes: 'dict.langcodes'
};

const NOTE_LIMIT = 40;
const TOPIC_LIMIT = 40;
const CONTACT_LIMIT = 60;
const LANG_LIMIT = 30;

function textOf(row, key) {
  if (!row) return '';
  const v = row[key];
  return v === null || v === undefined ? '' : String(v);
}

function attrLabel(code) {
  const c = String(code === null || code === undefined ? '' : code).trim().toLowerCase();
  if (ATTRS[c]) return ATTRS[c];
  return 'Без атрибута';
}

function collapse(s) {
  const src = String(s === null || s === undefined ? '' : s);
  let out = '';
  let space = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src.charAt(i);
    if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t') {
      space = true;
      continue;
    }
    if (space && out.length) out = out + ' ';
    space = false;
    out = out + ch;
  }
  return out;
}

function parseTags(text) {
  const src = String(text === null || text === undefined ? '' : text).split(';').join(',');
  const parts = src.split(',');
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const t = collapse(parts[i]).trim();
    if (t) out.push(t);
  }
  return out;
}

function isArchived(row) {
  if (!row) return false;
  const v = row.archived;
  if (v === true) return true;
  const s = String(v === null || v === undefined ? '' : v).toLowerCase();
  return s === '1' || s === 'true' || s === 'yes';
}

function normCode(s) {
  return String(s === null || s === undefined ? '' : s).trim().toLowerCase();
}

function snippet(text, max) {
  const s = String(text === null || text === undefined ? '' : text);
  const m = Number(max) || 0;
  if (m <= 0 || s.length <= m) return s;
  return s.slice(0, m) + String.fromCharCode(8230);
}

function yearList(raw) {
  const out = [];
  const seen = {};
  function push(y) {
    if (y === null || y === undefined || y === '') return;
    const k = String(y);
    if (seen[k]) return;
    seen[k] = true;
    out.push(y);
  }
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) push(raw[i]);
  }
  push(CANONICAL_YEAR);
  push(new Date().getFullYear());
  return out;
}

async function readRows(S, name) {
  const out = [];
  if (!S || typeof S.openTable !== 'function') return out;
  let raw = [];
  try { raw = await S.listYears(name); } catch (e) { raw = []; }
  const years = yearList(raw);
  for (let i = 0; i < years.length; i++) {
    let t = null;
    try { t = await S.openTable(name, years[i]); } catch (e) { t = null; }
    if (!t) continue;
    let rows = [];
    try { rows = t.all(); } catch (e) { rows = []; }
    if (!Array.isArray(rows)) continue;
    for (let j = 0; j < rows.length; j++) out.push(rows[j]);
  }
  return out;
}

function insideModal(el) {
  let p = el;
  for (let k = 0; k < 8 && p; k++) {
    let cn = '';
    try { cn = String(p.className || ''); } catch (e) { cn = ''; }
    if (cn.indexOf('kai-modal') >= 0) return true;
    if (cn.indexOf('kai-dialog') >= 0) return true;
    if (cn.indexOf('modal-container') >= 0) return true;
    p = p.parentNode;
  }
  return false;
}

function leafMatch(root, name) {
  const target = collapse(name).trim();
  if (!root || !target) return null;
  let list = [];
  try { list = root.querySelectorAll('*'); } catch (e) { return null; }
  for (let i = 0; i < list.length; i++) {
    const el = list[i];
    if (!el) continue;
    if (el.children && el.children.length > 0) continue;
    const t = collapse(el.textContent).trim();
    if (t !== target) continue;
    if (insideModal(el)) continue;
    return el;
  }
  return null;
}

function hasBadgeRow(node) {
  if (!node) return false;
  const nx = node.nextSibling;
  if (!nx) return false;
  let cn = '';
  try { cn = String(nx.className || ''); } catch (e) { cn = ''; }
  return cn.indexOf('kai-badge-row') >= 0;
}

function chipRow(items, cls) {
  const wrap = document.createElement('span');
  wrap.className = 'kai-badge-row';
  const list = Array.isArray(items) ? items : [];
  for (let i = 0; i < list.length; i++) {
    const c = document.createElement('span');
    c.className = cls ? String(cls) : 'kai-badge';
    c.textContent = String(list[i]);
    wrap.appendChild(c);
  }
  return wrap;
}

function insertAfter(node, child) {
  if (!node || !child) return false;
  if (!node.parentNode) return false;
  try {
    node.parentNode.insertBefore(child, node.nextSibling);
    return true;
  } catch (e) {
    return false;
  }
}

function applyOne(ui, root, name, items, cls) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return 0;
  const node = leafMatch(root, name);
  if (!node) return 0;
  if (hasBadgeRow(node)) return 0;
  const row = chipRow(list, cls);
  if (insertAfter(node, row)) return 1;
  return 0;
}

async function paintKnowledge(plugin, root) {
  const S = plugin.pg.modules.get('storage');
  if (!S || !root) return 0;
  const topics = await readRows(S, TBL.topics);
  const tattrs = await readRows(S, TBL.topicAttrs);
  const notes = await readRows(S, TBL.notes);

  const amap = {};
  for (let i = 0; i < tattrs.length; i++) {
    const a = tattrs[i];
    if (!a) continue;
    const id = textOf(a, 'topic');
    if (!id) continue;
    amap[id] = textOf(a, 'attr');
  }

  let painted = 0;
  const tn = Math.min(topics.length, TOPIC_LIMIT);
  for (let i = 0; i < tn; i++) {
    const t = topics[i];
    const name = textOf(t, 'name');
    if (!name) continue;
    const attr = amap[textOf(t, 'id')];
    painted = painted + applyOne(null, root, name, [attrLabel(attr)], 'kai-badge');
  }

  const nn = Math.min(notes.length, NOTE_LIMIT);
  for (let i = 0; i < nn; i++) {
    const n = notes[i];
    const title = textOf(n, 'title');
    if (!title) continue;
    const tags = parseTags(textOf(n, 'tags'));
    if (!tags.length) continue;
    painted = painted + applyOne(null, root, title, tags, 'kai-badge kai-badge-tag');
  }

  return painted;
}

async function paintDictionaries(plugin, root) {
  const S = plugin.pg.modules.get('storage');
  if (!S || !root) return 0;
  const langs = await readRows(S, TBL.langs);
  const codes = await readRows(S, TBL.langcodes);

  const cmap = {};
  for (let i = 0; i < codes.length; i++) {
    const r = codes[i];
    if (!r) continue;
    const lid = textOf(r, 'lang');
    if (!lid) continue;
    cmap[lid] = normCode(textOf(r, 'code'));
  }

  let painted = 0;
  let done = 0;
  for (let i = 0; i < langs.length; i++) {
    if (done >= LANG_LIMIT) break;
    const g = langs[i];
    if (!g) continue;
    if (isArchived(g)) continue;
    const name = textOf(g, 'name');
    if (!name) continue;
    const code = cmap[textOf(g, 'id')] || '';
    if (!code) continue;
    const n = applyOne(null, root, name, [code], 'kai-badge kai-badge-code');
    painted = painted + n;
    if (n) done++;
  }
  return painted;
}

async function paintPeople(plugin, root) {
  const S = plugin.pg.modules.get('storage');
  if (!S || !root) return 0;
  const contacts = await readRows(S, TBL.contacts);
  const social = await readRows(S, TBL.social);

  const smap = {};
  for (let i = 0; i < social.length; i++) {
    const r = social[i];
    if (!r) continue;
    const cid = textOf(r, 'contact');
    if (!cid) continue;
    const t = collapse(textOf(r, 'text')).trim();
    if (!t) continue;
    smap[cid] = smap[cid] ? (smap[cid] + ' › ' + t) : t;
  }

  let painted = 0;
  let done = 0;
  for (let i = 0; i < contacts.length; i++) {
    if (done >= CONTACT_LIMIT) break;
    const c = contacts[i];
    if (!c) continue;
    if (isArchived(c)) continue;
    const name = textOf(c, 'name');
    if (!name) continue;
    const txt = smap[textOf(c, 'id')];
    if (!txt) continue;
    const n = applyOne(null, root, name, [snippet(txt, 60)], 'kai-badge kai-badge-social');
    painted = painted + n;
    if (n) done++;
  }
  return painted;
}

function runPaint(plugin, el, painter) {
  if (!el || typeof painter !== 'function') return;
  const stops = [140, 460, 1000, 1800];
  for (let i = 0; i < stops.length; i++) {
    const ms = stops[i];
    setTimeout(function () {
      try {
        const r = painter(plugin, el);
        if (r && typeof r.catch === 'function') r.catch(function () {});
      } catch (e) {}
    }, ms);
  }
}

function hookSection(plugin, id, tag, wrapper, tries) {
  const V = plugin.pg.modules.get('views');
  const n = tries === null || tries === undefined ? 0 : Number(tries);
  const def = (V && typeof V.getSection === 'function') ? V.getSection(id) : null;
  if (!def || typeof def.render !== 'function') {
    if (n < 14) {
      setTimeout(function () { hookSection(plugin, id, tag, wrapper, n + 1); }, 150);
    }
    return false;
  }
  const key = '__kai_hook_' + tag;
  if (def[key]) return true;
  const prev = def.render;
  def.render = function (el, ctx) {
    const res = prev.call(def, el, ctx);
    try { wrapper(plugin, el, ctx); } catch (e) {}
    return res;
  };
  def[key] = true;
  return true;
}

function wrapKnowledge(plugin) {
  return hookSection(plugin, 'knowledge', 'badge-knowledge', function (p, el) {
    runPaint(p, el, paintKnowledge);
  });
}

function wrapDictionaries(plugin) {
  return hookSection(plugin, 'dictionaries', 'badge-dicts', function (p, el) {
    runPaint(p, el, paintDictionaries);
  });
}

function wrapPeople(plugin) {
  return hookSection(plugin, 'people', 'badge-people', function (p, el) {
    runPaint(p, el, paintPeople);
  });
}

function copyPlain(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = String(text === null || text === undefined ? '' : text);
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const done = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!done;
  } catch (e) {
    return false;
  }
}

function copyTextSafe(text) {
  const body = String(text === null || text === undefined ? '' : text);
  let nav = null;
  try { nav = (typeof navigator === 'undefined') ? null : navigator; } catch (e) { nav = null; }
  if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      return nav.clipboard.writeText(body).then(function () { return true; }).catch(function () {
        return copyPlain(body);
      });
    } catch (e) {}
  }
  return Promise.resolve(copyPlain(body));
}

function fmtNum(n) {
  const s = String(Math.round(Number(n) || 0));
  let out = '';
  let cnt = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    out = s.charAt(i) + out;
    cnt++;
    if (cnt % 3 === 0 && i > 0) out = ' ' + out;
  }
  return out;
}

function checksToText(checks, version) {
  const list = Array.isArray(checks) ? checks : [];
  const lines = [];
  let ok = 0;
  let fail = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i] || {};
    let head = 'FAIL ';
    if (c.ok) { ok++; head = 'OK   '; } else { fail++; }
    let line = head + String(c.name === null || c.name === undefined ? '' : c.name);
    const d = c.detail === null || c.detail === undefined ? '' : String(c.detail);
    if (d) line = line + ' · ' + d;
    lines.push(line);
  }
  lines.unshift('Версия ' + String(version === null || version === undefined ? '' : version) + ' · Проверок: ' + String(list.length));
  lines.push('Итог: OK ' + String(ok) + ' · FAIL ' + String(fail));
  return lines.join('\n');
}

function cmpVersion(a, b) {
  const pa = String(a === null || a === undefined ? '' : a).split('.');
  const pb = String(b === null || b === undefined ? '' : b).split('.');
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = parseInt(pa[i], 10) || 0;
    const y = parseInt(pb[i], 10) || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

function showText(plugin, title, text) {
  const ui = plugin.pg.modules.get('ui');
  if (!ui || typeof ui.openModal !== 'function') {
    try { window.alert(String(text === null || text === undefined ? '' : text)); } catch (e) {}
    return;
  }
  const body0 = String(text === null || text === undefined ? '' : text);
  ui.openModal({
    title: String(title === null || title === undefined ? '' : title),
    width: 820,
    content: function (body, close) {
      body.appendChild(ui.h('pre', { class: 'kai-report-pre', text: body0 }));
      const row = ui.h('div', { class: 'kai-report-actions' });
      const b1 = ui.h('button', { class: 'kai-btn', text: 'Копировать' });
      b1.addEventListener('click', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        copyTextSafe(body0).then(function (done) { if (!done) copyPlain(body0); });
      });
      const b2 = ui.h('button', { class: 'kai-btn', text: 'Закрыть' });
      b2.addEventListener('click', function () {
        if (typeof close === 'function') close();
      });
      row.appendChild(b1);
      row.appendChild(b2);
      body.appendChild(row);
    }
  });
}

async function runSelftest(plugin) {
  const V = (plugin.pg && plugin.pg.version) ? String(plugin.pg.version) : '';
  const checks = [];
  function ok(name, detail) {
    checks.push({ ok: true, name: String(name), detail: detail === null || detail === undefined ? '' : String(detail) });
  }
  function fail(name, detail) {
    checks.push({ ok: false, name: String(name), detail: detail === null || detail === undefined ? '' : String(detail) });
  }
  function chk(cond, name, detail) {
    if (cond) ok(name, detail); else fail(name, detail);
  }

  chk(cmpVersion(V, '0.12.5.8') >= 0, 'версия не ниже 0.12.5.8', V);

  const ui = plugin.pg.modules.get('ui');
  const S = plugin.pg.modules.get('storage');
  chk(!!ui, 'ui доступен');
  chk(!!S, 'storage доступен');
  chk(KAI_MARK === 'KAI-PATCH-1258B', 'маркер', KAI_MARK);

  chk(attrLabel('health') === 'Здоровье', 'attrLabel здоровье', attrLabel('health'));
  chk(attrLabel('') === 'Без атрибута', 'attrLabel пусто', attrLabel(''));
  chk(attrLabel('zzz') === 'Без атрибута', 'attrLabel неизвестное', attrLabel('zzz'));

  chk(collapse('  a   b  ') === 'a b', 'collapse', collapse('  a   b  '));
  chk(parseTags('a, b;c').length === 3, 'parseTags три', String(parseTags('a, b;c').length));
  chk(parseTags('').length === 0, 'parseTags пусто', '0');
  chk(normCode(' RU ') === 'ru', 'normCode', normCode(' RU '));
  chk(snippet('abcdefghij', 5) === 'abcde' + String.fromCharCode(8230), 'snippet');

  const box = document.createElement('div');
  const span = document.createElement('span');
  span.textContent = 'Тема А';
  box.appendChild(span);
  const found = leafMatch(box, 'Тема А');
  chk(found === span, 'leafMatch находит узел');
  chk(leafMatch(box, 'Тема Б') === null, 'leafMatch не находит чужое');
  chk(leafMatch(box, '') === null, 'leafMatch пустое имя');

  const row = chipRow(['Здоровье', 'Карьера']);
  chk(row.className.indexOf('kai-badge-row') >= 0, 'chipRow класс');
  chk(row.children.length === 2, 'chipRow два чипа', String(row.children.length));

  insertAfter(span, row);
  chk(span.nextSibling === row, 'insertAfter вставил после');
  chk(hasBadgeRow(span) === true, 'hasBadgeRow видит строку');
  chk(hasBadgeRow(row) === false, 'hasBadgeRow на себе — нет');

  const painted = applyOne(null, box, 'Тема А', ['Здоровье'], 'kai-badge');
  chk(painted === 0, 'повторная вставка заблокирована', String(painted));

  const topics = await readRows(S, TBL.topics);
  ok('knowledge.topics читается', 'тем ' + String(topics.length));
  const tattrs = await readRows(S, TBL.topicAttrs);
  ok('knowledge.topic_attrs читается', 'атрибутов ' + String(tattrs.length));
  const notes = await readRows(S, TBL.notes);
  ok('knowledge.notes читается', 'заметок ' + String(notes.length));
  const contacts = await readRows(S, TBL.contacts);
  ok('people.contacts читается', 'людей ' + String(contacts.length));
  const soc = await readRows(S, TBL.social);
  ok('people.social читается', 'записей ' + String(soc.length));
  const langs = await readRows(S, TBL.langs);
  ok('dict.languages читается', 'языков ' + String(langs.length));
  const codes = await readRows(S, TBL.langcodes);
  ok('dict.langcodes читается', 'кодов ' + String(codes.length));

  const VV = plugin.pg.modules.get('views');
  let hasK = false;
  let hasD = false;
  let hasP = false;
  try {
    const dk = (VV && typeof VV.getSection === 'function') ? VV.getSection('knowledge') : null;
    hasK = !!(dk && dk['__kai_hook_badge-knowledge']);
    const dd = (VV && typeof VV.getSection === 'function') ? VV.getSection('dictionaries') : null;
    hasD = !!(dd && dd['__kai_hook_badge-dicts']);
    const dp = (VV && typeof VV.getSection === 'function') ? VV.getSection('people') : null;
    hasP = !!(dp && dp['__kai_hook_badge-people']);
  } catch (e) {}
  chk(hasK, 'бейджи в Знаниях подключены');
  chk(hasD, 'бейджи в Словарях подключены');
  chk(hasP, 'бейджи в Людях подключены');

  chk(typeof paintKnowledge === 'function', 'функция paintKnowledge');
  chk(typeof paintDictionaries === 'function', 'функция paintDictionaries');
  chk(typeof paintPeople === 'function', 'функция paintPeople');

  showText(plugin, 'Kairos: самопроверка бейджей', checksToText(checks, V));
}

function init(plugin) {
  if (!plugin || !plugin.pg) return;

  try {
    plugin.addCommand({
      id: 'kairos-badges-selftest',
      name: 'Kairos: самопроверка бейджей',
      callback: function () { runSelftest(plugin); }
    });
  } catch (e) {}

  try { wrapKnowledge(plugin); } catch (e) {}
  try { wrapDictionaries(plugin); } catch (e) {}
  try { wrapPeople(plugin); } catch (e) {}
}

function dispose() {
}

module.exports = {
  init: init,
  dispose: dispose,
  runSelftest: runSelftest,
  paintKnowledge: paintKnowledge,
  paintDictionaries: paintDictionaries,
  paintPeople: paintPeople,
  leafMatch: leafMatch,
  chipRow: chipRow,
  insertAfter: insertAfter,
  hasBadgeRow: hasBadgeRow,
  applyOne: applyOne,
  attrLabel: attrLabel,
  parseTags: parseTags,
  collapse: collapse,
  normCode: normCode,
  snippet: snippet,
  checksToText: checksToText,
  cmpVersion: cmpVersion,
  MARK: KAI_MARK
};