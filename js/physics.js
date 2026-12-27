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
  const c0 = Math.floor((x - r) / CELL), c1 = Math.floor((x + r) / CELL);
  const r0 = Math.floor((z - r) / CELL), r1 = Math.floor((z + r) / CELL);
  for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) {
    const ch = charAt(level, cc, rr);
    const bx = cc * CELL, bz = rr * CELL;
    if (isWall(level, cc, rr)) {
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
      if (s.r ? (x - s.x) ** 2 + (z - s.z) ** 2 < (r + s.r) ** 2 : circleBox(x, z, r, s.x0, s.z0, s.x1, s.z1)) return true;
    }
    // sarcophagi are solid through their height in heightAt: too tall to step onto, but you can climb up
  }
  // cannot climb more than a step (checks the centre and four points round the rim)
  const k = r * 0.8;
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

// move a body {x, z, h, r} by (dx, dz), sliding along whatever it hits; returns true if it moved fully
export function moveBody(level, b, dx, dz, others = null) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (b.r * 0.5)));
  const sx = dx / steps, sz = dz / steps;
  let free = true;
  for (let i = 0; i < steps; i++) {
    if (sx && !blocked(level, b.x + sx, b.z, b.r, b.h, others, b)) b.x += sx; else if (sx) free = false;
    if (sz && !blocked(level, b.x, b.z + sz, b.r, b.h, others, b)) b.z += sz; else if (sz) free = false;
  }
  return free;
}

// follow the floor: step up instantly, fall with gravity when the floor drops away
export function settle(level, b, dt, gravity = 18) {
  const floor = heightAt(level, b.x, b.z);
  if (b.h <= floor + 0.06 && !(b.vy > 0)) { b.h = floor; b.vy = 0; b.grounded = true; return 0; }   // (not while jumping up)
  b.vy = (b.vy || 0) - gravity * dt;
  b.h += b.vy * dt;
  b.grounded = false;
  if (b.h <= floor) { const impact = -b.vy; b.h = floor; b.vy = 0; b.grounded = true; return impact; }
  return 0;
}
