// Builds the catacomb meshes from the map grid: floors, ceilings, walls, burial niches, ribs, decor and torches.
import {
  Texture, DynamicTexture, Mesh, MeshBuilder, VertexData, StandardMaterial, Color3, Vector3, PointLight, ParticleSystem, Color4, TransformNode, FresnelParameters,
} from '../vendor/babylon.js';
import { heightAt, slopeH, zoneAt, waterAt, CELL, CEIL, DIRS, charAt, isWall, edgeHeight, cellCenter, ceilAt, isWater, isLedge, isVoid, isOpen, SKY, YARD_WALL, HOUSE_WALL, TREE_R } from './map.js';
import { makeStone, makeRock, makeRipple, makeBone, makeSprite, makeWeb, makeSurface, rng } from './textures.js';
import { TOMB, PILLAR_R } from './physics.js';
import { TEXTURES, compute } from './texgen.js';
import { buildProps } from './props.js';
import { carveFree } from './freemesh.js';

const CHUNK = 6;

// smooth 3D value noise (0..1) for the bumps in raw rock walls: a function of world position, so two faces meeting
// along an edge bulge the same way there
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), fx = x - xi, fy = y - yi, fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  const h = (i, j, k) => hash3(xi + i, yi + j, zi + k);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), sx), L(h(0, 1, 0), h(1, 1, 0), sx), sy), L(L(h(0, 0, 1), h(1, 0, 1), sx), L(h(0, 1, 1), h(1, 1, 1), sx), sy), sz);
}
export const rockBump = (x, y, z) => vnoise(x * 0.6, y * 0.6, z * 0.6) * 0.6 + vnoise(x * 2.3 + 7, y * 2.3, z * 2.3) * 0.28 + vnoise(x * 5.1, y * 5.1 + 3, z * 5.1) * 0.12;

const seen = (a, b, c, n) => Vector3.Dot(Vector3.Cross(b.subtract(a), c.subtract(b)), n) < 0;
class Builder {
  // rough: { amp, dir } for raw rock: faces are cut into a grid and pushed by up to amp metres, out into the room
  // (dir 1: the roof, which nobody reaches) or back into the rock (dir -1: walls, so you can't walk into a bulge)
  constructor(rough = null) { this.p = []; this.n = []; this.uv = []; this.i = []; this.rough = rough;
    // size of the pattern (pictures per 2 m) and the height a wall's pattern starts from
    this.us = 0.5; this.vo = 0; }
  // taper: for a rough face, which of its edges stay put [s = 0, s = 1, t = 0, t = 1] (s runs a to b, t b to c),
  // false for a flat face, vfade: bulge less towards the bottom edge (walls standing on the floor)
  quad(a, b, c, d, nrm, uvScale = 0.5, taper = null, vfade = false) {
    uvScale *= 2 * this.us; const vo = this.vo;
    if (this.rough && taper !== false) return this.roughQuad(a, b, c, d, nrm, uvScale, taper || [0, 0, 0, 0], vfade);
    const base = this.p.length / 3;
    const ax = Math.abs(nrm.x), ay = Math.abs(nrm.y), az = Math.abs(nrm.z);
    for (const v of [a, b, c, d]) {
      this.p.push(v.x, v.y, v.z);
      this.n.push(nrm.x, nrm.y, nrm.z);
      if (ay >= ax && ay >= az) this.uv.push(v.x * uvScale, v.z * uvScale);
      else if (ax >= az) this.uv.push(v.z * uvScale, (v.y - vo) * uvScale);
      else this.uv.push(v.x * uvScale, (v.y - vo) * uvScale);
    }
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  roughQuad(a, b, c, d, nrm, uvScale, taper, vfade) {
    const amp = this.rough.amp;
    const ls = Vector3.Distance(a, b), lt = Vector3.Distance(b, c);
    const ns = Math.max(1, Math.round(ls / 0.5)), nt = Math.max(1, Math.round(lt / 0.5));
    const ax = Math.abs(nrm.x), ay = Math.abs(nrm.y), az = Math.abs(nrm.z);
    const pos = [], base = this.p.length / 3;
    const fade = u => { const k = Math.min(1, u / 0.3); return k * k * (3 - 2 * k); };
    for (let j = 0; j <= nt; j++) {
      const t = j / nt, row = [];
      for (let i = 0; i <= ns; i++) {
        const s = i / ns;
        const p0 = Vector3.Lerp(Vector3.Lerp(a, b, s), Vector3.Lerp(d, c, s), t);
        let k = 1;
        if (taper[0]) k *= fade(s); if (taper[1]) k *= fade(1 - s); if (taper[2]) k *= fade(t); if (taper[3]) k *= fade(1 - t);
        if (vfade) k *= fade(t * 1.6);
        const rb = Math.max(0, Math.min(1, (rockBump(p0.x, p0.y, p0.z) - 0.28) / 0.44));
        const off = amp * k * rb * rb * (3 - 2 * rb) * (this.rough.dir ?? 1);
        row.push(p0.add(nrm.scale(off)));
      }
      pos.push(row);
    }
    for (let j = 0; j <= nt; j++) for (let i = 0; i <= ns; i++) {
      const v = pos[j][i];
      const du = pos[j][Math.min(ns, i + 1)].subtract(pos[j][Math.max(0, i - 1)]), dv = pos[Math.min(nt, j + 1)][i].subtract(pos[Math.max(0, j - 1)][i]);
      let n = Vector3.Cross(du, dv).normalize();
      if (Vector3.Dot(n, nrm) < 0) n = n.scale(-1);
      if (!isFinite(n.x)) n = nrm;
      this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z);
      // texture coordinates from the flat position, so the pattern doesn't stretch over the bumps
      const f = Vector3.Lerp(Vector3.Lerp(a, b, i / ns), Vector3.Lerp(d, c, i / ns), j / nt);
      if (ay >= ax && ay >= az) this.uv.push(f.x * uvScale, f.z * uvScale);
      else if (ax >= az) this.uv.push(f.z * uvScale, f.y * uvScale);
      else this.uv.push(f.x * uvScale, f.y * uvScale);
    }
    for (let j = 0; j < nt; j++) for (let i = 0; i < ns; i++) {
      const q = base + j * (ns + 1) + i;
      this.i.push(q, q + 1, q + ns + 2, q, q + ns + 2, q + ns + 1);
    }
  }
  // four corners in either order: turned so that the side n points to is the one you see
  face(a, b, c, d, n) { if (seen(a, b, c, n)) this.quad(a, b, c, d, n, 0.5, false); else this.quad(d, c, b, a, n, 0.5, false); }
  // a bar from p to q (world points), w wide and h high, square ends
  bar(p, q, w, h) {
    const d = q.subtract(p).normalize(), s = Vector3.Cross(Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0), d).normalize(), u = Vector3.Cross(d, s).normalize();
    const c = (o, i, j) => o.add(s.scale(i * w / 2)).add(u.scale(j * h / 2));
    for (const [i, j, k, l, n] of [[-1, 1, 1, 1, u], [-1, -1, 1, -1, u.scale(-1)], [-1, -1, -1, 1, s.scale(-1)], [1, -1, 1, 1, s]]) this.face(c(p, i, j), c(q, i, j), c(q, k, l), c(p, k, l), n);
    this.face(c(p, -1, -1), c(p, 1, -1), c(p, 1, 1), c(p, -1, 1), d.scale(-1)); this.face(c(q, -1, -1), c(q, 1, -1), c(q, 1, 1), c(q, -1, 1), d);
  }
  // four points with their own texture places
  patch(pts, nrms, uvs) {
    if (!seen(pts[0], pts[1], pts[2], nrms[0])) { pts.reverse(); uvs.reverse(); if (nrms.length > 1) nrms.reverse(); }
    const b = this.p.length / 3;
    pts.forEach((v, i) => { this.p.push(v.x, v.y, v.z); const n = nrms[i] || nrms[0]; this.n.push(n.x, n.y, n.z); this.uv.push(uvs[i][0], uvs[i][1]); });
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  // axis-aligned box, all faces outward (bottom skipped)
  box(cx, cy, cz, hx, hy, hz, skipBottom = true) {
    const V = (x, y, z) => new Vector3(cx + x * hx, cy + y * hy, cz + z * hz), F = false;
    this.quad(V(-1, 1, -1), V(1, 1, -1), V(1, 1, 1), V(-1, 1, 1), new Vector3(0, 1, 0), 0.5, F);
    if (!skipBottom) this.quad(V(-1, -1, -1), V(1, -1, -1), V(1, -1, 1), V(-1, -1, 1), new Vector3(0, -1, 0), 0.5, F);
    this.quad(V(-1, -1, -1), V(1, -1, -1), V(1, 1, -1), V(-1, 1, -1), new Vector3(0, 0, -1), 0.5, F);
    this.quad(V(-1, -1, 1), V(1, -1, 1), V(1, 1, 1), V(-1, 1, 1), new Vector3(0, 0, 1), 0.5, F);
    this.quad(V(-1, -1, -1), V(-1, -1, 1), V(-1, 1, 1), V(-1, 1, -1), new Vector3(-1, 0, 0), 0.5, F);
    this.quad(V(1, -1, -1), V(1, -1, 1), V(1, 1, 1), V(1, 1, -1), new Vector3(1, 0, 0), 0.5, F);
  }
  mesh(name, scene, mat) {
    if (!this.i.length) return null;
    const m = new Mesh(name, scene);
    const vd = new VertexData();
    vd.positions = this.p; vd.normals = this.n; vd.uvs = this.uv; vd.indices = this.i;
    vd.applyToMesh(m);
    m.material = mat;
    m.metadata = { pick: 'world' };
    m.freezeWorldMatrix();
    return m;
  }
}

