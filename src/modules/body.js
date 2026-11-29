'use strict';

/* KAIROS OS · body.js · Шаг 7 (0.7.0) · Тело
   KAI-PATCH-7
   Замеры раз в неделю, стартовый замер, 12 обхватов,
   формулы ВОЗ / NICE / EWGSOP2 / US Navy, SVG-график. */

// ===== Константы =====
const TABLE = 'body.measure';
const FOLDER = '40 Тело/Замеры';
const MAX_NOTE = 500;
const TREND_WINDOW = 4;
const TREND_LOOKBACK_DAYS = 14;
const TREND_WARN_PCT_PER_WEEK = 1;

const MEASURE_FIELDS = [
  { id: 'height',    title: 'Рост',              unit: 'см', min: 0, max: 2500, step: 0.1 },
  { id: 'weight',    title: 'Вес',               unit: 'кг', min: 0, max: 4000, step: 0.1 },
  { id: 'neck',      title: 'Шея',               unit: 'см', min: 0, max: 800,  step: 0.1 },
  { id: 'chest',     title: 'Грудь',             unit: 'см', min: 0, max: 2500, step: 0.1 },
  { id: 'waist',     title: 'Талия',             unit: 'см', min: 0, max: 2500, step: 0.1 },
  { id: 'hips',      title: 'Бёдра',             unit: 'см', min: 0, max: 2500, step: 0.1 },
  { id: 'biceps_l',  title: 'Бицепс левый',      unit: 'см', min: 0, max: 800,  step: 0.1 },
  { id: 'biceps_r',  title: 'Бицепс правый',     unit: 'см', min: 0, max: 800,  step: 0.1 },
  { id: 'forearm_l', title: 'Предплечье левое',  unit: 'см', min: 0, max: 800,  step: 0.1 },
  { id: 'forearm_r', title: 'Предплечье правое', unit: 'см', min: 0, max: 800,  step: 0.1 },
  { id: 'thigh_l',   title: 'Бедро левое',       unit: 'см', min: 0, max: 1500, step: 0.1 },
  { id: 'thigh_r',   title: 'Бедро правое',      unit: 'см', min: 0, max: 1500, step: 0.1 },
  { id: 'calf_l',    title: 'Голень левая',      unit: 'см', min: 0, max: 800,  step: 0.1 },
  { id: 'calf_r',    title: 'Голень правая',     unit: 'см', min: 0, max: 800,  step: 0.1 }
];

// KAI-PATCH-7-FIX2 - поля name/label/maxLen по контракту storage.defineTable
const COLUMNS = [
  { name: 'date',     label: 'Дата',      type: 'date', required: true },
  { name: 'baseline', label: 'Стартовый', type: 'int', min: 0, max: 1 }
].concat(MEASURE_FIELDS.map(function (f) {
  return { name: f.id, label: f.title, type: 'int', min: f.min, max: f.max };
})).concat([
  { name: 'note',    label: 'Заметка', type: 'str', maxLen: MAX_NOTE },
  { name: 'created', label: 'Создано', type: 'date' }
]);

const LOCAL_ICONS = {
  plus:   '<path d="M12 5v14M5 12h14"/>',
  edit:   '<path d="M4 20h4l10-10-4-4L4 16v4z"/>',
  trash:  '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  scale:  '<path d="M12 3v18M5 10l7-7 7 7"/>',
  ruler:  '<path d="M3 15l6-6M3 15l3 3M6 12l3 3M9 9l3 3M12 6l3 3M15 3l3 3"/>'
};

// ===== Модульная область =====
let bound = null;
let lastRegisterError = '';
let lastOpenError = '';
let tableRegistered = false;
// KAI-PATCH-7-FIX1

function init(plugin) {
  bound = plugin;
  try { registerTable(); } catch (e) { console.warn('[Kairos/body] defineTable:', e); }
  try { registerUI(); } catch (e) { console.warn('[Kairos/body] registerSection:', e); }
  try { registerCommand(); } catch (e) { console.warn('[Kairos/body] addCommand:', e); }
}

function dispose() {
  bound = null;
}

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

