import { cityId, laborRate, kaspiUrl } from "./cities.js";
// Смета ремонта одной комнаты. Считается детерминированно по ценовой базе prices.json — модель цифры не придумывает.
// estimate(input, tier, prices) → { total, materials[], labor[], extras[], days, perM2, geo }

export const TIERS = ["econ", "mid", "premium"];

// расходы по умолчанию, если в базе нет своих (типовые из инструкций производителей)
const DEF = {
  plaster_kg_m2: 9,       // гипсовая штукатурка ~1 см
  screed_kg_m2: 90,       // ЦПС/пескобетон ~20 кг на 1 м² при слое 1 см, стяжка в среднем 4,5 см
  putty_kg_m2: 1.2,       // финишная шпаклёвка в 2 слоя
  primer_l_m2: 0.15,      // за слой
  paint_l_m2: 0.12,       // за слой, 2 слоя
  glue_kg_m2: 4.5,
  grout_kg_m2: 0.4,
  wallpaper_m2: 1.15,     // м² обоев на м² стены (подгонка рисунка)
  laminate_m2: 1.07,      // подрезка
  tile_m2: 1.1,
};

// точки электрики по типу комнаты
const POINTS = { kitchen: 8, living: 6, bedroom: 5, kids: 5, office: 6, hallway: 3, bathroom: 3, other: 4 };

// выработка бригады в день (на одного мастера) и сушка
export const RATE = { molding_mount: 40, waterproof: 15, putty_ceiling: 17, paint_ceiling: 30, demolition: 30, door_demo: 8, screed: 20, plaster_walls: 18, putty_walls: 25, paint_walls: 45, wallpaper_hang: 25, laminate_lay: 25, skirting_mount: 40, tile_lay: 5, door_install: 2, electric_point: 8, cable_lay: 6, light_install: 10 };
const CREW = { econ: 1, mid: 2, premium: 2 };
const CARE = { econ: 1, mid: 1, premium: 0.85 }; // премиум делают медленнее и аккуратнее

export function geometry(inp) {
  const w = +inp.width, l = +inp.length, h = +inp.height;
  const floor = w * l;
  const perim = 2 * (w + l);
  const winArea = (+inp.windows || 0) * 2.0;    // окно ~1.4×1.45
  const doorArea = (+inp.doors || 0) * 1.75;    // дверь ~0.85×2.05
  const walls = Math.max(0, perim * h - winArea - doorArea);
  return { floor: r1(floor), perim: r1(perim), walls: r1(walls), height: h };
}

// что делаем — по состоянию комнаты и галочкам пользователя
export function defaultScope(inp) {
  const c = inp.condition;
  return {
    floor: c !== "good",
    walls: !(inp.room === "bathroom" && c === "good"), // санузел в хорошем состоянии — плитку по умолчанию не перекладываем
    ceiling: c === "bare" || c === "needs_full",
    doors: c === "bare" || c === "needs_full",
    electric: c === "bare" || c === "needs_full",
    screed: c === "bare",
    wallFinish: "paint",
    ceilingType: "stretch", // натяжной или шпаклёвка+покраска
    floorType: "laminate",  // ламинат или плитка (санузел — всегда плитка)
    apron: inp.room === "kitchen" && c !== "good", // плитка-фартук над столешницей; «почти новое» — не трогаем
  };
}