// the edge of floor cell (c, r) in direction d, as two endpoints along the edge plus the normal into the cell
function edgeOf(c, r, d) {
  const x0 = c * CELL, x1 = x0 + CELL, z0 = r * CELL, z1 = z0 + CELL;
  switch (d.out) {
    case 'n': return { a: [x0, z0], b: [x1, z0], nrm: new Vector3(0, 0, 1) };
    case 's': return { a: [x1, z1], b: [x0, z1], nrm: new Vector3(0, 0, -1) };
    case 'e': return { a: [x1, z0], b: [x1, z1], nrm: new Vector3(-1, 0, 0) };
    default:  return { a: [x0, z1], b: [x0, z0], nrm: new Vector3(1, 0, 0) };
  }
}

// height of a ramp cell's floor at one corner
function cornerH(level, c, r, x, z) {
  if (charAt(level, c, r) !== 'v') return edgeHeight(level, c, r, 'n');
  return slopeH(level.ramps[`${c},${r}`], x / CELL - c, z / CELL - r);
}

function mat(scene, name, tex, opts = {}) {
  const m = new StandardMaterial(name, scene);
  if (tex) { m.diffuseTexture = tex.diffuse; m.bumpTexture = tex.normal; m.bumpTexture.level = opts.bump ?? 1; }
  m.specularColor = new Color3(0.08, 0.07, 0.06);
  m.specularPower = 24;
  m.backFaceCulling = false;
  m.maxSimultaneousLights = opts.lights ?? 8;
  if (opts.tint) m.diffuseColor = opts.tint;
  return m;
}

// materials are made once and kept, so a new floor can be built with the same ones
let mats = null, webMat = null;
export function buildLevel(scene, level, zone = 0) {
  const it = buildSteps(scene, level, zone); let r; do r = it.next(); while (!r.done);
  return r.value;
}
export function levelMats(scene) { return mats ||= makeMats(scene); }
// the same in small steps (a generator), so a floor can be built while you walk down to it. zone: which piece of
// the joined-up world (0: everything)
export function buildSteps(scene, level, zone = 0) {
  const M = mats || makeMats(scene);
  mats = M;
  if (level.free) return carveFree(scene, level, M, zone);
  return carve(scene, level, M, zone);
}

// ---- the rooms' own materials (texgen.js). The pictures are worked out in the background; until one is there its
// material is plain grey
const late = new Map();
let worker = null;
function deliver(kind, S, d, n) {
  const L = late.get(kind); if (!L || L.done) return; L.done = true;
  for (const [t, px] of [[L.diffuse, d], [L.normal, n]]) { t.getContext().putImageData(new ImageData(px, S, S), 0, 0); t.update(false); }
}
function lateTex(scene, kind, S = 512) {
  if (late.has(kind)) return late.get(kind);
  const mk = (name, fill) => { const t = new DynamicTexture(name, { width: S, height: S }, scene, true), g = t.getContext(); g.fillStyle = fill; g.fillRect(0, 0, S, S); t.update(false); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 4; return t; };
  const L = { diffuse: mk(kind + '-d', '#4a453c'), normal: mk(kind + '-n', '#8080ff'), done: false };
  late.set(kind, L);
  const here = () => { for (const [k, q] of late) if (!q.done) { const { d, n } = compute(k, S); deliver(k, S, d, n); } };
  try {
    if (worker === null) { worker = new Worker(new URL('./texwork.js', import.meta.url), { type: 'module' }); worker.onmessage = e => deliver(e.data.kind, e.data.S, e.data.d, e.data.n); worker.onerror = () => { worker = false; here(); }; }
    if (worker) worker.postMessage({ kind, S }); else here();
  } catch (e) { worker = false; here(); }
  return L;
}
// wall, floor, ceil: [texture, tint, bump]; us: pictures per 2 m; ribs and vault: how its corridors are roofed
const G3 = (r, g, b) => new Color3(r, g, b);
export const LOOKS = {
  brick: { vault: true, ribs: true, webs: true }, earth: { ribs: 'timber', rough: 'earth' }, cave: { rough: 'cave' },
  ashlar: { wall: ['ashlar'], floor: ['flags'], ceil: ['ashlar', G3(0.6, 0.59, 0.58)], us: 1 / 3, vault: true, ribs: true, webs: true },
  cobble: { wall: ['cobble', G3(0.95, 0.93, 0.9)], floor: ['flags', G3(0.72, 0.68, 0.62)], ceil: ['cobble', G3(0.55, 0.53, 0.5)], us: 0.5, vault: true, webs: true },
  ossuary: { wall: ['ossuary'], floor: ['flags', G3(0.75, 0.7, 0.62)], ceil: ['ashlar', G3(0.5, 0.47, 0.42)], us: 0.62, vault: true, webs: true },
  fresco: { wall: ['fresco'], floor: ['tiles'], ceil: ['ashlar', G3(0.78, 0.68, 0.52)], us: 1 / 3, vault: true, ribs: true },
  mossy: { wall: ['mossy'], floor: ['flags', G3(0.6, 0.72, 0.55)], ceil: ['mossy', G3(0.55, 0.58, 0.55)], us: 0.5, vault: true, ribs: true, wet: true, webs: true },
  marble: { wall: ['marble'], floor: ['marblefloor'], ceil: ['ashlar', G3(0.36, 0.34, 0.36)], us: 1 / 3, vault: true, ribs: true, wet: true },
  basalt: { wall: ['basalt', G3(1.15, 1.1, 1.08), 1.2], floor: ['basalt', G3(0.95, 0.9, 0.88)], ceil: ['basalt', G3(0.75, 0.72, 0.72)], us: 0.4, wet: true },
  ice: { wall: ['ice'], floor: ['ice', G3(0.8, 0.88, 0.94), 0.7], ceil: ['ice', G3(0.62, 0.72, 0.8)], us: 0.4, wet: true },
  tufa: { wall: ['tufa'], floor: ['tufa', G3(0.8, 0.76, 0.7)], ceil: ['tufa', G3(0.62, 0.58, 0.54)], us: 0.45 },
  panel: { wall: ['panel'], floor: ['planks'], ceil: ['planks', G3(0.6, 0.56, 0.52)], us: 1 / 3 },
};
const lookMats = {};
export function matsOf(scene, M, name) {
  if (lookMats[name]) return lookMats[name];
  const L = LOOKS[name] || LOOKS.brick;
  if (!L.wall) return (lookMats[name] = (STYLE_MATS[name] || STYLE_MATS.brick)(M));
  const mk = (part, [tex, tint, bump]) => { const m = mat(scene, `${name}-${part}`, lateTex(scene, tex), { tint, bump: bump ?? 1 }); if (L.wet) { m.specularColor = new Color3(0.3, 0.3, 0.3); m.specularPower = name === 'marble' ? 90 : 40; } return m; };
  return (lookMats[name] = { wall: mk('wall', L.wall), floor: mk('floor', L.floor), ceil: mk('ceil', L.ceil) });
}
// lava gives its own light; ice hangs and lies clear and hard (freemesh.js)
export function lavaMat(scene, M) {
  if (M.lava) return M.lava; const m = M.lava = new StandardMaterial('lavaMat', scene); m.disableLighting = true; m.diffuseColor = m.specularColor = Color3.Black(); m.emissiveTexture = lateTex(scene, 'lava').diffuse; m.emissiveColor = new Color3(0, 0, 0); m.backFaceCulling = false; return m;
}
export function iceMats(scene, M) {
  if (M.icicle) return M; const a = M.icicle = new StandardMaterial('icicleMat', scene); a.diffuseColor = new Color3(0.42, 0.58, 0.68); a.emissiveColor = new Color3(0.03, 0.055, 0.075); a.specularColor = new Color3(0.8, 0.9, 1); a.specularPower = 70; a.maxSimultaneousLights = 6;
  const b = M.lakeice = mat(scene, 'lakeIceMat', lateTex(scene, 'ice'), { tint: new Color3(0.62, 0.8, 0.95), bump: 0.25 }); b.specularColor = new Color3(0.8, 0.88, 1); b.specularPower = 110; return M;
}
// ask for every picture now (the menu is up: there is time)
export function prepareLooks(scene) { for (const k of TEXTURES) lateTex(scene, k); }
function makeMats(scene) {
  const wallTex = makeStone(scene, 'wall'), floorTex = makeStone(scene, 'floor');
  const M = {
    wall: mat(scene, 'wallMat', wallTex),
    floor: mat(scene, 'floorMat', floorTex),
    ceil: mat(scene, 'ceilMat', wallTex, { tint: new Color3(0.62, 0.6, 0.58) }),
    rock: mat(scene, 'rockMat', makeRock(scene), { tint: new Color3(0.8, 0.82, 0.9), bump: 1.0 }),     // the mountain outside
    water: new StandardMaterial('waterMat', scene),
    bone: new StandardMaterial('boneMat', scene),
    dark: new StandardMaterial('darkMat', scene),
    iron: new StandardMaterial('ironMat', scene),
    wood: new StandardMaterial('woodMat', scene),
  };
  M.bone.diffuseTexture = makeBone(scene); M.bone.specularColor = new Color3(0.15, 0.14, 0.12); M.bone.maxSimultaneousLights = 10;
  M.dark.diffuseColor = new Color3(0.02, 0.02, 0.02); M.dark.specularColor = Color3.Black();
  M.iron.diffuseColor = new Color3(0.24, 0.22, 0.2); M.iron.specularColor = new Color3(0.3, 0.28, 0.25);
  M.wood.diffuseColor = new Color3(0.25, 0.15, 0.08); M.wood.specularColor = Color3.Black();
  // dark still water: see-through, glossy, with the stone normal map drifting across it as ripples
  M.water.diffuseColor = new Color3(0.05, 0.09, 0.11); M.water.specularColor = new Color3(1, 0.9, 0.75); M.water.specularPower = 28;
  // a cold sheen that grows toward grazing angles, so the surface reads even where no light falls on it
  M.water.emissiveFresnelParameters = new FresnelParameters({ leftColor: new Color3(0.2, 0.26, 0.32), rightColor: new Color3(0.0, 0.012, 0.018), power: 1.6, bias: 0 });
  M.water.alpha = 0.8; M.water.backFaceCulling = false; M.water.maxSimultaneousLights = 8;
  for (const t of [M.rock.diffuseTexture, M.rock.bumpTexture]) t.uScale = t.vScale = 0.45;   // rock in broad 4-5 m patches
  M.water.bumpTexture = makeRipple(scene); M.water.bumpTexture.level = 0.6; M.water.bumpTexture.uScale = M.water.bumpTexture.vScale = 0.6;
  // what each depth is built of: dressed brick; raw rock banded with earth over a soil floor (roots in the seams);
  // dark wet cave rock with mineral streaks, glistening in the torchlight
  const earthTex = makeSurface(scene, 'earth', { S: 512, strength: 7 }), soilTex = makeSurface(scene, 'soil', { S: 512, strength: 5 }), caveTex = makeSurface(scene, 'cave', { S: 512, strength: 8 });
  M.earthWall = mat(scene, 'earthWallMat', earthTex);
  M.earthCeil = mat(scene, 'earthCeilMat', earthTex, { tint: new Color3(0.75, 0.72, 0.7) });
  M.earthFloor = mat(scene, 'earthFloorMat', soilTex);
  M.caveWall = mat(scene, 'caveWallMat', caveTex, { bump: 1.1 });
  M.caveCeil = mat(scene, 'caveCeilMat', caveTex, { tint: new Color3(0.8, 0.82, 0.86) });
  M.caveFloor = mat(scene, 'caveFloorMat', caveTex, { tint: new Color3(0.78, 0.74, 0.7), bump: 0.8 });
  for (const m of [M.caveWall, M.caveCeil, M.caveFloor]) { m.specularColor = new Color3(0.32, 0.34, 0.38); m.specularPower = 42; }
  // the graveyard: straw-dead grass, a gravel path, grey headstones, black dead trees
  M.grass = mat(scene, 'grassMat', makeSurface(scene, 'grass', { S: 512, strength: 4 }));
  M.path = mat(scene, 'pathMat', makeSurface(scene, 'gravel', { S: 512, strength: 5 }));
  M.headstone = mat(scene, 'headstoneMat', makeRock(scene), { tint: new Color3(0.7, 0.72, 0.74) });
  M.bark = new StandardMaterial('barkMat', scene); M.bark.diffuseColor = new Color3(0.11, 0.09, 0.08); M.bark.specularColor = Color3.Black();
  M.timber = new StandardMaterial('timberMat', scene); M.timber.diffuseColor = new Color3(0.3, 0.2, 0.12); M.timber.specularColor = new Color3(0.04, 0.03, 0.02);
  M.stone = new StandardMaterial('dripMat', scene); M.stone.diffuseColor = new Color3(0.24, 0.25, 0.27); M.stone.specularColor = new Color3(0.4, 0.42, 0.45); M.stone.specularPower = 50;
  // the cold glow of the carved sign over the way down
  M.rune = new StandardMaterial('runeMat', scene); M.rune.diffuseColor = new Color3(0, 0, 0); M.rune.specularColor = Color3.Black();
  M.rune.emissiveColor = new Color3(0.25, 0.75, 0.95); M.rune.disableLighting = true;
  return M;
}

