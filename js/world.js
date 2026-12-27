// The joined-up world. The floors of an expedition used to be separate maps, swapped at the stairs; here a whole
// stretch of them, from the graveyard (or the last great foe) down to the next Gilded Hall, is laid out as one map:
// side by side, each deeper than the last, with real stairwells between that you walk down, and back up. main.js
// wakes a floor (its walls, the dead, the chests) as you come down the stairs to it and puts it to sleep when
// everyone has left. No Babylon here (tested in node).
import { CELL, parseMap, heightAt, shutEdges, flowField, isWalkable } from './map.js';
import { makeFloor, isBossFloor, BOSS_EVERY, FLOOR_NAMES } from './floors.js';
import { solidsOf, PROP } from './rooms.js';

export const stretchOf = depth => depth < 1 ? 0 : Math.floor((depth - 1) / BOSS_EVERY) * BOSS_EVERY + 1;   // the first floor of its stretch
const SHAFT = 5, GAP = SHAFT + 3, DROP = 1.5;      // the stairwell: 5 x 5 cells, 1.5 m down for each cell of stairs
// round the shaft: from the way in (west side) south, east along the far wall and north to the way out (east side)
const RING = [[0, 1], [0, 2, 's'], [0, 3, 's'], [0, 4], [1, 4, 'e'], [2, 4, 'e'], [3, 4, 'e'], [4, 4], [4, 3, 'n'], [4, 2, 'n'], [4, 1]];
const BASE = { '.': 0, l: -1.6, d: -4, j: 0, y: 0 };

