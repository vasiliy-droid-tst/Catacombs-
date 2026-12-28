// Builds the meshes of a level without squares (free.js): the walls follow its outline, floor and roof are sheets over it,
// steep ground is drawn as rock. In small steps like level.js, whose materials, torches and bones it uses.
import { Mesh, MeshBuilder, VertexData, Vector3, StandardMaterial, Color3 } from '../vendor/babylon.js';
import { matsOf, LOOKS, makeTorch, makeGlow, boneMeshes, skullMeshes, patches, rockBump } from './level.js';
import { SKYTOP, ABYSS, random, noise } from './free.js';
import { buildProps } from './props.js';

const NET = 0.5, TILE = 12, ROWS = 6;       // metres between points of the sheets; a mesh for every 12 m
class Sheet {
  constructor() { this.p = []; this.n = []; this.uv = []; this.i = []; this.at = new Map(); }
  v(key, x, y, z, n, u, v) { let k = key === null ? undefined : this.at.get(key); if (k !== undefined) return k; k = this.p.length / 3; this.p.push(x, y, z); this.n.push(n[0], n[1], n[2]); this.uv.push(u, v); if (key !== null) this.at.set(key, k); return k; }
  mesh(name, scene, mat) { if (!this.i.length) return null; const m = new Mesh(name, scene), d = new VertexData(); d.positions = this.p; d.normals = this.n; d.uvs = this.uv; d.indices = this.i; d.applyToMesh(m); m.material = mat; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); return m; }
}
export function* carveFree(scene, level, M, zone) {
  const F = level.free, W = level.world, sheets = new Map(), meshes = [], waters = [], rand = random(99), us = l => LOOKS[l]?.us || 0.5;
  const sheet = (x, z, look, part) => { const k = `${part}|${look}|${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; if (!sheets.has(k)) sheets.set(k, new Sheet()); return sheets.get(k); };
  const up = (f, x, z, s) => { const e = 0.25, a = (f(x + e, z) - f(x - e, z)) / (2 * e), b = (f(x, z + e) - f(x, z - e)) / (2 * e), l = Math.hypot(a, b, 1); return [-a / l * s, s / l, -b / l * s]; };
  const G = (x, z) => F.ground(x, z), R = (x, z) => F.roof(x, z), look = (x, z) => F.part(x, z).look;
  // ---- the floor, up to the walls and the drop; ground too steep to stand on is bare rock
  const flat = (f, s, part, clip) => {
    const N = up, seen = new Map(), nrm = (k, x, z) => { let n = seen.get(k); if (!n) seen.set(k, n = N(f, x, z, s)); return n; };
    return F.outline(clip, NET, poly => {
      const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length, cz = poly.reduce((a, p) => a + p[1], 0) / poly.length, l = look(cx, cz), mid = N(f, cx, cz, s), steep = part === 'floor' && Math.abs(mid[1]) < 0.66;
      const S = sheet(cx, cz, steep ? (l === 'rock' ? 'rock' : 'cave') : l, steep ? 'cliff' : part), k = us(steep ? 'cave' : l), ax = Math.abs(mid[0]) > Math.abs(mid[2]);
      const ids = poly.map(([x, z, key]) => { const y = f(x, z); return S.v(steep ? key + (ax ? 'x' : 'z') : key, x, y, z, nrm(key, x, z), steep ? (ax ? z : x) * k : x * k, steep ? y * k : z * k); });
      for (let i = 1; i + 1 < ids.length; i++) S.i.push(ids[0], ids[i], ids[i + 1]);
    });
  };
  const rims = flat(G, 1, 'floor', (x, z) => F.rim(x, z)); yield;
  const lids = flat(R, -1, 'ceil', (x, z) => Math.min(F.wall(x, z), -F.sky(x, z))); yield;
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
      const x = (chain[i][0] + chain[i + 1][0]) / 2, z = (chain[i][1] + chain[i + 1][1]) / 2; if (!wants(x, z)) continue;
      const l = lookAt(x + D[i][0] * 0.3, z + D[i][1] * 0.3), S = sheet(x, z, l, 'wall'), k = us(l), q = [];
      for (const e of [i, i + 1]) for (let j = 0; j <= ROWS; j++) { const p = P[e][j]; q.push(S.v(`${chain[e][0].toFixed(3)},${chain[e][1].toFixed(3)},${j},${us_[e].toFixed(2)}`, p[0], p[1], p[2], nr(e, j), us_[e] * k, p[1] * k)); }
      for (let j = 0; j < ROWS; j++) { const a = q[j], b = q[j + 1], c = q[j + ROWS + 1], d = q[j + ROWS + 2]; S.i.push(a, c, d, a, d, b); }
    }
  };
  const wallN = (x, z) => F.away(x, z), rough = (x, z) => { const p = F.part(x, z); return p.look === 'rock' ? 1.3 : p.wob ? 0.85 : 0; };
  const outer = F.outline((x, z) => F.wall(x, z), NET); yield;
  for (const c of outer) strip(c, (x, z) => F.sky(x, z) > 0.02 ? (F.rim(x, z) < -0.3 ? ABYSS : G(x, z) - 0.05) : G(x, z) - 0.05, (x, z) => F.sky(x, z) > -0.05 ? SKYTOP : R(x, z) + 0.02, wallN, look, rough);
  yield;
  // where the cave opens under the sky: the rock face over its mouth; and where the ground ends: the cliff below the edge
  for (const c of lids) strip(c, (x, z) => R(x, z), () => SKYTOP, () => [0, 1], () => 'rock', () => 0, (x, z) => F.wall(x, z) > 0.05);
  for (const c of rims) strip(c, () => ABYSS, G, (x, z) => { const a = F.away(x, z, F.rimA); return [-a[0], -a[1]]; }, () => 'rock', () => 0, (x, z) => F.wall(x, z) > 0.08);
  yield;
  // ---- water
  for (const p of F.pools) if (p.y > -90) {
    const S = new Sheet(); for (let z = Math.floor(p.box[1] - 3); z < p.box[3] + 3; z++) for (let x = Math.floor(p.box[0] - 3); x < p.box[2] + 3; x++) {
      const c = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]]; if (!c.some(([a, b]) => F.wall(a, b) > -0.8) || !c.some(([a, b]) => G(a, b) < p.y + 0.05)) continue;
      const q = c.map(([a, b]) => S.v(a + ',' + b, a, p.y, b, [0, 1, 0], a * 0.25, b * 0.25)); S.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
    const m = S.mesh('water', scene, M.water); if (m) { m.isPickable = false; m.metadata = null; waters.push(m); meshes.push(m); }
  }
  for (const [k, S] of sheets) { yield; const [part, l] = k.split('|'), SM = l === 'rock' ? null : matsOf(scene, M, l); const m = S.mesh('free-' + k, scene, SM ? SM[part === 'floor' ? 'floor' : part === 'ceil' ? 'ceil' : 'wall'] : M.rock); if (m) meshes.push(m); }
  // ---- built things: the crypt's columns, the arches of the galleries
  const stone = {}, keep = (l, m) => (stone[l] ||= []).push(m), bars = {};
  for (const p of W.pillars) {
    const h = G(p.x, p.z) - 0.2, top = R(p.x, p.z) + 0.1, l = look(p.x, p.z);
    const c = MeshBuilder.CreateCylinder('pillar', { diameter: p.r * 2, height: top - h, tessellation: 18 }, scene); c.position.set(p.x, (h + top) / 2, p.z); const uv = c.getVerticesData('uv'); for (let i = 0; i < uv.length; i += 2) { uv[i] *= 3 * us(l); uv[i + 1] *= (top - h) * us(l); } c.setVerticesData('uv', uv); keep(l, c);
    for (const [y, d, t] of [[h + 0.3, 1.25, 0.6], [h + 0.68, 1.06, 0.16], [top - 0.35, 1.3, 0.7], [top - 0.78, 1.06, 0.16]]) { const b = MeshBuilder.CreateCylinder('ring', { diameter: d, height: t, tessellation: 18 }, scene); b.position.set(p.x, y, p.z); keep(l, b); }
  }
  yield;
  for (const a of W.arches) {
    // across the tunnel: from the wall on its left over the roof to the wall on its right, a rib of cut stone
    const sx = a.dz, sz = -a.dx, reach = s => { let d = 0; while (d < 4 && F.wall(a.x + sx * s * d, a.z + sz * s * d) > 0.03) d += 0.05; return d; }, L = reach(-1), Q = reach(1); if (L > 3 || Q > 3) continue;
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
  // ---- raw rock: what fell from the roof, and what grows from it
  const lumps = [], drips = []; M.stone.maxSimultaneousLights = 8;
  for (const s of W.rocks) {
    const m = MeshBuilder.CreateIcoSphere('rock', { radius: 1, subdivisions: 3, flat: false }, scene), p = m.getVerticesData('position');
    for (let i = 0; i < p.length; i += 3) { const k = 0.82 + 0.42 * rockBump(p[i] * 1.6 + s.x, p[i + 1] * 1.6, p[i + 2] * 1.6 + s.z); p[i] *= k; p[i + 1] *= k; p[i + 2] *= k; } m.setVerticesData('position', p); const n = []; VertexData.ComputeNormals(p, m.getIndices(), n); m.setVerticesData('normal', n);
    const uv = m.getVerticesData('uv'); for (let i = 0; i < uv.length; i++) uv[i] *= 1.4; m.setVerticesData('uv', uv);
    m.scaling.set(s.r * 1.15, s.r * 0.95, s.r * 1.05); m.position.set(s.x, G(s.x, s.z) + s.r * 0.3, s.z); m.rotation.set(0.2, s.turn, 0.1); lumps.push(m); if (lumps.length % 6 === 0) yield;
  }
  for (let i = 0; i < 2600; i++) {
    const x = rand() * F.W, z = 40 + rand() * 64, w = F.wall(x, z); if (w < 0.5 || F.sky(x, z) > -1.5 || F.part(x, z).look !== 'cave' || noise(x * 0.35, z * 0.35 + 90) < 0) continue;
    const top = R(x, z), g = G(x, z), H = top - g, L = Math.min(H - 2.3, (0.35 + rand() * rand() * 2.4) * Math.min(1.4, H / 5)); if (L < 0.2) continue; const d = 0.1 + L * 0.16 + rand() * 0.08;
    const s = MeshBuilder.CreateCylinder('drip', { height: L, diameterTop: d, diameterBottom: 0.01, tessellation: 7 }, scene); s.position.set(x, top - L / 2 + 0.12, z); s.rotation.set((rand() - 0.5) * 0.08, rand() * 6, (rand() - 0.5) * 0.08); drips.push(s);
    if (w < 1.1 && rand() < 0.5 && G(x, z) > F.water(x, z)) { const h = L * 0.6, m = MeshBuilder.CreateCylinder('grow', { height: h, diameterTop: 0.02, diameterBottom: d * 1.5, tessellation: 7 }, scene); m.position.set(x, g + h / 2 - 0.05, z); drips.push(m); }
    if (drips.length % 40 === 0) yield;
  }
  for (const [list, mat, pick] of [[lumps, matsOf(scene, M, 'cave').wall, true], [drips, M.stone, false]]) if (list.length) for (const m of patches(list)) { m.material = mat; m.isPickable = pick; if (pick) m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); meshes.push(m); yield; }
  for (const [l, list] of Object.entries(stone)) for (const m of patches(list)) { m.material = matsOf(scene, M, l).wall; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); meshes.push(m); yield; }
  // ---- the shaft of moonlight in the great cavern
  if (W.beam) {
    const { x, z, r } = W.beam, y0 = F.water(x, z), y1 = R(x, z) + 1, mat = new StandardMaterial('beam', scene); mat.disableLighting = true; mat.emissiveColor = new Color3(0.5, 0.62, 0.95); mat.diffuseColor = mat.specularColor = Color3.Black(); mat.alpha = 0.045; mat.backFaceCulling = false; mat.alphaMode = 1; mat.disableDepthWrite = true;
    for (const k of [1, 0.75, 0.5]) { const m = MeshBuilder.CreateCylinder('beam', { height: y1 - y0, diameterBottom: r * 2 * k, diameterTop: r * 1.1 * k, tessellation: 20, cap: Mesh.NO_CAP }, scene); m.position.set(x + 0.6, (y0 + y1) / 2, z); m.rotation.z = 0.09; m.material = mat; m.isPickable = false; m.freezeWorldMatrix(); meshes.push(m); }
  }
  // ---- bones about the place, more of them where the dead are kept
  const bones = [];
  for (let i = 0; i < 900 && bones.length < 700; i++) {
    const x = rand() * F.W, z = rand() * F.H, w = F.rim(x, z); if (w < 0.35 || F.water(x, z) > G(x, z)) continue; const l = look(x, z); if (rand() > (l === 'ossuary' ? 1 : l === 'cave' || l === 'rock' ? 0.22 : 0.45)) continue;
    bones.push(...boneMeshes(scene, x, G(x, z), z, rand, 1 + Math.floor(rand() * 3), 0.3)); if (rand() < (l === 'ossuary' ? 0.5 : 0.12)) bones.push(...skullMeshes(scene, x + 0.3, G(x + 0.3, z), z, rand() * 6.3, rand() * 0.8)); if (i % 12 === 0) yield;
  }
  for (const m of patches(bones)) { m.material = M.bone; m.isPickable = false; m.freezeWorldMatrix(); meshes.push(m); yield; }
  // ---- what stands about, and the lights
  meshes.push(...yield* buildProps(scene, level, zone, M, matsOf));
  const torches = [];
  for (const t of W.torches) { torches.push(makeTorch(scene, { x: t.x, z: t.z, h: t.h, nrm: new Vector3(t.nx, 0, t.nz) }, M, torches.length)); yield; }
  for (const q of W.glows) torches.push(makeGlow(scene, level, q, torches.length));
  return { meshes, torches, M, waters, stairs: [], chunkSize: TILE };
}
