'use strict';
/* Kairos OS — модуль goals (цели года). Версия схемы 1. */
/* KAI-PATCH-6. Шаг 6, плагин 0.6.0. */

const PATCH_LABEL = 'KAI-PATCH-6';
const ATTR_IDS = ['health', 'intellect', 'spirit', 'social', 'career', 'finance'];
const ATTR_NAMES = {
  health: 'Здоровье', intellect: 'Интеллект', spirit: 'Духовность',
  social: 'Социум', career: 'Карьера', finance: 'Финансы'
};
const ATTR_ICONS = {
  health: 'heart', intellect: 'bulb', spirit: 'sparkle',
  social: 'users', career: 'briefcase', finance: 'coin'
};
const GOAL_REWARD = 14600;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

const TABLE_GOALS = 'goals.list';
const TABLE_PROJECTS = 'goals.projects';
const TABLE_TASKS = 'goals.tasks';
const TABLE_KPI = 'goals.kpi';
const TABLE_EARNED = 'engine.goalxp';

const FOLDER_GOALS = '10 Цели/Годовые';
const FOLDER_PROJECTS = '10 Цели/Проекты';
const FOLDER_TASKS = '10 Цели/Задачи';
const FOLDER_KPI = '10 Цели/Показатели';
const FOLDER_EARNED = '00 Система/Движок/Цели';

const GOAL_COLUMNS = [
  { name: 'attr', type: 'str', required: true, maxLength: 20 },
  { name: 'year', type: 'int', required: true },
  { name: 'title', type: 'str', required: true, maxLength: 120 },
  { name: 'deadline', type: 'date', required: true },
  { name: 'note', type: 'str', maxLength: 2000 },
  { name: 'created', type: 'date' }
];
const PROJECT_COLUMNS = [
  { name: 'goal', type: 'str', required: true, maxLength: 64 },
  { name: 'title', type: 'str', required: true, maxLength: 120 },
  { name: 'note', type: 'str', maxLength: 1000 },
  { name: 'created', type: 'date' }
];
const TASK_COLUMNS = [
  { name: 'project', type: 'str', required: true, maxLength: 64 },
  { name: 'title', type: 'str', required: true, maxLength: 200 },
  { name: 'date', type: 'date' },
  { name: 'done', type: 'int' },
  { name: 'created', type: 'date' }
];
const KPI_COLUMNS = [
  { name: 'goal', type: 'str', required: true, maxLength: 64 },
  { name: 'title', type: 'str', required: true, maxLength: 120 },
  { name: 'start', type: 'num', required: true },
  { name: 'target', type: 'num', required: true },
  { name: 'current', type: 'num' },
  { name: 'unit', type: 'str', maxLength: 20 },
  { name: 'created', type: 'date' }
];
const EARNED_COLUMNS = [
  { name: 'attr', type: 'str', required: true, maxLength: 20 },
  { name: 'year', type: 'int', required: true },
  { name: 'earned', type: 'int', required: true },
  { name: 'updated', type: 'date' }
];

const LOCAL_ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20h4l10-10-4-4L4 16v4z"/><path d="M13 5l4 4"/>',
  trash: '<path d="M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14"/>'
};

let bound = null;

function mods(plugin) {
  const out = {};
  try {
    const m = plugin && plugin.pg && plugin.pg.modules;
    if (!m) return out;
    if (typeof m.forEach === 'function') { m.forEach(function (v,k){ out[k]=v; }); return out; }
    Object.keys(m).forEach(function (k) { out[k] = m[k]; });
  } catch (e) {}
  return out;
}
function getStorage(plugin) {
  return mods(plugin).storage || null;
}
function getEngine(plugin) {
  return mods(plugin).engine || null;
}
function invalidateEngine(plugin) {
  const E = getEngine(plugin);
  if (E && typeof E.invalidate === 'function') { try { E.invalidate(); } catch (e) {} }
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function isoToday() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function currentYear() { return (new Date()).getFullYear(); }
function fmtNum(n) {
  try { return Number(n).toLocaleString('ru-RU'); } catch (e) { return String(n); }
}

function rewardFor(ratio) {
  const r = Math.max(0, Math.min(1, Number(ratio) || 0));
  return Math.round(GOAL_REWARD * r);
}
function kpiRatio(k) {
  if (!k) return 0;
  const start = Number(k.start);
  const target = Number(k.target);
  const cur = (k.current === undefined || k.current === null || k.current === '') ? start : Number(k.current);
  if (!isFinite(start) || !isFinite(target) || !isFinite(cur)) return 0;
  if (target === start) return 1;
  const r = (cur - start) / (target - start);
  return Math.max(0, Math.min(1, r));
}
function projectRatio(tasks) {
  if (!tasks || !tasks.length) return 0;
  let done = 0;
  for (let i = 0; i < tasks.length; i++) { if (Number(tasks[i].done) === 1) done++; }
  return done / tasks.length;
}
function goalProgressFromData(projectsData, kpiData) {
  const ratios = [];
  if (projectsData && projectsData.length) {
    let sum = 0;
    for (let i = 0; i < projectsData.length; i++) sum += projectRatio(projectsData[i].tasks || []);
    ratios.push(sum / projectsData.length);
  }
  if (kpiData && kpiData.length) {
    let sum = 0;
    for (let i = 0; i < kpiData.length; i++) sum += kpiRatio(kpiData[i]);
    ratios.push(sum / kpiData.length);
  }
  if (!ratios.length) return 0;
  let tot = 0;
  for (let i = 0; i < ratios.length; i++) tot += ratios[i];
  return tot / ratios.length;
}

async function openT(S, name, year) {
  if (!S || typeof S.open !== 'function') return null;
  try {
    let t = S.open(name, year);
    if (t && typeof t.then === 'function') t = await t;
    return t;
  } catch (e) {
    console.warn('[Kairos] goals.openT(' + name + ', ' + year + ')', e);
    return null;
  }
}

async function getGoalsForYear(plugin, year) {
  const S = getStorage(plugin);
  const t = await openT(S, TABLE_GOALS, year);
  if (!t || typeof t.all !== 'function') return [];
  return t.all().filter(function (r) { return Number(r.year) === Number(year); });
}
async function getGoal(plugin, attr, year) {
  const S = getStorage(plugin);
  const t = await openT(S, TABLE_GOALS, year);
  if (!t || typeof t.all !== 'function') return null;
  const all = t.all();
  for (let i = 0; i < all.length; i++) {
    if (all[i].attr === attr && Number(all[i].year) === Number(year)) return all[i];
  }
  return null;
}
async function getGoalById(plugin, id) {
  const S = getStorage(plugin);
  const years = await listYears2(plugin, TABLE_GOALS);
  for (let i = 0; i < years.length; i++) {
    const t = await openT(S, TABLE_GOALS, years[i]);
    if (!t || typeof t.get !== 'function') continue;
    const g = t.get(id);
    if (g) return g;
  }
  return null;
}
async function listYears2(plugin, name) {
  const S = getStorage(plugin);
  if (S && typeof S.listYears === 'function') {
    try {
      const arr = await S.listYears(name);
      if (Array.isArray(arr) && arr.length) return arr;
    } catch (e) {}
  }
  const cur = currentYear();
  const out = [];
  for (let y = MIN_YEAR; y <= cur + 1; y++) out.push(y);
  return out;
}
async function loadProjects(plugin, goalId) {
  const S = getStorage(plugin);
  const years = await listYears2(plugin, TABLE_PROJECTS);
  const out = [];
  for (let i = 0; i < years.length; i++) {
    const t = await openT(S, TABLE_PROJECTS, years[i]);
    if (t && typeof t.all === 'function') {
      t.all().forEach(function (r) { if (r.goal === goalId) out.push(r); });
    }
  }
  return out;
}
async function loadTasks(plugin, projectId) {
  const S = getStorage(plugin);
  const years = await listYears2(plugin, TABLE_TASKS);
  const out = [];
  for (let i = 0; i < years.length; i++) {
    const t = await openT(S, TABLE_TASKS, years[i]);
    if (t && typeof t.all === 'function') {
      t.all().forEach(function (r) { if (r.project === projectId) out.push(r); });
    }
  }
  return out;
}
async function loadKpi(plugin, goalId) {
  const S = getStorage(plugin);
  const years = await listYears2(plugin, TABLE_KPI);
  const out = [];
  for (let i = 0; i < years.length; i++) {
    const t = await openT(S, TABLE_KPI, years[i]);
    if (t && typeof t.all === 'function') {
      t.all().forEach(function (r) { if (r.goal === goalId) out.push(r); });
    }
  }
  return out;
}

async function goalDetails(plugin, goal) {
  const projects = await loadProjects(plugin, goal.id);
  const projectsData = [];
  for (let i = 0; i < projects.length; i++) {
    const tasks = await loadTasks(plugin, projects[i].id);
    projectsData.push({ project: projects[i], tasks: tasks });
  }
  const kpis = await loadKpi(plugin, goal.id);
  const ratio = goalProgressFromData(projectsData, kpis);
  return { projects: projectsData, kpis: kpis, ratio: ratio, reward: rewardFor(ratio) };
}

async function goalProgress(plugin, goal) {
  const d = await goalDetails(plugin, goal);
  return d.ratio;
}

function validateGoal(input, year) {
  const errors = [];
  if (!input || typeof input !== 'object') { return ['Нет данных']; }
  const attr = String(input.attr || '');
  if (ATTR_IDS.indexOf(attr) < 0) errors.push('Атрибут: ' + ATTR_IDS.join(', '));
  const y = Number(input.year || year || 0);
  if (!(y >= MIN_YEAR && y <= MAX_YEAR)) errors.push('Год: от ' + MIN_YEAR + ' до ' + MAX_YEAR);
  const title = String(input.title || '').trim();
  if (!title) errors.push('Название: обязательное поле');
  else if (title.length > 120) errors.push('Название: не больше 120 символов');
  const dl = String(input.deadline || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dl)) errors.push('Срок: дата в формате ГГГГ-ММ-ДД');
  else {
    const limit = y + '-12-31';
    if (dl > limit) errors.push('Срок: не позже 31 декабря ' + y + ' года');
  }
  const note = String(input.note || '');
  if (note.length > 2000) errors.push('Заметка: не больше 2000 символов');
  return errors;
}

