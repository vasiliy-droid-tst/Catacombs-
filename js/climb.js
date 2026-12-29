// Climbing: up any rock wall, cliff or building, as far as the roof lets you. Pure rules (no Babylon), tested in tests/climb.js.
// Only the floors without squares (level.free) have walls to climb: not the boss rush, not the deathmatch.
import { heightAt } from './map.js';
import { blocked } from './physics.js';
import { random } from './free.js';
import { foundArmour } from './armour.js';
import { rollLoot } from './items.js';

// up, side: metres a second. move, hang: how much of your stamina a second takes, climbing and hanging still; hop: what a leap up takes,
// hopUp: how high it goes. rest: seconds to get all of it back; need: how much you need to begin. room: how much higher the roof must be than you
export const CLIMB = { tall: 1.75, up: 1.35, down: 1.8, side: 1.2, move: 1 / 10, hang: 1 / 28, hop: 0.13, hopUp: 1.0, hopT: 0.28, rest: 2.4, need: 0.2, room: 1.0, push: 0.28 };
// too smooth to hold on to
const SLICK = new Set(['ice', 'marble']);
export const SHELF = { r: 1.3, thick: 0.5 };

const shelfAt = (level, x, z, m = 0) => level.world?.shelves?.find(s => (x - s.x) ** 2 + (z - s.z) ** 2 < (s.r + m) ** 2);
// what you stand on at (x, z), coming from height h: the floor, or a rock shelf above it
export function floorUnder(level, x, z, h) { const s = level.free && shelfAt(level, x, z), g = heightAt(level, x, z); return s && h >= s.h - 0.3 ? s.h : g; }
// how high your head can go there
function topAt(level, x, z, h) {
  const F = level.free, s = shelfAt(level, x, z, 0.25); if (s && h < s.h - 0.3) return s.h - SHELF.thick;
  return F.sky(x, z) > 0 ? (level.world?.top ? level.world.top(x, z) + 0.5 : F.ground(x, z) + 9) : F.roof(x, z);
}
function fits(level, b, x, z, h) {
  const F = level.free; if (F.rim(x, z) < b.r - 0.02 || topAt(level, x, z, h) - h < CLIMB.tall) return false;
  if (heightAt(level, x, z) > h + 0.05) return false;      // (a cliff leans: blocked() lets it touch your knees)
  return !blocked(level, x, z, b.r, h);
}
// the wall or cliff within reach of (x, z) at height h: which way it faces, and whether it is too smooth. null: nothing to hold
export function surface(level, b, h = b.h) {
  const F = level.free; if (!F) return null; const { x, z } = b, w = F.wall(x, z);
  if (w < b.r + 0.4) { const [nx, nz] = F.away(x, z); return { nx, nz, slick: SLICK.has(F.part(x, z).look), wall: true }; }
  const e = 0.45, gx = heightAt(level, x + e, z) - heightAt(level, x - e, z), gz = heightAt(level, x, z + e) - heightAt(level, x, z - e), l = Math.hypot(gx, gz);
  if (l < 0.5 || l > 30) return null; const nx = -gx / l, nz = -gz / l;
  return heightAt(level, x - nx * 0.6, z - nz * 0.6) > h + 0.12 ? { nx, nz, slick: F.part(x, z).look === 'ice', wall: false } : null;
}
// can you begin here, pushing towards (dx, dz)? 'slick' when it is only too smooth
export function canClimb(level, b, dx, dz) {
  const s = surface(level, b); if (!s || dx * -s.nx + dz * -s.nz < 0.65) return null;
  const F = level.free, room = s.wall ? topAt(level, b.x, b.z, b.h) - b.h - CLIMB.tall : heightAt(level, b.x - s.nx * 0.7, b.z - s.nz * 0.7) - b.h;
  if (room < (s.wall ? CLIMB.room : 0.6)) return null;
  return s.slick ? 'slick' : s;
}
// one step on the wall: up (-1..1), side (-1..1, + is to the right as you face it), k: how fast you are. Moves b; returns
// 'on', 'top' (no further up), 'over' (you stand on top), 'ground' (back on the floor), 'lost' (nothing left to hold) or { shelf }
export function climbStep(level, b, up, side, dt, k = 1) {
  const s = surface(level, b); if (!s || s.slick) return 'lost';
  const F = level.free, tx = -s.nz, tz = s.nx; let state = 'on';
  // hands on the edge of a shelf beside or above you: pull up onto it
  const sh = level.world?.shelves?.find(q => Math.hypot(b.x - q.x, b.z - q.z) < q.r + 0.95 && q.h > b.h + 0.05 && q.h - b.h < 1.5);
  if (sh && (up > 0.3 || side * ((sh.x - b.x) * tx + (sh.z - b.z) * tz) > 0.1)) {
    // (you come to stand on it beside the chest, on the side you came from)
    const e = (b.x - sh.x) * -sh.nz + (b.z - sh.z) * sh.nx < 0 ? -0.65 : 0.65; return { shelf: sh, x: sh.x + sh.nx * 0.6 - sh.nz * e, z: sh.z + sh.nz * 0.6 + sh.nx * e };
  }
  if (side) { const d = side * CLIMB.side * k * dt, x = b.x + tx * d, z = b.z + tz * d; if (fits(level, b, x, z, b.h)) { b.x = x; b.z = z; } }
  if (up > 0) {
    const dh = up * CLIMB.up * k * dt; let done = false;
    // (where the roof leans in, a little out from the wall)
    for (const o of [0, 0.01, 0.025, dh * 1.2]) { const x = b.x + s.nx * o, z = b.z + s.nz * o; if (o && s.wall && F.wall(x, z) > b.r + 0.34) break; if (fits(level, b, x, z, b.h + dh)) { b.x = x; b.z = z; b.h += dh; done = true; break; } }
    if (!done) state = 'top';
  } else if (up < 0) {
    b.h += up * CLIMB.down * k * dt; const f = floorUnder(level, b.x, b.z, b.h + 0.3); if (b.h <= f + 0.02) { b.h = f; return 'ground'; }
  }
  // close to it again
  for (const o of [0.06, 0.02]) { const x = b.x - s.nx * o, z = b.z - s.nz * o; if ((!s.wall || F.wall(x, z) > b.r + 0.03) && fits(level, b, x, z, b.h)) { b.x = x; b.z = z; break; } }
  const f = heightAt(level, b.x, b.z); if (up > 0 && b.h - f < 0.3 && b.h - f > -0.1 && !surface(level, b)) { b.h = f; return 'over'; }
  return state;
}

