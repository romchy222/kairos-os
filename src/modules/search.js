/* Kairos OS · поиск по системе
   KAI-PATCH-1110S
*/

'use strict';

const PATCH_LABEL = 'KAI-PATCH-1110S';
const MIN_QUERY = 2;
const CACHE_TTL_MS = 10000;
const PER_SOURCE_LIMIT = 8;
const TOTAL_LIMIT = 60;
const DEBOUNCE_MS = 250;
const CANONICAL_YEAR = 2000;
const YEAR_LIMIT = 5;
const SNIPPET_PAD = 34;
const SECTION_HITS_LIMIT = 3;
const SEPARATORS = ' \t.,;:!?()[]{}«»—-/|';

let plugin = null;
let cache = null;
let commandsRegistered = false;

const SECTIONS = [
  { id: 'hq', title: 'Штаб', icon: 'home' },
  { id: 'map', title: 'Карта пути', icon: 'map' },
  { id: 'lab', title: 'Лаборатория', icon: 'flask' },
  { id: 'goals', title: 'Цели', icon: 'target' },
  { id: 'habits', title: 'Привычки', icon: 'check' },
  { id: 'journals', title: 'Журналы', icon: 'book' },
  { id: 'body', title: 'Тело', icon: 'body' },
  { id: 'training', title: 'Тренировки', icon: 'dumbbell' },
  { id: 'finance', title: 'Финансы', icon: 'wallet' },
  { id: 'nutrition', title: 'Питание', icon: 'sparkle' },
  { id: 'health', title: 'Здоровье', icon: 'pill' },
  { id: 'people', title: 'Люди', icon: 'users' },
  { id: 'knowledge', title: 'Знания', icon: 'library' },
  { id: 'dictionaries', title: 'Словари', icon: 'language' },
  { id: 'profile', title: 'Профиль', icon: 'user' },
  { id: 'settings', title: 'Настройки', icon: 'palette' }
];

const JOURNAL_FIELDS = (function () {
  const arr = ['label', 'person'];
  for (let i = 1; i <= 20; i++) arr.push('a' + i);
  return arr;
})();

const SOURCES = [
  { id: 'goal', section: 'goals', icon: 'target', label: 'Цели', table: 'goals.list', canonical: true, fields: ['title', 'why', 'note'] },
  { id: 'project', section: 'goals', icon: 'target', label: 'Проекты', table: 'goals.projects', canonical: true, fields: ['title', 'note'] },
  { id: 'task', section: 'goals', icon: 'check', label: 'Задачи', table: 'goals.tasks', canonical: false, fields: ['title', 'note'] },
  { id: 'habit', section: 'habits', icon: 'check', label: 'Привычки', table: 'habits.list', canonical: true, fields: ['title', 'note'] },
  { id: 'person', section: 'people', icon: 'users', label: 'Люди', table: 'people.contacts', canonical: true, fields: ['name', 'phone', 'email', 'social', 'note'] },
  { id: 'interaction', section: 'people', icon: 'users', label: 'Взаимодействия', table: 'people.interactions', canonical: false, fields: ['note'] },
  { id: 'note', section: 'knowledge', icon: 'library', label: 'Заметки', table: 'knowledge.notes', canonical: true, fields: ['title', 'tags'] },
  { id: 'quote', section: 'knowledge', icon: 'library', label: 'Цитаты', table: 'knowledge.quotes', canonical: true, fields: ['text', 'author', 'source'] },
  { id: 'resource', section: 'knowledge', icon: 'book', label: 'Ресурсы', table: 'knowledge.resources', canonical: true, fields: ['title', 'author', 'note'] },
  { id: 'word', section: 'dictionaries', icon: 'language', label: 'Слова', table: 'dict.words', canonical: true, fields: ['foreign', 'native', 'example', 'note'] },
  { id: 'med', section: 'health', icon: 'pill', label: 'Лекарства', table: 'health.meds', canonical: true, fields: ['name', 'dosage', 'note'] },
  { id: 'illness', section: 'health', icon: 'pill', label: 'Болезни', table: 'health.illnesses', canonical: true, fields: ['name', 'symptoms', 'treatment', 'note'] },
  { id: 'test', section: 'health', icon: 'pill', label: 'Анализы', table: 'health.tests', canonical: false, fields: ['name', 'result', 'interpretation', 'note'] },
  { id: 'exercise', section: 'training', icon: 'dumbbell', label: 'Упражнения', table: 'training.exercises', canonical: true, fields: ['name', 'note'] },
  { id: 'body', section: 'body', icon: 'body', label: 'Замеры тела', table: 'body.measure', canonical: false, fields: ['note'] },
  { id: 'journal', section: 'journals', icon: 'book', label: 'Записи журналов', table: 'journals.entries', canonical: false, fields: JOURNAL_FIELDS },
  { id: 'wellbeing', section: 'journals', icon: 'heart', label: 'Благополучие', table: 'journals.wellbeing', canonical: true, fields: ['note', 'kind'] }
];

