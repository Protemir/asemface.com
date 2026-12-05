// Проверка сметы мастера по строчкам: человек вставляет текст сметы бригады,
// мы узнаём работы и материалы, сверяем расценку с рынком города, ищем ошибки счёта,
// объём больше нашего замера и работы, которых в смете нет. Всё считается в браузере.
// В регулярках нет \b и \w: в JS они не понимают кириллицу — границы слова через L (буквы).

const L = "а-яёәіңғүұқөһa-z";
const NB = `(?<![${L}])`, NA = `(?![${L}])`;
const W = `[${L}]*`;
const re = (s, f = "i") => new RegExp(s.replaceAll("\\W*", W).replaceAll("<B>", NB).replaceAll("<E>", NA), f);

const NUM = /\d{1,3}(?:[   ]\d{3}(?!\d))+(?:[.,]\d+)?|\d{1,3}(?:\.\d{3})+(?![\d.,])|\d+(?:[.,]\d+)?/g;
// размеры, характеристики, телефоны, даты, номера строк — не количество и не цена
const NOISE = [
  /\d+(?:[.,]\d+)?\s*[x×х*]\s*\d+(?:[.,]\d+)?(?:\s*[x×х*]\s*\d+(?:[.,]\d+)?)?(?=\s*(?:мм|см)|\s+(?:мм|см))/gi,
  /мм[2²]/gi,
  re("<B>(м|m)\\^?[2²](?!\\d)", "gi"),
  re("\\d+(?:[.,]\\d+)?\\s*(?:мм|см|кг|л|литр\\W*|слоя|слоёв|слоев|слой|класс\\W*|кл|мин|вт)<E>", "gi"),
  re("<B>(?:в|на)\\s+\\d+\\s+(?:слоя|слоёв|слоев|слой|раза)<E>", "gi"),
  /\d{1,2}[./]\d{1,2}[./]\d{2,4}/g,
  /(?:\+7|8)[\s(-]*7\d{2}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}/g,
  /№\s*\d+/g,
  /^\s*\d{1,2}\s*[.)]\s+/g,
];
const UNIT = [
  ["m2", re("(?:<B>м\\^?[2²]|кв\\.?\\s*м<E>|квм<E>|кв\\.?\\s*метр\\W*|m2|sq\\.?\\s*m<E>)")],
  ["lm", re("(?:<B>п\\.?\\s*м<E>|<B>пог\\.?\\s*м|<B>м\\.?\\s*п<E>|погонн\\W*|<B>пм<E>)")],
  ["pcs", re("(?:<B>шт<E>|<B>штук\\W*|<B>дана<E>)")],
  ["bag", re("(?:<B>меш\\W*|<B>ведр\\W*|<B>канистр\\W*|<B>рулон\\W*|<B>упаков\\W*|<B>уп<E>)")],
  ["lot", re("(?:<B>компл\\W*|<B>комнат\\W*|<B>услуг\\W*|<B>объект\\W*|<B>рейс\\W*|<B>машин\\W*)")],
  ["m", re("(?:\\d\\s*м<E>(?![²2.])|<B>метр\\W*)")],
];
const MONEY = re("^\\s*(?:тг|₸|тенге|теңге|kzt)");
const VERB = re("(?:<B>алу<E>|сөгу|укладк|уклад|монтаж|установк|устан|поклейк|поклей|покраск|окраск|покрас|шпаклевание|штукатурени|демонтаж|снятие|стяжк|выравнив|затирк|работ|жұмыс|төсеу|орнату|жапсыру|сылау|бояу|шығару|бұзу|подключ|разводк|штробл|сверлен|вывоз|вынос|сборк|замен|нанесени)");
const TOTAL = re("(?:итого|всего|<B>итог<E>|общая сумма|барлығы|жиыны|қорытынды)");
const PREPAY = re("(?:аванс|предоплат|алдын ала)");
const BRAND = re("(?:kronospan|knauf|кнауф|legrand|schneider|ceresit|tarkett|egger|swiss krono|класс|<B>бренд|производ|материал)");