export function estimate(inp, tier, P) {
  const city = cityId(inp.city); // материалы — цены Астаны (у Алматы есть свои у части позиций), работы — laborRate (cities.js)
  const s = { ...defaultScope(inp), ...(inp.scope || {}) };
  const g = geometry(inp);
  const bath = inp.room === "bathroom";
  const kitchen = inp.room === "kitchen";
  const c = inp.condition;
  const mats = [], labor = [];

  // qtyBase — нужное количество в м²/кг/л/м/шт (opts.per). Покупаем целыми упаковками.
  // В базе: price — цена за price_unit; если цена за м², а продают упаковками — есть pack_price.
  const mat = (id, qtyBase, opts = {}) => {
    const m = P.materials?.[id];
    if (!m || !(qtyBase > 0)) return;
    let t = m.tiers?.[tier] || m.tiers?.mid, pt = tier;
    if (!t) return;
    let b = buy(m, t, qtyBase, opts);
    if (!b) return;
    // фасовка: товар уровня выше бывает дешевле на этот объём (подложка 10,5 м² против рулона 35 м², клей на 30 м² против двух пачек на 25 м²) —
    // берём его, чтобы эконом не выходил дороже среднего. Краску и обои не меняем: их объём считан по расходу и рулону своего уровня
    if (b.packSize && id !== "paint" && id !== "wallpaper") for (const up of TIERS.slice(TIERS.indexOf(tier) + 1)) {
      const t2 = m.tiers?.[up], b2 = t2 && buy(m, t2, qtyBase, opts);
      if (b2 && b2.packSize && Math.round(b2.qty * b2.price) < Math.round(b.qty * b.price)) { t = t2; b = b2; pt = up; }
    }
    // своя цена — за товар, а не за строку: у другой фасовки (она же товар другого уровня) цена своя (круг 53)
    const own = +inp.prices?.[`${id}@${pt}`];
    const custom = own > 0 && own < 1e8;
    let { qty, price } = b; const { unit, packWord, packLabel, packSize } = b;
    if (custom) price = Math.round(own);
    mats.push({ id, name: m.name, product: t.product, unit, packWord, packLabel, qty, price, sum: Math.round(qty * price), url: kaspiUrl(t.url, city), verified: !!t.verified, custom, pt, note: opts.note, base: qtyBase, pack: packSize || 0 });
  };
  // сколько упаковок товара t и почём (без своей цены человека)
  const buy = (m, t, qtyBase, opts) => {
    const pack = t.pack || m.pack || {};
    const per = opts.per;
    const packSize = per && pack[per];
    let qty, price, unit, packWord = "", packLabel = "";
    if (packSize) {
      qty = Math.ceil(qtyBase / packSize - 1e-9);
      // цена за единицу (м²) → цена упаковки
      price = +(t.pack_price ?? ((t.price_unit === "м²" || t.price_unit === "м") ? t.price * packSize : (t[city] ?? t.astana ?? t.price)));
      // «мешок 30 кг», «рулон 10,65 м²»; если продают «за м²» — значит упаковка
      const word = (t.price_unit || m.unit || "").split(/[\s(/]/)[0].trim();
      unit = `${word && !/^м²?$/.test(word) ? word : "уп."} ${fmtPack(packSize, per)}`;
      packWord = word && !/^м²?$/.test(word) ? word : "уп.";
    } else {
      qty = opts.exact ? r1(qtyBase) : Math.ceil(qtyBase - 1e-9);
      price = +(t[city] ?? t.astana ?? t.price);
      unit = (t.price_unit || m.unit || "шт").split(" (")[0];
      if (per === undefined && pack.m && t.price_unit !== "м" && /бухт|упак/.test(t.price_unit || "")) { price = Math.round(price / pack.m); unit = "м"; }
    }
    if (!(price > 0) || !(qty > 0)) return null;
    if (packSize) packLabel = fmtPack(packSize, per);
    return { qty, price, unit, packWord, packLabel, packSize };
  };
  const work = (id, qty, extra) => {
    const L = P.labor?.[id];
    if (!L || !(qty > 0)) return;
    const rate = laborRate(L, city, tier);
    if (!(rate > 0)) return;
    labor.push({ id, name: L.name, unit: L.unit, qty: r1(qty), rate, sum: Math.round(r1(qty) * rate), ...extra });
  };
  const workK = (id, src, qty, k) => {
    const L = P.labor?.[src];
    if (!L || !(qty > 0)) return;
    const rate = Math.round(laborRate(L, city, tier) * k / 10) * 10;
    if (!(rate > 0)) return;
    labor.push({ id, name: L.name, unit: L.unit, qty: r1(qty), rate, sum: Math.round(r1(qty) * rate) });
  };
  // расход на м²: из карточки товара уровня → общий по материалу → типовой
  const cons = (id, key) => {
    const m = P.materials?.[id], t = m?.tiers?.[tier];
    return +(t?.consumption_per_m2 ?? m?.consumption?.per_m2 ?? DEF[key]);
  };
  // единица расхода краски у эконома — кг (ведро 15 кг), у остальных — литры
  const paintPer = () => (/^кг/.test(P.materials?.paint?.tiers?.[tier]?.consumption_unit || "") ? "kg" : "l");

  // --- демонтаж: старая отделка снимается там, где кладём новую; вывоз мусора — только если что-то сняли ---
  const apronArea = kitchen && s.apron ? Math.min(r1(Math.min(3.6, Math.max(+inp.length, +inp.width)) * 0.65), r1(g.walls)) : 0;
  let demo = 0; const oldDoors = s.doors && c !== "bare" ? +inp.doors || 0 : 0; // новые двери ставят на место старых — их сначала снимают (круг 71)
  const oldFloor = s.floor || s.screed ? g.floor : 0; // стяжка без «Пола» — старое покрытие под неё всё равно снимают (круг 58)
  if (c === "needs_full") demo = oldFloor + (s.walls ? g.walls : apronArea); // фартук входит в площадь стен
  else if (c === "needs_cosmetic" || c === "good") demo = oldFloor + (s.walls && bath ? g.walls : 0) + apronArea // старую плитку перед новой снимают
    + (s.walls && !bath && hasWallpaper(inp) ? Math.max(0, g.walls - apronArea) : 0); // и старые обои перед покраской или новыми обоями (walls_now из анализа фото)
  if (demo > 0) {
    const D = P.labor?.demolition, L = bath && D?.tile ? { ...D, ...D.tile, name: D.name } : D, rate = L ? laborRate(L, city, tier) : 0; // санузел — сбивают плитку, её цена своя
    work("demolition", demo, rate > 0 ? { rate, sum: Math.round(r1(demo) * rate) } : {});
  }
  if (oldDoors > 0) work("door_demo", oldDoors);
  if (demo > 0) { // цена — за вынос с обычной комнаты (до ~60 м² снятой отделки); с большой мусора в разы больше (круг 71)
    const D = P.labor?.debris, n = Math.max(1, Math.round(demo / 60)), rate = D ? laborRate(D, city, tier) * n : 0;
    work("debris", 1, rate > 0 ? { rate, sum: rate, ...(n > 1 ? { times: n } : {}) } : {});
  }

  // --- пол ---
  if (s.screed) { work("screed", g.floor); mat("screed_mix", g.floor * cons("screed_mix", "screed_kg_m2"), { per: "kg" }); } // стяжка — своя галочка; смесь — если она есть в базе цен (круг 46)
  const floorTile = s.floor && (bath || s.floorType === "tile");
  // плинтус — по периметру минус двери; к ламинату и к плитке (в санузле плитка на стенах до пола — плинтуса нет)
  const skirting = () => {
    const skirt = Math.max(0, g.perim - (+inp.doors || 0) * 0.9) * 1.05;
    mat("skirting", skirt, { per: "m" });
    work("skirting_mount", skirt / 1.05);
  };
  if (s.floor) {
    if (floorTile) {
      // плитку пола кладут вместе со стенами — работа одной строкой ниже
    } else {
      mat("laminate", g.floor * cons("laminate", "laminate_m2"), { per: "m2" });
      if (tier !== "premium" || !/spc|кварц|винил/i.test(P.materials?.laminate?.tiers?.premium?.product || ""))
        mat("underlay", g.floor * 1.05, { per: "m2" });
      work("laminate_lay", g.floor);
      skirting();
    }
  }

  // --- стены ---
  const wallTile = bath ? g.walls : 0;
  // фартук — по длинной стене, не больше 3,6 м
  const apron = apronArea; // не больше площади стен
  const finishWalls = Math.max(0, g.walls - wallTile - apron);
  const ceilPaint = s.ceiling && s.ceilingType === "paint" ? g.floor : 0;
  let puttyArea = 0, primerArea = 0, paintArea = 0;
  if (s.walls) {
    // штукатурка: голые стены и старая отделка — сплошняком; эконом при старой отделке — только ремонт участков
    // предчистовая (white box, только страницы новостроек): стены уже оштукатурены и прошпаклёваны — финишный слой по половине
    let plasterShare = inp.whitebox ? 0 : c === "bare" ? 1 : c === "needs_full" ? (tier === "econ" ? 0.3 : 1) : 0;
    const plasterArea = g.walls * plasterShare;
    if (plasterArea > 0) {
      primerArea += plasterArea; // грунт под саму штукатурку: слой до неё, дальше — под шпаклёвку и под отделку (Ceresit CT 17: «перед нанесением штукатурок», 0,1–0,2 л/м² за слой; круг 58)
      mat("plaster", plasterArea * cons("plaster", "plaster_kg_m2"), { per: "kg" });
      work("plaster_walls", plasterArea, plasterShare < 1 ? { share: plasterShare, full: r1(g.walls) } : undefined); // share: объём — допущение «часть стен», сверка сметы бригады сравнит с полной площадью
    }
    if (finishWalls > 0) {
      const puttyShare = inp.whitebox ? 0.5 : c === "good" ? 0.3 : (c === "needs_cosmetic" && tier === "econ") ? 0.5 : 1;
      puttyArea += finishWalls * puttyShare;
      work("putty_walls", finishWalls * puttyShare, puttyShare < 1 ? { share: puttyShare, full: r1(finishWalls) } : undefined);
      primerArea += finishWalls * 2;
      if (s.wallFinish === "wallpaper") {
        const wp = P.materials?.wallpaper, wpk = wp?.tiers?.[tier]?.pack || wp?.pack || {};
        const rw = +wpk.w_m || +wp?.pack?.w_m || 1.06, rl = +wpk.l_m || +wp?.pack?.l_m || 10.05, rm2 = +wpk.m2 || +wp?.pack?.m2 || 10.65;
        const hh = Math.max(2, +inp.height || 2.7), perRoll = Math.max(1, Math.floor(rl / (hh + 0.1))); // +10 см на подрезку
        const rollsByStrips = Math.ceil(finishWalls / hh / rw / perRoll - 1e-9);
        mat("wallpaper", Math.max(finishWalls * cons("wallpaper", "wallpaper_m2"), rollsByStrips * rm2 - 1e-6), { per: "m2" });
        mat("wallpaper_glue", finishWalls, { per: "m2" }); // клей: пачка на 25–35 м² стены
        work("wallpaper_hang", finishWalls);
      } else {
        paintArea += finishWalls;
        work("paint_walls", finishWalls);
      }
      // неоклассика «с нуля»: картинка рисует рамки-молдинги на стенах — считаем их (в «улучшении» их не рисуем)
      if (inp.style === "neoclassic" && !bath && !(inp.have && inp.haveView !== "full")) {
        const mold = finishWalls * 0.9;
        mat("molding", mold * 1.1, { per: "m" });
        work("molding_mount", mold);
      }
    }
  }
  if (ceilPaint > 0) {
    puttyArea += ceilPaint; primerArea += ceilPaint * 2; paintArea += ceilPaint;
    workK("putty_ceiling", "putty_walls", ceilPaint, 1.3);
    workK("paint_ceiling", "paint_walls", ceilPaint, 1.3);
  }
  // под плитку стены и пол тоже грунтуют (санузел, фартук, плиточный пол)
  primerArea += (s.walls ? wallTile : 0) + apron + (floorTile ? g.floor : 0) + (s.floor && !floorTile ? g.floor : 0); // и пол под ламинат
  if (puttyArea > 0) mat("putty", puttyArea * cons("putty", "putty_kg_m2"), { per: "kg" });
  if (primerArea > 0) mat("primer", primerArea * cons("primer", "primer_l_m2"), { per: "l" });
  if (paintArea > 0) mat("paint", paintArea * 2 * cons("paint", "paint_l_m2"), { per: paintPer() });
  // плитка одной позицией: пол санузла + стены санузла / фартук кухни
  const wallsTile = (s.walls ? wallTile : 0) + apron; // фартук — своя галочка, не зависит от «Стен»
  const tileAll = wallsTile + (floorTile ? g.floor : 0);
  if (tileAll > 0) {
    work("tile_lay", tileAll);
    // на пол — напольный керамогранит (настенная плитка на полу не держит нагрузку); пока его нет в базе — прежняя плитка
    const floorId = P.materials?.floor_tile ? "floor_tile" : "tile";
    const floorArea = floorTile ? g.floor : 0;
    if (floorId === "tile") mat("tile", tileAll * cons("tile", "tile_m2"), { per: "m2", note: floorArea && wallsTile ? `пол и ${bath ? "стены" : "фартук"}` : floorArea ? "пол" : bath ? "стены" : "фартук" });
    else {
      if (floorArea) mat("floor_tile", floorArea * cons("floor_tile", "tile_m2"), { per: "m2" });
      if (wallsTile) mat("tile", wallsTile * cons("tile", "tile_m2"), { per: "m2", note: bath ? "стены" : "фартук" });
    }
    mat("tile_glue", tileAll * cons("tile_glue", "glue_kg_m2"), { per: "kg" });
    mat("grout", tileAll * cons("grout", "grout_kg_m2"), { per: "kg" });
    if (floorTile && !bath) skirting();
  }
  // санузел: под плитку пола — гидроизоляция с заходом на стены 20 см
  if (bath && floorTile && g.floor > 0) {
    const wp = g.floor + (s.walls ? 2 * ((+inp.width || 0) + (+inp.length || 0)) * 0.2 : 0); // старую плитку на стенах не снимаем — заводить некуда (круг 71)
    work("waterproof", wp);
    mat("waterproof", wp * cons("waterproof", "waterproof_kg_m2"), { per: "kg" });
  }

  // --- потолок: натяжной, цена за м² уже с монтажом ---
  if (s.ceiling && s.ceilingType !== "paint") mat("stretch_ceiling", g.floor, { exact: true, note: "с монтажом" });

  // --- двери ---
  if (s.doors && +inp.doors > 0) {
    mat("door", +inp.doors);
    work("door_install", +inp.doors);
  }

  // --- электрика и свет ---
  if (s.electric) {
    // санузел до 2 м² — отдельный туалет (совмещённый с ванной меньше не бывает) — одна точка: свет; кабеля на неё же (круг 48: было 3 точки и 24 м)
    const pts = bath && g.floor <= 2 ? 1 : POINTS[inp.room] || 4;
    mat("socket", pts);
    // кабель и штроба — когда стены всё равно делают (или старая проводка); в свежей комнате без стен в смете — только замена розеток и света (16.12)
    const wire = !inp.whitebox && !(["good", "needs_cosmetic"].includes(inp.condition) && !s.walls);
    if (wire) mat("cable", pts * (+P.materials?.cable?.consumption?.per_point || 8)); // берём метражом, не бухтой
    work("electric_point", pts);
    if (wire) work("cable_lay", pts); // кабель покупаем — значит, его и прокладывают: штроба, гофра, заделка (аудит 15.12)
  }
  if (s.ceiling || s.electric) {
    // в санузле люстры нет — даже в экономе ставим хотя бы 2 точечных
    const stretch = s.ceiling && s.ceilingType !== "paint";
    // точечные встраиваются в натяжной потолок; в бетон — нет, там один светильник
    // санузел: люстры нет никогда — 2 светильника (в бетонный потолок — накладные), в натяжной — по площади
    // встраиваемые точечные — только в натяжной; крашеный или прежний потолок санузла — один потолочный светильник
    const spots = !stretch ? 0 : bath ? (tier !== "econ" ? Math.max(2, Math.round(g.floor / (tier === "premium" ? 2.5 : 4))) : 2)
      : tier === "econ" ? 0 : Math.max(2, Math.round(g.floor / (tier === "premium" ? 2.5 : 4)));
    // маленькая комната и прихожая с точечными — люстра там лишняя (прихожая 2×3 на «Премиуме» прыгала на 120 тыс. ₸ из-за люстры)
    const hall = inp.room === "hallway";
    const lamp = (bath && stretch) || (spots && (g.floor < 6 || hall)) ? 0 : 1;
    if (spots) mat("spotlight", spots);
    // в санузел — влагозащищённый накладной, не люстра; в маленькую комнату и прихожую без натяжного — тоже накладной:
    // люстра там дороже двух точечных, и снятая галочка «Потолок» удорожала смету (круг 47)
    if (lamp) mat(bath || hall || g.floor < 6 ? "bath_light" : "lamp", 1);
    work("light_install", spots + lamp);
  }

  const matSum = mats.reduce((a, m) => a + m.sum, 0);
  const laborSum = labor.reduce((a, m) => a + m.sum, 0);
  if (inp.laborOnly) {
    // натяжной потолок продают только вместе с монтажом — это работа подрядчика, не «материал, купленный самому»
    const ci = mats.findIndex((m) => m.id === "stretch_ceiling");
    let laborL = laborSum;
    if (ci >= 0) {
      const [c] = mats.splice(ci, 1);
      labor.push({ id: "stretch_ceiling", name: c.name, unit: "м²", qty: c.qty, rate: c.price, sum: c.sum, custom: c.custom, ownable: true });
      laborL += c.sum;
    }
    const matL = mats.reduce((a, m) => a + m.sum, 0);
    const reserve = Math.round(laborL * reserveRate(inp));
    const totalL = round1000(laborL + reserve);
    return { tier, city, laborOnly: true, total: totalL, matSum: matL, laborSum: laborL, materials: mats, labor, extras: reserve ? [{ id: "reserve", pct: Math.round(reserveRate(inp) * 100), sum: reserve }] : [],
      days: labor.length ? plan({ tier, labor, materials: mats }).total : 0, perM2: g.floor ? round1000(totalL / g.floor) : 0, geo: g };
  }
  const extras = [];
  const buySum = matSum - mats.filter((m) => m.id === "stretch_ceiling").reduce((a, m) => a + m.sum, 0); // натяжной везёт и ставит подрядчик
  if (buySum > 0) {
    extras.push({ id: "consumables", sum: Math.round(buySum * 0.05) });            // расходники: валики, скотч, диски
    extras.push({ id: "delivery", sum: Math.max(10000, Math.round(buySum * 0.03)) }); // доставка и подъём
  }
  const sub = matSum + laborSum + extras.reduce((a, e) => a + e.sum, 0);
  const rr = reserveRate(inp);
  if (rr > 0 && sub > 0) extras.push({ id: "reserve", pct: Math.round(rr * 100), sum: Math.round(sub * rr) });             // непредвиденное
  const total = round1000(sub * (1 + rr));

  return { tier, city, total, matSum, laborSum, materials: mats, labor, extras, days: labor.length ? plan({ tier, labor, materials: mats }).total : 0, perM2: g.floor ? round1000(total / g.floor) : 0, geo: g };
}

// квартира: материалы покупают одним заказом — упаковки округляем по сумме комнат, доставка одна на всех.
// rs — сметы комнат одного уровня; возвращает итог квартиры и сколько это экономит против суммы комнат
// краска и обои не складываются: в комнатах обычно разный цвет и рисунок — экономия только на общем (шпаклёвка, грунт, ламинат…)
export function flatJoin(rs) {
  const sum = rs.reduce((a, r) => a + (r?.total || 0), 0);
  const buy = rs.filter((r) => r && !r.laborOnly && r.matSum > 0);
  if (buy.length < 2) return { total: sum, saving: 0 };
  const g = new Map();
  for (const r of buy) for (const m of r.materials) if (m.pack > 0 && m.base > 0 && m.id !== "paint" && m.id !== "wallpaper") {
    const k = `${m.id}|${m.pack}|${m.price}`, e = g.get(k) || { qty: 0, base: 0, pack: m.pack, price: m.price };
    e.qty += m.qty; e.base += m.base; g.set(k, e);
  }
  let packSave = 0;
  for (const e of g.values()) packSave += Math.max(0, e.qty - Math.ceil(e.base / e.pack - 1e-9)) * e.price;
  const ex = (r, id) => r.extras.find((x) => x.id === id)?.sum || 0;
  const buySum = buy.reduce((a, r) => a + ex(r, "consumables") / 0.05, 0) - packSave; // сумма закупки без натяжного
  const delivSave = buy.reduce((a, r) => a + ex(r, "delivery"), 0) - (buySum > 0 ? Math.max(10000, Math.round(buySum * 0.03)) : 0);
  const base = buy.reduce((a, r) => a + r.matSum, 0) || 1;
  const rr = buy.reduce((a, r) => a + ((r.extras.find((x) => x.id === "reserve")?.pct || 0) / 100) * r.matSum, 0) / base; // запас — средний по комнатам
  const saving = Math.max(0, Math.round(((packSave * 1.05 + Math.max(0, delivSave)) * (1 + rr)) / 1000) * 1000);
  return { total: sum - saving, saving };
}

// запас: 10 % по умолчанию; человек может выбрать 5 % или без запаса
export const RESERVES = [0, 0.05, 0.1];
// null, "" и NaN из старых сохранений — это «не выбрано» (10 %), а не «без запаса»
export const reserveRate = (inp) => (typeof inp.reserve === "number" && RESERVES.includes(inp.reserve) ? inp.reserve : typeof inp.reserve === "string" && inp.reserve !== "" && RESERVES.includes(+inp.reserve) ? +inp.reserve : 0.1);

// стены сейчас в обоях: walls_now из анализа фото («обои», «старые обои на стенах»); «без обоев», «обои сняты» — нет
export const hasWallpaper = (inp) => {
  const w = String(inp.wallsNow ?? inp.walls_now ?? "").toLowerCase();
  return /обо(?:и|ев|ям|ями|ях)(?![а-яё])|обой|тұсқағаз|wallpaper/.test(w) && !/без\s+обо|нет\s+обо|обо\S*\s+(?:нет|снят|содран|убран)/.test(w);
};
const fmtPack = (n, per) => `${String(Math.round(n * 100) / 100).replace(".", ",")} ${{ m2: "м²", kg: "кг", l: "л", m: "м" }[per] || ""}`;
const r1 = (x) => Math.round(x * 10) / 10;
const round1000 = (x) => Math.round(x / 1000) * 1000;

// ---------- план по дням: этапы в порядке работ, что купить к каждому этапу ----------
// Длительность этапов — по выработке RATE; r.days = plan().total (одно число везде).
// Покрытие на свежую стяжку сразу не кладут: ламинат — неделя на каждый см (45 мм ≈ 5 недель, Quick-Step), плитка — 28 дней (Ceresit CM 16);
// в «Премиуме» быстрая смесь Topcem Pronto: ламинат через 4 дня, плитка через сутки (входит в dry). Дни календарные.
export const SCREED_WAIT = { laminate: (t) => (t === "premium" ? 4 : 35), tile: (t) => (t === "premium" ? 0 : 28) };
// Шпаклёвка, плитка и гидроизоляция — по сухой штукатурке: гипсовая при 10 мм сохнет около 7 суток (Knauf Rotband, knauf.com/kk-KZ/p/onim/knauf-rotband-10001_0268),
// под мастику влажность не больше 1 % (Ceresit CL 51). Стяжку заливают раньше — через dry (круг 58)
export const PLASTER_WAIT = 7;
const STAGES = [
  { key: "demo", work: ["demolition", "door_demo", "debris"], buy: [] },
  { key: "electric", work: ["electric_point", "cable_lay"], buy: ["cable"] },
  { key: "plaster", work: ["plaster_walls"], buy: ["plaster", "primer"], dry: (t) => 2 },
  { key: "screed", work: ["screed"], buy: ["screed_mix"], dry: (t) => (t === "premium" ? 2 : 7) },
  { key: "waterproof", work: ["waterproof"], buy: ["waterproof"], dry: () => 1 }, // санузел: 2 слоя и сутки сушки до плитки
  { key: "tile", work: ["tile_lay"], buy: ["tile", "floor_tile", "tile_glue", "grout"] },
  { key: "putty", work: ["putty_walls", "putty_ceiling"], buy: ["putty"], dry: () => 1 },
  { key: "finish", work: ["molding_mount", "paint_walls", "paint_ceiling", "wallpaper_hang"], buy: ["molding", "paint", "wallpaper", "wallpaper_glue"] },
  { key: "ceiling", work: ["stretch_ceiling"], buy: ["stretch_ceiling"], fixed: 1 },
  { key: "floor", work: ["laminate_lay", "skirting_mount"], buy: ["laminate", "underlay", "skirting"] },
  { key: "final", work: ["door_install", "light_install"], buy: ["door", "socket", "spotlight", "lamp", "bath_light"] },
];
export function plan(r) {
  const tier = r.tier;
  if (!r.labor.length && !r.materials.length) return { total: 0, stages: [] };
  const has = (id) => r.labor.some((l) => l.id === id) || r.materials.some((m) => m.id === id);
  const out = [];
  for (const st of STAGES) {
    const works = r.labor.filter((l) => st.work.includes(l.id));
    const buy = r.materials.filter((m) => st.buy.includes(m.id));
    if (!works.length && !buy.length && !(st.key === "ceiling" && has("stretch_ceiling"))) continue;
    let d = 0;
    for (const l of works) d += l.id === "debris" ? 0.5 : RATE[l.id] ? l.qty / (RATE[l.id] * CARE[tier]) : 0;
    d = d / CREW[tier] + (st.fixed && (works.length || buy.length) ? st.fixed : 0);
    // пол из плитки: ламината в этапе нет — это «Плинтус», со своей проверкой перед оплатой
    const key = st.key === "floor" && !works.some((l) => l.id === "laminate_lay") && !buy.some((m) => m.id === "laminate") ? "skirting" : st.key;
    out.push({ key, raw: d, dry: works.length && st.dry ? st.dry(tier) : 0, works: works.map((l) => l.id), buy });
  }
  // этап без работ (например, грунтовка при косметике без штукатурки) — его покупки к следующему этапу с работами
  for (let i = 0; i < out.length; i++) {
    if (out[i].works.length || out[i].key === "ceiling") continue;
    const next = out.slice(i + 1).find((x) => x.works.length) || out.slice(0, i).reverse().find((x) => x.works.length);
    if (next) { next.buy.unshift(...out[i].buy); out.splice(i--, 1); }
  }
  // розетки покупают к чистовой электрике, но если нет финала (только электрика) — к электрике
  if (!out.some((x) => x.key === "final")) {
    const sock = r.materials.find((m) => m.id === "socket"), el = out.find((x) => x.key === "electric");
    if (sock && el && !el.buy.includes(sock)) el.buy.push(sock);
  }
  // пока стяжка сохнет под плитку, бригада шпаклюет — раньше гидроизоляции и плитки
  const sc = out.findIndex((x) => x.key === "screed" && x.works.length), tiled = has("floor_tile");
  if (sc >= 0 && tiled && SCREED_WAIT.tile(tier)) {
    const i = out.findIndex((x) => x.key === "putty"), j = out.findIndex((x) => x.key === "waterproof" || x.key === "tile");
    if (j > sc && i > j) out.splice(j, 0, ...out.splice(i, 1));
  }
  // идём по дням с дробным курсором t: короткие этапы делят день с соседними,
  // этап с сушкой (штукатурка, стяжка, шпаклёвка) заканчивается целым днём + дни сушки — следующий начинается после
  let t = 0, poured = 0, plastered = 0;
  for (const x of out) {
    const cal = !poured ? 0 : x.key === "floor" ? SCREED_WAIT.laminate(tier) : tiled && (x.key === "waterproof" || x.key === "tile") ? SCREED_WAIT.tile(tier) : 0;
    const pl = plastered && (["putty", "waterproof"].includes(x.key) || (x.key === "tile" && has("tile"))) ? PLASTER_WAIT : 0; // плитке только на полу стены не мешают
    for (const [by, n, day] of [["plaster", pl, plastered], ["screed", cal, poured]]) if (n) { // календарные дни → рабочие (6 в неделю): 35 → 30, 28 → 24, 7 → 6
      const ready = day + Math.ceil((n * 6) / 7 - 1e-9) - 1;
      if (ready > t + 1e-9) { if (ready >= t + 1) { x.wait = n; x.waitBy = by; } t = ready; }
    }
    x.from = Math.floor(t + 1e-9) + 1;
    let end = t + x.raw;
    if (x.key === "screed" && x.works.length) poured = Math.ceil(end - 1e-9);
    if (x.key === "plaster" && x.works.length) plastered = Math.ceil(end - 1e-9);
    if (x.dry) end = Math.ceil(end - 1e-9) + x.dry;
    x.to = Math.max(x.from, Math.ceil(end - 1e-9));
    t = x.dry ? x.to : end;
  }
  const total = out.length ? Math.max(2, out[out.length - 1].to) : 0;
  if (out.length) out[out.length - 1].to = total;
  return { total, stages: out };
}
