'use strict';
// Kairos OS · health.js · здоровье: лекарства, курсы приёма, приёмы, болезни, анализы.
// PATCH: KAI-PATCH-90H

let bound = null;
let remindersTimer = null;
let remindersFirstTimer = null;
let lastReminderKey = '';

const PATCH_LABEL = 'KAI-PATCH-90H';

const FOLDER_MEDS = '58 Здоровье/Лекарства';
const FOLDER_COURSES = '58 Здоровье/Курсы';
const FOLDER_INTAKES = '58 Здоровье/Приёмы';
const FOLDER_ILL = '58 Здоровье/Болезни';
const FOLDER_TESTS = '58 Здоровье/Анализы';
const FOLDER_FILES = '58 Здоровье/Файлы';

const TABLE_MEDS = 'health.meds';
const TABLE_COURSES = 'health.courses';
const TABLE_INTAKES = 'health.intakes';
const TABLE_ILL = 'health.illnesses';
const TABLE_TESTS = 'health.tests';

const CANONICAL_YEAR = 2000;
const REMIND_EVERY_MS = 300000;
const REMIND_LOOKBACK_MIN = 120;
const REMIND_FIRST_DELAY_MS = 20000;
const MAX_NAME = 60;
const MAX_NOTE = 500;
const MAX_TEXT = 1000;

const MED_KINDS = ['drug', 'supplement', 'vitamin', 'other'];
const MED_KIND_NAMES = { drug: 'Лекарство', supplement: 'БАД', vitamin: 'Витамин', other: 'Другое' };
const MED_FORMS = ['pill', 'capsule', 'liquid', 'injection', 'other'];
const MED_FORM_NAMES = { pill: 'Таблетки', capsule: 'Капсулы', liquid: 'Жидкость', injection: 'Инъекции', other: 'Другое' };

const SCHEDULES = ['once_daily', 'twice_daily', 'thrice_daily', 'every_8h', 'every_12h', 'custom'];
const SCHEDULE_NAMES = {
  once_daily: '1 раз в день',
  twice_daily: '2 раза в день',
  thrice_daily: '3 раза в день',
  every_8h: 'Каждые 8 часов',
  every_12h: 'Каждые 12 часов',
  custom: 'Своё расписание'
};

const INTAKE_STATUSES = ['taken', 'missed', 'postponed'];
const INTAKE_STATUS_NAMES = { taken: 'Выпил', missed: 'Пропустил', postponed: 'Отложил' };

const SEVERITIES = ['mild', 'moderate', 'severe'];
const SEVERITY_NAMES = { mild: 'Легко', moderate: 'Средне', severe: 'Тяжело' };

const TEST_CATS = ['blood', 'urine', 'imaging', 'other'];
const TEST_CAT_NAMES = { blood: 'Кровь', urine: 'Моча', imaging: 'Инструментальное', other: 'Другое' };

const MED_COLUMNS = [
  { name: 'name', type: 'str', label: 'Название', required: true, maxLen: MAX_NAME },
  { name: 'kind', type: 'enum', label: 'Тип', required: true, values: MED_KINDS },
  { name: 'form', type: 'enum', label: 'Форма', required: true, values: MED_FORMS },
  { name: 'dosage', type: 'str', label: 'Дозировка', maxLen: 40 },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_NOTE },
  { name: 'archived', type: 'int', label: 'Архив', min: 0, max: 1 },
  { name: 'created', type: 'date', label: 'Создано' }
];

const COURSE_COLUMNS = [
  { name: 'med', type: 'ref', label: 'Лекарство', required: true, ref: TABLE_MEDS, maxLen: 64 },
  { name: 'start', type: 'date', label: 'Начало', required: true },
  { name: 'end', type: 'date', label: 'Окончание' },
  { name: 'schedule', type: 'enum', label: 'Расписание', required: true, values: SCHEDULES },
  { name: 'times', type: 'str', label: 'Время приёма', maxLen: 80 },
  { name: 'weekdays', type: 'str', label: 'Дни недели', maxLen: 20 },
  { name: 'dose', type: 'str', label: 'Доза', maxLen: 20 },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_NOTE },
  { name: 'active', type: 'int', label: 'Активен', min: 0, max: 1 }
];

const INTAKE_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'time', type: 'str', label: 'Время', maxLen: 5 },
  { name: 'course', type: 'ref', label: 'Курс', required: true, ref: TABLE_COURSES, maxLen: 64 },
  { name: 'status', type: 'enum', label: 'Статус', required: true, values: INTAKE_STATUSES },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 200 },
  { name: 'created', type: 'date', label: 'Создано' }
];

const ILL_COLUMNS = [
  { name: 'name', type: 'str', label: 'Название', required: true, maxLen: 100 },
  { name: 'start', type: 'date', label: 'Начало', required: true },
  { name: 'end', type: 'date', label: 'Окончание' },
  { name: 'severity', type: 'enum', label: 'Тяжесть', values: SEVERITIES },
  { name: 'symptoms', type: 'str', label: 'Симптомы', maxLen: MAX_TEXT },
  { name: 'treatment', type: 'str', label: 'Лечение', maxLen: MAX_TEXT },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_NOTE },
  { name: 'created', type: 'date', label: 'Создано' }
];

const TEST_COLUMNS = [
  { name: 'name', type: 'str', label: 'Название', required: true, maxLen: 100 },
  { name: 'category', type: 'enum', label: 'Категория', required: true, values: TEST_CATS },
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'result', type: 'str', label: 'Результат', maxLen: MAX_NOTE },
  { name: 'interpretation', type: 'str', label: 'Трактовка', maxLen: MAX_NOTE },
  { name: 'file', type: 'str', label: 'Файл', maxLen: 200 },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_NOTE },
  { name: 'created', type: 'date', label: 'Создано' }
];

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
function uiMod() { return mod('ui'); }
function viewsMod() { return mod('views'); }
function refreshViews() {
  const v = viewsMod();
  if (v && typeof v.refreshViews === 'function') v.refreshViews();
}
function notify(msg) {
  try {
    if (typeof obsidian !== 'undefined' && obsidian && typeof obsidian.Notice === 'function') new obsidian.Notice(msg);
  } catch (e) {}
}

function pad2(n) { return String(n).padStart(2, '0'); }

function parseDateStrLocal(s) {
  if (!s || typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}
function toDateStrLocal(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function isValidDateLocal(s) { return parseDateStrLocal(s) != null; }
function currentDateStr() { return toDateStrLocal(new Date()); }
function nowTimeStr() { const d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function fmtDate(s) {
  const d = parseDateStrLocal(s);
  if (!d) return s || '—';
  return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear();
}
function addDaysLocal(s, n) {
  const d = parseDateStrLocal(s);
  if (!d) return s;
  d.setDate(d.getDate() + n);
  return toDateStrLocal(d);
}
function daysBetween(a, b) {
  const da = parseDateStrLocal(a), db = parseDateStrLocal(b);
  if (!da || !db) return 0;
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}
function plural(n, one, few, many) {
  const a = Math.abs(Number(n) || 0) % 100;
  if (a >= 11 && a <= 19) return many;
  const b = a % 10;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}
function weekdayIndex(dateStr) {
  const d = parseDateStrLocal(dateStr);
  if (!d) return 0;
  const wd = d.getDay();
  return wd === 0 ? 7 : wd;
}

function isValidTime(s) {
  if (typeof s !== 'string') return false;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s.trim());
  return !!m;
}
function normalizeTime(s) {
  const t = String(s || '').trim();
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return pad2(h) + ':' + pad2(mi);
}
function parseTimes(s) {
  const out = [];
  String(s || '').split(/[,;]+/).forEach(function (part) {
    const t = normalizeTime(part);
    if (t && out.indexOf(t) < 0) out.push(t);
  });
  out.sort();
  return out;
}
function presetTimes(schedule) {
  if (schedule === 'once_daily') return ['08:00'];
  if (schedule === 'twice_daily') return ['08:00', '20:00'];
  if (schedule === 'thrice_daily') return ['08:00', '14:00', '20:00'];
  if (schedule === 'every_8h') return ['06:00', '14:00', '22:00'];
  if (schedule === 'every_12h') return ['08:00', '20:00'];
  return [];
}
function parseWeekdays(s) {
  const raw = String(s || '').trim();
  if (!raw) return [1, 2, 3, 4, 5, 6, 7];
  const out = [];
  raw.split(/[,;\s]+/).forEach(function (p) {
    const n = Number(p);
    if (n >= 1 && n <= 7 && out.indexOf(n) < 0) out.push(n);
  });
  out.sort(function (a, b) { return a - b; });
  return out.length ? out : [1, 2, 3, 4, 5, 6, 7];
}
function courseTimesOf(course) {
  const t = parseTimes(course && course.times);
  if (t.length) return t;
  return presetTimes(course && course.schedule);
}
function isCourseActiveOn(course, dateStr) {
  if (!course) return false;
  if (Number(course.active) === 0) return false;
  if (!isValidDateLocal(course.start)) return false;
  if (dateStr < course.start) return false;
  if (course.end && isValidDateLocal(course.end) && dateStr > course.end) return false;
  const wd = weekdayIndex(dateStr);
  const days = parseWeekdays(course.weekdays);
  return days.indexOf(wd) >= 0;
}
function dosesForDate(courses, dateStr) {
  const out = [];
  (courses || []).forEach(function (c) {
    if (!isCourseActiveOn(c, dateStr)) return;
    courseTimesOf(c).forEach(function (t) {
      out.push({ courseId: c.id, medId: c.med, time: t });
    });
  });
  out.sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; });
  return out;
}
function findIntake(intakes, courseId, dateStr, timeStr) {
  const list = intakes || [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (String(r.course) === String(courseId) && r.date === dateStr && String(r.time || '') === String(timeStr || '')) return r;
  }
  return null;
}
function timeToMinutes(t) {
  if (!isValidTime(t)) return -1;
  const parts = t.split(':');
  return Number(parts[0]) * 60 + Number(parts[1]);
}
function dueDoses(courses, intakes, dateStr, nowTime, lookbackMin) {
  const lb = Number(lookbackMin) || 0;
  const nm = timeToMinutes(nowTime);
  const out = [];
  dosesForDate(courses, dateStr).forEach(function (d) {
    const rec = findIntake(intakes, d.courseId, dateStr, d.time);
    if (rec) return;
    const dm = timeToMinutes(d.time);
    if (dm < 0 || nm < 0) return;
    if (nm < dm) return;
    if (nm - dm > lb) return;
    out.push(d);
  });
  return out;
}
function courseDaysTotal(course) {
  if (!course || !isValidDateLocal(course.start)) return 0;
  if (!course.end || !isValidDateLocal(course.end)) return 0;
  return daysBetween(course.start, course.end) + 1;
}
function courseDaysPassed(course, dateStr) {
  if (!course || !isValidDateLocal(course.start)) return 0;
  const d = daysBetween(course.start, dateStr) + 1;
  if (d < 0) return 0;
  return d;
}
function courseProgress(course, dateStr) {
  const total = courseDaysTotal(course);
  if (total <= 0) return isCourseActiveOn(course, dateStr) ? 1 : 0;
  const passed = courseDaysPassed(course, dateStr);
  if (passed <= 0) return 0;
  if (passed >= total) return 1;
  return passed / total;
}
function isCourseOpenEnded(course) {
  return !!course && (!course.end || !isValidDateLocal(course.end));
}
function adherence(courses, intakes, endDateStr, days) {
  const n = Math.max(0, Number(days) || 0);
  let planned = 0, taken = 0;
  for (let i = 0; i < n; i++) {
    const d = addDaysLocal(endDateStr, -i);
    const doses = dosesForDate(courses, d);
    planned += doses.length;
    doses.forEach(function (x) {
      const rec = findIntake(intakes, x.courseId, d, x.time);
      if (rec && rec.status === 'taken') taken++;
    });
  }
  if (planned === 0) return null;
  return taken / planned;
}

