// Taller Than Trees: keeps a copy of the game on the device, so that after the first visit it opens at once and
// without a connection. This file is written by web/build_site.py; VERSION changes whenever any file does, and
// a new version replaces the stored copy the next time the page is opened online.
const VERSION = '__VERSION__';
const CACHE = 'taller-than-trees-' + VERSION;
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  // every file is fetched afresh (not from the browser's own cache) and stored; only then is this version ready
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('taller-than-trees-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(caches.open(CACHE).then(async (cache) => {
    // the stored copy answers first; "?seed=7" and the like are the same page
    const stored = await cache.match(request, { ignoreSearch: true });
    if (stored) return stored;
    try { return await fetch(request); } catch (err) {
      if (request.mode === 'navigate') { const page = await cache.match('index.html'); if (page) return page; }
      throw err;
    }
  }));
});
