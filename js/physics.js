// Grid collision for the player and the skeletons. Pure (no Babylon), so it can run on a co-op host later.
import { CELL, STEP, charAt, isWall, heightAt, TOMB, TREE_R } from './map.js';
export { TOMB };

export const PILLAR_R = 0.45;

function circleBox(x, z, r, minX, minZ, maxX, maxZ) {
  const cx = Math.max(minX, Math.min(x, maxX)), cz = Math.max(minZ, Math.min(z, maxZ));
  return (x - cx) ** 2 + (z - cz) ** 2 < r * r;
}

// does a circle of radius r at (x, z), standing at height h, overlap anything solid?
export function blocked(level, x, z, r, h, others = null, self = null) {
  if (level.free && level.free.rim(x, z) < r) return true;
  // (monsters and bots never set foot in lava; the great foes do)
  if (level.free?.hot && self && (self.st && !self.boss || self.bot) && level.free.lava(x, z) && !level.free.lava(self.x, self.z)) return true;
  const c0 = Math.floor((x - r) / CELL), c1 = Math.floor((x + r) / CELL);
  const r0 = Math.floor((z - r) / CELL), r1 = Math.floor((z + r) / CELL);
  for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) {
    const ch = charAt(level, cc, rr);
    const bx = cc * CELL, bz = rr * CELL;
    if (level.free) { /* (its walls: above) */ }
    else if (isWall(level, cc, rr)) {
      if (circleBox(x, z, r, bx, bz, bx + CELL, bz + CELL)) return true;
    } else if (ch === '~') {                 // open air past the ledge's edge: never walk off
      if (circleBox(x, z, r, bx, bz, bx + CELL, bz + CELL)) return true;
    } else if (ch === 'O' || ch === 'o') {
      const px = bx + CELL / 2, pz = bz + CELL / 2;
      if ((x - px) ** 2 + (z - pz) ** 2 < (r + PILLAR_R) ** 2) return true;
    } else if (ch === 'q') {                 // a dead tree's trunk
      const px = bx + CELL / 2, pz = bz + CELL / 2;
      if ((x - px) ** 2 + (z - pz) ** 2 < (r + TREE_R) ** 2) return true;
    }
    // furniture, railings and bars: round { x, z, r } or square { x0, z0, x1, z1 }, solid from y0 up to y1
    const things = level.solids?.[cc + ',' + rr];
    if (things) for (const s of things) {
      if (h > s.y1 - 0.05 || h + 1.5 < s.y0) continue;
      if (!(s.r ? (x - s.x) ** 2 + (z - s.z) ** 2 < (r + s.r) ** 2 : circleBox(x, z, r, s.x0, s.z0, s.x1, s.z1))) continue;
      // (whoever jumped onto it and came down inside it can step out again: any step away from its middle)
      const mx = s.r ? s.x : (s.x0 + s.x1) / 2, mz = s.r ? s.z : (s.z0 + s.z1) / 2;
      if (self && (s.r ? (self.x - mx) ** 2 + (self.z - mz) ** 2 < (r + s.r - 0.002) ** 2 : circleBox(self.x, self.z, r - 0.002, s.x0, s.z0, s.x1, s.z1)) && (x - mx) ** 2 + (z - mz) ** 2 > (self.x - mx) ** 2 + (self.z - mz) ** 2 + 1e-7) continue;
      return true;
    }
    // sarcophagi are solid through their height in heightAt: too tall to step onto, but you can climb up
  }
  // cannot climb more than a step (checks the centre and four points round the rim)
  const k = r * 0.8;
  if (level.free) {
    // (on a steep slope the ground beside you is always high: only going further up it is barred, never along it or down)
    const up = (x, z) => Math.max(...[[0, 0], [k, 0], [-k, 0], [0, k], [0, -k]].map(([ox, oz]) => heightAt(level, x + ox, z + oz))) - h, rise = up(x, z);
    if (rise > STEP && !(self && rise <= up(self.x, self.z) + 0.004)) return true;
  } else
  for (const [ox, oz] of [[0, 0], [k, 0], [-k, 0], [0, k], [0, -k]]) {
    if (heightAt(level, x + ox, z + oz) - h > STEP) return true;
  }
  if (others) {
    for (const o of others) {
      if (o === self || !o.solid) continue;
      const d = (x - o.x) ** 2 + (z - o.z) ** 2;
      if (d < (r + o.r) ** 2 && !(self && d > (self.x - o.x) ** 2 + (self.z - o.z) ** 2 + 1e-9)) return true;      // (two that overlap may step apart)
    }
  }
  return false;
}

const TURNS = [0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.35, -1.35];
function slide(level, b, sx, sz, others) {
  if (!sx && !sz) return true;
  const F = level.free; let x = b.x + sx, z = b.z + sz;
  // into a wall: put back at its face, which leaves the part of the step that runs along it
  for (let k = 0; k < 2; k++) { const d = F.rim(x, z); if (d >= b.r) break; const [nx, nz] = F.away(x, z, F.rimA); x += nx * (b.r - d + 0.002); z += nz * (b.r - d + 0.002); }
  const hit = x !== b.x + sx || z !== b.z + sz;
  if (Math.hypot(x - b.x, z - b.z) < Math.hypot(sx, sz) * 1.6 + 0.02 && !blocked(level, x, z, b.r, b.h, others, b)) { b.x = x; b.z = z; return !hit; }
  // a stone, a cliff or somebody: the nearest direction that is open
  for (const a of TURNS) { const c = Math.cos(a), s = Math.sin(a), x = b.x + (sx * c + sz * s) * c, z = b.z + (sz * c - sx * s) * c; if (!blocked(level, x, z, b.r, b.h, others, b)) { b.x = x; b.z = z; return false; } }
  // (pushed into something: out of it again)
  const d = F.rim(b.x, b.z); if (d < b.r) { const [nx, nz] = F.away(b.x, b.z, F.rimA); b.x += nx * Math.min(0.05, b.r - d); b.z += nz * Math.min(0.05, b.r - d); }
  return false;
}
// move a body {x, z, h, r} by (dx, dz), sliding along whatever it hits; returns true if it moved fully
export function moveBody(level, b, dx, dz, others = null) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (b.r * 0.5)));
  const sx = dx / steps, sz = dz / steps;
  let free = true;
  if (level.free) {
    // walls run any way they like: slide along whatever is in the way, whichever way that goes
    for (let i = 0; i < steps; i++) if (!slide(level, b, sx, sz, others)) free = false;
    return free;
  }
  for (let i = 0; i < steps; i++) {
    if (sx && !blocked(level, b.x + sx, b.z, b.r, b.h, others, b)) b.x += sx; else if (sx) free = false;
    if (sz && !blocked(level, b.x, b.z + sz, b.r, b.h, others, b)) b.z += sz; else if (sz) free = false;
  }
  return free;
}

// follow the floor: step up instantly, fall with gravity when the floor drops away
export function settle(level, b, dt, gravity = 18) {
  const floor = heightAt(level, b.x, b.z);
  // (on a natural slope the feet stay on the ground going down)
  if (b.h <= floor + (level.free && b.grounded !== false ? 0.3 : 0.06) && !(b.vy > 0)) { b.h = floor; b.vy = 0; b.grounded = true; return 0; }   // (not while jumping up)
  b.vy = (b.vy || 0) - gravity * dt;
  b.h += b.vy * dt;
  b.grounded = false;
  if (b.h <= floor) { const impact = -b.vy; b.h = floor; b.vy = 0; b.grounded = true; return impact; }
  return 0;
}
