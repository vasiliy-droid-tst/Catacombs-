// A level without squares. Everything is one smooth shape: for any point (x, z) in metres it knows how far the nearest
// wall is, how high the floor lies and how high the roof hangs (`Shape`). Tunnels are bent tubes, rooms are rounds and
// ovals, caves are blobs that melt into each other. No Babylon here: freemesh.js draws it, physics.js bumps into it.
// Monsters still need something to plan a way with: `rows` is a fine net of 1 m points laid over the shape (nobody sees
// it, and they cut every corner they can: wayOn in map.js).
import { rollLoot } from './items.js';
import { PROP } from './rooms.js';

export const GRAIN = 0.25;          // metres between the points the shape is worked out for
const FAR = -3, SOFT = 1.8, STEEP = 1, ROOM = 0.42;
export const SKYTOP = 15, ABYSS = -40;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
export function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (x, z) => { let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// smooth noise, -1..1
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = ease(x - i), v = ease(z - j);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1;
}

// ---- the pieces. d(x, z): metres to its wall from inside (negative outside); q.h: its floor there
const round = (x, z, r, o) => ({ ...o, box: [x - r, z - r, x + r, z + r], half: o.half || r, d(px, pz, q) { q.h = o.h; return r - Math.hypot(px - x, pz - z); } });
const oval = (x, z, rx, rz, o) => ({ ...o, box: [x - rx, z - rz, x + rx, z + rz], half: o.half || Math.min(rx, rz), d(px, pz, q) { q.h = o.h; const u = (px - x) / rx, v = (pz - z) / rz, l = Math.hypot(u, v) || 1e-6, g = Math.hypot(u / rx, v / rz) || 1e-6; return l * (1 - l) / g; } });
// a bent tube through points [x, z, half width, floor]: rounded off between them (Catmull-Rom), then short straight bits
export function bend(pts, step = 1) {
  const out = [], n = pts.length;
  for (let i = 0; i + 1 < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)], k = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let j = 0; j < k; j++) { const t = j / k; out.push(b.map((_, m) => m > 1 ? mix(b[m], c[m], t) : 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t))); }
  }
  out.push(pts[n - 1].slice()); return out;
}
function tube(pts, o) {
  const P = bend(pts), xs = P.map(p => p[0]), zs = P.map(p => p[1]), w = Math.max(...P.map(p => p[2]));
  return { ...o, P, box: [Math.min(...xs) - w, Math.min(...zs) - w, Math.max(...xs) + w, Math.max(...zs) + w], half: o.half || w,
    d(px, pz, q) {
      let best = -1e9;
      for (let i = 0; i + 1 < P.length; i++) {
        const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1)), d = mix(a[2], b[2], t) - Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
        if (d > best) { best = d; q.h = mix(a[3], b[3], t); }
      }
      return best;
    } };
}