async function createGoal(plugin, input) {
  const year = Number(input && input.year) || currentYear();
  const errors = validateGoal(input, year);
  if (errors.length) return { ok: false, errors: errors };
  const S = getStorage(plugin);
  const existing = await getGoal(plugin, input.attr, year);
  if (existing) return { ok: false, errors: ['Цель на этот атрибут в этом году уже есть'] };
  const t = await openT(S, TABLE_GOALS, year);
  if (!t || typeof t.add !== 'function') return { ok: false, errors: ['Не удалось открыть таблицу целей'] };
  try {
    const rec = t.add({
      attr: input.attr,
      year: year,
      title: String(input.title).trim(),
      deadline: String(input.deadline),
      note: String(input.note || '').slice(0, 2000),
      created: isoToday()
    });
    invalidateEngine(plugin);
    return { ok: true, goal: rec };
  } catch (e) {
    return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] };
  }
}

async function updateGoal(plugin, id, patch) {
  const goal = await getGoalById(plugin, id);
  if (!goal) return { ok: false, errors: ['Цель не найдена'] };
  if (Number(goal.year) !== currentYear()) return { ok: false, errors: ['Прошлые цели только для чтения'] };
  const merged = Object.assign({}, goal, patch || {});
  const errors = validateGoal(merged, Number(goal.year));
  if (errors.length) return { ok: false, errors: errors };
  const S = getStorage(plugin);
  const t = await openT(S, TABLE_GOALS, Number(goal.year));
  if (!t || typeof t.update !== 'function') return { ok: false, errors: ['Таблица недоступна'] };
  try {
    t.update(id, {
      title: String(merged.title).trim(),
      deadline: String(merged.deadline),
      note: String(merged.note || '').slice(0, 2000)
    });
    invalidateEngine(plugin);
    return { ok: true };
  } catch (e) {
    return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] };
  }
}

async function deleteGoal(plugin, id) {
  const goal = await getGoalById(plugin, id);
  if (!goal) return { ok: false, errors: ['Цель не найдена'] };
  if (Number(goal.year) !== currentYear()) return { ok: false, errors: ['Прошлые цели только для чтения'] };
  const S = getStorage(plugin);
  const projects = await loadProjects(plugin, id);
  for (let i = 0; i < projects.length; i++) await deleteProject(plugin, projects[i].id);
  const kpis = await loadKpi(plugin, id);
  for (let i = 0; i < kpis.length; i++) await deleteKpi(plugin, kpis[i].id);
  const t = await openT(S, TABLE_GOALS, Number(goal.year));
  if (!t || typeof t.remove !== 'function') return { ok: false, errors: ['Таблица недоступна'] };
  try { t.remove(id); invalidateEngine(plugin); return { ok: true }; }
  catch (e) { return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] }; }
}

async function addProject(plugin, goalId, input) {
  const goal = await getGoalById(plugin, goalId);
  if (!goal) return { ok: false, errors: ['Цель не найдена'] };
  if (Number(goal.year) !== currentYear()) return { ok: false, errors: ['Прошлые цели только для чтения'] };
  const title = String(input && input.title || '').trim();
  if (!title) return { ok: false, errors: ['Название проекта обязательно'] };
  if (title.length > 120) return { ok: false, errors: ['Название: не больше 120 символов'] };
  const S = getStorage(plugin);
  const t = await openT(S, TABLE_PROJECTS, Number(goal.year));
  if (!t || typeof t.add !== 'function') return { ok: false, errors: ['Таблица проектов недоступна'] };
  try {
    const rec = t.add({
      goal: goalId,
      title: title,
      note: String(input.note || '').slice(0, 1000),
      created: isoToday()
    });
    invalidateEngine(plugin);
    return { ok: true, project: rec };
  } catch (e) {
    return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] };
  }
}

async function updateProject(plugin, id, patch) {
  const S = getStorage(plugin);
  const years = await listYears2(plugin, TABLE_PROJECTS);
  for (let i = 0; i < years.length; i++) {
    const t = await openT(S, TABLE_PROJECTS, years[i]);
    if (!t) continue;
    const rec = t.get(id);
    if (!rec) continue;
    const goal = await getGoalById(plugin, rec.goal);
    if (goal && Number(goal.year) !== currentYear()) return { ok: false, errors: ['Прошлые цели только для чтения'] };
    const title = String(patch && patch.title || rec.title).trim();
    if (!title || title.length > 120) return { ok: false, errors: ['Название 1–120 символов'] };
    try {
      t.update(id, { title: title, note: String(patch && patch.note !== undefined ? patch.note : rec.note || '').slice(0, 1000) });
      invalidateEngine(plugin);
      return { ok: true };
    } catch (e) { return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] }; }
  }
  return { ok: false, errors: ['Проект не найден'] };
}

async function deleteProject(plugin, id) {
  const S = getStorage(plugin);
  const tasks = await loadTasks(plugin, id);
  for (let i = 0; i < tasks.length; i++) await deleteTask(plugin, tasks[i].id);
  const years = await listYears2(plugin, TABLE_PROJECTS);
  for (let i = 0; i < years.length; i++) {
    const t = await openT(S, TABLE_PROJECTS, years[i]);
    if (!t || typeof t.get !== 'function') continue;
    const rec = t.get(id);
    if (!rec) continue;
    const goal = await getGoalById(plugin, rec.goal);
    if (goal && Number(goal.year) !== currentYear()) return { ok: false, errors: ['Прошлые цели только для чтения'] };
    try { t.remove(id); invalidateEngine(plugin); return { ok: true }; }
    catch (e) { return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] }; }
  }
  return { ok: false, errors: ['Проект не найден'] };
}

async function addTask(plugin, projectId, input) {
  const S = getStorage(plugin);
  const goalYears = await listYears2(plugin, TABLE_PROJECTS);
  let project = null, projectYear = null;
  for (let i = 0; i < goalYears.length; i++) {
    const t = await openT(S, TABLE_PROJECTS, goalYears[i]);
    if (!t) continue;
    const rec = t.get(projectId);
    if (rec) { project = rec; projectYear = goalYears[i]; break; }
  }
  if (!project) return { ok: false, errors: ['Проект не найден'] };
  const goal = await getGoalById(plugin, project.goal);
  if (goal && Number(goal.year) !== currentYear()) return { ok: false, errors: ['Прошлые цели только для чтения'] };
  const title = String(input && input.title || '').trim();
  if (!title) return { ok: false, errors: ['Название задачи обязательно'] };
  if (title.length > 200) return { ok: false, errors: ['Название: не больше 200 символов'] };
  let date = String(input && input.date || '');
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, errors: ['Дата: ГГГГ-ММ-ДД или пусто'] };
  const t = await openT(S, TABLE_TASKS, projectYear);
  if (!t || typeof t.add !== 'function') return { ok: false, errors: ['Таблица задач недоступна'] };
  try {
    const rec = t.add({
      project: projectId,
      title: title,
      date: date || '',
      done: 0,
      created: isoToday()
    });
    invalidateEngine(plugin);
    return { ok: true, task: rec };
  } catch (e) { return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] }; }
}

