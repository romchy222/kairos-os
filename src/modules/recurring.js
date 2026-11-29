'use strict';

/* Kairos OS · 0.12.3 · Финансы: регулярные платежи и отчёты за период */

const PATCH_LABEL = 'KAI-PATCH-123F';
const CANONICAL_YEAR = 2000;

const FOLDER_RECURRING = '60 Финансы/Регулярные';

const TABLE_RECURRING = 'finance.recurring';
const TABLE_OPERATIONS = 'finance.operations';
const TABLE_ACCOUNTS = 'finance.accounts';
const TABLE_CATEGORIES = 'finance.categories';

const SCHEDULES = ['weekly', 'monthly', 'quarterly', 'yearly'];
const SCHEDULE_LABELS = {
  weekly: 'Каждую неделю',
  monthly: 'Каждый месяц',
  quarterly: 'Раз в квартал',
  yearly: 'Каждый год'
};

const KINDS = ['expense', 'income'];
const KIND_LABELS = { expense: 'Расход', income: 'Доход' };

const SOON_DAYS = 3;
const WEEK_DAYS = 7;
const TOP_N = 5;
const OTHER_KEY = '__other__';
const OTHER_LABEL = 'Прочее';
const MAX_ROLL = 60;

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

const DONUT_COLORS = ['#8b5cf6', '#3b82f6', '#22d3ee', '#10b981', '#f59e0b', '#f43f5e', '#a78bfa', '#34d399', '#60a5fa', '#fbbf24'];

const RECURRING_COLUMNS = [
  { name: 'title', type: 'str', label: 'Название', required: true, maxLen: 120 },
  { name: 'kind', type: 'enum', label: 'Вид', values: KINDS.slice(), required: true },
  { name: 'category', type: 'str', label: 'Категория', maxLen: 60 },
  { name: 'amount', type: 'int', label: 'Сумма (копейки)', required: true, min: 0 },
  { name: 'account', type: 'str', label: 'Счёт', maxLen: 60 },
  { name: 'schedule', type: 'enum', label: 'Периодичность', values: SCHEDULES.slice(), required: true },
  { name: 'day_of_period', type: 'int', label: 'День периода', min: 1, max: 31 },
  { name: 'next_date', type: 'date', label: 'Следующий платёж', required: true },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 300 },
  { name: 'active', type: 'bool', label: 'Активен' },
  { name: 'created', type: 'str', label: 'Создан', maxLen: 20 },
  { name: 'updated', type: 'str', label: 'Изменён', maxLen: 20 }
];

let started = false;

/* ---------- помощники ---------- */

function pad2(value) {
  const s = String(Math.abs(Math.floor(Number(value) || 0)));
  return s.length < 2 ? '0' + s : s;
}

function parseDateStr(value) {
  const m = String(value == null ? '' : value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) { return null; }
  const d = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  if (isNaN(d.getTime())) { return null; }
  return d;
}

function makeDateStr(y, m, d) {
  return String(y) + '-' + pad2(m) + '-' + pad2(d);
}

function dateToStr(d) {
  if (!d || isNaN(d.getTime())) { return ''; }
  return makeDateStr(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function todayStr() {
  return dateToStr(new Date());
}

function daysInMonth(y, m) {
  return new Date(Number(y), Number(m), 0).getDate();
}

function addDaysStr(date, delta) {
  const d = parseDateStr(date);
  if (!d) { return ''; }
  d.setDate(d.getDate() + (parseInt(delta, 10) || 0));
  return dateToStr(d);
}

function addMonthsStr(date, months) {
  const d = parseDateStr(date);
  if (!d) { return ''; }
  const day = d.getDate();
  let y = d.getFullYear();
  let m = d.getMonth() + 1 + (parseInt(months, 10) || 0);
  y += Math.floor((m - 1) / 12);
  m = ((m - 1) % 12) + 1;
  const dim = daysInMonth(y, m);
  return makeDateStr(y, m, Math.min(day, dim));
}

function advance(dateStr, schedule, dayOfPeriod) {
  const sch = SCHEDULES.indexOf(String(schedule)) >= 0 ? String(schedule) : 'monthly';
  if (sch === 'weekly') { return addDaysStr(dateStr, 7); }
  const months = sch === 'monthly' ? 1 : (sch === 'quarterly' ? 3 : 12);
  const base = addMonthsStr(dateStr, months);
  const dop = parseInt(dayOfPeriod, 10);
  if (!base || !isFinite(dop) || dop < 1) { return base; }
  const d = parseDateStr(base);
  if (!d) { return base; }
  const dim = daysInMonth(d.getFullYear(), d.getMonth() + 1);
  return makeDateStr(d.getFullYear(), d.getMonth() + 1, Math.min(dop, dim));
}

function rollForward(dateStr, schedule, dayOfPeriod, today) {
  const limit = today || todayStr();
  let cur = dateStr || limit;
  let n = 0;
  while (cur <= limit && n < MAX_ROLL) {
    cur = advance(cur, schedule, dayOfPeriod);
    n += 1;
    if (!cur) { return limit; }
  }
  return cur;
}

function daysUntil(dateStr, from) {
  const a = parseDateStr(dateStr);
  const b = parseDateStr(from);
  if (!a || !b) { return NaN; }
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

function statusOf(nextDate, today) {
  const d = daysUntil(nextDate, today);
  if (!isFinite(d)) { return 'later'; }
  if (d < 0) { return 'overdue'; }
  if (d === 0) { return 'today'; }
  if (d <= SOON_DAYS) { return 'soon'; }
  if (d <= WEEK_DAYS) { return 'week'; }
  return 'later';
}

function statusLabel(code) {
  const map = { overdue: 'Просрочен', today: 'Сегодня', soon: 'Скоро', week: 'На неделе', later: 'Позже' };
  return map[String(code)] || 'Позже';
}

function scheduleLabel(value) {
  return SCHEDULE_LABELS[String(value)] || 'Каждый месяц';
}

function kindLabel(value) {
  return KIND_LABELS[String(value)] || 'Расход';
}

function groupDigits(n) {
  const s = String(Math.abs(Math.floor(Number(n) || 0)));
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) { out += ' '; }
    out += s.charAt(i);
  }
  return out;
}

function formatMoneyPlain(kopecks) {
  const v = Math.round(Number(kopecks) || 0);
  const neg = v < 0;
  const a = Math.abs(v);
  return (neg ? '−' : '') + groupDigits(Math.floor(a / 100)) + ',' + pad2(a % 100);
}

function formatShort(kopecks) {
  const v = Math.abs(Math.round(Number(kopecks) || 0)) / 100;
  const sign = Number(kopecks) < 0 ? '−' : '';
  if (v >= 1000000) { return sign + String(Math.round(v / 100000) / 10).replace('.', ',') + ' млн'; }
  if (v >= 10000) { return sign + String(Math.round(v / 100) / 10).replace('.', ',') + ' тыс.'; }
  return sign + String(Math.round(v));
}

function parseMoneyInput(value) {
  if (typeof value === 'number' && isFinite(value)) { return Math.max(0, Math.round(value * 100)); }
  let s = String(value == null ? '' : value);
  if (s.indexOf('-') >= 0) { return 0; }
  s = s.replace(/[\s\u00a0]/g, '').replace(',', '.').replace(/[^0-9.]/g, '');
  if (!s) { return 0; }
  const n = parseFloat(s);
  if (!isFinite(n) || n < 0) { return 0; }
  return Math.round(n * 100);
}

function formatDateRu(date) {
  const s = String(date || '');
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) { return s; }
  return m[3] + '.' + m[2] + '.' + m[1];
}

function escapeXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .split('"').join('&quot;');
}

function nowIso() {
  // Локальное время «ГГГГ-ММ-ДДTчч:мм:сс» (19 символов): столбцы created/updated допускают не больше 20.
  const d = new Date();
  const p2 = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) +
    'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
}

function notice(text) {
  try { new obsidian.Notice(String(text)); } catch (e) { console.log('[recurring]', text); }
}

function guard(promise) {
  if (!promise || typeof promise.catch !== 'function') { return promise; }
  return promise.catch(function (e) {
    console.error('[recurring]', e);
    notice('Ошибка: ' + (e && e.message ? e.message : String(e)));
  });
}

function moduleOf(plugin, name) {
  try { return plugin.pg.modules.get(name); } catch (e) { return null; }
}

function uiOf(plugin) { return moduleOf(plugin, 'ui'); }
function storeOf(plugin) { return moduleOf(plugin, 'storage'); }

function refresh(plugin) {
  try {
    const views = moduleOf(plugin, 'views');
    if (views && typeof views.refreshViews === 'function') { views.refreshViews(); }
  } catch (e) { console.error('[recurring] refresh', e); }
}

function rowsOf(table) {
  if (!table || typeof table.all !== 'function') { return []; }
  try { const r = table.all(); return Array.isArray(r) ? r : []; } catch (e) { return []; }
}

function rowId(row) {
  if (!row) { return ''; }
  return String(row.id || row._id || row.key || '');
}

function countOf(table) {
  if (!table) { return 0; }
  try { return typeof table.count === 'function' ? table.count() : rowsOf(table).length; }
  catch (e) { return rowsOf(table).length; }
}

async function openYear(plugin, table, year) {
  const S = storeOf(plugin);
  if (!S || typeof S.openTable !== 'function') { return null; }
  try { return await S.openTable(table, year); } catch (e) { return null; }
}

function tableAdd(table, obj) {
  if (!table || typeof table.add !== 'function') { return null; }
  try { return table.add(obj); } catch (e) { console.error('[recurring] add', e); return null; }
}

function tableUpdate(table, row, patch) {
  if (!table || typeof table.update !== 'function') { return false; }
  try { table.update(row, patch); return true; }
  catch (e1) {
    try { table.update(rowId(row), patch); return true; }
    catch (e2) { console.error('[recurring] update', e2); return false; }
  }
}

function tableRemove(table, row) {
  if (!table || typeof table.remove !== 'function') { return false; }
  try { table.remove(row); return true; }
  catch (e1) {
    try { table.remove(rowId(row)); return true; }
    catch (e2) { console.error('[recurring] remove', e2); return false; }
  }
}

/* ---------- разбор чужих таблиц ---------- */

function pickColumn(cols, names) {
  if (!Array.isArray(cols)) { return null; }
  for (let i = 0; i < names.length; i++) {
    if (cols.indexOf(names[i]) >= 0) { return names[i]; }
  }
  return null;
}

function detectColumns(table) {
  if (!table) { return null; }
  const cands = [
    table.columns,
    table.cols,
    table.spec && table.spec.columns,
    table.def && table.def.columns,
    table.meta && table.meta.columns,
    table.schema && table.schema.columns
  ];
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i];
    if (Array.isArray(c) && c.length) {
      const names = c.map(function (x) {
        return typeof x === 'string' ? x : String((x && (x.name || x.key || x.id)) || '');
      }).filter(Boolean);
      if (names.length) { return names; }
    }
  }
  const rows = rowsOf(table);
  if (rows.length) {
    const skip = { id: 1, _id: 1, key: 1, year: 1, _year: 1 };
    return Object.keys(rows[0]).filter(function (k) { return !skip[k]; });
  }
  return null;
}

function operationView(r) {
  const row = r || {};
  const kindRaw = String(row.kind != null ? row.kind : (row.type != null ? row.type : 'expense')).toLowerCase();
  const amountRaw = row.amount != null ? row.amount : (row.sum != null ? row.sum : (row.value != null ? row.value : 0));
  return {
    date: String(row.date || row.day || ''),
    kind: kindRaw,
    category: String(row.category != null ? row.category : (row.cat != null ? row.cat : '')),
    amount: Number(amountRaw) || 0,
    account: String(row.account != null ? row.account : (row.acc != null ? row.acc : '')),
    note: String(row.note || row.comment || '')
  };
}

async function createOperation(plugin, data) {
  const year = parseInt(String(data.date || '').slice(0, 4), 10) || new Date().getFullYear();
  const t = await openYear(plugin, TABLE_OPERATIONS, year);
  if (!t) { return false; }
  const before = countOf(t);
  const cols = detectColumns(t);
  const payload = {};
  const logical = [
    { names: ['date', 'day', 'when'], value: data.date },
    { names: ['kind', 'type'], value: data.kind },
    { names: ['amount', 'sum', 'value', 'total'], value: data.amount },
    { names: ['category', 'cat', 'category_id'], value: data.category },
    { names: ['account', 'acc', 'account_id'], value: data.account },
    { names: ['note', 'comment', 'title', 'desc'], value: data.note },
    { names: ['created', 'created_at'], value: nowIso() }
  ];
  if (cols && cols.length) {
    logical.forEach(function (f) {
      const col = pickColumn(cols, f.names);
      if (col) { payload[col] = f.value; }
    });
  } else {
    payload.date = data.date;
    payload.kind = data.kind;
    payload.amount = data.amount;
    payload.category = data.category;
    payload.account = data.account;
    payload.note = data.note;
    payload.created = nowIso();
  }
  if (!Object.keys(payload).length) { return false; }
  tableAdd(t, payload);
  return countOf(t) > before;
}

