/* Kairos OS · валюта хранилища
   KAI-PATCH-120C
*/

'use strict';

const PATCH_LABEL = 'KAI-PATCH-120C';
const SETTINGS_KEY = 'currency';
const CUSTOM_MAX = 4;
const SAMPLE_KOPECKS = [100000, 123456, -500];

const CURRENCIES = [
  { code: 'RUB', name: 'Российский рубль', symbol: '₽', before: false },
  { code: 'USD', name: 'Доллар США', symbol: '$', before: true },
  { code: 'EUR', name: 'Евро', symbol: '€', before: false },
  { code: 'KZT', name: 'Казахстанский тенге', symbol: '₸', before: false },
  { code: 'BYN', name: 'Белорусский рубль', symbol: 'Br', before: false },
  { code: 'UAH', name: 'Украинская гривна', symbol: '₴', before: false },
  { code: 'GEL', name: 'Грузинский лари', symbol: '₾', before: false },
  { code: 'AMD', name: 'Армянский драм', symbol: '֏', before: false },
  { code: 'TRY', name: 'Турецкая лира', symbol: '₺', before: true },
  { code: 'CNY', name: 'Китайский юань', symbol: '¥', before: true },
  { code: 'AED', name: 'Дирхам ОАЭ', symbol: 'د.إ', before: false },
  { code: 'CUSTOM', name: 'Своя', symbol: '', before: false }
];

const SEPARATORS = [
  { code: 'ru', name: 'Русский (1 234,56)', thousands: '\u00A0', decimal: ',' },
  { code: 'en', name: 'Английский (1,234.56)', thousands: ',', decimal: '.' },
  { code: 'eu', name: 'Европейский (1.234,56)', thousands: '.', decimal: ',' },
  { code: 'sp', name: 'Пробел и точка (1 234.56)', thousands: '\u00A0', decimal: '.' }
];

let plugin = null;
let sCurrent = null;
let commandsRegistered = false;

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

function defaultSettings() {
  return { code: 'RUB', customSymbol: '', customBefore: false, sep: 'ru' };
}

function clone(o) {
  const s = o || {};
  return {
    code: s.code || 'RUB',
    customSymbol: (s.customSymbol || '').slice(0, CUSTOM_MAX),
    customBefore: !!s.customBefore,
    sep: s.sep || 'ru'
  };
}

function findCurrency(code) {
  for (let i = 0; i < CURRENCIES.length; i++) {
    if (CURRENCIES[i].code === code) return CURRENCIES[i];
  }
  return null;
}

function findSep(code) {
  for (let i = 0; i < SEPARATORS.length; i++) {
    if (SEPARATORS[i].code === code) return SEPARATORS[i];
  }
  return SEPARATORS[0];
}

function normalize(raw) {
  const r = raw || {};
  const out = defaultSettings();
  if (typeof r.code === 'string' && findCurrency(r.code)) out.code = r.code;
  if (typeof r.customSymbol === 'string') out.customSymbol = r.customSymbol.slice(0, CUSTOM_MAX);
  out.customBefore = !!r.customBefore;
  if (typeof r.sep === 'string' && findSep(r.sep).code === r.sep) out.sep = r.sep;
  return out;
}

async function loadSettings() {
  if (sCurrent) return sCurrent;
  let raw = null;
  try {
    if (plugin && typeof plugin.loadData === 'function') {
      const d = await plugin.loadData();
      if (d && d[SETTINGS_KEY]) raw = d[SETTINGS_KEY];
    }
  } catch (e) {
    console.warn('[Kairos/currency] чтение настроек', e);
  }
  sCurrent = normalize(raw);
  return sCurrent;
}

async function saveSettings(s) {
  sCurrent = normalize(s);
  try {
    let d = {};
    if (plugin && typeof plugin.loadData === 'function') {
      d = (await plugin.loadData()) || {};
    }
    d[SETTINGS_KEY] = sCurrent;
    if (plugin && typeof plugin.saveData === 'function') await plugin.saveData(d);
  } catch (e) {
    console.warn('[Kairos/currency] сохранение настроек', e);
  }
  return sCurrent;
}

function settingsCached() {
  return sCurrent ? clone(sCurrent) : defaultSettings();
}

