'use strict';
// Kairos OS · quick.js · «Быстрая запись»: одно окно для ежедневных действий
// без захода в разделы — привычки, деньги, вода, сон, рефлексия.

let plugin = null;

function mod(n) { try { return plugin.pg.modules.get(n) || null; } catch (e) { return null; } }
function pad(n) { return String(n).padStart(2, '0'); }
function today() { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function notice(t) { try { new obsidian.Notice(t); } catch (e) {} }
function refresh() { try { mod('views').refreshViews(); } catch (e) {} }

const TABS = [['habits', 'Привычки', 'check'], ['money', 'Деньги', 'wallet'], ['water', 'Вода', 'sparkle'], ['sleep', 'Сон', 'moon'], ['journal', 'Рефлексия', 'book']];

/* ---------- Привычки на сегодня ---------- */
async function paneHabits(ui, box) {
  const h = ui.h;
  const H = mod('habits');
  const S = mod('storage');
  const d = today();
  const list = (H && H.listHabits ? await H.listHabits() : []).filter(function (x) { return !x.until || d <= x.until; });
  if (!list.length) { box.appendChild(ui.empty({ icon: 'check', title: 'Привычек пока нет', text: 'Добавьте их в разделе «Привычки».' })); return; }
  let marks = [];
  try { marks = (await S.open('habits.marks', Number(d.slice(0, 4)))).all().filter(function (m) { return m.date === d; }); } catch (e) { marks = []; }
  const val = function (id) { const m = marks.find(function (x) { return x.habit === id; }); return m ? Number(m.value) || 0 : 0; };
  const names = {};
  (mod('core') ? mod('core').ATTRIBUTES : []).forEach(function (a) { names[a.id] = a.name; });
  list.forEach(function (hb) {
    const done = val(hb.id) >= (Number(hb.norm) || 1);
    let control;
    if (hb.kind === 'binary') {
      control = ui.button(done ? 'Готово' : 'Отметить', { kind: done ? 'secondary' : 'primary', small: true, icon: 'check', onClick: async function () {
        try { await H.markHabit(hb.id, d, done ? 0 : 1); refresh(); rerender(); } catch (e) { notice('Привычка: ' + e.message); }
      } });
    } else {
      const inp = h('input', { class: 'kai-input', type: 'number', min: 0, style: { width: '76px' } });
      inp.value = String(val(hb.id) || '');
      const save = async function () { try { await H.markHabit(hb.id, d, Math.max(0, Math.floor(Number(inp.value) || 0))); refresh(); rerender(); } catch (e) { notice('Привычка: ' + e.message); } };
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') save(); });
      control = h('div', { class: 'kai-row', style: { gap: '6px', flexWrap: 'nowrap' } }, inp, h('span', { class: 'kai-muted', text: 'из ' + hb.norm + (hb.unit ? ' ' + hb.unit : '') }), ui.button('', { kind: 'ghost', small: true, icon: 'check', onClick: save }));
    }
    box.appendChild(h('div', { class: 'kai-quick-row' + (done ? ' is-done' : '') },
      h('div', { style: { flex: '1', minWidth: '0' } }, h('div', { class: 'kai-quick-title', text: hb.title }), h('div', { class: 'kai-muted', text: names[hb.attr] || '' })),
      control));
  });
  function rerender() { ui.clear(box); paneHabits(ui, box); }
}

/* ---------- Деньги ---------- */
async function paneMoney(ui, box) {
  const h = ui.h;
  const F = mod('finance');
  const data = F && F.loadAll ? await F.loadAll() : null;
  const accounts = data ? (data.accounts || []).filter(function (a) { return !Number(a.archived); }) : [];
  const cats = data ? (data.cats || data.categories || []).filter(function (c) { return !Number(c.archived); }) : [];
  if (!accounts.length) { box.appendChild(ui.empty({ icon: 'wallet', title: 'Нет счетов', text: 'Создайте счёт в разделе «Финансы».' })); return; }
  let kind = 'expense';
  const amount = h('input', { class: 'kai-input', type: 'number', min: 0, step: '0.01', placeholder: 'Сумма, ₽' });
  const catSel = h('select', { class: 'kai-input' });
  const accSel = h('select', { class: 'kai-input' });
  accounts.forEach(function (a) { accSel.appendChild(h('option', { value: a.id, text: a.name })); });
  const note = h('input', { class: 'kai-input', type: 'text', placeholder: 'Комментарий (необязательно)' });
  const fillCats = function () {
    ui.clear(catSel);
    cats.filter(function (c) { return c.kind === kind; }).forEach(function (c) { catSel.appendChild(h('option', { value: c.id, text: c.name })); });
  };
  const seg = h('div', { class: 'kai-seg' });
  [['expense', 'Расход'], ['income', 'Доход']].forEach(function (x) {
    const b = h('button', { type: 'button', class: 'kai-seg-btn' + (x[0] === kind ? ' is-active' : ''), text: x[1], onClick: function () {
      kind = x[0]; seg.querySelectorAll('.kai-seg-btn').forEach(function (y) { y.classList.remove('is-active'); }); b.classList.add('is-active'); fillCats();
    } });
    seg.appendChild(b);
  });
  fillCats();
  const save = async function () {
    const rub = Number(String(amount.value).replace(',', '.'));
    if (!isFinite(rub) || rub <= 0) { notice('Введите сумму больше нуля'); return; }
    const r = await F.addOperation({ date: today(), account: accSel.value, category: catSel.value, amount: Math.round(rub * 100), note: note.value.trim() });
    if (r && r.ok === false) { notice((r.errors || ['Ошибка'])[0]); return; }
    notice((kind === 'expense' ? 'Расход' : 'Доход') + ' записан: ' + rub + ' ₽');
    amount.value = ''; note.value = ''; amount.focus(); refresh();
  };
  amount.addEventListener('keydown', function (e) { if (e.key === 'Enter') save(); });
  box.appendChild(h('div', { class: 'kai-quick-form' }, seg, amount, h('div', { class: 'kai-row' }, catSel, accSel), note,
    ui.button('Записать', { kind: 'primary', icon: 'check', onClick: save })));
  setTimeout(function () { amount.focus(); }, 50);
}

/* ---------- Вода ---------- */
async function paneWater(ui, box) {
  const h = ui.h;
  const N = mod('nutrition');
  const S = mod('storage');
  const d = today();
  const current = async function () {
    try { const r = (await S.open('nutrition.water', Number(d.slice(0, 4)))).all().find(function (x) { return x.date === d; }); return r ? Number(r.ml) || 0 : 0; } catch (e) { return 0; }
  };
  const label = h('div', { class: 'kai-quick-big', text: '…' });
  const paint = async function () { label.textContent = (await current()) + ' мл сегодня'; };
  const addMl = function (ml) {
    return ui.button('+' + ml + ' мл', { kind: 'secondary', onClick: async function () {
      const r = N && N.addWaterQuick ? await N.addWaterQuick(d, ml) : null;
      if (r && r.ok === false) { notice((r.errors || ['Ошибка'])[0]); return; }
      paint(); refresh();
    } });
  };
  box.appendChild(h('div', { class: 'kai-quick-form' }, label, h('div', { class: 'kai-row' }, addMl(150), addMl(250), addMl(500))));
  paint();
}

/* ---------- Сон ---------- */
async function paneSleep(ui, box) {
  const h = ui.h;
  const S = mod('storage');
  const d = today();
  const bed = h('input', { class: 'kai-input', type: 'time' }); bed.value = '23:00';
  const wake = h('input', { class: 'kai-input', type: 'time' }); wake.value = '07:00';
  const q = h('input', { type: 'range', min: 0, max: 100, step: 5 }); q.value = '75';
  const qLabel = h('span', { class: 'kai-muted', text: 'Качество: 75 %' });
  q.addEventListener('input', function () { qLabel.textContent = 'Качество: ' + q.value + ' %'; });
  const save = async function () {
    const toMin = function (v) { const p = String(v).split(':'); return Number(p[0]) * 60 + Number(p[1]); };
    let dur = toMin(wake.value) - toMin(bed.value); if (dur <= 0) dur += 1440;
    try {
      const t = await S.open('health.sleep', Number(d.slice(0, 4)));
      const ex = t.all().find(function (x) { return x.date === d; });
      const rec = { date: d, bedtime: bed.value, wake: wake.value, duration_min: dur, quality: Number(q.value), note: '', created: d };
      if (ex) t.update(ex.id, rec); else t.add(rec);
      await t.flush();
      notice('Сон записан: ' + Math.floor(dur / 60) + ' ч ' + (dur % 60) + ' мин'); refresh();
    } catch (e) { notice('Сон: ' + (e.errors ? e.errors[0] : e.message)); }
  };
  box.appendChild(h('div', { class: 'kai-quick-form' },
    h('div', { class: 'kai-row' }, h('label', { class: 'kai-muted', text: 'Лёг' }), bed, h('label', { class: 'kai-muted', text: 'Встал' }), wake),
    h('div', { class: 'kai-row' }, q, qLabel),
    ui.button('Записать сон за прошлую ночь', { kind: 'primary', icon: 'check', onClick: save })));
}

/* ---------- Рефлексия ---------- */
function paneJournal(ui, box, close) {
  const h = ui.h;
  const run = function (id) { close(); try { plugin.app.commands.executeCommandById(plugin.manifest.id + ':' + id); } catch (e) {} };
  box.appendChild(h('div', { class: 'kai-quick-form' },
    h('p', { class: 'kai-muted', text: 'Пять вопросов о дне и отметка людей, которые повлияли.' }),
    h('div', { class: 'kai-row' },
      ui.button('Рефлексия дня', { kind: 'primary', icon: 'book', onClick: function () { run('journals-day'); } }),
      ui.button('Итоги недели', { kind: 'secondary', onClick: function () { run('journals-week'); } }))));
}

function openQuick(startTab) {
  const ui = mod('ui');
  if (!ui) return;
  const h = ui.h;
  let tab = startTab || 'habits';
  ui.openModal({
    title: 'Быстрая запись',
    width: 560,
    content: function (body, close) {
      const tabs = h('div', { class: 'kai-quick-tabs' });
      const pane = h('div', { class: 'kai-quick-pane' });
      const show = function (id) {
        tab = id;
        tabs.querySelectorAll('.kai-quick-tab').forEach(function (b) { b.classList.toggle('is-active', b.dataset.tab === id); });
        ui.clear(pane);
        const fn = { habits: paneHabits, money: paneMoney, water: paneWater, sleep: paneSleep, journal: paneJournal }[id];
        Promise.resolve(fn(ui, pane, close)).catch(function (e) { pane.appendChild(h('p', { class: 'kai-muted', text: 'Ошибка: ' + e.message })); });
      };
      TABS.forEach(function (t, i) {
        const b = h('button', { type: 'button', class: 'kai-quick-tab', title: (i + 1) + ' — ' + t[1], onClick: function () { show(t[0]); } }, ui.icon(t[2], 16), h('span', { text: t[1] }));
        b.dataset.tab = t[0];
        tabs.appendChild(b);
      });
      body.appendChild(tabs);
      body.appendChild(pane);
      body.appendChild(h('div', { class: 'kai-muted kai-quick-hint', text: 'Горячую клавишу для этого окна можно назначить: Настройки → Горячие клавиши → «Быстрая запись». Alt+1…5 переключают вкладки.' }));
      body.addEventListener('keydown', function (e) {
        if (e.altKey && e.key >= '1' && e.key <= '5') { e.preventDefault(); show(TABS[Number(e.key) - 1][0]); }
      });
      show(tab);
    }
  });
}

function init(p) {
  plugin = p;
  // Горячую клавишу по умолчанию не задаём (правило каталога Obsidian): пользователь назначает её сам.
  p.addCommand({ id: 'quick-entry', name: 'Быстрая запись', callback: function () { openQuick(); } });
  p.addRibbonIcon('zap', 'Быстрая запись', function () { openQuick(); });
}

function dispose() { plugin = null; }

module.exports = { init: init, dispose: dispose, openQuick: openQuick };
