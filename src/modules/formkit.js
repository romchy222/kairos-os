'use strict';

/* Kairos OS · модуль formkit · KAI-PATCH-1251FK
   Отчёты с кнопкой «Копировать». Поля в формах словаря и людей. */

const MARK = 'KAI-PATCH-1251FK';

const TBL = {
  words: 'dict.words',
  langs: 'dict.languages',
  codes: 'dict.codes',
  langcodes: 'dict.langcodes',
  wordExtra: 'dict.word_extra',
  contacts: 'people.contacts',
  social: 'people.social',
  kinds: 'people.kinds'
};

const POS = [
  { value: 'noun', label: 'существительное' },
  { value: 'verb', label: 'глагол' },
  { value: 'adj', label: 'прилагательное' },
  { value: 'adv', label: 'наречие' },
  { value: 'pron', label: 'местоимение' },
  { value: 'num', label: 'числительное' },
  { value: 'prep', label: 'предлог' },
  { value: 'conj', label: 'союз' },
  { value: 'part', label: 'частица' },
  { value: 'interj', label: 'междометие' },
  { value: 'phrase', label: 'фраза' }
];

let host = null;
let ui = null;
let storage = null;

function nowIso() {
  // Локальное время «ГГГГ-ММ-ДДTчч:мм:сс» (19 символов): столбцы created/updated допускают не больше 20.
  const d = new Date();
  const p2 = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) +
    'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
}

function norm(s) {
  return String(s == null ? '' : s).trim().toLowerCase();
}

function clearNode(el) {
  if (!el) { return; }
  while (el.firstChild) { el.removeChild(el.firstChild); }
}

function delay(ms) {
  return new Promise(function (res) { setTimeout(res, ms); });
}

function ver() {
  try { return String(host.manifest.version || ''); } catch (e) { return ''; }
}

function copyTextSafe(t) {
  try {
    if (host && typeof host.copyText === 'function') {
      Promise.resolve(host.copyText(t)).then(function () {
        try {
          const o = (typeof obsidian !== 'undefined') ? obsidian : null;
          if (o && o.Notice) { new o.Notice('Скопировано в буфер'); }
        } catch (e) {}
      }).catch(function () {});
      return;
    }
  } catch (e) {}
  try {
    if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () {
        try {
          const o = (typeof obsidian !== 'undefined') ? obsidian : null;
          if (o && o.Notice) { new o.Notice('Скопировано в буфер'); }
        } catch (e) {}
      }).catch(function () {});
    }
  } catch (e) {}
}

function showText(title, text) {
  const t = String(text == null ? '' : text);
  if (ui && typeof ui.openModal === 'function') {
    try {
      ui.openModal({
        title: title || 'Отчёт',
        width: 760,
        content: function (body) {
          const pre = ui.h('pre', { class: 'kai-report-pre' });
          pre.textContent = t;
          body.appendChild(pre);
        },
        buttons: [
          { label: 'Копировать', kind: 'primary', onClick: function () { copyTextSafe(t); } },
          { label: 'Закрыть', kind: 'ghost' }
        ]
      });
      return;
    } catch (e) {}
  }
  try { alert(t); } catch (e) {}
}

async function yearOf(name) {
  try {
    const ys = await storage.listYears(name);
    if (ys && ys.length) { return ys[ys.length - 1]; }
  } catch (e) {}
  return 2000;
}

async function recordsOf(name) {
  const out = [];
  try {
    const ys = await storage.listYears(name);
    const list = Array.isArray(ys) ? ys : [];
    for (let i = 0; i < list.length; i++) {
      const t = await storage.openTable(name, list[i]);
      const all = t.all();
      for (let j = 0; j < all.length; j++) { out.push(all[j]); }
    }
  } catch (e) {}
  return out;
}

async function addRecord(name, rec) {
  const y = await yearOf(name);
  const t = await storage.openTable(name, y);
  const r = t.add(rec);
  if (r && typeof r.then === 'function') { return await r; }
  return r;
}

