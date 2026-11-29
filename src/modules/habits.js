'use strict';
// Kairos OS · habits.js · ежедневные привычки: список, отметки, XP за день.

const ATTR_IDS = ['health', 'intellect', 'spirit', 'social', 'career', 'finance'];
const LIST_FOLDER = '10 Цели/Привычки';
const MARKS_FOLDER = '10 Цели/Привычки/Отметки';
const CANONICAL_LIST_YEAR = 2000;
const TEST_FOLDER = '00 Система/Кэш/Самотест привычек';
const MAX_PER_ATTR = 7;
const MAX_TOTAL = 42;
const XP_PER_ATTR_MAX = 60;

const LIST_COLUMNS = [
  { name: 'attr', type: 'enum', label: 'Атрибут', values: ATTR_IDS.slice(), required: true },
  { name: 'title', type: 'str', label: 'Название', maxLen: 60, required: true },
  { name: 'kind', type: 'enum', label: 'Тип', values: ['binary', 'count'], required: true },
  { name: 'unit', type: 'str', label: 'Единица', maxLen: 20 },
  { name: 'norm', type: 'int', label: 'Норма', min: 1, max: 100000, required: true },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 500 },
  { name: 'archived', type: 'int', label: 'Архив', min: 0, max: 1 },
  { name: 'created', type: 'date', label: 'Создано' },
  // Срок: пусто — бессрочная; дата — привычка действует по этот день включительно.
  { name: 'until', type: 'date', label: 'Действует до' }
];
const LIST_COLUMNS_V1 = LIST_COLUMNS.slice(0, LIST_COLUMNS.length - 1);

// Привычка действует на дату: бессрочная или срок ещё не прошёл.
function isLiveOn(h, dateStr) {
  return !h.until || String(dateStr) <= String(h.until);
}

const MARKS_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'habit', type: 'ref', label: 'Привычка', required: true, ref: 'habits.list', maxLen: 64 },
  { name: 'value', type: 'int', label: 'Значение', min: 0, max: 100000 },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 200 }
];

let pluginRef = null;
let listTable = null;
let marksByYear = new Map();
let sectionRegistered = false;
let viewDate = '';

function msgOf(e) { return e && e.message ? e.message : String(e); }

function pad2(n) { return (n < 10 ? '0' : '') + n; }

function isoToday() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function yearOf(dateStr) {
  const m = /^(\d{4})-/.exec(String(dateStr || ''));
  return m ? Number(m[1]) : new Date().getFullYear();
}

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

const LOCAL_ICONS = {
  edit: ['M4 20h4l10-10-4-4L4 16z', 'M13.5 6.5l4 4'],
  archive: ['M3 6h18v4H3z', 'M5 10v10h14V10', 'M10 14h4'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7v14h12V7', 'M10 11v6', 'M14 11v6'],
  dot: ['c12 12 2']
};

function localIcon(name, size) {
  const paths = LOCAL_ICONS[name] || LOCAL_ICONS.dot;
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('xmlns', svgNS);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size || 16));
  svg.setAttribute('height', String(size || 16));
  svg.setAttribute('class', 'kai-icon');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (let i = 0; i < paths.length; i++) {
    const p = paths[i];
    if (p.charAt(0) === 'c') {
      const parts = p.slice(1).split(' ');
      const c = document.createElementNS(svgNS, 'circle');
      c.setAttribute('cx', parts[0] || '12');
      c.setAttribute('cy', parts[1] || '12');
      c.setAttribute('r', parts[2] || '2');
      svg.appendChild(c);
    } else {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', p);
      svg.appendChild(path);
    }
  }
  return svg;
}

function showNotice(text, time) {
  try { new obsidian.Notice(text, time || 5000); } catch (e) { console.log('[Kairos OS] ' + text); }
}

function defineTables(storage) {
  if (!storage.getDef('habits.list')) {
    storage.defineTable({
      name: 'habits.list',
      title: 'Привычки',
      folder: LIST_FOLDER,
      columns: LIST_COLUMNS,
      version: 2,
      history: { 1: LIST_COLUMNS_V1 },
      migrations: { 2: function (rec) { if (rec.until === undefined) rec.until = null; return rec; } },
      idPrefix: 'h'
    });
  }
  if (!storage.getDef('habits.marks')) {
    storage.defineTable({
      name: 'habits.marks',
      title: 'Отметки привычек',
      folder: MARKS_FOLDER,
      columns: MARKS_COLUMNS,
      version: 1,
      idPrefix: 'm'
    });
  }
}

async function ensureLoaded() {
  if (listTable) return;
  const M = resolveM(pluginRef);
  const st = M.storage;
  if (!st) throw new Error('Модуль хранения не загружен');
  defineTables(st);
  listTable = await st.open('habits.list', CANONICAL_LIST_YEAR);
}

async function getMarksTableForYear(year) {
  const y = Number(year) || new Date().getFullYear();
  if (marksByYear.has(y)) return marksByYear.get(y);
  const M = resolveM(pluginRef);
  const st = M.storage;
  if (!st) throw new Error('Модуль хранения не загружен');
  const t = await st.open('habits.marks', y);
  marksByYear.set(y, t);
  return t;
}

function checkLimits(totalActive, perAttrActive) {
  if (perAttrActive >= MAX_PER_ATTR) {
    return { ok: false, reason: 'В одном атрибуте не больше ' + MAX_PER_ATTR + ' активных привычек' };
  }
  if (totalActive >= MAX_TOTAL) {
    return { ok: false, reason: 'Всего не больше ' + MAX_TOTAL + ' активных привычек' };
  }
  return { ok: true, reason: '' };
}

