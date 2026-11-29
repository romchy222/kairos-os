// ================= Kairos OS · refine.js =================
// KAI-PATCH-124R · 0.12.4
// Аддитивный слой: соцсети и типы связей, атрибуты тем, связи заметок и ресурсов,
// теги, коды языков и части речи, календарь журнала.

var VERSION = '0.12.4.5';
var CANONICAL_YEAR = 2000;
var pluginRef = null;

var TABLE_SOCIAL = 'people.social';
var TABLE_KINDS = 'people.kinds';
var TABLE_KINDLINKS = 'people.kindlinks';
var TABLE_LINKS = 'knowledge.note_resources';
var TABLE_TATTR = 'knowledge.topic_attrs';
var TABLE_CODES = 'dict.codes';
var TABLE_LANGCODE = 'dict.langcodes';
var TABLE_WORDEXTRA = 'dict.word_extra';

var ATTRS = [
  ['health', 'Здоровье'],
  ['intellect', 'Интеллект'],
  ['spirit', 'Духовность'],
  ['social', 'Социум'],
  ['career', 'Карьера'],
  ['finance', 'Финансы']
];

var POS_LIST = [
  ['noun', 'существительное'],
  ['verb', 'глагол'],
  ['adj', 'прилагательное'],
  ['adv', 'наречие'],
  ['pron', 'местоимение'],
  ['num', 'числительное'],
  ['prep', 'предлог'],
  ['conj', 'союз'],
  ['part', 'частица'],
  ['interj', 'междометие'],
  ['phrase', 'фраза']
];

var DEFAULT_KINDS = [
  ['family', 'Семья'],
  ['friend', 'Друг'],
  ['work', 'Работа'],
  ['mentor', 'Наставник'],
  ['other', 'Другое']
];

var DEFAULT_CODES = [
  ['ru', 'Русский'], ['en', 'Английский'], ['de', 'Немецкий'], ['fr', 'Французский'],
  ['es', 'Испанский'], ['it', 'Итальянский'], ['pt', 'Португальский'], ['zh', 'Китайский'],
  ['ja', 'Японский'], ['ko', 'Корейский'], ['ar', 'Арабский'], ['tr', 'Турецкий'],
  ['pl', 'Польский'], ['uk', 'Украинский'], ['kk', 'Казахский'], ['cs', 'Чешский'],
  ['nl', 'Нидерландский'], ['sv', 'Шведский'], ['hi', 'Хинди'], ['he', 'Иврит']
];

// ---------------- базовые утилиты ----------------
function modOf(plugin, name) {
  var p = plugin || pluginRef;
  if (!p || !p.pg || !p.pg.modules) { return null; }
  var m = null;
  try { m = p.pg.modules.get(name); } catch (e) { m = null; }
  return m || null;
}
function U(plugin) { return modOf(plugin, 'ui'); }
function S(plugin) { return modOf(plugin, 'storage'); }

function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function todayStr() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function parseYmd(s) {
  var t = String(s === null || typeof s === 'undefined' ? '' : s).slice(0, 10);
  var p = t.split('-');
  if (p.length !== 3) { return null; }
  var y = parseInt(p[0], 10);
  var m = parseInt(p[1], 10);
  var d = parseInt(p[2], 10);
  if (!y || !m || !d) { return null; }
  return new Date(y, m - 1, d);
}
function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function addDaysStr(s, n) {
  var d = parseYmd(s);
  if (!d) { return s; }
  d.setDate(d.getDate() + n);
  return ymd(d);
}
function fmtDate(s) {
  var d = parseYmd(s);
  if (!d) { return '—'; }
  return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear();
}
function weekStart(s) {
  var d = parseYmd(s);
  if (!d) { return s; }
  var w = d.getDay();
  var diff = (w === 0) ? -6 : (1 - w);
  d.setDate(d.getDate() + diff);
  return ymd(d);
}
function weekDates(s) {
  var start = weekStart(s);
  var out = [];
  for (var i = 0; i < 7; i++) { out.push(addDaysStr(start, i)); }
  return out;
}
function dayName(i) {
  var names = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  return names[i] || '';
}
function clearNode(el) {
  if (!el) { return; }
  while (el.firstChild) { el.removeChild(el.firstChild); }
}
function recId(r) {
  if (!r) { return null; }
  if (r.id) { return r.id; }
  if (r._id) { return r._id; }
  if (r.key) { return r.key; }
  if (r.uid) { return r.uid; }
  return null;
}
function notice(msg) {
  try { new obsidian.Notice('Kairos · ' + msg); } catch (e) { console.log('[refine] ' + msg); }
}
function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e0) { }
  try {
    var ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return true;
  } catch (e1) { return false; }
}
function refreshViews(plugin) {
  var views = modOf(plugin, 'views');
  if (views && typeof views.refreshViews === 'function') {
    try { views.refreshViews(); } catch (e) { }
  }
}

// ---------------- хранилище ----------------
function tableSpecs() {
  return [
    {
      name: TABLE_SOCIAL, folder: '85 Люди/Соцсети', version: 1, history: {},
      columns: [
        { name: 'contact', type: 'str', label: 'Контакт', required: true, maxLen: 64 },
        { name: 'text', type: 'str', label: 'Записи', maxLen: 2000 },
        { name: 'updated', type: 'date', label: 'Обновлено' }
      ]
    },
    {
      name: TABLE_KINDS, folder: '85 Люди/Типы связей', version: 1, history: {},
      columns: [
        { name: 'code', type: 'str', label: 'Код', required: true, maxLen: 32 },
        { name: 'label', type: 'str', label: 'Название', required: true, maxLen: 40 },
        { name: 'archived', type: 'int', label: 'Архив', min: 0, max: 1 },
        { name: 'created', type: 'date', label: 'Создано' },
        { name: 'updated', type: 'date', label: 'Обновлено' }
      ]
    },
    {
      name: TABLE_KINDLINKS, folder: '85 Люди/Типы связей', version: 1, history: {},
      columns: [
        { name: 'contact', type: 'str', label: 'Контакт', required: true, maxLen: 64 },
        { name: 'kind', type: 'str', label: 'Тип', required: true, maxLen: 32 },
        { name: 'updated', type: 'date', label: 'Обновлено' }
      ]
    },
    {
      name: TABLE_LINKS, folder: '70 Знания/Связи', version: 1, history: {},
      columns: [
        { name: 'note', type: 'str', label: 'Заметка', required: true, maxLen: 64 },
        { name: 'note_title', type: 'str', label: 'Заголовок', maxLen: 200 },
        { name: 'resource', type: 'str', label: 'Ресурс', required: true, maxLen: 64 },
        { name: 'resource_title', type: 'str', label: 'Название ресурса', maxLen: 200 },
        { name: 'created', type: 'date', label: 'Создано' }
      ]
    },
    {
      name: TABLE_TATTR, folder: '70 Знания/Связи', version: 1, history: {},
      columns: [
        { name: 'topic', type: 'str', label: 'Тема', required: true, maxLen: 64 },
        { name: 'attr', type: 'str', label: 'Атрибут', maxLen: 24 },
        { name: 'updated', type: 'date', label: 'Обновлено' }
      ]
    },
    {
      name: TABLE_CODES, folder: '80 Словари/Коды', version: 1, history: {},
      columns: [
        { name: 'code', type: 'str', label: 'Код', required: true, maxLen: 12 },
        { name: 'label', type: 'str', label: 'Название', required: true, maxLen: 60 },
        { name: 'archived', type: 'int', label: 'Архив', min: 0, max: 1 },
        { name: 'created', type: 'date', label: 'Создано' },
        { name: 'updated', type: 'date', label: 'Обновлено' }
      ]
    },
    {
      name: TABLE_LANGCODE, folder: '80 Словари/Коды', version: 1, history: {},
      columns: [
        { name: 'lang', type: 'str', label: 'Язык', required: true, maxLen: 64 },
        { name: 'code', type: 'str', label: 'Код', required: true, maxLen: 12 },
        { name: 'updated', type: 'date', label: 'Обновлено' }
      ]
    },
    {
      name: TABLE_WORDEXTRA, folder: '80 Словари/Коды', version: 1, history: {},
      columns: [
        { name: 'word', type: 'str', label: 'Слово', required: true, maxLen: 64 },
        { name: 'transcription', type: 'str', label: 'Транскрипция', maxLen: 120 },
        { name: 'pos', type: 'str', label: 'Часть речи', maxLen: 24 },
        { name: 'updated', type: 'date', label: 'Обновлено' }
      ]
    }
  ];
}

function defineTables(plugin) {
  var s = S(plugin);
  if (!s || typeof s.defineTable !== 'function') { return 0; }
  var list = tableSpecs();
  var n = 0;
  for (var i = 0; i < list.length; i++) {
    try { s.defineTable(list[i]); n++; }
    catch (e) { console.error('[refine] defineTable ' + list[i].name, e); }
  }
  return n;
}

async function rowsOfYear(plugin, name, year) {
  var s = S(plugin);
  if (!s || typeof s.openTable !== 'function') { return []; }
  try {
    var t = await s.openTable(name, year);
    if (!t || typeof t.all !== 'function') { return []; }
    var a = t.all();
    return a ? a.slice() : [];
  } catch (e) { return []; }
}
async function rowsOf(plugin, name) {
  return await rowsOfYear(plugin, name, CANONICAL_YEAR);
}
async function tableOf(plugin, name) {
  var s = S(plugin);
  if (!s || typeof s.openTable !== 'function') { return null; }
  try { return await s.openTable(name, CANONICAL_YEAR); } catch (e) { return null; }
}
async function addRow(plugin, name, obj) {
  var t = await tableOf(plugin, name);
  if (!t || typeof t.add !== 'function') { return null; }
  try { return t.add(obj); } catch (e) { console.error('[refine] add ' + name, e); return null; }
}
async function updateRow(plugin, name, id, patch) {
  var t = await tableOf(plugin, name);
  if (!t || typeof t.update !== 'function' || id === null) { return false; }
  try { t.update(id, patch); return true; } catch (e) { return false; }
}
async function removeRow(plugin, name, id) {
  var t = await tableOf(plugin, name);
  if (!t || typeof t.remove !== 'function' || id === null) { return false; }
  try { t.remove(id); return true; } catch (e) { return false; }
}

async function seedTable(plugin, name, rows) {
  var t = await tableOf(plugin, name);
  if (!t || typeof t.add !== 'function') { return 0; }
  var have = [];
  try { have = t.all() || []; } catch (e) { have = []; }
  if (have.length) { return 0; }
  var n = 0;
  for (var i = 0; i < rows.length; i++) {
    try { t.add(rows[i]); n++; } catch (e) { }
  }
  return n;
}
async function ensureSeed(plugin) {
  var kinds = [];
  for (var i = 0; i < DEFAULT_KINDS.length; i++) {
    kinds.push({ code: DEFAULT_KINDS[i][0], label: DEFAULT_KINDS[i][1], archived: 0, created: todayStr(), updated: todayStr() });
  }
  await seedTable(plugin, TABLE_KINDS, kinds);
  var codes = [];
  for (var j = 0; j < DEFAULT_CODES.length; j++) {
    codes.push({ code: DEFAULT_CODES[j][0], label: DEFAULT_CODES[j][1], archived: 0, created: todayStr(), updated: todayStr() });
  }
  await seedTable(plugin, TABLE_CODES, codes);
}

