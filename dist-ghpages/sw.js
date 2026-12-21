// Spelportalen – lätt service worker som gör appen installerbar.
// Allt hämtas alltid från nätet (inga gamla versioner fastnar). Bara om nätet saknas
// visas den senast sparade startsidan. Supabase, Realtime och andra domäner rörs aldrig.
const CACHE = "spelportalen-shell-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((c) => c.add(new Request("./", { cache: "reload" }))).catch(() => undefined));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return; // allt annat går direkt till nätet
  if (new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("./", copy)).catch(() => undefined); }
      return res;
    } catch (e) {
      const cached = await caches.match("./");
      if (cached) return cached;
      throw e;
    }
  })());
});
