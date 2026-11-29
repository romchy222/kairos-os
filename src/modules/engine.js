'use strict';
/* Kairos OS — модуль engine (ядро движка XP). Версия схемы 1. */
/* KAI-PATCH-5. Шаг 5, плагин 0.5.0. */

const SCHEMA_VERSION_ENGINE = 1;
const PATCH_LABEL = 'KAI-PATCH-5';

const ATTR_IDS = ['health', 'intellect', 'spirit', 'social', 'career', 'finance'];
const XP_PER_ATTR_MAX = 60;
const MAX_LEVEL = 100;
const FADE_DAYS = 14;
const FORM_LIMIT = 20;
const FADE_PENALTY_XP = 40;
const PAUSE_LIMIT_DAYS = 30;

const TABLE_PAUSE = 'engine.pause';
const PAUSE_FOLDER = '00 Система/Движок/Паузы';

const TP = [
  [1, 0], [2, 400], [5, 2800], [10, 9600], [20, 27300],
  [30, 52000], [50, 135000], [75, 358000], [90, 616000],
  [95, 735000], [100, 876013]
];

/* Срок достижения 100 уровня (лет). Хранится в data.json → engine.horizonYears. */
const BASE_HORIZON_YEARS = 30;
const HORIZON_MIN_YEARS = 1;
// Срок выбирает пользователь; верхняя граница только от опечатки (например, 30000 вместо 30).
const HORIZON_MAX_YEARS = 1000;
let horizonYears = BASE_HORIZON_YEARS;
function normHorizon(v) {
  const n = Math.round(Number(v));
  if (!isFinite(n) || n <= 0) return BASE_HORIZON_YEARS;
  return Math.max(HORIZON_MIN_YEARS, Math.min(HORIZON_MAX_YEARS, n));
}
function horizonScale() { return horizonYears / BASE_HORIZON_YEARS; }

const PAUSE_COLUMNS = [
  { name: 'from', type: 'date', required: true },
  { name: 'to', type: 'date', required: true },
  { name: 'reason', type: 'str', maxLength: 200 },
  { name: 'created', type: 'date' }
];

let bound = null;
let cache = null;
let cacheTime = 0;
const CACHE_TTL_MS = 5000;

function mods(plugin) {
  const out = {};
  try {
    const m = plugin && plugin.pg && plugin.pg.modules;
    if (!m) return out;
    if (typeof m.forEach === 'function') {
      m.forEach(function (v, k) { out[k] = v; });
      return out;
    }
    Object.keys(m).forEach(function (k) { out[k] = m[k]; });
  } catch (e) {}
  return out;
}

function pad2(n) { return (n < 10 ? '0' : '') + n; }

function isoToday() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function nextDate(dateStr) {
  const y = parseInt(dateStr.slice(0, 4), 10);
  const m = parseInt(dateStr.slice(5, 7), 10) - 1;
  const d = parseInt(dateStr.slice(8, 10), 10);
  const dt = new Date(y, m, d + 1);
  return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
}

function levelStart(level) {
  const L = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  if (L <= 1) return 0;
  for (let i = 1; i < TP.length; i++) {
    if (L <= TP[i][0]) {
      const L0 = TP[i - 1][0]; const T0 = TP[i - 1][1];
      const L1 = TP[i][0]; const T1 = TP[i][1];
      if (T0 === 0) return Math.round(T1 * (L - L0) / (L1 - L0));
      const ratio = T1 / T0;
      const t = Math.pow(ratio, (L - L0) / (L1 - L0));
      return Math.round(T0 * t);
    }
  }
  return TP[TP.length - 1][1];
}

function levelCost(level) { return levelStart(level + 1) - levelStart(level); }

function levelForXp(xp) {
  const x = Math.max(0, Math.floor(xp));
  if (x < levelStart(2)) return 1;
  let lo = 1, hi = MAX_LEVEL;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (levelStart(mid) <= x) lo = mid; else hi = mid - 1;
  }
  return lo;
}

function fallbackRank(level) {
  const L = Math.max(1, Math.min(100, Math.floor(level)));
  if (L >= 100) return 'Парагон';
  if (L >= 95) return 'S';
  if (L >= 75) return 'A';
  if (L >= 50) return 'B';
  if (L >= 25) return 'C';
  if (L >= 10) return 'D';
  return 'E';
}

function rankAt(level) {
  const C = bound ? mods(bound).core : null;
  if (C && typeof C.rankForLevel === 'function') {
    try { return C.rankForLevel(level); } catch (e) {}
  }
  return fallbackRank(level);
}

function harmonicLevel(levels) {
  const arr = (levels || []).map(function (l) { return Math.max(1, Math.floor(l) || 1); });
  if (!arr.length) return 1;
  let s = 0;
  arr.forEach(function (x) { s += 1 / x; });
  return Math.floor(arr.length / s);
}

function formIndex(totalXp, activeAttrs) {
  if (!activeAttrs || activeAttrs < 1) return 100;
  const max = activeAttrs * XP_PER_ATTR_MAX;
  return Math.round(Math.max(0, Math.min(1, totalXp / max)) * 100);
}

function daysInclusive(from, to) {
  try {
    const a = new Date(from + 'T00:00:00');
    const b = new Date(to + 'T00:00:00');
    return Math.round((b - a) / 86400000) + 1;
  } catch (e) { return 0; }
}

function splitByYear(from, to) {
  const parts = [];
  if (!from || !to || from > to) return parts;
  let cur = from;
  let guard = 0;
  while (cur <= to && guard < 200) {
    guard++;
    const year = parseInt(cur.slice(0, 4), 10);
    const lastOfYear = year + '-12-31';
    const nextYear = (year + 1) + '-01-01';
    const end = to < lastOfYear ? to : lastOfYear;
    parts.push({ from: cur, to: end, year: year });
    if (end === to) break;
    cur = nextYear;
  }
  return parts;
}

function canPauseInYear(existing, added) { return existing + added <= PAUSE_LIMIT_DAYS; }

async function openTableSafe(S, name, year) {
  if (!S || typeof S.open !== 'function') return null;
  try {
    let r = S.open(name, year);
    if (r && typeof r.then === 'function') r = await r;
    return r;
  } catch (e) {
    console.warn('[Kairos] engine openTableSafe(' + name + ', ' + year + ')', e);
    return null;
  }
}

async function loadPauses(S, years) {
  const list = [];
  for (let i = 0; i < years.length; i++) {
    const t = await openTableSafe(S, TABLE_PAUSE, years[i]);
    if (t && typeof t.all === 'function') {
      t.all().forEach(function (p) { list.push(p); });
    }
  }
  return list;
}

function isPausedIn(list, dateStr) {
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p && p.from <= dateStr && dateStr <= p.to) return true;
  }
  return false;
}

