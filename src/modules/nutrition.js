'use strict';

// ============================================================
// Kairos OS — модуль Питания (KAI-PATCH-8N)
// ============================================================

const TABLE_PRODUCTS = 'nutrition.products';
const TABLE_INTAKES = 'nutrition.intakes';
const TABLE_WATER = 'nutrition.water';

const FOLDER_PRODUCTS = '55 Питание/Продукты';
const FOLDER_INTAKES = '55 Питание/Приёмы';
const FOLDER_WATER = '55 Питание/Вода';

const CANONICAL_YEAR = 2000;
const MAX_NOTE = 200;
const MAX_ML = 20000;
const MAX_GRAMS = 5000;
const FIBER_NORM = 25;
const SODIUM_NORM_MG = 2000;

const PRODUCT_GROUPS = ['meat','fish','eggs','dairy','grains','bread','vegetables','fruits','nuts','legumes','oils','drinks','sweets','ready'];
const PRODUCT_GROUP_NAMES = {
  meat: 'Мясо и птица',
  fish: 'Рыба и морепродукты',
  eggs: 'Яйца',
  dairy: 'Молочное',
  grains: 'Крупы и паста',
  bread: 'Хлеб и выпечка',
  vegetables: 'Овощи',
  fruits: 'Фрукты и ягоды',
  nuts: 'Орехи и семена',
  legumes: 'Бобовые',
  oils: 'Масла и жиры',
  drinks: 'Напитки',
  sweets: 'Сладости',
  ready: 'Готовые блюда'
};

