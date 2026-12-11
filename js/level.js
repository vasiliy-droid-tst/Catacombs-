// Builds the catacomb meshes from the map grid: floors, ceilings, walls, burial niches, ribs, decor and torches.
import {
  Mesh, MeshBuilder, VertexData, StandardMaterial, Color3, Vector3, PointLight, ParticleSystem, Color4, TransformNode,
} from '../vendor/babylon.js';
import { CELL, CEIL, DIRS, charAt, isWall, edgeHeight, cellCenter } from './map.js';
import { makeStone, makeBone, makeSprite, makeWeb, rng } from './textures.js';
import { TOMB, PILLAR_R } from './physics.js';

const CHUNK = 6;

class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.i = []; }
  quad(a, b, c, d, nrm, uvScale = 0.5) {
    const base = this.p.length / 3;
    const ax = Math.abs(nrm.x), ay = Math.abs(nrm.y), az = Math.abs(nrm.z);
    for (const v of [a, b, c, d]) {
      this.p.push(v.x, v.y, v.z);
      this.n.push(nrm.x, nrm.y, nrm.z);
      if (ay >= ax && ay >= az) this.uv.push(v.x * uvScale, v.z * uvScale);
      else if (ax >= az) this.uv.push(v.z * uvScale, v.y * uvScale);
      else this.uv.push(v.x * uvScale, v.y * uvScale);
    }
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  // axis-aligned box, all faces outward (bottom skipped)
  box(cx, cy, cz, hx, hy, hz, skipBottom = true) {
    const V = (x, y, z) => new Vector3(cx + x * hx, cy + y * hy, cz + z * hz);
    this.quad(V(-1, 1, -1), V(1, 1, -1), V(1, 1, 1), V(-1, 1, 1), new Vector3(0, 1, 0));
    if (!skipBottom) this.quad(V(-1, -1, -1), V(1, -1, -1), V(1, -1, 1), V(-1, -1, 1), new Vector3(0, -1, 0));
    this.quad(V(-1, -1, -1), V(1, -1, -1), V(1, 1, -1), V(-1, 1, -1), new Vector3(0, 0, -1));
    this.quad(V(-1, -1, 1), V(1, -1, 1), V(1, 1, 1), V(-1, 1, 1), new Vector3(0, 0, 1));
    this.quad(V(-1, -1, -1), V(-1, -1, 1), V(-1, 1, 1), V(-1, 1, -1), new Vector3(-1, 0, 0));
    this.quad(V(1, -1, -1), V(1, -1, 1), V(1, 1, 1), V(1, 1, -1), new Vector3(1, 0, 0));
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
  const ch = charAt(level, c, r);
  if (ch !== 'v') return edgeHeight(level, c, r, 'n');
  const rp = level.ramps[`${c},${r}`];
  return Math.abs(z - r * CELL) < 0.01 ? rp.top : rp.bottom;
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

export function buildLevel(scene, level) {
  const wallTex = makeStone(scene, 'wall'), floorTex = makeStone(scene, 'floor');
  const M = {
    wall: mat(scene, 'wallMat', wallTex),
    floor: mat(scene, 'floorMat', floorTex),
    ceil: mat(scene, 'ceilMat', wallTex, { tint: new Color3(0.62, 0.6, 0.58) }),
    bone: new StandardMaterial('boneMat', scene),
    dark: new StandardMaterial('darkMat', scene),
    iron: new StandardMaterial('ironMat', scene),
    wood: new StandardMaterial('woodMat', scene),
  };
  M.bone.diffuseTexture = makeBone(scene); M.bone.specularColor = new Color3(0.15, 0.14, 0.12); M.bone.maxSimultaneousLights = 10;
  M.dark.diffuseColor = new Color3(0.02, 0.02, 0.02); M.dark.specularColor = Color3.Black();
  M.iron.diffuseColor = new Color3(0.24, 0.22, 0.2); M.iron.specularColor = new Color3(0.3, 0.28, 0.25);
  M.wood.diffuseColor = new Color3(0.25, 0.15, 0.08); M.wood.specularColor = Color3.Black();

  const chunks = new Map();
  const chunkOf = (c, r) => {
    const k = `${Math.floor(c / CHUNK)},${Math.floor(r / CHUNK)}`;
    if (!chunks.has(k)) chunks.set(k, { wall: new Builder(), floor: new Builder(), ceil: new Builder() });
    return chunks.get(k);
  };
  const rand = rng(42);
  const decor = [];             // small meshes merged at the end
  const nichePlaces = [];
  const torchPlaces = [];
  const webs = [];

  for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) {
    if (isWall(level, c, r)) continue;
    const B = chunkOf(c, r);
    const x0 = c * CELL, x1 = x0 + CELL, z0 = r * CELL, z1 = z0 + CELL;
    const h00 = cornerH(level, c, r, x0, z0), h10 = cornerH(level, c, r, x1, z0);
    const h11 = cornerH(level, c, r, x1, z1), h01 = cornerH(level, c, r, x0, z1);
    B.floor.quad(new Vector3(x0, h00, z0), new Vector3(x1, h10, z0), new Vector3(x1, h11, z1), new Vector3(x0, h01, z1), new Vector3(0, 1, 0));
    B.ceil.quad(new Vector3(x0, CEIL, z0), new Vector3(x1, CEIL, z0), new Vector3(x1, CEIL, z1), new Vector3(x0, CEIL, z1), new Vector3(0, -1, 0));

    let wallSides = 0;
    for (const d of DIRS) {
      const nc = c + d.dc, nr = r + d.dr, nch = charAt(level, nc, nr);
      const e = edgeOf(c, r, d);
      const ha = cornerH(level, c, r, e.a[0], e.a[1]), hb = cornerH(level, c, r, e.b[0], e.b[1]);
      const A = (y) => new Vector3(e.a[0], y, e.a[1]), Bv = (y) => new Vector3(e.b[0], y, e.b[1]);
      if (isWall(level, nc, nr)) {
        wallSides++;
        if (nch === 'N') {
          wallWithNiches(B.wall, e, ha, hb, nichePlaces);
        } else {
          B.wall.quad(A(ha), Bv(hb), Bv(CEIL), A(CEIL), e.nrm);
        }
        if (nch === 'T' && !torchPlaces.some(t => t.c === nc && t.r === nr)) {
          const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
          torchPlaces.push({ c: nc, r: nr, x: mx, z: mz, h: (ha + hb) / 2, nrm: e.nrm });
        }
      } else {
        // riser where the neighbour's floor is higher than ours along this edge
        const na = cornerH(level, nc, nr, e.a[0], e.a[1]), nb = cornerH(level, nc, nr, e.b[0], e.b[1]);
        if (na > ha + 0.01 || nb > hb + 0.01) B.wall.quad(A(ha), Bv(hb), Bv(nb), A(na), e.nrm);
      }
    }
    // stone ribs across corridors: every corridor cell gets an arch (two pilasters and a beam)
    const ns = isWall(level, c, r - 1) && isWall(level, c, r + 1);
    const ew = isWall(level, c - 1, r) && isWall(level, c + 1, r);
    const hc = edgeHeight(level, c, r, 'n');
    if (ew && !ns) {           // corridor runs north-south: rib spans east-west
      const zc = (z0 + z1) / 2, hm = (h00 + h01) / 2;
      B.wall.box((x0 + x1) / 2, CEIL - 0.12, zc, CELL / 2, 0.12, 0.22);
      B.wall.box(x0 + 0.09, (hm + CEIL) / 2, zc, 0.09, (CEIL - hm) / 2, 0.22);
      B.wall.box(x1 - 0.09, (hm + CEIL) / 2, zc, 0.09, (CEIL - hm) / 2, 0.22);
    } else if (ns && !ew) {    // corridor runs east-west
      const xc = (x0 + x1) / 2;
      B.wall.box(xc, CEIL - 0.12, (z0 + z1) / 2, 0.22, 0.12, CELL / 2);
      B.wall.box(xc, (hc + CEIL) / 2, z0 + 0.09, 0.22, (CEIL - hc) / 2, 0.09);
      B.wall.box(xc, (hc + CEIL) / 2, z1 - 0.09, 0.22, (CEIL - hc) / 2, 0.09);
    }
    // cobwebs in some ceiling corners where two walls meet
    if (wallSides >= 2 && rand() < 0.45) {
      const corners = [];
      if (isWall(level, c, r - 1) && isWall(level, c - 1, r)) corners.push([x0, z0, 0]);
      if (isWall(level, c, r - 1) && isWall(level, c + 1, r)) corners.push([x1, z0, 1]);
      if (isWall(level, c, r + 1) && isWall(level, c + 1, r)) corners.push([x1, z1, 2]);
      if (isWall(level, c, r + 1) && isWall(level, c - 1, r)) corners.push([x0, z1, 3]);
      if (corners.length) webs.push(corners[Math.floor(rand() * corners.length)]);
    }
  }

  const meshes = [];
  for (const [k, B] of chunks) {
    for (const part of ['wall', 'floor', 'ceil']) {
      const m = B[part].mesh(`${part}-${k}`, scene, M[part]);
      if (m) meshes.push(m);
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
  for (const b of level.bones) {
    const { x, z } = cellCenter(b.c, b.r), h = edgeHeight(level, b.c, b.r, 'n');
    decor.push(...boneMeshes(scene, x, h, z, rand, 14, 0.8));
    for (let i = 0; i < 3; i++) decor.push(...skullMeshes(scene, x + (rand() - 0.5) * 1.2, h, z + (rand() - 0.5) * 1.2, rand() * 6.3, rand() * 0.8));
  }
  // scattered bones everywhere else
  for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) {
    if (isWall(level, c, r) || charAt(level, c, r) === 'v' || rand() > 0.3) continue;
    const { x, z } = cellCenter(c, r), h = edgeHeight(level, c, r, 'n');
    decor.push(...boneMeshes(scene, x + (rand() - 0.5) * 2, h, z + (rand() - 0.5) * 2, rand, 1 + Math.floor(rand() * 2), 0.3));
  }
  const decorStone = [];
  for (const p of level.pillars) {
    const { x, z } = cellCenter(p.c, p.r), h = edgeHeight(level, p.c, p.r, 'n');
    const col = MeshBuilder.CreateCylinder('pillar', { diameter: PILLAR_R * 2, height: CEIL - h, tessellation: 14 }, scene);
    col.position.set(x, (h + CEIL) / 2, z);
    const base = MeshBuilder.CreateBox('pbase', { width: 1.2, depth: 1.2, height: 0.35 }, scene); base.position.set(x, h + 0.175, z);
    const cap = MeshBuilder.CreateBox('pcap', { width: 1.2, depth: 1.2, height: 0.3 }, scene); cap.position.set(x, CEIL - 0.15, z);
    decorStone.push(col, base, cap);
  }
  for (const t of level.tombs) {
    const { x, z } = cellCenter(t.c, t.r), h = edgeHeight(level, t.c, t.r, 'n');
    const body = MeshBuilder.CreateBox('tomb', { width: TOMB.hx * 2, depth: TOMB.hz * 2, height: TOMB.h }, scene); body.position.set(x, h + TOMB.h / 2, z);
    const lid = MeshBuilder.CreateBox('lid', { width: TOMB.hx * 2 + 0.12, depth: TOMB.hz * 2 + 0.12, height: 0.14 }, scene);
    lid.position.set(x + 0.05, h + TOMB.h + 0.07, z - 0.04); lid.rotation.y = 0.04;
    const effigy = MeshBuilder.CreateBox('effigy', { width: 0.4, depth: 1.5, height: 0.14 }, scene); effigy.position.set(x, h + TOMB.h + 0.2, z + 0.1);
    const head = MeshBuilder.CreateSphere('effigyHead', { diameter: 0.28, segments: 8 }, scene); head.position.set(x, h + TOMB.h + 0.25, z - 0.8);
    decorStone.push(body, lid, effigy, head);
  }
  if (decorStone.length) {
    const m = Mesh.MergeMeshes(decorStone, true, true);
    m.material = M.wall; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); meshes.push(m);
  }
  if (decor.length) {
    const m = Mesh.MergeMeshes(decor, true, true);
    m.material = M.bone; m.isPickable = false; m.freezeWorldMatrix(); meshes.push(m);
  }
  // webs
  const webMat = new StandardMaterial('webMat', scene);
  webMat.diffuseTexture = makeWeb(scene); webMat.useAlphaFromDiffuseTexture = true; webMat.backFaceCulling = false;
  webMat.specularColor = Color3.Black(); webMat.emissiveColor = new Color3(0.05, 0.05, 0.05);
  for (const [x, z, k] of webs) {
    const w = MeshBuilder.CreatePlane('web', { size: 1.1 }, scene);
    // a quarter-web hung diagonally across the corner, its point in the corner
    const sx = k === 0 || k === 3 ? 1 : -1, sz = k === 0 || k === 1 ? 1 : -1;
    w.position.set(x + sx * 0.32, CEIL - 0.32, z + sz * 0.32);
    w.rotation.y = Math.atan2(sx, sz) + Math.PI / 4 * 0;
    w.lookAt(new Vector3(x + sx * 2, CEIL - 0.32, z + sz * 2));
    w.rotation.z = Math.PI / 4;
    w.material = webMat; w.isPickable = false; w.freezeWorldMatrix();
  }

  const torches = torchPlaces.map((t, i) => makeTorch(scene, t, M, i));
  return { meshes, torches, M, chunkSize: CHUNK * CELL };
}

// wall face with two burial niches (loculi), one above the other, cut back 0.7 m
function wallWithNiches(B, e, ha, hb, places) {
  const [ax, az] = e.a, [bx, bz] = e.b, n = e.nrm;
  const h = Math.min(ha, hb);
  const P = (t, y, depth = 0) => new Vector3(ax + (bx - ax) * t - n.x * depth, y, az + (bz - az) * t - n.z * depth);
  const t0 = 0.17, t1 = 0.83, D = 0.7;
  const bands = [[h, h + 0.4, false], [h + 0.4, h + 1.0, true], [h + 1.0, h + 1.4, false], [h + 1.4, h + 2.0, true], [h + 2.0, CEIL, false]];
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

function skullMeshes(scene, x, y, z, yaw, tilt = 0) {
  const s = MeshBuilder.CreateSphere('sk', { diameter: 0.2, segments: 8 }, scene);
  s.scaling.set(0.9, 0.95, 1.1); s.position.set(x, y + 0.1, z);
  const j = MeshBuilder.CreateBox('jaw', { width: 0.12, height: 0.05, depth: 0.1 }, scene);
  j.position.set(x + Math.sin(yaw) * 0.06, y + 0.025, z + Math.cos(yaw) * 0.06); j.rotation.y = yaw;
  s.rotation.set(tilt, yaw, 0);
  return [s, j];
}

function boneMeshes(scene, x, y, z, rand, count, spread = 0.25) {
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

function makeTorch(scene, t, M, i) {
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
  const light = new PointLight('torchLight' + i, flamePos.add(new Vector3(t.nrm.x * 0.25, 0, t.nrm.z * 0.25)), scene);
  light.diffuse = new Color3(1, 0.58, 0.26);
  light.specular = new Color3(0.4, 0.25, 0.1);
  light.intensity = 1.5;
  light.range = 11;
  const flame = makeFlame(scene, flamePos, 1);
  return { light, flame, pos: flamePos, base: 1.5, seed: i * 17.3 };
}

let flameTex = null, sparkTex = null;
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
  return { ps, sp };
}
