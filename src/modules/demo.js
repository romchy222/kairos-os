'use strict';
// Kairos OS · demo.js · демо-данные «3 недели жизни» для знакомства с системой и их удаление.
// Записи не трогают данные пользователя: создаются только новые, их id запоминаются в data.json
// (demo), и «Удалить демо-данные» убирает ровно их.

let plugin = null;
function mod(n) { try { return plugin.pg.modules.get(n) || null; } catch (e) { return null; } }

async function seedDemo() {
const app = plugin.app;
const h = { sleep: function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); } };
const created = [];
const files = [];
const wordIds = [];
const M = n => mod(n);
const S = M('storage');
const log = [];
const touched = new Set();
const T = async (name, year) => { const t = await S.open(name, year || 2000); touched.add(t); return t; };
const add = (t, rec) => { try { const r = t.add(rec); if (r && r.id) created.push([t.name, t.year, r.id]); return r; } catch (e) { log.push('ОШИБКА ' + t.name + ': ' + (e.errors ? e.errors.join('; ') : e.message)); return null; } };

// Детерминированный генератор, чтобы данные были «живыми», но повторяемыми
let seed = 20261129;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = a => a[Math.floor(rnd() * a.length)];
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const TODAY = new Date();
const day = k => { const d = new Date(TODAY); d.setDate(d.getDate() - k); return iso(d); };
const ACT = day(21); // активация 3 недели назад
const NOW = iso(TODAY) + 'T12:00:00';
const CUR = TODAY.getFullYear();
const TD = iso(TODAY);

// ---------- Привычки (3 на направление) ----------
const hl = await T('habits.list');
const habitSpec = [
  ['health', 'Утренняя зарядка', 'binary', '', 1, 0.85], ['health', 'Шаги', 'count', 'тыс. шагов', 8, 0.7], ['health', 'Отбой до 23:00', 'binary', '', 1, 0.6],
  ['intellect', 'Чтение', 'count', 'страниц', 20, 0.75], ['intellect', 'Английский', 'count', 'минут', 15, 0.8], ['intellect', 'Курс по ML', 'count', 'минут', 30, 0.5],
  ['spirit', 'Медитация', 'count', 'минут', 10, 0.7], ['spirit', 'Благодарность в дневник', 'binary', '', 1, 0.65],
  ['social', 'Позвонить близким', 'binary', '', 1, 0.5], ['social', 'Без телефона за ужином', 'binary', '', 1, 0.7],
  ['career', 'Глубокая работа', 'count', 'часов', 3, 0.75], ['career', 'Разбор задач на завтра', 'binary', '', 1, 0.8],
  ['finance', 'Записать расходы', 'binary', '', 1, 0.85], ['finance', 'Без импульсных покупок', 'binary', '', 1, 0.7]
];
const habits = habitSpec.map((h, i) => add(hl, { attr: h[0], title: h[1], kind: h[2], unit: h[3], norm: h[4], note: '', archived: 0, created: ACT,
  until: h[1] === 'Курс по ML' ? day(-21) : null }));
// Отметки за 21 день
const marksT = await T('habits.marks', CUR);
let marks = 0;
for (let k = 21; k >= 0; k--) {
  const d = day(k);
  habits.forEach((h, i) => {
    if (!h) return;
    const p = habitSpec[i][5] + (k < 7 ? 0.08 : 0); // последняя неделя — лучше
    if (k === 0 && rnd() < 0.4) return; // сегодня отмечено не всё
    if (rnd() > p) return;
    const v = h.kind === 'binary' ? 1 : Math.max(1, Math.round(h.norm * (0.6 + rnd() * 0.7)));
    add(marksT, { date: d, habit: h.id, value: v, note: '' }); marks++;
  });
}
log.push('Привычки: ' + habits.length + ', отметок: ' + marks);

