'use strict';
// Kairos OS · settings.js · раздел «Настройки» (меню «Система»): тема, акцент, плотность, размер текста,
// живой предпросмотр, валюта, срок до 100 уровня, уведомления. Заменил временную страницу «Образец дизайна».

let plugin = null;

function mod(name) {
  try { return plugin.pg.modules.get(name) || null; } catch (e) { return null; }
}

function runCommand(id) {
  try { return plugin.app.commands.executeCommandById(plugin.manifest.id + ':' + id); } catch (e) { return false; }
}

function choiceCard(ui, opts) {
  const h = ui.h;
  const b = h('button', {
    type: 'button',
    class: 'kai-set-choice' + (opts.active ? ' is-active' : ''),
    title: opts.title,
    onClick: opts.onClick
  }, opts.preview || null,
  h('span', { class: 'kai-set-choice-label' }, opts.icon ? ui.icon(opts.icon, 15) : null, h('span', { text: opts.title })),
  opts.hint ? h('span', { class: 'kai-set-choice-hint', text: opts.hint }) : null);
  return b;
}

// Миниатюра темы: боковое меню + две карточки в цветах темы.
function themeThumb(ui, themeId) {
  const h = ui.h;
  const cls = 'kai-set-thumb kai-set-thumb-' + themeId;
  return h('span', { class: cls },
    h('span', { class: 'kai-set-thumb-nav' }),
    h('span', { class: 'kai-set-thumb-main' },
      h('span', { class: 'kai-set-thumb-hero' }),
      h('span', { class: 'kai-set-thumb-row' }, h('span', { class: 'kai-set-thumb-card' }), h('span', { class: 'kai-set-thumb-card' }))));
}

function section(ui, title, subtitle, icon, content) {
  return ui.card({ title: title, subtitle: subtitle, icon: icon, class: 'kai-mt' }, content);
}

