// KAIROS OS · modules/wellbeing.js · 0.11.7
// KAI-PATCH-117W · WHO-5 и SWLS: скрининг благополучия и удовлетворённости жизнью

const PATCH_LABEL = 'KAI-PATCH-117W';
const TABLE_WELL = 'journals.wellbeing';
const FOLDER_WELL = '30 Журналы/Благополучие';
const CANONICAL_YEAR = 2000;
const MAX_NOTE = 200;

const WHO5_QUESTIONS = [
  'Я чувствую себя бодрым и в хорошем настроении',
  'Я чувствую себя спокойным и расслабленным',
  'Я чувствую себя активным и полным энергии',
  'Я просыпаюсь с ощущением, что день будет интересным',
  'Моя повседневная жизнь наполнена интересными делами'
];

const WHO5_OPTIONS = [
  { v: 5, label: 'Всё время' },
  { v: 4, label: 'Большую часть времени' },
  { v: 3, label: 'Больше половины времени' },
  { v: 2, label: 'Меньше половины времени' },
  { v: 1, label: 'Время от времени' },
  { v: 0, label: 'Никогда' }
];

const SWLS_QUESTIONS = [
  'В большинстве отношений моя жизнь близка к моему идеалу',
  'Условия моей жизни превосходны',
  'Я удовлетворён своей жизнью',
  'До сих пор я получал важные вещи, которые хочу в жизни',
  'Если бы я мог прожить жизнь заново, я бы почти ничего не изменил'
];

const SWLS_OPTIONS = [
  { v: 1, label: 'Совершенно не согласен' },
  { v: 2, label: 'Не согласен' },
  { v: 3, label: 'Скорее не согласен' },
  { v: 4, label: 'Ни да, ни нет' },
  { v: 5, label: 'Скорее согласен' },
  { v: 6, label: 'Согласен' },
  { v: 7, label: 'Совершенно согласен' }
];

const COLUMNS = [
  { name: 'date',    type: 'date', label: 'Дата',       required: true },
  { name: 'kind',    type: 'enum', label: 'Опросник',   required: true, values: ['who5', 'swls'] },
  { name: 'score',   type: 'int',  label: 'Балл',       min: 0, max: 100 },
  { name: 'a1',      type: 'int',  label: 'Ответ 1',    min: 0, max: 7 },
  { name: 'a2',      type: 'int',  label: 'Ответ 2',    min: 0, max: 7 },
  { name: 'a3',      type: 'int',  label: 'Ответ 3',    min: 0, max: 7 },
  { name: 'a4',      type: 'int',  label: 'Ответ 4',    min: 0, max: 7 },
  { name: 'a5',      type: 'int',  label: 'Ответ 5',    min: 0, max: 7 },
  { name: 'note',    type: 'str',  label: 'Заметка',    maxLen: 200 },
  { name: 'created', type: 'date', label: 'Создано' }
];

let plugin = null;
let ui = null;

function init(p) {
  plugin = p || null;
  const M = p && p.pg && p.pg.modules;
  ui = resolveMod(M, 'ui');
  registerTables();
  try {
    const wrapped = wrapJournalsSection();
    console.log('[Kairos/wellbeing] раздел «Журналы» ' + (wrapped ? 'обёрнут' : 'НЕ обёрнут'));
  } catch (e) {
    console.warn('[Kairos/wellbeing] wrap:', e);
  }
  try { registerCommands(); } catch (e) { console.warn('[Kairos/wellbeing] команды:', e); }
}