function validateHabit(input) {
  const errors = [];
  if (!input || typeof input !== 'object') return ['Нет данных'];
  const attr = String(input.attr || '');
  if (ATTR_IDS.indexOf(attr) < 0) errors.push('Атрибут: ' + ATTR_IDS.join(', '));
  const title = String(input.title || '').trim();
  if (!title) errors.push('Название: обязательное поле');
  else if (title.length > 60) errors.push('Название: не длиннее 60 символов');
  const kind = String(input.kind || '');
  if (kind !== 'binary' && kind !== 'count') errors.push('Тип: бинарная или количественная');
  if (kind === 'count') {
    const n = Number(input.norm);
    if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 100000) {
      errors.push('Норма: целое число от 1 до 100 000');
    }
    const u = String(input.unit || '').trim();
    if (u.length > 20) errors.push('Единица измерения: не длиннее 20 символов');
  }
  const note = String(input.note || '').trim();
  if (note.length > 500) errors.push('Заметка: не длиннее 500 символов');
  const until = String(input.until || '').trim();
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) errors.push('Срок: дата в виде ГГГГ-ММ-ДД');
  return errors;
}

function normalizeHabitInput(input) {
  return {
    attr: String(input.attr),
    title: String(input.title || '').trim(),
    kind: String(input.kind),
    unit: input.kind === 'count' ? String(input.unit || '').trim() : '',
    norm: input.kind === 'binary' ? 1 : Math.floor(Number(input.norm)),
    note: String(input.note || '').trim(),
    until: String(input.until || '').trim() || null
  };
}

async function _addHabit(listT, input) {
  const errors = validateHabit(input);
  if (errors.length) throw new Error(errors.join('; '));
  const today0 = isoToday();
  const active = listT.all().filter(function (r) { return !r.archived && isLiveOn(r, today0); });
  const inAttr = active.filter(function (r) { return r.attr === input.attr; }).length;
  const lim = checkLimits(active.length, inAttr);
  if (!lim.ok) throw new Error(lim.reason);
  const rec = normalizeHabitInput(input);
  rec.archived = 0;
  rec.created = isoToday();
  return listT.add(rec);
}

async function _updateHabit(listT, id, input) {
  const cur = listT.get(id);
  if (!cur) throw new Error('Привычка не найдена');
  const errors = validateHabit(input);
  if (errors.length) throw new Error(errors.join('; '));
  if (input.attr !== cur.attr && !cur.archived) {
    const active = listT.all().filter(function (r) { return !r.archived && r.id !== id; });
    const inAttr = active.filter(function (r) { return r.attr === input.attr; }).length;
    const lim = checkLimits(active.length, inAttr);
    if (!lim.ok) throw new Error(lim.reason);
  }
  return listT.update(id, normalizeHabitInput(input));
}

function _toggleArchive(listT, id) {
  const rec = listT.get(id);
  if (!rec) throw new Error('Привычка не найдена');
  if (!rec.archived) {
    return listT.update(id, { archived: 1 });
  }
  const active = listT.all().filter(function (r) { return !r.archived && r.id !== id; });
  const inAttr = active.filter(function (r) { return r.attr === rec.attr; }).length;
  const lim = checkLimits(active.length, inAttr);
  if (!lim.ok) throw new Error(lim.reason);
  return listT.update(id, { archived: 0 });
}

function _deleteHabit(listT, id) {
  return listT.remove(id);
}

async function _markHabit(listT, mt, habitId, dateStr, value) {
  const habit = listT.get(habitId);
  if (!habit) throw new Error('Привычка не найдена');
  let v = Math.floor(Number(value) || 0);
  if (habit.kind === 'binary') v = v > 0 ? 1 : 0;
  else if (v < 0) v = 0;
  else if (v > 100000) v = 100000;
  const all = mt.all();
  let existing = null;
  for (let i = 0; i < all.length; i++) {
    if (all[i].habit === habitId && all[i].date === dateStr) { existing = all[i]; break; }
  }
  if (v <= 0) {
    if (existing) mt.remove(existing.id);
    return null;
  }
  if (existing) return mt.update(existing.id, { value: v });
  return mt.add({ date: dateStr, habit: habitId, value: v });
}

function _clearMark(mt, habitId, dateStr) {
  const all = mt.all();
  for (let i = 0; i < all.length; i++) {
    if (all[i].habit === habitId && all[i].date === dateStr) {
      return mt.remove(all[i].id);
    }
  }
  return false;
}

function _xpForDate(listT, mt, dateStr) {
  const habits = listT.all().filter(function (h) { return !h.archived && isLiveOn(h, dateStr); });
  const marks = mt.all().filter(function (m) { return m.date === dateStr; });
  const markByHabit = new Map();
  for (let i = 0; i < marks.length; i++) markByHabit.set(marks[i].habit, marks[i]);
  const byAttr = {};
  const habitsByAttr = {};
  for (let i = 0; i < ATTR_IDS.length; i++) {
    byAttr[ATTR_IDS[i]] = { xp: 0, avgP: 0, done: 0, total: 0 };
    habitsByAttr[ATTR_IDS[i]] = [];
  }
  for (let i = 0; i < habits.length; i++) {
    const h = habits[i];
    if (habitsByAttr[h.attr]) habitsByAttr[h.attr].push(h);
  }
  let totalXp = 0;
  for (let i = 0; i < ATTR_IDS.length; i++) {
    const id = ATTR_IDS[i];
    const hs = habitsByAttr[id];
    if (!hs.length) continue;
    let sumP = 0;
    let done = 0;
    for (let j = 0; j < hs.length; j++) {
      const h = hs[j];
      const mark = markByHabit.get(h.id);
      let p = 0;
      if (mark) {
        if (h.kind === 'binary') p = mark.value > 0 ? 1 : 0;
        else p = Math.min(1, (mark.value || 0) / h.norm);
      }
      if (p > 0) done++;
      sumP += p;
    }
    const avgP = sumP / hs.length;
    byAttr[id] = { xp: XP_PER_ATTR_MAX * avgP, avgP: avgP, done: done, total: hs.length };
    totalXp += byAttr[id].xp;
  }
  return { date: dateStr, total: totalXp, byAttr: byAttr };
}

