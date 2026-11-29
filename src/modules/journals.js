'use strict';
/* KAI-PATCH-100J — модуль «Журналы» для Kairos OS */

let plugin = null;
let storage = null;
let ui = null;
let views = null;
let people = null;
let bound = null;

const TABLE_ENTRIES = 'journals.entries';
const FOLDER_ENTRIES = '30 Журналы/Записи';
const KINDS = ['day', 'week', 'year', 'stage'];
const KIND_INFO = {
  day:   { name: 'День',   icon: 'sun',     count: 5  },
  week:  { name: 'Неделя', icon: 'book',    count: 10 },
  year:  { name: 'Год',    icon: 'sparkle', count: 15 },
  stage: { name: 'Этап',   icon: 'map',     count: 20 }
};

const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

const QUESTIONS = {
  day: [
    'Что было главным событием дня?',
    'Что я сделал лучше, чем вчера?',
    'Где я схитрил с собой?',
    'Кто или что поддержало меня сегодня?',
    'Что я оставляю в этом дне, а что забираю в завтра?'
  ],
  week: [
    'Три события, которые определили неделю',
    'Что продвинуло меня вперёд сильнее всего',
    'Что тянуло назад и почему',
    'Что важное я сделал впервые',
    'Какая встреча или разговор оставили след',
    'Что я откладывал и почему',
    'Что я делал на автопилоте, а стоило осознанно',
    'Чему я научился на этой неделе',
    'Что я беру в следующую неделю',
    'Одно слово для этой недели'
  ],
  year: [
    'Что стало главным событием года',
    'Что получилось лучше, чем я ждал',
    'Что оказалось пустой тратой сил',
    'Какой навык вырос заметнее всего',
    'Где я притормозил намеренно',
    'Какое решение изменило ход года',
    'Какое решение я бы не повторил',
    'Кто вошёл в мою жизнь и остался',
    'Кто ушёл и что это дало',
    'Что я узнал о себе, чего не знал год назад',
    'Какое поражение научило меня больше всего',
    'Какой рубеж я перешёл',
    'Чего я не сделал и не жалею',
    'Каким словом я назову этот год',
    'С каким настроением я вхожу в следующий'
  ],
  stage: [
    'Как называется этот этап',
    'Когда он начался',
    'Когда он закончился или где его граница',
    'Зачем этот этап был нужен',
    'Что он мне дал',
    'Что он у меня забрал',
    'Кто был рядом постоянно',
    'Кто появлялся и уходил',
    'Чему он меня научил',
    'Что было самым страшным',
    'Что оказалось зря',
    'Что из этого пути я хочу взять дальше',
    'Что из этого пути я оставляю здесь',
    'Какой навык окреп',
    'Какой навык сломался',
    'Где я был счастливее всего',
    'Где было тяжелее всего',
    'Что бы я сказал себе в начале пути',
    'Что я говорю себе сейчас',
    'Куда я иду из этой точки'
  ]
};

const BASE_COLUMNS = [
  { name: 'kind', type: 'enum', label: 'Тип', required: true, values: KINDS },
  { name: 'ref', type: 'str', label: 'Период', required: true, maxLen: 40 },
  { name: 'label', type: 'str', label: 'Подпись', maxLen: 80 },
  { name: 'mood', type: 'int', label: 'Состояние', min: 1, max: 10 },
  // id людей через запятую: в рефлексии можно отметить нескольких человек
  { name: 'person', type: 'str', label: 'Повлияли', maxLen: 400 }
];

/* ---------- даты ---------- */
function pad2(n) { return String(n).padStart(2, '0'); }

/* Поле person хранит id людей через запятую (раньше — один id). */
function splitPeople(v) {
  return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
}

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

function startOfWeek(isoStr) {
  const p = parseDateStrLocal(isoStr);
  if (!p) return null;
  const d = new Date(p.y, p.m - 1, p.d);
  const dow = d.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  return toDateStrLocal(new Date(p.y, p.m - 1, p.d + diff));
}

function weekEnd(startMondayStr) {
  return addDaysLocal(startMondayStr, 6);
}

function weekdayName(isoStr) {
  const p = parseDateStrLocal(isoStr);
  if (!p) return '';
  return WEEKDAYS[new Date(p.y, p.m - 1, p.d).getDay()];
}

function formatShortDate(isoStr) {
  const p = parseDateStrLocal(isoStr);
  if (!p) return String(isoStr || '');
  return p.d + ' ' + MONTHS[p.m - 1];
}

function formatFullDate(isoStr) {
  const p = parseDateStrLocal(isoStr);
  if (!p) return String(isoStr || '');
  return p.d + ' ' + MONTHS[p.m - 1] + ' ' + p.y;
}

function currentYearStr() { return String(new Date().getFullYear()); }