async function loadDictionaries(plugin) {
  const out = { categories: Object.create(null), accounts: Object.create(null) };
  const years = [CANONICAL_YEAR, new Date().getFullYear()];
  const seen = Object.create(null);
  for (let i = 0; i < years.length; i++) {
    const ct = await openYear(plugin, TABLE_CATEGORIES, years[i]);
    rowsOf(ct).forEach(function (r) {
      const id = rowId(r);
      if (!id || seen[id]) { return; }
      seen[id] = 1;
      out.categories[id] = String(r.name || r.title || id);
    });
    const at = await openYear(plugin, TABLE_ACCOUNTS, years[i]);
    rowsOf(at).forEach(function (r) {
      const id = rowId(r);
      if (!id) { return; }
      if (!out.accounts[id]) { out.accounts[id] = String(r.name || r.title || id); }
    });
  }
  return out;
}

/* ---------- чтение и запись ---------- */

async function listRecurring(plugin) {
  const t = await openYear(plugin, TABLE_RECURRING, CANONICAL_YEAR);
  return rowsOf(t).map(function (r) {
    return {
      row: r,
      id: rowId(r),
      title: String(r.title || ''),
      kind: String(r.kind || 'expense'),
      category: String(r.category || ''),
      amount: Number(r.amount) || 0,
      account: String(r.account || ''),
      schedule: String(r.schedule || 'monthly'),
      day: parseInt(r.day_of_period, 10) || 0,
      next: String(r.next_date || ''),
      note: String(r.note || ''),
      active: !(r.active === false || String(r.active) === 'false' || String(r.active) === '0')
    };
  });
}

function validateRecurring(state) {
  const errs = [];
  const s = state || {};
  if (!String(s.title == null ? '' : s.title).trim()) { errs.push('Укажите название платежа'); }
  if (KINDS.indexOf(String(s.kind)) < 0) { errs.push('Выберите вид: доход или расход'); }
  if (!(Number(s.amount) > 0)) { errs.push('Сумма должна быть больше нуля'); }
  if (SCHEDULES.indexOf(String(s.schedule)) < 0) { errs.push('Выберите периодичность'); }
  if (!parseDateStr(s.next_date)) { errs.push('Дата следующего платежа в формате ГГГГ-ММ-ДД'); }
  const dop = parseInt(s.day_of_period, 10);
  if (isFinite(dop) && (dop < 1 || dop > 31)) { errs.push('День периода от 1 до 31'); }
  return errs;
}

async function saveRecurring(plugin, state) {
  const t = await openYear(plugin, TABLE_RECURRING, CANONICAL_YEAR);
  if (!t) { notice('Хранилище недоступно'); return false; }
  const payload = {
    title: String(state.title || '').trim(),
    kind: String(state.kind || 'expense'),
    category: String(state.category || ''),
    amount: Math.max(0, Math.round(Number(state.amount) || 0)),
    account: String(state.account || ''),
    schedule: String(state.schedule || 'monthly'),
    day_of_period: Math.max(1, Math.min(31, parseInt(state.day_of_period, 10) || 1)),
    next_date: String(state.next_date || ''),
    note: String(state.note || '').trim(),
    active: state.active !== false,
    updated: nowIso()
  };
  if (state.id) {
    const row = rowsOf(t).filter(function (r) { return rowId(r) === state.id; })[0];
    if (row) { tableUpdate(t, row, payload); }
  } else {
    payload.created = nowIso();
    const added = tableAdd(t, payload);
    state.id = rowId(added);
  }
  refresh(plugin);
  return true;
}

async function deleteRecurring(plugin, item) {
  if (!window.confirm('Удалить платёж «' + String(item.title || '') + '»?')) { return; }
  const t = await openYear(plugin, TABLE_RECURRING, CANONICAL_YEAR);
  if (t && item.row) { tableRemove(t, item.row); }
  refresh(plugin);
  notice('Платёж удалён');
}

async function payRecurring(plugin, item) {
  const today = todayStr();
  const created = await createOperation(plugin, {
    date: today,
    kind: item.kind,
    amount: item.amount,
    category: item.category,
    account: item.account,
    note: 'Регулярный платёж: ' + item.title
  });
  const t = await openYear(plugin, TABLE_RECURRING, CANONICAL_YEAR);
  const next = rollForward(item.next || today, item.schedule, item.day, today);
  if (t && item.row) {
    tableUpdate(t, item.row, { next_date: next, updated: nowIso() });
  }
  refresh(plugin);
  if (created) {
    notice('Оплачено. Следующий платёж: ' + formatDateRu(next));
  } else {
    notice('Платёж отмечен на ' + formatDateRu(next) + '. Операцию в журнал добавить не удалось — внесите вручную.');
  }
}

function sortUpcoming(items, today) {
  const list = (Array.isArray(items) ? items : []).filter(function (x) {
    return x && x.active !== false && statusOf(x.next, today) !== 'later';
  });
  list.sort(function (a, b) {
    const sa = String(a.next || '');
    const sb = String(b.next || '');
    if (sa !== sb) { return sa < sb ? -1 : 1; }
    return String(a.title || '').localeCompare(String(b.title || ''), 'ru');
  });
  return list;
}

function monthlyLoad(items) {
  const list = Array.isArray(items) ? items : [];
  let total = 0;
  list.forEach(function (x) {
    if (!x || x.active === false) { return; }
    const amt = Number(x.amount) || 0;
    const sch = String(x.schedule || 'monthly');
    if (sch === 'weekly') { total += amt * 52 / 12; }
    else if (sch === 'monthly') { total += amt; }
    else if (sch === 'quarterly') { total += amt / 3; }
    else { total += amt / 12; }
  });
  return Math.round(total);
}

/* ---------- отчёты ---------- */

function periodBounds(mode, anchor) {
  const d = parseDateStr(anchor) || new Date();
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  if (String(mode) === 'year') {
    return { mode: 'year', from: makeDateStr(y, 1, 1), to: makeDateStr(y, 12, 31), year: y, label: String(y) + ' год' };
  }
  return { mode: 'month', from: makeDateStr(y, m, 1), to: makeDateStr(y, m, daysInMonth(y, m)), year: y, label: MONTHS[m - 1] + ' ' + y };
}

function inPeriod(date, from, to) {
  const s = String(date || '');
  if (!s) { return false; }
  return s >= String(from) && s <= String(to);
}

function groupByCategory(ops, kind, names) {
  const map = Object.create(null);
  const dict = names || Object.create(null);
  (Array.isArray(ops) ? ops : []).forEach(function (op) {
    if (!op || op.kind !== kind) { return; }
    if (op.kind === 'transfer') { return; }
    const key = String(op.category || '');
    if (!map[key]) {
      map[key] = {
        key: key,
        name: dict[key] || (key || 'Без категории'),
        amount: 0,
        count: 0
      };
    }
    map[key].amount += Number(op.amount) || 0;
    map[key].count += 1;
  });
  const list = Object.keys(map).map(function (k) { return map[k]; });
  list.sort(function (a, b) { return b.amount - a.amount; });
  return list;
}