// ---------- Цели 2026 ----------
const gl = await T('goals.list', CUR), gp = await T('goals.projects', CUR), gt = await T('goals.tasks', CUR), gk = await T('goals.kpi', CUR);
const goalSpec = [
  ['health', 'Пробежать полумарафон', 'Готовлюсь к весеннему забегу', [['Беговой план 3 раза в неделю', [['Купить кроссовки', 1], ['Пробежать 10 км', 1], ['Пробежать 15 км', 0], ['Пробежать 21 км', 0]]]], ['Длительная пробежка', 5, 21, 15, 'км']],
  ['intellect', 'Закрыть курс по машинному обучению', '', [['Курс ML', [['Модуль 1: регрессия', 1], ['Модуль 2: деревья', 1], ['Модуль 3: нейросети', 0], ['Финальный проект', 0]]]], ['Прочитано книг', 0, 12, 9, 'шт']],
  ['spirit', 'Медитировать каждый день', 'Минимум 10 минут', [['Практика', [['Найти приложение-таймер', 1], ['Ретрит выходного дня', 0]]]], ['Дней подряд', 0, 60, 18, 'дн']],
  ['social', 'Укрепить связи с друзьями', '', [['Встречи', [['Собрать друзей на день рождения', 1], ['Поездка с семьёй', 0]]]], null],
  ['career', 'Выйти на позицию тимлида', '', [['Рост', [['Разговор с руководителем', 1], ['Взять менторство джуна', 1], ['Провести 3 ревью архитектуры', 0]]]], ['Закрытых проектов', 0, 4, 3, 'шт']],
  ['finance', 'Подушка безопасности на 6 месяцев', 'Откладываю 20% дохода', [['Накопления', [['Открыть накопительный счёт', 1], ['Автоперевод в день зарплаты', 1]]]], ['Подушка', 0, 600000, 410000, '₽']]
];
for (const g of goalSpec) {
  const goal = add(gl, { attr: g[0], year: CUR, title: g[1], deadline: CUR + '-12-31', note: g[2], created: ACT });
  for (const p of g[3]) {
    const pr = add(gp, { goal: goal.id, title: p[0], note: '', created: ACT });
    for (const t of p[1]) add(gt, { project: pr.id, title: t[0], date: null, done: t[1], created: ACT });
  }
  if (g[4]) add(gk, { goal: goal.id, title: g[4][0], start: g[4][1], target: g[4][2], current: g[4][3], unit: g[4][4], created: ACT });
}
log.push('Цели: 6 с проектами, задачами и показателями');

// ---------- Тело: стартовый и еженедельные замеры ----------
const bm = await T('body.measure');
[21, 14, 7, 0].forEach((k, i) => add(bm, {
  date: day(k), baseline: i === 0 ? 1 : 0, height: 1800, weight: 845 - i * 7, neck: 395 - i * 2, chest: 1040 - i * 3, waist: 920 - i * 9, hips: 1010 - i * 4,
  biceps_l: 355 + i, biceps_r: 362 + i, forearm_l: 290, forearm_r: 295, thigh_l: 590 - i * 2, thigh_r: 595 - i * 2, calf_l: 385, calf_r: 388,
  note: i === 0 ? 'Старт' : '', created: day(k)
}));
log.push('Тело: 4 замера (84,5 → 82,4 кг)');

// ---------- Тренировки ----------
const TR = M('training');
const ex = TR.allExercises ? await TR.allExercises() : [];
const exBy = name => (ex.find(e => e.name === name) || {}).code || (ex.find(e => e.name === name) || {}).id;
const ts = await T('training.sets', CUR);
const plan = { 1: [['Приседания со штангой', 800, 5], ['Жим ногами', 1400, 10]], 3: [['Жим штанги лёжа', 700, 6], ['Жим гантелей лёжа', 260, 10]], 5: [['Становая тяга', 1000, 5], ['Подтягивания', 0, 8]] };
let sets = 0;
for (let k = 21; k >= 0; k--) {
  const d = new Date(TODAY); d.setDate(d.getDate() - k);
  const dow = d.getDay();
  if (!plan[dow]) continue;
  plan[dow].forEach(p => {
    const code = exBy(p[0]); if (!code) return;
    for (let s = 0; s < 3; s++) { add(ts, { date: iso(d), exercise: code, weight: p[1] ? p[1] + (21 - k) * 5 : 0, reps: p[2], note: '', created: iso(d) }); sets++; }
  });
}
const rt = await T('training.routines'), ri = await T('training.routine_items');
const r1 = add(rt, { title: 'День ног', group: 'legs', note: 'Понедельник', created: NOW, updated: NOW });
[['Приседания со штангой', 5, '5', 900], ['Жим ногами', 4, '10', 1500]].forEach((x, i) => add(ri, { routine: r1.id, exercise: exBy(x[0]), name: x[0], position: i + 1, sets: x[1], reps: x[2], weight: x[3], rest: 120, created: NOW }));
const r2 = add(rt, { title: 'Грудь и спина', group: 'chest', note: 'Среда', created: NOW, updated: NOW });
[['Жим штанги лёжа', 4, '6', 750], ['Подтягивания', 4, '8', 0]].forEach((x, i) => add(ri, { routine: r2.id, exercise: exBy(x[0]), name: x[0], position: i + 1, sets: x[1], reps: x[2], weight: x[3], rest: 90, created: NOW }));
log.push('Тренировки: ' + sets + ' подходов, 2 шаблона');

