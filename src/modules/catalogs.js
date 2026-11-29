'use strict';

/* Kairos OS · модуль catalogs · KAI-PATCH-1252C
   Управление типами связей и кодами языков, просмотровые карточки заметки и ресурса. */

const MARK = 'KAI-PATCH-1252C';

const TBL = {
  kinds: 'people.kinds',
  contacts: 'people.contacts',
  kindlinks: 'people.kindlinks',
  codes: 'dict.codes',
  langcodes: 'dict.langcodes',
  langs: 'dict.languages',
  notes: 'knowledge.notes',
  resources: 'knowledge.resources',
  topics: 'knowledge.topics',
  noteRes: 'knowledge.note_resources'
};

const RESOURCE_TYPE_LABEL = { book: 'Книга', video: 'Видео', cinema: 'Кино', article: 'Статья' };
const RESOURCE_STATUS_LABEL = { want: 'Хочу', progress: 'В процессе', done: 'Готово' };

let host = null;
let ui = null;
let storage = null;
let viewsMod = null;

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
      const hit = t.all().some(function (r) { return String(r.id) === String(id); });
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
      const hit = t.all().some(function (r) { return String(r.id) === String(id); });
      if (hit) {
        const r = t.remove(id);
        if (r && typeof r.then === 'function') { return await r; }
        return r;
      }
    }
  } catch (e) {}
  return null;
}

function kindUsageOf(contacts, links, code) {
  const c = norm(code);
  if (!c) { return 0; }
  let n = 0;
  (contacts || []).forEach(function (x) { if (norm(x.kind) === c) { n++; } });
  (links || []).forEach(function (x) { if (norm(x.kind) === c) { n++; } });
  return n;
}

function nextCustomKindCode(list) {
  const used = {};
  (list || []).forEach(function (r) { used[norm(r.code)] = true; });
  for (let i = 1; i < 1000; i++) {
    const c = 'u' + i;
    if (!used[c]) { return c; }
  }
  return 'u999';
}

function canDeleteKind(usage) { return Number(usage) === 0; }

function activeKinds(list) {
  return (list || []).filter(function (r) { return Number(r.archived) !== 1; });
}

function normalizeCode(s) {
  return String(s == null ? '' : s).trim().toLowerCase();
}

function canDeleteCode(langsCount) { return Number(langsCount) === 0; }

