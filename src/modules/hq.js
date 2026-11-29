/* ============================================================
   Kairos OS · Модуль «Штаб» (шаг 11.0)
   Версия 0.11.0 · KAI-PATCH-110H
   Персонаж, атрибуты, квесты дня, задачи, миссия, активность.
   ============================================================ */
'use strict';

let plugin = null;
let core = null;
let storage = null;
let ui = null;
let engine = null;

function mod(name) {
  if (!plugin || !plugin.pg || !plugin.pg.modules) return null;
  const m = plugin.pg.modules;
  if (typeof m.get === 'function') return m.get(name) || null;
  return m[name] || null;
}

/* ---------- Константы ---------- */

const PATCH_LABEL = 'KAI-PATCH-110H';
const TABLE_MISSION = 'hq.mission';
const FOLDER_MISSION = '00 Система/Штаб';
const CANONICAL_YEAR = 2000;
const MAX_MISSION = 2000;
const HEAT_WEEKS = 26;
const XP_PER_ATTR_DAY = 60;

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

const MISSION_COLUMNS = [
  { name: 'year', type: 'int', label: 'Год', required: true, min: 2000, max: 2100 },
  { name: 'text', type: 'str', label: 'Миссия', maxLen: MAX_MISSION },
  { name: 'created', type: 'date', label: 'Создано' }
];

/* ---------- Даты ---------- */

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

function startOfWeekStr(s) {
  const d = parseDateStrLocal(s);
  if (!d) return '';
  const wd = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - wd);
  return toDateStrLocal(d);
}

function fmtDate(s) {
  const d = parseDateStrLocal(s);
  if (!d) return '—';
  return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear();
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

/* ---------- Мост к движку ---------- */

function rankName(v) {
  if (!v) return 'E';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (typeof v === 'object') {
    const keys = ['name', 'title', 'label', 'code', 'id', 'rank'];
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (v[k]) return String(v[k]);
    }
  }
  return 'E';
}

function emptyState() {
  const out = {
    totalXp: 0,
    level: 1,
    rank: 'E',
    form: 0,
    activated: false,
    activationDate: '',
    attrs: {}
  };
  ATTR_IDS.forEach(function (id) {
    out.attrs[id] = { xp: 0, level: 1, pct: 0, rank: 'E' };
  });
  return out;
}

function normalizeAttr(x, id) {
  /* KAI-PATCH-110H-FIX1: доли и проценты разводятся явно, pct > 1 считается процентами. */
  const o = { xp: 0, level: 1, pct: 0, rank: 'E' };
  if (typeof x === 'number' && isFinite(x)) {
    o.level = Math.max(1, Math.floor(x));
    return o;
  }
  if (!x || typeof x !== 'object') return o;
  const xpRaw = (x.xp != null ? x.xp : (x.totalXp != null ? x.totalXp : 0));
  o.xp = Number(xpRaw) || 0;
  o.level = Math.max(1, Number(x.level) || 1);
  const pctRaw = (x.pct != null ? x.pct : (x.progress != null ? x.progress : 0));
  let pct = Number(pctRaw);
  if (!isFinite(pct)) pct = 0;
  if (pct > 1) pct = pct / 100;
  if (!pct && o.xp && engine && typeof engine.levelStart === 'function' && typeof engine.levelCost === 'function') {
    try {
      const ls = Number(engine.levelStart(o.level)) || 0;
      // engine.levelCost(L) — цена перехода L-1 → L, а здесь нужна цена L → L+1.
      const lc = (Number(engine.levelStart(o.level + 1)) || 0) - ls;
      if (lc > 0) pct = (o.xp - ls) / lc;
    } catch (e) { }
  }
  if (!isFinite(pct)) pct = 0;
  o.pct = Math.max(0, Math.min(1, pct));
  if (x.rank) o.rank = rankName(x.rank);
  return o;
}

// charState/totalXp/charLevel в движке асинхронные — без await сюда приходил Promise.
async function engineState() {
  const out = emptyState();
  if (!engine) return out;
  let raw = null;
  try {
    if (typeof engine.charState === 'function') raw = await engine.charState();
  } catch (e) {
    raw = null;
  }
  if (raw && typeof raw === 'object') {
    const xpRaw = (raw.totalXp != null ? raw.totalXp : raw.xp);
    out.totalXp = Number(xpRaw) || 0;
    out.level = Math.max(1, Number(raw.level != null ? raw.level : raw.charLevel) || 1);
    out.rank = rankName(raw.rank || raw.rankName || 'E');
    out.form = Math.max(0, Math.min(100, Number(raw.form != null ? raw.form : (raw.formIndex != null ? raw.formIndex : 0)) || 0));
    out.activated = !!raw.activated;
    out.activationDate = raw.activationDate || '';
    const a = raw.attrs || raw.attributes || raw.byAttr;
    if (Array.isArray(a)) {
      a.forEach(function (x) {
        const id = x && (x.id || x.attr || x.code);
        if (id && out.attrs[id]) out.attrs[id] = normalizeAttr(x, id);
      });
    } else if (a && typeof a === 'object') {
      ATTR_IDS.forEach(function (id) {
        if (a[id] != null) out.attrs[id] = normalizeAttr(a[id], id);
      });
    }
    return out;
  }
  try { out.totalXp = Number(await engine.totalXp()) || 0; } catch (e) { }
  try { out.level = Math.max(1, Number(await engine.charLevel()) || 1); } catch (e) { }
  try { out.form = Math.max(0, Math.min(100, Number(engine.formIndex()) || 0)); } catch (e) { }
  try { out.activated = !!engine.isActivated(); } catch (e) { }
  try { out.activationDate = engine.activationDate() || ''; } catch (e) { }
  try {
    if (typeof engine.rankAt === 'function') out.rank = rankName(engine.rankAt(out.level));
  } catch (e) { }
  ATTR_IDS.forEach(function (id) {
    try {
      if (typeof engine.attrLevel === 'function') out.attrs[id] = normalizeAttr(engine.attrLevel(id), id);
    } catch (e) { }
  });
  return out;
}

