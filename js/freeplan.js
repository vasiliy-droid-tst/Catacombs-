// Floors 1 to 5 as one world without squares (free.js): what lies where, what stands in it and who waits there. The graveyard on
// its hill; from the mausoleum a winding stair to the old catacombs; from their shrine a deep round shaft with the stair along its
// wall to the burial tunnels; a mossy stair to the crypts; a broad one to the Gilded Hall. The burial tunnels and the crypts are
// dug anew from the seed for every expedition. Every floor and every stair is a zone, numbered like world.js does (floors odd).
import { Shape, round, oval, tube, noise, random, clamp } from './free.js';
import { rollLoot } from './items.js';
import { PROP, KINDS, PALETTE } from './rooms.js';
import { band, ARMOURABLE, FLOOR_NAMES } from './floors.js';

const STEEP = 1, ROOM = 0.42, OX = 104, OZ = 8;      // (the old catacombs keep their own numbers, from this corner of the map)
const W = 208, H = 252, mix = (a, b, t) => a + (b - a) * t, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const VAULT = { spring: 2.3, rise: 1.3 }, CAVE = { look: 'cave', wob: 0.5, spring: 1.9, rise: 1.6 };
// a side of a tube: a little round recess in its wall
const recess = (t, k, side, look) => { const i = Math.round(t * (k.P.length - 1)), a = k.P[Math.max(0, i - 1)], b = k.P[Math.min(k.P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), [x, z, w, h] = k.P[i]; return { ...round(x - (b[1] - a[1]) / l * side * (w + 0.55), z + (b[0] - a[0]) / l * side * (w + 0.55), 1.25, { h, look, spring: 2.1, rise: 0.5 }), zone: k.zone, at: [x - (b[1] - a[1]) / l * side * (w + 0.55), z + (b[0] - a[0]) / l * side * (w + 0.55)] }; };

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

// ------------------------------------------------------------------ 3 and 4: dug from the seed
// rooms of all shapes, each in reach of the next by a bent tunnel; E, X: the rooms where the stairs come in and go on
const LOOKS = { catacomb: ['brick', 'cobble', 'brick', 'mossy'], crypt: ['ashlar', 'mossy', 'ashlar', 'brick'] };
function warren(rand, { zone, E, X, box, want, theme }) {
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1)), rooms = [{ ...E, shape: 'round', fixed: true }, { ...X, shape: 'round', fixed: true }];
  for (let k = 0; k < 900 && rooms.length < want; k++) { const R = k < 40 ? 7.2 + rand() * 1.4 : 4.7 + rand() * 2.8, x = mix(box[0] + R, box[2] - R, rand()), z = mix(box[1] + R, box[3] - R, rand()); if (rooms.every(o => Math.hypot(o.x - x, o.z - z) > o.R + R + 5) && (k >= 40 || rooms.length < 5)) rooms.push({ x, z, R }); }
  // which to join: the shortest ways that pass no other room; then a few more for going round
  const line = (a, b, o) => { const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((o.x - a.x) * dx + (o.z - a.z) * dz) / (dx * dx + dz * dz)); return Math.hypot(o.x - a.x - dx * t, o.z - a.z - dz * t); };
  const cross = (p, q) => { const s = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x); return p.a !== q.a && p.a !== q.b && p.b !== q.a && p.b !== q.b && s(p.a, p.b, q.a) * s(p.a, p.b, q.b) < 0 && s(q.a, q.b, p.a) * s(q.a, q.b, p.b) < 0; };
  const all = []; rooms.forEach((a, i) => rooms.slice(i + 1).forEach(b => { const d = Math.hypot(a.x - b.x, a.z - b.z); all.push({ a, b, d, w: d + (rooms.some(o => o !== a && o !== b && line(a, b, o) < o.R + 3) ? 500 : 0) }); }));
  all.sort((p, q) => p.w - q.w); const set = new Map(rooms.map(o => [o, o])), root = o => { while (set.get(o) !== o) o = set.get(o); return o; }, ways = [];
  for (const e of all) if (root(e.a) !== root(e.b) && !ways.some(q => cross(e, q))) { set.set(root(e.a), root(e.b)); ways.push(e); }
  let more = ri(2, 3); for (const e of all) if (more && e.w < 40 && !ways.includes(e) && !ways.some(q => cross(e, q))) { ways.push(e); more--; }
  // how deep each lies: down from the way in to the way out, never too steep between two
  const lx = X.x - E.x, lz = X.z - E.z, ll = lx * lx + lz * lz; for (const o of rooms) if (!o.fixed) o.h = mix(E.h, X.h, clamp(((o.x - E.x) * lx + (o.z - E.z) * lz) / ll)) + (rand() - 0.5) * 2.4;
  for (let k = 0; k < 60; k++) for (const { a, b, d } of ways) { const m = 0.36 * Math.max(1.5, d - a.R - b.R - 1.4), e = Math.abs(a.h - b.h) - m; if (e <= 0) continue; const s = Math.sign(a.h - b.h) * e / (a.fixed || b.fixed ? 1 : 2); if (!a.fixed) a.h -= s; if (!b.fixed) b.h += s; }
  // what they are
  let bag = []; for (const o of rooms) { if (o === rooms[0]) { o.kind = 'niches'; continue; } if (bag.length < 2) { const b = PALETTE[theme].slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } bag = bag.concat(b); } const i = Math.max(0, bag.findIndex(k => (KINDS[k].min || 3) * 1.45 <= o.R + 0.4)); o.kind = bag.splice(i, 1)[0]; }
  const parts = [], pools = [], nooks = [], tunnels = [];
  for (const o of rooms) {
    const K = KINDS[o.kind], up = K.roof * (0.95 + o.R * 0.03), P = { zone, look: K.wall || 'brick', spring: up * 0.56, rise: up * 0.5, h: o.h, half: o.R * 0.9 };
    o.shape ||= o.kind === 'library' || o.kind === 'chapel' ? ['oval', 'hall', 'round'][ri(0, 2)] : o.kind === 'cistern' || o.kind === 'tombs' ? ['round', 'oval'][ri(0, 1)] : ['clover', 'round', 'oval', 'clover'][ri(0, 3)];
    o.turn = rand() * 6.283;
    if (o.shape === 'round') parts.push(round(o.x, o.z, o.R, P)); else if (o.shape === 'oval') parts.push(rand() < 0.5 ? oval(o.x, o.z, o.R, o.R * 0.74, P) : oval(o.x, o.z, o.R * 0.74, o.R, P));
    else if (o.shape === 'hall') { const c = Math.cos(o.turn) * o.R * 0.55, s = Math.sin(o.turn) * o.R * 0.55; parts.push(tube([[o.x - c, o.z - s, o.R * 0.52, o.h], [o.x + s * 0.2, o.z - c * 0.2, o.R * 0.55, o.h], [o.x + c, o.z + s, o.R * 0.52, o.h]], { ...P, half: o.R * 0.55 })); }
    else { const n = ri(3, 4); for (let i = 0; i < n; i++) { const a = o.turn + i / n * 6.283; parts.push(round(o.x + Math.cos(a) * o.R * 0.45, o.z + Math.sin(a) * o.R * 0.45, o.R * 0.55, { ...P, half: o.R * 0.7 })); } }
    if (o.kind === 'cistern') { const r = o.R * (o.shape === 'oval' ? 0.42 : 0.52); pools.push({ ...round(o.x, o.z, r, { h: 0 }), bottom: o.h - 1, bank: 1.3, y: o.h - 0.22, wob: 0.3, zone }); o.pool = r; }
    o.doors = [];
  }
  const tl = LOOKS[theme]; let n = 0;
  for (const { a, b, d } of ways) {
    const ux = (b.x - a.x) / d, uz = (b.z - a.z) / d, gap = d - a.R - b.R; let bow = (rand() - 0.5) * 2 * Math.min(5, gap * 0.35), mx = (a.x + b.x) / 2 - uz * bow, mz = (a.z + b.z) / 2 + ux * bow;
    if (rooms.some(o => o !== a && o !== b && Math.hypot(o.x - mx, o.z - mz) < o.R + 4.5) || mx < box[0] + 3 || mz < box[1] + 3 || mx > box[2] - 3 || mz > box[3] - 3) { mx = (a.x + b.x) / 2; mz = (a.z + b.z) / 2; }
    const w = 1.6 + rand() * 0.45, t = tube([[a.x, a.z, w, a.h], [mx, mz, w + 0.1, a.h], [b.x, b.z, w, b.h]], { ...VAULT, zone, look: tl[n++ % tl.length] });
    // (level inside both rooms, and an even slope from the one door to the other)
    let run = 0, s0 = 0, s1 = 0; const at = t.P.map((p, i) => { if (i) run += Math.hypot(p[0] - t.P[i - 1][0], p[1] - t.P[i - 1][1]); if (Math.hypot(p[0] - a.x, p[1] - a.z) < a.R + 0.5) s0 = run; if (Math.hypot(p[0] - b.x, p[1] - b.z) > b.R + 0.5) s1 = run; return run; }); t.P.forEach((p, i) => { p[3] = mix(a.h, b.h, clamp((at[i] - s0) / Math.max(0.5, s1 - s0))); });
    t.ends = [a.R, b.R]; parts.push(t); tunnels.push(t); a.doors.push([ux, uz]); b.doors.push([-ux, -uz]);
    if (gap > 7 && rand() < (theme === 'catacomb' ? 0.85 : 0.5)) for (const s of [1, -1]) if (rand() < 0.75) { const k = recess(0.5 + s * 0.07, t, s, 'ossuary'); if (rooms.every(o => Math.hypot(o.x - k.at[0], o.z - k.at[1]) > o.R + 2)) { parts.push(k); nooks.push(k.at); } }
  }
  return { zone, rooms, parts, pools, nooks, tunnels, theme };
}