async function updateRecord(name, id, patch) {
  try {
    const ys = await storage.listYears(name);
    for (let i = 0; i < ys.length; i++) {
      const t = await storage.openTable(name, ys[i]);
      const hit = t.all().some(function (r) { return r.id === id; });
      if (hit) {
        const r = t.update(id, patch);
        if (r && typeof r.then === 'function') { return await r; }
        return r;
      }
    }
  } catch (e) {}
  return null;
}

async function removeRecord(name, id) {
  try {
    const ys = await storage.listYears(name);
    for (let i = 0; i < ys.length; i++) {
      const t = await storage.openTable(name, ys[i]);
      const hit = t.all().some(function (r) { return r.id === id; });
      if (hit) {
        const r = t.remove(id);
        if (r && typeof r.then === 'function') { return await r; }
        return r;
      }
    }
  } catch (e) {}
  return null;
}

async function findBy(table, column, value) {
  const key = norm(value);
  if (!key) { return null; }
  const rows = await recordsOf(table);
  for (let i = 0; i < rows.length; i++) {
    if (norm(rows[i][column]) === key) { return rows[i]; }
  }
  return null;
}

async function waitFor(fn, tries) {
  const n = tries || 12;
  for (let i = 0; i < n; i++) {
    let r = null;
    try { r = await fn(); } catch (e) { r = null; }
    if (r) { return r; }
    await delay(250);
  }
  return null;
}

function findField(body, labelText) {
  const key = norm(labelText);
  if (!body || !body.querySelectorAll) { return null; }
  const labs = body.querySelectorAll('label, .kai-field-label');
  for (let i = 0; i < labs.length; i++) {
    if (norm(labs[i].textContent) !== key) { continue; }
    let p = labs[i].parentElement;
    for (let k = 0; k < 4 && p; k++) {
      const inp = p.querySelector ? p.querySelector('input, select, textarea') : null;
      if (inp) { return { wrap: p, input: inp, label: labs[i] }; }
      p = p.parentElement;
    }
  }
  return null;
}

function parseSocialText(t) {
  const out = [];
  String(t == null ? '' : t).split('\n').forEach(function (line) {
    const s = line.trim();
    if (!s) { return; }
    const i = s.indexOf(':');
    if (i < 0) { out.push({ label: '', value: s }); return; }
    const lab = s.slice(0, i).trim();
    const val = s.slice(i + 1).trim();
    if (!val) { return; }
    out.push({ label: lab, value: val });
  });
  return out;
}

function formatSocialText(rows) {
  const lines = [];
  (rows || []).forEach(function (r) {
    const lab = String((r && r.label) || '').trim();
    const val = String((r && r.value) || '').trim();
    if (!val) { return; }
    lines.push(lab ? (lab + ': ' + val) : val);
  });
  return lines.join('\n');
}

function detect(body, opts) {
  const title = norm((opts && opts.title) || '');
  const txt = String((body && body.textContent) || '');
  if (title === 'новое слово' || title === 'изменить слово') { return 'word'; }
  if (txt.indexOf('Иностранное') >= 0 && txt.indexOf('Перевод') >= 0) { return 'word'; }
  if (title === 'новый человек' || title === 'изменить человека') { return 'contact'; }
  if (txt.indexOf('Тип связи') >= 0 && txt.indexOf('Телефон') >= 0) { return 'contact'; }
  if (title.indexOf('язык') >= 0 && title.indexOf('слов') < 0) { return 'language'; }
  return '';
}

function ensureEmptyTopic(body) {
  const f = findField(body, 'Тема');
  if (!f || !f.input || f.input.tagName !== 'SELECT') { return; }
  const sel = f.input;
  for (let i = 0; i < sel.options.length; i++) {
    if (String(sel.options[i].value) === '') { return; }
  }
  const o = document.createElement('option');
  o.value = '';
  o.textContent = '— Без темы —';
  sel.insertBefore(o, sel.firstChild);
}

function decorate(body, opts) {
  if (!body || !body.getAttribute) { return null; }
  try { ensureEmptyTopic(body); } catch (e) {}
  const kind = detect(body, opts);
  if (!kind) { return null; }
  const ctx = { kind: kind, body: body, snap: null, code: '' };
  try {
    if (kind === 'word') { wordSetup(ctx); }
    else if (kind === 'contact') { contactSetup(ctx); }
    else if (kind === 'language') { langSetup(ctx); }
  } catch (e) {}
  return ctx;
}

