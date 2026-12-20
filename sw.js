// Ремонт по фото — работа без сети. Всегда сначала сеть (свежие цены и код); кэш — при обрыве
// или если сеть молчит (страница — 6 с, скрипты/стили/цены — 4 с, и только если копия уже есть).
const CACHE = "remont-v4";
// основное кладём сразу при установке: иначе после первого захода без сети не открыться
const CORE = ["/", "/kk/", "/app.js", "/i18n.js", "/estimate.js", "/cities.js", "/price-table.js", "/quote-lines.js", "/qr.js", "/calc.js", "/checklist.js", "/style.css", "/prices.json", "/manifest.webmanifest", "/icon-192.png", "/favicon.svg"];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => c.add(new Request(u, { cache: "no-cache" })).catch(() => {}))))); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => {
  const u = e.data && e.data.cache;
  if (typeof u === "string" && /^\/[\w\/.-]*$/.test(u) && !u.startsWith("/api/") && !u.startsWith("/admin")) e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(u, { cache: "no-cache" }))).catch(() => {}));
});
const match = async (...a) => { try { return await caches.match(...a); } catch { return undefined; } };
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/") || u.pathname.startsWith("/admin")) return;
  if (r.headers.has("range")) return; // частичные ответы (206) не кэшируем
  const nav = r.mode === "navigate";
  // страницы — по пути без ?r=, ?paid=… (иначе кэш копит каждую ссылку)
  const key = nav ? new Request(u.origin + u.pathname) : r;
  // «no-cache» — проверить у сервера: иначе HTTP-кэш смешивает старые и новые модули после выкладки
  const net = fetch(r, { cache: "no-cache" }).then((res) => {
    if (res.status === 200 && res.type === "basic") { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {}); }
    return res;
  });
  // без сети: та же страница (и с «/» на конце); главная — только вместо главной, не вместо чужой страницы
  const cached = async () => (await match(key)) || (nav && !u.pathname.endsWith("/") ? await match(u.origin + u.pathname + "/") : undefined) || (!nav ? await match(r, { ignoreSearch: true }) : undefined);
  const offline = async () => (await cached()) || (nav && (u.pathname === "/" || u.pathname === "/index.html") ? await match("/") : undefined) ||
    (nav ? new Response("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Нет сети</title><p style='font:18px system-ui;padding:24px'>Нет сети. Эта страница ещё не открывалась на этом устройстве — откройте <a href='/'>главную</a> или попробуйте позже.</p><p lang=kk style='font:18px system-ui;padding:0 24px'>Желі жоқ. Бұл бет осы құрылғыда әлі ашылмаған — <a href='/kk/'>басты бетті</a> ашыңыз немесе кейінірек көріңіз.</p>", { status: 503, headers: { "content-type": "text/html; charset=utf-8" } }) : Response.error());
  e.respondWith(new Promise((done) => {
    let settled = false;
    const finish = (x) => { if (!settled && x) { settled = true; done(x); } };
    // сеть молчит — отдаём копию, если она есть; если нет — ждём сеть дальше.
    // Модули ждём дольше: новый app.js со старым estimate.js из кэша может не запуститься
    const mixRisk = !nav && /\.(m?js|json|css)$/.test(u.pathname);
    const slow = setTimeout(async () => finish(await cached()), nav ? 6000 : mixRisk ? 15000 : 4000);
    // сбой хостинга (5xx) — лучше сохранённая копия, чем страница ошибки
    net.then(async (res) => { clearTimeout(slow); finish(res.status >= 500 ? (await cached()) || res : res); }, async () => { clearTimeout(slow); finish(await offline()); });
  }));
});
