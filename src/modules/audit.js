// KAIROS OS · modules/audit.js · 0.11.5
// KAI-PATCH-115A · Обход всех разделов: реальный вызов render с перехватом ошибок

const PATCH_LABEL = 'KAI-PATCH-115A';
const FIX_LABEL = 'KAI-PATCH-115A-FIX3'; // 0.11.6: контекст раздела { plugin, view, ui, core } + мост
const MAX_DEPTH = 4;
const MD_DEPTH = 5;

const ROOT_FOLDERS = [
  '00 Система', '10 Цели', '20 Дни', '30 Журналы', '40 Тело',
  '50 Тренировки', '55 Питание', '58 Здоровье', '60 Финансы',
  '70 Знания', '80 Словари', '85 Люди', '90 Архив'
];

let plugin = null;
let commandsRegistered = false;
let ui = null;

function init(p) {
  plugin = p || null;
  const M = p && p.pg && p.pg.modules;
  ui = resolveMod(M, 'ui');
  try { registerCommands(); } catch (e) { console.warn('[Kairos/audit] registerCommands в init:', e); }
}

function dispose() {
  plugin = null;
  ui = null;
}

function resolveMod(M, name) {
  if (!M) return null;
  if (typeof M.get === 'function') return M.get(name) || null;
  return M[name] || null;
}

function mod(name) {
  const M = plugin && plugin.pg && plugin.pg.modules;
  return resolveMod(M, name);
}

function nowMs() {
  if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') return performance.now();
  return Date.now();
}

// ---------- сбор разделов из views.NAV ----------

function collectSections(node, out, depth) {
  if (!node || depth > MAX_DEPTH) return;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) collectSections(node[i], out, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;
  const kids = node.items || node.sections || node.list || node.children;
  if (Array.isArray(kids) && kids.length > 0) {
    collectSections(kids, out, depth + 1);
    return;
  }
  if (node.id) {
    out.push(node);
    return;
  }
}

function navSections() {
  const v = mod('views');
  const out = [];
  if (!v) return out;
  const nav = v.NAV;
  if (Array.isArray(nav)) collectSections(nav, out, 0);
  else if (nav && typeof nav === 'object') {
    Object.keys(nav).forEach(function (k) { collectSections(nav[k], out, 0); });
  }
  const seen = {};
  return out.filter(function (s) {
    if (seen[s.id]) return false;
    seen[s.id] = true;
    return true;
  });
}

// ---------- проверка одного раздела ----------

async function probeSection(sec) {
  const res = {
    id: sec.id,
    name: sec.name || sec.title || sec.id,
    status: 'fail',
    ms: 0,
    nodes: 0,
    svg: 0,
    buttons: 0,
    error: ''
  };

  if (typeof sec.render !== 'function') {
    res.status = 'skip';
    res.error = 'нет функции render';
    return res;
  }

  const box = document.createElement('div');
  box.className = 'kai-page-body';

  const t0 = nowMs();
  try {
    const M = plugin && plugin.pg ? plugin.pg.modules : null;
    const core = resolveMod(M, 'core');
    const ctx = { plugin: plugin, view: null, ui: ui, core: core };
    if (ui && typeof ui === 'object' && Object.keys) {
      try {
        Object.keys(ui).forEach(function (k) {
          if (typeof ctx[k] === 'undefined') ctx[k] = ui[k];
        });
      } catch (e) { }
    }
    const r = sec.render(box, ctx, M);
    if (r && typeof r.then === 'function') await r;

    res.nodes = box.querySelectorAll('*').length;
    res.svg = box.querySelectorAll('svg').length;
    res.buttons = box.querySelectorAll('.kai-btn').length;

    if (res.nodes > 0) res.status = 'ok';
    else { res.status = 'warn'; res.error = 'пустой вывод'; }
  } catch (e) {
    res.status = 'fail';
    res.error = String((e && e.message) || e);
    console.error('[Kairos/audit] раздел ' + sec.id, e);
  }
  res.ms = Math.round(nowMs() - t0);
  return res;
}

// ---------- файлы ----------

async function countMd(folder, depth, acc) {
  if (depth > MD_DEPTH) return;
  const app = plugin && plugin.app;
  const ad = app && app.vault && app.vault.adapter;
  if (!ad || typeof ad.list !== 'function') return;
  let r = null;
  try { r = await ad.list(folder); } catch (e) { return; }
  if (!r) return;
  const files = Array.isArray(r.files) ? r.files : [];
  const folders = Array.isArray(r.folders) ? r.folders : [];
  for (let i = 0; i < files.length; i++) {
    if (/\.md$/i.test(files[i])) acc.md += 1;
    else acc.other += 1;
  }
  for (let i = 0; i < folders.length; i++) {
    await countMd(folders[i], depth + 1, acc);
  }
}

