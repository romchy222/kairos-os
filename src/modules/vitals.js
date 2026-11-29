/* Kairos OS · сон, пульс, давление, температура
   KAI-PATCH-121V
*/

'use strict';

const PATCH_LABEL = 'KAI-PATCH-121V';
const FOLDER_SLEEP = '58 Здоровье/Сон';
const FOLDER_PULSE = '58 Здоровье/Пульс';
const FOLDER_BP = '58 Здоровье/Давление';
const FOLDER_TEMP = '58 Здоровье/Температура';

const TABLE_SLEEP = 'health.sleep';
const TABLE_PULSE = 'health.pulse';
const TABLE_BP = 'health.bp';
const TABLE_TEMP = 'health.temperature';

const WEEK_WINDOW = 7;
const REMINDER_KEY = 'vitals';
const REMINDER_DEFAULT_TIME = '09:00';
const REMINDER_TICK_MS = 300000;
const REMINDER_FIRST_DELAY_MS = 20000;

const PULSE_CONTEXTS = ['morning', 'evening'];
const PULSE_CONTEXT_NAMES = { morning: 'Утро', evening: 'Вечер' };
const TEMP_METHODS = ['axillary', 'oral', 'ear', 'other'];
const TEMP_METHOD_NAMES = { axillary: 'Подмышка', oral: 'Рот', ear: 'Ухо', other: 'Другое' };

const SLEEP_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'bedtime', type: 'str', label: 'Засыпание', maxLen: 5 },
  { name: 'wake', type: 'str', label: 'Подъём', maxLen: 5 },
  { name: 'duration_min', type: 'int', label: 'Длительность, мин', min: 0, max: 1440 },
  { name: 'quality', type: 'int', label: 'Качество (0-100)', min: 0, max: 100 },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 300 },
  { name: 'created', type: 'date', label: 'Создано' }
];

const PULSE_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'time', type: 'str', label: 'Время', maxLen: 5 },
  { name: 'bpm', type: 'int', label: 'Пульс', min: 30, max: 250, required: true },
  { name: 'context', type: 'enum', label: 'Контекст', values: ['morning', 'evening'], required: true },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 200 },
  { name: 'created', type: 'date', label: 'Создано' }
];

const BP_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'time', type: 'str', label: 'Время', maxLen: 5 },
  { name: 'systolic', type: 'int', label: 'Систола', min: 60, max: 250, required: true },
  { name: 'diastolic', type: 'int', label: 'Диастола', min: 40, max: 160, required: true },
  { name: 'pulse', type: 'int', label: 'Пульс', min: 30, max: 250 },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 200 },
  { name: 'created', type: 'date', label: 'Создано' }
];

const TEMP_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'time', type: 'str', label: 'Время', maxLen: 5 },
  { name: 'value', type: 'int', label: 'Температура x10', min: 350, max: 420, required: true },
  { name: 'method', type: 'enum', label: 'Метод', values: ['axillary', 'oral', 'ear', 'other'] },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 200 },
  { name: 'created', type: 'date', label: 'Создано' }
];

let plugin = null;
let reminderTimer = null;
let reminderFirstTimer = null;
let commandsRegistered = false;
let settingsCache = null;

function mod(name) {
  if (!plugin || !plugin.pg || !plugin.pg.modules) return null;
  const m = plugin.pg.modules;
  if (m && typeof m.get === 'function') {
    const got = m.get(name);
    return got ? got : null;
  }
  const alt = m[name];
  return alt ? alt : null;
}

function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = (d.getMonth() + 1);
  const day = d.getDate();
  return y + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
}

function addDaysStr(dateStr, n) {
  const p = String(dateStr).split('-');
  const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  d.setDate(d.getDate() + n);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return y + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
}

function nowTimeHM() {
  const d = new Date();
  return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
}

function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function parseHM(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h < 0 || h > 23) return null;
  if (mi < 0 || mi > 59) return null;
  return h * 60 + mi;
}

function sleepDuration(bedtime, wake) {
  const b = parseHM(bedtime);
  const w = parseHM(wake);
  if (b === null || w === null) return null;
  let dur = w - b;
  if (dur <= 0) dur += 24 * 60;
  return dur;
}

function sleepDurationLabel(m) {
  if (m === null || m === undefined || m === '') return '—';
  const n = Math.round(Number(m));
  if (!isFinite(n) || n < 0) return '—';
  const h = Math.floor(n / 60);
  const mi = n % 60;
  if (h === 0) return mi + ' мин';
  if (mi === 0) return h + ' ч';
  return h + ' ч ' + mi + ' мин';
}

function sleepQualityLabel(q) {
  const n = Number(q);
  if (!isFinite(n) || q === '' || q === null || q === undefined) return '—';
  if (n >= 85) return 'Отличный';
  if (n >= 70) return 'Хороший';
  if (n >= 50) return 'Средний';
  return 'Плохой';
}

function bpCategory(systolic, diastolic) {
  const s = Number(systolic);
  const d = Number(diastolic);
  if (systolic === '' || diastolic === '' || !isFinite(s) || !isFinite(d)) {
    return { code: 'unknown', label: '—', tone: 'info' };
  }
  if (s >= 180 || d >= 120) return { code: 'crisis', label: 'Гипертонический криз', tone: 'bad' };
  if (s >= 140 || d >= 90) return { code: 'h2', label: 'Гипертония 2', tone: 'bad' };
  if (s >= 130 || d >= 80) return { code: 'h1', label: 'Гипертония 1', tone: 'warn' };
  if (s >= 120) return { code: 'elevated', label: 'Повышенное', tone: 'warn' };
  if (s >= 90 && d >= 60) return { code: 'normal', label: 'Норма', tone: 'ok' };
  return { code: 'low', label: 'Пониженное', tone: 'warn' };
}

function tempCategory(value) {
  const n = Number(value);
  if (value === '' || value === null || value === undefined || !isFinite(n)) {
    return { code: 'unknown', label: '—', tone: 'info' };
  }
  const c = n / 10;
  if (c < 35) return { code: 'hypo', label: 'Гипотермия', tone: 'bad' };
  if (c < 37) return { code: 'normal', label: 'Норма', tone: 'ok' };
  if (c < 38) return { code: 'sub', label: 'Субфебрильная', tone: 'warn' };
  if (c < 39) return { code: 'fever', label: 'Лихорадка', tone: 'bad' };
  return { code: 'high', label: 'Высокая', tone: 'bad' };
}

function tempFormat(value) {
  const n = Number(value);
  if (!isFinite(n)) return '—';
  return (n / 10).toFixed(1).replace('.', ',') + ' °C';
}

function avgNumber(arr) {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = Number(arr[i]);
    if (isFinite(v) && arr[i] !== '' && arr[i] !== null && arr[i] !== undefined) {
      sum += v;
      n += 1;
    }
  }
  if (!n) return null;
  return sum / n;
}

function yearsBetween(from, to) {
  const a = Number(String(from).slice(0, 4));
  const b = Number(String(to).slice(0, 4));
  const out = [];
  if (!isFinite(a) || !isFinite(b)) return [new Date().getFullYear()];
  for (let y = a; y <= b; y++) out.push(y);
  return out;
}

function lastNDays(n) {
  const out = [];
  const t = todayStr();
  for (let i = n - 1; i >= 0; i--) out.push(addDaysStr(t, -i));
  return out;
}

async function listYear(table, year) {
  const S = mod('storage');
  if (!S || typeof S.open !== 'function') return [];
  try {
    const t = await S.open(table, year);
    return (t && t.all()) || [];
  } catch (e) {
    console.warn('[Kairos/vitals] не удалось открыть ' + table + ' за ' + year, e);
    return [];
  }
}