function topWithOther(items, n) {
  const list = Array.isArray(items) ? items.slice() : [];
  const lim = Math.max(1, parseInt(n, 10) || TOP_N);
  if (list.length <= lim) { return list; }
  const head = list.slice(0, lim);
  const rest = list.slice(lim);
  let sum = 0;
  let cnt = 0;
  rest.forEach(function (x) {
    sum += Number(x.amount) || 0;
    cnt += Number(x.count) || 0;
  });
  head.push({ key: OTHER_KEY, name: OTHER_LABEL, amount: sum, count: cnt });
  return head;
}

function percentOf(part, total) {
  const t = Number(total) || 0;
  if (t <= 0) { return 0; }
  return Math.round(((Number(part) || 0) / t) * 100);
}

function arcSegments(items, total, circumference) {
  const list = Array.isArray(items) ? items : [];
  let sum = Number(total);
  if (!isFinite(sum) || sum <= 0) {
    sum = 0;
    list.forEach(function (x) { sum += Number(x.amount) || 0; });
  }
  const C = Number(circumference) > 0 ? Number(circumference) : 0;
  let acc = 0;
  return list.map(function (x, i) {
    const share = sum > 0 ? (Number(x.amount) || 0) / sum : 0;
    const seg = {
      share: share,
      dash: share * C,
      offset: acc * C,
      color: x.color || DONUT_COLORS[i % DONUT_COLORS.length]
    };
    acc += share;
    return seg;
  });
}

function donutSvg(items, total, opts) {
  const o = opts || {};
  const size = Number(o.size) || 180;
  const stroke = Number(o.stroke) || 22;
  const r = (size - stroke) / 2;
  const cx = size / 2;
  const C = 2 * Math.PI * r;
  const segs = arcSegments(items, total, C);
  const parts = [];
  parts.push('<svg class="kai-fin-donut" viewBox="0 0 ' + size + ' ' + size + '" width="' + size + '" height="' + size + '" role="img">');
  parts.push('<circle cx="' + cx + '" cy="' + cx + '" r="' + r + '" fill="none" stroke="var(--kai-bg-3)" stroke-width="' + stroke + '"></circle>');
  segs.forEach(function (s) {
    if (s.dash <= 0) { return; }
    parts.push('<circle cx="' + cx + '" cy="' + cx + '" r="' + r + '" fill="none" stroke="' + s.color + '" stroke-width="' + stroke
      + '" stroke-dasharray="' + s.dash.toFixed(2) + ' ' + (C - s.dash).toFixed(2)
      + '" stroke-dashoffset="' + (-s.offset).toFixed(2)
      + '" transform="rotate(-90 ' + cx + ' ' + cx + ')"></circle>');
  });
  if (o.label) {
    parts.push('<text x="' + cx + '" y="' + (cx + 5) + '" text-anchor="middle" fill="var(--kai-text-1)" font-size="15" font-weight="600">' + escapeXml(o.label) + '</text>');
  }
  parts.push('</svg>');
  return parts.join('');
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

/* ---------- элементы формы ---------- */

function input(ui, opts) {
  const o = opts || {};
  const el = ui.h('input', { class: 'kai-rec-input' + (o.class ? ' ' + o.class : '') });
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
  const el = ui.h('textarea', { class: 'kai-rec-textarea' });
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
  const el = ui.h('select', { class: 'kai-rec-select' });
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
  const box = ui.h('div', { class: 'kai-rec-field' });
  box.appendChild(ui.h('div', { class: 'kai-rec-label', text: String(label || '') }));
  box.appendChild(control);
  return box;
}

function copyText(text) {
  const s = String(text == null ? '' : text);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(s).then(function () { notice('Скопировано'); }).catch(function () { fallbackCopy(s); });
      return;
    }
  } catch (e) { /* фолбэк ниже */ }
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
  } catch (e) { notice('Не удалось скопировать'); }
}

/* ---------- модальные окна ---------- */

async function openEditModal(plugin, ui, item) {
  const dict = await loadDictionaries(plugin);
  const base = item || { title: '', kind: 'expense', category: '', amount: 0, account: '', schedule: 'monthly', day: new Date().getDate(), next: todayStr(), note: '', active: true, id: '' };
  const state = {
    id: base.id || '',
    title: base.title || '',
    kind: base.kind || 'expense',
    category: base.category || '',
    amount: Number(base.amount) || 0,
    account: base.account || '',
    schedule: base.schedule || 'monthly',
    day: parseInt(base.day, 10) || new Date().getDate(),
    next_date: base.next || todayStr(),
    note: base.note || '',
    active: base.active !== false
  };
  let saveFn = null;

  const catOptions = function (kind) {
    const out = [{ value: '', label: 'Без категории' }];
    Object.keys(dict.categories).forEach(function (id) {
      out.push({ value: id, label: dict.categories[id] });
    });
    return out;
  };

  const accOptions = function () {
    const out = [{ value: '', label: 'Без счёта' }];
    Object.keys(dict.accounts).forEach(function (id) {
      out.push({ value: id, label: dict.accounts[id] });
    });
    return out;
  };

  ui.openModal({
    title: state.id ? 'Изменить платёж' : 'Новый регулярный платёж',
    width: 700,
    content: function (body, close) {
      body.appendChild(field(ui, 'Название', input(ui, {
        value: state.title,
        placeholder: 'Например: Аренда квартиры',
        onInput: function (v) { state.title = v; }
      })));

      const row1 = ui.h('div', { class: 'kai-rec-row' });
      row1.appendChild(field(ui, 'Вид', select(ui, {
        value: state.kind,
        options: KINDS.map(function (k) { return { value: k, label: KIND_LABELS[k] }; }),
        onChange: function (v) { state.kind = v; }
      })));
      row1.appendChild(field(ui, 'Категория', select(ui, {
        value: state.category,
        options: catOptions(state.kind),
        onChange: function (v) { state.category = v; }
      })));
      row1.appendChild(field(ui, 'Счёт', select(ui, {
        value: state.account,
        options: accOptions(),
        onChange: function (v) { state.account = v; }
      })));
      body.appendChild(row1);

      const row2 = ui.h('div', { class: 'kai-rec-row' });
      row2.appendChild(field(ui, 'Сумма', input(ui, {
        value: formatMoneyPlain(state.amount).replace(',00', ''),
        placeholder: '50 000',
        onInput: function (v) { state.amount = parseMoneyInput(v); }
      })));
      row2.appendChild(field(ui, 'Периодичность', select(ui, {
        value: state.schedule,
        options: SCHEDULES.map(function (s) { return { value: s, label: SCHEDULE_LABELS[s] }; }),
        onChange: function (v) { state.schedule = v; }
      })));
      row2.appendChild(field(ui, 'День периода', input(ui, {
        type: 'number', min: 1, max: 31, value: state.day, width: '88px',
        onInput: function (v) { state.day = Math.max(1, Math.min(31, parseInt(v, 10) || 1)); }
      })));
      body.appendChild(row2);

      const row3 = ui.h('div', { class: 'kai-rec-row' });
      row3.appendChild(field(ui, 'Следующий платёж', input(ui, {
        value: state.next_date,
        placeholder: 'ГГГГ-ММ-ДД',
        onInput: function (v) { state.next_date = v; }
      })));
      row3.appendChild(field(ui, 'Активен', select(ui, {
        value: state.active ? '1' : '0',
        options: [{ value: '1', label: 'Да' }, { value: '0', label: 'Нет' }],
        onChange: function (v) { state.active = v === '1'; }
      })));
      body.appendChild(row3);

      body.appendChild(field(ui, 'Заметка', textarea(ui, {
        rows: 2,
        value: state.note,
        placeholder: 'Необязательно',
        onInput: function (v) { state.note = v; }
      })));

      body.appendChild(ui.h('div', { class: 'kai-rec-hint', text: 'Напоминание показывается за 3 дня, а если платёж не оплачен — за 7 дней.' }));

      saveFn = async function () {
        const errs = validateRecurring(state);
        if (errs.length) { notice(errs[0]); return; }
        const isNew = !state.id; // saveRecurring проставляет id новой записи
        const ok = await saveRecurring(plugin, state);
        if (!ok) { return; }
        close();
        notice(isNew ? 'Платёж создан' : 'Платёж обновлён');
      };
    },
    buttons: [
      { label: 'Сохранить', accent: 'violet', onClick: function () { if (saveFn) { guard(saveFn()); } } },
      { label: 'Отмена' }
    ]
  });
}

