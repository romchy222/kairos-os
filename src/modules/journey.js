/* ============================================================
   Kairos OS · Модуль «Карта пути» (шаг 11.1)
   Версия 0.11.2 · KAI-PATCH-112J
   Прогноз на 30 лет. Сценарии 50/65/80/100 % + «Мой темп».
   ============================================================ */
'use strict';

let plugin = null;
let core = null;
let storage = null;
let ui = null;
let engine = null;
let hq = null;

function mod(name) {
  if (!plugin || !plugin.pg || !plugin.pg.modules) return null;
  const m = plugin.pg.modules;
  if (typeof m.get === 'function') return m.get(name) || null;
  return m[name] || null;
}

/* ---------- Константы ---------- */

const PATCH_LABEL = 'KAI-PATCH-112J';
const ATTR_COUNT = 6;
const XP_PER_ATTR_DAY = 60;
const DAILY_MAX_XP = ATTR_COUNT * XP_PER_ATTR_DAY;
const DAYS_PER_YEAR = 365;
const HORIZON_YEARS = 30;
const MY_TEMPO_WINDOW = 30;
const MY_TEMPO_MIN_ACTIVE = 14;

const SCENARIOS = [
  { key: 's50', pct: 50, name: 'Умеренный', color: '#64748b' },
  { key: 's65', pct: 65, name: 'Рабочий', color: '#3b82f6' },
  { key: 's80', pct: 80, name: 'Сильный', color: '#8b5cf6' },
  { key: 's100', pct: 100, name: 'Максимум', color: '#10b981' }
];

const CUSTOM_COLOR = '#f59e0b';
const TEMPO_COLOR = '#06b6d4';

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

function escapeXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fmtNum(n) {
  const v = Number(n);
  if (!isFinite(v)) return '0';
  return Math.round(v).toLocaleString('ru-RU');
}

/* ---------- Мост к движку ---------- */

function safeNum(v, def) {
  const n = Number(v);
  if (isFinite(n)) return n;
  return def == null ? 0 : Number(def);
}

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
      if (isFinite(lv) && lv >= 1) return Math.floor(lv);
    } catch (e) { }
  }
  return Math.max(1, Math.min(100, 1 + Math.floor(v / 8760)));
}

// engine.charState и engine.totalXp асинхронные.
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

/* ---------- Сценарии ---------- */

function scenarioXpPerDay(pct) {
  const p = Math.max(0, Math.min(100, safeNum(pct, 0)));
  return Math.round(DAILY_MAX_XP * (p / 100));
}

function scenarioXpPerYear(pct) {
  return scenarioXpPerDay(pct) * DAYS_PER_YEAR;
}

function projectLevelAtYear(startXp, xpPerDay, years) {
  const y = Math.max(0, safeNum(years, 0));
  return levelAtXp(startXp + safeNum(xpPerDay, 0) * DAYS_PER_YEAR * y);
}