function _hasHabits(listT) {
  if (!listT) return false;
  const active = listT.all().filter(function (h) { return !h.archived; });
  const counts = {};
  for (let i = 0; i < ATTR_IDS.length; i++) counts[ATTR_IDS[i]] = 0;
  for (let i = 0; i < active.length; i++) {
    const a = active[i].attr;
    if (counts[a] !== undefined) counts[a]++;
  }
  for (let i = 0; i < ATTR_IDS.length; i++) {
    if (!counts[ATTR_IDS[i]]) return false;
  }
  return true;
}

async function addHabit(input) {
  await ensureLoaded();
  return _addHabit(listTable, input);
}

async function updateHabit(id, input) {
  await ensureLoaded();
  return _updateHabit(listTable, id, input);
}

async function toggleArchiveHabit(id) {
  await ensureLoaded();
  return _toggleArchive(listTable, id);
}

async function deleteHabit(id) {
  await ensureLoaded();
  const y = new Date().getFullYear();
  const allYears = marksByYear;
  const years = Array.from(allYears.keys());
  if (years.indexOf(y) < 0) years.push(y);
  for (let i = 0; i < years.length; i++) {
    const mt = await getMarksTableForYear(years[i]);
    const all = mt.all();
    for (let j = 0; j < all.length; j++) {
      if (all[j].habit === id) mt.remove(all[j].id);
    }
  }
  return _deleteHabit(listTable, id);
}

async function markHabit(habitId, dateStr, value) {
  await ensureLoaded();
  const mt = await getMarksTableForYear(yearOf(dateStr));
  return _markHabit(listTable, mt, habitId, dateStr, value);
}

async function clearMark(habitId, dateStr) {
  await ensureLoaded();
  const mt = await getMarksTableForYear(yearOf(dateStr));
  return _clearMark(mt, habitId, dateStr);
}

async function getMark(habitId, dateStr) {
  await ensureLoaded();
  const mt = await getMarksTableForYear(yearOf(dateStr));
  const all = mt.all();
  for (let i = 0; i < all.length; i++) {
    if (all[i].habit === habitId && all[i].date === dateStr) return all[i];
  }
  return null;
}

async function xpForDate(dateStr) {
  await ensureLoaded();
  const mt = await getMarksTableForYear(yearOf(dateStr));
  return _xpForDate(listTable, mt, dateStr);
}

async function listHabits(opts) {
  await ensureLoaded();
  const o = opts || {};
  const all = listTable.all();
  if (o.includeArchived) return all;
  return all.filter(function (h) { return !h.archived; });
}

function hasHabits() {
  return _hasHabits(listTable);
}

function hasHabitsFor(listT) {
  return _hasHabits(listT);
}

// ---------- интерфейс ----------

function smallIconBtn(ui, iconEl, title, onClick) {
  const b = ui.h('button', { type: 'button', class: 'kai-btn kai-btn-ghost kai-btn-sm', title: title });
  b.appendChild(iconEl);
  b.addEventListener('click', onClick);
  return b;
}

function makeRow(ui, core, habit, mark, date, refresh) {
  const h = ui.h;
  let control;
  if (habit.kind === 'binary') {
    const isDone = mark && mark.value > 0;
    const btn = ui.button(isDone ? 'Готово' : 'Отметить', {
      kind: isDone ? 'primary' : 'ghost',
      small: true,
      icon: 'check'
    });
    btn.addEventListener('click', async function (e) {
      e.stopPropagation();
      try {
        await markHabit(habit.id, date, isDone ? 0 : 1);
        refresh();
      } catch (err) { showNotice('Привычка: ' + msgOf(err)); }
    });
    control = btn;
  } else {
    const inp = h('input', {
      class: 'kai-input', type: 'number', min: 0, max: 100000,
      placeholder: '0',
      style: { width: '84px', height: '28px', padding: '0 8px', fontSize: '13px' }
    });
    inp.value = mark ? String(mark.value) : '';
    const save = async function () {
      const v = Math.max(0, Math.floor(Number(inp.value) || 0));
      try { await markHabit(habit.id, date, v); refresh(); }
      catch (err) { showNotice('Привычка: ' + msgOf(err)); }
    };
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); save(); }
    });
    const btn = ui.button('', { kind: 'ghost', small: true, icon: 'check' });
    btn.addEventListener('click', save);
    control = h('div', { class: 'kai-row', style: { gap: '4px', flexWrap: 'nowrap' } }, inp, btn);
  }
  const statusText = habit.kind === 'binary'
    ? (mark && mark.value > 0 ? 'Выполнено' : 'Не отмечено')
    : (mark ? String(mark.value) + ' из ' + habit.norm + (habit.unit ? ' ' + habit.unit : '') : '0 из ' + habit.norm + (habit.unit ? ' ' + habit.unit : ''));
  return h('div', { class: 'kai-todo' },
    control,
    h('div', { style: { flex: '1', minWidth: '0' } },
      h('div', { style: { fontWeight: '500' }, text: habit.title }),
      h('div', { class: 'kai-hint', text: statusText + (habit.until ? ' · до ' + habit.until.split('-').reverse().join('.') : '') })),
    smallIconBtn(ui, localIcon('edit', 14), 'Изменить', function (e) {
      e.stopPropagation();
      openHabitForm(ui, core, habit, habit.attr, refresh);
    }),
    smallIconBtn(ui, localIcon('archive', 14), 'В архив', async function (e) {
      e.stopPropagation();
      try { await toggleArchiveHabit(habit.id); refresh(); }
      catch (err) { showNotice('Привычка: ' + msgOf(err)); }
    }),
    smallIconBtn(ui, ui.icon('x', 14), 'Удалить', function (e) {
      e.stopPropagation();
      confirmDeleteHabit(ui, habit, refresh);
    }));
}

