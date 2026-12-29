// Floors 1 to 5 as one world without squares (free.js): what lies where, what stands in it and who waits there. The graveyard on
// its hill; from the mausoleum a winding stair to the old catacombs; from their shrine a deep round shaft with the stair along its
// wall to the burial tunnels; a mossy stair to the crypts; a broad one to the Gilded Hall. The burial tunnels and the crypts are
// dug anew from the seed for every expedition. Every floor and every stair is a zone, numbered like world.js does (floors odd).
import { Shape, round, oval, tube, noise, random } from './free.js';
import { FLOOR_NAMES } from './floors.js';
import { mix, ease, VAULT, CAVE, TEAL, VIOLET, BLUE, WARM, recess, warren, dressing, dressWarren, dropRocks, settle, stretch, lowFolk, shaftRail } from './freekit.js';
import { makeDeepWorld } from './freedeep.js';

const OX = 104, OZ = 8;      // (the old catacombs keep their own numbers, from this corner of the map)
const W = 208, H = 252;

// ------------------------------------------------------------------ 1: the graveyard
const TOMB = { x: 78, z: 22, r: 5.1, in: 3.9, h: 7.3 };            // the mausoleum
const hill = (x, z) => { const e = ease((14 - Math.hypot(x - TOMB.x, z - TOMB.z)) / 7), b = ease((8 - Math.hypot(x - 31, z - 34)) / 5), h = 4.7 + 2.5 * ease((x - 30) / 42) + 0.75 * noise(x * 0.075 + 3, z * 0.075 + 8) + 0.12 * noise(x * 0.4, z * 0.4); return mix(mix(h, 4.7, b), TOMB.h, e); };
const PATHS = [[[29, 34, 1.3], [38, 37, 1.1], [47, 32.5, 1.1], [57, 31, 1.1], [66, 24.5, 1.2], [73.4, 22, 1.4]], [[47, 32.5, 0.8], [52, 38, 0.8], [59, 43, 1.6]], [[57, 31, 0.8], [55, 23, 0.8], [51, 15.5, 0.8]]].map(p => tube(p.map(([x, z, w]) => [x, z, w, 0]), { rise: 0 }));
const yardParts = () => {
  const Y = { open: true, look: 'yard', rise: 0, zone: 1 }, T = { zone: 1, look: 'ashlar' };
  return { parts: [round(39, 34, 13, { ...Y, h: 0 }), round(56, 28, 17, { ...Y, h: 0 }), round(60, 41, 13, { ...Y, h: 0 }), round(70, 22, 11, { ...Y, h: 0 }),
    round(TOMB.x, TOMB.z, TOMB.in, { ...T, h: TOMB.h, spring: 2.6, rise: 2.3 }), tube([[76, 22, 1.05, TOMB.h], [71.6, 22, 1.05, TOMB.h]], { ...T, spring: 2.1, rise: 0.55 })],
  holes: [{ ...round(TOMB.x, TOMB.z, TOMB.r, { h: 0 }), house: true }, ...[[[43, 23, 0.36], [47, 21.5, 0.36], [50, 22.6, 0.36]], [[35, 42.5, 0.34], [39, 43.6, 0.34]], [[64, 34.5, 0.38], [67.4, 36.4, 0.38], [68.4, 40, 0.38]], [[48, 42.6, 0.34], [50, 46, 0.34]], [[62, 14.5, 0.36], [58.5, 17, 0.36]]].map(p => tube(p.map(([x, z, w]) => [x, z, w, 0]), { rise: 0 }))] };
};
// how high a wall out there stands: the mausoleum's, the yard's, and what is left of others
export function topAt(S, x, z) {
  if (Math.hypot(x - TOMB.x, z - TOMB.z) < TOMB.r + 0.8) return TOMB.h + 3.7;
  for (const h of S.holes) if (!h.house && h.d(x, z, {}) > -0.9) return hill(x, z) + 0.75 + 0.55 * noise(x * 0.9 + 5, z * 0.9);
  return hill(x, z) + 2.35 + 0.18 * noise(x * 0.5, z * 0.5);
}