function renderSettings(body, ctx) {
  const ui = ctx.ui;
  const h = ui.h;
  const rerender = function () { try { mod('views').refreshViews(); } catch (e) {} };

  body.appendChild(h('div', { class: 'kai-hero' },
    h('div', { class: 'kai-hero-title', text: 'Настройки' }),
    h('p', { class: 'kai-hero-text', text: 'Внешний вид Kairos OS и общие параметры системы. Изменения применяются сразу и запоминаются.' })));

  // ---- Тема
  const themeId = ui.currentTheme();
  const themeHints = { dark: 'Глубокий тёмный, бережёт глаза вечером', light: 'Чистый светлый для дня', system: 'Как в Windows, меняется сама' };
  const themes = h('div', { class: 'kai-set-choices' }, ui.THEMES.map(function (t) {
    return choiceCard(ui, {
      title: t.name, icon: t.icon, hint: themeHints[t.id] || '',
      active: t.id === themeId,
      preview: themeThumb(ui, t.id),
      onClick: function () { ui.setTheme(t.id); }
    });
  }));
  body.appendChild(section(ui, 'Тема', 'Цветовая схема интерфейса', ui.resolvedTheme() === 'light' ? 'sun' : 'moon', themes));

  // ---- Акцент
  const accId = ui.currentAccent();
  const accents = h('div', { class: 'kai-set-swatches' }, ui.ACCENTS.map(function (a) {
    return h('button', {
      type: 'button',
      class: 'kai-set-swatch' + (a.id === accId ? ' is-active' : ''),
      title: a.name,
      style: { '--c': 'rgb(' + a.rgb + ')' },
      onClick: function () { ui.setAccent(a.id); rerender(); }
    }, h('span', { class: 'kai-set-swatch-dot' }, a.id === accId ? ui.icon('check', 16) : null), h('span', { class: 'kai-set-swatch-name', text: a.name }));
  }));
  body.appendChild(section(ui, 'Акцентный цвет', 'Кнопки, индикаторы, выделение в меню', 'palette', accents));

  // ---- Плотность и размер текста
  const density = ui.currentDensity ? ui.currentDensity() : 'normal';
  const scale = ui.currentScale ? ui.currentScale() : 100;
  const seg = function (items, value, onPick) {
    return h('div', { class: 'kai-seg' }, items.map(function (it) {
      return h('button', {
        type: 'button', class: 'kai-seg-btn' + (it[0] === value ? ' is-active' : ''), text: it[1],
        onClick: function () { onPick(it[0]); }
      });
    }));
  };
  const layout = h('div', { class: 'kai-set-rows' },
    h('div', { class: 'kai-set-row' },
      h('div', {}, h('div', { class: 'kai-set-row-title', text: 'Плотность' }), h('div', { class: 'kai-muted', text: 'Компактная вмещает больше данных на экран' })),
      seg([['normal', 'Обычная'], ['compact', 'Компактная']], density, function (v) { ui.setDensity(v); rerender(); })),
    h('div', { class: 'kai-set-row' },
      h('div', {}, h('div', { class: 'kai-set-row-title', text: 'Размер интерфейса' }), h('div', { class: 'kai-muted', text: 'Масштаб текста и элементов в Kairos OS' })),
      seg([[90, '90 %'], [100, '100 %'], [110, '110 %'], [120, '120 %']], scale, function (v) { ui.setScale(v); rerender(); })));
  body.appendChild(section(ui, 'Макет', 'Плотность и масштаб', 'dot', layout));

  // ---- Предпросмотр
  const preview = h('div', {},
    h('div', { class: 'kai-grid' },
      h('div', { class: 'kai-col-4' }, ui.stat({ label: 'Уровень', value: '12', hint: 'ранг D', icon: 'bolt' })),
      h('div', { class: 'kai-col-4' }, ui.stat({ label: 'Сегодня', value: '5 из 7', hint: 'привычек выполнено', icon: 'check', tone: 'ok' })),
      h('div', { class: 'kai-col-4' }, ui.stat({ label: 'Форма', value: '63 %', hint: 'за 14 дней', icon: 'target', tone: 'warn' }))),
    h('div', { class: 'kai-mt' }, ui.bar({ value: 0.62 })),
    h('div', { class: 'kai-row kai-mt' },
      ui.button('Основная', { kind: 'primary', icon: 'check' }),
      ui.button('Вторичная', { kind: 'secondary' }),
      ui.button('Тихая', { kind: 'ghost' }),
      ui.chip('Норма', { tone: 'ok' }), ui.chip('Внимание', { tone: 'warn' }), ui.chip('Справка', { tone: 'info', icon: 'info' })));
  body.appendChild(section(ui, 'Предпросмотр', 'Так выглядят элементы с текущими настройками', 'sparkle', preview));

  // ---- Система
  const sysRow = function (title, text, icon, label, onClick) {
    return h('div', { class: 'kai-set-row' },
      h('div', { class: 'kai-row', style: { gap: '12px', flexWrap: 'nowrap' } },
        h('span', { class: 'kai-set-ico' }, ui.icon(icon, 18)),
        h('div', {}, h('div', { class: 'kai-set-row-title', text: title }), h('div', { class: 'kai-muted', text: text }))),
      ui.button(label, { kind: 'secondary', small: true, onClick: onClick }));
  };
  const engine = mod('engine');
  const years = engine && typeof engine.getHorizonYears === 'function' ? engine.getHorizonYears() : 30;
  const journey = mod('journey');
  const sys = h('div', { class: 'kai-set-rows' },
    sysRow('Валюта', 'Символ и формат сумм в «Финансах»', 'coin', 'Изменить', function () { runCommand('kairos-currency'); }),
    sysRow('Срок до 100 уровня', 'Сейчас: ' + years + ' ' + (journey && journey.yearsLabel ? journey.yearsLabel(years).split(' ')[1] : 'лет') + '. Пороги уровней пересчитываются', 'target', 'Изменить', function () {
      if (journey && typeof journey.openHorizonModal === 'function') journey.openHorizonModal();
    }),
    sysRow('Уведомления', 'Лекарства, привычки, дневник, дни рождения, замеры', 'bell', 'Настроить', function () { runCommand('kairos-notify-settings'); }),
    h('div', { class: 'kai-set-row' },
      h('div', { class: 'kai-row', style: { gap: '12px', flexWrap: 'nowrap' } },
        h('span', { class: 'kai-set-ico' }, ui.icon('home', 18)),
        h('div', {}, h('div', { class: 'kai-set-row-title', text: 'Открывать при запуске' }), h('div', { class: 'kai-muted', text: 'Kairos OS как главный экран Obsidian' }))),
      (function () {
        const s2 = h('div', { class: 'kai-seg' });
        const mk = function (val, label) {
          const b = h('button', { type: 'button', class: 'kai-seg-btn', text: label, onClick: async function () {
            const d = (await plugin.loadData()) || {}; d.openOnStart = val; await plugin.saveData(d);
            s2.querySelectorAll('.kai-seg-btn').forEach(function (x) { x.classList.remove('is-active'); }); b.classList.add('is-active');
          } });
          return b;
        };
        const on = mk(true, 'Да'), off = mk(false, 'Нет');
        s2.appendChild(on); s2.appendChild(off);
        plugin.loadData().then(function (d) { (d && d.openOnStart === false ? off : on).classList.add('is-active'); });
        return s2;
      })()),
    sysRow('Демо-данные', 'Три недели жизни во всех разделах — посмотреть систему заполненной', 'sparkle', 'Загрузить / удалить', async function () {
      const D = mod('demo'); if (!D) return;
      const st = await D.loadDemoState();
      const r = st ? await D.removeDemo() : await D.installDemo();
      try { new obsidian.Notice(r.ok ? (st ? 'Демо-данные удалены: ' : 'Демо-данные загружены: ') + r.count + ' записей' : r.error); } catch (e) {}
    }),
    sysRow('Мастер первого запуска', 'Профиль, стартовые привычки и активация за три шага', 'bolt', 'Открыть', function () {
      const o = mod('onboarding'); if (o) o.openWizard();
    }),
    sysRow('Профиль и резервные копии', 'Личные данные, готовность системы, копии хранилища', 'user', 'Открыть', function () {
      try { mod('views').openMain('profile'); } catch (e) {}
    }));
  body.appendChild(section(ui, 'Система', 'Общие параметры', 'info', sys));
}

function init(p) {
  plugin = p;
  const views = mod('views');
  if (views && typeof views.registerSection === 'function') {
    views.registerSection({
      id: 'settings', group: 'system', title: 'Настройки', icon: 'palette', step: 0,
      subtitle: 'Оформление, валюта, уведомления', render: renderSettings
    });
  }
}

function dispose() { plugin = null; }

module.exports = { init: init, dispose: dispose };