// ---------- Финансы (суммы в копейках) ----------
const fa = await T('finance.accounts'), fc = await T('finance.categories'), fo = await T('finance.operations', CUR), fr = await T('finance.recurring');
const card = add(fa, { name: 'Карта Тинькофф', kind: 'card', start: 4500000, note: '', archived: 0, created: ACT });
const cash = add(fa, { name: 'Наличные', kind: 'cash', start: 800000, note: '', archived: 0, created: ACT });
const sav = add(fa, { name: 'Накопительный счёт', kind: 'savings', start: 36000000, note: 'Подушка', archived: 0, created: ACT });
const cat = n => (fc.all().find(c => c.name === n) || {}).id;
const ops = [
  [20, 'Зарплата', card, 15000000, 'Ноябрь'], [5, 'Аванс', card, 6000000, ''], [12, 'Фриланс', card, 2500000, 'Лендинг'],
  [19, 'Жильё', card, 3500000, 'Аренда'], [18, 'Связь', card, 90000, 'Мобильный'], [3, 'Образование', card, 490000, 'Курс ML'],
  [16, 'Здоровье', card, 240000, 'Витамины'], [9, 'Одежда', card, 690000, 'Кроссовки'], [6, 'Развлечения', cash, 180000, 'Кино']
];
let nOps = 0;
for (const o of ops) if (cat(o[1])) { add(fo, { date: day(o[0]), account: o[2].id, category: cat(o[1]), amount: o[3], note: o[4], created: day(o[0]) }); nOps++; }
for (let k = 20; k >= 0; k -= 2) { add(fo, { date: day(k), account: pick([card, card, cash]).id, category: cat('Продукты'), amount: Math.round(80000 + rnd() * 250000), note: pick(['Пятёрочка', 'ВкусВилл', 'Рынок']), created: day(k) }); nOps++; }
for (let k = 19; k >= 0; k -= 4) { add(fo, { date: day(k), account: card.id, category: cat('Транспорт'), amount: Math.round(30000 + rnd() * 60000), note: pick(['Метро', 'Такси']), created: day(k) }); nOps++; }
add(fr, { title: 'Аренда квартиры', kind: 'expense', category: cat('Жильё'), amount: 3500000, account: card.id, schedule: 'monthly', day_of_period: 10, next_date: day(-11), note: '', active: true, created: NOW, updated: NOW });
add(fr, { title: 'Мобильная связь', kind: 'expense', category: cat('Связь'), amount: 90000, account: card.id, schedule: 'monthly', day_of_period: 1, next_date: day(-2), note: '', active: true, created: NOW, updated: NOW });
add(fr, { title: 'Зарплата', kind: 'income', category: cat('Зарплата'), amount: 15000000, account: card.id, schedule: 'monthly', day_of_period: 9, next_date: day(-10), note: '', active: true, created: NOW, updated: NOW });
log.push('Финансы: 3 счёта, ' + nOps + ' операций, 3 регулярных платежа');

