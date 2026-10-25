// AnivoFlix service worker - makes the site installable as an app (PWA).
// Network-first: always loads the live site; only falls back to a tiny
// offline page when there is no internet. Video/ads/API are never cached.
const CACHE = "anivoflix-v1";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) =>
      c.put(
        OFFLINE_URL,
        new Response(
          '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AnivoFlix</title><body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;background:#0d0e12;color:#fff;font-family:sans-serif;text-align:center"><div><h2>AnivoFlix</h2><p>ইন্টারনেট সংযোগ নেই। সংযোগ ফিরলে আবার চেষ্টা করুন।</p></div>',
          { headers: { "Content-Type": "text/html; charset=utf-8" } }
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
  }
});
