// The characters' skeleton: real bones under one continuous skin, moved by recorded human movement (anims.js).
// The joints are plain TransformNodes (weapons and hit zones hang on them); a Babylon Skeleton follows them, and the
// graphics chip bends the skin. Sampler mixes the recordings: standing, walking, running, crouching, in the air…
import { Mesh, VertexData, Matrix, Quaternion, Vector3, Skeleton, Bone } from '../vendor/babylon.js';
import { BONES, PARENT, CLIPS, DATA } from './anims.js';

export { BONES, CLIPS };
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const NB = BONES.length, STRIDE = NB * 4 + 3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;

// how far forward a thigh points in a recording's frame f (sine of the angle), to line the steps of the gaits up
function thighAt(c, f, bone) {
  const o = c.at + f * STRIDE + bone * 4, x = DATA[o] / 32767, y = DATA[o + 1] / 32767, z = DATA[o + 2] / 32767, w = DATA[o + 3] / 32767;
  return -2 * (y * z + x * w);            // z of (0, -1, 0) turned by the rotation
}
for (const k of ['walk', 'jog', 'sprint', 'sneak', 'zwalk']) {
  const c = CLIPS[k]; let best = -9;
  // the middle of the left leg's reach forward: where left minus right is largest
  for (let f = 0; f < c.n - 1; f++) { const v = thighAt(c, f, B.hipL) - thighAt(c, f, B.hipR); if (v > best) { best = v; c.off = f / (c.n - 1); } }
  c.len = c.speed * c.t;                  // metres covered by one cycle (two steps)
}

// mixes recordings into one pose: q (a rotation for every bone, in its parent's frame) and p (the hips' offset)
export class Sampler {
  constructor() { this.q = Array.from({ length: NB }, () => new Quaternion()); this.p = new Vector3(); this.acc = new Float32Array(STRIDE); this.sum = 0; }
  begin() { this.acc.fill(0); this.sum = 0; }
  // add a recording at u (0..1 through it) with weight w
  add(name, u, w) {
    if (w < 0.001) return;
    const c = CLIPS[name], A = this.acc;
    u = c.loop ? u - Math.floor(u) : clamp(u, 0, 1);
    const f = u * (c.n - 1), i = Math.min(c.n - 2, Math.floor(f)), k = f - i, a = c.at + i * STRIDE, b = a + STRIDE;
    for (let j = 0; j < NB * 4; j += 4) {
      const x = lerp(DATA[a + j], DATA[b + j], k), y = lerp(DATA[a + j + 1], DATA[b + j + 1], k), z = lerp(DATA[a + j + 2], DATA[b + j + 2], k), q = lerp(DATA[a + j + 3], DATA[b + j + 3], k);
      const s = (A[j] * x + A[j + 1] * y + A[j + 2] * z + A[j + 3] * q < 0 ? -w : w) / 32767;
      A[j] += x * s; A[j + 1] += y * s; A[j + 2] += z * s; A[j + 3] += q * s;
    }
    for (let j = NB * 4; j < STRIDE; j++) A[j] += lerp(DATA[a + j], DATA[b + j], k) * w / 10000;
    this.sum += w;
  }
  end() {
    const A = this.acc, n = this.sum || 1;
    for (let i = 0; i < NB; i++) { const j = i * 4, l = Math.hypot(A[j], A[j + 1], A[j + 2], A[j + 3]) || 1; this.q[i].set(A[j] / l, A[j + 1] / l, A[j + 2] / l, A[j + 3] / l); }
    this.p.set(A[NB * 4] / n, A[NB * 4 + 1] / n, A[NB * 4 + 2] / n);
    return this;
  }
}

