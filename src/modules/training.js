'use strict';

/* KAIROS OS · training.js · Шаг 7 (0.7.3) · Тренировки
   KAI-PATCH-7B
   Подходы, 46 встроенных упражнений, свои упражнения,
   1ПМ по Эпли, объём по группам, неделя с понедельника. */

const TABLE_SETS = 'training.sets';
const TABLE_EX   = 'training.exercises';
const FOLDER_SETS = '50 Тренировки/Подходы';
const FOLDER_EX   = '50 Тренировки/Упражнения';
const MAX_NOTE_SET = 200;
const MAX_NOTE_EX  = 300;
const MAX_NAME_EX  = 60;
const ONERM_MAX_REPS = 10;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

const GROUPS = ['legs', 'chest', 'back', 'shoulders', 'arms', 'core'];
const GROUP_NAMES = {
  legs: 'Ноги', chest: 'Грудь', back: 'Спина',
  shoulders: 'Плечи', arms: 'Руки', core: 'Пресс'
};

const SET_COLUMNS = [
  { name: 'date',     label: 'Дата',        type: 'date', required: true },
  { name: 'exercise', label: 'Упражнение',  type: 'str',  maxLen: 64, required: true },
  { name: 'weight',   label: 'Вес',         type: 'int',  min: 0, max: 10000 },
  { name: 'reps',     label: 'Повторения',  type: 'int',  min: 0, max: 1000 },
  { name: 'note',     label: 'Заметка',     type: 'str',  maxLen: MAX_NOTE_SET },
  { name: 'created',  label: 'Создано',     type: 'date' }
];

const EX_COLUMNS = [
  { name: 'name',     label: 'Название',    type: 'str',  maxLen: MAX_NAME_EX, required: true },
  { name: 'group',    label: 'Группа',      type: 'enum', values: GROUPS.slice(), required: true },
  { name: 'kind',     label: 'Тип',         type: 'enum', values: ['w', 'bw'], required: true },
  { name: 'note',     label: 'Заметка',     type: 'str',  maxLen: MAX_NOTE_EX },
  { name: 'archived', label: 'Архив',       type: 'int',  min: 0, max: 1 },
  { name: 'created',  label: 'Создано',     type: 'date' }
];

const BASE_EXERCISES = [
  // legs (13)
  { code: 'b01', name: 'Приседания со штангой',       group: 'legs',      kind: 'w'  },
  { code: 'b02', name: 'Фронтальные приседания',      group: 'legs',      kind: 'w'  },
  { code: 'b03', name: 'Становая тяга',               group: 'legs',      kind: 'w'  },
  { code: 'b04', name: 'Румынская тяга',              group: 'legs',      kind: 'w'  },
  { code: 'b05', name: 'Жим ногами',                  group: 'legs',      kind: 'w'  },
  { code: 'b06', name: 'Выпады с гантелями',          group: 'legs',      kind: 'w'  },
  { code: 'b07', name: 'Болгарский выпад',            group: 'legs',      kind: 'w'  },
  { code: 'b08', name: 'Разгибание ног в тренажёре',  group: 'legs',      kind: 'w'  },
  { code: 'b09', name: 'Сгибание ног в тренажёре',    group: 'legs',      kind: 'w'  },
  { code: 'b10', name: 'Подъём на носки',             group: 'legs',      kind: 'w'  },
  { code: 'b11', name: 'Ягодичный мост',              group: 'legs',      kind: 'w'  },
  { code: 'b12', name: 'Становая тяга сумо',          group: 'legs',      kind: 'w'  },
  { code: 'b46', name: 'Разгибание ног одной ногой',  group: 'legs',      kind: 'w'  },
  // chest (8)
  { code: 'b13', name: 'Жим штанги лёжа',             group: 'chest',     kind: 'w'  },
  { code: 'b14', name: 'Жим гантелей лёжа',           group: 'chest',     kind: 'w'  },
  { code: 'b15', name: 'Жим на наклонной',            group: 'chest',     kind: 'w'  },
  { code: 'b16', name: 'Отжимания на брусьях',        group: 'chest',     kind: 'bw' },
  { code: 'b17', name: 'Отжимания от пола',           group: 'chest',     kind: 'bw' },
  { code: 'b18', name: 'Разводка гантелей',           group: 'chest',     kind: 'w'  },
  { code: 'b19', name: 'Пуловер',                     group: 'chest',     kind: 'w'  },
  { code: 'b45', name: 'Жим лёжа узким хватом',       group: 'chest',     kind: 'w'  },
  // back (8)
  { code: 'b20', name: 'Подтягивания',                group: 'back',      kind: 'bw' },
  { code: 'b21', name: 'Тяга штанги в наклоне',       group: 'back',      kind: 'w'  },
  { code: 'b22', name: 'Тяга гантели одной рукой',    group: 'back',      kind: 'w'  },
  { code: 'b23', name: 'Тяга верхнего блока',         group: 'back',      kind: 'w'  },
  { code: 'b24', name: 'Тяга нижнего блока',          group: 'back',      kind: 'w'  },
  { code: 'b25', name: 'Гиперэкстензия',              group: 'back',      kind: 'bw' },
  { code: 'b26', name: 'Шраги',                       group: 'back',      kind: 'w'  },
  { code: 'b43', name: 'Тяга Т-грифа',                group: 'back',      kind: 'w'  },
  // shoulders (5)
  { code: 'b27', name: 'Жим штанги стоя',             group: 'shoulders', kind: 'w'  },
  { code: 'b28', name: 'Жим гантелей сидя',           group: 'shoulders', kind: 'w'  },
  { code: 'b29', name: 'Махи гантелями в стороны',    group: 'shoulders', kind: 'w'  },
  { code: 'b30', name: 'Махи гантелями в наклоне',    group: 'shoulders', kind: 'w'  },
  { code: 'b31', name: 'Жим Арнольда',                group: 'shoulders', kind: 'w'  },
  // arms (7)
  { code: 'b32', name: 'Подъём штанги на бицепс',     group: 'arms',      kind: 'w'  },
  { code: 'b33', name: 'Подъём гантелей на бицепс',   group: 'arms',      kind: 'w'  },
  { code: 'b34', name: 'Молотки',                     group: 'arms',      kind: 'w'  },
  { code: 'b35', name: 'Французский жим',             group: 'arms',      kind: 'w'  },
  { code: 'b36', name: 'Разгибание на трицепс (блок)', group: 'arms',     kind: 'w'  },
  { code: 'b37', name: 'Отжимания узким хватом',      group: 'arms',      kind: 'bw' },
  { code: 'b44', name: 'Сгибание рук на скамье Скотта', group: 'arms',    kind: 'w'  },
  // core (5)
  { code: 'b38', name: 'Скручивания',                 group: 'core',      kind: 'bw' },
  { code: 'b39', name: 'Планка',                      group: 'core',      kind: 'bw' },
  { code: 'b40', name: 'Подъём ног в висе',           group: 'core',      kind: 'bw' },
  { code: 'b41', name: 'Велосипед',                   group: 'core',      kind: 'bw' },
  { code: 'b42', name: 'Боковая планка',              group: 'core',      kind: 'bw' }
];

