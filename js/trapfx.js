// The traps on screen, and their clockwork (rules: traps.js). Each is two or three small things; what moves is made when it goes off.
import { Mesh, MeshBuilder, Vector3 } from '../vendor/babylon.js';
import { matsOf } from './level.js';
import { random } from './free.js';
import { TRAP, sets, strikes } from './traps.js';

const box = (scene, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) => { const m = MeshBuilder.CreateBox('trap', { width: w, height: h, depth: d }, scene); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); return m; };
const HOLES = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) HOLES.push([i * 0.44, j * 0.44]);
// what gives it away: a plate a little proud of the floor (spikes: with holes; darts: with holes in the wall beside it); under a loose
// stone the floor is strewn with bits of roof, and there is a black crack above
export function trapMeshes(scene, M, T, G) {
  const c = Math.cos(T.yaw), s = Math.sin(T.yaw), at = (a, b) => [T.x + a * c + b * s, T.z - a * s + b * c], stone = [], dark = [], rand = random(T.id * 37 + 9);
  if (T.kind === 'rock') {
    for (let i = 0; i < 13; i++) { const a = rand() * 6.28, d = Math.sqrt(rand()) * 1.1, r = 0.06 + rand() * 0.12, m = MeshBuilder.CreateIcoSphere('trap', { radius: r, subdivisions: 1 }, scene); m.position.set(T.x + Math.sin(a) * d, G(T.x + Math.sin(a) * d, T.z + Math.cos(a) * d) + r * 0.45, T.z + Math.cos(a) * d); m.rotation.set(rand() * 6, rand() * 6, 0); stone.push(m); }
    if (!T.spent) { const m = MeshBuilder.CreateIcoSphere('trap', { radius: 0.55, subdivisions: 1 }, scene); m.position.set(T.x, T.top + 0.2, T.z); m.rotation.set(1, 2, 0); const l = Mesh.MergeMeshes([m], true, true); l.name = 'loose-' + T.id; l.material = M.stone; l.metadata = null; l.isPickable = false; l.trap = T.id; stone.loose = l; }
    for (let i = 0; i < 5; i++) { const a = i * 1.257 + rand(), d = 0.62; dark.push(box(scene, 0.05, 0.03, 0.55, T.x + Math.sin(a) * d, T.top - 0.05, T.z + Math.cos(a) * d, a + (rand() - 0.5))); }
  } else {
    const W = T.kind === 'spikes' ? 1.45 : 1.1; let H = T.h; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const [x, z] = at(i * W / 4, j * W / 4); H = Math.max(H, G(x, z)); }      // (it lies on the highest bump under it)
    stone.push(box(scene, W, 0.3, W, T.x, H - 0.105, T.z, T.yaw));
    for (const [a, b, w, d] of [[0, W / 2 + 0.025, W + 0.1, 0.05], [0, -W / 2 - 0.025, W + 0.1, 0.05], [W / 2 + 0.025, 0, 0.05, W], [-W / 2 - 0.025, 0, 0.05, W]]) { const [x, z] = at(a, b); dark.push(box(scene, w, 0.24, d, x, H - 0.088, z, T.yaw)); }
    if (T.kind === 'spikes') for (const [a, b] of HOLES) { const [x, z] = at(a, b); dark.push(box(scene, 0.15, 0.02, 0.15, x, H + 0.042, z, T.yaw + 0.785)); }
    else for (const [o, y] of [[-0.22, 0.75], [0.05, 1.05], [0.24, 0.6]]) dark.push(box(scene, 0.12, 0.12, 0.12, T.wx - T.dz * o + T.dx * 0.01, T.h + y, T.wz + T.dx * o + T.dz * 0.01, Math.atan2(T.dx, T.dz)));
  }
  const out = stone.loose ? [stone.loose] : [], join = (l, mat, pick) => { const m = Mesh.MergeMeshes(l, true, true); m.name = 'trap-' + T.id; m.material = mat; m.trap = T.id; m.metadata = pick ? { pick: 'world' } : null; m.isPickable = pick; m.freezeWorldMatrix(); out.push(m); };
  join(stone, T.kind === 'rock' ? M.stone : matsOf(scene, M, T.look).floor, T.kind !== 'rock'); join(dark, M.dark, false); return out;
}

