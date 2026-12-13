// Builds the catacomb meshes from the map grid: floors, ceilings, walls, burial niches, ribs, decor and torches.
import {
  Mesh, MeshBuilder, VertexData, StandardMaterial, Color3, Vector3, PointLight, ParticleSystem, Color4, TransformNode, FresnelParameters,
} from '../../vendor/babylon.js';
import { CELL, CEIL, DIRS, charAt, isWall, edgeHeight, cellCenter, ceilAt, isWater, isLedge, isVoid, WATER, SKY, isOpen, CAR, TREE_R } from './map.js';
import { makeStone, makeRock, makeRipple, makeBone, makeSprite, makeWeb, makeSurface, rng } from './textures.js';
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

// materials are made once and kept, so a new floor can be built with the same ones
let mats = null, webMat = null;
export function buildLevel(scene, level) {
  const M = mats || makeMats(scene);
  mats = M;
  return carve(scene, level, M);
}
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
  // the cold glow of the carved sign over the way down
  M.rune = new StandardMaterial('runeMat', scene); M.rune.diffuseColor = new Color3(0, 0, 0); M.rune.specularColor = Color3.Black();
  M.rune.emissiveColor = new Color3(0.25, 0.75, 0.95); M.rune.disableLighting = true;
  return M;
}

// the town's materials, made the first time a district is built
function townMats(scene, M) {
  if (M.road) return;
  const T = (kind, opts = {}) => makeSurface(scene, kind, { strength: opts.strength ?? 3, S: opts.S ?? 256 });
  M.road = mat(scene, 'roadMat', T('asphalt'), { bump: 0.6 });
  M.pave = mat(scene, 'paveMat', T('paving'), { bump: 0.7 });
  M.grass = mat(scene, 'grassMat', T('grass'), { bump: 0.6 });
  M.tile = mat(scene, 'tileMat', T('tile'), { bump: 0.5 });
  M.plaster = mat(scene, 'plasterMat', T('plaster'), { bump: 0.4 });
  M.facade = mat(scene, 'facadeMat', T('facade', { S: 512, strength: 4 }), { bump: 0.8 });
  M.facade.specularColor = new Color3(0.12, 0.12, 0.14);      // the glass catches a little light
  const flat = (name, col, spec = 0.1) => { const m = new StandardMaterial(name, scene); m.diffuseColor = col; m.specularColor = new Color3(spec, spec, spec); m.maxSimultaneousLights = 8; return m; };
  M.cars = [flat('carRed', new Color3(0.36, 0.1, 0.08), 0.3), flat('carBlue', new Color3(0.1, 0.16, 0.26), 0.3), flat('carCream', new Color3(0.5, 0.46, 0.36), 0.3), flat('carRust', new Color3(0.3, 0.17, 0.09), 0.08), flat('carGrey', new Color3(0.27, 0.28, 0.29), 0.3)];
  M.glass = flat('carGlass', new Color3(0.04, 0.05, 0.06), 0.6);
  M.tyre = flat('tyre', new Color3(0.04, 0.04, 0.04), 0.02);
  M.bark = flat('bark', new Color3(0.16, 0.12, 0.09), 0.02);
  M.lampHead = new StandardMaterial('lampHead', scene); M.lampHead.diffuseColor = new Color3(0.2, 0.2, 0.2); M.lampHead.emissiveColor = new Color3(1, 0.75, 0.45); M.lampHead.disableLighting = true;
}
const TOWN_FLOOR = { r: 'road', C: 'road', c: 'road', k: 'pave', y: 'grass', q: 'grass', i: 'tile' };