function confirmDeleteHabit(ui, habit, onDone) {
  const h = ui.h;
  const text = h('p', { text: 'Удалить привычку «' + habit.title + '»? Все отметки этой привычки за все годы будут удалены.' });
  const m = ui.openModal({
    title: 'Удалить привычку?',
    width: 460,
    content: function (host) { host.appendChild(text); },
    buttons: [
      { label: 'Отмена' },
      { label: 'Удалить', kind: 'danger', icon: 'x', onClick: async function () {
        try {
          await deleteHabit(habit.id);
          if (m && typeof m.close === 'function') m.close();
          onDone();
        } catch (e) { showNotice('Ошибка: ' + msgOf(e)); }
      } }
    ]
  });
}

function openHabitForm(ui, core, habit, initialAttr, onDone) {
  const h = ui.h;
  const isEdit = !!habit;

  const inputTitle = h('input', { class: 'kai-input', type: 'text', placeholder: 'Например, Утренняя зарядка' });
  inputTitle.value = isEdit ? (habit.title || '') : '';
  inputTitle.setAttribute('maxlength', '60');

  const selectAttr = h('select', { class: 'kai-input' });
  for (let i = 0; i < core.ATTRIBUTES.length; i++) {
    const o = h('option', { value: core.ATTRIBUTES[i].id, text: core.ATTRIBUTES[i].name });
    selectAttr.appendChild(o);
  }
  selectAttr.value = isEdit ? habit.attr : (initialAttr || 'health');

  let kindChosen = isEdit ? habit.kind : 'binary';
  const typeWrap = h('div', { class: 'kai-seg' });
  const typeBtns = {};
  const kindItems = [['binary', 'Да или нет'], ['count', 'Количество']];
  for (let i = 0; i < kindItems.length; i++) {
    const kid = kindItems[i][0];
    const b = h('button', { type: 'button', class: 'kai-seg-btn' + (kindChosen === kid ? ' is-active' : ''), text: kindItems[i][1] });
    (function (kid, b) {
      b.addEventListener('click', function () {
        kindChosen = kid;
        for (const k in typeBtns) {
          typeBtns[k].classList.toggle('is-active', k === kid);
        }
        updateTypeFields();
      });
    })(kid, b);
    typeBtns[kid] = b;
    typeWrap.appendChild(b);
  }

  const inputUnit = h('input', { class: 'kai-input', type: 'text', placeholder: 'раз, минут, страниц' });
  inputUnit.value = isEdit ? (habit.unit || '') : '';
  inputUnit.setAttribute('maxlength', '20');

  const inputNorm = h('input', { class: 'kai-input', type: 'number', min: 1, max: 100000, placeholder: '1' });
  inputNorm.value = isEdit ? String(habit.norm || 1) : '1';

  const inputNote = h('textarea', { class: 'kai-textarea', placeholder: 'Необязательно' });
  inputNote.value = isEdit ? (habit.note || '') : '';

  // Срок: бессрочная или до даты
  let termChosen = isEdit && habit.until ? 'until' : 'forever';
  const inputUntil = h('input', { class: 'kai-input', type: 'date', style: { maxWidth: '190px' } });
  inputUntil.value = isEdit && habit.until ? habit.until : (function () {
    const d = new Date(); d.setDate(d.getDate() + 30);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  })();
  const termWrap = h('div', { class: 'kai-seg' });
  const termBtns = {};
  [['forever', 'Бессрочная'], ['until', 'До даты']].forEach(function (it) {
    const b = h('button', { type: 'button', class: 'kai-seg-btn' + (termChosen === it[0] ? ' is-active' : ''), text: it[1] });
    b.addEventListener('click', function () {
      termChosen = it[0];
      for (const k in termBtns) termBtns[k].classList.toggle('is-active', k === it[0]);
      inputUntil.style.display = termChosen === 'until' ? '' : 'none';
    });
    termBtns[it[0]] = b;
    termWrap.appendChild(b);
  });
  inputUntil.style.display = termChosen === 'until' ? '' : 'none';

  const field = function (label, control, hint) {
    return h('div', { class: 'kai-field' },
      h('label', { class: 'kai-field-label', text: label }),
      control,
      hint ? h('div', { class: 'kai-field-hint', text: hint }) : null);
  };

  const unitField = field('Единица', inputUnit, 'раз, минут, страниц');
  const normField = field('Норма', inputNorm, 'Целое число от 1 до 100 000');

  function updateTypeFields() {
    const isCount = kindChosen === 'count';
    unitField.style.display = isCount ? '' : 'none';
    normField.style.display = isCount ? '' : 'none';
  }
  updateTypeFields();

  const errBox = h('div', { class: 'kai-field-error', style: { display: 'none', marginTop: '12px' } });

  const formEl = h('div', { class: 'kai-form-grid' },
    field('Атрибут', selectAttr),
    field('Название', inputTitle, 'До 60 символов'),
    h('div', { class: 'kai-span-2' }, h('div', { class: 'kai-field' },
      h('label', { class: 'kai-field-label', text: 'Тип' }), typeWrap)),
    unitField,
    normField,
    h('div', { class: 'kai-span-2' }, h('div', { class: 'kai-field' },
      h('label', { class: 'kai-field-label', text: 'Срок' }),
      h('div', { class: 'kai-row' }, termWrap, inputUntil),
      h('div', { class: 'kai-field-hint', text: 'Привычка со сроком приносит XP по указанный день включительно, потом уходит в «Завершённые». Начисленный опыт сохраняется.' }))),
    h('div', { class: 'kai-span-2' }, field('Заметка', inputNote, 'Необязательно')));

  const hostBody = h('div', null, formEl, errBox);

  const modal = ui.openModal({
    title: isEdit ? 'Изменить привычку' : 'Новая привычка',
    width: 640,
    content: function (host) { host.appendChild(hostBody); },
    buttons: [
      { label: 'Отмена' },
      { label: isEdit ? 'Сохранить' : 'Создать', kind: 'primary', icon: 'check', onClick: async function () {
        errBox.style.display = 'none';
        errBox.textContent = '';
        try {
          const data = {
            attr: selectAttr.value,
            title: inputTitle.value,
            kind: kindChosen,
            unit: kindChosen === 'count' ? inputUnit.value : '',
            norm: kindChosen === 'count' ? inputNorm.value : 1,
            note: inputNote.value,
            until: termChosen === 'until' ? inputUntil.value : ''
          };
          if (termChosen === 'until' && !inputUntil.value) throw new Error('Срок: выберите дату');
          if (isEdit) await updateHabit(habit.id, data);
          else await addHabit(data);
          if (modal && typeof modal.close === 'function') modal.close();
          onDone();
        } catch (e) {
          errBox.textContent = msgOf(e);
          errBox.style.display = '';
        }
      } }
    ]
  });
}