// ---------------- чистые функции: соцсети ----------------
function parseSocialLines(text) {
  var out = [];
  var lines = String(text === null || typeof text === 'undefined' ? '' : text).split('\n');
  for (var i = 0; i < lines.length; i++) {
    var s = lines[i].trim();
    if (!s) { continue; }
    var idx = s.indexOf(':');
    if (idx < 0) { out.push({ label: '', value: s }); continue; }
    var label = s.slice(0, idx).trim();
    var value = s.slice(idx + 1).trim();
    if (!value) { continue; }
    out.push({ label: label, value: value });
  }
  return out;
}
function formatSocialRows(rows) {
  var out = [];
  var list = rows || [];
  for (var i = 0; i < list.length; i++) {
    var r = list[i] || {};
    var label = String(r.label || '').trim();
    var value = String(r.value || '').trim();
    if (!value) { continue; }
    out.push(label ? (label + ': ' + value) : value);
  }
  return out.join('\n');
}
function socialMap(rows) {
  var map = {};
  var list = rows || [];
  for (var i = 0; i < list.length; i++) {
    var r = list[i] || {};
    var key = String(r.contact === null || typeof r.contact === 'undefined' ? '' : r.contact).toLowerCase();
    if (!key) { continue; }
    map[key] = String(r.text === null || typeof r.text === 'undefined' ? '' : r.text);
  }
  return map;
}
function countContactsWithSocial(rows) {
  var seen = {};
  var n = 0;
  var list = rows || [];
  for (var i = 0; i < list.length; i++) {
    var k = String(list[i].contact || '').toLowerCase();
    if (!k || seen[k]) { continue; }
    if (parseSocialLines(list[i].text).length) { seen[k] = true; n++; }
  }
  return n;
}
function totalSocialEntries(rows) {
  var n = 0;
  var list = rows || [];
  for (var i = 0; i < list.length; i++) { n += parseSocialLines(list[i].text).length; }
  return n;
}
async function upsertSocial(plugin, contact, text) {
  var rows = await rowsOf(plugin, TABLE_SOCIAL);
  var found = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].contact) === String(contact)) { found = rows[i]; break; }
  }
  if (!String(text || '').trim()) {
    if (found) { return await removeRow(plugin, TABLE_SOCIAL, recId(found)); }
    return true;
  }
  if (found) { return await updateRow(plugin, TABLE_SOCIAL, recId(found), { text: text, updated: todayStr() }); }
  var r = await addRow(plugin, TABLE_SOCIAL, { contact: contact, text: text, updated: todayStr() });
  return !!r;
}

// ---------------- чистые функции: типы связей ----------------
function isCustomKindCode(code) {
  var s = String(code || '');
  if (s.length < 2 || s.charAt(0) !== 'u') { return false; }
  var rest = s.slice(1);
  for (var i = 0; i < rest.length; i++) {
    var c = rest.charAt(i);
    if (c < '0' || c > '9') { return false; }
  }
  return true;
}
function nextKindCode(list) {
  var used = {};
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) { used[String(arr[i].code || '')] = true; }
  var n = 1;
  while (used['u' + n]) { n++; }
  return 'u' + n;
}
function activeKinds(list) {
  var out = [];
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) {
    if (Number(arr[i].archived || 0) !== 1) { out.push(arr[i]); }
  }
  return out;
}
function countCustomKinds(list) {
  var n = 0;
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) { if (isCustomKindCode(arr[i].code)) { n++; } }
  return n;
}
function kindUsage(contacts, links, code) {
  var c = String(code || '');
  var n = 0;
  var a = contacts || [];
  var b = links || [];
  for (var i = 0; i < a.length; i++) { if (String(a[i].kind || '') === c) { n++; } }
  for (var j = 0; j < b.length; j++) { if (String(b[j].kind || '') === c) { n++; } }
  return n;
}
function canDeleteKind(contacts, links, code) { return kindUsage(contacts, links, code) === 0; }
function kindLabel(list, code) {
  var c = String(code || '');
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) {
    if (String(arr[i].code || '') === c) { return String(arr[i].label || c); }
  }
  return c || '—';
}

// ---------------- чистые функции: темы и связи ----------------
function attrLabel(code) {
  var c = String(code || '');
  for (var i = 0; i < ATTRS.length; i++) { if (ATTRS[i][0] === c) { return ATTRS[i][1]; } }
  return 'Без атрибута';
}
function topicAttrMap(rows) {
  var map = {};
  var arr = rows || [];
  for (var i = 0; i < arr.length; i++) { map[String(arr[i].topic || '')] = String(arr[i].attr || ''); }
  return map;
}
function countWithAttr(rows) {
  var n = 0;
  var arr = rows || [];
  for (var i = 0; i < arr.length; i++) { if (String(arr[i].attr || '')) { n++; } }
  return n;
}
async function setTopicAttr(plugin, topic, attr) {
  var rows = await rowsOf(plugin, TABLE_TATTR);
  var found = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].topic) === String(topic)) { found = rows[i]; break; }
  }
  var val = String(attr || '');
  if (!val) {
    if (found) { return await removeRow(plugin, TABLE_TATTR, recId(found)); }
    return true;
  }
  if (found) { return await updateRow(plugin, TABLE_TATTR, recId(found), { attr: val, updated: todayStr() }); }
  var r = await addRow(plugin, TABLE_TATTR, { topic: topic, attr: val, updated: todayStr() });
  return !!r;
}
function pairKey(a, b) {
  return String(a === null || typeof a === 'undefined' ? '' : a) + '|' + String(b === null || typeof b === 'undefined' ? '' : b);
}
function linkExists(list, noteId, resId) {
  var k = pairKey(noteId, resId);
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) {
    if (pairKey(arr[i].note, arr[i].resource) === k) { return true; }
  }
  return false;
}
function countLinksForNote(list, noteId) {
  var n = 0;
  var id = String(noteId === null || typeof noteId === 'undefined' ? '' : noteId);
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) {
    if (String(arr[i].note || '') === id) { n++; }
  }
  return n;
}
function countLinksForResource(list, resId) {
  var n = 0;
  var id = String(resId === null || typeof resId === 'undefined' ? '' : resId);
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) {
    if (String(arr[i].resource || '') === id) { n++; }
  }
  return n;
}

// ---------------- чистые функции: теги и цитаты ----------------
function parseTags(text) {
  var out = [];
  var parts = String(text === null || typeof text === 'undefined' ? '' : text).split(',');
  for (var i = 0; i < parts.length; i++) {
    var t = parts[i].trim();
    if (t) { out.push(t); }
  }
  return out;
}
function tagStats(notes) {
  var map = {};
  var arr = notes || [];
  for (var i = 0; i < arr.length; i++) {
    var tags = parseTags(arr[i].tags);
    for (var j = 0; j < tags.length; j++) {
      var k = tags[j].toLowerCase();
      if (!map[k]) { map[k] = { tag: tags[j], count: 0 }; }
      map[k].count++;
    }
  }
  var out = [];
  for (var key in map) {
    if (Object.prototype.hasOwnProperty.call(map, key)) { out.push(map[key]); }
  }
  out.sort(function (a, b) { return b.count - a.count; });
  return out;
}
function removeTag(text, tag) {
  var t = String(tag || '').toLowerCase();
  var list = parseTags(text);
  var out = [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].toLowerCase() !== t) { out.push(list[i]); }
  }
  return out.join(', ');
}
function notesWithTags(notes) {
  var n = 0;
  var arr = notes || [];
  for (var i = 0; i < arr.length; i++) { if (parseTags(arr[i].tags).length) { n++; } }
  return n;
}
function topicText(map, topic) {
  var k = String(topic || '');
  if (!k) { return 'Без темы'; }
  var v = (map || {})[k];
  return v ? String(v) : k;
}
function quotesWithoutTopic(quotes) {
  var n = 0;
  var arr = quotes || [];
  for (var i = 0; i < arr.length; i++) { if (!String(arr[i].topic || '')) { n++; } }
  return n;
}
function snippet(text, len) {
  var s = String(text === null || typeof text === 'undefined' ? '' : text);
  var L = len || 40;
  if (s.length <= L) { return s; }
  return s.slice(0, L) + '…';
}

// ---------------- чистые функции: языки ----------------
function normalizeCode(s) { return String(s === null || typeof s === 'undefined' ? '' : s).trim().toLowerCase(); }
function isRuCode(code) { return normalizeCode(code) === 'ru'; }
function fieldsForLang(code) {
  if (isRuCode(code)) { return ['foreign', 'native', 'pos', 'example', 'note']; }
  return ['foreign', 'native', 'transcription', 'pos', 'example', 'note'];
}
function fieldLabelForLang(code, field) {
  if (field === 'native') { return isRuCode(code) ? 'Толкование' : 'Перевод'; }
  if (field === 'foreign') { return isRuCode(code) ? 'Слово' : 'Иностранное'; }
  if (field === 'transcription') { return 'Транскрипция'; }
  if (field === 'pos') { return 'Часть речи'; }
  if (field === 'example') { return 'Пример'; }
  if (field === 'note') { return 'Заметка'; }
  return String(field || '');
}
function codeLabelOf(codes, code) {
  var c = normalizeCode(code);
  var arr = codes || [];
  for (var i = 0; i < arr.length; i++) {
    if (normalizeCode(arr[i].code) === c) { return String(arr[i].label || c); }
  }
  return c || '—';
}
function codeUsedInLang(langcodes, code) {
  var c = normalizeCode(code);
  var arr = langcodes || [];
  for (var i = 0; i < arr.length; i++) {
    if (normalizeCode(arr[i].code) === c) { return true; }
  }
  return false;
}
function canDeleteCode(langcodes, code) { return !codeUsedInLang(langcodes, code); }
function posLabel(code) {
  var c = String(code || '');
  for (var i = 0; i < POS_LIST.length; i++) { if (POS_LIST[i][0] === c) { return POS_LIST[i][1]; } }
  return '—';
}
function langCodeMap(rows) {
  var map = {};
  var arr = rows || [];
  for (var i = 0; i < arr.length; i++) {
    var k = String(arr[i].lang || '').toLowerCase();
    if (!k) { continue; }
    map[k] = normalizeCode(arr[i].code);
  }
  return map;
}
function wordExtraMap(rows) {
  var map = {};
  var arr = rows || [];
  for (var i = 0; i < arr.length; i++) { map[String(arr[i].word || '')] = arr[i]; }
  return map;
}
function extraPercent(rows, total) {
  var t = Number(total || 0);
  if (!t) { return 0; }
  var n = 0;
  var arr = rows || [];
  for (var i = 0; i < arr.length; i++) {
    if (String(arr[i].transcription || '') || String(arr[i].pos || '')) { n++; }
  }
  return Math.round(n / t * 100);
}

// ---------------- чистые функции: журналы ----------------
function dayEntries(entries) {
  var out = [];
  var arr = entries || [];
  for (var i = 0; i < arr.length; i++) {
    if (String(arr[i].kind || '') === 'day') { out.push(arr[i]); }
  }
  return out;
}
function entryForDate(entries, date) {
  var d = String(date || '');
  var arr = entries || [];
  for (var i = 0; i < arr.length; i++) {
    if (String(arr[i].kind || '') === 'day' && String(arr[i].ref || '') === d) { return arr[i]; }
  }
  return null;
}
function weekCounts(entries, startDate) {
  var dates = weekDates(startDate);
  var out = [];
  for (var i = 0; i < dates.length; i++) { out.push(entryForDate(entries, dates[i]) ? 1 : 0); }
  return out;
}
function countEntriesInWeek(entries, startDate) {
  var dates = weekDates(startDate);
  var n = 0;
  for (var i = 0; i < dates.length; i++) { if (entryForDate(entries, dates[i])) { n++; } }
  return n;
}
function stageList(entries) {
  var out = [];
  var arr = entries || [];
  for (var i = 0; i < arr.length; i++) {
    if (String(arr[i].kind || '') === 'stage') { out.push(arr[i]); }
  }
  return out;
}
function entriesInRef(entries, ref) {
  var r = String(ref || '');
  var out = [];
  var arr = entries || [];
  for (var i = 0; i < arr.length; i++) {
    if (String(arr[i].ref || '') === r && String(arr[i].kind || '') !== 'stage') { out.push(arr[i]); }
  }
  return out;
}
function yearWeeks(year) {
  var out = [];
  var d = new Date(year, 0, 1);
  var start = weekStart(ymd(d));
  for (var i = 0; i < 52; i++) { out.push(addDaysStr(start, i * 7)); }
  return out;
}
async function journalRows(plugin) {
  var s = S(plugin);
  var years = [];
  if (s && typeof s.listYears === 'function') {
    try {
      var raw = await s.listYears('journals.entries');
      if (raw && raw.length) {
        var best = null;
        for (var i = 0; i < raw.length; i++) {
          var y = parseInt(String(raw[i]), 10);
          if (!isNaN(y) && (best === null || y > best)) { best = y; }
        }
        if (best !== null) { years.push(best); }
      }
    } catch (e0) { }
  }
  for (var j = 0; j < years.length; j++) {
    var rows = await rowsOfYear(plugin, 'journals.entries', years[j]);
    if (rows.length) { return rows; }
  }
  return await rowsOfYear(plugin, 'journals.entries', CANONICAL_YEAR);
}