// ===== Утилиты дат =====
function parseDateStrLocal(s) {
  if (!s || typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (isNaN(d.getTime())) return null;
  return d;
}

function isValidDateLocal(s) {
  const d = parseDateStrLocal(s);
  if (!d) return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  if (d.getFullYear() !== Number(m[1])) return false;
  if ((d.getMonth() + 1) !== Number(m[2])) return false;
  if (d.getDate() !== Number(m[3])) return false;
  return true;
}

function daysBetweenLocal(a, b) {
  const da = parseDateStrLocal(a);
  const db = parseDateStrLocal(b);
  if (!da || !db) return 0;
  return Math.round((db - da) / 86400000);
}

function currentDateStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function currentYear() { return new Date().getFullYear(); }

function fmtDate(s) {
  const d = parseDateStrLocal(s);
  if (!d) return s || '—';
  return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
}

// ===== Преобразование десятых =====
function tenthsToCm(v)  { const n = Number(v); return isFinite(n) ? n / 10 : null; }
function tenthsToKg(v)  { const n = Number(v); return isFinite(n) ? n / 10 : null; }
function cmToTenths(v)  { const n = Number(v); return isFinite(n) ? Math.round(n * 10) : null; }
function kgToTenths(v)  { const n = Number(v); return isFinite(n) ? Math.round(n * 10) : null; }

function toNum(v) {
  const n = Number(v);
  return isFinite(n) && n > 0 ? n : null;
}

// ===== Формулы =====
function bmi(weightKg, heightM) {
  if (!weightKg || !heightM || weightKg <= 0 || heightM <= 0) return null;
  return weightKg / (heightM * heightM);
}

function bmiCategory(v) {
  if (v == null || !isFinite(v)) return null;
  if (v < 18.5) return 'under';
  if (v < 25)   return 'normal';
  if (v < 30)   return 'over';
  return 'obese';
}

function bmiCategoryLabel(c) {
  switch (c) {
    case 'under':  return 'Недостаток';
    case 'normal': return 'Норма';
    case 'over':   return 'Избыток';
    case 'obese':  return 'Ожирение';
    default:       return '—';
  }
}

function waistRisk(sex, cm) {
  if (cm == null || !isFinite(cm)) return null;
  if (sex === 'female') {
    if (cm >= 88) return 'veryhigh';
    if (cm >= 80) return 'high';
    return 'none';
  }
  if (cm >= 102) return 'veryhigh';
  if (cm >= 94)  return 'high';
  return 'none';
}

function waistRiskLabel(r) {
  switch (r) {
    case 'none':     return 'в норме';
    case 'high':     return 'повышенный';
    case 'veryhigh': return 'высокий';
    default:         return '—';
  }
}

function waistHeightRatio(waistCm, heightCm) {
  if (!waistCm || !heightCm) return null;
  return waistCm / heightCm;
}

function waistHeightVerdict(r) {
  if (r == null) return null;
  return r >= 0.5 ? 'risk' : 'ok';
}

function waistHipRatio(waistCm, hipsCm) {
  if (!waistCm || !hipsCm) return null;
  return waistCm / hipsCm;
}

function waistHipVerdict(sex, r) {
  if (r == null) return null;
  const limit = sex === 'female' ? 0.85 : 0.9;
  return r > limit ? 'risk' : 'ok';
}

function calfRisk(cm) {
  if (cm == null) return null;
  return cm < 31;
}

function bodyFatNavy(o) {
  if (!o) return null;
  const waist = toNum(o.waist);
  const neck = toNum(o.neck);
  const height = toNum(o.height);
  if (!waist || !neck || !height) return null;
  if (o.sex === 'female') {
    const hips = toNum(o.hips);
    if (!hips) return null;
    const r = waist + hips - neck;
    if (r <= 0) return null;
    const v = 495 / (1.29579 - 0.35004 * Math.log10(r) + 0.221 * Math.log10(height)) - 450;
    return isFinite(v) ? v : null;
  }
  const r = waist - neck;
  if (r <= 0) return null;
  const v = 495 / (1.0324 - 0.19077 * Math.log10(r) + 0.15456 * Math.log10(height)) - 450;
  return isFinite(v) ? v : null;
}

function fatMassKg(weightKg, bfPct) {
  if (!weightKg || bfPct == null) return null;
  return weightKg * bfPct / 100;
}

function leanMassKg(weightKg, bfPct) {
  if (!weightKg || bfPct == null) return null;
  return weightKg * (1 - bfPct / 100);
}

function movingAvg(values, window) {
  if (!Array.isArray(values) || !window || window < 1) return [];
  if (values.length < window) return [];
  const out = [];
  for (let i = window - 1; i < values.length; i++) {
    let s = 0;
    for (let j = i - window + 1; j <= i; j++) s += Number(values[j]);
    out.push(s / window);
  }
  return out;
}

function weightTrend(points, opts) {
  const o = opts || {};
  const window = o.window || TREND_WINDOW;
  const lookback = o.lookbackDays || TREND_LOOKBACK_DAYS;
  const empty = { avg4: null, oldestAvg: null, deltaPct: 0, weeksElapsed: 0, ratePctPerWeek: 0, warning: false };
  if (!Array.isArray(points) || points.length < window) return empty;

  const sorted = points.slice().sort(function (a, b) {
    return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  });
  const weights = sorted.map(function (p) { return Number(p.weight); }).filter(function (n) { return isFinite(n) && n > 0; });
  if (weights.length < window) return empty;

  const avgAll = movingAvg(weights, window);
  const avg4 = avgAll[avgAll.length - 1];
  const lastDate = sorted[sorted.length - 1].date;

  let idx = -1;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (daysBetweenLocal(sorted[i].date, lastDate) >= lookback) { idx = i; break; }
  }
  if (idx < window - 1) return Object.assign({}, empty, { avg4: avg4 });

  const oldWeights = sorted.slice(0, idx + 1).map(function (p) { return Number(p.weight); }).filter(function (n) { return isFinite(n) && n > 0; });
  if (oldWeights.length < window) return Object.assign({}, empty, { avg4: avg4 });

  const avgOld = movingAvg(oldWeights, window);
  const oldestAvg = avgOld[avgOld.length - 1];
  const deltaPct = oldestAvg ? ((avg4 - oldestAvg) / oldestAvg) * 100 : 0;
  const days = daysBetweenLocal(sorted[idx].date, lastDate);
  const weeks = days / 7;
  const ratePctPerWeek = weeks > 0 ? deltaPct / weeks : 0;
  const warning = Math.abs(ratePctPerWeek) > TREND_WARN_PCT_PER_WEEK;

  return { avg4: avg4, oldestAvg: oldestAvg, deltaPct: deltaPct, weeksElapsed: weeks, ratePctPerWeek: ratePctPerWeek, warning: warning };
}

// ===== Валидация =====
function validateMeasure(rec, opts) {
  const o = opts || {};
  const errors = [];
  if (!rec || typeof rec !== 'object') { errors.push('Нет данных замера'); return errors; }
  if (!rec.date || !isValidDateLocal(rec.date)) errors.push('Дата: укажите дату в формате ГГГГ-ММ-ДД');

  MEASURE_FIELDS.forEach(function (f) {
    const v = rec[f.id];
    if (v === undefined || v === null || v === '') return;
    const n = Number(v);
    if (!isFinite(n)) errors.push(f.title + ': введите число');
    else if (n < 0) errors.push(f.title + ': отрицательное значение');
    else if (n > f.max) errors.push(f.title + ': не более ' + (f.max / 10) + ' ' + f.unit);
  });

  if (o.baseline) {
    if (!rec.height || Number(rec.height) <= 0) errors.push('Рост: обязателен для стартового замера');
    if (!rec.weight || Number(rec.weight) <= 0) errors.push('Вес: обязателен для стартового замера');
  }
  if (rec.note && String(rec.note).length > MAX_NOTE) errors.push('Заметка: не более ' + MAX_NOTE + ' символов');
  return errors;
}

function canDeleteMeasure(measure) {
  if (!measure) return false;
  return Number(measure.baseline) !== 1;
}

function canSetBaseline(existingBaseline) {
  return !existingBaseline;
}

