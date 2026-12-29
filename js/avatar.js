// A player as others see them (and as you see yourself in a mirror): a hooded adventurer, man or woman, or a helmed dwarf, sculpted
// rather than boxy: a real face (heads.js), a shaped body in tunic and jerkin, a cloak that lies on the shoulders and
// swings, gloved hands, boots. A torch and crossbow, a sword and shield, or any of the other weapons (arms.js); the weapon not in hand is carried.
// It moves like a person: breathes, shifts its weight, carries its weapon low until it aims or shoots, runs with
// its arms, keeps its feet on stairs and slopes, and tucks its legs in a jump.
import { MeshBuilder, TransformNode, StandardMaterial, Texture, RawTexture, Color3, Vector3, Quaternion, PointLight, Mesh, VertexData } from '../vendor/babylon.js';
import { makeFlame } from './level.js';
import { makeSurface } from './textures.js';
import { V, lathe, tube, curve, bump, smooth, bake, loft } from './shapes.js';
import { Sampler, B, CLIPS, gait, buildSkin, rotX, rotY, rotZ, mul, inv, pitchOf, bendOf, footing } from './rig.js';
import { HEADS } from './heads.js';
import { HERO, HERO_BONES, HERO_ARM } from './hero-body.js';
import { armourMats, helmetOn, armourOn } from './armour-model.js';
import { ARMOUR } from './armour.js';
import { WEAPONS, strokeOf, attackOf } from './arms.js';
import { gearMats, shieldFaceMat, buildCrossbow, buildBolt, buildSword, buildScabbard, buildShield, buildTorch, buildAxe, buildMace, buildSpear, buildGreatsword, buildDagger, buildLongbow, SPEAR_LEFT, GREAT_LEFT, LBOW, buildFist, XBOW } from './gear.js';

export const LOOKS = ['m', 'f', 'd'], lookOf = v => LOOKS.includes(v) ? v : 'm';      // man, woman, dwarf
// their build: legs (times a man's), whole size, where the hips are, half the hips' and the shoulders' width, how deep the back is
const GEO = { m: { leg: 1, size: 1, hx: 0.095, sh: 0.225, back: -0.15, pace: 1 }, f: { leg: 1, size: 0.96, hx: 0.088, sh: 0.185, back: -0.135, pace: 1 }, d: { leg: 0.7, size: 0.92, hx: 0.115, sh: 0.262, back: -0.2, pace: 0.72 } };
export const COLORS = ['#3fb6a8', '#e6a03c', '#9a7ff0', '#e0607a', '#6cbf45', '#4f8fe6', '#d9cc4a', '#d9d4c8'];   // up to 8 players

const CLOTH = 14, PER_M = 1 / (CLOTH * 0.1);      // the weave repeats every 10 cm; PER_M: texture units a metre
let shared = null, clothTex = null;
function sharedMats(scene) {
  if (shared) return shared;
  const mk = (n, c, sp = 0.04) => { const m = new StandardMaterial(n, scene); m.diffuseColor = c; m.specularColor = new Color3(sp, sp, sp); m.maxSimultaneousLights = 10; return m; };
  shared = {
    leather: mk('avLeather', new Color3(0.32, 0.2, 0.11), 0.12),
    dleather: mk('avLeatherD', new Color3(0.17, 0.11, 0.07), 0.1),
    sole: mk('avSole', new Color3(0.09, 0.06, 0.04), 0.05),
    linen: mk('avLinen', new Color3(0.55, 0.5, 0.42)),
    brass: mk('avBrass', new Color3(0.6, 0.45, 0.2), 0.5),
    steel: mk('avSteel', new Color3(0.5, 0.52, 0.55), 0.8),
  };
  // woven and grained surfaces, with normal maps (the colours brighten to make up for the texture's grey)
  const tex = (m, kind, tile, level = 0.8) => {
    const t = makeSurface(scene, kind, { tile, strength: 3 });
    m.diffuseTexture = t.diffuse; m.bumpTexture = t.normal; m.bumpTexture.level = level; m.diffuseColor = m.diffuseColor.scale(1.25);
  };
  tex(shared.leather, 'leather', 5, 0.45); tex(shared.dleather, 'leather', 6, 0.4); tex(shared.sole, 'leather', 4, 0.4);
  tex(shared.linen, 'cloth', 10, 0.4);
  clothTex = makeSurface(scene, 'cloth', { tile: CLOTH, strength: 3 }); clothTex.normal.level = 0.45;
  for (const t of [clothTex.diffuse, clothTex.normal]) t.anisotropicFilteringLevel = 4;
  return shared;
}

// smooth piecewise profile through [t, r] keys
const profile = keys => t => {
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) {
    const [t0, r0] = keys[i - 1], [t1, r1] = keys[i];
    return r0 + (r1 - r0) * smooth(t0, t1, t);
  }
  return keys[keys.length - 1][1];
};


// the front surface of a mesh (in its parent's frame): a function giving the largest z at (x, y), found
// by dropping a line along z through its triangles
function surfaceZ(mesh) {
  const p = mesh.getVerticesData('position'), ix = mesh.getIndices(), o = mesh.position, sc = mesh.scaling;
  const P = i => [p[i * 3] * sc.x + o.x, p[i * 3 + 1] * sc.y + o.y, p[i * 3 + 2] * sc.z + o.z];
  return (x, y) => {
    let best = -1;
    for (let t = 0; t < ix.length; t += 3) {
      const a = P(ix[t]), b = P(ix[t + 1]), c = P(ix[t + 2]);
      if (a[2] < 0 && b[2] < 0 && c[2] < 0) continue;
      const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      best = Math.max(best, l1 * a[2] + l2 * b[2] + l3 * c[2]);
    }
    return best;
  };
}

// the dwarf's iron: plates seen from both sides, and mail (rings drawn on a small picture)
let steelB = null;
let ironM = null; const ironMat = (S, scene) => ironM ||= (() => { const m = S.steel.clone('avIron'); m.diffuseColor = new Color3(0.27, 0.28, 0.30); m.specularColor = new Color3(0.42, 0.42, 0.44); m.specularPower = 40; return m; })();
const steel2 = (S, scene) => steelB ||= (() => { const m = ironMat(S, scene).clone('avSteel2'); m.backFaceCulling = false; m.twoSidedLighting = true; return m; })();
const mailMat = (S, scene) => armourMats(scene).mail;
let shadeM = null;
function shadeMat(scene) {
  if (shadeM) return shadeM;
  const S = 64, px = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const r = Math.hypot(x - 31.5, y - 31.5) / 31.5; px[(y * S + x) * 4 + 3] = 255 * smooth(1, 0.1, r) ** 1.5; }
  const t = RawTexture.CreateRGBATexture(px, S, S, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.hasAlpha = true;
  shadeM = new StandardMaterial('avShade', scene); shadeM.diffuseColor = Color3.Black(); shadeM.specularColor = Color3.Black(); shadeM.emissiveColor = Color3.Black(); shadeM.disableLighting = true;
  shadeM.opacityTexture = t; shadeM.zOffset = -2; shadeM.disableDepthWrite = true;
  return shadeM;
}

// every mesh gets a second, coarser list of triangles behind its own: corners closer together than a few centimetres
// fall onto one, triangles that vanish are left out. Returns a switch between the two (nothing is loaded or copied then).
function farVersions(meshes) {
  const list = [];
  for (const m of meshes) {
    const n = m.getTotalIndices?.(); if (!n || n < 240 || m.subMeshes?.length !== 1) continue;
    const p = m.getVerticesData('position'), ix = m.getIndices(), box = new Map(), to = new Int32Array(p.length / 3), out = [];
    let lo = 1e9, hi = -1e9; for (let i = 0; i < p.length; i++) { if (p[i] < lo) lo = p[i]; if (p[i] > hi) hi = p[i]; }
    const g = Math.max(0.018, Math.min(0.034, (hi - lo) / 22));
    for (let i = 0; i < to.length; i++) { const k = ((Math.round(p[i * 3] / g) + 512) * 1024 + Math.round(p[i * 3 + 1] / g) + 512) * 1024 + Math.round(p[i * 3 + 2] / g) + 512; if (!box.has(k)) box.set(k, i); to[i] = box.get(k); }
    const seen = new Set(), N = to.length;
    for (let i = 0; i < ix.length; i += 3) { const a = to[ix[i]], b = to[ix[i + 1]], c = to[ix[i + 2]]; if (a === b || b === c || a === c) continue; const l = Math.min(a, b, c), h = Math.max(a, b, c), k = (l * N + a + b + c - l - h) * N + h; if (seen.has(k)) continue; seen.add(k); out.push(a, b, c); }
    if (out.length > n * 0.7 || !out.length) continue;
    const all = new (to.length > 65535 ? Uint32Array : Uint16Array)(n + out.length); all.set(ix); all.set(out, n);
    const mat = m.metadata; m.setIndices(all, to.length, !!m.isVertexBufferUpdatable?.('position')); m.metadata = mat;
    const sm = m.subMeshes[0]; sm.indexStart = 0; sm.indexCount = n; list.push([sm, n, out.length]);
  }
  return on => { for (const [sm, n, k] of list) { sm.indexStart = on ? n : 0; sm.indexCount = on ? k : n; } };
}

// the bodies: made by tools/make-bodies.py, unpacked once each
const heroData = {}, heroMats = {}, heroTexs = {};
const heroTex = (scene, look) => heroTexs[look] ||= Object.assign(new Texture('img/hero-' + look + '.webp', scene), { anisotropicFilteringLevel: 4 });
const heroMat = (scene, look) => heroMats[look] ||= (() => { const m = new StandardMaterial('hero-' + look, scene); m.diffuseTexture = heroTex(scene, look); m.specularColor = new Color3(0.1, 0.09, 0.08); m.specularPower = 24; m.maxSimultaneousLights = 10; return m; })();
function heroOf(look) {
  return heroData[look] ||= (() => {
    const d = HERO[look], raw = b => Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer;
    return { p: Float32Array.from(new Uint16Array(raw(d.p)), (v, i) => d.lo[i % 3] + v / 65535 * d.sz[i % 3]), m: Float32Array.from(new Int8Array(raw(d.m)), v => v / 127), uv: Float32Array.from(new Uint16Array(raw(d.uv)), v => v / 65535),
      bi: new Uint8Array(raw(d.bi)), bw: new Uint8Array(raw(d.bw)), tint: new Uint16Array(raw(d.tint)), rest: new Uint16Array(raw(d.rest)) };
  })();
}
function heroMesh(scene, look, k) {
  const d = heroOf(look), m = new Mesh('ahero-' + k, scene), vd = new VertexData(); vd.positions = d.p; vd.normals = d.m; vd.uvs = d.uv; vd.indices = d[k]; vd.applyToMesh(m); return m;
}

// the heads: made by tools/make-heads.py, unpacked once each
const headData = {}, headMat = {};
function headMesh(scene, look, k) {
  const D = headData[look + k] ||= (() => {
    const d = HEADS[look][k], raw = b => Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer;
    const p = new Uint16Array(raw(d.p)), n = new Int8Array(raw(d.m)), t = new Uint16Array(raw(d.t));
    return { p: Float32Array.from(p, (v, i) => d.lo[i % 3] + v / 65535 * d.sz[i % 3]), n: Float32Array.from(n, v => v / 127), t: Float32Array.from(t, v => v / 65535),
      w: Float32Array.from(new Uint8Array(raw(d.w)), v => v / 255), i: Array.from(new Uint16Array(raw(d.i))) };
  })();
  const m = new Mesh('ahead-' + k, scene), vd = new VertexData();
  vd.positions = D.p.slice(); vd.normals = D.n.slice(); vd.uvs = D.t.slice(); vd.indices = D.i.slice(); vd.applyToMesh(m, true);
  return m;
}
function headMats(scene, look) {
  if (headMat[look]) return headMat[look];
  const face = new Texture('img/face-' + look + '.webp', scene), hairT = new Texture('img/hair-' + look + '.webp', scene);
  face.anisotropicFilteringLevel = hairT.anisotropicFilteringLevel = 4; hairT.hasAlpha = true;
  const mk = (n, t, sp, pw) => { const m = new StandardMaterial(n + look, scene); m.diffuseTexture = t; m.specularColor = new Color3(sp, sp, sp); m.specularPower = pw; m.maxSimultaneousLights = 10; return m; };
  const skin = mk('avFace', face, 0.09, 18), eyes = mk('avEyes', face, 0.9, 120), hair = mk('avHead', hairT, 0.16, 26);
  skin.emissiveColor = new Color3(0.045, 0.022, 0.016); eyes.emissiveColor = new Color3(0.03, 0.03, 0.03);
  hair.transparencyMode = 3; hair.alphaCutOff = 0.12; hair.useAlphaFromDiffuseTexture = true; hair.forceDepthWrite = true; hair.backFaceCulling = false; hair.twoSidedLighting = true;
  return headMat[look] = { skin, eyes, hair };
}

// what they carry is sculpted once, joined per material, and copied for every character after that
const stock = {}; let stockFace = null, stockGlove = null;
function fromStock(scene, name, build, node, faceMat, gloveMat) {
  const GM = gearMats(scene); stockFace ||= new StandardMaterial('stockFace', scene); stockGlove ||= new StandardMaterial('stockGlove', scene);
  const s = stock[name] ||= (() => {
    const t = new TransformNode('stock-' + name, scene), out = build(scene, (m, k, p) => { m.parent = p; m.material = k === 'face' ? stockFace : k === 'glove' ? stockGlove : GM[k]; m.isPickable = false; return m; }, t);
    t.computeWorldMatrix(true); const meshes = bake(t, scene); for (const m of meshes) m.parent !== t && m.setParent(t); t.setEnabled(false); return { meshes, out };
  })();
  for (const m of s.meshes) { const c = m.clone(name, node); c.material = m.material === stockFace ? faceMat : m.material === stockGlove ? gloveMat : m.material; c.isPickable = false; }
  return s.out;
}
const strapZ = {};      // how far the chest stands out where the strap lies, by character

