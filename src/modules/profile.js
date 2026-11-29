'use strict';
// Kairos OS · profile.js · профиль пользователя, готовность системы, резервные копии.

const PROFILE_PATH = '00 Система/Профиль.md';
const SELF_FOLDER = '00 Система/Кэш/Самотест профиля';
const BACKUP_ROOT_WIN = 'C:\\Kairos OS-копии';
const ROOT_FOLDERS = ['00 Система', '10 Цели', '20 Дни', '30 Журналы', '40 Тело', '50 Тренировки', '55 Питание', '58 Здоровье', '60 Финансы', '70 Знания', '80 Словари', '85 Люди', '90 Архив'];

const SEXES = [
  { id: 'male', name: 'Мужской' },
  { id: 'female', name: 'Женский' }
];

const ACTIVITY = [
  { id: 'sedentary', name: 'Сидячий', factor: 1.2 },
  { id: 'light', name: 'Небольшая', factor: 1.375 },
  { id: 'moderate', name: 'Средняя', factor: 1.55 },
  { id: 'active', name: 'Высокая', factor: 1.725 },
  { id: 'very_active', name: 'Очень высокая', factor: 1.9 }
];

const WEIGHT_GOALS = [
  { id: 'keep', name: 'Держать' },
  { id: 'lose', name: 'Снижать' },
  { id: 'gain', name: 'Набирать' }
];

const LIMITS = {
  nameMax: 60,
  birthYearMin: 1900,
  ageMax: 130,
  heightMin: 100,
  heightMax: 250,
  backupListShow: 20
};

const DEFAULTS = {
  name: 'Пользователь',
  birthdate: '',
  sex: '',
  height: null,
  activity: 'moderate',
  weight_goal: 'keep',
  activation_date: '',
  created: '',
  updated: ''
};

let pluginRef = null;
let vaultAdapter = null;
let vaultRoot = '';
let current = null;
let loaded = false;
let loadError = '';
let sectionRegistered = false;

class ProfileError extends Error {
  constructor(errors) {
    const list = Array.isArray(errors) ? errors.slice() : (errors ? [String(errors)] : []);
    super(list.length ? list.join('; ') : 'Некорректные данные');
    this.name = 'ProfileError';
    this.isInputError = true;
    this.errors = list;
  }
}

function msgOf(e) { return e && e.message ? e.message : String(e); }

function resolveM(p) {
  const m = p && p.pg && p.pg.modules;
  if (!m) return {};
  if (typeof m.get === 'function' && typeof m.forEach === 'function') {
    const o = {};
    m.forEach(function (v, k) { o[k] = v; });
    return o;
  }
  return m;
}

function clone(o) {
  const r = {};
  for (const k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k];
  return r;
}

function pad2(n) { return (n < 10 ? '0' : '') + n; }

function fileStamp(d) {
  const dt = d || new Date();
  return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()) +
    '_' + pad2(dt.getHours()) + '-' + pad2(dt.getMinutes()) + '-' + pad2(dt.getSeconds());
}