function levelBounds(level) {
  const l = Math.max(1, Number(level) || 1);
  let start = 0;
  let cost = 0;
  try {
    if (engine && typeof engine.levelStart === 'function') start = Number(engine.levelStart(l)) || 0;
  } catch (e) { start = 0; }
  try {
    // Цена перехода на следующий уровень: levelStart(l+1) − levelStart(l).
    if (engine && typeof engine.levelStart === 'function') cost = (Number(engine.levelStart(l + 1)) || 0) - start;
  } catch (e) { cost = 0; }
  if (!cost) cost = 1;
  return { start: start, cost: cost };
}

/* ---------- Хранилище ---------- */

function rowsOf(t) {
  try {
    if (t && typeof t.all === 'function') {
      const a = t.all();
      return Array.isArray(a) ? a.slice() : [];
    }
  } catch (e) { }
  return [];
}

async function loadActiveHabits() {
  if (!storage) return [];
  try {
    const t = await storage.openTable('habits.list', CANONICAL_YEAR);
    return rowsOf(t).filter(function (h) { return !Number(h.archived); });
  } catch (e) {
    console.warn('[Kairos/hq] loadActiveHabits:', e && e.message ? e.message : e);
    return [];
  }
}

async function loadMarksYear(year) {
  if (!storage) return [];
  try {
    const t = await storage.openTable('habits.marks', Number(year));
    return rowsOf(t);
  } catch (e) {
    return [];
  }
}

function buildMarkMap(marks) {
  const map = {};
  (marks || []).forEach(function (m) {
    const d = String(m.date || '');
    if (!d) return;
    if (!map[d]) map[d] = {};
    map[d][m.habit] = Number(m.value) || 0;
  });
  return map;
}

function markValue(markMap, dateStr, habitId) {
  const day = markMap && markMap[dateStr];
  if (!day) return 0;
  const v = day[habitId];
  return typeof v === 'number' ? v : 0;
}

function xpForDay(dateStr, habits, markMap) {
  const list = habits || [];
  if (!list.length) return 0;
  const byAttr = {};
  ATTR_IDS.forEach(function (id) { byAttr[id] = []; });
  list.forEach(function (h) {
    if (byAttr[h.attr]) byAttr[h.attr].push(h);
  });
  let total = 0;
  ATTR_IDS.forEach(function (id) {
    const hs = byAttr[id];
    if (!hs.length) return;
    let s = 0;
    hs.forEach(function (h) {
      const v = Number(markValue(markMap, dateStr, h.id)) || 0;
      const norm = Number(h.norm) || 1;
      s += Math.max(0, Math.min(1, v / norm));
    });
    total += XP_PER_ATTR_DAY * (s / hs.length);
  });
  return Math.round(total);
}

function dayXpMapFor(fromStr, toStr, habits, markMap) {
  const out = {};
  let d = fromStr;
  let guard = 0;
  while (d <= toStr && guard < 2000) {
    out[d] = xpForDay(d, habits, markMap);
    d = addDaysLocal(d, 1);
    guard += 1;
  }
  return out;
}

function streakDays(map, today) {
  const m = map || {};
  let d = today || todayStr();
  if (!(m[d] > 0)) d = addDaysLocal(d, -1);
  let n = 0;
  let guard = 0;
  while (m[d] > 0 && guard < 4000) {
    n += 1;
    d = addDaysLocal(d, -1);
    guard += 1;
  }
  return n;
}

function heat26Cells(map, today) {
  const t = today || todayStr();
  const start = addDaysLocal(startOfWeekStr(t), -(HEAT_WEEKS - 1) * 7);
  const dStart = parseDateStrLocal(start);
  const dToday = parseDateStrLocal(t);
  let totalDays = 1;
  if (dStart && dToday) {
    totalDays = Math.round((dToday.getTime() - dStart.getTime()) / 86400000) + 1;
  }
  if (totalDays < 1) totalDays = 1;
  if (totalDays > HEAT_WEEKS * 7) totalDays = HEAT_WEEKS * 7;
  const cells = [];
  for (let i = 0; i < totalDays; i += 1) {
    const d = addDaysLocal(start, i);
    const row = i % 7;
    const col = Math.floor(i / 7);
    cells.push({ date: d, xp: Number(map && map[d]) || 0, row: row, col: col });
  }
  return { cells: cells, start: start, today: t, weeks: Math.ceil(cells.length / 7) };
}

/* ---------- SVG ---------- */

