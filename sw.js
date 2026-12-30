// Always ask the site for the newest files, so updates arrive together; use saved copies only when offline.
const CACHE = "clawdmate";
addEventListener("install", () => skipWaiting());
addEventListener("activate", e => e.waitUntil(clients.claim()));
addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const r = await fetch(u.href, { cache: "no-cache" });
      if (r.ok) e.waitUntil(cache.put(u.origin + u.pathname, r.clone()));
      return r;
    } catch (err) {
      const saved = await cache.match(u.origin + u.pathname);
      if (saved) return saved;
      throw err;
    }
  })());
});
