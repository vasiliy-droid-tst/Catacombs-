// What the floors without squares have in common (floors 1 to 5: freeplan.js, 6 and deeper: freedeep.js): digging a floor from the seed,
// putting things down in it, the net monsters find their way with, and who and what waits there. No Babylon here.
import { Shape, round, oval, tube, noise, random, clamp } from './free.js';
import { rollLoot } from './items.js';
import { PROP, KINDS, PALETTE } from './rooms.js';
import { ARMOURABLE, armour, band, budget as dangerOf, kinds, mage, threat } from './danger.js';

const STEEP = 1, ROOM = 0.42;
export const mix = (a, b, t) => a + (b - a) * t, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const VAULT = { spring: 2.3, rise: 1.3 }, CAVE = { look: 'cave', wob: 0.5, spring: 1.9, rise: 1.6 };
export const TEAL = [0.25, 0.9, 0.75], VIOLET = [0.62, 0.36, 1], BLUE = [0.3, 0.7, 1], WARM = [1, 0.7, 0.36];
// a side of a tube: a little round recess in its wall
export const recess = (t, k, side, look) => { const i = Math.round(t * (k.P.length - 1)), a = k.P[Math.max(0, i - 1)], b = k.P[Math.min(k.P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), [x, z, w, h] = k.P[i]; return { ...round(x - (b[1] - a[1]) / l * side * (w + 0.55), z + (b[0] - a[0]) / l * side * (w + 0.55), 1.25, { h, look, spring: 2.1, rise: 0.5 }), zone: k.zone, at: [x - (b[1] - a[1]) / l * side * (w + 0.55), z + (b[0] - a[0]) / l * side * (w + 0.55)] }; };
// ------------------------------------------------------------------ a floor dug from the seed
// rooms of all shapes, each in reach of the next by a bent tunnel; E, X: the rooms where the stairs come in and go on
const LOOKS = { catacomb: ['brick', 'cobble', 'brick', 'mossy'], crypt: ['ashlar', 'mossy', 'ashlar', 'brick'], burrow: ['earth'], grotto: ['cave'], bones: ['tufa', 'ossuary', 'tufa'], fire: ['basalt'], ice: ['ice'], city: ['ashlar', 'mossy', 'marble'] };
// the great places of the cave floors (freedeep.js), and a cave with a pool in it
const CAVES = { pit: { wall: 'earth', roof: 8.5 }, forest: { wall: 'earth', roof: 10 }, rift: { wall: 'cave', roof: 9.5 }, lake: { wall: 'cave', roof: 9.5 }, pond: { wall: 'cave', roof: 4.6, min: 4 }, natural: { wall: null, roof: 4.2, min: 3 },
  bonepit: { wall: 'tufa', roof: 9 }, fire: { wall: 'basalt', roof: 10 }, icelake: { wall: 'ice', roof: 10 }, square: { wall: 'ashlar', roof: 9.5 }, cinders: { wall: 'basalt', roof: 4.8, min: 4 }, firepool: { wall: 'basalt', roof: 5.4, min: 4 }, icicles: { wall: 'ice', roof: 5.4, min: 4 } };
export const ROUGH = new Set(['earth', 'cave', 'tufa', 'basalt', 'ice']); const NEW = new Set(['tufa', 'basalt', 'ice']);
export function warren(rand, { zone, E, X, box, want, theme, heart = null, bag: kinds = null }) {
  const cave = !!heart;
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1)), rooms = [{ ...E, shape: 'round', fixed: true }, { ...X, shape: 'round', fixed: true }];
  if (heart) rooms.push({ x: (box[0] + box[2]) / 2 + (rand() - 0.5) * 8, z: (box[1] + box[3]) / 2 + (rand() - 0.5) * 8, R: heart.R, kind: heart.kind, heart: true, shape: 'round' });
  for (let k = 0; k < 900 && rooms.length < want; k++) { const R = k < 40 ? 7.2 + rand() * 1.4 : 4.7 + rand() * 2.8, x = mix(box[0] + R, box[2] - R, rand()), z = mix(box[1] + R, box[3] - R, rand()); if (rooms.every(o => Math.hypot(o.x - x, o.z - z) > o.R + R + 5) && (k >= 40 || rooms.length < 5)) rooms.push({ x, z, R }); }
  // which to join: the shortest ways that pass no other room; then a few more for going round
  const line = (a, b, o) => { const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((o.x - a.x) * dx + (o.z - a.z) * dz) / (dx * dx + dz * dz)); return Math.hypot(o.x - a.x - dx * t, o.z - a.z - dz * t); };
  const cross = (p, q) => { const s = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x); return p.a !== q.a && p.a !== q.b && p.b !== q.a && p.b !== q.b && s(p.a, p.b, q.a) * s(p.a, p.b, q.b) < 0 && s(q.a, q.b, p.a) * s(q.a, q.b, p.b) < 0; };
  const all = []; rooms.forEach((a, i) => rooms.slice(i + 1).forEach(b => { const d = Math.hypot(a.x - b.x, a.z - b.z); all.push({ a, b, d, w: d + (rooms.some(o => o !== a && o !== b && line(a, b, o) < o.R + 3) ? 500 : 0) }); }));
  all.sort((p, q) => p.w - q.w); const set = new Map(rooms.map(o => [o, o])), root = o => { while (set.get(o) !== o) o = set.get(o); return o; }, ways = [];
  for (const e of all) if (root(e.a) !== root(e.b) && !ways.some(q => cross(e, q))) { set.set(root(e.a), root(e.b)); ways.push(e); }
  let more = ri(2, 3); for (const e of all) if (more && e.w < 40 && !ways.includes(e) && !ways.some(q => cross(e, q))) { ways.push(e); more--; }
  // how deep each lies: down from the way in to the way out, never too steep between two
  const lx = X.x - E.x, lz = X.z - E.z, ll = lx * lx + lz * lz; for (const o of rooms) if (!o.fixed) o.h = mix(E.h, X.h, clamp(((o.x - E.x) * lx + (o.z - E.z) * lz) / ll)) + (rand() - 0.5) * 2.4;
  for (let k = 0; k < 60; k++) for (const { a, b, d } of ways) { const m = 0.36 * Math.max(1.5, d - a.R - b.R - 1.4), e = Math.abs(a.h - b.h) - m; if (e <= 0) continue; const s = Math.sign(a.h - b.h) * e / (a.fixed || b.fixed ? 1 : 2); if (!a.fixed) a.h -= s; if (!b.fixed) b.h += s; }
  // what they are
  let bag = []; for (const o of rooms) { if (o.heart) continue; if (o === rooms[0]) { o.kind = cave ? 'natural' : 'niches'; continue; } if (bag.length < 2) { const b = (kinds || PALETTE[theme]).slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } bag = bag.concat(b); } const i = Math.max(0, bag.findIndex(k => ((CAVES[k] || KINDS[k]).min || 3) * 1.45 <= o.R + 0.4)); o.kind = bag.splice(i, 1)[0]; }
  const parts = [], pools = [], nooks = [], tunnels = [];
  for (const o of rooms) {
    const K = cave && CAVES[o.kind] || KINDS[o.kind], up = K.roof * (0.95 + o.R * 0.03), P = { zone, look: K.wall || (cave ? LOOKS[theme][0] : 'brick'), spring: up * 0.56, rise: up * 0.5, h: o.h, half: o.R * 0.9 };
    if (cave && ROUGH.has(P.look)) Object.assign(P, { wob: o.heart ? 1.1 : o.fixed ? 0.4 : 0.75, spring: up * 0.42, rise: up * 0.72 });
    if (NEW.has(P.look) || o.kind === 'square') P.cliff = P.look;
    if (cave) o.shape ||= P.wob ? ['clover', 'clover', 'oval', 'round'][ri(0, 3)] : ['round', 'oval'][ri(0, 1)];
    o.shape ||= o.kind === 'library' || o.kind === 'chapel' ? ['oval', 'hall', 'round'][ri(0, 2)] : o.kind === 'cistern' || o.kind === 'tombs' ? ['round', 'oval'][ri(0, 1)] : ['clover', 'round', 'oval', 'clover'][ri(0, 3)];
    o.turn = rand() * 6.283;
    if (o.shape === 'round') parts.push(round(o.x, o.z, o.R, P)); else if (o.shape === 'oval') parts.push(rand() < 0.5 ? oval(o.x, o.z, o.R, o.R * 0.74, P) : oval(o.x, o.z, o.R * 0.74, o.R, P));
    else if (o.shape === 'hall') { const c = Math.cos(o.turn) * o.R * 0.55, s = Math.sin(o.turn) * o.R * 0.55; parts.push(tube([[o.x - c, o.z - s, o.R * 0.52, o.h], [o.x + s * 0.2, o.z - c * 0.2, o.R * 0.55, o.h], [o.x + c, o.z + s, o.R * 0.52, o.h]], { ...P, half: o.R * 0.55 })); }
    else { const n = ri(3, 4); for (let i = 0; i < n; i++) { const a = o.turn + i / n * 6.283; parts.push(round(o.x + Math.cos(a) * o.R * 0.45, o.z + Math.sin(a) * o.R * 0.45, o.R * 0.55, { ...P, half: o.R * 0.7 })); } }
    if (o.kind === 'cistern') { const r = o.R * (o.shape === 'oval' ? 0.42 : 0.52); pools.push({ ...round(o.x, o.z, r, { h: 0 }), bottom: o.h - 1, bank: cave ? 2.1 : 1.3, y: o.h - 0.22, wob: 0.3, zone }); o.pool = r; }
    // (a cave's pool shelves gently: whoever falls in walks out)
    if (cave && (o.kind === 'pond' || o.kind === 'temple' || o.kind === 'grove' && rand() < 0.6 || o.kind === 'ruin' && rand() < 0.4 || theme === 'grotto' && o.kind === 'natural' && !o.fixed && rand() < 0.6)) { const deep = o.kind === 'pond' && o.R > 5.6, r = o.R * (deep ? 0.62 : o.kind === 'temple' ? 0.42 : 0.48); pools.push({ ...round(o.x, o.z, r, { h: 0 }), bottom: o.h - (deep ? 1.05 : 0.6), bank: Math.min(r, deep ? 2.7 : 1.8), y: o.h - 0.16, wob: o.kind === 'temple' ? 0 : 0.5, zone, deep: deep ? 1 : 0 }); o.pool = r; }
    if (o.kind === 'firepool') { const r = o.R * 0.5; pools.push({ ...round(o.x, o.z, r, { h: 0 }), bottom: o.h - 0.75, bank: 1.7, y: o.h - 0.3, wob: 0.5, zone, lava: true }); o.pool = r; }
    o.doors = [];
  }
  const tl = LOOKS[theme]; let n = 0;
  for (const { a, b, d } of ways) {
    const ux = (b.x - a.x) / d, uz = (b.z - a.z) / d, gap = d - a.R - b.R; let bow = (rand() - 0.5) * 2 * Math.min(5, gap * 0.35), mx = (a.x + b.x) / 2 - uz * bow, mz = (a.z + b.z) / 2 + ux * bow;
    if (rooms.some(o => o !== a && o !== b && Math.hypot(o.x - mx, o.z - mz) < o.R + 4.5) || mx < box[0] + 3 || mz < box[1] + 3 || mx > box[2] - 3 || mz > box[3] - 3) { mx = (a.x + b.x) / 2; mz = (a.z + b.z) / 2; }
    const w = 1.6 + rand() * 0.45, lk = tl[n++ % tl.length], t = tube([[a.x, a.z, w, a.h], [mx, mz, w + 0.1, a.h], [b.x, b.z, w, b.h]], { ...(cave && ROUGH.has(lk) ? { ...CAVE, wob: 0.35, cliff: NEW.has(lk) ? lk : undefined } : VAULT), zone, look: lk });
    // (level inside both rooms, and an even slope from the one door to the other)
    let run = 0, s0 = 0, s1 = 0; const at = t.P.map((p, i) => { if (i) run += Math.hypot(p[0] - t.P[i - 1][0], p[1] - t.P[i - 1][1]); if (Math.hypot(p[0] - a.x, p[1] - a.z) < a.R + 0.5) s0 = run; if (Math.hypot(p[0] - b.x, p[1] - b.z) > b.R + 0.5) s1 = run; return run; }); t.P.forEach((p, i) => { p[3] = mix(a.h, b.h, clamp((at[i] - s0) / Math.max(0.5, s1 - s0))); });
    t.ends = [a.R, b.R]; parts.push(t); tunnels.push(t); a.doors.push([ux, uz]); b.doors.push([-ux, -uz]);
    if (!cave && gap > 7 && rand() < (theme === 'catacomb' ? 0.85 : 0.5)) for (const s of [1, -1]) if (rand() < 0.75) { const k = recess(0.5 + s * 0.07, t, s, 'ossuary'); if (rooms.every(o => Math.hypot(o.x - k.at[0], o.z - k.at[1]) > o.R + 2)) { parts.push(k); nooks.push(k.at); } }
  }
  return { zone, rooms, parts, pools, nooks, tunnels, theme, box, cave };
}