async function renderHabits(body, ctx) {
  const ui = ctx.ui, core = ctx.core, h = ui.h;
  ui.clear(body);
  try { await ensureLoaded(); }
  catch (e) {
    body.appendChild(ui.card({ title: 'Привычки', icon: 'alert' },
      h('p', { class: 'kai-muted', text: 'Хранилище недоступно: ' + msgOf(e) })));
    return;
  }

  const date = viewDate || isoToday();
  const today = isoToday();
  const all = listTable.all();
  // На выбранную дату: действующие привычки; завершённые по сроку показываем отдельно вместе с архивом.
  const active = all.filter(function (x) { return !x.archived && isLiveOn(x, date); });
  const archived = all.filter(function (x) { return x.archived || !isLiveOn(x, date); });

  const mt = await getMarksTableForYear(yearOf(date));
  const dayMarks = mt.all().filter(function (m) { return m.date === date; });
  const marksIndex = new Map();
  for (let i = 0; i < dayMarks.length; i++) marksIndex.set(dayMarks[i].habit, dayMarks[i]);

  const xp = _xpForDate(listTable, mt, date);
  let maxXp = 0;
  for (let i = 0; i < ATTR_IDS.length; i++) {
    if (xp.byAttr[ATTR_IDS[i]].total > 0) maxXp += XP_PER_ATTR_MAX;
  }

  const dateInput = h('input', { class: 'kai-input', type: 'date', style: { width: '164px' } });
  dateInput.value = date;
  dateInput.addEventListener('change', function () {
    viewDate = dateInput.value || today;
    renderHabits(body, ctx);
  });

  body.appendChild(h('div', { class: 'kai-hero kai-mb' },
    h('div', { class: 'kai-hero-title', text: date === today ? 'Привычки на сегодня' : 'Привычки на ' + date }),
    h('p', { class: 'kai-hero-text', text: 'XP начисляется по мере отметки. Формула дня: 60 × среднее выполнение по привычкам атрибута.' }),
    h('div', { class: 'kai-row kai-mt' },
      ui.chip('XP за день: ' + Math.round(xp.total) + (maxXp > 0 ? ' из ' + maxXp : ''), { tone: xp.total > 0 ? 'ok' : 'info', icon: 'bolt' }),
      ui.chip('Активных привычек: ' + active.length + ' из ' + MAX_TOTAL, { icon: 'check' }),
      dateInput,
      date !== today ? ui.button('Сегодня', {
        kind: 'ghost', small: true,
        onClick: function () { viewDate = ''; renderHabits(body, ctx); }
      }) : null)));

  const grid = h('div', { class: 'kai-grid kai-mb' });
  for (let ai = 0; ai < core.ATTRIBUTES.length; ai++) {
    const attr = core.ATTRIBUTES[ai];
    const attrXp = xp.byAttr[attr.id] || { xp: 0, avgP: 0, done: 0, total: 0 };
    const attrHabits = active.filter(function (x) { return x.attr === attr.id; });
    const cardHost = h('div', { class: 'kai-col-6' });

    const addBtn = ui.button('Добавить', {
      kind: 'primary', small: true, icon: 'sparkle',
      disabled: attrHabits.length >= MAX_PER_ATTR,
      onClick: function () { openHabitForm(ui, core, null, attr.id, function () { renderHabits(body, ctx); }); }
    });

    const card = ui.card({
      title: attr.name,
      subtitle: attrHabits.length + ' из ' + MAX_PER_ATTR + ' привычек',
      icon: attr.icon,
      actions: addBtn
    });

    card.appendChild(h('div', { class: 'kai-row kai-mb' },
      ui.bar({ value: attrXp.avgP, color: 'var(--kai-attr-' + attr.id + ')' }),
      h('span', { class: 'kai-hint', text: Math.round(attrXp.xp) + ' из ' + XP_PER_ATTR_MAX + ' XP' })));

    if (!attrHabits.length) {
      card.appendChild(h('p', { class: 'kai-hint', text: 'Привычек пока нет. Добавьте от одной до семи.' }));
    } else {
      const listHost = h('div');
      for (let hi = 0; hi < attrHabits.length; hi++) {
        const habit = attrHabits[hi];
        const mark = marksIndex.get(habit.id) || null;
        listHost.appendChild(makeRow(ui, core, habit, mark, date, function () { renderHabits(body, ctx); }));
      }
      card.appendChild(listHost);
    }

    cardHost.appendChild(card);
    grid.appendChild(cardHost);
  }
  body.appendChild(grid);

  if (archived.length > 0) {
    const archivedHost = h('div');
    for (let i = 0; i < archived.length; i++) {
      const habit = archived[i];
      const attrName = (function (id) {
        for (let j = 0; j < core.ATTRIBUTES.length; j++) if (core.ATTRIBUTES[j].id === id) return core.ATTRIBUTES[j].name;
        return id;
      })(habit.attr);
      const finished = !habit.archived;
      archivedHost.appendChild(h('div', { class: 'kai-todo' },
        h('div', { style: { flex: '1', minWidth: '0' } },
          h('div', { style: { fontWeight: '500' }, text: habit.title }),
          h('div', { class: 'kai-hint', text: 'Атрибут: ' + attrName + (finished ? ' · срок истёк ' + String(habit.until).split('-').reverse().join('.') : ' · в архиве') })),
        finished
          ? smallIconBtn(ui, localIcon('edit', 14), 'Продлить или сделать бессрочной', function () {
            openHabitForm(ui, core, habit, habit.attr, function () { renderHabits(body, ctx); });
          })
          : smallIconBtn(ui, localIcon('archive', 14), 'Вернуть в работу', async function () {
            try { await toggleArchiveHabit(habit.id); renderHabits(body, ctx); }
            catch (err) { showNotice('Привычка: ' + msgOf(err)); }
          }),
        smallIconBtn(ui, ui.icon('x', 14), 'Удалить', function () { confirmDeleteHabit(ui, habit, function () { renderHabits(body, ctx); }); })));
    }
    body.appendChild(ui.card({
      title: 'Архив и завершённые',
      subtitle: 'Приостановленные привычки и привычки, у которых истёк срок',
      icon: 'archive'
    }, archivedHost));
  }
}

