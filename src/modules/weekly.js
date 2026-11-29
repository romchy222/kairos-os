'use strict';
// Kairos OS · weekly.js · раздел «Итоги недели»: одна страница со всеми сферами за выбранную неделю —
// опыт по дням, привычки, тело, сон и пульс, финансы, питание, тренировки, люди, журналы, знания, словари.

let plugin = null;
let offset = 0; // 0 — текущая неделя, -1 — прошлая…

function mod(n) { try { return plugin.pg.modules.get(n) || null; } catch (e) { return null; } }
function pad(n) { return String(n).padStart(2, '0'); }
function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const DOW = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function weekDays(off) {
  const now = new Date();
  const dow = (now.getDay() + 6) % 7;
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow + off * 7);
  const out = [];
  for (let i = 0; i < 7; i++) out.push(iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)));
  return out;
}

async function rowsIn(name, days) {
  const S = mod('storage');
  if (!S || !S.getDef(name)) return [];
  const years = Array.from(new Set(days.map(function (d) { return Number(d.slice(0, 4)); })));
  let out = [];
  for (const y of years) { try { out = out.concat((await S.open(name, y)).all()); } catch (e) {} }
  const set = new Set(days);
  return out.filter(function (r) { return set.has(String(r.date || '').slice(0, 10)); });
}
async function rows(name, year) {
  const S = mod('storage');
  if (!S || !S.getDef(name)) return [];
  try { return (await S.open(name, year || 2000)).all(); } catch (e) { return []; }
}

const fmt = function (n, d) { return Number(n || 0).toLocaleString('ru-RU', { maximumFractionDigits: d || 0 }); };
const rub = function (kop) { return fmt(Math.round(kop / 100)) + ' ₽'; };
const avg = function (a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; };

function barsSvg(values, labels, color) {
  const W = 560, H = 140, pad0 = 22, max = Math.max(1, Math.max.apply(null, values));
  const bw = (W - pad0 * 2) / values.length;
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '">';
  values.forEach(function (v, i) {
    const h = Math.round((H - 40) * v / max);
    const x = pad0 + i * bw + bw * 0.18, w = bw * 0.64;
    s += '<rect x="' + x.toFixed(1) + '" y="' + (H - 22 - h) + '" width="' + w.toFixed(1) + '" height="' + Math.max(h, 2) + '" rx="6" fill="' + color + '" opacity="' + (v ? 1 : 0.25) + '"/>';
    s += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="11" fill="var(--kai-text-3)">' + labels[i] + '</text>';
    if (v) s += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 28 - h) + '" text-anchor="middle" font-size="11" fill="var(--kai-text-2)">' + Math.round(v) + '</text>';
  });
  return s + '</svg>';
}