function validateMed(spec) {
  const e = [];
  const s = spec || {};
  const name = String(s.name || '').trim();
  if (!name) e.push('Название: обязательное поле');
  else if (name.length > MAX_NAME) e.push('Название: не длиннее ' + MAX_NAME + ' символов');
  if (MED_KINDS.indexOf(s.kind) < 0) e.push('Тип: одно из ' + MED_KINDS.join(', '));
  if (MED_FORMS.indexOf(s.form) < 0) e.push('Форма: одно из ' + MED_FORMS.join(', '));
  if (String(s.dosage || '').length > 40) e.push('Дозировка: не длиннее 40 символов');
  if (String(s.note || '').length > MAX_NOTE) e.push('Заметка: не длиннее ' + MAX_NOTE + ' символов');
  return e;
}
function validateCourse(spec, medExists) {
  const e = [];
  const s = spec || {};
  if (!String(s.med || '').trim()) e.push('Лекарство: обязательное поле');
  else if (!medExists) e.push('Лекарство: не найдено в справочнике');
  if (!isValidDateLocal(s.start)) e.push('Начало: укажите дату в формате ГГГГ-ММ-ДД');
  if (s.end && !isValidDateLocal(s.end)) e.push('Окончание: дата в формате ГГГГ-ММ-ДД');
  if (s.end && isValidDateLocal(s.end) && isValidDateLocal(s.start) && s.end < s.start) e.push('Окончание: не может быть раньше начала');
  if (SCHEDULES.indexOf(s.schedule) < 0) e.push('Расписание: одно из ' + SCHEDULES.join(', '));
  const times = parseTimes(s.times);
  if (s.schedule === 'custom' && !times.length) e.push('Время приёма: для своего расписания укажите хотя бы одно время');
  if (String(s.times || '').length > 80) e.push('Время приёма: не длиннее 80 символов');
  const rawWd = String(s.weekdays || '').trim();
  if (rawWd) {
    const ok = rawWd.split(/[,;\s]+/).every(function (p) { const n = Number(p); return n >= 1 && n <= 7; });
    if (!ok) e.push('Дни недели: числа от 1 (пн) до 7 (вс) через запятую');
  }
  if (String(s.dose || '').length > 20) e.push('Доза: не длиннее 20 символов');
  if (String(s.note || '').length > MAX_NOTE) e.push('Заметка: не длиннее ' + MAX_NOTE + ' символов');
  return e;
}
function validateIntake(spec) {
  const e = [];
  const s = spec || {};
  if (!isValidDateLocal(s.date)) e.push('Дата: укажите дату в формате ГГГГ-ММ-ДД');
  if (!String(s.course || '').trim()) e.push('Курс: обязательное поле');
  if (INTAKE_STATUSES.indexOf(s.status) < 0) e.push('Статус: одно из ' + INTAKE_STATUSES.join(', '));
  if (s.time && !isValidTime(s.time)) e.push('Время: формат ЧЧ:ММ');
  if (String(s.note || '').length > 200) e.push('Заметка: не длиннее 200 символов');
  return e;
}
function validateIllness(spec) {
  const e = [];
  const s = spec || {};
  const name = String(s.name || '').trim();
  if (!name) e.push('Название: обязательное поле');
  else if (name.length > 100) e.push('Название: не длиннее 100 символов');
  if (!isValidDateLocal(s.start)) e.push('Начало: укажите дату в формате ГГГГ-ММ-ДД');
  if (s.end && !isValidDateLocal(s.end)) e.push('Окончание: дата в формате ГГГГ-ММ-ДД');
  if (s.end && isValidDateLocal(s.end) && isValidDateLocal(s.start) && s.end < s.start) e.push('Окончание: не может быть раньше начала');
  if (s.severity && SEVERITIES.indexOf(s.severity) < 0) e.push('Тяжесть: одно из ' + SEVERITIES.join(', '));
  if (String(s.symptoms || '').length > MAX_TEXT) e.push('Симптомы: не длиннее ' + MAX_TEXT + ' символов');
  if (String(s.treatment || '').length > MAX_TEXT) e.push('Лечение: не длиннее ' + MAX_TEXT + ' символов');
  if (String(s.note || '').length > MAX_NOTE) e.push('Заметка: не длиннее ' + MAX_NOTE + ' символов');
  return e;
}
function validateTest(spec) {
  const e = [];
  const s = spec || {};
  const name = String(s.name || '').trim();
  if (!name) e.push('Название: обязательное поле');
  else if (name.length > 100) e.push('Название: не длиннее 100 символов');
  if (TEST_CATS.indexOf(s.category) < 0) e.push('Категория: одно из ' + TEST_CATS.join(', '));
  if (!isValidDateLocal(s.date)) e.push('Дата: укажите дату в формате ГГГГ-ММ-ДД');
  if (String(s.result || '').length > MAX_NOTE) e.push('Результат: не длиннее ' + MAX_NOTE + ' символов');
  if (String(s.interpretation || '').length > MAX_NOTE) e.push('Трактовка: не длиннее ' + MAX_NOTE + ' символов');
  if (String(s.file || '').length > 200) e.push('Файл: не длиннее 200 символов');
  if (String(s.note || '').length > MAX_NOTE) e.push('Заметка: не длиннее ' + MAX_NOTE + ' символов');
  return e;
}

function registerTables() {
  const S = storage();
  if (!S) return;
  S.defineTable({ name: TABLE_MEDS, title: 'Лекарства', folder: FOLDER_MEDS, idPrefix: 'hm', version: 1, history: {}, columns: MED_COLUMNS });
  S.defineTable({ name: TABLE_COURSES, title: 'Курсы приёма', folder: FOLDER_COURSES, idPrefix: 'hc', version: 1, history: {}, columns: COURSE_COLUMNS });
  S.defineTable({ name: TABLE_INTAKES, title: 'Приёмы', folder: FOLDER_INTAKES, idPrefix: 'hi', version: 1, history: {}, columns: INTAKE_COLUMNS });
  S.defineTable({ name: TABLE_ILL, title: 'Болезни', folder: FOLDER_ILL, idPrefix: 'hl', version: 1, history: {}, columns: ILL_COLUMNS });
  S.defineTable({ name: TABLE_TESTS, title: 'Анализы и исследования', folder: FOLDER_TESTS, idPrefix: 'ht', version: 1, history: {}, columns: TEST_COLUMNS });
}

async function openMeds() {
  const S = storage();
  if (!S) return null;
  try { return await S.open(TABLE_MEDS, CANONICAL_YEAR); } catch (e) { return null; }
}
async function openCourses() {
  const S = storage();
  if (!S) return null;
  try { return await S.open(TABLE_COURSES, CANONICAL_YEAR); } catch (e) { return null; }
}
async function openIntakes(year) {
  const S = storage();
  if (!S) return null;
  try { return await S.open(TABLE_INTAKES, year); } catch (e) { return null; }
}
async function openIllnesses() {
  const S = storage();
  if (!S) return null;
  try { return await S.open(TABLE_ILL, CANONICAL_YEAR); } catch (e) { return null; }
}
async function openTests(year) {
  const S = storage();
  if (!S) return null;
  try { return await S.open(TABLE_TESTS, year); } catch (e) { return null; }
}

async function listMeds(includeArchived) {
  const t = await openMeds();
  if (!t) return [];
  return (t.all() || []).filter(function (r) { return includeArchived || Number(r.archived) !== 1; });
}
async function listCourses() {
  const t = await openCourses();
  if (!t) return [];
  return t.all() || [];
}
async function listIllnesses() {
  const t = await openIllnesses();
  if (!t) return [];
  return t.all() || [];
}
async function listTestsAll() {
  const S = storage();
  if (!S) return [];
  let years = [];
  try { years = (typeof S.listYears === 'function') ? await S.listYears(TABLE_TESTS) : []; } catch (e) { years = []; }
  const out = [];
  for (let i = 0; i < years.length; i++) {
    const t = await openTests(years[i]);
    if (!t) continue;
    (t.all() || []).forEach(function (r) { out.push(r); });
  }
  out.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  return out;
}
async function listIntakesYear(year) {
  const t = await openIntakes(year);
  if (!t) return [];
  return t.all() || [];
}
async function listIntakesRange(fromDate, toDate) {
  const out = [];
  const y1 = Number(String(fromDate).slice(0, 4));
  const y2 = Number(String(toDate).slice(0, 4));
  for (let y = y1; y <= y2; y++) {
    const rows = await listIntakesYear(y);
    rows.forEach(function (r) {
      if (r.date >= fromDate && r.date <= toDate) out.push(r);
    });
  }
  return out;
}