function ensureSection() {
  if (sectionRegistered) return;
  const M = resolveM(pluginRef);
  if (!M.views || typeof M.views.registerSection !== 'function') return;
  M.views.registerSection({
    id: 'habits',
    title: 'Привычки',
    icon: 'check',
    group: 'growth',
    step: 4,
    subtitle: 'Ежедневные отметки и XP',
    render: function (body, ctx) { return renderHabits(body, ctx); }
  });
  sectionRegistered = true;
}

// ---------- самотест ----------

async function selfTest() {
  const out = [];
  const M = resolveM(pluginRef);
  const st = M.storage;

  async function check(name, fn) {
    try {
      const r = await fn();
      if (r === true) out.push({ name: name, ok: true, detail: '' });
      else if (r && typeof r === 'object' && 'ok' in r) out.push({ name: name, ok: !!r.ok, detail: r.detail || '' });
      else out.push({ name: name, ok: false, detail: String(r) });
    } catch (e) {
      out.push({ name: name, ok: false, detail: 'исключение: ' + msgOf(e) });
    }
  }

  let listT = null;
  let marksT = null;
  try {
    if (!st.getDef('habits.list')) defineTables(st);

    st.defineTable({
      name: 'selftest.habits',
      title: 'Самотест привычек',
      folder: TEST_FOLDER,
      columns: LIST_COLUMNS,
      version: 1,
      idPrefix: 'th'
    });
    st.defineTable({
      name: 'selftest.marks',
      title: 'Самотест отметок',
      folder: TEST_FOLDER,
      columns: MARKS_COLUMNS,
      version: 1,
      idPrefix: 'tm'
    });
    listT = await st.open('selftest.habits', CANONICAL_LIST_YEAR);
    for (let i = 0; i < listT.all().length; i++) listT.remove(listT.all()[0].id);
    marksT = await st.open('selftest.marks', 2999);
    for (let i = 0; i < marksT.all().length; i++) marksT.remove(marksT.all()[0].id);

    await check('Обе таблицы объявлены', async function () {
      const a = !!st.getDef('habits.list');
      const b = !!st.getDef('habits.marks');
      return { ok: a && b, detail: a && b ? 'habits.list и habits.marks' : 'нет одной из таблиц' };
    });

    await check('Валидация: пустой атрибут отклоняется', async function () {
      const e1 = validateHabit({ attr: '', title: 'Тест', kind: 'binary' });
      const e2 = validateHabit({ attr: 'mood', title: 'Тест', kind: 'binary' });
      return { ok: e1.length > 0 && e2.length > 0, detail: 'оба отклонены' };
    });

    await check('Валидация: название до 60 символов', async function () {
      const e1 = validateHabit({ attr: 'health', title: '', kind: 'binary' });
      const long = new Array(65).join('А');
      const e2 = validateHabit({ attr: 'health', title: long, kind: 'binary' });
      const e3 = validateHabit({ attr: 'health', title: 'Норма', kind: 'binary' });
      return { ok: e1.length > 0 && e2.length > 0 && e3.length === 0, detail: 'пусто и длинное отклонены, «Норма» принято' };
    });

    await check('Валидация: тип привычки', async function () {
      const e1 = validateHabit({ attr: 'health', title: 'Тест', kind: 'other' });
      const e2 = validateHabit({ attr: 'health', title: 'Тест', kind: 'binary' });
      const e3 = validateHabit({ attr: 'health', title: 'Тест', kind: 'count', norm: 5 });
      return { ok: e1.length > 0 && e2.length === 0 && e3.length === 0, detail: 'other отклонён, binary и count приняты' };
    });

    await check('Валидация: норма количественной', async function () {
      const e1 = validateHabit({ attr: 'health', title: 'Тест', kind: 'count', norm: 0 });
      const e2 = validateHabit({ attr: 'health', title: 'Тест', kind: 'count', norm: 3.5 });
      const e3 = validateHabit({ attr: 'health', title: 'Тест', kind: 'count', norm: 200000 });
      const e4 = validateHabit({ attr: 'health', title: 'Тест', kind: 'count', norm: 5 });
      return { ok: e1.length > 0 && e2.length > 0 && e3.length > 0 && e4.length === 0, detail: '0, 3,5 и 200000 отклонены, 5 принято' };
    });

    await check('Лимит одного атрибута: 7-я добавляется, 8-я нет', async function () {
      const a = checkLimits(6, 6);
      const b = checkLimits(7, 7);
      return { ok: a.ok && !b.ok, detail: 'при 6 в атрибуте — можно, при 7 — нельзя' };
    });

    await check('Общий лимит: 42-я добавляется, 43-я нет', async function () {
      const a = checkLimits(41, 0);
      const b = checkLimits(42, 0);
      return { ok: a.ok && !b.ok, detail: '41 → можно, 42 → нельзя' };
    });

    let testH1 = null;
    let testH2 = null;
    await check('Добавление бинарной привычки', async function () {
      testH1 = await _addHabit(listT, { attr: 'health', title: 'Зарядка', kind: 'binary', norm: 1, unit: '', note: 'утром' });
      const back = listT.get(testH1.id);
      return { ok: !!back && back.title === 'Зарядка' && back.kind === 'binary' && back.norm === 1 && back.archived === 0, detail: 'создана, поля сохранены' };
    });

    await check('Добавление количественной привычки', async function () {
      testH2 = await _addHabit(listT, { attr: 'health', title: 'Вода', kind: 'count', norm: 8, unit: 'стаканов', note: '' });
      const back = listT.get(testH2.id);
      return { ok: !!back && back.norm === 8 && back.unit === 'стаканов' && back.kind === 'count', detail: 'норма 8 стаканов' };
    });

    await check('Отметка бинарной привычки', async function () {
      const m = await _markHabit(listT, marksT, testH1.id, '2026-01-15', 1);
      const back = marksT.get(m.id);
      return { ok: !!back && back.value === 1 && back.date === '2026-01-15' && back.habit === testH1.id, detail: 'значение 1 сохранено' };
    });

    await check('Отметка количественной привычки', async function () {
      const m = await _markHabit(listT, marksT, testH2.id, '2026-01-15', 6);
      const back = marksT.get(m.id);
      return { ok: !!back && back.value === 6, detail: 'значение 6 сохранено' };
    });

    await check('Обновление отметки: одна запись на дату', async function () {
      const before = marksT.all().filter(function (m) { return m.habit === testH1.id && m.date === '2026-01-15'; }).length;
      await _markHabit(listT, marksT, testH1.id, '2026-01-15', 1);
      const after = marksT.all().filter(function (m) { return m.habit === testH1.id && m.date === '2026-01-15'; }).length;
      return { ok: before === 1 && after === 1, detail: 'записей на дату: ' + after };
    });

    await check('XP за день: 3 из 4 привычек = 45 из 60', async function () {
      await _clearMark(marksT, testH1.id, '2026-01-15');
      await _clearMark(marksT, testH2.id, '2026-01-15');
      const ids = [];
      for (let i = 0; i < 4; i++) {
        // «Интеллект» пуст в тестовой таблице: в «Здоровье» уже есть две привычки теста выше.
        const r = await _addHabit(listT, { attr: 'intellect', title: 'Проба ' + i, kind: 'binary', norm: 1 });
        ids.push(r.id);
      }
      await _markHabit(listT, marksT, ids[0], '2026-02-01', 1);
      await _markHabit(listT, marksT, ids[1], '2026-02-01', 1);
      await _markHabit(listT, marksT, ids[2], '2026-02-01', 1);
      const xp = _xpForDate(listT, marksT, '2026-02-01');
      const h = xp.byAttr.intellect;
      for (let i = 0; i < ids.length; i++) {
        const marks = marksT.all().filter(function (m) { return m.habit === ids[i]; });
        for (let j = 0; j < marks.length; j++) marksT.remove(marks[j].id);
        _deleteHabit(listT, ids[i]);
      }
      return { ok: Math.round(h.xp) === 45 && Math.abs(h.avgP - 0.75) < 1e-9, detail: 'XP ' + Math.round(h.xp) + ', среднее ' + h.avgP.toFixed(2) };
    });

    await check('Ограничение: значение больше нормы даёт полный XP', async function () {
      const h = await _addHabit(listT, { attr: 'spirit', title: 'Проба', kind: 'count', norm: 10, unit: 'раз' });
      await _markHabit(listT, marksT, h.id, '2026-02-02', 20);
      const xp = _xpForDate(listT, marksT, '2026-02-02');
      const got = xp.byAttr.spirit;
      const marks = marksT.all().filter(function (m) { return m.habit === h.id; });
      for (let j = 0; j < marks.length; j++) marksT.remove(marks[j].id);
      _deleteHabit(listT, h.id);
      return { ok: Math.round(got.xp) === 60 && got.avgP === 1, detail: '20/10 = 1, XP ' + Math.round(got.xp) };
    });

    await check('xpForDate возвращает все 6 атрибутов', async function () {
      const xp = _xpForDate(listT, marksT, '2026-03-01');
      let count = 0;
      for (let i = 0; i < ATTR_IDS.length; i++) if (xp.byAttr[ATTR_IDS[i]] !== undefined) count++;
      return { ok: count === 6, detail: 'атрибутов в ответе: ' + count };
    });

    await check('Архивная привычка не участвует в XP', async function () {
      const h = await _addHabit(listT, { attr: 'career', title: 'Проба арх', kind: 'binary', norm: 1 });
      await _markHabit(listT, marksT, h.id, '2026-03-05', 1);
      const beforeXp = _xpForDate(listT, marksT, '2026-03-05').byAttr.career.xp;
      _toggleArchive(listT, h.id);
      const afterXp = _xpForDate(listT, marksT, '2026-03-05').byAttr.career.xp;
      const marks = marksT.all().filter(function (m) { return m.habit === h.id; });
      for (let j = 0; j < marks.length; j++) marksT.remove(marks[j].id);
      _deleteHabit(listT, h.id);
      return { ok: Math.round(beforeXp) === 60 && afterXp === 0, detail: 'до архива ' + Math.round(beforeXp) + ', после ' + afterXp };
    });

    await check('hasHabits: false при отсутствии', async function () {
      return { ok: _hasHabits(listT) === false, detail: 'при неполном наборе — false' };
    });

    await check('hasHabits: true когда во всех 6 атрибутах есть', async function () {
      const ids = [];
      for (let i = 0; i < ATTR_IDS.length; i++) {
        const r = await _addHabit(listT, { attr: ATTR_IDS[i], title: 'Проба ' + ATTR_IDS[i], kind: 'binary', norm: 1 });
        ids.push(r.id);
      }
      const ok = _hasHabits(listT);
      for (let i = 0; i < ids.length; i++) _deleteHabit(listT, ids[i]);
      return { ok: ok === true, detail: 'по одной привычке во всех 6 атрибутах' };
    });

    await check('Удаление отметки', async function () {
      await _markHabit(listT, marksT, testH1.id, '2026-04-01', 1);
      const before = marksT.all().filter(function (m) { return m.habit === testH1.id && m.date === '2026-04-01'; }).length;
      _clearMark(marksT, testH1.id, '2026-04-01');
      const after = marksT.all().filter(function (m) { return m.habit === testH1.id && m.date === '2026-04-01'; }).length;
      return { ok: before === 1 && after === 0, detail: 'было 1, стало 0' };
    });

    await check('Удаление привычки', async function () {
      const h = await _addHabit(listT, { attr: 'social', title: 'Проба удаления', kind: 'binary', norm: 1 });
      const id = h.id;
      _deleteHabit(listT, id);
      return { ok: listT.get(id) === null, detail: 'запись удалена' };
    });
  } finally {
    try {
      if (listT) {
        const recs = listT.all();
        for (let i = 0; i < recs.length; i++) listT.remove(recs[i].id);
      }
      if (marksT) {
        const recs = marksT.all();
        for (let i = 0; i < recs.length; i++) marksT.remove(recs[i].id);
      }
      if (st) {
        await st.close('selftest.habits', CANONICAL_LIST_YEAR);
        await st.close('selftest.marks', 2999);
        st.dropTable('selftest.habits');
        st.dropTable('selftest.marks');
        await st.flushAll();
      }
      const adapter = pluginRef && pluginRef.app && pluginRef.app.vault ? pluginRef.app.vault.adapter : null;
      if (adapter) {
        try { if (await adapter.exists(TEST_FOLDER)) await adapter.rmdir(TEST_FOLDER, true); }
        catch (e) { /* уже удалена */ }
      }
    } catch (e) { /* очистка не критична */ }
  }

  return out;
}

