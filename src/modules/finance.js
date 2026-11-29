'use strict';

// ============================================================
// Kairos OS — модуль Финансов (KAI-PATCH-8F)
// ============================================================

const TABLE_ACCOUNTS = 'finance.accounts';
const TABLE_CATS = 'finance.categories';
const TABLE_OPS = 'finance.operations';

const FOLDER_ACCOUNTS = '60 Финансы/Счета';
const FOLDER_CATS = '60 Финансы/Категории';
const FOLDER_OPS = '60 Финансы/Операции';

const CANONICAL_YEAR = 2000;
const MAX_NOTE = 300;
const MAX_AMOUNT = 100000000000;

const ACCOUNT_KINDS = ['cash', 'card', 'bank', 'savings', 'other'];
const ACCOUNT_KIND_NAMES = {
  cash: 'Наличные',
  card: 'Карта',
  bank: 'Счёт в банке',
  savings: 'Накопления',
  other: 'Другое'
};

const CAT_KINDS = ['income', 'expense'];
const CAT_KIND_NAMES = { income: 'Доход', expense: 'Расход' };

const DEFAULT_CATEGORIES = [
  { name: 'Зарплата', kind: 'income' },
  { name: 'Аванс', kind: 'income' },
  { name: 'Фриланс', kind: 'income' },
  { name: 'Подарки', kind: 'income' },
  { name: 'Проценты', kind: 'income' },
  { name: 'Прочее (доход)', kind: 'income' },
  { name: 'Жильё', kind: 'expense' },
  { name: 'Продукты', kind: 'expense' },
  { name: 'Транспорт', kind: 'expense' },
  { name: 'Здоровье', kind: 'expense' },
  { name: 'Одежда', kind: 'expense' },
  { name: 'Развлечения', kind: 'expense' },
  { name: 'Образование', kind: 'expense' },
  { name: 'Связь', kind: 'expense' },
  { name: 'Подписки', kind: 'expense' },
  { name: 'Подарки', kind: 'expense' },
  { name: 'Прочее (расход)', kind: 'expense' }
];

const ACC_COLUMNS = [
  { name: 'name', type: 'str', label: 'Название', maxLen: 60, required: true },
  { name: 'kind', type: 'enum', label: 'Тип', values: ACCOUNT_KINDS.slice(), required: true },
  { name: 'start', type: 'int', label: 'Начальный остаток (коп.)', min: -MAX_AMOUNT, max: MAX_AMOUNT },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_NOTE },
  { name: 'archived', type: 'int', label: 'Архив', min: 0, max: 1 },
  { name: 'created', type: 'date', label: 'Создано' }
];

const CAT_COLUMNS = [
  { name: 'name', type: 'str', label: 'Название', maxLen: 40, required: true },
  { name: 'kind', type: 'enum', label: 'Тип', values: CAT_KINDS.slice(), required: true },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 200 },
  { name: 'archived', type: 'int', label: 'Архив', min: 0, max: 1 },
  { name: 'created', type: 'date', label: 'Создано' }
];

const OP_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'account', type: 'ref', label: 'Счёт', ref: TABLE_ACCOUNTS, required: true, maxLen: 64 },
  { name: 'category', type: 'ref', label: 'Категория', ref: TABLE_CATS, required: true, maxLen: 64 },
  { name: 'amount', type: 'int', label: 'Сумма (коп.)', min: 1, max: MAX_AMOUNT, required: true },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_NOTE },
  { name: 'created', type: 'date', label: 'Создано' }
];

let ctx = null;
let registered = false;
let lastRegisterError = null;
let lastOpenError = null;
let tableRegistered = false;

function mod(name) {
  if (!ctx || !ctx.pg) return null;
  const m = ctx.pg.modules;
  if (!m) return null;
  if (typeof m.get === 'function') return m.get(name) || null;
  return m[name] || null;
}

function uiMod() { return mod('ui'); }
function storageMod() { return mod('storage'); }

function versionOf() {
  try { return (ctx && ctx.pg && ctx.pg.version) || '?'; }
  catch (e) { return '?'; }
}

function currentYear() { return (new Date()).getFullYear(); }
function currentMonth() { return (new Date()).getMonth() + 1; }

function currentDateStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = (d.getMonth() + 1 < 10 ? '0' : '') + (d.getMonth() + 1);
  const dd = (d.getDate() < 10 ? '0' : '') + d.getDate();
  return y + '-' + m + '-' + dd;
}