const MEALS = ['breakfast','lunch','dinner','snack'];
const MEAL_NAMES = { breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин', snack: 'Перекус' };

// [код, имя, группа, ккал, Б, Ж, У, клетчатка, Na в мг] — на 100 г. Б/Ж/У/клетчатка в десятых.
const BASE_PRODUCTS = [
  ['b01','Курица, грудка','meat',165,310,36,0,0,74],
  ['b02','Курица, бедро','meat',209,260,109,0,0,88],
  ['b03','Курица, бедро без кожи','meat',161,250,60,0,0,88],
  ['b04','Говядина, вырезка','meat',187,264,84,0,0,63],
  ['b05','Говядина, фарш 10%','meat',217,260,100,0,0,70],
  ['b06','Свинина, карбонад','meat',165,280,50,0,0,57],
  ['b07','Свинина, шея','meat',340,160,310,0,0,55],
  ['b08','Индейка, грудка','meat',104,192,22,0,0,88],
  ['b09','Индейка, бедро','meat',140,200,70,0,0,90],
  ['b10','Баранина, лопатка','meat',195,220,110,0,0,70],
  ['b11','Кролик','meat',160,210,80,0,0,46],
  ['b12','Утка, грудка','meat',201,234,110,0,0,90],
  ['b13','Ветчина','meat',145,210,60,10,0,1300],
  ['b14','Колбаса варёная','meat',257,128,222,15,0,900],
  ['b15','Печень говяжья','meat',127,178,36,35,0,105],
  ['b16','Лосось, филе','fish',208,200,130,0,0,59],
  ['b17','Форель','fish',97,205,20,0,0,52],
  ['b18','Треска','fish',82,178,7,0,0,54],
  ['b19','Тунец в масле','fish',198,290,80,0,0,800],
  ['b20','Сельдь','fish',161,180,90,0,0,100],
  ['b21','Скумбрия','fish',191,180,130,0,0,100],
  ['b22','Сардина в масле','fish',208,246,114,0,0,505],
  ['b23','Креветки','fish',87,186,10,0,0,165],
  ['b24','Кальмар','fish',92,156,14,22,0,44],
  ['b25','Мидии','fish',77,115,20,33,0,286],
  ['b26','Икра красная','fish',264,316,132,0,0,1600],
  ['b27','Хек','fish',86,166,22,0,0,87],
  ['b28','Яйцо куриное','eggs',155,126,106,11,0,124],
  ['b29','Яйцо перепелиное','eggs',168,119,131,6,0,115],
  ['b30','Омлет из двух яиц','eggs',154,100,110,15,0,130],
  ['b31','Молоко 2.5%','dairy',52,28,25,47,0,50],
  ['b32','Молоко 3.2%','dairy',60,30,32,47,0,50],
  ['b33','Кефир 1%','dairy',40,30,10,40,0,50],
  ['b34','Кефир 2.5%','dairy',50,28,25,40,0,50],
  ['b35','Йогурт натуральный','dairy',60,40,32,35,0,50],
  ['b36','Йогурт греческий','dairy',97,90,50,40,0,35],
  ['b37','Творог 5%','dairy',121,170,50,20,0,40],
  ['b38','Творог 9%','dairy',159,160,90,20,0,40],
  ['b39','Творог обезжиренный','dairy',71,165,5,13,0,40],
  ['b40','Сыр твёрдый','dairy',380,250,300,0,0,800],
  ['b41','Сыр моцарелла','dairy',280,180,220,20,0,630],
  ['b42','Сыр плавленый','dairy',257,140,210,40,0,900],
  ['b43','Сметана 15%','dairy',158,26,150,30,0,40],
  ['b44','Сметана 20%','dairy',206,28,200,34,0,40],
  ['b45','Масло сливочное','dairy',748,5,825,8,0,15],
  ['b46','Рис белый, варёный','grains',130,27,3,280,4,1],
  ['b47','Рис бурый, варёный','grains',111,26,9,230,18,5],
  ['b48','Гречка, варёная','grains',92,34,6,195,27,4],
  ['b49','Овсянка на воде','grains',88,30,17,150,17,4],
  ['b50','Овсянка на молоке','grains',102,32,29,142,17,45],
  ['b51','Макароны, варёные','grains',131,50,11,250,18,1],
  ['b52','Пшено, варёное','grains',90,30,7,170,13,5],
  ['b53','Булгур, варёный','grains',83,30,2,186,45,5],
  ['b54','Киноа, варёная','grains',120,44,19,213,28,7],
  ['b55','Кукуруза консервированная','grains',119,34,15,228,24,350],
  ['b56','Хлопья кукурузные','grains',357,70,10,840,30,729],
  ['b57','Мюсли','grains',401,90,100,680,50,120],
  ['b58','Отруби пшеничные','grains',216,155,42,640,420,12],
  ['b59','Хлеб белый','bread',265,85,32,490,25,470],
  ['b60','Хлеб чёрный','bread',214,66,12,400,57,400],
  ['b61','Хлеб цельнозерновой','bread',252,100,35,460,60,400],
  ['b62','Батон нарезной','bread',259,79,29,502,23,486],
  ['b63','Лаваш армянский','bread',236,79,12,476,22,470],
  ['b64','Круассан','bread',406,80,210,450,18,550],
  ['b65','Печенье овсяное','bread',437,68,144,712,50,350],
  ['b66','Сушки','bread',335,110,16,700,30,470],
  ['b67','Багет','bread',274,85,15,570,25,570],
  ['b68','Булочка сдобная','bread',339,81,66,620,20,380],
  ['b69','Огурец','vegetables',15,8,1,28,7,5],
  ['b70','Помидор','vegetables',18,9,2,39,12,5],
  ['b71','Морковь','vegetables',41,9,2,96,28,69],
  ['b72','Картофель','vegetables',77,20,1,170,22,6],
  ['b73','Картофель отварной','vegetables',87,19,1,190,18,5],
  ['b74','Лук репчатый','vegetables',40,11,1,93,17,4],
  ['b75','Чеснок','vegetables',149,64,5,330,21,17],
  ['b76','Капуста белокочанная','vegetables',25,13,1,58,25,18],
  ['b77','Брокколи','vegetables',34,28,4,66,26,33],
  ['b78','Капуста цветная','vegetables',25,19,3,50,20,30],
  ['b79','Свёкла','vegetables',43,16,2,96,28,78],
  ['b80','Перец болгарский','vegetables',26,10,3,60,21,4],
  ['b81','Кабачок','vegetables',17,12,3,31,10,8],
  ['b82','Баклажан','vegetables',25,10,2,59,32,2],
  ['b83','Тыква','vegetables',26,10,1,65,5,1],
  ['b84','Шпинат','vegetables',23,29,4,36,22,79],
  ['b85','Салат','vegetables',15,14,2,29,13,28],
  ['b86','Редис','vegetables',16,7,1,34,16,39],
  ['b87','Шампиньоны','vegetables',27,43,10,1,10,6],
  ['b88','Кукуруза сладкая','vegetables',86,32,12,190,27,15],
  ['b89','Яблоко','fruits',52,3,2,140,24,1],
  ['b90','Банан','fruits',89,11,3,228,26,1],
  ['b91','Апельсин','fruits',47,9,1,118,24,0],
  ['b92','Груша','fruits',57,4,1,152,31,2],
  ['b93','Виноград','fruits',69,7,2,181,9,2],
  ['b94','Киви','fruits',61,11,5,147,30,3],
  ['b95','Персик','fruits',39,9,3,95,15,0],
  ['b96','Слива','fruits',46,7,3,114,14,0],
  ['b97','Абрикос','fruits',48,14,4,111,20,1],
  ['b98','Мандарин','fruits',53,8,3,133,18,2],
  ['b99','Арбуз','fruits',30,6,2,76,4,1],
  ['b100','Дыня','fruits',34,8,2,82,9,1],
  ['b101','Клубника','fruits',32,7,3,77,20,1],
  ['b102','Черника','fruits',57,7,3,145,24,1],
  ['b103','Малина','fruits',52,12,7,119,65,1],
  ['b104','Смородина чёрная','fruits',63,14,4,154,43,1],
  ['b105','Клюква','fruits',46,5,1,122,46,2],
  ['b106','Изюм','fruits',299,31,5,792,37,11],
  ['b107','Миндаль','nuts',579,212,499,216,125,1],
  ['b108','Грецкий орех','nuts',654,152,652,137,67,2],
  ['b109','Кешью','nuts',553,182,439,302,33,12],
  ['b110','Фундук','nuts',628,150,608,167,97,0],
  ['b111','Арахис','nuts',567,258,492,161,85,18],
  ['b112','Семена подсолнечника','nuts',584,208,515,200,86,9],
  ['b113','Семена тыквы','nuts',559,302,490,107,60,7],
  ['b114','Семена льна','nuts',534,183,422,289,273,30],
  ['b115','Семена чиа','nuts',486,165,307,421,344,16],
  ['b116','Кунжут','nuts',573,177,497,234,118,11],
  ['b117','Фасоль красная, варёная','legumes',127,87,5,228,64,2],
  ['b118','Фасоль белая, варёная','legumes',139,97,4,251,63,6],
  ['b119','Чечевица, варёная','legumes',116,90,4,201,79,2],
  ['b120','Горох, варёный','legumes',118,83,4,211,83,2],
  ['b121','Нут, варёный','legumes',164,89,26,274,76,7],
  ['b122','Соя, варёная','legumes',173,166,90,99,60,1],
  ['b123','Масло оливковое','oils',884,0,1000,0,0,2],
  ['b124','Масло подсолнечное','oils',884,0,1000,0,0,0],
  ['b125','Масло кокосовое','oils',892,0,990,0,0,0],
  ['b126','Масло льняное','oils',884,0,1000,0,0,0],
  ['b127','Майонез','oils',621,10,670,26,0,635],
  ['b128','Маргарин','oils',717,5,810,5,0,600],
  ['b129','Сало','oils',797,24,890,0,0,14],
  ['b130','Авокадо','oils',160,20,147,85,67,7],
  ['b131','Вода','drinks',0,0,0,0,0,0],
  ['b132','Чай без сахара','drinks',1,0,0,2,0,1],
  ['b133','Кофе без сахара','drinks',2,1,0,3,0,2],
  ['b134','Кофе с молоком','drinks',35,15,14,40,0,25],
  ['b135','Сок яблочный','drinks',46,1,1,113,2,4],
  ['b136','Сок апельсиновый','drinks',45,7,2,104,2,1],
  ['b137','Кола','drinks',42,0,0,106,0,4],
  ['b138','Квас','drinks',30,5,0,60,0,5],
  ['b139','Смузи ягодный','drinks',51,7,3,110,15,2],
  ['b140','Морс клюквенный','drinks',41,1,1,100,1,3],
  ['b141','Сахар','sweets',399,0,0,998,0,1],
  ['b142','Мёд','sweets',304,3,0,824,2,6],
  ['b143','Шоколад тёмный 70%','sweets',598,78,426,459,109,20],
  ['b144','Шоколад молочный','sweets',535,77,297,594,34,79],
  ['b145','Печенье песочное','sweets',417,55,185,580,15,340],
  ['b146','Пряники','sweets',350,48,28,777,12,120],
  ['b147','Варенье','sweets',250,3,1,620,6,10],
  ['b148','Мороженое','sweets',207,35,110,240,5,55],
  ['b149','Зефир','sweets',326,8,1,794,0,10],
  ['b150','Халва','sweets',516,127,299,480,60,55]
];

const PROD_COLUMNS = [
  { name: 'name', type: 'str', label: 'Название', maxLen: 60, required: true },
  { name: 'group', type: 'enum', label: 'Группа', values: PRODUCT_GROUPS.slice(), required: true },
  { name: 'kcal', type: 'int', label: 'Ккал / 100 г', min: 0, max: 999 },
  { name: 'protein', type: 'int', label: 'Белки (0.1 г)', min: 0, max: 1000 },
  { name: 'fat', type: 'int', label: 'Жиры (0.1 г)', min: 0, max: 1000 },
  { name: 'carbs', type: 'int', label: 'Углеводы (0.1 г)', min: 0, max: 1000 },
  { name: 'fiber', type: 'int', label: 'Клетчатка (0.1 г)', min: 0, max: 1000 },
  { name: 'sodium', type: 'int', label: 'Натрий (мг)', min: 0, max: 5000 },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: 300 },
  { name: 'archived', type: 'int', label: 'Архив', min: 0, max: 1 },
  { name: 'created', type: 'date', label: 'Создано' }
];

const INT_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'meal', type: 'enum', label: 'Приём', values: MEALS.slice(), required: true },
  { name: 'product', type: 'str', label: 'Продукт', maxLen: 40, required: true },
  { name: 'grams', type: 'int', label: 'Граммы', min: 1, max: MAX_GRAMS, required: true },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_NOTE },
  { name: 'created', type: 'date', label: 'Создано' }
];

const WATER_COLUMNS = [
  { name: 'date', type: 'date', label: 'Дата', required: true },
  { name: 'ml', type: 'int', label: 'Объём (мл)', min: 0, max: MAX_ML, required: true },
  { name: 'note', type: 'str', label: 'Заметка', maxLen: MAX_NOTE },
  { name: 'created', type: 'date', label: 'Создано' }
];

let ctx = null;
let registered = false;
let lastRegisterError = null;
let lastOpenError = null;
let tableRegistered = false;
let baseIndex = null;

function mod(name) {
  if (!ctx || !ctx.pg) return null;
  const m = ctx.pg.modules;
  if (!m) return null;
  if (typeof m.get === 'function') return m.get(name) || null;
  return m[name] || null;
}

function uiMod() { return mod('ui'); }
function storageMod() { return mod('storage'); }

function versionOf() {
  try { return (ctx && ctx.pg && ctx.pg.version) || '?'; }
  catch (e) { return '?'; }
}

function currentYear() { return (new Date()).getFullYear(); }
function currentMonth() { return (new Date()).getMonth() + 1; }

function currentDateStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = (d.getMonth() + 1 < 10 ? '0' : '') + (d.getMonth() + 1);
  const dd = (d.getDate() < 10 ? '0' : '') + d.getDate();
  return y + '-' + m + '-' + dd;
}

function isDateOk(v) {
  if (typeof v !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const y = parseInt(v.slice(0, 4), 10);
  const m = parseInt(v.slice(5, 7), 10);
  const d = parseInt(v.slice(8, 10), 10);
  if (m < 1 || m > 12) return false;
  if (d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && (dt.getMonth() + 1) === m && dt.getDate() === d;
}

function baseIndexBuild() {
  if (baseIndex) return baseIndex;
  const map = {};
  for (let i = 0; i < BASE_PRODUCTS.length; i++) {
    const t = BASE_PRODUCTS[i];
    map[t[0]] = {
      code: t[0],
      name: t[1],
      group: t[2],
      kcal: t[3],
      protein: t[4],
      fat: t[5],
      carbs: t[6],
      fiber: t[7],
      sodium: t[8],
      user: false
    };
  }
  baseIndex = map;
  return baseIndex;
}

function productIndex(userList) {
  const base = baseIndexBuild();
  const out = {};
  Object.keys(base).forEach(function (k) { out[k] = base[k]; });
  (userList || []).forEach(function (u) {
    out['u:' + u.id] = {
      code: 'u:' + u.id,
      name: u.name,
      group: u.group,
      kcal: u.kcal,
      protein: u.protein,
      fat: u.fat,
      carbs: u.carbs,
      fiber: u.fiber,
      sodium: u.sodium,
      user: true
    };
  });
  return out;
}

function findProduct(code, idx) {
  if (!code) return null;
  return (idx || baseIndexBuild())[code] || null;
}

function computeFromGrams(prod, grams) {
  const g = Number(grams);
  if (!prod || !isFinite(g) || g <= 0) {
    return { grams: 0, kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, sodium: 0 };
  }
  const k = g / 100;
  return {
    grams: g,
    kcal: Math.round(prod.kcal * k),
    protein: prod.protein * k,
    fat: prod.fat * k,
    carbs: prod.carbs * k,
    fiber: prod.fiber * k,
    sodium: prod.sodium * k
  };
}

function sumDay(records, idx) {
  const t = { kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, sodium: 0 };
  (records || []).forEach(function (r) {
    // Приём из рецепта (модуль kitchen): КБЖУ уже посчитаны, в тех же единицах, что computeFromGrams.
    const c = r.__direct ? r.__direct : (idx[r.product] ? computeFromGrams(idx[r.product], r.grams) : null);
    if (!c) return;
    t.kcal += c.kcal;
    t.protein += c.protein;
    t.fat += c.fat;
    t.carbs += c.carbs;
    t.fiber += c.fiber;
    t.sodium += c.sodium;
  });
  return t;
}

function bmr(weightKg, heightCm, ageYears, sex) {
  const w = Number(weightKg), h = Number(heightCm), a = Number(ageYears);
  if (!isFinite(w) || !isFinite(h) || !isFinite(a)) return null;
  if (w <= 0 || h <= 0 || a < 0) return null;
  if (sex === 'female') return 10 * w + 6.25 * h - 5 * a - 161;
  return 10 * w + 6.25 * h - 5 * a + 5;
}

function tdee(bmrValue, factor) {
  const b = Number(bmrValue), f = Number(factor);
  if (!isFinite(b) || !isFinite(f)) return null;
  if (b <= 0 || f <= 0) return null;
  return b * f;
}

function activityFactor(profile) {
  if (!profile) return 1.55;
  const a = profile.activity;
  if (a === 'sedentary') return 1.2;
  if (a === 'light') return 1.375;
  if (a === 'moderate') return 1.55;
  if (a === 'active') return 1.725;
  if (a === 'very_active') return 1.9;
  return 1.55;
}

function proteinNorm(weightKg, activity) {
  const w = Number(weightKg);
  if (!isFinite(w) || w <= 0) return null;
  if (activity === 'sedentary') return w * 0.83;
  if (activity === 'light') return w * 1.0;
  if (activity === 'moderate') return w * 1.4;
  if (activity === 'active') return w * 1.6;
  if (activity === 'very_active') return w * 1.8;
  return w * 0.83;
}

function fatNorm(tdeeKcal) {
  const t = Number(tdeeKcal);
  if (!isFinite(t) || t <= 0) return null;
  return { min: t * 0.20 / 9, max: t * 0.35 / 9 };
}

function waterNorm(sex) {
  return sex === 'female' ? 2000 : 2500;
}

function ageFromBirthdate(birthdate, today) {
  if (!isDateOk(birthdate) || !isDateOk(today)) return null;
  const by = parseInt(birthdate.slice(0, 4), 10);
  const bm = parseInt(birthdate.slice(5, 7), 10);
  const bd = parseInt(birthdate.slice(8, 10), 10);
  const ty = parseInt(today.slice(0, 4), 10);
  const tm = parseInt(today.slice(5, 7), 10);
  const td = parseInt(today.slice(8, 10), 10);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

function sexOf(profile) {
  if (!profile) return 'male';
  return profile.sex === 'female' ? 'female' : 'male';
}

function heightCm(profile) {
  if (profile && typeof profile.height === 'number' && profile.height > 0) return profile.height / 10;
  return null;
}

function fmtTenths(x) {
  return String(Math.round((Number(x) || 0) / 10));
}

function fmtKcal(x) {
  return String(Math.round(Number(x) || 0));
}

function validateProduct(rec) {
  const errs = [];
  const r = rec || {};
  const name = String(r.name == null ? '' : r.name).trim();
  if (!name) errs.push('Название: обязательное поле');
  else if (name.length > 60) errs.push('Название: не длиннее 60 символов');
  if (PRODUCT_GROUPS.indexOf(r.group) < 0) errs.push('Группа: одно из ' + PRODUCT_GROUPS.join(', '));
  for (const k of ['kcal','protein','fat','carbs','fiber','sodium']) {
    if (r[k] == null || String(r[k]) === '') continue;
    const v = Number(r[k]);
    if (!isFinite(v)) { errs.push(k + ': число'); continue; }
    if (v < 0) { errs.push(k + ': неотрицательное число'); continue; }
    if (k === 'kcal' && v > 999) errs.push('ккал: не больше 999');
    if (k !== 'kcal' && k !== 'sodium' && v > 1000) errs.push(k + ': не больше 1000');
    if (k === 'sodium' && v > 5000) errs.push('натрий: не больше 5000');
  }
  return errs;
}

function validateIntake(rec) {
  const errs = [];
  const r = rec || {};
  if (!r.date) errs.push('Дата: обязательное поле');
  else if (!isDateOk(r.date)) errs.push('Дата: укажите дату в формате ГГГГ-ММ-ДД');
  if (MEALS.indexOf(r.meal) < 0) errs.push('Приём: один из ' + MEALS.join(', '));
  if (!r.product) errs.push('Продукт: обязательное поле');
  if (r.grams == null || String(r.grams) === '') errs.push('Граммы: обязательное поле');
  else {
    const v = Number(r.grams);
    if (!isFinite(v) || v <= 0) errs.push('Граммы: положительное число');
    else if (v > MAX_GRAMS) errs.push('Граммы: не больше ' + MAX_GRAMS);
  }
  return errs;
}

function validateWater(rec) {
  const errs = [];
  const r = rec || {};
  if (!r.date) errs.push('Дата: обязательное поле');
  else if (!isDateOk(r.date)) errs.push('Дата: укажите дату в формате ГГГГ-ММ-ДД');
  if (r.ml == null || String(r.ml) === '') errs.push('Объём: обязательное поле');
  else {
    const v = Number(r.ml);
    if (!isFinite(v) || v < 0) errs.push('Объём: неотрицательное число');
    else if (v > MAX_ML) errs.push('Объём: не больше ' + MAX_ML);
  }
  return errs;
}

function defineAll() {
  const storage = storageMod();
  if (!storage || typeof storage.defineTable !== 'function') throw new Error('Модуль storage недоступен');
  storage.defineTable({
    name: TABLE_PRODUCTS,
    title: 'Продукты',
    folder: FOLDER_PRODUCTS,
    columns: PROD_COLUMNS,
    version: 1,
    history: [],
    idPrefix: 'npr'
  });
  storage.defineTable({
    name: TABLE_INTAKES,
    title: 'Приёмы пищи',
    folder: FOLDER_INTAKES,
    columns: INT_COLUMNS,
    version: 1,
    history: [],
    idPrefix: 'ni'
  });
  storage.defineTable({
    name: TABLE_WATER,
    title: 'Вода',
    folder: FOLDER_WATER,
    columns: WATER_COLUMNS,
    version: 1,
    history: [],
    idPrefix: 'nw'
  });
  tableRegistered = true;
}

async function loadAll() {
  const storage = storageMod();
  const tProd = await storage.open(TABLE_PRODUCTS, CANONICAL_YEAR);
  const products = tProd.all();
  const tInt = await storage.open(TABLE_INTAKES, currentYear());
  const intakes = tInt.all();
  const tWat = await storage.open(TABLE_WATER, currentYear());
  const water = tWat.all();
  return { products: products, intakes: intakes, water: water, recipeMeals: await loadRecipeMeals(storage) };
}

/* Приёмы, записанные кнопкой «Съел» у рецепта (таблицы модуля kitchen), в виде записей для sumDay. */
async function loadRecipeMeals(storage) {
  let log = [];
  let recipes = [];
  try { log = (await storage.open('nutrition.recipe_log', currentYear())).all(); } catch (e) { log = []; }
  try { recipes = (await storage.open('nutrition.recipes', CANONICAL_YEAR)).all(); } catch (e) { recipes = []; }
  const catById = {};
  recipes.forEach(function (x) { catById[x.id] = x.category; });
  return log.map(function (r) {
    const cat = catById[r.recipe];
    return {
      date: r.date,
      meal: MEALS.indexOf(cat) >= 0 ? cat : 'snack',
      __direct: {
        kcal: Number(r.calories) || 0,
        protein: (Number(r.protein) || 0) * 10,
        fat: (Number(r.fat) || 0) * 10,
        carbs: (Number(r.carbs) || 0) * 10,
        fiber: 0,
        sodium: 0
      }
    };
  });
}

async function addProduct(data) {
  const errs = validateProduct(data);
  if (errs.length) return { ok: false, errors: errs };
  try {
    const storage = storageMod();
    const t = await storage.open(TABLE_PRODUCTS, CANONICAL_YEAR);
    const rec = t.add({
      name: String(data.name).trim(),
      group: data.group,
      kcal: Math.round(Number(data.kcal) || 0),
      protein: Math.round((Number(data.protein) || 0) * 10),
      fat: Math.round((Number(data.fat) || 0) * 10),
      carbs: Math.round((Number(data.carbs) || 0) * 10),
      fiber: Math.round((Number(data.fiber) || 0) * 10),
      sodium: Math.round(Number(data.sodium) || 0),
      note: data.note ? String(data.note).slice(0, 300) : '',
      archived: 0,
      created: currentDateStr()
    });
    t.flush();
    return { ok: true, record: rec };
  } catch (e) {
    return { ok: false, errors: [String(e && e.message || e)] };
  }
}

async function addIntake(data) {
  const errs = validateIntake(data);
  if (errs.length) return { ok: false, errors: errs };
  try {
    const storage = storageMod();
    const y = parseInt(String(data.date).slice(0, 4), 10);
    const t = await storage.open(TABLE_INTAKES, y);
    const rec = t.add({
      date: data.date,
      meal: data.meal,
      product: String(data.product).slice(0, 40),
      grams: Math.round(Number(data.grams)),
      note: data.note ? String(data.note).slice(0, MAX_NOTE) : '',
      created: currentDateStr()
    });
    t.flush();
    return { ok: true, record: rec };
  } catch (e) {
    return { ok: false, errors: [String(e && e.message || e)] };
  }
}

async function deleteIntake(id, date) {
  try {
    const storage = storageMod();
    const y = parseInt(String(date || currentDateStr()).slice(0, 4), 10);
    const t = await storage.open(TABLE_INTAKES, y);
    t.remove(id);
    t.flush();
    return { ok: true };
  } catch (e) {
    return { ok: false, errors: [String(e && e.message || e)] };
  }
}

async function addWaterQuick(date, ml) {
  const errs = validateWater({ date: date, ml: ml });
  if (errs.length) return { ok: false, errors: errs };
  try {
    const storage = storageMod();
    const y = parseInt(String(date).slice(0, 4), 10);
    const t = await storage.open(TABLE_WATER, y);
    const existing = t.all().filter(function (w) { return w.date === date; })[0];
    let rec;
    if (existing) {
      const newMl = Math.min(MAX_ML, (Number(existing.ml) || 0) + Math.round(Number(ml)));
      rec = t.update(existing.id, { ml: newMl });
    } else {
      rec = t.add({
        date: date,
        ml: Math.round(Number(ml)),
        note: '',
        created: currentDateStr()
      });
    }
    t.flush();
    return { ok: true, record: rec };
  } catch (e) {
    return { ok: false, errors: [String(e && e.message || e)] };
  }
}

async function setWater(date, ml) {
  const errs = validateWater({ date: date, ml: ml });
  if (errs.length) return { ok: false, errors: errs };
  try {
    const storage = storageMod();
    const y = parseInt(String(date).slice(0, 4), 10);
    const t = await storage.open(TABLE_WATER, y);
    const existing = t.all().filter(function (w) { return w.date === date; })[0];
    let rec;
    if (existing) {
      rec = t.update(existing.id, { ml: Math.round(Number(ml)) });
    } else {
      rec = t.add({ date: date, ml: Math.round(Number(ml)), note: '', created: currentDateStr() });
    }
    t.flush();
    return { ok: true, record: rec };
  } catch (e) {
    return { ok: false, errors: [String(e && e.message || e)] };
  }
}

async function latestWeightKg() {
  const body = mod('body');
  if (!body) return null;
  try {
    let list = null;
    if (typeof body.listAllMeasures === 'function') {
      list = await Promise.resolve(body.listAllMeasures());
    }
    if (!list || !list.length) return null;
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      if (r && typeof r.weight === 'number' && r.weight > 0) return r.weight / 10;
    }
  } catch (e) {}
  return null;
}

function copyText(t) {
  try {
    if (ctx && typeof ctx.copyText === 'function') return ctx.copyText(t);
  } catch (e) {}
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard) return navigator.clipboard.writeText(t);
  } catch (e) {}
  return Promise.resolve(false);
}