// ------------------------------------------------------------------ 2: the old catacombs
// The gallery winds down from the foot of the stairs to a round ossuary. West: a rough tunnel through a mushroom cave. East: a
// pillared oval crypt, and a balcony over the great cavern with a path down along its wall. Beyond the lake a rock bridge crosses a
// rift; past it the cave opens on the mountainside, and west of it lies the shrine where the way goes on down.
function oldCatacombs() {
  const C = CAVE, V = VAULT, z3 = { zone: 3 }, sh = p => p.map(([x, z, ...o]) => [x + OX, z + OZ, ...o]);
  const R = (x, z, r, o) => round(x + OX, z + OZ, r, { ...z3, ...o }), O = (x, z, a, b, o) => oval(x + OX, z + OZ, a, b, { ...z3, ...o }), T = (p, o) => tube(sh(p), { ...z3, ...o });
  const gallery = T([[15, 14, 1.9, 0], [24, 11, 1.9, -0.1], [33, 14, 1.8, -0.5], [38, 22, 1.8, -0.9], [35, 31, 1.8, -1.3], [30, 39, 2, -1.5]], { ...V, look: 'brick' });
  const east = T([[34, 45, 1.9, -1.5], [43, 48, 1.8, -1.6], [51, 44, 1.8, -2.1], [60, 36, 1.9, -2.5]], { ...V, look: 'ashlar' });
  const down = T([[67, 38, 2, -2.5], [70, 46, 1.9, -2.5], [67, 55, 2.1, -2.5]], { ...V, look: 'mossy' });
  const nooks = [recess(0.3, gallery, 1, 'ossuary'), recess(0.45, gallery, -1, 'ossuary'), recess(0.62, gallery, 1, 'ossuary'), recess(0.78, gallery, -1, 'ossuary'), recess(0.4, east, 1, 'ossuary'), recess(0.68, east, -1, 'ossuary')];
  const parts = [
    R(15, 14, 5, { h: 0, spring: 2.4, rise: 2.2, look: 'fresco' }), gallery, ...nooks,
    R(29, 45, 7.6, { h: -1.5, spring: 2.5, rise: 3.8, look: 'ossuary' }),
    T([[23, 47, 2.1, -1.5], [16, 50, 2, -2.3], [11, 57, 2.4, -3.4], [13, 66, 2, -4.5], [21, 71, 2.1, -5.5], [30, 74, 2.6, -6.4]], C),
    O(11, 57, 7, 6, { ...C, h: -3.4, wob: 1, rise: 3.2, look: 'cave' }),
    east, O(68, 31, 11.5, 8.8, { h: -2.5, spring: 3, rise: 3.4, look: 'ashlar' }),
    T([[77, 27, 1.5, -2.5], [82, 24, 1.5, -2.5]], { ...V, spring: 2.1, rise: 0.8, look: 'marble' }), R(86, 22, 4.4, { h: -2.5, spring: 2.6, rise: 2.4, look: 'marble' }),
    down,
    R(49, 70, 15, { ...C, h: -6.5, wob: 1.5, spring: 2.4, rise: 8.5 }), R(62, 66, 12.5, { ...C, h: -6.3, wob: 1.2, spring: 2.6, rise: 8 }), R(36, 76, 10, { ...C, h: -6.6, wob: 1.4, rise: 5.5 }),
    R(58, 88, 8.5, { ...C, h: -6.4, wob: 1.1, rise: 4.8 }), T([[56, 78, 4, -6.4], [58, 88, 4, -6.4]], { ...C, rise: 4 }),
    T([[60, 93, 2.6, -6.2], [63, 99, 2.4, -5.6], [64, 106, 3, -5]], { ...C, rise: 2 }),
    T([[52, 89, 2.2, -6.5], [42, 93, 2, -6.3], [33, 95, 2, -6], [26, 95, 2, -6]], C), R(23, 95, 5, { h: -6, spring: 2.5, rise: 3, look: 'marble' }),
    { look: 'rock', zone: 3, box: [OX, OZ, OX, OZ], half: 1, rise: 0, d: () => -99 },          // out on the mountain
  ];
  const deck = (pts, edge) => ({ ...T(pts, { rise: 0 }), edge }), pool = (d, bottom, bank, y, wob) => ({ ...d, bottom, bank, y, wob });
  return { parts, nooks: nooks.map(p => p.at), tunnels: [gallery, east, down],
    columns: [{ x: 54, z: 61, r: 1.5 }, { x: 40, z: 66, r: 1.2 }, { x: 57, z: 73, r: 1.1 }, { x: 35, z: 80, r: 1 }, { x: 47, z: 80, r: 1.3 }, { x: 8, z: 59, r: 0.9 }].map(c => ({ ...c, x: c.x + OX, z: c.z + OZ })),
    pools: [pool(O(46, 71, 10, 7.5, { h: 0 }), -8, 4.5, -6.95), pool(R(12, 60, 2.6, { h: 0 }), -4, 1.6, -3.62, 0.5), pool(R(68, 31, 4.6, { h: 0 }), -3.4, 1.7, -99, 0),
      pool(T([[49.5, 87, 0.4, 0], [55, 88.5, 2.6, 0], [66, 88, 2.8, 0]], { rise: 0 }), -8.9, 1.3, -8.55, 0.6)],
    decks: [deck([[67, 53, 3, -2.5], [70.6, 58, 3.7, -2.6], [74.4, 65, 3.7, -3.8], [72.6, 73, 3.7, -5.1], [65, 79, 2.4, -6.3]], 1.1), deck([[59, 83, 1.3, -6.3], [59.6, 88, 1.1, -6.0], [60, 93, 1.3, -6.2]], 0.5),
      // (ways out of the rift, one on each side of the bridge)
      deck([[56.8, 88.4, 0.9, -8.7], [53, 88, 0.9, -7.7], [48.6, 87.6, 1, -6.4]], 0.7), deck([[62.4, 89, 0.8, -8.7], [64.2, 87.4, 0.8, -7.6], [64.6, 84.4, 0.9, -6.4]], 0.6),
      { ...R(47, 72, 1.6, { h: -6.55 }), edge: 1.8 }] };
}
const MEN = [
  [34, 15, 'skeleton'], [38, 24, 'skeleton'], [34, 33, 'zombie'], [25, 42, 'skeleton'], [32, 48, 'skeleton'], [28, 49, 'skeleton'], [22, 45, 'spider'],
  [9, 55, 'goblin'], [12, 54, 'goblin'], [14, 58, 'goblin'], [8, 62, 'orc'], [22, 72, 'spider'],
  [52, 44, 'zombie'], [62, 28, 'skeleton', 1], [74, 34, 'skeleton', 1], [73, 28, 'zombie'], [64, 35, 'bat'], [71, 32, 'bat'], [86, 20, 'brute'],
  [66, 56, 'bowman'], [60, 62, 'bandit'], [62, 60, 'bandit'], [40, 60, 'goblin'], [38, 62, 'goblin'], [42, 61, 'orc'], [55, 78, 'zombie'], [33, 72, 'zombie'], [44, 74, 'lurker'], [52, 66, 'bat'], [58, 69, 'bat'],
  [61, 106, 'bandit'], [66, 107, 'bowman'], [68, 105, 'bandit'], [40, 93, 'ghoul'], [24, 93, 'brute'],
];
const LOOT = [[12.5, 11.5, 'urn'], [31, 16.2, 'urn'], [23.6, 48.5, 'chest'], [35, 43, 'urn'], [6, 56, 'remains'], [15, 53, 'chest'], [76, 34, 'urn'], [60, 26, 'urn'], [87.5, 24, 'chest'], [85, 19.5, 'urn'], [47, 72, 'chest'], [65, 63, 'remains'], [30, 80, 'urn'], [71, 106, 'chest'], [57, 105, 'remains'], [21, 97, 'chest'], [20, 93, 'urn']];