function symbolOf(s) {
  const st = s || settingsCached();
  if (st.code === 'CUSTOM') return st.customSymbol || '';
  const def = findCurrency(st.code);
  return def ? def.symbol : '';
}

function beforeOf(s) {
  const st = s || settingsCached();
  if (st.code === 'CUSTOM') return !!st.customBefore;
  const def = findCurrency(st.code);
  return def ? !!def.before : false;
}

function sepOf(s) {
  const st = s || settingsCached();
  return findSep(st.sep);
}

function groupDigits(n, thousands) {
  const s = String(n);
  let grouped = '';
  for (let i = 0; i < s.length; i++) {
    const rem = s.length - i;
    if (i > 0 && rem % 3 === 0) grouped += thousands;
    grouped += s[i];
  }
  return grouped;
}

function formatWith(s, kopecks) {
  const n = Number(kopecks);
  if (!isFinite(n)) return '';
  const neg = n < 0;
  const abs = Math.abs(n);
  const intV = Math.floor(abs / 100);
  const fracV = abs - intV * 100;
  const sep = sepOf(s);
  const body0 = groupDigits(intV, sep.thousands);
  let body = body0;
  if (fracV > 0) {
    body += sep.decimal + (fracV < 10 ? '0' + fracV : String(fracV));
  }
  const sym = symbolOf(s);
  const sign = neg ? '\u2212' : '';
  if (!sym) return sign + body;
  if (beforeOf(s)) return sign + sym + body;
  return sign + body + '\u00A0' + sym;
}

function format(kopecks) {
  return formatWith(settingsCached(), kopecks);
}

function previewLines(s) {
  const out = [];
  for (let i = 0; i < SAMPLE_KOPECKS.length; i++) out.push(formatWith(s, SAMPLE_KOPECKS[i]));
  return out;
}

function displayName(s) {
  const st = s || settingsCached();
  if (st.code === 'CUSTOM') {
    const sym = st.customSymbol ? st.customSymbol : '—';
    return 'Своя (' + sym + ')';
  }
  const def = findCurrency(st.code);
  if (!def) return st.code;
  return def.name + ' · ' + def.symbol;
}

function openSwitcher() {
  const ui = mod('ui');
  if (!ui) return;
  const s = clone(loadSettingsSync());
  let saveFn = null;
  ui.openModal({
    title: 'Валюта',
    width: 640,
    content: function (body, close) {
      body.appendChild(ui.h('div', { class: 'kai-hint', text: 'Выберите одну валюту для всего хранилища. Суммы не пересчитываются — меняется только отображение.' }));

      const grid = ui.h('div', { class: 'kai-currency-grid kai-mt' });

      function field(name, control) {
        grid.appendChild(ui.h('div', { class: 'kai-currency-label', text: name }));
        grid.appendChild(control);
      }

      const selCur = ui.h('select', { class: 'kai-input' });
      for (let i = 0; i < CURRENCIES.length; i++) {
        const c = CURRENCIES[i];
        const opt = ui.h('option', { text: c.name + (c.symbol ? ' · ' + c.symbol : '') });
        opt.value = c.code;
        if (c.code === s.code) opt.selected = true;
        selCur.appendChild(opt);
      }
      field('Валюта', selCur);

      const custWrap = ui.h('div', { class: 'kai-currency-hidden' });
      const customIn = ui.h('input', { class: 'kai-input' });
      customIn.type = 'text';
      customIn.maxLength = CUSTOM_MAX;
      customIn.value = s.customSymbol || '';
      customIn.placeholder = 'Например: BTC';
      custWrap.appendChild(customIn);
      field('Свой символ', custWrap);

      const posWrap = ui.h('div', { class: 'kai-currency-hidden' });
      const posSel = ui.h('select', { class: 'kai-input' });
      const optB = ui.h('option', { text: 'Перед суммой ($1 234,56)' });
      optB.value = 'before';
      const optA = ui.h('option', { text: 'После суммы (1 234,56 ₽)' });
      optA.value = 'after';
      if (s.customBefore) optB.selected = true; else optA.selected = true;
      posSel.appendChild(optB);
      posSel.appendChild(optA);
      posWrap.appendChild(posSel);
      field('Положение', posWrap);

      const sepSel = ui.h('select', { class: 'kai-input' });
      for (let i = 0; i < SEPARATORS.length; i++) {
        const sp = SEPARATORS[i];
        const opt = ui.h('option', { text: sp.name });
        opt.value = sp.code;
        if (sp.code === s.sep) opt.selected = true;
        sepSel.appendChild(opt);
      }
      field('Разделители', sepSel);

      body.appendChild(grid);

      body.appendChild(ui.h('div', { class: 'kai-field-label kai-mt', text: 'Как будет выглядеть' }));
      const preview = ui.h('div', { class: 'kai-currency-preview' });
      body.appendChild(preview);

      function currentSettings() {
        return {
          code: selCur.value,
          customSymbol: (customIn.value || '').slice(0, CUSTOM_MAX),
          customBefore: posSel.value === 'before',
          sep: sepSel.value
        };
      }

      function repaint() {
        const cur = currentSettings();
        const isCustom = cur.code === 'CUSTOM';
        custWrap.style.display = isCustom ? '' : 'none';
        posWrap.style.display = isCustom ? '' : 'none';
        ui.clear(preview);
        const lines = previewLines(cur);
        for (let i = 0; i < lines.length; i++) {
          preview.appendChild(ui.h('div', { class: 'kai-currency-preview-line', text: lines[i] }));
        }
      }

      selCur.addEventListener('change', repaint);
      customIn.addEventListener('input', repaint);
      posSel.addEventListener('change', repaint);
      sepSel.addEventListener('change', repaint);
      repaint();

      saveFn = function () {
        const cur = currentSettings();
        saveSettings(cur).then(function () {
          const V = mod('views');
          if (V && typeof V.refreshViews === 'function') V.refreshViews();
        });
        close();
      };
    },
    buttons: [
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } },
      { label: 'Отмена', kind: 'secondary' }
    ]
  });
}