function buildReport(results) {
  const ok = results.filter(function (r) { return r.ok; }).length;
  const lines = [];
  lines.push('САМОТЕСТ ПИТАНИЯ');
  lines.push('Версия плагина: ' + versionOf());
  lines.push('РЕЗУЛЬТАТ: ' + ok + ' из ' + results.length);
  lines.push('');
  results.forEach(function (r, i) {
    lines.push((r.ok ? 'OK ' : 'ОШИБКА ') + (i + 1) + '. ' + r.name + (r.detail ? ' :: ' + r.detail : ''));
  });
  return lines.join('\n');
}

function openReport() {
  const ui = uiMod();
  if (!ui) { alert('Модуль ui не загружен'); return; }
  selfTest().then(function (results) {
    const text = buildReport(results);
    let modal = null;
    modal = ui.openModal({
      title: 'Самотест питания',
      width: 720,
      content: function (body) {
        body.appendChild(ui.h('div', { class: 'kai-report', text: text }));
      },
      buttons: [
        { label: 'Копировать отчёт', kind: 'primary', onClick: function () { copyText(text); } },
        { label: 'Закрыть', kind: 'ghost', onClick: function () { if (modal) modal.close(); } }
      ]
    });
  });
}

async function selfTest() {
  const results = [];
  function eq(name, actual, expected) {
    const ok = actual === expected;
    results.push({
      ok: ok,
      name: name,
      detail: ok ? String(actual) : ('получено ' + JSON.stringify(actual) + ', ожидалось ' + JSON.stringify(expected))
    });
  }
  function truthy(name, actual, detail) {
    results.push({ ok: !!actual, name: name, detail: actual ? (detail || String(actual)) : 'не выполнено' });
  }
  function near(name, actual, expected, eps) {
    const ok = Math.abs(Number(actual) - Number(expected)) <= (eps || 0.001);
    results.push({ ok: ok, name: name, detail: ok ? String(actual) : ('получено ' + actual + ', ожидалось ~' + expected) });
  }

  try { defineAll(); } catch (e) { lastRegisterError = String(e && e.message || e); }

  eq('BASE_PRODUCTS: 150 продуктов', BASE_PRODUCTS.length, 150);

  (function () {
    const set = {};
    let dup = 0;
    BASE_PRODUCTS.forEach(function (t) { if (set[t[0]]) dup++; set[t[0]] = 1; });
    eq('Коды продуктов уникальны', dup, 0);
  })();

  (function () {
    let all = true;
    BASE_PRODUCTS.forEach(function (t) { if (String(t[0]).charAt(0) !== 'b') all = false; });
    truthy('Все коды начинаются с b', all, 'все корректны');
  })();

  (function () {
    let all = true;
    BASE_PRODUCTS.forEach(function (t) { if (PRODUCT_GROUPS.indexOf(t[2]) < 0) all = false; });
    truthy('Все группы корректны', all, 'все в списке');
  })();

  eq('Групп продуктов: 14', PRODUCT_GROUPS.length, 14);
  eq('Приёмов пищи: 4', MEALS.length, 4);
  eq('Приёмы: завтрак, обед, ужин, перекус', MEALS.join(','), 'breakfast,lunch,dinner,snack');

  const idx = productIndex([]);
  truthy('findProduct b01 найден', !!idx['b01'], idx['b01'] ? idx['b01'].name : '—');
  eq('b01 группа = meat', idx['b01'].group, 'meat');
  eq('b01 ккал = 165', idx['b01'].kcal, 165);
  eq('b01 белок = 310 (десятых)', idx['b01'].protein, 310);
  eq('findProduct xxx = null', findProduct('xxx', idx), null);

  const c1 = computeFromGrams(idx['b01'], 100);
  eq('compute b01 100 г: ккал = 165', c1.kcal, 165);
  eq('compute b01 100 г: белок = 310', c1.protein, 310);
  eq('compute b01 100 г: жир = 36', c1.fat, 36);

  const c2 = computeFromGrams(idx['b01'], 200);
  eq('compute b01 200 г: ккал = 330', c2.kcal, 330);
  eq('compute b01 200 г: белок = 620', c2.protein, 620);

  const c0 = computeFromGrams(idx['b01'], 0);
  eq('compute 0 г: ккал = 0', c0.kcal, 0);
  eq('compute negative g: ккал = 0', computeFromGrams(idx['b01'], -50).kcal, 0);

  eq('sumDay пусто: ккал = 0', sumDay([], idx).kcal, 0);
  eq('sumDay one b01 100: ккал = 165', sumDay([{ product: 'b01', grams: 100 }], idx).kcal, 165);
  eq('sumDay one b01 100: белок = 310', sumDay([{ product: 'b01', grams: 100 }], idx).protein, 310);

  near('BMR М 70/175/30 = 1648.75', bmr(70, 175, 30, 'male'), 1648.75, 0.01);
  near('BMR Ж 60/165/30 = 1320.25', bmr(60, 165, 30, 'female'), 1320.25, 0.01);

  near('TDEE(1648.75, 1.55) = 2555.56', tdee(1648.75, 1.55), 2555.56, 0.01);
  near('TDEE(1648.75, 1.2) = 1978.5', tdee(1648.75, 1.2), 1978.5, 0.01);

  near('proteinNorm(70, sedentary) = 58.1', proteinNorm(70, 'sedentary'), 58.1, 0.01);
  near('proteinNorm(70, moderate) = 98', proteinNorm(70, 'moderate'), 98, 0.01);
  near('proteinNorm(70, very_active) = 126', proteinNorm(70, 'very_active'), 126, 0.01);

  const fn = fatNorm(2555.56);
  near('fatNorm min ~56.8', fn.min, 56.8, 0.1);
  near('fatNorm max ~99.4', fn.max, 99.4, 0.1);

  eq('waterNorm М = 2500', waterNorm('male'), 2500);
  eq('waterNorm Ж = 2000', waterNorm('female'), 2000);

  eq('ageFromBirthdate 2000-06-15 / 2026-06-15 = 26', ageFromBirthdate('2000-06-15', '2026-06-15'), 26);
  eq('ageFromBirthdate 2000-06-16 / 2026-06-15 = 25', ageFromBirthdate('2000-06-16', '2026-06-15'), 25);
  eq('ageFromBirthdate 2000-06-15 / 2026-06-14 = 25', ageFromBirthdate('2000-06-15', '2026-06-14'), 25);

  eq('isDateOk 2026-11-24 = true', isDateOk('2026-11-24'), true);
  eq('isDateOk 2026-13-01 = false', isDateOk('2026-13-01'), false);
  eq('isDateOk 2026-02-30 = false', isDateOk('2026-02-30'), false);

  eq('validateProduct коррект', validateProduct({ name: 'Тест', group: 'meat', kcal: 200, protein: 20, fat: 10, carbs: 5, fiber: 0, sodium: 50 }).length, 0);
  truthy('validateProduct без имени', validateProduct({ group: 'meat' }).length > 0, 'есть ошибки');
  truthy('validateProduct без группы', validateProduct({ name: 'X' }).length > 0, 'есть ошибки');
  truthy('validateProduct отрицательные ккал', validateProduct({ name: 'X', group: 'meat', kcal: -1 }).length > 0, 'есть ошибки');

  eq('validateIntake коррект', validateIntake({ date: '2026-11-24', meal: 'breakfast', product: 'b01', grams: 100 }).length, 0);
  truthy('validateIntake без даты', validateIntake({ meal: 'breakfast', product: 'b01', grams: 100 }).length > 0, 'есть ошибки');
  truthy('validateIntake без приёма', validateIntake({ date: '2026-11-24', product: 'b01', grams: 100 }).length > 0, 'есть ошибки');
  truthy('validateIntake без продукта', validateIntake({ date: '2026-11-24', meal: 'breakfast', grams: 100 }).length > 0, 'есть ошибки');
  truthy('validateIntake граммы 0', validateIntake({ date: '2026-11-24', meal: 'breakfast', product: 'b01', grams: 0 }).length > 0, 'есть ошибки');
  truthy('validateIntake граммы > 5000', validateIntake({ date: '2026-11-24', meal: 'breakfast', product: 'b01', grams: 5001 }).length > 0, 'есть ошибки');

  eq('validateWater коррект', validateWater({ date: '2026-11-24', ml: 500 }).length, 0);
  truthy('validateWater мл -1', validateWater({ date: '2026-11-24', ml: -1 }).length > 0, 'есть ошибки');
  truthy('validateWater мл > 20000', validateWater({ date: '2026-11-24', ml: 50000 }).length > 0, 'есть ошибки');

  try {
    const storage = storageMod();
    if (storage) {
      await storage.open(TABLE_PRODUCTS, CANONICAL_YEAR);
      results.push({ ok: true, name: 'Таблица nutrition.products открывается', detail: 'ок' });
    } else {
      results.push({ ok: false, name: 'Таблица nutrition.products открывается', detail: 'storage недоступен' });
    }
  } catch (e) {
    results.push({ ok: false, name: 'Таблица nutrition.products открывается', detail: String(e && e.message || e) });
  }

  try {
    const storage = storageMod();
    if (storage) {
      await storage.open(TABLE_INTAKES, currentYear());
      results.push({ ok: true, name: 'Таблица nutrition.intakes открывается', detail: 'ок' });
    } else {
      results.push({ ok: false, name: 'Таблица nutrition.intakes открывается', detail: 'storage недоступен' });
    }
  } catch (e) {
    results.push({ ok: false, name: 'Таблица nutrition.intakes открывается', detail: String(e && e.message || e) });
  }

  try {
    const storage = storageMod();
    if (storage) {
      await storage.open(TABLE_WATER, currentYear());
      results.push({ ok: true, name: 'Таблица nutrition.water открывается', detail: 'ок' });
    } else {
      results.push({ ok: false, name: 'Таблица nutrition.water открывается', detail: 'storage недоступен' });
    }
  } catch (e) {
    results.push({ ok: false, name: 'Таблица nutrition.water открывается', detail: String(e && e.message || e) });
  }

  results.push({ ok: tableRegistered, name: 'defineTable питания зарегистрирована', detail: tableRegistered ? 'ок' : (lastRegisterError || 'нет') });

  return results;
}

