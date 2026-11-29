'use strict';

/* Kairos OS · 0.12.2 · Тренировки: техника выполнения и шаблоны */

const PATCH_LABEL = 'KAI-PATCH-122R';
const CANONICAL_YEAR = 2000;
const RECENT_DAYS = 30;

const FOLDER_ROUTINES = '50 Тренировки/Шаблоны';
const FOLDER_LOGS     = '50 Тренировки/Журнал шаблонов';
const FOLDER_TECH     = '50 Тренировки/Техника';

const TABLE_ROUTINES = 'training.routines';
const TABLE_ITEMS    = 'training.routine_items';
const TABLE_LOGS     = 'training.routine_logs';
const TABLE_TECH     = 'training.technique';

const GROUP_ORDER = ['legs', 'chest', 'back', 'shoulders', 'arms', 'core'];
const GROUP_LABELS = {
  legs: 'Ноги',
  chest: 'Грудь',
  back: 'Спина',
  shoulders: 'Плечи',
  arms: 'Руки',
  core: 'Корпус'
};

const MAX_ITEMS = 20;
const TECH_TEXT_MAX = 2000;
const TECH_VIDEO_MAX = 300;

const ROUTINE_COLUMNS = [
  { name: 'title', type: 'str', label: 'Название', required: true, maxLen: 120 },
  { name: 'group', type: 'enum', label: 'Группа мышц', values: GROUP_ORDER.slice(), required: true },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 500 },
  { name: 'created', type: 'str', label: 'Создан', maxLen: 20 },
  { name: 'updated', type: 'str', label: 'Изменён', maxLen: 20 }
];

const ITEM_COLUMNS = [
  { name: 'routine', type: 'str', label: 'Шаблон', required: true, maxLen: 40 },
  { name: 'exercise', type: 'str', label: 'Упражнение', required: true, maxLen: 60 },
  { name: 'name', type: 'str', label: 'Название', maxLen: 120 },
  { name: 'position', type: 'int', label: 'Порядок', min: 1, max: 100 },
  { name: 'sets', type: 'int', label: 'Подходы', min: 1, max: 20 },
  { name: 'reps', type: 'str', label: 'Повторы', maxLen: 20 },
  { name: 'weight', type: 'int', label: 'Вес (кг × 10)', min: 0, max: 10000 },
  { name: 'rest', type: 'int', label: 'Отдых (с)', min: 0, max: 900 },
  { name: 'created', type: 'str', label: 'Создан', maxLen: 20 }
];

const LOG_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'routine', type: 'str', label: 'Шаблон', maxLen: 40 },
  { name: 'routine_title', type: 'str', label: 'Название шаблона', maxLen: 120 },
  { name: 'exercise', type: 'str', label: 'Упражнение', maxLen: 60 },
  { name: 'exercise_name', type: 'str', label: 'Название упражнения', maxLen: 120 },
  { name: 'set_no', type: 'int', label: 'Подход', min: 1, max: 50 },
  { name: 'weight', type: 'int', label: 'Вес (кг × 10)', min: 0, max: 10000 },
  { name: 'reps', type: 'int', label: 'Повторы', min: 0, max: 500 },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 200 },
  { name: 'created', type: 'str', label: 'Создан', maxLen: 20 }
];

const TECH_COLUMNS = [
  { name: 'exercise', type: 'str', label: 'Упражнение', required: true, maxLen: 60 },
  { name: 'text', type: 'str', label: 'Техника', maxLen: 2000 },
  { name: 'video', type: 'str', label: 'Видео', maxLen: 300 },
  { name: 'updated', type: 'str', label: 'Изменено', maxLen: 20 }
];

let started = false;

/* ---------- мелкие помощники ---------- */

function pad2(value) {
  const s = String(Math.abs(Math.floor(Number(value) || 0)));
  return s.length < 2 ? '0' + s : s;
}

function todayStr(now) {
  const d = now ? new Date(now) : new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function shiftDateStr(date, delta) {
  const parts = String(date || '').split('-');
  if (parts.length !== 3) { return ''; }
  const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  if (isNaN(d.getTime())) { return ''; }
  d.setDate(d.getDate() + (parseInt(delta, 10) || 0));
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function nowIso() {
  // Локальное время «ГГГГ-ММ-ДДTчч:мм:сс» (19 символов): столбцы created/updated допускают не больше 20.
  const d = new Date();
  const p2 = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) +
    'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
}

function formatDateRu(date) {
  const s = String(date || '');
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) { return s; }
  return m[3] + '.' + m[2] + '.' + m[1];
}

function notice(text) {
  try { new obsidian.Notice(String(text)); } catch (e) { console.log('[routines]', text); }
}

function guard(promise) {
  if (!promise || typeof promise.catch !== 'function') { return promise; }
  return promise.catch(function (e) {
    console.error('[routines]', e);
    notice('Ошибка: ' + (e && e.message ? e.message : String(e)));
  });
}

function store(plugin) {
  try { return plugin.pg.modules.get('storage'); } catch (e) { return null; }
}

function uiOf(plugin) {
  try { return plugin.pg.modules.get('ui'); } catch (e) { return null; }
}

function trainingModule(plugin) {
  try { return plugin.pg.modules.get('training'); } catch (e) { return null; }
}

function refresh(plugin) {
  try {
    const views = plugin.pg.modules.get('views');
    if (views && typeof views.refreshViews === 'function') { views.refreshViews(); }
  } catch (e) { console.error('[routines] refresh', e); }
}

function rowsOf(table) {
  if (!table || typeof table.all !== 'function') { return []; }
  try {
    const rows = table.all();
    return Array.isArray(rows) ? rows : [];
  } catch (e) { return []; }
}

function rowId(row) {
  if (!row) { return ''; }
  return String(row.id || row._id || row.key || '');
}

async function openYear(plugin, table, year) {
  const S = store(plugin);
  if (!S || typeof S.openTable !== 'function') { return null; }
  try { return await S.openTable(table, year); } catch (e) { return null; }
}

function tableAdd(table, obj) {
  if (!table || typeof table.add !== 'function') { return null; }
  try { return table.add(obj); } catch (e) { console.error('[routines] add', e); return null; }
}

function tableUpdate(table, row, patch) {
  if (!table || typeof table.update !== 'function') { return false; }
  try { table.update(row, patch); return true; } catch (e1) {
    try { table.update(rowId(row), patch); return true; } catch (e2) {
      console.error('[routines] update', e2);
      return false;
    }
  }
}

function tableRemove(table, row) {
  if (!table || typeof table.remove !== 'function') { return false; }
  try { table.remove(row); return true; } catch (e1) {
    try { table.remove(rowId(row)); return true; } catch (e2) {
      console.error('[routines] remove', e2);
      return false;
    }
  }
}

/* ---------- чистые функции ---------- */

function groupLabel(value) {
  const g = String(value == null ? '' : value);
  return GROUP_LABELS[g] || g;
}

function normalizeGroup(value) {
  const g = String(value == null ? '' : value).trim().toLowerCase();
  return GROUP_ORDER.indexOf(g) >= 0 ? g : 'legs';
}