async function listRecent(table, days) {
  const n = days || WEEK_WINDOW;
  const today = todayStr();
  const from = addDaysStr(today, -(n - 1));
  const years = yearsBetween(from, today);
  const out = [];
  for (let i = 0; i < years.length; i++) {
    const list = await listYear(table, years[i]);
    for (let j = 0; j < list.length; j++) {
      const d = String(list[j].date || '');
      if (d >= from && d <= today) out.push(list[j]);
    }
  }
  return out;
}

function refresh() {
  const V = mod('views');
  if (V && typeof V.refreshViews === 'function') V.refreshViews();
}

function notice(msg) {
  const line = 'Kairos OS · ' + msg;
  try {
    if (typeof obsidian !== 'undefined' && obsidian && obsidian.Notice) {
      new obsidian.Notice(line);
      return;
    }
  } catch (e) { }
  console.log('[Kairos/vitals] ' + line);
}

function validateSleep(p) {
  const errs = [];
  if (!p.date || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.date))) errs.push('дата');
  if (p.bedtime && parseHM(p.bedtime) === null) errs.push('время засыпания');
  if (p.wake && parseHM(p.wake) === null) errs.push('время подъёма');
  if (p.bedtime && p.wake && p.duration_min === null) errs.push('длительность');
  if (p.duration_min !== null && (p.duration_min < 0 || p.duration_min > 1440)) errs.push('длительность вне диапазона');
  if (isFinite(p.quality) && (p.quality < 0 || p.quality > 100)) errs.push('качество');
  return errs;
}

function validatePulse(p) {
  const errs = [];
  if (!p.date || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.date))) errs.push('дата');
  if (!isFinite(p.bpm) || p.bpm < 30 || p.bpm > 250) errs.push('пульс 30–250');
  if (PULSE_CONTEXTS.indexOf(String(p.context)) < 0) errs.push('контекст');
  if (p.time && parseHM(p.time) === null) errs.push('время');
  return errs;
}

function validateBp(p) {
  const errs = [];
  if (!p.date || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.date))) errs.push('дата');
  if (!isFinite(p.systolic) || p.systolic < 60 || p.systolic > 250) errs.push('систола 60–250');
  if (!isFinite(p.diastolic) || p.diastolic < 40 || p.diastolic > 160) errs.push('диастола 40–160');
  if (p.pulse !== null && p.pulse !== '' && p.pulse !== undefined) {
    if (!isFinite(p.pulse) || p.pulse < 30 || p.pulse > 250) errs.push('пульс 30–250');
  }
  if (p.time && parseHM(p.time) === null) errs.push('время');
  return errs;
}

function validateTemp(p) {
  const errs = [];
  if (!p.date || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.date))) errs.push('дата');
  if (!isFinite(p.value) || p.value < 350 || p.value > 420) errs.push('температура 35,0–42,0');
  if (p.method && TEMP_METHODS.indexOf(String(p.method)) < 0) errs.push('метод');
  if (p.time && parseHM(p.time) === null) errs.push('время');
  return errs;
}

function payloadSleep(p) {
  return {
    date: String(p.date),
    bedtime: p.bedtime ? String(p.bedtime) : '',
    wake: p.wake ? String(p.wake) : '',
    duration_min: p.duration_min !== null && p.duration_min !== undefined ? String(p.duration_min) : '',
    quality: isFinite(p.quality) ? String(p.quality) : '',
    note: p.note ? String(p.note) : ''
  };
}

async function saveSleep(payload, editRec) {
  const S = mod('storage');
  if (!S) return false;
  try {
    const year = Number(String(payload.date).slice(0, 4)) || new Date().getFullYear();
    const rec = payloadSleep(payload);
    if (editRec && editRec.id) {
      const oldYear = Number(String(editRec.date).slice(0, 4)) || year;
      if (oldYear !== year) {
        await (await S.open(TABLE_SLEEP, oldYear)).remove(editRec.id);
        await (await S.open(TABLE_SLEEP, year)).add(Object.assign({ created: todayStr() }, rec));
      } else {
        await (await S.open(TABLE_SLEEP, year)).update(editRec.id, rec);
      }
    } else {
      await (await S.open(TABLE_SLEEP, year)).add(Object.assign({ created: todayStr() }, rec));
    }
    return true;
  } catch (e) {
    console.warn('[Kairos/vitals] сохранение сна', e);
    return false;
  }
}

async function savePulse(payload, editRec) {
  const S = mod('storage');
  if (!S) return false;
  try {
    const year = Number(String(payload.date).slice(0, 4)) || new Date().getFullYear();
    const rec = {
      date: String(payload.date),
      time: payload.time ? String(payload.time) : '',
      bpm: String(payload.bpm),
      context: String(payload.context),
      note: payload.note ? String(payload.note) : ''
    };
    if (editRec && editRec.id) {
      const oldYear = Number(String(editRec.date).slice(0, 4)) || year;
      if (oldYear !== year) {
        await (await S.open(TABLE_PULSE, oldYear)).remove(editRec.id);
        await (await S.open(TABLE_PULSE, year)).add(Object.assign({ created: todayStr() }, rec));
      } else {
        await (await S.open(TABLE_PULSE, year)).update(editRec.id, rec);
      }
    } else {
      await (await S.open(TABLE_PULSE, year)).add(Object.assign({ created: todayStr() }, rec));
    }
    return true;
  } catch (e) {
    console.warn('[Kairos/vitals] сохранение пульса', e);
    return false;
  }
}

async function saveBp(payload, editRec) {
  const S = mod('storage');
  if (!S) return false;
  try {
    const year = Number(String(payload.date).slice(0, 4)) || new Date().getFullYear();
    const rec = {
      date: String(payload.date),
      time: payload.time ? String(payload.time) : '',
      systolic: String(payload.systolic),
      diastolic: String(payload.diastolic),
      pulse: payload.pulse !== '' && payload.pulse !== null && payload.pulse !== undefined ? String(payload.pulse) : '',
      note: payload.note ? String(payload.note) : ''
    };
    if (editRec && editRec.id) {
      const oldYear = Number(String(editRec.date).slice(0, 4)) || year;
      if (oldYear !== year) {
        await (await S.open(TABLE_BP, oldYear)).remove(editRec.id);
        await (await S.open(TABLE_BP, year)).add(Object.assign({ created: todayStr() }, rec));
      } else {
        await (await S.open(TABLE_BP, year)).update(editRec.id, rec);
      }
    } else {
      await (await S.open(TABLE_BP, year)).add(Object.assign({ created: todayStr() }, rec));
    }
    return true;
  } catch (e) {
    console.warn('[Kairos/vitals] сохранение давления', e);
    return false;
  }
}

async function saveTemp(payload, editRec) {
  const S = mod('storage');
  if (!S) return false;
  try {
    const year = Number(String(payload.date).slice(0, 4)) || new Date().getFullYear();
    const rec = {
      date: String(payload.date),
      time: payload.time ? String(payload.time) : '',
      value: String(payload.value),
      method: payload.method ? String(payload.method) : 'axillary',
      note: payload.note ? String(payload.note) : ''
    };
    if (editRec && editRec.id) {
      const oldYear = Number(String(editRec.date).slice(0, 4)) || year;
      if (oldYear !== year) {
        await (await S.open(TABLE_TEMP, oldYear)).remove(editRec.id);
        await (await S.open(TABLE_TEMP, year)).add(Object.assign({ created: todayStr() }, rec));
      } else {
        await (await S.open(TABLE_TEMP, year)).update(editRec.id, rec);
      }
    } else {
      await (await S.open(TABLE_TEMP, year)).add(Object.assign({ created: todayStr() }, rec));
    }
    return true;
  } catch (e) {
    console.warn('[Kairos/vitals] сохранение температуры', e);
    return false;
  }
}