// the materials a floor's walls, floor and roof are made of
const STYLE_MATS = {
  brick: M => ({ wall: M.wall, floor: M.floor, ceil: M.ceil }),
  earth: M => ({ wall: M.earthWall, floor: M.earthFloor, ceil: M.earthCeil }),
  cave: M => ({ wall: M.caveWall, floor: M.caveFloor, ceil: M.caveCeil }),
};
const ROUGH = { earth: { wall: 0.6, ceil: 0.3 }, cave: { wall: 1.0, ceil: 0.65 } };

// small things joined up patch by patch (18 m), so only the patches in view are drawn
export function* patches(list) {
  const by = new Map();
  for (const m of list) { const p = m.getAbsolutePosition(), k = Math.floor(p.x / 18) + ',' + Math.floor(p.z / 18); if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
  for (const l of by.values()) yield Mesh.MergeMeshes(l, true, true);
}
function* carve(scene, level, M, zone) {
  const style = level.style || 'brick';
  const mine = (c, r) => !zone || zoneAt(level, c, r) === zone;
  const lookOf = (c, r) => { const l = level.look?.[r * level.W + c]; return l && LOOKS[l] ? l : style; };
  // the corner of the map this piece lies in
  let R0 = 0, R1 = level.H - 1, C0 = 0, C1 = level.W - 1;
  if (zone) { R0 = C0 = 1e9; R1 = C1 = -1; for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) if (mine(c, r)) { R0 = Math.min(R0, r); R1 = Math.max(R1, r); C0 = Math.min(C0, c); C1 = Math.max(C1, c); } }
  const inner = q => mine(q.c, q.r);
  // which way a vaulted corridor runs through a cell ('z' north-south, 'x' east-west), or null
  const vaultAt = (c, r) => {
    const ch = charAt(level, c, r); if (isWall(level, c, r) || ch === 'v' || isLedge(ch) || isOpen(ch) || isVoid(ch) || isWater(ch) || !LOOKS[lookOf(c, r)].vault) return null;
    const h = edgeHeight(level, c, r, 'n'), up = ceilAt(level, c, r, h) - h; if (up < 2.6 || up > 3.3) return null;
    const ns = isWall(level, c, r - 1) && isWall(level, c, r + 1), ew = isWall(level, c - 1, r) && isWall(level, c + 1, r);
    return ew && !ns ? 'z' : ns && !ew ? 'x' : null;
  };
  const chunks = new Map();
  const chunkOf = (c, r) => {
    const k = `${Math.floor(c / CHUNK)},${Math.floor(r / CHUNK)}`;
    if (!chunks.has(k)) chunks.set(k, { looks: {}, rock: new Builder(), water: new Builder(), timber: new Builder(), iron: new Builder(), grass: new Builder(), path: new Builder() });
    const K = chunks.get(k), l = lookOf(c, r);
    if (!K.looks[l]) { const RG = ROUGH[LOOKS[l].rough]; K.looks[l] = { wall: new Builder(RG && { amp: RG.wall, dir: -1 }), floor: new Builder(), ceil: new Builder(RG && { amp: RG.ceil }), stair: new Builder() }; for (const b of Object.values(K.looks[l])) b.us = LOOKS[l].us || 0.5; }
    // walls: the pattern starts from this cell's own floor
    const L = K.looks[l], v = charAt(level, c, r) === 'v' || isWall(level, c, r) ? 0 : edgeHeight(level, c, r, 'n'); L.wall.vo = v; L.stair.vo = v;
    return { rock: K.rock, water: K.water, timber: K.timber, iron: K.iron, grass: K.grass, path: K.path, wall: L.wall, floor: L.floor, ceil: L.ceil, stair: L.stair };
  };
  // the tops of walls seen from out in the open: { key: [c, r, height] }
  const caps = new Map();
  const indoor = (c, r) => { const ch = charAt(level, c, r); return mine(c, r) && !isWall(level, c, r) && !isOpen(ch) && ch !== '#'; };
  const wallTop = (c, r) => {
    let house = false;
    for (const d of DIRS) if (indoor(c + d.dc, r + d.dr)) house = true;
    if (house) return HOUSE_WALL;
    const edge = c <= 0 || r <= 0 || c >= level.W - 1 || r >= level.H - 1;
    return edge ? YARD_WALL : 1.2 + hash3(c, r, 5) * 1.0;      // the broken walls inside the graveyard: lower, uneven
  };
  const rand = rng(42 + zone);
  const decor = [];             // small meshes merged at the end
  const nichePlaces = [];
  const torchPlaces = [];
  const webs = [];

  const cliffs = [], stairs = [], stairBits = [];
  for (let r = R0; r <= R1; r++) { if (zone && r % 3 === 0) yield; for (let c = C0; c <= C1; c++) {
    if (!mine(c, r)) continue;
    const here = charAt(level, c, r);
    if (isVoid(here)) {
      // open air: the mountain's faces round it drop away far below (seen from the ledge)
      const B = chunkOf(c, r);
      for (const d of DIRS) {
        const nc = c + d.dc, nr = r + d.dr, nch = charAt(level, nc, nr);
        if (!isWall(level, nc, nr) || nc < 0 || nr < 0 || nc >= level.W || nr >= level.H) continue;   // past the map's edge: open sky
        const e = edgeOf(c, r, d);
        B.rock.quad(new Vector3(e.a[0], -40, e.a[1]), new Vector3(e.b[0], -40, e.b[1]), new Vector3(e.b[0], SKY, e.b[1]), new Vector3(e.a[0], SKY, e.a[1]), e.nrm);
      }
      continue;
    }
    if (isWall(level, c, r)) continue;
    const B = chunkOf(c, r);
    const open = isOpen(here);
    const ledge = isLedge(here) || open;          // (no roof, no ribs, no webs)
    const ceilC = (x, z, h) => ceilAt(level, c, r, h);
    const x0 = c * CELL, x1 = x0 + CELL, z0 = r * CELL, z1 = z0 + CELL;
    const h00 = cornerH(level, c, r, x0, z0), h10 = cornerH(level, c, r, x1, z0);
    const h11 = cornerH(level, c, r, x1, z1), h01 = cornerH(level, c, r, x0, z1);
    const look = LOOKS[lookOf(c, r)], vault = vaultAt(c, r);
    if (here === 'v') steps(B.floor, level.ramps[`${c},${r}`], x0, z0);
    else (open ? (here === 'j' ? B.path : B.grass) : ledge ? B.rock : B.floor).quad(new Vector3(x0, h00, z0), new Vector3(x1, h10, z0), new Vector3(x1, h11, z1), new Vector3(x0, h01, z1), new Vector3(0, 1, 0));
    const c00 = ceilC(x0, z0, h00), c10 = ceilC(x1, z0, h10), c11 = ceilC(x1, z1, h11), c01 = ceilC(x0, z1, h01);
    if (vault) vaultRoof(B, vault, x0, z0, h00, c00, look, [vaultAt(c, r - (vault === 'z')) === vault && vaultAt(c - (vault === 'x'), r - (vault === 'z')) === vault, vaultAt(c + (vault === 'x'), r + (vault === 'z')) === vault]);
    else if (!ledge) {
      // a rough roof keeps its edges where the next cell's roof is at another height (so no gap opens between them)
      const step = (dc, dr) => { const nc = c + dc, nr = r + dr; return !isWall(level, nc, nr) && Math.abs(ceilAt(level, nc, nr, edgeHeight(level, nc, nr, 'n')) - c00) > 0.01; };
      B.ceil.quad(new Vector3(x0, c00, z0), new Vector3(x1, c10, z0), new Vector3(x1, c11, z1), new Vector3(x0, c01, z1), new Vector3(0, -1, 0), 0.5,
        flatCeilAt(c00, c10, c11, c01) ? [step(-1, 0), step(1, 0), step(0, -1), step(0, 1)] : false);
    }
    if (isWater(here)) B.water.quad(new Vector3(x0, waterAt(level, c, r), z0), new Vector3(x1, waterAt(level, c, r), z0), new Vector3(x1, waterAt(level, c, r), z1), new Vector3(x0, waterAt(level, c, r), z1), new Vector3(0, 1, 0), 0.25);
    const ceilMid = (c00 + c10 + c11 + c01) / 4, flatCeil = Math.max(c00, c10, c11, c01) - Math.min(c00, c10, c11, c01) < 0.05;

    let wallSides = 0;
    for (const d of DIRS) {
      const nc = c + d.dc, nr = r + d.dr, nch = charAt(level, nc, nr);
      const e = edgeOf(c, r, d);
      const ha = cornerH(level, c, r, e.a[0], e.a[1]), hb = cornerH(level, c, r, e.b[0], e.b[1]);
      const dip = here === 'v' ? 0.3 : 0;       // (behind the steps)
      const A = (y) => new Vector3(e.a[0], y, e.a[1]), Bv = (y) => new Vector3(e.b[0], y, e.b[1]);
      const ca = ceilC(e.a[0], e.a[1], ha), cb = ceilC(e.b[0], e.b[1], hb);
      if (isVoid(nch)) {
        // the ledge's edge: the cliff drops away below it, and a broken lip of stones along the top
        B.rock.quad(A(-40), Bv(-40), Bv(hb), A(ha), e.nrm.scale(-1));
        cliffs.push({ e, h: Math.min(ha, hb) });
        continue;
      }
      if (isWall(level, nc, nr)) {
        wallSides++;
        if (open) {
          // out in the graveyard: a wall only so high, capped on top
          const top = Math.min(ha, hb) + wallTop(nc, nr);
          B.wall.quad(A(ha), Bv(hb), Bv(top), A(top), e.nrm, 0.5, false);
          const k = nc + ',' + nr; if (!caps.has(k) || caps.get(k)[2] < top) caps.set(k, [nc, nr, top]);
        } else if (nch === 'N') {
          wallWithNiches(B.wall, e, ha, hb, nichePlaces, Math.min(ca, cb));
        } else if (nch === 'D' || nch === 'U') {
          stairway(B.stair, e, ha, Math.min(ca, cb), nch === 'D', stairBits, scene, M);
          stairs.push({ c: nc, r: nr, down: nch === 'D', x: (e.a[0] + e.b[0]) / 2, z: (e.a[1] + e.b[1]) / 2, h: ha, nx: e.nrm.x, nz: e.nrm.z });
        } else if (ledge) {
          B.rock.quad(A(ha), Bv(hb), Bv(cb), A(ca), e.nrm);
        } else {
          // raw rock stays put where the wall turns a corner (the faces round it bulge their own ways), at the floor
          // and under the roof; along a straight wall it runs on unbroken from one cell to the next
          const ends = [e.a, e.b].map(p => {
            const lc = Math.sign(Math.round(p[0] - (e.a[0] + e.b[0]) / 2)), lr = Math.sign(Math.round(p[1] - (e.a[1] + e.b[1]) / 2));
            return !isWall(level, c + lc, r + lr) && isWall(level, c + lc + d.dc, r + lr + d.dr) && Math.abs(edgeHeight(level, c + lc, r + lr, 'n') - edgeHeight(level, c, r, 'n')) < 0.01 ? 0 : 1;
          });
          B.wall.quad(A(ha - dip), Bv(hb - dip), Bv(cb), A(ca), e.nrm, 0.5, [ends[0], ends[1], 0, 1], true);
        }
        if (nch === 'T' && !torchPlaces.some(t => t.c === nc && t.r === nr)) {
          const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
          torchPlaces.push({ c: nc, r: nr, x: mx, z: mz, h: (ha + hb) / 2, nrm: e.nrm });
        }
      } else {
        // riser where the neighbour's floor is higher than ours along this edge
        const na = cornerH(level, nc, nr, e.a[0], e.a[1]), nb = cornerH(level, nc, nr, e.b[0], e.b[1]);
        if (na > ha + 0.01 || nb > hb + 0.01) B.wall.quad(A(ha), Bv(hb), Bv(nb), A(na), e.nrm, 0.5, [1, 1, 1, 1]);
        // and where the neighbour's roof is higher than ours (the cave mouth onto the open ledge), close the gap above
        // (a doorway out into the graveyard: only up to the top of the building's wall)
        const nca = ceilAt(level, nc, nr, na), ncb = ceilAt(level, nc, nr, nb);
        if (isOpen(nch) && !open) B.wall.quad(A(ca), Bv(cb), Bv(ha + HOUSE_WALL), A(ha + HOUSE_WALL), e.nrm.scale(-1), 0.5, false);
        else if (nca > ca + 0.01 || ncb > cb + 0.01) (isLedge(nch) ? B.rock : B.wall).quad(A(ca), Bv(cb), Bv(ncb), A(nca), e.nrm.scale(-1), 0.5, [1, 1, 1, 1]);
      }
    }
    // stone ribs across corridors: every corridor cell gets an arch (two pilasters and a beam)
    const ns = isWall(level, c, r - 1) && isWall(level, c, r + 1);
    const ew = isWall(level, c - 1, r) && isWall(level, c + 1, r);
    const hc = edgeHeight(level, c, r, 'n');
    const RC = ceilMid;
    // (in the burrows: timber props instead, every other cell, standing clear of the bulging rock; none in the caves)
    const prop = look.ribs === 'timber', RB = prop ? B.timber : B.wall, inset = prop ? 0.42 : 0.09, beam = prop ? 0.13 : 0.12;
    if (vault || !look.ribs || RC - hc > 4.6 || ledge || !flatCeil || (prop && (c + r) % 2)) { /* no ribs under the sky, a sloping roof, or in a cave */ }
    else if (ew && !ns) {           // corridor runs north-south: rib spans east-west
      const zc = (z0 + z1) / 2, hm = (h00 + h01) / 2, top = RC - (prop ? 0.18 : 0);
      RB.box((x0 + x1) / 2, top - beam, zc, CELL / 2 - inset + 0.09, beam, prop ? 0.12 : 0.22);
      RB.box(x0 + inset, (hm + top) / 2, zc, 0.09, (top - hm) / 2, prop ? 0.11 : 0.22);
      RB.box(x1 - inset, (hm + top) / 2, zc, 0.09, (top - hm) / 2, prop ? 0.11 : 0.22);
    } else if (ns && !ew) {    // corridor runs east-west
      const xc = (x0 + x1) / 2, top = RC - (prop ? 0.18 : 0);
      RB.box(xc, top - beam, (z0 + z1) / 2, prop ? 0.12 : 0.22, beam, CELL / 2 - inset + 0.09);
      RB.box(xc, (hc + top) / 2, z0 + inset, prop ? 0.11 : 0.22, (top - hc) / 2, 0.09);
      RB.box(xc, (hc + top) / 2, z1 - inset, prop ? 0.11 : 0.22, (top - hc) / 2, 0.09);
    }
    // cobwebs in some ceiling corners where two walls meet
    if (wallSides >= 2 && !ledge && !vault && look.webs && flatCeil && rand() < 0.45) {
      const corners = [];
      if (isWall(level, c, r - 1) && isWall(level, c - 1, r)) corners.push([x0, z0, 0]);
      if (isWall(level, c, r - 1) && isWall(level, c + 1, r)) corners.push([x1, z0, 1]);
      if (isWall(level, c, r + 1) && isWall(level, c + 1, r)) corners.push([x1, z1, 2]);
      if (isWall(level, c, r + 1) && isWall(level, c - 1, r)) corners.push([x0, z1, 3]);
      if (corners.length) webs.push([...corners[Math.floor(rand() * corners.length)], ceilMid]);
    }
  } }

  // wall tops round the graveyard
  for (const [c, r, top] of caps.values()) {
    const x0 = c * CELL, z0 = r * CELL, B = chunkOf(c, r);
    B.wall.quad(new Vector3(x0, top, z0), new Vector3(x0 + CELL, top, z0), new Vector3(x0 + CELL, top, z0 + CELL), new Vector3(x0, top, z0 + CELL), new Vector3(0, 1, 0), 0.5, false);
  }

  const meshes = [], waters = [];
  if (zone) for (const b of level.world?.rails || []) if (b.zone === zone) railing(chunkOf(b.c, b.r).iron, b);
  for (const [k, B] of chunks) {
    yield;
    const all = ['rock', 'water', 'timber', 'iron', 'grass', 'path'].map(part => [part, B[part], M[part]]);
    for (const [l, L] of Object.entries(B.looks)) { const SM = matsOf(scene, M, l); all.push(['wall', L.wall, SM.wall], ['floor', L.floor, SM.floor], ['ceil', L.ceil, SM.ceil], ['stair', L.stair, SM.wall]); }
    for (const [part, b, material] of all) {
      const m = b.mesh(`${part}-${k}`, scene, material);
      if (!m) continue;
      if (part === 'water') { m.isPickable = false; m.metadata = null; waters.push(m); }   // bolts go through the water
      meshes.push(m);
    }
  }

  // --- decor ---
  // skulls and bones in the niches
  for (const n of nichePlaces) {
    const count = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i++) {
      const t = 0.2 + rand() * 0.6;
      const x = n.ax + (n.bx - n.ax) * t + n.nx * (-0.3 - rand() * 0.25);
      const z = n.az + (n.bz - n.az) * t + n.nz * (-0.3 - rand() * 0.25);
      if (rand() < 0.55) decor.push(...skullMeshes(scene, x, n.y, z, rand() * Math.PI * 2));
      else decor.push(...boneMeshes(scene, x, n.y, z, rand, 2));
    }
  }
  // bone piles on the floor
  yield;
  let nb = 0;
  for (const b of level.bones.filter(inner)) {
    yield;
    const { x, z } = cellCenter(b.c, b.r), h = edgeHeight(level, b.c, b.r, 'n');
    decor.push(...boneMeshes(scene, x, h, z, rand, 14, 0.8));
    for (let i = 0; i < 3; i++) decor.push(...skullMeshes(scene, x + (rand() - 0.5) * 1.2, h, z + (rand() - 0.5) * 1.2, rand() * 6.3, rand() * 0.8));
  }
  // scattered bones everywhere else
  for (let r = R0; r <= R1; r++) for (let c = C0; c <= C1; c++) {
    const ch = charAt(level, c, r);
    if (c === C0 && r % 3 === 0) yield;
    if (!mine(c, r) || isWall(level, c, r) || ch === 'v' || ch === 'W' || isVoid(ch) || ch === 'Y' || ch === 'q' || rand() > (isOpen(ch) ? 0.08 : 0.3)) continue;
    const { x, z } = cellCenter(c, r), h = edgeHeight(level, c, r, 'n');
    decor.push(...boneMeshes(scene, x + (rand() - 0.5) * 2, h, z + (rand() - 0.5) * 2, rand, 1 + Math.floor(rand() * 2), 0.3));
  }
  yield;
  const decorStone = {}, stoneOf = (c, r) => (decorStone[lookOf(c, r)] ||= []);
  for (const p of level.pillars.filter(inner)) {
    if (++nb % 6 === 0) yield;
    const { x, z } = cellCenter(p.c, p.r), h = edgeHeight(level, p.c, p.r, 'n');
    const top = ceilAt(level, p.c, p.r, h);
    const col = MeshBuilder.CreateCylinder('pillar', { diameter: PILLAR_R * 2, height: top - h, tessellation: 14 }, scene);
    col.position.set(x, (h + top) / 2, z);
    const base = MeshBuilder.CreateBox('pbase', { width: 1.2, depth: 1.2, height: 0.35 }, scene); base.position.set(x, h + 0.175, z);
    const cap = MeshBuilder.CreateBox('pcap', { width: 1.2, depth: 1.2, height: 0.3 }, scene); cap.position.set(x, top - 0.15, z);
    // (the pattern keeps its size however tall the pillar)
    const uv = col.getVerticesData('uv'), us = LOOKS[lookOf(p.c, p.r)].us || 0.5; for (let i = 0; i < uv.length; i += 2) { uv[i] *= 3 * us; uv[i + 1] *= (top - h) * us; } col.setVerticesData('uv', uv);
    stoneOf(p.c, p.r).push(col, base, cap);
  }
  for (const t of level.tombs.filter(inner)) {
    const { x, z } = cellCenter(t.c, t.r), h = edgeHeight(level, t.c, t.r, 'n');
    const body = MeshBuilder.CreateBox('tomb', { width: TOMB.hx * 2, depth: TOMB.hz * 2, height: TOMB.h }, scene); body.position.set(x, h + TOMB.h / 2, z);
    const lid = MeshBuilder.CreateBox('lid', { width: TOMB.hx * 2 + 0.12, depth: TOMB.hz * 2 + 0.12, height: 0.14 }, scene);
    lid.position.set(x + 0.05, h + TOMB.h + 0.07, z - 0.04); lid.rotation.y = 0.04;
    const effigy = MeshBuilder.CreateBox('effigy', { width: 0.4, depth: 1.5, height: 0.14 }, scene); effigy.position.set(x, h + TOMB.h + 0.2, z + 0.1);
    const head = MeshBuilder.CreateSphere('effigyHead', { diameter: 0.28, segments: 8 }, scene); head.position.set(x, h + TOMB.h + 0.25, z - 0.8);
    stoneOf(t.c, t.r).push(body, lid, effigy, head);
  }
  const lipStones = [];
  for (const { e, h } of cliffs) {
    const n = 7;
    for (let i = 0; i < n; i++) {
      if (rand() < 0.25) continue;                 // broken: gaps in the lip
      const t = (i + 0.5) / n, sz = 0.25 + rand() * 0.3;
      const st = MeshBuilder.CreateSphere('lip', { diameter: 1, segments: 2 }, scene);     // a low-poly lump of rock
      st.scaling.set(sz * (1.3 + rand()), sz * (0.7 + rand() * 0.6), sz * (1 + rand() * 0.5));
      st.position.set(e.a[0] + (e.b[0] - e.a[0]) * t + e.nrm.x * 0.25, h + sz * 0.3, e.a[1] + (e.b[1] - e.a[1]) * t + e.nrm.z * 0.25);
      st.rotation.set(rand() * 0.3, rand() * 3, rand() * 0.3);
      lipStones.push(st);
    }
  }
  if (lipStones.length) {
    const m = Mesh.MergeMeshes(lipStones, true, true);
    m.material = M.rock; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); meshes.push(m);
  }
  for (const [l, list] of Object.entries(decorStone)) for (const m of patches(list)) {
    m.material = matsOf(scene, M, l).wall; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); meshes.push(m); yield;
  }
  yield;
  const span = [C0, R0, C1, R1];
  if (level.surface) meshes.push(...graveyard(scene, level, M, rand, span, mine));
  const rocky = new Set(); for (let r = R0; r <= R1; r++) for (let c = C0; c <= C1; c++) if (mine(c, r) && ROUGH[lookOf(c, r)]) rocky.add(lookOf(c, r));
  for (const l of rocky) meshes.push(...rockDecor(scene, level, M, matsOf(scene, M, l), l, rand, span, (c, r) => mine(c, r) && lookOf(c, r) === l));
  const lamps = [];
  if (zone && level.world) { yield; meshes.push(...yield* buildProps(scene, level, zone, M, matsOf)); for (const q of level.world.glows) if (q.zone === zone) lamps.push(makeGlow(scene, level, q, lamps.length)); }
  yield;
  for (const m of patches(decor)) { m.material = M.bone; m.isPickable = false; m.freezeWorldMatrix(); meshes.push(m); yield; }
  for (const m of stairBits) { m.freezeWorldMatrix(); meshes.push(m); }
  // webs
  if (!webMat) {
    webMat = new StandardMaterial('webMat', scene);
    webMat.diffuseTexture = makeWeb(scene); webMat.useAlphaFromDiffuseTexture = true; webMat.backFaceCulling = false;
    webMat.specularColor = Color3.Black(); webMat.emissiveColor = new Color3(0.05, 0.05, 0.05);
  }
  for (const [x, z, k, roof] of webs) {
    const w = MeshBuilder.CreatePlane('web', { size: 1.1 }, scene);
    // a quarter-web hung diagonally across the corner, its point in the corner
    const sx = k === 0 || k === 3 ? 1 : -1, sz = k === 0 || k === 1 ? 1 : -1;
    w.position.set(x + sx * 0.32, roof - 0.32, z + sz * 0.32);
    w.rotation.y = Math.atan2(sx, sz) + Math.PI / 4 * 0;
    w.lookAt(new Vector3(x + sx * 2, roof - 0.32, z + sz * 2));
    w.rotation.z = Math.PI / 4;
    w.material = webMat; w.isPickable = false; w.freezeWorldMatrix();
  }

  yield;
  const torches = [];
  for (const t of torchPlaces) { torches.push(makeTorch(scene, t, M, torches.length + zone * 50)); yield; }
  torches.push(...lamps);
  return { meshes, torches, M, waters, stairs, chunkSize: CHUNK * CELL };
}