// rock shelves high on the walls of the great halls, each with a chest. From the game's seed, on their own dice: the floors stay as they are
// (each is climbed once here, from its left and its right: no chest hangs out of reach)
function reachable(level, s) {
  const F = level.free; return [-1, 1].every(e => {
    const p = F.against(s.x - s.nz * e * 2.1, s.z + s.nx * e * 2.1, 0.45), b = { x: p.x, z: p.z, r: 0.32, h: heightAt(level, p.x, p.z) }; if (!canClimb(level, b, -p.nx, -p.nz)?.nx && !canClimb(level, b, -s.nx, -s.nz)?.nx) return false;
    for (let t = 0; t < 6; t += 1 / 30) { const up = b.h < s.h - 0.9, r = climbStep(level, b, up ? 1 : 0, up ? 0 : -e, 1 / 30); if (r.shelf) return r.shelf === s && F.wall(r.x, r.z) > 0.33; if (r === 'lost') return false; }
    return false;
  });
}
export function addShelves(w, seed, map) {
  const F = w.free, rand = random(seed * 31 + w.first * 977 + 5 >>> 0); w.shelves = [];
  for (let zone = 3; zone <= 7; zone += 2) {
    const box = w.boxes[zone], part = w.parts?.find(p => p.zone === zone), got = [];
    for (let i = 0; i < 14000 && got.length < 2; i++) {
      const x0 = box[0] + rand() * (box[2] - box[0]), z0 = box[1] + rand() * (box[3] - box[1]), q = F.wall(x0, z0); if (q < 0.1 || q > 1.6) continue;
      const p = F.against(x0, z0, 0.15); if (Math.abs(F.wall(p.x, p.z) - 0.15) > 0.05 || F.zone(p.x, p.z) !== zone) continue;
      const tx = -p.nz, tz = p.nx, foot = F.ground(p.x + p.nx * 0.5, p.z + p.nz * 0.5), over = (x, z) => F.sky(x, z) > 0 ? foot + 9 : F.roof(x, z), lid = Math.min(over(p.x + p.nx * 0.6, p.z + p.nz * 0.6), over(p.x + p.nx * 1.1, p.z + p.nz * 1.1)), h = foot + Math.min(3.1 + rand() * 0.6, lid - foot - 1.85); if (h < foot + 2.2) continue;
      // room above it, a plain wall to climb on both sides, dry ground before it, and nothing hanging there
      let ok = !F.lava(p.x + p.nx, p.z + p.nz) && F.rim(p.x + p.nx, p.z + p.nz) > 0.8;
      for (const s of [-2.6, -1.9, -1.2, 0, 1.2, 1.9, 2.6]) { const c = F.against(p.x + tx * s, p.z + tz * s, 0.4); if (Math.hypot(c.x - p.x - tx * s, c.z - p.z - tz * s) > 0.9 || over(c.x, c.z) < h + 0.75 || SLICK.has(F.part(c.x, c.z).look) || Math.abs(F.ground(c.x, c.z) - foot) > 1.1 || F.water(c.x, c.z) > F.ground(c.x, c.z) + 0.05) { ok = false; break; } }
      if (!ok || w.torches.some(t => Math.hypot(t.x - p.x, t.z - p.z) < 2.6) || w.pillars.some(t => Math.hypot(t.x - p.x, t.z - p.z) < 2.6) || w.stairDecks.some(d => d.d(p.x, p.z, {}) > -2) || got.some(g => Math.hypot(g.x - p.x, g.z - p.z) < 9)) continue;
      const s = { x: p.x, z: p.z, h, r: SHELF.r, nx: p.nx, nz: p.nz, zone, turn: rand() * 6.28 };
      if (reachable({ ...map, world: { ...w, shelves: [s] } }, s)) got.push(s);
    }
    for (const s of got) {
      const depth = (part?.depth || w.first + (zone - 1) / 2) + 2, items = rollLoot(rand, depth, 'chest'); if (!items.some(([id]) => id in { climbers: 1, hood: 1 })) items.push([foundArmour(Math.floor(rand() * 700), depth), 1]);
      s.chest = { x: s.x + s.nx * 0.55, z: s.z + s.nz * 0.55, h: s.h, yaw: Math.atan2(s.nx, s.nz), items }; w.shelves.push(s);
    }
  }
}