// ---------- Питание ----------
const NUT = M('nutrition');
const idx = NUT.productIndex([]);
const prod = name => { const k = Object.keys(idx).find(c => idx[c].name.indexOf(name) === 0); return k || null; };
const ni = await T('nutrition.intakes', CUR), nw = await T('nutrition.water', CUR), nn = await T('nutrition.norms'), nrc = await T('nutrition.recipes'), nrl = await T('nutrition.recipe_log', CUR);
const meals = [['breakfast', ['Овсян', 'Банан', 'Яйцо']], ['lunch', ['Гречка', 'Курица', 'Огур']], ['dinner', ['Рис', 'Лосос', 'Брокколи']], ['snack', ['Творог', 'Яблоко']]];
let nIn = 0;
for (let k = 6; k >= 0; k--) {
  meals.forEach(m => m[1].forEach(n => { const c = prod(n); if (c && !(k === 0 && m[0] === 'dinner')) { add(ni, { date: day(k), meal: m[0], product: c, grams: Math.round(80 + rnd() * 140), note: '', created: day(k) }); nIn++; } }));
  add(nw, { date: day(k), ml: k === 0 ? 1250 : Math.round(1800 + rnd() * 900), note: '', created: day(k) });
}
add(nn, { mode: 'manual', calories: 2400, protein: 150, fat: 75, carbs: 270, water: 2500, updated: NOW });
const recipes = [
  ['Овсянка с бананом', 'breakfast', 1, 10, 'Залить овсянку молоком, варить 5 минут, добавить банан.', [['Овсян', 60], ['Банан', 120], ['Молоко', 200]]],
  ['Курица с гречкой', 'lunch', 2, 30, 'Отварить гречку. Обжарить курицу 12 минут.', [['Гречка', 400], ['Курица, грудка', 300], ['Огур', 150]]],
  ['Лосось с рисом и брокколи', 'dinner', 2, 35, 'Запечь лосось 20 минут при 200 °C, рис и брокколи на пару.', [['Лосос', 300], ['Рис', 360], ['Брокколи', 300]]]
];
for (const r of recipes) {
  const ings = r[5].map(x => [prod(x[0]), x[1]]).filter(x => x[0]);
  let kc = 0, p = 0, f = 0, c = 0;
  ings.forEach(x => { const pr = idx[x[0]], q = x[1] / 100; kc += pr.kcal * q; p += pr.protein * q / 10; f += pr.fat * q / 10; c += pr.carbs * q / 10; });
  const sv = r[2];
  const rec = add(nrc, { title: r[0], category: r[1], calories: Math.round(kc / sv), protein: Math.round(p / sv), fat: Math.round(f / sv), carbs: Math.round(c / sv), servings: sv, minutes: r[3], steps: r[4], note: '', created: NOW, updated: NOW, ingredients: ings.map(x => x[0] + ':' + x[1]).join(';') });
  if (r[1] === 'dinner' && rec) add(nrl, { date: day(0), recipe: rec.id, title: rec.title, servings: 1, calories: rec.calories, protein: rec.protein, fat: rec.fat, carbs: rec.carbs, created: NOW });
}
log.push('Питание: ' + nIn + ' приёмов за неделю, вода, нормы, 3 рецепта с составом');