function formatReport(res) {
  const lines = [];
  lines.push('Kairos OS — самотест привычек');
  lines.push('Дата: ' + new Date().toLocaleString('ru-RU'));
  lines.push('Плагин: ' + (pluginRef && pluginRef.manifest ? pluginRef.manifest.version : '—'));
  lines.push('Лимиты: 7 на атрибут, 42 всего; XP за день: 60 на атрибут');
  lines.push('');
  let passed = 0;
  for (let i = 0; i < res.length; i++) {
    const r = res[i];
    lines.push((r.ok ? '[OK]     ' : '[ОШИБКА] ') + (i + 1) + '. ' + r.name + (r.detail ? ' — ' + r.detail : ''));
    if (r.ok) passed++;
  }
  lines.push('');
  lines.push('Пройдено проверок: ' + passed + ' из ' + res.length);
  return lines.join('\n');
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
  }
  return Promise.resolve(fallbackCopy(text));
}

async function openReport(plugin) {
  const res = await selfTest();
  const text = formatReport(res);
  const M = resolveM(plugin || pluginRef);
  const ui = M.ui;
  if (ui && typeof ui.openModal === 'function' && typeof ui.h === 'function') {
    ui.openModal({
      title: 'Самотест привычек',
      width: 760,
      content: function (body) { body.appendChild(ui.h('pre', { class: 'kai-report', text: text })); },
      buttons: [
        { label: 'Копировать отчёт', icon: 'copy', kind: 'primary', onClick: function () { copyText(text).then(function () { showNotice('Отчёт скопирован'); }); } },
        { label: 'Закрыть' }
      ]
    });
    return text;
  }
  showNotice(text, 20000);
  return text;
}