function activationDateStr() {
  const C = bound ? mods(bound).profile : null;
  if (!C || typeof C.current !== 'function') return '';
  try {
    const p = C.current();
    return p && p.activation_date ? String(p.activation_date).slice(0, 10) : '';
  } catch (e) { return ''; }
}

function isActivated() { return !!activationDateStr(); }

function emptyState() {
  const attrs = {};
  ATTR_IDS.forEach(function (a) { attrs[a] = { xp: 0, level: 1 }; });
  return { attrs: attrs, totalXp: 0, charLevel: 1, rank: fallbackRank(1), activated: false, activationDate: '', paused: false, pausedToday: false };
}

async function computeCharState(plugin) {
  const p = plugin || bound;
  const M = mods(p);
  const S = M.storage;

  const actDate = activationDateStr();
  if (!actDate) return emptyState();

  const listT = await openTableSafe(S, 'habits.list', 2000);
  if (!listT) return Object.assign(emptyState(), { activated: true, activationDate: actDate });

  const habitsList = (typeof listT.all === 'function' ? listT.all() : []).filter(function (h) { return !h.archived; });
  if (!habitsList.length) return Object.assign(emptyState(), { activated: true, activationDate: actDate });

  const attrHabits = {};
  ATTR_IDS.forEach(function (a) { attrHabits[a] = []; });
  habitsList.forEach(function (h) { if (attrHabits[h.attr]) attrHabits[h.attr].push(h); });
  const activeAttrs = ATTR_IDS.filter(function (a) { return attrHabits[a].length > 0; });

  const actYear = parseInt(actDate.slice(0, 4), 10);
  const today = isoToday();
  const todayYear = parseInt(today.slice(0, 4), 10);

  let years = [];
  if (S && typeof S.listYears === 'function') {
    try {
      const all = await S.listYears('habits.marks');
      years = (all || []).filter(function (y) { return y >= actYear && y <= todayYear; });
    } catch (e) { years = []; }
  }
  if (!years.length) {
    for (let y = actYear; y <= todayYear; y++) years.push(y);
  }

  const pauseYears = [];
  for (let y = actYear; y <= todayYear; y++) pauseYears.push(y);
  const pauses = await loadPauses(S, pauseYears);

  const marksByYear = {};
  for (let i = 0; i < years.length; i++) {
    const mt = await openTableSafe(S, 'habits.marks', years[i]);
    if (mt) marksByYear[years[i]] = mt;
  }

  const allDays = [];
  let day = actDate;
  let guard = 0;
  while (day <= today && guard < 5500) {
    guard++;
    const year = parseInt(day.slice(0, 4), 10);
    const mt = marksByYear[year];
    const paused = isPausedIn(pauses, day);
    let dayAttrXp = null;
    let dayActive = activeAttrs.length;
    if (!paused && activeAttrs.length > 0) {
      const marks = (mt && typeof mt.all === 'function') ? mt.all().filter(function (m) { return m.date === day; }) : [];
      const byHabit = new Map();
      marks.forEach(function (m) { byHabit.set(m.habit, m); });
      dayAttrXp = {};
      dayActive = 0;
      ATTR_IDS.forEach(function (a) {
        if (activeAttrs.indexOf(a) < 0) { dayAttrXp[a] = 0; return; }
        // Привычка со сроком (until) действует по эту дату включительно.
        const hs = attrHabits[a].filter(function (h) { return !h.until || day <= h.until; });
        if (!hs.length) { dayAttrXp[a] = 0; return; }
        dayActive++;
        let pSum = 0;
        hs.forEach(function (h) {
          const m = byHabit.get(h.id);
          const value = m ? Number(m.value) : 0;
          const norm = Number(h.norm) || 1;
          const pp = Math.min(1, Math.max(0, value / norm));
          pSum += pp;
        });
        dayAttrXp[a] = Math.round(XP_PER_ATTR_MAX * (pSum / hs.length));
      });
    }
    const total = dayAttrXp ? ATTR_IDS.reduce(function (s, a) { return s + (dayAttrXp[a] || 0); }, 0) : 0;
    const form = paused ? null : formIndex(total, dayActive);
    allDays.push({ date: day, paused: paused, form: form, attrXp: dayAttrXp });
    day = nextDate(day);
  }

  const penaltyDates = new Set();
  let streak = 0;
  for (let i = 0; i < allDays.length; i++) {
    const dd = allDays[i];
    if (dd.paused) continue;
    if (dd.form !== null && dd.form < FORM_LIMIT) streak++;
    else streak = 0;
    if (streak >= FADE_DAYS) penaltyDates.add(dd.date);
  }

  const xp = {};
  ATTR_IDS.forEach(function (a) { xp[a] = 0; });
  for (let i = 0; i < allDays.length; i++) {
    const dd = allDays[i];
    if (dd.paused || !dd.attrXp) continue;
    ATTR_IDS.forEach(function (a) {
      const prev = xp[a];
      const add = dd.attrXp[a] || 0;
      let next = prev + add;
      if (penaltyDates.has(dd.date)) {
        const floor = levelStart(levelForXp(next));
        next = Math.max(floor, next - FADE_PENALTY_XP);
      }
      xp[a] = next;
    });
  }

  const attrs = {};
  ATTR_IDS.forEach(function (a) { attrs[a] = { xp: xp[a], level: levelForXp(xp[a]) }; });
  const totalXp = ATTR_IDS.reduce(function (s, a) { return s + xp[a]; }, 0);
  const charLevel = harmonicLevel(ATTR_IDS.map(function (a) { return attrs[a].level; }));
  const rank = rankAt(charLevel);
  const pausedNow = isPausedIn(pauses, today);

  // Индекс формы: среднее за последние 14 дней без пауз (дни считаются по мере отметок, текущий тоже).
  const formDays = allDays.filter(function (dd) { return !dd.paused && dd.form !== null; }).slice(-14);
  const formAvg = formDays.length
    ? Math.round(formDays.reduce(function (s, dd) { return s + dd.form; }, 0) / formDays.length)
    : 0;

  return {
    attrs: attrs,
    totalXp: totalXp,
    charLevel: charLevel,
    level: charLevel,
    form: formAvg,
    formDays: formDays.length,
    rank: rank,
    activated: true,
    activationDate: actDate,
    paused: pausedNow,
    pausedToday: pausedNow
  };
}

function invalidate() { cache = null; cacheTime = 0; }

async function charState(plugin) {
  const p = plugin || bound;
  const now = Date.now();
  if (cache && (now - cacheTime) < CACHE_TTL_MS) return cache;
  const res = await computeCharState(p);
  cache = res;
  cacheTime = now;
  return res;
}

async function totalXp(plugin) {
  const s = await charState(plugin);
  return s.totalXp;
}

async function attrLevel(plugin, attr) {
  const s = await charState(plugin);
  return s.attrs[attr] ? s.attrs[attr].level : 1;
}

async function charLevel(plugin) {
  const s = await charState(plugin);
  return s.charLevel;
}

