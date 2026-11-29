'use strict';
// Kairos OS · storage.js · таблицы годовых файлов: схемы, проверка значений, отложенная запись, снимки.
// Данные лежат в обычных .md: YAML-свойства сверху, ниже таблица записей, ячейки через " | ".

const SCHEMA_VERSION = 1;
const SNAPSHOT_DIR = '00 Система/Снимки';
const FLUSH_DELAY_MS = 1000;
const SNAPSHOT_KEEP = 10;
const TICKS = { flush: FLUSH_DELAY_MS, retry: 5000, snapshot: 60000 };
const LIMITS = {
  maxRecordsPerYear: 20000,
  maxCellLength: 5000,
  maxColumns: 40,
  maxNameLength: 64,
  maxFileBytes: 8388608
};

const COLUMN_TYPES = { str: 1, int: 1, num: 1, bool: 1, date: 1, enum: 1, ref: 1 };
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const TABLES = new Map();
const openTables = new Map();

let vaultAdapter = null;
let vaultRoot = '';
let pluginVersion = '';
let pluginRef = null;
let uidSeq = 0;

class InputError extends Error {
  constructor(errors) {
    const list = Array.isArray(errors) ? errors.slice() : (errors ? [String(errors)] : []);
    super(list.length ? list.join('; ') : 'Некорректные данные');
    this.name = 'InputError';
    this.isInputError = true;
    this.errors = list;
  }
}

function uid(prefix) {
  uidSeq = (uidSeq + 1) % 1296;
  return String(prefix || 'r') + Date.now().toString(36) + uidSeq.toString(36) + Math.random().toString(36).slice(2, 5);
}

function isValidDate(s) {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
}

function esc(v) {
  const s = String(v === null || v === undefined ? '' : v).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (c === '\\') out += '\\\\';
    else if (c === '|') out += '\\|';
    else if (c === '\n') out += '\\n';
    else out += c;
  }
  return out;
}

function unesc(s) {
  const src = String(s === null || s === undefined ? '' : s);
  let out = '';
  for (let i = 0; i < src.length; i++) {
    const c = src.charAt(i);
    if (c !== '\\') { out += c; continue; }
    const n = src.charAt(i + 1);
    if (n === '\\') { out += '\\'; i++; }
    else if (n === '|') { out += '|'; i++; }
    else if (n === 'n') { out += '\n'; i++; }
    else { out += c; }
  }
  return out;
}

function splitRow(line) {
  let s = String(line === null || line === undefined ? '' : line).trim();
  if (s.charAt(0) === '|') s = s.slice(1);
  if (s.charAt(s.length - 1) === '|') s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (c === '\\' && i + 1 < s.length) {
      cur += c + s.charAt(i + 1);
      i++;
      continue;
    }
    if (c === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

function cellText(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? '1' : '0';
  return String(v);
}

function cloneRecord(rec) {
  const o = {};
  for (const k in rec) {
    if (Object.prototype.hasOwnProperty.call(rec, k)) o[k] = rec[k];
  }
  return o;
}

function pad2(n) { return (n < 10 ? '0' : '') + n; }

function fmtStamp(d) {
  const dt = d || new Date();
  return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()) +
    'T' + pad2(dt.getHours()) + ':' + pad2(dt.getMinutes()) + ':' + pad2(dt.getSeconds());
}

function fileStamp(d) {
  const dt = d || new Date();
  return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()) +
    '_' + pad2(dt.getHours()) + '-' + pad2(dt.getMinutes()) + '-' + pad2(dt.getSeconds()) +
    '-' + ('00' + dt.getMilliseconds()).slice(-3);
}

function safeName(s) {
  return String(s).replace(/[^A-Za-z0-9._-]/g, '_');
}

function normalizeYear(year) {
  if (year === null || year === undefined || year === '') return new Date().getFullYear();
  const y = Number(year);
  if (!isFinite(y) || Math.floor(y) !== y || y < 1900 || y > 2999) throw new InputError(['Год должен быть целым от 1900 до 2999']);
  return y;
}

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

async function ensureFolder(adapter, path) {
  const a = adapter || vaultAdapter;
  if (!a) return false;
  const parts = String(path).split('/');
  let cur = '';
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].trim();
    if (!p) continue;
    cur = cur ? cur + '/' + p : p;
    try {
      if (!(await a.exists(cur))) await a.mkdir(cur);
    } catch (e) {
      // папка уже есть или создать нельзя — проверим на следующем уровне
    }
  }
  return true;
}

// ---------- схема ----------

function normOne(col, raw) {
  const type = col.type;
  let v = raw;
  if (v === undefined || v === null) v = '';

  if (type === 'bool') {
    if (v === true || v === 1 || v === '1' || v === 'true') return { value: 1 };
    if (v === false || v === 0 || v === '0' || v === 'false') return { value: 0 };
    if (v === '') { return col.required ? { error: '«' + col.label + '»: обязательное поле' } : { value: 0 }; }
    return { error: '«' + col.label + '»: ожидается да или нет' };
  }

  if (type === 'int' || type === 'num') {
    if (v === '') { return col.required ? { error: '«' + col.label + '»: обязательное поле' } : { value: null }; }
    const n = typeof v === 'number' ? v : Number(String(v).replace(/\s+/g, '').replace(',', '.'));
    if (!isFinite(n)) return { error: '«' + col.label + '»: нужно число' };
    if (Math.floor(n) !== n) return { error: '«' + col.label + '»: нужно целое число' };
    if (col.min !== null && n < col.min) return { error: '«' + col.label + '»: не меньше ' + col.min };
    if (col.max !== null && n > col.max) return { error: '«' + col.label + '»: не больше ' + col.max };
    return { value: n };
  }

  if (type === 'date') {
    let s = String(v).trim();
    // Метку времени «ГГГГ-ММ-ДДTчч:мм…» сводим к дате: модули часто передают nowIso().
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) s = s.slice(0, 10);
    if (!s) return col.required ? { error: '«' + col.label + '»: обязательная дата' } : { value: null };
    if (!isValidDate(s)) return { error: '«' + col.label + '»: дата в виде ГГГГ-ММ-ДД' };
    return { value: s };
  }

  if (type === 'enum') {
    const s = String(v).trim();
    if (!s) return col.required ? { error: '«' + col.label + '»: обязательное поле' } : { value: null };
    if (col.values && col.values.indexOf(s) < 0) return { error: '«' + col.label + '»: допустимо ' + col.values.join(', ') };
    return { value: s };
  }

  let s = String(v).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!s) return col.required ? { error: '«' + col.label + '»: обязательное поле' } : { value: null };
  const max = col.maxLen || LIMITS.maxCellLength;
  if (s.length > max) return { error: '«' + col.label + '»: не длиннее ' + max + ' символов' };
  return { value: s };
}

