// KAIROS OS · modules/notify.js · 0.11.9
// KAI-PATCH-119N · Уведомления: лекарства, привычки, дневник, задачи, дни рождения, тело, словарь

const PATCH_LABEL = 'KAI-PATCH-119N';
const SETTINGS_KEY = 'notify';
const TICK_MS = 5 * 60 * 1000;
const LOOKBACK_MIN = 60;
const NOTIFICATION_TTL_MS = 10000;
const CANONICAL_YEAR = 2000;
const BIRTHDAY_AHEAD_DAYS = 3;

const TABLE_COURSES = 'health.courses';
const TABLE_INTAKES = 'health.intakes';
const TABLE_MEDS = 'health.meds';
const TABLE_HABITS = 'habits.list';
const TABLE_MARKS = 'habits.marks';
const TABLE_JOURNAL = 'journals.entries';
const TABLE_TASKS = 'goals.tasks';
const TABLE_CONTACTS = 'people.contacts';
const TABLE_BODY = 'body.measure';
const TABLE_CARDS = 'dict.cards';

const SCHEDULE_TIMES = {
  once_daily: ['08:00'],
  twice_daily: ['08:00', '20:00'],
  thrice_daily: ['08:00', '14:00', '20:00'],
  every_8h: ['06:00', '14:00', '22:00'],
  every_12h: ['08:00', '20:00'],
  custom: []
};

// Описание типов: порядок отображения сохраняется
const TYPES = [
  { key: 'meds',     label: 'Лекарства',           hint: 'По расписанию курсов приёма',        defaultOn: true,  defaultTime: '' },
  { key: 'habits',   label: 'Привычки вечером',    hint: 'Если остались неотмеченные',         defaultOn: true,  defaultTime: '20:00' },
  { key: 'journal',  label: 'Дневник вечером',     hint: 'Если день не заполнен',              defaultOn: true,  defaultTime: '21:00' },
  { key: 'tasks',    label: 'Задачи утром',        hint: 'Просроченные и на сегодня',          defaultOn: true,  defaultTime: '08:00' },
  { key: 'birthdays',label: 'Дни рождения',        hint: 'За 3 дня и в день рождения',         defaultOn: true,  defaultTime: '09:00' },
  { key: 'body',     label: 'Замеры тела',         hint: 'Если нет неделю',                    defaultOn: false, defaultTime: '10:00', weekday: 0 },
  { key: 'vocab',    label: 'Словарь',             hint: 'Карточки к повторению',              defaultOn: false, defaultTime: '19:00' }
];

let plugin = null;
let ui = null;
let timer = null;
let busy = false;
let settings = defaultSettings();
let commandsRegistered = false;

function defaultSettings() {
  const items = {};
  TYPES.forEach(function (t) {
    items[t.key] = { on: !!t.defaultOn, time: t.defaultTime || '08:00' };
  });
  return { enabled: false, requestedOnce: false, items: items, lastFired: {} };
}

function init(p) {
  plugin = p || null;
  const M = p && p.pg && p.pg.modules;
  ui = resolveMod(M, 'ui');

  try { loadSettings().then(function () {
    if (settings.enabled) startTimer();
  }); } catch (e) { console.warn('[Kairos/notify] loadSettings:', e); }

  try { wrapHQ(); } catch (e) { console.warn('[Kairos/notify] wrap:', e); }
  try { registerCommands(); } catch (e) { console.warn('[Kairos/notify] команды:', e); }

  setTimeout(function () { try { tick(); } catch (e) { } }, 25000);
}

function dispose() {
  stopTimer();
  plugin = null;
  ui = null;
}

function resolveMod(M, name) {
  if (!M) return null;
  if (typeof M.get === 'function') return M.get(name) || null;
  return M[name] || null;
}

function mod(name) {
  const M = plugin && plugin.pg && plugin.pg.modules;
  return resolveMod(M, name);
}

function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function pad2(n) { return (n < 10 ? '0' : '') + n; }