// a stairway cut into the wall cell behind edge e: an opening in the wall face, and steps going down into the dark
// (the way on) or up (the way you came), inside the wall cell
const flatCeilAt = (...cs) => Math.max(...cs) - Math.min(...cs) < 0.05;

// the graveyard's furniture: headstones in rows over the grass (leaning, some broken, a few tall pointed ones), and bare
// black trees with crooked branches
function graveyard(scene, level, M, rand, [C0, R0, C1, R1], mine) {
  const stones = [], wood = [];
  for (let r = R0; r <= R1; r++) for (let c = C0; c <= C1; c++) {
    if (!mine(c, r)) continue;
    if (charAt(level, c, r) !== 'y' || rand() < 0.35) continue;
    if (level.start && Math.abs(level.start.c - c) + Math.abs(level.start.r - r) < 2) continue;
    const n = 1 + Math.floor(rand() * 2), rowYaw = (rand() - 0.5) * 0.25;
    for (let i = 0; i < n; i++) {
      const x = c * CELL + 0.6 + (i + 0.5) * (1.8 / n) + (rand() - 0.5) * 0.3, z = r * CELL + 0.7 + rand() * 1.2;
      const kind = rand(), lean = (rand() - 0.5) * 0.35, w = 0.45 + rand() * 0.2, hgt = 0.55 + rand() * 0.45;
      const parts = [];
      if (kind < 0.18) {
        // a tall pointed stone
        const post = MeshBuilder.CreateBox('gx', { width: 0.12, height: hgt + 0.35, depth: 0.12 }, scene); post.position.y = (hgt + 0.35) / 2;
        const tip = MeshBuilder.CreateCylinder('gx', { diameterTop: 0, diameterBottom: 0.17, height: 0.2, tessellation: 4 }, scene); tip.rotation.y = Math.PI / 4; tip.position.y = hgt + 0.45;
        parts.push(post, tip);
      } else {
        const slab = MeshBuilder.CreateBox('gs', { width: w, height: hgt, depth: 0.13 }, scene); slab.position.y = hgt / 2;
        parts.push(slab);
        // a rounded top: a disc half sunk into the slab
        if (kind < 0.7) { const top = MeshBuilder.CreateCylinder('gt', { diameter: w, height: 0.13, tessellation: 16 }, scene); top.rotation.x = Math.PI / 2; top.position.y = hgt; parts.push(top); }
      }
      const g = Mesh.MergeMeshes(parts, true, true);
      g.position.set(x, -0.05, z); g.rotation.set(lean * 0.6, rowYaw + (rand() - 0.5) * 0.15, lean);
      stones.push(g);
      // a low mound in front of it
      const mound = MeshBuilder.CreateSphere('gm', { diameter: 1, segments: 6 }, scene);
      mound.scaling.set(0.55, 0.16, 1.5); mound.position.set(x, -0.02, z + 0.85); mound.rotation.y = rowYaw;
      wood.push(mound);
    }
  }
  const out = [];
  if (stones.length) { const m = Mesh.MergeMeshes(stones, true, true); m.material = M.headstone; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); out.push(m); }
  if (wood.length) { const m = Mesh.MergeMeshes(wood, true, true); m.material = M.grass; m.isPickable = false; m.freezeWorldMatrix(); out.push(m); }
  // dead trees: a trunk that forks into crooked branches, twigs on the ends
  const bark = [];
  for (const t of level.trees) {
    const { x, z } = cellCenter(t.c, t.r);
    const H = 3.6 + rand() * 1.6;
    const trunk = MeshBuilder.CreateCylinder('tr', { height: H, diameterTop: 0.14, diameterBottom: TREE_R * 2.2, tessellation: 9 }, scene);
    trunk.position.set(x, H / 2 - 0.1, z); trunk.rotation.z = (rand() - 0.5) * 0.1;
    bark.push(trunk);
    const nb = 4 + Math.floor(rand() * 3);
    for (let i = 0; i < nb; i++) {
      const a = i / nb * Math.PI * 2 + rand() * 0.8, y = H * (0.45 + rand() * 0.45), L = 1.1 + rand() * 1.3, up = 0.5 + rand() * 0.6;
      const br = MeshBuilder.CreateCylinder('br', { height: L, diameterTop: 0.03, diameterBottom: 0.12, tessellation: 6 }, scene);
      const dir = new Vector3(Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up));
      br.position.set(x + dir.x * L / 2, y + dir.y * L / 2, z + dir.z * L / 2);
      // (a cylinder stands along y: aim its z at dir, then tip it forward so y points there instead)
      br.lookAt(br.position.add(dir)); br.rotation.x += Math.PI / 2;
      bark.push(br);
      const tw = MeshBuilder.CreateCylinder('tw', { height: L * 0.5, diameterTop: 0.01, diameterBottom: 0.05, tessellation: 5 }, scene);
      const d2 = new Vector3(dir.x + (rand() - 0.5), dir.y + 0.4, dir.z + (rand() - 0.5)).normalize(), tip = br.position.add(dir.scale(L * 0.45));
      tw.position = tip.add(d2.scale(L * 0.25)); tw.lookAt(tw.position.add(d2)); tw.rotation.x += Math.PI / 2;
      bark.push(tw);
    }
  }
  if (bark.length) { const m = Mesh.MergeMeshes(bark, true, true); m.material = M.bark; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); out.push(m); }
  return out;
}