async function openAllModal(plugin, ui) {
  let items = [];
  try { items = await listRecurring(plugin); } catch (e) { items = []; }
  const dict = await loadDictionaries(plugin);
  const today = todayStr();

  ui.openModal({
    title: 'Все регулярные платежи',
    width: 760,
    content: function (body) {
      const box = ui.h('div', { class: 'kai-rec-list' });
      body.appendChild(box);

      if (!items.length) {
        box.appendChild(ui.h('div', { class: 'kai-rec-hint', text: 'Пока ни одного платежа' }));
        return;
      }

      items.forEach(function (it) {
        const row = ui.h('div', { class: 'kai-rec-row-item' });
        const main = ui.h('div', {});
        main.appendChild(ui.h('div', { class: 'kai-rec-name', text: it.title || 'Без названия' }));
        const meta = [
          kindLabel(it.kind),
          scheduleLabel(it.schedule),
          dict.categories[it.category] || '',
          it.next ? formatDateRu(it.next) : '',
          it.active ? '' : 'выключен'
        ].filter(Boolean).join(' · ');
        main.appendChild(ui.h('div', { class: 'kai-rec-meta', text: meta }));
        row.appendChild(main);

        const right = ui.h('div', { class: 'kai-rec-rowright' });
        right.appendChild(ui.h('div', { class: 'kai-rec-amount', text: formatMoneyPlain(it.amount) }));
        const btns = ui.h('div', { class: 'kai-rec-btns' });
        btns.appendChild(ui.button('Изменить', { onClick: function () { guard(openEditModal(plugin, ui, it)); } }));
        btns.appendChild(ui.button('Удалить', { accent: 'rose', onClick: function () { guard(deleteRecurring(plugin, it)); } }));
        right.appendChild(btns);
        row.appendChild(right);
        box.appendChild(row);
      });
      body.appendChild(ui.h('div', { class: 'kai-rec-hint', text: 'Сегодня ' + formatDateRu(today) }));
    },
    buttons: [
      { label: 'Новый платёж', accent: 'violet', onClick: function () { guard(openEditModal(plugin, ui, null)); } },
      { label: 'Закрыть' }
    ]
  });
}

/* ---------- карточки ---------- */

function fillRecurringCard(ui, host, plugin) {
  ui.clear(host);
  const inner = ui.h('div', { class: 'kai-rec-inner' });
  host.appendChild(inner);

  const head = ui.h('div', { class: 'kai-rec-head' });
  head.appendChild(ui.h('div', { class: 'kai-rec-title', text: 'Регулярные платежи' }));
  const actions = ui.h('div', { class: 'kai-rec-actions' });
  actions.appendChild(ui.button('Новый платёж', { accent: 'violet', onClick: function () { guard(openEditModal(plugin, ui, null)); } }));
  actions.appendChild(ui.button('Все платежи', { onClick: function () { guard(openAllModal(plugin, ui)); } }));
  head.appendChild(actions);
  inner.appendChild(head);

  const summary = ui.h('div', { class: 'kai-rec-summary' });
  inner.appendChild(summary);

  const listEl = ui.h('div', { class: 'kai-rec-list' });
  inner.appendChild(listEl);
  listEl.appendChild(ui.h('div', { class: 'kai-rec-hint', text: 'Загрузка…' }));

  Promise.all([listRecurring(plugin), loadDictionaries(plugin)]).then(function (res) {
    const items = res[0];
    const dict = res[1];
    const today = todayStr();
    const upcoming = sortUpcoming(items, today);
    const overdue = upcoming.filter(function (x) { return statusOf(x.next, today) === 'overdue'; });

    ui.clear(summary);
    const cells = [
      { label: 'Ближайшие 7 дней', value: String(upcoming.length) },
      { label: 'Просрочено', value: String(overdue.length) },
      { label: 'В месяц', value: formatShort(monthlyLoad(items)) }
    ];
    cells.forEach(function (c) {
      const cell = ui.h('div', { class: 'kai-rec-sum-cell' });
      cell.appendChild(ui.h('div', { class: 'kai-rec-sum-label', text: c.label }));
      cell.appendChild(ui.h('div', { class: 'kai-rec-sum-value', text: c.value }));
      summary.appendChild(cell);
    });

    ui.clear(listEl);
    if (!upcoming.length) {
      listEl.appendChild(ui.h('div', { class: 'kai-rec-hint', text: 'На ближайшие 7 дней платежей нет' }));
      return;
    }

    upcoming.forEach(function (it) {
      const code = statusOf(it.next, today);
      const row = ui.h('div', { class: 'kai-rec-row-item kai-rec-' + code });
      const main = ui.h('div', {});
      main.appendChild(ui.h('div', { class: 'kai-rec-name', text: it.title || 'Без названия' }));

      const meta = ui.h('div', { class: 'kai-rec-meta' });
      meta.appendChild(ui.h('span', { class: 'kai-rec-chip kai-rec-chip-' + code, text: statusLabel(code) }));
      meta.appendChild(document.createTextNode(' ' + formatDateRu(it.next) + ' · ' + scheduleLabel(it.schedule) + (dict.categories[it.category] ? ' · ' + dict.categories[it.category] : '')));
      main.appendChild(meta);
      row.appendChild(main);

      const right = ui.h('div', { class: 'kai-rec-rowright' });
      const amount = ui.h('div', { class: 'kai-rec-amount' + (it.kind === 'income' ? ' kai-rec-amount-in' : ''), text: (it.kind === 'income' ? '+ ' : '') + formatMoneyPlain(it.amount) });
      right.appendChild(amount);
      const btns = ui.h('div', { class: 'kai-rec-btns' });
      btns.appendChild(ui.button('Оплатить', { accent: 'emerald', onClick: function () { guard(payRecurring(plugin, it)); } }));
      btns.appendChild(ui.button('Изменить', { onClick: function () { guard(openEditModal(plugin, ui, it)); } }));
      right.appendChild(btns);
      row.appendChild(right);

      listEl.appendChild(row);
    });
  }).catch(function (e) {
    console.error('[recurring] card', e);
    ui.clear(listEl);
    listEl.appendChild(ui.h('div', { class: 'kai-rec-hint', text: 'Не удалось загрузить платежи' }));
  });
}