function isoToday() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function parseDate(s) {
  if (typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

function getNode() {
  try {
    if (typeof require !== 'function') return null;
    const fs = require('fs');
    const path = require('path');
    const os = require('os');
    if (!fs || !path) return null;
    if (typeof fs.cpSync !== 'function') return null;
    return { fs: fs, path: path, os: os };
  } catch (e) { return null; }
}

async function ensureFolder(adapter, folderPath) {
  const a = adapter || vaultAdapter;
  if (!a) return false;
  const parts = String(folderPath).split('/');
  let cur = '';
  for (let i = 0; i < parts.length; i++) {
    const p0 = parts[i].trim();
    if (!p0) continue;
    cur = cur ? cur + '/' + p0 : p0;
    try { if (!(await a.exists(cur))) await a.mkdir(cur); } catch (e) { /* уже создана */ }
  }
  return true;
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
  }
  return Promise.resolve(fallbackCopy(text));
}

// ---------- валидация ----------

function validateProfile(input) {
  const src = input || {};
  const errors = [];
  const out = {};

  const rawName = src.name === null || src.name === undefined ? '' : String(src.name);
  const name = rawName.replace(/\s+/g, ' ').trim();
  if (!name) { out.name = DEFAULTS.name; }
  else if (name.length > LIMITS.nameMax) { errors.push('Имя: не длиннее ' + LIMITS.nameMax + ' символов'); out.name = ''; }
  else { out.name = name; }

  const rawBirth = src.birthdate === null || src.birthdate === undefined ? '' : String(src.birthdate).trim();
  if (!rawBirth) { out.birthdate = ''; }
  else {
    const bd = parseDate(rawBirth);
    if (!bd) { errors.push('Дата рождения: формат ГГГГ-ММ-ДД'); out.birthdate = ''; }
    else {
      const y = bd.getFullYear();
      const today = new Date();
      const todayStr = today.getFullYear() + '-' + pad2(today.getMonth() + 1) + '-' + pad2(today.getDate());
      const age = today.getFullYear() - y - ((today.getMonth() < bd.getMonth() || (today.getMonth() === bd.getMonth() && today.getDate() < bd.getDate())) ? 1 : 0);
      if (y < LIMITS.birthYearMin) { errors.push('Дата рождения: не раньше ' + LIMITS.birthYearMin + ' года'); out.birthdate = ''; }
      else if (todayStr < rawBirth) { errors.push('Дата рождения: не в будущем'); out.birthdate = ''; }
      else if (age > LIMITS.ageMax) { errors.push('Дата рождения: не старше ' + LIMITS.ageMax + ' лет'); out.birthdate = ''; }
      else { out.birthdate = rawBirth; }
    }
  }

  const rawSex = src.sex === null || src.sex === undefined ? '' : String(src.sex).trim();
  if (!rawSex) { out.sex = ''; }
  else if (rawSex !== 'male' && rawSex !== 'female') { errors.push('Пол: мужской или женский'); out.sex = ''; }
  else { out.sex = rawSex; }

  const rawH = src.height;
  if (rawH === null || rawH === undefined || rawH === '') { out.height = null; }
  else {
    const hv = typeof rawH === 'number' ? rawH : Number(String(rawH).replace(/\s+/g, '').replace(',', '.'));
    if (!isFinite(hv) || Math.floor(hv) !== hv) { errors.push('Рост: целое число сантиметров'); out.height = null; }
    else if (hv < LIMITS.heightMin || hv > LIMITS.heightMax) { errors.push('Рост: ' + LIMITS.heightMin + '–' + LIMITS.heightMax + ' см'); out.height = null; }
    else { out.height = hv * 10; }
  }

  const rawAct = src.activity === null || src.activity === undefined ? '' : String(src.activity).trim();
  const actIds = ACTIVITY.map(function (a) { return a.id; });
  if (!rawAct) { out.activity = 'moderate'; }
  else if (actIds.indexOf(rawAct) < 0) { errors.push('Уровень активности: ' + actIds.join(', ')); out.activity = ''; }
  else { out.activity = rawAct; }

  const rawGoal = src.weight_goal === null || src.weight_goal === undefined ? '' : String(src.weight_goal).trim();
  const goalIds = WEIGHT_GOALS.map(function (g) { return g.id; });
  if (!rawGoal) { out.weight_goal = 'keep'; }
  else if (goalIds.indexOf(rawGoal) < 0) { errors.push('Цель по весу: ' + goalIds.join(', ')); out.weight_goal = ''; }
  else { out.weight_goal = rawGoal; }

  return { ok: errors.length === 0, errors: errors, value: out };
}

function isProfileCompleteFrom(rec) {
  if (!rec) return false;
  if (!rec.name) return false;
  if (!rec.birthdate) return false;
  if (!rec.sex) return false;
  if (!rec.height) return false;
  if (!rec.activity) return false;
  if (!rec.weight_goal) return false;
  return true;
}

function isProfileComplete() {
  return isProfileCompleteFrom(current);
}

// ---------- файл ----------

function yamlQuote(s) {
  return '"' + String(s === null || s === undefined ? '' : s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

function yamlRead(raw) {
  const s = String(raw === null || raw === undefined ? '' : raw).trim();
  if (s.length >= 2 && s.charAt(0) === '"' && s.charAt(s.length - 1) === '"') {
    const inner = s.slice(1, -1);
    let out = '';
    for (let i = 0; i < inner.length; i++) {
      const c = inner.charAt(i);
      if (c === '\\' && i + 1 < inner.length) {
        const n = inner.charAt(i + 1);
        if (n === '\\') { out += '\\'; i++; continue; }
        if (n === '"') { out += '"'; i++; continue; }
        if (n === 'n') { out += '\n'; i++; continue; }
      }
      out += c;
    }
    return out;
  }
  return s;
}

function profileToMarkdown(rec) {
  const lines = [];
  lines.push('---');
  lines.push('kairos_profile: 1');
  lines.push('name: ' + yamlQuote(rec.name || DEFAULTS.name));
  lines.push('birthdate: ' + yamlQuote(rec.birthdate || ''));
  lines.push('sex: ' + yamlQuote(rec.sex || ''));
  lines.push('height: ' + (rec.height == null ? 0 : Math.floor(Number(rec.height))));
  lines.push('activity: ' + yamlQuote(rec.activity || 'moderate'));
  lines.push('weight_goal: ' + yamlQuote(rec.weight_goal || 'keep'));
  lines.push('activation_date: ' + yamlQuote(rec.activation_date || ''));
  lines.push('created: ' + yamlQuote(rec.created || ''));
  lines.push('updated: ' + yamlQuote(rec.updated || ''));
  lines.push('---');
  lines.push('');
  lines.push('# Профиль');
  lines.push('');
  lines.push('Файл создаётся автоматически. Не редактируйте вручную: для изменения откройте раздел «Профиль» в Kairos OS.');
  lines.push('');
  return lines.join('\n');
}

function markdownToProfile(text) {
  const out = clone(DEFAULTS);
  const lines = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (lines.length && lines[0].trim() === '---') {
    for (let i = 1; i < lines.length; i++) {
      const ln = lines[i];
      if (ln.trim() === '---') break;
      const p = ln.indexOf(':');
      if (p <= 0) continue;
      const key = ln.slice(0, p).trim();
      const val = yamlRead(ln.slice(p + 1));
      if (key === 'name') out.name = val || DEFAULTS.name;
      else if (key === 'birthdate') out.birthdate = val;
      else if (key === 'sex') out.sex = val;
      else if (key === 'height') { const hv = Number(val); out.height = isFinite(hv) && hv > 0 ? hv : null; }
      else if (key === 'activity') out.activity = val || DEFAULTS.activity;
      else if (key === 'weight_goal') out.weight_goal = val || DEFAULTS.weight_goal;
      else if (key === 'activation_date') out.activation_date = val;
      else if (key === 'created') out.created = val;
      else if (key === 'updated') out.updated = val;
    }
  }
  return out;
}

async function readProfileFrom(path) {
  if (!vaultAdapter) return clone(DEFAULTS);
  let text = '';
  try { if (await vaultAdapter.exists(path)) text = await vaultAdapter.read(path); }
  catch (e) { return clone(DEFAULTS); }
  return markdownToProfile(text);
}

async function writeProfileTo(path, rec) {
  if (!vaultAdapter) throw new Error('Нет доступа к файлам хранилища');
  const f = path.split('/').slice(0, -1).join('/');
  if (f) await ensureFolder(vaultAdapter, f);
  await vaultAdapter.write(path, profileToMarkdown(rec));
}

async function loadProfile() {
  if (!vaultAdapter) {
    current = clone(DEFAULTS);
    loaded = true;
    loadError = 'Нет доступа к файлам хранилища';
    return clone(current);
  }
  const rec = await readProfileFrom(PROFILE_PATH);
  current = Object.assign(clone(DEFAULTS), rec);
  loaded = true;
  loadError = '';
  return clone(current);
}

async function saveProfile(input) {
  const check = validateProfile(input);
  if (!check.ok) throw new ProfileError(check.errors);
  const now = isoToday();
  const cur = current ? clone(current) : clone(DEFAULTS);
  cur.name = check.value.name;
  cur.birthdate = check.value.birthdate;
  cur.sex = check.value.sex;
  cur.height = check.value.height;
  cur.activity = check.value.activity;
  cur.weight_goal = check.value.weight_goal;
  cur.updated = now;
  if (!cur.created) cur.created = now;
  if (!cur.activation_date) cur.activation_date = '';
  current = cur;
  await writeProfileTo(PROFILE_PATH, cur);
  return clone(cur);
}

// ---------- производные величины ----------

function getHeight() {
  const M = resolveM(pluginRef);
  if (M.body && typeof M.body.baseline === 'function') {
    try {
      const b = M.body.baseline();
      if (b && b.height) return Number(b.height) / 10;
    } catch (e) { /* модуль Тела не готов — берём из профиля */ }
  }
  if (!current || !current.height) return null;
  return Number(current.height) / 10;
}

function getAge(onDate) {
  if (!current || !current.birthdate) return null;
  const b = parseDate(current.birthdate);
  if (!b) return null;
  let d;
  if (onDate instanceof Date) d = onDate;
  else if (typeof onDate === 'string') d = parseDate(onDate);
  else d = new Date();
  if (!d) return null;
  let age = d.getFullYear() - b.getFullYear();
  const m = d.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && d.getDate() < b.getDate())) age--;
  return age;
}

function getActivityFactor() {
  if (!current || !current.activity) return 1.55;
  for (let i = 0; i < ACTIVITY.length; i++) if (ACTIVITY[i].id === current.activity) return ACTIVITY[i].factor;
  return 1.55;
}

function getWeightGoal() {
  return (current && current.weight_goal) ? current.weight_goal : 'keep';
}

// ---------- активация ----------

function activationStatus(opts) {
  const o = opts || {};
  const reasons = [];
  const profOk = isProfileCompleteFrom(current);
  if (!profOk) reasons.push('Профиль не заполнен полностью');
  const M = resolveM(pluginRef);

  let goalsOk = o.goals;
  if (goalsOk === undefined) {
    if (M.goals && typeof M.goals.hasAllGoals === 'function') {
      try { goalsOk = !!M.goals.hasAllGoals(); } catch (e) { goalsOk = false; }
    } else {
      goalsOk = false;
    }
  }
  if (!goalsOk) reasons.push('Нет целей по всем шести атрибутам');

  let habOk = o.habits;
  if (habOk === undefined) {
    if (M.habits && typeof M.habits.hasHabits === 'function') {
      try { habOk = !!M.habits.hasHabits(); } catch (e) { habOk = false; }
    } else {
      habOk = false;
    }
  }
  if (!habOk) reasons.push('Нет привычек хотя бы по одному атрибуту');

  return {
    ready: reasons.length === 0,
    reasons: reasons,
    profileReady: profOk,
    goalsReady: goalsOk,
    habitsReady: habOk,
    activationDate: current ? (current.activation_date || '') : ''
  };
}

async function setActivationDate(dateStr) {
  if (!current) return null;
  if (dateStr && !parseDate(dateStr)) throw new ProfileError(['Дата активации: формат ГГГГ-ММ-ДД']);
  current.activation_date = dateStr || '';
  current.updated = isoToday();
  await writeProfileTo(PROFILE_PATH, current);
  return current.activation_date;
}

// ---------- резервные копии ----------

function getVaultRoot() {
  if (vaultRoot) return vaultRoot;
  if (vaultAdapter && vaultAdapter.basePath) return vaultAdapter.basePath;
  return '';
}

async function createBackup(opts) {
  const o = opts || {};
  const node = getNode();
  if (!node) throw new Error('Резервные копии требуют доступа к файловой системе. Проверьте, что Obsidian запущен как настольное приложение.');
  const root = BACKUP_ROOT_WIN;
  if (!node.fs.existsSync(root)) node.fs.mkdirSync(root, { recursive: true });
  const stamp = (o.test ? 'selftest_' : '') + fileStamp(new Date());
  const dir = node.path.join(root, stamp);
  node.fs.mkdirSync(dir, { recursive: true });
  const src = getVaultRoot();
  if (!src) throw new Error('Не найден путь хранилища');
  const folders = o.test ? ['00 Система'] : ROOT_FOLDERS.slice();
  let copied = 0;
  for (let i = 0; i < folders.length; i++) {
    const s = node.path.join(src, folders[i]);
    if (!node.fs.existsSync(s)) continue;
    const d = node.path.join(dir, folders[i]);
    node.fs.cpSync(s, d, { recursive: true, force: true });
    copied++;
  }
  if (copied === 0) {
    try { node.fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* уже удалено */ }
    throw new Error('В хранилище нет папок данных для копирования');
  }
  return { path: dir, copied: copied };
}

function dirSize(fs, path, dir) {
  let s = 0;
  let list = [];
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return s; }
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const p = path.join(dir, e.name);
    if (e.isDirectory()) s += dirSize(fs, path, p);
    else { try { s += fs.statSync(p).size; } catch (e) { /* файл недоступен */ } }
  }
  return s;
}