// the raw rock below the brick: rubble heaped against the walls; in the caves, stalactites hanging from the roof
// and stalagmites rising under them, wet and dark
function rockDecor(scene, level, M, SM, style, rand, [C0, R0, C1, R1], mine) {
  const lumps = [], drips = [];
  for (let r = R0; r <= R1; r++) for (let c = C0; c <= C1; c++) {
    if (!mine(c, r)) continue;
    if (isWall(level, c, r)) continue;
    const ch = charAt(level, c, r), h = edgeHeight(level, c, r, 'n'), top = ceilAt(level, c, r, h);
    const { x, z } = cellCenter(c, r);
    // rubble along the foot of the walls
    for (const d of DIRS) {
      if (!isWall(level, c + d.dc, r + d.dr) || rand() > 0.35 || isWater(ch)) continue;
      const e = edgeOf(c, r, d), t = 0.2 + rand() * 0.6, sz = 0.2 + rand() * 0.35;
      const st = MeshBuilder.CreateSphere('rub', { diameter: 1, segments: 3 }, scene);
      st.scaling.set(sz * (1.2 + rand()), sz * (0.6 + rand() * 0.5), sz * (1 + rand() * 0.6));
      st.position.set(e.a[0] + (e.b[0] - e.a[0]) * t + e.nrm.x * 0.35, h + sz * 0.15, e.a[1] + (e.b[1] - e.a[1]) * t + e.nrm.z * 0.35);
      st.rotation.set(rand(), rand() * 6, rand());
      lumps.push(st);
    }
    if (style !== 'cave' || rand() > 0.55) continue;
    // stalactites in clusters; a stalagmite under some (not in the water, not where you walk in the middle)
    const n = 1 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) {
      const px = x + (rand() - 0.5) * 2.4, pz = z + (rand() - 0.5) * 2.4, L = 0.3 + rand() * 0.9, d = 0.12 + rand() * 0.16;
      const s = MeshBuilder.CreateCylinder('stal', { height: L, diameterTop: d, diameterBottom: 0, tessellation: 6 }, scene);
      s.position.set(px, top - L / 2 + 0.05, pz); s.rotation.set((rand() - 0.5) * 0.1, rand() * 6, (rand() - 0.5) * 0.1);
      drips.push(s);
      if (!isWater(ch) && rand() < 0.3 && Math.hypot(px - x, pz - z) > 0.8) {
        const L2 = 0.25 + rand() * 0.6, m = MeshBuilder.CreateCylinder('stag', { height: L2, diameterTop: 0.02, diameterBottom: d * 1.6, tessellation: 6 }, scene);
        m.position.set(px, h + L2 / 2 - 0.02, pz); drips.push(m);
      }
    }
  }
  const out = [];
  if (lumps.length) { const m = Mesh.MergeMeshes(lumps, true, true); m.material = SM.wall; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); out.push(m); }
  if (drips.length) { const m = Mesh.MergeMeshes(drips, true, true); m.material = M.stone; m.isPickable = false; m.freezeWorldMatrix(); out.push(m); }
  return out;
}

