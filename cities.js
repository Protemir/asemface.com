// Города Казахстана для сметы (r41, 20.12.2026).
// Работы: у Астаны и Алматы — свои цены в prices.json; у остальных — цены Астаны × k.
// k — медиана отношений «город / Астана» по объявлениям мастеров Kaspi Объявления и OLX (ламинат, шпаклёвка, покраска,
// обои, плитка, штукатурка), декабрь 2026. Разбор, примеры и ссылки — docs/cities-2026-12.md.
// Материалы — цены Kaspi по Астане (по городам не сверены); ссылки на Kaspi ведут в магазин своего города (kaspi — код КАТО из справочника Kaspi).
// code — короткий код города в ссылках на смету («s»/«a» — как было раньше).
export const CITIES = [
  { id: "astana", code: "s", kaspi: "710000000", k: 1, ru: "Астана", kk: "Астана", ruIn: "Астане", kkIn: "Астанада" },
  { id: "almaty", code: "a", kaspi: "750000000", k: 1, ru: "Алматы", kk: "Алматы", ruIn: "Алматы", kkIn: "Алматыда" },
  { id: "shymkent", code: "shy", kaspi: "511010000", k: 0.8, ru: "Шымкент", kk: "Шымкент", ruIn: "Шымкенте", kkIn: "Шымкентте" },
  { id: "karaganda", code: "krg", kaspi: "351010000", k: 1.05, ru: "Караганда", kk: "Қарағанды", ruIn: "Караганде", kkIn: "Қарағандыда" },
  { id: "aktobe", code: "akb", kaspi: "151010000", k: 0.85, ru: "Актобе", kk: "Ақтөбе", ruIn: "Актобе", kkIn: "Ақтөбеде" },
  { id: "taraz", code: "trz", kaspi: "311010000", k: 0.85, ru: "Тараз", kk: "Тараз", ruIn: "Таразе", kkIn: "Таразда" },
  { id: "pavlodar", code: "pvl", kaspi: "551010000", k: 1, ru: "Павлодар", kk: "Павлодар", ruIn: "Павлодаре", kkIn: "Павлодарда" },
  { id: "ust-kamenogorsk", code: "ukg", kaspi: "631010000", k: 1.05, ru: "Усть-Каменогорск", kk: "Өскемен", ruIn: "Усть-Каменогорске", kkIn: "Өскеменде" },
  { id: "semey", code: "sem", kaspi: "632810000", k: 1, ru: "Семей", kk: "Семей", ruIn: "Семее", kkIn: "Семейде" },
  { id: "atyrau", code: "atr", kaspi: "231010000", k: 1, ru: "Атырау", kk: "Атырау", ruIn: "Атырау", kkIn: "Атырауда" },
  { id: "kostanay", code: "kst", kaspi: "391010000", k: 1, ru: "Костанай", kk: "Қостанай", ruIn: "Костанае", kkIn: "Қостанайда" },
  { id: "kyzylorda", code: "kzo", kaspi: "431010000", k: 0.85, ru: "Кызылорда", kk: "Қызылорда", ruIn: "Кызылорде", kkIn: "Қызылордада" },
  { id: "uralsk", code: "ura", kaspi: "271010000", k: 0.95, ru: "Уральск", kk: "Орал", ruIn: "Уральске", kkIn: "Оралда" },
  { id: "petropavlovsk", code: "ptr", kaspi: "591010000", k: 0.95, ru: "Петропавловск", kk: "Петропавл", ruIn: "Петропавловске", kkIn: "Петропавлда" },
  { id: "aktau", code: "aku", kaspi: "471010000", k: 0.95, ru: "Актау", kk: "Ақтау", ruIn: "Актау", kkIn: "Ақтауда" },
  { id: "turkestan", code: "trk", kaspi: "512610000", k: 0.8, ru: "Туркестан", kk: "Түркістан", ruIn: "Туркестане", kkIn: "Түркістанда" },
  { id: "kokshetau", code: "kok", kaspi: "111010000", k: 0.95, ru: "Кокшетау", kk: "Көкшетау", ruIn: "Кокшетау", kkIn: "Көкшетауда" },
  { id: "taldykorgan", code: "tdk", kaspi: "191010000", k: 0.85, ru: "Талдыкорган", kk: "Талдықорған", ruIn: "Талдыкоргане", kkIn: "Талдықорғанда" },
  { id: "konaev", code: "kon", kaspi: "191610000", k: 0.9, ru: "Конаев", kk: "Қонаев", ruIn: "Конаеве", kkIn: "Қонаевта" },
  { id: "zhezkazgan", code: "zhz", kaspi: "351810000", k: 1, ru: "Жезказган", kk: "Жезқазған", ruIn: "Жезказгане", kkIn: "Жезқазғанда" },
  { id: "ekibastuz", code: "ekb", kaspi: "552210000", k: 1, ru: "Экибастуз", kk: "Екібастұз", ruIn: "Экибастузе", kkIn: "Екібастұзда" },
  { id: "temirtau", code: "tmr", kaspi: "352410000", k: 1, ru: "Темиртау", kk: "Теміртау", ruIn: "Темиртау", kkIn: "Теміртауда" },
  { id: "rudny", code: "rud", kaspi: "392410000", k: 0.9, ru: "Рудный", kk: "Рудный", ruIn: "Рудном", kkIn: "Рудныйда" },
  { id: "zhanaozen", code: "zho", kaspi: "471810000", k: 0.95, ru: "Жанаозен", kk: "Жаңаөзен", ruIn: "Жанаозене", kkIn: "Жаңаөзенде" },
];
export const CITY = Object.fromEntries(CITIES.map((c) => [c.id, c]));
const BY_CODE = Object.fromEntries(CITIES.map((c) => [c.code, c.id]));
export const cityId = (c) => (CITY[c] ? c : "astana");
export const cityByCode = (code) => BY_CODE[code] || "astana";
export const cityCode = (c) => CITY[cityId(c)].code;
// база цен работ: свои цены есть только у Астаны и Алматы
export const laborBase = (c) => (c === "almaty" ? "almaty" : "astana");
export const laborK = (c) => (c === "almaty" ? 1 : CITY[cityId(c)].k);
// Работы в городе: своя цена или Астана × k, округлённо до 50 ₸
export function laborRate(entry, city, tier) {
  const c = cityId(city), own = entry?.[c]?.[tier];
  if (own != null) return +own;
  const base = +(entry?.astana?.[tier]);
  return Number.isFinite(base) ? Math.round((base * laborK(c)) / 50) * 50 : NaN;
}
// порядок в выпадающем списке: Астана, Алматы, Шымкент, дальше по алфавиту
export function cityOptions(lang) {
  const name = (c) => (lang === "kk" ? c.kk : c.ru);
  const top = CITIES.slice(0, 3), rest = CITIES.slice(3).sort((a, b) => name(a).localeCompare(name(b), lang === "kk" ? "kk" : "ru"));
  return [...top, ...rest];
}
// Cloudflare (req.cf.city) → id. Имя целиком (^…$): «Coral Springs» не Уральск, «Petropavlovsk-Kamchatsky» не Петропавловск;
// страну (req.cf.country === "KZ") проверяет воркер. Написания GeoNames/MaxMind: Karagandy, Ust'-Kamenogorsk, Konayev, Aqtöbe… (r42)
export function cityFromCf(s) {
  s = String(s || "").toLowerCase().trim().replace(/[’'`ʼ]/g, "").replace(/\s+/g, " ").replace(/ (city|qalasy|қаласы)$/, "");
  const M = [["almaty|alma-?ata|алматы", "almaty"], ["astana|nur-?sultan|nursultan|akmola|tselinograd|астана|нур-султан|нұр-сұлтан", "astana"], ["shymkent|chimkent|шымкент", "shymkent"], ["karagand[ay]|qaragh?andy|караганда|қарағанды", "karaganda"], ["akt[oö]be|aqt[oö]be|aktyubinsk|актобе|ақтөбе", "aktobe"], ["taraz|zhambyl|dzhambul|тараз", "taraz"], ["pavlodar|павлодар", "pavlodar"], ["ust-? ?kamenogorsk|[oö]skemen|усть-каменогорск|өскемен", "ust-kamenogorsk"], ["semey|semipalatinsk|семей", "semey"], ["atyrau|guryev|атырау", "atyrau"], ["kostanay|kostanai|qostanay|kustanay|костанай|қостанай", "kostanay"], ["kyzylorda|qyzylorda|kzyl-?orda|кызылорда|қызылорда", "kyzylorda"], ["uralsk|oral|уральск|орал", "uralsk"], ["petropavl(?:ovsk)?|петропавл(?:овск)?", "petropavlovsk"], ["aktau|aqtau|актау|ақтау", "aktau"], ["turk[ie]stan|t[uü]rkistan|туркестан|түркістан", "turkestan"], ["k[oö]kshetau|kokchetav|кокшетау|көкшетау", "kokshetau"], ["taldykorgan|taldyqorghan|талдыкорган|талдықорған", "taldykorgan"], ["kona[ey]?ev|qonaev|kapchagay|kapshagay|qapshaghay|конаев|қонаев|капчагай", "konaev"], ["zhezkazgan|zhezqazghan|jezkazgan|жезказган|жезқазған", "zhezkazgan"], ["ekibastuz|экибастуз|екібастұз", "ekibastuz"], ["temirtau|темиртау|теміртау", "temirtau"], ["rudnyy?|rudnyi|рудный", "rudny"], ["zhanaozen|zhangaozen|zhanaözen|janaozen|жанаозен|жаңаөзен", "zhanaozen"]];
  for (const [re, id] of M) if (new RegExp(`^(?:${re})$`).test(s)) return id;
  return "";
}
// ссылка на товар Kaspi — в магазин своего города (в prices.json ссылки с c= Астаны); не Kaspi — как есть (r42)
export function kaspiUrl(u, city) {
  if (typeof u !== "string" || !/^https:\/\/kaspi\.kz\//.test(u)) return u;
  const c = CITY[cityId(city)].kaspi;
  return /[?&]c=\d*/.test(u) ? u.replace(/([?&]c=)\d*/, "$1" + c) : u + (u.includes("?") ? "&" : "?") + "c=" + c;
}