function countFiles(fs, path, dir) {
  let n = 0;
  let list = [];
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return n; }
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const p = path.join(dir, e.name);
    if (e.isDirectory()) n += countFiles(fs, path, p);
    else n++;
  }
  return n;
}

function listBackups() {
  const node = getNode();
  if (!node) return { ok: false, items: [], root: BACKUP_ROOT_WIN, error: 'Нет доступа к файловой системе' };
  const root = BACKUP_ROOT_WIN;
  let exists = false;
  try { exists = node.fs.existsSync(root); } catch (e) { exists = false; }
  if (!exists) return { ok: true, items: [], root: root };
  let names = [];
  try { names = node.fs.readdirSync(root); } catch (e) { return { ok: false, items: [], root: root, error: 'Не удалось прочитать папку копий' }; }
  const items = [];
  for (let i = 0; i < names.length; i++) {
    const n = names[i];
    if (!/^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/.test(n)) continue;
    const p = node.path.join(root, n);
    let size = 0;
    try { size = dirSize(node.fs, node.path, p); } catch (e) { size = 0; }
    items.push({ name: n, path: p, size: size });
  }
  items.sort(function (a, b) { return b.name < a.name ? -1 : (b.name > a.name ? 1 : 0); });
  return { ok: true, items: items, root: root };
}