// работы: ключ из prices.json → слова
const LABOR = [
  ["demolition", re("(?:демонтаж|снятие|<B>сбив|ободр|очистк\\W* стен|<B>снять|бұзу|сөгу|<B>алу<E>)")],
  ["debris", re("(?:мусор|вывоз|вынос|қоқыс)")],
  ["screed", re("(?:стяжк|наливн\\W* пол|выравнивани\\W* пол)")],
  ["laminate_lay", re("(?:ламинат|кварцвинил|<B>spc<E>|линолеум|паркет)")],
  ["skirting_mount", re("(?:плинтус)")],
  ["plaster_walls", re("(?:штукатур|<B>сыла)")],
  ["putty_walls", re("(?:шпакл|шпатл)")],
  ["paint_walls", re("(?:покраск|окраск|покрас|краск|<B>бояу)")],
  ["wallpaper_hang", re("(?:<B>обо[иея]|<B>обоев|поклейк|тұсқағаз)")],
  ["tile_lay", re("(?:плитк|кафел|керамогранит)")],
  ["door_install", re("(?:двер|<B>есік)")],
  ["electric_point", re("(?:розет|выключат|электроточ|точк\\W* электр|подрозетник)")],
  ["light_install", re("(?:светильник|люстр|<B>спот|точечн\\W* свет|<B>шам)")],
];
// материалы, которые можно сравнить за единицу (за мешок или ведро — нет: фасовки разные)
const MATS = [
  ["stretch_ceiling", re("(?:натяжн\\W* потол)"), "m2"],
  ["laminate", re("(?:ламинат|кварцвинил|<B>spc<E>)"), "m2"],
  ["floor_tile", re("(?:керамогранит)"), "m2"],
  ["tile", re("(?:плитк|кафел)"), "m2"],
  ["door", re("(?:двер|<B>есік)"), "pcs"],
  ["socket", re("(?:розет|выключат)"), "pcs"],
  ["spotlight", re("(?:точечн|<B>спот)"), "pcs"],
  ["lamp", re("(?:люстр|светильник|<B>шам)"), "pcs"],
  ["cable", re("(?:кабел|<B>провод<E>|<B>провода<E>)"), "m"],
];
export const LABOR_UNIT = { demolition: "m2", debris: "lot", screed: "m2", laminate_lay: "m2", skirting_mount: "lm", plaster_walls: "m2", putty_walls: "m2", paint_walls: "m2", wallpaper_hang: "m2", tile_lay: "m2", door_install: "pcs", electric_point: "pcs", light_install: "pcs" };
const OUR_UNIT = { "м²": "m2", "п.м.": "lm", "шт": "pcs", "комната": "lot", "м": "m" };

const toNum = (s) => parseFloat((/^\d{1,3}(?:\.\d{3})+$/.test(s) ? String(s).replace(/\./g, "") : String(s)).replace(/[   ]/g, "").replace(",", "."));
const near = (a, b, tol) => a > 0 && b > 0 && Math.abs(a - b) / b <= tol;

function unitOf(s) { for (const [u, r] of UNIT) if (r.test(s)) return u; return ""; }

function numbers(line) {
  let s = line;
  for (const r of NOISE) s = s.replace(r, (m) => (/^[мm]/i.test(m) ? " м² " : " "));
  s = s.replace(re("(\\d+(?:[.,]\\d+)?)\\s*(?:млн\\.?|миллион\\W*)", "gi"), (m, n) => " " + String(Math.round(toNum(n) * 1e6)) + " ");
  s = s.replace(re("(\\d+(?:[.,]\\d+)?)\\s*(?:тыс\\.?|тысяч\\W*|к<E>)", "gi"), (m, n) => " " + String(Math.round(toNum(n) * 1000)) + " ");
  const out = [];
  for (const m of s.matchAll(NUM)) {
    const money = MONEY.test(s.slice(m.index + m[0].length));
    // четыре группы и больше — это два числа подряд: делим там, где новое число не начинается с нуля
    const g = m[0].split(/[ \u00A0\u202F]/);
    if (g.length >= 4) {
      let i = 2; while (i < g.length - 1 && /^0/.test(g[i])) i++;
      for (const part of [g.slice(0, i).join(""), g.slice(i).join("")]) { const v = toNum(part); if (Number.isFinite(v) && v > 0) out.push({ v, money }); }
      continue;
    }
    const v = toNum(m[0]); if (Number.isFinite(v) && v > 0) out.push({ v, money });
  }
  return out;
}