async function activate(plugin) {
  const p = plugin || bound;
  const M = mods(p);
  const P = M.profile;
  if (!P || typeof P.activationStatus !== 'function' || typeof P.setActivationDate !== 'function') {
    return { ok: false, error: 'Модуль профиля недоступен.' };
  }
  const st = P.activationStatus({ goals: M.goals, habits: M.habits });
  if (!st || !st.ready) {
    return { ok: false, error: 'Условия активации не выполнены: ' + ((st && st.reasons) ? st.reasons.join('; ') : 'причина неизвестна') };
  }
  if (st.activationDate) return { ok: true, date: st.activationDate, already: true };
  const today = isoToday();
  try {
    P.setActivationDate(today);
    invalidate();
    return { ok: true, date: today };
  } catch (e) {
    return { ok: false, error: (e && e.message) ? String(e.message) : String(e) };
  }
}

async function listPauses(plugin, year) {
  const p = plugin || bound;
  const S = mods(p).storage;
  const y = year || (new Date()).getFullYear();
  const t = await openTableSafe(S, TABLE_PAUSE, y);
  return t && typeof t.all === 'function' ? t.all() : [];
}

async function daysPausedInYear(plugin, year) {
  const list = await listPauses(plugin, year);
  const startYear = year + '-01-01';
  const endYear = year + '-12-31';
  let total = 0;
  list.forEach(function (p) {
    if (!p || !p.from || !p.to) return;
    const a = p.from < startYear ? startYear : p.from;
    const b = p.to > endYear ? endYear : p.to;
    if (a <= b) total += daysInclusive(a, b);
  });
  return total;
}

async function canStartPause(plugin, from, to) {
  if (!from || !to) return { ok: false, error: 'Укажите даты паузы.' };
  if (from > to) return { ok: false, error: 'Дата начала позже даты окончания.' };
  const today = isoToday();
  if (from < today) return { ok: false, error: 'Пауза начинается с сегодняшнего дня или позже.' };

  const p = plugin || bound;
  const S = mods(p).storage;
  const parts = splitByYear(from, to);
  const yearsSet = new Set();
  parts.forEach(function (pt) { yearsSet.add(pt.year); });

  const allPauses = [];
  for (const y of yearsSet) {
    const t = await openTableSafe(S, TABLE_PAUSE, y);
    if (t && typeof t.all === 'function') t.all().forEach(function (p2) { allPauses.push(p2); });
  }

  const active = allPauses.some(function (p2) { return p2.from <= today && today <= p2.to; });
  if (active) return { ok: false, error: 'Уже идёт пауза.' };

  const overlap = allPauses.some(function (p2) { return !(p2.to < from || p2.from > to); });
  if (overlap) return { ok: false, error: 'Выбранные даты пересекаются с уже существующей паузой.' };

  for (const pt of parts) {
    const existing = await daysPausedInYear(p, pt.year);
    const add = daysInclusive(pt.from, pt.to);
    if (!canPauseInYear(existing, add)) {
      return { ok: false, error: 'Превышен лимит паузы в ' + pt.year + ' году (не больше ' + PAUSE_LIMIT_DAYS + ' дней).' };
    }
  }
  return { ok: true, parts: parts };
}

async function addPause(plugin, from, to, reason) {
  const chk = await canStartPause(plugin, from, to);
  if (!chk.ok) return chk;
  const p = plugin || bound;
  const S = mods(p).storage;
  const today = isoToday();
  const created = [];
  for (const pt of chk.parts) {
    const t = await openTableSafe(S, TABLE_PAUSE, pt.year);
    if (!t || typeof t.add !== 'function') return { ok: false, error: 'Не удалось открыть таблицу пауз.' };
    try {
      const rec = t.add({ from: pt.from, to: pt.to, reason: String(reason || '').slice(0, 200), created: today });
      created.push(rec);
    } catch (e) {
      return { ok: false, error: (e && e.message) ? String(e.message) : String(e) };
    }
  }
  invalidate();
  return { ok: true, created: created };
}

async function removePause(plugin, id, year) {
  const p = plugin || bound;
  const S = mods(p).storage;
  const y = year || (new Date()).getFullYear();
  const t = await openTableSafe(S, TABLE_PAUSE, y);
  if (!t || typeof t.remove !== 'function') return { ok: false, error: 'Таблица пауз недоступна.' };
  try {
    t.remove(id);
    invalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e && e.message) ? String(e.message) : String(e) };
  }
}

function registerTables(plugin) {
  const M = mods(plugin);
  const S = M.storage;
  if (!S || typeof S.defineTable !== 'function') return;
  S.defineTable({
    name: TABLE_PAUSE,
    title: 'Паузы',
    folder: PAUSE_FOLDER,
    columns: PAUSE_COLUMNS,
    version: 1,
    history: {},
    migrations: {},
    idPrefix: 'pz'
  });
}

