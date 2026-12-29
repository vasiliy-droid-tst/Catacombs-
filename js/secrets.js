// What is hidden on each floor: rooms behind a walled-up doorway, and passages from one place to another. Dug from the game's seed on
// their own dice, so the floors stay as they are and every screen has the same ones. Pure (no Babylon), tested in tests/secrets.js.
// Until somebody opens it a doorway counts as rock (Shape.gate): nobody sees, walks or shoots through it, and the map does not show it.
import { random, round, tube } from './free.js';
import { rollLoot } from './items.js';
import { foundArmour } from './armour.js';

// half: half the passage's width; hp: what a cracked wall takes (HEAVY: how much a blow takes off, anything else 1); near: how close to
// feel the draught; reach: how close to push
export const SECRET = { half: 1.3, hp: 4, near: 4.5, reach: 1.5, rooms: 2, ways: 1 };
export const HEAVY = { mace: 2, great: 2, axe: 2, fist: 0.5 };
const RAW = new Set(['earth', 'cave', 'tufa', 'basalt', 'ice', 'rock']);
// what stands in the doorway, metres from the face of the wall into the room (s) and sideways
const FRONT = { crack: -0.28, slab: -0.28, case: 0.34, gate: -0.28 }, BACK = -0.8, SIDE = 1.9;
export const inDoor = (d, x, z) => { const s = (x - d.x) * d.nx + (z - d.z) * d.nz, l = Math.abs((x - d.x) * d.nz - (z - d.z) * d.nx), f = FRONT[d.how]; return Math.max(Math.abs(s - (f + BACK) / 2) - (f - BACK) / 2, l - SIDE); };