function parseNums(ns) {
  const v = ns.map((n) => n.v);
  // ищем q × r = s (сумма — после множителей)
  for (let k = v.length - 1; k >= 0; k--) for (let i = 0; i < v.length; i++) for (let j = 0; j < v.length; j++) {
    if (i === j || i === k || j === k || (k < 2 && v.length < 3)) continue;
    if (v[k] >= 100 && near(v[i] * v[j], v[k], 0.01) && v[i] <= v[j]) return { qty: v[i], rate: v[j], sum: v[k] };
  }
  if (v.length >= 3) {
    // не сходится: первое — количество, следующее — расценка, последнее — сумма
    const q = v[0], r = v[1], s = v[v.length - 1];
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

/**
 * text — смета мастера; ctx: { P (prices.json), city, ours (estimate() комнаты на текущем уровне) }
 * Возвращает { rows, missing, total, linesSum, prepay, found }.
 */
export function checkLines(text, ctx) {
  const { P, city } = ctx;
  const ourLab = Object.fromEntries((ctx.ours?.labor || []).map((l) => [l.id, l]));
  const rows = [], seen = new Set();
  let total = null, prepay = null;
  const raw = String(text || "").replace(/\r/g, "").split(/\n/).map((x) => x.replace(/^\s*\d{1,3}\s*[.)]?\t+(?=[^\t\d])/, "").replace(/\t+/g, " ; ").replace(/\s+/g, " ").trim());
  for (let i = 0; i < raw.length - 1; i++) {
    const head = raw[i].replace(/^\d{1,3}\s*[.)]\s+/, "");
    if (head && !/\d/.test(head) && head.length <= 120 && new RegExp(`^[${L}]`).test(raw[i + 1]) && raw[i + 1][0] === raw[i + 1][0].toLowerCase() && raw[i + 1][0] !== raw[i + 1][0].toUpperCase()) { raw[i + 1] = raw[i] + " " + raw[i + 1]; raw[i] = ""; }
  }
  const lines = raw.filter((x) => x && /\d/.test(x)).slice(0, 120);
  const totals = []; let discount = 0;
  for (const line of lines) {
    if (PREPAY.test(line)) {
      const pct = line.match(/(\d{1,3})\s*%/), ns = numbers(line);
      prepay = pct && +pct[1] <= 100 ? { pct: +pct[1] } : ns.length ? { sum: Math.max(...ns.map((n) => n.v)) } : null;
      if (prepay) rows.push({ line, kind: "prepay", ...prepay });
      continue;
    }
    const ns = numbers(line);
    if (!ns.length) continue;
    if (/скидк|жеңілдік/i.test(line)) { discount += Math.max(...ns.map((n) => n.v)); rows.push({ line, kind: "discount", sum: Math.max(...ns.map((n) => n.v)) }); continue; }
    if (TOTAL.test(line) && !LABOR.some(([, r]) => r.test(line)) && !MATS.some(([, r]) => r.test(line))) { total = Math.max(...ns.map((n) => n.v)); totals.push(total); rows.push({ line, kind: "total", sum: total }); continue; }
    const unit = unitOf(line), verb = VERB.test(line), matUnit = unit === "bag" || BRAND.test(line);
    const lab = LABOR.find(([, r]) => r.test(line)), mat = MATS.find(([, r]) => r.test(line));
    // работа или материал: глагол работы → работа; фасовка или бренд → материал; иначе — что нашлось
    let kind = lab && verb ? "labor" : mat && (matUnit || !lab) ? "mat" : lab && !matUnit ? "labor" : mat ? "mat" : "unknown";
    // служебные строки (срок, дата, гарантия, телефон) и мелкие числа без работы — не позиции сметы
    if (kind === "unknown" && (/срок|дн(?:ей|я)|күн|дата|гарант|кепіл|тел|звон|whatsapp|ватсап/i.test(line) || Math.max(...ns.map((n) => n.v)) < 1000)) continue;
    // «Розетки 6 шт по 2500» без глагола: если цена похожа на работу — работа
    if (kind === "labor" && mat && !verb) {
      const R = P.labor?.[lab[0]]?.[city], n = parseNums(ns), r = n.rate ?? n.x;
      if (!(R && r && r <= R.premium * 1.3)) kind = "mat";
    }
    let row;
    if (kind === "labor") {
      const ceil = /потол|төбе/i.test(line) && (lab[0] === "putty_walls" || lab[0] === "paint_walls");
      const key = ceil ? (lab[0] === "putty_walls" ? "putty_ceiling" : "paint_ceiling") : lab[0];
      const RW = P.labor?.[lab[0]]?.[city], R = ceil && RW ? { econ: Math.round(RW.econ * 1.3), mid: Math.round(RW.mid * 1.3), premium: Math.round(RW.premium * 1.3) } : RW;
      const u = unit && unit !== "m" && unit !== "bag" ? unit : LABOR_UNIT[lab[0]];
      const n = parseNums(ns);
      if (n.x != null) { if (R && n.x >= R.econ * 0.3 && n.x <= R.premium * 3) n.rate = n.x; else n.sum = n.x; }
      if (LABOR_UNIT[lab[0]] === "lot" && n.qty == null) n.qty = 1;
      if (n.rate == null && n.sum != null && n.qty) n.rate = Math.round(n.sum / n.qty);
      if (n.sum == null && n.rate != null && n.qty) n.sum = Math.round(n.rate * n.qty);
      row = { line, kind, key, unit: u, qty: n.qty ?? null, rate: n.rate ?? null, sum: n.sum ?? null };
      if (n.bad) row.mathErr = { expect: Math.round(n.qty * n.rate) };
      if (R && row.rate && u === LABOR_UNIT[lab[0]]) { row.market = R; row.verdict = laborVerdict(row.rate, R); }
      const o = ourLab[key];
      if (o && row.qty && OUR_UNIT[o.unit] === u && u !== "lot" && row.qty > o.qty * 1.2 && row.qty - o.qty >= 2) row.qtyMore = { ours: o.qty, pct: Math.round((row.qty / o.qty - 1) * 100) };
      seen.add(key);
      if (key === "paint_walls" || key === "wallpaper_hang") { seen.add("paint_walls"); seen.add("wallpaper_hang"); }
    } else if (kind === "mat") {
      const [key, , mu] = mat, T = P.materials?.[key]?.tiers;
      const n = parseNums(ns);
      if (n.x != null) { const hi = Math.max(0, ...["econ", "mid", "premium"].map((t) => T?.[t]?.price || 0)); if (hi && n.qty && n.x > hi * 3 && n.x / n.qty <= hi * 3) n.sum = n.x; else n.rate = n.x; }
      if (n.rate == null && n.sum != null && n.qty) n.rate = Math.round(n.sum / n.qty);
      if (n.sum == null && n.rate != null && n.qty) n.sum = Math.round(n.rate * n.qty);
      if (key === "stretch_ceiling") seen.add(key);
      row = { line, kind, key, unit: unit || mu, qty: n.qty ?? null, rate: n.rate ?? null, sum: n.sum ?? null };
      if (n.bad) row.mathErr = { expect: Math.round(n.qty * n.rate) };
      if (T && row.rate && (!unit || unit === mu)) {
        const ps = ["econ", "mid", "premium"].map((t) => T[t]?.price).filter((x) => x > 0);
        if (ps.length) {
          const lo = Math.min(...ps), hi = Math.max(...ps);
          row.market = { lo, hi, url: T.mid?.url || T.econ?.url || "" };
          row.verdict = row.rate < lo * 0.8 ? { lvl: "low", pct: Math.round((1 - row.rate / lo) * 100) } : row.rate > hi * 1.15 ? { lvl: "high", pct: Math.round((row.rate / hi - 1) * 100) } : { lvl: "ok" };
        }
      }
    } else {
      const n = parseNums(ns);
      row = { line, kind, sum: n.sum ?? (n.qty != null ? null : n.x ?? null) };
      if (n.bad) row.mathErr = { expect: Math.round(n.qty * n.rate) };
    }
    rows.push(row);
  }
  const linesSum = Math.round(rows.filter((r) => r.kind === "labor" || r.kind === "mat" || r.kind === "unknown").reduce((a, r) => a + (r.sum || 0), 0)) - discount;
  // «Итого» по разделам без общего: сходится их сумма — значит, смета сходится
  if (totals.length > 1 && !near(total, linesSum, 0.01)) { const all = totals.reduce((a, x) => a + x, 0); if (near(all, linesSum, 0.01)) total = all; }
  const missing = (ctx.ours?.labor || []).filter((l) => l.sum > 0 && !seen.has(l.id)).map((l) => l.id);
  return { rows, missing, total, linesSum, prepay, found: rows.filter((r) => r.kind === "labor" || r.kind === "mat").length };
}