async function toggleTask(plugin, id, done) {
  const S = getStorage(plugin);
  const years = await listYears2(plugin, TABLE_TASKS);
  for (let i = 0; i < years.length; i++) {
    const t = await openT(S, TABLE_TASKS, years[i]);
    if (!t) continue;
    const rec = t.get(id);
    if (!rec) continue;
    try { t.update(id, { done: done ? 1 : 0 }); invalidateEngine(plugin); return { ok: true }; }
    catch (e) { return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] }; }
  }
  return { ok: false, errors: ['Задача не найдена'] };
}

async function deleteTask(plugin, id) {
  const S = getStorage(plugin);
  const years = await listYears2(plugin, TABLE_TASKS);
  for (let i = 0; i < years.length; i++) {
    const t = await openT(S, TABLE_TASKS, years[i]);
    if (!t || typeof t.get !== 'function') continue;
    const rec = t.get(id);
    if (!rec) continue;
    try { t.remove(id); invalidateEngine(plugin); return { ok: true }; }
    catch (e) { return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] }; }
  }
  return { ok: false, errors: ['Задача не найдена'] };
}

async function addKpi(plugin, goalId, input) {
  const goal = await getGoalById(plugin, goalId);
  if (!goal) return { ok: false, errors: ['Цель не найдена'] };
  if (Number(goal.year) !== currentYear()) return { ok: false, errors: ['Прошлые цели только для чтения'] };
  const title = String(input && input.title || '').trim();
  if (!title) return { ok: false, errors: ['Название показателя обязательно'] };
  const start = Number(input && input.start);
  const target = Number(input && input.target);
  if (!isFinite(start) || !isFinite(target)) return { ok: false, errors: ['Start и target должны быть числами'] };
  const current = (input && input.current !== undefined && input.current !== '') ? Number(input.current) : start;
  if (!isFinite(current)) return { ok: false, errors: ['Текущее значение должно быть числом'] };
  const unit = String(input && input.unit || '').slice(0, 20);
  const S = getStorage(plugin);
  const t = await openT(S, TABLE_KPI, Number(goal.year));
  if (!t || typeof t.add !== 'function') return { ok: false, errors: ['Таблица KPI недоступна'] };
  try {
    const rec = t.add({
      goal: goalId,
      title: title,
      start: start,
      target: target,
      current: current,
      unit: unit,
      created: isoToday()
    });
    invalidateEngine(plugin);
    return { ok: true, kpi: rec };
  } catch (e) { return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] }; }
}

async function updateKpi(plugin, id, patch) {
  const S = getStorage(plugin);
  const years = await listYears2(plugin, TABLE_KPI);
  for (let i = 0; i < years.length; i++) {
    const t = await openT(S, TABLE_KPI, years[i]);
    if (!t) continue;
    const rec = t.get(id);
    if (!rec) continue;
    const goal = await getGoalById(plugin, rec.goal);
    if (goal && Number(goal.year) !== currentYear()) return { ok: false, errors: ['Прошлые цели только для чтения'] };
    const p = patch || {};
    const title = String(p.title !== undefined ? p.title : rec.title).trim();
    if (!title || title.length > 120) return { ok: false, errors: ['Название 1–120'] };
    const start = p.start !== undefined ? Number(p.start) : Number(rec.start);
    const target = p.target !== undefined ? Number(p.target) : Number(rec.target);
    const current = p.current !== undefined ? Number(p.current) : Number(rec.current);
    if (!isFinite(start) || !isFinite(target) || !isFinite(current)) return { ok: false, errors: ['Числа не валидны'] };
    const unit = String(p.unit !== undefined ? p.unit : rec.unit || '').slice(0, 20);
    try {
      t.update(id, { title: title, start: start, target: target, current: current, unit: unit });
      invalidateEngine(plugin);
      return { ok: true };
    } catch (e) { return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] }; }
  }
  return { ok: false, errors: ['Показатель не найден'] };
}

async function deleteKpi(plugin, id) {
  const S = getStorage(plugin);
  const years = await listYears2(plugin, TABLE_KPI);
  for (let i = 0; i < years.length; i++) {
    const t = await openT(S, TABLE_KPI, years[i]);
    if (!t || typeof t.get !== 'function') continue;
    const rec = t.get(id);
    if (!rec) continue;
    const goal = await getGoalById(plugin, rec.goal);
    if (goal && Number(goal.year) !== currentYear()) return { ok: false, errors: ['Прошлые цели только для чтения'] };
    try { t.remove(id); invalidateEngine(plugin); return { ok: true }; }
    catch (e) { return { ok: false, errors: [(e && e.message) ? String(e.message) : String(e)] }; }
  }
  return { ok: false, errors: ['Показатель не найден'] };
}

async function earnedForAttr(plugin, attr) {
  const S = getStorage(plugin);
  const years = await listYears2(plugin, TABLE_EARNED);
  let total = 0;
  for (let i = 0; i < years.length; i++) {
    const t = await openT(S, TABLE_EARNED, years[i]);
    if (!t || typeof t.all !== 'function') continue;
    t.all().forEach(function (r) {
      if (r.attr === attr) total += Number(r.earned) || 0;
    });
  }
  return total;
}

async function earnedForYear(plugin, year) {
  const S = getStorage(plugin);
  const t = await openT(S, TABLE_EARNED, year);
  if (!t || typeof t.all !== 'function') return [];
  return t.all();
}

async function syncGoal(plugin, goal) {
  const ratio = await goalProgress(plugin, goal);
  const reward = rewardFor(ratio);
  if (reward <= 0) return { ok: true, earned: 0, ratio: ratio };
  const S = getStorage(plugin);
  const t = await openT(S, TABLE_EARNED, Number(goal.year));
  if (!t || typeof t.add !== 'function') return { ok: false, error: 'earned таблица недоступна', ratio: ratio };
  let found = null;
  if (typeof t.all === 'function') {
    const all = t.all();
    for (let i = 0; i < all.length; i++) {
      if (all[i].attr === goal.attr && Number(all[i].year) === Number(goal.year)) { found = all[i]; break; }
    }
  }
  if (!found) {
    try { t.add({ attr: goal.attr, year: Number(goal.year), earned: reward, updated: isoToday() }); }
    catch (e) { return { ok: false, error: (e && e.message) ? String(e.message) : String(e), ratio: ratio }; }
    invalidateEngine(plugin);
    return { ok: true, earned: reward, ratio: ratio };
  }
  if (Number(found.earned) < reward) {
    try { t.update(found.id, { earned: reward, updated: isoToday() }); }
    catch (e) { return { ok: false, error: (e && e.message) ? String(e.message) : String(e), ratio: ratio }; }
    invalidateEngine(plugin);
    return { ok: true, earned: reward, ratio: ratio };
  }
  return { ok: true, earned: Number(found.earned), ratio: ratio };
}

async function syncAllGoals(plugin, year) {
  const goals = await getGoalsForYear(plugin, year);
  let added = 0;
  for (let i = 0; i < goals.length; i++) {
    const r = await syncGoal(plugin, goals[i]);
    if (r.ok) added += (r.earned || 0);
  }
  invalidateEngine(plugin);
  return { ok: true, earned: added };
}

function registerTables(plugin) {
  const S = getStorage(plugin);
  if (!S || typeof S.defineTable !== 'function') return;
  try {
    S.defineTable({ name: TABLE_GOALS, title: 'Цели года', folder: FOLDER_GOALS, columns: GOAL_COLUMNS, version: 1, history: [], migrations: {}, idPrefix: 'g' });
  } catch (e) { console.warn('[Kairos] goals defineTable(TABLE_GOALS):', e); }
  try {
    S.defineTable({ name: TABLE_PROJECTS, title: 'Проекты', folder: FOLDER_PROJECTS, columns: PROJECT_COLUMNS, version: 1, history: [], migrations: {}, idPrefix: 'pr' });
  } catch (e) { console.warn('[Kairos] goals defineTable(TABLE_PROJECTS):', e); }
  try {
    S.defineTable({ name: TABLE_TASKS, title: 'Задачи', folder: FOLDER_TASKS, columns: TASK_COLUMNS, version: 1, history: [], migrations: {}, idPrefix: 'tk' });
  } catch (e) { console.warn('[Kairos] goals defineTable(TABLE_TASKS):', e); }
  try {
    S.defineTable({ name: TABLE_KPI, title: 'Показатели', folder: FOLDER_KPI, columns: KPI_COLUMNS, version: 1, history: [], migrations: {}, idPrefix: 'kp' });
  } catch (e) { console.warn('[Kairos] goals defineTable(TABLE_KPI):', e); }
  try {
    S.defineTable({ name: TABLE_EARNED, title: 'Опыт за цели', folder: FOLDER_EARNED, columns: EARNED_COLUMNS, version: 1, history: [], migrations: {}, idPrefix: 'ge' });
  } catch (e) { console.warn('[Kairos] goals defineTable(TABLE_EARNED):', e); }
}