// ctx: { scene, traps(), built, isGuest, players, foes, hurt(T, p), hurtFoe(T, sk), send(id), feet(p) -> { soft, up }, sound, dust(pos, n), shake, say }
export class Traps {
  constructor(ctx) { this.c = ctx; this.live = []; this.told = new Set(); this.lookT = 0; }
  clear() { for (const T of this.live) this.tidy(T); this.live = []; }
  tidy(T) { for (const m of T.bits || []) m.dispose(); T.bits = null; }
  // it clicks. Everybody's screen runs it; only the host's copy hurts
  spring(id, quiet = false) {
    const T = this.c.traps()[id], { sound } = this.c; if (!T || T.spent || T.t >= 0) return false;
    if (T.kind === 'rock') T.spent = true; if (quiet) { for (const m of this.mesh(T, 'loose-')) m.setEnabled(false); return true; }
    T.t = 0; T.hit = new Set(); T.shot = 0; this.live.push(T); const at = { x: T.x, z: T.z }; sound.clang(at); if (T.kind === 'rock') { sound.crack(at); this.c.dust(new Vector3(T.x, T.top - 0.1, T.z), 30); } return true;
  }
  mesh(T, name) { return this.c.built.meshes.filter(m => m.trap === T.id && m.name.startsWith(name) && !m.isDisposed()); }
  tick(dt) {
    const c = this.c, L = c.traps(); if (!L.length) return;
    if (!c.isGuest()) {
      for (const p of c.players()) if (!p.dead && !p.bot) { const f = c.feet(p); if (!f) continue; for (const T of L) if (sets(T, p.x, p.z, p.h, f.soft, f.up)) this.set(T); }
      // (only those that are after somebody: asleep or wandering they know their own floor)
      for (const s of c.foes()) if (!s.boss && !s.st.flies && !s.st.swims && s.state !== 'dormant' && s.state !== 'idle' && s.state !== 'rising') for (const T of L) if (sets(T, s.x, s.z, s.h, false, 0)) this.set(T);
    }
    for (const T of [...this.live]) { this.run(T, dt); if (T.done) { T.done = false; T.t = -1; this.tidy(T); this.live.splice(this.live.indexOf(T), 1); } }
    if ((this.lookT -= dt) <= 0) { this.lookT = 0.3; const p = c.players()[0]; if (!p.dead) for (const T of L) if (!T.spent && !this.told.has(T.kind) && Math.abs(T.h - p.h) < 1.5 && Math.hypot(T.x - p.x, T.z - p.z) < 4) { this.told.add(T.kind); c.say(T.kind); } }
  }
  set(T) { if (this.spring(T.id)) this.c.send(T.id); }
  run(T, dt) {
    const c = this.c, K = TRAP[T.kind], { scene, sound } = c, was = T.t, M = c.built.M; T.t += dt; const u = T.t - K.delay, at = { x: T.x, z: T.z }, now = was < K.delay && u >= 0;
    if (T.kind === 'spikes') {
      if (now) { const l = HOLES.map(([a, b]) => { const s = Math.sin(T.yaw), q = Math.cos(T.yaw), m = MeshBuilder.CreateCylinder('spike', { height: 0.95, diameterBottom: 0.075, diameterTop: 0.004, tessellation: 5 }, scene); m.position.set(T.x + a * q + b * s, T.h - 0.45, T.z - a * s + b * q); return m; }), m = Mesh.MergeMeshes(l, true, true); m.material = M.iron; m.isPickable = false; T.bits = [m]; sound.clang(at); sound.swing(); }
      if (T.bits) T.bits[0].position.y = 0.9 * (u < 0.07 ? u / 0.07 : u < 1.1 ? 1 : Math.max(0, 1 - (u - 1.1) / 0.8));
      if (u > 1.95) this.tidy(T);
    } else if (T.kind === 'darts') {
      while (u >= T.shot * 0.12 && T.shot < K.n) { const o = [-0.22, 0.05, 0.24][T.shot], y = [0.75, 1.05, 0.6][T.shot++], m = MeshBuilder.CreateCylinder('dart', { height: 0.5, diameter: 0.022, tessellation: 4 }, scene); m.material = M.iron; m.isPickable = false; m.rotation.set(Math.PI / 2, Math.atan2(T.dx, T.dz), 0); m.position.set(T.wx - T.dz * o, T.h + y, T.wz + T.dx * o); m.go = 0; (T.bits ||= []).push(m); T.blow ??= T.t; sound.twang({ x: T.wx, z: T.wz }); }
      for (const m of T.bits || []) if (m.go < T.len) { const d = Math.min(T.len - m.go, 26 * dt); m.go += d; m.position.x += T.dx * d; m.position.z += T.dz * d; }      // (they stay in the wall over there until it is set again)
    } else {
      if (!T.bits && was < K.delay) { T.bits = this.mesh(T, 'loose-').map(l => { l.setEnabled(false); const m = l.clone('falling'); m.setEnabled(true); m.trap = undefined; return m; }); }
      const f = Math.max(0, Math.min(1, (T.t - K.delay + 0.42) / 0.42)); for (const m of T.bits || []) if (u < 0) { m.position.y = (f > 0 ? -(T.top - T.h) * f * f : 0) + (f ? 0 : Math.sin(T.t * 60) * 0.02); }
      if (now) { for (const m of T.bits || []) m.setEnabled(false); const p = new Vector3(T.x, T.h + 0.3, T.z); c.dust(p, 60); sound.thud(at); sound.stomp(at); c.shake(T.x, T.z, 0.35); }
    }
    const t0 = T.kind === 'darts' ? (T.blow ?? 1e9) : K.delay;
    if (!c.isGuest() && T.t >= t0 && T.t - t0 <= K.stay) {
      for (const p of c.players()) if (!p.dead && !T.hit.has(p) && strikes(T, p.x, p.z, p.h)) { T.hit.add(p); c.hurt(T, p); }
      for (const s of [...c.foes()]) if (!s.body.dead && !s.st.flies && !T.hit.has(s) && strikes(T, s.x, s.z, s.h, s.r || 0.35)) { T.hit.add(s); c.hurtFoe(T, s); }
    }
    if (u > (K.again || 2)) { T.done = true; T.blow = undefined; }
  }
  // for the bots: off it once it has clicked
  flee(x, z) { for (const T of this.live) if (T.t < TRAP[T.kind].delay + 0.6) { const d = Math.hypot(x - T.x, z - T.z); if (d < 1.7) return d > 0.05 ? { x: (x - T.x) / d, z: (z - T.z) / d } : { x: Math.sin(T.yaw), z: Math.cos(T.yaw) }; } return null; }
}