// ===== Работа с таблицей =====
function registerTable() {
  const S = storage();
  if (!S) { lastRegisterError = 'storage недоступен'; tableRegistered = false; return; }
  try {
    S.defineTable({
      name: TABLE,
      title: 'Замеры тела',
      folder: FOLDER,
      idPrefix: 'bm',
      version: 1,
      history: [],
      columns: COLUMNS
    });
    tableRegistered = true;
    lastRegisterError = '';
  } catch (e) {
    tableRegistered = false;
    lastRegisterError = (e && e.message) ? String(e.message) : String(e);
    throw e;
  }
}

async function openTable(year) {
  const S = storage();
  if (!S) { lastOpenError = 'storage недоступен'; return null; }
  try {
    const tbl = await S.open(TABLE, year);
    lastOpenError = '';
    return tbl;
  } catch (e) {
    lastOpenError = (e && e.message) ? String(e.message) : String(e);
    return null;
  }
}

async function listAllMeasures() {
  const S = storage();
  if (!S) return [];
  const years = (typeof S.listYears === 'function') ? (await S.listYears(TABLE)) : []; // listYears асинхронная
  const all = [];
  for (let i = 0; i < years.length; i++) {
    const tbl = await openTable(years[i]);
    if (!tbl) continue;
    const rows = tbl.all() || [];
    for (let j = 0; j < rows.length; j++) all.push(rows[j]);
  }
  all.sort(function (a, b) {
    return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  });
  return all;
}

