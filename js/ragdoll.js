// Ragdolls for the fallen. After a short death animation (the knees go, the body starts to tip), the body is handed to a
// little physics model: fifteen points at the joints (pelvis, chest, head, shoulders, elbows, hands, hips, knees, feet)
// held together by sticks the length of the bones, the torso kept rigid by cross-braces. Gravity pulls them down, the
// floor and walls of the level stop them, and the model's joints are turned each frame to follow the points.
//
// Walking into a body kicks it: the points near your feet get your speed and a little lift, and the sticks drag the rest
// along. Bodies go to sleep once they lie still and wake when kicked, so a floor full of them costs next to nothing.
// It all runs on every screen on its own (the bodies are scenery); everyone's feet kick them.
import { Vector3, Quaternion } from '../vendor/babylon.js';

const G = 11.5, DAMP = 0.992, ITER = 8;
// points: [node, offset in the node's own space, radius, torso?]
const PTS = [
  ['hips', [0, 0, 0], 0.13, 1],        // 0 pelvis
  ['neck', [0, 0, 0], 0.13, 1],        // 1 chest
  ['head', [0, 0.24, 0], 0.11, 0],     // 2 top of the head
  ['shoulderL', [0, 0, 0], 0.09, 1],   // 3
  ['elbowL', [0, 0, 0], 0.07, 0],      // 4
  ['elbowL', [0, -0.3, 0], 0.06, 0],   // 5 hand
  ['shoulderR', [0, 0, 0], 0.09, 1],   // 6
  ['elbowR', [0, 0, 0], 0.07, 0],      // 7
  ['elbowR', [0, -0.3, 0], 0.06, 0],   // 8
  ['hipL', [0, 0, 0], 0.1, 1],         // 9
  ['kneeL', [0, 0, 0], 0.08, 0],       // 10
  ['kneeL', [0, -0.47, 0], 0.07, 0],   // 11 foot
  ['hipR', [0, 0, 0], 0.1, 1],         // 12
  ['kneeR', [0, 0, 0], 0.08, 0],       // 13
  ['kneeR', [0, -0.47, 0], 0.07, 0],   // 14
];
const TORSO = [0, 1, 3, 6, 9, 12];
const LIMBS = [[1, 2], [3, 4], [4, 5], [6, 7], [7, 8], [9, 10], [10, 11], [12, 13], [13, 14]];
// soft limits: the head can't fold into the chest, hands and feet can't fold back onto the shoulder or hip
const SOFT = [[3, 2, 0.75], [6, 2, 0.75], [0, 2, 0.8], [3, 5, 0.45], [6, 8, 0.45], [9, 11, 0.22], [12, 14, 0.22], [9, 12, 1], [11, 14, 0.25]];
// which part each point belongs to (a severed part takes its points with it)
const PART = { 2: 'head', 3: 'armL', 4: 'armL', 5: 'armL', 6: 'armR', 7: 'armR', 8: 'armR', 10: 'legL', 11: 'legL', 13: 'legR', 14: 'legR' };

// where each point is now, from the model's nodes (the chain is brought up to date first)
export function samplePoints(sk) {
  const N = sk.nodes, out = new Float32Array(PTS.length * 3);
  sk.root.computeWorldMatrix(true);
  for (const k of ['hips', 'spine', 'neck', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'hipL', 'kneeL', 'hipR', 'kneeR']) if (!N[k].metadata?.loose) N[k].computeWorldMatrix(true);
  const v = new Vector3();
  PTS.forEach(([n, o], i) => {
    v.set(o[0], o[1], o[2]);
    const w = Vector3.TransformCoordinates(v, N[n].getWorldMatrix());
    out[i * 3] = w.x; out[i * 3 + 1] = w.y; out[i * 3 + 2] = w.z;
  });
  return out;
}

const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qConj = q => [-q[0], -q[1], -q[2], q[3]];
function qRot(q, v) {   // rotate v by q
  const [x, y, z, w] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
function qArc(a, b) {   // the shortest turn taking unit a onto unit b
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d < -0.9999) return Math.abs(a[0]) < 0.9 ? [1, 0, 0, 0] : [0, 0, 1, 0];
  const q = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + d], l = Math.hypot(...q);
  return q.map(x => x / l);
}
function qAxes(r, u, f) {  // the turn taking x, y, z onto r, u, f
  const m00 = r[0], m01 = u[0], m02 = f[0], m10 = r[1], m11 = u[1], m12 = f[1], m20 = r[2], m21 = u[2], m22 = f[2], t = m00 + m11 + m22;
  let q;
  if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]; }
  const l = Math.hypot(...q); return q.map(x => x / l);
}
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

