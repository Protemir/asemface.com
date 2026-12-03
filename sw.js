// Ремонт по фото — работа без сети. Всегда сначала сеть (свежие цены и код), кэш — только при обрыве.
const CACHE = "remont-v1";
// основное кладём сразу при установке: иначе после первого захода без сети не открыться
const CORE = ["/", "/app.js", "/i18n.js", "/estimate.js", "/price-table.js", "/calc.js", "/style.css", "/prices.json", "/manifest.webmanifest", "/icon-192.png", "/favicon.svg"];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => c.add(u).catch(() => {}))))); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/") || u.pathname.startsWith("/admin")) return;
  e.respondWith(fetch(r).then((res) => {
    if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)).catch(() => {}); }
    return res;
  }).catch(async () => (await caches.match(r)) || (await caches.match(r, { ignoreSearch: true })) || (r.mode === "navigate" ? (await caches.match("/")) || Response.error() : Response.error())));
});