function carve(scene, level, M) {
  const town = level.town;
  if (town) townMats(scene, M);

  const chunks = new Map();
  const chunkOf = (c, r) => {
    const k = `${Math.floor(c / CHUNK)},${Math.floor(r / CHUNK)}`;
    if (!chunks.has(k)) chunks.set(k, { wall: new Builder(), floor: new Builder(), ceil: new Builder(), rock: new Builder(), water: new Builder(), road: new Builder(), pave: new Builder(), grass: new Builder(), tile: new Builder(), plaster: new Builder(), facade: new Builder() });
    return chunks.get(k);
  };
  const rand = rng(42);
  const decor = [];             // small meshes merged at the end
  const nichePlaces = [];
  const torchPlaces = [];
  const webs = [];

  const cliffs = [], stairs = [], stairBits = [];
  for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) {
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
    if (town) { townCell(level, c, r, B, here, torchPlaces, stairs, stairBits, webs, scene, M, rand); continue; }
    const ledge = isLedge(here);
    const ceilC = (x, z, h) => ceilAt(level, c, r, h);
    const x0 = c * CELL, x1 = x0 + CELL, z0 = r * CELL, z1 = z0 + CELL;
    const h00 = cornerH(level, c, r, x0, z0), h10 = cornerH(level, c, r, x1, z0);
    const h11 = cornerH(level, c, r, x1, z1), h01 = cornerH(level, c, r, x0, z1);
    (ledge ? B.rock : B.floor).quad(new Vector3(x0, h00, z0), new Vector3(x1, h10, z0), new Vector3(x1, h11, z1), new Vector3(x0, h01, z1), new Vector3(0, 1, 0));
    const c00 = ceilC(x0, z0, h00), c10 = ceilC(x1, z0, h10), c11 = ceilC(x1, z1, h11), c01 = ceilC(x0, z1, h01);
    if (!ledge) B.ceil.quad(new Vector3(x0, c00, z0), new Vector3(x1, c10, z0), new Vector3(x1, c11, z1), new Vector3(x0, c01, z1), new Vector3(0, -1, 0));
    if (isWater(here)) B.water.quad(new Vector3(x0, WATER, z0), new Vector3(x1, WATER, z0), new Vector3(x1, WATER, z1), new Vector3(x0, WATER, z1), new Vector3(0, 1, 0), 0.25);
    const ceilMid = (c00 + c10 + c11 + c01) / 4, flatCeil = Math.max(c00, c10, c11, c01) - Math.min(c00, c10, c11, c01) < 0.05;

    let wallSides = 0;
    for (const d of DIRS) {
      const nc = c + d.dc, nr = r + d.dr, nch = charAt(level, nc, nr);
      const e = edgeOf(c, r, d);
      const ha = cornerH(level, c, r, e.a[0], e.a[1]), hb = cornerH(level, c, r, e.b[0], e.b[1]);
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
        if (nch === 'N') {
          wallWithNiches(B.wall, e, ha, hb, nichePlaces, Math.min(ca, cb));
        } else if (nch === 'D' || nch === 'U') {
          stairway(B.wall, e, ha, Math.min(ca, cb), nch === 'D', stairBits, scene, M);
          stairs.push({ c: nc, r: nr, down: nch === 'D', x: (e.a[0] + e.b[0]) / 2, z: (e.a[1] + e.b[1]) / 2, h: ha, nx: e.nrm.x, nz: e.nrm.z });
        } else {
          (ledge ? B.rock : B.wall).quad(A(ha), Bv(hb), Bv(cb), A(ca), e.nrm);
        }
        if (nch === 'T' && !torchPlaces.some(t => t.c === nc && t.r === nr)) {
          const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
          torchPlaces.push({ c: nc, r: nr, x: mx, z: mz, h: (ha + hb) / 2, nrm: e.nrm });
        }
      } else {
        // riser where the neighbour's floor is higher than ours along this edge
        const na = cornerH(level, nc, nr, e.a[0], e.a[1]), nb = cornerH(level, nc, nr, e.b[0], e.b[1]);
        if (na > ha + 0.01 || nb > hb + 0.01) B.wall.quad(A(ha), Bv(hb), Bv(nb), A(na), e.nrm);
        // and where the neighbour's roof is higher than ours (the cave mouth onto the open ledge), close the gap above
        const nca = ceilAt(level, nc, nr, na), ncb = ceilAt(level, nc, nr, nb);
        if (nca > ca + 0.01 || ncb > cb + 0.01) (isLedge(nch) ? B.rock : B.wall).quad(A(ca), Bv(cb), Bv(ncb), A(nca), e.nrm.scale(-1));
      }
    }
    // stone ribs across corridors: every corridor cell gets an arch (two pilasters and a beam)
    const ns = isWall(level, c, r - 1) && isWall(level, c, r + 1);
    const ew = isWall(level, c - 1, r) && isWall(level, c + 1, r);
    const hc = edgeHeight(level, c, r, 'n');
    const RC = ceilMid;
    if (ledge || !flatCeil) { /* no ribs under the sky or a sloping roof */ }
    else if (ew && !ns) {           // corridor runs north-south: rib spans east-west
      const zc = (z0 + z1) / 2, hm = (h00 + h01) / 2;
      B.wall.box((x0 + x1) / 2, RC - 0.12, zc, CELL / 2, 0.12, 0.22);
      B.wall.box(x0 + 0.09, (hm + RC) / 2, zc, 0.09, (RC - hm) / 2, 0.22);
      B.wall.box(x1 - 0.09, (hm + RC) / 2, zc, 0.09, (RC - hm) / 2, 0.22);
    } else if (ns && !ew) {    // corridor runs east-west
      const xc = (x0 + x1) / 2;
      B.wall.box(xc, RC - 0.12, (z0 + z1) / 2, 0.22, 0.12, CELL / 2);
      B.wall.box(xc, (hc + RC) / 2, z0 + 0.09, 0.22, (RC - hc) / 2, 0.09);
      B.wall.box(xc, (hc + RC) / 2, z1 - 0.09, 0.22, (RC - hc) / 2, 0.09);
    }
    // cobwebs in some ceiling corners where two walls meet
    if (wallSides >= 2 && !ledge && flatCeil && rand() < 0.45) {
      const corners = [];
      if (isWall(level, c, r - 1) && isWall(level, c - 1, r)) corners.push([x0, z0, 0]);
      if (isWall(level, c, r - 1) && isWall(level, c + 1, r)) corners.push([x1, z0, 1]);
      if (isWall(level, c, r + 1) && isWall(level, c + 1, r)) corners.push([x1, z1, 2]);
      if (isWall(level, c, r + 1) && isWall(level, c - 1, r)) corners.push([x0, z1, 3]);
      if (corners.length) webs.push([...corners[Math.floor(rand() * corners.length)], ceilMid]);
    }
  }

  const meshes = [], waters = [];
  for (const [k, B] of chunks) {
    for (const part of ['wall', 'floor', 'ceil', 'rock', 'water', 'road', 'pave', 'grass', 'tile', 'plaster', 'facade']) {
      const m = B[part].mesh(`${part}-${k}`, scene, M[part]);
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
  for (const b of level.bones) {
    const { x, z } = cellCenter(b.c, b.r), h = edgeHeight(level, b.c, b.r, 'n');
    decor.push(...boneMeshes(scene, x, h, z, rand, 14, 0.8));
    for (let i = 0; i < 3; i++) decor.push(...skullMeshes(scene, x + (rand() - 0.5) * 1.2, h, z + (rand() - 0.5) * 1.2, rand() * 6.3, rand() * 0.8));
  }
  // scattered bones everywhere else
  if (!town) for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) {
    const ch = charAt(level, c, r);
    if (isWall(level, c, r) || ch === 'v' || ch === 'W' || isVoid(ch) || rand() > 0.3) continue;
    const { x, z } = cellCenter(c, r), h = edgeHeight(level, c, r, 'n');
    decor.push(...boneMeshes(scene, x + (rand() - 0.5) * 2, h, z + (rand() - 0.5) * 2, rand, 1 + Math.floor(rand() * 2), 0.3));
  }
  const decorStone = [];
  for (const p of level.pillars) {
    const { x, z } = cellCenter(p.c, p.r), h = edgeHeight(level, p.c, p.r, 'n');
    const top = ceilAt(level, p.c, p.r, h);
    const col = MeshBuilder.CreateCylinder('pillar', { diameter: PILLAR_R * 2, height: top - h, tessellation: 14 }, scene);
    col.position.set(x, (h + top) / 2, z);
    const base = MeshBuilder.CreateBox('pbase', { width: 1.2, depth: 1.2, height: 0.35 }, scene); base.position.set(x, h + 0.175, z);
    const cap = MeshBuilder.CreateBox('pcap', { width: 1.2, depth: 1.2, height: 0.3 }, scene); cap.position.set(x, top - 0.15, z);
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
  if (decorStone.length) {
    const m = Mesh.MergeMeshes(decorStone, true, true);
    m.material = M.wall; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); meshes.push(m);
  }
  if (decor.length) {
    const m = Mesh.MergeMeshes(decor, true, true);
    m.material = M.bone; m.isPickable = false; m.freezeWorldMatrix(); meshes.push(m);
  }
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

  if (town) meshes.push(...townProps(scene, level, M, rand));
  const torches = torchPlaces.map((t, i) => town ? makeLamp(scene, t, M, i) : makeTorch(scene, t, M, i));
  return { meshes, torches, M, waters, stairs, chunkSize: CHUNK * CELL };
}

