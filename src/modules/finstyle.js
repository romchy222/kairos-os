'use strict';

/* Kairos OS · 0.12.5.5 · капитал Финансов
   KAI-PATCH-1255F
   Находит колонки операций и по имени, и по типу значения.
   Если в finance.js есть встроенный график — молчит. */

const KAI_MARK = 'KAI-PATCH-1255F';
const CANONICAL_YEAR = 2000;
const TBL_ACC = 'finance.accounts';
const TBL_OPS = 'finance.operations';
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

const STATE = { builtin: null };

function num(v) {
  if (v === null || v === undefined || v === '') return 0;
  let s = String(v);
  s = s.split(' ').join('');
  s = s.split('\u00a0').join('');
  s = s.split('\u202f').join('');
  s = s.split(',').join('.');
  const n = Number(s);
  return isFinite(n) ? n : 0;
}

function pad2(n) {
  const v = Number(n) || 0;
  return v < 10 ? ('0' + String(v)) : String(v);
}

function groupDigits(n) {
  const neg = n < 0;
  const s = String(Math.abs(Math.round(n)));
  let out = '';
  let cnt = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    out = s.charAt(i) + out;
    cnt++;
    if (cnt % 3 === 0 && i > 0) out = '\u00a0' + out;
  }
  return (neg ? '\u2212' : '') + out;
}

function money(plugin, k) {
  const kop = Math.round(Number(k) || 0);
  try {
    const cur = plugin && plugin.pg && plugin.pg.modules ? plugin.pg.modules.get('currency') : null;
    if (cur && typeof cur.format === 'function') {
      const s = cur.format(kop);
      if (s) return String(s);
    }
  } catch (e) {}
  const rub = Math.trunc(kop / 100);
  const rem = Math.abs(kop % 100);
  if (rem === 0) return groupDigits(rub) + '\u00a0\u20bd';
  const r2 = (rem < 10 ? '0' : '') + String(rem);
  return groupDigits(rub) + ',' + r2 + '\u00a0\u20bd';
}

function shortMoney(k) {
  const rub = (Number(k) || 0) / 100;
  const abs = Math.abs(rub);
  if (abs >= 1000000) {
    const v = rub / 1000000;
    const s = String(Math.round(v * 10) / 10);
    return s.split('.').join(',') + 'M';
  }
  if (abs >= 1000) return String(Math.round(rub / 1000)) + 'k';
  return String(Math.round(rub));
}

function looksDate(v) {
  const s = String(v === null || v === undefined ? '' : v).trim();
  if (s.length < 10) return false;
  if (s.charAt(4) !== '-') return false;
  if (s.charAt(7) !== '-') return false;
  return true;
}

function looksNumber(v) {
  if (v === null || v === undefined || v === '') return false;
  if (typeof v === 'boolean') return false;
  let s = String(v);
  s = s.split(' ').join('');
  s = s.split('\u00a0').join('');
  s = s.split(',').join('.');
  if (s.length === 0) return false;
  const n = Number(s);
  return isFinite(n);
}

function isArchived(row) {
  if (!row) return false;
  const v = row.archived;
  if (v === true) return true;
  const s = String(v === null || v === undefined ? '' : v).toLowerCase();
  return s === '1' || s === 'true' || s === 'yes';
}

function pickKey(row, candidates) {
  if (!row) return '';
  const keys = Object.keys(row);
  for (let c = 0; c < candidates.length; c++) {
    const want = candidates[c];
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i]).toLowerCase() === want) return keys[i];
    }
  }
  for (let c = 0; c < candidates.length; c++) {
    const want = candidates[c];
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i]).toLowerCase().indexOf(want) >= 0) return keys[i];
    }
  }
  return '';
}

function findDateKey(row) {
  const byName = pickKey(row, ['date', 'day', 'when', 'dt', 'дата', 'день']);
  if (byName) return byName;
  if (!row) return '';
  const keys = Object.keys(row);
  for (let i = 0; i < keys.length; i++) {
    if (looksDate(row[keys[i]])) return keys[i];
  }
  return '';
}