function parseReps(value) {
  if (typeof value === 'number' && isFinite(value)) {
    return Math.max(0, Math.round(value));
  }
  const s = String(value == null ? '' : value);
  const m = s.match(/\d+/);
  return m ? parseInt(m[0], 10) : 0;
}

function formatKg(value) {
  const v = Number(value) || 0;
  if (v <= 0) { return '—'; }
  const kg = Math.round(v) / 10;
  return String(kg).replace('.', ',') + ' кг';
}

function parseWeightInput(value) {
  if (typeof value === 'number' && isFinite(value)) {
    return Math.max(0, Math.round(value * 10));
  }
  const raw = String(value == null ? '' : value);
  if (raw.indexOf('-') >= 0) { return 0; }
  const s = raw.replace(',', '.').replace(/[^0-9.]/g, '');
  if (!s) { return 0; }
  const n = parseFloat(s);
  if (!isFinite(n) || n < 0) { return 0; }
  return Math.round(n * 10);
}

function estimateVolume(items) {
  const list = Array.isArray(items) ? items : [];
  let total = 0;
  list.forEach(function (it) {
    const sets = Math.max(0, parseInt(it.sets, 10) || 0);
    const reps = parseReps(it.reps);
    const kg = (Number(it.weight) || 0) / 10;
    total += sets * reps * kg;
  });
  return Math.round(total);
}

function summarizeLogs(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const dates = Object.create(null);
  let volume = 0;
  let sets = 0;
  let last = '';
  list.forEach(function (r) {
    const d = String(r.date || '');
    if (d) { dates[d] = 1; }
    volume += ((Number(r.weight) || 0) / 10) * (Number(r.reps) || 0);
    sets += 1;
    if (d > last) { last = d; }
  });
  return {
    sessions: Object.keys(dates).length,
    sets: sets,
    volume: Math.round(volume),
    last: last
  };
}

function formatSets(sets, reps) {
  const s = Math.max(0, parseInt(sets, 10) || 0);
  const r = String(reps == null ? '' : reps).trim();
  if (!s) { return '—'; }
  return r ? s + ' × ' + r : s + ' подх.';
}

function snippet(text, max) {
  const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  const lim = Number(max) > 0 ? Number(max) : 80;
  if (s.length <= lim) { return s; }
  return s.slice(0, lim - 1).replace(/[\s,.;:]+$/, '') + '…';
}

function techHasVideo(url) {
  return String(url == null ? '' : url).trim().length > 4;
}

function videoLabel(url) {
  const s = String(url == null ? '' : url).trim();
  if (!s) { return ''; }
  if (/youtu\.?be/i.test(s)) { return 'YouTube'; }
  if (/vk\.com|vk\.video/i.test(s)) { return 'VK'; }
  if (/rutube/i.test(s)) { return 'RUTUBE'; }
  return 'Ссылка';
}

function sortItems(items) {
  const list = Array.isArray(items) ? items.slice() : [];
  list.sort(function (a, b) {
    const pa = parseInt(a && a.position, 10) || 0;
    const pb = parseInt(b && b.position, 10) || 0;
    if (pa !== pb) { return pa - pb; }
    return String((a && a.name) || '').localeCompare(String((b && b.name) || ''), 'ru');
  });
  return list;
}

function validateRoutine(title, group) {
  const errs = [];
  if (!String(title == null ? '' : title).trim()) { errs.push('Укажите название шаблона'); }
  if (GROUP_ORDER.indexOf(String(group == null ? '' : group)) < 0) { errs.push('Выберите группу мышц'); }
  return errs;
}

function validateItem(item) {
  const errs = [];
  const it = item || {};
  if (!String(it.exercise == null ? '' : it.exercise).trim()) { errs.push('Выберите упражнение'); }
  const sets = parseInt(it.sets, 10);
  if (!isFinite(sets) || sets < 1 || sets > 20) { errs.push('Подходов должно быть от 1 до 20'); }
  return errs;
}

function validateTech(text, video) {
  const errs = [];
  const t = String(text == null ? '' : text).trim();
  const v = String(video == null ? '' : video).trim();
  if (!t && !v) { errs.push('Добавьте описание или ссылку на видео'); }
  if (t.length > TECH_TEXT_MAX) { errs.push('Описание длиннее 2000 знаков'); }
  if (v.length > TECH_VIDEO_MAX) { errs.push('Ссылка длиннее 300 знаков'); }
  return errs;
}

function checksToText(checks, version) {
  const list = Array.isArray(checks) ? checks : [];
  const fails = list.filter(function (c) { return !c.ok; }).length;
  const lines = ['Версия ' + version + ' · Проверок: ' + list.length];
  list.forEach(function (c) {
    lines.push((c.ok ? 'OK ' : 'FAIL ') + c.name + (c.detail ? ' · ' + c.detail : ''));
  });
  lines.push('FAIL: ' + fails);
  return lines.join('\n');
}

/* ---------- данные ---------- */

async function exerciseCatalog(plugin) {
  const out = [];
  const seen = Object.create(null);
  const mod = trainingModule(plugin);
  const base = mod && Array.isArray(mod.BASE_EXERCISES) ? mod.BASE_EXERCISES : [];
  base.forEach(function (e) {
    if (!e) { return; }
    const id = String(e.id || e.code || '');
    const name = String(e.name || e.title || '');
    if (!id || !name || seen[id]) { return; }
    seen[id] = 1;
    out.push({ id: id, name: name, group: String(e.group || ''), own: false });
  });
  const years = [CANONICAL_YEAR];
  const cy = new Date().getFullYear();
  if (years.indexOf(cy) < 0) { years.push(cy); }
  for (let i = 0; i < years.length; i++) {
    const t = await openYear(plugin, 'training.exercises', years[i]);
    rowsOf(t).forEach(function (r) {
      const id = String(r.id || r._id || r.exercise_id || r.code || '');
      const name = String(r.name || r.title || '');
      if (!id || !name || seen[id]) { return; }
      seen[id] = 1;
      out.push({ id: id, name: name, group: String(r.group || ''), own: true });
    });
  }
  out.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ru'); });
  return out;
}

async function techMap(plugin) {
  const t = await openYear(plugin, TABLE_TECH, CANONICAL_YEAR);
  const map = Object.create(null);
  rowsOf(t).forEach(function (r) {
    const id = String(r.exercise || '');
    if (id) { map[id] = r; }
  });
  return map;
}

