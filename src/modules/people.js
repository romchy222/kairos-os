'use strict';
/* KAI-PATCH-91PEOPLE — модуль «Люди» для Kairos OS */

let plugin = null;
let storage = null;
let ui = null;
let views = null;
let bound = null;

const TABLE_CONTACTS = 'people.contacts';
const TABLE_INTERACTIONS = 'people.interactions';
const FOLDER_CONTACTS = '85 Люди/Контакты';
const FOLDER_INTERACTIONS = '85 Люди/Взаимодействия';
const CANONICAL_YEAR = 2000;
const MAX_NAME = 60;
const MAX_NOTE = 1000;
const MAX_INTERACTION_NOTE = 500;
const MAX_CONTACTS = 500;
const BIRTHDAY_WINDOW_DAYS = 30;
const STALE_DAYS = 60;

const KINDS = ['family', 'friend', 'work', 'mentor', 'other'];
const KIND_NAMES = { family: 'Семья', friend: 'Друг', work: 'Работа', mentor: 'Наставник', other: 'Другое' };
const KIND_ICONS = { family: 'heart', friend: 'users', work: 'briefcase', mentor: 'bulb', other: 'dot' };

const INTERACTION_KINDS = ['meet', 'call', 'msg', 'influence'];
const INTERACTION_NAMES = { meet: 'Встреча', call: 'Звонок', msg: 'Сообщение', influence: 'Влияние' };

const AVATAR_COLORS = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#84cc16'];

const CONTACT_COLUMNS = [
  { name: 'name', type: 'str', label: 'Имя', required: true, maxLen: MAX_NAME },
  { name: 'kind', type: 'enum', label: 'Тип связи', values: KINDS },
  { name: 'birthdate', type: 'date', label: 'Дата рождения' },
  { name: 'phone', type: 'str', label: 'Телефон', maxLen: 40 },
  { name: 'email', type: 'str', label: 'Email', maxLen: 120 },
  { name: 'social', type: 'str', label: 'Соцсеть', maxLen: 200 },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_NOTE },
  { name: 'archived', type: 'int', label: 'Архив', min: 0, max: 1 },
  { name: 'created', type: 'date', label: 'Создано' }
];

const INTERACTION_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'who', type: 'ref', label: 'Кто', required: true, ref: TABLE_CONTACTS, maxLen: 64 },
  { name: 'kind', type: 'enum', label: 'Тип', required: true, values: INTERACTION_KINDS },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_INTERACTION_NOTE }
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

function relativeDays(n) {
  const v = Number(n) || 0;
  if (v === 0) return 'сегодня';
  if (v === 1) return 'завтра';
  if (v === -1) return 'вчера';
  if (v > 1) return 'через ' + v + ' ' + plural(v, 'день', 'дня', 'дней');
  return Math.abs(v) + ' ' + plural(Math.abs(v), 'день', 'дня', 'дней') + ' назад';
}

/* ---------- аватар и инициалы ---------- */
function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0].slice(0, 1) + parts[1].slice(0, 1)).toUpperCase();
}

function avatarColor(name) {
  const s = String(name || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

/* ---------- возраст и дни рождения ---------- */
function ageOf(birthdate, today) {
  const p = parseDateStrLocal(birthdate);
  const t = parseDateStrLocal(today || currentDateStr());
  if (!p || !t) return null;
  let a = t.y - p.y;
  if (t.m < p.m || (t.m === p.m && t.d < p.d)) a--;
  return a < 0 ? null : a;
}

function daysToBirthday(birthdate, today) {
  const p = parseDateStrLocal(birthdate);
  const t = parseDateStrLocal(today || currentDateStr());
  if (!p || !t) return null;
  const todayDate = new Date(t.y, t.m - 1, t.d);
  let year = t.y;
  let bd = new Date(year, p.m - 1, p.d);
  if (bd.getMonth() !== p.m - 1) bd = new Date(year, p.m - 1, 28);
  let diff = Math.round((bd - todayDate) / 86400000);
  if (diff < 0) {
    year += 1;
    bd = new Date(year, p.m - 1, p.d);
    if (bd.getMonth() !== p.m - 1) bd = new Date(year, p.m - 1, 28);
    diff = Math.round((bd - todayDate) / 86400000);
  }
  return diff;
}

/* ---------- инициализация ---------- */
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
    storage.defineTable({ name: TABLE_CONTACTS, title: 'Люди', folder: FOLDER_CONTACTS, idPrefix: 'pc', version: 1, history: {}, columns: CONTACT_COLUMNS });
    storage.defineTable({ name: TABLE_INTERACTIONS, title: 'Взаимодействия', folder: FOLDER_INTERACTIONS, idPrefix: 'pi', version: 1, history: {}, columns: INTERACTION_COLUMNS });
  } catch (e) {
    console.warn('[Kairos/people] registerTables:', e);
  }
  try {
    if (storage && typeof storage.ensureFolder === 'function') {
      storage.ensureFolder(FOLDER_CONTACTS);
      storage.ensureFolder(FOLDER_INTERACTIONS);
    }
  } catch (e) {}
}

function registerUI() {
  if (!views || typeof views.registerSection !== 'function') return;
  try {
    views.registerSection({
      id: 'people',
      group: 'life',
      title: 'Люди',
      subtitle: 'Контакты и взаимодействия',
      icon: 'users',
      render: function (bodyEl) { return renderPeople(bodyEl); }
    });
  } catch (e) { console.warn('[Kairos/people] registerUI:', e); }
}