async function deleteFrom(table, rec) {
  const S = mod('storage');
  if (!S || !rec) return false;
  try {
    const year = Number(String(rec.date).slice(0, 4)) || new Date().getFullYear();
    await (await S.open(table, year)).remove(rec.id);
    return true;
  } catch (e) {
    return false;
  }
}

function openSleepModal(date, editRec) {
  const ui = mod('ui');
  if (!ui) return;
  const s = editRec || {};
  const d = date || s.date || todayStr();
  let saveFn = null;
  ui.openModal({
    title: s.id ? 'Ночной сон · правка' : 'Ночной сон',
    width: 640,
    content: function (body, close) {
      const grid = ui.h('div', { class: 'kai-form-grid' });
      body.appendChild(grid);

      function fld(label, control) {
        const w = ui.h('div', { class: 'kai-field' });
        w.appendChild(ui.h('div', { class: 'kai-field-label', text: label }));
        w.appendChild(control);
        grid.appendChild(w);
      }

      const inDate = ui.h('input', { class: 'kai-input' });
      inDate.type = 'date';
      inDate.value = d;
      fld('Дата (пробуждения)', inDate);

      const inBed = ui.h('input', { class: 'kai-input' });
      inBed.type = 'time';
      inBed.value = s.bedtime || '23:00';
      fld('Засыпание', inBed);

      const inWake = ui.h('input', { class: 'kai-input' });
      inWake.type = 'time';
      inWake.value = s.wake || '07:00';
      fld('Подъём', inWake);

      const inQ = ui.h('input', { class: 'kai-input' });
      inQ.type = 'number';
      inQ.min = 0;
      inQ.max = 100;
      inQ.value = s.quality !== undefined && s.quality !== '' ? s.quality : 75;
      fld('Качество / балл (0–100)', inQ);

      const live = ui.h('div', { class: 'kai-hint kai-mt' });
      body.appendChild(live);

      const inNote = ui.h('textarea', { class: 'kai-textarea' });
      inNote.rows = 3;
      inNote.value = s.note || '';
      fld('Заметка', inNote);

      function repaint() {
        const dur = sleepDuration(inBed.value, inWake.value);
        if (dur === null) live.textContent = 'Укажите время засыпания и подъёма';
        else live.textContent = 'Длительность: ' + sleepDurationLabel(dur) + ' · Качество: ' + sleepQualityLabel(inQ.value);
      }
      inBed.addEventListener('input', repaint);
      inWake.addEventListener('input', repaint);
      inQ.addEventListener('input', repaint);
      repaint();

      saveFn = function () {
        const payload = {
          date: inDate.value,
          bedtime: inBed.value,
          wake: inWake.value,
          duration_min: sleepDuration(inBed.value, inWake.value),
          quality: Number(inQ.value),
          note: inNote.value
        };
        const errs = validateSleep(payload);
        if (errs.length) {
          live.textContent = 'Ошибки: ' + errs.join('; ');
          live.className = 'kai-hint kai-tone-bad kai-mt';
          return;
        }
        saveSleep(payload, s).then(function (ok) {
          if (!ok) {
            live.textContent = 'Не удалось сохранить';
            live.className = 'kai-hint kai-tone-bad kai-mt';
            return;
          }
          close();
          refresh();
        });
      };
    },
    buttons: [
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } },
      { label: 'Отмена', kind: 'secondary' }
    ]
  });
}

function openPulseModal(date, editRec) {
  const ui = mod('ui');
  if (!ui) return;
  const s = editRec || {};
  const d = date || s.date || todayStr();
  let saveFn = null;
  ui.openModal({
    title: s.id ? 'Пульс · правка' : 'Пульс',
    width: 620,
    content: function (body, close) {
      const grid = ui.h('div', { class: 'kai-form-grid' });
      body.appendChild(grid);

      function fld(label, control) {
        const w = ui.h('div', { class: 'kai-field' });
        w.appendChild(ui.h('div', { class: 'kai-field-label', text: label }));
        w.appendChild(control);
        grid.appendChild(w);
      }

      const inDate = ui.h('input', { class: 'kai-input' });
      inDate.type = 'date';
      inDate.value = d;
      fld('Дата', inDate);

      const inTime = ui.h('input', { class: 'kai-input' });
      inTime.type = 'time';
      inTime.value = s.time || nowTimeHM();
      fld('Время', inTime);

      const inBpm = ui.h('input', { class: 'kai-input' });
      inBpm.type = 'number';
      inBpm.min = 30;
      inBpm.max = 250;
      inBpm.value = s.bpm || 65;
      fld('Пульс, уд/мин', inBpm);

      const selCtx = ui.h('select', { class: 'kai-input' });
      for (let i = 0; i < PULSE_CONTEXTS.length; i++) {
        const code = PULSE_CONTEXTS[i];
        const opt = ui.h('option', { text: PULSE_CONTEXT_NAMES[code] });
        opt.value = code;
        if ((s.context || 'morning') === code) opt.selected = true;
        selCtx.appendChild(opt);
      }
      fld('Контекст', selCtx);

      const inNote = ui.h('textarea', { class: 'kai-textarea' });
      inNote.rows = 2;
      inNote.value = s.note || '';
      fld('Заметка', inNote);

      const live = ui.h('div', { class: 'kai-hint kai-mt' });
      body.appendChild(live);

      saveFn = function () {
        const payload = {
          date: inDate.value,
          time: inTime.value,
          bpm: Number(inBpm.value),
          context: selCtx.value,
          note: inNote.value
        };
        const errs = validatePulse(payload);
        if (errs.length) {
          live.textContent = 'Ошибки: ' + errs.join('; ');
          live.className = 'kai-hint kai-tone-bad kai-mt';
          return;
        }
        savePulse(payload, s).then(function (ok) {
          if (!ok) {
            live.textContent = 'Не удалось сохранить';
            live.className = 'kai-hint kai-tone-bad kai-mt';
            return;
          }
          close();
          refresh();
        });
      };
    },
    buttons: [
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } },
      { label: 'Отмена', kind: 'secondary' }
    ]
  });
}

