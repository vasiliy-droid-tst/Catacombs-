// Blood for everything that has it (skeletons only chip): a spray from each wound, heavier for a sword cut and flung
// sideways along the stroke; drops that land as splats on the floor; dark wounds left on the body where it was hit;
// and a pool that slowly spreads under each corpse. Spiders bleed green ichor, bloaters yellow bile.
//
// Cheap on the graphics card: all the splats of one colour are a single mesh whose quads are rewritten in place
// (a ring of SPLATS), so hundreds of them still cost one draw call per colour. Pools are a few discs.
import { Mesh, MeshBuilder, VertexData, StandardMaterial, DynamicTexture, ParticleSystem, Color3, Color4, Vector3, Texture } from '../../vendor/babylon.js';
import { heightAt, waterDepth, cellOf, isWall } from './map.js';

const COLORS = {
  blood: { c: [0.46, 0.02, 0.02], spec: 0.5 },
  ichor: { c: [0.2, 0.36, 0.05], spec: 0.6 },
  bile:  { c: [0.36, 0.32, 0.08], spec: 0.55 },
};
const SPLATS = 360, POOLS = 28;

function blobTexture(scene) {
  // a few irregular blots with drips round them, white on transparent (the material tints them)
  const S = 128, tex = new DynamicTexture('bloodBlob', { width: S, height: S }, scene, true);
  const g = tex.getContext();
  g.clearRect(0, 0, S, S);
  g.fillStyle = '#fff';
  const blot = (x, y, r) => { g.beginPath(); for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 2, rr = r * (0.75 + 0.35 * Math.sin(a * 3 + x) * Math.cos(a * 5 + y)); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); };
  blot(64, 64, 34);
  for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.3, d = 34 + (i % 3) * 9; blot(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 5 + (i % 4) * 2.5); }
  tex.update();
  tex.hasAlpha = true;
  tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  return tex;
}
function dropTexture(scene) {
  const S = 32, tex = new DynamicTexture('bloodDrop', { width: S, height: S }, scene, false);
  const g = tex.getContext();
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S); tex.update(); tex.hasAlpha = true;
  return tex;
}