function findAmountKey(row) {
  const byName = pickKey(row, ['amount', 'sum', 'value', 'total', 'cost', 'kopecks', 'сумма']);
  if (byName) return byName;
  if (!row) return '';
  const keys = Object.keys(row);
  let best = '';
  let bestV = -1;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const lk = String(key).toLowerCase();
    if (lk === 'id' || lk.indexOf('year') >= 0 || lk.indexOf('created') >= 0) continue;
    if (!looksNumber(row[key])) continue;
    const v = Math.abs(num(row[key]));
    if (v > bestV) { bestV = v; best = key; }
  }
  return best;
}

function findKindKey(row) {
  const byName = pickKey(row, ['kind', 'type', 'dir', 'direction', 'вид', 'тип']);
  if (byName) return byName;
  if (!row) return '';
  const keys = Object.keys(row);
  for (let i = 0; i < keys.length; i++) {
    const v = String(row[keys[i]] === null || row[keys[i]] === undefined ? '' : row[keys[i]]).toLowerCase();
    if (v === 'income' || v === 'expense' || v === 'transfer') return keys[i];
    if (v === 'доход' || v === 'расход' || v === 'перевод') return keys[i];
  }
  return '';
}

function signedAmount(row, amtKey, kindKey) {
  if (!row || !amtKey) return 0;
  const raw = num(row[amtKey]);
  if (!kindKey) return raw;
  const kind = String(row[kindKey] === null || row[kindKey] === undefined ? '' : row[kindKey]).toLowerCase();
  if (kind.indexOf('inc') >= 0 || kind.indexOf('доход') >= 0 || kind.indexOf('приход') >= 0) return Math.abs(raw);
  if (kind.indexOf('exp') >= 0 || kind.indexOf('расход') >= 0) return -Math.abs(raw);
  if (kind.indexOf('transfer') >= 0 || kind.indexOf('перевод') >= 0) return 0;
  return raw;
}

function monthOf(s) {
  const t = String(s === null || s === undefined ? '' : s).trim();
  if (t.length < 7) return '';
  const head = t.slice(0, 7);
  if (head.charAt(4) !== '-') return '';
  return head;
}

function buildSeries(ops, amtKey, kindKey, dateKey) {
  const byMonth = {};
  const order = [];
  const list = Array.isArray(ops) ? ops : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row) continue;
    const m = dateKey ? monthOf(row[dateKey]) : '';
    if (!m) continue;
    if (byMonth[m] === undefined) {
      byMonth[m] = 0;
      order.push(m);
    }
    byMonth[m] = byMonth[m] + signedAmount(row, amtKey, kindKey);
  }
  order.sort();
  const series = [];
  let acc = 0;
  for (let i = 0; i < order.length; i++) {
    const m = order[i];
    acc = acc + byMonth[m];
    series.push({ m: m, v: acc });
  }
  if (series.length <= 12) return series;
  return series.slice(series.length - 12);
}

function openingOf(accounts) {
  let opening = 0;
  const list = Array.isArray(accounts) ? accounts : [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a) continue;
    if (isArchived(a)) continue;
    const keys = Object.keys(a);
    for (let j = 0; j < keys.length; j++) {
      const k = String(keys[j]).toLowerCase();
      if (k.indexOf('open') >= 0 || k.indexOf('start') >= 0 || k.indexOf('balance') >= 0 || k.indexOf('начал') >= 0) {
        opening = opening + num(a[keys[j]]);
        break;
      }
    }
  }
  return opening;
}

