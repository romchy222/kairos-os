/* ============================================================
   Kairos OS · Модуль «Лаборатория» (шаг 11.2)
   Версия 0.11.3 · KAI-PATCH-113L
   План до уровня, распределение атрибутов, отчёт 12 проверок.
   ============================================================ */
'use strict';

let plugin = null;
let core = null;
let storage = null;
let ui = null;
let engine = null;
let journey = null;
let hq = null;

function mod(name) {
  if (!plugin || !plugin.pg || !plugin.pg.modules) return null;
  const m = plugin.pg.modules;
  if (typeof m.get === 'function') return m.get(name) || null;
  return m[name] || null;
}

/* ---------- Константы ---------- */

const PATCH_LABEL = 'KAI-PATCH-113L';
const FIX_LABEL = 'KAI-PATCH-113L-FIX1'; // 0.11.4: await charState, entities().length
const DAILY_MAX_XP = 360;
const XP_PER_ATTR_DAY = 60;
const CHECK_COUNT = 12;

const ATTR_IDS = ['health', 'intellect', 'spirit', 'social', 'career', 'finance'];
const ATTR_NAMES = {
  health: 'Здоровье',
  intellect: 'Интеллект',
  spirit: 'Духовность',
  social: 'Социум',
  career: 'Карьера',
  finance: 'Финансы'
};
const ATTR_ICONS = {
  health: 'heart',
  intellect: 'bulb',
  spirit: 'sparkle',
  social: 'users',
  career: 'briefcase',
  finance: 'coin'
};

const EXPECTED_MODULES = [
  'core', 'storage', 'ui', 'compat', 'views', 'profile', 'habits', 'engine',
  'goals', 'body', 'training', 'finance', 'nutrition', 'health', 'people',
  'journals', 'knowledge', 'dictionaries', 'hq', 'journey', 'lab', 'audit', 'wellbeing', 'notify'];
const EXPECTED_TABLES_MIN = 30;

const SCENARIO_PCTS = [50, 65, 80, 100];

/* ---------- Даты/утилиты ---------- */

function pad2(n) {
  return (n < 10 ? '0' : '') + n;
}