export class Ragdoll {
  // prev: the points a frame ago (so the body keeps the speed the animation gave it); push: an extra shove [x, y, z] on the torso
  constructor(sk, level, ground, wall, prev = null, push = null) {
    this.sk = sk; this.level = level; this.ground = ground; this.wall = wall;
    this.p = samplePoints(sk);
    this.q = prev ? Float32Array.from(prev) : Float32Array.from(this.p);
    const sc = sk.root.scaling.y;
    this.sc = sc; this.mass = sc * sc * sc * (sk.kind === 'brute' || sk.kind === 'bloater' ? 2 : sk.kind === 'orc' ? 1.4 : sk.boss ? 3 : 1);
    this.r = PTS.map(([, , r]) => r * sc);
    // a part already gone takes its points out of play
    const N = sk.nodes;
    this.on = PTS.map(([n], i) => !N[n].metadata?.loose && !(PART[i] && sk.body.parts[PART[i]]?.gone && PART[i] !== 'head'));
    if (N.head.metadata?.loose) this.on[2] = false;
    const d = (a, b) => Math.hypot(this.p[a * 3] - this.p[b * 3], this.p[a * 3 + 1] - this.p[b * 3 + 1], this.p[a * 3 + 2] - this.p[b * 3 + 2]);
    this.sticks = [];
    for (let i = 0; i < TORSO.length; i++) for (let j = i + 1; j < TORSO.length; j++) this.sticks.push([TORSO[i], TORSO[j], d(TORSO[i], TORSO[j]), 0]);
    for (const [a, b] of LIMBS) this.sticks.push([a, b, d(a, b), 0]);
    for (const [a, b, k] of SOFT) this.sticks.push([a, b, d(a, b) * k, 1]);     // (a minimum only)
    this.sticks = this.sticks.filter(([a, b]) => this.on[a] && this.on[b]);
    if (push) for (const i of [0, 1, 3, 6]) { this.q[i * 3] -= push[0] / 60; this.q[i * 3 + 1] -= push[1] / 60; this.q[i * 3 + 2] -= push[2] / 60; }
    this.still = 0; this.asleep = false;
    this.from = []; this.age = 0;       // how the limbs were held: they ease from there into the fall
    if (sk.rig) for (const k of ['chest', 'clavL', 'clavR', 'neck', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'hipL', 'kneeL', 'hipR', 'kneeR']) if (!N[k].metadata?.loose) this.from.push([N[k], N[k].rotationQuaternion.clone(), new Quaternion()]);
    for (const k of ['hips', 'spine', 'chest', 'clavL', 'clavR', 'neck', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'hipL', 'kneeL', 'hipR', 'kneeR']) {
      const n = N[k]; if (!n || n.metadata?.loose) continue;
      n.rotationQuaternion = n.rotationQuaternion || new Quaternion(); n.rotationQuaternion.copyFromFloats(0, 0, 0, 1);
    }
    sk.root.rotationQuaternion = sk.root.rotationQuaternion || new Quaternion();
    this.hipsY = N.hips.position.y;
    this.neckY = N.neck.position.y;
  }
  step(dt) {
    if (this.asleep) return;
    dt = Math.min(dt, 1 / 30);
    const p = this.p, q = this.q, n = PTS.length;
    let moved = 0;
    // struck down where it stood: as long as the trunk is upright it goes on tipping over (tip: which way)
    const high = p[4] - p[1], long = Math.hypot(p[3] - p[0], high, p[5] - p[2]) || 1, up = this.tip && this.age < 4 && high / long > 0.3;
    if (up) { const f = 7.5 * this.sc * dt * dt; for (const [i, k] of [[1, 1], [2, 1], [3, 1], [6, 1], [0, -0.35], [9, -0.35], [12, -0.35]]) { p[i * 3] += this.tip[0] * f * k; p[i * 3 + 2] += this.tip[1] * f * k; } }
    // and its legs slide out from under it instead of propping it up
    const prop = this.slip = this.tip && this.age < 6 && p[1] - this.ground(p[0], p[2]) > 0.2 * this.sc;
    if (prop) { const f = 5.5 * this.sc * dt * dt; for (const [i, k, s] of [[10, 0.5, 1], [11, 1.2, 1], [13, 0.5, -1], [14, 1.2, -1]]) { { const y = i * 3 + 1, rise = p[y] - q[y]; if (rise > 0) q[y] += rise * 0.6; }      // (sliding, not kicking up)
      if (p[i * 3 + 1] > p[1] - 0.05) continue; p[i * 3] -= (this.tip[0] + this.tip[1] * 0.3 * s) * f * k; p[i * 3 + 2] -= (this.tip[1] - this.tip[0] * 0.3 * s) * f * k; } }
    for (let i = 0; i < n; i++) {
      if (!this.on[i]) continue;
      const o = i * 3;
      for (let k = 0; k < 3; k++) {
        const cur = p[o + k], v = (cur - q[o + k]) * DAMP;
        q[o + k] = cur; p[o + k] = cur + v + (k === 1 ? -G * dt * dt : 0);
      }
    }
    for (let it = 0; it < ITER; it++) {
      for (const [a, b, len, soft] of this.sticks) {
        const ao = a * 3, bo = b * 3;
        const dx = p[bo] - p[ao], dy = p[bo + 1] - p[ao + 1], dz = p[bo + 2] - p[ao + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
        if (soft && d >= len) continue;
        const k = (d - len) / d * 0.5;
        p[ao] += dx * k; p[ao + 1] += dy * k; p[ao + 2] += dz * k;
        p[bo] -= dx * k; p[bo + 1] -= dy * k; p[bo + 2] -= dz * k;
      }
      this.collide();
    }
    for (let i = 0; i < n; i++) if (this.on[i]) moved = Math.max(moved, Math.abs(p[i * 3] - q[i * 3]) + Math.abs(p[i * 3 + 1] - q[i * 3 + 1]) + Math.abs(p[i * 3 + 2] - q[i * 3 + 2]));
    this.still = moved < 0.0025 && !up && !prop ? this.still + dt : 0;
    if (this.still > 0.8) this.asleep = true;
    this.age += dt; this.apply();
  }
  collide() {
    const p = this.p, q = this.q;
    for (let i = 0; i < PTS.length; i++) {
      if (!this.on[i]) continue;
      const o = i * 3, r = this.r[i];
      // walls: back out the way it came, along whichever axis crossed
      if (this.wall(p[o], p[o + 2])) {
        if (!this.wall(q[o], p[o + 2])) p[o] = q[o];
        else if (!this.wall(p[o], q[o + 2])) p[o + 2] = q[o + 2];
        else { p[o] = q[o]; p[o + 2] = q[o + 2]; }
      }
      const g = this.ground(p[o], p[o + 2]) + r;
      if (p[o + 1] < g) {
        p[o + 1] = g;
        // friction on the floor: most of the sliding is lost
        const f = this.slip && i > 9 && i !== 12 ? 0.02 : 0.35;      // (legs sliding out from under it don't grip)
        q[o] += (p[o] - q[o]) * f; q[o + 2] += (p[o + 2] - q[o + 2]) * f;
      }
    }
  }
  // a foot at (x, z) moving at (vx, vz): kick whatever it touches. Returns how hard it hit (0 for a miss)
  kick(x, z, h, vx, vz, reach = 0.45) {
    const sp = Math.hypot(vx, vz); if (sp < 0.6) return 0;
    const p = this.p, q = this.q, ux = vx / sp, uz = vz / sp;
    let hit = 0;
    for (let i = 0; i < PTS.length; i++) {
      if (!this.on[i]) continue;
      const o = i * 3, dx = p[o] - x, dz = p[o + 2] - z, d = Math.hypot(dx, dz);
      if (d > reach + this.r[i] || p[o + 1] > h + 0.7 || dx * ux + dz * uz < -0.1) continue;
      hit++;
    }
    if (!hit) return 0;
    // the whole body gets going the way you walk, the touched points faster, with a little lift. It sets the speed
    // rather than adding to it, so walking on into a body pushes it along instead of launching it
    const k = Math.min(4.5, sp * 1.25 + 0.9) / Math.sqrt(this.mass), dt = 1 / 60, now = performance.now();
    const fresh = now - (this.kickedAt || 0) > 400; if (fresh) this.kickedAt = now;
    for (let i = 0; i < PTS.length; i++) {
      if (!this.on[i]) continue;
      const o = i * 3, dx = p[o] - x, dz = p[o + 2] - z, near = Math.max(0, 1 - Math.hypot(dx, dz) / 1.4);
      const f = k * (0.25 + 0.9 * near) * dt, along = (p[o] - q[o]) * ux + (p[o + 2] - q[o + 2]) * uz;
      if (along < f) { q[o] -= ux * (f - along); q[o + 2] -= uz * (f - along); }
      if (fresh) q[o + 1] -= (0.6 + Math.random() * 0.8) * near * k * 0.45 * dt;
      // and out of your way
      if (near > 0.5 && Math.hypot(dx, dz) < reach) { const s = (reach - Math.hypot(dx, dz)) * 0.5; p[o] += ux * s; p[o + 2] += uz * s; }
    }
    this.asleep = false; this.still = 0;
    return fresh ? k : 0;
  }
  center() { return { x: this.p[0], z: this.p[2], y: this.p[1] }; }
  // turn the model's joints to follow the points
  apply() {
    const sk = this.sk, N = sk.nodes, p = this.p, sc = this.sc;
    const P = i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const pel = P(0), up = norm(sub(P(1), pel));
    let right = norm([p[18] - p[9] + p[36] - p[27], p[19] - p[10] + p[37] - p[28], p[20] - p[11] + p[38] - p[29]]);
    const dd = right[0] * up[0] + right[1] * up[1] + right[2] * up[2];
    right = norm([right[0] - up[0] * dd, right[1] - up[1] * dd, right[2] - up[2] * dd]);
    const fwd = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]];
    const Q = qAxes(right, up, fwd);
    sk.root.rotationQuaternion.copyFromFloats(Q[0], Q[1], Q[2], Q[3]);
    // the pelvis point is where the hips node sits: place the root under it
    const off = qRot(Q, [N.hips.position.x * sc, this.hipsY * sc, N.hips.position.z * sc]);
    sk.root.position.set(pel[0] - off[0], pel[1] - off[1], pel[2] - off[2]);
    sk.x = pel[0]; sk.z = pel[2];
    // bones hang along -y (arms, legs) or stand along +y (the neck): turn each so it points at its next point
    const aim = (node, parentQ, from, to, rest) => {
      if (node.metadata?.loose) return parentQ;
      const d = norm(sub(P(to), P(from))), local = qRot(qConj(parentQ), d), q = qArc(rest, local);
      node.rotationQuaternion.copyFromFloats(q[0], q[1], q[2], q[3]);
      return qMul(parentQ, q);
    };
    const DOWN = [0, -1, 0], UP = [0, 1, 0];
    if (this.on[2]) aim(N.neck, Q, 1, 2, UP);
    if (this.on[4]) { const s = aim(N.shoulderL, Q, 3, 4, DOWN); if (this.on[5]) aim(N.elbowL, s, 4, 5, DOWN); }
    if (this.on[7]) { const s = aim(N.shoulderR, Q, 6, 7, DOWN); if (this.on[8]) aim(N.elbowR, s, 7, 8, DOWN); }
    if (this.on[10]) { const s = aim(N.hipL, Q, 9, 10, DOWN); if (this.on[11]) aim(N.kneeL, s, 10, 11, DOWN); }
    if (this.on[13]) { const s = aim(N.hipR, Q, 12, 13, DOWN); if (this.on[14]) aim(N.kneeR, s, 13, 14, DOWN); }
    if (this.age < 0.25) { const k = this.age / 0.25; for (const [n, q0, q1] of this.from) { q1.copyFrom(['chest', 'clavL', 'clavR'].includes(n.name) ? Quaternion.Identity() : n.rotationQuaternion); Quaternion.SlerpToRef(q0, q1, k, n.rotationQuaternion); } }
    else if (this.from.length) { for (const [n] of this.from) if (['chest', 'clavL', 'clavR'].includes(n.name)) n.rotationQuaternion.set(0, 0, 0, 1); this.from.length = 0; }
  }
}