async function renderWeekly(body, ctx) {
  const ui = ctx.ui, h = ui.h;
  ui.clear(body);
  const days = weekDays(offset);
  const from = days[0], to = days[6];
  const today = iso(new Date());
  const pf = from.split('-'), pt = to.split('-');
  const title = Number(pf[2]) + (pf[1] !== pt[1] ? ' ' + MONTHS[Number(pf[1]) - 1] : '') + ' – ' + Number(pt[2]) + ' ' + MONTHS[Number(pt[1]) - 1] + ' ' + pt[0];

  // ----- Опыт и привычки по дням
  const H = mod('habits');
  const xp = [], done = [];
  for (const d of days) {
    if (d > today) { xp.push(0); done.push(null); continue; }
    let r = null;
    try { r = H && H.xpForDate ? await H.xpForDate(d) : null; } catch (e) { r = null; }
    xp.push(r ? Math.round(r.total || 0) : 0);
    if (r && r.byAttr) {
      let dn = 0, tot = 0;
      Object.keys(r.byAttr).forEach(function (k) { dn += r.byAttr[k].done || 0; tot += r.byAttr[k].total || 0; });
      done.push(tot ? dn / tot : null);
    } else done.push(null);
  }
  const xpWeek = xp.reduce(function (s, x) { return s + x; }, 0);
  const doneVals = done.filter(function (x) { return x !== null; });
  const doneAvg = avg(doneVals);
  const engine = mod('engine');
  let st = null;
  try { st = engine ? await engine.charState() : null; } catch (e) { st = null; }

  // ----- Остальные сферы
  const sleep = await rowsIn('health.sleep', days);
  const pulse = (await rowsIn('health.pulse', days)).filter(function (x) { return x.context === 'morning'; });
  const ops = await rowsIn('finance.operations', days);
  const cats = await rows('finance.categories');
  const catKind = {}, catName = {};
  cats.forEach(function (c) { catKind[c.id] = c.kind; catName[c.id] = c.name; });
  let inc = 0, exp = 0; const byCat = {};
  ops.forEach(function (o) {
    if (catKind[o.category] === 'income') inc += Number(o.amount) || 0;
    else { exp += Number(o.amount) || 0; byCat[o.category] = (byCat[o.category] || 0) + (Number(o.amount) || 0); }
  });
  const topCats = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; }).slice(0, 3);
  const measures = (await rows('body.measure')).slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  const inWeek = measures.filter(function (m) { return m.date >= from && m.date <= to; });
  const lastM = inWeek.length ? inWeek[inWeek.length - 1] : null;
  const prevM = lastM ? measures.filter(function (m) { return m.date < lastM.date; }).pop() : null;
  const sets = await rowsIn('training.sets', days);
  const tonnage = sets.reduce(function (s, x) { return s + (Number(x.weight) || 0) / 10 * (Number(x.reps) || 0); }, 0);
  const trainDays = new Set(sets.map(function (x) { return x.date; })).size;
  const water = await rowsIn('nutrition.water', days);
  const inter = await rowsIn('people.interactions', days);
  const people = await rows('people.contacts');
  const pName = {}; people.forEach(function (p) { pName[p.id] = p.name; });
  const S = mod('storage');
  let entries = [];
  try { const ys = await S.listYears('journals.entries'); for (const y of ys) entries = entries.concat((await S.open('journals.entries', y)).all()); } catch (e) {}
  const dayEntries = entries.filter(function (e) { return e.kind === 'day' && e.ref >= from && e.ref <= to; });
  const moods = dayEntries.map(function (e) { return Number(e.mood); }).filter(function (x) { return x > 0; });
  const reviews = await rowsIn('dict.reviews', days);
  const notes = (await rows('knowledge.notes')).filter(function (n) { return n.created >= from && n.created <= to; });

  // ----- Страница
  body.appendChild(h('div', { class: 'kai-hero' },
    h('div', { class: 'kai-hero-title', text: 'Итоги недели' }),
    h('p', { class: 'kai-hero-text', text: title + (offset === 0 ? ' · текущая неделя' : '') }),
    h('div', { class: 'kai-row kai-mt' },
      ui.button('← Предыдущая', { kind: 'secondary', small: true, onClick: function () { offset--; renderWeekly(body, ctx); } }),
      offset < 0 ? ui.button('Следующая →', { kind: 'secondary', small: true, onClick: function () { offset++; renderWeekly(body, ctx); } }) : null,
      offset < 0 ? ui.button('Текущая', { kind: 'ghost', small: true, onClick: function () { offset = 0; renderWeekly(body, ctx); } }) : null)));

  body.appendChild(h('div', { class: 'kai-grid kai-mt' },
    h('div', { class: 'kai-col-3' }, ui.stat({ label: 'Опыт за неделю', value: fmt(xpWeek) + ' XP', hint: st ? 'всего ' + fmt(st.totalXp) + ' · ур. ' + st.charLevel : '', icon: 'bolt' })),
    h('div', { class: 'kai-col-3' }, ui.stat({ label: 'Привычки', value: doneAvg === null ? '—' : Math.round(doneAvg * 100) + ' %', hint: 'среднее выполнение', icon: 'check', tone: doneAvg === null ? undefined : doneAvg >= 0.7 ? 'ok' : 'warn' })),
    h('div', { class: 'kai-col-3' }, ui.stat({ label: 'Форма', value: st ? st.form + ' %' : '—', hint: 'за 14 дней', icon: 'target' })),
    h('div', { class: 'kai-col-3' }, ui.stat({ label: 'Настроение', value: moods.length ? fmt(avg(moods), 1) + ' / 10' : '—', hint: dayEntries.length + ' рефлексий', icon: 'heart' }))));

  const chart = h('div');
  setMarkup(chart, barsSvg(xp, days.map(function (d, i) { return DOW[i] + ' ' + Number(d.slice(8)); }), 'var(--kai-accent)'));
  body.appendChild(ui.card({ title: 'Опыт по дням', subtitle: 'XP за отметки привычек', icon: 'bolt', class: 'kai-mt' }, chart));

  const kv = function (k, v) { return h('div', { class: 'kai-kv' }, h('span', { class: 'kai-kv-k', text: k }), h('span', { class: 'kai-kv-v', text: v })); };
  const sleepAvg = avg(sleep.map(function (s) { return Number(s.duration_min) || 0; }).filter(Boolean));
  const qAvg = avg(sleep.map(function (s) { return Number(s.quality) || 0; }).filter(Boolean));
  const pAvg = avg(pulse.map(function (p) { return Number(p.bpm) || 0; }));
  const wAvg = avg(water.map(function (w) { return Number(w.ml) || 0; }));
  const weightTxt = lastM && lastM.weight ? fmt(lastM.weight / 10, 1) + ' кг' + (prevM && prevM.weight ? ' (' + (lastM.weight - prevM.weight > 0 ? '+' : '') + fmt((lastM.weight - prevM.weight) / 10, 1) + ')' : '') : 'замера не было';
  const waistTxt = lastM && lastM.waist ? fmt(lastM.waist / 10, 1) + ' см' + (prevM && prevM.waist ? ' (' + (lastM.waist - prevM.waist > 0 ? '+' : '') + fmt((lastM.waist - prevM.waist) / 10, 1) + ')' : '') : '—';

  body.appendChild(h('div', { class: 'kai-grid kai-mt' },
    h('div', { class: 'kai-col-6' }, ui.card({ title: 'Тело и здоровье', icon: 'heart' },
      kv('Вес', weightTxt), kv('Талия', waistTxt),
      kv('Сон в среднем', sleepAvg ? Math.floor(sleepAvg / 60) + ' ч ' + Math.round(sleepAvg % 60) + ' мин' + (qAvg ? ' · качество ' + Math.round(qAvg) + ' %' : '') : '—'),
      kv('Пульс покоя', pAvg ? Math.round(pAvg) + ' уд/мин' : '—'),
      kv('Вода в среднем', wAvg ? fmt(wAvg) + ' мл/день' : '—'),
      kv('Тренировки', trainDays ? trainDays + ' дн. · ' + sets.length + ' подходов · ' + fmt(tonnage) + ' кг' : '—'))),
    h('div', { class: 'kai-col-6' }, ui.card({ title: 'Деньги', icon: 'wallet' },
      kv('Доходы', rub(inc)), kv('Расходы', rub(exp)),
      kv('Баланс недели', (inc - exp >= 0 ? '+' : '−') + rub(Math.abs(inc - exp))),
      topCats.length ? kv('Больше всего', topCats.map(function (c) { return (catName[c] || '—') + ' ' + rub(byCat[c]); }).join(' · ')) : kv('Больше всего', '—')))));

  const peopleWeek = {};
  inter.forEach(function (x) { peopleWeek[x.who] = (peopleWeek[x.who] || 0) + 1; });
  dayEntries.forEach(function (e) { String(e.person || '').split(',').filter(Boolean).forEach(function (id) { peopleWeek[id] = (peopleWeek[id] || 0) + 1; }); });
  const ppl = Object.keys(peopleWeek).filter(function (id) { return pName[id]; }).sort(function (a, b) { return peopleWeek[b] - peopleWeek[a]; });
  body.appendChild(h('div', { class: 'kai-grid kai-mt' },
    h('div', { class: 'kai-col-6' }, ui.card({ title: 'Люди и рефлексия', icon: 'users' },
      kv('Встречи и звонки', String(inter.length)),
      kv('Рядом на этой неделе', ppl.length ? ppl.slice(0, 5).map(function (id) { return pName[id]; }).join(', ') : '—'),
      kv('Рефлексий дня', dayEntries.length + ' из 7'),
      dayEntries.length ? h('p', { class: 'kai-muted kai-mt', text: '«' + String(dayEntries[dayEntries.length - 1].a1 || '').slice(0, 140) + '»' }) : null)),
    h('div', { class: 'kai-col-6' }, ui.card({ title: 'Рост', icon: 'library' },
      kv('Новых заметок', String(notes.length)),
      kv('Повторений слов', String(reviews.length)),
      kv('Лучший день', (function () { const m = Math.max.apply(null, xp); if (!m) return '—'; const i = xp.indexOf(m); return DOW[i] + ' ' + Number(days[i].slice(8)) + ' · ' + m + ' XP'; })())))));

  body.appendChild(h('div', { class: 'kai-row kai-mt' },
    ui.button('Записать итоги недели в журнал', { kind: 'primary', icon: 'book', onClick: function () {
      try { plugin.app.commands.executeCommandById(plugin.manifest.id + ':journals-week'); } catch (e) {}
    } })));
}

function init(p) {
  plugin = p;
  const views = mod('views');
  if (views && views.registerSection) {
    views.registerSection({ id: 'weekly', group: 'main', title: 'Итоги недели', icon: 'target', step: 0, subtitle: 'Вся неделя на одной странице', render: renderWeekly });
  }
  p.addCommand({ id: 'weekly-open', name: 'Итоги недели: отчёт', callback: function () { try { mod('views').openMain('weekly'); } catch (e) {} } });
}

function dispose() { plugin = null; }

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

module.exports = { init: init, dispose: dispose, renderWeekly: renderWeekly };