function openBpModal(date, editRec) {
  const ui = mod('ui');
  if (!ui) return;
  const s = editRec || {};
  const d = date || s.date || todayStr();
  let saveFn = null;
  ui.openModal({
    title: s.id ? 'Давление · правка' : 'Давление',
    width: 640,
    content: function (body, close) {
      const grid = ui.h('div', { class: 'kai-form-grid' });
      body.appendChild(grid);

      function fld(label, control) {
        const w = ui.h('div', { class: 'kai-field' });
        w.appendChild(ui.h('div', { class: 'kai-field-label', text: label }));
        w.appendChild(control);
        grid.appendChild(w);
      }

      const inDate = ui.h('input', { class: 'kai-input' });
      inDate.type = 'date';
      inDate.value = d;
      fld('Дата', inDate);

      const inTime = ui.h('input', { class: 'kai-input' });
      inTime.type = 'time';
      inTime.value = s.time || nowTimeHM();
      fld('Время', inTime);

      const inSys = ui.h('input', { class: 'kai-input' });
      inSys.type = 'number';
      inSys.min = 60;
      inSys.max = 250;
      inSys.value = s.systolic || 120;
      fld('Систола', inSys);

      const inDia = ui.h('input', { class: 'kai-input' });
      inDia.type = 'number';
      inDia.min = 40;
      inDia.max = 160;
      inDia.value = s.diastolic || 80;
      fld('Диастола', inDia);

      const inPulse = ui.h('input', { class: 'kai-input' });
      inPulse.type = 'number';
      inPulse.min = 30;
      inPulse.max = 250;
      inPulse.value = s.pulse || '';
      fld('Пульс (необязательно)', inPulse);

      const inNote = ui.h('textarea', { class: 'kai-textarea' });
      inNote.rows = 2;
      inNote.value = s.note || '';
      fld('Заметка', inNote);

      const live = ui.h('div', { class: 'kai-hint kai-mt' });
      body.appendChild(live);

      function repaint() {
        const c = bpCategory(inSys.value, inDia.value);
        live.textContent = inSys.value + '/' + inDia.value + ' · ' + c.label + ' · справочно, не диагноз';
        live.className = 'kai-hint kai-mt kai-tone-' + c.tone;
      }
      inSys.addEventListener('input', repaint);
      inDia.addEventListener('input', repaint);
      repaint();

      saveFn = function () {
        const payload = {
          date: inDate.value,
          time: inTime.value,
          systolic: Number(inSys.value),
          diastolic: Number(inDia.value),
          pulse: inPulse.value === '' ? '' : Number(inPulse.value),
          note: inNote.value
        };
        const errs = validateBp(payload);
        if (errs.length) {
          live.textContent = 'Ошибки: ' + errs.join('; ');
          live.className = 'kai-hint kai-tone-bad kai-mt';
          return;
        }
        saveBp(payload, s).then(function (ok) {
          if (!ok) {
            live.textContent = 'Не удалось сохранить';
            live.className = 'kai-hint kai-tone-bad kai-mt';
            return;
          }
          close();
          refresh();
        });
      };
    },
    buttons: [
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } },
      { label: 'Отмена', kind: 'secondary' }
    ]
  });
}

function openTempModal(date, editRec) {
  const ui = mod('ui');
  if (!ui) return;
  const s = editRec || {};
  const d = date || s.date || todayStr();
  let saveFn = null;
  ui.openModal({
    title: s.id ? 'Температура · правка' : 'Температура',
    width: 620,
    content: function (body, close) {
      const grid = ui.h('div', { class: 'kai-form-grid' });
      body.appendChild(grid);

      function fld(label, control) {
        const w = ui.h('div', { class: 'kai-field' });
        w.appendChild(ui.h('div', { class: 'kai-field-label', text: label }));
        w.appendChild(control);
        grid.appendChild(w);
      }

      const inDate = ui.h('input', { class: 'kai-input' });
      inDate.type = 'date';
      inDate.value = d;
      fld('Дата', inDate);

      const inTime = ui.h('input', { class: 'kai-input' });
      inTime.type = 'time';
      inTime.value = s.time || nowTimeHM();
      fld('Время', inTime);

      const inVal = ui.h('input', { class: 'kai-input' });
      inVal.type = 'number';
      inVal.step = '0.1';
      inVal.min = '35';
      inVal.max = '42';
      inVal.value = s.value !== undefined && s.value !== '' ? (Number(s.value) / 10).toFixed(1) : '36.6';
      fld('Температура, °C', inVal);

      const selM = ui.h('select', { class: 'kai-input' });
      for (let i = 0; i < TEMP_METHODS.length; i++) {
        const code = TEMP_METHODS[i];
        const opt = ui.h('option', { text: TEMP_METHOD_NAMES[code] });
        opt.value = code;
        if ((s.method || 'axillary') === code) opt.selected = true;
        selM.appendChild(opt);
      }
      fld('Метод', selM);

      const inNote = ui.h('textarea', { class: 'kai-textarea' });
      inNote.rows = 2;
      inNote.value = s.note || '';
      fld('Заметка', inNote);

      const live = ui.h('div', { class: 'kai-hint kai-mt' });
      body.appendChild(live);

      function repaint() {
        const v = Number(inVal.value);
        const cat = tempCategory(Math.round(v * 10));
        live.textContent = (isFinite(v) ? v.toFixed(1).replace('.', ',') : '—') + ' °C · ' + cat.label + ' · справочно, не диагноз';
        live.className = 'kai-hint kai-mt kai-tone-' + cat.tone;
      }
      inVal.addEventListener('input', repaint);
      repaint();

      saveFn = function () {
        const payload = {
          date: inDate.value,
          time: inTime.value,
          value: Math.round(Number(inVal.value) * 10),
          method: selM.value,
          note: inNote.value
        };
        const errs = validateTemp(payload);
        if (errs.length) {
          live.textContent = 'Ошибки: ' + errs.join('; ');
          live.className = 'kai-hint kai-tone-bad kai-mt';
          return;
        }
        saveTemp(payload, s).then(function (ok) {
          if (!ok) {
            live.textContent = 'Не удалось сохранить';
            live.className = 'kai-hint kai-tone-bad kai-mt';
            return;
          }
          close();
          refresh();
        });
      };
    },
    buttons: [
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } },
      { label: 'Отмена', kind: 'secondary' }
    ]
  });
}

function historyTitle(kind, rec) {
  if (kind === 'sleep') {
    return sleepDurationLabel(rec.duration_min) + ' · качество ' + (rec.quality !== '' && rec.quality !== undefined ? rec.quality + ' (' + sleepQualityLabel(rec.quality) + ')' : '—');
  }
  if (kind === 'pulse') {
    return rec.bpm + ' уд/мин · ' + (PULSE_CONTEXT_NAMES[rec.context] || rec.context || '—');
  }
  if (kind === 'bp') {
    const c = bpCategory(rec.systolic, rec.diastolic);
    return rec.systolic + '/' + rec.diastolic + ' · ' + c.label + (rec.pulse ? ' · пульс ' + rec.pulse : '');
  }
  if (kind === 'temp') {
    const c = tempCategory(rec.value);
    return tempFormat(rec.value) + ' · ' + c.label + (rec.method ? ' · ' + (TEMP_METHOD_NAMES[rec.method] || rec.method) : '');
  }
  return '';
}

function openHistoryModal(kind) {
  const ui = mod('ui');
  if (!ui) return;
  const cfg = {
    sleep: { title: 'История сна', table: TABLE_SLEEP, editFn: openSleepModal },
    pulse: { title: 'История пульса', table: TABLE_PULSE, editFn: openPulseModal },
    bp: { title: 'История давления', table: TABLE_BP, editFn: openBpModal },
    temp: { title: 'История температуры', table: TABLE_TEMP, editFn: openTempModal }
  }[kind];
  if (!cfg) return;
  ui.openModal({
    title: cfg.title,
    width: 760,
    content: function (body) {
      const box = ui.h('div', { class: 'kai-vitals-hist' });
      body.appendChild(box);
      box.appendChild(ui.h('div', { class: 'kai-hint', text: 'Загрузка…' }));
      listYear(cfg.table, new Date().getFullYear()).then(function (list) {
        ui.clear(box);
        if (!list.length) {
          box.appendChild(ui.h('div', { class: 'kai-hint', text: 'Пока нет записей за этот год.' }));
          return;
        }
        list.sort(function (a, b) {
          const ka = String(a.date || '') + ' ' + String(a.time || '');
          const kb = String(b.date || '') + ' ' + String(b.time || '');
          return kb.localeCompare(ka);
        });
        for (let i = 0; i < list.length; i++) {
          const r = list[i];
          const row = ui.h('div', { class: 'kai-vitals-hist-row' });
          const main = ui.h('div', { class: 'kai-vitals-hist-main' });
          main.appendChild(ui.h('div', { class: 'kai-vitals-hist-name', text: historyTitle(kind, r) }));
          main.appendChild(ui.h('div', { class: 'kai-vitals-hist-meta', text: String(r.date || '') + (r.time ? ' · ' + r.time : '') + (r.note ? ' · ' + r.note : '') }));
          row.appendChild(main);
          row.appendChild(ui.button('', { kind: 'ghost', icon: 'sparkle', small: true, onClick: function () { cfg.editFn(r.date, r); } }));
          row.appendChild(ui.button('', { kind: 'ghost', icon: 'x', small: true, onClick: function () {
            deleteFrom(cfg.table, r).then(function (ok) {
              if (ok) {
                row.style.display = 'none';
                refresh();
              }
            });
          } }));
          box.appendChild(row);
        }
      }).catch(function () { });
    },
    buttons: [{ label: 'Закрыть', kind: 'secondary' }]
  });
}