function plural(n, one, few, many) {
  const a = Math.abs(Number(n) || 0);
  const mod10 = a % 10;
  const mod100 = a % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/* ---------- подписи периодов ---------- */
function periodLabel(kind, ref) {
  if (kind === 'day') {
    const p = parseDateStrLocal(ref);
    if (!p) return String(ref || '');
    const wd = weekdayName(ref);
    return formatFullDate(ref) + (wd ? ', ' + wd : '');
  }
  if (kind === 'week') {
    const start = ref;
    const end = weekEnd(ref);
    const ps = parseDateStrLocal(start);
    const pe = parseDateStrLocal(end);
    if (!ps || !pe) return String(ref || '');
    if (ps.m === pe.m) {
      return ps.d + ' – ' + pe.d + ' ' + MONTHS[pe.m - 1] + ' ' + pe.y;
    }
    return ps.d + ' ' + MONTHS[ps.m - 1] + ' – ' + pe.d + ' ' + MONTHS[pe.m - 1] + ' ' + pe.y;
  }
  if (kind === 'year') return ref + ' год';
  if (kind === 'stage') return 'Этап';
  return String(ref || '');
}

function labelFor(kind, ref, answers) {
  if (kind === 'stage') {
    const name = String((answers && answers[0]) || '').trim();
    if (name) return name.length > 80 ? name.slice(0, 77) + '…' : name;
    return 'Этап';
  }
  return periodLabel(kind, ref);
}

function generateStageRef() {
  return 'stg-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/* ---------- схема ---------- */
function buildColumns() {
  const cols = BASE_COLUMNS.slice();
  for (let i = 1; i <= 20; i++) {
    cols.push({ name: 'a' + i, type: 'str', label: 'Ответ ' + i, maxLen: 500 });
  }
  cols.push({ name: 'created', type: 'date', label: 'Создано' });
  cols.push({ name: 'updated', type: 'date', label: 'Обновлено' });
  return cols;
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
    storage.defineTable({
      name: TABLE_ENTRIES,
      title: 'Записи журналов',
      folder: FOLDER_ENTRIES,
      idPrefix: 'je',
      version: 1,
      history: {},
      columns: buildColumns()
    });
  } catch (e) {
    console.warn('[Kairos/journals] registerTables:', e);
  }
  try {
    if (storage && typeof storage.ensureFolder === 'function') storage.ensureFolder(FOLDER_ENTRIES);
  } catch (e) {}
}

function registerUI() {
  if (!views || typeof views.registerSection !== 'function') return;
  try {
    views.registerSection({
      id: 'journals',
      group: 'growth',
      title: 'Журналы',
      subtitle: 'День, неделя, год, этап',
      icon: 'book',
      render: function (bodyEl) { return renderJournals(bodyEl); }
    });
  } catch (e) { console.warn('[Kairos/journals] registerUI:', e); }
}

function registerCommand() {
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  try {
    plugin.addCommand({
      id: 'journals-selftest',
      name: 'Самотест журналов',
      callback: function () { selfTest().then(function (r) { openReport(r); }); }
    });
  } catch (e) {}
  try {
    plugin.addCommand({
      id: 'journals-day',
      name: 'Рефлексия дня',
      callback: function () { openEntryModal('day', currentDateStr()); }
    });
  } catch (e) {}
  try {
    plugin.addCommand({
      id: 'journals-week',
      name: 'Итоги недели',
      callback: function () { openEntryModal('week', startOfWeek(currentDateStr())); }
    });
  } catch (e) {}
  try {
    plugin.addCommand({
      id: 'journals-year',
      name: 'Итоги года',
      callback: function () { openEntryModal('year', currentYearStr()); }
    });
  } catch (e) {}
  try {
    plugin.addCommand({
      id: 'journals-stage',
      name: 'Новый этап',
      callback: function () { openNewStage(); }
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
    people = get('people');
  } catch (e) { console.warn('[Kairos/journals] init:', e); }
  try { registerTables(); } catch (e) {}
  try { registerUI(); } catch (e) {}
  try { registerCommand(); } catch (e) {}
}

function dispose() { /* нет фоновых таймеров */ }

/* ---------- чтение ---------- */
async function listAllEntries() {
  if (!storage) return [];
  let years = [];
  try { years = await storage.listYears(TABLE_ENTRIES); } catch (e) { return []; }
  const out = [];
  for (let i = 0; i < years.length; i++) {
    let arr = [];
    try { arr = (await storage.open(TABLE_ENTRIES, years[i])).all(); } catch (e) { continue; }
    for (let j = 0; j < arr.length; j++) out.push(arr[j]);
  }
  out.sort(function (a, b) {
    if ((a.updated || '') !== (b.updated || '')) return (a.updated || '') < (b.updated || '') ? 1 : -1;
    return String(b.id).localeCompare(String(a.id));
  });
  return out;
}

async function findEntry(kind, ref) {
  if (!storage || !kind || !ref) return null;
  let years = [];
  try { years = await storage.listYears(TABLE_ENTRIES); } catch (e) { return null; }
  for (let i = 0; i < years.length; i++) {
    let arr = [];
    try { arr = (await storage.open(TABLE_ENTRIES, years[i])).all(); } catch (e) { continue; }
    for (let j = 0; j < arr.length; j++) {
      if (arr[j].kind === kind && arr[j].ref === ref) return arr[j];
    }
  }
  return null;
}

function findInList(list, kind, ref) {
  for (let i = 0; i < list.length; i++) {
    if (list[i].kind === kind && list[i].ref === ref) return list[i];
  }
  return null;
}

function answersOf(entry) {
  const out = [];
  for (let i = 1; i <= 20; i++) out.push(String(entry['a' + i] || ''));
  return out;
}

function filledAnswers(entry) {
  const arr = answersOf(entry);
  const kind = entry.kind;
  const total = (KIND_INFO[kind] && KIND_INFO[kind].count) || arr.length;
  return arr.slice(0, total);
}

function previewText(entry, max) {
  const lim = typeof max === 'number' ? max : 140;
  const arr = filledAnswers(entry);
  for (let i = 0; i < arr.length; i++) {
    const t = String(arr[i] || '').trim();
    if (t) return t.length > lim ? t.slice(0, lim - 1) + '…' : t;
  }
  return '—';
}

/* ---------- валидация ---------- */
function validateEntry(kind, ref, answers, mood, person) {
  const errors = [];
  if (KINDS.indexOf(kind) < 0) errors.push('Неизвестный тип записи.');
  if (!ref || String(ref).length > 40) errors.push('Неверный период.');
  if (kind === 'day' && !isValidDateLocal(ref)) errors.push('Дата дня в неверном формате (ГГГГ-ММ-ДД).');
  if (kind === 'week' && !isValidDateLocal(ref)) errors.push('Начало недели в неверном формате (ГГГГ-ММ-ДД).');
  if (kind === 'year' && !/^\d{4}$/.test(String(ref))) errors.push('Год должен быть четырёхзначным числом.');
  if (mood != null && mood !== '') {
    const m = Number(mood);
    if (!(m >= 1 && m <= 10)) errors.push('Состояние должно быть от 1 до 10.');
  }
  const total = (KIND_INFO[kind] && KIND_INFO[kind].count) || 0;
  if (answers && answers.length > total) errors.push('Слишком много ответов для этого типа.');
  for (let i = 0; i < (answers ? answers.length : 0); i++) {
    if (String(answers[i] || '').length > 500) {
      errors.push('Ответ ' + (i + 1) + ' длиннее 500 символов.');
      break;
    }
  }
  if (person && String(person).length > 400) errors.push('Отмечено слишком много людей.');
  return errors;
}

/* ---------- запись ---------- */
async function saveEntry(kind, ref, answers, mood, person) {
  if (!storage) throw new Error('Хранилище недоступно.');
  const errors = validateEntry(kind, ref, answers, mood, person);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const existing = await findEntry(kind, ref);
  const today = currentDateStr();
  const year = existing ? Number(String(existing.created || today).slice(0, 4)) || new Date().getFullYear() : new Date().getFullYear();
  const t = await storage.open(TABLE_ENTRIES, year);

  const record = {
    kind: kind,
    ref: String(ref),
    label: labelFor(kind, ref, answers),
    mood: (mood != null && mood !== '') ? Number(mood) : null,
    person: person ? String(person) : ''
  };
  for (let i = 0; i < 20; i++) record['a' + (i + 1)] = (answers && answers[i]) ? String(answers[i]) : '';

  if (existing) {
    record.created = existing.created || today;
    record.updated = today;
    t.update(existing.id, record);
    return existing.id;
  }
  record.created = today;
  record.updated = today;
  const added = t.add(record);
  return added.id;
}

async function deleteEntry(id, createdStr) {
  if (!storage || !id) return false;
  const year = Number(String(createdStr || currentDateStr()).slice(0, 4)) || new Date().getFullYear();
  try {
    const t = await storage.open(TABLE_ENTRIES, year);
    t.remove(id);
    return true;
  } catch (e) { return false; }
}

/* ---------- метрики ---------- */
function computeStreak(entries, todayStr) {
  const set = new Set();
  for (let i = 0; i < entries.length; i++) if (entries[i].kind === 'day') set.add(entries[i].ref);
  let n = 0;
  let cur = todayStr;
  while (cur && set.has(cur)) {
    n++;
    cur = addDaysLocal(cur, -1);
  }
  return n;
}

function countDayEntriesBetween(entries, from, to) {
  let n = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.kind !== 'day') continue;
    if (e.ref >= from && e.ref <= to) n++;
  }
  return n;
}

function heatmap30(entries, todayStr) {
  const set = new Set();
  for (let i = 0; i < entries.length; i++) if (entries[i].kind === 'day') set.add(entries[i].ref);
  const cells = [];
  const start = addDaysLocal(todayStr, -29);
  for (let i = 0; i < 30; i++) {
    const d = addDaysLocal(start, i);
    cells.push({ date: d, done: set.has(d), today: d === todayStr });
  }
  return cells;
}

/* ---------- SVG-хитмап ---------- */
function escapeXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function heat30Svg(cells, opts) {
  const o = opts || {};
  const cell = o.cell || 16;
  const gap = o.gap || 4;
  const padL = 2, padT = 2, padR = 2, padB = 2;
  const cols = cells.length;
  const w = padL + cols * cell + (cols - 1) * gap + padR;
  const h = padT + cell + padB;
  const parts = [];
  parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" class="kai-svg-heat30">');
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const x = padL + i * (cell + gap);
    const y = padT;
    const fill = c.done ? 'var(--kai-accent)' : 'var(--kai-bg-3)';
    const stroke = c.today ? 'var(--kai-text-1)' : 'none';
    const sw = c.today ? '1.2' : '0';
    const title = escapeXml(formatFullDate(c.date) + ' · ' + (c.done ? 'есть запись' : 'нет записи'));
    parts.push('<rect x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '" rx="3" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"><title>' + title + '</title></rect>');
  }
  parts.push('</svg>');
  return parts.join('');
}

/* ---------- модалки ---------- */
function openEntryModal(kind, ref) {
  findEntry(kind, ref).then(function (existing) { showEntryForm(kind, ref, existing); })
    .catch(function (e) { try { alert('Ошибка: ' + String((e && e.message) || e)); } catch (er) {} });
}

function openNewStage() {
  const ref = generateStageRef();
  showEntryForm('stage', ref, null);
}

function openStageEntryByRef(ref) {
  findEntry('stage', ref).then(function (existing) {
    if (!existing) return;
    showEntryForm('stage', ref, existing);
  }).catch(function (e) { try { alert('Ошибка: ' + String((e && e.message) || e)); } catch (er) {} });
}

function showEntryForm(kind, ref, existing) {
  if (!ui || typeof ui.openModal !== 'function') return;
  const info = KIND_INFO[kind];
  const qs = QUESTIONS[kind] || [];
  const isEdit = !!existing;
  const answersInputs = [];
  let moodSelect = null;
  let whoBox = null;
  let saveFn = null;
  const cap = kind === 'day' ? 'Рефлексия дня · ' + periodLabel(kind, ref) : periodLabel(kind, ref);

  ui.openModal({
    title: cap,
    width: 720,
    content: function (body, close) {
      const scroller = ui.h('div', { style: { maxHeight: '65vh', overflowY: 'auto', paddingRight: '6px' } });

      qs.forEach(function (q, i) {
        const block = ui.h('div', { style: { marginBottom: '14px' } });
        block.appendChild(ui.h('div', { style: { fontSize: '13px', fontWeight: '600', color: 'var(--kai-text-1)', marginBottom: '6px' }, text: (i + 1) + '. ' + q }));
        const ta = ui.h('textarea', { class: 'kai-textarea', rows: '3' });
        ta.value = existing ? String(existing['a' + (i + 1)] || '') : '';
        answersInputs[i] = ta;
        block.appendChild(ta);
        scroller.appendChild(block);
      });

      if (kind === 'day') {
        const row = ui.h('div', { class: 'kai-form-grid' });

        const moodWrap = ui.h('div', { class: 'kai-field' });
        moodWrap.appendChild(ui.h('label', { class: 'kai-field-label', text: 'Состояние (1–10)' }));
        moodSelect = ui.h('select', { class: 'kai-input' });
        const moodVals = ['', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
        moodVals.forEach(function (v) {
          const o = ui.h('option', { value: v, text: v ? v : '—' });
          if (existing && String(existing.mood == null ? '' : existing.mood) === v) o.selected = true;
          moodSelect.appendChild(o);
        });
        moodWrap.appendChild(moodSelect);
        row.appendChild(moodWrap);

        const whoWrap = ui.h('div', { class: 'kai-field' });
        whoWrap.appendChild(ui.h('label', { class: 'kai-field-label', text: 'Кто повлиял (из «Люди»)' }));
        whoBox = ui.h('div', { class: 'kai-who-list', style: { display: 'flex', flexWrap: 'wrap', gap: '6px 14px', maxHeight: '140px', overflowY: 'auto' } });
        whoBox.appendChild(ui.h('span', { class: 'kai-muted', text: 'Загрузка…' }));
        whoWrap.appendChild(whoBox);
        row.appendChild(whoWrap);

        scroller.appendChild(row);

        if (people && typeof people.listActiveContacts === 'function') {
          const picked = splitPeople(existing && existing.person);
          people.listActiveContacts().then(function (list) {
            ui.clear(whoBox);
            if (!list || !list.length) {
              whoBox.appendChild(ui.h('span', { class: 'kai-muted', text: 'В разделе «Люди» пока никого нет.' }));
              return;
            }
            list.forEach(function (c) {
              const cb = ui.h('input', { type: 'checkbox' });
              cb.value = c.id;
              cb.checked = picked.indexOf(c.id) >= 0;
              const lab = ui.h('label', { class: 'kai-row', style: { gap: '6px', cursor: 'pointer' } });
              lab.appendChild(cb);
              lab.appendChild(ui.h('span', { text: String(c.name || '') }));
              whoBox.appendChild(lab);
            });
          }).catch(function () { ui.clear(whoBox); });
        }
      }

      body.appendChild(scroller);

      if (isEdit) {
        const delRow = ui.h('div', { class: 'kai-row', style: { marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--kai-line-1)' } });
        delRow.appendChild(ui.button('Удалить запись', { kind: 'danger', small: true, onClick: function () {
          if (!confirm('Удалить эту запись?')) return;
          deleteEntry(existing.id, existing.created).then(function () {
            close();
            refreshViews();
          }).catch(function (e) { try { alert(e.message); } catch (er) {} });
        } }));
        body.appendChild(delRow);
      }

      saveFn = async function () {
        const answers = qs.map(function (_, i) { return answersInputs[i] ? answersInputs[i].value.trim() : ''; });
        while (answers.length < 20) answers.push('');
        const moodVal = moodSelect ? moodSelect.value : '';
        const whoVal = whoBox ? Array.from(whoBox.querySelectorAll('input[type=checkbox]:checked')).map(function (x) { return x.value; }).join(',') : '';
        const validAnswers = answers.slice(0, qs.length);
        try {
          await saveEntry(kind, ref, validAnswers, moodVal, whoVal);
          close();
          refreshViews();
          return true;
        } catch (e) {
          const msg = (e && e.errors && e.errors.length) ? e.errors.join('\n') : String((e && e.message) || e);
          try { alert(msg); } catch (er) {}
          return false;
        }
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: isEdit ? 'Сохранить' : 'Записать', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openEntryView(entry) {
  if (!ui || typeof ui.openModal !== 'function' || !entry) return;
  const info = KIND_INFO[entry.kind] || { name: 'Запись' };
  const qs = QUESTIONS[entry.kind] || [];
  const arr = filledAnswers(entry);
  ui.openModal({
    title: (entry.label || info.name),
    width: 660,
    content: function (body) {
      body.appendChild(ui.h('div', { class: 'kai-row', style: { marginBottom: '8px' } },
        ui.chip(info.name, { tone: 'info' }),
        (entry.kind === 'day' && entry.mood) ? ui.chip('Состояние ' + entry.mood + '/10', { tone: 'warn' }) : null,
        entry.updated ? ui.chip('Обновлено ' + formatFullDate(entry.updated), { tone: 'ok' }) : null
      ));
      const list = ui.h('div', {});
      qs.forEach(function (q, i) {
        const v = String(arr[i] || '').trim();
        if (!v) return;
        const block = ui.h('div', { style: { marginBottom: '14px' } });
        block.appendChild(ui.h('div', { style: { fontSize: '12px', color: 'var(--kai-text-3)', marginBottom: '4px' }, text: (i + 1) + '. ' + q }));
        block.appendChild(ui.h('div', { style: { fontSize: '14px', color: 'var(--kai-text-1)', whiteSpace: 'pre-wrap' }, text: v }));
        list.appendChild(block);
      });
      if (!list.childNodes.length) list.appendChild(ui.h('div', { class: 'kai-muted', text: 'Запись пуста.' }));
      body.appendChild(list);
    },
    buttons: [
      { label: 'Изменить', kind: 'primary', onClick: function (close) { close(); openEntryModal(entry.kind, entry.ref); } },
      { label: 'Закрыть', kind: 'ghost' }
    ]
  });
}

function openAllStages() {
  return listAllEntries().then(function (all) {
    const stages = all.filter(function (e) { return e.kind === 'stage'; });
    stages.sort(function (a, b) {
      const ad = (a.updated || '');
      const bd = (b.updated || '');
      return ad < bd ? 1 : ad > bd ? -1 : 0;
    });
    ui.openModal({
      title: 'Этапы пути',
      width: 720,
      content: function (body) {
        if (!stages.length) {
          body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Этапов пока нет. Первый этап — это отрезок жизни с началом, концом и смыслом.' }));
          return;
        }
        stages.forEach(function (s) {
          const row = ui.h('div', { class: 'kai-birth-row' });
          row.appendChild(ui.h('div', { style: { flex: '1 1 auto', minWidth: '0' } },
            ui.h('div', { class: 'kai-birth-name', text: String(s.label || 'Этап') }),
            ui.h('div', { class: 'kai-birth-meta', text: 'Обновлено ' + (s.updated ? formatFullDate(s.updated) : '—') })
          ));
          row.addEventListener('click', function () { openEntryView(s); });
          body.appendChild(row);
        });
      },
      buttons: [
        { label: 'Новый этап', kind: 'primary', onClick: function (close) { close(); openNewStage(); } },
        { label: 'Закрыть', kind: 'ghost' }
      ]
    });
  }).catch(function (e) { try { alert('Ошибка: ' + String((e && e.message) || e)); } catch (er) {} });
}

/* ---------- раздел ---------- */
function portal(kind, title, subtitle, status, tone, onClick) {
  const info = KIND_INFO[kind];
  const icon = (ui.ICONS && ui.ICONS[info.icon]) ? info.icon : 'book';
  const el = ui.h('div', { class: 'kai-portal', role: 'button', tabIndex: 0 });
  const icoWrap = ui.h('div', { class: 'kai-portal-ico', style: tone === 'warn' ? { color: 'var(--kai-warn)' } : (tone === 'ok' ? { color: 'var(--kai-ok)' } : {}) });
  icoWrap.appendChild(ui.icon(icon, 22));
  el.appendChild(icoWrap);
  el.appendChild(ui.h('div', { class: 'kai-portal-title', text: title }));
  el.appendChild(ui.h('div', { class: 'kai-portal-sub', text: subtitle }));
  el.appendChild(ui.h('div', { class: 'kai-portal-status', style: tone === 'warn' ? { color: 'var(--kai-warn)' } : (tone === 'ok' ? { color: 'var(--kai-ok)' } : {}), text: status }));
  el.addEventListener('click', function () { onClick(); });
  el.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); }
  });
  return el;
}

async function renderJournals(bodyEl) {
  if (!bodyEl) return;
  if (!ui) {
    try { bodyEl.appendChild(document.createTextNode('UI недоступен')); } catch (e) {}
    return;
  }
  try { await renderJournalsInner(bodyEl); }
  catch (e) {
    console.warn('[Kairos/journals] renderJournals:', e);
    bodyEl.appendChild(ui.card({ title: 'Ошибка раздела' }, ui.h('div', { class: 'kai-muted', text: String((e && e.message) || e) })));
  }
}

async function renderJournalsInner(bodyEl) {
  const all = await listAllEntries();
  const today = currentDateStr();
  const weekStart = startOfWeek(today);
  const thisYear = currentYearStr();

  const dayEntry = findInList(all, 'day', today);
  const weekEntry = findInList(all, 'week', weekStart);
  const yearEntry = findInList(all, 'year', thisYear);
  const stages = all.filter(function (e) { return e.kind === 'stage'; });

  const streak = computeStreak(all, today);
  const last30 = countDayEntriesBetween(all, addDaysLocal(today, -29), today);
  const totalEntries = all.length;

  const hero = ui.h('div', { class: 'kai-hero' },
    ui.h('div', { class: 'kai-hero-text' },
      ui.h('div', { class: 'kai-hero-title', text: 'Журналы' }),
      ui.h('div', { class: 'kai-hero-sub', text: 'Рефлексия и итоги: день, неделя, год, этап' }),
      ui.h('div', { class: 'kai-row kai-mt' },
        ui.chip('Всего записей: ' + totalEntries, { tone: 'info', icon: 'book' }),
        ui.chip('Серия: ' + streak + ' ' + plural(streak, 'день', 'дня', 'дней'), { tone: streak > 0 ? 'ok' : 'warn', icon: 'sparkle' }),
        ui.chip('За 30 дней: ' + last30, { tone: 'ok', icon: 'check' })
      )
    )
  );
  bodyEl.appendChild(hero);

  const portals = ui.h('div', { class: 'kai-portals kai-mt' });
  portals.appendChild(portal('day', 'День', '5 вопросов', dayEntry ? 'Написано сегодня' : 'Ещё не написан', dayEntry ? 'ok' : 'warn', function () { openEntryModal('day', today); }));
  portals.appendChild(portal('week', 'Неделя', '10 вопросов', weekEntry ? 'Написано' : periodLabel('week', weekStart), weekEntry ? 'ok' : 'warn', function () { openEntryModal('week', weekStart); }));
  portals.appendChild(portal('year', 'Год', '15 вопросов', yearEntry ? 'Итоги подведены' : thisYear + ' год', yearEntry ? 'ok' : 'warn', function () { openEntryModal('year', thisYear); }));
  portals.appendChild(portal('stage', 'Этап', '20 вопросов', stages.length ? (stages.length + ' ' + plural(stages.length, 'этап', 'этапа', 'этапов')) : 'Ещё нет этапов', stages.length ? 'ok' : 'warn', function () { openAllStages(); }));
  bodyEl.appendChild(portals);

  const heatCard = ui.card({
    title: 'Рефлексия за 30 дней',
    subtitle: last30 ? (last30 + ' ' + plural(last30, 'день', 'дня', 'дней') + ' с записью') : 'ни одной записи за месяц',
    icon: 'sun',
    class: 'kai-mt'
  });
  const cells = heatmap30(all, today);
  const svgHolder = ui.h('div', { class: 'kai-visual-heat30' });
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(heat30Svg(cells, {}), 'image/svg+xml');
    const node = doc.documentElement;
    if (node && node.nodeType === 1) svgHolder.appendChild(document.importNode(node, true));
  } catch (e) {
    try { setMarkup(svgHolder, heat30Svg(cells, {})); } catch (er) {}
  }
  heatCard.appendChild(svgHolder);
  bodyEl.appendChild(heatCard);

  const listCard = ui.card({
    title: 'Последние записи',
    subtitle: all.length ? (all.length + ' ' + plural(all.length, 'запись', 'записи', 'записей') + ' в журналах') : 'журналы пусты',
    icon: 'book',
    class: 'kai-mt',
    actions: ui.button('Все этапы', { kind: 'ghost', small: true, onClick: function () { openAllStages(); } })
  });
  if (!all.length) {
    listCard.appendChild(ui.empty({
      icon: 'book',
      title: 'Журналы пока пусты',
      text: 'Начните с рефлексии дня или сразу с итогов недели.',
      action: ui.button('Рефлексия дня', { kind: 'primary', onClick: function () { openEntryModal('day', today); } })
    }));
  } else {
    const recent = all.slice(0, 10);
    recent.forEach(function (entry) {
      const row = ui.h('div', { class: 'kai-entry-row' });
      const info = KIND_INFO[entry.kind] || { name: 'Запись', icon: 'book' };
      const ico = ui.h('div', { class: 'kai-entry-ico' });
      ico.appendChild(ui.icon(info.icon, 16));
      row.appendChild(ico);
      const body = ui.h('div', { style: { flex: '1 1 auto', minWidth: '0' } },
        ui.h('div', { class: 'kai-entry-name', text: String(entry.label || info.name) }),
        ui.h('div', { class: 'kai-entry-preview', text: previewText(entry, 160) })
      );
      row.appendChild(body);
      row.appendChild(ui.h('div', { class: 'kai-entry-meta', text: info.name + ' · ' + (entry.updated ? formatFullDate(entry.updated) : '—') }));
      row.addEventListener('click', function () { openEntryView(entry); });
      listCard.appendChild(row);
    });
  }
  bodyEl.appendChild(listCard);

  bodyEl.appendChild(ui.h('div', {
    class: 'kai-muted kai-mt',
    style: { fontSize: '12px' },
    text: 'Записи журналов хранятся в обычных .md в папке «30 Журналы/Записи». Нажмите на запись, чтобы открыть её.'
  }));
}

/* ---------- отчёт ---------- */
function openReport(r) {
  if (!ui || typeof ui.openModal !== 'function') return;
  const version = (bound && bound.manifest && bound.manifest.version) ? String(bound.manifest.version) : '—';
  const okCount = r.results.filter(function (x) { return x.ok; }).length;
  ui.openModal({
    title: 'Самотест журналов · версия ' + version,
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
          const text = lines.join('\n');
          try { navigator.clipboard.writeText(text); } catch (er) {}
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

  await add('KINDS: 4 типа', function () { return KINDS.length === 4; });
  await add('KINDS: day/week/year/stage', function () { return KINDS.join(',') === 'day,week,year,stage'; });
  await add('KIND_INFO.day.count = 5', function () { return KIND_INFO.day.count === 5; });
  await add('KIND_INFO.week.count = 10', function () { return KIND_INFO.week.count === 10; });
  await add('KIND_INFO.year.count = 15', function () { return KIND_INFO.year.count === 15; });
  await add('KIND_INFO.stage.count = 20', function () { return KIND_INFO.stage.count === 20; });
  await add('QUESTIONS.day: 5 вопросов', function () { return QUESTIONS.day.length === 5; });
  await add('QUESTIONS.week: 10 вопросов', function () { return QUESTIONS.week.length === 10; });
  await add('QUESTIONS.year: 15 вопросов', function () { return QUESTIONS.year.length === 15; });
  await add('QUESTIONS.stage: 20 вопросов', function () { return QUESTIONS.stage.length === 20; });
  await add('QUESTIONS.day совпадает с KIND_INFO', function () { return QUESTIONS.day.length === KIND_INFO.day.count; });
  await add('QUESTIONS.stage совпадает с KIND_INFO', function () { return QUESTIONS.stage.length === KIND_INFO.stage.count; });

  await add('parseDateStrLocal валидна 2026-11-24', function () { return !!parseDateStrLocal('2026-11-24'); });
  await add('parseDateStrLocal невалидна 2026-13-01', function () { return parseDateStrLocal('2026-13-01') === null; });
  await add('parseDateStrLocal невалидна 2026-02-30', function () { return parseDateStrLocal('2026-02-30') === null; });
  await add('toDateStrLocal ↔ parseDateStrLocal', function () { return toDateStrLocal(new Date(2026, 10, 24)) === '2026-11-24'; });
  await add('addDaysLocal 31.01 + 1 = 01.02', function () { return addDaysLocal('2026-01-31', 1) === '2026-02-01'; });
  await add('daysBetween 01.01–01.02 = 31', function () { return daysBetween('2026-01-01', '2026-02-01') === 31; });
  await add('startOfWeek(2026-11-24) = 2026-11-23', function () { return startOfWeek('2026-11-24') === '2026-11-23'; });
  await add('startOfWeek(2026-11-22) = 2026-11-16', function () { return startOfWeek('2026-11-22') === '2026-11-16'; });
  await add('startOfWeek(2026-11-23) = 2026-11-23', function () { return startOfWeek('2026-11-23') === '2026-11-23'; });
  await add('weekEnd(2026-11-23) = 2026-11-29', function () { return weekEnd('2026-11-23') === '2026-11-29'; });
  await add('weekdayName("2026-11-24") = вторник', function () { return weekdayName('2026-11-24') === 'вторник'; });
  await add('plural 1 день', function () { return plural(1, 'день', 'дня', 'дней') === 'день'; });
  await add('plural 3 дня', function () { return plural(3, 'день', 'дня', 'дней') === 'дня'; });
  await add('plural 11 дней', function () { return plural(11, 'день', 'дня', 'дней') === 'дней'; });
  await add('plural 21 день', function () { return plural(21, 'день', 'дня', 'дней') === 'день'; });

  await add('periodLabel(day) содержит дату и день недели', function () {
    const s = periodLabel('day', '2026-11-24');
    return s.indexOf('24 ноября 2026') >= 0 && s.indexOf('вторник') >= 0;
  });
  await add('periodLabel(week) с диапазоном', function () {
    const s = periodLabel('week', '2026-11-23');
    return s.indexOf('23 – 29 ноября 2026') >= 0;
  });
  await add('periodLabel(year) = "2026 год"', function () { return periodLabel('year', '2026') === '2026 год'; });
  await add('labelFor(stage) берёт первый ответ', function () {
    const a = ['Переезд в Москву', '2020-01-01'];
    return labelFor('stage', 'stg-x', a) === 'Переезд в Москву';
  });
  await add('labelFor(stage) fallback = "Этап"', function () { return labelFor('stage', 'stg-x', ['', '']) === 'Этап'; });
  await add('generateStageRef начинается с stg-', function () { return /^stg-/.test(generateStageRef()); });
  await add('generateStageRef различается дважды', function () { return generateStageRef() !== generateStageRef(); });

  await add('validateEntry(day) полный — пусто', function () {
    return validateEntry('day', '2026-11-24', ['a', 'b', 'c', 'd', 'e'], 7, '').length === 0;
  });
  await add('validateEntry(day) с пустой датой — ошибка', function () {
    return validateEntry('day', '', ['a'], 7, '').length > 0;
  });
  await add('validateEntry(day) плохая дата — ошибка', function () {
    return validateEntry('day', 'нет', [], null, '').length > 0;
  });
  await add('validateEntry(day) mood 15 — ошибка', function () {
    return validateEntry('day', '2026-11-24', [], 15, '').length > 0;
  });
  await add('validateEntry(day) mood 5 — ок', function () {
    return validateEntry('day', '2026-11-24', [], 5, '').length === 0;
  });
  await add('validateEntry(day) mood пусто — ок', function () {
    return validateEntry('day', '2026-11-24', [], null, '').length === 0;
  });
  await add('validateEntry(year) год из 3 цифр — ошибка', function () {
    return validateEntry('year', '123', [], null, '').length > 0;
  });
  await add('validateEntry(year) 2026 — ок', function () {
    return validateEntry('year', '2026', [], null, '').length === 0;
  });
  await add('validateEntry неизвестный kind — ошибка', function () {
    return validateEntry('month', '2026-01', [], null, '').length > 0;
  });
  await add('validateEntry ответ > 500 символов — ошибка', function () {
    const long = Array(502).join('а');
    return validateEntry('day', '2026-11-24', [long, '', '', '', ''], null, '').length > 0;
  });

  await add('computeStreak пусто = 0', function () { return computeStreak([], '2026-11-24') === 0; });
  await add('computeStreak один день = 1', function () {
    return computeStreak([{ kind: 'day', ref: '2026-11-24' }], '2026-11-24') === 1;
  });
  await add('computeStreak три дня подряд = 3', function () {
    return computeStreak([
      { kind: 'day', ref: '2026-11-24' },
      { kind: 'day', ref: '2026-11-23' },
      { kind: 'day', ref: '2026-11-22' }
    ], '2026-11-24') === 3;
  });
  await add('computeStreak с разрывом = 1', function () {
    return computeStreak([
      { kind: 'day', ref: '2026-11-24' },
      { kind: 'day', ref: '2026-11-22' }
    ], '2026-11-24') === 1;
  });
  await add('computeStreak week не идёт в серию', function () {
    return computeStreak([
      { kind: 'week', ref: '2026-11-23' }
    ], '2026-11-24') === 0;
  });
  await add('countDayEntriesBetween считает корректно', function () {
    return countDayEntriesBetween([
      { kind: 'day', ref: '2026-11-01' },
      { kind: 'day', ref: '2026-11-15' },
      { kind: 'day', ref: '2026-10-20' }
    ], '2026-11-01', '2026-11-30') === 2;
  });
  await add('heatmap30 даёт 30 ячеек', function () {
    const cells = heatmap30([], '2026-11-24');
    return cells.length === 30;
  });
  await add('heatmap30 последняя ячейка = сегодня', function () {
    const cells = heatmap30([], '2026-11-24');
    return cells[29].date === '2026-11-24' && cells[29].today === true;
  });
  await add('heatmap30 отмечает день', function () {
    const cells = heatmap30([{ kind: 'day', ref: '2026-11-24' }], '2026-11-24');
    return cells[29].done === true;
  });

  await add('answersOf даёт 20 элементов', function () {
    return answersOf({}).length === 20;
  });
  await add('filledAnswers обрезает по типу', function () {
    return filledAnswers({ kind: 'day', a1: 'x' }).length === 5;
  });
  await add('previewText берёт первый непустой', function () {
    return previewText({ kind: 'day', a1: '', a2: 'Второй' }, 50) === 'Второй';
  });
  await add('previewText при отсутствии ответов = "—"', function () {
    return previewText({ kind: 'day' }, 50) === '—';
  });

  await add('escapeXml заменяет < > &', function () {
    const s = escapeXml('<a> & "b"');
    return s.indexOf('&lt;') >= 0 && s.indexOf('&gt;') >= 0 && s.indexOf('&amp;') >= 0 && s.indexOf('&quot;') >= 0;
  });
  await add('heat30Svg возвращает svg', function () {
    const s = heat30Svg(heatmap30([], '2026-11-24'), {});
    return s.indexOf('<svg') === 0;
  });
  await add('heat30Svg содержит 30 элементов rect', function () {
    const s = heat30Svg(heatmap30([], '2026-11-24'), {});
    let n = 0;
    let pos = 0;
    while (true) {
      const idx = s.indexOf('<rect', pos);
      if (idx < 0) break;
      n++;
      pos = idx + 5;
    }
    return n === 30;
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
  renderJournals: renderJournals,
  openEntryModal: openEntryModal,
  openNewStage: openNewStage,
  openAllStages: openAllStages,
  currentDateStr: currentDateStr,
  startOfWeek: startOfWeek,
  weekEnd: weekEnd,
  periodLabel: periodLabel,
  labelFor: labelFor,
  listAllEntries: listAllEntries,
  findEntry: findEntry,
  saveEntry: saveEntry,
  deleteEntry: deleteEntry,
  computeStreak: computeStreak,
  heatmap30: heatmap30,
  validateEntry: validateEntry,
  QUESTIONS: QUESTIONS,
  KIND_INFO: KIND_INFO,
  KINDS: KINDS,
  TABLE_ENTRIES: TABLE_ENTRIES
};