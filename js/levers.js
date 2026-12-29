// Barred treasure rooms and the levers that open them. The room and its gate are dug by secrets.js ('vault', 'gate'); here: where the
// levers hang, their painted signs, the drawing by the gate that shows them in the right order, and the rule. From the seed on their
// own dice, the same for everyone. Pure (no Babylon), tested in tests/levers.js. The way down is never barred.
import { random } from './free.js';

export const SIGNS = ['sun', 'moon', 'eye', 'hand', 'snake', 'tree', 'fish', 'crown'];
// apart: metres between two levers, and between a lever and its gate; wake: how far (3 m squares) a wrong pull is heard
export const LEVER = { reach: 1.5, apart: 13, high: 1.08, wake: 5 };
export const howMany = depth => depth < 3 ? 1 : depth < 11 ? 2 : 3;

export function addLevers(w, seed) {
  const F = w.free, solids = w.extra.solids, rand = random(seed * 83 + w.first * 2203 + 37 >>> 0); w.levers = []; w.gates = [];
  const near = (l, x, z, m) => (l || []).some(o => o && Math.hypot((o.x ?? o.c + 0.5) - x, (o.z ?? o.r + 0.5) - z) < m);
  const full = (x, z, m) => { for (let r = Math.floor(z - 2); r <= z + 2; r++) for (let c = Math.floor(x - 2); c <= x + 2; c++) for (const s of solids[c + ',' + r] || []) if (Math.hypot(s.x - x, s.z - z) < s.r + m) return true; return false; };
  // a bare bit of wall you can stand before; half: how wide it must be to each side
  const spot = (x0, z0, zone, half) => {
    const { x, z, nx, nz } = F.against(x0, z0, 0), fx = x + nx * 0.8, fz = z + nz * 0.8; if (Math.abs(F.wall(x, z)) > 0.05 || F.zone(fx, fz) !== zone || F.part(fx, fz).secret || F.part(fx, fz).steps || F.sky(fx, fz) > -0.5 || F.wall(fx, fz) < 0.6) return null;
    for (const s of [-half, half]) if (Math.abs(F.wall(x + nz * s, z - nx * s)) > 0.14) return null;
    const h = F.ground(fx, fz); if (F.roof(x + nx * 0.25, z + nz * 0.25) - h < 2.35 || Math.abs(F.ground(x + nx * 0.4, z + nz * 0.4) - h) > 0.3 || F.rim(fx, fz) < 0.6 || F.water(fx, fz) > h - 0.05 || F.lava(fx, fz) || full(fx, fz, 0.45) || full(x + nx * 0.3, z + nz * 0.3, half) || !(w.far(fx, fz) < 1e6)) return null;
    if (near(w.torches, x, z, half + 0.6) || near(w.arches, x, z, half + 0.7) || near(w.shelves, x, z, 3) || near(w.mirrors, x, z, 2) || near(w.traps, x, z, 1.8) || w.traps.some(t => t.wx !== undefined && Math.hypot(t.wx - x, t.wz - z) < 1.1 + half) || near([w.down], x, z, 3) || w.doors.some(d => Math.hypot(d.x - x, d.z - z) < 2 + half) || [...w.stairDecks, ...F.decks].some(d => d.d(fx, fz, {}) > -1)) return null;
    return { x, z, nx, nz, h, look: F.part(fx, fz).look };
  };
  for (const d of w.doors) if (d.how === 'gate') {
    const box = w.boxes[d.zone], depth = w.parts.find(p => p.zone === d.zone)?.depth || w.first, want = howMany(depth), list = [], home = w.far(d.x + d.nx, d.z + d.nz);
    for (let k = 0; k < 6000 && list.length < want; k++) {
      const x = box[0] + rand() * (box[2] - box[0]), z = box[1] + rand() * (box[3] - box[1]), q = F.wall(x, z); if (q < 0 || q > 1.6) continue;
      const s = spot(x, z, d.zone, 0.3), m = k < 4000 ? LEVER.apart : LEVER.apart * 0.6; if (!s || near(list, s.x, s.z, m) || Math.hypot(s.x - d.x, s.z - d.z) < m || k < 3000 && Math.abs(w.far(s.x + s.nx, s.z + s.nz) - home) < 8) continue; list.push(s);
    }
    if (!list.length) { d.free = true; continue; }        // (nowhere to hang one: the gate opens by hand)
    const names = [...SIGNS], g = { id: w.gates.length, door: d.id, zone: d.zone, order: [], pulled: [], sign: null };
    for (const s of list) { const id = w.levers.length; w.levers.push({ ...s, id, gate: g.id, zone: d.zone, sign: names.splice(Math.floor(rand() * names.length), 1)[0], on: false }); g.order.push(id); }
    // the drawing: on the wall as near the gate as it finds room
    for (let k = 0; k < 420 && !g.sign; k++) { const o = (k % 2 ? 1 : -1) * (2 + 0.25 * ((k >> 2) % 52)), q = spot(d.x + d.nz * o + d.nx * 0.4 * (k % 4 < 2 ? 1 : 3), d.z - d.nx * o + d.nz * 0.4 * (k % 4 < 2 ? 1 : 3), d.zone, (k < 210 ? 0.2 : 0.05) + 0.25 * list.length); if (q && Math.hypot(q.x - d.x, q.z - d.z) < 14) g.sign = q; }
    w.gates.push(g);
  }
}
// what pulling a lever would do: 'ok' (the next in order), 'done' (the last: the gate opens), 'wrong' (they all spring back), or nothing
export function judge(w, id) {
  const l = w.levers?.[id], g = l && w.gates[l.gate]; if (!l || l.on || w.doors[g.door].open || w.doors[g.door].going) return null;
  return g.order[g.pulled.length] !== id ? 'wrong' : g.pulled.length + 1 === g.order.length ? 'done' : 'ok';
}
export function pull(w, id, r) {
  const l = w.levers?.[id], g = l && w.gates[l.gate]; if (!l) return;
  if (r === 'wrong') { for (const i of g.pulled) w.levers[i].on = false; g.pulled = []; } else if (!l.on) { l.on = true; g.pulled.push(id); }
}
// where something lies, in words (north is +z, the top of the map)
export function whereTo(dx, dz) { return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(Math.atan2(dx, dz) / (Math.PI / 4) + 8) % 8]; }