function renderEmpty(ui, body, msg) {
  const card = ui.card({ title: 'Пусто', icon: 'info' });
  card.appendChild(ui.h('div', { class: 'kai-hint', text: msg }));
  body.appendChild(card);
}

function field(ui, label, inputEl, hint) {
  const wrap = ui.h('div', { class: 'kai-field' });
  wrap.appendChild(ui.h('div', { class: 'kai-field-label', text: label }));
  wrap.appendChild(inputEl);
  if (hint) wrap.appendChild(ui.h('div', { class: 'kai-field-hint', text: hint }));
  return wrap;
}

function escapeXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function ringSvg(opts) {
  const size = opts.size || 200;
  const stroke = opts.stroke || 14;
  const r = (size - stroke) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, Number(opts.value) || 0));
  const offset = c * (1 - v);
  const color = opts.color || 'var(--kai-accent)';
  const track = opts.track || 'var(--kai-line-1)';
  const bigSize = Math.round(size * 0.16);
  const smallSize = Math.round(size * 0.075);
  const bigY = cy + bigSize * 0.28;
  const smallY = bigY + smallSize + 6;
  let s = '';
  s += '<svg viewBox="0 0 ' + size + ' ' + size + '" preserveAspectRatio="xMidYMid meet" class="kai-svg">';
  s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + track + '" stroke-width="' + stroke + '"/>';
  if (v > 0) {
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="' + stroke
      + '" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2)
      + '" stroke-linecap="round" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>';
  }
  if (opts.big) {
    s += '<text x="' + cx + '" y="' + bigY + '" text-anchor="middle" fill="var(--kai-text-1)" '
      + 'font-size="' + bigSize + '" font-weight="700">' + escapeXml(opts.big) + '</text>';
  }
  if (opts.small) {
    s += '<text x="' + cx + '" y="' + smallY + '" text-anchor="middle" fill="var(--kai-text-3)" '
      + 'font-size="' + smallSize + '">' + escapeXml(opts.small) + '</text>';
  }
  s += '</svg>';
  return s;
}