// first: the floor it starts with. alone: that floor by itself (the boss rush, a deathmatch)
export function makeWorld(seed, first, alone = false) {
  const last = alone ? first : first + BOSS_EVERY - 1, parts = [];
  for (let d = first; d <= last; d++) parts.push({ f: makeFloor(seed, d, { west: d > first, east: d < last }), depth: d });
  // where each goes: every way in on the same row as the way out before it, each lower than the last
  let c = 0;
  parts.forEach((p, i) => {
    const { f } = p; p.W = f.rows[0].length; p.H = f.rows.length;
    if (!i) { p.oc = 0; p.or = 0; p.lift = 0; }
    else {
      const q = parts[i - 1], y = q.exitRow;      // the row the stairwell is entered on
      p.oc = c + GAP; p.or = y - f.inAt.r; p.lift = q.outH - DROP * 7 - BASE[f.inAt.ch];
      p.shaft = { c: c + 1, r: y - 1, top: q.outH, bottom: q.outH - DROP * 7 };
    }
    c = p.oc + p.W;
    if (f.outAt) {
      p.outH = p.lift + BASE[f.outAt.ch] - (f.outAt.down ? 3 : 0);
      p.exitRow = p.or + f.outAt.r - (f.outAt.down ? 2 : 0);
    }
  });
  const top = Math.min(...parts.map(p => Math.min(p.or, p.shaft ? p.shaft.r : 0))) - 2;
  const W = c, H = Math.max(...parts.map(p => Math.max(p.or + p.H, p.shaft ? p.shaft.r + SHAFT : 0))) - top + 2;
  const g = Array.from({ length: H }, () => new Array(W).fill('#')), n = W * H;
  const lift = new Float32Array(n), roof = new Float32Array(n).fill(NaN), zone = new Uint8Array(n), look = new Array(n).fill(null), ramps = {}, props = [], glows = [], rails = [];
  const set = (c, r, ch, z, up = 0, l = null, top = NaN) => { const k = r * W + c; g[r][c] = ch; zone[k] = z; lift[k] = up; look[k] = l; roof[k] = top; };
  const names = [null];
  parts.forEach((p, i) => {
    const { f } = p, z = i * 2 + 1, B = f.bits || {}; p.or -= top; p.zone = z; names[z] = p;
    for (let r = 0; r < p.H; r++) for (let c = 0; c < p.W; c++) {
      const ch = f.rows[r][c], k = (r + p.or) * W + c + p.oc, key = `${c},${r}`;
      g[r + p.or][c + p.oc] = ch; if ('#NTDU'.includes(ch)) continue;
      const up = p.lift + (B.lift?.[key] || 0); zone[k] = z; lift[k] = up; look[k] = B.look?.[key] || f.look || null;
      if (B.roof?.[key]) roof[k] = p.lift + BASE[f.F || '.'] + B.roof[key];
    }
    for (const q of B.props || []) props.push({ ...q, x: q.x + p.oc * CELL, z: q.z + p.or * CELL, zone: z });
    for (const q of B.glows || []) glows.push({ ...q, x: q.x + p.oc * CELL, z: q.z + p.or * CELL, zone: z });
    // open air beyond the mountain ledge goes on: nothing may stand in the view
    if (f.rows.some(r => r.includes('~'))) for (let r = p.or + p.H; r < H; r++) for (let c = p.oc; c < p.oc + p.W; c++) { g[r][c] = '~'; zone[r * W + c] = z; }
  });
  // the stairwells
  parts.forEach((p, i) => {
    if (!i) return;
    const q = parts[i - 1], z = i * 2, s = p.shaft; s.r -= top; q.exitRow -= top; names[z] = { link: true, from: q, to: p, zone: z };
    const row = q.exitRow, h = s.top, low = s.bottom, high = h + 4.2, L = ['ashlar', 'cobble', 'mossy', 'ashlar'][(p.depth - 2) % 4];
    if (q.f.outAt.down) {
      // out of the mausoleum: a stair straight down under the yard's wall, then east under the ground
      const c = q.oc + q.f.outAt.c, r = q.or + q.f.outAt.r;
      for (let k = 0; k < 2; k++) { set(c, r - k, 'v', k ? z : q.zone, 0, L); ramps[`${c},${r - k}`] = { d: 'n', top: h + 3 - k * 1.5, bottom: h + 1.5 - k * 1.5, tall: 2.9 }; }
      for (let x = c; x < s.c; x++) set(x, row, '.', z, h, L);
      g[row - 1][c + 4] = 'T';
    } else for (let x = q.oc + q.W; x < s.c; x++) set(x, row, '.', z, h, L);
    // the well itself: open from its floor to its roof, stairs round the walls
    for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) set(s.c + x, s.r + y, '.', z, low, L, high);
    for (const [x, y, d] of RING) set(s.c + x, s.r + y, d ? 'v' : '.', z, 0, L, high);
    let y = h;
    for (const [x, yy, d] of RING) {
      const c = s.c + x, r = s.r + yy, k = r * W + c;
      if (d) { ramps[`${c},${r}`] = { d, top: y, bottom: y - DROP }; y -= DROP; } else lift[k] = y;
      // a railing on the side of the drop
      const [ix, iy] = x === 0 && yy < 4 ? [1, 0] : x === 4 && yy < 4 ? [-1, 0] : yy === 4 && x > 0 && x < 4 ? [0, -1] : [0, 0];
      if ((ix || iy) && (d ? y + DROP : y) - low > 1) rails.push({ c, r, ix, iy, zone: z });
    }
    // (corners of the ring look onto the drop across nothing: the inner square is 3 x 3)
    for (let x = s.c + SHAFT; x < p.oc; x++) set(x, p.or + p.f.inAt.r, '.', z, low, L);
    g[s.r + 2][s.c - 1] = 'T'; g[s.r + SHAFT][s.c + 2] = 'T'; g[s.r + 3][s.c + SHAFT] = 'T';
    const cx = (s.c + 2.5) * CELL, cz = (s.r + 2.5) * CELL;
    if (i % 2) { g[s.r + 2][s.c + 2] = 'O'; lift[(s.r + 2) * W + s.c + 2] = low + 1.6; }       // a column all the way up
    else { props.push({ t: 'brazier', x: cx, z: cz, yaw: 0, s: 1, zone: z }); glows.push({ x: cx, z: cz, y: 1.6, color: [1, 0.55, 0.22], k: 1.1, zone: z, flicker: 1 }); }
  });
  const rows = g.map(r => r.join(''));
  const extra = { lift, roof, look, zone, ramps, solids: {} };
  const level = parseMap(rows, extra);
  solidsOf(props, (x, z) => heightAt(level, x, z), extra.solids);
  const drop = p => { for (const k in extra.solids) { extra.solids[k] = extra.solids[k].filter(s => s.p !== p); if (!extra.solids[k].length) delete extra.solids[k]; } };
  for (const b of rails) {
    // solid along the inner edge of its cell, following the stair down
    const x0 = b.c * CELL, z0 = b.r * CELL, e = 0.1, m = b.ix > 0 ? { x0: x0 + CELL - e, x1: x0 + CELL } : b.ix < 0 ? { x0, x1: x0 + e } : null, rp = ramps[`${b.c},${b.r}`], h0 = rp ? rp.bottom : lift[b.r * W + b.c], h1 = rp ? rp.top : h0;
    const s = m ? { ...m, z0, z1: z0 + CELL } : { x0, x1: x0 + CELL, z0, z1: z0 + e }; b.h0 = h0; b.h1 = h1; s.y0 = h0 - 0.2; s.y1 = h1 + 0.95;
    (extra.solids[`${b.c},${b.r}`] ||= []).push(s);
    (extra.solids[`${b.c + b.ix},${b.r + b.iy}`] ||= []).push(s);
  }
  // nothing may cut a part of the map off: whatever stands in the only way in goes
  for (let k = 0; k < 30; k++) {
    extra.shut = level.shut = shutEdges(level);
    const st = parts[0].f.start, home = flowField(level, st.c + parts[0].oc, st.r + parts[0].or, 1e9), bad = new Set();
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (zone[r * W + c] && isWalkable(level, c, r) && home[r][c] === Infinity && level.shut[r * W + c] !== 15) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) bad.add(`${c + x},${r + y}`);
    const n = props.length;
    for (let i = n - 1; i >= 0; i--) if (bad.has(`${Math.floor(props[i].x / CELL)},${Math.floor(props[i].z / CELL)}`) && PROP[props[i].t]) { const [p] = props.splice(i, 1); drop(p); }
    if (props.length === n) break;
  }
  // who and what is on each floor, with numbers every screen agrees on
  for (const p of parts) {
    const { f } = p, list = [];
    for (const k of level.skeletons) if (zone[k.r * W + k.c] === p.zone) list.push({ ...k });
    for (const k of f.spawns || []) list.push({ ...k, c: k.c + p.oc, r: k.r + p.or });
    p.monsters = list.map((k, i) => ({ ...k, id: p.zone * 1000 + i + 1 }));
    p.loot = f.loot.map(l => ({ ...l, c: l.c + p.oc, r: l.r + p.or, zone: p.zone }));
    p.start = { c: f.start.c + p.oc, r: f.start.r + p.or };
    p.name = f.name; p.theme = f.theme; p.surface = !!f.surface; p.arena = f.arena && { c: f.arena.c + p.oc, r: f.arena.r + p.or };
  }
  const p0 = parts[0], st = p0.f.start;
  return { first, last, rows, extra, parts, zones: names, props, glows, rails, start: { c: st.c + p0.oc, r: st.r + p0.or }, yaw: p0.f.yaw };
}
// the floor someone at (x, z) counts as being on: on the stairs, the one they are nearer to
export function partAt(world, level, x, z) {
  const c = Math.floor(x / CELL), r = Math.floor(z / CELL), q = world.zones[level.zone?.[r * level.W + c] || 0];
  if (!q) return null;
  if (!q.link) return q;
  return heightAt(level, x, z) < (q.to.shaft.top + q.to.shaft.bottom) / 2 ? q.to : q.from;
}
// the pieces that have to be awake while someone stands in zone z: its own, and both ends of a stairwell
export function awakeFor(world, z) {
  const q = world.zones[z]; if (!q) return [];
  if (q.link) return [q.from.zone, z, q.to.zone];
  return [z - 1, z, z + 1].filter(k => world.zones[k]);
}