export class Blood {
  constructor(scene, getLevel) {
    this.scene = scene; this.level = getLevel;
    this.blob = blobTexture(scene); this.drop = dropTexture(scene);
    this.kinds = {};
    for (const [name, C] of Object.entries(COLORS)) this.kinds[name] = this.makeKind(name, C);
    this.pools = [];
  }
  makeKind(name, C) {
    const scene = this.scene, col = new Color3(...C.c);
    const mat = new StandardMaterial('splat_' + name, scene);
    mat.diffuseTexture = this.blob; mat.diffuseColor = col; mat.specularColor = new Color3(C.spec, C.spec, C.spec); mat.specularPower = 60;
    mat.useAlphaFromDiffuseTexture = true; mat.transparencyMode = 1;      // alpha test: no sorting, no blending
    mat.zOffset = -2; mat.maxSimultaneousLights = 10; mat.backFaceCulling = false;
    const poolMat = mat.clone('pool_' + name); poolMat.diffuseColor = col.scale(0.8); poolMat.specularPower = 90;
    // one mesh holds every splat of this colour
    const pos = new Float32Array(SPLATS * 12), nrm = new Float32Array(SPLATS * 12), uv = new Float32Array(SPLATS * 8), idx = [];
    for (let i = 0; i < SPLATS; i++) {
      nrm.set([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], i * 12);
      uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
      const b = i * 4; idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    const mesh = new Mesh('splats_' + name, scene);
    const vd = new VertexData(); vd.positions = pos; vd.normals = nrm; vd.uvs = uv; vd.indices = idx;
    vd.applyToMesh(mesh, true);
    mesh.material = mat; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true;
    // spray: drops thrown from the wound that fall under gravity
    const ps = new ParticleSystem('spray_' + name, 400, scene);
    ps.particleTexture = this.drop; ps.emitter = new Vector3();
    ps.color1 = new Color4(C.c[0] * 1.6, C.c[1] * 1.6, C.c[2] * 1.6, 1); ps.color2 = new Color4(C.c[0], C.c[1], C.c[2], 1); ps.colorDead = new Color4(C.c[0] * 0.6, C.c[1] * 0.6, C.c[2] * 0.6, 0);
    ps.minSize = 0.025; ps.maxSize = 0.075; ps.minLifeTime = 0.35; ps.maxLifeTime = 0.8;
    ps.minEmitPower = 1.2; ps.maxEmitPower = 3.6; ps.gravity = new Vector3(0, -9.8, 0);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD; ps.emitRate = 0; ps.updateSpeed = 0.016;
    ps.minEmitBox = new Vector3(-0.03, -0.03, -0.03); ps.maxEmitBox = new Vector3(0.03, 0.03, 0.03);
    ps.start();
    return { mat, poolMat, mesh, pos, next: 0, ps, col };
  }
  // drops flying from pt along dir (and fanned sideways for a cut: side is the stroke's direction)
  spray(pt, dir, kind = 'blood', n = 18, side = null) {
    const K = this.kinds[kind] || this.kinds.blood;
    const d = dir ? new Vector3(dir.x, 0, dir.z) : new Vector3(0, 0, 0);
    if (d.length() > 0) d.normalize();
    K.ps.emitter.copyFrom(pt);
    const s = side || Vector3.Zero();
    K.ps.direction1 = new Vector3(d.x * 0.9 - 0.35 + s.x * 1.4, 0.5, d.z * 0.9 - 0.35 + s.z * 1.4);
    K.ps.direction2 = new Vector3(d.x * 1.5 + 0.35 + s.x * 0.4, 1.6, d.z * 1.5 + 0.35 + s.z * 0.4);
    K.ps.manualEmitCount = Math.min(120, Math.round(n));
    // where the drops come down: a scatter of splats beyond the wound, more for heavier hits
    const lv = this.level();
    const m = Math.max(1, Math.round(n / 9));
    for (let i = 0; i < m; i++) {
      const r = 0.35 + Math.random() * (0.8 + n / 30);
      const sx = s.x * (Math.random() - 0.3) * 1.4, sz = s.z * (Math.random() - 0.3) * 1.4;
      const x = pt.x + d.x * r + sx + (Math.random() - 0.5) * 0.5, z = pt.z + d.z * r + sz + (Math.random() - 0.5) * 0.5;
      this.splat(lv, x, z, 0.07 + Math.random() * 0.13 + n / 400, K);
    }
  }
  splat(lv, x, z, size, K) {
    const { c, r } = cellOf(x, z);
    if (!lv || isWall(lv, c, r) || waterDepth(lv, x, z) > 0.02) return;
    const y = heightAt(lv, x, z) + 0.015, a = Math.random() * Math.PI * 2;
    const i = K.next; K.next = (K.next + 1) % SPLATS;
    const ca = Math.cos(a) * size, sa = Math.sin(a) * size;
    K.pos.set([x - ca + sa, y, z - sa - ca, x + ca + sa, y, z + sa - ca, x + ca - sa, y, z + sa + ca, x - ca - sa, y, z - sa + ca], i * 12);
    K.dirty = true;
  }
  // a dark wound on the body where it was hit (kept until the body is gone)
  wound(sk, zone, pt, kind = 'blood') {
    if ((sk.wounds = (sk.wounds || 0) + 1) > 10) return;
    const nodes = sk.hitboxes?.[zone];
    const at = nodes?.[0]?.parent;
    if (!at || at.isDisposed?.()) return;
    const K = this.kinds[kind] || this.kinds.blood;
    const w = MeshBuilder.CreateSphere('wound', { diameter: 0.07 + Math.random() * 0.05, segments: 5 }, this.scene);
    w.material = K.poolMat; w.isPickable = false;
    w.parent = at;
    at.computeWorldMatrix(true);
    const inv = at.getWorldMatrix().clone().invert();
    const local = Vector3.TransformCoordinates(pt, inv);
    w.position.copyFrom(local);
    w.scaling.set(1, 1.6, 0.45);
  }
  // a pool spreading under a corpse
  pool(x, z, size, kind = 'blood', delay = 0.6, follow = null) {
    const lv = this.level();
    if (!lv || waterDepth(lv, x, z) > 0.02) return;
    const K = this.kinds[kind] || this.kinds.blood;
    const d = MeshBuilder.CreateDisc('pool', { radius: 1, tessellation: 20 }, this.scene);
    // ragged edge
    const p = d.getVerticesData('position');
    for (let i = 3; i < p.length; i += 3) { const a = Math.atan2(p[i + 1], p[i]), k = 0.8 + 0.2 * Math.sin(a * 5 + x) + 0.1 * Math.cos(a * 9 + z); p[i] *= k; p[i + 1] *= k; }
    d.updateVerticesData('position', p);
    d.rotation.x = Math.PI / 2; d.rotation.y = Math.random() * 6.3;
    d.position.set(x, heightAt(lv, x, z) + 0.02 + this.pools.length * 0.0004, z);
    d.material = K.poolMat; d.isPickable = false; d.scaling.setAll(0.001);
    this.pools.push({ mesh: d, t: -delay, size, follow });
    if (this.pools.length > POOLS) this.pools.shift().mesh.dispose();
  }
  update(dt) {
    for (const K of Object.values(this.kinds)) if (K.dirty) { K.mesh.updateVerticesData('position', K.pos); K.dirty = false; }
    for (const P of this.pools) {
      if (P.t > 7) continue;
      P.t += dt;
      // under a body still falling (a ragdoll), the pool moves with it until it comes to rest
      const F = P.follow;
      if (F && P.t < 2.5 && !F.dying?.rag?.asleep) { const lv = this.level(); P.mesh.position.x = F.x; P.mesh.position.z = F.z; if (lv) P.mesh.position.y = heightAt(lv, F.x, F.z) + 0.02 + 0.0004 * this.pools.indexOf(P); }
      const k = Math.max(0, Math.min(1, P.t / 7));
      P.mesh.scaling.setAll(Math.max(0.001, P.size * (1 - (1 - k) ** 3)));
    }
  }
  clear() {
    for (const P of this.pools) P.mesh.dispose();
    this.pools = [];
    for (const K of Object.values(this.kinds)) { K.pos.fill(0); K.dirty = true; K.next = 0; }
  }
}