function startOfWeekLocal(dateStr) {
  const y = parseInt(String(dateStr).slice(0, 4), 10);
  const m = parseInt(String(dateStr).slice(5, 7), 10);
  const d = parseInt(String(dateStr).slice(8, 10), 10);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay();
  const diff = dow === 0 ? 6 : dow - 1;
  const monday = new Date(y, m - 1, d - diff);
  const yy = monday.getFullYear();
  const mm = monday.getMonth() + 1;
  const dd = monday.getDate();
  return yy + '-' + (mm < 10 ? '0' : '') + mm + '-' + (dd < 10 ? '0' : '') + dd;
}

function weekDays(dateStr) {
  const start = startOfWeekLocal(dateStr);
  const y = parseInt(start.slice(0, 4), 10);
  const m = parseInt(start.slice(5, 7), 10);
  const d = parseInt(start.slice(8, 10), 10);
  const shortNames = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  const out = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(y, m - 1, d + i);
    const yy = dt.getFullYear();
    const mm = dt.getMonth() + 1;
    const dd = dt.getDate();
    out.push({
      date: yy + '-' + (mm < 10 ? '0' : '') + mm + '-' + (dd < 10 ? '0' : '') + dd,
      label: shortNames[i],
      num: dd
    });
  }
  return out;
}

function macroCell(ui, name, value, norm, ratio, color) {
  const wrap = ui.h('div', { class: 'kai-macro' });
  const ringWrap = ui.h('div', { class: 'kai-ring-mini' });
  setMarkup(ringWrap, ringSvg({
    value: ratio,
    size: 84,
    stroke: 8,
    big: value,
    small: '',
    color: color,
    track: 'var(--kai-line-1)'
  }));
  wrap.appendChild(ringWrap);
  wrap.appendChild(ui.h('div', { class: 'kai-macro-name', text: name + ' · ' + norm }));
  return wrap;
}

function renderWeekGrid(ui, intakes, idx, today) {
  const days = weekDays(today);
  const wrap = ui.h('div', { class: 'kai-week' });
  wrap.appendChild(ui.h('div', { class: 'kai-week-head kai-week-corner' }));
  days.forEach(function (d) {
    const head = ui.h('div', { class: 'kai-week-head' + (d.date === today ? ' kai-week-today' : '') });
    head.appendChild(ui.h('div', { class: 'kai-week-dow', text: d.label }));
    head.appendChild(ui.h('div', { class: 'kai-week-num', text: String(d.num) }));
    wrap.appendChild(head);
  });
  MEALS.forEach(function (meal) {
    wrap.appendChild(ui.h('div', { class: 'kai-week-cell kai-week-meal', text: MEAL_NAMES[meal] }));
    days.forEach(function (d) {
      const list = intakes.filter(function (r) { return r.date === d.date && r.meal === meal; });
      const sub = sumDay(list, idx);
      const cls = 'kai-week-cell'
        + (d.date === today ? ' kai-week-today' : '')
        + (sub.kcal === 0 ? ' kai-week-empty' : '');
      const cell = ui.h('div', { class: cls });
      cell.appendChild(ui.h('div', { class: 'kai-week-kcal', text: sub.kcal === 0 ? '·' : fmtKcal(sub.kcal) }));
      wrap.appendChild(cell);
    });
  });
  return wrap;
}

