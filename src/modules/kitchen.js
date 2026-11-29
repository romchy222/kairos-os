'use strict';

/* Kairos OS · 0.12.3 · Питание: свои нормы КБЖУ и рецепты */

const PATCH_LABEL = 'KAI-PATCH-123N';
const CANONICAL_YEAR = 2000;

const FOLDER_NORMS = '55 Питание/Нормы';
const FOLDER_RECIPES = '55 Питание/Рецепты';
const FOLDER_LOG = '55 Питание/Дневник рецептов';

const TABLE_NORMS = 'nutrition.norms';
const TABLE_RECIPES = 'nutrition.recipes';
const TABLE_LOG = 'nutrition.recipe_log';

const MODES = ['auto', 'manual'];
const MODE_LABELS = { auto: 'Авто', manual: 'Вручную' };

const RECIPE_CATEGORIES = ['breakfast', 'lunch', 'dinner', 'snack', 'drink'];
const CATEGORY_LABELS = {
  breakfast: 'Завтрак',
  lunch: 'Обед',
  dinner: 'Ужин',
  snack: 'Перекус',
  drink: 'Напиток'
};

const LIMIT_CALORIES = 10000;
const LIMIT_MACRO = 1000;
const LIMIT_WATER = 10000;

const DEFAULT_NORMS = { mode: 'auto', calories: 0, protein: 0, fat: 0, carbs: 0, water: 2500 };

const NORM_COLUMNS = [
  { name: 'mode', type: 'enum', label: 'Режим', values: MODES.slice(), required: true },
  { name: 'calories', type: 'int', label: 'Калории', min: 0, max: LIMIT_CALORIES },
  { name: 'protein', type: 'int', label: 'Белки, г', min: 0, max: LIMIT_MACRO },
  { name: 'fat', type: 'int', label: 'Жиры, г', min: 0, max: LIMIT_MACRO },
  { name: 'carbs', type: 'int', label: 'Углеводы, г', min: 0, max: LIMIT_MACRO },
  { name: 'water', type: 'int', label: 'Вода, мл', min: 0, max: LIMIT_WATER },
  { name: 'updated', type: 'str', label: 'Изменено', maxLen: 20 }
];

const RECIPE_COLUMNS = [
  { name: 'title', type: 'str', label: 'Название', required: true, maxLen: 120 },
  { name: 'category', type: 'enum', label: 'Категория', values: RECIPE_CATEGORIES.slice(), required: true },
  { name: 'calories', type: 'int', label: 'Калории', min: 0, max: 5000 },
  { name: 'protein', type: 'int', label: 'Белки, г', min: 0, max: 500 },
  { name: 'fat', type: 'int', label: 'Жиры, г', min: 0, max: 500 },
  { name: 'carbs', type: 'int', label: 'Углеводы, г', min: 0, max: 500 },
  { name: 'servings', type: 'int', label: 'Порций', min: 1, max: 30 },
  { name: 'minutes', type: 'int', label: 'Минут', min: 0, max: 1440 },
  { name: 'steps', type: 'str', label: 'Приготовление', maxLen: 4000 },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 500 },
  { name: 'created', type: 'str', label: 'Создан', maxLen: 20 },
  { name: 'updated', type: 'str', label: 'Изменён', maxLen: 20 },
  // Состав: «код_продукта:граммы;…» из справочника «Питания» (u:… — свои продукты)
  { name: 'ingredients', type: 'str', label: 'Состав', maxLen: 2000 }
];
const RECIPE_COLUMNS_V1 = RECIPE_COLUMNS.slice(0, RECIPE_COLUMNS.length - 1);

const LOG_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'recipe', type: 'str', label: 'Рецепт', maxLen: 60 },
  { name: 'title', type: 'str', label: 'Название', maxLen: 120 },
  { name: 'servings', type: 'int', label: 'Порций', min: 1, max: 30 },
  { name: 'calories', type: 'int', label: 'Калории', min: 0, max: 10000 },
  { name: 'protein', type: 'int', label: 'Белки, г', min: 0, max: 1000 },
  { name: 'fat', type: 'int', label: 'Жиры, г', min: 0, max: 1000 },
  { name: 'carbs', type: 'int', label: 'Углеводы, г', min: 0, max: 1000 },
  { name: 'created', type: 'str', label: 'Создан', maxLen: 20 }
];

let started = false;
let manualNorms = null;

function pad2(value) {
  const s = String(Math.abs(Math.floor(Number(value) || 0)));
  return s.length < 2 ? '0' + s : s;
}

function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function formatDateRu(date) {
  const s = String(date || '');
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) { return s; }
  return m[3] + '.' + m[2] + '.' + m[1];
}

// Локальное время «ГГГГ-ММ-ДДTчч:мм:сс» (19 символов): столбцы created/updated допускают не больше 20.
function nowIso() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
    'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
}

function notice(text) {
  try { new obsidian.Notice(String(text)); } catch (e) { console.log('[kitchen]', text); }
}

