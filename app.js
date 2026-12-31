import { T } from "./i18n.js";
import { CITY, CITIES, cityId, cityCode, cityByCode, cityOptions } from "./cities.js";
// названия городов и «в чём» — из справочника городов (тексты ru/kk для Астаны и Алматы уже есть в i18n)
for (const c of CITIES) { T.ru[c.id] ??= c.ru; T.kk[c.id] ??= c.kk; T.ru.cityIn[c.id] ??= c.ruIn; T.kk.cityIn[c.id] ??= c.kkIn; }
import { estimate, defaultScope, geometry, plan, reserveRate, flatJoin, hasWallpaper, TIERS, RESERVES, RATE } from "./estimate.js";
import { priceTableHTML, sampleHTML, faqHTML, short, fmtDate } from "./price-table.js";
import { checkLines, totalMatch } from "./quote-lines.js";

// плавная прокрутка — только если человек не просил «уменьшить движение»
const SM = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
const $ = (s) => document.querySelector(s);
// r45 ios: Safari 15.0–15.3 не умеет <dialog> (showModal — с 15.4): окно оплаты и «Крупно» не открывались.
// Запасной вариант — обычный блок поверх страницы с затемнением: open / showModal / close / событие close / Esc / клик по затемнению.
// Где <dialog> есть (все новые браузеры), ничего не меняется.
if (!(window.HTMLDialogElement && HTMLDialogElement.prototype.showModal)) {
  const bd = document.createElement("div"), stack = [], top = () => stack[stack.length - 1];
  bd.className = "dlg-backdrop"; bd.hidden = true; document.body.append(bd);
  bd.addEventListener("click", () => top()?.close());
  const FOC = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  for (const d of document.querySelectorAll("dialog")) {
    d.classList.add("dlg-poly"); d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.tabIndex = -1;
    Object.defineProperty(d, "open", { configurable: true, get() { return this.hasAttribute("open"); }, set(v) { if (v) this.setAttribute("open", ""); else this.removeAttribute("open"); } });
    d.showModal = d.show = function () {
      if (this.hasAttribute("open")) return;
      this._ret = document.activeElement; this.setAttribute("open", ""); stack.push(this);
      bd.hidden = false; document.documentElement.classList.add("dlg-on");
      (this.querySelector("[autofocus]") || this.querySelector(FOC) || this).focus({ preventScroll: true });
    };
    d.close = function () {
      if (!this.hasAttribute("open")) return;
      this.removeAttribute("open"); stack.splice(stack.indexOf(this), 1);
      if (!stack.length) { bd.hidden = true; document.documentElement.classList.remove("dlg-on"); }
      try { if (this._ret && this._ret.isConnected) this._ret.focus({ preventScroll: true }); } catch {}
      this.dispatchEvent(new Event("close"));
    };
  }
  document.addEventListener("keydown", (e) => { const d = top(); if (e.key !== "Escape" || !d) return; e.preventDefault(); if (d.dispatchEvent(new Event("cancel", { cancelable: true }))) d.close(); });
  document.addEventListener("focusin", (e) => { const d = top(); if (d && !d.contains(e.target)) (d.querySelector(FOC) || d).focus({ preventScroll: true }); }); // Tab не уходит под затемнение
}
const ROOMS = ["bedroom", "living", "kitchen", "bathroom", "hallway", "kids", "office", "other"];
const CONDS = ["bare", "needs_full", "needs_cosmetic", "good"];
const SITE = "asemface.com";
// Боевой сайт — asemface.com: статика на GitHub Pages, API — воркер на workers.dev (CORS разрешён для asemface.com).
// На самом воркере и при локальном запуске API — свой же адрес.
const API = /(\.workers\.dev|^localhost|^127\.0\.0\.1)$/.test(location.hostname) ? "" : "https://remont-ai.protemir.workers.dev";
// режим тестировщика: владелец вошёл в admin.html в этом браузере — анализ и картинки без лимитов (каждая картинка — деньги за ИИ)
const ADM = (() => { try { const k = localStorage.getItem("remont:admin") || ""; if (k && !/^[\x21-\x7e]{6,200}$/.test(k)) { localStorage.removeItem("remont:admin"); return ""; } return k; } catch { return ""; } })();
const admH = () => (ADM ? { "x-admin-key": ADM } : {});
// ссылка проверки оплаты (?fpcheck=…) — запоминаем и убираем из адреса; с ней воркер показывает оплату картой в тестовом режиме
const FPC = (() => { try { const u = new URL(location.href), v = u.searchParams.get("fpcheck"); if (v != null) { u.searchParams.delete("fpcheck"); history.replaceState(history.state, "", u.pathname + u.search + u.hash); if (/^[A-Za-z0-9_-]{16,64}$/.test(v)) { localStorage.setItem("remont:fpcheck", v); window.__fpOpen = true; } else localStorage.removeItem("remont:fpcheck"); } return localStorage.getItem("remont:fpcheck") || ""; } catch { return ""; } })();
const fpH = () => (FPC ? { "x-fp-check": FPC } : {});
if (ADM) { // полоса над шапкой, чтобы не перепутать с тем, что видят люди; нажатия проходят сквозь неё, выйти — «Выйти» в админке
  const showAdm = () => {
    const kk = document.documentElement.lang === "kk", b = document.createElement("div");
    b.className = "adm-badge"; b.setAttribute("role", "note");
    b.textContent = kk ? "Тест режимі · шектеусіз · шығу — админкада" : "Тест-режим · без лимитов · выйти — в админке";
    document.documentElement.classList.add("adm"); document.body.prepend(b);
  };
  document.readyState === "loading" ? addEventListener("DOMContentLoaded", showAdm) : showAdm();
}
// В браузере отправка событий через sendBeacon: на другой домен — только «простым» типом text/plain (без предзапроса)
const beacon = (data) => { try { navigator.sendBeacon?.(API + "/api/event", new Blob([JSON.stringify(data)], { type: "text/plain;charset=UTF-8" })); } catch {} };

const DEFAULT_PACKS = { p3: { n: 3, price: 490 }, p10: { n: 10, price: 990 } }; // наверху: цена в карточке «Нарисую так» берётся отсюда же (круг 45)
const minPackPrice = () => Math.min(...Object.values(S.credit?.packs || DEFAULT_PACKS).map((p) => +p.price || Infinity));
const STYLES = ["scandi", "neoclassic", "minimal", "kazakh", "loft", "modern", "provence", "artdeco"]; // 21.12: +4 стиля
const SCOPES = ["floor", "walls", "ceiling", "doors", "electric", "screed", "apron"];
// наименьшая ширина/длина: отдельный туалет в панельке бывает 0,8–1 м (круг 48), остальные комнаты — от 1 м
const minW = (room) => (room === "bathroom" ? 0.7 : 1);

const S = {
  lang: pickLang(),
  prices: null,
  photo: null,          // { blob, url, w, h }
  inp: { city: "astana", room: "bedroom", width: 3.2, length: 4.2, height: 2.7, windows: 1, doors: 1, condition: "needs_full", scope: null },
  tier: "mid",
  style: "scandi",
  renders: {},          // "стиль:комната" → dataURL
  spots: {},           // подпись картинки → точки-детали [{k,x,y}] от воркера
  gen: 0,               // номер фото: ответы API для прошлого фото отбрасываем
  pending: null,        // рендер, который ждёт окончания текущего
  flat: [],             // комнаты квартиры: [{ id, inp }]
  roomId: null,         // id текущего фото в квартире (чтобы не добавлять дважды)
  rendering: false,
  issues: [],
  grade: null,
  results: null,
};
// город, выбранный в списке руками, помним между заходами: гео его не перебивает (r42)
const CITY_KEY = "remont:city";
try { const c = localStorage.getItem(CITY_KEY); if (CITY[c]) { S.inp.city = c; S.cityPicked = true; } } catch {}

function pickLang() {
  if (/^\/kk(\/|$)/.test(location.pathname)) { try { if (!localStorage.getItem("lang")) localStorage.setItem("lang", "kk"); } catch {} try { const u = new URL(location.href); if (u.searchParams.has("lang")) { u.searchParams.delete("lang"); history.replaceState(null, "", u.pathname + u.search + u.hash); } } catch {} return "kk"; }
  // ?lang=kk — со страниц цен на казахском
  const q = new URLSearchParams(location.search).get("lang");
  if (q === "ru" || q === "kk") {
    try { localStorage.setItem("lang", q); } catch {}
    try { const u = new URL(location.href); u.searchParams.delete("lang"); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch {}
    return q;
  }
  try { const s = localStorage.getItem("lang"); if (s === "ru" || s === "kk") return s; } catch {}
  return /^kk/i.test(navigator.language || "") ? "kk" : "ru";
}
const t = () => T[S.lang];
// неразрывные пробелы: сумма не должна переноситься посреди числа
const fmt = (n) => Math.round(n).toLocaleString("ru-RU").replace(/\s/g, " ") + " ₸";
const fmtNum = (n) => (Math.round(n * 10) / 10).toLocaleString("ru-RU");

// откуда пришёл — помним на время вкладки: иначе «загрузил фото» не связать с роликом рекламы
let SRC0 = "";
function track(e) {
  beacon(SRC0 ? { e, s: SRC0 } : { e });
}
// спрос считаем людьми, а не нажатиями: одно событие — раз в сутки с браузера
function trackDay(e) {
  const k = "remont:d:" + e, d = new Date().toISOString().slice(0, 10);
  try { if (localStorage.getItem(k) === d) return; localStorage.setItem(k, d); } catch {}
  track(e);
}

// ---------- язык ----------
function applyLang() {
  const L = t();
  document.documentElement.lang = S.lang === "kk" ? "kk" : "ru";
  { const mf = document.querySelector('link[rel="manifest"]'); if (mf) mf.setAttribute("href", S.lang === "kk" ? "/manifest-kk.webmanifest" : "/manifest.webmanifest"); } // r45 №6: «Установить» после смены языка — на этом языке
  if (document.getElementById("prevPic")) showPrevPic(); // подпись прежнего варианта — на новом языке (круг 45)
  // открытый тост — тоже на новом языке (круг 47в): ищем его текст среди строк обоих языков
  { const lt = toast.last, el = toastEl(); if (lt && !el.hidden) { const key = (v) => Object.keys(T.ru).find((k) => T.ru[k] === v || T.kk[k] === v);
      const k = key(lt.s), kb = lt.action?.label ? key(lt.action.label) : null, ns = k && typeof L[k] === "string" ? L[k] : toastTr(lt.s);
      if (!ns && !lt.action?.label && !k) dropToast();
      if (ns) { const b = el.querySelector("button"); el.firstChild && el.firstChild.nodeType === 3 ? (el.firstChild.textContent = ns) : null; lt.s = ns;
        if (b && kb && typeof L[kb] === "string") { b.textContent = L[kb]; lt.action.label = L[kb]; } } } }
  // главная: / ↔ /kk/ (на localhost /kk/ может не быть собрана — там адрес не трогаем)
  if (!isLocal() && /^\/(index\.html)?$|^\/kk(\/(index\.html)?)?$/.test(location.pathname)) {
    const home = S.lang === "kk" ? "/kk/" : "/";
    if (location.pathname !== home) try { history.replaceState(history.state, "", home + location.search + location.hash); } catch {}
  }
  const desk = matchMedia("(hover: hover) and (pointer: fine)").matches; // на компьютере «сфотографировать» звучит странно
  for (const el of document.querySelectorAll("[data-t]")) {
    const v = (desk && L[el.dataset.t + "Desk"]) || L[el.dataset.t];
    if (typeof v === "string") el.textContent = v.replace(/ ([—–]) /g, "\u00a0$1 "); // r42: тире не начинает строку («фото / — окна»)
  }
  if (/Mac/.test(navigator.platform || "") && !navigator.maxTouchPoints) for (const el of document.querySelectorAll('[data-t="dropHint"]')) el.textContent = el.textContent.replace("Ctrl+V", "⌘V"); // r45 ios №6: на Mac вставка — ⌘V
  for (const b of document.querySelectorAll(".lang button")) b.setAttribute("aria-pressed", String(b.dataset.lang === S.lang));
  for (const a of document.querySelectorAll(".foot-links a[data-doc]")) a.setAttribute("href", (S.lang === "kk" ? "/kk/" : "/") + a.dataset.doc + "/"); // оферта и др. — на языке сайта (казахские с 18.12)
  for (const st of document.querySelectorAll(".stepper")) { const n = L[st.dataset.id]; st.querySelector('[data-d="-1"]').setAttribute("aria-label", n + " −1"); st.querySelector('[data-d="1"]').setAttribute("aria-label", n + " +1"); st.querySelector("output").setAttribute("aria-live", "off"); } // у <output> вежливое объявление встроено — иначе диктор читал каждое нажатие трижды
  for (const el of document.querySelectorAll("[data-ta]")) { const v = L.aria?.[el.dataset.ta] ?? L[el.dataset.ta]; if (typeof v === "string") el.setAttribute("aria-label", v); }
  for (const el of document.querySelectorAll("[data-style]")) { const v = L.styles?.[el.dataset.style]; if (v) el.textContent = v; }
  for (const el of document.querySelectorAll("[data-talt]")) { const v = L.aria?.[el.dataset.talt]; if (v) el.alt = v; }
  if ($("a.brand") && !isLocal()) $("a.brand").href = S.lang === "kk" ? "/kk/" : "/";
  if ($("#ptMore")) $("#ptMore").href = S.lang === "kk" ? "/kk/remont/" : "/remont/";
  if ($("#idxMore")) $("#idxMore").href = S.lang === "kk" ? "/kk/remont/indeks-cen/" : "/remont/indeks-cen/";
  if ($("#ckMore")) $("#ckMore").href = S.lang === "kk" ? "/kk/remont/priemka-remonta/" : "/remont/priemka-remonta/";
  if ($("#aiMore")) $("#aiMore").href = S.lang === "kk" ? "/kk/remont/dizayn-interera-neyroset/" : "/remont/dizayn-interera-neyroset/";
  document.title = L.metaTitle;
  $("#qlIn")?.setAttribute("placeholder", L.qlPh);
  if (zhkList && $("#zhkPick") && !$("#zhkPick").hidden) renderZhkPick();
  if ($("#brandForm")) renderBrand(false);
  if ($("#qlOut") && !$("#qlOut").hidden) checkQuoteLines();
  $("#room").innerHTML = ROOMS.map((r) => `<option value="${r}">${L.rooms[r]}</option>`).join("");
  if ($("#citySel")) { $("#citySel").innerHTML = cityOptions(S.lang).map((c) => `<option value="${c.id}">${esc(S.lang === "kk" ? c.kk : c.ru)}</option>`).join(""); $("#citySel").value = cityId(S.inp.city); cityPickRender(); }
  $("#room").value = S.inp.room;
  $("#condSeg").innerHTML = CONDS.map((c) => `<button type="button" role="radio" data-v="${c}">${L.conds[c]}</button>`).join("");
  // r46: стиль — плитка с картинкой-примером; выбранный — рамка и галочка, нарисованный — «готова»
  $("#styles").innerHTML = STYLES.map((s) => `<button type="button" role="radio" data-v="${s}"><img src="/style-${s}.webp" alt="" width="600" height="800" decoding="async"><span class="st-n">${(L.stylesTile || L.styles)[s]}</span><span class="st-d">${esc(L.styleDrawn || "")}</span></button>`).join("");
  $("#presets").innerHTML = L.presets.map(([room, w, l]) => `<button type="button" class="chip-btn" data-room="${room}" data-w="${w}" data-l="${l}">${L.rooms[room]} ${fmtNum(w * l)} м²</button>`).join("");
  buildScope();
  syncForm();
  if (S.results) renderBudget();
  // тексты, которые зависят от состояния, а не только от языка
  $("#toggleDetails").textContent = $("#details").hidden ? L.showDetails : L.hideDetails;
  if (!$("#busy").hidden) $("#busyText").textContent = S.analyzing ? L.analyzing : S.rendering || S.pending ? L.rendering : L.analyzing;
  showIssues();
  setHint();
  // вопросы-ответы от цен не зависят — перерисовываем сразу; открытые вопросы остаются открытыми
  const open = [...document.querySelectorAll("#faq details")].map((d) => d.open);
  $("#faq").innerHTML = faqHTML(L);
  document.querySelectorAll("#faq details").forEach((d, i) => (d.open = !!open[i]));
  renderFb();
  renderBuy();
  renderBrand(false);
  if ($("#pay").open) renderPay();
  if ($("#imgAfter").dataset.src) $("#imgAfter").alt = L.afterAlt(L.styles[S.style]);
  if (curRender()) { setSlider(+$("#slider").value); }
  remark();
  // невидимые подписи — тоже на новом языке (круг 47)
  if ($("#zoomImg").getAttribute("src")) $("#zoomImg").alt = $("#zoomHold").classList.contains("on") ? L.aria?.photoBefore || L.before : L.afterAlt(L.styles[S.style]);
  if ($("#compare").hasAttribute("aria-label")) $("#compare").setAttribute("aria-label", L.aria?.photoBefore || "");
  busyView();
  renderDemo();
  renderSaves();
}
function renderFb() { fb2Texts(); if (S.fbDone) $("#fb").textContent = t().fbThanks; }
// подсказка над размерами: из фото или из присланной сметы
// r46: размеры с фото — одной строкой (ИИ уже оценил), без фото / квартира / ошибка анализа — открыты; новое фото снова сворачивает
function checkFold() { const d = $("#checkBox"); if (!d) return; const m = S.photo && !S.manual && !S.manualMode && !S.shared && !S.dimsGuess ? "p" + S.gen : "f"; if (d.dataset.m !== m) { d.dataset.m = m; d.open = m === "f"; } checkSumRender(); }
function checkSumRender() { const e = $("#checkSum"); if (!e) return; const L = t(), i = S.inp || {}, c = L.conds?.[i.condition] || ""; e.textContent = (i.width && i.length ? `${fmtNum(i.width)} × ${fmtNum(i.length)} м` : "") + (c ? " · " + c.charAt(0).toLowerCase() + c.slice(1) : ""); }
function openCheck() { const d = $("#checkBox"); if (d && !d.open) d.open = true; }
const setHint = () => {
  const L = t();
  const ex = S.shared && S.example, own = S.shared && S.ownLink;
  $("#checkHint").textContent = ex || own ? L.checkHintManual : S.shared ? L.checkHintShared : S.manualMode || S.manual ? L.checkHintManual : S.dimsGuess ? L.dimsGuess + "." : L.checkHint;
  const sb = S.shared && !ex && !own && S.sharedBrand;
  $("#boxTitle").textContent = ex ? L.exampleTitle : own ? (S.ptLink ? L.ptLinkTitle : L.ownTitle) : sb ? L.brandShared(sb.name) : S.shared ? L.sharedTitle : L.manualTitle;
  $("#boxText").textContent = ex ? L.exampleText : own ? (S.ptLink ? L.ptLinkText : L.ownText) : sb ? L.brandSharedText(sb.phone ? prettyPhone(sb.phone) : "") : S.shared ? L.sharedText : L.manualText;
  const ask = (S.shared && S.askLink && !ex && !own) || (S.flatAsk && inFlat());
  if (ask) { $("#boxTitle").textContent = L.askTitle; $("#boxText").textContent = L.askRecv; }
  renderAskVote(ask);
  $("#presets").hidden = !S.manualMode || ask; // родственнику по ссылке на квартиру пресеты комнат ни к чему
  $("#shareBtn").textContent = S.photo ? L.share : L.shareEstimate;
  $("#sharedBox")?.classList.toggle("manual", !!S.manualMode && !S.shared && !S.photo); // круг 45 №8: выбрали «без фото» — кнопка фото второстепенная
  flatHead();
  checkFold();
};
// круг 45 №7: квартира без фото — наверху сводка квартиры, а не «Смета без фото» с пресетами одной комнаты
function flatHead() {
  const on = !S.shared && !S.flatAsk && inFlat(), L = t();
  if (on) { $("#boxTitle").textContent = L.flatBoxTitle(L.flatRooms(S.flat.length), fmtNum(flatArea())); $("#boxText").textContent = L.flatBoxText; $("#presets").hidden = true; }
  const was = flatHead.on; flatHead.on = on;
  if (was && !on) setHint(); // вышли из квартиры — прежняя шапка
}

function buildScope() {
  const L = t();
  const sc = S.inp.scope || defaultScope(S.inp);
  const full = { ...defaultScope(S.inp), ...sc };
  $("#scope").innerHTML = SCOPES.filter((k) => k !== "apron" || S.inp.room === "kitchen")
    .map((k) => `<label><input type="checkbox" data-k="${k}" ${full[k] ? "checked" : ""}>${L.scopes[k]}</label>`).join("");
}

// ---------- форма ----------
// r46: город — в шапке (список поверх кнопки «Астана ▾»); в форме — строка «Цены — г. Астана · изменить»
function cityPickRender() {
  const s = $("#citySel"), o = s && s.options[s.selectedIndex]; if (!o) return;
  if ($("#cityPickT")) { $("#cityPickT").textContent = o.textContent; requestAnimationFrame(fitTop); }
  if ($("#cityLineT") && t().cityLine) $("#cityLineT").textContent = t().cityLine(o.textContent);
}
function syncForm() {
  const i = S.inp;
  $("#room").value = i.room;
  $("#width").value = dn(i.width); $("#length").value = dn(i.length); $("#height").value = dn(i.height);
  for (const st of document.querySelectorAll(".stepper")) st.querySelector("output").textContent = i[st.dataset.id];
  if ($("#citySel")) $("#citySel").value = cityId(i.city); cityPickRender(); setSeg("#condSeg", i.condition);
  { const bb = $("#condSeg [data-v=bare]"); if (bb) bb.textContent = condLabel("bare", i); }
  // r46: какая комната-пресет выбрана — видно; под «Состоянием» — какие работы оно отмечает
  presetMark();
  if ($("#condNote")) $("#condNote").textContent = t().condNote ? t().condNote(i.condition, i.room) : "";
  const sc = { ...defaultScope(i), ...(i.scope || {}) };
  setSeg("#wallSeg", sc.wallFinish);
  setSeg("#ceilSeg", sc.ceilingType);
  $("#ceilField").hidden = !sc.ceiling;
  setSeg("#floorSeg", sc.floorType);
  $("#floorField").hidden = !sc.floor || i.room === "bathroom"; // в санузле пол — всегда плитка
  $("#laborOnly").checked = !!i.laborOnly;
  setSeg("#reserveSeg", String(reserveRate(i)));
  for (const b of document.querySelectorAll("#styles button")) b.setAttribute("aria-checked", String(b.dataset.v === S.style));
  markDrawn();
  { const st = $("#styles"), on = st.querySelector("[aria-checked=true]"); if (on && st.scrollWidth > st.clientWidth) { const l = on.offsetLeft - st.offsetLeft, r = l + on.offsetWidth; if (l < st.scrollLeft || r > st.scrollLeft + st.clientWidth) st.scrollLeft = Math.max(0, l - 16); } } // лента стилей: выбранный — на виду
  $("#wallFinishField").hidden = i.room === "bathroom";
  const g = geometry(i);
  if ($("#areaIn")) $("#areaIn").placeholder = fmtNum(g.floor);
  $("#area").innerHTML = `${t().area}: <b>${fmtNum(g.floor)} м²</b> · ${t().wallsArea} ${fmtNum(g.walls)} м²`;
}
function setSeg(sel, v) {
  for (const b of document.querySelectorAll(sel + " button")) b.setAttribute("aria-checked", String(b.dataset.v === v));
}

// «Голые стены» у квартиры из ЖК с предчистовой — «Предчистовая» (считается white box: стяжка и штукатурка уже есть)
function condLabel(c, inp = S.inp) { const L = t(); if (c === "bare" && inp?.whitebox && L.zhkFin?.whitebox) { const w = L.zhkFin.whitebox.replace(/\s*\(.*\)\s*/, ""); return w[0].toUpperCase() + w.slice(1); } return L.conds?.[c] || ""; }
function dn(v) { return String(v).replace(".", ","); } // 3.7 → «3,7» в полях (объявление — поднимается, syncForm зовут раньше)
// фокус на первый видимый заголовок сметы: с клавиатуры и для скринридера понятно, куда попали
function focusHead(sel = "#work h2") { const h = [...document.querySelectorAll(sel)].find((x) => x.offsetParent); if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); } }

// «3 500» с чертежа — это 3500 мм: по первому числу выходило 3 м (круг 57)
// «3,,5», «3, 5», «3..5» — лишняя запятая или пробел с телефона: выходило молча 3 м (круг 63)
const num1 = (x) => parseFloat(String(x).replace(/^[^\d.,]+/, "").replace(/^,/, ".").replace(/(\d)\s*[.,][.,\s]*(?=\d)/, "$1."));
// «три с половиной», «два семьдесят», «үш жарым» — размеры надиктовали (круг 68)
const DW1 = { ноль: 0, один: 1, одна: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, бір: 1, екі: 2, үш: 3, төрт: 4, бес: 5, алты: 6, жеті: 7, сегіз: 8, тоғыз: 9, он: 10 }, DW10 = { двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, жиырма: 20, отыз: 30, қырық: 40, елу: 50, алпыс: 60, жетпіс: 70, сексен: 80, тоқсан: 90 };
const DW100 = { сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, жүз: 100 }, DWOK = /^(?:м|метр[а-яё]*|с|половиной|жарым|жарты|на|х|x|ширина|длина|высота|потолок|потолки|ені|ұзындығы|биіктігі|в|по|шир[а-яё]*|длин[а-яё]*|высот[а-яё]*|потол[а-яё]*|стен[а-яё]*|комнат[а-яё]*|примерно|приблизительно|около|почти|ровно|наверн[а-яё]*|где|то|шамамен|см|сантим[а-яё]*|\.|05)$/;
const dimWords = (x) => {
  if (/\d/.test(x)) return x; const out = []; let lv = 0; // lv — до какого разряда число ещё можно дополнить: 100 → десятки и единицы, 10 → единицы
  for (const w of x.toLowerCase().replace(/[.:!?()~≈²]+/g, " ").replace(/\s*[\/;]\s*/g, " на ").replace(/\sс\s+(?:лишним|небольшим(?:\s+хвостиком)?|хвостиком)/g, " ").replace(/полтора/g, "один с половиной").replace(/^\s*метр(?=\s)/, "один метр").replace(/(?:^|\s)(?:запятая|точка|целых|целая|бүтін)(?=\s)/g, " . ").split(/[\s,-]+/)) {
    const v = DW100[w] ?? DW10[w] ?? DW1[w], k = DW100[w] ? 100 : DW10[w] || w === "он" ? 10 : 1;
    if (!w || w === "и" || /^десят(?:ых|ая)$/.test(w)) continue;
    if (/^сот(?:ых|ая)$/.test(w)) { if (out[out.length - 1] < 10) out[out.length - 1] = "0" + out[out.length - 1]; continue; }
    if (v == null) { out.push(w); lv = 0; } else if (w === "жүз" && out[out.length - 1] < 10) { out[out.length - 1] *= 100; lv = 100; } else if (lv === "0") { out[out.length - 1] = "0" + v; lv = 0; } else if (lv > k && v < lv) { out[out.length - 1] += v; lv = k; } else { out.push(v); lv = w === "ноль" && out.length > 1 ? "0" : k; }
  }
  return out.some((w) => typeof w === "string" && !DWOK.test(w) && !/^0\d$/.test(w)) ? "" : out.join(" "); // незнакомое слово — размер не гадаем, остаётся прежний
};
const dimNum = (x) => {
  x = dimWords(String(x));
  { const f = x.match(/^\D*(\d{1,2})\s+([1-3])\s*\/\s*([2-4])(?!\d)/) || x.match(/^\D*(\d{1,2})()()\s*м(?:етр[а-яё]*)?\.?\s*(\d{1,3})\s*(?:мм|миллим)/i); if (f) return +f[1] + (f[4] ? f[4] / 1000 : f[2] / f[3]); } // «3 1/2», «3 м 200 мм» (круг 68)
  // «ширина 3,5», «~3,5» — слово впереди; «90 см» было 15 м, «900 мм» — 9 м: единица написана — по ней и считаем (круг 66)
  const s = String(x).replace(/^[^\d.,]+/, ""), u = s.match(/^(\d[\d\s]*(?:[.,]\d+)?)\s*(см|cm|сантим|мм|mm|миллим)/i); if (u) return parseFloat(u[1].replace(/\s/g, "").replace(",", ".")) / (/^[сc]/i.test(u[2]) ? 100 : 1000);
  const h = s.match(/^(\d{1,2})\s*(?:м(?:етр[а-яё]*)?\s*)?(?:с\s+половиной|жарым|½)/i); if (h) return +h[1] + 0.5;
  const m = s.match(/^\s*(\d{1,2})\s(\d{3})(?!\d)/); if (m) return +m[1] + m[2] / 1000;
  const c = s.match(/^\s*(\d{1,2})\s*(?:м(?:етр[а-яё]*)?|m)\.?\s*(?:(\d{2})(?!\d)|(\d)\s*(?:см|cm|сантим))/i); if (c) return +c[1] + (c[2] || c[3]) / 100; // «3м 50», «3 метра 5 см» — а не 3 (круги 58, 63)
  const g = s.match(/^\s*(\d{1,2})[\s-]+(\d{1,2})\s*(?:м\.?|m)?\s*$/i); if (g) return parseFloat(g[1] + "." + g[2]); // «3 50», «3-50», «3 5» — вместо запятой пробел
  return num1(s);
};
function readForm() {
  // «340» — это сантиметры (было: молча 15 м и смета в 8 раз больше): 100…1500 делим на 100; в поле метры покажет уход из поля (focusout → syncForm).
  // Поле на каждой клавише не переписываем: «150» → «1,5», и следующий «0» дописывался к «1,5» (круг 48)
  // «27» → 2,7 — только потолок (забыли запятую, круг 44); ширина и длина больше 15 — это 15 м («15,5» было 1,55 м, круг 48)
  const n = (id, lo, hi, d, tens) => { let v = dimNum($(id).value); if (!(v > 0)) v = NaN; if (v >= 1000 && v / 1000 >= lo && v / 1000 <= hi) v = Math.round(v / 10) / 100; /* четыре цифры — миллиметры с чертежа: «3200» → 3,2 (было 15 м, круг 54), «1500» → 1,5, а не 15 м (круг 57) */ else if (v >= 100 && v <= hi * 100) v = Math.round(v) / 100; else if (tens && v > hi && v < 100 && v / 10 >= lo) v = v / 10; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  S.inp.room = $("#room").value;
  S.inp.width = n("#width", minW(S.inp.room), 15, S.inp.width);
  S.inp.length = n("#length", minW(S.inp.room), 15, S.inp.length);
  S.inp.height = n("#height", 2.2, 4.5, S.inp.height, true);
}

// порядок справа: с фото — смета и «Отправить» сразу под картинкой, размеры ниже; без фото размеры вводят сами — они первыми
function orderPanel() {
  const ck = $("#check"), bd = $("#budget"), am = $(".actions-more"); if (!ck || !bd || !am) return;
  if (S.manualMode && !S.photo) { if (ck.nextElementSibling !== bd) bd.before(ck); }
  else if (am.nextElementSibling !== ck) am.after(ck);
}
// r46: выбранная комната-пресет видна (и гаснет, когда размеры поменяли руками)
function presetMark() { const i = S.inp; for (const b of document.querySelectorAll("#presets button")) b.setAttribute("aria-pressed", String(b.dataset.room === i.room && Math.abs(+b.dataset.w - i.width) < 0.01 && Math.abs(+b.dataset.l - i.length) < 0.01)); }
function recalc() {
  orderPanel(); presetMark();
  if (!S.prices) return;
  if (S.flatEdit && !S.photo) {
    const i = S.flat.findIndex((f) => f.id === S.flatEdit);
    if (i >= 0) { S.flat[i].inp = JSON.parse(JSON.stringify(S.inp)); saveFlat(); } else S.flatEdit = null;
  } else if (S.photo && S.flatSync && S.flatSync === S.roomId && !S.analyzing) {
    // комната с фото, добавленная в квартиру: поправили размеры или город — квартира тоже (круг 45)
    const i = S.flat.findIndex((f) => f.id === S.roomId);
    if (i >= 0) { S.flat[i].inp = JSON.parse(JSON.stringify(S.inp)); saveFlat(); } else S.flatSync = null;
  }
  S.results = Object.fromEntries(TIERS.map((tr) => [tr, estimate(S.inp, tr, S.prices)]));
  if (S.busyMode === "rendering") busyView();
  autoSave(); // до save(): номер сметы уходит в сохранение вместе с ней; и до плана: его галочки с номером сметы (круг 50)
  renderBudget();
  syncShown();
  refreshSpotCard();
  save();
  syncOwnHash();
  const g = geometry(S.inp);
  $("#area").innerHTML = `${t().area}: <b>${fmtNum(g.floor)} м²</b> · ${t().wallsArea} ${fmtNum(g.walls)} м²`;
}

function renderBudget() {
  queueMicrotask(renderVia); // мастер — от открытой сметы
  const L = t();
  checkSumRender();
  { const fo = flatOn() && S.results, h = $("#budget h2"), n = $("#budgetFlatNote");
    if (h) h.textContent = fo ? L.flatRoomBudget(`${L.rooms[S.inp.room] || ""} ${fmtNum(S.results[S.tier].geo.floor)} м²`) : L.budgetTitle;
    if (n) { n.hidden = !fo; n.textContent = fo ? L.budgetFlatNote(L.flatTitle) : ""; } }
  if (typeof renderInstall === "function") try { renderInstall(); } catch {}
  if ((S.shared && S.askLink && !S.example && !S.ownLink) || (S.flatAsk && inFlat())) renderAskVote(true);
  $("#tiers").innerHTML = TIERS.map((tr) => {
    const r = S.results[tr];
    return `<button type="button" class="tier" data-tier="${tr}" aria-pressed="${tr === S.tier}">
      <span class="n">${L.tiers[tr]}</span><span class="p">${r.total > 0 ? fmt(r.total) : "—"}</span>
      <span class="h">${L.tierHint[tr]}</span><span class="d">${r.days ? `${L.days(r.days)} · ${untilText(r.days)}` : ""}</span><span class="pm">${r.total > 0 ? `${fmt(r.perM2)} ${L.perM2}` : ""}</span></button>`; // работы не выбраны — без «0 ₸» и «0 ₸ за м²» (r42)
  }).join("") + (TIERS.some((tr) => S.results[tr].total > 0) ? "" : `<p class="tier-none">${esc(L.tierNone)}</p>`); // одни прочерки ничего не объясняли (круг 51)
  if ($("#tierSelHint")) $("#tierSelHint").textContent = `${L.tiers[S.tier]}: ${L.tierHint[S.tier]}`;
  if (!$("#details").hidden) renderDetails();
  renderDiff();
  renderStages();
  if ($("#planBox")?.open) renderPlan();
  if ($("#diyBox")?.open) renderDiy();
  if (!$("#quoteOut").hidden) checkQuote(); // цена бригады сверяется с новой сметой
  if ($("#qlOut") && !$("#qlOut").hidden) checkQuoteLines();
  if ($("#budOut") && (!$("#budOut").hidden || $("#budIn")?.value.trim())) renderBud(); // бюджет — тоже; r44: и после F5, когда сумма в поле из памяти, а ответа ещё не было
  const d = S.prices?.checked ? fmtDate(S.prices.checked, S.lang) : "";
  $("#checked").textContent = L.pricesChecked(d);
  {
    const other = S.inp.city === "astana" ? "almaty" : "astana"; // сравнение: Астана ↔ Алматы, остальные города — с Астаной
    const o = estimate({ ...S.inp, city: other }, S.tier, S.prices), cur = S.results[S.tier];
    const p = cur.total ? Math.round((o.total / cur.total - 1) * 100) : 0;
    $("#cityCmp").textContent = cur.total > 0 ? L.cityCmp(L.cityIn[other], fmt(o.total), p) + (matNote() ? " " + matNote() : "") : ""; // смета 0 ₸ — «в Астане эта же смета — 0 ₸» не пишем (r42)
    $("#liveTotal").textContent = cur.total > 0 ? L.liveTotal(L.tiers[S.tier], fmt(cur.total)) : L.tierNone;
    const bt = $("#boxTotal"); if (bt) { const fl = inFlat(), on = !S.photo && (fl ? flatTotals()[S.tier] : cur.total) > 0; bt.hidden = !on; bt.classList.toggle("flat", on && fl); flatHead(); /* круг 45: итог квартиры виден и на телефоне */ if (on) setHTML(bt, `<span>${esc(fl ? `${L.dockFlat} · ${L.tiers[S.tier]} · ${fmtNum(flatArea())} м²` : `${L.tiers[S.tier]} · ${L.days(cur.days)}`)}</span><b>≈ ${fmt(fl ? flatTotals()[S.tier] : cur.total)}</b><small>${esc(L.boxToEst)}</small>`); }
    // большая сумма пугает, платёж в месяц — нет: та же сумма на 12 месяцев, без процентов (честно так и пишем)
    // ?. — старая страница из кэша сервис-воркера с новым app.js не должна валить приложение
    // 0 ₸ (например, санузел «почти новое» — по умолчанию ничего не меняем) — подсказать, что делать
    if ($("#monthly")) $("#monthly").textContent = cur.total > 0 ? L.monthly(fmt(Math.ceil(cur.total / 12 / 1000) * 1000)) : gradeTop() ? L.zeroTop : L.zeroHint; // «делать ничего не нужно» — так и пишем (круг 48)
  }
  {
    const dt = fmtDate(new Date(), S.lang);
    const b = activeBrand(), g0 = geometry(S.inp);
    const fo = flatOn(); // r44: квартира — на бумаге шапка квартиры и ссылка #fl= на всю квартиру, а не одна комната и #e=
    const what = fo ? `${L.flatLead(L.flatRooms(S.flat.length), fmt(flatTotals()[S.tier]))} · ${fmtNum(flatArea())}\u00a0м² · ${L[(roomGone() ? S.flat[0].inp : S.inp).city]} · ${L.tiers[S.tier]}${roomGone() ? "" : ` · ${L.flatRoomDetail}: ${L.rooms[S.inp.room]} ${fmtNum(g0.floor)}\u00a0м²`}`
      : `${L.rooms[S.inp.room]} ${fmtNum(g0.floor)} м² · ${L[S.inp.city]} · ${condLabel(S.inp.condition)} · ${L.tiers[S.tier]}`;
    $("#printHead").textContent = (b ? `${brandLine(b)} · ` : "") + what + " · " + L.printHead(dt, (() => { const u = fo ? flatLink() : shareLink(); try { return decodeURIComponent(u); } catch { return humanUrl(u); } })()) + (matNote() ? " " + matNote() : ""); // регион: откуда цены материалов — и на бумаге (r42) // имя мастера в ссылке — буквами, а не «%D0%91%D1%80…» (круг 41)
  }
  renderLeadCta();
  renderFlat();
  renderGrade();
  renderHave();
  renderVideoBtn();
  updateDock();
  scheduleCard();
}

// регион: работы по ставкам города, материалы — Kaspi Астаны; пишем под сравнением, в печати и в «Смете текстом» (r42)
function matNote(city = S.inp.city) {
  const c = cityId(city); if (c === "astana" || c === "almaty") return "";
  return S.lang === "kk" ? "Жұмыс бағасы — осы қаладағы шеберлердің хабарландырулары бойынша, материалдар — Астанадағы Kaspi бағасымен." : "Работы — по объявлениям мастеров этого города, материалы — по ценам Kaspi в Астане.";
}
// ---------- ремонт уже есть: «Улучшить» (что обновить и почём) и «Сравнить» (улучшить / освежить / с нуля) ----------
const HAVE_KEYS = ["walls", "ceiling", "floor", "doors", "electric", "apron"];
const haveLabel = (k, sc) => {
  const L = t().haveItems, bath = S.inp.room === "bathroom";
  if (k === "walls") return bath ? L.wallsBath : sc.wallFinish === "wallpaper" ? L.wallsWp : L.walls;
  if (k === "ceiling") return sc.ceilingType === "paint" ? L.ceilingPaint : L.ceiling;
  if (k === "floor") return bath || sc.floorType === "tile" ? L.floorTile : L.floor;
  return L[k] || t().scopes[k];
};
// ---------- оценка ремонта по фото ----------
const GRADE_KEYS = ["walls", "floor", "ceiling", "doors", "electric", "apron", "plumbing"];
// с воркера и из сохранения: только известные части, оценка 1..5 или null (не видно), заметка — простой текст
const EMPTY_TXT = /^\s*[-—–.]*\s*$|^\s*(null|none|nil|undefined|n\/?a|nan|unknown|нет|не видно|не видна|не видны|не указано|не определено|отсутствует|жоқ|көрінбейді)\s*[.!]?\s*$/i;
function cleanGrade(g, room) {
  if (!g || typeof g !== "object" || Array.isArray(g)) return null;
  const o = {};
  for (const k of GRADE_KEYS) {
    if ((k === "apron" && room !== "kitchen") || (k === "plumbing" && room !== "bathroom" && room !== "kitchen")) continue;
    const v = g[k]; if (!v || typeof v !== "object") continue;
    const r = Number.isInteger(v.r) && v.r >= 1 && v.r <= 5 ? v.r : null;
    o[k] = r ? { r, ...(typeof v.n === "string" && v.n.trim() && !EMPTY_TXT.test(v.n) ? { n: v.n.trim().slice(0, 60) } : {}) } : { r: null };
  }
  return Object.values(o).some((v) => v.r) ? o : null;
}
// слабые места (3 и ниже); сантехника (санузел, кухня) — тоже слабое место, но строк в смете у неё нет: «Посчитать только это» по ней не перекладывает плитку (r44 №1)
const gradeWeak = () => (S.grade ? GRADE_KEYS.filter((k) => (SCOPES.includes(k) || (k === "plumbing" && ["bathroom", "kitchen"].includes(S.inp.room))) && S.grade[k]?.r && S.grade[k].r <= 3 && (k !== "apron" || S.inp.room === "kitchen") && !(k === "doors" && hallInFlat())) : []);// вердикт «Отличный ремонт — делать ничего не нужно» (как в renderGrade): всё видимое на 4–5, в среднем от 4,6
// вердикт «Отличный ремонт — делать ничего не нужно» (как в renderGrade): всё видимое на 4–5, в среднем от 4,6
// по одной видимой части о всей комнате не судим: вердикт, «делать ничего не нужно» и состояние в форме — от 2 частей (r42: потолок 5 → «ничего не нужно» и 0 ₸ при «Старом ремонте»)
const GRADE_MIN = 2;
// отделка — стены, пол, потолок: «почти новое» и «Отличный ремонт» — только когда видны хотя бы две из них (r44 №10)
const FINISH_K = ["walls", "floor", "ceiling"];
function gradeTop() {
  const g = S.grade; if (!g || !S.photo || S.inp.condition !== "good") return false; // «ничего не нужно» — только когда и в форме «почти новое»
  const rs = GRADE_KEYS.filter((k) => g[k]?.r && (k !== "apron" || S.inp.room === "kitchen") && (k !== "plumbing" || ["bathroom", "kitchen"].includes(S.inp.room))).map((k) => g[k].r);
  if (FINISH_K.filter((k) => g[k]?.r).length < GRADE_MIN) return false; // по розеткам и смесителю о ремонте не судим (r44 №10)
  if ((S.issues || []).length) return false; // на фото плесень, трещины — «ничего не нужно» не пишем (r44 №9)
  return rs.length >= GRADE_MIN && Math.min(...rs) >= 4 && rs.reduce((a, b) => a + b, 0) / rs.length >= 4.6;
}
// состояние по оценкам: всё видимое на 4–5 — «почти новое»; в «почти новом» есть часть на 1–2 — «освежить»; в среднем ниже 2,6 — «старый ремонт»
function gradeCond(g, c, sure = true) { // sure — оценке по кадру можно верить (не тёмный, не обрезанный): только тогда понижаем «старый ремонт»
  const rs = g ? Object.values(g).map((v) => v.r).filter(Boolean) : [];
  // тёмный или обрезанный кадр: оценке не верим ни вверх, ни вниз — состояние как сказала модель (r44 №2: «старый ремонт» становился «почти новым» без объяснения)
  if (rs.length < GRADE_MIN || c === "bare" || !sure) return c;
  const min = Math.min(...rs), avg = rs.reduce((a, b) => a + b, 0) / rs.length;
  if (min >= 4) return FINISH_K.filter((k) => g[k]?.r).length >= GRADE_MIN ? "good" : c; // «почти новое» — по отделке, а не по розеткам и смесителю (r44 №10)
  if (avg < 2.6 && (c === "good" || c === "needs_cosmetic")) return "needs_full";
  if (min <= 2 && c === "good") return "needs_cosmetic";
  // «старый ремонт» от модели, а отделка (стены, пол, потолок) без частей на 1–2: «капитальный не нужен» — смета косметическая (круг 48; r44 №8: двери на 2 штукатурку не требуют)
  if (c === "needs_full" && avg >= 2.6 && finMin(g) >= 3) return "needs_cosmetic";
  return c;
}
// худшая видимая часть отделки; не видно ни одной — по всем частям
const finMin = (g) => { const f = FINISH_K.map((k) => g?.[k]?.r).filter(Boolean), a = f.length ? f : Object.values(g || {}).map((v) => v.r).filter(Boolean); return a.length ? Math.min(...a) : 0; };
// состояние, которое ставит «Посчитать только это» и по которому считается цена части в оценке: слабые места без 1–2 — освежить
const gradeGoCond = (g = S.grade, c = S.inp.condition) => {
  const rs = g ? Object.values(g).map((v) => v.r).filter(Boolean) : [];
  return c === "needs_full" && rs.length >= GRADE_MIN && rs.reduce((a, b) => a + b, 0) / rs.length >= 2.6 && finMin(g) >= 3 ? "needs_cosmetic" : c; // порог — как у gradeCond (r42); «освежить» — по отделке: двери на 2 штукатурку стен не требуют (r44 №8)
};
function weakScope(w) {
  const sc = { ...defaultScope(S.inp), ...(S.inp.scope || {}) };
  for (const k of SCOPES) sc[k] = w.includes(k);
  if (hallInFlat()) sc.doors = false;
  return sc;
}
const sameKeys = (a, b) => a.length === b.length && a.every((k) => b.includes(k));
function renderGrade() {
  const box = $("#gradeBox"); if (!box) return;
  const g = S.grade, L = t();
  const on = !!g && !!S.photo && !S.notRoom && !S.manual && !S.manualMode && !(S.shared && S.example);
  box.hidden = !on; if (!on) return;
  // комнату сменили руками (кухня → спальня) — фартук и сантехника там не про эту комнату
  const fits = (k) => (k !== "apron" || S.inp.room === "kitchen") && (k !== "plumbing" || ["bathroom", "kitchen"].includes(S.inp.room));
  const seen = GRADE_KEYS.filter((k) => g[k]?.r && fits(k)), hid = GRADE_KEYS.filter((k) => g[k] && !g[k].r && fits(k));
  if (!seen.length) { box.hidden = true; return; }
  const rs = seen.map((k) => g[k].r), avg = rs.reduce((a, b) => a + b, 0) / rs.length, min = Math.min(...rs);
  const name = (k) => L.gradeParts[k].toLowerCase();
  const weak = gradeWeak(), weakAll = seen.filter((k) => g[k].r <= 3), bad = seen.filter((k) => g[k].r <= 2);
  const list = (ks) => ks.map(name).join(", ");
  // вердикт согласован с формой и сметой (r44 №7): «голые стены» — только по форме; «в порядке» — только то, чего нет в смете; вердикт не сходится с состоянием в форме (сменили руками) — так и пишем
  const c = S.inp.condition, bare = c === "bare";
  const scNow = { ...defaultScope(S.inp), ...(S.inp.scope || {}) }, inSc = (k) => SCOPES.includes(k) && !!scNow[k];
  let v, want = null; // want — при каких состояниях в форме вердикт верен
  const few = () => (L.gradeV.few ? L.gradeV.few(condLabel(c)) : "");
  if (bare) v = S.inp.whitebox || rs.some((r) => r >= 3) ? L.gradeV.whitebox || L.gradeV.bare : L.gradeV.bare; // «голые стены», а оценки 3–5 — предчистовая, не «отделки нет»
  else if (seen.length < GRADE_MIN) v = few(); // видна одна часть — вердикт не спорит со сметой: считаем по состоянию в форме (r42)
  else if (min >= 4) { if (seen.filter((k) => FINISH_K.includes(k)).length < GRADE_MIN) v = few(); else { v = (S.issues || []).length && (S.issuesLang || S.lang) === S.lang ? L.gradeV.goodIssues || L.gradeV.good : gradeTop() ? L.gradeV.top : L.gradeV.good; want = ["good"]; } } // «Отличный» — по стенам/полу/потолку и без дефектов на фото (r44 №9, №10)
  else if (!bad.length) { v = L.gradeV.fresh(list(weakAll)); want = ["good", "needs_cosmetic"]; }
  else if (avg >= 2.6) { v = L.gradeV.part(list(bad), list(weakAll.filter((k) => g[k].r === 3)), list(seen.filter((k) => g[k].r >= 4 && !inSc(k)))); want = ["needs_cosmetic", "needs_full"]; }
  else { v = L.gradeV.full; want = ["needs_full"]; }
  if (want && !want.includes(c) && L.gradeV.hand) v = L.gradeV.hand(condLabel(c));
  if (!bare && weak.includes("plumbing") && L.gradePlumb) v += " " + L.gradePlumb; // сантехники в смете нет — говорим прямо (r44 №1)
  const sc0 = Math.round(avg * 10) / 10;
  $("#gradeScore").textContent = bare ? "" : L.gradeOf(String(sc0).replace(".", ","));
  $("#gradeScore").dataset.lv = String(Math.max(1, Math.min(5, Math.round(avg))));
  if ($("#gradeVerdict").textContent !== v) $("#gradeVerdict").textContent = v;
  box.dataset.lv = min >= 4 ? "ok" : bad.length ? "bad" : "mid";
  // заметки модель пишет по-русски (казахский у неё корявый) — в kk только оценка и подпись
  const notes = S.lang === "ru";
  const sc = { ...defaultScope(S.inp), ...(S.inp.scope || {}) }, none = Object.fromEntries(SCOPES.map((k) => [k, false]));
  const price = (k) => {
    if (!S.prices || !SCOPES.includes(k) || g[k].r > 3 || bare || (k === "doors" && hallInFlat())) return "";
    const c1 = gradeGoCond(); // то же состояние, что поставит кнопка: рядом часть на 1–2 — «можно освежить» шла по цене освежения, в строках 189 000 + 186 000, а выходило 501 000 (круг 64)
    const tot = estimate({ ...S.inp, condition: c1, scope: { ...sc, ...none, [k]: true } }, S.tier, S.prices).total; // как посчитает «Посчитать только это»
    return tot > 0 ? `<b class="gl-sum">≈ ${fmt(tot)}</b>` : "";
  };
  $("#gradeList").hidden = bare;
  $("#gradeList").innerHTML = bare ? "" : seen.map((k) => {
    const r = g[k].r;
    return `<li data-lv="${r}"><span class="gl-name">${esc(L.gradeParts[k])}</span><span class="gl-dots" role="img" aria-label="${esc(L.gradeOf(r) + " — " + L.gradeLv[r])}">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= r ? "on" : ""}"></i>`).join("")}</span>${price(k)}<small class="gl-sub">${esc(L.gradeLv[r] + (notes && g[k].n ? " · " + g[k].n : "") + (k === "walls" && S.inp.room === "bathroom" && r <= 3 ? " · " + L.gradeTileNote : ""))}</small></li>`; // плитку не «освежают» — в цене перекладка (круг 48)
  }).join("");
  // части по отдельности дороже, чем вместе: 822 000 в строках рядом с 728 000 в смете читались как ошибка (круг 71)
  { const el = $("#gradeSum"), pk = bare ? [] : seen.filter((k) => price(k)), one = (sc1) => estimate({ ...S.inp, condition: gradeGoCond(), scope: { ...sc, ...none, ...sc1 } }, S.tier, S.prices).total;
    const all = pk.length > 1 ? one(Object.fromEntries(pk.map((k) => [k, true]))) : 0, sum = pk.length > 1 ? pk.reduce((a, k) => a + one({ [k]: true }), 0) : 0;
    if (el) { el.hidden = !(all > 0 && sum - all >= 1000); const ex = SCOPES.filter((k) => sc[k] && !pk.includes(k) && (k !== "apron" || S.inp.room === "kitchen")), tot = S.results?.[S.tier]?.total || 0;
      const more = ex.length && pk.every((k) => sc[k]) && gradeGoCond() === S.inp.condition && tot - all >= 1000 ? " " + L.gradeMore(ex.map((k) => L.scopes[k].toLowerCase()).join(", "), fmt(tot)) : ""; // в кухне «всё вместе 764 000», а в смете ниже 798 000 (круг 71)
      el.textContent = el.hidden ? "" : L.gradeSum(fmt(all)) + more; } }
  $("#gradeHidden").hidden = !hid.length || bare;
  $("#gradeHidden").textContent = hid.length ? L.gradeHidden(list(hid)) : "";
  // «посчитать только слабые места» — если смета сейчас считает что-то другое
  // фартук без оценки (комнату сменили на кухню руками) не повод предлагать «только это»; сантехники в смете нет — по ней одной кнопку не показываем (r44 №1, №15)
  const cur = SCOPES.filter((k) => sc[k] && (k !== "apron" || (S.inp.room === "kitchen" && g.apron))), weakSc = weak.filter((k) => SCOPES.includes(k));
  const go = $("#gradeGo");
  go.hidden = bare || !weakSc.length || sameKeys(cur, weakSc);
  go.textContent = weak.length ? L.gradeGo(list(weak)) : "";
}

// три варианта той же комнаты; материалы (обои/краска, натяжной/покраска, ламинат/плитка) — как выбрал человек
// ремонт есть и «почти новое», а по умолчанию не выбрано ничего (санузел) — улучшение хотя бы потолок со светом
function haveFill(sc, i = S.inp) {
  if (i.have && i.condition === "good" && !SCOPES.some((k) => sc[k])) sc.ceiling = true;
  return sc;
}
// какой вариант сейчас в смете: «почти новое» — улучшение; «освежить» — «Освежить», если человек не вернул туда своё «Улучшить»
function havePick(i = S.inp) {
  if (i.condition === "needs_full") return "full";
  if (i.condition === "good") return "improve";
  if (i.condition === "needs_cosmetic") return i.havePick === "improve" ? "improve" : "cosmetic";
  return null; // голые стены — ни один из трёх
}
function haveVariants() {
  const { whitebox: _wb, ...i } = S.inp, cur = { ...defaultScope(i), ...(i.scope || {}) }, pick = havePick(i); // «предчистовая» бывает только у голых стен: «Улучшить»/«С нуля» с ней выходили без штукатурки, а у получателя ссылки — дороже (круг 57)
  const mats = { wallFinish: cur.wallFinish, ceilingType: cur.ceilingType, floorType: cur.floorType };
  const mk = (c) => {
    const x = { ...i, condition: c }; x.scope = { ...defaultScope(x), ...mats };
    if (c === "needs_full" && cur.screed) x.scope.screed = true; // отметил стяжку — «С нуля» её не теряет (было дешевле «Улучшить», круг 55)
    // санузел «почти новое» по умолчанию — ничего: улучшение там хотя бы потолок со светом
    haveFill(x.scope, { ...x, have: true });
    if (c !== "needs_full") { const w = gradeWeak(); if (w.length) for (const k of SCOPES) x.scope[k] = w.includes(k); }
    if (hallInFlat(x.room)) x.scope.doors = false;
    return x;
  };
  // выбор человека в «Улучшить» не теряется, пока он смотрит «Освежить» или «С нуля»; «ничего не выбрано» (отличный ремонт, только мебель и декор) — тоже выбор:
  // после «С нуля» и обратно смета 0 ₸ становилась 181 000, а нарисованная картинка — «по прежней смете» (круг 58)
  const imp = i.haveImp && ["good", "needs_cosmetic"].includes(i.haveImp.condition) && i.haveImp.room === i.room && i.haveImp.scope && typeof i.haveImp.scope === "object"
    ? { ...i, condition: i.haveImp.condition, scope: { ...i.haveImp.scope, ...mats } } : mk("good");
  const V = {
    improve: pick === "improve" ? { ...i, scope: cur } : imp,
    cosmetic: pick === "cosmetic" ? { ...i, scope: cur } : i.haveCos && i.haveCos.room === i.room && i.haveCos.scope && typeof i.haveCos.scope === "object" ? { ...i, condition: "needs_cosmetic", scope: { ...i.haveCos.scope, ...mats } } : mk("needs_cosmetic"), // и выбор в «Освежить» не теряется
    // и выбор работ в «С нуля»: посмотрел «Освежить», вернулся — снятые галочки стояли снова (круг 63)
    full: pick === "full" ? { ...i, scope: cur } : i.haveFull && i.haveFull.room === i.room && i.haveFull.scope && typeof i.haveFull.scope === "object" ? { ...i, condition: "needs_full", scope: { ...i.haveFull.scope, ...mats, ...(cur.screed ? { screed: true } : {}) } } : mk("needs_full"),
  };
  if (S.photo) for (const v of Object.keys(V)) if (v !== pick) V[v] = { ...V[v], haveView: v === "full" ? "full" : "improve" };
  return V;
}
function applyVariant(v) {
  const V = haveVariants()[v], pk = havePick();
  if (v === "full" && (pk === "improve" || pk === "cosmetic")) S.inp.haveWas = pk; // откуда ушли на «С нуля»: после F5 «Улучшение» возвращало не «Освежить», а «Улучшить» — смета другая, картинка «по прежней смете» (круг 58)
  if (v !== "full") S.inp.haveWas = v === "cosmetic" ? "cosmetic" : null;
  if (S.inp.whitebox) { S.inp.wbWas = true; delete S.inp.whitebox; } // как в «Состоянии»: вернутся на голые стены — снова предчистовая
  S.inp.condition = V.condition; S.inp.scope = V.scope;
  S.inp.havePick = v;
}
function renderHave() {
  const box = $("#have");
  if (!box) return;
  const on = !!S.inp.have && !!S.results && !(S.shared && S.example);
  box.hidden = !on;
  if ($("#haveOnLink")) $("#haveOnLink").hidden = on || !S.results || !!(S.shared && !S.ownLink);
  renderView();
  if (!on || !S.prices) return;
  if (havePick() === "improve") S.inp.haveImp = { condition: S.inp.condition, room: S.inp.room, scope: { ...defaultScope(S.inp), ...(S.inp.scope || {}) } };
  if (havePick() === "cosmetic") S.inp.haveCos = { room: S.inp.room, scope: { ...defaultScope(S.inp), ...(S.inp.scope || {}) } };
  if (havePick() === "full") S.inp.haveFull = { room: S.inp.room, scope: { ...defaultScope(S.inp), ...(S.inp.scope || {}) } };
  const L = t(), tab = S.haveTab === "compare" ? "compare" : "improve";
  renderHavePlus(L, tab);
  for (const b of box.querySelectorAll(".have-tabs button")) { const sel = b.dataset.v === tab; b.setAttribute("aria-selected", String(sel)); b.tabIndex = sel ? 0 : -1; }
  $("#haveImp").hidden = tab !== "improve"; $("#haveCmp").hidden = tab !== "compare";
  const sc = { ...defaultScope(S.inp), ...(S.inp.scope || {}) };
  const none = Object.fromEntries(SCOPES.map((k) => [k, false]));
  if (tab === "improve") {
    // в смете сейчас «с нуля» (или голые стены) — цены пунктов были бы ценами полного ремонта: сначала вернуть улучшение
    const big = ["bare", "needs_full"].includes(S.inp.condition);
    $("#haveBack").hidden = !big; $("#haveList").hidden = big; $("#haveSum").hidden = big; $("#haveNoFurn").hidden = big;
    if (big) $("#haveBackT").textContent = L.haveBackT(S.inp.condition === "bare" ? L.conds.bare : L.haveVar.full);
    $("#haveImpLead").textContent = big ? "" : L.haveImpLead(L.tiers[S.tier]);
    $("#haveImpLead").hidden = big;
    if (sc.screed && !S.inp.haveScreed) S.inp.haveScreed = true;
    const keys = HAVE_KEYS.concat(S.inp.haveScreed ? ["screed"] : []).filter((k) => k !== "apron" || S.inp.room === "kitchen");
    const items = keys
      .map((k) => { const e = (s) => estimate({ ...S.inp, scope: { ...sc, ...none, ...s } }, S.tier, S.prices).total;
        return { k, sum: k === "electric" && sc.walls ? e({ walls: true, electric: true }) - e({ walls: true }) : e({ [k]: true }) }; }) // со стенами в смету идёт и кабель в штробе — пункт показывает ту же прибавку
      .filter((x) => x.sum > 0).sort((a, b) => a.sum - b.sum);
    $("#haveList").innerHTML = items.map(({ k, sum }) => `<li><label><input type="checkbox" data-hk="${k}"${sc[k] ? " checked" : ""}><span>${esc(haveLabel(k, sc))}</span><b>≈ ${fmt(sum)}</b></label></li>`).join("");
    const n = keys.filter((k) => sc[k]).length;
    $("#haveSum").textContent = L.haveSum(n, fmt(S.results[S.tier].total));
    renderDesign();
  } else {
    $("#haveCmpLead").textContent = L.haveCmpLead(L.tiers[S.tier]);
    const V = haveVariants(), tot = {};
    $("#haveVars").innerHTML = ["improve", "cosmetic", "full"].map((v) => {
      const r = estimate(V[v], S.tier, S.prices); tot[v] = r.total;
      const s2 = { ...defaultScope(V[v]), ...V[v].scope };
      const what = SCOPES.filter((k) => s2[k] && (k !== "apron" || S.inp.room === "kitchen")).map((k, j) => (j ? L.scopes[k].toLowerCase() : L.scopes[k])).join(", ");
      const cur = v === havePick();
      return `<div class="have-var${cur ? " cur" : ""}"><div class="hv-t"><b>${L.haveVar[v]}</b><span class="q">${esc(what || L.haveEmpty)}</span></div>`
        + `<div class="hv-p"><b>${r.total ? fmt(r.total) : "—"}</b><span class="q">${r.days ? esc(L.days(r.days)) : ""}</span></div>`
        + (cur ? `<span class="hv-cur" tabindex="-1">${L.haveCur}</span>` : `<button type="button" class="chip-btn" data-pick="${v}" aria-label="${esc(L.havePick + ": " + L.haveVar[v])}">${L.havePick}</button>`) + `</div>`;
    }).join("");
    { const wk = (v) => { const e = estimate(V[v], S.tier, S.prices); return JSON.stringify([e.total, e.labor.map((l) => [l.id, l.qty])]); }; if (tot.improve > 0 && wk("improve") === wk("cosmetic")) $("#haveCmpLead").textContent += " " + L.haveSame; }
    const d = tot.full - tot.improve, x = tot.improve > 0 ? tot.full / tot.improve : 0;
    $("#haveMore").textContent = tot.improve > 0 && d >= 1000 && x >= 1.01 ? L.haveMore(short(d, L), x >= 1.95 ? L.haveTimes(fmtNum(x)) : `+${Math.round((x - 1) * 100)}%`) : "";
  }
}
// чем улучшение лучше ремонта с нуля — цифры из тех же смет, что во вкладке «Сравнить»
function renderHavePlus(L, tab) {
  const el = $("#havePlus");
  if (!el) return;
  el.hidden = tab !== "improve"; // во «Сравнить» те же цифры уже есть
  if (el.hidden) return;
  // цифры — про ту смету, что сейчас на экране (список и итог под блоком), а не про запомненный вариант «Улучшить»
  const big = havePick() === "full" || ["bare", "needs_full"].includes(S.inp.condition);
  const a = estimate(S.inp, S.tier, S.prices), b = estimate(haveVariants().full, S.tier, S.prices);
  const d = b.total - a.total, x = a.total > 0 ? b.total / a.total : 0, li = [];
  if (!big && a.total > 0 && d >= 1000 && x >= 1.01) li.push(L.havePlusCost(x >= 1.95 ? L.havePlusRel(fmtNum(x)) : L.havePlusRel(0, Math.round((1 - 1 / x) * 100)), short(d, L)));
  if (!big && a.days > 0 && b.days > a.days) li.push(L.havePlusFast(a.days, b.days));
  if (!big && !a.labor.some((l) => l.id === "demolition" || l.id === "door_demo" || l.id === "screed")) li.push(L.havePlusNoDemo); // стяжку/снос человек может отметить сам
  if (S.photo) li.push(S.inp.room === "bathroom" ? L.havePlusPicBath : L.havePlusPic); // в санузле цвет стен не меняем
  li.push(L.havePlusPick);
  el.setAttribute("aria-label", L.havePlusT);
  setHTML(el, li.map((s) => `<li>${esc(s)}</li>`).join(""));
  el.hidden = false;
}
// «Улучшение / С нуля» над картинкой: нарисованное — сразу, ненарисованное — по нажатию (это ещё одна картинка)
function renderView() {
  const el = $("#viewSeg");
  if (!el) return;
  const on = !!S.inp.have && !!S.photo && !(S.shared && S.example);
  el.hidden = !on;
  if (!on) return;
  const L = t(), cur = improveView() ? "improve" : "full";
  const has = (v) => !!S.renders[keyFor(S.style, v)];
  setHTML(el, ["improve", "full"].map((v) => `<button type="button" role="radio" data-v="${v}" aria-checked="${v === cur}">${v === "improve" ? L.viewImprove : L.viewFull}${has(v) || v === cur ? "" : `<small>${L.viewNew}</small>`}</button>`).join(""));
}
// innerHTML только при изменении: пересборка выкидывает кнопку с фокусом (клавиатура и диктор теряют место)
function setHTML(el, h) { if (el._h !== h || el.innerHTML === "") { el.innerHTML = h; el._h = h; } }
function renderDesign() {
  const box = $("#haveDesign");
  if (!box) return;
  box.hidden = !S.photo || ["bare", "needs_full"].includes(S.inp.condition);
  if (box.hidden) return;
  const L = t(), d = design(), ok = ADD_BY_ROOM[S.inp.room] || ADD_BY_ROOM.other;
  // в санузле стены — плитка, красить нечего
  $("#hdWall").hidden = $("#hdWallT").hidden = S.inp.room === "bathroom";
  setHTML($("#hdWall"), WALLS.map((w) => `<button type="button" role="radio" data-wall="${w}" aria-checked="${d.wall === w}">${SWATCH[w] ? `<i class="sw" style="background:${SWATCH[w]}"></i>` : ""}${esc(w === "auto" && L.wallAuto ? L.wallAuto(L.styles[S.style] || "") : L.walls[w])}</button>`).join("")); // 21.12: «Как в стиле» — непонятно в каком: называем стиль
  setHTML($("#hdAdd"), ok.map((k) => `<button type="button" data-add="${k}" aria-pressed="${d.add.includes(k)}">${esc(L.items[k])}</button>`).join(""));
  setHTML($("#hdLight"), ["day", "evening"].map((v) => `<button type="button" role="radio" data-light="${v}" aria-checked="${d.light === v}">${L.lights[v]}</button>`).join(""));
  $("#hdShop").hidden = !d.add.length;
  // уже выбран цвет, вещи или вечерний свет — настройки открыты, видно выбранное
  if (d.wall !== "auto" || d.add.length || d.light === "evening") $("#hdMore").open = true;
  $("#hdShop").innerHTML = d.add.length ? `${esc(L.addShop)} ` + d.add.map((k) => `<a href="${kaspiSearch(SHOP_Q[k])}" target="_blank" rel="noopener nofollow">${esc(L.items[k])}</a>`).join(" · ") : "";
  // этот вариант уже нарисован — кнопка не нужна; рисуется — тоже
  $("#hdGo").hidden = !improveView() || !!curRender() || !!S.rendering || S.analyzing || !designSig(); // ничего не выбрано (0 ₸) — рисовать нечего
}
function setDesign(ch) {
  dropToast();
  const d = design(), added = S.inp.haveDesign?.wallAdd === S.inp.condition + S.inp.room;
  if (added) d.wallAdd = S.inp.condition + S.inp.room;
  if (ch.wall) d.wall = ch.wall;
  if (ch.light) d.light = ch.light;
  if (ch.add) {
    if (d.add.includes(ch.add)) d.add = d.add.filter((k) => k !== ch.add);
    else if (d.add.length >= 3) { toast(t().addMax); return; }
    else d.add = [...d.add, ch.add];
  }
  const wasView = S.inp.haveView;
  S.inp.haveDesign = d;
  S.inp.haveView = "improve";
  if (wasView === "full" && S.inp.style === "neoclassic" && S.prices) recalc(); // как в setView: в «Улучшении» молдингов нет
  // выбрали цвет стен — значит стены перекрашиваем: смета это учитывает (обои и плитку санузла не трогаем)
  if (ch.wall && ch.wall !== "auto" && S.inp.room !== "bathroom") {
    const sc = { ...defaultScope(S.inp), ...(S.inp.scope || {}) };
    if (!sc.walls) { d.wallAdd = S.inp.condition + S.inp.room; S.inp.scope = { ...sc, walls: true }; buildScope(); syncForm(); recalc(); }
  }
  if (ch.wall === "auto" && added) { delete d.wallAdd; S.inp.scope = { ...defaultScope(S.inp), ...(S.inp.scope || {}), walls: false }; buildScope(); syncForm(); recalc(); }
  save();
  if (curRender()) showAfter(curRender()); // этот вариант уже рисовали — показываем бесплатно
  else if (S.photo) { showNone(); if (drawingNow()) busy("rendering"); } // не нарисован — чужую картинку не выдаём за эту: прежняя — с пометкой; рисуется — плашка
  renderHave();
  renderAsk(); // карточка «Нарисую так» сразу показывает новый выбор (цвет, вещи, свет)
}
// картинка «улучшения» зависит от галочек сметы: сменили работы — старую картинку не выдаём за новую
function syncShown() {
  renderAsk();
  if (!S.photo || S.analyzing) return;
  const want = curRender(), single = $("#compare").classList.contains("single");
  if (want && (single || $("#imgAfter").dataset.src !== want || $("#compare").classList.contains("stale"))) showAfter(want);
  else if (!want && (!$("#compare").classList.contains("stale") || $("#imgAfter").dataset.src !== staleRender())) showNone();
}
// картинка «улучшения» того же стиля, но под прежние галочки сметы: её не прячем (человек думал, что фото пропало, 14.12),
// а показываем с пометкой «по прежней смете» и кнопкой «Нарисовать этот вариант»
const noWorks = (k) => k.replace(/[:|]?w=[^|]*$/, "");
// и под прежний дизайн (цвет стен, вещи, свет): клик по цвету не стирает нарисованное, 14.12 круг 28
const kHead = (k) => k.split(":").slice(0, 3).join(":");
function staleInfo() {
  if (!improveView()) {
    const cur = renderKey(), base = `${S.style}:${S.inp.room}`; let same = null;
    for (const [k, v] of Object.entries(S.renders)) if (k !== cur && (k === base || k.startsWith(base + ":f="))) same = v;
    return same ? { src: same, design: false } : null;
  }
  const cur = renderKey(), base = noWorks(cur), head = kHead(cur);
  let same = null, other = null;
  for (const [k, v] of Object.entries(S.renders)) { if (k === cur || kHead(k) !== head) continue; if (noWorks(k) === base) same = v; else other = v; } // последняя по времени
  return same ? { src: same, design: false } : other ? { src: other, design: true } : null;
}
function staleRender() { return staleInfo()?.src || ""; }
function showNone() {
  const old = staleRender();
  if (!old) return singleView();
  showAfter(old);
  $("#compare").classList.add("stale"); $("#compare .tag-r").textContent = staleInfo()?.design ? t().afterStaleDesign : t().afterStale;
  $("#zoomBtn").hidden = true; if ($("#retry")) $("#retry").hidden = true; renderSpotsBtn(); renderVideoBtn();
  if ($("#hdGo")) $("#hdGo").hidden = !!S.rendering || S.analyzing || !designSig();
}
function showCur() {
  if (!S.photo) return;
  if (curRender()) showAfter(curRender()); else showNone();
}
// рисуется ровно то, что сейчас выбрано (стиль, комната, вид) — второй раз не предлагаем
const drawingNow = () => (S.rendering && S.renderGen === S.gen && S.renderingKey === renderKey()) || (!!S.waitKey && S.waitGen === S.gen && S.waitKey === renderKey());
function setView(v) {
  if (!S.inp.have) return;
  const was = S.inp.haveView;
  S.inp.haveView = v === "full" ? "full" : "improve";
  if (was !== S.inp.haveView && S.inp.style === "neoclassic" && S.prices) recalc(); // молдинги неоклассики рисуются только «с нуля» — и в смете только там
  renderView(); renderDesign(); save();
  if (!S.photo) return;
  if (curRender()) { dropToast(); S.ask = null; showAfter(curRender()); renderAsk(); return; }
  showNone();
  if (drawingNow()) { dropToast(); S.pending = null; S.ask = null; busy("rendering"); renderAsk(); return; }
  render(S.style); // карточка «Нарисую так»
}
function setHave(on) {
  S.inp.have = !!on;
  if (on) {
    S.inp.haveView = "improve";
    // «голые стены / старый ремонт» с ремонтом не вяжутся — начинаем с «почти новое», материалы оставляем
    if (["bare", "needs_full"].includes(S.inp.condition)) applyVariant(S.inp.haveWas === "cosmetic" ? "cosmetic" : "improve");
    track("have_on");
  } else if (["good", "needs_cosmetic"].includes(S.inp.condition)) applyVariant("full");
  buildScope(); syncForm(); recalc();
  if (S.photo) {
    if (curRender()) { dropToast(); showAfter(curRender()); }
    else { singleView(); render(S.style); }
  }
}

// названия и единицы строк сметы на языке интерфейса (в базе цен они по-русски и длинные)
const matName = (m) => { const nm = t().mat[m.id] || m.name, nt = m.note ? t().notes[m.note] || m.note : ""; return nt && !nm.toLowerCase().includes(nt.toLowerCase()) ? `${nm} (${nt})` : nm; };
const workName = (w) => t().work[w.id] || w.name;
const unitText = (u) => t().units[u] || u;
const matUnit = (m) => (m.packWord ? `${unitText(m.packWord)} ${m.packLabel}` : unitText(m.unit || ""));

function renderDetails() {
  if (!S.results) return; // цены ещё грузятся (медленная сеть)
  const L = t(), r = S.results[S.tier];
  // в присланной смете цену ставил не человек, а тот, кто прислал (мастер)
  const ownLbl = (id, pt = S.tier) => { const k = `${id}@${pt}`; const lp = S.linkPrices?.[k], sent = S.ownLink ? false : S.shared && !S.linkPrices ? true : lp != null && [].concat(lp).includes(S.inp.prices?.[k]); return sent ? ((S.shared ? S.sharedBrand && !S.example : S.linkMaster) ? L.ownPriceMaster : L.ownPriceSent) : L.ownPrice; }; // получатель сам поправил — «ваша цена» (круг 50)
  const mat = r.materials.map((m) => `<li><span>${esc(matName(m))}<br>
      ${/^https:\/\//.test(m.url || "") ? `<a href="${esc(m.url)}" target="_blank" rel="noopener nofollow">${esc(m.product || "")} ↗</a>` : `<span class="q">${esc(m.product || "")}</span>`}
      ${m.custom ? "" : `<span class="badge ${m.verified ? "" : "est"}">${m.verified ? L.inStore : L.estimated}</span>`}
      <br><span class="q">${fmtNum(m.qty)} ${esc(matUnit(m))} × <button type="button" class="own-btn" data-own="${m.id}" data-pt="${m.pt}" aria-label="${esc(L.ownEdit)}: ${esc(matName(m))}, ${fmt(m.price)}">${fmt(m.price)}</button>${m.custom ? ` <span class="badge own">${ownLbl(m.id, m.pt)}</span><button type="button" class="own-reset" data-reset="${m.id}" data-pt="${m.pt}">${L.ownReset}</button>` : ""}</span></span><span class="s">${fmt(m.sum)}</span></li>`).join("");
  const lab = r.labor.map((w) => `<li><span>${esc(workName(w))}<br><span class="q">${fmtNum(w.qty)} ${esc(unitText(w.unit || ""))} × ${w.ownable
      ? `<button type="button" class="own-btn" data-own="${w.id}" aria-label="${esc(L.ownEdit)}: ${esc(workName(w))}, ${fmt(w.rate)}">${fmt(w.rate)}</button>${w.custom ? ` <span class="badge own">${ownLbl(w.id)}</span><button type="button" class="own-reset" data-reset="${w.id}">${L.ownReset}</button>` : ""}`
      : fmt(w.rate)}</span></span><span class="s">${fmt(w.sum)}</span></li>`).join("");
  const ex = r.extras.map((e) => `<li><span>${(e.id === "reserve" ? L.reserveName(e.pct ?? 10) : L.extrasNames[e.id])}</span><span class="s">${fmt(e.sum)}</span></li>`).join("");
  $("#details").innerHTML = `
    <h3><span>${L.materials}${r.laborOnly ? ` — ${L.laborOnlyNote}` : ""}</span><span>${r.laborOnly ? "" : fmt(r.matSum)}</span></h3><ul class="lines${r.laborOnly ? " ref" : ""}">${mat}</ul>
    <h3><span>${L.labor}</span><span>${fmt(r.laborSum)}</span></h3><ul class="lines">${lab}</ul>
    ${r.extras.length ? `<h3><span>${L.extras}</span></h3><ul class="lines">${ex}</ul>` : ""}
    <div class="grand"><span>${L.total} · ${L.tiers[S.tier]}</span><span>${fmt(r.total)}</span></div>
    <p class="muted small round-note">${L.roundNote}</p>
    <button type="button" class="chip-btn csv-btn" id="csvEstimate">${L.csvBtn}</button>`;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- фото ----------
// средняя яркость по уменьшенной копии; маленькое — короткая сторона меньше 480 px
// скриншот фото из галереи: сплошные тёмные (или чисто-белые) полосы по краям со строкой статуса — срезаем, иначе нейросеть видит «экран», а картинка выходит с полосами
function trimBars(bmp) {
  const W = bmp.width, H = bmp.height, all = { x: 0, y: 0, w: W, h: H };
  try {
    const k = Math.min(1, 240 / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(bmp, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, lum = (i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    // линия — полоса, если почти вся тёмная (< 24) или почти вся чисто-белая (> 248)
    const bar = (n, len, at) => { let dk = 0, wh = 0; for (let j = 0; j < len; j++) { const v = lum(at(j)); if (v < 14) dk++; else if (v > 250) wh++; } return dk >= len * 0.97 ? 1 : wh >= len * 0.99 ? 2 : 0; };
    const edge = (n, len, at) => { // с края: последняя линия полосы; строки текста (часы, «Галерея») внутри полосы пропускаем
      let last = -1, run = 0, kind = 0;
      for (let i = 0; i < n * 0.45; i++) { const b = bar(i, len, (j) => at(i, j)); if (b && (!kind || b === kind)) { kind = b; last = i; run = 0; } else if (++run > Math.max(2, n * 0.04)) break; }
      return last >= n * 0.03 ? last + 1 : 0;
    };
    const top = edge(h, w, (i, j) => (i * w + j) * 4), bot = edge(h, w, (i, j) => ((h - 1 - i) * w + j) * 4);
    const lft = edge(w, h, (i, j) => (j * w + i) * 4), rgt = edge(w, h, (i, j) => (j * w + (w - 1 - i)) * 4);
    // полосы бывают парой (фото по центру экрана): одна полоса с края — это потолок или тёмный угол, не трогаем
    const ty = top && bot, tx = lft && rgt;
    const y0 = ty ? Math.round(top / k) : 0, y1 = ty ? H - Math.round(bot / k) : H, x0 = tx ? Math.round(lft / k) : 0, x1 = tx ? W - Math.round(rgt / k) : W;
    if (y1 - y0 < H * 0.2 || x1 - x0 < W * 0.2) return all; // осталось слишком мало — это не полосы, а само фото
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  } catch { return all; }
}
// качество фото: тёмное и засвеченное по яркости вернее модели (она на тёмном говорит «часть комнаты»), мелкое — только если модель ничего не нашла
function photoQOf(m) {
  const L = S.photoLocal || "";
  if (L === "dark" || L === "bright") return L;
  return m && m !== "ok" ? m : L || "ok";
}
function photoWarn(c, sw, sh, pick) {
  try {
    const m = document.createElement("canvas"); m.width = m.height = 24;
    const x = m.getContext("2d"); x.drawImage(c, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data, L = [];
    for (let i = 0; i < d.length; i += 4) L.push(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    const avg = L.reduce((a, b) => a + b, 0) / L.length, sd = Math.sqrt(L.reduce((a, b) => a + (b - avg) ** 2, 0) / L.length);
    // пороги — по 50 фото (17.12): самое тёмное нормальное — 65, самое светлое — 190 при контрасте 33; засвеченное — 198 при 14
    const q = avg < 40 ? "dark" : avg > 185 && sd < 22 ? "bright" : Math.max(sw, sh) < 480 ? "small" : "";
    if (q === "dark") setTimeout(() => { if (pick === S.pick) toast(t().photoDark); }, 1200);
    else if (q === "small") setTimeout(() => { if (pick === S.pick) toast(t().photoSmall); }, 1200);
    return q;
  } catch { return ""; }
}

// тёмное фото: растягиваем яркость (светлые 1 % → почти белое) и чуть поднимаем тени; цвета не меняем
function brighten(c) {
  try {
    const x = c.getContext("2d"), im = x.getImageData(0, 0, c.width, c.height), d = im.data, hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 16) hist[Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])]++;
    let n = 0, tot = d.length / 16, p99 = 255; for (let v = 255; v >= 0; v--) { n += hist[v]; if (n >= tot * 0.01) { p99 = v; break; } }
    const gain = Math.min(5, 235 / Math.max(20, p99)); if (gain < 1.2) return;
    const lut = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) lut[v] = 255 * Math.pow(Math.min(1, (v * gain) / 255), 0.85);
    for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
    x.putImageData(im, 0, 0);
  } catch {}
}
// 24.12: пока большое фото открывалось (2 с на слабом телефоне), на экране ничего не менялось — казалось, что не загрузилось, и его выбирали ещё раз
async function loadPhoto(file, o) {
  if (!file) return;
  const my = (loadPhoto.n = (loadPhoto.n || 0) + 1), up = $("#uploadT"), say = t().opening, busyOn = !file.type || /^image\//.test(file.type);
  if (busyOn) { up.textContent = say; document.body.classList.add("opening"); toast(say, { ms: 60000 }); }
  const off = () => { if (my !== loadPhoto.n) return; up.textContent = t().upload; document.body.classList.remove("opening"); if (!toastEl().hidden && toast.last?.s === say) dropToast(); };
  loadPhoto.off = off;
  try { return await openPhoto(file, o); } finally { off(); pickEnd(); }
}
function pickEnd() { try { sessionStorage.removeItem(PICK_KEY); } catch {} }
// телефону не хватило памяти, и пока была открыта камера, он выгрузил страницу: она открывалась заново без фото и молчала — «не грузится с первого раза» (круг 60)
function pickLost() {
  let at = 0; try { at = +sessionStorage.getItem(PICK_KEY) || 0; } catch {}
  pickEnd();
  if (!at || Date.now() - at > 15 * 60e3 || S.analyzing || document.body.classList.contains("opening")) return;
  track("photo_lost");
  toast(t().pickLost, { label: t().pickAgain, ms: 20000, fn: () => { if ($("#work").hidden) $("#file").click(); else if (newPhotoOk()) $("#file2").click(); } });
}
// фото из облака (Google Фото, iCloud) в первый миг не читается, а во второй раз открывается: читаем целиком и пробуем до трёх раз
async function photoBytes(file, pick) {
  for (let i = 0; i < 3; i++) {
    try { const ab = await file.arrayBuffer(); if (ab.byteLength) return new Blob([ab], { type: file.type }); } catch {}
    if (i === 2 || pick !== S.pick) break;
    await new Promise((r) => setTimeout(r, 400 * (i + 1)));
  }
  return file;
}
async function openPhoto(file, { next = false } = {}) {
  if (!file) return;
  if (file.type && !/^image\//.test(file.type)) return toast(t().tooBig); // до S.pick: не картинка не отменяет фото, которое уже открывается (круг 54)
  const pick = (S.pick = (S.pick || 0) + 1), name = file.name || "", ftype = file.type || "";
  file = await photoBytes(file, pick);
  if (pick !== S.pick) return;
  let bmp;
  // r45 №7: фото 48–108 Мп целиком в памяти — 190–430 МБ, на телефоне с 2 ГБ вкладку выгружает. Сначала узнаём размер
  // (Image без отрисовки не раскладывает пиксели), потом раскладываем сразу уменьшенным до 2048 по длинной стороне.
  // Задаём одну сторону — вторая по пропорции, так что поворот по EXIF картинку не исказит
  const BIG = 2048, dim = await new Promise((ok) => { const im = new Image(), u = URL.createObjectURL(file); const end = (v) => { URL.revokeObjectURL(u); ok(v); }; im.onload = () => end([im.naturalWidth, im.naturalHeight]); im.onerror = () => end(null); im.src = u; });
  if (dim && Math.max(dim[0], dim[1]) > BIG) {
    try { bmp = await createImageBitmap(file, { imageOrientation: "from-image", resizeQuality: "high", ...(dim[0] >= dim[1] ? { resizeWidth: BIG } : { resizeHeight: BIG }) }); } catch {}
  }
  // недокачанный JPEG браузер «открывает», но не рисует ни точки: вместо фото был белый лист, и картинка уходила на него (круг 58)
  const blank = (im) => { try { const c = document.createElement("canvas"); c.width = c.height = 16; const x = c.getContext("2d"); x.drawImage(im, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return false; return true; } catch { return false; } };
  if (!bmp) try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch {}
  if (!bmp || blank(bmp)) {
    const viaImg = async () => { const im = new Image(), u = URL.createObjectURL(file); try { await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = u; }); try { await im.decode?.(); } catch {} if (blank(im) || blank(im)) throw 0; return im; } finally { URL.revokeObjectURL(u); } }; // Safari рисует битое только в первый раз — смотрим после decode и дважды; адрес держим, пока не раскодировали (24.12)
    bmp = null;
    for (let i = 0; i < 2 && !bmp; i++) { if (i) await new Promise((r) => setTimeout(r, 600)); try { bmp = await viaImg(); } catch {} } // телефон после камеры занят памятью: второй раз то же фото открывается
    if (pick !== S.pick) return;
    if (!bmp) return toast(/hei[cf]/i.test(ftype + " " + name) ? t().heic : t().tooBig);
  }
  // длинная сторона 1024, кратно 16 — под модель
  const tb = trimBars(bmp), MAXR = 3, bw = tb.w, bh = tb.h;
  const sw = Math.min(bw, Math.round(bh * MAXR)), sh = Math.min(bh, Math.round(bw * MAXR)), sx = tb.x + (bw - sw) / 2, sy = tb.y + (bh - sh) / 2;
  const k = 1024 / Math.max(sw, sh);
  const w = Math.max(16, Math.round((sw * k) / 16) * 16), h = Math.max(16, Math.round((sh * k) / 16) * 16);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const cx = c.getContext("2d"); cx.imageSmoothingQuality = "high"; // фото с телефона 4000 px → 1024: без этого мелкие линии (рамы, плинтус) рвутся, модель видит хуже
  cx.fillStyle = "#fff"; cx.fillRect(0, 0, w, h); // PNG с прозрачностью: иначе JPEG даст чёрный фон и «фото тёмное»
  cx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
  bmp.close?.();
  const localQ = photoWarn(c, sw, sh, pick);
  if (localQ === "dark") brighten(c);
  const blob = await toJpeg(c, 0.88);
  if (pick !== S.pick) return; // пока раскодировали, выбрали другое фото
  if (!blob) return toast(t().tooBig);
  lastOrphan(); // на главной после «Начать заново»/логотипа/«Назад», а картинка прошлого расчёта ещё рисовалась — дадим её сохранить (r41 №3)
  if (!S.photo) lastPics();
  try { localStorage.removeItem(SAVE_KEY); sessionStorage.removeItem(SAVE_KEY); } catch {}
  prevLoad(); // пришли с главной: плашки прошлых фото ещё в памяти вкладки — не стираем (круг 57)
  if (prevList.length) { for (const p of prevList) p.n = ""; prevKeep(); showPrevPic(); } // «прежний вариант» — теперь картинка прежнего фото
  for (const [k, v] of Object.entries(S.renders)) if (v && v !== curRender() && !(S.okPics || []).includes(v)) showPrevPic(v, "", { room: k.split(":")[1], style: k.split(":")[0] }); // пришла, пока выбирали файл: про неё не спрашивали
  if (curRender()) showPrevPic(curRender()); // картинку прошлого фото (может, купленную) можно сохранить
  // размеры, введённые рулеткой без фото, не затираем оценкой ИИ; комнату квартиры, которую правили, фото заменяет, а не добавляет вторую
  flushSaves();
  S.handKeep = !next && S.manualMode && S.handDims ? { width: S.inp.width, length: S.inp.length, height: S.inp.height } : null; S.handDims = false; S.nextPhoto = next;
  const wasFlat = next ? null : S.flatEdit; // «Сфотографировать следующую комнату» — это новая комната, а не замена той, что правили (круг 49)
  const keepHave = !next && !!S.inp.have; // уже в режиме «ремонт есть» — новое фото, скорее всего, той же комнаты
  setPhoto({ blob, w, h });
  // новое фото: старые картинки и очередь рендера больше не относятся к нему
  fb2Hide(); orphanGo(); S.gen++; S.cityHand = false; S.resumeKey = null; S.peekWhy = null; S.autoAgain = null; S.busyTry = 0; S.renders = {}; S.layout = ""; S.issues = []; S.grade = null; S.photoQ = ""; S.photoLocal = localQ || ""; S.ask = null; S.badKey = null; S.notRoomMsg = false; S.askAny = false; S.roomOk = false; S.dimsGuess = false; S.gradeSkip = false; S.pending = null; S.noAI = false; S.manual = false; S.roomId = null; S.flatSync = null; S.flatAsk = false;
  if (wasFlat && S.flat.some((f) => f.id === wasFlat)) S.roomId = wasFlat; else S.saveId = null; S.recOff = null; // фото поверх комнаты квартиры — запись, отметки и дата остаются (круг 51)
  S.haveNow = !!S.haveIntent && Date.now() - S.haveIntent < 3 * 60e3; S.haveIntent = 0;
  S.inp.have = S.haveNow || keepHave; S.inp.haveView = "improve"; S.inp.haveDesign = null; S.inp.havePick = null; S.inp.haveImp = null; S.inp.haveCos = null; S.inp.haveFull = null; S.inp.haveScreed = null; S.inp.haveWas = null; // дизайн и выбор прошлого фото к новому не относятся
  if (S.haveNow) S.haveTab = "improve";
  renderGrade(); renderView(); if (S.results) renderHave(); // пока идёт анализ, переключатель и варианты не показывают выбор прошлого фото
  resetRoomExtras();
  track("photo"); loadPhoto.off?.(); pickEnd();
  await runAnalyze();
}
// анализ фото → смета → первая картинка. Повтор — после обрыва сети или F5 посреди анализа
async function runAnalyze() {
  if (!S.photo) return;
  $("#issues").hidden = true;
  busy("analyzing");
  const gen = S.gen;
  // пока идёт анализ, выбор стиля только запоминается: рендер до анализа ушёл бы с неверной комнатой и потратил лимит
  S.analyzing = true; S.anNet = false;
  S.pickNew = true; // человек сам выбрал фото: это новая смета, даже если такую же он недавно удалил — раньше она молча не попадала в «Мои сметы» (круг 67)
  // фото пишем сразу: F5 посреди анализа не должна терять его (после перезагрузки анализ повторится)
  { const ph = S.photo; (ph.data ? Promise.resolve(ph.data) : blobToData(ph.blob)).then((dt) => { ph.data ||= dt; if (S.photo === ph && S.analyzing) try { localStorage.setItem(SAVE_KEY, lsJSON({ v: 1, kv: 26, at: Date.now(), photo: dt, w: ph.w, h: ph.h, inp: S.inp, tier: S.tier, style: S.style, anPending: true, roomId: S.roomId, saveId: S.saveId || null, an: { hk: S.handKeep || null, have: !!S.haveNow, next: !!S.nextPhoto } })); } catch {} }).catch(() => {}); } // an: размеры рулеткой, «ремонт есть» и комната квартиры после F5 терялись (круг 51)
  // форму на время анализа выключаем: ответ модели перезаписал бы то, что человек успел ввести сам
  setFormWait(true);
  await analyze();
  if (gen !== S.gen) return; // пока смотрели, человек выбрал другое фото (у него свой анализ)
  S.analyzing = false;
  setFormWait(false);
  S.guess = S.manual || S.notRoom ? rawKey(S.inp) : null; S.rawNew = rawKey(S.inp); // сразу, а не при записи: правку в первые 1,5 с принимали за ответ ИИ, и то же фото её затирало (круг 59)
  recalc();
  track("estimate");
  save();
  // нет связи — не сбой ИИ: даём повторить (тост + постоянная кнопка в #issues; связь вернулась и размеры не трогали — повторим сами)
  if (S.anNet) { S.anNetInp = JSON.stringify(S.inp); renderAsk(true); showIssues(); if ($("#askDraw").hidden) toast(t().anNoNet, { label: t().anRetry, ms: 20000, fn: retryAnalyze }); } // круг 45: карточка «Нет интернета» видна — тост не дублирует
  if (S.manual || S.notRoom) { const m = S.manual && !S.notRoom && !S.anNet; S.notRoom = false; busy(null); setHint(); if (m) renderAsk(true); return; }
  render(S.style);
}

function setFormWait(on) {
  for (const sel of ["#check", "#budget", ".actions", ".actions-more", "#have", "#viewSeg"]) { const el = $(sel); if (el) { el.inert = on; el.classList.toggle("wait", on); } }
  updateDock();
}

// на главной есть «Вернуться к расчёту», а в нём фото и картинки: новая смета его затрёт — спрашиваем
// нарисованные картинки при новом фото пропадают (могли быть купленные) — спрашиваем, как у «Начать заново»
function newPhotoOk() { S.okPics = Object.values(S.renders || {}); return !S.photo || !Object.values(S.renders || {}).some(Boolean) || confirm(t().newPhotoConfirm); }
function keepLast() {
  const lb = $("#lastBack"); let ph = false;
  try { ph = !!JSON.parse(localStorage.getItem(SAVE_KEY) || "null")?.photo; } catch {}
  if (S.photo || !lb || lb.hidden || !ph) return true;
  if (!confirm(t().lastDrop)) return false;
  lastOrphan(); orphanGo(); // недорисованную картинку прошлого расчёта всё равно отдаём плашкой (r41 №3)
  lb.hidden = true; return true;
}
// ушли на главную и взяли новое фото: нарисованные (может, купленные) картинки прошлого расчёта стирались без вопроса — оставляем плашками, как у «Другое фото» (круг 57)
function lastPics() {
  let d = null; try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || "null"); } catch {}
  if (!d?.photo || !d.renders || typeof d.renders !== "object") return;
  const cur = d.style + ":" + d.inp?.room, a = Object.entries(d.renders).filter(([, v]) => typeof v === "string" && /^data:image\//.test(v)).sort(([x], [y]) => x.startsWith(cur) - y.startsWith(cur)); // последняя открытая — сверху
  S.fullSig = {};
  for (const [k, v] of a) { if (typeof d.full?.[k] === "string") S.fullSig[k] = { of: spotSig(v), sig: d.full[k] }; showPrevPic(v, "", { room: k.split(":")[1], style: k.split(":")[0] }); }
}
function setPhoto(p, restored = false) {
  flushSaves();
  if ($("#qlHint")) $("#qlHint").hidden = true; // подсказка про размеры по умолчанию — только для сметы без фото
  // своё фото — уходим из режима «смета по ссылке»
  // клиент открыл смету мастера и сфоткал свою комнату — мастер остаётся (как по ссылке ?m=), иначе «Написать мастеру» терял номер
  if (S.shared && !S.ownLink && !S.example && S.sharedBrand && !S.brand) { S.via = { ...S.sharedBrand }; try { localStorage.setItem(VIA_KEY, lsJSON({ ...S.via, at: Date.now() })); } catch {} }
  if (S.shared) { S.shared = false; history.replaceState(null, "", location.pathname); if (!S.ownLink) { delete S.inp.prices; delete S.inp.laborOnly; delete S.inp.reserve;
    // r45 logic №5: своё фото после чужой ссылки — свой город (выбранный в списке, иначе по адресу), а не город ссылки
    let c = null; try { c = localStorage.getItem(CITY_KEY); } catch {}
    if (CITY[c]) S.inp.city = c; else if (S.geoCity) S.inp.city = S.geoCity;
    if ($("#citySel")) $("#citySel").value = cityId(S.inp.city); cityPickRender(); } }
  if (!restored) { delete S.inp.whitebox; delete S.inp.wbWas; } // «предчистовая» из ЖК — не про эту комнату; после F5 / «Вернуться к расчёту» — та же комната, флаг из анализа держим (r45 logic №1)
  S.manualMode = false; S.flatEdit = null; S.sharedStart = null; S.sharedNoStart = false; S.openPlan = false; dropToast(); // дата из чужой ссылки с планом к своему фото не относится
  $(".visual").classList.remove("no-photo");
  setHint();
  if (S.photo?.url) URL.revokeObjectURL(S.photo.url);
  S.photo = { ...p, url: URL.createObjectURL(p.blob) }; S.photoSig = "";
  { const ph = S.photo; ph.blob.arrayBuffer().then((b) => crypto.subtle.digest("SHA-256", b)).then((h) => { if (S.photo === ph) S.photoSig = [...new Uint8Array(h)].slice(0, 8).map((x) => x.toString(16).padStart(2, "0")).join(""); }).catch(() => {}); }
  // фото для сохранения кодируем сразу: закроют вкладку в первую секунду — запись успеет без ожидания
  { const ph = S.photo; if (!ph.data) blobToData(ph.blob).then((d) => { ph.data ||= d; }).catch(() => {}); }
  const hadFocus = $("#hero").contains(document.activeElement) || document.activeElement === document.body;
  $("#hero").hidden = true; $("#work").hidden = false;
  if (hadFocus) { const c = $("#compare"); c.tabIndex = -1; c.setAttribute("aria-label", t().aria.photoBefore || ""); c.focus({ preventScroll: true }); }
  window.scrollTo({ top: 0 });
  $("#imgBefore").src = S.photo.url;
  $("#imgAfter").removeAttribute("src"); delete $("#imgAfter").dataset.src; clearMarked(); lite.clear(); S.video = null;
  if ($("#videoBtn")) $("#videoBtn").hidden = true;
  singleView();
  refreshCredits();
}

async function analyze() {
  const fd = new FormData(); fd.append("photo", S.photo.blob, "room.jpg");
  fd.append("lang", (S.anLang = S.lang)); // дефекты на фото — на языке интерфейса
  const gen = S.gen;
  try {
    if (SRC0) fd.append("src", SRC0);
    fd.append("device", deviceId()); // с купленными картинками лимит анализов по устройству, а не по IP
    let r; const t0 = Date.now(), late = () => Date.now() - t0 > 20000; // долго думал и сорвался — сами не повторяем: ждать пришлось бы почти 3 минуты (круг 59)
    for (let i = 0; ; i++) { // связь моргнула или сервер ответил сбоем — один раз повторяем сами (24.12)
      try { r = await fetch(API + "/api/analyze", { method: "POST", body: fd, headers: admH(), signal: AbortSignal.timeout?.(90000) }); if (r.status < 500 || i || late()) break; }
      catch (e) { if (i || late() || e?.name !== "TypeError" || !navigator.onLine) throw e; }
      await new Promise((ok) => setTimeout(ok, 1500));
      if (gen !== S.gen) return;
    }
    if (r.status === 429) { const lim = (await r.json().catch(() => null)) || {}, why = lim.error; if (gen === S.gen && why === "busy") toast(t().anBusy); else if (gen === S.gen && (why === "limit" || why === "limit_all")) { S.anLimit = true; toast(why === "limit" ? (lim.why === "device" ? t().anLimitDev : t().anLimit) : t().anLimitAll, { ms: 9000 }); } throw new Error("limit"); }
    const a = await r.json().catch(() => null);
    if (gen !== S.gen) return;
    if (r.status === 503 && a?.error === "storage") toast(t().svcDown, { ms: 12000 }); // r44 №2: сбой хранилища — не «лимит до 05:00»
    if (!r.ok || !a || a.error || typeof a.is_room !== "boolean") throw new Error(a?.error || "http_" + r.status);
    const prevRoom = S.inp.room; S.condHand = false; // r44 №15: режим «ремонт есть» с прошлого фото — только для той же комнаты
    Object.assign(S.inp, { room: a.room, condition: gradeCond(cleanGrade(a.grade, a.room), a.condition, a.is_room && !/^(dark|bright|blurry|partial|small)$/.test(photoQOf(a.photo))), width: a.width, length: a.length, height: a.height, windows: a.windows, doors: a.doors, wallsNow: a.walls_now || "", floorNow: a.floor_now || "" });
    if (photoQOf(a.photo) === "bright" && S.inp.condition === "bare") S.inp.condition = "needs_full"; // засвеченный кадр: белое пятно — не «голые стены», смета вырастала на миллионы (круг 51)
    { const hk = S.handKeep; S.handKeep = null; const ai = { width: S.inp.width, length: S.inp.length, height: S.inp.height };
      if (hk && (hk.width !== ai.width || hk.length !== ai.length || hk.height !== ai.height)) { Object.assign(S.inp, hk); setTimeout(() => { if (gen === S.gen) toast(t().handKept(dn(ai.width), dn(ai.length)), { label: t().handTakeAi, ms: 12000, fn: () => { if (gen !== S.gen) return; Object.assign(S.inp, ai); syncForm(); recalc(); save(); } }); }, 400); } }
    // человек сам сказал «ремонт уже есть» — «голые стены / старый ремонт» от модели не перебивают его; модель увидела почти новое — режим включаем сами
    if (S.haveNow && !["good", "needs_cosmetic"].includes(S.inp.condition)) S.inp.condition = "good";
    if (!S.haveNow && S.inp.have && (!["good", "needs_cosmetic"].includes(S.inp.condition) || (S.inp.condition !== "good" && a.room !== prevRoom))) S.inp.have = false;
    if (!S.haveNow && S.inp.condition === "good" && !S.inp.have) { S.inp.have = true; S.inp.haveView = "improve"; S.haveTab = "improve"; track("have_on"); }
    { const q = photoQOf(a.photo); S.grade = a.is_room && !/^(dark|bright|blurry|partial|small)$/.test(q) ? cleanGrade(a.grade, S.inp.room) : null; }
    S.issues = /^(dark|bright)$/.test(photoQOf(a.photo)) ? [] : (Array.isArray(a.issues) ? a.issues : []).filter((x) => typeof x === "string" && x.trim() && !EMPTY_TXT.test(x)); // до gradeTop: дефекты на фото — не «ничего не нужно» (r44 №9)
    S.issuesLang = S.anLang; S.dimsGuess = !!a.dims_guess; // размеры по фото не определились — скажем (r44 №12)
    S.gradeSkip = !S.grade && a.is_room && !!a.grade && Object.values(a.grade).some((v) => v?.r); // оценку по тёмному/обрезанному кадру не показываем — скажем почему (r44 №2)
    S.inp.scope = haveFill(defaultScope(S.inp));
    { const w = gradeWeak(); if (w.length && ["good", "needs_cosmetic"].includes(S.inp.condition)) S.inp.scope = weakScope(w); }
    // «Отличный ремонт — делать ничего не нужно»: галочки не отмечены, смета 0 и подсказка «хотите освежить — отметьте» (круг 48: было 148 000 ₸ и «Перекрасить стены»)
    if (gradeTop()) for (const k of SCOPES) S.inp.scope[k] = false;
    if (hallInFlat()) S.inp.scope.doors = false; // новое фото прихожей квартиры: её двери уже в комнатах (круг 54: +228 000 ₸)
    if (a.no_door) S.inp.scope.doors = false; // балкон, лоджия: межкомнатной двери нет (круг 48)
    // предчистовая по фото: «голые стены», а стены на 3+ — они уже оштукатурены: как white box ЖК, без штукатурки по маякам; пол на 3+ — и без стяжки (круг 48)
    if (S.inp.condition === "bare" && S.grade?.walls?.r >= 3) { S.inp.whitebox = true; if (S.grade.floor?.r >= 3) S.inp.scope.screed = false; } else delete S.inp.whitebox;
    S.issues = /^(dark|bright)$/.test(photoQOf(a.photo)) ? [] : (Array.isArray(a.issues) ? a.issues : []).filter((x) => typeof x === "string" && x.trim() && !EMPTY_TXT.test(x));
    S.inp.style = S.style; // неоклассика: молдинги на стенах в смете — как на будущей картинке // по тёмному или засвеченному кадру «что видно» — догадка, не показываем
    S.photoQ = photoQOf(a.photo);
    S.layout = a.layout || "";
    S.notRoom = !a.is_room; S.notRoomMsg = S.notRoom;
    if (S.notRoom) toast(t().notRoom, { ms: 8000 });
    showIssues();
  } catch (e) {
    if (gen !== S.gen) return;
    S.anNet = /TypeError|TimeoutError|AbortError/.test(e?.name || "") || !navigator.onLine;
    // без анализа смета всё равно считается — по размерам, которые введёт человек
    S.inp.style = S.style; delete S.inp.wallsNow; delete S.inp.floorNow;
    if (S.nextPhoto && !S.haveNow) S.inp.condition = "needs_full"; // состояние прошлой комнаты к следующей не относится (круг 54)
    if (S.haveNow && !["good", "needs_cosmetic"].includes(S.inp.condition)) S.inp.condition = "good";
    S.inp.scope = haveFill(defaultScope(S.inp));
    if (hallInFlat()) S.inp.scope.doors = false;
    S.manual = true; S.roomOk = false; S.dimsGuess = false; S.gradeSkip = false;
    if (S.nextPhoto) Object.assign(S.inp, { width: 3.2, length: 4.2, height: 2.7, windows: 1, doors: 1 }), S.nextPhoto = false; // и только один раз: «Повторить» стирал уже введённое (круг 51); следующая комната без анализа: размеры прошлой к ней не относятся (круг 50)
    showIssues();
  }
  buildScope(); syncForm(); setHint();
}
function showIssues() {
  if (S.gradeFocus && S.grade && !S.manual) { S.gradeFocus = false; setTimeout(() => { const g = $("#gradeBox"); if (g && !g.hidden) { g.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); g.tabIndex = -1; g.focus({ preventScroll: true }); } }, 60); }
  else if (S.manual) S.gradeFocus = false;
  const el = $("#issues");
  if (!S.photo) { el.textContent = ""; el.hidden = true; return; } // дефекты и «размеры по фото» — только при своём фото: оставались под чужой сметой из «Моих смет» (круг 66)
  const net = netFail(); // r44 №2: анализ сорвался из-за сети — кнопка повтора стоит здесь, пока не повторили (тост на 20 с затирался и не переживал F5)
  el.textContent = S.notRoomMsg ? t().notRoom : S.manual ? (net ? t().anNoNet : t().manual) : [S.issues.length && (S.issuesLang || S.lang) === S.lang ? `${t().issues}: ${S.issues.join(" · ")}` : "", S.dimsGuess ? t().dimsGuess : "", S.gradeSkip ? t().gradeSkip : ""].filter(Boolean).join(". ");
  if (net && !$("#askDraw")?.hidden && $("#askDraw [data-a=\"retryAn\"]")) { el.textContent = ""; el.hidden = true; return; } // круг 45: повтор уже в карточке
  if (net) { const b = document.createElement("button"); b.type = "button"; b.className = "chip-btn an-retry"; b.textContent = t().anRetryBtn; b.addEventListener("click", retryAnalyze); el.append(" ", b); }
  el.hidden = !el.textContent;
}
const netFail = () => !!(S.anNet && S.manual && S.photo && !S.analyzing && !S.notRoomMsg);
function retryAnalyze() { if (!netFail()) return; if (!toastEl().hidden && toast.last?.s === t().anNoNet) dropToast();
  // r45 logic №6: пока не было сети, размеры ввели рулеткой — повтор их не затирает (как фото после ручной сметы: тост «оставили ваши», «взять ИИ»)
  { let was = null; try { was = JSON.parse(S.anNetInp || "null"); } catch {}
    if (was && ["width", "length", "height"].some((k) => was[k] !== S.inp[k])) S.handKeep = { width: S.inp.width, length: S.inp.length, height: S.inp.height }; }
  S.manual = false; S.anNetInp = null; runAnalyze(); }

// Картинка «после» зависит от стиля и типа комнаты (мебель) — ключ из обоих
const improveView = () => !!S.inp.have && S.inp.haveView !== "full";
// дизайн «улучшения»: цвет стен, до 3 вещей, свет — всё из списков (в промпт идут только ключи)
const WALLS = ["auto", "warm_white", "beige", "greige", "sage", "blue_grey", "terracotta", "graphite"];
const SWATCH = { warm_white: "#f3ede2", beige: "#dccab0", greige: "#bdb3a6", sage: "#a9b8a0", blue_grey: "#a7b6c2", terracotta: "#c98a6b", graphite: "linear-gradient(90deg,#3d4045 50%,#f3ede2 50%)" };
const ADD_BY_ROOM = {
  living: ["tv_stand", "sofa", "armchair", "shelves", "dresser", "rug", "plants", "floor_lamp", "curtains", "art", "mirror", "dining", "desk"],
  bedroom: ["nightstands", "dresser", "wardrobe", "tv_stand", "desk", "mirror", "armchair", "rug", "plants", "floor_lamp", "curtains", "art", "shelves"],
  kids: ["desk", "shelves", "wardrobe", "dresser", "rug", "curtains", "plants", "art", "floor_lamp"],
  office: ["desk", "shelves", "armchair", "sofa", "plants", "rug", "floor_lamp", "curtains", "art"],
  kitchen: ["dining", "shelves", "plants", "curtains", "art"],
  hallway: ["bench", "mirror", "wardrobe", "dresser", "shelves", "plants", "art", "rug"],
  bathroom: ["mirror", "shelves", "plants", "art", "rug"],
  other: ["shelves", "dresser", "armchair", "rug", "plants", "floor_lamp", "curtains", "art", "mirror"],
};
const SHOP_Q = { tv_stand: "тумба под телевизор", dresser: "комод", shelves: "стеллаж", wardrobe: "шкаф для одежды", desk: "письменный стол", mirror: "зеркало напольное", plants: "растение в горшке", rug: "ковер", curtains: "шторы", floor_lamp: "торшер", art: "картина на стену", nightstands: "прикроватная тумба", sofa: "диван", armchair: "кресло", dining: "обеденный стол со стульями", bench: "банкетка для прихожей" };
function design() {
  const d = S.inp.haveDesign || {}, ok = ADD_BY_ROOM[S.inp.room] || ADD_BY_ROOM.other;
  return { wall: WALLS.includes(d.wall) && S.inp.room !== "bathroom" && haveWorks().w.includes("walls") ? d.wall : "auto", add: (Array.isArray(d.add) ? d.add : []).filter((k) => ok.includes(k)).slice(0, 3), light: d.light === "evening" ? "evening" : "day" };
}
// «картинка = смета»: какие работы «Улучшить» отмечены в смете — их и рисуем (материалы — как выбраны)
function haveWorks() {
  const p = havePick(), sc = p === "improve" || p === "cosmetic" ? { ...defaultScope(S.inp), ...(S.inp.scope || {}) } : haveVariants().improve.scope || {}, w = HAVE_KEYS.filter((k) => sc[k]);
  return { w, wf: sc.wallFinish === "wallpaper" ? "wallpaper" : "paint", ct: sc.ceilingType === "paint" ? "paint" : "stretch", ft: sc.floorType === "tile" ? "tile" : "laminate" };
}
const worksSig = () => { const h = haveWorks(); return h.w.length ? "w=" + h.w.map((k) => k + (k === "walls" ? "-" + h.wf : k === "ceiling" ? "-" + h.ct : k === "floor" ? "-" + h.ft : "")).join("+") : ""; };
const designSig = () => { const d = design(); return [d.wall !== "auto" ? d.wall : "", [...d.add].sort().join("+"), d.light === "evening" ? "eve" : "", worksSig()].filter(Boolean).join("|"); };
// «С нуля»: что меняем и чем — из галочек сметы (раньше картинка их не знала: выбрал плитку — нарисовало ламинат, 15.12)
const FULL_K = ["floor", "walls", "ceiling", "doors", "apron"];
function fullScope() { return S.inp.have && havePick() !== "full" ? haveVariants().full.scope : { ...defaultScope(S.inp), ...(S.inp.scope || {}) }; }
function fullWorksOf(sc) {
  const bath = S.inp.room === "bathroom";
  return { w: FULL_K.filter((k) => sc[k] && (k !== "apron" || S.inp.room === "kitchen")), wf: sc.wallFinish === "wallpaper" ? "wallpaper" : "paint", ct: sc.ceilingType === "paint" ? "paint" : "stretch", ft: bath || sc.floorType === "tile" ? "tile" : "laminate" };
}
const fullWorks = () => fullWorksOf(fullScope());
const sigOf = (a) => a.w.map((k) => k + (k === "walls" ? "-" + a.wf : k === "ceiling" ? "-" + a.ct : k === "floor" ? "-" + a.ft : "")).join("+") || "none";
// умолчание — всегда «старый ремонт»: от нынешнего состояния картинка «освежить» (пол и стены) выдавалась за полный ремонт (круг 54)
const fullDef = (condition = "needs_full") => sigOf(fullWorksOf({ ...defaultScope({ ...S.inp, condition }), wallFinish: "paint", ceilingType: "stretch", floorType: "laminate" }));
const fullSig = () => { const cur = sigOf(fullWorks()); return cur === fullDef() ? "" : cur; };
const keyFor = (style, view) => `${style}:${S.inp.room}${view === "improve" ? ":i" + (designSig() ? ":" + designSig() : "") : fullSig() ? ":f=" + fullSig() : ""}`;
const renderKey = (style = S.style) => keyFor(style, improveView() ? "improve" : "full");
const curRender = () => S.renders[renderKey()];
// показываем только фото «до» (картинки для этого варианта нет) — и ролик собирать не из чего
function singleView() { if ($("#retry")) $("#retry").hidden = !curRender(); stopReveal(); $("#compare").classList.remove("stale"); $("#compare .tag-r").textContent = t().after; $("#compare").classList.add("single"); $("#zoomBtn").hidden = true; spotsOff(); renderSpotsBtn(); renderVideoBtn();
  const f = $("#fb2"); if (f && !f.hidden && !f.dataset.mark) { f.hidden = true; S.fb2Back = true; } } // спрашиваем «Как вам картинка?», только пока она на экране

// Один рендер за раз. Пока идёт — последний запрос ждёт в S.pending и запустится следом.
const DRAWN_KEY = "remont:drawn";
const drawnList = () => { try { const a = JSON.parse(localStorage.getItem(DRAWN_KEY) || "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string") : []; } catch { return []; } };
const drawnHas = (key) => !!S.photoSig && drawnList().includes(S.photoSig + "|" + key);
function drawnAdd(key) { if (!S.photoSig) return; const id = S.photoSig + "|" + key, a = drawnList().filter((x) => x !== id); a.push(id); try { localStorage.setItem(DRAWN_KEY, lsJSON(a.slice(-200))); } catch {} }
const drawTakes = () => S.rendering && !S.renderPeek && S.credit === S.renderCr;
const noMoney = (cr) => !!cr && !(cr.credits > 0) && cr.freeLeft === 0 && cr.freeWhy !== "";
// стиль идёт в смету: неоклассика с нуля — молдинги на стенах, как на картинке
function setStyle(st) {
  S.style = st;
  const was = S.inp.style;
  if (S.photo) S.inp.style = st; else delete S.inp.style;
  syncForm();
  renderDesign(); // «Как в стиле «…»» — с названием нового стиля
  if (was !== S.inp.style && (was === "neoclassic" || S.inp.style === "neoclassic")) recalc();
}
// картинка, которую ждали для прежнего фото: фото сменили / «Начать заново» — забираем её без нового рисования (круг 47б)
let orphan = null;
// запрос рисующейся картинки держим в памяти вкладки, пока она не пришла: смена фото + F5 её теряли (24.12)
const ORPH_KEY = "remont:orphan";
// их может быть несколько (круг 57): прежнюю ещё забираем, а на новом фото уже нажали «Нарисовать» — вторая запись стирала первую
const ORPH_F = ["style", "room", "layout", "mode", "add", "wall", "light", "work", "wf", "ct", "ft", "fw"]; // как RR_FIELDS в воркере: по ним он узнаёт готовую
const orphSig = (f) => ORPH_F.map((k) => f?.[k] ?? "").join("|");
function orphList() { try { const d = JSON.parse(sessionStorage.getItem(ORPH_KEY) || "null"); return (Array.isArray(d) ? d : [d]).filter((o) => o?.f && o.photo && Date.now() - o.id < 3600e3); } catch { return []; } }
function orphPut(a) { for (; a.length; a.shift()) try { sessionStorage.setItem(ORPH_KEY, JSON.stringify(a)); return; } catch {} try { sessionStorage.removeItem(ORPH_KEY); } catch {} }
function orphanKeep(id, ph, metaAt, f) { (ph.data ? Promise.resolve(ph.data) : blobToData(ph.blob)).then((photo) => { if (orphanKeep.done !== id) orphPut([...orphList().filter((o) => o.photo !== photo || orphSig(o.f) !== orphSig(f)), { id, photo, metaAt, f }].slice(-3)); }).catch(() => {}); }
// fd.ph — фото запроса: у «забрать готовую» (peek) своего номера нет, запись находим по фото и выбору
function orphanDone(fd) { const id = fd.pid || orphList().find((o) => o.photo === fd.ph?.data && orphSig(o.f) === orphSig(Object.fromEntries(fd)))?.id; if (!id) return; orphanKeep.done = id; const a = orphList(); if (a.some((o) => o.id === id)) orphPut(a.filter((o) => o.id !== id)); }
const orphWent = new Set();
async function orphanBack() {
  let d = null; try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || sessionStorage.getItem(SAVE_KEY) || "null"); } catch {}
  for (const o of orphList()) try {
    const same = d?.photo === o.photo;
    if (orphWent.has(o.id) || (same && (!S.photo || orphSig(d.pend?.f) === orphSig(o.f)))) continue; // то же фото — картинку заберёт restore(); на главной — после «Вернуться к расчёту»
    orphWent.add(o.id);
    const fd = new FormData(); fd.append("photo", await (await fetch(o.photo)).blob(), "room.jpg"); fd.pid = o.id;
    for (const [k, v] of Object.entries(o.f)) if (typeof v === "string") fd.append(k, v);
    orphanGo({ fd, metaAt: o.metaAt, note: same ? "drawnOldRoom" : "" });
  } catch {}
}
function orphanGo(late = null) { // late — ответ оборвался, когда фото уже сменили (круг 54)
  const o = late || orphan; if (!late) orphan = null; if (!o || (!late && o.gen !== S.gen)) return;
  o.fd.set("resume", "1"); o.fd.set("peek", "1"); // again оставляем: без него воркер сразу отдавал прежний вариант, а новый, ещё не дорисованный, пропадал (круг 57)
  let n = 0;
  const tick = async () => {
    try {
      const r = await fetch(API + "/api/render?peek=1", { method: "POST", body: o.fd, headers: admH(), signal: AbortSignal.timeout?.(30000) }); // ?peek — видно в логах и тестах: это не новое рисование
      if (r.status === 409 || r.status >= 500) { if (++n < 30) setTimeout(tick, 5000); return; }
      const j = await r.json().catch(() => ({}));
      const here = !!o.key && !!S.photo && o.gen === S.gen;
      if (here) { // то же фото, другой выбор: «ещё рисуется» больше не говорим, картинка — на своём месте (круг 57)
        if (S.resumeKey === o.key) S.resumeKey = null;
        if (j.image && !S.renders[o.key]) { S.renders[o.key] = j.image; drawnAdd(o.key); if (Array.isArray(j.spots)) S.spots[spotSig(j.image)] = cleanSpots(j.spots); if (j.paid) { S.badKey = o.key; S.badAt = +j.ago >= 0 ? Date.now() - j.ago : +j.at > 0 ? Math.min(+j.at, Date.now()) : Date.now(); } }
        save();
      }
      if (j.image) { if (here && renderKey() === o.key) { if (!S.rendering) { showAfter(S.renders[o.key]); renderAsk(); } } else showPrevPic(j.image, o.note || "", o.metaAt); refreshCredits(); await prevKeep.p; } // запись убираем, когда плашка уже в памяти: F5 в эту секунду её терял
      orphanDone(o.fd);
    } catch { if (++n < 30) setTimeout(tick, 5000); }
  };
  setTimeout(tick, 1500);
}
// сервер сказал «готовой картинки нет» (peek → 404): карточка больше не обещает «без списания» (r41 №4)
const goneKey = (k) => S.gen + "|" + k;
const goneHas = (k) => !!S.gone?.has(goneKey(k));
// картинка прошлого расчёта ещё рисовалась (или не забрана), а человек на главной берёт новое фото / смету без фото:
// забираем её по сохранённому запросу, как orphanGo, — плашка «Картинка для прежнего фото готова — Сохранить» (r41 №3)
function lastOrphan() {
  if (S.photo) return;
  let d = null; try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || sessionStorage.getItem(SAVE_KEY) || "null"); } catch {}
  const p = d?.pend;
  if (!d?.photo || !p || typeof p.f !== "object") return;
  try {
    const u = String(d.photo), i = u.indexOf(","), b = atob(u.slice(i + 1)), a = new Uint8Array(b.length);
    for (let k = 0; k < b.length; k++) a[k] = b.charCodeAt(k);
    const fd = new FormData(); fd.append("photo", new Blob([a], { type: "image/jpeg" }), "room.jpg");
    for (const [k, v] of Object.entries(p.f)) if (typeof v === "string" && !["photo", "device", "resume", "peek"].includes(k)) fd.append(k, v);
    fd.append("device", deviceId()); fd.ph = { data: d.photo };
    orphan = { fd, metaAt: p.metaAt || { room: d.inp?.room, style: d.style }, gen: S.gen, key: p.key };
  } catch {}
}
// тосты про рисование (ошибка, «ещё рисуется», «ответ не дошёл») — убираем, когда рисование началось заново или картинка пришла; чужие (оплата) не трогаем
function dropDrawToast(key) {
  const L0 = t(), tl = toast.last?.s;
  if (!toastEl().hidden && ([L0.renderFail, L0.aiBusy, L0.askOffline, L0.againSame, L0.peekNone, L0.peekFail, L0.renderBusy].includes(tl) || (tl === L0.renderCut && S.resumeKey === key))) dropToast();
}
// r45 №3: ответ с картинкой ~1 МБ на 3G качается десятки секунд — читаем потоком и показываем «Загружаю картинку… N %»
// (S.dl), а «ИИ загружен» — только пока сервер не ответил. x-len — размер ответа без сжатия (его и отдаёт reader)
async function readRender(r, gen, ac) {
  if (!r.body?.getReader || typeof TextDecoder === "undefined") return r.json();
  const total = +r.headers.get("x-len") || 0, rd = r.body.getReader(), parts = [];
  let got = 0, stall = 0;
  const arm = () => { clearTimeout(stall); stall = setTimeout(() => ac?.abort(), 30000); }; // сеть встала — обрыв, повтор с resume заберёт без списания
  S.dl = { gen, got: 0, total };
  try {
    arm();
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      parts.push(value); got += value.length; arm();
      if (S.dl?.gen === gen) S.dl.got = got;
    }
  } finally { clearTimeout(stall); if (S.dl?.gen === gen) S.dl = null; }
  const buf = new Uint8Array(got); let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}
async function render(style, again = false, from, ok = false, peek = false) {
  if (!S.photo) return;
  S.askAny = true; autoSave();
  S.askErr = null; // круг 45: прежняя строка сбоя в карточке больше не актуальна
  const metaAt = { room: S.inp?.room, style }; // для имени файла, если картинка придёт уже для прежнего фото
  const prev = from ?? S.style, gen0 = S.gen;
  setStyle(style);
  // не вышло нарисовать другой стиль — показываем стиль, который уже нарисован
  const back = () => { if (prev !== S.style && !S.renders[renderKey(S.style)] && S.renders[renderKey(prev)]) { setStyle(prev); showAfter(S.renders[renderKey(prev)]); } };
  if (S.analyzing) return; // нарисуем выбранный стиль сразу после анализа
  const key = renderKey(style);
  // готовая картинка: показываем, отменяем стиль из очереди (человек уже передумал) и снимаем «Рисую…»
  if (S.renders[key] && !again) { S.pending = null; S.ask = null; showAfter(S.renders[key]); busy(null); renderAsk(); save(); return; }
  // этот вариант сейчас и рисуется: очередь снимаем, карточку прячем, показываем «Рисую…» (раньше уходило в карточку и очередь оставалась)
  if (S.rendering && !again && key === S.renderingKey && S.renderGen === S.gen) { S.pending = null; S.ask = null; showNone(); busy("rendering"); renderAsk(); save(); return; }
  // картинку не рисуем, пока человек не увидел, что выбрано, и не согласился (просьба владельца 15.12): карточка #askDraw
  // уже рисовали (обрыв, F5, картинка не влезла в память браузера): сначала спрашиваем сервер (peek) — готовую отдаст без списания,
  // нет её — карточка с честной ценой. Раньше resumeKey пропускал карточку и рисовал/списывал сразу (r41 №2, №4)
  if (!ok && !peek && (S.resumeKey === key || (!again && drawnHas(key) && !goneHas(key))) && !(S.rendering && S.renderGen === S.gen)) return render(style, again, from, true, true);
  if (!ok) { S.ask = again && S.renders[key] ? { again: true, key } : null; if (!S.renders[key]) showNone(); if (!S.rendering || S.renderGen !== S.gen) busy(null); renderAsk(true); save(); return; } // плашка дорисовки прошлого фото — не про эту комнату
  S.ask = null;
  // окно «Хочу ещё» открывается поверх стиля без картинки — под ним возвращаем то, что рисуется или уже нарисовано: после закрытия казалось, что картинка пропала (24.12)
  const backAny = () => {
    if (gen0 !== S.gen || S.renders[renderKey()]) return;
    const live = S.rendering && S.renderGen === S.gen && STYLES.find((s) => renderKey(s) === S.renderingKey), c = live || [prev, S.renderPrev, ...STYLES].find((s) => s && S.renders[renderKey(s)]);
    if (!c || c === S.style) return;
    setStyle(c); if (live) { showNone(); busy("rendering"); } else showAfter(S.renders[renderKey(c)]);
    renderAsk(); renderDesign(); save();
  };
  // бесплатная сейчас рисуется, оплата выключена — на вторую картинку сегодня не хватит: не ставим в очередь, которая кончится окном поверх первой картинки (24.12)
  if (S.rendering && !ADM && !peek && noPay() && S.resumeKey !== key && (again || !drawnHas(key)) && (S.credit.freeLeft || 0) + (S.credit.credits || 0) - (drawTakes() ? 1 : 0) <= 0 && !(!again && key === S.renderingKey && S.renderGen === S.gen)) {
    S.pending = null; S.payWant = { style, gen: S.gen, again, key }; backAny();
    if (!$("#pay").open) openPay("limit");
    return;
  }
  // бесплатная на сегодня потрачена и купленных нет — не делаем вид, что рисуем (было: картинка пропадала, «Рисую…», потом окно оплаты)
  if (!ADM && !peek && !S.rendering && S.resumeKey !== key && (again || !drawnHas(key)) && noMoney(S.credit)) { // «Ещё вариант» без денег — тоже сразу окно оплаты
    const g0 = S.gen;
    await Promise.race([refreshCredits(), new Promise((ok) => setTimeout(ok, 2500))]); // баланс мог прийти в другой вкладке (оплата) — не просим платить второй раз; сервер молчит — не дольше 2,5 с (круг 54)
    if (g0 !== S.gen) return; // за это время взяли другое фото — его никто рисовать не просил (круг 54)
    if (S.style !== style || (!again && S.renders[key])) return; // пока узнавали баланс, человек выбрал другое
    if (noMoney(S.credit)) {
      const cr = S.credit;
      S.pending = null; busy(null); back(); save();
      S.payWant = { style, gen: S.gen, again, key }; // после оплаты предложим нарисовать именно его (и «Ещё вариант» — r41 pay №12)
      if (!again) backAny();
      if (!$("#pay").open) openPay(cr.freeWhy === "site" ? "site" : "limit");
      return;
    }
  }
  // нет картинки этого стиля — не показываем чужую; «Ещё вариант» — старая видна под оверлеем, пока рисуется новая
  if (!S.renders[key]) showNone();
  if (!peek && aiFresh(S.noAI)) { busy(null); back(); save(); toast(t().limit, { label: t().remindShort, ms: 12000, fn: remind }); return; } // «Ещё вариант» без квоты: старая картинка остаётся
  // в очередь — последний нарисованный стиль: тот, что сейчас рисуется, может и не выйти
  if (S.rendering && !again && key === S.renderingKey && S.renderGen === S.gen) { S.pending = null; busy("rendering"); save(); return; }
  if (S.rendering) { S.pending = { style, again, peek, key, prev: S.pending ? S.pending.prev : S.renders[renderKey(prev)] ? prev : S.renderPrev ?? prev }; busy("rendering"); renderAsk(); save(); return; }
  S.rendering = true; S.renderCr = S.credit; S.renderPeek = peek; S.renderPrev = prev; S.renderingKey = key;
  S.renderInp = { room: S.inp.room, width: S.inp.width, length: S.inp.length }; // плашка «Рисую…» — про то, что рисуется, а не про новый выбор (r41 №10)
  dropDrawToast(key); // старая ошибка над новым «Рисую…» (r41 №9)
  busy("rendering"); renderDesign(); renderAsk(); save(); // 2: перезагрузили, пока рисуется, — после перезагрузки предложим нарисовать
  const gen = S.gen, room = S.inp.room, was = JSON.stringify({ sc: S.inp.scope ?? null, d: S.inp.haveDesign ?? null, c: S.inp.condition, p: S.inp.havePick ?? null });
  if (!(S.waitKey === key && S.waitGen === gen)) S.renderT0 = Date.now(); // ждём чужую дорисовку — «осталось ~» не начинаем заново
  S.renderGen = gen; busyView(); renderAsk();
  let wait = false, noBack = false;
  const fd = new FormData();
  fd.append("photo", S.photo.blob, "room.jpg");
  fd.append("style", style); fd.append("room", room); fd.append("layout", S.layout || "");
  if (!key.includes(":i")) { const f = fullWorks(); fd.append("fw", f.w.join(",")); fd.append("wf", f.wf); fd.append("ct", f.ct); fd.append("ft", f.ft); }
  if (again && !peek) fd.append("rid", Date.now().toString(36) + deviceId().toLowerCase()); // номер нажатия: браузер после обрыва может сам повторить запрос — второй раз не списываем (круг 57)
  if (again) fd.append("again", "1"); // воркер: пока рисуется новый вариант, прежний «догрузкой» не отдаёт
  if (key.includes(":i")) { // ремонт уже есть: пол, потолок, двери остаются — меняем цвет стен, мебель, свет, декор
    const d = design(); fd.append("mode", "improve"); fd.append("wall", d.wall); fd.append("add", d.add.join(",")); fd.append("light", d.light);
    const h = haveWorks(); fd.append("work", h.w.join(",")); fd.append("wf", h.wf); fd.append("ct", h.ct); fd.append("ft", h.ft);
    // какие стены сейчас: обои/вагонку картинка иначе закрашивает, хотя стен в смете нет (17.12, детская и балкон)
    const wn = String(S.inp.wallsNow || ""); fd.append("wn", /обо(?:и|ев|ям|ями|ях)(?![а-яё])|обой|тұсқағаз/i.test(wn) ? "wallpaper" : /вагонк|панел|дерев|ағаш/i.test(wn) ? "wood" : "");
  }
  { const fl = String(S.inp.floorNow || ""), fk = /ковролин|ковров|кілем/i.test(fl) ? "carpet" : /плит|кафел|керамогранит/i.test(fl) ? "tile" : /линолеум/i.test(fl) ? "lino" : ""; if (fk) fd.append("fn", fk); } // пол сейчас: чтобы картинка не меняла его, когда пола нет в смете
  fd.append("w", S.photo.w); fd.append("h", S.photo.h);
  if (SRC0) fd.append("src", SRC0);
  { const ref = refCode(); if (ref) fd.append("ref", ref); } // пришёл по приглашению — бонус обоим после первой картинки
  fd.append("device", deviceId()); // бесплатная картинка дня и купленные — по коду устройства
  if (!again || S.resumeKey === key || peek) fd.append("resume", "1"); // эта картинка уже рисовалась (обрыв связи, F5) — воркер отдаст готовую без второго списания; нет готовой — рисует как обычно
  if (peek) fd.append("peek", "1"); // только забрать готовую: нет её — 404, а не новое рисование со списанием (r41 №1)
  S.pendFd = { key, metaAt, f: Object.fromEntries([...fd.entries()].filter(([k, v]) => k !== "photo" && typeof v === "string")) }; // для lastOrphan после «Начать заново» → новое фото
  fd.ph = S.photo; if (!peek) orphanKeep((fd.pid = Date.now()), S.photo, metaAt, S.pendFd.f);
  try {
    // r45 №3: 150 с ждём ответа сервера (рисует ИИ); когда картинка уже качается — обрываем, только если сеть встала на 30 с (readRender)
    const ac = new AbortController(), acT = setTimeout(() => ac.abort(), 150000);
    let r; try { r = await fetch(API + "/api/render" + (peek ? "?peek=1" : S.busyTry > 0 ? "?wait=1" : ""), { method: "POST", body: fd, headers: admH(), signal: ac.signal }); r.headAt = Date.now(); } finally { clearTimeout(acT); }
    if (r.status === 404 && peek) { // готовой нет (не дорисовалась или хранилась дольше 3 суток) — карточка «Да, нарисовать» с честной ценой
      (S.gone ||= new Set()).add(goneKey(key));
      if (S.resumeKey === key) S.resumeKey = null;
      if (S.autoAgain === key) { S.autoAgain = null; S.sameTry = 0; }
      if (orphan?.key === key && orphan.gen === gen) orphan = null;
      if (gen === S.gen && S.peekWhy === key && !S.renders[key]) toast(t()[S.peekMsg] || t().peekNone, { ms: 10000 });
      refreshCredits(); // рисование до F5 могло сорваться и вернуться на баланс — карточка не должна писать «1 из 2» при 3
      if (S.peekWhy === key) S.peekWhy = null;
      if (S.waitKey === key) S.waitKey = null;
      noBack = true; // остаёмся на выбранном стиле с карточкой, а не прыгаем на другой нарисованный
      return;
    }
    // r44 №1/№2: хранилище сбоит — ничего не списано, готовая картинка (если была) ждёт: resumeKey не трогаем.
    // r44 №11: с этого адреса слишком много рисований за минуту — ничего не рисуется (а не «картинка ещё рисуется»)
    if (r.status === 503 || r.status === 409) { const j0 = await r.clone().json().catch(() => ({}));
      if (j0.error === "storage") { if (gen === S.gen) toast(t().svcDown, { ms: 12000 }); refreshCredits(); return; }
      if (j0.error === "rate" && !peek && !(S.busyTry > 0)) { if (gen === S.gen) toast(t().renderRate, { ms: 12000 }); return; } }
    if (S.resumeKey === key && [402, 429, 503].includes(r.status)) S.resumeKey = null; // готовой нет и рисовать сейчас нельзя — «без списания» больше не обещаем (r41 pay №4, №2)
    if (r.status === 402 || r.status === 429) orphanDone(fd); // не рисовали — забирать нечего
    if (r.status === 429) { if (gen === S.gen) { S.noAI = Date.now(); aiRecheck(); toast((S.credit?.credits || 0) > 0 ? t().limitPaid : t().limit, { label: t().remindShort, ms: 12000, fn: remind }); renderBuy(); if ($("#pay").open) renderPay(); } return; }
    if (r.status === 402) { if (gen === S.gen) { S.pending = null; S.payWant = { style, gen, again, key }; } refreshCredits(); const j = await r.json().catch(() => ({})); if (gen === S.gen && renderKey() === key && !$("#pay").open) { S.rendering = false; S.renderingKey = null; backAny(); openPay(j.reason === "site" ? "site" : "limit"); } return; } // бесплатные кончились, купленных нет
    if (r.status === 409) { // прошлая картинка ещё рисуется (другая вкладка или до F5)
      if (gen === S.gen) {
        S.resumeKey = key; orphan = { fd, metaAt, gen, key }; save(); // другая вкладка рисует — когда допишет, повтор с resume заберёт готовую, а не встанет
        // ждём с «Рисую…» и забираем готовую сами (круг 45: было «подождите минуту» рядом с карточкой «Да, нарисовать», а картинка так и не появлялась)
        if ((S.busyTry = (S.busyTry || 0) + 1) <= 30) {
          wait = true; S.waitKey = key; S.waitGen = gen;
          if (S.busyTry === 1) toast(t().renderBusy, { ms: 6000 });
          setTimeout(() => {
            if (gen === S.gen && S.resumeKey === key && !S.rendering && renderKey() === key) render(style, again, from, true, peek);
            else if (S.waitKey === key) { S.waitKey = null; if (S.peekWhy === key) S.peekWhy = null; if (gen === S.gen && !S.rendering) { busy(null); renderAsk(); } } // выбрали другой стиль — ждать нечего, «без списания» останется
          }, 5000);
        } else toast(t().renderCut, { label: t().renderCutBtn, ms: 20000, fn: () => { S.busyTry = 0; render(style, again, from, true, peek); } });
      } else orphanGo({ fd, metaAt });
      return;
    }
    const sawLock = (S.busyTry || 0) > 0; // до этого был 409 — вариант точно дошёл до сервера и уже закончил
    S.busyTry = 0; S.cutAuto = 0;
    if (r.status === 503) { const j = await r.json().catch(() => ({})); if (j.why === "ai") { refreshCredits(); if (gen === S.gen) toast(t().aiBusy, { ms: 12000 }); return; } throw new Error(j.error || "503"); }
    const j = await readRender(r, gen, ac);
    if (!j.image) throw new Error(j.error || "no image");
    orphanDone(fd); // и начатая до F5: она уже на экране, плашкой второй раз не нужна
    const fs0 = S.fullSig?.[key], same = again && S.resumeKey === key && !!S.renders[key] && (S.renders[key] === j.image || (fs0?.of === spotSig(S.renders[key]) && fs0.sig === spotSig(j.image))); // вариант не дорисовался — пришла прежняя
    if (S.resumeKey === key) S.resumeKey = null;
    // прежнюю на again воркер отдаёт только без замка — вариант уже точно не рисуется; одна проверка — на случай, если запрос до F5 ещё не дошёл до замка
    // (было до 6 × 4 с: «Рисую…» висело ~25 с после сбоя, r41 №7)
    if (same && gen === S.gen && S.autoAgain === key && !sawLock && (S.sameTry = (S.sameTry || 0) + 1) <= 1) {
      wait = true; S.resumeKey = key; S.waitKey = key; S.waitGen = gen;
      setTimeout(() => {
        if (gen === S.gen && S.resumeKey === key && !S.rendering && renderKey() === key) render(style, again, from, true, peek);
        else if (S.waitKey === key) { S.waitKey = null; if (S.peekWhy === key) S.peekWhy = null; if (gen === S.gen && !S.rendering) { busy(null); renderAsk(); } }
      }, 3000);
      return;
    }
    if (S.autoAgain === key) { S.autoAgain = null; S.sameTry = 0; }
    if (same && gen === S.gen) { refreshCredits(); toast(t().againSame, { ms: 8000 }); return; } // баланс: вариант вернули на сервере — на экране было «2» при 3
    if (gen !== S.gen) { // картинка для прошлого фото: она уже засчитана (может, и куплена) — не выбрасываем, даём сохранить
      showPrevPic(j.image, "", metaAt); refreshCredits();
      return;
    }
    const prevImg = again ? S.renders[key] : null;
    if (orphan?.key === key && orphan.gen === gen) orphan = null;
    S.renders[key] = j.image; drawnAdd(key); S.gone?.delete(goneKey(key)); if (S.peekWhy === key) S.peekWhy = null;
    // купленная: «Плохо получилось» — и когда картинку забрали после обрыва/F5 (paid и время рисования хранит rr:, r41 №5)
    if (j.paid) { S.badKey = key; S.badAt = +j.ago >= 0 ? Date.now() - j.ago : +j.at > 0 ? Math.min(+j.at, Date.now()) : Date.now(); } else if (!peek && !j.at) S.badKey = null;
    if (!j.paid && !peek && !ADM && S.credit?.freeLeft > 0) S.credit.freeLeft--; // пока ответ /api/credits не пришёл (нет сети), «бесплатная есть» было бы враньём
    if (Array.isArray(j.spots)) S.spots[spotSig(j.image)] = cleanSpots(j.spots);
    if (!peek) noteRenderTime(((r.headAt || Date.now()) - S.renderT0) / 1000); // r45 №3: время ИИ — до ответа сервера, без докачки по медленной сети
    if (refCode()) { try { localStorage.setItem("remont:refDone", "1"); localStorage.removeItem("remont:ref"); } catch {} } // бонус либо дали, либо уже не положен
    if (j.refBonus > 0) setTimeout(() => toast(t().refBonusFriend), 1200);
    refreshCredits(); // могла списаться купленная картинка
    if (renderKey() === key) { if (peek) dropDrawToast(key); else dropToast(); showAfter(j.image, true); /* peek после F5 — тост возврата с оплаты не гасим (r41 pay №5) */ if (!S.prices) setTimeout(pricesToast, 900); } // «цены не загрузились» не прячем картинкой
    else if (key.includes(":i") && renderKey().startsWith(key.split(":").slice(0, 3).join(":"))) // пока рисовали, поменяли галочки сметы — картинка за деньги не должна потеряться
      toast(JSON.stringify(S.inp.scope ?? null) === JSON.stringify(JSON.parse(was).sc) ? t().drawnOldDesign : t().drawnOld, { label: t().drawnOldBtn, ms: 20000, fn: () => { const w = JSON.parse(was); S.inp.condition = w.c; S.inp.havePick = w.p; if (w.sc) S.inp.scope = w.sc; else delete S.inp.scope; if (w.d) S.inp.haveDesign = w.d; else delete S.inp.haveDesign; buildScope(); syncForm(); recalc(); renderDesign(); renderHave(); } });
    else if (renderKey(style) === key) toast(t().drawnOther(t().styles[style] || style), { label: t().drawnOtherBtn, ms: 20000, fn: () => render(style) }); // сменили стиль, пока рисовался купленный вариант (круг 45)
    else if (S.inp.have && keyFor(style, key.includes(":i") ? "improve" : "full") === key) { const v = key.includes(":i") ? "improve" : "full"; toast(t().drawnView(v === "full" ? t().viewFull : t().viewImprove), { label: t().drawnOtherBtn, ms: 20000, fn: () => { if (S.style !== style) setStyle(style); const b = $(`#viewSeg [data-v="${v}"]`); if (b && b.getAttribute("aria-checked") !== "true") b.click(); else showCur(); } }); } // сменили «Улучшение / С нуля»
    else if (!prevImg && staleRender() !== j.image) showPrevPic(j.image, "drawnOldRoom", metaAt); // сменили комнату и т.п.: картинка за прежний выбор — сохранить (круг 47б)
    // «Ещё вариант» заменил прежнюю картинку — прежнюю можно сохранить (она тоже оплачена)
    if (prevImg && prevImg !== j.image) showPrevPic(prevImg, "againPrev", metaAt);
    save(); if (!peek || !fb2Get(FB2_N)) fb2Count(); // первая картинка могла прийти и после F5
  } catch (e) {
    const cut = /TypeError|TimeoutError|AbortError/.test(e?.name || "");
    if (cut && gen !== S.gen) orphanGo({ fd, metaAt }); // фото уже другое: забираем картинку прежнего, а новое не помечаем оборванным (круг 54)
    else if (cut) { S.resumeKey = key; orphan = { fd, metaAt, gen, key }; save(); } // ответ не дошёл — картинка могла дорисоваться
    else if (S.resumeKey === key) S.resumeKey = null; // сбой модели: картинки нет — следующий выбор этого стиля снова через карточку (r41 №2)
    // обрыв: даём забрать её без нового списания (иначе «Ещё вариант» списывал вторую, а оплаченная не показывалась)
    if (gen === S.gen) toast(cut ? t().renderCut : t().renderFail, cut ? { label: t().renderCutBtn, ms: 20000, fn: () => render(style, again, from, true, peek) } : undefined);
    if (cut && gen === S.gen && navigator.onLine !== false && (S.cutAuto = (S.cutAuto || 0) + 1) <= 2) setTimeout(() => { if (gen === S.gen && S.resumeKey === key && !S.rendering && renderKey() === key) render(style, again, from, true, peek); }, 3000);
    refreshCredits(); // сервер мог списать и вернуть — кнопка с балансом не должна врать
  } finally {
    // не получилось — если для текущего стиля уже есть картинка, возвращаем её
    if (gen === S.gen && !S.pending && !S.renders[key] && !wait && !noBack) back();
    if (gen === S.gen && !S.pending && curRender() && ($("#imgAfter").dataset.src !== curRender() || $("#compare").classList.contains("single"))) showAfter(curRender()); // уже показана — не мешаем раскрытию
    else if (gen === S.gen && !S.pending && !curRender() && S.photo) showNone(); // выбор сменили, пока рисовалось: оплаченная видна с пометкой «прежний вариант»
    S.rendering = false; S.renderingKey = null;
    if (!wait && S.waitKey === key) S.waitKey = null;
    if (!wait && S.peekWhy === key) S.peekWhy = null; // проверка после F5 закончилась (сбой сети и т.п.) — карточку больше не прячем
    let p = S.pending; S.pending = null;
    // пока стояло в очереди, сменили вид, комнату или работы: согласие было на другое — не рисуем и не списываем, снова карточка (круг 64)
    const other = p && !p.peek && p.key && renderKey(p.style) !== p.key; if (other) { p = null; if (gen === S.gen && S.photo) showCur(); }
    if (p) {
      const cur = S.style, moved = gen === S.gen && cur !== p.style; // пока ждали очереди, человек смотрит уже третий стиль — рисуем заказанный, но экран не переключаем (круг 51)
      render(p.style, p.again, moved ? cur : p.prev, true, !!p.peek);
      if (moved) { // и когда рисовать не стали (картинки кончились): на экране остаётся то, что человек смотрит, без внезапной оплаты (круг 54)
        setStyle(cur); if (curRender()) showAfter(curRender()); else showNone();
        if (!S.rendering) { if (!S.analyzing) busy(null); renderView(); renderDesign(); }
        renderAsk(true); save(); }
    }
    else if (gen === S.gen) { busy(drawingNow() ? "rendering" : null); renderView(); renderDesign(); renderAsk(!!other && !curRender()); save(); } // у нового фото свой оверлей «смотрю на комнату» — не трогаем
    else if (!S.analyzing && S.busyMode) { busy(null); renderAsk(); } // дорисовалась картинка прошлого фото, а анализ нового уже кончился — плашку не оставляем
  }
}

// ---------- «Нарисую так — согласны?» ----------
function askItems() {
  const L = t(), out = [[L.askStyle, L.styles[S.style] || S.style], [L.askRoom, L.rooms[S.inp.room] || ""]];
  if (improveView()) {
    const h = haveWorks(), d = design(), bath = S.inp.room === "bathroom";
    const nm = (k) => k === "walls" ? (bath ? L.haveItems.wallsBath : h.wf === "wallpaper" ? L.haveItems.wallsWp : L.haveItems.walls) : k === "ceiling" ? (h.ct === "paint" ? L.haveItems.ceilingPaint : L.haveItems.ceiling) : k === "floor" ? (h.ft === "tile" ? L.haveItems.floorTile : L.haveItems.floor) : L.haveItems[k];
    out.push([L.askView, L.viewImprove]);
    out.push([L.askWorks, h.w.length ? h.w.map(nm).join(", ") : L.askDecorOnly]);
    if (d.wall !== "auto" && !bath) out.push([L.wallTitle, L.walls[d.wall]]);
    if (d.add.length) out.push([L.askAdd, d.add.map((k) => L.items[k] || k).join(", ")]);
    if (d.light === "evening") out.push([L.lightTitle, L.lights.evening]);
  } else {
    const f = fullWorks(), on = new Set(f.w), keep = L.askKeep, bath = S.inp.room === "bathroom";
    if (S.inp.have) out.push([L.askView, L.viewFull]);
    out.push([L.scopes.floor, on.has("floor") ? (f.ft === "tile" ? L.floorTile : L.floorLam) : keep]);
    out.push([L.scopes.walls, on.has("walls") ? (bath ? L.floorTile : f.wf === "wallpaper" ? L.wallpaper : L.paint) : keep]);
    out.push([L.scopes.ceiling, on.has("ceiling") ? (f.ct === "paint" ? L.ceilPaint : L.ceilStretch) : keep]);
    if (on.has("doors")) out.push([L.scopes.doors, L.askNew]);
    if (S.inp.room === "kitchen") out.push([L.scopes.apron, on.has("apron") ? L.askNew : keep]);
  }
  return out;
}
const escA = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function renderAsk(scroll = false) {
  const el = $("#askDraw"); if (!el) return;
  { const te = toastEl(); if (te && el.contains(te)) el.after(te); } // тост с кнопкой мог встать внутрь карточки (фокус на её кнопке) — innerHTML ниже стёр бы его (круг 45)
  // r45 ios №4: клавиатура — карточка появилась, а фокус остался на фото (Enter ничего не делал): ставим на главную кнопку карточки,
  // если фокус на фото или нигде (поля ввода не трогаем); при перерисовке карточки фокус остаётся на той же кнопке
  const wasHidden = el.hidden, ae = document.activeElement, keepA = el.contains(ae) ? ae.dataset?.a : null;
  const refocus = () => { const b = keepA ? el.querySelector(`[data-a="${keepA}"]${ae.dataset.v ? `[data-v="${ae.dataset.v}"]` : ""}`) : (wasHidden && (!ae || ae === document.body || ae.id === "compare")) ? el.querySelector('[data-a="go"], [data-a="retryAn"], [data-a="room"]') : null; if (b && !el.hidden) b.focus({ preventScroll: true }); };
  if ($("#retry")) $("#retry").hidden = !curRender();
  if (S.ask?.again && S.ask.key !== renderKey()) S.ask = null;
  const pendHere = S.pending && (S.pending.key || renderKey(S.pending.style)) === renderKey();
  const show = !!S.photo && !S.analyzing && !S.notRoom && !(S.notRoomMsg && !S.askAny && !S.roomOk) /* не комната — карточку покажем, когда человек сам нажмёт стиль */ && !drawingNow() && !pendHere && S.peekWhy !== renderKey() /* после F5 сначала спрашиваем сервер о готовой */ && (S.ask?.again ? S.ask.key === renderKey() : !curRender());
  el.hidden = !show; renderBad(); updateDock();
  $("#hdGo")?.classList.toggle("by-ask", show); // карточка «Нарисую так» уже даёт «Да, нарисовать» — вторая кнопка не нужна
  if (!show) { if (S.ask && !S.ask.again) S.ask = null; return; }
  const L = t(), cr = S.credit || {}, n0 = cr.credits || 0;
  // круг 45: анализ сорвался из-за сети — одна карточка «Нет интернета» с повтором (было три сообщения и неверное «фото не получилось оценить»)
  if (netFail() && !S.roomOk && !S.ask?.again) {
    if (!toastEl().hidden && [L.offline, L.anNoNet].includes(toast.last?.s)) dropToast();
    el.innerHTML = `<h3 id="askDrawH">${escA(navigator.onLine ? L.askSrvTitle : L.askNetTitle)}</h3><p class="ask-note">${escA(navigator.onLine ? L.askSrvNote : L.askNetNote)}</p><div class="ask-btns"><button type="button" class="primary" data-a="retryAn">${escA(L.anRetry)}</button><button type="button" class="ghost" data-a="dims">${escA(L.askNetManual)}</button></div>`;
    refocus();
    if (scroll) requestAnimationFrame(() => { const r = el.getBoundingClientRect(); if (r.bottom > innerHeight - 90 || r.top < 60) el.scrollIntoView({ behavior: SM(), block: "nearest" }); }); // круг 51: карточка оставалась под краем экрана
    return;
  }
  // анализ не удался: комната — умолчание (спальня), а не то, что на фото. Сначала спрашиваем комнату, иначе бесплатная картинка уходит на спальню поверх кухни (круг 41)
  if (S.manual && !S.roomOk && !S.ask?.again) {
    el.innerHTML = `<h3 id="askDrawH">${escA(L.askRoomTitle)}</h3><p class="ask-note">${escA(L.askRoomNote)}</p><div class="ask-rooms" role="group" aria-labelledby="askDrawH">${ROOMS.map((r) => `<button type="button" class="ghost" data-a="room" data-v="${r}">${escA(L.rooms[r])}</button>`).join("")}</div>`; refocus();
    if (scroll) requestAnimationFrame(() => { const r = el.getBoundingClientRect(); if (r.bottom > innerHeight - 90 || r.top < 60) el.scrollIntoView({ behavior: SM(), block: "nearest" }); });
    return;
  }
  // другая картинка сейчас рисуется за купленную — она уже занята (было «1 из 3», хотя одна списывается)
  // пока рисуется бесплатная — бесплатная тоже занята: было «бесплатно», а после «Да» — окно оплаты (r41 №6)
  const other = S.rendering && !ADM && (S.renderingKey !== renderKey() || S.renderGen !== S.gen), takes = other && drawTakes(), fl = (cr.freeLeft || 0) - (takes && cr.freeLeft > 0 ? 1 : 0);
  const n = takes && !(cr.freeLeft > 0) ? Math.max(0, n0 - 1) : n0;
  // «без списания» — только условно: готовую сервер отдаст даром, если она есть (обрыв, F5); твёрдо не обещаем (r41 №4, pay №4)
  const rk = renderKey(), maybe = S.resumeKey === rk || (!S.ask?.again && drawnHas(rk) && !goneHas(rk));
  const cost = ADM ? L.askTest : maybe ? L.askMaybe : aiOutToday() ? L.askMorning /* квота на сегодня кончилась у всех — «бесплатно» было неправдой */ : fl > 0 ? L.askFree : n > 0 ? L.askBal(n) : noMoney(cr) || n0 > 0 || other ? (cr.pay?.provider === "none" ? L.askMorning : L.askPayFrom(minPackPrice())) : ""; /* оплата ещё не подключена — цену, которую нельзя заплатить, не обещаем */ // круг 45: цена из тех же пакетов, что в окне оплаты, вместо «нужна оплата»
  const warn = (["partial", "dark", "bright", "small", "blurry", "people"].includes(S.photoQ) && L.photoWarn[S.photoQ] ? `<p class="ask-warn" role="alert">${escA(L.photoWarn[S.photoQ])} <button type="button" class="link" data-a="photo">${escA(L.askNewPhoto)}</button></p>` : "");
  const err = S.askErr && S.askErr.gen === S.gen && S.askErr.k === rk ? `<p class="ask-warn ask-err" role="alert">${escA(S.askErr.s)}</p>` : ""; // круг 45: сбой рисования — в карточке, тост закрывал «Да, нарисовать»
  const items = askItems(), keepNote = items.some(([, b]) => b === L.askKeep) ? `<p class="ask-note">${escA(L.askKeepNote)}</p>` : ""; // ИИ держит то, что хорошо видно; закрытое мебелью может додумать
  el.innerHTML = `<h3 id="askDrawH">${escA(S.ask?.again ? L.drawTitleAgain : L.drawStyleTitle ? L.drawStyleTitle(L.styles[S.style] || S.style) : L.drawTitle)}</h3>${warn}<dl>${items.filter((x, j) => j > 0 || S.ask?.again).map(([a, b]) => { const v = String(b || ""), V = v.charAt(0).toUpperCase() + v.slice(1); return `<div><dt>${escA(a)}</dt><dd>${escA(V)}</dd></div>`; }).join("")}</dl>${keepNote}${err}
    <div class="ask-btns ask-one"><button type="button" class="primary" data-a="go"${cost === L.askMorning && noPay() && !aiOutToday() ? " data-want" : ""}>${escA(cost === L.askMorning && noPay() && !aiOutToday() ? L.wantBtn : S.ask?.again ? L.askGoAgain || L.askGo : L.askGoStyle || L.askGo)}${cost ? `<small>${escA(cost)}</small>` : ""}</button></div><button type="button" class="link ask-edit" data-a="edit">${escA(L.askEdit)}</button>`;
  updateDock(); refocus();
  if (scroll && innerWidth < 1000) requestAnimationFrame(() => { const r = el.getBoundingClientRect(); const g = el.querySelector('[data-a="go"]')?.getBoundingClientRect(); if (r.bottom > innerHeight - 90 || r.top < 60) el.scrollIntoView({ behavior: SM(), block: r.height > innerHeight - 144 && g && g.bottom - r.top + 72 <= innerHeight - 8 ? "start" : "center" }); }); // боком карточка почти во весь экран: по центру её заголовок уходил под шапку (круг 53)
  // компьютер: нижней панели нет — подводим к карточке, иначе «Да, нарисовать» оказывалось под краем окна (круг 45)
  else if (scroll) requestAnimationFrame(() => { const go = el.querySelector('[data-a="go"]'), r = el.getBoundingClientRect(), g = go?.getBoundingClientRect(); if (!g || (g.bottom <= innerHeight - 12 && g.top >= 64)) return; (r.height <= innerHeight - 90 ? el : go).scrollIntoView({ behavior: SM(), block: r.height <= innerHeight - 90 ? "nearest" : "center" }); });
}
// двойной тап: после «Да, нарисовать» / «Ещё вариант» под пальцем оказывается другая кнопка («Другое фото», «WhatsApp мастеру», «спишется 1 из 4») —
// второй тап в ближайшие 350 мс гасим (двойной тап — до 300 мс) (круг 44: картинка списывалась без согласия, открывался WhatsApp посреди рисования)
let tapGuardUntil = 0;
const guardTaps = (ms = 350) => { tapGuardUntil = performance.now() + ms; };
document.addEventListener("click", (e) => { if (e.isTrusted && performance.now() < tapGuardUntil) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
function askAct(e) {
  const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
  if (a === "go") {
    if (!navigator.onLine) { toast(t().askOffline, { ms: 8000 }); return; } // запрос не уйдёт — не пугаем «ответ не дошёл»
    const again = !!S.ask?.again; S.ask = null; S.askErr = null; track("ask_go"); guardTaps(); S.payFromAsk = true;
    const c = $("#compare"); c.setAttribute("tabindex", "-1"); c.focus({ preventScroll: true }); c.scrollIntoView({ behavior: SM(), block: "nearest" }); // кнопка сейчас спрячется — фокус не уходит в никуда
    render(S.style, again, undefined, true);
    setTimeout(() => { if (!$("#pay").open) S.payFromAsk = false; }, 3000);
  }
  else if (a === "edit") { track("ask_edit"); const iv = improveView(); if (!iv) openCheck(); if (!iv && $("#matBox")) $("#matBox").open = true; /* пол, стены и потолок из карточки — сразу под галочками (круг 44) */ const tgt = iv ? $("#have") : $("#scope")?.closest(".field") || $("#check"); tgt?.scrollIntoView({ behavior: SM(), block: "start" }); tgt?.querySelector("input:not([disabled]), button:not([disabled])")?.focus({ preventScroll: true }); }
  else if (a === "retryAn") retryAnalyze(); // круг 45: карточка «Нет интернета»
  else if (a === "dims") { openCheck(); const c = $("#check"); c?.scrollIntoView({ behavior: SM(), block: "start" }); $("#width")?.focus({ preventScroll: true }); }
  else if (a === "photo") { track("ask_photo"); if (newPhotoOk()) $("#file2").click(); }
  else if (a === "room") { // «Что на фото?» после неудачного анализа: комнату выбрали — дальше обычная карточка «Нарисую так»
    const v = e.target.closest("[data-v]")?.dataset.v, sel = $("#room"); if (!v || !sel) return;
    track("ask_room"); S.roomOk = true;
    if (sel.value !== v) { sel.value = v; sel.onchange(); } else { renderAsk(); autoSave(); save(); }
    setTimeout(() => $('#askDraw:not([hidden]) [data-a="go"]')?.focus({ preventScroll: true }), 0);
  }
  else if (a === "style") { track("ask_style"); const st = $("#styles"); st?.scrollIntoView({ behavior: SM(), block: "center" }); (st?.querySelector("[aria-checked=true], [aria-pressed=true]") || st?.querySelector("button"))?.focus({ preventScroll: true }); }
}
// ---------- «Плохо получилось? Вернём картинку» — только последняя купленная, 2 часа ----------
function renderBad() {
  const b = $("#badPic"); if (!b) return;
  const on = !!S.badKey && S.renders[S.badKey] && curRender() === S.renders[S.badKey] && Date.now() - (S.badAt || 0) < 2 * 3600e3 && !S.rendering;
  b.hidden = !on; if (!on) { const box = $("#badBox"); if (box) box.hidden = true; }
}
async function badSend(why) {
  if (badSend.busy) return; // двойной тап: второй запрос получал «занято», и человек читал «не получилось», хотя картинку вернули (круг 58)
  const box = $("#badBox"); badSend.busy = true;
  try {
    const r = await fetch(API + "/api/bad", { method: "POST", body: JSON.stringify({ device: deviceId(), why }), headers: { "content-type": "text/plain" } });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) { S.badKey = null; save(); /* r42 №1: иначе после F5 кнопка возвращалась из памяти */ if (box) box.hidden = true; renderBad(); toast(t().badOk(j.credits)); refreshCredits(); track("bad_" + why); return; }
    if (j.error === "limit_bad" || j.error === "no") { S.badKey = null; save(); if (box) box.hidden = true; renderBad(); $("#retry")?.focus({ preventScroll: true }); } // отказ окончательный — жать снова бессмысленно (круг 45)
    toast(j.error === "limit_bad" ? t().badLimit : j.error === "no" ? t().badNo : j.error === "storage" ? t().svcDown : t().badErr, j.error === "limit_bad" ? { ms: 15000, label: t().badWrite, fn: () => window.open((S.lang === "kk" ? "/kk" : "") + "/contacts/", "_blank", "noopener") } : { ms: 12000 });
  } catch { toast(t().badErr, { ms: 10000 }); }
  finally { badSend.busy = false; }
}

// Закон об ИИ РК: на картинке нейросети нужны и видимая пометка, и машиночитаемая. Машиночитаемая — XMP с полем
// IPTC DigitalSourceType (его читают Google, Meta и др.). «composite» — потому что основа — фото человека.
const AI_XMP = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia" xmp:CreatorTool="asemface.com (AI)"><dc:description><rdf:Alt><rdf:li xml:lang="x-default">AI-generated image / Нарисовано ИИ / ЖИ салған</rdf:li></rdf:Alt></dc:description></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
// JPEG — сегмент APP1 сразу после JFIF; MP4 — блок uuid в конце файла (смещения внутри не меняются). Прочее и любая ошибка — файл как был
async function aiMeta(blob) {
  try {
    const xmp = new TextEncoder().encode(AI_XMP);
    if (/jpeg/.test(blob.type)) {
      const h = new Uint8Array(await blob.slice(0, 6).arrayBuffer());
      if (h[0] !== 0xff || h[1] !== 0xd8) return blob;
      const at = h[2] === 0xff && h[3] === 0xe0 ? 4 + h[4] * 256 + h[5] : 2;
      const ns = new TextEncoder().encode("http://ns.adobe.com/xap/1.0/\0"), n = 2 + ns.length + xmp.length;
      return new Blob([blob.slice(0, at), new Uint8Array([0xff, 0xe1, n >> 8, n & 255]), ns, xmp, blob.slice(at)], { type: blob.type });
    }
    if (/mp4/.test(blob.type)) {
      const n = 24 + xmp.length, id = [0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8, 0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac];
      return new Blob([blob, new Uint8Array([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255, 0x75, 0x75, 0x69, 0x64, ...id]), xmp], { type: blob.type });
    }
  } catch {}
  return blob;
}
// на картинке «после» — адрес сайта и «Нарисовано ИИ»: сохранят долгим нажатием или перешлют — по ней найдут сайт.
// Хранится и рисуется без него (S.renders), подпись — только в показе; готовые копии — по исходной картинке.
const marked = new Map();
let markedLang = "";
// Chrome иногда так и не отвечает на canvas.toBlob: картинка оставалась без пометки «Нарисовано ИИ», карточка и фото не готовились. Не ответил за 2,5 с — берём toDataURL (круг 58)
const toJpeg = (c, q) => new Promise((ok) => { c.toBlob(ok, "image/jpeg", q); setTimeout(() => { if (toJpeg.done.has(c)) return; try { fetch(c.toDataURL("image/jpeg", q)).then((r) => r.blob()).then(ok, () => ok(null)); } catch { ok(null); } }, 2500); }).then((b) => { toJpeg.done.add(c); return b; });
toJpeg.done = new WeakSet();
// вытянутое фото на экране обрезано сверху и снизу поровну (72vh) — пометку опускаем в видимую часть
function markCut(w, h) { const cb = $("#compare")?.getBoundingClientRect(); return cb?.width > 50 && cb.height > 50 ? Math.min(h * 0.3, Math.max(0, (h - (w * cb.height) / cb.width) / 2)) : 0; }
function markBlob(src) {
  return img(src).then((im) => {
    const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
    if (!w || !h) return null;
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d"); x.drawImage(im, 0, 0, w, h);
    try { if (!x.getImageData(w >> 1, h >> 1, 1, 1).data[3]) return null; } catch {} // холст пустой — лучше картинка без пометки, чем чёрная (круг 68)
    const fs = Math.max(13, Math.round(Math.min(w, h) * 0.034)), pad = Math.round(fs * 0.55), host = `${isLocal() ? SITE : location.host} · ${t().aiMade}`;
    x.font = `600 ${fs}px Inter, system-ui, sans-serif`; x.textBaseline = "middle";
    const cut = markCut(w, h);
    const tw = x.measureText(host).width, bw = tw + pad * 2, bh = fs + pad * 1.2, bx = Math.max(0, w / 2 - pad - x.measureText(host.slice(0, host.indexOf("·") + 1)).width), by = pad + cut; // сверху по центру: углы заняты «Было/Стало», низ — «Крупно» и «Что тут сделано»
    x.fillStyle = "rgba(0,0,0,.55)"; roundRect(x, bx, by, bw, bh, bh / 2); x.fill();
    x.fillStyle = "#fff"; x.fillText(host, bx + pad, by + bh / 2 + 1);
    return toJpeg(c, 0.92).then((b) => (b ? aiMeta(b) : null)).then((b) => { if (b) b.cut = cut; return b; });
  });
}
function markAfter(src) {
  if (!/^data:image\//.test(src) || marked.has(src)) return;
  const lang = markedLang = S.lang;
  marked.set(src, "");
  markBlob(src).then((b) => {
    if (!b || !marked.has(src) || lang !== S.lang) return;
    if (marked.get(src)) URL.revokeObjectURL(marked.get(src));
    const u = URL.createObjectURL(b); marked.set(src, u); marked.cut = b.cut;
    if ($("#imgAfter").dataset.src === src) { $("#imgAfter").src = u; zoomSync(); }
  }).catch(() => {});
}
// повернули телефон — видно другую часть вытянутой картинки, и пометка «Нарисовано ИИ» уезжала за край: ставим заново (круг 58)
let markTm = 0;
const markFit = () => { clearTimeout(markTm); markTm = setTimeout(() => {
  const im = $("#imgAfter"), src = im.dataset.src, h = im.naturalHeight;
  if (!src || !h || !marked.get(src) || $("#zoom").open || $("#compare").classList.contains("single")) return; // «Крупно» открыто — у «Сохранить» ссылка на эту копию, поправим при закрытии
  if (Math.abs(markCut(im.naturalWidth, h) - (marked.cut || 0)) > h * 0.01) { clearMarked(); markAfter(src); }
}, 300); };
addEventListener("resize", markFit);
// сменили язык — подпись на картинке тоже
function remark() { if (!markedLang || markedLang === S.lang) return; clearMarked(); const src = $("#imgAfter").dataset.src; if (src) markAfter(src); }
// Instagram, Facebook, TikTok открывают сайт в своём встроенном браузере: скачивание файлов и печать там молча не работают,
// а мы писали «сохранено в загрузки». На iPhone выручает «Поделиться» (там есть «Сохранить изображение»), на Android — скриншот
const INAPP = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|TikTok|; wv\)/i.test(navigator.userAgent);
const canFiles = (f) => { try { return !!navigator.canShare?.({ files: [f] }); } catch { return false; } };
async function inappSave(blob, name, pic, title) { // false — обычный браузер, сохраняем как всегда
  if (!INAPP) return false;
  const f = new File([blob], name, { type: blob.type });
  if (canFiles(f)) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === "AbortError") return true; } }
  if (pic) { if (!$("#zoom").open) openPic(blob, title); shotHint(); } else toast(t().inappFile, { ms: 12000 });
  return true;
}
// подсказка — строкой под картинкой, а не тостом поверх неё: иначе она попадёт на скриншот
function shotHint() { const h = $("#zoom .zoom-hint"); $("#zoomBox").classList.remove("z2"); $("#zoomImg").style.width = ""; h.textContent = t().inappShot; h.classList.add("shot"); h.setAttribute("role", "status"); $("#zoomSave").hidden = true; zoomFit(); }
function openPic(blob, title = t().after) { // карточка или картинка прошлого фото — на весь экран, чтобы снять скриншот
  const u = URL.createObjectURL(blob), im = $("#zoomImg"); im.src = u; im.alt = title; $("#zoomTitle").textContent = title;
  $("#zoomHold").hidden = true; $("#zoomBox").classList.remove("z2"); im.style.width = "";
  $("#zoom").showModal(); zoomFit(); $("#zoom").addEventListener("close", () => URL.revokeObjectURL(u), { once: true });
}
const inappDoc = () => INAPP && (toast(t().inappPdf, { label: t().inappWa, ms: 20000, fn: () => waEstimate() }), true); // смета: по ссылке из WhatsApp она откроется в обычном браузере
// крупно: та же картинка с адресом сайта, что и на экране; двойное нажатие — ×2 к месту нажатия
const zoomSrc = () => { const src = curRender(); return (src && marked.get(src)) || src || ""; };
function openZoom() {
  if (!zoomSet()) return;
  $("#zoom").showModal(); zoomFit();
  track("zoom_open");
}
// «Крупно» открыто, а картинка сменилась (в окне нажали «Показать» у готового стиля) — раньше в окне оставалась прежняя, кнопка будто не работала (круг 58)
function zoomSync() {
  const src = zoomSrc(), im = $("#zoomImg"); if (!src || !$("#zoom").open || $("#zoomHold").hidden) return; // zoomHold спрятан — там карточка или картинка прошлого фото
  if (im.dataset.of !== spotSig(curRender())) { zoomSet(); zoomFit(); }
  else if ($("#zoomSave").href !== src) zoomSet(true); // та же картинка, готова пометка «Нарисовано ИИ»
}
function zoomSet(same = false) {
  const src = zoomSrc(); if (!src) return false;
  const im = $("#zoomImg"), hold = $("#zoomHold").classList.contains("on"); if (!(same && hold)) { im.src = src; im.alt = t().afterAlt(t().styles[S.style]); $("#zoomTitle").textContent = t().after; }
  im.dataset.of = spotSig(curRender());
  $("#zoomSave").href = src; $("#zoomSave").download = picName("", "jpg"); $("#zoomSave").onclick = (e) => {
    const n = $("#zoomSave").download = picName("", "jpg");
    if (INAPP) { e.preventDefault(); fetch(src).then((x) => x.blob()).then((b) => inappSave(b, n, true)).catch(shotHint); }
  };
  if (same) return true;
  $("#zoomHold").hidden = $("#zoomSave").hidden = false; { const h = $("#zoom .zoom-hint"); h.textContent = t().zoomHint; h.classList.remove("shot"); h.removeAttribute("role"); }
  $("#zoomBox").classList.remove("z2"); im.style.width = im.style.height = ""; $("#zoomHold").classList.remove("on");
  return true;
}
function zoomFit() {
  const z = $("#zoom"); if (!z.open) return;
  z.style.setProperty("--zc", Math.ceil(16 + z.offsetHeight - $("#zoomBox").offsetHeight) + "px");
}
function zoomToggle(p) {
  const box = $("#zoomBox"), im = $("#zoomImg"), r = im.getBoundingClientRect();
  if (box.classList.contains("z2")) { box.classList.remove("z2"); im.style.width = ""; return; }
  if (!r.width || p.clientX < r.left || p.clientX > r.right || p.clientY < r.top || p.clientY > r.bottom) return;
  const fx = (p.clientX - r.left) / r.width, fy = (p.clientY - r.top) / r.height;
  im.style.width = Math.round(r.width * 2) + "px";
  box.classList.add("z2");
  box.scrollLeft = fx * im.offsetWidth - box.clientWidth / 2; box.scrollTop = fy * im.offsetHeight - box.clientHeight / 2;
}
function clearMarked() { for (const u of marked.values()) if (u) URL.revokeObjectURL(u); marked.clear(); }
function liveSay(text) {
  let el = $("#liveSay"); if (!el) { el = document.createElement("p"); el.id = "liveSay"; el.className = "sr-only"; el.setAttribute("aria-live", "polite"); document.body.append(el); }
  el.textContent = ""; setTimeout(() => (el.textContent = text), 50);
}
// стили, которые уже нарисованы для этого фото, — с галочкой: видно, что их можно смотреть бесплатно
function markDrawn() { for (const b of document.querySelectorAll("#styles button")) b.classList.toggle("drawn", !!S.renders?.[renderKey(b.dataset.v)]); }
function showAfter(src, fx = false) {
  if (fx && matchMedia("(orientation: landscape) and (max-height: 500px)").matches) setTimeout(() => { // повернули телефон посреди рисования (круг 47)
    const c = $("#compare"), top = c?.getBoundingClientRect().top, hb = $(".top")?.getBoundingClientRect().bottom || 48;
    if (c && (top < hb || top > innerHeight * 0.5)) scrollBy({ top: top - hb - 6, behavior: SM() });
  }, 60);
  queueMicrotask(markDrawn);
  if (fx) liveSay(t().afterReady(t().styles?.[S.style] || ""));
  if ($("#compare").classList.contains("stale")) { $("#compare").classList.remove("stale"); $("#compare .tag-r").textContent = t().after; }
  $("#imgAfter").dataset.src = src;
  $("#imgAfter").src = marked.get(src) || src;
  markAfter(src);
  if (S.rendering && !S.analyzing) busy(null); // рисуется другой вариант — плашка не должна закрывать готовый
  if (S.fb2Back && curRender()) { S.fb2Back = false; fb2Show(true); }
  if ($("#hdGo")) $("#hdGo").hidden = true;
  $("#imgAfter").alt = t().afterAlt(t().styles[S.style]);
  $("#compare").classList.remove("single");
  $("#zoomBtn").hidden = false; if ($("#retry")) $("#retry").hidden = false;
  spotsOff(); renderSpotsBtn();
  renderVideoBtn();
  stopReveal();
  // открытие — когда картинка уже декодирована: иначе шторка едет по пустому месту
  if (fx) { const im = $("#imgAfter"), tok = revealTok; setSlider(100); Promise.resolve(im.decode ? im.decode() : 0).catch(() => {}).then(() => { if (tok === revealTok && im.dataset.src === src) reveal(); }); }
  else setSlider(50);
  zoomSync(); scheduleCard();
}
// только что нарисовано: шторка уходит почти до конца — видно весь новый ремонт, — потом встаёт посередине
let revealRaf = 0, glideRaf = 0, revealTok = 0;
function stopReveal() { cancelAnimationFrame(revealRaf); cancelAnimationFrame(glideRaf); revealRaf = glideRaf = 0; revealTok++; $("#compare").classList.remove("revealing"); }
// «Было»/«Стало»: шторка плавно уезжает — линия и край картинки в одном кадре
function glideSlider(to) {
  stopReveal();
  const from = +$("#compare").dataset.v || +$("#slider").value;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || Math.abs(to - from) < 0.5) return setSlider(to);
  const t0 = performance.now(), ease = (x) => 1 - Math.pow(1 - x, 3);
  const step = (now) => { const k = Math.min(1, (now - t0) / 320); setSlider(from + (to - from) * ease(k)); glideRaf = k < 1 ? requestAnimationFrame(step) : 0; };
  glideRaf = requestAnimationFrame(step);
}
function reveal() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setSlider(50);
  const seq = [[100, 0], [8, 1100], [8, 1700], [50, 2500]], t0 = performance.now(), ease = (x) => 1 - Math.pow(1 - x, 3);
  $("#compare").classList.add("revealing");
  const step = (now) => {
    const tt = now - t0; let i = 1;
    while (i < seq.length - 1 && tt > seq[i][1]) i++;
    const [v0, a] = seq[i - 1], [v1, b] = seq[i], k = Math.min(1, Math.max(0, (tt - a) / (b - a)));
    setSlider(v0 + (v1 - v0) * ease(k));
    if (tt < seq[seq.length - 1][1]) revealRaf = requestAnimationFrame(step); else stopReveal();
  };
  setSlider(100);
  revealRaf = requestAnimationFrame(step);
}
// ---------- ожидание: шаги с цифрами из сметы, полоса по настоящему времени рисования ----------
const RT_KEY = "remont:rt2"; // 23.12: рисует Google, 20–40 с — прежние замеры (около 10 с) не годятся
function renderEta() {
  try { const a = JSON.parse(localStorage.getItem(RT_KEY) || "[]").filter((x) => typeof x === "number" && x > 2 && x < 150); if (a.length) return Math.min(75, Math.max(5, a.reduce((p, x) => p + x, 0) / a.length)); } catch {}
  return 45; // 24.12: на живом сайте вышло 59 с — обещать 30 рано
}
function noteRenderTime(sec) {
  if (!(sec > 2 && sec < 150)) return;
  try { const a = JSON.parse(localStorage.getItem(RT_KEY) || "[]"); localStorage.setItem(RT_KEY, lsJSON([...(Array.isArray(a) ? a : []).filter((x) => typeof x === "number"), Math.round(sec * 10) / 10].slice(-5))); } catch {}
}
let busyTick = 0;
function fitBusy() {
  const el = $("#busy"), bz = el.querySelector(".bz");
  if (el.hidden) return;
  el.classList.remove("tight", "tiny", "micro");
  const fits = () => bz.offsetHeight <= el.clientHeight - 12; // у .busy в тесном режиме отступ 6 px
  if (!fits()) el.classList.add("tight");
  if (!fits()) el.classList.add("tiny");
  if (!fits()) el.classList.add("micro"); // панорама 3:1 на 320 px — без строки-подсказки
}
// фото «до» догружается уже после начала анализа — высота картинки меняется, окошко подстраиваем
if (window.ResizeObserver) { let raf = 0; new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (S.busyMode) fitBusy(); }); }).observe(document.querySelector("#compare")); } // r45 ios №3: классы меняем в следующем кадре — без «ResizeObserver loop…»
else addEventListener("resize", () => { if (S.busyMode) fitBusy(); });
function busyView(fresh = false) {
  clearInterval(busyTick); busyTick = 0;
  const mode = S.busyMode, L = t();
  if (!mode) return;
  // цифры — только после анализа и не по размерам «по умолчанию» (анализ не удался — человек вводит сам)
  const r = S.results?.[S.tier], known = mode === "rendering" && !!r && !S.manual;
  const g = known ? geometry(S.inp) : null;
  const steps = [
    [mode === "analyzing" ? L.analyzing : L.bzRoom, known ? (() => { const ri = S.rendering && S.renderGen === S.gen && S.renderInp ? S.renderInp : S.inp; return `${L.rooms[ri.room] || ""} · ${fmtNum(ri.width)}\u00a0×\u00a0${fmtNum(ri.length)}\u00a0м`; })() : ""], // комнату — ту, что рисуется (r41 №10)
    [L.bzArea, known ? L.bzAreas(fmtNum(g.floor), fmtNum(g.walls)) : ""],
    [L.bzPrice, known && r.total > 0 ? "≈\u00a0" + fmt(r.total) : ""],
    [L.bzDraw, ""],
  ];
  // 21.12: пока смотрю на фото, «Рисую ремонт» в списке не показываем — рисование начнётся только по кнопке «Нарисовать» (иначе кажется, что уже рисую)
  if (mode === "analyzing") steps.pop();
  const cur = mode === "analyzing" ? 0 : 3;
  const ol = $("#bzSteps");
  ol.classList.toggle("fresh", fresh);
  ol.innerHTML = steps.map(([a, b], i) => `<li class="${i < cur ? "ok" : i === cur ? "on" : ""}" style="--d:${(i * 0.28).toFixed(2)}s"><span>${esc(a)}</span>${b ? `<b>${esc(b)}</b>` : ""}</li>`).join("");
  const bar = $("#bzBar");
  bar.hidden = mode !== "rendering";
  if (mode !== "rendering") { $("#busyText").textContent = ""; fitBusy(); return; }
  const tick = () => {
    if (S.busyMode !== "rendering") return;
    // ещё дорисовывается картинка прошлого фото — отсчёт не про эту комнату: полоса стоит в начале
    if (S.renderGen !== S.gen) { bar.firstChild.style.transform = "scaleX(0.04)"; $("#busyText").textContent = L.rendering; return; }
    const eta = renderEta(), el = Math.max(0, (Date.now() - (S.renderT0 || Date.now())) / 1000);
    // r45 №3: сервер уже ответил, картинка качается — полоса и текст по скачанным байтам (шагом 10 %, живая область не тараторит)
    const dl = S.dl && S.dl.gen === S.gen ? S.dl : null, fr = dl && dl.total ? Math.min(1, dl.got / dl.total) : 0;
    const pt = el < eta ? (0.9 * el) / eta : 0.9 + 0.08 * (1 - Math.exp(-(el - eta) / 8));
    if (dl && dl.p0 == null) dl.p0 = Math.min(pt, 0.9); // полоса не прыгает назад: докачка — от того места, где стояла
    const p = dl ? dl.p0 + (0.99 - dl.p0) * fr : pt;
    bar.firstChild.style.transform = `scaleX(${p.toFixed(3)})`;
    const txt = (dl ? L.bzLoad(dl.total ? Math.floor(fr * 10) * 10 : null) : el < eta - 0.5 ? L.bzLeft(Math.ceil(eta - el)) : el > eta + 10 ? L.renderSlow : L.bzAlmost) + (S.pending ? " · " + L.bzQueue : "");
    if ($("#busyText").textContent !== txt) $("#busyText").textContent = txt; // переписывали 4 раза в секунду внутри живой области
  };
  tick(); busyTick = setInterval(tick, 250);
  fitBusy();
}
function busy(mode) {
  const was = S.busyMode;
  S.busyMode = mode || null;
  $("#busy").hidden = !mode;
  busyView(!!mode && mode !== was);
}
// ---------- точки-детали: что сделано на картинке, сколько стоит по смете и почему так ----------
const spotSig = (src) => (typeof src === "string" && src.length > 100 ? src.length + ":" + src.slice(-48) : "");
const SPOT_K = ["walls", "floor", "lights", "bed", "sofa", "table", "tv", "kitchen", "toilet", "sink", "chairs", "plants", "wardrobe", "rug", "bath", "doors", "shelves"];
const cleanSpots = (a) => a.filter((p) => SPOT_K.includes(p?.k) && p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100).slice(0, 6).map((p) => ({ k: p.k, x: +p.x, y: +p.y }));
const curSpots = () => S.spots[spotSig(curRender())] || [];
// строки сметы, из которых складывается эта часть комнаты
const SPOT_IDS = {
  walls: ["plaster_walls", "putty_walls", "paint_walls", "wallpaper_hang", "molding_mount", "plaster", "putty", "primer", "paint", "wallpaper", "wallpaper_glue", "molding"],
  floor: ["screed", "screed_mix", "waterproof", "laminate_lay", "skirting_mount", "laminate", "underlay", "skirting", "floor_tile"],
  lights: ["light_install", "stretch_ceiling", "spotlight", "lamp", "bath_light", "putty_ceiling", "paint_ceiling"],
  doors: ["door_install", "door"],
};
const SURF = new Set(["walls", "floor", "lights"]);
const SPOT_WORK = { walls: "walls", floor: "floor", lights: "ceiling", doors: "doors" }; // точка → работа «Улучшить»
function spotSum(k, r) {
  const ids = new Set(SPOT_IDS[k] || []);
  const sumOf = (f) => r.labor.filter(f).reduce((a, x) => a + x.sum, 0) + (r.laborOnly ? 0 : r.materials.filter(f).reduce((a, x) => a + x.sum, 0));
  let s = sumOf((x) => ids.has(x.id));
  // плитка одной строкой на стены и пол (санузел, фартук + плиточный пол): укладку, клей и затирку делим по площади
  const lay = r.labor.find((x) => x.id === "tile_lay");
  if (lay && (k === "walls" || k === "floor")) {
    const fl = r.materials.some((m) => m.id === "floor_tile") ? Math.min(1, geometry(S.inp).floor / (lay.qty || 1)) : 0;
    s += (k === "floor" ? fl : 1 - fl) * sumOf((x) => ["tile_lay", "tile_glue", "grout"].includes(x.id));
    if (k === "walls") s += sumOf((x) => x.id === "tile");
  }
  // краска, шпаклёвка и грунт куплены на стены и потолок вместе: каждой точке — её доля по площади (круг 53)
  const ceil = r.labor.filter((x) => x.id === "putty_ceiling" || x.id === "paint_ceiling");
  if (ceil.length && (k === "walls" || k === "lights")) for (const [m, wl, cl] of [["paint", ["paint_walls"], ["paint_ceiling"]], ["putty", ["putty_walls"], ["putty_ceiling"]], ["primer", ["paint_walls", "wallpaper_hang"], ["paint_ceiling"]]]) {
    const q = (a) => r.labor.filter((x) => a.includes(x.id)).reduce((n, x) => n + x.qty, 0), c = q(cl), v = q(wl), sum = sumOf((x) => x.id === m);
    if (c > 0 && sum) s += (k === "lights" ? 1 : -1) * sum * (c / (c + v));
  }
  return Math.round(s);
}
// работа точки в смете? улучшение — отмеченные работы; иначе — галочки сметы
function spotInScope(k) {
  if (improveView()) { const w = haveWorks().w; return k === "lights" ? w.includes("ceiling") || w.includes("electric") : w.includes(SPOT_WORK[k]); }
  const sc = { ...defaultScope(S.inp), ...(S.inp.scope || {}) };
  return k === "walls" ? !!(sc.walls || sc.apron) : k === "floor" ? !!sc.floor : k === "lights" ? !!(sc.ceiling || sc.electric) : k === "doors" ? !!sc.doors : true;
}
function spotShop(k) {
  const room = LOOK_ROOM[S.inp.room] ? S.inp.room : "other", s = LOOK_STYLE[S.style] || LOOK_STYLE.scandi;
  const own = { kitchen: "кухонный гарнитур " + s.wood, toilet: "унитаз подвесной", bath: "ванна акриловая", sink: "тумба с раковиной " + s.wood, plants: "кашпо напольное", chairs: "стулья " + s.chairs };
  if (own[k]) return own[k];
  const lk = { tv: "tvstand", shelves: "shelf", table: room === "kitchen" ? "dining" : ["kids", "office"].includes(room) ? "desk" : "coffee", bed: room === "kids" ? "kidbed" : "bed" }[k] || k;
  const f = Object.values(LOOK_ROOM).flat().find(([x]) => x === lk);
  return f ? f[1](s) : "";
}
function spotInfo(k) {
  const L = t(), sp = L.spot, bath = S.inp.room === "bathroom";
  // картинка «улучшения», а смета «С нуля» — суммы берём из сметы улучшения: она и нарисована
  const r = improveView() && havePick() === "full" && S.prices ? estimate(haveVariants().improve, S.tier, S.prices) : S.results?.[S.tier];
  const ceilOn = improveView() ? haveWorks().w.includes("ceiling") : !!{ ...defaultScope(S.inp), ...(S.inp.scope || {}) }.ceiling;
  const wp = !!r?.materials.some((m) => m.id === "wallpaper"), tileF = bath || !!r?.materials.some((m) => m.id === "floor_tile"), stretch = !!(r?.materials.some((m) => m.id === "stretch_ceiling") || r?.labor.some((m) => m.id === "stretch_ceiling"));
  const sc0 = { ...defaultScope(S.inp), ...(S.inp.scope || {}) }, apronOnly = k === "walls" && !improveView() && !bath && !sc0.walls && !!sc0.apron; // отмечен только фартук
  const name = apronOnly ? L.scopes.apron : k === "walls" ? (bath ? sp.wallsTile : wp ? sp.wallsWp : sp.wallsPaint) : k === "floor" ? (tileF ? sp.floorTile : sp.floorLam) : sp.names[k];
  const plusApron = k === "walls" && !bath && !apronOnly && !!r?.labor.some((l) => l.id === "tile_lay") && !!r?.materials.some((m) => m.id === "tile"); // в сумме точки и плитка фартука — называем её (круг 71)
  const why = apronOnly ? "" : k === "walls" ? (bath ? sp.why.wallsTile : wp ? sp.why.wallsWp : sp.why.wallsPaint) : k === "floor" ? (tileF ? sp.why.floorTile : sp.why.floorLam) : k === "lights" ? (!ceilOn ? "" : stretch ? sp.why.stretch : sp.why.ceilPaint) : (improveView() && ["toilet", "bath", "sink"].includes(k) ? "" : sp.why[k]) || sp.styleWhy(L.styles[S.style], sp.styleNote[S.style] || "");
  let price = "", shop = "";
  if (SPOT_IDS[k]) {
    const on = spotInScope(k);
    if (!on && improveView()) return { name: sp.keptNames[k], why: "", price: sp.kept, shop: "" }; // прежняя отделка: что там лежит — не знаем
    const sum = r && on ? spotSum(k, r) : 0;
    price = sum > 0 ? sp.inSmeta(fmt(Math.round(sum / 100) * 100), !!r.laborOnly) : sp.noSmeta; // ≈ — до сотен, как приблизительная сумма
  } else {
    price = ["toilet", "bath", "sink"].includes(k) ? sp.plumbing : sp.furniture; const q = spotShop(k);
    if (q) shop = `<a href="${kaspiSearch(q)}" target="_blank" rel="noopener nofollow">${esc(sp.kaspi)}</a>`;
  }
  return { name: name + (plusApron ? L.andApron : ""), why: SPOT_IDS[k] && !spotInScope(k) ? "" : why, price, shop }; // работы нет в смете — и объяснять нечего
}
var spotOpen = ""; // var: recalc читает её и до этой строки
// сменили уровень или галочки — сумма в открытой карточке точки тоже
function refreshSpotCard() { if (spotOpen && !$("#spotCard").hidden) { const k = spotOpen; spotOpen = ""; showSpot(k); } }
function renderSpotsBtn() {
  const b = $("#spotsBtn"); if (!b) return;
  b.hidden = !curSpots().length || $("#compare").classList.contains("single");
}
function spotsOff() {
  const c = $("#compare"); if (!c || !c.classList.contains("spots-on")) return;
  c.classList.remove("spots-on"); $("#spotLayer").hidden = true; $("#spotCard").hidden = true; spotOpen = ""; spotFit();
  for (const b of document.querySelectorAll("#spotLayer .spot")) b.setAttribute("aria-expanded", "false");
  $("#spotsBtn").setAttribute("aria-pressed", "false"); $("#spotsBtn span").textContent = t().spotsBtn;
}
function spotsOn() {
  const pts = curSpots(); if (!pts.length) return;
  stopReveal(); setSlider(0); // вся картинка «после»
  $("#compare").classList.add("spots-on"); $("#spotLayer").hidden = false;
  $("#spotsBtn").setAttribute("aria-pressed", "true"); $("#spotsBtn span").textContent = t().spotsHide;
  setHTML($("#spotLayer"), pts.map((p, i) => `<button type="button" class="spot" data-spot="${p.k}" aria-expanded="false" aria-label="${esc(spotInfo(p.k).name)}">${i + 1}</button>`).join(""));
  placeSpots(); track("spots_open");
}
// картинка обрезана (object-fit: cover) — проценты пересчитываем в точки на видимой части
function placeSpots() {
  const lay = $("#spotLayer"), im = $("#imgAfter"); if (!lay || lay.hidden) return;
  const box = $("#compare").getBoundingClientRect(), nw = im.naturalWidth || 1, nh = im.naturalHeight || 1;
  const k = Math.max(box.width / nw, box.height / nh), dw = nw * k, dh = nh * k, ox = (box.width - dw) / 2, oy = (box.height - dh) / 2;
  const taken = []; let shown = 0; // номера — по видимым точкам подряд (r44 №14: было «4, 5, 6»)
  for (const b of lay.querySelectorAll(".spot")) {
    const p = curSpots().find((x) => x.k === b.dataset.spot); if (!p) continue;
    const x = ox + (p.x / 100) * dw, y = oy + (p.y / 100) * dh;
    // за краем видимой части — не показываем; у нижнего края — чуть выше, над кнопками «Крупно» и «Что тут сделано»
    // стены, пол и потолок тянутся за край — точку подвигаем внутрь; вещь за краем — не показываем
    b.hidden = !SURF.has(p.k) && (x < 8 || y < 8 || x > box.width - 8 || y > box.height - 8);
    let L = Math.min(Math.max(x, 22), box.width - 22), T = Math.min(Math.max(y, 22), Math.max(22, box.height - 74));
    for (let i = 0; i < 6 && !b.hidden && taken.some(([a, c]) => Math.hypot(a - L, c - T) < 34); i++) { T += 36; if (T > Math.max(22, box.height - 74)) { T = 22; L = Math.max(22, L - 36); } } // прижатые к краю не ложатся друг на друга
    if (!b.hidden) { taken.push([L, T]); b.textContent = String(++shown); }
    b.style.left = L + "px"; b.style.top = T + "px";
  }
}
// поиск на Kaspi — с городом (Астана 710000000, Алматы 750000000): цены и наличие как обещаем — «в вашем городе» (круг 44)
function kaspiSearch(q) { return `https://kaspi.kz/shop/search/?text=${encodeURIComponent(q)}&c=${CITY[cityId(S.inp.city)].kaspi}`; }
function showSpot(k) {
  const card = $("#spotCard");
  for (const b of document.querySelectorAll("#spotLayer .spot")) b.setAttribute("aria-expanded", String(b.dataset.spot === k && spotOpen !== k));
  if (spotOpen === k) { card.hidden = true; spotOpen = ""; spotFit(); return; }
  spotOpen = k;
  const i = spotInfo(k);
  const others = [...document.querySelectorAll("#spotLayer .spot:not([hidden])")].map((b) => [b.dataset.spot, b.textContent]).filter(([x]) => x !== k);
  const nav = others.length ? `<p class="sc-nav">${esc(t().spot.others)} ${others.map(([x, n]) => `<button type="button" data-goto="${esc(x)}" aria-label="${esc(spotInfo(x).name)}">${n}</button>`).join("")}</p>` : "";
  setHTML(card, `<button type="button" class="sc-x" aria-label="${esc(t().spot.close)}">×</button><h3>${esc(i.name)}</h3><p class="sc-sum">${esc(i.price)}</p>${i.why ? `<p>${esc(i.why)}</p>` : ""}${i.shop ? `<p>${i.shop}</p>` : ""}${nav}`);
  // карточка — на другой половине картинки от точки: не закрывает ни её, ни соседние
  const dot = $(`#spotLayer [data-spot="${k}"]`), box = $("#compare").getBoundingClientRect();
  card.classList.toggle("at-top", !!dot && dot.getBoundingClientRect().top - box.top > box.height / 2);
  card.hidden = false; if (card.dataset.k !== k) card.scrollTop = 0; card.dataset.k = k; spotFit(); track("spot_tap"); // новая точка — с начала текста, а не с места прокрутки прошлой (круг 71)
  // верх карточки ушёл под шапку или низ — под плашку: докручиваем (круг 53)
  { const c = card.getBoundingClientRect(), top = 72, bot = innerHeight - ($("#dock")?.classList.contains("on") ? $("#dock").offsetHeight : 0) - 8, d = c.top < top ? c.top - top : c.bottom > bot ? Math.min(c.bottom - bot, c.top - top) : 0; if (Math.abs(d) > 2) scrollBy({ top: d, behavior: SM() }); }
}
// r45 №2: телефон боком + вертикальное фото — картинка ~150 px шириной, карточка в ней по слову в строке.
// Справа место есть — карточка встаёт рядом с картинкой (у #compare на это время overflow: visible): точки и «Скрыть точки» не закрыты
// шрифт телефона 150–200 %: название в шапке рвалось на «Р… по ф…» в три строки — не влезло, оставляем значок (круг 71)
function fitTop() {
  const s = document.querySelector(".top .brand > span:not(.ai-tag)"), top = document.querySelector(".top"); if (!s || !top) return;
  top.classList.remove("tight"); const r = s.getBoundingClientRect(), h = top.getBoundingClientRect();
  top.classList.toggle("tight", r.width > 2 && (s.scrollWidth > s.clientWidth + 1 || r.top < h.top - 1 || r.bottom > h.bottom + 1));
}
addEventListener("resize", fitTop); addEventListener("load", fitTop); document.fonts?.ready?.then(fitTop);
const spotMore = () => { const c = $("#spotCard"); if (c) c.classList.toggle("more", !c.hidden && c.scrollHeight - c.scrollTop - c.clientHeight > 12); };
function spotFit() {
  const card = $("#spotCard"), c = $("#compare"); if (!card || !c) return;
  const box = c.getBoundingClientRect(), open = !card.hidden && c.classList.contains("spots-on");
  const out = open && box.width < 260 && innerWidth - box.right - 22 >= 240;
  c.classList.toggle("spot-out", out); card.classList.toggle("out", out);
  card.style.width = out ? Math.min(360, innerWidth - box.right - 22) + "px" : "";
  spotMore();
  // 21.12: точки, которые карточка закрывает наполовину, прячем — торчащие из-под края кружки с цифрами выглядят сломанными (их номера есть в «Другие точки»)
  const cr = open && !out ? card.getBoundingClientRect() : null;
  for (const d of document.querySelectorAll("#spotLayer .spot")) { const r = d.getBoundingClientRect(); d.classList.toggle("under", !!cr && r.right > cr.left - 4 && r.left < cr.right + 4 && r.bottom > cr.top - 4 && r.top < cr.bottom + 4); }
}
// шторка «было/стало» тянется пальцем или мышью вбок — на столько, на сколько протянули: тап её не переносит,
// дрожь пальца (< 8 px) не двигает, вертикальное движение — прокрутка страницы, а не шторка
function dragBA(c, o) {
  let id = null, sx = 0, sy = 0, sv = 50, drag = false, wpx = 1;
  const stop = () => { if (drag) { c.classList.remove("dragging"); o.end?.(); } id = null; drag = false; };
  c.addEventListener("dragstart", (e) => { if (e.target.tagName === "IMG") e.preventDefault(); }); // мышью: браузер иначе тащит саму картинку и шторка не двигается
  c.addEventListener("pointerdown", (e) => {
    if (e.button > 0 || id !== null || (o.can && !o.can(e))) return;
    id = e.pointerId; sx = e.clientX; sy = e.clientY; sv = o.get(); drag = false; wpx = c.getBoundingClientRect().width || 1;
  });
  c.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!drag) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { id = null; return; } // это прокрутка страницы
      if (Math.abs(dx) < 8) return;
      drag = true; o.start?.(); c.classList.add("dragging"); sx = e.clientX; // от текущего места — без скачка на первые 8 px
      try { c.setPointerCapture(id); } catch {}
      return;
    }
    e.preventDefault();
    o.set(Math.max(0, Math.min(100, sv + ((e.clientX - sx) / wpx) * 100)));
  });
  // lostpointercapture от картинки (палец сначала захвачен ею) всплывает сюда при перехвате — это не конец жеста
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) c.addEventListener(ev, (e) => { if (e.pointerId === id && (ev !== "lostpointercapture" || e.target === c)) stop(); });
}
function setSlider(v) {
  $("#slider").value = v; $("#compare").dataset.v = v;
  const c = $("#compare"); c.classList.toggle("show-before", v >= 95);
  c.querySelector(".tag-l")?.setAttribute("aria-pressed", String(v >= 95)); c.querySelector(".tag-r")?.setAttribute("aria-pressed", String(v <= 5));
  $("#afterWrap").style.clipPath = `inset(0 0 0 ${v}%)`;
  $("#handle").style.left = `clamp(1.5px, ${v}%, calc(100% - 1.5px))`;
  { const W = $("#compare").clientWidth, sp = $("#handle span"); if (W && sp) { const px = (v / 100) * W; sp.style.translate = `${Math.round(Math.max(24, Math.min(W - 24, px)) - px)}px 0`; } } // у края кружок не режется пополам
  $("#slider").setAttribute("aria-valuetext", t().sliderText(100 - Math.round(v)));
}

// ---------- карточка «до/после» ----------
async function makeCard() {
  const L = t(), r = S.results[S.tier];
  const W = 1080, H = 1920, c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d"); x.imageSmoothingQuality = "high";
  await document.fonts?.ready;
  x.fillStyle = "#1f1c18"; x.fillRect(0, 0, W, H);
  x.fillStyle = "#fff"; x.font = "800 46px Inter, sans-serif"; x.textBaseline = "alphabetic";
  x.fillText(L.title, 60, 108);
  x.fillStyle = "#c9603f"; roundRect(x, W - 60 - 64, 66, 64, 64, 14); x.fill();
  x.fillStyle = "#1f6b57"; x.beginPath(); x.moveTo(W - 124, 66); x.lineTo(W - 60, 66); x.lineTo(W - 124, 130); x.closePath(); x.fill();
  const before = await img(S.photo.url);
  const after = curRender() ? await img(curRender()) : null;
  // фото в рамке: если обрезать надо немного (до 20 %) — заполняем рамку целиком, иначе вписываем с полями
  const pic = (im, bx, by, bw, bh, r) => {
    x.save(); roundRect(x, bx, by, bw, bh, r); x.clip(); x.fillStyle = "#3a352f"; x.fillRect(bx, by, bw, bh);
    if (im) { const kf = Math.min(bw / im.width, bh / im.height), kc = Math.max(bw / im.width, bh / im.height), k = kc / kf <= 1.25 ? kc : kf;
      if (k === kf) { // поля: заполняем размытой копией (круг 47 — квадратное фото оставляло пустую полосу в четверть карточки)
        const cw = im.width * kc, ch = im.height * kc;
        x.save(); x.filter = "blur(28px) brightness(.55)"; x.drawImage(im, bx + (bw - cw) / 2, by + (bh - ch) / 2, cw, ch); x.restore();
        if (!("filter" in x)) { x.fillStyle = "rgba(31,28,24,.55)"; x.fillRect(bx, by, bw, bh); } // Safari без filter — хотя бы затемнить
      }
      const iw = im.width * k, ih = im.height * k; x.drawImage(im, bx + (bw - iw) / 2, by + (bh - ih) / 2, iw, ih); x.restore(); return Math.max(by, by + (bh - ih) / 2); }
    x.restore(); return by;
  };
  const tag = (label, tx, ty, color, px = 34) => {
    x.font = `700 ${px}px Inter, sans-serif`;
    const tw = x.measureText(label).width + px * 1.2;
    x.fillStyle = color; roundRect(x, tx, ty, tw, px * 1.65, px * 0.82); x.fill();
    x.fillStyle = "#fff"; x.fillText(label, tx + px * 0.6, ty + px * 1.18);
  };
  // «Нарисовано ИИ» — справа в той же строке, что «Стало»; не влезло — строкой ниже
  const aiTag = (top, label) => {
    x.font = "700 34px Inter, sans-serif"; const lw = x.measureText(label).width + 34 * 1.2;
    x.font = "700 30px Inter, sans-serif"; const aw = x.measureText(L.aiMade).width + 30 * 1.2, fits = 84 + lw + 16 + aw <= 996;
    tag(L.aiMade, fits ? 996 - aw : 84, fits ? top + 27 : top + 90, "rgba(0,0,0,.6)", 30); return fits ? 90 : 150;
  };
  const box = (im, y, h, label, color) => { const top = pic(im, 60, y, 960, h, 28); tag(label, 84, top + 24, color); return top; }; // плашка — на самом фото, не на поле
  // вертикальное фото (телефон держали прямо): «Стало» крупно на всю карточку, «Было» — вставкой в углу.
  // В двух горизонтальных рамках оно занимало половину ширины, по бокам — пустые полосы (круг 47)
  const tall = after && before.height > before.width * 0.85; // и квадратное — в двух широких рамках тоже были полосы
  if (tall) {
    const ah = 1390;
    const at = pic(after, 60, 160, 960, ah, 28), ab = 2 * 160 + ah - at; // где само фото (у квадратного сверху и снизу размытые поля)
    const al = `${L.after.toUpperCase()} · ${L.styles[S.style]}`; tag(al, 84, at + 24, "#1f6b57"); const low = aiTag(at, al);
    const iw = 330, ih = Math.min(Math.round(ah * 0.42), Math.round(iw * before.height / before.width)), ix = 84, iy = Math.max(at + low, ab - ih - 24);
    x.fillStyle = "#fff"; roundRect(x, ix - 6, iy - 6, iw + 12, ih + 12, 24); x.fill();
    pic(before, ix, iy, iw, ih, 18);
    tag(L.before.toUpperCase(), ix + 14, iy + 14, "rgba(0,0,0,.6)", 26);
  } else if (after) {
    box(before, 160, 680, L.before.toUpperCase(), "rgba(0,0,0,.6)");
    const al = `${L.after.toUpperCase()} · ${L.styles[S.style]}`; aiTag(box(after, 870, 680, al, "#1f6b57"), al);
  } else {
    box(before, 160, 1390, L.now.toUpperCase(), "rgba(0,0,0,.6)");
  }
  x.fillStyle = "#bdb4a7"; x.font = "500 36px Inter, sans-serif";
  x.fillText(`${L.rooms[S.inp.room]} · ${fmtNum(r.geo.floor)} м² · ${L[S.inp.city]}`, 60, 1622);
  if (r.total > 0) {
    x.fillStyle = "#fff"; x.font = "800 96px Inter, sans-serif";
    x.fillText("≈\u00a0" + fmt(r.total), 60, 1726);
    x.fillStyle = "#e8b49f"; x.font = "600 36px Inter, sans-serif";
    x.fillText(`${L.tiers[S.tier]} · ${L.days(r.days).replace(/≈\s/, "")}${r.laborOnly ? ` · ${L.laborShort}` : ""}`, 60, 1786);
  } else { // смета пустая: есть картинка — её стиль, нет — вопрос «как будет после ремонта?»
    const big = curRender() ? L.styles[S.style] : L.videoHook;
    let px = 72; do { x.font = `800 ${px}px Inter, sans-serif`; } while (x.measureText(big).width > 960 && --px > 30);
    x.fillStyle = "#fff"; x.fillText(big, 60, 1726);
  }
  x.fillStyle = "#8f877b"; x.font = "500 32px Inter, sans-serif";
  x.fillText(isLocal() ? SITE : location.host, 60, 1870);
  const b = await toJpeg(c, 0.9);
  return b && after ? aiMeta(b) : b;
}
function roundRect(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
// Safari: onload уже пришёл, а на холст картинка ещё не рисуется — «после» с пометкой выходила чёрной; ждём decode, но не дольше 3 с (круг 68)
const img = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => { setTimeout(() => ok(i), 3000); (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => ok(i)); }; i.onerror = no; i.src = src; });

// Safari на iOS открывает «Поделиться» только сразу после нажатия: если перед share() долго ждать сборку карточки,
// он отвечает NotAllowedError. Поэтому карточку собираем заранее и по нажатию берём готовую.
// всё, что напечатано на карточке: сумма округлена до тысячи, поэтому площадь — отдельно
const cardKey = () => JSON.stringify([S.gen, S.lang, S.tier, S.style, S.inp.room, S.inp.city, S.results?.[S.tier]?.total, S.results?.[S.tier]?.days, S.results?.[S.tier]?.geo.floor, (curRender() || "").slice(-24)]);
let cardTimer = 0;
function scheduleCard() {
  clearTimeout(cardTimer);
  if (!S.photo || !S.results || !navigator.canShare) return;
  cardTimer = setTimeout(async () => {
    const key = cardKey();
    try { const blob = await makeCard(); if (key === cardKey()) S.card = { key, blob }; } catch {}
  }, 900);
}

// ---------- ролик «до/после» (8 с, 720×1280) — собирается в браузере из фото и картинки, без сервера и без AI ----------
const VIDEO_OK = (() => { try { return typeof MediaRecorder === "function" && typeof HTMLCanvasElement.prototype.captureStream === "function"; } catch { return false; } })();
function videoType() {
  for (const v of ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]) { try { if (MediaRecorder.isTypeSupported(v)) return v; } catch {} }
  return "";
}
// ---------- как на картинке: вещи стиля и комнаты → поиск Kaspi ----------
// слова поиска по стилю (как их ищут на Kaspi); комната задаёт набор мебели
const LOOK_STYLE = {
  scandi: { wood: "белый дуб", sofa: "светло-серый", rug: "светлый геометрия", chairs: "скандинавские", floor: "светлый дуб", paint: "белая матовая", curtains: "лен светлые", light: "светильник скандинавский", decor: "постер скандинавский", bedding: "лен", lamp: "скандинавский", extra: ["plants"] },
  neoclassic: { wood: "неоклассика белый", sofa: "велюровый", rug: "классический бежевый", chairs: "велюровые", floor: "светлый дуб", paint: "бежевая матовая", curtains: "бархатные", light: "люстра неоклассика латунь", decor: "зеркало в раме золото", bedding: "сатин", lamp: "латунь", extra: ["molding"] },
  minimal: { wood: "натуральное дерево", sofa: "бежевый", rug: "бежевый ворсовый", chairs: "дерево", floor: "дуб натуральный", paint: "теплый бежевый матовая", curtains: "бежевые блэкаут", light: "светильник потолочный дерево", decor: "ваза керамика", bedding: "бежевый лен", lamp: "дерево", extra: ["plants"] },
  loft: { wood: "лофт темное дерево металл", sofa: "коньячный экокожа", rug: "серый", chairs: "лофт металлические", floor: "темный дуб", paint: "светло-серая матовая", curtains: "серые блэкаут", light: "светильник лофт черный", decor: "кашпо напольное большое", bedding: "серый сатин", lamp: "лофт черный", extra: ["plants"] },
  modern: { wood: "орех", sofa: "серый", rug: "серый короткий ворс", chairs: "современные серые", floor: "светлый дуб широкий", paint: "светло-серая матовая", curtains: "серые", light: "светильник потолочный современный черный", decor: "ваза современная", bedding: "серый", lamp: "черный современный", extra: ["plants"] },
  provence: { wood: "прованс белый", sofa: "бежевый лен", rug: "бежевый хлопок", chairs: "прованс белые", floor: "беленый дуб", paint: "белая теплая матовая", curtains: "прованс лен", light: "люстра прованс", decor: "сухоцветы лаванда", bedding: "прованс хлопок", lamp: "прованс абажур", extra: [] },
  artdeco: { wood: "арт деко", sofa: "изумрудный велюр", rug: "геометрия золото", chairs: "велюровые изумрудные", floor: "дуб натуральный", paint: "кремовая матовая", curtains: "бархатные изумрудные", light: "люстра шар латунь", decor: "зеркало круглое латунь", bedding: "сатин изумрудный", lamp: "латунь", extra: [] },
  kazakh: { wood: "светлое дерево", sofa: "песочный", rug: "текемет", chairs: "дерево", floor: "светлый дуб", paint: "белая теплая матовая", curtains: "песочные", light: "светильник дерево", decor: "ваза керамика", bedding: "хлопок", lamp: "дерево", extra: ["ornament", "textile"] },
};
const LOOK_ROOM = {
  bedroom: [["bed", (s) => "кровать двуспальная " + s.wood], ["nightstand", (s) => "тумба прикроватная " + s.wood], ["wardrobe", (s) => "шкаф распашной " + s.wood], ["bedding", (s) => "постельное белье " + s.bedding], ["curtains", (s) => "шторы " + s.curtains]],
  living: [["sofa", (s) => "диван " + s.sofa], ["coffee", (s) => "журнальный столик " + s.wood], ["tvstand", (s) => "тумба под телевизор " + s.wood], ["rug", (s) => "ковер " + s.rug], ["lamp", (s) => "торшер " + s.lamp], ["curtains", (s) => "шторы " + s.curtains]],
  kitchen: [["dining", (s) => "стол обеденный " + s.wood], ["chairs", (s) => "стулья " + s.chairs], ["curtains", (s) => "шторы для кухни " + s.curtains]],
  bathroom: [["vanity", (s) => "тумба с раковиной " + s.wood], ["mirror", () => "зеркало для ванной с подсветкой"], ["towels", () => "полотенца набор"]],
  hallway: [["bench", (s) => "банкетка " + s.wood], ["mirror", () => "зеркало напольное"], ["hanger", (s) => "вешалка напольная " + s.wood]],
  kids: [["kidbed", (s) => "кровать детская " + s.wood], ["desk", (s) => "стол письменный детский " + s.wood], ["rug", () => "ковер детский"], ["shelf", (s) => "стеллаж " + s.wood]],
  office: [["desk", (s) => "стол письменный " + s.wood], ["officechair", () => "кресло офисное"], ["shelf", (s) => "стеллаж " + s.wood], ["desklamp", (s) => "лампа настольная " + s.lamp]],
  other: [["sofa", (s) => "диван " + s.sofa], ["rug", (s) => "ковер " + s.rug], ["shelf", (s) => "стеллаж " + s.wood]],
};
const LOOK_COMMON = { floor: (s) => "ламинат " + s.floor, paint: (s) => "краска интерьерная " + s.paint, light: (s) => s.light, plants: () => "кашпо напольное", decor: (s) => s.decor, molding: () => "молдинги для стен", ornament: () => "панно казахский орнамент", textile: () => "сырмак" };
const LOOK_WALL = { warm_white: "теплая белая", beige: "бежевая", greige: "серо-бежевая", sage: "зеленая шалфей", blue_grey: "серо-голубая", terracotta: "терракотовая", graphite: "графит темно-серая" };
// «Как в стиле»: в «Улучшении» стены рисуются этим цветом (STYLE_WALL_IMP в воркере) — и краску ищем такую же, а не акцентную
const LOOK_WALL_AUTO = { scandi: "светло-серая теплая", neoclassic: "серо-бежевая", kazakh: "песочная", minimal: "светло-бежевая", loft: "светло-серая", modern: "светло-серая", provence: "теплая белая", artdeco: "кремовая" };
function renderShopLook(show) {
  const box = $("#shopLook"); if (!box || !$("#lookList")) return;
  box.hidden = !show;
  if (!show) return;
  const L = t(), base = LOOK_STYLE[S.style] || LOOK_STYLE.scandi, room = LOOK_ROOM[S.inp.room] ? S.inp.room : "other";
  const wall = improveView() ? LOOK_WALL[design().wall] || LOOK_WALL_AUTO[S.style] : null, s = wall ? { ...base, paint: wall + " матовая" } : base;
  const improve = improveView(); // как на картинке: в виде «Улучшение» пол прежний (не по варианту в смете)
  const fw = improve ? haveWorks() : fullWorks(), on = new Set(fw.w); // пол и стены — как на картинке: что выбрано и чем (плитка/ламинат, обои/краска)
  const floorIt = room === "bathroom" || !on.has("floor") ? [] : fw.ft === "tile" ? [["tileFloor", "керамогранит для пола матовый"]] : [["floor", LOOK_COMMON.floor(s)]];
  const wallIt = room === "bathroom" || !(on.has("walls") || (improve && design().wall !== "auto")) ? [] : on.has("walls") && fw.wf === "wallpaper" ? [["wallpaper", "обои флизелиновые " + (wall || "светлые")]] : [["paint", LOOK_COMMON.paint(s)]];
  const items = [...LOOK_ROOM[room].map(([k, q]) => [k, q(s)]), ...floorIt, ...wallIt,
    ["light", room === "bathroom" ? "светильник для ванной влагозащищенный" : LOOK_COMMON.light(s)], ...s.extra.filter((k) => (k !== "molding" || (!improve && on.has("walls"))) && !(room === "bathroom" && ["molding", "textile"].includes(k))).map((k) => [k, LOOK_COMMON[k](s)]), ["decor", LOOK_COMMON.decor(s)]];
  const seen = new Set();
  const html = items.filter(([k]) => !seen.has(k) && seen.add(k)).map(([k, q]) => `<li><a href="${kaspiSearch(q)}" target="_blank" rel="noopener nofollow" data-look="${k}">${esc(L.look[k] || k)}</a></li>`).join("");
  setHTML($("#lookList"), html);
}
function renderVideoBtn() {
  const b = $("#videoBtn"); if (!b) return;
  const look = !!(S.photo && curRender() && S.results && !(S.shared && S.example) && !$("#compare").classList.contains("single"));
  renderShopLook(look);
  b.hidden = !VIDEO_OK || !look || (INAPP && !canFiles(new File(["x"], "a.mp4", { type: "video/mp4" }))); // собрать ролик и не дать его сохранить — хуже, чем не предлагать
  $("#videoBtnT").textContent = S.videoBusy ? t().videoMaking : t().videoBtn; // и при смене языка посреди сборки
}
async function makeVideo() {
  if (S.videoBusy || !S.photo || !curRender() || !S.results) { renderVideoBtn(); return; }
  const type = videoType(), L = t(), nameAt = { room: S.inp.room, style: S.style }; // имя файла — стиль, который записываем, а не выбранный через 8 с
  if (!type) { toast(L.videoNo); return; }
  const btn = $("#videoBtn"), hadFocus = document.activeElement === btn, gen = S.gen;
  S.videoBusy = true; btn.disabled = true; $("#videoBtnT").textContent = L.videoMaking;
  track("video_make");
  try {
    const r = S.results[S.tier], style = L.styles[S.style], host = isLocal() ? SITE : location.host;
    const [before, after] = await Promise.all([img(S.photo.url), img(curRender())]);
    await document.fonts?.ready;
    const W = 720, H = 1280, c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d"); x.imageSmoothingQuality = "high";
    const cover = (im) => { const k = Math.max(W / im.width, H / im.height), w = im.width * k, h = im.height * k; x.drawImage(im, (W - w) / 2, (H - h) / 2, w, h); };
    const tag = (s, X, Y, bg) => { x.font = "800 30px Inter, system-ui, sans-serif"; const w = x.measureText(s).width + 36; x.fillStyle = bg; roundRect(x, X, Y, w, 52, 26); x.fill(); x.fillStyle = "#fff"; x.textBaseline = "middle"; x.fillText(s, X + 18, Y + 27); };
    const ease = (p) => (p < 0 ? 0 : p > 1 ? 1 : p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
    const fit = (s, wt, px, max) => { do { x.font = `${wt} ${px}px Inter, system-ui, sans-serif`; } while (x.measureText(s).width > max && --px > 14); };
    const what = `${L.tiers[S.tier]} · ${L.rooms[S.inp.room]} ${fmtNum(r.geo.floor)} м² · ${L[S.inp.city]}`;
    // «только работа» — сумма без материалов: в ролике это должно быть видно (иначе цена выглядит заниженной)
    const note = r.laborOnly ? `${L.laborShort[0].toUpperCase() + L.laborShort.slice(1)} · ${L.videoNote}` : L.videoNote;
    const tw = (s) => { x.font = "800 30px Inter, system-ui, sans-serif"; return x.measureText(s).width + 36; };
    const afterTag = `${L.after.toUpperCase()} · ${style}`, bw = tw(L.before.toUpperCase()), aw = tw(afterTag), mw = tw(L.aiMade);
    const frame = (ms) => {
      x.textBaseline = "alphabetic";
      // 0–1,2 с «было»; 1,2–4,2 с шторка; 4,2–6,6 с «стало» и смета; 6,6–8 с адрес
      const p = ease((ms - 1200) / 3000), cut = Math.round(W * p), at = W - cut; // at — где шторка
      cover(before);
      if (cut > 0) { x.save(); x.beginPath(); x.rect(at, 0, cut, H); x.clip(); cover(after); x.restore(); }
      if (cut > 0 && cut < W) { x.fillStyle = "#fff"; x.fillRect(at - 3, 0, 6, H); x.beginPath(); x.arc(at, H / 2, 30, 0, 7); x.fill(); x.fillStyle = "#1f1c18"; x.font = "700 30px Inter, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("‹ ›", at, H / 2 + 1); x.textAlign = "left"; }
      // безопасная зона TikTok/Reels: сверху ~8 % — меню, снизу ~25 % — подпись и кнопки
      if (at >= 32 + bw + 12) tag(L.before.toUpperCase(), 32, 112, "rgba(0,0,0,.6)");
      if (ms < 2700) { x.save(); x.globalAlpha = Math.min(1, (2700 - ms) / 300); x.textAlign = "center"; x.textBaseline = "alphabetic"; fit(L.videoHook, 800, 44, W - 60); x.shadowColor = "rgba(0,0,0,.6)"; x.shadowBlur = 16; x.fillStyle = "#fff"; x.fillText(L.videoHook, W / 2, 290); x.restore(); }
      if (cut >= 32 + aw + 12) tag(afterTag, W - 32 - aw, 112, "#1f6b57");
      if (cut >= 32 + mw + 12) tag(L.aiMade, W - 32 - mw, 174, "rgba(0,0,0,.6)"); // закон об ИИ: видно всё время, пока на экране картинка
      if (ms > 4200) {
        const a = Math.min(1, (ms - 4200) / 400);
        x.globalAlpha = a;
        const g = x.createLinearGradient(0, H - 700, 0, H); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.45, "rgba(0,0,0,.72)"); g.addColorStop(1, "rgba(0,0,0,.85)");
        x.fillStyle = g; x.fillRect(0, H - 700, W, 700);
        x.textBaseline = "alphabetic";
        if (r.total > 0) {
          x.fillStyle = "#fff"; x.font = "800 76px Inter, system-ui, sans-serif"; x.fillText("≈\u00a0" + fmt(r.total), 36, H - 430, W - 72);
          x.fillStyle = "#e8b49f"; fit(what, 600, 30, W - 72); x.fillText(what, 36, H - 380);
          x.fillStyle = r.laborOnly ? "#e8b49f" : "rgba(255,255,255,.85)"; fit(note, 500, 26, W - 72); x.fillText(note, 36, H - 340);
        } else { // смета пустая — только стиль и комната
          x.fillStyle = "#fff"; fit(style, 800, 64, W - 72); x.fillText(style, 36, H - 420);
          x.fillStyle = "#e8b49f"; const wr = `${L.rooms[S.inp.room]} · ${L[S.inp.city]}`; fit(wr, 600, 30, W - 72); x.fillText(wr, 36, H - 370);
        }
        x.globalAlpha = 1;
      }
      if (ms > 6600) {
        const a = Math.min(1, (ms - 6600) / 350);
        x.fillStyle = `rgba(31,28,24,${0.88 * a})`; x.fillRect(0, 0, W, H);
        x.globalAlpha = a; x.textAlign = "center"; x.fillStyle = "#fff"; x.textBaseline = "alphabetic";
        x.font = "800 56px Inter, system-ui, sans-serif"; x.fillText(L.videoEnd1, W / 2, H / 2 - 40);
        x.fillStyle = "#e8b49f"; fit(L.videoEnd2, 600, 27, W - 80); x.fillText(L.videoEnd2, W / 2, H / 2 + 14);
        x.fillStyle = "#fff"; x.font = "800 46px Inter, system-ui, sans-serif"; x.fillText(host, W / 2, H / 2 + 100);
        x.textAlign = "left"; x.globalAlpha = 1;
      }
    };
    frame(0);
    const stream = c.captureStream(30), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5e6 }), chunks = [];
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    const stopped = new Promise((ok) => { rec.onstop = ok; });
    const DUR = 8000; rec.start(250);
    const t0 = performance.now();
    await new Promise((ok) => {
      // кадры — по таймеру, а не requestAnimationFrame: тот замирает, если вкладку свернули
      // выбрали другое фото — запись прошлой комнаты бросаем сразу (кнопка освобождается для нового ролика)
      const iv = setInterval(() => { const ms = performance.now() - t0; frame(Math.min(ms, DUR)); if (ms >= DUR + 200 || gen !== S.gen) { clearInterval(iv); ok(); } }, 1000 / 30);
    });
    rec.stop(); await stopped; stream.getTracks().forEach((tr) => tr.stop());
    const blob = await aiMeta(new Blob(chunks, { type: type.split(";")[0] }));
    if (!blob.size || !chunks.length) throw new Error("empty video");
    const file = new File([blob], picName("do-posle", type.startsWith("video/mp4") ? "mp4" : "webm", nameAt), { type: blob.type });
    if (gen !== S.gen) return; // пока писали — выбрали другое фото: ролик прошлой комнаты не нужен
    S.video = file;
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) toast(L.videoReady, { label: L.videoShare, ms: 30000, fn: shareVideo });
    else saveVideo(file);
  } catch (e) {
    if (gen === S.gen) toast(L.videoFail);
  } finally {
    S.videoBusy = false; btn.disabled = false; renderVideoBtn();
    if (hadFocus && !btn.hidden && (document.activeElement === document.body || !document.activeElement)) btn.focus({ preventScroll: true });
  }
}
function picName(kind, ext, meta) {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return [`remont`, kind, meta?.room ?? S.inp?.room, meta?.style ?? S.style, `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`].filter(Boolean).join("-") + "." + ext;
}
async function saveVideo(file) {
  if (await inappSave(file, file.name)) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  // WebM (Firefox, старый Chrome — MediaRecorder без MP4) Reels/TikTok не берут: говорим честно (мелочь r44)
  track("video_save"); if (/webm/i.test(file.type)) toast(t().videoWebm, { ms: 15000 }); else toast(t().videoSaved);
}
async function shareVideo() {
  const file = S.video; if (!file) return;
  track("video_share");
  const R0 = S.results?.[S.tier];
  try { await navigator.share({ files: [file], text: (R0?.total > 0 ? t().videoText : t().videoTextLook) + " " + siteOrigin() + (S.lang === "kk" ? "/kk/" : "/") + "?s=v" }); }
  catch (e) { if (e.name !== "AbortError") saveVideo(file); else toast(t().videoReady, { label: t().videoDl, ms: 20000, fn: () => saveVideo(file) }); }
}
async function share() {
  if (!S.results || S.sharing) return;
  if (!S.photo) return sendEstimate(); // смета по ссылке — фото нет, делимся текстом
  S.sharing = true;
  try { await shareCard(); } finally { setTimeout(() => { S.sharing = false; }, 800); } // двойной клик — одна карточка
}
async function shareCard() {
  track("share");
  const blob = S.card?.key === cardKey() ? S.card.blob : await makeCard();
  const file = new File([blob], picName("do-posle", "jpg"), { type: "image/jpeg" });
  const L = t(), R0 = S.results[S.tier];
  const text = (R0.total > 0 ? L.shareText(fmt(R0.total) + (R0.laborOnly ? ` (${L.laborShort})` : ""), L.rooms[S.inp.room].toLowerCase()) : curRender() ? L.shareTextLook(L.rooms[S.inp.room].toLowerCase(), L.styles[S.style]) : L.videoEnd2[0].toUpperCase() + L.videoEnd2.slice(1) + ":")
    + " " + siteOrigin() + (S.lang === "kk" ? "/kk/" : ""); // 6: kk — на казахскую главную
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return; } catch (e) { if (e.name !== "NotAllowedError" && e.name !== "TypeError") return; }
  }
  if (await inappSave(blob, file.name, true)) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(L.downloaded);
}

// ---------- смета текстом (WhatsApp, мастеру) и печать ----------
function estimateText() {
  const L = t(), r = S.results[S.tier], g = r.geo;
  const line = (name, q, u, p, sum, url) => `• ${name} — ${fmtNum(q)} ${u} × ${fmt(p)} = ${fmt(sum)}${url ? `\n  ${url}` : ""}`;
  const fl = flatOn() ? [`${L.estimateHead}: ${L.flatLead(L.flatRooms(S.flat.length), fmt(flatTotals()[S.tier]))} · ${fmtNum(flatArea())} м² · ${L[(roomGone() ? S.flat[0].inp : S.inp).city]} · ${L.tiers[S.tier]}`, ...S.flat.map((f) => `• ${L.rooms[f.inp.room]} ${fmtNum(geometry(f.inp).floor)} м² — ${fmt(estimate(f.inp, S.tier, S.prices).total)}${f.inp.laborOnly ? ` (${L.workOnlyTag})` : ""}`), ...(flatTotals().save[S.tier] > 0 ? [L.flatJoin(fmt(flatTotals().save[S.tier]))] : []), "", `${L.openFlat} ${flatLink()}`, "", L.flatRoomDetail + ":"] : [];
  if (fl.length && (roomGone() || (S.photo && S.flatSync !== S.roomId))) return fl.slice(0, -2).join("\n"); // подробности убранной комнаты к квартире не относятся
  // работы не выбраны — не «≈ 0 ₸ · ≈ 0 рабочих дней» и пустые разделы, а подсказка (r42)
  if (!(r.total > 0) && !fl.length) return [`${L.estimateHead}: ${L.rooms[S.inp.room]} ${fmtNum(g.floor)}\u00a0м² · ${L[S.inp.city]}`, ...(activeBrand() ? [brandLine(activeBrand())] : []), gradeTop() ? L.zeroTop : L.zeroHint, "", `${L.openLink} ${shareLink()}`].join("\n");
  return [
    ...fl,
    `${fl.length ? "" : L.estimateHead + ": "}${L.rooms[S.inp.room]} ${fmtNum(g.floor)} м² · ${L[S.inp.city]}`,
    ...(matNote() ? [matNote()] : []), // регион: материалы — по ценам Kaspi в Астане (r42)
    ...(activeBrand() ? [brandLine(activeBrand())] : []),
    `${L.tiers[S.tier]} · ≈ ${fmt(r.total)} · ${L.days(r.days)}`,
    "",
    r.laborOnly ? `${L.materials} (${L.laborOnlyNote}):` : `${L.materials} — ${fmt(r.matSum)}:`,
    ...r.materials.map((m) => {
      // «Ламинат: Ламинат Swiss Krono…» — не повторяем категорию, если товар с неё начинается
      const n = matName(m), p = m.product || "";
      const label = !p ? n : p.toLowerCase().startsWith(n.split(" ")[0].toLowerCase()) ? p : `${n}: ${p}`;
      return line(label, m.qty, matUnit(m), m.price, m.sum, m.url);
    }),
    "",
    `${L.labor} — ${fmt(r.laborSum)}:`,
    ...r.labor.map((w) => line(workName(w), w.qty, unitText(w.unit || ""), w.rate, w.sum)),
    "",
    ...r.extras.map((e) => `• ${(e.id === "reserve" ? L.reserveName(e.pct ?? 10) : L.extrasNames[e.id])} — ${fmt(e.sum)}`),
    "",
    `${L.total}: ${fmt(r.total)}`,
    "",
    `${L.openLink} ${shareLink()}`,
  ].join("\n");
}

// «Спросить совета»: ссылка на смету + вопрос «какой уровень выбрать?»
const openWa = (url) => { const now = Date.now(); if (openWa.u === url && now - openWa.t < 1500) return; openWa.u = url; openWa.t = now; window.open(url, "_blank", "noopener"); };
async function shareText(text) {
  { const now = Date.now(); if (shareText.x === text && now - shareText.t < 1500) return; shareText.x = text; shareText.t = now; }
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ text }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  openWa("https://wa.me/?text=" + encodeURIComponent(text));
}
const srcOf = (h) => h.replace(/&(ask|own|pt|ex|plan=\d{8})(?=&|$)/g, "").replace(/^(#e=[^&]*?~\d)\.0(?=~)/, "$1"); // метка формата — не отличие: старые записи находятся
function syncOwnHash() {
  // r45 logic №7: пример поправили — дальше он «свой» (&own&ex): правки живут в адресе и переживают F5, вид примера тот же; в «Мои сметы» примеры не идут, как и раньше
  if (S.shared && S.example && !S.ownLink && S.results) { try { const l = shareLink(); if (S.exBase == null) S.exBase = l; else if (l !== S.exBase) S.ownLink = true; } catch {} } // exBase — пример как открыли (openShared)
  if (S.shared && S.ownLink) try { history.replaceState(null, "", location.pathname + "#" + shareLink().split("#")[1] + (S.ptLink ? "&pt" : "&own") + (S.example ? "&ex" : "")); S.sharedSrc = srcOf(location.hash); } catch {}
}
function askAdvice() {
  if (!S.results) return;
  const L = t(), g = S.results[S.tier].geo;
  const fl = flatOn(), ft = fl && flatTotals();
  if (!(fl ? ft.premium : S.results.premium.total)) return toast(L.askEmpty);
  if (!flatLinkOk(askAdvice)) return;
  const lo = (fl ? S.flat.every((f) => f.inp.laborOnly) : S.inp.laborOnly) ? ` (${L.laborShort})` : "";
  const what = fl ? `${L.flatTitle} (${L.flatRooms(S.flat.length)}, ${fmtNum(Math.round(flatArea() * 10) / 10)} м²) · ${L[S.inp.city]}` : `${L.rooms[S.inp.room]} ${fmtNum(g.floor)} м² · ${L[S.inp.city]}`;
  track("ask_advice");
  // квартиру ссылкой не передать — тогда ссылка на сайт, без кнопок ответа
  shareText((fl ? L.askTextFlat : L.askText)(what, ...TIERS.map((tr) => fmt(fl ? ft[tr] : S.results[tr].total) + lo), fl ? flatLink() + "&ask" : shareLink() + "&ask"));
}
function renderAskVote(on) {
  const box = $("#askVote"); box.hidden = !on || !S.results;
  if (box.hidden) { box.innerHTML = ""; return; }
  const L = t();
  const ft = S.flatAsk && inFlat() ? flatTotals() : null;
  if (ft && !S.voted) try { const [k, v] = (sessionStorage.getItem("remont:vt") || "").split("|"); if (k === "f" + S.flat[0].id && TIERS.includes(v)) S.voted = v; } catch {} // голос за квартиру виден и после F5: адрес у неё без ссылки
  box.innerHTML = `<p><b>${esc(L.askWhich)}</b></p><div class="row">${TIERS.map((tr) => `<button type="button" class="chip-btn" data-vote="${tr}" aria-pressed="${S.voted === tr}">${esc(L.tiers[tr])} · ${fmt(ft ? ft[tr] : S.results[tr].total)}</button>`).join("")}</div>`;
}
async function sendEstimate() {
  if (!S.results) return;
  if (!flatLinkOk(sendEstimate)) return;
  track("send_estimate");
  const text = estimateText();
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ text }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(text); toast(t().copied); }
  catch { toast(t().copyFail); }
}

// ---------- r46: отзыв «Что добавить или улучшить?» → POST /api/feedback (приходит в Telegram) ----------
function fbkWhere() { return !$("#hero").hidden ? "главная" : S.flat?.length > 1 && !S.photo ? "квартира" : S.photo ? "картинка" : "смета"; }
function openFeedback() {
  const d = $("#fbk"); if (!d || d.open) return;
  const L = t(); track("feedback_open");
  $("#fbkText").placeholder = L.fbkPh || ""; $("#fbkContact").placeholder = L.fbkContactPh || ""; $("#fbkErr").hidden = true;
  d.showModal(); setTimeout(() => $("#fbkText")?.focus({ preventScroll: true }), 0);
}
async function sendFeedback(e) {
  e?.preventDefault();
  if (sendFeedback.busy) return; // двойное нажатие — один запрос
  const L = t(), ta = $("#fbkText"), text = ta.value.trim(), contact = $("#fbkContact").value.trim().slice(0, 120), err = $("#fbkErr");
  if (text.length < 3) { err.textContent = L.fbkShort; err.hidden = false; ta.focus(); return; }
  err.hidden = true; sendFeedback.busy = true; const btn = $("#fbkSend"); btn.disabled = true;
  let st = 0;
  try { const r = await fetch(API + "/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: text.slice(0, 1500), ...(contact ? { contact } : {}), lang: S.lang, where: fbkWhere(), src: SRC0 }) }); st = r.ok ? ((await r.json().catch(() => ({})))?.ok ? 200 : 500) : r.status; }
  catch { st = 0; }
  finally { sendFeedback.busy = false; btn.disabled = false; }
  if (st === 200) { ta.value = ""; $("#fbk").close(); toast(L.fbkThanks); return; } // текст стираем только после успеха
  toast(st === 429 ? L.fbkLimit : L.fbkFail);
}
// ---------- отзыв после первой же картинки (23.12: бесплатная теперь одна в день, до второй почти никто не дойдёт): карточка под картинкой, один раз; ничего не закрывает и рисовать не мешает ----------
const FB2_N = "remont:pics", FB2_DONE = "remont:fb2";
const fb2Get = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } }, fb2Set = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
function fb2Count() { const n = (+fb2Get(FB2_N) || 0) + 1; fb2Set(FB2_N, String(n)); if (n === 2) track("pic2"); if (!fb2Get(FB2_DONE)) setTimeout(fb2Show, 2500); } // сначала человек видит картинку
function fb2Show(back) {
  const box = $("#fb2"); if (!box || !box.hidden || fb2Get(FB2_DONE) || ADM || !curRender()) return;
  box.hidden = false; $("#fb2Form").hidden = true; $("#fb2Marks").hidden = false; $("#fb2Text").value = ""; box.dataset.mark = ""; fb2Texts(); if (back !== true) track("fb2_show");
}
function fb2Texts() { const m = $("#fb2")?.dataset.mark, L = t(); if (m === undefined) return; $("#fb2H").textContent = m === "up" ? L.fb2Up : m === "down" ? L.fb2Down : L.fb2Q; $("#fb2Text").placeholder = m === "down" ? L.fb2PhDown : L.fb2PhUp; }
function fb2Hide() { S.fb2Back = false; const b = $("#fb2"); if (b) b.hidden = true; } // картинки на экране больше нет — и вопроса о ней; «уже спросили» не ставим, спросим о следующей
function fb2Close(ok) { $("#fb2").hidden = true; fb2Set(FB2_DONE, "1"); if (!ok) track("fb2_close"); }
async function fb2Send(e) {
  e?.preventDefault(); if (fb2Send.busy) return;
  const L = t(), ta = $("#fb2Text"), text = ta.value.trim(), b = $("#fb2Send"); if (text.length < 3) { ta.focus(); toast(L.fbkShort); return; }
  fb2Send.busy = true; b.disabled = true; let st = 0;
  try { const r = await fetch(API + "/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: text.slice(0, 1500), mark: $("#fb2").dataset.mark, lang: S.lang, where: `после ${+fb2Get(FB2_N) || 1}-й картинки`, src: SRC0 }) }); st = r.status; } catch {}
  fb2Send.busy = false; b.disabled = false;
  if (st === 200) { track("fb2_sent"); fb2Close(true); toast(L.fbkThanks); } else toast(st === 429 ? L.fbkLimit : L.fbkFail); // текст остаётся, пока не дошёл
}
function openForPrint() {
  if (!S.results || $("#work").hidden) return;
  const d = $("#details");
  if (d.hidden) { d.hidden = false; renderDetails(); $("#toggleDetails").textContent = t().hideDetails; }
  if ($("#sumBox")) $("#sumBox").open = true; // r46: дата цен и «что не входит» — в печать
}
addEventListener("beforeprint", openForPrint); // круг 58: Ctrl+P и «Печать» из меню браузера — на бумаге были только итоги, без материалов и работ
function printEstimate() {
  if (!S.results) return;
  openForPrint();
  if (inappDoc()) return;
  window.print();
}

// ---------- последний расчёт: переживает перезагрузку и не тратит квоту на повтор ----------
const SAVE_KEY = "remont:last";
const PICK_KEY = "remont:pick"; // когда открыли камеру или галерею; снимаем, как только фото открылось или человек передумал
// r44 №3: в localStorage — только ASCII. WebKit хранит строку с кириллицей как UTF-16 (вдвое тяжелее) — «Память браузера заполнена» уже на второй картинке.
// Кириллицу пишем как \uXXXX (JSON остаётся JSON: читается обычным JSON.parse, старые записи — тоже).
// Строка после replace в WebKit так и остаётся «широкой» (2 байта на знак), хоть знаки уже ASCII, — перегоняем через TextDecoder: выходит 1 байт на знак
function lsJSON(x) {
  const s = JSON.stringify(x).replace(/[\u0080-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  try { return new TextDecoder().decode(new TextEncoder().encode(s)); } catch { return s; }
}
let saveTimer = 0;
// уменьшенные копии картинок для памяти браузера: исходная → копия (1600 по длинной стороне, 0,2–0,4 МБ). Не вышло — та же картинка
const lite = new Map();
// из памяти пришла уменьшенная копия: помним подпись полной — по ней узнаём прежнюю картинку, если сервер вернёт её вместо нового варианта
function keepSig(d, k) { const g = d.full?.[k]; if (typeof g === "string") (S.fullSig ||= {})[k] = { of: spotSig(S.renders[k]), sig: g }; }
async function liteMake(src) {
  let out = src;
  try {
    const im = await img(src), w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, 1600 / Math.max(w, h));
    if (k === 1) throw 0; // уже копия: повторное сжатие с каждой перезагрузкой портило бы её
    const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(im, 0, 0, c.width, c.height);
    const s = c.toDataURL("image/jpeg", 0.85); if (/^data:image\/jpeg/.test(s) && s.length > 1000 && s.length < src.length) out = s;
    c.width = c.height = 0;
  } catch {}
  lite.set(src, out);
}
function save() {
  clearTimeout(saveTimer);
  if (S.analyzing || S.noSave) return;
  saveTimer = setTimeout(save.run = async () => {
    saveTimer = 0;
    if (S.analyzing || S.noSave) return;
    S.savedAt = Date.now();
    // смета без фото тоже переживает перезагрузку (только поля, без картинок)
    if (!S.photo && S.manualMode) { try { localStorage.setItem(SAVE_KEY, lsJSON({ v: 1, at: Date.now(), manualMode: true, inp: S.inp, tier: S.tier, roomId: S.roomId, flatEdit: S.flatEdit || null, saveId: S.saveId || null, recOff: S.recOff || null, flatAsk: !!S.flatAsk, handDims: !!S.handDims, cityFrom: S.cityFrom || null, lp: S.linkPrices || null, lm: !!S.linkMaster, ht: S.haveTab || null })); } catch { if (!S.fullWarned) { S.fullWarned = true; toast(t().storageFull, { ms: 12000 }); } } return; }
    if (!S.photo) return;
    try {
      // фото перекодируем один раз на снимок, а не на каждое изменение размеров
      const ph = S.photo; const photo = ph.data ||= await blobToData(ph.blob);
      if (S.analyzing || S.noSave || ph !== S.photo) return; // пока кодировали — сменили фото
      const going = [S.rendering && S.renderGen === S.gen ? S.renderingKey : null, S.resumeKey].filter(Boolean), here = going.includes(renderKey());
      const base = { v: 1, kv: 26, at: Date.now(), photo, w: ph.w, h: ph.h, inp: S.inp, tier: S.tier, style: S.style, layout: S.layout, issues: S.issues, grade: S.grade, manual: !!S.manual, anNet: !!(S.manual && S.anNet), an: S.manual && S.anNet ? { hk: S.handKeep || null, have: !!S.haveNow } : undefined, roomOk: !!S.roomOk, roomId: S.roomId, flatEdit: S.flatEdit || null, flatSync: S.flatSync || null, saveId: S.saveId || null, recOff: S.recOff || null, guess: S.guess || null, drawing: here && !curRender(), drawAgain: here && !!curRender(), lp: S.linkPrices || null, lm: !!S.linkMaster, ch: !!S.cityHand, ht: S.haveTab || null,
        fl: { notRoom: !!S.notRoomMsg, askAny: !!S.askAny, cond: !!S.condHand, dims: !!S.dimsGuess, skip: !!S.gradeSkip, il: S.issuesLang || "", q: S.photoQ || "", lq: S.photoLocal || "" } }; // круг 49: предупреждения о фото и ручной выбор не теряются после F5
      // r41: запрос недорисованной картинки — забрать её после «Начать заново» → новое фото (lastOrphan); «Плохо получилось» — переживает F5; текущая нарисована — после F5 забрать с сервера, если не влезла сюда
      base.pend = S.pendFd && going.includes(S.pendFd.key) ? S.pendFd : null; // и когда на экране уже другой стиль: после F5 оплаченная картинка пропадала (круг 54)
      if (S.badKey && Date.now() - (S.badAt || 0) < 2 * 3600e3) { base.badKey = S.badKey; base.badAt = S.badAt; }
      base.curDrawn = !!curRender();
      const warnPics = () => { const el = toastEl(); let seen = S.picsWarned; try { seen ||= !!sessionStorage.getItem("remont:picsWarned"); } catch {} if (!seen && (el.hidden || !el.querySelector("button"))) { S.picsWarned = true; try { sessionStorage.setItem("remont:picsWarned", "1"); } catch {} toast(t().storagePics, { ms: 12000 }); } }; // r41 №8: картинки молча не сохранялись; раз на вкладку, не на каждый F5
      // картинки тяжёлые (~0,5 МБ): если в хранилище не влезают все — оставляем только текущую, потом без них
      const put = (renders) => { const spots = {}, full = {}; for (const [k, src] of Object.entries(renders)) { const o = S.renders[k] || src, g = spotSig(o), sp = S.spots[g]; if (sp) spots[spotSig(src)] = sp; if (o !== src) full[k] = g; else if (S.fullSig?.[k]?.of === g) full[k] = S.fullSig[k].sig; } try { localStorage.setItem(SAVE_KEY, lsJSON({ ...base, renders, spots, full })); try { sessionStorage.removeItem(SAVE_KEY); } catch {} return true; } catch { return false; } };
      if (put(S.renders)) return;
      // не влезли (Google — около 2,6 МБ строкой, место на две): остальные кладём уменьшенными копиями, на экране и для «Сохранить» — полные
      const cur0 = renderKey(), small = Object.fromEntries(Object.entries(S.renders).map(([k, v]) => [k, k === cur0 ? v : lite.get(v) || v]));
      const need = Object.values(S.renders).filter((v) => !lite.has(v));
      if (need.length) { Promise.all(need.map(liteMake)).then(save); }
      else if (put(small) || put(Object.fromEntries(Object.entries(S.renders).map(([k, v]) => [k, lite.get(v) || v])))) return;
      // все не влезли: текущая, потом остальные с самой свежей — сколько влезет (не влезшие воркер отдаст по resume=1 без списания)
      const cur = renderKey(), order = [...(S.renders[cur] ? [cur] : []), ...Object.keys(S.renders).filter((k) => k !== cur).reverse()];
      let kept = {}, okAny = false;
      for (const k of order) { const next = { ...kept, [k]: S.renders[k] }; if (put(next)) { kept = next; okAny = true; } else if (k === cur) break; }
      if (okAny || put({})) { if (!need.length) warnPics(); return; } // копии ещё готовятся — save() повторится, пугать рано
      // не влезло даже фото — стираем прошлый расчёт, иначе после перезагрузки откроется чужая комната
      localStorage.removeItem(SAVE_KEY);
      // запасной вариант — память вкладки (своя квота): F5 посреди купленной картинки её не теряет, restore заберёт готовую peek'ом (r41 №8)
      try { sessionStorage.setItem(SAVE_KEY, lsJSON({ ...base, renders: {}, spots: {} })); } catch {}
      if (!S.fullWarned) { S.fullWarned = true; toast(t().storageFull, { ms: 12000 }); }
    } catch {}
  }, S.photo ? 1200 : 400); // с фото запись тяжёлая (мегабайты) — пишем, когда перестали печатать
}
// вкладку закрывают/сворачивают — дописываем отложенное сразу (на телефоне вкладку могут выгрузить)
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.credit) refreshCredits(); });
addEventListener("online", () => { if (S.credit) refreshCredits(); if (netFail() && S.anNetInp === JSON.stringify(S.inp) && !S.rendering && !Object.keys(S.renders || {}).length) retryAnalyze(); }); // анализ сорвался из-за сети, размеры руками не правили и картинку не рисовали — повторяем сам (r44 №2)
// F5 и закрытие вкладки: visibilitychange при перезагрузке приходит не всегда — pagehide надёжнее (картинка, нарисованная за секунду до F5, пропадала)
const flushNow = () => { if (saveTimer) { clearTimeout(saveTimer); save.run?.(); } flushSaves(); };
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushNow(); });
addEventListener("pagehide", flushNow);
// «Назад» достал страницу целиком из памяти браузера, а после неё в этой вкладке сохранили другой расчёт: на экране старая комната, и первая же правка стирала новую вместе с картинкой. Открываем сохранённое (круг 58)
addEventListener("pageshow", (e) => {
  if (!e.persisted || S.shared || $("#work").hidden || !S.savedAt) return;
  let d = null; try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || "null"); } catch {}
  if (d && d.at > S.savedAt + 3000) location.reload(); // запас: своя же запись ставит время чуть позже
});
const blobToData = (b) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(b); });

// размеры — в тех же пределах, что у формы и ссылок; неизвестное — значение по умолчанию
function sanitizeInp(i) {
  const o = i && typeof i === "object" && !Array.isArray(i) ? { ...i } : {};
  const num = (v, lo, hi, d) => { const n = typeof v === "string" ? parseFloat(v.replace(",", ".")) : v; return typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  o.city = cityId(o.city);
  o.room = ROOMS.includes(o.room) ? o.room : "other";
  o.condition = CONDS.includes(o.condition) ? o.condition : "needs_full";
  o.width = num(o.width, minW(o.room), 15, 3.2); o.length = num(o.length, minW(o.room), 15, 4.2); o.height = num(o.height, 2.2, 4.5, 2.7);
  o.windows = Math.round(num(o.windows, 0, 6, 1)); o.doors = Math.round(num(o.doors, 1, 6, 1));
  if (!o.scope || typeof o.scope !== "object" || Array.isArray(o.scope)) o.scope = null;
  if (o.prices != null) {
    const p = {};
    if (typeof o.prices === "object" && !Array.isArray(o.prices)) for (const [k, v] of Object.entries(o.prices)) if (/^[a-z_]+@(econ|mid|premium)$/.test(k) && +v > 0 && +v < 1e8) p[k] = Math.round(+v);
    if (Object.keys(p).length) o.prices = p; else delete o.prices;
  }
  if (o.reserve != null && ![0, 0.05, 0.1].includes(o.reserve)) delete o.reserve;
  if (o.laborOnly != null) o.laborOnly = o.laborOnly === true;
  if (o.whitebox != null) { if (o.whitebox === true) o.whitebox = true; else delete o.whitebox; }
  if (o.style != null && !STYLES.includes(o.style)) delete o.style;
  return o;
}
// комнаты квартиры из хранилища: только с данными, id — число или строка
const okId = (v) => Number.isSafeInteger(+v) && +v > 0 && /^\d+$/.test(String(v));
const sanitizeFlat = (a) => (Array.isArray(a) ? a.filter((r) => r && typeof r === "object" && r.inp && typeof r.inp === "object" && okId(r.id)).slice(0, 20).map((r) => ({ ...r, inp: sanitizeInp(r.inp) })) : []);

async function restore() {
  let d;
  try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || sessionStorage.getItem(SAVE_KEY) || "null"); } catch { return false; } // sessionStorage — запас, когда память браузера полна (save)
  if (!d || d.v !== 1 || Date.now() - d.at > 14 * 864e5) return false;
  S.saveId = d.saveId && loadSaves().some((s) => s.id === d.saveId) ? d.saveId : null;
  S.recOff = S.saveId ? null : typeof d.recOff === "string" ? d.recOff : !!d.recOff || (!!d.saveId && goneId(d.saveId)); // удалили на главной или до F5
  if (S.recOff && d.saveId && goneId(d.saveId)) S.goneWas = d.saveId; // «Вернуть» после «Вернуться к расчёту» — снова та же запись
  if (d.ht === "compare" || d.ht === "improve") S.haveTab = d.ht;
  if (d.manualMode && d.inp) {
    Object.assign(S, { inp: sanitizeInp({ ...S.inp, ...d.inp }), tier: TIERS.includes(d.tier) ? d.tier : "mid", roomId: d.roomId || null });
    S.flatEdit = d.flatEdit && S.flat.some((f) => f.id === d.flatEdit) ? d.flatEdit : null;
    S.flatAsk = !!d.flatAsk && !!S.flatEdit; S.handDims = !!d.handDims; S.cityFrom = d.cityFrom || null; S.linkPrices = d.lp && typeof d.lp === "object" ? d.lp : undefined; S.linkMaster = !!d.lm;
    S.cityPicked = true; // смета уже посчитана в своём городе — вход с адреса другого города её не меняет (круг 49)
    startManual(true); prevBack();
    return true;
  }
  if (!d.photo) return false;
  try {
    const blob = await (await fetch(d.photo)).blob();
    S.gen++;
    Object.assign(S, { inp: sanitizeInp({ ...S.inp, ...d.inp }), tier: TIERS.includes(d.tier) ? d.tier : "mid", style: STYLES.includes(d.style) ? d.style : "scandi", layout: typeof d.layout === "string" ? d.layout : "", issues: Array.isArray(d.issues) ? d.issues.filter((x) => typeof x === "string" && x.trim() && !EMPTY_TXT.test(x)) : [], grade: cleanGrade(d.grade, "kitchen"), manual: !!d.manual, anNet: !!d.manual && !!d.anNet, roomOk: !!d.roomOk, renders: d.renders && typeof d.renders === "object" && !Array.isArray(d.renders) ? Object.fromEntries(Object.entries(d.renders).filter(([, v]) => typeof v === "string" && /^(data:image\/|https:)/.test(v))) : {}, roomId: d.roomId || null });
    if (S.saveId && S.roomId && !S.flat.some((f) => f.id === S.roomId) && loadSaves().find((x) => x.id === S.saveId)?.flat) S.saveId = null; S.flatSync = d.flatSync && S.flat.some((f) => f.id === d.flatSync) ? d.flatSync : null; // правки комнаты по фото после F5 тоже идут в квартиру (круг 45)
    S.fullSig = {}; for (const k of Object.keys(S.renders)) keepSig(d, k);
    S.spots = {}; if (d.spots && typeof d.spots === "object") for (const [g, v] of Object.entries(d.spots)) if (Array.isArray(v)) S.spots[g] = cleanSpots(v);
    { const fl = d.fl && typeof d.fl === "object" ? d.fl : {}, q = (v) => (typeof v === "string" && /^[a-z]{1,12}$/.test(v) ? v : "");
      S.notRoomMsg = !!fl.notRoom; S.askAny = !!fl.askAny; S.condHand = !!fl.cond; S.dimsGuess = !!fl.dims; S.gradeSkip = !!fl.skip; S.issuesLang = q(fl.il); S.photoQ = q(fl.q); S.photoLocal = q(fl.lq); }
    S.guess = typeof d.guess === "string" ? d.guess : null; S.linkPrices = d.lp && typeof d.lp === "object" ? d.lp : undefined; S.linkMaster = !!d.lm;
    S.cityHand = !!d.ch; if (!d.anPending) S.cityPicked = true; // как у сметы без фото
    setPhoto({ blob, w: d.w, h: d.h }, true);
    S.anNetInp = S.anNet ? JSON.stringify(S.inp) : null;
    if (S.anNet && S.guess && S.guess !== rawKey(S.inp)) try { const g = JSON.parse(S.guess); S.anNetInp = JSON.stringify({ width: g[1], length: g[2], height: g[3] }); } catch {} // размеры после сбоя поправили руками — повтор их не затирает и после F5 // после F5 кнопка «Повторить анализ» на месте, вернётся связь — повторим сами (r44 №2)
    buildScope(); syncForm(); showIssues(); setHint();
    if ((d.anPending || S.anNet) && d.an && typeof d.an === "object") { const h = d.an.hk, ok = h && ["width", "length", "height"].every((k) => typeof h[k] === "number" && h[k] > 0); S.handKeep = ok ? (({ width, length, height }) => ({ width, length, height }))(sanitizeInp({ ...S.inp, ...h })) : null; S.haveNow = !!d.an.have; S.nextPhoto = !!d.an.next; if (d.anPending && S.roomId && !S.flat.some((f) => f.id === S.roomId)) S.roomId = null; }
    if (d.anPending) { prevBack(); setTimeout(() => runAnalyze(), 0); return true; } // F5 посреди «Смотрю на комнату…»
    // картинки «улучшения» до круга 25 — без работ в ключе: относим их к нынешним галочкам сметы
    if (!(d.kv >= 25)) { const ws = worksSig(); if (ws) for (const k of Object.keys(S.renders)) if (/:i(?::|$)/.test(k) && !k.includes("w=")) { const nk = k + (k.endsWith(":i") ? ":" : "|") + ws; S.renders[nk] ??= S.renders[k]; } }
    // до круга 54 ключ «с нуля» считался от состояния комнаты: переносим, чтобы готовые картинки не пропали
    if (!(d.kv >= 26) && !S.inp.have) { const old = fullDef(S.inp.condition), def = fullDef();
      const mg = (k) => { if (typeof k !== "string" || k.includes(":i") || k.split(":")[1] !== S.inp.room) return k; const [a, f] = k.split(":f="), g = f || old; return g === def ? a : a + ":f=" + g; };
      if (old !== def) { S.renders = Object.fromEntries(Object.entries(S.renders).map(([k, v]) => [mg(k), v])); if (d.badKey) d.badKey = mg(d.badKey); if (d.pend?.key) d.pend.key = mg(d.pend.key); } }
    // рисовался один стиль, а смотрели другой: забираем тот, экран не переключаем (круг 54)
    { const pk = typeof d.pend?.key === "string" ? d.pend.key : "", st = pk.split(":")[0];
      if (pk && pk !== renderKey() && STYLES.includes(st)) { S.resumeKey = pk;
        if (renderKey(st) === pk && !S.renders[pk]) { S.peekWhy = pk; S.peekMsg = "peekFail"; const g0 = S.gen;
          setTimeout(() => { if (g0 !== S.gen || S.resumeKey !== pk || S.rendering || !S.photo) { if (S.peekWhy === pk) S.peekWhy = null; return; }
            const cur = S.style; render(st, false, cur, true, true); if (cur !== st) { setStyle(cur); if (curRender()) showAfter(curRender()); else showNone(); renderAsk(true); save(); } }, 300); }
        else if (!S.renders[pk] && d.pend.f && typeof d.pend.f === "object") { const fd = new FormData(); fd.append("photo", blob, "room.jpg"); for (const [k, v] of Object.entries(d.pend.f)) if (typeof v === "string") fd.append(k, v); fd.ph = { data: d.photo }; orphanGo({ fd, metaAt: d.pend.metaAt, note: "drawnOldRoom", key: pk, gen: S.gen }); } } }
    if (curRender()) {
      showAfter(curRender()); if (fb2Get(FB2_N)) setTimeout(fb2Show, 2500); // перезагрузили раньше, чем успели спросить
      // F5 посреди платного «Ещё вариант»: новый вариант списан — даём забрать его без второго списания
      if (d.drawAgain) { const want = S.style; S.resumeKey = S.autoAgain = renderKey(want); S.sameTry = 0; setTimeout(() => { if (S.resumeKey === renderKey(want) && !S.rendering && S.photo) render(want, true, undefined, true, true); }, 300); }
    }
    else if (d.drawing || d.curDrawn) {
      // перезагрузили, пока рисовалось (или картинка не влезла в память браузера), — забираем готовую сами (круг 45),
      // но только peek: нет готовой — карточка «Да, нарисовать», а не молчаливое рисование со вторым списанием (r41 №1, №8)
      const want = S.style, alt = STYLES.find((s) => S.renders[renderKey(s)]);
      S.resumeKey = S.peekWhy = renderKey(want);
      S.peekMsg = d.drawing && !d.curDrawn && Date.now() - d.at < 2 * 864e5 ? "peekFail" : "peekNone"; // недавно: «не дорисовалась» без лишних «3 суток»
      setTimeout(() => { if (S.resumeKey === renderKey(want) && !S.rendering && S.photo) render(want, false, alt, true, true); else { S.peekWhy = null; renderAsk(); } }, 300);
    }
    if (d.badKey && S.renders[d.badKey] && Date.now() - (+d.badAt || 0) < 2 * 3600e3) { S.badKey = d.badKey; S.badAt = +d.badAt; renderBad(); } // r41 №5
    prevBack();
    if (S.prices) recalc(); // цены могли загрузиться раньше фото
    return true;
  } catch { return false; }
}

// ---------- вся квартира: комнаты складываются в общий итог ----------
const FLAT_KEY = "remont:flat";
function loadFlat() {
  try { const a = JSON.parse(localStorage.getItem(FLAT_KEY) || "[]"); return sanitizeFlat(a); } catch { return []; }
}
function saveFlat() {
  S.flatLost = false;
  try { localStorage.setItem(FLAT_KEY, lsJSON(S.flat)); }
  catch { // место кончилось — жертвуем нарисованными картинками, как в «Моих сметах»; не помогло — говорим (круг 49)
    try { const d = JSON.parse(localStorage.getItem(SAVE_KEY) || "null"); if (d?.renders) { d.renders = {}; localStorage.setItem(SAVE_KEY, lsJSON(d)); } localStorage.setItem(FLAT_KEY, lsJSON(S.flat)); }
    catch { S.flatLost = true; if (!S.fullWarned) { S.fullWarned = true; toast(t().storageFull, { ms: 12000 }); } }
  } if (S.flatEdit || S.photo) autoSave(); // r45 logic №3: квартира из фото — «＋ Добавить» и «×» тоже в «Мои сметы»
}
const flatArea = () => S.flat.reduce((a, f) => a + geometry(f.inp).floor, 0);
// своя цена в одной комнате квартиры: остальные считались по Kaspi, и об этом нигде не говорилось — предлагаем поставить во всех (круг 58)
function ownAll(k, v) {
  if (!S.flatEdit || S.photo || S.shared || S.flat.length < 2) return;
  const id = k.split("@")[0], pt = k.split("@")[1], rest = S.flat.filter((f) => f.id !== S.flatEdit && f.inp.prices?.[k] !== v && ((e) => e.materials.some((m) => m.id === id) || e.labor.some((w) => w.id === id))(estimate(f.inp, pt, S.prices)));
  if (!rest.length) return;
  toast(t().ownAllAsk, { label: t().ownAllBtn, ms: 12000, fn: () => { for (const f of S.flat) if (rest.some((x) => x.id === f.id)) f.inp.prices = { ...(f.inp.prices || {}), [k]: v }; saveFlat(); recalc(); save(); toast(t().ownAllDone); } });
}
function flatTotals() {
  const out = { econ: 0, mid: 0, premium: 0 }, save = { econ: 0, mid: 0, premium: 0 };
  if (!S.prices) return Object.assign(out, { save });
  for (const tr of TIERS) { const j = flatJoin(S.flat.map((f) => estimate(f.inp, tr, S.prices))); out[tr] = j.total; save[tr] = j.saving; }
  return Object.assign(out, { save });
}
// ---------- мои сметы: последние 10 смет, сохраняются сами (без фото) ----------
const SAVES_KEY = "remont:saves";
function loadSaves() { try { return cleanSaves(JSON.parse(localStorage.getItem(SAVES_KEY) || "[]")); } catch { return []; } }
function cleanSaves(a) {
  try { return Array.isArray(a) ? a.filter((x) => x && typeof x === "object" && okId(x.id) && x.inp && typeof x.inp === "object").slice(0, 10).map((x) => {
    const flat = sanitizeFlat(x.flat);
    return { ...x, inp: sanitizeInp(x.inp), flat: flat.length > 1 ? flat : null, total: Number.isFinite(+x.total) ? +x.total : 0, at: Number.isFinite(+x.at) ? +x.at : Date.now(), name: typeof x.name === "string" ? x.name : "" };
  }) : []; } catch { return []; }
}
function storeSaves(a) {
  try { localStorage.setItem(SAVES_KEY, lsJSON(a)); }
  catch { try { const d = JSON.parse(localStorage.getItem(SAVE_KEY) || "null"); if (d?.renders) { d.renders = {}; localStorage.setItem(SAVE_KEY, lsJSON(d)); } localStorage.setItem(SAVES_KEY, lsJSON(a)); } catch {} }
}
let savesTimer = 0, savesFullTold = 0;
const rawKey = (i) => JSON.stringify([i.room, i.width, i.length, i.height, i.windows, i.doors, i.condition, i.scope || null, i.prices || null, !!i.laborOnly, reserveRate(i) === 0.1 ? 0 : reserveRate(i) || -1]);
// что удалили: одна комната или вся квартира (перешли к другой комнате — это ещё не правка)
const recKey = () => { const id = S.flatEdit || (S.photo && flatOn() && !roomGone() ? S.roomId : null); return id && S.flat.length > 1 ? S.flat.map((f) => rawKey(f.id === id && S.flatEdit ? S.inp : f.inp)).join() : rawKey(S.inp); };
// удалённая не возвращается сама; поправили размеры или работы — это уже новая смета, её пишем: раньше правки после удаления терялись (круг 59)
const recGone = () => { if (!S.recOff || S.saveId) return false; if (S.recOff === true) S.recOff = recKey(); if (S.recOff === recKey()) return true; S.recOff = null; return false; };
// анализ сорвался или на фото не комната: размеры — наша догадка. Пока человек ничего не поправил, в «Мои сметы» не пишем: после второй попытки там было две (24.12)
// в плане отметили этап, покупку или дату — смету уже ведут: такую пишем, даже если точно такую же когда-то удалили, иначе после обновления страницы отметки терялись (круг 66)
const hasMarks = () => { if (!S.saveId) return false; const a = "s" + S.saveId, own = (o) => Object.keys(o).some((k) => o[k] && (k.startsWith(a + "|") || k.startsWith(a + "."))); if (own(bought) || own(done)) return true; const o = loadStarts(); return !!o[a] && o[a] !== o["l" + S.saveId]; /* дата из самой ссылки — не отметка: удалённая присланная смета возвращалась сама */ };
const markRec = () => { if (S.saveId && !loadSaves().some((x) => x.id === S.saveId)) autoSave(); };
// смету удалили, а план на экране отмечают дальше — это новая смета со своим номером: без номера отметки и дата пропадали после первой же правки размера (круг 66)
const newRec = () => { if (S.saveId || !(S.recOff || (S.photo && S.guess)) || (S.shared && S.example)) return false; S.recNew = S.saveId = Date.now(); S.recOff = null; save(); /* без записи после F5 номер терялся, а с ним отметки */ return true; };
// «Вернуть» после таких отметок: отметки и дата — на прежний номер, новее — важнее
const marksBack = (from, to) => { marksTo(`s${from}|`, `s${to}|`); marksTo(`s${from}.`, `s${to}.`); const o = loadStarts(), d = o["s" + from]; if (d) { delete o["s" + to]; o["s" + to] = d; saveStarts(o); } };
const recSkip = () => { const has = S.saveId && loadSaves().some((x) => x.id === S.saveId); return !has && !hasMarks() && (recGone() || (!!S.photo && !!S.guess && !S.roomId && !S.roomOk && !S.askAny && S.guess === rawKey(S.inp))); };
// то же фото загрузили ещё раз, а прошлую смету по нему не правили — это она и есть, а не вторая
const sameRec = () => (S.photo && S.photoSig && !S.roomId && !S.flatEdit ? loadSaves().find((x) => !x.flat && !x.name && x.ph === S.photoSig && x.raw === rawKey(x.inp))?.id : 0);
function autoSave() {
  if (!S.results || (S.shared && S.example) || S.analyzing || recSkip()) return;
  S.saveId ||= sameRec() || Date.now(); keepSharedStart();
  // человек сам ввёл размеры или выбрал типовую квартиру — это новая смета, даже если точно такую же он вчера удалил: она молча не попадала в «Мои сметы» (круг 66)
  const ek = recKey(); if (S.ek?.id !== S.saveId) S.ek = { id: S.saveId, key: ek, ed: !!S.pickNew }; else if (S.ek.key !== ek) S.ek.ed = true; S.pickNew = false;
  clearTimeout(savesTimer);
  savesTimer = setTimeout(writeSaves, 1500);
}
// уходим на другую смету — сначала дописываем текущую, иначе последняя правка пропадёт
function flushSaves() { if (savesTimer) { clearTimeout(savesTimer); writeSaves(); } }
function writeSaves() {
  savesTimer = 0;
  {
    if (!S.results || (S.shared && S.example) || S.analyzing || recSkip()) return;
    const a = loadSaves();
    S.saveId ||= sameRec() || Date.now();
    const fe = S.flatEdit || (S.photo && flatOn() && !roomGone() ? S.roomId : null); // r44: квартира, собранная из фото, — в «Мои сметы» так же, как ручная
    const flat = fe && S.flat.length > 1 ? JSON.parse(JSON.stringify(S.flat)) : null;
    const tot = flat ? flatTotals()[S.tier] : S.results[S.tier].total;
    const old = a.find((x) => x.id === S.saveId);
    // r45 logic №2: фото поверх комнаты квартиры, а в квартиру его ещё не взяли (flatSync ≠ roomId) — на экране квартира с прежней комнатой;
    // пишем в запись её же, иначе при открытии из «Моих смет» комната молча заменялась комнатой с фото
    const fr = flat && !S.flatEdit && S.flatSync !== fe ? flat.find((f) => f.id === fe) : null;
    const item = { id: S.saveId, at: Date.now(), name: old?.name || "", src: flat ? "" : S.shared && S.ownLink ? S.sharedSrc || "" : old?.src || (S.shared ? S.sharedSrc || "" : ""), inp: JSON.parse(JSON.stringify(fr ? fr.inp : S.inp)), tier: S.tier, flat, total: tot, flatEdit: flat ? fe : null, ...(!flat && (S.shared ? S.ownLink : old?.own) ? { own: 1 } : {}), ...(S.handDims && !S.photo && !flat ? { hd: 1 } : {}), ...(S.linkPrices && Object.keys(S.linkPrices).length ? { lp: S.linkPrices, lm: !!S.linkMaster } : {}), ...(S.photo && S.photoSig && !flat ? { ph: S.photoSig, raw: old?.ph === S.photoSig && old.raw && !S.rawNew ? old.raw : S.rawNew || rawKey(S.inp) } : {}) }; S.rawNew = null;
    // та же смета ещё раз (дважды «2-комн», та же ссылка) — без копий в списке; переименованные не трогаем
    const sig = saveSig;
    if (!old && !(S.ek?.id === S.saveId && S.ek.ed) && goneSigs().includes(sig(item)) && !hasMarks()) return; // эту смету удалили — без изменений не сохраняем снова
    // просто открыли старую смету: дату и место в списке не трогаем; сумма — по сегодняшним ценам (её и видно на экране)
    if (old && sig(old) === sig(item)) { const mv = flat && old.flatEdit !== item.flatEdit; /* в квартире перешли в другую комнату — из списка откроется она, а не прежняя (круг 66) */ if (old.total !== item.total || !!old.own !== !!item.own || mv) { if (mv) { old.flatEdit = item.flatEdit; old.inp = item.inp; } old.total = item.total; if (item.own) old.own = 1; else delete old.own; storeSaves(a); renderSaves(); } return; }
    // начали такую же комнату и поправили — прежняя запись пропадала из списка: помним вытесненную и возвращаем, когда сметы разошлись (круг 64)
    if (!S.twins) try { const w = JSON.parse(localStorage.getItem("remont:twins") || "null"); if (w && Array.isArray(w.a)) S.twins = { id: w.id, a: cleanSaves(w.a) }; } catch {} // испорченная запись роняла сохранение (круг 66)
    const same = (x) => !x.name && sig(x) === sig(item), hid = S.twins?.id === S.saveId ? S.twins.a.filter((x) => !a.some((y) => y.id === x.id)) : [];
    S.twins = { id: S.saveId, a: [...hid, ...a].filter((x) => x.id !== S.saveId && same(x)) };
    try { localStorage.setItem("remont:twins", lsJSON(S.twins)); } catch {}
    const list = [item, ...[...hid, ...a].filter((x) => x.id !== S.saveId && !same(x))];
    while (list.length > 10) {
      const i = list.map((x) => !!x.name).lastIndexOf(false);
      if (i > 0) list.splice(i, 1);
      else if (i === 0 && !old) { if (savesFullTold !== S.saveId) { savesFullTold = S.saveId; toast(t().savesFull); } return; } // все остальные переименованы — новую безымянную не храним, переименованные не вытесняем; r44: говорим об этом один раз
      else list.splice(list.length - 1, 1);
    }
    storeSaves(list);
    renderSaves();
  }
}
// служебное (что запомнено в «Улучшить», пустые поля) смету не меняет
function cleanInp(i) { const o = { ...(i || {}) }; delete o.haveImp; delete o.haveCos; delete o.haveFull; delete o.havePick; delete o.haveScreed; delete o.haveWas; delete o.wbWas; if (o.prices && typeof o.prices === "object" && !Object.keys(o.prices).length) delete o.prices; for (const k of Object.keys(o)) if (o[k] == null) delete o[k]; return o; }
const saveSig = (x) => JSON.stringify(x.flat ? [x.tier, x.flat.map(({ id, ...f }) => ({ ...f, inp: cleanInp(f.inp) }))] : [cleanInp(x.inp), x.tier]);
const GONE_KEY = "remont:savesGone";
function goneSigs() { try { const a = JSON.parse(localStorage.getItem(GONE_KEY) || "[]"); return Array.isArray(a) ? a.filter((g) => g && Date.now() - g.at < 864e5).map((g) => g.sig) : []; } catch { return []; } }
const goneId = (id) => { try { return JSON.parse(localStorage.getItem(GONE_KEY) || "[]").some((g) => g && g.id === id && Date.now() - g.at < 864e5); } catch { return false; } };
function markGone(sig, on, id) {
  try {
    let a = JSON.parse(localStorage.getItem(GONE_KEY) || "[]"); if (!Array.isArray(a)) a = [];
    a = a.filter((g) => g && g.sig !== sig && Date.now() - g.at < 864e5);
    if (on) a.push({ sig, id, at: Date.now() });
    localStorage.setItem(GONE_KEY, lsJSON(a.slice(-20)));
  } catch {}
}
function saveTitle(x) {
  const L = t();
  if (x.name) return x.name;
  if (x.flat) return L.savesFlat(fmtNum(x.flat.reduce((s, f) => s + geometry(f.inp).floor, 0)), L[x.inp.city] || "");
  return `${L.rooms[x.inp.room] || ""} ${fmtNum(geometry(x.inp).floor)} м² · ${L[x.inp.city] || ""}`;
}
function renderSaves() {
  const L = t(), a = loadSaves();
  const li = (x) => `<li${x.id === S.saveId ? ' class="cur"' : ""}><button type="button" class="sv-open" data-sv="${x.id}"><span>${esc(saveTitle(x)).replace(/\p{L}+(?:-\p{L}+)+/gu, (w) => `<span class="nw">${w}</span>`)}</span><span class="q">${esc(L.tiers[x.tier] || "")} · ${esc(fmtDate(new Date(x.at), S.lang, { year: Date.now() - x.at > 300 * 864e5 }))}</span></button><b>${fmt(x.total || 0)}</b>`
    + `<button type="button" class="sv-ren" data-sv="${x.id}" aria-label="${esc(L.savesRename + ": " + saveTitle(x))}" title="${esc(L.savesRename)}">✎</button><button type="button" class="rm" data-sv="${x.id}" aria-label="${esc(L.remove + ": " + saveTitle(x))}" title="${esc(L.remove)}">×</button></li>`;
  if (a.length > 1) renderSaves.seen = true; // было две, одну удалили — прятался весь список, будто стёрлись все (24.12)
  $("#savesBox").hidden = !a.length || (a.length === 1 && a[0].id === S.saveId && !renderSaves.seen);
  $("#savesCount").textContent = a.length ? `(${a.length})` : "";
  $("#savesList").innerHTML = a.map(li).join("");
  $("#savesHero").hidden = !a.length;
  // r44: на главной первые 3 и «ещё N» — раскрывает весь список (раньше остальные 7 было не найти)
  const all = renderSaves.all || a.length <= 4;
  $("#savesHeroList").innerHTML = (all ? a : a.slice(0, 3)).map(li).join("") + (all ? "" : `<li class="sv-more-li"><button type="button" class="sv-more" aria-expanded="false">${esc(L.savesMore(a.length - 3))}</button></li>`);
}
function openSave(id) {
  const x = loadSaves().find((s) => String(s.id) === String(id)); if (!x) return;
  // та же смета, что сейчас открыта (или ждёт за «Вернуться к расчёту») — не спрашиваем «удалится?», а просто возвращаемся к ней с фото и картинками (круг 44)
  if (S.photo && x.id === S.saveId && !$("#work").hidden) { $("#work").scrollIntoView({ behavior: SM(), block: "start" }); return; }
  { const lb = $("#lastBack"); let d = null; try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || "null"); } catch {}
    if (lb && !lb.hidden && d?.photo && d.saveId && String(d.saveId) === String(x.id)) { lb.click(); return; } }
  if (S.photo ? !confirm(t().openConfirm) : !keepLast()) return; // фото и нарисованные картинки не храним в «Моих сметах»
  flushSaves();
  if (S.shared) { S.shared = false; history.replaceState(null, "", location.pathname); }
  const ask0 = !!S.flatAsk; S.flatAsk = false;
  const home = !S.photo && $("#work").hidden, hadPhoto = !!S.photo || home; // было фото или пришли с главной: своей комнаты без фото, к которой вернуться, нет
  S.example = S.ownLink = S.askLink = S.ptLink = false; S.sharedStart = null; S.sharedNoStart = false; S.openPlan = false; dropToast(); 
  if (S.photo) { orphanGo(); URL.revokeObjectURL(S.photo.url); S.photo = null; S.renders = {}; S.gen++; renderBuy(); }
  S.resumeKey = null; S.busyTry = 0;
  if (S.analyzing) { S.analyzing = false; setFormWait(false); busy(null); } // анализ прошлого фото больше не нужен
  S.pending = null; if (S.busyMode) busy(null);
  const prev = S.flat.slice(), ps = { inp: S.inp, tier: S.tier, roomId: S.roomId, flatEdit: S.flatEdit, saveId: S.saveId, recOff: S.recOff, flatAsk: ask0, linkPrices: S.linkPrices, linkMaster: S.linkMaster, cityFrom: S.cityFrom, handDims: S.handDims };
  S.inp = JSON.parse(JSON.stringify(x.inp)); S.tier = TIERS.includes(x.tier) ? x.tier : "mid";
  S.saveId = x.id; S.recOff = null; S.roomId = null; S.flatEdit = null; S.linkPrices = x.lp && typeof x.lp === "object" ? x.lp : undefined; S.linkMaster = !!x.lm; S.cityPicked = true; /* ответ /api/health не переносит сохранённую смету в свой город */ S.handDims = !!x.hd && !x.flat; S.cityFrom = S.inp.city; // город записи, а не выбранный сейчас руками (addRoom0)
  if (x.flat && x.flat.length) { S.flat = JSON.parse(JSON.stringify(x.flat)); saveFlat(); S.flatEdit = S.roomId = x.flatEdit && S.flat.some((f) => f.id === x.flatEdit) ? x.flatEdit : null; }
  resetRoomExtras();
  startManual(true);
  renderSaves(); // отметка «текущая» — на открытой смете
  window.scrollTo({ top: 0 });
  track("saves_open");
  { const h = $("#boxTitle"); if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); } }
  if (x.flat && prev.length && JSON.stringify(prev) !== JSON.stringify(x.flat)) toast(t().flatOpened, { label: t().undo, fn: () => { clearTimeout(savesTimer); savesTimer = 0; Object.assign(S, ps, { flat: prev }); backFlat(hadPhoto, home); } });
}
// «Вернуть» после чужой/другой квартиры: фото уже нет — открываем свою квартиру с первой комнаты, а не отдельную комнату с фото (круг 49)
// с главной — и когда комната в ней одна: на экране вставала комната «по умолчанию» 3,2 × 4,2, которой человек не вводил (круг 57)
function backFlat(hadPhoto, home) {
  if (hadPhoto && !S.flatEdit && S.flat.length > (home ? 0 : 1)) {
    S.inp = JSON.parse(JSON.stringify(S.flat[0].inp)); S.roomId = S.flatEdit = S.flat[0].id;
    const ids = S.flat.map((f) => f.id).join(), one = S.flat.length < 2 && JSON.stringify(cleanInp(S.inp));
    const rec = loadSaves().find((x) => (one ? !x.flat && JSON.stringify(cleanInp(x.inp)) === one : x.flat && x.flat.map((f) => f.id).join() === ids));
    S.saveId = rec?.id || null; if (home && rec && TIERS.includes(rec.tier)) S.tier = rec.tier;
  }
  saveFlat(); buildScope(); syncForm(); recalc(); save(); renderSaves();
}
const planAgain = () => { if (!S.results || $("#work").hidden) return; renderBudget(); if ($("#planBox")?.open) renderPlan(); }; // номер сметы сменился — дата начала и галочки читаются заново
const onSavesClick = (e) => {
  const L = t();
  const o = e.target.closest(".sv-open"); if (o) return openSave(o.dataset.sv);
  if (e.target.closest(".sv-more")) { const n = e.currentTarget.querySelectorAll(".sv-open").length; renderSaves.all = true; renderSaves(); e.currentTarget.querySelectorAll(".sv-open")[n]?.focus(); return; }
  const rn = e.target.closest(".sv-ren");
  if (rn) {
    const a = loadSaves(), x = a.find((s) => String(s.id) === rn.dataset.sv); if (!x) return;
    const v = prompt(L.savesRename, saveTitle(x)); if (v == null) return;
    const nm = cleanName(v); x.name = nm === saveTitle(x) ? x.name : nm; storeSaves(a); renderSaves();
    e.currentTarget.querySelector(`.sv-ren[data-sv="${x.id}"]`)?.focus(); return;
  }
  const rm = e.target.closest(".rm[data-sv]");
  if (rm) {
    if (String(S.saveId) === rm.dataset.sv) flushSaves(); // удалили открытую сразу после правки — «Вернуть» возвращало прежнюю комнату и теряло отметки (круг 66)
    const a = loadSaves(), i = a.findIndex((s) => String(s.id) === rm.dataset.sv); if (i < 0) return;
    const [gone] = a.splice(i, 1); storeSaves(a); markGone(saveSig(gone), true, gone.id);
    const wasCur = gone.id === S.saveId;
    if (wasCur) { clearTimeout(savesTimer); savesTimer = 0; S.saveId = null; S.recOff = recKey(); save(); planAgain(); /* галочки плана остались с номером удалённой: отметили этап — после F5 его не было (круг 66) */ } // удалили открытую — сама собой (сменил уровень, дорисовалась картинка) она не возвращается (24.12)
    const list = e.currentTarget;
    renderSaves();
    // удалили последнюю — список скрылся; фокус на видимый соседний элемент, иначе он падал на BODY и «Вернуть» было не найти
    { const sm = list.closest("details")?.querySelector("summary"); const vis = (x) => x && x.offsetParent !== null; const nx = list.querySelectorAll(".sv-open")[Math.min(i, a.length - 1)];
      const f = vis(nx) ? nx : vis(sm) ? sm : [$("#lastBack"), $("#retry"), $("label[for=file]")].find(vis);
      if (f) f.focus(); else setTimeout(() => toastEl().querySelector("button")?.focus(), 0); } // ничего не видно — на «Вернуть» в тосте (круг 47в)
    toast(L.savesRemoved, { label: L.undo, fn: () => {
      markGone(saveSig(gone), false);
      let b = loadSaves();
      if ((wasCur || (S.goneWas === gone.id && (S.saveId ? S.saveId === S.recNew : S.recOff))) && (gone.flat ? S.flatEdit || S.photo : gone.inp.room === S.inp.room)) { if (S.saveId && S.saveId !== gone.id) { b = b.filter((s) => s.id !== S.saveId); marksBack(S.saveId, gone.id); } S.saveId = gone.id; S.recOff = null; save(); planAgain(); } // после удаления успела появиться новая запись — это та же смета
      if (!b.some((s) => s.id === gone.id)) { b.splice(Math.min(i, b.length), 0, gone); storeSaves(b.slice(0, 10)); renderSaves(); list.querySelector(`.sv-open[data-sv="${gone.id}"]`)?.focus(); }
      if (S.saveId === gone.id) autoSave(); // успели поправить размер — в списке была прежняя смета, а на экране другая
    } });
  }
};
// типовые квартиры — те же, что в таблице на /remont/ (цифры совпадают со страницей цен)
const FLAT_TPL = {
  1: [["living", 4, 4.5, 2], ["kitchen", 3, 3.2, 1], ["bathroom", 1.7, 2.3, 0], ["hallway", 1.6, 4, 0, 3]],
  2: [["living", 4, 4.5, 2], ["bedroom", 3.3, 4, 1], ["kitchen", 3, 3.2, 1], ["bathroom", 1.7, 2.3, 0], ["hallway", 1.6, 5, 0, 4]],
  3: [["living", 4, 5, 2], ["bedroom", 3.3, 4, 1], ["kids", 3, 3.8, 1], ["kitchen", 3.2, 3.5, 1], ["bathroom", 1.7, 2.3, 0], ["bathroom", 1.5, 1.7, 0], ["hallway", 1.6, 6, 0, 5]],
};
const flatCity = (c) => (c === "a" ? "almaty" : c === "s" ? "astana" : null);
function renderZhkPick() {
  if (!zhkList) return;
  const L = t(), sel = $("#zhkSel"), cur = sel.value;
  sel.innerHTML = ["astana", "almaty"].map((c) => `<optgroup label="${esc(L[c])}">${zhkList.filter((z) => z.city === c).map((z) => `<option value="${esc(z.slug)}">${esc(z.name)}</option>`).join("")}</optgroup>`).join("");
  if (cur && zhkList.some((z) => z.slug === cur)) sel.value = cur;
  else { const z = zhkList.find((x) => x.city === S.inp.city); if (z) sel.value = z.slug; }
  renderZhkInfo();
}
function renderZhkInfo() {
  const L = t(), z = zhkList?.find((x) => x.slug === $("#zhkSel").value);
  $("#zhkInfo").textContent = z ? L.zhkInfo(z, (z.alt ? [z.finish, z.alt] : [z.finish]).map((f) => L.zhkFin[f]).join(" / ")) : "";
  for (const b of document.querySelectorAll("#zhkK button")) b.disabled = !z?.areas?.[b.dataset.k];
}
// ЖК: список с площадями и потолками (собирает tools/gen-seo.mjs из zhk-data.mjs)
let zhkList = null;
async function loadZhk() {
  if (zhkList) return zhkList;
  const r = await fetch("/zhk.json", { cache: "no-cache" }); if (!r.ok) throw new Error("zhk " + r.status);
  const a = await r.json(); if (!Array.isArray(a)) throw new Error("zhk");
  return (zhkList = a.filter((z) => z && /^[a-z0-9-]{2,40}$/.test(z.slug) && ["astana", "almaty"].includes(z.city) && z.ceil >= 2.4 && z.ceil <= 4.5 && z.areas));
}
async function startZhk(slug, k, fin) {
  let z = null;
  try { z = (await loadZhk()).find((x) => x.slug === slug); } catch {}
  const a = z?.areas?.[k];
  if (!z) return startFlat(k, null, null, t().zhkFail);
  const f = fin === "w" ? "whitebox" : fin === "b" ? "bare" : z.finish;
  if (!Array.isArray(a)) { if (startFlat(k, z.city, { h: z.ceil, wb: f === "whitebox", name: z.name, fin: f, noK: true }) !== false) track("zhk_open"); return; }
  const total = Math.round(((+a[0] + +a[1]) / 2) * 10) / 10;
  if (startFlat(k, z.city, { area: total * 0.9, total, h: z.ceil, wb: f === "whitebox", name: z.name, fin: f }) !== false) track("zhk_open");
}
function startFlat(k, c, o = null, say = "") {
  const own = k && typeof k === "object" ? k : null; // квартира из ссылки #fl=
  const tpl = own ? own.rooms : FLAT_TPL[k]; if (!tpl || !tpl.length) return false;
  if (S.photo ? !confirm(t().openConfirm) : !keepLast()) return false;
  flushSaves();
  const home = !S.photo && $("#work").hidden, hadPhoto = !!S.photo || home; // было фото или пришли с главной: своей комнаты без фото, к которой вернуться, нет
  if (S.photo) { orphanGo(); URL.revokeObjectURL(S.photo.url); S.photo = null; S.renders = {}; S.gen++; renderBuy(); }
  if (S.analyzing) { S.analyzing = false; setFormWait(false); busy(null); }
  const prev = S.flat.slice(), city = c || S.inp.city || "astana", t0 = Date.now();
  if (c) S.cityPicked = true;
  const ps = { inp: S.inp, roomId: S.roomId, flatEdit: S.flatEdit, saveId: S.saveId, recOff: S.recOff, tier: S.tier, flatAsk: !!S.flatAsk, linkPrices: S.linkPrices, linkMaster: S.linkMaster, handDims: S.handDims };
  if (own && prev.length > 1 && !ps.flatEdit && S.prices) try { // квартира по фото без «правите сейчас» в «Мои сметы» не попадала (круг 45)
    const a = loadSaves(), fl = JSON.parse(JSON.stringify(prev));
    const ids = (x) => x.map((f) => f.id).join(), was = a.find((x) => x.flat && ids(x.flat) === ids(fl)), total = flatJoin(fl.map((f) => estimate(f.inp, S.tier, S.prices))).total;
    if (was) Object.assign(was, { tier: S.tier, flat: fl, total }); // уже записана (комнаты по фото пишутся сами) — без второй копии
    else a.unshift({ id: t0 - 1, at: t0, name: "", src: "", inp: JSON.parse(JSON.stringify(fl[0].inp)), tier: S.tier, flat: fl, total, flatEdit: fl[0].id });
    storeSaves(a.slice(0, 10)); renderSaves();
  } catch {}
  S.saveId = S.recOff = null; S.handDims = false; S.pickNew = !own;
  if (S.shared) { S.shared = false; history.replaceState(null, "", location.pathname); }
  S.example = S.ownLink = S.askLink = S.ptLink = false; S.sharedStart = null; S.sharedNoStart = false; S.openPlan = false; dropToast(); 
  // ЖК: шаблон растягиваем до площади пола квартиры (санузлы как есть), потолки ЖК, новостройка — как на страницах ЖК
  const base = own ? 1 : tpl.reduce((s, r) => s + r[1] * r[2], 0), wet = own ? 0 : tpl.filter((r) => r[0] === "bathroom").reduce((s, r) => s + r[1] * r[2], 0);
  const kx = o?.area ? Math.sqrt(Math.max(0.4, (o.area - wet) / (base - wet))) : 1;
  S.flat = own ? own.rooms.map((inp, j) => ({ id: t0 + j, inp: JSON.parse(JSON.stringify(inp)) })) : tpl.map(([room, width, length, windows, doors = 1], j) => {
    const kk = room === "bathroom" ? 1 : kx;
    const inp = { city, room, width: Math.min(15, Math.round(width * kk * 100) / 100), length: Math.min(15, Math.round(length * kk * 100) / 100), height: o?.h || 2.7, windows, doors, condition: o ? "bare" : "needs_full" };
    inp.scope = defaultScope(inp);
    if (room === "hallway") inp.scope.doors = false; // проёмы прихожей — это двери комнат, они уже в комнатах
    if (o?.wb) { inp.whitebox = true; inp.scope.screed = false; } // предчистовая: стяжка и штукатурка уже есть
    return { id: t0 + j, inp };
  });
  resetRoomExtras();
  if (own) S.tier = own.tier;
  // ту же ссылку открыли ещё раз — та же запись в «Моих сметах»: «куплено», «сделано» и дата начала пропадали вместе со старой записью (круг 57)
  const twin = loadSaves().find((x) => x.flat && (own || !x.name) && saveSig(own?.ask ? { ...x, tier: S.tier } : x) === saveSig({ flat: S.flat, tier: S.tier }));
  if (twin) { if (own?.ask && TIERS.includes(twin.tier)) S.tier = twin.tier; S.flat = twin.flat; S.saveId = twin.id; }
  S.linkMaster = !!own?.brand; S.linkPrices = {}; // чьи цены: в присланной квартире — мастера, а не «ваша цена» (круг 51)
  if (own) for (const r of own.rooms) for (const [k, v] of Object.entries(r.prices || {})) (S.linkPrices[k] ||= []).push(v);
  S.flatAsk = !!own?.ask;
  if (own?.brand && !S.brand) { S.via = { ...own.brand }; try { localStorage.setItem(VIA_KEY, lsJSON({ ...S.via, at: Date.now() })); } catch {} } // квартира от мастера — кнопки пишут ему
  saveFlat();
  // на экране — первая комната квартиры (гостиная), её можно править; остальные — в списке «Квартира»
  S.inp = JSON.parse(JSON.stringify(S.flat[0].inp)); S.roomId = S.flatEdit = S.flat[0].id;
  startManual(true);
  window.scrollTo({ top: 0 });
  track(own ? (own.ask ? "flat_ask_open" : "flat_link_open") : "flat_tpl");
  const L = t();
  const msg = say ? say : own ? (own.cut ? L.flatCut(own.rooms.length, own.cut) : own.ask ? L.flatAskOpened : L.flatLinkOpened) : o?.noK ? L.zhkNoK(o.name, k) : o?.name ? L.zhkOpened(o.name, k, fmtNum(flatArea()), String(o.h).replace(".", ","), L.zhkFin[o.fin] || "", o.total ? fmtNum(o.total) : "") : L.flatReplaced;
  if (prev.length) toast(msg, { label: L.undo, fn: () => {
    clearTimeout(savesTimer); savesTimer = 0;
    const nid = S.saveId; if (nid && nid !== ps.saveId && nid !== twin?.id) { storeSaves(loadSaves().filter((x) => x.id !== nid)); renderSaves(); }
    Object.assign(S, ps, { flat: prev });
    backFlat(hadPhoto, home);
  } });
  else toast(msg);
  const sel = own?.ask ? "#askVote" : "#flat"; S.scrollFlat = sel;
  requestAnimationFrame(() => { const fl = $(sel); if (!fl || fl.hidden) return; S.scrollFlat = false; fl.scrollIntoView({ behavior: SM(), block: sel === "#flat" ? "start" : "center" }); fl.setAttribute("tabindex", "-1"); fl.focus({ preventScroll: true }); });
}
// комнату добавили или вернули: город у квартиры один, двери прихожей — это двери комнат (круг 49: и без фото; раньше сумма зависела от порядка комнат)
function flatFix(added) {
  if (S.flat.length < 2) return;
  for (const f of S.flat) f.inp.city = S.inp.city;
  if (S.flat.length > 2 && added.inp.room !== "hallway") return; // прихожую поправили раньше; двери, отмеченные руками, не трогаем
  for (const f of S.flat) if (f.inp.room === "hallway") f.inp.scope = { ...defaultScope(f.inp), ...(f.inp.scope || {}), doors: false };
  if (hallInFlat() && ({ ...defaultScope(S.inp), ...(S.inp.scope || {}) }).doors) { S.inp.scope = { ...defaultScope(S.inp), ...(S.inp.scope || {}), doors: false }; buildScope(); saveFlat(); recalc(); }
}
// запись этой квартиры в «Моих сметах» (до новой комнаты): квартира из фото — одна запись, которая растёт, а не новая на каждое фото (круг 49)
function flatRec(before) {
  if (!before.length) return null;
  flushSaves();
  const ids = before.map((f) => f.id).join(), k = (i) => JSON.stringify([i.room, i.width, i.length, i.height, i.windows, i.doors, i.condition]);
  return loadSaves().find((x) => x.id !== S.saveId && (before.length > 1 ? x.flat && x.flat.map((f) => f.id).join() === ids : !x.flat && !x.src && k(x.inp) === k(before[0].inp))) || null;
}
// отметки «куплено» и «сделано» идут за комнатой: пока комната одна, ключ — номер сметы, в квартире — ещё и номер комнаты (круг 50: после «Добавить» они пропадали)
const roomPre = (id) => (S.saveId ? `s${S.saveId}${S.flat.length > 1 ? "." + id : ""}|` : "");
function marksTo(from, to) {
  if (!from || !to || from === to) return false;
  let n = 0;
  for (const o of [bought, done]) for (const k of Object.keys(o)) if (k.startsWith(from)) { const nk = to + k.slice(from.length); if (!(nk in o) || (o[k] && !o[nk])) o[nk] = o[k]; delete o[k]; n++; }
  if (n) { saveBought(); saveDone(); if ($("#planBox")?.open && S.results) renderPlan(); }
  return n > 0;
}
const moveStart = (from, to) => { // дата начала — за сметой: у новой записи своей даты нет — переносим
  if (!from || !to || from === to) return false;
  const o = loadStarts(); if (!o[from] || o[to]) return false;
  o[to] = o[from]; saveStarts(o); return true;
};
function addRoom() {
  const sc = startScope(), shd = S.shared && !S.ownLink ? S.sharedStart : null;
  addRoom1();
  if (!S.saveId || S.shared) return;
  let ch = moveStart(sc, startScope());
  if (shd) { const o = loadStarts(); if (!o[startScope()]) { o[startScope()] = shd; saveStarts(o); ch = true; } }
  if (ch) { if ($("#planBox")?.open) renderPlan(); renderBudget(); }
}
function addRoom1() {
  const pre = markPre(), before = S.flat.map((f) => f.id), cur = S.photo ? S.roomId : S.flatEdit, was = before.includes(cur);
  addRoom0();
  if (S.flat.length <= before.length || !before.length) return;
  const id = S.flat[S.flat.length - 1].id, one = before.length === 1 ? before[0] : null;
  if (was) { if (one) marksTo(pre, roomPre(one)); return; } // правили комнату квартиры, новая — её копия без отметок
  if (one && pre !== `s${S.saveId}|`) marksTo(`s${S.saveId}|`, roomPre(one));
  marksTo(pre, roomPre(id));
}
// одна и та же комната (то же фото) не задваивается — обновляется
function addRoom0() {
  if (!S.results || S.analyzing) return; // во время анализа S.inp ещё от прошлого фото
  const inp = JSON.parse(JSON.stringify(S.inp));
  if (S.flatEdit && !S.photo && S.flat.some((f) => f.id === S.flatEdit)) {
    const dt = Date.now() - (S.lastAdd || 0);
    if (S.flat.length >= 20) return toast(t().flatMax); // r44: 21-я комната — не молча
    if (dt >= 0 && dt < 800) return; // второй клик двойного
    S.lastAdd = Date.now(); S.handDims = false; // меряли прежнюю комнату, а не эту копию
    S.roomId = S.flatEdit = Date.now();
    S.flat.push({ id: S.roomId, inp }); flatFix(S.flat[S.flat.length - 1]);
    saveFlat(); save(); renderBudget(); toast(S.flatLost ? t().storageFull : t().roomAddedEdit); track("flat_add"); // save: иначе F5 сразу после «добавить» правил прежнюю комнату (круг 44)
    flatFlash(); focusHead("#flat h2"); // фокус — туда, куда прокрутили (кнопка уехала за экран)
    return;
  }
  const i = S.flat.findIndex((f) => f.id === S.roomId);
  // с фото «та же комната» = то же фото (правки размеров обновляют её). Без фото (вручную, по ссылке) фото нет —
  // поменяли параметры и нажали ещё раз = следующая комната, иначе вторую комнату было не добавить
  const key = (x) => JSON.stringify(cleanInp({ ...x, city: undefined, laborOnly: undefined, reserve: undefined, prices: undefined }));
  const same = i >= 0 && (S.photo ? !(S.flatSync !== S.roomId && S.flat[i].inp.room !== inp.room) : key(S.flat[i].inp) === key(inp));
  if (same) { S.flat[i].inp = inp; toast(t().roomUpdated); }
  else {
    if (S.flat.length >= 20) return toast(t().flatMax);
    if ((S.photo ? !S.cityHand : S.cityFrom === S.inp.city) && S.flat.length && S.inp.city !== S.flat[0].inp.city && S.flat.every((f) => f.inp.city === S.flat[0].inp.city)) { if (!S.photo) flushSaves(); S.inp.city = inp.city = S.flat[0].inp.city; syncForm(); recalc(); if (!S.photo) { clearTimeout(savesTimer); savesTimer = 0; } /* запись присланной сметы остаётся в своём городе */ } // новая комната встаёт в город квартиры, а не переносит всю квартиру в свой
    const rec = flatRec(S.flat); // и комната без фото: иначе квартира раздваивалась в «Моих сметах» и теряла отметки (круг 51)
    S.roomId = Date.now();
    if (S.photo) S.flatEdit = null; // прихожая остаётся как была
    S.lastAdd = Date.now(); S.flat.push({ id: S.roomId, inp }); S.recOff = null;
    if (!S.shared && rec) { storeSaves(loadSaves().filter((x) => x.id !== S.saveId || x.name)); S.saveId = rec.id; }
    if (S.shared && !S.photo) { // чужая смета стала комнатой своей квартиры — дальше это своя квартира: в WhatsApp уходила одна комната (круг 49)
      if (!S.ownLink && !S.example && S.sharedBrand && !S.brand) { S.via = { ...S.sharedBrand }; try { localStorage.setItem(VIA_KEY, lsJSON({ ...S.via, at: Date.now() })); } catch {} }
      flushSaves(); S.shared = S.example = S.ownLink = S.askLink = S.ptLink = false; S.sharedStart = null; S.sharedNoStart = false; S.openPlan = false; S.saveId = rec?.id || S.saveId || Date.now(); // записи квартиры нет — номер тот же, отметки не теряются (круг 51)
      history.replaceState(null, "", location.pathname); S.flatEdit = S.roomId; startManual(true);
    }
    // без фото комната сразу «правится сейчас»: правки формы идут в неё, следующая — снова «＋ Добавить» (круг 45)
    if (!S.photo && S.manualMode && !S.shared) { S.flatEdit = S.roomId; save(); toast(t().roomAddedManual); }
    else toast(t().roomAdded, { ms: 2200 }); // коротко: плашка внизу закрывала кнопку «Сфотографировать следующую»
    track("flat_add");
  }
  if (S.photo) S.flatSync = S.roomId;
  if (!same) flatFix(S.flat[S.flat.length - 1]);
  saveFlat(); if (S.flatLost) toast(t().storageFull, { ms: 12000 }); save(); renderBudget(); // save: иначе F5 сразу после «Добавить» забывал, что эта комната уже в квартире, и предлагал её второй раз
  flatFlash();
}
// 21.12 «нажал „Добавить комнату“ — ничего не заметил»: везём к блоку квартиры и подсвечиваем его
function flatFlash() {
  const f = $("#flat"); if (!f || f.hidden) return;
  f.scrollIntoView({ behavior: SM(), block: "center" });
  f.classList.remove("flash"); void f.offsetWidth; f.classList.add("flash");
  clearTimeout(flatFlash.t); flatFlash.t = setTimeout(() => f.classList.remove("flash"), 1800);
}
// «2-комн» и своя спальня по фото — в квартире две спальни: предлагаем убрать типовую (круг 71). Номер лишней комнаты или −1
function typDup() {
  if (!S.photo || S.flatSync !== S.roomId || S.shared) return -1;
  const me = S.flat.find((f) => f.id === S.roomId); if (!me) return -1;
  const is = (f, [room, w, l]) => f.id !== me.id && f.inp.room === room && +f.inp.width === w && +f.inp.length === l && +f.inp.height === 2.7;
  let best = null, n = 0; for (const a of Object.values(FLAT_TPL)) { const c = a.filter((x) => S.flat.some((f) => is(f, x))).length; if (c > n) { n = c; best = a; } }
  if (!best || S.flat.length <= best.length) return -1;
  return S.flat.findIndex((f) => f.inp.room === me.inp.room && best.some((x) => is(f, x)));
}
function renderFlat() {
  const L = t();
  { const el = $("#flatDup"), i = S.flat.length ? typDup() : -1; if (el) { el.hidden = i < 0; if (i >= 0) { el.querySelector("span").textContent = L.typDup(L.rooms[S.flat[i].inp.room]); el.querySelector("button").textContent = L.typDupBtn; } } }
  $("#flat").hidden = !S.flat.length || !S.prices;
  if ($("#addRoomNote")) $("#addRoomNote").hidden = S.flat.length > 0; // пояснение нужно, пока квартира пустая
  { const ask = !!S.flatAsk || !!(S.shared && S.askLink), nx = $(".flat-next"), a2 = $("#addRoom2");
    // сняли следующую комнату, а в квартире её ещё нет — кнопка «＋ Добавить» прямо здесь, а не в свёрнутом «Ещё»
    // фото поверх комнаты квартиры: в списке и итоге ещё прежняя, а смета рядом — уже по фото; говорим кнопкой (круг 57)
    const old = !!S.photo && S.flat.some((f) => f.id === S.roomId && f.inp.room === S.inp.room);
    const add = !ask && !!S.photo && !!S.results && !S.analyzing && !S.notRoomMsg && (old || S.flat.length < 20) && !(S.flatSync === S.roomId && S.flat.some((f) => f.id === S.roomId));
    if (a2) { a2.hidden = !add; if (add) a2.textContent = (old ? L.updRoomThis : L.addRoomThis)(L.rooms[S.inp.room] || "", fmtNum(geometry(S.inp).floor)); }
    if (nx) nx.hidden = ask || add || S.flat.length >= 20; } // чужую квартиру прислали «посоветуй» — снимать комнаты тут незачем
  $("#flat").classList.toggle("no-print", !flatOn()); // и квартира из фото (круг 49)
  const full = S.flat.length >= 20; if ($("#flatHint")) $("#flatHint").textContent = full ? L.flatMax : L.flatHint;
  if ($("#flatHint")) $("#flatHint").hidden = !full && ["kitchen", "bathroom"].every((r) => S.flat.some((f) => f.inp?.room === r)) || !!S.flatAsk; // круг 45: «добавляйте кухню и санузел» — только если их нет
  if ($("#flat").hidden) { $("#flatList").innerHTML = ""; $("#flatTotal").innerHTML = ""; return; }
  $("#flatList").innerHTML = S.flat.map((f) => {
    const g = geometry(f.inp);
    const cur = f.id === S.flatEdit && !S.photo;
    return `<li${cur ? ' class="cur"' : ""}><span><button type="button" class="fl-edit" data-edit="${f.id}"${cur ? ' aria-current="true"' : ""}>${esc(L.rooms[f.inp.room] || "")} · ${fmtNum(g.floor)} м²</button>${cur ? ` <span class="fl-now">${esc(L.flatEditing)}</span>` : ""}<br><span class="q">${esc(condLabel(f.inp.condition, f.inp))} · ${esc((L[f.inp.city] || "").replace(/-/g, "\u2011"))}${f.inp.laborOnly ? ` · ${esc(L.laborShort)}` : ""}</span></span>
      <span class="s">${fmt(estimate(f.inp, S.tier, S.prices).total)}</span><button type="button" class="rm" data-id="${f.id}" aria-label="${esc(L.remove)}: ${esc(L.rooms[f.inp.room] || "")} ${fmtNum(g.floor)} м²" title="${esc(L.remove)}">×</button></li>`;
  }).join("");
  const tot = flatTotals();
  $("#flatTotal").innerHTML = TIERS.map((tr) => `<button type="button" class="${tr === S.tier ? "sel" : ""}" data-ftier="${tr}" aria-pressed="${tr === S.tier}"><span>${L.tiers[tr]} · ${fmtNum(flatArea())} м²</span><b>${fmt(tot[tr])}</b></button>`).join("");
  if ($("#flatJoin")) $("#flatJoin").textContent = tot.save[S.tier] > 0 ? L.flatJoin(fmt(tot.save[S.tier])) : "";
  // для сравнения — типовая квартира с тем же числом жилых комнат, по тем же ценам (из таблицы на /remont/)
  const living = S.flat.filter((f) => ["living", "bedroom", "kids", "office"].includes(f.inp.room)).length;
  const k = Math.max(1, Math.min(3, living)), city = cityId(S.flat[0].inp.city);
  const typ = FLAT_TPL[k].map(([room, width, length, windows, doors = 1]) => { const inp = { city, room, width, length, height: 2.7, windows, doors, condition: "needs_full" }; inp.scope = defaultScope(inp); if (room === "hallway") inp.scope.doors = false; return inp; });
  const tSum = flatJoin(typ.map((i) => estimate(i, S.tier, S.prices))).total, tArea = typ.reduce((s, i) => s + geometry(i).floor, 0);
  // своя квартира и есть типовая (открыли «2-комн») — сравнивать не с чем
  // «только работа» — сравнивать с полным ремонтом нечестно
  // свои цены, другой запас, «только работа», разные города, 4+ комнат — сравнение было бы нечестным
  const plain = S.flat.every((f) => !f.inp.laborOnly && !(f.inp.prices && Object.keys(f.inp.prices).length) && reserveRate(f.inp) === 0.1 && cityId(f.inp.city) === city) && living <= 3;
  if ($("#flatTypical")) $("#flatTypical").textContent = living && plain && Math.abs(tSum - tot[S.tier]) > 1000 ? L.typicalCmp(k, fmtNum(tArea), L.cityIn[city], fmt(tSum), L.tiers[S.tier].toLowerCase()) : "";
}

// ---------- ссылка на смету: получатель видит те же цифры (без фото) ----------
const SCOPE_KEYS = ["floor", "walls", "ceiling", "doors", "electric", "screed", "apron"];
// FNV-1a → 5 знаков base36
const tailSum = (s) => { let h = 0x811c9dc5; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36).slice(0, 5); };
const cleanTail = (s) => s.replace(/[\uD800-\uDFFF]/g, (c, i, str) => (/[\uD800-\uDBFF]/.test(c) && /[\uDC00-\uDFFF]/.test(str[i + 1] || "")) || (/[\uDC00-\uDFFF]/.test(c) && /[\uD800-\uDBFF]/.test(str[i - 1] || "")) ? c : "");
function shareLink() {
  const i = S.inp, sc = { ...defaultScope(i), ...(i.scope || {}) };
  const bits = SCOPE_KEYS.map((k) => (sc[k] ? 1 : 0)).join("");
  // «.0» у дверей — метка нового формата: в нём всегда 15+ полей, короче — значит, мессенджер обрезал (старые сайты читают «1.0» как 1; круг 58)
  const q = [cityCode(i.city), i.room, i.width, i.length, i.height, i.windows, `${i.doors}.0`, i.condition, bits, (sc.wallFinish === "wallpaper" ? "w" : "p")[hasWallpaper(i) ? "toUpperCase" : "toString"](), S.tier, sc.ceilingType === "paint" ? "c" : "s", (sc.floorType === "tile" ? "t" : "l")[S.results?.[S.tier]?.materials?.some((m) => m.id === "molding") ? "toUpperCase" : "toString"](), i.whitebox ? (i.laborOnly ? "x" : "w") : i.laborOnly ? "o" : "m",
    "", "", ""];
  const pr = Object.entries(i.prices || {}).filter(([k, v]) => /^[a-z_]+@(econ|mid|premium)$/.test(k) && +v > 0).map(([k, v]) => `${k}.${Math.round(v)}`).join(",");
  const br = activeBrand() ? `${activeBrand().name}|${(activeBrand().phone || "").replace(/[^\d+]/g, "")}` : "";
  const res = String(Math.round(reserveRate(i) * 100));
  // ссылки на сайт уходят с суммированием уже очищенных строк (как их увидит получатель)
  q[14] = pr || br ? `${res}.${tailSum(`${pr}~${cleanTail(br)}`)}` : res; q[15] = pr; q[16] = br;
  q.splice(17);
  const qs = q.join("~").replace(/~+$/, "");
  return `${siteOrigin()}${S.lang === "kk" ? "/kk/" : "/"}#e=${encodeURIComponent(qs.replace(/[\uD800-\uDFFF]/g, (c, i, str) => (/[\uD800-\uDBFF]/.test(c) && /[\uDC00-\uDFFF]/.test(str[i + 1] || "")) || (/[\uDC00-\uDFFF]/.test(c) && /[\uD800-\uDBFF]/.test(str[i - 1] || "")) ? c : ""))}`;
}
function roomFromFields(p) {
  const num = (v, lo, hi, d) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const room = ROOMS.includes(p[1]) ? p[1] : "other", cond = CONDS.includes(p[7]) ? p[7] : "needs_full";
  const inp = { city: cityByCode(p[0]), room, width: num(p[2], minW(room), 15, 3.2), length: num(p[3], minW(room), 15, 4.2), height: num(p[4], 2.2, 4.5, 2.7),
    windows: Math.round(num(p[5], 0, 6, 1)), doors: Math.round(num(p[6], 1, 6, 1)), condition: cond };
  inp.scope = { ...defaultScope(inp), wallFinish: p[9] === "w" || p[9] === "W" ? "wallpaper" : "paint" };
  if (p[9] === "W" || p[9] === "P") inp.wallsNow = "обои"; // у отправителя на стенах обои — их снятие в смете (круг 45)
  if (/^[01]{6,7}$/.test(p[8])) SCOPE_KEYS.forEach((k, j) => { if (j < p[8].length) inp.scope[k] = p[8][j] === "1"; });
  if (p[11] === "c") inp.scope.ceilingType = "paint";
  if (p[12] === "t" || p[12] === "T") inp.scope.floorType = "tile";
  if (p[12] === "T" || p[12] === "L") inp.style = "neoclassic"; // в смете отправителя были молдинги неоклассики
  if (p[13] === "o" || p[13] === "x") inp.laborOnly = true;
  if ((p[13] === "w" || p[13] === "x") && cond === "bare") inp.whitebox = true;
  const [resv] = String(p[14] || "").split(".");
  if (["0", "5", "10"].includes(resv)) inp.reserve = +resv / 100;
  return inp;
}
// квартира в ссылке (#fl=уровень!комната!комната…, поля комнаты — как в #e=): получатель видит все комнаты и итог (круг 45)
// комнату с фото убрали из квартиры (roomId есть, а в списке нет) — квартира из остальных комнат всё равно на экране: её и отправляем (круг 49)
const flatOn = () => S.flat.length > 1 && !!S.prices && (inFlat() || (!!S.photo && !!S.roomId));
const roomGone = () => !!S.photo && !!S.roomId && !S.flat.some((f) => f.id === S.roomId);
// прихожая в квартире (ручной или из фото): её проёмы — двери комнат, они уже посчитаны в комнатах (круг 48: из фото дверь шла дважды)
function hallInFlat(room = S.inp.room) {
  return room === "hallway" && S.flat.length > 1 && ((!!S.flatEdit && S.flat.some((f) => f.id === S.flatEdit)) || (!!S.photo && S.flat.some((f) => f.id === S.roomId)));
}
function roomCode(i) {
  const sc = { ...defaultScope(i), ...(i.scope || {}) };
  const mold = TIERS.some((tr) => estimate(i, tr, S.prices).materials.some((m) => m.id === "molding"));
  return [cityCode(i.city), i.room, i.width, i.length, i.height, i.windows, i.doors, i.condition, SCOPE_KEYS.map((k) => (sc[k] ? 1 : 0)).join(""), (sc.wallFinish === "wallpaper" ? "w" : "p")[hasWallpaper(i) ? "toUpperCase" : "toString"](), "", sc.ceilingType === "paint" ? "c" : "s", (sc.floorType === "tile" ? "t" : "l")[mold ? "toUpperCase" : "toString"](), i.whitebox ? (i.laborOnly ? "x" : "w") : i.laborOnly ? "o" : "m", String(Math.round(reserveRate(i) * 100)), ownPr(i)].join("~").replace(/~+$/, "");
}
const ownPr = (i) => { const v = Object.entries(i.prices || {}).filter(([k, v]) => /^[a-z_]+@(econ|mid|premium)$/.test(k) && +v > 0 && +v < 1e8).map(([k, v]) => `${k}.${Math.round(v)}`).join(","); return v ? `s.${tailSum(v)},${v}` : ""; };
const pricesOk = (v) => { const m = String(v || "").match(/^s\.([a-z0-9]{1,5}),(.*)$/); return m ? m[1] === tailSum(m[2]) : !v || String(v).includes("@"); }; // нет суммы — старая ссылка
const parsePrices = (v) => { const o = {}; for (const pair of String(v || "").split(",")) { const [k, n] = pair.split("."); if (/^[a-z_]+@(econ|mid|premium)$/.test(k) && +n > 0 && +n < 1e8) o[k] = Math.round(+n); } return Object.keys(o).length ? o : null; };
// заголовок: уровень~число комнат~мастер (имя|телефон) — получатель видит, если ссылку обрезали, и пишет тому же мастеру (круг 45)
function flatLink() {
  const b = activeBrand(), nm = b ? cleanName(b.name).replace(/!/g, "") : "";
  const hd = [S.tier, S.flat.length, nm ? encodeURIComponent(`${nm}|${(b.phone || "").replace(/[^\d+]/g, "")}`) : ""].join("~").replace(/~+$/, "");
  return `${siteOrigin()}${S.lang === "kk" ? "/kk/" : "/"}#fl=${hd}!${S.flat.map((f) => roomCode(flatLink.noOwn ? { ...f.inp, prices: null } : f.inp)).join("!")}`;
}
// r44: ссылка на квартиру длиннее, чем откроет FLAT_HASH (2 400), — у получателя «ссылка обрезана». Сначала говорим отправителю
// и предлагаем отправить без своих цен; второе нажатие той же кнопки отправляет как есть
function flatLinkOk(go) {
  if (!flatOn() || flatLink.noOwn) return true;
  const h = flatLink().split("#fl=")[1] || "";
  if (h.length <= 2400 || flatLinkOk.told === h) return true;
  flatLinkOk.told = h;
  const L = t(), cut = (() => { flatLink.noOwn = true; try { return (flatLink().split("#fl=")[1] || "").length <= 2400; } finally { flatLink.noOwn = false; } })();
  toast(cut ? L.linkLong : L.linkLongAll, cut ? { label: L.linkNoOwn, fn: () => { flatLink.noOwn = true; try { go(); } finally { flatLink.noOwn = false; } } } : { ms: 8000 });
  return false;
}
function openFlatLink(code, ask) {
  const dec = (x) => { try { return decodeURIComponent(x); } catch { return ""; } };
  const parts = code.replace(/%7E/gi, "~").replace(/%21/g, "!").split("!"), hd = parts[0].split("~").map(dec);
  const want = /^\d{1,2}$/.test(hd[1] || "") ? +hd[1] : 0;
  let priceCut = false;
  const rs = parts.slice(1, 21).map((r) => r.split("~").map(dec)), z = rs[rs.length - 1];
  if (z && z.length >= 10 && !["0", "5", "10"].includes(z[14])) rs.pop(); // последнюю комнату обрезало на «только работа», запасе или материалах — сумма молча выходила другой (круг 57)
  const rooms = rs.filter((p) => p.length >= 10 && p.length <= 16).map((p) => { const inp = roomFromFields(p), ok = pricesOk(p[15]), pr = ok ? parsePrices(p[15]) : null; if (pr) inp.prices = pr; if (!ok) priceCut = true; return inp; });
  if (!rooms.length) { toast(want ? t().linkBroken : t().linkCut); return false; }
  let brand = null;
  if (hd[2]) { const [name, ph] = hd[2].split("|"), nm = foreignName(name), phone = /^\+7\d{10}$/.test(String(ph || "")) ? String(ph) : ""; if (nm || phone) brand = { name: nm || masterWord(), phone }; }
  const r = startFlat({ rooms, tier: TIERS.includes(hd[0]) ? hd[0] : "mid", ask, brand, cut: want > rooms.length ? want : 0 });
  if (priceCut) setTimeout(() => toast(t().linkCut, { ms: 9000 }), 3600); // цену мастера обрезал мессенджер — считаем по рыночной и говорим
  return r;
}
function openShared() {
  const m = location.hash.match(/^#e=([^&]+)/);
  if (!m) return false;
  flushSaves();
  // мессенджеры иногда обрезают ссылку посреди «%D0…» — тогда decodeURIComponent бросает и страница оставалась без цен
  let p;
  // декодируем по полям: битый хвост (обычно имя мастера) теряем, а размеры и уровень — нет
  p = m[1].split(/~|%7E/i).map((x) => { try { return decodeURIComponent(x); } catch { return ""; } });
  if (p.length < 11 || p.length > 17) { setTimeout(() => toast(t().linkBroken, { ms: 9000 }), 400); return false; } // старые ссылки короче: 11 — до потолка, 12 — до пола, 14 — до запаса и своих цен
  const inp = roomFromFields(p), sum = String(p[14] || "").split(".")[1];
  // открыли ссылку поверх своего фото — фото к этим цифрам не относится (иначе карточка склеит чужую смету с ним)
  if (S.photo && saveTimer) { clearTimeout(saveTimer); save.run?.(); } // фото уже закодировано (setPhoto) — запись синхронная
  if (S.photo) { orphanGo(); URL.revokeObjectURL(S.photo.url); S.photo = null; S.renders = {}; S.gen++; S.roomId = null; renderBuy(); }
  // хвост обрезан (сумма не сходится) — свои цены и мастера не берём: лучше рыночные цены, чем искажённые
  S.linkCut = /\.0$/.test(p[6]) && p.length < 15;
  S.flatAsk = false;
  if (sum && sum !== tailSum(`${p[15] || ""}~${cleanTail(p[16] || "")}`)) { p[15] = ""; p[16] = ""; S.linkCut = true; }
  if (p[15]) {
    inp.prices = {};
    for (const pair of p[15].split(",")) {
      const [k, v] = pair.split(".");
      if (/^[a-z_]+@(econ|mid|premium)$/.test(k) && +v > 0 && +v < 1e8) inp.prices[k] = Math.round(+v);
    }
  }
  // мастер, приславший смету: имя (без служебных знаков) и телефон
  S.sharedBrand = null;
  if (p[16]) {
    const [name, phone] = p[16].split("|");
    const nm = foreignName(name);
    // обрезанный номер не «дополняем» семёркой — иначе кнопка ведёт к постороннему
    const okPh = /^\+7\d{10}$/.test(String(phone || "")) ? String(phone) : "";
    if ((nm || okPh) && !(S.brand?.phone && S.brand.phone === okPh)) S.sharedBrand = { name: nm || masterWord(), phone: okPh }; // клиент вернул мастеру смету по его же ссылке: «Написать мастеру» открывало чат с самим собой (круг 71)
  }
  S.handDims = false; S.inp = inp; S.flatEdit = null; S.linkPrices = { ...(inp.prices || {}) }; S.linkMaster = !!S.sharedBrand;
  S.tier = TIERS.includes(p[10]) ? p[10] : "mid";
  S.shared = true; dropToast();
  S.example = /&ex(&|$)/.test(location.hash); S.exBase = null;
  // дата начала из ссылки с планом: настоящая дата, не в прошлом, не дальше двух лет; воскресенье → понедельник
  const pd = location.hash.match(/&plan=(\d{4})(\d{2})(\d{2})/);
  S.sharedStart = null; S.planPast = false; S.sharedNoStart = false;
  if (pd) {
    const d = new Date(+pd[1], +pd[2] - 1, +pd[3]), today = new Date(); today.setHours(0, 0, 0, 0);
    const real = d.getFullYear() === +pd[1] && d.getMonth() === +pd[2] - 1 && d.getDate() === +pd[3];
    const oldest = new Date(today); oldest.setDate(oldest.getDate() - 120);
    if (real && d >= oldest && d.getFullYear() <= today.getFullYear() + 2) { toWorkday(d); S.sharedStart = isoDay(d); }
    else { S.planPast = real && d < oldest; S.sharedNoStart = S.planPast; } // своя дата получателя к чужому плану не относится
  }
  S.openPlan = !!pd;
  S.ownLink = /&(own|pt)(&|$)/.test(location.hash);
  S.askLink = /&a(sk?)?(&|$)/.test(location.hash); // «помоги выбрать» — у получателя кнопки ответа
  S.ptLink = /&pt(&|$)/.test(location.hash); // пришли со страницы цен /remont/…
  // пример: город — тот, что определили по местоположению
  if (S.example && !S.ownLink && S.geoCity) inp.city = S.geoCity; // поправленный пример (&own&ex) — город из адреса
  // открыли ту же ссылку снова — та же запись в «Моих сметах» (ищем по исходной ссылке: свою правку в ней не видно)
  S.sharedSrc = S.ownLink ? srcOf("#" + shareLink().split("#")[1]) : srcOf(location.hash);
  const svd = loadSaves().find((x) => x.src && !x.flat && x.src === S.sharedSrc); // запись, которая выросла в квартиру, — уже не эта смета: её затирала одна комната
  S.saveId = svd?.id || null; S.recOff = null;
  S.linkDay = S.sharedStart || "";
  if (svd && !S.ownLink && !S.example) { const o = loadStarts(), v = o["s" + svd.id], l = o["l" + svd.id] || "-"; if (/^\d{4}-\d{2}-\d{2}$/.test(v || "") && l === (S.linkDay || "-")) { S.sharedStart = v; S.sharedNoStart = false; } }
  // 7. своя дата начала к чужой смете без даты не относится
  if (!S.sharedStart && !S.ownLink) S.sharedNoStart = true;
  window.scrollTo({ top: 0 });
  { let q = ""; try { if (sessionStorage.getItem("remont:qtH") === location.hash) q = sessionStorage.getItem("remont:qt") || ""; } catch {}
    resetRoomExtras(); try { const v = sessionStorage.getItem("remont:vt") || "", i = v.lastIndexOf("|"); if (i > 0 && v.slice(0, i) === location.hash && TIERS.includes(v.slice(i + 1))) S.voted = v.slice(i + 1); } catch {} // за что голосовал — видно и после F5
    if (q) { $("#quoteIn").value = q; try { sessionStorage.setItem("remont:qt", q); } catch {} } }
  if (svd && !S.ownLink && !S.example && svd.inp) { S.inp = JSON.parse(JSON.stringify(svd.inp)); if (TIERS.includes(svd.tier)) S.tier = svd.tier; }
  // своя ссылка: цифры — из неё, а режим «ремонт есть» в ссылку не пишется — берём из своей записи
  else if (svd && S.ownLink && svd.inp?.have) for (const k of ["have", "haveView", "haveDesign", "havePick", "haveImp", "haveCos", "haveFull", "haveScreed", "haveWas"]) if (k in svd.inp) S.inp[k] = JSON.parse(JSON.stringify(svd.inp[k]));
  // ссылку открыли посреди анализа своего фото — анализ уже не нужен, форма должна работать
  S.cityFrom = S.inp.city; // город ссылки: «＋ Добавить» в свою квартиру не переносит её туда (круг 57)
  S.analyzing = false; setFormWait(false);
  if (S.busyMode) busy(null); // r45 logic №8: оверлей «Смотрю на комнату…» не остаётся включённым под сметой по ссылке
  S.manualMode = false;
  $("#hero").hidden = true; $("#work").hidden = false;
  $(".visual").classList.add("no-photo");
  buildScope(); syncForm(); setHint();
  track(S.example ? "example_open" : S.ptLink ? "pt_open" : S.ownLink ? "own_open" : "shared_open");
  return true;
}

// ---------- смета без фото: квота картинок кончилась или фото нет под рукой ----------
function startManual(restored = false, quiet = false) {
  if (!restored) delete S.inp.style; // новая смета без фото — без стиля; сохранённая и по ссылке — со своим: молдинги неоклассики пропадали из суммы (круг 49)
  S.manualMode = true; fb2Hide();
  if (!restored && !S.shared && !S.cityHand && S.flat.length > 1 && S.flat.every((f) => f.inp.city === S.flat[0].inp.city)) S.inp.city = S.flat[0].inp.city; // квартира в Алматы — и новая комната там же (круг 45)
  S.inp.scope = S.inp.scope || defaultScope(S.inp);
  if (!restored) { $("#quoteIn").value = ""; $("#quoteOut").hidden = true; try { sessionStorage.removeItem("remont:qt"); } catch {} }
  $("#hero").hidden = true; $("#work").hidden = false;
  $(".visual").classList.add("no-photo"); showIssues();
  if (!restored) { S.saveId = S.recOff = null; delete S.inp.wbWas; S.cityFrom = null; }
  buildScope(); syncForm(); setHint();
  if (S.prices) recalc();
  if (restored) return; // после перезагрузки не считаем заново как новый заход и не прыгаем наверх
  window.scrollTo({ top: 0 });
  if (!quiet) track("manual");
}

// ---------- телефон: принимаем «8 701…», «+7 (701)…», «701…» — храним +77011234567 ----------
function normPhone(v) {
  const raw = String(v || "").trim();
  let d = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) return d.length === 11 && d[0] === "7" && d[1] === "7" && !"12".includes(d[2]) ? "+" + d : null; // с плюсом — номер целиком, ничего не дописываем
  if (d.length === 11 && (d[0] === "8" || d[0] === "7")) d = "7" + d.slice(1);
  else if (d.length === 10) d = "7" + d;
  return d.length === 11 && d[1] === "7" && !"12".includes(d[2]) ? "+" + d : null; // мобильные Казахстана +7 70x/74x–77x; городские (+7 71xx, 72xx) в WhatsApp не ответят
}
const prettyPhone = (p) => p.replace(/^\+7(\d{3})(\d{3})(\d{2})(\d{2})$/, "+7 $1 $2 $3 $4");
// окна заявки бригадам больше нет — имя и телефон, сохранённые им раньше, в браузере не держим
try { localStorage.removeItem("remont:contact"); } catch {}
// Смету прислал мастер (по ссылке) — клиент связывается с ним, а не уходит к нам в заявку: иначе мастер не станет пользоваться сервисом
function brandContact() {
  const sb = (S.shared && !S.example && !S.ownLink && S.sharedBrand) || (!(S.shared && S.example) && viaBrand());
  if (!sb) return null;
  const d = (sb.phone || "").replace(/\D/g, "");
  return d ? { name: sb.name, href: `https://wa.me/${d}`, to: d } : null;
}
function renderLeadCta() {
  const L = t(), sb = brandContact();
  const big = $("#leadBtn span"), small = $("#leadBtn small");
  if (sb && sb.href) { big.textContent = L.brandContactBtn(sb.name); small.textContent = L.brandContactSub; setDockLead(L.brandContactShort); }
  else { big.textContent = L.leadBtn; small.textContent = flatOn() ? L.leadSubFlat : L.leadSub; setDockLead(L.dockLead); }
  // смета 0 ₸ («только мебель и свет», ничего не отмечено) — мастеру отправлять нечего: кнопки прячем, подсказка «отметьте работы» уже стоит (круг 44)
  const zero = !!S.results && !(S.results.premium?.total > 0) && !inFlat();
  $("#leadBtn").hidden = zero; if ($("#sendEstimate")) $("#sendEstimate").hidden = zero; if ($("#askBtn")) $("#askBtn").hidden = zero;

}
// режим мастера: имя и телефон на смете (только в этом браузере)
const BRAND_KEY = "remont:brand";
// r42: длинное имя режем по слову с «…» (было 40 знаков посреди слова: «ремонт под клю»); лимит 60
const cutName = (s, max = 60) => { const a = [...s]; if (a.length <= max) return s; let c = a.slice(0, max - 1).join(""); const sp = c.lastIndexOf(" "); if (sp > max / 3) c = c.slice(0, sp); return c.replace(/[\s,.;:\-–—]+$/u, "") + "…"; };
const cleanName = (v) => /^\s*(null|undefined|nan|none)\s*$/i.test(String(v ?? "")) ? "" : cutName(String(v || "").replace(/(?!\u200D)[\p{C}\u200B-\u200F\u202A-\u202E\u2066-\u2069]/gu, "").replace(/[<>~|]/g, "").trim());
// имя мастера из чужой ссылки (?m=, #e=, #fl=) — без адресов сайтов, почты и «javascript:»: иначе на нашем домене
// встаёт чей угодно текст со ссылкой («Kaspi поддержка, скидка на evil.kz», r45 №7). Своё имя в режиме мастера — как ввёл
const URL_IN_NAME = /(?:https?:\/\/|www\.)\S*|\b(?:javascript|data|vbscript|mailto|tel|tg|whatsapp|intent):\S*|\S+@\S+\.\S+|[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.(?:kz|қаз|com|ru|рф|net|org|me|io|info|site|online|shop|store|pro|biz|xyz|app|dev|link|click|top|uz|kg|by|ua|co|cc|to|ly|gl|su|tk|ml)(?![\p{L}\d])\S*/giu;
// мастер из сохранённой ссылки #e=: хвост проверен суммой, как в openShared
function srcBrand(src) {
  const p = String(src).slice(3).split(/~|%7E/i).map((x) => { try { return decodeURIComponent(x); } catch { return ""; } }), sum = String(p[14] || "").split(".")[1];
  if (!p[16] || (sum && sum !== tailSum(`${p[15] || ""}~${cleanTail(p[16])}`))) return null;
  const [name, phone] = p[16].split("|"), nm = foreignName(name), ph = /^\+7\d{10}$/.test(String(phone || "")) ? String(phone) : "";
  return nm || ph ? { name: nm || masterWord(), phone: ph } : null;
}
const masterWord = () => (S.lang === "kk" ? "Шебер" : "Мастер"); // имя целиком из адреса сайта — телефон всё равно показываем (круг 50)
const foreignName = (v) => cleanName(String(v ?? "").slice(0, 300).replace(URL_IN_NAME, " ").replace(/\s{2,}/g, " "));
try { const b = JSON.parse(localStorage.getItem(BRAND_KEY) || "null"); const nm = cleanName(b?.name); if (nm) S.brand = { name: nm, phone: normPhone(b.phone) || "" }; } catch {}
const VIA_KEY = "remont:via", VIA_DAYS = 30;
// ?m=Имя~77011234567 — имя без служебных знаков, телефон только казахстанский +7 и 10 цифр
function parseVia(v) {
  const i = String(v || "").lastIndexOf("~");
  const name = foreignName(i < 0 ? v : String(v).slice(0, i)), d = i < 0 ? "" : String(v).slice(i + 1).replace(/\D/g, "");
  const phone = /^7\d{10}$/.test(d) ? "+" + d : "";
  return name || phone ? { name: name || masterWord(), phone } : null;
}
S.via = null;
try {
  const m = new URLSearchParams(location.search).get("m");
  if (m != null) {
    S.via = parseVia(m); S.viaNew = !!S.via;
    if (S.via && !S.via.phone && /~\d/.test(m)) setTimeout(() => toast(t().viaCut, { ms: 9000 }), 900); // номер обрезал мессенджер
    if (S.via) localStorage.setItem(VIA_KEY, lsJSON({ ...S.via, at: Date.now() }));
    // ?m= из адреса убираем: перезагрузка не считается новым приходом, мастер и так запомнен
    const q = new URLSearchParams(location.search); q.delete("m"); history.replaceState(history.state, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
  }
  else { const o = JSON.parse(localStorage.getItem(VIA_KEY) || "null"); if (o && Date.now() - (+o.at || 0) < VIA_DAYS * 864e5) S.via = parseVia(o.name + "~" + String(o.phone || "").replace(/\D/g, "")); else if (o) localStorage.removeItem(VIA_KEY); }
} catch {}
// сам мастер (своё имя в этом браузере) — его бренд главнее; присланная смета — бренд того, кто прислал
// смету прислал мастер — «Написать мастеру» остаётся и когда её открыли из «Моих смет»; к своим сметам он не переходит
const recBrand = () => { const x = S.saveId && loadSaves().find((y) => y.id === S.saveId); return x && x.src && !x.flat && !x.own ? srcBrand(x.src) : null; }; // own — своя: в её ссылке мастер, который был тогда, или сам человек
const viaBrand = () => (!S.brand && (recBrand() || S.via)) || null;
const activeBrand = () => S.brand || (S.shared && !S.example && !S.ownLink && S.sharedBrand) || (!(S.shared && S.example) && viaBrand()) || null;
// ссылка «для людей» (круг 41): буквы и цифры (кириллица тоже) — как есть, %-коды остаются только у пробелов и служебных знаков.
// Браузер и сканер QR сами перекодируют её при переходе; в QR кириллица — 2 байта вместо 6 («%D0%91»), код проще и крупнее
function humanUrl(u) {
  return String(u).replace(/(?:%[0-9A-F]{2})+/gi, (m) => { let s; try { s = decodeURIComponent(m); } catch { return m; } return [...s].map((c) => (/[\p{L}\p{N}\-._~!*'(),;:@/]/u.test(c) ? c : encodeURIComponent(c))).join(""); });
}
function masterLink(b = S.brand) {
  if (!b?.name) return "";
  // пробел в имени — «+» (URLSearchParams читает его как пробел): «Бригада+Асхата», а не «%D0%91%D1%80…%20…»
  return siteOrigin() + (S.lang === "kk" ? "/kk/" : "/") + "?m=" + humanUrl(encodeURIComponent(b.name + "~" + String(b.phone || "").replace(/\D/g, "")).replace(/%20/g, "+")) + "&s=master";
}
let qrMod = null;
async function renderMlQr(link) {
  const box = $("#mlQr"); if (!box || box.dataset.link === link) return;
  try {
    qrMod ??= await import("./qr.js");
    if ($("#mlOut").value !== link) return; // пока грузили — ссылка сменилась
    // модуль — целое число пикселей (иначе крупный код на обычном мониторе не читается)
    const svg = qrMod.qrSvg(link, 1), n = +svg.match(/viewBox="0 0 (\d+)/)[1], k =Math.max(2, Math.ceil(112 / n));
    box.innerHTML = qrMod.qrSvg(link, k); box.style.width = box.style.height = n * k + "px"; box.dataset.link = link; box.hidden = false;
  } catch { box.hidden = true; }
}
async function saveMlQr() {
  const link = masterLink(); if (!link) return;
  try {
    qrMod ??= await import("./qr.js");
    const svg = qrMod.qrSvg(link, 1), n = +svg.match(/viewBox="0 0 (\d+)/)[1], px = Math.max(8, Math.floor(1024 / n));
    const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await img.decode();
    const c = document.createElement("canvas"); c.width = c.height = n * px;
    const g = c.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
    if (await inappSave(blob, "qr-master-asemface.png", true, "QR")) { track("master_qr"); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "qr-master-asemface.png";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    track("master_qr");
  } catch { toast(t().offline); }
}
function renderVia() {
  const v = viaBrand(), el = $("#viaMaster"); if (!el) return;
  // чужая присланная смета показывает своего мастера — строку «от мастера по ссылке» не путаем с ней
  const off = !v || (S.shared && !S.example && !S.ownLink && S.sharedBrand);
  el.hidden = !!off;
  if (!off) el.textContent = t().viaMaster(v.name, v.phone ? prettyPhone(v.phone).replace(/ /g, " ") : "");
}
const brandLine = (b) => t().brandFrom(b.name, b.phone ? prettyPhone(b.phone) : "");
function renderBrand(fill = true) {
  const L = t(), f = $("#brandForm");
  if (fill) { f.name.value = S.brand?.name || ""; f.phone.value = S.brand?.phone ? prettyPhone(S.brand.phone) : ""; }
  if (!fill && $("#brandNow").className === "field-err") { const k = $("#brandNow").dataset.err; if (k && L[k]) $("#brandNow").textContent = L[k]; } else {
  $("#brandNow").className = "pay-ok";
  $("#brandNow").textContent = S.brand ? L.brandFrom(S.brand.name, S.brand.phone ? prettyPhone(S.brand.phone).replace(/ /g, " ") : "") : "";
  }
  $("#brandOff").hidden = !S.brand;
  if (S.brand && fill) { $("#brand").open = true; $("#moreBox").open = true; }
  if ($("#mlBox")) {
    const ok = !!(S.brand && S.brand.phone);
    $("#mlBox").hidden = !ok; $("#mlNoPhone").hidden = !S.brand || ok;
    $("#mlOut").value = ok ? masterLink() : "";
    if (ok && $("#mlQr")) renderMlQr(masterLink());
  }
  renderVia();
}

// ---------- оплата картинок: код устройства, баланс, окно пакетов ----------
const DEV_KEY = "remont:device", DEV_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // без 0/O и 1/I — код диктуют голосом
function deviceId() {
  if (S.device) return S.device;
  try { const d = localStorage.getItem(DEV_KEY); if (/^[A-HJ-NP-Z2-9]{10}$/.test(d || "")) return (S.device = d); } catch {}
  const r = crypto.getRandomValues(new Uint8Array(10));
  S.device = [...r].map((x) => DEV_ABC[x % DEV_ABC.length]).join("");
  try { localStorage.setItem(DEV_KEY, S.device); } catch {}
  return S.device;
}
const codeText = (d) => d.slice(0, 5) + "-" + d.slice(5);
// старые версии (до 12.2026) после оплаты в другом браузере переводили на новый код, а прежний клали в remont:deviceOld —
// и купленные на нём картинки стало не видно. Есть на нём картинки: нет своих — возвращаемся на него, есть — предлагаем
async function checkOldDevice() {
  let old = ""; try { old = localStorage.getItem("remont:deviceOld") || ""; } catch {}
  if (!old) return;
  const drop = () => { try { localStorage.removeItem("remont:deviceOld"); } catch {} };
  if (!/^[A-HJ-NP-Z2-9]{10}$/.test(old) || old === deviceId()) return drop();
  let j; try { const r = await fetch(API + "/api/credits", { headers: { "x-device": old } }); if (!r.ok) return; j = await r.json(); } catch { return; }
  if (!(j?.credits > 0)) return drop();
  // свой баланс сначала узнаём: на медленной сети S.credit ещё пуст — раньше код менялся молча и бросал купленные
  if (!S.credit) { await refreshCredits().catch(() => {}); if (!S.credit) return; }
  // при переходе текущий код с картинками становится «прежним» — обратный путь остаётся
  const go = () => { const cur = deviceId(), mine = S.credit?.credits > 0; try { localStorage.setItem(DEV_KEY, old); if (mine) localStorage.setItem("remont:deviceOld", cur); else drop(); } catch {} S.device = old; refreshCredits(); };
  if (!(S.credit?.credits > 0)) return go();
  toast(t().oldCode(codeText(old), j.credits), { label: t().oldCodeBtn, ms: 20000, fn: go });
}
setTimeout(() => checkOldDevice().catch(() => {}), 2500);
// открыли ссылку проверки оплаты — сразу окно оплаты (проверяющему не нужно сначала рисовать)
if (window.__fpOpen) setTimeout(async () => { await refreshCredits(); if (S.credit?.pay?.provider === "freedom" && !$("#pay").open) openPay("fpcheck"); }, 600);
$("#issues")?.setAttribute("role", "status");
for (const l of document.querySelectorAll('label[for="file"]')) if (!l.querySelector("input")) { l.tabIndex = 0; l.setAttribute("role", "button"); l.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#file").click(); } }); }


// ---------- приглашения ----------
const refCode = () => { try { return localStorage.getItem("remont:refDone") ? "" : localStorage.getItem("remont:ref") || ""; } catch { return ""; } };
{
  const q = new URLSearchParams(location.search).get("r");
  if (q != null) {
    if (/^[A-Za-z0-9_-]{30,80}$/.test(q)) try { if (!localStorage.getItem("remont:refDone") && !localStorage.getItem("remont:ref")) { localStorage.setItem("remont:ref", q); track("invite_land"); } } catch {}
    try { const u = new URL(location.href); u.searchParams.delete("r"); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch {}
  }
}
// в ссылке — код приглашения от сервера, а не код устройства (код устройства = доступ к купленным картинкам)
function invite() {
  const L = t();
  if (!S.credit?.invite) return;
  track("invite_share");
  shareText(L.inviteText(`${siteOrigin()}${S.lang === "kk" ? "/kk/" : "/"}?r=${S.credit.invite}`));
}
async function refreshCredits() {
  try {
    const r = await fetch(API + "/api/credits", { headers: { "x-device": deviceId(), ...admH(), ...fpH() }, signal: AbortSignal.timeout?.(8000) }); const j = await r.json(); if (r.ok && Number.isFinite(j?.credits)) S.credit = j;
    if (ADM && j?.adm === false) { try { localStorage.removeItem("remont:admin"); } catch {} location.reload(); return; } // ключ устарел: «без лимитов» было бы враньём
  } catch {}
  // друг пришёл по ссылке — говорим пригласившему
  if (S.credit && Number.isFinite(S.credit.refs)) {
    const mk = "remont:refs:" + new Date().toISOString().slice(0, 7);
    if (S.refsMk !== mk) { S.refsMk = mk; S.refsSeen = 0; } /* новый месяц при открытой вкладке (круг 70) */ let seen = S.refsSeen || 0; try { seen = Math.max(seen, +localStorage.getItem(mk) || 0); } catch {}
    if (S.credit.refs > seen) { S.refsSeen = S.credit.refs; try { localStorage.setItem(mk, String(S.credit.refs)); } catch {} if ((seen || S.credit.refs) && toastEl().hidden) toast(t().refBonusInviter(S.credit.refs - seen)); }
  }
  renderBuy(); renderAsk();
  if ($("#pay").open) { renderPayCode(); renderPayLead(); if (noPay() && $("#payContact")) { $("#payContact").hidden = true; payStubRender(); } } // «оплата на доработке», если ответ пришёл, когда окно уже открыто
}
function renderBuy() {
  if ($("#restoreOpen")) $("#restoreOpen").hidden = !S.credit || noPay(); // оплаты ещё нет — восстанавливать нечего
  const b = $("#buyBtn");
  // пока бесплатная картинка дня не нарисована — «Купить» не мешает: сначала человек видит, что получает
  b.hidden = !!ADM || !S.photo || !S.credit || aiOutToday() || (!(S.credit.credits > 0) && S.credit.freeLeft > 0 && !Object.keys(S.renders).length);
  if (!b.hidden) b.textContent = noPay() && !(S.credit.credits > 0) ? t().wantBtn : t().buyMore(S.credit.credits || 0); // оплата выключена — купить не зовём
  // бесплатная картинка дня — на виду: есть сегодня или «новая завтра» (повод вернуться)
  const n = $("#freeNote"), c = S.credit;
  n.hidden = b.hidden || (c.credits || 0) > 0 || c.freeWhy === "off";
  if (!n.hidden) n.textContent = c.freeLeft > 0 ? (typeof t().freeToday === "function" ? t().freeToday(c.freeLeft) : t().freeToday) : c.freeWhy === "site" ? t().freeSite : c.freeWhy === "ip" ? t().freeHeroIp : t().freeTomorrow;
  const noInv = !c || !c.canInvite || !c.invite || (c.refs || 0) >= (c.refMax || 5); // приглашать можно, когда сам уже рисовал; месячный предел — кнопку прячем
  $("#inviteLink").hidden = n.hidden || c.freeLeft > 0 || noInv;
  // на первом экране — до фото: человек сразу знает, есть ли сегодня бесплатная картинка
  const fh = $("#freeHero") || {};
  fh.hidden = !c || ((c.credits || 0) <= 0 && c.freeWhy === "off") || !$("#aiBanner").hidden;
  if (!fh.hidden) { fh.textContent = (c.credits || 0) > 0 ? t().freeHeroBal(c.credits) : c.freeLeft > 0 ? (typeof t().freeHeroOk === "function" ? t().freeHeroOk(c.freeLeft) : t().freeHeroOk) : c.freeWhy === "site" ? t().freeHeroSite : c.freeWhy === "ip" ? t().freeHeroIp : t().freeHeroUsed; fh.classList?.toggle("ok", c.freeLeft > 0 || (c.credits || 0) > 0); }
  $("#inviteBtn").hidden = noInv;
}
// окно оплаты закрыли — если открыли его из «Да, нарисовать», фокус возвращаем на эту кнопку (круг 45: уходил на фото)
function payClosed() {
  if (!S.payFromAsk) return; S.payFromAsk = false;
  // круг 41: «Ещё вариант» → «Да, нарисовать» → оплата → Esc: карточка уже спрятана (S.ask сброшен на «Да»), фокус уходил на фото.
  // Возвращаем карточку с тем же выбором и фокус на «Да, нарисовать»; нет карточки — на «Ещё вариант»
  const w = S.payWant;
  if ($("#askDraw")?.hidden && w && w.gen === S.gen && !S.rendering && !drawingNow()) {
    if (w.again && w.key === renderKey() && S.renders[w.key]) S.ask = { again: true, key: w.key };
    renderAsk();
  }
  setTimeout(() => { const g = $('#askDraw:not([hidden]) [data-a="go"]') || ($("#retry") && !$("#retry").hidden ? $("#retry") : null); g?.focus({ preventScroll: false }); }, 0);
}
function openPay(reason) {
  if (!openPay.hooked) { openPay.hooked = true; $("#pay").addEventListener("close", payClosed); }
  track("pay_open"); if (reason !== "fpcheck") trackDay("more_try");
  S.payReason = reason; S.payPack = null;
  if (!S.restoreBusy) $("#restoreMsg").textContent = ""; // ответ прошлого раза (и на прошлом языке) не держим (круг 64)
  renderPay();
  if (!$("#pay").open) { $("#pay").showModal(); const el = toastEl(); if (!el.hidden) { if (el.querySelector("button")) el.hidden = true; else $("#payLead").after(el); } } // r42 №3: под заголовком, не поверх формы; тост с кнопкой («Нарисовать…») над оплатой только уводит обратно в неё
  refreshCredits();
}
// квота ИИ на сегодня кончилась (знаем по /api/health или по ответу рисования)
function aiOutToday() {
  const out = aiFresh(S.noAI) || aiFresh(S.aiOutDay);
  if (S.aiOutDay && !out && $("#aiBanner")) $("#aiBanner").hidden = true; // страница открыта с вечера: после 05:00 картинки снова есть
  return out;
}
// отметка квоты у сервера живёт полчаса (AI_OUT_MS) и только до 05:00 — у сайта столько же, а не до конца суток
const aiFresh = (at) => at > 0 && Date.now() - at < 30 * 60e3 && new Date(at).toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10);
function aiRecheck() { clearTimeout(aiRecheck.t); aiRecheck.t = setTimeout(() => { aiOutToday(); renderBuy(); if ($("#pay").open) renderPay(); if (S.photo) renderAsk(); }, 30 * 60e3 + 1000); }
// оплата ещё не подключена: вместо «Оплатить» — «Хочу ещё», без почты и телефона; считаем, сколько людей купили бы
const noPay = () => S.credit?.pay?.provider === "none";
function wantMore() {
  const p = S.payPack && (S.credit?.packs || DEFAULT_PACKS)[S.payPack]; if (!p) return;
  trackDay("want"); trackDay(S.payPack === "p3" ? "want_s" : "want_b");
  const st = $("#payStep"); st.classList.remove("err"); st.hidden = false; st.innerHTML = `<p>${esc(t().wantOk)}</p>`; st.scrollIntoView({ block: "nearest", behavior: SM() });
}
function renderPay() {
  const L = t(), packs = S.credit?.packs || DEFAULT_PACKS;
  renderPayLead();
  const pe = Object.entries(packs), best = pe.length > 1 ? pe.reduce((a, b) => (b[1].price / b[1].n < a[1].price / a[1].n ? b : a))[0] : "";
  $("#packs").innerHTML = pe.map(([id, p]) => `<button type="button" data-pack="${esc(id)}" aria-pressed="${S.payPack === id}"${aiOutToday() ? " disabled" : ""}>${id === best ? `<span class="pack-best">${esc(L.packBest)}</span>` : ""}${esc(L.packLabel(p.n, p.price)).replace(" — ", "<br>")}${p.n > 1 ? `<small class="pack-each">${esc(L.packEach(Math.round(p.price / p.n)))}</small>` : ""}</button>`).join("");
  // 21.12 «окно оплаты очень длинное»: поле для чека и кнопка оплаты — только когда пакет выбран
  if ($("#payStub")) $("#payStub").hidden = aiOutToday() || !S.payPack;
  if ($("#payContact")) $("#payContact").hidden = aiOutToday() || !S.payPack || noPay();
  payContactLoad(); payStubRender(); // круг 45: «Выберите пакет» на месте кнопки оплаты, пока пакет не выбран (прячет CSS, когда #payStep открыт)
  if (!S.payPack) { $("#payStep").hidden = true; $("#payStep").innerHTML = ""; }
  else if (S.payIntent && !$("#payStep").hidden && !$("#payStep").contains(document.activeElement)) {
    const r = S.payIntent; if (r.mode === "card") renderCard(r); else renderSoon(S.payPack);
  }
  renderPayCode();
}
function renderPayLead() {
  const L = t();
  const out = aiOutToday();
  if ($("#remindBtn")) $("#remindBtn").hidden = !out && !["limit", "site"].includes(S.payReason);
  $("#payLead").textContent = out ? L.payAiOut : S.payReason === "limit" ? (S.credit?.freeWhy === "ip" ? L.payLeadIp : L.payLeadLimit) : S.payReason === "site" ? L.payLeadSite : L.payLeadMore;
  if (out) return;
  // оплата не подключена — говорим сразу, а не после нажатия на пакет
  if (S.credit?.pay && S.credit.pay.provider === "none") $("#payLead").textContent += " " + L.paySoonShort;
}
const STORE_OK = (() => { try { localStorage.setItem("remont:t", "1"); localStorage.removeItem("remont:t"); return true; } catch { return false; } })();
function renderPayCode() { const n = S.credit?.credits || 0, el = $("#payCode"); el.textContent = (n > 0 ? t().payCode(n) : "") + (STORE_OK ? "" : (n > 0 ? " " : "") + t().payNoStore); el.hidden = !el.textContent; }

// «Восстановить покупку» (15.12): номер из чека Freedom Pay → весь остаток с прежнего браузера переезжает сюда (оферта 4.2)
async function restoreSend(e) {
  e.preventDefault();
  const f = $("#restoreForm"), inp = f.elements.num, cardInp = f.elements.card4, msg = $("#restoreMsg"), btn = f.querySelector("button");
  let num = inp.value.trim(); if (!num) { msg.textContent = t().restoreNeed; inp.focus(); msg.scrollIntoView({ block: "nearest" }); return; } // пустое поле раньше молчало (круг 44)
  // «#123456789 от 18.12», «Номер платежа: 123 456 789» — берём сам номер (заказ или самая длинная группа цифр)
  // r41 pay №8: «p3-…-mxvohoin 20.12.2026» и «1022123800028 20.12.2026» — дату к номеру не приклеиваем: пробелы убираем только вокруг дефисов,
  // цифры через пробел склеиваем только тройками («123 456 789»)
  { const inv = (num.replace(/\s*-\s*/g, "-").match(/(?:^|[^a-z0-9])([a-z0-9]{2,4}-(?:r[a-z0-9]{12}|[a-z0-9]{10})-[a-z0-9]{4,12})(?![a-z0-9])/i) || [])[1] || (num.replace(/\s+/g, "").match(/^[a-z0-9]{2,4}-(?:r[a-z0-9]{12}|[a-z0-9]{10})-[a-z0-9]{4,12}$/i) || [])[0]; // без lookbehind: Safari < 16.4 падал на разборе всего app.js (r44 №1)
    // r42 №5: «1022123800028 20-12-2026» — дата через дефис: строка из цифр и дефисов, но номер — сплошная группа от 10 цифр
    const run = !inv && /^[\d\s-]+$/.test(num) ? (num.match(/\d{10,}/g) || []).sort((x, y) => y.length - x.length)[0] : null;
    if (inv) num = inv; else if (run && run.length < num.replace(/\D/g, "").length) num = run; else if (!/^[\d\s-]{6,30}$/.test(num)) { const d = (num.match(/\d{1,3}(?:[ -]\d{3})+(?!\d)|\d+/g) || []).sort((x, y) => y.replace(/\D/g, "").length - x.replace(/\D/g, "").length)[0]; if (d && d.replace(/\D/g, "").length >= 6 && d.length <= 30) num = d; } }
  const card4 = (cardInp?.value || "").replace(/\D/g, "").slice(-4); // «**** 4321», «43 21» — берём последние 4 цифры
  if (cardInp && card4.length !== 4) { msg.textContent = t().restoreNeedCard; cardInp.focus(); msg.scrollIntoView({ block: "nearest" }); return; } // второй признак (круг 47): номер из чека идёт подряд
  if (S.restoreBusy) return; S.restoreBusy = true; btn.disabled = true; msg.textContent = "…";
  const L = t(); let text = L.restoreErr, good = false, moved = 0;
  try {
    const r = await fetch(API + "/api/restore", { method: "POST", body: JSON.stringify({ device: deviceId(), num, card4 }), headers: { "content-type": "text/plain" }, signal: AbortSignal.timeout?.(30000) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) { good = true; moved = j.here ? 0 : +j.moved || 0; text = j.here ? L.restoreHere(j.credits) : j.moved > 0 ? L.restoreOk(j.moved, j.credits) : L.restoreEmpty; track(j.moved > 0 ? "restore_ok" : "restore_none"); }
    else text = { not_found: L.restoreNo, format: L.restoreFormat, unpaid: L.restoreWait, limit: L.restoreLimit, moves: L.restoreMoves, need_order: L.restoreOrder, spent: L.restoreSpent, limit_pay: L.restoreLimitPay, busy: L.restoreBusy, busy_here: L.restoreBusyHere, storage: L.restoreStorage }[j.error] || L.restoreErr; // r41 pay №3, №9, №10
  } catch {}
  S.restoreBusy = false; btn.disabled = false; msg.textContent = text;
  if (document.activeElement === document.body || !document.activeElement) (good ? btn : inp).focus({ preventScroll: true }); // кнопку выключали — фокус не теряем
  msg.scrollIntoView({ block: "nearest", behavior: SM() });
  if (good) { inp.value = ""; if (cardInp) cardInp.value = ""; await refreshCredits().catch(() => {}); renderPayCode(); if ($("#pay").open) renderPay();
    // r42 №10: картинки вернулись — окно оплаты закрываем, в тосте сразу кнопка «Нарисовать…» (что хотели или текущий стиль)
    if (moved > 0 && $("#pay").open) { $("#pay").close(); if (!S.payWant && S.photo) S.payWant = { style: S.style, gen: S.gen, again: !!S.renders[renderKey()], key: renderKey() }; wantToast(text); } } // окно оплаты не должно звать купить, когда картинки уже вернулись
}

// круг 45: контакт для чека (Freedom Pay требует почту или телефон). Почта — x@y.zz; телефон РК — +7 / 8 / 7 и 10 цифр, пробелы, скобки, дефисы можно
function payContact() {
  const v = String($("#payMail")?.value || "").trim();
  if (v.length <= 120 && /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,63}\.[a-z]{2,24}$/i.test(v)) return v; // как receiptContact в воркере
  const m = v.replace(/[\s()-]/g, "").match(/^(?:\+7|8|7)(\d{10})$/);
  return m ? "+7" + m[1] : "";
}
const PAY_CONTACT = "remont:payContact";
function payContactLoad() { const i = $("#payMail"); if (!i || i.value) return; try { const v = JSON.parse(localStorage.getItem(PAY_CONTACT) || "null"); if (typeof v === "string") i.value = v; } catch {} }
function payContactSave(v) { try { localStorage.setItem(PAY_CONTACT, lsJSON(v)); } catch {} }
function payMailErr(on) {
  const i = $("#payMail"), e = $("#payMailErr"); if (!i || !e) return;
  i.classList.toggle("bad", on); if (on) i.setAttribute("aria-invalid", "true"); else i.removeAttribute("aria-invalid");
  e.hidden = !on; e.textContent = on ? t().payMailErr : "";
  if (on) { i.focus({ preventScroll: true }); i.scrollIntoView({ block: "center", behavior: SM() }); }
}
// «Оплатить N ₸» до счёта: без контакта запрос не уходит — подсвечиваем поле
function payStubRender() {
  const b = $("#payStub"); if (!b) return;
  const p = S.payPack && (S.credit?.packs || DEFAULT_PACKS)[S.payPack];
  b.disabled = !p || S.payBusy === S.payPack; b.textContent = p ? (noPay() ? t().wantGo : t().payGo)(+p.price) : t().payPick;
}
function payGo() { if (!S.payPack) return; if (noPay()) return wantMore(); if (!payContact()) { payMailErr(true); return; } choosePack(S.payPack); }
// пакет выбран: контакт уже есть — счёт сразу (как раньше), нет — только выбор, счёт по «Оплатить»
function pickPack(pack) {
  if (payContact() && !noPay()) return choosePack(pack);
  if (aiOutToday()) return;
  S.payPack = pack; S.payIntent = null; renderPay(); $("#payStep").hidden = true; $("#payStep").innerHTML = ""; payStubRender();
  $(`#packs [data-pack="${pack}"]`)?.focus();
}
async function choosePack(pack) {
  const contact = payContact(); if (!contact) { S.payPack = pack; renderPay(); payMailErr(true); return; }
  payMailErr(false); payContactSave(contact);
  if (S.payBusy === pack) { S.payPack = pack; renderPay(); const st = $("#payStep"); st.hidden = false; st.textContent = "…"; return; } // счёт уже создаётся: окно закрыли и открыли — нажатие не пропадает (круг 54)
  if (aiOutToday()) return; // картинок сегодня нет
  S.payPack = pack; S.payBusy = pack; renderPay();
  $(`#packs [data-pack="${pack}"]`)?.focus();
  const step = $("#payStep"); step.classList.remove("err"); step.hidden = false; step.textContent = "…";
  let r = { mode: "error" }; // сбой сети или 429/502 — это не «оплата скоро», а «попробуйте позже»
  // r42 №4: после отказа на странице оплаты (?paid=0) — новый счёт, а не прежний отказанный
  let fresh = 0; try { fresh = Date.now() - (+localStorage.getItem("remont:payFresh") || 0) < 3 * 3600e3 ? 1 : 0; } catch {}
  try { const res = await fetch(API + "/api/pay/intent", { method: "POST", headers: { "content-type": "application/json", ...fpH() }, body: JSON.stringify({ device: deviceId(), pack, lang: S.lang, contact, ...(fresh ? { fresh: 1 } : {}) }), signal: AbortSignal.timeout?.(28000) }); const j = await res.json(); if (res.ok) r = j; else if (j?.error === "contact") r = { mode: "contact" }; /* круг 45: воркер не принял контакт */ else if (j?.error === "limit" || j?.error === "limit_all") r = { mode: "error", why: j.error }; else if (j?.error === "storage") r = { mode: "error", why: "storage" }; else if (j?.error === "provider") r = { mode: "error", why: "provider" }; /* суточные лимиты счетов — честный текст, не «через минуту» (r41 pay №1) */ else if (j?.error === "ai_out") { S.noAI = Date.now(); aiRecheck(); if (S.payBusy === pack) S.payBusy = null; S.payPack = null; renderPay(); renderBuy(); return; } } catch {}
  if (S.payBusy === pack) S.payBusy = null;
  if (S.payPack !== pack) return; // пока ждали — выбрали другой пакет
  if (payContact() !== contact) { S.payIntent = null; step.hidden = true; step.innerHTML = ""; renderPay(); payStubRender(); return; } // почту поправили, пока создавался счёт: чек ушёл бы на старую (круг 54)
  if (r.mode === "contact") { S.payIntent = null; step.hidden = true; step.innerHTML = ""; payStubRender(); payMailErr(true); return; }
  S.payIntent = r; r.contact = contact;
  if (r.mode === "card" && fresh) try { localStorage.removeItem("remont:payFresh"); } catch {}
  if (r.mode === "card") renderCard(r); else if (r.mode === "soon") renderSoon(pack); else { step.textContent = r.why === "limit" ? t().payLimitIp : r.why === "limit_all" ? t().payLimitAll : r.why === "storage" ? t().svcDown : r.why === "provider" ? t().payProv : t().payErr; S.payIntent = null; step.classList.add("err"); payStubRender(); } // после сбоя «Оплатить» остаётся на месте (круг 54)
  step.scrollIntoView({ block: "nearest", behavior: SM() });
}
// оплата ещё не включена
function renderSoon(pack) {
  const L = t(), step = $("#payStep");
  step.innerHTML = `<p>${esc(L.paySoon)}</p>`; // телефоны не собираем — только сообщаем
}
// оплата картой (Freedom Pay): платёжная страница в новой вкладке — фото и смета здесь не теряются.
// Пока окно открыто, раз в 4 с спрашиваем баланс: как только Freedom Pay подтвердит оплату, картинки появятся сами.
function renderCard(r) {
  const L = t(), step = $("#payStep");
  step.innerHTML = `<a class="primary pay-card" id="payCard" href="${esc(r.url)}" target="_blank" rel="noopener">${esc((S.credit?.packs || DEFAULT_PACKS)[S.payPack]?.price ? L.payGo(+(S.credit?.packs || DEFAULT_PACKS)[S.payPack].price) : L.payCardBtn)}</a>
    <p class="muted small">${esc(L.payCardHint)}</p><p class="pay-ok" id="payMsg" role="status"></p>`;
  $("#payCard").onclick = () => { track("pay_card_open"); try { let o = null; try { o = JSON.parse(localStorage.getItem("remont:payStart") || "null"); } catch {} const pk = +((S.credit?.packs || DEFAULT_PACKS)[S.payPack]?.n) || 0, pks = o && Date.now() - o.at < 3 * 3600e3 && Array.isArray(o.pks) ? o.pks.slice(-5) : []; localStorage.setItem("remont:payStart", lsJSON({ n: S.credit?.credits || 0, pays: S.credit?.pays, pk, pks: [...pks, pk], at: Date.now() })); } catch {}
    // r42 №7: что хотели нарисовать — для вкладки возврата (?paid=1): там своя кнопка «Нарисовать…», если фото то же
    try { const w = S.payWant; if (w && S.photoSig) localStorage.setItem("remont:payWant", lsJSON({ style: w.style, again: !!w.again, key: w.key, sig: S.photoSig, at: Date.now() })); else localStorage.removeItem("remont:payWant"); } catch {}
    $("#payMsg").textContent = L.payCardWait; waitPaid(); }; // pks — все пакеты, что открывали: число начисленных по факту (paidN)
}
function waitPaid() {
  clearInterval(S.payPoll);
  let start = S.credit ? S.credit.credits || 0 : null; const pays0 = S.credit?.pays, t0 = Date.now();
  let tick = 0;
  S.payPoll = setInterval(async () => {
    if (Date.now() - t0 > 15 * 60e3) { clearInterval(S.payPoll); return; }
    const shut = !$("#pay").open; if (shut && (++tick % 3 || !S.payWaitAt)) return; // окно закрыли, а деньги идут: спрашиваем реже, но сказать «начислили» надо (круг 71)
    await refreshCredits();
    if (!S.credit) return;
    const now = S.credit.credits || 0;
    if (start === null) { start = now; return; } // баланс до оплаты не загрузился: первый ответ — не «начислили» (круг 54)
    if (now > start && paidNew(pays0) === false) start = now; // баланс вырос не от оплаты: вернулась картинка оборванного рисования, приглашение (круг 50)
    else if (shut ? paidNew(pays0) === true : now > start || paidNew(pays0) === true) {
      clearInterval(S.payPoll); track("pay_card_back");
      const L = t(), got = paidN(Math.max(1, now - start)); S.payWaitAt = 0; wantToast(L.payAutoOk(got) + " " + L.payCheck, L.payAutoOkBtn(got) + " " + L.payCheck);
      if ($("#payMsg")) $("#payMsg").textContent = L.payAutoOk(got);
      setTimeout(() => { if ($("#pay").open) $("#pay").close(); }, 1800);
    }
  }, 4000);
  S.payWaitAt = t0;
}
// отказ на странице оплаты: вкладка возврата (?paid=0) пишет remont:payFail — здесь перестаём писать «Ждём подтверждение…» (r41 pay №5).
// Опрос баланса не останавливаем: вторая открытая оплата ещё может пройти
addEventListener("storage", (e) => {
  if (e.key !== "remont:payFail" || !e.newValue || !S.payWaitAt || Date.now() - S.payWaitAt > 15 * 60e3) return;
  S.payWaitAt = 0;
  const st = $("#payStep"); S.payIntent = null; // отказанный счёт второй раз не открываем: «Оплатить» создаст новый (круг 70)
  if (st && $("#pay").open) { st.hidden = false; st.classList.add("err"); st.innerHTML = `<p class="pay-ok pay-fail">${esc(t().payReturnFail)}</p>`; renderPay(); payStubRender(); } // r43: одна надпись, красным
  else toast(t().payReturnFail, { ms: 10000 });
});


// окно закрыли, пока в нём висит тост, — тост остаётся на странице (не исчезает вместе с окном)
document.addEventListener("close", (e) => { const el = toastEl(); if (el && e.target.tagName === "DIALOG" && e.target.contains(el)) /* r45 ios: без instanceof — в Safari < 15.4 HTMLDialogElement нет */ document.body.append(el); }, true);
// картинка, дорисованная для прежнего фото: плашка под «было/стало», пока не закроют (тост смахнула бы следующая же картинка)
// их может быть несколько: новая встаёт сверху и не затирает прежнюю (24.12: купленная картинка пропадала)
let prevList = []; // { src, n — подпись, m — комната и стиль, l — копия для памяти, u — ссылка с пометкой «ИИ», g — подпись полной картинки }
const PREV_KEY = "remont:prevPic", PREV_MAX = 6;
function prevKeep() {
  const a = prevList.slice();
  prevKeep.p = Promise.all(a.map(async (p) => { if (!p.l) { await liteMake(p.src); p.l = lite.get(p.src) || p.src; } })).then(() => { // p.l — уменьшенная копия: lite чистится при смене фото
    if (a.length !== prevList.length || a.some((p, i) => p !== prevList[i])) return;
    const d = a.map((p) => ({ src: p.l, n: p.n, m: p.m, g: p.g }));
    while (d.length) { try { sessionStorage.setItem(PREV_KEY, JSON.stringify(d)); return; } catch { d.pop(); } } // не влезли все — без самой старой
    try { sessionStorage.removeItem(PREV_KEY); } catch {}
  });
}
function prevLoad() { // один раз: на главной пришла ещё одна — прежние из памяти вкладки не затираем (круг 57)
  if (prevLoad.ok) return; prevLoad.ok = true;
  try {
    const d = JSON.parse(sessionStorage.getItem(PREV_KEY) || "null");
    prevList = (Array.isArray(d) ? d : [d]).filter((p) => p && /^data:image\//.test(p.src)).slice(0, PREV_MAX).map((p) => ({ src: p.src, n: typeof p.n === "string" ? p.n : "", m: p.m || { room: S.inp?.room, style: S.style }, g: typeof p.g === "string" ? p.g : spotSig(p.src) }));
  } catch {}
}
function prevBack() { prevLoad(); showPrevPic(); }
const prevExt = (p) => (p.u ? "jpg" : (/^data:image\/(\w+)/.exec(p.src) || [, "jpg"])[1].replace("jpeg", "jpg"));
const prevName = (p) => picName("prezhniy", prevExt(p), p.m);
function showPrevPic(img, note, meta) {
  prevLoad();
  if (img) { // та же картинка уже в плашке (после F5 — уменьшенная копия): второй раз не показываем
    const s0 = spotSig(img), g = Object.values(S.fullSig || {}).find((f) => f.of === s0)?.sig || s0, was = prevList.find((p) => p.src === img || p.g === g), all = [{ ...(was?.src.length >= img.length ? was : { src: img }), n: note || "", m: meta || { room: S.inp?.room, style: S.style }, g }, ...prevList.filter((p) => p !== was)];
    prevList = all.slice(0, PREV_MAX); for (const p of [was, ...all.slice(PREV_MAX)]) if (p?.u && !prevList.some((o) => o.u === p.u)) URL.revokeObjectURL(p.u);
    prevKeep();
  }
  for (const e of document.querySelectorAll(".prev-pic")) e.remove();
  if (img && !S.photo) { const p = prevList[0]; toast(t().drawnPrevPhoto, { label: t().drawnPrevPhotoBtn, ms: 60000, fn: () => { if (INAPP) { fetch(p.u || p.src).then((x) => x.blob()).then((b) => inappSave(b, prevName(p), true)).catch(() => {}); return; } const a = document.createElement("a"); a.href = p.u || p.src; a.download = prevName(p); document.body.append(a); a.click(); a.remove(); } }); }
  let at = $("#compare");
  if (prevList.length < 4) showPrevPic.all = false;
  prevList.forEach((p, i) => {
    if (i > 1 && prevList.length > 3 && !showPrevPic.all) return; // шесть плашек занимали весь экран телефона — две и «ещё N» (круг 58)
    const el = document.createElement("div"); if (!i) el.id = "prevPic"; el.className = "prev-pic"; el.setAttribute("role", "status"); at.after(el); at = el;
    el.innerHTML = `<img alt=""><span></span><a class="btn"></a><button type="button" class="pp-x">×</button>`;
    el.querySelector("img").src = p.src; el.querySelector("span").textContent = (p.n && t()[p.n]) || t().drawnPrevPhoto;
    const a = el.querySelector("a"); a.href = p.u || p.src; a.download = prevName(p); a.textContent = t().drawnPrevPhotoBtn;
    a.onclick = (e) => { a.download = prevName(p); if (INAPP) { e.preventDefault(); fetch(a.href).then((x) => x.blob()).then((b) => inappSave(b, a.download, true)).catch(() => {}); } };
    if (!p.u) markBlob(p.src).then((b) => { if (!b) return; p.u ||= URL.createObjectURL(b); if (a.isConnected) { a.href = p.u; a.download = prevName(p); } }).catch(() => {}); // с пометкой «Нарисовано ИИ»
    const x = el.querySelector(".pp-x"); x.setAttribute("aria-label", t().aria.close);
    x.onclick = () => { const had = el.contains(document.activeElement); if (p.u) URL.revokeObjectURL(p.u); prevList = prevList.filter((o) => o !== p); prevKeep(); showPrevPic(); if (had) ($(".prev-pic .pp-x") || $("#retry"))?.focus(); };
  });
  if (prevList.length > 3 && !showPrevPic.all) { const el = document.createElement("div"), b = document.createElement("button"); el.className = "prev-pic pp-more"; b.type = "button"; b.className = "chip-btn"; b.textContent = t().prevMore(prevList.length - 2); b.onclick = () => { showPrevPic.all = true; showPrevPic(); document.querySelectorAll(".prev-pic .btn")[2]?.focus({ preventScroll: true }); }; el.append(b); at.after(el); }
}
function toastEl() { return (toastEl.el ||= document.getElementById("toast")); } // список «Мои сметы» перерисовывается — тост держим по ссылке (круг 45)
function dropToast() { clearTimeout(toast.t); toastEl().hidden = true; } // «Отменить» относится к прошлому экрану
let kbMode = false;
addEventListener("keydown", (e) => { if (e.key === "Tab") kbMode = true; if (e.key === "Escape" && !toastEl().hidden && !document.querySelector("dialog[open]") && !spotOpen) toastEl().hidden = true; }, true);
addEventListener("pointerdown", () => { kbMode = false; }, true);
// тост с кнопкой — сразу после ближайшего блока, откуда пришёл фокус: следующий Tab попадает на кнопку (было 36 нажатий).
// Блок с transform/filter сделал бы fixed-тост относительным — такие пропускаем, берём крупнее
function nearBlock(back) {
  const top = back.closest("#work > *, main > section"); if (!top) return null;
  let n = back.closest("ul, ol, .field, .seg, .row-btns, .card") || (back.parentElement !== top ? back.parentElement : null);
  // тост встаёт после n, т.е. внутрь его родителя: родители не должны обрезать (overflow) и делать fixed относительным (transform…)
  for (let x = n?.parentElement; n && x && x !== top.parentElement; x = x.parentElement) { const c = getComputedStyle(x); if (c.transform !== "none" || c.filter !== "none" || c.backdropFilter && c.backdropFilter !== "none" || /paint|layout|strict|content/.test(c.contain) || (x !== top.parentElement && c.overflowX !== "visible")) { n = null; } }
  return n && top.contains(n) && n !== top ? n : top;
}
// сообщение с подставленными числами («Оставил ваши размеры. По фото ИИ дал 3,2 × 4 м») — на новом языке: узнаём шаблон, достаём числа (круг 66)
function toastTr(s) {
  const L = t(), O = S.lang === "kk" ? T.ru : T.kk, word = (v) => { for (const g of ["rooms", "styles", "tiers", "zhkFin"]) { const k = Object.keys(O[g] || {}).find((x) => O[g][x] === v); if (k && typeof L[g]?.[k] === "string") return L[g][k]; }
    for (const k of ["viewFull", "viewImprove"]) if (O[k] === v) return L[k];
    for (const k of Object.keys(O.planSt || {})) if (String(O.planSt[k]).toLowerCase() === v) return String(L.planSt[k]).toLowerCase();
    for (const k of ["plaster", "screed"]) if (O.planWaitNow?.(k) === v) return L.planWaitNow(k);
    return v; };
  for (const [k, fn] of Object.entries(O)) {
    if (typeof fn !== "function" || typeof L[k] !== "function" || !fn.length || fn.length > 6) continue;
    for (const cut of [0, 1]) try { // cut — последний аргумент не передали («ЖК …» без общей площади)
      const m0 = Array.from({ length: fn.length }, (_, i) => String.fromCharCode(0xe000 + i)).slice(0, fn.length - cut), p = fn(...m0); if (typeof p !== "string" || p.replace(/[\ue000-\ue005]/g, "").trim().length < 8) continue;
      const ord = [], re = new RegExp("^" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[\ue000-\ue005]/g, (c) => { ord.push(c.charCodeAt(0) - 0xe000); return "([\\s\\S]+?)"; }) + "$"), m = s.match(re); if (!m) continue;
      const a = []; ord.forEach((n, i) => { a[n] = word(m[i + 1]); }); const r = L[k](...a); if (typeof r === "string" && !/undefined|NaN/.test(r)) return r;
    } catch {}
  }
  return "";
}
function toast(s, action) {
  // круг 45: сбой рисования, пока видна карточка «Нарисую так», — строкой в карточке, а не тостом поверх «Да, нарисовать»
  if (!action?.label && !toast.inline) { const L = t(); if ([L.renderFail, L.aiBusy, L.againSame, L.askOffline, L.peekNone, L.peekFail].includes(s)) {
    S.askErr = { s, gen: S.gen, k: renderKey() };
    queueMicrotask(() => { const card = $("#askDraw"); if (card && !card.hidden) { if (!card.querySelector(".ask-err")) renderAsk(); if (card.querySelector(".ask-err")) { toast.last = { s, action }; return; } }
      S.askErr = null; toast.inline = true; try { toast(s, action); } finally { toast.inline = false; } });
    return; } }
  toast.last = { s, action };
  const el = toastEl(), back = document.activeElement;
  const dlg = [...document.querySelectorAll("dialog[open]")].pop();
  // внутри шапки (размытие) и нижней панели (transform) fixed-тост встал бы относительно них — туда не кладём
  const near = !dlg && action?.label && back && back !== document.body && !back.closest(".top, .dock, .busy, #toast") ? nearBlock(back) : null;
  const host = dlg || document.body; // открытое окно — в верхнем слое, тост туда же
  // окно оплаты: тост — под заголовком, в потоке (CSS #pay .toast), а не fixed внизу поверх «Восстановить покупку» и «Вернуть картинки» (r42 №3)
  const payLead = dlg?.id === "pay" ? $("#payLead") : null;
  if (near) { if (near.nextElementSibling !== el) near.after(el); } else if (payLead) { if (payLead.nextElementSibling !== el) payLead.after(el); } else if (el.parentNode !== host) host.append(el);
  el.textContent = s; el.hidden = false;
  if (action?.label) { // без подписи — только дольше висит, без кнопки
    const b = document.createElement("button");
    b.type = "button"; b.textContent = action.label;
    b.onclick = () => { el.hidden = true; action.fn(); if (back && back.isConnected && document.activeElement === document.body) back.focus?.(); };
    el.append(b);
  }
  const hide = (ms) => { clearTimeout(toast.t); toast.till = Date.now() + ms; toast.t = setTimeout(() => (el.hidden = true), ms); };
  // onfocusin/onfocusout в браузерах нет — тост гас под фокусом (круг 54); уход фокуса срок не укорачивает
  if (!el.fx) { el.fx = 1; el.addEventListener("focusin", () => clearTimeout(toast.t)); el.addEventListener("focusout", () => { if (el.hidden) return; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), Math.max(4000, (toast.till || 0) - Date.now())); }); }
  el.onpointerenter = (e) => { if (e.pointerType === "mouse") clearTimeout(toast.t); };
  el.onpointerleave = (e) => { if (e.pointerType === "mouse") hide(4000); };
  hide(Math.max(action?.ms || (action?.label ? 6000 : 3200), kbMode && action?.label ? 30000 : 0));
}

// ---------- пример на первом экране ----------
function renderDemo() {
  if (!S.prices) return;
  const demo = { city: S.ptCity === "almaty" ? "almaty" : "astana", room: "bedroom", width: 3.3, length: 4.3, height: 2.7, windows: 1, doors: 1, condition: "bare" };
  const r = estimate(demo, "mid", S.prices);
  $(".demo-price").hidden = !(r.total > 0);
  $("#demoTotal").textContent = "≈\u00a0" + fmt(r.total);
  $(".demo-price span").textContent = `${t().rooms.bedroom} ${fmtNum(r.geo.floor)} м² · ${t()[demo.city]} · ${t().tiers.mid}`;
  $("#priceTable").innerHTML = priceTableHTML(S.prices, t(), S.lang === "kk" ? "kk-KZ" : "ru-RU", S.ptCity || "astana");
  { // посетитель не из Астаны/Алматы: таблица и пример — по Астане, а его цены работ — при расчёте (r42)
    const c = cityId(S.inp.city);
    if (c !== "astana" && c !== "almaty") $("#priceTable").insertAdjacentHTML("beforeend", `<p class="muted small pt-own">${esc(S.lang === "kk" ? `Сіздің қалаңыздағы (${CITY[c].kk}) жұмыс бағасы — есептегенде.` : `Цены работ в вашем городе (${CITY[c].ru}) — при расчёте.`)}</p>`);
  }
  if ($("#sample")) $("#sample").innerHTML = sampleHTML(S.prices, t());
}

// ---------- демо «было/стало» на главной: ползунок + одна подсказка движением ----------
function demoSlider() {
  const set = (v) => { $("#demoAfter").style.clipPath = `inset(0 0 0 ${v}%)`; $("#demoHandle").style.left = v + "%"; $("#demoSlider").value = v; };
  $("#demoSlider").oninput = (e) => { touched = true; set(+e.target.value); };
  let touched = false;
  dragBA($("#demo"), { get: () => +$("#demoSlider").value, set, start: () => { touched = true; } });
  set(50);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // показываем, что ползунок двигается: 50 → 75 → 25 → 50 за ~2,4 с, если человек сам не трогал
  const keys = [50, 75, 25, 50], t0 = performance.now() + 900, dur = 2400;
  const step = (now) => {
    if (touched || $("#hero").hidden) return;
    const p = Math.min(1, Math.max(0, (now - t0) / dur)), seg = Math.min(2, Math.floor(p * 3)), k = p * 3 - seg;
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    set(keys[seg] + (keys[seg + 1] - keys[seg]) * e);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function resetRoomExtras() {
  $("#areaIn").value = "";
  $("#quoteIn").value = ""; $("#quoteOut").hidden = true; try { sessionStorage.removeItem("remont:qt"); } catch {}
  S.voted = null; // «предчистовая» и голос — прошлой сметы (круг 54)
  if (!S.photo) { S.grade = null; S.issues = []; } // оценка прошлого фото роняла чужую смету: 868 000 → 160 000 ₸
}
// в ссылках и на карточке — боевой адрес, даже если страница открыта локально
const isLocal = () => /^(localhost|127\.0\.0\.1)(:|$)/.test(location.host);
const siteOrigin = () => (isLocal() ? "https://" + SITE : location.origin);

// ---------- дата окончания: рабочие дни Пн–Сб (бригады работают 6 дней), начиная с завтра ----------
// start — первый рабочий день (если задан в плане); без него — завтра
// праздники РК — выходные и для бригад (круг 48: «до 5 янв.» считало 1–2 января рабочими); Курбан айт — по годам
const HOLI = new Set(["1-1", "1-2", "1-7", "3-8", "3-15", "3-21", "3-22", "3-23", "5-1", "5-7", "5-9", "7-6", "10-25", "12-16"]), HOLI_Y = new Set(["2026-5-27", "2026-10-26", "2028-1-3", "2028-5-8", "2029-12-17", "2027-3-24", "2027-5-10", "2027-5-16", "2028-5-5", "2029-4-24"]); // 15 марта — День Конституции (30 августа с 01.07.2026 рабочий); 2027: 24 марта и 10 мая — переносы с воскресенья (круг 56); r44: 2028–2029 — по лунному календарю, точный день объявляют ближе к дате; дальше — только постоянные праздники
const offDay = (d) => d.getDay() === 0 || HOLI.has(`${d.getMonth() + 1}-${d.getDate()}`) || HOLI_Y.has(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`);
function addWorkdays(n, start = null) {
  const d = start ? new Date(start) : new Date();
  if (start) { for (let i = 0; i < 10 && offDay(d); i++) d.setDate(d.getDate() + 1); if (n <= 1) return d; n -= 1; }
  for (let left = Math.min(n, 1000); left > 0; ) { d.setDate(d.getDate() + 1); if (!offDay(d)) left--; }
  return d;
}
const untilText = (days) => { const d = addWorkdays(days, planStartDate()); return t().until(fmtDate(d, S.lang, { year: d - Date.now() > 300 * 864e5, short: true, dative: true })); }; // до даты больше 10 месяцев — с годом (круг 70)

// ---------- знаю только площадь: делаем комнату в пропорции нынешних размеров ----------
const areaMin = () => (S.inp.room === "bathroom" ? 1 : 2); // отдельный туалет — 1–1,5 м² (круг 57: становился 2 м²)
function fromArea() {
  const a = num1($("#areaIn").value);
  const mw = minW(S.inp.room);
  if (!(a >= areaMin() && a <= 150)) return;
  // набирают «20» — после «2» комната уже 2 м², и пропорции брались от неё: набранное и вставленное давали разные суммы (круг 57)
  const ratio = fromArea.w === S.inp.width && fromArea.l === S.inp.length ? fromArea.r : Math.max(1, Math.min(3, S.inp.length / S.inp.width || 1.3));
  let w = Math.min(15, Math.max(mw, Math.round(Math.sqrt(a / ratio) * 10) / 10));
  { const w0 = w; let best = null; // 150 → 150,1 м²: подбираем ширину, при которой площадь сходится до сотых (круг 45)
    // вся ширина 1…15 м: у вытянутой комнаты на 115+ м² рядом с исходной шириной длина уходила за 15 м (круг 47)
    for (let i = mw * 10; i <= 150; i++) { const w1 = i / 10; const l1 = Math.round((a / w1) * 100) / 100; if (l1 < mw || l1 > 15) continue;
      const err = Math.abs(Math.round(w1 * l1 * 10) / 10 - a) + Math.abs(w1 * l1 - a) / 100 + Math.abs(w1 - w0) / 1e3; if (!best || err < best.err) best = { w: w1, err }; }
    if (best) w = best.w; }
  let l = Math.round((a / w) * 100) / 100;
  if (l > 15) { l = 15; w = Math.min(15, Math.round((a / 15) * 100) / 100); }
  l = Math.max(mw, l);
  S.inp.width = w; S.inp.length = l; Object.assign(fromArea, { w, l, r: ratio });
  if (!S.photo) S.handDims = true; // площадь ввёл человек — потом фото её не затирает, как ширину и длину (круг 57)
  $("#width").value = dn(w); $("#length").value = dn(l);
  recalc(); save();
}

// ---------- «за что доплата»: выбранный уровень против соседнего, крупнейшие разницы ----------
function renderDiff() {
  const L = t(), i = TIERS.indexOf(S.tier);
  const hi = TIERS[i === 0 ? 1 : i], lo = TIERS[i === 0 ? 0 : i - 1];
  const A = S.results[hi], B = S.results[lo], d = A.total - B.total;
  if (!(d > 0)) { $("#tierDiff").textContent = ""; return; }
  const by = {};
  // «материалы покупаю сам» — материалов в итоге нет, разница только в работе
  if (!A.laborOnly) {
    for (const m of A.materials) by[m.id] = (by[m.id] || 0) + m.sum;
    for (const m of B.materials) by[m.id] = (by[m.id] || 0) - m.sum;
  }
  by.__work = A.laborSum - B.laborSum;
  const items = Object.entries(by).filter(([, v]) => v >= 1000).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([id, v]) => `${id === "__work" ? L.diffWork : (L.mat[id] || id).toLowerCase()} (+${short(v, L)})`);
  $("#tierDiff").textContent = L.diffUp(L.tiers[hi], L.tiers[lo].toLowerCase(), short(d, L), items.join(", "));
}

// ---------- из чего сумма: материалы / черновые / чистовые / прочее ----------
const ROUGH = new Set(["demolition", "door_demo", "debris", "screed", "plaster_walls", "electric_point", "cable_lay", "waterproof"]);
function renderStages() {
  const L = t(), r = S.results[S.tier];
  const rough = r.labor.filter((l) => ROUGH.has(l.id)).reduce((a, l) => a + l.sum, 0);
  const mat = r.laborOnly ? 0 : r.matSum;
  const other = r.extras.reduce((a, e) => a + e.sum, 0);
  const parts = [["mat", mat], ["rough", rough], ["fine", r.laborSum - rough], ["other", other]].filter(([, v]) => v >= 500);
  if (!parts.length) { $("#stages").innerHTML = ""; return; } // пустая смета — без одинокого заголовка
  $("#stages").innerHTML = `<div class="st-head">${esc(L.stTitle)}</div>
    <div class="st-bar" aria-hidden="true">${parts.map(([k, v]) => `<span class="st-${k}" style="flex-grow:${v}"></span>`).join("")}</div>
    <ul class="st-legend">${parts.map(([k, v]) => `<li><i class="st-${k}"></i>${esc(k === "other" && r.laborOnly ? L.reserveName(r.extras[0]?.pct ?? 10) : L.stages[k])}<b>${short(v, L)}</b></li>`).join("")}</ul>`;
}

// ---------- план по дням и список покупок с галочками (галочки и дата — только в этом браузере) ----------
const BOUGHT_KEY = "remont:bought", START_KEY = "remont:start";
let bought = {};
try { const b = JSON.parse(localStorage.getItem(BOUGHT_KEY) || "{}"); if (b && typeof b === "object" && !Array.isArray(b)) bought = b; } catch {}
// r44: отметки «куплено»/«этап сделан» — свои у каждой сметы (номер сметы + комната квартиры), а не у всех «Спален 14 м²».
// Старые ключи без номера читаем только у смет, созданных до этой версии (markV2 — когда она впервые открылась в браузере);
// снятая галочка пишется как 0, иначе старая отметка вернулась бы
const MARK_V2 = (() => { try { let v = +localStorage.getItem("remont:markV2"); if (!(v > 0)) { v = Date.now(); localStorage.setItem("remont:markV2", String(v)); } return v; } catch { return 0; } })();
const markPre = () => (S.saveId ? `s${S.saveId}${flatOn() && !roomGone() && (S.flatEdit || S.roomId) ? "." + (S.flatEdit || S.roomId) : ""}|` : "");
const markOld = () => !S.saveId || S.saveId < MARK_V2;
const boughtOld = (m) => `${S.inp.city}|${S.inp.room}|${geometry(S.inp).floor}|${m.id}@${S.tier}:${m.qty}`;
// без города и площади: поправили ширину на 5 см — «Осталось купить: 13 из 13», хотя количество то же. Прежние ключи (город|комната|площадь|товар) читаем дальше (круг 69)
const boughtItem = (m) => `${m.id}@${S.tier}:${m.qty}`;
const boughtKey = (m) => (markPre() ? `${markPre()}${S.inp.room}|${boughtItem(m)}` : boughtOld(m));
const boughtWas = (m) => { const a = markPre(), it = boughtItem(m); return !!a && Object.keys(bought).some((k) => { if (!bought[k] || !k.startsWith(a)) return false; const p = k.slice(a.length).split("|"); return p.length === 4 && p[1] === S.inp.room && p[3] === it; }); };
const isBought = (m) => !!(bought[boughtKey(m)] ?? (boughtWas(m) || (markOld() && !((markPre() + boughtOld(m)) in bought) ? bought[boughtOld(m)] : 0)));
function saveBought() {
  const keys = Object.keys(bought);
  if (keys.length > 1500) for (const k of keys.slice(0, keys.length - 1500)) delete bought[k];
  try { localStorage.setItem(BOUGHT_KEY, lsJSON(bought)); } catch {}
}
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const startScope = () => (S.saveId ? "s" + S.saveId : S.flatEdit ? "flat" : `${S.inp.city}|${S.inp.room}`); // у квартиры номер один на все комнаты
const startMem = {};
const loadStarts = () => {
  try {
    const raw = localStorage.getItem(START_KEY) || "{}";
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { [startScope()]: raw }; // дата с прошлой версии сайта — к текущей смете
    const o = JSON.parse(raw); return { ...(o && typeof o === "object" && !o.d ? o : {}), ...startMem };
  } catch { return { ...startMem }; }
};
function saveStarts(o) { // память браузера полна или закрыта — дата живёт хотя бы во вкладке (круг 51: молча возвращалась на завтра)
  const ks = Object.keys(o); for (const x of ks.slice(0, Math.max(0, ks.length - 60))) delete o[x];
  try { localStorage.setItem(START_KEY, lsJSON(o)); for (const k of Object.keys(startMem)) delete startMem[k]; return true; } catch { Object.assign(startMem, o); return false; }
}
function planStartDate() {
  let v = S.sharedStart || null;
  if (!v && !S.sharedNoStart) v = loadStarts()[startScope()] || null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const oldest = new Date(today); oldest.setDate(oldest.getDate() - 120);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v || "")) { const d = new Date(v + "T00:00:00"); if (!isNaN(d) && d >= oldest) return d; }
  return null; // не задано или давно прошло — считаем с завтра
}
// дата начала присланной сметы — тоже за записью: после F5 и из «Моих смет» план начинался с завтра.
// l<номер> — дата из самой ссылки: прислали ту же смету с новой датой — берём новую
function keepSharedStart() {
  if (!S.shared || S.ownLink || !S.saveId || !S.sharedStart) return;
  const o = loadStarts(), a = "s" + S.saveId, b = "l" + S.saveId, d = S.linkDay || "-"; if (o[a] === S.sharedStart && o[b] === d) return;
  delete o[a]; delete o[b]; o[a] = S.sharedStart; o[b] = d; saveStarts(o);
}
const toWorkday = (d) => { for (let i = 0; i < 10 && offDay(d); i++) d.setDate(d.getDate() + 1); return d; };
function planStart() {
  const d = planStartDate();
  if (d) return d;
  const x = new Date(); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + 1);
  for (let i = 0; i < 10 && offDay(x); i++) x.setDate(x.getDate() + 1); // воскресенье и праздники РК (круг 48)
  return x;
}
// оплата бригаде: доля работ этапа (по нашим расценкам; проценты переносятся на цену любой бригады)
const payRound = (all) => (all >= 50000 ? 1000 : 100);
// смета — комната своей квартиры (а не чужая смета или фото поверх квартиры)
const inFlat = () => !!(S.flatEdit && S.flat.length > 1 && !S.photo && S.flat.some((f) => f.id === S.flatEdit));
// 8: этапы округляем вместе: сумма этапов = работа по смете, проценты в сумме 100
const payCache = new WeakMap();
function stagePays(r) {
  let m = payCache.get(r); if (m) return m;
  const all = r.labor.reduce((a, l) => a + l.sum, 0), st = payRound(all), stages = plan(r).stages;
  const raw = stages.map((x) => r.labor.filter((l) => x.works.includes(l.id)).reduce((a, l) => a + l.sum, 0));
  const sums = raw.map((sum) => (sum > 0 ? Math.min(all, Math.max(st, Math.round(sum / st) * st)) : 0));
  const pcts = raw.map((sum) => (all > 0 && sum > 0 ? Math.max(1, Math.floor((sum / all) * 100)) : 0));
  if (all > 0 && Math.abs(raw.reduce((a, x) => a + x, 0) - all) < 1) { // каждая работа ровно в одном этапе
    const big = sums.indexOf(Math.max(...sums));
    if (big >= 0) { // итог круглый, а остаток делим по этапам с наибольшими дробями — раньше весь уходил в крупнейший (−2 000 ₸, круг 45)
      const u = raw.map((x) => (x > 0 ? Math.max(1, Math.floor(x / st)) : 0)); let rest = Math.round(all / st) - u.reduce((a, x) => a + x, 0);
      const fr = raw.map((x, i) => [i, x > 0 ? x / st - Math.floor(x / st) : -1]).sort((a, b) => b[1] - a[1]);
      for (let k = 0; rest > 0 && k < fr.length; k++) if (fr[k][1] >= 0) { u[fr[k][0]]++; rest--; }
      for (let k = fr.length - 1; rest < 0 && k >= 0; k--) { const i = fr[k][0]; if (u[i] > 1) { u[i]--; rest++; } }
      if (!rest) u.forEach((x, i) => { sums[i] = x * st; }); else sums[big] += Math.round(all / st) * st - sums.reduce((a, x) => a + x, 0);
    } // итог тоже круглый — иначе остаток округления делал один этап некруглым (≈ 65 635 ₸, круг 44)
    let left = 100 - pcts.reduce((a, x) => a + x, 0);
    const ord = raw.map((sum, i) => [i, sum > 0 ? (sum / all) * 100 - Math.floor((sum / all) * 100) : -1]).sort((a, b) => b[1] - a[1]);
    for (let k = 0; left > 0 && k < ord.length; k++) if (ord[k][1] >= 0) { pcts[ord[k][0]]++; left--; }
    for (let k = ord.length - 1; left < 0 && k >= 0; k--) { const i = ord[k][0]; if (pcts[i] > 1) { pcts[i]--; left++; } }
  }
  m = new Map(stages.map((x, i) => [x.key, { sum: sums[i], pct: pcts[i], all }]));
  payCache.set(r, m); return m;
}
function stagePay(r, s) {
  const hit = stagePays(r).get(s.key); if (hit) return hit;
  const all = r.labor.reduce((a, l) => a + l.sum, 0);
  const sum = r.labor.filter((l) => s.works.includes(l.id)).reduce((a, l) => a + l.sum, 0);
  // небольшие суммы (один потолок в «Эконом») — до сотен, иначе этап выходил дороже всей работы, а аванс — 0 ₸
  const st = payRound(all), r1 = sum > 0 ? Math.min(all, Math.max(st, Math.round(sum / st) * st)) : 0;
  return { sum: r1, pct: all > 0 ? Math.max(1, Math.round((sum / all) * 100)) : 0, all };
}
function renderPlan() {
  const L = t(), r = S.results?.[S.tier];
  if (!r) return;
  const p = plan(r), start = planStart();
  if (document.activeElement !== $("#planStart") || $("#planStart").value === $("#planStart").dataset.shown) { // Safari оставляет курсор в поле: перешли к другой смете — дата в нём была от прежней (круг 70)
    $("#planStart").value = isoDay(start); $("#planStart").dataset.shown = isoDay(start); }
  { const m = new Date(); m.setDate(m.getDate() - 120); $("#planStart").min = isoDay(m); }
  const day = (n, dative) => fmtDate(addWorkdays(n, start), S.lang, { year: false, short: true, dative });
  $("#planBtns").hidden = !p.stages.length; // на пустой смете отправлять и копировать нечего
  if ($("#planNote")) $("#planNote").textContent = (p.stages.some((s) => s.key === "ceiling") ? L.planNoteCeil + " " : "") + L.planNote; // про натяжной — только если он в смете
  const payAll = r.labor.reduce((a, l) => a + l.sum, 0);
  if ($("#planPay")) $("#planPay").hidden = !(p.stages.length && payAll > 0);
  if (payAll > 0 && $("#planPay")) setHTML($("#planPay"), `${esc(L.planPayHead("≈\u00a0" + fmt(Math.round(payAll / payRound(payAll)) * payRound(payAll)), fmt(Math.max(payRound(payAll), Math.round(payAll * 0.3 / payRound(payAll)) * payRound(payAll)))))} <a href="${S.lang === "kk" ? "/kk" : ""}/remont/priemka-remonta/" target="_blank" rel="noopener">${esc(L.planChkAll)}</a>`);
  if (!p.stages.length) { $("#planList").innerHTML = `<li class="muted">${esc(L.planEmpty)}</li>`; $("#planLeft").textContent = ""; $("#planProg").hidden = true; return; }
  const openChk = new Set([...$("#planList").querySelectorAll(".pl-chk[open]")].map((d) => d.dataset.st)); // раскрытые проверки не схлопываем при перерисовке
  $("#planList").innerHTML = p.stages.map((s) => {
    const when = s.from === s.to ? day(s.from) : `${day(s.from)} – ${day(s.to)}`;
    const works = s.works.map((id, k) => { const w = L.work[id] || id; return k ? w.charAt(0).toLowerCase() + w.slice(1) : w; }).join(", ");
    const buys = s.buy.map((m) => {
      const k = boughtKey(m), ok = isBought(m);
      return `<li><label class="pl-buy${ok ? " done" : ""}"><input type="checkbox" data-k="${esc(k)}"${ok ? " checked" : ""}><span><b>${esc(L.mat[m.id] || m.name)}</b> · ${fmtNum(m.qty)} ${esc(matUnit(m))}<br>${/^https:\/\//.test(m.url || "") ? `<a href="${esc(m.url)}" target="_blank" rel="noopener nofollow">${esc(m.product)}</a>` : `<span class="q">${esc(m.product || "")}</span>`}</span><span class="s">${fmt(m.sum)}</span></label></li>`;
    }).join("");
    const dk = doneKey(s), dn = isDone(done, s);
    return `<li class="pl-st${dn ? " done" : ""}"><label class="pl-done"><input type="checkbox" data-done="${esc(dk)}"${dn ? " checked" : ""} aria-label="${esc(L.planDone + ": " + (stName(s, L)))}"><span>${esc(L.planDone)}</span></label><div class="pl-h"><b>${esc(stName(s, L))}</b><span class="pl-d">${esc(L.planDays(s.from, s.to))} · ${esc(String(when).replace(/(\d) /g, "$1\u00a0"))}</span></div>
      ${s.wait ? `<p class="q pl-wait">${esc(L.planWait(s.wait, s.waitBy))}</p>` : ""}
      ${works ? `<p class="q">${esc(works)}${s.dry && !(s.key === "plaster" && p.stages.some((x) => x.wait && x.waitBy === "plaster")) ? ` · ${esc(L.planDry(s.dry))}` : ""}</p>` : ""}
      ${(() => { const pay = stagePay(r, s), ch = s.key === "finish" && stFin(s) === "paint" ? L.planChecks?.finish?.filter((c) => !/^(?:Обои|Тұсқағаз)/.test(c)) : L.planChecks?.[s.key]; return (pay.sum > 0 ? `<p class="pl-pay">${esc(L.planPay(fmt(pay.sum)))} <span>· ${esc(L.planPayPct(pay.pct))}</span></p>` : "")
        + (ch && (s.works.length || s.key === "ceiling") ? `<details class="pl-chk" data-st="${esc(s.key)}"${openChk.has(s.key) ? " open" : ""}><summary>${esc(L.planChk)}</summary><ul>${ch.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></details>` : ""); })()}
      ${buys ? `<p class="pl-by">${esc(L.planBuyBy(day(s.from, true)))}</p><ul class="pl-list">${buys}</ul>` : ""}</li>`;
  }).join("");
  renderPlanLeft();
  renderProgress(p, start);
}
// ---------- ход ремонта: какие этапы сделаны, сколько готово, что сегодня ----------
const DONE_KEY = "remont:done";
let done = {};
try { const b = JSON.parse(localStorage.getItem(DONE_KEY) || "{}"); if (b && typeof b === "object" && !Array.isArray(b)) done = b; } catch {}
const doneOld = (s) => `${S.inp.room}|${geometry(S.inp).floor}|${s.key}`;
// без площади: поправили ширину на 10 см — все «Сделано» пропадали. Отметки со старым ключом (комната|площадь|этап) читаем дальше
const doneKey = (s) => (markPre() ? `${markPre()}${S.inp.room}|${s.key}` : doneOld(s));
const doneWas = (done, s) => { const a = markPre() + S.inp.room + "|", z = "|" + s.key; return !!markPre() && Object.keys(done).some((k) => done[k] && k.startsWith(a) && k.endsWith(z) && /^[\d.]+$/.test(k.slice(a.length, -z.length))); };
const isDone = (done, s) => !!(done[doneKey(s)] ?? (doneWas(done, s) || (markOld() ? done[doneOld(s)] ?? done[`${S.inp.city}|${doneOld(s)}`] : 0)));
function saveDone() {
  const keys = Object.keys(done);
  if (keys.length > 1500) for (const k of keys.slice(0, keys.length - 1500)) delete done[k];
  try { localStorage.setItem(DONE_KEY, lsJSON(done)); } catch {}
}
// номер рабочего дня ремонта на сегодня (0 — ещё не начали)
function todayWorkday(start) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (start > today) return 0;
  let n = 1; while (n < 400 && addWorkdays(n + 1, start) <= today) n++;
  return n;
}
// «Сделано», а дату начала не ставили: план каждый день съезжал на завтра, и сделанный этап стоял в будущем (круг 71)
function startByDone(key) {
  if (planStartDate() || S.shared || !S.results) return false;
  const s = plan(S.results[S.tier]).stages.find((x) => x.key === key); if (!s) return false;
  const today = new Date(); today.setHours(0, 0, 0, 0); const d = new Date(today);
  for (let i = 0; i < 200 && (offDay(d) || addWorkdays(Math.ceil(s.to), d) > today); i++) d.setDate(d.getDate() - 1);
  const o = loadStarts(), k = startScope(); delete o[k]; o[k] = isoDay(d); saveStarts(o); S.sharedNoStart = false; S.autoStart = k + "=" + o[k]; try { sessionStorage.setItem("remont:as", S.autoStart); } catch {} // после F5 снятая отметка тоже убирает дату
  return true;
}
// отметку сняли (нажали случайно) — дату, которую поставили за человека, тоже убираем
function startUndo() {
  const o = loadStarts(), k = startScope(); if (!S.autoStart) try { S.autoStart = sessionStorage.getItem("remont:as"); } catch {}
  if (!S.autoStart || S.autoStart !== k + "=" + o[k] || !S.results) return false;
  if (plan(S.results[S.tier]).stages.some((s) => isDone(done, s))) return false;
  delete o[k]; delete startMem[k]; S.autoStart = null; try { sessionStorage.removeItem("remont:as"); } catch {} saveStarts(o); return true;
}
function progressOf(p, start) {
  const all = p.stages.reduce((a, s) => a + (s.to - s.from + 1), 0) || 1;
  const ok = p.stages.filter((s) => isDone(done, s)).reduce((a, s) => a + (s.to - s.from + 1), 0);
  const n = todayWorkday(start);
  const now = n ? p.stages.find((s) => !isDone(done, s) && s.from <= n && n <= s.to) || p.stages.find((s) => !isDone(done, s) && s.from > n) : null;
  return { pct: Math.round((ok / all) * 100), now, waiting: !!(now?.wait && now.from > n), started: n > 0, allDone: p.stages.every((s) => isDone(done, s)) };
}
function renderProgress(p, start) {
  const L = t(), box = $("#planProg");
  const g = progressOf(p, start), any = p.stages.some((s) => isDone(done, s));
  box.hidden = !p.stages.length || (!g.started && !any);
  if (box.hidden) return;
  $("#planBar").style.width = g.pct + "%";
  $("#planProgText").textContent = g.allDone ? L.planAllDone : L.planProg(g.pct) + (g.now ? " · " + L.planNow(g.waiting ? L.planWaitNow(g.now.waitBy) : stName(g.now, L)) : "");
}
function welcomeBack(tries = 0) {
  if (tries < 8 && ((!S.shared && !S.results) || !toastEl().hidden)) return void setTimeout(() => welcomeBack(tries + 1), 1500);
  let last = 0; try { last = +localStorage.getItem("remont:seen") || 0; localStorage.setItem("remont:seen", String(Date.now())); } catch {}
  if (!last || Date.now() - last < 6 * 3600e3 || S.shared || !S.results || !planStartDate()) return;
  const r = S.results[S.tier], p = plan(r), g = progressOf(p, planStart());
  if (!g.started || g.allDone || !g.now) return;
  const L = t();
  track("welcome_back");
  toast(L.welcomeBack(g.waiting ? L.planWaitNow(g.now.waitBy) : stName(g.now, L), g.pct), { label: L.planOpenBtn, fn: () => { $("#planBox").open = true; renderPlan(); $("#planBox").scrollIntoView({ behavior: SM(), block: "start" }); } });
}
function renderPlanLeft() {
  const L = t(), r = S.results?.[S.tier];
  if (!r) return;
  const items = plan(r).stages.flatMap((s) => s.buy);
  const rest = items.filter((m) => !isBought(m));
  const leftSum = rest.reduce((a, m) => a + m.sum, 0);
  $("#planReset").hidden = rest.length === items.length && !plan(r).stages.some((s) => isDone(done, s)); // снимать нечего
  $("#planLeft").textContent = !items.length ? "" : rest.length ? L.planLeft(rest.length, items.length, fmt(leftSum)) : L.planAll;
  $("#planLeft").className = "plan-left" + (items.length && !rest.length ? " ok" : "");
}
// «Покраска или обои» при выбранной покраске — называем то, что в смете (круг 71)
const stFin = (s) => { const wp = s.works?.includes("wallpaper_hang"), pt = s.works?.some((w) => w === "paint_walls" || w === "paint_ceiling"); return wp && pt ? "both" : wp ? "wp" : pt ? "paint" : ""; };
function stName(s, L) { return (s.key === "finish" && L.planFin?.[stFin(s)]) || L.planSt[s.key] || s.key; }
function planText() {
  const L = t(), r = S.results?.[S.tier];
  if (!r) return "";
  const p = plan(r), start = planStart();
  const day = (n) => fmtDate(addWorkdays(n, start), S.lang, { year: false, short: true, dative: true });
  const lines = [`${L.planTitle} — ${L.rooms[S.inp.room] || ""} ${fmtNum(geometry(S.inp).floor)} м², ${L.tiers[S.tier]}`];
  for (const s of p.stages) {
    if (!s.buy.length) continue;
    lines.push("", `${stName(s, L)} — ${L.planBuyBy(day(s.from))}`);
    for (const m of s.buy) lines.push(`${isBought(m) ? "☑" : "☐"} ${L.mat[m.id] || m.name}: ${m.product || ""} — ${fmtNum(m.qty)} ${matUnit(m)} — ${fmt(m.sum)}${m.url ? " " + m.url : ""}`);
  }
  return lines.join("\n");
}
// картинки на сегодня кончились — напоминание в календарь на утро (не раньше 9:00 по часам человека), ссылка ведёт обратно;
// фото и смета лежат в браузере, вернётся — сразу «Нарисовать». На сервер ничего не уходит.
function remindIcs() {
  const L = t(), now = new Date();
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 5)); // сброс + 5 минут
  if (at.getHours() < 9) at.setHours(9, 0, 0, 0);
  const z = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const escI = (s) => String(s).replace(/[\\;,]/g, (c) => "\\" + c).replace(/\r?\n/g, "\\n");
  const link = siteOrigin() + (S.lang === "kk" ? "/kk/" : "/") + "?s=remind";
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//asemface//remont//RU", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:remind-${Date.now()}@${SITE}`, `DTSTAMP:${z(now)}`, `DTSTART:${z(at)}`, `DTEND:${z(new Date(at.getTime() + 15 * 60e3))}`,
    `SUMMARY:${escI(L.remindTitle)}`, `DESCRIPTION:${escI(L.remindDesc + "\n" + link)}`, `URL:${link}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escI(L.remindTitle)}`, "TRIGGER:PT0M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", ""].map(foldIcs).join("\r\n");
}
// строки .ics длиннее 75 байт переносим (иначе часть календарей обрезает описание)
function foldIcs(line) { const out = []; let cur = "", bytes = 0; for (const ch of line) { const b = new TextEncoder().encode(ch).length; if (bytes + b > 73) { out.push(cur); cur = " "; bytes = 1; } cur += ch; bytes += b; } out.push(cur); return out.join("\r\n"); }
function remind() {
  track("remind_ics");
  // внутри Instagram файл календаря не открыть — ссылка самому себе в WhatsApp
  if (INAPP) { toast(t().inappRemind, { label: t().inappWa, ms: 20000, fn: () => openWa("https://wa.me/?text=" + encodeURIComponent(t().remindTitle + "\n" + siteOrigin() + (S.lang === "kk" ? "/kk/" : "/") + "?s=remind")) }); return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([remindIcs()], { type: "text/calendar;charset=utf-8" }));
  a.download = "remont-napominanie.ics";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(t().remindOk);
}
function planIcs() {
  const L = t(), r = S.results?.[S.tier];
  if (!r) return "";
  const p = plan(r), start = planStart();
  if (!p.stages.length) return "";
  const ymd = (d) => isoDay(d).replace(/-/g, "");
  // текст в .ics: экранируем \ ; , и переводы строк; строки длиннее 75 байт переносим
  const escI = (s) => String(s).replace(/[\\;,]/g, (c) => "\\" + c).replace(/\r?\n/g, "\\n");
  const fold = (line) => { const out = []; let cur = "", bytes = 0; for (const ch of line) { const b = new TextEncoder().encode(ch).length; if (bytes + b > 73) { out.push(cur); cur = " "; bytes = 1; } cur += ch; bytes += b; } out.push(cur); return out.join("\r\n"); };
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const seq = Math.floor(Date.now() / 1000);
  // событие узнаём по смете и комнате, а не по площади и номеру этапа: другая спальня не затирает эту, а новая выгрузка обновляет старые события (круг 50)
  const tag = S.saveId ? `${S.saveId}-${(flatOn() && S.flat[0]?.id !== (S.flatEdit || S.roomId) && (S.flatEdit || S.roomId)) || 0}` : `${S.inp.city}-${S.inp.room}-${Math.round(geometry(S.inp).floor * 10)}`;
  const ev = p.stages.flatMap((s, i) => {
    const from = addWorkdays(s.from, start);
    const works = s.works.map((id, k) => { const w = L.work[id] || id; return k ? w.charAt(0).toLowerCase() + w.slice(1) : w; }).join(", ");
    const buys = s.buy.map((m) => `${L.mat[m.id] || m.name}: ${fmtNum(m.qty)} ${matUnit(m)} — ${fmt(m.sum)}`).join("\n");
    const pay = stagePay(r, s), ch = s.works.length || s.key === "ceiling" ? (L.planChecks?.[s.key] || []).filter((c) => !(s.key === "finish" && stFin(s) === "paint" && /^(?:Обои|Тұсқағаз)/.test(c))) : [];
    const payTxt = [pay.sum > 0 ? `${L.planPay(fmt(pay.sum))} · ${L.planPayPct(pay.pct)}` : "", ch.length ? `${L.planChk}:\n${ch.map((c) => "— " + c).join("\n")}` : ""].filter(Boolean).join("\n");
    const desc = [s.wait ? L.planWait(s.wait, s.waitBy) : "", works, payTxt, buys ? `${L.planBuyBy(fmtDate(from, S.lang, { year: false, dative: true }))}:\n${buys}` : ""].filter(Boolean).join("\n\n");
    // рабочие дни этапа подряд, без воскресений
    const runs = [];
    for (let n = Math.floor(s.from); n <= Math.max(Math.floor(s.from), Math.ceil(s.to)); n++) {
      const d = addWorkdays(n, start), last = runs[runs.length - 1];
      const next = last && new Date(last[1]); if (next) next.setDate(next.getDate() + 1);
      if (last && next.getTime() === d.getTime()) last[1] = d; else runs.push([d, d]);
    }
    return runs.map(([a, b], j) => {
      const to = new Date(b); to.setDate(to.getDate() + 1);
      return ["BEGIN:VEVENT", `UID:remont-${tag}-${s.key}-${j}@asemface.com`, `SEQUENCE:${seq}`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${ymd(a)}`, `DTEND;VALUE=DATE:${ymd(to)}`,
        fold(`SUMMARY:${escI(`${i + 1}. ${stName(s, L)}`)}`), fold(`DESCRIPTION:${escI(desc)}`),
        ...(buys && !j ? ["BEGIN:VALARM", "ACTION:DISPLAY", fold(`DESCRIPTION:${escI(`${L.planBuyBy(fmtDate(from, S.lang, { year: false, dative: true }))}: ${s.buy.map((m) => L.mat[m.id] || m.name).join(", ")}`)}`), "TRIGGER:-PT6H", "END:VALARM"] : []),
        "END:VEVENT"].join("\r\n");
    });
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//asemface.com//remont//RU", "CALSCALE:GREGORIAN", ...ev, "END:VCALENDAR", ""].join("\r\n");
}

// ---------- что можно сделать самому: экономия и сколько дней своими руками ----------
const DIY = { demolition: "easy", paint_walls: "easy", paint_ceiling: "mid", wallpaper_hang: "mid", laminate_lay: "mid", skirting_mount: "easy", putty_walls: "mid" };
S.diy = new Set(["demolition", "paint_walls", "wallpaper_hang", "laminate_lay", "skirting_mount"]);
try { const d = JSON.parse(localStorage.getItem("remont:diy") || "null"); if (Array.isArray(d)) S.diy = new Set(d.filter((x) => typeof x === "string").slice(0, 40)); } catch {} // отметки «сделаю сам» терялись после обновления страницы (круг 66)
function renderDiy() {
  const L = t(), r = S.results?.[S.tier];
  if (!r) return;
  const can = r.labor.filter((w) => DIY[w.id]);
  if (!can.length) { $("#diyList").innerHTML = `<li class="muted">${esc(r.labor.length ? L.diyNone : L.planEmpty)}</li>`; $("#diySum").textContent = ""; return; }
  let save = 0, days = 0;
  $("#diyList").innerHTML = can.map((w) => {
    const d = Math.max(0.5, Math.round((w.qty / (RATE[w.id] || 20)) * 2 * 2) / 2); // любитель — вдвое медленнее мастера
    const on = S.diy.has(w.id);
    if (on) { save += w.sum; days += d; }
    return `<li><label class="pl-buy"><input type="checkbox" data-diy="${esc(w.id)}"${on ? " checked" : ""}><span><b>${esc(L.work[w.id] || w.name)}</b> · ${esc(L.diyLevel[DIY[w.id]])}<br><span class="q">${esc(L.diyDays(fmtNum(d)))}</span></span><span class="s">−${fmt(w.sum)}</span></label></li>`;
  }).join("");
  const rr = r.extras.find((e) => e.id === "reserve")?.pct || 0;
  const cut = Math.round((save * (1 + rr / 100)) / 1000) * 1000;
  $("#diySum").textContent = save ? L.diySum(fmt(cut), fmtNum(Math.ceil(days)), fmt(Math.max(0, Math.round((r.total - cut) / 1000) * 1000))) : "";
}

// вкладка открыта со вчера: «начало завтра» и «до 20 янв.» стояли вчерашние, а в календарь и список покупок уходили сегодняшние (круг 64)
let planDay = isoDay(new Date());
function dayTick() {
  const d = isoDay(new Date());
  if (d === planDay || !S.results || document.visibilityState === "hidden") return;
  const a = document.activeElement, q = a?.dataset?.k ? `#planList [data-k="${a.dataset.k}"]` : a?.dataset?.done ? `#planList [data-done="${a.dataset.done}"]` : a?.dataset?.tier ? `#tiers [data-tier="${a.dataset.tier}"]` : "";
  planDay = d; renderBudget(); renderPlan();
  if (q) $(q)?.focus({ preventScroll: true });
}
document.addEventListener("visibilitychange", dayTick);
addEventListener("pageshow", dayTick);
setInterval(dayTick, 60e3);

function bindPlan() {
  const db = $("#diyBox");
  db.addEventListener("toggle", () => { if (db.open) { renderDiy(); if (!S.diySeen) { S.diySeen = true; track("diy_open"); } } });
  $("#diyList").addEventListener("change", (e) => {
    const id = e.target?.dataset?.diy;
    if (!id) return;
    if (e.target.checked) S.diy.add(id); else S.diy.delete(id);
    try { localStorage.setItem("remont:diy", lsJSON([...S.diy])); } catch {}
    renderDiy();
    $(`#diyList input[data-diy="${id}"]`)?.focus();
  });
  const box = $("#planBox");
  box.addEventListener("toggle", () => { if (box.open) { renderPlan(); if (!S.planSeen) { S.planSeen = true; track("plan_open"); } } });
  $("#planList").addEventListener("change", (e) => {
    const dk = e.target?.dataset?.done;
    if (dk) {
      if (newRec()) { const q = dk.split("|").pop(), nk = doneKey({ key: q }); done[nk] = e.target.checked ? 1 : 0; saveDone(); markRec(); if (e.target.checked && startByDone(q)) renderBudget(); renderPlan(); $(`#planList [data-done="${CSS.escape(nk)}"]`)?.focus({ preventScroll: true }); return; }
      done[dk] = e.target.checked ? 1 : 0; // 0 перебивает отметку со старым ключом
      saveDone(); markRec();
      if (e.target.checked ? startByDone(dk.split("|").pop()) : startUndo()) { renderBudget(); renderPlan(); $(`#planList [data-done="${CSS.escape(dk)}"]`)?.focus({ preventScroll: true }); track("stage_done"); return; }
      e.target.closest(".pl-st")?.classList.toggle("done", e.target.checked);
      const r = S.results?.[S.tier]; if (r) { renderProgress(plan(r), planStart()); renderPlanLeft(); }
      if (e.target.checked) track("stage_done");
      return;
    }
    const k = e.target?.dataset?.k;
    if (!k) return;
    if (newRec()) { const nk = markPre() + k.replace(/^[^|]*\|([^|]*)\|[^|]*\|/, "$1|"); if (e.target.checked) bought[nk] = 1; saveBought(); markRec(); renderPlan(); $(`#planList [data-k="${CSS.escape(nk)}"]`)?.focus({ preventScroll: true }); return; }
    bought[k] = e.target.checked ? 1 : 0; // 0 перебивает отметку со старым ключом
    saveBought(); markRec();
    e.target.closest(".pl-buy")?.classList.toggle("done", e.target.checked);
    renderPlanLeft();
    if (!S.shopSeen) { S.shopSeen = true; track("shop_check"); }
  });
  const setStart = () => {
    const v = $("#planStart").value;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
    const d = new Date(v + "T00:00:00");
    const oldest = new Date(today); oldest.setDate(oldest.getDate() - 120); // ремонт уже идёт — можно поставить дату в прошлом
    if (isNaN(d) || d < oldest || d.getFullYear() > today.getFullYear() + 2) return; // недонабранная или слишком старая дата — ждём
    toWorkday(d); // в воскресенье и праздники бригады не работают
    if (S.shared && !S.ownLink) { newRec(); S.sharedStart = isoDay(d); keepSharedStart(); markRec(); } // чужой план: дата — только у этой записи
    else {
      newRec(); const o = loadStarts(), k = startScope(); delete o[k]; o[k] = isoDay(d);
      delete startMem[k]; if (!saveStarts(o)) toast(t().storageFull, { ms: 9000 });
      S.sharedStart = null; markRec();
    }
    S.sharedNoStart = false;
    $("#planStart").dataset.shown = isoDay(d);
    if (S.results) renderBudget(); // «до какого числа» у уровней — тоже от даты начала
    if (!S.dateSeen) { S.dateSeen = true; track("plan_date"); }
  };
  $("#planStart").addEventListener("change", setStart);
  $("#planStart").addEventListener("blur", () => { const el = $("#planStart"); if (el.value !== el.dataset.shown) setStart(); if (S.results) renderPlan(); });
  $("#planCopy").onclick = async () => {
    const text = planText();
    if (!text) return;
    try { await navigator.clipboard.writeText(text); toast(t().listCopied); } catch { toast(t().copyFail); }
    track("shop_open");
  };
  $("#planShare").onclick = async () => {
    if (!S.results) return;
    const link = `${shareLink()}&plan=${isoDay(planStart()).replace(/-/g, "")}`;
    const text = t().planShareText(link);
    track("plan_share");
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try { await navigator.share({ text }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(text); toast(t().planCopied); } catch { toast(t().copyFail); }
  };
  $("#planIcs").onclick = () => {
    const ics = planIcs();
    if (!ics) return;
    track("plan_ics");
    if (INAPP) { const b = new Blob([ics], { type: "text/calendar" }); if (canFiles(new File([b], "remont-plan.ics", { type: b.type }))) inappSave(b, "remont-plan.ics"); else inappDoc(); return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    a.download = "remont-plan.ics";
    document.body.appendChild(a); a.click(); a.remove(); toast(t().icsSaved);
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  $("#planReset").onclick = () => {
    const r = S.results?.[S.tier];
    if (!r) return;
    // снимаем и покупки, и «Сделано» — с возможностью вернуть. У старых смет снятая отметка — это 0, и он перебивал прежнюю: «Вернуть» ничего не возвращал (круг 64)
    const was = [[], []], off = (o, k, i) => { was[i].push([k, o[k]]); o[k] = 0; };
    for (const m of r.materials) off(bought, boughtKey(m), 0);
    for (const s of plan(r).stages) off(done, doneKey(s), 1);
    saveBought(); saveDone(); renderPlan();
    const back = (o, a) => { for (const [k, v] of a) if (!o[k]) { if (v === undefined) delete o[k]; else o[k] = v; } };
    toast(t().planResetDone, { label: t().undo, fn: () => { back(bought, was[0]); back(done, was[1]); saveBought(); saveDone(); renderPlan(); } });
  };
}

// ---------- сверить цену бригады с этой сметой ----------
// «1,5 млн» → 1 500 000, «850 тыс» → 850 000, «900 000,50» → 900 000
// «2-комнатная», «3 комнаты», «2 бригады», «5 этаж», «за 30 дней» — это не деньги: число вместе со словом вырезаем (r42: «3 комнаты 1,5 млн» было 1 500 003)
// без lookbehind (Safari < 16.4, r44 №1): «перед числом не цифра/точка/запятая» проверяет noCount()
const COUNT_RE = /\d{1,3}(?:[.,]5(?=\s*(?:мес|дн|нед)))?\s*-?\s*(?:х|ти|ух|ех|го)?\s*(?:январ[а-яё]*|феврал[а-яё]*|март[а-яё]*|апрел[а-яё]*|ма[йя]|июн[а-яё]*|июл[а-яё]*|август[а-яё]*|сентябр[а-яё]*|октябр[а-яё]*|ноябр[а-яё]*|декабр[а-яё]*|спал[а-яё]*|комнат[а-яё]*|комн\.?|к\.?\s*кв[а-яё]*\.?|бригад[а-яё]*|этаж[а-яё]*|человек[а-яё]*|чел\.?|рабоч[а-яё]*|мастер[а-яё]*|дн[еяи][а-яё]*|день|недел[а-яё]*|месяц[а-яё]*|мес\.?|окн[а-яё]*|окон|двер[а-яё]*|санузл[а-яё]*|бөлме[а-яёәіңғүұқөһ]*|қабат[а-яёәіңғүұқөһ]*|күн[а-яёәіңғүұқөһ]*|апта[а-яёәіңғүұқөһ]*)(?![a-zа-яёәіңғүұқөһ])/gi;
// вместо lookbehind в COUNT_RE: находка после цифры/точки/запятой не считается — ищем дальше со следующего символа
function noCount(s) {
  let out = "", last = 0;
  for (let i = 0; i <= s.length;) {
    COUNT_RE.lastIndex = i; const m = COUNT_RE.exec(s); if (!m) break;
    if (/[\d.,]/.test(s[m.index - 1] || "") || (/^\d{3}(?!\d)/.test(m[0]) && /\d[\s\u00a0]$/.test(s.slice(0, m.index)))) { i = m.index + 1; continue; }
    out += s.slice(last, m.index) + " "; last = i = m.index + m[0].length;
  }
  return out + s.slice(last);
}
// «полтора миллиона», «два млн», «полмиллиона», «миллион двести», «екі миллион» — сумма словами давала «введите цену» (круг 60)
const MLN_W = { "один": 1, "полтора": 1.5, "два": 2, "три": 3, "четыре": 4, "пять": 5, "шесть": 6, "семь": 7, "восемь": 8, "девять": 9, "десять": 10, "бір жарым": 1.5, "бір": 1, "екі жарым": 2.5, "екі": 2, "үш": 3, "төрт": 4, "бес": 5, "алты": 6, "жеті": 7, "сегіз": 8, "тоғыз": 9, "он": 10, "жарты": 0.5, "пол": 0.5 };
const HUN_W = { "сто": 100, "двести": 200, "триста": 300, "четыреста": 400, "пятьсот": 500, "шестьсот": 600, "семьсот": 700, "восемьсот": 800, "девятьсот": 900 };
const MLN_RE = new RegExp("(^|[\\s:=–—-])(" + Object.keys(MLN_W).join("|") + ")[\\s-]*(?=миллион|млн)", "gi"), MLN1_RE = /(^|[^\d\s])(\s*)(?=миллион(?![а-яёәіңғүұқөһ]))/gi; // «работа миллион» — один; «пара миллионов» — не число
const HUN_RE = new RegExp("((?:миллион|млн)[а-яё]*\\.?\\s+)(" + Object.keys(HUN_W).join("|") + ")(?![а-яё])", "gi");
// «пятьсот тысяч», «миллион двести пятьдесят», «бес жүз мың» — тысячи словами давали «введите сумму» (круг 63)
const NUM_W = { ...HUN_W, "один": 1, "одна": 1, "два": 2, "две": 2, "три": 3, "четыре": 4, "пять": 5, "шесть": 6, "семь": 7, "восемь": 8, "девять": 9, "десять": 10, "одиннадцать": 11, "двенадцать": 12, "тринадцать": 13, "четырнадцать": 14, "пятнадцать": 15, "шестнадцать": 16, "семнадцать": 17, "восемнадцать": 18, "девятнадцать": 19, "двадцать": 20, "тридцать": 30, "сорок": 40, "пятьдесят": 50, "шестьдесят": 60, "семьдесят": 70, "восемьдесят": 80, "девяносто": 90,
  "бір": 1, "екі": 2, "үш": 3, "төрт": 4, "бес": 5, "алты": 6, "жеті": 7, "сегіз": 8, "тоғыз": 9, "он": 10, "жиырма": 20, "отыз": 30, "қырық": 40, "елу": 50, "алпыс": 60, "жетпіс": 70, "сексен": 80, "тоқсан": 90, "жүз": 100 };
const NUM_1 = "(?:" + Object.keys(NUM_W).sort((a, b) => b.length - a.length).join("|") + ")", NUM_S = "(" + NUM_1 + "(?:\\s+" + NUM_1 + "){0,4})", NUM_E = "(?![а-яёәіңғүұқөһ])";
const THOU_RE = new RegExp("(^|[^а-яёәіңғүұқөһ\\d])" + NUM_S + "\\s+(?=тысяч|тыс|тыщ|мың)", "gi"), AFT_RE = new RegExp("((?:миллион|млн)[а-яё]*\\.?\\s+)" + NUM_S + NUM_E, "gi");
const wordN = (w) => { let n = 0; for (const k of w.toLowerCase().split(/\s+/)) { const v = NUM_W[k]; n = v === 100 && k === "жүз" && n % 10 ? n - (n % 10) + (n % 10) * 100 : n + v; } return n; };
function wordSum(x) {
  x = x.replace(THOU_RE, (_, b, w) => b + wordN(w) + " ");
  if (!/миллион|млн/i.test(x)) return x;
  return x.replace(AFT_RE, (all, m, w) => (wordN(w) >= 100 ? m + wordN(w) : all)).replace(/([а-яё]+)\s+с\s+половиной\s+(?=миллион|млн)/gi, (all, w) => { const n = MLN_W[w.toLowerCase()]; return n >= 1 ? n + 0.5 + " " : all; }).replace(HUN_RE, (_, m, w) => m + HUN_W[w.toLowerCase()]).replace(MLN_RE, (_, b, w) => b + MLN_W[w.toLowerCase()] + " ").replace(MLN1_RE, "$1$2 1 ");
}
// «650к тг с материалом», «940к ₸ предоплата», «2 700 т. тг»: «к» и «т» слипались со следующим словом, и выходило 650 ₸ (круг 61).
// «51 000 т» — это тенге; «2к», «2 к. кв» — комнаты
const KT_RE = /(^|[^\dа-яёәіңғүұқөһa-z.,²])(\d{1,3}(?:[\s\u00a0.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*([кkт])\.?(?=\s*(?:тг|тенге|теңге|₸|kzt)|[^а-яёәіңғүұқөһa-z]|$)(?!\s*\.?\s*кв)/gi;
const ktSum = (x) => x.replace(KT_RE, (all, b, n, u) => { const v = /[\s\u00a0.,]\d{3}/.test(n) ? +n.replace(/\D/g, "") : parseFloat(n.replace(",", ".")); return v < 10 ? all : /т/i.test(u) && v >= 10000 ? b + n + " " : b + String(v).replace(".", ",") + " тыс "; });
// «2к», «3 к. кв», «2-к кв» — сколько комнат, а не 2 000 ₸ и не цена за квадрат
const noRooms = (x) => String(x || "").replace(/(^|[^\d.,])[1-9]\s*-?\s*[кk](?:\.|(?![а-яёәіңғүұқөһa-z]))(?:\s*кв(?![а-яё]|\.?\s*м)\.?|\s*квартир[а-яё]*)?(?!\s*(?:тг|тенге|теңге|₸|kzt))/gi, "$1 ");
// «900 тыс, предоплата 300 тыс» / «предоплата 30%» — это не часть цены
const noPrepay = (x) => x.replace(/(?:предоплат[а-яё]*|аванс[а-яё]*|алдын\s+ала(?:\s+төлем)?)[\s:=–—-]*\d[\d\s\u00a0.,]*(?:%|(?:тыс[а-я]*|мың|млн|миллион[а-яё]*|к(?![а-яё]))\.?)?|(\d\D{1,40}?)\d{1,3}\s*%\s*(?:предоплат[а-яё]*|аванс[а-яё]*)/gi, (all, b) => (b || "") + " ");
// «500 000 скидка 50 000», «минус 50 тыс», «со скидкой 450 000», «было 500 000 стало 450 000» — берём то, что платить (круг 66)
function offSum(x) {
  if (x.length > 200) return 0;
  let m = x.match(/\d.*?(?:стало|теперь|→|=>|->)\D{0,12}(\d[\s\S]*)$/i); if (m) return parseSum(m[1]);
  m = x.match(/^(.*\d.*?)[\s,;(]+(со?\s+скидк[а-яё]*|скидк[а-яё]*|жеңілдік[а-яёәіңғүұқөһ]*|минус)\D{0,12}(\d[^%]*)$/i) || x.match(/^(.*\d.*?)()\s*[-–—−]\s*(\d[^%]*?)\s*скидк[а-яё]*\s*$/i);
  if (!m || /(?:аванс|предоплат|задат)[а-яё]*\D{0,12}$/i.test(x.slice(0, x.length - m[3].length)) || /^\d[\d\s\u00a0.]*(?:,\d+)?\s*(?:тыс[а-я]*\.?|млн|[кт](?![а-яё])\.?)?\s*(?:тг\.?|тенге|₸)?[\s(—–-]*(?:аванс|предоплат|задат)[а-яё]*(?!\s*[:=—–-]?\s*\d)/i.test(m[3])) return 0; // «900 000 минус аванс 300 000», «минус 300 000 аванс» — цена та же
  const a = parseSum(m[1]), b = parseSum(m[3]); if (!(a >= 1000 && b >= 1000 && b < a)) return 0;
  return b < a / 2 && !/^со?\s/i.test(m[2]) ? a - b : b >= a / 2 ? b : 0;
}
// «скидка 10%, аванс 30%», «аванс 30% = 300 000», «900 000 - 300 000 предоплата» — аванс цену не меняет; «900 000 - 1 000 000 предоплата обязательна» — вилка (круг 66)
const ADV = "(?:(?:аванс|предоплат|задат)[а-яё]*|алдын\\s+ала(?:\\s+төлем[а-яәіңғүұқөһ]*)?)", ADV_N = "\\d[\\d\\s\\u00a0.]*(?:,\\d+)?\\s*(?:тыс[а-я]*\\.?|млн|[кт](?![а-яё])\\.?)?\\s*(?:тг\\.?|тенге|₸)?";
const ADV_PCT = new RegExp("[\\s,;(]*(?:" + ADV + "\\s*[:=–—-]?\\s*(?:до\\s+)?\\d{1,3}\\s*%(\\s*[=:(–—-]?\\s*" + ADV_N + ")?|\\d{1,3}\\s*%\\s*" + ADV + "(?!\\s*[:=–—-]?\\s*\\d))\\)?", "gi");
const ADV_SUM = new RegExp("((?:\\d{4,}|\\d{1,3}(?:[\\s\\u00a0.]\\d{3})+|\\d+(?:[.,]\\d+)?\\s*(?:тыс[а-я]*\\.?|млн|[кт])(?![а-яё]))\\s*(?:тг\\.?|тенге|₸)?)\\s*[-–—]\\s*(" + ADV_N + ")\\s*\\(?" + ADV + "(?!\\s*[:=–—-]?\\s*\\d)", "gi");
// «… скидка 10% аванс 300 000», «… скидка, 300 000 аванс» — аванс после цены и меньше её
const ADV_TAIL = new RegExp("[\\s,;(]+(?:" + ADV + "\\s*[:=–—-]?\\s*(?:до\\s+)?(" + ADV_N + ")(?!\\s*%)|(?:до\\s+)?(" + ADV_N + ")\\s*" + ADV + "(?!\\s*[:=–—-]?\\s*\\d))\\)?", "gi"), ADV_P = new RegExp("(?:\\d{4,}|\\d{1,3}(?:[\\s\\u00a0.]\\d{3})+|\\d+(?:[.,]\\d+)?\\s*(?:тыс[а-я]*\\.?|млн|[кт])(?![а-яё]))", "i");
const advNum = (x) => { const u = /млн/i.test(x) ? 1e6 : /\d\s*(?:тыс|[кт](?![а-яёг]))/i.test(x) ? 1e3 : 1; return u > 1 ? parseFloat(x.replace(/[\s\u00a0]/g, "").replace(",", ".")) * u : +x.replace(/,\d+/, "").replace(/\D/g, ""); };
const noCard = (x) => x.replace(/([а-яёәіңғүұқөһ]{3})(тг|тенге|теңге)(?![а-яёәіңғүұқөһ])/gi, "$1 $2").replace(/(\d)\s?-?\s?к[аиу](?=\s*(?:тыс|мың))/gi, "$1 ") /* «пятьсоттг», «500-ка тысяч» */.replace(/(^|\D)\d{4}([ \u00a0-]?)\d{4}\2\d{4}\2\d{4}(?!\d)/g, "$1 ").replace(/(\d)_(?=\d{3})/g, "$1 ").replace(/(\d)((?:[ \u00a0.]?[ОOоo]{3}){2})(?![а-яёa-z])/gi, (m, a, z) => a + z.replace(/[ОOоo]/g, "0")).replace(/(\d[\d \u00a0.]*)[ОOоo]{3}(?=\s*(?:$|[.,;)]|тг|₸|тенге|за\s|без\s|под\s|(?:вместе\s+)?со?\s+материал|работ|материал))/g, (m, a) => (/000[ \u00a0]?$/.test(a) ? m : a + "000")); // номер карты — не цена; «500_000», «500 ООО» буквами (круг 68)
const noAdvance = (x) => noCard(x).replace(ADV_PCT, (all, n, i) => (!n || /\d{4}|\d[\s\u00a0.]\d{3}|\d\s*(?:тыс|млн|[кт](?![а-яё]))/i.test(x.slice(0, i)) ? " " : " " + n)).replace(ADV_SUM, (all, p, q) => (advNum(q) < advNum(p) ? p + " " : all)).replace(ADV_TAIL, (all, a, b, i) => { const p = x.slice(0, i).match(ADV_P), q = advNum(a || b || ""); return p && q >= 1000 && q < advNum(p[0]) ? (/\(/.test(all) && !/\)$/.test(all) ? " (" : " ") : all; });
// Дата рядом с суммой — не деньги: «900 000 к 1 февраля 2027», «01.02.2027: 900 000», «2027 ж. 900 мың», «к лету 2027 900 тыс» (круг 70)
const MON = "(?:январ|феврал|март|апрел|ма[йяе]|июн|июл|август|сентябр|октябр|ноябр|декабр|қаңтар|ақпан|наурыз|сәуір|мамыр|маусым|шілде|тамыз|қыркүйек|қазан|қараша|желтоқсан)[а-яәіңғүұқөһ]*|(?:янв|фев|апр|авг|сент?|окт|нояб?|дек)\\.?", YR = "20[2-4]\\d", YW = "(?:\\s*(?:года?|году|г|ж|жыл[а-яәіңғүұқөһ]*)(?![а-яәіңғүұқөһ])\\.?)", DD = "(?:0?[1-9]|[12]\\d|3[01])", MM2 = "(?:0?[1-9]|1[0-2])", PRE = "(?:(?:к|ко|до|с|со|на|от|в|во)\\s+)*", NOU = "(?!\\s*(?:тыс|млн|млрд|мың|мил|тг|тенге|теңге|₸|[кkт](?![а-яёa-z])|за\\s*(?:1\\s*)?(?:м|кв)|/))(?![\\d.,]*\\d)";
const DATES = [
  "(^|[^\\d.,а-яёәіңғүұқөһ])" + PRE + YR + "([-./])" + MM2 + "\\2" + DD + "(?!\\d)" + YW + "?", // 2027-02-01
  "(^|[^\\d.,а-яёәіңғүұқөһ])" + PRE + DD + "([-./])" + MM2 + "\\2(?:20)?[2-4]\\d(?!\\d)" + YW + "?", // 01.02.2027, 1/2/27
  "(^|[^\\d.,а-яёәіңғүұқөһ])" + PRE + DD + "(?:-?(?:го|е|ого))?\\s+(?:" + MON + ")(?![а-яёәіңғүұқөһ])(?:\\s+" + YR + "(?!\\d)" + YW + "?)?", // 1 февраля 2027 г.
  "(^|[\\s(,;:.])" + PRE + "(?:" + MON + ")\\s+" + YR + NOU + YW + "?", // март 2027
  "(^|[^\\d.,а-яёәіңғүұқөһ])" + PRE + "[1-4]\\s*(?:-?й\\s+)?кв(?:\\.|артал[а-я]*)?\\s+" + YR + "(?!\\d)" + YW + "?", // 1 кв. 2027
  "(^|\\D\\s|\\d{3}\\s|[(])" + PRE + YR + YW, // 2027 года
  "(^|[\\s(,;:.])" + PRE + "(?:(?:в|во|к|до|с|на|весн[а-я]*|лет[а-я]*|осен[а-я]*|зим[а-я]*|нов[а-я]+ год[а-я]*|начал[а-я]*|конц[а-я]*|середин[а-я]*)\\s+)" + YR + NOU, // к лету 2027
  "(^\\s*)" + YR + "\\s*[:—–-]\\s+(?=\\D{0,20}\\d)", // «2027: 900 000»
  "(^|\\D\\s)" + YR + "\\s+(?=\\d{1,3}(?:[.,]\\d+)?\\s*(?:млн|тыс|мың|миллион))", // «бюджет 2027 2 млн»
  "((?:млн|тыс|мың|миллион[а-я]*|тг|тенге|теңге|₸)\\.?\\s+)" + YR + "(?![\\d.,]*\\d)(?!\\s*\\d)" + NOU, // «2 млн 2027»
].map((x) => new RegExp(x, "gi")), KD = new RegExp("((?:^|[^\\d\\s.,])\\s*\\d{3})\\s+к\\s+(?=" + DD + "\\s+(?:" + MON + "))", "gi"); // «900 к 1 февраля» — 900 тыс
function noDates(v) {
  const s = String(v || ""); if (!/20[2-4]\d|[-./]\d|\d\S*\s+[а-яёәіңғүұқөһ]{3}/i.test(s)) return s;
  const o = [s.replace(KD, "$1 тыс ")].concat(DATES).reduce((a, re) => a.replace(re, (m, p) => p + " , ")); // запятая: числа по обе стороны даты не слипаются
  return /\d/.test(o) ? o.replace(/^[\s,:;—–-]+/, "").replace(/[\s,]+$/, "").replace(/\s*,(?:\s*,)+\s*/g, ", ") : s;
}
function parseSum(v, clean) {
  if (!clean) v = noDates(v);
  v = noAdvance(String(v || "").replace(/[ \t\u00a0]{3,}/g, "  ")).replace(/(\d{4}|\d[\s\u00a0.]\d{3}|\d\s*(?:тыс\.?|млн|[кт])(?![а-яё]))(\s*(?:тг\.?|тенге|₸)?[\s,;(]+(?:до|к|с|от|срок(?:\s+до)?|дейст[а-яё]+\s+до)\s+)(?:0?[1-9]|[12]\d|3[01])\.(?:0?[1-9]|1[0-2])(?![\d.,]|\s*(?:млн|mln|тыс|мың|мил|лям|лимон|м(?![а-яё])|[кk]{1,2}(?![а-яёa-z])|т(?![а-яё])))/gi, "$1 "); /* «850 000 до 25.12» — дата, а не вилка */ // сотни пробелов из таблицы вешали страницу на секунды
  // «450 мын», «жумыс» — казахские слова русскими буквами; «1,2кк», «450 штук»; дата рядом с суммой; ~зачёркнуто~ (круг 66)
  v = String(v || "").replace(/(^|[^а-яёәіңғүұқөһa-z])(бир|еки|екi|уш|терт|торт|жети|сегиз|тогыз|тоғiз|кырык|жетпис|токсан|жуз|жарты)(?=[\s-])/gi, (all, b, w) => b + ({ "бир": "бір", "еки": "екі", "екi": "екі", "уш": "үш", "терт": "төрт", "торт": "төрт", "жети": "жеті", "сегиз": "сегіз", "тогыз": "тоғыз", "кырык": "қырық", "жетпис": "жетпіс", "токсан": "тоқсан", "жуз": "жүз" }[w.toLowerCase()] || w)).replace(/(^|[^а-яёәіңғүұқөһ\d.,])(?:(\d+)|(бір|один|екі|үш|төрт|бес|алты|жеті|сегіз|тоғыз|он))?\s*(?:миллион|млн)\.?\s+жарым(?![а-яәіңғүұқөһ])/gi, (all, b, n, w, at, x) => (/(?:\d|он|жиырма)\s*$/i.test(x.slice(0, at) + b) ? all : `${b}${n || (w ? MLN_W[w.toLowerCase()] : 1)},5 млн`)).replace(/мын(?=(?:нан|га|ға|дай|ы)?(?![а-яёәіңғүұқөһ]))/gi, "мың").replace(/мыңга/gi, "мыңға").replace(/жумыс/gi, "жұмыс").replace(/(\d)\s*[кk]{2}(?![а-яёa-z])/gi, "$1 млн").replace(/^(\D*(?:\d{2,3}\s*[-–—]\s*)?\d{2,3}\s*)(?:штук[аи]?|тыш)(?=\s*(?:$|[.,;!?)]|за\s|тг|тенге|с\s|без\s))(?!.*(?:\d{4}|\d[\s\u00a0.]\d{3}|\d\s*(?:тыс|к(?![а-яё])|млн)))/i, "$1тыс")
    .replace(/(^|[^\d.,])\d{1,2}\.\d{1,2}\.(?:20)?\d{2}(?![\d.,])/g, "$1 ").replace(/(^|\s)~[^~]*\d[^~]*~(?=\s.*\d)/g, "$1").replace(/(\d.*?)\s*(?:\+\s*\/?\s*[-–]|±|плюс[\s-]*минус)\s*\d.*$/i, "$1")
    .replace(/(\d+)\s*(?:с\s+половиной|жарым)\s*(?=млн|миллион|лям)/gi, "$1,5 ").replace(/(\d.*?\s)до\s+(?:миллиона|ляма)(?![а-яё])/i, "$1- 1 млн").replace(/^(\D*?)(?:до|около|порядка|больше|более|меньше|менее)\s+(?:миллиона?|ляма?)(?![а-яё])/i, "$1 1 млн").replace(/(^|[^\d\s])(\s*)миллионға/gi, "$1$2 1 млн").replace(/^(\s*\d)\s*м\.?\s*(?=\d{2,3}\s*(?:(?:т|к)(?![а-яё])|тыс))/i, "$1 млн ").replace(/миллион\s+с\s+половиной/gi, "1,5 млн").replace(/^(\s*\d{1,2}),\s*(\d{3})(?:,\s*|\s)(\d{3})(?!\d)/, "$1 $2 $3").replace(/(^|[^\d.,])(\d{1,3}),\s+(?=000(?!\d))/g, "$1$2 ").replace(/(\d),\s+(?=\d{3}(?!\d))/g, "$1; "); // «1, 200, 000» — пробел после запятой ставит телефон
  v = v.replace(/(\d.*?)[\s,(]+(?:из\s+них|в\s+том\s+числе|в\s*т\.?\s*ч|материал[а-яё]*\s+отдельно)(?![а-яё]).*$/i, "$1").replace(/(\d.*?)\([^\d)]*(?:тысяч|миллион|мың)[^\d)]*\)/gi, "$1 ").replace(/(\d{3})\s+20[2-4]\d\s*г(?:од[а-я]*|\.)?(?![а-яё])/gi, "$1 "); // «1 200 000, из них материал 500 000», «1 050 000 (один миллион пятьдесят тысяч)», «900 000 2027 год»
  if (/\d{4}|\d[\s\u00a0]\d{3}|\d\s*(?:тыс|млн|мың|[кт](?![а-яё]))/i.test(v) && !/скид|жеңілд|минус|[-–—−+]\s*\d{1,2}(?:[.,]\d)?\s*%/i.test(v)) v = v.replace(/(^|[^\d.,])\d{1,3}\s*%/g, "$1 "); // «480 000, 50% сразу, 50% в конце»
  { const o = /\d/.test(v) && offSum(v); if (o) return o; }
  // «1 800 000 к марту»: «к» — предлог, а не тысячи; телефон и «+ 10% резерв» — не сумма (круг 65)
  v = String(v || "").replace(/(^|[^\d+])(?:\+7|8)[\s(-]*7\d{2}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}(?!\d)/g, "$1 ").replace(/(\d.*?)\+\s*\d{1,2}\s*%/g, "$1 ").replace(/((?:\d[\s\u00a0]\d{3}[\s\u00a0]\d{3}|\d{6,})\s*)[кk](?![а-яёa-z])/gi, "$1 ").replace(/(\d\s+)к(?=\s+(?:\d{1,2}\s+)?(?:январ|феврал|март|апрел|ма[йюя]|июн|июл|август|сентябр|октябр|ноябр|декабр|нов|лет|весн|зим|осен|оплат))/gi, "$1 ");
  // «60 м², 900 тыс» — площадь прибавлялась к сумме; «3 ляма», «500 косарей» — миллионы и тысячи (круг 63)
  v = String(v || "").replace(M2_RE, (all, n, u) => { const a = n ? parseFloat(n.replace(/[\s\u00a0]/g, "").replace(",", ".")) : NaN; return a > 0 && a <= 500 && !/^(?:за|per|\/)/i.test(u) ? " " : all; })
    .replace(/(^|[^а-яё])(?:лям|лимон)[а-яё]{0,3}(?![а-яё])/gi, "$1 миллион").replace(/(^|[^а-яё])косар[а-яё]{1,3}(?![а-яё])/gi, "$1 тыс");
  { const x = noPrepay(v); if (/\d|миллион|млн/i.test(x)) v = x; }
  v = ktSum(wordSum(noRooms(v.replace(/(\d)\s*(?:\.{2,3}|…)\s*(?=\d)/g, "$1–"))));
  // «500+300 тыс» — обе в тысячах; «скидка 10% 1 200 000»; «на 2027 год 900 000» (круг 65)
  v = v.replace(/(^|[^\d.,\s])(\s*)(\d{1,3})(\s*\+\s*)(?=\d{1,3}\s*(тыс|мың|к(?![а-яё])))/gi, (m, a, sp, n, plus, u) => `${a}${sp}${n} ${u}${plus}`).replace(/((?:работ|жұмыс)[а-яәіңғүұқөһ]*[\s:=—–-]*\d{1,3})(?=[\s,;]+(?:и\s+)?материал[а-яәіңғүұқөһ]*[\s:=—–-]*\d{1,3}\s*(тыс|мың|к(?![а-яё])))/i, "$1 $2")
    .replace(/^(\D*)\d{1,2}(?:[.,]\d)?\s*%(?=\D*\d[\d\s\u00a0]{4,})/, "$1").replace(/(^|[^\d\s])(\s*)20[2-4]\d\s*(?:-?\s*(?:й|го|м|ші|шы))?\s*(?:год[а-я]*|г\.|жыл[а-яәіңғүұқөһ]*)/gi, "$1 ");
  // «1,5 м» одним числом в поле цены — это полтора миллиона, а не 1 ₸ (круг 65)
  if (!/высот|потол|биікт|төбе/i.test(v)) v = v.replace(/^(\D*\d{1,2}(?:[.,]\d{1,2})?)\s*м\.?(?=[^а-яёәіңғүұқөһa-z\d²/]|тг|тенге|теңге|$)(?=\D*(?:\d{1,3}\s*(?:дн|нед|мес|комн|күн|апта|бөлме)\D*)?$)/i, "$1 млн ");
  // «1 500 000 - 10%» давало 10 ₸, «миллион» — 0 (круг 54)
  { const x = String(v || ""), d = x.match(/^(.*\d.*?)\s*(?:[-–—−]|минус|скидка|жеңілдік)\s*(\d{1,2}(?:[.,]\d)?)\s*%\s*$/i); if (d) return Math.round(parseSum(d[1]) * (1 - parseFloat(d[2].replace(",", ".")) / 100)); if (/^\s*(?:один\s+|бір\s+)?(?:миллион|млн)\.?\s*(?:тенге|теңге|тг|₸)?\.?\s*$/i.test(x)) return 1e6; }
  { // «работа 500 000 материал 300 000» — складываем; «… итого 800 000» — берём итог (круг 55)
    const x = String(v || ""), N = "(\\d[\\d\\s\\u00a0.,]*(?:(?:миллион[а-яё]*|млн)\\.?\\s+\\d{1,3}(?!\\d)(?:\\s*(?:тыс[а-я]*\\.?|мың))?|тыс[а-я]*\\.?|мың|миллион[а-яё]*|млн|к(?![а-яё])|т(?![а-яё]))?)", W = "(?:работ[а-яё]*|жұмыс[а-яәіңғүұқөһ]*)", T = "материал[а-яәіңғүұқөһё]*", G = "[\\s:=—–-]*", NT = "^(?!\\D*(?:итог|всего|вс[её]|общ|барлы|жалпы|б[әа]р[іи]|под\\s+ключ|с\\s+материал))\\D*"; // «за всё 850 000, материал 400 000» — это уже всё
    if (!/^\D*(?:работ|жұмыс)/i.test(x)) { const m = x.match(new RegExp("^\\D*" + N + "\\s*(?:тг\\.?|тенге|теңге|₸)?[\\s,;(]*(?:итого|всего|барлы[ғг]ы|жиыны|жалпы)\\)?[\\s.,;:—–-]*" + T + "(?![\\s\\S]*(?:итого|всего|барлы[ғг]ы|жиыны|жалпы|=))", "i")), a = m ? parseSum(m[1]) : 0; if (a >= 1000) return a; } // «850 тыс всего, материалы 400 тыс» — всё уже внутри
    const it = x.match(/\d.*(?:итого|всего|барлы[ғг]ы|жиыны|жалпы|общая\s+сумма|(?:к\s+)?оплате(?!\s*(?:сейчас|сегодня|сразу|перв|част))|=)(?!\s*[,;]\s*материал)\D{0,12}(\d[\s\S]*)$/i);
    { const n = it && !(/=\D{0,12}$/.test(x.slice(0, x.length - it[1].length)) && /\$|€|долл|usd|евро|руб|у\.?\s?е|\d\s*[x×х*]/i.test(it[1])) && !/(?:остат|остал|доплат)[а-яё]*\s+(?:к\s+)?оплате\D{0,12}$/i.test(x.slice(0, x.length - it[1].length)) ? parseSum(it[1]) : 0; if (n >= 1000) return n; } // «= 2 400 долларов», «= 60 × 5 000», «остаток к оплате» — не итог; // «500 000 всего 2 комнаты» — 2 не итог
    if (!/только|отдельно|не вход|без\s|бөлек|тек\s|м²|м2|материал\D*\d[\d\s\u00a0.,]*(?:тыс[а-я]*\.?|млн|к|т)?\s*(?:тг\.?|тенге|₸)?[\s,;(—–-]*(?:уже\s+)?(?:вход|включ|внутри|в\s+цене|учт)/i.test(x)) for (const r of [W + G + N + "[^\\d]{0,12}?" + T + G + N, T + G + N + "[^\\d]{0,12}?" + W + G + N, N + "\\s*(?:за\\s+)?" + W + "[^\\d]{0,12}?" + N + "\\s*(?:за\\s+)?" + T, N + "\\s*(?:за\\s+)?" + W + "[^\\d]{0,8}?" + T + G + N, NT + N + "\\s*(?:тг\\.?|тенге|теңге|₸)?[\\s,;]*(?:(?:и|плюс|және|\\+)\\s+)?" + T + G + "(?:(?:ещ[её]|на|где-то|около)\\s+){0,2}" + N, NT + N + "\\s*(?:тг\\.?|тенге|теңге|₸)?[\\s,;]*(?:и|плюс|және)\\s+" + N + "\\s*(?:тг\\.?|тенге|теңге|₸)?\\s*(?:за\\s+)?" + T, "^\\D*" + N + "[^\\d+%]{0,20}\\+\\s*[^\\d%]{0,20}" + N + "(?!\\s*%)"]) { const m = x.match(new RegExp(r, "i")); if (m) { const a = parseSum(m[1]), b = parseSum(m[2]); if (b >= 1000 && b < a / 100 && !m[0].includes("+")) return a; /* «материал 1500 за м²» */ if (b >= 1000) return (a >= 100 && a < 1000 ? a * 1000 : a) + b; if (a >= 1000) return a; } } // «900 000, материал 3 класса» — не слагаемое (круг 69)
  }
  const s0 = noCount(String(v || "").toLowerCase()).replace(/\s|\u00a0/g, "");
  // «₸», «тг.», точка после «тыс.»/«млн.» мешали найти диапазон: «от 500 тыс. до 700 тыс.», «1 500 000 ₸ – 2 000 000 ₸»;
  // kk: «500 мыңнан 700 мыңға дейін» → «500мың-700мың»
  const s = s0.replace(/\.{2,3}|…/g, "–").replace(/(?:₸|тенге|теңге|тг|kzt)\.?/g, "").replace(/тыщ[а-яё]*/g, "тыс").replace(/(\d)['’`](?=\d{3}(?!\d))/g, "$1").replace(/(тыс|тысяч[а-яё]*|млн|миллион[а-яё]*|мың)\./g, "$1")
    .replace(/-?(?:ға|ге|қа|ке)?дейін/g, "").replace(/(\d|мың|млн)-?(?:нан|нен|дан|ден|тан|тен)(?=\d)/g, "$1-");
  // диапазон: верхняя граница; «500–700 тыс» — единица от второго числа
  const parts = s.replace(/(\d|[a-zа-яёәіңғүұқөһ])(?:–|—|-|до)(?=\d)/g, "$1\u0000").split("\u0000");
  if (parts.length > 1) {
    const last = parts[parts.length - 1], unit = last.match(/[a-zа-яёәіңғүұқөһ]+$/)?.[0] || "";
    return parseSum1(last) || parseSum1(parts[parts.length - 2] + unit);
  }
  return parseSum1(s);
}
function parseSum1(s) {
  s = s.replace(/(^|[^\d.,])(\d{1,3}(?:[.,]\d)?)т(?=\.|тг|тенге|₸|$|[^а-яёa-z]|за|без|вмест|под)/g, "$1$2тыс"); // «850т», «850 т.тг»; «51 000т» — тенге (круг 50)
  if (/млн|миллион|mln|тыс|мың|\d[mkк](?![a-zа-яё])/.test(s)) {
    let sum = 0;
    let prev = 0; // «1 млн 200» — это 1,2 млн: голое число до 1000 после миллионов — тысячи
    for (const m of s.matchAll(/(\d+(?:[.,]\d+)?)(миллион[а-яё]*|млн|mln|m|тысяч[а-яё]*|тыс|мың|k|к)?/g)) { const v = parseFloat(m[1].replace(",", ".")), k = /^(миллион|млн|mln|m)/.test(m[2] || "") ? 1e6 : m[2] ? 1e3 : prev === 1e6 && v < 1000 ? 1e3 : v < 1000 ? 0 : 1; /* «комната 3 на 4, 500 тыс» — размер, а не тенге (круг 66) */ sum += v * k; prev = k; }
    return Math.round(sum);
  }
  // первое число строки: цифры из «м2», «2 бригады» и т.п. больше не приклеиваются («35000тг/м2» было 350 002, круг 48)
  // «60 м, 900 000», «5 на 4 м, 700 000»: размер раньше цены — берём первое число от тысячи (круг 65)
  const nums = s.match(/\d[\d.,]*/g) || [], m = nums.length ? [nums.find((x) => +x.replace(/[.,]+$/, "").replace(/[.,]\d{1,2}$/, "").replace(/\D/g, "") >= 1000) || nums[0]] : null;
  return m ? +m[0].replace(/[.,]+$/, "").replace(/[.,]\d{1,2}$/, "").replace(/\D/g, "") || 0 : 0;
}
// цена «за м²» в поле сверки: «35 000 за м²», «35000 тг/м2», «от 30 до 40 тыс за квадрат», «5000 за кв.м», «шаршы метріне 30 000».
// Единицу вырезаем (её цифра не клеится к числу); «квартира 60 м²» без «за» — это площадь, вырезаем вместе с числом. per — цена за метр
const KK_L = "а-яёәіңғүұқөһ";
const M2_RE = new RegExp(`(\\d{1,3}(?:[\\s\\u00a0]\\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)?\\s*((?:за\\s*|per\\s*|\\/\\s*)?(?:(?:один|1)\\s*)?(?:м\\.?\\s*[²2]|кв\\.?\\s*м(?:етр[${KK_L}]*)?\\.?|м\\.?\\s*кв\\.?|квадрат[${KK_L}]*|шаршы\\s*метр[${KK_L}]*|шаршы[${KK_L}]*|метр[${KK_L}]*|sq\\.?\\s*m|кв\\.?(?![${KK_L}]))(?:-?[${KK_L}]+)?)(?![a-z${KK_L}\\d])`, "gi"); // «кв» без «м»: «35000 тг/кв», «за кв» (r42); «за квартиру» не задевает
function perM2Of(raw) {
  let per = false; raw = noDates(noCard(String(raw || "").slice(0, 2000)));
  // «25 000 тг квадрат, квартира 48 квадрат, 1 200 000»: цена × площадь = третье число — это и есть цена всего (круг 68)
  if (/кв|м\s*[2²]|метр|шаршы/i.test(raw) && !/итог|всего|барлы|жалпы|жиыны|(?:^|[^а-яё])оплат/i.test(raw)) { const v = (raw.match(/\d{1,3}(?:[ \u00a0]\d{3})+(?!\d)|\d+(?:[.,]\d+)?/g) || []).slice(0, 40).map((x) => parseFloat(x.replace(/[ \u00a0]/g, "").replace(",", "."))); for (const a of v) if (a >= 1000) for (const b of v) if (b >= 5 && b <= 500) { const c = v.find((x) => x >= 50000 && x === Math.max(...v) && Math.abs(a * b / x - 1) < 0.005); if (c) { const cut = (n) => raw = raw.replace(new RegExp("(^|[^\\d])" + String(n).replace(/\B(?=(\d{3})+$)/g, "[ \u00a0]?").replace(".", "[.,]") + "(?![ \u00a0]\\d{3}(?!\\d))\\s*(?:тг\\.?|тенге|₸)?\\s*(?:(?:\\/|за\\s*)?\\s*(?:м\\s*[2²]|кв[а-яё]*\\.?(?:\\s*м[а-яё]*)?|метр[а-яё]*|шаршы[а-яё]*))?(?!\\d)", "i"), "$1 "); cut(a); cut(b); return { per: false, s: raw.replace(/(^|\s)(?:на|х|x|\*|=)\s+(?=\d)/gi, "$1") }; } } }
  // r45 №6: на строке из одних цифр M2_RE идёт за n² (100 000 цифр — минута); цена бригады — это короткая строка
  const s = noRooms(String(raw || "").slice(0, 2000).replace(/[ \t\u00a0]{3,}/g, "  ")).replace(M2_RE, (all, n, u) => {
    const v = n ? parseFloat(n.replace(/[\s\u00a0]/g, "").replace(",", ".")) : NaN;
    if (v === 1) { per = true; return " "; } // «1 м² — 40 000», «1 м² үшін 40 мың»: один метр — это цена за метр, а не площадь (круг 72)
    if (v > 0 && v <= 500 && !/^(?:за|per|\/|один|1)/i.test(u)) return " "; // площадь, а не цена
    per = true; return (n || "") + " ";
  });
  return { per, s };
}
// ---------- «есть бюджет — что успеть»: лучший уровень в сумму, а если не хватает — какие пункты сделать сейчас, какие потом ----------
const BUD_KEY = "remont:budget";
function budgetFlat(B) {
  // комната — часть квартиры из 2+ комнат: что влезает по всей квартире
  if (!flatOn()) return null; // и квартира из фото (круг 48: бюджет считал одну кухню)
  const tot = flatTotals(), fit = [...TIERS].reverse().find((tr) => tot[tr] > 0 && tot[tr] <= B);
  if (!TIERS.some((tr) => tot[tr] > 0)) return null;
  return { n: S.flat.length, fit, total: fit ? tot[fit] : tot.econ, gap: fit ? 0 : tot.econ - B };
}
function budgetPlan(B) {
  const tot = Object.fromEntries(TIERS.map((tr) => [tr, S.results[tr].total]));
  if (!TIERS.some((tr) => tot[tr] > 0)) return { kind: "empty" }; // в смете ничего не выбрано
  const fit = [...TIERS].reverse().find((tr) => tot[tr] > 0 && tot[tr] <= B);
  if (fit) return { kind: "fit", tier: fit, total: tot[fit], left: B - tot[fit] };
  const out = { kind: "short", total: tot.econ, gap: tot.econ - B };
  // одна комната: из выбранных пунктов — набор в «Эконом», который съедает бюджет полнее всего (пунктов ≤ 7 — перебор 128 вариантов)
  const sc = { ...defaultScope(S.inp), ...(S.inp.scope || {}) };
  const keys = SCOPES.filter((k) => sc[k] && (k !== "apron" || S.inp.room === "kitchen"));
  const none = Object.fromEntries(SCOPES.map((k) => [k, false]));
  let best = null, min = Infinity, first = "";
  // отложенное не должно ломать сделанное: электрика → стены и стяжка → потолок, двери, пол, фартук (круг 55)
  const wait = (on, k) => keys.includes(k) && !on.includes(k), wet = ["bare", "needs_full"].includes(S.inp.condition); // «освежить»: без штукатурки пол и двери можно и до покраски
  for (let m = 1; m < 1 << keys.length; m++) {
    const on = keys.filter((_, i) => m & (1 << i));
    if ((on.some((k) => k !== "electric" && k !== "screed") && wait(on, "electric")) || (on.some((k) => ["floor", "ceiling", "doors", "apron"].includes(k)) && ((wet && wait(on, "walls")) || wait(on, "screed")))) continue;
    const sum = estimate({ ...S.inp, scope: { ...sc, ...none, ...Object.fromEntries(on.map((k) => [k, true])) } }, "econ", S.prices).total;
    if (on.length === 1 && sum < min) { min = sum; first = on[0]; }
    if (sum <= B && (!best || sum > best.sum || (sum === best.sum && on.length > best.on.length))) best = { on, sum };
  }
  return { ...out, best, later: best ? keys.filter((k) => !best.on.includes(k)) : keys, min, first };
}
function budFlatLine(B) {
  const f = budgetFlat(B), L = t(); if (!f) return "";
  return " " + esc(f.fit ? L.budFlatFit(L.flatRooms(f.n), L.tiers[f.fit], fmt(f.total)) : L.budFlatShort(L.flatRooms(f.n), L.tiers.econ, fmt(f.total), fmt(f.gap)));
}
function renderBud(byUser = false) {
  const out = $("#budOut"); if (!out || !S.results || !S.prices) return;
  const L = t(), B = parseSum($("#budIn").value.slice(0, 2000)); // бюджет из localStorage обходит maxlength
  if (!(B >= 10000 && B <= 1e10)) {
    if (byUser) { out.hidden = false; out.className = "quote-out bad"; out.textContent = L.budBad; } else out.hidden = true;
    return;
  }
  const p = budgetPlan(B), names = (ks) => ks.map((k) => L.scopes[k].toLowerCase()).join(", "), fl = budFlatLine(B);
  out.hidden = false;
  const pick = (tr) => (tr && tr !== S.tier ? ` <button type="button" class="chip-btn" data-bud-tier="${tr}">${esc(L.budPick(L.tiers[tr]))}</button>` : "");
  if (fl) { // бюджет квартиры — про всю квартиру: без фразы «Спальня: хватает… останется» по одной комнате (r42)
    const f = budgetFlat(B);
    out.className = "quote-out";
    out.innerHTML = fl.trim() + pick(f?.fit);
    return;
  }
  if (p.kind === "empty") { out.className = "quote-out"; out.textContent = L.zeroHint; return; }
  if (p.kind === "fit") {
    out.className = "quote-out";
    // r44: остаток — до тысячи вниз; меньше тысячи — «ровно хватает», а не «останется ≈ 0 ₸» / «≈ 347 ₸»
    out.innerHTML = esc(p.left < 1000 ? L.budExact(L.tiers[p.tier], fmt(p.total)) : L.budFits(L.tiers[p.tier], fmt(p.total), fmt(Math.floor(p.left / 1000) * 1000))) + pick(p.tier);
    return;
  }
  out.className = "quote-out";
  let h = esc(L.budShort(L.tiers.econ, fmt(p.total), fmt(p.gap)));
  if (p.best) h += " " + esc(L.budPart(L.tiers.econ, names(p.best.on), fmt(p.best.sum))) + (p.later.length ? " " + esc(L.budLater(names(p.later))) : "") + ` <button type="button" class="chip-btn" data-bud-apply="${p.best.on.join(",")}">${esc(L.budApply)}</button>`;
  else if (Number.isFinite(p.min)) h += " " + esc(L.budNone(fmt(p.min), L.scopes[p.first].toLowerCase()));
  out.innerHTML = h;
}
function checkQuote(byUser = false) {
  const L = t(), out = $("#quoteOut");
  const raw = $("#quoteIn").value.slice(0, 2000);
  if (!S.results) return;
  // часть квартиры — бригада называет цену всей квартиры: сравниваем с квартирой (как бюджет и сверка по строчкам рядом); и квартира из фото (круг 48)
  const flat = flatOn();
  // «35 000 за м²», «35000 тг/м2», «от 30 до 40 тыс за квадрат» — цена за метр: умножаем на площадь (круг 48: сравнивали как цену всей комнаты)
  const pm = perM2Of(raw), q1 = parseSum(pm.s, pm.per), area = flat ? flatArea() : S.results[S.tier].geo.floor;
  const per = pm.per && q1 > 0 && q1 < 300000 && area > 0, q = per ? Math.round(q1 * area) : q1;
  // «300 тыс без материалов», «материалсыз», «тек жұмысқа» — бригада назвала цену только работ: сравниваем с работами
  const loW = /без\s*(?:учёта\s*|учета\s*|стоимости\s*)?материал|только\s*(за\s*)?работ|материал[а-яё]*\s*(?:-|—|–)?\s*(?:отдельно|ваш|заказчик|ваши|за\s*ваш|за\s*счёт|за\s*счет|не\s*входят|не\s*включ|оплачива)|материалсыз|материал[а-яәіңғүұқөһ]*\s*(?:-|—|–)?\s*(?:бөлек|болек|жеке|өзіңіз|сіздікі|сізден|кірмейді)|тек\s*ж[ұу]мыс/i.test(raw) || (/за\s*(?:всю\s*|саму\s*)?работ|ж[ұу]мыс(?:ы|ына|қа|тары|\s*ақысы)(?![а-яәіңғүұқөһ])/i.test(raw) && !/материал/i.test(raw)); // + «материалы отдельно», «без учёта материалов» (r42)
  // r44: в квартире галочку текущей комнаты не трогаем (портила одну комнату и итог) — сверяем с работами всей квартиры
  // галочку ставим, только когда нажали «Сверить»: при пересчёте она включалась обратно и портила другие сметы (круг 50)
  if (byUser && loW && !flat && !S.inp.laborOnly && q >= 10000) { const lo = $("#laborOnly"); lo.checked = true; lo.dispatchEvent(new Event("change", { bubbles: true })); S.loByQuote = S.inp; }
  else if (byUser && !loW && !flat && S.inp.laborOnly && S.loByQuote === S.inp && q >= 10000) { const lo = $("#laborOnly"); lo.checked = false; lo.dispatchEvent(new Event("change", { bubbles: true })); } // новая сумма уже с материалами, а галочку ставила сама сверка (круг 51)
  const flatLo = flat && loW;
  if (!(q >= 10000) || q > 1e9) {
    if (byUser) { out.hidden = false; out.className = "quote-out bad"; out.textContent = L.quoteBad; }
    else out.hidden = true; // поле стёрли — старый вердикт про другую сумму не показываем
    return;
  }
  const tot = flatLo ? Object.fromEntries(TIERS.map((tr) => [tr, flatJoin(S.flat.map((f) => estimate({ ...f.inp, laborOnly: true }, tr, S.prices))).total]))
    : flat ? flatTotals() : loW && !S.inp.laborOnly ? Object.fromEntries(TIERS.map((tr) => [tr, estimate({ ...S.inp, laborOnly: true }, tr, S.prices).total])) : Object.fromEntries(TIERS.map((tr) => [tr, S.results[tr].total]));
  const { econ, mid, premium } = tot;
  if (!(econ > 0 && premium > 0)) { out.hidden = false; out.className = "quote-out bad"; out.textContent = L.quoteEmpty; return; }
  const pct = (a, b) => Math.round(Math.abs(a / b - 1) * 100);
  const v = q < econ * 0.85 ? L.q.low(pct(q, econ))
    : q <= (econ + mid) / 2 ? L.q.econ
    : q <= mid * 1.15 ? L.q.mid
    : q <= (mid + premium) / 2 ? L.q.high(pct(q, mid))
    : q <= premium * 1.15 ? L.q.prem
    : L.q.tooHigh(pct(q, premium));
  out.hidden = false; out.className = "quote-out"; out.textContent = `${per ? L.quotePerM2(fmt(q1), fmtNum(area), fmt(q)) + " " : ""}${v} ${flatLo ? L.quoteNoteFlatLabor(S.flat.length) : flat ? L.quoteNoteFlat(S.flat.length) : L.quoteNote}`;
  if (!loW && !per) $("#quoteIn").value = q.toLocaleString("ru-RU"); // пометку «без материалов» и «за м²» не стираем: при смене размеров пересчёт идёт по ней
  if (byUser) track("quote_check");
}

// ---------- смета бригады по строчкам: расценки против рынка, ошибки счёта, объём, чего нет ----------
function ourLabor() {
  // часть квартиры — сравниваем со всей квартирой (бригада обычно присылает смету целиком)
  const flat = flatOn(); // ручная квартира и квартира из фото (круг 48)
  const lab = (r) => [...r.labor, ...r.materials.filter((m) => m.id === "stretch_ceiling" && !r.laborOnly)]; // натяжной потолок — с монтажом, лежит в материалах: бригада о нём забыла — скажем (круг 70)
  if (!flat) return { flat, labor: lab(S.results[S.tier]) };
  const m = new Map(), full = (x) => x.full ?? x.qty;
  for (const f of S.flat) for (const l of lab(estimate(f.inp, S.tier, S.prices))) { const o = m.get(l.id); if (o) { if (l.id === "debris") o.times = (o.times || 1) + (l.times || 1); if (o.share || l.share) { o.full = Math.round((full(o) + full(l)) * 10) / 10; o.share = o.share || l.share; } o.qty = Math.round((o.qty + l.qty) * 10) / 10; o.sum += l.sum; } else m.set(l.id, { ...l }); }
  return { flat, labor: [...m.values()] };
}
const plainLine = (s) => String(s).replace(/\*\*|__|`/g, "").replace(/^\s*\|/, "").replace(/\|\s*$/, "").replace(/\s*\|\s*/g, " · ").trim().replace(/^\s*(?:[-*•–—]|\d{1,3}[.)])\s+/, "").replace(/^(?:\d{1,3} · )/, "").replace(/(?: · )+/g, " · ").trim().replace(/^·\s*|\s*·$/g, "");
function checkQuoteLines(byUser = false) {
  const L = t(), out = $("#qlOut"), txt = $("#qlIn").value.slice(0, 20000); // как maxlength поля: значение из sessionStorage его обходит
  if (!S.results || !S.prices) return;
  if (!txt.trim()) { out.hidden = !byUser; if (byUser) { out.className = "quote-out ql-out bad"; out.textContent = L.qlEmpty; $("#qlIn").focus(); } return; }
  const ours = ourLabor();
  const res = checkLines(txt, { P: S.prices, city: S.inp.city, ours: { labor: ours.labor, floor: ours.flat ? flatArea() : S.results[S.tier].geo?.floor, walls: ours.flat ? S.flat.reduce((a, f) => a + geometry(f.inp).walls, 0) : S.results[S.tier].geo?.walls } });
  const items = res.rows.filter((r) => r.kind === "labor" || r.kind === "mat" || r.kind === "unknown");
  if (!res.found) { out.hidden = false; out.className = "quote-out ql-out bad"; out.textContent = L.qlEmpty; if (byUser) track("quote_lines"); return; }
  const U = L.qlUnits, unitTxt = (u) => U[u] ?? "";
  const nameOf = (r) => (r.kind === "labor" ? L.work[r.key] : r.kind === "mat" ? L.mat[r.key] : "") || "";
  const li = (r) => {
    const v = [];
    if (r.mathErr) v.push(`<span class="ql-v ql-err">${esc(L.qlMath(fmt(r.mathErr.expect)))}</span>`);
    if (r.verdict) {
      const cls = r.verdict.lvl === "ok" ? "ql-ok" : r.verdict.lvl === "high" ? "ql-high" : "ql-warn";
      const txt = r.verdict.lvl === "high" ? L.qlHigh(r.verdict.pct) : r.verdict.lvl === "low" ? L.qlLow(r.verdict.pct) : r.kind === "mat" ? L.qlOkMat : L.qlOk(L.tiers[r.verdict.tier]);
      const mk = r.kind === "labor" ? L.qlMarket(fmtNum(r.market.econ), fmt(r.market.premium), unitTxt(r.unit)) : L.qlMarket(fmtNum(r.market.lo), fmt(r.market.hi), unitTxt(r.unit));
      v.push(`<span class="ql-v ${cls}">${esc(txt)}</span>&nbsp;<span class="q">· ${esc(mk)}</span>`); // «·» не переносится в начало строки
    }
    if (r.qtyMore) v.push(`<span class="ql-v ql-warn">${esc(L.qlMore(fmtNum(r.qtyMore.ours) + " " + unitTxt(r.unit), r.qtyMore.pct))}</span>`);
    if (r.kind === "unknown") v.push(`<span class="ql-v q">${esc(L.qlUnknown)}</span>`);
    else if (!v.length) v.push(`<span class="ql-v ${r.vague ? "ql-warn" : "q"}">${esc(r.vague ? L.qlVague : L.qlNoCheck)}</span>`);
    const nm = nameOf(r);
    return `<li>${nm ? `<b>${esc(nm)}</b>` : ""}<span class="ql-line">${esc((S.lang === "kk" ? plainLine(r.line).replace(" с материалом ·", " (материалымен) ·") : plainLine(r.line)).slice(0, 160))}</span>${v.join("<br>")}</li>`;
  };
  const bad = items.filter((r) => r.mathErr || r.verdict?.lvl === "high" || r.qtyMore).length;
  const geo = S.results[S.tier]?.geo;
  let h = `<p class="ql-sum">${esc(L.qlHead(res.found, items.length))} ${esc(L.qlScope(ours.flat, `${L.rooms[S.inp.room].toLowerCase()}${geo ? " " + fmtNum(geo.floor) + " м²" : ""}`))}</p>`;
  // сначала то, что требует внимания
  h += `<ul>${items.slice().sort((a, b) => (+!!(b.mathErr || b.verdict?.lvl === "high" || b.qtyMore || b.verdict?.lvl === "low")) - (+!!(a.mathErr || a.verdict?.lvl === "high" || a.qtyMore || a.verdict?.lvl === "low"))).map(li).join("")}</ul>`;
  if (res.total && res.linesSum && totalMatch(res) && items.every((r) => r.sum != null)) {
    const tm = totalMatch(res), tl = tm.lo ? `${fmtNum(tm.lo)}–${fmt(res.total)}` : fmt(res.total); // «Итого» диапазоном — как написано
    h += !tm.ok ? `<p class="ql-warn">${esc(L.qlTotalDiff(fmt(res.linesSum), tl, fmt(tm.diff)))}</p>` : `<p class="ql-ok">${esc(L.qlTotalOk(tl))}</p>`;
  }
  { const pp = res.prepay?.pct || (res.prepay?.sum && res.total > res.prepay.sum ? Math.round((res.prepay.sum / res.total) * 100) : 0); // «Аванс 40 000» при итоге 83 600 — тоже 48%
    if (pp) h += `<p class="${pp > 30 ? "ql-warn" : "ql-ok"}">${esc(L.qlPrepay(pp))}</p>`; }
  if (res.missing.length) h += `<p><b>${esc(L.qlMissing)}</b> ${esc(res.missing.map((k) => (L.work[k] || k).toLowerCase()).join(", "))}. ${esc(L.qlMissingNote)}</p>`;
  h += `<p class="ql-note">${esc(L.qlNote)}</p>`;
  out.hidden = false; out.className = "quote-out ql-out" + (bad ? " has-bad" : ""); out.innerHTML = h;
  if (byUser) track("quote_lines");
}

function downloadCsv() {
  if (!S.results) return;
  const L = t(), r = S.results[S.tier];
  const cell = (v) => { let x = String(v ?? ""); if (/^[=+\-@]/.test(x)) x = "'" + x; return `"${x.replace(/"/g, '""')}"`; };
  const num = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
  const head1 = [...(activeBrand() ? [[brandLine(activeBrand())]] : []), [L.estimateHead, `${L.rooms[S.inp.room]} ${fmtNum(r.geo.floor)} м²`, L[S.inp.city], L.tiers[S.tier]], [],
  ];
  const part = (r) => [
    [L.materials + (r.laborOnly ? ` (${L.laborOnlyNote})` : ""), L.qty, "", "₸", L.sum, "Kaspi"],
    ...r.materials.map((m) => [`${matName(m)}: ${m.product || ""}`, num(m.qty), matUnit(m), m.price, m.sum, m.url || ""]),
    [], [L.labor, L.qty, "", "₸", L.sum],
    ...r.labor.map((w) => [workName(w), num(w.qty), unitText(w.unit || ""), w.rate, w.sum]),
    [], ...r.extras.map((e) => [(e.id === "reserve" ? L.reserveName(e.pct ?? 10) : L.extrasNames[e.id]), "", "", "", e.sum]),
    [L.total, "", "", "", r.total]];
  // r44: квартира — все комнаты с итогами, экономия и итог квартиры, ссылка #fl=, потом каждая комната подробно (раньше — только текущая)
  const fo = flatOn(), ft = fo && flatTotals(), cur = S.flatEdit || (S.flatSync === S.roomId ? S.roomId : null);
  const fr = fo ? S.flat.map((f) => ({ f, x: f.id === cur ? r : estimate(f.inp, S.tier, S.prices) })) : [];
  const roomName = (f, x) => `${L.rooms[f.inp.room] || ""} ${fmtNum(x.geo.floor)} м²${f.inp.laborOnly ? ` (${L.workOnlyTag})` : ""}`;
  const rows = !fo ? [...head1, ...part(r), [], [shareLink()]]
    : [...(activeBrand() ? [[brandLine(activeBrand())]] : []), [L.estimateHead, L.flatLead(L.flatRooms(S.flat.length), fmt(ft[S.tier])), `${fmtNum(flatArea())} м²`, L[S.inp.city], L.tiers[S.tier]], [],
      ...fr.map(({ f, x }) => [roomName(f, x), "", "", "", x.total]),
      ...(ft.save[S.tier] > 0 ? [[L.flatJoin(fmt(ft.save[S.tier]))]] : []),
      [L.total, "", "", "", ft[S.tier]], [], [flatLink()],
      ...fr.flatMap(({ f, x }) => [[], [roomName(f, x)], ...part(x)])];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((row) => row.map(cell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  a.download = fo ? `smeta-kvartira-${S.flat.length}-${String(Math.round(flatArea() * 10) / 10).replace(".", "_")}m2-${S.tier}.csv` : `smeta-${S.inp.room}-${String(Math.round(r.geo.floor * 10) / 10).replace(".", "_")}m2-${S.tier}.csv`;
  track("csv"); if (inappDoc()) return;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// ---------- WhatsApp: коротко + ссылка на эту смету (полный список в URL не влезет) ----------
function waEstimate(to = "") { // to — номер мастера по ссылке ?m=: раньше ему уходил пустой чат без сметы
  if (!S.results) return;
  const L = t(), r = S.results[S.tier];
  if (flatOn()) {
    if (!flatLinkOk(() => waEstimate(to))) return;
    const rows = S.flat.map((f) => `— ${L.rooms[f.inp.room] || ""} ${fmtNum(geometry(f.inp).floor)} м²: ${fmt(estimate(f.inp, S.tier, S.prices).total)}${f.inp.laborOnly ? ` (${L.workOnlyTag})` : ""}`);
    let txt = (activeBrand() && !to ? brandLine(activeBrand()) + ". " : "") + `${L.estimateHead}: ${L.flatLead(L.flatRooms(S.flat.length), fmt(flatTotals()[S.tier]))} · ${L[S.flat[0].inp.city] || ""} · ${L.tiers[S.tier]}\n${rows.join("\n")}${flatTotals().save[S.tier] > 0 ? "\n" + L.flatJoin(fmt(flatTotals().save[S.tier])) : ""}`;
    txt += `\n${L.openFlat} ${flatLink()}`;
    track("wa");
    openWa(`https://wa.me/${to}?text=` + encodeURIComponent(txt));
    return;
  }
  const head = (activeBrand() && !to ? brandLine(activeBrand()) + ". " : "") + `${L.estimateHead}: ${L.rooms[S.inp.room]} ${fmtNum(r.geo.floor)} м² · ${L[S.inp.city]} · ${L.tiers[S.tier]}${r.laborOnly ? ` · ${L.laborShort}` : ""}`;
  track("wa");
  openWa(`https://wa.me/${to}?text=` + encodeURIComponent(L.waText(head, fmt(r.total), shareLink())));
}

// ---------- нижняя панель (телефон): видна, пока настоящие кнопки заявки за экраном ----------
let actionsVisible = false, askVisible = false;
// картинки ещё нет и ждёт карточка «Нарисую так» — главный шаг «Нарисовать», а не «отправить мастеру»
const dockAsking = () => !!$("#askDraw") && !$("#askDraw").hidden && !!$('#askDraw [data-a="go"]');
function setDockLead(txt) { const b = $("#dockLead"); b.dataset.lead = txt; if (!b.classList.contains("draw")) b.textContent = txt; }
function updateDock() {
  const r = S.results?.[S.tier];
  const asking = dockAsking();
  const go = asking && $('#askDraw [data-a="go"]').getBoundingClientRect();
  askVisible = !!go && go.bottom > 0 && go.top < innerHeight - 76;
  // квартира из фото: внизу была сумма одной комнаты, а мастеру уходила вся квартира (круг 68); пока внизу «Нарисовать» — речь о комнате
  const fl = !!r && (inFlat() || (flatOn() && !asking)), ftot = fl ? flatTotals()[S.tier] : 0;
  const on = !!r && (fl ? ftot : r.total) > 0 && !S.analyzing /* новое фото ещё смотрим — на плашке была бы смета прошлой комнаты (круг 53) */ && !$("#work").hidden && !actionsVisible && !(asking && askVisible) && !(S.shared && S.askLink && !S.ownLink && !S.example) && !(S.flatAsk && inFlat()); // родственнику по «Спросить близких» мастер не нужен — он выбирает вариант (круг 44)
  const lead = $("#dockLead"), draw = asking && $('#askDraw [data-a="go"]').hasAttribute("data-want") ? t().wantBtn : t().dockDraw; // бесплатная потрачена — внизу то же «Хочу ещё картинку», а не «Нарисовать» (круг 55)
  if (asking !== lead.classList.contains("draw")) { lead.classList.toggle("draw", asking); lead.textContent = asking ? draw : (lead.dataset.lead || t().dockLead); }
  else if (asking && lead.textContent !== draw) lead.textContent = draw; // смена языка вписывала «Отправить в WhatsApp», а кнопка рисовала (24.12)
  $("#dock").hidden = !r;
  $("#dock").classList.toggle("on", on);
  $("#dock").inert = !on;
  document.body.classList.toggle("has-dock", !!r && !$("#work").hidden);
  if (r && fl) { const L = t(); $("#dockTier").textContent = `${L.dockFlat} ${fmtNum(flatArea())}\u00a0м² · ${L.tiers[S.tier]}`; /* площадь — сразу за «Квартира»: на узком экране многоточие съедало её (круг 41) */ $("#dockTotal").textContent = "≈\u00a0" + fmt(ftot); }
  else if (r && !(r.total > 0)) { $("#dockTier").textContent = t().tiers[S.tier]; $("#dockTotal").textContent = ""; } // смета 0 ₸ — без «0 дн. ≈ 0 ₸» (r42)
  else if (r) { $("#dockTier").textContent = `${S.flatEdit && S.flat.length > 1 && !S.photo && S.flat.some((f) => f.id === S.flatEdit) ? (t().rooms?.[S.inp.room] || "") + " · " : ""}${t().tiers[S.tier]} · ${r.days}\u00a0${t().daysShort}${r.laborOnly ? ` · ${t().laborShort}` : ""}`; $("#dockTotal").textContent = "≈\u00a0" + fmt(r.total); }
  fitDock();
}
// крупный шрифт в телефоне: сумма обрезалась «≈ 3 536…» — кнопка на вторую строку (круг 57)
function fitDock() { const d = $("#dock"), b = $("#dockTotal"); d.classList.remove("two"); if (b.scrollWidth > b.clientWidth + 1) d.classList.add("two"); }
addEventListener("resize", fitDock); document.fonts?.ready?.then?.(fitDock);
// колонка с картинкой (компьютер): помещается в окно — липнет под шапкой; выше окна — липнет низом, всё под картинкой достижимо
function stickVisual() {
  const v = $(".visual"); if (!v) return;
  const set = () => { const top = Math.round(Math.min(72, innerHeight - v.offsetHeight - 12)) + "px"; if (v.style.getPropertyValue("--vis-top") !== top) v.style.setProperty("--vis-top", top); };
  // r45 ios №3: правка стиля прямо в колбэке наблюдателя давала «ResizeObserver loop…» на iPhone боком — пишем в следующем кадре и только при изменении
  if ("ResizeObserver" in window) { let raf = 0; new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(set); }).observe(v); }
  addEventListener("resize", set); set();
  let pd = -1e4; v.addEventListener("pointerdown", () => { pd = performance.now(); }, true);
  v.addEventListener("focusin", (e) => {
    if (performance.now() - pd < 600) return; // мышью или пальцем: прокрутка между нажатием и отпусканием съедала клик по стилю под шапкой (круг 49); подводим только с клавиатуры
    const r = e.target.getBoundingClientRect(); if (r.top >= 60 || getComputedStyle(v).position !== "sticky") return;
    scrollTo({ top: r.top - v.getBoundingClientRect().top + v.parentElement.getBoundingClientRect().top + scrollY - 80, behavior: "auto" });
  });
}
function watchActions() {
  stickVisual();
  if (!("IntersectionObserver" in window)) return;
  new IntersectionObserver((es) => { actionsVisible = es[es.length - 1].isIntersecting; /* в пачке бывает и старая запись: панель с суммой не появлялась (круг 68) */ updateDock(); }).observe($(".actions"));
  // кнопка «Да, нарисовать» видна на экране (не под панелью) — вторая такая же внизу не нужна
  let rq = 0; addEventListener("scroll", () => { if (rq || !dockAsking()) return; rq = requestAnimationFrame(() => { rq = 0; updateDock(); }); }, { passive: true });
}

// ---------- события ----------
function bind() {
  for (const b of document.querySelectorAll(".lang button")) b.onclick = () => {
    S.lang = b.dataset.lang; try { localStorage.setItem("lang", S.lang); } catch {} // адрес под язык: на /kk/ после «RU» и F5 сайт снова открывался на казахском (круг 44)
    try { const p = location.pathname, kk = /^\/kk(\/(index\.html)?)?$/.test(p), root = /^\/(index\.html)?$/.test(p); if (S.lang === "ru" && kk) history.replaceState(history.state, "", "/" + location.search + location.hash); else if (S.lang === "kk" && root) history.replaceState(history.state, "", "/kk/" + location.search + location.hash); } catch {} if (prevList.length) showPrevPic(); renderAsk(); if ($("#compare").classList.contains("spots-on")) { spotsOff(); setSlider(50); } applyLang(); if ($("#compare").classList.contains("stale")) $("#compare .tag-r").textContent = staleInfo()?.design ? t().afterStaleDesign : t().afterStale;
  };
  $("#file").onchange = (e) => { loadPhoto(e.target.files[0]); e.target.value = ""; };
  // выбрали фото раньше, чем догрузился сайт (400 кбит/с — ~20 с): change уже прошёл, файл лежит в поле (круг 45)
  setTimeout(() => { const f0 = $("#file").files?.[0]; if (f0 && !S.photo && !S.analyzing) { $("#file").value = ""; loadPhoto(f0); } }, 0);
  $("#file").addEventListener("cancel", () => { S.haveIntent = 0; S.gradeFocus = false; });
  for (const l of [$('label[for="file"]'), $("#file").closest("label")]) l?.addEventListener("click", (e) => { if (e.target !== $("#file")) { S.haveIntent = 0; S.gradeFocus = false; } });
  $("#file2").closest("label")?.addEventListener("click", (e) => { if (e.target !== $("#file2") && !newPhotoOk()) e.preventDefault(); });
  $("#file2").onchange = (e) => { loadPhoto(e.target.files[0]); e.target.value = ""; };
  // 21.12: «📷 Сфотографировать следующую комнату» в блоке квартиры — как «Другое фото»
  $("#file4")?.closest("label")?.addEventListener("click", (e) => { if (e.target !== $("#file4") && !newPhotoOk()) e.preventDefault(); });
  if ($("#file4")) $("#file4").onchange = (e) => { loadPhoto(e.target.files[0], { next: true }); e.target.value = ""; };
  $("#file3").onchange = (e) => { loadPhoto(e.target.files[0]); e.target.value = ""; };
  for (const el of [$("#file"), $("#file2"), $("#file3"), $("#file4")]) if (el) {
    el.addEventListener("click", () => { try { sessionStorage.setItem(PICK_KEY, String(Date.now())); } catch {} });
    el.addEventListener("cancel", pickEnd);
  }
  for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, pickEnd, true); // страница жива и ей пользуются — ждать нечего
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(() => { if (!document.body.classList.contains("opening")) pickEnd(); }, 3000); });
  $("#addRoom").onclick = addRoom;
  if ($("#addRoom2")) $("#addRoom2").onclick = () => { addRoom(); focusHead("#flat h2"); }; // кнопка прячется — фокус не теряем
  $("#flatList").onclick = (e) => {
    if (!e.target.closest("button, a, input")) { const b = e.target.closest("li")?.querySelector(".fl-edit"); if (b) return b.click(); }
    const ed = e.target.closest(".fl-edit");
    if (ed) {
      if (S.photo) {
        if (String(S.roomId) === ed.dataset.edit) { openCheck(); const w = $("#width"); w?.scrollIntoView({ behavior: SM(), block: "center" }); w?.focus({ preventScroll: true }); return; }
        return toast(t().flatEditPhoto);
      }
      flushSaves();
      const f = S.flat.find((x) => String(x.id) === ed.dataset.edit); if (!f) return;
      const wasShared = S.shared && !S.ownLink;
      if (S.shared) { S.shared = false; S.saveId = S.recOff = null; history.replaceState(null, "", location.pathname); }
      S.example = S.ownLink = S.askLink = S.ptLink = false; S.sharedStart = null; S.sharedNoStart = false; S.openPlan = false; dropToast(); 
      if (!S.flatEdit) { const rec = loadSaves().find((x) => x.flat && x.flat.length === S.flat.length && x.flat.every((g, j) => g.id === S.flat[j].id)) || (S.flat.length === 1 && [(x) => x.one === f.id, () => true].map((q) => loadSaves().find((x) => !x.flat && q(x) && JSON.stringify(cleanInp(x.inp)) === JSON.stringify(cleanInp(f.inp)))).find(Boolean)); S.saveId = rec?.id || null; if (wasShared && rec && TIERS.includes(rec.tier)) S.tier = rec.tier; } // была отдельная смета — квартира в своей записи; уровень чужой ссылки к ней не относится
      if (S.flatEdit !== f.id) S.handDims = false; // меряли рулеткой другую комнату
      S.inp = JSON.parse(JSON.stringify(f.inp)); S.roomId = S.flatEdit = f.id;
      $("#areaIn").value = "";
      if (!S.manualMode) startManual(true); else { buildScope(); syncForm(); recalc(); }
      openCheck(); $("#check").scrollIntoView({ behavior: SM(), block: "start" }); focusHead("#check h2");
      return;
    }
    const b = e.target.closest(".rm"); if (!b) return;
    const i = S.flat.findIndex((f) => String(f.id) === b.dataset.id); if (i < 0) return;
    const ids0 = S.flat.map((f) => f.id).join(), away = !S.flatEdit && !(S.photo && S.flat.some((f) => f.id === S.roomId)); let far = null;
    const [gone] = S.flat.splice(i, 1), rest = S.flat.map((f) => f.id);
    if (away && S.flat.length && S.prices) {
      const a = loadSaves(), r = a.find((x) => x.id !== S.saveId && x.flat && x.flat.map((f) => f.id).join() === ids0);
      if (r) { far = JSON.parse(JSON.stringify(r)); const fl = JSON.parse(JSON.stringify(S.flat)), one = fl.length < 2, e = fl.find((f) => f.id === r.flatEdit) || fl[0];
        Object.assign(r, { inp: JSON.parse(JSON.stringify(e.inp)), flat: one ? null : fl, one: one ? e.id : undefined, flatEdit: one ? null : e.id, total: one ? estimate(e.inp, r.tier, S.prices).total : flatJoin(fl.map((f) => estimate(f.inp, r.tier, S.prices))).total });
        if (one) marksTo(`s${r.id}.${e.id}|`, `s${r.id}|`); storeSaves(a); renderSaves(); }
    }
    if (!away && S.flat.length === 1 && S.saveId) marksTo(`s${S.saveId}.${S.flat[0].id}|`, `s${S.saveId}|`); // на экране отдельная смета — её отметки не трогаем (круг 70)
    const hd0 = S.handDims, wasEdit = gone.id === S.flatEdit || (!!S.photo && gone.id === S.roomId); // до того, как ниже сбросят «правите сейчас»
    const synced = S.flatSync === gone.id; // фото в квартиру ещё не взяли — «Вернуть» ставило вместо прежней комнаты комнату с фото (круг 64)
    let left = null; // комната на экране ушла из квартиры — у неё своя запись, а квартира остаётся в своей (круг 51)
    if (S.photo && gone.id === S.roomId && S.saveId && S.flat.length && S.prices) {
      clearTimeout(savesTimer); savesTimer = 0;
      const a = loadSaves(), r = a.find((x) => x.id === S.saveId);
      if (r?.flat) {
        const fl = JSON.parse(JSON.stringify(S.flat)), one = fl.length < 2;
        Object.assign(r, { inp: JSON.parse(JSON.stringify(fl[0].inp)), flat: one ? null : fl, one: one ? fl[0].id : undefined, flatEdit: one ? null : fl[0].id, tier: S.tier, total: one ? estimate(fl[0].inp, S.tier, S.prices).total : flatJoin(fl.map((f) => estimate(f.inp, S.tier, S.prices))).total });
        storeSaves(a); left = { was: S.saveId, now: Date.now() };
        S.saveId = left.now; marksTo(`s${left.was}.${gone.id}|`, `s${left.now}|`); renderSaves();
        { const o = loadStarts(); if (o["s" + left.was]) { o["s" + left.now] = o["s" + left.was]; saveStarts(o); } }
      }
    }
    if (gone.id === S.flatEdit) {
      const n = S.flat[Math.min(i, S.flat.length - 1)];
      if (n && !S.photo) { S.inp = JSON.parse(JSON.stringify(n.inp)); S.roomId = S.flatEdit = n.id; S.handDims = false; buildScope(); syncForm(); }
      else S.flatEdit = null;
    }
    saveFlat(); if (S.flatEdit) recalc(); else renderBudget(); if (left) { save(); save.run?.(); }
    { const rms = document.querySelectorAll("#flatList .rm"), fl = $("#flat"); // последнюю комнату убрали — список спрятан: фокус на «＋ Добавить»
      const tg = rms[Math.min(i, rms.length - 1)]; if (tg) tg.focus(); else if (!fl.hidden) focusHead("#flat h2"); else { const ad = $("#addRoom"); if (ad?.offsetParent) ad.focus(); else focusHead("#check h2"); } }
    toast(t().roomRemoved, { label: t().undo, fn: () => {
      if (S.flat.some((f) => f.id === gone.id) || (rest.length && !S.flat.some((f) => rest.includes(f.id)))) return; // в другой вкладке открыли другую квартиру — в неё не вставляем (круг 53)
      if (far) { const a = loadSaves(), k = a.findIndex((x) => x.id === far.id); if (k >= 0) { a[k] = far; if (rest.length < 2) marksTo(`s${far.id}|`, `s${far.id}.${rest[0]}|`); storeSaves(a); renderSaves(); } }
      if (left && S.saveId === left.now) { clearTimeout(savesTimer); savesTimer = 0; S.saveId = left.was; storeSaves(loadSaves().filter((x) => x.id !== left.now)); marksTo(`s${left.now}|`, `s${left.was}.${gone.id}|`); renderSaves(); }
      if (!away && S.flat.length === 1 && S.saveId) marksTo(`s${S.saveId}|`, `s${S.saveId}.${S.flat[0].id}|`);
      S.flat.splice(Math.min(i, S.flat.length), 0, gone); gone.inp.city = S.flat.find((f) => f !== gone)?.inp.city || (wasEdit ? S.inp.city : gone.inp.city); /* на экране бывает комната другого города, не из этой квартиры (круг 66) */ // город могли сменить, пока комнаты не было (круг 49)
      if (wasEdit) { S.roomId = gone.id; if (S.photo) S.flatSync = synced ? gone.id : null; else S.flatEdit = gone.id; if (!S.photo) { S.inp = JSON.parse(JSON.stringify(gone.inp)); S.handDims = hd0; buildScope(); syncForm(); } recalc(); } // круг 47б: правки формы снова идут в эту комнату
      saveFlat(); save(); renderBudget();
      $(`#flatList .fl-edit[data-edit="${gone.id}"]`)?.focus();
    } });
  };
  $("#slider").oninput = (e) => { stopReveal(); if ($("#compare").classList.contains("spots-on")) spotsOff(); setSlider(+e.target.value); }; // шторку двинули стрелками — точки к «стало» уже не относятся
  $("#compare").addEventListener("pointerdown", () => { if (revealRaf) { stopReveal(); setSlider(+$("#slider").value); } });
  // «Было | Стало» — кнопки: шторка плавно уезжает к краю. Сама шторка тянется пальцем/мышью вбок —
  // на столько, на сколько протянули (тап её не переносит в точку касания), вертикальная прокрутка её не трогает.
  $("#compare").addEventListener("click", (e) => {
    const b = e.target.closest(".tag"); if (!b || $("#compare").classList.contains("single")) return;
    stopReveal(); if (b.classList.contains("tag-l") && $("#compare").classList.contains("spots-on")) spotsOff();
    glideSlider(b.classList.contains("tag-l") ? 100 : 0); track("ba_tap");
  });
  dragBA($("#compare"), {
    // 21.12: с включёнными точками шторка тоже тянется (раньше стояла — «шторка не двигается»): потянули — точки выключаются, они про «стало»
    can: (e) => { const c = $("#compare"); return !c.classList.contains("single") && !e.target.closest("button:not(.spot), a, .spot-card, .busy") && !!curRender(); }, // 21.12: палец на точке тоже тянет шторку (тап по точке — как раньше, карточка)
    get: () => +$("#slider").value, set: setSlider, start: () => { stopReveal(); if ($("#compare").classList.contains("spots-on")) spotsOff(); }, end: () => track("ba_drag"),
  });
  $("#zoomBtn").onclick = openZoom;
  $("#flatDup button").onclick = () => { const i = typDup(), b = i < 0 ? null : $(`#flatList .rm[data-id="${S.flat[i].id}"]`); if (b) { b.click(); track("typ_dup"); } };
  if ($("#spotsBtn")) {
    $("#spotsBtn").onclick = () => ($("#compare").classList.contains("spots-on") ? (spotsOff(), glideSlider(50)) : spotsOn());
    $("#spotCard").addEventListener("scroll", spotMore, { passive: true });
    $("#spotLayer").addEventListener("click", (e) => { const b = e.target.closest(".spot"); if (b) showSpot(b.dataset.spot); });
    $("#compare").addEventListener("click", (e) => { if (spotOpen && !e.target.closest(".spot, .spot-card, .spots-btn")) showSpot(spotOpen); });
    // карточка закрыла соседнюю точку — тап по карточке над точкой открывает ту точку (круг 44: раньше без «×» было не добраться)
    $("#spotCard")?.addEventListener("click", (e) => { const g = e.target.closest("[data-goto]"); if (g) { e.stopPropagation(); /* карточку перерисуем — иначе клик «мимо точки» тут же закрыл бы её */ showSpot(g.dataset.goto); $(`#spotCard [data-goto]`)?.focus({ preventScroll: true }); return; } if (e.target.closest("a, button")) return; const sp = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.matches?.("#spotLayer .spot")); if (sp && sp.dataset.spot !== spotOpen) { e.stopPropagation(); showSpot(sp.dataset.spot); } }); // мимо точки — карточку закрываем
    $("#spotCard").addEventListener("click", (e) => { if (e.target.closest(".sc-x")) { const k = spotOpen; showSpot(k); $(`#spotLayer [data-spot="${k}"]`)?.focus(); } }); // фокус — на точку, а не в никуда
    $("#imgAfter").addEventListener("load", placeSpots);
    addEventListener("resize", () => { placeSpots(); spotFit(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && spotOpen && !document.querySelector("dialog[open]")) { const k = spotOpen, inCard = $("#spotCard").contains(document.activeElement); showSpot(k); if (inCard) $(`#spotLayer [data-spot="${k}"]`)?.focus(); } });
  }
  addEventListener("resize", zoomFit);
  $("#zoomClose").onclick = () => $("#zoom").close();
  $("#zoom").addEventListener("close", () => { markFit(); $("#zoomImg").removeAttribute("src"); $("#zoomImg").style.width = ""; $("#zoomImg").style.height = ""; $("#zoomBox").classList.remove("z2"); $("#zoomHold").classList.remove("on"); });
  // закрываем по подложке, только если и нажали на ней: зажали «Было», отпустили над картинкой — click достаётся dialog
  { let downBg = false; $("#zoom").addEventListener("pointerdown", (e) => { downBg = e.target === $("#zoom"); });
    $("#zoom").onclick = (e) => { if (e.target === $("#zoom") && downBg) $("#zoom").close(); downBg = false; }; }
  { // «держите — было»: пока палец/кнопка нажаты — фото до ремонта
    const h = $("#zoomHold"), on = (v) => {
      const im = $("#zoomImg"); if (!$("#zoom").open || !S.photo) { h.classList.remove("on"); return; }
      // фото «до» меньше картинки «после» (1024 против 1536) — держим размер «после», иначе окно прыгает
      if (v && !h.classList.contains("on")) { const r = im.getBoundingClientRect(); h.dataset.w = im.style.width; if (r.width && r.height) { im.style.width = r.width + "px"; im.style.height = r.height + "px"; } }
      if (!v) { im.style.width = h.dataset.w || ""; im.style.height = ""; }
      im.src = v ? S.photo.url : zoomSrc(); $("#zoomTitle").textContent = v ? t().before : t().after; h.classList.toggle("on", v);
      im.alt = v ? t().aria?.photoBefore || t().before : t().afterAlt(t().styles[S.style]); h.setAttribute("aria-pressed", String(!!v));
    };
    h.addEventListener("pointerdown", (e) => { e.preventDefault(); on(true); });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) h.addEventListener(ev, () => { if (h.classList.contains("on")) on(false); });
    h.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); on(true); } });
    h.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") on(false); });
    h.addEventListener("blur", () => { if (h.classList.contains("on")) on(false); });
    h.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  $("#zoomBox").ondblclick = (e) => zoomToggle(e);
  { let last = 0, lx = 0, ly = 0, multi = false, sx = 0, sy = 0; const box = $("#zoomBox");
    box.addEventListener("touchstart", (e) => { if (e.touches.length > 1) { multi = true; last = 0; } else if (!multi) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
    box.addEventListener("touchend", (e) => {
      const tc = e.changedTouches[0];
      if (multi) { if (!e.touches.length) multi = false; last = 0; return; }
      if (!tc || Math.hypot(tc.clientX - sx, tc.clientY - sy) > 12) { last = 0; return; }
      const n = Date.now();
      if (n - last < 300 && Math.hypot(tc.clientX - lx, tc.clientY - ly) < 40) { e.preventDefault(); zoomToggle(tc); last = 0; }
      else { last = n; lx = tc.clientX; ly = tc.clientY; }
    }); }
  $("#askDraw")?.addEventListener("click", askAct);
  $("#badPic")?.addEventListener("click", () => { const box = $("#badBox"); if (!box) return; box.hidden = !box.hidden; if (!box.hidden) { box.innerHTML = `<p>${t().badAsk}</p>` + Object.entries(t().badWhy).map(([k, v]) => `<button type="button" class="chip-btn" data-why="${k}">${v}</button>`).join(""); box.querySelector("button")?.focus(); } });
  $("#badBox")?.addEventListener("click", (e) => { const w = e.target.closest("[data-why]")?.dataset.why; if (w) badSend(w); });
  $("#retry").onclick = (e) => { if (S.rendering || S.analyzing) return toast(S.analyzing ? t().analyzing : t().rendering); guardTaps(); /* карточка вырастет под пальцем — второй тап не жмёт «Да, нарисовать · спишется» */ render(S.style, true);
    // с клавиатуры: вопрос появился выше кнопки — фокус на «Да, нарисовать», иначе Tab уходил вперёд мимо него (круг 47)
    if (e.detail === 0) setTimeout(() => { const g = $('#askDraw [data-a="go"]'); if (g && !$("#askDraw").hidden) g.focus(); }, 0); };
  $("#styles").onclick = (e) => { const b = e.target.closest("button"); if (b) { track("style"); render(b.dataset.v); } };
  if ($("#cityLineBtn")) $("#cityLineBtn").onclick = () => { const s = $("#citySel"), p = $("#cityPick"); s.focus({ preventScroll: true }); if (p) { p.classList.remove("flash"); void p.offsetWidth; p.classList.add("flash"); } try { s.showPicker?.(); } catch {} }; // r46: город — в шапке
  $("#citySel").onchange = (e) => { S.inp.city = cityId(e.target.value); S.cityPicked = S.cityHand = true; S.cityFrom = null; try { localStorage.setItem(CITY_KEY, S.inp.city); } catch {} if (S.flat.length && (S.flatEdit || (S.photo && S.flat.some((f) => f.id === S.roomId))) && !S.shared) { S.flat.forEach((f) => (f.inp.city = S.inp.city)); saveFlat(); } syncForm(); recalc(); }; // r45 logic №4: отдельное фото (не в квартире) сохранённую квартиру не переносит
  $("#condSeg").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (S.inp.have) { const pk = havePick(); if (pk === "improve" || pk === "cosmetic") S.inp.haveWas = ["bare", "needs_full"].includes(b.dataset.v) ? pk : null; }
    S.inp.condition = b.dataset.v; S.inp.havePick = null; S.condHand = true; // состояние выбрал человек — смена комнаты его не перебивает
    // ушли с предчистовой и вернулись на «голые стены» в той же комнате — снова предчистовая (было +224 000 ₸ за тот же клик)
    if (b.dataset.v !== "bare" && S.inp.whitebox) { S.inp.wbWas = true; delete S.inp.whitebox; }
    else if (b.dataset.v === "bare" && S.inp.wbWas) { S.inp.whitebox = true; delete S.inp.wbWas; }
    // состояние меняет галочки «что делаем», но не выбор материалов: стены, потолок, пол остаются как выбрал человек
    const prev = { ...defaultScope(S.inp), ...(S.inp.scope || {}) };
    S.inp.scope = haveFill({ ...defaultScope(S.inp), wallFinish: prev.wallFinish, ceilingType: prev.ceilingType, floorType: prev.floorType });
    if (S.inp.whitebox) S.inp.scope.screed = false; // предчистовая: стяжка уже есть
    if (hallInFlat()) S.inp.scope.doors = false;
    buildScope(); syncForm(); recalc();
  };
  $("#wallSeg").onclick = (e) => { const b = e.target.closest("button"); if (b) { S.inp.scope = { ...(S.inp.scope || defaultScope(S.inp)), wallFinish: b.dataset.v }; syncForm(); recalc(); } };
  $("#scope").onchange = (e) => { const k = e.target.dataset.k; if (k) { S.inp.scope = { ...(S.inp.scope || defaultScope(S.inp)), [k]: e.target.checked }; if (k === "walls" && !e.target.checked && S.inp.haveDesign?.wall && S.inp.haveDesign.wall !== "auto") { S.inp.haveDesign = { ...S.inp.haveDesign, wall: "auto", wallAdd: false }; renderDesign(); } syncForm(); recalc(); } };
  $("#ceilSeg").onclick = (e) => { const b = e.target.closest("button"); if (b) { S.inp.scope = { ...defaultScope(S.inp), ...(S.inp.scope || {}), ceilingType: b.dataset.v }; syncForm(); recalc(); } };
  $("#check").oninput = (e) => {
    if (e.target.matches("#areaIn")) return fromArea();
    if (e.target.matches("#width,#length,#height")) { if (!e.target.matches("#height")) $("#areaIn").value = ""; if (!S.photo) S.handDims = true; if (S.dimsGuess && !S.shared) $("#checkHint").textContent = t().checkHint; readForm(); recalc(); save(); }
  };
  $("#presets").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    flushSaves();
    if (S.flatEdit) { S.flatEdit = null; S.roomId = null; S.saveId = S.recOff = null; } // вышли из квартиры — это новая смета
    const keep = { ...defaultScope(S.inp), ...(S.inp.scope || {}) };
    S.handDims = false; /* размеры пресета — не рулетка */ Object.assign(S.inp, { room: b.dataset.room, width: +b.dataset.w, length: +b.dataset.l, doors: 1, windows: b.dataset.room === "bathroom" ? 0 : 1 });
    S.inp.scope = haveFill({ ...defaultScope(S.inp), wallFinish: keep.wallFinish, ceilingType: keep.ceilingType, floorType: keep.floorType });
    if (S.inp.whitebox) S.inp.scope.screed = false; // предчистовая: стяжка уже есть, как в «Состоянии» (круг 57)
    $("#areaIn").value = "";
    buildScope(); syncForm(); recalc();
  };
  $("#floorSeg").onclick = (e) => { const b = e.target.closest("button"); if (b) { S.inp.scope = { ...defaultScope(S.inp), ...(S.inp.scope || {}), floorType: b.dataset.v }; syncForm(); recalc(); } };
  $("#laborOnly").onchange = (e) => { S.loByQuote = null; S.inp.laborOnly = e.target.checked; recalc(); };
  $("#reserveSeg").onclick = (e) => { const b = e.target.closest("button"); if (b) { S.inp.reserve = +b.dataset.v; syncForm(); recalc(); } };
  // «6 600,50» → 6601, «4490.5» → 4491, «1.200» и «1 200 ₸» → 1200 (раньше запятая и точка выкидывались: цена в 100 раз больше)
  // берём первое число: «5000-6000» было 50 006 000, «45 000 за 1 шт» — 450 001 (круг 50)
  const ownPrice = (x) => {
    const m = String(x).replace(/[\u00a0\u202f]/g, " ").match(/(\d{1,3}(?:[ .,]\d{3})+(?!\d)|\d+)([.,]\d{1,2}(?!\d))?\s*(тыс|мың|[kк](?![a-zа-яё])|млн)?/i); if (!m) return 0;
    const n = +m[1].replace(/\D/g, "") + (m[2] ? +m[2].replace(",", ".") : 0); return Math.round(n * (!m[3] ? 1 : /млн/i.test(m[3]) ? 1e6 : 1e3)); // «9 тыс», «9,5к» — тысячи
  };
  // своя цена материала: нажали на цену — поле; Enter или уход из поля — применить
  $("#details").addEventListener("click", (e) => {
    const rs = e.target.closest("[data-reset]");
    if (rs) { const p = { ...(S.inp.prices || {}) }; delete p[`${rs.dataset.reset}@${rs.dataset.pt || S.tier}`]; S.inp.prices = p; recalc(); return; }
    if (e.target.closest("#csvEstimate")) return downloadCsv();
    const b = e.target.closest("[data-own]"); if (!b) return;
    const id = b.dataset.own, pt = b.dataset.pt || S.tier, inp = document.createElement("input");
    inp.className = "own-in"; inp.inputMode = "numeric"; inp.value = b.textContent.replace(/\D/g, "");
    inp.setAttribute("aria-label", b.getAttribute("aria-label"));
    const v0 = inp.value, i0 = S.inp;
    b.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const commit = (ok, next) => {
      if (done) return; done = true;
      const v = ownPrice(inp.value);
      // посмотрели и ушли — цена остаётся ценой Kaspi, а не «вашей»; открылась другая смета — не в неё (круг 54)
      if (ok && v > 0 && v < 1e8 && String(v) !== v0 && S.inp === i0) { S.inp.prices = { ...(S.inp.prices || {}), [`${id}@${pt}`]: v }; track("own_price"); recalc(); ownAll(`${id}@${pt}`, v); }
      else recalc();
      // нажали на другую цену или уровень, пока было открыто поле: пересчёт пересобрал смету, и нажатие ушло в пустоту — повторяем его
      if (next && !next.isConnected) { const sel = next.dataset?.own ? `#details [data-own="${CSS.escape(next.dataset.own)}"]` : next.dataset?.tier ? `[data-tier="${CSS.escape(next.dataset.tier)}"]` : next.dataset?.ftier ? `[data-ftier="${CSS.escape(next.dataset.ftier)}"]` : next.dataset?.edit ? `#flatList [data-edit="${CSS.escape(next.dataset.edit)}"]` : next.matches?.("#flatList .rm, .rm") && next.dataset?.id ? `#flatList .rm[data-id="${CSS.escape(next.dataset.id)}"]` : ""; const el = sel && document.querySelector(sel); if (el) { el.click(); return; } }
      if (!next && (inp.matches(":focus") || document.activeElement === document.body)) $(`#details [data-own="${id}"]`)?.focus();
    };
    inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); commit(true); } if (ev.key === "Escape") { ev.preventDefault(); commit(false); } });
    inp.addEventListener("blur", (ev) => commit(true, ev.relatedTarget?.closest?.("[data-own], [data-tier], [data-ftier], [data-edit], .rm[data-id]") || null));
  });
  // таблица цен на главной: Астана / Алматы
  $("#priceTable").addEventListener("click", (e) => { const b = e.target.closest("[data-city]"); if (b && S.prices) { S.ptCity = b.dataset.city; renderDemo(); /* город сметы таблица не меняет: посмотрели цены Алматы — смета остаётся в своём городе (r42) */ $(`#priceTable [data-city="${S.ptCity}"]`)?.focus(); } });
  if ($("#fb2")) { /* старая страница из кэша — карточки ещё нет */ $("#fb2Marks").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; $("#fb2").dataset.mark = b.dataset.v; fb2Set(FB2_DONE, "1"); track(b.dataset.v === "up" ? "fb2_up" : "fb2_down"); $("#fb2Marks").hidden = true; $("#fb2Form").hidden = false; fb2Texts(); $("#fb2Text").focus({ preventScroll: true }); $("#fb2").scrollIntoView({ block: "center", behavior: SM() }); };
  $("#fb2Form").onsubmit = fb2Send; $("#fb2X").onclick = () => fb2Close(); }
  $("#fb").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    track(b.dataset.v === "yes" ? "fb_yes" : "fb_no");
    S.fbDone = true; renderFb();
  };
  $("#restart").onclick = () => {
    const home = S.lang === "kk" && !isLocal() ? "/kk/" : "/";
    if (S.shared) { location.href = home + "?home"; return; } // смотрели чужую/пример — свой расчёт не трогаем
    // картинка ещё рисуется и уже засчитана — расчёт не стираем, уходим на главную с «Вернуться к расчёту» (круг 47б: терялась купленная)
    if (S.photo && (S.rendering || S.resumeKey)) { if (!confirm(t().restartDrawing)) return; if (saveTimer) { clearTimeout(saveTimer); save.run?.(); } location.href = home + "?home"; return; }
    if (!confirm((S.photo ? t().restartConfirm : t().restartConfirmManual) + (prevList.length ? " " + t().restartPrev : ""))) return;
    // начать заново: забываем последний расчёт (квартира остаётся) и возвращаемся на главную
    clearTimeout(saveTimer); S.noSave = true;
    try { localStorage.removeItem(SAVE_KEY); sessionStorage.removeItem(SAVE_KEY); sessionStorage.removeItem(PREV_KEY); } catch {}
    location.href = home;
  };
  // логотип = главная: из сметы (своей, чужой, примера) — на первый экран, расчёт остаётся (кнопка «Вернуться к расчёту»)
  const brand = $("header .brand");
  const brandHref = () => { brand.href = (S.lang === "kk" && !isLocal() ? "/kk/" : "/") + ($("#work").hidden ? "" : "?home"); };
  if (brand) for (const ev of ["pointerdown", "focus", "contextmenu"]) brand.addEventListener(ev, brandHref);
  if (brand) brand.onclick = (e) => {
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // в новой вкладке — как обычная ссылка
    e.preventDefault();
    if ($("#work").hidden) { scrollTo({ top: 0, behavior: SM() }); return; }
    if (saveTimer) { clearTimeout(saveTimer); save.run?.(); }
    location.href = (S.lang === "kk" && !isLocal() ? "/kk/" : "/") + "?home";
  };
  // стрелки в переключателях-«радио», как у обычных радиокнопок
  document.addEventListener("keydown", (e) => {
    const g = e.target.closest?.('[role="radiogroup"]');
    if (!g || !/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
    const bs = [...g.querySelectorAll("button")].filter((b) => !b.disabled && !b.hidden), i = bs.indexOf(e.target.closest("button"));
    if (i < 0) return;
    const n = bs[(i + (/Right|Down/.test(e.key) ? 1 : bs.length - 1)) % bs.length];
    e.preventDefault(); n.focus();
    n.click(); // и стили тоже: по шаблону ARIA стрелка выбирает (круг 41: фокус уходил на «Неоклассика», а aria-checked не менялся). Рисовать без «Да, нарисовать» всё равно не начнём
  });
  // круг 41: в группе-«радио» одна остановка Tab — выбранная кнопка (или первая), остальные доступны стрелками (roving tabindex)
  const rove = () => { rove.q = false; for (const g of document.querySelectorAll('[role="radiogroup"]')) { const bs = [...g.querySelectorAll('[role="radio"]')]; if (!bs.length) continue; const ok = bs.filter((b) => !b.disabled), on = ok.find((b) => b.getAttribute("aria-checked") === "true") || ok[0]; for (const b of bs) { const ti = b === on ? 0 : -1; if (b.tabIndex !== ti) b.tabIndex = ti; } } };
  new MutationObserver(() => { if (!rove.q) { rove.q = true; queueMicrotask(rove); } }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-checked", "disabled"] });
  rove();
  try { const q = sessionStorage.getItem("remont:qt"); if (q && !$("#quoteIn").value) $("#quoteIn").value = q.slice(0, 2000); } catch {} // цена бригады переживает F5, как и вставленная смета (круг 71)
  $("#quoteIn").addEventListener("input", () => { try { sessionStorage.setItem("remont:qt", $("#quoteIn").value.slice(0, 2000)); sessionStorage.setItem("remont:qtH", location.hash); } catch {} });
  $("#quote").onsubmit = (e) => { e.preventDefault(); checkQuote(true); };
  if ($("#ql") && $("#qlEx")) {
  $("#ql").onsubmit = (e) => { e.preventDefault(); checkQuoteLines(true); };
  // вставленная смета переживает выгрузку вкладки (ушёл в WhatsApp за остальными строками) — только в этой вкладке
  try { const q = sessionStorage.getItem("remont:ql"); if (q && !$("#qlIn").value) $("#qlIn").value = q; } catch {}
  $("#qlIn").addEventListener("input", () => { try { sessionStorage.setItem("remont:ql", $("#qlIn").value.slice(0, 20000)); } catch {} });
  $("#qlEx").onclick = () => { const was = $("#qlIn").value; $("#qlIn").value = t().qlExample; checkQuoteLines(true);
    if (was.trim() && was !== t().qlExample) toast(t().qlExSaid, { label: t().undo, ms: 12000, fn: () => { $("#qlIn").value = was; checkQuoteLines(true); } }); // своя смета пропадала без «Вернуть» (круг 64)
    $("#qlOut").scrollIntoView({ behavior: SM(), block: "nearest" }); };
  }
  if ($("#bud")) {
    try { const b = localStorage.getItem(BUD_KEY); if (b) { $("#budIn").value = b; if (S.results) renderBud(); } } catch {} // r44: смета уже восстановлена (F5) — ответ сразу
    $("#bud").onsubmit = (e) => {
      e.preventDefault(); renderBud(true);
      const v = $("#budIn").value.trim();
      try { if (v) localStorage.setItem(BUD_KEY, v); else localStorage.removeItem(BUD_KEY); } catch {}
      if (parseSum(v) >= 10000) track("budget_set");
    };
    $("#budOut").onclick = (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.budTier) { S.tier = b.dataset.budTier; recalc(); }
      else if (b.dataset.budApply != null) {
        const on = b.dataset.budApply.split(",").filter(Boolean), none = Object.fromEntries(SCOPES.map((k) => [k, false]));
        S.inp.scope = { ...defaultScope(S.inp), ...(S.inp.scope || {}), ...none, ...Object.fromEntries(on.map((k) => [k, true])) };
        S.tier = "econ"; buildScope(); syncForm(); recalc();
      }
      track("budget_apply");
      $("#budIn").focus({ preventScroll: true });
    };
  }
  // ушли из поля — показываем значение, по которому реально считали (0,5 м → 1 м)
  $("#check").addEventListener("focusout", (e) => {
    if (e.target.matches("#width,#length,#height")) {
      const raw = String(e.target.value).trim(), v = dimNum(raw), k = e.target.id;
      syncForm();
      if (raw && (!Number.isFinite(v) || Math.abs(v - S.inp[k]) > 0.001)) toast(t().dimFixed(t()[k].replace(/,\s*м$/, ""), dn(S.inp[k])));
    }
    // площадь вне 2–150 м² (санузел — от 1) раньше молча игнорировалась — подтягиваем к границе, чтобы смета пересчиталась
    if (e.target.matches("#areaIn")) {
      const a = num1(e.target.value);
      if (Number.isFinite(a) && !(a >= areaMin() && a <= 150)) { e.target.value = dn(Math.min(150, Math.max(areaMin(), a))); fromArea(); }
      else if (!Number.isFinite(a)) e.target.value = ""; // «abc» не оставляем: в поле видна подсказка с площадью, по которой считаем
    }
  });
  $("#check").onsubmit = (e) => e.preventDefault();
  $("#areaIn")?.closest("details")?.addEventListener("toggle", (e) => { if (e.target.open) $("#areaIn").focus({ preventScroll: true }); });
  $("#room").onchange = () => {
    const prev = S.inp.room; readForm(); S.roomOk = true; // комнату назвал человек — карточке «Нарисую так» больше не нужно её спрашивать
    if (prev !== S.inp.room) {
      // галочку не трогали (совпадает с умолчанием прошлой комнаты) — берём умолчание новой; иначе сумма зависела от того, через какие комнаты прошли
      const was = defaultScope({ ...S.inp, room: prev }), now = defaultScope(S.inp), sc = { ...now, ...(S.inp.scope || {}) };
      for (const k of SCOPES) if (sc[k] === was[k]) sc[k] = now[k];
      sc.apron = now.apron;
      // квартира: проёмы прихожей — двери комнат (как при смене состояния); ушли из прихожей — двери снова по умолчанию
      const inFlat = hallInFlat("hallway"); // и квартира из фото (круг 48)
      if (inFlat && S.inp.room === "hallway") sc.doors = false;
      else if (inFlat && prev === "hallway" && !sc.doors) sc.doors = now.doors;
      S.inp.scope = haveFill(sc);
      // r44 №7, №15: оценка по фото та же, а части другие (фартук на 2 — только у кухни): состояние и «только слабые места» — по частям новой комнаты, если состояние не выбирали руками
      if (S.photo && S.grade && !S.condHand && !S.manual && !S.notRoom && S.inp.condition !== "bare") {
        const fit = Object.fromEntries(Object.entries(S.grade).filter(([k]) => (k !== "apron" || S.inp.room === "kitchen") && (k !== "plumbing" || ["bathroom", "kitchen"].includes(S.inp.room))));
        const c2 = gradeCond(fit, S.inp.condition);
        if (c2 !== S.inp.condition) { S.inp.condition = c2; S.inp.scope = haveFill(defaultScope(S.inp)); }
        const w = gradeWeak(); if (w.length && ["good", "needs_cosmetic"].includes(S.inp.condition)) S.inp.scope = weakScope(w);
        if (gradeTop()) for (const k of SCOPES) S.inp.scope[k] = false;
      }
      buildScope();
    }
    syncForm(); recalc(); save();
    // сменили тип комнаты — нужна картинка с другой мебелью (у каждой комнаты свои)
    if (prev !== S.inp.room && S.photo) {
      if (S.renders[renderKey()]) { dropToast(); render(S.style); } // для этой комнаты уже нарисовано — показываем бесплатно
      else if (drawingNow()) { singleView(); dropToast(); S.pending = null; busy("rendering"); }
      else { S.pending = null; singleView(); render(S.style); }
    }
  };
  for (const st of document.querySelectorAll(".stepper")) st.onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const id = st.dataset.id, min = id === "doors" ? 1 : 0;
    const nv = Math.max(min, Math.min(6, S.inp[id] + +b.dataset.d));
    // окна (~1,4 м) и двери (~0,9 м) не шире стен: в санузле 1×1 пять дверей не встанут
    const o = { ...S.inp, [id]: nv }, perim = 2 * ((+o.width || 0) + (+o.length || 0));
    if (+b.dataset.d > 0 && perim > 0 && o.windows * 1.4 + o.doors * 0.9 > Math.max(perim * 0.8, 2.3)) { toast(t().noWallRoom); return; }
    S.inp[id] = nv;
    syncForm(); recalc(); liveSay(`${t()[id]}: ${nv}`);
  };
  $("#boxTotal")?.addEventListener("click", () => (inFlat() ? $("#flat") : $("#budget"))?.scrollIntoView({ behavior: SM(), block: "start" }));
  $("#flatTotal").onclick = (e) => { const b = e.target.closest("[data-ftier]"); if (b && b.dataset.ftier !== S.tier) { S.tier = b.dataset.ftier; renderBudget(); refreshSpotCard(); autoSave(); save(); syncOwnHash(); $(`#flatTotal [data-ftier="${S.tier}"]`)?.focus(); } };
  $("#tiers").onclick = (e) => { const b = e.target.closest(".tier"); if (b) { S.tier = b.dataset.tier; renderBudget(); refreshSpotCard(); autoSave(); save(); syncOwnHash(); $(`#tiers [data-tier="${S.tier}"]`)?.focus(); } };
  $("#sendEstimate").onclick = sendEstimate;
  $("#askBtn").onclick = askAdvice;
  $("#inviteBtn").onclick = invite;
  $("#restoreForm").onsubmit = restoreSend;
  if ($("#restoreOpen")) $("#restoreOpen").onclick = () => { S.payFromAsk = false; openPay("more"); $("#restoreBox").open = true; }; // новый телефон: пока есть бесплатная, «Купить» скрыта — восстановить было негде (круг 71)
  $("#restoreBox").addEventListener("toggle", (e) => { if (e.target.open) requestAnimationFrame(() => $("#restoreForm").scrollIntoView({ block: "nearest", behavior: SM() })); }); // форма раскрывалась ниже края окна (круг 53)
  $("#inviteLink").onclick = invite;
  $("#askVote").onclick = (e) => {
    const b = e.target.closest("[data-vote]"); if (!b || !S.results) return;
    const L = t(), tr = b.dataset.vote;
    S.voted = tr; try { sessionStorage.setItem("remont:vt", (S.flatAsk && S.flat[0] ? "f" + S.flat[0].id : location.hash) + "|" + tr); } catch {} S.tier = tr; renderBudget(); autoSave(); save(); $(`#askVote [data-vote="${tr}"]`)?.focus();
    track("ask_vote");
    shareText(L.askReply(L.tiers[tr].toLowerCase(), siteOrigin() + (S.lang === "kk" ? "/kk/" : "/"))); // без суммы: получатель мог поменять размеры под себя
  };
  $("#printEstimate").onclick = printEstimate;
  $("#toggleDetails").onclick = () => {
    const d = $("#details"); d.hidden = !d.hidden;
    $("#toggleDetails").textContent = d.hidden ? t().showDetails : t().hideDetails;
    if (!d.hidden) renderDetails();
  };
  $("#shareBtn").onclick = share;
  if ($("#videoBtn")) $("#videoBtn").onclick = makeVideo;
  $("#leadBtn").onclick = () => {
    const sb = brandContact();
    if (sb) { track("brand_contact"); if (S.results) waEstimate(sb.to); else window.open(sb.href, "_blank", "noopener"); return; }
    // сети бригад нет — не собираем заявки, а помогаем отправить смету своему мастеру
    waEstimate();
  };
  $("#noPhotoBtn").onclick = () => { if (!keepLast()) return; startManual(); focusHead(); };
  // r46: блок «Чем лучше ChatGPT» и кнопка «Проверить ответ ChatGPT» убраны с главной; сверка сметы по строчкам — в «Ещё» → «Проверить смету мастера»
  // старая страница из кэша сервис-воркера с новым app.js: этих блоков нет — привязки пропускаем, а не валим всё приложение
  if ($("#have") && $("#viewSeg") && $("#haveImpBtn") && $("#haveDesign")) {
  if ($("#gradeBtn")) $("#gradeBtn").onclick = () => { S.gradeFocus = true; track("grade_btn"); $("#file").click(); };
  if ($("#gradeGo")) $("#gradeGo").onclick = () => {
    const w = gradeWeak(); if (!w.length) return;
    // хорошая комната со слабыми местами — режим «ремонт есть», иначе смета «с нуля» по слабым местам
    // вердикт «капитальный не нужен» (нет частей на 1–2) — и смета «освежить», а не «старый ремонт» со штукатуркой (круг 48)
    { const c = gradeGoCond(); if (c !== S.inp.condition) { S.inp.condition = c; S.inp.havePick = null; } }
    S.inp.scope = weakScope(w);
    buildScope(); syncForm(); recalc(); track("grade_go");
    if (S.photo && S.inp.have && S.inp.haveView !== "improve") setView("improve");
    toast(t().gradeDone);
    const gv = $("#gradeVerdict"); gv.tabIndex = -1; gv.focus({ preventScroll: true });
  };
  $("#haveImpBtn").onclick = () => { S.haveIntent = Date.now(); S.haveTab = "improve"; $("#file").click(); };
  $("#haveCmpBtn").onclick = () => {
    if (!keepLast()) return;
    S.inp = { ...S.inp, have: true, haveView: "improve", haveDesign: null, condition: "good", scope: null, prices: S.inp.prices };
    S.inp.scope = defaultScope(S.inp); S.haveTab = "compare"; S.flatEdit = null; S.roomId = null;
    startManual(); track("have_compare");
    const go = (n) => { const h = $("#have"); if (h && !h.hidden) { h.scrollIntoView({ block: "start" }); $("#haveTabCmp")?.focus({ preventScroll: true }); } else if (n < 60) setTimeout(() => go(n + 1), 100); };
    requestAnimationFrame(() => go(0));
  };
  $("#haveOff").onclick = () => { setHave(false); openCheck(); $("#condSeg button[aria-checked=true]")?.focus(); };
  $("#haveOnLink").onclick = () => { setHave(true); $("#have")?.scrollIntoView({ behavior: SM(), block: "start" }); $(S.haveTab === "compare" ? "#haveTabCmp" : "#haveTabImp")?.focus({ preventScroll: true }); };
  $("#have").querySelector(".have-tabs").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    S.haveTab = b.dataset.v; renderHave(); if (S.haveTab === "compare") track("have_compare");
  };
  // вкладки стрелками (как у role=tablist принято)
  $("#have").querySelector(".have-tabs").onkeydown = (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    S.haveTab = e.key === "Home" ? "improve" : e.key === "End" ? "compare" : S.haveTab === "compare" ? "improve" : "compare"; renderHave();
    $(S.haveTab === "compare" ? "#haveTabCmp" : "#haveTabImp").focus();
  };
  $("#haveList").onchange = (e) => {
    const k = e.target.dataset.hk; if (!k) return;
    S.inp.scope = { ...(S.inp.scope || defaultScope(S.inp)), [k]: e.target.checked };
    if (k === "walls" && !e.target.checked && S.inp.haveDesign?.wall && S.inp.haveDesign.wall !== "auto") { S.inp.haveDesign = { ...S.inp.haveDesign, wall: "auto", wallAdd: false }; renderDesign(); } // стены не трогаем — и цвет на картинке не рисуем
    buildScope(); syncForm(); recalc();
    $(`#haveList input[data-hk="${k}"]`)?.focus();
    if (!S.haveImpTracked) { S.haveImpTracked = true; track("have_improve"); }
  };
  $("#haveBackBtn").onclick = () => {
    applyVariant(S.inp.haveWas === "cosmetic" ? "cosmetic" : "improve");
    buildScope(); syncForm(); recalc(); track("have_pick");
    if (S.photo) setView("improve");
    $("#haveList input")?.focus();
  };
  $("#haveVars").onclick = (e) => {
    const b = e.target.closest("button[data-pick]"); if (!b) return;
    applyVariant(b.dataset.pick);
    buildScope(); syncForm(); recalc(); track("have_pick");
    if (S.photo) setView(b.dataset.pick === "full" ? "full" : "improve");
    const c = $("#haveVars .have-var.cur .hv-cur");
    if (c) { c.scrollIntoView({ block: "nearest" }); c.focus({ preventScroll: true }); } // кнопка заменена подписью — фокус на неё
  };
  $("#haveQuote").onclick = () => {
    const d = $("#quoteIn")?.closest("details"); if (!d) return;
    $("#moreBox").open = true; d.open = true;
    d.scrollIntoView({ behavior: SM(), block: "center" }); $("#quoteIn").focus({ preventScroll: true });
  };
  $("#haveDesign").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "hdGo") {
      // карточка «Нарисую так — всё верно?» видна — рисуем через неё (одно подтверждение, как везде)
      const ask = $("#askDraw"); if (ask && !ask.hidden) { track("have_design_ask"); renderAsk(); ask.scrollIntoView({ behavior: SM(), block: "center" }); ask.querySelector("[data-a=go]")?.focus({ preventScroll: true }); return; }
      track("have_design"); render(S.style); renderDesign(); $("#compare").scrollIntoView({ behavior: SM(), block: "center" });
      if (b.hidden) $('#hdLight [aria-checked="true"]')?.focus({ preventScroll: true });
      return;
    }
    const keep = b.dataset.wall ? `[data-wall="${b.dataset.wall}"]` : b.dataset.add ? `[data-add="${b.dataset.add}"]` : b.dataset.light ? `[data-light="${b.dataset.light}"]` : "";
    if (!keep) return;
    setDesign({ wall: b.dataset.wall, add: b.dataset.add, light: b.dataset.light });
    $("#haveDesign " + keep)?.focus(); // список перерисован — фокус остаётся на нажатой кнопке
  };
  $("#viewSeg").onclick = (e) => {
    const b = e.target.closest("button"); if (!b || b.getAttribute("aria-checked") === "true") return;
    const v = b.dataset.v, pk = havePick();
    // смета идёт за картинкой: на «С нуля» нарисован полный ремонт — и считаем полный (17.12: картинка новой кухни шла со сметой «покрасить стены»)
    const sw = v === "full" ? pk !== "full" && pk !== null : pk === "full";
    if (sw) { applyVariant(v === "full" ? "full" : S.inp.haveWas === "cosmetic" ? "cosmetic" : "improve"); buildScope(); syncForm(); recalc(); }
    setView(v); track("have_view");
    if (sw) { const s = t().viewEst[v === "full" ? "full" : "improve"]; toast(curRender() ? s : s.replace(/, [^,]*$/, "")); }
    $(`#viewSeg [data-v="${v}"]`)?.focus(); // кнопки перерисованы — фокус не теряем
  };
  } // конец блока «ремонт есть»
  $("#savesList").onclick = onSavesClick;
  $("#savesHeroList").onclick = onSavesClick;
  $("#flatQuick").onclick = (e) => { const b = e.target.closest("button[data-k]"); if (b) startFlat(+b.dataset.k); };
  if ($("#zhkBtn") && $("#zhkPick")) {
  $("#zhkBtn").onclick = async () => {
    const box = $("#zhkPick"), open = box.hidden;
    box.hidden = !open; $("#zhkBtn").setAttribute("aria-expanded", String(open));
    if (!open) return;
    try { await loadZhk(); renderZhkPick(); $("#zhkSel").focus(); } catch { box.hidden = true; $("#zhkBtn").setAttribute("aria-expanded", "false"); toast(t().zhkRetry); }
  };
  $("#zhkSel").onchange = () => renderZhkInfo();
  $("#zhkK").onclick = (e) => { const b = e.target.closest("button[data-k]"); const sl = $("#zhkSel").value; if (b && sl) startZhk(sl, +b.dataset.k); };
  }
  $("#planList").addEventListener("click", (e) => { const d = e.target.closest?.(".pl-chk > summary")?.parentElement; if (d && !d.open) track("plan_check"); });
  if ($("#shopLook") && $("#lookList")) {
  $("#shopLook").addEventListener("toggle", () => { if ($("#shopLook").open) track("shop_look"); });
  $("#lookList").addEventListener("click", (e) => { if (e.target.closest("a[data-look]")) track("shop_look_go"); });
  }
  $("#buyBtn").onclick = () => { S.payFromAsk = false; openPay("more"); }; // окно не из карточки — после закрытия фокус вернётся сюда, а не на «Да, нарисовать»
  if ($("#remindBtn")) $("#remindBtn").onclick = remind;
  $("#brandForm").onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target), L = t();
    const name = cleanName(fd.get("name"));
    if (!name) { $("#brandNow").className = "field-err"; $("#brandNow").dataset.err = "brandNeedName"; $("#brandNow").textContent = L.brandNeedName; return; }
    const rawPhone = String(fd.get("phone") || "").trim(), phone = normPhone(rawPhone) || "";
    if (rawPhone && !phone) { $("#brandNow").className = "field-err"; $("#brandNow").dataset.err = "phoneErr"; $("#brandNow").textContent = L.phoneErr; return; }
    S.brand = { name, phone };
    try { localStorage.setItem(BRAND_KEY, lsJSON(S.brand)); } catch {}
    track("brand_on"); renderBrand(); if (S.results) renderBudget();
    if (foreignName(name) !== name.replace(/\s{2,}/g, " ")) toast(L.brandUrl(foreignName(name)), { ms: 12000 }); // клиент адрес сайта в имени не увидит — говорим сразу (круг 50)
  };
  if ($("#mlCopy")) {
    $("#mlOut").addEventListener("focus", () => $("#mlOut").select());
    $("#mlCopy").onclick = async () => {
      const link = masterLink(); if (!link) return;
      try { await navigator.clipboard.writeText(link); } catch { $("#mlOut").focus(); $("#mlOut").select(); try { document.execCommand("copy"); } catch {} }
      track("master_link"); toast(t().mlCopied);
    };
    if ($("#mlQrSave")) $("#mlQrSave").onclick = saveMlQr;
    $("#mlShare").onclick = async () => {
      const link = masterLink(); if (!link) return;
      const text = t().mlShareText(S.brand.name, link);
      track("master_link");
      if (navigator.share) { try { await navigator.share({ text }); } catch {} return; }
      openWa("https://wa.me/?text=" + encodeURIComponent(text));
    };
  }
  $("#brandOff").onclick = () => { S.brand = null; try { localStorage.removeItem(BRAND_KEY); } catch {} renderBrand(); if (S.results) renderBudget(); };
  $("#payClose").onclick = () => $("#pay").close();
  if ($("#fbk")) { // r46: отзыв; старая страница из кэша без окна — пропускаем
    document.addEventListener("click", (e) => { if (e.target.closest?.(".fbk-link")) openFeedback(); });
    $("#fbkClose").onclick = () => $("#fbk").close();
    $("#fbkForm").addEventListener("submit", sendFeedback);
    $("#fbkText").addEventListener("input", () => { $("#fbkErr").hidden = true; });
    $("#fbk").addEventListener("click", (e) => { const d = $("#fbk"); if (e.target !== d || !e.isTrusted) return; const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); });
  }
  // тап мимо окна (по затемнению) — закрыть, как крестик и Escape (круг 44)
  $("#pay").addEventListener("click", (e) => { const d = $("#pay"); if (e.target !== d || !e.isTrusted) return; const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); });
  $("#packs").onclick = (e) => { const b = e.target.closest("[data-pack]"); if (b) pickPack(b.dataset.pack); };
  if ($("#payStub")) $("#payStub").onclick = payGo;
  // контакт поменяли после счёта — счёт был на прежний: прячем ссылку, «Оплатить» создаст новый
  if ($("#payMail")) { $("#payMail").addEventListener("input", () => { payMailErr(false); if (S.payIntent && S.payIntent.contact !== payContact() && !$("#payStep").contains(document.activeElement)) { S.payIntent = null; $("#payStep").hidden = true; $("#payStep").innerHTML = ""; payStubRender(); } });
    $("#payMail").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if ($("#payStep").hidden) payGo(); else $("#payCard")?.focus(); } }); }
  $("#dockLead").onclick = () => { if (performance.now() < (S.dockLock || 0)) return; /* «Нарисовать» сменилось на «WhatsApp мастеру» под пальцем — второй тап в течение секунды не открывает WhatsApp */ const go = dockAsking() && $('#askDraw [data-a="go"]'); if (go) { S.dockLock = performance.now() + 1000; go.click(); $(".visual")?.scrollIntoView({ behavior: SM(), block: "start" }); return; } $("#leadBtn").click(); };
  $("#dockSum").onclick = () => (inFlat() ? $("#flat") : $("#budget")).scrollIntoView({ behavior: SM(), block: "start" });
}

bind();
bindPlan();
// медленный интернет: главную видно раньше, чем готовы кнопки, — нажатие и выбранный город не пропадают (круг 54)
setTimeout(() => { const q = window.__early; window.__early = null; if (!q || Date.now() - q.at > 30000) return; if (q.sel?.isConnected && q.sel.value !== q.val) q.sel.value = q.val; if (q.sel?.isConnected) q.sel.dispatchEvent(new Event("change", { bubbles: true })); if (q.btn?.isConnected && !q.btn.disabled && q.btn.offsetParent) q.btn.click(); }, 0);
watchActions();
demoSlider();
applyLang();
renderBrand(); // мастер из прошлого захода: форма заполнена, «Ещё» раскрыто
if (S.viaNew) track("master_open");
{
  // вернулись с платёжной страницы Freedom Pay
  const q = new URLSearchParams(location.search).get("paid");
  // код устройства в адресе возврата не передаём и по ссылке на другой код не переключаем: чужая ссылка увела бы покупки.
  // Открыли возврат в другом браузере — картинки на том, где платили; перенос — через поддержку по коду (оферта 4.2)
  if (q === "1" || q === "0") {
    history.replaceState(null, "", location.pathname + location.hash);
    // отказ — говорим и вкладке, где нажимали «Оплатить картой»: она перестаёт писать «ждём подтверждение» (r41 pay №5)
    if (q === "0") try { localStorage.setItem("remont:payFail", String(Date.now())); localStorage.setItem("remont:payFresh", String(Date.now())); /* r42 №4: следующий счёт — новый */ } catch {}
    // тост — после восстановления комнаты: setPhoto гасил его через 0,25 с (r41 pay №5); при успехе — где искать чек
    setTimeout(async () => { try { await S.restoreP; } catch {} toast(q === "1" ? (S.photo ? t().payReturnOkHere : t().payReturnOk) + " " + t().payCheck : t().payReturnFail, { ms: q === "1" ? 14000 : 10000 }); }, 300);
    if (q === "1") {
      // подтверждение от Freedom Pay обычно приходит за секунды, но бывает и позже (их повтор — через 15 мин).
      // Ждём 2 минуты; не дождались — говорим, что картинки придут сами, и даём код устройства для связи
      // баланс до оплаты — запомнили при нажатии «Оплатить картой» (страница оплаты вернёт в новую вкладку)
      let k = 0, start = null, pays0;
      try { const p = JSON.parse(localStorage.getItem("remont:payStart") || "null"); if (p && Date.now() - p.at < 3 * 3600e3) { start = +p.n || 0; pays0 = p.pays; } } catch {}
      const pick = (d) => { const n = paidN(d); try { localStorage.removeItem("remont:payStart"); } catch {} return n; };
      if (start == null) refreshCredits(); // платили не в этом браузере — ждать нечего
      else {
        const tick = async () => {
          await refreshCredits();
          const now = S.credit?.credits;
          if (Number.isFinite(now) && now > start && paidNew(pays0) === false) start = now; // вырос не от оплаты (круг 50)
          else if (Number.isFinite(now) && (now > start || paidNew(pays0) === true)) { clearTimeout(iv); const n = pick(Math.max(1, now - start));
            // r42 №7: фото то же, что при оплате, — кнопка «Нарисовать…» / «Нарисовать ещё вариант» и здесь (wantToast)
            let w = null; try { w = JSON.parse(localStorage.getItem("remont:payWant") || "null"); localStorage.removeItem("remont:payWant"); } catch {}
            if (w && Date.now() - w.at < 3 * 3600e3 && S.photo && S.photoSig && w.sig === S.photoSig && t().styles[w.style]) S.payWant = { style: w.style, gen: S.gen, again: !!w.again, key: w.key };
            wantToast(($("#pay").open ? t().payAutoOk(n) : S.photo ? t().payAutoOkHere(n) : t().payAutoOkTab(n)) + " " + t().payCheck, t().payAutoOkBtn(n) + " " + t().payCheck); return; } // во вкладке возврата окна нет — «закройте окно» путало
          if (++k === 30) toast(t().payLate(), { ms: 60000 });
          if (k < 150) iv = setTimeout(tick, k < 30 ? 4000 : 30000);
        };
        let iv = setTimeout(tick, 4000);
      }
    }
  }
}
// откуда пришли: своя метка (?s=ig, ?s=qr…) или тип сайта, с которого перешли; ничего личного — только корзина
// сколько начислили: размер купленного пакета (если знаем), а не разница баланса — её съедает трата в другой вкладке
// после оплаты: стиль, на котором открылось окно оплаты, — кнопкой в тосте
// btnMsg — текст, когда в тосте есть кнопка «Нарисовать…» (без «Выберите стиль», r42 №9)
function wantToast(msg, btnMsg = msg) {
  const w = S.payWant; S.payWant = null;
  if (w && w.gen === S.gen && S.photo && !S.renders[renderKey(w.style)]) toast(btnMsg, { label: t().payWantBtn(t().styles[w.style] || w.style), ms: 20000, fn: () => { S.style = w.style; syncForm(); render(w.style, false, undefined, true); } });
  // платили из «Ещё вариант» — кнопка сразу рисует новый вариант того же (r41 pay №12)
  else if (w && w.again && w.gen === S.gen && S.photo && w.key === renderKey(w.style) && S.renders[w.key]) toast(btnMsg, { label: t().payWantAgain, ms: 20000, fn: () => { if (w.key !== renderKey(w.style) || S.rendering) return; S.style = w.style; syncForm(); render(w.style, true, undefined, true); } });
  else toast(msg, { ms: 14000 });
}
// сколько начислили: по фактической прибавке, сверяя с пакетами, на которые нажимали (r41 pay №6: открыл 3 и 10, оплатил 3 — писало «10»).
// Прибавка совпала с пакетом — он; больше всех пакетов — прибавка (оплатили два); меньше — ближайший пакет не меньше неё (часть потратили в другой вкладке)
// пришла ли новая оплата с тех пор: счётчик оплат сервера; старый сервер его не присылал — судим по балансу, как раньше
function paidNew(was) { const p = S.credit?.pays; return Number.isFinite(was) && Number.isFinite(p) ? p > was : null; }
function paidN(d) {
  let p = null; try { p = JSON.parse(localStorage.getItem("remont:payStart") || "null"); } catch {}
  const pks = [...new Set([...(Array.isArray(p?.pks) ? p.pks : []), p?.pk].map(Number).filter((x) => x > 0))].sort((a, b) => a - b);
  if (!pks.length || pks.includes(d) || d > pks[pks.length - 1]) return d;
  return pks.find((x) => x >= d) ?? d;
}
function trafficSrc() {
  try {
    const q = new URLSearchParams(location.search), utm = String(q.get("utm_source") || "").toLowerCase();
    // utm_source=chatgpt.com, instagram, google… — это источник, а не своя метка
    const KNOWN = { chatgpt: /chatgpt|openai/, google: /^google/, yandex: /^(yandex|ya\.ru)/, instagram: /^(instagram|ig$)/, tiktok: /^tiktok/, facebook: /^(facebook|fb$)/, telegram: /^(telegram|t\.me)/, whatsapp: /^whatsapp/, vk: /^vk/, youtube: /^(youtube|youtu\.be)/ };
    if (!q.get("s") && utm) for (const [k, re] of Object.entries(KNOWN)) if (re.test(utm)) return k;
    const tag = String(q.get("s") || utm).toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 16);
    if (tag) return "t_" + tag;
    if (!document.referrer) return "direct";
    const u = new URL(document.referrer);
    if (u.protocol === "android-app:") { // открыли ссылку из приложения на Android: android-app://пакет
      const A = [["telegram", /telegram/], ["whatsapp", /whatsapp/], ["instagram", /instagram/], ["tiktok", /musically|tiktok|trill/], ["facebook", /facebook|katana|orca/], ["vk", /vkontakte|\.vk\./], ["youtube", /youtube/], ["2gis", /dublgis|2gis/], ["kaspi", /kaspi/], ["krisha", /krisha/], ["google", /googlequicksearchbox/], ["yandex", /yandex/]];
      for (const [k, re] of A) if (re.test(u.hostname)) return k;
      return "other";
    }
    const h = u.hostname.replace(/^www\./, "");
    if (h === location.hostname || h === SITE) return "site";
    const R = [["google", /(^|\.)google\.[a-z.]{2,6}$/], ["yandex", /(^|\.)(yandex|ya)\.[a-z.]{2,6}$/], ["bing", /(^|\.)bing\.com$/], ["instagram", /(^|\.)instagram\.com$/], ["tiktok", /(^|\.)tiktok\.com$/], ["facebook", /(^|\.)(facebook|fb)\.com$/], ["telegram", /(^|\.)(t\.me|telegram\.(org|me))$/], ["whatsapp", /(^|\.)whatsapp\.(com|net)$/], ["vk", /(^|\.)vk\.(com|ru)$/], ["youtube", /(^|\.)(youtube\.com|youtu\.be)$/], ["2gis", /(^|\.)2gis\.[a-z]{2,3}$/], ["kaspi", /(^|\.)kaspi\.kz$/], ["krisha", /(^|\.)krisha\.kz$/], ["mail", /(^|\.)mail\.ru$/], ["chatgpt", /(^|\.)(chatgpt\.com|openai\.com)$/]];
    for (const [k, re] of R) if (re.test(h)) return k;
    return "other";
  } catch { return "other"; }
}
{ let s = trafficSrc(); const K = "remont:src"; try { const was = sessionStorage.getItem(K); if (was && (s === "direct" || s === "site" || s === "other")) SRC0 = was; else { SRC0 = s; sessionStorage.setItem(K, s); } } catch { SRC0 = s; }
  let again = false; try { again = performance.getEntriesByType("navigation")[0]?.type === "reload"; } catch {} // перезагрузка — тот же человек, а не новый заход
  if (!again) beacon({ e: "open", src: s }); }
refreshCredits(); // бесплатная картинка дня — видна ещё до фото (только чтение)
S.flat = loadFlat();
window.addEventListener("storage", (e) => {
  try {
    if (e.key === FLAT_KEY) {
      flushSaves(); // своё дописываем, пока квартира ещё наша
      S.flat = loadFlat(); if (S.flatEdit && !S.flat.some((f) => f.id === S.flatEdit)) S.flatEdit = null;
      if (S.roomId && !S.flat.some((f) => f.id === S.roomId)) { S.roomId = S.flatSync = null; S.saveId = S.recOff = null; } // в другой вкладке открыли другую квартиру: запись нашей не перезаписываем одной комнатой (круг 49)
      const f = S.flatEdit && !S.photo && S.flat.find((x) => x.id === S.flatEdit);
      if (f && JSON.stringify(cleanInp(f.inp)) !== JSON.stringify(cleanInp(S.inp))) { S.inp = JSON.parse(JSON.stringify(f.inp)); buildScope(); syncForm(); recalc(); }
      else { renderFlat(); renderBudget(); }
    }
    else if (e.key === BOUGHT_KEY || e.key === DONE_KEY) {
      const b = JSON.parse(e.newValue || "{}"); if (!b || typeof b !== "object" || Array.isArray(b)) return;
      if (e.key === BOUGHT_KEY) bought = b; else done = b;
      if ($("#planBox")?.open) renderPlan();
    } else if (e.key === SAVES_KEY || e.key === GONE_KEY) {
      // открытую здесь смету удалили в другой вкладке — эта её сама не возвращает; там нажали «Вернуть» — снова та же запись (круг 59)
      const has = (id) => loadSaves().some((x) => x.id === id);
      if (S.saveId && goneId(S.saveId) && !has(S.saveId)) { clearTimeout(savesTimer); savesTimer = 0; S.goneWas = S.saveId; S.saveId = null; S.recOff = recKey(); save(); planAgain(); }
      else if (!S.saveId && S.recOff && S.goneWas && has(S.goneWas)) { S.saveId = S.goneWas; S.recOff = null; save(); planAgain(); }
      else if (S.saveId && S.saveId === S.recNew && S.goneWas && S.goneWas !== S.saveId) { // здесь уже отмечали план под новым номером, а там нажали «Вернуть» — это одна смета, а не две
        const w = loadSaves().find((x) => x.id === S.goneWas), ids = (a) => a.map((f) => f.id).join();
        if (w && (w.flat ? S.flat.length > 1 && ids(w.flat) === ids(S.flat) : rawKey(w.inp) === rawKey(S.inp))) { const was = S.saveId; clearTimeout(savesTimer); savesTimer = 0; S.saveId = w.id; S.recNew = null; marksBack(was, w.id); storeSaves(loadSaves().filter((x) => x.id !== was)); save(); planAgain(); }
      }
      renderSaves();
    }
    else if (e.key === SAVE_KEY) { extSave = JSON.parse(e.newValue || "null"); pullSave(); }
  } catch {}
});
// r45 logic №9: тот же расчёт открыт во второй вкладке — её правки подтягиваем (сразу или когда вкладку открыли),
// иначе на экране своё, в «Моих сметах» чужое, а следующая правка затирала чужую более старой. Без блокировок: последняя правка побеждает
let extSave = null;
function pullSave() {
  const d = extSave;
  if (!d || document.visibilityState !== "visible" || S.shared || S.analyzing || S.busyMode || saveTimer || !S.results) return; // занято — подтянем при следующем показе вкладки
  extSave = null;
  if (!d.saveId || d.saveId !== S.saveId || !d.inp || (S.photo ? !d.photo || d.manualMode : !(d.manualMode && S.manualMode))) return;
  if (d.at < (S.savedAt || 0)) return; // пока вкладка рисовала, здесь поправили позже — старая правка не откатывает новую (круг 53)
  if (S.photo && d.photo !== S.photo.data) return; // там уже другое фото — другая комната
  { // в той вкладке открыта другая комната квартиры: её размеры записались бы поверх нашей (круг 53)
    const a = S.photo ? S.roomId : S.flatEdit, b = S.photo ? d.roomId : d.flatEdit;
    if ((a || null) !== (b || null)) { if (a || !S.flat.some((f) => f.id === b)) return; S.roomId = b; if (S.photo) S.flatSync = b; else S.flatEdit = b; }
  }
  const inp = sanitizeInp({ ...S.inp, ...d.inp }), tier = TIERS.includes(d.tier) ? d.tier : S.tier;
  if (S.photo && d.renders && typeof d.renders === "object") for (const [k, v] of Object.entries(d.renders)) if (typeof v === "string" && !S.renders[k]) { S.renders[k] = v; keepSig(d, k); }
  if (tier === S.tier && JSON.stringify(cleanInp(inp)) === JSON.stringify(cleanInp(S.inp))) {
    if (S.photo && curRender() && $("#compare").classList.contains("single")) { showAfter(curRender()); renderAsk(); } // нарисовали в той вкладке — показываем и здесь, а не «Нарисовать · с баланса» (круг 57)
    return;
  }
  S.inp = inp; S.tier = tier;
  buildScope(); syncForm(); recalc();
}
document.addEventListener("visibilitychange", pullSave);
const FLAT_HASH = /^#(?:flat=([123])([as])?|zhk=([a-z0-9-]{2,40})~([123])(?:~([bw]))?|fl=([^&]{12,2400}?)(&a(?:sk?)?)?&?)$/; // таблица квартир на /remont/, страницы ЖК
function tidyHash() { // точка/скобка/пробел после ссылки в сообщении ломали голосование и мастера (круг 45)
  const h = location.hash; if (!/^#(e|fl|flat|zhk)=/.test(h)) return;
  const c = h.replace(/&(?:utm_[a-z]+|fbclid|gclid|yclid|igshid)=[^&]*/gi, "").replace(/(?:%20|%C2%A0|%E2%80%A6|%22|%27|%C2%BB|%29|%5D|[\s.,;:!?)\]}"'»…\u00a0])+$/i, "");
  if (c !== h) try { history.replaceState(history.state, "", location.pathname + location.search + c); } catch {}
}
tidyHash();
let flatHash = location.hash.match(FLAT_HASH);
// короткая/битая ссылка на квартиру — не молча главная, а «ссылка пришла обрезанной» (круг 47в)
if (!flatHash && /^#(fl|flat|zhk)=/.test(location.hash)) { history.replaceState(null, "", location.pathname + location.search); setTimeout(() => toast(t().linkBroken, { ms: 9000 }), 600); }
const goFlatHash = (m) => (m[6] ? openFlatLink(m[6], !!m[7]) : m[3] ? startZhk(m[3], +m[4], m[5]) : startFlat(+m[1], flatCity(m[2])));
// логотип из сметы ведёт на главный экран (?home): прошлый расчёт не открываем сами, а предлагаем кнопкой «Вернуться к расчёту»
// то же, если пришли на главную с наших внутренних страниц (логотип, «Ремонт по фото» в крошках, «Сфотографировать комнату»)
const fromInner = (() => { try { if (performance.getEntriesByType("navigation")[0]?.type !== "navigate") return false; /* F5 и «назад» помнят старый referrer — там расчёт открываем */ const r = new URL(document.referrer); return r.origin === location.origin && !/^\/(kk\/?)?(index\.html)?$/.test(r.pathname) && !/^\/admin/.test(r.pathname); } catch { return false; } })();
// флаг «главная» живёт и в history.state: «Назад → Вперёд → Назад» грузит запись без ?home — раньше открывался расчёт (15.12)
const wentHome = new URLSearchParams(location.search).has("home") || fromInner || !!history.state?.home;
if (wentHome) try { const u = new URL(location.href); u.searchParams.delete("home"); history.replaceState({ ...(history.state || {}), home: 1 }, "", u.pathname + u.search + u.hash); } catch {}
function showLastBack() {
  let d = null; try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || "null"); } catch {}
  const btn = $("#lastBack");
  if (!btn || !d || d.v !== 1 || Date.now() - d.at > 14 * 864e5 || !(d.photo || (d.manualMode && d.inp))) return;
  btn.hidden = false;
  btn.onclick = async () => { btn.hidden = true; if (!(await restore())) { toast(t().lastGone); return; } orphanBack(); scrollTo({ top: 0 }); focusHead(); };
}
if (!openShared()) {
  // ссылка на квартиру, а в браузере — прошлый расчёт с фото: спрашиваем, прежде чем его затереть
  let hp = false; if (flatHash) try { hp = !!JSON.parse(localStorage.getItem(SAVE_KEY) || "null")?.photo; } catch {}
  if (!flatHash || (hp && !confirm(t().openConfirm))) { flatHash = null; if (wentHome) showLastBack(); else S.restoreP = restore(); } // restoreP: тост возврата с оплаты ждёт восстановления комнаты (иначе setPhoto его гасил, r41 pay №5)
} // restore асинхронный — иначе старое фото перекрыло бы квартиру
else if (S.linkCut) setTimeout(() => toast(t().linkCut), 400);
Promise.resolve(S.restoreP).catch(() => {}).finally(() => requestAnimationFrame(() => document.documentElement.classList.remove("rs"))).then(orphanBack).then(() => setTimeout(pickLost, 500)); // r46: снять крутилку — расчёт или главная уже на месте
renderSaves();
if (/^#(flat|zhk|fl)=/.test(location.hash) && (() => { try { localStorage.setItem("remont:t", "1"); localStorage.removeItem("remont:t"); return true; } catch { return false; } })()) history.replaceState(null, "", location.pathname + location.search);
if (flatHash) try {
  const d = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
  if (d && d.manualMode && d.inp && Date.now() - d.at < 14 * 864e5) {
    S.inp = sanitizeInp({ ...S.inp, ...d.inp }); if (TIERS.includes(d.tier)) S.tier = d.tier; S.roomId = d.roomId || null;
    S.flatEdit = d.flatEdit && S.flat.some((x) => x.id === d.flatEdit) ? d.flatEdit : null;
    S.flatAsk = !!d.flatAsk && !!S.flatEdit;
    S.saveId = d.saveId && loadSaves().some((x) => x.id === d.saveId) ? d.saveId : null;
  }
} catch {}
if (flatHash) goFlatHash(flatHash);
function openPlanIfAsked() {
  if (S.planPast) { S.planPast = false; setTimeout(() => toast(t().planPast), S.linkCut ? 3700 : 700); }
  if (!S.openPlan) return;
  S.openPlan = false;
  const pb = $("#planBox");
  if (pb.closest("details:not(#planBox)")) pb.closest("details:not(#planBox)").open = true;
  pb.open = true;
  if (S.results) renderPlan();
  setTimeout(() => pb.scrollIntoView({ block: "start" }), 600);
}
openPlanIfAsked();
// ---------- установка на телефон ----------
var installEvt = null; // var: renderBudget может позвать renderInstall раньше этой строки
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
// iPadOS 13+ представляется как Mac («Macintosh», platform MacIntel) — отличаем по сенсорному экрану (мелочь r44: на iPad не было подсказки «На экран Домой»)
const isIOS = () => (/iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) && !/crios|fxios|edgios/i.test(navigator.userAgent);
function renderInstall() {
  const L = t(), card = $("#installCard");
  let hide = false; try { hide = !!localStorage.getItem("remont:installHide"); } catch {}
  const can = !!installEvt || isIOS();
  card.hidden = hide || isStandalone() || !can || !S.results;
  if (card.hidden) return;
  $("#installBtn").hidden = !installEvt;
  $("#installText").textContent = installEvt ? L.installText : L.installIOS;
}
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; renderInstall(); });
window.addEventListener("appinstalled", () => { installEvt = null; renderInstall(); track("pwa_install"); });
$("#installBtn").onclick = async () => {
  if (!installEvt) return;
  const e = installEvt; installEvt = null;
  try { e.prompt(); await e.userChoice; } catch {} // установку считает appinstalled
  renderInstall();
};
$("#installHide").onclick = () => { try { localStorage.setItem("remont:installHide", "1"); } catch {} renderInstall(); };
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(() => {});
// r44: после выкладки открытая вкладка так и живёт на старом коде (новый app.js приходит только с перезагрузкой) —
// сверяем /app.js с сервером при возврате на вкладку, при появлении сети и раз в 30 мин; изменился — «Сайт обновился · Обновить страницу»
// первая сверка — GET через service worker: он отдаёт ту копию, на которой открыта вкладка (из кэша, если сеть молчала); дальше — HEAD к серверу
const verSig = async (head, body = false) => { // body — по содержимому: ETag у GitHub Pages разный на разных серверах, и «Сайт обновился» появлялось без выкладки (круг 54)
  const url = new URL("app.js", import.meta.url).href;
  try {
    const r = await fetch(url, head ? { method: "HEAD", cache: "no-cache" } : body ? { cache: "no-cache" } : {}); // HEAD мимо service worker и без тела: хватает ETag/Last-Modified
    if (!r.ok) return null;
    const tag = r.headers.get("etag") || r.headers.get("last-modified");
    if (tag && head) return tag;
    if (tag && !body) checkVer.tag = tag;
    const g = head ? await fetch(url, { cache: "no-cache" }) : r; if (!g.ok) return null; // нет заголовков (локальный стенд) — по содержимому
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await g.arrayBuffer())).slice(0, 8)].map((x) => x.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
};
async function checkVer(force) {
  if (checkVer.busy || $("#siteNew") || (!force && Date.now() - (checkVer.at || 0) < 5 * 60e3)) return;
  checkVer.busy = true; checkVer.at = Date.now();
  try { const v = await verSig(!!checkVer.v); if (!v) return; if (!checkVer.v) checkVer.v = v; else if (v !== checkVer.v && v !== checkVer.tag) { const h = await verSig(false, true); if (h && h !== checkVer.v) siteNew(); } } finally { checkVer.busy = false; }
}
function siteNew() {
  if ($("#siteNew")) return;
  const d = document.createElement("div"); d.id = "siteNew"; d.className = "site-new"; d.setAttribute("role", "status");
  const b = document.createElement("button"); b.type = "button"; b.className = "chip-btn"; b.textContent = t().siteNewBtn;
  b.onclick = () => { flushNow(); location.reload(); }; // расчёт уже в хранилище — после перезагрузки вернётся
  d.append(t().siteNew + " ", b); document.body.append(d);
}
setTimeout(() => checkVer(true), 4000); // запоминаем версию, на которой открыта вкладка
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkVer(); });
addEventListener("online", () => checkVer(true));
setInterval(() => { if (document.visibilityState === "visible") checkVer(); }, 30 * 60e3);
setTimeout(welcomeBack, 1800); // цены грузятся — даём время посчитать смету
loadPrices();
fetch(API + "/api/health").then((r) => r.json()).then((h) => {
  if (h.ai === "out") { S.aiOutDay = Date.now(); aiRecheck(); $("#aiBanner").hidden = false; renderBuy(); } // «картинки кончились» — без обещания бесплатной
  if (CITY[h.city]) S.geoCity = h.city;
  if (S.geoCity && !S.cityPicked && (!$("#hero").hidden || (S.shared && S.example))) {
    S.inp.city = S.geoCity; S.ptCity = S.geoCity === "almaty" ? "almaty" : "astana"; syncForm(); renderDemo();
    if (S.shared && S.prices) recalc();
  } else if (S.geoCity && !S.cityPicked && !S.shared && !S.flat.length && S.inp.city === "astana" && S.geoCity !== "astana") {
    // ответ пришёл, когда фото уже загружено: город ещё никто не выбирал — считаем по городу посетителя (r42)
    S.inp.city = S.geoCity; S.ptCity = S.geoCity === "almaty" ? "almaty" : "astana"; syncForm(); renderDemo(); if (S.results && S.prices) recalc();
  }
}).catch(() => {});

// 8) ошибки JavaScript у посетителей — счётчиком в админку (не больше 3 за заход)
// (ошибки JavaScript ловит инлайн-скрипт в <head>: так ловится и ошибка при загрузке этого модуля)

// 10) пропала сеть — говорим сразу
// r44 №5: не затираем тост с кнопкой («Повторить», «Отменить», оплата) и убираем «Нет интернета», как только связь вернулась
window.addEventListener("offline", () => { const el = toastEl(); if (!el.hidden && el.querySelector("button")) return; if (!$("#askDraw").hidden && $("#askDraw [data-a=\"retryAn\"]")) return; /* круг 45: карточка «Нет интернета» уже на экране */ toast(t().offline, { ms: 15000 }); });
window.addEventListener("online", () => { if (!toastEl().hidden && toast.last?.s === t().offline) dropToast(); });

// 4) на компьютере: перетащить фото или вставить из буфера (Ctrl+V)
const pickImage = (list) => [...(list || [])].find((x) => (x.type ? x.type.startsWith("image/") : /\.(jpe?g|png|webp|hei[cf]|avif|gif|bmp)$/i.test(x.name || ""))); // Windows отдаёт .heic без типа (круг 54)
document.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); document.body.classList.add("dragging"); } });
document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dragging"); });
document.addEventListener("drop", (e) => {
  document.body.classList.remove("dragging");
  if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
  e.preventDefault();
  if (document.querySelector("dialog[open]")) return;
  const f = pickImage(e.dataTransfer.files);
  if (f) { if (newPhotoOk()) loadPhoto(f); } else toast(t().tooBig);
});
document.addEventListener("paste", (e) => {
  if (e.target.closest?.("input:not([type=range],[type=file],[type=checkbox],[type=radio],[type=button]), textarea, [contenteditable]")) return; // вставка в поле — это текст
  if (document.querySelector("dialog[open]")) return;
  const it = [...(e.clipboardData?.items || [])].find((x) => x.type.startsWith("image/"));
  const f = it?.getAsFile(); if (f) { e.preventDefault(); if (newPhotoOk()) loadPhoto(f); }
});
window.addEventListener("popstate", () => { if (!S.shared && S.sharedFromHero && !$("#work").hidden && !location.hash) location.replace(location.pathname + "?home"); });
// «Назад» браузера (15.12): раньше из сметы сразу уходили с сайта, а открытое окно оставалось висеть.
// Теперь: открыто окно (оплата, заявка, «Крупно») — «Назад» его закрывает; на смете — первый экран, расчёт остаётся («Вернуться к расчёту»)
(() => {
  const st = () => history.state || {};
  const push = (k) => { try { const { home, ...rest } = st(); history.pushState({ ...rest, rw: k }, "", location.href); } catch {} }; // флаг «главная» — только у записи главной
  new MutationObserver(() => { if (!$("#work").hidden && !S.shared && !location.hash && !st().rw) push("work"); }).observe($("#work"), { attributes: true, attributeFilter: ["hidden"] });
  if (!$("#work").hidden && !S.shared && !location.hash && !st().rw) push("work");
  for (const d of document.querySelectorAll("dialog")) {
    new MutationObserver(() => { if (d.open && st().rw !== "dlg") push("dlg"); }).observe(d, { attributes: true, attributeFilter: ["open"] });
    // окно закрыли кнопкой — убираем его шаг из истории, чтобы «Назад» потом не «закрывал» уже закрытое
    d.addEventListener("close", () => { if (S.popDlg) { S.popDlg = false; return; } if (st().rw === "dlg") { S.popSkip = true; history.back(); } });
  }
  // r45 №4: карточка точки («Что тут сделано» → точка) — как окно: «Назад» закрывает её, а не уводит на главную
  { const sc = $("#spotCard");
    if (sc) new MutationObserver(() => {
      if (!sc.hidden) { if (st().rw !== "spot") push("spot"); return; }
      if (S.popSpot) { S.popSpot = false; return; }
      if (st().rw === "spot") { S.popSkip = true; history.back(); } // закрыли крестиком, точкой или «Скрыть точки» — шаг из истории убираем
    }).observe(sc, { attributes: true, attributeFilter: ["hidden"] }); }
  // «Крупно» поверх карточки точки закрывало карточку, а её шаг в истории оставался: одно «Назад» уходило впустую (круг 58)
  const deadSpot = () => { if (st().rw === "spot" && $("#spotCard")?.hidden) { S.popSkip = true; history.back(); } };
  window.addEventListener("popstate", () => {
    if (S.popSkip) { S.popSkip = false; deadSpot(); return; }
    const d = document.querySelector("dialog[open]");
    if (d) { S.popDlg = true; d.close(); deadSpot(); return; }
    if (spotOpen && !$("#spotCard").hidden) { S.popSpot = true; showSpot(spotOpen); return; }
    if (!$("#work").hidden && !S.shared && !S.sharedFromHero && !location.hash && !st().rw) {
      if (saveTimer) { clearTimeout(saveTimer); save.run?.(); }
      location.replace((S.lang === "kk" && !isLocal() ? "/kk/" : "/") + "?home");
    }
  });
})();
// вторая ссылка на смету в той же вкладке меняет только #, без перезагрузки
window.addEventListener("hashchange", () => {
  tidyHash();
  const fk = location.hash.match(FLAT_HASH); if (fk) { history.replaceState(null, "", location.pathname + location.search); goFlatHash(fk); return; }
  if (/^#(fl|flat|zhk)=/.test(location.hash)) { history.replaceState(null, "", location.pathname + location.search); toast(t().linkBroken, { ms: 9000 }); return; } // как при входе (круг 54)
  const fromHero = $("#work").hidden;
  if (openShared()) { if (fromHero && !S.sharedFromHero) S.sharedFromHero = true; if (S.prices) recalc(); if (S.linkCut) toast(t().linkCut); openPlanIfAsked(); requestAnimationFrame(() => focusHead()); return; }
  if (S.shared && !/^#e=/.test(location.hash)) { if (S.sharedFromHero) location.replace(location.pathname + "?home"); else location.reload(); } // вернулись «Назад» со сметы по ссылке
});

// без цен смета пустая — повторяем загрузку и честно говорим, если сеть не пускает
function pricesToast() { toast(t().pricesFail, { ms: 60000, label: t().anRetry, fn: () => loadPrices(0) }); }
// цен нет — кнопки сметы не молчат, а говорят, в чём дело
document.addEventListener("click", (e) => { if (!S.prices && e.target.closest?.("#printEstimate, #leadBtn, #shareBtn, #askBtn, #toggleDetails, #sendEstimate, #addRoom, #planShare, #planIcs, #planCopy, #quote button, #ql button, #bud button")) { e.preventDefault(); e.stopImmediatePropagation(); pricesToast(); } }, true);
async function loadPrices(attempt = 0, quiet = false) {
  try {
    // сеть соединилась, но молчит: 30 с висела пустая смета без объяснений (круг 54)
    if (!attempt && !quiet) setTimeout(() => { if (!S.prices && !$("#work").hidden && toastEl().hidden) toast(t().pricesWait, { ms: 9000 }); }, 5000);
    const r = await fetch("/prices.json", { signal: AbortSignal.timeout?.(12000) });
    if (!r.ok) throw new Error(r.status);
    S.prices = await r.json();
    if (toast.last?.s === t().pricesWait) dropToast();
    renderDemo();
    if (S.photo || S.shared || S.manualMode) recalc(); // все режимы, где виден экран сметы
    const sfl = typeof S.scrollFlat === "string" ? S.scrollFlat : "#flat";
    if (S.scrollFlat && $(sfl) && !$(sfl).hidden) { S.scrollFlat = false; const fl = $(sfl); fl.scrollIntoView({ block: sfl === "#flat" ? "start" : "center" }); fl.setAttribute("tabindex", "-1"); fl.focus({ preventScroll: true }); }
  } catch {
    if (attempt < 2) setTimeout(() => loadPrices(attempt + 1, quiet), 1500 * (attempt + 1));
    else { if (!quiet) pricesToast(); if ((loadPrices.again = (loadPrices.again || 0) + 1) <= 15) setTimeout(() => { if (!S.prices) loadPrices(0, true); }, 20000);
      if (!loadPrices.hooked) { loadPrices.hooked = true; addEventListener("online", () => { if (!S.prices) loadPrices(0); }); } }
  }
}
