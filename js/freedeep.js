// Floors 6 to 10 as one world without squares, below the Golden Knight's hall: an old mine under its timbers, a forest of giant
// mushrooms, caves of crystal split by a rift, drowned caves with a lake, and another hall with its knight. All of it is dug
// from the seed; every cave floor has one great place in the middle (its heart). Zones as in world.js: floors odd, stairs even.
import { Shape, round, tube, noise, random } from './free.js';
import { FLOOR_NAMES } from './floors.js';
import { threat } from './danger.js';
import { mix, VAULT, CAVE, TEAL, VIOLET, BLUE, WARM, warren, dressing, dressWarren, dropRocks, settle, stretch, lowFolk, shaftRail, budget } from './freekit.js';

const W = 224, H = 262, COLD = [0.32, 0.6, 1], LANTERN = [1, 0.66, 0.32];
const D6 = { zone: 1, theme: 'burrow', E: { x: 17, z: 20, R: 5.8, h: 0 }, X: { x: 92, z: 88, R: 5.8, h: -3 }, box: [6, 8, 100, 98], want: 11, heart: { kind: 'pit', R: 13.5 }, bag: ['mine', 'mine', 'natural', 'mine', 'ruin', 'crystals', 'mine', 'ossuary'], names: 'The old mine' };
const D7 = { zone: 3, theme: 'burrow', E: { x: 134, z: 84, R: 5.8, h: -11.5 }, X: { x: 208, z: 84, R: 5.8, h: -14 }, box: [124, 8, 218, 98], want: 11, heart: { kind: 'forest', R: 15 }, bag: ['mushrooms', 'natural', 'mushrooms', 'ruin', 'grove', 'mushrooms', 'ossuary'], names: 'The mushroom caves' };
const D8 = { zone: 5, theme: 'grotto', E: { x: 207, z: 131, R: 5.8, h: -20 }, X: { x: 134, z: 195, R: 5.8, h: -23 }, box: [124, 118, 218, 208], want: 11, heart: { kind: 'rift', R: 15.5 }, bag: ['crystals', 'natural', 'crystals', 'ruin', 'crystals', 'temple', 'natural'], names: 'The crystal rift' };
const D9 = { zone: 7, theme: 'grotto', E: { x: 91, z: 194, R: 5.8, h: -28 }, X: { x: 18, z: 194, R: 5.8, h: -29.5 }, box: [8, 118, 100, 206], want: 10, heart: { kind: 'lake', R: 15.5 }, bag: ['pond', 'grove', 'temple', 'pond', 'natural', 'cistern', 'grove'], names: FLOOR_NAMES.grotto };
const SHAFT = { x: 112, z: 84, r: 7.4, top: -3, low: -11 }, HALL = { x: 72, z: 238, R: 17, h: -36, ante: { x: 42, z: 238, r: 6.4 } };
// the same shaft as under the old catacombs, a quarter turned: in from the south, out to the east
const SPIRAL = (() => { const { x, z, top, low } = SHAFT, p = [[x + 1, z + 11, 1.6, top], [x + 0.8, z + 7.4, 1.6, top]], n = 11; for (let i = 0; i <= n; i++) { const a = 1.571 + 0.14 + i / n * 4.25; const o = [1.2, 0.5][i] || 0.15; p.push([x + Math.cos(a) * (5.7 + o), z + Math.sin(a) * (5.7 + o), 1.5 + o, mix(top, low, i / n)]); } return p; })();