async function getMeasure(id) {
  const all = await listAllMeasures();
  for (let i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
  return null;
}

async function getBaseline() {
  const all = await listAllMeasures();
  for (let i = 0; i < all.length; i++) if (Number(all[i].baseline) === 1) return all[i];
  return null;
}

async function hasBaseline() { return !!(await getBaseline()); }

async function addMeasure(rec) {
  const S = storage();
  if (!S) return { ok: false, errors: ['storage недоступен'] };
  const isBaseline = Number(rec.baseline) === 1;
  if (isBaseline) {
    const cur = await getBaseline();
    if (cur) return { ok: false, errors: ['Стартовый замер уже есть'] };
  }
  const errs = validateMeasure(rec, { baseline: isBaseline });
  if (errs.length) return { ok: false, errors: errs };
  const year = Number(rec.date.slice(0, 4));
  const tbl = await openTable(year);
  if (!tbl) return { ok: false, errors: ['Таблица недоступна'] };
  const record = Object.assign({}, rec);
  if (!record.created) record.created = currentDateStr();
  const saved = await tbl.add(record);
  if (typeof S.flushAll === 'function') S.flushAll();
  refreshViews();
  return { ok: true, errors: [], record: saved };
}

async function updateMeasure(id, rec) {
  const S = storage();
  if (!S) return { ok: false, errors: ['storage недоступен'] };
  const cur = await getMeasure(id);
  if (!cur) return { ok: false, errors: ['Замер не найден'] };
  const isBaseline = Number(cur.baseline) === 1;
  const target = Object.assign({}, rec);
  if (isBaseline) target.baseline = 1;
  const errs = validateMeasure(target, { baseline: isBaseline });
  if (errs.length) return { ok: false, errors: errs };
  const year = Number(target.date.slice(0, 4));
  const tbl = await openTable(year);
  if (!tbl) return { ok: false, errors: ['Таблица недоступна'] };
  const saved = await tbl.update(id, target);
  if (typeof S.flushAll === 'function') S.flushAll();
  refreshViews();
  return { ok: true, errors: [], record: saved };
}

async function deleteMeasure(id) {
  const S = storage();
  if (!S) return { ok: false, errors: ['storage недоступен'] };
  const cur = await getMeasure(id);
  if (!cur) return { ok: false, errors: ['Замер не найден'] };
  if (!canDeleteMeasure(cur)) return { ok: false, errors: ['Стартовый замер удалить нельзя'] };
  const year = Number(cur.date.slice(0, 4));
  const tbl = await openTable(year);
  if (!tbl) return { ok: false, errors: ['Таблица недоступна'] };
  await tbl.remove(id);
  if (typeof S.flushAll === 'function') S.flushAll();
  refreshViews();
  return { ok: true, errors: [] };
}

// ===== Профиль =====
function resolveHeight(measure) {
  if (measure && measure.height && Number(measure.height) > 0) {
    return Number(measure.height) / 10;
  }
  const p = mod('profile');
  if (p && typeof p.current === 'function') {
    const cur = p.current();
    if (cur && cur.height && Number(cur.height) > 0) return Number(cur.height) / 10;
  }
  return null;
}

function sexOf() {
  const p = mod('profile');
  if (!p || typeof p.current !== 'function') return null;
  const cur = p.current();
  if (!cur) return null;
  if (cur.sex === 'male' || cur.sex === 'female') return cur.sex;
  return null;
}

// ===== SVG элементы =====
function svgEl(tag, attrs, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if (attrs) for (const k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) el.setAttribute(k, String(attrs[k]));
  if (text !== undefined && text !== null) el.textContent = String(text);
  return el;
}

function localIcon(name, size) {
  const path = LOCAL_ICONS[name];
  if (!path) return document.createTextNode('');
  const el = svgEl('svg', {
    viewBox: '0 0 24 24',
    width: size || 16,
    height: size || 16,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round'
  });
  setMarkup(el, path);
  return el;
}

function renderChart(points, opts) {
  const o = opts || {};
  const W = 720, H = 220, P = 36;
  const unit = o.unit || '';
  const dec = (o.dec != null) ? o.dec : 1;
  const color = o.color || 'rgba(139,92,246,1)';
  const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', height: '220' });

  if (!points || points.length === 0) {
    svg.appendChild(svgEl('text', {
      x: W / 2, y: H / 2, 'text-anchor': 'middle',
      fill: 'var(--kai-text-3)', 'font-size': 13
    }, 'Нет данных'));
    return svg;
  }

  const ys = points.map(function (p) { return Number(p.value); });
  const min = Math.min.apply(null, ys);
  const max = Math.max.apply(null, ys);
  let pad = (max - min) * 0.1;
  if (pad <= 0) pad = Math.abs(max) * 0.05 || 1;
  const yMin = min - pad;
  const yMax = max + pad;
  const xScale = function (i) { return P + (W - P * 2) * (points.length === 1 ? 0.5 : i / (points.length - 1)); };
  const yScale = function (v) { return (H - P) - (H - P * 2) * ((v - yMin) / (yMax - yMin)); };

  for (let k = 0; k <= 3; k++) {
    const yy = P + (H - P * 2) * k / 3;
    svg.appendChild(svgEl('line', { x1: P, y1: yy, x2: W - P, y2: yy, stroke: 'var(--kai-line-1)', 'stroke-width': 1 }));
  }

  let d = '';
  for (let i = 0; i < points.length; i++) {
    const x = xScale(i), y = yScale(ys[i]);
    d += (i === 0 ? 'M' : 'L') + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ' ';
  }
  svg.appendChild(svgEl('path', { d: d.trim(), fill: 'none', stroke: color, 'stroke-width': 2 }));

  for (let i = 0; i < points.length; i++) {
    svg.appendChild(svgEl('circle', { cx: xScale(i).toFixed(1), cy: yScale(ys[i]).toFixed(1), r: 3, fill: color }));
  }

  const last = points.length - 1;
  svg.appendChild(svgEl('text', {
    x: (xScale(last) + 8).toFixed(1),
    y: (yScale(ys[last]) - 8).toFixed(1),
    fill: 'var(--kai-text-1)', 'font-size': 12
  }, Number(ys[last]).toFixed(dec) + ' ' + unit));

  return svg;
}

// ===== Интерфейс =====
function buildCurrentStats(latest, heightCm, ui) {
  const grid = ui.h('div', { class: 'kai-grid kai-stats-3 kai-mt' });

  const weight = latest.weight ? Number(latest.weight) / 10 : null;
  grid.appendChild(ui.stat({
    label: 'Вес',
    value: weight != null ? weight.toFixed(1) + ' кг' : '—',
    hint: 'последний замер ' + fmtDate(latest.date)
  }));

  let bmiVal = '—', bmiHint = '';
  if (weight && heightCm) {
    const b = bmi(weight, heightCm / 100);
    bmiVal = b.toFixed(1);
    bmiHint = bmiCategoryLabel(bmiCategory(b));
  }
  grid.appendChild(ui.stat({ label: 'ИМТ', value: bmiVal, hint: bmiHint || 'нет данных' }));

  let bfVal = '—', bfHint = 'нужны талия и шея';
  const sex = sexOf();
  if (weight && heightCm && sex && latest.waist && latest.neck) {
    const bf = bodyFatNavy({
      sex: sex,
      waist: Number(latest.waist) / 10,
      neck: Number(latest.neck) / 10,
      hips: latest.hips ? Number(latest.hips) / 10 : null,
      height: heightCm
    });
    if (bf != null) { bfVal = bf.toFixed(1) + ' %'; bfHint = 'по ВМС США'; }
  }
  grid.appendChild(ui.stat({ label: '% жира', value: bfVal, hint: bfHint }));

  return grid;
}

function kvRow(ui, k, v) {
  const row = ui.h('div', { class: 'kai-kv' });
  row.appendChild(ui.h('div', { class: 'kai-kv-k', text: k }));
  row.appendChild(ui.h('div', { class: 'kai-kv-v', text: v }));
  return row;
}

function buildIndicators(latest, heightCm, ui) {
  const card = ui.card({
    title: 'Показатели',
    subtitle: 'справочная информация, не медицинская рекомендация',
    icon: 'heart',
    class: 'kai-mt'
  });

  const body = ui.h('div', {});
  const sex = sexOf() || 'male';

  if (latest.weight && heightCm) {
    const b = bmi(Number(latest.weight) / 10, heightCm / 100);
    body.appendChild(kvRow(ui, 'ИМТ', b.toFixed(1) + ' · ' + bmiCategoryLabel(bmiCategory(b))));
  }
  if (latest.waist) {
    const w = Number(latest.waist) / 10;
    body.appendChild(kvRow(ui, 'Талия', w.toFixed(1) + ' см · ' + waistRiskLabel(waistRisk(sex, w))));
  }
  if (latest.waist && heightCm) {
    const r = waistHeightRatio(Number(latest.waist) / 10, heightCm);
    const v = waistHeightVerdict(r);
    body.appendChild(kvRow(ui, 'Талия / рост', r.toFixed(2) + ' · ' + (v === 'risk' ? 'выше порога 0,5' : 'в норме')));
  }
  if (latest.waist && latest.hips) {
    const r = waistHipRatio(Number(latest.waist) / 10, Number(latest.hips) / 10);
    const v = waistHipVerdict(sex, r);
    body.appendChild(kvRow(ui, 'Талия / бёдра', r.toFixed(2) + ' · ' + (v === 'risk' ? 'выше нормы' : 'в норме')));
  }
  if (latest.calf_l || latest.calf_r) {
    const cl = latest.calf_l ? Number(latest.calf_l) / 10 : null;
    const cr = latest.calf_r ? Number(latest.calf_r) / 10 : null;
    const parts = [];
    if (cl != null) parts.push('лев. ' + cl.toFixed(1) + (calfRisk(cl) ? ' риск' : ' норма'));
    if (cr != null) parts.push('прав. ' + cr.toFixed(1) + (calfRisk(cr) ? ' риск' : ' норма'));
    body.appendChild(kvRow(ui, 'Голень', parts.join(' · ')));
  }
  card.appendChild(body);

  card.appendChild(ui.h('div', { class: 'kai-hint kai-mt', text: 'Пороги: ИМТ ВОЗ 18,5/25/30 · талия ВОЗ 94/102 (м) и 80/88 (ж) · талия/рост NICE 0,5 · талия/бёдра ВОЗ 0,9 (м) и 0,85 (ж) · голень EWGSOP2 <31 см. Процент жира по формуле ВМС США: погрешность 3–4 п.п.' }));

  return card;
}

function buildWeightChart(list, ui) {
  const card = ui.card({ title: 'Динамика веса', subtitle: 'все замеры', icon: 'map', class: 'kai-mt' });
  const pts = list.filter(function (r) { return r.weight && Number(r.weight) > 0; })
    .map(function (r) { return { date: r.date, value: Number(r.weight) / 10 }; });
  card.appendChild(renderChart(pts, { unit: 'кг', dec: 1 }));

  const trend = weightTrend(list.map(function (r) { return { date: r.date, weight: r.weight ? Number(r.weight) / 10 : null }; }), {});
  if (trend.warning) {
    card.appendChild(ui.h('div', { class: 'kai-hint kai-mt kai-tone-warn', text: 'Внимание: темп изменения веса ' + (trend.ratePctPerWeek >= 0 ? '+' : '') + trend.ratePctPerWeek.toFixed(2) + ' %/нед — быстрее 1 %/нед. Резкое изменение чаще связано с водой и отеками, но стоит проверить питание и активность.' }));
  } else if (trend.avg4 != null) {
    card.appendChild(ui.h('div', { class: 'kai-hint kai-mt', text: 'Скользящее среднее (4 замера): ' + trend.avg4.toFixed(1) + ' кг' + (trend.oldestAvg != null ? ' · тренд: ' + (trend.deltaPct >= 0 ? '+' : '') + trend.deltaPct.toFixed(2) + ' %' : '') }));
  }
  return card;
}

function buildHistory(list, ui) {
  const card = ui.card({ title: 'История замеров', subtitle: 'последние 20', icon: 'book', class: 'kai-mt' });
  if (!list.length) {
    card.appendChild(ui.h('div', { class: 'kai-muted', text: 'Замеров пока нет.' }));
    return card;
  }
  const recent = list.slice(-20).reverse();

  const wrap = ui.h('div', {});
  const table = ui.h('table', { class: 'kai-table' });

  const thead = ui.h('thead', {});
  const headRow = ui.h('tr', {});
  ['Дата', 'Вес', 'ИМТ', 'Талия', 'Стартовый', 'Действия'].forEach(function (t) {
    headRow.appendChild(ui.h('th', { text: t }));
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = ui.h('tbody', {});
  const heightCm = resolveHeight(list[list.length - 1]);

  recent.forEach(function (rec) {
    const tr = ui.h('tr', {});
    tr.appendChild(ui.h('td', { text: fmtDate(rec.date) }));
    const w = rec.weight ? Number(rec.weight) / 10 : null;
    tr.appendChild(ui.h('td', { text: w != null ? w.toFixed(1) + ' кг' : '—' }));
    let bmiTxt = '—';
    if (w && heightCm) {
      const bb = bmi(w, heightCm / 100);
      bmiTxt = bb.toFixed(1);
    }
    tr.appendChild(ui.h('td', { text: bmiTxt }));
    tr.appendChild(ui.h('td', { text: rec.waist ? (Number(rec.waist) / 10).toFixed(1) : '—' }));
    tr.appendChild(ui.h('td', { text: Number(rec.baseline) === 1 ? 'да' : '' }));
    const act = ui.h('td', {});
    const edit = ui.button('Изменить', { kind: 'ghost', small: true, onClick: function () { openMeasureModal(rec, false); } });
    act.appendChild(edit);
    if (Number(rec.baseline) !== 1) {
      act.appendChild(ui.button('Удалить', { kind: 'danger', small: true, onClick: function () { openDeleteModal(rec); } }));
    }
    tr.appendChild(act);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  wrap.appendChild(table);
  card.appendChild(wrap);
  return card;
}

async function renderBody(bodyEl) {
  const ui = uiMod();
  if (!ui || !bodyEl) return;

  ui.clear(bodyEl);

  const list = await listAllMeasures();
  const baseline = list.find(function (r) { return Number(r.baseline) === 1; }) || null;
  const latest = list.length ? list[list.length - 1] : null;
  const heightCm = resolveHeight(latest);

  const hero = ui.h('div', { class: 'kai-hero' });
  hero.appendChild(ui.h('div', { class: 'kai-hero-title', text: 'Тело' }));
  hero.appendChild(ui.h('div', { class: 'kai-hero-text', text: list.length
    ? 'Замеров: ' + list.length + (baseline ? ' · стартовый: ' + fmtDate(baseline.date) : '')
    : 'Замеры раз в неделю — единственный честный способ увидеть, что меняется' }));
  bodyEl.appendChild(hero);

  if (!baseline) {
    bodyEl.appendChild(ui.card({ class: 'kai-mt' }, ui.empty({
      icon: 'body',
      title: 'Стартовый замер не внесён',
      text: 'Внесите рост, вес, шею, грудь, талию и обхваты рук и ног (левые и правые отдельно) — это станет точкой отсчёта. Дальше — замер раз в неделю, напоминание придёт само.',
      action: { label: 'Внести стартовый замер', onClick: function () { openMeasureModal(null, true); } }
    })));
    return;
  }

  if (latest) bodyEl.appendChild(buildCurrentStats(latest, heightCm, ui));

  const actions = ui.h('div', { class: 'kai-row kai-mt' });
  actions.appendChild(ui.button('Добавить замер', { kind: 'primary', icon: 'plus', onClick: function () { openMeasureModal(null, false); } }));
  actions.appendChild(ui.button('Изменить стартовый', { kind: 'ghost', onClick: function () { openMeasureModal(baseline, false); } }));
  bodyEl.appendChild(actions);

  if (list.length >= 2) bodyEl.appendChild(buildWeightChart(list, ui));
  if (latest) bodyEl.appendChild(buildIndicators(latest, heightCm, ui));
  bodyEl.appendChild(buildHistory(list, ui));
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
  const err = ui.h('div', { class: 'kai-field-error', text: '' });
  err.style.display = 'none';
  wrap.appendChild(err);
  return {
    wrap: wrap,
    input: inp,
    get: function () { return inp.value; },
    setErr: function (s) {
      if (s) { err.textContent = String(s); err.style.display = ''; }
      else { err.textContent = ''; err.style.display = 'none'; }
    }
  };
}

function displayField(id, val) {
  const n = Number(val);
  if (!isFinite(n) || n === 0) return '';
  return (n / 10).toFixed(1);
}

function collectForm(fields, noteInput, baseline) {
  const rec = { date: (fields.date.get() || '').trim() };
  MEASURE_FIELDS.forEach(function (f) {
    const raw = (fields[f.id].get() || '').trim().replace(',', '.');
    if (raw === '') return;
    const n = Number(raw);
    if (isFinite(n) && n >= 0) rec[f.id] = Math.round(n * 10);
  });
  const noteVal = noteInput ? noteInput.value.trim() : '';
  if (noteVal) rec.note = noteVal;
  if (baseline) rec.baseline = 1;
  return rec;
}

function openMeasureModal(existing, isBaseline) {
  const ui = uiMod();
  if (!ui) return;

  const modalFields = {};
  let noteInput = null;

  const modal = ui.openModal({
    title: isBaseline ? 'Стартовый замер' : (existing ? 'Изменить замер' : 'Новый замер'),
    width: 660,
    content: function (body) {
      const hint = isBaseline
        ? 'Стартовый замер — точка отсчёта. Он один и редактируется в любой момент. Обязательны рост и вес.'
        : 'Заполните те поля, которые сегодня измерили. Остальные можно пропустить.';
      body.appendChild(ui.h('div', { class: 'kai-hint', text: hint }));

      const grid = ui.h('div', { class: 'kai-form-grid kai-mt' });

      modalFields.date = fieldInput(ui, 'Дата', 'date', existing ? existing.date : currentDateStr());
      grid.appendChild(modalFields.date.wrap);

      MEASURE_FIELDS.forEach(function (f) {
        const val = existing && existing[f.id] != null ? displayField(f.id, existing[f.id]) : '';
        const label = f.title + ', ' + f.unit;
        const fi = fieldInput(ui, label, 'number', val, { step: f.step, min: 0, max: Math.round(f.max / 10) });
        modalFields[f.id] = fi;
        grid.appendChild(fi.wrap);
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
        label: 'Сохранить',
        kind: 'primary',
        onClick: async function () {
          Object.keys(modalFields).forEach(function (k) {
            if (modalFields[k].setErr) modalFields[k].setErr('');
          });
          const rec = collectForm(modalFields, noteInput, isBaseline);
          const res = existing
            ? await updateMeasure(existing.id, Object.assign({}, existing, rec))
            : await addMeasure(rec);
          if (!res.ok) {
            (res.errors || []).forEach(function (msg) {
              if (msg.indexOf('Дата') === 0) modalFields.date.setErr(msg);
            });
            return false;
          }
          modal.close();
          try { refreshViews(); } catch (e) { }
          return true;
        }
      }
    ]
  });
}

function openDeleteModal(rec) {
  const ui = uiMod();
  if (!ui) return;
  ui.openModal({
    title: 'Удалить замер?',
    width: 460,
    content: function (body) {
      body.appendChild(ui.h('div', { text: 'Замер от ' + fmtDate(rec.date) + ' будет удалён без возможности восстановления.' }));
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      {
        label: 'Удалить', kind: 'danger',
        onClick: async function () {
          const res = await deleteMeasure(rec.id);
          if (!res.ok) { return false; }
          try { refreshViews(); } catch (e) { }
          return true;
        }
      }
    ]
  });
}

// ===== Регистрация UI/команд =====
function registerUI() {
  const v = viewsMod();
  if (!v || typeof v.registerSection !== 'function') return;
  v.registerSection({
    id: 'body',
    group: 'life',
    title: 'Тело',
    icon: 'body',
    step: 7,
    render: function (bodyEl) { return renderBody(bodyEl); }
  });
}

function registerCommand() {
  if (!bound || !bound.addCommand) return;
  bound.addCommand({
    id: 'body-selftest',
    name: 'Самотест тела',
    callback: function () { openReport(); }
  });
}

async function openReport() {
  const ui = uiMod();
  if (!ui) { console.warn('[Kairos/body] ui недоступен'); return; }
  const r = await selfTest();
  ui.openModal({
    title: 'Самотест тела',
    width: 720,
    content: function (body) {
      const okCount = r.results.filter(function (x) { return x.ok; }).length;
      body.appendChild(ui.h('div', { class: 'kai-report', text: 'Версия 0.7.2 · Проверок: ' + r.results.length + ' · OK: ' + okCount }));
      const list = ui.h('div', { class: 'kai-mt' });
      r.results.forEach(function (x, i) {
        const row = ui.h('div', { class: 'kai-row kai-mt' });
        const tone = x.ok ? 'kai-st-ok' : 'kai-st-fail';
        row.appendChild(ui.h('div', { class: tone, text: (x.ok ? 'OK' : 'ОШИБКА') + ' ' + (i + 1) + '. ' + x.name }));
        if (x.info) row.appendChild(ui.h('div', { class: 'kai-muted', text: String(x.info) }));
        list.appendChild(row);
      });
      body.appendChild(list);
    },
    buttons: [
      {
        label: 'Копировать отчёт',
        kind: 'primary',
        onClick: function () {
          const lines = ['САМОТЕСТ ТЕЛА', 'Версия плагина: 0.7.2', 'РЕЗУЛЬТАТ: ' + r.results.filter(function (x) { return x.ok; }).length + ' из ' + r.results.length];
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

  add('tenthsToCm(1750) = 175', function () { return { ok: tenthsToCm(1750) === 175, info: String(tenthsToCm(1750)) }; });
  add('tenthsToKg(755) = 75.5', function () { return { ok: tenthsToKg(755) === 75.5, info: String(tenthsToKg(755)) }; });
  add('cmToTenths(175) = 1750', function () { return { ok: cmToTenths(175) === 1750, info: String(cmToTenths(175)) }; });
  add('kgToTenths(75.5) = 755', function () { return { ok: kgToTenths(75.5) === 755, info: String(kgToTenths(75.5)) }; });
  add('kgToTenths(75.55) округляет до 756', function () { return { ok: kgToTenths(75.55) === 756, info: String(kgToTenths(75.55)) }; });

  add('bmi(70, 1.75) ≈ 22.9', function () { const v = bmi(70, 1.75); return { ok: Math.abs(v - 22.86) < 0.01, info: v.toFixed(2) }; });
  add('bmi(80, 1.8) ≈ 24.7', function () { const v = bmi(80, 1.8); return { ok: Math.abs(v - 24.69) < 0.01, info: v.toFixed(2) }; });
  add('bmi(100, 1.7) ≈ 34.6', function () { const v = bmi(100, 1.7); return { ok: Math.abs(v - 34.60) < 0.01, info: v.toFixed(2) }; });

  add('bmiCategory(17) = under', function () { return { ok: bmiCategory(17) === 'under', info: String(bmiCategory(17)) }; });
  add('bmiCategory(18.5) = normal', function () { return { ok: bmiCategory(18.5) === 'normal', info: String(bmiCategory(18.5)) }; });
  add('bmiCategory(22) = normal', function () { return { ok: bmiCategory(22) === 'normal', info: String(bmiCategory(22)) }; });
  add('bmiCategory(24.9) = normal', function () { return { ok: bmiCategory(24.9) === 'normal', info: String(bmiCategory(24.9)) }; });
  add('bmiCategory(25) = over', function () { return { ok: bmiCategory(25) === 'over', info: String(bmiCategory(25)) }; });
  add('bmiCategory(30) = obese', function () { return { ok: bmiCategory(30) === 'obese', info: String(bmiCategory(30)) }; });
  add('bmiCategoryLabel(normal) = Норма', function () { return { ok: bmiCategoryLabel('normal') === 'Норма', info: bmiCategoryLabel('normal') }; });
  add('bmiCategoryLabel(under) = Недостаток', function () { return { ok: bmiCategoryLabel('under') === 'Недостаток', info: bmiCategoryLabel('under') }; });

  add('waistRisk(male, 90) = none',    function () { return { ok: waistRisk('male', 90) === 'none',     info: String(waistRisk('male', 90)) }; });
  add('waistRisk(male, 94) = high',    function () { return { ok: waistRisk('male', 94) === 'high',     info: String(waistRisk('male', 94)) }; });
  add('waistRisk(male, 102) = veryhigh', function () { return { ok: waistRisk('male', 102) === 'veryhigh', info: String(waistRisk('male', 102)) }; });
  add('waistRisk(female, 79) = none',  function () { return { ok: waistRisk('female', 79) === 'none',   info: String(waistRisk('female', 79)) }; });
  add('waistRisk(female, 85) = high',  function () { return { ok: waistRisk('female', 85) === 'high',   info: String(waistRisk('female', 85)) }; });
  add('waistRisk(female, 90) = veryhigh', function () { return { ok: waistRisk('female', 90) === 'veryhigh', info: String(waistRisk('female', 90)) }; });

  add('waistHeightRatio(90, 180) = 0.5', function () { const v = waistHeightRatio(90, 180); return { ok: v === 0.5, info: String(v) }; });
  add('waistHeightVerdict(0.49) = ok',   function () { return { ok: waistHeightVerdict(0.49) === 'ok',   info: String(waistHeightVerdict(0.49)) }; });
  add('waistHeightVerdict(0.5)  = risk', function () { return { ok: waistHeightVerdict(0.5)  === 'risk', info: String(waistHeightVerdict(0.5)) }; });
  add('waistHeightVerdict(0.55) = risk', function () { return { ok: waistHeightVerdict(0.55) === 'risk', info: String(waistHeightVerdict(0.55)) }; });

  add('waistHipRatio(90, 100) = 0.9',    function () { const v = waistHipRatio(90, 100); return { ok: Math.abs(v - 0.9) < 1e-9, info: String(v) }; });
  add('waistHipVerdict(male, 0.9) ок',   function () { return { ok: waistHipVerdict('male', 0.9) === 'ok',     info: String(waistHipVerdict('male', 0.9)) }; });
  add('waistHipVerdict(male, 0.95) риск',function () { return { ok: waistHipVerdict('male', 0.95) === 'risk', info: String(waistHipVerdict('male', 0.95)) }; });
  add('waistHipVerdict(female, 0.85) ок',function () { return { ok: waistHipVerdict('female', 0.85) === 'ok', info: String(waistHipVerdict('female', 0.85)) }; });
  add('waistHipVerdict(female, 0.9) риск', function () { return { ok: waistHipVerdict('female', 0.9) === 'risk', info: String(waistHipVerdict('female', 0.9)) }; });

  add('calfRisk(30) = true',  function () { return { ok: calfRisk(30) === true,  info: '30 см' }; });
  add('calfRisk(31) = false', function () { return { ok: calfRisk(31) === false, info: '31 см' }; });
  add('calfRisk(32) = false', function () { return { ok: calfRisk(32) === false, info: '32 см' }; });

  add('bodyFatNavy муж 90/40/175 ≈ 19 %', function () {
    const v = bodyFatNavy({ sex: 'male', waist: 90, neck: 40, height: 175 });
    return { ok: v != null && Math.abs(v - 19.2) < 0.5, info: v != null ? v.toFixed(1) + ' %' : 'null' };
  });
  add('bodyFatNavy жен 75/100/33/165 ≈ 29 %', function () {
    const v = bodyFatNavy({ sex: 'female', waist: 75, neck: 33, hips: 100, height: 165 });
    return { ok: v != null && Math.abs(v - 29.4) < 0.5, info: v != null ? v.toFixed(1) + ' %' : 'null' };
  });
  add('bodyFatNavy без шеи = null', function () {
    const v = bodyFatNavy({ sex: 'male', waist: 90, height: 175 });
    return { ok: v == null, info: String(v) };
  });

  add('fatMassKg(80, 20) = 16',  function () { const v = fatMassKg(80, 20); return { ok: v === 16, info: String(v) }; });
  add('leanMassKg(80, 20) = 64', function () { const v = leanMassKg(80, 20); return { ok: v === 64, info: String(v) }; });

  add('movingAvg([1,2,3,4,5], 4) = [2.5, 3.5]', function () {
    const a = movingAvg([1,2,3,4,5], 4);
    return { ok: a.length === 2 && a[0] === 2.5 && a[1] === 3.5, info: JSON.stringify(a) };
  });
  add('movingAvg([]) пуст', function () { return { ok: movingAvg([1,2], 4).length === 0, info: '[]' }; });
  add('movingAvg([1,2,3,4], 4) = [2.5]', function () { const a = movingAvg([1,2,3,4], 4); return { ok: a.length === 1 && a[0] === 2.5, info: JSON.stringify(a) }; });

  add('validateMeasure корректного замера пуст', function () {
    const e = validateMeasure({ date: '2026-01-01', weight: 755 });
    return { ok: e.length === 0, info: e.join('; ') || 'ошибок нет' };
  });
  add('validateMeasure без даты отклоняется', function () {
    const e = validateMeasure({});
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('validateMeasure неверная дата отклоняется', function () {
    const e = validateMeasure({ date: '2026-13-01' });
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('validateMeasure отрицательный вес отклоняется', function () {
    const e = validateMeasure({ date: '2026-01-01', weight: -1 });
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('validateMeasure стартовый без роста отклоняется', function () {
    const e = validateMeasure({ date: '2026-01-01', weight: 755 }, { baseline: true });
    return { ok: e.length > 0, info: e.join('; ') };
  });

  add('canDeleteMeasure(baseline) = false', function () {
    return { ok: canDeleteMeasure({ baseline: 1 }) === false, info: 'нельзя удалить' };
  });
  add('canDeleteMeasure(обычный) = true', function () {
    return { ok: canDeleteMeasure({ baseline: 0 }) === true, info: 'можно удалить' };
  });
  add('canSetBaseline(null) = true', function () {
    return { ok: canSetBaseline(null) === true, info: 'можно установить' };
  });
  add('canSetBaseline(существующий) = false', function () {
    return { ok: canSetBaseline({ id: 'bm1' }) === false, info: 'уже есть' };
  });

  add('MEASURE_FIELDS: 14 полей', function () {
    return { ok: Array.isArray(MEASURE_FIELDS) && MEASURE_FIELDS.length === 14, info: 'полей: ' + MEASURE_FIELDS.length };
  });
  add('MEASURE_FIELDS содержит weight и height', function () {
    const ids = MEASURE_FIELDS.map(function (f) { return f.id; });
    return { ok: ids.indexOf('weight') >= 0 && ids.indexOf('height') >= 0, info: ids.join(',') };
  });
  add('currentYear() в диапазоне 2020..2100', function () {
    const y = currentYear();
    return { ok: y >= 2020 && y <= 2100, info: String(y) };
  });
  add('currentDateStr() формат ГГГГ-ММ-ДД', function () {
    const s = currentDateStr();
    return { ok: /^\d{4}-\d{2}-\d{2}$/.test(s), info: s };
  });

  add('weightTrend без данных возвращает пустое', function () {
    const t = weightTrend([], {});
    return { ok: t.avg4 === null && t.warning === false, info: 'пусто' };
  });
  add('weightTrend: скачок веса даёт предупреждение', function () {
    const pts = [
      { date: '2026-01-01', weight: 100 }, { date: '2026-01-08', weight: 100 },
      { date: '2026-01-15', weight: 100 }, { date: '2026-01-22', weight: 100 },
      { date: '2026-01-29', weight: 105 }, { date: '2026-02-05', weight: 105 },
      { date: '2026-02-12', weight: 105 }, { date: '2026-02-19', weight: 105 }
    ];
    const t = weightTrend(pts, {});
    return { ok: t.warning === true && t.ratePctPerWeek > 1, info: 'темп: ' + t.ratePctPerWeek.toFixed(2) + ' %/нед' };
  });
  add('weightTrend: ровный вес без предупреждения', function () {
    const pts = [
      { date: '2026-01-01', weight: 100 }, { date: '2026-01-08', weight: 100 },
      { date: '2026-01-15', weight: 100 }, { date: '2026-01-22', weight: 100 },
      { date: '2026-01-29', weight: 100 }, { date: '2026-02-05', weight: 100 },
      { date: '2026-02-12', weight: 100 }, { date: '2026-02-19', weight: 100 }
    ];
    const t = weightTrend(pts, {});
    return { ok: t.warning === false, info: 'темп: ' + t.ratePctPerWeek.toFixed(2) + ' %/нед' };
  });

  await addAsync('Таблица body.measure открывается', async function () {
    const S = storage();
    if (!S) return { ok: false, info: 'storage недоступен' };
    const tbl = await openTable(currentYear());
    if (!tbl) return { ok: false, info: 'причина: ' + (lastRegisterError || lastOpenError || 'неизвестно') };
    return { ok: true, info: 'записей: ' + tbl.count() };
  });

  await addAsync('addMeasure отклоняет пустую дату', async function () {
    const r = await addMeasure({});
    return { ok: !r.ok && r.errors && r.errors.length > 0, info: (r.errors || []).join('; ') };
  });

  await addAsync('addMeasure валидирует отрицательный вес', async function () {
    const r = await addMeasure({ date: '2026-01-01', weight: -1 });
    return { ok: !r.ok, info: (r.errors || []).join('; ') };
  });

    add('defineTable body.measure выполнена', function () {
    return { ok: tableRegistered === true, info: tableRegistered ? 'зарегистрирована' : ('причина: ' + (lastRegisterError || 'неизвестно')) };
  });

  return { results: results };
}

// ===== Экспорт =====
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
  renderBody: renderBody,

  currentYear: currentYear,
  currentDateStr: currentDateStr,

  resolveHeight: resolveHeight,
  sexOf: sexOf,

  listAllMeasures: listAllMeasures,
  getMeasure: getMeasure,
  getBaseline: getBaseline,
  hasBaseline: hasBaseline,

  addMeasure: addMeasure,
  updateMeasure: updateMeasure,
  deleteMeasure: deleteMeasure,

  validateMeasure: validateMeasure,
  canDeleteMeasure: canDeleteMeasure,
  canSetBaseline: canSetBaseline,

  tenthsToCm: tenthsToCm,
  tenthsToKg: tenthsToKg,
  cmToTenths: cmToTenths,
  kgToTenths: kgToTenths,

  bmi: bmi,
  bmiCategory: bmiCategory,
  bmiCategoryLabel: bmiCategoryLabel,

  waistRisk: waistRisk,
  waistRiskLabel: waistRiskLabel,
  waistHeightRatio: waistHeightRatio,
  waistHeightVerdict: waistHeightVerdict,
  waistHipRatio: waistHipRatio,
  waistHipVerdict: waistHipVerdict,

  calfRisk: calfRisk,
  bodyFatNavy: bodyFatNavy,
  fatMassKg: fatMassKg,
  leanMassKg: leanMassKg,

  movingAvg: movingAvg,
  weightTrend: weightTrend,
  renderChart: renderChart,

  MEASURE_FIELDS: MEASURE_FIELDS,
  LIMITS: {
    trendWindow: TREND_WINDOW,
    trendLookbackDays: TREND_LOOKBACK_DAYS,
    trendWarnPctPerWeek: TREND_WARN_PCT_PER_WEEK,
    maxNote: MAX_NOTE
  }
};