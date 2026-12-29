// Keeps the walls around you standing. The map of a whole stretch of floors is known from the start (world.js), but only
// the piece you are in and the ones next to it are built: a floor goes up bit by bit, a few milliseconds a frame,
// while you walk down the stairs to it, and comes down again a while after you left.
import { buildSteps, forgetFlames } from './level.js';
import { zoneAt, CELL } from './map.js';
import { awakeFor } from './world.js';

const KEEP = 4;         // seconds a piece stands after nobody needs it
const SOON = 45;        // metres from the stairs: the floor at their other end starts going up already
const FLAMES = 48;      // metres: flames further off are not drawn
const LIT = 36;         // metres: wall torches further off than this give no light (the murk hides them anyway)

export class Land {
  // built: what everything else reads: { torches, stairs, meshes }. hooks: { ready(zone), gone(zone), extra(zone): more lights }
  constructor(scene, level, built, held, hooks) { Object.assign(this, { scene, level, built, held, hooks }); this.slots = new Map(); this.jobs = []; this.world = null; this.litT = 0; }
  open(world) { this.close(); this.world = world; }
  close() { for (const z of [...this.slots.keys()]) this.drop(z, true); this.jobs.length = 0; }
  has(z) { return !!this.slots.get(z)?.done; }
  // everything about a piece at once (where you start)
  now(z) { this.want(z); const s = this.slots.get(z); while (!s.done) this.step(s); }
  want(z) { if (!this.slots.has(z)) this.slots.set(z, { z, it: this.make(z), bits: { meshes: new Set(), lights: new Set(), ps: new Set(), nodes: new Set() }, off: 0, done: false }); this.slots.get(z).off = 0; }
  // one small step, noting what it added to the scene
  step(s) {
    const { scene } = this, src = { meshes: scene.meshes, lights: scene.lights, ps: scene.particleSystems, nodes: scene.transformNodes }, was = {};
    for (const k in src) was[k] = new Set(src[k]);
    scene.quietLights = true; let r; try { r = s.it.next(); } finally { scene.quietLights = false; }
    for (const k in src) { for (const o of src[k]) if (!was[k].has(o)) s.bits[k].add(o); }
    if (r.done) s.done = true;
  }
  *make(z) {
    const { scene, level, built } = this, b = yield* buildSteps(scene, level, z), s = this.slots.get(z);
    s.b = b; for (const m of b.meshes) m.zone = z; for (const t of b.torches) t.light.setEnabled(false);
    b.torches.push(...(this.hooks.extra?.(z) || []));
    for (const t of b.torches) t.zone = z;
    // each light reaches only the walls near it, so no surface needs more than a handful of lights: the new lights...
    const all = [...built.meshes, ...b.meshes];
    for (const t of b.torches) { shun(t.light, [...all.filter(m => far(t, m, level.free)), ...this.held], true); yield; }
    // ... and the ones already burning, against the new walls
    for (const t of built.torches) { shun(t.light, b.meshes.filter(m => far(t, m, level.free))); yield; }
    built.meshes.push(...b.meshes); built.torches.push(...b.torches); built.stairs.push(...b.stairs);
    this.litT = 0;
    this.hooks.ready?.(z);
  }
  drop(z, quick = false) {
    const s = this.slots.get(z), { built } = this; if (!s) return;
    this.slots.delete(z); this.hooks.gone?.(z);
    const ms = new Set(s.b?.meshes || []), ts = new Set(s.b?.torches || []), st = new Set(s.b?.stairs || []);
    for (const [k, gone] of [['meshes', ms], ['torches', ts], ['stairs', st]]) { const keep = built[k].filter(o => !gone.has(o)); built[k].length = 0; built[k].push(...keep); }
    for (const m of s.bits.meshes) if (!m.isDisposed()) m.dispose(false, false);
    for (const l of s.bits.lights) l.dispose();
    for (const p of s.bits.ps) p.dispose(false);      // (keep the flame textures: every torch shares them)
    for (const n of s.bits.nodes) if (!n.isDisposed()) n.dispose();
    forgetFlames(s.bits.ps);
    // the lights left standing forget the walls that went
    if (!quick) for (const t of built.torches) this.jobs.push(() => { for (const m of ms) t.light.shuns?.delete(m); });
  }
  // a fire somebody set up (fires.js) burns like a wall torch. ranges: the furthest first; it gets the first at which no piece of wall
  // near it has more lights than it can show (its eight: six of the floor's or these, your torch, and the grey of the dark)
  place(t, ranges) {
    const ms = this.built.meshes.filter(m => !m.isDisposed()), n = m => { let k = 0; for (const q of this.built.torches) if (!q.light.shuns?.has(m)) k++; return k; };
    for (const r of ranges) { t.light.range = r; if (ms.every(m => far(t, m, this.level.free) || n(m) < 7)) break; }
    shun(t.light, [...ms.filter(m => far(t, m, this.level.free)), ...this.held], true); this.built.torches.push(t); this.litT = 0;
  }
  unplace(t) { const i = this.built.torches.indexOf(t); if (i >= 0) this.built.torches.splice(i, 1); }
  // flames out of sight rest: the engine works out and draws every one in its list, seen or not. Those close by go on
  // (a mirror may show them); a resting flame keeps its sparks, so it is simply there again when you turn round
  flames(x, z) {
    const list = this.scene.particleSystems, v = this.scene.activeCamera?.getViewMatrix().m; if (!v) return;
    for (const t of this.built.torches) if (t.flame) {
      const dx = t.pos.x - x, dz = t.pos.z - z, d = Math.hypot(dx, dz);
      const on = Math.abs((t.zone || this.here) - this.here) < 2 && (d < 12 || d < FLAMES && dx * v[2] + dz * v[10] > -1);
      if (t.rests === !on) continue; t.rests = !on;
      for (const p of [t.flame.ps, t.flame.sp]) { const i = list.indexOf(p); if (on && i < 0) list.push(p); else if (!on && i >= 0) list.splice(i, 1); }
    }
  }
  // every frame: where you are, and how many milliseconds may go into it
  tick(dt, x, z, ms = 5) {
    if (!this.world) return;
    const { level } = this, here = zoneAt(level, Math.floor(x / CELL), Math.floor(z / CELL)), t0 = performance.now();
    if (here) this.here = here;
    const need = awakeFor(this.world, this.here), q = this.world.zones[this.here];
    // near the stairs, the floor beyond them too
    if (q && !q.link) for (const d of [1, -1]) { const s = this.world.zones[this.here + d], e = s?.ends; if (e && s[d > 0 ? 'to' : 'from'] && Math.hypot(x - e[d > 0 ? 0 : 2], z - e[d > 0 ? 1 : 3]) < SOON) need.push(this.here + 2 * d); }
    // the piece you stand in first, then the way you are going
    need.sort((a, b) => Math.abs(a - this.here) - Math.abs(b - this.here) || b - a);
    for (const k of need) this.want(k);
    if (!this.has(this.here)) this.now(this.here);
    for (const s of [...this.slots.values()]) if (!need.includes(s.z) && (s.off += dt) > KEEP) { this.drop(s.z); break; }
    // near the bottom (or the top) of the stairs the floor there has to be ready
    if (q?.ends) { const [ax, az, bx, bz] = q.ends, near = Math.hypot(x - bx, z - bz) < 14 ? q.to.zone : Math.hypot(x - ax, z - az) < 12 ? q.from.zone : 0; if (near && !this.has(near)) ms = Math.max(ms, 16); }
    else if (q?.link) { const gx = (q.to.oc) * CELL, near = gx - x < 12 ? q.to.zone : x - (q.from.oc + q.from.W) * CELL < 9 ? q.from.zone : 0; if (near && !this.has(near)) ms = Math.max(ms, 16); }
    const todo = need.map(k => this.slots.get(k)).filter(s => !s.done);
    for (const s of todo) while (!s.done && performance.now() - t0 < ms) this.step(s);
    while (this.jobs.length && performance.now() - t0 < ms) this.jobs.shift()();
    // a floor beyond the stairs stands ready, but rock hides it: it is not drawn and its torches stay dark until you are on the stairs
    if (level.free) for (const s of this.slots.values()) if (s.done) { const hide = Math.abs(s.z - this.here) > 1; if (hide && !s.hid) { s.hid = [...s.bits.meshes].filter(m => !m.isDisposed() && !m.parent && m.isEnabled(false)); for (const m of s.hid) m.setEnabled(false); s.dark = [...s.bits.nodes].filter(n => !n.isDisposed() && !n.parent && n.isEnabled(false)); for (const n of s.dark) n.setEnabled(false); this.litT = 0; } else if (!hide && s.hid) { for (const m of [...s.hid, ...s.dark]) if (!m.isDisposed()) m.setEnabled(true); s.hid = null; this.litT = 0; } }
    this.flames(x, z);
    // which torches cast light: the near ones (at most two change in a frame)
    if ((this.litT -= dt) <= 0) {
      let n = 0;
      for (const t of this.built.torches) { const on = Math.hypot(t.pos.x - x, t.pos.z - z) < (level.free ? 30 : LIT) && !(level.free && t.zone && Math.abs(t.zone - this.here) > 1); if (t.light.isEnabled() !== on) { t.light.setEnabled(on); if (++n >= 2) break; } }
      if (!n) this.litT = 0.5;
    }
  }
}
// what a light must not reach, as a set: the engine asks this for every object and every light, and searching its own
// lists (light.excludedMeshes) took most of the time a new floor needed
function shun(light, list, fresh = false) {
  if (!light.shuns) { light.shuns = new Set(); const own = light.canAffectMesh; light.canAffectMesh = function (m) { return !this.shuns.has(m) && own.call(this, m); }; }
  if (fresh) light.shuns = new Set(list); else for (const m of list) light.shuns.add(m);
  if (!light.isEnabled()) return;
  if (fresh) light._resyncMeshes(); else for (const m of list) m._resyncLightSource(light);
}
function far(t, m, free) {
  if (t.skip?.(m) || m.dark && !t.set) return true;      // (a hidden room is dark until you bring a light)
  const bb = m.getBoundingInfo().boundingBox;
  const cx = Math.max(bb.minimumWorld.x, Math.min(t.pos.x, bb.maximumWorld.x)), cz = Math.max(bb.minimumWorld.z, Math.min(t.pos.z, bb.maximumWorld.z));
  // (floors lie side by side: a light must not shine through the rock into the next one, only a little way past the join)
  return Math.hypot(cx - t.pos.x, cz - t.pos.z) > (m.zone === t.zone ? t.light.range : free && !t.moon ? 8 : t.glow || t.moon ? 0 : 4);
}
