'use strict';

/* Kairos OS · profileview · KAI-PATCH-12623V
   Базовый профиль без перестроек: дата, возраст жизни, memento mori,
   пояснения коэффициентов внутри опций селекта активности. */

var KAI_VERSION = '0.12.6.25';
var SETTINGS_KEY = 'profileview';
var DEFAULT_LIFE = 85;

var ACT = [
  { v: 1.2,   name: 'Сидячий',       hint: 'Сидячий образ жизни, тренировок нет.' },
  { v: 1.375, name: 'Небольшой',     hint: 'Тренировки 1-3 раза в неделю, в остальное время сидячая работа.' },
  { v: 1.55,  name: 'Средний',       hint: 'Тренировки 3-5 раз в неделю.' },
  { v: 1.725, name: 'Высокий',       hint: 'Тренировки 6-7 раз в неделю или тяжёлая физическая работа.' },
  { v: 1.9,   name: 'Очень высокий', hint: 'Две тренировки в день или профессиональный спорт.' }
];

var plugin = null;
var rootRef = null;
var hooked = false;
var lifeCache = null;

function pad2(n) {
  return (n < 10 ? '0' : '') + String(n);
}

function normText(s) {
  var t = String(s || '');
  var out = '';
  var prev = false;
  var i, ch, sp;
  for (i = 0; i < t.length; i++) {
    ch = t.charAt(i);
    sp = (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t' || ch === '\u00a0' || ch === '\u202f');
    if (sp) {
      if (!prev) { out = out + ' '; prev = true; }
    } else {
      out = out + ch;
      prev = false;
    }
  }
  return out.trim().toLowerCase();
}

function isDigits(s) {
  var i, ch;
  if (!s.length) { return false; }
  for (i = 0; i < s.length; i++) {
    ch = s.charAt(i);
    if (ch < '0' || ch > '9') { return false; }
  }
  return true;
}

function isoFromRu(input) {
  var s = String(input || '').trim();
  if (!s) { return ''; }
  if (s.length === 10 && s.charAt(4) === '-' && s.charAt(7) === '-') {
    if (isDigits(s.substring(0, 4)) && isDigits(s.substring(5, 7)) && isDigits(s.substring(8, 10))) {
      return s;
    }
  }
  var parts = [];
  var cur = '';
  var i, ch;
  for (i = 0; i < s.length; i++) {
    ch = s.charAt(i);
    if (ch === '.' || ch === '/' || ch === '-' || ch === ' ' || ch === '\u00a0') {
      if (cur) { parts.push(cur); cur = ''; }
    } else if (ch >= '0' && ch <= '9') {
      cur = cur + ch;
    }
  }
  if (cur) { parts.push(cur); }
  var d, m, y;
  if (parts.length === 3) {
    d = parts[0]; m = parts[1]; y = parts[2];
    if (y.length === 2) { y = '20' + y; }
    if (y.length !== 4) { return ''; }
    return y + '-' + pad2(parseInt(m, 10)) + '-' + pad2(parseInt(d, 10));
  }
  if (parts.length === 1 && parts[0].length === 8) {
    var x = parts[0];
    y = x.substring(4, 8);
    m = x.substring(2, 4);
    d = x.substring(0, 2);
    return y + '-' + m + '-' + d;
  }
  return '';
}

function todayIso() {
  var d = new Date();
  return String(d.getFullYear()) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function daysBetween(isoA, isoB) {
  var a = Date.parse(isoA + 'T00:00:00Z');
  var b = Date.parse(isoB + 'T00:00:00Z');
  if (isNaN(a) || isNaN(b)) { return 0; }
  return Math.round((b - a) / 86400000);
}

function memento(birthIso, lifeExp) {
  var res = { ok: false, percent: 0, ageYears: 0, leftYears: 0, lived: 0, total: 0 };
  var b = isoFromRu(birthIso);
  if (!b) { return res; }
  var life = parseInt(lifeExp, 10);
  if (!life || life < 1) { life = DEFAULT_LIFE; }
  var lived = daysBetween(b, todayIso());
  if (lived < 0) { return res; }
  var total = Math.round(life * 365.25);
  if (total <= 0) { return res; }
  var pct = Math.round(lived / total * 100);
  if (pct < 0) { pct = 0; }
  if (pct > 100) { pct = 100; }
  var age = Math.floor(lived / 365.25);
  var left = life - age;
  if (left < 0) { left = 0; }
  res.ok = true;
  res.percent = pct;
  res.ageYears = age;
  res.leftYears = left;
  res.lived = lived;
  res.total = total;
  return res;
}

function readNumber(s) {
  var out = '';
  var i, ch, dot = false;
  var started = false;
  for (i = 0; i < s.length; i++) {
    ch = s.charAt(i);
    if (ch >= '0' && ch <= '9') {
      out = out + ch;
      started = true;
    } else if ((ch === '.' || ch === ',') && started && !dot) {
      out = out + '.';
      dot = true;
    } else if (started) {
      break;
    }
  }
  var v = parseFloat(out);
  if (isNaN(v)) { return 0; }
  return v;
}

function findAct(v) {
  var i, best = ACT[0], diff = 999;
  for (i = 0; i < ACT.length; i++) {
    var d = Math.abs(ACT[i].v - v);
    if (d < diff) { diff = d; best = ACT[i]; }
  }
  return best;
}

function leafWith(root, needle) {
  if (!root || !root.querySelectorAll) { return null; }
  var all = root.querySelectorAll('label, div, span, p');
  var n = normText(needle);
  var i, el;
  for (i = 0; i < all.length; i++) {
    el = all[i];
    if (el.children && el.children.length > 0) { continue; }
    if (normText(el.textContent).indexOf(n) >= 0) { return el; }
  }
  return null;
}

function smallBox(leaf, tag) {
  var el = leaf;
  var i = 0;
  while (el && i < 6) {
    if (el.querySelectorAll) {
      var list = el.querySelectorAll(tag);
      if (list.length === 1) { return el; }
      if (list.length > 1) { return null; }
    }
    el = el.parentElement;
    i = i + 1;
  }
  return null;
}

var storedLife = 0;

function parseLife(data) {
  if (!data || typeof data !== 'object') { return 0; }
  var s = data[SETTINGS_KEY];
  if (!s || typeof s !== 'object') { return 0; }
  var v = parseInt(s.lifeExpectancy, 10);
  if (v && v >= 1 && v <= 130) { return v; }
  return 0;
}

// plugin.loadData() асинхронный: значение читается один раз при запуске модуля.
function loadStoredLife() {
  try {
    return Promise.resolve(plugin.loadData()).then(function (d) {
      storedLife = parseLife(d);
      lifeCache = null;
      return storedLife;
    }, function () { return 0; });
  } catch (e) { return Promise.resolve(0); }
}

function readStoredLife() {
  return storedLife;
}

function lifeValue() {
  if (lifeCache === null) {
    var v = readStoredLife();
    lifeCache = v ? v : DEFAULT_LIFE;
  }
  return lifeCache;
}

var saveQueue = Promise.resolve();

function setLifeValue(raw) {
  var n = parseInt(raw, 10);
  if (!n || n < 1) { n = DEFAULT_LIFE; }
  if (n > 130) { n = 130; }
  lifeCache = n;
  storedLife = n;
  // Читаем актуальный data.json и меняем только свой ключ, чтобы не стереть настройки других модулей.
  saveQueue = saveQueue.then(function () {
    return Promise.resolve(plugin.loadData()).then(function (d) {
      var data = (d && typeof d === 'object') ? d : {};
      var s = data[SETTINGS_KEY];
      if (!s || typeof s !== 'object') { s = {}; }
      s.lifeExpectancy = storedLife;
      data[SETTINGS_KEY] = s;
      return plugin.saveData(data);
    });
  }).catch(function (e) { console.warn('Kairos PV saveLife', e); });
  return n;
}

function fixBirthDate(root) {
  var leaf = leafWith(root, 'дата рождения');
  if (!leaf) { return 0; }
  var box = smallBox(leaf, 'input');
  if (!box) { return 0; }
  var inp = box.querySelector('input');
  if (!inp) { return 0; }
  var cur = String(inp.value || '');
  var iso = isoFromRu(cur);
  if (inp.type !== 'date') {
    try { inp.type = 'date'; } catch (e) {}
  }
  if (iso) {
    if (inp.value !== iso) { inp.value = iso; }
  } else if (cur && !iso) {
    inp.value = '';
  }
  inp.setAttribute('data-kai-pv-date', '1');
  if (!inp.__kaiPvBound) {
    inp.__kaiPvBound = true;
    inp.addEventListener('change', function () { applyAll(); });
  }
  return 1;
}

function fixDateTexts(root) {
  if (!root || !root.querySelectorAll) { return 0; }
  var all = root.querySelectorAll('div, span, p');
  var i, el, t;
  var hidden = 0;
  for (i = 0; i < all.length; i++) {
    el = all[i];
    if (el.children && el.children.length > 0) { continue; }
    t = String(el.textContent || '');
    if (t.indexOf('формат ГГГГ-ММ-ДД') >= 0) {
      el.style.display = 'none';
      el.setAttribute('data-kai-pv-err', '1');
      hidden = hidden + 1;
      continue;
    }
    if (t.indexOf('например 1990-05-15') >= 0) {
      el.textContent = 'Например, 15.05.1990.';
    }
  }
  return hidden;
}

function hideWeightGoal(root) {
  var leaf = leafWith(root, 'цель по весу');
  if (!leaf) { return 0; }
  var box = smallBox(leaf, 'select');
  if (!box) { box = leaf.parentElement; }
  if (!box) { return 0; }
  box.setAttribute('data-kai-pv-hidden', '1');
  box.style.display = 'none';
  return 1;
}

function fieldClass(root) {
  var d = root.querySelector('[data-kai-pv-date="1"]');
  if (d && d.className) { return d.className; }
  return '';
}

function addLifeField(root) {
  var existing = root.querySelector('[data-kai-pv-lefield="1"]');
  if (existing) {
    var inp0 = existing.querySelector('input');
    if (inp0) {
      if (!inp0.__kaiPvBound) { bindLifeInput(inp0); }
      if (document.activeElement !== inp0) {
        var want = String(lifeValue());
        if (inp0.value !== want) { inp0.value = want; }
      }
    }
    return 1;
  }
  var wLeaf = leafWith(root, 'цель по весу');
  if (!wLeaf) { return 0; }
  var anchor = smallBox(wLeaf, 'select');
  if (!anchor) { anchor = wLeaf.parentElement; }
  if (!anchor) { return 0; }
  var parent = anchor.parentElement;
  if (!parent) { return 0; }
  var box = document.createElement('div');
  box.setAttribute('data-kai-pv-lefield', '1');
  box.className = anchor.className || '';
  var lbl = document.createElement('div');
  lbl.className = (wLeaf && wLeaf.className) ? wLeaf.className : 'kai-field-label';
  lbl.textContent = 'До какого возраста планирую дожить';
  var inp = document.createElement('input');
  inp.type = 'number';
  inp.min = '1';
  inp.max = '130';
  inp.value = String(lifeValue());
  var cls = fieldClass(root);
  if (cls) { inp.className = cls; }
  var hint = document.createElement('div');
  hint.className = 'kai-field-hint';
  hint.textContent = 'Для шкалы Memento mori.';
  box.appendChild(lbl);
  box.appendChild(inp);
  box.appendChild(hint);
  parent.insertBefore(box, anchor);
  bindLifeInput(inp);
  return 1;
}

function onLifeInput() {
  var n = parseInt(this.value, 10);
  if (n >= 1 && n <= 130) {
    lifeCache = n;
    repaintMm();
  }
}

function onLifeChange() {
  var n = setLifeValue(this.value);
  this.value = String(n);
  repaintMm();
}

function bindLifeInput(inp) {
  inp.__kaiPvBound = true;
  inp.addEventListener('input', onLifeInput);
  inp.addEventListener('change', onLifeChange);
  inp.addEventListener('blur', onLifeChange);
}

function expandActOptions(sel) {
  var i, opt, base, num, row;
  for (i = 0; i < sel.options.length; i++) {
    opt = sel.options[i];
    if (opt.getAttribute('data-kai-pv-exp') === '1') { continue; }
    if (opt.getAttribute('data-kai-pv-base') === null) {
      opt.setAttribute('data-kai-pv-base', String(opt.textContent || ''));
    }
    base = String(opt.getAttribute('data-kai-pv-base') || '');
    num = readNumber(base);
    if (!num) { num = readNumber(String(opt.value || '')); }
    if (!num) { continue; }
    row = findAct(num);
    if (!row) { continue; }
    opt.textContent = base + ' — ' + row.hint;
    opt.setAttribute('data-kai-pv-exp', '1');
  }
}

function collapseActOptions(sel) {
  var i, opt, base;
  for (i = 0; i < sel.options.length; i++) {
    opt = sel.options[i];
    base = opt.getAttribute('data-kai-pv-base');
    if (base === null) { continue; }
    if (opt.getAttribute('data-kai-pv-exp') === '1') {
      opt.textContent = base;
      opt.removeAttribute('data-kai-pv-exp');
    }
  }
}

function wireActivity(root) {
  var leaf = leafWith(root, 'уровень активности');
  if (!leaf) { return 0; }
  var box = smallBox(leaf, 'select');
  if (!box) { return 0; }
  var sel = box.querySelector('select');
  if (!sel) { return 0; }
  sel.setAttribute('data-kai-pv-actsel', '1');
  if (!sel.__kaiPvWired) {
    sel.__kaiPvWired = true;
    sel.addEventListener('mousedown', function () { expandActOptions(sel); });
    sel.addEventListener('focus', function () { expandActOptions(sel); });
    sel.addEventListener('keydown', function () { expandActOptions(sel); });
    sel.addEventListener('change', function () {
      setTimeout(function () { collapseActOptions(sel); }, 60);
    });
    sel.addEventListener('blur', function () { collapseActOptions(sel); });
  }
  return 1;
}

function headCard(root) {
  var leaf = leafWith(root, 'профиль пользователя');
  if (!leaf) { return null; }
  var el = leaf;
  var i = 0;
  while (el && i < 7) {
    if (el.classList && el.classList.contains('kai-card')) { return el; }
    el = el.parentElement;
    i = i + 1;
  }
  return leaf.parentElement;
}

function mmSvg(life, pct) {
  var w = 600;
  var h = 34;
  var trackY = 12;
  var trackH = 10;
  var fillW = Math.round(w * pct / 100);
  var parts = [];
  parts.push('<svg class="kai-pv-mm-svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">');
  parts.push('<defs><linearGradient id="kaiPvGrad" x1="0" y1="0" x2="1" y2="0">');
  parts.push('<stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#22d3ee"/>');
  parts.push('</linearGradient></defs>');
  parts.push('<rect x="0" y="' + trackY + '" width="' + w + '" height="' + trackH + '" rx="5" fill="rgba(139,92,246,0.14)"/>');
  if (fillW > 0) {
    parts.push('<rect x="0" y="' + trackY + '" width="' + fillW + '" height="' + trackH + '" rx="5" fill="url(#kaiPvGrad)"/>');
  }
  var step = 10;
  var y, x;
  for (y = step; y < life; y = y + step) {
    x = Math.round(w * y / life);
    if (x <= 0 || x >= w) { continue; }
    parts.push('<line x1="' + x + '" y1="' + trackY + '" x2="' + x + '" y2="' + (trackY + trackH) + '" stroke="rgba(10,12,20,0.35)" stroke-width="1"/>');
  }
  var mx = fillW;
  if (mx < 4) { mx = 4; }
  if (mx > w - 4) { mx = w - 4; }
  parts.push('<circle cx="' + mx + '" cy="' + (trackY + trackH / 2) + '" r="4.5" fill="#ffffff"/>');
  parts.push('</svg>');
  return parts.join('');
}

function readBirth(root) {
  if (!root || !root.querySelector) { return ''; }
  var inp = root.querySelector('[data-kai-pv-date="1"]');
  if (!inp) { return ''; }
  return isoFromRu(inp.value);
}

function paintMm(box, root) {
  var birth = readBirth(root);
  var life = lifeValue();
  var m = memento(birth, life);
  if (!m.ok) {
    setMarkup(box, '<div class="kai-pv-mm-sub">Укажите дату рождения — появится шкала жизни.</div>');
    return;
  }
  var html = '';
  html = html + '<div class="kai-pv-mm-row">';
  html = html + '<span class="kai-pv-mm-lbl">Memento mori</span>';
  html = html + '<span class="kai-pv-mm-val">' + String(m.percent) + ' % прожито</span>';
  html = html + '</div>';
  html = html + '<div class="kai-pv-mm-track">' + mmSvg(life, m.percent) + '</div>';
  html = html + '<div class="kai-pv-mm-sub">' + String(m.ageYears) + ' лет прожито · ориентир ' + String(life) + ' лет · осталось ' + String(m.leftYears) + '</div>';
  setMarkup(box, html);
}

function mementoBlock(root) {
  var card = headCard(root);
  if (!card) { return 0; }
  var box = card.querySelector('[data-kai-pv-mm="1"]');
  if (!box) {
    box = document.createElement('div');
    box.setAttribute('data-kai-pv-mm', '1');
    box.className = 'kai-pv-mm';
    card.appendChild(box);
  }
  paintMm(box, root);
  return 1;
}

function repaintMm() {
  var root = rootRef;
  if (!root || !root.isConnected) { return; }
  try { mementoBlock(root); } catch (e) {}
}

function fallbackRoot() {
  var all = document.querySelectorAll('div');
  var i, el, t;
  for (i = 0; i < all.length; i++) {
    el = all[i];
    if (!el.clientHeight) { continue; }
    t = normText(el.textContent);
    if (t.indexOf('личные данные') >= 0 && t.indexOf('уровень активности') >= 0 && t.indexOf('резервные копии') >= 0) {
      return el;
    }
  }
  return null;
}

function applyAll() {
  var root = rootRef;
  if (!root || !root.isConnected) {
    try { root = document.querySelector('[data-kai-sec="profile"]'); } catch (e) { root = null; }
  }
  if (!root) {
    try { root = fallbackRoot(); } catch (e) { root = null; }
  }
  if (!root) { return; }
  rootRef = root;
  try { fixBirthDate(root); } catch (e) {}
  try { fixDateTexts(root); } catch (e) {}
  try { hideWeightGoal(root); } catch (e) {}
  try { addLifeField(root); } catch (e) {}
  try { wireActivity(root); } catch (e) {}
  try { mementoBlock(root); } catch (e) {}
}

function hook() {
  if (hooked) { return true; }
  var M = plugin && plugin.pg ? plugin.pg.modules : null;
  if (!M || typeof M.get !== 'function') { return false; }
  var views = M.get('views');
  if (!views || typeof views.getSection !== 'function') { return false; }
  var sec = views.getSection('profile');
  if (!sec || typeof sec.render !== 'function') { return false; }
  if (sec.__kai_hook_profileview) { hooked = true; return true; }
  var prev = sec.render;
  sec.render = function (bodyEl, ctx) {
    rootRef = bodyEl || rootRef;
    var r = prev.call(sec, bodyEl, ctx);
    setTimeout(function () { applyAll(); }, 40);
    setTimeout(function () { applyAll(); }, 180);
    setTimeout(function () { applyAll(); }, 550);
    setTimeout(function () { applyAll(); }, 1200);
    return r;
  };
  sec.__kai_hook_profileview = true;
  hooked = true;
  return true;
}

function errorGone(root) {
  if (!root || !root.querySelectorAll) { return true; }
  var all = root.querySelectorAll('div, span, p');
  var i, el, t;
  for (i = 0; i < all.length; i++) {
    el = all[i];
    if (el.children && el.children.length > 0) { continue; }
    t = String(el.textContent || '');
    if (t.indexOf('формат ГГГГ-ММ-ДД') < 0) { continue; }
    if (el.style.display !== 'none') { return false; }
  }
  return true;
}

function runChecks() {
  var out = [];
  var root = rootRef;
  if (!root || !root.isConnected) {
    try { root = document.querySelector('[data-kai-sec="profile"]'); } catch (e) { root = null; }
  }
  if (!root) {
    try { root = fallbackRoot(); } catch (e) { root = null; }
  }

  out.push({ ok: true, name: 'маркер модуля', detail: 'KAI-PATCH-12623V' });
  out.push({ ok: !!root, name: 'корень профиля найден', detail: root ? 'да' : 'нет' });

  var d = root ? root.querySelector('[data-kai-pv-date="1"]') : null;
  out.push({ ok: !!d, name: 'поле даты найдено', detail: d ? 'да' : 'нет' });
  out.push({ ok: !!d && String(d.type) === 'date', name: 'тип поля даты', detail: d ? String(d.type) : 'нет' });
  var dv = d ? String(d.value || '') : '';
  var dvOk = dv.length === 10 && dv.charAt(4) === '-' && dv.charAt(7) === '-';
  out.push({ ok: dvOk, name: 'значение даты в ISO', detail: dv || 'пусто' });
  out.push({ ok: errorGone(root), name: 'ошибка формата погашена', detail: errorGone(root) ? 'да' : 'нет' });

  var hidden = root ? root.querySelector('[data-kai-pv-hidden="1"]') : null;
  out.push({ ok: !!hidden, name: 'цель по весу скрыта', detail: hidden ? 'да' : 'нет' });

  var le = root ? root.querySelector('[data-kai-pv-lefield="1"]') : null;
  out.push({ ok: !!le, name: 'поле ожидаемого возраста', detail: le ? 'да' : 'нет' });
  var leW = 0;
  if (le) { leW = le.getBoundingClientRect().width; }
  out.push({ ok: leW > 100, name: 'ширина поля возраста', detail: String(Math.round(leW)) + ' px' });
  var leVal = 0;
  if (le) {
    var leInp = le.querySelector('input');
    if (leInp) { leVal = parseInt(leInp.value, 10) || 0; }
  }
  out.push({ ok: leVal >= 1 && leVal <= 130, name: 'значение ожидаемого возраста', detail: String(leVal) });
  out.push({ ok: leVal === lifeValue(), name: 'поле совпадает с кэшем', detail: String(leVal) + ' / ' + String(lifeValue()) });

  var keep = lifeValue();
  var probe = keep === 90 ? 91 : 90;
  setLifeValue(probe);
  var got = lifeValue();
  setLifeValue(keep);
  out.push({ ok: got === probe, name: 'запись возраста в кэш', detail: String(got) });
  out.push({ ok: lifeValue() === keep, name: 'кэш восстановлен', detail: String(lifeValue()) });

  var sel = root ? root.querySelector('[data-kai-pv-actsel="1"]') : null;
  out.push({ ok: !!sel, name: 'селект активности найден', detail: sel ? 'да' : 'нет' });
  var expCount = 0;
  var shortCount = 0;
  if (sel) {
    expandActOptions(sel);
    var i, opt;
    for (i = 0; i < sel.options.length; i++) {
      opt = sel.options[i];
      if (opt.getAttribute('data-kai-pv-exp') === '1') { expCount = expCount + 1; }
    }
    collapseActOptions(sel);
    for (i = 0; i < sel.options.length; i++) {
      opt = sel.options[i];
      if (opt.getAttribute('data-kai-pv-exp') !== '1') { shortCount = shortCount + 1; }
    }
  }
  out.push({ ok: expCount >= 4, name: 'опций с пояснением', detail: String(expCount) });
  out.push({ ok: shortCount >= 4, name: 'опций без пояснения после закрытия', detail: String(shortCount) });

  var mm = root ? root.querySelector('[data-kai-pv-mm="1"]') : null;
  out.push({ ok: !!mm, name: 'блок memento mori', detail: mm ? 'да' : 'нет' });
  var svg = mm ? mm.querySelector('svg') : null;
  out.push({ ok: !!svg, name: 'шкала жизни нарисована', detail: svg ? 'да' : 'нет' });

  var birthIso = readBirth(root || document);
  var m = memento(birthIso, DEFAULT_LIFE);
  out.push({ ok: m.ok, name: 'расчёт жизни возможен', detail: m.ok ? (String(m.percent) + ' %') : 'нет даты' });
  out.push({ ok: m.ok && m.percent >= 0 && m.percent <= 100, name: 'процент в границах', detail: String(m.percent) });

  out.push({ ok: isoFromRu('10.12.2000') === '2000-12-10', name: 'iso из 10.12.2000', detail: isoFromRu('10.12.2000') });
  out.push({ ok: isoFromRu('10/12/2000') === '2000-12-10', name: 'iso из 10/12/2000', detail: isoFromRu('10/12/2000') });
  out.push({ ok: isoFromRu('2000-12-10') === '2000-12-10', name: 'iso из ISO', detail: isoFromRu('2000-12-10') });
  out.push({ ok: isoFromRu('10122000') === '2000-12-10', name: 'iso из 10122000', detail: isoFromRu('10122000') });
  out.push({ ok: isoFromRu('') === '', name: 'iso из пустой', detail: 'ok' });
  out.push({ ok: isoFromRu('abc') === '', name: 'iso из мусора', detail: 'ok' });
  out.push({ ok: findAct(1.6).v === 1.55, name: 'ближайший вариант 1.6', detail: String(findAct(1.6).v) });
  out.push({ ok: findAct(1.75).v === 1.725, name: 'ближайший вариант 1.75', detail: String(findAct(1.75).v) });
  out.push({ ok: daysBetween('2000-01-01', '2000-01-11') === 10, name: 'дней между датами', detail: String(daysBetween('2000-01-01', '2000-01-11')) });

  var M = plugin && plugin.pg ? plugin.pg.modules : null;
  var views = M && typeof M.get === 'function' ? M.get('views') : null;
  var ui = M && typeof M.get === 'function' ? M.get('ui') : null;
  var eng = M && typeof M.get === 'function' ? M.get('engine') : null;
  out.push({ ok: !!views, name: 'views.js доступен', detail: views ? 'да' : 'нет' });
  out.push({ ok: !!ui, name: 'ui.js доступен', detail: ui ? 'да' : 'нет' });
  out.push({ ok: !!eng, name: 'engine.js доступен', detail: eng ? 'да' : 'нет' });
  out.push({ ok: true, name: 'версия модуля', detail: KAI_VERSION });

  return out;
}

function checksToText(checks) {
  var lines = [];
  lines.push('Версия ' + KAI_VERSION + ' · Проверок: ' + String(checks.length));
  var i, c, okN = 0;
  for (i = 0; i < checks.length; i++) {
    c = checks[i];
    if (c.ok) { okN = okN + 1; }
    lines.push((c.ok ? 'OK   ' : 'FAIL ') + c.name + (c.detail ? (' · ' + c.detail) : ''));
  }
  lines.push('Итог: OK ' + String(okN) + ' · FAIL ' + String(checks.length - okN));
  return lines.join('\n');
}

function copySafe(text) {
  try {
    if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text);
    }
  } catch (e) {}
}