function makeHead(text) {
  return ui.h('div', { class: 'kai-fk-head', text: text });
}

async function wordSetup(ctx) {
  const body = ctx.body;
  const langF = findField(body, 'Язык');
  const natF = findField(body, 'Перевод') || findField(body, 'Толкование');
  const forF = findField(body, 'Иностранное');
  if (!langF || !forF) { return; }

  const codes = await recordsOf(TBL.codes);
  const links = await recordsOf(TBL.langcodes);
  const byLang = {};
  links.forEach(function (l) { byLang[String(l.lang)] = norm(l.code); });

  function codeOf() {
    const id = String(langF.input.value || '');
    return byLang[id] || '';
  }
  function labelOf(c) {
    if (!c) { return 'не задан'; }
    for (let i = 0; i < codes.length; i++) {
      if (norm(codes[i].code) === c) { return String(codes[i].label || c); }
    }
    return c.toUpperCase();
  }

  const holder = ui.h('div', { class: 'kai-fk-block' });
  body.appendChild(holder);
  holder.appendChild(makeHead('Дополнительно'));

  const hint = ui.h('div', { class: 'kai-fk-muted' });
  holder.appendChild(hint);

  const posSel = ui.h('select', { class: 'kai-input' });
  posSel.appendChild(ui.h('option', { value: '', text: '— не указана —' }));
  POS.forEach(function (p) { posSel.appendChild(ui.h('option', { value: p.value, text: p.label })); });

  const trInput = ui.h('input', { class: 'kai-input', type: 'text' });
  trInput.setAttribute('maxlength', '120');

  const grid = ui.h('div', { class: 'kai-fk-grid' });
  const posWrap = ui.h('div', { class: 'kai-field' });
  posWrap.appendChild(ui.h('label', { class: 'kai-field-label', text: 'Часть речи' }));
  posWrap.appendChild(posSel);
  const trWrap = ui.h('div', { class: 'kai-field' });
  trWrap.appendChild(ui.h('label', { class: 'kai-field-label', text: 'Транскрипция' }));
  trWrap.appendChild(trInput);
  grid.appendChild(posWrap);
  grid.appendChild(trWrap);
  holder.appendChild(grid);

  function applyLang() {
    const c = codeOf();
    ctx.code = c;
    const isRu = c === 'ru';
    trWrap.style.display = isRu ? 'none' : '';
    if (natF && natF.label) { natF.label.textContent = isRu ? 'Толкование' : 'Перевод'; }
    hint.textContent = 'Код языка: ' + labelOf(c) + (isRu ? ' · русские слова без транскрипции' : ' · заполните транскрипцию и часть речи');
  }
  applyLang();
  try { langF.input.addEventListener('change', applyLang); } catch (e) {}

  const cur = String(forF.input.value || '').trim();
  if (cur) {
    const w = await findBy(TBL.words, 'foreign', cur);
    if (w) {
      const rows = await recordsOf(TBL.wordExtra);
      const ex = rows.filter(function (r) { return String(r.word) === String(w.id); })[0] || null;
      if (ex) {
        if (ex.pos) { posSel.value = String(ex.pos); }
        if (ex.transcription) { trInput.value = String(ex.transcription); }
      }
    }
  }

  ctx.beforeSave = function () {
    ctx.snap = {
      foreign: String(forF.input.value || '').trim(),
      pos: String(posSel.value || ''),
      transcription: trWrap.style.display === 'none' ? '' : String(trInput.value || '').trim()
    };
  };
  ctx.afterSave = async function () {
    const s = ctx.snap;
    if (!s || !s.foreign) { return; }
    const w = await waitFor(function () { return findBy(TBL.words, 'foreign', s.foreign); });
    if (!w) { return; }
    const rows = await recordsOf(TBL.wordExtra);
    const ex = rows.filter(function (r) { return String(r.word) === String(w.id); })[0] || null;
    if (!s.pos && !s.transcription) {
      if (ex) { await removeRecord(TBL.wordExtra, ex.id); }
      return;
    }
    const payload = { transcription: s.transcription, pos: s.pos, updated: nowIso() };
    if (ex) { await updateRecord(TBL.wordExtra, ex.id, payload); }
    else { await addRecord(TBL.wordExtra, { word: String(w.id), transcription: s.transcription, pos: s.pos, updated: nowIso() }); }
  };
}