// plan: { W, H (metres), parts, decks (raised paths over the floor), pools, columns (rock left standing), face(x): where the
// mountain ends, ledge }. Everything about a point:
export class Shape {
  constructor(plan) {
    Object.assign(this, plan);
    const nx = this.nx = Math.round(this.W / GRAIN) + 1, nz = this.nz = Math.round(this.H / GRAIN) + 1, n = nx * nz;
    this.wallA = new Float32Array(n); this.rimA = new Float32Array(n); this.floorA = new Float32Array(n); this.roofA = new Float32Array(n); this.kind = new Uint8Array(n);
    const q = {};
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; this.work(i * GRAIN, j * GRAIN, q); this.wallA[k] = q.wall; this.rimA[k] = q.rim; this.floorA[k] = q.floor; this.roofA[k] = q.roof; this.kind[k] = q.kind; }
  }
  work(x, z, out) {
    let sum = 0, h = 0, up = 0, spring = 0, half = 0, wob = 0, bed = 0, top = 0, kind = 0; const q = this.q ||= {};
    this.parts.forEach((p, i) => {
      const b = p.box; if (x < b[0] + FAR || z < b[1] + FAR || x > b[2] - FAR || z > b[3] - FAR) return;
      const d = p.d(x, z, q); if (d < FAR) return;
      const w = Math.exp(SOFT * d); sum += w; h += w * q.h; up += w * p.rise; spring += w * (p.spring ?? 1.9); half += w * p.half; wob += w * (p.wob || 0); bed += w * (p.bed ?? (p.wob ? 1 : 0));
      if (w > top) { top = w; kind = i; }
    });
    let wall = FAR;
    if (sum) { h /= sum; up /= sum; spring /= sum; half /= sum; wob /= sum; bed /= sum; wall = Math.max(FAR, Math.log(sum) / SOFT); }
    // raw rock: the wall wanders
    if (wob) wall += wob * (noise(x * 0.23, z * 0.23) * 0.75 + noise(x * 0.61 + 40, z * 0.61) * 0.35);
    for (const c of this.columns) { const d = Math.hypot(x - c.x, z - c.z) - c.r; if (d < 2) wall = Math.min(wall, d + (c.r > 0.8 ? noise(x * 0.9 + 9, z * 0.9) * 0.28 : 0)); }
    const t = clamp(wall / (half * 0.92)); let roof = h + spring + up * Math.sin(t * Math.PI / 2) + bed * clamp(wall / 1.2) * (noise(x * 0.4 + 70, z * 0.4) * 0.45 + noise(x * 1.1, z * 1.1 + 30) * 0.16);
    let floor = h + bed * (noise(x * 0.3 + 20, z * 0.3 + 5) * 0.2 + noise(x * 0.9, z * 0.9 + 60) * 0.06);
    for (const p of this.pools) { const d = p.d(x, z, q) + (p.wob ?? 1) * noise(x * 0.35 + 3, z * 0.35); if (d > 0) floor = mix(floor, p.bottom, ease(d / p.bank)); }
    for (const p of this.decks) { const d = p.d(x, z, q); if (d > -p.edge) { const e = ease((d + p.edge) / p.edge); floor = mix(floor, q.h, e); roof = Math.max(roof, mix(roof, q.h + 2.5 + 1.3 * Math.sin(clamp(wall / 3) * Math.PI / 2), e)); } }
    if (floor > roof - 1.7 && wall > 0) roof = floor + 1.7;
    // the open mountainside
    const out_ = z - this.face(x); let rim = wall; out.sky = out_;
    if (out_ > wall) { wall = out_; kind = this.outside; }
    if (out_ > 0) { const L = this.ledge.d(x, z, q) + 0.5 * noise(x * 0.5, z * 0.5), f = this.ledge.h + noise(x * 0.4, z * 0.4) * 0.12; floor = rim > 0 ? mix(floor, f, ease(out_ / 2.5)) : f; rim = Math.min(wall, Math.max(L, -out_)); kind = this.outside; } else rim = wall;
    out.wall = wall; out.rim = rim; out.floor = floor; out.roof = roof; out.kind = kind; out.base = h;
    return out;
  }
  at(A, x, z) {
    const u = clamp(x / GRAIN, 0, this.nx - 1.001), v = clamp(z / GRAIN, 0, this.nz - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * this.nx + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + this.nx] * (1 - a) + A[k + this.nx + 1] * a) * b;
  }
  wall(x, z) { return this.at(this.wallA, x, z); }             // metres to the nearest rock (negative: inside it)
  rim(x, z) { return this.at(this.rimA, x, z); }               // the same, and the drop off the mountain counts too
  ground(x, z) { return this.at(this.floorA, x, z); }
  floor(x, z) { return z > this.face(x) && this.rim(x, z) < -0.2 ? -60 : this.at(this.floorA, x, z); }
  roof(x, z) { return this.at(this.roofA, x, z); }
  part(x, z) { return this.parts[this.kind[Math.round(clamp(z / GRAIN, 0, this.nz - 1)) * this.nx + Math.round(clamp(x / GRAIN, 0, this.nx - 1))]]; }
  sky(x, z) { return z - this.face(x); }
  water(x, z) { for (const p of this.pools) if (x > p.box[0] - 3 && z > p.box[1] - 3 && x < p.box[2] + 3 && z < p.box[3] + 3) return p.y; return -99; }
  // the way out of the wall at (x, z), length 1
  away(x, z, A = this.wallA) { const e = 0.3, a = this.at(A, x + e, z) - this.at(A, x - e, z), b = this.at(A, x, z + e) - this.at(A, x, z - e), l = Math.hypot(a, b) || 1; return [a / l, b / l]; }
  // the nearest place `off` metres from a wall, and the way it faces
  against(x, z, off) { let n = [0, 1]; for (let i = 0; i < 12; i++) { n = this.away(x, z); const d = off - this.wall(x, z); if (Math.abs(d) < 0.01) break; x += n[0] * d * 0.9; z += n[1] * d * 0.9; } n = this.away(x, z); return { x, z, nx: n[0], nz: n[1], yaw: Math.atan2(n[0], n[1]) }; }
  // the line where A crosses zero, as chains of [x, z] (marching triangles on a net of `s` metres); cell(poly) gets the inside pieces
  outline(val, s, cell = null) {
    const nx = Math.round(this.W / s), nz = Math.round(this.H / s), N = nx + 1, V = new Float32Array(N * (nz + 1)), next = new Map(), pt = new Map();
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) V[j * N + i] = val(i * s, j * s) || 1e-6;
    const X = k => (k % N) * s, Z = k => Math.floor(k / N) * s;
    const cut = (a, b) => { const key = a < b ? a * 1e6 + b : b * 1e6 + a; if (!pt.has(key)) { const t = clamp(V[a] / (V[a] - V[b]), 0.02, 0.98); pt.set(key, [mix(X(a), X(b), t), mix(Z(a), Z(b), t)]); } return key; };
    const tri = (a, b, c) => {
      const v = [a, b, c], n = v.filter(k => V[k] > 0).length; if (!n) return;
      if (n === 3) { cell?.(v.map(k => [X(k), Z(k), k])); return; }
      const poly = []; let from = null, to = null;
      for (let i = 0; i < 3; i++) { const p = v[i], q = v[(i + 1) % 3]; if (V[p] > 0) poly.push([X(p), Z(p), p]); if (V[p] > 0 !== V[q] > 0) { const k = cut(p, q); poly.push([...pt.get(k), k]); if (V[p] > 0) from = k; else to = k; } }
      next.set(from, to); cell?.(poly);
    };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * N + i, b = a + 1, c = a + N + 1, d = a + N; if ((i + j) % 2) { tri(a, b, d); tri(b, c, d); } else { tri(a, b, c); tri(a, c, d); } }
    // join them up: open ones from their first point, then the rings
    const has = new Set(next.values()), chains = [], go = k => { const c = [pt.get(k)]; let n = next.get(k); next.delete(k); while (n !== undefined) { c.push(pt.get(n)); const m = next.get(n); next.delete(n); n = m; } chains.push(c); };
    for (const k of [...next.keys()]) if (!has.has(k)) go(k);
    for (const k of [...next.keys()]) if (next.has(k)) go(k);
    return chains;
  }
}