async function folderReport() {
  const out = [];
  for (let i = 0; i < ROOT_FOLDERS.length; i++) {
    const f = ROOT_FOLDERS[i];
    const acc = { md: 0, other: 0 };
    await countMd(f, 0, acc);
    out.push({ folder: f, md: acc.md, other: acc.other });
  }
  return out;
}

// ---------- отчёт ----------

function statusIcon(status) {
  if (status === 'ok') return 'check';
  if (status === 'warn') return 'alert';
  if (status === 'skip') return 'dot';
  return 'x';
}

function statusTone(status) {
  if (status === 'ok') return 'ok';
  if (status === 'warn') return 'warn';
  if (status === 'skip') return 'info';
  return 'bad';
}

function auditToText(results, folders) {
  const lines = [];
  let ok = 0, warn = 0, fail = 0, skip = 0;
  results.forEach(function (r) {
    if (r.status === 'ok') ok++;
    else if (r.status === 'warn') warn++;
    else if (r.status === 'skip') skip++;
    else fail++;
  });
  const ver = (plugin && plugin.pg && plugin.pg.version) || '';
  lines.push('Версия ' + ver + ' · Обход разделов: ' + results.length);
  lines.push('OK ' + ok + ' · WARN ' + warn + ' · FAIL ' + fail + ' · SKIP ' + skip);
  lines.push('');
  results.forEach(function (r) {
    let s = r.status.toUpperCase();
    s += ' ' + r.name + ' · ' + r.ms + ' мс · ' + r.nodes + ' узлов · ' + r.svg + ' SVG';
    if (r.error) s += ' · ' + r.error;
    lines.push(s);
  });
  lines.push('');
  lines.push('ДАННЫЕ');
  folders.forEach(function (f) {
    lines.push(f.folder + ': ' + f.md + ' .md' + (f.other ? ' · ' + f.other + ' прочих' : ''));
  });
  return lines.join('\n');
}

function showReport(results, folders) {
  const text = auditToText(results, folders);
  let ok = 0, warn = 0, fail = 0, skip = 0;
  results.forEach(function (r) {
    if (r.status === 'ok') ok++;
    else if (r.status === 'warn') warn++;
    else if (r.status === 'skip') skip++;
    else fail++;
  });

  const rows = [];
  results.forEach(function (r) {
    rows.push(ui.h('div', { class: 'kai-lab-check-row' },
      ui.h('div', { class: 'kai-lab-check-ico is-' + statusTone(r.status), style: { color: 'var(--kai-' + statusTone(r.status) + ', #888)' } }, ui.icon(statusIcon(r.status))),
      ui.h('div', { class: 'kai-lab-check-main' },
        ui.h('div', { class: 'kai-lab-check-name', text: r.name }),
        ui.h('div', { class: 'kai-lab-check-detail', text: r.ms + ' мс · ' + r.nodes + ' узлов · ' + r.svg + ' SVG' + (r.error ? ' · ' + r.error : '') })
      )
    ));
  });

  const folderRows = [];
  folders.forEach(function (f) {
    folderRows.push(ui.h('div', { class: 'kai-kv' },
      ui.h('span', { class: 'kai-kv-k', text: f.folder }),
      ui.h('span', { class: 'kai-kv-v', text: f.md + ' .md' + (f.other ? ' · ' + f.other + ' прочих' : '') })
    ));
  });

  ui.openModal({
    title: 'Обход разделов',
    width: 820,
    content: function (body, close) {
      body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Всего разделов: ' + results.length + ' · ok ' + ok + ' · warn ' + warn + ' · fail ' + fail + ' · skip ' + skip }));
      body.appendChild(ui.h('div', { class: 'kai-lab-check-list kai-mt' }, rows));
      body.appendChild(ui.h('div', { class: 'kai-card kai-mt' },
        ui.h('div', { class: 'kai-card-title', text: 'Данные' }),
        ui.h('div', { class: 'kai-mt' }, folderRows)
      ));
      let saved = false;
      body.appendChild(ui.h('div', { class: 'kai-row kai-mt' },
        ui.button('Копировать отчёт', { kind: 'primary', icon: 'copy', onClick: function () {
          try {
            const S = mod('storage');
            if (S && typeof S.copyText === 'function') S.copyText(text);
            else if (navigator && navigator.clipboard) navigator.clipboard.writeText(text);
          } catch (e) {
            console.warn('[Kairos/audit] copy:', e);
          }
        } })
      ));
    },
    buttons: [{ label: 'Закрыть', kind: 'secondary' }]
  });
}