let bound = null;
let lastRegisterError = '';
let lastOpenError = '';
let tableRegistered = false;

function init(plugin) {
  bound = plugin;
  try { registerTables(); } catch (e) { console.warn('[Kairos/training] defineTable:', e); }
  try { registerUI(); } catch (e) { console.warn('[Kairos/training] registerSection:', e); }
  try { registerCommand(); } catch (e) { console.warn('[Kairos/training] addCommand:', e); }
}

function dispose() { bound = null; }

function mod(name) {
  if (!bound) return null;
  const pg = bound.pg;
  if (!pg) return null;
  const m = pg.modules;
  if (!m) return null;
  if (typeof m.get === 'function') return m.get(name) || null;
  return m[name] || null;
}
function storage() { return mod('storage'); }
function uiMod()   { return mod('ui'); }
function viewsMod(){ return mod('views'); }
function refreshViews() {
  const v = viewsMod();
  if (v && typeof v.refreshViews === 'function') v.refreshViews();
}

// ===== Даты =====
function parseDateStrLocal(s) {
  if (!s || typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return isNaN(d.getTime()) ? null : d;
}
function isValidDateLocal(s) {
  const d = parseDateStrLocal(s);
  if (!d) return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  return d.getFullYear() === Number(m[1]) && (d.getMonth() + 1) === Number(m[2]) && d.getDate() === Number(m[3]);
}
function toDateStrLocal(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function currentDateStr() { return toDateStrLocal(new Date()); }
function currentYear() { return new Date().getFullYear(); }
function fmtDate(s) {
  const d = parseDateStrLocal(s);
  if (!d) return s || '—';
  return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
}
function startOfWeek(dateStr) {
  const d = parseDateStrLocal(dateStr);
  if (!d) return null;
  const wd = d.getDay();
  const shift = (wd === 0) ? -6 : (1 - wd);
  d.setDate(d.getDate() + shift);
  return toDateStrLocal(d);
}
function weekEnd(mondayStr) {
  const d = parseDateStrLocal(mondayStr);
  if (!d) return null;
  d.setDate(d.getDate() + 6);
  return toDateStrLocal(d);
}
function weekRange(dateStr) {
  const monday = startOfWeek(dateStr);
  if (!monday) return null;
  return { monday: monday, sunday: weekEnd(monday) };
}
function formatWeekLabel(mondayStr) {
  const m = parseDateStrLocal(mondayStr);
  if (!m) return '—';
  const su = parseDateStrLocal(weekEnd(mondayStr));
  const left = String(m.getDate()).padStart(2, '0') + '.' + String(m.getMonth() + 1).padStart(2, '0');
  const right = String(su.getDate()).padStart(2, '0') + '.' + String(su.getMonth() + 1).padStart(2, '0') + '.' + su.getFullYear();
  return left + ' – ' + right;
}

// ===== Базовые упражнения =====
function baseMap() {
  const m = {};
  for (let i = 0; i < BASE_EXERCISES.length; i++) m[BASE_EXERCISES[i].code] = BASE_EXERCISES[i];
  return m;
}
function findExercise(code) {
  if (!code) return null;
  const b = baseMap();
  if (b[code]) return b[code];
  if (code.indexOf('u:') === 0) {
    const id = code.slice(2);
    const all = customCache || [];
    for (let i = 0; i < all.length; i++) {
      if (all[i].id === id || all[i].code === code) {
        return { code: code, name: all[i].name, group: all[i].group, kind: all[i].kind, custom: true, id: all[i].id, archived: Number(all[i].archived) === 1 };
      }
    }
  }
  return null;
}
function exerciseLabel(code) {
  const e = findExercise(code);
  return e ? e.name : 'Удалённое упражнение';
}
function exerciseGroup(code) {
  const e = findExercise(code);
  return e ? e.group : null;
}
function exerciseKind(code) {
  const e = findExercise(code);
  return e ? e.kind : null;
}

let customCache = [];

// ===== Объём, 1ПМ =====
function volumeSet(rec) {
  if (!rec) return 0;
  const reps = Number(rec.reps) || 0;
  if (reps <= 0) return 0;
  const kind = rec.kind || exerciseKind(rec.exercise);
  const w = Number(rec.weight) || 0;
  if (kind === 'bw') return reps;
  return (w / 10) * reps;
}
function volumeForSets(sets) {
  if (!Array.isArray(sets)) return 0;
  let s = 0;
  for (let i = 0; i < sets.length; i++) s += volumeSet(sets[i]);
  return s;
}
function oneRepMax(weightTenths, reps) {
  const w = Number(weightTenths) || 0;
  const r = Number(reps) || 0;
  if (w <= 0 || r <= 0 || r > ONERM_MAX_REPS) return null;
  return (w / 10) * (1 + r / 30);
}
function bestOneRepMax(sets, code) {
  if (!Array.isArray(sets)) return null;
  let best = null;
  for (let i = 0; i < sets.length; i++) {
    if (code && sets[i].exercise !== code) continue;
    const k = sets[i].kind || exerciseKind(sets[i].exercise);
    if (k !== 'w') continue;
    const orm = oneRepMax(sets[i].weight, sets[i].reps);
    if (orm == null) continue;
    if (best == null || orm > best) best = orm;
  }
  return best;
}
function groupVolume(sets) {
  const out = {};
  for (let g = 0; g < GROUPS.length; g++) out[GROUPS[g]] = 0;
  if (!Array.isArray(sets)) return out;
  for (let i = 0; i < sets.length; i++) {
    const g = exerciseGroup(sets[i].exercise);
    if (!g) continue;
    out[g] += volumeSet(sets[i]);
  }
  return out;
}
function totalSetsForWeek(sets) {
  if (!Array.isArray(sets)) return 0;
  return sets.length;
}
function daysWithTraining(sets) {
  if (!Array.isArray(sets)) return 0;
  const uniq = {};
  for (let i = 0; i < sets.length; i++) uniq[sets[i].date] = 1;
  return Object.keys(uniq).length;
}

// ===== Валидация =====
function validateSet(rec) {
  const errors = [];
  if (!rec || typeof rec !== 'object') { errors.push('Нет данных подхода'); return errors; }
  if (!rec.date || !isValidDateLocal(rec.date)) errors.push('Дата: укажите дату в формате ГГГГ-ММ-ДД');
  if (!rec.exercise) errors.push('Упражнение: обязательное поле');
  else if (!findExercise(rec.exercise)) errors.push('Упражнение: не найдено в справочнике');
  const w = Number(rec.weight);
  if (rec.weight !== undefined && rec.weight !== null && rec.weight !== '') {
    if (!isFinite(w) || w < 0) errors.push('Вес: неотрицательное число');
    else if (w > 10000) errors.push('Вес: не более 1000 кг');
  }
  const r = Number(rec.reps);
  if (rec.reps !== undefined && rec.reps !== null && rec.reps !== '') {
    if (!isFinite(r) || r < 0) errors.push('Повторения: неотрицательное число');
    else if (r > 1000) errors.push('Повторения: не более 1000');
  }
  if (rec.note && String(rec.note).length > MAX_NOTE_SET) errors.push('Заметка: не более ' + MAX_NOTE_SET + ' символов');
  return errors;
}

function validateCustomExercise(spec) {
  const errors = [];
  if (!spec || typeof spec !== 'object') { errors.push('Нет данных упражнения'); return errors; }
  const name = (spec.name || '').trim();
  if (!name || name.length === 0) errors.push('Название: обязательное поле');
  else if (name.length > MAX_NAME_EX) errors.push('Название: не более ' + MAX_NAME_EX + ' символов');
  if (GROUPS.indexOf(spec.group) < 0) errors.push('Группа: одно из ' + GROUPS.join(', '));
  if (spec.kind !== 'w' && spec.kind !== 'bw') errors.push('Тип: w или bw');
  if (spec.note && String(spec.note).length > MAX_NOTE_EX) errors.push('Заметка: не более ' + MAX_NOTE_EX + ' символов');
  return errors;
}

// ===== Таблицы =====
function registerTables() {
  const S = storage();
  if (!S) { lastRegisterError = 'storage недоступен'; tableRegistered = false; return; }
  try {
    S.defineTable({
      name: TABLE_EX, title: 'Свои упражнения', folder: FOLDER_EX,
      idPrefix: 'ex', version: 1, history: [], columns: EX_COLUMNS
    });
    S.defineTable({
      name: TABLE_SETS, title: 'Подходы', folder: FOLDER_SETS,
      idPrefix: 'ts', version: 1, history: [], columns: SET_COLUMNS
    });
    tableRegistered = true;
    lastRegisterError = '';
  } catch (e) {
    tableRegistered = false;
    lastRegisterError = (e && e.message) ? String(e.message) : String(e);
    throw e;
  }
}

async function openSets(year) {
  const S = storage();
  if (!S) { lastOpenError = 'storage недоступен'; return null; }
  try {
    const t = await S.open(TABLE_SETS, year);
    lastOpenError = '';
    return t;
  } catch (e) {
    lastOpenError = (e && e.message) ? String(e.message) : String(e);
    return null;
  }
}

async function openEx() {
  const S = storage();
  if (!S) { lastOpenError = 'storage недоступен'; return null; }
  try {
    const t = await S.open(TABLE_EX, currentYear());
    lastOpenError = '';
    return t;
  } catch (e) {
    lastOpenError = (e && e.message) ? String(e.message) : String(e);
    return null;
  }
}

async function refreshCustomCache() {
  const tbl = await openEx();
  if (!tbl) { customCache = []; return customCache; }
  const rows = tbl.all() || [];
  customCache = rows.map(function (r) {
    return { id: r.id, code: 'u:' + r.id, name: r.name, group: r.group, kind: r.kind, note: r.note || '', archived: Number(r.archived) || 0 };
  });
  return customCache;
}

async function allExercises(includeArchived) {
  await refreshCustomCache();
  const out = BASE_EXERCISES.slice();
  for (let i = 0; i < customCache.length; i++) {
    if (!includeArchived && customCache[i].archived === 1) continue;
    out.push({ code: customCache[i].code, name: customCache[i].name, group: customCache[i].group, kind: customCache[i].kind, custom: true, id: customCache[i].id, archived: customCache[i].archived });
  }
  return out;
}

async function listAllSets() {
  const S = storage();
  if (!S) return [];
  const years = (typeof S.listYears === 'function') ? (await S.listYears(TABLE_SETS)) : []; // listYears асинхронная
  const all = [];
  for (let i = 0; i < years.length; i++) {
    const t = await openSets(years[i]);
    if (!t) continue;
    const rows = t.all() || [];
    for (let j = 0; j < rows.length; j++) all.push(rows[j]);
  }
  all.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  return all;
}

async function setsForWeek(mondayStr) {
  const monday = mondayStr || startOfWeek(currentDateStr());
  const sunday = weekEnd(monday);
  const all = await listAllSets();
  return all.filter(function (s) { return s.date >= monday && s.date <= sunday; });
}

async function listSetsByDate(dateStr) {
  const all = await listAllSets();
  return all.filter(function (s) { return s.date === dateStr; });
}

async function getSet(id) {
  const all = await listAllSets();
  for (let i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
  return null;
}

async function addSet(rec) {
  const S = storage();
  if (!S) return { ok: false, errors: ['storage недоступен'] };
  await refreshCustomCache();
  const errs = validateSet(rec);
  if (errs.length) return { ok: false, errors: errs };
  const year = Number(rec.date.slice(0, 4));
  const t = await openSets(year);
  if (!t) return { ok: false, errors: ['Таблица недоступна'] };
  const record = Object.assign({}, rec);
  if (!record.created) record.created = currentDateStr();
  const saved = await t.add(record);
  if (typeof S.flushAll === 'function') S.flushAll();
  refreshViews();
  return { ok: true, errors: [], record: saved };
}

async function updateSet(id, rec) {
  const S = storage();
  if (!S) return { ok: false, errors: ['storage недоступен'] };
  await refreshCustomCache();
  const cur = await getSet(id);
  if (!cur) return { ok: false, errors: ['Подход не найден'] };
  const errs = validateSet(rec);
  if (errs.length) return { ok: false, errors: errs };
  const year = Number(rec.date.slice(0, 4));
  const t = await openSets(year);
  if (!t) return { ok: false, errors: ['Таблица недоступна'] };
  const saved = await t.update(id, rec);
  if (typeof S.flushAll === 'function') S.flushAll();
  refreshViews();
  return { ok: true, errors: [], record: saved };
}

async function deleteSet(id) {
  const S = storage();
  if (!S) return { ok: false, errors: ['storage недоступен'] };
  const cur = await getSet(id);
  if (!cur) return { ok: false, errors: ['Подход не найден'] };
  const year = Number(cur.date.slice(0, 4));
  const t = await openSets(year);
  if (!t) return { ok: false, errors: ['Таблица недоступна'] };
  await t.remove(id);
  if (typeof S.flushAll === 'function') S.flushAll();
  refreshViews();
  return { ok: true, errors: [] };
}

async function addCustomExercise(spec) {
  const S = storage();
  if (!S) return { ok: false, errors: ['storage недоступен'] };
  const errs = validateCustomExercise(spec);
  if (errs.length) return { ok: false, errors: errs };
  const t = await openEx();
  if (!t) return { ok: false, errors: ['Таблица недоступна'] };
  const rec = {
    name: spec.name.trim(),
    group: spec.group,
    kind: spec.kind,
    note: spec.note || '',
    archived: 0,
    created: currentDateStr()
  };
  const saved = await t.add(rec);
  if (typeof S.flushAll === 'function') S.flushAll();
  await refreshCustomCache();
  refreshViews();
  return { ok: true, errors: [], record: saved };
}

async function updateCustomExercise(id, spec) {
  const S = storage();
  if (!S) return { ok: false, errors: ['storage недоступен'] };
  const errs = validateCustomExercise(spec);
  if (errs.length) return { ok: false, errors: errs };
  const t = await openEx();
  if (!t) return { ok: false, errors: ['Таблица недоступна'] };
  const cur = t.get(id);
  if (!cur) return { ok: false, errors: ['Упражнение не найдено'] };
  const rec = Object.assign({}, cur, { name: spec.name.trim(), group: spec.group, kind: spec.kind, note: spec.note || '' });
  await t.update(id, rec);
  if (typeof S.flushAll === 'function') S.flushAll();
  await refreshCustomCache();
  refreshViews();
  return { ok: true, errors: [] };
}

async function deleteCustomExercise(id) {
  const S = storage();
  if (!S) return { ok: false, errors: ['storage недоступен'] };
  const t = await openEx();
  if (!t) return { ok: false, errors: ['Таблица недоступна'] };
  const cur = t.get(id);
  if (!cur) return { ok: false, errors: ['Упражнение не найдено'] };
  const code = 'u:' + id;
  const all = await listAllSets();
  const used = all.filter(function (s) { return s.exercise === code; }).length;
  if (used > 0) return { ok: false, errors: ['Используется в ' + used + ' подходах. Удаление невозможно.'] };
  await t.remove(id);
  if (typeof S.flushAll === 'function') S.flushAll();
  await refreshCustomCache();
  refreshViews();
  return { ok: true, errors: [] };
}

// ===== Интерфейс =====
function kvRow(ui, k, v) {
  const row = ui.h('div', { class: 'kai-kv' });
  row.appendChild(ui.h('div', { class: 'kai-kv-k', text: k }));
  row.appendChild(ui.h('div', { class: 'kai-kv-v', text: v }));
  return row;
}

async function renderTraining(bodyEl) {
  const ui = uiMod();
  if (!ui || !bodyEl) return;
  ui.clear(bodyEl);

  await refreshCustomCache();

  const today = currentDateStr();
  const week = weekRange(today);
  const sets = await setsForWeek(week.monday);
  const totalVol = volumeForSets(sets);
  const best1rm = bestOneRepMax(sets, null);
  const days = daysWithTraining(sets);

  const hero = ui.h('div', { class: 'kai-hero' });
  hero.appendChild(ui.h('div', { class: 'kai-hero-title', text: 'Тренировки' }));
  hero.appendChild(ui.h('div', { class: 'kai-hero-text', text: 'Текущая неделя: ' + formatWeekLabel(week.monday) + ' · с понедельника' }));
  bodyEl.appendChild(hero);

  const stats = ui.h('div', { class: 'kai-grid kai-col-12 kai-mt kai-stats-4' });
  stats.appendChild(ui.stat({ label: 'Подходов', value: String(totalSetsForWeek(sets)), hint: 'за неделю' }));
  stats.appendChild(ui.stat({ label: 'Объём', value: Math.round(totalVol) + ' кг', hint: 'вес × повторения' }));
  stats.appendChild(ui.stat({ label: 'Лучший 1ПМ', value: (best1rm == null ? '—' : (Math.round(best1rm * 10) / 10).toFixed(1) + ' кг'), hint: 'по Эпли, повторения ≤ 10' }));
  stats.appendChild(ui.stat({ label: 'Дней', value: String(days), hint: 'с тренировкой' }));
  bodyEl.appendChild(stats);

  const actions = ui.h('div', { class: 'kai-row kai-mt' });
  actions.appendChild(ui.button('Записать подход', { kind: 'primary', onClick: function () { openSetModal(); } }));
  actions.appendChild(ui.button('Новое упражнение', { kind: 'ghost', onClick: function () { openCustomExModal(); } }));
  bodyEl.appendChild(actions);

  // Объём по группам
  const volCard = ui.card({ title: 'Объём по группам', subtitle: 'за неделю', icon: 'dumbbell', class: 'kai-mt' });
  const gv = groupVolume(sets);
  const maxv = Math.max.apply(null, GROUPS.map(function (g) { return gv[g] || 0; })) || 1;
  GROUPS.forEach(function (g) {
    const val = gv[g] || 0;
    const row = ui.h('div', { class: 'kai-mt' });
    const head = ui.h('div', { class: 'kai-row' });
    head.appendChild(ui.h('span', { text: GROUP_NAMES[g] }));
    head.appendChild(ui.h('span', { class: 'kai-muted', text: ' ' + Math.round(val) + ' кг' }));
    row.appendChild(head);
    row.appendChild(ui.bar({ value: val / maxv * 100, height: 8 }));
    volCard.appendChild(row);
  });
  bodyEl.appendChild(volCard);

  // Список подходов недели
  const setsCard = ui.card({ title: 'Подходы недели', subtitle: formatWeekLabel(week.monday), icon: 'check', class: 'kai-mt' });
  if (!sets.length) {
    setsCard.appendChild(ui.h('div', { class: 'kai-muted', text: 'На этой неделе подходов нет.' }));
  } else {
    const tbl = ui.h('table', { class: 'kai-table' });
    const thead = ui.h('thead', {});
    const trh = ui.h('tr', {});
    ['Дата', 'Упражнение', 'Группа', 'Вес × повторы', 'Объём', '1ПМ', 'Действия'].forEach(function (t) {
      trh.appendChild(ui.h('th', { text: t }));
    });
    thead.appendChild(trh); tbl.appendChild(thead);
    const tbody = ui.h('tbody', {});
    sets.forEach(function (rec) {
      const ex = findExercise(rec.exercise);
      const kind = (ex && ex.kind) || 'w';
      const tr = ui.h('tr', {});
      tr.appendChild(ui.h('td', { text: fmtDate(rec.date) }));
      tr.appendChild(ui.h('td', { text: ex ? ex.name : 'Удалённое упражнение' }));
      tr.appendChild(ui.h('td', { text: ex ? GROUP_NAMES[ex.group] : '—' }));
      const wTxt = kind === 'bw' ? 'собств.' : ((Number(rec.weight) / 10).toFixed(1) + ' кг');
      tr.appendChild(ui.h('td', { text: wTxt + ' × ' + (Number(rec.reps) || 0) }));
      tr.appendChild(ui.h('td', { text: Math.round(volumeSet(rec)) + ' кг' }));
      const orm = oneRepMax(rec.weight, rec.reps);
      tr.appendChild(ui.h('td', { text: orm == null ? '—' : orm.toFixed(1) }));
      const act = ui.h('td', {});
      act.appendChild(ui.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openSetModal(rec); } }));
      act.appendChild(ui.button('Удалить', { kind: 'danger', small: true, onClick: function () { openDeleteSetModal(rec); } }));
      tr.appendChild(act);
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    setsCard.appendChild(tbl);
  }
  bodyEl.appendChild(setsCard);

  // Свои упражнения
  const exCard = ui.card({ title: 'Свои упражнения', subtitle: 'пользовательские', icon: 'dumbbell', class: 'kai-mt' });
  await refreshCustomCache();
  if (!customCache.length) {
    exCard.appendChild(ui.h('div', { class: 'kai-muted', text: 'Добавляйте свои упражнения — они появятся в списке при записи подхода.' }));
  } else {
    customCache.forEach(function (ex) {
      const row = ui.h('div', { class: 'kai-row kai-mt' });
      row.appendChild(ui.h('span', { text: ex.name + ' · ' + GROUP_NAMES[ex.group] + (ex.archived ? ' · архив' : '') }));
      const a = ui.h('div', {});
      a.appendChild(ui.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openCustomExModal(ex); } }));
      a.appendChild(ui.button('Удалить', { kind: 'danger', small: true, onClick: function () { openDeleteExModal(ex); } }));
      row.appendChild(a);
      exCard.appendChild(row);
    });
  }
  bodyEl.appendChild(exCard);

  bodyEl.appendChild(ui.h('div', { class: 'kai-hint kai-mt', text: 'Объём подхода для упражнений с весом = вес × повторения. Для упражнений с собственным весом объём = повторения. 1ПМ рассчитывается по формуле Эпли только при повторениях не более 10.' }));
}

