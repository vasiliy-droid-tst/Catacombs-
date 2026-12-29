// A level without squares. Everything is one smooth shape: for any point (x, z) in metres it knows how far the nearest
// wall is, how high the floor lies and how high the roof hangs (`Shape`). Tunnels are bent tubes, rooms are rounds and
// ovals, caves are blobs that melt into each other. No Babylon here: freemesh.js draws it, physics.js bumps into it.
// Monsters still need something to plan a way with: `rows` is a fine net of 1 m points laid over the shape (nobody sees
// it, and they cut every corner they can: wayOn in map.js). What is where: freeplan.js.

import { inDoor } from './secrets.js';

export const GRAIN = 0.25;          // metres between the points the shape is worked out for
const FAR = -3, SOFT = 1.8, BIN = 4;
export const SKYTOP = 15, ABYSS = -40;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
export function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (x, z) => { let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// smooth noise, -1..1
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = ease(x - i), v = ease(z - j);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1;
}

// ---- the pieces. d(x, z): metres to its wall from inside (negative outside); q.h: its floor there
export const round = (x, z, r, o) => ({ ...o, box: [x - r, z - r, x + r, z + r], half: o.half || r, d(px, pz, q) { q.h = o.h; return r - Math.hypot(px - x, pz - z); } });
export const oval = (x, z, rx, rz, o) => ({ ...o, box: [x - rx, z - rz, x + rx, z + rz], half: o.half || Math.min(rx, rz), d(px, pz, q) { q.h = o.h; const u = (px - x) / rx, v = (pz - z) / rz, l = Math.hypot(u, v) || 1e-6, g = Math.hypot(u / rx, v / rz) || 1e-6; return l * (1 - l) / g; } });
// a bent tube through points [x, z, half width, floor]: rounded off between them (Catmull-Rom), then short straight bits
export function bend(pts, step = 1) {
  const out = [], n = pts.length;
  for (let i = 0; i + 1 < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)], k = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let j = 0; j < k; j++) { const t = j / k; out.push(b.map((_, m) => m > 1 ? mix(b[m], c[m], t) : 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t))); }
  }
  out.push(pts[n - 1].slice()); return out;
}
export function tube(pts, o) {
  const P = bend(pts), xs = P.map(p => p[0]), zs = P.map(p => p[1]), w = Math.max(...P.map(p => p[2]));
  return { ...o, P, box: [Math.min(...xs) - w, Math.min(...zs) - w, Math.max(...xs) + w, Math.max(...zs) + w], half: o.half || w,
    // (seg: only these bits of it, the others are too far off)
    near(x0, z0, x1, z1) { const l = []; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], m = Math.max(a[2], b[2]) - FAR; if (Math.min(a[0], b[0]) - m < x1 && Math.max(a[0], b[0]) + m > x0 && Math.min(a[1], b[1]) - m < z1 && Math.max(a[1], b[1]) + m > z0) l.push(i); } return l; },
    d(px, pz, q, seg) {
      let best = -1e9;
      for (let j = 0, n = seg ? seg.length : P.length - 1; j < n; j++) {
        const i = seg ? seg[j] : j, a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1)), d = mix(a[2], b[2], t) - Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
        if (d > best) { best = d; q.h = mix(a[3], b[3], t); }
      }
      return best;
    } };
}

