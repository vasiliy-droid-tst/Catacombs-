// Builds the meshes of a world without squares (free.js, freeplan.js), one zone (a floor, or the stairs between two) at a time: the
// walls follow its outline, floor and roof are sheets over it, steep ground is drawn as rock. In small steps like level.js, whose
// materials, torches and bones it uses.
import { Mesh, MeshBuilder, VertexData, Vector3, Quaternion, StandardMaterial, Color3 } from '../vendor/babylon.js';
import { matsOf, lavaMat, iceMats, LOOKS, makeTorch, makeGlow, boneMeshes, skullMeshes, patches, rockBump } from './level.js';
import { SKYTOP, ABYSS, random, noise } from './free.js';
import { buildProps, onePiece } from './props.js';
import { trapMeshes } from './trapfx.js';
import { stepsOf } from './steps.js';
import { leverMeshes } from './leverfx.js';

const NET = 0.5, TILE = 17, ROWS = 6;       // metres between points of the sheets; a mesh for every 17 m
const ROUGHS = new Set(['earth', 'cave', 'tufa', 'basalt', 'ice']);
const HANGS = new Set(['cave', 'ice', 'tufa']);         // the rock that grows stone from its roof, or ice
class Sheet {
  constructor() { this.p = []; this.n = []; this.uv = []; this.i = []; this.at = new Map(); }
  v(key, x, y, z, n, u, v) { let k = key === null ? undefined : this.at.get(key); if (k !== undefined) return k; k = this.p.length / 3; this.p.push(x, y, z); this.n.push(n[0], n[1], n[2]); this.uv.push(u, v); if (key !== null) this.at.set(key, k); return k; }
  mesh(name, scene, mat) { if (!this.i.length) return null; const m = new Mesh(name, scene), d = new VertexData(); d.positions = this.p; d.normals = this.n; d.uvs = this.uv; d.indices = this.i; d.applyToMesh(m); m.material = mat; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); return m; }
}
export function* carveFree(scene, level, M, zone) {
  const F = level.free.bare, W = level.world, box = W.boxes[zone], sheets = new Map(), meshes = [], waters = [], rand = random(99 + zone), us = l => LOOKS[l]?.us || 0.5, mine = (x, z) => F.zone(x, z) === zone, own = l => l.filter(o => o.zone === zone), area = (box[2] - box[0]) * (box[3] - box[1]);
  const inBox = () => [box[0] + rand() * (box[2] - box[0]), box[1] + rand() * (box[3] - box[1])];
  const sheet = (x, z, look, part) => { const s = F.part(x, z).dark ? 'dark' : '', k = `${part}|${look}|${Math.floor(x / TILE)},${Math.floor(z / TILE)}${s}`; if (!sheets.has(k)) sheets.set(k, new Sheet()); return sheets.get(k); };
  const up = (f, x, z, s) => { const e = 0.25, a = (f(x + e, z) - f(x - e, z)) / (2 * e), b = (f(x, z + e) - f(x, z - e)) / (2 * e), l = Math.hypot(a, b, 1); return [-a / l * s, s / l, -b / l * s]; };
  const G = (x, z) => F.ground(x, z), R = (x, z) => F.roof(x, z), yard = zone === W.yard, atHouse = (x, z) => !!W.house && Math.hypot(x - W.house.x, z - W.house.z) < W.house.r + 0.8;
  const look = (x, z) => { const l = F.part(x, z).look; return l === 'yard' ? (atHouse(x, z) ? 'ashlar' : 'cobble') : l; };
  // under real steps the ground lies a little lower
  const well = own(W.stairDecks || []), stepped = (x, z) => F.part(x, z).steps || well.some(d => d.d(x, z, {}) > -0.02), under = (x, z) => G(x, z) - (stepped(x, z) && up(G, x, z, 1)[1] < 0.993 ? 0.19 : 0);
  // ---- the floor, up to the walls and the drop; ground too steep to stand on is bare rock
  const flat = function* (f, s, part, clip) {
    const N = up, seen = new Map(), nrm = (k, x, z) => { let n = seen.get(k); if (!n) seen.set(k, n = N(f === under ? G : f, x, z, s)); return n; };
    return yield* F.trace(clip, NET, poly => {
      const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length, cz = poly.reduce((a, p) => a + p[1], 0) / poly.length; if (!mine(cx, cz)) return;
      const P = F.part(cx, cz), l = part === 'floor' && P.open ? 'yard' : P.look, mid = N(f === under ? G : f, cx, cz, s), steep = part === 'floor' && !P.open && Math.abs(mid[1]) < 0.66, cl = l === 'rock' ? 'rock' : P.cliff || 'cave';
      const S = sheet(cx, cz, steep ? cl : l, steep ? 'cliff' : part), k = us(steep ? cl : l), ax = Math.abs(mid[0]) > Math.abs(mid[2]);
      const ids = poly.map(([x, z, key]) => { const y = f(x, z); return S.v(steep ? key + (ax ? 'x' : 'z') : key, x, y, z, nrm(key, x, z), steep ? (ax ? z : x) * k : x * k, steep ? y * k : z * k); });
      for (let i = 1; i + 1 < ids.length; i++) S.i.push(ids[0], ids[i], ids[i + 1]);
    }, box);
  };
  const rims = yield* flat(under, 1, 'floor', (x, z) => F.rim(x, z));
  const lids = yield* flat(R, -1, 'ceil', (x, z) => Math.min(F.wall(x, z), -F.sky(x, z)));
  // ---- upright strips along a line: from low(x, z) to high(x, z); rough rock is pushed back into the wall by its own bumps
  const strip = (chain, low, high, dirOf, lookAt, rough, wants = () => true) => {
    if (chain.length < 2) return; const n = chain.length, us_ = [0]; for (let i = 1; i < n; i++) us_.push(us_[i - 1] + Math.hypot(chain[i][0] - chain[i - 1][0], chain[i][1] - chain[i - 1][1]));
    const D = chain.map(([x, z]) => dirOf(x, z)), P = chain.map(([x, z], i) => {
      const y0 = low(x, z), y1 = high(x, z), amp = rough(x, z), col = [];
      for (let j = 0; j <= ROWS; j++) { const t = j / ROWS, y = y0 + (y1 - y0) * t, b = amp ? Math.max(0, Math.min(1, (rockBump(x, y, z) - 0.25) / 0.45)) : 0, o = -amp * b * b * (3 - 2 * b) * Math.min(1, t * 3) * Math.min(1, (1 - t) * 3); col.push([x + D[i][0] * o, y, z + D[i][1] * o]); }
      return col;
    });
    const ring = Math.hypot(chain[0][0] - chain[n - 1][0], chain[0][1] - chain[n - 1][1]) < 1e-6, near = (i, s) => ring ? (i + s + n - 1 + (i + s < 0 ? 0 : 0)) % (n - 1) : Math.max(0, Math.min(n - 1, i + s));
    const nr = (i, j) => { const a = P[near(i, 1)][j], b = P[near(i, -1)][j], c = P[i][Math.min(ROWS, j + 1)], d = P[i][Math.max(0, j - 1)], u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]]; let q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...q); if (!(l > 1e-6)) return [D[i][0], 0, D[i][1]]; const k = (q[0] * D[i][0] + q[2] * D[i][1] < 0 ? -1 : 1) / l; return q.map(e => e * k); };
    for (let i = 0; i + 1 < n; i++) {
      const x = (chain[i][0] + chain[i + 1][0]) / 2, z = (chain[i][1] + chain[i + 1][1]) / 2; if (!wants(x, z, D[i])) continue;
      const l = lookAt(x + D[i][0] * 0.3, z + D[i][1] * 0.3), S = sheet(x, z, l, 'wall'), k = us(l), q = [];
      for (const e of [i, i + 1]) for (let j = 0; j <= ROWS; j++) { const p = P[e][j]; q.push(S.v(`${chain[e][0].toFixed(3)},${chain[e][1].toFixed(3)},${j},${us_[e].toFixed(2)}`, p[0], p[1], p[2], nr(e, j), us_[e] * k, p[1] * k)); }
      for (let j = 0; j < ROWS; j++) { const a = q[j], b = q[j + 1], c = q[j + ROWS + 1], d = q[j + ROWS + 2]; S.i.push(a, c, d, a, d, b); }
    }
  };
  const wallN = (x, z) => F.away(x, z), here = (x, z, d) => mine(x + d[0] * 0.2, z + d[1] * 0.2) || yard && F.part(x, z).open, rough = (x, z) => { const p = F.part(x, z); return p.look === 'rock' ? 1.3 : p.wob ? 0.85 : 0; }, open = (x, z) => F.part(x, z).open || atHouse(x, z);
  const outer = yield* F.trace((x, z) => F.wall(x, z), NET, null, box);
  for (const c of outer) { strip(c, (x, z) => F.sky(x, z) > 0.02 ? (F.rim(x, z) < -0.3 ? ABYSS : G(x, z) - 0.05) : G(x, z) - 0.05, (x, z) => F.sky(x, z) > -0.05 ? (yard ? W.top(x, z) : SKYTOP) : R(x, z) + 0.02, wallN, look, rough, here); yield; }
  yield;
  // where the cave opens under the sky: the rock face over its mouth; and where the ground ends: the cliff below the edge
  for (const c of lids) strip(c, (x, z) => R(x, z), yard ? W.top : () => SKYTOP, (x, z) => F.away(x, z, F.skyA), () => yard ? 'ashlar' : 'rock', () => 0, (x, z) => F.wall(x, z) > 0.05 && F.sky(x, z) > -0.3 && mine(x, z));
  for (const c of rims) strip(c, () => ABYSS, G, (x, z) => { const a = F.away(x, z, F.rimA); return [-a[0], -a[1]]; }, () => 'rock', () => 0, (x, z) => F.wall(x, z) > 0.08 && F.sky(x, z) > 0.08 && mine(x, z));
  yield;
  if (yard) yield* yardWalls(F, W, sheet, strip, us, box);
  // ---- water
  for (const p of F.pools) if (p.y > -90 && p.zone === zone) {
    const S = new Sheet(); for (let z = Math.floor(p.box[1] - 3); z < p.box[3] + 3; z++) for (let x = Math.floor(p.box[0] - 3); x < p.box[2] + 3; x++) {
      const c = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]]; if (!c.some(([a, b]) => F.wall(a, b) > -0.8) || !c.some(([a, b]) => G(a, b) < p.y + 0.05) || !F.over(p, x + 0.5, z + 0.5)) continue;
      const q = c.map(([a, b]) => S.v(a + ',' + b, a, p.y, b, [0, 1, 0], a * 0.25, b * 0.25)); S.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
    const m = S.mesh(p.lava ? 'lava' : 'water', scene, p.lava ? lavaMat(scene, M) : M.water); if (m) { m.isPickable = false; m.metadata = null; waters.push(m); meshes.push(m); }
  }
  // (a frozen lake: a clear hard sheet just over its level floor)
  for (const p of own(W.sheets || [])) {
    const S = new Sheet(), q = {}; yield* F.trace((x, z) => Math.min(p.d(x, z, q) + 0.5 * noise(x * 0.5, z * 0.5) - 0.3, F.wall(x, z)), NET, poly => { const i = poly.map(([x, z, k]) => S.v(k, x, q.h + 0.03, z, [0, 1, 0], x * 0.16, z * 0.16)); for (let j = 1; j + 1 < i.length; j++) S.i.push(i[0], i[j], i[j + 1]); }, box);
    const m = S.mesh('lakeice', scene, twoSided(iceMats(scene, M).lakeice)); if (m) { m.isPickable = false; meshes.push(m); }
  }
  for (const [k, S] of sheets) { yield; const [part, l] = k.split('|'), SM = l === 'rock' || l === 'yard' ? null : matsOf(scene, M, l); const m = S.mesh('free-' + k, scene, SM ? SM[part === 'floor' ? 'floor' : part === 'ceil' ? 'ceil' : 'wall'] : l === 'yard' ? M.grass : M.rock); if (m) { m.dark = k.endsWith('dark'); meshes.push(m); } }
  // ---- built things: the crypt's columns, the arches of the galleries
  const TURN = 1, timbers = [], stone = {}, keep = (l, m) => (stone[l] ||= []).push(m), bars = {};
  for (const p of own(W.pillars)) {
    const h = G(p.x, p.z) - 0.2, top = R(p.x, p.z) + 0.1, l = look(p.x, p.z);
    const c = MeshBuilder.CreateCylinder('pillar', { diameter: p.r * 2, height: top - h, tessellation: 18 }, scene); c.position.set(p.x, (h + top) / 2, p.z); const uv = c.getVerticesData('uv'); for (let i = 0; i < uv.length; i += 2) { uv[i] *= 3 * us(l); uv[i + 1] *= (top - h) * us(l); } c.setVerticesData('uv', uv); keep(l, c);
    for (const [y, d, t] of [[h + 0.3, p.r * 2 + 0.41, 0.6], [h + 0.68, p.r * 2 + 0.22, 0.16], [top - 0.35, p.r * 2 + 0.46, 0.7], [top - 0.78, p.r * 2 + 0.22, 0.16]]) { const b = MeshBuilder.CreateCylinder('ring', { diameter: d, height: t, tessellation: 18 }, scene); b.position.set(p.x, y, p.z); keep(l, b); }
  }
  yield;
  // rock shelves up on the walls (climb.js): a slab with a flat top, broken off unevenly below
  for (const s of own(W.shelves || [])) {
    const m = MeshBuilder.CreateCylinder('shelf', { diameter: s.r * 2, height: 0.5, tessellation: 22, subdivisions: 3 }, scene), p = m.getVerticesData('position'), uv = m.getVerticesData('uv'), l = look(s.x + s.nx * 0.5, s.z + s.nz * 0.5), k = us(l);
    for (let i = 0; i < p.length; i += 3) { const y = p[i + 1], a = Math.atan2(p[i], p[i + 2]) + s.turn, low = (0.25 - y) / 0.5, f = 1 + 0.07 * Math.sin(a * 5) + 0.05 * Math.sin(a * 11 + y * 9) - low * (0.2 + 0.12 * Math.sin(a * 3 + 1)); p[i] *= f; p[i + 2] *= f; if (low > 0.95) p[i + 1] -= 0.12 * Math.sin(a * 4) + 0.22 * (1 - Math.min(1, Math.hypot(p[i], p[i + 2]) / s.r)); uv[i / 3 * 2] = (p[i] + p[i + 1] * 0.7) * k; uv[i / 3 * 2 + 1] = (p[i + 2] + p[i + 1]) * k; }
    m.setVerticesData('position', p); m.setVerticesData('uv', uv); const n = []; VertexData.ComputeNormals(p, m.getIndices(), n); m.setVerticesData('normal', n); m.position.set(s.x, s.h - 0.25, s.z); keep(l, m);
  }
  yield;
  for (const a of own(W.arches)) {
    // across the tunnel: from the wall on its left over the roof to the wall on its right, a rib of cut stone
    const sx = a.dz, sz = -a.dx, reach = s => { let d = 0; while (d < 4 && F.wall(a.x + sx * s * d, a.z + sz * s * d) > 0.03) d += 0.05; return d; }, L = reach(-1), Q = reach(1); if (L > 3 || Q > 3) continue;
    if (a.timber) {        // two props and a beam, set by hand and none too straight
      const box = (d0, y0, d1, y1, w) => { const dx = d1 - d0, dy = y1 - y0, len = Math.hypot(dx, dy), m = MeshBuilder.CreateBox('timber', { width: w, height: len, depth: w }, scene); m.rotationQuaternion = Quaternion.RotationAxis(new Vector3(a.dx, 0, a.dz), Math.atan2(dx, dy) * TURN).normalize(); m.position.set(a.x + sx * (d0 + d1) / 2, (y0 + y1) / 2, a.z + sz * (d0 + d1) / 2); timbers.push(m); };
      const gl = G(a.x - sx * (L - 0.35), a.z - sz * (L - 0.35)), gr = G(a.x + sx * (Q - 0.35), a.z + sz * (Q - 0.35)), y = Math.min(R(a.x - sx * (L - 0.4), a.z - sz * (L - 0.4)), R(a.x + sx * (Q - 0.4), a.z + sz * (Q - 0.4)), G(a.x, a.z) + 2.75) - 0.1;
      box(-L + 0.2, gl - 0.15, -L + 0.36, y, 0.2); box(Q - 0.2, gr - 0.15, Q - 0.36, y, 0.2); box(-L + 0.02, y + 0.06, Q - 0.02, y + 0.06 + (rand() - 0.5) * 0.1, 0.23);
      for (const s of [-1, 1]) { const e = s < 0 ? -L + 0.33 : Q - 0.33; box(e, y - 0.6, e - s * 0.5, y, 0.11); } continue;
    }
    const l = look(a.x, a.z), pts = [], add = (d, y) => pts.push([d, y]), g = d => G(a.x + sx * d, a.z + sz * d), r = d => R(a.x + sx * d, a.z + sz * d);
    add(-L, g(-L) - 0.1); for (let i = 0; i <= 14; i++) { const d = -L + (L + Q) * (0.5 - 0.5 * Math.cos(i / 14 * Math.PI)); add(d, r(d)); } add(Q, g(Q) - 0.1);
    const cx = (Q - L) / 2, cy = g(0) + 1.4, inner = pts.map(([d, y]) => { const u = cx - d, v = cy - y, q = Math.hypot(u, v) || 1; return Math.abs(y - pts[0][1]) < 1e-6 || y === pts[pts.length - 1][1] ? [d + Math.sign(u) * 0.2, y] : [d + u / q * 0.2, y + v / q * 0.2]; });
    const S = bars[l + '|' + Math.floor(a.x / TILE) + ',' + Math.floor(a.z / TILE)] ||= new Sheet(), T = 0.26, k = us(l), at = ([d, y], t) => [a.x + sx * d + a.dx * t, y, a.z + sz * d + a.dz * t];
    let run = 0; for (let i = 0; i + 1 < pts.length; i++) {
      const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), quad = (A, B, C, D, n, w) => { const q = [[A, run, 0], [B, run + len, 0], [C, run + len, w], [D, run, w]].map(([p, u, v]) => S.v(null, p[0], p[1], p[2], n, u * k, v * k)); S.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); };
      const u = cx - (inner[i][0] + inner[i + 1][0]) / 2, v = cy - (inner[i][1] + inner[i + 1][1]) / 2, e = [inner[i + 1][1] - inner[i][1], -(inner[i + 1][0] - inner[i][0])], q = Math.hypot(...e) || 1, s = (e[0] * u + e[1] * v < 0 ? -1 : 1) / q, n = [sx * e[0] * s, e[1] * s, sz * e[0] * s];
      quad(at(inner[i], -T), at(inner[i + 1], -T), at(inner[i + 1], T), at(inner[i], T), n, 2 * T);
      for (const t of [-T, T]) quad(at(pts[i], t), at(pts[i + 1], t), at(inner[i + 1], t), at(inner[i], t), [a.dx * Math.sign(t), 0, a.dz * Math.sign(t)], 0.2);
      run += len;
    }
  }
  for (const [k, S] of Object.entries(bars)) { const m = S.mesh('arch-' + k, scene, matsOf(scene, M, k.split('|')[0]).wall); if (m) meshes.push(m); }
  yield;
  for (const m of patches(timbers)) { m.name = 'timbers'; m.material = M.timber; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); meshes.push(m); yield; }
  // ---- the miners' rails: two bars of iron on sleepers, along the middle of a tunnel
  const rails = {}, ties = []; for (const t of own(W.tracks)) {
    const P = t.P, at = (i, o, y) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = P[i][0] + (b[1] - a[1]) / l * o, z = P[i][1] - (b[0] - a[0]) / l * o; return [x, G(x, z) + y, z]; };
    for (let i = 0; i + 1 < P.length; i++) {
      const S = rails[Math.floor(P[i][0] / TILE) + ',' + Math.floor(P[i][1] / TILE)] ||= new Sheet();
      for (const e of [-1, 1]) for (const [o0, y0, o1, y1, n] of [[-0.03, 0.1, 0.03, 0.1, 0], [-0.03, -0.02, -0.03, 0.1, -1], [0.03, -0.02, 0.03, 0.1, 1]]) { const q = [at(i, e * 0.36 + o0, y0), at(i, e * 0.36 + o1, y1), at(i + 1, e * 0.36 + o1, y1), at(i + 1, e * 0.36 + o0, y0)], u = at(i, 1, 0), v = at(i, 0, 0), k = q.map(p => S.v(null, ...p, n ? [(u[0] - v[0]) * n, 0, (u[2] - v[2]) * n] : [0, 1, 0], p[0], p[2])); S.i.push(k[0], k[1], k[2], k[0], k[2], k[3]); }
      const d = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]), n = Math.max(1, Math.round(d / 0.75)); for (let j = 0; j < n; j++) { const f = j / n, x = P[i][0] + (P[i + 1][0] - P[i][0]) * f, z = P[i][1] + (P[i + 1][1] - P[i][1]) * f, m = MeshBuilder.CreateBox('tie', { width: 1.05, height: 0.07, depth: 0.17 }, scene); m.position.set(x, G(x, z) + 0.01, z); m.rotation.y = Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) + (rand() - 0.5) * 0.12; ties.push(m); }
    }
    yield;
  }
  for (const S of Object.values(rails)) { const m = S.mesh('rails', scene, twoSided(M.iron)); if (m) { m.isPickable = false; meshes.push(m); } }
  for (const m of patches(ties)) { m.name = 'ties'; m.material = M.timber; m.isPickable = false; m.freezeWorldMatrix(); meshes.push(m); yield; }
  // ---- raw rock: what fell from the roof, and what grows from it
  const lumps = [], drips = []; M.stone.maxSimultaneousLights = 8;
  for (const s of own(W.rocks)) {
    const m = MeshBuilder.CreateIcoSphere('rock', { radius: 1, subdivisions: 3, flat: false }, scene), p = m.getVerticesData('position');
    for (let i = 0; i < p.length; i += 3) { const k = 0.82 + 0.42 * rockBump(p[i] * 1.6 + s.x, p[i + 1] * 1.6, p[i + 2] * 1.6 + s.z); p[i] *= k; p[i + 1] *= k; p[i + 2] *= k; } m.setVerticesData('position', p); const n = []; VertexData.ComputeNormals(p, m.getIndices(), n); m.setVerticesData('normal', n);
    const uv = m.getVerticesData('uv'); for (let i = 0; i < uv.length; i++) uv[i] *= 1.4; m.setVerticesData('uv', uv);
    m.scaling.set(s.r * 1.15, s.r * 0.95, s.r * 1.05); m.position.set(s.x, G(s.x, s.z) + s.r * 0.3, s.z); m.rotation.set(0.2, s.turn, 0.1); lumps.push(m); if (lumps.length % 6 === 0) yield;
  }
  for (let i = 0; i < ((W.wet || W.drips[0]) === zone ? 4500 : 2600) && W.drips.includes(zone); i++) {
    const [x, z] = inBox(), w = F.wall(x, z); if (w < 0.5 || F.sky(x, z) > -1.5 || !HANGS.has(F.part(x, z).look) || noise(x * 0.35, z * 0.35 + 90) < 0) continue;
    const top = R(x, z), g = G(x, z), H = top - g, L = Math.min(H - 2.3, (0.35 + rand() * rand() * 2.4) * Math.min(1.4, H / 5)); if (L < 0.2) continue; const d = 0.1 + L * 0.16 + rand() * 0.08;
    const s = MeshBuilder.CreateCylinder('drip', { height: L, diameterTop: d, diameterBottom: 0.01, tessellation: 7 }, scene); s.position.set(x, top - L / 2 + 0.12, z); s.rotation.set((rand() - 0.5) * 0.08, rand() * 6, (rand() - 0.5) * 0.08); drips.push(s);
    if (w < 1.1 && rand() < 0.5 && G(x, z) > F.water(x, z)) { const h = L * 0.6, m = MeshBuilder.CreateCylinder('grow', { height: h, diameterTop: 0.02, diameterBottom: d * 1.5, tessellation: 7 }, scene); m.position.set(x, g + h / 2 - 0.05, z); drips.push(m); }
    if (drips.length % 40 === 0) yield;
  }
  for (const [list, mat, pick] of [[lumps, matsOf(scene, M, W.rockOf?.[zone] || 'cave').wall, true], [drips, W.rockOf?.[zone] === 'ice' ? iceMats(scene, M).icicle : M.stone, false]]) if (list.length) for (const m of patches(list)) { m.material = mat; m.isPickable = pick; if (pick) m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); meshes.push(m); yield; }
  for (const [l, list] of Object.entries(stone)) for (const m of patches(list)) { m.material = matsOf(scene, M, l).wall; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); meshes.push(m); yield; }
  // ---- the shaft of moonlight in the great cavern
  if (W.beam?.zone === zone) {
    const { x, z, r } = W.beam, y0 = F.water(x, z), y1 = R(x, z) + 1, mat = new StandardMaterial('beam', scene); mat.disableLighting = true; mat.emissiveColor = new Color3(0.5, 0.62, 0.95); mat.diffuseColor = mat.specularColor = Color3.Black(); mat.alpha = 0.045; mat.backFaceCulling = false; mat.alphaMode = 1; mat.disableDepthWrite = true;
    for (const k of [1, 0.75, 0.5]) { const m = MeshBuilder.CreateCylinder('beam', { height: y1 - y0, diameterBottom: r * 2 * k, diameterTop: r * 1.1 * k, tessellation: 20, cap: Mesh.NO_CAP }, scene); m.position.set(x + 0.6, (y0 + y1) / 2, z); m.rotation.z = 0.09; m.material = mat; m.isPickable = false; m.freezeWorldMatrix(); meshes.push(m); }
  }
  // ---- bones about the place, more of them where the dead are kept
  const bones = [];
  for (let i = 0; i < area * 0.075 && bones.length < 700; i++) {
    const [x, z] = inBox(), w = F.rim(x, z); if (w < 0.35 || !mine(x, z) || F.part(x, z).open || F.part(x, z).steps || F.water(x, z) > G(x, z)) continue; const l = look(x, z); if (rand() > (l === 'ossuary' ? 1 : l === 'cave' || l === 'rock' ? 0.22 : l === 'marble' ? 0.12 : 0.45)) continue;
    bones.push(...boneMeshes(scene, x, G(x, z), z, rand, 1 + Math.floor(rand() * 3), 0.3)); if (rand() < (l === 'ossuary' ? 0.5 : 0.12)) bones.push(...skullMeshes(scene, x + 0.3, G(x + 0.3, z), z, rand() * 6.3, rand() * 0.8)); if (i % 12 === 0) yield;
  }
  for (const m of patches(bones)) { m.material = M.bone; m.isPickable = false; m.freezeWorldMatrix(); meshes.push(m); yield; }
  yield* stairSteps(scene, M, W, F, zone, meshes, us);
  if (yard) yield* graves(scene, level, M, meshes, rand);
  for (const d of own(W.doors || [])) { yield; meshes.push(...walledUp(scene, M, d, look, us)); }
  yield; meshes.push(...leverMeshes(scene, M, W, zone));
  for (const T of own(W.traps || [])) { yield; meshes.push(...trapMeshes(scene, M, T, G)); }
  // ---- what stands about, and the lights
  meshes.push(...yield* buildProps(scene, level, zone, M, matsOf));
  const torches = [], old = new Set(scene.transformNodes), fresh = new Set();
  for (const t of own(W.torches)) { torches.push(makeTorch(scene, { x: t.x, z: t.z, h: t.h, nrm: new Vector3(t.nx, 0, t.nz) }, M, torches.length)); for (const n of scene.transformNodes) if (!old.has(n)) { old.add(n); fresh.add(n); } yield; }
  // their iron and wood, joined up by patch: four small things for every torch were a third of all there was to draw
  for (const kind of ['iron', 'wood']) {
    const l = scene.meshes.filter(m => m.material === M[kind] && m.parent && /^torch\d/.test(m.parent.name) && fresh.has(m.parent)); if (!l.length) continue; for (const m of l) m.computeWorldMatrix(true);
    for (const m of patches(l)) { m.name = 'torch-' + kind; m.isPickable = false; m.freezeWorldMatrix(); meshes.push(m); yield; }
  }
  for (const q of own(W.glows)) torches.push(makeGlow(scene, level, q, torches.length));
  return { meshes, torches, M, waters, stairs: W.down.zone === zone ? [wayDown(scene, M, W, F, meshes)] : [], chunkSize: TILE };
}