function registerCommand() {
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  try {
    plugin.addCommand({
      id: 'people-selftest',
      name: 'Самотест людей',
      callback: function () { selfTest().then(function (r) { openReport(r); }); }
    });
  } catch (e) {}
  try {
    plugin.addCommand({
      id: 'people-add',
      name: 'Добавить человека',
      callback: function () { openContactModal(null); }
    });
  } catch (e) {}
  try {
    plugin.addCommand({
      id: 'people-interaction',
      name: 'Добавить взаимодействие',
      callback: function () { openInteractionModal(null); }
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
  } catch (e) { console.warn('[Kairos/people] init:', e); }
  try { registerTables(); } catch (e) {}
  try { registerUI(); } catch (e) {}
  try { registerCommand(); } catch (e) {}
}

function dispose() {
  /* нет фоновых таймеров */
}

/* ---------- чтение контактов ---------- */
async function listContacts(includeArchived) {
  if (!storage) return [];
  let arr = [];
  try {
    const t = await storage.open(TABLE_CONTACTS, CANONICAL_YEAR);
    arr = t.all();
  } catch (e) { return []; }
  if (includeArchived) return arr.slice();
  return arr.filter(function (r) { return Number(r.archived) !== 1; });
}

async function getContact(id) {
  if (!storage || !id) return null;
  try {
    const t = await storage.open(TABLE_CONTACTS, CANONICAL_YEAR);
    return t.get(id) || null;
  } catch (e) { return null; }
}

async function countActiveContacts() {
  const list = await listContacts(false);
  return list.length;
}

async function findContactByName(name) {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  const all = await listContacts(true);
  for (let i = 0; i < all.length; i++) {
    if (String(all[i].name || '').trim().toLowerCase() === key) return all[i];
  }
  return null;
}

async function searchContacts(query, limit) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const all = await listContacts(false);
  const out = [];
  for (let i = 0; i < all.length; i++) {
    if (String(all[i].name || '').toLowerCase().indexOf(q) >= 0) out.push(all[i]);
    if (typeof limit === 'number' && limit > 0 && out.length >= limit) break;
  }
  return out;
}

function findByNameInList(list, name, skipId) {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (skipId && r.id === skipId) continue;
    if (String(r.name || '').trim().toLowerCase() === key) return r;
  }
  return null;
}

function compareNamesCi(a, b) {
  return String(a || '').toLowerCase().localeCompare(String(b || '').toLowerCase(), 'ru');
}

function nameOfContactInList(list, id) {
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return String(list[i].name || '');
  return '(удалён)';
}

/* ---------- валидация ---------- */
function validateContact(p) {
  const errors = [];
  const name = String(p.name || '').trim();
  if (!name) errors.push('Имя обязательно.');
  else if (name.length > MAX_NAME) errors.push('Имя длиннее ' + MAX_NAME + ' символов.');
  if (p.kind && KINDS.indexOf(p.kind) < 0) errors.push('Неизвестный тип связи.');
  if (p.birthdate) {
    if (!isValidDateLocal(p.birthdate)) errors.push('Дата рождения в неверном формате (ГГГГ-ММ-ДД).');
    else if (daysBetween(p.birthdate, currentDateStr()) < 0) errors.push('Дата рождения в будущем.');
  }
  if (p.phone && String(p.phone).length > 40) errors.push('Телефон длиннее 40 символов.');
  if (p.email) {
    const e = String(p.email);
    if (e.length > 120) errors.push('Email длиннее 120 символов.');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) errors.push('Email в неверном формате.');
  }
  if (p.social && String(p.social).length > 200) errors.push('Соцсеть длиннее 200 символов.');
  if (p.note && String(p.note).length > MAX_NOTE) errors.push('Заметка длиннее ' + MAX_NOTE + ' символов.');
  return errors;
}

function validateInteraction(p) {
  const errors = [];
  if (!p.date) errors.push('Дата обязательна.');
  else if (!isValidDateLocal(p.date)) errors.push('Дата в неверном формате (ГГГГ-ММ-ДД).');
  if (!p.who) errors.push('Человек обязателен.');
  if (!p.kind || INTERACTION_KINDS.indexOf(p.kind) < 0) errors.push('Неизвестный тип взаимодействия.');
  if (p.note && String(p.note).length > MAX_INTERACTION_NOTE) errors.push('Заметка длиннее ' + MAX_INTERACTION_NOTE + ' символов.');
  return errors;
}

/* ---------- запись контактов ---------- */
async function addContact(raw) {
  if (!storage) throw new Error('Хранилище недоступно.');
  const errors = validateContact(raw);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const all = await listContacts(true);
  if (findByNameInList(all, raw.name, null)) {
    const e = new Error('Имя «' + String(raw.name || '').trim() + '» уже есть в списке контактов.');
    e.errors = [e.message]; throw e;
  }
  const activeCount = all.filter(function (r) { return Number(r.archived) !== 1; }).length;
  if (activeCount >= MAX_CONTACTS && Number(raw.archived) !== 1) {
    const e = new Error('Достигнут предел ' + MAX_CONTACTS + ' активных контактов. Переведите кого-то в архив.');
    e.errors = [e.message]; throw e;
  }
  const t = await storage.open(TABLE_CONTACTS, CANONICAL_YEAR);
  return t.add({
    name: String(raw.name || '').trim(),
    kind: raw.kind || 'other',
    birthdate: raw.birthdate || '',
    phone: raw.phone || '',
    email: raw.email || '',
    social: raw.social || '',
    note: raw.note || '',
    archived: 0,
    created: currentDateStr()
  });
}

async function updateContact(id, patch) {
  if (!storage) throw new Error('Хранилище недоступно.');
  const errors = validateContact(patch);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const all = await listContacts(true);
  if (findByNameInList(all, patch.name, id)) {
    const e = new Error('Имя «' + String(patch.name || '').trim() + '» уже есть в списке контактов.');
    e.errors = [e.message]; throw e;
  }
  const t = await storage.open(TABLE_CONTACTS, CANONICAL_YEAR);
  return t.update(id, {
    name: String(patch.name || '').trim(),
    kind: patch.kind || 'other',
    birthdate: patch.birthdate || '',
    phone: patch.phone || '',
    email: patch.email || '',
    social: patch.social || '',
    note: patch.note || ''
  });
}

async function archiveContact(id) {
  if (!storage || !id) return false;
  const t = await storage.open(TABLE_CONTACTS, CANONICAL_YEAR);
  t.update(id, { archived: 1 });
  return true;
}

async function restoreContact(id) {
  if (!storage || !id) return false;
  const t = await storage.open(TABLE_CONTACTS, CANONICAL_YEAR);
  t.update(id, { archived: 0 });
  return true;
}

async function deleteContact(id) {
  if (!storage || !id) return false;
  const used = await countInteractionsForContact(id);
  if (used > 0) {
    const e = new Error('Используется в ' + used + ' взаимодействиях. Удаление невозможно, переведите в архив.');
    e.errors = [e.message]; throw e;
  }
  const t = await storage.open(TABLE_CONTACTS, CANONICAL_YEAR);
  t.remove(id);
  return true;
}

/* ---------- взаимодействия ---------- */
async function listInteractionsYear(year) {
  if (!storage) return [];
  try {
    const t = await storage.open(TABLE_INTERACTIONS, year);
    return t.all();
  } catch (e) { return []; }
}