// ---------- Здоровье ----------
const hm = await T('health.meds'), hc = await T('health.courses'), hi = await T('health.intakes', CUR), hs = await T('health.sleep', CUR), hp = await T('health.pulse', CUR), hb = await T('health.bp', CUR), hT = await T('health.temperature', CUR), hil = await T('health.illnesses'), htest = await T('health.tests');
const vd = add(hm, { name: 'Витамин D3', kind: 'vitamin', form: 'capsule', dosage: '2000 МЕ', note: '', archived: 0, created: ACT });
const mg = add(hm, { name: 'Магний B6', kind: 'supplement', form: 'pill', dosage: '1 таблетка', note: '', archived: 0, created: ACT });
const c1 = add(hc, { med: vd.id, start: ACT, end: day(-60), schedule: 'once_daily', times: '09:00', weekdays: '', dose: '1 капсула', note: 'После завтрака', active: 1 });
const c2 = add(hc, { med: mg.id, start: day(14), end: day(-16), schedule: 'twice_daily', times: '09:00,21:00', weekdays: '', dose: '1 таблетка', note: '', active: 1 });
for (let k = 14; k >= 1; k--) {
  add(hi, { date: day(k), time: '09:00', course: c1.id, status: rnd() < 0.9 ? 'taken' : 'missed', note: '', created: day(k) });
  add(hi, { date: day(k), time: '09:00', course: c2.id, status: 'taken', note: '', created: day(k) });
  add(hi, { date: day(k), time: '21:00', course: c2.id, status: rnd() < 0.8 ? 'taken' : 'missed', note: '', created: day(k) });
}
for (let k = 21; k >= 0; k--) {
  const bed = 22 * 60 + 30 + Math.round(rnd() * 90), dur = Math.round(400 + rnd() * 90);
  const w = (bed + dur) % 1440;
  add(hs, { date: day(k), bedtime: pad(Math.floor(bed / 60) % 24) + ':' + pad(bed % 60), wake: pad(Math.floor(w / 60)) + ':' + pad(w % 60), duration_min: dur, quality: Math.round(55 + rnd() * 40), note: '', created: day(k) });
  add(hp, { date: day(k), time: '07:30', bpm: Math.round(58 + rnd() * 10 - (21 - k) * 0.15), context: 'morning', note: '', created: day(k) });
}
[20, 13, 6, 1].forEach((k, i) => add(hb, { date: day(k), time: '08:00', systolic: 128 - i * 2, diastolic: 82 - i, pulse: 64, note: '', created: day(k) }));
[18, 17, 16].forEach((k, i) => add(hT, { date: day(k), time: '20:00', value: [378, 372, 366][i], method: 'axillary', note: '', created: day(k) }));
add(hil, { name: 'ОРВИ', start: day(18), end: day(15), severity: 'mild', symptoms: 'Насморк, температура до 37,8', treatment: 'Обильное питьё, отдых', note: '', created: day(18) });
add(htest, { name: 'Общий анализ крови', category: 'blood', date: day(10), result: 'Гемоглобин 148 г/л, лейкоциты 6,1', interpretation: 'В норме', file: '', note: '', created: day(10) });
add(htest, { name: 'Витамин D (25-OH)', category: 'blood', date: day(21), result: '22 нг/мл', interpretation: 'Недостаток — начат курс D3', file: '', note: '', created: day(21) });
log.push('Здоровье: 2 курса, приёмы за 14 дней, сон и пульс за 22 дня, давление, температура, болезнь, 2 анализа');

// ---------- Люди ----------
const pc = await T('people.contacts'), pin = await T('people.interactions', CUR), psoc = await T('people.social');
const people = [
  ['Мама', 'family', '1972-12-08', '+7 900 111-22-33', 'Звонить по воскресеньям'],
  ['Анна Смирнова', 'friend', '1999-12-14', '', 'Бегаем вместе по субботам'],
  ['Игорь Ковалёв', 'work', '1990-03-21', '', 'Руководитель направления'],
  ['Дмитрий Орлов', 'mentor', '1985-07-02', '', 'Ментор по архитектуре'],
  ['Катя', 'friend', '2000-06-30', '', ''],
  ['Сергей', 'work', '1997-01-15', '', 'Джун, которого менторю']
].map(p => add(pc, { name: p[0], kind: p[1], birthdate: p[2], phone: p[3], email: '', social: '', note: p[4], archived: 0, created: ACT }));
add(psoc, { contact: people[1].id, text: 'Telegram: @anna_runs', updated: TD });
add(psoc, { contact: people[3].id, text: 'LinkedIn: dmitry-orlov', updated: TD });
[[20, 0, 'call', 'Созвонились, обсудили праздники'], [16, 1, 'meet', 'Пробежка 10 км'], [13, 3, 'influence', 'Посоветовал книгу «Чистая архитектура»'], [9, 1, 'meet', 'Пробежка 12 км'],
 [8, 2, 'meet', 'Разговор о росте до тимлида'], [6, 0, 'call', ''], [4, 5, 'meet', 'Ревью кода с Сергеем'], [2, 1, 'meet', 'Пробежка 15 км'], [1, 4, 'msg', 'Договорились о встрече']]
  .forEach(x => add(pin, { date: day(x[0]), who: people[x[1]].id, kind: x[2], note: x[3] }));
log.push('Люди: 6 контактов (у двоих скоро ДР), 9 взаимодействий');

