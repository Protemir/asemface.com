// Чек-лист приёмки (/remont/priemka-remonta/): отметки хранятся в этом браузере, печать = PDF.
// Без JS страница — обычный список с галочками, его можно распечатать.
const box = document.getElementById("ck");
const KEY = "remont:ck";
if (box) {
  const items = [...box.querySelectorAll("input[type=checkbox][data-k]")];
  const out = document.getElementById("ckProgress");
  const fmt = box.dataset.progress || "{n} / {m}";
  let saved = {};
  try { saved = JSON.parse(sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || "{}") || {}; } catch {}
  if (typeof saved !== "object" || Array.isArray(saved)) saved = {};
  const read = () => { try { const x = JSON.parse(sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || "{}"); return x && typeof x === "object" && !Array.isArray(x) ? x : {}; } catch { return {}; } };
  // память браузера заполнена: держим отметки в этой вкладке и говорим об этом (круг 54)
  let full = false;
  const store = () => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)); full = false; try { sessionStorage.removeItem(KEY); } catch {} }
    catch { full = true; try { sessionStorage.setItem(KEY, JSON.stringify(saved)); } catch {} }
  };
  const draw = () => {
    const n = items.filter((i) => i.checked).length;
    if (out) out.textContent = fmt.replace("{n}", n).replace("{m}", items.length) + (full ? (document.documentElement.lang === "kk" ? " · Браузер жады толы: белгілер осы қойынды жабылғанша ғана сақталады" : " · Память браузера заполнена: отметки хранятся, пока открыта эта вкладка") : "");
    for (const i of items) i.closest("label")?.classList.toggle("done", i.checked);
  };
  for (const i of items) i.checked = saved[i.dataset.k] === 1;
  box.addEventListener("change", (e) => {
    const i = e.target.closest("input[data-k]"); if (!i) return;
    saved = read(); // другая вкладка могла отметить своё
    if (i.checked) saved[i.dataset.k] = 1; else delete saved[i.dataset.k];
    store(); draw();
  });
  document.getElementById("ckPrint")?.addEventListener("click", () => window.print());
  document.getElementById("ckReset")?.addEventListener("click", (e) => {
    if (!items.some((i) => i.checked) || !confirm(e.currentTarget.dataset.ask || "")) return;
    saved = {}; for (const i of items) i.checked = false;
    store(); draw();
  });
  window.addEventListener("storage", (e) => { if (e.key !== KEY) return; saved = read(); for (const i of items) i.checked = saved[i.dataset.k] === 1; draw(); });
  const tools = document.getElementById("ckTools"); if (tools) tools.hidden = false;
  draw();
}
// пришли из поиска прямо сюда — страница тоже должна открываться без сети (в новостройке её часто нет).
// Страница загрузилась раньше сервис-воркера — просим его сохранить её отдельно.
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready).then((r) => r.active && r.active.postMessage({ cache: location.pathname })).catch(() => {});