// ------------------------------------------------------------------ the old catacombs, without squares
// The gallery winds down from the graveyard to a round ossuary. West: a rough tunnel through a mushroom cave. East: a pillared
// oval crypt, and a balcony over the great cavern with a path down along its wall. Beyond the lake a rock bridge crosses a rift;
// past it the cave opens on the mountainside, and west of it lies the shrine where this test ends.
const V = { spring: 2.3, rise: 1.3 }, C = { look: 'cave', wob: 0.5, spring: 1.9, rise: 1.6 };
const gallery = tube([[15, 14, 1.9, 0], [24, 11, 1.9, -0.1], [33, 14, 1.8, -0.5], [38, 22, 1.8, -0.9], [35, 31, 1.8, -1.3], [30, 39, 2, -1.5]], { ...V, look: 'brick' });
const east = tube([[34, 45, 1.9, -1.5], [43, 48, 1.8, -1.6], [51, 44, 1.8, -2.1], [60, 36, 1.9, -2.5]], { ...V, look: 'ashlar' });
const down = tube([[67, 38, 2, -2.5], [70, 46, 1.9, -2.5], [67, 55, 2.1, -2.5]], { ...V, look: 'mossy' });
// a side of a tube: a little round recess in its wall
const recess = (t, k, side, look) => { const i = Math.round(t * (k.P.length - 1)), a = k.P[Math.max(0, i - 1)], b = k.P[Math.min(k.P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), [x, z, w, h] = k.P[i]; return round(x - (b[1] - a[1]) / l * side * (w + 0.55), z + (b[0] - a[0]) / l * side * (w + 0.55), 1.25, { h, look, spring: 2.1, rise: 0.5 }); };
const PLAN = () => {
  const nooks = [recess(0.3, gallery, 1, 'ossuary'), recess(0.45, gallery, -1, 'ossuary'), recess(0.62, gallery, 1, 'ossuary'), recess(0.78, gallery, -1, 'ossuary'), recess(0.4, east, 1, 'ossuary'), recess(0.68, east, -1, 'ossuary')];
  const parts = [
    round(15, 14, 5, { h: 0, spring: 2.4, rise: 2.2, look: 'fresco' }), gallery, ...nooks,
    round(29, 45, 7.6, { h: -1.5, spring: 2.5, rise: 3.8, look: 'ossuary' }),
    tube([[23, 47, 2.1, -1.5], [16, 50, 2, -2.3], [11, 57, 2.4, -3.4], [13, 66, 2, -4.5], [21, 71, 2.1, -5.5], [30, 74, 2.6, -6.4]], C),
    oval(11, 57, 7, 6, { ...C, h: -3.4, wob: 1, rise: 3.2, look: 'cave' }),
    east, oval(68, 31, 11.5, 8.8, { h: -2.5, spring: 3, rise: 3.4, look: 'ashlar' }),
    tube([[77, 27, 1.5, -2.5], [82, 24, 1.5, -2.5]], { ...V, spring: 2.1, rise: 0.8, look: 'marble' }), round(86, 22, 4.4, { h: -2.5, spring: 2.6, rise: 2.4, look: 'marble' }),
    down,
    round(49, 70, 15, { ...C, h: -6.5, wob: 1.5, spring: 2.4, rise: 8.5 }), round(62, 66, 12.5, { ...C, h: -6.3, wob: 1.2, spring: 2.6, rise: 8 }), round(36, 76, 10, { ...C, h: -6.6, wob: 1.4, rise: 5.5 }),
    round(58, 88, 8.5, { ...C, h: -6.4, wob: 1.1, rise: 4.8 }), tube([[56, 78, 4, -6.4], [58, 88, 4, -6.4]], { ...C, rise: 4 }),
    tube([[60, 93, 2.6, -6.2], [63, 99, 2.4, -5.6], [64, 106, 3, -5]], { ...C, rise: 2 }),
    tube([[52, 89, 2.2, -6.5], [42, 93, 2, -6.3], [33, 95, 2, -6], [26, 95, 2, -6]], C), round(23, 95, 5, { h: -6, spring: 2.5, rise: 3, look: 'marble' }),
    { look: 'rock', box: [0, 0, 0, 0], half: 1, rise: 0, d: () => -99 },          // out on the mountain
  ];
  const deck = (pts, edge) => ({ ...tube(pts, { rise: 0 }), edge }), pool = (d, bottom, bank, y, wob) => ({ ...d, bottom, bank, y, wob });
  return { W: 96, H: 124, parts, outside: parts.length - 1,
    columns: [{ x: 54, z: 61, r: 1.5 }, { x: 40, z: 66, r: 1.2 }, { x: 57, z: 73, r: 1.1 }, { x: 35, z: 80, r: 1 }, { x: 47, z: 80, r: 1.3 }, { x: 8, z: 59, r: 0.9 }],
    pools: [pool(oval(46, 71, 10, 7.5, { h: 0 }), -8, 4.5, -6.95), pool(round(12, 60, 2.6, { h: 0 }), -4, 1.6, -3.62, 0.5), pool(round(68, 31, 4.6, { h: 0 }), -3.4, 1.7, -99, 0),
      pool(tube([[49.5, 87, 0.4, 0], [55, 88.5, 2.6, 0], [66, 88, 2.8, 0]], { rise: 0 }), -8.9, 1.3, -8.55, 0.6)],
    decks: [deck([[67, 53, 3, -2.5], [70.6, 58, 3.7, -2.6], [74.4, 65, 3.7, -3.8], [72.6, 73, 3.7, -5.1], [65, 79, 2.4, -6.3]], 1.1), deck([[59, 83, 1.3, -6.3], [59.6, 88, 1.1, -6.0], [60, 93, 1.3, -6.2]], 0.5),
      // (ways out of the rift, one on each side of the bridge)
      deck([[56.8, 88.4, 0.9, -8.7], [53, 88, 0.9, -7.7], [48.6, 87.6, 1, -6.4]], 0.7), deck([[62.4, 89, 0.8, -8.7], [64.2, 87.4, 0.8, -7.6], [64.6, 84.4, 0.9, -6.4]], 0.6),
      { ...round(47, 72, 1.6, { h: -6.55 }), edge: 1.8 }],
    face: x => 104 + 1.6 * Math.sin(x * 0.17) + 0.8 * Math.sin(x * 0.43 + 1), ledge: oval(64, 107, 11, 6, { h: -5 }) };
};

const MEN = [
  [34, 15, 'skeleton'], [38, 24, 'skeleton'], [34, 33, 'zombie'], [25, 42, 'skeleton'], [32, 48, 'skeleton'], [28, 49, 'skeleton'], [22, 45, 'spider'],
  [9, 55, 'goblin'], [12, 54, 'goblin'], [14, 58, 'goblin'], [8, 62, 'orc'], [22, 72, 'spider'],
  [52, 44, 'zombie'], [62, 28, 'skeleton', 1], [74, 34, 'skeleton', 1], [73, 28, 'zombie'], [64, 35, 'bat'], [71, 32, 'bat'], [86, 20, 'brute'],
  [66, 56, 'bowman'], [60, 62, 'bandit'], [62, 60, 'bandit'], [40, 60, 'goblin'], [38, 62, 'goblin'], [42, 61, 'orc'], [55, 78, 'zombie'], [33, 72, 'zombie'], [44, 74, 'lurker'], [52, 66, 'bat'], [58, 69, 'bat'],
  [61, 106, 'bandit'], [66, 107, 'bowman'], [68, 105, 'bandit'], [40, 93, 'ghoul'], [24, 93, 'brute'],
];
const LOOT = [[12.5, 11.5, 'urn'], [31, 16.2, 'urn'], [23.6, 48.5, 'chest'], [35, 43, 'urn'], [6, 56, 'remains'], [15, 53, 'chest'], [76, 34, 'urn'], [60, 26, 'urn'], [87.5, 24, 'chest'], [85, 19.5, 'urn'], [47, 72, 'chest'], [65, 63, 'remains'], [30, 80, 'urn'], [71, 106, 'chest'], [57, 105, 'remains'], [21, 97, 'chest'], [20, 93, 'urn']];

// the same kind of thing makeWorld (world.js) gives: one floor by itself. S: the shape
let made = null;
export function makeFreeWorld(seed) {
  const S = made ||= new Shape(PLAN()), rand = random(seed ^ 0x3c1d), W = S.W, H = S.H, props = [], glows = [], solids = {}, zone = 1;
  const block = s => { const r = s.r; for (let j = Math.floor(s.z - r); j <= Math.floor(s.z + r); j++) for (let i = Math.floor(s.x - r); i <= Math.floor(s.x + r); i++) (solids[i + ',' + j] ||= []).push(s); };
  const add = (t, x, z, yaw = 0, s = 1) => {
    if (S.wall(x, z) < -0.1) return; props.push({ t, x, z, yaw, s, zone }); const k = PROP[t]; if (!k) return; const y0 = S.ground(x, z) - 0.3, y1 = S.ground(x, z) + k.h, m = Math.abs(s);
    if (k.r) { block({ x, z, r: k.r * Math.min(1.3, m), y0, y1 }); return; }
    // a long thing that may stand at any angle: a row of rounds
    const r = Math.min(k.hx, k.hz), l = Math.max(k.hx, k.hz) - r, n = Math.max(1, Math.ceil(l / r)), [ax, az] = k.hx >= k.hz ? [Math.cos(yaw), -Math.sin(yaw)] : [Math.sin(yaw), Math.cos(yaw)];
    for (let i = -n; i <= n; i++) block({ x: x + ax * l * i / n, z: z + az * l * i / n, r: r * 1.05, y0, y1 });
  };
  const wallside = (t, x, z, off, s = 1) => { const p = S.against(x, z, off); add(t, p.x, p.z, p.yaw, s); return p; };
  const glow = (x, z, y, color, k, flicker = 0, range = 0) => glows.push({ x, z, y, color, k, zone, flicker, range }), fire = (x, z) => { add('brazier', x, z); glow(x, z, 1.6, [1, 0.55, 0.22], 1.4, 1); };
  const ring = (x, z, rx, rz, n, a0, f) => { for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; f(x + Math.cos(a) * rx, z + Math.sin(a) * rz, a); } };
  const TEAL = [0.25, 0.9, 0.75], VIOLET = [0.62, 0.36, 1], BLUE = [0.3, 0.7, 1], WARM = [1, 0.7, 0.36];
  // the round room under the graveyard
  wallside('statue', 11, 17, 0.7); wallside('statue', 11, 11, 0.7); wallside('candles', 14, 18.5, 0.6); glow(14, 14, 2.6, WARM, 1.1);
  // the recesses of the galleries: bones, candles, chains
  S.parts.filter(p => p.half === 1.25).forEach((p, i) => { const x = (p.box[0] + p.box[2]) / 2, z = (p.box[1] + p.box[3]) / 2, q = wallside(i % 3 === 1 ? 'candles' : 'heap', x, z, 0.55, 0.9); if (i % 2) { wallside('chains', x, z, 0.08); } if (i % 3 === 1) glow(q.x + q.nx * 0.5, q.z + q.nz * 0.5, 1.1, WARM, 0.8); });
  // the ossuary: a ring of pillars built of bones round an altar
  ring(29, 45, 4.4, 4.4, 6, 0, (x, z) => add('bonepillar', x, z)); add('altar', 29, 45, Math.PI); add('candles', 29, 46.2); glow(29, 45, 2.4, WARM, 1.6);
  for (const [x, z] of [[24, 41], [34, 50], [27, 52], [35, 41]]) wallside('heap', x, z, 0.6, 1 + rand() * 0.3);
  // the mushroom cave
  for (let i = 0; i < 26; i++) { const a = rand() * 6.28, x = 11 + Math.cos(a) * 7, z = 57 + Math.sin(a) * 6, p = S.against(x, z, 0.7 + rand() * 0.9); if (S.part(p.x, p.z).look !== 'cave' || Math.hypot(p.x - 12, p.z - 60) < 2.6) continue; add(rand() < 0.45 ? 'shroom' : 'shrooms', p.x, p.z, rand() * 6, 0.8 + rand()); }
  glow(8, 55, 1.4, TEAL, 1.5); glow(14, 59, 1.6, TEAL, 1.3);
  // the oval crypt: a sunken middle with the great tomb, columns round it, cold fires
  const pillars = []; ring(68, 31, 8, 5.9, 10, 0.31, (x, z) => { pillars.push({ x, z, r: 0.42 }); block({ x, z, r: 0.5, y0: -9, y1: 9 }); });
  add('altar', 68, 31, 0.3, 1.25); for (const [x, z] of [[66, 33], [70, 29]]) { add('brazier', x, z, 0, -1); glow(x, z, 1.5, [0.32, 0.6, 1], 1.5); }
  for (const [x, z] of [[58, 28], [63, 23], [73, 23], [78, 36], [60, 37.5], [74, 39]]) wallside('statue', x, z, 0.7);
  for (const [x, z] of [[83, 19], [89, 19], [89.5, 24]]) wallside('statue', x, z, 0.6); glow(86, 22, 2.6, [1, 0.76, 0.34], 1.7);
  // the great cavern: crystals and mushrooms along its walls, fires where the raiders camp
  for (const [x, z, v] of [[36, 60, 1], [30, 72, 1], [52, 84, -1], [49, 57, -1], [27, 79, 1], [63, 79, -1], [40, 84, 1]]) { const p = wallside('crystal', x, z, 0.9, (1.2 + rand() * 0.7) * v), c = v > 0 ? VIOLET : BLUE; glow(p.x + p.nx, p.z + p.nz, 1.8, c, 2.1, 0, 16); for (const e of [-1, 1]) wallside('crystal', x + e * (0.9 + rand()), z + e * 0.7, 0.6, (0.6 + rand() * 0.4) * v); }
  // moonlight through a crack in its roof, onto the island in the lake
  const beam = { x: 48.5, z: 70.5, r: 2.2 }; glow(48.5, 70.5, 7, [0.55, 0.68, 1], 1.9, 0, 34); glow(64, 66, 6, [0.5, 0.6, 0.95], 0.8, 0, 22);
  add('crystal', 45.7, 73, 0, 1.3); glow(47, 72, 1.8, VIOLET, 1.5);
  for (let i = 0; i < 16; i++) { const a = rand() * 6.28, p = S.against(49 + Math.cos(a) * 15, 70 + Math.sin(a) * 14, 0.8 + rand()); if (S.wall(p.x, p.z) > 0.5 && S.ground(p.x, p.z) > -6.9) add(rand() < 0.4 ? 'shroom' : 'shrooms', p.x, p.z, rand() * 6, 0.8 + rand() * 0.9); }
  fire(62.5, 62.5); wallside('crate', 65, 58, 0.7); wallside('barrel', 60, 55, 0.6);
  // over the rift, the mountainside, the shrine
  wallside('crystal', 64, 84, 0.8, -1.1); glow(63, 86, 1.6, BLUE, 1.4); fire(65, 105.6); wallside('crate', 58, 106, 0.8); wallside('barrel', 70, 105, 0.7);
  ring(23, 95, 4.1, 4.1, 5, 0.63, (x, z, a) => add('statue', x, z, Math.atan2(23 - x, 95 - z))); fire(23, 95);
  // rocks fallen from the roof: against the walls, and a few in the open
  const rocks = [];
  for (let i = 0; i < 5000 && rocks.length < 110; i++) {
    const x = rand() * W, z = 40 + rand() * 66, w = S.rim(x, z); if (w < 0.2 || w > 3.4 || w > 1.3 && rand() < 0.8) continue; const part = S.part(x, z); if (part.look !== 'cave' && part.look !== 'rock') continue;
    const r = 0.25 + rand() * rand() * 0.75; if (S.water(x, z) > S.ground(x, z) + 0.4 || rocks.some(o => Math.hypot(o.x - x, o.z - z) < o.r + r + 0.4) || props.some(o => Math.hypot(o.x - x, o.z - z) < r + 0.8) || S.decks.some(k => k.d(x, z, {}) > -0.8 - r)) continue;
    // (never a gap too narrow to pass: half in the wall with room before it, or well out in the open)
    if (w > r * 0.7 && w < r + 1.4) continue;
    if (w < r + 1.4) { const [nx, nz] = S.away(x, z); if ([1, 1.7, 2.4].some(d => S.rim(x + nx * (r + d), z + nz * (r + d)) < Math.min(1, d * 0.6))) continue; }
    rocks.push({ x, z, r, turn: rand() * 6.28 }); if (r > 0.38) block({ x, z, r: r * 0.92, y0: S.ground(x, z) - 0.3, y1: S.ground(x, z) + r * 1.05 });
  }
  // ---- the net for finding a way: a point every metre
  const tilt = (x, z) => Math.hypot(S.ground(x + 0.3, z) - S.ground(x - 0.3, z), S.ground(x, z + 0.3) - S.ground(x, z - 0.3)) / 0.6;
  const g = [], open = (x, z, m) => S.rim(x, z) >= m && tilt(x, z) < STEEP * 0.75 && !(solids[Math.floor(x) + ',' + Math.floor(z)] || []).some(s => Math.hypot(x - s.x, z - s.z) < s.r + 0.38);
  for (let r = 0; r < H; r++) { const row = []; for (let c = 0; c < W; c++) { const x = c + 0.5, z = r + 0.5; row.push(S.wall(x, z) <= 0 ? '#' : S.rim(x, z) <= 0 ? '~' : !open(x, z, ROOM) ? ',' : S.sky(x, z) > 0 ? 'e' : S.water(x, z) > S.ground(x, z) + 0.08 ? 'w' : '.'); } g.push(row); }
  const can = (c, r) => '.we'.includes(g[r]?.[c] ?? '#'), shut = new Uint8Array(W * H).fill(15);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (can(c, r)) for (const [dc, dr, bit] of [[0, -1, 1], [0, 1, 2], [1, 0, 4], [-1, 0, 8]]) {
    if (!can(c + dc, r + dr)) continue; let ok = open(c + 0.5 + dc / 2, r + 0.5 + dr / 2, 0.3), h = S.ground(c + 0.5, r + 0.5);
    for (let i = 1; i <= 4 && ok; i++) { const q = S.ground(c + 0.5 + dc * i / 4, r + 0.5 + dr * i / 4); if (Math.abs(q - h) > STEEP / 4) ok = false; h = q; }
    if (ok) shut[r * W + c] &= ~bit;
  }
  // what cannot be walked to from the start is no place for anybody
  const seen = new Uint8Array(W * H), todo = [[15, 14]]; seen[14 * W + 15] = 1;
  for (let i = 0; i < todo.length; i++) { const [c, r] = todo[i], b = shut[r * W + c]; for (const [dc, dr, bit] of [[0, -1, 1], [0, 1, 2], [1, 0, 4], [-1, 0, 8]]) if (!(b & bit) && !seen[(r + dr) * W + c + dc]) { seen[(r + dr) * W + c + dc] = 1; todo.push([c + dc, r + dr]); } }
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (can(c, r) && !seen[r * W + c]) g[r][c] = ',';
  const near = (x, z) => { let b = null, bd = 1e9; for (let r = Math.floor(z) - 4; r <= z + 4; r++) for (let c = Math.floor(x) - 4; c <= x + 4; c++) if (can(c, r)) { const d = Math.hypot(c + 0.5 - x, r + 0.5 - z); if (d < bd) { bd = d; b = { c, r }; } } return b; };
  const monsters = MEN.map(([x, z, kind, armored], i) => ({ ...near(x, z), kind, armored: !!armored, yaw: rand() * 6.28, id: 1000 + i + 1 })).filter(m => m.c !== undefined);
  const loot = LOOT.map(([x, z, kind]) => { const k = open(x, z, 0.35) ? { c: Math.floor(x), r: Math.floor(z) } : near(x, z), px = open(x, z, 0.35) ? x : k.c + 0.5, pz = open(x, z, 0.35) ? z : k.r + 0.5; return { c: k.c, r: k.r, dx: px - k.c - 0.5, dz: pz - k.r - 0.5, yaw: rand() * 6.28, kind, items: rollLoot(rand, 2, kind), zone }; });
  const start = { c: 14, r: 14 }, part = { f: { yaw: 1.9 }, depth: 2, zone, W, H, oc: 0, or: 0, lift: 0, start, monsters, loot, name: 'The old catacombs, without squares', theme: 'first', surface: false };
  // where torches hang (each slides to the nearest wall)
  const torches = [[18, 18], [23, 8.8], [30, 11], [40, 19], [36.5, 27], [31, 35], [22, 43], [36, 48], [40, 49], [49, 47], [55, 42], [61, 24.5], [75, 24.5], [77, 37], [70, 40], [72, 47], [64.5, 52], [18, 51], [19.5, 98], [27, 92]].map(([x, z]) => { const p = S.against(x, z, 0.02); return { x: p.x, z: p.z, h: S.ground(p.x + p.nx * 0.3, p.z + p.nz * 0.3), nx: p.nx, nz: p.nz }; });
  // stone arches: along the built tunnels every few metres, and where one kind of building meets another
  const arches = []; for (const t of [gallery, east, down]) for (let i = 3; i < t.P.length - 2; i += 4) { const a = t.P[i - 1], b = t.P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); arches.push({ x: t.P[i][0], z: t.P[i][1], dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l }); }
  return { free: S, first: 2, last: 2, rows: g.map(r => r.join('')), extra: { free: S, solids, shut, zone: new Uint8Array(W * H).fill(zone) }, parts: [part], zones: [null, part], props, glows, rails: [], beam, start, yaw: 1.9, rocks, pillars, torches, arches,
    spots: [[14, 14], [14, 12.6], [14, 15.4], [12.6, 13.4], [12.6, 15], [15.6, 12], [15.6, 16], [16.5, 14]].map(([x, z]) => ({ x, z })), end: { x: 23, z: 95 } };
}