// ------------------------------------------------------------------ 5: the Gilded Hall, and the stairs between
const HALL = { x: 156, z: 205, R: 17, h: -35, ante: { x: 127, z: 205, r: 6.4 } }, SHAFT = { x: 101, z: 98, r: 7.4, top: -6, low: -14.6 };
const D3 = { E: { x: 82, z: 82, R: 5.3, h: -15.6 }, X: { x: 28, z: 139, R: 5.8, h: -18.6 }, box: [10, 63, 89, 147], want: 11, theme: 'catacomb', zone: 5 }, D4 = { E: { x: 36, z: 176, R: 5.4, h: -25 }, X: { x: 91, z: 205, R: 6, h: -28.5 }, box: [8, 166, 98, 246], want: 12, theme: 'crypt', zone: 7 };
const SPIRAL = (() => { const p = [[112, 99, 1.8, SHAFT.top], [108.4, 98.2, 1.7, SHAFT.top]], n = 11; for (let i = 0; i <= n; i++) { const a = 0.14 + i / n * 4.25; p.push([SHAFT.x + Math.cos(a) * 5.7, SHAFT.z + Math.sin(a) * 5.7, 1.5, mix(SHAFT.top, SHAFT.low, i / n)]); } return p; })();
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
export function makeFreeWorld(seed) { let w; for (let k = 0; k < 5; k++) { w = dig(seed, k); if (w.whole) break; } return w; }
function dig(seed, go) {
  const rand = random((seed ^ 0x3c1d) + go * 7919 >>> 0), yard = yardParts(), old = oldCatacombs(), low = [D3, D4].map(d => warren(rand, d)), mid = between();
  const S = new Shape({ W, H, n0: [OX, OZ], hill, holes: yard.holes, parts: [...yard.parts, ...old.parts, ...low.flatMap(l => l.parts), ...mid.parts], columns: old.columns, pools: [...old.pools, ...low.flatMap(l => l.pools)], decks: [...old.decks, ...mid.decks],
    faces: [{ box: [OX, OZ + 100, OX + 96, OZ + 124], z: x => OZ + 104 + 1.6 * Math.sin((x - OX) * 0.17) + 0.8 * Math.sin((x - OX) * 0.43 + 1), ledge: oval(64 + OX, 107 + OZ, 11, 6, { h: -5 }), part: yard.parts.length + old.parts.length - 1 }] });
  const solids = {}, w = { free: S, first: 1, last: 5, props: [], glows: [], rails: [], rocks: [], pillars: [], torches: [], arches: [], stairs: mid.stairs, stairDecks: mid.decks.map(d => ({ ...d, look: 'cobble' })), walls: [], trees: [], graves: [], paths: PATHS, house: TOMB, top: (x, z) => topAt(S, x, z),
    boxes: [null, [22, 6, 88, 60], [78, 10, 120, 32], [OX, OZ, OX + 96, OZ + 124], [84, 74, 130, 110], [6, 58, 92, 150], [20, 134, 50, 180], [4, 160, 102, 250], [84, 198, 132, 212], [116, 184, 190, 226]] };
  const block = s => { const r = s.r; for (let j = Math.floor(s.z - r); j <= Math.floor(s.z + r); j++) for (let i = Math.floor(s.x - r); i <= Math.floor(s.x + r); i++) (solids[i + ',' + j] ||= []).push(s); };
  // everything below is put down through one of these: a zone, and the corner its numbers count from
  const hand = (zone, ox = 0, oz = 0) => {
    const L = { zone, wall: (x, z) => S.wall(x + ox, z + oz), rim: (x, z) => S.rim(x + ox, z + oz), ground: (x, z) => S.ground(x + ox, z + oz), water: (x, z) => S.water(x + ox, z + oz), part: (x, z) => S.part(x + ox, z + oz), away: (x, z) => S.away(x + ox, z + oz), against: (x, z, off) => { const p = S.against(x + ox, z + oz, off); return { ...p, x: p.x - ox, z: p.z - oz }; } };
    L.add = (t, x, z, yaw = 0, s = 1) => {
      x += ox; z += oz; if (S.wall(x, z) < -0.1) return; const of = { t, x, z, yaw, s, zone }; w.props.push(of); const k = PROP[t]; if (!k) return; const y0 = S.ground(x, z) - 0.3, y1 = S.ground(x, z) + k.h, m = Math.abs(s);
      if (k.r) { block({ x, z, r: k.r * Math.min(1.3, m), y0, y1, of }); return; }
      // a long thing that may stand at any angle: a row of rounds
      const r = Math.min(k.hx, k.hz), l = Math.max(k.hx, k.hz) - r, n = Math.max(1, Math.ceil(l / r)), [ax, az] = k.hx >= k.hz ? [Math.cos(yaw), -Math.sin(yaw)] : [Math.sin(yaw), Math.cos(yaw)];
      for (let i = -n; i <= n; i++) block({ x: x + ax * l * i / n, z: z + az * l * i / n, r: r * 1.05, y0, y1, of });
    };
    L.wallside = (t, x, z, off, s = 1) => { const p = L.against(x, z, off); L.add(t, p.x, p.z, p.yaw, s); return p; };
    L.glow = (x, z, y, color, k, flicker = 0, range = 0) => w.glows.push({ x: x + ox, z: z + oz, y, color, k, zone, flicker, range });
    L.fire = (x, z, cold = 0) => { L.add('brazier', x, z, 0, cold ? -1 : 1); L.glow(x, z, 1.6, cold ? [0.32, 0.6, 1] : [1, 0.55, 0.22], 1.4, cold ? 0 : 1); };
    L.pillar = (x, z, r = 0.42) => { w.pillars.push({ x: x + ox, z: z + oz, r, zone }); block({ x: x + ox, z: z + oz, r: r + 0.08, y0: -60, y1: 60 }); };
    L.torch = (x, z) => { const p = S.against(x + ox, z + oz, 0.02); if (S.wall(p.x, p.z) > 0.3) return; w.torches.push({ x: p.x, z: p.z, h: S.ground(p.x + p.nx * 0.3, p.z + p.nz * 0.3), nx: p.nx, nz: p.nz, zone }); };
    L.arch = (k, i) => { const a = k.P[i - 1], b = k.P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); w.arches.push({ x: k.P[i][0], z: k.P[i][1], dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l, zone }); };
    return L;
  };
  const ring = (x, z, rx, rz, n, a0, f) => { for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; f(x + Math.cos(a) * rx, z + Math.sin(a) * rz, a); } };
  dressYard(hand(1), w, S, rand, block);
  dressOld(hand(3, OX, OZ), w, S, rand, block, ring, old);
  for (const l of low) dressWarren(hand(l.zone), l, rand, ring);
  dressHall(hand(9), rand, ring); dressStairs(hand, w, mid, rand, block);

  // ---- the net for finding a way: a point every metre
  const tilt = (x, z) => Math.hypot(S.ground(x + 0.3, z) - S.ground(x - 0.3, z), S.ground(x, z + 0.3) - S.ground(x, z - 0.3)) / 0.6;
  const g = Array.from({ length: H }, () => new Array(W).fill('#')), shut = new Uint8Array(W * H).fill(15), dist = new Float32Array(W * H), DIR = [[0, -1, 1], [0, 1, 2], [1, 0, 4], [-1, 0, 8]], can = (c, r) => '.wey'.includes(g[r]?.[c] ?? '#');
  const bare = (x, z, m) => S.rim(x, z) >= m && tilt(x, z) < STEEP * 0.75, open = (x, z, m) => bare(x, z, m) && !(solids[Math.floor(x) + ',' + Math.floor(z)] || []).some(s => Math.hypot(x - s.x, z - s.z) < s.r + 0.38);
  const net = (c0, r0, c1, r1) => {
    c0 = Math.max(0, c0); r0 = Math.max(0, r0); c1 = Math.min(W - 1, c1); r1 = Math.min(H - 1, r1);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const x = c + 0.5, z = r + 0.5; g[r][c] = S.wall(x, z) <= 0 ? '#' : S.rim(x, z) <= 0 ? '~' : !open(x, z, ROOM) ? ',' : S.sky(x, z) > 0 ? (S.zone(x, z) === 1 ? 'y' : 'e') : S.water(x, z) > S.ground(x, z) + 0.08 ? 'w' : '.'; }
    for (let r = Math.max(0, r0 - 1); r <= Math.min(H - 1, r1 + 1); r++) for (let c = Math.max(0, c0 - 1); c <= Math.min(W - 1, c1 + 1); c++) {
      let b = 15; if (can(c, r)) for (const [dc, dr, bit] of DIR) {
        if (!can(c + dc, r + dr)) continue; let ok = open(c + 0.5 + dc / 2, r + 0.5 + dr / 2, 0.3), h = S.ground(c + 0.5, r + 0.5);
        for (let i = 1; i <= 4 && ok; i++) { const q = S.ground(c + 0.5 + dc * i / 4, r + 0.5 + dr * i / 4); if (Math.abs(q - h) > STEEP / 4) ok = false; h = q; }
        if (ok) b &= ~bit;
      }
      shut[r * W + c] = b;
    }
  };
  net(0, 0, W - 1, H - 1);
  // how far everything is from the gate. Whatever stands between that and a place nobody could get to goes; what still cannot
  // be walked to is no place for anybody
  for (let k = 0; k < 12; k++) {
    dist.fill(Infinity); const todo = [[31, 34]]; dist[34 * W + 31] = 0;
    for (let i = 0; i < todo.length; i++) { const [c, r] = todo[i], b = shut[r * W + c], d = dist[r * W + c] + 1; for (const [dc, dr, bit] of DIR) if (!(b & bit) && dist[(r + dr) * W + c + dc] === Infinity) { dist[(r + dr) * W + c + dc] = d; todo.push([c + dc, r + dr]); } }
    const bad = new Set(); for (const key in solids) for (const s of solids[key]) {
      if (!s.of || bad.has(s.of)) continue; let a = 0, b = 0; const m = s.r + 1.5; for (let r = Math.floor(s.z - m); r <= s.z + m; r++) for (let c = Math.floor(s.x - m); c <= s.x + m; c++) if (can(c, r)) { if (dist[r * W + c] < Infinity) a = 1; else b = 1; }
      if (a && b) bad.add(s.of);
    }
    if (!bad.size) break;
    for (const l of [w.props, w.rocks, w.graves, w.trees]) for (let i = l.length - 1; i >= 0; i--) if (bad.has(l[i])) l.splice(i, 1);
    for (const o of bad) { for (let r = Math.floor(o.z) - 3; r <= o.z + 3; r++) for (let c = Math.floor(o.x) - 3; c <= o.x + 3; c++) { const l = solids[c + ',' + r]; if (l) solids[c + ',' + r] = l.filter(s => s.of !== o); } net(Math.floor(o.x) - 4, Math.floor(o.z) - 4, Math.floor(o.x) + 4, Math.floor(o.z) + 4); }
  }
  const zone = new Uint8Array(W * H), cells = Array.from({ length: 10 }, () => []);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const z = zone[r * W + c] = S.zone(c + 0.5, r + 0.5); if (!can(c, r)) continue; if (dist[r * W + c] === Infinity) g[r][c] = ','; else cells[z].push({ c, r, ch: g[r][c], d: dist[r * W + c] }); }
  const near = (x, z) => { let b = null, bd = 1e9; for (let r = Math.floor(z) - 5; r <= z + 5; r++) for (let c = Math.floor(x) - 5; c <= x + 5; c++) if (can(c, r)) { const d = Math.hypot(c + 0.5 - x, r + 0.5 - z); if (d < bd) { bd = d; b = { c, r }; } } return b; };
  const lay = (x, z, kind, depth, items = kind, zone_) => { const k = open(x, z, 0.35) && can(Math.floor(x), Math.floor(z)) ? { c: Math.floor(x), r: Math.floor(z), x, z } : near(x, z); if (!k) return null; return { c: k.c, r: k.r, dx: (k.x ?? k.c + 0.5) - k.c - 0.5, dz: (k.z ?? k.r + 0.5) - k.r - 0.5, yaw: rand() * 6.28, kind, items: rollLoot(rand, depth, items), zone: zone_ }; };
  const at = { zone, cells, near, lay, rand, dist: (x, z) => { const q = near(x, z); return q ? dist[q.r * W + q.c] : 0; } };
  // is every room there to be walked into, and the knight's?
  const whole = [...low.flatMap(l => l.rooms), { x: HALL.x, z: HALL.z, R: HALL.R }, { x: 67 + OX, z: 107 + OZ, R: 3 }, { x: 86 + OX, z: 22 + OZ, R: 4 }, { x: 47 + OX, z: 59 + OZ, R: 5 }].every(o => { for (let r = Math.floor(o.z - o.R * 0.7); r <= o.z + o.R * 0.7; r++) for (let c = Math.floor(o.x - o.R * 0.7); c <= o.x + o.R * 0.7; c++) if (can(c, r) && dist[r * W + c] < Infinity) return true; return false; });
  // ---- the floors, as the rest of the game knows them
  const E2 = [15 + OX, 14 + OZ], spots = (x, z, a, n = 8, r = 2.2) => Array.from({ length: n }, (_, i) => ({ x: x + (i ? Math.cos(a + i * 0.9) * r * (i % 2 ? 1 : 0.6) : 0), z: z + (i ? Math.sin(a + i * 0.9) * r * (i % 2 ? 1 : 0.6) : 0) }));
  const floors = [
    { depth: 1, theme: 'surface', name: FLOOR_NAMES.surface, surface: true, lift: 5, start: [31, 34], yaw: 1.45, spots: [[31, 34], [31, 35.4], [31, 32.6], [32.6, 34.7], [32.6, 33.3], [30.2, 36.4], [30.2, 31.6], [34, 34]].map(([x, z]) => ({ x, z })), ...yardFolk(at) },
    { depth: 2, theme: 'first', name: FLOOR_NAMES.first, lift: 0, start: E2, yaw: 1.9, ...oldFolk(at) },
    { depth: 3, theme: 'catacomb', name: FLOOR_NAMES.catacomb, lift: D3.E.h, start: [D3.E.x, D3.E.z], yaw: 3.9, ...lowFolk(at, low[0], 2) },
    { depth: 4, theme: 'crypt', name: FLOOR_NAMES.crypt, lift: D4.E.h, start: [D4.E.x, D4.E.z], yaw: 0.6, ...lowFolk(at, low[1], 3) },
    { depth: 5, theme: 'hall', name: FLOOR_NAMES.hall, lift: HALL.h, start: [HALL.ante.x, HALL.ante.z], yaw: Math.PI / 2, arena: { c: Math.floor(HALL.x), r: Math.floor(HALL.z) }, ...hallFolk(at) },
  ];
  const zones = [null], parts = floors.map((f, i) => { const z = i * 2 + 1; return { ...f, f: { yaw: f.yaw }, zone: z, W, H, oc: 0, or: 0, start: { c: Math.floor(f.start[0]), r: Math.floor(f.start[1]) }, spots: f.spots || spots(f.start[0], f.start[1], f.yaw), monsters: f.monsters.filter(m => m && m.c !== undefined).map((m, j) => ({ armored: false, yaw: rand() * 6.28, ...m, id: z * 1000 + j + 1 })), loot: f.loot.filter(Boolean) }; });
  parts.forEach((p, i) => { zones[p.zone] = p; if (i) { const [top, bottom, ...ends] = [[7.3, 0, 84, 22, 113, 22], [-6, -14.6, 121, 101, 90, 81], [-18.6, -25, 28, 145, 38, 171], [-28.5, -35, 97, 205, 121, 205]][i - 1]; p.shaft = { top, bottom }; zones[i * 2] = { link: true, from: parts[i - 1], to: p, zone: i * 2, ends }; } });
  const down = { x: HALL.x + 22.4, z: 205, nx: -1, nz: 0, down: true, zone: 9 };
  return Object.assign(w, { whole, tries: go + 1, rows: g.map(r => r.join('')), extra: { free: S, solids, shut, zone, stairs: [{ c: Math.floor(down.x), r: 205, down: true }] }, parts, zones, start: parts[0].start, yaw: 1.45, down,
    mirrors: [[15, 9.6, 1, 1.6], [31, 52, 1, 1.6], [90, 21.6, 1.5, 1.9]].map(([x, z]) => { const p = S.against(x + OX, z + OZ, 0.1); return { ...p, h: S.ground(p.x + p.nx * 0.6, p.z + p.nz * 0.6), zone: 3 }; }) });
}