// ------------------------------------------------------------------ 5: the Gilded Hall, and the stairs between
const HALL = { x: 156, z: 205, R: 17, h: -35, ante: { x: 127, z: 205, r: 6.4 } }, SHAFT = { x: 101, z: 98, r: 7.4, top: -6, low: -14.6 };
const D3 = { E: { x: 82, z: 82, R: 5.3, h: -15.6 }, X: { x: 28, z: 139, R: 5.8, h: -18.6 }, box: [10, 63, 89, 147], want: 11, theme: 'catacomb', zone: 5 }, D4 = { E: { x: 36, z: 176, R: 5.4, h: -25 }, X: { x: 91, z: 205, R: 6, h: -28.5 }, box: [8, 166, 98, 246], want: 12, theme: 'crypt', zone: 7 };
// (the steps reach a little into the wall all the way round: no crevice beside them to fall into)
const SPIRAL = (() => { const p = [[112, 99, 1.8, SHAFT.top], [108.4, 98.2, 1.7, SHAFT.top]], n = 11; for (let i = 0; i <= n; i++) { const a = 0.14 + i / n * 4.25; const o = [1.2, 0.5][i] || 0.15; p.push([SHAFT.x + Math.cos(a) * (5.7 + o), SHAFT.z + Math.sin(a) * (5.7 + o), 1.5 + o, mix(SHAFT.top, SHAFT.low, i / n)]); } return p; })();
function between() {
  const M = { ...VAULT, look: 'marble' }, A = HALL.ante;
  const s1 = tube([[79.5, 22, 1.35, 7.3], [84, 22, 1.5, 7.3], [88, 21, 1.7, 7.3], [94, 17.4, 1.8, 4.7], [97.6, 17, 1.8, 4.7], [104, 20.6, 1.8, 1.9], [107.4, 22.8, 1.8, 1.9], [112.4, 22, 1.9, 0], [117, 22, 1.9, 0]], { ...VAULT, zone: 2, look: 'ashlar', steps: true });
  const s2a = tube([[125, 102.6, 1.9, -6], [118, 100.6, 1.8, -6], [112, 99, 1.8, -6], [106, 98, 1.8, -6]], { ...VAULT, zone: 4, look: 'cobble' });
  const s2b = tube([[102.2, 94, 1.9, SHAFT.low], [103, 88.5, 1.8, SHAFT.low], [100.4, 82.4, 1.8, -14.9], [94, 80.4, 1.8, -15.3], [86, 82, 1.9, -15.6]], { ...VAULT, zone: 4, look: 'cobble' });
  const s3 = tube([[28, 141, 1.9, -18.6], [28, 148, 1.8, -18.6], [31.4, 154, 1.8, -21.2], [37, 156.6, 1.8, -21.8], [41, 161, 1.8, -23.6], [39.4, 167, 1.8, -25], [37, 174, 1.9, -25]], { ...VAULT, zone: 6, look: 'mossy', steps: true });
  const s4 = tube([[92, 205, 2.7, -28.5], [100, 205, 2.7, -28.5], [118.4, 205, 2.7, HALL.h], [125, 205, 2.7, HALL.h]], { ...M, zone: 8, spring: 3, rise: 2, steps: true });
  const out = tube([[HALL.x + 14, 205, 1.5, HALL.h], [HALL.x + 17.6, 205, 1.5, HALL.h], [HALL.x + 25, 205, 1.5, HALL.h - 3.3]], { ...M, zone: 9, spring: 2.1, rise: 0.8, steps: true });
  const pass = tube([[A.x + 3, 205, 2.1, HALL.h], [HALL.x - 14, 205, 2.1, HALL.h]], { ...M, zone: 9, spring: 2.6, rise: 1.2 });
  return { parts: [s1, s2a, round(SHAFT.x, SHAFT.z, SHAFT.r, { zone: 4, h: SHAFT.low, look: 'cobble', cliff: 'cobble', spring: 10.2, rise: 3.4 }), s2b, s3, s4,
    round(A.x, A.z, A.r, { zone: 9, h: HALL.h, look: 'marble', spring: 2.8, rise: 2.2 }), pass, round(HALL.x, HALL.z, HALL.R, { zone: 9, h: HALL.h, look: 'marble', spring: 5.2, rise: 5.6 }), out],
    decks: [{ ...tube(SPIRAL, { rise: 0 }), edge: 0.35, zone: 4 }], stairs: [s1, s3, s4, out], tunnels: { 2: [s1], 4: [s2a, s2b], 6: [s3], 8: [s4], 9: [pass] } };
}