function dispose() {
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

function storage() { return mod('storage'); }

function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function pad2(n) { return (n < 10 ? '0' : '') + n; }

function registerTables() {
  const S = storage();
  if (!S || typeof S.defineTable !== 'function') return;
  try {
    S.defineTable({
      name: TABLE_WELL,
      folder: FOLDER_WELL,
      idPrefix: 'wb',
      version: 1,
      history: {},
      columns: COLUMNS
    });
  } catch (e) {
    console.warn('[Kairos/wellbeing] defineTable:', e);
  }
}

// ---------- расчёт ----------

function scoreWho5(answers) {
  if (!Array.isArray(answers) || answers.length !== 5) return null;
  let sum = 0;
  for (let i = 0; i < 5; i++) {
    const v = Number(answers[i]);
    if (!isFinite(v) || v < 0 || v > 5) return null;
    sum += v;
  }
  return sum * 4;
}

function scoreSwls(answers) {
  if (!Array.isArray(answers) || answers.length !== 5) return null;
  let sum = 0;
  for (let i = 0; i < 5; i++) {
    const v = Number(answers[i]);
    if (!isFinite(v) || v < 1 || v > 7) return null;
    sum += v;
  }
  return sum;
}

function who5Label(score) {
  const s = Number(score);
  if (!isFinite(s)) return '';
  if (s <= 28) return 'Низкий показатель';
  if (s <= 50) return 'Сниженное благополучие';
  return 'Благополучие в норме';
}

function swlsLabel(score) {
  const s = Number(score);
  if (!isFinite(s)) return '';
  if (s >= 31) return 'Очень доволен';
  if (s >= 26) return 'Доволен';
  if (s >= 21) return 'Скорее доволен';
  if (s === 20) return 'Нейтрально';
  if (s >= 15) return 'Скорее недоволен';
  if (s >= 10) return 'Недоволен';
  return 'Крайне недоволен';
}

// ---------- чтение и запись ----------

async function listYear(year) {
  const S = storage();
  if (!S || typeof S.open !== 'function') return [];
  let t = null;
  try { t = await S.open(TABLE_WELL, Number(year)); } catch (e) { t = null; }
  if (!t || typeof t.all !== 'function') return [];
  const all = t.all();
  return Array.isArray(all) ? all.slice() : [];
}

async function listKind(kind, limit) {
  const year = parseInt(todayStr().slice(0, 4), 10);
  const rows = [];
  const years = [year, year - 1];
  for (let i = 0; i < years.length; i++) {
    const part = await listYear(years[i]);
    for (let j = 0; j < part.length; j++) {
      if (part[j].kind === kind) rows.push(part[j]);
    }
  }
  rows.sort(function (a, b) {
    const da = String(a.date || '');
    const db = String(b.date || '');
    if (da < db) return 1;
    if (da > db) return -1;
    return 0;
  });
  if (isFinite(Number(limit)) && limit > 0) return rows.slice(0, Number(limit));
  return rows;
}

async function lastResult(kind) {
  const rows = await listKind(kind, 1);
  return rows.length ? rows[0] : null;
}

async function twoLowWho5() {
  const rows = await listKind('who5', 2);
  if (rows.length < 2) return false;
  return Number(rows[0].score) <= 50 && Number(rows[1].score) <= 50;
}

async function saveResult(kind, answers, note) {
  const isWho = kind === 'who5';
  const score = isWho ? scoreWho5(answers) : scoreSwls(answers);
  if (score == null) return { ok: false, error: 'Некорректные ответы.' };

  const S = storage();
  if (!S || typeof S.open !== 'function') return { ok: false, error: 'Хранилище недоступно.' };

  const date = todayStr();
  const year = parseInt(date.slice(0, 4), 10);

  let t = null;
  try { t = await S.open(TABLE_WELL, year); } catch (e) { return { ok: false, error: 'Не удалось открыть таблицу: ' + String((e && e.message) || e) }; }
  if (!t || typeof t.add !== 'function') return { ok: false, error: 'Таблица недоступна.' };

  const rec = {
    date: date,
    kind: isWho ? 'who5' : 'swls',
    score: score,
    a1: Number(answers[0]),
    a2: Number(answers[1]),
    a3: Number(answers[2]),
    a4: Number(answers[3]),
    a5: Number(answers[4]),
    note: String(note || '').slice(0, MAX_NOTE),
    created: date
  };

  try {
    t.add(rec);
  } catch (e) {
    return { ok: false, error: 'Не удалось сохранить: ' + String((e && e.message) || e) };
  }

  try {
    const E = mod('engine');
    if (E && typeof E.invalidate === 'function') E.invalidate();
  } catch (e) { }

  return { ok: true, score: score, date: date };
}

// ---------- интерфейс ----------

function renderWellbeing(u) {
  if (!u) return null;
  const wrap = u.h('div', { class: 'kai-well kai-mt' });

  const head = u.h('div', { class: 'kai-well-head' },
    u.h('div', { class: 'kai-card-title', text: 'Благополучие' }),
    u.h('div', { class: 'kai-muted', text: 'Два коротких опросника. WHO-5 — Индекс благополучия ВОЗ (1998), SWLS — Шкала удовлетворённости жизнью, Diener et al. (1985).' })
  );
  wrap.appendChild(head);

  const row = u.h('div', { class: 'kai-row kai-mt' },
    u.button('Пройти WHO-5', { kind: 'primary', icon: 'heart', onClick: function () { openForm('who5'); } }),
    u.button('Пройти SWLS', { kind: 'secondary', icon: 'sparkle', onClick: function () { openForm('swls'); } }),
    u.button('История', { kind: 'ghost', icon: 'book', onClick: function () { openHistory(); } })
  );
  wrap.appendChild(row);

  const body = u.h('div', { class: 'kai-mt' });
  wrap.appendChild(body);

  refreshWellbeingBody(body, u);

  return wrap;
}

function refreshWellbeingBody(body, u) {
  if (!u) u = ui;
  if (!body || !u) return;
  u.clear(body);

  Promise.all([lastResult('who5'), lastResult('swls'), twoLowWho5()]).then(function (arr) {
    const who = arr[0];
    const swls = arr[1];
    const lowTwice = arr[2];
    if (!body.isConnected) return;
    u.clear(body);

    if (who) {
      body.appendChild(u.h('div', { class: 'kai-well-row' },
        u.h('div', { class: 'kai-well-name', text: 'WHO-5' }),
        u.h('div', { class: 'kai-well-score', text: String(who.score) + ' / 100' }),
        u.h('div', { class: 'kai-well-meta', text: formatDate(who.date) + ' · ' + who5Label(who.score) })
      ));
    }
    if (swls) {
      body.appendChild(u.h('div', { class: 'kai-well-row' },
        u.h('div', { class: 'kai-well-name', text: 'SWLS' }),
        u.h('div', { class: 'kai-well-score', text: String(swls.score) + ' / 35' }),
        u.h('div', { class: 'kai-well-meta', text: formatDate(swls.date) + ' · ' + swlsLabel(swls.score) })
      ));
    }
    if (!who && !swls) {
      body.appendChild(u.h('div', { class: 'kai-muted', text: 'Пока нет результатов. Пройдите любой из опросников — это займёт минуту.' }));
    }
    if (lowTwice) {
      body.appendChild(u.h('div', { class: 'kai-well-warn' },
        u.h('div', { class: 'kai-well-warn-title', text: 'Стоит обратить внимание' }),
        u.h('div', { class: 'kai-muted', text: 'Показатель WHO-5 ниже 50 два раза подряд. Это не диагноз, но повод поговорить со специалистом.' })
      ));
    }
    body.appendChild(u.h('div', { class: 'kai-well-note', text: 'Справочная информация, не медицинская рекомендация. Результаты опросников не являются диагнозом.' }));
  }).catch(function (e) {
    console.warn('[Kairos/wellbeing] refresh:', e);
  });
}

function formatDate(s) {
  const t = String(s || '');
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return t;
  return m[3] + '.' + m[2] + '.' + m[1];
}

function openForm(kind) {
  if (!ui) return;
  const isWho = kind === 'who5';
  const qs = isWho ? WHO5_QUESTIONS : SWLS_QUESTIONS;
  const opts = isWho ? WHO5_OPTIONS : SWLS_OPTIONS;
  const selects = [];
  let saveFn = null;

  ui.openModal({
    title: isWho ? 'WHO-5 · Индекс благополучия' : 'SWLS · Удовлетворённость жизнью',
    width: 660,
    content: function (body, close) {
      body.appendChild(ui.h('div', { class: 'kai-muted', text: isWho
        ? 'Оцените, насколько каждое утверждение было верно для вас за последние две недели.'
        : 'Оцените, насколько вы согласны с каждым утверждением применительно к своей жизни в целом.' }));

      const scoreBox = ui.h('div', { class: 'kai-well-live', text: '' });

      qs.forEach(function (q, i) {
        const sel = ui.h('select', { class: 'kai-input' });
        opts.forEach(function (o) {
          sel.appendChild(ui.h('option', { value: String(o.v), text: o.label + ' · ' + o.v }));
        });
        sel.value = String(opts[Math.floor(opts.length / 2)].v);
        selects.push(sel);

        sel.addEventListener('change', function () { updateLive(); });

        body.appendChild(ui.h('div', { class: 'kai-well-q' },
          ui.h('div', { class: 'kai-well-q-text', text: (i + 1) + '. ' + q }),
          sel
        ));
      });

      body.appendChild(scoreBox);

      function updateLive() {
        const ans = selects.map(function (s) { return parseInt(s.value, 10); });
        const sc = isWho ? scoreWho5(ans) : scoreSwls(ans);
        scoreBox.textContent = sc == null ? '' : 'Итог: ' + sc + (isWho ? ' из 100' : ' из 35') + ' · ' + (isWho ? who5Label(sc) : swlsLabel(sc));
      }
      updateLive();

      saveFn = function () {
        const ans = selects.map(function (s) { return parseInt(s.value, 10); });
        const res = saveResult(kind, ans);
        res.then(function (r) {
          if (r && r.ok) {
            try { const v = mod('views'); if (v && typeof v.refreshViews === 'function') v.refreshViews(); } catch (e) { }
            close();
          } else {
            body.appendChild(ui.h('div', { class: 'kai-field-error', text: (r && r.error) || 'Не удалось сохранить.' }));
          }
        }).catch(function (e) {
          body.appendChild(ui.h('div', { class: 'kai-field-error', text: String((e && e.message) || e) }));
        });
      };
    },
    buttons: [
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } },
      { label: 'Отмена', kind: 'secondary' }
    ]
  });
}