function between() {
  const { x: sx, z: sz, top, low, r } = SHAFT, h = HALL.h, A = HALL.ante, M = { ...VAULT, look: 'marble' }, m = { zone: 9 };
  const s2a = tube([[93, 88, 1.9, top], [97.5, 94.5, 1.8, top], [104, 99.4, 1.8, top], [110.6, 99.2, 1.8, top], [sx + 1, 95, 1.7, top], [sx + 0.7, sz + 5, 1.6, top]], { ...CAVE, wob: 0.3, zone: 2, look: 'earth', timber: true });
  const s2b = tube([[sx + 4, sz + 1.2, 1.9, low], [121.5, 86, 1.8, low], [127, 84.8, 1.8, low - 0.4], [133, 84, 1.9, D7.E.h]], { ...VAULT, zone: 2, look: 'mossy' });
  const s4 = tube([[208, 86, 2, -14], [208, 92, 1.9, -14], [204.6, 98, 1.9, -15.7], [206, 104, 1.9, -16.2], [211, 109, 1.9, -17.8], [211, 116, 1.9, -18.4], [207.4, 122, 1.9, -20], [207, 129, 2, -20]], { ...CAVE, wob: 0.3, zone: 4, look: 'earth', timber: true });
  const s6 = tube([[132, 195, 2, -23], [126, 195, 1.9, -23], [120, 191, 1.9, -24.9], [114, 190.6, 1.9, -25.3], [108, 194, 1.9, -27], [103, 196, 1.9, -28], [93, 194, 2, -28]], { ...VAULT, zone: 6, look: 'mossy', steps: true });
  const s8 = tube([[18, 196, 2.3, -29.5], [18, 203, 2.3, -29.5], [18, 212, 2.4, -32.6], [18.6, 217, 2.4, -32.8], [21, 226, 2.4, -35.4], [27, 234, 2.5, h], [36, 238, 2.5, h]], { ...M, zone: 8, spring: 2.8, rise: 1.8, steps: true });
  const pass = tube([[A.x + 3, A.z, 2.1, h], [HALL.x - 14, HALL.z, 2.1, h]], { ...M, ...m, spring: 2.6, rise: 1.2 });
  const out = tube([[HALL.x + 14, HALL.z, 1.5, h], [HALL.x + 17.6, HALL.z, 1.5, h], [HALL.x + 25, HALL.z, 1.5, h - 3.3]], { ...M, ...m, spring: 2.1, rise: 0.8, steps: true });
  return { parts: [s2a, round(sx, sz, r, { zone: 2, h: low, look: 'mossy', cliff: 'mossy', spring: 9.6, rise: 3.4 }), s2b, s4, s6, s8, round(A.x, A.z, A.r, { ...m, h, look: 'marble', spring: 2.8, rise: 2.2 }), pass, round(HALL.x, HALL.z, HALL.R, { ...m, h, look: 'marble', spring: 5.6, rise: 6.2 }), out],
    // a ring of dark water round the arena, two dry ways over it
    pools: [{ box: [HALL.x - 16, HALL.z - 16, HALL.x + 16, HALL.z + 16], d: (x, z) => 1.05 - Math.abs(Math.hypot(x - HALL.x, z - HALL.z) - 14), bottom: h - 0.42, bank: 0.95, y: h - 0.12, wob: 0, zone: 9 }],
    decks: [{ ...tube(SPIRAL, { rise: 0 }), edge: 0.35, zone: 2 }], dry: [-1, 1].map(s => ({ ...tube([[HALL.x + s * 11.5, HALL.z, 1.5, h], [HALL.x + s * 16.4, HALL.z, 1.5, h]], { rise: 0 }), edge: 0.4, zone: 9 })),
    stairs: [s6, s8, out], tunnels: { 2: [s2a, s2b], 4: [s4], 6: [s6], 8: [s8], 9: [pass] } };
}