// the gait for a speed (metres a second, in the model's own size): weights of standing, walking, jogging and
// sprinting, and how many cycles a second keep the feet from sliding
export function gait(v) {
  const W = CLIPS.walk.speed, J = CLIPS.jog.speed, S = CLIPS.sprint.speed;
  const go = clamp(v / (W * 0.8), 0, 1), j = clamp((v - W) / (J * 0.8 - W), 0, 1), s = clamp((v - J * 0.95) / (S * 0.95 - J * 0.95), 0, 1);
  const w = { idle: 1 - go, walk: go * (1 - j), jog: go * j * (1 - s), sprint: go * j * s };
  const len = go ? (w.walk * CLIPS.walk.len + w.jog * CLIPS.jog.len + w.sprint * CLIPS.sprint.len) / go : 1;
  return { w, rate: Math.min(2.2, v / Math.max(0.6, len)) };
}

// ---- small rotation helpers (Babylon multiplies left to right for quaternions as parent.multiply(child))
export const rotX = (a, o = new Quaternion()) => o.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2));
export const rotY = (a, o = new Quaternion()) => o.set(0, Math.sin(a / 2), 0, Math.cos(a / 2));
export const rotZ = (a, o = new Quaternion()) => o.set(0, 0, Math.sin(a / 2), Math.cos(a / 2));
export const mul = (a, b) => a.multiply(b);
export const inv = q => new Quaternion(-q.x, -q.y, -q.z, q.w);
// how far a limb's rotation swings it forward (negative x rotation = forward, as in the rest of the game)
export const pitchOf = q => Math.atan2(2 * (q.y * q.z + q.x * q.w), 1 - 2 * (q.x * q.x + q.z * q.z));
// a hinge's bend
export const bendOf = q => 2 * Math.atan2(q.x, q.w);

// how to bend hip and knee so a foot rises by s (knee bend k; a, b: thigh and shin); s below 0 stretches the leg
export function legIK(k, s, a = 0.43, b = 0.405, least = 0.36) {
  if (Math.abs(s) < 0.002) return [0, 0];
  const L = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(k)), L2 = clamp(L - s, least, Math.max(L, a + b - 0.004)), k2 = Math.acos(clamp((L2 * L2 - a * a - b * b) / (2 * a * b), -1, 1));
  return [-(Math.atan2(b * Math.sin(k2), a + b * Math.cos(k2)) - Math.atan2(b * Math.sin(k), a + b * Math.cos(k))), k2 - k];
}
// feet on stairs and slopes. f: a memory of its own; feet: for left and right { k: the knee's bend, z: how far ahead of the hips };
// way: +1 forward, -1 backwards, 0 standing; at(i, z): the ground under foot i at z, over the floor it stands on.
// The foot that carries stays on its step and the hips sink only as far as that leg cannot stretch; the foot that swings
// is lifted over the edge it is coming to. Returns the bends, and how far the hips sink (f.drop, below 0). tall: hips higher, on straighter legs
export function footing(f, dt, feet, way, at, a = 0.43, b = 0.405, tall = 0) {
  f.z ||= [0, 0]; f.sw ||= [0, 0]; f.s ||= [0, 0]; let drop = 0;
  const d = feet.map((o, i) => {
    const v = dt > 0 ? (o.z - f.z[i]) / dt * way : 0; f.z[i] = o.z; f.sw[i] += ((v > 0.25 ? 1 : 0) - f.sw[i]) * Math.min(1, dt * 22);
    const here = at(i, o.z), sw = f.sw[i], over = sw > 0.05 ? Math.max(here, at(i, o.z + 0.15 * way), at(i, o.z + 0.3 * way)) : here, y = lerp(here, over + (over > here + 0.03 ? 0.04 : 0), sw);
    const spare = a + b - 0.01 - Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(o.k));
    drop = Math.min(drop, (here + Math.max(0, spare) * 0.75) * (1 - sw)); return y;
  });
  f.drop = lerp(f.drop || 0, drop + tall, Math.min(1, dt * 12));
  return feet.map((o, i) => { let s = d[i] - f.drop; if (s < 0) s *= 1 - 0.65 * f.sw[i]; f.s[i] += (s - f.s[i]) * Math.min(1, dt * 24); return legIK(o.k, f.s[i], a, b); });
}