function nowYear() {
  return new Date().getFullYear();
}

function mod(name) {
  if (!plugin || !plugin.pg || !plugin.pg.modules) return null;
  const m = plugin.pg.modules;
  if (m && typeof m.get === 'function') {
    const got = m.get(name);
    return got ? got : null;
  }
  const alt = m[name];
  return alt ? alt : null;
}

function text(v) {
  if (v === null || v === undefined) return '';
  return String(v);
}

function norm(v) {
  return text(v).toLowerCase();
}

function isBoundary(ch) {
  if (!ch) return true;
  return SEPARATORS.indexOf(ch) >= 0;
}

function scoreMatch(haystack, needle) {
  const idx = haystack.indexOf(needle);
  if (idx < 0) return 0;
  let sc = 1;
  if (idx === 0) sc += 2;
  else if (isBoundary(haystack.charAt(idx - 1))) sc += 1;
  return sc;
}

async function openRows(name, year) {
  const S = mod('storage');
  if (!S || typeof S.open !== 'function') return [];
  try {
    const t = await S.open(name, year);
    if (!t || typeof t.all !== 'function') return [];
    return t.all() || [];
  } catch (e) {
    console.warn('[Kairos/search] не удалось открыть ' + name + ' за ' + year, e);
    return [];
  }
}

async function resolveYears(src) {
  if (src.canonical) return [CANONICAL_YEAR];
  const S = mod('storage');
  if (!S || typeof S.listYears !== 'function') return [nowYear()];
  try {
    const raw = await S.listYears(src.table);
    const arr = Array.isArray(raw) ? raw : [];
    const nums = [];
    for (let i = 0; i < arr.length; i++) {
      const n = Number(arr[i]);
      if (isFinite(n) && n >= 1900 && n <= 2999 && nums.indexOf(n) < 0) nums.push(n);
    }
    nums.sort(function (a, b) { return b - a; });
    if (!nums.length) return [nowYear()];
    return nums.slice(0, YEAR_LIMIT);
  } catch (e) {
    console.warn('[Kairos/search] годы для ' + src.table, e);
    return [nowYear()];
  }
}

async function loadAll(force) {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.rows;
  const rows = {};
  for (let i = 0; i < SOURCES.length; i++) {
    const src = SOURCES[i];
    const years = await resolveYears(src);
    const acc = [];
    for (let j = 0; j < years.length; j++) {
      const list = await openRows(src.table, years[j]);
      for (let k = 0; k < list.length; k++) acc.push({ year: years[j], rec: list[k] });
    }
    rows[src.id] = acc;
  }
  cache = { at: Date.now(), rows: rows };
  return rows;
}

function searchIn(rows, fields, query, limit) {
  const q = norm(query);
  if (q.length < MIN_QUERY) return [];
  const max = limit || PER_SOURCE_LIMIT;
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const item = rows[i];
    const rec = item && item.rec ? item.rec : item;
    let best = 0;
    let bestField = '';
    for (let j = 0; j < fields.length; j++) {
      const f = fields[j];
      const txt = norm(rec[f]);
      if (!txt) continue;
      const sc = scoreMatch(txt, q);
      if (sc > best) {
        best = sc;
        bestField = f;
      }
    }
    if (best > 0) out.push({ item: item, rec: rec, score: best, field: bestField, idx: i });
  }
  out.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    return a.idx - b.idx;
  });
  return out.slice(0, max);
}

