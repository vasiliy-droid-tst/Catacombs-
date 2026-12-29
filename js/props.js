// The things standing about in the rooms (rooms.js says what and where): barrels, bookcases, altars, prison bars,
// crystals, mushrooms... Plain shapes painted by corner colours, so everything in a patch of the map is drawn in one go.
import { Mesh, MeshBuilder, StandardMaterial, Color3, Vector3, Matrix, VertexBuffer } from '../vendor/babylon.js';
import { heightAt, ceilAt, CELL } from './map.js';
import { rng } from './textures.js';

const PATCH = 18;      // metres
let paint = null, glow = null;
function mats(scene) {
  if (paint) return;
  paint = new StandardMaterial('propPaint', scene); paint.specularColor = new Color3(0.1, 0.09, 0.08); paint.specularPower = 30; paint.maxSimultaneousLights = 6;
  glow = new StandardMaterial('propGlow', scene); glow.diffuseColor = Color3.Black(); glow.specularColor = Color3.Black(); glow.emissiveColor = Color3.White(); glow.disableLighting = true;
}
const WOOD = [0.3, 0.19, 0.105], DARKWOOD = [0.19, 0.115, 0.07], IRON = [0.17, 0.165, 0.17], STONE = [0.36, 0.345, 0.32], BONE = [0.62, 0.56, 0.44], WAX = [0.78, 0.72, 0.56], GOLD = [0.62, 0.44, 0.15], RED = [0.34, 0.045, 0.04];
const BOOKS = [[0.3, 0.08, 0.06], [0.1, 0.16, 0.22], [0.12, 0.2, 0.1], [0.32, 0.24, 0.12], [0.2, 0.1, 0.2]];

