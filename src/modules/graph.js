'use strict';
// Kairos OS · graph.js · граф связей для «Вида графа» Obsidian.
// Данные Kairos лежат строками в таблицах, поэтому в графе Obsidian они не связаны.
// Модуль ведёт папку «70 Знания/Граф»: по файлу на направление, тему, заметку, ресурс, цитату,
// цель, привычку, человека и рефлексию с людьми — с настоящими [[ссылками]] между ними.
// Файлы помечены kairos_graph и переписываются автоматически; править их руками не нужно.

const ROOT = '70 Знания/Граф';
const SUB = {
  attr: 'Направления', topic: 'Темы', note: 'Заметки', resource: 'Ресурсы', quote: 'Цитаты',
  goal: 'Цели', habit: 'Привычки', person: 'Люди', reflection: 'Рефлексии'
};
// Цвета групп в графе (RGB). Совпадают по смыслу с цветами Kairos.
const COLORS = {
  attr: 0x8b5cf6, topic: 0x3b82f6, note: 0x22d3ee, resource: 0xf59e0b, quote: 0xec4899,
  goal: 0x10b981, habit: 0x84cc16, person: 0xf43f5e, reflection: 0x94a3b8
};
const ATTRS = [
  ['health', 'Здоровье'], ['intellect', 'Интеллект'], ['spirit', 'Духовность'],
  ['social', 'Социум'], ['career', 'Карьера'], ['finance', 'Финансы']
];
const RES_TYPES = { book: 'Книга', video: 'Видео', cinema: 'Кино', article: 'Статья' };
const RES_STATUS = { want: 'Хочу', progress: 'В процессе', done: 'Готово' };
const KIND_NAMES = { day: 'День', week: 'Неделя', year: 'Год', stage: 'Этап' };

let plugin = null;
let timer = null;
let syncing = false;
let again = false;
let lastStats = null;

function mod(name) { try { return plugin.pg.modules.get(name) || null; } catch (e) { return null; } }
function adapter() { return plugin && plugin.app ? plugin.app.vault.adapter : null; }