function loadSettingsSync() {
  return sCurrent ? sCurrent : defaultSettings();
}

function findSectionInNAV(id) {
  const V = mod('views');
  if (!V || !V.NAV) return null;
  for (let i = 0; i < V.NAV.length; i++) {
    const items = V.NAV[i].items || [];
    for (let j = 0; j < items.length; j++) {
      if (items[j] && items[j].id === id) return items[j];
    }
  }
  return null;
}

function wrapProfile() {
  const ui = mod('ui');
  const sec = findSectionInNAV('profile');
  if (!ui || !sec || typeof sec.render !== 'function') return false;
  if (sec.__currencyWrapped) return true;
  const orig = sec.render;
  sec.render = function (body, ctx) {
    const r = orig.call(sec, body, ctx);
    try {
      const u = (ctx && ctx.ui) ? ctx.ui : ui;
      const s = settingsCached();
      const card = u.h('div', { class: 'kai-card kai-mt' });
      card.appendChild(u.h('div', { class: 'kai-card-head', text: 'Валюта' }));
      card.appendChild(u.h('div', { class: 'kai-hint', text: 'Сейчас: ' + displayName(s) }));
      const sample = previewLines(s).join('   ');
      if (sample) card.appendChild(u.h('div', { class: 'kai-currency-sample', text: sample }));
      const row = u.h('div', { class: 'kai-row kai-mt' });
      row.appendChild(u.button('Изменить валюту', {
        kind: 'secondary',
        icon: 'wallet',
        onClick: function () { openSwitcher(); }
      }));
      card.appendChild(row);
      body.appendChild(card);
    } catch (e) {
      console.warn('[Kairos/currency] оформление Профиля', e);
    }
    return r;
  };
  sec.__currencyWrapped = true;
  return true;
}