async function init(plugin) {
  pluginRef = plugin;
  const M = resolveM(plugin);
  if (M.storage) defineTables(M.storage);
  ensureSection();
  plugin.addCommand({ id: 'habits-test', name: 'Самотест привычек', callback: function () { openReport(plugin); } });
  return true;
}

function dispose() {
  listTable = null;
  marksByYear.clear();
  pluginRef = null;
}

module.exports = {
  init: init,
  dispose: dispose,
  addHabit: addHabit,
  updateHabit: updateHabit,
  toggleArchiveHabit: toggleArchiveHabit,
  deleteHabit: deleteHabit,
  markHabit: markHabit,
  clearMark: clearMark,
  getMark: getMark,
  xpForDate: xpForDate,
  listHabits: listHabits,
  hasHabits: hasHabits,
  hasHabitsFor: hasHabitsFor,
  validateHabit: validateHabit,
  checkLimits: checkLimits,
  renderHabits: renderHabits,
  selfTest: selfTest,
  openReport: openReport,
  LIMITS: { perAttr: MAX_PER_ATTR, total: MAX_TOTAL, xpPerAttr: XP_PER_ATTR_MAX },
  ATTR_IDS: ATTR_IDS
};


/* ===== KAI-PATCH-H4-FIX НАЧАЛО ===== */
/* 2. Экспорт LIMITS и checkLimits. */
if (module.exports) {
  module.exports.LIMITS = { perAttr: MAX_PER_ATTR, total: MAX_TOTAL, xpPerAttr: XP_PER_ATTR_MAX };
  module.exports.checkLimits = checkLimits;
}

/* ===== KAI-PATCH-H4-FIX КОНЕЦ ===== */