// plan: { W, H (metres), n0 (where the noise starts), parts [{ ..., zone, look, open: under the sky }], decks (raised paths over
// the floor), pools, columns (rock left standing), holes (walls standing in the open), hill(x, z): the ground out there, faces:
// where the mountain ends ({ box, z(x), ledge, part }) }. Everything about a point:
export class Shape {
  constructor(plan) {
    Object.assign(this, plan); this.hot = plan.pools.some(p => p.lava);
    const nx = this.nx = Math.round(this.W / GRAIN) + 1, nz = this.nz = Math.round(this.H / GRAIN) + 1, n = nx * nz;
    this.wallA = new Float32Array(n).fill(FAR); this.rimA = new Float32Array(n).fill(FAR); this.floorA = new Float32Array(n); this.roofA = new Float32Array(n).fill(3); this.skyA = new Float32Array(n).fill(-4); this.kind = new Uint16Array(n);
    this.gate = null; this.fill();
  }
  // more pieces, dug later (secrets.js): only the ground round them is worked out again
  carve(parts) { this.parts.push(...parts); for (const p of parts) this.fill(p.box); }
  // doorways that are walled up count as rock. gate: which 4 m squares have one near
  shut(doors) {
    const l = this.doors = doors.filter(d => !d.open), gw = this.gw = Math.ceil(this.W / BIN) + 1; this.gate = null; if (!l.length) return; this.gate = new Uint8Array(gw * (Math.ceil(this.H / BIN) + 1));
    for (const d of l) for (let j = Math.max(0, Math.floor((d.z - 5) / BIN)); j <= (d.z + 5) / BIN; j++) for (let i = Math.max(0, Math.floor((d.x - 5) / BIN)); i <= Math.min(gw - 1, (d.x + 5) / BIN); i++) this.gate[j * gw + i] = 1;
  }
  gated(x, z) { return this.gate !== null && this.gate[(z / BIN | 0) * this.gw + (x / BIN | 0)] === 1; }
  sealed(x, z, v) { for (const d of this.doors) if (Math.abs(x - d.x) < 5 && Math.abs(z - d.z) < 5) v = Math.min(v, inDoor(d, x, z)); return v; }
  // the same shape with every doorway open (for building its walls)
  get bare() { return Object.create(this, { gate: { value: null } }); }
  fill(box = null) {
    const { nx, nz } = this, per = BIN / GRAIN, q = {};
    // bin by bin (4 m), so that a point only looks at the pieces near it; solid rock costs nothing
    for (let bz = 0; bz * per < nz; bz++) for (let bx = 0; bx * per < nx; bx++) {
      const x0 = bx * BIN, z0 = bz * BIN, x1 = x0 + BIN, z1 = z0 + BIN; if (box && (box[0] + FAR > x1 || box[2] - FAR < x0 || box[1] + FAR > z1 || box[3] - FAR < z0)) continue;
      const by = (l, m) => l.filter(p => p.box[0] - m < x1 && p.box[2] + m > x0 && p.box[1] - m < z1 && p.box[3] + m > z0);
      const B = this.bin = { parts: [], decks: by(this.decks, 2), pools: by(this.pools, 3), columns: this.columns.filter(c => c.x > x0 - c.r - 3 && c.x < x1 + c.r + 3 && c.z > z0 - c.r - 3 && c.z < z1 + c.r + 3), face: this.faces.find(f => f.box[0] < x1 && f.box[2] > x0 && f.box[1] < z1 && f.box[3] > z0) };
      this.parts.forEach((p, i) => { if (!by([p], -FAR).length) return; const seg = p.near?.(x0, z0, x1, z1); if (!seg || seg.length) B.parts.push({ p, i, seg }); });
      if (!B.parts.length && !B.face) continue;
      for (let j = bz * per; j < Math.min(nz, (bz + 1) * per); j++) for (let i = bx * per; i < Math.min(nx, (bx + 1) * per); i++) { const k = j * nx + i; this.work(i * GRAIN, j * GRAIN, q); this.wallA[k] = q.wall; this.rimA[k] = q.rim; this.floorA[k] = q.floor; this.roofA[k] = q.roof; this.kind[k] = q.kind; this.skyA[k] = q.sky; }
    }
  }
  work(x, z, out) {
    let sum = 0, h = 0, up = 0, spring = 0, half = 0, wob = 0, bed = 0, top = 0, kind = 0, yard = 0, yk = 0, yt = 0; const q = this.q ||= {}, B = this.bin, u = x - this.n0[0], v = z - this.n0[1];
    for (const { p, i, seg } of B.parts) {
      const d = p.d(x, z, q, seg); if (d < FAR) continue;
      const w = Math.exp(SOFT * d);
      if (p.open) { yard += w; if (w > yt) { yt = w; yk = i; } continue; }
      sum += w; h += w * q.h; up += w * p.rise; spring += w * (p.spring ?? 1.9); half += w * p.half; wob += w * (p.wob || 0); bed += w * (p.bed ?? (p.wob ? 1 : 0));
      if (w > top) { top = w; kind = i; }
    }
    let wall = FAR;
    if (sum) { h /= sum; up /= sum; spring /= sum; half /= sum; wob /= sum; bed /= sum; wall = Math.max(FAR, Math.log(sum) / SOFT); }
    // raw rock: the wall wanders
    if (wob) wall += wob * (noise(u * 0.23, v * 0.23) * 0.75 + noise(u * 0.61 + 40, v * 0.61) * 0.35);
    for (const c of B.columns) { const d = Math.hypot(x - c.x, z - c.z) - c.r; if (d < 2) wall = Math.min(wall, d + (c.r > 0.8 ? noise(u * 0.9 + 9, v * 0.9) * 0.28 : 0)); }
    const t = clamp(wall / (half * 0.92)); let roof = h + spring + up * Math.sin(t * Math.PI / 2) + bed * clamp(wall / 1.2) * (noise(u * 0.4 + 70, v * 0.4) * 0.45 + noise(u * 1.1, v * 1.1 + 30) * 0.16);
    let floor = h + bed * (noise(u * 0.3 + 20, v * 0.3 + 5) * 0.2 + noise(u * 0.9, v * 0.9 + 60) * 0.06);
    for (const p of B.pools) { const d = p.d(x, z, q) + (p.wob ?? 1) * noise(u * 0.35 + 3, v * 0.35); if (d > 0) floor = mix(floor, p.bottom, ease(d / p.bank)); }
    for (const p of B.decks) { const d = p.d(x, z, q); if (d > -p.edge) { const e = ease((d + p.edge) / p.edge); floor = mix(floor, q.h, e); roof = Math.max(roof, mix(roof, q.h + 2.5 + 1.3 * Math.sin(clamp(wall / 3) * Math.PI / 2), e)); } }
    if (floor > roof - 1.7 && wall > 0) roof = floor + 1.7;
    let rim = wall, sky = -4;
    // out in the open, inside the yard's wall: the ground is the hill's, and houses and broken walls stand in it
    if (yard) {
      let y = Math.max(FAR, Math.log(yard) / SOFT) + 0.35 * noise(u * 0.16 + 11, v * 0.16);
      for (const c of this.holes) { const b = c.box; if (x > b[0] - 3 && z > b[1] - 3 && x < b[2] + 3 && z < b[3] + 3) y = Math.min(y, -c.d(x, z, q)); }
      sky = y; if (y > 0) { floor = this.hill(x, z); if (!sum) roof = floor + 9; kind = yk; } else if (y > wall) { kind = yk; floor = this.hill(x, z); }
      rim = wall = Math.max(wall, y);
    }
    // the open mountainside
    const f = B.face; if (f && x >= f.box[0] && z >= f.box[1] && x <= f.box[2] && z <= f.box[3]) {
      const o = z - f.z(x); sky = o; if (o > wall) { wall = o; kind = f.part; }
      if (o > 0) { const L = f.ledge.d(x, z, q) + 0.5 * noise(u * 0.5, v * 0.5), g = f.ledge.h + noise(u * 0.4, v * 0.4) * 0.12; floor = rim > 0 ? mix(floor, g, ease(o / 2.5)) : g; rim = Math.min(wall, Math.max(L, -o)); kind = f.part; } else rim = wall;
    }
    out.wall = wall; out.rim = rim; out.floor = floor; out.roof = roof; out.kind = kind; out.sky = Math.max(-4, sky);
    return out;
  }
  at(A, x, z) {
    const u = clamp(x / GRAIN, 0, this.nx - 1.001), v = clamp(z / GRAIN, 0, this.nz - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * this.nx + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + this.nx] * (1 - a) + A[k + this.nx + 1] * a) * b;
  }
  wall(x, z) { const v = this.at(this.wallA, x, z); return this.gated(x, z) ? this.sealed(x, z, v) : v; }             // metres to the nearest rock (negative: inside it)
  rim(x, z) { const v = this.at(this.rimA, x, z); return this.gated(x, z) ? this.sealed(x, z, v) : v; }               // the same, and the drop off the mountain counts too
  ground(x, z) { return this.at(this.floorA, x, z); }
  floor(x, z) { return this.rim(x, z) < -0.2 && this.wall(x, z) > 0.1 ? -60 : this.at(this.floorA, x, z); }
  roof(x, z) { return this.at(this.roofA, x, z); }
  part(x, z) { return this.parts[this.kind[Math.round(clamp(z / GRAIN, 0, this.nz - 1)) * this.nx + Math.round(clamp(x / GRAIN, 0, this.nx - 1))]]; }
  sky(x, z) { return this.at(this.skyA, x, z); }              // how far out under the open sky (negative: under a roof)
  zone(x, z) { return this.wall(x, z) > -2.9 ? this.part(x, z).zone : 0; }
  water(x, z) { for (const p of this.pools) if (x > p.box[0] - 3 && z > p.box[1] - 3 && x < p.box[2] + 3 && z < p.box[3] + 3) return p.y; return -99; }
  lava(x, z) { for (const p of this.pools) if (p.lava && x > p.box[0] - 3 && z > p.box[1] - 3 && x < p.box[2] + 3 && z < p.box[3] + 3 && this.over(p, x, z)) return p.y > this.ground(x, z) + 0.05; return false; }      // standing here burns
  over(p, x, z) { return p.d(x, z, this.q) + (p.wob ?? 1) > -0.8; }        // (its box reaches further than the pool: over a stair going down beside it, say)
  // the way out of the wall at (x, z), length 1
  away(x, z, A = this.wallA) { const e = 0.3, g = A !== this.skyA && this.gated(x, z), at = (x, z) => g ? this.sealed(x, z, this.at(A, x, z)) : this.at(A, x, z), a = at(x + e, z) - at(x - e, z), b = at(x, z + e) - at(x, z - e), l = Math.hypot(a, b) || 1; return [a / l, b / l]; }
  // the nearest place `off` metres from a wall, and the way it faces
  against(x, z, off) { let n = [0, 1]; for (let i = 0; i < 12; i++) { n = this.away(x, z); const d = off - this.wall(x, z); if (Math.abs(d) < 0.01) break; x += n[0] * d * 0.9; z += n[1] * d * 0.9; } n = this.away(x, z); return { x, z, nx: n[0], nz: n[1], yaw: Math.atan2(n[0], n[1]) }; }
  // the line where A crosses zero, as chains of [x, z] (marching triangles on a net of `s` metres); cell(poly) gets the inside pieces.
  // box: only that part of the map. In small steps (a generator); outline: all at once
  outline(val, s, cell = null, box = null) { const it = this.trace(val, s, cell, box); let r; do r = it.next(); while (!r.done); return r.value; }
  *trace(val, s, cell = null, box = null) {
    const i0 = box ? Math.max(0, Math.floor(box[0] / s)) : 0, j0 = box ? Math.max(0, Math.floor(box[1] / s)) : 0, nx = Math.min(Math.round(this.W / s), box ? Math.ceil(box[2] / s) : 1e9) - i0, nz = Math.min(Math.round(this.H / s), box ? Math.ceil(box[3] / s) : 1e9) - j0, N = nx + 1, V = new Float32Array(N * (nz + 1)), next = new Map(), pt = new Map();
    for (let j = 0; j <= nz; j++) { for (let i = 0; i <= nx; i++) V[j * N + i] = val((i + i0) * s, (j + j0) * s) || 1e-6; if (j % 12 === 11) yield; }
    const X = k => (k % N + i0) * s, Z = k => (Math.floor(k / N) + j0) * s;
    const cut = (a, b) => { const key = a < b ? a * 1e6 + b : b * 1e6 + a; if (!pt.has(key)) { const t = clamp(V[a] / (V[a] - V[b]), 0.02, 0.98); pt.set(key, [mix(X(a), X(b), t), mix(Z(a), Z(b), t)]); } return key; };
    const tri = (a, b, c) => {
      const v = [a, b, c], n = v.filter(k => V[k] > 0).length; if (!n) return;
      if (n === 3) { cell?.(v.map(k => [X(k), Z(k), k])); return; }
      const poly = []; let from = null, to = null;
      for (let i = 0; i < 3; i++) { const p = v[i], q = v[(i + 1) % 3]; if (V[p] > 0) poly.push([X(p), Z(p), p]); if (V[p] > 0 !== V[q] > 0) { const k = cut(p, q); poly.push([...pt.get(k), k]); if (V[p] > 0) from = k; else to = k; } }
      next.set(from, to); cell?.(poly);
    };
    for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { const a = j * N + i, b = a + 1, c = a + N + 1, d = a + N; if (V[a] <= 0 && V[b] <= 0 && V[c] <= 0 && V[d] <= 0) continue; if ((i + i0 + j + j0) % 2) { tri(a, b, d); tri(b, c, d); } else { tri(a, b, c); tri(a, c, d); } } if (j % 6 === 5) yield; }
    // join them up: open ones from their first point, then the rings
    const has = new Set(next.values()), chains = [], go = k => { const c = [pt.get(k)]; let n = next.get(k); next.delete(k); while (n !== undefined) { c.push(pt.get(n)); const m = next.get(n); next.delete(n); n = m; } chains.push(c); };
    for (const k of [...next.keys()]) if (!has.has(k)) go(k);
    for (const k of [...next.keys()]) if (next.has(k)) go(k);
    return chains;
  }
}