async function listRoutines(plugin) {
  const rt = await openYear(plugin, TABLE_ROUTINES, CANONICAL_YEAR);
  const it = await openYear(plugin, TABLE_ITEMS, CANONICAL_YEAR);
  const items = rowsOf(it);
  const out = [];
  rowsOf(rt).forEach(function (r) {
    const id = rowId(r);
    if (!id) { return; }
    const mine = items.filter(function (x) {
      return String(x.routine || '') === id;
    }).map(function (x) {
      return {
        row: x,
        id: rowId(x),
        exercise: String(x.exercise || ''),
        name: String(x.name || ''),
        position: parseInt(x.position, 10) || 0,
        sets: parseInt(x.sets, 10) || 0,
        reps: String(x.reps || ''),
        weight: Number(x.weight) || 0,
        rest: parseInt(x.rest, 10) || 0
      };
    });
    const sorted = sortItems(mine).map(function (x, i) {
      x.position = i + 1;
      return x;
    });
    out.push({
      row: r,
      id: id,
      title: String(r.title || ''),
      group: String(r.group || 'legs'),
      note: String(r.note || ''),
      items: sorted
    });
  });
  out.sort(function (a, b) {
    const ua = String(a.row.updated || a.row.created || '');
    const ub = String(b.row.updated || b.row.created || '');
    if (ua !== ub) { return ua < ub ? 1 : -1; }
    return String(a.title).localeCompare(String(b.title), 'ru');
  });
  return out;
}

async function recentLogStats(plugin) {
  const year = new Date().getFullYear();
  const t = await openYear(plugin, TABLE_LOGS, year);
  const rows = rowsOf(t);
  const limit = shiftDateStr(todayStr(), -RECENT_DAYS);
  const recent = rows.filter(function (r) { return String(r.date || '') >= limit; });
  return summarizeLogs(recent);
}

async function techStats(plugin) {
  const catalog = await exerciseCatalog(plugin);
  const map = await techMap(plugin);
  let filled = 0;
  Object.keys(map).forEach(function (id) {
    const r = map[id];
    if (!r) { return; }
    if (String(r.text || '').trim() || String(r.video || '').trim()) { filled += 1; }
  });
  return { total: catalog.length, filled: filled };
}

async function saveRoutine(plugin, state) {
  const rt = await openYear(plugin, TABLE_ROUTINES, CANONICAL_YEAR);
  const it = await openYear(plugin, TABLE_ITEMS, CANONICAL_YEAR);
  if (!rt || !it) { notice('Хранилище недоступно'); return false; }
  const stamp = nowIso();
  const payload = {
    title: String(state.title || '').trim(),
    group: normalizeGroup(state.group),
    note: String(state.note || '').trim(),
    updated: stamp
  };
  let rid = String(state.id || '');
  if (rid) {
    const row = rowsOf(rt).filter(function (r) { return rowId(r) === rid; })[0];
    if (row) { tableUpdate(rt, row, payload); }
    rowsOf(it).forEach(function (r) {
      if (String(r.routine || '') === rid) { tableRemove(it, r); }
    });
  } else {
    payload.created = stamp;
    const added = tableAdd(rt, payload);
    rid = rowId(added);
    if (!rid) {
      const rows = rowsOf(rt);
      rid = rowId(rows[rows.length - 1]);
    }
  }
  if (!rid) { notice('Не удалось сохранить шаблон'); return false; }
  state.items.forEach(function (x, i) {
    tableAdd(it, {
      routine: rid,
      exercise: String(x.exercise || ''),
      name: String(x.name || ''),
      position: i + 1,
      sets: Math.max(1, parseInt(x.sets, 10) || 1),
      reps: String(x.reps || ''),
      weight: Number(x.weight) || 0,
      rest: Math.max(0, parseInt(x.rest, 10) || 0),
      created: stamp
    });
  });
  state.id = rid;
  refresh(plugin);
  return true;
}

async function deleteRoutine(plugin, routineId, title) {
  const ok = window.confirm('Удалить шаблон «' + String(title || '') + '»? Записи выполненных тренировок останутся.');
  if (!ok) { return; }
  const rt = await openYear(plugin, TABLE_ROUTINES, CANONICAL_YEAR);
  const it = await openYear(plugin, TABLE_ITEMS, CANONICAL_YEAR);
  if (rt) {
    const row = rowsOf(rt).filter(function (r) { return rowId(r) === routineId; })[0];
    if (row) { tableRemove(rt, row); }
  }
  if (it) {
    rowsOf(it).forEach(function (r) {
      if (String(r.routine || '') === routineId) { tableRemove(it, r); }
    });
  }
  refresh(plugin);
  notice('Шаблон удалён');
}

async function saveSession(plugin, routine, date, rows) {
  const year = parseInt(String(date).slice(0, 4), 10) || new Date().getFullYear();
  const t = await openYear(plugin, TABLE_LOGS, year);
  if (!t) { notice('Хранилище недоступно'); return 0; }
  const stamp = nowIso();
  let n = 0;
  rows.forEach(function (x) {
    if (!(Number(x.reps) > 0)) { return; }
    tableAdd(t, {
      date: date,
      routine: routine.id,
      routine_title: routine.title,
      exercise: x.exercise,
      exercise_name: x.name,
      set_no: x.set_no,
      weight: Number(x.weight) || 0,
      reps: Number(x.reps) || 0,
      note: String(x.note || ''),
      created: stamp
    });
    n += 1;
  });
  return n;
}

async function removeSession(plugin, routineId, date) {
  const year = parseInt(String(date).slice(0, 4), 10) || new Date().getFullYear();
  const t = await openYear(plugin, TABLE_LOGS, year);
  if (!t) { return; }
  rowsOf(t).forEach(function (r) {
    if (String(r.date || '') === date && String(r.routine || '') === routineId) {
      tableRemove(t, r);
    }
  });
  notice('Тренировка удалена');
  refresh(plugin);
}

async function saveTechnique(plugin, exerciseId, text, video) {
  const t = await openYear(plugin, TABLE_TECH, CANONICAL_YEAR);
  if (!t) { notice('Хранилище недоступно'); return false; }
  const patch = {
    exercise: exerciseId,
    text: String(text || '').trim(),
    video: String(video || '').trim(),
    updated: nowIso()
  };
  const row = rowsOf(t).filter(function (r) { return String(r.exercise || '') === exerciseId; })[0];
  if (row) { tableUpdate(t, row, patch); } else { tableAdd(t, patch); }
  refresh(plugin);
  return true;
}

/* ---------- элементы формы ---------- */

function input(ui, opts) {
  const o = opts || {};
  const el = ui.h('input', { class: 'kai-routine-input' + (o.class ? ' ' + o.class : '') });
  el.type = o.type || 'text';
  if (o.placeholder) { el.placeholder = o.placeholder; }
  if (o.value != null) { el.value = String(o.value); }
  if (o.min != null) { el.min = String(o.min); }
  if (o.max != null) { el.max = String(o.max); }
  if (o.width) { el.style.width = o.width; }
  if (typeof o.onInput === 'function') {
    el.addEventListener('input', function () { o.onInput(el.value); });
  }
  return el;
}

function textarea(ui, opts) {
  const o = opts || {};
  const el = ui.h('textarea', { class: 'kai-routine-textarea' });
  el.rows = o.rows || 3;
  if (o.placeholder) { el.placeholder = o.placeholder; }
  if (o.value != null) { el.value = String(o.value); }
  if (typeof o.onInput === 'function') {
    el.addEventListener('input', function () { o.onInput(el.value); });
  }
  return el;
}

