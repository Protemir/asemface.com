import { laborRate, kaspiUrl } from "./cities.js";
// Проверка сметы мастера по строчкам: человек вставляет текст сметы бригады,
// мы узнаём работы и материалы, сверяем расценку с рынком города, ищем ошибки счёта,
// объём больше нашего замера и работы, которых в смете нет. Всё считается в браузере.
// В регулярках нет \b и \w: в JS они не понимают кириллицу — границы слова через L (буквы).

const L = "а-яёәіңғүұқөһa-z";
// <B> «перед словом не буква»: lookbehind Safari < 16.4 не понимает — весь модуль падал с SyntaxError, сайт на старых iPhone был мёртвый (r44 №1).
// Здесь — с захватом символа: такие регулярки только для .test(); где важна позиция или замена — lb() ниже. tools/check-compat.mjs следит, чтобы lookbehind не вернулся
const NB = `(?:^|[^${L}])`, NA = `(?![${L}])`;
const W = `[${L}]*`;
// по-казахски часто пишут русскими буквами: «жумыс», «мын», «есик», «тобе» (круг 66); то, что в [скобках], не трогаем
const KK_RU = { "ә": "[әа]", "і": "[іи]", "ң": "[ңн]", "ғ": "[ғг]", "ү": "[үу]", "ұ": "[ұу]", "қ": "[қк]", "ө": "[өо]" };
const re = (s, f = "i") => new RegExp(s.replace(/\[[^\]]*\]|[әіңғүұқө]/g, (m) => KK_RU[m] || m).replaceAll("\\W*", W).replaceAll("<B>", NB).replaceAll("<E>", NA), f);
// вместо lookbehind: bad(текст до находки) → находка не считается, ищем дальше со следующего символа — как сделал бы lookbehind
const lb = (r, bad) => {
  const g = new RegExp(r.source, r.flags.includes("g") ? r.flags : r.flags + "g");
  const each = (s, f) => { for (let i = 0; i <= s.length;) { g.lastIndex = i; const m = g.exec(s); if (!m) return; if (bad(s.slice(0, m.index))) { i = m.index + 1; continue; } if (f(m) === false) return; i = m.index + (m[0].length || 1); } };
  return { lb: true, test: (s) => { let ok = false; each(String(s), () => ((ok = true), false)); return ok; },
    replace: (s, fn) => { let out = "", last = 0; each(s, (m) => { out += s.slice(last, m.index) + fn(m[0]); last = m.index + m[0].length; }); return out + s.slice(last); } };
};
const LET = new RegExp(`[${L}]$`, "i"), afterL = (b) => LET.test(b); // перед находкой буква
const anyOf = (...rs) => ({ test: (s) => rs.some((r) => r.test(s)) });
const afterNum = (b) => /[\d.,]$|\d[\u00A0\u202F ]$/.test(b); // перед находкой цифра/точка/запятая или «5 000»

const NUM = /\d{1,3}(?:[   ]\d{3}(?!\d))+(?:[.,]\d+)?|\d{1,3}(?:\.\d{3})+(?![\d.,])|\d{1,3}(?:,\d{3})+(?![\d.,])|\d+(?:[.,]\d+)?/g;
// размеры, характеристики, телефоны, даты, номера строк — не количество и не цена
const NOISE = [
  /\d+(?:[.,]\d+)?\s*[x×х*]\s*\d+(?:[.,]\d+)?(?:\s*[x×х*]\s*\d+(?:[.,]\d+)?)?(?=\s*(?:мм|см)|\s+(?:мм|см))/gi,
  /мм[2²]/gi,
  lb(re("(м|m)\\^?[2²](?!\\d)", "gi"), afterL),
  lb(re("(м|m)\\^?[3³](?!\\d)", "gi"), afterL),
  re("\\d+(?:[.,]\\d+)?\\s*(?:мм|см|кг|л|литр\\W*|слоя|слоёв|слоев|слой|рет|қабат\\W*|класс\\W*|кл|мин|вт)<E>", "gi"),
  lb(re("(?:в|на)\\s+\\d+\\s+(?:слоя|слоёв|слоев|слой|раза)<E>", "gi"), afterL),
  /\d{1,2}[./]\d{1,2}[./]\d{2,4}/g,
  /(?:\+7|8)[\s(-]*7\d{2}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}/g,
  /№\s*\d+/g,
  /(?:вариант|нұсқа|комната|спальня|санузел)\s*\d(?!\d|[.,]\d|\s*(?:м|кв|шт|\d))/gi, // «Вариант 2 (покраска): 410 000» — не два (круг 66)
  lb(re("\\d{1,2}\\s*(?:-?\\s*(?:й|го|м|ом|ый|ой|ші|шы))?\\s*(?:этаж\\W*|эт<E>\\.?)|\\d{1,2}\\s*-?\\s*қабат(?:тан|қа|та)<E>", "gi"), afterNum),
  lb(re("\\d{1,2}(?:-?го)?\\s*(?:январ|феврал|март|апрел|ма[йя]<E>|июн|июл|август|сентябр|октябр|ноябр|декабр|қаңтар|ақпан|наурыз|сәуір|мамыр|маусым|шілде|тамыз|қыркүйек|қазан|қараша|желтоқсан)\\W*", "gi"), afterNum),
  re("^\\s*\\d{1,2}\\s*(?:-?(?:й|ый|ой)\\s*)?(?:этап|кезең)", "gi"),
  // артикул модели «Империя света 5020-5», «08140020-21»: второе число меньше и короче — не диапазон
  lb(/\d{3,}-\d{1,2}(?![\d.,])/g, afterNum), // но не «5 000-6 500» — это хвост числа и диапазон
  // артикулы латиницей: «C046CL-03GG», «DL2001-L12W4K», «ATN000144», цоколь «E14»
  lb(/(?![xX]\d+(?![A-Za-z0-9-]))[A-Za-z]{1,4}\d{2,}[A-Za-z0-9]*(?:-[A-Za-z0-9]+)*/g, (b) => /[A-Za-z0-9]$/.test(b)),
  /^\s*\d{1,2}\s*[.)]\s+/g,
  // характеристики в названии: «Розетка 220В», «Светильник 12W», «автомат 16А»
  lb(/\d{1,4}(?:[.,]\d+)?(?:В|V|W|А|A|kW|кВт|Вт)(?![А-Яа-яЁёA-Za-z0-9])/g, (b) => /[\d.,]$|\d[ \u00A0]$/.test(b)),
  lb(/\b(?:220|380)\s+(?:В|V)(?![А-Яа-яЁёA-Za-z])/g, (b) => /\d[ \u00A0]$/.test(b)),
];
const UNIT = [
  ["m2", re("(?:<B>m\\^?[2²](?!\\d)|\\d\\s*кв<E>\\.?(?!\\s*м)|<B>sqm<E>|<B>sq\\.?\\s*met(?:er|re)s?<E>|<B>м\\^?[2²]|кв\\.?\\s*м<E>|квм<E>|кв\\.?\\s*метр\\W*|m2|sq\\.?\\s*m<E>)")],
  ["lm", re("(?:<B>lm<E>|<B>[қ]\\.\\s*м<E>\\.?|<B>linear\\s*m\\W*|<B>running\\s*m\\W*|<B>п\\.?\\s*м<E>|<B>пог\\.?\\s*м|<B>м\\.?\\s*п<E>|погонн\\W*|<B>пм<E>)")],
  ["pcs", re("(?:<B>pcs?<E>|<B>pieces?<E>|<B>units?<E>|<B>шт<E>|<B>штук[аи]?<E>|<B>дана<E>)")],
  ["m3", re("(?:<B>м\\^?[3³](?!\\d)|<B>куб\\W*)")],
  ["bag", re("(?:<B>меш\\W*|<B>ведр\\W*|<B>канистр\\W*|<B>рулон\\W*|<B>упаков\\W*|<B>уп<E>|<B>(?:рул|вед|кан)<E>|<B>[қ]апт?<E>|<B>орам\\W*|<B>шелек\\W*|<B>банк[аиу]?<E>|<B>пачк\\W*|<B>құты\\W*)")],
  ["lot", re("(?:<B>компл\\W*|<B>комнат\\W*|\\d\\s*(?:комн<E>|помещ\\W*|бөлме\\W*|квартир\\W*|сан\\.?\\s*узел\\W*)|<B>услуг\\W*|<B>объект\\W*|<B>рейс\\W*|<B>машин\\W*)")],
  ["m", re("(?:\\d\\s*м<E>(?![²2.])|<B>метр\\W*)")],
];
const MONEY = re("^\\s*(?:тг|₸|тенге|теңге|kzt|tenge)");
const VERB = re("(?:install|<B>lay(?:ing)?<E>|<B>mount(?:ing)?<E>|<B>remov|painting|hanging|plastering|level(?:l)?ing|application|<B>labou?r<E>|<B>works?<E>|<B>алу<E>|сөгу|<B>тарт|ойық|укладк|уклад|монтаж|установк|устан|поклейк|поклей|покраск|окраск|покрас|шпаклевание|штукатурени|демонтаж|снятие|<B>снять|стяжк|выравнив|затирк|работ|жұмыс|төсеу|орнату|жапсыру|сылау|бояу|шығару|бұзу|шешу|подключ|разводк|штробл|сверлен|вывоз|вынос|сборк|замен|нанесени|прокладк|протяжк)");
const TOTAL = re("(?:<B>(?:grand )?total<E>|<B>subtotal<E>|^\\s*(?:в сумме|в итоге|labou?r|materials?)\\s*[:=—–-]|итого|всего|<B>итог<E>|^\\s*общ(?:ая|ий|ее|\\.)?\\s*(?:сумма)?\\s*[:=—–-]?\\s*\\d|общая сумма|общая стоимость|к оплате|^\\s*сумма<E>|^\\s*стоимость<E>|^\\s*(?:работ[аы]?|материал[ыа]?|жұмыс(?:тар)?|материалдар)\\s*[:=—–-]|^\\s*вместе\\s*[:=—–-]?\\s*\\d|барлы[ғг]ы|барлық сома|жалпы құн|жиыны|қорытынды|жалпы сома|^\\s*жалпы\\s*(?:баға\\W*|шығын\\W*)?\\s*(?:[:=—–-]|\\d)|төлеуге|<B>төлейтін|<B>төленеді|<B>total<E>)");
// «Всё вместе 350 000», «За всю работу», «выйдет 86 000», «Новая цена», «Ит.» — итог, только если это последняя сумма под позициями (круг 66)
const TOTAL2 = re("^[^а-яёa-z\\d]*(?:(?:ну|и|короче)\\s+)*(?:(?:нов|общ|окончательн|финальн|полн|итогов)\\W*\\s+(?:цена|стоимость|сумма)|цена(?:\\s+(?:за\\s+)?(?:вс[юёе]\\s+)?работ[уы]|\\s+за\\s+вс[её])?|в\\s+(?:общем|целом)|под\\s+ключ|общ(?:ая|ее|ий)(?=\\s+вы[йх])|б[әа]р[іи](?:н)?(?:\\s+(?:бірге|қосқанда|жиналғанда))?|жалпы(?:сы|\\s+сумма)|сома(?:сы)?|жиынтығы|барлық\\s+жұмыс|прайс|округл[а-яё]*(?:\\s+до)?|вс[её](?:\\s+вместе)?|все\\s+вместе|вместе|за\\s+вс[её]|(?:за\\s+)?(?:вс[юёе]\\s+)?(?:работ[аыу]?|ремонт)(?:\\s+под\\s+ключ)?|вы[йх][а-яё]+|получ[а-яё]+|примерно|где-?\\s?то|около|и[тг](?:ог?|г)?|иго?т[оo]|шығады|болады|жұмыс\\W*(?:\\s+ақы\\W*)?)[\\s.:=—–-]*(?:(?:где-?\\s?то|примерно|около|за|получ[а-яё]+|вы[йх][а-яё]+)\\s+)*[~≈]?\\d");
const PREPAY = re("(?:аванс|предоплат|алдын[\\s-]*ала)");
const BRAND = re("(?:kronospan|knauf|кнауф|legrand|schneider|ceresit|tarkett|egger|swiss krono|kerama|marazzi|керама|марацци|cersanit|церсанит|unitile|юнитайл|dollken|деке|arbiton|t-plast|класс|<B>бренд|производ|материал)");

// работы: ключ из prices.json → слова
const LABOR = [
  ["demolition", anyOf(lb(re("remov(?![a-z]*\\s+(?:of\\s+)?(?:debris|waste|garbage|rubbish|trash))"), (b) => afterL(b) || /(?:debris|waste|garbage|rubbish|trash)\s$/i.test(b)), re("(?:demoli|dismantl|<B>strip\\W*\\s+old|демонтаж|снятие|<B>сбив|ободр|очистк\\W* стен|<B>снять|бұзу|сөгу|есік[а-яәіңғүұқөһ]*\\s+шешу|<B>алу<E>)"))],
  ["debris", re("(?:debris|garbage|waste|мусор|вывоз|вынос|қоқыс)")],
  ["screed", re("(?:screed|self-level|стяжк|наливн\\W* пол|выравнивани\\W* пол|еден\\S*\\s+(?:тегісте|құю|кую))")],
  ["laminate_lay", re("(?:<B>лам<E>|laminate|vinyl plank|parquet|linoleum|л[ао]м[ие]н[ао]т|кварцвинил|<B>spc<E>|линолеум|паркет)")],
  ["skirting_mount", re("(?:skirting|baseboard|плинтус)")],
  ["molding_mount", re("(?:mou?ldings?|молдинг|лепнин)")],
  ["plaster_walls", re("(?:plaster(?!\\s*board)|[шщ]т?у?к[ао]т[уы]?р|<B>штук(?:-?ка|\\.?\\s+стен)|выравнивани\\W* стен|<B>стен[ыа]?\\s+(?:выравнив|выровн)|<B>штукат<E>|<B>выровнять\\s+стен|<B>сыла)")],
  ["putty_walls", re("(?:putty|skim|spackl|filler|шп[ао][кт]л|<B>шпа[кт]-?ка<E>|қабырға\\S*\\s+тегісте)")],
  ["paint_walls", re("(?:<B>painting<E>|<B>paint\\s+(?:the\\s+)?(?:walls?|ceiling)<E>|п[оа]краск|окраск|покрас|<B>покр\\.?\\s+(?:стен|потол)|<B>красить<E>|<B>красим<E>|<B>бояу)")],
  ["wallpaper_hang", re("(?:wallpaper|<B>[оа]бо[иея]|<B>обой(?:лар[а-яәіңғүұқөһ]*|ды|дың|ға|мен)?<E>|<B>обоев|поклейк|тұсқағаз)")],
  ["waterproof", re("(?:waterproof|гидроизол|гидрооқшау)")],
  ["tile_lay", re("(?:<B>til(?:e|es|ing)<E>|плитк|кафел|керамогранит)")],
  ["door_install", re("(?:<B>doors?<E>|двер|<B>есік)")],
  ["cable_lay", re("(?:штроб|прокладк\\W*\\s+(?:\\S+\\s+)?кабел|кабел\\W*\\s+в\\s+гофр|cable\\s+(?:laying|routing)|wall\\s+chas|кабель\\s+тарт|ойық)")],
  ["electric_point", re("(?:socket|outlet|switch|electrical point|wiring point|розет|выключат|электроточ|точк\\W* электр|подрозетник|электромонтаж|<B>электрик|нүкте)")],
  ["light_install", re("(?:<B>light(?:ing)?\\s*(?:fixtures?|install\\W*|points?)<E>|<B>lighting<E>|install\\W*\\s+(?:of\\s+)?(?:lights?|lamps?|spotlights?)<E>|chandelier|spotlight|светильник|люстр|<B>спот|точечн\\W* свет|<B>шам|освещени|<B>жарық)")],
];
// материалы, которые можно сравнить за единицу (за мешок или ведро — нет: фасовки разные)
const MATS = [
  ["stretch_ceiling", re("(?:stretch ceiling|натяж[нк]\\W* (?:потол|төбе)|потол\\W* натяж[нк]|кер[іе]?ме\\W* төбе|кер[іи]лмел[іи]\\W* төбе|төбе\\S*\\s+керу)"), "m2"],
  ["laminate", re("(?:<B>лам<E>|laminate|vinyl plank|л[ао]м[ие]н[ао]т|кварцвинил|<B>spc<E>)"), "m2"],
  ["floor_tile", re("(?:керамогранит)"), "m2"],
  ["tile", re("(?:<B>til(?:e|es)<E>|плитк|кафел)"), "m2"],
  ["door", re("(?:<B>doors?<E>|двер|<B>есік)"), "pcs"],
  ["socket", re("(?:socket|outlet|(?:^|^д|^од|[^д]|[^о]д|[^п]од)розет|выключат)"), "pcs"],
  ["spotlight", re("(?:точечн|<B>спот|нүктелік)"), "pcs"],
  ["bath_light", re("(?:IP\\s*44|влагозащ|влагостойк\\W*\\s+светильн|bathroom\\s+light|светильник\\W*\\s+(?:для\\s+|в\\s+)?(?:ванн|санузл|сан\\.?\\s*узл|душ)|жуынатын\\S*\\s+бөлме\\S*\\s+шам)"), "pcs"],
  ["lamp", re("(?:chandelier|<B>lamps?<E>|люстр|светильник|<B>шам)"), "pcs"],
  ["cable", re("(?:<B>cable|<B>wire<E>|кабел|<B>провод<E>|<B>провода<E>)"), "m"],
];
export const LABOR_UNIT = { molding_mount: "lm", cable_lay: "pcs", waterproof: "m2", demolition: "m2", door_demo: "pcs", debris: "lot", screed: "m2", laminate_lay: "m2", skirting_mount: "lm", plaster_walls: "m2", putty_walls: "m2", paint_walls: "m2", wallpaper_hang: "m2", tile_lay: "m2", door_install: "pcs", electric_point: "pcs", light_install: "pcs" };
const OUR_UNIT = { "м²": "m2", "п.м.": "lm", "шт": "pcs", "комната": "lot", "м": "m" };

