'use strict';
// Kairos OS · compat.js · проверка совместимости (отчёт можно скопировать).
const MIN_APP = '1.5.0';
const ROOTS = ['00 Система', '10 Цели', '20 Дни', '30 Журналы', '40 Тело', '50 Тренировки', '55 Питание', '58 Здоровье', '60 Финансы', '70 Знания', '80 Словари', '85 Люди', '90 Архив'];
function resolveM(plugin) {
  const m = plugin && plugin.pg && plugin.pg.modules;
  if (!m) return {};
  if (typeof m.get === 'function' && typeof m.forEach === 'function') {
    const o = {};
    m.forEach(function (v, k) { o[k] = v; });
    return o;
  }
  return m;
}
function msgOf(e) { return e && e.message ? e.message : String(e); }
function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}
function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
  }
  return Promise.resolve(fallbackCopy(text));
}
async function runChecks(plugin) {
  const M = resolveM(plugin);
  const pg = plugin.pg || { failed: [], loaded: [] };
  const adapter = plugin.app.vault.adapter;
  const checks = [];
  const notes = [];
  const guard = async function (name, fn) {
    try {
      const r = await fn();
      checks.push({ name: name, ok: !!r.ok, detail: r.detail || '' });
    } catch (e) {
      checks.push({ name: name, ok: false, detail: 'исключение: ' + msgOf(e) });
    }
  };
  await guard('Версия Obsidian не ниже ' + MIN_APP, async function () {
    const v = obsidian.apiVersion;
    return { ok: M.core.compareVersions(v, MIN_APP) >= 0, detail: 'API ' + v };
  });
  await guard('Версия плагина прочитана из manifest.json', async function () {
    const v = plugin.manifest && plugin.manifest.version;
    return { ok: !!v && v === pg.version && /^\d+\.\d+\.\d+$/.test(v), detail: 'версия ' + v };
  });
  await guard('Ни один модуль не упал при загрузке', async function () {
    return { ok: pg.failed.length === 0, detail: 'ошибок: ' + pg.failed.length + (pg.failed.length ? ' (' + pg.failed.map(function (f) { return f.name; }).join(', ') + ')' : '') };
  });
  await guard('Загружены все модули списка', async function () {
    const total = Object.keys(M).length;
    return { ok: total > 0 && pg.loaded.length === total, detail: 'запущено ' + pg.loaded.length + ' из ' + total + ' (' + pg.loaded.join(', ') + ')' };
  });
  await guard('Самотест ядра (core)', async function () {
    const r = M.core.selfTest();
    const passed = r.filter(function (x) { return x.ok; }).length;
    const bad = r.filter(function (x) { return !x.ok; }).map(function (x) { return x.name; });
    return { ok: passed === r.length && r.length === 10, detail: passed + ' из ' + r.length + (bad.length ? '; не прошли: ' + bad.join('; ') : '') };
  });
  await guard('Файловый API хранилища (запись, чтение, удаление)', async function () {
    const names = ['read', 'write', 'exists', 'mkdir', 'list', 'remove'];
    const missing = names.filter(function (n) { return typeof adapter[n] !== 'function'; });
    if (missing.length) return { ok: false, detail: 'нет методов: ' + missing.join(', ') };
    const p = '00 Система/Кэш/Тест-совместимость.txt';
    const stamp = 'ok ' + Date.now();
    let same = false;
    try {
      await adapter.write(p, stamp);
      same = (await adapter.read(p)) === stamp;
    } finally {
      try { if (await adapter.exists(p)) await adapter.remove(p); } catch (e) { /* пробный файл уже удалён */ }
    }
    return { ok: same, detail: 'пробный файл записан, прочитан и удалён' };
  });
  await guard('Интерфейсный API Obsidian', async function () {
    const need = ['ItemView', 'Modal', 'Notice', 'Plugin'];
    const missing = need.filter(function (n) { return typeof obsidian[n] !== 'function'; });
    const ws = plugin.app.workspace;
    const wsOk = typeof ws.getLeavesOfType === 'function' && typeof ws.getLeaf === 'function' && typeof ws.revealLeaf === 'function';
    return { ok: missing.length === 0 && wsOk && !!obsidian.Platform, detail: missing.length ? 'нет: ' + missing.join(', ') : 'ItemView, Modal, Notice, Plugin, workspace' };
  });
  await guard('Только ПК (настольное приложение)', async function () {
    const desktop = !!(obsidian.Platform && obsidian.Platform.isDesktopApp);
    return { ok: desktop, detail: desktop ? 'настольное приложение' : 'мобильное приложение, не поддерживается' };
  });
  await guard('Папки хранилища на месте (13 корневых)', async function () {
    let found = 0;
    const lost = [];
    for (const r of ROOTS) {
      if (await adapter.exists(r)) found++; else lost.push(r);
    }
    return { ok: found === ROOTS.length, detail: 'найдено ' + found + ' из ' + ROOTS.length + (lost.length ? '; нет: ' + lost.join(', ') : '') };
  });
  await guard('Навигация собрана (4 группы, 16 разделов)', async function () {
    const nav = M.views.NAV;
    const groups = nav.length;
    let items = 0;
    nav.forEach(function (g) { items += g.items.length; });
    return { ok: groups === 4 && items === 16, detail: 'групп: ' + groups + ', разделов: ' + items };
  });
  await guard('Стили загружены (токены дизайна)', async function () {
    const probe = document.createElement('div');
    probe.className = 'kai-root';
    document.body.appendChild(probe);
    let bg = '', rgb = '';
    try {
      const cs = getComputedStyle(probe);
      bg = cs.getPropertyValue('--kai-bg-0').trim();
      rgb = cs.getPropertyValue('--kai-accent-rgb').trim();
    } finally {
      probe.remove();
    }
    return { ok: !!bg && !!rgb, detail: 'фон ' + (bg || 'нет') + ', акцент rgb ' + (rgb || 'нет') };
  });
  try {
    const vm = plugin.app.vault.getConfig ? plugin.app.vault.getConfig('defaultViewMode') : null;
    notes.push('Режим заметок по умолчанию: ' + (vm === 'preview' ? 'просмотр' : 'правка'));
  } catch (e) { notes.push('Режим заметок по умолчанию определить не удалось'); }
  try {
    const bl = plugin.app.internalPlugins && plugin.app.internalPlugins.plugins && plugin.app.internalPlugins.plugins.backlink;
    notes.push('Core-плагин «Обратные ссылки»: ' + (bl && bl.enabled ? 'включён' : 'выключен (до шага 10 это ожидаемо)'));
  } catch (e) { notes.push('Core-плагин «Обратные ссылки»: состояние определить не удалось'); }
  notes.push('Тема Obsidian: ' + (document.body.classList.contains('theme-dark') ? 'тёмная' : 'не тёмная (в Kairos используется своя тема, это не влияет)'));
  return { checks: checks, notes: notes };
}
function formatReport(plugin, res) {
  const pg = plugin.pg || {};
  const lines = [];
  lines.push('Kairos OS — проверка совместимости');
  lines.push('Дата: ' + new Date().toLocaleString('ru-RU'));
  lines.push('Плагин: ' + pg.version + ' (из manifest.json)');
  lines.push('Obsidian API: ' + obsidian.apiVersion);
  lines.push('');
  res.checks.forEach(function (c, i) {
    lines.push((c.ok ? '[OK]     ' : '[ОШИБКА] ') + (i + 1) + '. ' + c.name + (c.detail ? ' — ' + c.detail : ''));
  });
  const passed = res.checks.filter(function (c) { return c.ok; }).length;
  lines.push('');
  lines.push('Пройдено проверок: ' + passed + ' из ' + res.checks.length);
  if (res.notes.length) {
    lines.push('');
    lines.push('Замечания (в счёт не входят):');
    res.notes.forEach(function (n) { lines.push('  • ' + n); });
  }
  return lines.join('\n');
}
async function showReport(plugin) {
  const M = resolveM(plugin);
  const ui = M.ui;
  const res = await runChecks(plugin);
  const text = formatReport(plugin, res);
  if (!ui) { new obsidian.Notice(text, 15000); return text; }
  ui.openModal({
    title: 'Проверка совместимости',
    width: 760,
    content: function (body) { body.appendChild(ui.h('pre', { class: 'kai-report', text: text })); },
    buttons: [
      { label: 'Копировать отчёт', icon: 'copy', kind: 'primary', onClick: function () { copyText(text).then(function () { new obsidian.Notice('Отчёт скопирован'); }); } },
      { label: 'Закрыть' }
    ]
  });
  return text;
}
function init(plugin) {
  plugin.addCommand({ id: 'compat-check', name: 'Проверка совместимости', callback: function () { showReport(plugin); } });
}
function dispose() {}
module.exports = { init: init, dispose: dispose, runChecks: runChecks, formatReport: formatReport, showReport: showReport, copyText: copyText };