function select(ui, opts) {
  const o = opts || {};
  const el = ui.h('select', { class: 'kai-routine-select' });
  (o.options || []).forEach(function (op) {
    const opt = document.createElement('option');
    opt.value = String(op.value);
    opt.textContent = String(op.label);
    el.appendChild(opt);
  });
  if (o.value != null) { el.value = String(o.value); }
  if (typeof o.onChange === 'function') {
    el.addEventListener('change', function () { o.onChange(el.value); });
  }
  return el;
}

function field(ui, label, control) {
  const box = ui.h('div', { class: 'kai-routine-field' });
  box.appendChild(ui.h('div', { class: 'kai-routine-label', text: String(label || '') }));
  box.appendChild(control);
  return box;
}

function copyText(text) {
  const s = String(text == null ? '' : text);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(s).then(function () {
        notice('Скопировано');
      }).catch(function () { fallbackCopy(s); });
      return;
    }
  } catch (e) { /* ниже фолбэк */ }
  fallbackCopy(s);
}

function fallbackCopy(s) {
  try {
    const ta = document.createElement('textarea');
    ta.value = s;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    notice('Скопировано');
  } catch (e) {
    notice('Не удалось скопировать');
  }
}

/* ---------- модальные окна ---------- */

async function openRoutineModal(plugin, ui, routineId) {
  let existing = null;
  if (routineId) {
    const list = await listRoutines(plugin);
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === routineId) { existing = list[i]; break; }
    }
    if (!existing) { notice('Шаблон не найден'); return; }
  }
  const state = {
    id: existing ? existing.id : '',
    title: existing ? existing.title : '',
    group: existing ? existing.group : 'legs',
    note: existing ? existing.note : '',
    items: existing ? existing.items.map(function (x) {
      return {
        exercise: x.exercise,
        name: x.name,
        sets: x.sets,
        reps: x.reps,
        weight: x.weight,
        rest: x.rest
      };
    }) : []
  };
  let saveFn = null;

  ui.openModal({
    title: existing ? 'Изменить шаблон' : 'Новый шаблон тренировки',
    width: 720,
    content: function (body, close) {
      body.appendChild(field(ui, 'Название', input(ui, {
        value: state.title,
        placeholder: 'Например: Ноги, день 1',
        onInput: function (v) { state.title = v; }
      })));

      body.appendChild(field(ui, 'Группа мышц', select(ui, {
        value: state.group,
        options: GROUP_ORDER.map(function (g) { return { value: g, label: GROUP_LABELS[g] || g }; }),
        onChange: function (v) { state.group = v; }
      })));

      body.appendChild(field(ui, 'Заметка', textarea(ui, {
        rows: 2,
        value: state.note,
        placeholder: 'Необязательно',
        onInput: function (v) { state.note = v; }
      })));

      body.appendChild(ui.h('div', { class: 'kai-routine-label', text: 'Упражнения' }));
      const listBox = ui.h('div', { class: 'kai-routine-items' });
      body.appendChild(listBox);

      function renderItems() {
        ui.clear(listBox);
        if (!state.items.length) {
          listBox.appendChild(ui.h('div', { class: 'kai-routines-hint', text: 'Пока ни одного упражнения' }));
          return;
        }
        state.items.forEach(function (it, idx) {
          const row = ui.h('div', { class: 'kai-routine-item' });
          row.appendChild(ui.h('div', { class: 'kai-routine-item-name', text: (idx + 1) + '. ' + (it.name || 'Упражнение') }));

          const nums = ui.h('div', { class: 'kai-routine-item-nums' });
          nums.appendChild(field(ui, 'Подходы', input(ui, {
            type: 'number', min: 1, max: 20, value: it.sets, width: '72px',
            onInput: function (v) { it.sets = Math.max(0, parseInt(v, 10) || 0); }
          })));
          nums.appendChild(field(ui, 'Повторы', input(ui, {
            value: it.reps, placeholder: '8-12', width: '92px',
            onInput: function (v) { it.reps = v; }
          })));
          nums.appendChild(field(ui, 'Вес, кг', input(ui, {
            value: it.weight ? String(it.weight / 10).replace('.', ',') : '',
            placeholder: '60', width: '84px',
            onInput: function (v) { it.weight = parseWeightInput(v); }
          })));
          nums.appendChild(field(ui, 'Отдых, с', input(ui, {
            type: 'number', min: 0, max: 900, value: it.rest, width: '84px',
            onInput: function (v) { it.rest = Math.max(0, parseInt(v, 10) || 0); }
          })));
          row.appendChild(nums);

          const btns = ui.h('div', { class: 'kai-routine-item-btns' });
          btns.appendChild(ui.button('Выше', { onClick: function () {
            if (idx <= 0) { return; }
            const tmp = state.items[idx - 1];
            state.items[idx - 1] = state.items[idx];
            state.items[idx] = tmp;
            renderItems();
          } }));
          btns.appendChild(ui.button('Техника', { onClick: function () {
            guard(openTechniqueModal(plugin, ui, it.exercise, it.name));
          } }));
          btns.appendChild(ui.button('Убрать', { accent: 'rose', onClick: function () {
            state.items.splice(idx, 1);
            renderItems();
          } }));
          row.appendChild(btns);

          listBox.appendChild(row);
        });
      }

      const addRow = ui.h('div', { class: 'kai-routine-addrow' });
      addRow.appendChild(ui.button('Добавить упражнение', { accent: 'blue', onClick: function () {
        guard(openPickExerciseModal(plugin, ui, function (ex) {
          if (state.items.length >= MAX_ITEMS) { notice('Не больше 20 упражнений в шаблоне'); return; }
          state.items.push({
            exercise: ex.id,
            name: ex.name,
            sets: 3,
            reps: '8-12',
            weight: 0,
            rest: 90
          });
          renderItems();
        }));
      } }));
      body.appendChild(addRow);

      renderItems();

      saveFn = async function () {
        const errs = validateRoutine(state.title, state.group);
        if (!state.items.length) { errs.push('Добавьте хотя бы одно упражнение'); }
        if (state.items.length > MAX_ITEMS) { errs.push('Не больше 20 упражнений в шаблоне'); }
        for (let i = 0; i < state.items.length; i++) {
          const e = validateItem(state.items[i]);
          if (e.length) { errs.push('Упражнение ' + (i + 1) + ': ' + e[0]); break; }
        }
        if (errs.length) { notice(errs[0]); return; }
        const ok = await saveRoutine(plugin, state);
        if (!ok) { return; }
        close();
        notice(existing ? 'Шаблон обновлён' : 'Шаблон создан');
      };
    },
    buttons: [
      { label: 'Сохранить', accent: 'violet', onClick: function () { if (saveFn) { guard(saveFn()); } } },
      { label: 'Отмена' }
    ]
  });
}