function projectLevelAtDay(startXp, xpPerDay, days) {
  const d = Math.max(0, safeNum(days, 0));
  return levelAtXp(startXp + safeNum(xpPerDay, 0) * d);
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

/* ---------- График ---------- */

function pathSvg(opts) {
  const o = opts || {};
  const startXp = Math.max(0, safeNum(o.startXp, 0));
  const lines = Array.isArray(o.lines) ? o.lines : [];
  const years = Math.max(1, Math.floor(safeNum(o.years, HORIZON_YEARS)));
  const width = 760;
  const height = 300;
  const padL = 44;
  const padT = 16;
  const padR = 16;
  const padB = 32;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const Y_MAX = 100;
  const Y_MIN = 1;

  function xOf(yr) { return padL + (plotW * yr) / years; }
  function yOf(level) {
    const lv = Math.max(Y_MIN, Math.min(Y_MAX, Number(level) || Y_MIN));
    return padT + plotH * (1 - (lv - Y_MIN) / (Y_MAX - Y_MIN));
  }

  const out = [];
  out.push('<svg xmlns="http://www.w3.org/2000/svg" class="kai-svg-path" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Прогноз уровней">');

  [1, 25, 50, 75, 100].forEach(function (lv) {
    const y = yOf(lv);
    out.push('<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (width - padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--kai-line-1)" stroke-width="1"/>');
    out.push('<text x="' + (padL - 6) + '" y="' + (y + 3).toFixed(1) + '" font-size="10" fill="var(--kai-text-3)" text-anchor="end">' + lv + '</text>');
  });

  // Около 6–10 подписей на оси при любом сроке: 1, 2, 5, 10, 20, 25, 50, 100… лет.
  const NICE = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500];
  let stepYears = NICE[NICE.length - 1];
  for (let i = 0; i < NICE.length; i++) { if (years / NICE[i] <= 10) { stepYears = NICE[i]; break; } }
  for (let yr = 0; yr <= years; yr += stepYears) {
    const x = xOf(yr);
    out.push('<line x1="' + x.toFixed(1) + '" y1="' + padT + '" x2="' + x.toFixed(1) + '" y2="' + (height - padB) + '" stroke="var(--kai-line-1)" stroke-width="1" stroke-dasharray="2 4"/>');
    out.push('<text x="' + x.toFixed(1) + '" y="' + (height - padB + 14) + '" font-size="10" fill="var(--kai-text-3)" text-anchor="middle">' + yr + ' лет</text>');
  }

  const startLevel = levelAtXp(startXp);
  out.push('<circle cx="' + xOf(0).toFixed(1) + '" cy="' + yOf(startLevel).toFixed(1) + '" r="4" fill="var(--kai-accent)" stroke="var(--kai-bg-0)" stroke-width="2"/>');

  lines.forEach(function (ln) {
    const xpPerDay = safeNum(ln.xpPerDay, 0);
    if (xpPerDay <= 0) return;
    const color = ln.color || 'var(--kai-accent)';
    const points = [];
    for (let yr = 0; yr <= years; yr += 1) {
      const x = xOf(yr);
      const lv = projectLevelAtYear(startXp, xpPerDay, yr);
      const y = yOf(lv);
      points.push(x.toFixed(1) + ',' + y.toFixed(1));
    }
    out.push('<polyline points="' + points.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>');
    const lastLv = projectLevelAtYear(startXp, xpPerDay, years);
    out.push('<circle cx="' + xOf(years).toFixed(1) + '" cy="' + yOf(lastLv).toFixed(1) + '" r="3" fill="' + color + '"/>');
  });

  out.push('</svg>');
  return out.join('');
}

/* ---------- Настройки ---------- */

async function loadSettings() {
  const def = { customPct: 0, showTempo: true };
  if (!plugin || typeof plugin.loadData !== 'function') return def;
  try {
    const d = await plugin.loadData();
    if (!d || typeof d !== 'object') return def;
    const p = d.journey;
    if (!p || typeof p !== 'object') return def;
    return {
      customPct: Math.max(0, Math.min(100, safeNum(p.customPct, 0))),
      showTempo: p.showTempo !== false
    };
  } catch (e) {
    return def;
  }
}

async function saveSettings(s) {
  if (!plugin || typeof plugin.loadData !== 'function' || typeof plugin.saveData !== 'function') return;
  try {
    const d = (await plugin.loadData()) || {};
    d.journey = {
      customPct: Math.max(0, Math.min(100, safeNum(s.customPct, 0))),
      showTempo: !!s.showTempo
    };
    await plugin.saveData(d);
  } catch (e) {
    console.warn('[Kairos/journey] saveSettings:', e);
  }
}

/* ---------- Мой темп ---------- */

async function computeMyTempo() {
  if (!hq || typeof hq.xpForDay !== 'function' || !storage) {
    return { available: false, activeDays: 0, avgXp: 0, total: 0 };
  }
  const today = todayStr();
  const from = addDaysLocal(today, -(MY_TEMPO_WINDOW - 1));
  let total = 0;
  let active = 0;
  try {
    const habitsT = await storage.openTable('habits.list', 2000);
    const habits = (habitsT && typeof habitsT.all === 'function')
      ? habitsT.all().filter(function (h) { return !Number(h.archived); })
      : [];
    const year = Number(today.slice(0, 4));
    const marksT = await storage.openTable('habits.marks', year);
    const marks = (marksT && typeof marksT.all === 'function') ? marksT.all() : [];
    const mm = {};
    marks.forEach(function (m) {
      const d = String(m.date || '');
      if (!d) return;
      if (!mm[d]) mm[d] = {};
      mm[d][m.habit] = Number(m.value) || 0;
    });
    let d = from;
    let guard = 0;
    while (d <= today && guard < 400) {
      const xp = Number(hq.xpForDay(d, habits, mm)) || 0;
      total += xp;
      if (xp > 0) active += 1;
      d = addDaysLocal(d, 1);
      guard += 1;
    }
  } catch (e) {
    return { available: false, activeDays: 0, avgXp: 0, total: 0 };
  }
  const avg = total > 0 ? total / MY_TEMPO_WINDOW : 0;
  return {
    available: active >= MY_TEMPO_MIN_ACTIVE && avg > 0,
    activeDays: active,
    avgXp: avg,
    total: total
  };
}

/* ---------- Рендер ---------- */

function refreshViews() {
  const views = mod('views');
  if (views && typeof views.refreshViews === 'function') views.refreshViews();
}

async function renderMap(body) {
  const u = ui;
  if (!u || !body) return;
  u.clear(body);
  try {
    const settings = await loadSettings();
    const startXp = await currentTotalXp();
    const startLevel = levelAtXp(startXp);
    const tempo = await computeMyTempo();

    const wrap = u.h('div', { class: 'kai-map' });

    wrap.appendChild(u.h('div', { class: 'kai-grid kai-col-12 kai-stats-4' },
      u.stat({ label: 'Текущий уровень', value: String(startLevel), hint: startXp.toLocaleString('ru-RU') + ' XP', icon: 'bolt' }),
      u.stat({ label: 'Максимум в день', value: String(DAILY_MAX_XP), hint: 'XP при 100 %', icon: 'target' }),
      u.stat({ label: 'Срок до 100 уровня', value: yearsLabel(planYears()), hint: 'настраивается', icon: 'map' }),
      u.stat({ label: 'Мой темп', value: tempo.available ? Math.round(tempo.avgXp) + ' XP' : '—', hint: tempo.available ? 'средний в день' : 'после 14 активных дней', icon: 'sparkle' })
    ));

    wrap.appendChild(u.h('div', { class: 'kai-row kai-mt' },
      u.button('Свой процент', { kind: 'secondary', icon: 'sparkle', onClick: function () { openCustomModal(settings); } }),
      u.button('Срок до 100 уровня', { kind: 'secondary', icon: 'target', onClick: function () { openHorizonModal(); } }),
      u.button('Обновить', { kind: 'ghost', onClick: function () { refreshViews(); } })
    ));

    const lines = SCENARIOS.map(function (s) {
      return { name: s.name, pct: s.pct, color: s.color, xpPerDay: scenarioXpPerDay(s.pct) };
    });
    if (settings.customPct > 0) {
      lines.push({ name: 'Свой', pct: settings.customPct, color: CUSTOM_COLOR, xpPerDay: scenarioXpPerDay(settings.customPct) });
    }
    if (tempo.available && settings.showTempo) {
      lines.push({ name: 'Мой темп', pct: null, color: TEMPO_COLOR, xpPerDay: tempo.avgXp });
    }

    const svgHolder = u.h('div', { class: 'kai-map-svg' });
    const chartYears = planYears();
    setMarkup(svgHolder, pathSvg({ startXp: startXp, years: chartYears, lines: lines }));

    const legend = u.h('div', { class: 'kai-map-legend kai-mt' });
    lines.forEach(function (ln) {
      legend.appendChild(u.h('div', { class: 'kai-map-legend-item' },
        u.h('span', { class: 'kai-map-swatch', style: { background: ln.color } }),
        u.h('span', { class: 'kai-muted', text: ln.name + (ln.pct != null ? ' · ' + ln.pct + '%' : '') })
      ));
    });
    wrap.appendChild(u.card({ title: 'Прогноз на ' + yearsLabel(chartYears), icon: 'map', class: 'kai-mt' }, svgHolder, legend));

    const targets = [];
    if (startLevel + 1 <= 100) targets.push({ label: 'До ' + (startLevel + 1) + '-го', level: startLevel + 1 });
    [25, 50, 100].forEach(function (lv) {
      if (lv > startLevel && (targets.length === 0 || targets[targets.length - 1].level !== lv)) {
        targets.push({ label: 'До ' + lv + '-го', level: lv });
      }
    });

    const tblWrap = u.h('div', { class: 'kai-map-table' });
    const headCells = [
      u.h('div', { class: 'kai-map-cell', text: 'Сценарий' }),
      u.h('div', { class: 'kai-map-cell', text: 'XP/день' })
    ];
    targets.forEach(function (t) {
      headCells.push(u.h('div', { class: 'kai-map-cell', text: t.label }));
    });
    tblWrap.appendChild(u.h.apply(null, ['div', { class: 'kai-map-row kai-map-head' }].concat(headCells)));

    lines.forEach(function (ln) {
      const cells = [
        u.h('div', { class: 'kai-map-cell kai-map-name' },
          u.h('span', { class: 'kai-map-swatch', style: { background: ln.color } }),
          u.h('span', { text: ln.name + (ln.pct != null ? ' (' + ln.pct + '%)' : '') })
        ),
        u.h('div', { class: 'kai-map-cell', text: String(Math.round(ln.xpPerDay)) })
      ];
      targets.forEach(function (t) {
        const d = daysToLevel(startXp, ln.xpPerDay, t.level);
        cells.push(u.h('div', { class: 'kai-map-cell', text: fmtDays(d) }));
      });
      tblWrap.appendChild(u.h.apply(null, ['div', { class: 'kai-map-row' }].concat(cells)));
    });

    wrap.appendChild(u.card({ title: 'Когда достигну уровня', icon: 'target', class: 'kai-mt' }, tblWrap));

    if (!tempo.available) {
      wrap.appendChild(u.h('div', { class: 'kai-muted kai-mt', text: '«Мой темп» появится после 14 активных дней. Сейчас: ' + tempo.activeDays + ' ' + plural(tempo.activeDays, 'день', 'дня', 'дней') + '.' }));
    } else if (!settings.showTempo) {
      wrap.appendChild(u.h('div', { class: 'kai-muted kai-mt', text: '«Мой темп» скрыт. Откройте «Свой процент», чтобы включить.' }));
    }

    const plan = u.card({ title: 'План до следующего уровня', icon: 'bolt', class: 'kai-mt' });
    const nextLv = startLevel + 1;
    const needXp = Math.max(0, levelStartXp(nextLv) - startXp);
    plan.appendChild(u.h('div', { class: 'kai-muted', text: 'Нужно: ' + fmtNum(needXp) + ' XP до уровня ' + nextLv + '.' }));
    const planLines = u.h('div', { class: 'kai-mt' });
    lines.filter(function (l) { return l.xpPerDay > 0; }).forEach(function (ln) {
      const days = daysToLevel(startXp, ln.xpPerDay, nextLv);
      planLines.appendChild(u.h('div', { class: 'kai-row' },
        u.h('span', { class: 'kai-map-swatch', style: { background: ln.color } }),
        u.h('span', { text: ln.name + ': ' + fmtDays(days) })
      ));
    });
    plan.appendChild(planLines);
    wrap.appendChild(plan);

    body.appendChild(wrap);
  } catch (e) {
    console.error('[Kairos/journey] renderMap:', e);
    body.appendChild(u.h('div', { class: 'kai-card' },
      u.h('div', { class: 'kai-card-title', text: 'Раздел «Карта пути» не отрисовался' }),
      u.h('div', { class: 'kai-muted', text: String(e && e.message ? e.message : e) })
    ));
  }
}

/* ---------- Срок достижения 100 уровня ---------- */

function planYears() {
  if (engine && typeof engine.getHorizonYears === 'function') {
    try {
      const y = Number(engine.getHorizonYears());
      if (isFinite(y) && y > 0) return y;
    } catch (e) { }
  }
  return HORIZON_YEARS;
}

function yearsLabel(n) {
  const v = Math.abs(Math.floor(Number(n) || 0));
  const m10 = v % 10, m100 = v % 100;
  let w = 'лет';
  if (m10 === 1 && m100 !== 11) w = 'год';
  else if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) w = 'года';
  return v + ' ' + w;
}