function formatBytes(n) {
  const x = Number(n) || 0;
  if (x < 1024) return x + ' Б';
  if (x < 1024 * 1024) return (x / 1024).toFixed(1) + ' КБ';
  return (x / 1024 / 1024).toFixed(1) + ' МБ';
}

// ---------- отрисовка ----------

function buildForm(box, ui, data) {
  const h = ui.h;
  ui.clear(box);

  const inputName = h('input', { class: 'kai-input', type: 'text', placeholder: 'Пользователь' });
  inputName.value = data.name || '';
  inputName.setAttribute('maxlength', String(LIMITS.nameMax));

  const inputBirth = h('input', { class: 'kai-input', type: 'text', placeholder: '1990-01-31' });
  inputBirth.value = data.birthdate || '';

  const selectSex = h('select', { class: 'kai-input' });
  const sexOpts = [{ id: '', name: 'Не указан' }].concat(SEXES);
  for (let i = 0; i < sexOpts.length; i++) {
    const o = h('option', { value: sexOpts[i].id, text: sexOpts[i].name });
    selectSex.appendChild(o);
  }
  selectSex.value = data.sex || '';

  const inputHeight = h('input', { class: 'kai-input', type: 'text', placeholder: '175' });
  inputHeight.value = data.height ? String(Number(data.height) / 10) : '';

  const selectAct = h('select', { class: 'kai-input' });
  for (let i = 0; i < ACTIVITY.length; i++) {
    const o = h('option', { value: ACTIVITY[i].id, text: ACTIVITY[i].name + ' · ' + ACTIVITY[i].factor.toFixed(3) });
    selectAct.appendChild(o);
  }
  selectAct.value = data.activity || 'moderate';

  const selectGoal = h('select', { class: 'kai-input' });
  for (let i = 0; i < WEIGHT_GOALS.length; i++) {
    const o = h('option', { value: WEIGHT_GOALS[i].id, text: WEIGHT_GOALS[i].name });
    selectGoal.appendChild(o);
  }
  selectGoal.value = data.weight_goal || 'keep';

  const errName = h('div', { class: 'kai-field-error', style: { display: 'none' } });
  const errBirth = h('div', { class: 'kai-field-error', style: { display: 'none' } });
  const errSex = h('div', { class: 'kai-field-error', style: { display: 'none' } });
  const errHeight = h('div', { class: 'kai-field-error', style: { display: 'none' } });
  const errAct = h('div', { class: 'kai-field-error', style: { display: 'none' } });
  const errGoal = h('div', { class: 'kai-field-error', style: { display: 'none' } });

  const field = function (label, control, hint, errBox) {
    return h('div', { class: 'kai-field' },
      h('label', { class: 'kai-field-label', text: label }),
      control,
      hint ? h('div', { class: 'kai-field-hint', text: hint }) : null,
      errBox);
  };

  const common = h('div', { class: 'kai-field-error', style: { display: 'none' } });
  const saveBtn = ui.button('Сохранить', { kind: 'primary', icon: 'check' });
  saveBtn.addEventListener('click', async function () {
    [errName, errBirth, errSex, errHeight, errAct, errGoal, common].forEach(function (e) { e.textContent = ''; e.style.display = 'none'; });
    saveBtn.disabled = true;
    try {
      await saveProfile({
        name: inputName.value,
        birthdate: inputBirth.value,
        sex: selectSex.value,
        height: inputHeight.value,
        activity: selectAct.value,
        weight_goal: selectGoal.value
      });
      try { new obsidian.Notice('Профиль сохранён'); } catch (e) { /* без уведомления */ }
      const M = resolveM(pluginRef);
      if (M.views && typeof M.views.refreshViews === 'function') M.views.refreshViews();
    } catch (e) {
      const list = (e && e.errors) || [msgOf(e)];
      const map = [
        { prefix: 'Имя', box: errName },
        { prefix: 'Дата', box: errBirth },
        { prefix: 'Пол', box: errSex },
        { prefix: 'Рост', box: errHeight },
        { prefix: 'Уровень', box: errAct },
        { prefix: 'Цель', box: errGoal }
      ];
      const rest = [];
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        let placed = false;
        for (let j = 0; j < map.length; j++) {
          if (m.indexOf(map[j].prefix) === 0) {
            map[j].box.textContent = m;
            map[j].box.style.display = '';
            placed = true;
            break;
          }
        }
        if (!placed) rest.push(m);
      }
      if (rest.length) {
        common.textContent = rest.join('; ');
        common.style.display = '';
      }
    } finally {
      saveBtn.disabled = false;
    }
  });

  box.appendChild(h('div', { class: 'kai-form-grid' },
    field('Имя', inputName, 'Как к вам обращаться в интерфейсе.', errName),
    field('Дата рождения', inputBirth, 'ГГГГ-ММ-ДД, например 1990-05-15.', errBirth),
    field('Пол', selectSex, 'Нужен для формул тела и питания.', errSex),
    field('Рост, см', inputHeight, 'Стартовый замер. После первого замера в «Теле» рост берётся оттуда.', errHeight),
    field('Уровень активности', selectAct, 'Определяет нормы питания.', errAct),
    field('Цель по весу', selectGoal, 'Держать, снижать или набирать.', errGoal)));
  box.appendChild(common);
  box.appendChild(h('div', { class: 'kai-row kai-mt' }, saveBtn));
}

