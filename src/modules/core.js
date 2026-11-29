'use strict';
// Kairos OS · core.js · константы и чистые функции: атрибуты, ранги, даты, версии.
const SCHEMA_VERSION = 1;
const ATTRIBUTES = [
  { id: 'health', name: 'Здоровье', icon: 'heart' },
  { id: 'intellect', name: 'Интеллект', icon: 'bulb' },
  { id: 'spirit', name: 'Духовность', icon: 'sparkle' },
  { id: 'social', name: 'Социум', icon: 'users' },
  { id: 'career', name: 'Карьера', icon: 'briefcase' },
  { id: 'finance', name: 'Финансы', icon: 'coin' }
];
const RANKS = [
  { id: 'E', name: 'E', min: 1, max: 9 },
  { id: 'D', name: 'D', min: 10, max: 24 },
  { id: 'C', name: 'C', min: 25, max: 49 },
  { id: 'B', name: 'B', min: 50, max: 74 },
  { id: 'A', name: 'A', min: 75, max: 94 },
  { id: 'S', name: 'S', min: 95, max: 99 },
  { id: 'P', name: 'Парагон', min: 100, max: 100 }
];
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
function clamp(x, lo, hi) {
  x = Number(x);
  if (!isFinite(x)) return lo;
  return Math.min(hi, Math.max(lo, x));
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function pad4(n) { return ('0000' + n).slice(-4); }
function toDateStr(d) {
  return pad4(d.getFullYear()) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function parseDateStr(s) {
  if (typeof s !== 'string') return null;
  const m = DATE_RE.exec(s);
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}
function dayNumber(s) {
  if (!parseDateStr(s)) return NaN;
  const m = DATE_RE.exec(s);
  return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000);
}
function addDays(s, n) {
  const k = dayNumber(s);
  if (isNaN(k)) return null;
  const d = new Date((k + Math.round(n)) * 86400000);
  return pad4(d.getUTCFullYear()) + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
}
function daysBetween(a, b) {
  return dayNumber(b) - dayNumber(a);
}
function workDate(now, endHour) {
  const h = endHour === undefined || endHour === null ? 4 : clamp(endHour, 0, 6);
  return toDateStr(new Date(now.getTime() - h * 3600000));
}
function uid(len) {
  len = len || 8;
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  const buf = new Uint32Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(buf);
  else for (let i = 0; i < len; i++) buf[i] = Math.floor(Math.random() * 4294967296);
  for (let i = 0; i < len; i++) out += chars.charAt(buf[i] % chars.length);
  return out;
}
function compareVersions(a, b) {
  const pa = String(a).split('.').map(function (x) { return parseInt(x, 10) || 0; });
  const pb = String(b).split('.').map(function (x) { return parseInt(x, 10) || 0; });
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
}
function rankForLevel(level) {
  const l = Math.floor(clamp(level, 1, 100));
  for (let i = 0; i < RANKS.length; i++) {
    if (l >= RANKS[i].min && l <= RANKS[i].max) return RANKS[i];
  }
  return RANKS[0];
}
function selfTest() {
  const out = [];
  const t = function (name, fn) {
    let ok = false, detail = '';
    try {
      const r = fn();
      ok = r === true;
      detail = ok ? '' : String(r);
    } catch (e) {
      detail = 'исключение: ' + (e && e.message ? e.message : e);
    }
    out.push({ name: name, ok: ok, detail: detail });
  };
  t('clamp ограничивает значения', function () {
    return (clamp(5, 0, 3) === 3 && clamp(-1, 0, 3) === 0 && clamp(2, 0, 3) === 2 && clamp(NaN, 1, 3) === 1) || 'неверный clamp';
  });
  t('toDateStr даёт локальную дату', function () {
    return toDateStr(new Date(2026, 10, 13, 23, 59)) === '2026-11-13' || toDateStr(new Date(2026, 10, 13, 23, 59));
  });
  t('parseDateStr принимает верные и отвергает неверные даты', function () {
    const d = parseDateStr('2026-11-13');
    return (!!d && d.getFullYear() === 2026 && d.getMonth() === 10 && d.getDate() === 13 &&
      parseDateStr('2026-02-30') === null && parseDateStr('2026-13-01') === null && parseDateStr('abc') === null) || 'ошибка разбора';
  });
  t('addDays: переход года и високосный год', function () {
    return (addDays('2026-12-31', 1) === '2027-01-01' && addDays('2024-02-28', 1) === '2024-02-29' &&
      addDays('2026-03-01', -1) === '2026-02-28') || 'ошибка addDays';
  });
  t('daysBetween считает дни', function () {
    return (daysBetween('2026-01-01', '2026-12-31') === 364 && daysBetween('2024-02-28', '2024-03-01') === 2 &&
      daysBetween('2026-05-05', '2026-05-05') === 0) || 'ошибка daysBetween';
  });
  t('workDate: рабочая дата с часом конца дня', function () {
    return (workDate(new Date(2026, 10, 13, 3, 59), 4) === '2026-11-12' &&
      workDate(new Date(2026, 10, 13, 4, 0), 4) === '2026-11-13' &&
      workDate(new Date(2026, 10, 13, 0, 30), 0) === '2026-11-13') || 'ошибка workDate';
  });
  t('uid: длина и уникальность', function () {
    const seen = {};
    for (let i = 0; i < 200; i++) {
      const u = uid(8);
      if (u.length !== 8 || seen[u]) return 'повтор или неверная длина: ' + u;
      seen[u] = 1;
    }
    return uid(12).length === 12 || 'неверная длина uid(12)';
  });
  t('compareVersions сравнивает версии по числам', function () {
    return (compareVersions('1.5.0', '1.10.0') < 0 && compareVersions('0.1.0', '0.1.0') === 0 &&
      compareVersions('2.0', '1.9.9') > 0 && compareVersions('1.5', '1.5.0') === 0) || 'ошибка compareVersions';
  });
  t('rankForLevel: границы рангов', function () {
    const expect = [[1, 'E'], [9, 'E'], [10, 'D'], [24, 'D'], [25, 'C'], [49, 'C'], [50, 'B'], [74, 'B'], [75, 'A'], [94, 'A'], [95, 'S'], [99, 'S'], [100, 'P']];
    for (let i = 0; i < expect.length; i++) {
      const r = rankForLevel(expect[i][0]);
      if (r.id !== expect[i][1]) return 'уровень ' + expect[i][0] + ' → ' + r.id;
    }
    return rankForLevel(100).name === 'Парагон' || 'нет названия Парагон';
  });
  t('ATTRIBUTES: 6 уникальных; RANKS покрывают уровни 1–100', function () {
    const ids = {};
    ATTRIBUTES.forEach(function (a) { ids[a.id] = 1; });
    if (ATTRIBUTES.length !== 6 || Object.keys(ids).length !== 6) return 'атрибуты';
    for (let l = 1; l <= 100; l++) { if (!rankForLevel(l)) return 'нет ранга для ' + l; }
    return (rankForLevel(0).id === 'E' && rankForLevel(1000).id === 'P') || 'крайние значения';
  });
  return out;
}
module.exports = {
  SCHEMA_VERSION: SCHEMA_VERSION,
  ATTRIBUTES: ATTRIBUTES,
  RANKS: RANKS,
  clamp: clamp,
  pad2: pad2,
  toDateStr: toDateStr,
  parseDateStr: parseDateStr,
  addDays: addDays,
  daysBetween: daysBetween,
  workDate: workDate,
  uid: uid,
  compareVersions: compareVersions,
  rankForLevel: rankForLevel,
  selfTest: selfTest
};