export function createAvatar(scene, M, id, name, hud, { self = false, look = 'm', ground = null, worn = null } = {}) {
  const S = sharedMats(scene), wears = { head: ARMOUR[worn?.head]?.look, body: ARMOUR[worn?.body]?.look, legs: ARMOUR[worn?.legs]?.look };      // (armour-model.js draws it)
  const F = look === 'f', DW = look === 'd', GE = GEO[look], LK = GE.leg, HY = 0.93 - 0.835 * (1 - LK), DY = 0.93 - HY;   // woman: slimmer build, long braided hair, a belted tunic-dress. Dwarf: short legs, broad, a coat of scales, a helmet, a great beard
  const col = Color3.FromHexString(COLORS[id % COLORS.length]);
  const cloth = new StandardMaterial('cloak' + id + (self ? 's' : ''), scene);
  cloth.diffuseColor = col.scale(0.55 * 1.25); cloth.specularColor = new Color3(0.04, 0.04, 0.04); cloth.maxSimultaneousLights = 10;
  cloth.diffuseTexture = clothTex.diffuse; cloth.bumpTexture = clothTex.normal; cloth.backFaceCulling = false; cloth.twoSidedLighting = true;
  const tunic = new StandardMaterial('tunic' + id + (self ? 's' : ''), scene);
  tunic.diffuseColor = col.scale(0.3).add(new Color3(0.12, 0.1, 0.08)).scale(1.25); tunic.specularColor = Color3.Black(); tunic.maxSimultaneousLights = 10;
  tunic.diffuseTexture = clothTex.diffuse; tunic.bumpTexture = clothTex.normal;

  // what they carry comes from gear.js, in the same materials as your own (the shield painted in their colour)
  const GM = gearMats(scene), faceMat = shieldFaceMat(scene, COLORS[id % COLORS.length]);

  const root = new TransformNode('avatar' + id, scene);
  const body = new TransformNode('abody', scene); body.parent = root;
  if (F) body.scaling.set(0.94, 0.96, 0.94); else if (DW) body.scaling.setAll(GE.size);
  const mk = (m, mat, parent, pos, rot) => {
    m.parent = parent; m.material = mat; m.isPickable = false;
    if (pos) m.position.copyFrom(pos); if (rot) m.rotation.copyFrom(rot);
    return m;
  };
  const soft = (m, kind) => { m.metadata = { ...(m.metadata || {}), soft: kind }; return m; };     // skin that bends over several bones (see weigh)
  const node = (n, parent, pos) => { const t = new TransformNode(n, scene); t.parent = parent; if (pos) t.position.copyFrom(pos); return t; };
  // a cloth surface rows x cols, seen from both sides, whose vertices are set each frame (pos: one side, then the other)
  const grid = (name, mat, parent, rows, cols, wide = 1, long = 1) => {
    const n = rows * cols, idx = [], uv = [];
    for (let side = 0; side < 2; side++) {
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) uv.push(c / (cols - 1) * wide * PER_M, r / (rows - 1) * long * PER_M);
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const i = side * n + r * cols + c, q = [i, i + 1, i + cols, i + 1, i + cols + 1, i + cols];
        if (side) [q[1], q[2], q[4], q[5]] = [q[2], q[1], q[5], q[4]];
        idx.push(...q);
      }
    }
    const m = new Mesh(name, scene);
    const vd = new VertexData(); vd.positions = new Float32Array(n * 6); vd.indices = idx; vd.uvs = uv; vd.normals = new Float32Array(n * 6);
    vd.applyToMesh(m, true);
    m.metadata = { keep: true }; m.alwaysSelectAsActiveMesh = true;
    mk(m, mat, parent);
    const g = { m, rows, cols, pos: vd.positions, nrm: vd.normals, idx,
      update() { VertexData.ComputeNormals(g.pos, g.idx, g.nrm); m.updateVerticesData('position', g.pos); m.updateVerticesData('normal', g.nrm); } };
    return g;
  };
  // a piece of hanging cloth: rows x cols points from fn(v, u) (0..1 each), one layer (its material shows both sides);
  // shade(v, u) darkens it (dirt at a hem, the deep of a fold)
  const drape = (name, mat, parent, rows, cols, fn, shade = null) => {
    const pos = [], uv = [], idx = [], nrm = [], col2 = [];
    let len = 0;
    for (let r = 0; r < rows; r++) {
      let w = 0;
      for (let c = 0; c < cols; c++) {
        const v = r / (rows - 1), u = c / (cols - 1), q = fn(v, u), k = pos.length;
        if (c) w += Math.hypot(q[0] - pos[k - 3], q[1] - pos[k - 2], q[2] - pos[k - 1]);
        else if (r) len += Math.hypot(q[0] - pos[k - cols * 3], q[1] - pos[k - cols * 3 + 1], q[2] - pos[k - cols * 3 + 2]);
        pos.push(...q); uv.push(w * PER_M, len * PER_M); const s = shade ? shade(v, u) : 1; col2.push(s, s, s, 1);
        if (r && c) { const i = (r - 1) * cols + c - 1; idx.push(i, i + 1, i + cols, i + 1, i + cols + 1, i + cols); }
      }
    }
    VertexData.ComputeNormals(pos, idx, nrm);
    // a closed ring: the seam shares its normals
    for (let r = 0; r < rows; r++) { const a = r * cols * 3, b = a + (cols - 1) * 3; if (Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]) < 1e-4) for (let k = 0; k < 3; k++) nrm[a + k] = nrm[b + k] = nrm[a + k] + nrm[b + k]; }
    const m = new Mesh(name, scene), vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.uvs = uv; vd.normals = nrm; vd.applyToMesh(m);
    return mk(m, mat, parent);
  };
  const keys = (K, t, j) => { for (let i = 1; i < K.length; i++) if (t <= K[i][0]) return K[i - 1][j] + (K[i][j] - K[i - 1][j]) * (t - K[i - 1][0]) / (K[i][0] - K[i - 1][0]); return K[K.length - 1][j]; };
  const sqr = (w, h, p = 0.5, n = 20) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, c = Math.cos(a), si = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** p * w / 2, Math.sign(si) * Math.abs(si) ** p * h / 2]; });
  const gadd = (m, k, p) => mk(m, k === 'face' ? faceMat : k === 'glove' ? S.leather : GM[k], p);
  const from = (name, build, node) => fromStock(scene, name, build, node, faceMat, S.leather);
  const cyl = (n, h, top, bot, tess = 10) => MeshBuilder.CreateCylinder(n, { height: h, diameterTop: top, diameterBottom: bot, tessellation: tess }, scene);
  const box = (n, w, h, d) => MeshBuilder.CreateBox(n, { width: w, height: h, depth: d }, scene);
  const ball = (n, d, seg = 10) => MeshBuilder.CreateSphere(n, { diameter: d, segments: seg }, scene);
  const torus = (n, d, th, tess = 16) => MeshBuilder.CreateTorus(n, { diameter: d, thickness: th, tessellation: tess }, scene);

  // ---- hips and legs: trousers, knees, tall boots with a turned-down cuff, shaped feet on soles that roll at the
  // ankle; a skirt hangs from the hips (his tunic's, her long dress's) and the legs push it about as they walk
  const hips = node('ahips', body, V(0, HY, 0));
  mk(lathe(scene, 'abelt', F ? 0.034 : DW ? 0.075 : 0.044, t => (F ? 0.168 : DW ? 0.238 : 0.19) + 0.003 * Math.sin(Math.PI * t), { tess: 28, steps: 3, round: 0.02 }), S.leather, hips, V(0, 0.075, DW ? 0.034 : 0)).scaling.z = DW ? 0.77 : 0.7;
  mk(box('abuckle', F ? 0.04 : DW ? 0.11 : 0.06, F ? 0.035 : DW ? 0.095 : 0.05, 0.02), S.brass, hips, V(0, 0.075, F ? 0.12 : DW ? 0.218 : 0.136));
  if (DW) { mk(box('abuckle2', 0.066, 0.052, 0.012), S.steel, hips, V(0, 0.075, 0.227)); for (const x of [-0.13, -0.085, 0.085, 0.13]) mk(ball('astud', 0.022, 6), S.brass, hips, V(x, 0.075, 0.034 + 0.186 * Math.sqrt(1 - (x / 0.238) ** 2))); }
  mk(box('apouch', 0.09, 0.1, 0.05), S.dleather, hips, V(DW ? 0.222 : 0.175, 0.0, DW ? 0.1 : 0.07)).rotation.y = -0.6;
  mk(ball('apouchflap', 0.09, 8), S.leather, hips, V(DW ? 0.227 : 0.18, 0.04, DW ? 0.115 : 0.085)).scaling.set(1, 0.3, 0.65);
  const legs = {}, bs = F ? 0.88 : DW ? 1.1 : 1;    // her boots are smaller
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const hip = node('ahip' + side, hips, V(sx * GE.hx, -0.06, 0));
    const knee = node('aknee' + side, hip, V(0, -0.43 * LK, 0));
    // the foot rolls at the ankle: heel and toe, a sole under it
    const ankle = node('aankle' + side, knee, V(0, -0.405 * LK, 0)); ankle.scaling.setAll(bs);
    const toe = node('atoe' + side, ankle, V(0, -0.045, 0.1));
    const FT = [[-0.058, 0.046, 0.044, -0.012], [-0.048, 0.07, 0.066, -0.016], [0.0, 0.078, 0.066, -0.022], [0.06, 0.086, 0.054, -0.03], [0.11, 0.088, 0.044, -0.036], [0.15, 0.077, 0.036, -0.04], [0.175, 0.056, 0.028, -0.043], [0.19, 0.03, 0.018, -0.045]];
    mk(loft(scene, 'afoot', FT.map(([t, w, h, cy]) => ({ t, c: [0, cy], pts: sqr(w, h, 0.6) }))), S.leather, ankle).metadata = { soft: 'foot' + side };
    mk(loft(scene, 'asole', FT.map(([t, w]) => ({ t: t * 1.02, c: [0, -0.052], pts: sqr(w + 0.008, 0.016, 0.4) }))), S.sole, ankle).metadata = { soft: 'foot' + side };
    legs[side] = { hip, knee, ankle, toe };
  }
  // the skirt: a ring of cloth from the hips, flaring to the hem with folds; rebuilt each frame (drawSkirt) so the
  // legs push it forward and back, it parts and lifts a little as they stride, and its hem lags behind turns
  const SK = F ? { len: 0.46, r0: 0.18, r1: 0.232, top: 0.07 } : DW ? { len: 0.27, r0: 0.232, r1: 0.275, top: 0.07 } : { len: 0.36, r0: 0.188, r1: 0.22, top: 0.07 };
  const AM = armourMats(scene), skirt = grid('askirt', wears.body === 'mail' ? AM.mail : wears.body === 'ember' ? AM.ember : wears.body === 'leather' ? AM.hide : tunic, hips, 13, 45, F ? 1.5 : 1.3, SK.len);
  const skBase = [], skShade = [];
  for (let r = 0; r < skirt.rows; r++) {
    const t = r / (skirt.rows - 1), y = SK.top - SK.len * t, rad = SK.r0 + (SK.r1 - SK.r0) * Math.pow(t, 1.3);
    for (let c = 0; c < skirt.cols; c++) {
      const a = Math.PI + (c / (skirt.cols - 1)) * Math.PI * 2, fold = 1 + Math.pow(t, 0.7) * (F ? 1.35 : 1.1) * (0.07 * Math.sin(a * 9 + 0.6 * Math.sin(a * 2)) + 0.03 * Math.sin(a * 5 + 1));
      skShade.push(fold - 1);
      skBase.push([Math.sin(a) * rad * fold, y, Math.cos(a) * rad * fold * 0.86 + (DW ? 0.02 : 0)]);
    }
  }
  { const one = skShade.flatMap((f, i) => { const g = (0.84 + 0.22 * smooth(-0.09, 0.09, f)) * (1 - 0.35 * smooth(0.9, 1, Math.floor(i / skirt.cols) / (skirt.rows - 1))); return [g, g, g, 1]; }); skirt.m.setVerticesData('color', [...one, ...one]); }
  // the cloth goes with the legs like skin does, each side with its own: over a lifted thigh it lies on top of it, and
  // the side a leg moves away from follows less, so it hangs. sway: the hem's lag behind a turn; xl, xr: a little more room to the sides
  const turnBy = (q, x, y, z, o) => { const a = 2 * (q.y * z - q.z * y), b = 2 * (q.z * x - q.x * z), c = 2 * (q.x * y - q.y * x); o[0] = x + q.w * a + q.y * c - q.z * b; o[1] = y + q.w * b + q.z * a - q.x * c; o[2] = z + q.w * c + q.x * b - q.y * a; return o; };
  const skW = skBase.map(([x, y, z]) => { const s = smooth(-0.1, 0.1, x), f = smooth(-0.15, 0.02, z), v = smooth(0.06, -0.2 + 0.09 * f, y); return [v * (1 - s), v * s, f, smooth(0.07, -0.4, y)]; });
  const drawSkirt = (qL, qR, sway = 0) => {
    const { pos, cols, rows } = skirt, n = rows * cols, hx = GE.hx, L = [0, 0, 0], R = [0, 0, 0], pl = pitchOf(qL), pr = pitchOf(qR);
    // (pitch below 0: the thigh is up in front) how much the front and the back follow
    const fr = p => 1 - 0.45 * smooth(0.05, 0.5, p), bk = p => 1 - 0.5 * smooth(-0.1, -0.7, p), fl = fr(pl), bl = bk(pl), f2 = fr(pr), b2 = bk(pr);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = skBase[i], [wl, wr, f, t] = skW[i], kl = wl * (bl + (fl - bl) * f), kr = wr * (b2 + (f2 - b2) * f);
      turnBy(qL, x + hx, y + 0.06, z, L); turnBy(qR, x - hx, y + 0.06, z, R);
      let X = x + (L[0] - hx - x) * kl + (R[0] + hx - x) * kr, Y = y + (L[1] - 0.06 - y) * kl + (R[1] - 0.06 - y) * kr, Z = z + (L[2] - z) * kl + (R[2] - z) * kr;
      { const o = Math.max(0, -Math.sin(pl)) * kl + Math.max(0, -Math.sin(pr)) * kr; Y += 0.04 * o * f; Z += 0.035 * o * f; }      // room for the thigh under it
      const sw = sway * t * t, cs = Math.cos(sw), sn = Math.sin(sw), k = i * 3;
      pos[k] = pos[n * 3 + k] = X * cs + Z * sn; pos[k + 1] = pos[n * 3 + k + 1] = Y; pos[k + 2] = pos[n * 3 + k + 2] = -X * sn + Z * cs;
    }
    skirt.update();
  };
  drawSkirt(new Quaternion(), new Quaternion());

  // ---- the body itself, from the neck to the wrists and the soles (hero-body.js): his in a tunic, a laced jerkin, trousers
  // and boots; hers in a dress with a scooped neckline and a laced bodice. The tunic and the dress are in their own colour
  const tunicP = tunic.clone('tunicP' + id + (self ? 's' : '')); tunicP.diffuseTexture = heroTex(scene, look); tunicP.bumpTexture = null; tunicP.diffuseColor = tunic.diffuseColor.scale(1.15);
  const heroSkin = ['tint', 'rest'].map(k => { const m = mk(heroMesh(scene, look, k), k === 'tint' ? tunicP : heroMat(scene, look), body); m.metadata = { soft: 'hero' }; return m; });
  const torso = node('atorso', hips, V(0, 0.08, 0));
  const chestN = node('achest', torso, V(0, 0.24, 0)), up = node('aup', chestN, V(0, -0.24, 0));   // the upper spine; up: the torso's frame, carried by it
  const bodyProf = F ? profile([[0, 0.104], [0.1, 0.158], [0.28, 0.166], [0.45, 0.142], [0.7, 0.122], [1, 0.17]])
    : profile([[0, 0.09], [0.1, 0.195], [0.3, 0.205], [0.75, 0.165], [1, 0.172]]);
  // shapes in the torso's frame (Y is height in it): the chest, her bust, and the neckline (k 1 inside it)
  const chest = (x, Y, z) => {
    const ax = Math.abs(x), front = smooth(-0.02, 0.06, z);
    if (F) return (0.046 * bump(ax, Y, z, 0.064, 0.38, 0.16, 0.08) + 0.012 * bump(ax, Y, z, 0.03, 0.4, 0.16, 0.05)) * front;
    return 0.012 * bump(ax, Y, z, 0.075, 0.39, 0.17, 0.09) * front;
  };
  // her neckline: a U round the front, dipping to just above the bust, level round the back of the neck
  // (an edge height for each angle round the body, 0 at the front)
  const neckEdge = ph => 0.43 + 0.125 * Math.min(1, (Math.abs(ph) / 1.2) ** 2);
  const neckline = (x, Y, z) => {
    if (!F) return 0;
    const e = neckEdge(Math.atan2(x, z));
    return smooth(e - 0.005, e + 0.005, Y);
  };
  if (F) {
    // a linen edging along the neckline (hides where the dress meets the skin)
    const onBody = (ph, Y, R, out) => {
      const x = R * Math.sin(ph), zl = R * Math.cos(ph);
      return V(x * (1 + out / R), Y, (zl + chest(x, Y, zl) + out * Math.cos(ph)) * 0.66);
    };
    const loop = (f, n = 72) => { const pts = []; for (let i = 0; i <= n; i++) pts.push(f(-Math.PI + (i / n) * 2 * Math.PI)); return pts; };
    mk(tube(scene, 'aneckhem', loop(ph => { const Y = neckEdge(ph); return onBody(ph, Y, bodyProf((0.56 - Y) / 0.56), 0.003); }), 0.0062, 8), S.linen, torso);
    // the cloak's two clasps and the chain between them
    for (const sx of [-1, 1]) mk(ball('aclasp', 0.026, 8), S.brass, torso, V(sx * 0.082, 0.572, 0.083)).scaling.z = 0.6;
    mk(tube(scene, 'achain2', curve(V(-0.082, 0.576, 0.088), V(0, 0.53, 0.135), V(0.082, 0.576, 0.088), 12), 0.0028, 5), S.brass, torso);
    // her hood lies folded down behind the neck
    drape('ahooddown', cloth, torso, 11, 33, (v, u) => {
      const p = (u * 2 - 1) * 2.15, back = Math.cos(p * 0.73), q = v * Math.PI * 2, rr = 0.011 + 0.03 * Math.max(0, back), sag = Math.max(0, back) ** 2;
      const x = Math.sin(p) * (0.094 + 0.02 * back), z = -Math.cos(p) * (0.082 + 0.03 * back) - 0.008, cr = Math.cos(q), sr = Math.sin(q);
      const out = rr * cr * (1 + 0.12 * Math.sin(p * 9)), dn = sr < 0 ? 1 + 1.5 * sag : 0.85;
      return [x + Math.sin(p) * out, 0.607 + 0.028 * back + sr * rr * dn, z - Math.cos(p) * out]; }).metadata = { soft: 'mantle' };
  } else {
    // the strap of the quiver: over the left shoulder, across the chest to the right hip, lying on the jerkin
    { let f1 = null; const known = strapZ[look] ||= new Map(), bare = (x, y) => { const k = x.toFixed(5) + y.toFixed(5); if (!known.has(k)) { f1 ||= heroSkin.map(surfaceZ); known.set(k, Math.max(0.05, f1[0](x, y + 1.01 - DY), f1[1](x, y + 1.01 - DY))); } return known.get(k); }, f = (x, y) => bare(x, y) + ({ plate: 0.026, leather: 0.013, mail: 0.012, ember: 0.012 }[wears.body] || 0), pts = [];
      for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push([0.125 - 0.255 * t, 0.09 + 0.445 * t]); }
      const m = drape('astrap', S.dleather, torso, 5, 17, (v, u) => { const i = Math.min(15, Math.floor(u * 16)), k = u * 16 - i, A = pts[i], B = pts[i + 1], w = (v - 0.5) * 0.04, x = A[0] + (B[0] - A[0]) * k + w * 0.87, y = A[1] + (B[1] - A[1]) * k + w * 0.5; return [x, y, f(x, y) + 0.003 + 0.004 * Math.sin(v * Math.PI)]; }); m.metadata = null; }
    // the cloth of the hood bunched round the neck
    for (const [ry, rr, dy, sq] of DW ? [[0.125, 0.034, -0.02, 1], [0.112, 0.026, 0.014, 1.2]] : [[0.092, 0.022, 0.0, 1], [0.081, 0.018, 0.026, 1.2]]) drape('acollar', cloth, torso, 9, 33, (v, u) => {
      const a = u * Math.PI * 2, q = v * Math.PI * 2, r2 = rr * (1 + 0.18 * Math.sin(a * 5 + dy * 90) + 0.1 * Math.sin(a * 9)), R = ry + Math.cos(q) * r2;
      return [Math.sin(a) * R, 0.628 + dy - 0.022 * Math.cos(a) + Math.sin(q) * r2 * sq, Math.cos(a) * R * 0.95 - 0.004]; }).metadata = { soft: 'mantle' };
    if (DW) for (const x of [-0.115, 0.115]) mk(ball('aclasp', 0.05, 8), S.brass, torso, V(x, 0.545, 0.125)).scaling.z = 0.5; else mk(ball('aclasp', 0.04, 8), S.brass, torso, V(0, 0.588, 0.112)).scaling.z = 0.5;
  }
  // cloak: one piece of cloth from the neck over the shoulders to the calves, open in front (its edges run from the
  // clasps back past the arms). The part on the shoulders stays on them; below that it hangs from the cape node and is
  // bent along its length by three hinges (cape, capeSegs), so it swings and trails; and it lies over the arms wherever
  // they go (drawCloak, each frame, in the upper spine's frame).
  const cw = F ? 0.84 : DW ? 1.12 : 1, HANG = F ? 0.5 : 0.49;           // hers is narrower; below HANG it swings
  const cape = node('acape', up, V(0, HANG, GE.back));
  const capeSegs = [cape, node('acapeseg', cape), node('acapeseg', cape)];
  const CL = { len: F ? 1.16 : DW ? 0.93 : 1.2, rows: 21, cols: 33 };
  const cloak = (() => {
    const n = CL.rows * CL.cols, idx = [], uv = [], col2 = [], rest = [], lift = F ? 0.024 : 0.02;
    // down the cloth (metres): half-width, depth, height; and how far round from the back its edges reach
    const SH = [[0, 0.084, 0.08, 0.632], [0.06, 0.14, 0.108, 0.612], [0.13, 0.21, 0.135, 0.575], [0.2, 0.272, 0.156, 0.52], [0.28, 0.3, 0.17, 0.445], [0.45, 0.307, 0.185, 0.28], [0.8, 0.322, 0.235, -0.07], [1.2, 0.35, 0.275, -0.47]];
    const ED = [[0, 2.35], [0.1, 2.28], [0.18, 2.12], [0.28, 1.86], [0.42, 1.62], [0.7, 1.5], [1.2, 1.42]];
    for (let r = 0; r < CL.rows; r++) {
      const q = r / (CL.rows - 1), sv = CL.len * (0.62 * q + 0.38 * q * q), t = sv / CL.len, g = 1 - 0.45 * smooth(0.88, 1, t);      // closer rows on the shoulders
      const W = keys(SH, sv, 1) * cw + 0.022 * smooth(0.06, 0.16, sv), D = keys(SH, sv, 2) * (F ? 0.96 : DW ? 1.3 : 1) + (F ? 0.05 * smooth(0.35, 0.8, t) : 0), Y = keys(SH, sv, 3) + lift, E = keys(ED, sv, 1);
      for (let c = 0; c < CL.cols; c++) {
        const e = c / (CL.cols - 1) * 2 - 1, ph = e * E, ae = Math.abs(e);
        // folds: fine ones gathered at the neck fan out over the shoulders and deepen to the hem; the edges hang quieter
        const fall = smooth(0.07, 0.62, t), fz = (fall * (0.032 * Math.sin(e * 11.5 + 0.8 * Math.sin(t * 2.5 + id)) + 0.014 * Math.sin(e * 19 + 1.3)) + 0.0035 * Math.sin(e * 21 + 2) * smooth(0, 0.04, t) * (1 - fall)) * (1 - 0.4 * ae * ae);
        const sag = 0.02 * Math.exp(-(((sv - 0.13) / 0.07) ** 2)) * Math.cos(ph * 2);            // dips between the shoulder blades
        const x = (W + fz) * Math.sin(ph), z = -(D + fz) * Math.cos(ph) - 0.012, y = Y - sag - 0.016 * ae * smooth(0.2, 0, t) - 0.02 * fall * Math.sin(e * 11.5) * t;
        rest.push([x, y, z, Math.max(0, HANG - y)]);
        const sh = g * (0.8 + 0.2 * smooth(-0.03, 0.022, fz) + 0.2 * smooth(0, 0.035, fz)) * (1 - 0.3 * smooth(0.05, 0, sv));      // the deep of a fold is darker, its ridge lighter
        uv.push(e * E * 0.27 * PER_M, sv * PER_M); col2.push(sh, sh * 0.985, sh * (0.94 + 0.04 * g), 1);
        if (r && c) { const i = (r - 1) * CL.cols + c - 1; idx.push(i, i + 1, i + CL.cols, i + 1, i + CL.cols + 1, i + CL.cols); }
      }
    }
    const m = new Mesh('acloak', scene), vd = new VertexData(); vd.positions = new Float32Array(n * 3); vd.normals = new Float32Array(n * 3); vd.indices = idx; vd.uvs = uv; vd.colors = col2;
    vd.applyToMesh(m, true); m.metadata = { keep: true }; m.alwaysSelectAsActiveMesh = true; mk(m, cloth, up);
    return { m, idx, rest, pos: vd.positions, nrm: vd.normals };
  })();
  const drawCloak = (limbs = null) => {
    // how far it has swung, h metres below the shoulders: a table of the back's line and its angles
    const N = 24, HL = CL.len, d = HL / N, seg = HL / 3, T = [], rx = capeSegs.map(n => n.rotation.x), rz = capeSegs.map(n => n.rotation.z);
    const ang = (A, h) => A[0] * smooth(-0.02, 0.12, h) + A[1] * smooth(seg * 0.5, seg * 1.5, h) + A[2] * smooth(seg * 1.5, seg * 2.5, h);
    let x = 0, y = 0, z = 0;
    for (let i = 0; i <= N; i++) {
      const h = i * d, th = ang(rx, h + d / 2), ps = ang(rz, h + d / 2), t0 = ang(rx, h);
      T.push([x, y, z, Math.cos(t0), Math.sin(t0)]);
      x += Math.sin(ps) * d; y -= Math.cos(th) * Math.cos(ps) * d; z -= Math.sin(th) * Math.cos(ps) * d;
    }
    const { pos, nrm, rest } = cloak, z0 = cape.position.z, n = rest.length;
    for (let i = 0; i < n; i++) {
      const q = rest[i], h = q[3], k = i * 3;
      let X = q[0], Y = q[1], Z = q[2];
      if (h > 0) {
        const f = Math.min(N - 0.001, h / d), j = Math.floor(f), u = f - j, A = T[j], B = T[j + 1], cs = A[3] + (B[3] - A[3]) * u, sn = A[4] + (B[4] - A[4]) * u, o = q[2] - z0;
        X += A[0] + (B[0] - A[0]) * u; Y = HANG + A[1] + (B[1] - A[1]) * u + o * sn; Z = z0 + A[2] + (B[2] - A[2]) * u + o * cs;
      }
      if (limbs) {
        // the arms push it out: a point inside one is moved away from the body until it lies on top
        const l = Math.hypot(q[0], q[2]) || 1, up2 = smooth(0.42, 0.56, q[1]) * 0.9; let nx = q[0] / l * (1 - up2), ny = up2, nz = q[2] / l * (1 - up2); const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
        for (const [a0, a1, r] of limbs) {
          if ((a0.x > 0) !== (X > 0) && Math.abs(X) > 0.06 || Y > Math.max(a0.y, a1.y) + r || Y < Math.min(a0.y, a1.y) - r) continue;
          const dx = a1.x - a0.x, dy = a1.y - a0.y, dz = a1.z - a0.z, u = Math.max(0, Math.min(1, ((X - a0.x) * dx + (Y - a0.y) * dy + (Z - a0.z) * dz) / (dx * dx + dy * dy + dz * dz)));
          const cx = X - a0.x - dx * u, cy = Y - a0.y - dy * u, cz = Z - a0.z - dz * u, bq = cx * nx + cy * ny + cz * nz, D = bq * bq - (cx * cx + cy * cy + cz * cz - r * r);
          if (D > 0) { const o = Math.sqrt(D) - bq; if (o > 0 && o < 0.3) { X += nx * o; Y += ny * o; Z += nz * o; } }
        }
      }
      pos[k] = X; pos[k + 1] = Y; pos[k + 2] = Z;
    }
    // one smoothing pass where arms push, so they show as a soft shape under the cloth
    if (limbs) { const C = CL.cols; for (let r = 1; r < CL.rows - 1; r++) for (let c = 1; c < C - 1; c++) { const k = (r * C + c) * 3; for (let j = 0; j < 3; j++) pos[k + j] = pos[k + j] * 0.6 + (pos[k + j - 3] + pos[k + j + 3] + pos[k + j - C * 3] + pos[k + j + C * 3]) * 0.1; } }
    VertexData.ComputeNormals(pos, cloak.idx, nrm);
    cloak.m.updateVerticesData('position', pos); cloak.m.updateVerticesData('normal', nrm);
  };
  drawCloak();
  // where the arms are, in the upper spine's frame
  const armLines = () => {
    for (const n of [root, body, hips, torso, chestN, up, arms.L.clav, arms.L.mount, arms.L.sh, arms.L.el, arms.R.clav, arms.R.mount, arms.R.sh, arms.R.el]) n.computeWorldMatrix(true);
    const im = up.getWorldMatrix().clone().invert(), at = (p, n) => Vector3.TransformCoordinates(Vector3.TransformCoordinates(p, n.getWorldMatrix()), im), O = Vector3.Zero(), out = [];
    for (const A of [arms.L, arms.R]) { const s0 = at(O, A.sh), e0 = at(O, A.el), h0 = at(V(0, -0.27, 0), A.el); const more = wears.body === 'plate' ? 0.022 : wears.body ? 0.01 : 0; out.push([s0, e0, (F ? 0.084 : DW ? 0.128 : 0.108) + more], [e0, h0, (F ? 0.066 : DW ? 0.092 : 0.078) + more * 0.7]); }
    return out;
  };

  // quiver of bolts on the back
  const load = node('aload', up, V(0, 0.56, GE.back));
  const quiver = node('aquiver', load, V(0.09, -0.22, -0.075)); quiver.rotation.z = -0.35;   // hung over the cloak (not inside it), moving with it
  mk(lathe(scene, 'aquivc', 0.42, t => 0.045 - 0.006 * t, { tess: 10, round: 0.1 }), S.leather, quiver);
  mk(torus('aqband', 0.095, 0.012, 10), S.brass, quiver, V(0, 0.18, 0));
  for (let i = 0; i < 5; i++) mk(box('afletch', 0.02, 0.07, 0.004), S.linen, quiver, V(-0.02 + (i % 3) * 0.02, 0.25, -0.015 + (i >> 1) * 0.02), V(0, i * 0.7, 0));

  // ---- head: a sculpted face, eyes, ears, hair (and a beard), all inside a deep hood
  const neck = node('aneck', up, V(0, 0.62, 0.01));
  const head = node('ahead', neck, V(0, F ? 0.13 : 0.14, 0));
  // the face, neck, eyes, brows, lashes and hair (heads.js), in the torso's frame; the eyes turn and the lids close
  const HM = headMats(scene, look), HD = HEADS[look], eyes = {};
  for (const side of ['L', 'R']) {
    const [ex, ey, ez] = HD['eye' + side], at = V(ex, ey - (F ? 0.75 : 0.76), ez - 0.01);
    eyes[side] = { eye: node('aeye' + side, head, at), lid: node('alid' + side, head, at) };
  }
  const headPart = (k, mat) => { const m = mk(headMesh(scene, look, k), mat, torso); m.metadata = { soft: 'head-' + k }; return m; };
  const headSkin = headPart('skin', HM.skin); headPart('eyes', HM.eyes); const headHair = headPart('hair', HM.hair), bareHead = !wears.head || wears.head === 'shadow', hoodM = wears.head === 'shadow' ? AM.dark : cloth;
  if (!bareHead) helmetOn({ scene, look: wears.head, who: look, head, torso, skin: headSkin, hair: headHair, mk, drape, AM });
  // his hood: arches of cloth from the face back over the head, closing behind; straight down past the ears to the
  // shoulders, a sagging point behind, a leather edge round the face (hers lies on her back)
  if (DW && !wears.head) {
    const iron = ironMat(S, scene);
    // his helmet: an iron cap in bands of brass, a bar down the nose, plates over the cheeks, rings of mail down the neck
    const hz = 0.024, RX = 0.139, RZ = 0.163, y0 = 0.088, H = 0.142, dome = t => Math.max(0.004, Math.sqrt(1 - (1 - t) ** 2.3)), on = (a, t, o = 1) => { const y = y0 + H * (1 - t), r = dome(t) * o; return V(Math.sin(a) * RX * r, y + (o - 1) * H * (1 - t), hz + Math.cos(a) * RZ * r); };
    const cap = mk(lathe(scene, 'ahelm', H, t => dome(t) * RX, { tess: 28, steps: 14, round: 0.01 }), iron, head, V(0, y0 + H / 2, hz)); cap.scaling.z = RZ / RX;
    const rim = []; for (let i = 0; i <= 32; i++) rim.push(on(i / 32 * Math.PI * 2, 1, 1.015)); mk(tube(scene, 'ahelmrim', rim, 0.0125, 8), S.brass, head);
    for (const a of [0, Math.PI / 2]) { const band = []; for (let i = 0; i <= 24; i++) { const u = i / 12 - 1; band.push(on(a + (u > 0 ? 0 : Math.PI), Math.max(0.001, Math.abs(u)), 1.012)); } mk(tube(scene, 'ahelmband', band, 0.0095, 6), S.brass, head); }
    mk(ball('ahelmtop', 0.04, 8), S.brass, head, V(0, y0 + H + 0.008, hz)).scaling.y = 1.3;
    for (let i = 0; i < 12; i++) mk(ball('arivet', 0.013, 5), iron, head, on((i + 0.5) / 12 * Math.PI * 2, 0.86, 1.02));
    mk(tube(scene, 'anasal', curve(V(0, y0 + 0.012, hz + RZ + 0.004), V(0, 0.055, hz + RZ + 0.016), V(0, 0.022, hz + RZ + 0.03), 8), t => 0.0105 + 0.004 * t, 7), iron, head).scaling.x = 1.25;
    for (const s of [-1, 1]) { const q = drape('acheek', iron, head, 7, 7, (v, u) => { const a = s * (1.02 + 0.62 * u) , k = 1 - 0.32 * v * v; return [Math.sin(a) * (RX + 0.004 + 0.008 * Math.sin(v * 3)), y0 - 0.125 * v * (1 - 0.35 * Math.abs(u - 0.4)), hz + Math.cos(a) * (RZ + 0.004) * k]; }); q.material = steel2(S, scene); }
    drape('amail', mailMat(S, scene), head, 9, 29, (v, u) => { const a = Math.PI + (u * 2 - 1) * 1.62, o = 1.0 + 0.16 * v + 0.05 * v * Math.sin(a * 11); return [Math.sin(a) * RX * o, y0 - 0.01 - 0.19 * v, hz + Math.cos(a) * RZ * o]; }).metadata = { soft: 'hood' };
  } else if (wears.head === 'shadow' || !F && !wears.head) {
    const wide = DW ? 1.2 : 1, arch = (k, p) => {
      const b = Math.max(0, (k - 0.42) / 0.58) * Math.PI / 2, s = (1 + 0.05 * Math.min(1, k / 0.42)) * Math.max(0, Math.cos(b)) ** 0.75, z = k < 0.42 ? 0.088 - 0.118 * (k / 0.42) : -0.03 - 0.108 * Math.sin(b);
      const q = Math.abs(p), sg = Math.sign(p) || 1, W = 0.121 * s, yc = 0.035, H = 0.128;
      let x, y, zz = z;
      if (q < 0.6) { const al = q / 0.6 * Math.PI / 2; x = W * Math.sin(al) ** 0.9; y = yc + H * (0.12 + 0.88 * s ** 0.8) * Math.cos(al) ** 0.85; }
      else { const d = (q - 0.6) / 0.4; y = yc - 0.185 * d; x = W * (1 - 0.1 * d * (1 - k) + 0.17 * d * k); zz = z - 0.03 * d * d * (1 - k) + 0.012 * d * k; }
      const tip = Math.exp(-(((k - 1) / 0.3) ** 2)) * Math.exp(-((q / 0.4) ** 2)), wr = 0.004 * Math.sin(k * 17 + q * 5) * smooth(0.55, 1, q) + 0.003 * Math.sin(k * 9 - q * 7);
      return [sg * (x + wr * Math.min(1, s * 3)) * wide, y + wr * (1 - k) - 0.028 * k * k * (1 - q) + (DW ? 0.075 * (1 - q) : 0), (zz - 0.006 * tip) * wide + (DW ? 0.02 : 0)];
    };
    drape('ahood', hoodM, head, 15, 33, (v, u) => arch(v, u * 2 - 1)).metadata = { soft: 'hood' };
    { const m = head.getChildren().find(c => c.name === 'ahood'), n = m.getVerticesData('normal'); for (let i = 14 * 33; i < 15 * 33; i++) { const l = Math.hypot(n[i * 3 + 1], n[i * 3 + 2]) || 1; n[i * 3] = 0; n[i * 3 + 1] /= l; n[i * 3 + 2] /= l; } m.setVerticesData('normal', n); }      // no crease where the two sides meet
    const rim = []; for (let i = 0; i <= 32; i++) { const q = arch(0, i / 16 - 1); rim.push(V(q[0], q[1], q[2])); }
    mk(tube(scene, 'ahoodrim', rim, 0.0065, 7), wears.head === 'shadow' ? AM.silver : cloth, head).metadata = { soft: 'hood' };
  }
  if (DW) {
    // rings of brass on his plaits (heads.js has the beard)
    for (const s of [-1, 1]) for (const [x, y, z] of [[0.0565, 0.325, 0.270]]) { const r = mk(torus('abead', 0.044, 0.012, 12), S.brass, torso, V(s * x, y, z)); r.scaling.y = 1.8; r.metadata = { soft: 'head-ring' }; }
  }

  // ---- arms: leather pauldrons, sleeves, bracers and gloved hands that close round a grip
  const arms = {};
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const clav = node('aclav' + side, up, V(sx * 0.05, 0.5, 0)), mount = node('amount' + side, clav, V(sx * (GE.sh - 0.05), 0.02, 0));
    const sh = node('ashoulder' + side, mount, V(0, 0, 0));
    const el = node('aelbow' + side, sh, V(0, -0.28, 0));
    // a gloved fist closed round a grip that runs out of the palm side (+z), thumb that way: what the hand holds
    // is put on that grip (grip, below), the wrist at the end of the bracer
    const hs = F ? 0.8 : DW ? 1.02 : 0.86, grip = V(-sx * 0.035 * hs, -0.225 - 0.078 * hs, 0);
    from('fist' + look + side, (sc, add, n) => buildFist(sc, add, n, { at: grip, axis: V(0, 0, 1), toElbow: V(0, 1, 0), right: sx > 0, r: 0.019, s: hs }), el);
    arms[side] = { clav, mount, sh, el, grip };
  }
  const { sh: shL, el: elL, grip: gripL } = arms.L, { sh: shR, el: elR, grip: gripR } = arms.R;

  // left hand: torch (crossbow out) or shield (sword out)
  const torch = node('atorch', elL, gripL); torch.rotation.x = Math.PI / 2 - 0.25;
  const flameY = from('torch', (sc, add, n) => buildTorch(sc, add, n, { bottom: -0.09, head: 0.4 }), torch);
  const flameAt = MeshBuilder.CreateBox('aflame', { size: 0.01 }, scene); flameAt.parent = torch; flameAt.position.y = flameY; flameAt.isVisible = false; flameAt.isPickable = false;
  const flame = makeFlame(scene, flameAt, 0.8);
  // shield: strapped on the forearm and held by a grip, the arm lying along its back (enarmes), so the face points
  // away from the arm and nothing of the arm passes through it. In the forearm's frame the arm runs down -y; the
  // shield's face points to -x (outward, then forward once the arm is carried across the body).
  const shield = node('ashield', elL, V(-0.097, -0.15, 0)); shield.rotation.z = Math.PI / 2;
  const shieldG = node('ashieldg', shield); shieldG.rotation.x = -Math.PI / 2;        // the gear's face (+z) to the shield's +y
  from('shield', (sc, add, n) => buildShield(sc, add, n, { R: 0.275, grip: false }), shieldG);
  // on the back: the grip the fist closes on, and the strap round the forearm below the elbow
  mk(cyl('ashgrip', 0.11, 0.028, 0.028, 10), GM.leather, elL, gripL, V(Math.PI / 2, 0, 0));
  const strap = mk(torus('ashstrap2', F ? 0.088 : DW ? 0.128 : 0.108, 0.01, 14), S.dleather, elL, V(-0.01, -0.06, 0)); strap.position.x = 0;

  // right hand: crossbow (along the arm, so it aims where the arm points) or sword
  // the gear's frame (forward +z, up +y) turned onto the forearm's (forward down the arm, -y; up out of the palm, +z),
  // its pistol grip in the fist
  const bow = node('abow', elR, gripR);
  const bowG = node('abowg', bow, V(0, XBOW.grip.z, -XBOW.grip.y)); bowG.rotation.x = Math.PI / 2;
  from('crossbow', buildCrossbow, bowG);
  // the string drawn back in a V from the prod's tips to the nut, and a bolt lying in the groove ahead of it
  // (kept apart from the merged model: they come and go as the crossbow is reloaded)
  const keepM = m => { m.metadata = { ...(m.metadata || {}), keep: true }; return m; };
  const T = XBOW.tip, N = XBOW.nut;
  const xbV = [-1, 1].map(sx => keepM(mk(tube(scene, 'astring', [V(sx * T.x, T.y, T.z), V(0, N.y, N.drawn)], 0.003, 4), GM.cord, bowG)));
  const xbLoose = keepM(mk(tube(scene, 'astring2', [V(-T.x, T.y, T.z), V(T.x, T.y, T.z)], 0.003, 4), GM.cord, bowG)); xbLoose.setEnabled(false);
  const abolt = buildBolt(scene, (m, k, p) => keepM(gadd(m, k, p)), bowG);
  abolt.rotation.x = Math.PI / 2; abolt.position.copyFrom(XBOW.seat);
  // the sword: its grip in the fist, the blade out of the palm side
  const sword = node('asword', elR, gripR); sword.rotation.x = Math.PI / 2; sword.scaling.setAll(0.95);
  from('sword', buildSword, sword);
  // carried weapons: the sword in its scabbard at the left hip, the crossbow across the back
  const sheath = node('asheath', hips, V(DW ? -0.255 : -0.2, 0.02, 0.02)); sheath.rotation.set(0.35, 0, 0.2);
  const hilt = node('ahilt', sheath, V(0, 0.09 * 0.95, 0)); hilt.rotation.z = Math.PI; hilt.scaling.setAll(0.95);
  from('hilt', (sc, add, n) => buildSword(sc, add, n, { blade: false }), hilt);
  from('scabbard', buildScabbard, node('ascab', sheath, V(0, -0.1, 0)));
  const slung = node('aslung', load, V(-0.05, -0.2, -0.062)); slung.rotation.set(0, 0, 2.3);   // slung over the cloak, so it never cuts through it
  const slungG = node('aslungg', slung); slungG.rotation.set(Math.PI / 2, Math.PI, 0);   // lying flat on the back, its top outwards
  from('crossbow', buildCrossbow, slungG);
  mk(tube(scene, 'astring3', [V(-T.x, T.y, T.z), V(T.x, T.y, T.z)], 0.003, 4), GM.cord, slungG);
  // the other hand weapons, gripped as the sword is; the spear and the greatsword also have a place for the left hand
  const wpn = { 1: sword }, second = {};
  for (const [w, name, build, left] of [[2, 'axe', buildAxe], [3, 'mace', buildMace], [4, 'spear', buildSpear, SPEAR_LEFT], [5, 'great', buildGreatsword, GREAT_LEFT], [6, 'dagger', buildDagger]]) {
    const n = wpn[w] = node('a' + name, elR, gripR); n.rotation.x = Math.PI / 2; n.scaling.setAll(0.95); from(name, build, n);
    if (left) second[w] = node('a' + name + 'left', n, V(0, left, 0));
  }
  // the longbow, in the left hand, its string behind
  const lbow = node('alongbow', elL, gripL); lbow.rotation.x = Math.PI / 2; lbow.scaling.setAll(0.95);
  from('longbow', buildLongbow, lbow);
  for (const q of [-1, 1]) mk(tube(scene, 'astring4', [V(0, q * LBOW.tip.y, LBOW.tip.z), V(0, 0, LBOW.rest)], 0.003, 4), GM.cord, lbow);

  // hit zones for deathmatch: invisible boxes on the joints (the same zones as the undead), off unless enabled
  const hitboxes = [];
  const hb = (zone, parent, size, pos) => {
    const m = MeshBuilder.CreateBox('ahb' + zone, { width: size[0], height: size[1], depth: size[2] }, scene);
    m.parent = parent; m.position.copyFrom(pos); m.isVisible = false;
    m.metadata = { pick: 'player', zone, pid: id };
    m.setEnabled(false); hitboxes.push(m); return m;
  };
  hb('head', head, [0.27, 0.3, 0.3], V(0, 0.1, 0.01));
  hb('torso', torso, [DW ? 0.52 : 0.44, 0.64, DW ? 0.38 : 0.3], V(0, 0.3, 0));
  hb('torso', hips, [0.4, 0.26, 0.28], V(0, -0.03, 0));
  for (const [side, A] of [['L', arms.L], ['R', arms.R]]) {
    hb('arm' + side, A.sh, [0.14, 0.3, 0.14], V(0, -0.14, 0));
    hb('arm' + side, A.el, [0.13, 0.32, 0.13], V(0, -0.15, 0));
    hb('leg' + side, legs[side].hip, [0.16, 0.44 * LK, 0.16], V(0, -0.21 * LK, 0));
    hb('leg' + side, legs[side].knee, [0.14, 0.48 * LK, 0.15], V(0, -0.22 * LK, 0.01));
  }

  // the skin: how each vertex shares itself between the bones (x, y, z in the resting body)
  const J = [body, hips, torso, chestN, up, neck, head, arms.L.clav, arms.L.mount, shL, elL, arms.R.clav, arms.R.mount, shR, elR,
    legs.L.hip, legs.L.knee, legs.L.ankle, legs.L.toe, legs.R.hip, legs.R.knee, legs.R.ankle, legs.R.toe, eyes.L.eye, eyes.L.lid, eyes.R.eye, eyes.R.lid];
  const bs1 = F ? 0.94 : DW ? GE.size : 1, by1 = F ? 0.96 : DW ? GE.size : 1, spine = Y => {       // the trunk: hips, lower spine, chest (Y in the torso's frame)
    const c = smooth(0.1, 0.38, Y), h = smooth(0.1, -0.06, Y); return [[hips, h], [torso, (1 - h) * (1 - c)], [chestN, (1 - h) * c]]; };
  const lidOf = { ring: null, skin: headData[look + 'skin'].w, hair: headData[look + 'hair'].w };
  const HJ = { hips, torso, chest: chestN, neck, head, jaw: head }; for (const s of 'LR') Object.assign(HJ, { ['clav' + s]: arms[s].clav, ['arm' + s]: arms[s].sh, ['fore' + s]: arms[s].el, ['wrist' + s]: arms[s].el, ['hip' + s]: legs[s].hip, ['knee' + s]: legs[s].knee, ['ankle' + s]: legs[s].ankle, ['toe' + s]: legs[s].toe });
  const HB = HERO_BONES.map(b => HJ[b]), heroD = heroOf(look);
  const weigh = (m, own, x0, y0, z0, vi) => {
    if (m.metadata?.soft === 'hero') return [0, 1, 2, 3].map(q => [HB[heroD.bi[vi * 4 + q]], heroD.bw[vi * 4 + q] / 255]);
    const x = x0 / bs1, y = y0 / by1 + DY, z = z0 / bs1, k = m.metadata?.soft, side = k?.slice(-1), Y = y - 1.01;
    if (k?.startsWith('head-')) {
      const E = x < 0 ? eyes.L : eyes.R, part = k.slice(5);
      if (part === 'eyes') return [[E.eye, 1]];
      const h = smooth(0.58, 0.69, Y + 0.7 * z), n = smooth(0.55, 0.64, Y), l = lidOf[part]?.[vi] || 0;
      if (h > 0.999) return l > 0.01 ? [[head, 1 - l], [E.lid, l]] : [[head, 1]];
      const low = (1 - h) * (1 - n); return [[head, h], [neck, (1 - h) * n], ...spine(Y).map(([j, q]) => [j, q * low])];
    }
    if (k === 'hood') { const h = smooth(0.6, 0.73, Y); return [[head, h], [chestN, 1 - h]]; }
    if (k === 'mantle') { const w = spine(Y), A = x < 0 ? arms.L : arms.R, q = smooth(0.12, F ? 0.23 : 0.27, Math.abs(x)) * 0.85, h = smooth(0.6, 0.67, Y) * 0.4;
      return [...w.map(([j, e]) => [j, e * (1 - q) * (1 - h)]), [head, h * (1 - q)], [A.clav, q * 0.4], [A.sh, q * 0.6]]; }
    if (own === torso || own === hips && y > 0.95) {
      const w = spine(Y), r = Math.abs(x), A = x < 0 ? arms.L : arms.R;
      const sh = smooth(0.13, 0.25, r) * smooth(0.36, 0.5, Y) * 0.55;                // the shoulder of the garment goes with the arm
      return sh > 0.01 ? [...w.map(([j, q]) => [j, q * (1 - sh)]), [A.clav, sh * 0.6], [A.sh, sh * 0.4]] : w;
    }
    if (own === neck) { const h = smooth(0.62, 0.74, Y); return [[chestN, 1 - smooth(0.55, 0.63, Y)], [neck, smooth(0.55, 0.63, Y) * (1 - h)], [head, h]]; }
    if (!k) return null;
    const A = arms[side], Lg = legs[side];
    if (k.startsWith('arm')) { const e = smooth(0.055, -0.055, Y - 0.24), c = smooth(0.49, 0.56, Y) * 0.4; return [[A.clav, c], [A.sh, (1 - c) * (1 - e)], [A.el, (1 - c) * e]]; }
    if (k.startsWith('cap')) { const c = 0.45 + 0.35 * smooth(0.5, 0.58, Y); return [[A.clav, c], [A.sh, 1 - c]]; }
    if (k.startsWith('leg')) { const n = smooth(0.07, -0.07, y - 0.44), h = smooth(0.82, 0.92, y) * 0.6; return [[hips, h], [Lg.hip, (1 - h) * (1 - n)], [Lg.knee, (1 - h) * n]]; }
    if (k.startsWith('boot')) { const f = smooth(0.1, 0.03, y) * 0.8; return [[Lg.knee, 1 - f], [Lg.ankle, f]]; }
    if (k.startsWith('foot')) { const f = smooth(0.075, 0.125, z / (bs)); return [[Lg.ankle, 1 - f], [Lg.toe, f]]; }
    return null;
  };
  // (the bodies were made with the arms held out, so they are joined to the bones that way)
  for (const [q, x] of [[shL, -1], [shR, 1]]) q.rotationQuaternion = Quaternion.RotationAxis(new Vector3(0, 0, 1), x * HERO_ARM);
  armourOn({ scene, wears, who: look, GE, LK, mk, drape, S, AM, hero: heroSkin[0], bones: HERO_BONES, data: heroD, hips, torso, arms, legs, body });
  const skin = buildSkin(scene, 'av' + id + (self ? 's' : ''), root, J, new Set([torch, shield, bow, ...Object.values(wpn), lbow, sheath, slung, cape, load]), weigh);
  for (const q of [shL, shR]) q.rotationQuaternion = null;      // (left in place it would overrule .rotation, and the upper arms would never move)
  const meshes = bake(root, scene);       // merge per joint and material: a detailed body in a few draw calls
  meshes.push(flameAt);

  // a soft dark patch where they stand, fading as they leave the ground
  const spot = MeshBuilder.CreateGround('ashade', { width: 1.15, height: 1.15 }, scene); spot.parent = root; spot.material = shadeMat(scene); spot.isPickable = false; spot.position.y = 0.012; meshes.push(spot);
  const far = farVersions(meshes); let isFar = false;

  const light = new PointLight('atorchL' + id + (self ? 's' : ''), Vector3.Zero(), scene);
  light.diffuse = new Color3(1, 0.62, 0.32); light.specular = new Color3(0.3, 0.2, 0.1);
  light.intensity = 1.0; light.range = 11;
  if (self) light.setEnabled(false);       // your own torch light is already on the camera
  else light.renderPriority = 2;           // ahead of the wall torches (see main.js); dimmed, never disabled, so it keeps its place

  const tag = document.createElement('div');
  tag.className = 'nametag'; tag.textContent = name; tag.style.color = COLORS[id % COLORS.length];
  if (!self) hud.appendChild(tag);

  let swordOut = null, curW = null, noShield = null;
  const twoHands = w => w === 4 || w === 5 || w === 7;
  const setSword = on => {
    if (on === swordOut) return;
    swordOut = on;
    setTorch(torchLit);
  };
  // the torch shows (and burns) while it's lit: in the free left hand, or with the shield's grip in the same fist
  const ARM = { upper: 0.28, fore: 0.27 };      // (as long on every one of them)
  function reachL(tn) {
    for (const n of [root, body, hips, torso, chestN, up, arms.L.clav, arms.L.mount, arms.R.clav, arms.R.mount, shR, elR, tn.parent, tn]) n.computeWorldMatrix(true);
    const im = arms.L.mount.getWorldMatrix().clone().invert();
    const t = Vector3.TransformCoordinates(tn.getAbsolutePosition(), im);
    const L1 = ARM.upper, L2 = ARM.fore, D = Math.max(0.05, Math.min(L1 + L2 - 1e-3, t.length()));
    const e = -Math.acos(Math.max(-1, Math.min(1, (D * D - L1 * L1 - L2 * L2) / (2 * L1 * L2))));
    const cy = -L1 - L2 * Math.cos(e), cz = -L2 * Math.sin(e);
    const a = Math.atan2(Math.hypot(t.x, t.z), t.y) - Math.atan2(cz, cy);
    shL.rotation.set(a, Math.atan2(t.x, t.z), 0); elL.rotation.x = e;
  }
  // both hands on one weapon, whatever the body does: the left hand slides along the shaft to where it can reach (the spear),
  // and where it still cannot, the right hand brings the weapon to it
  const GRIP2 = { 4: [0.4, 0.2], 5: [GREAT_LEFT, GREAT_LEFT] }, REACH = 0.543;
  function bothHands(w) {
    const n = second[w], [far, near] = GRIP2[w], ml = arms.L.mount, mr = arms.R.mount;
    for (const q of [root, body, hips, torso, chestN, up, arms.L.clav, ml, arms.R.clav, mr]) q.computeWorldMatrix(true);
    const toL = ml.getWorldMatrix().clone().invert(), toR = mr.getWorldMatrix().clone().invert();
    const held = n.parent, turnOf = q => { const r = new Quaternion(); q.computeWorldMatrix(true).decompose(undefined, r); return r; }; let aimed = null; held.rotationQuaternion = null;
    for (let go = 0; go < 4; go++) {
      for (const q of [shR, elR]) q.computeWorldMatrix(true);
      if (!aimed) aimed = turnOf(held); else { held.rotationQuaternion = inv(turnOf(elR)).multiply(aimed); held.computeWorldMatrix(true); }      // (it goes on pointing where it did)
      const m = n.parent.getWorldMatrix(), at = y => Vector3.TransformCoordinates(new Vector3(0, y, 0), m); let y = far, t = Vector3.TransformCoordinates(at(y), toL);
      while (t.length() > REACH && y > near + 1e-3) { y = Math.max(near, y - 0.02); t = Vector3.TransformCoordinates(at(y), toL); }
      n.position.y = y; const d = t.length(); if (d <= REACH + 0.004) break;
      const miss = Vector3.TransformNormal(Vector3.TransformNormal(t.scale(1 - REACH / d), ml.getWorldMatrix()), toR);
      const L1 = ARM.upper, L2 = ARM.fore, e0 = elR.rotation.x, q0 = shR.rotation.toQuaternion(), fist = e => new Vector3(0, -L1 - L2 * Math.cos(e), -L2 * Math.sin(e));
      const p = Vector3.Zero(); fist(e0).rotateByQuaternionToRef(q0, p); p.subtractInPlace(miss);
      const D = Math.max(0.16, Math.min(L1 + L2 - 0.004, p.length())), e = -Math.acos(Math.max(-1, Math.min(1, (D * D - L1 * L1 - L2 * L2) / (2 * L1 * L2)))), v = Vector3.Zero(); fist(e).rotateByQuaternionToRef(q0, v);
      const dq = new Quaternion(); Quaternion.FromUnitVectorsToRef(v.normalize(), p.normalize(), dq);
      elR.rotation.x = e; shR.rotation.copyFrom(dq.multiply(q0).toEulerAngles());
    }
    reachL(n);
  }
  let torchLit = true, torchShown = null;
  const setTorch = lit => {
    torchLit = lit;
    const show = lit && !twoHands(curW);      // (both hands full: it hangs on the belt, burning)
    // with the sword out the torch is gripped in the shield hand too, standing up past the shield's edge
    if (swordOut && !noShield) torch.rotation.set(Math.PI / 2 - 0.55, 0, 0.12);   // up and out past the shield, the flame beside the head
    else torch.rotation.set(Math.PI / 2 - 0.25, 0, 0);
    if (show === torchShown) return;
    torchShown = show;
    torch.setEnabled(show);
    if (show) { flame.ps.start(); flame.sp.start(); } else { flame.ps.stop(); flame.sp.stop(); }
  };
  setSword(false);
  const setWeapon = (w, bare = false) => {
    if (w === curW && bare === noShield) return;
    curW = w; noShield = bare; swordOut = null;
    const melee = w !== 0 && w !== 7;
    setSword(melee);
    for (const k in wpn) wpn[k].setEnabled(+k === w);
    shield.setEnabled(melee && !twoHands(w) && !bare); sheath.setEnabled(w !== 1);
    bow.setEnabled(w === 0); lbow.setEnabled(w === 7);
    slung.setEnabled(w !== 0);       // the crossbow goes on the back whenever it isn't in hand
  };
  setWeapon(0);

  const lerp = (a, b, k) => a + (b - a) * k, mix = new Sampler(), over = new Sampler();
  const a = {
    id, name, look, root, tag, light, flame, flameAt, meshes, cur: null, phase: 0,
    setName(n) { a.name = n; tag.textContent = n; },
    makeSword() {},   // kept for older callers: the sword is always built now
    // deathmatch: let shots find this body (never your own, never a dead one)
    hittable: false,
    setHittable(on) { if (on === a.hittable) return; a.hittable = on; for (const m of hitboxes) m.setEnabled(on); },
    // only cameras whose layer mask includes this layer see the model (used for your own reflection)
    setLayer(mask) { for (const m of meshes) m.layerMask = mask; flame.ps.layerMask = mask; flame.sp.layerMask = mask; },
    // smooth towards the latest position and pose the body
    // the left hand to a point on what the right hand holds: a two-bone reach in the torso's frame. The elbow bends
    // forward (elbow x) to make the shoulder–palm distance, then the shoulder pitches and turns that line onto the target.
    // (Euler order: yaw after pitch, so the arm's own plane is vertical and the elbow hangs naturally.)
    reachL,
    update(target, dt, time, snap = false) {
      if (!a.cur || snap) { const prev = a.cur; a.cur = { ...target }; if (prev && snap) a.prevH = prev.h; }
      const k = Math.min(1, dt * 12), kd = Math.min(1, dt * 8);
      const mx0 = target.x - a.cur.x, mz0 = target.z - a.cur.z;
      const h0 = a.prevH ?? a.cur.h;
      a.cur.x += (target.x - a.cur.x) * k; a.cur.z += (target.z - a.cur.z) * k; a.cur.h += (target.h - a.cur.h) * k;
      let dy = target.yaw - a.cur.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      const yawStep = snap ? dy : dy * k;
      a.cur.yaw += snap ? 0 : dy * k; a.cur.pitch = target.pitch;
      a.turn = lerp(a.turn || 0, Math.max(-6, Math.min(6, (snap ? (a.lastYaw != null ? angle(target.yaw - a.lastYaw) : 0) : yawStep) / Math.max(dt, 1e-3))), kd);
      a.lastYaw = target.yaw;
      // how fast they rise or fall (for the jump pose)
      a.vh = lerp(a.vh || 0, (a.cur.h - h0) / Math.max(dt, 1e-3), Math.min(1, dt * 10));
      a.prevH = a.cur.h;
      root.position.set(a.cur.x, a.cur.h, a.cur.z);
      root.rotation.y = a.cur.yaw;
      // how fast they move, and which way compared with where they look (the smoothed position covers k of the way each time)
      const vx = snap ? target.vx || 0 : mx0 * k / Math.max(dt, 1e-3), vz = snap ? target.vz || 0 : mz0 * k / Math.max(dt, 1e-3);
      const speed = snap ? (target.speed || 0) : Math.hypot(vx, vz), cyaw = Math.cos(a.cur.yaw), syaw = Math.sin(a.cur.yaw);
      a.v = lerp(a.v || 0, speed / root.scaling.y / GE.pace, Math.min(1, dt * 9));
      if (speed > 0.3) { const kk = Math.min(1, dt * 9); a.df = lerp(a.df ?? 1, snap && target.vx == null ? 1 : (vx * syaw + vz * cyaw) / speed, kk); a.ds = lerp(a.ds || 0, snap && target.vx == null ? 0 : (vx * cyaw - vz * syaw) / speed, kk); }
      const down = target.down ?? target.dead;
      // running round a bend: lean into it
      a.bank = lerp(a.bank || 0, down || speed < 2 ? 0 : Math.max(-0.22, Math.min(0.22, a.turn * Math.min(6, speed) * 0.014)), Math.min(1, dt * 7)); root.rotation.z = -a.bank;
      // hopping out of the way: backwards it is a flip over the hands, sideways a lean into the hop
      const lead = a.lx === undefined ? 0 : ((a.cur.x - a.lx) * syaw + (a.cur.z - a.lz) * cyaw) / Math.max(dt, 1e-3), across = a.lx === undefined ? 0 : ((a.cur.x - a.lx) * cyaw - (a.cur.z - a.lz) * syaw) / Math.max(dt, 1e-3);
      a.lx = a.cur.x; a.lz = a.cur.z;
      if (target.dodge && !a.hop && !down) a.hop = { t: 0, flip: 0 }; else if (!target.dodge && a.hop && a.hop.t > 0.45 || down) a.hop = null;
      root.rotation.x = 0;
      if (a.hop) {
        const o = a.hop; o.t += dt; if (o.t < 0.2 && lead < -2.2 && Math.abs(lead) > Math.abs(across)) o.flip = 1;
        if (o.flip) { const q = Math.min(1, o.t / 0.42), th = -Math.PI * 2 * q * q * (3 - 2 * q), c = 0.95 * root.scaling.y; root.rotation.x = th; root.position.set(a.cur.x - syaw * c * Math.sin(th), a.cur.h + c * (1 - Math.cos(th)), a.cur.z - cyaw * c * Math.sin(th)); }
        else root.rotation.z += -Math.max(-1, Math.min(1, across / 5)) * 0.3 * Math.sin(Math.min(1, o.t / 0.42) * Math.PI);
      }
      const sw = target.w !== 0 && target.w !== 7 && !!target.w;
      const onRock = !!target.climb && !down; setWeapon(onRock ? 8 : target.w || 0, onRock || !!target.noShield);
      setTorch(target.torch !== false && !onRock);
      a.rock = lerp(a.rock || 0, onRock ? 1 : 0, Math.min(1, dt * 9)); if (onRock) a.way = (a.way || 0) + Math.hypot(a.cur.h - h0, mx0 * k, mz0 * k);
      a.crouchK = lerp(a.crouchK || 0, target.crouch && !down ? 1 : 0, Math.min(1, dt * 10));
      a.air = lerp(a.air || 0, !down && !onRock && Math.abs(a.vh) > 1.3 && (!ground || a.cur.h - ground(a.cur.x, a.cur.z) > 0.28) ? 1 : 0, Math.min(1, dt * 9));
      // weapon raised while aiming or just after a shot; otherwise carried low
      // crossbow reload: from the shot until it is loaded again (seconds), and its string and bolt
      const xbReload = target.w === 0 && !down ? time - (target.firedT ?? -99) : 99;
      const reloading = xbReload >= 0 && xbReload < XB_RELOAD;
      xbLoose.setEnabled(reloading && xbReload < XB_DRAWN); for (const m of xbV) m.setEnabled(!(reloading && xbReload < XB_DRAWN));
      abolt.setEnabled(!reloading || xbReload >= XB_LAID);
      const aimed = target.blk === 2 || time - (target.firedT ?? -9) < (target.w === 0 ? 0.3 : 1.4);
      a.aimK = lerp(a.aimK || 0, aimed ? 1 : 0, Math.min(1, dt * 10));
      const ck = a.crouchK, air = a.air, ak = a.aimK;
      const breath = Math.sin(time * 1.7 + id * 1.3);
      // ---- the recordings, mixed: standing, walking, jogging, sprinting by speed; crouching; in the air; landing.
      // Backwards they run in reverse, and sideways the hips turn towards the way they go while the chest looks ahead.
      const g = gait(a.v), w = 1 - g.w.idle, rk = g.w.sprint + g.w.jog * 0.5, mc = Math.min(1, a.v / 0.7);
      if (a.back ? (a.df ?? 1) > 0.05 : (a.df ?? 1) < -0.2) a.back = !a.back;
      const rate = lerp(g.rate, Math.min(1.3, a.v / CLIPS.sneak.len), ck);
      // up or down stairs and slopes: shorter, quicker steps
      a.slope = lerp(a.slope || 0, a.v > 0.4 && air < 0.3 && !onRock ? Math.max(-0.7, Math.min(0.7, a.vh / (a.v * root.scaling.y * GE.pace))) : 0, Math.min(1, dt * 6));
      const short = Math.min(0.34, Math.max(0, Math.abs(a.slope) - 0.08) * 1.1);
      a.phase += dt * rate / (1 - short) * (a.back ? -1 : 1);
      if (air > 0.6) a.fall = Math.max(a.fall || 0, -a.vh); else if (a.fall && air < 0.5) { a.landAt = time; a.landK = Math.min(1, 0.25 + a.fall * 0.12); a.fall = 0; }
      const lt = time - (a.landAt ?? -9), land = a.landK * smooth(0.5, 0.12, lt) * (1 - air) || 0;
      mix.begin();
      if (down) { a.downAt ??= a.up ? time : time - 9; mix.add('death', (time - a.downAt) / CLIPS.death.t, 1); }
      else {
        a.downAt = null; a.up = true;
        const G = 1 - air, st = G * (1 - ck), u = a.phase;
        mix.add('idle', time / CLIPS.idle.t + id * 0.37, g.w.idle * st);
        mix.add('walk', u + CLIPS.walk.off, g.w.walk * st); mix.add('jog', u + CLIPS.jog.off, g.w.jog * st); mix.add('sprint', u + CLIPS.sprint.off, g.w.sprint * st);
        mix.add('crouch', time / CLIPS.crouch.t + id * 0.37, (1 - mc) * ck * G); mix.add('sneak', u + CLIPS.sneak.off, mc * ck * G);
        mix.add('air', time / CLIPS.air.t, air);
        mix.add('land', 0.12 + lt / CLIPS.land.t, land * 1.6);
      }
      const { q: Q, p: HP } = mix.end();
      if (ck > 0.01 && !down) for (const n of ['torso', 'chest', 'neck']) Quaternion.SlerpToRef(Q[B[n]], Quaternion.Identity(), 0.45 * ck, Q[B[n]]);     // crouching: less of a hunch
      if (!down && short > 0.01) { for (const sd of 'LR') Quaternion.SlerpToRef(Q[B['hip' + sd]], Quaternion.Identity(), short, Q[B['hip' + sd]]); }
      if (!down) Q[B.torso] = mul(rotX((a.back ? -1 : 1) * a.slope * (a.slope > 0 ? 0.08 : 0.3)), Q[B.torso]);           // leaning into the climb, back on the way down
      hips.position.set(HP.x, HY + HP.y * LK, HP.z);
      a.hy = lerp(a.hy || 0, down ? 0 : Math.max(-1.05, Math.min(1.05, Math.atan2(a.ds || 0, Math.abs(a.df ?? 1)) * (a.back ? -1 : 1))) * Math.min(1, a.v / 1.2), Math.min(1, dt * 8));
      const set = (n, q) => { (n.rotationQuaternion ||= new Quaternion()).copyFrom(q); };
      if (down) {
        body.position.set(0, 0, 0);
        const all = { hips, torso, chest: chestN, neck, head, clavL: arms.L.clav, clavR: arms.R.clav };
        for (const n in all) set(all[n], Q[B[n]]);
        for (const [sd, A] of [['L', arms.L], ['R', arms.R]]) {
          set(A.mount, rotY(0)); A.sh.rotation.copyFrom(Q[B['arm' + sd]].toEulerAngles()); A.el.rotation.x = bendOf(Q[B['fore' + sd]]);
          const l = legs[sd]; set(l.hip, Q[B['hip' + sd]]); set(l.knee, Q[B['knee' + sd]]); set(l.ankle, Q[B['ankle' + sd]]); set(l.toe, Q[B['toe' + sd]]);
        }
        drawSkirt(legs.L.hip.rotationQuaternion, legs.R.hip.rotationQuaternion);
        cape.rotation.set(0.1, 0, 0);
        for (const sg of capeSegs.slice(1)) sg.rotation.set(0, 0, 0);
      } else {
        const idle = (1 - w) * (1 - ck);
        // the legs, as recorded; then the feet onto the ground where it isn't flat (stairs, slopes, a tomb lid):
        // drop the hips to the lower foot and bend the other leg up to its step
        let hipL = pitchOf(Q[B.hipL]), hipR = pitchOf(Q[B.hipR]), knL = bendOf(Q[B.kneeL]), knR = bendOf(Q[B.kneeR]);
        const s = Math.max(-1, Math.min(1, (hipL - hipR) / 1.3));            // the stride: + with the left leg behind
        let ik = [[0, 0], [0, 0]]; const FT = a.feet ||= {};
        if (ground && air < 0.5) {
          const cy = Math.cos(a.cur.yaw + a.hy), sy = Math.sin(a.cur.yaw + a.hy);
          ik = footing(FT, dt, [{ k: knL, z: -Math.sin(hipL) * 0.85 * LK }, { k: knR, z: -Math.sin(hipR) * 0.85 * LK }], w > 0.05 ? (a.back ? -1 : 1) : 0, (i, lz) => {
            const lx = (i ? 1 : -1) * GE.hx + body.position.x;
            const gx = a.cur.x + (lx * cy + lz * sy) * root.scaling.x, gz = a.cur.z + (-lx * sy + lz * cy) * root.scaling.x;
            const d = ground(gx, gz) - a.cur.h; return d < -0.9 ? 0 : Math.max(-0.45, Math.min(0.45, d)) / root.scaling.y;      // (far below: it stands on a rock shelf)
          }, 0.43 * LK, 0.405 * LK + 0.06, Math.max(0, a.slope) * 0.2 * w);
        } else FT.drop = lerp(FT.drop || 0, 0, Math.min(1, dt * 12));
        a.drop = FT.drop || 0;
        for (const [i, sd] of ['L', 'R'].entries()) {
          const l = legs[sd], [h, n] = ik[i];
          if (F && idle > 0.01) { const zq = (i ? -1 : 1) * 0.09 * idle; Q[B['hip' + sd]] = mul(rotZ(zq), Q[B['hip' + sd]]); Q[B['ankle' + sd]] = mul(Q[B['ankle' + sd]], rotZ(-zq)); }     // she stands with her feet closer together
          set(l.hip, mul(rotX(h), Q[B['hip' + sd]])); set(l.knee, mul(Q[B['knee' + sd]], rotX(n)));
          set(l.ankle, mul(rotX(-h - n), Q[B['ankle' + sd]])); set(l.toe, Q[B['toe' + sd]]);
        }
        hipL += ik[0][0]; knL += ik[0][1]; hipR += ik[1][0]; knR += ik[1][1];
        // the skirt: pushed by the legs, its hem lagging behind turns
        a.skSway = lerp(a.skSway || 0, Math.max(-0.4, Math.min(0.4, -a.turn * 0.07)), Math.min(1, dt * 4));
        drawSkirt(legs.L.hip.rotationQuaternion, legs.R.hip.rotationQuaternion, a.skSway);
        // peeking round a corner: a half step to the side and a bend at the hips, so the head ends up where
        // the player's eye is (lean is the eye's sideways offset in metres, + is right)
        a.lean = lerp(a.lean || 0, (target.lean || 0) / root.scaling.x, Math.min(1, dt * 12));   // metres in the world, whatever the model's size
        const step = a.lean * 0.5, bend = Math.asin(Math.max(-0.9, Math.min(0.9, (a.lean - step) / (0.78 + 0.05 * ck))));
        body.position.set(step, a.drop, 0);
        const pitch = Math.max(-0.6, Math.min(0.6, a.cur.pitch));
        // turning on the run they lean into it, like a runner does
        a.bank = lerp(a.bank || 0, Math.max(-0.16, Math.min(0.16, -a.turn * 0.045)) * w * (1 - ck), Math.min(1, dt * 6));
        // the trunk: hips turned the way they go, the spine turning back so the chest looks ahead
        set(hips, mul(rotY(a.hy), mul(rotZ(a.bank * 0.6), Q[B.hips])));
        set(torso, mul(rotY(-a.hy * 0.5), mul(rotZ(-bend * 0.5), Q[B.torso])));
        set(chestN, mul(rotY(-a.hy * 0.5), mul(rotZ(-bend * 0.5), mul(rotX(pitch * 0.22), Q[B.chest]))));
        set(neck, Q[B.neck]); set(arms.L.clav, Q[B.clavL]); set(arms.R.clav, Q[B.clavR]);
        const Gc = mul(mul(hips.rotationQuaternion, torso.rotationQuaternion), chestN.rotationQuaternion);
        // the arms hold what they carry steady while the body moves under them: their mounts undo most of the trunk's turning
        const Rt = Quaternion.FromEulerAngles((0.05 + w * 0.05 + rk * 0.12 + 0.2 * ck) * (1 - ak), -s * 0.07 * w * (1 - ak), -bend), Ri = inv(Rt), GL = mul(Gc, Q[B.clavL]);
        set(arms.L.mount, mul(inv(GL), Rt)); set(arms.R.mount, mul(inv(mul(Gc, Q[B.clavR])), Rt));
        const freeArm = () => { shL.rotation.copyFrom(mul(Ri, mul(GL, Q[B.armL])).toEulerAngles()); elL.rotation.x = Math.min(-0.05, bendOf(Q[B.foreL])); };   // an empty hand swings as recorded
        // the cloak: hangs from the shoulders whatever the trunk does; lifts and streams behind with speed and jumps,
        // sways on turns, settles in stages
        const lean = pitchOf(Gc), capeT = 0.06 + w * 0.12 + rk * 0.34 + air * 0.32 + ck * 0.1;
        a.cape = lerp(a.cape || 0, capeT, Math.min(1, dt * 5));
        a.capeZ = lerp(a.capeZ || 0, Math.max(-0.35, Math.min(0.35, -a.turn * 0.06)), Math.min(1, dt * 4));
        cape.rotation.set(Math.max(0.02, a.cape - lean * 0.8) + Math.sin(time * 2.3 + id) * 0.03, 0, a.capeZ * 0.5);
        const droop = Math.max(0, lean - a.cape - 0.1);           // bent forward, it lies along the back and then falls
        capeSegs[1].rotation.set(a.cape * 0.25 - droop * 0.55 + Math.sin(time * 2.9 + id + 1) * 0.04 * (0.4 + w), 0, a.capeZ * 0.3);
        capeSegs[2].rotation.set(a.cape * 0.2 - droop * 0.5 + Math.sin(time * 3.4 + id + 2) * 0.05 * (0.4 + w), 0, a.capeZ * 0.3);
        // the head holds steady while the body moves under it; standing about, it glances round now and then
        const gt = time * 0.17 + id * 2.3, glance = (Math.sin(time * 0.37 + id) * 0.1 + 0.32 * (smooth(0.8, 0.97, Math.sin(gt)) - smooth(0.8, 0.97, Math.sin(gt + 2.6)))) * idle * (1 - ak);
        const Gn = mul(Gc, Q[B.neck]), look = mul(mul(rotY(glance), rotX(pitch * 0.8)), rotZ(-bend * 1.2));
        set(head, mul(inv(Gn), mul(look, Quaternion.Slerp(Quaternion.Identity(), mul(Gn, Q[B.head]), 0.35))));
        if (!sw) {
          // crossbow: carried low, swinging a little as they walk; raised along the look when aiming
          const carryX = -0.42 + s * 0.06 * w, carryE = -0.8 - rk * 0.25;
          shR.rotation.set(lerp(carryX, -1.5 + pitch, ak), 0, lerp(0.18, 0.12, ak)); elR.rotation.x = lerp(carryE, -0.1, ak);   // aimed along the look: pitch + is looking down, and a larger x lowers the arm
          if (target.w === 7) {
            // longbow: carried low in the left hand; to shoot it is held straight out and the right hand draws to the cheek
            const pull = ak * smooth(0.55, 1.05, time - (target.firedT ?? -99));
            shL.rotation.set(lerp(-0.3 - s * 0.06 * w, -1.5 + pitch, ak), 0, lerp(-0.2, -0.05, ak)); elL.rotation.x = lerp(-0.45, -0.08, ak);
            shR.rotation.set(lerp(0.1 + s * 0.3 * w, -1.25 + pitch * 0.8 + 0.1 * pull, ak), lerp(0, -0.55 + 0.5 * pull, ak), lerp(0.1, 0.35 * pull, ak)); elR.rotation.x = lerp(-0.35, -0.6 - 1.5 * pull, ak);
          }
          else if (torchShown) { shL.rotation.set(-0.85 - s * 0.1 * w, 0, -0.1 - air * 0.2); elL.rotation.x = -0.55 - breath * 0.02; }
          else freeArm();   // torch put away
          // reloading the crossbow (seconds since the shot): it comes down across the chest, the left hand draws the
          // string back, reaches over the shoulder to the quiver and lays a new bolt in
          const re = xbReload;
          if (re < XB_RELOAD) {
            const down2 = smooth(0.25, 0.55, re) * (1 - smooth(2.1, 2.5, re));
            shR.rotation.x = lerp(shR.rotation.x, -0.45, down2); shR.rotation.z = lerp(shR.rotation.z, -0.3, down2); elR.rotation.x = lerp(elR.rotation.x, -1.05, down2);
            const b = smooth(0.15, 0.45, re) * (1 - smooth(2.05, 2.4, re));
            const [lx, lz, le] = xbKey(re);
            shL.rotation.x = lerp(shL.rotation.x, lx, b); shL.rotation.y = lerp(shL.rotation.y, lz, b); elL.rotation.x = lerp(elL.rotation.x, le, b);
          }
        } else {
          // carried low on the way, up on guard when there is a fight; a thrust or a chop when they strike; the shield comes up to the face when blocking
          const W = WEAPONS[target.w], stab = strokeOf(W, target.swingKind) === 'stab', held = wpn[target.w];
          const since = target.swingT != null ? time - target.swingT : 99, st = since / attackOf(W, target.swingKind).time;
          a.ready = lerp(a.ready || 0, target.fight || target.blk || since < 3.5 ? 1 : 0, Math.min(1, dt * 6));
          // HOLD: the upper arm, turned in, held out, the elbow, and how the weapon points (from straight down, forwards and up)
          const H = HOLD[W] || HOLD.sword, g = H.map(p => p[0] + (p[1] - p[0]) * a.ready), sway = s * 0.2 * w * (1 - a.ready * 0.6) * (second[target.w] ? 0.25 : 1);
          let [ax, ay, az, el, aim] = g; ax += sway; el -= rk * 0.25; aim += Math.sin(time * 1.7 + id) * 0.015;
          if (stab) {
            // a thrust: the fist drawn back to the hip with the blade turned in line with the forearm, point forward,
            // then the arm driven straight out, and back to the guard
            const on = st >= 0 && st < 1, kk = on ? smooth(0, 0.25, st) * (1 - smooth(0.72, 1, st)) : 0;
            const thr = on ? smooth(0.32, 0.5, st) * (1 - smooth(0.68, 0.95, st)) : 0;
            ax = lerp(ax, lerp(0.3, -1.35, thr), kk); ay = lerp(ay, 0, kk); az = lerp(az, 0.05, kk); el = lerp(el, lerp(-1.6, -0.12, thr), kk); aim = lerp(aim, 1.68 - pitch, kk);
            // the shoulder and the back go with it
            const tw = (kk * 0.3 - thr * 0.42) * (1 - ck * 0.5); if (kk > 0.01) { torso.rotationQuaternion.copyFrom(mul(torso.rotationQuaternion, mul(rotY(tw), rotX(thr * 0.16)))); hips.position.z += thr * 0.07 - (kk - thr) * 0.03; hips.position.y -= thr * 0.03 * w; }
          }
          shR.rotation.set(ax, ay, az); elR.rotation.x = el;
          a.grip = Math.PI / 2 - ax - el + Math.PI / 2 - aim; if (held) held.rotation.x = a.grip;
          const up = target.blk === 1 || target.blk === 3 ? 1 : 0;   // 3: held up, but swung aside for a blow
          a.blk = lerp(a.blk || 0, up, Math.min(1, dt * 14));
          if (second[target.w]) bothHands(target.w);
          else if (target.noShield) { if (torchShown) { shL.rotation.set(-0.85 - s * 0.1 * w, 0, -0.1 - air * 0.2); elL.rotation.x = -0.55 - breath * 0.02; } else freeArm(); }
          else {
          // shield arm carried across the body (forearm level, pointing in), so the shield faces forward; up to the face to block
          shL.rotation.set(-0.35 - a.blk * 0.85 - s * 0.06 * w, 1.35 + a.blk * 0.15, -0.3); elL.rotation.x = -1.45 + a.blk * 0.15;
          // shield swung out to the left for a blow struck from behind it (blk 3), then back up
          a.aside = lerp(a.aside || 0, target.blk === 3 ? 1 : 0, Math.min(1, dt * 16));
          if (a.aside > 0.001) {
            const ad = a.aside;
            shL.rotation.x = lerp(shL.rotation.x, -0.8, ad); shL.rotation.y = lerp(shL.rotation.y, 0.35, ad); shL.rotation.z = lerp(shL.rotation.z, -1.05, ad);
            elL.rotation.x = lerp(elL.rotation.x, -1.0, ad);
          }
          }
        }
      }
      if (a.rock > 0.01 && !down) {
        // on a wall: hand over hand, a knee drawn up under the hand that reaches; pressed against the rock
        const q = a.rock, u = (a.way || 0) / 1.1; body.position.z = 0.1 * q;
        for (const [i, sd] of ['L', 'R'].entries()) {
          const sx = i ? 1 : -1, r = 0.5 + 0.5 * Math.sin((u + i * 0.5) * Math.PI * 2), A = arms[sd], g = legs[sd], rot = A.sh.rotation;
          rot.set(lerp(rot.x, -2.25 - r * 0.6, q), lerp(rot.y, 0, q), lerp(rot.z, sx * 0.28, q)); A.el.rotation.x = lerp(A.el.rotation.x, -1.0 + r * 0.75, q);
          const up = 1 - r, h = -0.35 - up * 0.85, kn = 0.75 + up * 0.85, turn = rotY(sx * 0.35);
          set(g.hip, Quaternion.Slerp(g.hip.rotationQuaternion, mul(turn, rotX(h)), q)); set(g.knee, Quaternion.Slerp(g.knee.rotationQuaternion, rotX(kn), q)); set(g.ankle, Quaternion.Slerp(g.ankle.rotationQuaternion, rotX(-0.25), q));
        }
        drawSkirt(legs.L.hip.rotationQuaternion, legs.R.hip.rotationQuaternion, 0);
      }
      // recorded strokes, the whole body behind them: one after another they alternate (one hand only; both hands on the haft are posed above)
      if (!down) {
        if (target.swingT != null && target.swingT !== a.lastSwing) { a.stroke = a.lastSwing != null && target.swingT - a.lastSwing < 1.15 ? ((a.stroke || 0) + 1) % 3 : 0; a.lastSwing = target.swingT; }
        const W = WEAPONS[target.w], can = sw && target.w < 8 && strokeOf(W, target.swingKind) !== 'stab' && a.rock < 0.1, A = can ? attackOf(W, target.swingKind) : null;
        const T = A ? A.time / (target.fast || 1) : 1, tt = A && target.swingT != null ? time - target.swingT : 9;
        const cut = tt >= 0 ? smooth(0, 0.07, tt) * (1 - smooth(T, T + 0.3, tt)) : 0;
        if (target.mantle) a.mt = (a.mt ?? 0) + dt; else if (a.mt != null && (a.mt += dt) > 0.75) a.mt = null;
        const up = a.mt != null ? smooth(0, 0.08, a.mt) * (1 - smooth(0.5, 0.75, a.mt)) : 0;
        if (up > 0.01 || cut > 0.01) {
          over.begin();
          if (up > 0.01) over.add('mount', Math.min(1, a.mt / 0.55), 1);
          else { const [name, at] = STROKES[a.stroke || 0], len = CLIPS[name].t; over.add(name, Math.max(0, Math.min(1, (at + (tt - A.hitAt * T) * Math.min(1.6, 0.5 / T)) / len)), 1); }
          const { q: O, p: OP } = over.end(), k = up > 0.01 ? up : cut, kl = up > 0.01 ? k : k * (1 - Math.min(1, w * 1.4)) * (1 - air) * (1 - ck);        // on the move the legs keep walking
          const turn = (n, q, x) => { if (x > 0.001) n.rotationQuaternion.copyFrom(Quaternion.Slerp(n.rotationQuaternion, q, x)); };
          turn(hips, O[B.hips], kl); turn(torso, O[B.torso], k); turn(chestN, O[B.chest], k); turn(neck, O[B.neck], k);
          if (up <= 0.01) hips.position.y = lerp(hips.position.y, HY + OP.y * LK, kl);
          for (const sd of ['L', 'R']) {
            const l = legs[sd]; turn(l.hip, O[B['hip' + sd]], kl); turn(l.knee, O[B['knee' + sd]], kl); turn(l.ankle, O[B['ankle' + sd]], kl); turn(l.toe, O[B['toe' + sd]], kl);
            if (sd === 'L' && up <= 0.01 && (!target.noShield || torchShown || second[target.w])) continue;       // the shield arm and the torch stay where they are
            const A = arms[sd]; turn(A.clav, O[B['clav' + sd]], k); turn(A.mount, Quaternion.Identity(), k);
            const e = Quaternion.Slerp(A.sh.rotation.toQuaternion(), O[B['arm' + sd]], k).toEulerAngles(); A.sh.rotation.copyFrom(e); A.el.rotation.x = lerp(A.el.rotation.x, bendOf(O[B['fore' + sd]]), k);
          }
          const Gn = mul(mul(mul(hips.rotationQuaternion, torso.rotationQuaternion), chestN.rotationQuaternion), neck.rotationQuaternion);
          if (up <= 0.01) turn(head, mul(inv(Gn), rotX(Math.max(-0.6, Math.min(0.6, a.cur.pitch)) * 0.8)), k);       // eyes on the foe
          drawSkirt(legs.L.hip.rotationQuaternion, legs.R.hip.rotationQuaternion, a.skSway || 0);
          if (up <= 0.01) { const h = wpn[target.w]; h.rotation.x = lerp(a.grip ?? Math.PI / 2, Math.PI / 2, k); if (second[target.w]) bothHands(target.w); }
          // the cloak lies along the bent back and falls from there
          const l2 = pitchOf(mul(mul(hips.rotationQuaternion, torso.rotationQuaternion), chestN.rotationQuaternion)), d2 = Math.min(1.3, Math.max(0, l2 - a.cape - 0.1));
          cape.rotation.x = lerp(cape.rotation.x, Math.max(0.02, a.cape - l2 * 0.8), k); capeSegs[1].rotation.x = lerp(capeSegs[1].rotation.x, a.cape * 0.25 - d2 * 0.75, k); capeSegs[2].rotation.x = lerp(capeSegs[2].rotation.x, a.cape * 0.2 - d2 * 0.7, k);
        }
      }
      spot.visibility = (a.cur.h - (ground ? ground(a.cur.x, a.cur.z) : a.cur.h) > 0.6 ? 0 : 0.62) * (1 - a.rock) * (1 - air) * (1 - Math.min(1, Math.abs(a.drop || 0) * 4)); spot.position.y = 0.012 + (a.drop || 0);
      // from a distance: a few thousand triangles instead of tens of thousands, and the cloak redrawn less often
      const cam = scene.activeCamera?.globalPosition, dist2 = cam ? (cam.x - a.cur.x) ** 2 + (cam.z - a.cur.z) ** 2 : 0;
      if (isFar ? dist2 < 11 ** 2 : dist2 > 12.5 ** 2) { isFar = !isFar; far(isFar); }
      a.tick = (a.tick || 0) + 1;
      load.rotation.set(Math.max(0, cape.rotation.x + capeSegs[1].rotation.x * 0.3) * 0.62, 0, cape.rotation.z * 0.7);
      if (snap || a.tick % (isFar ? 3 : dist2 > 25 ? 2 : 1) === 0) drawCloak(armLines());
      // blinking every few seconds, the eyes drifting to a new spot now and then
      const bt = (time + id * 1.7) % (3.4 + (id % 3) * 0.6), shutK = down ? 0.95 : 0.06 + 0.94 * smooth(0, 0.06, bt) * smooth(0.2, 0.09, bt);
      const gs = Math.floor(time * 0.8 + id * 0.37), gx = Math.sin(gs * 12.9898 + id) * 0.16, gy = Math.sin(gs * 78.233 + id) * 0.05;
      a.gx = lerp(a.gx || 0, down ? 0 : gx, Math.min(1, dt * 22)); a.gy = lerp(a.gy || 0, down ? 0 : gy, Math.min(1, dt * 22));
      for (const sd of ['L', 'R']) { eyes[sd].eye.rotation.set(a.gy, a.gx, 0); eyes[sd].lid.rotation.x = shutK * 0.78 + a.gy * 0.5; }
      flameAt.computeWorldMatrix(true);
      light.position.copyFrom(flameAt.getAbsolutePosition());
      light.intensity = !torchLit ? 0 : down ? 0.35 : 0.95 + Math.sin(time * 13 + id) * 0.08;
    },
    dispose() { tag.remove(); flame.ps.dispose(); flame.sp.dispose(); light.dispose(); skin.skeleton.dispose(); root.dispose(); cloth.dispose(); tunic.dispose(); tunicP.dispose(); },
  };
  return a;
}
// the crossbow reload (matches BOLT.reload and the first-person timing in main.js)
const XB_RELOAD = 2.5, XB_DRAWN = 1.0, XB_LAID = 2.0;
// the left arm's pose through it: [time, shoulder forward, shoulder turned in across the body, elbow]
const XB_KEYS = [[0.45, -1.0, 0.65, -0.75], [0.6, -1.0, 0.65, -0.75], [1.25, -0.75, 0.95, -1.75], [1.42, -2.2, 0.6, -1.9], [1.6, -2.8, 0.45, -2.05], [1.85, -1.1, 0.65, -0.95], [2.05, -1.0, 0.65, -0.8]];
function xbKey(t) {
  const K = XB_KEYS, lerp = (a, b, k) => a + (b - a) * k;
  if (t <= K[0][0]) return K[0].slice(1);
  for (let i = 1; i < K.length; i++) if (t < K[i][0]) {
    const a = K[i - 1], b = K[i], u = smooth(a[0], b[0], t);
    return [lerp(a[1], b[1], u), lerp(a[2], b[2], u), lerp(a[3], b[3], u)];
  }
  return K[K.length - 1].slice(1);
}
// how each weapon is carried [on the way, on guard]: upper arm forward (-), turned in, held out, elbow, and where the weapon points
// (0 straight down, 1.57 ahead, 3.14 up, more: back over the shoulder)
const HOLD = {
  sword: [[-0.1, -0.7], [0, 0], [0.2, 0.18], [-0.55, -0.95], [1.12, 2.45]], axe: [[-0.05, -0.7], [0, 0], [0.2, 0.2], [-0.75, -0.95], [1.35, 2.6]],
  mace: [[-0.05, -0.7], [0, 0], [0.2, 0.2], [-0.75, -0.95], [1.35, 2.6]], dagger: [[-0.1, -0.65], [0, 0], [0.18, 0.15], [-0.6, -1.0], [1.2, 1.9]],
  spear: [[0.12, 0.3], [-0.25, -0.2], [0.12, 0.12], [-1.1, -1.35], [2.25, 1.72]], great: [[-0.55, -0.35], [-0.1, -0.3], [0.1, 0.05], [-1.85, -1.05], [4.05, 2.6]],
  fist: [[-0.1, -0.7], [0, 0], [0.12, 0.1], [-0.5, -1.4], [1.57, 1.57]],
};
// the sword's strokes: the recording, and the moment in it (seconds) when the blade comes across
const STROKES = [['slash', 0.215], ['cutB', 0.245], ['cutC', 0.62]];
const angle = d => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
