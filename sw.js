// Ремонт по фото — работа без сети. Всегда сначала сеть (свежие цены и код); кэш — при обрыве,
// а страница — ещё и если сеть молчит 6 с (только та же страница, не главная вместо неё).
const CACHE = "remont-v2";
// основное кладём сразу при установке: иначе после первого захода без сети не открыться
const CORE = ["/", "/app.js", "/i18n.js", "/estimate.js", "/price-table.js", "/calc.js", "/style.css", "/prices.json", "/manifest.webmanifest", "/icon-192.png", "/favicon.svg"];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => c.add(new Request(u, { cache: "no-cache" })).catch(() => {}))))); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const match = async (...a) => { try { return await caches.match(...a); } catch { return undefined; } };
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/") || u.pathname.startsWith("/admin")) return;
  const nav = r.mode === "navigate";
  // страницы — по пути без ?r=, ?paid=… (иначе кэш копит каждую ссылку)
  const key = nav ? new Request(u.origin + u.pathname) : r;
  // «no-cache» — проверить у сервера: иначе HTTP-кэш смешивает старые и новые модули после выкладки
  const net = fetch(r, { cache: "no-cache" }).then((res) => {
    if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {}); }
    return res;
  });
  const offline = async () => (await match(key)) || (await match(r, { ignoreSearch: true })) || (nav ? await match("/") : undefined) || Response.error();
  if (!nav) { e.respondWith(net.catch(offline)); return; }
  e.respondWith(new Promise((done) => {
    let settled = false;
    const finish = (x) => { if (!settled && x) { settled = true; done(x); } };
    const slow = setTimeout(async () => finish(await match(key)), 6000);
    net.then((res) => { clearTimeout(slow); finish(res); }, async () => { clearTimeout(slow); finish(await offline()); });
  }));
});