// ------------------------------------------------------------------ all of it together
// (a layout with a place nobody can get to is dug again: the same way on every screen)
// first: the floor the stretch begins with (1, or 6: freedeep.js)
export function makeFreeWorld(seed, first = 1) { if (first === 6) return makeDeepWorld(seed); let w; for (let k = 0; k < 5; k++) { w = dig(seed, k); if (w.whole) break; } return w; }
function dig(seed, go) {
  const rand = random((seed ^ 0x3c1d) + go * 7919 >>> 0), yard = yardParts(), old = oldCatacombs(), low = [D3, D4].map(d => warren(rand, d)), mid = between();
  const S = new Shape({ W, H, n0: [OX, OZ], hill, holes: yard.holes, parts: [...yard.parts, ...old.parts, ...low.flatMap(l => l.parts), ...mid.parts], columns: old.columns, pools: [...old.pools, ...low.flatMap(l => l.pools)], decks: [...old.decks, ...mid.decks],
    faces: [{ box: [OX, OZ + 100, OX + 96, OZ + 124], z: x => OZ + 104 + 1.6 * Math.sin((x - OX) * 0.17) + 0.8 * Math.sin((x - OX) * 0.43 + 1), ledge: oval(64 + OX, 107 + OZ, 11, 6, { h: -5 }), part: yard.parts.length + old.parts.length - 1 }] });
  const w = { free: S, first: 1, last: 5, props: [], glows: [], rails: [], rocks: [], pillars: [], torches: [], arches: [], stairs: mid.stairs, stairDecks: mid.decks.map(d => ({ ...d, look: 'cobble' })), walls: [], trees: [], graves: [], paths: PATHS, house: TOMB, yard: 1, drips: [3], tracks: [], top: (x, z) => topAt(S, x, z),
    boxes: [null, [22, 6, 88, 60], [78, 10, 120, 32], [OX, OZ, OX + 96, OZ + 124], [84, 74, 130, 110], [6, 58, 92, 150], [20, 134, 50, 180], [4, 160, 102, 250], [84, 198, 132, 212], [116, 184, 190, 226]] };
  const { solids, block, hand, ring } = dressing(w, S);
  dressYard(hand(1), w, S, rand, block);
  dressOld(hand(3, OX, OZ), w, S, rand, block, ring, old);
  for (const l of low) dressWarren(hand(l.zone), l, rand, ring);
  dressHall(hand(9), rand, ring); dressStairs(hand, w, mid, rand, block);

  const { g, shut, zone, at, reach } = settle(w, S, solids, rand, [31, 34]);
  // is every room there to be walked into, and the knight's?
  const whole = [...low.flatMap(l => l.rooms), { x: HALL.x, z: HALL.z, R: HALL.R }, { x: 67 + OX, z: 107 + OZ, R: 3 }, { x: 86 + OX, z: 22 + OZ, R: 4 }, { x: 47 + OX, z: 59 + OZ, R: 5 }].every(reach);
  // ---- the floors, as the rest of the game knows them
  const E2 = [15 + OX, 14 + OZ];
  const floors = [
    { depth: 1, theme: 'surface', name: FLOOR_NAMES.surface, surface: true, lift: 5, start: [31, 34], yaw: 1.45, spots: [[31, 34], [31, 35.4], [31, 32.6], [32.6, 34.7], [32.6, 33.3], [30.2, 36.4], [30.2, 31.6], [34, 34]].map(([x, z]) => ({ x, z })), ...yardFolk(at) },
    { depth: 2, theme: 'first', name: FLOOR_NAMES.first, lift: 0, start: E2, yaw: 1.9, ...oldFolk(at) },
    { depth: 3, theme: 'catacomb', name: FLOOR_NAMES.catacomb, lift: D3.E.h, start: [D3.E.x, D3.E.z], yaw: 3.9, ...lowFolk(at, low[0], 2) },
    { depth: 4, theme: 'crypt', name: FLOOR_NAMES.crypt, lift: D4.E.h, start: [D4.E.x, D4.E.z], yaw: 0.6, ...lowFolk(at, low[1], 3) },
    { depth: 5, theme: 'hall', name: FLOOR_NAMES.hall, lift: HALL.h, start: [HALL.ante.x, HALL.ante.z], yaw: Math.PI / 2, arena: { c: Math.floor(HALL.x), r: Math.floor(HALL.z) }, ...hallFolk(at) },
  ];
  stretch(w, S, rand, floors, [[7.3, 0, 84, 22, 113, 22], [-6, -14.6, 121, 101, 90, 81], [-18.6, -25, 28, 145, 38, 171], [-28.5, -35, 97, 205, 121, 205]]);
  const down = { x: HALL.x + 22.4, z: 205, nx: -1, nz: 0, down: true, zone: 9 };
  return Object.assign(w, { whole, tries: go + 1, rows: g.map(r => r.join('')), extra: { free: S, solids, shut, zone, stairs: [{ c: Math.floor(down.x), r: 205, down: true }] }, down,
    mirrors: [[15, 9.6, 1, 1.6], [31, 52, 1, 1.6], [90, 21.6, 1.5, 1.9]].map(([x, z]) => { const p = S.against(x + OX, z + OZ, 0.1); return { ...p, h: S.ground(p.x + p.nx * 0.6, p.z + p.nz * 0.6), zone: 3 }; }) });
}