function showReport() {
  var checks = runChecks();
  var text = checksToText(checks);
  var title = 'Kairos OS · Профиль · Версия ' + KAI_VERSION + ' · Проверок: ' + String(checks.length);
  var M = plugin && plugin.pg ? plugin.pg.modules : null;
  var ui = M && typeof M.get === 'function' ? M.get('ui') : null;
  if (ui && typeof ui.openModal === 'function') {
    ui.openModal({
      title: title,
      width: 720,
      content: function (body) {
        var pre = document.createElement('pre');
        pre.className = 'kai-report-pre';
        pre.textContent = text;
        body.appendChild(pre);
      },
      buttons: [
        { text: 'Копировать', onClick: function () { copySafe(text); } },
        { text: 'Закрыть', onClick: function () {} }
      ]
    });
    return;
  }
  alert(text);
}

function init(pl) {
  plugin = pl;
  try { loadStoredLife(); } catch (e) {}
  try {
    pl.addCommand({
      id: 'kairos-pv-selftest',
      name: 'самопроверка профиля (вид)',
      callback: function () { showReport(); }
    });
  } catch (e) {
    console.error('Kairos PV addCommand', e);
  }
  try { hook(); } catch (e) { console.error('Kairos PV hook', e); }
  var tries = 0;
  var timer = setInterval(function () {
    tries = tries + 1;
    var ok = false;
    try { ok = hook(); } catch (e) { ok = false; }
    if (ok || tries > 20) { clearInterval(timer); }
  }, 400);
  setTimeout(function () { applyAll(); }, 1200);
  setTimeout(function () { applyAll(); }, 2600);
  setTimeout(function () { applyAll(); }, 5000);
}