async function openPickExerciseModal(plugin, ui, onPick) {
  const catalog = await exerciseCatalog(plugin);
  let filter = '';
  ui.openModal({
    title: 'Выбор упражнения',
    width: 640,
    content: function (body, close) {
      body.appendChild(input(ui, {
        placeholder: 'Поиск по названию',
        onInput: function (v) { filter = v; render(); }
      }));
      const box = ui.h('div', { class: 'kai-routine-pick' });
      body.appendChild(box);

      function render() {
        ui.clear(box);
        if (!catalog.length) {
          box.appendChild(ui.h('div', { class: 'kai-routines-hint', text: 'Список упражнений пуст' }));
          return;
        }
        const q = filter.trim().toLowerCase();
        const list = catalog.filter(function (e) {
          return !q || e.name.toLowerCase().indexOf(q) >= 0;
        });
        if (!list.length) {
          box.appendChild(ui.h('div', { class: 'kai-routines-hint', text: 'Ничего не найдено' }));
          return;
        }
        list.slice(0, 250).forEach(function (e) {
          const row = ui.h('div', { class: 'kai-routine-pickrow', onClick: function () {
            close();
            if (typeof onPick === 'function') { onPick(e); }
          } });
          row.appendChild(ui.h('div', { class: 'kai-routine-pickname', text: e.name }));
          row.appendChild(ui.h('div', { class: 'kai-routine-pickgroup', text: groupLabel(e.group) + (e.own ? ' · своё' : '') }));
          box.appendChild(row);
        });
      }
      render();
    },
    buttons: [{ label: 'Закрыть' }]
  });
}

async function openStartModal(plugin, ui, routineId) {
  const list = await listRoutines(plugin);
  const routine = list.filter(function (x) { return x.id === routineId; })[0];
  if (!routine) { notice('Шаблон не найден'); return; }
  if (!routine.items.length) { notice('В шаблоне нет упражнений'); return; }

  const state = { date: todayStr(), rows: [] };
  routine.items.forEach(function (it) {
    const sets = Math.max(1, parseInt(it.sets, 10) || 1);
    for (let i = 0; i < sets; i++) {
      state.rows.push({
        exercise: it.exercise,
        name: it.name,
        set_no: i + 1,
        weight: it.weight,
        reps: parseReps(it.reps),
        note: ''
      });
    }
  });

  let saveFn = null;

  ui.openModal({
    title: 'Начать: ' + routine.title,
    width: 720,
    content: function (body, close) {
      body.appendChild(field(ui, 'Дата', input(ui, {
        value: state.date,
        placeholder: 'ГГГГ-ММ-ДД',
        onInput: function (v) { state.date = v; }
      })));

      body.appendChild(ui.h('div', { class: 'kai-routines-hint', text: 'Впишите фактический вес и повторы. Подходы с нулевыми повторами не сохраняются.' }));

      let lastName = '';
      state.rows.forEach(function (r) {
        if (r.name !== lastName) {
          lastName = r.name;
          body.appendChild(ui.h('div', { class: 'kai-routine-item-name', text: r.name }));
        }
        const line = ui.h('div', { class: 'kai-routine-setrow' });
        line.appendChild(ui.h('div', { class: 'kai-routine-label', text: 'Подход ' + r.set_no }));
        line.appendChild(input(ui, {
          value: r.weight ? String(r.weight / 10).replace('.', ',') : '',
          placeholder: 'кг', width: '84px',
          onInput: function (v) { r.weight = parseWeightInput(v); }
        }));
        line.appendChild(input(ui, {
          type: 'number', min: 0, max: 500, value: r.reps, width: '84px',
          onInput: function (v) { r.reps = Math.max(0, parseInt(v, 10) || 0); }
        }));
        body.appendChild(line);
      });

      saveFn = async function () {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(state.date)) {
          notice('Дата в формате ГГГГ-ММ-ДД');
          return;
        }
        const n = await saveSession(plugin, routine, state.date, state.rows);
        if (!n) { notice('Заполните хотя бы один подход'); return; }
        close();
        notice('Записано подходов: ' + n);
        refresh(plugin);
      };
    },
    buttons: [
      { label: 'Сохранить тренировку', accent: 'emerald', onClick: function () { if (saveFn) { guard(saveFn()); } } },
      { label: 'Отмена' }
    ]
  });
}

async function openHistoryModal(plugin, ui, routineId) {
  const cy = new Date().getFullYear();
  const years = [cy, cy - 1];
  const rows = [];
  for (let i = 0; i < years.length; i++) {
    const t = await openYear(plugin, TABLE_LOGS, years[i]);
    rowsOf(t).forEach(function (r) {
      if (String(r.routine || '') === routineId) { rows.push(r); }
    });
  }
  const byDate = Object.create(null);
  rows.forEach(function (r) {
    const d = String(r.date || '');
    if (!d) { return; }
    if (!byDate[d]) { byDate[d] = []; }
    byDate[d].push(r);
  });
  const dates = Object.keys(byDate).sort().reverse();

  ui.openModal({
    title: 'История тренировок',
    width: 680,
    content: function (body) {
      if (!dates.length) {
        body.appendChild(ui.h('div', { class: 'kai-routines-hint', text: 'Пока нет выполненных тренировок по этому шаблону' }));
        return;
      }
      const box = ui.h('div', { class: 'kai-routine-hist' });
      body.appendChild(box);
      dates.slice(0, 80).forEach(function (d) {
        const st = summarizeLogs(byDate[d]);
        const row = ui.h('div', { class: 'kai-routine-histrow' });
        const main = ui.h('div', {});
        main.appendChild(ui.h('div', { class: 'kai-routine-histmain', text: formatDateRu(d) }));
        main.appendChild(ui.h('div', { class: 'kai-routine-histmeta', text: st.sets + ' подх. · ' + st.volume + ' кг' }));
        row.appendChild(main);
        row.appendChild(ui.button('Удалить', { accent: 'rose', onClick: function () {
          if (!window.confirm('Удалить тренировку за ' + formatDateRu(d) + '?')) { return; }
          guard(removeSession(plugin, routineId, d));
        } }));
        box.appendChild(row);
      });
    },
    buttons: [{ label: 'Закрыть' }]
  });
}

async function openTechniqueModal(plugin, ui, exerciseId, exerciseName) {
  const map = await techMap(plugin);
  const row = map[exerciseId] || null;
  const state = {
    text: row ? String(row.text || '') : '',
    video: row ? String(row.video || '') : ''
  };
  let saveFn = null;

  ui.openModal({
    title: 'Техника: ' + (exerciseName || exerciseId),
    width: 700,
    content: function (body, close) {
      body.appendChild(field(ui, 'Описание техники (до 2000 знаков)', textarea(ui, {
        rows: 8,
        value: state.text,
        placeholder: 'Исходное положение, движение, дыхание, типичные ошибки',
        onInput: function (v) { state.text = v; }
      })));

      body.appendChild(field(ui, 'Ссылка на видео', input(ui, {
        value: state.video,
        placeholder: 'https://youtu.be/...',
        onInput: function (v) { state.video = v; }
      })));

      if (techHasVideo(state.video)) {
        const link = document.createElement('a');
        link.className = 'kai-routine-link';
        link.href = state.video;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'Открыть: ' + videoLabel(state.video);
        body.appendChild(link);
      }

      body.appendChild(ui.h('div', { class: 'kai-routines-hint', text: 'Справочная информация, не медицинская рекомендация.' }));

      saveFn = async function () {
        const errs = validateTech(state.text, state.video);
        if (errs.length) { notice(errs[0]); return; }
        const ok = await saveTechnique(plugin, exerciseId, state.text, state.video);
        if (!ok) { return; }
        close();
        notice('Техника сохранена');
      };
    },
    buttons: [
      { label: 'Сохранить', accent: 'violet', onClick: function () { if (saveFn) { guard(saveFn()); } } },
      { label: 'Отмена' }
    ]
  });
}