function sleepSvg(points) {
  const W = 720;
  const H = 200;
  const padL = 46;
  const padT = 16;
  const padR = 16;
  const padB = 30;
  const ws = W - padL - padR;
  const hs = H - padT - padB;
  const n = points.length || 1;
  const stepX = n > 1 ? ws / (n - 1) : ws;
  const vals = [];
  for (let i = 0; i < points.length; i++) {
    const v = points[i].value;
    if (v !== null && v !== undefined && v !== '' && isFinite(Number(v))) vals.push(Number(v));
  }
  let vmin = 240;
  let vmax = 600;
  if (vals.length) {
    vmin = Math.min.apply(null, vals);
    vmax = Math.max.apply(null, vals);
    const pad = Math.max(30, (vmax - vmin) * 0.15);
    vmin = Math.max(0, vmin - pad);
    vmax = vmax + pad;
    if (vmax - vmin < 120) vmax = vmin + 120;
  }
  const yOf = function (v) { return padT + hs - ((v - vmin) / (vmax - vmin)) * hs; };
  const parts = [];
  parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" class="kai-svg-vitals">');
  for (let i = 0; i <= 3; i++) {
    const v = vmin + (vmax - vmin) * (i / 3);
    const y = yOf(v);
    parts.push('<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--kai-line-1)" stroke-width="1" opacity="0.4"/>');
    parts.push('<text x="' + (padL - 6) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="10" fill="var(--kai-text-3)">' + (v / 60).toFixed(1) + 'ч</text>');
  }
  for (let i = 0; i < points.length; i++) {
    const x = padL + stepX * i;
    parts.push('<text x="' + x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="10" fill="var(--kai-text-3)">' + String(points[i].date).slice(5) + '</text>');
  }
  const coords = [];
  for (let i = 0; i < points.length; i++) {
    const v = points[i].value;
    if (v === null || v === undefined || v === '' || !isFinite(Number(v))) {
      coords.push(null);
      continue;
    }
    coords.push({ x: padL + stepX * i, y: yOf(Number(v)) });
  }
  let d = '';
  let first = true;
  for (let i = 0; i < coords.length; i++) {
    const c = coords[i];
    if (!c) { first = true; continue; }
    d += (first ? 'M' : 'L') + c.x.toFixed(1) + ' ' + c.y.toFixed(1) + ' ';
    first = false;
  }
  parts.push('<path d="' + d.trim() + '" fill="none" stroke="var(--kai-accent)" stroke-width="2"/>');
  for (let i = 0; i < coords.length; i++) {
    const c = coords[i];
    if (!c) continue;
    parts.push('<g><circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="3" fill="var(--kai-accent)"/><title>' + points[i].date + ' · ' + sleepDurationLabel(points[i].value) + '</title></g>');
  }
  parts.push('</svg>');
  return parts.join('');
}

function pulseSvg(points) {
  const W = 720;
  const H = 200;
  const padL = 46;
  const padT = 16;
  const padR = 16;
  const padB = 30;
  const ws = W - padL - padR;
  const hs = H - padT - padB;
  const n = points.length || 1;
  const stepX = n > 1 ? ws / (n - 1) : ws;
  const vals = [];
  for (let i = 0; i < points.length; i++) {
    const v = points[i].value;
    if (v !== null && v !== undefined && v !== '' && isFinite(Number(v))) vals.push(Number(v));
  }
  let vmin = 50;
  let vmax = 100;
  if (vals.length) {
    vmin = Math.min.apply(null, vals);
    vmax = Math.max.apply(null, vals);
    const pad = Math.max(5, (vmax - vmin) * 0.2);
    vmin = Math.max(20, vmin - pad);
    vmax = vmax + pad;
    if (vmax - vmin < 20) vmax = vmin + 20;
  }
  const yOf = function (v) { return padT + hs - ((v - vmin) / (vmax - vmin)) * hs; };
  const parts = [];
  parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" class="kai-svg-vitals">');
  for (let i = 0; i <= 3; i++) {
    const v = vmin + (vmax - vmin) * (i / 3);
    const y = yOf(v);
    parts.push('<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--kai-line-1)" stroke-width="1" opacity="0.4"/>');
    parts.push('<text x="' + (padL - 6) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="10" fill="var(--kai-text-3)">' + Math.round(v) + '</text>');
  }
  for (let i = 0; i < points.length; i++) {
    const x = padL + stepX * i;
    parts.push('<text x="' + x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="10" fill="var(--kai-text-3)">' + String(points[i].date).slice(5) + '</text>');
  }
  const coords = [];
  for (let i = 0; i < points.length; i++) {
    const v = points[i].value;
    if (v === null || v === undefined || v === '' || !isFinite(Number(v))) {
      coords.push(null);
      continue;
    }
    coords.push({ x: padL + stepX * i, y: yOf(Number(v)) });
  }
  let d = '';
  let first = true;
  for (let i = 0; i < coords.length; i++) {
    const c = coords[i];
    if (!c) { first = true; continue; }
    d += (first ? 'M' : 'L') + c.x.toFixed(1) + ' ' + c.y.toFixed(1) + ' ';
    first = false;
  }
  parts.push('<path d="' + d.trim() + '" fill="none" stroke="var(--kai-accent)" stroke-width="2"/>');
  for (let i = 0; i < coords.length; i++) {
    const c = coords[i];
    if (!c) continue;
    parts.push('<g><circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="3" fill="var(--kai-accent)"/><title>' + points[i].date + ' · ' + points[i].value + ' уд/мин</title></g>');
  }
  parts.push('</svg>');
  return parts.join('');
}

function statBox(u, label, value, hint) {
  const box = u.h('div', { class: 'kai-vitals-stat' });
  box.appendChild(u.h('div', { class: 'kai-vitals-stat-label', text: label }));
  box.appendChild(u.h('div', { class: 'kai-vitals-stat-value', text: value }));
  if (hint) box.appendChild(u.h('div', { class: 'kai-vitals-stat-hint', text: hint }));
  return box;
}

async function fillVitalsCard(u, inner) {
  u.clear(inner);
  const sleep = await listRecent(TABLE_SLEEP, WEEK_WINDOW);
  const pulse = await listRecent(TABLE_PULSE, WEEK_WINDOW);
  const bp = await listRecent(TABLE_BP, WEEK_WINDOW);

  const days = lastNDays(WEEK_WINDOW);

  const sleepPoints = [];
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    let picked = null;
    for (let j = 0; j < sleep.length; j++) {
      if (sleep[j].date === d) { picked = sleep[j]; break; }
    }
    sleepPoints.push({ date: d, value: picked && picked.duration_min !== '' ? Number(picked.duration_min) : null });
  }

  const pulsePoints = [];
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    const arr = [];
    for (let j = 0; j < pulse.length; j++) {
      if (pulse[j].date === d && pulse[j].context === 'morning') arr.push(Number(pulse[j].bpm));
    }
    pulsePoints.push({ date: d, value: arr.length ? Math.round(avgNumber(arr)) : null });
  }

  let lastSleep = null;
  const sortedSleep = sleep.slice().sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
  if (sortedSleep.length) lastSleep = sortedSleep[0];

  const avgSleepMin = avgNumber(sleep.map(function (x) { return x.duration_min; }));
  const avgPulse = avgNumber(pulse.filter(function (x) { return x.context === 'morning'; }).map(function (x) { return x.bpm; }));

  let lastBp = null;
  const sortedBp = bp.slice().sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
  if (sortedBp.length) lastBp = sortedBp[0];

  const grid = u.h('div', { class: 'kai-vitals-grid' });
  grid.appendChild(statBox(u, 'Прошлой ночью', lastSleep ? sleepDurationLabel(lastSleep.duration_min) : '—', lastSleep ? ('качество ' + (lastSleep.quality !== '' ? lastSleep.quality : '—')) : ''));
  grid.appendChild(statBox(u, 'Сон 7 дней', avgSleepMin === null ? '—' : sleepDurationLabel(Math.round(avgSleepMin)), 'среднее'));
  grid.appendChild(statBox(u, 'Пульс покоя 7 дней', avgPulse === null ? '—' : Math.round(avgPulse) + ' уд/мин', 'утро'));
  grid.appendChild(statBox(u, 'Давление (последнее)', lastBp ? (lastBp.systolic + '/' + lastBp.diastolic) : '—', lastBp ? String(lastBp.date) : ''));
  inner.appendChild(grid);

  const chartRow = u.h('div', { class: 'kai-vitals-charts' });
  const boxSleep = u.h('div', { class: 'kai-vitals-chart' });
  boxSleep.appendChild(u.h('div', { class: 'kai-visual-title', text: 'Сон за 7 дней' }));
  const wrapS = u.h('div', { class: 'kai-vitals-svg' });
  setMarkup(wrapS, sleepSvg(sleepPoints));
  boxSleep.appendChild(wrapS);
  chartRow.appendChild(boxSleep);

  const boxPulse = u.h('div', { class: 'kai-vitals-chart' });
  boxPulse.appendChild(u.h('div', { class: 'kai-visual-title', text: 'Пульс покоя за 7 дней' }));
  const wrapP = u.h('div', { class: 'kai-vitals-svg' });
  setMarkup(wrapP, pulseSvg(pulsePoints));
  boxPulse.appendChild(wrapP);
  chartRow.appendChild(boxPulse);
  inner.appendChild(chartRow);

  const links = u.h('div', { class: 'kai-row kai-mt' });
  links.appendChild(u.button('История сна', { kind: 'ghost', small: true, icon: 'sun', onClick: function () { openHistoryModal('sleep'); } }));
  links.appendChild(u.button('История пульса', { kind: 'ghost', small: true, icon: 'heart', onClick: function () { openHistoryModal('pulse'); } }));
  links.appendChild(u.button('История давления', { kind: 'ghost', small: true, icon: 'heart', onClick: function () { openHistoryModal('bp'); } }));
  links.appendChild(u.button('История температуры', { kind: 'ghost', small: true, icon: 'alert', onClick: function () { openHistoryModal('temp'); } }));
  inner.appendChild(links);
}

function findSectionInNAV(id) {
  const V = mod('views');
  if (!V || !V.NAV) return null;
  for (let i = 0; i < V.NAV.length; i++) {
    const items = V.NAV[i].items || [];
    for (let j = 0; j < items.length; j++) {
      if (items[j] && items[j].id === id) return items[j];
    }
  }
  return null;
}

function wrapHealth() {
  const ui = mod('ui');
  const sec = findSectionInNAV('health');
  if (!ui || !sec || typeof sec.render !== 'function') return false;
  if (sec.__vitalsWrapped) return true;
  const orig = sec.render;
  sec.render = function (body, ctx) {
    const r = orig.call(sec, body, ctx);
    try {
      const u = (ctx && ctx.ui) ? ctx.ui : ui;
      const card = u.h('div', { class: 'kai-card kai-mt' });
      card.appendChild(u.h('div', { class: 'kai-card-head', text: 'Сон, пульс, давление, температура' }));
      card.appendChild(u.h('div', { class: 'kai-hint', text: 'Показатели выводятся за последние 7 дней. Клик на «История» — правка и удаление.' }));

      const inner = u.h('div', { class: 'kai-vitals-inner kai-mt' });
      inner.appendChild(u.h('div', { class: 'kai-hint', text: 'Загрузка…' }));
      card.appendChild(inner);

      const btns = u.h('div', { class: 'kai-row kai-mt' });
      btns.appendChild(u.button('+ Сон', { kind: 'primary', icon: 'sun', small: true, onClick: function () { openSleepModal(todayStr()); } }));
      btns.appendChild(u.button('+ Пульс', { kind: 'secondary', icon: 'heart', small: true, onClick: function () { openPulseModal(todayStr()); } }));
      btns.appendChild(u.button('+ Давление', { kind: 'secondary', icon: 'heart', small: true, onClick: function () { openBpModal(todayStr()); } }));
      btns.appendChild(u.button('+ Температура', { kind: 'secondary', icon: 'alert', small: true, onClick: function () { openTempModal(todayStr()); } }));
      btns.appendChild(u.button('Напоминание сна', { kind: 'ghost', small: true, icon: 'sun', onClick: function () { openReminderToggle(); } }));
      card.appendChild(btns);

      const tiles = body.querySelector('.kai-tiles');
      if (tiles && tiles.parentNode) {
        tiles.parentNode.insertBefore(card, tiles.nextSibling);
      } else {
        body.appendChild(card);
      }

      fillVitalsCard(u, inner).catch(function (e) {
        console.warn('[Kairos/vitals] заполнение', e);
        u.clear(inner);
        inner.appendChild(u.h('div', { class: 'kai-hint kai-tone-bad', text: 'Ошибка: ' + (e && e.message ? e.message : String(e)) }));
      });
    } catch (e) {
      console.warn('[Kairos/vitals] оформление Здоровья', e);
    }
    return r;
  };
  sec.__vitalsWrapped = true;
  return true;
}

async function loadSettings() {
  if (settingsCache) return settingsCache;
  let raw = null;
  try {
    if (plugin && typeof plugin.loadData === 'function') {
      const d = await plugin.loadData();
      if (d && d[REMINDER_KEY]) raw = d[REMINDER_KEY];
    }
  } catch (e) {
    console.warn('[Kairos/vitals] чтение настроек', e);
  }
  const r = raw || {};
  settingsCache = {
    sleepReminder: r.sleepReminder === true,
    sleepTime: typeof r.sleepTime === 'string' && parseHM(r.sleepTime) !== null ? r.sleepTime : REMINDER_DEFAULT_TIME,
    lastFired: typeof r.lastFired === 'string' ? r.lastFired : ''
  };
  return settingsCache;
}

async function saveSettings(patch) {
  const s = Object.assign({}, await loadSettings(), patch || {});
  settingsCache = s;
  try {
    let d = {};
    if (plugin && typeof plugin.loadData === 'function') d = (await plugin.loadData()) || {};
    d[REMINDER_KEY] = s;
    if (plugin && typeof plugin.saveData === 'function') await plugin.saveData(d);
  } catch (e) {
    console.warn('[Kairos/vitals] сохранение настроек', e);
  }
  return s;
}

function openReminderToggle() {
  const ui = mod('ui');
  if (!ui) return;
  const cur = settingsCache || { sleepReminder: false, sleepTime: REMINDER_DEFAULT_TIME };
  let saveFn = null;
  ui.openModal({
    title: 'Напоминание о сне',
    width: 560,
    content: function (body, close) {
      body.appendChild(ui.h('div', { class: 'kai-hint', text: 'Уведомление в Obsidian один раз в день в указанное время, если сон ещё не записан.' }));

      const grid = ui.h('div', { class: 'kai-form-grid kai-mt' });
      body.appendChild(grid);

      const chkWrap = ui.h('div', { class: 'kai-field' });
      chkWrap.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Включено' }));
      const chk = ui.h('input', {});
      chk.type = 'checkbox';
      chk.checked = !!cur.sleepReminder;
      chkWrap.appendChild(chk);
      grid.appendChild(chkWrap);

      const timeWrap = ui.h('div', { class: 'kai-field' });
      timeWrap.appendChild(ui.h('div', { class: 'kai-field-label', text: 'Время' }));
      const inTime = ui.h('input', { class: 'kai-input' });
      inTime.type = 'time';
      inTime.value = cur.sleepTime || REMINDER_DEFAULT_TIME;
      timeWrap.appendChild(inTime);
      grid.appendChild(timeWrap);

      saveFn = function () {
        const patch = { sleepReminder: !!chk.checked, sleepTime: inTime.value || REMINDER_DEFAULT_TIME };
        saveSettings(patch).then(function () {
          close();
          notice(patch.sleepReminder ? 'напоминание сна включено в ' + patch.sleepTime : 'напоминание сна выключено');
        });
      };
    },
    buttons: [
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } },
      { label: 'Отмена', kind: 'secondary' }
    ]
  });
}

