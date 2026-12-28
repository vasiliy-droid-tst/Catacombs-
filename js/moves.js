// How the walking monsters move: recorded human movement (anims.js, through rig.js) picked and mixed for each kind, blows
// timed to the fight's own clock (a blow lands when it counts), the hurt, the crippled and the uneven floor laid over it.
import { Quaternion } from '../vendor/babylon.js';
import { Sampler, gait, CLIPS, B, BONES, rotX, rotY, rotZ, bendOf } from './rig.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k, ease = t => t * t * (3 - 2 * t);
// joints of skeleton.js by the recordings' names
export const NODE = { hips: 'hips', torso: 'spine', chest: 'chest', neck: 'neck', head: 'head', jaw: 'jaw', clavL: 'clavL', armL: 'shoulderL', foreL: 'elbowL', wristL: 'wristL', clavR: 'clavR', armR: 'shoulderR', foreR: 'elbowR', wristR: 'wristR',
  hipL: 'hipL', kneeL: 'kneeL', ankleL: 'ankleL', toeL: 'toeL', hipR: 'hipR', kneeR: 'kneeR', ankleR: 'ankleR', toeR: 'toeR' };
const UPPER = ['torso', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'clavR', 'armR', 'foreR'].map(b => B[b]);
const LEFT = ['clavL', 'armL', 'foreL'].map(b => B[b]);

// blows: a recording, where in it the wind-up ends and the blow has gone through, and how it is recovered from
const BLOWS = {
  chop: { c: 'chop', a: 0.17, b: 0.4, end: 0.5 }, cut: { c: 'slash', a: 0.38, b: 0.72, rec: 'slashRec' }, back: { c: 'cutB', a: 0.34, b: 0.66, rec: 'cutBRec' },
  claw: { c: 'zclaw', a: 0.27, b: 0.47, end: 1 }, hook: { c: 'hook', a: 0.36, b: 0.66, end: 1 },
};
// kinds: rest (standing), up/upK (how the arms and trunk are held on the move, how strongly), gait 'z' (the dead shuffle),
// lean/head/low (stoop, head up, sunk hips), loose (how much the body sways and lags), blows (in turn)
const HOW = {
  skeleton: { rest: 'ready', up: 'ready', upK: 0.5, lean: 0.1, head: -0.05, low: 0, loose: 1, blows: ['cut', 'back', 'chop'] },
  archer: { rest: 'idle', lean: 0.08, head: -0.05, loose: 1, blows: ['hook'] },
  zombie: { rest: 'zidle', gait: 'z', up: 'zwalk', upK: 0.75, lean: 0.08, head: 0.1, roll: 0.16, loose: 1.4, blows: ['claw', 'claw', 'hook'] },
  goblin: { rest: 'ready', up: 'ready', upK: 0.6, lean: 0.3, head: -0.32, low: 0.05, loose: 1.1, twitch: 1, blows: ['back', 'cut', 'hook'] },
  brute: { rest: 'ready', up: 'zidle', upK: 0.3, lean: 0.24, head: -0.2, wide: 0.24, loose: 0.8, blows: ['chop', 'back'] },
  orc: { rest: 'ready', up: 'guard', upK: 0.8, leftUp: 1, lean: 0.16, head: -0.12, wide: 0.1, loose: 0.8, blows: ['chop', 'cut', 'back'] },
  bandit: { rest: 'ready', up: 'ready', upK: 0.7, lean: 0.1, head: -0.06, loose: 0.7, blows: ['cut', 'back', 'chop'] },
  bowman: { rest: 'idle', lean: 0.08, loose: 0.7, blows: ['hook'] },
  sorcerer: { rest: 'idle', lean: 0.03, loose: 0.6, staff: 1, blows: ['hook'] },
  ghoul: { rest: 'zidle', up: 'zwalk', upK: 0.55, lean: 0.55, head: -0.6, low: 0.13, loose: 1.3, twitch: 1.2, blows: ['claw', 'hook', 'back'] },
  bloater: { rest: 'zidle', gait: 'z', up: 'zidle', upK: 0.5, lean: -0.08, head: 0.12, wide: 0.42, roll: 0.05, loose: 1.6, blows: ['hook'] },
  necro: { rest: 'idle', lean: 0.2, head: -0.12, loose: 0.6, staff: 1, blows: ['hook'] },
};
const base = new Sampler(), over = new Sampler(), Q = BONES.map(() => new Quaternion()), T = new Quaternion(), T2 = new Quaternion();
const X = a => rotX(a), Y = a => rotY(a), Z = a => rotZ(a);
const bend = (b, q) => q.multiplyToRef(Q[B[b]], Q[B[b]]);      // turned in its parent's frame
const euler = (x, y, z) => Quaternion.FromEulerAngles(x, y, z);
const arm = (s, sh, el, k) => { if (k <= 0) return; Quaternion.SlerpToRef(Q[B['clav' + s]], T.set(0, 0, 0, 1), k * 0.6, Q[B['clav' + s]]); Quaternion.SlerpToRef(Q[B['arm' + s]], euler(-sh[0], sh[1], sh[2]), k, Q[B['arm' + s]]); Quaternion.SlerpToRef(Q[B['fore' + s]], X(el), k, Q[B['fore' + s]]); };