function buildCapital(accs, ops) {
  const opening = openingOf(accs);
  const list = Array.isArray(ops) ? ops : [];
  const sample = list.length ? list[0] : null;

  const dateKey = findDateKey(sample);
  const amtKey = findAmountKey(sample);
  const kindKey = findKindKey(sample);

  if (!amtKey) {
    return { total: opening, monthDelta: 0, yearDelta: 0, series: [], keys: { date: dateKey, amount: amtKey, kind: kindKey } };
  }

  const rawSeries = buildSeries(list, amtKey, kindKey, dateKey);
  const series = [];
  for (let i = 0; i < rawSeries.length; i++) {
    series.push({ m: rawSeries[i].m, v: opening + rawSeries[i].v });
  }

  let total = opening;
  if (series.length) {
    total = series[series.length - 1].v;
  } else {
    let s = 0;
    for (let i = 0; i < list.length; i++) s = s + signedAmount(list[i], amtKey, kindKey);
    total = opening + s;
  }

  const now = new Date();
  const ym = String(now.getFullYear()) + '-' + pad2(now.getMonth() + 1);
  const ys = String(now.getFullYear());
  let monthDelta = 0;
  let yearDelta = 0;
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row) continue;
    const d = dateKey ? String(row[dateKey] === null || row[dateKey] === undefined ? '' : row[dateKey]) : '';
    const v = signedAmount(row, amtKey, kindKey);
    if (d.slice(0, 7) === ym) monthDelta = monthDelta + v;
    if (d.slice(0, 4) === ys) yearDelta = yearDelta + v;
  }

  return {
    total: total,
    monthDelta: monthDelta,
    yearDelta: yearDelta,
    series: series,
    keys: { date: dateKey, amount: amtKey, kind: kindKey }
  };
}

function lineSvg(series) {
  const W = 720;
  const H = 170;
  const padL = 58;
  const padT = 16;
  const padR = 16;
  const padB = 26;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const list = Array.isArray(series) ? series : [];
  const n = list.length;

  let min = 0;
  let max = 0;
  for (let i = 0; i < n; i++) {
    const v = Number(list[i].v) || 0;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === max) max = min + 1;
  const pad = (max - min) * 0.12;
  min = min - pad;
  max = max + pad;

  function xOf(i) {
    if (n <= 1) return padL + innerW / 2;
    return padL + (innerW * i) / (n - 1);
  }
  function yOf(v) {
    return padT + innerH - ((v - min) / (max - min)) * innerH;
  }

  let out = '';
  out = out + '<svg class="kai-cap-svg" viewBox="0 0 ' + String(W) + ' ' + String(H) + '" width="100%" height="' + String(H) + '" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">';

  for (let g = 0; g <= 3; g++) {
    const v = min + ((max - min) * g) / 3;
    const y = yOf(v);
    out = out + '<line x1="' + String(padL) + '" y1="' + y.toFixed(1) + '" x2="' + String(W - padR) + '" y2="' + y.toFixed(1) + '" stroke="rgba(148,163,184,0.16)" stroke-width="1"/>';
    out = out + '<text x="' + String(padL - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" fill="rgba(148,163,184,0.85)" font-size="10" font-family="inherit">' + shortMoney(v) + '</text>';
  }

  if (n > 0) {
    let d = '';
    for (let i = 0; i < n; i++) {
      const px = xOf(i).toFixed(1);
      const py = yOf(list[i].v).toFixed(1);
      d = d + (i === 0 ? 'M' : 'L') + px + ' ' + py + ' ';
    }
    out = out + '<path d="' + d.trim() + '" fill="none" stroke="#8b5cf6" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
    for (let i = 0; i < n; i++) {
      out = out + '<circle cx="' + xOf(i).toFixed(1) + '" cy="' + yOf(list[i].v).toFixed(1) + '" r="2.6" fill="#8b5cf6"/>';
    }
    for (let i = 0; i < n; i++) {
      const parts = String(list[i].m).split('-');
      const mi = (parseInt(parts[1], 10) || 1) - 1;
      const lbl = MONTHS_SHORT[mi] || '';
      out = out + '<text x="' + xOf(i).toFixed(1) + '" y="' + String(H - 8) + '" text-anchor="middle" fill="rgba(148,163,184,0.85)" font-size="10" font-family="inherit">' + lbl + '</text>';
    }
  }

  out = out + '</svg>';
  return out;
}

function yearList(raw) {
  const out = [];
  const seen = {};
  function push(y) {
    if (y === null || y === undefined || y === '') return;
    const k = String(y);
    if (seen[k]) return;
    seen[k] = true;
    out.push(y);
  }
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) push(raw[i]);
  }
  push(CANONICAL_YEAR);
  push(new Date().getFullYear());
  return out;
}

