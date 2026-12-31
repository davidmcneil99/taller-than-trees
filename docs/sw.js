// Taller Than Trees: keeps a copy of the game on the device, so that after the first visit it opens at once and
// without a connection. This file is written by web/build_site.py; VERSION changes whenever any file does, and
// a new version replaces the stored copy the next time the page is opened online.
const VERSION = '6bc2a5e171e9';
const CACHE = 'taller-than-trees-' + VERSION;
const FILES = [
 "./",
 "index.html",
 "manifest.webmanifest",
 "fonts/SairaCondensed-500.woff2",
 "fonts/SairaCondensed-700.woff2",
 "fonts/Unbounded-500.woff2",
 "fonts/fonts.css",
 "icons/apple-touch-icon.png",
 "icons/favicon-32.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon-maskable-512.png",
 "src/audio.js",
 "src/backdrop.js",
 "src/board.js",
 "src/config.js",
 "src/enemies.js",
 "src/fx.js",
 "src/game.js",
 "src/hud.js",
 "src/input.js",
 "src/items.js",
 "src/level.js",
 "src/levelart.js",
 "src/main.js",
 "src/moves.js",
 "src/paint.js",
 "src/perks.js",
 "src/player.js",
 "src/rig.js",
 "src/sheet.js",
 "src/ui.js",
 "src/util.js",
 "src/lib/three.core.js",
 "src/lib/three.js",
 "src/lib/three.module.js",
 "src/r3d/actors.js",
 "src/r3d/arch.js",
 "src/r3d/arch_stone.js",
 "src/r3d/boss.js",
 "src/r3d/dyn.js",
 "src/r3d/geo.js",
 "src/r3d/hero.js",
 "src/r3d/life.js",
 "src/r3d/machines.js",
 "src/r3d/mats.js",
 "src/r3d/motes.js",
 "src/r3d/post.js",
 "src/r3d/props3d.js",
 "src/r3d/sky.js",
 "src/r3d/stage.js",
 "src/r3d/world.js"
];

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