function isDateOk(v) {
  if (typeof v !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const y = parseInt(v.slice(0, 4), 10);
  const m = parseInt(v.slice(5, 7), 10);
  const d = parseInt(v.slice(8, 10), 10);
  if (m < 1 || m > 12) return false;
  if (d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && (dt.getMonth() + 1) === m && dt.getDate() === d;
}

function rubFromKopecks(k) {
  const v = Math.round(Number(k) || 0);
  const neg = v < 0;
  const abs = Math.abs(v);
  const rub = Math.floor(abs / 100);
  const kop = abs % 100;
  const rubStr = String(rub).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  let out = rubStr;
  if (kop !== 0) {
    out += ',' + (kop < 10 ? '0' : '') + kop;
  }
  return (neg ? '−' : '') + out + '\u00A0\u20BD';
}

function kopecksFromRub(s) {
  if (s == null) return null;
  let t = String(s).trim();
  if (!t) return null;
  t = t.replace(/\u00A0/g, ' ').replace(/\s+/g, '');
  t = t.replace('\u20BD', '').replace('₽', '');
  t = t.replace(',', '.');
  if (!/^-?\d{1,12}(\.\d{1,2})?$/.test(t)) return null;
  const neg = t.charAt(0) === '-';
  const body = neg ? t.slice(1) : t;
  const parts = body.split('.');
  const rub = parseInt(parts[0], 10);
  if (!isFinite(rub)) return null;
  let kop = 0;
  if (parts.length === 2) {
    const frac = (parts[1] + '00').slice(0, 2);
    kop = parseInt(frac, 10);
  }
  const total = rub * 100 + kop;
  if (!isFinite(total)) return null;
  if (total > MAX_AMOUNT) return null;
  return neg ? -total : total;
}

function validateAccount(rec) {
  const errs = [];
  const r = rec || {};
  const name = String(r.name == null ? '' : r.name).trim();
  if (!name) errs.push('Название: обязательное поле');
  else if (name.length > 60) errs.push('Название: не длиннее 60 символов');
  if (ACCOUNT_KINDS.indexOf(r.kind) < 0) errs.push('Тип: одно из ' + ACCOUNT_KINDS.join(', '));
  if (r.start != null && String(r.start) !== '') {
    const v = Number(r.start);
    if (!isFinite(v)) errs.push('Начальный остаток: число');
  }
  return errs;
}

function validateCategory(rec) {
  const errs = [];
  const r = rec || {};
  const name = String(r.name == null ? '' : r.name).trim();
  if (!name) errs.push('Название: обязательное поле');
  else if (name.length > 40) errs.push('Название: не длиннее 40 символов');
  if (CAT_KINDS.indexOf(r.kind) < 0) errs.push('Тип: доход или расход');
  return errs;
}

function validateOperation(rec) {
  const errs = [];
  const r = rec || {};
  if (!r.date) errs.push('Дата: обязательное поле');
  else if (!isDateOk(r.date)) errs.push('Дата: укажите дату в формате ГГГГ-ММ-ДД');
  if (!r.account) errs.push('Счёт: обязательное поле');
  if (!r.category) errs.push('Категория: обязательное поле');
  if (r.amount == null || String(r.amount) === '') errs.push('Сумма: обязательное поле');
  else {
    const v = Number(r.amount);
    if (!isFinite(v) || v <= 0) errs.push('Сумма: положительное число');
  }
  return errs;
}

function indexCats(cats) {
  const m = {};
  (cats || []).forEach(function (c) { m[c.id] = c; });
  return m;
}

function balanceForAccount(acc, catsById, ops) {
  if (!acc) return 0;
  let bal = Math.round(Number(acc.start) || 0);
  const list = ops || [];
  for (let i = 0; i < list.length; i++) {
    const op = list[i];
    if (op.account !== acc.id) continue;
    const cat = catsById[op.category];
    if (!cat) continue;
    const amt = Math.round(Number(op.amount) || 0);
    bal += (cat.kind === 'income' ? amt : -amt);
  }
  return bal;
}

function totalCapital(accounts, cats, ops) {
  const byId = indexCats(cats);
  let t = 0;
  (accounts || []).forEach(function (a) {
    if (a.archived) return;
    t += balanceForAccount(a, byId, ops);
  });
  return t;
}

function operationsInMonth(ops, year, month) {
  const m = (month < 10 ? '0' : '') + month;
  const pre = String(year) + '-' + m + '-';
  return (ops || []).filter(function (op) {
    return typeof op.date === 'string' && op.date.indexOf(pre) === 0;
  });
}

function monthTotals(ops, cats, year, month) {
  const byId = indexCats(cats);
  const list = operationsInMonth(ops, year, month);
  let income = 0, expense = 0;
  list.forEach(function (op) {
    const cat = byId[op.category];
    if (!cat) return;
    const amt = Math.round(Number(op.amount) || 0);
    if (cat.kind === 'income') income += amt;
    else expense += amt;
  });
  return { income: income, expense: expense, net: income - expense, count: list.length };
}

function spentByCategory(ops, cats, year, month) {
  const byId = indexCats(cats);
  const list = operationsInMonth(ops, year, month);
  const map = {};
  list.forEach(function (op) {
    const cat = byId[op.category];
    if (!cat || cat.kind !== 'expense') return;
    const amt = Math.round(Number(op.amount) || 0);
    map[cat.id] = (map[cat.id] || 0) + amt;
  });
  const arr = [];
  Object.keys(map).forEach(function (id) {
    arr.push({ id: id, name: byId[id] ? byId[id].name : '—', total: map[id] });
  });
  arr.sort(function (a, b) { return b.total - a.total; });
  return arr;
}

function savingsRate(income, expense) {
  const i = Math.round(Number(income) || 0);
  const e = Math.round(Number(expense) || 0);
  if (i <= 0) return null;
  return (i - e) / i;
}

function defineAll() {
  const storage = storageMod();
  if (!storage || typeof storage.defineTable !== 'function') {
    throw new Error('Модуль storage недоступен');
  }
  storage.defineTable({
    name: TABLE_ACCOUNTS,
    title: 'Счета',
    folder: FOLDER_ACCOUNTS,
    columns: ACC_COLUMNS,
    version: 1,
    history: [],
    idPrefix: 'fa'
  });
  storage.defineTable({
    name: TABLE_CATS,
    title: 'Категории',
    folder: FOLDER_CATS,
    columns: CAT_COLUMNS,
    version: 1,
    history: [],
    idPrefix: 'fc'
  });
  storage.defineTable({
    name: TABLE_OPS,
    title: 'Операции',
    folder: FOLDER_OPS,
    columns: OP_COLUMNS,
    version: 1,
    history: [],
    idPrefix: 'fo'
  });
  tableRegistered = true;
}

async function loadAll() {
  const storage = storageMod();
  const tAcc = await storage.open(TABLE_ACCOUNTS, CANONICAL_YEAR);
  const accounts = tAcc.all();
  const tCat = await storage.open(TABLE_CATS, CANONICAL_YEAR);
  const cats = tCat.all();
  const tOp = await storage.open(TABLE_OPS, currentYear());
  const ops = tOp.all();
  return { accounts: accounts, cats: cats, ops: ops };
}

async function seedCategoriesIfEmpty() {
  const storage = storageMod();
  const t = await storage.open(TABLE_CATS, CANONICAL_YEAR);
  if (t.all().length > 0) return false;
  const today = currentDateStr();
  DEFAULT_CATEGORIES.forEach(function (c) {
    try {
      t.add({ name: c.name, kind: c.kind, note: '', archived: 0, created: today });
    } catch (e) { /* пропуск дубля */ }
  });
  t.flush();
  return true;
}

async function addAccount(data) {
  const errs = validateAccount(data);
  if (errs.length) return { ok: false, errors: errs };
  try {
    const storage = storageMod();
    const t = await storage.open(TABLE_ACCOUNTS, CANONICAL_YEAR);
    const rec = t.add({
      name: String(data.name).trim(),
      kind: data.kind,
      start: Math.round(Number(data.start) || 0),
      note: data.note ? String(data.note).slice(0, MAX_NOTE) : '',
      archived: 0,
      created: currentDateStr()
    });
    t.flush();
    return { ok: true, record: rec };
  } catch (e) {
    return { ok: false, errors: [String(e && e.message || e)] };
  }
}

async function addCategory(data) {
  const errs = validateCategory(data);
  if (errs.length) return { ok: false, errors: errs };
  try {
    const storage = storageMod();
    const t = await storage.open(TABLE_CATS, CANONICAL_YEAR);
    const rec = t.add({
      name: String(data.name).trim(),
      kind: data.kind,
      note: data.note ? String(data.note).slice(0, 200) : '',
      archived: 0,
      created: currentDateStr()
    });
    t.flush();
    return { ok: true, record: rec };
  } catch (e) {
    return { ok: false, errors: [String(e && e.message || e)] };
  }
}

async function addOperation(data) {
  const errs = validateOperation(data);
  if (errs.length) return { ok: false, errors: errs };
  try {
    const storage = storageMod();
    const y = parseInt(String(data.date).slice(0, 4), 10);
    const t = await storage.open(TABLE_OPS, y);
    const rec = t.add({
      date: data.date,
      account: data.account,
      category: data.category,
      amount: Math.round(Number(data.amount)),
      note: data.note ? String(data.note).slice(0, MAX_NOTE) : '',
      created: currentDateStr()
    });
    t.flush();
    return { ok: true, record: rec };
  } catch (e) {
    return { ok: false, errors: [String(e && e.message || e)] };
  }
}

async function deleteOperation(id, date) {
  try {
    const storage = storageMod();
    const y = parseInt(String(date || currentDateStr()).slice(0, 4), 10);
    const t = await storage.open(TABLE_OPS, y);
    t.remove(id);
    t.flush();
    return { ok: true };
  } catch (e) {
    return { ok: false, errors: [String(e && e.message || e)] };
  }
}

function copyText(t) {
  try {
    if (ctx && typeof ctx.copyText === 'function') return ctx.copyText(t);
  } catch (e) {}
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard) return navigator.clipboard.writeText(t);
  } catch (e) {}
  return Promise.resolve(false);
}