// a thing's parts, in its own space (front towards +z, standing on y = 0). where: 'paint', 'glow' or a look's wall
class Kit {
  constructor(scene, rand) { this.scene = scene; this.rand = rand; this.out = { paint: [], glow: [] }; this.m = Matrix.Identity(); }
  put(mesh, col, where = 'paint', vary = 0.12) {
    const n = mesh.getTotalVertices();
    mesh.bakeCurrentTransformIntoVertices(); mesh.bakeTransformIntoVertices(this.m);
    if (where === 'paint' || where === 'glow') { const c = new Float32Array(n * 4), k = 1 + (this.rand() - 0.5) * 2 * vary; for (let i = 0; i < n; i++) { c[i * 4] = col[0] * k; c[i * 4 + 1] = col[1] * k; c[i * 4 + 2] = col[2] * k; c[i * 4 + 3] = 1; } mesh.setVerticesData(VertexBuffer.ColorKind, c); }
    (this.out[where] ||= []).push(mesh); return mesh;
  }
  // a cut stone: every face its own shade, deep at the foot and clear at the tip (it gives light, so no lamp shades it)
  gem(y, r0, r1, h, a, b) {
    const m = MeshBuilder.CreateCylinder('p', { diameterBottom: r0 * 2, diameterTop: r1 * 2, height: h, tessellation: 6, cap: Mesh.NO_CAP }, this.scene); m.position.set(0, y, 0); m.convertToFlatShadedMesh();
    const p = m.getVerticesData('position'), q = m.getVerticesData('normal'), n = p.length / 3, c = new Float32Array(n * 4), f = this.rand() * 6; for (let i = 0; i < n; i++) { const t = p[i * 3 + 1] / h + 0.5, k = 0.78 + 0.3 * Math.sin(Math.round(Math.atan2(q[i * 3 + 2], q[i * 3]) * 3 / Math.PI) * 2.3 + f); for (let j = 0; j < 3; j++) c[i * 4 + j] = Math.min(1, (a[j] + (b[j] - a[j]) * t) * k); c[i * 4 + 3] = 1; }
    m.bakeCurrentTransformIntoVertices(); m.bakeTransformIntoVertices(this.m); m.setVerticesData(VertexBuffer.ColorKind, c); this.out.glow.push(m);
  }
  box(x, y, z, w, h, d, col, o = {}) { const m = MeshBuilder.CreateBox('p', { width: w, height: h, depth: d }, this.scene); m.position.set(x, y, z); if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz; if (o.rx) m.rotation.x = o.rx; return this.put(m, col, o.where, o.vary); }
  cyl(x, y, z, r0, r1, h, col, o = {}) { const m = MeshBuilder.CreateCylinder('p', { diameterBottom: r0 * 2, diameterTop: r1 * 2, height: h, tessellation: o.n || 10, cap: o.cap ?? Mesh.CAP_ALL }, this.scene); m.position.set(x, y, z); if (o.rx) m.rotation.x = o.rx; if (o.rz) m.rotation.z = o.rz; if (o.ry) m.rotation.y = o.ry; if (o.us) { const uv = m.getVerticesData('uv'); for (let i = 0; i < uv.length; i += 2) { uv[i] *= o.us[0]; uv[i + 1] *= o.us[1]; } m.setVerticesData('uv', uv); } return this.put(m, col, o.where, o.vary); }
  ball(x, y, z, r, col, o = {}) { const m = MeshBuilder.CreateSphere('p', { diameter: r * 2, segments: o.seg || 4, slice: o.slice || 1 }, this.scene); m.position.set(x, y, z); if (o.sy) m.scaling.y = o.sy; if (o.sz) m.scaling.z = o.sz; return this.put(m, col, o.where, o.vary); }
  lathe(x, z, pts, col, o = {}) { const m = MeshBuilder.CreateLathe('p', { shape: pts.map(([r, y]) => new Vector3(r, y, 0)), tessellation: o.n || 12, sideOrientation: Mesh.DOUBLESIDE }, this.scene); m.position.set(x, 0, z); return this.put(m, col, o.where, o.vary); }
  flame(x, y, z, s, col = [1, 0.62, 0.22]) { this.ball(x, y + 0.035 * s, z, 0.022 * s, col, { sy: 2.2, where: 'glow', vary: 0 }); this.ball(x, y + 0.03 * s, z, 0.011 * s, [1, 0.95, 0.75], { sy: 2.2, where: 'glow', vary: 0 }); }
  candle(x, y, z, h) { this.cyl(x, y + h / 2, z, 0.032, 0.028, h, WAX, { n: 7 }); this.flame(x, y + h, z, 1); }
  skull(x, y, z, s = 1) { this.ball(x, y + 0.09 * s, z, 0.1 * s, BONE, { sy: 0.95 }); this.box(x, y + 0.03 * s, z + 0.06 * s, 0.1 * s, 0.07 * s, 0.08 * s, BONE); for (const e of [-1, 1]) this.ball(x + e * 0.037 * s, y + 0.085 * s, z + 0.083 * s, 0.024 * s, [0.03, 0.02, 0.02], { seg: 2 }); }
  barrel(x, y, z, s = 1) {
    const m = [[0, 0.02], [0.27, 0.02], [0.33, 0.25], [0.35, 0.47], [0.33, 0.7], [0.27, 0.93], [0.25, 0.9], [0, 0.9]].map(([r, h]) => [r * s, y + h * s]);
    this.lathe(x, z, m, WOOD, { n: 12, vary: 0.25 }); for (const [h, r] of [[0.16, 0.315], [0.72, 0.333]]) this.cyl(x, y + h * s, z, r * s, r * s, 0.05 * s, IRON, { n: 12, cap: Mesh.NO_CAP });
  }
  crate(x, y, z, w, ry = 0) {
    this.box(x, y + w / 2, z, w * 0.94, w * 0.94, w * 0.94, WOOD, { ry, vary: 0.2 });
    const t = w * 0.1, c = Math.cos(ry), s = Math.sin(ry), at = (a, h, b, ww, hh, dd) => this.box(x + a * c + b * s, y + h, z - a * s + b * c, ww, hh, dd, DARKWOOD, { ry });
    for (const e of [-1, 1]) for (const f of [-1, 1]) at(e * (w - t) / 2, w / 2, f * (w - t) / 2, t, w, t);
    for (const h of [t / 2, w - t / 2]) for (const e of [-1, 1]) { at(0, h, e * (w - t) / 2, w, t, t); at(e * (w - t) / 2, h, 0, t, t, w); }
  }
}
const MAKE = {
  tomb: k => {      // a stone coffin: a plinth, panelled sides, a heavy lid with somebody asleep on it
    k.box(0, 0.06, 0, 1.36, 0.12, 2.56, STONE); k.box(0, 0.46, 0, 1.08, 0.7, 2.26, STONE); k.box(0, 0.88, 0, 1.24, 0.14, 2.44, STONE); k.box(0, 0.98, 0, 1.06, 0.07, 2.26, STONE);
    for (const e of [-1, 1]) for (const z of [-0.72, 0, 0.72]) k.box(e * 0.55, 0.46, z, 0.04, 0.46, 0.5, [0.27, 0.26, 0.24]);
    k.ball(0, 1.06, -0.78, 0.13, STONE, { sy: 0.9 }); k.box(0, 1.05, -0.02, 0.42, 0.13, 1.2, STONE); k.box(0, 1.03, 0.82, 0.3, 0.1, 0.5, STONE); k.box(0, 1.13, -0.05, 0.05, 0.03, 0.95, [0.27, 0.26, 0.24]); k.box(0, 1.13, -0.34, 0.24, 0.03, 0.05, [0.27, 0.26, 0.24]);
  },
  barrel: k => k.barrel(0, 0, 0),
  crate: k => k.crate(0, 0, 0, 0.74, (k.rand() - 0.5) * 0.3),
  stack: k => { k.crate(0, 0, 0, 0.82); k.crate(0.03, 0.82, 0.02, 0.62, (k.rand() - 0.5) * 0.7); },
  rack: k => {
    // bottles or casks lying in a frame
    for (const x of [-0.92, 0, 0.92]) k.box(x, 0.8, 0, 0.07, 1.6, 0.46, DARKWOOD);
    for (const y of [0.1, 0.62, 1.14, 1.58]) k.box(0, y, 0, 1.9, 0.05, 0.46, DARKWOOD);
    for (const y of [0.13, 0.65, 1.17]) for (let i = 0; i < 8; i++) { if (k.rand() < 0.25) continue; const x = -0.8 + (i > 3 ? 0.12 : 0) + i * 0.21; k.cyl(x, y + 0.09, 0, 0.058, 0.058, 0.3, i % 3 ? [0.05, 0.1, 0.06] : [0.14, 0.05, 0.05], { n: 7, rx: Math.PI / 2 }); k.cyl(x, y + 0.09, 0.2, 0.022, 0.02, 0.14, [0.06, 0.08, 0.06], { n: 6, rx: Math.PI / 2 }); }
  },
  shelf: k => {
    for (const x of [-1.17, 0, 1.17]) k.box(x, 1.15, 0, 0.07, 2.3, 0.38, DARKWOOD);
    k.box(0, 1.15, -0.17, 2.36, 2.3, 0.04, DARKWOOD); k.box(0, 2.33, 0, 2.5, 0.09, 0.46, DARKWOOD);
    for (let j = 0; j < 5; j++) {
      const y = 0.08 + j * 0.45; k.box(0, y, 0, 2.34, 0.05, 0.36, DARKWOOD);
      for (const s of [-1, 1]) for (let x = 0.08; x < 1.05;) { const w = 0.08 + k.rand() * 0.14, h = 0.25 + k.rand() * 0.12; if (k.rand() < 0.8) k.box(s * (x + w / 2), y + 0.025 + h / 2, 0.02, w * 0.94, h, 0.25, BOOKS[Math.floor(k.rand() * 5)], { vary: 0.3, rz: k.rand() < 0.12 ? 0.14 : 0 }); else if (k.rand() < 0.2) k.skull(s * (x + 0.1), y + 0.02, 0.02, 1); x += w; }
    }
  },
  table: k => { k.box(0, 0.76, 0, 1.9, 0.08, 0.9, WOOD); for (const x of [-0.82, 0.82]) for (const z of [-0.34, 0.34]) k.box(x, 0.36, z, 0.1, 0.72, 0.1, DARKWOOD); k.box(0, 0.25, 0, 1.6, 0.07, 0.07, DARKWOOD); k.box(-0.5, 0.83, 0.1, 0.34, 0.06, 0.26, BOOKS[0], { ry: 0.3 }); k.box(-0.48, 0.88, 0.1, 0.28, 0.05, 0.22, BOOKS[1], { ry: -0.2 }); k.box(0.45, 0.81, -0.05, 0.42, 0.012, 0.3, [0.6, 0.53, 0.38], { ry: 0.15 }); },
  altar: k => {
    k.box(0, 0.06, 0, 2.0, 0.12, 1.0, STONE); k.box(0, 0.5, 0, 1.6, 0.78, 0.64, STONE); k.box(0, 0.94, 0, 1.84, 0.11, 0.82, STONE);
    k.box(0, 1.0, 0, 0.62, 0.015, 0.84, RED); k.box(0, 0.72, 0.418, 0.62, 0.55, 0.012, RED); k.box(0, 0.5, 0.425, 0.62, 0.05, 0.012, GOLD);
    k.lathe(0, -0.2, [[0.13, 1.0], [0.12, 1.03], [0.035, 1.08], [0.03, 1.2], [0.1, 1.25], [0.19, 1.34], [0.21, 1.42], [0.19, 1.42], [0.09, 1.29], [0, 1.28]], GOLD, { n: 18 });      // a wide golden bowl
    for (const x of [-0.7, -0.55, 0.55, 0.7]) k.candle(x, 1.0, -0.1 + k.rand() * 0.15, 0.12 + k.rand() * 0.2);
  },
  pew: k => { k.box(0, 0.44, 0, 2.0, 0.06, 0.38, WOOD); k.box(0, 0.72, -0.21, 2.0, 0.5, 0.05, WOOD, { rx: -0.1 }); for (const x of [-0.94, 0.94]) k.box(x, 0.42, -0.02, 0.07, 0.84, 0.46, DARKWOOD); },
  statue: k => {
    // a robed, hooded figure on a plinth, hands folded on a sword
    k.box(0, 0.2, 0, 0.84, 0.4, 0.84, STONE); k.box(0, 0.44, 0, 0.7, 0.08, 0.7, STONE);
    k.lathe(0, 0, [[0.3, 0.48], [0.27, 0.8], [0.2, 1.25], [0.24, 1.6], [0.25, 1.76], [0.13, 1.88], [0, 1.9]], STONE, { n: 12 });
    k.ball(0, 2.02, 0, 0.15, STONE, { sy: 1.15, seg: 5 }); k.ball(0, 2.0, 0.075, 0.1, [0.07, 0.065, 0.06], { sy: 1.15 });
    for (const e of [-1, 1]) k.cyl(e * 0.17, 1.5, 0.14, 0.06, 0.08, 0.5, STONE, { rx: 0.75, rz: e * 0.35, n: 8 });
    k.box(0, 0.95, 0.31, 0.07, 0.92, 0.03, STONE); k.box(0, 1.42, 0.31, 0.32, 0.05, 0.05, STONE); k.cyl(0, 1.52, 0.31, 0.025, 0.03, 0.16, STONE, { n: 6 });
  },
  brazier: (k, p) => {
    const cold = p.s < 0; for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283; k.cyl(Math.sin(a) * 0.17, 0.4, Math.cos(a) * 0.17, 0.025, 0.025, 0.84, IRON, { n: 6, rx: Math.cos(a) * 0.2, rz: -Math.sin(a) * 0.2 }); }
    k.lathe(0, 0, [[0.08, 0.76], [0.24, 0.82], [0.32, 1.0], [0.29, 1.0], [0.2, 0.88], [0, 0.88]], IRON, { n: 14 });
    for (let i = 0; i < 9; i++) { const a = k.rand() * 6.283, r = k.rand() * 0.2; k.box(Math.sin(a) * r, 0.94, Math.cos(a) * r, 0.1, 0.08, 0.08, cold ? [0.12, 0.42, 0.9] : [0.95, 0.27, 0.05], { ry: a * 3, where: 'glow', vary: 0.5 }); }
    for (let i = 0; i < 6; i++) { const a = i * 1.05, r = i ? 0.11 : 0, h = i ? 0.2 + k.rand() * 0.16 : 0.5; k.cyl(Math.sin(a) * r, 0.96 + h / 2, Math.cos(a) * r, 0.065, 0, h, cold ? [0.2, 0.55, 1] : [1, 0.5, 0.12], { n: 5, where: 'glow', cap: Mesh.NO_CAP }); }
  },
  bonepillar: (k, p, top) => {
    k.cyl(0, 0.12, 0, 0.62, 0.58, 0.24, STONE, { n: 10 }); k.cyl(0, top / 2, 0, 0.48, 0.48, top, null, { n: 12, where: 'ossuary', us: [2, top * 0.62] });
    k.cyl(0, top - 0.12, 0, 0.5, 0.66, 0.24, STONE, { n: 10 });
    for (const y of [1.15, 1.95]) for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, m0 = k.m; k.m = Matrix.RotationY(a).multiply(m0); k.skull(0, y, 0.47, 1.05); k.m = m0; }
  },
  heap: k => { k.ball(0, 0, 0, 0.46, [0.35, 0.3, 0.23], { sy: 0.55, seg: 4 }); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.4 * Math.sqrt(i / 9), m0 = k.m; k.m = Matrix.RotationY(k.rand() * 6).multiply(Matrix.Translation(Math.sin(a) * r, 0.2 * (1 - r) - 0.02, Math.cos(a) * r)).multiply(m0); if (i % 3) k.cyl(0, 0.07, 0, 0.024, 0.024, 0.4, BONE, { n: 5, rz: 1.5, rx: 0.2 }); else k.skull(0, 0.02, 0, 1); k.m = m0; } },
  candles: k => { for (let i = 0; i < 6; i++) { const a = i * 2.4, r = 0.05 + i * 0.035; k.candle(Math.sin(a) * r, 0, Math.cos(a) * r, 0.08 + k.rand() * 0.22); } k.cyl(0, 0.008, 0, 0.27, 0.25, 0.016, WAX, { n: 9 }); },
  chains: k => { for (const x of [-0.3, 0.3]) { k.box(x, 1.95, 0.02, 0.1, 0.1, 0.05, IRON); for (let i = 0; i < 7; i++) k.box(x, 1.86 - i * 0.085, 0.04, i % 2 ? 0.018 : 0.055, 0.1, i % 2 ? 0.055 : 0.018, IRON); k.cyl(x, 1.22, 0.05, 0.065, 0.065, 0.05, IRON, { n: 8, cap: Mesh.NO_CAP }); } },
  carpet: k => { k.box(0, 0.012, 0, 1.3, 0.012, 3.0, RED, { vary: 0.03 }); for (const e of [-1, 1]) k.box(e * 0.57, 0.016, 0, 0.06, 0.012, 3.0, GOLD, { vary: 0.03 }); },
  rubble: k => { for (let i = 0; i < 8; i++) { const a = i * 2.4, r = 0.18 * Math.sqrt(i), s = 0.1 + k.rand() * 0.2; k.box(Math.sin(a) * r, s * 0.3, Math.cos(a) * r, s * 1.3, s, s, STONE, { ry: k.rand() * 3, rx: k.rand(), vary: 0.25 }); } },
  column: k => { k.box(0, 0.1, 0, 0.9, 0.2, 0.9, STONE); k.cyl(0, 0.65, 0, 0.34, 0.32, 0.95, STONE, { n: 12 }); k.cyl(0.04, 1.14, 0, 0.32, 0.22, 0.14, STONE, { n: 7, rz: 0.2 }); },
  crystal: (k, p) => p.s > 0 ? shards(k, [0.42, 0.2, 0.85], [0.75, 0.55, 1]) : shards(k, [0.14, 0.42, 0.85], [0.5, 0.82, 1]),
  // spears of ice; and glass of the lava, with fire in it
  ice: k => shards(k, [0.3, 0.5, 0.62], [0.72, 0.9, 1]), cinder: k => shards(k, [0.6, 0.1, 0.02], [1, 0.55, 0.14]),
  shroom: k => { k.cyl(0, 0.5, 0, 0.12, 0.07, 1.0, [0.5, 0.47, 0.4], { n: 8 }); k.ball(0, 0.94, 0, 0.42, [0.1, 0.4, 0.38], { sy: 0.55, slice: 0.5, seg: 6 }); k.cyl(0, 0.93, 0, 0.1, 0.42, 0.05, [0.3, 0.95, 0.8], { n: 12, where: 'glow' }); for (let i = 0; i < 6; i++) { const a = i * 1.1; k.ball(Math.sin(a) * 0.26, 1.1, Math.cos(a) * 0.26, 0.035, [0.4, 1, 0.85], { where: 'glow', seg: 2 }); } },
  // a tree of a mushroom: a bent stem with a skirt, a wide cap, light in its gills and spots
  bigshroom: k => {
    const bend = (k.rand() - 0.5) * 0.3, blue = k.rand() < 0.4, cap = blue ? [0.12, 0.2, 0.42] : k.rand() < 0.35 ? [0.36, 0.13, 0.2] : [0.1, 0.36, 0.34], lit = blue ? [0.32, 0.62, 1] : [0.28, 0.95, 0.78], H = 2.7, x = bend * 1.2;
    k.lathe(0, 0, [[0.42, -0.1], [0.3, 0.25], [0.22, 0.9]], [0.46, 0.43, 0.36], { n: 10 }); k.cyl(x * 0.5, 1.75, 0, 0.225, 0.17, 1.9, [0.52, 0.49, 0.42], { n: 10, rz: -bend * 0.62 });
    k.cyl(x * 0.72, 2.02, 0, 0.42, 0.2, 0.22, [0.6, 0.56, 0.48], { n: 12, cap: Mesh.NO_CAP }); k.ball(x, H - 0.12, 0, 1.25, cap, { sy: 0.6, slice: 0.5, seg: 9 }); k.cyl(x, H - 0.1, 0, 0.24, 1.22, 0.14, lit, { n: 18, where: 'glow', vary: 0.1 });
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.3 + 0.8 * Math.sqrt(i / 9); k.ball(x + Math.sin(a) * r, H - 0.13 + 0.745 * Math.sqrt(Math.max(0, 1 - r * r / 1.56)), Math.cos(a) * r, 0.06 + k.rand() * 0.06, lit, { sy: 0.5, where: 'glow', seg: 2 }); }
  },
  shrooms: k => { for (let i = 0; i < 7; i++) { const a = i * 2.4, r = 0.12 * Math.sqrt(i), h = 0.1 + k.rand() * 0.22, c = 0.05 + k.rand() * 0.07; k.cyl(Math.sin(a) * r, h / 2, Math.cos(a) * r, 0.02, 0.015, h, [0.5, 0.47, 0.4], { n: 5 }); k.ball(Math.sin(a) * r, h - 0.01, Math.cos(a) * r, c, [0.18, 0.72, 0.6], { sy: 0.7, slice: 0.5, where: 'glow', vary: 0.4 }); } },
  cart: k => { k.box(0, 0.5, 0, 0.84, 0.08, 1.4, DARKWOOD); for (const e of [-1, 1]) { k.box(e * 0.42, 0.74, 0, 0.05, 0.44, 1.44, IRON); k.box(0, 0.74, e * 0.7, 0.84, 0.44, 0.05, IRON); for (const z of [-0.45, 0.45]) k.cyl(e * 0.36, 0.2, z, 0.2, 0.2, 0.06, IRON, { n: 12, rz: Math.PI / 2 }); k.box(e * 0.36, 0.02, 0.2, 0.05, 0.05, 3.0, IRON); } for (let i = 0; i < 4; i++) k.box(0, 0.01, -1.1 + i * 0.8, 1.1, 0.04, 0.16, DARKWOOD); for (let i = 0; i < 8; i++) k.box((k.rand() - 0.5) * 0.55, 0.88, (k.rand() - 0.5) * 1.1, 0.26, 0.2, 0.24, i % 4 ? STONE : GOLD, { ry: i, rx: i * 0.4, vary: 0.25 }); },
  bars: k => bars(k, 0.48), barside: k => bars(k, 1.35),
};
// a cluster of cut stones: one tall, six leaning round it
function shards(k, c, hi) {
    for (let i = 0; i < 7; i++) { const a = i * 2.4, t = i ? 0.25 + k.rand() * 0.35 : 0.05, h = i ? 0.45 + k.rand() * 0.5 : 1.3, r = i ? 0.09 + k.rand() * 0.05 : 0.17, m0 = k.m;
      k.m = Matrix.RotationX(t).multiply(Matrix.RotationY(a)).multiply(Matrix.Translation(Math.sin(a) * 0.12 * !!i, -0.05, Math.cos(a) * 0.12 * !!i)).multiply(m0);
      const lo = c.map(e => e * 0.28), md = c.map((e, j) => e * 0.75 + hi[j] * 0.12); k.gem(h * 0.4, r * 0.8, r, h * 0.8, lo, md); k.gem(h * 0.9, r, 0.001, h * 0.2, md, hi); k.m = m0; }
  }
