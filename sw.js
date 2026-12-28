// Ремонт по фото — работа без сети. Всегда сначала сеть (свежие цены и код); кэш — при обрыве
// или если сеть молчит (страница — 6 с, скрипты/стили/цены — 4 с, и только если копия уже есть).
// Модули одной вкладки — одной версии: см. pick (r44 №4).
const CACHE = "remont-v4";
// основное кладём сразу при установке: иначе после первого захода без сети не открыться
const CORE = ["/", "/kk/", "/app.js", "/i18n.js", "/estimate.js", "/cities.js", "/price-table.js", "/quote-lines.js", "/qr.js", "/calc.js", "/checklist.js", "/style.css", "/prices.json", "/manifest.webmanifest", "/manifest-kk.webmanifest", "/icon-192.png", "/favicon.svg",
  // круг 54: без inter.css второй заход при молчащей сети стоял белым 20+ с (стиль блокирует страницу); пример на главной — тоже из копии
  "/fonts/inter.css", "/fonts/inter-cyrillic.woff2", "/fonts/inter-latin.woff2", "/fonts/inter-cyrillic-ext.woff2", "/demo-before.webp", "/demo-after.webp"];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => c.add(new Request(u, { cache: "no-cache" })).catch(() => {}))))); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => {
  const u = e.data && e.data.cache;
  if (typeof u === "string" && /^\/[\w\/.-]*$/.test(u) && !u.startsWith("/api/") && !u.startsWith("/admin")) e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(u, { cache: "no-cache" }))).catch(() => {}));
});
// clientId вкладки → откуда ей модули: "cache" (сеть молчала — дальше всё из кэша) или "net" (пришёл новый после выкладки — только сеть)
const pick = new Map();
const mark = (id, m) => { if (!id || pick.has(id)) return; const now = Date.now(); for (const [k, v] of pick) if (now - v.at > 300000) pick.delete(k); pick.set(id, { m, at: now }); };
const match = async (...a) => { try { return await caches.match(...a); } catch { return undefined; } };
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/") || u.pathname.startsWith("/admin")) return;
  if (r.headers.has("range")) return; // частичные ответы (206) не кэшируем
  const nav = r.mode === "navigate";
  // страницы — по пути без ?r=, ?paid=… (иначе кэш копит каждую ссылку)
  const key = nav ? new Request(u.origin + u.pathname) : r;
  const mod = !nav && /\.m?js$/.test(u.pathname), cid = nav ? e.resultingClientId : e.clientId;
  const mode = () => (cid && pick.get(cid)?.m) || "";
  // вкладка уже грузится из кэша (сеть молчала) — остальное ей тоже из кэша, сразу: старый app.js с новым estimate.js не запустится, а стили не ждут ещё 4 с
  if (!nav && mode() === "cache") { e.respondWith(match(key).then((c) => c || match(r, { ignoreSearch: true })).then((c) => c || fetch(r, { cache: "no-cache" }))); return; }
  // «no-cache» — проверить у сервера: иначе HTTP-кэш смешивает старые и новые модули после выкладки
  const net = fetch(r, { cache: "no-cache" }).then(async (res) => {
    if (res.status === 200 && res.type === "basic") {
      if (mod && cid) { // была выкладка (модуль из сети не такой, как в кэше) — этой вкладке модули только из сети
        const old = await match(key);
        if (old) { let diff = false; try { diff = (await old.text()) !== (await res.clone().text()); } catch {} if (diff) { if (mode() === "cache") return (await match(key)) || res; mark(cid, "net"); } }
      }
      // «no-cache» и в ответе: Chrome держит модули в своей памяти 10 минут и мимо этого файла отдавал старый estimate.js к новому app.js сразу после выкладки (круг 68)
      if (mod) { const h = new Headers(res.headers); h.set("cache-control", "no-cache"); h.delete("content-encoding"); h.delete("content-length"); res = new Response(res.body, { status: 200, headers: h }); }
      const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {});
    }
    return res;
  });
  // без сети: та же страница (и с «/» на конце); главная — только вместо главной, не вместо чужой страницы
  const cached = async () => (await match(key)) || (nav && !u.pathname.endsWith("/") ? await match(u.origin + u.pathname + "/") : undefined) || (!nav ? await match(r, { ignoreSearch: true }) : undefined);
  const offline = async () => (await cached()) || (nav && (u.pathname === "/" || u.pathname === "/index.html") ? await match("/") : undefined) ||
    (nav ? new Response("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Нет сети</title><p style='font:18px system-ui;padding:24px'>Нет сети. Эта страница ещё не открывалась на этом устройстве — откройте <a href='/'>главную</a> или попробуйте позже.</p><p lang=kk style='font:18px system-ui;padding:0 24px'>Желі жоқ. Бұл бет осы құрылғыда әлі ашылмаған — <a href='/kk/'>басты бетті</a> ашыңыз немесе кейінірек көріңіз.</p>", { status: 503, headers: { "content-type": "text/html; charset=utf-8" } }) : Response.error());
  e.respondWith(new Promise((done) => {
    let settled = false;
    const finish = (x) => { if (!settled && x) { settled = true; done(x); } };
    // сеть молчит — отдаём копию, если она есть; если нет — ждём сеть дальше (r44 №4: было 15 с на CSS/JS — белый экран ~21 с).
    // Модуль из кэша — и вся вкладка дальше на кэше; вкладке уже пришёл новый модуль из сети — ждём сеть, не смешиваем версии
    const slow = setTimeout(async () => {
      if (mod && mode() === "net") return;
      const c = await cached(); if (c && (mod || nav || /\.css$/.test(u.pathname))) mark(cid, "cache");
      finish(c || (/^\/fonts\/.*\.css$/.test(u.pathname) ? new Response("", { headers: { "content-type": "text/css" } }) : undefined)); // шрифта нет — страница системным, а не белая
    }, nav ? 6000 : 4000);
    // сбой хостинга (5xx) — лучше сохранённая копия, чем страница ошибки
    net.then(async (res) => { clearTimeout(slow); finish(res.status >= 500 ? (await cached()) || res : res); }, async () => { clearTimeout(slow); finish(await offline()); });
  }));
});