function renderReadiness(box, ui) {
  const h = ui.h;
  ui.clear(box);
  const st = activationStatus();
  const row = function (ok, label, hint) {
    return h('div', { class: 'kai-kv' },
      h('span', { class: 'kai-kv-k', text: label }),
      h('span', { class: 'kai-kv-v' },
        h('span', { class: 'kai-chip ' + (ok ? 'kai-tone-ok' : 'kai-tone-warn'), text: ok ? 'Готово' : (hint || 'Ожидает') })));
  };
  box.appendChild(row(st.profileReady, 'Профиль заполнен', ''));
  const goalsRow = row(st.goalsReady, 'Цели по шести атрибутам', 'Не все заданы');
  box.appendChild(goalsRow);
  box.appendChild(row(st.habitsReady, 'Привычки во всех шести атрибутах', 'Не во всех'));
  // goals.hasAllGoals нет, а таблица целей асинхронная: дочитываем и обновляем строку.
  const M = resolveM(pluginRef);
  if (M.goals && typeof M.goals.getGoalsForYear === 'function') {
    Promise.resolve(M.goals.getGoalsForYear(pluginRef, new Date().getFullYear())).then(function (list) {
      const attrs = {};
      (list || []).forEach(function (g) { if (g && g.attr) attrs[g.attr] = true; });
      const n = Object.keys(attrs).length;
      const chip = goalsRow.querySelector('.kai-chip');
      if (!chip) return;
      chip.className = 'kai-chip ' + (n >= 6 ? 'kai-tone-ok' : 'kai-tone-warn');
      chip.textContent = n >= 6 ? 'Готово' : 'Задано ' + n + ' из 6';
    }).catch(function () {});
  }
  if (st.activationDate) {
    box.appendChild(h('div', { class: 'kai-kv' },
      h('span', { class: 'kai-kv-k', text: 'Дата активации' }),
      h('span', { class: 'kai-kv-v', text: st.activationDate })));
  }
  if (st.ready) {
    box.appendChild(h('p', { class: 'kai-hint kai-mt', text: 'Все условия выполнены. Опыт начнёт начисляться сразу, как движок это увидит.' }));
  } else {
    box.appendChild(h('p', { class: 'kai-hint kai-mt', text: 'Пока условия не выполнены, опыт не начисляется. Это защита от случайных отметок до формирования системы.' }));
  }
}

function renderBackups(box, ui) {
  const h = ui.h;
  ui.clear(box);
  const info = listBackups();

  box.appendChild(h('div', { class: 'kai-kv' },
    h('span', { class: 'kai-kv-k', text: 'Папка копий' }),
    h('span', { class: 'kai-kv-v', text: info.root })));

  if (!info.ok) {
    box.appendChild(h('div', { class: 'kai-chip kai-tone-bad kai-mt', text: info.error }));
    return;
  }

  const btn = ui.button('Создать копию', { kind: 'primary', icon: 'copy' });
  btn.addEventListener('click', async function () {
    btn.disabled = true;
    btn.textContent = 'Создаю копию…';
    try {
      const r = await createBackup();
      try { new obsidian.Notice('Резервная копия: ' + r.path, 8000); } catch (e) { /* без уведомления */ }
      renderBackups(box, ui);
    } catch (e) {
      try { new obsidian.Notice('Не удалось создать копию: ' + msgOf(e), 8000); } catch (e2) { /* без уведомления */ }
      btn.disabled = false;
      btn.textContent = 'Создать копию';
    }
  });
  box.appendChild(h('div', { class: 'kai-row kai-mt' }, btn));

  if (!info.items.length) {
    box.appendChild(h('p', { class: 'kai-hint kai-mt', text: 'Копий пока нет. Создайте первую перед рискованными изменениями.' }));
    return;
  }

  box.appendChild(h('div', { class: 'kai-hint kai-mt', text: 'Всего копий: ' + info.items.length + ', показаны последние ' + Math.min(info.items.length, LIMITS.backupListShow) + ':' }));
  const limit = Math.min(info.items.length, LIMITS.backupListShow);
  for (let i = 0; i < limit; i++) {
    const it = info.items[i];
    box.appendChild(h('div', { class: 'kai-kv' },
      h('span', { class: 'kai-kv-k', text: it.name }),
      h('span', { class: 'kai-kv-v', text: formatBytes(it.size) })));
  }
}