function searchSections(query) {
  const q = norm(query);
  if (q.length < MIN_QUERY) return [];
  const out = [];
  for (let i = 0; i < SECTIONS.length; i++) {
    const sec = SECTIONS[i];
    if (norm(sec.title).indexOf(q) >= 0) out.push(sec);
    if (out.length >= SECTION_HITS_LIMIT) break;
  }
  return out;
}

function titleFor(src, rec) {
  const r = rec || {};
  switch (src.id) {
    case 'goal':
    case 'project':
    case 'task':
    case 'note':
      return text(r.title) || 'Без названия';
    case 'habit':
      return text(r.title) || 'Привычка';
    case 'person':
      return text(r.name) || 'Без имени';
    case 'interaction':
      return 'Взаимодействие · ' + text(r.date);
    case 'quote':
      return text(r.author) || 'Цитата';
    case 'resource':
      return text(r.title) || 'Ресурс';
    case 'word':
      return text(r.foreign) + ' — ' + text(r.native);
    case 'med':
      return text(r.name) || 'Лекарство';
    case 'illness':
      return text(r.name) || 'Болезнь';
    case 'test':
      return text(r.name) || 'Анализ';
    case 'exercise':
      return text(r.name) || 'Упражнение';
    case 'body':
      return 'Замер · ' + text(r.date);
    case 'journal':
      return text(r.label) || text(r.ref) || 'Запись';
    case 'wellbeing':
      return text(r.date) + ' · ' + (text(r.kind) === 'who5' ? 'WHO-5' : 'SWLS') + ' · ' + text(r.score);
    default:
      return text(r.name) || text(r.title) || 'Запись';
  }
}

function snippetFor(src, rec, query) {
  const needle = norm(query);
  const r = rec || {};
  const fields = src.fields || [];
  for (let i = 0; i < fields.length; i++) {
    const raw = text(r[fields[i]]);
    if (!raw) continue;
    const idx = norm(raw).indexOf(needle);
    if (idx < 0) continue;
    let from = idx - SNIPPET_PAD;
    let to = idx + needle.length + SNIPPET_PAD;
    if (from < 0) from = 0;
    if (to > raw.length) to = raw.length;
    let s = raw.slice(from, to).replace(/\s+/g, ' ').trim();
    if (from > 0) s = '… ' + s;
    if (to < raw.length) s = s + ' …';
    return s;
  }
  return '';
}

function metaFor(src, item) {
  const rec = item && item.rec ? item.rec : (item || {});
  const parts = [];
  if (!src.canonical && item && item.year) parts.push(String(item.year));
  if (src.id === 'person' || src.id === 'med') {
    if (text(rec.archived) === '1') parts.push('архив');
  }
  return parts.join(' · ');
}

async function searchAll(query) {
  const q = text(query).trim();
  const empty = { query: q, sections: [], groups: [], total: 0 };
  if (q.length < MIN_QUERY) return empty;
  const rows = await loadAll(false);
  const sections = searchSections(q);
  const groups = [];
  let total = 0;
  for (let i = 0; i < SOURCES.length; i++) {
    const src = SOURCES[i];
    const list = rows[src.id] || [];
    if (!list.length) continue;
    const hits = searchIn(list, src.fields, q, PER_SOURCE_LIMIT);
    if (!hits.length) continue;
    const items = [];
    for (let j = 0; j < hits.length; j++) {
      if (total >= TOTAL_LIMIT) break;
      const h = hits[j];
      items.push({
        source: src,
        item: h.item,
        rec: h.rec,
        title: titleFor(src, h.rec),
        snippet: snippetFor(src, h.rec, q),
        meta: metaFor(src, h.item)
      });
      total += 1;
    }
    if (items.length) groups.push({ source: src, items: items });
    if (total >= TOTAL_LIMIT) break;
  }
  return { query: q, sections: sections, groups: groups, total: total };
}

function goToSection(id) {
  const V = mod('views');
  if (V && typeof V.openMain === 'function') {
    V.openMain(id);
    return true;
  }
  return false;
}