// stone steps over a slope: the way down is d, from top to bottom across the cell
function steps(B, rp, x0, z0) {
  const n = Math.max(2, Math.round((rp.top - rp.bottom) / 0.19)), dy = (rp.top - rp.bottom) / n, S = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[rp.d];
  // t: 0..1 the way down, s: across
  const P = (t, s, y) => new Vector3(x0 + (S[0] ? (S[0] > 0 ? t : 1 - t) : s) * CELL, y, z0 + (S[1] ? (S[1] > 0 ? t : 1 - t) : s) * CELL), out = new Vector3(S[0], 0, S[1]), side = new Vector3(Math.abs(S[1]), 0, Math.abs(S[0]));
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, y = rp.top - (i + 0.5) * dy;
    B.face(P(a, 0, y), P(a, 1, y), P(b, 1, y), P(b, 0, y), new Vector3(0, 1, 0));
    B.face(P(a, 0, y), P(a, 1, y), P(a, 1, y + (i ? dy : dy / 2)), P(a, 0, y + (i ? dy : dy / 2)), out);
    for (const e of [0, 1]) B.face(P(a, e, y - 0.35), P(b, e, y - 0.35), P(b, e, y), P(a, e, y), side.scale(e ? 1 : -1));
  }
  B.face(P(1, 0, rp.bottom), P(1, 1, rp.bottom), P(1, 1, rp.bottom + dy / 2), P(1, 0, rp.bottom + dy / 2), out);
}
// a round vault over a corridor cell, with a stone rib across its middle; joined: whether it runs on at either end
function vaultRoof(B, dir, x0, z0, h, top, look, joined) {
  const N = 8, spring = Math.min(h + 1.95, top - 0.6), rise = top - 0.02 - spring, half = CELL / 2, us = B.ceil.us, W = B.wall;
  const P = (a, l, k = 1) => { const s = half - Math.cos(a) * half * k, y = spring + Math.sin(a) * rise * k; return dir === 'z' ? new Vector3(x0 + s, y, z0 + l) : new Vector3(x0 + l, y, z0 + s); };
  const nrm = a => { const s = Math.cos(a), y = -Math.sin(a); return dir === 'z' ? new Vector3(s, y, 0) : new Vector3(0, y, s); };
  const along = dir === 'z' ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0), w0 = dir === 'z' ? z0 : x0, arc = 4.1;
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI, b = (i + 1) / N * Math.PI, u = i / N * arc * us, v = (i + 1) / N * arc * us;
    B.ceil.patch([P(a, 0), P(b, 0), P(b, CELL), P(a, CELL)], [nrm(a), nrm(b), nrm(b), nrm(a)], [[w0 * us, u], [w0 * us, v], [(w0 + CELL) * us, v], [(w0 + CELL) * us, u]]);
    // the end wall over the arch, where the corridor opens into a room
    [0, CELL].forEach((l, e) => { if (joined[e]) return; const p = P(a, l), q = P(b, l), up = o => new Vector3(o.x, top + 0.001, o.z); W.face(p, q, up(q), up(p), along.scale(e ? 1 : -1)); });
    if (!look.ribs) continue;
    const l0 = CELL / 2 - 0.22, l1 = CELL / 2 + 0.22, k = 0.9;
    W.patch([P(a, l0, k), P(b, l0, k), P(b, l1, k), P(a, l1, k)], [nrm(a), nrm(b), nrm(b), nrm(a)], [[0, u], [0, v], [0.44 * W.us, v], [0.44 * W.us, u]]);
    for (const [l, s] of [[l0, -1], [l1, 1]]) W.patch([P(a, l, k), P(b, l, k), P(b, l), P(a, l)], [along.scale(s)], [[0, u], [0, v], [0.1, v], [0.1, u]]);
  }
  if (look.ribs) for (const s of [0.075, CELL - 0.075]) { const c = CELL / 2; W.box(dir === 'z' ? x0 + s : x0 + c, (h + spring + 0.05) / 2, dir === 'z' ? z0 + c : z0 + s, dir === 'z' ? 0.075 : 0.22, (spring + 0.05 - h) / 2, dir === 'z' ? 0.22 : 0.075); }
}
// an iron railing along the drop of a stairwell, following the stair down
function railing(B, b) {
  const x0 = b.c * CELL, z0 = b.r * CELL, e = 0.07, rp = b.h1 !== b.h0;
  // the edge from p (t = 0) to q (t = 1), and the floor's height along it
  const at = t => b.ix ? [b.ix > 0 ? x0 + CELL - e : x0 + e, z0 + t * CELL] : [x0 + t * CELL, z0 + e];
  const down = b.ix > 0 ? 1 : b.ix < 0 ? -1 : 1, H = t => rp ? b.h1 + (b.h0 - b.h1) * (down > 0 ? t : 1 - t) : b.h0, V = (t, y) => { const [x, z] = at(t); return new Vector3(x, H(t) + y, z); };
  for (let i = 0; i <= 12; i++) { const t = i / 12, post = i % 6 === 0; B.bar(V(t, post ? -0.1 : 0.12), V(t, post ? 0.98 : 0.9), post ? 0.055 : 0.02, post ? 0.055 : 0.02); }
  B.bar(V(0, 0.92), V(1, 0.92), 0.06, 0.035); B.bar(V(0, 0.12), V(1, 0.12), 0.03, 0.03);
}