// ---------- Журналы ----------
const je = await T('journals.entries', CUR), jw = await T('journals.wellbeing', CUR);
const J = M('journals');
const dayNotes = [
  [13, 'Дмитрий посоветовал «Чистую архитектуру»', 'Сделал архитектурное ревью без подсказок', 'Отложил тренировку', 'Дмитрий', 'Забираю привычку читать перед сном', 7, [3]],
  [9, 'Пробежали с Анной 12 км', 'Темп быстрее на 10 секунд', 'Съел лишнего вечером', 'Анна', 'Оставляю раздражение из-за работы', 8, [1]],
  [8, 'Разговор с Игорем о тимлидстве', 'Чётко сформулировал цели', '—', 'Игорь', 'Забираю план развития', 8, [2]],
  [4, 'Первое ревью с Сергеем', 'Терпеливо объяснял', 'Не сделал медитацию', 'Сергей', 'Забираю радость от менторства', 7, [5]],
  [2, 'Пробежали 15 км!', 'Новый рекорд дистанции', '—', 'Анна, мама', 'Забираю уверенность', 9, [1, 0]],
  [1, 'Спокойный день, много чтения', 'Прочитал 40 страниц', 'Поздно лёг', '', 'Оставляю спешку', 6, []]
];
for (const d of dayNotes) add(je, { kind: 'day', ref: day(d[0]), label: J.periodLabel('day', day(d[0])), mood: d[6], person: d[7].map(i => people[i].id).join(','), a1: d[1], a2: d[2], a3: d[3], a4: d[4], a5: d[5], created: day(d[0]), updated: day(d[0]) });
const wk = J.startOfWeek(day(7));
add(je, { kind: 'week', ref: wk, label: J.periodLabel('week', wk), mood: 8, person: people[1].id + ',' + people[3].id, a1: 'Неделя бега и чтения', a2: 'Пробежка 12 км, разговор о росте', a3: 'Режим сна', created: day(1), updated: day(1) });
add(jw, { date: day(14), kind: 'who5', score: 56, a1: 3, a2: 3, a3: 2, a4: 3, a5: 3, note: '', created: day(14) });
add(jw, { date: day(1), kind: 'who5', score: 72, a1: 4, a2: 4, a3: 3, a4: 3, a5: 4, note: '', created: day(1) });
log.push('Журналы: 6 рефлексий дня с людьми, итоги недели, 2 опроса WHO-5');

// ---------- Знания ----------
const kt = await T('knowledge.topics'), kta = await T('knowledge.topic_attrs'), kn = await T('knowledge.notes'), kr = await T('knowledge.resources'), kq = await T('knowledge.quotes'), knr = await T('knowledge.note_resources');
const topics = {};
[['Сон и восстановление', 'Как спать лучше и восстанавливаться', 'health'], ['Бег', 'Тренировки на выносливость', 'health'], ['Архитектура ПО', 'Проектирование систем', 'career'],
 ['Машинное обучение', 'Курс и практика', 'intellect'], ['Личные финансы', 'Подушка, инвестиции, бюджет', 'finance'], ['Осознанность', 'Медитация и внимание', 'spirit']]
  .forEach(x => { const t = add(kt, { name: x[0], description: x[1], created: ACT }); topics[x[0]] = t.id; add(kta, { topic: t.id, attr: x[2], updated: TD }); });
const res = {};
[['Зачем мы спим', 'book', 'Мэтью Уолкер', 'Сон и восстановление', 'done', 360], ['Чистая архитектура', 'book', 'Роберт Мартин', 'Архитектура ПО', 'progress', 0],
 ['Рождённый бежать', 'book', 'Кристофер Макдугл', 'Бег', 'want', 0], ['Hands-On Machine Learning', 'book', 'Орельен Жерон', 'Машинное обучение', 'progress', 0],
 ['Богатый папа, бедный папа', 'book', 'Роберт Кийосаки', 'Личные финансы', 'done', 280], ['Лекция: Как работает внимание', 'video', 'Huberman Lab', 'Осознанность', 'done', 320]]
  .forEach(x => { res[x[0]] = add(kr, { title: x[0], type: x[1], author: x[2], url: '', topic: topics[x[3]], status: x[4], score: x[5], note: '', created: ACT }); });