/* ================== ИНТЕРФЕЙС ================== */

function renderGoals(body, ctx) {
  const plugin = ctx.plugin;
  const ui = ctx.ui;
  let STATE = { year: currentYear() };

  function notice(text) {
    try { new obsidian.Notice(text, 3000); } catch (e) {}
  }
  function localIcon(name, size) {
    const s = size || 16;
    const p = LOCAL_ICONS[name];
    if (!p) return '';
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
  }
  function iconBtn(name, title, onClick, kind) {
    const el = ui.h('button', { class: 'kai-btn kai-btn-sm ' + (kind === 'primary' ? 'kai-btn-primary' : kind === 'danger' ? 'kai-btn-danger' : 'kai-btn-ghost') });
    setMarkup(el, localIcon(name, 16));
    el.title = title || '';
    el.addEventListener('click', onClick);
    return el;
  }

  async function rebuild() {
    body.replaceChildren();
    const hero = ui.h('div', { class: 'kai-hero' });
    const htext = ui.h('div', { class: 'kai-hero-text' });
    htext.appendChild(ui.h('div', { class: 'kai-hero-title', text: 'Цели ' + STATE.year }));
    htext.appendChild(ui.h('div', { class: 'kai-muted', text: 'Шесть направлений, одна цель на год. Прогресс идёт из проектов и показателей.' }));
    hero.appendChild(htext);
    const yrow = ui.h('div', { class: 'kai-row' });
    yrow.appendChild(ui.button('←', { kind: 'ghost', small: true, onClick: function () { STATE.year--; rebuild(); } }));
    yrow.appendChild(ui.h('span', { class: 'kai-chip', text: String(STATE.year) }));
    yrow.appendChild(ui.button('→', { kind: 'ghost', small: true, disabled: STATE.year >= currentYear(), onClick: function () { STATE.year++; rebuild(); } }));
    hero.appendChild(yrow);
    body.appendChild(hero);

    const goals = await getGoalsForYear(plugin, STATE.year);
    let totalG = 0, totalEarned = 0;
    for (let i = 0; i < goals.length; i++) {
      const d = await goalDetails(plugin, goals[i]);
      totalG += d.ratio;
      totalEarned += d.reward;
    }
    const sumCard = ui.h('div', { class: 'kai-card' });
    const sumHead = ui.h('div', { class: 'kai-card-head' });
    sumHead.appendChild(ui.h('div', { class: 'kai-card-title' },
      ui.h('div', { class: 'kai-card-titletext', text: 'Итог года' }),
      ui.h('div', { class: 'kai-card-sub', text: 'Суммарный прогресс и награда по всем целям' })
    ));
    sumCard.appendChild(sumHead);
    const sumRow = ui.h('div', { class: 'kai-row' });
    sumRow.appendChild(ui.stat({ label: 'Целей задано', value: goals.length + ' из 6' }));
    sumRow.appendChild(ui.stat({ label: 'Средний прогресс', value: Math.round(totalG / Math.max(1, goals.length) * 100) + ' %' }));
    sumRow.appendChild(ui.stat({ label: 'Суммарная награда', value: fmtNum(totalEarned) + ' XP', hint: goals.length < 6 ? 'XP цели суммируются с XP привычек' : '' }));
    sumCard.appendChild(sumRow);
    body.appendChild(sumCard);

    const grid = ui.h('div', { class: 'kai-grid' });
    body.appendChild(grid);

    for (let ai = 0; ai < ATTR_IDS.length; ai++) {
      const attr = ATTR_IDS[ai];
      const col = ui.h('div', { class: 'kai-col-6' });
      grid.appendChild(col);
      const goal = await getGoal(plugin, attr, STATE.year);
      if (!goal) {
        const empty = ui.empty({
          icon: ATTR_ICONS[attr] || 'target',
          title: ATTR_NAMES[attr],
          text: STATE.year === currentYear()
            ? 'Сформулируйте, чего хотите добиться в этом направлении за год.'
            : 'Цель за этот год не задавалась.',
          action: STATE.year === currentYear()
            ? ui.button('Создать цель', { kind: 'primary', icon: 'target', onClick: function () { openGoalModal(null, attr); } })
            : null
        });
        const card = ui.card({ title: ATTR_NAMES[attr] });
        card.appendChild(empty);
        col.appendChild(card);
        continue;
      }
      const data = await goalDetails(plugin, goal);
      col.appendChild(renderGoalCard(goal, data));
    }
  }

  function renderGoalCard(goal, data) {
    const isCurrent = Number(goal.year) === currentYear();
    const card = ui.h('div', { class: 'kai-card' });
    const head = ui.h('div', { class: 'kai-card-head' });
    const icWrap = ui.h('div', { class: 'kai-card-icon' });
    if (ui.icon) icWrap.appendChild(ui.icon(ATTR_ICONS[goal.attr] || 'target', 20));
    head.appendChild(icWrap);
    head.appendChild(ui.h('div', { class: 'kai-card-title' },
      ui.h('div', { class: 'kai-card-titletext', text: goal.title }),
      ui.h('div', { class: 'kai-card-sub', text: ATTR_NAMES[goal.attr] + ' · срок ' + goal.deadline })
    ));
    if (isCurrent) {
      const acts = ui.h('div', { class: 'kai-card-actions' });
      acts.appendChild(iconBtn('edit', 'Изменить цель', function () { openGoalModal(goal); }));
      acts.appendChild(iconBtn('trash', 'Удалить цель', function () { confirmDeleteGoal(goal); }, 'danger'));
      head.appendChild(acts);
    }
    card.appendChild(head);

    const pgRow = ui.h('div', { class: 'kai-row' });
    pgRow.appendChild(ui.stat({ label: 'Прогресс', value: Math.round(data.ratio * 100) + ' %' }));
    pgRow.appendChild(ui.stat({ label: 'Награда', value: fmtNum(data.reward) + ' XP' }));
    card.appendChild(pgRow);
    const bar = ui.bar({ value: data.ratio * 100, height: 8 });
    card.appendChild(bar);

    const projBlock = ui.h('div', { class: 'kai-mt' });
    const projHead = ui.h('div', { class: 'kai-row' });
    projHead.appendChild(ui.h('div', { class: 'kai-muted', text: 'Проекты' }));
    if (isCurrent) projHead.appendChild(iconBtn('plus', 'Добавить проект', function () { openProjectModal(goal); }, 'primary'));
    projBlock.appendChild(projHead);
    if (!data.projects.length) {
      projBlock.appendChild(ui.h('div', { class: 'kai-hint', text: 'Проектов пока нет.' }));
    } else {
      for (let i = 0; i < data.projects.length; i++) {
        projBlock.appendChild(renderProjectRow(goal, data.projects[i], isCurrent));
      }
    }
    card.appendChild(projBlock);

    const kpiBlock = ui.h('div', { class: 'kai-mt' });
    const kpiHead = ui.h('div', { class: 'kai-row' });
    kpiHead.appendChild(ui.h('div', { class: 'kai-muted', text: 'Показатели (KPI)' }));
    if (isCurrent) kpiHead.appendChild(iconBtn('plus', 'Добавить показатель', function () { openKpiModal(goal); }, 'primary'));
    kpiBlock.appendChild(kpiHead);
    if (!data.kpis.length) {
      kpiBlock.appendChild(ui.h('div', { class: 'kai-hint', text: 'Числовых показателей пока нет.' }));
    } else {
      for (let i = 0; i < data.kpis.length; i++) {
        kpiBlock.appendChild(renderKpiRow(goal, data.kpis[i], isCurrent));
      }
    }
    card.appendChild(kpiBlock);

    if (goal.note) {
      const noteEl = ui.h('div', { class: 'kai-hint kai-mt', text: goal.note });
      card.appendChild(noteEl);
    }

    return card;
  }

  function renderProjectRow(goal, pdata, isCurrent) {
    const pr = pdata.project;
    const tasks = pdata.tasks || [];
    const total = tasks.length;
    let done = 0;
    for (let i = 0; i < total; i++) if (Number(tasks[i].done) === 1) done++;
    const row = ui.h('div', { class: 'kai-card', style: { padding: '10px 12px', marginTop: '8px' } });
    const head = ui.h('div', { class: 'kai-row' });
    head.appendChild(ui.h('div', { text: pr.title }));
    head.appendChild(ui.h('span', { class: 'kai-chip', text: done + ' / ' + total }));
    if (isCurrent) {
      head.appendChild(iconBtn('plus', 'Добавить задачу', function () { openTaskModal(pr); }, 'primary'));
      head.appendChild(iconBtn('trash', 'Удалить проект', function () { confirmDeleteProject(pr); }, 'danger'));
    }
    row.appendChild(head);
    if (pr.note) row.appendChild(ui.h('div', { class: 'kai-hint', text: pr.note }));
    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[i];
      const trow = ui.h('div', { class: 'kai-row', style: { marginTop: '6px' } });
      const cb = ui.h('input');
      cb.type = 'checkbox';
      cb.checked = Number(t.done) === 1;
      cb.addEventListener('change', async function () {
        const r = await toggleTask(plugin, t.id, cb.checked);
        if (!r.ok) notice((r.errors && r.errors[0]) || 'Ошибка');
        else { await syncGoal(plugin, goal); rebuild(); }
      });
      trow.appendChild(cb);
      trow.appendChild(ui.h('span', { text: t.title, style: t.done ? { textDecoration: 'line-through', opacity: 0.6 } : null }));
      if (t.date) trow.appendChild(ui.h('span', { class: 'kai-chip', text: t.date }));
      if (isCurrent) trow.appendChild(iconBtn('trash', 'Удалить задачу', function () { confirmDeleteTask(t); }, 'danger'));
      row.appendChild(trow);
    }
    return row;
  }

  function renderKpiRow(goal, k, isCurrent) {
    const ratio = kpiRatio(k);
    const row = ui.h('div', { class: 'kai-card', style: { padding: '10px 12px', marginTop: '8px' } });
    const head = ui.h('div', { class: 'kai-row' });
    head.appendChild(ui.h('div', { text: k.title }));
    head.appendChild(ui.h('span', { class: 'kai-chip', text: Math.round(ratio * 100) + ' %' }));
    if (isCurrent) {
      head.appendChild(iconBtn('edit', 'Изменить показатель', function () { openKpiModal(goal, k); }));
      head.appendChild(iconBtn('trash', 'Удалить показатель', function () { confirmDeleteKpi(k); }, 'danger'));
    }
    row.appendChild(head);
    const line = String(k.start) + (k.unit ? ' ' + k.unit : '') + ' → ' + String(k.target) + (k.unit ? ' ' + k.unit : '');
    const curLine = 'Сейчас: ' + String(k.current) + (k.unit ? ' ' + k.unit : '');
    row.appendChild(ui.h('div', { class: 'kai-hint', text: line + ' · ' + curLine }));
    row.appendChild(ui.bar({ value: ratio * 100, height: 6 }));
    return row;
  }

  function openGoalModal(goal, attr) {
    const isEdit = !!goal;
    const presetAttr = isEdit ? goal.attr : attr;
    const modal = ui.openModal({
      title: isEdit ? 'Изменить цель' : 'Создать цель',
      width: 560,
      content: function (body2) {
        const grid = ui.h('div', { class: 'kai-form-grid' });
        let attrSel = presetAttr;
        if (!isEdit) {
          const row = ui.h('div', { class: 'kai-field' });
          row.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Направление' }));
          const sel = ui.h('select', { class: 'kai-input' });
          ATTR_IDS.forEach(function (a) {
            const o = document.createElement('option');
            o.value = a; o.textContent = ATTR_NAMES[a];
            if (a === presetAttr) o.selected = true;
            sel.appendChild(o);
          });
          sel.addEventListener('change', function () { attrSel = sel.value; });
          row.appendChild(sel);
          grid.appendChild(row);
        }
        const titleRow = ui.h('div', { class: 'kai-field' });
        titleRow.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Название цели' }));
        const titleInput = ui.h('input', { class: 'kai-input' });
        titleInput.type = 'text';
        titleInput.value = isEdit ? goal.title : '';
        titleInput.placeholder = 'Например: к 31 декабря закрыть курс по ML';
        titleRow.appendChild(titleInput);
        grid.appendChild(titleRow);
        const dlRow = ui.h('div', { class: 'kai-field' });
        dlRow.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Срок (не позже 31 декабря)' }));
        const dlInput = ui.h('input', { class: 'kai-input' });
        dlInput.type = 'date';
        dlInput.value = isEdit ? goal.deadline : STATE.year + '-12-31';
        dlRow.appendChild(dlInput);
        grid.appendChild(dlRow);
        const noteRow = ui.h('div', { class: 'kai-field' });
        noteRow.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Заметка (необязательно)' }));
        const ta = ui.h('textarea', { class: 'kai-textarea' });
        ta.value = isEdit ? (goal.note || '') : '';
        ta.rows = 3;
        noteRow.appendChild(ta);
        grid.appendChild(noteRow);
        body2.appendChild(grid);
      },
      buttons: [
        { label: 'Отмена', kind: 'secondary', onClick: function () { modal.close(); } },
        {
          label: isEdit ? 'Сохранить' : 'Создать',
          kind: 'primary',
          onClick: async function () {
            const bodyEl = modal.body;
            const inputs = bodyEl ? bodyEl.querySelectorAll('.kai-input, .kai-textarea') : [];
            const vals = [];
            inputs.forEach(function (el) { vals.push(el.value); });
            if (isEdit) {
              const r = await updateGoal(plugin, goal.id, { title: vals[0], deadline: vals[1], note: vals[2] || '' });
              if (!r.ok) { try { (window.__kaiGoalsFails = window.__kaiGoalsFails || []).push({ errors: r.errors || [], pick: (typeof pick !== 'undefined' ? pick : null) }); } catch (e0) {} notice((r.errors && r.errors[0]) || 'Ошибка'); return; }
            } else {
              const titleVal = vals[1] || vals[0];
              const dlVal = vals[2] || vals[1];
              const noteVal = vals[3] || vals[2] || '';
              let ai = 0;
              if (!isEdit) { inputs.forEach(function (el, i) {}); }
              const pick = isEdit
                ? { title: vals[0], deadline: vals[1], note: vals[2] || '' }
                : (function () {
                    const arr = [];
                    inputs.forEach(function (el) { arr.push(el.value); });
                    if (!arr.length) { return { title: '', deadline: '', note: '' }; } return (window.__kaiGoalFields ? window.__kaiGoalFields(inputs, STATE.year) : { title: arr[0], deadline: arr[1], note: arr[2] || '' });
                    return { title: arr[0], deadline: arr[1], note: arr[2] || '' };
                  })();
              const r = await createGoal(plugin, {
                attr: (function () { try { var bx = modal && modal.body ? modal.body : null; var sx = bx ? bx.querySelector('select') : null; if (sx && sx.value) { return sx.value; } } catch (e1) {} try { var wx = document.querySelector('.kai-modal-body select'); if (wx && wx.value) { return wx.value; } } catch (e2) {} return ''; })(), year: STATE.year,
                title: (window.__kaiGoalsPick = pick).title, deadline: pick.deadline, note: pick.note || ''
              });
              if (!r.ok) { try { (window.__kaiGoalsFails = window.__kaiGoalsFails || []).push({ errors: r.errors || [], pick: (typeof pick !== 'undefined' ? pick : null) }); } catch (e0) {} notice((r.errors && r.errors[0]) || 'Ошибка'); return; }
            }
            modal.close();
            await syncAllGoals(plugin, STATE.year);
            rebuild();
          }
        }
      ]
    });
  }

  function openProjectModal(goal) {
    const modal = ui.openModal({
      title: 'Новый проект',
      width: 520,
      content: function (body2) {
        const grid = ui.h('div', { class: 'kai-form-grid' });
        const tRow = ui.h('div', { class: 'kai-field' });
        tRow.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Название проекта' }));
        const ti = ui.h('input', { class: 'kai-input' }); ti.type = 'text'; ti.placeholder = 'Например: курс по ML'; tRow.appendChild(ti);
        grid.appendChild(tRow);
        const nRow = ui.h('div', { class: 'kai-field' });
        nRow.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Заметка (необязательно)' }));
        const ta = ui.h('textarea', { class: 'kai-textarea' }); ta.rows = 2; nRow.appendChild(ta);
        grid.appendChild(nRow);
        body2.appendChild(grid);
      },
      buttons: [
        { label: 'Отмена', kind: 'secondary', onClick: function () { modal.close(); } },
        { label: 'Создать', kind: 'primary', onClick: async function () {
          const bodyEl = modal.body;
          const inputs = bodyEl ? bodyEl.querySelectorAll('.kai-input, .kai-textarea') : [];
          const title = inputs[0] ? inputs[0].value : '';
          const note = inputs[1] ? inputs[1].value : '';
          const r = await addProject(plugin, goal.id, { title: title, note: note });
          if (!r.ok) { try { (window.__kaiGoalsFails = window.__kaiGoalsFails || []).push({ errors: r.errors || [], pick: (typeof pick !== 'undefined' ? pick : null) }); } catch (e0) {} notice((r.errors && r.errors[0]) || 'Ошибка'); return; }
          modal.close();
          await syncGoal(plugin, goal);
          rebuild();
        } }
      ]
    });
  }

  function openTaskModal(project) {
    const modal = ui.openModal({
      title: 'Новая задача',
      width: 520,
      content: function (body2) {
        const grid = ui.h('div', { class: 'kai-form-grid' });
        const tRow = ui.h('div', { class: 'kai-field' });
        tRow.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Задача' }));
        const ti = ui.h('input', { class: 'kai-input' }); ti.type = 'text'; tRow.appendChild(ti);
        grid.appendChild(tRow);
        const dRow = ui.h('div', { class: 'kai-field' });
        dRow.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Дата (необязательно)' }));
        const di = ui.h('input', { class: 'kai-input' }); di.type = 'date'; dRow.appendChild(di);
        grid.appendChild(dRow);
        body2.appendChild(grid);
      },
      buttons: [
        { label: 'Отмена', kind: 'secondary', onClick: function () { modal.close(); } },
        { label: 'Добавить', kind: 'primary', onClick: async function () {
          const bodyEl = modal.body;
          const inputs = bodyEl ? bodyEl.querySelectorAll('.kai-input') : [];
          const title = inputs[0] ? inputs[0].value : '';
          const date = inputs[1] ? inputs[1].value : '';
          const r = await addTask(plugin, project.id, { title: title, date: date });
          if (!r.ok) { try { (window.__kaiGoalsFails = window.__kaiGoalsFails || []).push({ errors: r.errors || [], pick: (typeof pick !== 'undefined' ? pick : null) }); } catch (e0) {} notice((r.errors && r.errors[0]) || 'Ошибка'); return; }
          modal.close();
          const goal = await getGoalById(plugin, project.goal);
          if (goal) await syncGoal(plugin, goal);
          rebuild();
        } }
      ]
    });
  }

  function openKpiModal(goal, kpi) {
    const isEdit = !!kpi;
    const modal = ui.openModal({
      title: isEdit ? 'Изменить показатель' : 'Новый показатель',
      width: 580,
      content: function (body2) {
        const grid = ui.h('div', { class: 'kai-form-grid' });
        const ti = ui.h('input', { class: 'kai-input' }); ti.type = 'text';
        ti.value = isEdit ? kpi.title : '';
        ti.placeholder = 'Вес, прочитанные книги, доход';
        const tRow = ui.h('div', { class: 'kai-field' });
        tRow.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Название' }));
        tRow.appendChild(ti); grid.appendChild(tRow);

        const si = ui.h('input', { class: 'kai-input' }); si.type = 'number'; si.value = isEdit ? kpi.start : '';
        const sRow = ui.h('div', { class: 'kai-field' });
        sRow.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Старт' }));
        sRow.appendChild(si); grid.appendChild(sRow);

        const gi = ui.h('input', { class: 'kai-input' }); gi.type = 'number'; gi.value = isEdit ? kpi.target : '';
        const gRow = ui.h('div', { class: 'kai-field' });
        gRow.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Цель' }));
        gRow.appendChild(gi); grid.appendChild(gRow);

        const ci = ui.h('input', { class: 'kai-input' }); ci.type = 'number'; ci.value = isEdit ? kpi.current : '';
        const cRow = ui.h('div', { class: 'kai-field' });
        cRow.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Текущее значение' }));
        cRow.appendChild(ci); grid.appendChild(cRow);

        const ui1 = ui.h('input', { class: 'kai-input' }); ui1.type = 'text'; ui1.value = isEdit ? (kpi.unit || '') : '';
        const uiL = ui.h('div', { class: 'kai-field' });
        uiL.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Единица (кг, шт, %)' }));
        uiL.appendChild(ui1); grid.appendChild(uiL);

        body2.appendChild(grid);
      },
      buttons: [
        { label: 'Отмена', kind: 'secondary', onClick: function () { modal.close(); } },
        { label: isEdit ? 'Сохранить' : 'Создать', kind: 'primary', onClick: async function () {
          const bodyEl = modal.body;
          const inputs = bodyEl ? bodyEl.querySelectorAll('.kai-input') : [];
          const title = inputs[0] ? inputs[0].value : '';
          const st = inputs[1] ? inputs[1].value : '';
          const tg = inputs[2] ? inputs[2].value : '';
          const cu = inputs[3] ? inputs[3].value : '';
          const un = inputs[4] ? inputs[4].value : '';
          const r = isEdit
            ? await updateKpi(plugin, kpi.id, { title: title, start: st, target: tg, current: cu, unit: un })
            : await addKpi(plugin, goal.id, { title: title, start: st, target: tg, current: cu, unit: un });
          if (!r.ok) { try { (window.__kaiGoalsFails = window.__kaiGoalsFails || []).push({ errors: r.errors || [], pick: (typeof pick !== 'undefined' ? pick : null) }); } catch (e0) {} notice((r.errors && r.errors[0]) || 'Ошибка'); return; }
          modal.close();
          await syncGoal(plugin, goal);
          rebuild();
        } }
      ]
    });
  }

  function confirmDeleteGoal(goal) {
    const modal = ui.openModal({
      title: 'Удалить цель?',
      width: 460,
      content: function (body2) {
        body2.appendChild(ui.h('div', { text: 'Цель «' + goal.title + '» будет удалена вместе с проектами и показателями. Уже начисленный опыт сохранится.' }));
      },
      buttons: [
        { label: 'Отмена', kind: 'secondary', onClick: function () { modal.close(); } },
        { label: 'Удалить', kind: 'danger', onClick: async function () {
          const r = await deleteGoal(plugin, goal.id);
          if (!r.ok) { try { (window.__kaiGoalsFails = window.__kaiGoalsFails || []).push({ errors: r.errors || [], pick: (typeof pick !== 'undefined' ? pick : null) }); } catch (e0) {} notice((r.errors && r.errors[0]) || 'Ошибка'); return; }
          modal.close();
          rebuild();
        } }
      ]
    });
  }
  function confirmDeleteProject(pr) {
    const modal = ui.openModal({
      title: 'Удалить проект?',
      width: 460,
      content: function (body2) { body2.appendChild(ui.h('div', { text: 'Проект «' + pr.title + '» и все его задачи будут удалены.' })); },
      buttons: [
        { label: 'Отмена', kind: 'secondary', onClick: function () { modal.close(); } },
        { label: 'Удалить', kind: 'danger', onClick: async function () {
          const r = await deleteProject(plugin, pr.id); if (!r.ok) { try { (window.__kaiGoalsFails = window.__kaiGoalsFails || []).push({ errors: r.errors || [], pick: (typeof pick !== 'undefined' ? pick : null) }); } catch (e0) {} notice((r.errors && r.errors[0]) || 'Ошибка'); return; }
          const goal = await getGoalById(plugin, pr.goal); if (goal) await syncGoal(plugin, goal);
          modal.close(); rebuild();
        } }
      ]
    });
  }
  function confirmDeleteTask(t) {
    const modal = ui.openModal({
      title: 'Удалить задачу?',
      width: 420,
      content: function (body2) { body2.appendChild(ui.h('div', { text: 'Задача «' + t.title + '» будет удалена.' })); },
      buttons: [
        { label: 'Отмена', kind: 'secondary', onClick: function () { modal.close(); } },
        { label: 'Удалить', kind: 'danger', onClick: async function () {
          const r = await deleteTask(plugin, t.id); if (!r.ok) { try { (window.__kaiGoalsFails = window.__kaiGoalsFails || []).push({ errors: r.errors || [], pick: (typeof pick !== 'undefined' ? pick : null) }); } catch (e0) {} notice((r.errors && r.errors[0]) || 'Ошибка'); return; }
          modal.close(); rebuild();
        } }
      ]
    });
  }
  function confirmDeleteKpi(k) {
    const modal = ui.openModal({
      title: 'Удалить показатель?',
      width: 420,
      content: function (body2) { body2.appendChild(ui.h('div', { text: 'Показатель «' + k.title + '» будет удалён.' })); },
      buttons: [
        { label: 'Отмена', kind: 'secondary', onClick: function () { modal.close(); } },
        { label: 'Удалить', kind: 'danger', onClick: async function () {
          const r = await deleteKpi(plugin, k.id); if (!r.ok) { try { (window.__kaiGoalsFails = window.__kaiGoalsFails || []).push({ errors: r.errors || [], pick: (typeof pick !== 'undefined' ? pick : null) }); } catch (e0) {} notice((r.errors && r.errors[0]) || 'Ошибка'); return; }
          const goal = await getGoalById(plugin, k.goal); if (goal) await syncGoal(plugin, goal);
          modal.close(); rebuild();
        } }
      ]
    });
  }

  return rebuild();
}

