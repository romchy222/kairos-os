'use strict';

/* Kairos OS · 0.12.5.3 · обзоры справочников и связей
   KAI-PATCH-1253O
   Читает данные, показывает их в карточках внизу разделов.
   Ничего в чужих модулях не переписывает. */

const KAI_MARK = 'KAI-PATCH-1253O';
const CANONICAL_YEAR = 2000;

const ATTRS = [
  ['', 'Без атрибута'],
  ['health', 'Здоровье'],
  ['intellect', 'Интеллект'],
  ['spirit', 'Духовность'],
  ['social', 'Социум'],
  ['career', 'Карьера'],
  ['finance', 'Финансы']
];

const TBL = {
  topics: 'knowledge.topics',
  topicAttrs: 'knowledge.topic_attrs',
  notes: 'knowledge.notes',
  noteRes: 'knowledge.note_resources',
  contacts: 'people.contacts',
  social: 'people.social',
  langs: 'dict.languages',
  langcodes: 'dict.langcodes',
  words: 'dict.words'
};

function attrLabel(code) {
  const c = String(code == null ? '' : code).trim().toLowerCase();
  for (let i = 0; i < ATTRS.length; i++) {
    if (ATTRS[i][0] === c) return ATTRS[i][1];
  }
  return 'Без атрибута';
}

function normAttr(code) {
  const c = String(code == null ? '' : code).trim().toLowerCase();
  for (let i = 0; i < ATTRS.length; i++) {
    if (ATTRS[i][0] === c) return c;
  }
  return '';
}

function normCode(s) {
  return String(s == null ? '' : s).trim().toLowerCase();
}

function fmtNum(n) {
  const v = Number(n);
  if (!isFinite(v)) return '0';
  const s = String(Math.round(v));
  let out = '';
  let cnt = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    out = s.charAt(i) + out;
    cnt++;
    if (cnt % 3 === 0 && i > 0) out = ' ' + out;
  }
  return out;
}

function snippet(text, max) {
  const s = String(text == null ? '' : text);
  const m = Number(max) || 0;
  if (m <= 0 || s.length <= m) return s;
  return s.slice(0, m) + String.fromCharCode(8230);
}

function textOf(row, key) {
  if (!row) return '';
  const v = row[key];
  return v == null ? '' : String(v);
}

function isArchived(row) {
  if (!row) return false;
  const v = row.archived;
  if (v === true) return true;
  const s = String(v == null ? '' : v).toLowerCase();
  return s === '1' || s === 'true' || s === 'yes';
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

function cmpVersion(a, b) {
  const pa = String(a == null ? '' : a).split('.');
  const pb = String(b == null ? '' : b).split('.');
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = parseInt(pa[i], 10) || 0;
    const y = parseInt(pb[i], 10) || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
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
    let line = head + String(c.name == null ? '' : c.name);
    const d = c.detail == null ? '' : String(c.detail);
    if (d) line = line + ' · ' + d;
    lines.push(line);
  }
  lines.unshift('Версия ' + String(version == null ? '' : version) + ' · Проверок: ' + list.length);
  lines.push('Итог: OK ' + ok + ' · FAIL ' + fail);
  return lines.join('\n');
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
    return String(txt == null ? '' : txt);
  } catch (e) {
    return '';
  }
}

function copyPlain(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = String(text == null ? '' : text);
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
  const body = String(text == null ? '' : text);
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

function makeBtn(ui, label, onClick) {
  let el = null;
  try {
    if (ui && typeof ui.button === 'function') el = ui.button(label, onClick);
  } catch (e) { el = null; }
  if (el && el.nodeType === 1) return el;
  const b = ui.h('button', { class: 'kai-btn', text: label });
  if (typeof onClick === 'function') {
    b.addEventListener('click', function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      onClick(ev);
    });
  }
  return b;
}