function buildRow(u, o) {
  const row = u.h('div', { class: 'kai-search-result' });
  row.setAttribute('role', 'button');
  row.setAttribute('tabindex', '0');
  row.addEventListener('click', function () {
    if (o.onClick) o.onClick();
  });
  row.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (o.onClick) o.onClick();
    }
  });
  const ico = u.h('div', { class: 'kai-search-ico' });
  if (typeof u.icon === 'function') {
    const el = u.icon(o.icon || 'dot');
    if (el) ico.appendChild(el);
  }
  row.appendChild(ico);
  const main = u.h('div', { class: 'kai-search-main' });
  main.appendChild(u.h('div', { class: 'kai-search-title', text: text(o.title) }));
  if (o.snippet) main.appendChild(u.h('div', { class: 'kai-search-sub', text: o.snippet }));
  row.appendChild(main);
  if (o.meta) row.appendChild(u.h('div', { class: 'kai-search-meta', text: o.meta }));
  return row;
}

function openSearch() {
  const ui = mod('ui');
  if (!ui || typeof ui.openModal !== 'function') return null;
  let timer = 0;
  let token = 0;

  const modal = ui.openModal({
    title: 'Поиск по системе',
    width: 840,
    content: function (body, close) {
      const input = ui.h('input', { class: 'kai-search-input' });
      input.type = 'text';
      input.placeholder = 'Введите запрос — минимум 2 символа';
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('spellcheck', 'false');
      body.appendChild(input);

      body.appendChild(ui.h('div', { class: 'kai-search-hint', text: 'Enter — искать сразу · Esc — закрыть' }));

      const results = ui.h('div', { class: 'kai-search-results' });
      body.appendChild(results);

      function emptyBlock(msg) {
        ui.clear(results);
        results.appendChild(ui.h('div', { class: 'kai-search-empty', text: msg }));
      }

      function renderOut(res) {
        ui.clear(results);
        let painted = 0;
        if (res.sections && res.sections.length) {
          const grp = ui.h('div', { class: 'kai-search-group' });
          grp.appendChild(ui.h('div', { class: 'kai-search-group-title', text: 'Разделы' }));
          for (let i = 0; i < res.sections.length; i++) {
            const sec = res.sections[i];
            grp.appendChild(buildRow(ui, {
              icon: sec.icon,
              title: sec.title,
              snippet: 'Перейти в раздел',
              meta: 'раздел',
              onClick: function () {
                close();
                goToSection(sec.id);
              }
            }));
          }
          results.appendChild(grp);
          painted += res.sections.length;
        }
        for (let i = 0; i < res.groups.length; i++) {
          const g = res.groups[i];
          const grp = ui.h('div', { class: 'kai-search-group' });
          grp.appendChild(ui.h('div', { class: 'kai-search-group-title', text: g.source.label }));
          for (let j = 0; j < g.items.length; j++) {
            const it = g.items[j];
            grp.appendChild(buildRow(ui, {
              icon: it.source.icon,
              title: it.title,
              snippet: it.snippet,
              meta: it.meta,
              onClick: function () {
                close();
                goToSection(it.source.section);
              }
            }));
          }
          results.appendChild(grp);
          painted += g.items.length;
        }
        if (!painted) emptyBlock('Ничего не найдено по запросу «' + res.query + '»');
      }

      function run() {
        const q = text(input.value).trim();
        if (q.length < MIN_QUERY) {
          ui.clear(results);
          if (q.length > 0) emptyBlock('Введите ещё ' + (MIN_QUERY - q.length) + ' символ');
          return;
        }
        emptyBlock('Ищу…');
        const my = token + 1;
        token = my;
        searchAll(q).then(function (res) {
          if (my !== token) return;
          renderOut(res);
        }).catch(function (e) {
          if (my !== token) return;
          emptyBlock('Ошибка поиска: ' + (e && e.message ? e.message : text(e)));
        });
      }

      input.addEventListener('input', function () {
        if (timer) clearTimeout(timer);
        timer = setTimeout(run, DEBOUNCE_MS);
      });

      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (timer) clearTimeout(timer);
          run();
        }
      });

      setTimeout(function () {
        try { input.focus(); } catch (e) { }
      }, 40);
    }
  });
  return modal;
}