function wrapFinance() {
  const ui = mod('ui');
  const sec = findSectionInNAV('finance');
  if (!ui || !sec || typeof sec.render !== 'function') return false;
  if (sec.__currencyWrapped) return true;
  const orig = sec.render;
  sec.render = function (body, ctx) {
    const r = orig.call(sec, body, ctx);
    try {
      const u = (ctx && ctx.ui) ? ctx.ui : ui;
      const s = settingsCached();
      const row = u.h('div', { class: 'kai-row kai-mb' });
      const sym = symbolOf(s);
      const label = 'Валюта: ' + (sym ? sym + ' · ' : '') + (s.code === 'CUSTOM' ? 'Своя' : s.code);
      row.appendChild(u.h('span', { class: 'kai-chip', text: label }));
      row.appendChild(u.button('Изменить', {
        kind: 'ghost',
        icon: 'wallet',
        small: true,
        onClick: function () { openSwitcher(); }
      }));
      if (body.firstChild) body.insertBefore(row, body.firstChild);
      else body.appendChild(row);
    } catch (e) {
      console.warn('[Kairos/currency] оформление Финансов', e);
    }
    return r;
  };
  sec.__currencyWrapped = true;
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
  console.log('[Kairos/currency] ' + line);
}

function registerCommands() {
  if (commandsRegistered) return;
  if (!plugin || typeof plugin.addCommand !== 'function') return;
  const add = function (id, name, fn) {
    try {
      plugin.addCommand({ id: id, name: name, callback: fn });
    } catch (e) {
      console.warn('[Kairos/currency] команда ' + id, e);
    }
  };
  add('kairos-currency', 'Валюта', function () { openSwitcher(); });
  add('kairos-currency-selftest', 'Самотест валюты', function () { openReport(); });
  commandsRegistered = true;
}

function init(p) {
  plugin = p;
  sCurrent = null;
  commandsRegistered = false;
  wrapProfile();
  wrapFinance();
  registerCommands();
  loadSettings().then(function (s) {
    const d = defaultSettings();
    const differs = (s.code !== d.code || s.customSymbol !== d.customSymbol || !!s.customBefore !== !!d.customBefore || s.sep !== d.sep);
    if (differs) {
      const V = mod('views');
      if (V && typeof V.refreshViews === 'function') V.refreshViews();
    }
  }).catch(function () { });
}

