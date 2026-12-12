// Offline cache. Bump VERSION whenever a file changes so phones pick up the new build.
const VERSION = 'catacombs-v25';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icon.svg', 'vendor/babylon.js',
  'js/main.js', 'js/map.js', 'js/physics.js', 'js/zones.js', 'js/level.js', 'js/textures.js', 'js/skeleton.js', 'js/input.js', 'js/audio.js', 'js/automap.js', 'js/net.js', 'js/avatar.js', 'js/outside.js', 'js/shapes.js', 'js/models.js', 'vendor/peerjs.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)).catch(() => {});
    return r;
  }).catch(() => caches.match(e.request)));
});