function buildReport(results) {
  const ok = results.filter(function (r) { return r.ok; }).length;
  const lines = [];
  lines.push('САМОТЕСТ ФИНАНСОВ');
  lines.push('Версия плагина: ' + versionOf());
  lines.push('РЕЗУЛЬТАТ: ' + ok + ' из ' + results.length);
  lines.push('');
  results.forEach(function (r, i) {
    lines.push((r.ok ? 'OK ' : 'ОШИБКА ') + (i + 1) + '. ' + r.name + (r.detail ? ' :: ' + r.detail : ''));
  });
  return lines.join('\n');
}

function openReport() {
  const ui = uiMod();
  if (!ui) { alert('Модуль ui не загружен'); return; }
  selfTest().then(function (results) {
    const text = buildReport(results);
    let modal = null;
    modal = ui.openModal({
      title: 'Самотест финансов',
      width: 720,
      content: function (body) {
        body.appendChild(ui.h('div', { class: 'kai-report', text: text }));
      },
      buttons: [
        { label: 'Копировать отчёт', kind: 'primary', onClick: function () { copyText(text); } },
        { label: 'Закрыть', kind: 'ghost', onClick: function () { if (modal) modal.close(); } }
      ]
    });
  });
}

async function selfTest() {
  const results = [];
  function eq(name, actual, expected) {
    const ok = actual === expected;
    results.push({
      ok: ok,
      name: name,
      detail: ok ? String(actual) : ('получено ' + JSON.stringify(actual) + ', ожидалось ' + JSON.stringify(expected))
    });
  }
  function truthy(name, actual, detail) {
    const ok = !!actual;
    results.push({ ok: ok, name: name, detail: ok ? (detail || String(actual)) : 'не выполнено' });
  }

  try { defineAll(); } catch (e) { /* повторная регистрация */ }

  eq('kopecksFromRub "1000" = 100000', kopecksFromRub('1000'), 100000);
  eq('kopecksFromRub "1 234,56" = 123456', kopecksFromRub('1 234,56'), 123456);
  eq('kopecksFromRub "1.5" = 150', kopecksFromRub('1.5'), 150);
  eq('kopecksFromRub пусто = null', kopecksFromRub(''), null);
  eq('kopecksFromRub "abc" = null', kopecksFromRub('abc'), null);
  eq('kopecksFromRub "-500" = -50000', kopecksFromRub('-500'), -50000);
  eq('kopecksFromRub "1234" = 123400', kopecksFromRub('1234'), 123400);

  truthy('rubFromKopecks(100000) содержит ₽', rubFromKopecks(100000).indexOf('\u20BD') >= 0, rubFromKopecks(100000));
  eq('rubFromKopecks(0) = "0 ₽"', rubFromKopecks(0), '0\u00A0\u20BD');
  eq('rubFromKopecks(123456) = "1 234,56 ₽"', rubFromKopecks(123456), '1\u00A0234,56\u00A0\u20BD');
  truthy('rubFromKopecks(-500) с минусом', rubFromKopecks(-500).indexOf('−') === 0, rubFromKopecks(-500));

  eq('isDateOk(2026-11-24) = true', isDateOk('2026-11-24'), true);
  eq('isDateOk(2026-13-01) = false', isDateOk('2026-13-01'), false);
  eq('isDateOk(2026-2-3) = false', isDateOk('2026-2-3'), false);
  eq('isDateOk пусто = false', isDateOk(''), false);
  eq('isDateOk(2026-02-30) = false', isDateOk('2026-02-30'), false);

  eq('validateAccount корректного пуст', validateAccount({ name: 'Наличные', kind: 'cash' }).length, 0);
  truthy('validateAccount без имени отклоняется', validateAccount({ kind: 'cash' }).length > 0, 'есть ошибки');
  truthy('validateAccount неизвестный тип отклоняется', validateAccount({ name: 'X', kind: 'zzz' }).length > 0, 'есть ошибки');

  eq('validateCategory корректной пуст', validateCategory({ name: 'Продукты', kind: 'expense' }).length, 0);
  truthy('validateCategory без имени отклоняется', validateCategory({ kind: 'expense' }).length > 0, 'есть ошибки');
  truthy('validateCategory неизвестный тип отклоняется', validateCategory({ name: 'X', kind: 'zzz' }).length > 0, 'есть ошибки');

  eq('validateOperation корректной пуст', validateOperation({ date: '2026-11-24', account: 'a1', category: 'c1', amount: 1000 }).length, 0);
  truthy('validateOperation без даты отклоняется', validateOperation({ account: 'a1', category: 'c1', amount: 1000 }).length > 0, 'есть ошибки');
  truthy('validateOperation без счёта отклоняется', validateOperation({ date: '2026-11-24', category: 'c1', amount: 1000 }).length > 0, 'есть ошибки');
  truthy('validateOperation без категории отклоняется', validateOperation({ date: '2026-11-24', account: 'a1', amount: 1000 }).length > 0, 'есть ошибки');
  truthy('validateOperation сумма 0 отклоняется', validateOperation({ date: '2026-11-24', account: 'a1', category: 'c1', amount: 0 }).length > 0, 'есть ошибки');
  truthy('validateOperation отрицательная сумма отклоняется', validateOperation({ date: '2026-11-24', account: 'a1', category: 'c1', amount: -500 }).length > 0, 'есть ошибки');

  eq('savingsRate(100000,80000) = 0.2', savingsRate(100000, 80000), 0.2);
  eq('savingsRate(0,0) = null', savingsRate(0, 0), null);
  eq('savingsRate(100000,100000) = 0', savingsRate(100000, 100000), 0);
  eq('savingsRate(50000,80000) = -0.6', savingsRate(50000, 80000), -0.6);

  const catsById = {
    c1: { id: 'c1', kind: 'income' },
    c2: { id: 'c2', kind: 'expense' }
  };
  const acc = { id: 'a1', start: 100000 };
  const opsTest = [
    { id: 'o1', account: 'a1', category: 'c1', amount: 50000, date: '2026-11-10' },
    { id: 'o2', account: 'a1', category: 'c2', amount: 30000, date: '2026-11-15' }
  ];
  eq('balanceForAccount: 1000 + 500 - 300 = 1200 руб.', balanceForAccount(acc, catsById, opsTest), 120000);
  eq('balanceForAccount без операций = старт', balanceForAccount(acc, catsById, []), 100000);

  const accountsT = [{ id: 'a1', start: 100000, archived: 0 }, { id: 'a2', start: 500000, archived: 0 }, { id: 'a3', start: 999000, archived: 1 }];
  const catsT = [{ id: 'c1', kind: 'income', name: 'Доход' }, { id: 'c2', kind: 'expense', name: 'Расход' }];
  const opsT = [
    { id: 'o1', account: 'a1', category: 'c1', amount: 50000, date: '2026-11-10' },
    { id: 'o2', account: 'a1', category: 'c2', amount: 30000, date: '2026-11-15' }
  ];
  eq('totalCapital = 1200 + 5000 = 6200 руб.', totalCapital(accountsT, catsT, opsT), 620000);
  eq('totalCapital пропускает архивный счёт', totalCapital(accountsT, catsT, []), 600000);

  const m = monthTotals(opsT, catsT, 2026, 11);
  eq('monthTotals: доход = 500 руб.', m.income, 50000);
  eq('monthTotals: расход = 300 руб.', m.expense, 30000);
  eq('monthTotals: нет = 200 руб.', m.net, 20000);

  const m2 = monthTotals(opsT, catsT, 2026, 12);
  eq('monthTotals декабрь = 0', m2.income + m2.expense, 0);

  const opsFull = [
    { id: 'o1', account: 'a1', category: 'c3', amount: 10000, date: '2026-11-05' },
    { id: 'o2', account: 'a1', category: 'c4', amount: 50000, date: '2026-11-07' },
    { id: 'o3', account: 'a1', category: 'c3', amount: 20000, date: '2026-11-10' }
  ];
  const catsFull = [
    { id: 'c1', kind: 'income', name: 'Зарплата' },
    { id: 'c3', kind: 'expense', name: 'Продукты' },
    { id: 'c4', kind: 'expense', name: 'Жильё' }
  ];
  const byCat = spentByCategory(opsFull, catsFull, 2026, 11);
  eq('spentByCategory сортирует по убыванию', byCat[0].id, 'c4');
  eq('spentByCategory первая сумма = 500 руб.', byCat[0].total, 50000);
  eq('spentByCategory вторая сумма = 300 руб.', byCat[1].total, 30000);
  eq('spentByCategory всего 2 категории', byCat.length, 2);

  const filtered = operationsInMonth([
    { id: 'a', date: '2026-11-01' },
    { id: 'b', date: '2026-12-01' },
    { id: 'c', date: '2026-11-30' }
  ], 2026, 11);
  eq('operationsInMonth ноябрь = 2 операции', filtered.length, 2);

  eq('DEFAULT_CATEGORIES: 6 доходов', DEFAULT_CATEGORIES.filter(function (c) { return c.kind === 'income'; }).length, 6);
  eq('DEFAULT_CATEGORIES: 11 расходов', DEFAULT_CATEGORIES.filter(function (c) { return c.kind === 'expense'; }).length, 11);

  try {
    const storage = storageMod();
    if (storage) {
      await storage.open(TABLE_ACCOUNTS, CANONICAL_YEAR);
      results.push({ ok: true, name: 'Таблица finance.accounts открывается', detail: 'ок' });
    } else {
      results.push({ ok: false, name: 'Таблица finance.accounts открывается', detail: 'storage недоступен' });
    }
  } catch (e) {
    results.push({ ok: false, name: 'Таблица finance.accounts открывается', detail: String(e && e.message || e) });
  }

  try {
    const storage = storageMod();
    if (storage) {
      await storage.open(TABLE_CATS, CANONICAL_YEAR);
      results.push({ ok: true, name: 'Таблица finance.categories открывается', detail: 'ок' });
    } else {
      results.push({ ok: false, name: 'Таблица finance.categories открывается', detail: 'storage недоступен' });
    }
  } catch (e) {
    results.push({ ok: false, name: 'Таблица finance.categories открывается', detail: String(e && e.message || e) });
  }

  try {
    const storage = storageMod();
    if (storage) {
      await storage.open(TABLE_OPS, currentYear());
      results.push({ ok: true, name: 'Таблица finance.operations открывается', detail: 'ок' });
    } else {
      results.push({ ok: false, name: 'Таблица finance.operations открывается', detail: 'storage недоступен' });
    }
  } catch (e) {
    results.push({ ok: false, name: 'Таблица finance.operations открывается', detail: String(e && e.message || e) });
  }

  results.push({ ok: tableRegistered, name: 'defineTable финанс зарегистрирована', detail: tableRegistered ? 'ок' : (lastRegisterError || 'нет') });

  return results;
}

