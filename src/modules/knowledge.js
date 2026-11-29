'use strict';
/* KAI-PATCH-101K — модуль «Знания» для Kairos OS */

let plugin = null;
let storage = null;
let ui = null;
let views = null;
let bound = null;

const TABLE_NOTES = 'knowledge.notes';
const TABLE_TOPICS = 'knowledge.topics';
const TABLE_QUOTES = 'knowledge.quotes';
const TABLE_RESOURCES = 'knowledge.resources';

const FOLDER_NOTES = '70 Знания/Заметки';
const FOLDER_TOPICS = '70 Знания/Темы';
const FOLDER_QUOTES = '70 Знания/Цитаты';
const FOLDER_RESOURCES = '70 Знания/Ресурсы';
const FOLDER_IMPORT = '70 Знания/Импорт';
const CANONICAL_YEAR = 2000;

const MAX_TITLE = 120;
const MAX_TOPIC_NAME = 60;
const MAX_TOPIC_DESC = 500;
const MAX_TAGS = 120;
const MAX_QUOTE_TEXT = 1000;
const MAX_QUOTE_AUTHOR = 80;
const MAX_QUOTE_SOURCE = 200;
const MAX_RES_NOTE = 500;
const MAX_RES_URL = 500;

const RESOURCE_TYPES = ['book', 'video', 'cinema', 'article'];
const RESOURCE_TYPE_NAMES = { book: 'Книга', video: 'Видео', cinema: 'Кино', article: 'Статья' };
const RESOURCE_TYPE_ICONS = { book: 'book', video: 'sparkle', cinema: 'map', article: 'library' };

const RESOURCE_STATUSES = ['want', 'progress', 'done'];
const RESOURCE_STATUS_NAMES = { want: 'Хочу', progress: 'В процессе', done: 'Готово' };

const SCORE_OPTIONS = [
  { value: 4,  label: '1' },
  { value: 13, label: '3,25' },
  { value: 22, label: '5,5' },
  { value: 31, label: '7,75' },
  { value: 40, label: '10' }
];
const SCORE_NA = 0;
const SCORE_MAX = 400;

const SCORE_QUESTIONS = [
  { id: 'q1', text: 'Насколько материал изменил моё мышление?', weight: 2 },
  { id: 'q2', text: 'Насколько он применим в моей жизни?', weight: 1 },
  { id: 'q3', text: 'Каково качество изложения?', weight: 1 },
  { id: 'q4', text: 'Насколько тема мне близка?', weight: 1 },
  { id: 'q5', text: 'Стал бы я рекомендовать это другому?', weight: 1 },
  { id: 'q6', text: 'Насколько сильно я хочу пересмотреть материал?', weight: 1 }
];

const TOPIC_COLUMNS = [
  { name: 'name', type: 'str', label: 'Название', required: true, maxLen: MAX_TOPIC_NAME },
  { name: 'description', type: 'str', label: 'Описание', maxLen: MAX_TOPIC_DESC },
  { name: 'created', type: 'date', label: 'Создано' }
];

const NOTE_COLUMNS = [
  { name: 'title', type: 'str', label: 'Заголовок', required: true, maxLen: MAX_TITLE },
  { name: 'topic', type: 'ref', label: 'Тема', ref: TABLE_TOPICS, maxLen: 64 },
  { name: 'tags', type: 'str', label: 'Теги', maxLen: MAX_TAGS },
  { name: 'created', type: 'date', label: 'Создано' },
  { name: 'updated', type: 'date', label: 'Обновлено' }
];

const QUOTE_COLUMNS = [
  { name: 'text', type: 'str', label: 'Цитата', required: true, maxLen: MAX_QUOTE_TEXT },
  { name: 'author', type: 'str', label: 'Автор', maxLen: MAX_QUOTE_AUTHOR },
  { name: 'source', type: 'str', label: 'Источник', maxLen: MAX_QUOTE_SOURCE },
  { name: 'topic', type: 'ref', label: 'Тема', ref: TABLE_TOPICS, maxLen: 64 },
  { name: 'created', type: 'date', label: 'Создано' }
];

const RESOURCE_COLUMNS = [
  { name: 'title', type: 'str', label: 'Название', required: true, maxLen: MAX_TITLE },
  { name: 'type', type: 'enum', label: 'Тип', required: true, values: RESOURCE_TYPES },
  { name: 'author', type: 'str', label: 'Автор', maxLen: MAX_TITLE },
  { name: 'url', type: 'str', label: 'Ссылка', maxLen: MAX_RES_URL },
  { name: 'topic', type: 'ref', label: 'Тема', ref: TABLE_TOPICS, maxLen: 64 },
  { name: 'status', type: 'enum', label: 'Статус', required: true, values: RESOURCE_STATUSES },
  { name: 'score', type: 'int', label: 'Оценка', min: 0, max: SCORE_MAX },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_RES_NOTE },
  { name: 'created', type: 'date', label: 'Создано' }
];

/* ---------- даты ---------- */
function pad2(n) { return String(n).padStart(2, '0'); }

function parseDateStrLocal(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < 1900 || y > 2999 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return { y: y, m: mo, d: d };
}

function isValidDateLocal(s) { return !!parseDateStrLocal(s); }

function toDateStrLocal(dt) {
  return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
}

function currentDateStr() { return toDateStrLocal(new Date()); }

function addDaysLocal(isoStr, days) {
  const p = parseDateStrLocal(isoStr);
  if (!p) return null;
  return toDateStrLocal(new Date(p.y, p.m - 1, p.d + days));
}

function daysBetween(a, b) {
  const pa = parseDateStrLocal(a);
  const pb = parseDateStrLocal(b);
  if (!pa || !pb) return 0;
  const da = Date.UTC(pa.y, pa.m - 1, pa.d);
  const db = Date.UTC(pb.y, pb.m - 1, pb.d);
  return Math.round((db - da) / 86400000);
}

function fmtDate(s) {
  const p = parseDateStrLocal(s);
  if (!p) return String(s || '');
  return pad2(p.d) + '.' + pad2(p.m) + '.' + p.y;
}