function wrapHQ() {
  const V = mod('views');
  const ui = mod('ui');
  if (!V || !V.NAV || !ui) return false;
  const groups = V.NAV || [];
  let sec = null;
  for (let i = 0; i < groups.length; i++) {
    const items = groups[i].items || [];
    for (let j = 0; j < items.length; j++) {
      if (items[j].id === 'hq') sec = items[j];
    }
  }
  if (!sec || typeof sec.render !== 'function') return false;
  if (sec.__searchWrapped) return true;
  const orig = sec.render;
  sec.render = function (body, ctx) {
    const r = orig.call(sec, body, ctx);
    try {
      const u = (ctx && ctx.ui) ? ctx.ui : ui;
      const card = u.h('div', { class: 'kai-card kai-mt' });
      card.appendChild(u.h('div', { class: 'kai-card-head', text: 'Поиск' }));
      card.appendChild(u.h('div', { class: 'kai-hint', text: 'Ищет по всем разделам: цели, привычки, люди, здоровье, знания, словари.' }));
      const row = u.h('div', { class: 'kai-row kai-mt' });
      row.appendChild(u.button('Поиск по системе', {
        kind: 'secondary',
        icon: 'library',
        onClick: function () { openSearch(); }
      }));
      card.appendChild(row);
      body.appendChild(card);
    } catch (e) {
      console.warn('[Kairos/search] оформление Штаба', e);
    }
    return r;
  };
  sec.__searchWrapped = true;
  return true;
}

function notice(msg) {
  const line = 'Kairos OS · ' + msg;
  try {
    if (typeof obsidian !== 'undefined' && obsidian && obsidian.Notice) {
      new obsidian.Notice(line);
      return;
    }
  } catch (e) { }
  console.log('[Kairos/search] ' + line);
}

function registerCommands() {
  if (commandsRegistered) return;
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  const add = function (id, name, fn) {
    try {
      plugin.addCommand({ id: id, name: name, callback: fn });
    } catch (e) {
      console.warn('[Kairos/search] команда ' + id, e);
    }
  };
  add('kairos-search', 'Поиск по системе', function () { openSearch(); });
  add('kairos-search-refresh', 'Поиск: обновить кэш', function () {
    cache = null;
    loadAll(true).then(function (rows) {
      let n = 0;
      for (const key in rows) n += rows[key].length;
      notice('кэш поиска обновлён · записей: ' + n);
    }).catch(function () {
      notice('не удалось обновить кэш поиска');
    });
  });
  add('kairos-search-selftest', 'Самотест поиска', function () { openReport(); });
  commandsRegistered = true;
}

function init(p) {
  plugin = p;
  cache = null;
  commandsRegistered = false;
  wrapHQ();
  registerCommands();
}

function dispose() {
  plugin = null;
  cache = null;
  commandsRegistered = false;
}

function checksToText(list, version) {
  const out = [];
  out.push('Версия ' + version + ' · Проверок: ' + list.length);
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    let tag = 'FAIL';
    if (c.status === 'ok') tag = 'OK';
    else if (c.status === 'warn') tag = 'WARN';
    out.push(tag + ' ' + c.name + (c.detail ? ' · ' + c.detail : ''));
  }
  return out.join('\n');
}