function openHistory() {
  if (!ui) return;
  ui.openModal({
    title: 'История опросников',
    width: 720,
    content: function (body) {
      const box = ui.h('div', { class: 'kai-mt', text: 'Загрузка…' });
      body.appendChild(box);

      Promise.all([listKind('who5', 20), listKind('swls', 20)]).then(function (arr) {
        const who = arr[0];
        const swls = arr[1];
        ui.clear(box);

        box.appendChild(ui.h('div', { class: 'kai-card-title', text: 'WHO-5' }));
        if (!who.length) box.appendChild(ui.h('div', { class: 'kai-muted', text: 'Нет записей.' }));
        who.forEach(function (r) {
          box.appendChild(ui.h('div', { class: 'kai-well-row' },
            ui.h('div', { class: 'kai-well-name', text: formatDate(r.date) }),
            ui.h('div', { class: 'kai-well-score', text: String(r.score) + ' / 100' }),
            ui.h('div', { class: 'kai-well-meta', text: who5Label(r.score) })
          ));
        });

        box.appendChild(ui.h('div', { class: 'kai-card-title kai-mt', text: 'SWLS' }));
        if (!swls.length) box.appendChild(ui.h('div', { class: 'kai-muted', text: 'Нет записей.' }));
        swls.forEach(function (r) {
          box.appendChild(ui.h('div', { class: 'kai-well-row' },
            ui.h('div', { class: 'kai-well-name', text: formatDate(r.date) }),
            ui.h('div', { class: 'kai-well-score', text: String(r.score) + ' / 35' }),
            ui.h('div', { class: 'kai-well-meta', text: swlsLabel(r.score) })
          ));
        });

        box.appendChild(ui.h('div', { class: 'kai-well-note', text: 'Справочная информация, не медицинская рекомендация.' }));
      }).catch(function () {
        ui.clear(box);
        box.appendChild(ui.h('div', { class: 'kai-muted', text: 'Не удалось загрузить историю.' }));
      });
    },
    buttons: [{ label: 'Закрыть', kind: 'secondary' }]
  });
}