function normalizeValue(col, raw) {
  const r = normOne(col, raw);
  if (r.error) throw new InputError([r.error]);
  return r.value;
}

function validateRecord(def, rec) {
  const errors = [];
  const out = {};
  for (let i = 0; i < def.columns.length; i++) {
    const c = def.columns[i];
    const r = normOne(c, rec ? rec[c.name] : '');
    out[c.name] = r.error ? null : r.value;
    if (r.error) errors.push(r.error);
  }
  return { ok: errors.length === 0, errors: errors, value: out };
}

function defineTable(spec) {
  if (!spec || typeof spec !== 'object') throw new InputError(['Нет описания таблицы']);
  const errors = [];
  const name = String(spec.name || '').trim();
  if (!/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(name)) {
    errors.push('Имя таблицы: строчные латинские буквы, точка между частями, например people.contacts');
  } else if (TABLES.has(name)) {
    errors.push('Таблица «' + name + '» уже объявлена');
  }
  const folder = String(spec.folder || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
  if (!folder) errors.push('Не указана папка таблицы');

  const rawCols = Array.isArray(spec.columns) ? spec.columns : [];
  if (!rawCols.length) errors.push('Нет столбцов');
  if (rawCols.length > LIMITS.maxColumns) errors.push('Столбцов больше ' + LIMITS.maxColumns);

  const cols = [];
  const seen = {};
  for (let i = 0; i < rawCols.length; i++) {
    const rc = rawCols[i] || {};
    const cn = String(rc.name || '').trim();
    if (!/^[a-z][a-z0-9_]{0,31}$/.test(cn)) {
      errors.push('Имя столбца «' + cn + '»: строчные латинские буквы, цифры и подчёркивание, до 32 символов');
      continue;
    }
    if (cn === 'id' || cn === 'v') { errors.push('Имя столбца «' + cn + '» занято системой'); continue; }
    if (seen[cn]) { errors.push('Столбец «' + cn + '» повторяется'); continue; }
    seen[cn] = 1;
    const type = String(rc.type || '').trim();
    if (!COLUMN_TYPES[type]) { errors.push('Столбец «' + cn + '»: неизвестный тип «' + type + '»'); continue; }
    const col = {
      name: cn,
      type: type,
      label: String(rc.label || cn),
      required: !!rc.required,
      maxLen: rc.maxLen ? Math.floor(Number(rc.maxLen)) : (type === 'str' || type === 'ref' ? 200 : 0),
      min: (rc.min === undefined || rc.min === null) ? null : Number(rc.min),
      max: (rc.max === undefined || rc.max === null) ? null : Number(rc.max),
      decimals: rc.decimals ? Math.floor(Number(rc.decimals)) : 0,
      values: Array.isArray(rc.values) ? rc.values.map(String) : null,
      unit: String(rc.unit || ''),
      ref: String(rc.ref || '')
    };
    if (!isFinite(col.maxLen) || col.maxLen <= 0) col.maxLen = 200;
    if (col.maxLen > LIMITS.maxCellLength) col.maxLen = LIMITS.maxCellLength;
    if (type === 'enum' && (!col.values || !col.values.length)) {
      errors.push('Столбец «' + cn + '»: нужен список допустимых значений');
    }
    cols.push(col);
  }

  const version = spec.version === undefined ? 1 : Math.floor(Number(spec.version));
  if (!isFinite(version) || version < 1) errors.push('Версия схемы: целое от 1');

  const history = (spec.history && typeof spec.history === 'object') ? spec.history : {};
  for (const k in history) {
    if (!Object.prototype.hasOwnProperty.call(history, k)) continue;
    const kv = Number(k);
    if (!isFinite(kv) || kv < 1 || kv >= version) {
      errors.push('История схемы: версия ' + k + ' должна быть меньше текущей ' + version);
    }
  }

  const migrations = (spec.migrations && typeof spec.migrations === 'object') ? spec.migrations : {};
  for (const k in migrations) {
    if (!Object.prototype.hasOwnProperty.call(migrations, k)) continue;
    if (typeof migrations[k] !== 'function') errors.push('Переход версии ' + k + ': нужна функция');
  }

  if (errors.length) throw new InputError(errors);

  // Файл таблицы — «папка/год.md», поэтому две таблицы в одной папке перезаписывали друг друга
  // (шаблоны тренировок, типы связей, связи знаний, коды словарей). Вторая и следующие таблицы
  // получают свою подпапку; старый общий файл остаётся как legacyFolder для переноса данных.
  let ownFolder = folder;
  let legacyFolder = '';
  if (Array.from(TABLES.values()).some(function (d) { return d.folder === folder; })) {
    const sub = String(SUBFOLDER_NAMES[name] || spec.title || name.split('.')[1] || name).replace(/[\\/:*?"<>|#^\[\]]/g, ' ').trim() || name;
    ownFolder = folder + '/' + sub;
    legacyFolder = folder;
  }
  const def = {
    name: name,
    title: String(spec.title || name),
    folder: ownFolder,
    legacyFolder: legacyFolder,
    columns: cols,
    version: version,
    history: history,
    migrations: migrations,
    idPrefix: String(spec.idPrefix || 'r')
  };
  TABLES.set(name, def);
  return def;
}

// Имя таблицы из заголовка файла (kairos_table: …) или '' если его нет.
function tableNameIn(text) {
  const m = /^kairos_table:\s*([a-z0-9_.]+)\s*$/m.exec(String(text || '').slice(0, 600));
  return m ? m[1] : '';
}

async function rescueForeign(text, owner, year) {
  try {
    const d = TABLES.get(owner);
    if (!d || !vaultAdapter) return;
    const target = d.folder + '/' + year + '.md';
    if (await vaultAdapter.exists(target)) return;
    await ensureFolder(vaultAdapter, d.folder);
    await vaultAdapter.write(target, text);
  } catch (e) { console.warn('[Kairos/storage] перенос ' + owner, e); }
}

// Понятные имена подпапок для таблиц, которые раньше делили папку с другой таблицей.
const SUBFOLDER_NAMES = {
  'training.routine_items': 'Упражнения шаблонов',
  'people.kindlinks': 'Привязки к людям',
  'knowledge.topic_attrs': 'Темы и направления',
  'dict.langcodes': 'Языки',
  'dict.word_extra': 'Транскрипции'
};

function getDef(name) {
  return TABLES.get(String(name)) || null;
}

function dropTable(name) {
  return TABLES.delete(String(name));
}

function entities() {
  const list = [];
  TABLES.forEach(function (d, k) { list.push(k); });
  return list;
}

// ---------- годовая таблица ----------

class YearTable {
  constructor(def, year) {
    this.def = def;
    this.name = def.name;
    this.year = year;
    this.folder = def.folder;
    this.path = def.folder + '/' + year + '.md';
    this.records = [];
    this.index = new Map();
    this.dirty = false;
    this.timer = null;
    this.queue = Promise.resolve();
    this.lastText = null;
    this.lastError = '';
    this.loadError = '';
    this.readOnly = false;
    this.loaded = false;
    this.migrated = false;
    this.externalConflicts = 0;
  }

  parse(text) {
    const lines = String(text === null || text === undefined ? '' : text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const meta = {};
    let i = 0;
    if (lines.length && lines[0].trim() === '---') {
      i = 1;
      while (i < lines.length && lines[i].trim() !== '---') {
        const ln = lines[i];
        const p = ln.indexOf(':');
        if (p > 0) meta[ln.slice(0, p).trim()] = ln.slice(p + 1).trim();
        i++;
      }
      i++;
    }

    let headerIdx = -1;
    for (let j = i; j < lines.length; j++) {
      const s = lines[j].trim();
      if (!s) continue;
      if (s.charAt(0) === '|') { headerIdx = j; break; }
    }
    if (headerIdx < 0) return { ok: true, records: [], meta: meta };

    const head = splitRow(lines[headerIdx]).map(unesc);
    if (!head.length || head[0] !== 'id') return { ok: false, error: 'в первой колонке таблицы нет столбца id', meta: meta };

    const known = {};
    for (let c = 0; c < this.def.columns.length; c++) known[this.def.columns[c].name] = this.def.columns[c];
    const plan = [];
    for (let k = 0; k < head.length; k++) plan.push(k === 0 ? null : (known[head[k]] || null));

    const records = [];
    const seen = new Set();
    for (let j = headerIdx + 1; j < lines.length; j++) {
      const raw = lines[j].trim();
      if (!raw || raw.charAt(0) !== '|') continue;
      if (/^\|[\s\-:|]+\|?$/.test(raw)) continue;
      const cells = splitRow(raw);
      const id = unesc(cells[0] || '').trim();
      if (!id) continue;
      if (seen.has(id)) return { ok: false, error: 'повторяющийся id ' + id, meta: meta };
      seen.add(id);
      const rec = { id: id };
      for (let c = 0; c < this.def.columns.length; c++) rec[this.def.columns[c].name] = null;
      for (let k = 1; k < cells.length && k < plan.length; k++) {
        const col = plan[k];
        if (!col) continue;
        const r = normOne(col, unesc(cells[k]));
        rec[col.name] = r.error ? null : r.value;
      }
      records.push(rec);
    }
    return { ok: true, records: records, meta: meta };
  }

  serialize() {
    const cols = this.def.columns;
    const out = [];
    out.push('---');
    out.push('kairos_table: ' + this.name);
    out.push('kairos_year: ' + this.year);
    out.push('kairos_schema: ' + SCHEMA_VERSION);
    out.push('kairos_version: ' + this.def.version);
    out.push('kairos_count: ' + this.records.length);
    out.push('kairos_updated: ' + fmtStamp(new Date()));
    out.push('---');
    out.push('');
    const head = ['id'];
    for (let i = 0; i < cols.length; i++) head.push(cols[i].name);
    out.push('| ' + head.join(' | ') + ' |');
    const sep = [];
    for (let i = 0; i < head.length; i++) sep.push('---');
    out.push('|' + sep.join('|') + '|');
    for (let r = 0; r < this.records.length; r++) {
      const rec = this.records[r];
      const cells = [esc(rec.id)];
      for (let i = 0; i < cols.length; i++) cells.push(esc(cellText(rec[cols[i].name])));
      out.push('| ' + cells.join(' | ') + ' |');
    }
    out.push('');
    return out.join('\n');
  }

  async load() {
    this.records = [];
    this.index = new Map();
    this.loaded = true;
    this.readOnly = false;
    this.loadError = '';
    this.migrated = false;
    if (!vaultAdapter) {
      this.readOnly = true;
      this.loadError = 'Нет доступа к файлам хранилища';
      return;
    }
    let text = null;
    let fromLegacy = false;
    try {
      if (await vaultAdapter.exists(this.path)) text = await vaultAdapter.read(this.path);
      // Перенос из старого общего файла: забираем, только если он записан именно этой таблицей.
      if (text === null && this.def.legacyFolder) {
        const old = this.def.legacyFolder + '/' + this.year + '.md';
        if (await vaultAdapter.exists(old)) {
          const oldText = await vaultAdapter.read(old);
          if (tableNameIn(oldText) === this.def.name) { text = oldText; fromLegacy = true; }
        }
      }
    } catch (e) {
      this.readOnly = true;
      this.loadError = 'Не удалось прочитать файл: ' + (e && e.message ? e.message : String(e));
      return;
    }
    // Файл записан другой таблицей (последствие общей папки): не читаем его как свой,
    // а переносим владельцу в его собственную папку, если там ещё пусто.
    const owner = text ? tableNameIn(text) : '';
    if (text && owner && owner !== this.def.name) {
      await rescueForeign(text, owner, this.year);
      text = null;
    }
    if (text === null || text === '') { this.lastText = text; return; }
    this.lastText = fromLegacy ? null : text;
    if (fromLegacy) this.dirty = true;
    const parsed = this.parse(text);
    if (!parsed.ok) {
      this.readOnly = true;
      this.loadError = 'Файл не разобран: ' + parsed.error;
      return;
    }
    let records = parsed.records;
    const stored = (parsed.meta && parsed.meta.kairos_version) ? Math.floor(Number(parsed.meta.kairos_version)) : 0;
    if (stored > 0 && stored < this.def.version) {
      for (let v = stored + 1; v <= this.def.version; v++) {
        const fn = this.def.migrations[v];
        if (typeof fn !== 'function') continue;
        const next = [];
        for (let i = 0; i < records.length; i++) {
          let r = null;
          try { r = fn(cloneRecord(records[i])); } catch (e) { r = null; }
          next.push(r && r.id ? r : records[i]);
        }
        records = next;
      }
      const fixed = [];
      for (let i = 0; i < records.length; i++) {
        const chk = validateRecord(this.def, records[i]);
        const out = { id: records[i].id };
        for (let c = 0; c < this.def.columns.length; c++) out[this.def.columns[c].name] = chk.value[this.def.columns[c].name];
        fixed.push(out);
      }
      records = fixed;
      this.migrated = true;
    }
    for (let i = 0; i < records.length; i++) {
      this.records.push(records[i]);
      this.index.set(records[i].id, records[i]);
    }
    if (this.migrated) this.dirty = true;
  }

  newId() {
    for (let i = 0; i < 50; i++) {
      const id = uid(this.def.idPrefix || 'r');
      if (!this.index.has(id)) return id;
    }
    throw new InputError(['Не удалось создать уникальный идентификатор']);
  }

  add(raw) {
    if (this.readOnly) throw new InputError([this.loadError || 'Файл таблицы открыт только для чтения']);
    if (this.records.length >= LIMITS.maxRecordsPerYear) {
      throw new InputError(['Записей больше ' + LIMITS.maxRecordsPerYear + ' за год']);
    }
    const draft = {};
    for (let i = 0; i < this.def.columns.length; i++) {
      const c = this.def.columns[i];
      draft[c.name] = raw ? raw[c.name] : undefined;
    }
    const check = validateRecord(this.def, draft);
    if (!check.ok) throw new InputError(check.errors);
    const id = (raw && raw.id) ? String(raw.id).trim() : this.newId();
    if (!id) throw new InputError(['Не удалось создать идентификатор']);
    if (this.index.has(id)) throw new InputError(['Запись с таким id уже есть']);
    const rec = { id: id };
    for (let i = 0; i < this.def.columns.length; i++) rec[this.def.columns[i].name] = check.value[this.def.columns[i].name];
    this.records.push(rec);
    this.index.set(id, rec);
    this.markDirty();
    return cloneRecord(rec);
  }

  update(id, patch) {
    if (this.readOnly) throw new InputError([this.loadError || 'Файл таблицы открыт только для чтения']);
    const sid = String(id);
    const cur = this.index.get(sid);
    if (!cur) throw new InputError(['Запись не найдена']);
    const merged = { id: sid };
    for (let i = 0; i < this.def.columns.length; i++) {
      const c = this.def.columns[i];
      merged[c.name] = (patch && Object.prototype.hasOwnProperty.call(patch, c.name)) ? patch[c.name] : cur[c.name];
    }
    const check = validateRecord(this.def, merged);
    if (!check.ok) throw new InputError(check.errors);
    for (let i = 0; i < this.def.columns.length; i++) {
      const c = this.def.columns[i];
      cur[c.name] = check.value[c.name];
    }
    this.markDirty();
    return cloneRecord(cur);
  }

  remove(id) {
    if (this.readOnly) throw new InputError([this.loadError || 'Файл таблицы открыт только для чтения']);
    const sid = String(id);
    const cur = this.index.get(sid);
    if (!cur) return false;
    const at = this.records.indexOf(cur);
    if (at >= 0) this.records.splice(at, 1);
    this.index.delete(sid);
    this.markDirty();
    return true;
  }

  get(id) {
    const rec = this.index.get(String(id));
    return rec ? cloneRecord(rec) : null;
  }

  all() {
    const out = [];
    for (let i = 0; i < this.records.length; i++) out.push(cloneRecord(this.records[i]));
    return out;
  }

  count() {
    return this.records.length;
  }

  markDirty() {
    this.dirty = true;
    this.scheduleFlush();
  }

  scheduleFlush() {
    const self = this;
    if (!vaultAdapter || this.readOnly) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(function () {
      self.timer = null;
      self.flush().catch(function (e) { console.error('[Kairos OS] storage timer', e); });
    }, FLUSH_DELAY_MS);
  }

  flush() {
    const self = this;
    if (!vaultAdapter || this.readOnly) return Promise.resolve();
    if (!this.dirty) return this.queue.then(function () { return undefined; });
    this.dirty = false;
    const text = this.serialize();
    this.queue = this.queue.then(function () {
      return self.writeNow(text);
    }).catch(function (e) {
      self.dirty = true;
      self.lastError = e && e.message ? e.message : String(e);
      console.error('[Kairos OS] storage flush ' + self.path, e);
    });
    return this.queue;
  }

  async writeNow(text) {
    const adapter = vaultAdapter;
    if (!adapter) throw new Error('Нет доступа к файлам хранилища');
    await ensureFolder(adapter, this.folder);
    let cur = null;
    try {
      if (await adapter.exists(this.path)) cur = await adapter.read(this.path);
    } catch (e) {
      cur = null;
    }
    if (cur !== null && this.lastText !== null && cur !== this.lastText) {
      try { await this.saveCopy(cur); } catch (e) { /* снимок не критичен */ }
      this.externalConflicts++;
    }
    await adapter.write(this.path, text);
    this.lastText = text;
  }

  async saveCopy(text) {
    const adapter = vaultAdapter;
    if (!adapter) return null;
    await ensureFolder(adapter, SNAPSHOT_DIR);
    const p = SNAPSHOT_DIR + '/' + safeName(this.name) + '-' + this.year + '-конфликт-' + fileStamp(new Date()) + '.md';
    await adapter.write(p, text);
    return p;
  }

  async snapshot() {
    const adapter = vaultAdapter;
    if (!adapter) throw new Error('Нет доступа к файлам хранилища');
    await ensureFolder(adapter, SNAPSHOT_DIR);
    const p = snapshotFile(this.name, this.year);
    await adapter.write(p, this.serialize());
    await trimSnapshots(adapter, this.name, this.year);
    return p;
  }
}

function keyOf(name, year) { return String(name) + '@' + year; }

async function openTable(name, year) {
  const def = getDef(name);
  if (!def) throw new InputError(['Таблица «' + name + '» не объявлена']);
  const y = normalizeYear(year);
  const k = keyOf(name, y);
  const ex = openTables.get(k);
  if (ex) return ex;
  const t = new YearTable(def, y);
  await t.load();
  openTables.set(k, t);
  if (t.dirty && !t.readOnly) t.scheduleFlush();
  return t;
}

async function closeTable(name, year) {
  const y = normalizeYear(year);
  const k = keyOf(name, y);
  const t = openTables.get(k);
  if (!t) return false;
  if (t.timer) { clearTimeout(t.timer); t.timer = null; }
  await t.flush();
  openTables.delete(k);
  return true;
}

async function flushAll() {
  const list = [];
  openTables.forEach(function (t) { list.push(t); });
  for (let i = 0; i < list.length; i++) {
    if (list[i].timer) { clearTimeout(list[i].timer); list[i].timer = null; }
    await list[i].flush();
  }
  return list.length;
}

async function listYears(name) {
  const def = getDef(name);
  if (!def || !vaultAdapter) return [];
  let exists = false;
  try { exists = await vaultAdapter.exists(def.folder); } catch (e) { exists = false; }
  if (!exists) return [];
  let listing = null;
  try { listing = await vaultAdapter.list(def.folder); } catch (e) { return []; }
  const files = (listing && listing.files) ? listing.files : [];
  const years = [];
  for (let i = 0; i < files.length; i++) {
    const base = String(files[i]).split('/').pop();
    const m = /^(\d{4})\.md$/.exec(base);
    if (m) years.push(Number(m[1]));
  }
  years.sort(function (a, b) { return b - a; });
  return years;
}

function snapshotFile(name, year) {
  return SNAPSHOT_DIR + '/' + safeName(name) + '-' + normalizeYear(year) + '-' + fileStamp(new Date()) + '.md';
}

async function listSnapshots(name, year) {
  const adapter = vaultAdapter;
  if (!adapter) return [];
  let exists = false;
  try { exists = await adapter.exists(SNAPSHOT_DIR); } catch (e) { exists = false; }
  if (!exists) return [];
  let listing = null;
  try { listing = await adapter.list(SNAPSHOT_DIR); } catch (e) { return []; }
  const files = (listing && listing.files) ? listing.files : [];
  const prefix = safeName(name) + '-' + normalizeYear(year) + '-';
  const out = [];
  for (let i = 0; i < files.length; i++) {
    const path = String(files[i]);
    const base = path.split('/').pop();
    if (base.indexOf(prefix) !== 0) continue;
    let size = 0, mtime = 0;
    try {
      const st = await adapter.stat(path);
      if (st) { size = st.size || 0; mtime = st.mtime || 0; }
    } catch (e) { /* нет данных о файле */ }
    out.push({ path: path, name: base, size: size, mtime: mtime });
  }
  out.sort(function (a, b) { return b.name < a.name ? -1 : (b.name > a.name ? 1 : 0); });
  return out;
}

async function trimSnapshots(adapter, name, year) {
  const list = await listSnapshots(name, year);
  for (let i = SNAPSHOT_KEEP; i < list.length; i++) {
    try { await adapter.remove(list[i].path); } catch (e) { /* уже удалён */ }
  }
  return list.length;
}

async function restoreSnapshot(snapshotPath, name, year) {
  const def = getDef(name);
  if (!def) throw new InputError(['Таблица «' + name + '» не объявлена']);
  if (!vaultAdapter) throw new Error('Нет доступа к файлам хранилища');
  const y = normalizeYear(year);
  const t = await openTable(name, y);
  const text = await vaultAdapter.read(snapshotPath);
  const parsed = t.parse(text);
  if (!parsed.ok) throw new InputError(['Снимок повреждён: ' + parsed.error]);
  t.records = parsed.records;
  t.index = new Map();
  for (let i = 0; i < t.records.length; i++) t.index.set(t.records[i].id, t.records[i]);
  t.readOnly = false;
  t.loadError = '';
  t.markDirty();
  await t.flush();
  return t.records.length;
}

async function checkIntegrity() {
  const problems = [];
  const names = entities();
  let files = 0;
  let records = 0;
  for (let i = 0; i < names.length; i++) {
    const def = getDef(names[i]);
    let years = [];
    try { years = await listYears(names[i]); } catch (e) { years = []; }
    for (let y = 0; y < years.length; y++) {
      files++;
      const t = new YearTable(def, years[y]);
      try { await t.load(); } catch (e) {
        problems.push(def.name + ' ' + years[y] + ': ' + (e && e.message ? e.message : String(e)));
        continue;
      }
      if (t.loadError) { problems.push(def.name + ' ' + years[y] + ': ' + t.loadError); continue; }
      const seen = new Set();
      for (let r = 0; r < t.records.length; r++) {
        const rec = t.records[r];
        records++;
        if (!rec.id) { problems.push(def.name + ' ' + years[y] + ': запись без id'); continue; }
        if (seen.has(rec.id)) problems.push(def.name + ' ' + years[y] + ': повторяющийся id ' + rec.id);
        seen.add(rec.id);
        const chk = validateRecord(def, rec);
        if (!chk.ok) problems.push(def.name + ' ' + years[y] + ' · ' + rec.id + ': ' + chk.errors.join('; '));
        for (let c = 0; c < def.columns.length; c++) {
          const col = def.columns[c];
          if (col.type !== 'ref') continue;
          const v = rec[col.name];
          if (!v) continue;
          if (col.ref && !TABLES.has(col.ref)) {
            problems.push(def.name + ' ' + years[y] + ' · ' + rec.id + ': ссылка на неизвестную таблицу «' + col.ref + '»');
          }
        }
      }
    }
  }
  return { ok: problems.length === 0, problems: problems, tables: names.length, files: files, records: records };
}

function stats() {
  let records = 0;
  let dirty = 0;
  openTables.forEach(function (t) {
    records += t.records.length;
    if (t.dirty) dirty++;
  });
  return { tables: TABLES.size, open: openTables.size, records: records, dirty: dirty, snapshots: SNAPSHOT_DIR, schema: SCHEMA_VERSION };
}

// ---------- самотест ----------

const TEST_FOLDER = '00 Система/Кэш/Самотест хранилища';
const TEST_YEAR = 2999;

function testColumns() {
  return [
    { name: 'title', type: 'str', label: 'Название', maxLen: 40, required: true },
    { name: 'count', type: 'int', label: 'Количество', min: 0, max: 999 },
    { name: 'flag', type: 'bool', label: 'Признак' },
    { name: 'day', type: 'date', label: 'Дата' },
    { name: 'kind', type: 'enum', label: 'Вид', values: ['a', 'b'] },
    { name: 'link', type: 'ref', label: 'Связь', ref: 'selftest.b' },
    { name: 'note', type: 'str', label: 'Заметка', maxLen: 200 }
  ];
}

async function selfTest() {
  const results = [];

  async function check(name, fn) {
    try {
      const r = await fn();
      if (r === true || r === undefined) results.push({ name: name, ok: true, detail: '' });
      else if (r && r.ok) results.push({ name: name, ok: true, detail: r.detail || '' });
      else results.push({ name: name, ok: false, detail: (r && r.detail) ? r.detail : String(r) });
    } catch (e) {
      results.push({ name: name, ok: false, detail: 'исключение: ' + (e && e.message ? e.message : String(e)) });
    }
  }

  await check('Объявление таблицы и получение схемы', async function () {
    defineTable({
      name: 'selftest.a',
      title: 'Самотест',
      folder: TEST_FOLDER,
      columns: testColumns(),
      version: 2,
      history: { 1: [{ name: 'title', type: 'str', label: 'Название', maxLen: 40, required: true }] },
      migrations: { 2: function (r) { if (!r.kind) r.kind = 'a'; return r; } }
    });
    const d = getDef('selftest.a');
    const ok = !!d && d.columns.length === 7 && d.version === 2 && entities().indexOf('selftest.a') >= 0;
    return { ok: ok, detail: 'столбцов: ' + (d ? d.columns.length : 0) + ', версия схемы: ' + (d ? d.version : 0) };
  });

  await check('Повторное имя таблицы отклоняется', async function () {
    let err = null;
    try { defineTable({ name: 'selftest.a', folder: TEST_FOLDER, columns: testColumns() }); } catch (e) { err = e; }
    return { ok: !!err && err.isInputError === true, detail: err ? 'дубль отклонён' : 'дубль принят' };
  });

  await check('Запрещены столбцы id и v', async function () {
    const bad = [];
    for (const nm of ['id', 'v']) {
      try { defineTable({ name: 'selftest.z', folder: TEST_FOLDER, columns: [{ name: nm, type: 'str' }] }); }
      catch (e) { bad.push(nm); }
    }
    dropTable('selftest.z');
    return { ok: bad.length === 2, detail: bad.length === 2 ? 'оба отклонены' : 'пропущено: ' + (2 - bad.length) };
  });

  await check('Неизвестный тип столбца отклоняется', async function () {
    let err = null;
    try { defineTable({ name: 'selftest.z', folder: TEST_FOLDER, columns: [{ name: 'x', type: 'money' }] }); } catch (e) { err = e; }
    dropTable('selftest.z');
    return { ok: !!err, detail: err ? 'тип money отклонён' : 'неизвестный тип принят' };
  });

  await check('Экранирование вертикальной черты и перевода строки', async function () {
    const src = 'до|после\nвторая';
    const back = unesc(esc(src));
    return { ok: back === src, detail: back === src ? 'круг замкнут' : 'получено другое значение' };
  });

  await check('Экранирование обратного слэша и смешанных символов', async function () {
    const list = ['\\', 'a\\|b', 'x\n|y', '\\\\n', '|', '\n', 'обычный текст', 'труба | и слэш \\ рядом'];
    const bad = list.filter(function (s) { return unesc(esc(s)) !== s; });
    return { ok: bad.length === 0, detail: bad.length ? 'не прошли: ' + bad.length : 'проверено строк: ' + list.length };
  });

  await check('Строка: обрезка пробелов и лимит длины', async function () {
    const col = getDef('selftest.a').columns[0];
    const v = normalizeValue(col, '  Привет  ');
    let long = null;
    try { normalizeValue(col, new Array(60).join('я')); } catch (e) { long = e; }
    return { ok: v === 'Привет' && !!long, detail: 'обрезка работает, длинная строка ' + (long ? 'отклонена' : 'принята') };
  });

  await check('Целое: границы и нецелые значения', async function () {
    const col = getDef('selftest.a').columns[1];
    const okIn = normalizeValue(col, '42') === 42;
    let badLow = null;
    let badFrac = null;
    try { normalizeValue(col, -1); } catch (e) { badLow = e; }
    try { normalizeValue(col, 3.5); } catch (e) { badFrac = e; }
    return { ok: okIn && !!badLow && !!badFrac, detail: '42 принято, −1 и 3,5 отклонены' };
  });

  await check('Логическое: 1/0 и true/false', async function () {
    const col = getDef('selftest.a').columns[2];
    const a = normalizeValue(col, true) === 1;
    const b = normalizeValue(col, '0') === 0;
    const c = normalizeValue(col, '') === 0;
    return { ok: a && b && c, detail: 'true→1, «0»→0, пусто→0' };
  });

  await check('Дата: корректная и некорректная', async function () {
    const col = getDef('selftest.a').columns[3];
    const good = normalizeValue(col, '2026-02-28') === '2026-02-28';
    let bad = null;
    try { normalizeValue(col, '2026-02-30'); } catch (e) { bad = e; }
    const leap = isValidDate('2024-02-29') && !isValidDate('2026-02-29');
    return { ok: good && !!bad && leap, detail: '2026-02-28 принята, 2026-02-30 и 2026-02-29 отклонены' };
  });

  await check('Список: допустимое и недопустимое значение', async function () {
    const col = getDef('selftest.a').columns[4];
    const good = normalizeValue(col, 'b') === 'b';
    let bad = null;
    try { normalizeValue(col, 'c'); } catch (e) { bad = e; }
    return { ok: good && !!bad, detail: '«b» принято, «c» отклонено' };
  });

  await check('Ссылка: пустое и заполненное значение', async function () {
    const def = getDef('selftest.a');
    const r1 = validateRecord(def, { title: 'Тест', kind: 'a' });
    const r2 = validateRecord(def, { title: 'Тест', kind: 'a', link: 'selftest.b:1' });
    return { ok: r1.ok && r2.ok && r2.value.link === 'selftest.b:1', detail: 'пустая ссылка допустима, значение сохраняется' };
  });

  await check('Проверка записи собирает несколько ошибок сразу', async function () {
    const def = getDef('selftest.a');
    const r = validateRecord(def, { title: '', count: 5000, day: '31.12.2026', kind: 'zzz' });
    const err = new InputError(r.errors);
    return { ok: !r.ok && r.errors.length === 4 && err.errors.length === 4, detail: 'ошибок собрано: ' + r.errors.length };
  });

  await check('Добавление, изменение, удаление и подсчёт', async function () {
    const t = await openTable('selftest.a', TEST_YEAR);
    const a = t.add({ title: 'Первая', count: 5, kind: 'a', day: '2026-03-01' });
    const b = t.add({ title: 'Вторая', count: 6, kind: 'b' });
    const before = t.count();
    t.update(a.id, { title: 'Первая (изм.)', count: 7 });
    const after = t.get(a.id);
    const removed = t.remove(b.id);
    const ok = before === 2 && removed === true && t.count() === 1 && after.title === 'Первая (изм.)' && after.count === 7;
    return { ok: ok, detail: 'записей было ' + before + ', осталось ' + t.count() };
  });

  await check('Уникальные идентификаторы при добавлении', async function () {
    const t = await openTable('selftest.a', TEST_YEAR);
    const seen = {};
    let dup = 0;
    for (let i = 0; i < 30; i++) {
      const r = t.add({ title: 'Пакет ' + i, kind: 'a' });
      if (seen[r.id]) dup++;
      seen[r.id] = 1;
    }
    const list = t.all();
    for (let i = 0; i < list.length; i++) {
      if (String(list[i].title).indexOf('Пакет ') === 0) t.remove(list[i].id);
    }
    return { ok: Object.keys(seen).length === 30 && dup === 0, detail: 'создано ' + Object.keys(seen).length + ' уникальных id' };
  });

  await check('Сериализация и разбор: полный круг со спецсимволами', async function () {
    const t = await openTable('selftest.a', TEST_YEAR);
    const rec = t.add({
      title: 'Труба | черта',
      count: 3,
      flag: 1,
      day: '2026-12-31',
      kind: 'b',
      link: 'selftest.b:1',
      note: 'первая строка\nвторая | с чертой и \\ слэшем'
    });
    const text = t.serialize();
    const parsed = t.parse(text);
    let back = null;
    for (let i = 0; i < parsed.records.length; i++) {
      if (parsed.records[i].id === rec.id) back = parsed.records[i];
    }
    const ok = !!back && back.title === 'Труба | черта' && back.note === 'первая строка\nвторая | с чертой и \\ слэшем' && back.flag === 1 && back.count === 3;
    t.remove(rec.id);
    return { ok: ok, detail: back ? 'значения совпали' : 'запись не найдена в разборе' };
  });

  await check('Запись и чтение файла: данные переживают повторное открытие', async function () {
    const t = await openTable('selftest.a', TEST_YEAR);
    t.add({ title: 'Постоянная', count: 11, kind: 'a', day: '2026-05-05' });
    await t.flush();
    let exists = false;
    try { exists = await vaultAdapter.exists(t.path); } catch (e) { exists = false; }
    const years = await listYears('selftest.a');
    await closeTable('selftest.a', TEST_YEAR);
    const t2 = await openTable('selftest.a', TEST_YEAR);
    const list = t2.all();
    let found = null;
    for (let i = 0; i < list.length; i++) if (list[i].title === 'Постоянная') found = list[i];
    const ok = exists && years.indexOf(TEST_YEAR) >= 0 && !!found && found.count === 11;
    return {
      ok: ok,
      detail: 'файл ' + (exists ? 'есть' : 'нет') + ', год в списке ' + (years.indexOf(TEST_YEAR) >= 0 ? 'есть' : 'нет') + ', запись ' + (found ? 'найдена' : 'нет')
    };
  });

  await check('Внешнее изменение файла: создаётся снимок', async function () {
    const t = await openTable('selftest.a', TEST_YEAR);
    const before = (await listSnapshots('selftest.a', TEST_YEAR)).length;
    const cur = await vaultAdapter.read(t.path);
    await vaultAdapter.write(t.path, cur + '\n| вручную |  |  |  |  |  |  |\n');
    t.add({ title: 'После правки', count: 1, kind: 'a' });
    await t.flush();
    const snaps = await listSnapshots('selftest.a', TEST_YEAR);
    const ok = snaps.length > before && t.externalConflicts >= 1;
    for (let i = 0; i < snaps.length; i++) {
      try { await vaultAdapter.remove(snaps[i].path); } catch (e) { /* уже удалён */ }
    }
    return { ok: ok, detail: 'снимков: ' + snaps.length + ', конфликтов: ' + t.externalConflicts };
  });

  try { await closeTable('selftest.a', TEST_YEAR); } catch (e) { /* уже закрыта */ }
  try { await closeTable('selftest.b', TEST_YEAR); } catch (e) { /* уже закрыта */ }
  try {
    if (vaultAdapter && await vaultAdapter.exists(TEST_FOLDER)) await vaultAdapter.rmdir(TEST_FOLDER, true);
  } catch (e) { /* папка уже удалена */ }
  dropTable('selftest.a');
  dropTable('selftest.b');
  return results;
}

function formatTestReport(res) {
  const lines = [];
  lines.push('Kairos OS — самотест хранилища');
  lines.push('Дата: ' + new Date().toLocaleString('ru-RU'));
  lines.push('Плагин: ' + (pluginVersion || '—'));
  lines.push('Схема хранения: ' + SCHEMA_VERSION);
  lines.push('Хранилище: ' + (vaultRoot || '—'));
  lines.push('');
  for (let i = 0; i < res.length; i++) {
    const r = res[i];
    lines.push((r.ok ? '[OK]     ' : '[ОШИБКА] ') + (i + 1) + '. ' + r.name + (r.detail ? ' — ' + r.detail : ''));
  }
  let passed = 0;
  for (let i = 0; i < res.length; i++) if (res[i].ok) passed++;
  lines.push('');
  lines.push('Пройдено проверок: ' + passed + ' из ' + res.length);
  lines.push('');
  lines.push('Снимки и копии перед перезаписью: ' + SNAPSHOT_DIR);
  lines.push('Задержка записи: ' + FLUSH_DELAY_MS + ' мс, снимков на таблицу хранится: ' + SNAPSHOT_KEEP);
  return lines.join('\n');
}

async function openReport(plugin) {
  const res = await selfTest();
  const text = formatTestReport(res);
  const M = resolveM(plugin || pluginRef);
  const ui = M.ui;
  if (ui && typeof ui.openModal === 'function' && typeof ui.h === 'function') {
    ui.openModal({
      title: 'Самотест хранилища',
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

async function showIntegrity(plugin) {
  const res = await checkIntegrity();
  const lines = [];
  lines.push('Kairos OS — проверка целостности');
  lines.push('Дата: ' + new Date().toLocaleString('ru-RU'));
  lines.push('');
  lines.push('Таблиц объявлено: ' + res.tables);
  lines.push('Файлов проверено: ' + res.files);
  lines.push('Записей прочитано: ' + res.records);
  lines.push('');
  if (res.ok) {
    lines.push('Проблем не найдено.');
  } else {
    lines.push('Проблем: ' + res.problems.length);
    const lim = Math.min(res.problems.length, 200);
    for (let i = 0; i < lim; i++) lines.push('  • ' + res.problems[i]);
    if (res.problems.length > lim) lines.push('  … и ещё ' + (res.problems.length - lim));
  }
  if (res.tables === 0) {
    lines.push('');
    lines.push('На шаге 2 таблиц ещё нет: их объявят модули Цели, Привычки, Тело, Здоровье и Люди.');
  }
  const text = lines.join('\n');
  const M = resolveM(plugin || pluginRef);
  const ui = M.ui;
  if (ui && typeof ui.openModal === 'function' && typeof ui.h === 'function') {
    ui.openModal({
      title: 'Проверка целостности',
      width: 720,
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

// ---------- жизненный цикл ----------

function onBeforeUnload() {
  openTables.forEach(function (t) {
    if (t.timer) { clearTimeout(t.timer); t.timer = null; }
  });
}

async function init(plugin) {
  pluginRef = plugin;
  pluginVersion = (plugin && plugin.manifest && plugin.manifest.version) || '0.2.0';
  vaultAdapter = plugin && plugin.app && plugin.app.vault ? plugin.app.vault.adapter : null;
  try {
    vaultRoot = vaultAdapter && vaultAdapter.basePath ? vaultAdapter.basePath : '';
  } catch (e) {
    vaultRoot = '';
  }
  plugin.addCommand({
    id: 'storage-test',
    name: 'Самотест хранилища',
    callback: function () { openReport(plugin); }
  });
  plugin.addCommand({
    id: 'integrity-check',
    name: 'Проверить целостность',
    callback: function () { showIntegrity(plugin); }
  });
  try { window.addEventListener('beforeunload', onBeforeUnload); } catch (e) { /* без окна */ }
  return true;
}

function dispose() {
  try { window.removeEventListener('beforeunload', onBeforeUnload); } catch (e) { /* без окна */ }
  openTables.forEach(function (t) {
    if (t.timer) { clearTimeout(t.timer); t.timer = null; }
    if (t.dirty && !t.readOnly) {
      t.flush().catch(function () { /* при выгрузке ошибки не важны */ });
    }
  });
  pluginRef = null;
}

module.exports = {
  SCHEMA_VERSION: SCHEMA_VERSION,
  LIMITS: LIMITS,
  FLUSH_DELAY_MS: FLUSH_DELAY_MS,
  SNAPSHOT_KEEP: SNAPSHOT_KEEP,
  TICKS: TICKS,
  SNAPSHOT_DIR: SNAPSHOT_DIR,
  InputError: InputError,
  defineTable: defineTable,
  getDef: getDef,
  dropTable: dropTable,
  entities: entities,
  open: openTable,
  openTable: openTable,
  close: closeTable,
  closeTable: closeTable,
  listYears: listYears,
  flushAll: flushAll,
  snapshotFile: snapshotFile,
  listSnapshots: listSnapshots,
  restoreSnapshot: restoreSnapshot,
  ensureFolder: ensureFolder,
  validateRecord: validateRecord,
  normalizeValue: normalizeValue,
  esc: esc,
  unesc: unesc,
  uid: uid,
  isValidDate: isValidDate,
  checkIntegrity: checkIntegrity,
  selfTest: selfTest,
  openReport: openReport,
  showIntegrity: showIntegrity,
  copyText: copyText,
  stats: stats,
  init: init,
  dispose: dispose
};