const MONTH_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const DAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function heat26Svg(data) {
  const d = data || { cells: [] };
  const cells = d.cells || [];
  const cell = 14;
  const gap = 3;
  const padL = 26;
  const padT = 22;
  const padR = 8;
  const padB = 8;
  const cols = Math.max(1, Math.ceil(cells.length / 7));
  const rows = 7;
  const width = padL + cols * (cell + gap) - gap + padR;
  const height = padT + rows * (cell + gap) - gap + padB;
  const out = [];
  out.push('<svg xmlns="http://www.w3.org/2000/svg" class="kai-svg-heat26" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Активность за 26 недель">');
  for (let r = 0; r < rows; r += 1) {
    out.push('<text x="' + (padL - 6) + '" y="' + (padT + r * (cell + gap) + cell - 3) + '" font-size="9" fill="var(--kai-text-3)" text-anchor="end">' + DAY_SHORT[r] + '</text>');
  }
  let lastMonth = -1;
  for (let c = 0; c < cols; c += 1) {
    const first = cells[c * 7];
    if (!first) continue;
    const dd = parseDateStrLocal(first.date);
    if (!dd) continue;
    const mo = dd.getMonth();
    if (mo !== lastMonth) {
      lastMonth = mo;
      out.push('<text x="' + (padL + c * (cell + gap)) + '" y="' + (padT - 8) + '" font-size="9" fill="var(--kai-text-3)">' + MONTH_SHORT[mo] + '</text>');
    }
  }
  cells.forEach(function (c) {
    const x = padL + c.col * (cell + gap);
    const y = padT + c.row * (cell + gap);
    let fill = 'var(--kai-bg-3)';
    if (c.xp >= 240) fill = 'var(--kai-accent)';
    else if (c.xp >= 120) fill = 'rgba(var(--kai-accent-rgb), .78)';
    else if (c.xp >= 60) fill = 'rgba(var(--kai-accent-rgb), .55)';
    else if (c.xp >= 1) fill = 'rgba(var(--kai-accent-rgb), .28)';
    const title = fmtDate(c.date) + ' · ' + c.xp + ' XP';
    out.push('<rect x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '" rx="3" fill="' + fill + '"><title>' + escapeXml(title) + '</title></rect>');
  });
  out.push('</svg>');
  return out.join('');
}

function radarSvg(attrs) {
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const R = 92;
  const n = ATTR_IDS.length;
  const step = (Math.PI * 2) / n;
  const start = -Math.PI / 2;
  let maxXp = 0;
  ATTR_IDS.forEach(function (id) {
    const a = attrs && attrs[id];
    if (a && a.xp > maxXp) maxXp = a.xp;
  });
  const pts = [];
  ATTR_IDS.forEach(function (id, i) {
    const a = (attrs && attrs[id]) || { xp: 0 };
    let ratio = maxXp > 0 ? a.xp / maxXp : 0;
    if (ratio < 0.08) ratio = 0.08;
    const ang = start + step * i;
    pts.push({
      x: cx + Math.cos(ang) * R * ratio,
      y: cy + Math.sin(ang) * R * ratio,
      lx: cx + Math.cos(ang) * (R + 22),
      ly: cy + Math.sin(ang) * (R + 22),
      name: ATTR_NAMES[id]
    });
  });
  const out = [];
  out.push('<svg xmlns="http://www.w3.org/2000/svg" class="kai-radar-svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="Радар атрибутов">');
  for (let ring = 1; ring <= 4; ring += 1) {
    const rr = (R * ring) / 4;
    const p = [];
    for (let i = 0; i < n; i += 1) {
      const ang = start + step * i;
      p.push((cx + Math.cos(ang) * rr).toFixed(1) + ',' + (cy + Math.sin(ang) * rr).toFixed(1));
    }
    out.push('<polygon points="' + p.join(' ') + '" fill="none" stroke="var(--kai-line-1)" stroke-width="1"/>');
  }
  for (let i = 0; i < n; i += 1) {
    const ang = start + step * i;
    out.push('<line x1="' + cx + '" y1="' + cy + '" x2="' + (cx + Math.cos(ang) * R).toFixed(1) + '" y2="' + (cy + Math.sin(ang) * R).toFixed(1) + '" stroke="var(--kai-line-1)" stroke-width="1"/>');
  }
  const poly = pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
  out.push('<polygon points="' + poly + '" fill="rgba(var(--kai-accent-rgb), .22)" stroke="var(--kai-accent)" stroke-width="2"/>');
  pts.forEach(function (p) {
    out.push('<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3" fill="var(--kai-accent)"/>');
  });
  pts.forEach(function (p) {
    out.push('<text x="' + p.lx.toFixed(1) + '" y="' + (p.ly + 3).toFixed(1) + '" font-size="10" fill="var(--kai-text-3)" text-anchor="middle">' + escapeXml(p.name) + '</text>');
  });
  out.push('</svg>');
  return out.join('');
}

/* ---------- Миссия ---------- */

async function getMission(year) {
  if (!storage) return null;
  try {
    const t = await storage.openTable(TABLE_MISSION, CANONICAL_YEAR);
    const list = rowsOf(t);
    return list.find(function (r) { return Number(r.year) === Number(year); }) || null;
  } catch (e) {
    return null;
  }
}

function validateMission(data) {
  const errs = [];
  const d = data || {};
  const y = Number(d.year);
  if (!isFinite(y) || y < 2000 || y > 2100) errs.push('Укажите год.');
  if (String(d.text || '').length > MAX_MISSION) errs.push('Миссия длиннее ' + MAX_MISSION + ' символов.');
  return errs;
}

async function saveMission(year, text) {
  const errs = validateMission({ year: year, text: text });
  if (errs.length) throw new Error(errs[0]);
  const t = await storage.openTable(TABLE_MISSION, CANONICAL_YEAR);
  const list = rowsOf(t);
  const cur = list.find(function (r) { return Number(r.year) === Number(year); });
  const payload = { year: Number(year), text: String(text || '').trim(), created: todayStr() };
  if (cur) await t.update(cur.id, { year: payload.year, text: payload.text });
  else await t.add(payload);
}

/* ---------- Задачи ---------- */

async function loadOpenTasks() {
  if (!storage) return [];
  const year = new Date().getFullYear();
  try {
    const t = await storage.openTable('goals.tasks', year);
    const rows = rowsOf(t);
    return rows.filter(function (r) { return !Number(r.done); });
  } catch (e) {
    return [];
  }
}

function taskTitle(r) {
  return String(r.title || r.name || r.text || 'Задача');
}

function taskDue(r) {
  return String(r.due || r.date || '');
}

async function completeTaskById(id, year) {
  if (!storage) throw new Error('Хранилище недоступно.');
  try {
    if (goalsModule() && typeof goalsModule().completeTask === 'function') {
      await goalsModule().completeTask(id);
      return;
    }
  } catch (e) { }
  const t = await storage.openTable('goals.tasks', Number(year) || new Date().getFullYear());
  await t.update(id, { done: 1, doneAt: todayStr() });
}

function goalsModule() {
  return mod('goals');
}

/* ---------- Рендер ---------- */

function refreshViews() {
  const views = mod('views');
  if (views && typeof views.refreshViews === 'function') views.refreshViews();
}

async function renderHQ(body) {
  const u = ui;
  if (!u || !body) return;
  u.clear(body);
  try {
    const today = todayStr();
    const year = Number(today.slice(0, 4));
    const st = await engineState();
    const habits = await loadActiveHabits();
    const marksCur = await loadMarksYear(year);
    const marksPrev = await loadMarksYear(year - 1);
    const markMap = buildMarkMap(marksCur.concat(marksPrev));
    const start26 = addDaysLocal(startOfWeekStr(today), -(HEAT_WEEKS - 1) * 7);
    const xpMap = dayXpMapFor(start26, today, habits, markMap);
    const todayXp = xpForDay(today, habits, markMap);
    const streak = streakDays(xpMap, today);
    const missions = await getMission(year);
    const tasks = await loadOpenTasks();

    const wrap = u.h('div', { class: 'kai-hq' });

    if (!st.activated) {
      const banner = u.h('div', { class: 'kai-hq-activate' },
        u.h('div', { class: 'kai-hq-activate-ico' }, u.icon('sparkle')),
        u.h('div', { class: 'kai-hq-activate-body' },
          u.h('div', { class: 'kai-hq-activate-title', text: 'Система не активирована' }),
          u.h('div', { class: 'kai-muted', text: 'Активация запускает отсчёт дней и фиксирует точку старта. Выполните её один раз.' })
        ),
        u.button('Активировать', { kind: 'primary', icon: 'bolt', onClick: function () {
          try {
            if (engine && typeof engine.activate === 'function') engine.activate();
            refreshViews();
          } catch (e) {
            console.warn('[Kairos/hq] activate:', e);
          }
        } })
      );
      wrap.appendChild(banner);
    }

    // --- Персонаж ---
    const lb = levelBounds(st.level);
    const xpIn = Math.max(0, st.totalXp - lb.start);
    const pctLevel = Math.max(0, Math.min(1, lb.cost > 0 ? xpIn / lb.cost : 0));
    const toNext = Math.max(0, lb.start + lb.cost - st.totalXp);

    let charName = 'Пользователь';
    try {
      const prof = mod('profile');
      if (prof && typeof prof.current === 'function') {
        const p = prof.current();
        if (p && p.name) charName = p.name;
      }
    } catch (e) { }

    const hero = u.h('div', { class: 'kai-hq-char' },
      u.h('div', { class: 'kai-hq-avatar', text: (charName || 'П').slice(0, 1).toUpperCase() }),
      u.h('div', { class: 'kai-hq-info' },
        u.h('div', { class: 'kai-hq-name', text: charName }),
        u.h('div', { class: 'kai-hq-sub', text: 'Уровень ' + st.level + ' · Ранг ' + st.rank }),
        u.h('div', { class: 'kai-xp-bar' },
          u.h('div', { class: 'kai-xp-fill', style: { width: Math.round(pctLevel * 100) + '%' } })
        ),
        u.h('div', { class: 'kai-muted', text: st.totalXp.toLocaleString('ru-RU') + ' XP · до следующего уровня ' + toNext.toLocaleString('ru-RU') + ' XP' })
      ),
      u.h('div', { class: 'kai-hq-badge', text: st.rank })
    );
    wrap.appendChild(hero);

    // --- 4 показателя ---
    wrap.appendChild(u.h('div', { class: 'kai-grid kai-col-12 kai-mt kai-stats-4' },
      u.stat({ label: 'Уровень', value: String(st.level), hint: 'ранг ' + st.rank, icon: 'bolt' }),
      u.stat({ label: 'XP сегодня', value: String(todayXp), hint: 'из ' + (XP_PER_ATTR_DAY * ATTR_IDS.length), icon: 'sparkle' }),
      u.stat({ label: 'Форма', value: st.form + '%', hint: 'индекс формы', icon: 'target' }),
      u.stat({ label: 'Серия', value: String(streak), hint: plural(streak, 'день', 'дня', 'дней'), icon: 'check' })
    ));

    // --- Атрибуты + радар ---
    const gridWrap = u.h('div', { class: 'kai-grid kai-col-12 kai-mt' });
    const radarBox = u.h('div', { class: 'kai-card kai-col-4' },
      u.h('div', { class: 'kai-card-title', text: 'Радар' }),
      u.h('div', { class: 'kai-radar' })
    );
    const radarHolder = radarBox.querySelector('.kai-radar');
    if (radarHolder) setMarkup(radarHolder, radarSvg(st.attrs));
    gridWrap.appendChild(radarBox);

    const attrBox = u.h('div', { class: 'kai-card kai-col-8' },
      u.h('div', { class: 'kai-card-title', text: 'Атрибуты' })
    );
    const attrGrid = u.h('div', { class: 'kai-attr-grid kai-mt' });
    ATTR_IDS.forEach(function (id) {
      const a = st.attrs[id] || { xp: 0, level: 1, pct: 0 };
      const pct = Math.round(Math.max(0, Math.min(1, a.pct)) * 100);
      const card = u.h('div', { class: 'kai-attr-card' },
        u.h('div', { class: 'kai-attr-head' },
          u.h('div', { class: 'kai-attr-ico' }, u.icon(ATTR_ICONS[id])),
          u.h('div', { class: 'kai-attr-name', text: ATTR_NAMES[id] }),
          u.h('div', { class: 'kai-attr-lvl', text: 'Ур. ' + a.level })
        ),
        u.h('div', { class: 'kai-attr-bar' },
          u.h('div', { class: 'kai-attr-fill', style: { width: pct + '%' } })
        ),
        u.h('div', { class: 'kai-muted', text: a.xp.toLocaleString('ru-RU') + ' XP · ' + pct + '%' })
      );
      attrGrid.appendChild(card);
    });
    attrBox.appendChild(attrGrid);
    gridWrap.appendChild(attrBox);
    wrap.appendChild(gridWrap);

    // --- Квесты на сегодня ---
    const questsCard = u.card({ title: 'Квесты на сегодня', icon: 'check', class: 'kai-mt' });
    if (!habits.length) {
      questsCard.appendChild(u.empty({ icon: 'check', title: 'Привычек пока нет', text: 'Добавьте привычки в разделе «Привычки».' }));
      questsCard.appendChild(u.h('div', { class: 'kai-row kai-mt' },
        u.button('Открыть привычки', { kind: 'secondary', onClick: function () {
          const views = mod('views');
          if (views && typeof views.openMain === 'function') views.openMain('habits');
        } })
      ));
    } else {
      const list = u.h('div', { class: 'kai-quest-list' });
      habits.forEach(function (h) {
        const v = Number(markValue(markMap, today, h.id)) || 0;
        const norm = Number(h.norm) || 1;
        const p = Math.max(0, Math.min(1, v / norm));
        const done = p >= 1;
        const row = u.h('div', { class: 'kai-quest-row' + (done ? ' is-done' : '') },
          u.h('div', { class: 'kai-quest-ico' }, u.icon(ATTR_ICONS[h.attr] || 'dot')),
          u.h('div', { class: 'kai-quest-main' },
            u.h('div', { class: 'kai-quest-name', text: h.title }),
            u.h('div', { class: 'kai-quest-bar' },
              u.h('div', { class: 'kai-quest-fill', style: { width: Math.round(p * 100) + '%' } })
            )
          ),
          u.h('div', { class: 'kai-quest-meta', text: (h.kind === 'binary' ? (done ? 'готово' : 'не отмечено') : (v + ' / ' + norm)) }),
          u.button(done ? 'Изменить' : (h.kind === 'binary' ? 'Отметить' : 'Внести'), {
            kind: done ? 'ghost' : 'primary',
            small: true,
            onClick: function () { openMarkModal(h, today, v); }
          })
        );
        list.appendChild(row);
      });
      questsCard.appendChild(list);
    }
    wrap.appendChild(questsCard);

    // --- Задачи ---
    const taskCard = u.card({ title: 'Задачи', icon: 'target', class: 'kai-mt' });
    const overdue = tasks.filter(function (r) { const d = taskDue(r); return d && d < today; });
    const todayTasks = tasks.filter(function (r) { const d = taskDue(r); return !d || d === today; });
    if (!tasks.length) {
      taskCard.appendChild(u.h('div', { class: 'kai-muted', text: 'Открытых задач нет.' }));
    } else {
      const blocks = [];
      if (overdue.length) blocks.push({ title: 'Просрочено', rows: overdue, warn: true });
      if (todayTasks.length) blocks.push({ title: 'Сегодня', rows: todayTasks, warn: false });
      blocks.forEach(function (b) {
        taskCard.appendChild(u.h('div', { class: 'kai-page-sub' + (b.warn ? ' kai-tone-warn' : ''), text: b.title }));
        const l = u.h('div', { class: 'kai-task-list kai-mt' });
        b.rows.slice(0, 8).forEach(function (r) {
          const due = taskDue(r);
          const line = u.h('div', { class: 'kai-task-row' },
            u.h('div', { class: 'kai-task-main' },
              u.h('div', { class: 'kai-task-name', text: taskTitle(r) }),
              u.h('div', { class: 'kai-muted', text: due ? 'до ' + fmtDate(due) : 'без срока' })
            ),
            u.button('Готово', { kind: 'ghost', small: true, onClick: async function () {
              try {
                await completeTaskById(r.id, year);
                refreshViews();
              } catch (e) {
                u.openModal({
                  title: 'Не удалось отметить задачу',
                  content: function (bb) {
                    bb.appendChild(u.h('div', { class: 'kai-muted', text: String(e && e.message ? e.message : e) }));
                  },
                  buttons: [{ label: 'Закрыть', kind: 'ghost' }]
                });
              }
            } })
          );
          l.appendChild(line);
        });
        taskCard.appendChild(l);
      });
    }
    wrap.appendChild(taskCard);

    // --- Миссия ---
    const missionCard = u.card({
      title: 'Миссия ' + year,
      icon: 'sparkle',
      class: 'kai-mt',
      actions: [u.button(missionCardActionLabel(missions), { kind: 'ghost', small: true, onClick: function () { openMissionModal(year, missions); } })]
    });
    if (missions && String(missions.text || '').trim()) {
      missionCard.appendChild(u.h('div', { class: 'kai-mission-text', text: missions.text }));
    } else {
      missionCard.appendChild(u.h('div', { class: 'kai-muted', text: 'Миссия года не задана. Это короткое описание того, кем вы хотите стать за этот год.' }));
    }
    wrap.appendChild(missionCard);

    // --- Тепловая карта 26 недель ---
    const heatData = heat26Cells(xpMap, today);
    const heatBox = u.h('div', { class: 'kai-act-heat' });
    setMarkup(heatBox, heat26Svg(heatData));
    const legend = u.h('div', { class: 'kai-heat-legend kai-mt' },
      u.h('span', { class: 'kai-muted', text: 'меньше' }),
      u.h('span', { class: 'kai-heat-legend-cell', style: { background: 'var(--kai-bg-3)' } }),
      u.h('span', { class: 'kai-heat-legend-cell', style: { background: 'rgba(var(--kai-accent-rgb), .28)' } }),
      u.h('span', { class: 'kai-heat-legend-cell', style: { background: 'rgba(var(--kai-accent-rgb), .55)' } }),
      u.h('span', { class: 'kai-heat-legend-cell', style: { background: 'rgba(var(--kai-accent-rgb), .78)' } }),
      u.h('span', { class: 'kai-heat-legend-cell', style: { background: 'var(--kai-accent)' } }),
      u.h('span', { class: 'kai-muted', text: 'больше' })
    );
    wrap.appendChild(u.card({ title: 'Активность за 26 недель', icon: 'map', class: 'kai-mt' }, heatBox, legend));

    body.appendChild(wrap);
  } catch (e) {
    console.error('[Kairos/hq] renderHQ:', e);
    body.appendChild(u.h('div', { class: 'kai-card' },
      u.h('div', { class: 'kai-card-title', text: 'Раздел «Штаб» не отрисовался' }),
      u.h('div', { class: 'kai-muted', text: String(e && e.message ? e.message : e) })
    ));
  }
}

function missionCardActionLabel(m) {
  return m && String(m.text || '').trim() ? 'Изменить' : 'Задать миссию';
}

/* ---------- Модалка отметки ---------- */

function openMarkModal(habit, date, current) {
  const u = ui;
  const isBinary = habit.kind === 'binary';
  let saveFn = null;
  u.openModal({
    title: habit.title,
    width: 420,
    content: function (body, close) {
      let valueInput = null;
      if (isBinary) {
        const label = u.h('label', { class: 'kai-row' });
        const cb = u.h('input', { type: 'checkbox' });
        cb.checked = (Number(current) || 0) > 0;
        cb.style.width = '18px';
        cb.style.height = '18px';
        label.appendChild(cb);
        label.appendChild(u.h('span', { class: 'kai-muted', text: 'Выполнено' }));
        body.appendChild(u.h('div', { class: 'kai-field' },
          u.h('label', { class: 'kai-field-label', text: 'Отметка' }),
          label
        ));
        valueInput = function () { return cb.checked ? 1 : 0; };
      } else {
        const inp = u.h('input', { class: 'kai-input', type: 'number', min: '0', step: 'any' });
        inp.value = String(Number(current) || 0);
        body.appendChild(u.h('div', { class: 'kai-field' },
          u.h('label', { class: 'kai-field-label', text: 'Значение' }),
          inp
        ));
        body.appendChild(u.h('div', { class: 'kai-muted', text: 'Норма: ' + (Number(habit.norm) || 0) + (habit.unit ? ' ' + habit.unit : '') }));
        valueInput = function () { return Number(inp.value) || 0; };
      }
      const errEl = u.h('div', { class: 'kai-field-error kai-mt' });
      body.appendChild(errEl);

      saveFn = async function () {
        errEl.textContent = '';
        try {
          const v = valueInput();
          const mt = await storage.openTable('habits.marks', Number(date.slice(0, 4)));
          const all = rowsOf(mt);
          const cur = all.find(function (r) { return String(r.date) === date && r.habit === habit.id; });
          if (isBinary && v === 0) {
            if (cur) await mt.remove(cur.id);
          } else if (cur) {
            await mt.update(cur.id, { value: v });
          } else {
            await mt.add({ date: date, habit: habit.id, value: v, note: '' });
          }
          try { if (engine && typeof engine.invalidate === 'function') engine.invalidate(); } catch (e) { }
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

/* ---------- Модалка миссии ---------- */

function openMissionModal(year, rec) {
  const u = ui;
  let saveFn = null;
  u.openModal({
    title: 'Миссия ' + year,
    width: 560,
    content: function (body, close) {
      const ta = u.h('textarea', { class: 'kai-textarea', rows: '6', maxlength: String(MAX_MISSION) });
      if (rec && rec.text) ta.value = rec.text;
      body.appendChild(u.h('div', { class: 'kai-field' },
        u.h('label', { class: 'kai-field-label', text: 'Кем вы хотите стать за этот год' }),
        ta
      ));
      const errEl = u.h('div', { class: 'kai-field-error kai-mt' });
      body.appendChild(errEl);
      saveFn = async function () {
        errEl.textContent = '';
        try {
          await saveMission(year, ta.value.trim());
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

/* ---------- Самотест и отчёт ---------- */

async function selfTest() {
  const res = [];
  function ok(name, cond, detail) {
    res.push({ name: name, ok: !!cond, detail: detail == null ? '' : String(detail) });
  }

  ok('ATTR_IDS: 6 атрибутов', ATTR_IDS.length === 6);
  ok('ATTR_NAMES заполнены', ATTR_IDS.every(function (id) { return !!ATTR_NAMES[id]; }));
  ok('ATTR_ICONS заполнены', ATTR_IDS.every(function (id) { return !!ATTR_ICONS[id]; }));

  ok('parseDateStrLocal валидна', !!parseDateStrLocal('2026-11-24'));
  ok('parseDateStrLocal невалидна', !parseDateStrLocal('2026-02-30'));
  ok('addDaysLocal 31.01 + 1 = 01.02', addDaysLocal('2026-01-31', 1) === '2026-02-01');
  ok('startOfWeekStr 24.11.2026 = 23.11', startOfWeekStr('2026-11-24') === '2026-11-23');
  ok('startOfWeekStr 23.11.2026 = 23.11', startOfWeekStr('2026-11-23') === '2026-11-23');
  ok('startOfWeekStr 29.11.2026 = 23.11', startOfWeekStr('2026-11-29') === '2026-11-23');
  ok('fmtDate формат', fmtDate('2026-11-24') === '24.11.2026');
  ok('plural 1 день', plural(1, 'день', 'дня', 'дней') === 'день');
  ok('plural 3 дня', plural(3, 'день', 'дня', 'дней') === 'дня');
  ok('plural 11 дней', plural(11, 'день', 'дня', 'дней') === 'дней');

  ok('rankName("B") = B', rankName('B') === 'B');
  ok('rankName({name:"C"}) = C', rankName({ name: 'C' }) === 'C');
  ok('rankName(null) = E', rankName(null) === 'E');

  const habits = [
    { id: 'h1', attr: 'health', kind: 'count', norm: 10 },
    { id: 'h2', attr: 'health', kind: 'count', norm: 10 }
  ];
  const mm = { '2026-11-24': { h1: 5 } };
  ok('xpForDay пусто = 0', xpForDay('2026-11-22', habits, mm) === 0);
  ok('xpForDay h1=5 → 15', xpForDay('2026-11-24', habits, mm) === 15);
  const mm2 = { '2026-11-24': { h1: 10, h2: 10 } };
  ok('xpForDay обе нормы → 60', xpForDay('2026-11-24', habits, mm2) === 60);
  const mm3 = { '2026-11-24': { h1: 20, h2: 5 } };
  ok('xpForDay избыток не считается', xpForDay('2026-11-24', habits, mm3) === 45);
  const twoAttr = [
    { id: 'a1', attr: 'health', kind: 'binary', norm: 1 },
    { id: 'a2', attr: 'intellect', kind: 'binary', norm: 1 }
  ];
  ok('xpForDay два атрибута → 120', xpForDay('2026-11-24', twoAttr, { '2026-11-24': { a1: 1, a2: 1 } }) === 120);
  ok('xpForDay нет привычек = 0', xpForDay('2026-11-24', [], mm) === 0);

  const dm = dayXpMapFor('2026-11-20', '2026-11-24', habits, mm);
  ok('dayXpMapFor: 5 дней', Object.keys(dm).length === 5);
  ok('dayXpMapFor: 24-е = 15', dm['2026-11-24'] === 15);

  ok('streakDays: сегодня', streakDays({ '2026-11-22': 10, '2026-11-23': 10, '2026-11-24': 10 }, '2026-11-24') === 3);
  ok('streakDays: вчера без сегодня', streakDays({ '2026-11-22': 10, '2026-11-23': 10 }, '2026-11-24') === 2);
  ok('streakDays: пусто', streakDays({}, '2026-11-24') === 0);

  const h26 = heat26Cells({ '2026-11-24': 100, '2026-11-23': 0 }, '2026-11-24');
  ok('heat26Cells: 177 клеток (обрезано по сегодня)', h26.cells.length === 177);
  ok('heat26Cells: первая = Пн', (function () {
    const d = parseDateStrLocal(h26.cells[0].date);
    return d && d.getDay() === 1;
  })());
  ok('heat26Cells: последняя = сегодня', h26.cells[176].date === '2026-11-24');
  ok('heat26Cells: XP подхвачен', h26.cells[176].xp === 100);
  ok('heat26Cells: нет будущих дат', h26.cells.every(function (c) { return c.date <= '2026-11-24'; }));
  ok('heat26Cells: недель 26', h26.weeks === 26);
  ok('heat26Cells: row = i % 7', h26.cells[0].row === 0 && h26.cells[6].row === 6);
  ok('heat26Cells: col = floor(i/7)', h26.cells[7].col === 1);

  const svg = heat26Svg(h26);
  ok('heat26Svg возвращает svg', svg.indexOf('<svg') === 0);
  ok('heat26Svg содержит 177 rect', (svg.match(/<rect/g) || []).length === 177);
  ok('escapeXml экранирует', escapeXml('<a & "b">') === '&lt;a &amp; &quot;b&quot;&gt;');

  const attrs = {
    health: { xp: 100, level: 2, pct: 0.5 },
    intellect: { xp: 200, level: 3, pct: 0.2 },
    spirit: { xp: 0, level: 1, pct: 0 },
    social: { xp: 50, level: 1, pct: 0.1 },
    career: { xp: 300, level: 4, pct: 0.9 },
    finance: { xp: 150, level: 2, pct: 0.7 }
  };
  const rsvg = radarSvg(attrs);
  ok('radarSvg возвращает svg', rsvg.indexOf('<svg') === 0);
  ok('radarSvg содержит полигоны', (rsvg.match(/<polygon/g) || []).length >= 5);
  ok('radarSvg упоминает Здоровье', rsvg.indexOf('Здоровье') >= 0);
  ok('radarSvg упоминает Финансы', rsvg.indexOf('Финансы') >= 0);

  ok('validateMission пустой — ошибка', validateMission({}).length > 0);
  ok('validateMission валидна', validateMission({ year: 2026, text: 'Быть собранным' }).length === 0);
  ok('validateMission длинный текст — ошибка', validateMission({ year: 2026, text: 'X'.repeat(3000) }).length > 0);
  ok('validateMission год вне диапазона — ошибка', validateMission({ year: 1900, text: 'a' }).length > 0);

  ok('normalizeAttr по числу', normalizeAttr(5).level === 5);
  ok('normalizeAttr pct 0.5 остаётся долей', normalizeAttr({ level: 2, pct: 0.5 }).pct === 0.5);
  ok('normalizeAttr pct 50 → 0.5', normalizeAttr({ level: 2, pct: 50 }).pct === 0.5);
  ok('normalizeAttr pct 500 ограничивается 1', normalizeAttr({ level: 2, pct: 500 }).pct === 1);

  ok('TABLE_MISSION = hq.mission', TABLE_MISSION === 'hq.mission');
  ok('MISSION_COLUMNS: 3 столбца', MISSION_COLUMNS.length === 3);
  ok('HEAT_WEEKS = 26', HEAT_WEEKS === 26);
  ok('XP_PER_ATTR_DAY = 60', XP_PER_ATTR_DAY === 60);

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
  const bound = plugin && plugin.manifest && plugin.manifest.version ? plugin.manifest.version : '0.11.0';
  const text = buildReportText(rows, bound);
  u.openModal({
    title: 'Самотест · Штаб',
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

function safeDefineAll() {
  if (!storage || typeof storage.defineTable !== 'function') return;
  try {
    storage.defineTable({
      name: TABLE_MISSION,
      folder: FOLDER_MISSION,
      idPrefix: 'hm',
      version: 1,
      history: {},
      columns: MISSION_COLUMNS
    });
  } catch (e) {
    console.warn('[Kairos/hq] defineTable:', e && e.message ? e.message : e);
  }
}

function registerUI() {
  const views = mod('views');
  if (!views || typeof views.registerSection !== 'function') return;
  views.registerSection({
    id: 'hq',
    group: 'main',
    title: 'Штаб',
    icon: 'home',
    render: renderHQ
  });
}

function registerCommands() {
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  const list = [
    { id: 'hq-selftest', name: 'Штаб: самотест', cb: openReport },
    { id: 'hq-mission', name: 'Штаб: миссия года', cb: function () {
      const y = new Date().getFullYear();
      getMission(y).then(function (rec) { openMissionModal(y, rec); });
    } }
  ];
  list.forEach(function (c) {
    try { plugin.addCommand({ id: c.id, name: c.name, callback: c.cb }); }
    catch (e) { console.warn('[Kairos/hq] addCommand ' + c.id + ':', e); }
  });
}

function init(pl) {
  plugin = pl;
  core = mod('core');
  storage = mod('storage');
  ui = mod('ui');
  engine = mod('engine');
  safeDefineAll();
  registerUI();
  registerCommands();
}

function dispose() {
  plugin = null;
  core = null;
  storage = null;
  ui = null;
  engine = null;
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
  renderHQ: renderHQ,
  engineState: engineState,
  xpForDay: xpForDay,
  dayXpMapFor: dayXpMapFor,
  streakDays: streakDays,
  heat26Cells: heat26Cells,
  heat26Svg: heat26Svg,
  radarSvg: radarSvg,
  getMission: getMission,
  saveMission: saveMission,
  validateMission: validateMission,
  openMissionModal: openMissionModal,
  openMarkModal: openMarkModal,
  ATTR_IDS: ATTR_IDS,
  ATTR_NAMES: ATTR_NAMES,
  TABLE_MISSION: TABLE_MISSION,
  HEAT_WEEKS: HEAT_WEEKS,
  XP_PER_ATTR_DAY: XP_PER_ATTR_DAY
};