function fillReportCard(ui, host, plugin) {
  const state = { mode: 'month', anchor: todayStr() };
  ui.clear(host);
  const inner = ui.h('div', { class: 'kai-fin-rep-inner' });
  host.appendChild(inner);

  const head = ui.h('div', { class: 'kai-rec-head' });
  head.appendChild(ui.h('div', { class: 'kai-rec-title', text: 'Структура за период' }));
  const toggle = ui.h('div', { class: 'kai-fin-rep-toggle' });
  const btnMonth = ui.button('Месяц', { onClick: function () { state.mode = 'month'; paint(); } });
  const btnYear = ui.button('Год', { onClick: function () { state.mode = 'year'; paint(); } });
  toggle.appendChild(btnMonth);
  toggle.appendChild(btnYear);
  head.appendChild(toggle);
  inner.appendChild(head);

  const periodLine = ui.h('div', { class: 'kai-rec-meta' });
  inner.appendChild(periodLine);

  const body = ui.h('div', { class: 'kai-fin-rep-body' });
  inner.appendChild(body);

  function markToggle() {
    btnMonth.classList.toggle('kai-fin-rep-on', state.mode === 'month');
    btnYear.classList.toggle('kai-fin-rep-on', state.mode === 'year');
  }

  function paint() {
    markToggle();
    ui.clear(periodLine);
    periodLine.appendChild(document.createTextNode('Загрузка…'));
    ui.clear(body);

    const bounds = periodBounds(state.mode, state.anchor);
    Promise.all([loadOperationsFor(plugin, bounds.year), loadDictionaries(plugin)]).then(function (res) {
      const ops = res[0].filter(function (o) { return inPeriod(o.date, bounds.from, bounds.to); });
      const dict = res[1];
      ui.clear(periodLine);
      periodLine.appendChild(document.createTextNode(bounds.label));

      const expenses = topWithOther(groupByCategory(ops, 'expense', dict.categories), TOP_N);
      const incomes = topWithOther(groupByCategory(ops, 'income', dict.categories), TOP_N);
      const expTotal = sumAmounts(groupByCategory(ops, 'expense', dict.categories));
      const incTotal = sumAmounts(groupByCategory(ops, 'income', dict.categories));

      body.appendChild(buildRing(ui, 'Расходы', expenses, expTotal, 'rose'));
      body.appendChild(buildRing(ui, 'Доходы', incomes, incTotal, 'emerald'));

      if (!ops.length) {
        body.appendChild(ui.h('div', { class: 'kai-rec-hint', text: 'За этот период операций нет' }));
      }
    }).catch(function (e) {
      console.error('[recurring] report', e);
      ui.clear(periodLine);
      periodLine.appendChild(document.createTextNode('Не удалось построить отчёт'));
    });
  }

  paint();
}

function sumAmounts(items) {
  return (Array.isArray(items) ? items : []).reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0);
}

async function loadOperationsFor(plugin, year) {
  const t = await openYear(plugin, TABLE_OPERATIONS, year);
  return rowsOf(t).map(operationView);
}

function buildRing(ui, title, items, total, accent) {
  const box = ui.h('div', { class: 'kai-fin-rep-ring' });
  box.appendChild(ui.h('div', { class: 'kai-fin-rep-ringtitle kai-fin-rep-' + accent, text: title }));

  const chart = ui.h('div', { class: 'kai-fin-rep-chart' });
  if (total > 0) {
    setMarkup(chart, donutSvg(items, total, { size: 168, stroke: 20, label: formatShort(total) }));
  } else {
    chart.appendChild(ui.h('div', { class: 'kai-rec-hint', text: 'Нет данных' }));
  }
  box.appendChild(chart);

  if (items.length) {
    const legend = ui.h('div', { class: 'kai-fin-rep-legend' });
    items.forEach(function (it, i) {
      const row = ui.h('div', { class: 'kai-fin-rep-legrow' });
      const dot = ui.h('div', { class: 'kai-fin-rep-dot' });
      dot.style.background = DONUT_COLORS[i % DONUT_COLORS.length];
      row.appendChild(dot);
      row.appendChild(ui.h('div', { class: 'kai-fin-rep-legname', text: it.name }));
      row.appendChild(ui.h('div', { class: 'kai-fin-rep-legamount', text: formatShort(it.amount) }));
      row.appendChild(ui.h('div', { class: 'kai-fin-rep-legpct', text: percentOf(it.amount, total) + '%' }));
      legend.appendChild(row);
    });
    box.appendChild(legend);
  }
  return box;
}

/* ---------- монтирование ---------- */