// ---------------- UI-примитивы ----------------
function cardBox(plugin, title, sub) {
  var ui = U(plugin);
  var box = ui.h('div', { class: 'kai-card kai-ref-card' });
  var head = ui.h('div', { class: 'kai-ref-head' });
  head.appendChild(ui.h('div', { class: 'kai-ref-title', text: title }));
  if (sub) { head.appendChild(ui.h('div', { class: 'kai-ref-sub', text: sub })); }
  box.appendChild(head);
  return box;
}
function refTile(plugin, label, value) {
  var ui = U(plugin);
  var t = ui.h('div', { class: 'kai-ref-tile' });
  t.appendChild(ui.h('div', { class: 'kai-ref-tile-v', text: value }));
  t.appendChild(ui.h('div', { class: 'kai-ref-tile-l', text: label }));
  return t;
}
function btn(plugin, text, onClick, extra) {
  var ui = U(plugin);
  var cls = 'kai-btn' + (extra ? ' ' + extra : '');
  return ui.h('button', { class: cls, text: text, onClick: onClick });
}
function chipEl(plugin, text) {
  return U(plugin).h('span', { class: 'kai-chip', text: text });
}
function muted(plugin, text) {
  return U(plugin).h('div', { class: 'kai-ref-muted', text: text });
}

// ---------------- модалки: соцсети ----------------
function openSocialEditor(plugin, contact) {
  var ui = U(plugin);
  if (!ui) { return; }
  var state = { rows: [] };
  ui.openModal({
    title: 'Соцсети · ' + contact,
    width: 640,
    content: function (body, close) {
      var box = ui.h('div', { class: 'kai-ref-rows' });
      body.appendChild(box);
      body.appendChild(muted(plugin, 'Метка и значение. Пустые строки не сохраняются.'));
      function redraw() {
        clearNode(box);
        for (var i = 0; i < state.rows.length; i++) {
          (function (idx) {
            var line = ui.h('div', { class: 'kai-ref-rowline' });
            var l = ui.h('input', { class: 'kai-ref-input', type: 'text' });
            l.value = state.rows[idx].label || '';
            l.placeholder = 'Метка (Telegram)';
            l.addEventListener('input', function () { state.rows[idx].label = l.value; });
            var v = ui.h('input', { class: 'kai-ref-input', type: 'text' });
            v.value = state.rows[idx].value || '';
            v.placeholder = 'Значение (@ник)';
            v.addEventListener('input', function () { state.rows[idx].value = v.value; });
            var del = btn(plugin, '×', function () {
              state.rows.splice(idx, 1);
              redraw();
            }, 'kai-btn-ghost');
            line.appendChild(l);
            line.appendChild(v);
            line.appendChild(del);
            box.appendChild(line);
          })(i);
        }
        box.appendChild(btn(plugin, '+ Добавить строку', function () {
          state.rows.push({ label: '', value: '' });
          redraw();
        }));
      }
      redraw();
      rowsOf(plugin, TABLE_SOCIAL).then(function (rows) {
        var found = null;
        for (var i = 0; i < rows.length; i++) {
          if (String(rows[i].contact) === String(contact)) { found = rows[i]; break; }
        }
        state.rows = found ? parseSocialLines(found.text) : [];
        if (!state.rows.length) { state.rows.push({ label: '', value: '' }); }
        redraw();
      }).catch(function () { });
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Сохранить', function () {
        var text = formatSocialRows(state.rows);
        upsertSocial(plugin, contact, text).then(function () {
          notice('соцсети сохранены');
          close();
          refreshViews(plugin);
        });
      }));
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}