// ------------------------------------------------------------------ what stands about
const pathD = (x, z) => Math.max(...PATHS.map(p => p.d(x, z, {})));          // metres inside a path's edge
function dressYard(L, w, S, rand, block) {
  // graves in crooked rows, stone coffins, dead trees; nothing on the paths, before the gate or round the mausoleum
  const free = (x, z, m) => S.sky(x, z) > m && pathD(x, z) < -0.7 && Math.hypot(x - 31, z - 34) > 4.5 && Math.hypot(x - TOMB.x, z - TOMB.z) > 8.4;
  const used = [], put = (x, z, r) => { if (used.some(u => Math.hypot(u[0] - x, u[1] - z) < u[2] + r)) return false; used.push([x, z, r]); return true; };
  put(59, 43, 2.4); L.add('tomb', 59, 43, 0.7, 1.35); L.glow(59, 43, 1.7, [0.4, 0.55, 1], 0.9); L.add('candles', 57.6, 41.9);
  for (let k = 0, n = 0; k < 200 && n < 5; k++) { const x = 28 + rand() * 50, z = 12 + rand() * 40; if (free(x, z, 2.2) && put(x, z, 1.9)) { L.add('tomb', x, z, rand() * 6.28); n++; } }
  for (let k = 0, n = 0; k < 300 && n < 9; k++) { const x = 28 + rand() * 50, z = 12 + rand() * 40; if (free(x, z, 1.6) && put(x, z, 1.5)) { const of = { x, z, zone: 1 }; w.trees.push(of); block({ x, z, r: 0.3, y0: 0, y1: 20, of }); n++; } }
  for (let i = -14; i < 14; i++) for (let j = -9; j < 9; j++) { const a = 0.22 + 0.25 * noise(i * 0.2, j * 0.2), x = 54 + i * 2.5 * Math.cos(a) - j * 2.9 * Math.sin(a) + (rand() - 0.5) * 0.7, z = 31 + i * 2.5 * Math.sin(a) + j * 2.9 * Math.cos(a) + (rand() - 0.5) * 0.7; if (rand() < 0.36 || !free(x, z, 0.9) || !put(x, z, 0.75)) continue; const of = { x, z, yaw: -a + (rand() - 0.5) * 0.3, zone: 1 }; w.graves.push(of); block({ x, z, r: 0.24, y0: 0, y1: S.ground(x, z) + 0.7, of }); }
  // the mausoleum: a stone coffin, candles, two statues at the door
  L.add('tomb', 78, 24.6, Math.PI / 2, 1); L.wallside('candles', 78, 18.4, 0.5); L.glow(78, 22, 2.4, WARM, 1.1);
  for (const s of [-1, 1]) { L.add('statue', 71.4, 22 + s * 2.6, -Math.PI / 2); L.torch(73, 22 + s * 1.75); }
  for (const [x, z] of [[27, 31], [27, 37], [40, 20.5], [56, 10.5], [73, 12], [62, 54.5], [45, 47]]) L.torch(x, z);
}
function dressOld(S, w, F, rand, block_, ring, old) {
  const { add, wallside, glow, fire, pillar } = S, nooks = old.nooks.map(([x, z]) => [x - OX, z - OZ]);
  // the round room under the graveyard
  wallside('statue', 11, 17, 0.7); wallside('statue', 11, 11, 0.7); wallside('candles', 14, 18.5, 0.6); glow(14, 14, 2.6, WARM, 1.1);
  // the recesses of the galleries: bones, candles, chains
  nooks.forEach(([x, z], i) => { const q = wallside(i % 3 === 1 ? 'candles' : 'heap', x, z, 0.55, 0.9); if (i % 2) { wallside('chains', x, z, 0.08); } if (i % 3 === 1) glow(q.x + q.nx * 0.5, q.z + q.nz * 0.5, 1.1, WARM, 0.8); });
  // the ossuary: a ring of pillars built of bones round an altar
  ring(29, 45, 4.4, 4.4, 6, 0, (x, z) => add('bonepillar', x, z)); add('altar', 29, 45, Math.PI); add('candles', 29, 46.2); glow(29, 45, 2.4, WARM, 1.6);
  for (const [x, z] of [[24, 41], [34, 50], [27, 52], [35, 41]]) wallside('heap', x, z, 0.6, 1 + rand() * 0.3);
  // the mushroom cave
  for (let i = 0; i < 26; i++) { const a = rand() * 6.28, x = 11 + Math.cos(a) * 7, z = 57 + Math.sin(a) * 6, p = S.against(x, z, 0.7 + rand() * 0.9); if (S.part(p.x, p.z).look !== 'cave' || Math.hypot(p.x - 12, p.z - 60) < 2.6) continue; add(rand() < 0.45 ? 'shroom' : 'shrooms', p.x, p.z, rand() * 6, 0.8 + rand()); }
  glow(8, 55, 1.4, TEAL, 1.5); glow(14, 59, 1.6, TEAL, 1.3);
  // the oval crypt: a sunken middle with the great tomb, columns round it, cold fires
  ring(68, 31, 8, 5.9, 10, 0.31, (x, z) => pillar(x, z));
  add('altar', 68, 31, 0.3, 1.25); for (const [x, z] of [[66, 33], [70, 29]]) { add('brazier', x, z, 0, -1); glow(x, z, 1.5, [0.32, 0.6, 1], 1.5); }
  for (const [x, z] of [[58, 28], [63, 23], [73, 23], [78, 36], [60, 37.5], [74, 39]]) wallside('statue', x, z, 0.7);
  for (const [x, z] of [[83, 19], [89, 19], [89.5, 24]]) wallside('statue', x, z, 0.6); glow(86, 22, 2.6, [1, 0.76, 0.34], 1.7);
  // the great cavern: crystals and mushrooms along its walls, fires where the raiders camp
  for (const [x, z, v] of [[36, 60, 1], [30, 72, 1], [52, 84, -1], [49, 57, -1], [27, 79, 1], [63, 79, -1], [40, 84, 1]]) { const p = wallside('crystal', x, z, 0.9, (1.2 + rand() * 0.7) * v), c = v > 0 ? VIOLET : BLUE; glow(p.x + p.nx, p.z + p.nz, 1.8, c, 2.1, 0, 16); for (const e of [-1, 1]) wallside('crystal', x + e * (0.9 + rand()), z + e * 0.7, 0.6, (0.6 + rand() * 0.4) * v); }
  // moonlight through a crack in its roof, onto the island in the lake
  w.beam = { x: 48.5 + OX, z: 70.5 + OZ, r: 2.2, zone: 3 }; glow(48.5, 70.5, 7, [0.55, 0.68, 1], 1.9, 0, 34); glow(64, 66, 6, [0.5, 0.6, 0.95], 0.8, 0, 22);
  add('crystal', 45.7, 73, 0, 1.3); glow(47, 72, 1.8, VIOLET, 1.5);
  for (let i = 0; i < 16; i++) { const a = rand() * 6.28, p = S.against(49 + Math.cos(a) * 15, 70 + Math.sin(a) * 14, 0.8 + rand()); if (S.wall(p.x, p.z) > 0.5 && S.ground(p.x, p.z) > -6.9) add(rand() < 0.4 ? 'shroom' : 'shrooms', p.x, p.z, rand() * 6, 0.8 + rand() * 0.9); }
  fire(62.5, 62.5); wallside('crate', 65, 58, 0.7); wallside('barrel', 60, 55, 0.6);
  // over the rift, the mountainside, the shrine
  wallside('crystal', 64, 84, 0.8, -1.1); glow(63, 86, 1.6, BLUE, 1.4); fire(65, 105.6); wallside('crate', 58, 106, 0.8); wallside('barrel', 70, 105, 0.7);
  ring(23, 95, 4.1, 4.1, 5, 0.63, (x, z, a) => add('statue', x, z, Math.atan2(23 - x, 95 - z))); fire(23, 95);
  dropRocks(w, F, rand, block_, { zone: 3, box: [OX, OZ + 40, OX + 96, OZ + 106], decks: old.decks });
  for (const [x, z] of [[18, 18], [23, 8.8], [30, 11], [40, 19], [36.5, 27], [31, 35], [22, 43], [36, 48], [40, 49], [49, 47], [55, 42], [61, 24.5], [75, 24.5], [77, 37], [70, 40], [72, 47], [64.5, 52], [18, 51], [19.5, 98], [27, 92]]) S.torch(x, z);
  for (const t of old.tunnels) for (let i = 3; i < t.P.length - 2; i += 4) S.arch(t, i);
}
function dressHall(L, rand, ring) {
  const { x, z, ante: A } = HALL;
  // eight columns round the arena, statues and fires along its wall, a carpet to its middle
  ring(x, z, 12.4, 12.4, 8, Math.PI / 8, (a, b) => L.pillar(a, b, 0.6));
  ring(x, z, 16, 16, 16, Math.PI / 16, (a, b, t) => L.wallside('statue', a, b, 0.75)); ring(x, z, 16.4, 16.4, 8, Math.PI / 8, (a, b) => L.torch(a, b));
  for (let i = 0; i < 4; i++) L.add('carpet', x - 15.4 + i * 3, z, Math.PI / 2);
  ring(x, z, 7.6, 7.6, 4, Math.PI / 4, (a, b) => L.glow(a, b, 4.4, [1, 0.74, 0.34], 2.1, 0, 24)); for (const s of [-1, 1]) L.fire(x + 15.2, z + s * 3.6);
  L.add('altar', A.x, A.z - 5.2, 0); L.glow(A.x, A.z, 2.4, WARM, 1.3); for (const s of [-1, 1]) { L.torch(A.x - 3, A.z + s * 6.4); L.wallside('statue', A.x + 5, A.z + s * 4, 0.7); }
  for (let i = 0; i < 2; i++) L.add('carpet', A.x + 5.2 + i * 3, z, Math.PI / 2);
}
function dressStairs(hand, w, mid, rand, block) {
  for (const z of [2, 4, 6, 8]) { const L = hand(z); let s = 1; for (const t of mid.tunnels[z]) { const wide = t.P[5][2]; for (let i = z === 2 ? 7 : 3; i < t.P.length - 3; i += 4) L.arch(t, i); for (let i = z === 2 ? 9 : 5; i < t.P.length - 4; i += 7) { const p = t.P[i], q = t.P[i + 1], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; L.torch(p[0] - (q[1] - p[1]) / d * s * (wide - 0.3), p[1] + (q[0] - p[0]) / d * s * (wide - 0.3)); s = -s; } } }
  // the shaft: a wall along the open side of its stair, a fire at the bottom, torches on the way
  const L = hand(4); shaftRail(w, block, mid.decks[0].P.slice(3), SHAFT, [0.9, -1.5], 4, 'cobble'); L.fire(SHAFT.x, SHAFT.z);
  for (const a of [0.9, 2.4, 3.9, 5.6]) L.torch(SHAFT.x + Math.cos(a) * 7.2, SHAFT.z + Math.sin(a) * 7.2);
  const T = hand(8); for (const x of [98.4, 119.6]) for (const s of [-1, 1]) T.wallside('statue', x, 205 + s * 2.4, 0.5);
}