async function openTechniqueListModal(plugin, ui) {
  const catalog = await exerciseCatalog(plugin);
  if (!catalog.length) { notice('Список упражнений пуст'); return; }
  const map = await techMap(plugin);
  let filter = '';

  ui.openModal({
    title: 'Справочник техники',
    width: 700,
    content: function (body) {
      body.appendChild(input(ui, {
        placeholder: 'Поиск упражнения',
        onInput: function (v) { filter = v; render(); }
      }));
      const box = ui.h('div', { class: 'kai-routine-pick' });
      body.appendChild(box);

      function render() {
        ui.clear(box);
        const q = filter.trim().toLowerCase();
        const list = catalog.filter(function (e) {
          return !q || e.name.toLowerCase().indexOf(q) >= 0;
        });
        if (!list.length) {
          box.appendChild(ui.h('div', { class: 'kai-routines-hint', text: 'Ничего не найдено' }));
          return;
        }
        list.forEach(function (e) {
          const t = map[e.id];
          const has = t && (String(t.text || '').trim() || String(t.video || '').trim());
          const row = ui.h('div', { class: 'kai-routine-pickrow' });
          const left = ui.h('div', {});
          left.appendChild(ui.h('div', { class: 'kai-routine-pickname', text: e.name }));
          const meta = [groupLabel(e.group), e.own ? 'своё' : '', has ? 'техника есть' : 'нет описания'].filter(Boolean).join(' · ');
          left.appendChild(ui.h('div', { class: 'kai-routine-pickgroup', text: meta }));
          row.appendChild(left);
          row.appendChild(ui.button(has ? 'Открыть' : 'Добавить', { onClick: function () {
            guard(openTechniqueModal(plugin, ui, e.id, e.name));
          } }));
          box.appendChild(row);
        });
      }
      render();
    },
    buttons: [{ label: 'Закрыть' }]
  });
}

/* ---------- карточка в разделе «Тренировки» ---------- */

function renderSummary(ui, box, list, recent) {
  ui.clear(box);
  const cells = [
    { label: 'Шаблонов', value: String(list.length) },
    { label: 'Тренировок за 30 дней', value: String(recent.sessions) },
    { label: 'Подходов за 30 дней', value: String(recent.sets) },
    { label: 'Тоннаж за 30 дней', value: recent.volume ? String(recent.volume) + ' кг' : '—' }
  ];
  cells.forEach(function (c) {
    const cell = ui.h('div', { class: 'kai-routine-sum-cell' });
    cell.appendChild(ui.h('div', { class: 'kai-routine-sum-label', text: c.label }));
    cell.appendChild(ui.h('div', { class: 'kai-routine-sum-value', text: c.value }));
    box.appendChild(cell);
  });
}

function renderRoutineList(plugin, ui, listEl, list) {
  ui.clear(listEl);
  if (!list.length) {
    listEl.appendChild(ui.h('div', { class: 'kai-routines-hint', text: 'Шаблонов пока нет. Нажмите «Новый шаблон».' }));
    return;
  }
  list.forEach(function (r) {
    const row = ui.h('div', { class: 'kai-routine-row' });
    const main = ui.h('div', {});
    main.appendChild(ui.h('div', { class: 'kai-routine-name', text: r.title || 'Без названия' }));

    const sets = r.items.reduce(function (s, x) { return s + (parseInt(x.sets, 10) || 0); }, 0);
    const vol = estimateVolume(r.items);
    const meta = [groupLabel(r.group), r.items.length + ' упр.', sets + ' подх.'];
    if (vol) { meta.push('~' + vol + ' кг'); }
    main.appendChild(ui.h('div', { class: 'kai-routine-meta', text: meta.filter(Boolean).join(' · ') }));
    row.appendChild(main);

    const btns = ui.h('div', { class: 'kai-routine-btns' });
    btns.appendChild(ui.button('Начать', { accent: 'emerald', onClick: function () {
      guard(openStartModal(plugin, ui, r.id));
    } }));
    btns.appendChild(ui.button('Изменить', { onClick: function () {
      guard(openRoutineModal(plugin, ui, r.id));
    } }));
    btns.appendChild(ui.button('История', { onClick: function () {
      guard(openHistoryModal(plugin, ui, r.id));
    } }));
    btns.appendChild(ui.button('Удалить', { accent: 'rose', onClick: function () {
      guard(deleteRoutine(plugin, r.id, r.title));
    } }));
    row.appendChild(btns);

    listEl.appendChild(row);
  });
}

function fillRoutinesCard(ui, host, plugin) {
  ui.clear(host);
  const inner = ui.h('div', { class: 'kai-routines-inner' });
  host.appendChild(inner);

  const head = ui.h('div', { class: 'kai-routines-head' });
  head.appendChild(ui.h('div', { class: 'kai-routines-title', text: 'Шаблоны тренировок' }));
  const actions = ui.h('div', { class: 'kai-routines-actions' });
  actions.appendChild(ui.button('Новый шаблон', { accent: 'violet', onClick: function () {
    guard(openRoutineModal(plugin, ui, null));
  } }));
  actions.appendChild(ui.button('Справочник техники', { onClick: function () {
    guard(openTechniqueListModal(plugin, ui));
  } }));
  head.appendChild(actions);
  inner.appendChild(head);

  const summary = ui.h('div', { class: 'kai-routine-summary' });
  inner.appendChild(summary);

  const listEl = ui.h('div', { class: 'kai-routines-list' });
  inner.appendChild(listEl);
  listEl.appendChild(ui.h('div', { class: 'kai-routines-hint', text: 'Загрузка…' }));

  const techLine = ui.h('div', { class: 'kai-routines-tech' });
  inner.appendChild(techLine);

  Promise.all([listRoutines(plugin), recentLogStats(plugin), techStats(plugin)]).then(function (res) {
    const list = res[0];
    const recent = res[1];
    const tech = res[2];
    renderSummary(ui, summary, list, recent);
    renderRoutineList(plugin, ui, listEl, list);
    ui.clear(techLine);
    techLine.appendChild(ui.h('div', { class: 'kai-routine-meta', text: 'Техника описана у ' + tech.filled + ' из ' + tech.total + ' упражнений' }));
    techLine.appendChild(ui.button('Открыть справочник', { onClick: function () {
      guard(openTechniqueListModal(plugin, ui));
    } }));
  }).catch(function (e) {
    console.error('[routines] card', e);
    ui.clear(listEl);
    listEl.appendChild(ui.h('div', { class: 'kai-routines-hint', text: 'Не удалось загрузить шаблоны' }));
  });
}