function codeUsageOf(langcodes, code) {
  const c = normalizeCode(code);
  if (!c) { return 0; }
  let n = 0;
  (langcodes || []).forEach(function (x) { if (normalizeCode(x.code) === c) { n++; } });
  return n;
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

/* ---------- модалка «Типы связей» ---------- */

async function openKindsModal() {
  const kinds = await recordsOf(TBL.kinds);
  const contacts = await recordsOf(TBL.contacts);
  const links = await recordsOf(TBL.kindlinks);
  ui.openModal({
    title: 'Типы связей',
    width: 780,
    content: function (body) {
      const list = ui.h('div', { class: 'kai-ref-list' });
      body.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Свои типы, архив, удаление. Нельзя удалить тип, который используется.' }));
      body.appendChild(list);
      function render() {
        clearNode(list);
        kinds.forEach(function (k) {
          const code = String(k.code || '');
          if (!code) { return; }
          const used = kindUsageOf(contacts, links, code);
          const archived = Number(k.archived) === 1;
          const row = ui.h('div', { class: 'kai-ref-rowline' });
          const left = ui.h('div', { class: 'kai-ref-name' });
          left.appendChild(ui.h('div', { text: String(k.label || code) }));
          left.appendChild(ui.h('div', { class: 'kai-ref-muted', text: code + (archived ? ' · в архиве' : '') + ' · используется: ' + used }));
          row.appendChild(left);
          const box = ui.h('div', { class: 'kai-ref-chips' });
          box.appendChild(ui.button('Переименовать', { kind: 'ghost', small: true, onClick: function () {
            openEditKindModal(k, function () { refreshAll(); });
          } }));
          box.appendChild(ui.button(archived ? 'Вернуть' : 'В архив', { kind: 'ghost', small: true, onClick: function () {
            updateRecord(TBL.kinds, k.id, { archived: archived ? 0 : 1, updated: nowIso() }).then(function () {
              k.archived = archived ? 0 : 1;
              render();
            }).catch(function () {});
          } }));
          box.appendChild(ui.button('Удалить', { kind: 'ghost', small: true, onClick: function () {
            if (!canDeleteKind(used)) { alert('Тип используется: удалить нельзя. Сначала переведите контакты на другой тип.'); return; }
            if (!confirm('Удалить тип связи «' + String(k.label || code) + '»?')) { return; }
            removeRecord(TBL.kinds, k.id).then(function () {
              const i = kinds.indexOf(k);
              if (i >= 0) { kinds.splice(i, 1); }
              render();
            }).catch(function (e) { try { alert(String((e && e.message) || e)); } catch (er) {} });
          } }));
          row.appendChild(box);
          list.appendChild(row);
        });
        if (!kinds.length) { list.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Типов пока нет.' })); }
      }
      function refreshAll() {
        recordsOf(TBL.kinds).then(function (rows) {
          kinds.length = 0;
          rows.forEach(function (r) { kinds.push(r); });
          render();
        });
      }
      render();
    },
    buttons: [
      { label: '+ Добавить тип', kind: 'primary', onClick: function () {
        openEditKindModal(null, function () {});
      } },
      { label: 'Закрыть', kind: 'ghost' }
    ]
  });
}

function openEditKindModal(rec, onDone) {
  const isEdit = !!(rec && rec.id);
  let saveFn = null;
  ui.openModal({
    title: isEdit ? 'Изменить тип связи' : 'Новый тип связи',
    width: 520,
    content: function (body, close) {
      const nameIn = ui.h('input', { class: 'kai-input', type: 'text' });
      nameIn.setAttribute('maxlength', '80');
      if (isEdit) { nameIn.value = String(rec.label || ''); }
      body.appendChild(ui.h('div', { class: 'kai-field' },
        ui.h('label', { class: 'kai-field-label', text: 'Название' }),
        nameIn
      ));
      saveFn = async function () {
        const nm = String(nameIn.value || '').trim();
        if (!nm) { try { alert('Введите название'); } catch (e) {} return; }
        try {
          if (isEdit) {
            await updateRecord(TBL.kinds, rec.id, { label: nm, updated: nowIso() });
          } else {
            const all = await recordsOf(TBL.kinds);
            const code = nextCustomKindCode(all);
            await addRecord(TBL.kinds, { code: code, label: nm, archived: 0, created: nowIso(), updated: nowIso() });
          }
          if (typeof onDone === 'function') { onDone(); }
          close();
        } catch (e) {
          try { alert(String((e && e.message) || e)); } catch (er) {}
        }
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) { saveFn(); } } }
    ]
  });
}

/* ---------- модалка «Коды языков» ---------- */