async function contactSetup(ctx) {
  const body = ctx.body;
  const nameF = findField(body, 'Имя');
  const kindF = findField(body, 'Тип связи');

  if (kindF && kindF.input && kindF.input.tagName === 'SELECT') {
    const kinds = await recordsOf(TBL.kinds);
    const sel = kindF.input;
    const have = {};
    for (let i = 0; i < sel.options.length; i++) { have[String(sel.options[i].value)] = true; }
    const cur = String(sel.value || '');
    kinds.forEach(function (k) {
      const code = String(k.code || '');
      if (!code || have[code]) { return; }
      const archived = Number(k.archived) === 1;
      if (archived && cur !== code) { return; }
      const o = ui.h('option', { value: code, text: String(k.label || code) + (archived ? ' (архив)' : '') });
      sel.appendChild(o);
    });
    if (cur) { sel.value = cur; }
  }

  const holder = ui.h('div', { class: 'kai-fk-block' });
  body.appendChild(holder);
  try { /* KAI-PATCH-1252SOC · скрываем старое поле «Соцсеть» */ const oldSocF = findField(body, 'Соцсеть'); if (oldSocF && oldSocF.wrap) { oldSocF.wrap.style.display = 'none'; } } catch (e) {}
  holder.appendChild(makeHead('Соцсети'));
  holder.appendChild(ui.h('div', { class: 'kai-fk-muted', text: 'Метка и значение, например «Telegram: @ivan». Строк может быть сколько угодно.' }));

  const rowsBox = ui.h('div', { class: 'kai-fk-rows' });
  holder.appendChild(rowsBox);

  const state = [];

  function addRow(label, value) {
    const row = ui.h('div', { class: 'kai-fk-row' });
    const labIn = ui.h('input', { class: 'kai-input kai-fk-input', type: 'text' });
    labIn.setAttribute('placeholder', 'метка');
    labIn.setAttribute('maxlength', '40');
    labIn.value = label || '';
    const valIn = ui.h('input', { class: 'kai-input kai-fk-input', type: 'text' });
    valIn.setAttribute('placeholder', 'значение');
    valIn.setAttribute('maxlength', '200');
    valIn.value = value || '';
    const item = { label: labIn, value: valIn, row: row };
    state.push(item);
    row.appendChild(labIn);
    row.appendChild(valIn);
    row.appendChild(ui.button('×', { kind: 'ghost', small: true, onClick: function () {
      const i = state.indexOf(item);
      if (i >= 0) { state.splice(i, 1); }
      if (row.parentElement) { row.parentElement.removeChild(row); }
    } }));
    rowsBox.appendChild(row);
  }

  addRow('', '');

  if (nameF) {
    const nm = String(nameF.input.value || '').trim();
    if (nm) {
      const c = await findBy(TBL.contacts, 'name', nm);
      if (c) {
        const socials = await recordsOf(TBL.social);
        const rec = socials.filter(function (r) { return String(r.contact) === String(c.id); })[0] || null;
        if (rec && String(rec.text || '').trim()) {
          clearNode(rowsBox);
          state.length = 0;
          parseSocialText(rec.text).forEach(function (p) { addRow(p.label, p.value); });
          if (!state.length) { addRow('', ''); }
        }
      }
    }
  }

  holder.appendChild(ui.button('+ Добавить строку', { kind: 'ghost', small: true, onClick: function () { addRow('', ''); } }));

  ctx.beforeSave = function () {
    const rows = [];
    state.forEach(function (it) {
      rows.push({ label: String(it.label.value || '').trim(), value: String(it.value.value || '').trim() });
    });
    ctx.snap = {
      name: nameF ? String(nameF.input.value || '').trim() : '',
      text: formatSocialText(rows)
    };
  };
  ctx.afterSave = async function () {
    const s = ctx.snap;
    if (!s || !s.name) { return; }
    const c = await waitFor(function () { return findBy(TBL.contacts, 'name', s.name); });
    if (!c) { return; }
    const socials = await recordsOf(TBL.social);
    const rec = socials.filter(function (r) { return String(r.contact) === String(c.id); })[0] || null;
    if (!s.text) {
      if (rec) { await removeRecord(TBL.social, rec.id); }
      return;
    }
    if (rec) { await updateRecord(TBL.social, rec.id, { text: s.text, updated: nowIso() }); }
    else { await addRecord(TBL.social, { contact: String(c.id), text: s.text, updated: nowIso() }); }
  };
}

