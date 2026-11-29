'use strict';
// Kairos OS · onboarding.js · мастер первого запуска: знакомство → профиль → привычки → активация.
// Показывается один раз при свежей установке (нет привычек и профиль не заполнен).
// Альтернатива — «Посмотреть на демо-данных» (demo.js), их потом можно удалить в «Настройках».

let plugin = null;
function mod(n) { try { return plugin.pg.modules.get(n) || null; } catch (e) { return null; } }
function pad(n) { return String(n).padStart(2, '0'); }
function today() { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

// Библиотека стартовых привычек: по направлению 3–4 научно обоснованных варианта.
const LIBRARY = {
  health: [['Утренняя зарядка', 'binary', '', 1], ['Шаги', 'count', 'тыс. шагов', 8], ['Сон 7+ часов', 'binary', '', 1], ['Вода', 'count', 'стаканов', 8]],
  intellect: [['Чтение', 'count', 'страниц', 20], ['Иностранный язык', 'count', 'минут', 15], ['Обучение навыку', 'count', 'минут', 30]],
  spirit: [['Медитация', 'count', 'минут', 10], ['Три благодарности', 'binary', '', 1], ['Прогулка без телефона', 'binary', '', 1]],
  social: [['Связаться с близкими', 'binary', '', 1], ['Ужин без телефона', 'binary', '', 1], ['Добрый поступок', 'binary', '', 1]],
  career: [['Глубокая работа', 'count', 'часов', 2], ['План на завтра', 'binary', '', 1], ['Разбор итогов дня', 'binary', '', 1]],
  finance: [['Записать расходы', 'binary', '', 1], ['Без импульсных покупок', 'binary', '', 1], ['Отложить на цель', 'binary', '', 1]]
};

async function needsOnboarding() {
  const d = (await plugin.loadData()) || {};
  if (d.onboarded) return false;
  const P = mod('profile'), H = mod('habits');
  const prof = P && P.current ? P.current() : null;
  const hasHabits = H && H.listHabits ? (await H.listHabits()).length > 0 : false;
  const complete = P && P.isProfileCompleteFrom ? P.isProfileCompleteFrom(prof) : false;
  return !hasHabits && !complete && !(prof && prof.activation_date);
}

async function markDone() {
  const d = (await plugin.loadData()) || {};
  d.onboarded = true;
  await plugin.saveData(d);
}

function openWizard() {
  const ui = mod('ui');
  if (!ui) return;
  const h = ui.h;
  const core = mod('core');
  const attrs = core ? core.ATTRIBUTES : [];
  const P = mod('profile');
  const state = { step: 0, profile: Object.assign({}, P && P.current ? P.current() || {} : {}), picked: {} };
  if (state.profile.height) state.profile.heightCm = Math.round(Number(state.profile.height) / 10);

  ui.openModal({
    title: 'Добро пожаловать в Kairos OS',
    width: 720,
    content: function (body, close) {
      const steps = h('div', { class: 'kai-wiz-steps' });
      const pane = h('div', { class: 'kai-wiz-pane' });
      const foot = h('div', { class: 'kai-row kai-wiz-foot' });
      const err = h('div', { class: 'kai-field-error' });
      body.appendChild(steps); body.appendChild(pane); body.appendChild(err); body.appendChild(foot);
      const NAMES = ['Знакомство', 'Профиль', 'Привычки', 'Старт'];

      const field = function (label, control, hint) {
        return h('div', { class: 'kai-field' }, h('label', { class: 'kai-field-label', text: label }), control, hint ? h('div', { class: 'kai-field-hint', text: hint }) : null);
      };

      const draw = function () {
        ui.clear(steps); ui.clear(pane); ui.clear(foot); err.textContent = '';
        NAMES.forEach(function (n, i) {
          steps.appendChild(h('div', { class: 'kai-wiz-step' + (i === state.step ? ' is-active' : '') + (i < state.step ? ' is-done' : '') },
            h('span', { class: 'kai-wiz-num', text: String(i + 1) }), h('span', { text: n })));
        });
        [step0, step1, step2, step3][state.step]();
      };

      // 0. Знакомство
      const step0 = function () {
        pane.appendChild(h('p', { class: 'kai-wiz-lead', text: 'Kairos OS — система личного развития в стиле RPG. Шесть направлений: здоровье, интеллект, духовность, социум, карьера и финансы. Привычки дают опыт каждый день, цели — крупные награды, а тело, финансы, питание, здоровье, люди и знания собраны в одном месте.' }));
        const choice = function (icon, title, text, onClick, primary) {
          return h('button', { type: 'button', class: 'kai-wiz-choice' + (primary ? ' is-primary' : ''), onClick: onClick },
            h('span', { class: 'kai-set-ico' }, ui.icon(icon, 20)), h('span', { class: 'kai-wiz-choice-title', text: title }), h('span', { class: 'kai-muted', text: text }));
        };
        pane.appendChild(h('div', { class: 'kai-wiz-choices' },
          choice('sparkle', 'Настроить под себя', 'Три коротких шага: профиль, привычки, старт. Около двух минут.', function () { state.step = 1; draw(); }, true),
          choice('map', 'Посмотреть на демо-данных', 'Три недели жизни вымышленного пользователя во всех разделах. Удаляются одной кнопкой в «Настройках».', async function () {
            const D = mod('demo');
            pane.appendChild(h('p', { class: 'kai-muted', text: 'Загружаю демо-данные…' }));
            const r = D ? await D.installDemo() : { ok: false, error: 'Модуль демо недоступен' };
            if (!r.ok) { err.textContent = r.error; return; }
            await markDone(); close();
            try { mod('views').openMain('hq'); } catch (e) {}
          })));
        foot.appendChild(ui.button('Позже', { kind: 'ghost', onClick: async function () { await markDone(); close(); } }));
      };

      // 1. Профиль
      const step1 = function () {
        const p = state.profile;
        const name = h('input', { class: 'kai-input', type: 'text', placeholder: 'Как к вам обращаться' }); name.value = p.name && p.name !== 'Пользователь' ? p.name : '';
        const birth = h('input', { class: 'kai-input', type: 'date' }); birth.value = p.birthdate || '';
        const sex = h('select', { class: 'kai-input' }, h('option', { value: '', text: 'Не указан' }), P.SEXES.map(function (s) { return h('option', { value: s.id, text: s.name }); })); sex.value = p.sex || '';
        const height = h('input', { class: 'kai-input', type: 'number', min: 100, max: 250, placeholder: '175' }); height.value = p.heightCm || '';
        const act = h('select', { class: 'kai-input' }, P.ACTIVITY.map(function (a) { return h('option', { value: a.id, text: a.name + ' · ' + a.factor }); })); act.value = p.activity || 'moderate';
        const goal = h('select', { class: 'kai-input' }, P.WEIGHT_GOALS.map(function (g) { return h('option', { value: g.id, text: g.name }); })); goal.value = p.weight_goal || 'keep';
        pane.appendChild(h('p', { class: 'kai-muted', text: 'По этим данным считаются нормы питания и оценка тела. Всё хранится только в вашем хранилище.' }));
        pane.appendChild(h('div', { class: 'kai-form-grid' },
          field('Имя', name), field('Дата рождения', birth), field('Пол', sex, 'Для формул тела и питания'), field('Рост, см', height),
          field('Активность', act), field('Цель по весу', goal)));
        foot.appendChild(ui.button('Назад', { kind: 'ghost', onClick: function () { state.step = 0; draw(); } }));
        foot.appendChild(ui.button('Далее', { kind: 'primary', onClick: async function () {
          try {
            await P.saveProfile({ name: name.value, birthdate: birth.value, sex: sex.value, height: height.value, activity: act.value, weight_goal: goal.value });
            Object.assign(state.profile, { name: name.value, birthdate: birth.value, sex: sex.value, heightCm: height.value, activity: act.value, weight_goal: goal.value });
            state.step = 2; draw();
          } catch (e) { err.textContent = (e.errors && e.errors[0]) || e.message; }
        } }));
      };

      // 2. Привычки из библиотеки
      const step2 = function () {
        pane.appendChild(h('p', { class: 'kai-muted', text: 'Отметьте 1–3 привычки в каждом направлении. Опыт идёт за выполнение, и чем ровнее направления, тем выше уровень. Потом их можно менять и добавлять свои.' }));
        const grid = h('div', { class: 'kai-wiz-habits' });
        attrs.forEach(function (a) {
          const col = h('div', { class: 'kai-wiz-attr' }, h('div', { class: 'kai-wiz-attr-title' }, ui.icon(a.icon, 16), h('span', { text: a.name })));
          (LIBRARY[a.id] || []).forEach(function (hb, i) {
            const key = a.id + ':' + i;
            const cb = h('input', { type: 'checkbox' }); cb.checked = !!state.picked[key];
            cb.addEventListener('change', function () { if (cb.checked) state.picked[key] = true; else delete state.picked[key]; });
            col.appendChild(h('label', { class: 'kai-wiz-habit' }, cb, h('span', { text: hb[0] + (hb[1] === 'count' ? ' · ' + hb[3] + ' ' + hb[2] : '') })));
          });
          grid.appendChild(col);
        });
        pane.appendChild(grid);
        foot.appendChild(ui.button('Назад', { kind: 'ghost', onClick: function () { state.step = 1; draw(); } }));
        foot.appendChild(ui.button('Далее', { kind: 'primary', onClick: async function () {
          const keys = Object.keys(state.picked);
          if (!keys.length) { err.textContent = 'Выберите хотя бы одну привычку'; return; }
          const H = mod('habits');
          for (const k of keys) {
            const parts = k.split(':'), hb = LIBRARY[parts[0]][Number(parts[1])];
            try { await H.addHabit({ attr: parts[0], title: hb[0], kind: hb[1], unit: hb[2], norm: hb[3], note: '', until: '' }); }
            catch (e) { err.textContent = hb[0] + ': ' + e.message; return; }
          }
          state.picked = {};
          state.step = 3; draw();
        } }));
      };

      // 3. Старт
      const step3 = function () {
        pane.appendChild(h('div', { class: 'kai-wiz-final' },
          h('div', { class: 'kai-wiz-final-ico' }, ui.icon('bolt', 30)),
          h('p', { class: 'kai-wiz-lead', text: 'Всё готово. Активация фиксирует точку старта: с сегодняшнего дня отметки привычек начнут давать опыт.' }),
          h('ul', { class: 'kai-muted kai-wiz-tips' },
            h('li', { text: '«Быстрая запись» в меню слева — привычки, расходы, вода и сон в одном окне. Горячую клавишу можно назначить в Настройки → Горячие клавиши.' }),
            h('li', { text: 'В «Целях» задайте по одной цели на год в каждом направлении — за них крупная награда.' }),
            h('li', { text: 'Тема, цвет, валюта и срок до 100 уровня — в «Настройках».' }))));
        foot.appendChild(ui.button('Активировать позже', { kind: 'ghost', onClick: async function () { await markDone(); close(); try { mod('views').openMain('hq'); } catch (e) {} } }));
        foot.appendChild(ui.button('Активировать систему', { kind: 'primary', icon: 'bolt', onClick: async function () {
          try { await P.setActivationDate(today()); } catch (e) { err.textContent = (e.errors && e.errors[0]) || e.message; return; }
          try { mod('engine').invalidate(); } catch (e) {}
          await markDone(); close();
          try { mod('views').openMain('hq'); mod('views').refreshViews(); } catch (e) {}
        } }));
      };

      draw();
    }
  });
}

function init(p) {
  plugin = p;
  p.addCommand({ id: 'onboarding', name: 'Мастер первого запуска', callback: function () { openWizard(); } });
  p.app.workspace.onLayoutReady(function () {
    setTimeout(async function () {
      try { if (plugin && await needsOnboarding()) openWizard(); } catch (e) { console.error('[Kairos/onboarding]', e); }
    }, 1200);
  });
}

function dispose() { plugin = null; }

module.exports = { init: init, dispose: dispose, openWizard: openWizard, needsOnboarding: needsOnboarding, LIBRARY: LIBRARY };