async function listAllInteractions(limit) {
  if (!storage) return [];
  let years = [];
  try { years = await storage.listYears(TABLE_INTERACTIONS); } catch (e) { return []; }
  const all = [];
  for (let i = 0; i < years.length; i++) {
    let arr = [];
    try { arr = (await storage.open(TABLE_INTERACTIONS, years[i])).all(); } catch (e) { continue; }
    for (let j = 0; j < arr.length; j++) all.push(arr[j]);
  }
  all.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return String(b.id).localeCompare(String(a.id));
  });
  return (typeof limit === 'number' && limit > 0) ? all.slice(0, limit) : all;
}

async function listInteractionsRange(fromStr, toStr) {
  const y1 = Number(String(fromStr || '').slice(0, 4));
  const y2 = Number(String(toStr || '').slice(0, 4));
  if (!y1 || !y2 || y2 < y1) return [];
  const out = [];
  for (let y = y1; y <= y2; y++) {
    const arr = await listInteractionsYear(y);
    for (let i = 0; i < arr.length; i++) {
      if (arr[i].date >= fromStr && arr[i].date <= toStr) out.push(arr[i]);
    }
  }
  out.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return String(b.id).localeCompare(String(a.id));
  });
  return out;
}

async function interactionsForContact(contactId, limit) {
  if (!contactId) return [];
  const all = await listAllInteractions(0);
  const out = all.filter(function (r) { return r.who === contactId; });
  return (typeof limit === 'number' && limit > 0) ? out.slice(0, limit) : out;
}

async function countInteractionsForContact(contactId) {
  if (!contactId) return 0;
  const all = await listAllInteractions(0);
  let n = 0;
  for (let i = 0; i < all.length; i++) if (all[i].who === contactId) n++;
  return n;
}

async function lastInteractionFor(contactId) {
  if (!contactId) return null;
  const list = await interactionsForContact(contactId, 1);
  return list.length ? list[0] : null;
}

async function addInteraction(raw) {
  if (!storage) throw new Error('Хранилище недоступно.');
  const errors = validateInteraction(raw);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const c = await getContact(raw.who);
  if (!c) { const e = new Error('Человек не найден.'); e.errors = [e.message]; throw e; }
  const year = Number(String(raw.date).slice(0, 4)) || CANONICAL_YEAR;
  const t = await storage.open(TABLE_INTERACTIONS, year);
  return t.add({ date: String(raw.date), who: String(raw.who), kind: raw.kind || 'meet', note: raw.note || '' });
}

async function updateInteraction(id, oldDate, patch) {
  if (!storage) throw new Error('Хранилище недоступно.');
  const errors = validateInteraction(patch);
  if (errors.length) { const e = new Error(errors.join(' ')); e.errors = errors; throw e; }
  const c = await getContact(patch.who);
  if (!c) { const e = new Error('Человек не найден.'); e.errors = [e.message]; throw e; }
  const oldYear = Number(String(oldDate).slice(0, 4));
  const newYear = Number(String(patch.date).slice(0, 4));
  if (oldYear === newYear) {
    const t = await storage.open(TABLE_INTERACTIONS, newYear);
    return t.update(id, { date: patch.date, who: patch.who, kind: patch.kind, note: patch.note });
  }
  const tOld = await storage.open(TABLE_INTERACTIONS, oldYear);
  tOld.remove(id);
  const tNew = await storage.open(TABLE_INTERACTIONS, newYear);
  return tNew.add({ date: patch.date, who: patch.who, kind: patch.kind, note: patch.note });
}

async function deleteInteraction(id, dateStr) {
  if (!storage || !id) return false;
  const year = Number(String(dateStr).slice(0, 4));
  if (!year) return false;
  try {
    const t = await storage.open(TABLE_INTERACTIONS, year);
    t.remove(id);
    return true;
  } catch (e) { return false; }
}

/* ---------- дни рождения ---------- */
async function upcomingBirthdays(days) {
  const win = (typeof days === 'number' && days >= 0) ? days : BIRTHDAY_WINDOW_DAYS;
  const today = currentDateStr();
  const list = await listContacts(false);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!c.birthdate) continue;
    const d = daysToBirthday(c.birthdate, today);
    if (d === null) continue;
    if (d < 0 || d > win) continue;
    const age = ageOf(c.birthdate, today);
    out.push({ contact: c, days: d, age: age, nextAge: (age !== null ? age + 1 : null) });
  }
  out.sort(function (a, b) { return a.days - b.days; });
  return out;
}

/* ---------- формы ---------- */
function wrapField(label, input, full) {
  const w = ui.h('div', { class: 'kai-field' + (full ? ' kai-span-2' : '') });
  w.appendChild(ui.h('label', { class: 'kai-field-label', text: label }));
  w.appendChild(input);
  return w;
}

function fieldInput(label, value, type) {
  const inp = ui.h('input', { class: 'kai-input', type: type || 'text' });
  inp.value = value == null ? '' : String(value);
  return inp;
}

