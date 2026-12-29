// Fires people set up themselves: a torch on the wall or stuck in the ground, and a campfire. Each burns for a while and then is gone.
// The host gives them their numbers; every screen builds and counts down its own.
import { Mesh, MeshBuilder, Vector3, Color3 } from '../vendor/babylon.js';
import { makeFlame, lamp, forgetFlames } from './level.js';

// burn: seconds; range: metres of light (less where there is already a lot of it); most: how many may burn at once
export const FIRE_SET = { torch: { burn: 1200, range: 13, k: 2.3, size: 1, up: 1.25 }, camp: { burn: 900, range: 18, k: 3.4, size: 2.6, up: 0.75 }, most: 14 };
// sitting by a campfire: how close, health a second, how far off a foe on its feet spoils it, and what a meal is worth there
export const REST = { near: 3.6, heal: 1.6, foe: 12, meal: 1.5 };

export class Fires {
  constructor(scene, land, built) { Object.assign(this, { scene, land, built }); this.list = []; }
  // e: { id, kind, x, z, h, nx, nz, left } (nx, nz: out of the wall it hangs on; both 0: it stands on the ground)
  add(e) {
    const { scene, built } = this, K = FIRE_SET[e.kind], M = built.M, wood = [], other = [], wall = !!(e.nx || e.nz); if (!K || this.list.some(f => f.id === e.id)) return null;
    const cyl = (r0, r1, h, n = 7) => MeshBuilder.CreateCylinder('set', { diameterBottom: r0 * 2, diameterTop: r1 * 2, height: h, tessellation: n }, scene), at = new Vector3(e.x, e.h + K.up, e.z);
    if (e.kind === 'camp') {
      for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.3, m = cyl(0.06, 0.045, 0.85); m.rotation.set(0, a, 0); m.rotation.x = 1.02; m.position.set(e.x - Math.sin(a) * 0.24, e.h + 0.2, e.z - Math.cos(a) * 0.24); wood.push(m); }
      for (let i = 0; i < 9; i++) { const a = i * 0.698, m = MeshBuilder.CreateIcoSphere('set', { radius: 0.13 + 0.03 * Math.sin(i * 5), subdivisions: 1 }, scene); m.scaling.y = 0.75; m.rotation.y = i; m.position.set(e.x + Math.sin(a) * 0.56, e.h + 0.05, e.z + Math.cos(a) * 0.56); other.push(m); }
      at.y = e.h + 0.22;
    } else if (wall) {
      at.set(e.x + e.nx * 0.36, e.h + 2.2, e.z + e.nz * 0.36); const m = cyl(0.028, 0.034, 0.62); m.position.set(e.x + e.nx * 0.24, e.h + 1.93, e.z + e.nz * 0.24); m.rotation.set(0.42, Math.atan2(e.nx, e.nz), 0); wood.push(m);
      const b = MeshBuilder.CreateBox('set', { width: 0.14, height: 0.07, depth: 0.3 }, scene); b.rotation.y = Math.atan2(e.nx, e.nz); b.position.set(e.x + e.nx * 0.13, e.h + 1.78, e.z + e.nz * 0.13); other.push(b);
    } else {
      const m = cyl(0.026, 0.036, 1.35); m.position.set(e.x, e.h + 0.6, e.z); m.rotation.z = 0.05; wood.push(m);
      for (let i = 0; i < 4; i++) { const a = i * 1.6, q = MeshBuilder.CreateIcoSphere('set', { radius: 0.1, subdivisions: 1 }, scene); q.position.set(e.x + Math.sin(a) * 0.1, e.h + 0.03, e.z + Math.cos(a) * 0.1); other.push(q); }
    }
    const meshes = [[wood, M.wood], [other, wall && e.kind !== 'camp' ? M.iron : M.stone]].map(([l, mat]) => { const m = Mesh.MergeMeshes(l, true, true); m.name = 'set-' + e.kind; m.material = mat; m.isPickable = false; m.freezeWorldMatrix(); return m; });
    // its light: as far as the walls near it can still take one more
    const q = scene.quietLights; scene.quietLights = true; let light; try { light = lamp('setLight' + e.id, at.add(new Vector3((e.nx || 0) * 0.25, e.kind === 'camp' ? 0.75 : 0.1, (e.nz || 0) * 0.25)), scene); } finally { scene.quietLights = q; }
    light.diffuse = new Color3(1, 0.58, 0.26); light.specular = new Color3(0.4, 0.25, 0.1); light.intensity = K.k; light.renderPriority = 1;
    const f = { ...e, meshes, light, flame: makeFlame(scene, at, K.size), pos: at, base: K.k, seed: e.id * 3.7, set: true, zone: e.zone };
    this.list.push(f); this.land.place(f, [K.range, K.range * 0.88, K.range * 0.78]); return f;
  }
  remove(id) {
    const i = this.list.findIndex(f => f.id === id); if (i < 0) return null; const [f] = this.list.splice(i, 1);
    this.land.unplace(f); for (const m of f.meshes) m.dispose(false, false); f.light.dispose(); for (const p of [f.flame.ps, f.flame.sp]) p.dispose(false); forgetFlames(new Set([f.flame.ps, f.flame.sp])); return f;
  }
  clear() { for (const f of [...this.list]) this.remove(f.id); }
  // burning down: weaker in the last half minute. Returns those that went out
  tick(dt) {
    let out = null; for (const f of this.list) { f.left -= dt; f.base = FIRE_SET[f.kind].k * Math.min(1, 0.35 + f.left / 46); if (f.left <= 0) (out ||= []).push(f); }
    if (out) for (const f of out) this.remove(f.id); return out;
  }
  camp(x, z, h) { return this.list.find(f => f.kind === 'camp' && Math.abs(f.h - h) < 1.5 && Math.hypot(f.x - x, f.z - z) < REST.near); }
  wire() { return this.list.map(f => ({ id: f.id, kind: f.kind, x: f.x, z: f.z, h: f.h, nx: f.nx, nz: f.nz, zone: f.zone, left: Math.round(f.left) })); }
}