function openHorizonModal() {
  const u = ui;
  if (!engine || typeof engine.setHorizonYears !== 'function') return;
  const lim = engine.HORIZON_LIMITS || { min: 1, max: 60 };
  const base = engine.BASE_HORIZON_YEARS || 30;
  let saveFn = null;
  u.openModal({
    title: 'Срок до 100 уровня',
    width: 480,
    content: function (body, close) {
      const inp = u.h('input', { class: 'kai-input', type: 'number', min: String(lim.min), max: String(lim.max), step: '1' });
      inp.value = String(planYears());
      body.appendChild(u.h('div', { class: 'kai-field' },
        u.h('label', { class: 'kai-field-label', text: 'За сколько лет дойти до 100 уровня' }),
        inp
      ));
      const hint = u.h('div', { class: 'kai-muted kai-mt' });
      const paint = function () {
        const y = Math.round(Number(inp.value));
        if (!isFinite(y) || y < lim.min || y > lim.max) { hint.textContent = ''; return; }
        const need = Math.round(engine.levelStart(100) * y / planYears());
        hint.textContent = 'Для 100 уровня понадобится ' + fmtNum(need) + ' XP — в среднем ' +
          fmtNum(need / (y * DAYS_PER_YEAR)) + ' XP в день. По умолчанию ' + yearsLabel(base) + '.';
      };
      inp.addEventListener('input', paint);
      paint();
      body.appendChild(hint);
      body.appendChild(u.h('div', { class: 'kai-muted kai-mt', text: 'Пороги всех уровней пересчитываются пропорционально; накопленный XP не меняется, поэтому текущий уровень может сразу вырасти или снизиться.' }));
      const errEl = u.h('div', { class: 'kai-field-error kai-mt' });
      body.appendChild(errEl);
      saveFn = async function () {
        errEl.textContent = '';
        const v = Number(inp.value);
        if (!isFinite(v) || Math.round(v) !== v || v < lim.min || v > lim.max) {
          errEl.textContent = v > lim.max ? 'Похоже на опечатку: больше ' + lim.max + ' лет.' : 'Введите целое число лет, не меньше ' + lim.min + '.';
          return;
        }
        try {
          await engine.setHorizonYears(plugin, v);
          close();
          refreshViews();
        } catch (e) {
          errEl.textContent = e && e.message ? e.message : 'Не удалось сохранить.';
        }
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost', onClick: function (close) { close(); } },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openCustomModal(settings) {
  const u = ui;
  const s = settings || {};
  let saveFn = null;
  u.openModal({
    title: 'Свой темп',
    width: 460,
    content: function (body, close) {
      const pctInput = u.h('input', { class: 'kai-input', type: 'number', min: '0', max: '100', step: '1' });
      pctInput.value = String(s.customPct > 0 ? s.customPct : '');
      const cb = u.h('input', { type: 'checkbox' });
      cb.checked = s.showTempo !== false;
      cb.style.width = '18px';
      cb.style.height = '18px';
      const cbLabel = u.h('label', { class: 'kai-row' });
      cbLabel.appendChild(cb);
      cbLabel.appendChild(u.h('span', { class: 'kai-muted', text: 'Показывать «Мой темп» (если доступен)' }));

      body.appendChild(u.h('div', { class: 'kai-field' },
        u.h('label', { class: 'kai-field-label', text: 'Свой процент (0–100)' }),
        pctInput
      ));
      body.appendChild(u.h('div', { class: 'kai-mt' }, cbLabel));
      body.appendChild(u.h('div', { class: 'kai-muted kai-mt', text: 'Процент от максимума 360 XP/день. 0 — скрыть свой сценарий.' }));

      const errEl = u.h('div', { class: 'kai-field-error kai-mt' });
      body.appendChild(errEl);

      saveFn = async function () {
        errEl.textContent = '';
        const v = Number(pctInput.value);
        if (!isFinite(v) || v < 0 || v > 100) {
          errEl.textContent = 'Процент должен быть от 0 до 100.';
          return;
        }
        try {
          await saveSettings({ customPct: Math.round(v), showTempo: cb.checked });
          close();
          refreshViews();
        } catch (e) {
          errEl.textContent = e && e.message ? e.message : 'Не удалось сохранить.';
        }
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost', onClick: function (close) { close(); } },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

/* ---------- Самотест ---------- */

async function selfTest() {
  const res = [];
  function ok(name, cond, detail) {
    res.push({ name: name, ok: !!cond, detail: detail == null ? '' : String(detail) });
  }

  ok('DAILY_MAX_XP = 360', DAILY_MAX_XP === 360);
  ok('HORIZON_YEARS = 30', HORIZON_YEARS === 30);
  ok('MY_TEMPO_MIN_ACTIVE = 14', MY_TEMPO_MIN_ACTIVE === 14);
  ok('SCENARIOS: 4 сценария', SCENARIOS.length === 4);
  ok('SCENARIOS: проценты 50/65/80/100', SCENARIOS.map(function (s) { return s.pct; }).join(',') === '50,65,80,100');

  ok('scenarioXpPerDay(0) = 0', scenarioXpPerDay(0) === 0);
  ok('scenarioXpPerDay(50) = 180', scenarioXpPerDay(50) === 180);
  ok('scenarioXpPerDay(65) = 234', scenarioXpPerDay(65) === 234);
  ok('scenarioXpPerDay(80) = 288', scenarioXpPerDay(80) === 288);
  ok('scenarioXpPerDay(100) = 360', scenarioXpPerDay(100) === 360);
  ok('scenarioXpPerDay(150) = 360 (ограничено)', scenarioXpPerDay(150) === 360);
  ok('scenarioXpPerDay(-10) = 0', scenarioXpPerDay(-10) === 0);

  ok('scenarioXpPerYear(100) = 131400', scenarioXpPerYear(100) === 131400);
  ok('scenarioXpPerYear(50) = 65700', scenarioXpPerYear(50) === 65700);

  ok('levelAtXp(0) = 1', levelAtXp(0) === 1);
  ok('levelAtXp(порог 100) = 100', levelAtXp(levelStartXp(100)) === 100);
  ok('levelAtXp(876012) < 100', levelAtXp(876012) < 100);

  ok('projectLevelAtYear 0 лет = текущий', projectLevelAtYear(0, 360, 0) === levelAtXp(0));
  ok('projectLevelAtYear растёт', projectLevelAtYear(0, 360, 1) > projectLevelAtYear(0, 360, 0));
  ok('projectLevelAtYear не больше 100', projectLevelAtYear(0, 360, 30) <= 100);
  ok('projectLevelAtDay 0 = текущий', projectLevelAtDay(0, 360, 0) === 1);

  ok('daysToLevel: цель ниже текущего → 0', daysToLevel(levelStartXp(100), 360, 1) === 0);
  ok('daysToLevel: 0 xp/день → null', daysToLevel(0, 0, 5) === null);
  ok('daysToLevel: положительное', daysToLevel(0, 360, 2) > 0);
  ok('daysToLevel: 100-й в пределах 30 лет', daysToLevel(0, 360, 100) < 30 * 365 + 100);

  ok('fmtDays(null) = —', fmtDays(null) === '—');
  ok('fmtDays(0) = сейчас', fmtDays(0) === 'сейчас');
  ok('fmtDays(1) = 1 день', fmtDays(1) === '1 день');
  ok('fmtDays(3) = 3 дня', fmtDays(3) === '3 дня');
  ok('fmtDays(11) = 11 дней', fmtDays(11) === '11 дней');
  ok('fmtDays(60) = ≈ 2 месяца', fmtDays(60) === '≈ 2 месяца');
  ok('fmtDays(365) = ≈ 1,0 год', fmtDays(365) === '≈ 1,0 год');
  ok('fmtDays(3650) упоминает 10', fmtDays(3650).indexOf('10') >= 0);

  ok('fmtNum(0) = "0"', fmtNum(0) === '0');
  ok('fmtNum(1000) содержит 1 в начале', fmtNum(1000).indexOf('1') === 0);

  ok('plural 1 год', plural(1, 'год', 'года', 'лет') === 'год');
  ok('plural 3 года', plural(3, 'год', 'года', 'лет') === 'года');
  ok('plural 11 лет', plural(11, 'год', 'года', 'лет') === 'лет');

  ok('parseDateStrLocal валидна', !!parseDateStrLocal('2026-11-24'));
  ok('parseDateStrLocal невалидна', !parseDateStrLocal('2026-02-30'));
  ok('addDaysLocal +1', addDaysLocal('2026-01-31', 1) === '2026-02-01');

  ok('escapeXml экранирует', escapeXml('<a & "b">') === '&lt;a &amp; &quot;b&quot;&gt;');

  const testLines = [
    { name: 'A', color: '#3b82f6', xpPerDay: 180 },
    { name: 'B', color: '#8b5cf6', xpPerDay: 234 },
    { name: 'C', color: '#10b981', xpPerDay: 288 },
    { name: 'D', color: '#64748b', xpPerDay: 360 }
  ];
  const svg = pathSvg({ startXp: 1000, years: 30, lines: testLines });
  ok('pathSvg возвращает svg', svg.indexOf('<svg') === 0);
  ok('pathSvg без NaN', svg.indexOf('NaN') < 0);
  ok('pathSvg содержит 4 polyline', (svg.match(/<polyline/g) || []).length === 4);
  ok('pathSvg содержит точки', (svg.match(/<circle/g) || []).length >= 4);
  ok('pathSvg содержит подписи уровней', svg.indexOf('100') >= 0);
  ok('pathSvg содержит подпись лет', svg.indexOf('лет') >= 0);

  const svgEmpty = pathSvg({ startXp: 0, years: 30, lines: [] });
  ok('pathSvg без линий не падает', svgEmpty.indexOf('<svg') === 0 && svgEmpty.indexOf('NaN') < 0);

  ok('hq доступен', !!hq);
  ok('hq.xpForDay есть', hq && typeof hq.xpForDay === 'function');

  ok('PATCH_LABEL = KAI-PATCH-112J', PATCH_LABEL === 'KAI-PATCH-112J');

  return res;
}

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
  const bound = plugin && plugin.manifest && plugin.manifest.version ? plugin.manifest.version : '0.11.2';
  const text = buildReportText(rows, bound);
  u.openModal({
    title: 'Самотест · Карта пути',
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
    id: 'map',
    group: 'main',
    title: 'Карта пути',
    icon: 'map',
    render: renderMap
  });
}

function registerCommands() {
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  try {
    plugin.addCommand({ id: 'journey-selftest', name: 'Карта пути: самотест', callback: openReport });
  } catch (e) {
    console.warn('[Kairos/journey] addCommand:', e);
  }
}

function init(pl) {
  plugin = pl;
  core = mod('core');
  storage = mod('storage');
  ui = mod('ui');
  engine = mod('engine');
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
  hq = null;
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
  openHorizonModal: openHorizonModal,
  yearsLabel: yearsLabel,
  dispose: dispose,
  selfTest: selfTest,
  openReport: openReport,
  renderMap: renderMap,
  scenarioXpPerDay: scenarioXpPerDay,
  scenarioXpPerYear: scenarioXpPerYear,
  projectLevelAtYear: projectLevelAtYear,
  projectLevelAtDay: projectLevelAtDay,
  daysToLevel: daysToLevel,
  levelAtXp: levelAtXp,
  fmtDays: fmtDays,
  pathSvg: pathSvg,
  computeMyTempo: computeMyTempo,
  DAILY_MAX_XP: DAILY_MAX_XP,
  HORIZON_YEARS: HORIZON_YEARS,
  MY_TEMPO_MIN_ACTIVE: MY_TEMPO_MIN_ACTIVE,
  SCENARIOS: SCENARIOS
};