async function openCodesModal() {
  const codes = await recordsOf(TBL.codes);
  const langcodes = await recordsOf(TBL.langcodes);
  ui.openModal({
    title: 'Коды языков',
    width: 780,
    content: function (body) {
      body.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Коды определяют поля слова. ru — русский: «Толкование» и часть речи без транскрипции. Остальные — «Перевод», транскрипция и часть речи.' }));
      const list = ui.h('div', { class: 'kai-ref-list' });
      body.appendChild(list);
      function render() {
        clearNode(list);
        codes.forEach(function (c) {
          const code = normalizeCode(c.code);
          if (!code) { return; }
          const used = codeUsageOf(langcodes, code);
          const archived = Number(c.archived) === 1;
          const row = ui.h('div', { class: 'kai-ref-rowline' });
          const left = ui.h('div', { class: 'kai-ref-name' });
          left.appendChild(ui.h('div', { text: String(c.label || code) }));
          left.appendChild(ui.h('div', { class: 'kai-ref-muted', text: code + (archived ? ' · в архиве' : '') + ' · языков: ' + used }));
          row.appendChild(left);
          const box = ui.h('div', { class: 'kai-ref-chips' });
          box.appendChild(ui.button('Переименовать', { kind: 'ghost', small: true, onClick: function () {
            openEditCodeModal(c, function () {
              recordsOf(TBL.codes).then(function (rows) {
                codes.length = 0;
                rows.forEach(function (r) { codes.push(r); });
                render();
              });
            });
          } }));
          box.appendChild(ui.button(archived ? 'Вернуть' : 'В архив', { kind: 'ghost', small: true, onClick: function () {
            updateRecord(TBL.codes, c.id, { archived: archived ? 0 : 1, updated: nowIso() }).then(function () {
              c.archived = archived ? 0 : 1;
              render();
            }).catch(function () {});
          } }));
          box.appendChild(ui.button('Удалить', { kind: 'ghost', small: true, onClick: function () {
            if (!canDeleteCode(used)) { alert('Код используется у ' + used + ' языка(ов). Удалить нельзя — сначала смените код у этих языков.'); return; }
            if (!confirm('Удалить код «' + code + '»?')) { return; }
            removeRecord(TBL.codes, c.id).then(function () {
              const i = codes.indexOf(c);
              if (i >= 0) { codes.splice(i, 1); }
              render();
            }).catch(function (e) { try { alert(String((e && e.message) || e)); } catch (er) {} });
          } }));
          row.appendChild(box);
          list.appendChild(row);
        });
        if (!codes.length) { list.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Кодов пока нет.' })); }
      }
      render();
    },
    buttons: [
      { label: '+ Добавить код', kind: 'primary', onClick: function () { openEditCodeModal(null, function () {}); } },
      { label: 'Закрыть', kind: 'ghost' }
    ]
  });
}

function openEditCodeModal(rec, onDone) {
  const isEdit = !!(rec && rec.id);
  let saveFn = null;
  ui.openModal({
    title: isEdit ? 'Изменить код языка' : 'Новый код языка',
    width: 520,
    content: function (body, close) {
      const codeIn = ui.h('input', { class: 'kai-input', type: 'text' });
      codeIn.setAttribute('maxlength', '6');
      if (isEdit) { codeIn.value = normalizeCode(rec.code); }
      const labelIn = ui.h('input', { class: 'kai-input', type: 'text' });
      labelIn.setAttribute('maxlength', '80');
      if (isEdit) { labelIn.value = String(rec.label || ''); }
      body.appendChild(ui.h('div', { class: 'kai-form-grid' },
        ui.h('div', { class: 'kai-field' },
          ui.h('label', { class: 'kai-field-label', text: 'Код (2–6 латинских букв)' }),
          codeIn
        ),
        ui.h('div', { class: 'kai-field' },
          ui.h('label', { class: 'kai-field-label', text: 'Название' }),
          labelIn
        )
      ));
      saveFn = async function () {
        const code = normalizeCode(codeIn.value);
        const label = String(labelIn.value || '').trim();
        if (!code || !label) { try { alert('Заполните код и название'); } catch (e) {} return; }
        try {
          if (isEdit) {
            await updateRecord(TBL.codes, rec.id, { code: code, label: label, updated: nowIso() });
          } else {
            const all = await recordsOf(TBL.codes);
            for (let i = 0; i < all.length; i++) {
              if (normalizeCode(all[i].code) === code) { try { alert('Код уже существует'); } catch (e) {} return; }
            }
            await addRecord(TBL.codes, { code: code, label: label, archived: 0, created: nowIso(), updated: nowIso() });
          }
          if (typeof onDone === 'function') { onDone(); }
          close();
        } catch (e) {
          try { alert(String((e && e.message) || e)); } catch (er) {}
        }
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) { saveFn(); } } }
    ]
  });
}

/* ---------- просмотр заметки и ресурса ---------- */