// ---- the graveyard's wall and the broken ones: their tops, the wall's far side, and the hillside falling away behind it
function* yardWalls(F, W, sheet, strip, us, box) {
  const T = 0.62, top = W.top, chains = yield* F.trace((x, z) => Math.min(-F.wall(x, z), F.sky(x, z) + T), NET / 2, poly => {
    const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length, cz = poly.reduce((a, p) => a + p[1], 0) / poly.length, l = Math.hypot(cx - W.house.x, cz - W.house.z) < W.house.r + 0.8 ? 'ashlar' : 'cobble', S = sheet(cx, cz, l, 'top'), k = us(l);
    const ids = poly.map(([x, z, key]) => S.v(key, x, top(x, z) - 0.01, z, [0, 1, 0], x * k, z * k)); for (let i = 1; i + 1 < ids.length; i++) S.i.push(ids[0], ids[i], ids[i + 1]);
  }, box);
  const outside = (x, z) => F.sky(x, z) < -T + 0.08 && Math.hypot(x - W.house.x, z - W.house.z) > W.house.r + 0.5 && !(x > W.house.x - 1 && Math.abs(z - W.house.z) < 8), out = (x, z) => { const a = F.away(x, z, F.skyA); return [-a[0], -a[1]]; };
  for (const c of chains) {
    strip(c, (x, z) => top(x, z) - 4, top, out, () => 'cobble', () => 0, outside); yield;
    for (let i = 0; i + 1 < c.length; i++) {
      const [a, b] = [c[i], c[i + 1]]; if (!outside(...a) || !outside(...b)) continue; const q = [a, b].map(([x, z]) => { const n = out(x, z), y = top(x, z); return [[-0.3, -2.7], [2, -3.3], [5, -4.8], [10, -9], [19, -19]].map(([d, h]) => [x + n[0] * d, y + h, z + n[1] * d]); }), S = sheet(a[0], a[1], 'yard', 'slope');
      for (let j = 0; j < 4; j++) { const v = [q[0][j], q[0][j + 1], q[1][j + 1], q[1][j]].map(p => S.v(null, p[0], p[1], p[2], [0, 1, 0], p[0] * 0.5, p[2] * 0.5)); S.i.push(v[0], v[1], v[2], v[0], v[2], v[3]); }
    }
  }
}
// ---- stairs: real steps along every sloping stretch of a stair, and the wall along the open side of the one in the shaft
function* stairSteps(scene, M, W, F, zone, meshes, us) {
  const S = {}, sheetOf = (l, part) => S[l + '|' + part] ||= new Sheet(), quad = (A, B, C, D, n, s, k) => { const u = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) * k, v = Math.hypot(D[0] - A[0], D[1] - A[1], D[2] - A[2]) * k, i = [[A, 0, 0], [B, u, 0], [C, u, v], [D, 0, v]].map(([p, a, b]) => s.v(null, p[0], p[1], p[2], n, a, b)); s.i.push(i[0], i[1], i[2], i[0], i[2], i[3]); };
  for (const t of [...W.stairs, ...(W.stairDecks || [])]) {
    if (t.zone !== zone) continue; const l = t.look, k = us(l);
    for (const { hi, lo, dx, dz, w, y } of stepsOf(t)) {
      // (from its front edge a little way under the next one up)
      const sx = dz * w, sz = -dx * w, bx = hi[0] - dx * 0.25, bz = hi[1] - dz * 0.25, d = 0.42;
      const v = (x, z, s, y) => [x + sx * s, y, z + sz * s], top = sheetOf(l, 'floor'), side = sheetOf(l, 'wall');
      quad(v(bx, bz, -1, y), v(bx, bz, 1, y), v(lo[0], lo[1], 1, y), v(lo[0], lo[1], -1, y), [0, 1, 0], top, k);
      quad(v(lo[0], lo[1], -1, y), v(lo[0], lo[1], 1, y), v(lo[0], lo[1], 1, y - d), v(lo[0], lo[1], -1, y - d), [dx, 0, dz], side, k);
      if (t.edge) for (const s of [-1, 1]) quad(v(bx, bz, s, y), v(lo[0], lo[1], s, y), v(lo[0], lo[1], s, y - d), v(bx, bz, s, y - d), [sx / w * s, 0, sz / w * s], side, k);
    }
    yield;
  }
  for (const w of W.walls) if (w.zone === zone) {
    const s = sheetOf(w.look, 'wall'), k = us(w.look), n = w.pts.length, dir = i => { const a = w.pts[Math.max(0, i - 1)], b = w.pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
    for (let i = 0; i + 1 < n; i++) {
      const [a, b] = [w.pts[i], w.pts[i + 1]], [p, q] = [dir(i), dir(i + 1)], v = (c, d, o, y) => [c[0] + d[0] * o, c[2] + y, c[1] + d[1] * o];
      for (const e of [-1, 1]) { quad(v(a, p, 0.17 * e, 0.88), v(b, q, 0.17 * e, 0.88), v(b, q, 0.17 * e, -0.7), v(a, p, 0.17 * e, -0.7), [p[0] * e, 0, p[1] * e], s, k); quad(v(a, p, 0.24 * e, 1), v(b, q, 0.24 * e, 1), v(b, q, 0.24 * e, 0.88), v(a, p, 0.24 * e, 0.88), [p[0] * e, 0, p[1] * e], s, k); }
      for (const [y, m] of [[1, 1], [0.88, -1]]) quad(v(a, p, -0.24, y), v(a, p, 0.24, y), v(b, q, 0.24, y), v(b, q, -0.24, y), [0, m, 0], s, k);
    }
  }
  for (const [key, s] of Object.entries(S)) { const [l, part] = key.split('|'), m = s.mesh('steps-' + key, scene, matsOf(scene, M, l)[part]); if (m) { m.material = twoSided(m.material); meshes.push(m); } yield; }
}
const both = new Map(), twoSided = m => { if (!both.has(m)) { const c = m.clone(m.name + '-2'); c.diffuseTexture = m.diffuseTexture; c.bumpTexture = m.bumpTexture; c.backFaceCulling = false; both.set(m, c); } return both.get(m); };
// the way on under the arena: steps into the dark, and the carved sign that glows over them
function wayDown(scene, M, W, F, meshes) {
  const d = W.down, put = m => { m.isPickable = false; m.freezeWorldMatrix(); meshes.push(m); }, y = F.ground(d.x, d.z);
  const back = MeshBuilder.CreatePlane('stairDark', { width: 4, height: 5, sideOrientation: Mesh.DOUBLESIDE }, scene); back.position.set(d.x + 1.5, y + 1, d.z); back.rotation.y = Math.PI / 2; back.material = M.dark; put(back);
  const x = W.stairs[W.stairs.length - 1].P[4][0], top = F.roof(x, d.z), sign = MeshBuilder.CreateBox('stairRune', { width: 0.03, height: 0.07, depth: 0.9 }, scene); sign.position.set(x - 0.5, top - 0.35, d.z); sign.material = M.rune; put(sign);
  return { ...d };
}
// ---- the graveyard: gravel paths, headstones, dead trees, the gate behind you, and the mausoleum's dome and door
function* graves(scene, level, M, meshes, rand) {
  const F = level.free, W = level.world, G = (x, z) => F.ground(x, z), keep = (list, mat, name) => { if (!list.length) return []; const out = []; for (const m of patches(list)) { m.name = name; m.material = mat; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); meshes.push(m); out.push(m); } return out; };
  const S = new Sheet(); for (const p of W.paths) for (let i = 0; i + 1 < p.P.length; i++) {
    const row = k => { const a = p.P[Math.max(0, k - 1)], b = p.P[Math.min(p.P.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), [x, z, w] = p.P[k], out = []; for (let j = -3; j <= 3; j++) { const o = j / 3 * (w + (Math.abs(j) === 3 ? 0.25 * noise(x * 1.3 + j, z * 1.3) : 0)), X = x + (b[1] - a[1]) / l * o, Z = z - (b[0] - a[0]) / l * o; out.push(S.v(`${W.paths.indexOf(p)},${k},${j}`, X, G(X, Z) + (Math.abs(j) === 3 ? -0.05 : 0.045), Z, [0, 1, 0], X * 0.5, Z * 0.5)); } return out; }, q = row(i), r = row(i + 1);
    for (let j = 0; j < 6; j++) S.i.push(q[j], q[j + 1], r[j + 1], q[j], r[j + 1], r[j]);
  }
  const path = S.mesh('path', scene, twoSided(M.path)); if (path) meshes.push(path); yield;
  const stones = [], mounds = [];
  for (const g of W.graves) {
    const w = 0.45 + rand() * 0.2, h = 0.55 + rand() * 0.45, kind = rand(), parts = [], box = (a, b, c, y) => { const m = MeshBuilder.CreateBox('gs', { width: a, height: b, depth: c }, scene); m.position.y = y; parts.push(m); }, lean = (rand() - 0.5) * 0.35;
    if (kind < 0.18) { box(0.4, 0.14, 0.4, 0.07); for (const [H, d, e, y] of [[h + 0.4, 0.2, 0.3, 0.14 + (h + 0.4) / 2], [0.18, 0, 0.2, h + 0.63]]) { const m = MeshBuilder.CreateCylinder('gs', { height: H, diameterTop: d * 1.3, diameterBottom: e * 1.3, tessellation: 4 }, scene); m.rotation.y = Math.PI / 4; m.position.y = y; parts.push(m); } }      // (a tall pointed stone)
    else { box(w, h, 0.13, h / 2); if (kind < 0.7) { const t = MeshBuilder.CreateCylinder('gt', { diameter: w, height: 0.13, tessellation: 16 }, scene); t.rotation.x = Math.PI / 2; t.position.y = h; parts.push(t); } }
    const m = Mesh.MergeMeshes(parts, true, true); m.position.set(g.x, G(g.x, g.z) - 0.06, g.z); m.rotation.set(lean * 0.6, g.yaw, lean); stones.push(m);
    const mx = g.x + Math.sin(g.yaw) * 0.95, mz = g.z + Math.cos(g.yaw) * 0.95, e = MeshBuilder.CreateSphere('gm', { diameter: 1, segments: 5 }, scene); e.scaling.set(0.6, 0.24, 1.6); e.position.set(mx, G(mx, mz) - 0.02, mz); e.rotation.y = g.yaw; mounds.push(e); if (stones.length % 8 === 0) yield;
  }
  keep(stones, M.headstone, 'graves'); yield; for (const m of keep(mounds, M.grass, 'mounds')) m.isPickable = false; yield;
  const bark = [];
  for (const t of W.trees) {
    const H = 3.8 + rand() * 1.8, y0 = G(t.x, t.z), limb = (p, dir, L, r0, r1) => { const m = MeshBuilder.CreateCylinder('br', { height: L, diameterTop: r1, diameterBottom: r0, tessellation: 7 }, scene); m.position = p.add(dir.scale(L / 2)); m.lookAt(m.position.add(dir)); m.rotation.x += Math.PI / 2; bark.push(m); return p.add(dir.scale(L * 0.96)); };
    let p = new Vector3(t.x, y0 - 0.15, t.z), d = new Vector3((rand() - 0.5) * 0.25, 1, (rand() - 0.5) * 0.25).normalize();
    for (let i = 0; i < 3; i++) { p = limb(p, d, H / 3, 0.6 - i * 0.13, 0.47 - i * 0.13); d = new Vector3(d.x + (rand() - 0.5) * 0.55, 1, d.z + (rand() - 0.5) * 0.55).normalize(); const n = i ? 3 : 1; for (let j = 0; j < n; j++) { const a = rand() * 6.28, u = 0.35 + rand() * 0.7, q = new Vector3(Math.sin(a) * Math.cos(u), Math.sin(u), Math.cos(a) * Math.cos(u)), L = 1 + rand() * 1.2, e = limb(p, q, L, 0.17, 0.08); for (let k = 0; k < 2; k++) limb(e, new Vector3(q.x + (rand() - 0.5) * 1.3, q.y + 0.35, q.z + (rand() - 0.5) * 1.3).normalize(), L * (0.45 + rand() * 0.3), 0.075, 0.015); } }
    yield;
  }
  keep(bark, M.bark, 'trees'); yield;
  // the mausoleum: a cornice, a dome with a stone ball and a spike on it, two columns and a gable at its door
  const h = W.house, y = h.h + 3.7, A = matsOf(scene, M, 'ashlar').wall, cut = [], k = us => m => { const uv = m.getVerticesData('uv'); for (let i = 0; i < uv.length; i += 2) { uv[i] *= us[0]; uv[i + 1] *= us[1]; } m.setVerticesData('uv', uv); return m; };
  const pro = [[5.05, -0.1], [5.42, 0], [5.42, 0.22], [5.15, 0.3], [5.0, 0.42], [4.9, 0.7]]; for (let i = 1; i <= 9; i++) { const a = i / 9 * Math.PI / 2; pro.push([4.9 * Math.cos(a), 0.7 + 2.7 * Math.sin(a)]); }
  const dome = MeshBuilder.CreateLathe('dome', { shape: pro.map(([r, v]) => new Vector3(Math.max(0.001, r), v, 0)), tessellation: 40, sideOrientation: Mesh.DOUBLESIDE }, scene); dome.position.set(h.x, y, h.z); { const uv = dome.getVerticesData('uv'), q = dome.getVerticesData('position'); for (let i = 0; i < uv.length / 2; i++) { const a = Math.atan2(q[i * 3 + 2], q[i * 3]); uv[i * 2] = (a < -3.1 ? a + 6.2832 : a) * 1.9; uv[i * 2 + 1] = q[i * 3 + 1] * 0.42; } dome.setVerticesData('uv', uv); } cut.push(dome);
  { const b = MeshBuilder.CreateSphere('ball', { diameter: 0.62, segments: 10 }, scene), s = MeshBuilder.CreateCylinder('spike', { height: 0.95, diameterTop: 0.02, diameterBottom: 0.2, tessellation: 12 }, scene); b.position.set(h.x, y + 3.6, h.z); s.position.set(h.x, y + 4.3, h.z); cut.push(b, s); }
  const dx = h.x - h.r - 0.55; for (const s of [-1, 1]) { const g = G(dx, h.z + s * 1.5), c = MeshBuilder.CreateCylinder('col', { diameter: 0.42, height: 2.9, tessellation: 16 }, scene); c.position.set(dx, g + 1.4, h.z + s * 1.5); cut.push(k([1, 1])(c)); for (const [v, d] of [[0.1, 0.62], [2.8, 0.6]]) { const b = MeshBuilder.CreateBox('base', { width: d, height: 0.22, depth: d }, scene); b.position.set(dx, g + v, h.z + s * 1.5); cut.push(b); } }
  const g0 = G(dx, h.z), bar = MeshBuilder.CreateBox('lintel', { width: 0.95, height: 0.34, depth: 4 }, scene); bar.position.set(dx + 0.12, g0 + 3.07, h.z); cut.push(bar);
  // (the gable: a low triangle of stone, front and back, and its two slopes)
  const S2 = new Sheet(), X0 = dx - 0.36, X1 = dx + 0.62, Y = g0 + 3.24, tri = [[-2.05, 0], [2.05, 0], [0, 1.05]], qd = (P, n) => { const i = P.map(p => S2.v(null, p[0], p[1], p[2], n, (Math.abs(n[0]) > 0.5 ? p[2] : p[0]) * 0.33, (Math.abs(n[0]) > 0.5 ? p[1] : p[2]) * 0.33)); S2.i.push(i[0], i[1], i[2]); if (i[3] !== undefined) S2.i.push(i[0], i[2], i[3]); };
  for (const [x, n] of [[X0, -1], [X1, 1]]) qd(tri.map(([z, y]) => [x, Y + y, h.z + z]), [n, 0, 0]); for (const s of [-1, 1]) qd([[X0 - 0.1, Y, h.z + s * 2.15], [X1, Y, h.z + s * 2.15], [X1, Y + 1.12, h.z], [X0 - 0.1, Y + 1.12, h.z]], [0, 0.88, s * 0.47]);
  const gable = S2.mesh('gable', scene, twoSided(A)); meshes.push(gable);
  const all = Mesh.MergeMeshes(cut, true, true); all.name = 'mausoleum'; all.material = A; all.metadata = { pick: 'world' }; all.freezeWorldMatrix(); meshes.push(all); yield;
  // the gate you came in by: two stone posts and iron leaves, shut behind you
  const p = F.against(27, 34, 0.15), iron = [], post = []; const at = (o, d) => [p.x + p.nz * o + p.nx * d, p.z - p.nx * o + p.nz * d];
  for (const s of [-1, 1]) { const [x, z] = at(s * 1.75, 0.05), m = MeshBuilder.CreateBox('post', { width: 0.62, height: 3.3, depth: 0.62 }, scene), b = MeshBuilder.CreateSphere('ball', { diameter: 0.5, segments: 8 }, scene); m.position.set(x, G(x, z) + 1.5, z); b.position.set(x, G(x, z) + 3.35, z); m.rotation.y = p.yaw; post.push(m, b); }
  const dark = MeshBuilder.CreatePlane('gateDark', { width: 2.9, height: 2.5, sideOrientation: Mesh.DOUBLESIDE }, scene); { const [x, z] = at(0, 0.03); dark.position.set(x, G(x, z) + 1.2, z); dark.rotation.y = p.yaw; dark.material = M.dark; dark.isPickable = false; dark.freezeWorldMatrix(); meshes.push(dark); }
  for (let i = -9; i <= 9; i++) { const [x, z] = at(i * 0.155, 0.16), H = 2.45 + 0.35 * Math.cos(i / 9 * 1.5), m = MeshBuilder.CreateCylinder('bar', { height: H, diameterTop: 0.02, diameterBottom: 0.035, tessellation: 5 }, scene); m.position.set(x, G(x, z) + H / 2, z); iron.push(m); }
  for (const v of [0.35, 1.3, 2.2]) { const [x, z] = at(0, 0.16), m = MeshBuilder.CreateBox('rail', { width: 2.9, height: 0.05, depth: 0.04 }, scene); m.position.set(x, G(x, z) + v, z); m.rotation.y = p.yaw; iron.push(m); }
  keep(post, matsOf(scene, M, 'cobble').wall, 'gateposts'); keep(iron, M.iron, 'gate');
}

