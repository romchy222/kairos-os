'use strict';
// Kairos OS · dev.js · режим разработки. Включается, только если рядом лежит файл «.dev».
//  • следит за файлами плагина и перезагружает его при изменении (без перезапуска Obsidian);
//  • пишет dev-report.txt: журнал загрузки модулей, ошибки консоли, итоги самопроверок;
//  • самопроверки всех модулей запускаются, когда появляется файл «.dev-selftest» (он удаляется).

const fs = require('fs');
const path = require('path');

const REPORT = 'dev-report.txt';
const TRIGGER = '.dev-selftest';
const CMD = '.dev-cmd.js';
const CMD_OUT = 'dev-cmd-out.txt';
const IGNORE = new Set([REPORT, TRIGGER, CMD, CMD_OUT, 'data.json', '.dev']);
const SELFTEST_TIMEOUT_MS = 20000;

let host = null;
let absDir = '';
let watcher = null;
let reloadTimer = null;
let reloading = false;
const errors = [];
const restore = [];
let selftestText = '';

function stamp() { return new Date().toISOString().slice(11, 19); }
function msgOf(e) { return e && e.stack ? e.stack : (e && e.message ? e.message : String(e)); }

function pushErr(kind, args) {
  const parts = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    parts.push(a instanceof Error ? msgOf(a) : (typeof a === 'object' ? safeJson(a) : String(a)));
  }
  errors.push(stamp() + ' [' + kind + '] ' + parts.join(' '));
  if (errors.length > 400) errors.shift();
  scheduleWrite();
}

function safeJson(v) {
  try { const s = JSON.stringify(v); return s && s.length > 600 ? s.slice(0, 600) + '…' : String(s); }
  catch (e) { return String(v); }
}

function captureConsole() {
  ['error', 'warn'].forEach(function (k) {
    const orig = console[k];
    console[k] = function () {
      try { pushErr(k, arguments); } catch (e) {}
      return orig.apply(console, arguments);
    };
    restore.push(function () { console[k] = orig; });
  });
  const onErr = function (ev) { pushErr('window.error', [ev && (ev.error || ev.message)]); };
  const onRej = function (ev) { pushErr('unhandledrejection', [ev && ev.reason]); };
  window.addEventListener('error', onErr);
  window.addEventListener('unhandledrejection', onRej);
  restore.push(function () {
    window.removeEventListener('error', onErr);
    window.removeEventListener('unhandledrejection', onRej);
  });
}

let writeTimer = null;
function scheduleWrite() {
  if (writeTimer) return;
  writeTimer = setTimeout(function () { writeTimer = null; writeReport(); }, 400);
}

function writeReport() {
  if (!absDir) return;
  const lines = [];
  lines.push('Kairos OS dev-report · ' + new Date().toISOString());
  try { lines.push(host && host.logText ? host.logText() : '(нет журнала)'); } catch (e) { lines.push('logText: ' + msgOf(e)); }
  lines.push('');
  lines.push('=== Ошибки и предупреждения консоли (' + errors.length + ') ===');
  errors.forEach(function (x) { lines.push(x); });
  if (selftestText) { lines.push(''); lines.push(selftestText); }
  try { fs.writeFileSync(path.join(absDir, REPORT), lines.join('\n'), 'utf8'); } catch (e) {}
}

/* ---------- самопроверки ---------- */

function findChecks(r) {
  if (Array.isArray(r)) return r;
  if (r && typeof r === 'object') {
    const keys = ['checks', 'results', 'items', 'tests', 'list'];
    for (let i = 0; i < keys.length; i++) if (Array.isArray(r[keys[i]])) return r[keys[i]];
  }
  return null;
}

function passed(c) {
  if (!c) return false;
  if (typeof c.ok === 'boolean') return c.ok;
  if (typeof c.status === 'string') return c.status.toLowerCase() === 'ok';
  if (typeof c.pass === 'boolean') return c.pass;
  return false;
}

function withTimeout(p, ms) {
  return new Promise(function (resolve, reject) {
    const t = setTimeout(function () { reject(new Error('нет ответа за ' + ms / 1000 + ' с')); }, ms);
    Promise.resolve(p).then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
  });
}