function plural(n, one, few, many) {
  const a = Math.abs(Number(n) || 0);
  const mod10 = a % 10;
  const mod100 = a % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/* ---------- оценка ---------- */
function scoreToTenths(scoreQuarters) {
  const q = Number(scoreQuarters);
  if (!q) return null;
  return Math.round(q * 2.5) / 10;
}

function scoreLabel(scoreQuarters) {
  const q = Number(scoreQuarters);
  if (!q) return '—';
  const v = scoreToTenths(q);
  return String(v.toFixed(2)).replace('.', ',').replace(/,00$/, '');
}

function computeScoreAnswer(ansMap) {
  let sum = 0;
  let weight = 0;
  for (let i = 0; i < SCORE_QUESTIONS.length; i++) {
    const q = SCORE_QUESTIONS[i];
    const v = ansMap[q.id];
    if (v == null || v === SCORE_NA) continue;
    sum += Number(v) * q.weight;
    weight += q.weight;
  }
  if (weight <= 0) return null;
  return Math.round(sum / weight);
}

/* ---------- инфраструктура ---------- */
function refreshViews() {
  if (!plugin || !plugin.app) return;
  try {
    const ws = plugin.app.workspace;
    if (ws && typeof ws.getLeavesOfType === 'function') {
      ws.getLeavesOfType('kairos-main').forEach(function (leaf) {
        if (leaf && leaf.view && typeof leaf.view.rebuild === 'function') {
          try { leaf.view.rebuild(); } catch (e) {}
        }
      });
    }
  } catch (e) {}
}

function registerTables() {
  if (!storage || typeof storage.defineTable !== 'function') return;
  try {
    storage.defineTable({ name: TABLE_TOPICS, title: 'Темы знаний', folder: FOLDER_TOPICS, idPrefix: 'kt', version: 1, history: {}, columns: TOPIC_COLUMNS });
    storage.defineTable({ name: TABLE_NOTES, title: 'Заметки', folder: FOLDER_NOTES, idPrefix: 'kn', version: 1, history: {}, columns: NOTE_COLUMNS });
    storage.defineTable({ name: TABLE_QUOTES, title: 'Цитаты', folder: FOLDER_QUOTES, idPrefix: 'kq', version: 1, history: {}, columns: QUOTE_COLUMNS });
    storage.defineTable({ name: TABLE_RESOURCES, title: 'Ресурсы', folder: FOLDER_RESOURCES, idPrefix: 'kr', version: 1, history: {}, columns: RESOURCE_COLUMNS });
  } catch (e) {
    console.warn('[Kairos/knowledge] registerTables:', e);
  }
  try {
    if (storage && typeof storage.ensureFolder === 'function') {
      storage.ensureFolder(FOLDER_TOPICS);
      storage.ensureFolder(FOLDER_NOTES);
      storage.ensureFolder(FOLDER_QUOTES);
      storage.ensureFolder(FOLDER_RESOURCES);
      storage.ensureFolder(FOLDER_IMPORT);
    }
  } catch (e) {}
}

function registerUI() {
  if (!views || typeof views.registerSection !== 'function') return;
  try {
    views.registerSection({
      id: 'knowledge',
      group: 'life',
      title: 'Знания',
      subtitle: 'Заметки, темы, цитаты, ресурсы',
      icon: 'library',
      render: function (bodyEl) { return renderKnowledge(bodyEl); }
    });
  } catch (e) { console.warn('[Kairos/knowledge] registerUI:', e); }
}

function registerCommand() {
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  try {
    plugin.addCommand({
      id: 'knowledge-selftest',
      name: 'Самотест знаний',
      callback: function () { selfTest().then(function (r) { openReport(r); }); }
    });
  } catch (e) {}
  try {
    plugin.addCommand({
      id: 'knowledge-note',
      name: 'Новая заметка',
      callback: function () { openNoteModal(null); }
    });
  } catch (e) {}
  try {
    plugin.addCommand({
      id: 'knowledge-resource',
      name: 'Новый ресурс',
      callback: function () { openResourceModal(null); }
    });
  } catch (e) {}
  try {
    plugin.addCommand({
      id: 'knowledge-templates',
      name: 'Создать шаблоны импорта',
      callback: function () { createImportTemplates().then(function (r) { showTemplatesResult(r); }); }
    });
  } catch (e) {}
}

function init(boundPlugin) {
  bound = boundPlugin;
  plugin = boundPlugin;
  try {
    const m = (bound && bound.pg && bound.pg.modules) ? bound.pg.modules : null;
    function get(name) {
      if (!m) return null;
      if (typeof m.get === 'function') return m.get(name) || null;
      return m[name] || null;
    }
    storage = get('storage');
    ui = get('ui');
    views = get('views');
  } catch (e) { console.warn('[Kairos/knowledge] init:', e); }
  try { registerTables(); } catch (e) {}
  try { registerUI(); } catch (e) {}
  try { registerCommand(); } catch (e) {}
}

function dispose() { /* нет фоновых таймеров */ }

/* ---------- чтение таблиц ---------- */
async function listTopics() {
  if (!storage) return [];
  try { return (await storage.open(TABLE_TOPICS, CANONICAL_YEAR)).all(); }
  catch (e) { return []; }
}

async function listNotes() {
  if (!storage) return [];
  try { return (await storage.open(TABLE_NOTES, CANONICAL_YEAR)).all(); }
  catch (e) { return []; }
}

async function getNote(id) {
  if (!storage || !id) return null;
  try { return (await storage.open(TABLE_NOTES, CANONICAL_YEAR)).get(id) || null; }
  catch (e) { return null; }
}

async function listQuotes() {
  if (!storage) return [];
  try { return (await storage.open(TABLE_QUOTES, CANONICAL_YEAR)).all(); }
  catch (e) { return []; }
}

async function listResources() {
  if (!storage) return [];
  try { return (await storage.open(TABLE_RESOURCES, CANONICAL_YEAR)).all(); }
  catch (e) { return []; }
}

async function getResource(id) {
  if (!storage || !id) return null;
  try { return (await storage.open(TABLE_RESOURCES, CANONICAL_YEAR)).get(id) || null; }
  catch (e) { return null; }
}

function topicNameMap(topics) {
  const m = {};
  for (let i = 0; i < topics.length; i++) m[topics[i].id] = String(topics[i].name || '');
  return m;
}

function topicName(topics, id) {
  if (!id) return '—';
  const m = topicNameMap(topics);
  return m[id] || '(нет темы)';
}

function noteUniqueTitle(list, title, skipId) {
  const key = String(title || '').trim().toLowerCase();
  for (let i = 0; i < list.length; i++) {
    if (skipId && list[i].id === skipId) continue;
    if (String(list[i].title || '').trim().toLowerCase() === key) return false;
  }
  return true;
}

/* ---------- тело заметки ---------- */
async function readNoteBody(id) {
  if (!plugin || !plugin.app) return '';
  try {
    const adapter = plugin.app.vault.adapter;
    const p = FOLDER_NOTES + '/' + id + '.md';
    if (await adapter.exists(p)) return await adapter.read(p);
  } catch (e) { console.warn('[Kairos/knowledge] readNoteBody:', e); }
  return '';
}

async function writeNoteBody(id, body) {
  if (!plugin || !plugin.app) return false;
  try {
    const adapter = plugin.app.vault.adapter;
    if (storage && typeof storage.ensureFolder === 'function') storage.ensureFolder(FOLDER_NOTES);
    await adapter.write(FOLDER_NOTES + '/' + id + '.md', body);
    return true;
  } catch (e) { console.warn('[Kairos/knowledge] writeNoteBody:', e); return false; }
}

async function deleteNoteBody(id) {
  if (!plugin || !plugin.app) return false;
  try {
    const adapter = plugin.app.vault.adapter;
    const p = FOLDER_NOTES + '/' + id + '.md';
    if (await adapter.exists(p)) await adapter.remove(p);
    return true;
  } catch (e) { return false; }
}

/* ---------- CRUD ---------- */
function validateTopic(p) {
  const errors = [];
  const name = String(p.name || '').trim();
  if (!name) errors.push('Название темы обязательно.');
  else if (name.length > MAX_TOPIC_NAME) errors.push('Название длиннее ' + MAX_TOPIC_NAME + ' символов.');
  if (p.description && String(p.description).length > MAX_TOPIC_DESC) errors.push('Описание длиннее ' + MAX_TOPIC_DESC + ' символов.');
  return errors;
}

function validateNote(p) {
  const errors = [];
  const title = String(p.title || '').trim();
  if (!title) errors.push('Заголовок обязателен.');
  else if (title.length > MAX_TITLE) errors.push('Заголовок длиннее ' + MAX_TITLE + ' символов.');
  if (p.tags && String(p.tags).length > MAX_TAGS) errors.push('Теги длиннее ' + MAX_TAGS + ' символов.');
  if (p.body && String(p.body).length > 50000) errors.push('Тело заметки длиннее 50 000 символов.');
  return errors;
}

function validateQuote(p) {
  const errors = [];
  const text = String(p.text || '').trim();
  if (!text) errors.push('Текст цитаты обязателен.');
  else if (text.length > MAX_QUOTE_TEXT) errors.push('Текст длиннее ' + MAX_QUOTE_TEXT + ' символов.');
  if (p.author && String(p.author).length > MAX_QUOTE_AUTHOR) errors.push('Автор длиннее ' + MAX_QUOTE_AUTHOR + ' символов.');
  if (p.source && String(p.source).length > MAX_QUOTE_SOURCE) errors.push('Источник длиннее ' + MAX_QUOTE_SOURCE + ' символов.');
  return errors;
}

function validateResource(p) {
  const errors = [];
  const title = String(p.title || '').trim();
  if (!title) errors.push('Название обязательно.');
  else if (title.length > MAX_TITLE) errors.push('Название длиннее ' + MAX_TITLE + ' символов.');
  if (!p.type || RESOURCE_TYPES.indexOf(p.type) < 0) errors.push('Неизвестный тип ресурса.');
  if (p.status && RESOURCE_STATUSES.indexOf(p.status) < 0) errors.push('Неизвестный статус.');
  if (p.url && String(p.url).length > MAX_RES_URL) errors.push('Ссылка длиннее ' + MAX_RES_URL + ' символов.');
  if (p.note && String(p.note).length > MAX_RES_NOTE) errors.push('Заметка длиннее ' + MAX_RES_NOTE + ' символов.');
  if (p.score != null && p.score !== '') {
    const n = Number(p.score);
    if (!(n >= 0 && n <= SCORE_MAX)) errors.push('Оценка вне допустимого диапазона.');
  }
  return errors;
}

async function addTopic(raw) {
  if (!storage) throw new Error('Хранилище недоступно.');
  const errors = validateTopic(raw);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const t = await storage.open(TABLE_TOPICS, CANONICAL_YEAR);
  return t.add({ name: String(raw.name || '').trim(), description: raw.description || '', created: currentDateStr() });
}

async function updateTopic(id, patch) {
  if (!storage || !id) throw new Error('Хранилище недоступно.');
  const errors = validateTopic(patch);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const t = await storage.open(TABLE_TOPICS, CANONICAL_YEAR);
  return t.update(id, { name: String(patch.name || '').trim(), description: patch.description || '' });
}

async function deleteTopic(id) {
  if (!storage || !id) throw new Error('Хранилище недоступно.');
  const notes = await listNotes();
  const quotes = await listQuotes();
  const res = await listResources();
  const usedInNotes = notes.filter(function (n) { return n.topic === id; }).length;
  const usedInQuotes = quotes.filter(function (q) { return q.topic === id; }).length;
  const usedInRes = res.filter(function (r) { return r.topic === id; }).length;
  const total = usedInNotes + usedInQuotes + usedInRes;
  if (total > 0) {
    const e = new Error('Тема используется в ' + total + ' записях. Удаление невозможно.');
    e.errors = [e.message]; throw e;
  }
  const t = await storage.open(TABLE_TOPICS, CANONICAL_YEAR);
  t.remove(id);
  return true;
}

async function addNote(raw) {
  if (!storage) throw new Error('Хранилище недоступно.');
  const errors = validateNote(raw);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const all = await listNotes();
  if (!noteUniqueTitle(all, raw.title, null)) {
    const e = new Error('Заголовок «' + String(raw.title || '').trim() + '» уже есть.');
    e.errors = [e.message]; throw e;
  }
  const today = currentDateStr();
  const t = await storage.open(TABLE_NOTES, CANONICAL_YEAR);
  const rec = t.add({
    title: String(raw.title || '').trim(),
    topic: raw.topic || '',
    tags: raw.tags || '',
    created: today,
    updated: today
  });
  const okBody = await writeNoteBody(rec.id, String(raw.body || ''));
  if (!okBody) {
    try { const t2 = await storage.open(TABLE_NOTES, CANONICAL_YEAR); t2.remove(rec.id); } catch (e2) {}
    const e = new Error('Не удалось записать тело заметки на диск.'); e.errors = [e.message]; throw e;
  }
  return rec;
}

async function updateNote(id, patch) {
  if (!storage || !id) throw new Error('Хранилище недоступно.');
  const errors = validateNote(patch);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const all = await listNotes();
  if (!noteUniqueTitle(all, patch.title, id)) {
    const e = new Error('Заголовок «' + String(patch.title || '').trim() + '» уже есть.');
    e.errors = [e.message]; throw e;
  }
  const t = await storage.open(TABLE_NOTES, CANONICAL_YEAR);
  t.update(id, {
    title: String(patch.title || '').trim(),
    topic: patch.topic || '',
    tags: patch.tags || '',
    updated: currentDateStr()
  });
  if (patch.body != null) await writeNoteBody(id, String(patch.body || ''));
  return true;
}

async function deleteNote(id) {
  if (!storage || !id) return false;
  try {
    const t = await storage.open(TABLE_NOTES, CANONICAL_YEAR);
    t.remove(id);
    await deleteNoteBody(id);
    return true;
  } catch (e) { return false; }
}

async function addQuote(raw) {
  if (!storage) throw new Error('Хранилище недоступно.');
  const errors = validateQuote(raw);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const t = await storage.open(TABLE_QUOTES, CANONICAL_YEAR);
  return t.add({
    text: String(raw.text || '').trim(),
    author: raw.author || '',
    source: raw.source || '',
    topic: raw.topic || '',
    created: currentDateStr()
  });
}

async function updateQuote(id, patch) {
  if (!storage || !id) throw new Error('Хранилище недоступно.');
  const errors = validateQuote(patch);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const t = await storage.open(TABLE_QUOTES, CANONICAL_YEAR);
  return t.update(id, {
    text: String(patch.text || '').trim(),
    author: patch.author || '',
    source: patch.source || '',
    topic: patch.topic || ''
  });
}

async function deleteQuote(id) {
  if (!storage || !id) return false;
  try {
    const t = await storage.open(TABLE_QUOTES, CANONICAL_YEAR);
    t.remove(id);
    return true;
  } catch (e) { return false; }
}

async function addResource(raw) {
  if (!storage) throw new Error('Хранилище недоступно.');
  const errors = validateResource(raw);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const t = await storage.open(TABLE_RESOURCES, CANONICAL_YEAR);
  return t.add({
    title: String(raw.title || '').trim(),
    type: raw.type || 'book',
    author: raw.author || '',
    url: raw.url || '',
    topic: raw.topic || '',
    status: raw.status || 'want',
    score: raw.score != null && raw.score !== '' ? Number(raw.score) : 0,
    note: raw.note || '',
    created: currentDateStr()
  });
}

async function updateResource(id, patch) {
  if (!storage || !id) throw new Error('Хранилище недоступно.');
  const errors = validateResource(patch);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const t = await storage.open(TABLE_RESOURCES, CANONICAL_YEAR);
  return t.update(id, {
    title: String(patch.title || '').trim(),
    type: patch.type || 'book',
    author: patch.author || '',
    url: patch.url || '',
    topic: patch.topic || '',
    status: patch.status || 'want',
    score: patch.score != null && patch.score !== '' ? Number(patch.score) : 0,
    note: patch.note || ''
  });
}

async function updateResourceStatus(id, status) {
  if (!storage || !id) throw new Error('Хранилище недоступно.');
  if (RESOURCE_STATUSES.indexOf(status) < 0) throw new Error('Неизвестный статус.');
  const t = await storage.open(TABLE_RESOURCES, CANONICAL_YEAR);
  return t.update(id, { status: status });
}

async function updateResourceScore(id, scoreQuarters) {
  if (!storage || !id) throw new Error('Хранилище недоступно.');
  const t = await storage.open(TABLE_RESOURCES, CANONICAL_YEAR);
  return t.update(id, { score: Number(scoreQuarters) || 0 });
}

async function deleteResource(id) {
  if (!storage || !id) return false;
  try {
    const t = await storage.open(TABLE_RESOURCES, CANONICAL_YEAR);
    t.remove(id);
    return true;
  } catch (e) { return false; }
}

/* ---------- шаблоны Web Clipper ---------- */
function templateTexts() {
  return {
    'Кинопоиск.md': '@@title\n@@author\n@@url\n@@year\n@@rating\n\n# {{title}}\n\n**Год:** {{year}}\n**Рейтинг:** {{rating}}\n**Ссылка:** {{url}}\n\n## Заметка\n',
    'YouTube.md': '@@title\n@@channel\n@@url\n@@published\n\n# {{title}}\n\n**Канал:** {{channel}}\n**Опубликовано:** {{published}}\n**Ссылка:** {{url}}\n\n## Заметка\n',
    'КиберЛенинка.md': '@@title\n@@authors\n@@journal\n@@year\n@@url\n\n# {{title}}\n\n**Авторы:** {{authors}}\n**Журнал:** {{journal}}, {{year}}\n**Ссылка:** {{url}}\n\n## Заметка\n',
    'Яндекс Книги.md': '@@title\n@@author\n@@url\n@@rating\n\n# {{title}}\n\n**Автор:** {{author}}\n**Рейтинг:** {{rating}}\n**Ссылка:** {{url}}\n\n## Конспект\n'
  };
}

async function createImportTemplates() {
  if (!plugin || !plugin.app) return { ok: false, created: 0, templateCount: 0 };
  const tpl = templateTexts();
  const names = Object.keys(tpl);
  let created = 0;
  try {
    const adapter = plugin.app.vault.adapter;
    if (storage && typeof storage.ensureFolder === 'function') storage.ensureFolder(FOLDER_IMPORT);
    for (let i = 0; i < names.length; i++) {
      const p = FOLDER_IMPORT + '/' + names[i];
      const exists = await adapter.exists(p);
      if (!exists) {
        await adapter.write(p, tpl[names[i]]);
        created++;
      }
    }
    return { ok: true, created: created, templateCount: names.length };
  } catch (e) {
    console.warn('[Kairos/knowledge] createImportTemplates:', e);
    return { ok: false, error: String((e && e.message) || e), created: created, templateCount: names.length };
  }
}

function showTemplatesResult(r) {
  if (!ui || typeof ui.openModal !== 'function') return;
  ui.openModal({
    title: 'Шаблоны импорта',
    width: 520,
    content: function (body) {
      body.appendChild(ui.h('div', {
        class: 'kai-muted',
        text: 'Готово. Файлы лежат в папке «' + FOLDER_IMPORT + '». Откройте их в Web Clipper как шаблоны для Кинопоиска, YouTube, КиберЛенинки и Яндекс Книг.'
      }));
      body.appendChild(ui.h('div', { class: 'kai-mt', text: 'Создано файлов: ' + r.created + ' из ' + r.templateCount + '.' }));
    },
    buttons: [{ label: 'Закрыть', kind: 'primary' }]
  });
}

/* ---------- поля ---------- */
function fieldInput(label, value, type) {
  const inp = ui.h('input', { class: 'kai-input', type: type || 'text' });
  inp.value = value == null ? '' : String(value);
  return inp;
}

function fieldTextarea(label, value, rows) {
  const ta = ui.h('textarea', { class: 'kai-textarea', rows: String(rows || 3) });
  ta.value = value == null ? '' : String(value);
  return ta;
}

function fieldSelect(label, values, labels, current) {
  const sel = ui.h('select', { class: 'kai-input' });
  const cur = current || values[0];
  values.forEach(function (v) {
    const o = ui.h('option', { value: v, text: labels[v] || v });
    if (v === cur) o.selected = true;
    sel.appendChild(o);
  });
  return sel;
}

function fieldTopicSelect(label, topics, current) {
  const sel = ui.h('select', { class: 'kai-input' });
  const o0 = ui.h('option', { value: '', text: '— без темы —' });
  if (!current) o0.selected = true;
  sel.appendChild(o0);
  topics.forEach(function (t) {
    const o = ui.h('option', { value: t.id, text: String(t.name || '') });
    if (t.id === current) o.selected = true;
    sel.appendChild(o);
  });
  return sel;
}

function wrapField(label, input, full) {
  const w = ui.h('div', { class: 'kai-field' + (full ? ' kai-span-2' : '') });
  w.appendChild(ui.h('label', { class: 'kai-field-label', text: label }));
  w.appendChild(input);
  return w;
}

/* ---------- модалки: темы ---------- */
function openTopicModal(existing) {
  if (!ui || typeof ui.openModal !== 'function') return;
  const isEdit = !!(existing && existing.id);
  let saveFn = null;
  ui.openModal({
    title: isEdit ? 'Изменить тему' : 'Новая тема',
    width: 520,
    content: function (body, close) {
      const nameInput = fieldInput('Название', isEdit ? existing.name : '');
      const descInput = fieldTextarea('Описание', isEdit ? existing.description : '', 3);
      const form = ui.h('div', { class: 'kai-form-grid' });
      form.appendChild(wrapField('Название', nameInput, true));
      form.appendChild(wrapField('Описание', descInput, true));
      body.appendChild(form);
      if (isEdit) {
        body.appendChild(ui.h('div', { class: 'kai-row kai-mt', style: { paddingTop: '8px', borderTop: '1px solid var(--kai-line-1)' } },
          ui.button('Удалить тему', { kind: 'danger', small: true, onClick: function () {
            if (!confirm('Удалить эту тему?')) return;
            deleteTopic(existing.id).then(function () { close(); refreshViews(); })
              .catch(function (e) { try { alert(e.message); } catch (er) {} });
          } })
        ));
      }
      saveFn = async function () {
        const payload = { name: nameInput.value, description: descInput.value };
        try {
          if (isEdit) await updateTopic(existing.id, payload);
          else await addTopic(payload);
          close(); refreshViews(); return true;
        } catch (e) {
          const msg = (e && e.errors && e.errors.length) ? e.errors.join('\n') : String((e && e.message) || e);
          try { alert(msg); } catch (er) {}
          return false;
        }
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: isEdit ? 'Сохранить' : 'Добавить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

/* ---------- модалки: заметки ---------- */
function openNoteModal(existing) {
  if (!ui || typeof ui.openModal !== 'function') return;
  const isEdit = !!(existing && existing.id);
  Promise.all([listTopics(), isEdit ? readNoteBody(existing.id) : Promise.resolve('')])
    .then(function (arr) {
      const topics = arr[0];
      const bodyText = arr[1];
      let saveFn = null;
      ui.openModal({
        title: isEdit ? 'Изменить заметку' : 'Новая заметка',
        width: 760,
        content: function (body, close) {
          const titleInput = fieldInput('Заголовок', isEdit ? existing.title : '');
          const topicSelect = fieldTopicSelect('Тема', topics, isEdit ? existing.topic : '');
          const tagsInput = fieldInput('Теги (через запятую)', isEdit ? (existing.tags || '') : '');
          const bodyArea = fieldTextarea('Тело заметки', bodyText, 14);
          bodyArea.style.fontFamily = 'var(--kai-font)';
          bodyArea.style.minHeight = '240px';

          const form = ui.h('div', { class: 'kai-form-grid' });
          form.appendChild(wrapField('Заголовок', titleInput));
          form.appendChild(wrapField('Тема', topicSelect));
          form.appendChild(wrapField('Теги', tagsInput, true));
          form.appendChild(wrapField('Тело заметки', bodyArea, true));
          body.appendChild(form);

          if (isEdit) {
            body.appendChild(ui.h('div', { class: 'kai-row kai-mt', style: { paddingTop: '8px', borderTop: '1px solid var(--kai-line-1)', justifyContent: 'space-between' } },
              ui.button('Удалить заметку', { kind: 'danger', small: true, onClick: function () {
                if (!confirm('Удалить эту заметку?')) return;
                deleteNote(existing.id).then(function () { close(); refreshViews(); })
                  .catch(function (e) { try { alert(e.message); } catch (er) {} });
              } }),
              ui.button('Новая тема', { kind: 'ghost', small: true, onClick: function () { openTopicModal(null); } })
            ));
          }

          saveFn = async function () {
            const payload = {
              title: titleInput.value,
              topic: topicSelect.value,
              tags: tagsInput.value,
              body: bodyArea.value
            };
            try {
              if (isEdit) await updateNote(existing.id, payload);
              else await addNote(payload);
              close(); refreshViews(); return true;
            } catch (e) {
              const msg = (e && e.errors && e.errors.length) ? e.errors.join('\n') : String((e && e.message) || e);
              try { alert(msg); } catch (er) {}
              return false;
            }
          };
        },
        buttons: [
          { label: 'Отмена', kind: 'ghost' },
          { label: isEdit ? 'Сохранить' : 'Создать', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
        ]
      });
    })
    .catch(function (e) { try { alert('Ошибка: ' + String((e && e.message) || e)); } catch (er) {} });
}

function openNoteView(note, topics) {
  if (!ui || typeof ui.openModal !== 'function' || !note) return;
  const tn = topicName(topics || [], note.topic);
  readNoteBody(note.id).then(function (bodyText) {
    ui.openModal({
      title: String(note.title || 'Заметка'),
      width: 720,
      content: function (body, close) {
        body.appendChild(ui.h('div', { class: 'kai-row', style: { marginBottom: '8px' } },
          ui.chip(tn, { tone: 'info' }),
          note.tags ? ui.chip(String(note.tags), { tone: 'warn' }) : null,
          note.updated ? ui.chip('Обновлено ' + fmtDate(note.updated), { tone: 'ok' }) : null
        ));
        body.appendChild(ui.h('div', { class: 'kai-muted', style: { fontSize: '12px', marginBottom: '8px' }, text: 'Тело заметки хранится в ' + FOLDER_NOTES + '/' + note.id + '.md' }));
        const bodyEl = ui.h('div', { style: { whiteSpace: 'pre-wrap', fontSize: '14px', lineHeight: '1.6', color: 'var(--kai-text-1)' } });
        bodyEl.textContent = String(bodyText || 'Заметка пуста. Нажмите «Редактировать», чтобы добавить содержимое.');
        body.appendChild(bodyEl);
        body.appendChild(ui.h('div', { class: 'kai-row kai-mt' },
          ui.button('Редактировать', { kind: 'primary', onClick: function () { close(); openNoteModal(note); } })
        ));
      },
      buttons: [{ label: 'Закрыть', kind: 'ghost' }]
    });
  });
}

/* ---------- модалки: цитаты ---------- */
function openQuoteModal(existing) {
  if (!ui || typeof ui.openModal !== 'function') return;
  const isEdit = !!(existing && existing.id);
  listTopics().then(function (topics) {
    let saveFn = null;
    ui.openModal({
      title: isEdit ? 'Изменить цитату' : 'Новая цитата',
      width: 620,
      content: function (body, close) {
        const textInput = fieldTextarea('Текст цитаты', isEdit ? existing.text : '', 4);
        const authorInput = fieldInput('Автор', isEdit ? existing.author : '');
        const sourceInput = fieldInput('Источник', isEdit ? existing.source : '');
        const topicSelect = fieldTopicSelect('Тема', topics, isEdit ? existing.topic : '');

        const form = ui.h('div', { class: 'kai-form-grid' });
        form.appendChild(wrapField('Цитата', textInput, true));
        form.appendChild(wrapField('Автор', authorInput));
        form.appendChild(wrapField('Источник', sourceInput));
        form.appendChild(wrapField('Тема', topicSelect, true));
        body.appendChild(form);

        if (isEdit) {
          body.appendChild(ui.h('div', { class: 'kai-row kai-mt', style: { paddingTop: '8px', borderTop: '1px solid var(--kai-line-1)' } },
            ui.button('Удалить цитату', { kind: 'danger', small: true, onClick: function () {
              if (!confirm('Удалить эту цитату?')) return;
              deleteQuote(existing.id).then(function () { close(); refreshViews(); })
                .catch(function (e) { try { alert(e.message); } catch (er) {} });
            } })
          ));
        }

        saveFn = async function () {
          const payload = { text: textInput.value, author: authorInput.value, source: sourceInput.value, topic: topicSelect.value };
          try {
            if (isEdit) await updateQuote(existing.id, payload);
            else await addQuote(payload);
            close(); refreshViews(); return true;
          } catch (e) {
            const msg = (e && e.errors && e.errors.length) ? e.errors.join('\n') : String((e && e.message) || e);
            try { alert(msg); } catch (er) {}
            return false;
          }
        };
      },
      buttons: [
        { label: 'Отмена', kind: 'ghost' },
        { label: isEdit ? 'Сохранить' : 'Добавить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
      ]
    });
  }).catch(function (e) { try { alert('Ошибка: ' + String((e && e.message) || e)); } catch (er) {} });
}

/* ---------- модалки: ресурсы ---------- */
function openResourceModal(existing) {
  if (!ui || typeof ui.openModal !== 'function') return;
  const isEdit = !!(existing && existing.id);
  listTopics().then(function (topics) {
    let saveFn = null;
    ui.openModal({
      title: isEdit ? 'Изменить ресурс' : 'Новый ресурс',
      width: 720,
      content: function (body, close) {
        const titleInput = fieldInput('Название', isEdit ? existing.title : '');
        const typeSelect = fieldSelect('Тип', RESOURCE_TYPES, RESOURCE_TYPE_NAMES, isEdit ? existing.type : 'book');
        const authorInput = fieldInput('Автор', isEdit ? existing.author : '');
        const statusSelect = fieldSelect('Статус', RESOURCE_STATUSES, RESOURCE_STATUS_NAMES, isEdit ? existing.status : 'want');
        const urlInput = fieldInput('Ссылка (URL)', isEdit ? existing.url : '');
        const topicSelect = fieldTopicSelect('Тема', topics, isEdit ? existing.topic : '');
        const noteInput = fieldTextarea('Заметка', isEdit ? existing.note : '', 3);

        const form = ui.h('div', { class: 'kai-form-grid' });
        form.appendChild(wrapField('Название', titleInput, true));
        form.appendChild(wrapField('Тип', typeSelect));
        form.appendChild(wrapField('Статус', statusSelect));
        form.appendChild(wrapField('Автор', authorInput));
        form.appendChild(wrapField('Тема', topicSelect));
        form.appendChild(wrapField('Ссылка', urlInput, true));
        form.appendChild(wrapField('Заметка', noteInput, true));
        body.appendChild(form);

        if (isEdit) {
          body.appendChild(ui.h('div', { class: 'kai-row kai-mt', style: { paddingTop: '8px', borderTop: '1px solid var(--kai-line-1)', justifyContent: 'space-between' } },
            ui.button('Удалить ресурс', { kind: 'danger', small: true, onClick: function () {
              if (!confirm('Удалить этот ресурс?')) return;
              deleteResource(existing.id).then(function () { close(); refreshViews(); })
                .catch(function (e) { try { alert(e.message); } catch (er) {} });
            } }),
            ui.button('Оценить по анкете', { kind: 'secondary', small: true, onClick: function () { close(); openScoreModal(existing); } })
          ));
        }

        saveFn = async function () {
          const payload = {
            title: titleInput.value,
            type: typeSelect.value,
            author: authorInput.value,
            status: statusSelect.value,
            url: urlInput.value,
            topic: topicSelect.value,
            note: noteInput.value
          };
          try {
            if (isEdit) await updateResource(existing.id, payload);
            else await addResource(payload);
            close(); refreshViews(); return true;
          } catch (e) {
            const msg = (e && e.errors && e.errors.length) ? e.errors.join('\n') : String((e && e.message) || e);
            try { alert(msg); } catch (er) {}
            return false;
          }
        };
      },
      buttons: [
        { label: 'Отмена', kind: 'ghost' },
        { label: isEdit ? 'Сохранить' : 'Добавить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
      ]
    });
  }).catch(function (e) { try { alert('Ошибка: ' + String((e && e.message) || e)); } catch (er) {} });
}

function openScoreModal(resource) {
  if (!ui || typeof ui.openModal !== 'function' || !resource) return;
  const answers = {};
  let saveFn = null;
  ui.openModal({
    title: 'Оценка: ' + String(resource.title || ''),
    width: 620,
    content: function (body, close) {
      body.appendChild(ui.h('div', { class: 'kai-muted', style: { marginBottom: '10px' }, text: 'Анкета из шести вопросов. Шкала: 1 · 3,25 · 5,5 · 7,75 · 10. Первый вопрос учитывается с двойным весом. «Не применимо» не идёт в расчёт.' }));

      SCORE_QUESTIONS.forEach(function (q) {
        const block = ui.h('div', { style: { marginBottom: '12px' } });
        block.appendChild(ui.h('div', { style: { fontSize: '13px', fontWeight: '600', marginBottom: '6px', color: 'var(--kai-text-1)' }, text: q.text + (q.weight === 2 ? ' (В1 ×2)' : '') }));
        const sel = ui.h('select', { class: 'kai-input' });
        const na = ui.h('option', { value: '0', text: 'Не применимо' });
        na.selected = true;
        sel.appendChild(na);
        SCORE_OPTIONS.forEach(function (o) {
          sel.appendChild(ui.h('option', { value: String(o.value), text: o.label }));
        });
        sel.addEventListener('change', function () { answers[q.id] = Number(sel.value); });
        answers[q.id] = 0;
        block.appendChild(sel);
        body.appendChild(block);
      });

      const resultLine = ui.h('div', { class: 'kai-muted kai-mt', text: 'Итог появится после сохранения.' });
      body.appendChild(resultLine);

      saveFn = async function () {
        const q = computeScoreAnswer(answers);
        try {
          await updateResourceScore(resource.id, q == null ? 0 : q);
          close(); refreshViews(); return true;
        } catch (e) {
          try { alert(String((e && e.message) || e)); } catch (er) {}
          return false;
        }
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить оценку', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openResourcesTable() {
  if (!ui || typeof ui.openModal !== 'function') return;
  Promise.all([listResources(), listTopics()]).then(function (arr) {
    const resources = arr[0];
    const topics = arr[1];
    resources.sort(function (a, b) {
      if (a.status !== b.status) return a.status === 'want' ? 1 : (b.status === 'want' ? -1 : 0);
      return String(a.title || '').localeCompare(String(b.title || ''), 'ru');
    });
    ui.openModal({
      title: 'Все ресурсы',
      width: 800,
      content: function (body, close) {
        if (!resources.length) {
          body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Ресурсов нет.' }));
          return;
        }
        const tbl = ui.h('table', { class: 'kai-table' });
        const thead = ui.h('thead', {});
        const trh = ui.h('tr', {});
        ['Название', 'Тип', 'Тема', 'Статус', 'Оценка', ''].forEach(function (h) { trh.appendChild(ui.h('th', { text: h })); });
        thead.appendChild(trh);
        tbl.appendChild(thead);
        const tbody = ui.h('tbody', {});
        resources.forEach(function (r) {
          const tr = ui.h('tr', {});
          tr.appendChild(ui.h('td', { text: String(r.title || '') }));
          tr.appendChild(ui.h('td', { text: RESOURCE_TYPE_NAMES[r.type] || r.type || '' }));
          tr.appendChild(ui.h('td', { text: topicName(topics, r.topic) }));
          tr.appendChild(ui.h('td', { text: RESOURCE_STATUS_NAMES[r.status] || r.status || '' }));
          tr.appendChild(ui.h('td', { text: scoreLabel(r.score) }));
          const td = ui.h('td', {});
          td.appendChild(ui.button('Изменить', { kind: 'ghost', small: true, onClick: function () { close(); openResourceModal(r); } }));
          tr.appendChild(td);
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        body.appendChild(tbl);
      },
      buttons: [{ label: 'Закрыть', kind: 'ghost' }]
    });
  }).catch(function (e) { try { alert('Ошибка: ' + String((e && e.message) || e)); } catch (er) {} });
}

function openNotesTable() {
  if (!ui || typeof ui.openModal !== 'function') return;
  Promise.all([listNotes(), listTopics()]).then(function (arr) {
    const notes = arr[0];
    const topics = arr[1];
    notes.sort(function (a, b) {
      const ad = a.updated || a.created || '';
      const bd = b.updated || b.created || '';
      return ad < bd ? 1 : ad > bd ? -1 : 0;
    });
    ui.openModal({
      title: 'Все заметки',
      width: 800,
      content: function (body, close) {
        if (!notes.length) {
          body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Заметок нет.' }));
          return;
        }
        const tbl = ui.h('table', { class: 'kai-table' });
        const thead = ui.h('thead', {});
        const trh = ui.h('tr', {});
        ['Заголовок', 'Тема', 'Обновлено', ''].forEach(function (h) { trh.appendChild(ui.h('th', { text: h })); });
        thead.appendChild(trh);
        tbl.appendChild(thead);
        const tbody = ui.h('tbody', {});
        notes.forEach(function (n) {
          const tr = ui.h('tr', {});
          tr.appendChild(ui.h('td', { text: String(n.title || '') }));
          tr.appendChild(ui.h('td', { text: topicName(topics, n.topic) }));
          tr.appendChild(ui.h('td', { text: n.updated ? fmtDate(n.updated) : '—' }));
          const td = ui.h('td', {});
          td.appendChild(ui.button('Открыть', { kind: 'ghost', small: true, onClick: function () { close(); openNoteView(n, topics); } }));
          tr.appendChild(td);
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        body.appendChild(tbl);
      },
      buttons: [{ label: 'Закрыть', kind: 'ghost' }]
    });
  }).catch(function (e) { try { alert('Ошибка: ' + String((e && e.message) || e)); } catch (er) {} });
}

/* ---------- карточка ресурса ---------- */
function resourceTile(r, topics) {
  const ico = RESOURCE_TYPE_ICONS[r.type] || 'book';
  const tile = ui.h('div', { class: 'kai-resource', role: 'button', tabIndex: 0 });
  const head = ui.h('div', { class: 'kai-resource-head' });
  head.appendChild(ui.h('div', { class: 'kai-resource-ico' }, ui.icon(ico, 18)));
  head.appendChild(ui.h('div', { style: { flex: '1 1 auto', minWidth: '0' } },
    ui.h('div', { class: 'kai-resource-title', text: String(r.title || '') }),
    ui.h('div', { class: 'kai-resource-meta', text: [RESOURCE_TYPE_NAMES[r.type] || 'Ресурс', topicName(topics, r.topic)].filter(Boolean).join(' · ') })
  ));
  const statusName = RESOURCE_STATUS_NAMES[r.status] || 'Хочу';
  tile.appendChild(head);
  tile.appendChild(ui.h('div', { class: 'kai-resource-foot', text: statusName + (r.score ? ' · оценка ' + scoreLabel(r.score) : '') }));
  tile.addEventListener('click', function () { openResourceModal(r); });
  tile.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openResourceModal(r); }
  });
  return tile;
}

function quoteBlock(q, topics) {
  const card = ui.h('div', { class: 'kai-quote-block' });
  card.appendChild(ui.h('div', { class: 'kai-quote-text', text: '«' + String(q.text || '') + '»' }));
  const metaParts = [];
  if (q.author) metaParts.push(q.author);
  if (q.source) metaParts.push(q.source);
  if (q.topic) metaParts.push(topicName(topics, q.topic));
  if (metaParts.length) card.appendChild(ui.h('div', { class: 'kai-quote-meta', text: metaParts.join(' · ') }));
  card.addEventListener('click', function () { openQuoteModal(q); });
  return card;
}

/* ---------- хитмап 90 дней ---------- */
function activityHeatmap(notes, quotes, resources, todayStr) {
  const map = {};
  function bump(s) { if (s) map[s] = (map[s] || 0) + 1; }
  notes.forEach(function (n) { bump(n.created); });
  quotes.forEach(function (q) { bump(q.created); });
  resources.forEach(function (r) { bump(r.created); });
  const cells = [];
  const start = addDaysLocal(todayStr, -89);
  for (let i = 0; i < 90; i++) {
    const d = addDaysLocal(start, i);
    cells.push({ date: d, count: map[d] || 0, today: d === todayStr });
  }
  return cells;
}

function escapeXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function heat90Svg(cells, opts) {
  const o = opts || {};
  const cell = o.cell || 14;
  const gap = o.gap || 3;
  const cols = 15;
  const max = cells.reduce(function (a, c) { return c.count > a ? c.count : a; }, 0);
  const w = cols * cell + (cols - 1) * gap;
  const h = Math.ceil(cells.length / cols) * cell + Math.ceil(cells.length / cols) * gap - gap;
  const parts = [];
  parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" class="kai-svg-heat90">');
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const col = Math.floor(i / 6);
    const row = i % 6;
    const x = col * (cell + gap);
    const y = row * (cell + gap);
    let fill = 'var(--kai-bg-3)';
    if (c.count > 0) {
      if (max <= 1) fill = 'rgba(var(--kai-accent-rgb), .30)';
      else if (c.count === 1) fill = 'rgba(var(--kai-accent-rgb), .35)';
      else if (c.count <= Math.ceil(max / 2)) fill = 'rgba(var(--kai-accent-rgb), .60)';
      else fill = 'var(--kai-accent)';
    }
    const stroke = c.today ? 'var(--kai-text-1)' : 'none';
    const sw = c.today ? '1.2' : '0';
    const title = escapeXml(fmtDate(c.date) + ' · ' + (c.count ? c.count + ' ' + plural(c.count, 'запись', 'записи', 'записей') : 'нет записей'));
    parts.push('<rect x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '" rx="2" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"><title>' + title + '</title></rect>');
  }
  parts.push('</svg>');
  return parts.join('');
}

/* ---------- портал ---------- */
function portal(icon, title, subtitle, status, tone, onClick) {
  const el = ui.h('div', { class: 'kai-portal', role: 'button', tabIndex: 0 });
  const icoWrap = ui.h('div', { class: 'kai-portal-ico', style: tone === 'warn' ? { color: 'var(--kai-warn)' } : (tone === 'ok' ? { color: 'var(--kai-ok)' } : {}) });
  icoWrap.appendChild(ui.icon(icon, 22));
  el.appendChild(icoWrap);
  el.appendChild(ui.h('div', { class: 'kai-portal-title', text: title }));
  el.appendChild(ui.h('div', { class: 'kai-portal-sub', text: subtitle }));
  el.appendChild(ui.h('div', { class: 'kai-portal-status', style: tone === 'warn' ? { color: 'var(--kai-warn)' } : (tone === 'ok' ? { color: 'var(--kai-ok)' } : {}), text: status }));
  el.addEventListener('click', onClick);
  el.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); }
  });
  return el;
}

/* ---------- раздел ---------- */
async function renderKnowledge(bodyEl) {
  if (!bodyEl) return;
  if (!ui) {
    try { bodyEl.appendChild(document.createTextNode('UI недоступен')); } catch (e) {}
    return;
  }
  try { await renderKnowledgeInner(bodyEl); }
  catch (e) {
    console.warn('[Kairos/knowledge] renderKnowledge:', e);
    bodyEl.appendChild(ui.card({ title: 'Ошибка раздела' }, ui.h('div', { class: 'kai-muted', text: String((e && e.message) || e) })));
  }
}

async function renderKnowledgeInner(bodyEl) {
  const topics = await listTopics();
  const notes = await listNotes();
  const quotes = await listQuotes();
  const resources = await listResources();

  const today = currentDateStr();
  const reading = resources.filter(function (r) { return r.status === 'progress'; });
  const done = resources.filter(function (r) { return r.status === 'done'; });
  const want = resources.filter(function (r) { return r.status === 'want'; });

  const notesRecent = notes.slice().sort(function (a, b) {
    const ad = a.updated || a.created || '';
    const bd = b.updated || b.created || '';
    return ad < bd ? 1 : ad > bd ? -1 : 0;
  });

  const hero = ui.h('div', { class: 'kai-hero' },
    ui.h('div', { class: 'kai-hero-text' },
      ui.h('div', { class: 'kai-hero-title', text: 'Знания' }),
      ui.h('div', { class: 'kai-hero-sub', text: 'Заметки, темы, цитаты и ресурсы' }),
      ui.h('div', { class: 'kai-row kai-mt' },
        ui.chip('Заметок: ' + notes.length, { tone: 'info', icon: 'book' }),
        ui.chip('Ресурсов: ' + resources.length, { tone: 'info', icon: 'library' }),
        ui.chip('Прочитано: ' + done.length, { tone: 'ok', icon: 'check' })
      )
    )
  );
  bodyEl.appendChild(hero);

  const portals = ui.h('div', { class: 'kai-portals kai-mt' });
  portals.appendChild(portal('book', 'Заметки', notes.length + ' ' + plural(notes.length, 'заметка', 'заметки', 'заметок'), notesRecent[0] ? 'Последняя: ' + fmtDate(notesRecent[0].updated || notesRecent[0].created || '') : 'Ещё нет', notes.length ? 'ok' : 'warn', function () { openNotesTable(); }));
  portals.appendChild(portal('library', 'Ресурсы', reading.length ? (reading.length + ' в процессе') : 'Ещё нет в процессе', done.length ? 'Прочитано ' + done.length : want.length ? want.length + ' в очереди' : 'Очередь пуста', (reading.length || done.length) ? 'ok' : 'warn', function () { openResourcesTable(); }));
  portals.appendChild(portal('bulb', 'Цитаты', quotes.length + ' ' + plural(quotes.length, 'цитата', 'цитаты', 'цитат'), 'Из книг, речей, разговоров', quotes.length ? 'ok' : 'warn', function () { openQuoteModal(null); }));
  portals.appendChild(portal('sparkle', 'Темы', topics.length + ' ' + plural(topics.length, 'тема', 'темы', 'тем'), 'Группировка по смыслу', topics.length ? 'ok' : 'warn', function () { openTopicModal(null); }));
  bodyEl.appendChild(portals);

  const readingCard = ui.card({
    title: 'Читаю сейчас',
    subtitle: reading.length ? (reading.length + ' ' + plural(reading.length, 'ресурс', 'ресурса', 'ресурсов') + ' в процессе') : 'ничего не в работе',
    icon: 'library',
    class: 'kai-mt',
    actions: ui.button('Новый ресурс', { kind: 'primary', small: true, onClick: function () { openResourceModal(null); } })
  });
  if (!reading.length) {
    readingCard.appendChild(ui.h('div', { class: 'kai-muted', text: 'Поставьте статус «В процессе» у ресурса — он появится здесь.' }));
  } else {
    const grid = ui.h('div', { class: 'kai-resources-grid' });
    reading.forEach(function (r) { grid.appendChild(resourceTile(r, topics)); });
    readingCard.appendChild(grid);
  }
  bodyEl.appendChild(readingCard);

  const notesCard = ui.card({
    title: 'Последние заметки',
    subtitle: notes.length ? (notes.length + ' ' + plural(notes.length, 'заметка', 'заметки', 'заметок') + ' в базе') : 'пока пусто',
    icon: 'book',
    class: 'kai-mt',
    actions: ui.button('Новая заметка', { kind: 'primary', small: true, onClick: function () { openNoteModal(null); } })
  });
  if (!notes.length) {
    notesCard.appendChild(ui.empty({
      icon: 'book',
      title: 'Заметок пока нет',
      text: 'Записывайте идеи, конспекты, выжимки. Тело заметки хранится в обычном .md.',
      action: ui.button('Новая заметка', { kind: 'primary', onClick: function () { openNoteModal(null); } })
    }));
  } else {
    notesRecent.slice(0, 6).forEach(function (n) {
      const row = ui.h('div', { class: 'kai-entry-row' });
      row.appendChild(ui.h('div', { class: 'kai-entry-ico' }, ui.icon('book', 16)));
      row.appendChild(ui.h('div', { style: { flex: '1 1 auto', minWidth: '0' } },
        ui.h('div', { class: 'kai-entry-name', text: String(n.title || '') }),
        ui.h('div', { class: 'kai-entry-preview', text: topicName(topics, n.topic) + (n.tags ? ' · ' + n.tags : '') })
      ));
      row.appendChild(ui.h('div', { class: 'kai-entry-meta', text: n.updated ? fmtDate(n.updated) : '—' }));
      row.addEventListener('click', function () { openNoteView(n, topics); });
      notesCard.appendChild(row);
    });
  }
  bodyEl.appendChild(notesCard);

  const quoteCard = ui.card({
    title: 'Цитаты',
    subtitle: quotes.length ? '' : 'пока пусто',
    icon: 'bulb',
    class: 'kai-mt',
    actions: ui.button('Добавить', { kind: 'ghost', small: true, onClick: function () { openQuoteModal(null); } })
  });
  if (!quotes.length) {
    quoteCard.appendChild(ui.h('div', { class: 'kai-muted', text: 'Цитаты — это мысли других людей, которые помогают вам думать. Добавьте первую.' }));
  } else {
    const grid = ui.h('div', { class: 'kai-quotes-grid' });
    quotes.slice(0, 4).forEach(function (q) { grid.appendChild(quoteBlock(q, topics)); });
    quoteCard.appendChild(grid);
  }
  bodyEl.appendChild(quoteCard);

  const heatCard = ui.card({
    title: 'Активность за 90 дней',
    subtitle: 'заметки, ресурсы и цитаты по датам создания',
    icon: 'sparkle',
    class: 'kai-mt'
  });
  const cells = activityHeatmap(notes, quotes, resources, today);
  const svgHolder = ui.h('div', { class: 'kai-visual-heat90' });
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(heat90Svg(cells, {}), 'image/svg+xml');
    const node = doc.documentElement;
    if (node && node.nodeType === 1) svgHolder.appendChild(document.importNode(node, true));
  } catch (e) {
    try { setMarkup(svgHolder, heat90Svg(cells, {})); } catch (er) {}
  }
  heatCard.appendChild(svgHolder);
  bodyEl.appendChild(heatCard);

  bodyEl.appendChild(ui.h('div', {
    class: 'kai-muted kai-mt',
    style: { fontSize: '12px' },
    text: 'Шаблоны импорта для Web Clipper: Кинопоиск, YouTube, КиберЛенинка, Яндекс Книги. Создаются командой «Создать шаблоны импорта».'
  }));
}

/* ---------- отчёт ---------- */
function openReport(r) {
  if (!ui || typeof ui.openModal !== 'function') return;
  const version = (bound && bound.manifest && bound.manifest.version) ? String(bound.manifest.version) : '—';
  const okCount = r.results.filter(function (x) { return x.ok; }).length;
  ui.openModal({
    title: 'Самотест знаний · версия ' + version,
    width: 760,
    content: function (body) {
      body.appendChild(ui.h('div', { class: 'kai-row' },
        ui.chip('Проверок: ' + r.results.length, { tone: 'info' }),
        ui.chip('Успешно: ' + okCount, { tone: 'ok' }),
        ui.chip('Ошибок: ' + (r.results.length - okCount), { tone: (r.results.length - okCount) === 0 ? 'ok' : 'bad' })
      ));
      const list = ui.h('div', { class: 'kai-mt' });
      r.results.forEach(function (x) {
        const row = ui.h('div', { class: 'kai-row', style: { padding: '4px 0', borderBottom: '1px solid var(--kai-line-1)', alignItems: 'flex-start' } });
        row.appendChild(ui.h('div', { style: { width: '20px', flex: '0 0 auto', color: x.ok ? 'var(--kai-ok)' : 'var(--kai-bad)' }, text: x.ok ? '✓' : '✗' }));
        row.appendChild(ui.h('div', { style: { flex: '1 1 auto' }, text: x.name }));
        if (!x.ok && x.error) row.appendChild(ui.h('div', { class: 'kai-muted', style: { fontSize: '12px', flex: '0 0 auto', maxWidth: '40%' }, text: x.error }));
        list.appendChild(row);
      });
      body.appendChild(list);
    },
    buttons: [
      { label: 'Копировать', kind: 'ghost', onClick: function () {
        try {
          const lines = ['Версия ' + version + ' · Проверок: ' + r.results.length];
          r.results.forEach(function (x) {
            lines.push((x.ok ? 'OK ' : 'ОШИБКА ') + x.name + (x.ok ? '' : ' · ' + String(x.error || '')));
          });
          try { navigator.clipboard.writeText(lines.join('\n')); } catch (er) {}
        } catch (e) {}
      } },
      { label: 'Закрыть', kind: 'primary' }
    ]
  });
}

/* ---------- самотест ---------- */
async function selfTest() {
  const results = [];
  async function add(name, fn) {
    try {
      const r = await fn();
      if (r === false) results.push({ name: name, ok: false, error: 'вернуло false' });
      else results.push({ name: name, ok: true });
    } catch (e) {
      results.push({ name: name, ok: false, error: String((e && e.message) || e) });
    }
  }

  await add('RESOURCE_TYPES: 4 типа', function () { return RESOURCE_TYPES.length === 4; });
  await add('RESOURCE_TYPES: book/video/cinema/article', function () { return RESOURCE_TYPES.join(',') === 'book,video,cinema,article'; });
  await add('RESOURCE_STATUSES: 3 статуса', function () { return RESOURCE_STATUSES.length === 3; });
  await add('RESOURCE_STATUSES имена на месте', function () { return RESOURCE_STATUSES.every(function (s) { return !!RESOURCE_STATUS_NAMES[s]; }); });
  await add('RESOURCE_TYPE_NAMES все заполнены', function () { return RESOURCE_TYPES.every(function (t) { return !!RESOURCE_TYPE_NAMES[t]; }); });
  await add('SCORE_QUESTIONS: 6 вопросов', function () { return SCORE_QUESTIONS.length === 6; });
  await add('SCORE_QUESTIONS: первый с весом 2', function () { return SCORE_QUESTIONS[0].weight === 2; });
  await add('SCORE_QUESTIONS: остальные с весом 1', function () { return SCORE_QUESTIONS.slice(1).every(function (q) { return q.weight === 1; }); });
  await add('SCORE_OPTIONS: 5 вариантов', function () { return SCORE_OPTIONS.length === 5; });
  await add('SCORE_OPTIONS: 4/13/22/31/40', function () { return SCORE_OPTIONS.map(function (o) { return o.value; }).join(',') === '4,13,22,31,40'; });

  await add('computeScoreAnswer: все 40 → 40', function () {
    const a = {}; SCORE_QUESTIONS.forEach(function (q) { a[q.id] = 40; });
    return computeScoreAnswer(a) === 40;
  });
  await add('computeScoreAnswer: все 4 → 4', function () {
    const a = {}; SCORE_QUESTIONS.forEach(function (q) { a[q.id] = 4; });
    return computeScoreAnswer(a) === 4;
  });
  await add('computeScoreAnswer: В1 весит вдвое', function () {
    const a = {}; SCORE_QUESTIONS.forEach(function (q) { a[q.id] = 4; });
    a.q1 = 40;
    return computeScoreAnswer(a) === Math.round((40 * 2 + 4 * 5) / 7);
  });
  await add('computeScoreAnswer: все не применимо → null', function () {
    const a = {}; SCORE_QUESTIONS.forEach(function (q) { a[q.id] = 0; });
    return computeScoreAnswer(a) === null;
  });
  await add('computeScoreAnswer: В1 не применимо → остальные', function () {
    const a = { q1: 0, q2: 40, q3: 40, q4: 40, q5: 40, q6: 40 };
    return computeScoreAnswer(a) === 40;
  });

  await add('scoreLabel(0) = "—"', function () { return scoreLabel(0) === '—'; });
  await add('scoreLabel(40) = "10"', function () { const s = scoreLabel(40); return s === '10' || s === '10,0'; });
  await add('scoreLabel(4) = "1"', function () { const s = scoreLabel(4); return s === '1' || s === '1,0'; });
  await add('scoreToTenths(40) = 10', function () { return scoreToTenths(40) === 10; });
  await add('scoreToTenths(13) ≈ 3.3', function () { return Math.abs(scoreToTenths(13) - 3.3) < 0.1; });

  await add('parseDateStrLocal валидна 2026-11-24', function () { return !!parseDateStrLocal('2026-11-24'); });
  await add('parseDateStrLocal невалидна 2026-02-30', function () { return parseDateStrLocal('2026-02-30') === null; });
  await add('toDateStrLocal ↔ parseDateStrLocal', function () { return toDateStrLocal(new Date(2026, 10, 24)) === '2026-11-24'; });
  await add('addDaysLocal 31.01 + 1 = 01.02', function () { return addDaysLocal('2026-01-31', 1) === '2026-02-01'; });
  await add('daysBetween 01.01–01.02 = 31', function () { return daysBetween('2026-01-01', '2026-02-01') === 31; });
  await add('fmtDate формат', function () { return fmtDate('2026-11-24') === '24.11.2026'; });
  await add('plural 1 запись', function () { return plural(1, 'запись', 'записи', 'записей') === 'запись'; });
  await add('plural 3 записи', function () { return plural(3, 'запись', 'записи', 'записей') === 'записи'; });
  await add('plural 11 записей', function () { return plural(11, 'запись', 'записи', 'записей') === 'записей'; });

  await add('validateTopic пустой — ошибка', function () { return validateTopic({}).length > 0; });
  await add('validateTopic имя — ок', function () { return validateTopic({ name: 'Философия' }).length === 0; });
  await add('validateTopic длинное имя — ошибка', function () { return validateTopic({ name: Array(62).join('а') }).length > 0; });

  await add('validateNote пустой — ошибка', function () { return validateNote({}).length > 0; });
  await add('validateNote заголовок — ок', function () { return validateNote({ title: 'Заметка' }).length === 0; });
  await add('validateNote длинные теги — ошибка', function () { return validateNote({ title: 'A', tags: Array(130).join('т') }).length > 0; });
  await add('validateNote тело 60000 — ошибка', function () { return validateNote({ title: 'A', body: Array(60002).join('б') }).length > 0; });

  await add('validateQuote пустой — ошибка', function () { return validateQuote({}).length > 0; });
  await add('validateQuote текст — ок', function () { return validateQuote({ text: 'Мысль' }).length === 0; });
  await add('validateQuote длинный текст — ошибка', function () { return validateQuote({ text: Array(1002).join('а') }).length > 0; });

  await add('validateResource пустой — ошибка', function () { return validateResource({}).length > 0; });
  await add('validateResource без типа — ошибка', function () { return validateResource({ title: 'X' }).length > 0; });
  await add('validateResource тип book — ок', function () { return validateResource({ title: 'X', type: 'book' }).length === 0; });
  await add('validateResource неизвестный тип — ошибка', function () { return validateResource({ title: 'X', type: 'опера' }).length > 0; });
  await add('validateResource score 500 — ошибка', function () { return validateResource({ title: 'X', type: 'book', score: 500 }).length > 0; });
  await add('validateResource score 40 — ок', function () { return validateResource({ title: 'X', type: 'book', score: 40 }).length === 0; });

  await add('noteUniqueTitle уникален', function () { return noteUniqueTitle([{ id: 'a', title: 'Идея' }], 'Идея', null) === false; });
  await add('noteUniqueTitle без учёта регистра', function () { return noteUniqueTitle([{ id: 'a', title: 'Идея' }], 'идея', null) === false; });
  await add('noteUniqueTitle skipId', function () { return noteUniqueTitle([{ id: 'a', title: 'Идея' }], 'Идея', 'a') === true; });

  await add('topicNameMap пусто → {}', function () { return Object.keys(topicNameMap([])).length === 0; });
  await add('topicNameMap строит маппинг', function () { return topicNameMap([{ id: 'x', name: 'Философия' }]).x === 'Философия'; });
  await add('topicName неизвестный = "(нет темы)"', function () { return topicName([], 'zzz') === '(нет темы)'; });

  await add('activityHeatmap 90 ячеек', function () {
    const cells = activityHeatmap([], [], [], '2026-11-24');
    return cells.length === 90;
  });
  await add('activityHeatmap последняя = сегодня', function () {
    const cells = activityHeatmap([], [], [], '2026-11-24');
    return cells[89].date === '2026-11-24' && cells[89].today === true;
  });
  await add('activityHeatmap считает созданные заметки', function () {
    const cells = activityHeatmap([{ created: '2026-11-24' }], [], [], '2026-11-24');
    return cells[89].count === 1;
  });
  await add('heat90Svg возвращает svg', function () {
    const s = heat90Svg(activityHeatmap([], [], [], '2026-11-24'), {});
    return s.indexOf('<svg') === 0;
  });
  await add('heat90Svg содержит 90 rect', function () {
    const s = heat90Svg(activityHeatmap([], [], [], '2026-11-24'), {});
    let n = 0, pos = 0;
    while (true) {
      const i = s.indexOf('<rect', pos);
      if (i < 0) break;
      n++; pos = i + 5;
    }
    return n === 90;
  });
  await add('escapeXml экранирует', function () {
    const s = escapeXml('<a>');
    return s.indexOf('&lt;') >= 0 && s.indexOf('&gt;') >= 0;
  });

  await add('templateTexts: 4 шаблона', function () { return Object.keys(templateTexts()).length === 4; });
  await add('templateTexts: есть Кинопоиск', function () { return Object.keys(templateTexts()).some(function (k) { return k.indexOf('Кинопоиск') >= 0; }); });
  await add('templateTexts: есть Яндекс Книги', function () { return Object.keys(templateTexts()).some(function (k) { return k.indexOf('Яндекс Книги') >= 0; }); });

  await add('TABLE_NOTES = knowledge.notes', function () { return TABLE_NOTES === 'knowledge.notes'; });
  await add('TABLE_TOPICS = knowledge.topics', function () { return TABLE_TOPICS === 'knowledge.topics'; });
  await add('TABLE_QUOTES = knowledge.quotes', function () { return TABLE_QUOTES === 'knowledge.quotes'; });
  await add('TABLE_RESOURCES = knowledge.resources', function () { return TABLE_RESOURCES === 'knowledge.resources'; });
  await add('NOTE_COLUMNS: 5 столбцов', function () { return NOTE_COLUMNS.length === 5; });
  await add('TOPIC_COLUMNS: 3 столбца', function () { return TOPIC_COLUMNS.length === 3; });
  await add('QUOTE_COLUMNS: 5 столбцов', function () { return QUOTE_COLUMNS.length === 5; });
  await add('RESOURCE_COLUMNS: 9 столбцов', function () { return RESOURCE_COLUMNS.length === 9; });
  await add('RESOURCE_COLUMNS: title обязателен', function () { return RESOURCE_COLUMNS.some(function (c) { return c.name === 'title' && c.required; }); });
  await add('RESOURCE_COLUMNS: score 0..400', function () {
    const c = RESOURCE_COLUMNS.filter(function (x) { return x.name === 'score'; })[0];
    return c && c.min === 0 && c.max === 400;
  });

  const passed = results.filter(function (r) { return r.ok; }).length;
  return { results: results, passed: passed, total: results.length };
}

// Вставка готовой разметки (SVG-графики, иконки) без прямой записи HTML: DOMParser не выполняет скрипты,
// узлы переносятся в документ. Требование проверки плагинов каталога Obsidian.
function setMarkup(el, markup) {
  if (!el) return;
  const src = String(markup == null ? '' : markup);
  const SVG_NS = 'http://www.w3.org/2000/svg';
  let nodes;
  if (el.namespaceURI === SVG_NS) {
    // Содержимое для <svg> (path, circle…) разбираем как SVG, иначе узлы станут HTML-элементами и не отрисуются.
    const doc = new DOMParser().parseFromString('<svg xmlns="' + SVG_NS + '">' + src + '</svg>', 'image/svg+xml');
    nodes = Array.from(doc.documentElement.childNodes);
  } else {
    nodes = Array.from(new DOMParser().parseFromString(src, 'text/html').body.childNodes);
  }
  el.replaceChildren.apply(el, nodes.map(function (n) { return document.importNode(n, true); }));
}

module.exports = {
  init: init,
  dispose: dispose,
  selfTest: selfTest,
  openReport: openReport,
  renderKnowledge: renderKnowledge,
  openNoteModal: openNoteModal,
  openNoteView: openNoteView,
  openNotesTable: openNotesTable,
  openTopicModal: openTopicModal,
  openQuoteModal: openQuoteModal,
  openResourceModal: openResourceModal,
  openResourcesTable: openResourcesTable,
  openScoreModal: openScoreModal,
  createImportTemplates: createImportTemplates,
  currentDateStr: currentDateStr,
  listTopics: listTopics,
  listNotes: listNotes,
  listQuotes: listQuotes,
  listResources: listResources,
  getNote: getNote,
  getResource: getResource,
  addTopic: addTopic,
  updateTopic: updateTopic,
  deleteTopic: deleteTopic,
  addNote: addNote,
  updateNote: updateNote,
  deleteNote: deleteNote,
  addQuote: addQuote,
  updateQuote: updateQuote,
  deleteQuote: deleteQuote,
  addResource: addResource,
  updateResource: updateResource,
  updateResourceStatus: updateResourceStatus,
  updateResourceScore: updateResourceScore,
  deleteResource: deleteResource,
  readNoteBody: readNoteBody,
  writeNoteBody: writeNoteBody,
  deleteNoteBody: deleteNoteBody,
  computeScoreAnswer: computeScoreAnswer,
  scoreLabel: scoreLabel,
  scoreToTenths: scoreToTenths,
  activityHeatmap: activityHeatmap,
  heat90Svg: heat90Svg,
  validateTopic: validateTopic,
  validateNote: validateNote,
  validateQuote: validateQuote,
  validateResource: validateResource,
  templateTexts: templateTexts,
  TABLE_NOTES: TABLE_NOTES,
  TABLE_TOPICS: TABLE_TOPICS,
  TABLE_QUOTES: TABLE_QUOTES,
  TABLE_RESOURCES: TABLE_RESOURCES,
  RESOURCE_TYPES: RESOURCE_TYPES,
  RESOURCE_STATUSES: RESOURCE_STATUSES,
  SCORE_QUESTIONS: SCORE_QUESTIONS,
  SCORE_MAX: SCORE_MAX
};