function guard(promise) {
  if (!promise || typeof promise.catch !== 'function') { return promise; }
  return promise.catch(function (e) {
    console.error('[kitchen]', e);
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
  } catch (e) { console.error('[kitchen] refresh', e); }
}

function rowsOf(table) {
  if (!table || typeof table.all !== 'function') { return []; }
  try { const r = table.all(); return Array.isArray(r) ? r : []; } catch (e) { return []; }
}

function rowId(row) {
  if (!row) { return ''; }
  return String(row.id || row._id || row.key || '');
}

async function openYear(plugin, table, year) {
  const S = storeOf(plugin);
  if (!S || typeof S.openTable !== 'function') { return null; }
  try { return await S.openTable(table, year); } catch (e) { return null; }
}

function tableAdd(table, obj) {
  if (!table || typeof table.add !== 'function') { return null; }
  try { return table.add(obj); } catch (e) { console.error('[kitchen] add', e); return null; }
}

function tableUpdate(table, row, patch) {
  if (!table || typeof table.update !== 'function') { return false; }
  try { table.update(row, patch); return true; }
  catch (e1) {
    try { table.update(rowId(row), patch); return true; }
    catch (e2) { console.error('[kitchen] update', e2); return false; }
  }
}

function tableRemove(table, row) {
  if (!table || typeof table.remove !== 'function') { return false; }
  try { table.remove(row); return true; }
  catch (e1) {
    try { table.remove(rowId(row)); return true; }
    catch (e2) { console.error('[kitchen] remove', e2); return false; }
  }
}

function normalizeMode(value) {
  const v = String(value == null ? '' : value).trim().toLowerCase();
  return MODES.indexOf(v) >= 0 ? v : 'auto';
}

function categoryLabel(value) {
  return CATEGORY_LABELS[String(value)] || 'Обед';
}

function parseNum(value) {
  if (typeof value === 'number' && isFinite(value)) { return Math.max(0, Math.round(value)); }
  let s = String(value == null ? '' : value).replace(/[\s\u00a0]/g, '').replace(',', '.');
  s = s.replace(/[^0-9.]/g, '');
  if (!s) { return 0; }
  const n = parseFloat(s);
  if (!isFinite(n) || n < 0) { return 0; }
  return Math.round(n);
}

function kcalFromMacros(protein, fat, carbs) {
  const p = Number(protein) || 0;
  const f = Number(fat) || 0;
  const c = Number(carbs) || 0;
  return Math.round(p * 4 + f * 9 + c * 4);
}

function macroLine(row) {
  const r = row || {};
  return 'Б ' + (Number(r.protein) || 0) + ' · Ж ' + (Number(r.fat) || 0) + ' · У ' + (Number(r.carbs) || 0);
}

function formatGrams(value) {
  const v = Math.round(Number(value) || 0);
  return v > 0 ? String(v) + ' г' : '—';
}

function minutesLabel(value) {
  const m = Math.round(Number(value) || 0);
  if (m <= 0) { return '—'; }
  if (m < 60) { return String(m) + ' мин'; }
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? String(h) + ' ч ' + rest + ' мин' : String(h) + ' ч';
}

function snippet(text, max) {
  const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  const lim = Number(max) > 0 ? Number(max) : 90;
  if (s.length <= lim) { return s; }
  return s.slice(0, lim - 1).replace(/[\s,.;:]+$/, '') + '…';
}

function recipeKcal(row) {
  const r = row || {};
  const own = Number(r.calories) || 0;
  if (own > 0) { return Math.round(own); }
  return kcalFromMacros(r.protein, r.fat, r.carbs);
}

function remainingCalories(norm, eaten) {
  const n = Number(norm) || 0;
  const e = Number(eaten) || 0;
  return Math.max(0, Math.round(n - e));
}

function sharePercent(part, total) {
  const t = Number(total) || 0;
  if (t <= 0) { return 0; }
  return Math.round(((Number(part) || 0) / t) * 100);
}

function sumLogs(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const out = { calories: 0, protein: 0, fat: 0, carbs: 0, count: 0 };
  list.forEach(function (r) {
    out.calories += Number(r.calories) || 0;
    out.protein += Number(r.protein) || 0;
    out.fat += Number(r.fat) || 0;
    out.carbs += Number(r.carbs) || 0;
    out.count += 1;
  });
  return out;
}

function normSummaryText(state) {
  const s = state || {};
  const mode = normalizeMode(s.mode);
  if (mode === 'auto') { return 'Авто · по профилю'; }
  return 'Вручную · ' + (Number(s.calories) || 0) + ' ккал · Б ' + (Number(s.protein) || 0)
    + ' · Ж ' + (Number(s.fat) || 0) + ' · У ' + (Number(s.carbs) || 0)
    + ' · вода ' + (Number(s.water) || 0) + ' мл';
}

function validateNorm(state) {
  const errs = [];
  const s = state || {};
  const mode = normalizeMode(s.mode);
  if (mode !== 'manual') { return errs; }
  const cal = parseInt(s.calories, 10) || 0;
  if (cal <= 0) { errs.push('Укажите калории больше нуля'); }
  if (cal > LIMIT_CALORIES) { errs.push('Калорий не больше ' + LIMIT_CALORIES); }
  const water = parseInt(s.water, 10) || 0;
  if (water <= 0) { errs.push('Укажите норму воды'); }
  if (water > LIMIT_WATER) { errs.push('Воды не больше ' + LIMIT_WATER + ' мл'); }
  ['protein', 'fat', 'carbs'].forEach(function (k) {
    const v = parseInt(s[k], 10) || 0;
    if (v < 0) { errs.push('Значение не может быть отрицательным'); }
    if (v > LIMIT_MACRO) { errs.push('Слишком большое значение'); }
  });
  return errs;
}

function validateRecipe(state) {
  const errs = [];
  const s = state || {};
  if (!String(s.title == null ? '' : s.title).trim()) { errs.push('Укажите название рецепта'); }
  if (RECIPE_CATEGORIES.indexOf(String(s.category)) < 0) { errs.push('Выберите категорию'); }
  if (!(Number(s.calories) > 0)) { errs.push('Укажите калорийность больше нуля'); }
  const servings = parseInt(s.servings, 10);
  if (isFinite(servings) && (servings < 1 || servings > 30)) { errs.push('Порций от 1 до 30'); }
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

function normFromRow(row) {
  const r = row || {};
  return {
    row: row || null,
    id: rowId(row),
    mode: normalizeMode(r.mode),
    calories: parseInt(r.calories, 10) || 0,
    protein: parseInt(r.protein, 10) || 0,
    fat: parseInt(r.fat, 10) || 0,
    carbs: parseInt(r.carbs, 10) || 0,
    water: parseInt(r.water, 10) || 2500
  };
}

async function loadNorms(plugin) {
  const t = await openYear(plugin, TABLE_NORMS, CANONICAL_YEAR);
  const rows = rowsOf(t);
  if (!rows.length) { return normFromRow({ mode: 'auto', water: DEFAULT_NORMS.water }); }
  return normFromRow(rows[0]);
}

async function saveNorms(plugin, state) {
  const t = await openYear(plugin, TABLE_NORMS, CANONICAL_YEAR);
  if (!t) { notice('Хранилище недоступно'); return false; }
  const payload = {
    mode: normalizeMode(state.mode),
    calories: Math.max(0, parseInt(state.calories, 10) || 0),
    protein: Math.max(0, parseInt(state.protein, 10) || 0),
    fat: Math.max(0, parseInt(state.fat, 10) || 0),
    carbs: Math.max(0, parseInt(state.carbs, 10) || 0),
    water: Math.max(0, parseInt(state.water, 10) || 0),
    updated: nowIso()
  };
  const rows = rowsOf(t);
  const ok = rows.length ? tableUpdate(t, rows[0], payload) : !!tableAdd(t, payload);
  if (!ok) { notice('Не удалось сохранить нормы'); return false; }
  manualNorms = state.mode === 'manual' ? payload : null;
  return true;
}

function patchNutrition(plugin) {var __kaiR;
try {
  __kaiR = (function () {

  const mod = moduleOf(plugin, 'nutrition');
  if (!mod) { return false; }
  if (mod.__kaiNormHook) { return true; }
  try {
    const keys = Object.keys(mod).filter(function (k) {
      return typeof mod[k] === 'function' && /norm|target|goal/i.test(k);
    });
    if (!keys.length) { return false; }
    keys.forEach(function (k) {
      const orig = mod[k];
      mod[k] = function () {
        const res = orig.apply(this, arguments);
        try {
          if (manualNorms && manualNorms.mode === 'manual' && res && typeof res === 'object') {
            if (res.calories != null) { res.calories = manualNorms.calories; }
            if (res.protein != null) { res.protein = manualNorms.protein; }
            if (res.fat != null) { res.fat = manualNorms.fat; }
            if (res.carbs != null) { res.carbs = manualNorms.carbs; }
            if (res.water != null) { res.water = manualNorms.water; }
          }
        } catch (e) { /* ничего не ломаем */ }
        return res;
      };
    });
    mod.__kaiNormHook = true;
    return true;
  } catch (e) {
    console.error('[kitchen] patchNutrition', e);
    return false;
  }

  }).call(this);
} catch (__kaiE) {
  try { console.warn('patchNutrition', __kaiE); } catch (__kaiX) {}
  return false;
}
return (__kaiR === null || typeof __kaiR === 'undefined') ? false : __kaiR;}

/* ---------- Состав рецепта ---------- */
function parseIngredients(raw) {
  return String(raw || '').split(';').map(function (part) {
    const i = part.lastIndexOf(':');
    if (i <= 0) return null;
    const code = part.slice(0, i).trim();
    const grams = Math.max(0, Math.round(Number(part.slice(i + 1)) || 0));
    return code && grams > 0 ? { code: code, grams: grams } : null;
  }).filter(Boolean);
}

function serializeIngredients(list) {
  return (list || []).filter(function (x) { return x && x.code && Number(x.grams) > 0; })
    .map(function (x) { return x.code + ':' + Math.round(Number(x.grams)); }).join(';').slice(0, 2000);
}

// Справочник продуктов «Питания» (база + свои). null — модуль питания недоступен.
async function productCatalog(plugin) {
  const nut = moduleOf(plugin, 'nutrition');
  if (!nut || typeof nut.productIndex !== 'function') return null;
  let user = [];
  try { if (typeof nut.loadAll === 'function') user = (await nut.loadAll()).products || []; } catch (e) { user = []; }
  return nut.productIndex(user);
}

// КБЖУ на одну порцию по составу. Белки/жиры/углеводы в справочнике — десятые доли грамма на 100 г.
function macrosFromIngredients(list, idx, servings) {
  const t = { kcal: 0, protein: 0, fat: 0, carbs: 0, grams: 0 };
  (list || []).forEach(function (x) {
    const p = idx && idx[x.code];
    if (!p) return;
    const k = Number(x.grams) / 100;
    t.kcal += (Number(p.kcal) || 0) * k;
    t.protein += (Number(p.protein) || 0) * k / 10;
    t.fat += (Number(p.fat) || 0) * k / 10;
    t.carbs += (Number(p.carbs) || 0) * k / 10;
    t.grams += Number(x.grams) || 0;
  });
  const n = Math.max(1, Number(servings) || 1);
  return {
    calories: Math.round(t.kcal / n), protein: Math.round(t.protein / n),
    fat: Math.round(t.fat / n), carbs: Math.round(t.carbs / n), grams: Math.round(t.grams / n)
  };
}

async function listRecipes(plugin) {
  const t = await openYear(plugin, TABLE_RECIPES, CANONICAL_YEAR);
  const out = rowsOf(t).map(function (r) {
    return {
      row: r,
      id: rowId(r),
      title: String(r.title || ''),
      category: String(r.category || 'lunch'),
      calories: parseInt(r.calories, 10) || 0,
      protein: parseInt(r.protein, 10) || 0,
      fat: parseInt(r.fat, 10) || 0,
      carbs: parseInt(r.carbs, 10) || 0,
      servings: parseInt(r.servings, 10) || 1,
      minutes: parseInt(r.minutes, 10) || 0,
      steps: String(r.steps || ''),
      note: String(r.note || ''),
      ingredients: parseIngredients(r.ingredients)
    };
  });
  out.sort(function (a, b) {
    const ua = String(a.row.updated || a.row.created || '');
    const ub = String(b.row.updated || b.row.created || '');
    if (ua !== ub) { return ua < ub ? 1 : -1; }
    return String(a.title).localeCompare(String(b.title), 'ru');
  });
  return out;
}

async function saveRecipe(plugin, state) {
  const t = await openYear(plugin, TABLE_RECIPES, CANONICAL_YEAR);
  if (!t) { notice('Хранилище недоступно'); return false; }
  const payload = {
    title: String(state.title || '').trim(),
    category: String(state.category || 'lunch'),
    calories: Math.max(0, parseInt(state.calories, 10) || 0),
    protein: Math.max(0, parseInt(state.protein, 10) || 0),
    fat: Math.max(0, parseInt(state.fat, 10) || 0),
    carbs: Math.max(0, parseInt(state.carbs, 10) || 0),
    servings: Math.max(1, parseInt(state.servings, 10) || 1),
    minutes: Math.max(0, parseInt(state.minutes, 10) || 0),
    steps: String(state.steps || '').trim(),
    note: String(state.note || '').trim(),
    ingredients: serializeIngredients(state.ingredients),
    updated: nowIso()
  };
  if (state.id) {
    const row = rowsOf(t).filter(function (r) { return rowId(r) === state.id; })[0];
    if (!row || !tableUpdate(t, row, payload)) { notice('Не удалось сохранить рецепт'); return false; }
  } else {
    payload.created = nowIso();
    const added = tableAdd(t, payload);
    if (!added) { notice('Не удалось сохранить рецепт'); return false; }
    state.id = rowId(added);
  }
  refresh(plugin);
  return true;
}

async function deleteRecipe(plugin, recipe) {
  if (!window.confirm('Удалить рецепт «' + String(recipe.title || '') + '»?')) { return; }
  const t = await openYear(plugin, TABLE_RECIPES, CANONICAL_YEAR);
  if (t && recipe.row) { tableRemove(t, recipe.row); }
  refresh(plugin);
  notice('Рецепт удалён');
}

async function eatRecipe(plugin, recipe, servings) {
  const n = Math.max(1, parseInt(servings, 10) || 1);
  const date = todayStr();
  const year = parseInt(date.slice(0, 4), 10) || new Date().getFullYear();
  const t = await openYear(plugin, TABLE_LOG, year);
  if (!t) { notice('Хранилище недоступно'); return false; }
  const added = tableAdd(t, {
    date: date,
    recipe: recipe.id,
    title: recipe.title,
    servings: n,
    calories: (Number(recipe.calories) || 0) * n,
    protein: (Number(recipe.protein) || 0) * n,
    fat: (Number(recipe.fat) || 0) * n,
    carbs: (Number(recipe.carbs) || 0) * n,
    created: nowIso()
  });
  if (!added) { notice('Не удалось записать приём'); return false; }
  refresh(plugin);
  notice('Записано: ' + recipe.title + ' · ' + ((Number(recipe.calories) || 0) * n) + ' ккал');
  return true;
}

async function todayLogTotals(plugin, date) {
  const day = date || todayStr();
  const year = parseInt(day.slice(0, 4), 10) || new Date().getFullYear();
  const t = await openYear(plugin, TABLE_LOG, year);
  const rows = rowsOf(t).filter(function (r) { return String(r.date || '') === day; });
  return sumLogs(rows);
}

function input(ui, opts) {
  const o = opts || {};
  const el = ui.h('input', { class: 'kai-kit-input' + (o.class ? ' ' + o.class : '') });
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
  const el = ui.h('textarea', { class: 'kai-kit-textarea' });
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
  const el = ui.h('select', { class: 'kai-kit-select' });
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
  const box = ui.h('div', { class: 'kai-kit-field' });
  box.appendChild(ui.h('div', { class: 'kai-kit-label', text: String(label || '') }));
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

async function openRecipeModal(plugin, ui, recipeId) {
  let existing = null;
  if (recipeId) {
    const list = await listRecipes(plugin);
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === recipeId) { existing = list[i]; break; }
    }
    if (!existing) { notice('Рецепт не найден'); return; }
  }
  const state = {
    id: existing ? existing.id : '',
    title: existing ? existing.title : '',
    category: existing ? existing.category : 'lunch',
    calories: existing ? existing.calories : 0,
    protein: existing ? existing.protein : 0,
    fat: existing ? existing.fat : 0,
    carbs: existing ? existing.carbs : 0,
    servings: existing ? existing.servings : 1,
    minutes: existing ? existing.minutes : 0,
    steps: existing ? existing.steps : '',
    note: existing ? existing.note : '',
    ingredients: existing ? existing.ingredients.map(function (x) { return { code: x.code, grams: x.grams }; }) : []
  };
  let saveFn = null;
  const catalog = await productCatalog(plugin);

  ui.openModal({
    title: existing ? 'Изменить рецепт' : 'Новый рецепт',
    width: 720,
    content: function (body, close) {
      body.appendChild(field(ui, 'Название', input(ui, {
        value: state.title,
        placeholder: 'Например: Овсянка с ягодами',
        onInput: function (v) { state.title = v; }
      })));

      let recalcRef = null;
      const row1 = ui.h('div', { class: 'kai-kit-row' });
      row1.appendChild(field(ui, 'Категория', select(ui, {
        value: state.category,
        options: RECIPE_CATEGORIES.map(function (c) { return { value: c, label: CATEGORY_LABELS[c] }; }),
        onChange: function (v) { state.category = v; }
      })));
      row1.appendChild(field(ui, 'Порций', input(ui, {
        type: 'number', min: 1, max: 30, value: state.servings, width: '84px',
        onInput: function (v) { state.servings = Math.max(1, parseInt(v, 10) || 1); if (recalcRef) recalcRef(); }
      })));
      row1.appendChild(field(ui, 'Минут', input(ui, {
        type: 'number', min: 0, max: 1440, value: state.minutes, width: '84px',
        onInput: function (v) { state.minutes = Math.max(0, parseInt(v, 10) || 0); }
      })));
      body.appendChild(row1);

      // ---- Состав из справочника продуктов: КБЖУ на порцию считается автоматически
      const macroInputs = {};
      const ingBox = ui.h('div', { class: 'kai-kit-ings' });
      const ingSum = ui.h('div', { class: 'kai-kit-ing-sum kai-muted' });
      const products = catalog ? Object.keys(catalog).map(function (k) { return catalog[k]; })
        .sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ru'); }) : [];
      recalcRef = function () {
        if (!catalog || !state.ingredients.length) {
          ingSum.textContent = catalog ? 'Добавьте продукты — КБЖУ на порцию посчитается сам. Или введите значения вручную ниже.' : '';
          return;
        }
        const m = macrosFromIngredients(state.ingredients, catalog, state.servings);
        ['calories', 'protein', 'fat', 'carbs'].forEach(function (k) {
          state[k] = m[k];
          if (macroInputs[k]) macroInputs[k].value = String(m[k]);
        });
        ingSum.textContent = 'На порцию (~' + m.grams + ' г): ' + m.calories + ' ккал · Б ' + m.protein + ' · Ж ' + m.fat + ' · У ' + m.carbs;
      };
      const drawIngs = function () {
        ui.clear(ingBox);
        state.ingredients.forEach(function (it, idx) {
          const sel = ui.h('select', { class: 'kai-kit-input kai-kit-ing-product' });
          products.forEach(function (p) {
            const o = ui.h('option', { value: p.code, text: p.name + ' · ' + Math.round(Number(p.kcal) || 0) + ' ккал' });
            if (p.code === it.code) o.selected = true;
            sel.appendChild(o);
          });
          sel.addEventListener('change', function () { it.code = sel.value; recalcRef(); });
          const g = input(ui, { type: 'number', min: 1, max: 5000, value: it.grams, width: '90px', onInput: function (v) { it.grams = Math.max(0, parseInt(v, 10) || 0); recalcRef(); } });
          const del = ui.button('×', { kind: 'ghost', small: true, onClick: function () { state.ingredients.splice(idx, 1); drawIngs(); recalcRef(); } });
          ingBox.appendChild(ui.h('div', { class: 'kai-kit-ing-row' }, sel, g, ui.h('span', { class: 'kai-muted', text: 'г' }), del));
        });
      };
      if (catalog) {
        const addIng = ui.button('+ Продукт', { kind: 'secondary', small: true, onClick: function () {
          state.ingredients.push({ code: products.length ? products[0].code : '', grams: 100 });
          drawIngs(); recalcRef();
        } });
        body.appendChild(field(ui, 'Состав', ui.h('div', {}, ingBox, ui.h('div', { class: 'kai-row kai-mt' }, addIng), ingSum)));
        drawIngs();
      }

      const row2 = ui.h('div', { class: 'kai-kit-row' });
      row2.appendChild(field(ui, 'Ккал на порцию', macroInputs.calories = input(ui, {
        type: 'number', min: 0, max: 5000, value: state.calories, width: '96px',
        onInput: function (v) { state.calories = Math.max(0, parseInt(v, 10) || 0); }
      })));
      row2.appendChild(field(ui, 'Белки, г', macroInputs.protein = input(ui, {
        type: 'number', min: 0, max: 500, value: state.protein, width: '84px',
        onInput: function (v) { state.protein = Math.max(0, parseInt(v, 10) || 0); }
      })));
      row2.appendChild(field(ui, 'Жиры, г', macroInputs.fat = input(ui, {
        type: 'number', min: 0, max: 500, value: state.fat, width: '84px',
        onInput: function (v) { state.fat = Math.max(0, parseInt(v, 10) || 0); }
      })));
      row2.appendChild(field(ui, 'Углеводы, г', macroInputs.carbs = input(ui, {
        type: 'number', min: 0, max: 500, value: state.carbs, width: '84px',
        onInput: function (v) { state.carbs = Math.max(0, parseInt(v, 10) || 0); }
      })));
      body.appendChild(row2);
      if (recalcRef) recalcRef();

      body.appendChild(field(ui, 'Приготовление', textarea(ui, {
        rows: 6,
        value: state.steps,
        placeholder: 'Шаги: что за чем',
        onInput: function (v) { state.steps = v; }
      })));

      body.appendChild(field(ui, 'Заметка', textarea(ui, {
        rows: 2,
        value: state.note,
        placeholder: 'Необязательно',
        onInput: function (v) { state.note = v; }
      })));

      saveFn = async function () {
        const errs = validateRecipe(state);
        if (errs.length) { notice(errs[0]); return; }
        const ok = await saveRecipe(plugin, state);
        if (!ok) { return; }
        close();
        notice(existing ? 'Рецепт обновлён' : 'Рецепт создан');
      };
    },
    buttons: [
      { label: 'Сохранить', accent: 'violet', onClick: function () { if (saveFn) { guard(saveFn()); } } },
      { label: 'Отмена' }
    ]
  });
}

async function openRecipeView(plugin, ui, recipe) {
  const list = await listRecipes(plugin);
  const fresh = list.filter(function (x) { return x.id === recipe.id; })[0] || recipe;
  let servings = 1;
  const catalog = (fresh.ingredients && fresh.ingredients.length) ? await productCatalog(plugin) : null;

  ui.openModal({
    title: fresh.title || 'Рецепт',
    width: 700,
    content: function (body, close) {
      const meta = [categoryLabel(fresh.category), fresh.minutes > 0 ? minutesLabel(fresh.minutes) : '', fresh.servings + ' порц.'].filter(Boolean).join(' · ');
      body.appendChild(ui.h('div', { class: 'kai-kit-hint', text: meta }));

      const stats = ui.h('div', { class: 'kai-kit-recipe-stats' });
      [['Ккал', String(recipeKcal(fresh))], ['Белки', formatGrams(fresh.protein)], ['Жиры', formatGrams(fresh.fat)], ['Углеводы', formatGrams(fresh.carbs)]].forEach(function (pair) {
        const cell = ui.h('div', { class: 'kai-kit-stat' });
        cell.appendChild(ui.h('div', { class: 'kai-kit-stat-label', text: pair[0] }));
        cell.appendChild(ui.h('div', { class: 'kai-kit-stat-value', text: pair[1] }));
        stats.appendChild(cell);
      });
      body.appendChild(stats);

      if (catalog) {
        body.appendChild(ui.h('div', { class: 'kai-kit-label', text: 'Состав на ' + fresh.servings + ' порц.' }));
        const ul = ui.h('div', { class: 'kai-kit-ings' });
        fresh.ingredients.forEach(function (x) {
          const p = catalog[x.code];
          ul.appendChild(ui.h('div', { class: 'kai-kit-ing-row' },
            ui.h('span', { class: 'kai-kit-ing-product', text: p ? p.name : 'Продукт удалён из справочника' }),
            ui.h('span', { class: 'kai-muted', text: x.grams + ' г' })));
        });
        body.appendChild(ul);
      }

      if (fresh.steps) {
        body.appendChild(ui.h('div', { class: 'kai-kit-label', text: 'Приготовление' }));
        const pre = ui.h('div', { class: 'kai-kit-steps' });
        pre.textContent = fresh.steps;
        body.appendChild(pre);
      }

      if (fresh.note) {
        body.appendChild(ui.h('div', { class: 'kai-kit-hint', text: fresh.note }));
      }

      body.appendChild(field(ui, 'Порций', input(ui, {
        type: 'number', min: 1, max: 30, value: 1, width: '84px',
        onInput: function (v) { servings = Math.max(1, parseInt(v, 10) || 1); }
      })));

      body.appendChild(ui.h('div', { class: 'kai-kit-hint', text: 'Справочная информация, не медицинская рекомендация.' }));

      body.appendChild(ui.button('Съел', { accent: 'emerald', onClick: function () {
        guard(eatRecipe(plugin, fresh, servings));
        close();
      } }));
    },
    buttons: [
      { label: 'Изменить', onClick: function () { guard(openRecipeModal(plugin, ui, fresh.id)); } },
      { label: 'Закрыть' }
    ]
  });
}

async function openRecipesListModal(plugin, ui) {
  const list = await listRecipes(plugin);
  let filter = '';

  ui.openModal({
    title: 'Рецепты',
    width: 740,
    content: function (body) {
      body.appendChild(input(ui, {
        placeholder: 'Поиск по названию',
        onInput: function (v) { filter = v; render(); }
      }));
      const box = ui.h('div', { class: 'kai-kit-recipe-list' });
      body.appendChild(box);

      function render() {
        ui.clear(box);
        if (!list.length) {
          box.appendChild(ui.h('div', { class: 'kai-kit-hint', text: 'Пока ни одного рецепта' }));
          return;
        }
        const q = filter.trim().toLowerCase();
        const shown = list.filter(function (r) { return !q || r.title.toLowerCase().indexOf(q) >= 0; });
        if (!shown.length) {
          box.appendChild(ui.h('div', { class: 'kai-kit-hint', text: 'Ничего не найдено' }));
          return;
        }
        shown.forEach(function (r) {
          const row = ui.h('div', { class: 'kai-kit-recipe-row' });
          const main = ui.h('div', {});
          main.appendChild(ui.h('div', { class: 'kai-kit-recipe-name', text: r.title }));
          main.appendChild(ui.h('div', { class: 'kai-kit-recipe-meta', text: [categoryLabel(r.category), recipeKcal(r) + ' ккал', macroLine(r)].join(' · ') }));
          row.appendChild(main);

          const btns = ui.h('div', { class: 'kai-kit-btns' });
          btns.appendChild(ui.button('Съел', { accent: 'emerald', onClick: function () { guard(eatRecipe(plugin, r, 1)); } }));
          btns.appendChild(ui.button('Открыть', { onClick: function () { guard(openRecipeView(plugin, ui, r)); } }));
          btns.appendChild(ui.button('Изменить', { onClick: function () { guard(openRecipeModal(plugin, ui, r.id)); } }));
          btns.appendChild(ui.button('Удалить', { accent: 'rose', onClick: function () { guard(deleteRecipe(plugin, r)); } }));
          row.appendChild(btns);
          box.appendChild(row);
        });
      }
      render();
    },
    buttons: [
      { label: 'Новый рецепт', accent: 'violet', onClick: function () { guard(openRecipeModal(plugin, ui, null)); } },
      { label: 'Закрыть' }
    ]
  });
}

function fillNormsCard(ui, host, plugin) {
  ui.clear(host);
  let state = { mode: 'auto', calories: 0, protein: 0, fat: 0, carbs: 0, water: 2500 };
  let todayTotals = { calories: 0, protein: 0, fat: 0, carbs: 0, count: 0 };

  const inner = ui.h('div', { class: 'kai-kit-inner' });
  host.appendChild(inner);

  const head = ui.h('div', { class: 'kai-kit-head' });
  head.appendChild(ui.h('div', { class: 'kai-kit-title', text: 'Мои нормы' }));
  inner.appendChild(head);

  const toggle = ui.h('div', { class: 'kai-kit-toggle' });
  inner.appendChild(toggle);

  const bodyBox = ui.h('div', { class: 'kai-kit-norms-body' });
  inner.appendChild(bodyBox);

  const foot = ui.h('div', { class: 'kai-kit-foot' });
  inner.appendChild(foot);

  function paintToggle() {
    ui.clear(toggle);
    MODES.forEach(function (m) {
      const btn = ui.button(MODE_LABELS[m], {
        onClick: function () {
          state.mode = m;
          paintToggle();
          paintBody();
        }
      });
      if (state.mode === m) { btn.classList.add('kai-kit-toggle-on'); }
      toggle.appendChild(btn);
    });
  }

  function paintBody() {
    ui.clear(bodyBox);
    if (state.mode === 'auto') {
      bodyBox.appendChild(ui.h('div', { class: 'kai-kit-hint', text: 'Нормы считаются по профилю: пол, возраст, рост, вес и уровень активности.' }));
    } else {
      const row = ui.h('div', { class: 'kai-kit-row' });
      row.appendChild(field(ui, 'Ккал', input(ui, {
        type: 'number', min: 0, max: 10000, value: state.calories, width: '96px',
        onInput: function (v) { state.calories = Math.max(0, parseInt(v, 10) || 0); }
      })));
      row.appendChild(field(ui, 'Белки, г', input(ui, {
        type: 'number', min: 0, max: 1000, value: state.protein, width: '84px',
        onInput: function (v) { state.protein = Math.max(0, parseInt(v, 10) || 0); }
      })));
      row.appendChild(field(ui, 'Жиры, г', input(ui, {
        type: 'number', min: 0, max: 1000, value: state.fat, width: '84px',
        onInput: function (v) { state.fat = Math.max(0, parseInt(v, 10) || 0); }
      })));
      row.appendChild(field(ui, 'Углеводы, г', input(ui, {
        type: 'number', min: 0, max: 1000, value: state.carbs, width: '84px',
        onInput: function (v) { state.carbs = Math.max(0, parseInt(v, 10) || 0); }
      })));
      row.appendChild(field(ui, 'Вода, мл', input(ui, {
        type: 'number', min: 0, max: 10000, value: state.water, width: '96px',
        onInput: function (v) { state.water = Math.max(0, parseInt(v, 10) || 0); }
      })));
      bodyBox.appendChild(row);
    }

    ui.clear(foot);
    const save = ui.button('Сохранить нормы', { accent: 'violet', onClick: function () {
      guard((async function () {
        const errs = validateNorm(state);
        if (errs.length) { notice(errs[0]); return; }
        await saveNorms(plugin, state);
        patchNutrition(plugin);
        notice('Нормы сохранены');
        refresh(plugin);
      })());
    } });
    foot.appendChild(save);

    if (state.mode === 'manual' && state.calories > 0) {
      foot.appendChild(ui.h('div', { class: 'kai-kit-hint', text: 'Осталось: ' + remainingCalories(state.calories, todayTotals.calories) + ' ккал' }));
    }
    if (todayTotals.count > 0) {
      foot.appendChild(ui.h('div', { class: 'kai-kit-hint', text: 'Из рецептов сегодня: ' + todayTotals.calories + ' ккал · ' + macroLine(todayTotals) }));
    }
  }

  Promise.all([loadNorms(plugin), todayLogTotals(plugin)]).then(function (res) {
    const loaded = res[0];
    todayTotals = res[1];
    state = {
      mode: loaded.mode,
      calories: loaded.calories,
      protein: loaded.protein,
      fat: loaded.fat,
      carbs: loaded.carbs,
      water: loaded.water || 2500
    };
    manualNorms = state.mode === 'manual' ? state : null;
    patchNutrition(plugin);
    paintToggle();
    paintBody();
  }).catch(function (e) {
    console.error('[kitchen] norms card', e);
    bodyBox.appendChild(ui.h('div', { class: 'kai-kit-hint', text: 'Не удалось загрузить нормы' }));
  });
}

function fillRecipesCard(ui, host, plugin) {
  ui.clear(host);
  const inner = ui.h('div', { class: 'kai-kit-inner' });
  host.appendChild(inner);

  const head = ui.h('div', { class: 'kai-kit-head' });
  head.appendChild(ui.h('div', { class: 'kai-kit-title', text: 'Рецепты' }));
  const actions = ui.h('div', { class: 'kai-kit-actions' });
  actions.appendChild(ui.button('Новый рецепт', { accent: 'violet', onClick: function () { guard(openRecipeModal(plugin, ui, null)); } }));
  actions.appendChild(ui.button('Все рецепты', { onClick: function () { guard(openRecipesListModal(plugin, ui)); } }));
  head.appendChild(actions);
  inner.appendChild(head);

  const listEl = ui.h('div', { class: 'kai-kit-recipe-list' });
  inner.appendChild(listEl);
  listEl.appendChild(ui.h('div', { class: 'kai-kit-hint', text: 'Загрузка…' }));

  listRecipes(plugin).then(function (list) {
    ui.clear(listEl);
    if (!list.length) {
      listEl.appendChild(ui.h('div', { class: 'kai-kit-hint', text: 'Пока ни одного рецепта. Нажмите «Новый рецепт».' }));
      return;
    }
    list.slice(0, 6).forEach(function (r) {
      const row = ui.h('div', { class: 'kai-kit-recipe-row' });
      const main = ui.h('div', {});
      main.appendChild(ui.h('div', { class: 'kai-kit-recipe-name', text: r.title }));
      main.appendChild(ui.h('div', { class: 'kai-kit-recipe-meta', text: [categoryLabel(r.category), recipeKcal(r) + ' ккал', macroLine(r), minutesLabel(r.minutes)].filter(Boolean).join(' · ') }));
      row.appendChild(main);
      const btns = ui.h('div', { class: 'kai-kit-btns' });
      btns.appendChild(ui.button('Съел', { accent: 'emerald', onClick: function () { guard(eatRecipe(plugin, r, 1)); } }));
      btns.appendChild(ui.button('Открыть', { onClick: function () { guard(openRecipeView(plugin, ui, r)); } }));
      row.appendChild(btns);
      listEl.appendChild(row);
    });
    if (list.length > 6) {
      listEl.appendChild(ui.h('div', { class: 'kai-kit-hint', text: 'Ещё ' + (list.length - 6) + ' рецептов — в разделе «Все рецепты»' }));
    }
  }).catch(function (e) {
    console.error('[kitchen] recipes card', e);
    ui.clear(listEl);
    listEl.appendChild(ui.h('div', { class: 'kai-kit-hint', text: 'Не удалось загрузить рецепты' }));
  });
}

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

function wrapNutrition(plugin) {
  return hookSection(plugin, 'nutrition', 'Kitchen', function (bodyEl, ctx) {
    if (!bodyEl) { return; }
    const ui = (ctx && ctx.ui) ? ctx.ui : uiOf(plugin);
    if (!ui) { return; }
    if (bodyEl.querySelector && bodyEl.querySelector('.kai-kit-card')) { return; }

    const normsCard = ui.h('div', { class: 'kai-card kai-kit-card' });
    const tiles = bodyEl.querySelector ? bodyEl.querySelector('.kai-tiles') : null;
    if (tiles && tiles.parentNode) { tiles.parentNode.insertBefore(normsCard, tiles.nextSibling); }
    else { bodyEl.insertBefore(normsCard, bodyEl.firstChild); }
    fillNormsCard(ui, normsCard, plugin);

    const recCard = ui.h('div', { class: 'kai-card kai-kit-recipes-card' });
    if (normsCard.parentNode) { normsCard.parentNode.insertBefore(recCard, normsCard.nextSibling); }
    else { bodyEl.appendChild(recCard); }
    fillRecipesCard(ui, recCard, plugin);
  });
}

function showReport(ui, text) {
  ui.openModal({
    title: 'Самотест 0.12.3 · Питание',
    width: 760,
    content: function (body) {
      const area = ui.h('textarea', { class: 'kai-kit-textarea' });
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

  eq('PATCH_LABEL', PATCH_LABEL, 'KAI-PATCH-123N');
  eq('TABLE_NORMS', TABLE_NORMS, 'nutrition.norms');
  eq('TABLE_RECIPES', TABLE_RECIPES, 'nutrition.recipes');
  eq('TABLE_LOG', TABLE_LOG, 'nutrition.recipe_log');
  eq('NORM_COLUMNS: 7', NORM_COLUMNS.length, 7);
  eq('RECIPE_COLUMNS: 13', RECIPE_COLUMNS.length, 13);
  eq('LOG_COLUMNS: 9', LOG_COLUMNS.length, 9);
  eq('RECIPE_CATEGORIES: 5', RECIPE_CATEGORIES.length, 5);
  eq('MODES: 2', MODES.length, 2);

  eq('normalizeMode auto', normalizeMode('auto'), 'auto');
  eq('normalizeMode manual', normalizeMode('manual'), 'manual');
  eq('normalizeMode мусор', normalizeMode('что-то'), 'auto');
  eq('normalizeMode пусто', normalizeMode(''), 'auto');

  eq('kcalFromMacros', kcalFromMacros(30, 20, 50), 500);
  eq('kcalFromMacros ноль', kcalFromMacros(0, 0, 0), 0);

  eq('parseNum 2500', parseNum('2500'), 2500);
  eq('parseNum 12,5', parseNum('12,5'), 13);
  eq('parseNum пусто', parseNum(''), 0);
  eq('parseNum мусор', parseNum('abc'), 0);

  eq('categoryLabel lunch', categoryLabel('lunch'), 'Обед');
  eq('categoryLabel неизвестная', categoryLabel('zzz'), 'Обед');

  eq('minutesLabel 25', minutesLabel(25), '25 мин');
  eq('minutesLabel 70', minutesLabel(70), '1 ч 10 мин');
  eq('minutesLabel 60', minutesLabel(60), '1 ч');
  eq('minutesLabel 0', minutesLabel(0), '—');

  eq('formatGrams 160', formatGrams(160), '160 г');
  eq('formatGrams 0', formatGrams(0), '—');

  eq('macroLine', macroLine({ protein: 10, fat: 8, carbs: 30 }), 'Б 10 · Ж 8 · У 30');

  eq('validateNorm auto', validateNorm({ mode: 'auto' }).length, 0);
  eq('validateNorm manual без ккал', validateNorm({ mode: 'manual', calories: 0, water: 2500 }).length, 1);
  eq('validateNorm manual ок', validateNorm({ mode: 'manual', calories: 2200, protein: 160, fat: 70, carbs: 220, water: 2500 }).length, 0);
  eq('validateNorm без воды', validateNorm({ mode: 'manual', calories: 2200, water: 0 }).length, 1);
  eq('validateNorm много ккал', validateNorm({ mode: 'manual', calories: 20000, water: 2500 }).length, 1);

  eq('validateRecipe ок', validateRecipe({ title: 'Борщ', category: 'lunch', calories: 250, servings: 6 }).length, 0);
  eq('validateRecipe без названия', validateRecipe({ title: '', category: 'lunch', calories: 250, servings: 6 }).length, 1);
  eq('validateRecipe без ккал', validateRecipe({ title: 'Борщ', category: 'lunch', calories: 0, servings: 6 }).length, 1);
  eq('validateRecipe плохая категория', validateRecipe({ title: 'Борщ', category: 'zzz', calories: 250, servings: 6 }).length, 1);
  eq('validateRecipe плохие порции', validateRecipe({ title: 'Борщ', category: 'lunch', calories: 250, servings: 0 }).length, 1);

  eq('recipeKcal своя', recipeKcal({ calories: 320, protein: 10, fat: 5, carbs: 40 }), 320);
  eq('recipeKcal расчёт', recipeKcal({ calories: 0, protein: 10, fat: 5, carbs: 40 }), 40 + 45 + 160);

  eq('remainingCalories', remainingCalories(2200, 900), 1300);
  eq('remainingCalories перебор', remainingCalories(2200, 3000), 0);

  eq('sharePercent 25', sharePercent(50, 200), 25);
  eq('sharePercent ноль', sharePercent(0, 0), 0);

  const empty = sumLogs([]);
  eq('sumLogs пусто ккал', empty.calories, 0);
  eq('sumLogs пусто счёт', empty.count, 0);
  const sums = sumLogs([
    { calories: 300, protein: 10, fat: 8, carbs: 40 },
    { calories: 200, protein: 20, fat: 4, carbs: 10 }
  ]);
  eq('sumLogs ккал', sums.calories, 500);
  eq('sumLogs белки', sums.protein, 30);
  eq('sumLogs счёт', sums.count, 2);

  eq('normSummaryText автo', normSummaryText({ mode: 'auto' }), 'Авто · по профилю');
  eq('normSummaryText manual', normSummaryText({ mode: 'manual', calories: 2200, protein: 160, fat: 70, carbs: 220, water: 2500 }), 'Вручную · 2200 ккал · Б 160 · Ж 70 · У 220 · вода 2500 мл');

  eq('DEFAULT_NORMS вода', DEFAULT_NORMS.water, 2500);
  eq('DEFAULT_NORMS режим', DEFAULT_NORMS.mode, 'auto');

  eq('snippet пробелы', snippet('  a   b  ', 10), 'a b');
  eq('snippet обрезка', snippet('abcdefghij', 5), 'abcd…');

  eq('todayStr длина', todayStr().length, 10);
  eq('formatDateRu', formatDateRu('2026-11-24'), '24.11.2026');

  eq('init это функция', typeof init, 'function');
  eq('dispose это функция', typeof dispose, 'function');
  eq('wrapNutrition это функция', typeof wrapNutrition, 'function');
  eq('patchNutrition это функция', typeof patchNutrition, 'function');
  eq('runSelftest это функция', typeof runSelftest, 'function');
  eq('patchNutrition без модуля', patchNutrition({ pg: { modules: { get: function () { return null; } } } }), false);

  return checks;
}

function registerCommands(plugin) {
  function add(id, name, callback) {
    try { plugin.addCommand({ id: id, name: name, callback: callback }); }
    catch (e) { console.error('[kitchen] addCommand ' + id, e); }
  }
  add('kairos-norms', 'Питание: мои нормы КБЖУ', function () {
    const views = moduleOf(plugin, 'views');
    if (views && typeof views.openMain === 'function') { views.openMain('nutrition'); return; }
    notice('Откройте раздел «Питание»');
  });
  add('kairos-recipes', 'Питание: рецепты', function () {
    const ui = uiOf(plugin);
    if (!ui) { notice('Интерфейс недоступен'); return; }
    guard(openRecipesListModal(plugin, ui));
  });
  add('kairos-kitchen-selftest', 'Kairos: самотест 0.12.3 (Питание)', function () {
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
    const specs = [
      { name: TABLE_NORMS, folder: FOLDER_NORMS, version: 1, history: {}, columns: NORM_COLUMNS },
      { name: TABLE_RECIPES, folder: FOLDER_RECIPES, version: 2, history: { 1: RECIPE_COLUMNS_V1 }, columns: RECIPE_COLUMNS,
        migrations: { 2: function (rec) { if (rec.ingredients == null) rec.ingredients = ''; return rec; } } },
      { name: TABLE_LOG, folder: FOLDER_LOG, version: 1, history: {}, columns: LOG_COLUMNS }
    ];
    specs.forEach(function (spec) {
      try { S.defineTable(spec); } catch (e) { console.error('[kitchen] defineTable ' + spec.name, e); }
    });
  }
  registerCommands(plugin);
  const first = (function () { try { return wrapNutrition(plugin); } catch (e) { return false; } })();
  if (!first) {
    setTimeout(function () {
      try { wrapNutrition(plugin); } catch (e) { console.error('[kitchen] wrap-retry', e); }
    }, 600);
  }
}

function dispose() {
  started = false;
  manualNorms = null;
}

module.exports = {
  init: init,
  dispose: dispose,
  PATCH_LABEL: PATCH_LABEL,
  TABLE_NORMS: TABLE_NORMS,
  TABLE_RECIPES: TABLE_RECIPES,
  TABLE_LOG: TABLE_LOG,
  RECIPE_CATEGORIES: RECIPE_CATEGORIES,
  CATEGORY_LABELS: CATEGORY_LABELS,
  NORM_COLUMNS: NORM_COLUMNS,
  RECIPE_COLUMNS: RECIPE_COLUMNS,
  LOG_COLUMNS: LOG_COLUMNS,
  DEFAULT_NORMS: DEFAULT_NORMS,
  normalizeMode: normalizeMode,
  categoryLabel: categoryLabel,
  parseNum: parseNum,
  kcalFromMacros: kcalFromMacros,
  macroLine: macroLine,
  formatGrams: formatGrams,
  minutesLabel: minutesLabel,
  snippet: snippet,
  recipeKcal: recipeKcal,
  remainingCalories: remainingCalories,
  sharePercent: sharePercent,
  sumLogs: sumLogs,
  normSummaryText: normSummaryText,
  validateNorm: validateNorm,
  validateRecipe: validateRecipe,
  checksToText: checksToText,
  patchNutrition: patchNutrition,
  runSelftest: runSelftest,
  wrapNutrition: wrapNutrition
};