async function renderProfile(body, ctx) {
  const ui = ctx.ui, h = ui.h;
  if (!loaded) await loadProfile();
  const data = current || clone(DEFAULTS);

  body.appendChild(h('div', { class: 'kai-hero kai-mb' },
    h('div', { class: 'kai-hero-title', text: 'Профиль Пользователя' }),
    h('p', { class: 'kai-hero-text', text: 'Заполните основные сведения один раз. По этим данным Система считает нормы питания, оценивает тело и открывает начисление опыта.' })));

  const formBox = h('div');
  body.appendChild(ui.card({ title: 'Личные данные', icon: 'user', class: 'kai-mb' }, formBox));
  buildForm(formBox, ui, data);

  const readyBox = h('div');
  body.appendChild(ui.card({ title: 'Готовность системы', icon: 'target', class: 'kai-mb' }, readyBox));
  renderReadiness(readyBox, ui);

  const backupBox = h('div');
  body.appendChild(ui.card({ title: 'Резервные копии', icon: 'copy', class: 'kai-mb' }, backupBox));
  renderBackups(backupBox, ui);
}

function ensureSection() {
  if (sectionRegistered) return;
  const M = resolveM(pluginRef);
  if (!M.views || typeof M.views.registerSection !== 'function') return;
  M.views.registerSection({
    id: 'profile',
    title: 'Профиль',
    icon: 'user',
    group: 'system',
    step: 3,
    subtitle: 'Личные данные, готовность системы, резервные копии',
    render: renderProfile
  });
  sectionRegistered = true;
}

// ---------- самотест ----------

async function withTempCurrent(temp, fn) {
  const saved = current;
  current = Object.assign(clone(DEFAULTS), temp);
  try { return await fn(); }
  finally { current = saved; }
}

