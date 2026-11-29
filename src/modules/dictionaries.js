/* ============================================================
   Kairos OS · Модуль «Словари» (шаг 10.2)
   Версия 0.10.2 · KAI-PATCH-102D
   Интервальные повторения иностранных слов (SM-2, изменённый).
   ============================================================ */
'use strict';

let plugin = null;
let core = null;
let storage = null;
let ui = null;

function mod(name) {
  if (!plugin || !plugin.pg || !plugin.pg.modules) return null;
  const m = plugin.pg.modules;
  if (typeof m.get === 'function') return m.get(name) || null;
  return m[name] || null;
}

/* ---------- Константы ---------- */

const PATCH_LABEL = 'KAI-PATCH-102D';

const FOLDER_LANGS = '80 Словари/Языки';
const FOLDER_WORDS = '80 Словари/Слова';
const FOLDER_CARDS = '80 Словари/Карточки';
const FOLDER_REVIEWS = '80 Словари/Повторения';
const FOLDER_DAILY = '80 Словари/Слово дня';

const TABLE_LANGS = 'dict.languages';
const TABLE_WORDS = 'dict.words';
const TABLE_CARDS = 'dict.cards';
const TABLE_REVIEWS = 'dict.reviews';
const TABLE_DAILY = 'dict.daily';

const CANONICAL_YEAR = 2000;
const MAX_NAME = 40;
const MAX_FOREIGN = 120;
const MAX_NATIVE = 200;
const MAX_EXAMPLE = 500;
const MAX_NOTE = 300;
const MAX_MEANING = 1000;

const NEW_PER_DAY = 10;
const EF_START = 250;
const EF_MIN = 130;
const EF_MAX = 350;
const INTERVAL_MAX = 365;
const REVERSE_DELAY_DAYS = 1;
const HEAT_DAYS = 30;

const GRADES = ['again', 'hard', 'good', 'easy'];
const GRADE_NAMES = { again: 'Снова', hard: 'Трудно', good: 'Хорошо', easy: 'Легко' };
const WORD_KINDS = ['word', 'phrase'];
const WORD_KIND_NAMES = { word: 'Слово', phrase: 'Фраза' };
const DIRECTIONS = ['fwd', 'rev'];
const CARD_STATES = ['new', 'learning', 'review'];

const LANG_COLUMNS = [
  { name: 'name', type: 'str', label: 'Название', required: true, maxLen: MAX_NAME },
  { name: 'code', type: 'str', label: 'Код', maxLen: 8 },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_NOTE },
  { name: 'archived', type: 'int', label: 'Архив', min: 0, max: 1 },
  { name: 'created', type: 'date', label: 'Создано' }
];

const WORD_COLUMNS = [
  { name: 'lang', type: 'ref', label: 'Язык', required: true, ref: TABLE_LANGS, maxLen: 64 },
  { name: 'foreign', type: 'str', label: 'Иностранное', required: true, maxLen: MAX_FOREIGN },
  { name: 'native', type: 'str', label: 'Перевод', required: true, maxLen: MAX_NATIVE },
  { name: 'example', type: 'str', label: 'Пример', maxLen: MAX_EXAMPLE },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_NOTE },
  { name: 'kind', type: 'enum', label: 'Тип', values: WORD_KINDS, required: true },
  { name: 'created', type: 'date', label: 'Создано' }
];

const CARD_COLUMNS = [
  { name: 'word', type: 'ref', label: 'Слово', required: true, ref: TABLE_WORDS, maxLen: 64 },
  { name: 'direction', type: 'enum', label: 'Направление', values: DIRECTIONS, required: true },
  { name: 'due', type: 'date', label: 'К повторению', required: true },
  { name: 'interval', type: 'int', label: 'Интервал', min: 0, max: INTERVAL_MAX },
  { name: 'ef', type: 'int', label: 'EF', min: EF_MIN, max: EF_MAX },
  { name: 'reps', type: 'int', label: 'Повторений', min: 0, max: 100000 },
  { name: 'lapses', type: 'int', label: 'Провалов', min: 0, max: 100000 },
  { name: 'last', type: 'date', label: 'Последнее' },
  { name: 'state', type: 'enum', label: 'Состояние', values: CARD_STATES },
  { name: 'created', type: 'date', label: 'Создано' }
];

const REVIEW_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'card', type: 'ref', label: 'Карточка', required: true, ref: TABLE_CARDS, maxLen: 64 },
  { name: 'word', type: 'ref', label: 'Слово', ref: TABLE_WORDS, maxLen: 64 },
  { name: 'grade', type: 'enum', label: 'Оценка', values: GRADES, required: true },
  { name: 'interval', type: 'int', label: 'Интервал', min: 0, max: INTERVAL_MAX },
  { name: 'ef', type: 'int', label: 'EF', min: EF_MIN, max: EF_MAX },
  { name: 'created', type: 'date', label: 'Создано' }
];

const DAILY_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'text', type: 'str', label: 'Слово', required: true, maxLen: 200 },
  { name: 'meaning', type: 'str', label: 'Значение', maxLen: MAX_MEANING },
  { name: 'example', type: 'str', label: 'Пример', maxLen: MAX_EXAMPLE },
  { name: 'created', type: 'date', label: 'Создано' }
];

/* ---------- Дата и текст ---------- */

function pad2(n) {
  return (n < 10 ? '0' : '') + n;
}