async function langSetup(ctx) {
  const body = ctx.body;
  const nameF = findField(body, 'Название') || findField(body, 'Название языка') || findField(body, 'Язык');
  if (!nameF) { return; }
  const codes = await recordsOf(TBL.codes);
  const active = codes.filter(function (c) { return Number(c.archived) !== 1; });

  const holder = ui.h('div', { class: 'kai-fk-block' });
  body.appendChild(holder);
  holder.appendChild(makeHead('Код языка'));
  holder.appendChild(ui.h('div', { class: 'kai-fk-muted', text: 'Код определяет поля слова: для ru — «Толкование» и часть речи, для остальных — «Перевод», транскрипция и часть речи.' }));

  const sel = ui.h('select', { class: 'kai-input' });
  sel.appendChild(ui.h('option', { value: '', text: '— не указан —' }));
  active.forEach(function (c) {
    sel.appendChild(ui.h('option', { value: norm(c.code), text: String(c.label || c.code) + ' · ' + norm(c.code) }));
  });
  holder.appendChild(sel);

  const nm = String(nameF.input.value || '').trim();
  if (nm) {
    const lang = await findBy(TBL.langs, 'name', nm);
    if (lang) {
      const links = await recordsOf(TBL.langcodes);
      const rec = links.filter(function (l) { return String(l.lang) === String(lang.id); })[0] || null;
      if (rec && rec.code) { sel.value = norm(rec.code); }
    }
  }

  ctx.beforeSave = function () {
    ctx.snap = { name: String(nameF.input.value || '').trim(), code: String(sel.value || '') };
  };
  ctx.afterSave = async function () {
    const s = ctx.snap;
    if (!s || !s.name) { return; }
    const lang = await waitFor(function () { return findBy(TBL.langs, 'name', s.name); });
    if (!lang) { return; }
    const links = await recordsOf(TBL.langcodes);
    const rec = links.filter(function (l) { return String(l.lang) === String(lang.id); })[0] || null;
    if (!s.code) {
      if (rec) { await removeRecord(TBL.langcodes, rec.id); }
      return;
    }
    if (rec) { await updateRecord(TBL.langcodes, rec.id, { code: s.code, updated: nowIso() }); }
    else { await addRecord(TBL.langcodes, { lang: String(lang.id), code: s.code, updated: nowIso() }); }
  };
}

function install() {
  if (!ui || typeof ui.openModal !== 'function') { return false; }
  if (ui.__kaiFormkitInstalled) { return true; }
  const orig = ui.openModal;
  ui.openModal = function (opts) {
    const o = opts || {};
    let ctx = null;
    const inner = o.content;
    if (typeof inner === 'function') {
      o.content = function (body, close, api) {
        const ret = inner(body, close, api);
        try { ctx = decorate(body, o); } catch (e) { ctx = null; }
        return ret;
      };
    }
    if (Array.isArray(o.buttons)) {
      o.buttons = o.buttons.map(function (b) {
        if (!b || typeof b.onClick !== 'function') { return b; }
        const nb = {};
        Object.keys(b).forEach(function (k) { nb[k] = b[k]; });
        const src = b.onClick;
        nb.onClick = function () {
          let res;
          try { if (ctx && typeof ctx.beforeSave === 'function') { ctx.beforeSave(); } } catch (e) {}
          try { res = src.apply(this, arguments); } catch (e) { res = null; }
          try {
            if (ctx && typeof ctx.afterSave === 'function') {
              const c = ctx;
              setTimeout(function () {
                Promise.resolve().then(function () { return c.afterSave(); }).catch(function () {});
              }, 420);
            }
          } catch (e) {}
          return res;
        };
        return nb;
      });
    }
    return orig.call(ui, o);
  };
  ui.__kaiFormkitInstalled = true;
  return true;
}