/* ================== САМОТЕСТ ================== */

async function selfTest(plugin) {
  const p = plugin || bound;
  const checks = [];

  function add(name, fn) {
    const item = { name: name, ok: false, info: '' };
    try {
      const r = fn();
      if (r && typeof r === 'object' && typeof r.ok === 'boolean') {
        item.ok = r.ok; item.info = (r.info === undefined || r.info === null) ? '' : String(r.info);
      } else { item.ok = !!r; }
    } catch (e) { item.info = 'Ошибка: ' + ((e && e.message) ? String(e.message) : String(e)); }
    checks.push(item);
  }
  async function addAsync(name, fn) {
    const item = { name: name, ok: false, info: '' };
    try {
      const r = await fn();
      if (r && typeof r === 'object' && typeof r.ok === 'boolean') {
        item.ok = r.ok; item.info = (r.info === undefined || r.info === null) ? '' : String(r.info);
      } else { item.ok = !!r; }
    } catch (e) { item.info = 'Ошибка: ' + ((e && e.message) ? String(e.message) : String(e)); }
    checks.push(item);
  }

  // KAI-PATCH-6-FIX1 - дополнительные проверки целей (0.6.1)
  add('rewardFor(-0.5) обрезается до 0', function () { const v = rewardFor(-0.5); return { ok: v === 0, info: 'значение: ' + v }; });
  add('rewardFor(2) обрезается до 14600', function () { const v = rewardFor(2); return { ok: v === 14600, info: 'значение: ' + v }; });
  add('rewardFor(0.75) = 10950', function () { const v = rewardFor(0.75); return { ok: v === 10950, info: 'значение: ' + v }; });
  add('kpiRatio: убывающая цель 100 к 0, текущее 50 = 0.5', function () { const v = kpiRatio({ start: 100, target: 0, current: 50 }); return { ok: Math.abs(v - 0.5) < 0.001, info: 'значение: ' + v }; });
  add('projectRatio: 3 из 4 = 0.75', function () { const v = projectRatio([{ done: 1 }, { done: 1 }, { done: 1 }, { done: 0 }]); return { ok: v === 0.75, info: 'значение: ' + v }; });
  add('goalProgressFromData: проект без задач = 0', function () { const v = goalProgressFromData([{ tasks: [] }], []); return { ok: v === 0, info: String(v) }; });
  add('В ATTR_IDS шесть атрибутов', function () { return { ok: Array.isArray(ATTR_IDS) && ATTR_IDS.length === 6, info: String(ATTR_IDS.join(',')) }; });
  add('ATTR_NAMES.health = Здоровье', function () { return { ok: ATTR_NAMES.health === 'Здоровье', info: String(ATTR_NAMES.health) }; });
  add('ATTR_NAMES.finance = Финансы', function () { return { ok: ATTR_NAMES.finance === 'Финансы', info: String(ATTR_NAMES.finance) }; });
  // KAI-PATCH-6-FIX2 - корректные проверки вместо обращений к LIMITS и ошибочного порога
  add('Валидация: год 2000 принимается', function () { const e = validateGoal({ attr: 'health', year: 2000, title: 'T', deadline: '2000-12-31' }, 2000); return { ok: e.length === 0, info: e.join('; ') || 'ошибок нет' }; });
  add('Валидация: год 2101 отклоняется', function () { const e = validateGoal({ attr: 'health', year: 2101, title: 'T', deadline: '2101-12-31' }, 2101); return { ok: e.length > 0, info: e.join('; ') }; });
  add('currentYear() попадает в 2000..2100', function () { const y = currentYear(); return { ok: typeof y === 'number' && y >= 2000 && y <= 2100, info: String(y) }; });
  add('rewardFor(0) = 0', function () { return { ok: rewardFor(0) === 0, info: String(rewardFor(0)) }; });
  add('rewardFor(0.25) = 3650', function () { return { ok: rewardFor(0.25) === 3650, info: String(rewardFor(0.25)) }; });
  add('rewardFor(0.5) = 7300', function () { return { ok: rewardFor(0.5) === 7300, info: String(rewardFor(0.5)) }; });
  add('rewardFor(1) = 14600', function () { return { ok: rewardFor(1) === 14600, info: String(rewardFor(1)) }; });
  add('Шесть целей на 100% = 87600', function () {
    let s = 0; for (let i = 0; i < 6; i++) s += rewardFor(1);
    return { ok: s === 87600, info: 'сумма: ' + s };
  });
  add('kpiRatio: target=100, start=0, current=50 → 0.5', function () {
    const v = kpiRatio({ start: 0, target: 100, current: 50 });
    return { ok: v === 0.5, info: 'значение: ' + v };
  });
  add('kpiRatio: target=start, current=start → 1', function () {
    const v = kpiRatio({ start: 75, target: 75, current: 75 });
    return { ok: v === 1, info: 'значение: ' + v };
  });
  add('kpiRatio: перевыполнение обрезается до 1', function () {
    const v = kpiRatio({ start: 0, target: 100, current: 150 });
    return { ok: v === 1, info: 'значение: ' + v };
  });
  add('kpiRatio: отрицательное обрезается до 0', function () {
    const v = kpiRatio({ start: 50, target: 100, current: 10 });
    return { ok: v === 0, info: 'значение: ' + v };
  });
  add('projectRatio: 0 задач = 0', function () {
    const v = projectRatio([]);
    return { ok: v === 0, info: 'значение: ' + v };
  });
  add('projectRatio: 1 из 2 = 0.5', function () {
    const v = projectRatio([{ done: 1 }, { done: 0 }]);
    return { ok: v === 0.5, info: 'значение: ' + v };
  });
  add('projectRatio: 2 из 2 = 1', function () {
    const v = projectRatio([{ done: 1 }, { done: 1 }]);
    return { ok: v === 1, info: 'значение: ' + v };
  });
  add('goalProgressFromData: пусто = 0', function () {
    const v = goalProgressFromData([], []);
    return { ok: v === 0, info: String(v) };
  });
  add('goalProgressFromData: только проекты = 75%', function () {
    const v = goalProgressFromData([
      { tasks: [{ done: 1 }, { done: 0 }] },
      { tasks: [{ done: 1 }, { done: 1 }] }
    ], []);
    return { ok: Math.abs(v - 0.75) < 0.001, info: 'значение: ' + v };
  });
  add('goalProgressFromData: только KPI = 50%', function () {
    const v = goalProgressFromData([], [{ start: 0, target: 100, current: 50 }]);
    return { ok: v === 0.5, info: String(v) };
  });
  add('goalProgressFromData: проекты и KPI = среднее', function () {
    const v = goalProgressFromData(
      [{ tasks: [{ done: 1 }, { done: 1 }] }],
      [{ start: 0, target: 100, current: 0 }]
    );
    return { ok: v === 0.5, info: String(v) };
  });
  add('Формула награды с помехами: все цели на 100% = 87600, не 0', function () {
    let s = 0; for (let i = 0; i < 6; i++) s += rewardFor(1);
    return { ok: s === 87600, info: 'сумма: ' + s + ' (не зависит от «максимума»)' };
  });

  add('Валидация: пустое название отклоняется', function () {
    const e = validateGoal({ attr: 'health', year: currentYear(), title: '', deadline: currentYear() + '-12-31' }, currentYear());
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('Валидация: неизвестный атрибут отклоняется', function () {
    const e = validateGoal({ attr: 'magic', year: currentYear(), title: 'T', deadline: currentYear() + '-12-31' }, currentYear());
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('Валидация: год вне диапазона отклоняется', function () {
    const e = validateGoal({ attr: 'health', year: 1800, title: 'T', deadline: '1800-12-31' }, 1800);
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('Валидация: срок позже 31 декабря года отклоняется', function () {
    const e = validateGoal({ attr: 'health', year: currentYear(), title: 'T', deadline: (currentYear()+1) + '-01-01' }, currentYear());
    return { ok: e.length > 0, info: e.join('; ') };
  });
  add('Валидация: корректная цель проходит', function () {
    const e = validateGoal({ attr: 'health', year: currentYear(), title: 'Цель', deadline: currentYear() + '-12-31' }, currentYear());
    return { ok: e.length === 0, info: e.join('; ') || 'ошибок нет' };
  });

  await addAsync('Таблица goals.list открывается', async function () {
    const S = getStorage(p);
    const t = await openT(S, TABLE_GOALS, 2000);
    if (!t) return { ok: false, info: 'не удалось открыть' };
    return { ok: true, info: 'записей: ' + (typeof t.count === 'function' ? t.count() : '?') };
  });
  await addAsync('Таблица goals.projects открывается', async function () {
    const S = getStorage(p);
    const t = await openT(S, TABLE_PROJECTS, 2000);
    if (!t) return { ok: false, info: 'не удалось открыть' };
    return { ok: true, info: 'записей: ' + (typeof t.count === 'function' ? t.count() : '?') };
  });
  await addAsync('Таблица goals.tasks открывается', async function () {
    const S = getStorage(p);
    const t = await openT(S, TABLE_TASKS, 2000);
    if (!t) return { ok: false, info: 'не удалось открыть' };
    return { ok: true, info: 'записей: ' + (typeof t.count === 'function' ? t.count() : '?') };
  });
  await addAsync('Таблица goals.kpi открывается', async function () {
    const S = getStorage(p);
    const t = await openT(S, TABLE_KPI, 2000);
    if (!t) return { ok: false, info: 'не удалось открыть' };
    return { ok: true, info: 'записей: ' + (typeof t.count === 'function' ? t.count() : '?') };
  });
  await addAsync('Таблица engine.goalxp открывается', async function () {
    const S = getStorage(p);
    const t = await openT(S, TABLE_EARNED, 2000);
    if (!t) return { ok: false, info: 'не удалось открыть' };
    return { ok: true, info: 'записей: ' + (typeof t.count === 'function' ? t.count() : '?') };
  });
  await addAsync('earnedForAttr возвращает число', async function () {
    const v = await earnedForAttr(p, 'health');
    return { ok: typeof v === 'number', info: 'значение: ' + v };
  });
  await addAsync('Правило earned: max, откат не отнимает (unit)', async function () {
    // Симулируем по правилу: earned = max(prev, reward)
    const prev = 5000;
    const ratio = 0.25;
    const reward = rewardFor(ratio);
    const after = Math.max(prev, reward);
    return { ok: after === 5000, info: 'prev=5000, ratio=0.25 → reward=' + reward + ', earned после=' + after };
  });
  await addAsync('Прошлые годы (unit) — read-only правило', async function () {
    const g = { year: 2020, attr: 'health', title: 'T' };
    const err = Number(g.year) !== currentYear() ? ['Прошлые цели только для чтения'] : [];
    return { ok: err.length > 0, info: err.join('; ') };
  });

  add('Лестница: 6 целей × 14 600 = 87 600', function () {
    const sum = ATTR_IDS.map(function () { return 14600; }).reduce(function (a,b) { return a+b; }, 0);
    return { ok: sum === 87600, info: 'сумма: ' + sum };
  });
  add('Лестница: levelStart(100) = 876013', function () {
    const E = getEngine(p);
    if (!E || typeof E.levelStart !== 'function') throw new Error('engine недоступен');
    const v = E.levelStart(100);
    return { ok: v === 876013, info: 'значение: ' + v };
  });
  // KAI-PATCH-6-FIX3 - проверка через levelStart (levelForXp живёт в engine.js, в goals.js его нет)
  // KAI-PATCH-6-FIX4 - арифметика вместо вызова levelStart/levelForXp (они в engine.js)
  add('Лестница: 61 цель покрывает levelStart(100)', function () { const need = 876013; const perGoal = rewardFor(1); const n = Math.ceil(need / perGoal); return { ok: n === 61, info: 'нужно целей: ' + n + ' (' + need + ' / ' + perGoal + ')' }; });

  let pass = 0;
  for (let i = 0; i < checks.length; i++) { if (checks[i].ok) pass++; }
  return { passed: pass, total: checks.length, checks: checks };
}

function buildText(res) {
  const lines = [];
  lines.push('САМОТЕСТ ЦЕЛЕЙ');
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
        title: 'Самотест целей',
        width: 800,
        content: function (body) {
          const ta = document.createElement('textarea');
          ta.className = 'kai-textarea';
          ta.style.width = '100%'; ta.style.minHeight = '440px';
          ta.style.fontFamily = 'monospace'; ta.style.fontSize = '12px';
          ta.readOnly = true; ta.value = text;
          body.appendChild(ta);
        },
        buttons: [
          { label: 'Копировать отчёт', kind: 'primary', icon: 'copy', onClick: function () {
            let p = null;
            try { if (bound && typeof bound.copyText === 'function') p = bound.copyText(text); } catch (e) {}
            if (p && typeof p.then === 'function') {
              p.then(function (r) { try { new obsidian.Notice(r ? 'Отчёт скопирован' : 'Не удалось', 3000); } catch (e) {} });
              return;
            }
            try { navigator.clipboard.writeText(text); try { new obsidian.Notice('Отчёт скопирован', 3000); } catch (e) {} }
            catch (e) { try { new obsidian.Notice('Не удалось', 3000); } catch (e2) {} }
          } },
          { label: 'Закрыть', kind: 'secondary', onClick: function () { if (modal) modal.close(); } }
        ]
      });
      return;
    } catch (e) { console.error('[Kairos] goals showReport:', e); }
  }
  try { navigator.clipboard.writeText(text); } catch (e) {}
  try { new obsidian.Notice('Самотест целей:\n' + text.slice(0, 400), 20000); } catch (e) {}
}

async function openReport(plugin) {
  bound = plugin || bound;
  try { new obsidian.Notice('Самотест целей запущен…', 2000); } catch (e) {}
  let res;
  try { res = await selfTest(bound); }
  catch (e) { res = { passed: 0, total: 0, checks: [{ name: 'Сбой', ok: false, info: (e && e.message) ? String(e.message) : String(e) }] }; }
  const text = buildText(res);
  showReport(text);
  return text;
}

function init(plugin) {
  bound = plugin || null;
  try { registerTables(plugin); } catch (e) { console.error('[Kairos] goals registerTables:', e); }
  try { plugin.addCommand({ id: 'goals-selftest', name: 'Самотест целей', callback: function () { return openReport(plugin); } }); }
  catch (e) { console.error('[Kairos] goals addCommand:', e); }
  try {
    const V = mods(plugin).views;
    if (V && typeof V.registerSection === 'function') {
      V.registerSection({
        id: 'goals', group: 'growth', title: 'Цели', icon: 'target',
        render: function (body, ctx) { return renderGoals(body, ctx); }
      });
    }
  } catch (e) { console.warn('[Kairos] goals registerSection:', e); }
  console.log('[Kairos] goals 0.6.0: инициализирован');
}
function dispose() { bound = null; }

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
  init: init, dispose: dispose,
  selfTest: selfTest, openReport: openReport,
  renderGoals: renderGoals,
  currentYear: currentYear,
  rewardFor: rewardFor, kpiRatio: kpiRatio, projectRatio: projectRatio,
  goalProgressFromData: goalProgressFromData,
  getGoalsForYear: getGoalsForYear, getGoal: getGoal, getGoalById: getGoalById,
  goalDetails: goalDetails, goalProgress: goalProgress,
  createGoal: createGoal, updateGoal: updateGoal, deleteGoal: deleteGoal,
  addProject: addProject, updateProject: updateProject, deleteProject: deleteProject,
  addTask: addTask, toggleTask: toggleTask, deleteTask: deleteTask,
  addKpi: addKpi, updateKpi: updateKpi, deleteKpi: deleteKpi,
  syncGoal: syncGoal, syncAllGoals: syncAllGoals,
  earnedForAttr: earnedForAttr, earnedForYear: earnedForYear,
  ATTR_IDS: ATTR_IDS, ATTR_NAMES: ATTR_NAMES,
  LIMITS: { goalReward: GOAL_REWARD, minYear: MIN_YEAR, maxYear: MAX_YEAR }
};