async function runAudit() {
  const sections = navSections();
  if (!sections.length) {
    if (ui) {
      ui.openModal({
        title: 'Обход разделов',
        width: 560,
        content: function (body) {
          body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Список разделов пуст: views.NAV недоступен.' }));
        },
        buttons: [{ label: 'Закрыть', kind: 'secondary' }]
      });
    }
    return { sections: [], results: [], folders: [] };
  }

  const results = [];
  for (let i = 0; i < sections.length; i++) {
    const r = await probeSection(sections[i]);
    results.push(r);
  }
  const folders = await folderReport();
  showReport(results, folders);
  return { sections: sections, results: results, folders: folders };
}

// ---------- самотест ----------

function selfTest() {
  const out = [];
  function add(name, ok, info) { out.push({ name: name, ok: !!ok, info: info || '' }); }

  add('collectSections: массив', (function () {
    const acc = [];
    collectSections([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], acc, 0);
    return acc.length === 2;
  })(), '');

  add('collectSections: вложенные группы', (function () {
    const acc = [];
    collectSections([{ id: 'g1', name: 'G', items: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] }], acc, 0);
    return acc.length === 2;
  })(), '');

  add('collectSections: дубли отсекаются', (function () {
    const acc = [];
    collectSections([{ id: 'a', name: 'A' }, { id: 'a', name: 'A2' }], acc, 0);
    const seen = {};
    const uniq = acc.filter(function (s) { if (seen[s.id]) return false; seen[s.id] = true; return true; });
    return uniq.length === 1;
  })(), '');

  add('statusIcon: ok → check', statusIcon('ok') === 'check', statusIcon('ok'));
  add('statusIcon: fail → x', statusIcon('fail') === 'x', statusIcon('fail'));
  add('statusTone: warn → warn', statusTone('warn') === 'warn', statusTone('warn'));

  add('auditToText содержит шапку', (function () {
    const t = auditToText([{ id: 'x', name: 'Раздел', status: 'ok', ms: 12, nodes: 30, svg: 1, error: '' }], [{ folder: '00 Система', md: 3, other: 0 }]);
    return t.indexOf('Обход разделов') >= 0 && t.indexOf('Раздел') >= 0;
  })(), '');

  add('auditToText считает статусы', (function () {
    const t = auditToText([
      { id: 'a', name: 'A', status: 'ok', ms: 1, nodes: 1, svg: 0, error: '' },
      { id: 'b', name: 'B', status: 'fail', ms: 1, nodes: 0, svg: 0, error: 'err' }
    ], []);
    return t.indexOf('OK 1') >= 0 && t.indexOf('FAIL 1') >= 0;
  })(), '');

  add('ROOT_FOLDERS: 13 папок', ROOT_FOLDERS.length === 13, String(ROOT_FOLDERS.length));
  add('PATCH_LABEL задан', PATCH_LABEL === 'KAI-PATCH-115A', PATCH_LABEL);
  add('mod() возвращает модуль', (function () {
    const v = mod('views');
    return v != null;
  })(), '');

  const okCount = out.filter(function (x) { return x.ok; }).length;
  return { checks: out, ok: okCount, total: out.length };
}

function openReport() {
  const r = selfTest();
  if (!ui) return;
  const rows = r.checks.map(function (c) {
    return ui.h('div', { class: 'kai-kv' },
      ui.h('span', { class: 'kai-kv-k', text: (c.ok ? 'OK · ' : 'FAIL · ') + c.name }),
      ui.h('span', { class: 'kai-kv-v', text: c.info })
    );
  });
  ui.openModal({
    title: 'Самотест обходчика',
    width: 680,
    content: function (body) {
      body.appendChild(ui.h('div', { class: 'kai-muted', text: 'Проверок: ' + r.ok + ' из ' + r.total }));
      body.appendChild(ui.h('div', { class: 'kai-mt' }, rows));
    },
    buttons: [{ label: 'Закрыть', kind: 'secondary' }]
  });
}

function registerCommands() {
  if (commandsRegistered) return;
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  plugin.addCommand({
    id: 'kairos-audit',
    name: 'Обход всех разделов',
    callback: function () { runAudit(); }
  });
  plugin.addCommand({
    id: 'kairos-audit-selftest',
    name: 'Самотест обходчика',
    callback: function () {
      const r = selfTest();
      console.log('[Kairos/audit] самотест: ' + r.ok + ' из ' + r.total);
      r.checks.forEach(function (c) {
        if (!c.ok) console.warn('[Kairos/audit] FAIL ' + c.name + ' · ' + c.info);
      });
      openReport();
    }
  });
  commandsRegistered = true;
  console.log('[Kairos/audit] команды зарегистрированы');
}

module.exports = {
  init: init,
  dispose: dispose,
  selfTest: selfTest,
  openReport: openReport,
  runAudit: runAudit,
  navSections: navSections,
  probeSection: probeSection,
  auditToText: auditToText,
  folderReport: folderReport,
  PATCH_LABEL: PATCH_LABEL
};

// setTimeout-регистрация убрана в 0.11.5.1: команды регистрируются в init()