async function selfTest(plugin) {
  const p = plugin || bound;
  const checks = [];

  function add(name, fn) {
    const item = { name: name, ok: false, info: '' };
    try {
      const r = fn();
      if (r && typeof r === 'object' && typeof r.ok === 'boolean') {
        item.ok = r.ok;
        item.info = (r.info === undefined || r.info === null) ? '' : String(r.info);
      } else { item.ok = !!r; }
    } catch (e) {
      item.info = 'Ошибка: ' + ((e && e.message) ? String(e.message) : String(e));
    }
    checks.push(item);
  }

  async function addAsync(name, fn) {
    const item = { name: name, ok: false, info: '' };
    try {
      const r = await fn();
      if (r && typeof r === 'object' && typeof r.ok === 'boolean') {
        item.ok = r.ok;
        item.info = (r.info === undefined || r.info === null) ? '' : String(r.info);
      } else { item.ok = !!r; }
    } catch (e) {
      item.info = 'Ошибка: ' + ((e && e.message) ? String(e.message) : String(e));
    }
    checks.push(item);
  }

  add('levelStart(1) = 0', function () { return { ok: levelStart(1) === 0, info: 'значение: ' + levelStart(1) }; });
  add('levelStart(2) = 400', function () { return { ok: levelStart(2) === 400, info: 'значение: ' + levelStart(2) }; });
  add('levelStart(5) = 2800', function () { return { ok: levelStart(5) === 2800, info: 'значение: ' + levelStart(5) }; });
  add('levelStart(10) = 9600', function () { return { ok: levelStart(10) === 9600, info: 'значение: ' + levelStart(10) }; });
  add('levelStart(20) = 27300', function () { return { ok: levelStart(20) === 27300, info: 'значение: ' + levelStart(20) }; });
  add('levelStart(50) = 135000', function () { return { ok: levelStart(50) === 135000, info: 'значение: ' + levelStart(50) }; });
  add('levelStart(100) = 876013', function () { return { ok: levelStart(100) === 876013, info: 'значение: ' + levelStart(100) }; });
  add('levelCost(2) = 400', function () { return { ok: levelCost(2) === 400, info: 'значение: ' + levelCost(2) }; });
  add('levelCost(5) = 1000', function () { return { ok: levelCost(5) === 1000, info: 'значение: ' + levelCost(5) }; });
  add('Монотонность уровня: 2..100 растёт', function () {
    for (let L = 2; L <= 100; L++) {
      if (!(levelStart(L) > levelStart(L - 1))) return { ok: false, info: 'нарушено на уровне ' + L };
    }
    return { ok: true, info: '2..100 монотонно' };
  });
  add('levelForXp: 0;399;400 → 1;1;2', function () {
    const ok = levelForXp(0) === 1 && levelForXp(399) === 1 && levelForXp(400) === 2;
    return { ok: ok, info: levelForXp(0) + '; ' + levelForXp(399) + '; ' + levelForXp(400) };
  });
  add('levelForXp: 2799;2800 → 4;5', function () {
    const ok = levelForXp(2799) === 4 && levelForXp(2800) === 5;
    return { ok: ok, info: levelForXp(2799) + '; ' + levelForXp(2800) };
  });
  add('levelForXp: 9599;9600 → 9;10', function () {
    const ok = levelForXp(9599) === 9 && levelForXp(9600) === 10;
    return { ok: ok, info: levelForXp(9599) + '; ' + levelForXp(9600) };
  });
  add('Ранг 1;9 → E', function () {
    const ok = rankAt(1) === 'E' && rankAt(9) === 'E';
    return { ok: ok, info: rankAt(1) + '; ' + rankAt(9) };
  });
  add('Ранг 10;24 → D', function () {
    const ok = rankAt(10) === 'D' && rankAt(24) === 'D';
    return { ok: ok, info: rankAt(10) + '; ' + rankAt(24) };
  });
  add('Ранг 25;49 → C', function () {
    const ok = rankAt(25) === 'C' && rankAt(49) === 'C';
    return { ok: ok, info: rankAt(25) + '; ' + rankAt(49) };
  });
  add('Ранг 50;74 → B', function () {
    const ok = rankAt(50) === 'B' && rankAt(74) === 'B';
    return { ok: ok, info: rankAt(50) + '; ' + rankAt(74) };
  });
  add('Ранг 75;94 → A', function () {
    const ok = rankAt(75) === 'A' && rankAt(94) === 'A';
    return { ok: ok, info: rankAt(75) + '; ' + rankAt(94) };
  });
  add('Ранг 95;99 → S', function () {
    const ok = rankAt(95) === 'S' && rankAt(99) === 'S';
    return { ok: ok, info: rankAt(95) + '; ' + rankAt(99) };
  });
  add('Ранг 100 → Парагон', function () {
    return { ok: rankAt(100) === 'Парагон', info: 'значение: ' + rankAt(100) };
  });
  add('Гармоническое: шесть единиц → 1', function () {
    const v = harmonicLevel([1, 1, 1, 1, 1, 1]);
    return { ok: v === 1, info: 'значение: ' + v };
  });
  add('Гармоническое: шесть десяток → 10', function () {
    const v = harmonicLevel([10, 10, 10, 10, 10, 10]);
    return { ok: v === 10, info: 'значение: ' + v };
  });
  add('Гармоническое: 10 × 5 и 1 → 4', function () {
    const v = harmonicLevel([10, 10, 10, 10, 10, 1]);
    return { ok: v === 4, info: 'значение: ' + v };
  });
  add('formIndex: 0 из 360 = 0', function () {
    const v = formIndex(0, 6);
    return { ok: v === 0, info: 'значение: ' + v };
  });
  add('formIndex: 180 из 360 = 50', function () {
    const v = formIndex(180, 6);
    return { ok: v === 50, info: 'значение: ' + v };
  });
  add('formIndex: 360 из 360 = 100', function () {
    const v = formIndex(360, 6);
    return { ok: v === 100, info: 'значение: ' + v };
  });
  add('formIndex: 90 из 180 = 50', function () {
    const v = formIndex(90, 3);
    return { ok: v === 50, info: 'значение: ' + v };
  });
  add('daysInclusive: 1..1 = 1', function () {
    const v = daysInclusive('2026-01-01', '2026-01-01');
    return { ok: v === 1, info: 'значение: ' + v };
  });
  add('daysInclusive: 29.12.26..3.01.27 = 6', function () {
    const v = daysInclusive('2026-12-29', '2027-01-03');
    return { ok: v === 6, info: 'значение: ' + v };
  });
  add('splitByYear: 29.12.26..3.01.27 → 2 части', function () {
    const parts = splitByYear('2026-12-29', '2027-01-03');
    return { ok: parts.length === 2 && parts[0].to === '2026-12-31' && parts[1].from === '2027-01-01', info: JSON.stringify(parts) };
  });
  add('canPauseInYear: 28 + 2 = да', function () {
    return { ok: canPauseInYear(28, 2) === true, info: '' };
  });
  add('canPauseInYear: 29 + 2 = нет', function () {
    return { ok: canPauseInYear(29, 2) === false, info: '' };
  });

  await addAsync('Хранилище: engine.pause открывается', async function () {
    const S = mods(p).storage;
    const t = await openTableSafe(S, TABLE_PAUSE, (new Date()).getFullYear());
    if (!t) return { ok: false, info: 'не удалось открыть' };
    return { ok: true, info: 'записей: ' + (typeof t.count === 'function' ? t.count() : 'н/д') };
  });
  await addAsync('Хранилище: habits.list открывается', async function () {
    const S = mods(p).storage;
    const t = await openTableSafe(S, 'habits.list', 2000);
    if (!t) return { ok: false, info: 'не удалось открыть' };
    return { ok: true, info: 'записей: ' + (typeof t.count === 'function' ? t.count() : 'н/д') };
  });

  let pass = 0;
  for (let i = 0; i < checks.length; i++) { if (checks[i].ok) pass++; }
  return { passed: pass, total: checks.length, checks: checks };
}

function buildReport(res) {
  const lines = [];
  lines.push('САМОТЕСТ ДВИЖКА');
  lines.push('Время: ' + new Date().toLocaleString('ru-RU'));
  const ver = (bound && bound.manifest && bound.manifest.version) ? bound.manifest.version : 'неизвестна';
  lines.push('Версия плагина: ' + ver);
  lines.push('');
  lines.push('РЕЗУЛЬТАТ: ' + (res ? (res.passed + ' из ' + res.total) : 'нет данных'));
  lines.push('');
  const ch = (res && res.checks) ? res.checks : [];
  for (let i = 0; i < ch.length; i++) {
    lines.push((ch[i].ok ? 'OK      ' : 'ОШИБКА  ') + (i + 1) + '. ' + ch[i].name);
    if (ch[i].info) lines.push('            ' + ch[i].info);
  }
  return lines.join('\n');
}