async function addMed(spec) {
  const errs = validateMed(spec);
  if (errs.length) return { ok: false, errors: errs };
  const t = await openMeds();
  if (!t) return { ok: false, errors: ['Таблица лекарств недоступна'] };
  try {
    const saved = await t.add({
      name: String(spec.name).trim(),
      kind: spec.kind,
      form: spec.form,
      dosage: String(spec.dosage || '').trim(),
      note: String(spec.note || '').trim(),
      archived: 0,
      created: currentDateStr()
    });
    refreshViews();
    return { ok: true, errors: [], record: saved };
  } catch (e) {
    return { ok: false, errors: [e && e.message ? e.message : String(e)] };
  }
}
async function updateMed(id, spec) {
  const errs = validateMed(spec);
  if (errs.length) return { ok: false, errors: errs };
  const t = await openMeds();
  if (!t) return { ok: false, errors: ['Таблица лекарств недоступна'] };
  const cur = (t.all() || []).find(function (r) { return r.id === id; });
  if (!cur) return { ok: false, errors: ['Лекарство не найдено'] };
  try {
    const saved = await t.update(id, {
      name: String(spec.name).trim(),
      kind: spec.kind,
      form: spec.form,
      dosage: String(spec.dosage || '').trim(),
      note: String(spec.note || '').trim(),
      archived: Number(cur.archived) || 0,
      created: cur.created || ''
    });
    refreshViews();
    return { ok: true, errors: [], record: saved };
  } catch (e) {
    return { ok: false, errors: [e && e.message ? e.message : String(e)] };
  }
}
async function setMedArchived(id, value) {
  const t = await openMeds();
  if (!t) return { ok: false, errors: ['Таблица лекарств недоступна'] };
  const cur = (t.all() || []).find(function (r) { return r.id === id; });
  if (!cur) return { ok: false, errors: ['Лекарство не найдено'] };
  try {
    const saved = await t.update(id, {
      name: cur.name, kind: cur.kind, form: cur.form, dosage: cur.dosage || '',
      note: cur.note || '', archived: value ? 1 : 0, created: cur.created || ''
    });
    refreshViews();
    return { ok: true, errors: [], record: saved };
  } catch (e) {
    return { ok: false, errors: [e && e.message ? e.message : String(e)] };
  }
}
async function archiveMed(id) { return setMedArchived(id, 1); }
async function restoreMed(id) { return setMedArchived(id, 0); }
async function deleteMed(id) {
  const t = await openMeds();
  if (!t) return { ok: false, errors: ['Таблица лекарств недоступна'] };
  const cur = (t.all() || []).find(function (r) { return r.id === id; });
  if (!cur) return { ok: false, errors: ['Лекарство не найдено'] };
  const courses = await listCourses();
  const used = courses.filter(function (c) { return String(c.med) === String(id); }).length;
  if (used > 0) return { ok: false, errors: ['Используется в ' + used + ' ' + plural(used, 'курсе', 'курсах', 'курсах') + '. Удаление невозможно, переведите в архив.'] };
  try { await t.remove(id); refreshViews(); return { ok: true, errors: [] }; }
  catch (e) { return { ok: false, errors: [e && e.message ? e.message : String(e)] }; }
}

async function addCourse(spec) {
  const meds = await listMeds(true);
  const medExists = meds.some(function (m) { return m.id === String(spec.med); });
  const errs = validateCourse(spec, medExists);
  if (errs.length) return { ok: false, errors: errs };
  const t = await openCourses();
  if (!t) return { ok: false, errors: ['Таблица курсов недоступна'] };
  const times = parseTimes(spec.times);
  const finalTimes = times.length ? times.join(', ') : presetTimes(spec.schedule).join(', ');
  try {
    const saved = await t.add({
      med: String(spec.med),
      start: String(spec.start),
      end: spec.end ? String(spec.end) : '',
      schedule: spec.schedule,
      times: finalTimes,
      weekdays: String(spec.weekdays || '').trim(),
      dose: String(spec.dose || '').trim(),
      note: String(spec.note || '').trim(),
      active: 1
    });
    refreshViews();
    return { ok: true, errors: [], record: saved };
  } catch (e) {
    return { ok: false, errors: [e && e.message ? e.message : String(e)] };
  }
}
async function updateCourse(id, spec) {
  const meds = await listMeds(true);
  const medExists = meds.some(function (m) { return m.id === String(spec.med); });
  const errs = validateCourse(spec, medExists);
  if (errs.length) return { ok: false, errors: errs };
  const t = await openCourses();
  if (!t) return { ok: false, errors: ['Таблица курсов недоступна'] };
  const cur = (t.all() || []).find(function (r) { return r.id === id; });
  if (!cur) return { ok: false, errors: ['Курс не найден'] };
  const times = parseTimes(spec.times);
  const finalTimes = times.length ? times.join(', ') : presetTimes(spec.schedule).join(', ');
  try {
    const saved = await t.update(id, {
      med: String(spec.med),
      start: String(spec.start),
      end: spec.end ? String(spec.end) : '',
      schedule: spec.schedule,
      times: finalTimes,
      weekdays: String(spec.weekdays || '').trim(),
      dose: String(spec.dose || '').trim(),
      note: String(spec.note || '').trim(),
      active: (spec.active === 0 || spec.active === '0') ? 0 : 1
    });
    refreshViews();
    return { ok: true, errors: [], record: saved };
  } catch (e) {
    return { ok: false, errors: [e && e.message ? e.message : String(e)] };
  }
}
async function deleteCourse(id) {
  const t = await openCourses();
  if (!t) return { ok: false, errors: ['Таблица курсов недоступна'] };
  const cur = (t.all() || []).find(function (r) { return r.id === id; });
  if (!cur) return { ok: false, errors: ['Курс не найден'] };
  try { await t.remove(id); refreshViews(); return { ok: true, errors: [] }; }
  catch (e) { return { ok: false, errors: [e && e.message ? e.message : String(e)] }; }
}

async function markIntake(courseId, dateStr, timeStr, status, note) {
  const errs = validateIntake({ date: dateStr, course: courseId, status: status, time: timeStr, note: note });
  if (errs.length) return { ok: false, errors: errs };
  const year = Number(String(dateStr).slice(0, 4));
  const t = await openIntakes(year);
  if (!t) return { ok: false, errors: ['Таблица приёмов недоступна'] };
  const ex = findIntake(t.all() || [], courseId, dateStr, timeStr);
  try {
    if (ex) {
      const saved = await t.update(ex.id, {
        date: ex.date, time: ex.time || '', course: ex.course, status: status,
        note: String(note || '').slice(0, 200), created: ex.created || ''
      });
      refreshViews();
      return { ok: true, errors: [], record: saved, updated: true };
    }
    const saved = await t.add({
      date: dateStr, time: String(timeStr || ''), course: courseId,
      status: status, note: String(note || '').slice(0, 200), created: currentDateStr()
    });
    refreshViews();
    return { ok: true, errors: [], record: saved, updated: false };
  } catch (e) {
    return { ok: false, errors: [e && e.message ? e.message : String(e)] };
  }
}
async function clearIntake(courseId, dateStr, timeStr) {
  const year = Number(String(dateStr).slice(0, 4));
  const t = await openIntakes(year);
  if (!t) return { ok: false, errors: ['Таблица приёмов недоступна'] };
  const ex = findIntake(t.all() || [], courseId, dateStr, timeStr);
  if (!ex) return { ok: false, errors: ['Отметка не найдена'] };
  try { await t.remove(ex.id); refreshViews(); return { ok: true, errors: [] }; }
  catch (e) { return { ok: false, errors: [e && e.message ? e.message : String(e)] }; }
}

async function addIllness(spec) {
  const errs = validateIllness(spec);
  if (errs.length) return { ok: false, errors: errs };
  const t = await openIllnesses();
  if (!t) return { ok: false, errors: ['Таблица болезней недоступна'] };
  try {
    const saved = await t.add({
      name: String(spec.name).trim(),
      start: String(spec.start),
      end: spec.end ? String(spec.end) : '',
      severity: spec.severity || '',
      symptoms: String(spec.symptoms || '').trim(),
      treatment: String(spec.treatment || '').trim(),
      note: String(spec.note || '').trim(),
      created: currentDateStr()
    });
    refreshViews();
    return { ok: true, errors: [], record: saved };
  } catch (e) {
    return { ok: false, errors: [e && e.message ? e.message : String(e)] };
  }
}
async function updateIllness(id, spec) {
  const errs = validateIllness(spec);
  if (errs.length) return { ok: false, errors: errs };
  const t = await openIllnesses();
  if (!t) return { ok: false, errors: ['Таблица болезней недоступна'] };
  const cur = (t.all() || []).find(function (r) { return r.id === id; });
  if (!cur) return { ok: false, errors: ['Болезнь не найдена'] };
  try {
    const saved = await t.update(id, {
      name: String(spec.name).trim(),
      start: String(spec.start),
      end: spec.end ? String(spec.end) : '',
      severity: spec.severity || '',
      symptoms: String(spec.symptoms || '').trim(),
      treatment: String(spec.treatment || '').trim(),
      note: String(spec.note || '').trim(),
      created: cur.created || ''
    });
    refreshViews();
    return { ok: true, errors: [], record: saved };
  } catch (e) {
    return { ok: false, errors: [e && e.message ? e.message : String(e)] };
  }
}
async function deleteIllness(id) {
  const t = await openIllnesses();
  if (!t) return { ok: false, errors: ['Таблица болезней недоступна'] };
  const cur = (t.all() || []).find(function (r) { return r.id === id; });
  if (!cur) return { ok: false, errors: ['Болезнь не найдена'] };
  try { await t.remove(id); refreshViews(); return { ok: true, errors: [] }; }
  catch (e) { return { ok: false, errors: [e && e.message ? e.message : String(e)] }; }
}

async function addTest(spec) {
  const errs = validateTest(spec);
  if (errs.length) return { ok: false, errors: errs };
  const year = Number(String(spec.date).slice(0, 4));
  const t = await openTests(year);
  if (!t) return { ok: false, errors: ['Таблица анализов недоступна'] };
  try {
    const saved = await t.add({
      name: String(spec.name).trim(),
      category: spec.category,
      date: String(spec.date),
      result: String(spec.result || '').trim(),
      interpretation: String(spec.interpretation || '').trim(),
      file: String(spec.file || '').trim(),
      note: String(spec.note || '').trim(),
      created: currentDateStr()
    });
    refreshViews();
    return { ok: true, errors: [], record: saved };
  } catch (e) {
    return { ok: false, errors: [e && e.message ? e.message : String(e)] };
  }
}
async function updateTest(id, spec) {
  const errs = validateTest(spec);
  if (errs.length) return { ok: false, errors: errs };
  const year = Number(String(spec.date).slice(0, 4));
  const t = await openTests(year);
  if (!t) return { ok: false, errors: ['Таблица анализов недоступна'] };
  const cur = (t.all() || []).find(function (r) { return r.id === id; });
  if (!cur) return { ok: false, errors: ['Анализ не найден'] };
  try {
    const saved = await t.update(id, {
      name: String(spec.name).trim(),
      category: spec.category,
      date: String(spec.date),
      result: String(spec.result || '').trim(),
      interpretation: String(spec.interpretation || '').trim(),
      file: String(spec.file || '').trim(),
      note: String(spec.note || '').trim(),
      created: cur.created || ''
    });
    refreshViews();
    return { ok: true, errors: [], record: saved };
  } catch (e) {
    return { ok: false, errors: [e && e.message ? e.message : String(e)] };
  }
}
async function deleteTest(id, dateStr) {
  const year = Number(String(dateStr).slice(0, 4));
  const t = await openTests(year);
  if (!t) return { ok: false, errors: ['Таблица анализов недоступна'] };
  const cur = (t.all() || []).find(function (r) { return r.id === id; });
  if (!cur) return { ok: false, errors: ['Анализ не найден'] };
  try { await t.remove(id); refreshViews(); return { ok: true, errors: [] }; }
  catch (e) { return { ok: false, errors: [e && e.message ? e.message : String(e)] }; }
}