async function selfTest() {
  const list = [];
  const ok = function (name, cond, detail) {
    list.push({ status: cond ? 'ok' : 'fail', name: name, detail: detail || '' });
  };
  const eq = function (name, got, want) {
    const same = String(got) === String(want);
    list.push({
      status: same ? 'ok' : 'fail',
      name: name,
      detail: same ? String(got) : ('получено ' + got + ' · ожидалось ' + want)
    });
  };

  eq('PATCH_LABEL', PATCH_LABEL, 'KAI-PATCH-1110S');
  eq('MIN_QUERY = 2', MIN_QUERY, 2);
  eq('DEBOUNCE_MS = 250', DEBOUNCE_MS, 250);
  eq('PER_SOURCE_LIMIT = 8', PER_SOURCE_LIMIT, 8);
  eq('TOTAL_LIMIT = 60', TOTAL_LIMIT, 60);
  eq('YEAR_LIMIT = 5', YEAR_LIMIT, 5);
  eq('CANONICAL_YEAR = 2000', CANONICAL_YEAR, 2000);
  eq('SECTIONS: 16', SECTIONS.length, 16);
  eq('SOURCES: 17', SOURCES.length, 17);
  eq('JOURNAL_FIELDS: 22', JOURNAL_FIELDS.length, 22);

  const secIds = [];
  let secDup = false;
  for (let i = 0; i < SECTIONS.length; i++) {
    if (secIds.indexOf(SECTIONS[i].id) >= 0) secDup = true;
    secIds.push(SECTIONS[i].id);
  }
  ok('SECTIONS: id уникальны', !secDup);

  const srcIds = [];
  let srcDup = false;
  for (let i = 0; i < SOURCES.length; i++) {
    if (srcIds.indexOf(SOURCES[i].id) >= 0) srcDup = true;
    srcIds.push(SOURCES[i].id);
  }
  ok('SOURCES: id уникальны', !srcDup);

  let badTable = '';
  for (let i = 0; i < SOURCES.length; i++) {
    const t = text(SOURCES[i].table);
    if (t.indexOf('.') < 0) badTable = SOURCES[i].id;
  }
  ok('SOURCES: таблицы вида слово.слово', badTable === '', badTable);

  let badSection = '';
  for (let i = 0; i < SOURCES.length; i++) {
    if (secIds.indexOf(SOURCES[i].section) < 0) badSection = SOURCES[i].id;
  }
  ok('SOURCES: разделы существуют', badSection === '', badSection);

  let badFields = '';
  for (let i = 0; i < SOURCES.length; i++) {
    const f = SOURCES[i].fields;
    if (!f || !f.length) badFields = SOURCES[i].id;
  }
  ok('SOURCES: поля заданы', badFields === '', badFields);

  let badIcon = '';
  for (let i = 0; i < SECTIONS.length; i++) {
    if (!SECTIONS[i].icon) badIcon = SECTIONS[i].id;
  }
  ok('SECTIONS: иконки заданы', badIcon === '', badIcon);

  eq('norm: регистр', norm('АБВ'), 'абв');
  eq('text(null)', text(null), '');
  eq('text(5)', text(5), '5');
  ok('isBoundary: пробел', isBoundary(' '));
  ok('isBoundary: буква', !isBoundary('а'));
  ok('isBoundary: дефис', isBoundary('-'));
  eq('scoreMatch: начало', scoreMatch('купить хлеб', 'куп'), 3);
  eq('scoreMatch: граница', scoreMatch('хлеб купить', 'куп'), 2);
  eq('scoreMatch: нет', scoreMatch('хлеб купить', 'дом'), 0);

  const demoRows = [
    { year: 2000, rec: { id: 'a', title: 'Хлеб купить' } },
    { year: 2000, rec: { id: 'b', title: 'Купить молоко' } },
    { year: 2000, rec: { id: 'c', title: 'Молоко' } }
  ];
  eq('searchIn: короткий запрос', searchIn(demoRows, ['title'], 'к').length, 0);
  eq('searchIn: два совпадения', searchIn(demoRows, ['title'], 'куп').length, 2);
  eq('searchIn: совпадение с начала первым', searchIn(demoRows, ['title'], 'куп')[0].rec.id, 'b');
  eq('searchIn: лимит 1', searchIn(demoRows, ['title'], 'молоко', 1).length, 1);

  eq('searchSections: штаб', searchSections('штаб').length, 1);
  eq('searchSections: ничего', searchSections('ыыы').length, 0);
  eq('searchSections: короткий', searchSections('ш').length, 0);

  eq('titleFor: привычка', titleFor({ id: 'habit' }, { title: 'Зарядка' }), 'Зарядка');
  eq('titleFor: слово', titleFor({ id: 'word' }, { foreign: 'casa', native: 'дом' }), 'casa — дом');
  eq('titleFor: журнал', titleFor({ id: 'journal' }, { label: 'День' }), 'День');
  ok('titleFor: благополучие', titleFor({ id: 'wellbeing' }, { date: '2026-11-24', kind: 'who5', score: '60' }).indexOf('WHO-5') >= 0);
  eq('titleFor: пустое название', titleFor({ id: 'goal' }, {}), 'Без названия');

  eq('snippetFor: без совпадения', snippetFor({ id: 'habit', fields: ['title'] }, { title: 'Зарядка' }, 'спорт'), '');
  ok('snippetFor: содержит запрос', snippetFor({ id: 'habit', fields: ['title'] }, { title: 'Утренняя зарядка на улице' }, 'заряд').indexOf('заряд') >= 0);

  eq('metaFor: год', metaFor({ id: 'person', canonical: false }, { year: 2026, rec: { name: 'Иван' } }), '2026');
  eq('metaFor: архив', metaFor({ id: 'person', canonical: true }, { year: 2000, rec: { name: 'Иван', archived: '1' } }), 'архив');

  const savedPlugin = plugin;
  plugin = null;
  eq('goToSection без модулей', goToSection('hq'), false);
  eq('wrapHQ без модулей', wrapHQ(), false);
  plugin = savedPlugin;

  try {
    const rows = await loadAll(true);
    eq('loadAll: 17 источников', Object.keys(rows).length, 17);
  } catch (e) {
    list.push({ status: 'warn', name: 'loadAll: чтение хранилища', detail: String(e && e.message ? e.message : e) });
  }

  return list;
}