function showReport(text) {
  const M = mods(bound);
  const ui = M.ui;
  let modal = null;
  if (ui && typeof ui.openModal === 'function') {
    try {
      modal = ui.openModal({
        title: 'Самотест движка',
        width: 780,
        content: function (body) {
          const ta = document.createElement('textarea');
          ta.className = 'kai-textarea';
          ta.style.width = '100%';
          ta.style.minHeight = '440px';
          ta.style.fontFamily = 'monospace';
          ta.style.fontSize = '12px';
          ta.readOnly = true;
          ta.value = text;
          body.appendChild(ta);
        },
        buttons: [
          {
            label: 'Копировать отчёт',
            kind: 'primary',
            icon: 'copy',
            onClick: function () {
              let pr = null;
              try {
                if (bound && typeof bound.copyText === 'function') pr = bound.copyText(text);
              } catch (e) { pr = null; }
              let ok = false;
              if (pr && typeof pr.then === 'function') {
                pr.then(function (r) { try { new obsidian.Notice(r ? 'Отчёт скопирован' : 'Не удалось скопировать', 3000); } catch (e) {} });
                return;
              }
              try { navigator.clipboard.writeText(text); ok = true; } catch (e) { ok = false; }
              try { new obsidian.Notice(ok ? 'Отчёт скопирован' : 'Не удалось скопировать', 3000); } catch (e) {}
            }
          },
          {
            label: 'Закрыть',
            kind: 'secondary',
            onClick: function () { if (modal) modal.close(); }
          }
        ]
      });
      return;
    } catch (e) {
      console.error('[Kairos] engine showReport:', e);
    }
  }
  try { navigator.clipboard.writeText(text); } catch (e) {}
  try { new obsidian.Notice('Самотест движка:\n' + text.slice(0, 400), 20000); } catch (e) {}
}

async function openReport(plugin) {
  bound = plugin || bound;
  try { new obsidian.Notice('Самотест движка запущен…', 2000); } catch (e) {}
  let res;
  try {
    res = await selfTest(bound);
  } catch (e) {
    res = { passed: 0, total: 0, checks: [{ name: 'Сбой выполнения', ok: false, info: (e && e.message) ? String(e.message) : String(e) }] };
  }
  const text = buildReport(res);
  showReport(text);
  return text;
}

function init(plugin) {
  bound = plugin || null;
  try { registerTables(plugin); } catch (e) { console.error('[Kairos] engine registerTables:', e); }
  try {
    plugin.addCommand({
      id: 'engine-selftest',
      name: 'Самотест движка',
      callback: function () { return openReport(plugin); }
    });
  } catch (e) { console.error('[Kairos] engine addCommand:', e); }
  console.log('[Kairos] engine 0.5.0: инициализирован');
}

function dispose() { bound = null; invalidate(); }

module.exports = {
  init: init,
  dispose: dispose,
  selfTest: selfTest,
  openReport: openReport,
  charState: charState,
  totalXp: totalXp,
  attrLevel: attrLevel,
  charLevel: charLevel,
  rankAt: rankAt,
  levelStart: levelStart,
  levelCost: levelCost,
  levelForXp: levelForXp,
  formIndex: formIndex,
  activate: activate,
  isActivated: isActivated,
  activationDate: activationDateStr,
  listPauses: listPauses,
  daysPausedInYear: daysPausedInYear,
  canStartPause: canStartPause,
  addPause: addPause,
  removePause: removePause,
  invalidate: invalidate,
  ATTR_IDS: ATTR_IDS,
  LIMITS: { xpPerAttr: XP_PER_ATTR_MAX, maxLevel: MAX_LEVEL, fadeDays: FADE_DAYS, formLimit: FORM_LIMIT, fadePenalty: FADE_PENALTY_XP, pauseLimitDays: PAUSE_LIMIT_DAYS }
};

/* ===== KAI-PATCH-H5-FIX НАЧАЛО ===== */
/* Исправляет: levelStart (промежуточные точки 3, 4), levelCost (правильная стоимость),
   rankAt (возвращает строку вместо объекта), engine.pause (без maxLength). */
