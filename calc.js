// Калькулятор на страницах цен отдельных работ (/remont/laminat-astana/ и т. п.):
// та же смета, что в приложении, — площадь комнаты → итог по трём уровням и цена за м².
// Итог для 20 м² уже вписан в страницу (работает и без JS), здесь — пересчёт под свою площадь.
import { estimate, TIERS } from "/estimate.js";

const box = document.getElementById("calc");
const input = document.getElementById("calcA");
const out = document.getElementById("calcOut");
const msg = document.getElementById("calcMsg");
let cfg = null;
try { cfg = JSON.parse(box?.dataset.cfg || "null"); } catch {}

const NB = "\u00a0";
const money = (n) => `${Math.round(n).toLocaleString("ru-RU").replace(/\s/g, NB)}${NB}₸`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const room = (a) => { const w = Math.round(Math.sqrt(a / 1.25) * 100) / 100; return { width: w, length: Math.round((a / w) * 100) / 100 }; };

async function run() {
  if (!cfg || !input || !out) return;
  let P = null;
  // цены не загрузились — цифры на странице (для 20 м²) верны, но под другую площадь пересчитать нечем: пробуем снова при вводе
  const load = async () => {
    try { P = await fetch("/prices.json").then((r) => (r.ok ? r.json() : Promise.reject(r.status))); if (msg) msg.textContent = ""; return true; }
    catch { if (msg) msg.textContent = cfg.lang === "kk" ? "Бағаны жүктеу мүмкін болмады" : "Не удалось загрузить цены"; return false; }
  };
  const draw = () => {
    const v = String(input.value).trim().replace(",", ".").replace(/\s*(?:м\s*[2²]|m\s*[2²]|кв\.?\s*м\.?|м\.?\s*кв\.?)$/i, ""); // r44: «40 м2», «40м²», «40 кв.м»
    if (/^\d+\.$/.test(v)) return; // «15,» — человек ещё вводит дробную часть, это не ошибка
    const a = /^\d+(\.\d+)?$/.test(v) ? parseFloat(v) : NaN;
    if (!(a >= 2 && a <= 150)) {
      // старые цифры не оставляем: они были бы не про введённую площадь
      input.setAttribute("aria-invalid", "true");
      out.classList.add("stale");
      if (msg) msg.textContent = v ? cfg.bad || "" : "";
      return;
    }
    input.removeAttribute("aria-invalid");
    out.classList.remove("stale");
    if (msg) msg.textContent = "";
    const inp = { room: "bedroom", ...room(a), height: 2.7, windows: 1, doors: 1, condition: cfg.cond, city: cfg.city, scope: cfg.scope };
    out.innerHTML = TIERS.map((t, i) => {
      const r = estimate(inp, t, P);
      const base = cfg.basis === "walls" ? r.geo.walls : r.geo.floor;
      const per = base ? Math.round(r.total / base / 10) * 10 : 0;
      return `<div class="${t === "mid" ? "sel" : ""}"><span>${esc(cfg.tiers[i])}</span><b>${money(r.total)}</b><small>${money(per)} ${esc(cfg.per)}</small></div>`;
    }).join("");
  };
  input.addEventListener("input", async () => {
    if (!P && !(await load())) { out.classList.add("stale"); input.setAttribute("aria-invalid", "true"); return; }
    draw();
  });
  if (await load()) draw();
}
run();
// страницы цен тоже работают без сети, если человек пришёл сразу сюда
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready).then((r) => r.active && r.active.postMessage({ cache: location.pathname })).catch(() => {});