async function runSelftests() {
  const pg = host && host.pg;
  if (!pg) return;
  const out = ['=== Самопроверки модулей · ' + new Date().toISOString() + ' ==='];
  let totalOk = 0, totalFail = 0;
  for (const name of pg.loaded) {
    const ex = pg.modules.get(name);
    if (!ex) continue;
    const fn = typeof ex.selfTest === 'function' ? ex.selfTest : (typeof ex.runSelftest === 'function' ? ex.runSelftest : null);
    if (!fn) continue;
    let r;
    try { r = await withTimeout(fn.call(ex, host), SELFTEST_TIMEOUT_MS); }
    catch (e) { out.push('[' + name + '] ИСКЛЮЧЕНИЕ: ' + msgOf(e)); totalFail++; continue; }
    const checks = findChecks(r);
    if (!checks) {
      const txt = typeof r === 'string' ? r : (r && typeof r.text === 'string' ? r.text : safeJson(r));
      out.push('[' + name + '] (без списка проверок) ' + String(txt).slice(0, 800));
      continue;
    }
    const fails = checks.filter(function (c) { return !passed(c); });
    totalOk += checks.length - fails.length;
    totalFail += fails.length;
    out.push('[' + name + '] ' + (checks.length - fails.length) + ' из ' + checks.length);
    fails.forEach(function (c) {
      const info = c ? (c.info !== undefined ? c.info : c.detail) : '';
      out.push('    FAIL ' + (c && c.name ? c.name : '?') + (info ? ' · ' + info : ''));
    });
  }
  out.push('ИТОГО: OK ' + totalOk + ' · FAIL ' + totalFail);
  // Самопроверки часто открывают окна с отчётом — закрываем их, чтобы не мешали.
  try { document.querySelectorAll('.kai-modal-overlay').forEach(function (n) { n.remove(); }); } catch (e) {}
  try { document.querySelectorAll('.modal-container').forEach(function (n) { n.remove(); }); } catch (e) {}
  selftestText = out.join('\n');
  writeReport();
}

/* ---------- автоперезагрузка ---------- */

function reloadPlugin() {
  if (reloading || !host) return;
  reloading = true;
  const app = host.app;
  const id = host.manifest.id;
  console.log('[Kairos dev] перезагрузка плагина');
  Promise.resolve()
    .then(function () { return app.plugins.disablePlugin(id); })
    .then(function () { return app.plugins.enablePlugin(id); })
    .catch(function (e) { console.error('[Kairos dev] перезагрузка не удалась', e); })
    .then(function () { reloading = false; });
}

// Выполнить .dev-cmd.js: тело async-функции (app, plugin, h), результат → dev-cmd-out.txt.
let cmdBusy = false;
async function runCmd() {
  const fp = path.join(absDir, CMD);
  if (cmdBusy || !fs.existsSync(fp)) return;
  cmdBusy = true;
  let out;
  try {
    const code = fs.readFileSync(fp, 'utf8');
    fs.unlinkSync(fp);
    const helpers = {
      sleep: function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); },
      text: function (sel) { const n = document.querySelector(sel); return n ? n.innerText : null; },
      click: function (sel, txt) {
        const list = Array.from(document.querySelectorAll(sel));
        const n = txt ? list.find(function (x) { return (x.innerText || x.textContent || '').trim().indexOf(txt) >= 0; }) : list[0];
        if (!n) return false; n.click(); return true;
      }
    };
    const fn = new Function('app', 'plugin', 'h', 'return (async function () {\n' + code + '\n})();');
    const r = await withTimeout(fn(host.app, host, helpers), 240000);
    out = typeof r === 'string' ? r : safeJsonFull(r);
  } catch (e) { out = 'ОШИБКА: ' + msgOf(e); }
  try { fs.writeFileSync(path.join(absDir, CMD_OUT), String(out), 'utf8'); } catch (e) {}
  cmdBusy = false;
}

function safeJsonFull(v) {
  try { return JSON.stringify(v, null, 2); } catch (e) { return String(v); }
}

function onFsEvent(evt, file) {
  const f = String(file || '').replace(/\\/g, '/');
  const base = f.split('/').pop();
  if (base === CMD) { setTimeout(runCmd, 100); return; }
  if (base === TRIGGER) {
    try { if (fs.existsSync(path.join(absDir, TRIGGER))) { fs.unlinkSync(path.join(absDir, TRIGGER)); runSelftests(); } } catch (e) {}
    return;
  }
  if (IGNORE.has(base) || /\.bak|~$|\.tmp$/.test(base)) return;
  if (!/\.(js|css|json)$/.test(base)) return;
  if (reloadTimer) clearTimeout(reloadTimer);
  reloadTimer = setTimeout(reloadPlugin, 600);
}

async function start(plugin) {
  host = plugin;
  const adapter = plugin.app.vault.adapter;
  const base = typeof adapter.getBasePath === 'function' ? adapter.getBasePath() : '';
  absDir = path.join(base, plugin.manifest.dir || (plugin.app.vault.configDir + '/plugins/' + plugin.manifest.id));
  captureConsole();
  try { watcher = fs.watch(absDir, { recursive: true }, onFsEvent); }
  catch (e) { console.error('[Kairos dev] fs.watch', e); }
}

function ready() {
  writeReport();
  // Если файл-триггер положили, пока плагин перезагружался, — запускаем проверки сейчас.
  setTimeout(function () {
    try { if (fs.existsSync(path.join(absDir, TRIGGER))) { fs.unlinkSync(path.join(absDir, TRIGGER)); runSelftests(); } } catch (e) {}
  }, 2500);
}

function stop() {
  try { if (watcher) watcher.close(); } catch (e) {}
  watcher = null;
  if (reloadTimer) clearTimeout(reloadTimer);
  writeReport();
  while (restore.length) { try { restore.pop()(); } catch (e) {} }
  host = null;
}

module.exports = { start: start, ready: ready, stop: stop, runSelftests: runSelftests };