async function hasSleepToday() {
  const list = await listYear(TABLE_SLEEP, new Date().getFullYear());
  const t = todayStr();
  for (let i = 0; i < list.length; i++) {
    if (String(list[i].date) === t) return true;
  }
  return false;
}

async function checkReminder() {
  const s = await loadSettings();
  if (!s.sleepReminder) return;
  const target = parseHM(s.sleepTime || REMINDER_DEFAULT_TIME);
  const now = nowMinutes();
  const t = todayStr();
  if (s.lastFired === t) return;
  if (target === null || now < target) return;
  if (await hasSleepToday()) return;
  notice('не забудьте отметить сон');
  await saveSettings({ lastFired: t });
}

function startReminder() {
  stopReminder();
  reminderFirstTimer = setTimeout(function () { checkReminder().catch(function () { }); }, REMINDER_FIRST_DELAY_MS);
  reminderTimer = setInterval(function () { checkReminder().catch(function () { }); }, REMINDER_TICK_MS);
}

function stopReminder() {
  if (reminderTimer) { clearInterval(reminderTimer); reminderTimer = null; }
  if (reminderFirstTimer) { clearTimeout(reminderFirstTimer); reminderFirstTimer = null; }
}

function registerTables() {
  const S = mod('storage');
  if (!S || typeof S.defineTable !== 'function') return;
  const defs = [
    { name: TABLE_SLEEP, folder: FOLDER_SLEEP, idPrefix: 'sl', version: 1, history: {}, columns: SLEEP_COLUMNS },
    { name: TABLE_PULSE, folder: FOLDER_PULSE, idPrefix: 'pl', version: 1, history: {}, columns: PULSE_COLUMNS },
    { name: TABLE_BP, folder: FOLDER_BP, idPrefix: 'bp', version: 1, history: {}, columns: BP_COLUMNS },
    { name: TABLE_TEMP, folder: FOLDER_TEMP, idPrefix: 'tm', version: 1, history: {}, columns: TEMP_COLUMNS }
  ];
  for (let i = 0; i < defs.length; i++) {
    try {
      S.defineTable(defs[i]);
    } catch (e) {
      // повторная регистрация — ок
    }
  }
}

