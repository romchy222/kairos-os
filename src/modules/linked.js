'use strict';

/* Kairos OS · модуль linked · KAI-PATCH-1246L
   Связи заметок и ресурсов, атрибут темы, старые теги — прямо в формах. */

const MARK = 'KAI-PATCH-1246L';

const TBL = {
  notes: 'knowledge.notes',
  resources: 'knowledge.resources',
  topics: 'knowledge.topics',
  noteRes: 'knowledge.note_resources',
  topicAttrs: 'knowledge.topic_attrs'
};

const ATTR_OPTIONS = [
  { value: '', label: 'Без атрибута' },
  { value: 'health', label: 'Здоровье' },
  { value: 'intellect', label: 'Интеллект' },
  { value: 'spirit', label: 'Духовность' },
  { value: 'social', label: 'Социум' },
  { value: 'career', label: 'Карьера' },
  { value: 'finance', label: 'Финансы' }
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
  if (!el) return;
  while (el.firstChild) { el.removeChild(el.firstChild); }
}

function ver() {
  try { return String(host.manifest.version || ''); } catch (e) { return ''; }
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

function readField(body, labelText) {
  if (!body) { return ''; }
  const key = norm(labelText);
  const nodes = body.querySelectorAll('.kai-field, .kai-form-field');
  for (let i = 0; i < nodes.length; i++) {
    const lab = nodes[i].querySelector('label, .kai-field-label');
    if (!lab) { continue; }
    if (norm(lab.textContent) === key) {
      const inp = nodes[i].querySelector('input, select, textarea');
      if (inp) { return String(inp.value || '').trim(); }
    }
  }
  const first = body.querySelector('input.kai-input');
  return first ? String(first.value || '').trim() : '';
}

function detect(body, opts) {
  const title = String((opts && opts.title) || '').trim();
  const txt = String((body && body.textContent) || '');
  if (txt.indexOf('Тело заметки') >= 0) { return 'note'; }
  if (title === 'Новая заметка' || title === 'Изменить заметку') { return 'note'; }
  if (title === 'Новый ресурс' || title === 'Изменить ресурс') { return 'resource'; }
  if (title === 'Новая тема' || title === 'Изменить тему') { return 'topic'; }
  if (txt.indexOf('Ссылка') >= 0 && txt.indexOf('Оценка') >= 0) { return 'resource'; }
  if (txt.indexOf('Описание') >= 0 && txt.indexOf('Название') >= 0) { return 'topic'; }
  return '';
}

function widenSelects(body) {
  if (!body || !body.querySelectorAll) { return; }
  const list = body.querySelectorAll('select');
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (!s || !s.style) { continue; }
    const w = s.offsetWidth || 0;
    if (w <= 0 || w >= 90) { continue; }
    s.style.minWidth = '180px';
    s.style.flex = '1 1 200px';
  }
}

function decorate(body, opts) {
  if (!body || !body.getAttribute) { return; }
  if (body.getAttribute('data-kai-linked') === '1') { return; }
  body.setAttribute('data-kai-linked', '1');
  setTimeout(function () { try { widenSelects(body); } catch (e) {} }, 80);
  setTimeout(function () { try { widenSelects(body); } catch (e) {} }, 280);
  const kind = detect(body, opts);
  if (!kind) { return; }
  const holder = ui.h('div', { class: 'kai-link-block' });
  body.appendChild(holder);
  if (kind === 'note') { paintNote(holder, body); }
  else if (kind === 'resource') { paintResource(holder, body); }
  else if (kind === 'topic') { paintTopic(holder, body); }
}