// ---- a doorway somebody walled up (secrets.js). 'door-3': what stands in it until it opens; 'rubble-3': what is left of it
function walledUp(scene, M, d, look, us) {
  const rand = random(d.id * 71 + 5), wall = matsOf(scene, M, d.look).wall, yaw = Math.atan2(d.nx, d.nz), raw = d.how === 'crack' && ROUGHS.has(d.look), k = us(d.look), tx = d.nz, tz = -d.nx, solid = [], marks = [], left = [], TOP = 2.75;
  const uv = (m, w, h) => { const q = m.getVerticesData('uv'), a = rand() * 3, b = rand() * 3; for (let i = 0; i < q.length; i += 2) { q[i] = q[i] * w * k + a; q[i + 1] = q[i + 1] * h * k + b; } m.setVerticesData('uv', q); };
  const box = (l, s, x, y, w, h, t, lean = 0) => { const m = MeshBuilder.CreateBox('stone', { width: w, height: h, depth: t }, scene); uv(m, w, h); m.rotation.set(lean, yaw + (raw ? (rand() - 0.5) * 0.3 : 0), raw ? (rand() - 0.5) * 0.2 : lean); m.position.set(d.x + tx * x + d.nx * s, d.h + y, d.z + tz * x + d.nz * s); l.push(m); return m; };
  if (d.how === 'crack') {
    // courses of stones set in by hand, not quite flush, and a crack running down through them
    for (let y = -0.15, j = 0; y < TOP; j++) { const h = 0.4 + rand() * 0.16; for (let x = -1.75 - (j % 2) * 0.35; x < 1.6;) { const w = 0.6 + rand() * 0.45; box(solid, -0.55 + (rand() - 0.5) * 0.1, x + w / 2, y + h / 2, raw ? w * 1.12 : w - 0.025, raw ? h * 1.15 : h - 0.025, 0.42); x += w; } y += h; }
    let x = (rand() - 0.5) * 0.4, y = 2.3; while (y > 0.25) { const nx = x + (rand() - 0.5) * 0.62, ny = y - 0.22 - rand() * 0.2, len = Math.hypot(nx - x, ny - y), m = MeshBuilder.CreateBox('crack', { width: 0.026 + rand() * 0.03, height: len + 0.03, depth: 0.03 }, scene); m.rotation.set(0, yaw, Math.atan2(nx - x, y - ny)); m.position.set(d.x + tx * (x + nx) / 2 + d.nx * -0.285, d.h + (y + ny) / 2, d.z + tz * (x + nx) / 2 + d.nz * -0.285); marks.push(m); x = nx; y = ny; }
    for (let i = 0; i < 9; i++) { const w = 0.2 + rand() * 0.28; box(left, -0.5 + (rand() - 0.5) * 1.5, (i % 2 ? 1 : -1) * (0.75 + rand() * 0.45), w * 0.25, w, w * 0.7, w * 0.8, (rand() - 0.5) * 0.7); }
  } else if (d.how === 'gate') {
    // bars: you see through them, but the gap is too narrow for anything
    const bar = (w, h, x, y, s, flat) => { const m = flat ? MeshBuilder.CreateBox('bar', { width: w, height: h, depth: 0.025 }, scene) : MeshBuilder.CreateCylinder('bar', { height: h, diameter: w, tessellation: 7 }, scene); m.rotation.y = yaw; m.position.set(d.x + tx * x + d.nx * s, d.h + y, d.z + tz * x + d.nz * s); marks.push(m); };
    for (let i = -8; i <= 8; i++) { bar(0.045, TOP - 0.1, i * 0.19, TOP / 2 - 0.05, -0.55); const c = MeshBuilder.CreateCylinder('bar', { height: 0.12, diameterTop: 0.05, diameterBottom: 0, tessellation: 6 }, scene); c.position.set(d.x + tx * i * 0.19 - d.nx * 0.55, d.h - 0.02, d.z + tz * i * 0.19 - d.nz * 0.55); marks.push(c); }
    for (const y of [0.3, 1.15, 2.0]) bar(3.3, 0.07, 0, y, -0.52, true);
  } else {
    // one great slab, a dark line all round it
    box(solid, -0.55, 0, TOP / 2 - 0.1, 3.4, TOP + 0.3, 0.5); for (const e of [-1, 1]) { const m = MeshBuilder.CreateBox('crack', { width: 0.035, height: TOP, depth: 0.02 }, scene); m.rotation.y = yaw; m.position.set(d.x + tx * e * 0.92 - d.nx * 0.295, d.h + TOP / 2, d.z + tz * e * 0.92 - d.nz * 0.295); marks.push(m); }
    const m = MeshBuilder.CreateBox('crack', { width: 1.84, height: 0.035, depth: 0.02 }, scene); m.rotation.y = yaw; m.position.set(d.x - d.nx * 0.295, d.h + 1.95, d.z - d.nz * 0.295); marks.push(m);
  }
  const out = [], join = (l, mat, name) => { if (!l.length) return; const m = Mesh.MergeMeshes(l, true, true); m.name = name + d.id; if (mat) m.material = mat; m.door = d.id; out.push(m); return m; };
  const up = [join(solid, wall, 'door-'), join(marks, d.how === 'gate' ? M.iron : M.dark, 'door-')].filter(Boolean); if (d.how === 'case') for (const m of onePiece(scene, 'shelf', d.x + d.nx * 0.12, d.h, d.z + d.nz * 0.12, yaw)) { m.name = 'door-' + d.id; m.door = d.id; out.push(m); up.push(m); }
  for (const m of up) { m.metadata = { pick: 'world', door: d.id }; if (d.open) m.setEnabled(false); }
  const r = join(left, wall, 'rubble-'); if (r) { r.metadata = { pick: 'world' }; r.setEnabled(d.open); }
  return out;
}