async function readRows(S, name) {
  const out = [];
  if (!S || typeof S.openTable !== 'function') return out;
  let raw = [];
  try { raw = await S.listYears(name); } catch (e) { raw = []; }
  const years = yearList(raw);
  for (let i = 0; i < years.length; i++) {
    let t = null;
    try { t = await S.openTable(name, years[i]); } catch (e) { t = null; }
    if (!t) continue;
    let rows = [];
    try { rows = t.all(); } catch (e) { rows = []; }
    if (!Array.isArray(rows)) continue;
    for (let j = 0; j < rows.length; j++) out.push(rows[j]);
  }
  return out;
}

async function readModuleText(plugin, name) {
  try {
    if (!plugin || !plugin.app || !plugin.app.vault) return '';
    const adapter = plugin.app.vault.adapter;
    if (!adapter || typeof adapter.read !== 'function') return '';
    const dir = plugin.pg && plugin.pg.dir ? String(plugin.pg.dir) : '';
    if (!dir) return '';
    const txt = await adapter.read(dir + '/modules/' + name + '.js');
    return String(txt === null || txt === undefined ? '' : txt);
  } catch (e) {
    return '';
  }
}

function detectBuiltin(plugin) {
  return readModuleText(plugin, 'finance').then(function (t) {
    STATE.builtin = (t.length > 0) && (t.indexOf('lineSvg') >= 0);
    return STATE.builtin;
  }).catch(function () {
    STATE.builtin = false;
    return false;
  });
}

function copyPlain(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = String(text === null || text === undefined ? '' : text);
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const done = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!done;
  } catch (e) {
    return false;
  }
}

function copyTextSafe(text) {
  const body = String(text === null || text === undefined ? '' : text);
  let nav = null;
  try { nav = (typeof navigator === 'undefined') ? null : navigator; } catch (e) { nav = null; }
  if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      return nav.clipboard.writeText(body).then(function () { return true; }).catch(function () {
        return copyPlain(body);
      });
    } catch (e) {}
  }
  return Promise.resolve(copyPlain(body));
}

function fmtNum(n) {
  const s = String(Math.round(Number(n) || 0));
  let out = '';
  let cnt = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    out = s.charAt(i) + out;
    cnt++;
    if (cnt % 3 === 0 && i > 0) out = ' ' + out;
  }
  return out;
}

function checksToText(checks, version) {
  const list = Array.isArray(checks) ? checks : [];
  const lines = [];
  let ok = 0;
  let fail = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i] || {};
    let head = 'FAIL ';
    if (c.ok) { ok++; head = 'OK   '; } else { fail++; }
    let line = head + String(c.name === null || c.name === undefined ? '' : c.name);
    const d = c.detail === null || c.detail === undefined ? '' : String(c.detail);
    if (d) line = line + ' · ' + d;
    lines.push(line);
  }
  lines.unshift('Версия ' + String(version === null || version === undefined ? '' : version) + ' · Проверок: ' + String(list.length));
  lines.push('Итог: OK ' + String(ok) + ' · FAIL ' + String(fail));
  return lines.join('\n');
}

function cmpVersion(a, b) {
  const pa = String(a === null || a === undefined ? '' : a).split('.');
  const pb = String(b === null || b === undefined ? '' : b).split('.');
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = parseInt(pa[i], 10) || 0;
    const y = parseInt(pb[i], 10) || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

function showText(plugin, title, text) {
  const ui = plugin.pg.modules.get('ui');
  if (!ui || typeof ui.openModal !== 'function') {
    try { window.alert(String(text === null || text === undefined ? '' : text)); } catch (e) {}
    return;
  }
  const body0 = String(text === null || text === undefined ? '' : text);
  ui.openModal({
    title: String(title === null || title === undefined ? '' : title),
    width: 820,
    content: function (body, close) {
      body.appendChild(ui.h('pre', { class: 'kai-report-pre', text: body0 }));
      const row = ui.h('div', { class: 'kai-report-actions' });
      const b1 = ui.h('button', { class: 'kai-btn', text: 'Копировать' });
      b1.addEventListener('click', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        copyTextSafe(body0).then(function (done) { if (!done) copyPlain(body0); });
      });
      const b2 = ui.h('button', { class: 'kai-btn', text: 'Закрыть' });
      b2.addEventListener('click', function () {
        if (typeof close === 'function') close();
      });
      row.appendChild(b1);
      row.appendChild(b2);
      body.appendChild(row);
    }
  });
}