(function () {
  if (typeof module === 'undefined' || !module.exports) return;
  const M = module.exports;
  const MAXLV = (M.LIMITS && M.LIMITS.maxLevel) || 100;
  const TP2 = [
    [1, 0], [2, 400], [3, 1000], [4, 1800], [5, 2800],
    [10, 9600], [20, 27300], [30, 52000], [50, 135000],
    [75, 358000], [90, 616000], [95, 735000], [100, 876013]
  ];
  // Порог уровня для выбранного срока: базовая таблица рассчитана на 30 лет,
  // при другом сроке все пороги умножаются на (срок / 30).
  function levelStart2(level) {
    const base = baseLevelStart2(level);
    const k = horizonScale();
    return k === 1 ? base : Math.round(base * k);
  }
  function baseLevelStart2(level) {
    const L = Math.max(1, Math.min(MAXLV, Math.floor(level)));
    if (L <= 1) return 0;
    for (let i = 0; i < TP2.length; i++) { if (L === TP2[i][0]) return TP2[i][1]; }
    for (let i = 1; i < TP2.length; i++) {
      if (L < TP2[i][0]) {
        const L0 = TP2[i - 1][0], T0 = TP2[i - 1][1];
        const L1 = TP2[i][0], T1 = TP2[i][1];
        if (T0 === 0) return Math.round(T1 * (L - L0) / (L1 - L0));
        return Math.round(T0 * Math.pow(T1 / T0, (L - L0) / (L1 - L0)));
      }
    }
    return TP2[TP2.length - 1][1];
  }
  function levelCost2(level) {
    const L = Math.max(1, Math.floor(level));
    if (L <= 1) return 0;
    return levelStart2(L) - levelStart2(L - 1);
  }
  function levelForXp2(xp) {
    const x = Math.max(0, Math.floor(xp));
    if (x < levelStart2(2)) return 1;
    let lo = 1, hi = MAXLV;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (levelStart2(mid) <= x) lo = mid; else hi = mid - 1;
    }
    return lo;
  }
  function fallbackRank2(level) {
    const L = Math.max(1, Math.min(100, Math.floor(level)));
    if (L >= 100) return 'Парагон';
    if (L >= 95) return 'S';
    if (L >= 75) return 'A';
    if (L >= 50) return 'B';
    if (L >= 25) return 'C';
    if (L >= 10) return 'D';
    return 'E';
  }
  function normalizeRank(r) {
    if (r === null || r === undefined) return '';
    if (typeof r === 'string') return r;
    if (typeof r === 'number') return String(r);
    if (typeof r === 'object') {
      const keys = ['name', 'title', 'label', 'id', 'code', 'rank'];
      for (let i = 0; i < keys.length; i++) {
        const v = r[keys[i]];
        if (v !== undefined && v !== null && String(v) !== '') return String(v);
      }
    }
    return '';
  }
  function getCore() {
    try {
      const mm = bound && bound.pg && bound.pg.modules;
      if (!mm) return null;
      if (typeof mm.get === 'function') return mm.get('core') || null;
      return mm.core || null;
    } catch (e) { return null; }
  }
  function rankAt2(level) {
    const c = getCore();
    if (c && typeof c.rankForLevel === 'function') {
      try {
        const r = c.rankForLevel(level);
        const s = normalizeRank(r);
        if (s) return s;
      } catch (e) {}
    }
    return fallbackRank2(level);
  }

  const COL_V2 = [
    { name: 'from', type: 'date', required: true },
    { name: 'to', type: 'date', required: true },
    { name: 'reason', type: 'str' },
    { name: 'created', type: 'date' }
  ];

  function applyGlobals() {
    try { levelStart = levelStart2; } catch (e) {}
    try { levelForXp = levelForXp2; } catch (e) {}
    try { levelCost = levelCost2; } catch (e) {}
    try { rankAt = rankAt2; } catch (e) {}
    M.levelStart = levelStart2;
    M.levelCost = levelCost2;
    M.levelForXp = levelForXp2;
    M.rankAt = rankAt2;
  }
  applyGlobals();

  function getStorage(plugin) {
    try {
      const mm = (plugin || bound) && (plugin || bound).pg && (plugin || bound).pg.modules;
      if (!mm) return null;
      if (typeof mm.get === 'function') return mm.get('storage') || null;
      return mm.storage || null;
    } catch (e) { return null; }
  }

  function registerNewPause(plugin) {
    try {
      const S = getStorage(plugin);
      if (!S || typeof S.defineTable !== 'function') return;
      S.defineTable({
        name: 'engine.pause',
        title: 'Паузы',
        folder: '00 Система/Движок/Паузы',
        columns: COL_V2,
        version: 2,
        history: { 1: 'стартовая' },
        migrations: {},
        idPrefix: 'pz'
      });
    } catch (e) { /* таблица уже объявлена в registerTables — это нормально */ }
  }

  const prevInit = M.init;
  if (typeof prevInit === 'function') {
    const wrapInit = function (plugin) {
      prevInit(plugin);
      registerNewPause(plugin);
      try { if (M.invalidate) M.invalidate(); } catch (e) {}
    };
    M.init = wrapInit;
    try { init = wrapInit; } catch (e) {}
  }

  const prevSelfTest = M.selfTest;
  if (typeof prevSelfTest === 'function') {
    M.selfTest = async function (plugin) {
      const r = await prevSelfTest(plugin);
      const extra = { name: 'Диагностика: open(engine.pause, текущий год)', ok: false, info: '' };
      try {
        const S = getStorage(plugin);
        if (!S) throw new Error('storage недоступен');
        if (typeof S.open !== 'function') throw new Error('storage.open недоступен');
        const y = new Date().getFullYear();
        let t;
        try {
          t = S.open('engine.pause', y);
          if (t && typeof t.then === 'function') t = await t;
        } catch (e) {
          extra.info = 'исключение open: ' + ((e && e.message) ? String(e.message) : String(e));
          throw e;
        }
        if (!t) throw new Error('open вернул ' + (t === null ? 'null' : typeof t));
        if (typeof t.all !== 'function') throw new Error('open вернул объект без .all');
        extra.ok = true;
        extra.info = 'ok; записей: ' + (typeof t.count === 'function' ? t.count() : '?');
      } catch (e) {
        if (!extra.info) extra.info = (e && e.message) ? String(e.message) : String(e);
      }
      if (!Array.isArray(r.checks)) r.checks = [];
      r.checks.push(extra);
      if (extra.ok) r.passed = (r.passed || 0) + 1;
      r.total = (r.total || 0) + 1;
      return r;
    };
  }

  console.log('[Kairos] engine H5-FIX: levelStart/levelCost/rankAt/engine.pause исправлены');
})();
/* ===== KAI-PATCH-H5-FIX КОНЕЦ ===== */

/* ===== KAI-PATCH-H5-DIAG НАЧАЛО ===== */
/* Диагностика engine.pause: переопределяет глобальную selfTest и экспортируемую. */
(function () {
  if (typeof module === 'undefined' || !module.exports) return;
  const M = module.exports;

  function getStorage(plugin) {
    try {
      const mm = (plugin || bound) && (plugin || bound).pg && (plugin || bound).pg.modules;
      if (!mm) return null;
      if (typeof mm.get === 'function') return mm.get('storage') || null;
      return mm.storage || null;
    } catch (e) { return null; }
  }

  function fmtErr(e) {
    if (!e) return 'нет ошибки';
    let s = (e.message) ? String(e.message) : String(e);
    if (e.errors && e.errors.length) { s += ' | errors: ' + e.errors.join('; '); }
    if (e.stack) {
      const line = String(e.stack).split('\n')[1];
      if (line) s += ' | ' + line.trim();
    }
    return s;
  }

  async function tryOpen(S, name, year) {
    if (!S) return { ok: false, info: 'storage недоступен' };
    if (typeof S.open !== 'function') return { ok: false, info: 'storage.open недоступен' };
    try {
      let t = S.open(name, year);
      if (t && typeof t.then === 'function') t = await t;
      if (!t) return { ok: false, info: 'open вернул ' + (t === null ? 'null' : typeof t) };
      if (typeof t.all !== 'function') return { ok: false, info: 'объект без .all; ключи: ' + Object.keys(t).join(',') };
      const cols = t.def && t.def.columns ? t.def.columns.map(function (c) { return c.name + ':' + c.type; }).join(',') : '?';
      return { ok: true, info: 'записей: ' + (typeof t.count === 'function' ? t.count() : '?') + '; колонки: ' + cols };
    } catch (e) {
      return { ok: false, info: 'исключение: ' + fmtErr(e) };
    }
  }

  function wrapSelfTest(prev) {
    return async function (plugin) {
      const r = await prev(plugin);
      if (!r || typeof r !== 'object') return r;
      if (!Array.isArray(r.checks)) r.checks = [];
      const S = getStorage(plugin);
      const y = new Date().getFullYear();

      const t1 = await tryOpen(S, 'engine.pause', 2000);
      r.checks.push({ name: 'Диагностика: open(engine.pause, 2000)', ok: t1.ok, info: t1.info });
      if (t1.ok) r.passed = (r.passed || 0) + 1;
      r.total = (r.total || 0) + 1;

      const t2 = await tryOpen(S, 'engine.pause', y);
      r.checks.push({ name: 'Диагностика: open(engine.pause, ' + y + ')', ok: t2.ok, info: t2.info });
      if (t2.ok) r.passed = (r.passed || 0) + 1;
      r.total = (r.total || 0) + 1;

      let regInfo = '';
      let regOk = false;
      try {
        if (!S || typeof S.defineTable !== 'function') { regInfo = 'defineTable недоступен'; }
        else {
          S.defineTable({
            name: 'engine.pause.diag',
            title: 'Диагностика пауз',
            folder: '00 Система/Движок/Диагностика',
            columns: [
              { name: 'from', type: 'date', required: true },
              { name: 'to', type: 'date', required: true },
              { name: 'reason', type: 'str' },
              { name: 'created', type: 'date' }
            ],
            version: 1,
            history: ['1'],
            migrations: {},
            idPrefix: 'dg'
          });
          const t3 = await tryOpen(S, 'engine.pause.diag', 2000);
          regOk = t3.ok;
          regInfo = (t3.ok ? 'схема с from/to зарегистрирована; ' : 'схема зарегистрирована, но не открылась; ') + t3.info;
        }
      } catch (e) {
        regOk = false;
        regInfo = 'исключение defineTable: ' + fmtErr(e);
      }
      r.checks.push({ name: 'Диагностика: повторная регистрация схемы (from/to)', ok: regOk, info: regInfo });
      if (regOk) r.passed = (r.passed || 0) + 1;
      r.total = (r.total || 0) + 1;

      return r;
    };
  }

  const prevM = M.selfTest;
  if (typeof prevM === 'function') {
    const wrapped = wrapSelfTest(prevM);
    M.selfTest = wrapped;
    try { selfTest = wrapped; } catch (e) {}
  }

  console.log('[Kairos] engine H5-DIAG: диагностика engine.pause активна');
})();
/* ===== KAI-PATCH-H5-DIAG КОНЕЦ ===== */