async function selfTest() {
  const out = [];

  async function t(name, fn) {
    try {
      const r = await fn();
      if (r === true) out.push({ name: name, ok: true, detail: '' });
      else if (r && r.ok) out.push({ name: name, ok: true, detail: r.detail || '' });
      else out.push({ name: name, ok: false, detail: (r && r.detail) || String(r) });
    } catch (e) {
      out.push({ name: name, ok: false, detail: 'исключение: ' + msgOf(e) });
    }
  }

  await t('Профиль по умолчанию', async function () {
    const d = clone(DEFAULTS);
    const ok = d.name === 'Пользователь' && d.birthdate === '' && d.activity === 'moderate' && d.weight_goal === 'keep';
    return { ok: ok, detail: 'имя «Пользователь», активность средняя, цель «держать»' };
  });

  await t('Валидация имени', async function () {
    const base = { birthdate: '', sex: '', height: '', activity: 'moderate', weight_goal: 'keep' };
    const r1 = validateProfile(Object.assign({}, base, { name: '' }));
    const r2 = validateProfile(Object.assign({}, base, { name: '    ' }));
    const long = new Array(LIMITS.nameMax + 5).join('A');
    const r3 = validateProfile(Object.assign({}, base, { name: long }));
    const r4 = validateProfile(Object.assign({}, base, { name: '  Иван   Петров  ' }));
    const ok = r1.value.name === 'Пользователь' && r2.value.name === 'Пользователь' && !r3.ok && r4.value.name === 'Иван Петров';
    return { ok: ok, detail: 'пусто → «Пользователь», длинное отклонено, пробелы сжаты' };
  });

  await t('Валидация даты рождения', async function () {
    const base = { name: 'Тест', sex: '', height: '', activity: 'moderate', weight_goal: 'keep' };
    const ok1 = validateProfile(Object.assign({}, base, { birthdate: '1990-05-15' }));
    const fut = validateProfile(Object.assign({}, base, { birthdate: '2099-01-01' }));
    const old = validateProfile(Object.assign({}, base, { birthdate: '1899-01-01' }));
    const bad = validateProfile(Object.assign({}, base, { birthdate: '1990-13-01' }));
    return { ok: ok1.ok && !fut.ok && !old.ok && !bad.ok, detail: '1990-05-15 принята, будущее, 1899 и месяц 13 отклонены' };
  });

  await t('Валидация роста', async function () {
    const base = { name: 'Тест', birthdate: '1990-05-15', sex: 'male', activity: 'moderate', weight_goal: 'keep' };
    const ok1 = validateProfile(Object.assign({}, base, { height: '175' }));
    const small = validateProfile(Object.assign({}, base, { height: '50' }));
    const huge = validateProfile(Object.assign({}, base, { height: '300' }));
    const frac = validateProfile(Object.assign({}, base, { height: '175.5' }));
    return { ok: ok1.ok && ok1.value.height === 1750 && !small.ok && !huge.ok && !frac.ok, detail: '175 → 1750 десятых, границы и дробное отклонены' };
  });

  await t('Валидация пола', async function () {
    const base = { name: 'Тест', birthdate: '1990-05-15', height: '175', activity: 'moderate', weight_goal: 'keep' };
    const m = validateProfile(Object.assign({}, base, { sex: 'male' }));
    const f = validateProfile(Object.assign({}, base, { sex: 'female' }));
    const x = validateProfile(Object.assign({}, base, { sex: 'other' }));
    return { ok: m.ok && f.ok && !x.ok, detail: 'male и female приняты, other отклонён' };
  });

  await t('Валидация уровня активности', async function () {
    const base = { name: 'Тест', birthdate: '1990-05-15', sex: 'male', height: '175', weight_goal: 'keep' };
    let count = 0;
    for (let i = 0; i < ACTIVITY.length; i++) {
      if (validateProfile(Object.assign({}, base, { activity: ACTIVITY[i].id })).ok) count++;
    }
    const bad = validateProfile(Object.assign({}, base, { activity: 'extreme' }));
    return { ok: count === 5 && !bad.ok, detail: 'принято ' + count + ' из 5, extreme отклонён' };
  });

  await t('Валидация цели по весу', async function () {
    const base = { name: 'Тест', birthdate: '1990-05-15', sex: 'male', height: '175', activity: 'moderate' };
    let count = 0;
    for (let i = 0; i < WEIGHT_GOALS.length; i++) {
      if (validateProfile(Object.assign({}, base, { weight_goal: WEIGHT_GOALS[i].id })).ok) count++;
    }
    const bad = validateProfile(Object.assign({}, base, { weight_goal: 'похудеть' }));
    return { ok: count === 3 && !bad.ok, detail: 'принято ' + count + ' из 3, «похудеть» отклонено' };
  });

  await t('Готовность профиля: полный и неполный', async function () {
    const full = { name: 'Тест', birthdate: '1990-05-15', sex: 'male', height: 1750, activity: 'moderate', weight_goal: 'keep' };
    const noH = Object.assign({}, full, { height: null });
    const noS = Object.assign({}, full, { sex: '' });
    return { ok: isProfileCompleteFrom(full) && !isProfileCompleteFrom(noH) && !isProfileCompleteFrom(noS), detail: 'полный готов, без роста и без пола — нет' };
  });

  await t('Расчёт возраста на заданную дату', async function () {
    return await withTempCurrent({ name: 'Тест', birthdate: '1996-06-15', sex: 'male', height: 1750 }, async function () {
      const age1 = getAge('2026-06-14');
      const age2 = getAge('2026-06-15');
      const age3 = getAge('2026-01-01');
      return { ok: age1 === 29 && age2 === 30 && age3 === 29, detail: '14.06 → 29, 15.06 → 30, 01.01 → 29' };
    });
  });

  await t('Рост берётся из профиля, если Тела нет', async function () {
    return await withTempCurrent({ name: 'Тест', birthdate: '1990-01-01', sex: 'male', height: 1750 }, async function () {
      const h = getHeight();
      return { ok: h === 175, detail: 'рост 1750 десятых → 175 см' };
    });
  });

  await t('Сохранение и чтение через файл', async function () {
    if (!vaultAdapter) return { ok: false, detail: 'нет доступа к файлам' };
    await ensureFolder(vaultAdapter, SELF_FOLDER);
    const p = SELF_FOLDER + '/Профиль.md';
    const rec = { name: 'Иван', birthdate: '1985-03-20', sex: 'male', height: 1800, activity: 'active', weight_goal: 'lose', activation_date: '', created: '2026-11-24', updated: '2026-11-24' };
    await writeProfileTo(p, rec);
    const back = await readProfileFrom(p);
    try { await vaultAdapter.remove(p); } catch (e) { /* уже удалён */ }
    const ok = back.name === 'Иван' && back.height === 1800 && back.activity === 'active' && back.weight_goal === 'lose';
    return { ok: ok, detail: ok ? 'поля сохранены и прочитаны' : 'значения не совпали' };
  });

  await t('Файл профиля содержит свойства Kairos', async function () {
    if (!vaultAdapter) return { ok: false, detail: 'нет доступа к файлам' };
    await ensureFolder(vaultAdapter, SELF_FOLDER);
    const p = SELF_FOLDER + '/Профиль-YAML.md';
    const rec = { name: 'Тест', birthdate: '', sex: '', height: null, activity: 'moderate', weight_goal: 'keep', activation_date: '', created: '2026-11-24', updated: '2026-11-24' };
    await writeProfileTo(p, rec);
    const text = await vaultAdapter.read(p);
    try { await vaultAdapter.remove(p); } catch (e) { /* уже удалён */ }
    const ok = text.indexOf('---') === 0 && text.indexOf('kairos_profile: 1') >= 0 && text.indexOf('name:') >= 0;
    return { ok: ok, detail: 'маркер и свойства на месте' };
  });

  await t('Активация: профиль не готов — причины есть', async function () {
    return await withTempCurrent({}, async function () {
      const st = activationStatus({ goals: true, habits: true });
      return { ok: !st.ready && st.reasons.length >= 1, detail: 'причин: ' + st.reasons.length };
    });
  });

  await t('Активация: профиль готов и заглушки целей и привычек', async function () {
    return await withTempCurrent({ name: 'Тест', birthdate: '1990-01-01', sex: 'male', height: 1750, activity: 'moderate', weight_goal: 'keep' }, async function () {
      const st = activationStatus({ goals: true, habits: true });
      return { ok: st.ready && st.reasons.length === 0, detail: 'все три условия выполнены' };
    });
  });

  await t('Резервная копия: копирование и удаление пробной', async function () {
    const node = getNode();
    if (!node) return { ok: false, detail: 'нет доступа к файловой системе' };
    await ensureFolder(vaultAdapter, SELF_FOLDER);
    const sentPath = SELF_FOLDER + '/Метка копии.txt';
    await vaultAdapter.write(sentPath, 'ok ' + Date.now());
    const r = await createBackup({ test: true });
    const exists = node.fs.existsSync(r.path);
    let files = 0;
    try { files = countFiles(node.fs, node.path, r.path); } catch (e) { files = 0; }
    const sentFound = exists && node.fs.existsSync(node.path.join(r.path, '00 Система', 'Кэш', 'Самотест профиля', 'Метка копии.txt'));
    try { await vaultAdapter.remove(sentPath); } catch (e) { /* уже удалён */ }
    try { node.fs.rmSync(r.path, { recursive: true, force: true }); } catch (e) { /* уже удалена */ }
    return { ok: exists && files > 0 && sentFound, detail: 'скопировано файлов: ' + files + ', метка ' + (sentFound ? 'найдена' : 'не найдена') };
  });

  await t('Отсутствие файла — профиль по умолчанию', async function () {
    if (!vaultAdapter) return { ok: false, detail: 'нет доступа к файлам' };
    const p = SELF_FOLDER + '/Нет-файла-' + Date.now() + '.md';
    const rec = await readProfileFrom(p);
    return { ok: rec.name === 'Пользователь' && rec.height === null, detail: 'получен профиль по умолчанию' };
  });

  try {
    if (vaultAdapter && await vaultAdapter.exists(SELF_FOLDER)) await vaultAdapter.rmdir(SELF_FOLDER, true);
  } catch (e) { /* уже удалена */ }

  return out;
}