async function readNoteBodySafe(id) {
  try {
    const mod = host.pg.modules.get('knowledge');
    if (mod && typeof mod.readNoteBody === 'function') {
      const t = await mod.readNoteBody(id);
      return String(t || '');
    }
  } catch (e) {}
  return '';
}

async function paintNoteLinks(block, note) {
  clearNode(block);
  block.appendChild(ui.h('div', { class: 'kai-link-head', text: 'Ресурсы по заметке' }));
  const links = (await recordsOf(TBL.noteRes)).filter(function (l) { return String(l.note) === String(note.id); });
  if (links.length) {
    const list = ui.h('div', { class: 'kai-link-list' });
    links.forEach(function (l) {
      const row = ui.h('div', { class: 'kai-link-row' });
      row.appendChild(ui.h('div', { class: 'kai-link-name', text: String(l.resource_title || l.resource || 'Без названия') }));
      row.appendChild(ui.button('Отвязать', { kind: 'ghost', small: true, onClick: function () {
        removeRecord(TBL.noteRes, l.id).then(function () { paintNoteLinks(block, note); }).catch(function () {});
      } }));
      list.appendChild(row);
    });
    block.appendChild(list);
  } else {
    block.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Связей пока нет.' }));
  }
  const resources = await recordsOf(TBL.resources);
  const form = ui.h('div', { class: 'kai-link-form' });
  const sel = ui.h('select', { class: 'kai-input' });
  sel.appendChild(ui.h('option', { value: '', text: '— выберите ресурс —' }));
  resources.forEach(function (r) { sel.appendChild(ui.h('option', { value: r.id, text: String(r.title || r.id) })); });
  form.appendChild(sel);
  form.appendChild(ui.button('+ Привязать', { kind: 'primary', small: true, onClick: function () {
    if (!sel.value) { return; }
    const rec = resources.filter(function (r) { return String(r.id) === String(sel.value); })[0];
    addRecord(TBL.noteRes, {
      note: String(note.id),
      note_title: String(note.title || ''),
      resource: String(sel.value),
      resource_title: String((rec && rec.title) || ''),
      created: nowIso()
    }).then(function () { paintNoteLinks(block, note); }).catch(function () {});
  } }));
  block.appendChild(form);
}