// ------------------------------------------------------------------ putting things down
// w: the world being filled, S: its shape. hand(zone): everything is put down through one of these
export function dressing(w, S) {
  const solids = {};
  const block = s => { const r = s.r; for (let j = Math.floor(s.z - r); j <= Math.floor(s.z + r); j++) for (let i = Math.floor(s.x - r); i <= Math.floor(s.x + r); i++) (solids[i + ',' + j] ||= []).push(s); };
  // everything below is put down through one of these: a zone, and the corner its numbers count from
  const hand = (zone, ox = 0, oz = 0) => {
    const L = { zone, wall: (x, z) => S.wall(x + ox, z + oz), rim: (x, z) => S.rim(x + ox, z + oz), ground: (x, z) => S.ground(x + ox, z + oz), water: (x, z) => S.water(x + ox, z + oz), part: (x, z) => S.part(x + ox, z + oz), away: (x, z) => S.away(x + ox, z + oz), against: (x, z, off) => { const p = S.against(x + ox, z + oz, off); return { ...p, x: p.x - ox, z: p.z - oz }; } };
    L.add = (t, x, z, yaw = 0, s = 1) => {
      x += ox; z += oz; if (S.wall(x, z) < -0.1) return; const of = { t, x, z, yaw, s, zone }; w.props.push(of); const k = PROP[t]; if (!k) return; const y0 = S.ground(x, z) - 0.3, y1 = S.ground(x, z) + k.h, m = Math.abs(s);
      if (k.r) { block({ x, z, r: k.r * Math.min(1.3, m), y0, y1, of }); return; }
      // a long thing that may stand at any angle: a row of rounds
      const r = Math.min(k.hx, k.hz), l = Math.max(k.hx, k.hz) - r, n = Math.max(1, Math.ceil(l / r)), [ax, az] = k.hx >= k.hz ? [Math.cos(yaw), -Math.sin(yaw)] : [Math.sin(yaw), Math.cos(yaw)];
      for (let i = -n; i <= n; i++) block({ x: x + ax * l * i / n, z: z + az * l * i / n, r: r * 1.05, y0, y1, of });
    };
    L.wallside = (t, x, z, off, s = 1) => { const p = L.against(x, z, off); L.add(t, p.x, p.z, p.yaw, s); return p; };
    L.glow = (x, z, y, color, k, flicker = 0, range = 0) => w.glows.push({ x: x + ox, z: z + oz, y, color, k, zone, flicker, range });
    L.fire = (x, z, cold = 0) => { L.add('brazier', x, z, 0, cold ? -1 : 1); L.glow(x, z, 1.6, cold ? [0.32, 0.6, 1] : [1, 0.55, 0.22], 1.4, cold ? 0 : 1); };
    L.pillar = (x, z, r = 0.42) => { const of = { x: x + ox, z: z + oz, r, zone }; w.pillars.push(of); block({ x: x + ox, z: z + oz, r: r + 0.08, y0: -60, y1: 60, of: w.first > 1 ? of : undefined }); };
    L.torch = (x, z) => { const p = S.against(x + ox, z + oz, 0.02); if (S.wall(p.x, p.z) > 0.3) return; w.torches.push({ x: p.x, z: p.z, h: S.ground(p.x + p.nx * 0.3, p.z + p.nz * 0.3), nx: p.nx, nz: p.nz, zone }); };
    L.arch = (k, i) => { const a = k.P[i - 1], b = k.P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); w.arches.push({ x: k.P[i][0], z: k.P[i][1], dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l, zone }); };
    return L;
  };
  const ring = (x, z, rx, rz, n, a0, f) => { for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; f(x + Math.cos(a) * rx, z + Math.sin(a) * rz, a); } };
  return { solids, block, hand, ring };
}
// a dug floor: each room by its kind (rooms.js), clear of the ways in
export function dressWarren(L, l, rand, ring) {
  const { add, wallside, glow, fire, pillar } = L, ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  for (const [x, z] of l.nooks) { const t = rand(); if (t < 0.45) wallside('heap', x, z, 0.55, 0.9); else if (t < 0.75) { const q = wallside('candles', x, z, 0.55); if (rand() < 0.5) glow(q.x + q.nx * 0.5, q.z + q.nz * 0.5, 1.1, WARM, 0.7); } if (rand() < 0.4) wallside('chains', x, z, 0.08); }
  l.rooms.forEach((o, i) => {
    const used = [], door = (x, z, m = 1.9) => o.doors.some(([dx, dz]) => { const a = (x - o.x) * dx + (z - o.z) * dz; return a > 0 && Math.abs((x - o.x) * dz - (z - o.z) * dx) < m; });
    // n things round the wall, each `wide`, off metres from it
    const round_ = (n, wide, off, f) => { const a0 = rand() * 6.28; for (let k = 0; k < n; k++) { const a = a0 + k / n * 6.283, p = L.against(o.x + Math.cos(a) * o.R * 0.75, o.z + Math.sin(a) * o.R * 0.75, off); if (Math.hypot(p.x - o.x, p.z - o.z) > o.R + 0.5 || door(p.x, p.z, 1.5 + wide / 2) || used.some(u => Math.hypot(u[0] - p.x, u[1] - p.z) < u[2] + wide / 2)) continue; used.push([p.x, p.z, wide / 2]); f(p, k); } };
    const S = (t, s = 1) => p => add(t, p.x, p.z, p.yaw, s), room = (x, z) => L.wall(x, z) > 0.7;
    if (o.kind === 'chapel') {
      // the altar opposite the ways in, a carpet up to it, pews on both sides
      let a = 0, bs = -9; for (let k = 0; k < 24; k++) { const b = k * 0.2618, s = Math.min(1, ...o.doors.map(([dx, dz]) => 1 - dx * Math.cos(b) - dz * Math.sin(b))) + L.wall(o.x + Math.cos(b) * o.R * 0.6, o.z + Math.sin(b) * o.R * 0.6) * 0.3; if (s > bs) { bs = s; a = b; } }
      const p = L.against(o.x + Math.cos(a) * o.R * 0.8, o.z + Math.sin(a) * o.R * 0.8, 0.8), { nx, nz } = p; add('altar', p.x, p.z, p.yaw); used.push([p.x, p.z, 1.4]); glow(p.x + nx * 0.6, p.z + nz * 0.6, 1.9, [1, 0.72, 0.36], 1.5);
      for (const d of [2.2, 5]) if (room(p.x + nx * (d + 1.4), p.z + nz * (d + 1.4))) add('carpet', p.x + nx * d, p.z + nz * d, p.yaw);
      for (let d = 3; d < 9; d += 1.35) for (const s of [-1, 1]) { const x = p.x + nx * d + nz * s * 1.9, z = p.z + nz * d - nx * s * 1.9; if (room(x + nz * s * 1, z - nx * s * 1) && !door(x, z, 2)) add('pew', x, z, p.yaw + Math.PI); }
      round_(4, 0.8, 0.5, S('candles'));
    } else if (o.kind === 'ossuary') { const n = o.R > 6 ? 5 : 4; if (o.R > 4.8) ring(o.x, o.z, o.R * 0.52, o.R * 0.52, n, o.turn, (x, z) => { if (room(x, z) && !door(x, z, 1.7)) add('bonepillar', x, z); }); add('candles', o.x, o.z); round_(7, 1.3, 0.6, p => add('heap', p.x, p.z, rand() * 6, 0.9 + rand() * 0.5)); glow(o.x, o.z, 1.8, [1, 0.62, 0.3], 1.2); }
    else if (o.kind === 'cellar') { round_(9, 1.9, 0.5, p => { const t = rand(), at = (k, d, e = 0) => { const x = p.x + p.nz * d + p.nx * e, z = p.z - p.nx * d + p.nz * e; if (L.wall(x, z) > 0.3) add(k, x, z, p.yaw); }; if (t < 0.45) { at('barrel', -0.42); at('barrel', 0.42); if (rand() < 0.5) at('barrel', 0, 0.75); } else if (t < 0.7) { at('stack', -0.4); at('crate', 0.55); } else at('rack', 0); }); glow(o.x, o.z, 2.2, [1, 0.7, 0.4], 0.9); }
    else if (o.kind === 'library') { round_(Math.round(o.R * 1.9), 2.5, 0.32, S('shelf')); add('table', o.x, o.z, o.turn); add('candles', o.x + 0.9, o.z + 1.1, 0, 0.8); glow(o.x, o.z, 2, [1, 0.74, 0.42], 1.4); }
    else if (o.kind === 'prison') {
      // cells along the wall: bars between them and across their fronts, a gap to go in by
      const n = Math.floor(o.R * 6.283 / 3.4); for (let k = 0; k < n; k++) { const a = o.turn + k / n * 6.283, c = Math.cos(a), s = Math.sin(a), rr = o.R - 1.5, x = o.x + c * rr, z = o.z + s * rr; if (o.shape !== 'round' && L.wall(x, z) < 1.1 || door(x, z, 3.2)) continue;
        const b = a + 3.1416 / n; if (L.wall(o.x + Math.cos(b) * rr, o.z + Math.sin(b) * rr) > 0.8) add('barside', o.x + Math.cos(b) * rr, o.z + Math.sin(b) * rr, -b);
        for (const e of [-1, 1]) add('bars', o.x + c * (o.R - 2.9) - s * e * 1.0, o.z + s * (o.R - 2.9) + c * e * 1.0, Math.PI / 2 - a);
        if (rand() < 0.6) wallside('chains', x, z, 0.08); if (rand() < 0.35) wallside('heap', x, z, 0.6, 0.6); }
      glow(o.x, o.z, 2, [0.75, 0.8, 0.6], 0.8);
    } else if (o.kind === 'cistern') { ring(o.x, o.z, o.R * 0.7, o.R * (o.shape === 'oval' ? 0.5 : 0.7), 6, o.turn, (x, z) => { if (L.wall(x, z) > 1.35 && !door(x, z, 1.6)) pillar(x, z, 0.36); }); glow(o.x, o.z, 1.6, [0.32, 0.78, 0.62], 1.1); round_(3, 1, 0.5, S('rubble')); }
    else if (o.kind === 'tombs') { add('tomb', o.x, o.z, o.turn, 1.25); ring(o.x, o.z, o.R * 0.6, o.R * 0.6, o.R > 6 ? 6 : 4, o.turn + 0.5, (x, z, a) => { if (L.wall(x, z) > 1.2 && !door(x, z, 2)) add('tomb', x, z, Math.PI / 2 - a); }); let n = 0; round_(7, 1, 0.65, p => { if (n++ < 2) { add('brazier', p.x, p.z, 0, -1); glow(p.x + p.nx * 0.3, p.z + p.nz * 0.3, 1.5, [0.32, 0.6, 1], 1.4); } else if (n < 5) add('statue', p.x, p.z, p.yaw); }); }
    else if (o.kind === 'treasury') { let n = 0; round_(8, 1.1, 0.65, p => { if (n++ < 2) { add('brazier', p.x, p.z); glow(p.x, p.z, 1.6, [1, 0.76, 0.34], 1.3, 1); } else add('statue', p.x, p.z, p.yaw); }); if (o.R > 5.5) ring(o.x, o.z, o.R * 0.5, o.R * 0.5, 4, o.turn, (x, z) => { if (room(x, z) && !door(x, z, 1.7)) pillar(x, z); }); }
    else { round_(5, 1.2, 0.55, p => rand() < 0.55 ? add('heap', p.x, p.z, rand() * 6, 0.9) : add('candles', p.x, p.z)); if (i) glow(o.x, o.z, 2, WARM, 0.8); }
    // a torch in each: where nothing stands before it
    for (let k = 0, n = 0; k < 24 && n < (i < 2 || o.R > 6.6 ? 2 : 1); k++) { const a = o.turn + k * 2.4, p = L.against(o.x + Math.cos(a) * o.R * 0.75, o.z + Math.sin(a) * o.R * 0.75, 0.02); if (door(p.x, p.z, 2.4) || used.some(u => Math.hypot(u[0] - p.x, u[1] - p.z) < u[2] + 0.6)) continue; L.torch(p.x, p.z); used.push([p.x, p.z, 4]); n++; }
  });
  for (const t of l.tunnels) {
    const n = t.P.length, a = t.ends[0] + 1, b = n - 1 - t.ends[1] - 1; let s = rand() < 0.5 ? 1 : -1;
    for (let i = Math.round(a + 1); i < b; i += 3) L.arch(t, i);
    for (let i = Math.round(a + 2.5); i < b - 1; i += 10) { const p = t.P[i], q = t.P[i + 1], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; L.torch(p[0] - (q[1] - p[1]) / d * s * 1.4, p[1] + (q[0] - p[0]) / d * s * 1.4); s = -s; }
  }
}
// rocks fallen from the roof: against the walls, and a few in the open
export function dropRocks(w, F, rand, block, { zone, box, decks = [], tries = 5000, most = 110, looks = ['cave', 'rock'] }) {
  const mine = w.props.filter(o => o.zone === zone), rocks = [];
  for (let i = 0; i < tries && rocks.length < most; i++) {
    const x = box[0] + rand() * (box[2] - box[0]), z = box[1] + rand() * (box[3] - box[1]), q = F.rim(x, z); if (q < 0.2 || q > 3.4 || q > 1.3 && rand() < 0.8) continue; const part = F.part(x, z); if (part.zone !== zone || !looks.includes(part.look)) continue;
    const r = 0.25 + rand() * rand() * 0.75; if (F.water(x, z) > F.ground(x, z) + 0.4 || rocks.some(o => Math.hypot(o.x - x, o.z - z) < o.r + r + 0.4) || mine.some(o => Math.hypot(o.x - x, o.z - z) < r + 0.8) || decks.some(k => k.d(x, z, {}) > -0.8 - r)) continue;
    // (never a gap too narrow to pass: half in the wall with room before it, or well out in the open)
    if (q > r * 0.7 && q < r + 1.4) continue;
    if (q < r + 1.4) { const [nx, nz] = F.away(x, z); if ([1, 1.7, 2.4].some(d => F.rim(x + nx * (r + d), z + nz * (r + d)) < Math.min(1, d * 0.6))) continue; }
    const of = { x, z, r, turn: rand() * 6.28, zone }; rocks.push(of); if (r > 0.38) block({ x, z, r: r * 0.92, y0: F.ground(x, z) - 0.3, y1: F.ground(x, z) + r * 1.05, of });
  }
  w.rocks.push(...rocks);
}
// ------------------------------------------------------------------ the net for finding a way: a point every metre
export function settle(w, S, solids, rand, start) {
  const { W, H } = S;
  const tilt = (x, z) => Math.hypot(S.ground(x + 0.3, z) - S.ground(x - 0.3, z), S.ground(x, z + 0.3) - S.ground(x, z - 0.3)) / 0.6;
  const g = Array.from({ length: H }, () => new Array(W).fill('#')), shut = new Uint8Array(W * H).fill(15), dist = new Float32Array(W * H), DIR = [[0, -1, 1], [0, 1, 2], [1, 0, 4], [-1, 0, 8]], can = (c, r) => '.wey'.includes(g[r]?.[c] ?? '#');
  const bare = (x, z, m) => S.rim(x, z) >= m && !(S.hot && S.lava(x, z)) && tilt(x, z) < STEEP * 0.75, open = (x, z, m) => bare(x, z, m) && !(solids[Math.floor(x) + ',' + Math.floor(z)] || []).some(s => Math.hypot(x - s.x, z - s.z) < s.r + 0.38);
  const net = (c0, r0, c1, r1) => {
    c0 = Math.max(0, c0); r0 = Math.max(0, r0); c1 = Math.min(W - 1, c1); r1 = Math.min(H - 1, r1);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const x = c + 0.5, z = r + 0.5; g[r][c] = S.wall(x, z) <= 0 ? '#' : S.rim(x, z) <= 0 ? '~' : !open(x, z, ROOM) ? ',' : S.sky(x, z) > 0 ? (S.zone(x, z) === 1 ? 'y' : 'e') : S.water(x, z) > S.ground(x, z) + 0.08 ? 'w' : '.'; }
    for (let r = Math.max(0, r0 - 1); r <= Math.min(H - 1, r1 + 1); r++) for (let c = Math.max(0, c0 - 1); c <= Math.min(W - 1, c1 + 1); c++) {
      let b = 15; if (can(c, r)) for (const [dc, dr, bit] of DIR) {
        if (!can(c + dc, r + dr)) continue; let ok = open(c + 0.5 + dc / 2, r + 0.5 + dr / 2, 0.3), h = S.ground(c + 0.5, r + 0.5);
        for (let i = 1; i <= 4 && ok; i++) { const q = S.ground(c + 0.5 + dc * i / 4, r + 0.5 + dr * i / 4); if (Math.abs(q - h) > STEEP / 4) ok = false; h = q; }
        if (ok) b &= ~bit;
      }
      shut[r * W + c] = b;
    }
  };
  net(0, 0, W - 1, H - 1);
  // how far everything is from the gate. Whatever stands between that and a place nobody could get to goes; what still cannot
  // be walked to is no place for anybody
  for (let k = 0; k < 12; k++) {
    dist.fill(Infinity); const todo = [start]; dist[start[1] * W + start[0]] = 0;
    for (let i = 0; i < todo.length; i++) { const [c, r] = todo[i], b = shut[r * W + c], d = dist[r * W + c] + 1; for (const [dc, dr, bit] of DIR) if (!(b & bit) && dist[(r + dr) * W + c + dc] === Infinity) { dist[(r + dr) * W + c + dc] = d; todo.push([c + dc, r + dr]); } }
    const bad = new Set(); for (const key in solids) for (const s of solids[key]) {
      if (!s.of || bad.has(s.of)) continue; let a = 0, b = 0; const m = s.r + 1.5; for (let r = Math.floor(s.z - m); r <= s.z + m; r++) for (let c = Math.floor(s.x - m); c <= s.x + m; c++) if (can(c, r)) { if (dist[r * W + c] < Infinity) a = 1; else b = 1; }
      if (a && b) bad.add(s.of);
    }
    if (!bad.size) break;
    for (const l of [w.props, w.rocks, w.graves, w.trees, w.pillars]) for (let i = l.length - 1; i >= 0; i--) if (bad.has(l[i])) l.splice(i, 1);
    for (const o of bad) { for (let r = Math.floor(o.z) - 3; r <= o.z + 3; r++) for (let c = Math.floor(o.x) - 3; c <= o.x + 3; c++) { const l = solids[c + ',' + r]; if (l) solids[c + ',' + r] = l.filter(s => s.of !== o); } net(Math.floor(o.x) - 4, Math.floor(o.z) - 4, Math.floor(o.x) + 4, Math.floor(o.z) + 4); }
  }
  const zone = new Uint8Array(W * H), cells = Array.from({ length: 10 }, () => []);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const z = zone[r * W + c] = S.zone(c + 0.5, r + 0.5); if (!can(c, r)) continue; if (dist[r * W + c] === Infinity) g[r][c] = ','; else cells[z].push({ c, r, ch: g[r][c], d: dist[r * W + c] }); }
  const near = (x, z) => { let b = null, bd = 1e9; for (let r = Math.floor(z) - 5; r <= z + 5; r++) for (let c = Math.floor(x) - 5; c <= x + 5; c++) if (can(c, r)) { const d = Math.hypot(c + 0.5 - x, r + 0.5 - z); if (d < bd) { bd = d; b = { c, r }; } } return b; };
  const lay = (x, z, kind, depth, items = kind, zone_) => { const k = open(x, z, 0.35) && can(Math.floor(x), Math.floor(z)) ? { c: Math.floor(x), r: Math.floor(z), x, z } : near(x, z); if (!k) return null; return { c: k.c, r: k.r, dx: (k.x ?? k.c + 0.5) - k.c - 0.5, dz: (k.z ?? k.r + 0.5) - k.r - 0.5, yaw: rand() * 6.28, kind, items: rollLoot(rand, depth, items), zone: zone_ }; };
  const at = { zone, cells, near, lay, rand, dist: (x, z) => { const q = near(x, z); return q ? dist[q.r * W + q.c] : 0; } };
  // is there anywhere to stand near the middle of this room, that can be walked to?
  const reach = o => { for (let r = Math.floor(o.z - o.R * 0.7); r <= o.z + o.R * 0.7; r++) for (let c = Math.floor(o.x - o.R * 0.7); c <= o.x + o.R * 0.7; c++) if (can(c, r) && dist[r * W + c] < Infinity) return true; return false; };
  w.renet = (c0, r0, c1, r1) => { net(c0, r0, c1, r1); return g; }; w.far = at.dist;       // (secrets.js)
  return { g, shut, zone, at, reach };
}
// the floors and the stairs between, as the rest of the game knows them. shafts: [top, bottom, the two ends (x, z)] of every stair
export function stretch(w, S, rand, floors, shafts) {
  const { W, H } = S, spots = (x, z, a, n = 8, r = 2.2) => Array.from({ length: n }, (_, i) => ({ x: x + (i ? Math.cos(a + i * 0.9) * r * (i % 2 ? 1 : 0.6) : 0), z: z + (i ? Math.sin(a + i * 0.9) * r * (i % 2 ? 1 : 0.6) : 0) }));
  const zones = [null], parts = floors.map((f, i) => { const z = i * 2 + 1; return { ...f, f: { yaw: f.yaw }, zone: z, W, H, oc: 0, or: 0, start: { c: Math.floor(f.start[0]), r: Math.floor(f.start[1]) }, spots: f.spots || spots(f.start[0], f.start[1], f.yaw), monsters: f.monsters.filter(m => m && m.c !== undefined).map((m, j) => ({ armored: false, yaw: rand() * 6.28, ...m, id: z * 1000 + j + 1 })), loot: f.loot.filter(Boolean) }; });
  parts.forEach((p, i) => { zones[p.zone] = p; if (i) { const [top, bottom, ...ends] = shafts[i - 1]; p.shaft = { top, bottom }; zones[i * 2] = { link: true, from: parts[i - 1], to: p, zone: i * 2, ends }; } });
  w.parts = parts; w.zones = zones; w.start = parts[0].start; w.yaw = floors[0].yaw;
}
// (depth: as floors.js counts it, one behind the floor's number)
// (less: danger already there, in the water)
export function lowFolk({ cells, rand, near, lay, dist }, l, depth, less = 0) {
  const all = cells[l.zone], E = l.rooms[0], d0 = dist(E.x, E.z), g = all.filter(q => q.d - d0 > 9), ri = (a, b) => a + Math.floor(rand() * (b - a + 1)), monsters = [], used = [], camps = [];
  const floor = depth + 1, total = dangerOf(floor) - less, odds_ = armour(floor); let danger = 0;       // (depth: as the loot counts it, one behind the floor's number)
  const far = (q, l_, m) => l_.every(u => Math.hypot(u.c - q.c, u.r - q.r) >= m), hold = (q, kind) => { used.push(q); monsters.push({ c: q.c, r: q.r, kind, armored: ARMOURABLE.has(kind) && rand() < odds_ }); danger += threat(kind, monsters[monsters.length - 1].armored, floor); };
  let necros = 0;
  for (let k = 0, men = rand() < 0.5; k < 600 && danger < total * 0.45; k++) {
    const q = g[ri(0, g.length - 1)]; if (!q) break; if (q.ch !== '.' || q.d - d0 < 24 || !far(q, camps, k > 300 ? 15 : 24)) continue;
    const who = band(rand, floor, men, men && mage(rand, floor)), spots = all.filter(p => p.ch === '.' && Math.hypot(p.c - q.c, p.r - q.r) < 5 && Math.abs(p.d - q.d) < 8).sort((a, b) => Math.hypot(a.c - q.c, a.r - q.r) - Math.hypot(b.c - q.c, b.r - q.r)), at = [];
    for (const p of spots) if (at.length < who.length && far(p, at, 2) && far(p, used, 2)) at.push(p); if (at.length < who.length) continue;
    who.forEach((kind, i) => hold(at[i], kind)); camps.push(q); men = !men;
  }
  const odds = Object.entries(kinds(floor, l.cave)), sum = odds.reduce((a, [, v]) => a + v, 0);
  for (let k = 0; k < 2000 && danger < total; k++) { const q = g[ri(0, g.length - 1)]; if (!q) break; if (q.d - d0 < 15 || q.ch !== '.' || !far(q, used, 3)) continue; let r = rand() * sum; const kind = odds.find(([, v]) => (r -= v) <= 0)?.[0] || 'skeleton'; if (kind === 'necro' && ++necros > 2) continue; hold(q, kind); }
  // chests in the rooms (always one by the way on), urns along the tunnels, the remains of those who came before
  const loot = []; l.rooms.forEach((o, i) => { if (i !== 1 && (!i || rand() > 0.6)) return; for (let k = 0; k < 40; k++) { const a = rand() * 6.28, r = o.R * (0.3 + rand() * 0.5), x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r, p = lay(x, z, 'chest', depth); if (p && Math.hypot(p.c + 0.5 - x, p.r + 0.5 - z) < 1.6) { loot.push(p); break; } } });
  const some = (kind, n, min) => { for (let k = 0; k < 400 && n; k++) { const q = all[ri(0, all.length - 1)]; if (!q) break; if (q.ch !== '.' || q.d - d0 < min || !far(q, loot, 3)) continue; loot.push(lay(q.c + 0.3 + rand() * 0.4, q.r + 0.3 + rand() * 0.4, kind, depth)); n--; } };
  some('urn', Math.round(all.length / 330), 6); some('remains', 3, 20);
  loot.forEach(q => { if (q) q.zone = l.zone; }); return { monsters, loot };
}
// the wall along the open side of a stair that winds down a shaft (P: the stair; head: where the wall begins, from its first point)
export function shaftRail(w, block, P, sh, head, zone, look) {
  const rail = [];
  for (const p of P) { const dx = sh.x - p[0], dz = sh.z - p[1], d = Math.hypot(dx, dz), k = p[2] - 0.12; if (d > 6.6 || p[3] < sh.low + 0.9) continue; rail.push([p[0] + dx / d * k, p[1] + dz / d * k, p[3]]); }
  const a = rail[0]; rail.unshift([a[0] + head[0], a[1] + head[1], a[2]]);          // (round the head of the stair)
  for (let i = 0; i + 1 < rail.length; i++) { const p = rail[i], q = rail[i + 1], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.2); for (let j = 0; j < n; j++) { const t = j / n, y = mix(p[2], q[2], t); block({ x: mix(p[0], q[0], t), z: mix(p[1], q[1], t), r: 0.17, y0: y - 0.6, y1: y + 0.95 }); } }
  w.walls.push({ pts: rail, zone, look });
}
// No piece of wall (freemesh.js: TILE) may be reached by more lights than it can show, or the next one shows others and an edge of
// light runs down the wall between them. The big lights first, then fires, rooms, torches; what finds no place shrinks, or goes.
export function budget(w, S, most, TILE = 17) {
  const tiles = new Map(); for (let z = 0.5; z < S.H; z++) for (let x = 0.5; x < S.W; x++) if (S.wall(x, z) > -0.6) { const k = S.zone(x, z) + '|' + Math.floor(x / TILE) + ',' + Math.floor(z / TILE); let t = tiles.get(k); if (!t) tiles.set(k, t = { zone: S.zone(x, z), n: 0, p: [], x0: x, x1: x, z0: z, z1: z }); t.p.push(x, z); t.x0 = Math.min(t.x0, x); t.x1 = Math.max(t.x1, x); t.z0 = Math.min(t.z0, z); t.z1 = Math.max(t.z1, z); }
  const all = [...tiles.values()], near = (t, l, r) => { if (Math.abs(t.zone - l.zone) > 1 || l.x < t.x0 - r || l.x > t.x1 + r || l.z < t.z0 - r || l.z > t.z1 + r) return false; for (let i = 0; i < t.p.length; i += 2) if (Math.hypot(t.p[i] - l.x, t.p[i + 1] - l.z) < r + 0.5) return true; return false; };
  const fits = (l, r) => { const on = all.filter(t => near(t, l, r)); if (on.some(t => t.n >= most)) return false; for (const t of on) t.n++; return true; };
  const rank = g => g.range >= 24 ? 0 : g.flicker ? 1 : 2, glows = w.glows.map((g, i) => [g, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(e => e[0]);
  const stay = new Set(glows.filter(g => { const r = g.range || 12; for (const k of [1, 0.8, 0.65, 0.5]) if (fits(g, r * k)) { g.range = r * k; g.k *= 1 + (1 - k) * 0.4; return true; } return false; }));
  w.glows = w.glows.filter(g => stay.has(g)); w.torches = [...w.torches.filter(t => t.zone % 2 === 0), ...w.torches.filter(t => t.zone % 2)].filter(t => fits(t, 11));
  return Math.max(...all.map(t => t.n));
}