function fieldInput(ui, label, type, value, opts) {
  const wrap = ui.h('div', { class: 'kai-field' });
  wrap.appendChild(ui.h('div', { class: 'kai-field-label', text: label }));
  const input = ui.h('input', { class: 'kai-input', type: type || 'text' });
  if (opts && opts.placeholder) input.setAttribute('placeholder', String(opts.placeholder));
  if (value != null) input.value = String(value);
  wrap.appendChild(input);
  if (opts && opts.hint) wrap.appendChild(ui.h('div', { class: 'kai-field-hint', text: opts.hint }));
  return { wrap: wrap, input: input, get: function () { return input.value; }, set: function (v) { input.value = String(v); } };
}
function fieldSelect(ui, label, options, selected) {
  const wrap = ui.h('div', { class: 'kai-field' });
  wrap.appendChild(ui.h('div', { class: 'kai-field-label', text: label }));
  const sel = ui.h('select', { class: 'kai-input' });
  (options || []).forEach(function (o) {
    sel.appendChild(ui.h('option', { value: o.value, text: o.label }));
  });
  if (selected != null) sel.value = String(selected);
  wrap.appendChild(sel);
  return { wrap: wrap, input: sel, get: function () { return sel.value; }, set: function (v) { sel.value = String(v); } };
}
function fieldTextarea(ui, label, value, maxLen) {
  const wrap = ui.h('div', { class: 'kai-field' });
  wrap.appendChild(ui.h('div', { class: 'kai-field-label', text: label }));
  const ta = ui.h('textarea', { class: 'kai-textarea' });
  if (maxLen) ta.setAttribute('maxlength', String(maxLen));
  if (value != null) ta.value = String(value);
  wrap.appendChild(ta);
  return { wrap: wrap, input: ta, get: function () { return ta.value; }, set: function (v) { ta.value = String(v); } };
}

