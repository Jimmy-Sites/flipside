// Written by tools/build.js. Do not edit by hand.
const CACHE = 'flipside-05178e2d1122';
const FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/app.css",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./js/app.js",
  "./js/colour.js",
  "./js/dom.js",
  "./js/game.js",
  "./js/layout.js",
  "./js/menu.js",
  "./js/rotation.js",
  "./js/share.js",
  "./js/sound.js",
  "./js/store.js",
  "./js/timer.js"
];
self.addEventListener('install', (e) => {
  // "reload" skips the browser's own cache, so a new version never mixes old and new files.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('flipside-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true }) ?? (e.request.mode === 'navigate' ? await c.match('./index.html') : null);
    return hit ?? fetch(e.request);
  }));
});