async function openReport() {
  const ui = mod('ui');
  const version = (plugin && plugin.manifest && plugin.manifest.version) ? plugin.manifest.version : '0.11.10.1';
  const list = await selfTest();
  const txt = checksToText(list, version);
  if (!ui || !ui.openModal) {
    console.log(txt);
    return txt;
  }
  let okCount = 0;
  let failCount = 0;
  let warnCount = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i].status === 'ok') okCount += 1;
    else if (list[i].status === 'warn') warnCount += 1;
    else failCount += 1;
  }
  ui.openModal({
    title: 'Самотест поиска · ' + version,
    width: 760,
    content: function (body) {
      body.appendChild(ui.h('div', {
        class: 'kai-hint',
        text: 'Проверок: ' + list.length + ' · OK ' + okCount + ' · WARN ' + warnCount + ' · FAIL ' + failCount
      }));
      const box = ui.h('div', { class: 'kai-lab-check-list kai-mt' });
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const row = ui.h('div', { class: 'kai-lab-check-row' });
        const ico = ui.h('div', { class: 'kai-lab-check-ico is-' + c.status });
        if (typeof ui.icon === 'function') {
          const el = ui.icon(c.status === 'ok' ? 'check' : (c.status === 'warn' ? 'alert' : 'x'));
          if (el) ico.appendChild(el);
        }
        row.appendChild(ico);
        const main = ui.h('div', { class: 'kai-lab-check-main' });
        main.appendChild(ui.h('div', { class: 'kai-lab-check-name', text: c.name }));
        if (c.detail) main.appendChild(ui.h('div', { class: 'kai-lab-check-detail', text: c.detail }));
        row.appendChild(main);
        box.appendChild(row);
      }
      body.appendChild(box);
      const copy = ui.button('Копировать отчёт', {
        kind: 'primary',
        icon: 'copy',
        onClick: function () {
          const S = mod('storage');
          if (S && typeof S.copyText === 'function') {
            S.copyText(txt);
          } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
            navigator.clipboard.writeText(txt);
          }
        }
      });
      const row = ui.h('div', { class: 'kai-row kai-mt' });
      row.appendChild(copy);
      body.appendChild(row);
    },
    buttons: [{ label: 'Закрыть', kind: 'secondary' }]
  });
  return txt;
}

module.exports = {
  init: init,
  dispose: dispose,
  selfTest: selfTest,
  openReport: openReport,
  openSearch: openSearch,
  searchAll: searchAll,
  searchIn: searchIn,
  searchSections: searchSections,
  loadAll: loadAll,
  titleFor: titleFor,
  snippetFor: snippetFor,
  metaFor: metaFor,
  goToSection: goToSection,
  wrapHQ: wrapHQ,
  SECTIONS: SECTIONS,
  SOURCES: SOURCES,
  PATCH_LABEL: PATCH_LABEL,
  MIN_QUERY: MIN_QUERY,
  TOTAL_LIMIT: TOTAL_LIMIT,
  PER_SOURCE_LIMIT: PER_SOURCE_LIMIT,
  CACHE_TTL_MS: CACHE_TTL_MS
};