// ---------- обёртка раздела «Журналы» ----------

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

function wrapJournalsSection() {
  const v = mod('views');
  if (!v || !v.NAV) return false;
  const sec = findSection(v.NAV, 'journals', 0);
  if (!sec || typeof sec.render !== 'function') return false;
  if (sec.__wellbeingWrapped) return true;

  const orig = sec.render;
  sec.render = function (body, ctx, M) {
    const r = orig.call(sec, body, ctx, M);
    const finish = function () {
      try {
        const u = (ctx && ctx.ui) || mod('ui');
        const box = renderWellbeing(u);
        if (box && body && body.appendChild) body.appendChild(box);
      } catch (e) {
        console.warn('[Kairos/wellbeing] render block:', e);
      }
    };
    if (r && typeof r.then === 'function') return r.then(finish, finish);
    finish();
    return r;
  };
  sec.__wellbeingWrapped = true;
  return true;
}

// ---------- команды ----------

let commandsRegistered = false;
function registerCommands() {
  if (commandsRegistered) return;
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  plugin.addCommand({ id: 'kairos-who5', name: 'Пройти WHO-5', callback: function () { openForm('who5'); } });
  plugin.addCommand({ id: 'kairos-swls', name: 'Пройти SWLS', callback: function () { openForm('swls'); } });
  plugin.addCommand({ id: 'kairos-wellbeing-history', name: 'История опросников', callback: function () { openHistory(); } });
  plugin.addCommand({ id: 'kairos-wellbeing-selftest', name: 'Самотест благополучия', callback: function () {
    const r = selfTest();
    console.log('[Kairos/wellbeing] самотест: ' + r.ok + ' из ' + r.total);
    r.checks.forEach(function (c) { if (!c.ok) console.warn('[Kairos/wellbeing] FAIL ' + c.name + ' · ' + c.info); });
    openReport();
  } });
  commandsRegistered = true;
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

  add('WHO5_QUESTIONS: 5', function () { return WHO5_QUESTIONS.length === 5; });
  add('WHO5_OPTIONS: 6', function () { return WHO5_OPTIONS.length === 6; });
  add('SWLS_QUESTIONS: 5', function () { return SWLS_QUESTIONS.length === 5; });
  add('SWLS_OPTIONS: 7', function () { return SWLS_OPTIONS.length === 7; });

  add('scoreWho5: all 0 → 0', function () {
    return { ok: scoreWho5([0, 0, 0, 0, 0]) === 0, info: String(scoreWho5([0, 0, 0, 0, 0])) };
  });
  add('scoreWho5: all 5 → 100', function () {
    return { ok: scoreWho5([5, 5, 5, 5, 5]) === 100, info: String(scoreWho5([5, 5, 5, 5, 5])) };
  });
  add('scoreWho5: 3,3,3,3,3 → 60', function () {
    return { ok: scoreWho5([3, 3, 3, 3, 3]) === 60, info: String(scoreWho5([3, 3, 3, 3, 3])) };
  });
  add('scoreWho5: неверная длина → null', function () {
    return { ok: scoreWho5([1, 2, 3]) === null, info: String(scoreWho5([1, 2, 3])) };
  });
  add('scoreWho5: значение вне шкалы → null', function () {
    return { ok: scoreWho5([6, 6, 6, 6, 6]) === null, info: String(scoreWho5([6, 6, 6, 6, 6])) };
  });

  add('scoreSwls: all 1 → 5', function () {
    return { ok: scoreSwls([1, 1, 1, 1, 1]) === 5, info: String(scoreSwls([1, 1, 1, 1, 1])) };
  });
  add('scoreSwls: all 7 → 35', function () {
    return { ok: scoreSwls([7, 7, 7, 7, 7]) === 35, info: String(scoreSwls([7, 7, 7, 7, 7])) };
  });
  add('scoreSwls: 4,4,4,4,4 → 20', function () {
    return { ok: scoreSwls([4, 4, 4, 4, 4]) === 20, info: String(scoreSwls([4, 4, 4, 4, 4])) };
  });
  add('scoreSwls: значение вне шкалы → null', function () {
    return { ok: scoreSwls([8, 8, 8, 8, 8]) === null, info: String(scoreSwls([8, 8, 8, 8, 8])) };
  });

  add('who5Label(28) — низкий', function () { return { ok: who5Label(28).indexOf('Низкий') >= 0, info: who5Label(28) }; });
  add('who5Label(29) — сниженное', function () { return { ok: who5Label(29).indexOf('Сниженное') >= 0, info: who5Label(29) }; });
  add('who5Label(50) — сниженное', function () { return { ok: who5Label(50).indexOf('Сниженное') >= 0, info: who5Label(50) }; });
  add('who5Label(51) — норма', function () { return { ok: who5Label(51).indexOf('норм') >= 0, info: who5Label(51) }; });

  add('swlsLabel(35) — очень доволен', function () { return { ok: swlsLabel(35).indexOf('Очень') >= 0, info: swlsLabel(35) }; });
  add('swlsLabel(20) — нейтрально', function () { return { ok: swlsLabel(20).indexOf('Нейтрально') >= 0, info: swlsLabel(20) }; });
  add('swlsLabel(5) — крайне недоволен', function () { return { ok: swlsLabel(5).indexOf('Крайне') >= 0, info: swlsLabel(5) }; });

  add('formatDate: 2026-11-24 → 24.11.2026', function () {
    return { ok: formatDate('2026-11-24') === '24.11.2026', info: formatDate('2026-11-24') };
  });
  add('formatDate: пусто → пусто', function () { return { ok: formatDate('') === '', info: formatDate('') }; });
  add('pad2: 3 → 03', function () { return pad2(3) === '03'; });
  add('pad2: 11 → 11', function () { return pad2(11) === '11'; });
  add('todayStr формат', function () { return /^\d{4}-\d{2}-\d{2}$/.test(todayStr()); });

  add('TABLE_WELL', function () { return { ok: TABLE_WELL === 'journals.wellbeing', info: TABLE_WELL }; });
  add('FOLDER_WELL', function () { return { ok: FOLDER_WELL === '30 Журналы/Благополучие', info: FOLDER_WELL }; });
  add('COLUMNS: 10 полей', function () { return { ok: COLUMNS.length === 10, info: String(COLUMNS.length) }; });
  add('COLUMNS: a1..a5', function () {
    const names = COLUMNS.map(function (c) { return c.name; });
    return { ok: names.indexOf('a1') >= 0 && names.indexOf('a5') >= 0, info: names.join(',') };
  });
  add('COLUMNS: kind enum', function () {
    const kind = COLUMNS.filter(function (c) { return c.name === 'kind'; })[0];
    return { ok: !!kind && kind.type === 'enum' && Array.isArray(kind.values) && kind.values.length === 2, info: kind ? kind.type : 'нет' };
  });
  add('PATCH_LABEL', function () { return { ok: PATCH_LABEL === 'KAI-PATCH-117W', info: PATCH_LABEL }; });
  add('findSection находит journals', function () {
    const v = mod('views');
    if (!v || !v.NAV) return { ok: false, info: 'views недоступен' };
    const sec = findSection(v.NAV, 'journals', 0);
    return { ok: !!sec, info: sec ? 'найден' : 'не найден' };
  });
  add('раздел journals обёрнут', function () {
    const v = mod('views');
    if (!v || !v.NAV) return { ok: false, info: 'views недоступен' };
    const sec = findSection(v.NAV, 'journals', 0);
    return { ok: !!(sec && sec.__wellbeingWrapped), info: sec ? String(!!sec.__wellbeingWrapped) : '' };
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
    title: 'Самотест благополучия',
    width: 720,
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
  renderWellbeing: renderWellbeing,
  openForm: openForm,
  openHistory: openHistory,
  scoreWho5: scoreWho5,
  scoreSwls: scoreSwls,
  who5Label: who5Label,
  swlsLabel: swlsLabel,
  listKind: listKind,
  lastResult: lastResult,
  saveResult: saveResult,
  WHO5_QUESTIONS: WHO5_QUESTIONS,
  WHO5_OPTIONS: WHO5_OPTIONS,
  SWLS_QUESTIONS: SWLS_QUESTIONS,
  SWLS_OPTIONS: SWLS_OPTIONS,
  TABLE_WELL: TABLE_WELL,
  FOLDER_WELL: FOLDER_WELL,
  PATCH_LABEL: PATCH_LABEL
};