// ===== Модалки =====
function fieldInput(ui, label, type, value, opts) {
  const wrap = ui.h('div', { class: 'kai-field' });
  wrap.appendChild(ui.h('div', { class: 'kai-field-label', text: label }));
  const inp = ui.h('input', { class: 'kai-input', type: type });
  if (opts) {
    if (opts.step != null) inp.setAttribute('step', String(opts.step));
    if (opts.min != null)  inp.setAttribute('min', String(opts.min));
    if (opts.max != null)  inp.setAttribute('max', String(opts.max));
  }
  if (value !== undefined && value !== null) inp.value = String(value);
  wrap.appendChild(inp);
  return { wrap: wrap, input: inp, get: function () { return inp.value; } };
}

function fieldSelect(ui, label, options, selected) {
  const wrap = ui.h('div', { class: 'kai-field' });
  wrap.appendChild(ui.h('div', { class: 'kai-field-label', text: label }));
  const sel = ui.h('select', { class: 'kai-input' });
  options.forEach(function (o) {
    const opt = ui.h('option', { value: o.value, text: o.label });
    if (o.value === selected) opt.selected = true;
    sel.appendChild(opt);
  });
  wrap.appendChild(sel);
  return { wrap: wrap, input: sel, get: function () { return sel.value; } };
}