// ---- the great place in the middle of a floor: what is dug there, on top of the round it lies in. Its own way round: o.turn
const spin = o => { const c = Math.cos(o.turn), s = Math.sin(o.turn); return (a, b) => [o.x + a * c - b * s, o.z + a * s + b * c]; };
function heartOf(l) {
  const o = l.rooms.find(q => q.heart), { x, z, h, zone = l.zone } = o, P = spin(o), t = (pts, edge) => ({ ...tube(pts.map(([a, b, w, y]) => [...P(a, b), w, h + y]), { rise: 0 }), edge, zone });
  if (o.kind === 'pit') return { pools: [{ ...round(x, z, 9.4, { h: 0 }), bottom: h - 2.7, bank: 6.4, y: -99, wob: 0.7, zone }], decks: [] };
  if (o.kind === 'forest') { const [a, b] = P(5.5, 3); return { pools: [{ ...round(a, b, 3.4, { h: 0 }), bottom: h - 0.7, bank: 2.2, y: h - 0.2, wob: 0.6, zone }], decks: [] }; }
  // the rift: water at the bottom, a rock bridge over it, a path up out of it on either side
  if (o.kind === 'rift') return { pools: [{ ...t([[-11.5, 0.8, 1.2, 0], [-6, -0.6, 2.9, 0], [0, 0, 3, 0], [6, 0.6, 2.9, 0], [11.5, -0.8, 1.2, 0]], 0), bottom: h - 4.3, bank: 1.3, y: h - 3.9, wob: 0.5, zone }],
    decks: [t([[0.4, -6.4, 1.5, 0], [0, -2, 1.15, 0.22], [0, 2, 1.15, 0.22], [-0.4, 6.4, 1.5, 0]], 0.5), t([[1.9, -1.4, 1, -4.3], [2, 0.8, 1, -4.1], [5.2, 3.3, 1, -2.2], [9.2, 5.6, 1.2, 0]], 0.6), t([[-1.9, 1.4, 1, -4.3], [-2, -0.8, 1, -4.1], [-5.2, -3.3, 1, -2.2], [-9.2, -5.6, 1.2, 0]], 0.6)] };
  // the lake: an island in it, two causeways out to that
  return { pools: [{ ...round(x, z, 11.2, { h: 0 }), bottom: h - 1.15, bank: 3.4, y: h - 0.14, wob: 0.8, zone, deep: 2 }],
    decks: [{ ...round(x, z, 2.7, { h: h + 0.2 }), edge: 1.6, zone }, t([[-13, 1.5, 1.2, 0], [-8, -1, 1, 0.08], [-2, 0, 1.1, 0.2]], 0.9), t([[13, -1.5, 1.2, 0], [8, 1.2, 1, 0.08], [2, 0, 1.1, 0.2]], 0.9)] };
}