// a stairway cut into the wall cell behind edge e: an opening in the wall face, and steps going down into the dark
// (the way on) or up (the way you came), inside the wall cell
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

// ---- the town
// one open or indoor cell: its floor, an indoor ceiling, building fronts (outside) or plaster (inside) on its walls
function townCell(level, c, r, B, here, torchPlaces, stairs, stairBits, webs, scene, M, rand) {
  const open = isOpen(here), x0 = c * CELL, x1 = x0 + CELL, z0 = r * CELL, z1 = z0 + CELL;
  const h = edgeHeight(level, c, r, 'n'), top = ceilAt(level, c, r, h);
  B[TOWN_FLOOR[here] || 'pave'].quad(new Vector3(x0, h, z0), new Vector3(x1, h, z0), new Vector3(x1, h, z1), new Vector3(x0, h, z1), new Vector3(0, 1, 0));
  if (!open) B.plaster.quad(new Vector3(x0, top, z0), new Vector3(x1, top, z0), new Vector3(x1, top, z1), new Vector3(x0, top, z1), new Vector3(0, -1, 0), 0.33);
  const face = open ? B.facade : B.plaster, uvs = open ? 1 / 6 : 0.33;
  let walls = 0;
  for (const d of DIRS) {
    const nc = c + d.dc, nr = r + d.dr, nch = charAt(level, nc, nr), e = edgeOf(c, r, d);
    const A = y => new Vector3(e.a[0], y, e.a[1]), Bv = y => new Vector3(e.b[0], y, e.b[1]);
    if (isWall(level, nc, nr)) {
      walls++;
      if (nch === 'D' || nch === 'U') {
        stairway(B.facade, e, h, Math.min(top, 3.6), nch === 'D', stairBits, scene, M);
        B.facade.quad(A(Math.min(top, 3.6)), Bv(Math.min(top, 3.6)), Bv(top), A(top), e.nrm, uvs);
        stairs.push({ c: nc, r: nr, down: nch === 'D', x: (e.a[0] + e.b[0]) / 2, z: (e.a[1] + e.b[1]) / 2, h, nx: e.nrm.x, nz: e.nrm.z });
        continue;
      }
      face.quad(A(h), Bv(h), Bv(top), A(top), e.nrm, uvs);
      if (nch === 'T' && !torchPlaces.some(t => t.c === nc && t.r === nr && t.nx === e.nrm.x && t.nz === e.nrm.z))
        torchPlaces.push({ c: nc, r: nr, x: (e.a[0] + e.b[0]) / 2, z: (e.a[1] + e.b[1]) / 2, h, nrm: e.nrm, nx: e.nrm.x, nz: e.nrm.z, inside: !open });
    } else {
      // a doorway out to the street: the front above the door, up to the roofline
      const nTop = ceilAt(level, nc, nr, h);
      if (nTop > top + 0.01) B.facade.quad(A(top), Bv(top), Bv(nTop), A(nTop), e.nrm.scale(-1), 1 / 6);
    }
  }
  if (!open && walls >= 2 && rand() < 0.3) {
    const corners = [];
    if (isWall(level, c, r - 1) && isWall(level, c - 1, r)) corners.push([x0, z0, 0]);
    if (isWall(level, c, r - 1) && isWall(level, c + 1, r)) corners.push([x1, z0, 1]);
    if (isWall(level, c, r + 1) && isWall(level, c + 1, r)) corners.push([x1, z1, 2]);
    if (isWall(level, c, r + 1) && isWall(level, c - 1, r)) corners.push([x0, z1, 3]);
    if (corners.length) webs.push([...corners[Math.floor(rand() * corners.length)], top]);
  }
}
// wrecked cars and dead trees
function townProps(scene, level, M, rand) {
  const out = [], byMat = new Map();
  const put = (m, mat) => { (byMat.get(mat) || byMat.set(mat, []).get(mat)).push(m); };
  for (const car of level.cars) {
    const { x, z } = cellCenter(car.c, car.r), h = edgeHeight(level, car.c, car.r, 'n');
    const yaw = (car.ns ? 0 : Math.PI / 2) + (rand() - 0.5) * 0.12, paint = M.cars[Math.floor(rand() * M.cars.length)];
    const rot = (px, pz) => [x + px * Math.cos(yaw) + pz * Math.sin(yaw), z - px * Math.sin(yaw) + pz * Math.cos(yaw)];
    const box = (w, hh, d, px, py, pz, mat, tilt = 0) => { const m = MeshBuilder.CreateBox('car', { width: w, height: hh, depth: d }, scene); const [wx, wz] = rot(px, pz); m.position.set(wx, h + py, wz); m.rotation.set(tilt, yaw, 0); put(m, mat); return m; };
    const L = CAR.hz * 2, Wd = CAR.hx * 2;
    box(Wd, 0.62, L, 0, 0.62, 0, paint);                                      // body
    box(Wd * 0.94, 0.08, L * 0.98, 0, 0.32, 0, M.tyre);                         // the sills
    box(Wd * 0.88, 0.5, L * 0.48, 0, 1.17, -0.12, paint);                        // the cabin
    box(Wd * 0.9, 0.42, L * 0.46, 0, 1.15, -0.12, M.glass);                      // its windows (a little inside the pillars)
    box(Wd * 0.86, 0.06, L * 0.5, 0, 1.44, -0.12, paint);                        // the roof you can stand on
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const t = MeshBuilder.CreateCylinder('tyre', { diameter: 0.62, height: 0.24, tessellation: 12 }, scene);
      const [wx, wz] = rot(sx * (CAR.hx - 0.1), sz * (CAR.hz - 0.55)); t.position.set(wx, h + 0.31 - (rand() < 0.25 ? 0.12 : 0), wz); t.rotation.set(0, yaw, Math.PI / 2); put(t, M.tyre);
    }
  }
  for (const t of level.trees) {
    const { x, z } = cellCenter(t.c, t.r), h = edgeHeight(level, t.c, t.r, 'n'), ht = 4 + rand() * 2;
    const trunk = MeshBuilder.CreateCylinder('trunk', { diameterBottom: TREE_R * 2, diameterTop: 0.12, height: ht, tessellation: 8 }, scene);
    trunk.position.set(x, h + ht / 2, z); put(trunk, M.bark);
    // bare branches reaching up and out
    for (let k = 0; k < 6; k++) {
      const len = 1.2 + rand() * 1.4, a = rand() * Math.PI * 2, y0 = h + ht * (0.45 + rand() * 0.45), tilt = 0.6 + rand() * 0.5;
      const b = MeshBuilder.CreateCylinder('branch', { diameterBottom: 0.1, diameterTop: 0.02, height: len, tessellation: 5 }, scene);
      b.position.set(x + Math.sin(a) * Math.sin(tilt) * len / 2, y0 + Math.cos(tilt) * len / 2, z + Math.cos(a) * Math.sin(tilt) * len / 2);
      b.rotation.set(tilt, a, 0); put(b, M.bark);
    }
  }
  for (const [mat, list] of byMat) {
    const m = Mesh.MergeMeshes(list, true, true);
    m.material = mat; m.metadata = { pick: 'world' }; m.freezeWorldMatrix(); out.push(m);
  }
  return out;
}
// a lamp on a building front (or a bulb on a wall inside): a bracket, a glowing head, a warm light; a few flicker
function makeLamp(scene, t, M, i) {
  const root = new TransformNode('lamp' + i, scene);
  const y = t.h + (t.inside ? 2.5 : 3.6);
  root.position.set(t.x + t.nrm.x * 0.02, y, t.z + t.nrm.z * 0.02);
  root.lookAt(new Vector3(root.position.x + t.nrm.x, y, root.position.z + t.nrm.z));
  const arm = MeshBuilder.CreateBox('lampArm', { width: 0.05, height: 0.05, depth: t.inside ? 0.12 : 0.55 }, scene);
  arm.parent = root; arm.position.z = t.inside ? 0.06 : 0.27; arm.material = M.iron;
  const head = MeshBuilder.CreateBox('lampHead', { width: 0.3, height: 0.1, depth: 0.2 }, scene);
  head.parent = root; head.position.set(0, -0.05, t.inside ? 0.12 : 0.55); head.material = M.lampHead;
  for (const m of [arm, head]) m.isPickable = false;
  const pos = Vector3.TransformCoordinates(new Vector3(0, -0.2, t.inside ? 0.3 : 0.6), root.computeWorldMatrix(true));
  const light = new PointLight('lampLight' + i, pos, scene);
  light.diffuse = t.inside ? new Color3(0.95, 0.85, 0.65) : new Color3(1, 0.68, 0.36);
  light.specular = new Color3(0.3, 0.22, 0.12);
  light.intensity = t.inside ? 1.1 : 1.7; light.range = t.inside ? 8 : 13;
  const broken = (i * 7919) % 5 === 0;          // one in five flickers like a dying tube
  return { light, pos, base: light.intensity, seed: i * 17.3, steady: !broken, head };
}