function safeName(s, fallback) {
  const t = String(s || '').replace(/[\\/:*?"<>|#^[\]\n\r\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return t || fallback;
}

async function rows(name, year) {
  const S = mod('storage');
  if (!S || !S.getDef(name)) return [];
  try { return (await S.open(name, year)).all(); } catch (e) { return []; }
}

async function rowsAllYears(name) {
  const S = mod('storage');
  if (!S || !S.getDef(name)) return [];
  let years = [];
  try { years = await S.listYears(name); } catch (e) { years = []; }
  let out = [];
  for (let i = 0; i < years.length; i++) out = out.concat(await rows(name, years[i]));
  return out;
}

async function noteExcerpt(id) {
  const a = adapter();
  const p = '70 Знания/Заметки/' + id + '.md';
  try {
    if (!(await a.exists(p))) return '';
    let t = await a.read(p);
    t = t.replace(/^---[\s\S]*?\n---\n?/, '').trim();
    return t.length > 600 ? t.slice(0, 599) + '…' : t;
  } catch (e) { return ''; }
}

/* ---------- построение набора файлов ---------- */

async function buildGraph() {
  const nodes = new Map(); // key → { type, name, path, lines: [], links: Set }
  const used = {};
  const add = function (type, id, title) {
    const key = type + ':' + id;
    if (nodes.has(key)) return nodes.get(key);
    const folder = ROOT + '/' + SUB[type];
    let base = safeName(title, SUB[type] + ' ' + id);
    let name = base;
    let n = 2;
    while (used[folder + '/' + name.toLowerCase()]) name = base + ' (' + (n++) + ')';
    used[folder + '/' + name.toLowerCase()] = true;
    const node = { key: key, type: type, title: String(title || ''), name: name, path: folder + '/' + name + '.md', lines: [], links: [] };
    nodes.set(key, node);
    return node;
  };
  const link = function (node) { return node ? '[[' + node.path.replace(/\.md$/, '') + '|' + node.name + ']]' : ''; };
  const relate = function (a, b, labelA, labelB) {
    if (!a || !b) return;
    a.links.push({ label: labelA, to: b });
    if (labelB) b.links.push({ label: labelB, to: a });
  };

  // Направления
  const attrNode = {};
  ATTRS.forEach(function (x) { attrNode[x[0]] = add('attr', x[0], x[1]); attrNode[x[0]].lines.push('Одно из шести направлений развития Kairos OS.'); });

  // Знания
  const topics = await rows('knowledge.topics', 2000);
  const tAttr = await rows('knowledge.topic_attrs', 2000);
  const notes = await rows('knowledge.notes', 2000);
  const resources = await rows('knowledge.resources', 2000);
  const quotes = await rows('knowledge.quotes', 2000);
  const noteRes = await rows('knowledge.note_resources', 2000);

  const topicNode = {};
  topics.forEach(function (t) {
    const n = add('topic', t.id, t.name);
    if (t.description) n.lines.push(String(t.description));
    topicNode[t.id] = n;
  });
  tAttr.forEach(function (x) { if (topicNode[x.topic] && attrNode[x.attr]) relate(topicNode[x.topic], attrNode[x.attr], 'Направление', 'Темы'); });

  const noteNode = {};
  for (let i = 0; i < notes.length; i++) {
    const t = notes[i];
    const n = add('note', t.id, t.title);
    if (t.tags) n.lines.push('Теги: ' + String(t.tags));
    const ex = await noteExcerpt(t.id);
    if (ex) n.lines.push('', ex);
    if (topicNode[t.topic]) relate(n, topicNode[t.topic], 'Тема', 'Заметки');
    noteNode[t.id] = n;
  }
  const resNode = {};
  resources.forEach(function (r) {
    const n = add('resource', r.id, r.title);
    n.lines.push([RES_TYPES[r.type] || 'Ресурс', r.author ? r.author : '', RES_STATUS[r.status] || ''].filter(Boolean).join(' · '));
    if (r.score) n.lines.push('Оценка: ' + (Math.round(Number(r.score) / 4) / 10) + ' из 10');
    if (r.url) n.lines.push('Ссылка: ' + r.url);
    if (r.note) n.lines.push('', String(r.note));
    if (topicNode[r.topic]) relate(n, topicNode[r.topic], 'Тема', 'Ресурсы');
    resNode[r.id] = n;
  });
  noteRes.forEach(function (x) { if (noteNode[x.note] && resNode[x.resource]) relate(noteNode[x.note], resNode[x.resource], 'Ресурсы', 'Заметки'); });
  quotes.forEach(function (q) {
    const short = String(q.text || '').split(/\s+/).slice(0, 7).join(' ');
    const n = add('quote', q.id, '«' + short + (String(q.text || '').split(/\s+/).length > 7 ? '…' : '') + '»');
    n.lines.push('> ' + String(q.text || '').replace(/\n/g, '\n> '));
    if (q.author || q.source) n.lines.push('', '— ' + [q.author, q.source].filter(Boolean).join(', '));
    if (topicNode[q.topic]) relate(n, topicNode[q.topic], 'Тема', 'Цитаты');
  });

  // Цели текущего года и привычки
  const year = new Date().getFullYear();
  const goals = await rows('goals.list', year);
  const projects = await rows('goals.projects', year);
  goals.forEach(function (g) {
    const n = add('goal', g.id, g.title);
    n.lines.push('Цель ' + year + ' года · срок ' + String(g.deadline || '').split('-').reverse().join('.'));
    if (g.note) n.lines.push('', String(g.note));
    const pr = projects.filter(function (p) { return p.goal === g.id; }).map(function (p) { return '- ' + p.title; });
    if (pr.length) n.lines.push('', '**Проекты**', pr.join('\n'));
    if (attrNode[g.attr]) relate(n, attrNode[g.attr], 'Направление', 'Цели');
  });
  const habits = await rows('habits.list', 2000);
  const today = new Date().toISOString().slice(0, 10);
  habits.filter(function (hb) { return !Number(hb.archived); }).forEach(function (hb) {
    const n = add('habit', hb.id, hb.title);
    const term = hb.until ? (hb.until < today ? 'срок истёк ' : 'до ') + hb.until.split('-').reverse().join('.') : 'бессрочная';
    n.lines.push((hb.kind === 'count' ? 'Норма: ' + hb.norm + (hb.unit ? ' ' + hb.unit : '') : 'Да или нет') + ' · ' + term);
    if (attrNode[hb.attr]) relate(n, attrNode[hb.attr], 'Направление', 'Привычки');
  });

  // Люди и рефлексии, где они отмечены
  const people = await rows('people.contacts', 2000);
  const personNode = {};
  const entries = (await rowsAllYears('journals.entries')).filter(function (e) { return String(e.person || '').trim(); });
  const tagged = {};
  entries.forEach(function (e) { String(e.person).split(',').forEach(function (id) { tagged[id.trim()] = true; }); });
  people.filter(function (p) { return !Number(p.archived); }).forEach(function (p) {
    const n = add('person', p.id, p.name);
    if (p.note) n.lines.push(String(p.note));
    personNode[p.id] = n;
  });
  entries.forEach(function (e) {
    const n = add('reflection', e.id, (KIND_NAMES[e.kind] || 'Запись') + ' · ' + (e.label || e.ref));
    for (let i = 1; i <= 20; i++) {
      const v = String(e['a' + i] || '').trim();
      if (v) { n.lines.push(v.length > 300 ? v.slice(0, 299) + '…' : v); break; }
    }
    String(e.person).split(',').forEach(function (id) {
      if (personNode[id.trim()]) relate(n, personNode[id.trim()], 'Кто повлиял', 'Рефлексии');
    });
  });

  // Тексты файлов
  const files = new Map();
  nodes.forEach(function (n) {
    const groups = {};
    n.links.forEach(function (l) { (groups[l.label] = groups[l.label] || []).push(link(l.to)); });
    const out = [
      '---',
      'kairos_graph: ' + n.key,
      '---',
      '# ' + (n.type === 'quote' ? n.name : n.title || n.name),
      '',
      '*' + (SUB[n.type] || '') + ' · обновляется Kairos OS автоматически, изменения вносите в Kairos.*',
      ''
    ];
    if (n.lines.length) out.push(n.lines.join('\n'), '');
    Object.keys(groups).forEach(function (label) {
      const uniq = groups[label].filter(function (x, i, arr) { return arr.indexOf(x) === i; });
      out.push('**' + label + ':** ' + uniq.join(' · '));
    });
    files.set(n.path, out.join('\n') + '\n');
  });
  const counts = {};
  nodes.forEach(function (n) { counts[n.type] = (counts[n.type] || 0) + 1; });
  let edges = 0;
  nodes.forEach(function (n) { edges += n.links.length; });
  return { files: files, counts: counts, edges: Math.round(edges / 2) };
}

/* ---------- запись на диск ---------- */

async function listGraphFiles(a, dir, out) {
  if (!(await a.exists(dir))) return out;
  const l = await a.list(dir);
  for (let i = 0; i < l.files.length; i++) if (/\.md$/.test(l.files[i])) out.push(l.files[i]);
  for (let i = 0; i < l.folders.length; i++) await listGraphFiles(a, l.folders[i], out);
  return out;
}

async function ensureFolder(a, path) {
  const parts = path.split('/');
  let cur = '';
  for (let i = 0; i < parts.length; i++) {
    cur = cur ? cur + '/' + parts[i] : parts[i];
    if (!(await a.exists(cur))) { try { await a.mkdir(cur); } catch (e) {} }
  }
}

async function syncGraph() {
  if (!plugin) return null;
  if (syncing) { again = true; return lastStats; }
  syncing = true;
  try {
    const a = adapter();
    const g = await buildGraph();
    const existing = await listGraphFiles(a, ROOT, []);
    let written = 0, removed = 0;
    // Удаляем только свои файлы (с меткой kairos_graph), которых больше нет.
    for (let i = 0; i < existing.length; i++) {
      const p = existing[i];
      if (g.files.has(p)) continue;
      try {
        const t = await a.read(p);
        if (/^kairos_graph:/m.test(t.slice(0, 200))) { await a.remove(p); removed++; }
      } catch (e) {}
    }
    for (const [p, text] of g.files) {
      let cur = null;
      try { if (await a.exists(p)) cur = await a.read(p); } catch (e) { cur = null; }
      if (cur === text) continue;
      await ensureFolder(a, p.slice(0, p.lastIndexOf('/')));
      await a.write(p, text);
      written++;
    }
    lastStats = { counts: g.counts, edges: g.edges, written: written, removed: removed, files: g.files.size };
    return lastStats;
  } catch (e) {
    console.error('[Kairos/graph] sync', e);
    return null;
  } finally {
    syncing = false;
    if (again) { again = false; schedule(1500); }
  }
}

function schedule(ms) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(function () { timer = null; syncGraph(); }, ms || 2000);
}

/* ---------- открыть граф ---------- */

async function openGraph() {
  await syncGraph();
  const ws = plugin.app.workspace;
  const leaf = ws.getLeaf('tab');
  await leaf.setViewState({ type: 'graph', active: true });
  const de = leaf.view && leaf.view.dataEngine;
  if (de && typeof de.setOptions === 'function') {
    const groups = Object.keys(SUB).map(function (k) {
      return { query: 'path:"' + ROOT + '/' + SUB[k] + '"', color: { a: 1, rgb: COLORS[k] } };
    });
    try { de.setOptions({ search: 'path:"' + ROOT + '"', showOrphans: false, showTags: false, colorGroups: groups }); } catch (e) {}
  }
  ws.revealLeaf(leaf);
}

/* ---------- блок в разделе «Знания» ---------- */

function graphCard(ui) {
  const h = ui.h;
  const s = lastStats;
  const c = s ? s.counts : {};
  const legend = h('div', { class: 'kai-row kai-mt' }, Object.keys(SUB).map(function (k) {
    return h('span', { class: 'kai-chip' },
      h('span', { class: 'kai-graph-dot', style: { background: '#' + COLORS[k].toString(16).padStart(6, '0') } }),
      h('span', { text: SUB[k] + (c[k] ? ' · ' + c[k] : '') }));
  }));
  return ui.card({
    title: 'Граф связей', subtitle: s ? (s.files + ' узлов · ' + s.edges + ' связей') : 'Направления, темы, заметки, ресурсы, цели, привычки и люди',
    icon: 'sparkle', class: 'kai-mt kai-ov-block',
    actions: ui.button('Открыть граф', { kind: 'primary', small: true, icon: 'sparkle', onClick: function () { openGraph(); } })
  },
  h('p', { class: 'kai-muted', text: 'Всё, что вы записали в Kairos, связано в графе Obsidian: тема — с направлением, заметка — с темой и ресурсами, цель и привычка — с направлением, человек — с рефлексиями, где он отмечен. Граф обновляется сам.' }),
  legend);
}

function hookKnowledge() {
  const views = mod('views');
  const ui = mod('ui');
  if (!views || !ui || typeof views.getSection !== 'function') return false;
  const def = views.getSection('knowledge');
  if (!def || typeof def.render !== 'function') return false;
  if (def.__kaiGraphHook) return true;
  const original = def.render;
  def.render = function (bodyEl, ctx) {
    const r = original.apply(this, arguments);
    const addCard = function () { try { bodyEl.appendChild(graphCard(ui)); } catch (e) {} };
    if (r && typeof r.then === 'function') r.then(addCard, addCard); else addCard();
    return r;
  };
  def.__kaiGraphHook = true;
  return true;
}

/* ---------- жизненный цикл ---------- */

function watchedPath(p) {
  if (!p || p.indexOf(ROOT) === 0) return false;
  return /^(70 Знания|10 Цели|85 Люди|30 Журналы)\//.test(p);
}

function init(p) {
  plugin = p;
  const vault = p.app.vault;
  ['modify', 'create', 'delete', 'rename'].forEach(function (ev) {
    p.registerEvent(vault.on(ev, function (file) { if (file && watchedPath(file.path)) schedule(2500); }));
  });
  p.addCommand({ id: 'graph-open', name: 'Граф связей', callback: function () { openGraph(); } });
  p.addCommand({ id: 'graph-sync', name: 'Обновить граф связей', callback: function () { syncGraph(); } });
  if (!hookKnowledge()) setTimeout(hookKnowledge, 1500);
  setTimeout(function () { syncGraph(); }, 3000);
}

function dispose() {
  if (timer) clearTimeout(timer);
  timer = null;
  plugin = null;
}

module.exports = { init: init, dispose: dispose, syncGraph: syncGraph, openGraph: openGraph, buildGraph: buildGraph };