export function makeDeepWorld(seed) { let w; for (let k = 0; k < 6; k++) { w = dig(seed, k); if (w.whole) break; } return w; }
function dig(seed, go) {
  const rand = random((seed ^ 0x6d2f) + go * 7919 >>> 0), low = [D6, D7, D8, D9].map(d => warren(rand, d)), hearts = low.map(heartOf), mid = between();
  const S = new Shape({ W, H, n0: [seed % 97, seed % 89], hill: () => 0, holes: [], parts: [...low.flatMap(l => l.parts), ...mid.parts], columns: [], pools: [...hearts.flatMap(q => q.pools), ...low.flatMap(l => l.pools), ...mid.pools], decks: [...hearts.flatMap(q => q.decks), ...mid.decks, ...mid.dry], faces: [] });
  const w = { free: S, first: 6, last: 10, props: [], glows: [], rails: [], rocks: [], pillars: [], torches: [], arches: [], stairs: mid.stairs, stairDecks: mid.decks.map(d => ({ ...d, look: 'mossy' })), walls: [], trees: [], graves: [], paths: [], tracks: [], house: null, yard: 0, drips: [5, 7], top: () => 0, mirrors: [],
    boxes: [null, [4, 6, 102, 100], [88, 74, 138, 104], [122, 6, 220, 100], [198, 78, 218, 134], [122, 116, 220, 210], [88, 184, 138, 202], [4, 116, 104, 210], [10, 188, 42, 246], [32, 216, 104, 260]] };
  const D = dressing(w, S), { solids, block, hand, ring } = D;
  low.forEach((l, i) => dressCaves(hand(l.zone), l, hearts[i], { w, S, rand, ring, block }));
  dressHall(hand(9), rand, ring); dressStairs(hand, w, mid, block);
  budget(w, S, 6);
  const N = settle(w, S, solids, rand, [D6.E.x, D6.E.z]), { at } = N;
  const whole = [...low.flatMap(l => l.rooms), { x: HALL.x, z: HALL.z, R: HALL.R }].every(N.reach);
  const floors = [D6, D7, D8, D9].map((d, i) => ({ depth: 6 + i, theme: d.theme, name: d.names, lift: d.E.h, start: [d.E.x, d.E.z], yaw: [0.8, -1.9, -2.4, -1.2][i], ...caveFolk(at, low[i], hearts[i], 5 + i, S) }));
  floors.push({ depth: 10, theme: 'hall', name: 'The Drowned Hall', lift: HALL.h, start: [HALL.ante.x, HALL.ante.z], yaw: Math.PI / 2, arena: { c: Math.floor(HALL.x), r: Math.floor(HALL.z) }, ...hallFolk(at) });
  stretch(w, S, rand, floors, [[SHAFT.top, SHAFT.low, SHAFT.x + 1, SHAFT.z + 11, 126, 85], [-14, -20, 208, 90, 207, 125], [-23, -28, 128, 195, 100, 195.6], [-29.5, HALL.h, 18, 200, 34, 237.4]]);
  const down = { x: HALL.x + 22.4, z: HALL.z, nx: -1, nz: 0, down: true, zone: 9 };
  return Object.assign(w, { whole, rooms: low.flatMap(l => l.rooms.map(o => ({ zone: l.zone, kind: o.kind, x: o.x, z: o.z, R: o.R, h: o.h, heart: !!o.heart }))), tries: go + 1, rows: N.g.map(r => r.join('')), extra: { free: S, solids, shut: N.shut, zone: N.zone, stairs: [{ c: Math.floor(down.x), r: Math.floor(HALL.z), down: true }] }, down });
}

