'use strict';
// Kairos OS · main.js · загрузчик модулей (чистый JavaScript, без сборки).
const obsidian = require('obsidian');
const MODULES = [
  'core', 'storage', 'ui', 'compat', 'views', 'profile', 'habits', 'engine',
  'goals', 'body', 'training', 'finance', 'nutrition', 'health', 'people', 'journals',
  'knowledge', 'dictionaries', 'hq', 'journey', 'lab', 'audit', 'wellbeing', 'notify',
  'search', 'currency', 'vitals', 'routines', 'recurring', 'kitchen', 'refine', 'linked',
  'formkit', 'catalogs', 'overview', 'finstyle', 'badges', 'profileview', 'settings', 'graph',
  'quick', 'demo', 'onboarding', 'weekly'
];
const VERSION = '0.13.2';
const BUNDLED = {};
/*__KAIROS_MODULES__*/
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
module.exports = class KairosPlugin extends obsidian.Plugin {
  async onload() {
    const adapter = this.app.vault.adapter;
    const dir = (this.manifest && this.manifest.dir) || (this.app.vault.configDir + '/plugins/kairos-os');
    const version = (this.manifest && this.manifest.version) || VERSION;
    const pg = { version: version, modules: new Map(), loaded: [], failed: [], history: [], dir: dir, order: MODULES.slice() };
    pg.log = function (text) {
      pg.history.push(new Date().toISOString().slice(11, 19) + ' ' + text);
      if (pg.history.length > 300) pg.history.shift();
    };
    this.pg = pg;
    pg.log('Загрузка Kairos OS ' + version);
    // Режим разработки: только если в папке плагина есть файл «.dev» (в продукт не попадает).
    this.__kaiDev = null;
    /*DEV-START*/
    try {
      if (await adapter.exists(dir + '/.dev') && await adapter.exists(dir + '/dev.js')) {
        const dmod = { exports: {} };
        new Function('module', 'exports', 'require', await adapter.read(dir + '/dev.js') + '\n//# sourceURL=kairos-os/dev.js')(dmod, dmod.exports, require);
        await dmod.exports.start(this);
        this.__kaiDev = dmod.exports;
        pg.log('Режим разработки включён');
      }
    } catch (e) { console.error('[Kairos OS] dev', e); }
    /*DEV-END*/
    const compiled = [];
    for (const name of MODULES) {
      try {
        const mod = { exports: {} };
        // Релизная сборка (build.py) вшивает модули в BUNDLED; при разработке они читаются из modules/.
        if (BUNDLED[name]) {
          BUNDLED[name](mod, mod.exports, obsidian);
        } else {
          /*DEV-START*/
          const code = await adapter.read(dir + '/modules/' + name + '.js');
          new Function('module', 'exports', 'obsidian', code + '\n//# sourceURL=kairos-os/modules/' + name + '.js')(mod, mod.exports, obsidian);
          /*DEV-END*/
        }
        compiled.push({ name: name, mod: mod });
        pg.modules.set(name, mod.exports);
        pg.log('Модуль ' + name + ': прочитан и скомпилирован');
      } catch (e) {
        pg.failed.push({ name: name, stage: 'чтение/компиляция', error: msgOf(e) });
        pg.log('ОШИБКА, модуль ' + name + ' (чтение/компиляция): ' + msgOf(e));
        console.error('[Kairos OS] модуль ' + name, e);
      }
    }
    for (const c of compiled) {
      try {
        const ex = c.mod.exports;
        if (ex && typeof ex.init === 'function') await ex.init(this);
        pg.loaded.push(c.name);
        pg.log('Модуль ' + c.name + ': запущен');
      } catch (e) {
        pg.failed.push({ name: c.name, stage: 'запуск (init)', error: msgOf(e) });
        pg.log('ОШИБКА, модуль ' + c.name + ' (init): ' + msgOf(e));
        console.error('[Kairos OS] init ' + c.name, e);
      }
    }
    this.addCommand({ id: 'module-log', name: 'Журнал загрузки модулей', callback: () => this.showLog() });
    this.tidyCommands();
    // Часть модулей регистрирует команды с задержкой — повторяем уборку.
    window.setTimeout(() => { try { this.tidyCommands(); } catch (e) {} }, 6000);
    if (this.__kaiDev) {
      const dev = this.__kaiDev;
      this.addCommand({ id: 'dev-selftests', name: 'Разработка: прогнать все самопроверки', callback: () => dev.runSelftests() });
      try { dev.ready(); } catch (e) { console.error('[Kairos OS] dev.ready', e); }
    }
    if (pg.failed.length) {
      new obsidian.Notice('Kairos OS: ошибок загрузки модулей: ' + pg.failed.length + '. Ctrl+P → «Журнал загрузки модулей».', 8000);
    }
}
  // Палитра команд для покупателя: без самотестов, диагностики и дублей прошлых версий.
  // В режиме разработки (файл .dev) всё остаётся.
  tidyCommands() {
    if (this.__kaiDev) return;
    const reg = this.app && this.app.commands ? this.app.commands.commands : null;
    if (!reg) return;
    const prefix = this.manifest.id + ':';
    const HIDE = /selftest|self-test|-test$|diag|zdiag|modules-report|kairos-wrapup|habits-selftest|kairos-goals-log|search-refresh|compat-check|notify-test/;
    Object.keys(reg).forEach((full) => {
      if (full.indexOf(prefix) !== 0) return;
      const id = full.slice(prefix.length);
      if (HIDE.test(id)) {
        try { this.app.commands.removeCommand(full); } catch (e) { delete reg[full]; }
        return;
      }
      const c = reg[full];
      if (c && typeof c.name === 'string') {
        c.name = c.name.replace(/^(Kairos OS: )Kairos: /, '$1').replace(/^Kairos: /, 'Kairos OS: ');
        // «Kairos OS: коды языков» → «Kairos OS: Коды языков»
        c.name = c.name.replace(/^(Kairos OS: )(\S)/, function (m, p1, ch) { return p1 + ch.toUpperCase(); });
      }
    });
    // Надстройки регистрировали одинаковые команды (по три «Коды языков») — оставляем первую.
    const seen = {};
    Object.keys(reg).forEach((full) => {
      if (full.indexOf(prefix) !== 0 || !reg[full]) return;
      const key = String(reg[full].name || '').toLowerCase();
      if (seen[key]) { try { this.app.commands.removeCommand(full); } catch (e) { delete reg[full]; } }
      else seen[key] = true;
    });
  }
  logText() {
    const pg = this.pg;
    const lines = [];
    lines.push('Kairos OS ' + pg.version);
    lines.push('Модулей в списке: ' + pg.order.length + ' · запущено: ' + pg.loaded.length + ' · ошибок: ' + pg.failed.length);
    lines.push('Запущены: ' + (pg.loaded.join(', ') || '—'));
    if (pg.failed.length) {
      lines.push('');
      lines.push('Ошибки:');
      pg.failed.forEach(function (f) { lines.push('  [' + f.name + '] ' + f.stage + ': ' + f.error); });
    }
    lines.push('');
    lines.push('Журнал:');
    pg.history.forEach(function (x) { lines.push('  ' + x); });
    return lines.join('\n');
  }
  showLog() {
    const text = this.logText();
    const ui = this.pg.modules.get('ui');
    if (ui && typeof ui.openModal === 'function' && typeof ui.h === 'function') {
      ui.openModal({
        title: 'Журнал загрузки модулей',
        width: 720,
        content: function (body) { body.appendChild(ui.h('pre', { class: 'kai-report', text: text })); },
        buttons: [
          { label: 'Копировать', icon: 'copy', kind: 'primary', onClick: function () { copyText(text).then(function () { new obsidian.Notice('Журнал скопирован'); }); } },
          { label: 'Закрыть' }
        ]
      });
      return;
    }
    const modal = new obsidian.Modal(this.app);
    modal.titleEl.setText('Журнал загрузки модулей');
    const pre = modal.contentEl.createEl('pre');
    pre.setText(text);
    modal.open();
  }
  onunload() {
    const pg = this.pg;
    if (!pg) return;
    for (let i = pg.loaded.length - 1; i >= 0; i--) {
      const name = pg.loaded[i];
      const ex = pg.modules.get(name);
      try { if (ex && typeof ex.dispose === 'function') ex.dispose(); } catch (e) { console.error('[Kairos OS] dispose ' + name, e); }
    }
    try { if (this.__kaiDev) this.__kaiDev.stop(); } catch (e) {}
    this.__kaiDev = null;
  }
};