async function paintNote(holder, body) {
  clearNode(holder);
  holder.appendChild(ui.h('div', { class: 'kai-link-head', text: 'Ресурсы по заметке' }));
  const title = readField(body, 'Заголовок');
  const notes = await recordsOf(TBL.notes);
  let note = null;
  if (title) {
    const key = norm(title);
    for (let i = 0; i < notes.length; i++) {
      if (norm(notes[i].title) === key) { note = notes[i]; break; }
    }
  }
  if (!note) {
    holder.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Сохраните заметку — после этого можно привязать ресурсы.' }));
    return;
  }
  const tags = String(note.tags || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  if (tags.length) {
    holder.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Старые теги' }));
    const box = ui.h('div', { class: 'kai-link-tags' });
    tags.forEach(function (t) { box.appendChild(ui.h('span', { class: 'kai-link-tag', text: t })); });
    holder.appendChild(box);
  }
  const links = (await recordsOf(TBL.noteRes)).filter(function (l) { return l.note === note.id; });
  if (links.length) {
    const list = ui.h('div', { class: 'kai-link-list' });
    links.forEach(function (l) {
      const row = ui.h('div', { class: 'kai-link-row' });
      row.appendChild(ui.h('div', { class: 'kai-link-name', text: String(l.resource_title || l.resource || 'Без названия') }));
      row.appendChild(ui.button('Отвязать', { kind: 'ghost', small: true, onClick: function () {
        removeRecord(TBL.noteRes, l.id).then(function () { paintNote(holder, body); }).catch(function () {});
      } }));
      list.appendChild(row);
    });
    holder.appendChild(list);
  } else {
    holder.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Связей пока нет.' }));
  }
  const resources = await recordsOf(TBL.resources);
  const form = ui.h('div', { class: 'kai-link-form' });
  const sel = ui.h('select', { class: 'kai-input' });
  sel.appendChild(ui.h('option', { value: '', text: '— выберите ресурс —' }));
  resources.forEach(function (r) { sel.appendChild(ui.h('option', { value: r.id, text: String(r.title || r.id) })); });
  form.appendChild(sel);
  form.appendChild(ui.button('+ Привязать', { kind: 'primary', small: true, onClick: function () {
    const rid = sel.value;
    if (!rid) { return; }
    const rec = resources.filter(function (r) { return r.id === rid; })[0];
    addRecord(TBL.noteRes, {
      note: note.id,
      note_title: String(note.title || ''),
      resource: rid,
      resource_title: String((rec && rec.title) || ''),
      created: nowIso()
    }).then(function () { paintNote(holder, body); }).catch(function (e) {
      try { alert(String((e && e.message) || e)); } catch (er) {}
    });
  } }));
  holder.appendChild(form);
}

async function paintResource(holder, body) {
  clearNode(holder);
  holder.appendChild(ui.h('div', { class: 'kai-link-head', text: 'Заметки по ресурсу' }));
  const title = readField(body, 'Название');
  const resources = await recordsOf(TBL.resources);
  let res = null;
  if (title) {
    const key = norm(title);
    for (let i = 0; i < resources.length; i++) {
      if (norm(resources[i].title) === key) { res = resources[i]; break; }
    }
  }
  if (!res) {
    holder.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Сохраните ресурс — после этого можно привязать заметки.' }));
    return;
  }
  const links = (await recordsOf(TBL.noteRes)).filter(function (l) { return l.resource === res.id; });
  if (links.length) {
    const list = ui.h('div', { class: 'kai-link-list' });
    links.forEach(function (l) {
      const row = ui.h('div', { class: 'kai-link-row' });
      row.appendChild(ui.h('div', { class: 'kai-link-name', text: String(l.note_title || l.note || 'Без названия') }));
      row.appendChild(ui.button('Отвязать', { kind: 'ghost', small: true, onClick: function () {
        removeRecord(TBL.noteRes, l.id).then(function () { paintResource(holder, body); }).catch(function () {});
      } }));
      list.appendChild(row);
    });
    holder.appendChild(list);
  } else {
    holder.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Связей пока нет.' }));
  }
  const notes = await recordsOf(TBL.notes);
  const form = ui.h('div', { class: 'kai-link-form' });
  const sel = ui.h('select', { class: 'kai-input' });
  sel.appendChild(ui.h('option', { value: '', text: '— выберите заметку —' }));
  notes.forEach(function (n) { sel.appendChild(ui.h('option', { value: n.id, text: String(n.title || n.id) })); });
  form.appendChild(sel);
  form.appendChild(ui.button('+ Привязать', { kind: 'primary', small: true, onClick: function () {
    const nid = sel.value;
    if (!nid) { return; }
    const rec = notes.filter(function (n) { return n.id === nid; })[0];
    addRecord(TBL.noteRes, {
      note: nid,
      note_title: String((rec && rec.title) || ''),
      resource: res.id,
      resource_title: String(res.title || ''),
      created: nowIso()
    }).then(function () { paintResource(holder, body); }).catch(function (e) {
      try { alert(String((e && e.message) || e)); } catch (er) {}
    });
  } }));
  holder.appendChild(form);
}

async function setTopicAttr(topicId, attr) {
  const rows = await recordsOf(TBL.topicAttrs);
  const cur = rows.filter(function (r) { return r.topic === topicId; })[0] || null;
  if (!attr) {
    if (cur) { await removeRecord(TBL.topicAttrs, cur.id); }
    return true;
  }
  if (cur) {
    await updateRecord(TBL.topicAttrs, cur.id, { attr: attr, updated: nowIso() });
    return true;
  }
  await addRecord(TBL.topicAttrs, { topic: topicId, attr: attr, updated: nowIso() });
  return true;
}

async function paintTopic(holder, body) {
  clearNode(holder);
  holder.appendChild(ui.h('div', { class: 'kai-link-head', text: 'Атрибут темы' }));
  const title = readField(body, 'Название');
  const topics = await recordsOf(TBL.topics);
  let topic = null;
  if (title) {
    const key = norm(title);
    for (let i = 0; i < topics.length; i++) {
      if (norm(topics[i].name) === key) { topic = topics[i]; break; }
    }
  }
  if (!topic) {
    holder.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Сохраните тему — после этого можно указать атрибут.' }));
    return;
  }
  const rows = await recordsOf(TBL.topicAttrs);
  const cur = rows.filter(function (r) { return r.topic === topic.id; })[0] || null;
  const sel = ui.h('select', { class: 'kai-input' });
  ATTR_OPTIONS.forEach(function (o) {
    const op = ui.h('option', { value: o.value, text: o.label });
    if (cur && String(cur.attr || '') === o.value) { op.selected = true; }
    sel.appendChild(op);
  });
  const form = ui.h('div', { class: 'kai-link-form' });
  form.appendChild(sel);
  form.appendChild(ui.button('Сохранить', { kind: 'primary', small: true, onClick: function () {
    setTopicAttr(topic.id, sel.value).then(function () { paintTopic(holder, body); }).catch(function (e) {
      try { alert(String((e && e.message) || e)); } catch (er) {}
    });
  } }));
  holder.appendChild(form);
}

async function paintAll(holder) {
  clearNode(holder);
  const links = await recordsOf(TBL.noteRes);
  const notes = await recordsOf(TBL.notes);
  const resources = await recordsOf(TBL.resources);
  const noteById = {};
  const resById = {};
  notes.forEach(function (n) { noteById[n.id] = n; });
  resources.forEach(function (r) { resById[r.id] = r; });
  if (links.length) {
    const list = ui.h('div', { class: 'kai-link-list' });
    links.forEach(function (l) {
      const row = ui.h('div', { class: 'kai-link-row' });
      const n = noteById[l.note];
      const r = resById[l.resource];
      const left = String((n && n.title) || l.note_title || l.note || '?');
      const right = String((r && r.title) || l.resource_title || l.resource || '?');
      row.appendChild(ui.h('div', { class: 'kai-link-name', text: left + '  →  ' + right }));
      row.appendChild(ui.button('Отвязать', { kind: 'ghost', small: true, onClick: function () {
        removeRecord(TBL.noteRes, l.id).then(function () { paintAll(holder); }).catch(function () {});
      } }));
      list.appendChild(row);
    });
    holder.appendChild(list);
  } else {
    holder.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Связей пока нет.' }));
  }
  const form = ui.h('div', { class: 'kai-link-form' });
  const noteSel = ui.h('select', { class: 'kai-input' });
  noteSel.appendChild(ui.h('option', { value: '', text: '— заметка —' }));
  notes.forEach(function (n) { noteSel.appendChild(ui.h('option', { value: n.id, text: String(n.title || n.id) })); });
  const resSel = ui.h('select', { class: 'kai-input' });
  resSel.appendChild(ui.h('option', { value: '', text: '— ресурс —' }));
  resources.forEach(function (r) { resSel.appendChild(ui.h('option', { value: r.id, text: String(r.title || r.id) })); });
  form.appendChild(noteSel);
  form.appendChild(resSel);
  form.appendChild(ui.button('Привязать', { kind: 'primary', small: true, onClick: function () {
    if (!noteSel.value || !resSel.value) { return; }
    const n = noteById[noteSel.value];
    const r = resById[resSel.value];
    addRecord(TBL.noteRes, {
      note: noteSel.value,
      note_title: String((n && n.title) || ''),
      resource: resSel.value,
      resource_title: String((r && r.title) || ''),
      created: nowIso()
    }).then(function () { paintAll(holder); }).catch(function (e) {
      try { alert(String((e && e.message) || e)); } catch (er) {}
    });
  } }));
  holder.appendChild(form);
}

function openLinksModal() {
  if (!ui) { return; }
  ui.openModal({
    title: 'Связи заметок и ресурсов',
    width: 800,
    content: function (body, close) {
      const holder = ui.h('div', { class: 'kai-link-block', style: { borderTop: '0', marginTop: '0', paddingTop: '0' } });
      body.appendChild(holder);
      const hint = ui.h('div', { class: 'kai-link-muted', text: 'Одна заметка — много ресурсов, один ресурс — много заметок.' });
      body.insertBefore(hint, holder);
      paintAll(holder);
    },
    buttons: [{ label: 'Закрыть', kind: 'ghost' }]
  });
}

function install() {
  if (!ui || typeof ui.openModal !== 'function') { return false; }
  if (ui.__kaiLinkedInstalled) { return true; }
  const orig = ui.openModal;
  ui.openModal = function (opts) {
    const o = opts || {};
    const inner = o.content;
    if (typeof inner === 'function') {
      o.content = function (body, close, api) {
        const ret = inner(body, close, api);
        try { decorate(body, o); } catch (e) {}
        return ret;
      };
    }
    return orig.call(ui, o);
  };
  ui.__kaiLinkedInstalled = true;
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
  chk('linked установлен', !!(ui && ui.__kaiLinkedInstalled));
  chk('ATTR_OPTIONS 7', ATTR_OPTIONS.length === 7, String(ATTR_OPTIONS.length));
  chk('detect по телу заметки', detect(fakeBody('Тело заметки'), { title: '' }) === 'note');
  chk('detect по заголовку заметки', detect(fakeBody(''), { title: 'Изменить заметку' }) === 'note');
  chk('detect по заголовку ресурса', detect(fakeBody(''), { title: 'Новый ресурс' }) === 'resource');
  chk('detect по заголовку темы', detect(fakeBody(''), { title: 'Новая тема' }) === 'topic');
  chk('detect чужого окна', detect(fakeBody('Что-то другое'), { title: 'Настройки' }) === '');
  chk('readField на пустом', readField(fakeBody(''), 'Заголовок') === '');
  const links = await recordsOf(TBL.noteRes);
  chk('связи читаются', Array.isArray(links), 'записей ' + links.length);
  const attrs = await recordsOf(TBL.topicAttrs);
  chk('атрибуты тем читаются', Array.isArray(attrs), 'записей ' + attrs.length);
  const notes = await recordsOf(TBL.notes);
  chk('заметки читаются', Array.isArray(notes), 'записей ' + notes.length);
  const resources = await recordsOf(TBL.resources);
  chk('ресурсы читаются', Array.isArray(resources), 'записей ' + resources.length);
  const topics = await recordsOf(TBL.topics);
  chk('темы читаются', Array.isArray(topics), 'записей ' + topics.length);
  chk('год по умолчанию', (await yearOf(TBL.noteRes)) > 0, String(await yearOf(TBL.noteRes)));
  chk('установщик функций', typeof install === 'function' && typeof openLinksModal === 'function');
  const text = checksToText(checks);
  showText('Kairos · связи · самопроверка', text);
  return checks;
}

async function init(plugin) {
  host = plugin || null;
  try { ui = plugin.pg.modules.get('ui'); } catch (e) { ui = null; }
  try { storage = plugin.pg.modules.get('storage'); } catch (e) { storage = null; }
  if (!ui || !storage) { return; }
  install();
  try {
    plugin.addCommand({
      id: 'kairos-linked-selftest',
      name: 'Kairos: самопроверка связей',
      callback: function () { runSelftest(); }
    });
  } catch (e) {}
  try {
    plugin.addCommand({
      id: 'kairos-linked-open',
      name: 'Kairos: связи заметок и ресурсов',
      callback: function () { openLinksModal(); }
    });
  } catch (e) {}
}

function dispose() {
  host = null;
}

module.exports = {
  init: init,
  dispose: dispose,
  runSelftest: runSelftest,
  openLinksModal: openLinksModal,
  recordsOf: recordsOf,
  setTopicAttr: setTopicAttr,
  detect: detect,
  MARK: MARK
};