function stairway(B, e, h, roof, down, bits, scene, M) {
  const [ax, az] = e.a, [bx, bz] = e.b, n = e.nrm;
  const P = (t, y, depth = 0) => new Vector3(ax + (bx - ax) * t - n.x * depth, y, az + (bz - az) * t - n.z * depth);
  const hw = 0.8 / CELL, t0 = 0.5 - hw, t1 = 0.5 + hw, ho = Math.min(2.4, roof - h - 0.3), top = h + ho;
  // the wall face round the opening
  B.quad(P(0, h), P(t0, h), P(t0, roof), P(0, roof), n);
  B.quad(P(t1, h), P(1, h), P(1, roof), P(t1, roof), n);
  B.quad(P(t0, top), P(t1, top), P(t1, roof), P(t0, roof), n);
  const side = new Vector3(bx - ax, 0, bz - az).normalize();
  const D = 2.8, steps = 7, rise = down ? -0.24 : 0.22, run = D / steps;
  const lo = h + Math.min(0, rise * steps) - 0.2, hi = top + Math.max(0, rise * steps);
  // sides and roof of the stairwell
  B.quad(P(t0, lo, 0), P(t0, lo, D), P(t0, hi, D), P(t0, hi, 0), side);
  B.quad(P(t1, lo, 0), P(t1, lo, D), P(t1, hi, D), P(t1, hi, 0), side.scale(-1));
  const roofAt = k => top + Math.max(0, rise * k);
  B.quad(P(t0, roofAt(0), 0), P(t1, roofAt(0), 0), P(t1, roofAt(steps), D), P(t0, roofAt(steps), D), new Vector3(0, -1, 0));
  // the steps: a tread and a riser each
  for (let k = 0; k < steps; k++) {
    const y = h + rise * (k + (down ? 1 : 1)), d0 = k * run, d1 = (k + 1) * run, yPrev = h + rise * k;
    B.quad(P(t0, y, d0), P(t1, y, d0), P(t1, y, d1), P(t0, y, d1), new Vector3(0, 1, 0));
    B.quad(P(t0, Math.min(y, yPrev), d0), P(t1, Math.min(y, yPrev), d0), P(t1, Math.max(y, yPrev), d0), P(t0, Math.max(y, yPrev), d0), n);
  }
  // darkness at the end
  const back = MeshBuilder.CreatePlane('stairDark', { width: 2 * hw * CELL, height: hi - lo }, scene);
  const mid = P(0.5, (lo + hi) / 2, D - 0.02);
  back.position.copyFrom(mid); back.lookAt(mid.add(new Vector3(-n.x, 0, -n.z)));
  back.material = M.dark; back.isPickable = false; bits.push(back);
  if (down) {
    // a carved sign glowing over the way down, so it can be found in the dark
    const sign = MeshBuilder.CreateBox('stairRune', { width: 0.9, height: 0.07, depth: 0.03 }, scene);
    const sp = P(0.5, top + 0.18, -0.01);
    sign.position.copyFrom(sp); sign.lookAt(sp.add(new Vector3(n.x, 0, n.z)));
    sign.material = M.rune; sign.isPickable = false; bits.push(sign);
    for (const sx of [-1, 1]) {
      const dot = MeshBuilder.CreateBox('stairRune', { width: 0.07, height: 0.07, depth: 0.03 }, scene);
      dot.position.copyFrom(P(0.5 + sx * (hw + 0.06), top - 0.25, -0.01)); dot.rotation.copyFrom(sign.rotation); dot.rotation.z = Math.PI / 4;
      dot.material = M.rune; dot.isPickable = false; bits.push(dot);
    }
  }
}