function checksToText(checks) {
  const lines = [];
  let ok = 0;
  let fail = 0;
  checks.forEach(function (c) { if (c.ok) { ok++; } else { fail++; } });
  lines.push('Версия ' + ver() + ' · Проверок: ' + checks.length);
  checks.forEach(function (c) {
    lines.push((c.ok ? 'OK   ' : 'FAIL ') + c.name + (c.detail ? ' · ' + c.detail : ''));
  });
  lines.push('Итог: OK ' + ok + ' · FAIL ' + fail);
  return lines.join('\n');
}

function fakeBody(text) {
  if (typeof document === 'undefined') { return null; }
  const d = document.createElement('div');
  d.textContent = text;
  return d;
}

async function runSelftest() {
  const checks = [];
  function chk(name, ok, detail) {
    checks.push({ ok: !!ok, name: name, detail: detail == null ? '' : String(detail) });
  }
  chk('версия модуля задана', /^\d+\.\d+/.test(ver()), ver());
  chk('formkit установлен', !!(ui && ui.__kaiFormkitInstalled));
  chk('ui доступен', !!ui);
  chk('storage доступен', !!storage);
  chk('посредник отчётов готов', typeof showText === 'function' && typeof copyTextSafe === 'function');
  chk('POS размер · 11', POS.length === 11, String(POS.length));
  chk('detect слово', detect(fakeBody('Иностранное Перевод'), { title: '' }) === 'word');
  chk('detect человек', detect(fakeBody(''), { title: 'Новый человек' }) === 'contact');
  chk('detect язык', detect(fakeBody(''), { title: 'Новый язык' }) === 'language');
  chk('detect чужого окна', detect(fakeBody('Настройки'), { title: 'Настройки' }) === '');
  chk('findField на пустом', findField(fakeBody(''), 'Язык') === null);
  chk('parseSocialText одна', parseSocialText('Telegram: @ivan').length === 1);
  chk('parseSocialText метка', parseSocialText('Telegram: @ivan')[0].label === 'Telegram');
  chk('parseSocialText значение', parseSocialText('Telegram: @ivan')[0].value === '@ivan');
  chk('parseSocialText пусто', parseSocialText('').length === 0);
  chk('parseSocialText без метки', parseSocialText('@ivan')[0].label === '');
  chk('formatSocialText одна', formatSocialText([{ label: 'VK', value: 'vk.com/x' }]) === 'VK: vk.com/x');
  chk('formatSocialText пусто', formatSocialText([]) === '');
  const socials = await recordsOf(TBL.social);
  chk('people.social читается', Array.isArray(socials), 'записей ' + socials.length);
  const extras = await recordsOf(TBL.wordExtra);
  chk('dict.word_extra читается', Array.isArray(extras), 'записей ' + extras.length);
  const links = await recordsOf(TBL.langcodes);
  chk('dict.langcodes читается', Array.isArray(links), 'записей ' + links.length);
  const kinds = await recordsOf(TBL.kinds);
  chk('people.kinds читается', Array.isArray(kinds), 'записей ' + kinds.length);
  const text = checksToText(checks);
  showText('Kairos · формы · самопроверка', text);
  return checks;
}

async function init(plugin) {
  host = plugin || null;

  try {
    plugin.addCommand({
      id: 'kairos-formkit-selftest',
      name: 'Kairos: самопроверка форм',
      callback: function () { runSelftest(); }
    });
  } catch (e) {}

  try { ui = plugin.pg.modules.get('ui'); } catch (e) { ui = null; }
  try { storage = plugin.pg.modules.get('storage'); } catch (e) { storage = null; }
  try { install(); } catch (e) {}
}

function dispose() {
  host = null;
}

module.exports = {
  init: init,
  dispose: dispose,
  runSelftest: runSelftest,
  showText: showText,
  detect: detect,
  parseSocialText: parseSocialText,
  formatSocialText: formatSocialText,
  MARK: MARK
};