function dispose() {
  try {
    if (plugin && plugin.pg && plugin.pg.modules) {
      var views = plugin.pg.modules.get('views');
      if (views && typeof views.getSection === 'function') {
        var sec = views.getSection('profile');
        if (sec) { delete sec.__kai_hook_profileview; }
      }
    }
  } catch (e) {}
}

// Вставка готовой разметки (SVG-графики, иконки) без прямой записи HTML: DOMParser не выполняет скрипты,
// узлы переносятся в документ. Требование проверки плагинов каталога Obsidian.
function setMarkup(el, markup) {
  if (!el) return;
  const src = String(markup == null ? '' : markup);
  const SVG_NS = 'http://www.w3.org/2000/svg';
  let nodes;
  if (el.namespaceURI === SVG_NS) {
    // Содержимое для <svg> (path, circle…) разбираем как SVG, иначе узлы станут HTML-элементами и не отрисуются.
    const doc = new DOMParser().parseFromString('<svg xmlns="' + SVG_NS + '">' + src + '</svg>', 'image/svg+xml');
    nodes = Array.from(doc.documentElement.childNodes);
  } else {
    nodes = Array.from(new DOMParser().parseFromString(src, 'text/html').body.childNodes);
  }
  el.replaceChildren.apply(el, nodes.map(function (n) { return document.importNode(n, true); }));
}

module.exports = {
  init: init,
  dispose: dispose,
  KAI_VERSION: KAI_VERSION,
  isoFromRu: isoFromRu,
  memento: memento,
  findAct: findAct,
  daysBetween: daysBetween,
  lifeValue: lifeValue,
  setLifeValue: setLifeValue,
  runChecks: runChecks,
  showReport: showReport
};