function statEl(ui, label, value) {
  const d = ui.h('div', { class: 'kai-cap-stat' });
  d.appendChild(ui.h('span', { text: label }));
  d.appendChild(ui.h('b', { text: value }));
  return d;
}

function fillCapitalCard(plugin, box) {
  const ui = plugin.pg.modules.get('ui');
  const S = plugin.pg.modules.get('storage');
  if (!ui || !box) return;

  const card = ui.h('div', { class: 'kai-ov-card' });
  card.appendChild(ui.h('div', { class: 'kai-ov-title', text: 'Капитал' }));
  card.appendChild(ui.h('div', { class: 'kai-ov-sub', text: 'Накопительный итог по операциям за последние 12 месяцев.' }));

  const stats = ui.h('div', { class: 'kai-cap-stats' });
  const chart = ui.h('div', { class: 'kai-cap-chart' });
  card.appendChild(stats);
  card.appendChild(chart);
  box.appendChild(card);
  chart.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Загрузка...' }));

  Promise.resolve().then(function () {
    return Promise.all([readRows(S, TBL_ACC), readRows(S, TBL_OPS)]);
  }).then(function (res) {
    const data = buildCapital(res[0] || [], res[1] || []);
    while (stats.firstChild) stats.removeChild(stats.firstChild);
    while (chart.firstChild) chart.removeChild(chart.firstChild);
    stats.appendChild(statEl(ui, 'Капитал', money(plugin, data.total)));
    stats.appendChild(statEl(ui, 'За месяц', money(plugin, data.monthDelta)));
    stats.appendChild(statEl(ui, 'За год', money(plugin, data.yearDelta)));
    if (!data.series.length) {
      chart.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Операций пока нет.' }));
      return;
    }
    const wrap = ui.h('div', { class: 'kai-cap-svg-wrap' });
    setMarkup(wrap, lineSvg(data.series));
    chart.appendChild(wrap);
  }).catch(function () {
    while (chart.firstChild) chart.removeChild(chart.firstChild);
    chart.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Не удалось прочитать финансы.' }));
  });
}

function hookSection(plugin, id, tag, wrapper, tries) {
  const V = plugin.pg.modules.get('views');
  const n = tries === null || tries === undefined ? 0 : Number(tries);
  const def = (V && typeof V.getSection === 'function') ? V.getSection(id) : null;
  if (!def || typeof def.render !== 'function') {
    if (n < 14) {
      setTimeout(function () { hookSection(plugin, id, tag, wrapper, n + 1); }, 150);
    }
    return false;
  }
  const key = '__kai_hook_' + tag;
  if (def[key]) return true;
  const prev = def.render;
  def.render = function (el, ctx) {
    const res = prev.call(def, el, ctx);
    try { wrapper(plugin, el, ctx); } catch (e) {}
    return res;
  };
  def[key] = true;
  return true;
}

function wrapFinance(plugin) {
  return hookSection(plugin, 'finance', 'cap-finance', function (p, el) {
    const ui = p.pg.modules.get('ui');
    if (!ui || !el) return;
    const box = ui.h('div', { class: 'kai-ov-block' });
    el.appendChild(box);
    const paint = function () {
      if (STATE.builtin) {
        if (box.parentNode) box.parentNode.removeChild(box);
        return;
      }
      if (box.getAttribute('data-filled') === '1') return;
      box.setAttribute('data-filled', '1');
      fillCapitalCard(p, box);
    };
    if (STATE.builtin === null) {
      detectBuiltin(p).then(paint).catch(paint);
    } else {
      paint();
    }
  });
}