function registerCommands() {
  if (commandsRegistered) return;
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  const add = function (id, name, fn) {
    try {
      plugin.addCommand({ id: id, name: name, callback: fn });
    } catch (e) {
      console.warn('[Kairos/vitals] команда ' + id, e);
    }
  };
  add('kairos-sleep', 'Сон: добавить', function () { openSleepModal(todayStr()); });
  add('kairos-pulse', 'Пульс: добавить', function () { openPulseModal(todayStr()); });
  add('kairos-bp', 'Давление: добавить', function () { openBpModal(todayStr()); });
  add('kairos-temp', 'Температура: добавить', function () { openTempModal(todayStr()); });
  add('kairos-vitals-selftest', 'Самотест сна и пульса', function () { openReport(); });
  commandsRegistered = true;
}

function init(p) {
  plugin = p;
  commandsRegistered = false;
  settingsCache = null;
  registerTables();
  wrapHealth();
  registerCommands();
  loadSettings().then(function () { startReminder(); }).catch(function () { });
}

function dispose() {
  stopReminder();
  plugin = null;
  commandsRegistered = false;
  settingsCache = null;
}

function checksToText(list, version) {
  const out = [];
  out.push('Версия ' + version + ' · Проверок: ' + list.length);
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    let tag = 'FAIL';
    if (c.status === 'ok') tag = 'OK';
    else if (c.status === 'warn') tag = 'WARN';
    out.push(tag + ' ' + c.name + (c.detail ? ' · ' + c.detail : ''));
  }
  return out.join('\n');
}