function toDateStrLocal(d) {
  if (!(d instanceof Date) || isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function parseDateStrLocal(s) {
  if (typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

function isValidDateLocal(s) {
  return !!parseDateStrLocal(s);
}

function addDaysLocal(s, n) {
  const d = parseDateStrLocal(s);
  if (!d) return '';
  d.setDate(d.getDate() + Number(n || 0));
  return toDateStrLocal(d);
}

function daysBetween(a, b) {
  const da = parseDateStrLocal(a);
  const db = parseDateStrLocal(b);
  if (!da || !db) return 0;
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

function todayStr() {
  return toDateStrLocal(new Date());
}

function fmtDate(s) {
  const d = parseDateStrLocal(s);
  if (!d) return '—';
  return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear();
}

function plural(n, one, few, many) {
  const a = Math.abs(Number(n) || 0) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

function relativeDue(due, today) {
  const t = today || todayStr();
  const n = daysBetween(t, due);
  if (n === 0) return 'сегодня';
  if (n === 1) return 'завтра';
  if (n === -1) return 'вчера';
  if (n > 1) return 'через ' + n + ' ' + plural(n, 'день', 'дня', 'дней');
  const a = Math.abs(n);
  return a + ' ' + plural(a, 'день', 'дня', 'дней') + ' назад';
}

function escapeXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/* ---------- Планировщик ---------- */

function efToNum(ef) {
  const v = Number(ef);
  if (!isFinite(v) || v <= 0) return EF_START / 100;
  return v / 100;
}

function numToEf(x) {
  let v = Math.round((Number(x) || 0) * 100);
  if (v < EF_MIN) v = EF_MIN;
  if (v > EF_MAX) v = EF_MAX;
  return v;
}

function baseInterval(card, grade) {
  const c = card || {};
  const reps = Number(c.reps) || 0;
  const iv = Number(c.interval) || 0;
  const ef = efToNum(c.ef);
  if (grade === 'again') return 1;
  if (grade === 'hard') {
    if (iv <= 0) return 1;
    return Math.max(1, Math.round(iv * 1.2));
  }
  if (grade === 'good') {
    if (reps <= 0 || iv <= 0) return 1;
    if (reps === 1) return 3;
    return Math.max(1, Math.round(iv * ef));
  }
  if (grade === 'easy') {
    if (reps <= 0 || iv <= 0) return 3;
    return Math.max(3, Math.round(iv * ef * 1.3));
  }
  return iv > 0 ? iv : 1;
}

function fuzzInterval(iv, rand) {
  let v = Math.max(1, Math.round(Number(iv) || 0));
  if (v <= 7) return v;
  const r = typeof rand === 'number' ? rand : Math.random();
  const delta = Math.round(v * 0.05 * (r * 2 - 1));
  v = v + delta;
  if (v < 1) v = 1;
  if (v > INTERVAL_MAX) v = INTERVAL_MAX;
  return v;
}

function schedule(card, grade, opts) {
  const c = card || {};
  const o = opts || {};
  const today = o.today || todayStr();
  const rand = typeof o.rand === 'number' ? o.rand : Math.random();
  const ef0 = efToNum(c.ef);
  let ef = ef0;
  if (grade === 'again') ef = ef0 - 0.20;
  else if (grade === 'hard') ef = ef0 - 0.15;
  else if (grade === 'easy') ef = ef0 + 0.15;
  if (ef < EF_MIN / 100) ef = EF_MIN / 100;
  if (ef > EF_MAX / 100) ef = EF_MAX / 100;

  let iv = baseInterval(c, grade);
  iv = fuzzInterval(iv, rand);
  if (iv < 1) iv = 1;
  if (iv > INTERVAL_MAX) iv = INTERVAL_MAX;

  let reps = Number(c.reps) || 0;
  let lapses = Number(c.lapses) || 0;
  let state = 'review';
  if (grade === 'again') {
    reps = 0;
    lapses += 1;
    state = 'learning';
  } else {
    reps += 1;
    if (reps === 1) state = 'learning';
  }

  return {
    ef: numToEf(ef),
    interval: iv,
    reps: reps,
    lapses: lapses,
    state: state,
    due: addDaysLocal(today, iv)
  };
}

/* ---------- Валидация ---------- */

function langNameTaken(list, name, skipId) {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return false;
  return (list || []).some(function (r) {
    if (skipId && r.id === skipId) return false;
    return String(r.name || '').trim().toLowerCase() === n;
  });
}

function validateLanguage(data, skipId, list) {
  const errs = [];
  const d = data || {};
  const name = String(d.name || '').trim();
  if (!name) errs.push('Укажите название языка.');
  else if (name.length > MAX_NAME) errs.push('Название длиннее ' + MAX_NAME + ' символов.');
  if (String(d.code || '').length > 8) errs.push('Код длиннее 8 символов.');
  if (String(d.note || '').length > MAX_NOTE) errs.push('Заметка длиннее ' + MAX_NOTE + ' символов.');
  if (!errs.length && list && langNameTaken(list, name, skipId)) errs.push('Язык с таким названием уже есть.');
  return errs;
}

function validateWord(data, skipId, list, langs) {
  const errs = [];
  const d = data || {};
  const foreign = String(d.foreign || '').trim();
  const native = String(d.native || '').trim();
  const lang = String(d.lang || '').trim();
  if (!foreign) errs.push('Укажите иностранное слово.');
  else if (foreign.length > MAX_FOREIGN) errs.push('Иностранное слово длиннее ' + MAX_FOREIGN + ' символов.');
  if (!native) errs.push('Укажите перевод.');
  else if (native.length > MAX_NATIVE) errs.push('Перевод длиннее ' + MAX_NATIVE + ' символов.');
  if (!lang) errs.push('Выберите язык.');
  else if (langs && !langs.some(function (l) { return l.id === lang; })) errs.push('Язык не найден.');
  if (String(d.example || '').length > MAX_EXAMPLE) errs.push('Пример длиннее ' + MAX_EXAMPLE + ' символов.');
  if (String(d.note || '').length > MAX_NOTE) errs.push('Заметка длиннее ' + MAX_NOTE + ' символов.');
  if (WORD_KINDS.indexOf(String(d.kind || '')) < 0) errs.push('Неизвестный тип.');
  if (!errs.length && list && foreign) {
    const key = foreign.toLowerCase();
    const dup = list.some(function (r) {
      if (skipId && r.id === skipId) return false;
      return String(r.lang || '') === lang && String(r.foreign || '').trim().toLowerCase() === key;
    });
    if (dup) errs.push('Такое слово уже есть в этом языке.');
  }
  return errs;
}

function validateDaily(data, skipId, list) {
  const errs = [];
  const d = data || {};
  const text = String(d.text || '').trim();
  if (!text) errs.push('Укажите слово.');
  else if (text.length > 200) errs.push('Слово длиннее 200 символов.');
  if (!isValidDateLocal(String(d.date || ''))) errs.push('Укажите дату.');
  if (String(d.meaning || '').length > MAX_MEANING) errs.push('Значение длиннее ' + MAX_MEANING + ' символов.');
  if (String(d.example || '').length > MAX_EXAMPLE) errs.push('Пример длиннее ' + MAX_EXAMPLE + ' символов.');
  if (!errs.length && list) {
    const dup = list.some(function (r) {
      if (skipId && r.id === skipId) return false;
      return String(r.date || '') === String(d.date || '');
    });
    if (dup) errs.push('На эту дату уже есть слово.');
  }
  return errs;
}

/* ---------- Хранилище: чтение ---------- */

function rowsOf(t) {
  try {
    if (t && typeof t.all === 'function') {
      const a = t.all();
      return Array.isArray(a) ? a.slice() : [];
    }
  } catch (e) { }
  return [];
}

async function openLangs() { return await storage.openTable(TABLE_LANGS, CANONICAL_YEAR); }
async function openWords() { return await storage.openTable(TABLE_WORDS, CANONICAL_YEAR); }
async function openCards() { return await storage.openTable(TABLE_CARDS, CANONICAL_YEAR); }
async function openDaily() { return await storage.openTable(TABLE_DAILY, CANONICAL_YEAR); }

async function listLanguages() {
  if (!storage) return [];
  try {
    return rowsOf(await openLangs());
  } catch (e) {
    console.warn('[Kairos/dictionaries] listLanguages:', e);
    return [];
  }
}

async function listWords(langId) {
  if (!storage) return [];
  try {
    const all = rowsOf(await openWords());
    if (!langId) return all;
    return all.filter(function (w) { return w.lang === langId; });
  } catch (e) {
    console.warn('[Kairos/dictionaries] listWords:', e);
    return [];
  }
}

async function listCards() {
  if (!storage) return [];
  try {
    return rowsOf(await openCards());
  } catch (e) {
    console.warn('[Kairos/dictionaries] listCards:', e);
    return [];
  }
}

async function findDaily(date) {
  if (!storage) return null;
  try {
    const list = rowsOf(await openDaily());
    return list.find(function (r) { return String(r.date) === String(date); }) || null;
  } catch (e) {
    return null;
  }
}

async function listReviewsBetween(from, to) {
  if (!storage) return [];
  const out = [];
  const y1 = Number(String(from).slice(0, 4));
  const y2 = Number(String(to).slice(0, 4));
  let years = [];
  try {
    years = await storage.listYears(TABLE_REVIEWS);
  } catch (e) {
    years = [];
  }
  for (let i = 0; i < years.length; i += 1) {
    const y = Number(years[i]);
    if (!isFinite(y) || y < y1 || y > y2) continue;
    try {
      const t = await storage.openTable(TABLE_REVIEWS, y);
      rowsOf(t).forEach(function (r) {
        const d = String(r.date || '');
        if (d >= from && d <= to) out.push(r);
      });
    } catch (e) { }
  }
  return out;
}

/* ---------- Хранилище: языки ---------- */

async function addLanguage(data) {
  const t = await openLangs();
  const list = rowsOf(t);
  const errs = validateLanguage(data, null, list);
  if (errs.length) throw new Error(errs[0]);
  return await t.add({
    name: String(data.name || '').trim(),
    code: String(data.code || '').trim(),
    note: String(data.note || '').trim(),
    archived: 0,
    created: todayStr()
  });
}

async function updateLanguage(id, patch) {
  const t = await openLangs();
  const list = rowsOf(t);
  const cur = list.find(function (r) { return r.id === id; });
  if (!cur) throw new Error('Язык не найден.');
  const merged = Object.assign({}, cur, patch || {});
  const errs = validateLanguage(merged, id, list);
  if (errs.length) throw new Error(errs[0]);
  await t.update(id, {
    name: String(merged.name || '').trim(),
    code: String(merged.code || '').trim(),
    note: String(merged.note || '').trim()
  });
}

async function archiveLanguage(id, on) {
  const t = await openLangs();
  await t.update(id, { archived: on ? 1 : 0 });
}

async function deleteLanguage(id) {
  const words = await listWords(id);
  if (words.length) throw new Error('Нельзя удалить язык: в нём есть слова. Сначала удалите или перенесите слова.');
  const t = await openLangs();
  await t.remove(id);
}

/* ---------- Хранилище: слова ---------- */

async function addWord(data) {
  const wt = await openWords();
  const langs = await listLanguages();
  const list = rowsOf(wt);
  const errs = validateWord(data, null, list, langs);
  if (errs.length) throw new Error(errs[0]);
  const foreign = String(data.foreign || '').trim();
  const rec = await wt.add({
    lang: data.lang,
    foreign: foreign,
    native: String(data.native || '').trim(),
    example: String(data.example || '').trim(),
    note: String(data.note || '').trim(),
    kind: data.kind || 'word',
    created: todayStr()
  });
  let wordId = rec && rec.id ? rec.id : null;
  if (!wordId) {
    const fresh = rowsOf(await openWords()).filter(function (w) {
      return w.lang === data.lang && String(w.foreign || '').trim() === foreign;
    }).pop();
    if (fresh) wordId = fresh.id;
  }
  if (wordId) await ensureForwardCard(wordId, todayStr());
  return rec;
}

async function updateWord(id, data) {
  const wt = await openWords();
  const list = rowsOf(wt);
  const cur = list.find(function (w) { return w.id === id; });
  if (!cur) throw new Error('Слово не найдено.');
  const langs = await listLanguages();
  const merged = Object.assign({}, cur, data || {});
  const errs = validateWord(merged, id, list, langs);
  if (errs.length) throw new Error(errs[0]);
  await wt.update(id, {
    lang: merged.lang,
    foreign: String(merged.foreign || '').trim(),
    native: String(merged.native || '').trim(),
    example: String(merged.example || '').trim(),
    note: String(merged.note || '').trim(),
    kind: merged.kind
  });
}

async function deleteWord(id) {
  const wt = await openWords();
  const ct = await openCards();
  const cards = rowsOf(ct).filter(function (c) { return c.word === id; });
  for (let i = 0; i < cards.length; i += 1) {
    await ct.remove(cards[i].id);
  }
  await wt.remove(id);
}

/* ---------- Хранилище: карточки ---------- */

async function ensureForwardCard(wordId, today) {
  const t = await openCards();
  const list = rowsOf(t);
  const has = list.some(function (c) { return c.word === wordId && c.direction === 'fwd'; });
  if (has) return null;
  const tt = today || todayStr();
  return await t.add({
    word: wordId,
    direction: 'fwd',
    due: tt,
    interval: 0,
    ef: EF_START,
    reps: 0,
    lapses: 0,
    last: '',
    state: 'new',
    created: tt
  });
}

async function ensureReverseCard(wordId, today) {
  const t = await openCards();
  const list = rowsOf(t);
  const has = list.some(function (c) { return c.word === wordId && c.direction === 'rev'; });
  if (has) return null;
  const tt = today || todayStr();
  return await t.add({
    word: wordId,
    direction: 'rev',
    due: addDaysLocal(tt, REVERSE_DELAY_DAYS),
    interval: 0,
    ef: EF_START,
    reps: 0,
    lapses: 0,
    last: '',
    state: 'new',
    created: tt
  });
}

async function addReview(date, cardId, wordId, grade, interval, ef) {
  const y = Number(String(date).slice(0, 4)) || new Date().getFullYear();
  const t = await storage.openTable(TABLE_REVIEWS, y);
  return await t.add({
    date: date,
    card: cardId,
    word: wordId || '',
    grade: grade,
    interval: interval,
    ef: ef,
    created: todayStr()
  });
}

async function applyGrade(card, grade, today) {
  const t = today || todayStr();
  const res = schedule(card, grade, { today: t, rand: Math.random() });
  const ct = await openCards();
  await ct.update(card.id, {
    due: res.due,
    interval: res.interval,
    ef: res.ef,
    reps: res.reps,
    lapses: res.lapses,
    state: res.state,
    last: t
  });
  await addReview(t, card.id, card.word, grade, res.interval, res.ef);
  const firstSuccess = (Number(card.reps) || 0) === 0 && (grade === 'good' || grade === 'easy');
  if (card.direction === 'fwd' && firstSuccess) {
    await ensureReverseCard(card.word, t);
  }
  return res;
}

/* ---------- Хранилище: слово дня ---------- */

async function addDaily(data) {
  const t = await openDaily();
  const list = rowsOf(t);
  const errs = validateDaily(data, null, list);
  if (errs.length) throw new Error(errs[0]);
  return await t.add({
    date: data.date,
    text: String(data.text || '').trim(),
    meaning: String(data.meaning || '').trim(),
    example: String(data.example || '').trim(),
    created: todayStr()
  });
}

async function updateDaily(id, data) {
  const t = await openDaily();
  const list = rowsOf(t);
  const errs = validateDaily(data, id, list);
  if (errs.length) throw new Error(errs[0]);
  await t.update(id, {
    date: data.date,
    text: String(data.text || '').trim(),
    meaning: String(data.meaning || '').trim(),
    example: String(data.example || '').trim()
  });
}

async function deleteDaily(id) {
  const t = await openDaily();
  await t.remove(id);
}

/* ---------- Очередь и статистика ---------- */

async function buildQueue(langId, today) {
  const t = today || todayStr();
  const cards = await listCards();
  const words = await listWords();
  const wmap = {};
  words.forEach(function (w) { wmap[w.id] = w; });
  const active = cards.filter(function (c) {
    const w = wmap[c.word];
    if (!w) return false;
    if (langId && w.lang !== langId) return false;
    return true;
  });
  const dueCards = active.filter(function (c) {
    return c.state !== 'new' && String(c.due) <= t;
  }).sort(function (a, b) {
    return String(a.due).localeCompare(String(b.due));
  });
  const newCards = active.filter(function (c) {
    return c.state === 'new' && String(c.due) <= t;
  }).slice(0, NEW_PER_DAY);
  return dueCards.concat(newCards).map(function (c) {
    return { card: c, word: wmap[c.word] };
  });
}

function computeStreak(dates, today) {
  const set = {};
  (dates || []).forEach(function (d) {
    if (d) set[String(d)] = true;
  });
  let day = today || todayStr();
  if (!set[day]) day = addDaysLocal(day, -1);
  let n = 0;
  while (set[day]) {
    n += 1;
    day = addDaysLocal(day, -1);
  }
  return n;
}

function heatCells(reviews, days, today) {
  const n = days || HEAT_DAYS;
  const end = today || todayStr();
  const start = addDaysLocal(end, -(n - 1));
  const counts = {};
  (reviews || []).forEach(function (r) {
    const d = String(r.date || '');
    if (d >= start && d <= end) counts[d] = (counts[d] || 0) + 1;
  });
  const cells = [];
  for (let i = 0; i < n; i += 1) {
    const d = addDaysLocal(start, i);
    cells.push({ date: d, count: counts[d] || 0 });
  }
  return cells;
}

function heat30Svg(cells, opts) {
  const list = Array.isArray(cells) ? cells : [];
  const cell = 18;
  const gap = 4;
  const padL = 6;
  const padT = 6;
  const padR = 6;
  const padB = 6;
  const cols = 15;
  const rows = 2;
  const width = padL + cols * (cell + gap) - gap + padR;
  const height = padT + rows * (cell + gap) - gap + padB;
  const parts = [];
  parts.push('<svg xmlns="http://www.w3.org/2000/svg" class="kai-svg-heat30d" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Повторения за 30 дней">');
  for (let i = 0; i < list.length && i < cols * rows; i += 1) {
    const c = list[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = padL + col * (cell + gap);
    const y = padT + row * (cell + gap);
    let fill = 'var(--kai-bg-3)';
    if (c.count >= 20) fill = 'var(--kai-accent)';
    else if (c.count >= 10) fill = 'rgba(var(--kai-accent-rgb), .78)';
    else if (c.count >= 5) fill = 'rgba(var(--kai-accent-rgb), .55)';
    else if (c.count >= 1) fill = 'rgba(var(--kai-accent-rgb), .30)';
    const title = fmtDate(c.date) + ' · ' + c.count + ' ' + plural(c.count, 'повторение', 'повторения', 'повторений');
    parts.push('<rect x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '" rx="3" fill="' + fill + '"><title>' + escapeXml(title) + '</title></rect>');
  }
  parts.push('</svg>');
  return parts.join('');
}

/* ---------- Вспомогательное ---------- */

function refreshViews() {
  const views = mod('views');
  if (views && typeof views.refreshViews === 'function') views.refreshViews();
}

function languageName(langs, id) {
  if (!id) return 'Все языки';
  const l = (langs || []).find(function (x) { return x.id === id; });
  return l ? l.name : '(язык удалён)';
}

function copyToClipboard(text) {
  try {
    if (plugin && typeof plugin.copyText === 'function') return plugin.copyText(text);
  } catch (e) { }
  try {
    if (typeof navigator !== 'undefined' && navigator && navigator.clipboard) return navigator.clipboard.writeText(text);
  } catch (e) { }
  return Promise.resolve(false);
}

function registerUI() {
  const views = mod('views');
  if (!views || typeof views.registerSection !== 'function') return;
  views.registerSection({
    id: 'dictionaries',
    group: 'life',
    title: 'Словари',
    icon: 'language',
    render: renderDictionaries
  });
}

/* ---------- Рендер ---------- */

async function renderDictionaries(body) {
  const u = ui;
  if (!u || !body) return;
  u.clear(body);
  try {
    const today = todayStr();
    const langs = await listLanguages();
    const words = await listWords();
    const cards = await listCards();
    const daily = await findDaily(today);
    const reviews = await listReviewsBetween(addDaysLocal(today, -(HEAT_DAYS - 1)), today);

    const activeLangs = langs.filter(function (l) { return !Number(l.archived); });
    const wordsById = {};
    words.forEach(function (w) { wordsById[w.id] = w; });
    const dueCount = cards.filter(function (c) {
      return c.state !== 'new' && String(c.due) <= today;
    }).length;
    const newCount = cards.filter(function (c) {
      return c.state === 'new' && String(c.due) <= today;
    }).length;
    const todayTotal = dueCount + Math.min(newCount, NEW_PER_DAY);
    const streak = computeStreak(reviews.map(function (r) { return r.date; }), today);

    const wrap = u.h('div', { class: 'kai-dict' });

    wrap.appendChild(u.h('div', { class: 'kai-grid kai-col-12 kai-stats-4 kai-mt' },
      u.stat({ label: 'Языков', value: String(activeLangs.length), hint: 'активных', icon: 'language' }),
      u.stat({ label: 'Слов', value: String(words.length), hint: 'всего', icon: 'book' }),
      u.stat({ label: 'К повторению', value: String(todayTotal), hint: 'на сегодня', icon: 'target' }),
      u.stat({ label: 'Серия', value: String(streak), hint: plural(streak, 'день', 'дня', 'дней'), icon: 'sparkle' })
    ));

    const btnRow = u.h('div', { class: 'kai-row kai-mt' });
    btnRow.appendChild(u.button('Начать повторение', { kind: 'primary', icon: 'check', onClick: function () { openReviewSession(null); } }));
    btnRow.appendChild(u.button('Новый язык', { kind: 'secondary', onClick: function () { openLanguageModal(null); } }));
    btnRow.appendChild(u.button('Новое слово', { kind: 'secondary', onClick: function () { openWordModal(null); } }));
    btnRow.appendChild(u.button('Слово дня', { kind: 'ghost', onClick: function () { openDailyModal(null); } }));
    btnRow.appendChild(u.button('Все слова', { kind: 'ghost', onClick: function () { openWordsTable(null); } }));
    wrap.appendChild(btnRow);

    if (daily) {
      const dailyBox = u.h('div', { class: 'kai-dict-daily kai-mt' },
        u.h('div', { class: 'kai-muted', text: 'Слово дня · ' + fmtDate(daily.date) }),
        u.h('div', { class: 'kai-dict-daily-word', text: daily.text })
      );
      if (daily.meaning) dailyBox.appendChild(u.h('div', { class: 'kai-dict-daily-meaning', text: daily.meaning }));
      if (daily.example) dailyBox.appendChild(u.h('div', { class: 'kai-muted', text: daily.example }));
      dailyBox.appendChild(u.h('div', { class: 'kai-row kai-mt' },
        u.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openDailyModal(daily); } })
      ));
      wrap.appendChild(dailyBox);
    }

    if (!activeLangs.length) {
      wrap.appendChild(u.empty({ icon: 'language', title: 'Языков пока нет', text: 'Добавьте первый язык, чтобы начать собирать словарь.' }));
      wrap.appendChild(u.h('div', { class: 'kai-row kai-mt' },
        u.button('Новый язык', { kind: 'primary', onClick: function () { openLanguageModal(null); } })
      ));
    } else {
      const grid = u.h('div', { class: 'kai-langs-grid kai-mt' });
      activeLangs.forEach(function (lang) {
        const lw = words.filter(function (w) { return w.lang === lang.id; });
        const ids = {};
        lw.forEach(function (w) { ids[w.id] = true; });
        const lc = cards.filter(function (c) { return !!ids[c.word]; });
        const ld = lc.filter(function (c) { return String(c.due) <= today; }).length;
        const box = u.h('div', { class: 'kai-lang' },
          u.h('div', { class: 'kai-lang-head' },
            u.h('div', { class: 'kai-lang-ico' }, u.icon('language')),
            u.h('div', {},
              u.h('div', { class: 'kai-lang-name', text: lang.name }),
              u.h('div', { class: 'kai-lang-meta', text: lw.length + ' ' + plural(lw.length, 'слово', 'слова', 'слов') + ' · карточек ' + lc.length })
            )
          ),
          u.h('div', { class: 'kai-lang-foot' },
            u.button('Слова', { kind: 'secondary', small: true, onClick: function () { openWordsTable(lang.id); } }),
            u.button(ld ? 'Повторение (' + ld + ')' : 'Повторение', { kind: 'ghost', small: true, onClick: function () { openReviewSession(lang.id); } }),
            u.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openLanguageModal(lang); } })
          )
        );
        grid.appendChild(box);
      });
      wrap.appendChild(grid);
    }

    const recent = words.slice().sort(function (a, b) {
      return String(b.created || '').localeCompare(String(a.created || '')) || String(b.id || '').localeCompare(String(a.id || ''));
    }).slice(0, 5);
    if (recent.length) {
      wrap.appendChild(u.h('div', { class: 'kai-mt' },
        u.h('div', { class: 'kai-page-sub', text: 'Последние слова' })
      ));
      const wordList = u.h('div', { class: 'kai-mt' });
      recent.forEach(function (w) {
        wordList.appendChild(u.h('div', { class: 'kai-dict-word-row' },
          u.h('div', { class: 'kai-dict-word-main' },
            u.h('div', { class: 'kai-dict-word-foreign', text: w.foreign }),
            u.h('div', { class: 'kai-dict-word-native', text: w.native })
          ),
          u.h('div', { class: 'kai-dict-word-meta', text: languageName(langs, w.lang) })
        ));
      });
      wrap.appendChild(wordList);
    }

    const cells = heatCells(reviews, HEAT_DAYS, today);
    const heatWrap = u.h('div', { class: 'kai-dict-heat' });
    setMarkup(heatWrap, heat30Svg(cells));
    wrap.appendChild(u.card({ title: 'Повторения за 30 дней', icon: 'check', class: 'kai-mt' }, heatWrap));

    body.appendChild(wrap);
  } catch (e) {
    console.error('[Kairos/dictionaries] renderDictionaries:', e);
    body.appendChild(u.h('div', { class: 'kai-card' },
      u.h('div', { class: 'kai-card-title', text: 'Раздел «Словари» не отрисовался' }),
      u.h('div', { class: 'kai-muted', text: String(e && e.message ? e.message : e) })
    ));
  }
}

/* ---------- Модалки: язык ---------- */

function openLanguageModal(rec) {
  const u = ui;
  const edit = rec || null;
  let saveFn = null;
  u.openModal({
    title: edit ? 'Изменить язык' : 'Новый язык',
    width: 460,
    content: function (body, close) {
      const nameInput = u.h('input', { class: 'kai-input', type: 'text', maxlength: String(MAX_NAME) });
      if (edit) nameInput.value = edit.name || '';
      const codeInput = u.h('input', { class: 'kai-input', type: 'text', maxlength: '8' });
      if (edit && edit.code) codeInput.value = edit.code;
      const noteInput = u.h('textarea', { class: 'kai-textarea', rows: '3', maxlength: String(MAX_NOTE) });
      if (edit && edit.note) noteInput.value = edit.note;
      const errEl = u.h('div', { class: 'kai-field-error' });

      body.appendChild(u.h('div', { class: 'kai-form-grid' },
        u.h('div', { class: 'kai-field' },
          u.h('label', { class: 'kai-field-label', text: 'Название' }),
          nameInput
        ),
        u.h('div', { class: 'kai-field' },
          u.h('label', { class: 'kai-field-label', text: 'Код' }),
          codeInput
        )
      ));
      body.appendChild(u.h('div', { class: 'kai-field kai-mt' },
        u.h('label', { class: 'kai-field-label', text: 'Заметка' }),
        noteInput
      ));
      body.appendChild(errEl);

      saveFn = async function () {
        errEl.textContent = '';
        try {
          const data = {
            name: nameInput.value.trim(),
            code: codeInput.value.trim(),
            note: noteInput.value.trim()
          };
          if (edit) await updateLanguage(edit.id, data);
          else await addLanguage(data);
          close();
          refreshViews();
        } catch (e) {
          errEl.textContent = e && e.message ? e.message : 'Не удалось сохранить.';
        }
      };

      if (edit) {
        body.appendChild(u.h('div', { class: 'kai-row kai-mt' },
          u.button('Удалить язык', { kind: 'danger', small: true, onClick: function () { close(); openDeleteLanguageModal(edit); } })
        ));
      }
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost', onClick: function (close) { close(); } },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openDeleteLanguageModal(rec) {
  const u = ui;
  let errEl = null;
  u.openModal({
    title: 'Удалить язык',
    content: function (body) {
      body.appendChild(u.h('div', { class: 'kai-muted', text: 'Удалить язык «' + (rec.name || '') + '»? Если в нём есть слова, удаление будет отклонено.' }));
      errEl = u.h('div', { class: 'kai-field-error kai-mt' });
      body.appendChild(errEl);
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Удалить', kind: 'danger', onClick: async function (close) {
          try {
            await deleteLanguage(rec.id);
            close();
            refreshViews();
          } catch (e) {
            if (errEl) errEl.textContent = e && e.message ? e.message : 'Не удалось удалить.';
          }
        } }
    ]
  });
}

/* ---------- Модалки: слово ---------- */

async function openWordModal(langId, rec) {
  const u = ui;
  try {
    const edit = rec || null;
    const langs = await listLanguages();
    const active = langs.filter(function (l) { return !Number(l.archived); });
    if (!active.length) {
      u.openModal({
        title: 'Новое слово',
        content: function (body) {
          body.appendChild(u.empty({ icon: 'language', title: 'Сначала добавьте язык', text: 'Слова привязываются к языку.' }));
        },
        buttons: [
          { label: 'Закрыть', kind: 'ghost' },
          { label: 'Новый язык', kind: 'primary', onClick: function (close) { close(); openLanguageModal(null); } }
        ]
      });
      return;
    }

    let saveFn = null;
    u.openModal({
      title: edit ? 'Изменить слово' : 'Новое слово',
      width: 560,
      content: function (body, close) {
        const sel = u.h('select', { class: 'kai-input' });
        active.forEach(function (l) {
          sel.appendChild(u.h('option', { value: l.id, text: l.name }));
        });
        sel.value = edit ? edit.lang : (langId || active[0].id);

        const kindSel = u.h('select', { class: 'kai-input' });
        WORD_KINDS.forEach(function (k) {
          kindSel.appendChild(u.h('option', { value: k, text: WORD_KIND_NAMES[k] }));
        });
        kindSel.value = edit ? edit.kind : 'word';

        const fInput = u.h('input', { class: 'kai-input', type: 'text', maxlength: String(MAX_FOREIGN) });
        if (edit) fInput.value = edit.foreign || '';
        const nInput = u.h('input', { class: 'kai-input', type: 'text', maxlength: String(MAX_NATIVE) });
        if (edit) nInput.value = edit.native || '';
        const exInput = u.h('textarea', { class: 'kai-textarea', rows: '2', maxlength: String(MAX_EXAMPLE) });
        if (edit && edit.example) exInput.value = edit.example;
        const noteInput = u.h('textarea', { class: 'kai-textarea', rows: '2', maxlength: String(MAX_NOTE) });
        if (edit && edit.note) noteInput.value = edit.note;
        const errEl = u.h('div', { class: 'kai-field-error' });

        body.appendChild(u.h('div', { class: 'kai-form-grid' },
          u.h('div', { class: 'kai-field' }, u.h('label', { class: 'kai-field-label', text: 'Язык' }), sel),
          u.h('div', { class: 'kai-field' }, u.h('label', { class: 'kai-field-label', text: 'Тип' }), kindSel)
        ));
        body.appendChild(u.h('div', { class: 'kai-field kai-mt' }, u.h('label', { class: 'kai-field-label', text: 'Иностранное' }), fInput));
        body.appendChild(u.h('div', { class: 'kai-field kai-mt' }, u.h('label', { class: 'kai-field-label', text: 'Перевод' }), nInput));
        body.appendChild(u.h('div', { class: 'kai-field kai-mt' }, u.h('label', { class: 'kai-field-label', text: 'Пример' }), exInput));
        body.appendChild(u.h('div', { class: 'kai-field kai-mt' }, u.h('label', { class: 'kai-field-label', text: 'Заметка' }), noteInput));
        body.appendChild(errEl);

        saveFn = async function () {
          errEl.textContent = '';
          try {
            const data = {
              lang: sel.value,
              kind: kindSel.value,
              foreign: fInput.value.trim(),
              native: nInput.value.trim(),
              example: exInput.value.trim(),
              note: noteInput.value.trim()
            };
            if (edit) await updateWord(edit.id, data);
            else await addWord(data);
            close();
            refreshViews();
          } catch (e) {
            errEl.textContent = e && e.message ? e.message : 'Не удалось сохранить.';
          }
        };

        if (edit) {
          body.appendChild(u.h('div', { class: 'kai-row kai-mt' },
            u.button('Удалить слово', { kind: 'danger', small: true, onClick: function () { close(); openDeleteWordModal(edit); } })
          ));
        }
      },
      buttons: [
        { label: 'Отмена', kind: 'ghost', onClick: function (close) { close(); } },
        { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
      ]
    });
  } catch (e) {
    console.warn('[Kairos/dictionaries] openWordModal:', e);
  }
}

function openDeleteWordModal(rec) {
  const u = ui;
  let errEl = null;
  u.openModal({
    title: 'Удалить слово',
    content: function (body) {
      body.appendChild(u.h('div', { class: 'kai-muted', text: 'Удалить «' + (rec.foreign || '') + '» и связанные карточки? Журнал повторений останется.' }));
      errEl = u.h('div', { class: 'kai-field-error kai-mt' });
      body.appendChild(errEl);
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Удалить', kind: 'danger', onClick: async function (close) {
          try {
            await deleteWord(rec.id);
            close();
            refreshViews();
          } catch (e) {
            if (errEl) errEl.textContent = e && e.message ? e.message : 'Не удалось удалить.';
          }
        } }
    ]
  });
}

/* ---------- Модалки: список слов ---------- */

async function openWordsTable(langId) {
  const u = ui;
  try {
    const langs = await listLanguages();
    const all = await listWords(langId);
    const cards = await listCards();
    const words = all.slice().sort(function (a, b) {
      return String(a.foreign || '').localeCompare(String(b.foreign || ''));
    });
    u.openModal({
      title: 'Слова · ' + languageName(langs, langId),
      width: 760,
      content: function (body, close) {
        if (!words.length) {
          body.appendChild(u.empty({ icon: 'book', title: 'Слов пока нет', text: 'Добавьте первое слово.' }));
          body.appendChild(u.h('div', { class: 'kai-row kai-mt' },
            u.button('Новое слово', { kind: 'primary', onClick: function () { close(); openWordModal(langId); } })
          ));
          return;
        }
        const list = u.h('div', {});
        words.forEach(function (w) {
          const fwd = cards.find(function (x) { return x.word === w.id && x.direction === 'fwd'; });
          const rev = cards.find(function (x) { return x.word === w.id && x.direction === 'rev'; });
          let stateText = 'нет карточки';
          if (fwd) {
            if (fwd.state === 'new') stateText = 'новая · ' + relativeDue(fwd.due);
            else stateText = 'интервал ' + (Number(fwd.interval) || 0) + ' дн · ' + relativeDue(fwd.due);
          }
          const meta = stateText + (rev ? ' · обратная' : '');
          const row = u.h('div', { class: 'kai-dict-word-row' },
            u.h('div', { class: 'kai-dict-word-main' },
              u.h('div', { class: 'kai-dict-word-foreign', text: w.foreign }),
              u.h('div', { class: 'kai-dict-word-native', text: w.native + (w.example ? ' · ' + w.example : '') }),
              u.h('div', { class: 'kai-dict-word-meta', text: meta })
            ),
            u.button('Изменить', { kind: 'ghost', small: true, onClick: function () { close(); openWordModal(langId, w); } }),
            u.button('Удалить', { kind: 'danger', small: true, onClick: function () { close(); openDeleteWordModal(w); } })
          );
          list.appendChild(row);
        });
        body.appendChild(list);
        body.appendChild(u.h('div', { class: 'kai-row kai-mt' },
          u.button('Новое слово', { kind: 'primary', onClick: function () { close(); openWordModal(langId); } })
        ));
      },
      buttons: [{ label: 'Закрыть', kind: 'ghost' }]
    });
  } catch (e) {
    console.warn('[Kairos/dictionaries] openWordsTable:', e);
  }
}

/* ---------- Модалки: слово дня ---------- */

async function openDailyModal(rec) {
  const u = ui;
  try {
    const today = todayStr();
    const existing = rec || await findDaily(today);
    let saveFn = null;
    u.openModal({
      title: existing ? 'Слово дня · ' + fmtDate(existing.date) : 'Слово дня',
      width: 520,
      content: function (body, close) {
        const dateInput = u.h('input', { class: 'kai-input', type: 'date' });
        dateInput.value = existing ? existing.date : today;
        const textInput = u.h('input', { class: 'kai-input', type: 'text', maxlength: '200' });
        if (existing) textInput.value = existing.text || '';
        const meanInput = u.h('textarea', { class: 'kai-textarea', rows: '3', maxlength: String(MAX_MEANING) });
        if (existing && existing.meaning) meanInput.value = existing.meaning;
        const exInput = u.h('textarea', { class: 'kai-textarea', rows: '2', maxlength: String(MAX_EXAMPLE) });
        if (existing && existing.example) exInput.value = existing.example;
        const errEl = u.h('div', { class: 'kai-field-error' });

        body.appendChild(u.h('div', { class: 'kai-field' },
          u.h('label', { class: 'kai-field-label', text: 'Дата' }),
          dateInput
        ));
        body.appendChild(u.h('div', { class: 'kai-field kai-mt' },
          u.h('label', { class: 'kai-field-label', text: 'Слово' }),
          textInput
        ));
        body.appendChild(u.h('div', { class: 'kai-field kai-mt' },
          u.h('label', { class: 'kai-field-label', text: 'Значение' }),
          meanInput
        ));
        body.appendChild(u.h('div', { class: 'kai-field kai-mt' },
          u.h('label', { class: 'kai-field-label', text: 'Пример' }),
          exInput
        ));
        body.appendChild(errEl);

        saveFn = async function () {
          errEl.textContent = '';
          try {
            const data = {
              date: dateInput.value,
              text: textInput.value.trim(),
              meaning: meanInput.value.trim(),
              example: exInput.value.trim()
            };
            if (existing) await updateDaily(existing.id, data);
            else await addDaily(data);
            close();
            refreshViews();
          } catch (e) {
            errEl.textContent = e && e.message ? e.message : 'Не удалось сохранить.';
          }
        };

        if (existing) {
          body.appendChild(u.h('div', { class: 'kai-row kai-mt' },
            u.button('Удалить', { kind: 'danger', small: true, onClick: async function () {
                try {
                  await deleteDaily(existing.id);
                  close();
                  refreshViews();
                } catch (e) {
                  errEl.textContent = e && e.message ? e.message : 'Не удалось удалить.';
                }
              } })
          ));
        }
      },
      buttons: [
        { label: 'Отмена', kind: 'ghost', onClick: function (close) { close(); } },
        { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
      ]
    });
  } catch (e) {
    console.warn('[Kairos/dictionaries] openDailyModal:', e);
  }
}

/* ---------- Сессия повторения ---------- */

async function openReviewSession(langId) {
  const u = ui;
  try {
    const today = todayStr();
    const queue = await buildQueue(langId, today);
    if (!queue.length) {
      u.openModal({
        title: 'Повторение',
        content: function (body) {
          body.appendChild(u.empty({ icon: 'check', title: 'Повторять нечего', text: 'К повторению на сегодня нет карточек.' }));
        },
        buttons: [{ label: 'Закрыть', kind: 'primary' }]
      });
      return;
    }

    let pos = 0;
    let revealed = false;
    let done = 0;
    let bodyEl = null;
    const total = queue.length;

    function draw() {
      if (!bodyEl) return;
      u.clear(bodyEl);
      if (pos >= queue.length) {
        bodyEl.appendChild(u.h('div', { class: 'kai-empty' },
          u.h('div', { class: 'kai-empty-icon' }, u.icon('check')),
          u.h('div', { class: 'kai-empty-title', text: 'Сессия завершена' }),
          u.h('div', { class: 'kai-empty-text', text: 'Повторено карточек: ' + done + '.' })
        ));
        return;
      }
      const item = queue[pos];
      const card = item.card;
      const word = item.word;
      const front = card.direction === 'fwd' ? word.foreign : word.native;
      const back = card.direction === 'fwd' ? word.native : word.foreign;

      const box = u.h('div', { class: 'kai-review-card' },
        u.h('div', { class: 'kai-review-progress', text: 'Карточка ' + (pos + 1) + ' из ' + total }),
        u.h('div', { class: 'kai-review-front', text: front })
      );

      if (revealed) {
        box.appendChild(u.h('div', { class: 'kai-review-back', text: back }));
        if (word.example) box.appendChild(u.h('div', { class: 'kai-review-example', text: word.example }));
        const btns = u.h('div', { class: 'kai-review-btns' });
        GRADES.forEach(function (g) {
          btns.appendChild(u.button(GRADE_NAMES[g], {
            kind: g === 'good' ? 'primary' : (g === 'again' ? 'danger' : 'secondary'),
            onClick: function () { applyAndNext(g); }
          }));
        });
        box.appendChild(btns);
      } else {
        box.appendChild(u.button('Показать ответ', { kind: 'primary', onClick: function () {
          revealed = true;
          draw();
        } }));
      }
      bodyEl.appendChild(box);
    }

    async function applyAndNext(grade) {
      const item = queue[pos];
      try {
        await applyGrade(item.card, grade, today);
        done += 1;
        pos += 1;
        revealed = false;
        draw();
      } catch (e) {
        console.warn('[Kairos/dictionaries] applyGrade:', e);
      }
    }

    u.openModal({
      title: 'Повторение',
      width: 560,
      content: function (body) {
        bodyEl = body;
        draw();
      },
      onClose: function () { refreshViews(); }
    });
  } catch (e) {
    console.warn('[Kairos/dictionaries] openReviewSession:', e);
  }
}

/* ---------- Самотест и отчёт ---------- */

async function selfTest() {
  const res = [];
  function ok(name, cond, detail) {
    res.push({ name: name, ok: !!cond, detail: detail == null ? '' : String(detail) });
  }

  ok('GRADES: 4 оценки', GRADES.length === 4);
  ok('GRADES: имена на месте', GRADES.every(function (g) { return !!GRADE_NAMES[g]; }));
  ok('WORD_KINDS: 2 типа', WORD_KINDS.length === 2);
  ok('DIRECTIONS: 2 направления', DIRECTIONS.length === 2);
  ok('CARD_STATES: 3 состояния', CARD_STATES.length === 3);

  ok('parseDateStrLocal валидна 2026-11-24', !!parseDateStrLocal('2026-11-24'));
  ok('parseDateStrLocal невалидна 2026-02-30', !parseDateStrLocal('2026-02-30'));
  ok('toDateStrLocal ↔ parseDateStrLocal', toDateStrLocal(parseDateStrLocal('2026-11-24')) === '2026-11-24');
  ok('addDaysLocal 31.01 + 1 = 01.02', addDaysLocal('2026-01-31', 1) === '2026-02-01');
  ok('addDaysLocal 31.12 + 1 = 01.01', addDaysLocal('2026-12-31', 1) === '2027-01-01');
  ok('daysBetween 01.01–01.02 = 31', daysBetween('2026-01-01', '2026-02-01') === 31);
  ok('fmtDate формат', fmtDate('2026-11-24') === '24.11.2026');
  ok('plural 1 слово', plural(1, 'слово', 'слова', 'слов') === 'слово');
  ok('plural 3 слова', plural(3, 'слово', 'слова', 'слов') === 'слова');
  ok('plural 11 слов', plural(11, 'слово', 'слова', 'слов') === 'слов');

  ok('efToNum(250) = 2.5', efToNum(250) === 2.5);
  ok('numToEf(2.5) = 250', numToEf(2.5) === 250);
  ok('numToEf ограничивает снизу', numToEf(1) === 130);
  ok('numToEf ограничивает сверху', numToEf(9) === 350);

  ok('baseInterval: новый good = 1', baseInterval({ reps: 0, interval: 0, ef: 250 }, 'good') === 1);
  ok('baseInterval: reps 1 good = 3', baseInterval({ reps: 1, interval: 1, ef: 250 }, 'good') === 3);
  ok('baseInterval: reps 2 good = 8', baseInterval({ reps: 2, interval: 3, ef: 250 }, 'good') === 8);
  ok('baseInterval: easy первый = 3', baseInterval({ reps: 0, interval: 0, ef: 250 }, 'easy') === 3);
  ok('baseInterval: easy reps 1 = 10', baseInterval({ reps: 1, interval: 3, ef: 250 }, 'easy') === 10);
  ok('baseInterval: hard reps 2 = 4', baseInterval({ reps: 2, interval: 3, ef: 250 }, 'hard') === 4);
  ok('baseInterval: again = 1', baseInterval({ reps: 5, interval: 40, ef: 250 }, 'again') === 1);

  ok('fuzzInterval: короткий без разброса', fuzzInterval(5, 1) === 5);
  ok('fuzzInterval: rand 0.5 без смещения', fuzzInterval(100, 0.5) === 100);
  ok('fuzzInterval: rand 1 → +5%', fuzzInterval(100, 1) === 105);
  ok('fuzzInterval: rand 0 → −5%', fuzzInterval(100, 0) === 95);
  ok('fuzzInterval: не больше 365', fuzzInterval(400, 1) === 365);

  ok('schedule good: EF не меняется', schedule({ reps: 0, interval: 0, ef: 250 }, 'good', { today: '2026-01-01', rand: 0.5 }).ef === 250);
  ok('schedule easy: EF +0.15', schedule({ reps: 0, interval: 0, ef: 250 }, 'easy', { today: '2026-01-01', rand: 0.5 }).ef === 265);
  ok('schedule hard: EF −0.15', schedule({ reps: 2, interval: 3, ef: 250 }, 'hard', { today: '2026-01-01', rand: 0.5 }).ef === 235);
  ok('schedule again: EF −0.20', schedule({ reps: 2, interval: 3, ef: 250 }, 'again', { today: '2026-01-01', rand: 0.5 }).ef === 230);
  ok('schedule again: провал и сброс', (function () {
    const r = schedule({ reps: 5, interval: 40, ef: 250, lapses: 1 }, 'again', { today: '2026-01-01', rand: 0.5 });
    return r.reps === 0 && r.lapses === 2 && r.interval === 1;
  })());
  ok('schedule good: reps 0→1', schedule({ reps: 0, interval: 0, ef: 250 }, 'good', { today: '2026-01-01', rand: 0.5 }).reps === 1);
  ok('schedule: due = сегодня + интервал', schedule({ reps: 0, interval: 0, ef: 250 }, 'good', { today: '2026-01-01', rand: 0.5 }).due === '2026-01-02');
  ok('schedule: интервал не больше 365', schedule({ reps: 9, interval: 400, ef: 250 }, 'good', { today: '2026-01-01', rand: 0.5 }).interval === 365);
  ok('schedule: EF не ниже 1.30', schedule({ reps: 9, interval: 10, ef: 130 }, 'again', { today: '2026-01-01', rand: 0.5 }).ef === 130);
  ok('schedule: EF не выше 3.50', schedule({ reps: 9, interval: 10, ef: 350 }, 'easy', { today: '2026-01-01', rand: 0.5 }).ef === 350);

  ok('validateLanguage пусто — ошибка', validateLanguage({}, null, []).length > 0);
  ok('validateLanguage имя — ок', validateLanguage({ name: 'Английский' }, null, []).length === 0);
  ok('validateLanguage длинное — ошибка', validateLanguage({ name: 'XXXXXXXXXX' + 'XXXXXXXXXX' + 'XXXXXXXXXX' + 'XXXXXXXXXX' + 'XXXXXXXXXX' }, null, []).length > 0);
  ok('validateLanguage дубль — ошибка', validateLanguage({ name: 'Английский' }, null, [{ id: 'dl1', name: 'английский' }]).length > 0);
  ok('validateLanguage skipId — ок', validateLanguage({ name: 'Английский' }, 'dl1', [{ id: 'dl1', name: 'Английский' }]).length === 0);

  ok('validateWord пусто — ошибка', validateWord({}, null, [], []).length > 0);
  ok('validateWord слово — ок', validateWord({ lang: 'dl1', foreign: 'apple', native: 'яблоко', kind: 'word' }, null, [], [{ id: 'dl1', name: 'Английский' }]).length === 0);
  ok('validateWord длинное иностранное — ошибка', validateWord({ lang: 'dl1', foreign: 'X' + 'X'.repeat(200), native: 'я', kind: 'word' }, null, [], [{ id: 'dl1', name: 'Английский' }]).length > 0);
  ok('validateWord без перевода — ошибка', validateWord({ lang: 'dl1', foreign: 'apple', kind: 'word' }, null, [], [{ id: 'dl1', name: 'Английский' }]).length > 0);
  ok('validateWord без языка — ошибка', validateWord({ foreign: 'apple', native: 'яблоко', kind: 'word' }, null, [], []).length > 0);
  ok('validateWord дубль — ошибка', validateWord({ lang: 'dl1', foreign: 'Apple', native: 'яблоко', kind: 'word' }, null, [{ id: 'dw1', lang: 'dl1', foreign: 'apple' }], [{ id: 'dl1', name: 'Английский' }]).length > 0);

  ok('validateDaily пусто — ошибка', validateDaily({}, null, []).length > 0);
  ok('validateDaily слово — ок', validateDaily({ date: '2026-11-24', text: 'эффект' }, null, []).length === 0);
  ok('validateDaily занятая дата — ошибка', validateDaily({ date: '2026-11-24', text: 'эффект' }, null, [{ id: 'dd1', date: '2026-11-24' }]).length > 0);
  ok('validateDaily skipId — ок', validateDaily({ date: '2026-11-24', text: 'эффект' }, 'dd1', [{ id: 'dd1', date: '2026-11-24' }]).length === 0);

  ok('computeStreak: 3 дня подряд', computeStreak(['2026-11-22', '2026-11-23', '2026-11-24'], '2026-11-24') === 3);
  ok('computeStreak: разрыв', computeStreak(['2026-11-20', '2026-11-23', '2026-11-24'], '2026-11-24') === 2);
  ok('computeStreak: пусто', computeStreak([], '2026-11-24') === 0);
  ok('computeStreak: вчера без сегодня', computeStreak(['2026-11-22', '2026-11-23'], '2026-11-24') === 2);

  const hc = heatCells([{ date: '2026-11-24' }, { date: '2026-11-24' }, { date: '2026-11-20' }], 30, '2026-11-24');
  ok('heatCells: 30 ячеек', hc.length === 30);
  ok('heatCells: последняя = сегодня', hc[29].date === '2026-11-24');
  ok('heatCells: считает повторы', hc[29].count === 2);
  ok('heatCells: первая = −29 дней', hc[0].date === '2026-10-26');

  const svg = heat30Svg(hc);
  ok('heat30Svg возвращает svg', svg.indexOf('<svg') === 0);
  ok('heat30Svg содержит 30 rect', (svg.match(/<rect/g) || []).length === 30);
  ok('escapeXml экранирует', escapeXml('<a & "b">') === '&lt;a &amp; &quot;b&quot;&gt;');

  ok('relativeDue сегодня', relativeDue('2026-11-24', '2026-11-24') === 'сегодня');
  ok('relativeDue завтра', relativeDue('2026-11-25', '2026-11-24') === 'завтра');
  ok('relativeDue через 3 дня', relativeDue('2026-11-27', '2026-11-24') === 'через 3 дня');
  ok('relativeDue 2 дня назад', relativeDue('2026-11-22', '2026-11-24') === '2 дня назад');

  ok('TABLE_LANGS = dict.languages', TABLE_LANGS === 'dict.languages');
  ok('TABLE_WORDS = dict.words', TABLE_WORDS === 'dict.words');
  ok('TABLE_CARDS = dict.cards', TABLE_CARDS === 'dict.cards');
  ok('TABLE_REVIEWS = dict.reviews', TABLE_REVIEWS === 'dict.reviews');
  ok('TABLE_DAILY = dict.daily', TABLE_DAILY === 'dict.daily');
  ok('LANG_COLUMNS: 5 столбцов', LANG_COLUMNS.length === 5);
  ok('WORD_COLUMNS: 7 столбцов', WORD_COLUMNS.length === 7);
  ok('CARD_COLUMNS: 10 столбцов', CARD_COLUMNS.length === 10);
  ok('REVIEW_COLUMNS: 7 столбцов', REVIEW_COLUMNS.length === 7);
  ok('DAILY_COLUMNS: 5 столбцов', DAILY_COLUMNS.length === 5);
  ok('WORD_COLUMNS: foreign обязателен', WORD_COLUMNS.some(function (c) { return c.name === 'foreign' && c.required; }));
  ok('CARD_COLUMNS: direction values', (CARD_COLUMNS.find(function (c) { return c.name === 'direction'; }) || {}).values.join(',') === 'fwd,rev');
  ok('NEW_PER_DAY = 10', NEW_PER_DAY === 10);
  ok('REVERSE_DELAY_DAYS = 1', REVERSE_DELAY_DAYS === 1);

  return res;
}

function buildReportText(rows, version) {
  const lines = ['Версия ' + version + ' · Проверок: ' + rows.length];
  rows.forEach(function (r) {
    lines.push((r.ok ? 'OK' : 'FAIL') + ' ' + r.name + (r.detail ? ' · ' + r.detail : ''));
  });
  return lines.join('\n');
}

function reportRow(u, r) {
  const k0 = u.h('div', { class: r.ok ? 'kai-st-ok' : 'kai-st-fail', text: r.ok ? 'OK' : 'FAIL' });
  const k1 = u.h('div', { class: 'kai-report-name', text: r.name });
  if (r.detail) return u.h('div', { class: 'kai-row' }, k0, k1, u.h('div', { class: 'kai-muted', text: r.detail }));
  return u.h('div', { class: 'kai-row' }, k0, k1);
}

async function openReport() {
  const u = ui;
  if (!u) return;
  let rows = [];
  try {
    rows = await selfTest();
  } catch (e) {
    rows = [{ name: 'Самотест упал: ' + (e && e.message ? e.message : String(e)), ok: false, detail: '' }];
  }
  const bound = plugin && plugin.manifest && plugin.manifest.version ? plugin.manifest.version : '0.10.2';
  const text = buildReportText(rows, bound);
  u.openModal({
    title: 'Самотест · Словари',
    width: 760,
    content: function (body) {
      body.appendChild(u.h('div', { class: 'kai-muted', text: 'Версия ' + bound + ' · Проверок: ' + rows.length }));
      const list = u.h('div', { class: 'kai-report kai-mt' });
      rows.forEach(function (r) { list.appendChild(reportRow(u, r)); });
      body.appendChild(list);
      body.appendChild(u.h('div', { class: 'kai-row kai-mt' },
        u.button('Копировать', { kind: 'primary', icon: 'copy', onClick: function () { copyToClipboard(text); } })
      ));
    },
    buttons: [{ label: 'Закрыть', kind: 'ghost' }]
  });
}

/* ---------- Регистрация ---------- */

function safeDefineAll() {
  if (!storage || typeof storage.defineTable !== 'function') return;
  const specs = [
    { name: TABLE_LANGS, folder: FOLDER_LANGS, idPrefix: 'dl', version: 1, history: {}, columns: LANG_COLUMNS },
    { name: TABLE_WORDS, folder: FOLDER_WORDS, idPrefix: 'dw', version: 1, history: {}, columns: WORD_COLUMNS },
    { name: TABLE_CARDS, folder: FOLDER_CARDS, idPrefix: 'dc', version: 1, history: {}, columns: CARD_COLUMNS },
    { name: TABLE_REVIEWS, folder: FOLDER_REVIEWS, idPrefix: 'dr', version: 1, history: {}, columns: REVIEW_COLUMNS },
    { name: TABLE_DAILY, folder: FOLDER_DAILY, idPrefix: 'dd', version: 1, history: {}, columns: DAILY_COLUMNS }
  ];
  specs.forEach(function (spec) {
    try { storage.defineTable(spec); }
    catch (e) { console.warn('[Kairos/dictionaries] defineTable ' + spec.name + ':', e && e.message ? e.message : e); }
  });
}

function registerCommands() {
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  const list = [
    { id: 'dictionaries-selftest', name: 'Словари: самотест', cb: openReport },
    { id: 'dictionaries-review', name: 'Словари: повторение', cb: function () { openReviewSession(null); } },
    { id: 'dictionaries-word', name: 'Словари: новое слово', cb: function () { openWordModal(null); } },
    { id: 'dictionaries-daily', name: 'Словари: слово дня', cb: function () { openDailyModal(null); } }
  ];
  list.forEach(function (c) {
    try { plugin.addCommand({ id: c.id, name: c.name, callback: c.cb }); }
    catch (e) { console.warn('[Kairos/dictionaries] addCommand ' + c.id + ':', e); }
  });
}

function init(pl) {
  plugin = pl;
  core = mod('core');
  storage = mod('storage');
  ui = mod('ui');
  safeDefineAll();
  registerUI();
  registerCommands();
}

function dispose() {
  plugin = null;
  core = null;
  storage = null;
  ui = null;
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
  renderDictionaries: renderDictionaries,
  schedule: schedule,
  baseInterval: baseInterval,
  fuzzInterval: fuzzInterval,
  addLanguage: addLanguage,
  updateLanguage: updateLanguage,
  archiveLanguage: archiveLanguage,
  deleteLanguage: deleteLanguage,
  listLanguages: listLanguages,
  addWord: addWord,
  updateWord: updateWord,
  deleteWord: deleteWord,
  listWords: listWords,
  listCards: listCards,
  ensureForwardCard: ensureForwardCard,
  ensureReverseCard: ensureReverseCard,
  applyGrade: applyGrade,
  addReview: addReview,
  listReviewsBetween: listReviewsBetween,
  buildQueue: buildQueue,
  computeStreak: computeStreak,
  heatCells: heatCells,
  heat30Svg: heat30Svg,
  validateLanguage: validateLanguage,
  validateWord: validateWord,
  validateDaily: validateDaily,
  findDaily: findDaily,
  addDaily: addDaily,
  updateDaily: updateDaily,
  deleteDaily: deleteDaily,
  PATCH_LABEL: PATCH_LABEL,
  TABLE_LANGS: TABLE_LANGS,
  TABLE_WORDS: TABLE_WORDS,
  TABLE_CARDS: TABLE_CARDS,
  TABLE_REVIEWS: TABLE_REVIEWS,
  TABLE_DAILY: TABLE_DAILY,
  NEW_PER_DAY: NEW_PER_DAY
};