// ------------------------------------------------------------------ what stands about
function dressCaves(L, l, heart, { w, S, rand, ring, block }) {
  const { add, wallside, glow, fire, pillar } = L, built = new Set(['ossuary', 'cistern', 'niches']), mine = l.zone === 1;
  dressWarren(L, { ...l, nooks: [], tunnels: [], rooms: l.rooms.filter(o => built.has(o.kind)) }, rand, ring);
  l.rooms.forEach((o, i) => {
    if (built.has(o.kind)) return;
    const used = [], door = (x, z, m = 1.9) => o.doors.some(([dx, dz]) => { const a = (x - o.x) * dx + (z - o.z) * dz; return a > 0 && Math.abs((x - o.x) * dz - (z - o.z) * dx) < m; });
    const free = (x, z, r) => L.wall(x, z) > r && !door(x, z, 1.4 + r) && !used.some(u => Math.hypot(u[0] - x, u[1] - z) < u[2] + r), take = (x, z, r) => used.push([x, z, r]);
    // n things along the wall, off metres from it; or anywhere on the floor
    const along = (n, r, off, f) => { const a0 = rand() * 6.28; for (let k = 0, m = 0; k < n * 3 && m < n; k++) { const a = a0 + k / n * 6.283 + (k >= n ? rand() : 0), d = off + rand() * 0.4, p = L.against(o.x + Math.cos(a) * o.R * 0.75, o.z + Math.sin(a) * o.R * 0.75, d); if (Math.hypot(p.x - o.x, p.z - o.z) > o.R + 1.4 || door(p.x, p.z, 1.3 + r) || used.some(u => Math.hypot(u[0] - p.x, u[1] - p.z) < u[2] + r)) continue; take(p.x, p.z, r); f(p, m++); } };
    const about = (n, r, f, far = 0.85) => { for (let k = 0, m = 0; k < n * 14 && m < n; k++) { const a = rand() * 6.28, d = Math.sqrt(rand()) * o.R * far, x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d; if (!free(x, z, r + 0.5) || S.water(x, z) > S.ground(x, z) - 0.05) continue; take(x, z, r); f(x, z, m++); } };
    const shrooms = n => along(n, 0.5, 0.45, p => add(rand() < 0.35 ? 'shroom' : 'shrooms', p.x, p.z, rand() * 6, 0.8 + rand() * 0.9));
    // a cluster of crystals and its light
    const cluster = (p, v, s, lit) => { add('crystal', p.x, p.z, rand() * 6, s * v); for (const e of [-1, 1]) { const q = L.against(p.x + e * p.nz * (0.9 + rand() * 0.5), p.z - e * p.nx * (0.9 + rand() * 0.5), 0.5 + rand() * 0.3); add('crystal', q.x, q.z, rand() * 6, (0.5 + rand() * 0.4) * v); } if (lit) glow(p.x + p.nx, p.z + p.nz, 1.7, v > 0 ? VIOLET : BLUE, 2.4, 0, 15); };
    const lamp = (n = 1) => { for (let k = 0, m = 0; k < 30 && m < n; k++) { const a = o.turn + k * 2.4, p = L.against(o.x + Math.cos(a) * o.R * 0.75, o.z + Math.sin(a) * o.R * 0.75, 0.02); if (door(p.x, p.z, 1.8) || used.some(u => Math.hypot(u[0] - p.x, u[1] - p.z) < u[2] + 0.7)) continue; L.torch(p.x, p.z); take(p.x, p.z, 3); m++; } };
    if (o.kind === 'pit') {
      // the pit the miners left: a cart and the last crates at the bottom, fires on its rim
      add('cart', o.x + 0.6, o.z - 0.4, rand() * 6); take(o.x, o.z, 1.6); const P = spin(o); for (const [a, b, v] of [[-2.8, 2, -1], [2.6, 2.4, 1], [0.5, -3, -1]]) { const [x, z] = P(a, b); add('crystal', x, z, rand() * 6, (0.8 + rand() * 0.4) * v); take(x, z, 0.6); } glow(o.x, o.z, 1.4, BLUE, 1.5, 0, 14);
      for (const a of [0.6, 3.7]) { const [x, z] = P(Math.cos(a) * 10.6, Math.sin(a) * 10.6); if (free(x, z, 0.6)) { fire(x, z); take(x, z, 0.7); } }
      along(9, 0.9, 0.75, p => { const t = rand(); add(t < 0.35 ? 'stack' : t < 0.65 ? 'crate' : t < 0.85 ? 'barrel' : 'rubble', p.x, p.z, p.yaw); }); glow(o.x, o.z, 5.5, LANTERN, 2.6, 0, 27); lamp(3);
    } else if (o.kind === 'forest') {
      about(13, 0.9, (x, z, n) => { const s = n < 4 ? 1.25 + rand() * 0.4 : 0.6 + rand() * 0.5; add('bigshroom', x, z, rand() * 6, s); if (n < 5) glow(x + 1.1, z + 0.6, 2.4 * s, n % 2 ? TEAL : [0.35, 0.75, 1], 1.5, 0, 17); }, 0.88);
      shrooms(16); about(14, 0.3, (x, z) => add('shrooms', x, z, rand() * 6, 0.8 + rand())); glow(o.x, o.z, 7, TEAL, 1.7, 0, 27);
    } else if (o.kind === 'rift') {
      let v = 1; along(8, 1.1, 0.9, (p, n) => { v = -v; cluster(p, v, 1.3 + rand() * 0.8, n < 6); }); const P = spin(o);
      for (const [a, b] of [[-4, 0.4], [4.5, -0.4]]) { const [x, z] = P(a, b); glow(x, z, 1, a < 0 ? VIOLET : BLUE, 2.2, 0, 13); }
      glow(o.x, o.z, 6.5, [0.55, 0.65, 1], 3.6, 0, 28);
    } else if (o.kind === 'lake') {
      add('crystal', o.x + 1.2, o.z + 0.9, 0, 1.3); glow(o.x, o.z, 2, VIOLET, 1.3, 0, 13); w.beam = { x: o.x - 1.4, z: o.z - 0.6, r: 2.2, zone: l.zone }; glow(o.x - 1.4, o.z, 7, [0.55, 0.68, 1], 3.8, 0, 32);
      let v = -1; along(5, 1, 0.8, (p, n) => { v = -v; cluster(p, v, 1 + rand() * 0.6, n < 3); }); shrooms(14); lamp(2);
    } else if (o.kind === 'mine') {
      along(1, 1.3, 1.1, p => add('cart', p.x, p.z, p.yaw + Math.PI / 2)); along(6, 0.8, 0.6, p => { const t = rand(); add(t < 0.3 ? 'crate' : t < 0.5 ? 'stack' : t < 0.75 ? 'barrel' : 'rubble', p.x, p.z, p.yaw); });
      if (rand() < 0.5) along(1, 0.8, 0.6, p => cluster(p, -1, 0.8, true)); glow(o.x, o.z, 2.6, LANTERN, 1.7, 0, 15); lamp();
    } else if (o.kind === 'mushrooms') { if (o.R > 5.6) about(2, 0.7, (x, z) => add('bigshroom', x, z, rand() * 6, 0.55 + rand() * 0.3), 0.6); shrooms(Math.round(o.R * 2)); glow(o.x, o.z, 1.8, TEAL, 1.6, 0, 15); }
    else if (o.kind === 'grove') { shrooms(Math.round(o.R * 1.8)); about(1, 0.7, (x, z) => add('bigshroom', x, z, rand() * 6, 0.6)); glow(o.x, o.z, 1.6, [0.45, 0.6, 1], 1.6, 0, 15); }
    else if (o.kind === 'crystals') { const v = rand() < 0.5 ? 1 : -1; along(4, 1, 0.8, (p, n) => cluster(p, n === 3 ? -v : v, 0.9 + rand() * 0.8, n < 2)); }
    else if (o.kind === 'pond') { shrooms(5); along(2, 0.9, 0.7, (p, n) => cluster(p, -1, 0.9, !n)); lamp(); }
    else if (o.kind === 'ruin') { ring(o.x, o.z, o.R * 0.55, o.R * 0.55, 6, o.turn, (x, z) => { if (!free(x, z, 0.7)) return; if (rand() < 0.55) pillar(x, z, 0.38); else add('column', x, z, rand() * 6); take(x, z, 0.7); }); along(3, 0.6, 0.6, p => add('rubble', p.x, p.z, rand() * 6, 1.3)); along(2, 0.6, 0.65, p => add('statue', p.x, p.z, p.yaw)); glow(o.x, o.z, 2, [0.6, 0.85, 0.5], 1.1, 0, 14); lamp(); }
    else if (o.kind === 'temple') { ring(o.x, o.z, o.R * 0.68, o.R * 0.68, 6, o.turn, (x, z) => { if (free(x, z, 0.6)) { pillar(x, z, 0.36); take(x, z, 0.6); } }); along(4, 0.7, 0.65, p => add('statue', p.x, p.z, p.yaw)); glow(o.x, o.z, 3, [1, 0.72, 0.3], 1.7, 0, 15); along(2, 0.6, 0.65, p => { add('brazier', p.x, p.z, 0, -1); glow(p.x + p.nx * 0.3, p.z + p.nz * 0.3, 1.5, COLD, 1.4); }); }
    else { along(4, 0.6, 0.6, p => add(rand() < 0.5 ? 'rubble' : 'heap', p.x, p.z, rand() * 6)); if (!mine) shrooms(4); glow(o.x, o.z, 2.2, mine ? LANTERN : [0.5, 0.7, 0.9], 1.3, 0, 13); lamp(i < 2 ? 2 : 1); }
    // where you arrive: the way you came has fallen in behind you
    if (mine && !i) { for (const [a, s] of [[3.6, 1.6], [3.9, 1.9], [4.2, 1.5], [3.75, 1.2]]) { const p = L.against(o.x + Math.cos(a) * 5, o.z + Math.sin(a) * 5, 0.5); add('rubble', p.x, p.z, a * 3, s); } }
  });
  // the tunnels: timbers and rails in the mine, now and then a torch
  for (const t of l.tunnels) {
    const n = t.P.length, a = t.ends[0] + 1, b = n - 2 - t.ends[1]; let s = rand() < 0.5 ? 1 : -1;
    if (l.theme === 'burrow') for (let i = Math.round(a + 0.5); i < b; i += mine ? 3 : 5) { L.arch(t, i); w.arches[w.arches.length - 1].timber = true; }
    if (mine && b - a > 6 && rand() < 0.75) { w.tracks.push({ P: t.P.slice(Math.max(0, Math.round(a - 3)), Math.min(n, Math.round(b + 4))), zone: l.zone }); if (rand() < 0.4) { const i = Math.round(mix(a, b, 0.5)), p = t.P[i], q = t.P[i + 1]; if (p[2] > 1.7) add('rubble', p[0] + (q[1] - p[1]) * 1.2, p[1] - (q[0] - p[0]) * 1.2, rand() * 6); } }
    for (let i = Math.round(a + 2.5); i < b - 1; i += mine ? 11 : 14) { const p = t.P[i], q = t.P[i + 1], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; L.torch(p[0] - (q[1] - p[1]) / d * s * 1.4, p[1] + (q[0] - p[0]) / d * s * 1.4); s = -s; }
    if (l.zone === 3 && b - a > 7) { const i = Math.round(mix(a, b, 0.3 + rand() * 0.4)), p = t.P[i]; const k = wallside('shrooms', p[0] + 0.4, p[1] + 0.4, 0.4, 1.3); glow(k.x + k.nx * 0.5, k.z + k.nz * 0.5, 0.9, TEAL, 0.8, 0, 8); }
    if (l.zone === 5 && b - a > 7) { const i = Math.round(mix(a, b, 0.3 + rand() * 0.4)), p = t.P[i], v = rand() < 0.5 ? 1 : -1, k = wallside('crystal', p[0] + 0.4, p[1] + 0.4, 0.45, 0.7 * v); glow(k.x + k.nx * 0.6, k.z + k.nz * 0.6, 1.1, v > 0 ? VIOLET : BLUE, 0.9, 0, 9); }
  }
  dropRocks(w, S, rand, block, { zone: l.zone, box: l.box, decks: heart.decks, tries: 4000, most: mine ? 45 : 70, looks: ['cave', 'earth'] });
}
function dressHall(L, rand, ring) {
  const { x, z, ante: A } = HALL;
  // columns round the arena, crystals between the statues along its wall, cold fires: all of it in blue
  ring(x, z, 11.4, 11.4, 8, Math.PI / 8, (a, b) => L.pillar(a, b, 0.6));
  ring(x, z, 16, 16, 16, Math.PI / 16, (a, b, t) => { const i = Math.round((t - Math.PI / 16) / (Math.PI / 8)); if (i % 2) L.wallside('statue', a, b, 0.75); else { const p = L.wallside('crystal', a, b, 0.6, (1 + rand() * 0.5) * (i % 4 ? 1 : -1)); if (i % 4 === 0) L.glow(p.x + p.nx, p.z + p.nz, 1.8, BLUE, 1.2, 0, 12); } });
  ring(x, z, 16.4, 16.4, 8, Math.PI / 8, (a, b) => L.torch(a, b));
  for (let i = 0; i < 4; i++) L.add('carpet', x - 15.4 + i * 3, z, Math.PI / 2);
  ring(x, z, 7, 7, 4, Math.PI / 4, (a, b) => L.glow(a, b, 4.6, [0.6, 0.74, 1], 2.8, 0, 24)); for (const s of [-1, 1]) L.fire(x + 15.2, z + s * 3.6, 1);
  L.add('altar', A.x, A.z - 5.2, 0); L.glow(A.x, A.z, 2.4, WARM, 1.3); for (const s of [-1, 1]) { L.torch(A.x - 1, A.z + s * 6.4); L.wallside('statue', A.x + 5, A.z + s * 4, 0.7); }
  for (let i = 0; i < 2; i++) L.add('carpet', A.x + 5.2 + i * 3, z, Math.PI / 2);
}
function dressStairs(hand, w, mid, block) {
  for (const z of [2, 4, 6, 8]) { const L = hand(z); let s = 1; for (const t of mid.tunnels[z]) { const wide = t.P[5][2]; for (let i = 3; i < t.P.length - 3; i += 4) { L.arch(t, i); if (t.timber) w.arches[w.arches.length - 1].timber = true; } for (let i = 5; i < t.P.length - 4; i += 7) { const p = t.P[i], q = t.P[i + 1], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; L.torch(p[0] - (q[1] - p[1]) / d * s * (wide - 0.3), p[1] + (q[0] - p[0]) / d * s * (wide - 0.3)); s = -s; } } }
  const L = hand(2); shaftRail(w, block, mid.decks[0].P.slice(3), SHAFT, [1.5, 0.9], 2, 'mossy');
  L.fire(SHAFT.x, SHAFT.z); L.glow(SHAFT.x, SHAFT.z, 9.5, [1, 0.7, 0.4], 2.6, 0, 24); for (const a of [2.5, 4, 5.5, 0.9]) L.torch(SHAFT.x + Math.cos(a) * 7.2, SHAFT.z + Math.sin(a) * 7.2);
}