function findSectionsContainer(views) {
  if (!views) { return null; }
  const names = ['sections', 'SECTIONS', 'registry', 'REGISTRY', 'defs', 'DEFS'];
  for (let i = 0; i < names.length; i++) {
    const c = views[names[i]];
    if (!c || typeof c !== 'object') { continue; }
    if (typeof c.get === 'function' && typeof c.set === 'function') { return { kind: 'map', ref: c }; }
    return { kind: 'obj', ref: c };
  }
  return null;
}

function hookSection(plugin, id, tag, wrapper) {
  const views = (function () {
    try { return plugin.pg.modules.get('views'); } catch (e) { return null; }
  })();
  if (!views) { return false; }
  const tagKey = '__kaiWrapped' + tag;
  const make = function (def) {
    const next = {};
    Object.keys(def).forEach(function (k) { next[k] = def[k]; });
    // Исходный render фиксируем при обёртке: если реестр позже перезапишет def.render
    // нашей же обёрткой, ленивое чтение def.render уходило в бесконечную рекурсию.
    const original = def.render;
    next.render = function (bodyEl, ctx) {
      const self = this;
      const res = original.apply(self, arguments);
      try { wrapper(bodyEl, ctx); } catch (e) { console.error('[routines] wrapper', e); }
      return res;
    };
    next[tagKey] = true;
    return next;
  };

  const box = findSectionsContainer(views);
  if (box) {
    const def = box.kind === 'map' ? box.ref.get(id) : box.ref[id];
    if (def && typeof def.render === 'function') {
      if (def[tagKey]) { return true; }
      const next = make(def);
      if (box.kind === 'map') { box.ref.set(id, next); } else { box.ref[id] = next; }
      return true;
    }
  }

  if (typeof views.getSection === 'function' && typeof views.registerSection === 'function') {
    const def = views.getSection(id);
    if (def && typeof def.render === 'function') {
      if (def[tagKey]) { return true; }
      views.registerSection(make(def));
      return true;
    }
  }
  return false;
}

function wrapTraining(plugin) {
  const ok = hookSection(plugin, 'training', 'Routines', function (bodyEl, ctx) {
    if (!bodyEl) { return; }
    if (bodyEl.querySelector && bodyEl.querySelector('.kai-routines-card')) { return; }
    const ui = (ctx && ctx.ui) ? ctx.ui : uiOf(plugin);
    if (!ui) { return; }
    const host = ui.h('div', { class: 'kai-card kai-routines-card' });
    const tiles = bodyEl.querySelector ? bodyEl.querySelector('.kai-tiles') : null;
    if (tiles && tiles.parentNode) {
      tiles.parentNode.insertBefore(host, tiles.nextSibling);
    } else {
      bodyEl.appendChild(host);
    }
    fillRoutinesCard(ui, host, plugin);
  });
  if (!ok) { console.warn('[routines] не удалось подключиться к разделу «Тренировки»'); }
  return ok;
}

/* ---------- команды ---------- */

async function openRoutinesCenter(plugin) {
  const ui = uiOf(plugin);
  if (!ui) { notice('Интерфейс недоступен'); return; }
  let list = [];
  try { list = await listRoutines(plugin); } catch (e) { list = []; }
  let localList = list.slice();

  ui.openModal({
    title: 'Шаблоны тренировок',
    width: 720,
    content: function (body) {
      const box = ui.h('div', { class: 'kai-routines-list' });
      body.appendChild(box);
      renderRoutineList(plugin, ui, box, localList);
    },
    buttons: [
      { label: 'Новый шаблон', accent: 'violet', onClick: function () {
        guard(openRoutineModal(plugin, ui, null));
      } },
      { label: 'Закрыть' }
    ]
  });
}

function runSelftest() {
  const checks = [];
  function ok(name, value) {
    checks.push({ ok: true, name: name, detail: String(value == null ? '' : value) });
  }
  function bad(name, detail) {
    checks.push({ ok: false, name: name, detail: String(detail == null ? '' : detail) });
  }
  function eq(name, actual, expected) {
    const a = String(actual == null ? '' : actual);
    const e = String(expected == null ? '' : expected);
    if (a === e) { ok(name, a); } else { bad(name + ' (ждали ' + e + ')', a); }
  }

  eq('PATCH_LABEL', PATCH_LABEL, 'KAI-PATCH-122R');
  eq('TABLE_ROUTINES', TABLE_ROUTINES, 'training.routines');
  eq('TABLE_ITEMS', TABLE_ITEMS, 'training.routine_items');
  eq('TABLE_LOGS', TABLE_LOGS, 'training.routine_logs');
  eq('TABLE_TECH', TABLE_TECH, 'training.technique');
  eq('GROUP_ORDER: 6', GROUP_ORDER.length, 6);
  eq('ROUTINE_COLUMNS: 5', ROUTINE_COLUMNS.length, 5);
  eq('ITEM_COLUMNS: 9', ITEM_COLUMNS.length, 9);
  eq('LOG_COLUMNS: 10', LOG_COLUMNS.length, 10);
  eq('TECH_COLUMNS: 4', TECH_COLUMNS.length, 4);

  eq('parseReps 8', parseReps('8'), 8);
  eq('parseReps 8-12', parseReps('8-12'), 8);
  eq('parseReps до отказа', parseReps('до отказа'), 0);
  eq('parseReps пусто', parseReps(''), 0);
  eq('parseReps число', parseReps(10), 10);
  eq('parseReps 12 повторов', parseReps('12 повторов'), 12);

  eq('formatKg 600', formatKg(600), '60 кг');
  eq('formatKg 605', formatKg(605), '60,5 кг');
  eq('formatKg 0', formatKg(0), '—');

  eq('parseWeightInput 60', parseWeightInput('60'), 600);
  eq('parseWeightInput 60,5', parseWeightInput('60,5'), 605);
  eq('parseWeightInput пусто', parseWeightInput(''), 0);
  eq('parseWeightInput минус', parseWeightInput('-5'), 0);
  eq('parseWeightInput мусор', parseWeightInput('abc'), 0);

  eq('estimateVolume один', estimateVolume([{ sets: 3, reps: '10', weight: 600 }]), 1800);
  eq('estimateVolume пусто', estimateVolume([]), 0);
  eq('estimateVolume два', estimateVolume([
    { sets: 3, reps: '10', weight: 600 },
    { sets: 2, reps: '8', weight: 800 }
  ]), 3080);

  eq('summarizeLogs пусто', summarizeLogs([]).sessions, 0);
  const sum = summarizeLogs([
    { date: '2026-11-24', weight: 600, reps: 10 },
    { date: '2026-11-24', weight: 600, reps: 8 },
    { date: '2026-11-22', weight: 500, reps: 10 }
  ]);
  eq('summarizeLogs сессии', sum.sessions, 2);
  eq('summarizeLogs подходы', sum.sets, 3);
  eq('summarizeLogs тоннаж', sum.volume, 1580);
  eq('summarizeLogs дата', sum.last, '2026-11-24');

  eq('groupLabel legs', groupLabel('legs'), 'Ноги');
  eq('groupLabel неизвестная', groupLabel('zzz'), 'zzz');
  eq('normalizeGroup legs', normalizeGroup('legs'), 'legs');
  eq('normalizeGroup пусто', normalizeGroup(''), 'legs');
  eq('normalizeGroup мусор', normalizeGroup('bad'), 'legs');

  eq('pad2 3', pad2(3), '03');
  eq('pad2 12', pad2(12), '12');
  eq('todayStr длина', todayStr().length, 10);
  eq('todayStr части', todayStr().split('-').length, 3);

  eq('techHasVideo да', techHasVideo('https://youtu.be/x'), true);
  eq('techHasVideo нет', techHasVideo(''), false);
  eq('videoLabel YouTube', videoLabel('https://youtu.be/x'), 'YouTube');
  eq('videoLabel VK', videoLabel('https://vk.com/v'), 'VK');
  eq('videoLabel прочее', videoLabel('https://example.com/v'), 'Ссылка');

  eq('validateRoutine без названия', validateRoutine('', 'legs').length, 1);
  eq('validateRoutine ок', validateRoutine('Ноги', 'legs').length, 0);
  eq('validateRoutine плохая группа', validateRoutine('Ноги', 'bad').length, 1);
  eq('validateItem ок', validateItem({ exercise: 'b01', sets: 3 }).length, 0);
  eq('validateItem без упражнения', validateItem({ exercise: '', sets: 3 }).length, 1);
  eq('validateItem подходы 0', validateItem({ exercise: 'b01', sets: 0 }).length, 1);
  eq('validateItem подходы 25', validateItem({ exercise: 'b01', sets: 25 }).length, 1);
  eq('validateTech пусто', validateTech('', '').length, 1);
  eq('validateTech только ссылка', validateTech('', 'https://youtu.be/x').length, 0);
  eq('validateTech только текст', validateTech('текст', '').length, 0);

  eq('formatSets 3×8', formatSets(3, '8'), '3 × 8');
  eq('formatSets 4×8-12', formatSets(4, '8-12'), '4 × 8-12');
  eq('formatSets пусто', formatSets(0, ''), '—');

  eq('snippet пробелы', snippet('  a   b  ', 10), 'a b');
  eq('snippet обрезка', snippet('abcdefghij', 5), 'abcd…');

  const sorted = sortItems([
    { position: 2, name: 'Б' },
    { position: 1, name: 'А' }
  ]);
  eq('sortItems порядок', sorted[0].position, 1);

  eq('init это функция', typeof init, 'function');
  eq('dispose это функция', typeof dispose, 'function');
  eq('wrapTraining это функция', typeof wrapTraining, 'function');
  eq('runSelftest это функция', typeof runSelftest, 'function');

  return checks;
}

