// Offline cache. Bump VERSION whenever a file changes so phones pick up the new build.
const VERSION = 'catacombs-v92';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icon.svg', 'vendor/babylon.js',
  'js/main.js', 'js/map.js', 'js/free.js', 'js/smooth.js', 'js/freeplan.js', 'js/freekit.js', 'js/freedeep.js', 'js/freemesh.js', 'js/physics.js', 'js/zones.js', 'js/arms.js', 'js/armour.js', 'js/climb.js', 'js/secrets.js', 'js/fires.js', 'js/traps.js', 'js/trapfx.js', 'js/steps.js', 'js/levers.js', 'js/leverfx.js', 'js/duel.js', 'js/armour-model.js', 'js/danger.js', 'js/level.js', 'js/textures.js', 'js/skeleton.js', 'js/input.js', 'js/audio.js', 'js/automap.js', 'js/net.js', 'js/avatar.js', 'js/heads.js', 'js/hero-body.js', 'js/bodies.js', 'js/flesh.js', 'js/moves.js', 'js/trims.js', 'img/hero-m.webp', 'img/hero-f.webp', 'img/hero-d.webp', 'img/body-knight.webp', 'img/body-drowned.webp', 'img/body-ember.webp', 'img/glow-ember.webp', 'img/body-zombie.webp', 'img/body-goblin.webp', 'img/body-orc.webp', 'img/body-brute.webp', 'img/body-ghoul.webp', 'img/body-bloater.webp', 'img/body-bandit.webp', 'img/body-sorcerer.webp', 'img/body-necro.webp', 'img/face-m.webp', 'img/face-f.webp', 'img/face-d.webp', 'img/hair-m.webp', 'img/hair-f.webp', 'img/hair-d.webp', 'js/outside.js', 'js/shapes.js', 'js/gear.js', 'js/models.js', 'js/bots.js', 'js/brain.js', 'js/tactics.js', 'js/humans.js', 'js/items.js', 'js/floors.js', 'js/rooms.js', 'js/world.js', 'js/land.js', 'js/props.js', 'js/texgen.js', 'js/texwork.js', 'js/loot.js', 'js/perf.js', 'js/bestiary.js', 'js/boss.js', 'js/bossfx.js', 'js/blood.js', 'js/ragdoll.js', 'js/rig.js', 'js/anims.js', 'vendor/peerjs.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('catacombs-') && k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || /\/ai\/v1\//.test(e.request.url)) return;      // (the AI's answers are never kept)
  // always ask the server whether a file changed (the browser's own cache could hand back yesterday's script with
  // today's page, for up to 10 minutes after an update); the stored copy is only for playing offline
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)).catch(() => {});
    return r;
  }).catch(() => caches.match(e.request)));
});