// ------------------------------------------------------------------ who and what waits there
function caveFolk(at, l, heart, depth, S) {
  const eels = [...heart.pools, ...l.pools].reduce((n, p) => n + (p.deep || 0), 0), f = lowFolk(at, l, depth, eels * threat('lurker', false, depth + 1)), o = l.rooms.find(q => q.heart), { rand, near, lay } = at, P = spin(o);
  // something lives in the deep water
  for (const p of [...heart.pools, ...l.pools]) for (let k = 0; k < (p.deep || 0); k++) { const cx = (p.box[0] + p.box[2]) / 2, cz = (p.box[1] + p.box[3]) / 2, r = (p.box[2] - p.box[0]) / 2 * 0.55, a = rand() * 6.28 + k * 3.1, q = near(cx + Math.cos(a) * r, cz + Math.sin(a) * r); if (q && S.water(q.c + 0.5, q.r + 0.5) - S.ground(q.c + 0.5, q.r + 0.5) > 0.5) f.monsters.push({ c: q.c, r: q.r, kind: 'lurker' }); }
  // the treasure of the great place
  const [x, z] = o.kind === 'rift' ? P(-2.6, 0.6) : o.kind === 'lake' ? [o.x - 0.9, o.z + 0.4] : o.kind === 'pit' ? P(-1.2, -2.2) : P(-4, -4), c = lay(x, z, 'chest', depth, o.kind === 'rift' ? 'cache' : 'chest'); if (c) { c.zone = l.zone; f.loot.push(c); }
  return f;
}
function hallFolk({ lay }) {
  const A = HALL.ante; return { monsters: [{ c: Math.floor(HALL.x), r: Math.floor(HALL.z) - 1, kind: 'knight', yaw: -Math.PI / 2, boss: true }], loot: [lay(A.x - 2, A.z - 4, 'chest', 9, 'cache'), lay(A.x + 2.4, A.z - 4, 'remains', 9), lay(A.x - 2, A.z + 4.6, 'urn', 9), lay(A.x + 2, A.z + 4.6, 'urn', 9)].map(q => q && { ...q, zone: 9 }) };
}