// ------------------------------------------------------------------ what stands about
const TEAL = [0.25, 0.9, 0.75], VIOLET = [0.62, 0.36, 1], BLUE = [0.3, 0.7, 1], WARM = [1, 0.7, 0.36];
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
  // rocks fallen from the roof: against the walls, and a few in the open
  const mine = w.props.filter(o => o.zone === 3), rocks = [];
  for (let i = 0; i < 5000 && rocks.length < 110; i++) {
    const x = OX + rand() * 96, z = OZ + 40 + rand() * 66, q = F.rim(x, z); if (q < 0.2 || q > 3.4 || q > 1.3 && rand() < 0.8) continue; const part = F.part(x, z); if (part.zone !== 3 || part.look !== 'cave' && part.look !== 'rock') continue;
    const r = 0.25 + rand() * rand() * 0.75; if (F.water(x, z) > F.ground(x, z) + 0.4 || rocks.some(o => Math.hypot(o.x - x, o.z - z) < o.r + r + 0.4) || mine.some(o => Math.hypot(o.x - x, o.z - z) < r + 0.8) || old.decks.some(k => k.d(x, z, {}) > -0.8 - r)) continue;
    // (never a gap too narrow to pass: half in the wall with room before it, or well out in the open)
    if (q > r * 0.7 && q < r + 1.4) continue;
    if (q < r + 1.4) { const [nx, nz] = F.away(x, z); if ([1, 1.7, 2.4].some(d => F.rim(x + nx * (r + d), z + nz * (r + d)) < Math.min(1, d * 0.6))) continue; }
    const of = { x, z, r, turn: rand() * 6.28, zone: 3 }; rocks.push(of); if (r > 0.38) block_({ x, z, r: r * 0.92, y0: F.ground(x, z) - 0.3, y1: F.ground(x, z) + r * 1.05, of });
  }
  w.rocks.push(...rocks);
  for (const [x, z] of [[18, 18], [23, 8.8], [30, 11], [40, 19], [36.5, 27], [31, 35], [22, 43], [36, 48], [40, 49], [49, 47], [55, 42], [61, 24.5], [75, 24.5], [77, 37], [70, 40], [72, 47], [64.5, 52], [18, 51], [19.5, 98], [27, 92]]) S.torch(x, z);
  for (const t of old.tunnels) for (let i = 3; i < t.P.length - 2; i += 4) S.arch(t, i);
}
// a dug floor: each room by its kind (rooms.js), clear of the ways in
function dressWarren(L, l, rand, ring) {
  const { add, wallside, glow, fire, pillar } = L, ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  for (const [x, z] of l.nooks) { const t = rand(); if (t < 0.45) wallside('heap', x, z, 0.55, 0.9); else if (t < 0.75) { const q = wallside('candles', x, z, 0.55); if (rand() < 0.5) glow(q.x + q.nx * 0.5, q.z + q.nz * 0.5, 1.1, WARM, 0.7); } if (rand() < 0.4) wallside('chains', x, z, 0.08); }
  l.rooms.forEach((o, i) => {
    const used = [], door = (x, z, m = 1.9) => o.doors.some(([dx, dz]) => { const a = (x - o.x) * dx + (z - o.z) * dz; return a > 0 && Math.abs((x - o.x) * dz - (z - o.z) * dx) < m; });
    // n things round the wall, each `wide`, off metres from it
    const round_ = (n, wide, off, f) => { const a0 = rand() * 6.28; for (let k = 0; k < n; k++) { const a = a0 + k / n * 6.283, p = L.against(o.x + Math.cos(a) * o.R * 0.75, o.z + Math.sin(a) * o.R * 0.75, off); if (Math.hypot(p.x - o.x, p.z - o.z) > o.R + 0.5 || door(p.x, p.z, 1.5 + wide / 2) || used.some(u => Math.hypot(u[0] - p.x, u[1] - p.z) < u[2] + wide / 2)) continue; used.push([p.x, p.z, wide / 2]); f(p, k); } };
    const S = (t, s = 1) => p => add(t, p.x, p.z, p.yaw, s), room = (x, z) => L.wall(x, z) > 0.7;
    if (o.kind === 'chapel') {
      // the altar opposite the ways in, a carpet up to it, pews on both sides
      let a = 0, bs = -9; for (let k = 0; k < 24; k++) { const b = k * 0.2618, s = Math.min(1, ...o.doors.map(([dx, dz]) => 1 - dx * Math.cos(b) - dz * Math.sin(b))) + L.wall(o.x + Math.cos(b) * o.R * 0.6, o.z + Math.sin(b) * o.R * 0.6) * 0.3; if (s > bs) { bs = s; a = b; } }
      const p = L.against(o.x + Math.cos(a) * o.R * 0.8, o.z + Math.sin(a) * o.R * 0.8, 0.8), { nx, nz } = p; add('altar', p.x, p.z, p.yaw); used.push([p.x, p.z, 1.4]); glow(p.x + nx * 0.6, p.z + nz * 0.6, 1.9, [1, 0.72, 0.36], 1.5);
      for (const d of [2.2, 5]) if (room(p.x + nx * (d + 1.4), p.z + nz * (d + 1.4))) add('carpet', p.x + nx * d, p.z + nz * d, p.yaw);
      for (let d = 3; d < 9; d += 1.35) for (const s of [-1, 1]) { const x = p.x + nx * d + nz * s * 1.9, z = p.z + nz * d - nx * s * 1.9; if (room(x + nz * s * 1, z - nx * s * 1) && !door(x, z, 2)) add('pew', x, z, p.yaw + Math.PI); }
      round_(4, 0.8, 0.5, S('candles'));
    } else if (o.kind === 'ossuary') { const n = o.R > 6 ? 5 : 4; if (o.R > 4.8) ring(o.x, o.z, o.R * 0.52, o.R * 0.52, n, o.turn, (x, z) => { if (room(x, z) && !door(x, z, 1.7)) add('bonepillar', x, z); }); add('candles', o.x, o.z); round_(7, 1.3, 0.6, p => add('heap', p.x, p.z, rand() * 6, 0.9 + rand() * 0.5)); glow(o.x, o.z, 1.8, [1, 0.62, 0.3], 1.2); }
    else if (o.kind === 'cellar') { round_(9, 1.9, 0.5, p => { const t = rand(), at = (k, d, e = 0) => { const x = p.x + p.nz * d + p.nx * e, z = p.z - p.nx * d + p.nz * e; if (L.wall(x, z) > 0.3) add(k, x, z, p.yaw); }; if (t < 0.45) { at('barrel', -0.42); at('barrel', 0.42); if (rand() < 0.5) at('barrel', 0, 0.75); } else if (t < 0.7) { at('stack', -0.4); at('crate', 0.55); } else at('rack', 0); }); glow(o.x, o.z, 2.2, [1, 0.7, 0.4], 0.9); }
    else if (o.kind === 'library') { round_(Math.round(o.R * 1.9), 2.5, 0.32, S('shelf')); add('table', o.x, o.z, o.turn); add('candles', o.x + 0.9, o.z + 1.1, 0, 0.8); glow(o.x, o.z, 2, [1, 0.74, 0.42], 1.4); }
    else if (o.kind === 'prison') {
      // cells along the wall: bars between them and across their fronts, a gap to go in by
      const n = Math.floor(o.R * 6.283 / 3.4); for (let k = 0; k < n; k++) { const a = o.turn + k / n * 6.283, c = Math.cos(a), s = Math.sin(a), rr = o.R - 1.5, x = o.x + c * rr, z = o.z + s * rr; if (o.shape !== 'round' && L.wall(x, z) < 1.1 || door(x, z, 3.2)) continue;
        const b = a + 3.1416 / n; if (L.wall(o.x + Math.cos(b) * rr, o.z + Math.sin(b) * rr) > 0.8) add('barside', o.x + Math.cos(b) * rr, o.z + Math.sin(b) * rr, -b);
        for (const e of [-1, 1]) add('bars', o.x + c * (o.R - 2.9) - s * e * 1.0, o.z + s * (o.R - 2.9) + c * e * 1.0, Math.PI / 2 - a);
        if (rand() < 0.6) wallside('chains', x, z, 0.08); if (rand() < 0.35) wallside('heap', x, z, 0.6, 0.6); }
      glow(o.x, o.z, 2, [0.75, 0.8, 0.6], 0.8);
    } else if (o.kind === 'cistern') { ring(o.x, o.z, o.R * 0.7, o.R * (o.shape === 'oval' ? 0.5 : 0.7), 6, o.turn, (x, z) => { if (L.wall(x, z) > 1.35 && !door(x, z, 1.6)) pillar(x, z, 0.36); }); glow(o.x, o.z, 1.6, [0.32, 0.78, 0.62], 1.1); round_(3, 1, 0.5, S('rubble')); }
    else if (o.kind === 'tombs') { add('tomb', o.x, o.z, o.turn, 1.25); ring(o.x, o.z, o.R * 0.6, o.R * 0.6, o.R > 6 ? 6 : 4, o.turn + 0.5, (x, z, a) => { if (L.wall(x, z) > 1.2 && !door(x, z, 2)) add('tomb', x, z, Math.PI / 2 - a); }); let n = 0; round_(7, 1, 0.65, p => { if (n++ < 2) { add('brazier', p.x, p.z, 0, -1); glow(p.x + p.nx * 0.3, p.z + p.nz * 0.3, 1.5, [0.32, 0.6, 1], 1.4); } else if (n < 5) add('statue', p.x, p.z, p.yaw); }); }
    else if (o.kind === 'treasury') { let n = 0; round_(8, 1.1, 0.65, p => { if (n++ < 2) { add('brazier', p.x, p.z); glow(p.x, p.z, 1.6, [1, 0.76, 0.34], 1.3, 1); } else add('statue', p.x, p.z, p.yaw); }); if (o.R > 5.5) ring(o.x, o.z, o.R * 0.5, o.R * 0.5, 4, o.turn, (x, z) => { if (room(x, z) && !door(x, z, 1.7)) pillar(x, z); }); }
    else { round_(5, 1.2, 0.55, p => rand() < 0.55 ? add('heap', p.x, p.z, rand() * 6, 0.9) : add('candles', p.x, p.z)); if (i) glow(o.x, o.z, 2, WARM, 0.8); }
    // a torch in each: where nothing stands before it
    for (let k = 0, n = 0; k < 24 && n < (i < 2 || o.R > 6.6 ? 2 : 1); k++) { const a = o.turn + k * 2.4, p = L.against(o.x + Math.cos(a) * o.R * 0.75, o.z + Math.sin(a) * o.R * 0.75, 0.02); if (door(p.x, p.z, 2.4) || used.some(u => Math.hypot(u[0] - p.x, u[1] - p.z) < u[2] + 0.6)) continue; L.torch(p.x, p.z); used.push([p.x, p.z, 4]); n++; }
  });
  for (const t of l.tunnels) {
    const n = t.P.length, a = t.ends[0] + 1, b = n - 1 - t.ends[1] - 1; let s = rand() < 0.5 ? 1 : -1;
    for (let i = Math.round(a + 1); i < b; i += 3) L.arch(t, i);
    for (let i = Math.round(a + 2.5); i < b - 1; i += 10) { const p = t.P[i], q = t.P[i + 1], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; L.torch(p[0] - (q[1] - p[1]) / d * s * 1.4, p[1] + (q[0] - p[0]) / d * s * 1.4); s = -s; }
  }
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
  const L = hand(4), P = mid.decks[0].P.slice(3), rail = [];
  for (const [i, p] of P.entries()) { const dx = SHAFT.x - p[0], dz = SHAFT.z - p[1], d = Math.hypot(dx, dz), k = p[2] - 0.12; if (d > 6.6 || p[3] < SHAFT.low + 0.9) continue; rail.push([p[0] + dx / d * k, p[1] + dz / d * k, p[3]]); }
  const a = rail[0]; rail.unshift([a[0] + 0.9, a[1] - 1.5, a[2]]);          // (round the head of the stair)
  for (let i = 0; i + 1 < rail.length; i++) { const p = rail[i], q = rail[i + 1], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.2); for (let j = 0; j < n; j++) { const t = j / n, y = mix(p[2], q[2], t); block({ x: mix(p[0], q[0], t), z: mix(p[1], q[1], t), r: 0.17, y0: y - 0.6, y1: y + 0.95 }); } }
  w.walls.push({ pts: rail, zone: 4, look: 'cobble' }); L.fire(SHAFT.x, SHAFT.z);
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
// (depth: as floors.js counts it, one behind the floor's number)
function lowFolk({ cells, rand, near, lay, dist }, l, depth) {
  const all = cells[l.zone], E = l.rooms[0], d0 = dist(E.x, E.z), g = all.filter(q => q.d - d0 > 9), ri = (a, b) => a + Math.floor(rand() * (b - a + 1)), monsters = [], used = [], camps = [];
  const far = (q, l_, m) => l_.every(u => Math.hypot(u.c - q.c, u.r - q.r) >= m), hold = (q, kind) => { used.push(q); monsters.push({ c: q.c, r: q.r, kind, armored: ARMOURABLE.has(kind) && rand() < Math.max(0, (depth - 2) * 0.07) }); };
  const want = Math.round(5 + depth * 2.2 + all.length / 630 * 1.4);
  for (let k = 0, men = rand() < 0.5; k < 600 && monsters.length < want * 0.45; k++) {
    const q = g[ri(0, g.length - 1)]; if (!q) break; if (q.ch !== '.' || q.d - d0 < 24 || !far(q, camps, k > 300 ? 15 : 24)) continue;
    const who = band(rand, depth, men, men && depth >= 3 && rand() < 0.4 + depth * 0.06), spots = all.filter(p => p.ch === '.' && Math.hypot(p.c - q.c, p.r - q.r) < 5 && Math.abs(p.d - q.d) < 8).sort((a, b) => Math.hypot(a.c - q.c, a.r - q.r) - Math.hypot(b.c - q.c, b.r - q.r)), at = [];
    for (const p of spots) if (at.length < who.length && far(p, at, 2) && far(p, used, 2)) at.push(p); if (at.length < who.length) continue;
    who.forEach((kind, i) => hold(at[i], kind)); camps.push(q); men = !men;
  }
  const odds = Object.entries({ skeleton: 4, zombie: 3, spider: 1.6 + depth * 0.1, ghoul: 1 + depth * 0.15, archer: 1.3, bloater: depth >= 3 ? 0.9 : 0, bat: 1.2 }), sum = odds.reduce((a, [, v]) => a + v, 0);
  for (let k = 0; k < 2000 && monsters.length < want; k++) { const q = g[ri(0, g.length - 1)]; if (!q) break; if (q.d - d0 < 15 || q.ch !== '.' || !far(q, used, 3)) continue; let r = rand() * sum; hold(q, odds.find(([, v]) => (r -= v) <= 0)?.[0] || 'skeleton'); }
  // chests in the rooms (always one by the way on), urns along the tunnels, the remains of those who came before
  const loot = []; l.rooms.forEach((o, i) => { if (i !== 1 && (!i || rand() > 0.6)) return; for (let k = 0; k < 40; k++) { const a = rand() * 6.28, r = o.R * (0.3 + rand() * 0.5), x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r, p = lay(x, z, 'chest', depth); if (p && Math.hypot(p.c + 0.5 - x, p.r + 0.5 - z) < 1.6) { loot.push(p); break; } } });
  const some = (kind, n, min) => { for (let k = 0; k < 400 && n; k++) { const q = all[ri(0, all.length - 1)]; if (!q) break; if (q.ch !== '.' || q.d - d0 < min || !far(q, loot, 3)) continue; loot.push(lay(q.c + 0.3 + rand() * 0.4, q.r + 0.3 + rand() * 0.4, kind, depth)); n--; } };
  some('urn', Math.round(all.length / 330), 6); some('remains', 3, 20);
  loot.forEach(q => { if (q) q.zone = l.zone; }); return { monsters, loot };
}
function hallFolk({ lay }) {
  const A = HALL.ante; return { monsters: [{ c: Math.floor(HALL.x), r: Math.floor(HALL.z) - 1, kind: 'knight', yaw: -Math.PI / 2, boss: true }], loot: [lay(A.x - 2, A.z - 4, 'chest', 4, 'cache'), lay(A.x + 2.4, A.z - 4, 'remains', 4), lay(A.x - 2, A.z + 4.6, 'urn', 4), lay(A.x + 2, A.z + 4.6, 'urn', 4)] };
}