// «2.000» и «36,000» (английский Excel, Google Таблицы) — тысячи; «1,5» — дробь
const toNum = (s) => parseFloat((/^[1-9]\d{0,2}(?:[.,]\d{3})+$/.test(s) ? String(s).replace(/[.,]/g, "") : String(s)).replace(/[   ]/g, "").replace(",", "."));
const near = (a, b, tol) => a > 0 && b > 0 && Math.abs(a - b) / b <= tol;
// насколько цена вне рыночной вилки (0 — внутри); по ней решаем, что число в строке — цена за единицу или сумма
const off = (r, lo, hi) => (!(r > 0) ? Infinity : r < lo ? Math.log(lo / r) : r > hi ? Math.log(r / hi) : 0);
// одно число и количество: «Ламинат 20 м2 36 000» — 36 000 это сумма (1 800 за м²), а не цена за м²
const sumOrRate = (x, qty, lo, hi) => (qty > 0 && off(x / qty, lo, hi) < off(x, lo, hi) ? "sum" : "rate");

function unitOf(s) { for (const [u, r] of UNIT) if (r.test(s)) return u; return ""; }
const PACK = re("\\d\\s*(?:меш|ведр|вед|канистр|кан|рулон|рул|упаков|уп|қапт?|орам|шелек)[а-яёәіңғүұқөһa-z]*\\.?\\s+\\d+(?:[.,]\\d+)?\\s*(?:м\\^?[2²]|m2|кг|л)<E>");

// круг 64: размеры без «мм/см» — не объём: «Плитка 60х60 14 м2 6000» было 60 м², «Кабель 3х2.5 100м 350» — 2,5 м, «Дверь 800х2000 45000» — цена 2 000
const TILE_CM = new Set([10, 15, 20, 25, 30, 33, 40, 45, 50, 60, 75, 80, 90, 100, 120, 160, 180, 240, 260, 280]), tileSide = (n) => TILE_CM.has(+n) || (+n >= 100 && TILE_CM.has(+n / 10));
function noSize(s) {
  if (/двер|есік/i.test(s)) s = s.replace(/(^|[^\d.,])(?:[6-9]\d0?|2[01]\d0?)\s*[xх×*]\s*(?:2[01]\d0?|[6-9]\d0?)(?!\d)/gi, "$1 ");
  if (/каб[еі]л|провод|ввг|шввп|пвс|nym|сым/i.test(s)) s = s.replace(/(^|[^\d.,])[1-5](?:\s*[xх×*]\s*(?:0[.,]75|[12][.,]5)|[xх×*](?:1|4|6|10|16))(?![\d]|[.,]\d|\s*=)/gi, "$1 ");
  if (/профил|проф\.?\s*труб|брус|рейк|уголок/i.test(s)) s = s.replace(/(^|[^\d.,])\d{2,3}\s*[xх×*]\s*\d{2,3}(?:\s*[xх×*]\s*\d(?:[.,]\d+)?)?(?![\d]|[.,]\d|\s*=|\s\d{3}(?!\d))/gi, "$1 "); // «Профиль 60х27 2 шт по 1750»
  // «Обои 1,06х10 м 3 рул по 13500»: размер рулона — не объём (круг 65: выходило 10 м³ × 13 500)
  if (/обо(?:и|ев|й|ям|ями|ях)(?![а-яё])|обойлар|тұсқағаз|рулон|wallpaper/i.test(s)) s = s.replace(/(^|[^\d.,])(?:(?:0[.,](?:53|7|70|9|92)|1[.,](?:0|00|06))\s*(?:м\s*)?[xх×*]\s*(?:10(?:[.,]05)?|15|25)|(?:10(?:[.,]05)?|15|25)\s*(?:м\s*)?[xх×*]\s*(?:0[.,](?:53|7|70|9|92)|1[.,](?:0|00|06)))(?![\d]|[.,]\d|\s*=)(?:\s*м(?![а-яё²2/]))?/gi, "$1 ");
  if (/плит|керам|кафел|мозаик|панел|фартук/i.test(s)) s = s.replace(/(^|[^\d.,])(\d{2,4})(\s*)[xх×*](\s*)(\d{2,4})(?:\s*[xх×*]\s*\d{1,2}(?:[.,]\d)?)?(?![\d]|[.,]\d|\s*=)/gi, (m, b, x, g1, g2, y, at, all) => (tileSide(x) && tileSide(y) && !((g1 || g2) && /^\s\d{3}(?!\d)/.test(all.slice(at + m.length))) ? b + " " : m));
  return s;
}