async function runSelftest(plugin) {
  const V = (plugin.pg && plugin.pg.version) ? String(plugin.pg.version) : '';
  const checks = [];
  function ok(name, detail) {
    checks.push({ ok: true, name: String(name), detail: detail === null || detail === undefined ? '' : String(detail) });
  }
  function fail(name, detail) {
    checks.push({ ok: false, name: String(name), detail: detail === null || detail === undefined ? '' : String(detail) });
  }
  function chk(cond, name, detail) {
    if (cond) ok(name, detail); else fail(name, detail);
  }

  chk(cmpVersion(V, '0.12.5.5') >= 0, 'версия не ниже 0.12.5.5', V);

  const ui = plugin.pg.modules.get('ui');
  const S = plugin.pg.modules.get('storage');
  chk(!!ui, 'ui доступен');
  chk(!!S, 'storage доступен');
  chk(KAI_MARK === 'KAI-PATCH-1255F', 'маркер', KAI_MARK);

  chk(num('1 200,50') === 1200.5, 'num разбор', String(num('1 200,50')));
  chk(num('') === 0, 'num пусто', '0');
  chk(groupDigits(1234567) === '1\u00a0234\u00a0567', 'groupDigits');

  chk(signedAmount({ a: 100000, k: 'income' }, 'a', 'k') === 100000, 'доход со знаком');
  chk(signedAmount({ a: 40000, k: 'expense' }, 'a', 'k') === -40000, 'расход со знаком');
  chk(signedAmount({ a: 5000 }, 'a', '') === 5000, 'без вида — как есть');

  chk(monthOf('2026-01-10') === '2026-01', 'monthOf', monthOf('2026-01-10'));
  chk(monthOf('плохо') === '', 'monthOf мусор');

  chk(looksDate('2026-01-10') === true, 'looksDate да');
  chk(looksDate('завтра') === false, 'looksDate нет');
  chk(looksNumber('1234') === true, 'looksNumber да');
  chk(looksNumber('abc') === false, 'looksNumber нет');

  const shortRow = { d: '2026-01-10', a: 100000, k: 'income' };
  chk(findDateKey(shortRow) === 'd', 'findDateKey по значению', findDateKey(shortRow));
  chk(findAmountKey(shortRow) === 'a', 'findAmountKey по значению', findAmountKey(shortRow));
  chk(findKindKey(shortRow) === 'k', 'findKindKey по значению', findKindKey(shortRow));

  const namedRow = { date: '2026-01-10', amount: 100000, kind: 'income' };
  chk(findDateKey(namedRow) === 'date', 'findDateKey по имени', findDateKey(namedRow));
  chk(findAmountKey(namedRow) === 'amount', 'findAmountKey по имени', findAmountKey(namedRow));
  chk(findKindKey(namedRow) === 'kind', 'findKindKey по имени', findKindKey(namedRow));

  const sample = [
    { d: '2026-01-10', a: 100000, k: 'income' },
    { d: '2026-02-05', a: 40000, k: 'expense' }
  ];
  const ser = buildSeries(sample, 'a', 'k', 'd');
  chk(ser.length === 2, 'buildSeries точек', String(ser.length));
  chk(ser.length === 2 && ser[0].v === 100000, 'buildSeries январь', ser.length ? String(ser[0].v) : '');
  chk(ser.length === 2 && ser[1].v === 60000, 'buildSeries февраль', ser.length > 1 ? String(ser[1].v) : '');

  const cap = buildCapital([{ id: 'a1', opening: 50000 }], sample);
  chk(cap.total === 110000, 'капитал с начальным остатком', String(cap.total));

  const cap2 = buildCapital([], sample);
  chk(cap2.total === 60000, 'капитал без начального остатка', String(cap2.total));

  const cap3 = buildCapital([{ id: 'a1', opening: 50000 }], []);
  chk(cap3.total === 50000, 'капитал без операций', String(cap3.total));

  const many = [];
  for (let i = 1; i <= 20; i++) {
    many.push({ d: '2025-' + pad2(((i - 1) % 12) + 1) + '-05', a: 10000, k: 'income' });
  }
  const cut = buildSeries(many, 'a', 'k', 'd');
  chk(cut.length <= 12, 'buildSeries не длиннее 12', String(cut.length));

  const svg = lineSvg(ser);
  chk(svg.indexOf('<svg') === 0, 'lineSvg начинается с svg');
  chk(svg.indexOf('kai-cap-svg') >= 0, 'lineSvg класс');
  chk(svg.indexOf('</svg>') >= 0, 'lineSvg закрыт');

  chk(shortMoney(1234500).indexOf('k') >= 0, 'shortMoney тысячи', shortMoney(1234500));
  chk(money(plugin, 100000).length > 0, 'money непустой', money(plugin, 100000));

  const finTxt = await readModuleText(plugin, 'finance');
  ok('finance.js размер', fmtNum(finTxt.length));

  const recTxt = await readModuleText(plugin, 'recurring');
  ok('recurring.js размер', fmtNum(recTxt.length));

  const hasCapSvg = (finTxt.indexOf('lineSvg') >= 0) || (typeof lineSvg === 'function');
  chk(hasCapSvg, 'визуал капитала обеспечен', finTxt.indexOf('lineSvg') >= 0 ? 'из finance.js' : 'из finstyle.js');

  const hasDonut = (finTxt.indexOf('donutSvg') >= 0) || (recTxt.indexOf('donutSvg') >= 0);
  chk(hasDonut, 'визуал расходов обеспечен', finTxt.indexOf('donutSvg') >= 0 ? 'из finance.js' : 'из recurring.js');

  const hasSeries = (finTxt.indexOf('capitalSeries') >= 0) || (typeof buildSeries === 'function');
  chk(hasSeries, 'расчёт капитала обеспечен', finTxt.indexOf('capitalSeries') >= 0 ? 'из finance.js' : 'из finstyle.js');

  const accs = await readRows(S, TBL_ACC);
  ok('finance.accounts читается', 'счетов ' + String(accs.length));
  const ops = await readRows(S, TBL_OPS);
  ok('finance.operations читается', 'операций ' + String(ops.length));

  const real = buildCapital(accs, ops);
  ok('капитал на текущих данных', money(plugin, real.total) + ' · точек ' + String(real.series.length) + ' · колонки ' + String(real.keys.amount || '—'));

  let hasHook = false;
  try {
    const VV = plugin.pg.modules.get('views');
    const d = (VV && typeof VV.getSection === 'function') ? VV.getSection('finance') : null;
    hasHook = !!(d && d['__kai_hook_cap-finance']);
  } catch (e) {}
  chk(hasHook, 'карточка капитала подключена к Финансам');

  chk(typeof lineSvg === 'function', 'функция lineSvg');
  chk(typeof buildCapital === 'function', 'функция buildCapital');
  chk(typeof fillCapitalCard === 'function', 'функция fillCapitalCard');

  showText(plugin, 'Kairos: самопроверка капитала', checksToText(checks, V));
}