function showText(plugin, title, text) {
  const ui = plugin.pg.modules.get('ui');
  if (!ui || typeof ui.openModal !== 'function') {
    try { window.alert(String(text == null ? '' : text)); } catch (e) {}
    return;
  }
  const body0 = String(text == null ? '' : text);
  ui.openModal({
    title: String(title == null ? '' : title),
    width: 820,
    content: function (body, close) {
      const pre = ui.h('pre', { class: 'kai-report-pre', text: body0 });
      body.appendChild(pre);
      const row = ui.h('div', { class: 'kai-report-actions' });
      const b1 = ui.h('button', { class: 'kai-btn', text: 'Копировать' });
      b1.addEventListener('click', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        copyTextSafe(body0).then(function (done) {
          if (!done) copyPlain(body0);
        });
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

function installSelectWidener(plugin) {
  const ui = plugin.pg.modules.get('ui');
  if (!ui || typeof ui.openModal !== 'function') return false;
  if (ui.__kaiSelectWidener) return true;
  const prev = ui.openModal;
  ui.openModal = function (opts) {
    const res = prev.call(ui, opts);
    try {
      const apply = function () {
        const host = (res && (res.body || res.root)) ? (res.body || res.root) : null;
        if (!host || typeof host.querySelectorAll !== 'function') return;
        const list = host.querySelectorAll('select');
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          if (!s || !s.style) continue;
          if (s.style.minWidth) continue;
          s.style.minWidth = '220px';
          if (s.parentNode && s.parentNode.style) {
            s.parentNode.style.flexWrap = 'wrap';
            s.parentNode.style.alignItems = 'center';
          }
        }
      };
      setTimeout(apply, 60);
      setTimeout(apply, 220);
      setTimeout(apply, 620);
    } catch (e) {}
    return res;
  };
  ui.__kaiSelectWidener = true;
  return true;
}

function hookSection(plugin, id, tag, wrapper, tries) {
  const V = plugin.pg.modules.get('views');
  const n = tries == null ? 0 : Number(tries);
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

function makeCard(ui, title, sub, openFn) {
  const card = ui.h('div', { class: 'kai-ov-card' });
  const head = ui.h('div', { class: 'kai-ov-head' });
  const left = ui.h('div', { class: 'kai-ov-left' });
  left.appendChild(ui.h('div', { class: 'kai-ov-title', text: title }));
  if (sub) left.appendChild(ui.h('div', { class: 'kai-ov-sub', text: sub }));
  head.appendChild(left);
  head.appendChild(makeBtn(ui, 'Открыть', function () {
    if (typeof openFn === 'function') openFn();
  }));
  card.appendChild(head);
  return card;
}

function closeRow(ui, close) {
  const row = ui.h('div', { class: 'kai-report-actions' });
  const b = ui.h('button', { class: 'kai-btn', text: 'Закрыть' });
  b.addEventListener('click', function () {
    if (typeof close === 'function') close();
  });
  row.appendChild(b);
  return row;
}

function openTopicsModal(plugin) {
  const ui = plugin.pg.modules.get('ui');
  const S = plugin.pg.modules.get('storage');
  if (!ui || typeof ui.openModal !== 'function') return;
  ui.openModal({
    title: 'Темы и атрибуты',
    width: 780,
    content: function (body, close) {
      body.appendChild(ui.h('div', { class: 'kai-ov-sub', text: 'Одна тема — один атрибут. Атрибут меняется в форме темы в разделе «Знания».' }));
      const list = ui.h('div', { class: 'kai-ov-list' });
      list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Загрузка...' }));
      body.appendChild(list);
      body.appendChild(closeRow(ui, close));

      function fill(topics, attrs) {
        while (list.firstChild) list.removeChild(list.firstChild);
        if (!topics.length) {
          list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Тем пока нет.' }));
          return;
        }
        const map = {};
        for (let i = 0; i < attrs.length; i++) {
          const a = attrs[i];
          if (!a) continue;
          const id = textOf(a, 'topic');
          if (!id) continue;
          map[id] = textOf(a, 'attr');
        }
        for (let i = 0; i < topics.length; i++) {
          const t = topics[i];
          const name = textOf(t, 'name') || 'Без названия';
          const id = textOf(t, 'id');
          const row = ui.h('div', { class: 'kai-ov-row' });
          row.appendChild(ui.h('div', { class: 'kai-ov-name', text: name }));
          row.appendChild(ui.h('span', { class: 'kai-ov-tag', text: attrLabel(map[id]) }));
          list.appendChild(row);
        }
      }

      Promise.resolve().then(function () {
        return Promise.all([readRows(S, TBL.topics), readRows(S, TBL.topicAttrs)]);
      }).then(function (res) {
        fill(res[0] || [], res[1] || []);
      }).catch(function () {
        while (list.firstChild) list.removeChild(list.firstChild);
        list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Не удалось прочитать темы.' }));
      });
    }
  });
}

function openNotesModal(plugin) {
  const ui = plugin.pg.modules.get('ui');
  const S = plugin.pg.modules.get('storage');
  if (!ui || typeof ui.openModal !== 'function') return;
  ui.openModal({
    title: 'Заметки, теги и связи',
    width: 840,
    content: function (body, close) {
      body.appendChild(ui.h('div', { class: 'kai-ov-sub', text: 'Теги остались у старых заметок. Связи — сколько ресурсов привязано к заметке.' }));
      const list = ui.h('div', { class: 'kai-ov-list' });
      list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Загрузка...' }));
      body.appendChild(list);
      body.appendChild(closeRow(ui, close));

      function fill(notes, topics, links) {
        while (list.firstChild) list.removeChild(list.firstChild);
        if (!notes.length) {
          list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Заметок пока нет.' }));
          return;
        }
        const tmap = {};
        for (let i = 0; i < topics.length; i++) {
          const id = textOf(topics[i], 'id');
          if (id) tmap[id] = textOf(topics[i], 'name');
        }
        const cnt = {};
        for (let i = 0; i < links.length; i++) {
          const nid = textOf(links[i], 'note');
          if (!nid) continue;
          cnt[nid] = (cnt[nid] || 0) + 1;
        }
        for (let i = 0; i < notes.length; i++) {
          const n = notes[i];
          const title = textOf(n, 'title') || 'Без названия';
          const tid = textOf(n, 'topic');
          const tname = (tid && tmap[tid]) ? tmap[tid] : 'Без темы';
          const tags = textOf(n, 'tags');
          const nid = textOf(n, 'id');
          const row = ui.h('div', { class: 'kai-ov-row' });
          row.appendChild(ui.h('div', { class: 'kai-ov-name', text: title }));
          row.appendChild(ui.h('span', { class: 'kai-ov-tag', text: tname }));
          if (tags) row.appendChild(ui.h('span', { class: 'kai-ov-muted', text: tags }));
          row.appendChild(ui.h('span', { class: 'kai-ov-muted', text: 'связей ' + String(cnt[nid] || 0) }));
          list.appendChild(row);
        }
      }

      Promise.resolve().then(function () {
        return Promise.all([readRows(S, TBL.notes), readRows(S, TBL.topics), readRows(S, TBL.noteRes)]);
      }).then(function (res) {
        fill(res[0] || [], res[1] || [], res[2] || []);
      }).catch(function () {
        while (list.firstChild) list.removeChild(list.firstChild);
        list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Не удалось прочитать заметки.' }));
      });
    }
  });
}

function openSocialModal(plugin) {
  const ui = plugin.pg.modules.get('ui');
  const S = plugin.pg.modules.get('storage');
  if (!ui || typeof ui.openModal !== 'function') return;
  ui.openModal({
    title: 'Соцсети людей',
    width: 820,
    content: function (body, close) {
      body.appendChild(ui.h('div', { class: 'kai-ov-sub', text: 'Формат строк: метка: значение. Меняется в форме человека.' }));
      const list = ui.h('div', { class: 'kai-ov-list' });
      list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Загрузка...' }));
      body.appendChild(list);
      body.appendChild(closeRow(ui, close));

      function fill(contacts, social) {
        while (list.firstChild) list.removeChild(list.firstChild);
        const active = [];
        for (let i = 0; i < contacts.length; i++) {
          if (!isArchived(contacts[i])) active.push(contacts[i]);
        }
        if (!active.length) {
          list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Людей пока нет.' }));
          return;
        }
        const map = {};
        for (let i = 0; i < social.length; i++) {
          const cid = textOf(social[i], 'contact');
          if (!cid) continue;
          const t = textOf(social[i], 'text').replace(/\s+/g, ' ').trim();
          if (!t) continue;
          map[cid] = map[cid] ? (map[cid] + ' · ' + t) : t;
        }
        for (let i = 0; i < active.length; i++) {
          const c = active[i];
          const name = textOf(c, 'name') || 'Без имени';
          const id = textOf(c, 'id');
          const row = ui.h('div', { class: 'kai-ov-row' });
          row.appendChild(ui.h('div', { class: 'kai-ov-name', text: name }));
          const txt = map[id] ? snippet(map[id], 90) : 'соцсетей нет';
          row.appendChild(ui.h('span', { class: 'kai-ov-muted', text: txt }));
          list.appendChild(row);
        }
      }

      Promise.resolve().then(function () {
        return Promise.all([readRows(S, TBL.contacts), readRows(S, TBL.social)]);
      }).then(function (res) {
        fill(res[0] || [], res[1] || []);
      }).catch(function () {
        while (list.firstChild) list.removeChild(list.firstChild);
        list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Не удалось прочитать людей.' }));
      });
    }
  });
}

function openLangsModal(plugin) {
  const ui = plugin.pg.modules.get('ui');
  const S = plugin.pg.modules.get('storage');
  if (!ui || typeof ui.openModal !== 'function') return;
  ui.openModal({
    title: 'Коды языков',
    width: 780,
    content: function (body, close) {
      body.appendChild(ui.h('div', { class: 'kai-ov-sub', text: 'Код языка задаётся в форме языка. Русский код ru включает «Толкование» вместо «Перевода».' }));
      const list = ui.h('div', { class: 'kai-ov-list' });
      list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Загрузка...' }));
      body.appendChild(list);
      body.appendChild(closeRow(ui, close));

      function fill(langs, codes, words) {
        while (list.firstChild) list.removeChild(list.firstChild);
        const active = [];
        for (let i = 0; i < langs.length; i++) {
          if (!isArchived(langs[i])) active.push(langs[i]);
        }
        if (!active.length) {
          list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Языков пока нет.' }));
          return;
        }
        const cmap = {};
        for (let i = 0; i < codes.length; i++) {
          const lid = textOf(codes[i], 'lang');
          if (!lid) continue;
          cmap[lid] = normCode(textOf(codes[i], 'code'));
        }
        const wcnt = {};
        for (let i = 0; i < words.length; i++) {
          const lid = textOf(words[i], 'lang');
          if (!lid) continue;
          wcnt[lid] = (wcnt[lid] || 0) + 1;
        }
        for (let i = 0; i < active.length; i++) {
          const g = active[i];
          const name = textOf(g, 'name') || 'Без названия';
          const id = textOf(g, 'id');
          const code = cmap[id] || '';
          const row = ui.h('div', { class: 'kai-ov-row' });
          row.appendChild(ui.h('div', { class: 'kai-ov-name', text: name }));
          row.appendChild(ui.h('span', { class: 'kai-ov-tag', text: code ? code : 'код не задан' }));
          row.appendChild(ui.h('span', { class: 'kai-ov-muted', text: 'слов ' + String(wcnt[id] || 0) }));
          list.appendChild(row);
        }
      }

      Promise.resolve().then(function () {
        return Promise.all([
          readRows(S, TBL.langs),
          readRows(S, TBL.langcodes),
          readRows(S, TBL.words)
        ]);
      }).then(function (res) {
        fill(res[0] || [], res[1] || [], res[2] || []);
      }).catch(function () {
        while (list.firstChild) list.removeChild(list.firstChild);
        list.appendChild(ui.h('div', { class: 'kai-ov-empty', text: 'Не удалось прочитать языки.' }));
      });
    }
  });
}

function wrapKnowledge(plugin) {
  return hookSection(plugin, 'knowledge', 'ov-knowledge', function (p, el) {
    const ui = p.pg.modules.get('ui');
    if (!ui || !el) return;
    const box = ui.h('div', { class: 'kai-ov-block' });
    box.appendChild(makeCard(ui, 'Заметки, теги и связи', 'Все заметки с тегами и числом привязанных ресурсов.', function () {
      openNotesModal(p);
    }));
    box.appendChild(makeCard(ui, 'Темы и атрибуты', 'Одна тема — один атрибут.', function () {
      openTopicsModal(p);
    }));
    el.appendChild(box);
  });
}

function wrapPeople(plugin) {
  return hookSection(plugin, 'people', 'ov-people', function (p, el) {
    const ui = p.pg.modules.get('ui');
    if (!ui || !el) return;
    const box = ui.h('div', { class: 'kai-ov-block' });
    box.appendChild(makeCard(ui, 'Соцсети людей', 'Список людей и их соцсетей. Меняется в форме человека.', function () {
      openSocialModal(p);
    }));
    el.appendChild(box);
  });
}

function wrapDictionaries(plugin) {
  return hookSection(plugin, 'dictionaries', 'ov-dicts', function (p, el) {
    const ui = p.pg.modules.get('ui');
    if (!ui || !el) return;
    const box = ui.h('div', { class: 'kai-ov-block' });
    box.appendChild(makeCard(ui, 'Коды языков', 'Код у каждого языка и число слов.', function () {
      openLangsModal(p);
    }));
    el.appendChild(box);
  });
}

async function runSelftest(plugin) {
  const V = (plugin.pg && plugin.pg.version) ? String(plugin.pg.version) : '';
  const checks = [];
  function ok(name, detail) {
    checks.push({ ok: true, name: String(name), detail: detail == null ? '' : String(detail) });
  }
  function fail(name, detail) {
    checks.push({ ok: false, name: String(name), detail: detail == null ? '' : String(detail) });
  }
  function chk(cond, name, detail) {
    if (cond) ok(name, detail); else fail(name, detail);
  }

  chk(cmpVersion(V, '0.12.5.3') >= 0, 'версия не ниже 0.12.5.3', V);

  const ui = plugin.pg.modules.get('ui');
  const S = plugin.pg.modules.get('storage');
  chk(!!ui, 'ui доступен');
  chk(!!S, 'storage доступен');
  chk(KAI_MARK === 'KAI-PATCH-1253O', 'маркер', KAI_MARK);

  chk(attrLabel('health') === 'Здоровье', 'attrLabel здоровье', attrLabel('health'));
  chk(attrLabel('') === 'Без атрибута', 'attrLabel пусто', attrLabel(''));
  chk(attrLabel('zzz') === 'Без атрибута', 'attrLabel неизвестное', attrLabel('zzz'));
  chk(normAttr(' SOCIAL ') === 'social', 'normAttr', normAttr(' SOCIAL '));
  chk(normCode(' RU ') === 'ru', 'normCode', normCode(' RU '));
  chk(fmtNum(52100) === '52 100', 'fmtNum', fmtNum(52100));

  const ys = yearList([2026]);
  chk(ys.length >= 2, 'yearList добирает годы', 'лет ' + String(ys.length));

  const sample = checksToText([{ ok: true, name: 'x', detail: '' }], '1.0');
  chk(sample.indexOf('Версия 1.0') === 0, 'checksToText шапка', snippet(sample, 24));

  const topics = await readRows(S, TBL.topics);
  ok('knowledge.topics читается', 'тем ' + String(topics.length));
  const tattrs = await readRows(S, TBL.topicAttrs);
  ok('knowledge.topic_attrs читается', 'атрибутов ' + String(tattrs.length));
  const notes = await readRows(S, TBL.notes);
  ok('knowledge.notes читается', 'заметок ' + String(notes.length));
  const nres = await readRows(S, TBL.noteRes);
  ok('knowledge.note_resources читается', 'связей ' + String(nres.length));
  const contacts = await readRows(S, TBL.contacts);
  ok('people.contacts читается', 'людей ' + String(contacts.length));
  const soc = await readRows(S, TBL.social);
  ok('people.social читается', 'записей ' + String(soc.length));
  const langs = await readRows(S, TBL.langs);
  ok('dict.languages читается', 'языков ' + String(langs.length));
  const lc = await readRows(S, TBL.langcodes);
  ok('dict.langcodes читается', 'кодов ' + String(lc.length));

  const fin = await readModuleText(plugin, 'finance');
  chk(fin.length > 45000, 'finance.js размер', fmtNum(fin.length));
  chk(fin.indexOf('lineSvg') >= 0, 'finance.js lineSvg', fin.length ? 'найден' : 'файл не прочитан');
  chk(fin.indexOf('donutSvg') >= 0, 'finance.js donutSvg', fin.length ? 'найден' : 'файл не прочитан');
  chk(fin.indexOf('capitalSeries') >= 0, 'finance.js capitalSeries', fin.length ? 'найден' : 'файл не прочитан');

  const tr = await readModuleText(plugin, 'training');
  chk(tr.length > 40000, 'training.js размер', fmtNum(tr.length));
  chk(tr.indexOf('BASE_EXERCISES') >= 0, 'training.js BASE_EXERCISES', tr.length ? 'найден' : 'файл не прочитан');
  chk(tr.indexOf('oneRepMax') >= 0, 'training.js oneRepMax', tr.length ? 'найден' : 'файл не прочитан');

  chk(!!ui && !!ui.__kaiSelectWidener, 'расширитель списков установлен');
  chk(typeof openTopicsModal === 'function', 'функция «Темы и атрибуты»');
  chk(typeof openNotesModal === 'function', 'функция «Заметки и теги»');
  chk(typeof openSocialModal === 'function', 'функция «Соцсети»');
  chk(typeof openLangsModal === 'function', 'функция «Коды языков»');

  const VV = plugin.pg.modules.get('views');
  let hasK = false;
  let hasP = false;
  let hasD = false;
  try {
    const dk = (VV && typeof VV.getSection === 'function') ? VV.getSection('knowledge') : null;
    hasK = !!(dk && dk['__kai_hook_ov-knowledge']);
    const dp = (VV && typeof VV.getSection === 'function') ? VV.getSection('people') : null;
    hasP = !!(dp && dp['__kai_hook_ov-people']);
    const dd = (VV && typeof VV.getSection === 'function') ? VV.getSection('dictionaries') : null;
    hasD = !!(dd && dd['__kai_hook_ov-dicts']);
  } catch (e) {}
  chk(hasK, 'карточки в Знаниях');
  chk(hasP, 'карточка в Людях');
  chk(hasD, 'карточка в Словарях');

  showText(plugin, 'Kairos: самопроверка обзоров', checksToText(checks, V));
}

function init(plugin) {
  if (!plugin || !plugin.pg) return;

  try {
    plugin.addCommand({
      id: 'kairos-overview-selftest',
      name: 'Kairos: самопроверка обзоров',
      callback: function () { runSelftest(plugin); }
    });
    plugin.addCommand({
      id: 'kairos-overview-topics',
      name: 'Kairos: темы и атрибуты',
      callback: function () { openTopicsModal(plugin); }
    });
    plugin.addCommand({
      id: 'kairos-overview-notes',
      name: 'Kairos: заметки, теги и связи',
      callback: function () { openNotesModal(plugin); }
    });
    plugin.addCommand({
      id: 'kairos-overview-social',
      name: 'Kairos: соцсети людей',
      callback: function () { openSocialModal(plugin); }
    });
    plugin.addCommand({
      id: 'kairos-overview-langs',
      name: 'Kairos: коды языков',
      callback: function () { openLangsModal(plugin); }
    });
  } catch (e) {}

  try { installSelectWidener(plugin); } catch (e) {}
  try { wrapKnowledge(plugin); } catch (e) {}
  try { wrapPeople(plugin); } catch (e) {}
  try { wrapDictionaries(plugin); } catch (e) {}
}

function dispose() {
}

module.exports = {
  init: init,
  dispose: dispose,
  runSelftest: runSelftest,
  openTopicsModal: openTopicsModal,
  openNotesModal: openNotesModal,
  openSocialModal: openSocialModal,
  openLangsModal: openLangsModal,
  attrLabel: attrLabel,
  normAttr: normAttr,
  normCode: normCode,
  yearList: yearList,
  snippet: snippet,
  fmtNum: fmtNum,
  checksToText: checksToText,
  cmpVersion: cmpVersion,
  readRows: readRows,
  MARK: KAI_MARK
};