function numbers(line) {
  let s = line.replace(/\d{16,}/g, " ");
  s = noSize(s);
  s = s.replace(/((?:^|\s)по\s+|\d\s*(?:м\s*[2²]|кв|м|шт)?\.?\s*[xх×*]\s*)(\d{1,2}(?:[.,]\d)?)т(?![а-яё])/gi, (m, a, n) => a + Math.round(toNum(n) * 1000) + " ");
  if (/крас|бояу|шпа[кт]л|грунт|штукат/i.test(s)) s = s.replace(/(^|[^\d.,])\d\s*раза(?![а-яё])/gi, "$1 "); // «Покраска стен 2 раза 900 тг за м2 (41 м2)»: 2 — не объём (круг 61)
  s = s.replace(/(\d[^\d]{0,12}?)\s*(?:,?\s*вместо|\(\s*было)\s+\d[\d\s\u00a0.,]*(?:тыс\.?|к(?![а-яё])|тг\.?|₸|тенге)?\s*\)?/gi, "$1 "); // «81 000 (было 90 000)», «по 1200 вместо 1500» — старая цена (круг 66)
  s = s.replace(/(\d)['’`](?=\d{3}(?!\d))/g, "$1").replace(re("тыщ\\W*", "gi"), "тыс"); // «112'500», «450 тыщ» (круг 53)
  s = s.replace(re("(\\d+)\\s*(?:млн\\.?|миллион\\W*)\\s+(?:и\\s+)?(\\d{1,3})\\s*(?:тыс\\.?|тысяч\\W*|мың(?:нан|нен|ға|ге|ы|дан|ден)?<E>|к<E>)", "gi"), (m, a, b) => ` ${+a * 1e6 + +b * 1e3} `); // «1 млн 200 тыс» — одно число
  const noise = (m) => (/^[мm]/i.test(m) ? (/[3³]$/.test(m) ? " м³ " : " м² ") : " ");
  for (const r of NOISE) s = r.lb ? r.replace(s, noise) : s.replace(r, noise);
  s = s.replace(re("(\\d+(?:[.,]\\d+)?)(\\s*[–—-]\\s*|\\s+до\\s+)(\\d+(?:[.,]\\d+)?)\\s*(тыс\\.?|тысяч\\W*|млн\\.?|миллион\\W*|мың(?:нан|нен|ға|ге|ы|дан|ден)?<E>|к<E>)", "gi"), (m, a, sep, b, mul) => { const x = toNum(a), y = toNum(b), pcs = Number.isInteger(x) && x < 20 && /[.,]/.test(b) && !/^[мm]/i.test(mul); return y > x && !pcs && (y <= x * 2.5 || (y <= x * 4 && (/[.,]/.test(a) || x >= 20 || /^[мm]/i.test(mul)))) ? `${a} ${mul}${sep}${b} ${mul}` : m; }); // «50–70 тыс.» — диапазон; «3 - 45 тыс», «6 – 18 тыс» — штуки и сумма
  s = s.replace(re("(?:19|20)\\d{2}(?:\\s*[–—-]\\s*(?:19|20)?\\d{2})?\\s*(?:г\\.|гг\\.?|год\\W*|г<E>|жыл\\W*)", "gi"), " ");
  s = s.replace(re("(\\d+(?:[.,]\\d+)?)\\s*(?:млн\\.?|миллион\\W*)", "gi"), (m, n) => " " + String(Math.round(toNum(n) * 1e6)) + " ");
  s = s.replace(re("(\\d+(?:[.,]\\d+)?)\\s*(?:тыс\\.?|тысяч\\W*|мың(?:нан|нен|ға|ге|ы|дан|ден)?<E>|к<E>(?!\\s*(?:кв|комн))|т\\.\\s*(?:тг|т|р)<E>\\.?)", "gi"), (m, n) => " " + String(Math.round((/^\d{2,3}[.,]\d{3}$/.test(n) ? parseFloat(n.replace(",", ".")) : toNum(n)) * 1000)) + " "); // «261.375 тыс» — 261 375, а не 261 млн
  s = s.replace(re("(\\d{1,2}(?:[.,]\\d+)?)т(?=\\s*(?:\\/|за)\\s*(?:1\\s*)?(?:м|кв|п\\.?\\s*м|шт|точк))", "gi"), (m, n, at, all) => (/[\d.,]$|\d[ \u00a0]$/.test(String(all).slice(0, at)) ? m : " " + Math.round(toNum(n) * 1000) + " "));
  s = s.replace(/(\d{3})т(?=\s*(?:\/|за\s))/gi, "$1 тг");
  if (!/песок|щеб|цемент|груз|тонн|смес|құм/i.test(line) && !(/мусор|қоқыс/i.test(line) && !/^[^\d]*\d+(?:[.,]\d+)?т[^а-яё\d]*$/i.test(line))) s = s.replace(re("(\\d+(?:[.,]\\d+)?)т<E>", "gi"), (m, n, at, all) => { const v = toNum(n), was = String(all).slice(0, at); return v >= 10 && v < 1000 && !/[\d.,]$/.test(was) && !(/^\d{3}$/.test(n) && /\d[ \u00a0]$/.test(was)) ? ` ${Math.round(v * 1000)} ` : m; }); // «95т» — тысячи; «51 000т», «1200т» — тенге (круг 50)
  if (/\d{4}|\d\s\d{3}/.test(s) && !DISC.test(s) && !PREPAY.test(s)) s = s.replace(/(^|[^\d.,])\d{1,3}\s*%/g, "$1 "); // «135 000 тг, 50% сразу, 50% в конце» было 50 × 50 (круг 66)
  const out = [], alts = []; let prevEnd = -1, prevSimple = false, lastGap = "";
  const dashOf = (g) => (g.match(/(\s*)([–—-])(\s*)$/) || []).slice(1).map((x) => (/\s/.test(x) ? " " : x)).join("");
  for (const m of s.matchAll(NUM)) {
    const simple = m[0].split(/[ \u00A0\u202F]/).length <= 3, gap = s.slice(prevEnd >= 0 ? prevEnd : 0, m.index);
    const end = m.index + m[0].length;
    if (simple && prevSimple && out.length && ((/^\s*(?:₸|тг\.?|тенге|kzt)?\s*[–—-]\s*$/i.test(gap) && dashOf(lastGap) !== dashOf(gap)) || (out.length === 1 && /^\s*(?:₸|тг\.?|тенге|kzt)?\s*до\s*$/i.test(gap) && /(?:^|[^а-яё])от\s*$/i.test(lastGap)))) {
      const v = toNum(m[0]), p = out[out.length - 1];
      // «2 шт по 1 200 – 2 400», «3 шт 15 000 – 40 000»: после количества тире ведёт к сумме, а не к «до»
      const q = out.length >= 2 ? out[out.length - 2].v : 0, qa = q >= 2 && q <= 1000 && Number.isInteger(q) ? q * p.v : 0;
      // «3,6 м² по 1 450 — 5 220»: дробный объём × цена ровно = сумма — тоже не «от–до»
      const qx = q > 0 && q < 10000 ? q * p.v : 0;
      const toSum = (qx && (near(qx, v, 0.01) || near(qx, v * 10, 0.005) || near(qx * 10, v, 0.005))) || (qa && v >= qa * 0.5 && v <= qa * 2 && (near(qa, v, 0.02) || /(?:^|[^а-яёa-z])по\s*$|[×xх*@]\s*$/i.test(lastGap) || v > p.v * 2 || (v >= qa * 0.7 && v <= qa * 1.4 && !/^\s*(?:₸|тг\.?|тенге)?\s*(?:\/|за\s)/i.test(s.slice(end)))));
      if (!toSum && v > p.v && v <= p.v * 4) {
        while (alts.length && alts[alts.length - 1].at >= out.length - 1) alts.pop(); // «1 500 000» уже часть диапазона — не делим
        out[out.length - 1] = { v, money: MONEY.test(s.slice(end)) || p.money, lo: p.v }; prevEnd = end; prevSimple = false; lastGap = gap; continue;
      }
    }
    prevEnd = end; prevSimple = simple; lastGap = gap;
    const money = MONEY.test(s.slice(m.index + m[0].length));
    // четыре группы и больше — это два числа подряд: делим там, где новое число не начинается с нуля
    const g = m[0].split(/[ \u00A0\u202F]/);
    if (g.length === 2) alts.push({ at: out.length, len: 1, pair: true, opts: splits(g).map((a) => a.map((v) => ({ v, money }))) }); // «Плинтус 18 600 10800» — 18 м по 600 (круг 66)
    if (g.length >= 3 && g.length <= 7) alts.push({ at: out.length, len: g.length >= 4 ? 2 : 1, opts: splits(g).map((a) => a.map((v) => ({ v, money }))) });
    if (g.length >= 4) {
      let i = 2; while (i < g.length - 1 && /^0/.test(g[i])) i++;
      for (const part of [g.slice(0, i).join(""), g.slice(i).join("")]) { const v = toNum(part); if (Number.isFinite(v) && v > 0) out.push({ v, money }); }
      continue;
    }
    const v = toNum(m[0]); if (Number.isFinite(v) && v > 0) out.push({ v, money });
  }
  Object.defineProperty(out, "alts", { value: alts });
  return out;
}
// варианты деления «a bbb ccc …» на 1–3 числа (новое число не начинается с нуля)
function splits(g) {
  const out = [], n = g.length, val = (a, b) => toNum(g.slice(a, b).join(""));
  for (let i = 1; i < n; i++) {
    if (!/^0/.test(g[i])) out.push([val(0, i), val(i, n)]);
    for (let j = i + 1; j < n; j++) if (!/^0/.test(g[i]) && !/^0/.test(g[j])) out.push([val(0, i), val(i, j), val(j, n)]);
  }
  return out.filter((a) => a.every((v) => Number.isFinite(v) && v > 0));
}

// материал — работа при нём (раздел сметы одной суммой «Двери: 30 000» включает и установку)
const MAT_WORK = { door: "door_install", socket: "electric_point", lamp: "light_install", bath_light: "light_install", spotlight: "light_install", laminate: "laminate_lay", tile: "tile_lay", floor_tile: "tile_lay", stretch_ceiling: "stretch_ceiling" };
function layerTriple(ns, line) {
  const m = line && line.match(LAYERS); if (!m) return null;
  const k = layerK(m), v = ns.map((n) => n.v), last = v[v.length - 1];
  if (!(k >= 2 && k <= 5)) return null;
  for (let i = 0; i < v.length - 1; i++) for (let j = i + 1; j < v.length - 1; j++) if (v[i] <= v[j] && near(v[i] * v[j] * k, last, 0.01)) return { qty: v[i], rate: v[j], sum: last };
  return null;
}
const tripleOk = (list, line) => { if (layerTriple(list.slice(-8), line)) return true; const n = parseNums(list.slice(-8)); return n.qty != null && n.rate != null && n.sum != null && !n.bad; };
function pickNs(ns, line) {
  if (!ns.alts?.length || tripleOk(ns, line)) return ns;
  for (const a of ns.alts.slice(0, 5)) for (const o of a.opts) {
    const list = [...ns.slice(0, a.at), ...o, ...ns.slice(a.at + a.len)];
    if (a.pair && !(o[1].v >= 50 && near(o[0].v * o[1].v, ns[a.at + 1]?.v, 0.01))) continue; // «18 600» делим, только если дальше стоит их произведение (круг 66)
    if (o.length === 3 && o[0].v === 1 && o[2].v < 1000) continue; // «1 500 500» — одно число, а не 1 × 500 = 500 (круг 65)
    if (tripleOk(list, line)) return list;
  }
  return ns;
}

function parseNums(ns) {
  const v = ns.map((n) => n.v);
  // ищем q × r = s (сумма — после множителей)
  for (let k = v.length - 1; k >= 0; k--) for (let i = 0; i < v.length; i++) for (let j = 0; j < v.length; j++) {
    if (i === j || i === k || j === k || (k < 2 && v.length < 3)) continue;
    if (v[k] >= 100 && near(v[i] * v[j], v[k], 0.01) && v[i] <= v[j]) {
      // дальше «всего» = эта сумма + сумма материала
      const last = v[v.length - 1];
      if (k < v.length - 1 && v.some((x, m) => m !== k && near(v[k] + x, last, 0.01))) return { qty: v[i], rate: v[j], sum: last };
      return { qty: v[i], rate: v[j], sum: v[k] };
    }
  }
  // «пол 5 м², стены 22 м², по 6 500 = 175 500»: два объёма по одной цене (круг 64)
  if (v.length === 4 && v[0] < 1000 && v[1] < 1000 && v[2] >= 50 && near((v[0] + v[1]) * v[2], v[3], 0.01)) return { qty: Math.round((v[0] + v[1]) * 100) / 100, rate: v[2], sum: v[3] };
  // «Шпаклевка м2 50 | 1200 | 300 | 75 000»: количество × (работа + материал) = сумма
  if (v.length >= 4) { const last = v[v.length - 1]; for (let j = 1; j + 1 < v.length - 1; j++) if (near(v[0] * (v[j] + v[j + 1]), last, 0.01)) return { qty: v[0], rate: v[j], sum: last }; }
  if (v.length >= 3) {
    // не сходится: первое — количество, следующее — расценка, последнее — сумма
    const q = v[0], r = v[1], s = v[v.length - 1];
    // «17 м2 7800 13 260»: в сумме потерян ноль — это ошибка счёта, а не диапазон цены
    if (v.length === 3 && q < 10000 && r >= 50 && (near(q * r, s * 10, 0.005) || near(q * r * 10, s, 0.005))) return { qty: q, rate: r, sum: s, bad: true }; // и лишний ноль
    // вилка сумм «20 м² 30 000 – 45 000»; но «14 м² от 5 000 до 6 500» за натяжной — вилка цены за м²: решит рынок (range)
    if (v.length === 3 && q < 10000 && r >= 1000 && s > r && s <= r * 4 && q * r > s * 3 && r / q >= 200) return { qty: q, rate: Math.round(s / q), rateLo: Math.round(r / q), sum: s, range: { rate: s, rateLo: r, sum: Math.round(q * s) } };
    // «40 м² | 1 200 | 1 800»: две расценки за единицу (от–до), а не сумма
    if (v.length === 3 && q >= 1 && q < 10000 && r >= 50 && s > r && s <= r * 2.5 && q * r > s * 3 && r / q < 200) return { qty: q, rate: s, rateLo: r };
    if (v.length === 3 && q >= 2 && q < 10000 && r >= 300 && s < r && s >= r * 0.5 && q * r > s * 3) return { qty: q, rate: r, rateLo: s }; // «40 м² по 1 300, виниловые по 1 100» (круг 66)
    if (q < 10000 && r >= 50 && s >= 100 && s >= q * r * 0.5 && s <= q * r * 2) return { qty: q, rate: r, sum: s, bad: true };
    return parseNums(ns.slice(1));
  }
  if (v.length === 2) {
    const [a, b] = v;
    if (a < 1000 && b >= 50) return { qty: a, x: b }; // b — расценка или сумма, решим по рынку
    if (a >= 100 && b > a) return { rate: a, sum: b, qty: Math.round((b / a) * 100) / 100 };
    if (a >= 1000 && b < 1000 && b < a) return { qty: b, x: a }; // «62 400 тг (52 м2)» — сумма, потом объём
  }
  if (v.length >= 1) return { x: v[v.length - 1] };
  return {};
}

function laborVerdict(r, R) {
  return r < R.econ * 0.8 ? { lvl: "low", pct: Math.round((1 - r / R.econ) * 100) }
    : r <= (R.econ + R.mid) / 2 ? { lvl: "ok", tier: "econ" }
    : r <= (R.mid + R.premium) / 2 ? { lvl: "ok", tier: "mid" }
    : r <= R.premium * 1.15 ? { lvl: "ok", tier: "premium" }
    : { lvl: "high", pct: Math.round((r / R.premium - 1) * 100) };
}

// «в т.ч.», «Оплачено», «Остаток», реквизиты — не позиции и не итог
const SKIP = re("(?:^\\s*(?:в\\s*т\\.?\\s*ч<E>|в том числе|остаток|остатка|(?:осталось|қалғаны)(?:\\s+(?:доплатить|оплатить|отдать))?\\s*[-–—:=]?\\s*(?:\\d{1,3}(?:[\\s\u00a0.,]\\d{3})+|\\d{4,}|\\d+(?:[.,]\\d+)?\\s*(?:₸|тг|тенге|теңге|тыс|мың|млн|к<E>))|внесено|долг<E>)|<B>оплачено<E>|<B>оплатил[аи]?<E>|<B>(?:иин|бин|иик|бик|кбе)<E>|^\\s*(?:стар|прежн)\\W*\\s+(?:цена|сумма|итог))");
// служебные строки: срок, дата, гарантия, телефон («тел» — только отдельным словом, не в «смесителя»)
const SERVICE = re("(?:срок|<B>дн(?:ей|я)<E>|<B>күн|<B>дата<E>|гарант|кепіл|<B>тел(?:ефон\\W*)?<E>|звон|whatsapp|ватсап)");
const RATE1 = /\d\s*(?:(?:₸|тг\.?|тенге|kzt)\s*(?:(?:\/|за\s+)\s*(?:1\s*)?[а-яёa-z]+\.?\s*[²2]?)?|(?:\/|за\s+)\s*(?:1\s*)?[а-яёa-z]+\.?\s*[²2]?)\s*[xх×*]\s*\d/i;
const PAYSTEP = re("(?:<B>этап|<B>оплат|<B>плат[её]ж|<B>төлем|<B>кезең)");
const SUBTOT = re("^\\s*(?:за\\s+)?(?:работ[аыу]?|материал[ыа]?|жұмыс(?:тар)?|материал(?:дар)?)\\s+\\d[\\d\\s\u00a0.,]*(?:₸|тг\\.?|тенге|теңге|т\\.?|к|тыс\\.?|мың)?\\s*$"); // «Работа 126000» без двоеточия
const TOTAL_START = re("^\\s*(?:(?:grand )?total<E>|subtotal<E>|итого|всего|барлы[ғг]ы|барлық|жиыны|қорытынды|жалпы|стоимость<E>)");
const PROSE_HARD = re("(?:актуальн|для сравнения|в среднем|средн\\W* цен|цен[аы] за (?:1 )?(?:м|кв))");
const PROSE_SOFT = re("(?:обойд[её]тся|составит|будет стоить|<B>стоит<E>|выйдет|ориентировочно\\s*:)");
// «Доставка стоит 5 000» — позиция; «Ремонт кухни под ключ в Астане обойдётся примерно в 1,5 млн» — фраза из ответа
const sentence = (l) => /[.!?…]\s*$|[.!?]\s+[А-ЯЁA-Z]/.test(l.replace(/\d[.,]\d/g, "").replace(/(?:тг|тыс|млн|руб|шт|кв|м|р|т|г)\.(?=\s|$)/gi, ""));
const words = (l) => (l.match(/[A-Za-zА-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]{2,}/g) || []).length;
const PROSE = { test: (l) => PROSE_HARD.test(l) || (PROSE_SOFT.test(l) && (words(l) >= 6 || sentence(l))) };
const DISC = /скидк|жеңілдік/i;
// «за м²», «/шт», «за квадрат» — цена за единицу; «за квартиру», «за материал», «за маленькую» — нет: нужна граница слова (круг 68)
const PER1 = "(?:м\\s*[²2]|м\\.?\\s*\\/?\\s*п|п\\.?\\s*\\/?\\s*м|пог[а-яё]*\\.?(?:\\s*м[а-яё]*)?|кв\\.?\\s*м(?:етр[а-яё]*)?|м|кв|квадрат[а-яё]*|метр[а-яё]*|шт|штук[а-яё]*|точк[а-яё]*|ед|единиц[а-яё]*|дана|шаршы[а-яёәіңғүұқөһ]*)\\.?(?![" + L + "])";
const PER_UNIT = new RegExp("(?:\\/|(?:^|[^а-яё])за\\s)\\s*(?:1\\s*|один\\s+|одну\\s+)?" + PER1, "i"), FOR_ALL = /(?:^|[^а-яё])за\s+(?:вс[её]|всю|(?:одну\s+)?(?:квартир|комнат|кухн|спальн|детск|ванн|прихож)[а-яё]*|зал|дом|объект|весь|пол|потолок|стены)(?![а-яё])/i;
const PO_RATE = /(?:^|[\s(])по\s*\d|@\s*\d|(?:шт|штук|дана|компл|точ\S*|м²|м2|м\^2|кв\.?\s*м|п\.?\s*м|пог\.?\s*м|п\/м|м\/п)\.?\s*[×хx*]\s*(?:\d{3}|\d{1,3}[\s.,]\d{3})|\d\s*(?:₸|тг\.?|тенге|теңге|kzt)?\s*(?:\/|за\s+(?:1\s+|один\s+|одну\s+)?)\s*(?:[мm]\s*[2²]|кв(?!арт)|шт(?!укат)|дана|точк|пог|п\.?\/?\s*м|м\.?\/?\s*п|шаршы|ед\.|м(?![а-яё.]))/i; /* «4 шт, 4 350 ₸/шт» — цена за штуку (круг 61) */ // «× 2 слоя» — множитель, не цена
// «Ламинат с укладкой», «покраска с материалом», «под ключ» — работа вместе с материалом: с вилкой одной работы не сравнить
const COMBO = /\d\s*(?:₸|тг\.?|тенге)?\s*(?:за\s+)?(?:работ|жұмыс)[а-яәіңғүұқөһ]*[\s,;+]+(?:и\s+)?материал[а-яәіңғүұқөһ]*[\s:=—–-]+\d|\d\s*(?:₸|тг\.?|тенге)?\s*(?:за\s+)?(?:работ|жұмыс)[а-яәіңғүұқөһ]*[\s,;+]+(?:и\s+)?\d[\d\s\u00a0.,]*(?:₸|тг\.?|тенге)?\s*(?:за\s+)?материал|\d\s*(?:₸|тг\.?|тенге)?\s*(?:за\s+)?материал[а-яәіңғүұқөһ]*[\s,;+]+(?:и\s+)?\d[\d\s\u00a0.,]*(?:₸|тг\.?|тенге)?\s*(?:за\s+)?(?:работ|жұмыс)|(?:^|[\s(])(?:с|вместе\s+с|\+)\s*(?:укладк|установк|монтаж|материал(?!\S*\s+(?:заказчик|клиент)))|материал\S*\s+\d.*работ\S*\s+\d|работ\S*\s+\d.*материал\S*\s+\d|под\s+ключ|материал\S*\s*(?:и|\+)\s*работ|материал(?:ы)?мен|with\s+(?:install|material)|incl\S*\s+material/i;
// одно число, и сразу за ним единица: «Ламинат 20 м2» — это объём, цены в строке нет
const QTY1 = re("\\d\\s*(?:m\\^?[2²]|sq\\.?\\s*m|pcs?<E>|м\\^?[2²3³]|кв\\.?\\s*м|п\\.?\\s*м|пог|шт<E>|штук|дана<E>|компл|меш|рулон|м<E>)"); // перед «м» тут цифра или пробел — граница слова и так есть (<B> захватывал бы символ: «1800/м2» стало бы количеством)
const LAYERS = re("(\\d|два|две|три|екі|үш)\\s*(?:слоя|слоёв|слоев|слой|раза|рет|қабат\\W*)<E>");
const LAYER_N = { два: 2, две: 2, три: 3, екі: 2, үш: 3 }, layerK = (m) => LAYER_N[m[1].toLowerCase()] ?? +m[1];
const pop = (x) => { let c = 0; for (; x; x >>= 1) c += x & 1; return c; };

function setVerdict(row) {
  if (!row.market || !row.rate) return;
  const rate = row.rateLo && row.rateLo < row.rate ? Math.round((row.rateLo + row.rate) / 2) : row.rate; // «от–до» — по середине
  if (row.kind === "labor") { row.verdict = laborVerdict(rate, row.market); return; }
  const { lo, hi } = row.market;
  row.verdict = rate < lo * 0.8 ? { lvl: "low", pct: Math.round((1 - rate / lo) * 100) } : rate > hi * 1.15 ? { lvl: "high", pct: Math.round((rate / hi - 1) * 100) } : { lvl: "ok" };
}
// «Покраска стен 2 слоя 50 м2 500 50 000» — сумма за два слоя, это не ошибка счёта
const APPROX = re("(?:≈|~|<B>около<E>|<B>примерно<E>|<B>порядка<E>|<B>приблиз\\W*|<B>шамамен<E>|<B>about<E>|<B>approx\\W*|<B>roughly<E>)");
const roughOk = (line, n, ns) => (APPROX.test(line) || ns.some((x) => x.lo)) && near(n.qty * n.rate, n.sum, 0.06); // «≈ 25 000», «50–70 тыс.» — округлено
const pairsOk = (ns) => { const v = ns.map((x) => x.v); if (v.length < 5 || v.length % 2 === 0) return false; let sum = 0; for (let i = 0; i < v.length - 1; i += 2) sum += v[i] * v[i + 1]; return near(sum, v[v.length - 1], 0.01); };
const layersOk = (line, n) => { const m = line.match(LAYERS); return !!m && near(n.qty * n.rate * layerK(m), n.sum, 0.02); };

/**
 * text — смета мастера; ctx: { P (prices.json), city, ours (estimate() комнаты на текущем уровне) }
 * Возвращает { rows, missing, total, linesSum, prepay, found }.
 */
// разметка из ответов ChatGPT/Gemini/DeepSeek: **жирный**, ###, >, маркеры списков, эмодзи, края таблиц, LaTeX
export const unMd = (x) => {
  let y = String(x)
    .replace(/\\[()[\]]|\$+/g, " ").replace(/\\[,;: !]/g, " ").replace(/\\(?:times|cdot)/g, "×").replace(/\\text\{([^}]*)\}/g, "$1")
    .replace(/[​-‍⁠﻿]/g, "").replace(/\[([^\]\n]{1,120})\]\([^)\s]{1,300}\)/g, "$1") // невидимые символы, [ссылка](адрес)
    .replace(/\*\*|__|~~|`/g, "").replace(/(^|[\s:(–—-])~(?=[^\s~])[^~\n]*\d[^~\n]*[^\s~]~(?=$|[\s.,;)])/g, (m, a, at, all) => a + (/итог|всего|общ|сумма|барлы|жалпы/i.test(all.slice(0, at)) && /^\s*\d/.test(all.slice(at + m.length)) ? m.slice(a.length + 1, -1) + " стало " : "")) // ~зачёркнуто~ в WhatsApp — старая цена (круг 66)
    .replace(/(^|\s)\*(\S[^*]*?)\*(?=\s|$|[,.;:])/g, "$1$2");
  for (let i = 0; i < 3; i++) y = y.replace(/^\s*(?:#{1,6}\s+|>+\s*|\|\s*(?=\S)|[-*+•▪◦●■–—]\uFE0F?\s+|\[[ xXх]\]\s*|\d\uFE0F?\u20E3\s*|[a-zа-я]\)\s+|(?:\p{Extended_Pictographic}|\uFE0F|\u200D)+\s*)/u, "");
  return y.replace(/\s*\|\s*$/, "");
};
// сходится ли «Итого» со строками: диапазон «148 000–170 000» — если строки внутри; «около 160 тыс.» — с допуском 5%
export function totalMatch(r) {
  if (!(r.total > 0)) return null;
  if (!(r.linesSum > 0)) return { ok: false, diff: Math.abs(r.total - (r.linesSum || 0)), lo: null };
  const tol = r.totalApprox ? 0.05 : 0.01, lo = r.totalLo && r.totalLo < r.total ? r.totalLo : r.total;
  const below = lo - r.linesSum, above = r.linesSum - r.total;
  const diff = Math.max(0, below, above);
  return { ok: below <= Math.max(1000, lo * tol) && above <= Math.max(1000, r.total * tol), diff: diff || Math.abs(r.total - r.linesSum), lo: lo < r.total ? lo : null };
}
// «22,7 м 2 по 1 650»: двойка отдельно (с телефона, из PDF) считалась объёмом — 2 м² вместо 22,7 (круг 61).
// Не трогаем «Плинтус 3 м 2 шт», «высота 3 м 2 стены», «3 м 2,5 м» и «17 м 2 100» (это цена 2 100)
const M2_GAP = /(\d\s*|\/\s*|(?:^|[\s;,(|])(?:за|кв\.?|шаршы)?\s*)м\s([23])(?![\d²³]|[.,]\d|\s\d{3}(?!\d)|\s*(?:%|шт|штук|дана|сло[йяеё]|раз|рет|қабат|рул|орам|лист|ведр|уп|меш|комн|бөлме|стен|окн|двер|точк|этаж|комплект))/gi;
export const joinM2 = (x) => x.replace(M2_GAP, "$1м$2");
// «Штукатурка 76 000    Ламинат 28 000» — две колонки рядом: половина сметы молча терялась (круг 71)
const SIDE = new RegExp(`^\\s*([${L}][^\\d\\t]*?)(?:\\s+|\\s*[-–—:]\\s*)(\\d[\\d \u00a0.]*\\d)(?:\\s?(?:тг|₸|тенге)\\.?)?(?:\\s{3,}|\\t+)([${L}][^\\d\\t]*?)(?:\\s+|\\s*[-–—:]\\s*)(\\d[\\d \u00a0.]*\\d)(?:\\s?(?:тг|₸|тенге)\\.?)?\\s*$`, "i");
// то же с объёмами: «Штукатурка 40м2 80 000    Ламинат 20м2 36 000»
const twoVol = (x) => { const p = x.trim().split(/\s{3,}|\t+/); return p.length === 2 && p.every((s) => new RegExp(`^[${L}]`, "i").test(s) && (LABOR.some(([, r]) => r.test(s)) || MATS.some(([, r]) => r.test(s))) && toNum((s.match(/(?:^|\s)(\d{1,3}(?:[ \u00a0.]\d{3})+|\d{4,})\s?(?:тг|₸|тенге)?\.?$/) || [])[1]) >= 1000) ? p : null; };
const twoCols = (x) => { const v = twoVol(x); if (v) return v; const m = x.match(SIDE); return m && [m[1], m[3]].every((p) => LABOR.some(([, r]) => r.test(p)) || MATS.some(([, r]) => r.test(p)) || TOTAL.test(p)) && [m[2], m[4]].every((n) => toNum(n) >= 1000) ? [m[1] + " " + m[2], m[3] + " " + m[4]] : [x]; };
// таблица «Наименование | Работа | Материал (| Всего)»: в строке две суммы — складываем, иначе «Обои | 46 000 | 60 000» читались как 1,3 × 46 000 (круг 71)
// «сорок квадратов по тысяче» — объём и цена словами (круг 71)
const TENS = { десять: 10, пятнадцать: 15, двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100 }, ONES = { один: 1, два: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9 };
const WQ = new RegExp(`(^|[^а-яё])(сто\\s+(?=[а-яё]*(?:дцать|десят|сорок|девяносто)))?(${Object.keys(TENS).join("|")})(?:\\s+(${Object.keys(ONES).join("|")}))?\\s+(?=(?:кв|квадрат|метр|м2|м²|штук|шт)(?:[а-яё]*)(?![а-яё]))`, "gi"), WP = /(^|[^а-яё\d]\s*)по\s+(?:(полторы|две|три|четыре|пять|\d+(?:[.,]\d+)?)\s+)?тысяч[еиа]?(?![а-яё])(?!\s+(?:сто|двести|[а-яё]+ста|[а-яё]+сот|\d))/gi, WPN = { полторы: 1.5, две: 2, три: 3, четыре: 4, пять: 5 };
const wordQty = (x) => (/сят|дцать|сорок|десять|девяносто|сто|тысяч/i.test(x) && x.search(WP) >= 0 ? x.replace(WQ, (m, a, h, t, o, at) => /(?:двести|[а-яё]+ста|[а-яё]+сот)\s*$/i.test(x.slice(0, at + a.length)) ? m : `${a}${(h ? 100 : 0) + TENS[t.toLowerCase()] + (o ? ONES[o.toLowerCase()] : 0)} `).replace(WP, (m, a, n) => `${a}по ${Math.round((n ? WPN[n.toLowerCase()] ?? +n.replace(",", ".") : 1) * 1000)}`) : x);
// вся смета в тысячах: «обои 38кв 1.8 = 68.4» — 1 800 ₸ за м² и 68 400 ₸. Только если нигде нет суммы от 1 000 и хотя бы в двух строках объём × цена = сумма (круг 71)
function inThousands(src) {
  if (src.some((x) => !/аванс|предоплат|алдын/i.test(x) && /\d{4}|\d[ \u00a0.]\d{3}(?!\d)|\d\s*(?:тыс|мың|млн|[тк](?![а-яёa-z]))/i.test(x.replace(/(^|\s)[1-9]\s*-?\s*к\.?[\s-]*кв[а-яё]*\.?/gi, " ")))) return;
  const RE = /^(.*?\d+(?:[.,]\d+)?\s*(?:м2|м²|кв\.?\s?м?\.?|м|шт)?\.?\s*(?:[xх×*]|по|\s)\s*)(\d+(?:[.,]\d+)?)(\s*=\s*)(\d+(?:[.,]\d+)?)(\s*(?:₸|тг\.?|тенге)?\s*)$/i, f = (y) => +y.replace(",", ".");
  const hit = src.map((x) => { const m = (LABOR.some(([, r]) => r.test(x)) || MATS.some(([, r]) => r.test(x))) && x.match(RE), q = m && m[1].replace(/м[2²]/gi, "м").match(/(\d+(?:[.,]\d+)?)\D*$/); return m && q && f(m[2]) < 100 && Math.abs(f(q[1]) * f(m[2]) - f(m[4])) <= Math.max(0.6, f(m[4]) * 0.02) ? m : null; });
  if (hit.filter(Boolean).length < 2) return;
  const k = (y) => String(Math.round(f(y) * 1000));
  hit.forEach((m, i) => { if (m) src[i] = m[1] + k(m[2]) + m[3] + k(m[4]) + m[5]; else { const t = src[i].match(/^(\D*?)(\d+(?:[.,]\d+)?)(\s*(?:₸|тг\.?|тенге)?\s*)$/i); if (t && TOTAL.test(t[1])) src[i] = t[1] + k(t[2]) + t[3]; } });
}
function moneyCols(src) {
  const cells = (x) => x.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split(/\t|\|/).map((c) => c.trim()), W = /^(?:(?:стоимость|сумма|цена)\s+(?:за\s+)?)?(?:работ|жұмыс)/i, M = /^(?:(?:стоимость|сумма|цена)\s+(?:за\s+)?)?материал/i;
  const at = src.findIndex((x) => { if (!/[|\t]/.test(x) || /\d{3}/.test(x) || /кол-?во|колич|об[ъь]?[её]м|саны|ед\.?(?:\s|$|изм)/i.test(x)) return false; const c = cells(x).slice(1); return c.some((y) => W.test(y)) && c.some((y) => M.test(y)); });
  if (at < 0) return;
  const h = cells(src[at]), w = h.findIndex((y, i) => i && W.test(y)), m = h.findIndex((y, i) => i && M.test(y)), n = (y) => (/^\d[\d\s\u00a0.,]*(?:₸|тг\.?|тенге)?$/i.test(y || "") ? toNum(y.replace(/\s*(?:₸|тг\.?|тенге)$/i, "").trim()) : 0);
  for (let i = at + 1; i < src.length; i++) { const c = cells(src[i]); if (c.length !== h.length || !(n(c[w]) + n(c[m]) >= 1000)) continue; const nm = c.slice(0, Math.min(w, m)).filter(Boolean).join(" "); if (new RegExp("[" + L + "]{3}", "i").test(nm)) src[i] = nm + (n(c[w]) && n(c[m]) ? " с материалом" : "") + " | " + (n(c[w]) + n(c[m])); }
}
export function checkLines(text, ctx) {
  const { P, city } = ctx;
  // ставки работы в городе: свои (Астана, Алматы) или Астана × коэффициент города (cities.js)
  const cityRates = (e, c) => (e ? { econ: laborRate(e, c, "econ"), mid: laborRate(e, c, "mid"), premium: laborRate(e, c, "premium") } : undefined);
  const ourLab = Object.fromEntries((ctx.ours?.labor || []).map((l) => [l.id, l]));
  const rows = [], seen = new Set();
  let total = null, prepay = null, totalNs = null, totalApprox = false;
  const src = String(text || "").replace(/\r/g, "").replace(/(\d)((?:[ \u00a0.]?[ОOоo]{3}){2})(?![а-яёa-z])/gi, (m, a, z) => a + z.replace(/[ОOоo]/g, "0")).replace(/(\d[\d \u00a0.]*)[ОOоo]{3}(?=[^\S\n]*(?:$|[.,;)]|тг|₸|тенге))/gm, (m, a) => (/000[ \u00a0]?$/.test(a) ? m : a + "000")) /* «500 ООО» буквами (круг 68) */.split(/\n/).filter((x) => ctx.keepX || !/^\s*[❌✖✗]|[❌✖✗]\uFE0F?\s*(?:\(|$)|\((?:делаем\s+|сделаем\s+)?(?:сами|сам|сама|своими\s+силами|өзіміз|өзім)\)/i.test(x)).map(wordQty).flatMap(twoCols); // «❌ (сами)» — вычеркнули из сметы (круг 71)
  moneyCols(src); inThousands(src);
  const WA = /^\s*(?:\[\d{1,2}[.:\/]\d{1,2}[^\]\n]{0,24}\]|\d{1,2}[.\/]\d{1,2}[.\/]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\s*[-–—])\s*[^:\n]{1,60}:\s+/;
  // номер строки без пробела: «5.Установка двери 25000» — не пять дверей (круг 64)
  const NUM2 = /^\s*\d{1,2}\.\d{1,2}[.)]?\s+(?=[а-яёәіңғүұқөһ]{4})/i, sub = src.filter((x) => NUM2.test(x)).length >= 2; // «2.1 …», «2.2 …» — номера пунктов; одна строка «2.5 плитка 6000» — объём
  // одна строка, но объём и цена за единицу в ней уже есть: «2.1 покраска: 750 тг/м², 19 м²» — 2.1 это номер (круг 66)
  const ONE = /^\s*\d{1,2}\.\d{1,2}[.)]?\s+[^\d\n]{4}(?:.*[\s,;:(]\d+(?:[.,]\d+)?\s*(?:[мm][2²]|м\.?\s?кв|кв|м\.?\s?п|шт|шаршы).*\d{3}|.*\d{3}.*[\s,;:(]\d+(?:[.,]\d+)?\s*(?:[мm][2²]|м\.?\s?кв|кв|м\.?\s?п|шт|шаршы))/i;
  const raw = src.map((x) => unMd(x.replace(WA, ""))).map((x) => x.replace(/(?:https?:\/\/|www\.)\S+/gi, " ").replace(/^\s*\d{1,3}\s*[.)]?\t+(?=[^\t\d])/, "").replace(/\t+/g, " ; ").replace(/\s+/g, " ").trim().replace(sub || ONE.test(x) ? /^\d{1,2}\.\d{1,2}[.)]?\s+(?=[а-яёәіңғүұқөһ]{4})(?!(?:метр|квад|литр|тыс|млн|милл|шаршы|тенге|теңге|рулон|меш|пог|штук(?!ат)|упак|ведр|кило))/i : /^$/, "") /* «2.1 покраска стен: 850 тг/м², 63,6 м²» — номер пункта (круг 66) */.replace(/^\d{1,2}(?:[.)](?=[А-ЯЁӘІҢҒҮҰҚӨҺа-яёәіңғүұқөһA-Za-z]{3})|\.\d{1,2}[.)]?\s*(?=[А-ЯЁӘІҢҒҮҰҚӨҺA-Z][а-яёәіңғүұқөһa-z]{2}))/, "")).map(joinM2);
  const isHead = src.map((x) => /^\s*(?:#{1,6}\s|\*\*[^*\n]+\*\*\s*:?\s*$)/.test(x));
  const LBL = re("^\\s*(?:объ[её]м|кол-?во|количество|площадь|цена|расценка|стоимость|сумма|көлем\\W*|бағас\\W*|сомас\\W*|құн\\W*|volume|quantity|area|price|rate|cost)[^:]{0,20}:\\s*");
  const SUMLBL = re("^\\s*(?:стоимость|сумма|сомас\\W*|құн\\W*|cost)");
  for (let i = 0; i < raw.length; i++) {
    const head = raw[i].replace(/^\d{1,3}\s*[.)]\s+/, "");
    if (!head || LBL.test(head) || !(LABOR.some(([, r]) => r.test(head)) || MATS.some(([, r]) => r.test(head)))) continue;
    let j = i + 1; const labs = [], kinds = [];
    while (j < raw.length && LBL.test(raw[j])) { kinds.push(SUMLBL.test(raw[j]) ? "sum" : "x"); labs.push(raw[j].replace(LBL, "")); j++; }
    const nums = numbers(head).length;
    // без чисел в заголовке — от двух подписей; с числом — хотя бы одна подпись «цена/объём» (а не «Сумма:» итога после позиции)
    if (!labs.length || (nums === 0 ? labs.length < 2 : nums > 1 || !kinds.includes("x"))) continue;
    const k0 = head.search(/\d/), name = k0 < 0 ? head : head.slice(0, k0), rest = k0 < 0 ? "" : head.slice(k0);
    raw[i] = (QTY1.test(rest) ? [name, rest, ...labs] : [name, ...labs, rest]).join(" ").replace(/\s+/g, " ").trim();
    isHead[i] = false;
    for (let k = i + 1; k < j; k++) raw[k] = "";
  }
  for (let i = 0; i < raw.length; i++) if (/^[^а-яёәіңғүұқөһa-z]*(?:демонтаж\S*(?:\s+работ\S*)?|бұзу(?:\s+жұмыс\S*)?)\s*:\s*$/i.test(raw[i])) {
    let j = i + 1; for (; j < raw.length && /\d/.test(raw[j]) && !TOTAL.test(raw[j]) && !PREPAY.test(raw[j]) && !VERB.test(raw[j]); j++) raw[j] = "Демонтаж: " + raw[j].replace(/^\d{1,3}\s*[.)]\s+/, "");
    if (j > i + 1) raw[i] = "";
  }
  // «Штукатурка стен» на одной строке, «38 м2 x 2500 = 95 000» на следующей — одна позиция (круг 50)
  const known = (x) => LABOR.some(([, r]) => r.test(x)) || MATS.some(([, r]) => r.test(x));
  { // ячейки таблицы каждая с новой строки: «Штукатурка / м2 / 45 / 1800 / 81000», «Обои 45м2 / 54 000», «Итого / 139 500» (круг 66)
    const CELL = /^[=\s]*(?:\d[\d\s\u00a0.,]*(?:₸|тг\.?|тенге|kzt|м\s*[2²]|кв\.?\s*м|м|шт)?\.?|(?:м\s*[2²]|кв\.?\s*м|п\.?\s*м|м\.?\s*п|м|шт|мп|пм)\.?)$/i, NOTOT = /^\D{0,40}$/;
    const next = (i) => { let j = i + 1; while (j < raw.length && !raw[j]) j++; return j; }, one = (x) => { const n = numbers(x); return n.length === 1 && QTY1.test(x) && n[0].v < 1000; }, bare = (x) => x && /\d/.test(x) && CELL.test(x);
    const lump = raw.filter((x, i) => known(x) && one(x) && !bare(raw[next(i)])).length === 0; // «Ламинат 20 м2 / Плинтус 17 м / 85 000» — это цена за всё, а не плинтуса
    for (let i = 0; i < raw.length; i++) {
      if (!raw[i] || CELL.test(raw[i])) continue;
      const cells = []; let j = next(i); while (j < raw.length && CELL.test(raw[j]) && cells.length < 5) { cells.push(j); j = next(j); }
      const nums = cells.filter((k) => /\d/.test(raw[k])).length;
      if (TOTAL_START.test(raw[i]) && NOTOT.test(raw[i]) && nums === 1 ? true : (known(raw[i]) || (cells.length && !/\d/.test(raw[cells[0]].replace(/[23]$/, "")) && !TOTAL.test(raw[i]))) && (NOTOT.test(raw[i]) ? nums >= 2 : lump && nums === 1 && cells.length === 1 && one(raw[i]) && numbers(raw[cells[0]])[0]?.v >= 1000))
        { const last = nums > 3 ? cells.pop() : -1; if (last < 0 || cells.length) { raw[i] += " " + cells.map((k) => raw[k].replace(/^[=\s]+/, "")).join(" ; "); for (const k of cells) raw[k] = ""; } }
    }
  }
  for (let i = 0; i < raw.length - 1; i++) {
    const head = raw[i].replace(/^\d{1,3}\s*[.)]\s+/, ""), nx = raw[i + 1];
    if (head && !/\d/.test(head.replace(/\d\s*-?\s*(?:х\s+|ух\s+)?(?:сло[йяеё][а-яё]*|раза?|қабат[а-яәіңғүұқөһ]*|рет)(?![а-яё])/gi, "")) /* «в 2 слоя» — не объём (круг 61) */ && head.length <= 120 && !isHead[i] && known(head) && /^\d/.test(nx) && !/^\d{1,3}\s*[.)]\s/.test(nx) && !known(nx) && !TOTAL.test(nx) && !PREPAY.test(nx) && !TOTAL.test(head)) { raw[i + 1] = raw[i].replace(/[:\s–—-]+$/, "") + " " + nx; raw[i] = ""; }
  }
  // «Штукатурка стен» / «40 м2 x 2500» / «100 000» — сумма на третьей строке (круг 51: считалась ещё одной позицией)
  for (let i = 0; i < raw.length - 1; i++) {
    let j = i + 1; while (j < raw.length && !raw[j]) j++;
    if (!raw[i] || j >= raw.length || !known(raw[i]) || !/^[=\s]*\d[\d\s\u00a0.,]*(?:₸|тг\.?|тенге|kzt)?\.?$/i.test(raw[j])) continue;
    const a = numbers(raw[i]), b = numbers(raw[j]);
    if (a.length === 2 && b.length === 1 && b[0].v >= 1000 && near(a[0].v * a[1].v, b[0].v, 0.01)) { raw[i] = `${raw[i]} = ${raw[j].replace(/^[=\s]+/, "")}`; raw[j] = ""; }
  }
  for (let i = 0; i < raw.length - 1; i++) {
    const head = raw[i].replace(/^\d{1,3}\s*[.)]\s+/, "");
    if (head && !(/:$/.test(head) && !known(head) && known(raw[i + 1])) && !/^(?:работ[аы]|материалы?|жұмыс(?:тар)?|материалдар)$/i.test(head) && !/тысяч|тенге|теңге/i.test(head) /* цена словами — это отдельная позиция, со следующей не склеиваем (круг 60) */ && (!/\d/.test(head) || /^[^\d]+ \d{1,2}$/.test(head)) && head.length <= 120 && new RegExp(`^[${L}]`).test(raw[i + 1]) && raw[i + 1][0] === raw[i + 1][0].toLowerCase() && raw[i + 1][0] !== raw[i + 1][0].toUpperCase()) { raw[i + 1] = raw[i] + " " + raw[i + 1]; raw[i] = ""; }
  }
  const heads = new Set();
  src.forEach((x, i) => { if (isHead[i] && raw[i]) heads.add(raw[i]); });
  const isItem = (p) => /\d/.test(p) && (LABOR.some(([, r]) => r.test(p)) || MATS.some(([, r]) => r.test(p)) || TOTAL.test(p) || PREPAY.test(p));
  const RECAP = re("^\\s*(?:кратко|коротко|если коротко|резюме|итак|қысқаша|summary|in short)<E>");
  const split = (x) => {
    if (RECAP.test(x)) return [x];
    if (x.includes(" ; ")) return [x]; // строка таблицы (табы) — не делим
    { // «Обои 40 м2 52000тг, плинтус 16м 9600тг, ламинат 16м2 28800тг = 90400тг» — после «=» итог всей строки (круг 68)
      const m = x.match(/^(.*\d.*?)\s*=\s*(\d[\d\s\u00a0.,]*(?:₸|тг\.?|тенге|теңге|тыс\.?)?)\s*$/i), v = m ? m[1].split(new RegExp(`[,;+](?=\\s*[${L}])`, "i")).map((p) => p.trim()) : [];
      if (v.length >= 2 && v.every((p) => new RegExp("[" + L + "]{3}", "i").test(p) && numbers(p).some((n) => n.v >= 100)) && ((!/=/.test(m[1]) && v.some(known) && v.every((p) => numbers(p).length >= 2)) || near(v.reduce((a, p) => a + numbers(p).pop().v, 0), numbers(m[2])[0]?.v, 0.001)) && numbers(m[2])[0]?.v > Math.max(...v.map((p) => Math.max(...numbers(p).map((n) => n.v))))) return [...v, "Итого " + m[2]]; }
    { // «Радиатор 24 шт по 27 600. Итого 662 400»; «Радиатор 24 шт по 23 500; гипсокартон 32 шт по 2 600» — вся смета одной строкой (круг 68)
      const m = x.match(/^(.*\d.*?)[.;]\s+((?:итого|всего|барлығы|жиыны)\s*[:=—–-]?\s*\d[\d\s\u00a0.,]*(?:₸|тг\.?|тенге|теңге|тыс\.?|мың)?\s*)$/i);
      if (m && !TOTAL.test(m[1]) && numbers(m[1]).some((n) => n.v >= 1000)) {
        const w = split(m[1]), v = m[1].split(new RegExp(`[,+](?=\\s*[${L}])`, "i")).map((p) => p.trim());
        if (w.length === 1 && v.length >= 2 && v.every((p) => numbers(p).length) && near(v.reduce((a, p) => a + numbers(p).pop().v, 0), numbers(m[2])[0]?.v, 0.001)) return [...v, m[2]];
        return [...w, m[2]]; }
      const sm = x.split(/;\s*/).filter(Boolean); if (sm.length >= 2 && (sm.some(known) || sm.every((p) => numbers(p).some((n) => n.v >= 1000))) && sm.every((p) => new RegExp("^[^\\d]*[" + L + "]{3}", "i").test(p) && !DISC.test(p) && !TOTAL.test(p) && !/^\s*(?:цена|бағасы|выходит|получается)(?![а-яё])/i.test(p) && numbers(p).some((n) => n.v >= 1000 || (n.v >= 100 && known(p) && numbers(p).length >= 2)))) return sm; }
    { // «Спальня 14 кв.м.: обои, ламинат, плинтус, 1 дверь. Работа 270 000 тг» — перечень без цен и цена за всё, а не цена обоев (круг 68)
      const m = x.match(/^(.*[,;].*?)[.;:!]\s+((?:за\s+)?(?:вс[юя]\s+)?(?:работ[аыу]|жұмыс[а-яәіңғүұқөһ]*)\s*[:=—–-]?\s*\d.*)$/i);
      if (m && m[1].split(/[,;:]/).filter((p) => known(p)).length >= 2 && !numbers(m[1]).some((n) => n.v >= 100) && numbers(m[2]).some((n) => n.v >= 10000)) return [m[2]]; }
    { const v = x.replace(/(\d\s*(?:тысяч[аи]?|тыс\.?|тыщ[аи]?|тенге|теңге|тг\.?|мың))\s+(?=(?:(?:ну|и|а|потом|плюс)\s+)*[а-яёәіңғүұқөһ]{4,})/gi, "$1\u0000").split("\u0000"); if (v.length >= 3 && v.every((p) => numbers(p).length && (known(p) || TOTAL.test(p)))) return v; } // «штукатурка 80 тысяч шпаклевка 60 тысяч …» — надиктовано без запятых (круг 66)
    { const sm = x.split(/;\s*/).filter(Boolean); if (sm.length >= 3 && sm.slice(0, -1).every((p) => known(p) && numbers(p).length) && TOTAL_START.test(sm[sm.length - 1])) return sm; } // вся смета одной строкой через «;» (круг 51)
    { const pp = x.search(PREPAY); if (pp > 0 && (TOTAL_START.test(x) || TOTAL2.test(x)) && /\d/.test(x.slice(0, pp)) && /\d/.test(x.slice(pp))) return [x.slice(0, pp), x.slice(pp)]; } // «Итого 150000 предоплата 50000» — две записи (круг 53)
    const cut = x.search(/[,;]\s*(?:всего|итого|итог|барлығы|жалпы|total)(?![a-zа-яёәіңғүұқөһ])/i);
    // «Плитка 1 м2 — 6000, всего 30 м2 = 180 000» — одна позиция; «штукатурка …, стяжка …, итого …» — вся смета одной строкой (круг 53)
    const tail = cut > 0 && x.slice(0, cut).split(new RegExp(`[,;](?=\\s*[${L}])`, "i")).filter((p) => known(p) && numbers(p).length).length >= 2;
    if (cut >= 0 && !tail) return [x];
    const parts = x.split(new RegExp(`[,;](?=\\s*[${L}])|[.!](?=\\s+[${L}])`, "i")).map((p) => p.trim()).filter(Boolean);
    while (parts.length >= 3 && !/\d/.test(parts[0]) && !known(parts[0])) parts.shift(); // «Здравствуйте. Обои 45 кв 1200, ламинат 20 кв 1600. Итого …» — приветствие (круг 66)
    // «Люстра: EGLO 39973, подвесной светильник — 1 шт × 25 350 ₸»: цена только у последней части — это одна позиция (артикул — не сумма)
    const priced = (p) => /₸|тг|тенге|kzt|=|×/i.test(p);
    if (parts.some(priced) && !parts.every(priced) && !((tail || (parts.length >= 3 && TOTAL_START.test(parts[parts.length - 1]))) && parts.slice(0, -1).every((p) => numbers(p).length >= 2))) return [x];
    if (parts.some((p) => p.split("(").length !== p.split(")").length)) return [x];
    if (parts.length >= 3 && !known(parts[0]) && !priced(parts[0]) && numbers(parts[0]).length <= 1 && /\d\s*(?:м\s*[2²]|кв)/i.test(parts[0]) && parts.slice(1).every(isItem)) parts.shift();
    // «…, порожек 1 шт 3000 тг, итого …», «фартук 2,3 кв — 18 000»: слово не знаем, но цена у него своя
    const own = (p) => { const v = numbers(p).map((n) => n.v); return v.length >= 2 || v[0] >= 1000; }, named = (p) => new RegExp("^[^\\d]*[" + L + "]{3,}", "i").test(p) && own(p);
    if (parts.length >= 3 && parts.filter(isItem).length >= 2 && parts.every((p) => (isItem(p) ? own(p) : named(p)))) return parts;
    return parts.length >= 2 && parts.every(isItem) ? parts : [x];
  };
  const lines = raw.flatMap((x) => (x ? split(x) : [])).filter((x) => x && /\d/.test(x)).slice(0, 400);
  const totals = []; let discount = 0, discPct = 0, pctRows = [];
  let since = 0; const gaps = [], small = [];
  const condDisc = []; // «скидка 10% при полной оплате» — условие, а не вычет: вычитаем, только если так сходится «Итого» (круг 53)
  for (const full of lines) {
    let line = full, after = null;
    { const z = full.replace(/\([^()\d]*\d{1,3}\s*(?:меш|рул|банк|ведр|упак|пач|қап)[^()\d]*\)/gi, " "); if (z !== full && known(z) && numbers(z).length >= 2) line = z; }
    { // «Покраска 40 м² × 900 = 36 000 (со скидкой 10% = 32 400)» — в счёт идёт цена после скидки
      const m = known(full) && !DISC.test(full.slice(0, 1)) && full.match(/[(,;–—-]?\s*(?:со?\s+)?(?:скидк\S*|жеңілдік\S*)\s*(\d{1,2})\s*%\s*[)=:–—-]+\s*(\d[\d\s\u00a0.,]*\d)/i);
      if (m && m.index > 0) { const b = numbers(full.slice(0, m.index)).map((n) => n.v), v = numbers(m[2])[0]?.v; if (v > 0 && b.some((x) => near(x * (1 - m[1] / 100), v, 0.01))) { line = full.slice(0, m.index); after = v; } }
    }
    if (/;.*;/.test(line) && !/\d{3}/.test(line) && /кол-?во|колич|объ[её]м|ед\.?\s*изм/i.test(line) && /цена|сумма|стоимость/i.test(line)) continue; // шапка таблицы «… ; Цена ; Скидка 10% ; Сумма» — не скидка (круг 66)
    if (!known(line) && /^\s*(?:а\s+)?(?:если|егер)\s/i.test(line) && !DISC.test(line) && !PREPAY.test(line)) continue; // «Если с материалом, то 160 000» — условие, а не позиция (круг 66)
    { const m = DISC.test(line) && !TOTAL.test(line) && !known(line) && line.match(/(\d{1,2})\s*%/); if (m && numbers(line).length <= 1 && /(?:^|\s)(?:при|если)\s/i.test(line)) { condDisc.push({ line, pct: +m[1] }); continue; } }
    const pp = line.search(PREPAY);
    if (pp >= 0 && /не плат|совет|рекоменд|кеңес|don.?t pay/i.test(line)) continue;
    if (pp >= 0 && !(pp > 0 && (LABOR.some(([, r]) => r.test(line)) || MATS.some(([, r]) => r.test(line))))) {
      const pct = line.match(/(\d{1,3})\s*%/), ns = numbers(line);
      prepay = pct && +pct[1] <= 100 ? { pct: +pct[1] } : ns.length ? { sum: Math.max(...(numbers(line.slice(pp).replace(/(?:остат|осталь|қалған).*/i, "")).length ? numbers(line.slice(pp).replace(/(?:остат|осталь|қалған).*/i, "")) : ns).map((n) => n.v)) } : null; // число после слова «аванс» (круг 66)
      if (prepay) rows.push({ line, kind: "prepay", ...prepay });
      continue;
    }
    if (SKIP.test(line)) continue;
    { // «Зал 20 м²: штукатурка 81 000» — 20 м² это пол комнаты, а не стены (круг 55)
      const m = line.match(/^\s*(?:зал|гостин|спальн|кухн|комнат|детск|коридор|прихож|ванн|сан|қонақ|жатын|ас\s*үй|дәліз)[^:\d]{0,24}\d+(?:[.,]\d+)?\s*(?:м2|м²|кв\.?\s*м?\.?)\s*:\s*(\D.*\d.*)$/i);
      if (m && /штукатур|шпакл|шпатл|покрас|окрас|красить|обо(?:и|ев|й|ям|ями|ях)(?![а-яё])|сылау|бояу|тұсқағаз/i.test(m[1])) line = m[1];
    }
    if (/(?:^|\D)\d{4}([ -]?)\d{4}\1\d{4}\1\d{4}(?!\d)/.test(line) && !known(line)) continue; // номер карты (круг 55)
    if (total != null && !TOTAL.test(line) && (known(line) ? /^[^а-яё]*(?:после|перед|по\s+(?:завершени|окончани))/i.test(line) && numbers(line).length === 1 : PAYSTEP.test(line))) continue; // график оплаты под «Итого» (круг 55)
    if (RECAP.test(line) && rows.some((r) => r.kind !== "prepay")) continue; // пересказ того, что уже разобрали
    const ns = (TOTAL_START.test(line) && !known(line) ? numbers(line) : pickNs(numbers(line), line)).slice(-8); // в строке сметы больше 8 чисел не бывает; без предела перебор q×r=s зависал на мусоре
    if (!ns.length) continue;
    const hasItem = LABOR.some(([, r]) => r.test(line)) || MATS.some(([, r]) => r.test(line));
    const loOf = (v) => (v ? ns.find((x) => x.v === v && x.lo)?.lo : undefined);
    const dpos = line.search(DISC), sub = SUBTOT.test(line) && rows.some((r) => r.kind === "labor" || r.kind === "mat"), tpos = sub ? 0 : line.search(TOTAL);
    // «скидка» внутри позиции («Укладка ламината … (скидка 10%)») — это позиция, а не скидка
    const disc = dpos >= 0 && !(hasItem && dpos > 0);
    // «Итого со скидкой 72 000» — итог после скидки; «Скидка 10% от итого 11 000» и «Сумма скидки» — сама скидка
    if (disc && tpos >= 0 && tpos < dpos && !/сумм\S*\s+скидк/i.test(line)) { // скидка — разница с прошлым «Итого», если отдельной строки не было
      const mx = Math.max(...ns.map((n) => n.v)), yy = numbers(line.slice(dpos)).map((n) => n.v).filter((x) => x >= 1000), y = yy.find((x) => x >= mx * 0.5 && x < mx) ?? yy[0], v = y < mx && y >= mx * 0.5 ? y : mx;
      if (v < mx && !discount && !discPct) discount = mx - v;
      if (total != null && v < total && !discount && !discPct) discount = total - v;
      total = v; totals.length = 0; gaps.length = 0; totals.push(v); gaps.push(since); since = 0; rows.push({ line, kind: "total", sum: v }); continue;
    }
    if (disc) { // «Скидка 5% = 119 700», «Со скидкой 120 000» — новый итог, а не вычет на 119 700 (круг 55)
      const pc = line.match(/(\d{1,2}(?:[.,]\d+)?)\s*%/), base = total ?? rows.reduce((a, r) => a + (["labor", "mat", "unknown"].includes(r.kind) ? r.sum || 0 : 0), 0), v = Math.max(...ns.map((n) => n.v));
      if (base > 0 && v >= base * 0.5 && v < base && (pc ? near(v, base * (1 - toNum(pc[1]) / 100), 0.01) : /(?:^|\s)(?:со|с\s+уч[её]том)\s+скидк|жеңілдікпен/i.test(line))) {
        if (!discount && !discPct) discount = base - v;
        total = v; totals.length = 0; gaps.length = 0; totals.push(v); gaps.push(since); since = 0; rows.push({ line, kind: "total", sum: v }); continue;
      }
      const pct = line.match(/(\d{1,2}(?:[.,]\d+)?)\s*%/), big = ns.filter((n) => !pct || n.v !== toNum(pct[1])).map((n) => n.v).filter((v) => v >= 100);
      if (big.length) { discount += Math.max(...big); rows.push({ line, kind: "discount", sum: Math.max(...big) }); }
      else if (pct && toNum(pct[1]) < 100) { discPct += toNum(pct[1]); const row = { line, kind: "discount", sum: null }; pctRows.push(row); rows.push(row); }
      continue;
    }
    // «Итого по покраске 50 000», «Итого плитка: 72 000» — подытог раздела, а не позиция
    if (tpos >= 0 && (sub || !hasItem || TOTAL_START.test(line))) {
      let v = Math.max(...ns.map((n) => n.v));
      { const m = ns.length > 1 && (line.slice(0, 300).match(/(\d[^а-яё]*(?:тыс\S*|млн|мың|к|т|тг|тенге)?\.?)\s*вместо\s/i) || line.slice(0, 300).match(/(?:для\s+вас|сделаю\s+за|отдам\s+за|уступлю\s+за|\sстало|сізге)\D{0,12}(\d.*)$/i)), n = m && numbers(m[1])[0]?.v; if (n >= v * 0.5 && n < v) { if (!discount && !discPct && near(rows.reduce((a, r) => a + (["labor", "mat", "unknown"].includes(r.kind) ? r.sum || 0 : 0), 0), v, 0.01)) discount = v - n; v = n; ns.splice(0, ns.length, { v: n }); } } // (круг 66)
      if (v < 1000) continue;
      // «К оплате» после скидки: это итог всей сметы, прошлые «Итого» — до скидки
      if ((discount || discPct) && totals.length && v < total) { totals.length = 0; gaps.length = 0; }
      total = v; totals.push(v); gaps.push(since); since = 0; rows.push({ line, kind: "total", sum: v });
      totalNs = ns; totalApprox = APPROX.test(line); continue;
    }
    if (PROSE_HARD.test(line) && !/[=×*]|\d\s*[xх]\s*\d/i.test(line)) continue;
    const unit = unitOf(line), verb = VERB.test(line), matUnit = unit === "bag" || (BRAND.test(line) && !/материал\S*\s*(?:заказчик|клиент|наш|ваш)|(?:^|\s)со?\s+материал/i.test(line));
    // «под покраску / под обои / под плитку» — для чего работа, а не вторая работа в строке
    const wline = line.replace(/(?:^|\s)под\s+(?:покраск|обо|плитк|ламинат|тұсқағаз)\S*/gi, " ");
    let lab = LABOR.find(([, r]) => r.test(wline)), mat = MATS.find(([, r]) => r.test(wline));
    if (lab && /^[^а-яёәіңғүұқөһa-z]*(?:грунт|праймер|primer|астар|клей|желім|glue)/i.test(line)) lab = undefined; // и «Клей для обоев — 2 пачки» — материал, не поклейка // «Грунтовка стен 40 м2» — не покраска: своей вилки нет
    if (lab?.[0] === "paint_walls" && /обо(?:и|ев|й|ям|ями|ях)(?![а-яё])|обойлар|обоев|тұсқағаз|wallpaper/i.test(line) && /поклей|наклей|клеить|клейк|жапсыр|hang/i.test(line)) lab = LABOR.find(([k]) => k === "wallpaper_hang");
    if (lab?.[0] === "skirting_mount" && unit === "m2") lab = LABOR.find(([k, r]) => (k === "tile_lay" || k === "laminate_lay") && r.test(wline)) || lab;
    if (/подложк|астар|underlay/i.test(line) && !/(?:^|\s)(?:укладк|уклад|монтаж|настил)/i.test(line) && !/ламинат\S*\s*(?:\+|и|с|со|мен)\s*подлож/i.test(line)) { if (lab?.[0] === "laminate_lay") lab = undefined; if (mat?.[0] === "laminate") mat = undefined; } // «Подложка для ламината 12 м² — 4 000» — не ламинат
    if (/клей|грунт|затирк|желім|glue|grout|primer|adhesive/i.test(line) && (/^[^а-яёәіңғүұқөһa-z]*(?:клей|грунт|затирк|желім|glue|grout|primer|adhesive)/i.test(line) || /(?:для|под)\s+(?:плит|кафел|керамогр)|\bfor\s+til/i.test(line)) && !/укладк|уклад|облицов|монтаж|\blay(?:ing)?\b/i.test(line)) { if (lab?.[0] === "tile_lay") lab = undefined; if (mat && (mat[0] === "tile" || mat[0] === "floor_tile")) mat = undefined; } // «Клей для плитки 20 м²», «Затирка 2 уп» — расходник, не плитка
    if (/входн|металлич|сейф|кіре ?беріс/i.test(line)) { if (lab?.[0] === "door_install") lab = undefined; if (mat?.[0] === "door") mat = undefined; }
    const qtyOnly = ns.length === 1 && QTY1.test(line) && (ns[0].v < 500 || (unit === "m" && ns[0].v < 1000)); // «Штукатурка 1800 м2» — это цена за м², а не 1800 м² (круг 55)
    // «Монтаж плинтуса — 800 тг/п.м., 18 п.м.»: первое число с «/ед.» — расценка, второе — объём (а не сумма 18 ₸)
    const perPair = () => (ns.length === 2 && ns[0].v >= 50 && ns[1].v > 0 && ns[1].v < ns[0].v && /\d\s*(?:₸|тг\.?|тенге|kzt)?\s*(?:\/|за\s+(?:1\s*)?)\s*(?:м|m[2²]|п[./]?\s*м|пог|шт|кв|шаршы|точк|ед|дана|орын)/i.test(line) ? { qty: ns[1].v, rate: ns[0].v } : null);
    // «3000 тг/м2 x 60 м2 = 280 000»: первой стоит цена — меняем местами, иначе при ошибке счёта выходило 3000 м² по 60 ₸ (круг 51)
    const rateFirst = () => (ns.length === 3 && ns[0].v >= 50 && RATE1.test(line) && !(ns[1].v > ns[0].v * 3) ? parseNums([ns[1], ns[0], ns[2]]) : null);
    // «Потолок 20м2*4500=90 000 со светильниками 6шт*3000=18000 итого 108 000»: цена — из первой формулы, сумма — общая (круг 56)
    const chain = () => { const v = ns.map((x) => x.v), k = Math.floor(v.length / 3); if (k < 2 || v.length - k * 3 > 1) return null; let sum = 0; for (let i = 0; i < k; i++) { if (!(v[i * 3 + 2] >= 100 && near(v[i * 3] * v[i * 3 + 1], v[i * 3 + 2], 0.01))) return null; sum += v[i * 3 + 2]; } return v.length === k * 3 || near(sum, v[v.length - 1], 0.01) ? { qty: v[0], rate: v[1], sum } : null; };
    // «Двери 1 шт установка 15 000, доборы 5 000, наличники 3 000»: цена двери — первая, остальное — к сумме строки
    const doorAdd = () => { if (lab?.[0] !== "door_install" || ns.length < 3 || !/доб[оа]р|налични|ручк|замк|замо?к|петл/i.test(line) || !(ns[0].v <= 20) || ns.slice(1).some((x) => x.v < 1000)) return null; const [q, r, ...o] = ns.map((x) => x.v), add = o.reduce((a, x) => a + x, 0); return near(q * r, o[0], 0.01) ? null : { qty: q, rate: r, sum: q * r + add }; };
    const mulPair = () => (ns.length === 2 && ns[0].v >= 50 && ns[0].v < 1000 && ns[1].v < ns[0].v && /\d\s*(?:₸|тг\.?|тенге)?\s*[*×хx]\s*\d/i.test(line) && (lab || mat) ? { qty: ns[1].v, rate: ns[0].v } : null); // «Плинтус 600*18» — цена × метры, а не 18 ₸ (круг 66)
    if (lab?.[0] === "light_install" && mat?.[0] === "stretch_ceiling" && chain()) { seen.add("light_install"); lab = undefined; } // свет — вторая формула той же строки
    const workMat = () => { // «Обои работа 1200 материал 3500 за м2, 40 м2» — цена за м² это работа + материал; «работа 36 000 материал 100 000 за пол 20 м2» — сумма 136 000 (круг 68)
      if (ns.length > 3 || ns.length < 2 || /=/.test(line)) return null;
      const m = line.match(/(?:работ|материал|жұмыс)([^\d]{0,14})(\d[\d\s\u00a0.,]*?)\s*(?:₸|тг\.?|тенге)?(?:\s*(?:\/|за\s)\s*(?:м\s*[2²]?|кв|шт)\.?)?[\s,;+]*(?:и\s+)?(?:работ|материал|жұмыс)([^\d]{0,14})(\d[\d\s\u00a0.,]*?)(?=\s*(?:$|[^\d\s.,]|[.,]\s))/i) || line.match(/(?:^|[^\dа-яёa-z])(()\d[\d\s\u00a0.,]*?)\s*(?:₸|тг\.?|тенге)?\s*(?:за\s+)?(?:работ|жұмыс|материал)[а-яәіңғүұқөһ]*[\s,;+]*(?:и\s+)?()(\d[\d\s\u00a0.,]*?)\s*(?:₸|тг\.?|тенге)?\s*(?:за\s+)?(?:работ|жұмыс|материал)/i)?.map((g, i, z) => (i === 2 ? z[1] : g)) || line.match(/(?:^|[^\dа-яёa-z])()(\d[\d\s\u00a0.,]*?)\s*(?:₸|тг\.?|тенге)?\s*(?:за\s+)?(?:работ|жұмыс)[а-яәіңғүұқөһ]*[\s,;+]*(?:и\s+)?материал[а-яәіңғүұқөһ]*([\s:=—–-]*)(\d[\d\s\u00a0.,]*?)(?=\s*(?:$|[^\d\s.,]|[.,]\s))/i); if (!m) return null;
      const v = ns.map((n) => n.v), a = toNum(m[2].trim()), b = toNum(m[4].trim()), i = v.indexOf(a), k = v.indexOf(b, i + 1), q = v.find((x, j) => j !== i && j !== k); if (i < 0 || k <= i || (q == null) !== (ns.length === 2) || q >= 1000) return null;
      const RL = lab && cityRates(P.labor?.[lab[0]], city), wk = /материал[^\d]*\d.*(?:работ|жұмыс)/i.test(line) ? b : a;
      const per = PER_UNIT.test(line) || (q > 0 && !FOR_ALL.test(line) && ((a + b) / q < 500 || (RL && sumOrRate(wk, q, RL.econ, RL.premium) === "rate" && wk <= RL.premium * 2)));
      return per ? (q > 0 && Math.max(a, b) < Math.max(10000, 10 * Math.min(a, b)) ? { qty: q, rate: a + b, sum: Math.round(q * (a + b)) } : q > 0 && wk * 2 < a + b ? { qty: q, rate: Math.round(wk + (a + b - wk) / q), sum: Math.round(q * wk + (a + b - wk)) } /* работа за м², материал суммой */ : q > 0 && !PER_UNIT.test(line) && (a + b) / q < 500 ? { qty: q, rate: Math.round((a + b) / q), sum: a + b } : null) : a >= 3000 && b >= 3000 ? { ...(q > 0 ? { qty: q, rate: Math.round((a + b) / q) } : {}), sum: a + b } : null; };
    const pn = () => (qtyOnly ? { qty: ns[0].v } : workMat() || chain() || doorAdd() || layerTriple(ns, line) || perPair() || mulPair() || rateFirst() || parseNums(ns));
    // работа или материал: глагол работы → работа; фасовка или бренд → материал; иначе — что нашлось
    let kind = lab && verb ? "labor" : mat && (matUnit || !lab) ? "mat" : lab && !matUnit ? "labor" : mat ? "mat" : "unknown";
    if (kind === "mat" && verb && !lab && mat[0] !== "stretch_ceiling") kind = "unknown";
    if (kind === "unknown") {
      const mx = Math.max(...ns.map((n) => n.v));
      // служебные строки (срок, дата, гарантия, телефон), мелкие числа, год («Смета 2026»), номера — не позиции сметы
      const qxr = ns.length === 2 && /\d\s*(?:м2|м²|кв\.?\s*м|п\.?\s*м|м|шт)?\.?\s*[xх×*]\s*\d/i.test(line) && ns[0].v * ns[1].v >= 1000 || ns.length === 2 && ns[1].v >= 50 && ns[0].v * ns[1].v >= 1000 && !SERVICE.test(line) && !/^[^а-яё]*(?:квартир[а-я]*|кв\.|дом|объект|площадь|адрес|жк|пәтер[а-яі]*)[^а-яё\d]*\d/i.test(line) && /\d\s*(?:м\s*[2²]|квадрат[а-яё]*|шаршы(?:\s*метр[а-яё]*)?|метр[а-яё]*|кв\.?\s*м?|п\.?\s*м|м\.?\s*\/?\s*п|пог[а-яё]*\.?\s*м[а-яё]*|м|штук[а-яё]*|шт|дана)\.?\)?\s*(?:[-–—=:;|,]|по|за)?\s*\d{2,3}\s*(?:₸|тг\.?|тенге|т)?\s*(?:(?:\/|за\s)\s*\S+)?\s*$/i.test(line); // «Грунтовка 40 м2 х 300» — позиция на 12 000
      const days = SERVICE.test(line) && ns.length === 3 && tripleOk(ns, line); // «Мастер 5 дней по 20 000 = 100 000» — позиция, а не срок (круг 66)
      if (PROSE.test(line) || (SERVICE.test(line) && !days) || (mx < 1000 && !qxr) || mx >= 1e10 || (ns.length === 1 && mx >= 2015 && mx <= 2040 && /(?:^|\D)20\d\d(?!\d)/.test(line) && !ns[0].money) /* «Грунтовка 2 100» — цена, а не год (круг 65) */) {
        if (ns.length === 1 && mx >= 100 && mx < 1000 && !PROSE.test(line) && !SERVICE.test(line) && new RegExp("^[^\\d]*[" + L + "]{3,}[^\\d]*\\d{3}\\s*(?:₸|тг\\.?|тенге|теңге)?\\s*$", "i").test(line)) small.push({ after: rows[rows.length - 1], row: { line: full, kind, sum: mx } }); // «Шпатель 500» — решит «Итого» (круг 68)
        continue;
      }
    }
    // «Розетки 6 шт по 2500» без глагола: если цена похожа на работу — работа
    if (kind === "labor" && mat && !verb) {
      // «Ламинат 20 м2 36 000»: что ближе к рынку — работа или материал (и цена ли это за м² или сумма)
      const R = cityRates(P.labor?.[lab[0]], city), T = P.materials?.[mat[0]]?.tiers, n = pn();
      const ps = ["econ", "mid", "premium"].map((t) => +(T?.[t]?.[city] ?? T?.[t]?.astana ?? T?.[t]?.price)).filter((x) => x > 0); // цена города, как в смете
      const fit = (lo, hi) => (n.rate != null ? Math.min(off(n.rate, lo, hi), n.range ? off(n.range.rate, lo, hi) : Infinity) :n.x != null ? Math.min(off(n.x, lo, hi), n.qty ? off(n.x / n.qty, lo, hi) : Infinity) : Infinity);
      const dl = R ? fit(R.econ, R.premium) : Infinity, dm = ps.length ? fit(Math.min(...ps), Math.max(...ps)) : Infinity;
      if (!(R && dl <= dm && dl <= Math.log(1.3))) kind = "mat";
    }
    // число и количество, а цена это или сумма — по рынку; второй вариант помним (alt): его выберет «Итого»
    const pick = (n, lo, hi) => {
      if (/\d{3}т(?![а-яё])/i.test(line) && n.x >= 1e5 && n.x < 1e6 && off(n.x / n.qty, lo, hi) > Math.log(3) && off(n.x / 1000, lo, hi) === 0) n.x /= 1000; // «Плинтус 17 м 800т» — 800 ₸ за метр
      if (unit === "pcs" && n.qty >= 20 && n.x >= 15000 && !PO_RATE.test(line) && (kind === "mat" ? mat[2] : LABOR_UNIT[lab[0]]) !== "pcs") { n.sum = n.x; return { rate: n.x, sum: Math.round(n.x * n.qty) }; } // «Плитка 500 штук раскладка 30 000» — 30 000 за всё, а не 15 млн (круг 68)
      const w = PO_RATE.test(line) ? "rate" : !PER_UNIT.test(line) && (FOR_ALL.test(line) || /(?:^|[^а-яё])за\s+(?:работ|материал|мастер|маленьк|больш)/i.test(line)) && !(lo > 0 && (FOR_ALL.test(line) ? n.x / n.qty < lo / 2 && n.x <= hi * 3 : off(n.x, lo, hi) <= off(n.x / n.qty, lo, hi))) ? "sum" : /* «Двери (2 шт) — 24 400 за квартиру» */ lab?.[0] === "debris" && kind === "labor" && n.qty > 1 && unit !== "lot" ? (n.x / n.qty < 150 ? "rate" : "sum") : sumOrRate(n.x, n.qty, lo, hi); n[w] = n.x; // «10 м2 по 3 500» — цена за единицу
      const o = w === "rate" ? { rate: Math.round(n.x / n.qty), sum: n.x } : { rate: n.x, sum: Math.round(n.x * n.qty) };
      return lo > 0 && hi > 0 && (o.rate < lo / 2 || o.rate > hi * 2) ? null : o; // запасной смысл с ценой вне рынка вдвое — не подгоняем под «Итого» («покраска 950» ≠ 30 ₸/м²)
    };
    // «Натяжной потолок 14 м² от 5 000 до 6 500»: вилка после количества — цена за единицу, если она ближе к рынку, чем «сумма / количество»
    const rangeFix = (n, lo, hi) => {
      if (!n.range || !(lo > 0 && hi > 0)) return;
      const mid = (a, b) => (a + b) / 2;
      if (off(mid(n.range.rateLo, n.range.rate), lo, hi) < off(mid(n.rateLo, n.rate), lo, hi)) Object.assign(n, n.range);
    };
    let row, alt = null;
    if (kind === "labor") {
      // «Демонтаж дверей 2 шт» — своя работа и цена за штуку, а не снятие покрытий за м² (круг 71)
      if (lab[0] === "demolition" && /двер|есік|(?:^|[^a-z])doors?(?![a-z])/i.test(line) && !/обо(?:и|ев|й|ям|ями|ях)(?![а-яё])|тұсқағаз|ламинат|линол|плитк|плинтус|паркет|потол|төбе|стен|қабырға|пол[аы]?(?![а-яё])|еден|перегород|отделк|покрыти|шкаф|установ|орнат|(?:^|[^е])монтаж|вставк|входн|металл/i.test(line.replace(/демонтаж/gi, "снятие"))) lab = ["door_demo", lab[1]];
      const cl = line.replace(/(?:до|под)\s+потол\S*/gi, " "), pw = lab[0] === "putty_walls" || lab[0] === "paint_walls", ceilAny = pw && /потол|т[өо]бе/i.test(cl), both = ceilAny && /стен|[қк]абыр[ғг]а/i.test(cl), ceil = ceilAny && !both; // «Покраска стен и потолка» — обе работы (круг 55)
      const key = ceil ? (lab[0] === "putty_walls" ? "putty_ceiling" : "paint_ceiling") : lab[0];
      // демонтаж плитки дороже снятия обоев и ламината — сверяем со своей вилкой, а не со средним по всем покрытиям
      const tileDemo = lab[0] === "demolition" && /плитк|плиточн|кафел|керамогранит|\btiles?\b|tiling/i.test(line) && !/потол|ceiling|төбе/i.test(line) && P.labor?.demolition?.tile && cityRates(P.labor.demolition.tile, city); // у городов без своих цен — Астана × k (r42)
      // снятие обоев дешевле среднего «демонтажа покрытий» — у него своя вилка (15.12)
      const wpDemo = lab[0] === "demolition" && !tileDemo && /обо(?:и|ев|й|ям|ями|ях)(?![а-яё])|обойлар|тұсқағаз|wallpaper/i.test(line) && !/стяжк|перегород|штукатур|бетон|кирпич/i.test(line) && P.labor?.demolition?.wallpaper && cityRates(P.labor.demolition.wallpaper, city);
      const noFork = /наливн/i.test(line) || (lab[0] === "demolition" && /плинтус|налични|skirting|baseboard/i.test(line)) || (lab[0] === "demolition" && !tileDemo && !wpDemo && /стяжк|перегород|штукатур|бетон|кирпич|screed|partition|plaster|concrete|brick/i.test(line)) || /^[^а-яёәіңғүұқөһa-z]*(?:затирк|grout|фуг)/i.test(line); // строка — сама затирка (а не «плитка с затиркой»)
      const misUnit = unit === "m" && (LABOR_UNIT[lab[0]] === "pcs" || LABOR_UNIT[lab[0]] === "lot"); // «Штробление 40 м 20 000»: вилка за точку, а тут метры
      const RW0 = noFork || misUnit ? null : tileDemo || wpDemo || cityRates(P.labor?.[lab[0]], city), dk = lab[0] === "debris" && !(ns[0]?.v > 1 && ns[0].v <= 20) ? ourLab.debris?.times || 1 : 1, RW = RW0 && dk > 1 ? { econ: RW0.econ * dk, mid: RW0.mid * dk, premium: RW0.premium * dk } : RW0, R = ceil && RW ? { econ: Math.round(RW.econ * 1.3), mid: Math.round(RW.mid * 1.3), premium: Math.round(RW.premium * 1.3) } : RW;
      const lu = LABOR_UNIT[lab[0]];
      const u = !unit ? lu : unit === "m" ? (lu === "pcs" || lu === "lot" ? "m" : lu) : unit;
      const n = pn();
      if (R) rangeFix(n, R.econ, R.premium);
      if (n.x != null) {
        if (R && n.qty) alt = pick(n, R.econ, R.premium);
        // без «за м²/за шт» в строке число выше полутора верхних цен — скорее сумма («Гидроизоляция 8000» в санузле)
        else if (R && FOR_ALL.test(line) && !PER_UNIT.test(line) && n.x > R.premium) n.sum = n.x; // «Поклейка обоев 12 000 за квартиру» — цена за всё (круг 68)
        else if (R && n.x >= R.econ * 0.3 && n.x <= R.premium * (PER_UNIT.test(line) ? 10 : /\/|per\s|бірлі|үшін/i.test(line) ? 3 : 1.5)) { n.rate = n.x; if (!/\/|(?:^|[^а-яё])по\s*\d|per\s|бірл|үшін/i.test(line) && !PER_UNIT.test(line)) alt = { sum: n.x, rate: 0 }; } // «Монтаж плинтуса 3 000» без объёма: цена или сумма — решит «Итого» (круг 65)
        else if (!R && n.qty && /\d\s*(?:м2|м²|кв\.?\s*м|п\.?\s*м|м|шт)?\.?\s*[xх×*]\s*\d/i.test(line)) n.rate = n.x; // без вилки: «12 м2 х 1 000» — это цена за м²
        else if (!R && n.qty > 1 && unit) { const per = PO_RATE.test(line) || n.x / n.qty < 150; n[per ? "rate" : "sum"] = n.x; alt = per ? { sum: n.x, rate: Math.round(n.x / n.qty) } : { rate: n.x, sum: Math.round(n.x * n.qty) }; } // «Наливной пол 20м2 1500»: 75 ₸ за м² не бывает — это цена за м² (круг 53)
        else n.sum = n.x;
      }
      if (LABOR_UNIT[lab[0]] === "lot" && n.qty == null) n.qty = 1;
      if (LABOR_UNIT[lab[0]] === "pcs" && n.qty == null && n.rate != null && n.sum == null) n.qty = 1;
      if (n.rate == null && n.sum != null && n.qty) n.rate = Math.round(n.sum / n.qty);
      if (n.sum == null && n.rate != null && n.qty) n.sum = Math.round(n.rate * n.qty);
      row = { line, kind, key, unit: u, qty: n.qty ?? null, rate: n.rate ?? null, sum: n.sum ?? null };
      { const lo = n.rateLo ?? loOf(row.rate); if (lo) Object.defineProperty(row, "rateLo", { value: lo, writable: true }); }
      if (n.bad && !pairsOk(ns) && !layersOk(line, n) && !roughOk(line, n, ns)) row.mathErr = { expect: Math.round(n.qty * n.rate) };
      const labs = (lab[0] === "demolition" && !/этап|кезең/i.test(line)) || lab[0] === "door_demo" ? [lab[0]] : LABOR.filter(([k, r]) => k !== "debris" && k !== "demolition" && r.test(wline)).map(([k]) => k); // «Демонтаж плитки» — одна работа, не две
      if (R && row.rate && u === LABOR_UNIT[lab[0]] && !PACK.test(line) && !COMBO.test(line) && !/декорати[вф]|венециан|короед/i.test(line) && labs.length < 2 && !(/подрозетник/i.test(line) && !verb)) { row.market = R; setVerdict(row); } // «Подрозетники 10 шт × 300» — это сами коробки, не работа
      for (const k of labs) { const pk = k === "putty_walls" ? "putty_ceiling" : k === "paint_walls" ? "paint_ceiling" : null; if (pk && (ceil || both)) seen.add(pk); if (!pk || !ceil) seen.add(k); }
      const o = ourLab[key];
      // наш объём — допущение «подшпаклевать 30% стен» (share): бригаде можно до всей площади стен, сверяем с ней
      const ck = both ? ourLab[lab[0] === "putty_walls" ? "putty_ceiling" : "paint_ceiling"] : null;
      const oq0 = (o && o.share > 0 && o.share < 1 ? o.full || Math.round((o.qty / o.share) * 10) / 10 : o?.qty) + (ck?.qty || (both && ctx.ours?.floor) || 0);
      const oq = wpDemo && ctx.ours?.walls ? Math.max(oq0, Math.round(ctx.ours.walls * 10) / 10) : oq0; // обои снимают со стен, а не с пола (круг 70)
      if (o && row.qty && OUR_UNIT[o.unit] === u && u !== "lot" && row.qty > oq * 1.2 && row.qty - oq >= 2) row.qtyMore = { ours: oq, pct: Math.round((row.qty / oq - 1) * 100) };
      seen.add(key);
      if (key === "paint_walls" || key === "wallpaper_hang") { seen.add("paint_walls"); seen.add("wallpaper_hang"); }
    } else if (kind === "mat") {
      const [key, , mu] = mat, T = P.materials?.[key]?.tiers;
      const n = pn();
      const ps = ["econ", "mid", "premium"].map((t) => +(T?.[t]?.[city] ?? T?.[t]?.astana ?? T?.[t]?.price)).filter((x) => x > 0); // цена города, как в смете
      if (ps.length) rangeFix(n, Math.min(...ps), Math.max(...ps));
      if (n.x != null) {
        if (ps.length && n.qty) alt = pick(n, Math.min(...ps), Math.max(...ps));
        else if (ps.length && FOR_ALL.test(line) && !PER_UNIT.test(line) && n.x > Math.max(...ps)) n.sum = n.x; // «Плитка 62 100 за комнату» (круг 68)
        else if (ps.length && !n.qty && n.x > Math.max(...ps) * 3) { n.sum = n.x; const pair = MAT_WORK[key]; if (pair && !verb) seen.add(pair); } // раздел «под ключ»: работа в нём тоже есть
        // «Ламинат 25 200» — ни количества, ни «за м²»: дороже рынка — значит, это сумма за всё; в рынке — цена, но «Итого» может выбрать и сумму (круг 50)
        else if (ps.length && !unit && mu !== "pcs" && !/\/|(?:^|[^а-яё])(?:за|по)\s*\d|бірл|үшін/i.test(line)) { if (n.x > Math.max(...ps) * 1.15) n.sum = n.x; else { n.rate = n.x; alt = { sum: n.x, rate: 0 }; } }
        else n.rate = n.x;
      }
      if (n.rate == null && n.sum != null && n.qty) n.rate = Math.round(n.sum / n.qty);
      if (n.sum == null && n.rate != null && n.qty) n.sum = Math.round(n.rate * n.qty);
      if (mu === "pcs" && n.qty == null && n.rate != null && n.sum == null) { n.qty = 1; n.sum = n.rate; } // «Двери: 30 000» — одна позиция
      if (key === "stretch_ceiling") seen.add(key);
      row = { line, kind, key, unit: unit || mu, qty: n.qty ?? null, rate: n.rate ?? null, sum: n.sum ?? null };
      { const lo = n.rateLo ?? loOf(row.rate); if (lo) Object.defineProperty(row, "rateLo", { value: lo, writable: true }); }
      if (n.bad && !pairsOk(ns) && !layersOk(line, n) && !roughOk(line, n, ns)) row.mathErr = { expect: Math.round(n.qty * n.rate) };
      if (T && row.rate && (!unit || unit === mu) && !(mu !== "bag" && PACK.test(line)) && (key === "stretch_ceiling" ? !/светильн|спот|люстр|шам/i.test(line) : !COMBO.test(line)) && ps.length) { // r44: «плитка с укладкой 12 000/м²» — не цена Kaspi за материал
        row.market = { lo: Math.min(...ps), hi: Math.max(...ps), url: kaspiUrl(T.mid?.url || T.econ?.url || "", city) }; // Kaspi своего города (r42)
        setVerdict(row);
      }
    } else {
      const n = pn();
      let sum = n.sum ?? null;
      if (sum == null && n.x != null) {
        if (n.qty != null) { // «Откосы 6 п.м 18 000» — скорее сумма; «… 6 п.м по 3000» — цена
          const per = n.x < 1000 || PER_UNIT.test(line) || re("(?:<B>по|<B>за|@)\\s*\\d").test(line) || (n.qty >= 2 && n.x >= 2000 && n.x / n.qty <= 100 && /гипсокарт|гипрок|гкл|(?:^|[^а-яё])лист|фанер|(?:^|[^а-яё])(?:осб|дсп|мдф|osb)|радиатор|батаре|профил|(?:^|[^а-яё])брус|доск|панел|двер|окн|есік|терезе|плит[аы]?(?![а-яё])/i.test(line)); /* «Радиатор 21 шт 29 100/шт», «Гипсокартон 44 шт 3 400» — цена за штуку (круг 68) */
          sum = per ? Math.round(n.qty * n.x) : n.x; alt = { sum: per ? n.x : Math.round(n.qty * n.x) };
        } else sum = n.x;
      }
      row = { line, kind, sum };
      if (n.bad && !pairsOk(ns) && !layersOk(line, n) && !roughOk(line, n, ns)) row.mathErr = { expect: Math.round(n.qty * n.rate) };
    }
    if (after) { alt = { sum: row.sum, rate: row.rate }; row.sum = after; if (row.qty) row.rate = Math.round(after / row.qty); row.line = full; setVerdict(row); delete row.mathErr; }
    if (alt && alt.sum !== row.sum) Object.defineProperty(row, "alt", { value: alt }); // не в JSON и не в выдаче
    if (line !== full && !after) row.line = full; // показываем строку, как её написали
    if (heads.has(full)) Object.defineProperty(row, "head", { value: true });
    rows.push(row); since++;
  }
  // заголовок раздела («### 1. Черновые работы — 107 000 ₸», «**Электрика — 45 000**»): его сумма = строкам под ним — это подытог, не позиция
  for (let i = 0; i < rows.length; i++) {
    const h = rows[i], hs = h.head ? h.sum ?? h.rate : 0;
    if (!(hs > 0)) continue;
    let sum = 0, n = 0;
    for (let j = i + 1; j < rows.length; j++) { const r = rows[j]; if (r.head || r.kind === "total") break; if (r.kind === "labor" || r.kind === "mat" || r.kind === "unknown") { sum += r.sum || 0; n++; } }
    const own = h.qty > 0 && h.rate > 0 && h.sum > 0 && !h.rateLo && !h.mathErr && near(h.qty * h.rate, h.sum, 0.02); // «**Покраска 60 м² × 900 = 54 000**» — позиция со своей формулой
    if (n && !own && near(hs, sum, 0.02)) { rows.splice(i, 1); i--; }
  }
  const SECT = (r) => (r.kind === "unknown" || (r.kind === "labor" && !(r.qty > 1) && /^[^а-яё\d]*[а-яё-]+(?:ые|ие)\s+работы[^а-яё\d]*\d/i.test(r.line))) && r.sum > 0 && (/работ|этап|раздел|отделк|жұмыс|кезең|^[^а-яё\d]*материал(?:ы|дар)?[^а-яё\d]*\d/i.test(r.line) || /^[^а-яёәіңғүұқөһ\d]*(?:зал|гостин|спальн|кухн|комнат|детск|коридор|прихож|ванн|сан\s?узел|туалет|қонақ|жатын|ас\s*үй|дәліз)[а-яёәіңғүұқөһ]*(?:\s+(?:комната|бөлме[а-яі]*))?[^а-яёәіңғүұқөһ\d]*\d[^а-яё]*(?:тг|тенге|теңге|тыс)?\.?\s*$/i.test(r.line)) && numbers(r.line.replace(/(?:^|\s)\d{1,2}\s*[-–.)]?\s*(?=[а-яёәіңғүұқөһ])/i, " ")).length === 1 && !/(?:^|[^а-яё])(?:за|с)\s+(?:материал|работ|вс)/i.test(r.line);
  { const tr = rows.filter((r) => r.kind === "total"), it = rows.filter((r) => /^(?:labor|mat|unknown)$/.test(r.kind));
    if (tr.length === 1 && totals.length === 1 && it.length && /^[^а-яё\d]*материал(?:ы|дар)?[^а-яё\d]*\d[\d\s\u00a0.,]*(?:₸|тг\.?|тенге|теңге|тыс\.?|мың)?\s*$/i.test(tr[0].line)) { let s = 0, own = !near(tr[0].sum, it.reduce((a, r) => a + (r.kind === "labor" || SECT(r) ? 0 : r.sum || 0), 0), 0.05); for (const r of it.slice().reverse()) { s += r.sum || 0; if (near(tr[0].sum, s, 0.01)) own = false; } if (own) { tr[0].kind = "unknown"; total = null; totalNs = null; totals.length = 0; gaps.length = 0; } } }
  { const it = rows.filter((r) => /^(?:labor|mat|unknown)$/.test(r.kind)), z = it[it.length - 1]; // одни материалы и внизу «Материалы 89 000» — их итог, а не ещё одна позиция
    if (!(total > 0) && it.length >= 3 && it.slice(0, -1).every((r) => r.kind === "mat" || (r.kind === "unknown" && !SECT(r) && r.sum > 0 && numbers(r.line).length >= 2)) && /^[^а-яё\d]*материал(?:ы|дар)?[^а-яё\d]*\d[\d\s\u00a0.,]*(?:₸|тг\.?|тенге|теңге)?\s*$/i.test(z.line) && Math.abs(it.reduce((a, r) => a + (r.sum || 0), 0) - 2 * z.sum) <= 1) rows.splice(rows.indexOf(z), 1); }
  { // заголовок раздела с суммой: подытог строк под ним или своя позиция — решает «Итого»; без «Итого» комнаты, материалы и «…ые работы» убираем, только если так сошлись хотя бы два раздела (круг 68)
    const item = (r) => /^(?:labor|mat|unknown)$/.test(r.kind), net = (x) => x - discount - (x * discPct) / 100, all = rows.reduce((a, r) => a + (item(r) ? r.sum || 0 : 0), 0);
    const fits = (h, x) => near(h, x, 0.02) || (x >= 10000 && Math.abs(h - x) <= 500), hs = [];
    for (let i = 0; i < rows.length; i++) if (SECT(rows[i])) {
      let sum = 0, n = 0, part = false;
      for (let j = i + 1; j < rows.length && !SECT(rows[j]) && !["total", "discount", "prepay"].includes(rows[j].kind); j++) { sum += rows[j].sum || 0; n++; if (fits(rows[i].sum, sum)) part = true; }
      if (n) hs.push({ r: rows[i], part, whole: near(rows[i].sum, sum, 0.02) || (n >= 2 && fits(rows[i].sum, sum)), old: rows[i].kind === "unknown" && /работ|этап|раздел|отделк|жұмыс|кезең/i.test(rows[i].line) });
    }
    let del = []; const lump = rows.reduce((a, r) => a + (r.kind === "total" && r.sum !== total && /^[^а-яё\d]*материал/i.test(r.line) ? r.sum : 0), 0);
    if (hs.length && lump > 0 && Math.abs(total - net(all - hs.reduce((a, h) => a + h.r.sum, 0)) - lump) <= 1) del = hs;
    else if (hs.length && !(total > 0 && near(total, net(all), 0.01))) {
      const secs = hs.reduce((a, h) => a + h.r.sum, 0), c = hs.filter((h) => h.part).slice(0, 8);
      if (total > 0 && hs.length === rows.filter(SECT).length && near(secs, total, 0.05) && Math.abs(total - net(all - secs)) <= 1) del = hs;
      else { for (let m = (1 << c.length) - 1; total > 0 && m > 0 && !del.length; m--) { const v = c.filter((_, i) => m >> i & 1); if (Math.abs(total - net(all - v.reduce((a, h) => a + h.r.sum, 0))) <= 1) del = v; }
        if (!del.length) { const w = hs.filter((h) => h.whole); del = w.length >= 2 ? w : w.filter((h) => h.old); } }
    }
    for (const h of del) rows.splice(rows.indexOf(h.r), 1);
  }
  // последняя строка — голая сумма («👉 193 500», «= 70 000») или «всё вместе 350 000», «выйдет 86 000»: это итог, а не ещё одна позиция (круг 66)
  if (total == null) {
    let i = rows.length - 1; while (i >= 0 && rows[i].kind === "prepay") i--;
    const z = rows[i], its = rows.slice(0, Math.max(i, 0)).filter((r) => ["labor", "mat", "unknown"].includes(r.kind));
    const nIt = its.filter((r) => /[а-яёa-z]{3}/i.test(r.line)).length;
    if (z?.kind === "unknown" && nIt >= 1) {
      const ns = numbers(z.line), v = Math.max(...ns.map((n) => n.v)), tail = !new RegExp("[" + L + "]{3,}", "i").test(z.line.replace(/тенге|теңге|kzt|короче|тыс\S*|мың/gi, "")), sum = its.reduce((a, r) => a + (r.sum || 0), 0), top = Math.max(...its.map((r) => r.sum || 0));
      if (v >= 10000 && !/(?:\/|за\s+(?:1\s*)?)(?:м|кв)/i.test(z.line) && (nIt >= 2 ? v > top : Math.abs(v - sum) <= 1 && !/работ|жұмыс/i.test(z.line)) /* позиция одна и та же сумма словом «всего» (круг 69) */ && (tail || (TOTAL2.test(z.line) && !/\d[^\d]{0,8}[xх×*]\s*\d/i.test(z.line)))) {
        z.kind = "total"; z.sum = v; total = v; totals.push(v); gaps.push(since); totalNs = ns; totalApprox = APPROX.test(z.line) || /где-?\s?то|прим/i.test(z.line);
      }
    }
  }
  const itemRows = rows.filter((r) => r.kind === "labor" || r.kind === "mat" || r.kind === "unknown");
  // все строки — готовые суммы без объёмов, и только «Монтаж плинтуса 3 000» читалось ценой за метр и выпадало из суммы (круг 66)
  { const lone = itemRows.filter((r) => r.alt && r.alt.rate === 0 && r.sum == null), lumps = itemRows.filter((r) => r.sum > 0 && (r.qty == null || r.qty === 1));
    if (lone.length && ((lumps.length >= 2 && lumps.length > lone.length) || (lumps.length && lone.every((r) => r.alt.sum >= 10000))) && lone.length + lumps.length === itemRows.length) for (const r of lone) { r.sum = r.alt.sum; r.rate = null; delete r.verdict; delete r.market; } }
  const sumOf = () => Math.round(itemRows.reduce((a, r) => a + (r.sum || 0), 0));
  let extra = 0; // подытоги без строк под ними («Материалы: 50 000»), когда последний итог = сумма подытогов
  const lsOf = (it) => it - discount - (discPct ? Math.round((it * discPct) / 100) : 0) + extra;
  // прайс «от 1800 тг/м² … от 15 000 тг/шт»: одни цены за единицу, объёмов нет — и у двери не «одна штука» (круг 68)
  { const per = itemRows.filter((r) => PER_UNIT.test(r.line) && numbers(r.line).length === 1);
    if (total == null && per.length === itemRows.length && per.some((r) => r.rate && r.sum == null)) for (const r of per) if (r.qty === 1 && r.rate) r.qty = r.sum = null; }
  let items = sumOf(), linesSum = lsOf(items);
  if (small.length && total > 0) { const d = small.reduce((a, x) => a + x.row.sum, 0); if (Math.abs(total - linesSum - d) <= 1) { for (const { after, row } of small.reverse()) { rows.splice(rows.indexOf(after) + 1, 0, row); itemRows.push(row); } items = sumOf(); linesSum = lsOf(items); } } // «Шпатель 500» — без него «Итого» не сходилось (круг 68)
  if (total > 0 && condDisc.length === 1 && !discPct && !near(total, linesSum, 0.01)) { const { line, pct } = condDisc[0]; if (near(total, linesSum - (items * pct) / 100, 0.01)) { discPct = pct; const row = { line, kind: "discount", sum: null }; pctRows.push(row); rows.push(row); linesSum = lsOf(items); } }
  // «Итого» по разделам без общего: сходится их сумма — значит, смета сходится;
  // общий итог вверху («Общая сумма») — самый большой; меньший совпавший не прячет приписку в последнем «Итого к оплате»
  if (totals.length > 1 && !near(total, linesSum, 0.01)) {
    const all = totals.reduce((a, x) => a + x, 0), mx = Math.max(...totals), any = totals.find((x) => near(x, linesSum, 0.01));
    if (near(all, linesSum, 0.01)) total = all; else if (any && any === mx) total = any;
  }
  if (totals.length >= 3 && !near(total, linesSum, 0.01)) {
    const last = totals[totals.length - 1], prev = totals.slice(0, -1), lump = prev.filter((x, i) => gaps[i] === 0).reduce((a, x) => a + x, 0);
    if (lump > 0 && near(last, prev.reduce((a, x) => a + x, 0), 0.01) && near(linesSum + lump, last, 0.01)) { extra = lump; total = last; linesSum = lsOf(items); }
  }
  // «Материалы: 85 000» одной строкой без расшифровки, а «Итого» — работы + материалы (круг 51: «разница 85 000 ₸»)
  if (totals.length >= 2 && !near(total, linesSum, 0.01)) {
    const tr = rows.filter((r) => r.kind === "total"), last = tr[tr.length - 1], lumpOf = (w) => tr.slice(0, -1).filter((r) => w.test(r.line)).reduce((a, r) => a + r.sum, 0);
    const lump = [lumpOf(/^[^а-яёәіңғүұқөһa-z]*(?:итого\s+|всего\s+)?(?:материал|materials?)/i), lumpOf(/^[^а-яёәіңғүұқөһa-z]*(?:итого\s+|всего\s+)?(?:за\s+)?(?:работ|ж[ұу]мыс|labou?r)/i)].find((x) => x > 0 && near(linesSum + x, last.sum, 0.01)); // и наоборот: материалы строками, «Работа 50 000» одной суммой (круг 66)
    if (lump) { extra = lump; total = last.sum; linesSum = lsOf(items); }
  }
  // строки, где цена за единицу и сумма обе похожи на правду: берём вариант, при котором сходится «Итого»
  // и когда разница меньше процента: «Демонтаж плитки 5 400» без объёма выпадал из суммы, если ровно его и не хватает (круг 68)
  const roughly = near(total, linesSum, 0.01);
  if (total > 0 && Math.abs(total - linesSum) > 1) {
    const amb = itemRows.filter((r) => r.alt && (!roughly || (r.alt.rate === 0 && r.sum == null))).slice(0, 12);
    const masks = Array.from({ length: (1 << amb.length) - 1 }, (_, i) => i + 1).sort((a, b) => pop(a) - pop(b));
    const hit = masks.find((m) => near(total, lsOf(amb.reduce((it, r, i) => (m >> i & 1 ? it + r.alt.sum - (r.sum || 0) : it), items)), roughly ? 1 / total : 0.01));
    if (hit) {
      amb.forEach((r, i) => { if (hit >> i & 1) { r.sum = r.alt.sum; if (r.alt.rate != null) { r.rate = r.alt.rate || null; if (r.rate) setVerdict(r); else { delete r.verdict; delete r.market; } } } });
      items = sumOf(); linesSum = lsOf(items);
    }
  }
  if (discPct) { const d = Math.round((items * discPct) / 100); for (const r of pctRows) r.sum = Math.round((d * (toNum(r.line.match(/(\d{1,2}(?:[.,]\d+)?)\s*%/)[1]) / discPct))); }
  // «Итого 126 000», ниже «Скидка 26 000» и всё: строки сходятся с «Итого» до скидки (круг 55)
  { const td = rows.filter((r) => r.kind === "total" || r.kind === "discount"); if (total > 0 && (discount || discPct) && td[td.length - 1]?.kind === "discount" && !near(total, linesSum, 0.01) && near(total, items, 0.01)) linesSum = items; }
  // в строке итога несколько чисел: берём то, что сходится со строками (работа отдельно от материалов)
  let totalLo = null;
  if (total > 0 && totalNs?.some((x) => x.v === total)) {
    const hit = totalNs.find((x) => x.v !== total && near(x.v, linesSum, 0.01));
    if (hit && !near(total, linesSum, 0.01) && totals.length === 1) total = hit.v;
    const tn = totalNs.find((x) => x.v === total);
    if (tn?.lo) totalLo = tn.lo;
  }
  const priceHead = src.some((l) => /(?:прайс|цен[аы]|расценк|баға)/i.test(l) && !/\d{3}/.test(l) && PER_UNIT.test(l)), UNIT_W = new RegExp("(?:^|[^а-яё])(?:м\\s*[²2]|п\\.?\\s*\\/?\\s*м|м\\s*\\/\\s*п|пог[а-яё]*|кв|квадрат[а-яё]*|метр[а-яі]*|шаршы[а-яі]*|ед)\\.?(?![" + L + "])", "i"), ALL_W = /(?:^|[^а-яё])(?:вс[её]|итого|всего|за\s+(?:работ[уы]|полы|всю)|барлы[ғг]ы|жалпы)(?![а-яёәіңғүұқөһ])/i;
  // цена без объёма и дороже рынка: может, это за всю работу — «дороже рынка на 200%» не пишем, просим уточнить (круг 68)
  for (const r of itemRows) if (r.alt && r.alt.rate === 0 && r.sum == null && r.verdict?.lvl === "high") {
    if (priceHead || UNIT_W.test(r.line)) continue; // единица написана — это цена за единицу, она и правда выше рынка
    delete r.verdict; delete r.market; if (ALL_W.test(r.line)) { r.sum = r.alt.sum; r.rate = null; linesSum += r.sum; } else r.vague = true; }
  // старые двери сняли заодно: «демонтаж и установка двери», «вынос дверей», «демонтаж старой отделки», «демонтажные работы» — не «забыли» (круг 71)
  const doorsOut = rows.some(({ line: x, kind: k0 }) => (/двер|есік|(?:^|[^a-z])doors?(?![a-z])/i.test(x) && /демонтаж|снят|вынос|замен|шеш[уі]|бұзу|ауыстыр|remov|demol|dismantl/i.test(x)) || /демонтажн\S*\s+работ|демонтаж\S*\s*(?:старо\S+\s+(?:отделк|ремонт)|вс[её]|полн|комнат|квартир|под\s+ключ)|полн\S*\s+демонтаж|ескі\s+әрлеу/i.test(x) || (k0 !== "total" && /демонтаж|бұзу|снос|разборк/i.test(x) && !/обо(?:и|ев|ям|ями|ях)(?![а-яё])|обой|тұсқағаз|ламинат|линол|плитк|кафел|плинтус|паркет|потол|төбе|стен|қабырға|пол(?![а-яё])|пол[аы](?![а-яё])|еден|покрыти|перегород|стяжк|штукат|провод|электр|розет|сантех|ванн|унитаз|окн|окон|терезе|радиатор|батаре|шкаф|мебел|кухн/i.test(x)));
  const missing = (ctx.ours?.labor || []).filter((l) => l.sum > 0 && !seen.has(l.id) && !(l.id === "door_demo" && doorsOut) && !(l.id === "stretch_ceiling" && rows.some(({ line: x }) => /натяжн|натяжк|полотн[оа](?=.*(?:мат|глян|сатин|msd|потол))|(?:потол|төбе)[а-яё]*\s+пвх|пвх[\s-]+(?:потол|төбе)|кер[іе]?ме|тартпа|созылмалы/i.test(x) && !/демонтаж|снятие|бұзу/i.test(x)))).map((l) => l.id);
  if (!ctx.keepX && total > 0 && !near(linesSum, total, 0.01) && /[❌✖✗]|\((?:делаем\s+|сделаем\s+)?(?:сами|сам|сама|своими\s+силами|өзіміз|өзім)\)/i.test(text)) { const r = checkLines(text, { ...ctx, keepX: true }); if (r.total > 0 && near(r.linesSum, r.total, 0.01)) return r; }
  return { rows, missing, total, totalLo, totalApprox, linesSum, prepay, found: rows.filter((r) => r.kind === "labor" || r.kind === "mat").length };
}