// ab: abilities (body.js); ground(x, z): the floor's height under a point; returns how far the draw of a bow is (0..1)
export function moveHumanoid(sk, dt, ab, ground = null, strikeT = 0.2) {
  const N = sk.nodes, H = HOW[sk.kind] || HOW.skeleton, sc = sk.root.scaling.y || 1, t = sk.t + sk.id * 1.7, st = sk.state, crawl = ab.crawling;
  const m = sk.mv || (sk.mv = { x: sk.x, z: sk.z, yaw: sk.yaw, v: 0, dir: 0, ph: sk.id % 7 / 7, lead: 0, blow: 0, was: null, q: null, up: 1, sway: 0 });
  // how fast it really goes, and which way across its own front
  if (dt > 0) {
    const dx = sk.x - m.x, dz = sk.z - m.z, d = Math.hypot(dx, dz), v = d > 1 ? 0 : d / dt / sc, k = Math.min(1, dt * 9);
    m.v += (v - m.v) * k; m.x = sk.x; m.z = sk.z;
    if (d > 1e-4 && v > 0.15) { let a = Math.atan2(dx, dz) - sk.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); let e = a - m.dir; e = Math.atan2(Math.sin(e), Math.cos(e)); m.dir += e * k; }
    let w = sk.yaw - m.yaw; w = Math.atan2(Math.sin(w), Math.cos(w)); m.yaw = sk.yaw; m.lead += (clamp(w / dt, -5, 5) * 0.09 - m.lead) * Math.min(1, dt * 7);
  }
  const alert = st !== 'dormant', v = st === 'leap' ? 0 : Math.min(m.v, 6);
  let go = Math.cos(m.dir) < -0.35 ? -1 : 1, legs = m.dir - (go < 0 ? Math.PI : 0); legs = clamp(Math.atan2(Math.sin(legs), Math.cos(legs)), -1.1, 1.1) * clamp(v / 0.6, 0, 1);
  // ---- the legs' and the whole body's movement
  const hold = H.rest, S = base; S.begin();
  const G = gait(v);
  if (H.gait === 'z') {
    // the shuffle, hurried on with a common walk
    const g = clamp(v / 0.45, 0, 1), f = clamp((v - 0.7) / 1.4, 0, 0.75); m.ph += go * dt * v / Math.max(0.3, lerp(CLIPS.zwalk.len, CLIPS.walk.len, f)) * (g ? 1 : 0);
    S.add(hold, t / CLIPS[hold].t, 1 - g); S.add('zwalk', m.ph + CLIPS.zwalk.off, g * (1 - f)); S.add('walk', m.ph + CLIPS.walk.off, g * f);
  } else {
    m.ph += go * dt * G.rate; const calm = st === 'dormant' ? 1 : 0.35, h0 = hold === 'ready' ? 'idle' : hold;            // (the sword stance alone is very wide)
    S.add(h0, t / CLIPS[h0].t, G.w.idle * calm); S.add(hold, t / CLIPS[hold].t, G.w.idle * (1 - calm));
    for (const k of ['walk', 'jog', 'sprint']) S.add(k, m.ph + CLIPS[k].off, G.w[k]);
  }
  S.end(); for (let i = 0; i < Q.length; i++) Q[i].copyFrom(S.q[i]);
  let py = S.p.y, px = S.p.x, pz = S.p.z;
  const mv = 1 - G.w.idle;
  if (H.up && mv > 0.01 && alert) {
    over.begin(); over.add(H.up, H.up === 'zwalk' ? m.ph + CLIPS.zwalk.off : t / CLIPS[H.up].t, 1); over.end();
    for (const i of H.leftUp ? LEFT : UPPER) Quaternion.SlerpToRef(Q[i], over.q[i], H.upK * mv, Q[i]);
  }
  // ---- blows
  const wk = st === 'windup' ? 1 - Math.max(0, sk.t2) / (sk.t2max || 1) : 0, melee = sk.act === 'melee' || !sk.act;
  if (st !== m.was) { if (st === 'windup') { m.blow++; m.from = 0; } if (st === 'recover') m.rec0 = Math.max(0.05, sk.t2); if (st === 'stagger') m.st0 = Math.max(0.05, sk.t2); m.was = st; }
  let sharp = 14, bk = 0;
  if (melee && !crawl && (st === 'windup' || st === 'strike' || st === 'recover')) {
    const W = BLOWS[H.blows[(m.blow + sk.id) % H.blows.length]]; let c = W.c, u, k = 1;
    if (st === 'windup') { u = W.a * (1 - (1 - wk) ** 2.2) ; k = Math.min(1, wk * 5); }                 // drawn back, held a moment
    else if (st === 'strike') { u = lerp(W.a, W.b, clamp(1 - sk.t2 / strikeT, 0, 1)); sharp = 40; }
    else { const r = 1 - Math.max(0, sk.t2) / m.rec0; if (W.rec) { c = W.rec; u = r * 0.95; } else u = lerp(W.b, W.end, ease(r)); k = 1 - ease(clamp((r - 0.45) / 0.55, 0, 1)); }
    over.begin(); over.add(c, u, 1); over.end();
    bk = k; const lk = k * (1 - 0.75 * clamp(v / 1.2, 0, 1)) * (H.staff ? 0.15 : 0.5);                                                      // walking on: the legs keep their step
    for (let i = 0; i < Q.length; i++) { const w = UPPER.includes(i) ? k : lk; Quaternion.SlerpToRef(Q[i], over.q[i], w, Q[i]); }
    py = lerp(py, over.p.y, lk); px = lerp(px, over.p.x * 0.4, lk); pz = lerp(pz, over.p.z * 0.4, lk);
  }
  let draw = 0, jaw = 0.05 + Math.max(0, Math.sin(t * 2.3)) * 0.06;
  const sway = Math.sin(t * 1.1) * 0.03 * H.loose;
  let lean = (H.lean || 0) * (st === 'dormant' && sk.st.human ? 0 : 1), nod = H.head || 0, roll = (H.roll || 0) + sway, side = 0;
  lean *= 1 - 0.65 * bk; nod *= 1 - 0.5 * bk; const low = (H.low || 0) * (1 - bk); py -= low;
  if (low > 0.004) for (const s of 'LR') { const k = Math.acos(clamp(1 - low * 1.15, 0.2, 1)); bend('hip' + s, X(-k)); bend('knee' + s, X(2 * k)); bend('ankle' + s, X(-k)); }
  if (H.wide) { bend('armL', Z(-H.wide)); bend('armR', Z(H.wide)); }
  // ---- what only some do
  if (!crawl && (sk.kind === 'archer' || sk.kind === 'bowman')) {
    const on = sk.act === 'shoot' && (st === 'windup' || st === 'strike'), up = on ? (st === 'strike' ? 1 : Math.min(1, wk * 2.4)) : 0; draw = on && st === 'windup' ? Math.max(0, (wk - 0.3) / 0.7) : 0;
    if (!up) arm('L', [0.3, 0, -0.16], -0.5, 0.55);
    if (up) { side = -0.6 * up; arm('L', [1.5, 0.1, -0.5], -0.05, up); arm('R', [0.1, -0.75 + 1.2 * draw, 1.42], -0.85 - 1.65 * draw, up); if (st === 'strike') arm('R', [0.05, 0.6, 1.45], -2.1, 0.8); lean = 0; nod = 0.02; sharp = 20; }
  }
  if (H.staff && !crawl) {
    if (st !== 'dormant' || sk.act) arm('L', [0.62 + Math.sin(m.ph * Math.PI * 2) * 0.12 * mv, 0, -0.12], -0.85, 0.9);
    const up = Math.min(1, wk * 1.6);
    if (st === 'windup' && !melee) {
      if (sk.act === 'fire' || sk.act === 'cast') { arm('L', [0.6 + 1.35 * wk, 0, -0.15], -0.85 - 0.4 * wk, 1); arm('R', [1.35 * wk, 0, 0.5], -0.75, up); side = 0.35 * wk; lean -= 0.18 * wk; jaw = 0.2; }
      else if (sk.act === 'ward' || sk.act === 'raise') { arm('L', [2.55 * up, 0, -0.38], -0.25, 1); arm('R', [2.45 * up, 0, 0.48], -0.3, up); lean -= 0.22 * up; nod -= 0.35 * up; jaw = 0.3; }
      else if (sk.act === 'blink') { arm('L', [0.9, 0, 0.45], -1.7, up); arm('R', [0.9, 0, -0.45], -1.7, up); lean += 0.35 * wk; py -= 0.1 * wk; for (const s of 'LR') { bend('hip' + s, X(-0.45 * wk)); bend('knee' + s, X(0.9 * wk)); bend('ankle' + s, X(-0.45 * wk)); } }
    }
    if (st === 'strike' && !melee) { arm('L', [1.6, 0, -0.1], -0.05, 1); arm('R', [1.35, 0, 0.3], -0.15, 1); side = -0.4; lean += 0.2; sharp = 32; }
  }
  if (sk.act === 'leap' && (st === 'windup' || st === 'leap')) {
    const c = st === 'windup' ? ease(wk) : 0, f = st === 'leap' ? 1 : 0;
    if (c) { py -= 0.3 * c; for (const s of 'LR') { bend('hip' + s, X(-0.95 * c)); bend('knee' + s, X(1.7 * c)); bend('ankle' + s, X(-0.75 * c)); } lean += 0.35 * c; nod -= 0.4 * c; arm('L', [-0.8, 0, -0.5], -0.5, c); arm('R', [-0.8, 0, 0.5], -0.5, c); }
    if (f) { lean = 0.75; nod = -0.75; arm('L', [2.3, 0, -0.35], -0.35, 1); arm('R', [2.5, 0, 0.3], -0.25, 1); for (const [s, h, k] of [['L', -0.5, 1.3], ['R', 0.35, 0.8]]) { Q[B['hip' + s]].copyFrom(X(h)); Q[B['knee' + s]].copyFrom(X(k)); Q[B['ankle' + s]].copyFrom(X(0.5)); } sharp = 24; }
    jaw = 0.5;
  }
  if (sk.act === 'burst' && st === 'windup') { arm('L', [0.6, 0, -0.95], -0.5, wk); arm('R', [0.6, 0, 0.95], -0.5, wk); lean = -0.2 * wk + Math.sin(t * 40) * 0.03 * wk; nod = -0.5 * wk; jaw = 0.5 * wk; }
  if (st === 'windup' || st === 'strike') jaw = Math.max(jaw, sk.st.human ? 0.12 : 0.38);
  if (sk.armored && sk.kind === 'skeleton' && st === 'chase') arm('L', [0.6, 0, -0.25], -1.2, 0.8);
  if (st === 'dormant' && !sk.st.human) { lean += 0.38; nod = 0.5; arm('L', [0.35, 0, -0.04], -0.12, 0.85); arm('R', [0.35, 0, 0.04], -0.12, 0.85); jaw = 0.25; }
  if (st === 'rising') { const k = 1 - Math.max(0, sk.wake) / 0.6; lean += 0.38 * (1 - k); nod = lerp(0.5, -0.45 * Math.sin(k * Math.PI) + nod, k) + Math.sin(t * 34) * 0.05; jaw = 0.4; }
  // ---- hurt: thrown back by the blow, the struck part most
  if (st === 'stagger') {
    const k = Math.max(0, sk.t2) / (m.st0 || 0.3), a = Math.sin(Math.min(1, (1 - k) * 2.2 + 0.25) * Math.PI * 0.75); over.begin(); over.add('knock', 0.05 + 0.2 * (1 - k), 1); over.end();
    for (let i = 0; i < Q.length; i++) Quaternion.SlerpToRef(Q[i], over.q[i], 0.75 * a, Q[i]); py = lerp(py, over.p.y, 0.7 * a); sharp = 26;
  }
  if (sk.flinch) {
    const F = sk.flinch; F.t -= dt;
    if (F.t <= 0) sk.flinch = null;
    else {
      const x = F.t / 0.42, a = Math.sin(Math.min(1, (1 - x) * 4) * Math.PI / 2) * ease(x), z = F.zone; sharp = 32;
      if (z === 'head') { nod -= 0.7 * a; lean -= 0.22 * a; roll += F.side * 0.35 * a; side += F.side * 0.3 * a; }
      else if (z === 'torso') { lean += 0.4 * a; nod += 0.3 * a; side += F.side * 0.4 * a; }
      else if (z[0] === 'a') { const s = z.slice(3); bend('arm' + s, euler(0.9 * a, 0, (s === 'L' ? -0.7 : 0.7) * a)); side += (s === 'L' ? -0.45 : 0.45) * a; }
      else if (z[0] === 'l') { const s = z.slice(3); bend('hip' + s, X(-0.45 * a)); bend('knee' + s, X(1.0 * a)); bend('ankle' + s, X(-0.4 * a)); py -= 0.09 * a; roll += (s === 'L' ? -0.2 : 0.2) * a; }
    }
  }
  if (H.twitch) { const w = Math.sin(t * 5.3) * Math.sin(t * 2.1) * 0.06 * H.twitch; roll += w; side += w * 1.5; }
  // stoop, sway and turning: spread up the back, the head leading into a turn
  const L = m.lead * (alert ? 1 : 0);
  bend('torso', euler(lean * 0.5, side * 0.45 - legs * 0.6 + L * 0.3, sway * 0.6)); bend('chest', euler(lean * 0.5, side * 0.55 - legs * 0.25 + L * 0.4, sway * 0.4 + L * 0.12)); bend('neck', euler(nod * 0.4 - lean * (alert ? 0.42 : 0.25), L * 0.3 - side * 0.5, roll * 0.4)); bend('head', euler(nod * 0.6 - lean * (alert ? 0.48 : 0.3), L * 0.5 - side * 0.5, roll * 0.6));
  if (Math.abs(legs) > 0.01) Q[B.hips].copyFrom(Y(legs).multiply(Q[B.hips]));
  let baseY = 0.905 + py;                 // (the hip joints sit a little higher than the recordings' own)
  if (crawl) {
    // flat on its belly, hauling itself along by its arms
    m.ph2 = (m.ph2 || 0) + dt * (2 + v * 5) * clamp(v, 0, 1); const a = Math.sin(m.ph2), e = Math.cos(m.ph2), hit = st === 'windup' ? wk : st === 'strike' ? 1 : 0;
    baseY = 0.17; px = 0; pz = 0; Q[B.hips].copyFrom(euler(1.42, a * 0.12, 0)); Q[B.torso].copyFrom(euler(-0.12, 0, a * 0.18)); Q[B.chest].copyFrom(euler(-0.3 - 0.2 * hit, 0, a * 0.15)); Q[B.neck].copyFrom(X(-0.45)); Q[B.head].copyFrom(euler(-0.45 - 0.2 * hit, 0, Math.sin(t) * 0.15));
    for (const [s, q, x] of [['L', a, -1], ['R', -a, 1]]) { Q[B['clav' + s]].copyFrom(Z(0)); Q[B['arm' + s]].copyFrom(euler(-2.35 - 0.5 * q, 0, x * (0.45 - 0.15 * q))); Q[B['fore' + s]].copyFrom(X(-0.55 + 0.5 * q)); }
    for (const [s, q, x] of [['L', e, -1], ['R', -e, 1]]) { Q[B['hip' + s]].copyFrom(euler(-0.15 - 0.2 * Math.max(0, q), 0, x * 0.12)); Q[B['knee' + s]].copyFrom(X(0.2 + 0.3 * Math.max(0, q))); Q[B['ankle' + s]].copyFrom(X(0.9)); Q[B['toe' + s]].copyFrom(X(0)); }
    if (hit) { Q[B.armR].copyFrom(euler(-2.6 - 0.4 * hit, 0, 0.2)); jaw = 0.45; }
  } else if (ground && alert && st !== 'rising' && st !== 'leap' && !N.hipL.metadata?.loose && !N.hipR.metadata?.loose) {
    // feet on stairs and slopes: the hips sink to the lower foot, the other leg bends up
    const cy = Math.cos(sk.yaw), sy = Math.sin(sk.yaw), dh = ['L', 'R'].map((s, i) => { const q = Q[B['hip' + s]], lx = (i ? 0.1 : -0.1) * sc, lz = -2 * (q.y * q.z + q.x * q.w) * 0.8 * sc; return clamp(ground(sk.x + lx * cy + lz * sy, sk.z - lx * sy + lz * cy) - sk.h, -0.45, 0.45) / sc; });
    const drop = Math.min(0, dh[0], dh[1]), I = sk.ik || (sk.ik = [0, 0, 0]), k = Math.min(1, dt * 12); I[0] += (drop - I[0]) * k; I[1] += (dh[0] - drop - I[1]) * k; I[2] += (dh[1] - drop - I[2]) * k; baseY += I[0];
    ['L', 'R'].forEach((s, i) => { const r = I[i + 1]; if (Math.abs(r) < 0.003) return; const kn = bendOf(Q[B['knee' + s]]), [h, d] = legIK(kn, r); bend('hip' + s, X(h)); bend('knee' + s, X(d)); bend('ankle' + s, X(-h - d)); });
  }
  // ---- onto the joints, each following with a little weight of its own (nothing ever snaps)
  const k = m.q ? 1 - Math.exp(-dt * sharp) : 1; m.q = m.q || true;
  for (let i = 0; i < Q.length; i++) { const n = N[NODE[BONES[i]]]; if (!n || n.metadata?.loose) continue; const q = n.rotationQuaternion; if (k === 1) q.copyFrom(Q[i]); else Quaternion.SlerpToRef(q, Q[i], k, q); }
  const hp = N.hips.position; hp.y += (baseY - hp.y) * k; hp.x += (px - hp.x) * k; hp.z += (pz - hp.z) * k;
  if (!N.jaw?.metadata?.loose && N.jaw) rotX(jaw, N.jaw.rotationQuaternion);
  for (const s of 'LR') { const w = N['wrist' + s]; if (w && !w.metadata?.loose) { const f = H.gait === 'z' || sk.kind === 'ghoul' ? -0.35 + Math.sin(t * 2.2 + (s === 'L' ? 1 : 0)) * 0.12 : 0; Quaternion.SlerpToRef(w.rotationQuaternion, X(f), k, w.rotationQuaternion); } }
  return draw;
}
// how to bend hip and knee so a foot rises by s (knee bend k)
function legIK(k, s, a = 0.43, b = 0.405) {
  const L = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(k)), L2 = clamp(L - s, 0.36, a + b - 0.001), k2 = Math.acos(clamp((L2 * L2 - a * a - b * b) / (2 * a * b), -1, 1));
  return [-(Math.atan2(b * Math.sin(k2), a + b * Math.cos(k2)) - Math.atan2(b * Math.sin(k), a + b * Math.cos(k))), k2 - k];
}