function openMedModal(existing) {
  const ui = uiMod();
  if (!ui) return;
  const isEdit = !!existing;
  let saveFn = null;
  const f = {};
  ui.openModal({
    title: isEdit ? 'Изменить лекарство' : 'Новое лекарство',
    width: 560,
    content: function (body, close) {
      const grid = ui.h('div', { class: 'kai-form-grid' });
      f.name = fieldInput(ui, 'Название', 'text', isEdit ? existing.name : '', { placeholder: 'Например, Магний B6' });
      grid.appendChild(f.name.wrap);
      f.kind = fieldSelect(ui, 'Тип', MED_KINDS.map(function (k) { return { value: k, label: MED_KIND_NAMES[k] }; }), isEdit ? existing.kind : 'drug');
      grid.appendChild(f.kind.wrap);
      f.form = fieldSelect(ui, 'Форма', MED_FORMS.map(function (k) { return { value: k, label: MED_FORM_NAMES[k] }; }), isEdit ? existing.form : 'pill');
      grid.appendChild(f.form.wrap);
      f.dosage = fieldInput(ui, 'Дозировка', 'text', isEdit ? existing.dosage : '', { placeholder: 'Например, 400 мг' });
      grid.appendChild(f.dosage.wrap);
      f.note = fieldTextarea(ui, 'Заметка', isEdit ? existing.note : '', MAX_NOTE);
      grid.appendChild(f.note.wrap);
      body.appendChild(grid);

      saveFn = async function () {
        const spec = { name: f.name.get(), kind: f.kind.get(), form: f.form.get(), dosage: f.dosage.get(), note: f.note.get() };
        const res = isEdit ? await updateMed(existing.id, spec) : await addMed(spec);
        if (!res.ok) { try { alert((res.errors || []).join('\n')); } catch (e) {} return false; }
        close();
        try { refreshViews(); } catch (e) {}
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openCourseModal(existing) {
  const ui = uiMod();
  if (!ui) return;
  const isEdit = !!existing;
  let saveFn = null;
  const f = {};

  listMeds(false).then(function (meds) {
    if (!meds.length) {
      ui.openModal({
        title: 'Сначала лекарство',
        width: 460,
        content: function (body) {
          body.appendChild(ui.h('div', { text: 'Курс приёма привязывается к справочнику лекарств. Справочник пока пуст.' }));
        },
        buttons: [
          { label: 'Позже', kind: 'ghost' },
          { label: 'Добавить лекарство', kind: 'primary', onClick: function () { openMedModal(); } }
        ]
      });
      return;
    }
    const medOpts = meds.map(function (m) { return { value: m.id, label: m.name + (m.dosage ? ' · ' + m.dosage : '') }; });
    ui.openModal({
      title: isEdit ? 'Изменить курс' : 'Новый курс приёма',
      width: 660,
      content: function (body, close) {
        const grid = ui.h('div', { class: 'kai-form-grid' });
        f.med = fieldSelect(ui, 'Лекарство', medOpts, isEdit ? existing.med : medOpts[0].value);
        grid.appendChild(f.med.wrap);
        f.start = fieldInput(ui, 'Начало', 'date', isEdit ? existing.start : currentDateStr());
        grid.appendChild(f.start.wrap);
        f.end = fieldInput(ui, 'Окончание', 'date', isEdit ? (existing.end || '') : '', { hint: 'Пусто — бессрочный курс' });
        grid.appendChild(f.end.wrap);
        f.schedule = fieldSelect(ui, 'Расписание', SCHEDULES.map(function (s) { return { value: s, label: SCHEDULE_NAMES[s] }; }), isEdit ? existing.schedule : 'once_daily');
        grid.appendChild(f.schedule.wrap);
        f.times = fieldInput(ui, 'Время приёма', 'text', isEdit ? existing.times : '08:00', { placeholder: '08:00, 20:00', hint: 'Через запятую в формате ЧЧ:ММ' });
        grid.appendChild(f.times.wrap);
        f.weekdays = fieldInput(ui, 'Дни недели', 'text', isEdit ? existing.weekdays : '', { placeholder: '1,3,5', hint: 'Пусто — каждый день. 1 = понедельник, 7 = воскресенье' });
        grid.appendChild(f.weekdays.wrap);
        f.dose = fieldInput(ui, 'Доза', 'text', isEdit ? existing.dose : '', { placeholder: '1 таблетка' });
        grid.appendChild(f.dose.wrap);
        f.note = fieldTextarea(ui, 'Заметка', isEdit ? existing.note : '', MAX_NOTE);
        grid.appendChild(f.note.wrap);
        body.appendChild(grid);

        f.schedule.input.addEventListener('change', function () {
          const preset = presetTimes(f.schedule.get());
          if (preset.length) f.times.set(preset.join(', '));
        });

        saveFn = async function () {
          const spec = {
            med: f.med.get(), start: f.start.get().trim(), end: f.end.get().trim(),
            schedule: f.schedule.get(), times: f.times.get().trim(),
            weekdays: f.weekdays.get().trim(), dose: f.dose.get().trim(), note: f.note.get(),
            active: 1
          };
          const res = isEdit ? await updateCourse(existing.id, spec) : await addCourse(spec);
          if (!res.ok) { try { alert((res.errors || []).join('\n')); } catch (e) {} return false; }
          close();
          try { refreshViews(); } catch (e) {}
          return true;
        };
      },
      buttons: [
        { label: 'Отмена', kind: 'ghost' },
        { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
      ]
    });
  });
}

function openFinishCourseModal(c) {
  const ui = uiMod();
  if (!ui) return;
  let saveFn = null;
  ui.openModal({
    title: 'Завершить курс?',
    width: 460,
    content: function (body, close) {
      body.appendChild(ui.h('div', { text: 'Курс закроется сегодняшней датой и станет неактивным. История приёмов сохранится.' }));
      saveFn = async function () {
        const res = await updateCourse(c.id, {
          med: c.med, start: c.start, end: currentDateStr(), schedule: c.schedule,
          times: c.times || '', weekdays: c.weekdays || '', dose: c.dose || '', note: c.note || '', active: 0
        });
        if (!res.ok) { try { alert((res.errors || []).join('\n')); } catch (e) {} return false; }
        close();
        try { refreshViews(); } catch (e) {}
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Завершить', kind: 'danger', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openDeleteCourseModal(c) {
  const ui = uiMod();
  if (!ui) return;
  let saveFn = null;
  ui.openModal({
    title: 'Удалить курс?',
    width: 460,
    content: function (body, close) {
      body.appendChild(ui.h('div', { text: 'Курс будет удалён полностью. Отметки приёмов останутся в истории.' }));
      saveFn = async function () {
        const res = await deleteCourse(c.id);
        if (!res.ok) { try { alert((res.errors || []).join('\n')); } catch (e) {} return false; }
        close();
        try { refreshViews(); } catch (e) {}
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Удалить', kind: 'danger', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openDeleteMedModal(m) {
  const ui = uiMod();
  if (!ui) return;
  let saveFn = null;
  ui.openModal({
    title: 'Удалить лекарство?',
    width: 460,
    content: function (body, close) {
      body.appendChild(ui.h('div', { text: '«' + m.name + '» будет удалено из справочника. Если оно используется в курсах, удаление заблокируется.' }));
      saveFn = async function () {
        const res = await deleteMed(m.id);
        if (!res.ok) { try { alert((res.errors || []).join('\n')); } catch (e) {} return false; }
        close();
        try { refreshViews(); } catch (e) {}
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Удалить', kind: 'danger', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openIllnessModal(existing) {
  const ui = uiMod();
  if (!ui) return;
  const isEdit = !!existing;
  let saveFn = null;
  const f = {};
  ui.openModal({
    title: isEdit ? 'Изменить запись' : 'Новая болезнь',
    width: 660,
    content: function (body, close) {
      const grid = ui.h('div', { class: 'kai-form-grid' });
      f.name = fieldInput(ui, 'Название', 'text', isEdit ? existing.name : '', { placeholder: 'Например, ОРВИ' });
      grid.appendChild(f.name.wrap);
      f.start = fieldInput(ui, 'Начало', 'date', isEdit ? existing.start : currentDateStr());
      grid.appendChild(f.start.wrap);
      f.end = fieldInput(ui, 'Окончание', 'date', isEdit ? (existing.end || '') : '', { hint: 'Пусто — продолжается' });
      grid.appendChild(f.end.wrap);
      f.severity = fieldSelect(ui, 'Тяжесть', [{ value: '', label: 'Не указана' }].concat(SEVERITIES.map(function (s) { return { value: s, label: SEVERITY_NAMES[s] }; })), isEdit ? (existing.severity || '') : '');
      grid.appendChild(f.severity.wrap);
      f.symptoms = fieldTextarea(ui, 'Симптомы', isEdit ? existing.symptoms : '', MAX_TEXT);
      grid.appendChild(f.symptoms.wrap);
      f.treatment = fieldTextarea(ui, 'Лечение', isEdit ? existing.treatment : '', MAX_TEXT);
      grid.appendChild(f.treatment.wrap);
      f.note = fieldTextarea(ui, 'Заметка', isEdit ? existing.note : '', MAX_NOTE);
      grid.appendChild(f.note.wrap);
      body.appendChild(grid);

      saveFn = async function () {
        const spec = {
          name: f.name.get(), start: f.start.get().trim(), end: f.end.get().trim(),
          severity: f.severity.get(), symptoms: f.symptoms.get(),
          treatment: f.treatment.get(), note: f.note.get()
        };
        const res = isEdit ? await updateIllness(existing.id, spec) : await addIllness(spec);
        if (!res.ok) { try { alert((res.errors || []).join('\n')); } catch (e) {} return false; }
        close();
        try { refreshViews(); } catch (e) {}
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openDeleteIllnessModal(r) {
  const ui = uiMod();
  if (!ui) return;
  let saveFn = null;
  ui.openModal({
    title: 'Удалить запись?',
    width: 440,
    content: function (body, close) {
      body.appendChild(ui.h('div', { text: '«' + r.name + '» будет удалена из истории болезней.' }));
      saveFn = async function () {
        const res = await deleteIllness(r.id);
        if (!res.ok) { try { alert((res.errors || []).join('\n')); } catch (e) {} return false; }
        close();
        try { refreshViews(); } catch (e) {}
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Удалить', kind: 'danger', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openTestModal(existing) {
  const ui = uiMod();
  if (!ui) return;
  const isEdit = !!existing;
  let saveFn = null;
  const f = {};
  ui.openModal({
    title: isEdit ? 'Изменить анализ' : 'Новый анализ',
    width: 660,
    content: function (body, close) {
      const grid = ui.h('div', { class: 'kai-form-grid' });
      f.name = fieldInput(ui, 'Название', 'text', isEdit ? existing.name : '', { placeholder: 'Например, Общий анализ крови' });
      grid.appendChild(f.name.wrap);
      f.category = fieldSelect(ui, 'Категория', TEST_CATS.map(function (k) { return { value: k, label: TEST_CAT_NAMES[k] }; }), isEdit ? existing.category : 'blood');
      grid.appendChild(f.category.wrap);
      f.date = fieldInput(ui, 'Дата', 'date', isEdit ? existing.date : currentDateStr());
      grid.appendChild(f.date.wrap);
      f.result = fieldTextarea(ui, 'Результат', isEdit ? existing.result : '', MAX_NOTE);
      grid.appendChild(f.result.wrap);
      f.interpretation = fieldTextarea(ui, 'Трактовка', isEdit ? existing.interpretation : '', MAX_NOTE);
      grid.appendChild(f.interpretation.wrap);
      f.file = fieldInput(ui, 'Файл', 'text', isEdit ? existing.file : '', { placeholder: '58 Здоровье/Файлы/общий-анализ.pdf', hint: 'Укажите путь к файлу, который лежит в папке «58 Здоровье/Файлы»' });
      grid.appendChild(f.file.wrap);
      f.note = fieldTextarea(ui, 'Заметка', isEdit ? existing.note : '', MAX_NOTE);
      grid.appendChild(f.note.wrap);
      body.appendChild(grid);

      saveFn = async function () {
        const spec = {
          name: f.name.get(), category: f.category.get(), date: f.date.get().trim(),
          result: f.result.get(), interpretation: f.interpretation.get(),
          file: f.file.get(), note: f.note.get()
        };
        const res = isEdit ? await updateTest(existing.id, spec) : await addTest(spec);
        if (!res.ok) { try { alert((res.errors || []).join('\n')); } catch (e) {} return false; }
        close();
        try { refreshViews(); } catch (e) {}
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openDeleteTestModal(r) {
  const ui = uiMod();
  if (!ui) return;
  let saveFn = null;
  ui.openModal({
    title: 'Удалить анализ?',
    width: 440,
    content: function (body, close) {
      body.appendChild(ui.h('div', { text: '«' + r.name + '» от ' + fmtDate(r.date) + ' будет удалён.' }));
      saveFn = async function () {
        const res = await deleteTest(r.id, r.date);
        if (!res.ok) { try { alert((res.errors || []).join('\n')); } catch (e) {} return false; }
        close();
        try { refreshViews(); } catch (e) {}
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Удалить', kind: 'danger', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

async function openMedsTable() {
  const ui = uiMod();
  if (!ui) return;
  const meds = await listMeds(true);
  ui.openModal({
    title: 'Лекарства и добавки',
    width: 840,
    content: function (body) {
      if (!meds.length) {
        body.appendChild(ui.empty({
          icon: 'pill',
          title: 'Справочник пуст',
          text: 'Добавьте лекарство, БАД или витамин, затем привяжите к нему курс приёма.',
          action: ui.button('Добавить лекарство', { kind: 'primary', onClick: function () { openMedModal(); } })
        }));
        return;
      }
      const tbl = ui.h('table', { class: 'kai-table' });
      const thead = ui.h('thead', {});
      const trh = ui.h('tr', {});
      ['Название', 'Тип', 'Форма', 'Дозировка', 'Статус', ''].forEach(function (t) { trh.appendChild(ui.h('th', { text: t })); });
      thead.appendChild(trh);
      tbl.appendChild(thead);
      const tbody = ui.h('tbody', {});
      meds.forEach(function (m) {
        const tr = ui.h('tr', {});
        tr.appendChild(ui.h('td', { text: m.name }));
        tr.appendChild(ui.h('td', { text: MED_KIND_NAMES[m.kind] || m.kind }));
        tr.appendChild(ui.h('td', { text: MED_FORM_NAMES[m.form] || m.form }));
        tr.appendChild(ui.h('td', { text: m.dosage || '—' }));
        tr.appendChild(ui.h('td', { text: Number(m.archived) === 1 ? 'архив' : 'активно' }));
        const act = ui.h('td', {});
        act.appendChild(ui.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openMedModal(m); } }));
        if (Number(m.archived) === 1) {
          act.appendChild(ui.button('Вернуть', { kind: 'ghost', small: true, onClick: function () { restoreMed(m.id); } }));
        } else {
          act.appendChild(ui.button('В архив', { kind: 'ghost', small: true, onClick: function () { archiveMed(m.id); } }));
        }
        act.appendChild(ui.button('Удалить', { kind: 'danger', small: true, onClick: function () { openDeleteMedModal(m); } }));
        tr.appendChild(act);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      body.appendChild(tbl);
    },
    buttons: [
      { label: 'Закрыть', kind: 'ghost' },
      { label: 'Добавить лекарство', kind: 'primary', onClick: function () { openMedModal(); } }
    ]
  });
}

async function openIllnessTable() {
  const ui = uiMod();
  if (!ui) return;
  const rows = await listIllnesses();
  ui.openModal({
    title: 'Болезни',
    width: 840,
    content: function (body) {
      if (!rows.length) {
        body.appendChild(ui.empty({
          icon: 'heart',
          title: 'Записей нет',
          text: 'Здесь хранятся перенесённые болезни, симптомы и лечение.',
          action: ui.button('Добавить запись', { kind: 'primary', onClick: function () { openIllnessModal(); } })
        }));
        return;
      }
      const tbl = ui.h('table', { class: 'kai-table' });
      const thead = ui.h('thead', {});
      const trh = ui.h('tr', {});
      ['Название', 'Начало', 'Окончание', 'Тяжесть', ''].forEach(function (t) { trh.appendChild(ui.h('th', { text: t })); });
      thead.appendChild(trh);
      tbl.appendChild(thead);
      const tbody = ui.h('tbody', {});
      const sorted = rows.slice().sort(function (a, b) { return a.start < b.start ? 1 : a.start > b.start ? -1 : 0; });
      sorted.forEach(function (r) {
        const tr = ui.h('tr', {});
        tr.appendChild(ui.h('td', { text: r.name }));
        tr.appendChild(ui.h('td', { text: fmtDate(r.start) }));
        tr.appendChild(ui.h('td', { text: r.end ? fmtDate(r.end) : 'продолжается' }));
        tr.appendChild(ui.h('td', { text: SEVERITY_NAMES[r.severity] || '—' }));
        const act = ui.h('td', {});
        act.appendChild(ui.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openIllnessModal(r); } }));
        act.appendChild(ui.button('Удалить', { kind: 'danger', small: true, onClick: function () { openDeleteIllnessModal(r); } }));
        tr.appendChild(act);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      body.appendChild(tbl);
    },
    buttons: [
      { label: 'Закрыть', kind: 'ghost' },
      { label: 'Добавить запись', kind: 'primary', onClick: function () { openIllnessModal(); } }
    ]
  });
}

async function openTestsTable() {
  const ui = uiMod();
  if (!ui) return;
  const rows = await listTestsAll();
  ui.openModal({
    title: 'Анализы и исследования',
    width: 880,
    content: function (body) {
      if (!rows.length) {
        body.appendChild(ui.empty({
          icon: 'flask',
          title: 'Записей нет',
          text: 'Добавьте результат анализа или инструментального исследования. Файлы складывайте в папку «58 Здоровье/Файлы».',
          action: ui.button('Добавить анализ', { kind: 'primary', onClick: function () { openTestModal(); } })
        }));
        return;
      }
      const tbl = ui.h('table', { class: 'kai-table' });
      const thead = ui.h('thead', {});
      const trh = ui.h('tr', {});
      ['Дата', 'Название', 'Категория', 'Результат', 'Файл', ''].forEach(function (t) { trh.appendChild(ui.h('th', { text: t })); });
      thead.appendChild(trh);
      tbl.appendChild(thead);
      const tbody = ui.h('tbody', {});
      rows.forEach(function (r) {
        const tr = ui.h('tr', {});
        tr.appendChild(ui.h('td', { text: fmtDate(r.date) }));
        tr.appendChild(ui.h('td', { text: r.name }));
        tr.appendChild(ui.h('td', { text: TEST_CAT_NAMES[r.category] || r.category }));
        tr.appendChild(ui.h('td', { text: r.result || '—' }));
        tr.appendChild(ui.h('td', { text: r.file || '—' }));
        const act = ui.h('td', {});
        act.appendChild(ui.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openTestModal(r); } }));
        act.appendChild(ui.button('Удалить', { kind: 'danger', small: true, onClick: function () { openDeleteTestModal(r); } }));
        tr.appendChild(act);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      body.appendChild(tbl);
    },
    buttons: [
      { label: 'Закрыть', kind: 'ghost' },
      { label: 'Добавить анализ', kind: 'primary', onClick: function () { openTestModal(); } }
    ]
  });
}

function doseRow(ui, med, time, status, onTaken, onMissed) {
  const row = ui.h('div', { class: 'kai-dose-row' + (status === 'taken' ? ' is-taken' : status === 'missed' ? ' is-missed' : '') });
  row.appendChild(ui.h('div', { class: 'kai-dose-time', text: time }));
  const info = ui.h('div', { class: 'kai-dose-name' });
  info.appendChild(ui.h('div', { text: med ? med.name : 'Лекарство удалено' }));
  if (med && med.dosage) info.appendChild(ui.h('div', { class: 'kai-dose-hint', text: med.dosage }));
  row.appendChild(info);
  const acts = ui.h('div', { class: 'kai-dose-actions' });
  if (status === 'taken') acts.appendChild(ui.chip('Выпил', { tone: 'ok', icon: 'check' }));
  else if (status === 'missed') acts.appendChild(ui.chip('Пропустил', { tone: 'bad', icon: 'x' }));
  if (onTaken) acts.appendChild(ui.button(status === 'taken' ? 'Снять' : 'Выпил', { kind: status === 'taken' ? 'ghost' : 'primary', small: true, onClick: onTaken }));
  if (onMissed) acts.appendChild(ui.button('Пропустил', { kind: 'ghost', small: true, onClick: onMissed }));
  row.appendChild(acts);
  return row;
}

async function renderHealth(bodyEl) {
  const ui = uiMod();
  if (!ui || !bodyEl) return;
  ui.clear(bodyEl);

  const today = currentDateStr();
  const medsAll = await listMeds(true);
  const medsById = {};
  medsAll.forEach(function (m) { medsById[m.id] = m; });
  const courses = await listCourses();
  const activeCourses = courses.filter(function (c) { return Number(c.active) !== 0; });
  const todayIntakes = (await listIntakesYear(Number(today.slice(0, 4)))).filter(function (r) { return r.date === today; });
  const recentIntakes = await listIntakesRange(addDaysLocal(today, -13), today);
  const adh = adherence(activeCourses, recentIntakes, today, 14);

  const hero = ui.h('div', { class: 'kai-hero' });
  hero.appendChild(ui.h('div', { class: 'kai-hero-title', text: 'Здоровье' }));
  hero.appendChild(ui.h('div', { class: 'kai-hero-text', text: 'Лекарства, курсы приёма, самочувствие и анализы' }));
  const chips = ui.h('div', { class: 'kai-row kai-mt' });
  chips.appendChild(ui.chip('Активных курсов: ' + activeCourses.length, { tone: 'info', icon: 'pill' }));
  if (adh == null) chips.appendChild(ui.chip('Приёмы за 14 дней: нет данных', { tone: 'info', icon: 'check' }));
  else chips.appendChild(ui.chip('Приёмы за 14 дней: ' + Math.round(adh * 100) + '%', { tone: adh >= 0.9 ? 'ok' : (adh >= 0.7 ? 'warn' : 'bad'), icon: 'check' }));
  const medsCount = medsAll.filter(function (m) { return Number(m.archived) !== 1; }).length;
  chips.appendChild(ui.chip('В справочнике: ' + medsCount + ' ' + plural(medsCount, 'средство', 'средства', 'средств'), { tone: 'info', icon: 'pill' }));
  hero.appendChild(chips);
  bodyEl.appendChild(hero);

  const todayCard = ui.card({ title: 'Приём сегодня', subtitle: fmtDate(today), icon: 'pill', class: 'kai-mt' });
  const doses = dosesForDate(activeCourses, today);
  if (!doses.length) {
    todayCard.appendChild(ui.empty({
      icon: 'pill',
      title: 'На сегодня приёмов нет',
      text: 'Добавьте курс приёма, и здесь появится список лекарств на день с кнопками «Выпил» и «Пропустил».',
      action: ui.button('Добавить курс', { kind: 'primary', onClick: function () { openCourseModal(); } })
    }));
  } else {
    doses.forEach(function (d) {
      const rec = findIntake(todayIntakes, d.courseId, today, d.time);
      const st = rec ? rec.status : '';
      const onTaken = function () {
        if (st === 'taken') clearIntake(d.courseId, today, d.time);
        else markIntake(d.courseId, today, d.time, 'taken', '');
      };
      const onMissed = function () { markIntake(d.courseId, today, d.time, 'missed', ''); };
      todayCard.appendChild(doseRow(ui, medsById[d.medId], d.time, st, onTaken, onMissed));
    });
  }
  bodyEl.appendChild(todayCard);

  const tlCard = ui.card({
    title: 'Курсы приёма',
    subtitle: activeCourses.length ? ('активных: ' + activeCourses.length) : 'нет активных курсов',
    icon: 'pill',
    class: 'kai-mt',
    actions: ui.button('Новый курс', { kind: 'ghost', small: true, onClick: function () { openCourseModal(); } })
  });
  if (!activeCourses.length) {
    tlCard.appendChild(ui.h('div', { class: 'kai-muted', text: 'Курсов пока нет. Добавьте лекарство и курс, появится полоса приёма с отметкой сегодняшнего дня.' }));
  } else {
    const tl = ui.h('div', { class: 'kai-timeline' });
    const sorted = activeCourses.slice().sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
    sorted.forEach(function (c) {
      const med = medsById[c.med];
      const row = ui.h('div', { class: 'kai-course-row' });
      const head = ui.h('div', { class: 'kai-course-head' });
      head.appendChild(ui.h('div', { class: 'kai-course-name', text: med ? med.name : 'Лекарство удалено' }));
      const meta = [];
      meta.push(fmtDate(c.start) + (c.end ? ' — ' + fmtDate(c.end) : ' — без окончания'));
      const tms = courseTimesOf(c);
      if (tms.length) meta.push(tms.join(', '));
      head.appendChild(ui.h('div', { class: 'kai-course-meta', text: meta.join(' · ') }));
      head.appendChild(ui.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openCourseModal(c); } }));
      head.appendChild(ui.button('Завершить', { kind: 'ghost', small: true, onClick: function () { openFinishCourseModal(c); } }));
      head.appendChild(ui.button('Удалить', { kind: 'danger', small: true, onClick: function () { openDeleteCourseModal(c); } }));
      row.appendChild(head);
      const track = ui.h('div', { class: 'kai-course-track' });
      const prog = isCourseOpenEnded(c) ? (isCourseActiveOn(c, today) ? 1 : 0) : courseProgress(c, today);
      const pct = Math.round(Math.max(0, Math.min(1, prog)) * 100);
      const fill = ui.h('div', { class: 'kai-course-fill' });
      fill.style.width = pct + '%';
      track.appendChild(fill);
      if (c.start <= today && (!c.end || today <= c.end)) {
        const mark = ui.h('div', { class: 'kai-course-marker', title: 'сегодня' });
        mark.style.left = pct + '%';
        track.appendChild(mark);
      }
      row.appendChild(track);
      const foot = [];
      if (!isCourseOpenEnded(c)) {
        const total = courseDaysTotal(c);
        const passed = Math.min(total, Math.max(0, courseDaysPassed(c, today)));
        const left = Math.max(0, total - passed);
        foot.push('день ' + passed + ' из ' + total);
        foot.push('осталось ' + left + ' ' + plural(left, 'день', 'дня', 'дней'));
      } else {
        foot.push('бессрочный курс');
      }
      row.appendChild(ui.h('div', { class: 'kai-course-foot', text: foot.join(' · ') }));
      tl.appendChild(row);
    });
    tlCard.appendChild(tl);
  }
  bodyEl.appendChild(tlCard);

  const illAll = await listIllnesses();
  const testsAll = await listTestsAll();

  const tiles = ui.h('div', { class: 'kai-tiles kai-mt' });
  function tile(icon, num, label, onClick) {
    const tileStyle = {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      justifyContent: 'flex-start',
      gap: '6px',
      width: '100%',
      boxSizing: 'border-box',
      margin: '0',
      padding: '16px 18px',
      background: 'var(--kai-bg-2, #151a2d)',
      color: 'var(--kai-text-1, #e7eaf3)',
      border: '1px solid rgba(var(--kai-accent-rgb, 139,92,246), .22)',
      borderRadius: 'var(--kai-r-lg, 14px)',
      cursor: 'pointer',
      textAlign: 'left',
      fontFamily: 'inherit',
      fontSize: '14px',
      lineHeight: '1.2'
    };
    const b = ui.h('div', { class: 'kai-tile', style: tileStyle, onClick: onClick });
    b.setAttribute('role', 'button');
    b.setAttribute('tabindex', '0');
    b.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        try { onClick(); } catch (err) { console.warn('[Kairos/health] tile click:', err); }
      }
    });
    const ico = ui.h('div', {
      style: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '22px',
        height: '22px',
        color: 'var(--kai-accent, #8b5cf6)',
        flex: '0 0 auto'
      }
    });
    ico.appendChild(ui.icon(icon, 20));
    b.appendChild(ico);
    b.appendChild(ui.h('div', {
      text: String(num),
      style: {
        display: 'block',
        width: '100%',
        fontSize: '28px',
        fontWeight: '700',
        color: 'var(--kai-text-1, #e7eaf3)',
        lineHeight: '1.15',
        letterSpacing: '-0.01em'
      }
    }));
    b.appendChild(ui.h('div', {
      text: label,
      style: {
        display: 'block',
        width: '100%',
        fontSize: '12px',
        color: 'var(--kai-text-3, #9aa3bd)',
        lineHeight: '1.35'
      }
    }));
    return b;
  }
  tiles.appendChild(tile('pill', medsCount, 'лекарств и добавок', function () { openMedsTable(); }));
  tiles.appendChild(tile('heart', illAll.length, 'записей о болезнях', function () { openIllnessTable(); }));
  tiles.appendChild(tile('flask', testsAll.length, 'анализов и исследований', function () { openTestsTable(); }));
  bodyEl.appendChild(tiles);

  const testCard = ui.card({
    title: 'Последние анализы',
    subtitle: 'и инструментальные исследования',
    icon: 'flask',
    class: 'kai-mt',
    actions: ui.button('Добавить', { kind: 'ghost', small: true, onClick: function () { openTestModal(); } })
  });
  const recent = testsAll.slice(0, 6);
  if (!recent.length) {
    testCard.appendChild(ui.h('div', { class: 'kai-muted', text: 'Записей нет. Добавьте результат анализа, файл можно положить в папку «58 Здоровье/Файлы».' }));
  } else {
    const tbl = ui.h('table', { class: 'kai-table' });
    const thead = ui.h('thead', {});
    const trh = ui.h('tr', {});
    ['Дата', 'Название', 'Категория', 'Результат', 'Файл', ''].forEach(function (t) { trh.appendChild(ui.h('th', { text: t })); });
    thead.appendChild(trh);
    tbl.appendChild(thead);
    const tbody = ui.h('tbody', {});
    recent.forEach(function (r) {
      const tr = ui.h('tr', {});
      tr.appendChild(ui.h('td', { text: fmtDate(r.date) }));
      tr.appendChild(ui.h('td', { text: r.name }));
      tr.appendChild(ui.h('td', { text: TEST_CAT_NAMES[r.category] || r.category }));
      tr.appendChild(ui.h('td', { text: r.result || '—' }));
      tr.appendChild(ui.h('td', { text: r.file || '—' }));
      const act = ui.h('td', {});
      act.appendChild(ui.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openTestModal(r); } }));
      act.appendChild(ui.button('Удалить', { kind: 'danger', small: true, onClick: function () { openDeleteTestModal(r); } }));
      tr.appendChild(act);
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    testCard.appendChild(tbl);
  }
  bodyEl.appendChild(testCard);

  const illCard = ui.card({
    title: 'Болезни',
    subtitle: 'наблюдения и самочувствие',
    icon: 'heart',
    class: 'kai-mt',
    actions: ui.button('Добавить', { kind: 'ghost', small: true, onClick: function () { openIllnessModal(); } })
  });
  if (!illAll.length) {
    illCard.appendChild(ui.h('div', { class: 'kai-muted', text: 'Записей нет. Здесь будут перенесённые болезни, симптомы и лечение.' }));
  } else {
    const sortedIll = illAll.slice().sort(function (a, b) { return a.start < b.start ? 1 : a.start > b.start ? -1 : 0; }).slice(0, 4);
    sortedIll.forEach(function (r) {
      const row = ui.h('div', { class: 'kai-ill-row' });
      row.appendChild(ui.h('div', { class: 'kai-ill-name', text: r.name }));
      const bits = [];
      bits.push(fmtDate(r.start) + (r.end ? ' — ' + fmtDate(r.end) : ' — продолжается'));
      if (r.severity) bits.push(SEVERITY_NAMES[r.severity] || r.severity);
      row.appendChild(ui.h('div', { class: 'kai-ill-meta', text: bits.join(' · ') }));
      const acts = ui.h('div', {});
      acts.appendChild(ui.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openIllnessModal(r); } }));
      acts.appendChild(ui.button('Удалить', { kind: 'danger', small: true, onClick: function () { openDeleteIllnessModal(r); } }));
      row.appendChild(acts);
      illCard.appendChild(row);
    });
  }
  bodyEl.appendChild(illCard);

  bodyEl.appendChild(ui.h('div', { class: 'kai-hint kai-mt', text: 'Справочная информация, не медицинская рекомендация. Решения о приёме лекарств и трактовке анализов принимайте с врачом.' }));
}

async function renderWidget(container) {
  const ui = uiMod();
  if (!ui || !container) return;
  const today = currentDateStr();
  const courses = (await listCourses()).filter(function (c) { return Number(c.active) !== 0; });
  const doses = dosesForDate(courses, today);
  if (!doses.length) return;
  const intakes = (await listIntakesYear(Number(today.slice(0, 4)))).filter(function (r) { return r.date === today; });
  const meds = await listMeds(true);
  const byId = {};
  meds.forEach(function (m) { byId[m.id] = m; });
  const card = ui.card({ title: 'Лекарства сегодня', subtitle: fmtDate(today), icon: 'pill' });
  doses.forEach(function (d) {
    const rec = findIntake(intakes, d.courseId, today, d.time);
    const st = rec ? rec.status : '';
    card.appendChild(doseRow(ui, byId[d.medId], d.time, st,
      function () { if (st === 'taken') clearIntake(d.courseId, today, d.time); else markIntake(d.courseId, today, d.time, 'taken', ''); },
      function () { markIntake(d.courseId, today, d.time, 'missed', ''); }));
  });
  container.appendChild(card);
}

function checkReminders(silent) {
  const ui = uiMod();
  if (!ui) return;
  Promise.all([listCourses(), listIntakesYear(new Date().getFullYear())]).then(function (arr) {
    const courses = (arr[0] || []).filter(function (c) { return Number(c.active) !== 0; });
    const intakes = arr[1] || [];
    const today = currentDateStr();
    const due = dueDoses(courses, intakes, today, nowTimeStr(), REMIND_LOOKBACK_MIN);
    if (!due.length) {
      if (!silent) notify('Просроченных приёмов нет');
      return;
    }
    const key = today + '|' + due.map(function (d) { return d.courseId + '@' + d.time; }).join(',');
    if (silent && key === lastReminderKey) return;
    lastReminderKey = key;
    listMeds(true).then(function (meds) {
      const byId = {};
      meds.forEach(function (m) { byId[m.id] = m; });
      notify('Пора принять лекарство: ' + due.length + ' ' + plural(due.length, 'приём', 'приёма', 'приёмов'));
      ui.openModal({
        title: 'Пора принять лекарство',
        width: 540,
        content: function (body) {
          body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Есть приёмы, время которых наступило, но отметки нет.' }));
          due.forEach(function (d) {
            const med = byId[d.medId];
            const row = ui.h('div', { class: 'kai-dose-row' });
            row.appendChild(ui.h('div', { class: 'kai-dose-time', text: d.time }));
            const info = ui.h('div', { class: 'kai-dose-name' });
            info.appendChild(ui.h('div', { text: med ? med.name : 'Лекарство' }));
            if (med && med.dosage) info.appendChild(ui.h('div', { class: 'kai-dose-hint', text: med.dosage }));
            row.appendChild(info);
            const acts = ui.h('div', { class: 'kai-dose-actions' });
            acts.appendChild(ui.button('Выпил', { kind: 'primary', small: true, onClick: function () { markIntake(d.courseId, today, d.time, 'taken', ''); } }));
            acts.appendChild(ui.button('Пропустил', { kind: 'ghost', small: true, onClick: function () { markIntake(d.courseId, today, d.time, 'missed', ''); } }));
            row.appendChild(acts);
            body.appendChild(row);
          });
        },
        buttons: [{ label: 'Закрыть', kind: 'ghost' }]
      });
    });
  }).catch(function () {});
}

function startReminders() {
  stopReminders();
  remindersFirstTimer = setTimeout(function () { try { checkReminders(true); } catch (e) {} }, REMIND_FIRST_DELAY_MS);
  remindersTimer = setInterval(function () { try { checkReminders(true); } catch (e) {} }, REMIND_EVERY_MS);
}
function stopReminders() {
  if (remindersFirstTimer) { clearTimeout(remindersFirstTimer); remindersFirstTimer = null; }
  if (remindersTimer) { clearInterval(remindersTimer); remindersTimer = null; }
}

function registerUI() {
  const v = viewsMod();
  if (!v || typeof v.registerSection !== 'function') return;
  v.registerSection({
    id: 'health', group: 'life', title: 'Здоровье', icon: 'pill', step: 9,
    render: function (bodyEl) { return renderHealth(bodyEl); }
  });
}
function registerCommand() {
  if (!bound || !bound.addCommand) return;
  bound.addCommand({ id: 'health-selftest', name: 'Самотест здоровья', callback: function () { openReport(); } });
  bound.addCommand({ id: 'health-reminders', name: 'Проверить приёмы лекарств', callback: function () { checkReminders(false); } });
}

function init(plugin) {
  bound = plugin;
  try { registerTables(); } catch (e) { console.warn('[Kairos/health] defineTable:', e); }
  try { registerUI(); } catch (e) { console.warn('[Kairos/health] registerSection:', e); }
  try { registerCommand(); } catch (e) { console.warn('[Kairos/health] addCommand:', e); }
  try { startReminders(); } catch (e) { console.warn('[Kairos/health] reminders:', e); }
}
function dispose() {
  try { stopReminders(); } catch (e) {}
  bound = null;
}

async function openReport() {
  const ui = uiMod();
  if (!ui) return;
  const r = await selfTest();
  ui.openModal({
    title: 'Самотест здоровья',
    width: 780,
    content: function (body) {
      const ok = r.results.filter(function (x) { return x.ok; }).length;
      const ver = (bound && bound.manifest && bound.manifest.version) ? String(bound.manifest.version) : '—';
      body.appendChild(ui.h('div', { class: 'kai-report', text: 'Версия ' + ver + ' · Проверок: ' + r.results.length + ' · OK: ' + ok }));
      r.results.forEach(function (x, i) {
        const row = ui.h('div', { class: 'kai-row kai-mt' });
        row.appendChild(ui.h('div', { class: (x.ok ? 'kai-st-ok' : 'kai-st-fail'), text: (x.ok ? 'OK' : 'ОШИБКА') + ' ' + (i + 1) + '. ' + x.name }));
        if (x.info) row.appendChild(ui.h('div', { class: 'kai-muted', text: String(x.info) }));
        body.appendChild(row);
      });
    },
    buttons: [{ label: 'Закрыть', kind: 'ghost' }]
  });
}

async function selfTest() {
  const results = [];
  async function add(name, fn) {
    try {
      const info = await fn();
      results.push({ ok: true, name: name, info: info == null ? '' : String(info) });
    } catch (e) {
      results.push({ ok: false, name: name, info: (e && e.message) ? String(e.message) : String(e) });
    }
  }
  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || 'значения не совпадают') + ': получено ' + String(a) + ', ожидалось ' + String(b));
  }
  function ok(cond, msg) { if (!cond) throw new Error(msg || 'условие не выполнено'); }

  await add('normalizeTime 8:00 = 08:00', function () { eq(normalizeTime('8:00'), '08:00'); });
  await add('normalizeTime 23:59 = 23:59', function () { eq(normalizeTime('23:59'), '23:59'); });
  await add('normalizeTime 24:00 = null', function () { eq(normalizeTime('24:00'), null); });
  await add('isValidTime 12:30 = true', function () { ok(isValidTime('12:30')); });
  await add('isValidTime 12:60 = false', function () { ok(!isValidTime('12:60')); });

  await add('parseTimes двух времён = 2', function () { eq(parseTimes('08:00, 20:00').length, 2); });
  await add('parseTimes сортирует по возрастанию', function () { eq(parseTimes('20:00, 08:00')[0], '08:00'); });
  await add('parseTimes мусор = 0', function () { eq(parseTimes('abc, xyz').length, 0); });
  await add('parseTimes дубликаты убирает', function () { eq(parseTimes('08:00, 8:00').length, 1); });
  await add('parseTimes пусто = 0', function () { eq(parseTimes('').length, 0); });

  await add('presetTimes once_daily = 1', function () { eq(presetTimes('once_daily').length, 1); });
  await add('presetTimes twice_daily = 2', function () { eq(presetTimes('twice_daily').length, 2); });
  await add('presetTimes custom = 0', function () { eq(presetTimes('custom').length, 0); });
  await add('presetTimes every_8h = 3', function () { eq(presetTimes('every_8h').length, 3); });

  await add('parseWeekdays пусто = 7 дней', function () { eq(parseWeekdays('').length, 7); });
  await add('parseWeekdays 1,3,5 = 3 дня', function () { eq(parseWeekdays('1,3,5').length, 3); });
  await add('parseWeekdays 0,8 = все дни', function () { eq(parseWeekdays('0,8').length, 7); });
  await add('parseWeekdays мусор = все дни', function () { eq(parseWeekdays('abc').length, 7); });

  await add('weekdayIndex 2026-11-24 = 2', function () { eq(weekdayIndex('2026-11-24'), 2); });
  await add('weekdayIndex 2026-11-22 = 7', function () { eq(weekdayIndex('2026-11-22'), 7); });

  await add('courseTimesOf once_daily без times = 08:00', function () { eq(courseTimesOf({ schedule: 'once_daily', times: '' })[0], '08:00'); });
  await add('courseTimesOf custom с times = 09:30', function () { eq(courseTimesOf({ schedule: 'custom', times: '09:30' })[0], '09:30'); });

  const c1 = { id: 'k1', med: 'm1', start: '2026-11-01', end: '2026-11-30', schedule: 'twice_daily', times: '08:00, 20:00', weekdays: '', active: 1 };
  await add('isCourseActiveOn внутри диапазона = true', function () { ok(isCourseActiveOn(c1, '2026-11-15')); });
  await add('isCourseActiveOn до начала = false', function () { ok(!isCourseActiveOn(c1, '2026-10-31')); });
  await add('isCourseActiveOn после конца = false', function () { ok(!isCourseActiveOn(c1, '2026-12-01')); });
  await add('isCourseActiveOn архивный = false', function () { ok(!isCourseActiveOn({ start: '2026-11-01', active: 0 }, '2026-11-15')); });
  await add('isCourseActiveOn чужой день недели = false', function () { ok(!isCourseActiveOn({ start: '2026-11-01', active: 1, weekdays: '3' }, '2026-11-24')); });
  await add('isCourseActiveOn свой день недели = true', function () { ok(isCourseActiveOn({ start: '2026-11-01', active: 1, weekdays: '2' }, '2026-11-24')); });

  await add('dosesForDate дважды в день = 2', function () { eq(dosesForDate([c1], '2026-11-15').length, 2); });
  await add('dosesForDate отсортированы по времени', function () { eq(dosesForDate([c1], '2026-11-15')[0].time, '08:00'); });
  await add('dosesForDate вне диапазона = 0', function () { eq(dosesForDate([c1], '2026-12-15').length, 0); });

  const int1 = [{ id: 'i1', date: '2026-11-15', time: '08:00', course: 'k1', status: 'taken' }];
  await add('findIntake находит запись', function () { ok(findIntake(int1, 'k1', '2026-11-15', '08:00')); });
  await add('findIntake без записи = null', function () { eq(findIntake(int1, 'k1', '2026-11-15', '20:00'), null); });

  await add('timeToMinutes 08:30 = 510', function () { eq(timeToMinutes('08:30'), 510); });
  await add('timeToMinutes мусор = -1', function () { eq(timeToMinutes('abc'), -1); });

  await add('dueDoses приём в пределах окна = 1', function () { eq(dueDoses([c1], [], '2026-11-15', '09:00', 120).length, 1); });
  await add('dueDoses за пределами окна = 0', function () { eq(dueDoses([c1], [], '2026-11-15', '12:00', 120).length, 0); });
  await add('dueDoses будущий приём = 0', function () { eq(dueDoses([c1], [], '2026-11-15', '07:00', 120).length, 0); });
  await add('dueDoses отмеченный приём = 0', function () { eq(dueDoses([c1], int1, '2026-11-15', '09:00', 120).length, 0); });

  await add('courseDaysTotal 01..10 ноября = 10', function () { eq(courseDaysTotal({ start: '2026-11-01', end: '2026-11-10' }), 10); });
  await add('courseDaysTotal без окончания = 0', function () { eq(courseDaysTotal({ start: '2026-11-01', end: '' }), 0); });
  await add('courseDaysPassed пятый день = 5', function () { eq(courseDaysPassed({ start: '2026-11-01', end: '2026-11-10' }, '2026-11-05'), 5); });
  await add('courseProgress середина = 0.5', function () { eq(courseProgress({ start: '2026-11-01', end: '2026-11-10' }, '2026-11-05'), 0.5); });
  await add('courseProgress после конца = 1', function () { eq(courseProgress({ start: '2026-11-01', end: '2026-11-10' }, '2026-11-20'), 1); });
  await add('courseProgress до начала = 0', function () { eq(courseProgress({ start: '2026-11-01', end: '2026-11-10' }, '2026-10-01'), 0); });

  await add('adherence без плана = null', function () { eq(adherence([], [], '2026-11-15', 14), null); });
  await add('adherence половина принята = 0.5', function () {
    const c = { id: 'k2', med: 'm1', start: '2026-11-15', end: '2026-11-15', schedule: 'twice_daily', times: '08:00, 20:00', weekdays: '', active: 1 };
    const ints = [{ id: 'x1', date: '2026-11-15', time: '08:00', course: 'k2', status: 'taken' }];
    eq(adherence([c], ints, '2026-11-15', 1), 0.5);
  });

  await add('validateMed корректного пуст', function () { eq(validateMed({ name: 'Магний', kind: 'supplement', form: 'pill', dosage: '400 мг', note: '' }).length, 0); });
  await add('validateMed без имени отклоняется', function () { ok(validateMed({ name: '', kind: 'drug', form: 'pill' }).length > 0); });
  await add('validateMed неизвестный тип отклоняется', function () { ok(validateMed({ name: 'X', kind: 'magic', form: 'pill' }).length > 0); });
  await add('validateCourse корректного пуст', function () { eq(validateCourse({ med: 'm1', start: '2026-11-01', end: '2026-11-10', schedule: 'once_daily', times: '08:00', weekdays: '', active: 1 }, true).length, 0); });
  await add('validateCourse без лекарства отклоняется', function () { ok(validateCourse({ med: '', start: '2026-11-01', schedule: 'once_daily' }, false).length > 0); });
  await add('validateCourse окончание раньше начала отклоняется', function () { ok(validateCourse({ med: 'm1', start: '2026-11-10', end: '2026-11-01', schedule: 'once_daily' }, true).length > 0); });
  await add('validateCourse custom без времени отклоняется', function () { ok(validateCourse({ med: 'm1', start: '2026-11-01', schedule: 'custom', times: '' }, true).length > 0); });
  await add('validateCourse неверные дни недели отклоняются', function () { ok(validateCourse({ med: 'm1', start: '2026-11-01', schedule: 'once_daily', weekdays: '9' }, true).length > 0); });
  await add('validateIntake без даты отклоняется', function () { ok(validateIntake({ date: '', course: 'k1', status: 'taken' }).length > 0); });
  await add('validateIntake неверный статус отклоняется', function () { ok(validateIntake({ date: '2026-11-01', course: 'k1', status: 'eaten' }).length > 0); });
  await add('validateIllness без названия отклоняется', function () { ok(validateIllness({ name: '', start: '2026-11-01' }).length > 0); });
  await add('validateTest неизвестная категория отклоняется', function () { ok(validateTest({ name: 'ОАК', category: 'magic', date: '2026-11-01' }).length > 0); });

  await add('Таблица health.meds открывается', async function () { const t = await openMeds(); if (!t) throw new Error('не открылась'); return 'записей: ' + t.all().length; });
  await add('Таблица health.courses открывается', async function () { const t = await openCourses(); if (!t) throw new Error('не открылась'); return 'записей: ' + t.all().length; });
  await add('Таблица health.intakes открывается', async function () { const t = await openIntakes(currentDateStr().slice(0, 4)); if (!t) throw new Error('не открылась'); return 'записей: ' + t.all().length; });
  await add('Таблица health.illnesses открывается', async function () { const t = await openIllnesses(); if (!t) throw new Error('не открылась'); return 'записей: ' + t.all().length; });
  await add('Таблица health.tests открывается', async function () { const t = await openTests(currentDateStr().slice(0, 4)); if (!t) throw new Error('не открылась'); return 'записей: ' + t.all().length; });

  await add('addMed с пустым именем отклоняется', async function () { const r = await addMed({ name: '', kind: 'drug', form: 'pill' }); if (r.ok) throw new Error('принято'); return (r.errors || []).join('; '); });
  await add('markIntake с неверным статусом отклоняется', async function () { const r = await markIntake('k1', currentDateStr(), '08:00', 'eaten', ''); if (r.ok) throw new Error('принято'); return (r.errors || []).join('; '); });
  await add('clearIntake на несуществующей отметке возвращает ошибку', async function () { const r = await clearIntake('nosuch', '2001-01-01', '00:00'); if (r.ok) throw new Error('неожиданно удалено'); return (r.errors || []).join('; '); });
  await add('deleteTest на несуществующем возвращает ошибку', async function () { const r = await deleteTest('nosuch', '2001-01-01'); if (r.ok) throw new Error('неожиданно удалено'); return (r.errors || []).join('; '); });

  let okCount = 0;
  for (let i = 0; i < results.length; i++) if (results[i].ok) okCount++;
  return { results: results, ok: okCount, total: results.length };
}

module.exports = {
  init: init,
  dispose: dispose,
  selfTest: selfTest,
  openReport: openReport,
  renderHealth: renderHealth,
  renderWidget: renderWidget,
  currentDateStr: currentDateStr,
  listMeds: listMeds,
  listCourses: listCourses,
  listIllnesses: listIllnesses,
  listTestsAll: listTestsAll,
  listIntakesYear: listIntakesYear,
  listIntakesRange: listIntakesRange,
  addMed: addMed,
  updateMed: updateMed,
  archiveMed: archiveMed,
  restoreMed: restoreMed,
  deleteMed: deleteMed,
  addCourse: addCourse,
  updateCourse: updateCourse,
  deleteCourse: deleteCourse,
  markIntake: markIntake,
  clearIntake: clearIntake,
  addIllness: addIllness,
  updateIllness: updateIllness,
  deleteIllness: deleteIllness,
  addTest: addTest,
  updateTest: updateTest,
  deleteTest: deleteTest,
  dosesForDate: dosesForDate,
  dueDoses: dueDoses,
  isCourseActiveOn: isCourseActiveOn,
  courseTimesOf: courseTimesOf,
  courseDaysTotal: courseDaysTotal,
  courseDaysPassed: courseDaysPassed,
  courseProgress: courseProgress,
  adherence: adherence,
  parseTimes: parseTimes,
  presetTimes: presetTimes,
  parseWeekdays: parseWeekdays,
  normalizeTime: normalizeTime,
  isValidTime: isValidTime,
  timeToMinutes: timeToMinutes,
  validateMed: validateMed,
  validateCourse: validateCourse,
  validateIntake: validateIntake,
  validateIllness: validateIllness,
  validateTest: validateTest,
  checkReminders: checkReminders,
  MED_KINDS: MED_KINDS,
  MED_FORMS: MED_FORMS,
  SCHEDULES: SCHEDULES,
  INTAKE_STATUSES: INTAKE_STATUSES,
  SEVERITIES: SEVERITIES,
  TEST_CATS: TEST_CATS,
  TABLE_MEDS: TABLE_MEDS,
  TABLE_COURSES: TABLE_COURSES,
  TABLE_INTAKES: TABLE_INTAKES,
  TABLE_ILL: TABLE_ILL,
  TABLE_TESTS: TABLE_TESTS
};