function formatReport(res) {
  const lines = [];
  lines.push('Kairos OS — самотест профиля');
  lines.push('Дата: ' + new Date().toLocaleString('ru-RU'));
  lines.push('Плагин: ' + (pluginRef && pluginRef.manifest ? pluginRef.manifest.version : '—'));
  lines.push('Файл профиля: ' + PROFILE_PATH);
  lines.push('Папка резервных копий: ' + BACKUP_ROOT_WIN);
  lines.push('');
  for (let i = 0; i < res.length; i++) {
    lines.push((res[i].ok ? '[OK]     ' : '[ОШИБКА] ') + (i + 1) + '. ' + res[i].name + (res[i].detail ? ' — ' + res[i].detail : ''));
  }
  let passed = 0;
  for (let i = 0; i < res.length; i++) if (res[i].ok) passed++;
  lines.push('');
  lines.push('Пройдено проверок: ' + passed + ' из ' + res.length);
  return lines.join('\n');
}

async function openReport(plugin) {
  const res = await selfTest();
  const text = formatReport(res);
  const M = resolveM(plugin || pluginRef);
  const ui = M.ui;
  if (ui && typeof ui.openModal === 'function' && typeof ui.h === 'function') {
    ui.openModal({
      title: 'Самотест профиля',
      width: 760,
      content: function (body) { body.appendChild(ui.h('pre', { class: 'kai-report', text: text })); },
      buttons: [
        { label: 'Копировать отчёт', icon: 'copy', kind: 'primary', onClick: function () { copyText(text).then(function () { try { new obsidian.Notice('Отчёт скопирован'); } catch (e) { /* без уведомления */ } }); } },
        { label: 'Закрыть' }
      ]
    });
    return text;
  }
  try { new obsidian.Notice(text, 20000); } catch (e) { console.log(text); }
  return text;
}

async function runBackupFromCommand() {
  try {
    const r = await createBackup();
    try { new obsidian.Notice('Резервная копия: ' + r.path, 8000); } catch (e) { /* без уведомления */ }
  } catch (e) {
    try { new obsidian.Notice('Не удалось создать копию: ' + msgOf(e), 8000); } catch (e2) { console.log(msgOf(e)); }
  }
}

// ---------- жизненный цикл ----------

async function init(plugin) {
  pluginRef = plugin;
  vaultAdapter = plugin && plugin.app && plugin.app.vault ? plugin.app.vault.adapter : null;
  vaultRoot = '';
  try { vaultRoot = vaultAdapter && vaultAdapter.basePath ? vaultAdapter.basePath : ''; }
  catch (e) { vaultRoot = ''; }
  try { await loadProfile(); }
  catch (e) { loadError = msgOf(e); current = clone(DEFAULTS); loaded = true; }
  ensureSection();
  plugin.addCommand({ id: 'profile-backup', name: 'Создать резервную копию', callback: function () { runBackupFromCommand(); } });
  plugin.addCommand({ id: 'profile-test', name: 'Самотест профиля', callback: function () { openReport(plugin); } });
  return true;
}

function dispose() {
  pluginRef = null;
}

module.exports = {
  init: init,
  dispose: dispose,
  PROFILE_PATH: PROFILE_PATH,
  BACKUP_ROOT: BACKUP_ROOT_WIN,
  SEXES: SEXES,
  ACTIVITY: ACTIVITY,
  WEIGHT_GOALS: WEIGHT_GOALS,
  DEFAULTS: DEFAULTS,
  ProfileError: ProfileError,
  validateProfile: validateProfile,
  loadProfile: loadProfile,
  saveProfile: saveProfile,
  current: function () { return current ? clone(current) : null; },
  isProfileComplete: isProfileComplete,
  isProfileCompleteFrom: isProfileCompleteFrom,
  getHeight: getHeight,
  getAge: getAge,
  getActivityFactor: getActivityFactor,
  getWeightGoal: getWeightGoal,
  activationStatus: activationStatus,
  setActivationDate: setActivationDate,
  renderProfile: renderProfile,
  createBackup: createBackup,
  listBackups: listBackups,
  selfTest: selfTest,
  openReport: openReport
};