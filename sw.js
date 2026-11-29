// Offline support: the app shell, audio and stroke data are cached after the first visit.
const VERSION = '1795927754849';
const CORE = ["./","index.html","manifest.webmanifest","icons/icon-192.png","audio/index.json"];
self.addEventListener('install', e => {
  e.waitUntil(caches.open('ink-' + VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== 'ink-' + VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Firebase etc. go straight to the network
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok && (u.pathname.includes('/audio/') || u.pathname.includes('/strokes/'))) {
      const copy = r.clone(); caches.open('ink-' + VERSION).then(c => c.put(e.request, copy));
    }
    return r;
  })));
});