function toDateStrLocal(d) {
  if (!(d instanceof Date) || isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function parseDateStrLocal(s) {
  if (typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const dy = Number(m[3]);
  const dt = new Date(y, mo - 1, dy);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== dy) return null;
  return dt;
}

function addDaysLocal(s, n) {
  const d = parseDateStrLocal(s);
  if (!d) return '';
  d.setDate(d.getDate() + Number(n || 0));
  return toDateStrLocal(d);
}

function todayStr() {
  return toDateStrLocal(new Date());
}

function plural(n, one, few, many) {
  const a = Math.abs(Number(n) || 0) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

function fmtNum(n) {
  const v = Number(n);
  if (!isFinite(v)) return '0';
  return Math.round(v).toLocaleString('ru-RU');
}

function safeNum(v, def) {
  const n = Number(v);
  if (isFinite(n)) return n;
  return def == null ? 0 : Number(def);
}

/* ---------- Мост к движку ---------- */

function levelStartXp(level) {
  const l = Math.max(1, Math.floor(Number(level) || 1));
  if (engine && typeof engine.levelStart === 'function') {
    try {
      const v = Number(engine.levelStart(l));
      if (isFinite(v) && v >= 0) return v;
    } catch (e) { }
  }
  return 0;
}

function levelAtXp(xp) {
  const v = Math.max(0, safeNum(xp, 0));
  if (engine && typeof engine.levelForXp === 'function') {
    try {
      const lv = Number(engine.levelForXp(v));
      if (isFinite(lv) && lv >= 1) return Math.min(100, Math.floor(lv));
    } catch (e) { }
  }
  return Math.max(1, Math.min(100, 1 + Math.floor(v / 8760)));
}

function daysToLevel(startXp, xpPerDay, targetLevel) {
  const target = Math.max(1, Math.floor(Number(targetLevel) || 1));
  const need = levelStartXp(target);
  if (need <= startXp) return 0;
  if (!xpPerDay || xpPerDay <= 0) return null;
  return Math.ceil((need - startXp) / xpPerDay);
}

function fmtDays(n) {
  if (n == null) return '—';
  if (n <= 0) return 'сейчас';
  const days = Math.round(Number(n));
  if (days < 30) return days + ' ' + plural(days, 'день', 'дня', 'дней');
  if (days < 365) {
    const mo = Math.round(days / 30);
    return '≈ ' + mo + ' ' + plural(mo, 'месяц', 'месяца', 'месяцев');
  }
  const y = days / 365;
  if (y < 10) return '≈ ' + y.toFixed(1).replace('.', ',') + ' ' + plural(Math.round(y), 'год', 'года', 'лет');
  return '≈ ' + Math.round(y) + ' ' + plural(Math.round(y), 'год', 'года', 'лет');
}

/* ---------- Мост к journey ---------- */

async function currentTotalXp() {
  let xp = 0;
  if (engine) {
    try {
      if (typeof engine.charState === 'function') {
        const s = await engine.charState();
        if (s && typeof s === 'object') {
          const v = (s.totalXp != null ? s.totalXp : s.xp);
          if (isFinite(Number(v))) xp = Number(v);
        }
      }
    } catch (e) { }
    if (!xp) {
      try {
        const v = Number(await engine.totalXp());
        if (isFinite(v)) xp = v;
      } catch (e) { }
    }
  }
  return Math.max(0, xp);
}

async function currentAttrs() {
  const empty = {};
  ATTR_IDS.forEach(function (id) { empty[id] = { xp: 0, level: 1, pct: 0 }; });
  if (!engine) return empty;
  try {
    if (typeof engine.charState === 'function') {
      const s = await engine.charState();
      const a = s && (s.attrs || s.attributes || s.byAttr);
      if (a && typeof a === 'object' && !Array.isArray(a)) {
        ATTR_IDS.forEach(function (id) {
          const raw = a[id];
          if (!raw) return;
          const o = { xp: 0, level: 1, pct: 0 };
          if (typeof raw === 'number') {
            o.level = Math.max(1, Math.floor(raw));
          } else if (typeof raw === 'object') {
            o.xp = Number(raw.xp != null ? raw.xp : (raw.totalXp || 0)) || 0;
            o.level = Math.max(1, Number(raw.level) || 1);
            let p = Number(raw.pct != null ? raw.pct : (raw.progress || 0));
            if (!isFinite(p)) p = 0;
            if (p > 1) p = p / 100;
            if (!p && o.xp) {
              const ls = levelStartXp(o.level);
              const next = levelStartXp(o.level + 1);
              const cost = next - ls;
              if (cost > 0) p = (o.xp - ls) / cost;
            }
            o.pct = Math.max(0, Math.min(1, p));
          }
          empty[id] = o;
        });
      }
      return empty;
    }
  } catch (e) { }
  ATTR_IDS.forEach(function (id) {
    try {
      const raw = engine.attrLevel ? engine.attrLevel(id) : null;
      if (typeof raw === 'number') empty[id].level = Math.max(1, Math.floor(raw));
      else if (raw && typeof raw === 'object') {
        empty[id].xp = Number(raw.xp) || 0;
        empty[id].level = Math.max(1, Number(raw.level) || 1);
        let p = Number(raw.pct || 0);
        if (p > 1) p = p / 100;
        empty[id].pct = Math.max(0, Math.min(1, p));
      }
    } catch (e) { }
  });
  return empty;
}

/* ---------- План ---------- */

function planRows(startXp, startLevel) {
  const today = todayStr();
  const rows = [];
  SCENARIO_PCTS.forEach(function (pct) {
    const xpPerDay = Math.round(DAILY_MAX_XP * pct / 100);
    let days = null;
    let date = '';
    if (startLevel >= 100) {
      days = 0;
      date = today;
    } else {
      days = daysToLevel(startXp, xpPerDay, startLevel + 1);
      if (days != null) date = addDaysLocal(today, days);
    }
    rows.push({ pct: pct, name: pct + ' %', xpPerDay: xpPerDay, days: days, date: date });
  });
  return rows;
}

/* ---------- 12 проверок ---------- */

async function runChecks() {
  const checks = [];

  // 1. Модули
  (function () {
    const mods = plugin && plugin.pg && plugin.pg.modules;
    let loaded = 0;
    const missing = [];
    if (mods && typeof mods.get === 'function') {
      EXPECTED_MODULES.forEach(function (name) {
        if (mods.get(name)) loaded += 1;
        else missing.push(name);
      });
    }
    const total = EXPECTED_MODULES.length;
    let status = 'fail';
    if (loaded === total) status = 'ok';
    else if (loaded >= total - 2) status = 'warn';
    checks.push({
      id: 'modules',
      name: 'Модули загружены',
      status: status,
      detail: loaded + ' из ' + total + (missing.length ? ' · нет: ' + missing.join(', ') : '')
    });
  })();

  // Значения состояния движка вычисляем один раз (charState асинхронна)
  let stMain = null;
  try {
    if (engine && typeof engine.charState === 'function') stMain = await engine.charState();
  } catch (errSt) { stMain = null; }

  // 2. Таблицы
  (function () {
    let count = 0;
    if (storage && typeof storage.entities === 'function') {
      try {
        const e = storage.entities();
        if (Array.isArray(e)) count = e.length;
        else if (e && typeof e.size === 'number') count = e.size;
        else if (e && typeof e === 'object') count = Object.keys(e).length;
      } catch (err) { count = 0; }
    }
    if (!count && storage && typeof storage.stats === 'function') {
      try {
        const s2 = storage.stats();
        if (s2 && isFinite(Number(s2.tables))) count = Number(s2.tables);
      } catch (err) { }
    }
    let status = 'fail';
    if (count >= EXPECTED_TABLES_MIN) status = 'ok';
    else if (count > 0) status = 'warn';
    checks.push({
      id: 'tables',
      name: 'Таблицы объявлены',
      status: status,
      detail: count + ' таблиц (ожидается минимум ' + EXPECTED_TABLES_MIN + ')'
    });
  })();

  // 3. Движок XP
  (function () {
    let xp = null;
    if (stMain) {
      const v = (stMain.totalXp != null ? stMain.totalXp : stMain.xp);
      if (isFinite(Number(v))) xp = Number(v);
    }
    checks.push({
      id: 'xp',
      name: 'XP считается',
      status: xp != null ? 'ok' : 'fail',
      detail: xp != null ? fmtNum(xp) + ' XP' : 'движок не отвечает'
    });
  })();

  // 4. Уровень и ранг
  (function () {
    let lvl = 0;
    let rnk = '';
    if (stMain) {
      if (isFinite(Number(stMain.level))) lvl = Math.max(1, Number(stMain.level));
      const r = stMain.rank || stMain.rankName;
      if (typeof r === 'string') rnk = r;
      else if (r && typeof r === 'object') rnk = String(r.name || r.title || r.label || r.code || r.id || '');
    }
    if (!rnk && lvl >= 1 && engine && typeof engine.rankAt === 'function') {
      try {
        const r2 = engine.rankAt(lvl);
        if (typeof r2 === 'string') rnk = r2;
        else if (r2 && typeof r2 === 'object') rnk = String(r2.name || r2.title || r2.label || r2.code || r2.id || '');
      } catch (err) { }
    }
    let status = 'fail';
    let detail = 'нет данных';
    if (lvl >= 1 && lvl <= 100) {
      if (rnk) { status = 'ok'; detail = 'уровень ' + lvl + ' · ранг ' + rnk; }
      else { status = 'warn'; detail = 'уровень ' + lvl + ' · ранг не определён'; }
    }
    checks.push({ id: 'level', name: 'Уровень и ранг', status: status, detail: detail });
  })();

  // 5. Форма
  (function () {
    let form = null;
    if (stMain) {
      const f = (stMain.form != null ? stMain.form : stMain.formIndex);
      if (isFinite(Number(f))) form = Math.max(0, Math.min(100, Math.round(Number(f))));
    }
    checks.push({
      id: 'form',
      name: 'Форма',
      status: form != null ? 'ok' : 'warn',
      detail: form != null ? form + ' %' : 'нет данных'
    });
  })();

  // 6–12. Группы таблиц
  const groups = [
    { id: 'habits', name: 'Привычки', tables: ['habits.list', 'habits.marks'] },
    { id: 'goals', name: 'Цели и проекты', tables: ['goals.list', 'goals.tasks'] },
    { id: 'body', name: 'Тело', tables: ['body.measure'] },
    { id: 'training', name: 'Тренировки', tables: ['training.sets', 'training.exercises'] },
    { id: 'finance_nutrition', name: 'Финансы и Питание', tables: ['finance.operations', 'nutrition.intakes'] },
    { id: 'health_people', name: 'Здоровье и Люди', tables: ['health.meds', 'people.contacts'] },
    { id: 'jrn_know_dict', name: 'Журналы, Знания, Словари', tables: ['journals.entries', 'knowledge.notes', 'dict.words'] }
  ];

  for (let i = 0; i < groups.length; i += 1) {
    const g = groups[i];
    let opened = 0;
    let hasData = false;
    for (let j = 0; j < g.tables.length; j += 1) {
      try {
        const t = await storage.openTable(g.tables[j], 2000);
        if (t) {
          opened += 1;
          try {
            if (t && typeof t.count === 'function' && Number(t.count()) > 0) hasData = true;
          } catch (e) { }
        }
      } catch (e) { }
    }
    const total = g.tables.length;
    let status = 'fail';
    if (opened === total) status = 'ok';
    else if (opened > 0) status = 'warn';
    checks.push({
      id: g.id,
      name: g.name,
      status: status,
      detail: opened + '/' + total + ' таблиц' + (hasData ? ' · есть записи' : '')
    });
  }

  return checks;
}

function checksToText(checks, version) {
  const lines = ['Версия ' + version + ' · Проверок: ' + checks.length];
  checks.forEach(function (c) {
    const mark = c.status === 'ok' ? 'OK' : (c.status === 'warn' ? 'WARN' : 'FAIL');
    lines.push(mark + ' ' + c.name + (c.detail ? ' · ' + c.detail : ''));
  });
  return lines.join('\n');
}

/* ---------- Рендер ---------- */

function refreshViews() {
  const views = mod('views');
  if (views && typeof views.refreshViews === 'function') views.refreshViews();
}

function checkIcon(status) {
  if (status === 'ok') return 'check';
  if (status === 'warn') return 'alert';
  return 'x';
}

function checkRow(u, c) {
  const cls = 'kai-lab-check-ico is-' + c.status;
  return u.h('div', { class: 'kai-lab-check-row' },
    u.h('div', { class: cls }, u.icon(checkIcon(c.status))),
    u.h('div', { class: 'kai-lab-check-main' },
      u.h('div', { class: 'kai-lab-check-name', text: c.name }),
      c.detail ? u.h('div', { class: 'kai-lab-check-detail', text: c.detail }) : null
    )
  );
}

async function renderLab(body) {
  const u = ui;
  if (!u || !body) return;
  u.clear(body);
  try {
    const startXp = await currentTotalXp();
    const startLevel = levelAtXp(startXp);
    const attrs = await currentAttrs();
    const plan = planRows(startXp, startLevel);
    const checks = await runChecks();

    const wrap = u.h('div', { class: 'kai-lab' });

    const hero = u.h('div', { class: 'kai-hero' },
      u.h('div', { class: 'kai-hero-text' },
        u.h('div', { class: 'kai-hero-title', text: 'Лаборатория' }),
        u.h('div', { class: 'kai-muted', text: 'План до уровня, распределение атрибутов и целостность системы.' })
      )
    );
    wrap.appendChild(hero);

    wrap.appendChild(u.h('div', { class: 'kai-grid kai-col-12 kai-stats-4 kai-mt' },
      u.stat({ label: 'Уровень', value: String(startLevel), hint: fmtNum(startXp) + ' XP', icon: 'bolt' }),
      u.stat({ label: 'До уровня', value: startLevel < 100 ? fmtNum(Math.max(0, levelStartXp(startLevel + 1) - startXp)) : '—', hint: startLevel < 100 ? 'XP' : 'максимум', icon: 'target' }),
      u.stat({ label: 'При 100 %', value: plan[plan.length - 1].days != null ? fmtDays(plan[plan.length - 1].days) : '—', hint: 'до следующего', icon: 'sparkle' }),
      u.stat({ label: 'Проверок', value: String(checks.length) + '/' + CHECK_COUNT, hint: 'целостность', icon: 'flask' })
    ));

    wrap.appendChild(u.h('div', { class: 'kai-row kai-mt' },
      u.button('Обновить', { kind: 'secondary', icon: 'bolt', onClick: function () { refreshViews(); } }),
      u.button('Копировать отчёт', { kind: 'ghost', icon: 'copy', onClick: function () { copyChecksToClipboard(checks); } }),
      u.button('Обход разделов', { kind: 'ghost', icon: 'flask', onClick: function () { try { const A = mod('audit'); if (A && typeof A.runAudit === 'function') A.runAudit(); else console.warn('[Kairos/lab] модуль audit недоступен'); } catch (e) { console.warn('[Kairos/lab] audit:', e); } } })
    ));

    // --- План до уровня ---
    const planCard = u.card({ title: 'План до уровня ' + (startLevel < 100 ? (startLevel + 1) : '—'), icon: 'target', class: 'kai-mt' });
    if (startLevel >= 100) {
      planCard.appendChild(u.h('div', { class: 'kai-muted', text: 'Вы уже достигли высшего уровня. Продолжайте поддерживать форму.' }));
    } else {
      const tbl = u.h('div', { class: 'kai-lab-plan-table' });
      const head = u.h('div', { class: 'kai-lab-plan-row kai-lab-plan-head' },
        u.h('div', { class: 'kai-lab-plan-cell', text: 'Сценарий' }),
        u.h('div', { class: 'kai-lab-plan-cell', text: 'XP/день' }),
        u.h('div', { class: 'kai-lab-plan-cell', text: 'До уровня' }),
        u.h('div', { class: 'kai-lab-plan-cell', text: 'Дата' })
      );
      tbl.appendChild(head);
      plan.forEach(function (r) {
        tbl.appendChild(u.h('div', { class: 'kai-lab-plan-row' },
          u.h('div', { class: 'kai-lab-plan-cell', text: r.name }),
          u.h('div', { class: 'kai-lab-plan-cell', text: String(r.xpPerDay) }),
          u.h('div', { class: 'kai-lab-plan-cell', text: fmtDays(r.days) }),
          u.h('div', { class: 'kai-lab-plan-cell', text: r.date ? formatShortDate(r.date) : '—' })
        ));
      });
      planCard.appendChild(tbl);
      const needXp = Math.max(0, levelStartXp(startLevel + 1) - startXp);
      planCard.appendChild(u.h('div', { class: 'kai-muted kai-mt', text: 'Всего нужно: ' + fmtNum(needXp) + ' XP до уровня ' + (startLevel + 1) + '.' }));
    }
    wrap.appendChild(planCard);

    // --- Атрибуты ---
    const attrCard = u.card({ title: 'Распределение атрибутов', icon: 'target', class: 'kai-mt' });
    const attrGrid = u.h('div', { class: 'kai-lab-attrs kai-mt' });
    ATTR_IDS.forEach(function (id) {
      const a = attrs[id] || { xp: 0, level: 1, pct: 0 };
      const pct = Math.round(Math.max(0, Math.min(1, a.pct)) * 100);
      const nextLv = a.level + 1;
      const need = Math.max(0, levelStartXp(nextLv) - a.xp);
      attrGrid.appendChild(u.h('div', { class: 'kai-lab-attr' },
        u.h('div', { class: 'kai-lab-attr-name' },
          u.icon(ATTR_ICONS[id]),
          u.h('span', { text: ATTR_NAMES[id] })
        ),
        u.h('div', { class: 'kai-lab-attr-lvl', text: 'Ур. ' + a.level }),
        u.h('div', { class: 'kai-lab-attr-bar' },
          u.h('div', { class: 'kai-lab-attr-fill', style: { width: pct + '%' } })
        ),
        u.h('div', { class: 'kai-lab-attr-meta', text: fmtNum(a.xp) + ' XP · до ур. ' + nextLv + ': ' + fmtNum(need) + ' XP' })
      ));
    });
    attrCard.appendChild(attrGrid);
    wrap.appendChild(attrCard);

    // --- Целостность системы ---
    const checkCard = u.card({ title: 'Целостность системы', icon: 'flask', class: 'kai-mt' });
    checkCard.appendChild(u.h('div', { class: 'kai-muted', text: 'Проверок: ' + checks.length + ' из ' + CHECK_COUNT + '. Расшифровка: OK — работает, WARN — не критично, FAIL — есть проблема.' }));
    const checkList = u.h('div', { class: 'kai-lab-check-list kai-mt' });
    checks.forEach(function (c) {
      checkList.appendChild(checkRow(u, c));
    });
    checkCard.appendChild(checkList);
    wrap.appendChild(checkCard);

    body.appendChild(wrap);
  } catch (e) {
    console.error('[Kairos/lab] renderLab:', e);
    body.appendChild(u.h('div', { class: 'kai-card' },
      u.h('div', { class: 'kai-card-title', text: 'Раздел «Лаборатория» не отрисовался' }),
      u.h('div', { class: 'kai-muted', text: String(e && e.message ? e.message : e) })
    ));
  }
}

function formatShortDate(s) {
  const d = parseDateStrLocal(s);
  if (!d) return '—';
  return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear();
}

function copyChecksToClipboard(checks) {
  const bound = plugin && plugin.manifest && plugin.manifest.version ? plugin.manifest.version : '0.11.3';
  const text = checksToText(checks, bound);
  try {
    if (plugin && typeof plugin.copyText === 'function') plugin.copyText(text);
  } catch (e) { }
}

/* ---------- Самотест модуля ---------- */

async function selfTest() {
  const res = [];
  function ok(name, cond, detail) {
    res.push({ name: name, ok: !!cond, detail: detail == null ? '' : String(detail) });
  }

  ok('CHECK_COUNT = 12', CHECK_COUNT === 12);
  ok('DAILY_MAX_XP = 360', DAILY_MAX_XP === 360);
  ok('ATTR_IDS: 6 атрибутов', ATTR_IDS.length === 6);
  ok('ATTR_NAMES заполнены', ATTR_IDS.every(function (id) { return !!ATTR_NAMES[id]; }));
  ok('EXPECTED_MODULES: 24', EXPECTED_MODULES.length === 24);
  ok('EXPECTED_MODULES содержит lab', EXPECTED_MODULES.indexOf('lab') >= 0);
  ok('EXPECTED_MODULES содержит hq и journey', EXPECTED_MODULES.indexOf('hq') >= 0 && EXPECTED_MODULES.indexOf('journey') >= 0);
  ok('SCENARIO_PCTS: 4', SCENARIO_PCTS.length === 4);

  ok('levelStartXp(1) = 0', levelStartXp(1) === 0);
  ok('levelAtXp(0) = 1', levelAtXp(0) === 1);
  ok('levelAtXp(порог 100) = 100', levelAtXp(levelStartXp(100)) === 100);
  ok('levelAtXp(876012) < 100', levelAtXp(876012) < 100);
  ok('levelAtXp(-5) = 1', levelAtXp(-5) === 1);

  ok('daysToLevel цель ниже — 0', daysToLevel(5000, 360, 1) === 0);
  ok('daysToLevel 0/день — null', daysToLevel(0, 0, 5) === null);
  ok('daysToLevel положительное', daysToLevel(0, 360, 2) > 0);
  ok('daysToLevel 100-й в 30 лет', daysToLevel(0, 360, 100) < 30 * 365 + 100);

  ok('fmtDays(null) = —', fmtDays(null) === '—');
  ok('fmtDays(0) = сейчас', fmtDays(0) === 'сейчас');
  ok('fmtDays(1) = 1 день', fmtDays(1) === '1 день');
  ok('fmtDays(3) = 3 дня', fmtDays(3) === '3 дня');
  ok('fmtDays(11) = 11 дней', fmtDays(11) === '11 дней');
  ok('fmtDays(60) = ≈ 2 месяца', fmtDays(60) === '≈ 2 месяца');
  ok('fmtDays(365) = ≈ 1,0 год', fmtDays(365) === '≈ 1,0 год');
  ok('fmtDays(3650) упоминает 10', fmtDays(3650).indexOf('10') >= 0);

  ok('plural 1 год', plural(1, 'год', 'года', 'лет') === 'год');
  ok('plural 3 года', plural(3, 'год', 'года', 'лет') === 'года');
  ok('plural 11 лет', plural(11, 'год', 'года', 'лет') === 'лет');

  ok('fmtNum(0) = "0"', fmtNum(0) === '0');
  ok('fmtNum(1000) содержит 1', fmtNum(1000).indexOf('1') === 0);

  ok('parseDateStrLocal валидна', !!parseDateStrLocal('2026-11-24'));
  ok('parseDateStrLocal невалидна', !parseDateStrLocal('2026-02-30'));
  ok('addDaysLocal +1', addDaysLocal('2026-01-31', 1) === '2026-02-01');

  // planRows — 4 сценария
  const p = planRows(1000, 5);
  ok('planRows: 4 строки', p.length === 4);
  ok('planRows: проценты 50/65/80/100', p.map(function (r) { return r.pct; }).join(',') === '50,65,80,100');
  ok('planRows: xpPerDay(50) = 180', p[0].xpPerDay === 180);
  ok('planRows: xpPerDay(100) = 360', p[3].xpPerDay === 360);
  ok('planRows: days не null для всех', p.every(function (r) { return r.days != null; }));
  ok('planRows: 100 % быстрее 50 %', p[3].days <= p[0].days);
  ok('planRows: дата заполнена для 100 %', !!p[3].date);
  ok('planRows: 100 уровень — 0 дней', planRows(levelStartXp(100), 100).every(function (r) { return r.days === 0; }));

  // 12 проверок — структура
  let liveChecks = [];
  try {
    liveChecks = await runChecks();
  } catch (e) {
    liveChecks = [{ id: 'err', name: 'runChecks упал: ' + (e && e.message ? e.message : e), status: 'fail', detail: '' }];
  }
  ok('runChecks: 12 проверок', liveChecks.length === 12);
  ok('runChecks: у всех id', liveChecks.every(function (c) { return !!c.id; }));
  ok('runChecks: у всех name', liveChecks.every(function (c) { return !!c.name; }));
  ok('runChecks: у всех status', liveChecks.every(function (c) { return c.status === 'ok' || c.status === 'warn' || c.status === 'fail'; }));
  ok('runChecks: модули есть', liveChecks[0].id === 'modules' && liveChecks[0].status !== 'fail');
  ok('runChecks: таблицы есть', liveChecks[1].id === 'tables' && liveChecks[1].status !== 'fail');
  ok('runChecks: XP есть', liveChecks[2].id === 'xp' && liveChecks[2].status !== 'fail');
  ok('runChecks: id уникальны', (function () {
    const s = {};
    for (let i = 0; i < liveChecks.length; i += 1) {
      if (s[liveChecks[i].id]) return false;
      s[liveChecks[i].id] = 1;
    }
    return true;
  })());

  const txt = checksToText(liveChecks, '0.11.3');
  ok('checksToText: заголовок', txt.indexOf('Проверок: 12') >= 0);
  ok('checksToText: содержит модули', txt.indexOf('Модули') >= 0);

  ok('PATCH_LABEL = KAI-PATCH-113L', PATCH_LABEL === 'KAI-PATCH-113L');
  ok('journey доступен', !!journey);
  ok('hq доступен', !!hq);

  return res;
}

/* ---------- Отчёт самотеста ---------- */

function buildReportText(rows, version) {
  const lines = ['Версия ' + version + ' · Проверок: ' + rows.length];
  rows.forEach(function (r) {
    lines.push((r.ok ? 'OK' : 'FAIL') + ' ' + r.name + (r.detail ? ' · ' + r.detail : ''));
  });
  return lines.join('\n');
}

function reportRow(u, r) {
  const k0 = u.h('div', { class: r.ok ? 'kai-st-ok' : 'kai-st-fail', text: r.ok ? 'OK' : 'FAIL' });
  const k1 = u.h('div', { class: 'kai-report-name', text: r.name });
  if (r.detail) return u.h('div', { class: 'kai-row' }, k0, k1, u.h('div', { class: 'kai-muted', text: r.detail }));
  return u.h('div', { class: 'kai-row' }, k0, k1);
}

async function openReport() {
  const u = ui;
  if (!u) return;
  let rows = [];
  try {
    rows = await selfTest();
  } catch (e) {
    rows = [{ name: 'Самотест упал: ' + (e && e.message ? e.message : String(e)), ok: false, detail: '' }];
  }
  const bound = plugin && plugin.manifest && plugin.manifest.version ? plugin.manifest.version : '0.11.3';
  const text = buildReportText(rows, bound);
  u.openModal({
    title: 'Самотест · Лаборатория',
    width: 760,
    content: function (body) {
      body.appendChild(u.h('div', { class: 'kai-muted', text: 'Версия ' + bound + ' · Проверок: ' + rows.length }));
      const list = u.h('div', { class: 'kai-report kai-mt' });
      rows.forEach(function (r) { list.appendChild(reportRow(u, r)); });
      body.appendChild(list);
      body.appendChild(u.h('div', { class: 'kai-row kai-mt' },
        u.button('Копировать', { kind: 'primary', icon: 'copy', onClick: function () {
          try { if (plugin && typeof plugin.copyText === 'function') plugin.copyText(text); } catch (e) { }
        } })
      ));
    },
    buttons: [{ label: 'Закрыть', kind: 'ghost' }]
  });
}

/* ---------- Регистрация ---------- */

function registerUI() {
  const views = mod('views');
  if (!views || typeof views.registerSection !== 'function') return;
  views.registerSection({
    id: 'lab',
    group: 'main',
    title: 'Лаборатория',
    icon: 'flask',
    render: renderLab
  });
}

function registerCommands() {
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  const list = [
    { id: 'lab-selftest', name: 'Лаборатория: самотест', cb: openReport },
    { id: 'lab-checks', name: 'Лаборатория: отчёт целостности', cb: function () {
      runChecks().then(function (list) {
        const bound = plugin && plugin.manifest ? plugin.manifest.version : '0.11.3';
        const text = checksToText(list, bound);
        try { if (typeof plugin.copyText === 'function') plugin.copyText(text); } catch (e) { }
        ui.openModal({
          title: 'Целостность системы',
          width: 640,
          content: function (body) {
            list.forEach(function (c) { body.appendChild(checkRow(ui, c)); });
          },
          buttons: [{ label: 'Закрыть', kind: 'ghost' }]
        });
      });
    } }
  ];
  list.forEach(function (c) {
    try { plugin.addCommand({ id: c.id, name: c.name, callback: c.cb }); }
    catch (e) { console.warn('[Kairos/lab] addCommand ' + c.id + ':', e); }
  });
}

function init(pl) {
  plugin = pl;
  core = mod('core');
  storage = mod('storage');
  ui = mod('ui');
  engine = mod('engine');
  journey = mod('journey');
  hq = mod('hq');
  registerUI();
  registerCommands();
}

function dispose() {
  plugin = null;
  core = null;
  storage = null;
  ui = null;
  engine = null;
  journey = null;
  hq = null;
}

module.exports = {
  init: init,
  dispose: dispose,
  selfTest: selfTest,
  openReport: openReport,
  renderLab: renderLab,
  runChecks: runChecks,
  checksToText: checksToText,
  planRows: planRows,
  daysToLevel: daysToLevel,
  levelAtXp: levelAtXp,
  levelStartXp: levelStartXp,
  fmtDays: fmtDays,
  ATTR_IDS: ATTR_IDS,
  ATTR_NAMES: ATTR_NAMES,
  EXPECTED_MODULES: EXPECTED_MODULES,
  EXPECTED_TABLES_MIN: EXPECTED_TABLES_MIN,
  CHECK_COUNT: CHECK_COUNT,
  PATCH_LABEL: PATCH_LABEL
};