const A = app.vault.adapter;
if (!(await A.exists('70 Знания/Заметки'))) await A.mkdir('70 Знания/Заметки');
const notes = [
  ['Правило 3-2-1 для сна', 'Сон и восстановление', 'сон, режим', 'За 3 часа до сна не есть, за 2 — не работать, за 1 — без экранов.', ['Зачем мы спим']],
  ['Зона 2 в беге', 'Бег', 'бег, пульс', 'Большая часть объёма — на пульсе 60–70% от максимума. Строит аэробную базу.', ['Рождённый бежать']],
  ['Принцип зависимостей', 'Архитектура ПО', 'архитектура', 'Зависимости направлены внутрь: бизнес-правила не знают о фреймворках и базах.', ['Чистая архитектура']],
  ['Переобучение', 'Машинное обучение', 'ml', 'Модель запоминает шум. Лечится регуляризацией, больше данных, кросс-валидацией.', ['Hands-On Machine Learning']],
  ['Сначала заплати себе', 'Личные финансы', 'деньги', 'Откладывать процент дохода сразу в день зарплаты, а не то, что осталось.', ['Богатый папа, бедный папа']],
  ['Якорь внимания', 'Осознанность', 'медитация', 'Возвращать внимание к дыханию без оценки. Каждое возвращение — повторение.', ['Лекция: Как работает внимание']]
];
for (const n of notes) {
  const rec = add(kn, { title: n[0], topic: topics[n[1]], tags: n[2], created: day(Math.floor(rnd() * 20)), updated: TD });
  await A.write('70 Знания/Заметки/' + rec.id + '.md', n[3]); files.push('70 Знания/Заметки/' + rec.id + '.md');
  for (const r of n[4]) add(knr, { note: rec.id, note_title: rec.title, resource: res[r].id, resource_title: r, created: TD });
}
[['Сон — самое эффективное, что можно сделать для мозга и тела.', 'Мэтью Уолкер', 'Зачем мы спим', 'Сон и восстановление'],
 ['Архитектура — это решения, которые трудно изменить.', 'Роберт Мартин', 'Чистая архитектура', 'Архитектура ПО'],
 ['Богатые покупают активы.', 'Роберт Кийосаки', 'Богатый папа, бедный папа', 'Личные финансы'],
 ['Внимание — это мышца, а не запас.', 'Эндрю Хуберман', '', 'Осознанность']]
  .forEach(q => add(kq, { text: q[0], author: q[1], source: q[2], topic: topics[q[3]], created: ACT }));
log.push('Знания: 6 тем, 6 заметок с текстом, 6 ресурсов, 4 цитаты, связи заметка↔ресурс');

// ---------- Словари ----------
const D = M('dictionaries');
const dl = await T('dict.languages'), dw = await T('dict.words'), dc = await T('dict.cards'), dr = await T('dict.reviews', CUR), dd = await T('dict.daily'), dlc = await T('dict.langcodes');
const en = add(dl, { name: 'Английский', code: 'en', note: '', archived: 0, created: ACT });
const es = add(dl, { name: 'Испанский', code: 'es', note: '', archived: 0, created: ACT });
add(dlc, { lang: en.id, code: 'en', updated: TD }); add(dlc, { lang: es.id, code: 'es', updated: TD });
const words = [[en, 'resilience', 'стойкость'], [en, 'leverage', 'рычаг, использовать'], [en, 'thorough', 'тщательный'], [en, 'deadline', 'крайний срок'], [en, 'insight', 'озарение'],
  [en, 'to figure out', 'разобраться'], [en, 'bottleneck', 'узкое место'], [en, 'consistent', 'последовательный'], [es, 'la casa', 'дом'], [es, 'aprender', 'учить'], [es, 'el sueño', 'сон, мечта'], [es, 'correr', 'бегать']];