function renderEmpty(ui, body, msg) {
  const card = ui.card({ title: 'Пусто', icon: 'info' });
  card.appendChild(ui.h('div', { class: 'kai-hint', text: msg }));
  body.appendChild(card);
}

function field(ui, label, inputEl, hint) {
  const wrap = ui.h('div', { class: 'kai-field' });
  wrap.appendChild(ui.h('div', { class: 'kai-field-label', text: label }));
  wrap.appendChild(inputEl);
  if (hint) wrap.appendChild(ui.h('div', { class: 'kai-field-hint', text: hint }));
  return wrap;
}

async function renderFinance(bodyEl) {
  const ui = uiMod();
  const storage = storageMod();
  if (!ui || !bodyEl) return;
  ui.clear(bodyEl);

  try { defineAll(); }
  catch (e) { lastRegisterError = String(e && e.message || e); }

  let data;
  try {
    data = await loadAll();
  } catch (e) {
    lastOpenError = String(e && e.message || e);
    const hero = ui.h('div', { class: 'kai-hero' });
    hero.appendChild(ui.h('div', { class: 'kai-hero-title', text: 'Финансы' }));
    bodyEl.appendChild(hero);
    renderEmpty(ui, bodyEl, 'Не удалось загрузить таблицы: ' + lastOpenError);
    return;
  }

  try {
    await seedCategoriesIfEmpty();
    data = await loadAll();
  } catch (e) { /* сид мог не сработать */ }

  const accounts = data.accounts;
  const cats = data.cats;
  const ops = data.ops;
  const byId = indexCats(cats);

  const hero = ui.h('div', { class: 'kai-hero' });
  hero.appendChild(ui.h('div', { class: 'kai-hero-title', text: 'Финансы' }));
  hero.appendChild(ui.h('div', { class: 'kai-hero-text', text: 'Счета, операции, капитал' }));
  bodyEl.appendChild(hero);

  const y = currentYear();
  const mo = currentMonth();
  const monthT = monthTotals(ops, cats, y, mo);
  const capital = totalCapital(accounts, cats, ops);
  const sr = savingsRate(monthT.income, monthT.expense);

  const stats = ui.h('div', { class: 'kai-grid kai-col-12 kai-mt kai-stats-4' });
  stats.appendChild(ui.stat({ label: 'Капитал', value: rubFromKopecks(capital), hint: 'на всех счетах' }));
  stats.appendChild(ui.stat({ label: 'Доход', value: rubFromKopecks(monthT.income), hint: 'за месяц' }));
  stats.appendChild(ui.stat({ label: 'Расход', value: rubFromKopecks(monthT.expense), hint: 'за месяц' }));
  stats.appendChild(ui.stat({ label: 'Сбережения', value: (sr == null ? '—' : Math.round(sr * 100) + '%'), hint: 'доля дохода' }));
  bodyEl.appendChild(stats);

  const actions = ui.h('div', { class: 'kai-row kai-mt' });
  actions.appendChild(ui.button('Записать операцию', { kind: 'primary', onClick: function () { openOpModal(null); } }));
  actions.appendChild(ui.button('Новый счёт', { kind: 'ghost', onClick: function () { openAccountModal(); } }));
  actions.appendChild(ui.button('Новая категория', { kind: 'ghost', onClick: function () { openCategoryModal(); } }));
  bodyEl.appendChild(actions);

  const accCard = ui.card({ title: 'Счета', subtitle: 'балансы', icon: 'wallet', class: 'kai-mt' });
  const active = accounts.filter(function (a) { return !a.archived; });
  if (active.length === 0) {
    accCard.appendChild(ui.h('div', { class: 'kai-hint', text: 'Счетов нет. Нажмите «Новый счёт».' }));
  } else {
    active.forEach(function (a) {
      const bal = balanceForAccount(a, byId, ops);
      const row = ui.h('div', { class: 'kai-kv' });
      row.appendChild(ui.h('div', { class: 'kai-kv-k', text: a.name + ' · ' + (ACCOUNT_KIND_NAMES[a.kind] || a.kind) }));
      row.appendChild(ui.h('div', { class: 'kai-kv-v', text: rubFromKopecks(bal) }));
      accCard.appendChild(row);
    });
  }
  bodyEl.appendChild(accCard);

  const brCard = ui.card({ title: 'Расходы по категориям', subtitle: 'за месяц', icon: 'wallet', class: 'kai-mt' });
  const br = spentByCategory(ops, cats, y, mo);
  if (br.length === 0) {
    brCard.appendChild(ui.h('div', { class: 'kai-hint', text: 'Пока нет расходов за месяц.' }));
  } else {
    const max = Math.max.apply(null, br.map(function (x) { return x.total; })) || 1;
    br.forEach(function (x) {
      const row = ui.h('div', { class: 'kai-mt' });
      const head = ui.h('div', { class: 'kai-row' });
      head.appendChild(ui.h('span', { text: x.name }));
      head.appendChild(ui.h('span', { class: 'kai-muted kai-ml-auto', text: rubFromKopecks(x.total) }));
      row.appendChild(head);
      row.appendChild(ui.bar({ value: x.total / max, height: 6 }));
      brCard.appendChild(row);
    });
  }
  bodyEl.appendChild(brCard);

  const opCard = ui.card({ title: 'Операции', subtitle: 'последние за месяц', icon: 'wallet', class: 'kai-mt' });
  const monthOps = operationsInMonth(ops, y, mo).slice();
  monthOps.sort(function (a, b) {
    if (a.date < b.date) return 1;
    if (a.date > b.date) return -1;
    return 0;
  });
  const recent = monthOps.slice(0, 20);
  if (recent.length === 0) {
    opCard.appendChild(ui.h('div', { class: 'kai-hint', text: 'Пока нет операций за месяц.' }));
  } else {
    recent.forEach(function (op) {
      const cat = byId[op.category];
      const sign = cat && cat.kind === 'income' ? '+' : '−';
      const acc = accounts.filter(function (a) { return a.id === op.account; })[0];
      const row = ui.h('div', { class: 'kai-kv' });
      row.appendChild(ui.h('div', { class: 'kai-kv-k', text: op.date + ' · ' + (cat ? cat.name : '—') + (acc ? ' · ' + acc.name : '') }));
      row.appendChild(ui.h('div', { class: 'kai-kv-v', text: sign + ' ' + rubFromKopecks(op.amount) }));
      opCard.appendChild(row);
    });
  }
  bodyEl.appendChild(opCard);
}

