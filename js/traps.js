// Traps: where they lie and when they go off. From the game's seed on their own dice, the same for everyone. Pure (no Babylon), tested in
// tests/traps.js. How they look and what they do on screen: trapfx.js. They hurt everybody: a monster that chases you sets them off too.
import { random } from './free.js';
import { grow } from './danger.js';

// r: how far from its middle it feels you and hurts; delay: seconds between the click and the blow; stay: how long it goes on hurting;
// again: seconds until it is set once more (0: never); you, foe: what it takes off, before the floor's own strength
export const TRAP = {
  spikes: { r: 0.85, delay: 0.55, stay: 0.35, again: 5, you: 24, foe: 55, label: 'Spike trap' },
  darts: { r: 0.7, delay: 0.45, stay: 0.35, again: 6, you: 7, foe: 14, n: 3, label: 'Dart trap' },
  rock: { r: 1.15, delay: 0.85, stay: 0.1, again: 0, you: 36, foe: 95, label: 'Falling stone' },
};
export const perFloor = floor => Math.min(8, 3 + Math.floor(floor / 2));

export function addTraps(w, seed, map) {
  const F = w.free, solids = w.extra.solids, rand = random(seed * 67 + w.first * 1789 + 23 >>> 0); w.traps = [];
  const near = (l, x, z, m) => (l || []).some(o => o && Math.hypot((o.x ?? o.c + 0.5) - x, (o.z ?? o.r + 0.5) - z) < m);
  const full = (x, z, m) => { for (let r = Math.floor(z - 2); r <= z + 2; r++) for (let c = Math.floor(x - 2); c <= x + 2; c++) for (const s of solids[c + ',' + r] || []) if (Math.hypot(s.x - x, s.z - z) < s.r + m) return true; return false; };
  for (let zone = w.yard ? 3 : 1; zone <= 7; zone += 2) {
    const part = w.parts.find(p => p.zone === zone), tubes = F.parts.filter(p => p.P && p.zone === zone && !p.secret && !p.open && !p.steps); if (!part || !tubes.length) continue;
    const from = w.far(part.start.c + 0.5, part.start.r + 0.5), most = perFloor(part.depth), power = grow(part.depth).power, kinds = Object.keys(TRAP), turn = Math.floor(rand() * 3); let n = 0;
    for (let k = 0; k < 4000 && n < most; k++) {
      const t = tubes[Math.floor(rand() * tubes.length)], i = 1 + Math.floor(rand() * (t.P.length - 2)), a = t.P[i], b = t.P[i + 1] || a, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, off = (rand() - 0.5) * 0.7, x = a[0] - uz * off, z = a[1] + ux * off, kind = kinds[(n + turn) % 3];
      const q = F.wall(x, z), h = F.ground(x, z); if (F.zone(x, z) !== zone || q < 1.15 || q > 3 || F.sky(x, z) > -2 || F.part(x, z).secret || F.water(x, z) > h - 0.04 || F.lava(x, z)) continue;
      if ([[0.85, 0], [-0.85, 0], [0, 0.85], [0, -0.85]].some(([p, r]) => Math.abs(F.ground(x + p, z + r) - h) > 0.11 || F.lava(x + p * 2, z + r * 2))) continue;
      const far = w.far(x, z); if (!(far < 1e6) || Math.abs(far - from) < 12 || near(w.traps, x, z, 11) || near(w.doors, x, z, 3) || near(part.loot, x, z, 1.7) || near(part.monsters, x, z, 2.5) || near([w.down], x, z, 6) || full(x, z, 1) || [...w.stairDecks, ...F.decks].some(d => d.d(x, z, {}) > -1.5)) continue;
      const T = { id: w.traps.length, zone, kind, x, z, h, yaw: Math.atan2(ux, uz), power, look: F.part(x, z).look };
      if (kind === 'darts') {      // out of the wall beside it, right across the plate
        const s = rand() < 0.5 ? 1 : -1, sx = -uz * s, sz = ux * s; let d = 0.5; while (d < 4 && F.wall(x + sx * d, z + sz * d) > 0.03) d += 0.04; let e = 0.5; while (e < 4 && F.wall(x - sx * e, z - sz * e) > 0.03) e += 0.04; if (d >= 4 || e >= 4 || F.roof(x + sx * (d - 0.2), z + sz * (d - 0.2)) - h < 1.6) continue;
        Object.assign(T, { wx: x + sx * d, wz: z + sz * d, dx: -sx, dz: -sz, len: d + e });
      }
      if (kind === 'rock') { T.top = F.roof(x, z); if (T.top - h < 2.2) continue; }
      w.traps.push(T); n++;
    }
  }
}
// does somebody at (x, z, h) set it off? soft: they creep; up: how far their feet are off the floor. A stone hangs loose: any step under it will do
export const sets = (T, x, z, h, soft, up) => !T.spent && !(T.t >= 0) && Math.abs(h - T.h) < 1 && up < 0.18 && !(soft && T.kind !== 'rock') && Math.hypot(x - T.x, z - T.z) < TRAP[T.kind].r * 0.85;
// is somebody at (x, z, h) where it strikes?
export function strikes(T, x, z, h, r = 0.3) {
  const K = TRAP[T.kind]; if (Math.abs(h - T.h) > 1.3) return false;
  if (T.kind !== 'darts') return Math.hypot(x - T.x, z - T.z) < K.r + r * 0.5 && !(T.kind === 'spikes' && h - T.h > 0.5);
  const a = (x - T.wx) * T.dx + (z - T.wz) * T.dz, o = Math.abs((x - T.wx) * T.dz - (z - T.wz) * T.dx); return a > 0 && a < T.len && o < r + 0.3;
}