for (const w of words) {
  const rec = add(dw, { lang: w[0].id, foreign: w[1], native: w[2], example: '', note: '', kind: w[1].indexOf(' ') > 0 && w[0] === en ? 'phrase' : 'word', created: day(Math.floor(rnd() * 20)) });
  await D.ensureForwardCard(rec.id, TD);
  wordIds.push(rec.id);
}
await new Promise(r => setTimeout(r, 300));
const cards = (await S.open('dict.cards', 2000)).all().filter(c => wordIds.indexOf(c.word) >= 0);
cards.forEach(c => created.push(['dict.cards', 2000, c.id]));
let nRev = 0;
for (let k = 10; k >= 1; k--) {
  cards.slice(0, 6 + (k % 4)).forEach(c => { if (rnd() < 0.6) { add(dr, { date: day(k), card: c.id, word: c.word, grade: pick(['good', 'good', 'easy', 'hard', 'again']), interval: 1 + Math.floor(rnd() * 6), ef: 250, created: day(k) }); nRev++; } });
}
add(dd, { date: TD, text: 'serendipity', meaning: 'счастливая случайность', example: 'Meeting her was pure serendipity.', created: TD });
log.push('Словари: 2 языка, ' + words.length + ' слов, ' + cards.length + ' карточек, ' + nRev + ' повторений, слово дня');

// ---------- Штаб: миссия ----------
const mi = await T('hq.mission');
add(mi, { year: CUR, text: 'Стать сильнее телом и умом: полумарафон, тимлид, подушка на 6 месяцев.', created: ACT });

for (const t of touched) await t.flush();
let activated = false;
const P = M('profile');
const cur = P && P.current ? P.current() : null;
if (P && cur && !cur.activation_date && typeof P.setActivationDate === 'function') { await P.setActivationDate(ACT); activated = true; log.push('Система активирована ' + ACT); }
return { log: log, created: created, files: files, activated: activated };

}

async function loadDemoState() {
  const d = (await plugin.loadData()) || {};
  return d.demo || null;
}

async function installDemo() {
  const before = await loadDemoState();
  if (before) return { ok: false, error: 'Демо-данные уже загружены' };
  const r = await seedDemo();
  const d = (await plugin.loadData()) || {};
  d.demo = { created: r.created, files: r.files, activated: r.activated, at: new Date().toISOString() };
  await plugin.saveData(d);
  try { mod('views').refreshViews(); } catch (e) {}
  try { const g = mod('graph'); if (g) g.syncGraph(); } catch (e) {}
  return { ok: true, log: r.log, count: r.created.length };
}

async function removeDemo() {
  const st = await loadDemoState();
  if (!st) return { ok: false, error: 'Демо-данных нет' };
  const S = mod('storage');
  const touched = new Set();
  let n = 0;
  for (const x of st.created) {
    try {
      const t = await S.open(x[0], x[1]);
      if (t.get(x[2])) { t.remove(x[2]); n++; touched.add(t); }
    } catch (e) {}
  }
  for (const t of touched) { try { await t.flush(); } catch (e) {} }
  const A = plugin.app.vault.adapter;
  for (const f of st.files || []) { try { if (await A.exists(f)) await A.remove(f); } catch (e) {} }
  if (st.activated) { try { await mod('profile').setActivationDate(''); } catch (e) {} }
  const d = (await plugin.loadData()) || {};
  delete d.demo;
  await plugin.saveData(d);
  try { mod('engine').invalidate && mod('engine').invalidate(); } catch (e) {}
  try { mod('views').refreshViews(); } catch (e) {}
  try { const g = mod('graph'); if (g) g.syncGraph(); } catch (e) {}
  return { ok: true, count: n };
}

function init(p) {
  plugin = p;
  p.addCommand({ id: 'demo-install', name: 'Загрузить демо-данные', callback: async function () {
    const r = await installDemo();
    try { new obsidian.Notice(r.ok ? 'Демо-данные загружены: ' + r.count + ' записей' : r.error); } catch (e) {}
  } });
  p.addCommand({ id: 'demo-remove', name: 'Удалить демо-данные', callback: async function () {
    const r = await removeDemo();
    try { new obsidian.Notice(r.ok ? 'Демо-данные удалены: ' + r.count + ' записей' : r.error); } catch (e) {}
  } });
}

function dispose() { plugin = null; }

module.exports = { init: init, dispose: dispose, installDemo: installDemo, removeDemo: removeDemo, loadDemoState: loadDemoState };