function openOpModal(editRec) {
  const ui = uiMod();
  if (!ui) return;
  let dataPromise = loadAll();
  let saveFn = null;

  ui.openModal({
    title: editRec ? 'Изменить операцию' : 'Новая операция',
    width: 560,
    content: function (body, close) {
      const state = {
        date: editRec ? editRec.date : currentDateStr(),
        account: editRec ? editRec.account : '',
        category: editRec ? editRec.category : '',
        amount: editRec ? rubFromKopecks(editRec.amount) : '',
        note: editRec ? editRec.note : ''
      };
      const errBox = ui.h('div', { class: 'kai-field-error' });
      body.appendChild(errBox);

      const dateInput = ui.h('input', { class: 'kai-input', type: 'text', value: state.date, placeholder: '2026-11-24' });
      const accSel = ui.h('select', { class: 'kai-input' });
      const catSel = ui.h('select', { class: 'kai-input' });
      const amtInput = ui.h('input', { class: 'kai-input', type: 'text', value: state.amount, placeholder: '1 234,56' });
      const noteInput = ui.h('input', { class: 'kai-input', type: 'text', value: state.note || '', placeholder: 'Необязательно' });

      body.appendChild(field(ui, 'Дата', dateInput));
      body.appendChild(field(ui, 'Счёт', accSel));
      body.appendChild(field(ui, 'Категория', catSel));
      body.appendChild(field(ui, 'Сумма', amtInput, 'Можно с копейками, например 1234,56'));
      body.appendChild(field(ui, 'Заметка', noteInput));

      dataPromise.then(function (data) {
        const active = data.accounts.filter(function (a) { return !a.archived; });
        if (active.length === 0) {
          accSel.appendChild(ui.h('option', { value: '', text: 'Сначала создайте счёт' }));
        } else {
          active.forEach(function (a) {
            const opt = ui.h('option', { value: a.id, text: a.name });
            if (a.id === state.account) opt.selected = true;
            accSel.appendChild(opt);
          });
        }
        const cats = data.cats.filter(function (c) { return !c.archived; });
        if (cats.length === 0) {
          catSel.appendChild(ui.h('option', { value: '', text: 'Сначала создайте категорию' }));
        } else {
          cats.forEach(function (c) {
            const opt = ui.h('option', { value: c.id, text: c.name + ' · ' + (CAT_KIND_NAMES[c.kind] || c.kind) });
            if (c.id === state.category) opt.selected = true;
            catSel.appendChild(opt);
          });
        }
      });

      saveFn = async function () {
        errBox.textContent = '';
        const amt = kopecksFromRub(amtInput.value);
        const payload = {
          date: String(dateInput.value || '').trim(),
          account: accSel.value,
          category: catSel.value,
          amount: amt,
          note: String(noteInput.value || '')
        };
        const r = editRec
          ? await updateOperation(editRec.id, payload)
          : await addOperation(payload);
        if (!r.ok) {
          errBox.textContent = (r.errors || []).join('; ');
          return false;
        }
        close();
        refreshSection();
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

async function updateOperation(id, payload) {
  const errs = validateOperation(payload);
  if (errs.length) return { ok: false, errors: errs };
  try {
    const storage = storageMod();
    const y = parseInt(String(payload.date).slice(0, 4), 10);
    const t = await storage.open(TABLE_OPS, y);
    t.update(id, {
      date: payload.date,
      account: payload.account,
      category: payload.category,
      amount: Math.round(Number(payload.amount)),
      note: payload.note ? String(payload.note).slice(0, MAX_NOTE) : ''
    });
    t.flush();
    return { ok: true };
  } catch (e) {
    return { ok: false, errors: [String(e && e.message || e)] };
  }
}

function openAccountModal() {
  const ui = uiMod();
  if (!ui) return;
  let saveFn = null;

  ui.openModal({
    title: 'Новый счёт',
    width: 520,
    content: function (body, close) {
      const errBox = ui.h('div', { class: 'kai-field-error' });
      body.appendChild(errBox);

      const nameInput = ui.h('input', { class: 'kai-input', type: 'text', placeholder: 'Например: Тинькофф' });
      const kindSel = ui.h('select', { class: 'kai-input' });
      ACCOUNT_KINDS.forEach(function (k) {
        kindSel.appendChild(ui.h('option', { value: k, text: ACCOUNT_KIND_NAMES[k] }));
      });
      const startInput = ui.h('input', { class: 'kai-input', type: 'text', value: '0', placeholder: '0' });
      const noteInput = ui.h('input', { class: 'kai-input', type: 'text', placeholder: 'Необязательно' });

      body.appendChild(field(ui, 'Название', nameInput));
      body.appendChild(field(ui, 'Тип', kindSel));
      body.appendChild(field(ui, 'Начальный остаток', startInput, 'Например: 15 000 или 15000,50'));
      body.appendChild(field(ui, 'Заметка', noteInput));

      saveFn = async function () {
        errBox.textContent = '';
        const start = kopecksFromRub(startInput.value);
        const payload = {
          name: nameInput.value,
          kind: kindSel.value,
          start: start == null ? 0 : start,
          note: noteInput.value
        };
        const r = await addAccount(payload);
        if (!r.ok) {
          errBox.textContent = (r.errors || []).join('; ');
          return false;
        }
        close();
        refreshSection();
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openCategoryModal() {
  const ui = uiMod();
  if (!ui) return;
  let saveFn = null;

  ui.openModal({
    title: 'Новая категория',
    width: 480,
    content: function (body, close) {
      const errBox = ui.h('div', { class: 'kai-field-error' });
      body.appendChild(errBox);

      const nameInput = ui.h('input', { class: 'kai-input', type: 'text', placeholder: 'Например: Кофе' });
      const kindSel = ui.h('select', { class: 'kai-input' });
      CAT_KINDS.forEach(function (k) {
        kindSel.appendChild(ui.h('option', { value: k, text: CAT_KIND_NAMES[k] }));
      });

      body.appendChild(field(ui, 'Название', nameInput));
      body.appendChild(field(ui, 'Тип', kindSel));

      saveFn = async function () {
        errBox.textContent = '';
        const payload = { name: nameInput.value, kind: kindSel.value };
        const r = await addCategory(payload);
        if (!r.ok) {
          errBox.textContent = (r.errors || []).join('; ');
          return false;
        }
        close();
        refreshSection();
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function refreshSection() {
  const views = mod('views');
  if (views && typeof views.openMain === 'function') {
    try { views.openMain('finance'); } catch (e) {}
  }
}

function register() {
  const views = mod('views');
  if (!views || typeof views.registerSection !== 'function') return;
  views.registerSection({
    id: 'finance',
    group: 'life',
    title: 'Финансы',
    icon: 'wallet',
    order: 40,
    render: function (body) { return renderFinance(body); }
  });
  registered = true;
}

function init(plugin) {
  ctx = plugin;
  try {
    defineAll();
  } catch (e) {
    lastRegisterError = String(e && e.message || e);
  }
  try {
    register();
  } catch (e) {
    lastRegisterError = String(e && e.message || e);
  }
  try {
    if (plugin && typeof plugin.addCommand === 'function') {
      plugin.addCommand({
        id: 'finance-selftest',
        name: 'Самотест финансов',
        callback: function () { openReport(); }
      });
    }
  } catch (e) {}
}

function dispose() {
  ctx = null;
  registered = false;
}

module.exports = {
  init: init,
  dispose: dispose,
  selfTest: selfTest,
  openReport: openReport,
  renderFinance: renderFinance,
  defineAll: defineAll,
  loadAll: loadAll,
  seedCategoriesIfEmpty: seedCategoriesIfEmpty,
  addAccount: addAccount,
  addCategory: addCategory,
  addOperation: addOperation,
  updateOperation: updateOperation,
  deleteOperation: deleteOperation,
  validateAccount: validateAccount,
  validateCategory: validateCategory,
  validateOperation: validateOperation,
  balanceForAccount: balanceForAccount,
  totalCapital: totalCapital,
  monthTotals: monthTotals,
  spentByCategory: spentByCategory,
  savingsRate: savingsRate,
  operationsInMonth: operationsInMonth,
  indexCats: indexCats,
  rubFromKopecks: rubFromKopecks,
  kopecksFromRub: kopecksFromRub,
  isDateOk: isDateOk,
  currentDateStr: currentDateStr,
  ACCOUNT_KINDS: ACCOUNT_KINDS,
  ACCOUNT_KIND_NAMES: ACCOUNT_KIND_NAMES,
  CAT_KINDS: CAT_KINDS,
  CAT_KIND_NAMES: CAT_KIND_NAMES,
  DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
  TABLES: {
    accounts: TABLE_ACCOUNTS,
    categories: TABLE_CATS,
    operations: TABLE_OPS
  }
};