/* ===== KAI-PATCH-H5-FIX2 НАЧАЛО ===== */
/* Подбор рабочего формата defineTable методом проб и установка engine.pause. */
(function () {
  if (typeof module === 'undefined' || !module.exports) return;
  const M = module.exports;

  const COLUMNS = [
    { name: 'from', type: 'date', required: true },
    { name: 'to', type: 'date', required: true },
    { name: 'reason', type: 'str' },
    { name: 'created', type: 'date' }
  ];

  function getStorage(plugin) {
    try {
      const mm = (plugin || bound) && (plugin || bound).pg && (plugin || bound).pg.modules;
      if (!mm) return null;
      if (typeof mm.get === 'function') return mm.get('storage') || null;
      return mm.storage || null;
    } catch (e) { return null; }
  }

  function msgErr(e) {
    if (!e) return 'нет ошибки';
    let s = (e.message) ? String(e.message) : String(e);
    if (e.errors && e.errors.length) s += ' [' + e.errors.join('; ') + ']';
    return s;
  }

  async function tryOpen(S, name, year) {
    if (!S || typeof S.open !== 'function') return { ok: false, error: 'storage.open недоступен' };
    try {
      let t = S.open(name, year);
      if (t && typeof t.then === 'function') t = await t;
      if (!t) return { ok: false, error: 'open вернул null' };
      if (typeof t.all !== 'function') return { ok: false, error: 'объект без .all' };
      return { ok: true, table: t };
    } catch (e) { return { ok: false, error: msgErr(e) }; }
  }

  function tryRegister(S, name, folder, params) {
    try {
      const def = {
        name: name,
        title: 'Проба формата',
        folder: folder,
        columns: COLUMNS,
        idPrefix: 'pb'
      };
      if ('version' in params) def.version = params.version;
      if ('history' in params) def.history = params.history;
      if ('migrations' in params) def.migrations = params.migrations;
      if (!('migrations' in params)) def.migrations = {};
      S.defineTable(def);
      return { ok: true };
    } catch (e) { return { ok: false, error: msgErr(e) }; }
  }

  const VARIANTS = [
    { id: 'A v1_history=[]',         params: { version: 1, history: [], migrations: {} } },
    { id: 'B v1_без_history',        params: { version: 1 } },
    { id: 'C v0_history=[]',         params: { version: 0, history: [], migrations: {} } },
    { id: 'D v1_history=["1 ..."]',  params: { version: 1, history: {}, migrations: {} } },
    { id: 'E v2_history=["1 ..."]',  params: { version: 2, history: {}, migrations: {} } }
  ];

  async function probeFormat(S) {
    const results = [];
    let winner = null;
    const letters = ['a', 'b', 'c', 'd', 'e'];
    for (let i = 0; i < VARIANTS.length; i++) {
      const v = VARIANTS[i];
      const name = 'engine.probe' + letters[i];
      const reg = tryRegister(S, name, '00 Система/Движок/Пробы', v.params);
      if (!reg.ok) {
        results.push({ id: v.id, step: 'register', ok: false, info: reg.error });
        continue;
      }
      const op = await tryOpen(S, name, 2000);
      if (!op.ok) {
        results.push({ id: v.id, step: 'open', ok: false, info: op.error });
        continue;
      }
      results.push({ id: v.id, step: 'ok', ok: true, info: 'open прошёл, записей: ' + op.table.count() });
      if (!winner) winner = v;
    }
    return { winner: winner, results: results };
  }

  async function installEnginePause(plugin) {
    const S = getStorage(plugin);
    if (!S) return { ok: false, info: 'storage недоступен' };
    const cur = await tryOpen(S, 'engine.pause', 2000);
    if (cur.ok) return { ok: true, info: 'уже работает' };

    const probed = await probeFormat(S);
    if (!probed.winner) {
      const summary = probed.results.map(function (r) { return r.id + ' -> ' + r.step + ': ' + (r.info || ''); }).join(' | ');
      return { ok: false, info: 'ни один формат не подошёл: ' + summary };
    }

    const reg = tryRegister(S, 'engine.pause', '00 Система/Движок/Паузы', probed.winner.params);
    if (!reg.ok) return { ok: false, info: 'engine.pause: ' + reg.error + ' (формат ' + probed.winner.id + ')' };

    const chk = await tryOpen(S, 'engine.pause', 2000);
    if (!chk.ok) return { ok: false, info: 'зарегистрировано, но не открылось: ' + chk.error };
    return { ok: true, info: 'формат «' + probed.winner.id + '»; open прошёл' };
  }

  const prevSelfTest = M.selfTest;
  if (typeof prevSelfTest === 'function') {
    const wrapped = async function (plugin) {
      const base = await prevSelfTest(plugin);
      if (!base || typeof base !== 'object') return base;
      const cleanChecks = (base.checks || []).filter(function (c) {
        return !String(c.name || '').startsWith('Диагностика:');
      });
      let passed = 0;
      for (let i = 0; i < cleanChecks.length; i++) { if (cleanChecks[i].ok) passed++; }

      const inst = await installEnginePause(plugin);
      cleanChecks.push({ name: 'engine.pause: установка схемы', ok: inst.ok, info: inst.info });
      if (inst.ok) passed++;

      const S = getStorage(plugin);
      const y1 = 2000;
      const y2 = new Date().getFullYear();
      const o1 = await tryOpen(S, 'engine.pause', y1);
      cleanChecks.push({ name: 'engine.pause открывается за ' + y1, ok: o1.ok, info: o1.ok ? ('записей: ' + o1.table.count()) : o1.error });
      if (o1.ok) passed++;
      const o2 = await tryOpen(S, 'engine.pause', y2);
      cleanChecks.push({ name: 'engine.pause открывается за ' + y2, ok: o2.ok, info: o2.ok ? ('записей: ' + o2.table.count()) : o2.error });
      if (o2.ok) passed++;

      base.checks = cleanChecks;
      base.passed = passed;
      base.total = cleanChecks.length;
      return base;
    };
    M.selfTest = wrapped;
    try { selfTest = wrapped; } catch (e) {}
  }

  const prevInit = M.init;
  if (typeof prevInit === 'function') {
    M.init = async function (plugin) {
      try { await prevInit(plugin); } catch (e) { console.error('[Kairos] engine prev init:', e); }
      try { await installEnginePause(plugin); } catch (e) { console.warn('[Kairos] installEnginePause at init:', e); }
    };
  }

  console.log('[Kairos] engine H5-FIX2: подбор формата engine.pause активен');
})();
/* ===== KAI-PATCH-H5-FIX2 КОНЕЦ ===== */