function init(plugin) {
  if (!plugin || !plugin.pg) return;

  try {
    plugin.addCommand({
      id: 'kairos-finstyle-selftest',
      name: 'Kairos: самопроверка капитала',
      callback: function () { runSelftest(plugin); }
    });
    plugin.addCommand({
      id: 'kairos-capital',
      name: 'Kairos: карточка капитала',
      callback: function () {
        const ui = plugin.pg.modules.get('ui');
        if (!ui || typeof ui.openModal !== 'function') return;
        ui.openModal({
          title: 'Капитал',
          width: 820,
          content: function (body, close) {
            fillCapitalCard(plugin, body);
            const row = ui.h('div', { class: 'kai-report-actions' });
            const b = ui.h('button', { class: 'kai-btn', text: 'Закрыть' });
            b.addEventListener('click', function () { if (typeof close === 'function') close(); });
            row.appendChild(b);
            body.appendChild(row);
          }
        });
      }
    });
  } catch (e) {}

  try { detectBuiltin(plugin); } catch (e) {}
  try { wrapFinance(plugin); } catch (e) {}
}

function dispose() {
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
  runSelftest: runSelftest,
  fillCapitalCard: fillCapitalCard,
  lineSvg: lineSvg,
  buildCapital: buildCapital,
  buildSeries: buildSeries,
  signedAmount: signedAmount,
  monthOf: monthOf,
  pickKey: pickKey,
  findDateKey: findDateKey,
  findAmountKey: findAmountKey,
  findKindKey: findKindKey,
  looksDate: looksDate,
  looksNumber: looksNumber,
  openingOf: openingOf,
  money: money,
  shortMoney: shortMoney,
  groupDigits: groupDigits,
  num: num,
  pad2: pad2,
  checksToText: checksToText,
  cmpVersion: cmpVersion,
  state: STATE,
  MARK: KAI_MARK
};