function bars(k, hx) { const n = Math.round(hx * 2 / 0.19); for (let i = 0; i <= n; i++) k.cyl(-hx + 2 * hx * i / n, 1.3, 0, 0.018, 0.018, 2.6, IRON, { n: 5, cap: Mesh.NO_CAP }); for (const y of [0.12, 1.25, 2.5]) k.box(0, y, 0, hx * 2 + 0.04, 0.05, 0.05, IRON); }

// one thing by itself, to be moved (secrets.js: the bookcase before a doorway): its meshes, in the world's own places
export function onePiece(scene, t, x, y, z, yaw) {
  mats(scene); const k = new Kit(scene, rng(Math.round(x * 31 + z * 17))); k.m = Matrix.RotationY(yaw).multiply(Matrix.Translation(x, y, z)); MAKE[t](k, { t, x, z, yaw, s: 1 }, 0);
  return Object.entries(k.out).filter(([, l]) => l.length).map(([where, l]) => { const m = Mesh.MergeMeshes(l, true, true); m.material = where === 'glow' ? glow : paint; return m; });
}
export function* buildProps(scene, level, zone, M, matsOf) {
  mats(scene);
  const patches = new Map(), rand = rng(977 + zone);
  for (const p of level.world.props) {
    if (p.zone !== zone || !MAKE[p.t]) continue;
    const id = Math.floor(p.x / PATCH) + ',' + Math.floor(p.z / PATCH); if (!patches.has(id)) patches.set(id, new Kit(scene, rand));
    const k = patches.get(id), y = heightAt(level, p.x, p.z), s = p.t === 'bonepillar' ? 1 : Math.abs(p.s);
    k.m = Matrix.Scaling(s, s, s).multiply(Matrix.RotationY(p.yaw)).multiply(Matrix.Translation(p.x, y, p.z));
    yield;
    MAKE[p.t](k, p, p.t === 'bonepillar' ? ceilAt(level, Math.floor(p.x / CELL), Math.floor(p.z / CELL), y) - y : 0);
  }
  const meshes = [];
  for (const [id, k] of patches) for (const [where, list] of Object.entries(k.out)) {
    if (!list.length) continue;
    const m = Mesh.MergeMeshes(list, true, true); m.name = `props-${where}-${id}`;
    m.material = where === 'paint' ? paint : where === 'glow' ? glow : matsOf(scene, M, where).wall;
    m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); meshes.push(m); yield;
  }
  return meshes;
}