// wall face with two burial niches (loculi), one above the other, cut back 0.7 m
function wallWithNiches(B, e, ha, hb, places, roof = CEIL) {
  const [ax, az] = e.a, [bx, bz] = e.b, n = e.nrm;
  const h = Math.min(ha, hb);
  const P = (t, y, depth = 0) => new Vector3(ax + (bx - ax) * t - n.x * depth, y, az + (bz - az) * t - n.z * depth);
  const t0 = 0.17, t1 = 0.83, D = 0.7;
  const bands = [[h, h + 0.4, false], [h + 0.4, h + 1.0, true], [h + 1.0, h + 1.4, false], [h + 1.4, h + 2.0, true], [h + 2.0, roof, false]];
  // fill below the lowest point if the floor slopes (not the case for niches, but keep it safe)
  if (Math.max(ha, hb) > h + 0.01) B.quad(P(0, h), P(1, h), P(1, hb), P(0, ha), n);
  for (const [y0, y1, hole] of bands) {
    if (!hole) { B.quad(P(0, y0), P(1, y0), P(1, y1), P(0, y1), n); continue; }
    B.quad(P(0, y0), P(t0, y0), P(t0, y1), P(0, y1), n);
    B.quad(P(t1, y0), P(1, y0), P(1, y1), P(t1, y1), n);
    // recess: back, floor, roof, two sides
    B.quad(P(t0, y0, D), P(t1, y0, D), P(t1, y1, D), P(t0, y1, D), n);
    B.quad(P(t0, y0, 0), P(t1, y0, 0), P(t1, y0, D), P(t0, y0, D), new Vector3(0, 1, 0));
    B.quad(P(t0, y1, 0), P(t1, y1, 0), P(t1, y1, D), P(t0, y1, D), new Vector3(0, -1, 0));
    const side = new Vector3(bx - ax, 0, bz - az).normalize();
    B.quad(P(t0, y0, 0), P(t0, y0, D), P(t0, y1, D), P(t0, y1, 0), side);
    B.quad(P(t1, y0, 0), P(t1, y0, D), P(t1, y1, D), P(t1, y1, 0), side.scale(-1));
    places.push({ ax: ax + (bx - ax) * t0, az: az + (bz - az) * t0, bx: ax + (bx - ax) * t1, bz: az + (bz - az) * t1, y: y0, nx: n.x, nz: n.z });
  }
}

export function skullMeshes(scene, x, y, z, yaw, tilt = 0) {
  const s = MeshBuilder.CreateSphere('sk', { diameter: 0.2, segments: 8 }, scene);
  s.scaling.set(0.9, 0.95, 1.1); s.position.set(x, y + 0.1, z);
  const j = MeshBuilder.CreateBox('jaw', { width: 0.12, height: 0.05, depth: 0.1 }, scene);
  j.position.set(x + Math.sin(yaw) * 0.06, y + 0.025, z + Math.cos(yaw) * 0.06); j.rotation.y = yaw;
  s.rotation.set(tilt, yaw, 0);
  return [s, j];
}

export function boneMeshes(scene, x, y, z, rand, count, spread = 0.25) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const len = 0.25 + rand() * 0.25;
    const b = MeshBuilder.CreateCylinder('bn', { height: len, diameterTop: 0.04, diameterBottom: 0.045, tessellation: 6 }, scene);
    b.position.set(x + (rand() - 0.5) * spread * 2, y + 0.025 + (count > 4 ? rand() * 0.12 : 0), z + (rand() - 0.5) * spread * 2);
    b.rotation.set(Math.PI / 2 + (rand() - 0.5) * 0.4, rand() * Math.PI * 2, 0);
    out.push(b);
    for (const end of [-1, 1]) {
      const k = MeshBuilder.CreateSphere('knob', { diameter: 0.07, segments: 4 }, scene);
      const dir = new Vector3(0, end * len / 2, 0);
      const m = b.computeWorldMatrix(true);
      k.position = Vector3.TransformCoordinates(dir, m);
      out.push(k);
    }
  }
  return out;
}

// a lamp that starts dark. A new light normally goes round every object in the scene, checking each against every other
// light; while a floor goes up beside you (scene.quietLights, land.js) nothing needs it yet, so it is made unseen
export function lamp(name, pos, scene) {
  if (!scene.quietLights) return new PointLight(name, pos, scene);
  const all = scene.meshes; scene.meshes = [];
  try { const l = new PointLight(name, pos, scene); l.setEnabled(false); return l; } finally { scene.meshes = all; }
}
export function makeTorch(scene, t, M, i) {
  const root = new TransformNode('torch' + i, scene);
  const y = t.h + 1.9;
  root.position.set(t.x + t.nrm.x * 0.02, y, t.z + t.nrm.z * 0.02);
  root.lookAt(new Vector3(root.position.x + t.nrm.x, y, root.position.z + t.nrm.z));
  const plate = MeshBuilder.CreateBox('plate', { width: 0.16, height: 0.26, depth: 0.03 }, scene);
  plate.parent = root; plate.position.z = 0.015; plate.material = M.iron;
  const arm = MeshBuilder.CreateBox('arm', { width: 0.04, height: 0.04, depth: 0.28 }, scene);
  arm.parent = root; arm.position.set(0, -0.06, 0.15); arm.material = M.iron;
  const cup = MeshBuilder.CreateCylinder('cup', { diameterTop: 0.14, diameterBottom: 0.07, height: 0.1, tessellation: 10 }, scene);
  cup.parent = root; cup.position.set(0, 0.0, 0.3); cup.material = M.iron;
  const stick = MeshBuilder.CreateCylinder('stick', { diameter: 0.05, height: 0.4, tessellation: 6 }, scene);
  stick.parent = root; stick.position.set(0, 0.08, 0.31); stick.rotation.x = 0.25; stick.material = M.wood;
  for (const m of [plate, arm, cup, stick]) m.isPickable = false;
  const flamePos = Vector3.TransformCoordinates(new Vector3(0, 0.33, 0.36), root.computeWorldMatrix(true));
  const light = lamp('torchLight' + i, flamePos.add(new Vector3(t.nrm.x * 0.25, 0, t.nrm.z * 0.25)), scene);
  light.diffuse = new Color3(1, 0.58, 0.26);
  light.specular = new Color3(0.4, 0.25, 0.1);
  light.intensity = 1.5;
  light.range = 11;
  const flame = makeFlame(scene, flamePos, 1);
  return { light, flame, pos: flamePos, base: 1.5, seed: i * 17.3 };
}

// a room's own light: a colour hanging in the air (candles, mushrooms, crystals, cold fire), or a fire in a brazier
export function makeGlow(scene, level, q, i) {
  const y = heightAt(level, q.x, q.z), pos = new Vector3(q.x, y + q.y, q.z), light = lamp('roomLight' + i, pos, scene);
  light.diffuse = new Color3(...q.color); light.specular = light.diffuse.scale(0.35); light.intensity = q.k; light.range = q.range || 12;
  const out = { light, pos, base: q.k, seed: i * 9.7, glow: true };
  if (q.flicker) out.flame = makeFlame(scene, new Vector3(q.x, y + 1.05, q.z), 2);
  return out;
}

let flameTex = null, sparkTex = null;
// every flame made, so the graphics setting can thin them all out (fewer particles to move each frame)
const flames = [];
let flameK = 1;
export function setFlameQuality(k) {
  flameK = k;
  for (const f of flames) { f.ps.emitRate = f.rate * k; f.sp.emitRate = f.srate * k; }
}
// forget flames whose particle systems have been disposed (a floor taken down)
export function forgetFlames(gone) { for (let i = flames.length - 1; i >= 0; i--) if (gone.has(flames[i].ps)) flames.splice(i, 1); }
export function makeFlame(scene, emitter, size = 1) {
  flameTex ??= makeSprite(scene, 'flameSprite', [255, 190, 110], 1.6);
  const ps = new ParticleSystem('flame', 60, scene);
  ps.particleTexture = flameTex;
  ps.emitter = emitter;
  ps.minEmitBox = new Vector3(-0.03, 0, -0.03).scale(size);
  ps.maxEmitBox = new Vector3(0.03, 0.02, 0.03).scale(size);
  ps.color1 = new Color4(1, 0.72, 0.3, 1);
  ps.color2 = new Color4(1, 0.42, 0.12, 1);
  ps.colorDead = new Color4(0.25, 0.05, 0, 0);
  ps.minSize = 0.08 * size; ps.maxSize = 0.2 * size;
  ps.minLifeTime = 0.18; ps.maxLifeTime = 0.42;
  ps.emitRate = 70;
  ps.blendMode = ParticleSystem.BLENDMODE_ADD;
  ps.gravity = new Vector3(0, 1.4, 0);
  ps.direction1 = new Vector3(-0.08, 0.6, -0.08); ps.direction2 = new Vector3(0.08, 1, 0.08);
  ps.minEmitPower = 0.25; ps.maxEmitPower = 0.5;
  // size gradients are absolute sizes (metres), not multipliers
  ps.addSizeGradient(0, 0.13 * size, 0.17 * size); ps.addSizeGradient(0.45, 0.16 * size, 0.2 * size); ps.addSizeGradient(1, 0.02 * size);
  ps.start();
  // a few sparks
  sparkTex ??= makeSprite(scene, 'sparkSprite', [255, 210, 140], 3);
  const sp = new ParticleSystem('sparks', 12, scene);
  sp.particleTexture = sparkTex; sp.emitter = emitter;
  sp.color1 = new Color4(1, 0.8, 0.4, 1); sp.color2 = new Color4(1, 0.5, 0.2, 1); sp.colorDead = new Color4(0.3, 0.1, 0, 0);
  sp.minSize = 0.012 * size; sp.maxSize = 0.03 * size; sp.minLifeTime = 0.5; sp.maxLifeTime = 1.2; sp.emitRate = 4;
  sp.blendMode = ParticleSystem.BLENDMODE_ADD; sp.gravity = new Vector3(0, 0.6, 0);
  sp.direction1 = new Vector3(-0.3, 0.8, -0.3); sp.direction2 = new Vector3(0.3, 1.4, 0.3);
  sp.minEmitPower = 0.3; sp.maxEmitPower = 0.8;
  sp.start();
  flames.push({ ps, sp, rate: ps.emitRate, srate: sp.emitRate, size }); ps.emitRate *= flameK; sp.emitRate *= flameK;
  return { ps, sp };
}