async function openSetModal(existing) {
  const ui = uiMod();
  if (!ui) return;

  const exList = await allExercises(false);
  const opts = exList.map(function (e) {
    return { value: e.code, label: e.name + ' · ' + GROUP_NAMES[e.group] };
  });

  const f = {};
  let noteInput = null;

  ui.openModal({
    title: existing ? 'Изменить подход' : 'Записать подход',
    width: 600,
    content: function (body) {
      const grid = ui.h('div', { class: 'kai-form-grid' });

      f.date = fieldInput(ui, 'Дата', 'date', existing ? existing.date : currentDateStr());
      grid.appendChild(f.date.wrap);

      f.exercise = fieldSelect(ui, 'Упражнение', opts, existing ? existing.exercise : (opts[0] && opts[0].value));
      grid.appendChild(f.exercise.wrap);

      const cur = existing ? existing.exercise : (opts[0] && opts[0].value);
      const curKind = exerciseKind(cur);
      const known = curKind != null;

      f.weight = fieldInput(ui, 'Вес, кг', 'number', existing && existing.weight ? (Number(existing.weight) / 10).toFixed(1) : '', { step: 0.1, min: 0, max: 1000 });
      grid.appendChild(f.weight.wrap);

      f.reps = fieldInput(ui, 'Повторения', 'number', existing && existing.reps != null ? String(existing.reps) : '', { step: 1, min: 0, max: 1000 });
      grid.appendChild(f.reps.wrap);

      if (known && curKind === 'bw') f.weight.wrap.style.display = 'none';

      f.exercise.input.addEventListener('change', function () {
        const k = exerciseKind(f.exercise.get());
        f.weight.wrap.style.display = (k === 'bw') ? 'none' : '';
      });

      const noteWrap = ui.h('div', { class: 'kai-field' });
      noteWrap.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Заметка' }));
      const ta = ui.h('textarea', { class: 'kai-textarea' });
      if (existing && existing.note) ta.value = existing.note;
      noteWrap.appendChild(ta);
      noteInput = ta;
      grid.appendChild(noteWrap);

      body.appendChild(grid);
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      {
        label: 'Сохранить', kind: 'primary',
        onClick: async function () {
          const rec = { date: f.date.get().trim(), exercise: f.exercise.get() };
          const ws = (f.weight.get() || '').trim().replace(',', '.');
          if (ws !== '') { const w = Number(ws); if (isFinite(w)) rec.weight = Math.round(w * 10); }
          const rs = (f.reps.get() || '').trim();
          if (rs !== '') { const r = Number(rs); if (isFinite(r)) rec.reps = r; }
          if (noteInput && noteInput.value.trim()) rec.note = noteInput.value.trim();
          const res = existing
            ? await updateSet(existing.id, Object.assign({}, existing, rec))
            : await addSet(rec);
          if (!res.ok) return false;
          try { refreshViews(); } catch (e) { }
          return true;
        }
      }
    ]
  });
}