export function addSecrets(w, seed, map) {
  const F = w.free, solids = w.extra.solids, rand = random(seed * 53 + w.first * 1409 + 11 >>> 0); w.secrets = []; w.doors = [];
  const near = (l, x, z, m) => (l || []).some(o => Math.hypot(o.x - x, o.z - z) < m), full = (x, z, m) => { for (let r = Math.floor(z - 2); r <= z + 2; r++) for (let c = Math.floor(x - 2); c <= x + 2; c++) for (const s of solids[c + ',' + r] || []) if (Math.hypot(s.x - x, s.z - z) < s.r + m) return true; return false; };
  // a plain bit of wall with room before it, and nothing on it or in the way
  const face = (x0, z0, zone) => {
    const p = F.against(x0, z0, 0), { x, z, nx, nz } = p, tx = nz, tz = -nx; if (Math.abs(F.wall(x, z)) > 0.05 || F.zone(x, z) !== zone || F.sky(x + nx, z + nz) > -0.5) return null;
    for (const s of [-1.5, 1.5]) { const q = F.wall(x + tx * s, z + tz * s); if (q < -0.5 || q > 0.15) return null; }
    const fx = x + nx * 0.5, fz = z + nz * 0.5, h = F.ground(fx, fz); if (F.rim(x + nx * 1.2, z + nz * 1.2) < 0.9 || F.wall(x - nx, z - nz) > -0.7 || F.roof(x + nx * 0.6, z + nz * 0.6) - h < 1.9) return null;
    for (const [a, b] of [[1.5, 0], [0.5, 1], [0.5, -1]]) if (Math.abs(F.ground(x + nx * a + tx * b, z + nz * a + tz * b) - h) > 0.25) return null;
    if (F.water(fx, fz) > h - 0.03 || F.lava(fx, fz) || full(x + nx * 0.7, z + nz * 0.7, 1) || full(x + nx * 0.5 + tx, z + nz * 0.5 + tz, 0.5) || full(x + nx * 0.5 - tx, z + nz * 0.5 - tz, 0.5)) return null;
    if (near(w.torches, x, z, 2.3) || near(w.arches, x, z, 1.9) || near(w.shelves, x, z, 4) || near(w.mirrors, x, z, 3) || near(w.doors, x, z, 9) || near([w.down], x, z, 4) || [...w.stairDecks, ...F.decks].some(d => d.d(x, z, {}) > -1.8)) return null;
    if (map.grid[Math.floor(z + nz)]?.[Math.floor(x + nx)] === ',' && map.grid[Math.floor(z + nz * 1.6)]?.[Math.floor(x + nx * 1.6)] === ',') return null;
    const l = F.part(x, z).look; return { ...p, h, flat: Math.abs(F.wall(x + tx * 1.3, z + tz * 1.3)) + Math.abs(F.wall(x - tx * 1.3, z - tz * 1.3)) < 0.3, look: l === 'rock' || l === 'yard' ? 'cave' : l };
  };
  const rock = (x, z, m, zone, h) => F.wall(x, z) <= -m && [0, zone].includes(F.zone(x, z)) && F.water(x, z) < h - 0.05 && F.sky(x, z) < -2;
  const make = (secret, faces, parts, zone, gate = false) => {
    const i = w.secrets.length, box = [1e9, 1e9, -1e9, -1e9]; for (const p of parts) { p.secret = i + 1; if (RAW.has(p.look)) p.cliff = p.look; box[0] = Math.min(box[0], p.box[0]); box[1] = Math.min(box[1], p.box[1]); box[2] = Math.max(box[2], p.box[2]); box[3] = Math.max(box[3], p.box[3]); }
    F.carve(parts); w.secrets.push({ ...secret, i, zone, parts, box, open: false, felt: false, look: parts[0].look });
    for (const f of faces) { const t = rand(), how = gate ? 'gate' : RAW.has(f.look) ? 'crack' : f.flat && t < 0.4 ? 'case' : t < 0.7 ? 'slab' : 'crack'; w.doors.push({ id: w.doors.length, secret: i, zone, x: f.x, z: f.z, nx: f.nx, nz: f.nz, h: f.h, look: f.look, how, hp: SECRET.hp, open: false }); }
    F.shut(w.doors);
    for (let r = Math.floor(box[1]); r <= box[3]; r++) for (let c = Math.floor(box[0]); c <= box[2]; c++) if (F.wall(c + 0.5, r + 0.5) > 0) map.zone[r * map.W + c] ||= zone;
  };
  for (let zone = w.yard ? 3 : 1; zone <= 7; zone += 2) {
    const box = w.boxes[zone], depth = (w.parts.find(p => p.zone === zone)?.depth || w.first) + 2, inside = (x, z, m) => x - m > box[0] + 1 && z - m > box[1] + 1 && x + m < box[2] - 1 && z + m < box[3] - 1;
    const any = () => { const x = box[0] + rand() * (box[2] - box[0]), z = box[1] + rand() * (box[3] - box[1]), q = F.wall(x, z); return q > -0.6 && q < 1.4 ? face(x, z, zone) : null; };
    // ---- a way through the rock: from one wall to another that is a long walk off
    for (let k = 0, n = 0; k < 9000 && n < SECRET.ways; k++) {
      const a = any(); if (!a) continue; const dx = -a.nx, dz = -a.nz; let L = 3; while (L < 17 && F.wall(a.x + dx * L, a.z + dz * L) < 0) L += 0.25; if (L >= 17 || L < 4.5) continue;
      const b = face(a.x + dx * L, a.z + dz * L, zone); if (!b || b.nx * dx + b.nz * dz < 0.7 || b.look !== a.look && k < 6500) continue; const len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len; if (len < 4.5 || Math.abs(a.h - b.h) > (len - 3) * 0.26 || Math.abs(w.far(a.x + a.nx, a.z + a.nz) - w.far(b.x + b.nx, b.z + b.nz)) < 18) continue;
      let ok = true; for (let u = 1.2; u <= len - 1.2 && ok; u += 0.5) for (const s of [-1.8, 0, 1.8]) if (!rock(a.x + ux * u - uz * s, a.z + uz * u + ux * s, Math.min(u, len - u) < 2 ? 0.4 : 0.8, zone, Math.min(a.h, b.h)) || !inside(a.x + ux * u, a.z + uz * u, 2)) { ok = false; break; }
      if (!ok) continue;
      const at = (f, d, h) => [f.x - f.nx * d, f.z - f.nz * d, SECRET.half, h], t = tube([at(a, 0.2, a.h), at(a, 1.4, a.h), at(b, 1.4, b.h), at(b, 0.2, b.h)], { zone, look: a.look, spring: 1.45, rise: 0.95, bed: RAW.has(a.look) ? 0.5 : 0 }), m = t.P[t.P.length >> 1];
      make({ kind: 'way', x: m[0], z: m[1], loot: [{ kind: 'remains', x: m[0] + uz * 0.45, z: m[1] - ux * 0.45, yaw: rand() * 6.28, items: [...rollLoot(rand, depth, 'remains').filter(([id]) => id !== 'wood'), ['wood', 1]] }] }, [a, b], [t], zone); n++;
    }
    // ---- rooms with something worth hiding
    for (let k = 0, n = 0; k < 9000 && n < SECRET.rooms; k++) {
      const a = any(); if (!a) continue; const R = 2.5 + rand() * 0.8, T = 2.2 + rand() * 1.6, dx = -a.nx, dz = -a.nz, x = a.x + dx * (T + R - 0.4), z = a.z + dz * (T + R - 0.4); if (!inside(x, z, R)) continue;
      let ok = rock(x, z, 2, zone, a.h); for (let j = 0; j < 16 && ok; j++) { const q = j * 0.3927; ok = rock(x + Math.cos(q) * R, z + Math.sin(q) * R, 1, zone, a.h) && rock(x + Math.cos(q) * R * 0.5, z + Math.sin(q) * R * 0.5, 1, zone, a.h); }
      for (let u = 1.2; u <= T && ok; u += 0.5) for (const s of [-1.8, 1.8]) if (!rock(a.x + dx * u - dz * s, a.z + dz * u + dx * s, u < 2 ? 0.4 : 0.8, zone, a.h)) ok = false;
      if (!ok) continue;
      const raw = RAW.has(a.look), t = tube([[a.x + dx * 0.2, a.z + dz * 0.2, SECRET.half, a.h], [a.x + dx * (T + 0.6), a.z + dz * (T + 0.6), SECRET.half, a.h]], { zone, look: a.look, spring: 1.45, rise: 0.95, bed: raw ? 0.5 : 0 }), room = round(x, z, R, { zone, look: a.look, spring: 1.7, rise: 1.5, h: a.h, wob: raw ? 0.35 : 0, dark: true });
      const items = rollLoot(rand, depth, 'chest'), arm = foundArmour(Math.floor(rand() * 700), depth); if (!items.some(([id]) => id === arm)) items.push([arm, 1]); items.push(['gem', 1 + Math.floor(rand() * 3)], ['torch', 2], ['wood', 1]);
      const sum = {}; for (const [id, q] of items) sum[id] = (sum[id] || 0) + q;
      const side = rand() < 0.5 ? 1 : -1, c = [x + dx * (R - 0.95), z + dz * (R - 0.95)], e = [x - dz * side * (R - 0.8), z + dx * side * (R - 0.8)];
      make({ kind: 'room', x, z, loot: [{ kind: 'chest', x: c[0], z: c[1], yaw: Math.atan2(a.nx, a.nz), items: Object.entries(sum) }, { kind: 'urn', x: x + dz * side * (R - 0.8), z: z - dx * side * (R - 0.8), yaw: 0, items: rollLoot(rand, depth, 'urn') }] }, [a], [t, room], zone); n++;
      w.props.push({ t: 'heap', x: e[0], z: e[1], yaw: rand() * 6, s: 0.75, zone });
    }
  }
  // ---- one treasure room to a floor behind bars: in plain sight, opened by levers (levers.js). Last, so that the others stay where they were
  for (let zone = w.yard ? 3 : 1; zone <= 7; zone += 2) {
    const box = w.boxes[zone], depth = (w.parts.find(p => p.zone === zone)?.depth || w.first) + 3;
    for (let k = 0; k < 9000; k++) {
      const x0 = box[0] + rand() * (box[2] - box[0]), z0 = box[1] + rand() * (box[3] - box[1]), q0 = F.wall(x0, z0); if (q0 < -0.6 || q0 > 1.4) continue;
      const a = face(x0, z0, zone); if (!a || k < 6000 && (F.part(a.x + a.nx, a.z + a.nz).P || !a.flat) || !(w.far(a.x + a.nx, a.z + a.nz) < 1e6)) continue;
      const R = 2.6 + rand() * 0.6, T = 1.8, dx = -a.nx, dz = -a.nz, x = a.x + dx * (T + R - 0.4), z = a.z + dz * (T + R - 0.4); if (x - R < box[0] + 2 || z - R < box[1] + 2 || x + R > box[2] - 2 || z + R > box[3] - 2) continue;
      let ok = rock(x, z, 2, zone, a.h); for (let j = 0; j < 16 && ok; j++) { const q = j * 0.3927; ok = rock(x + Math.cos(q) * R, z + Math.sin(q) * R, 1, zone, a.h) && rock(x + Math.cos(q) * R * 0.5, z + Math.sin(q) * R * 0.5, 1, zone, a.h); }
      for (let u = 1.2; u <= T && ok; u += 0.5) for (const s of [-1.8, 1.8]) if (!rock(a.x + dx * u - dz * s, a.z + dz * u + dx * s, u < 2 ? 0.4 : 0.8, zone, a.h)) ok = false;
      if (!ok) continue;
      const raw = RAW.has(a.look), t = tube([[a.x + dx * 0.2, a.z + dz * 0.2, SECRET.half, a.h], [a.x + dx * (T + 0.6), a.z + dz * (T + 0.6), SECRET.half, a.h]], { zone, look: a.look, spring: 1.45, rise: 0.95, bed: raw ? 0.5 : 0 }), room = round(x, z, R, { zone, look: a.look, spring: 1.7, rise: 1.5, h: a.h, wob: raw ? 0.35 : 0, dark: true });
      const sum = {}, arms = ['greatsword', 'longbow', 'axe', 'mace', 'spear']; for (const [id, q] of [...rollLoot(rand, depth, 'chest'), [foundArmour(Math.floor(rand() * 700), depth), 1], ['gem', 3 + Math.floor(rand() * 3)], [arms[Math.floor(rand() * 5)], 1]]) sum[id] = (sum[id] || 0) + q;
      make({ kind: 'vault', x, z, loot: [{ kind: 'chest', x: x + dx * (R - 0.95), z: z + dz * (R - 0.95), yaw: Math.atan2(a.nx, a.nz), items: Object.entries(sum) }, ...[-1, 1].map(s => ({ kind: 'urn', x: x - dz * s * (R - 0.8), z: z + dx * s * (R - 0.8), yaw: 0, items: rollLoot(rand, depth, 'urn') }))] }, [a], [t, room], zone, true); break;
    }
  }
  // firewood in the packs of those who came before
  for (const p of w.parts) for (const l of p.loot || []) if (l.kind === 'remains' && rand() < 0.6) l.items = [...l.items, ['wood', 1]];
}
// a doorway is open from now on: for walking, seeing, and the net the monsters find their way by
export function openDoor(w, map, id) {
  const d = w.doors?.[id]; if (!d || d.open) return null;
  d.open = true; d.hp = 0; const F = w.free, s = w.secrets[d.secret], b = s.box; F.shut(w.doors);
  const g = w.renet(Math.floor(b[0]) - 3, Math.floor(b[1]) - 3, Math.ceil(b[2]) + 3, Math.ceil(b[3]) + 3), q = {};
  for (let r = Math.floor(b[1]) - 2; r <= b[3] + 2; r++) for (let c = Math.floor(b[0]) - 2; c <= b[2] + 2; c++) if (map.grid[r]?.[c] !== undefined && s.parts.some(p => p.d(c + 0.5, r + 0.5, q) > -1)) map.grid[r][c] = g[r][c];
  const first = !s.open; s.open = true; return { door: d, secret: s, first };
}