// bones that follow joints: rig = [{ node, up (its parent's place in the list, or -1), rest (its matrix there when the skin was made) }]
export function boneUp(scene, name, rig) {
  const skeleton = new Skeleton(name, name, scene), bones = [];
  for (const r of rig) { const b = new Bone(r.node.name, skeleton, r.up < 0 ? null : bones[r.up], r.rest.clone()); b.linkTransformNode(r.node); bones.push(b); }
  return skeleton;
}

// ---- the skin. Every plain mesh hanging on one of the joints (not on something carried: skip) is melted into one
// skinned mesh per material. weigh(mesh, joint, x, y, z) may return [[joint, weight], …] for a vertex (in the resting
// body's frame) so the skin bends softly; by default a piece follows its own joint.
export function buildSkin(scene, name, root, joints, skip, weigh) {
  const index = new Map(joints.map((j, i) => [j, i]));
  root.computeWorldMatrix(true); for (const j of joints) j.computeWorldMatrix(true);
  const rig = joints.map(j => ({ node: j, up: index.has(j.parent) ? index.get(j.parent) : -1, rest: j._localMatrix.clone() })), skeleton = boneUp(scene, name + 'Skel', rig);
  const toRoot = Matrix.Invert(root.getWorldMatrix()), groups = new Map(), old = [];
  const walk = (n, joint) => {
    for (const c of n.getChildren()) {
      if (skip.has(c)) continue;
      const own = index.has(c) ? c : joint;
      if (c instanceof Mesh && own && c.isVisible && !c.metadata?.keep && !c.metadata?.pick && c.getTotalVertices()) {
        if (!groups.has(c.material)) groups.set(c.material, []);
        groups.get(c.material).push([c, own]); old.push(c);
      }
      walk(c, own);
    }
  };
  walk(root, null);
  const out = [];
  for (const [mat, list] of groups) {
    let vd = null; const mi = [], mw = [];
    for (const [m, own] of list) {
      const d = VertexData.ExtractFromMesh(m, true, true);
      if (!d.uvs) d.uvs = new Array((d.positions.length / 3) * 2).fill(0);
      d.colors = null; d.uvs2 = null;
      d.transform(m.computeWorldMatrix(true).multiply(toRoot));
      const p = d.positions;
      for (let i = 0; i < p.length; i += 3) {
        let w = weigh?.(m, own, p[i], p[i + 1], p[i + 2], i / 3) || [[own, 1]];
        w = w.filter(q => q[1] > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4);
        const s = w.reduce((q, e) => q + e[1], 0);
        for (let k = 0; k < 4; k++) { mi.push(w[k] ? index.get(w[k][0]) : 0); mw.push(w[k] ? w[k][1] / s : 0); }
      }
      if (!vd) vd = d; else vd.merge(d);
    }
    const mesh = new Mesh(name + '-' + (mat?.name || 'skin'), scene);
    vd.applyToMesh(mesh);
    mesh.setVerticesData('matricesIndices', new Float32Array(mi), false);
    mesh.setVerticesData('matricesWeights', new Float32Array(mw), false);
    mesh.parent = root; mesh.material = mat; mesh.isPickable = false; mesh.skeleton = skeleton; mesh.numBoneInfluencers = 4;
    mesh.metadata = { keep: true, skin: true };
    // the resting body's box, made big enough for any pose, so it isn't dropped from view when an arm reaches out
    mesh.alwaysSelectAsActiveMesh = false;
    mesh.setBoundingInfo?.(boundsFor(mesh));
    out.push(mesh);
  }
  for (const m of old) if (!m.isDisposed()) { for (const c of m.getChildren()) c.parent = m.parent; m.dispose(true); }
  return { skeleton, meshes: out, rig };
}
function boundsFor(mesh) {
  const info = mesh.getBoundingInfo(), C = info.constructor;
  return new C(new Vector3(-1.1, -0.3, -1.3), new Vector3(1.1, 2.3, 1.3));
}
export { PARENT };