function openDeleteSetModal(rec) {
  const ui = uiMod();
  if (!ui) return;
  ui.openModal({
    title: 'Удалить подход?',
    width: 440,
    content: function (body) {
      body.appendChild(ui.h('div', { text: exerciseLabel(rec.exercise) + ' от ' + fmtDate(rec.date) + ' будет удалён.' }));
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      {
        label: 'Удалить', kind: 'danger',
        onClick: async function () {
          const res = await deleteSet(rec.id);
          if (!res.ok) return false;
          try { refreshViews(); } catch (e) { }
          return true;
        }
      }
    ]
  });
}

function openCustomExModal(existing) {
  const ui = uiMod();
  if (!ui) return;

  const groupOpts = GROUPS.map(function (g) { return { value: g, label: GROUP_NAMES[g] }; });
  const kindOpts = [
    { value: 'w', label: 'С весом' },
    { value: 'bw', label: 'Собственный вес' }
  ];

  const f = {};
  let noteInput = null;

  ui.openModal({
    title: existing ? 'Изменить упражнение' : 'Новое упражнение',
    width: 560,
    content: function (body) {
      const grid = ui.h('div', { class: 'kai-form-grid' });

      f.name = fieldInput(ui, 'Название', 'text', existing ? existing.name : '');
      grid.appendChild(f.name.wrap);

      f.group = fieldSelect(ui, 'Группа', groupOpts, existing ? existing.group : 'legs');
      grid.appendChild(f.group.wrap);

      f.kind = fieldSelect(ui, 'Тип', kindOpts, existing ? existing.kind : 'w');
      grid.appendChild(f.kind.wrap);

      const noteWrap = ui.h('div', { class: 'kai-field' });
      noteWrap.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Заметка' }));
      const ta = ui.h('textarea', { class: 'kai-textarea' });
      if (existing && existing.note) ta.value = existing.note;
      noteWrap.appendChild(ta);
      noteInput = ta;
      grid.appendChild(noteWrap);

      body.appendChild(grid);
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      {
        label: 'Сохранить', kind: 'primary',
        onClick: async function () {
          const spec = { name: f.name.get(), group: f.group.get(), kind: f.kind.get(), note: noteInput ? noteInput.value : '' };
          const res = existing
            ? await updateCustomExercise(existing.id, spec)
            : await addCustomExercise(spec);
          if (!res.ok) return false;
          try { refreshViews(); } catch (e) { }
          return true;
        }
      }
    ]
  });
}