async function renderNutrition(bodyEl) {
  const ui = uiMod();
  if (!ui || !bodyEl) return;
  ui.clear(bodyEl);

  try { defineAll(); } catch (e) { lastRegisterError = String(e && e.message || e); }

  let data;
  try {
    data = await loadAll();
  } catch (e) {
    lastOpenError = String(e && e.message || e);
    const heroErr = ui.h('div', { class: 'kai-hero' });
    heroErr.appendChild(ui.h('div', { class: 'kai-hero-title', text: 'Питание' }));
    bodyEl.appendChild(heroErr);
    renderEmpty(ui, bodyEl, 'Не удалось загрузить таблицы: ' + lastOpenError);
    return;
  }

  const profileMod = mod('profile');
  const profile = (profileMod && typeof profileMod.current === 'function') ? profileMod.current() : null;
  const weightKg = await latestWeightKg();

  const today = currentDateStr();
  const idx = productIndex(data.products);
  const allMeals = data.intakes.concat(data.recipeMeals || []);
  const totalToday = sumDay(allMeals.filter(function (r) { return r.date === today; }), idx);
  const waterRec = data.water.filter(function (w) { return w.date === today; })[0];
  const waterToday = waterRec ? (Number(waterRec.ml) || 0) : 0;

  const sex = sexOf(profile);
  const age = (profile && profile.birthdate) ? ageFromBirthdate(profile.birthdate, today) : null;
  const hCm = heightCm(profile);
  const act = profile && profile.activity ? profile.activity : 'moderate';

  const bmrV = (weightKg && hCm && age != null) ? bmr(weightKg, hCm, age, sex) : null;
  const tdeeV = bmrV ? tdee(bmrV, activityFactor(profile)) : null;
  const proteinV = weightKg ? proteinNorm(weightKg, act) : null;
  const fatV = tdeeV ? fatNorm(tdeeV) : null;
  const waterV = waterNorm(sex);

  const hero = ui.h('div', { class: 'kai-hero' });
  hero.appendChild(ui.h('div', { class: 'kai-hero-title', text: 'Питание' }));
  hero.appendChild(ui.h('div', { class: 'kai-hero-text', text: 'Приёмы, КБЖУ, вода' }));
  bodyEl.appendChild(hero);

  const visualCard = ui.card({ title: 'Сегодня', subtitle: today, icon: 'flask', class: 'kai-mt' });
  const visualRow = ui.h('div', { class: 'kai-visual-row' });

  const calRatio = (tdeeV && tdeeV > 0) ? (totalToday.kcal / tdeeV) : 0;
  const calColor = calRatio > 1 ? 'var(--kai-warn)' : 'var(--kai-accent)';
  const calWrap = ui.h('div', { class: 'kai-ring-big' });
  setMarkup(calWrap, ringSvg({
    value: calRatio,
    size: 200,
    stroke: 14,
    big: fmtKcal(totalToday.kcal),
    small: tdeeV ? ('из ' + Math.round(tdeeV) + ' ккал') : 'нет нормы',
    color: calColor,
    track: 'var(--kai-line-1)'
  }));
  visualRow.appendChild(calWrap);

  const macrosWrap = ui.h('div', { class: 'kai-macros' });
  macrosWrap.appendChild(macroCell(
    ui, 'Белки', fmtTenths(totalToday.protein),
    proteinV ? Math.round(proteinV) + ' г' : '—',
    proteinV ? (totalToday.protein / 10) / proteinV : 0,
    '#3b82f6'
  ));
  macrosWrap.appendChild(macroCell(
    ui, 'Жиры', fmtTenths(totalToday.fat),
    fatV ? (Math.round(fatV.min) + '–' + Math.round(fatV.max) + ' г') : '—',
    (fatV && fatV.max > 0) ? (totalToday.fat / 10) / fatV.max : 0,
    '#f59e0b'
  ));
  macrosWrap.appendChild(macroCell(
    ui, 'Углеводы', fmtTenths(totalToday.carbs),
    '—', 0, '#10b981'
  ));
  visualRow.appendChild(macrosWrap);
  visualCard.appendChild(visualRow);
  bodyEl.appendChild(visualCard);

  const actions = ui.h('div', { class: 'kai-row kai-mt' });
  actions.appendChild(ui.button('Записать приём', { kind: 'primary', onClick: function () { openIntakeModal(null, idx); } }));
  actions.appendChild(ui.button('Вода +250 мл', { kind: 'ghost', onClick: async function () {
    await addWaterQuick(today, 250);
    refreshSection();
  } }));
  actions.appendChild(ui.button('Задать воду', { kind: 'ghost', onClick: function () { openWaterModal(today, waterToday); } }));
  actions.appendChild(ui.button('Новый продукт', { kind: 'ghost', onClick: function () { openProductModal(); } }));
  bodyEl.appendChild(actions);

  const waterCard = ui.card({ title: 'Вода', subtitle: 'за сегодня', icon: 'pill', class: 'kai-mt' });
  const waterRow = ui.h('div', { class: 'kai-kv' });
  waterRow.appendChild(ui.h('div', { class: 'kai-kv-k', text: Math.round(waterToday) + ' мл' }));
  waterRow.appendChild(ui.h('div', { class: 'kai-kv-v', text: 'из ' + waterV + ' мл' }));
  waterCard.appendChild(waterRow);
  const pct = waterV > 0 ? Math.min(1, waterToday / waterV) : 0;
  waterCard.appendChild(ui.bar({ value: pct, height: 8 }));
  bodyEl.appendChild(waterCard);

  const weekCard = ui.card({ title: 'Неделя', subtitle: '23.11 – 29.11', icon: 'book', class: 'kai-mt' });
  weekCard.appendChild(renderWeekGrid(ui, allMeals, idx, today));
  bodyEl.appendChild(weekCard);

  const normCard = ui.card({ title: 'Норма', subtitle: 'Миффлин — Сан-Жеор', icon: 'info', class: 'kai-mt' });
  if (age != null && age < 18) {
    normCard.appendChild(ui.h('div', { class: 'kai-hint', text: 'До 18 лет учитываем только съеденное. Нормы не рассчитываются.' }));
  } else if (bmrV == null || tdeeV == null || !weightKg) {
    normCard.appendChild(ui.h('div', { class: 'kai-hint', text: 'Заполните профиль и внесите вес в «Тело».' }));
  } else {
    const pairs = [
      ['Обмен (BMR)', Math.round(bmrV) + ' ккал'],
      ['Расход (TDEE)', Math.round(tdeeV) + ' ккал'],
      ['Белок', Math.round(proteinV) + ' г'],
      ['Жиры', Math.round(fatV.min) + '–' + Math.round(fatV.max) + ' г'],
      ['Клетчатка', FIBER_NORM + ' г'],
      ['Вода', waterV + ' мл'],
      ['Натрий', 'до ' + SODIUM_NORM_MG + ' мг']
    ];
    pairs.forEach(function (kv) {
      const row = ui.h('div', { class: 'kai-kv' });
      row.appendChild(ui.h('div', { class: 'kai-kv-k', text: kv[0] }));
      row.appendChild(ui.h('div', { class: 'kai-kv-v', text: kv[1] }));
      normCard.appendChild(row);
    });
  }
  bodyEl.appendChild(normCard);

  if (data.products.length > 0) {
    const myCard = ui.card({ title: 'Мои продукты', subtitle: data.products.length + ' шт.', icon: 'book', class: 'kai-mt' });
    data.products.slice(0, 10).forEach(function (p) {
      const row = ui.h('div', { class: 'kai-kv' });
      row.appendChild(ui.h('div', { class: 'kai-kv-k', text: p.name + ' · ' + (PRODUCT_GROUP_NAMES[p.group] || p.group) }));
      row.appendChild(ui.h('div', { class: 'kai-kv-v', text: p.kcal + ' ккал / 100 г' }));
      myCard.appendChild(row);
    });
    bodyEl.appendChild(myCard);
  }
}
function openProductModal() {
  const ui = uiMod();
  if (!ui) return;
  let saveFn = null;

  ui.openModal({
    title: 'Новый продукт',
    width: 560,
    content: function (body, close) {
      const errBox = ui.h('div', { class: 'kai-field-error' });
      body.appendChild(errBox);

      const nameInput = ui.h('input', { class: 'kai-input', type: 'text', placeholder: 'Например: Творог 3%' });
      const groupSel = ui.h('select', { class: 'kai-input' });
      PRODUCT_GROUPS.forEach(function (g) {
        groupSel.appendChild(ui.h('option', { value: g, text: PRODUCT_GROUP_NAMES[g] }));
      });
      const kcalIn = ui.h('input', { class: 'kai-input', type: 'text', value: '0' });
      const protIn = ui.h('input', { class: 'kai-input', type: 'text', value: '0' });
      const fatIn = ui.h('input', { class: 'kai-input', type: 'text', value: '0' });
      const carbIn = ui.h('input', { class: 'kai-input', type: 'text', value: '0' });
      const fibIn = ui.h('input', { class: 'kai-input', type: 'text', value: '0' });
      const naIn = ui.h('input', { class: 'kai-input', type: 'text', value: '0' });

      body.appendChild(field(ui, 'Название', nameInput));
      body.appendChild(field(ui, 'Группа', groupSel));
      body.appendChild(field(ui, 'Калории (на 100 г)', kcalIn));
      body.appendChild(field(ui, 'Белки (г)', protIn));
      body.appendChild(field(ui, 'Жиры (г)', fatIn));
      body.appendChild(field(ui, 'Углеводы (г)', carbIn));
      body.appendChild(field(ui, 'Клетчатка (г)', fibIn));
      body.appendChild(field(ui, 'Натрий (мг)', naIn));

      saveFn = async function () {
        errBox.textContent = '';
        const num = function (s) { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) ? v : 0; };
        const payload = {
          name: nameInput.value,
          group: groupSel.value,
          kcal: num(kcalIn.value),
          protein: num(protIn.value),
          fat: num(fatIn.value),
          carbs: num(carbIn.value),
          fiber: num(fibIn.value),
          sodium: num(naIn.value)
        };
        const r = await addProduct(payload);
        if (!r.ok) { errBox.textContent = (r.errors || []).join('; '); return false; }
        close();
        refreshSection();
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openIntakeModal(editRec, idx) {
  const ui = uiMod();
  if (!ui) return;
  let saveFn = null;

  ui.openModal({
    title: editRec ? 'Изменить приём' : 'Записать приём',
    width: 560,
    content: function (body, close) {
      const errBox = ui.h('div', { class: 'kai-field-error' });
      body.appendChild(errBox);

      const dateInput = ui.h('input', { class: 'kai-input', type: 'text', value: editRec ? editRec.date : currentDateStr() });
      const mealSel = ui.h('select', { class: 'kai-input' });
      MEALS.forEach(function (m) {
        const opt = ui.h('option', { value: m, text: MEAL_NAMES[m] });
        if (editRec && editRec.meal === m) opt.selected = true;
        mealSel.appendChild(opt);
      });
      const prodSel = ui.h('select', { class: 'kai-input' });
      const sorted = Object.keys(idx).map(function (k) { return idx[k]; });
      sorted.sort(function (a, b) { return a.name.localeCompare(b.name); });
      sorted.forEach(function (p) {
        const opt = ui.h('option', { value: p.code, text: p.name + ' · ' + p.kcal + ' ккал' });
        if (editRec && editRec.product === p.code) opt.selected = true;
        prodSel.appendChild(opt);
      });
      const gramsIn = ui.h('input', { class: 'kai-input', type: 'text', value: editRec ? String(editRec.grams) : '100' });
      const noteIn = ui.h('input', { class: 'kai-input', type: 'text', value: editRec ? (editRec.note || '') : '' });

      body.appendChild(field(ui, 'Дата', dateInput));
      body.appendChild(field(ui, 'Приём', mealSel));
      body.appendChild(field(ui, 'Продукт', prodSel));
      body.appendChild(field(ui, 'Граммы', gramsIn, 'Например: 150'));
      body.appendChild(field(ui, 'Заметка', noteIn));

      saveFn = async function () {
        errBox.textContent = '';
        const payload = {
          date: String(dateInput.value || '').trim(),
          meal: mealSel.value,
          product: prodSel.value,
          grams: parseInt(String(gramsIn.value || '0'), 10),
          note: String(noteIn.value || '')
        };
        const r = await addIntake(payload);
        if (!r.ok) { errBox.textContent = (r.errors || []).join('; '); return false; }
        close();
        refreshSection();
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function openWaterModal(date, currentMl) {
  const ui = uiMod();
  if (!ui) return;
  let saveFn = null;

  ui.openModal({
    title: 'Вода за день',
    width: 420,
    content: function (body, close) {
      const errBox = ui.h('div', { class: 'kai-field-error' });
      body.appendChild(errBox);

      const dateInput = ui.h('input', { class: 'kai-input', type: 'text', value: date });
      const mlInput = ui.h('input', { class: 'kai-input', type: 'text', value: String(currentMl || 0) });

      body.appendChild(field(ui, 'Дата', dateInput));
      body.appendChild(field(ui, 'Объём (мл)', mlInput, 'Например: 1750'));

      saveFn = async function () {
        errBox.textContent = '';
        const r = await setWater(String(dateInput.value || '').trim(), parseInt(String(mlInput.value || '0'), 10));
        if (!r.ok) { errBox.textContent = (r.errors || []).join('; '); return false; }
        close();
        refreshSection();
        return true;
      };
    },
    buttons: [
      { label: 'Отмена', kind: 'ghost' },
      { label: 'Сохранить', kind: 'primary', onClick: function () { if (saveFn) saveFn(); } }
    ]
  });
}

function refreshSection() {
  const views = mod('views');
  if (views && typeof views.openMain === 'function') {
    try { views.openMain('nutrition'); } catch (e) {}
  }
}

function register() {
  const views = mod('views');
  if (!views || typeof views.registerSection !== 'function') return;
  views.registerSection({
    id: 'nutrition',
    group: 'life',
    title: 'Питание',
    icon: 'book',
    order: 50,
    render: function (body) { return renderNutrition(body); }
  });
  registered = true;
}

function init(plugin) {
  ctx = plugin;
  try { baseIndexBuild(); } catch (e) {}
  try { defineAll(); } catch (e) { lastRegisterError = String(e && e.message || e); }
  try { register(); } catch (e) { lastRegisterError = String(e && e.message || e); }
  try {
    if (plugin && typeof plugin.addCommand === 'function') {
      plugin.addCommand({
        id: 'nutrition-selftest',
        name: 'Самотест питания',
        callback: function () { openReport(); }
      });
    }
  } catch (e) {}
}

function dispose() {
  ctx = null;
  registered = false;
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
  selfTest: selfTest,
  openReport: openReport,
  renderNutrition: renderNutrition,
  defineAll: defineAll,
  loadAll: loadAll,
  productIndex: productIndex,
  findProduct: findProduct,
  computeFromGrams: computeFromGrams,
  sumDay: sumDay,
  bmr: bmr,
  tdee: tdee,
  activityFactor: activityFactor,
  proteinNorm: proteinNorm,
  fatNorm: fatNorm,
  waterNorm: waterNorm,
  ageFromBirthdate: ageFromBirthdate,
  sexOf: sexOf,
  heightCm: heightCm,
  validateProduct: validateProduct,
  validateIntake: validateIntake,
  validateWater: validateWater,
  addProduct: addProduct,
  addIntake: addIntake,
  deleteIntake: deleteIntake,
  addWaterQuick: addWaterQuick,
  setWater: setWater,
  isDateOk: isDateOk,
  currentDateStr: currentDateStr,
  PRODUCT_GROUPS: PRODUCT_GROUPS,
  PRODUCT_GROUP_NAMES: PRODUCT_GROUP_NAMES,
  MEALS: MEALS,
  MEAL_NAMES: MEAL_NAMES,
  BASE_PRODUCTS: BASE_PRODUCTS,
  FIBER_NORM: FIBER_NORM,
  SODIUM_NORM_MG: SODIUM_NORM_MG,
  MAX_ML: MAX_ML,
  MAX_GRAMS: MAX_GRAMS,
  TABLES: {
    products: TABLE_PRODUCTS,
    intakes: TABLE_INTAKES,
    water: TABLE_WATER
  }
};