function fieldTextarea(label, value) {
  const ta = ui.h('textarea', { class: 'kai-textarea', rows: '3' });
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

function kvRow(k, v) {
  return ui.h('div', { class: 'kai-kv' },
    ui.h('div', { class: 'kai-kv-k', text: k }),
    ui.h('div', { class: 'kai-kv-v', text: v })
  );
}

/* ---------- модалки ---------- */
/* ---------- Рефлексии, где отмечен человек (журналы, поле person: id через запятую) ---------- */
const JOURNAL_TABLE = 'journals.entries';
const JOURNAL_KIND_NAMES = { day: 'День', week: 'Неделя', year: 'Год', stage: 'Этап' };

async function reflectionsForContact(contactId) {
  if (!storage || !contactId) return [];
  let years = [];
  try { years = await storage.listYears(JOURNAL_TABLE); } catch (e) { years = []; }
  const out = [];
  for (let i = 0; i < years.length; i++) {
    let t = null;
    try { t = await storage.open(JOURNAL_TABLE, years[i]); } catch (e) { t = null; }
    if (!t || typeof t.all !== 'function') continue;
    t.all().forEach(function (r) {
      const ids = String(r.person || '').split(',').map(function (x) { return x.trim(); });
      if (ids.indexOf(contactId) >= 0) out.push(r);
    });
  }
  out.sort(function (x, y) { return String(y.created || y.ref || '').localeCompare(String(x.created || x.ref || '')); });
  return out;
}

function reflectionSnippet(r) {
  for (let i = 1; i <= 20; i++) {
    const v = String(r['a' + i] || '').trim();
    if (v) return v.length > 160 ? v.slice(0, 159) + '…' : v;
  }
  return 'Без ответов';
}

function openContactCard(c) {
  if (!ui || typeof ui.openModal !== 'function' || !c) return;
  ui.openModal({
    title: String(c.name || 'Человек'),
    width: 560,
    content: function (body, close, api) {
      const head = ui.h('div', { class: 'kai-row' });
      head.appendChild(ui.h('div', { class: 'kai-avatar', style: { background: avatarColor(c.name), width: '56px', height: '56px', fontSize: '18px' }, text: initials(c.name) }));
      const age = c.birthdate ? ageOf(c.birthdate, currentDateStr()) : null;
      head.appendChild(ui.h('div', {},
        ui.h('div', { style: { fontSize: '18px', fontWeight: '600' }, text: String(c.name || '') }),
        ui.h('div', { class: 'kai-muted', text: (KIND_NAMES[c.kind] || 'Другое') + (age !== null ? ' · ' + age + ' ' + plural(age, 'год', 'года', 'лет') : '') })
      ));
      body.appendChild(head);

      const info = ui.h('div', { class: 'kai-mt' });
      info.appendChild(kvRow('Дата рождения', c.birthdate ? fmtDate(c.birthdate) : '—'));
      info.appendChild(kvRow('Телефон', c.phone || '—'));
      info.appendChild(kvRow('Email', c.email || '—'));
      info.appendChild(kvRow('Соцсеть', c.social || '—'));
      info.appendChild(kvRow('Создано', c.created ? fmtDate(c.created) : '—'));
      info.appendChild(kvRow('Статус', Number(c.archived) === 1 ? 'В архиве' : 'Активен'));
      body.appendChild(info);

      if (c.note) {
        body.appendChild(ui.h('div', { class: 'kai-mt' },
          ui.h('div', { class: 'kai-muted', style: { fontSize: '12px', marginBottom: '4px' }, text: 'Заметка' }),
          ui.h('div', { text: String(c.note) })
        ));
      }

      const refl = ui.h('div', { class: 'kai-mt' },
        ui.h('div', { class: 'kai-muted', style: { fontSize: '12px', marginBottom: '4px' }, text: 'Рефлексии, где отмечен' }));
      const reflList = ui.h('div', { class: 'kai-muted', text: 'Загрузка…' });
      refl.appendChild(reflList);
      body.appendChild(refl);
      reflectionsForContact(c.id).then(function (rows) {
        ui.clear(reflList);
        reflList.className = '';
        if (!rows.length) {
          reflList.className = 'kai-muted';
          reflList.textContent = 'Пока нет. Отметьте человека в рефлексии дня, недели, года или этапа.';
          return;
        }
        rows.slice(0, 30).forEach(function (r) {
          reflList.appendChild(ui.h('div', { class: 'kai-card', style: { padding: '8px 10px', marginTop: '6px' } },
            ui.h('div', { class: 'kai-muted', style: { fontSize: '12px' }, text: (JOURNAL_KIND_NAMES[r.kind] || 'Запись') + ' · ' + String(r.label || r.ref || '') }),
            ui.h('div', { text: reflectionSnippet(r) })
          ));
        });
        if (rows.length > 30) reflList.appendChild(ui.h('div', { class: 'kai-muted kai-mt', text: 'И ещё ' + (rows.length - 30) + '…' }));
      }).catch(function () { reflList.textContent = 'Не удалось загрузить рефлексии.'; });

      const acts = ui.h('div', { class: 'kai-row kai-mt' });
      acts.appendChild(ui.button('Изменить', { kind: 'secondary', onClick: function () { close(); openContactModal(c); } }));
      acts.appendChild(ui.button('Добавить взаимодействие', { kind: 'primary', onClick: function () { close(); openInteractionModal({ who: c.id }); } }));
      if (Number(c.archived) === 1) {
        acts.appendChild(ui.button('Вернуть', { kind: 'ghost', onClick: function () {
          restoreContact(c.id).then(function () { close(); refreshViews(); }).catch(function (e) { try { alert(e.message); } catch (er) {} });
        } }));
      } else {
        acts.appendChild(ui.button('В архив', { kind: 'ghost', onClick: function () {
          archiveContact(c.id).then(function () { close(); refreshViews(); }).catch(function (e) { try { alert(e.message); } catch (er) {} });
        } }));
      }
      body.appendChild(acts);
    },
    buttons: [{ label: 'Закрыть', kind: 'ghost' }]
  });
}

function openContactModal(existing) {
  if (!ui || typeof ui.openModal !== 'function') return;
  const isEdit = !!(existing && existing.id);
  let saveFn = null;
  ui.openModal({
    title: isEdit ? 'Изменить человека' : 'Новый человек',
    width: 680,
    content: function (body, close) {
      const nameInput = fieldInput('Имя', isEdit ? (existing.name || '') : '', 'text');
      const kindSelect = fieldSelect('Тип связи', KINDS, KIND_NAMES, isEdit ? existing.kind : 'friend');
      const birthInput = fieldInput('Дата рождения', isEdit ? (existing.birthdate || '') : '', 'date');
      const phoneInput = fieldInput('Телефон', isEdit ? (existing.phone || '') : '', 'text');
      const emailInput = fieldInput('Email', isEdit ? (existing.email || '') : '', 'text');
      const socialInput = fieldInput('Соцсеть', isEdit ? (existing.social || '') : '', 'text');
      const noteInput = fieldTextarea('Заметка', isEdit ? (existing.note || '') : '');

      const form = ui.h('div', { class: 'kai-form-grid' });
      form.appendChild(wrapField('Имя', nameInput));
      form.appendChild(wrapField('Тип связи', kindSelect));
      form.appendChild(wrapField('Дата рождения', birthInput));
      form.appendChild(wrapField('Телефон', phoneInput));
      form.appendChild(wrapField('Email', emailInput));
      form.appendChild(wrapField('Соцсеть', socialInput));
      form.appendChild(wrapField('Заметка', noteInput, true));
      body.appendChild(form);

      saveFn = async function () {
        const payload = {
          name: nameInput.value,
          kind: kindSelect.value,
          birthdate: birthInput.value,
          phone: phoneInput.value,
          email: emailInput.value,
          social: socialInput.value,
          note: noteInput.value
        };
        try {
          if (isEdit) await updateContact(existing.id, payload);
          else await addContact(payload);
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
      { label: isEdit ? 'Сохранить' : 'Добавить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openInteractionModal(existing) {
  if (!ui || typeof ui.openModal !== 'function') return;
  listContacts(false).then(function (list) {
    if (!list.length) {
      ui.openModal({
        title: 'Сначала добавьте человека',
        width: 420,
        content: function (body) {
          body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Взаимодействие привязывается к человеку. Сначала создайте карточку.' }));
        },
        buttons: [
          { label: 'Закрыть', kind: 'ghost' },
          { label: 'Добавить человека', kind: 'primary', onClick: function (close) { close(); openContactModal(null); } }
        ]
      });
      return;
    }
    openInteractionModalInner(existing, list);
  }).catch(function (e) { try { alert('Ошибка: ' + ((e && e.message) || e)); } catch (er) {} });
}

function openInteractionModalInner(existing, contacts) {
  const isEdit = !!(existing && existing.id);
  let saveFn = null;
  ui.openModal({
    title: isEdit ? 'Изменить взаимодействие' : 'Новое взаимодействие',
    width: 640,
    content: function (body, close) {
      const dateInput = fieldInput('Дата', isEdit ? existing.date : currentDateStr(), 'date');
      const whoSelect = ui.h('select', { class: 'kai-input' });
      const wantWho = (isEdit && existing.who) || (existing && existing.who) || null;
      contacts.forEach(function (c) {
        const o = ui.h('option', { value: c.id, text: String(c.name || '') });
        if (wantWho && c.id === wantWho) o.selected = true;
        whoSelect.appendChild(o);
      });
      const kindSelect = fieldSelect('Тип', INTERACTION_KINDS, INTERACTION_NAMES, isEdit ? existing.kind : 'meet');
      const noteInput = fieldTextarea('Заметка', isEdit ? (existing.note || '') : '');

      const form = ui.h('div', { class: 'kai-form-grid' });
      form.appendChild(wrapField('Дата', dateInput));
      form.appendChild(wrapField('Человек', whoSelect));
      form.appendChild(wrapField('Тип', kindSelect));
      form.appendChild(wrapField('Заметка', noteInput, true));
      body.appendChild(form);

      if (isEdit) {
        const delRow = ui.h('div', { class: 'kai-row kai-mt' });
        delRow.appendChild(ui.button('Удалить взаимодействие', { kind: 'danger', small: true, onClick: function () {
          if (!confirm('Удалить это взаимодействие?')) return;
          deleteInteraction(existing.id, existing.date).then(function () { close(); refreshViews(); }).catch(function (e) { try { alert(e.message); } catch (er) {} });
        } }));
        body.appendChild(delRow);
      }

      saveFn = async function () {
        const payload = { date: dateInput.value, who: whoSelect.value, kind: kindSelect.value, note: noteInput.value };
        try {
          if (isEdit) await updateInteraction(existing.id, existing.date, payload);
          else await addInteraction(payload);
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
      { label: isEdit ? 'Сохранить' : 'Добавить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openContactsTable() {
  if (!ui || typeof ui.openModal !== 'function') return;
  listContacts(true).then(function (list) {
    const sorted = list.slice().sort(function (a, b) { return compareNamesCi(a.name, b.name); });
    ui.openModal({
      title: 'Все контакты',
      width: 760,
      content: function (body, close) {
        if (!sorted.length) {
          body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Контактов нет.' }));
          return;
        }
        const tbl = ui.h('table', { class: 'kai-table' });
        const thead = ui.h('thead', {});
        const trh = ui.h('tr', {});
        ['Имя', 'Тип', 'ДР', 'Статус', ''].forEach(function (h) { trh.appendChild(ui.h('th', { text: h })); });
        thead.appendChild(trh);
        tbl.appendChild(thead);
        const tbody = ui.h('tbody', {});
        sorted.forEach(function (c) {
          const tr = ui.h('tr', {});
          tr.appendChild(ui.h('td', { text: String(c.name || '') }));
          tr.appendChild(ui.h('td', { text: KIND_NAMES[c.kind] || 'Другое' }));
          tr.appendChild(ui.h('td', { text: c.birthdate ? fmtDate(c.birthdate) : '—' }));
          tr.appendChild(ui.h('td', { text: Number(c.archived) === 1 ? 'Архив' : 'Активен' }));
          const td = ui.h('td', {});
          td.appendChild(ui.button('Открыть', { kind: 'ghost', small: true, onClick: function () { close(); openContactCard(c); } }));
          tr.appendChild(td);
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        body.appendChild(tbl);
      },
      buttons: [{ label: 'Закрыть', kind: 'ghost' }]
    });
  }).catch(function (e) { try { alert('Ошибка: ' + ((e && e.message) || e)); } catch (er) {} });
}

/* ---------- визуал ---------- */
function personTile(c, last) {
  const color = avatarColor(c.name);
  const age = c.birthdate ? ageOf(c.birthdate, currentDateStr()) : null;
  const metaParts = [KIND_NAMES[c.kind] || 'Другое'];
  if (age !== null) metaParts.push(age + ' ' + plural(age, 'год', 'года', 'лет'));

  const tile = ui.h('div', { class: 'kai-person', role: 'button', tabIndex: 0 });
  const head = ui.h('div', { class: 'kai-person-head' });
  head.appendChild(ui.h('div', { class: 'kai-avatar', style: { background: color }, text: initials(c.name) }));
  head.appendChild(ui.h('div', { style: { minWidth: '0', flex: '1 1 auto' } },
    ui.h('div', { class: 'kai-person-name', text: String(c.name || '') }),
    ui.h('div', { class: 'kai-person-meta', text: metaParts.join(' · ') })
  ));
  tile.appendChild(head);

  let foot = 'Не было взаимодействий';
  let footClass = 'kai-person-foot';
  if (last) {
    const d = daysBetween(last.date, currentDateStr());
    foot = 'Последнее: ' + relativeDays(-d);
    if (d > STALE_DAYS) footClass += ' is-stale';
  }
  tile.appendChild(ui.h('div', { class: footClass, text: foot }));

  tile.addEventListener('click', function () { openContactCard(c); });
  tile.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openContactCard(c); }
  });
  return tile;
}

async function renderPeople(bodyEl) {
  if (!bodyEl) return;
  if (!ui) {
    try { bodyEl.appendChild(document.createTextNode('UI недоступен')); } catch (e) {}
    return;
  }
  try { await renderPeopleInner(bodyEl); }
  catch (e) {
    console.warn('[Kairos/people] renderPeople:', e);
    bodyEl.appendChild(ui.card({ title: 'Ошибка раздела' }, ui.h('div', { class: 'kai-muted', text: String((e && e.message) || e) })));
  }
}

async function renderPeopleInner(bodyEl) {
  const active = await listContacts(false);
  const all = await listContacts(true);
  const archived = all.length - active.length;
  const now = currentDateStr();
  const monthAgo = addDaysLocal(now, -30) || now;
  const last30 = await listInteractionsRange(monthAgo, now);
  const upcoming = await upcomingBirthdays(BIRTHDAY_WINDOW_DAYS);

  const hero = ui.h('div', { class: 'kai-hero' },
    ui.h('div', { class: 'kai-hero-text' },
      ui.h('div', { class: 'kai-hero-title', text: 'Люди' }),
      ui.h('div', { class: 'kai-hero-sub', text: 'Контакты, дни рождения, встречи и влияния' }),
      ui.h('div', { class: 'kai-row kai-mt' },
        ui.chip('Активных: ' + active.length, { tone: 'ok', icon: 'users' }),
        ui.chip('За 30 дней: ' + last30.length, { tone: 'info', icon: 'sparkle' }),
        ui.chip('Ближайшие ДР: ' + upcoming.length, { tone: 'warn', icon: 'heart' })
      )
    )
  );
  bodyEl.appendChild(hero);

  const bCard = ui.card({
    title: 'Ближайшие дни рождения',
    subtitle: 'в течение ' + BIRTHDAY_WINDOW_DAYS + ' дней',
    icon: 'heart',
    class: 'kai-mt',
    actions: ui.button('Добавить человека', { kind: 'primary', small: true, onClick: function () { openContactModal(null); } })
  });
  if (!upcoming.length) {
    bCard.appendChild(ui.h('div', { class: 'kai-muted', text: 'На ближайшие ' + BIRTHDAY_WINDOW_DAYS + ' дней дней рождения нет. Заполните даты в карточках людей, и они появятся здесь.' }));
  } else {
    upcoming.slice(0, 8).forEach(function (u) {
      const row = ui.h('div', { class: 'kai-birth-row' });
      row.appendChild(ui.h('div', { class: 'kai-avatar', style: { background: avatarColor(u.contact.name), width: '34px', height: '34px', fontSize: '13px' }, text: initials(u.contact.name) }));
      row.appendChild(ui.h('div', { style: { flex: '1 1 auto', minWidth: '0' } },
        ui.h('div', { class: 'kai-birth-name', text: String(u.contact.name || '') }),
        ui.h('div', { class: 'kai-birth-meta', text: (KIND_NAMES[u.contact.kind] || 'Другое') + (u.nextAge !== null ? ' · исполнится ' + u.nextAge : '') })
      ));
      row.appendChild(ui.h('div', { class: 'kai-birth-meta', style: { flex: '0 0 auto', textAlign: 'right' }, text: relativeDays(u.days) }));
      row.addEventListener('click', function () { openContactCard(u.contact); });
      bCard.appendChild(row);
    });
  }
  bodyEl.appendChild(bCard);

  const allInter = await listAllInteractions(0);
  const lastByWho = {};
  for (let i = 0; i < allInter.length; i++) {
    const r = allInter[i];
    if (!lastByWho[r.who] || r.date > lastByWho[r.who].date) lastByWho[r.who] = r;
  }

  const peopleCard = ui.card({
    title: 'Все люди',
    subtitle: active.length ? (active.length + ' ' + plural(active.length, 'человек', 'человека', 'человек') + ' в записной книжке' + (archived ? ' · ' + archived + ' в архиве' : '')) : 'пока никого',
    icon: 'users',
    class: 'kai-mt',
    actions: ui.button('Все контакты', { kind: 'ghost', small: true, onClick: function () { openContactsTable(); } })
  });
  if (!active.length) {
    peopleCard.appendChild(ui.empty({
      icon: 'users',
      title: 'Пока никого',
      text: 'Добавьте людей, с которыми хотите поддерживать связь.',
      action: ui.button('Добавить человека', { kind: 'primary', onClick: function () { openContactModal(null); } })
    }));
  } else {
    const withLast = active.map(function (c) { return { c: c, last: lastByWho[c.id] || null }; });
    withLast.sort(function (a, b) {
      const ad = a.last ? a.last.date : '';
      const bd = b.last ? b.last.date : '';
      if (ad !== bd) return ad < bd ? -1 : 1;
      return compareNamesCi(a.c.name, b.c.name);
    });
    const grid = ui.h('div', { class: 'kai-people-grid' });
    const take = withLast.slice(0, 24);
    take.forEach(function (w) { grid.appendChild(personTile(w.c, w.last)); });
    peopleCard.appendChild(grid);
    if (withLast.length > take.length) {
      peopleCard.appendChild(ui.h('div', { class: 'kai-muted kai-mt', text: 'Показано ' + take.length + ' из ' + withLast.length + '. Откройте «Все контакты», чтобы увидеть весь список.' }));
    }
  }
  bodyEl.appendChild(peopleCard);

  const intCard = ui.card({
    title: 'Последние взаимодействия',
    subtitle: 'встречи, звонки, сообщения и влияния',
    icon: 'sparkle',
    class: 'kai-mt',
    actions: ui.button('Добавить', { kind: 'ghost', small: true, onClick: function () { openInteractionModal(null); } })
  });
  const recent = allInter.slice(0, 8);
  if (!recent.length) {
    intCard.appendChild(ui.h('div', { class: 'kai-muted', text: 'Записей нет. Добавьте человека, а затем отметьте первое взаимодействие.' }));
  } else {
    const tbl = ui.h('table', { class: 'kai-table' });
    const thead = ui.h('thead', {});
    const trh = ui.h('tr', {});
    ['Дата', 'Человек', 'Тип', 'Заметка', ''].forEach(function (h) { trh.appendChild(ui.h('th', { text: h })); });
    thead.appendChild(trh);
    tbl.appendChild(thead);
    const tbody = ui.h('tbody', {});
    recent.forEach(function (r) {
      const tr = ui.h('tr', {});
      tr.appendChild(ui.h('td', { text: fmtDate(r.date) }));
      tr.appendChild(ui.h('td', { text: nameOfContactInList(active, r.who) }));
      tr.appendChild(ui.h('td', { text: INTERACTION_NAMES[r.kind] || r.kind || '' }));
      tr.appendChild(ui.h('td', { text: String(r.note || '') }));
      const td = ui.h('td', {});
      td.appendChild(ui.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openInteractionModal(r); } }));
      tr.appendChild(td);
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    intCard.appendChild(tbl);
  }
  bodyEl.appendChild(intCard);

  bodyEl.appendChild(ui.h('div', {
    class: 'kai-muted kai-mt',
    style: { fontSize: '12px' },
    text: 'Данные о людях хранятся только в вашем хранилище. Ссылку на человека можно добавлять в рефлексию дня и в журналы.'
  }));
}

async function renderWidget(container) {
  if (!ui || !container) return;
  try {
    const active = await listContacts(false);
    if (!active.length) return;
    const allInter = await listAllInteractions(0);
    const lastByWho = {};
    for (let i = 0; i < allInter.length; i++) {
      const r = allInter[i];
      if (!lastByWho[r.who] || r.date > lastByWho[r.who].date) lastByWho[r.who] = r;
    }
    const stale = [];
    for (let i = 0; i < active.length; i++) {
      const c = active[i];
      const last = lastByWho[c.id] || null;
      const d = last ? daysBetween(last.date, currentDateStr()) : 9999;
      if (d >= STALE_DAYS) stale.push({ c: c, d: d, last: last });
    }
    stale.sort(function (a, b) { return b.d - a.d; });

    const card = ui.card({
      title: 'Давно не общался',
      subtitle: stale.length ? (stale.length + ' ' + plural(stale.length, 'человек', 'человека', 'человек') + ' ждут внимания') : 'все под контролем',
      icon: 'users',
      actions: ui.button('Все', { kind: 'ghost', small: true, onClick: function () { if (views && typeof views.openMain === 'function') views.openMain('people'); } })
    });
    if (!stale.length) {
      card.appendChild(ui.h('div', { class: 'kai-muted', text: 'Свежих контактов достаточно.' }));
    } else {
      stale.slice(0, 5).forEach(function (s) {
        const row = ui.h('div', { class: 'kai-birth-row' });
        row.appendChild(ui.h('div', { class: 'kai-avatar', style: { background: avatarColor(s.c.name), width: '28px', height: '28px', fontSize: '11px' }, text: initials(s.c.name) }));
        row.appendChild(ui.h('div', { style: { flex: '1 1 auto', minWidth: '0' }, text: String(s.c.name || '') }));
        row.appendChild(ui.h('div', { class: 'kai-birth-meta', style: { flex: '0 0 auto' }, text: s.last ? (s.d + ' ' + plural(s.d, 'день', 'дня', 'дней') + ' назад') : 'ни разу' }));
        row.addEventListener('click', function () { openContactCard(s.c); });
        card.appendChild(row);
      });
    }
    container.appendChild(card);
  } catch (e) {
    console.warn('[Kairos/people] renderWidget:', e);
  }
}

/* ---------- отчёт ---------- */
function openReport(r) {
  if (!ui || typeof ui.openModal !== 'function') return;
  const version = (bound && bound.manifest && bound.manifest.version) ? String(bound.manifest.version) : '—';
  const okCount = r.results.filter(function (x) { return x.ok; }).length;
  ui.openModal({
    title: 'Самотест людей · версия ' + version,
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

  await add('initials("Анна Петрова") = "АП"', function () { return initials('Анна Петрова') === 'АП'; });
  await add('initials("Анна") = "А"', function () { return initials('Анна') === 'А'; });
  await add('initials("") = "?"', function () { return initials('') === '?'; });
  await add('initials("  Иван   Петрович  ") = "ИП"', function () { return initials('  Иван   Петрович  ') === 'ИП'; });
  await add('avatarColor детерминирован', function () { return avatarColor('Анна Петрова') === avatarColor('Анна Петрова'); });
  await add('avatarColor из палитры', function () { return AVATAR_COLORS.indexOf(avatarColor('Тест')) >= 0; });
  await add('avatarColor разные имена разный цвет', function () { return avatarColor('Анна') !== avatarColor('Борис') || AVATAR_COLORS.length === 1; });

  await add('parseDateStrLocal валидна 2026-01-15', function () { return !!parseDateStrLocal('2026-01-15'); });
  await add('parseDateStrLocal невалидна 2026-13-01', function () { return parseDateStrLocal('2026-13-01') === null; });
  await add('parseDateStrLocal невалидна 2026-02-30', function () { return parseDateStrLocal('2026-02-30') === null; });
  await add('parseDateStrLocal невалидна abc', function () { return parseDateStrLocal('abc') === null; });
  await add('toDateStrLocal ↔ parseDateStrLocal', function () { return toDateStrLocal(new Date(2026, 10, 24)) === '2026-11-24'; });
  await add('daysBetween 01.01–01.01 = 0', function () { return daysBetween('2026-01-01', '2026-01-01') === 0; });
  await add('daysBetween 01.01–01.02 = 31', function () { return daysBetween('2026-01-01', '2026-02-01') === 31; });
  await add('addDaysLocal 31.01 + 1 = 01.02', function () { return addDaysLocal('2026-01-31', 1) === '2026-02-01'; });
  await add('addDaysLocal 01.03 − 1 = 28.02', function () { return addDaysLocal('2026-03-01', -1) === '2026-02-28'; });
  await add('fmtDate("2026-11-24") = "24.11.2026"', function () { return fmtDate('2026-11-24') === '24.11.2026'; });
  await add('plural 1 день', function () { return plural(1, 'день', 'дня', 'дней') === 'день'; });
  await add('plural 3 дня', function () { return plural(3, 'день', 'дня', 'дней') === 'дня'; });
  await add('plural 11 дней', function () { return plural(11, 'день', 'дня', 'дней') === 'дней'; });
  await add('plural 21 день', function () { return plural(21, 'день', 'дня', 'дней') === 'день'; });

  await add('ageOf 1990-05-15 на 2026-05-14 = 35', function () { return ageOf('1990-05-15', '2026-05-14') === 35; });
  await add('ageOf 1990-05-15 на 2026-05-15 = 36', function () { return ageOf('1990-05-15', '2026-05-15') === 36; });
  await add('ageOf будущая дата = null', function () { return ageOf('2000-01-01', '1999-12-31') === null; });
  await add('daysToBirthday 24.11 на 24.11 = 0', function () { return daysToBirthday('1990-11-24', '2026-11-24') === 0; });
  await add('daysToBirthday 25.11 на 24.11 = 1', function () { return daysToBirthday('1990-11-25', '2026-11-24') === 1; });
  await add('daysToBirthday 23.11 на 24.11 > 300', function () { return daysToBirthday('1990-11-23', '2026-11-24') > 300; });
  await add('daysToBirthday 29.02 в 2026 = 28.02', function () { return daysToBirthday('1992-02-29', '2026-02-01') === 27; });

  await add('relativeDays 0 = "сегодня"', function () { return relativeDays(0) === 'сегодня'; });
  await add('relativeDays −1 = "вчера"', function () { return relativeDays(-1) === 'вчера'; });
  await add('relativeDays −3 = "3 дня назад"', function () { return relativeDays(-3) === '3 дня назад'; });
  await add('relativeDays 2 = "через 2 дня"', function () { return relativeDays(2) === 'через 2 дня'; });

  await add('validateContact пустой объект — ошибка', function () { return validateContact({}).length > 0; });
  await add('validateContact имя и тип — пусто', function () { return validateContact({ name: 'Анна', kind: 'friend' }).length === 0; });
  await add('validateContact без kind — пусто', function () { return validateContact({ name: 'Анна' }).length === 0; });
  await add('validateContact плохой email — ошибка', function () { return validateContact({ name: 'Анна', email: 'плохо' }).length > 0; });
  await add('validateContact хороший email — пусто', function () { return validateContact({ name: 'Анна', email: 'a@b.ru' }).length === 0; });
  await add('validateContact будущая дата рождения — ошибка', function () { return validateContact({ name: 'Анна', birthdate: '2999-01-01' }).length > 0; });
  await add('validateContact длинное имя — ошибка', function () { return validateContact({ name: Array(62).join('а') }).length > 0; });
  await add('validateContact неизвестный kind — ошибка', function () { return validateContact({ name: 'Анна', kind: 'boss' }).length > 0; });

  await add('validateInteraction без даты — ошибка', function () { return validateInteraction({ who: 'x', kind: 'meet' }).length > 0; });
  await add('validateInteraction без who — ошибка', function () { return validateInteraction({ date: '2026-01-01', kind: 'meet' }).length > 0; });
  await add('validateInteraction полный — пусто', function () { return validateInteraction({ date: '2026-01-01', who: 'x', kind: 'meet' }).length === 0; });
  await add('validateInteraction плохой kind — ошибка', function () { return validateInteraction({ date: '2026-01-01', who: 'x', kind: 'kiss' }).length > 0; });

  await add('KINDS: 5 типов', function () { return KINDS.length === 5; });
  await add('INTERACTION_KINDS: 4 типа', function () { return INTERACTION_KINDS.length === 4; });
  await add('KIND_NAMES полны', function () { return KINDS.every(function (k) { return !!KIND_NAMES[k]; }); });
  await add('INTERACTION_NAMES полны', function () { return INTERACTION_KINDS.every(function (k) { return !!INTERACTION_NAMES[k]; }); });
  await add('MAX_CONTACTS = 500', function () { return MAX_CONTACTS === 500; });
  await add('BIRTHDAY_WINDOW_DAYS = 30', function () { return BIRTHDAY_WINDOW_DAYS === 30; });
  await add('STALE_DAYS = 60', function () { return STALE_DAYS === 60; });
  await add('TABLE_CONTACTS = people.contacts', function () { return TABLE_CONTACTS === 'people.contacts'; });
  await add('TABLE_INTERACTIONS = people.interactions', function () { return TABLE_INTERACTIONS === 'people.interactions'; });
  await add('CONTACT_COLUMNS: 9 столбцов', function () { return CONTACT_COLUMNS.length === 9; });
  await add('CONTACT_COLUMNS: name обязателен', function () {
    return CONTACT_COLUMNS.some(function (x) { return x.name === 'name' && x.required; });
  });
  await add('INTERACTION_COLUMNS: 4 столбца', function () { return INTERACTION_COLUMNS.length === 4; });
  await add('INTERACTION_COLUMNS: date/who/kind обязательны', function () {
    const need = ['date', 'who', 'kind'];
    return need.every(function (n) { return INTERACTION_COLUMNS.some(function (x) { return x.name === n && x.required; }); });
  });

  await add('nameOfContactInList находит по id', function () { return nameOfContactInList([{ id: 'a', name: 'Анна' }], 'a') === 'Анна'; });
  await add('nameOfContactInList без записи = "(удалён)"', function () { return nameOfContactInList([], 'нет') === '(удалён)'; });
  await add('findByNameInList без учёта регистра', function () { return !!findByNameInList([{ id: 'a', name: 'Анна' }], 'анна', null); });
  await add('findByNameInList skipId работает', function () { return findByNameInList([{ id: 'a', name: 'Анна' }], 'Анна', 'a') === null; });
  await add('compareNamesCi сортирует по-русски', function () { return compareNamesCi('Анна', 'Борис') < 0; });

  const passed = results.filter(function (r) { return r.ok; }).length;
  return { results: results, passed: passed, total: results.length };
}

module.exports = {
  reflectionsForContact: reflectionsForContact,
  init: init,
  dispose: dispose,
  selfTest: selfTest,
  openReport: openReport,
  renderPeople: renderPeople,
  renderWidget: renderWidget,
  currentDateStr: currentDateStr,
  listContacts: listContacts,
  listActiveContacts: function () { return listContacts(false); },
  getContact: getContact,
  findContactByName: findContactByName,
  searchContacts: searchContacts,
  addContact: addContact,
  updateContact: updateContact,
  archiveContact: archiveContact,
  restoreContact: restoreContact,
  deleteContact: deleteContact,
  countActiveContacts: countActiveContacts,
  addInteraction: addInteraction,
  updateInteraction: updateInteraction,
  deleteInteraction: deleteInteraction,
  listInteractionsYear: listInteractionsYear,
  listInteractionsRange: listInteractionsRange,
  interactionsForContact: interactionsForContact,
  lastInteractionFor: lastInteractionFor,
  listAllInteractions: listAllInteractions,
  countInteractionsForContact: countInteractionsForContact,
  upcomingBirthdays: upcomingBirthdays,
  ageOf: ageOf,
  daysToBirthday: daysToBirthday,
  initials: initials,
  avatarColor: avatarColor,
  relativeDays: relativeDays,
  validateContact: validateContact,
  validateInteraction: validateInteraction,
  KINDS: KINDS,
  KIND_NAMES: KIND_NAMES,
  INTERACTION_KINDS: INTERACTION_KINDS,
  INTERACTION_NAMES: INTERACTION_NAMES,
  TABLE_CONTACTS: TABLE_CONTACTS,
  TABLE_INTERACTIONS: TABLE_INTERACTIONS,
  MAX_CONTACTS: MAX_CONTACTS,
  BIRTHDAY_WINDOW_DAYS: BIRTHDAY_WINDOW_DAYS,
  STALE_DAYS: STALE_DAYS
};