async function selfTest() {
  const list = [];
  const eq = function (name, got, want) {
    const same = String(got) === String(want);
    list.push({
      status: same ? 'ok' : 'fail',
      name: name,
      detail: same ? String(got) : ('получено ' + got + ' · ожидалось ' + want)
    });
  };
  const ok = function (name, cond, detail) {
    list.push({ status: cond ? 'ok' : 'fail', name: name, detail: detail || '' });
  };

  eq('PATCH_LABEL', PATCH_LABEL, 'KAI-PATCH-121V');
  eq('TABLE_SLEEP', TABLE_SLEEP, 'health.sleep');
  eq('TABLE_PULSE', TABLE_PULSE, 'health.pulse');
  eq('TABLE_BP', TABLE_BP, 'health.bp');
  eq('TABLE_TEMP', TABLE_TEMP, 'health.temperature');
  eq('WEEK_WINDOW = 7', WEEK_WINDOW, 7);
  eq('PULSE_CONTEXTS: 2', PULSE_CONTEXTS.length, 2);
  eq('TEMP_METHODS: 4', TEMP_METHODS.length, 4);
  eq('SLEEP_COLUMNS: 7', SLEEP_COLUMNS.length, 7);
  eq('PULSE_COLUMNS: 6', PULSE_COLUMNS.length, 6);
  eq('BP_COLUMNS: 7', BP_COLUMNS.length, 7);
  eq('TEMP_COLUMNS: 6', TEMP_COLUMNS.length, 6);

  eq('parseHM 07:30', parseHM('07:30'), 450);
  eq('parseHM 23:59', parseHM('23:59'), 1439);
  eq('parseHM 24:00', parseHM('24:00'), null);
  eq('parseHM пусто', parseHM(''), null);
  eq('parseHM мусор', parseHM('abc'), null);

  eq('sleepDuration 23:00 → 07:00', sleepDuration('23:00', '07:00'), 480);
  eq('sleepDuration 22:30 → 06:45', sleepDuration('22:30', '06:45'), 495);
  eq('sleepDuration 01:00 → 08:00', sleepDuration('01:00', '08:00'), 420);
  eq('sleepDuration без времени', sleepDuration('', ''), null);

  eq('sleepDurationLabel 450', sleepDurationLabel(450), '7 ч 30 мин');
  eq('sleepDurationLabel 480', sleepDurationLabel(480), '8 ч');
  eq('sleepDurationLabel 30', sleepDurationLabel(30), '30 мин');
  eq('sleepDurationLabel null', sleepDurationLabel(null), '—');

  eq('sleepQualityLabel 90', sleepQualityLabel(90), 'Отличный');
  eq('sleepQualityLabel 75', sleepQualityLabel(75), 'Хороший');
  eq('sleepQualityLabel 60', sleepQualityLabel(60), 'Средний');
  eq('sleepQualityLabel 30', sleepQualityLabel(30), 'Плохой');

  eq('bpCategory 120/80', bpCategory(120, 80).code, 'h1');
  eq('bpCategory 110/70', bpCategory(110, 70).code, 'normal');
  eq('bpCategory 125/75', bpCategory(125, 75).code, 'elevated');
  eq('bpCategory 135/85', bpCategory(135, 85).code, 'h1');
  eq('bpCategory 145/92', bpCategory(145, 92).code, 'h2');
  eq('bpCategory 185/125', bpCategory(185, 125).code, 'crisis');
  eq('bpCategory 85/55', bpCategory(85, 55).code, 'low');

  eq('tempCategory 36,6', tempCategory(366).code, 'normal');
  eq('tempCategory 34,8', tempCategory(348).code, 'hypo');
  eq('tempCategory 37,4', tempCategory(374).code, 'sub');
  eq('tempCategory 38,5', tempCategory(385).code, 'fever');
  eq('tempCategory 39,2', tempCategory(392).code, 'high');

  eq('tempFormat 366', tempFormat(366), '36,6 °C');
  eq('tempFormat 385', tempFormat(385), '38,5 °C');

  eq('avgNumber пусто', avgNumber([]), null);
  eq('avgNumber [1,2,3]', avgNumber([1, 2, 3]), 2);
  eq('avgNumber с мусором', avgNumber(['10', '', '20', 'abc']), 15);

  eq('addDaysStr 24 → +7', addDaysStr('2026-11-24', 7), '2026-12-01');
  eq('addDaysStr 01 → -1', addDaysStr('2026-12-01', -1), '2026-11-30');

  eq('yearsBetween один', yearsBetween('2026-01-01', '2026-12-31').length, 1);
  eq('yearsBetween два', yearsBetween('2025-12-25', '2026-01-05').length, 2);

  eq('validateSleep OK', validateSleep({ date: '2026-11-24', bedtime: '23:00', wake: '07:00', duration_min: 480, quality: 80 }).length, 0);
  ok('validateSleep без даты', validateSleep({ date: '', bedtime: '23:00', wake: '07:00', duration_min: 480, quality: 70 }).length > 0);
  eq('validatePulse OK', validatePulse({ date: '2026-11-24', bpm: 65, context: 'morning' }).length, 0);
  ok('validatePulse плохой bpm', validatePulse({ date: '2026-11-24', bpm: 300, context: 'morning' }).length > 0);
  ok('validatePulse плохой контекст', validatePulse({ date: '2026-11-24', bpm: 65, context: 'zzz' }).length > 0);
  eq('validateBp OK', validateBp({ date: '2026-11-24', systolic: 120, diastolic: 80 }).length, 0);
  ok('validateBp плохая систола', validateBp({ date: '2026-11-24', systolic: 400, diastolic: 80 }).length > 0);
  eq('validateTemp OK', validateTemp({ date: '2026-11-24', value: 366, method: 'axillary' }).length, 0);
  ok('validateTemp плохое значение', validateTemp({ date: '2026-11-24', value: 500 }).length > 0);

  const savedPlugin = plugin;
  plugin = null;
  eq('wrapHealth без модулей', wrapHealth(), false);
  plugin = savedPlugin;

  return list;
}

async function openReport() {
  const ui = mod('ui');
  const version = (plugin && plugin.manifest && plugin.manifest.version) ? plugin.manifest.version : '0.12.1';
  const list = await selfTest();
  const txt = checksToText(list, version);
  if (!ui || !ui.openModal) {
    console.log(txt);
    return txt;
  }
  let okCount = 0;
  let failCount = 0;
  let warnCount = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i].status === 'ok') okCount += 1;
    else if (list[i].status === 'warn') warnCount += 1;
    else failCount += 1;
  }
  ui.openModal({
    title: 'Самотест сна и пульса · ' + version,
    width: 780,
    content: function (body) {
      body.appendChild(ui.h('div', {
        class: 'kai-hint',
        text: 'Проверок: ' + list.length + ' · OK ' + okCount + ' · WARN ' + warnCount + ' · FAIL ' + failCount
      }));
      const box = ui.h('div', { class: 'kai-lab-check-list kai-mt' });
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const row = ui.h('div', { class: 'kai-lab-check-row' });
        const ico = ui.h('div', { class: 'kai-lab-check-ico is-' + c.status });
        if (typeof ui.icon === 'function') {
          const el = ui.icon(c.status === 'ok' ? 'check' : (c.status === 'warn' ? 'alert' : 'x'));
          if (el) ico.appendChild(el);
        }
        row.appendChild(ico);
        const main = ui.h('div', { class: 'kai-lab-check-main' });
        main.appendChild(ui.h('div', { class: 'kai-lab-check-name', text: c.name }));
        if (c.detail) main.appendChild(ui.h('div', { class: 'kai-lab-check-detail', text: c.detail }));
        row.appendChild(main);
        box.appendChild(row);
      }
      body.appendChild(box);
      const copy = ui.button('Копировать отчёт', {
        kind: 'primary',
        icon: 'copy',
        onClick: function () {
          const S = mod('storage');
          if (S && typeof S.copyText === 'function') S.copyText(txt);
          else if (typeof navigator !== 'undefined' && navigator.clipboard) navigator.clipboard.writeText(txt);
        }
      });
      const row = ui.h('div', { class: 'kai-row kai-mt' });
      row.appendChild(copy);
      body.appendChild(row);
    },
    buttons: [{ label: 'Закрыть', kind: 'secondary' }]
  });
  return txt;
}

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
  openSleepModal: openSleepModal,
  openPulseModal: openPulseModal,
  openBpModal: openBpModal,
  openTempModal: openTempModal,
  openHistoryModal: openHistoryModal,
  openReminderToggle: openReminderToggle,
  sleepDuration: sleepDuration,
  sleepDurationLabel: sleepDurationLabel,
  sleepQualityLabel: sleepQualityLabel,
  bpCategory: bpCategory,
  tempCategory: tempCategory,
  tempFormat: tempFormat,
  avgNumber: avgNumber,
  parseHM: parseHM,
  validateSleep: validateSleep,
  validatePulse: validatePulse,
  validateBp: validateBp,
  validateTemp: validateTemp,
  listYear: listYear,
  listRecent: listRecent,
  wrapHealth: wrapHealth,
  TABLE_SLEEP: TABLE_SLEEP,
  TABLE_PULSE: TABLE_PULSE,
  TABLE_BP: TABLE_BP,
  TABLE_TEMP: TABLE_TEMP,
  PULSE_CONTEXTS: PULSE_CONTEXTS,
  TEMP_METHODS: TEMP_METHODS,
  PATCH_LABEL: PATCH_LABEL
};