async function showNoteView(note, onEdit) {
  const text = await readNoteBodySafe(note.id);
  const topics = await recordsOf(TBL.topics);
  let topicName = 'Без темы';
  if (note.topic) {
    for (let i = 0; i < topics.length; i++) {
      if (String(topics[i].id) === String(note.topic)) { topicName = String(topics[i].name || topicName); break; }
    }
  }
  const tags = String(note.tags || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  ui.openModal({
    title: 'Заметка',
    width: 820,
    content: function (body) {
      body.appendChild(ui.h('div', { class: 'kai-note-title', text: String(note.title || '') }));
      body.appendChild(ui.h('div', { class: 'kai-note-sub', text: 'Тема: ' + topicName }));
      if (tags.length) {
        body.appendChild(ui.h('div', { class: 'kai-note-sub', text: 'Старые теги' }));
        const tg = ui.h('div', { class: 'kai-link-tags' });
        tags.forEach(function (t) { tg.appendChild(ui.h('span', { class: 'kai-link-tag', text: t })); });
        body.appendChild(tg);
      }
      const pre = ui.h('pre', { class: 'kai-report-pre' });
      pre.textContent = text || '(тело заметки пусто)';
      body.appendChild(pre);
      const block = ui.h('div', { class: 'kai-link-block' });
      body.appendChild(block);
      paintNoteLinks(block, note);
    },
    buttons: [
      { label: 'Редактировать', kind: 'primary', onClick: function () { if (typeof onEdit === 'function') { onEdit(); } } },
      { label: 'Закрыть', kind: 'ghost' }
    ]
  });
}

async function paintResourceNotes(block, res) {
  clearNode(block);
  block.appendChild(ui.h('div', { class: 'kai-link-head', text: 'Заметки по ресурсу' }));
  const links = (await recordsOf(TBL.noteRes)).filter(function (l) { return String(l.resource) === String(res.id); });
  if (links.length) {
    const list = ui.h('div', { class: 'kai-link-list' });
    links.forEach(function (l) {
      const row = ui.h('div', { class: 'kai-link-row' });
      row.appendChild(ui.h('div', { class: 'kai-link-name', text: String(l.note_title || l.note || 'Без названия') }));
      row.appendChild(ui.button('Отвязать', { kind: 'ghost', small: true, onClick: function () {
        removeRecord(TBL.noteRes, l.id).then(function () { paintResourceNotes(block, res); }).catch(function () {});
      } }));
      list.appendChild(row);
    });
    block.appendChild(list);
  } else {
    block.appendChild(ui.h('div', { class: 'kai-link-muted', text: 'Связей пока нет.' }));
  }
  const notes = await recordsOf(TBL.notes);
  const form = ui.h('div', { class: 'kai-link-form' });
  const sel = ui.h('select', { class: 'kai-input' });
  sel.appendChild(ui.h('option', { value: '', text: '— выберите заметку —' }));
  notes.forEach(function (n) { sel.appendChild(ui.h('option', { value: n.id, text: String(n.title || n.id) })); });
  form.appendChild(sel);
  form.appendChild(ui.button('+ Привязать', { kind: 'primary', small: true, onClick: function () {
    if (!sel.value) { return; }
    const rec = notes.filter(function (n) { return String(n.id) === String(sel.value); })[0];
    addRecord(TBL.noteRes, {
      note: String(sel.value),
      note_title: String((rec && rec.title) || ''),
      resource: String(res.id),
      resource_title: String(res.title || ''),
      created: nowIso()
    }).then(function () { paintResourceNotes(block, res); }).catch(function () {});
  } }));
  block.appendChild(form);
}

async function showResourceView(res, onEdit) {
  const typeLabel = RESOURCE_TYPE_LABEL[String(res.type || '')] || String(res.type || '—');
  const statusLabel = RESOURCE_STATUS_LABEL[String(res.status || '')] || String(res.status || '—');
  const score = Number(res.score) > 0 ? String(Math.round(Number(res.score) / 40 * 10) / 10 + ' из 10') : '—';
  ui.openModal({
    title: 'Ресурс',
    width: 820,
    content: function (body) {
      body.appendChild(ui.h('div', { class: 'kai-note-title', text: String(res.title || '') }));
      body.appendChild(ui.h('div', { class: 'kai-note-sub', text: typeLabel + ' · ' + statusLabel + ' · оценка: ' + score }));
      if (res.author) { body.appendChild(ui.h('div', { class: 'kai-note-sub', text: 'Автор: ' + String(res.author) })); }
      if (res.url) {
        const link = ui.h('div', { class: 'kai-note-sub' });
        const a = document.createElement('a');
        a.href = String(res.url);
        a.textContent = String(res.url);
        a.target = '_blank';
        a.rel = 'noopener';
        link.appendChild(a);
        body.appendChild(link);
      }
      if (res.note) {
        body.appendChild(ui.h('div', { class: 'kai-note-sub', text: String(res.note) }));
      }
      const block = ui.h('div', { class: 'kai-link-block' });
      body.appendChild(block);
      paintResourceNotes(block, res);
    },
    buttons: [
      { label: 'Редактировать', kind: 'primary', onClick: function () { if (typeof onEdit === 'function') { onEdit(); } } },
      { label: 'Закрыть', kind: 'ghost' }
    ]
  });
}

function hookKnowledge() {
  let mod = null;
  try { mod = host.pg.modules.get('knowledge'); } catch (e) { mod = null; }
  if (!mod || mod.__kaiCardViewsHooked) { return false; }
  let any = false;
  if (typeof mod.openNoteModal === 'function') {
    const orig = mod.openNoteModal;
    mod.openNoteModal = function (existing) {
      if (!existing || !existing.id) { return orig.call(mod, existing); }
      showNoteView(existing, function () { return orig.call(mod, existing); }).catch(function () {});
      return undefined;
    };
    any = true;
  }
  if (typeof mod.openResourceModal === 'function') {
    const orig2 = mod.openResourceModal;
    mod.openResourceModal = function (existing) {
      if (!existing || !existing.id) { return orig2.call(mod, existing); }
      showResourceView(existing, function () { return orig2.call(mod, existing); }).catch(function () {});
      return undefined;
    };
    any = true;
  }
  if (any) { mod.__kaiCardViewsHooked = true; }
  return any;
}

/* ---------- карточки в разделах ---------- */

function hookSection(plugin, id, tag, wrapper) {
  if (!viewsMod || typeof viewsMod.getSection !== 'function') { return false; }
  const def = viewsMod.getSection(id);
  if (!def || typeof def.render !== 'function') { return false; }
  const key = '__kai_hook_' + tag;
  if (def[key]) { return true; }
  const prev = def.render;
  def.render = function (body, ctx) {
    const r = prev.call(this, body, ctx);
    try { wrapper(body, ctx, plugin); } catch (e) {}
    return r;
  };
  def[key] = true;
  return true;
}

function makeCard(title, sub, openFn) {
  const card = ui.h('div', { class: 'kai-ref-card' });
  card.appendChild(ui.h('div', { class: 'kai-ref-head' },
    ui.h('div', { class: 'kai-ref-title', text: title }),
    ui.h('div', { class: 'kai-ref-sub', text: sub })
  ));
  const foot = ui.h('div', { class: 'kai-ref-foot' });
  foot.appendChild(ui.button('Открыть', { kind: 'primary', small: true, onClick: function () { openFn(); } }));
  card.appendChild(foot);
  return card;
}

function wrapPeople(plugin) {
  hookSection(plugin, 'people', 'catalogs', function (body) {
    body.appendChild(makeCard('Типы связей', 'Свои типы, архив, удаление неиспользуемых', openKindsModal));
  });
}

function wrapDictionaries(plugin) {
  hookSection(plugin, 'dictionaries', 'codes', function (body) {
    body.appendChild(makeCard('Коды языков', 'Код определяет поля слова: ru — «Толкование», остальные — «Перевод» и транскрипция', openCodesModal));
  });
}

/* ---------- самопроверка ---------- */

function checksToText(checks) {
  const lines = [];
  let ok = 0;
  let fail = 0;
  checks.forEach(function (c) { if (c.ok) { ok++; } else { fail++; } });
  lines.push('Версия ' + String(host.manifest.version || '') + ' · Проверок: ' + checks.length);
  checks.forEach(function (c) {
    lines.push((c.ok ? 'OK   ' : 'FAIL ') + c.name + (c.detail ? ' · ' + c.detail : ''));
  });
  lines.push('Итог: OK ' + ok + ' · FAIL ' + fail);
  return lines.join('\n');
}

async function runSelftest() {
  const checks = [];
  function chk(name, ok, detail) {
    checks.push({ ok: !!ok, name: name, detail: detail == null ? '' : String(detail) });
  }
  const ver = String(host.manifest.version || '');
  chk('версия задана', /^\d+\.\d+/.test(ver), ver);
  chk('ui доступен', !!ui);
  chk('storage доступен', !!storage);
  chk('маркер', MARK === 'KAI-PATCH-1252C', MARK);

  chk('kindUsageOf пусто', kindUsageOf([], [], '') === 0);
  chk('kindUsageOf контакт', kindUsageOf([{ kind: 'friend' }], [], 'friend') === 1);
  chk('nextCustomKindCode пустой', nextCustomKindCode([]) === 'u1');
  chk('nextCustomKindCode занят', nextCustomKindCode([{ code: 'u1' }, { code: 'u2' }]) === 'u3');
  chk('canDeleteKind запрет', canDeleteKind(2) === false);
  chk('canDeleteKind разрешение', canDeleteKind(0) === true);
  chk('activeKinds фильтр', activeKinds([{ archived: 0 }, { archived: 1 }]).length === 1);

  chk('normalizeCode RU', normalizeCode(' RU ') === 'ru');
  chk('canDeleteCode запрет', canDeleteCode(3) === false);
  chk('canDeleteCode разрешение', canDeleteCode(0) === true);
  chk('codeUsageOf', codeUsageOf([{ code: 'ru' }, { code: 'en' }], 'RU') === 1);

  const kinds = await recordsOf(TBL.kinds);
  chk('people.kinds читается', Array.isArray(kinds), 'типов ' + kinds.length);
  const codes = await recordsOf(TBL.codes);
  chk('dict.codes читается', Array.isArray(codes), 'кодов ' + codes.length);
  const notes = await recordsOf(TBL.notes);
  chk('knowledge.notes читается', Array.isArray(notes), 'заметок ' + notes.length);
  const resources = await recordsOf(TBL.resources);
  chk('knowledge.resources читается', Array.isArray(resources), 'ресурсов ' + resources.length);
  const links = await recordsOf(TBL.noteRes);
  chk('knowledge.note_resources читается', Array.isArray(links), 'связей ' + links.length);

  let knowledgeHooked = false;
  try {
    const mod = host.pg.modules.get('knowledge');
    knowledgeHooked = !!(mod && mod.__kaiCardViewsHooked);
  } catch (e) {}
  chk('просмотр карточек установлен', knowledgeHooked);

  let peopleCard = false;
  let dictCard = false;
  try {
    if (viewsMod && typeof viewsMod.getSection === 'function') {
      const pd = viewsMod.getSection('people');
      const dd = viewsMod.getSection('dictionaries');
      peopleCard = !!(pd && pd['__kai_hook_catalogs']);
      dictCard = !!(dd && dd['__kai_hook_codes']);
    }
  } catch (e) {}
  chk('карточка «Типы связей» в Людях', peopleCard);
  chk('карточка «Коды языков» в Словарях', dictCard);

  chk('функции управления', typeof openKindsModal === 'function' && typeof openCodesModal === 'function');
  chk('функции просмотра', typeof showNoteView === 'function' && typeof showResourceView === 'function');

  const text = checksToText(checks);
  showText('Kairos · справочники · самопроверка', text);
  return checks;
}

async function init(plugin) {
  host = plugin || null;

  try {
    plugin.addCommand({
      id: 'kairos-catalogs-selftest',
      name: 'Kairos: самопроверка справочников',
      callback: function () { runSelftest(); }
    });
  } catch (e) {}

  try {
    plugin.addCommand({
      id: 'kairos-kinds',
      name: 'Kairos: типы связей',
      callback: function () { openKindsModal(); }
    });
  } catch (e) {}

  try {
    plugin.addCommand({
      id: 'kairos-langcodes',
      name: 'Kairos: коды языков',
      callback: function () { openCodesModal(); }
    });
  } catch (e) {}

  try { ui = plugin.pg.modules.get('ui'); } catch (e) { ui = null; }
  try { storage = plugin.pg.modules.get('storage'); } catch (e) { storage = null; }
  try { viewsMod = plugin.pg.modules.get('views'); } catch (e) { viewsMod = null; }

  try { hookKnowledge(); } catch (e) {}
  try { wrapPeople(plugin); } catch (e) {}
  try { wrapDictionaries(plugin); } catch (e) {}
}

function dispose() {
  host = null;
}

module.exports = {
  init: init,
  dispose: dispose,
  runSelftest: runSelftest,
  openKindsModal: openKindsModal,
  openCodesModal: openCodesModal,
  kindUsageOf: kindUsageOf,
  nextCustomKindCode: nextCustomKindCode,
  canDeleteKind: canDeleteKind,
  activeKinds: activeKinds,
  normalizeCode: normalizeCode,
  canDeleteCode: canDeleteCode,
  codeUsageOf: codeUsageOf,
  MARK: MARK
};