function openDeleteExModal(ex) {
  const ui = uiMod();
  if (!ui) return;
  ui.openModal({
    title: 'Удалить упражнение?',
    width: 460,
    content: function (body) {
      body.appendChild(ui.h('div', { text: 'Упражнение «' + ex.name + '» будет удалено.' }));
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      {
        label: 'Удалить', kind: 'danger',
        onClick: async function () {
          const res = await deleteCustomExercise(ex.id);
          if (!res.ok) { alert((res.errors || []).join('\n')); return false; }
          try { refreshViews(); } catch (e) { }
          return true;
        }
      }
    ]
  });
}

// ===== Регистрация =====
function registerUI() {
  const v = viewsMod();
  if (!v || typeof v.registerSection !== 'function') return;
  v.registerSection({
    id: 'training', group: 'life', title: 'Тренировки', icon: 'dumbbell', step: 7,
    render: function (bodyEl) { return renderTraining(bodyEl); }
  });
}

function registerCommand() {
  if (!bound || !bound.addCommand) return;
  bound.addCommand({
    id: 'training-selftest',
    name: 'Самотест тренировок',
    callback: function () { openReport(); }
  });
}

async function openReport() {
  const ui = uiMod();
  if (!ui) return;
  const r = await selfTest();
  ui.openModal({
    title: 'Самотест тренировок',
    width: 760,
    content: function (body) {
      const ok = r.results.filter(function (x) { return x.ok; }).length;
      body.appendChild(ui.h('div', { class: 'kai-report', text: 'Версия 0.7.3 · Проверок: ' + r.results.length + ' · OK: ' + ok }));
      r.results.forEach(function (x, i) {
        const row = ui.h('div', { class: 'kai-row kai-mt' });
        row.appendChild(ui.h('div', { class: (x.ok ? 'kai-st-ok' : 'kai-st-fail'), text: (x.ok ? 'OK' : 'ОШИБКА') + ' ' + (i + 1) + '. ' + x.name }));
        if (x.info) row.appendChild(ui.h('div', { class: 'kai-muted', text: String(x.info) }));
        body.appendChild(row);
      });
    },
    buttons: [
      {
        label: 'Копировать отчёт', kind: 'primary',
        onClick: function () {
          const ok = r.results.filter(function (x) { return x.ok; }).length;
          const lines = ['САМОТЕСТ ТРЕНИРОВОК', 'Версия плагина: 0.7.3', 'РЕЗУЛЬТАТ: ' + ok + ' из ' + r.results.length];
          r.results.forEach(function (x, i) {
            lines.push((x.ok ? 'OK' : 'ОШИБКА') + ' ' + (i + 1) + '. ' + x.name + (x.info ? ' :: ' + x.info : ''));
          });
          const txt = lines.join('\n');
          try { navigator.clipboard.writeText(txt); } catch (e) { }
          return false;
        }
      }
    ]
  });
}