function showReport(ui, text) {
  ui.openModal({
    title: 'Самотест 0.12.2',
    width: 760,
    content: function (body) {
      const area = ui.h('textarea', { class: 'kai-routine-textarea' });
      area.rows = 22;
      area.readOnly = true;
      area.value = text;
      body.appendChild(area);
    },
    buttons: [
      { label: 'Копировать', accent: 'violet', onClick: function () { copyText(text); } },
      { label: 'Закрыть' }
    ]
  });
}

/* ---------- жизненный цикл ---------- */

function defineTables(plugin) {
  const S = store(plugin);
  if (!S || typeof S.defineTable !== 'function') {
    console.error('[routines] storage недоступен');
    return;
  }
  const specs = [
    { name: TABLE_ROUTINES, folder: FOLDER_ROUTINES, version: 1, history: {}, columns: ROUTINE_COLUMNS },
    { name: TABLE_ITEMS, folder: FOLDER_ROUTINES, version: 1, history: {}, columns: ITEM_COLUMNS },
    { name: TABLE_LOGS, folder: FOLDER_LOGS, version: 1, history: {}, columns: LOG_COLUMNS },
    { name: TABLE_TECH, folder: FOLDER_TECH, version: 1, history: {}, columns: TECH_COLUMNS }
  ];
  specs.forEach(function (spec) {
    try { S.defineTable(spec); } catch (e) { console.error('[routines] defineTable ' + spec.name, e); }
  });
}

function registerCommands(plugin) {
  function add(id, name, callback) {
    try { plugin.addCommand({ id: id, name: name, callback: callback }); }
    catch (e) { console.error('[routines] addCommand ' + id, e); }
  }
  add('kairos-routines', 'Тренировки: шаблоны тренировок', function () {
    guard(openRoutinesCenter(plugin));
  });
  add('kairos-technique', 'Тренировки: справочник техники', function () {
    const ui = uiOf(plugin);
    if (!ui) { notice('Интерфейс недоступен'); return; }
    guard(openTechniqueListModal(plugin, ui));
  });
  add('kairos-routines-selftest', 'Kairos: самотест 0.12.2', function () {
    const ui = uiOf(plugin);
    const checks = runSelftest();
    const text = checksToText(checks, '0.12.2');
    if (ui) { showReport(ui, text); } else { console.log(text); }
  });
}

function init(plugin) {
  if (started) { return; }
  started = true;
  defineTables(plugin);
  registerCommands(plugin);

  const first = (function () {
    try { return wrapTraining(plugin); } catch (e) { console.error('[routines] wrap', e); return false; }
  })();
  if (!first) {
    setTimeout(function () {
      try { wrapTraining(plugin); } catch (e) { console.error('[routines] wrap-retry', e); }
    }, 600);
  }
}

function dispose() {
  started = false;
}

module.exports = {
  init: init,
  dispose: dispose,
  PATCH_LABEL: PATCH_LABEL,
  TABLE_ROUTINES: TABLE_ROUTINES,
  TABLE_ITEMS: TABLE_ITEMS,
  TABLE_LOGS: TABLE_LOGS,
  TABLE_TECH: TABLE_TECH,
  GROUP_ORDER: GROUP_ORDER,
  GROUP_LABELS: GROUP_LABELS,
  ROUTINE_COLUMNS: ROUTINE_COLUMNS,
  ITEM_COLUMNS: ITEM_COLUMNS,
  LOG_COLUMNS: LOG_COLUMNS,
  TECH_COLUMNS: TECH_COLUMNS,
  parseReps: parseReps,
  formatKg: formatKg,
  parseWeightInput: parseWeightInput,
  estimateVolume: estimateVolume,
  summarizeLogs: summarizeLogs,
  formatSets: formatSets,
  snippet: snippet,
  techHasVideo: techHasVideo,
  videoLabel: videoLabel,
  sortItems: sortItems,
  groupLabel: groupLabel,
  normalizeGroup: normalizeGroup,
  validateRoutine: validateRoutine,
  validateItem: validateItem,
  validateTech: validateTech,
  checksToText: checksToText,
  runSelftest: runSelftest,
  wrapTraining: wrapTraining
};