/* ===== KAI-PATCH-6 НАЧАЛО ===== */
/* Учёт XP за цели года в engine.charState. */
(function () {
  if (typeof module === 'undefined' || !module.exports) return;
  const M = module.exports;
  const ATTRS = ['health', 'intellect', 'spirit', 'social', 'career', 'finance'];

  function getGoals(plugin) {
    try {
      const mm = (plugin || bound) && (plugin || bound).pg && (plugin || bound).pg.modules;
      if (!mm) return null;
      if (typeof mm.get === 'function') return mm.get('goals') || null;
      return mm.goals || null;
    } catch (e) { return null; }
  }

  function harmonize(levels) {
    const arr = (levels || []).map(function (l) { return Math.max(1, Math.floor(l) || 1); });
    if (!arr.length) return 1;
    let s = 0;
    arr.forEach(function (x) { s += 1 / x; });
    return Math.floor(arr.length / s);
  }

  const prevChar = M.charState;
  if (typeof prevChar === 'function') {
    M.charState = async function (plugin) {
      const base = await prevChar(plugin);
      if (!base || !base.activated) return base;
      const G = getGoals(plugin);
      if (!G || typeof G.earnedForAttr !== 'function') return base;
      const out = JSON.parse(JSON.stringify(base));
      let any = false;
      for (let i = 0; i < ATTRS.length; i++) {
        const a = ATTRS[i];
        let earned = 0;
        try { earned = await G.earnedForAttr(plugin, a); } catch (e) { earned = 0; }
        if (earned > 0 && out.attrs && out.attrs[a]) {
          out.attrs[a].xp = (Number(out.attrs[a].xp) || 0) + earned;
          out.attrs[a].level = (typeof M.levelForXp === 'function') ? M.levelForXp(out.attrs[a].xp) : out.attrs[a].level;
          any = true;
        }
      }
      if (!any) return out;
      out.totalXp = ATTRS.reduce(function (s, a) { return s + (Number(out.attrs[a].xp) || 0); }, 0);
      out.charLevel = harmonize(ATTRS.map(function (a) { return out.attrs[a].level; }));
      out.rank = (typeof M.rankAt === 'function') ? M.rankAt(out.charLevel) : out.rank;
      return out;
    };
  }

  const prevTotal = M.totalXp;
  if (typeof prevTotal === 'function') {
    M.totalXp = async function (plugin) {
      const s = await M.charState(plugin);
      return (s && typeof s.totalXp === 'number') ? s.totalXp : 0;
    };
  }
  const prevAttr = M.attrLevel;
  if (typeof prevAttr === 'function') {
    M.attrLevel = async function (plugin, attr) {
      const s = await M.charState(plugin);
      return (s && s.attrs && s.attrs[attr]) ? s.attrs[attr].level : 1;
    };
  }
  const prevCharLvl = M.charLevel;
  if (typeof prevCharLvl === 'function') {
    M.charLevel = async function (plugin) {
      const s = await M.charState(plugin);
      return (s && typeof s.charLevel === 'number') ? s.charLevel : 1;
    };
  }

  console.log('[Kairos] engine KAI-PATCH-6: учёт XP целей активен');
})();
/* ===== KAI-PATCH-6 КОНЕЦ ===== */

/* ===== Срок достижения 100 уровня ===== */
(function () {
  if (typeof module === 'undefined' || !module.exports) return;
  const M = module.exports;
  const SETTINGS_KEY = 'engine';

  async function loadHorizon(plugin) {
    try {
      if (!plugin || typeof plugin.loadData !== 'function') return horizonYears;
      const d = await plugin.loadData();
      const s = d && typeof d === 'object' ? d[SETTINGS_KEY] : null;
      horizonYears = normHorizon(s && s.horizonYears);
    } catch (e) {
      console.warn('[Kairos] engine loadHorizon:', e);
      horizonYears = BASE_HORIZON_YEARS;
    }
    invalidate();
    return horizonYears;
  }

  async function setHorizonYears(plugin, years) {
    const n = normHorizon(years);
    horizonYears = n;
    invalidate();
    const p = plugin || bound;
    if (p && typeof p.loadData === 'function' && typeof p.saveData === 'function') {
      const d = (await p.loadData()) || {};
      const s = d[SETTINGS_KEY] && typeof d[SETTINGS_KEY] === 'object' ? d[SETTINGS_KEY] : {};
      s.horizonYears = n;
      d[SETTINGS_KEY] = s;
      await p.saveData(d);
    }
    return n;
  }

  M.BASE_HORIZON_YEARS = BASE_HORIZON_YEARS;
  M.HORIZON_LIMITS = { min: HORIZON_MIN_YEARS, max: HORIZON_MAX_YEARS };
  M.getHorizonYears = function () { return horizonYears; };
  M.setHorizonYears = setHorizonYears;
  M.loadHorizon = loadHorizon;

  // Самотест движка сверяет пороги базовой 30-летней таблицы: на время теста срок = 30.
  const prevSelfTest = M.selfTest;
  if (typeof prevSelfTest === 'function') {
    const wrapped = async function (plugin) {
      const keep = horizonYears;
      horizonYears = BASE_HORIZON_YEARS;
      invalidate();
      try { return await prevSelfTest.apply(this, arguments); }
      finally { horizonYears = keep; invalidate(); }
    };
    M.selfTest = wrapped;
    try { selfTest = wrapped; } catch (e) {}
  }

  const prevInit = M.init;
  M.init = async function (plugin) {
    if (typeof prevInit === 'function') await prevInit.apply(this, arguments);
    await loadHorizon(plugin);
  };
})();