// ===== Самотест =====
async function selfTest() {
  const results = [];
  function add(name, fn) {
    const item = { name: name, ok: false, info: '' };
    try {
      const r = fn();
      if (r && typeof r === 'object' && typeof r.ok === 'boolean') { item.ok = r.ok; item.info = r.info == null ? '' : String(r.info); }
      else { item.ok = !!r; }
    } catch (e) { item.info = 'Ошибка: ' + ((e && e.message) ? e.message : String(e)); }
    results.push(item);
  }
  async function addAsync(name, fn) {
    const item = { name: name, ok: false, info: '' };
    try {
      const r = await fn();
      if (r && typeof r === 'object' && typeof r.ok === 'boolean') { item.ok = r.ok; item.info = r.info == null ? '' : String(r.info); }
      else { item.ok = !!r; }
    } catch (e) { item.info = 'Ошибка: ' + ((e && e.message) ? e.message : String(e)); }
    results.push(item);
  }

  // Неделя
  add('startOfWeek вт 24.11.2026 = 23.11.2026', function () {
    const s = startOfWeek('2026-11-24');
    return { ok: s === '2026-11-23', info: String(s) };
  });
  add('startOfWeek пн 23.11.2026 = 23.11.2026', function () {
    const s = startOfWeek('2026-11-23');
    return { ok: s === '2026-11-23', info: String(s) };
  });
  add('startOfWeek вс 29.11.2026 = 23.11.2026', function () {
    const s = startOfWeek('2026-11-29');
    return { ok: s === '2026-11-23', info: String(s) };
  });
  add('startOfWeek пн 30.11.2026 = 30.11.2026', function () {
    const s = startOfWeek('2026-11-30');
    return { ok: s === '2026-11-30', info: String(s) };
  });
  add('weekEnd 23.11.2026 = 29.11.2026', function () {
    const s = weekEnd('2026-11-23');
    return { ok: s === '2026-11-29', info: String(s) };
  });
  add('weekRange 24.11.2026 = 23..29', function () {
    const r = weekRange('2026-11-24');
    return { ok: r && r.monday === '2026-11-23' && r.sunday === '2026-11-29', info: r ? (r.monday + '..' + r.sunday) : 'null' };
  });
  add('formatWeekLabel 23.11.2026', function () {
    const s = formatWeekLabel('2026-11-23');
    return { ok: s === '23.11 – 29.11.2026', info: String(s) };
  });

  // Справочник
  add('BASE_EXERCISES: 46 упражнений', function () {
    return { ok: BASE_EXERCISES.length === 46, info: 'всего: ' + BASE_EXERCISES.length };
  });
  add('Все базовые коды начинаются с b', function () {
    const bad = BASE_EXERCISES.filter(function (e) { return !/^b\d{2}$/.test(e.code); });
    return { ok: bad.length === 0, info: bad.length === 0 ? 'все корректны' : bad.map(function (b) { return b.code; }).join(',') };
  });
  add('Коды базовых упражнений уникальны', function () {
    const seen = {};
    for (let i = 0; i < BASE_EXERCISES.length; i++) { if (seen[BASE_EXERCISES[i].code]) return { ok: false, info: BASE_EXERCISES[i].code }; seen[BASE_EXERCISES[i].code] = 1; }
    return { ok: true, info: 'уникальны' };
  });
  add('Группа legs: 13 упражнений', function () {
    const n = BASE_EXERCISES.filter(function (e) { return e.group === 'legs'; }).length;
    return { ok: n === 13, info: String(n) };
  });
  add('Группа chest: 8 упражнений', function () {
    const n = BASE_EXERCISES.filter(function (e) { return e.group === 'chest'; }).length;
    return { ok: n === 8, info: String(n) };
  });
  add('Группа back: 8 упражнений', function () {
    const n = BASE_EXERCISES.filter(function (e) { return e.group === 'back'; }).length;
    return { ok: n === 8, info: String(n) };
  });
  add('Группа shoulders: 5 упражнений', function () {
    const n = BASE_EXERCISES.filter(function (e) { return e.group === 'shoulders'; }).length;
    return { ok: n === 5, info: String(n) };
  });
  add('Группа arms: 7 упражнений', function () {
    const n = BASE_EXERCISES.filter(function (e) { return e.group === 'arms'; }).length;
    return { ok: n === 7, info: String(n) };
  });
  add('Группа core: 5 упражнений', function () {
    const n = BASE_EXERCISES.filter(function (e) { return e.group === 'core'; }).length;
    return { ok: n === 5, info: String(n) };
  });

  add('b01 группа = legs',    function () { const e = findExercise('b01'); return { ok: e && e.group === 'legs', info: e ? e.group : 'null' }; });
  add('b01 тип = w',          function () { const e = findExercise('b01'); return { ok: e && e.kind === 'w', info: e ? e.kind : 'null' }; });
  add('b16 тип = bw',         function () { const e = findExercise('b16'); return { ok: e && e.kind === 'bw', info: e ? e.kind : 'null' }; });
  add('b40 тип = bw',         function () { const e = findExercise('b40'); return { ok: e && e.kind === 'bw', info: e ? e.kind : 'null' }; });
  add('findExercise b01 найден', function () { const e = findExercise('b01'); return { ok: !!e && e.code === 'b01', info: e ? e.name : 'null' }; });
  add('findExercise xxx = null', function () { const e = findExercise('xxx'); return { ok: e === null, info: String(e) }; });
  add('exerciseLabel b01 = Приседания', function () { const s = exerciseLabel('b01'); return { ok: s === 'Приседания со штангой', info: s }; });
  add('exerciseLabel неизвестного = «Удалённое упражнение»', function () { const s = exerciseLabel('b999'); return { ok: s === 'Удалённое упражнение', info: s }; });

  // Объём
  add('volumeSet w: 100 кг × 10 = 1000', function () {
    const v = volumeSet({ exercise: 'b01', weight: 1000, reps: 10, kind: 'w' });
    return { ok: v === 1000, info: String(v) };
  });
  add('volumeSet bw: 10 повторов = 10', function () {
    const v = volumeSet({ exercise: 'b16', weight: 0, reps: 10, kind: 'bw' });
    return { ok: v === 10, info: String(v) };
  });
  add('volumeSet повторения 0 = 0', function () {
    const v = volumeSet({ exercise: 'b01', weight: 1000, reps: 0, kind: 'w' });
    return { ok: v === 0, info: String(v) };
  });
  add('volumeForSets: сумма двух подходов', function () {
    const v = volumeForSets([
      { exercise: 'b01', weight: 1000, reps: 10, kind: 'w' },
      { exercise: 'b01', weight: 1000, reps: 8, kind: 'w' }
    ]);
    return { ok: v === 1800, info: String(v) };
  });

  // 1ПМ
  add('oneRepMax(1000, 5) ≈ 116.7', function () {
    const v = oneRepMax(1000, 5);
    return { ok: v != null && Math.abs(v - 116.6667) < 0.01, info: v != null ? v.toFixed(2) : 'null' };
  });
  add('oneRepMax(1000, 10) ≈ 133.3', function () {
    const v = oneRepMax(1000, 10);
    return { ok: v != null && Math.abs(v - 133.3333) < 0.01, info: v != null ? v.toFixed(2) : 'null' };
  });
  add('oneRepMax(1000, 11) = null', function () {
    const v = oneRepMax(1000, 11);
    return { ok: v === null, info: String(v) };
  });
  add('oneRepMax(1000, 0) = null', function () {
    const v = oneRepMax(1000, 0);
    return { ok: v === null, info: String(v) };
  });
  add('bestOneRepMax: максимум по упражнению', function () {
    const v = bestOneRepMax([
      { exercise: 'b01', weight: 1000, reps: 5, kind: 'w' },
      { exercise: 'b01', weight: 1100, reps: 3, kind: 'w' },
      { exercise: 'b13', weight: 900, reps: 8, kind: 'w' }
    ], 'b01');
    return { ok: v != null && Math.abs(v - 121) < 0.01, info: v != null ? v.toFixed(1) : 'null' };
  });
  add('bestOneRepMax пусто = null', function () {
    return { ok: bestOneRepMax([], 'b01') === null, info: 'null' };
  });

  // Группы
  add('groupVolume распределяет объём по группам', function () {
    const g = groupVolume([
      { exercise: 'b01', weight: 1000, reps: 10, kind: 'w' },
      { exercise: 'b13', weight: 800, reps: 10, kind: 'w' }
    ]);
    return { ok: g.legs === 1000 && g.chest === 800, info: JSON.stringify(g) };
  });
  add('groupVolume пусто = все нули', function () {
    const g = groupVolume([]);
    return { ok: GROUPS.every(function (x) { return g[x] === 0; }), info: JSON.stringify(g) };
  });

  // Неделя — подсчёты
  add('totalSetsForWeek считает подходы', function () {
    return { ok: totalSetsForWeek([{},{},{}]) === 3, info: '3' };
  });
  add('daysWithTraining: два разных дня = 2', function () {
    const n = daysWithTraining([
      { date: '2026-11-23' }, { date: '2026-11-23' }, { date: '2026-11-24' }
    ]);
    return { ok: n === 2, info: String(n) };
  });

  // Валидация
  add('validateSet корректного подхода пуст', function () {
    const e = validateSet({ date: '2026-11-23', exercise: 'b01', weight: 1000, reps: 5 });
    return { ok: e.length === 0, info: e.join('; ') || 'ошибок нет' };
  });
  add('validateSet без даты отклоняется', function () {
    const e = validateSet({ exercise: 'b01', weight: 1000, reps: 5 });
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('validateSet без упражнения отклоняется', function () {
    const e = validateSet({ date: '2026-11-23', reps: 5 });
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('validateSet с несуществующим упражнением отклоняется', function () {
    const e = validateSet({ date: '2026-11-23', exercise: 'zzz', reps: 5 });
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('validateSet с отрицательными повторениями отклоняется', function () {
    const e = validateSet({ date: '2026-11-23', exercise: 'b01', reps: -1 });
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('validateSet с отрицательным весом отклоняется', function () {
    const e = validateSet({ date: '2026-11-23', exercise: 'b01', weight: -1 });
    return { ok: e.length > 0, info: e.join('; ') };
  });

  // Свои упражнения
  add('validateCustomExercise корректного пуст', function () {
    const e = validateCustomExercise({ name: 'Тест', group: 'legs', kind: 'w' });
    return { ok: e.length === 0, info: e.join('; ') || 'ошибок нет' };
  });
  add('validateCustomExercise пустое имя отклоняется', function () {
    const e = validateCustomExercise({ name: '', group: 'legs', kind: 'w' });
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('validateCustomExercise неизвестная группа отклоняется', function () {
    const e = validateCustomExercise({ name: 'Тест', group: 'magic', kind: 'w' });
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('validateCustomExercise неизвестный тип отклоняется', function () {
    const e = validateCustomExercise({ name: 'Тест', group: 'legs', kind: 'xxx' });
    return { ok: e.length > 0, info: e.join('; ') };
  });

  // Таблицы
  await addAsync('Таблица training.sets открывается', async function () {
    const t = await openSets(currentYear());
    if (!t) return { ok: false, info: 'причина: ' + (lastRegisterError || lastOpenError || 'неизвестно') };
    return { ok: true, info: 'записей: ' + t.count() };
  });
  await addAsync('Таблица training.exercises открывается', async function () {
    const t = await openEx();
    if (!t) return { ok: false, info: 'причина: ' + (lastRegisterError || lastOpenError || 'неизвестно') };
    return { ok: true, info: 'записей: ' + t.count() };
  });
  await addAsync('addSet отклоняет подхода без данных', async function () {
    const r = await addSet({});
    return { ok: !r.ok && r.errors && r.errors.length > 0, info: (r.errors || []).join('; ') };
  });
  await addAsync('deleteSet на несуществующем возвращает ошибку', async function () {
    const r = await deleteSet('tszzz');
    return { ok: !r.ok, info: (r.errors || []).join('; ') };
  });

  add('defineTable training.sets/training.exercises зарегистрирована', function () {
    return { ok: tableRegistered === true, info: tableRegistered ? 'ок' : ('причина: ' + (lastRegisterError || 'неизвестно')) };
  });

  return { results: results };
}

module.exports = {
  init: init, dispose: dispose,
  selfTest: selfTest, openReport: openReport, renderTraining: renderTraining,
  currentYear: currentYear, currentDateStr: currentDateStr,
  startOfWeek: startOfWeek, weekEnd: weekEnd, weekRange: weekRange, formatWeekLabel: formatWeekLabel,
  allExercises: allExercises, findExercise: findExercise,
  exerciseLabel: exerciseLabel, exerciseGroup: exerciseGroup, exerciseKind: exerciseKind,
  volumeSet: volumeSet, volumeForSets: volumeForSets,
  oneRepMax: oneRepMax, bestOneRepMax: bestOneRepMax,
  groupVolume: groupVolume, totalSetsForWeek: totalSetsForWeek, daysWithTraining: daysWithTraining,
  validateSet: validateSet, validateCustomExercise: validateCustomExercise,
  listAllSets: listAllSets, setsForWeek: setsForWeek, listSetsByDate: listSetsByDate, getSet: getSet,
  addSet: addSet, updateSet: updateSet, deleteSet: deleteSet,
  addCustomExercise: addCustomExercise, updateCustomExercise: updateCustomExercise, deleteCustomExercise: deleteCustomExercise,
  BASE_EXERCISES: BASE_EXERCISES, GROUPS: GROUPS, GROUP_NAMES: GROUP_NAMES,
  LIMITS: { onermMaxReps: ONERM_MAX_REPS, maxNoteSet: MAX_NOTE_SET, maxNoteEx: MAX_NOTE_EX, maxNameEx: MAX_NAME_EX }
};