function findContainer(views) {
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
  /* KAI-PATCH-1210V2 · безопасная подмена render без registerSection */
  const views = moduleOf(plugin, 'views');
  if (!views) { return 'no-views'; }
  const flag = '__kai_hook_' + String(tag || 'x');
  let def = null;
  if (typeof views.getSection === 'function') {
    try { def = views.getSection(id); } catch (e0) { def = null; }
  }
  if (!def) {
    const map = views.NAV;
    if (map && map.length) {
      for (let i = 0; i < map.length; i++) {
        const items = map[i].items || [];
        for (let j = 0; j < items.length; j++) {
          if (items[j] && items[j].id === id) { def = items[j]; break; }
        }
        if (def) { break; }
      }
    }
  }
  if (!def || typeof def.render !== 'function') { return 'no-section'; }
  if (def[flag]) { return 'already'; }
  const prev = def.render;
  def[flag] = true;
  def.render = function (bodyEl, ctx) {
    let r = null;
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

function insertAfterTiles(bodyEl, el) {
  const tiles = bodyEl.querySelector ? bodyEl.querySelector('.kai-tiles') : null;
  if (tiles && tiles.parentNode) { tiles.parentNode.insertBefore(el, tiles.nextSibling); }
  else { bodyEl.appendChild(el); }
}

function wrapFinance(plugin) {
  return hookSection(plugin, 'finance', 'Recurring', function (bodyEl, ctx) {
    if (!bodyEl) { return; }
    const ui = (ctx && ctx.ui) ? ctx.ui : uiOf(plugin);
    if (!ui) { return; }
    if (bodyEl.querySelector && bodyEl.querySelector('.kai-rec-card')) { return; }

    const recCard = ui.h('div', { class: 'kai-card kai-rec-card' });
    insertAfterTiles(bodyEl, recCard);
    fillRecurringCard(ui, recCard, plugin);

    const repCard = ui.h('div', { class: 'kai-card kai-fin-rep-card' });
    bodyEl.appendChild(repCard);
    fillReportCard(ui, repCard, plugin);
  });
}

/* ---------- команды ---------- */

function showReport(ui, text) {
  ui.openModal({
    title: 'Самотест 0.12.3 · Финансы',
    width: 760,
    content: function (body) {
      const area = ui.h('textarea', { class: 'kai-rec-textarea' });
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

function runSelftest() {
  const checks = [];
  function ok(name, value) { checks.push({ ok: true, name: name, detail: String(value == null ? '' : value) }); }
  function bad(name, detail) { checks.push({ ok: false, name: name, detail: String(detail == null ? '' : detail) }); }
  function eq(name, actual, expected) {
    const a = String(actual == null ? '' : actual);
    const e = String(expected == null ? '' : expected);
    if (a === e) { ok(name, a); } else { bad(name + ' (ждали ' + e + ')', a); }
  }

  eq('PATCH_LABEL', PATCH_LABEL, 'KAI-PATCH-123F');
  eq('TABLE_RECURRING', TABLE_RECURRING, 'finance.recurring');
  eq('TABLE_OPERATIONS', TABLE_OPERATIONS, 'finance.operations');
  eq('SCHEDULES: 4', SCHEDULES.length, 4);
  eq('KINDS: 2', KINDS.length, 2);
  eq('RECURRING_COLUMNS: 12', RECURRING_COLUMNS.length, 12);
  eq('SOON_DAYS', SOON_DAYS, 3);
  eq('WEEK_DAYS', WEEK_DAYS, 7);

  eq('pad2 3', pad2(3), '03');
  eq('pad2 12', pad2(12), '12');
  eq('todayStr длина', todayStr().length, 10);
  eq('todayStr части', todayStr().split('-').length, 3);

  eq('daysInMonth 2026-02', daysInMonth(2026, 2), 28);
  eq('daysInMonth 2024-02', daysInMonth(2024, 2), 29);
  eq('daysInMonth 2026-12', daysInMonth(2026, 12), 31);

  eq('addDaysStr +7', addDaysStr('2026-11-24', 7), '2026-12-01');
  eq('addDaysStr -1', addDaysStr('2026-12-01', -1), '2026-11-30');

  eq('addMonthsStr 31 янв +1', addMonthsStr('2026-01-31', 1), '2026-02-28');
  eq('addMonthsStr +3', addMonthsStr('2026-11-15', 3), '2027-02-15');
  eq('addMonthsStr +12', addMonthsStr('2026-11-15', 12), '2027-11-15');

  eq('advance weekly', advance('2026-11-24', 'weekly', 0), '2026-12-01');
  eq('advance monthly 15', advance('2026-11-15', 'monthly', 15), '2026-12-15');
  eq('advance monthly 31', advance('2026-01-31', 'monthly', 31), '2026-02-28');
  eq('advance quarterly', advance('2026-11-15', 'quarterly', 15), '2027-02-15');
  eq('advance yearly', advance('2026-11-15', 'yearly', 15), '2027-11-15');

  eq('daysUntil 0', daysUntil('2026-11-24', '2026-11-24'), 0);
  eq('daysUntil 5', daysUntil('2026-11-29', '2026-11-24'), 5);
  eq('daysUntil -3', daysUntil('2026-11-21', '2026-11-24'), -3);

  eq('statusOf overdue', statusOf('2026-11-20', '2026-11-24'), 'overdue');
  eq('statusOf today', statusOf('2026-11-24', '2026-11-24'), 'today');
  eq('statusOf soon', statusOf('2026-11-27', '2026-11-24'), 'soon');
  eq('statusOf week', statusOf('2026-12-01', '2026-11-24'), 'week');
  eq('statusOf later', statusOf('2026-12-02', '2026-11-24'), 'later');

  eq('statusLabel overdue', statusLabel('overdue'), 'Просрочен');
  eq('statusLabel today', statusLabel('today'), 'Сегодня');
  eq('statusLabel soon', statusLabel('soon'), 'Скоро');
  eq('statusLabel week', statusLabel('week'), 'На неделе');

  eq('scheduleLabel monthly', scheduleLabel('monthly'), 'Каждый месяц');
  eq('kindLabel income', kindLabel('income'), 'Доход');

  eq('rollForward пропуск', rollForward('2026-09-15', 'monthly', 15, '2026-11-24'), '2026-12-15');
  eq('rollForward недельный', rollForward('2026-11-20', 'weekly', 0, '2026-11-24'), '2026-11-27');

  eq('formatMoneyPlain', formatMoneyPlain(120050), '1 200,50');
  eq('formatMoneyPlain минус', formatMoneyPlain(-500), '−5,00');
  eq('formatShort тыс', formatShort(1234567), '12,3 тыс.');
  eq('formatShort малое', formatShort(250000), '2500');

  eq('parseMoneyInput 1 200,50', parseMoneyInput('1 200,50'), 120050);
  eq('parseMoneyInput 1200', parseMoneyInput('1200'), 120000);
  eq('parseMoneyInput пусто', parseMoneyInput(''), 0);
  eq('parseMoneyInput мусор', parseMoneyInput('abc'), 0);

  const b1 = periodBounds('month', '2026-11-24');
  eq('periodBounds месяц от', b1.from, '2026-11-01');
  eq('periodBounds месяц до', b1.to, '2026-11-30');
  const b2 = periodBounds('year', '2026-11-24');
  eq('periodBounds год от', b2.from, '2026-01-01');
  eq('periodBounds год до', b2.to, '2026-12-31');

  eq('inPeriod да', inPeriod('2026-11-15', '2026-11-01', '2026-11-30'), true);
  eq('inPeriod нет', inPeriod('2026-12-01', '2026-11-01', '2026-11-30'), false);

  const view = operationView({ date: '2026-11-24', type: 'Income', sum: 1000 });
  eq('operationView kind', view.kind, 'income');
  eq('operationView amount', view.amount, 1000);

  const names = Object.create(null);
  names.a = 'Аренда';
  names.b = 'Продукты';
  const grouped = groupByCategory([
    { kind: 'expense', category: 'a', amount: 300 },
    { kind: 'expense', category: 'b', amount: 100 },
    { kind: 'income', category: 'a', amount: 900 }
  ], 'expense', names);
  eq('groupByCategory размер', grouped.length, 2);
  eq('groupByCategory первая', grouped[0].name, 'Аренда');
  eq('groupByCategory сумма', grouped[0].amount, 300);

  const tops = topWithOther([
    { key: '1', name: 'A', amount: 50 },
    { key: '2', name: 'B', amount: 40 },
    { key: '3', name: 'C', amount: 30 },
    { key: '4', name: 'D', amount: 20 },
    { key: '5', name: 'E', amount: 10 }
  ], 3);
  eq('topWithOther длина', tops.length, 4);
  eq('topWithOther последний', tops[tops.length - 1].name, 'Прочее');
  eq('topWithOther сумма', tops[tops.length - 1].amount, 30);

  eq('percentOf 25', percentOf(50, 200), 25);
  eq('percentOf ноль', percentOf(0, 0), 0);

  const segs = arcSegments([{ amount: 50 }, { amount: 50 }], 100, 1000);
  eq('arcSegments первый', Math.round(segs[0].dash), 500);
  eq('arcSegments второй сдвиг', Math.round(segs[1].offset), 500);

  eq('validateRecurring ок', validateRecurring({ title: 'Аренда', kind: 'expense', amount: 5000000, schedule: 'monthly', next_date: '2026-12-01' }).length, 0);
  eq('validateRecurring без названия', validateRecurring({ title: '', kind: 'expense', amount: 100, schedule: 'monthly', next_date: '2026-12-01' }).length, 1);
  eq('validateRecurring без суммы', validateRecurring({ title: 'Аренда', kind: 'expense', amount: 0, schedule: 'monthly', next_date: '2026-12-01' }).length, 1);
  eq('validateRecurring плохой период', validateRecurring({ title: 'Аренда', kind: 'expense', amount: 100, schedule: 'bad', next_date: '2026-12-01' }).length, 1);
  eq('validateRecurring плохая дата', validateRecurring({ title: 'Аренда', kind: 'expense', amount: 100, schedule: 'monthly', next_date: 'завтра' }).length, 1);

  eq('monthlyLoad месячный', monthlyLoad([{ amount: 120000, schedule: 'monthly', active: true }]), 120000);
  eq('monthlyLoad годовой', monthlyLoad([{ amount: 1200000, schedule: 'yearly', active: true }]), 100000);
  eq('monthlyLoad выключен', monthlyLoad([{ amount: 120000, schedule: 'monthly', active: false }]), 0);

  eq('sortUpcoming порядок', sortUpcoming([
    { title: 'B', next: '2026-11-26', active: true },
    { title: 'A', next: '2026-11-24', active: true },
    { title: 'C', next: '2026-12-20', active: true }
  ], '2026-11-24')[0].title, 'A');

  eq('pickColumn есть', pickColumn(['date', 'sum'], ['amount', 'sum']), 'sum');
  eq('pickColumn нет', pickColumn(['date'], ['amount']), null);

  eq('detectColumns по строке', JSON.stringify(detectColumns({ columns: ['date', { name: 'amount' }] })), JSON.stringify(['date', 'amount']));

  eq('init это функция', typeof init, 'function');
  eq('dispose это функция', typeof dispose, 'function');
  eq('wrapFinance это функция', typeof wrapFinance, 'function');
  eq('runSelftest это функция', typeof runSelftest, 'function');

  return checks;
}

/* ---------- жизненный цикл ---------- */

function registerCommands(plugin) {
  function add(id, name, callback) {
    try { plugin.addCommand({ id: id, name: name, callback: callback }); }
    catch (e) { console.error('[recurring] addCommand ' + id, e); }
  }
  add('kairos-recurring', 'Финансы: регулярные платежи', function () {
    const ui = uiOf(plugin);
    if (!ui) { notice('Интерфейс недоступен'); return; }
    guard(openAllModal(plugin, ui));
  });
  add('kairos-finance-report', 'Финансы: отчёт за период', function () {
    const views = moduleOf(plugin, 'views');
    if (views && typeof views.openMain === 'function') { views.openMain('finance'); return; }
    notice('Откройте раздел «Финансы»');
  });
  add('kairos-recurring-selftest', 'Kairos: самотест 0.12.3 (Финансы)', function () {
    const ui = uiOf(plugin);
    const checks = runSelftest();
    const text = checksToText(checks, '0.12.3');
    if (ui) { showReport(ui, text); } else { console.log(text); }
  });
}

function init(plugin) {
  if (started) { return; }
  started = true;
  const S = storeOf(plugin);
  if (S && typeof S.defineTable === 'function') {
    try {
      S.defineTable({
        name: TABLE_RECURRING,
        folder: FOLDER_RECURRING,
        version: 1,
        history: {},
        columns: RECURRING_COLUMNS
      });
    } catch (e) { console.error('[recurring] defineTable', e); }
  }
  registerCommands(plugin);
  const first = (function () { try { return wrapFinance(plugin); } catch (e) { return false; } })();
  if (!first) {
    setTimeout(function () {
      try { wrapFinance(plugin); } catch (e) { console.error('[recurring] wrap-retry', e); }
    }, 600);
  }
}

function dispose() {
  started = false;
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
  PATCH_LABEL: PATCH_LABEL,
  TABLE_RECURRING: TABLE_RECURRING,
  SCHEDULES: SCHEDULES,
  KINDS: KINDS,
  RECURRING_COLUMNS: RECURRING_COLUMNS,
  pad2: pad2,
  daysInMonth: daysInMonth,
  addDaysStr: addDaysStr,
  addMonthsStr: addMonthsStr,
  advance: advance,
  rollForward: rollForward,
  daysUntil: daysUntil,
  statusOf: statusOf,
  statusLabel: statusLabel,
  scheduleLabel: scheduleLabel,
  kindLabel: kindLabel,
  formatMoneyPlain: formatMoneyPlain,
  formatShort: formatShort,
  parseMoneyInput: parseMoneyInput,
  periodBounds: periodBounds,
  inPeriod: inPeriod,
  operationView: operationView,
  groupByCategory: groupByCategory,
  topWithOther: topWithOther,
  percentOf: percentOf,
  arcSegments: arcSegments,
  donutSvg: donutSvg,
  validateRecurring: validateRecurring,
  monthlyLoad: monthlyLoad,
  sortUpcoming: sortUpcoming,
  pickColumn: pickColumn,
  detectColumns: detectColumns,
  checksToText: checksToText,
  runSelftest: runSelftest,
  wrapFinance: wrapFinance
};