function dispose() {
  plugin = null;
  sCurrent = null;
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
  const eq = function (name, got, want) {
    const same = String(got) === String(want);
    list.push({
      status: same ? 'ok' : 'fail',
      name: name,
      detail: same ? String(got) : ('получено ' + got + ' · ожидалось ' + want)
    });
  };
  const ok = function (name, cond, detail) {
    list.push({ status: cond ? 'ok' : 'fail', name: name, detail: detail || '' });
  };

  eq('PATCH_LABEL', PATCH_LABEL, 'KAI-PATCH-120C');
  eq('CURRENCIES: 12', CURRENCIES.length, 12);
  eq('SEPARATORS: 4', SEPARATORS.length, 4);
  eq('CUSTOM_MAX = 4', CUSTOM_MAX, 4);
  eq('SAMPLE_KOPECKS: 3', SAMPLE_KOPECKS.length, 3);

  const rub = findCurrency('RUB');
  ok('RUB найден', !!rub);
  eq('RUB: символ', rub ? rub.symbol : '', '₽');
  eq('RUB: после суммы', rub ? rub.before : null, false);

  const usd = findCurrency('USD');
  ok('USD найден', !!usd);
  eq('USD: символ', usd ? usd.symbol : '', '$');
  eq('USD: перед суммой', usd ? usd.before : null, true);

  const eur = findCurrency('EUR');
  ok('EUR найден', !!eur);
  eq('EUR: после суммы', eur ? eur.before : null, false);

  const cst = findCurrency('CUSTOM');
  ok('CUSTOM найден', !!cst);

  eq('findCurrency: нет', findCurrency('XXX'), null);
  eq('findSep: русский', findSep('ru').code, 'ru');
  eq('findSep: нет → ru', findSep('zzz').code, 'ru');

  const d = defaultSettings();
  eq('defaultSettings: code', d.code, 'RUB');
  eq('defaultSettings: sep', d.sep, 'ru');
  eq('defaultSettings: customSymbol', d.customSymbol, '');
  eq('defaultSettings: customBefore', d.customBefore, false);

  eq('groupDigits: 5', groupDigits(5, '\u00A0'), '5');
  eq('groupDigits: 1234', groupDigits(1234, '\u00A0'), '1\u00A0234');
  eq('groupDigits: 1234567', groupDigits(1234567, '\u00A0'), '1\u00A0234\u00A0567');
  eq('groupDigits: 0', groupDigits(0, '\u00A0'), '0');

  eq('format default 100000', formatWith(d, 100000), '1\u00A0000\u00A0₽');
  eq('format default 123456', formatWith(d, 123456), '1\u00A0234,56\u00A0₽');
  eq('format default -500', formatWith(d, -500), '\u22125\u00A0₽');
  eq('format default 0', formatWith(d, 0), '0\u00A0₽');
  eq('format default NaN', formatWith(d, 'abc'), '');

  eq('format USD+en 123456', formatWith({ code: 'USD', sep: 'en' }, 123456), '$1,234.56');
  eq('format USD+ru 123456', formatWith({ code: 'USD', sep: 'ru' }, 123456), '$1\u00A0234,56');
  eq('format EUR+ru 123456', formatWith({ code: 'EUR', sep: 'ru' }, 123456), '1\u00A0234,56\u00A0€');
  eq('format EUR+en 123456', formatWith({ code: 'EUR', sep: 'en' }, 123456), '1,234.56\u00A0€');
  eq('format TRY+ru 123456', formatWith({ code: 'TRY', sep: 'ru' }, 123456), '₺1\u00A0234,56');
  eq('format CNY+en 123456', formatWith({ code: 'CNY', sep: 'en' }, 123456), '¥1,234.56');

  eq('format CUSTOM после', formatWith({ code: 'CUSTOM', customSymbol: 'BTC', customBefore: false, sep: 'ru' }, 123456), '1\u00A0234,56\u00A0BTC');
  eq('format CUSTOM перед', formatWith({ code: 'CUSTOM', customSymbol: 'BTC', customBefore: true, sep: 'ru' }, 123456), 'BTC1\u00A0234,56');
  eq('format CUSTOM пусто', formatWith({ code: 'CUSTOM', customSymbol: '', customBefore: false, sep: 'ru' }, 123456), '1\u00A0234,56');

  eq('format EUR+eu 123456', formatWith({ code: 'EUR', sep: 'eu' }, 123456), '1.234,56\u00A0€');
  eq('format EUR+sp 123456', formatWith({ code: 'EUR', sep: 'sp' }, 123456), '1\u00A0234.56\u00A0€');

  eq('symbolOf default', symbolOf(d), '₽');
  eq('beforeOf default', beforeOf(d), false);
  eq('sepOf default thousands', sepOf(d).thousands, '\u00A0');

  eq('normalize: пусто → RUB', normalize({}).code, 'RUB');
  eq('normalize: код верный', normalize({ code: 'USD' }).code, 'USD');
  eq('normalize: плохой код → RUB', normalize({ code: 'XXX' }).code, 'RUB');
  eq('normalize: обрезка символа', normalize({ code: 'CUSTOM', customSymbol: 'ABCDE' }).customSymbol, 'ABCDE'.slice(0, CUSTOM_MAX));
  eq('normalize: sep плохой → ru', normalize({ sep: 'zzz' }).sep, 'ru');

  eq('previewLines: 3', previewLines(d).length, 3);
  ok('displayName RUB', displayName(d).indexOf('Российский') >= 0);

  return list;
}

async function openReport() {
  const ui = mod('ui');
  const version = (plugin && plugin.manifest && plugin.manifest.version) ? plugin.manifest.version : '0.12.0';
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
    title: 'Самотест валюты · ' + version,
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
          if (S && typeof S.copyText === 'function') S.copyText(txt);
          else if (typeof navigator !== 'undefined' && navigator.clipboard) navigator.clipboard.writeText(txt);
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
  openSwitcher: openSwitcher,
  format: format,
  formatWith: formatWith,
  symbolOf: symbolOf,
  beforeOf: beforeOf,
  sepOf: sepOf,
  displayName: displayName,
  previewLines: previewLines,
  groupDigits: groupDigits,
  findCurrency: findCurrency,
  findSep: findSep,
  normalize: normalize,
  defaultSettings: defaultSettings,
  loadSettings: loadSettings,
  saveSettings: saveSettings,
  settingsCached: settingsCached,
  CURRENCIES: CURRENCIES,
  SEPARATORS: SEPARATORS,
  PATCH_LABEL: PATCH_LABEL,
  CUSTOM_MAX: CUSTOM_MAX
};