function openAllSocials(plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  ui.openModal({
    title: 'Все контакты · соцсети',
    width: 720,
    content: function (body, close) {
      var search = ui.h('input', { class: 'kai-ref-input', type: 'text' });
      search.placeholder = 'Поиск по имени';
      body.appendChild(search);
      var list = ui.h('div', { class: 'kai-ref-list' });
      body.appendChild(list);
      var all = [];
      var socials = {};
      function draw() {
        clearNode(list);
        var q = String(search.value || '').toLowerCase();
        var n = 0;
        for (var i = 0; i < all.length && n < 40; i++) {
          var name = String(all[i].name || '');
          if (Number(all[i].archived || 0) === 1) { continue; }
          if (q && name.toLowerCase().indexOf(q) < 0) { continue; }
          var row = ui.h('div', { class: 'kai-ref-row' });
          row.appendChild(ui.h('div', { class: 'kai-ref-name', text: name }));
          var items = parseSocialLines(socials[name.toLowerCase()] || '');
          var chips = ui.h('div', { class: 'kai-ref-chips' });
          if (!items.length) { chips.appendChild(muted(plugin, 'нет записей')); }
          for (var j = 0; j < items.length && j < 3; j++) {
            chips.appendChild(chipEl(plugin, (items[j].label ? items[j].label + ': ' : '') + items[j].value));
          }
          row.appendChild(chips);
          (function (nm) {
            row.appendChild(btn(plugin, 'Изменить', function () { openSocialEditor(plugin, nm); }));
          })(name);
          list.appendChild(row);
          n++;
        }
        if (!n) { list.appendChild(muted(plugin, 'Ничего не найдено.')); }
      }
      search.addEventListener('input', draw);
      Promise.all([rowsOf(plugin, 'people.contacts'), rowsOf(plugin, TABLE_SOCIAL)]).then(function (res) {
        all = res[0] || [];
        socials = socialMap(res[1] || []);
        draw();
      }).catch(function () { });
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}

function openKinds(plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  ui.openModal({
    title: 'Типы связей',
    width: 700,
    content: function (body, close) {
      var addLine = ui.h('div', { class: 'kai-ref-rowline' });
      var nameInput = ui.h('input', { class: 'kai-ref-input', type: 'text' });
      nameInput.placeholder = 'Новый тип связи';
      addLine.appendChild(nameInput);
      addLine.appendChild(btn(plugin, 'Добавить', function () {
        var label = String(nameInput.value || '').trim();
        if (!label) { notice('введите название типа'); return; }
        rowsOf(plugin, TABLE_KINDS).then(function (kinds) {
          var code = nextKindCode(kinds);
          return addRow(plugin, TABLE_KINDS, { code: code, label: label, archived: 0, created: todayStr(), updated: todayStr() });
        }).then(function () {
          nameInput.value = '';
          notice('тип добавлен');
          draw();
          refreshViews(plugin);
        });
      }));
      body.appendChild(addLine);
      var box = ui.h('div', { class: 'kai-ref-list' });
      body.appendChild(box);
      function draw() {
        Promise.all([rowsOf(plugin, TABLE_KINDS), rowsOf(plugin, 'people.contacts'), rowsOf(plugin, TABLE_KINDLINKS)]).then(function (res) {
          var kinds = res[0] || [];
          var contacts = res[1] || [];
          var links = res[2] || [];
          clearNode(box);
          for (var i = 0; i < kinds.length; i++) {
            (function (k) {
              var row = ui.h('div', { class: 'kai-ref-row' });
              row.appendChild(ui.h('div', { class: 'kai-ref-name', text: String(k.label || k.code) }));
              var chips = ui.h('div', { class: 'kai-ref-chips' });
              chips.appendChild(chipEl(plugin, String(k.code || '')));
              chips.appendChild(chipEl(plugin, 'используется: ' + kindUsage(contacts, links, k.code)));
              if (Number(k.archived || 0) === 1) { chips.appendChild(chipEl(plugin, 'в архиве')); }
              row.appendChild(chips);
              row.appendChild(btn(plugin, Number(k.archived || 0) === 1 ? 'Вернуть' : 'В архив', function () {
                updateRow(plugin, TABLE_KINDS, recId(k), {
                  archived: Number(k.archived || 0) === 1 ? 0 : 1,
                  updated: todayStr()
                }).then(function () { draw(); refreshViews(plugin); });
              }, 'kai-btn-ghost'));
              row.appendChild(btn(plugin, 'Удалить', function () {
                if (!canDeleteKind(contacts, links, k.code)) { notice('тип используется — удаление запрещено'); return; }
                removeRow(plugin, TABLE_KINDS, recId(k)).then(function () {
                  notice('тип удалён');
                  draw();
                  refreshViews(plugin);
                });
              }, 'kai-btn-ghost'));
              box.appendChild(row);
            })(kinds[i]);
          }
          if (!kinds.length) { box.appendChild(muted(plugin, 'Список пуст.')); }
        }).catch(function () { });
      }
      draw();
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}

function openKindAssign(plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  ui.openModal({
    title: 'Свой тип для контакта',
    width: 700,
    content: function (body, close) {
      var box = ui.h('div', { class: 'kai-ref-list' });
      body.appendChild(box);
      function draw() {
        Promise.all([rowsOf(plugin, 'people.contacts'), rowsOf(plugin, TABLE_KINDS), rowsOf(plugin, TABLE_KINDLINKS)]).then(function (res) {
          var contacts = res[0] || [];
          var kinds = activeKinds(res[1] || []);
          var links = res[2] || [];
          var map = {};
          for (var i = 0; i < links.length; i++) { map[String(links[i].contact || '').toLowerCase()] = links[i]; }
          clearNode(box);
          for (var c = 0; c < contacts.length; c++) {
            (function (ct) {
              var name = String(ct.name || '');
              if (Number(ct.archived || 0) === 1) { return; }
              var row = ui.h('div', { class: 'kai-ref-row' });
              row.appendChild(ui.h('div', { class: 'kai-ref-name', text: name }));
              var sel = ui.h('select', { class: 'kai-ref-select' });
              var o0 = document.createElement('option');
              o0.value = '';
              o0.textContent = 'Без своего типа';
              sel.appendChild(o0);
              for (var k = 0; k < kinds.length; k++) {
                var o = document.createElement('option');
                o.value = String(kinds[k].code || '');
                o.textContent = String(kinds[k].label || kinds[k].code);
                sel.appendChild(o);
              }
              var link = map[name.toLowerCase()];
              sel.value = link ? String(link.kind || '') : '';
              row.appendChild(sel);
              row.appendChild(btn(plugin, 'Сохранить', function () {
                assignKind(plugin, name, sel.value, link).then(function () {
                  notice('тип сохранён');
                  draw();
                  refreshViews(plugin);
                });
              }, 'kai-btn-ghost'));
              box.appendChild(row);
            })(contacts[c]);
          }
        }).catch(function () { });
      }
      draw();
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}
async function assignKind(plugin, contact, code, existing) {
  var val = String(code || '');
  if (!val) {
    if (existing) { return await removeRow(plugin, TABLE_KINDLINKS, recId(existing)); }
    return true;
  }
  if (existing) { return await updateRow(plugin, TABLE_KINDLINKS, recId(existing), { kind: val, updated: todayStr() }); }
  var r = await addRow(plugin, TABLE_KINDLINKS, { contact: contact, kind: val, updated: todayStr() });
  return !!r;
}

// ---------------- модалки: знания ----------------
function openTopicAttrs(plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  ui.openModal({
    title: 'Атрибуты тем',
    width: 700,
    content: function (body, close) {
      var box = ui.h('div', { class: 'kai-ref-list' });
      body.appendChild(box);
      body.appendChild(muted(plugin, 'Одна тема — один атрибут. Шесть атрибутов профиля.'));
      function draw() {
        Promise.all([rowsOf(plugin, 'knowledge.topics'), rowsOf(plugin, TABLE_TATTR)]).then(function (res) {
          var topics = res[0] || [];
          var map = topicAttrMap(res[1] || []);
          clearNode(box);
          for (var i = 0; i < topics.length; i++) {
            (function (t) {
              var name = String(t.name || '');
              var row = ui.h('div', { class: 'kai-ref-row' });
              row.appendChild(ui.h('div', { class: 'kai-ref-name', text: name }));
              var sel = ui.h('select', { class: 'kai-ref-select' });
              var o0 = document.createElement('option');
              o0.value = '';
              o0.textContent = 'Без атрибута';
              sel.appendChild(o0);
              for (var a = 0; a < ATTRS.length; a++) {
                var o = document.createElement('option');
                o.value = ATTRS[a][0];
                o.textContent = ATTRS[a][1];
                sel.appendChild(o);
              }
              sel.value = String(map[name] || '');
              row.appendChild(sel);
              row.appendChild(btn(plugin, 'Сохранить', function () {
                setTopicAttr(plugin, name, sel.value).then(function () {
                  notice('атрибут сохранён');
                  draw();
                  refreshViews(plugin);
                });
              }, 'kai-btn-ghost'));
              box.appendChild(row);
            })(topics[i]);
          }
          if (!topics.length) { box.appendChild(muted(plugin, 'Тем пока нет.')); }
        }).catch(function () { });
      }
      draw();
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}

function openLinks(plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  ui.openModal({
    title: 'Заметки и ресурсы',
    width: 760,
    content: function (body, close) {
      var noteSel = ui.h('select', { class: 'kai-ref-select' });
      var resSel = ui.h('select', { class: 'kai-ref-select' });
      var line = ui.h('div', { class: 'kai-ref-rowline' });
      line.appendChild(noteSel);
      line.appendChild(resSel);
      line.appendChild(btn(plugin, 'Связать', function () {
        var nid = String(noteSel.value || '');
        var rid = String(resSel.value || '');
        if (!nid || !rid) { notice('выберите заметку и ресурс'); return; }
        var nTitle = noteSel.options[noteSel.selectedIndex] ? noteSel.options[noteSel.selectedIndex].text : '';
        var rTitle = resSel.options[resSel.selectedIndex] ? resSel.options[resSel.selectedIndex].text : '';
        rowsOf(plugin, TABLE_LINKS).then(function (links) {
          if (linkExists(links, nid, rid)) { notice('связь уже есть'); return null; }
          return addRow(plugin, TABLE_LINKS, {
            note: nid, note_title: nTitle, resource: rid, resource_title: rTitle, created: todayStr()
          });
        }).then(function (r) {
          if (r) { notice('связь создана'); draw(); refreshViews(plugin); }
        });
      }));
      body.appendChild(line);
      body.appendChild(muted(plugin, 'Одна заметка — много ресурсов, один ресурс — много заметок.'));
      var list = ui.h('div', { class: 'kai-ref-list' });
      body.appendChild(list);
      function draw() {
        Promise.all([rowsOf(plugin, 'knowledge.notes'), rowsOf(plugin, 'knowledge.resources'), rowsOf(plugin, TABLE_LINKS)]).then(function (res) {
          var notes = res[0] || [];
          var resources = res[1] || [];
          var links = res[2] || [];
          clearNode(noteSel);
          clearNode(resSel);
          for (var i = 0; i < notes.length; i++) {
            var o = document.createElement('option');
            o.value = String(recId(notes[i]) || notes[i].title || '');
            o.textContent = String(notes[i].title || 'Заметка');
            noteSel.appendChild(o);
          }
          for (var j = 0; j < resources.length; j++) {
            var o2 = document.createElement('option');
            o2.value = String(recId(resources[j]) || resources[j].title || '');
            o2.textContent = String(resources[j].title || 'Ресурс');
            resSel.appendChild(o2);
          }
          clearNode(list);
          for (var k = 0; k < links.length && k < 40; k++) {
            (function (lk) {
              var row = ui.h('div', { class: 'kai-ref-row' });
              row.appendChild(ui.h('div', { class: 'kai-ref-name', text: String(lk.note_title || lk.note || '') }));
              var chips = ui.h('div', { class: 'kai-ref-chips' });
              chips.appendChild(chipEl(plugin, '→ ' + String(lk.resource_title || lk.resource || '')));
              row.appendChild(chips);
              row.appendChild(btn(plugin, 'Отвязать', function () {
                removeRow(plugin, TABLE_LINKS, recId(lk)).then(function () {
                  notice('связь удалена');
                  draw();
                  refreshViews(plugin);
                });
              }, 'kai-btn-ghost'));
              list.appendChild(row);
            })(links[k]);
          }
          if (!links.length) { list.appendChild(muted(plugin, 'Связей пока нет.')); }
        }).catch(function () { });
      }
      draw();
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}

function openTags(plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  ui.openModal({
    title: 'Теги заметок',
    width: 700,
    content: function (body, close) {
      body.appendChild(muted(plugin, 'Теги убраны из формы новой заметки. Старые значения сохранены и показаны здесь.'));
      var box = ui.h('div', { class: 'kai-ref-list' });
      body.appendChild(box);
      function draw() {
        rowsOf(plugin, 'knowledge.notes').then(function (notes) {
          clearNode(box);
          var withTags = [];
          for (var i = 0; i < notes.length; i++) {
            if (parseTags(notes[i].tags).length) { withTags.push(notes[i]); }
          }
          var stats = tagStats(notes);
          if (stats.length) {
            var rowS = ui.h('div', { class: 'kai-ref-row' });
            rowS.appendChild(ui.h('div', { class: 'kai-ref-name', text: 'Все теги' }));
            var chipsS = ui.h('div', { class: 'kai-ref-chips' });
            for (var s = 0; s < stats.length && s < 10; s++) {
              chipsS.appendChild(chipEl(plugin, stats[s].tag + ' · ' + stats[s].count));
            }
            rowS.appendChild(chipsS);
            box.appendChild(rowS);
          }
          for (var j = 0; j < withTags.length && j < 30; j++) {
            (function (n) {
              var row = ui.h('div', { class: 'kai-ref-row' });
              row.appendChild(ui.h('div', { class: 'kai-ref-name', text: String(n.title || '') }));
              var chips = ui.h('div', { class: 'kai-ref-chips' });
              var tags = parseTags(n.tags);
              for (var t = 0; t < tags.length; t++) { chips.appendChild(chipEl(plugin, tags[t])); }
              row.appendChild(chips);
              row.appendChild(btn(plugin, 'Очистить', function () {
                updateRow(plugin, 'knowledge.notes', recId(n), { tags: '' }).then(function () {
                  notice('теги очищены');
                  draw();
                  refreshViews(plugin);
                });
              }, 'kai-btn-ghost'));
              box.appendChild(row);
            })(withTags[j]);
          }
          if (!withTags.length) { box.appendChild(muted(plugin, 'Заметок с тегами нет.')); }
        }).catch(function () { });
      }
      draw();
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}

// ---------------- модалки: словари ----------------
function openCodes(plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  ui.openModal({
    title: 'Коды языков',
    width: 700,
    content: function (body, close) {
      var addLine = ui.h('div', { class: 'kai-ref-rowline' });
      var codeInput = ui.h('input', { class: 'kai-ref-input', type: 'text' });
      codeInput.placeholder = 'Код (en)';
      var labelInput = ui.h('input', { class: 'kai-ref-input', type: 'text' });
      labelInput.placeholder = 'Название (Английский)';
      addLine.appendChild(codeInput);
      addLine.appendChild(labelInput);
      addLine.appendChild(btn(plugin, 'Добавить', function () {
        var code = normalizeCode(codeInput.value);
        var label = String(labelInput.value || '').trim();
        if (!code) { notice('введите код'); return; }
        if (!label) { notice('введите название'); return; }
        rowsOf(plugin, TABLE_CODES).then(function (codes) {
          for (var i = 0; i < codes.length; i++) {
            if (normalizeCode(codes[i].code) === code) { notice('такой код уже есть'); return null; }
          }
          return addRow(plugin, TABLE_CODES, { code: code, label: label, archived: 0, created: todayStr(), updated: todayStr() });
        }).then(function (r) {
          if (r) {
            codeInput.value = '';
            labelInput.value = '';
            notice('код добавлен');
            draw();
            refreshViews(plugin);
          }
        });
      }));
      body.appendChild(addLine);
      var box = ui.h('div', { class: 'kai-ref-list' });
      body.appendChild(box);
      function draw() {
        Promise.all([rowsOf(plugin, TABLE_CODES), rowsOf(plugin, TABLE_LANGCODE)]).then(function (res) {
          var codes = res[0] || [];
          var langcodes = res[1] || [];
          clearNode(box);
          for (var i = 0; i < codes.length; i++) {
            (function (c) {
              var row = ui.h('div', { class: 'kai-ref-row' });
              row.appendChild(ui.h('div', { class: 'kai-ref-name', text: String(c.label || c.code) }));
              var chips = ui.h('div', { class: 'kai-ref-chips' });
              chips.appendChild(chipEl(plugin, String(c.code || '')));
              chips.appendChild(chipEl(plugin, 'языков: ' + (codeUsedInLang(langcodes, c.code) ? 1 : 0)));
              if (Number(c.archived || 0) === 1) { chips.appendChild(chipEl(plugin, 'в архиве')); }
              row.appendChild(chips);
              row.appendChild(btn(plugin, Number(c.archived || 0) === 1 ? 'Вернуть' : 'В архив', function () {
                updateRow(plugin, TABLE_CODES, recId(c), {
                  archived: Number(c.archived || 0) === 1 ? 0 : 1,
                  updated: todayStr()
                }).then(function () { draw(); refreshViews(plugin); });
              }, 'kai-btn-ghost'));
              row.appendChild(btn(plugin, 'Удалить', function () {
                if (!canDeleteCode(langcodes, c.code)) { notice('код используется языком — удаление запрещено'); return; }
                removeRow(plugin, TABLE_CODES, recId(c)).then(function () {
                  notice('код удалён');
                  draw();
                  refreshViews(plugin);
                });
              }, 'kai-btn-ghost'));
              box.appendChild(row);
            })(codes[i]);
          }
          if (!codes.length) { box.appendChild(muted(plugin, 'Список пуст.')); }
        }).catch(function () { });
      }
      draw();
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}

function openLangCodes(plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  ui.openModal({
    title: 'Код для языка',
    width: 700,
    content: function (body, close) {
      var box = ui.h('div', { class: 'kai-ref-list' });
      body.appendChild(box);
      body.appendChild(muted(plugin, 'Код ru включает русский набор полей: без транскрипции, перевод называется толкованием.'));
      function draw() {
        Promise.all([rowsOf(plugin, 'dict.languages'), rowsOf(plugin, TABLE_CODES), rowsOf(plugin, TABLE_LANGCODE)]).then(function (res) {
          var langs = res[0] || [];
          var codes = activeKinds(res[1] || []);
          var map = langCodeMap(res[2] || []);
          clearNode(box);
          for (var i = 0; i < langs.length; i++) {
            (function (l) {
              var name = String(l.name || l.title || l.label || '');
              if (!name) { return; }
              var row = ui.h('div', { class: 'kai-ref-row' });
              row.appendChild(ui.h('div', { class: 'kai-ref-name', text: name }));
              var sel = ui.h('select', { class: 'kai-ref-select' });
              var o0 = document.createElement('option');
              o0.value = '';
              o0.textContent = 'Без кода';
              sel.appendChild(o0);
              for (var c = 0; c < codes.length; c++) {
                var o = document.createElement('option');
                o.value = normalizeCode(codes[c].code);
                o.textContent = normalizeCode(codes[c].code) + ' · ' + String(codes[c].label || '');
                sel.appendChild(o);
              }
              sel.value = map[name.toLowerCase()] || '';
              row.appendChild(sel);
              row.appendChild(btn(plugin, 'Сохранить', function () {
                setLangCode(plugin, name, sel.value).then(function () {
                  notice('код языка сохранён');
                  draw();
                  refreshViews(plugin);
                });
              }, 'kai-btn-ghost'));
              box.appendChild(row);
            })(langs[i]);
          }
          if (!langs.length) { box.appendChild(muted(plugin, 'Языков пока нет.')); }
        }).catch(function () { });
      }
      draw();
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}
async function setLangCode(plugin, lang, code) {
  var rows = await rowsOf(plugin, TABLE_LANGCODE);
  var found = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].lang).toLowerCase() === String(lang).toLowerCase()) { found = rows[i]; break; }
  }
  var val = normalizeCode(code);
  if (!val) {
    if (found) { return await removeRow(plugin, TABLE_LANGCODE, recId(found)); }
    return true;
  }
  if (found) { return await updateRow(plugin, TABLE_LANGCODE, recId(found), { code: val, updated: todayStr() }); }
  var r = await addRow(plugin, TABLE_LANGCODE, { lang: lang, code: val, updated: todayStr() });
  return !!r;
}

function openWordExtras(plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  ui.openModal({
    title: 'Транскрипция и часть речи',
    width: 740,
    content: function (body, close) {
      var search = ui.h('input', { class: 'kai-ref-input', type: 'text' });
      search.placeholder = 'Поиск слова';
      body.appendChild(search);
      var box = ui.h('div', { class: 'kai-ref-list' });
      body.appendChild(box);
      var words = [];
      var extras = {};
      var langcodes = {};
      function draw() {
        clearNode(box);
        var q = String(search.value || '').toLowerCase();
        var n = 0;
        for (var i = 0; i < words.length && n < 40; i++) {
          var w = words[i];
          var foreign = String(w.foreign || '');
          if (q && foreign.toLowerCase().indexOf(q) < 0) { continue; }
          (function (word) {
            var ex = extras[String(recId(word) || '')] || extras[String(word.foreign || '')] || null;
            var row = ui.h('div', { class: 'kai-ref-row' });
            row.appendChild(ui.h('div', { class: 'kai-ref-name', text: String(word.foreign || '') }));
            var chips = ui.h('div', { class: 'kai-ref-chips' });
            var code = langcodes[String(word.lang || '').toLowerCase()] || '';
            if (code) { chips.appendChild(chipEl(plugin, code)); }
            chips.appendChild(chipEl(plugin, ex && ex.transcription ? String(ex.transcription) : 'без транскрипции'));
            chips.appendChild(chipEl(plugin, ex && ex.pos ? posLabel(ex.pos) : 'без части речи'));
            row.appendChild(chips);
            row.appendChild(btn(plugin, 'Изменить', function () {
              openWordExtraEditor(plugin, word, ex, function () { reload(); });
            }, 'kai-btn-ghost'));
            box.appendChild(row);
            n++;
          })(w);
        }
        if (!n) { box.appendChild(muted(plugin, 'Слов не найдено.')); }
      }
      function reload() {
        Promise.all([rowsOf(plugin, 'dict.words'), rowsOf(plugin, TABLE_WORDEXTRA), rowsOf(plugin, TABLE_LANGCODE)]).then(function (res) {
          words = res[0] || [];
          var map = {};
          var rows = res[1] || [];
          for (var i = 0; i < rows.length; i++) { map[String(rows[i].word || '')] = rows[i]; }
          extras = map;
          langcodes = langCodeMap(res[2] || []);
          draw();
        }).catch(function () { });
      }
      search.addEventListener('input', draw);
      reload();
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}

function openWordExtraEditor(plugin, word, extra, onDone) {
  var ui = U(plugin);
  if (!ui) { return; }
  var wordKey = String(recId(word) || word.foreign || '');
  ui.openModal({
    title: 'Слово · ' + String(word.foreign || ''),
    width: 560,
    content: function (body, close) {
      body.appendChild(muted(plugin, 'Перевод: ' + String(word.native || '—')));
      var transLine = ui.h('div', { class: 'kai-ref-rowline' });
      var transInput = ui.h('input', { class: 'kai-ref-input', type: 'text' });
      transInput.placeholder = 'Транскрипция';
      transInput.value = extra && extra.transcription ? String(extra.transcription) : '';
      transLine.appendChild(transInput);
      body.appendChild(transLine);
      var posLine = ui.h('div', { class: 'kai-ref-rowline' });
      var posSel = ui.h('select', { class: 'kai-ref-select' });
      var o0 = document.createElement('option');
      o0.value = '';
      o0.textContent = 'Без части речи';
      posSel.appendChild(o0);
      for (var i = 0; i < POS_LIST.length; i++) {
        var o = document.createElement('option');
        o.value = POS_LIST[i][0];
        o.textContent = POS_LIST[i][1];
        posSel.appendChild(o);
      }
      posSel.value = extra && extra.pos ? String(extra.pos) : '';
      posLine.appendChild(posSel);
      body.appendChild(posLine);
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Сохранить', function () {
        saveWordExtra(plugin, wordKey, transInput.value, posSel.value, extra).then(function () {
          notice('слово сохранено');
          close();
          if (onDone) { onDone(); }
        });
      }));
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}
async function saveWordExtra(plugin, wordKey, transcription, pos, existing) {
  var tr = String(transcription || '').trim();
  var p = String(pos || '').trim();
  if (!tr && !p) {
    if (existing) { return await removeRow(plugin, TABLE_WORDEXTRA, recId(existing)); }
    return true;
  }
  if (existing) {
    return await updateRow(plugin, TABLE_WORDEXTRA, recId(existing), { transcription: tr, pos: p, updated: todayStr() });
  }
  var r = await addRow(plugin, TABLE_WORDEXTRA, { word: wordKey, transcription: tr, pos: p, updated: todayStr() });
  return !!r;
}

// ---------------- карточки разделов ----------------
async function buildPeople(holder, plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  try { await ensureSeed(plugin); } catch (e0) { }
  var contacts = await rowsOf(plugin, 'people.contacts');
  var socials = await rowsOf(plugin, TABLE_SOCIAL);
  var kinds = await rowsOf(plugin, TABLE_KINDS);
  var box = cardBox(plugin, 'Соцсети и типы связей', 'Список «метка: значение» для каждого контакта. Типы связей можно добавлять, архивировать и удалять.');
  holder.appendChild(box);
  var tiles = ui.h('div', { class: 'kai-ref-tiles' });
  tiles.appendChild(refTile(plugin, 'Контактов', String(contacts.length)));
  tiles.appendChild(refTile(plugin, 'С соцсетями', String(countContactsWithSocial(socials))));
  tiles.appendChild(refTile(plugin, 'Записей', String(totalSocialEntries(socials))));
  tiles.appendChild(refTile(plugin, 'Своих типов', String(countCustomKinds(kinds))));
  box.appendChild(tiles);
  var list = ui.h('div', { class: 'kai-ref-list' });
  var map = socialMap(socials);
  var shown = 0;
  for (var i = 0; i < contacts.length && shown < 6; i++) {
    var c = contacts[i];
    if (Number(c.archived || 0) === 1) { continue; }
    var name = String(c.name || '');
    var items = parseSocialLines(map[name.toLowerCase()] || '');
    var row = ui.h('div', { class: 'kai-ref-row' });
    row.appendChild(ui.h('div', { class: 'kai-ref-name', text: name }));
    var chips = ui.h('div', { class: 'kai-ref-chips' });
    if (!items.length) { chips.appendChild(muted(plugin, 'нет записей')); }
    for (var j = 0; j < items.length && j < 3; j++) {
      chips.appendChild(chipEl(plugin, (items[j].label ? items[j].label + ': ' : '') + items[j].value));
    }
    if (items.length > 3) { chips.appendChild(muted(plugin, '+' + (items.length - 3))); }
    row.appendChild(chips);
    (function (nm) {
      row.appendChild(btn(plugin, 'Изменить', function () { openSocialEditor(plugin, nm); }));
    })(name);
    list.appendChild(row);
    shown++;
  }
  if (!shown) { list.appendChild(muted(plugin, 'Контактов пока нет.')); }
  box.appendChild(list);
  var foot = ui.h('div', { class: 'kai-ref-foot' });
  foot.appendChild(btn(plugin, 'Все контакты', function () { openAllSocials(plugin); }));
  foot.appendChild(btn(plugin, 'Типы связей', function () { openKinds(plugin); }));
  foot.appendChild(btn(plugin, 'Свой тип для контакта', function () { openKindAssign(plugin); }));
  box.appendChild(foot);
}

async function buildKnowledge(holder, plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  var topics = await rowsOf(plugin, 'knowledge.topics');
  var attrs = await rowsOf(plugin, TABLE_TATTR);
  var notes = await rowsOf(plugin, 'knowledge.notes');
  var links = await rowsOf(plugin, TABLE_LINKS);
  var quotes = await rowsOf(plugin, 'knowledge.quotes');
  var box = cardBox(plugin, 'Темы, связи и теги', 'Атрибут темы, связи заметок с ресурсами, старые теги.');
  holder.appendChild(box);
  var tiles = ui.h('div', { class: 'kai-ref-tiles' });
  tiles.appendChild(refTile(plugin, 'Тем', String(topics.length)));
  tiles.appendChild(refTile(plugin, 'С атрибутом', String(countWithAttr(attrs))));
  tiles.appendChild(refTile(plugin, 'Связей', String(links.length)));
  tiles.appendChild(refTile(plugin, 'Цитат без темы', String(quotesWithoutTopic(quotes))));
  box.appendChild(tiles);
  var amap = topicAttrMap(attrs);
  var list = ui.h('div', { class: 'kai-ref-list' });
  for (var i = 0; i < topics.length && i < 4; i++) {
    var t = topics[i];
    var name = String(t.name || '');
    var row = ui.h('div', { class: 'kai-ref-row' });
    row.appendChild(ui.h('div', { class: 'kai-ref-name', text: name }));
    var chips = ui.h('div', { class: 'kai-ref-chips' });
    chips.appendChild(chipEl(plugin, attrLabel(amap[name] || '')));
    row.appendChild(chips);
    list.appendChild(row);
  }
  if (!topics.length) { list.appendChild(muted(plugin, 'Тем пока нет.')); }
  if (notesWithTags(notes)) { list.appendChild(muted(plugin, 'Заметок со старыми тегами: ' + notesWithTags(notes))); }
  box.appendChild(list);
  var foot = ui.h('div', { class: 'kai-ref-foot' });
  foot.appendChild(btn(plugin, 'Атрибуты тем', function () { openTopicAttrs(plugin); }));
  foot.appendChild(btn(plugin, 'Связи заметок и ресурсов', function () { openLinks(plugin); }));
  foot.appendChild(btn(plugin, 'Теги', function () { openTags(plugin); }));
  box.appendChild(foot);
}

async function buildDictionaries(holder, plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  try { await ensureSeed(plugin); } catch (e0) { }
  var langs = await rowsOf(plugin, 'dict.languages');
  var codes = await rowsOf(plugin, TABLE_CODES);
  var langcodes = await rowsOf(plugin, TABLE_LANGCODE);
  var words = await rowsOf(plugin, 'dict.words');
  var extras = await rowsOf(plugin, TABLE_WORDEXTRA);
  var box = cardBox(plugin, 'Языки, коды и поля', 'Код языка определяет набор полей слова. Коды можно редактировать и удалять.');
  holder.appendChild(box);
  var tiles = ui.h('div', { class: 'kai-ref-tiles' });
  tiles.appendChild(refTile(plugin, 'Языков', String(langs.length)));
  tiles.appendChild(refTile(plugin, 'Кодов', String(activeKinds(codes).length)));
  tiles.appendChild(refTile(plugin, 'Слов', String(words.length)));
  tiles.appendChild(refTile(plugin, 'Заполнено', extraPercent(extras, words.length) + '%'));
  box.appendChild(tiles);
  var map = langCodeMap(langcodes);
  var list = ui.h('div', { class: 'kai-ref-list' });
  for (var i = 0; i < langs.length && i < 4; i++) {
    var l = langs[i];
    var nm = String(l.name || l.title || l.label || '');
    var code = map[nm.toLowerCase()] || '';
    var row = ui.h('div', { class: 'kai-ref-row' });
    row.appendChild(ui.h('div', { class: 'kai-ref-name', text: nm }));
    var chips = ui.h('div', { class: 'kai-ref-chips' });
    chips.appendChild(chipEl(plugin, code ? (code + ' · ' + codeLabelOf(codes, code)) : 'код не задан'));
    row.appendChild(chips);
    list.appendChild(row);
  }
  if (!langs.length) { list.appendChild(muted(plugin, 'Языков пока нет.')); }
  box.appendChild(list);
  var foot = ui.h('div', { class: 'kai-ref-foot' });
  foot.appendChild(btn(plugin, 'Коды языков', function () { openCodes(plugin); }));
  foot.appendChild(btn(plugin, 'Код для языка', function () { openLangCodes(plugin); }));
  foot.appendChild(btn(plugin, 'Транскрипция и часть речи', function () { openWordExtras(plugin); }));
  box.appendChild(foot);
}

async function buildJournals(holder, plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  var box = cardBox(plugin, 'Календарь журнала', 'Неделя · 52 недели · этапы. Балл дня в карточках не показывается.');
  holder.appendChild(box);
  var tabs = ui.h('div', { class: 'kai-ref-tabs' });
  var content = ui.h('div', { class: 'kai-ref-week' });
  var state = { mode: 'week', entries: [] };
  var tabsArr = [];
  function mkTab(label, mode) {
    var el = ui.h('div', { class: 'kai-ref-tab', text: label });
    el.addEventListener('click', function () { state.mode = mode; sync(); });
    tabsArr.push({ el: el, mode: mode });
    tabs.appendChild(el);
  }
  mkTab('Неделя', 'week');
  mkTab('Год', 'year');
  mkTab('Этапы', 'stage');
  box.appendChild(tabs);
  box.appendChild(content);
  function sync() {
    for (var i = 0; i < tabsArr.length; i++) {
      if (tabsArr[i].mode === state.mode) { tabsArr[i].el.classList.add('on'); }
      else { tabsArr[i].el.classList.remove('on'); }
    }
    draw();
  }
  function drawWeek() {
    content.className = 'kai-ref-week';
    var today = todayStr();
    var dates = weekDates(today);
    for (var i = 0; i < dates.length; i++) {
      var d = dates[i];
      var e = entryForDate(state.entries, d);
      var cell = ui.h('div', { class: 'kai-ref-day' + (d === today ? ' on' : '') });
      cell.appendChild(ui.h('div', { class: 'kai-ref-day-h', text: dayName(i) }));
      cell.appendChild(ui.h('div', { class: 'kai-ref-day-d', text: fmtDate(d).slice(0, 5) }));
      cell.appendChild(ui.h('div', { class: 'kai-ref-day-t', text: e ? String(e.label || 'Запись') : 'нет' }));
      content.appendChild(cell);
    }
  }
  function drawYear() {
    content.className = 'kai-ref-grid';
    var y = new Date().getFullYear();
    var starts = yearWeeks(y);
    for (var i = 0; i < starts.length; i++) {
      var c = countEntriesInWeek(state.entries, starts[i]);
      var cell = ui.h('div', { class: 'kai-ref-cell' + (c ? ' on' : '') });
      cell.appendChild(ui.h('div', { text: 'Н' + (i + 1) }));
      cell.appendChild(ui.h('div', { text: c ? String(c) : '·' }));
      content.appendChild(cell);
    }
  }
  function drawStage() {
    content.className = 'kai-ref-list';
    var stages = stageList(state.entries);
    if (!stages.length) { content.appendChild(muted(plugin, 'Этапов пока нет.')); return; }
    for (var i = 0; i < stages.length; i++) {
      var s = stages[i];
      var ref = String(s.ref || '');
      var row = ui.h('div', { class: 'kai-ref-row' });
      row.appendChild(ui.h('div', { class: 'kai-ref-name', text: String(s.label || ref) }));
      var chips = ui.h('div', { class: 'kai-ref-chips' });
      chips.appendChild(chipEl(plugin, 'записей: ' + entriesInRef(state.entries, ref).length));
      row.appendChild(chips);
      content.appendChild(row);
    }
  }
  function draw() {
    clearNode(content);
    if (state.mode === 'week') { drawWeek(); }
    else if (state.mode === 'year') { drawYear(); }
    else { drawStage(); }
  }
  sync();
  journalRows(plugin).then(function (rows) {
    state.entries = rows || [];
    draw();
  }).catch(function () { });
}

// ---------------- подключение ----------------
function hookSection(plugin, id, tag, wrapper) {
  var views = modOf(plugin, 'views');
  if (!views) { return 'no-views'; }
  var flag = '__kai_hook_' + String(tag || 'x');
  var def = null;
  if (typeof views.getSection === 'function') {
    try { def = views.getSection(id); } catch (e0) { def = null; }
  }
  if (!def && views.NAV && views.NAV.length) {
    for (var i = 0; i < views.NAV.length; i++) {
      var items = views.NAV[i].items || [];
      for (var j = 0; j < items.length; j++) {
        if (items[j] && items[j].id === id) { def = items[j]; break; }
      }
      if (def) { break; }
    }
  }
  if (!def || typeof def.render !== 'function') { return 'no-section'; }
  if (def[flag]) { return 'already'; }
  var prev = def.render;
  def[flag] = true;
  def.render = function (bodyEl, ctx) {
    var r = null;
    try { r = prev.call(def, bodyEl, ctx); }
    catch (e1) { console.error('[hook ' + tag + '] render', e1); }
    try { if (bodyEl) { wrapper(bodyEl, ctx); } }
    catch (e2) { console.error('[hook ' + tag + '] wrapper', e2); }
    return r;
  };
  if (typeof views.refreshViews === 'function') {
    try { views.refreshViews(); } catch (e3) { }
  }
  return 'hooked';
}

function attach(ctx, bodyEl, key, build) {
  if (!bodyEl) { return; }
  if (bodyEl.querySelector('[data-kai-ref="' + key + '"]')) { return; }
  var holder = document.createElement('div');
  holder.setAttribute('data-kai-ref', key);
  holder.className = 'kai-ref-holder';
  bodyEl.appendChild(holder);
  var plugin = (ctx && ctx.plugin) || pluginRef;
  setTimeout(function () {
    Promise.resolve().then(function () { return build(holder, plugin); })
      .catch(function (e) { console.error('[refine] ' + key, e); });
  }, 0);
}

function wrapSections(plugin) {
  var n = 0;
  try {
    if (hookSection(plugin, 'people', 'RefPeople', function (bodyEl, ctx) {
      attach(ctx, bodyEl, 'people', buildPeople);
    }) === 'hooked') { n++; }
  } catch (e1) { console.error('[refine] hook people', e1); }
  try {
    if (hookSection(plugin, 'knowledge', 'RefKnowledge', function (bodyEl, ctx) {
      attach(ctx, bodyEl, 'knowledge', buildKnowledge);
    }) === 'hooked') { n++; }
  } catch (e2) { console.error('[refine] hook knowledge', e2); }
  try {
    if (hookSection(plugin, 'dictionaries', 'RefDict', function (bodyEl, ctx) {
      attach(ctx, bodyEl, 'dictionaries', buildDictionaries);
    }) === 'hooked') { n++; }
  } catch (e3) { console.error('[refine] hook dictionaries', e3); }
  try {
    if (hookSection(plugin, 'journals', 'RefJournals', function (bodyEl, ctx) {
      attach(ctx, bodyEl, 'journals', buildJournals);
    }) === 'hooked') { n++; }
  } catch (e4) { console.error('[refine] hook journals', e4); }
  return n;
}

// ---------------- отчёт ----------------
async function probeTables(plugin) {
  var list = tableSpecs();
  var n = 0;
  for (var i = 0; i < list.length; i++) {
    var t = null;
    try { t = await tableOf(plugin, list[i].name); } catch (e) { t = null; }
    if (t && typeof t.add === 'function' && typeof t.all === 'function') { n++; }
  }
  return n;
}

function readModuleSource(name) {
  var p = pluginRef;
  if (!p || !p.manifest || !p.manifest.dir) { return null; }
  var vault = '';
  try { vault = p.app.vault.adapter.basePath; } catch (e0) { vault = ''; }
  if (!vault) { return null; }
  var fs = null;
  try { fs = require('fs'); } catch (e1) { return null; }
  if (!fs) { return null; }
  var dir = String(p.manifest.dir).split('/').join('\\');
  var file = String(vault) + '\\' + dir + '\\modules\\' + name;
  try { return fs.readFileSync(file, 'utf8'); } catch (e2) { return null; }
}

function formMarks() {
  var uiMod = modOf(pluginRef, 'ui');
  var ok = !!(uiMod && uiMod.__kaiHiderInstalled);
  return { tags: ok, mood: ok, tagsPath: ok ? 'Скрытие установлено' : 'Скрытие не установлено', moodPath: ok ? 'Скрытие установлено' : 'Скрытие не установлено' };
}

function installDeprecatedFieldHider(plugin) {
  var ui = modOf(plugin, 'ui');
  if (!ui || typeof ui.openModal !== 'function') { return 'no-ui'; }
  if (ui.__kaiHiderInstalled) { return 'already'; }
  var LABELS = ['Теги (через запятую)', 'Теги', 'Состояние (1–10)', 'Состояние (1-10)', 'Состояние'];

  function hideInRoot(root) {
    if (!root || !root.querySelectorAll) { return 0; }
    var hidden = 0;
    var all = root.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!el || !el.textContent) { continue; }
      var txt = String(el.textContent).trim();
      var matched = false;
      for (var d = 0; d < LABELS.length; d++) {
        if (txt === LABELS[d]) { matched = true; break; }
      }
      if (!matched) { continue; }
      var isLeaf = true;
      var kids = el.children || [];
      for (var c = 0; c < kids.length; c++) {
        if (String(kids[c].textContent || '').trim() === txt) { isLeaf = false; break; }
      }
      if (!isLeaf) { continue; }
      if (el.getAttribute && el.getAttribute('data-kai-hidden') === '1') { continue; }
      var field = null;
      if (typeof el.closest === 'function') {
        try { field = el.closest('.kai-field, .kai-form-field, .kai-form-row'); } catch (e0) { field = null; }
      }
      if (field) {
        field.style.display = 'none';
        field.setAttribute('data-kai-hidden', '1');
        hidden++;
      } else {
        el.style.display = 'none';
        el.setAttribute('data-kai-hidden', '1');
        var nx = el.nextElementSibling;
        if (nx) { nx.style.display = 'none'; nx.setAttribute('data-kai-hidden', '1'); }
        hidden++;
      }
    }
    return hidden;
  }

  var orig = ui.openModal;
  ui.openModal = function () {
    var api;
    try { api = orig.apply(ui, arguments); }
    catch (eA) { throw eA; }
    try {
      var tries = 0;
      function attempt() {
        tries++;
        var root = null;
        if (api && api.root) { root = api.root; }
        if (!root && api && api.el) { root = api.el; }
        if (!root && api && api.body) { root = api.body; }
        if (!root) {
          var modals = document.querySelectorAll('.kai-modal, .modal, .modal-container');
          if (modals.length) { root = modals[modals.length - 1]; }
        }
        if (root) { hideInRoot(root); }
        if (tries < 3) { setTimeout(attempt, 60); }
      }
      setTimeout(attempt, 30);
    } catch (eB) { console.error('[refine] hider', eB); }
    return api;
  };
  ui.__kaiHiderInstalled = true;
  ui.__kaiHideInRoot = hideInRoot;
  return 'installed';
}

function checksToText(checks, version) {
  var list = checks || [];
  var lines = [];
  lines.push('Версия ' + version + ' · Проверок: ' + list.length);
  var ok = 0;
  var fail = 0;
  for (var i = 0; i < list.length; i++) {
    var c = list[i];
    if (c.ok) {
      ok++;
      lines.push('OK   ' + c.name + (c.detail ? ' · ' + c.detail : ''));
    } else {
      fail++;
      lines.push('FAIL ' + c.name + (c.detail ? ' · ' + c.detail : ''));
    }
  }
  lines.push('');
  lines.push('Итог: OK ' + ok + ' · FAIL ' + fail);
  return lines.join('\n');
}

function showText(title, text) {
  var ui = U(pluginRef);
  if (!ui) { console.log(text); return; }
  ui.openModal({
    title: title,
    width: 820,
    content: function (body, close) {
      var ta = document.createElement('textarea');
      ta.className = 'kai-ref-report';
      ta.value = text;
      body.appendChild(ta);
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(pluginRef, 'Копировать', function () {
        notice(copyText(text) ? 'текст скопирован' : 'не удалось скопировать');
      }));
      foot.appendChild(btn(pluginRef, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}

async function sourceAppendix() {
  var lines = [];
  lines.push('');
  lines.push('ПРИЛОЖЕНИЕ · фрагменты форм для 0.12.4.1');
  var base = null;
  try {
    var p = pluginRef;
    if (p && p.manifest && p.manifest.dir) {
      var vault = '';
      try { vault = p.app.vault.adapter.basePath; } catch (e0) { vault = ''; }
      if (vault) { base = vault.split('\\').join('/') + '/' + String(p.manifest.dir).split('\\').join('/'); }
    }
  } catch (e1) { base = null; }
  if (!base) { lines.push('путь к плагину не определён'); return lines.join('\n'); }
  var targets = [
    ['knowledge.js', 'openNoteModal'],
    ['journals.js', 'showEntryForm'],
    ['dictionaries.js', 'openWordModal'],
    ['people.js', 'openContactModal']
  ];
  var fs = null;
  try { fs = require('fs'); } catch (e2) { fs = null; }
  if (!fs) { lines.push('fs недоступен'); return lines.join('\n'); }
  for (var i = 0; i < targets.length; i++) {
    var file = base + '/modules/' + targets[i][0];
    var name = targets[i][1];
    lines.push('');
    lines.push('----- ' + targets[i][0] + ' · ' + name + ' -----');
    try {
      var src = fs.readFileSync(file, 'utf8');
      var arr = src.split('\n');
      var at = -1;
      for (var j = 0; j < arr.length; j++) {
        var s = arr[j];
        if (s.indexOf('function ' + name + '(') >= 0 || s.indexOf(name + ' = function') >= 0) { at = j; break; }
      }
      if (at < 0) { lines.push('объявление не найдено'); continue; }
      for (var k = at; k < arr.length && k < at + 60; k++) { lines.push(arr[k]); }
    } catch (e3) {
      lines.push('не прочитано: ' + String(e3 && e3.message ? e3.message : e3));
    }
  }
  return lines.join('\n');
}

async function runSelftest() {
  var checks = [];
  function chk(name, ok, detail) {
    checks.push({ ok: !!ok, name: name, detail: detail === null || typeof detail === 'undefined' ? '' : String(detail) });
  }
  var plugin = pluginRef;

  chk('версия модуля', VERSION === '0.12.4.5', VERSION);
  chk('storage доступен', !!S(plugin));
  chk('ui доступен', !!U(plugin));
  var views = modOf(plugin, 'views');
  chk('views.getSection доступен', !!(views && typeof views.getSection === 'function'));
  chk('спецификаций 8', tableSpecs().length === 8);

  var found = 0;
  var ids = ['people', 'knowledge', 'dictionaries', 'journals'];
  for (var i = 0; i < ids.length; i++) {
    var d = null;
    try { d = views && views.getSection ? views.getSection(ids[i]) : null; } catch (e) { d = null; }
    if (d && typeof d.render === 'function') { found++; }
  }
  chk('разделов найдено', found === 4, String(found));

  // соцсети
  var p1 = parseSocialLines('Telegram: @ivan');
  chk('parseSocialLines одна строка', p1.length === 1);
  chk('parseSocialLines метка', p1[0] && p1[0].label === 'Telegram', p1[0] ? p1[0].label : '');
  chk('parseSocialLines значение', p1[0] && p1[0].value === '@ivan', p1[0] ? p1[0].value : '');
  chk('parseSocialLines пусто', parseSocialLines('').length === 0);
  chk('parseSocialLines пробелы', parseSocialLines('   ').length === 0);
  var p2 = parseSocialLines('vk.com/ivan');
  chk('parseSocialLines без метки', p2.length === 1 && p2[0].label === '');
  chk('parseSocialLines без значения', parseSocialLines('Telegram:').length === 0);
  chk('formatSocialRows', formatSocialRows([{ label: 'VK', value: 'vk.com/x' }]) === 'VK: vk.com/x');
  chk('formatSocialRows без метки', formatSocialRows([{ label: '', value: 'x' }]) === 'x');
  chk('formatSocialRows пусто', formatSocialRows([]) === '');
  var rt = formatSocialRows(parseSocialLines('Telegram: @ivan\nVK: vk.com/i'));
  chk('круговой обмен', rt === 'Telegram: @ivan\nVK: vk.com/i');
  chk('socialMap нижний регистр', socialMap([{ contact: 'Иван', text: 'a: b' }])['иван'] === 'a: b');
  chk('countContactsWithSocial', countContactsWithSocial([{ contact: 'A', text: 'x: 1' }, { contact: 'A', text: 'y: 2' }]) === 1);
  chk('totalSocialEntries', totalSocialEntries([{ contact: 'A', text: 'x: 1\ny: 2' }]) === 2);

  // типы связей
  chk('nextKindCode пусто', nextKindCode([]) === 'u1');
  chk('nextKindCode занят', nextKindCode([{ code: 'u1' }]) === 'u2');
  chk('isCustomKindCode u1', isCustomKindCode('u1') === true);
  chk('isCustomKindCode family', isCustomKindCode('family') === false);
  chk('activeKinds фильтр', activeKinds([{ archived: 0 }, { archived: 1 }]).length === 1);
  chk('kindUsage контакты', kindUsage([{ kind: 'friend' }], [], 'friend') === 1);
  chk('kindUsage связи', kindUsage([], [{ kind: 'u1' }], 'u1') === 1);
  chk('canDeleteKind запрет', canDeleteKind([{ kind: 'friend' }], [], 'friend') === false);
  chk('canDeleteKind разрешение', canDeleteKind([{ kind: 'friend' }], [], 'work') === true);
  chk('kindLabel', kindLabel([{ code: 'friend', label: 'Друг' }], 'friend') === 'Друг');
  chk('countCustomKinds', countCustomKinds([{ code: 'u1' }, { code: 'friend' }]) === 1);

  // темы и атрибуты
  chk('ATTRS шесть', ATTRS.length === 6);
  chk('attrLabel health', attrLabel('health') === 'Здоровье');
  chk('attrLabel пусто', attrLabel('') === 'Без атрибута');
  chk('topicAttrMap', topicAttrMap([{ topic: 'Т', attr: 'career' }])['Т'] === 'career');
  chk('countWithAttr', countWithAttr([{ attr: 'career' }, { attr: '' }]) === 1);

  // связи
  chk('pairKey', pairKey('a', 'b') === 'a|b');
  chk('linkExists да', linkExists([{ note: 'n1', resource: 'r1' }], 'n1', 'r1') === true);
  chk('linkExists нет', linkExists([{ note: 'n1', resource: 'r1' }], 'n1', 'r2') === false);
  chk('countLinksForNote', countLinksForNote([{ note: 'n1' }, { note: 'n1' }], 'n1') === 2);
  chk('countLinksForResource', countLinksForResource([{ resource: 'r1' }], 'r1') === 1);

  // теги
  chk('parseTags два', parseTags('a, b').length === 2);
  chk('parseTags пусто', parseTags('').length === 0);
  var ts = tagStats([{ tags: 'a, b' }, { tags: 'a' }]);
  chk('tagStats верхний', ts.length === 2 && ts[0].tag === 'a' && ts[0].count === 2);
  chk('removeTag', removeTag('a, b, c', 'b') === 'a, c');
  chk('notesWithTags', notesWithTags([{ tags: 'a' }, { tags: '' }]) === 1);

  // цитаты
  chk('quotesWithoutTopic', quotesWithoutTopic([{ topic: '' }, { topic: 'x' }]) === 1);
  chk('topicText без темы', topicText({}, '') === 'Без темы');
  chk('snippet короткий', snippet('abc', 5) === 'abc');
  chk('snippet длинный', snippet('abcdefghij', 5) === 'abcde…');

  // языки
  chk('normalizeCode', normalizeCode(' RU ') === 'ru');
  chk('isRuCode', isRuCode('ru') === true);
  chk('fieldsForLang ru без транскрипции', fieldsForLang('ru').indexOf('transcription') < 0);
  chk('fieldsForLang en с транскрипцией', fieldsForLang('en').indexOf('transcription') >= 0);
  chk('fieldsForLang ru часть речи', fieldsForLang('ru').indexOf('pos') >= 0);
  chk('fieldLabelForLang ru', fieldLabelForLang('ru', 'native') === 'Толкование');
  chk('fieldLabelForLang en', fieldLabelForLang('en', 'native') === 'Перевод');
  chk('codeLabelOf', codeLabelOf([{ code: 'en', label: 'Английский' }], 'EN') === 'Английский');
  chk('canDeleteCode запрет', canDeleteCode([{ code: 'ru' }], 'ru') === false);
  chk('canDeleteCode разрешение', canDeleteCode([{ code: 'ru' }], 'en') === true);
  chk('POS_LIST размер', POS_LIST.length === 11, String(POS_LIST.length));
  chk('posLabel noun', posLabel('noun') === 'существительное');
  chk('langCodeMap', langCodeMap([{ lang: 'Английский', code: 'EN' }])['английский'] === 'en');
  chk('extraPercent', extraPercent([{ transcription: 'x' }, {}], 2) === 50);

  // журналы
  chk('weekStart вторник', weekStart('2026-11-24') === '2026-11-23', weekStart('2026-11-24'));
  chk('weekStart понедельник', weekStart('2026-11-23') === '2026-11-23');
  chk('weekStart воскресенье', weekStart('2026-11-29') === '2026-11-23');
  var wd = weekDates('2026-11-24');
  chk('weekDates семь', wd.length === 7);
  chk('weekDates первый', wd[0] === '2026-11-23', wd[0]);
  chk('weekDates последний', wd[6] === '2026-11-29', wd[6]);
  chk('yearWeeks 52', yearWeeks(2026).length === 52);
  var ents = [{ kind: 'day', ref: '2026-11-24' }, { kind: 'stage', ref: 's1', label: 'Этап' }];
  chk('entryForDate найден', !!entryForDate(ents, '2026-11-24'));
  chk('entryForDate нет', entryForDate(ents, '2026-11-25') === null);
  chk('dayEntries', dayEntries(ents).length === 1);
  chk('weekCounts сумма', weekCounts(ents, '2026-11-24').length === 7);
  chk('countEntriesInWeek', countEntriesInWeek(ents, '2026-11-24') === 1);
  chk('stageList', stageList(ents).length === 1);
  chk('entriesInRef', entriesInRef([{ kind: 'day', ref: 's1' }], 's1').length === 1);

  // данные
  try {
    await ensureSeed(plugin);
    var kk = await rowsOf(plugin, TABLE_KINDS);
    var cc = await rowsOf(plugin, TABLE_CODES);
    chk('типы связей засеяны', kk.length >= 5, String(kk.length));
    chk('коды засеяны', cc.length >= 20, String(cc.length));
    await ensureSeed(plugin);
    var kk2 = await rowsOf(plugin, TABLE_KINDS);
    chk('повторный сид не дублирует', kk2.length === kk.length);
    var sl = await rowsOf(plugin, TABLE_SOCIAL);
    var lk = await rowsOf(plugin, TABLE_LINKS);
    var ta = await rowsOf(plugin, TABLE_TATTR);
    chk('people.social читается', Array.isArray(sl));
    chk('knowledge.note_resources читается', Array.isArray(lk));
    chk('knowledge.topic_attrs читается', Array.isArray(ta));
    var probed = await probeTables(plugin);
    chk('таблиц доступно', probed === 8, String(probed));
  } catch (e9) {
    chk('чтение таблиц', false, String(e9 && e9.message ? e9.message : e9));
  }

  var uiMod = modOf(plugin, 'ui');
  chk('установщик скрытия', !!(uiMod && uiMod.__kaiHiderInstalled));
  try {
    var testRoot = document.createElement('div');
    var fieldEl = document.createElement('div');
    fieldEl.className = 'kai-field';
    var labelEl = document.createElement('div');
    labelEl.textContent = 'Теги (через запятую)';
    var inputEl = document.createElement('input');
    fieldEl.appendChild(labelEl);
    fieldEl.appendChild(inputEl);
    testRoot.appendChild(fieldEl);
    var nHidden = 0;
    if (uiMod && typeof uiMod.__kaiHideInRoot === 'function') {
      nHidden = uiMod.__kaiHideInRoot(testRoot);
    }
    chk('тест скрытия поля', nHidden >= 1, String(nHidden));
    chk('поле скрыто', fieldEl.style.display === 'none', String(fieldEl.style.display));
  } catch (eTest) {
    chk('тест скрытия поля', false, String(eTest && eTest.message ? eTest.message : eTest));
  }
  var marks = formMarks();
  chk('скрытие «Теги» в форме заметки', marks.tags === true, marks.tagsPath);
  chk('скрытие «Состояние» в дневной форме', marks.mood === true, marks.moodPath);
  var uiMod2 = modOf(plugin, 'ui');
  chk('form-links установлены', !!(uiMod2 && uiMod2.__kaiFormLinksInstalled));

  return checks;
}

async function runAndShow() {
  var checks = [];
  try { checks = await runSelftest(); }
  catch (e) {
    checks = [{ ok: false, name: 'runSelftest', detail: String(e && e.message ? e.message : e) }];
  }
  var text = checksToText(checks, VERSION);
  try { text += await sourceAppendix(); } catch (e2) { text += '\n\nПРИЛОЖЕНИЕ: недоступно'; }
  showText('Самопроверка Kairos OS ' + VERSION, text);
}

// ---------------- регистрация ----------------
function registerCommands(plugin) {
  plugin.addCommand({
    id: 'kairos-refine-selftest',
    name: 'Kairos: самопроверка 0.12.4',
    callback: function () { runAndShow(); }
  });
  plugin.addCommand({
    id: 'kairos-refine-social',
    name: 'Kairos: соцсети и типы связей',
    callback: function () { openAllSocials(plugin); }
  });
  plugin.addCommand({
    id: 'kairos-refine-kinds',
    name: 'Kairos: типы связей',
    callback: function () { openKinds(plugin); }
  });
  plugin.addCommand({
    id: 'kairos-refine-topics',
    name: 'Kairos: атрибуты тем',
    callback: function () { openTopicAttrs(plugin); }
  });
  plugin.addCommand({
    id: 'kairos-refine-links',
    name: 'Kairos: связи заметок и ресурсов',
    callback: function () { openLinks(plugin); }
  });
  plugin.addCommand({
    id: 'kairos-refine-codes',
    name: 'Kairos: коды языков',
    callback: function () { openCodes(plugin); }
  });
  plugin.addCommand({
    id: 'kairos-refine-words',
    name: 'Kairos: транскрипция и часть речи',
    callback: function () { openWordExtras(plugin); }
  });
}

function init(plugin) {
  pluginRef = plugin;
  try { defineTables(plugin); } catch (e1) { console.error('[refine] defineTables', e1); }
  try { installDeprecatedFieldHider(plugin); } catch (eH) { console.error('[refine] hider', eH); }
  try { registerCommands(plugin); } catch (e2) { console.error('[refine] commands', e2); }
  try { wrapSections(plugin); } catch (e3) { console.error('[refine] hooks', e3); }
}

function dispose() {
  pluginRef = null;
}

/* ============ 0.12.4.5 overrides ============ */
function detectFormType(body) {
  if (!body || !body.querySelectorAll) { return null; }
  function hasLabel(txt) {
    var fields = body.querySelectorAll('.kai-field,.kai-form-field');
    for (var i = 0; i < fields.length; i++) {
      var lab = fields[i].querySelector('.kai-field-label,.kai-form-label,label');
      if (lab && String(lab.textContent).trim() === txt) { return fields[i]; }
    }
    return null;
  }
  if (hasLabel('Иностранное')) { return 'word'; }
  if (hasLabel('Тип связи')) { return 'contact'; }
  if (hasLabel('Цитата')) { return 'quote'; }
  if (hasLabel('Ссылка') && hasLabel('Оценка')) { return 'resource'; }
  if (hasLabel('Тело заметки')) { return 'note'; }
  if (hasLabel('Название') && hasLabel('Описание')) { return 'topic'; }
  return null;
}
function formLinksForType(type, plugin) {
  if (type === 'contact') {
    return [
      { label: 'Соцсети…', action: function () { openAllSocials(plugin); } },
      { label: 'Типы связей…', action: function () { openKinds(plugin); } },
      { label: 'Свой тип для контакта…', action: function () { openKindAssign(plugin); } }
    ];
  }
  if (type === 'word') {
    return [{ label: 'Транскрипция и часть речи…', action: function () { openWordExtras(plugin); } }];
  }
  if (type === 'topic') {
    return [{ label: 'Атрибуты тем…', action: function () { openTopicAttrs(plugin); } }];
  }
  if (type === 'note') {
    return [
      { label: 'Связи с ресурсами…', action: function () { openLinks(plugin); } },
      { label: 'Теги заметок…', action: function () { openTags(plugin); } }
    ];
  }
  if (type === 'resource') {
    return [{ label: 'Связи с заметками…', action: function () { openLinks(plugin); } }];
  }
  if (type === 'quote') {
    return [{ label: 'Атрибуты тем…', action: function () { openTopicAttrs(plugin); } }];
  }
  return null;
}
function installFormLinks(plugin) {
  var ui = modOf(plugin, 'ui');
  if (!ui || typeof ui.openModal !== 'function') { return 'no-ui'; }
  if (ui.__kaiFormLinksInstalled) { return 'already'; }
  var orig = ui.openModal;
  ui.openModal = function (opts) {
    if (!opts || typeof opts.content !== 'function') { return orig.call(ui, opts); }
    var origContent = opts.content;
    opts.content = function (body, close, api) {
      origContent(body, close, api);
      try {
        if (body.querySelector('[data-kai-ref="form-links"]')) { return; }
        var type = detectFormType(body);
        var links = formLinksForType(type, plugin);
        if (!links || !links.length) { return; }
        var holder = document.createElement('div');
        holder.className = 'kai-ref-foot';
        holder.setAttribute('data-kai-ref', 'form-links');
        var hdr = document.createElement('div');
        hdr.className = 'kai-ref-muted';
        hdr.style.width = '100%';
        hdr.textContent = 'Дополнительно';
        holder.appendChild(hdr);
        for (var i = 0; i < links.length; i++) {
          holder.appendChild(btn(plugin, links[i].label, links[i].action));
        }
        body.appendChild(holder);
      } catch (e1) { console.error('[refine] form-links', e1); }
    };
    return orig.call(ui, opts);
  };
  ui.__kaiFormLinksInstalled = true;
  return 'installed';
}
function openFallbackEntry(plugin, kind, ref, existing) {
  var ui = U(plugin);
  if (!ui) { return; }
  ui.openModal({
    title: 'Запись · ' + String(ref || ''),
    width: 700,
    content: function (body, close) {
      if (!existing) {
        body.appendChild(muted(plugin, 'Запись отсутствует. Создать — через действие «Записать день».'));
      } else {
        var info = ui.h('div', { class: 'kai-ref-list' });
        var r1 = ui.h('div', { class: 'kai-ref-row' });
        r1.appendChild(ui.h('div', { class: 'kai-ref-name', text: String(existing.label || 'Без подписи') }));
        var chips = ui.h('div', { class: 'kai-ref-chips' });
        chips.appendChild(chipEl(plugin, String(existing.kind || '')));
        chips.appendChild(chipEl(plugin, fmtDate(String(existing.ref || ''))));
        r1.appendChild(chips);
        info.appendChild(r1);
        for (var i = 1; i <= 20; i++) {
          var v = String(existing['a' + i] || '');
          if (!v) { continue; }
          var rr = ui.h('div', { class: 'kai-ref-row' });
          rr.appendChild(ui.h('div', { class: 'kai-ref-name', text: 'Вопрос ' + i }));
          rr.appendChild(ui.h('div', { class: 'kai-ref-muted', text: snippet(v, 240) }));
          info.appendChild(rr);
        }
        body.appendChild(info);
      }
      var foot = ui.h('div', { class: 'kai-ref-foot' });
      foot.appendChild(btn(plugin, 'Закрыть', function () { close(); }));
      body.appendChild(foot);
    }
  });
}
async function tryOpenEntry(plugin, kind, ref, existing) {
  var j = modOf(plugin, 'journals');
  if (!j) { openFallbackEntry(plugin, kind, ref, existing); return; }
  var tried = ['openEntryModal', 'showEntryForm'];
  for (var i = 0; i < tried.length; i++) {
    if (typeof j[tried[i]] === 'function') {
      try { await j[tried[i]](kind, ref, existing); return; } catch (e) { }
    }
  }
  if (existing && typeof j.openEntryView === 'function') {
    try { await j.openEntryView(recId(existing)); return; } catch (e2) { }
  }
  openFallbackEntry(plugin, kind, ref, existing);
}
var __kaiOrigBuildJournals = buildJournals;
buildJournals = async function (holder, plugin) {
  var ui = U(plugin);
  if (!ui) { return; }
  var box = cardBox(plugin, 'Календарь журнала', 'Клик по дню — открыть запись. Неделя · 52 недели · этапы.');
  holder.appendChild(box);
  var tabs = ui.h('div', { class: 'kai-ref-tabs' });
  var content = ui.h('div', { class: 'kai-ref-week' });
  var state = { mode: 'week', entries: [], weekStart: null };
  var tabsArr = [];
  function mkTab(label, mode) {
    var el = ui.h('div', { class: 'kai-ref-tab', text: label });
    el.addEventListener('click', function () { state.mode = mode; sync(); });
    tabsArr.push({ el: el, mode: mode });
    tabs.appendChild(el);
  }
  mkTab('Неделя', 'week');
  mkTab('Год', 'year');
  mkTab('Этапы', 'stage');
  box.appendChild(tabs);
  box.appendChild(content);
  function sync() {
    for (var i = 0; i < tabsArr.length; i++) {
      if (tabsArr[i].mode === state.mode) { tabsArr[i].el.classList.add('on'); }
      else { tabsArr[i].el.classList.remove('on'); }
    }
    draw();
  }
  function drawWeek() {
    content.className = 'kai-ref-week';
    var today = todayStr();
    var dates = weekDates(state.weekStart || today);
    for (var i = 0; i < dates.length; i++) {
      (function (idx) {
        var d = dates[idx];
        var e = entryForDate(state.entries, d);
        var cell = ui.h('div', { class: 'kai-ref-day' + (d === today ? ' on' : '') });
        cell.style.cursor = 'pointer';
        cell.appendChild(ui.h('div', { class: 'kai-ref-day-h', text: dayName(idx) }));
        cell.appendChild(ui.h('div', { class: 'kai-ref-day-d', text: fmtDate(d).slice(0, 5) }));
        cell.appendChild(ui.h('div', { class: 'kai-ref-day-t', text: e ? String(e.label || 'Запись') : 'нет' }));
        cell.addEventListener('click', function () { tryOpenEntry(plugin, 'day', d, e); });
        content.appendChild(cell);
      })(i);
    }
  }
  function drawYear() {
    content.className = 'kai-ref-grid';
    var y = new Date().getFullYear();
    var starts = yearWeeks(y);
    for (var i = 0; i < starts.length; i++) {
      (function (idx) {
        var start = starts[idx];
        var c = countEntriesInWeek(state.entries, start);
        var cell = ui.h('div', { class: 'kai-ref-cell' + (c ? ' on' : '') });
        cell.style.cursor = 'pointer';
        cell.appendChild(ui.h('div', { text: 'Н' + (idx + 1) }));
        cell.appendChild(ui.h('div', { text: c ? String(c) : '·' }));
        cell.addEventListener('click', function () {
          state.weekStart = start;
          state.mode = 'week';
          sync();
        });
        content.appendChild(cell);
      })(i);
    }
  }
  function drawStage() {
    content.className = 'kai-ref-list';
    var stages = stageList(state.entries);
    if (!stages.length) { content.appendChild(muted(plugin, 'Этапов пока нет.')); return; }
    for (var i = 0; i < stages.length; i++) {
      (function (idx) {
        var s = stages[idx];
        var ref = String(s.ref || '');
        var n = entriesInRef(state.entries, ref).length;
        var row = ui.h('div', { class: 'kai-ref-row' });
        row.appendChild(ui.h('div', { class: 'kai-ref-name', text: String(s.label || ref) }));
        var chips = ui.h('div', { class: 'kai-ref-chips' });
        chips.appendChild(chipEl(plugin, 'записей: ' + n));
        row.appendChild(chips);
        row.appendChild(btn(plugin, 'Открыть', function () { tryOpenEntry(plugin, 'stage', ref, s); }, 'kai-btn-ghost'));
        content.appendChild(row);
      })(i);
    }
  }
  function draw() {
    clearNode(content);
    if (state.mode === 'week') { drawWeek(); }
    else if (state.mode === 'year') { drawYear(); }
    else { drawStage(); }
  }
  sync();
  journalRows(plugin).then(function (rows) { state.entries = rows || []; draw(); }).catch(function () { });
};
var __kaiOrigWrapSections = wrapSections;
wrapSections = function (plugin) {
  var n = 0;
  try { n = __kaiOrigWrapSections(plugin); } catch (e0) { n = 0; }
  try { installFormLinks(plugin); } catch (e1) { console.error('[refine] form-links install', e1); }
  return n;
};
/* ============ end 0.12.4.5 overrides ============ */
module.exports = {
  id: 'refine',
  version: VERSION,
  init: init,
  dispose: dispose,
  runSelftest: runSelftest,
  checksToText: checksToText,
  parseSocialLines: parseSocialLines,
  formatSocialRows: formatSocialRows,
  weekDates: weekDates,
  fieldsForLang: fieldsForLang
};