// ------------------------------------------------------------------ who and what waits there
function yardFolk({ cells, rand, lay, near }) {
  const g = cells[1].filter(q => q.ch === 'y'), ri = n => Math.floor(rand() * n), monsters = [], loot = [], used = [];
  const place = (kind, n, min, where = () => true) => { for (let k = 0, m = 0; k < 500 && m < n; k++) { const q = g[ri(g.length)]; if (q.d < min || !where(q) || used.some(u => Math.hypot(u.c - q.c, u.r - q.r) < 3)) continue; used.push(q); monsters.push({ c: q.c, r: q.r, kind }); m++; } };
  place('zombie', 5, 16); place('skeleton', 3, 20);
  for (let k = 0; k < 200; k++) { const q = g[ri(g.length)]; if (q.d < 32 || used.some(u => Math.hypot(u.c - q.c, u.r - q.r) < 4)) continue; for (const [a, b] of [[0, 0], [2, 1]]) { const p = near(q.c + a + 0.5, q.r + b + 0.5); if (p) monsters.push({ ...p, kind: 'bandit' }); } break; }
  place('bat', 3, 20, q => q.c > 58);
  loot.push(lay(80.6, 19.6, 'chest', 1)); for (let k = 0, n = 0; k < 300 && n < 7; k++) { const q = g[ri(g.length)]; if (q.d < 9) continue; loot.push(lay(q.c + rand(), q.r + rand(), n < 5 ? 'urn' : 'remains', 1)); n++; }
  return { monsters, loot };
}
function oldFolk({ rand, near, lay }) {
  return { monsters: MEN.map(([x, z, kind, armored]) => ({ ...near(x + OX, z + OZ), kind, armored: !!armored })), loot: LOOT.map(([x, z, kind]) => lay(x + OX, z + OZ, kind, 2)) };
}
function hallFolk({ lay }) {
  const A = HALL.ante; return { monsters: [{ c: Math.floor(HALL.x), r: Math.floor(HALL.z) - 1, kind: 'knight', yaw: -Math.PI / 2, boss: true }], loot: [lay(A.x - 2, A.z - 4, 'chest', 4, 'cache'), lay(A.x + 2.4, A.z - 4, 'remains', 4), lay(A.x - 2, A.z + 4.6, 'urn', 4), lay(A.x + 2, A.z + 4.6, 'urn', 4)] };
}