function minutesNow() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function parseHHMM(s) {
  const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (!isFinite(hh) || !isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

// ---------- Notification API ----------

function isSupported() {
  try { return typeof Notification !== 'undefined' && typeof Notification === 'function'; }
  catch (e) { return false; }
}

function permission() {
  if (!isSupported()) return 'unsupported';
  try { return Notification.permission || 'default'; } catch (e) { return 'error'; }
}

async function requestPermission() {
  if (!isSupported()) return 'unsupported';
  if (permission() === 'granted') return 'granted';
  if (permission() === 'denied') return 'denied';
  try {
    const p = await Notification.requestPermission();
    return p || 'default';
  } catch (e) { return 'error'; }
}

function show(title, body) {
  if (!isSupported()) return false;
  if (permission() !== 'granted') return false;
  try {
    const n = new Notification(String(title || 'Kairos OS'), {
      body: String(body || ''),
      silent: false,
      tag: 'kairos-' + Date.now()
    });
    n.onclick = function () {
      try { if (typeof window !== 'undefined' && window.focus) window.focus(); } catch (e) { }
      try { n.close(); } catch (e) { }
    };
    setTimeout(function () { try { n.close(); } catch (e) { } }, NOTIFICATION_TTL_MS);
    return true;
  } catch (e) {
    console.warn('[Kairos/notify] show:', e);
    return false;
  }
}

// ---------- утилиты данных ----------

async function openAll(name, year) {
  const S = mod('storage');
  if (!S || typeof S.open !== 'function') return [];
  let t = null;
  try { t = await S.open(name, Number(year)); } catch (e) { t = null; }
  if (!t || typeof t.all !== 'function') return [];
  const a = t.all();
  return Array.isArray(a) ? a : [];
}

function plural(n, one, few, many) {
  const a = Math.abs(Number(n)) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

function daysUntilBirthday(birthdate, todayIso) {
  if (!birthdate) return null;
  const m = String(birthdate).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const todayM = String(todayIso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!todayM) return null;
  const y = parseInt(todayM[1], 10);
  const mo = parseInt(m[2], 10);
  const dy = parseInt(m[3], 10);
  let next = new Date(y, mo - 1, dy);
  const today = new Date(y, parseInt(todayM[2], 10) - 1, parseInt(todayM[3], 10));
  if (next < today) next = new Date(y + 1, mo - 1, dy);
  const diff = Math.round((next - today) / 86400000);
  return diff;
}

// ---------- проверки по типам ----------

async function checkMeds() {
  const S = mod('storage');
  if (!S || typeof S.open !== 'function') return null;

  const today = todayStr();
  const year = parseInt(today.slice(0, 4), 10);
  const nowMin = minutesNow();

  const courses = (await openAll(TABLE_COURSES, CANONICAL_YEAR)).filter(function (c) {
    if (c.active === 0 || c.active === '0') return false;
    if (c.start && c.start > today) return false;
    if (c.end && c.end < today) return false;
    return true;
  });
  if (!courses.length) return null;

  const meds = await openAll(TABLE_MEDS, CANONICAL_YEAR);
  const medById = {};
  meds.forEach(function (m) { medById[m.id] = m; });

  const intakes = await openAll(TABLE_INTAKES, year);
  const takenSet = {};
  intakes.forEach(function (r) {
    if (r.date !== today) return;
    if ((r.status || '') !== 'taken') return;
    takenSet[(r.course || '') + '|' + (r.time || '')] = 1;
  });

  const due = [];
  courses.forEach(function (c) {
    const raw = String(c.times || '').split(/[,;]/);
    const times = raw.map(function (s) { return s.trim(); }).filter(Boolean);
    const points = times.length ? times : (SCHEDULE_TIMES[c.schedule] || []);
    points.forEach(function (tm) {
      const p = parseHHMM(tm);
      if (p == null) return;
      const diff = nowMin - p;
      if (diff < 0 || diff > LOOKBACK_MIN) return;
      if (takenSet[(c.id || '') + '|' + tm] === 1) return;
      const med = medById[c.med] || {};
      due.push({ courseId: c.id || '', medName: med.name || '(лекарство)', dose: c.dose || med.dosage || '', time: tm });
    });
  });

  if (!due.length) return null;
  if (due.length === 1) {
    return { title: 'Пора принять ' + due[0].medName, body: due[0].time + (due[0].dose ? ' · ' + due[0].dose : ''), tag: 'meds-' + due[0].courseId + '-' + due[0].time };
  }
  return {
    title: 'Пора принять лекарства: ' + due.length,
    body: due.slice(0, 5).map(function (d) { return d.time + ' ' + d.medName; }).join('; '),
    tag: 'meds-' + due.map(function (d) { return d.courseId + d.time; }).join('-')
  };
}

async function checkHabits() {
  const year = parseInt(todayStr().slice(0, 4), 10);
  const list = (await openAll(TABLE_HABITS, CANONICAL_YEAR)).filter(function (h) { return !h.archived; });
  if (!list.length) return null;
  const marks = (await openAll(TABLE_MARKS, year)).filter(function (m) { return m.date === todayStr(); });
  const set = {};
  marks.forEach(function (m) { if (m.habit) set[m.habit] = 1; });
  const missing = list.filter(function (h) { return !set[h.id]; });
  if (!missing.length) return null;
  return {
    title: 'Осталось ' + missing.length + ' ' + plural(missing.length, 'привычка', 'привычки', 'привычек'),
    body: missing.slice(0, 4).map(function (h) { return h.title; }).join('; ') + (missing.length > 4 ? '…' : ''),
    tag: 'habits-' + todayStr()
  };
}

async function checkJournal() {
  const today = todayStr();
  const year = parseInt(today.slice(0, 4), 10);
  const marks = (await openAll(TABLE_JOURNAL, year)).filter(function (r) {
    return r.kind === 'day' && r.ref === today;
  });
  if (marks.length) return null;
  return { title: 'Дневник дня не заполнен', body: 'Пять вопросов — пять минут вечером.', tag: 'journal-' + today };
}

async function checkTasks() {
  const today = todayStr();
  const year = parseInt(today.slice(0, 4), 10);
  const tasks = (await openAll(TABLE_TASKS, year)).filter(function (t) {
    return !t.done;
  });
  if (!tasks.length) return null;
  const overdue = tasks.filter(function (t) { return t.due && t.due < today; });
  const todayList = tasks.filter(function (t) { return t.due === today; });
  if (!overdue.length && !todayList.length) return null;

  const parts = [];
  if (overdue.length) parts.push('просрочено ' + overdue.length);
  if (todayList.length) parts.push('на сегодня ' + todayList.length);

  return {
    title: 'Задачи: ' + parts.join(' · '),
    body: overdue.length ? (overdue[0].title || 'просроченная задача') : (todayList[0].title || 'задача на сегодня'),
    tag: 'tasks-' + today
  };
}

async function checkBirthdays() {
  const today = todayStr();
  const contacts = (await openAll(TABLE_CONTACTS, CANONICAL_YEAR)).filter(function (c) { return !c.archived && c.birthdate; });
  if (!contacts.length) return null;
  const hits = [];
  contacts.forEach(function (c) {
    const d = daysUntilBirthday(c.birthdate, today);
    if (d == null) return;
    if (d >= 0 && d <= BIRTHDAY_AHEAD_DAYS) hits.push({ name: c.name || '(без имени)', days: d });
  });
  if (!hits.length) return null;
  hits.sort(function (a, b) { return a.days - b.days; });
  const first = hits[0];
  let when = '';
  if (first.days === 0) when = 'сегодня';
  else if (first.days === 1) when = 'завтра';
  else when = 'через ' + first.days + ' ' + plural(first.days, 'день', 'дня', 'дней');
  const title = 'День рождения ' + when + ': ' + first.name;
  const body = hits.length > 1 ? ('Ещё ' + (hits.length - 1) + ' ' + plural(hits.length - 1, 'человек', 'человека', 'человек') + ' на этой неделе') : '';
  return { title: title, body: body, tag: 'birthdays-' + today };
}

async function checkBody() {
  const year = parseInt(todayStr().slice(0, 4), 10);
  const all = await openAll(TABLE_BODY, year);
  if (!all.length) return null;
  let last = '';
  all.forEach(function (r) {
    const d = String(r.date || r.created || '');
    if (d > last) last = d;
  });
  if (!last) return null;
  const today = new Date();
  const dayMs = 86400000;
  const lastDate = new Date(last + 'T00:00:00');
  const diff = Math.round((today - lastDate) / dayMs);
  if (diff < 7) return null;
  return {
    title: 'Пора замерить тело',
    body: 'Последний замер: ' + last + ' · ' + diff + ' ' + plural(diff, 'день', 'дня', 'дней') + ' назад',
    tag: 'body-' + todayStr()
  };
}

async function checkVocab() {
  const today = todayStr();
  const year = parseInt(today.slice(0, 4), 10);
  const cards = (await openAll(TABLE_CARDS, year)).filter(function (c) {
    return c.due && c.due <= today;
  });
  if (!cards.length) return null;
  return {
    title: 'Словарь: ' + cards.length + ' ' + plural(cards.length, 'карточка', 'карточки', 'карточек') + ' к повторению',
    body: 'Откройте раздел «Словари» и нажмите «Повторять».',
    tag: 'vocab-' + today
  };
}

const CHECKERS = {
  meds: checkMeds,
  habits: checkHabits,
  journal: checkJournal,
  tasks: checkTasks,
  birthdays: checkBirthdays,
  body: checkBody,
  vocab: checkVocab
};

// ---------- тиковая логика ----------

async function tick() {
  if (busy) return;
  if (!settings.enabled) return;
  if (permission() !== 'granted') return;
  busy = true;
  try {
    const today = todayStr();
    const nowMin = minutesNow();

    // Лекарства — быстрый тик
    const medsCfg = settings.items.meds || {};
    if (medsCfg.on) {
      try {
        const r = await checkMeds();
        if (r) {
          const sig = r.tag || 'meds-today';
          if (settings.lastFired['meds:sig'] !== sig) {
            if (show(r.title, r.body)) {
              settings.lastFired['meds:sig'] = sig;
              await saveSettings();
            }
          }
        }
      } catch (e) { console.warn('[Kairos/notify] meds:', e); }
    }

    // Ежедневные типы
    for (let i = 0; i < TYPES.length; i++) {
      const t = TYPES[i];
      if (t.key === 'meds') continue;
      const cfg = settings.items[t.key];
      if (!cfg || !cfg.on) continue;

      const due = parseHHMM(cfg.time);
      if (due == null) continue;
      if (nowMin < due) continue;
      if (settings.lastFired[t.key] === today) continue;

      if (t.weekday != null) {
        const wd = new Date().getDay();
        if (wd !== t.weekday) continue;
      }

      const checker = CHECKERS[t.key];
      if (typeof checker !== 'function') continue;
      try {
        const r = await checker();
        if (!r) continue;
        if (show(r.title, r.body)) {
          settings.lastFired[t.key] = today;
          await saveSettings();
        }
      } catch (e) {
        console.warn('[Kairos/notify] ' + t.key + ':', e);
      }
    }
  } finally {
    busy = false;
  }
}

function startTimer() {
  stopTimer();
  timer = setInterval(function () { try { tick(); } catch (e) { } }, TICK_MS);
  try { tick(); } catch (e) { }
}

function stopTimer() {
  if (timer) { clearInterval(timer); timer = null; }
}

// ---------- настройки ----------

async function loadSettings() {
  if (!plugin || typeof plugin.loadData !== 'function') return;
  try {
    const data = await plugin.loadData();
    if (data && data[SETTINGS_KEY]) {
      const raw = data[SETTINGS_KEY];
      settings.enabled = !!raw.enabled;
      settings.requestedOnce = !!raw.requestedOnce;
      settings.lastFired = (raw.lastFired && typeof raw.lastFired === 'object') ? raw.lastFired : {};
      const items = (raw.items && typeof raw.items === 'object') ? raw.items : {};
      TYPES.forEach(function (t) {
        const saved = items[t.key] || {};
        settings.items[t.key] = {
          on: (saved.on != null ? !!saved.on : !!t.defaultOn),
          time: (saved.time || t.defaultTime || '08:00')
        };
      });
    }
  } catch (e) { }
}

async function saveSettings() {
  if (!plugin || typeof plugin.loadData !== 'function') return;
  try {
    const data = (await plugin.loadData()) || {};
    data[SETTINGS_KEY] = {
      enabled: !!settings.enabled,
      requestedOnce: !!settings.requestedOnce,
      items: settings.items,
      lastFired: settings.lastFired
    };
    if (typeof plugin.saveData === 'function') await plugin.saveData(data);
  } catch (e) { }
}

// ---------- интерфейс ----------

function permText(p) {
  if (p === 'granted') return 'разрешение получено';
  if (p === 'denied') return 'запрещено в системе';
  if (p === 'unsupported') return 'не поддерживается';
  if (p === 'error') return 'ошибка запроса';
  return 'разрешение не запрошено';
}

function renderNotifyBlock(u) {
  if (!u) return null;
  const wrap = u.h('div', { class: 'kai-notify kai-mt' });

  wrap.appendChild(u.h('div', { class: 'kai-card-title', text: 'Уведомления Windows' }));

  const status = u.h('div', { class: 'kai-notify-row' });
  wrap.appendChild(status);

  const btns = u.h('div', { class: 'kai-row kai-mt' });
  wrap.appendChild(btns);

  const hint = u.h('div', { class: 'kai-notify-hint', text: 'Проверка расписания каждые 5 минут. Уведомления приходят только при открытом Obsidian.' });
  wrap.appendChild(hint);

  function refresh() {
    if (!u) return;
    u.clear(status);
    u.clear(btns);

    if (!isSupported()) {
      status.appendChild(u.h('div', { class: 'kai-notch-badge is-off', text: 'Недоступно' }));
      status.appendChild(u.h('div', { class: 'kai-notify-hint', text: 'Браузерное окружение не поддерживает Notification API.' }));
      return;
    }

    const perm = permission();
    const on = settings.enabled && perm === 'granted';
    let enabledCount = 0;
    TYPES.forEach(function (t) { if (settings.items[t.key] && settings.items[t.key].on) enabledCount++; });

    status.appendChild(u.h('div', { class: 'kai-notch-badge ' + (on ? 'is-on' : 'is-off'), text: on ? 'Включены' : 'Выключены' }));
    status.appendChild(u.h('div', { class: 'kai-notify-hint', text: 'Разрешение: ' + permText(perm) + ' · активно типов: ' + enabledCount + ' из ' + TYPES.length }));

    if (!settings.enabled) {
      btns.appendChild(u.button('Включить', { kind: 'primary', icon: 'bolt', onClick: async function () {
        const p = await requestPermission();
        if (p === 'granted') {
          settings.enabled = true;
          settings.requestedOnce = true;
          await saveSettings();
          startTimer();
        } else {
          settings.enabled = false;
          await saveSettings();
        }
        refresh();
      } }));
    } else {
      btns.appendChild(u.button('Выключить', { kind: 'secondary', icon: 'x', onClick: async function () {
        settings.enabled = false;
        await saveSettings();
        stopTimer();
        refresh();
      } }));
    }

    btns.appendChild(u.button('Настроить', { kind: 'ghost', icon: 'sparkle', onClick: function () { openSettings(); } }));

    if (perm === 'granted') {
      btns.appendChild(u.button('Тест', { kind: 'ghost', icon: 'check', onClick: function () {
        show('Kairos OS · проверка', 'Это тестовое уведомление. Всё работает.');
      } }));
    }
  }

  refresh();
  return wrap;
}

function openSettings() {
  if (!ui) return;

  ui.openModal({
    title: 'Уведомления',
    width: 720,
    content: function (body, close) {
      body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Каждый тип уведомлений срабатывает один раз в день после указанного времени.' }));

      const list = ui.h('div', { class: 'kai-mt' });
      body.appendChild(list);

      function redraw() {
        ui.clear(list);
        TYPES.forEach(function (t) {
          const cfg = settings.items[t.key] || { on: false, time: '08:00' };
          const row = ui.h('div', { class: 'kai-notify-type' });

          const chk = ui.h('input', { type: 'checkbox', class: 'kai-notify-check' });
          chk.checked = !!cfg.on;
          chk.addEventListener('change', function () {
            cfg.on = !!chk.checked;
            settings.items[t.key] = cfg;
            saveSettings();
          });

          const labelWrap = ui.h('div', { class: 'kai-notify-type-main' },
            ui.h('div', { class: 'kai-notify-type-label', text: t.label }),
            ui.h('div', { class: 'kai-notify-hint', text: t.hint })
          );

          const right = ui.h('div', { class: 'kai-notify-type-right' });

          if (t.key === 'meds') {
            right.appendChild(ui.h('div', { class: 'kai-notch-badge is-on', text: 'по расписанию' }));
          } else {
            const timeInput = ui.h('input', { type: 'time', class: 'kai-input kai-notify-time' });
            timeInput.value = cfg.time || '08:00';
            timeInput.addEventListener('change', function () {
              cfg.time = timeInput.value || '08:00';
              settings.items[t.key] = cfg;
              saveSettings();
            });
            right.appendChild(timeInput);

            const test = ui.button('Тест', { kind: 'ghost', icon: 'check', small: true, onClick: async function () {
              const checker = CHECKERS[t.key];
              if (typeof checker !== 'function') return;
              try {
                const r = await checker();
                if (r) show(r.title, r.body);
                else show('Kairos OS · ' + t.label, 'Сейчас нечего уведомлять — это нормально.');
              } catch (e) {
                show('Kairos OS · ' + t.label, 'Ошибка проверки: ' + String((e && e.message) || e));
              }
            } });
            right.appendChild(test);
          }

          row.appendChild(chk);
          row.appendChild(labelWrap);
          row.appendChild(right);
          list.appendChild(row);
        });
      }

      redraw();

      body.appendChild(ui.h('div', { class: 'kai-well-note kai-mt', text: 'Уведомления приходят только при открытом Obsidian. Справочная информация, не медицинская рекомендация.' }));
    },
    buttons: [{ label: 'Готово', kind: 'primary' }]
  });
}

// ---------- обёртка Штаба ----------

function findSection(node, id, depth) {
  if (!node || depth > 5) return null;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const r = findSection(node[i], id, depth + 1);
      if (r) return r;
    }
    return null;
  }
  if (typeof node !== 'object') return null;
  if (node.id === id) return node;
  const kids = node.items || node.sections || node.list || node.children;
  if (Array.isArray(kids)) return findSection(kids, id, depth + 1);
  return null;
}

function wrapHQ() {
  const v = mod('views');
  if (!v || !v.NAV) return false;
  const sec = findSection(v.NAV, 'hq', 0);
  if (!sec || typeof sec.render !== 'function') return false;
  if (sec.__notifyWrapped) return true;

  const orig = sec.render;
  sec.render = function (body, ctx, M) {
    const r = orig.call(sec, body, ctx, M);
    const finish = function () {
      try {
        const u = (ctx && ctx.ui) || mod('ui');
        const box = renderNotifyBlock(u);
        if (box && body && body.appendChild) body.appendChild(box);
      } catch (e) {
        console.warn('[Kairos/notify] render block:', e);
      }
    };
    if (r && typeof r.then === 'function') return r.then(finish, finish);
    finish();
    return r;
  };
  sec.__notifyWrapped = true;
  return true;
}

// ---------- команды ----------

function registerCommands() {
  if (commandsRegistered) return;
  if (!plugin || typeof plugin.addCommand !== 'function') return;

  plugin.addCommand({ id: 'kairos-notify-settings', name: 'Уведомления: настройки', callback: function () { openSettings(); } });
  plugin.addCommand({ id: 'kairos-notify-test', name: 'Уведомления: тестовое', callback: function () {
    const ok = show('Kairos OS · проверка', 'Это тестовое системное уведомление.');
    if (!ok && ui) {
      ui.openModal({
        title: 'Уведомления',
        width: 480,
        content: function (body) {
          body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Разрешение не получено или Notification недоступен. Откройте «Уведомления: настройки» и включите.' }));
        },
        buttons: [{ label: 'Закрыть', kind: 'secondary' }]
      });
    }
  } });
  plugin.addCommand({ id: 'kairos-notify-selftest', name: 'Самотест уведомлений', callback: function () {
    const r = selfTest();
    console.log('[Kairos/notify] самотест: ' + r.ok + ' из ' + r.total);
    r.checks.forEach(function (c) { if (!c.ok) console.warn('[Kairos/notify] FAIL ' + c.name + ' · ' + c.info); });
    openReport();
  } });

  commandsRegistered = true;
  console.log('[Kairos/notify] команды зарегистрированы');
}

// ---------- самотест ----------

function selfTest() {
  const checks = [];
  function add(name, fn) {
    let ok = false, info = '';
    try {
      const r = fn();
      if (r && typeof r === 'object' && 'ok' in r) { ok = !!r.ok; info = r.info || ''; }
      else { ok = !!r; }
    } catch (e) { ok = false; info = String((e && e.message) || e); }
    checks.push({ name: name, ok: ok, info: info });
  }

  add('PATCH_LABEL', function () { return { ok: PATCH_LABEL === 'KAI-PATCH-119N', info: PATCH_LABEL }; });
  add('TYPES: 7 типов', function () { return { ok: TYPES.length === 7, info: String(TYPES.length) }; });
  add('TYPES: meds первым', function () { return { ok: TYPES[0].key === 'meds', info: TYPES[0].key }; });
  add('TYPES: habits второй', function () { return { ok: TYPES[1].key === 'habits', info: TYPES[1].key }; });
  add('TYPES: body имеет weekday', function () {
    const t = TYPES.filter(function (x) { return x.key === 'body'; })[0];
    return { ok: !!t && t.weekday === 0, info: t ? String(t.weekday) : '' };
  });
  add('TYPES: у каждого key и label', function () {
    const bad = TYPES.filter(function (t) { return !t.key || !t.label; });
    return { ok: bad.length === 0, info: bad.length ? 'плохих: ' + bad.length : 'все корректны' };
  });

  add('parseHHMM: 08:00 → 480', function () { return { ok: parseHHMM('08:00') === 480, info: String(parseHHMM('08:00')) }; });
  add('parseHHMM: 21:30 → 1290', function () { return { ok: parseHHMM('21:30') === 1290, info: String(parseHHMM('21:30')) }; });
  add('parseHHMM: 24:00 → null', function () { return { ok: parseHHMM('24:00') === null, info: String(parseHHMM('24:00')) }; });
  add('parseHHMM: пусто → null', function () { return { ok: parseHHMM('') === null, info: String(parseHHMM('')) }; });

  add('defaultSettings имеет 7 items', function () {
    const d = defaultSettings();
    return { ok: Object.keys(d.items).length === 7, info: String(Object.keys(d.items).length) };
  });
  add('defaultSettings: meds включён', function () {
    const d = defaultSettings();
    return { ok: d.items.meds.on === true, info: String(d.items.meds.on) };
  });
  add('defaultSettings: body выключен', function () {
    const d = defaultSettings();
    return { ok: d.items.body.on === false, info: String(d.items.body.on) };
  });
  add('defaultSettings: lastFired пуст', function () {
    const d = defaultSettings();
    return { ok: Object.keys(d.lastFired).length === 0, info: String(Object.keys(d.lastFired).length) };
  });

  add('plural: 1 привычка', function () { return { ok: plural(1, 'привычка', 'привычки', 'привычек') === 'привычка', info: plural(1, 'привычка', 'привычки', 'привычек') }; });
  add('plural: 3 привычки', function () { return { ok: plural(3, 'привычка', 'привычки', 'привычек') === 'привычки', info: plural(3, 'привычка', 'привычки', 'привычек') }; });
  add('plural: 11 привычек', function () { return { ok: plural(11, 'привычка', 'привычки', 'привычек') === 'привычек', info: plural(11, 'привычка', 'привычки', 'привычек') }; });
  add('plural: 21 день', function () { return { ok: plural(21, 'день', 'дня', 'дней') === 'день', info: plural(21, 'день', 'дня', 'дней') }; });

  add('daysUntilBirthday: 2020-11-25 на 24.11 → 1', function () {
    return { ok: daysUntilBirthday('2020-11-25', '2026-11-24') === 1, info: String(daysUntilBirthday('2020-11-25', '2026-11-24')) };
  });
  add('daysUntilBirthday: 2020-11-24 на 24.11 → 0', function () {
    return { ok: daysUntilBirthday('2020-11-24', '2026-11-24') === 0, info: String(daysUntilBirthday('2020-11-24', '2026-11-24')) };
  });
  add('daysUntilBirthday: 2020-11-20 на 24.11 → следующий год', function () {
    const v = daysUntilBirthday('2020-11-20', '2026-11-24');
    return { ok: v != null && v > 300, info: String(v) };
  });
  add('daysUntilBirthday: пусто → null', function () {
    return { ok: daysUntilBirthday('', '2026-11-24') === null, info: String(daysUntilBirthday('', '2026-11-24')) };
  });

  add('CHECKERS: 7 проверок', function () {
    return { ok: Object.keys(CHECKERS).length === 7, info: String(Object.keys(CHECKERS).length) };
  });
  add('CHECKERS: все функции', function () {
    const bad = Object.keys(CHECKERS).filter(function (k) { return typeof CHECKERS[k] !== 'function'; });
    return { ok: bad.length === 0, info: bad.length ? bad.join(',') : 'все функции' };
  });
  add('isSupported возвращает boolean', function () { return { ok: typeof isSupported() === 'boolean', info: String(isSupported()) }; });
  add('permission возвращает строку', function () { return { ok: typeof permission() === 'string', info: permission() }; });
  add('permText: granted', function () { return { ok: permText('granted').indexOf('получено') >= 0, info: permText('granted') }; });

  add('findSection находит hq', function () {
    const v = mod('views');
    if (!v || !v.NAV) return { ok: false, info: 'views недоступен' };
    return { ok: !!findSection(v.NAV, 'hq', 0), info: 'найден' };
  });
  add('раздел hq обёрнут', function () {
    const v = mod('views');
    if (!v || !v.NAV) return { ok: false, info: 'views недоступен' };
    const sec = findSection(v.NAV, 'hq', 0);
    return { ok: !!(sec && sec.__notifyWrapped), info: sec ? String(!!sec.__notifyWrapped) : '' };
  });

  add('таблицы объявлены корректно', function () {
    const names = [TABLE_COURSES, TABLE_INTAKES, TABLE_MEDS, TABLE_HABITS, TABLE_MARKS, TABLE_JOURNAL, TABLE_TASKS, TABLE_CONTACTS, TABLE_BODY, TABLE_CARDS];
    const bad = names.filter(function (n) { return !/^[a-z]+\.[a-z]+$/.test(n); });
    return { ok: bad.length === 0, info: bad.length ? bad.join(',') : 'все верны' };
  });

  const okCount = checks.filter(function (c) { return c.ok; }).length;
  return { checks: checks, ok: okCount, total: checks.length };
}

function openReport() {
  const r = selfTest();
  if (!ui) return;
  const rows = r.checks.map(function (c) {
    return ui.h('div', { class: 'kai-kv' },
      ui.h('span', { class: 'kai-kv-k', text: (c.ok ? 'OK · ' : 'FAIL · ') + c.name }),
      ui.h('span', { class: 'kai-kv-v', text: c.info })
    );
  });
  ui.openModal({
    title: 'Самотест уведомлений',
    width: 760,
    content: function (body) {
      body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Проверок: ' + r.ok + ' из ' + r.total }));
      body.appendChild(ui.h('div', { class: 'kai-mt' }, rows));
    },
    buttons: [{ label: 'Закрыть', kind: 'secondary' }]
  });
}

module.exports = {
  init: init,
  dispose: dispose,
  selfTest: selfTest,
  openReport: openReport,
  isSupported: isSupported,
  permission: permission,
  requestPermission: requestPermission,
  show: show,
  tick: tick,
  startTimer: startTimer,
  stopTimer: stopTimer,
  renderNotifyBlock: renderNotifyBlock,
  openSettings: openSettings,
  loadSettings: loadSettings,
  saveSettings: saveSettings,
  checkMeds: checkMeds,
  checkHabits: checkHabits,
  checkJournal: checkJournal,
  checkTasks: checkTasks,
  checkBirthdays: checkBirthdays,
  checkBody: checkBody,
  checkVocab: checkVocab,
  parseHHMM: parseHHMM,
  daysUntilBirthday: daysUntilBirthday,
  plural: plural,
  PATCH_LABEL: PATCH_LABEL,
  SETTINGS_KEY: SETTINGS_KEY,
  TICK_MS: TICK_MS,
  LOOKBACK_MIN: LOOKBACK_MIN,
  SCHEDULE_TIMES: SCHEDULE_TIMES,
  TYPES: TYPES
};