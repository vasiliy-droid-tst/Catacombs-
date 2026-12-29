// Catacombs test level. One character per 3 m cell.
//   #  wall            N  wall with a burial niche     T  wall with a torch
//   .  upper floor     P  player start                S  skeleton (upper)    B  bone pile (upper)
//   v  ramp down (heading south)
//   Z  zombie (upper)    G  goblin (upper)      H  goblin brute (upper)
//   l  crypt floor     s  skeleton (crypt)            b  bone pile (crypt)   z  zombie (crypt)
//   g  goblin (crypt)  h  goblin brute (crypt)
//   O  pillar (crypt)  X  sarcophagus (crypt)
// the deep cavern (reached by a second ramp down from the crypt), partly flooded:
//   d  deep floor      w  shallow water (knee deep)   W  deep water (waist deep)   o  pillar (deep)
//   1  skeleton (d)    2  zombie (d)     3  goblin (d)     4  brute (d)     5  zombie (w)    6  skeleton (w)
// stairways cut into the rock (walls you cannot walk into): D  the way down to the next floor  U  the way you came
// and a ledge on the mountain face, open to the sky:
//   e  ledge           8  goblin (e)     ~  open air beyond the edge (nobody walks there)
// the graveyard on the surface (floors.js), open to the sky at ground level:
//   y  grass           j  gravel path    Y  a sarcophagus in the open    q  a dead tree
export const MAP = [
  '####N#######T####N###',
  '#P................S.#',
  '#...#.#####.#####...#',
  '##.##.#...#.#...#.#.#',
  '#...#.#.S.T.N.B.#.#.#',
  '#.B.T.#...#.#...#.#G#',
  '#...#.##.##.##.##.#.#',
  '###.#...H.........#.#',
  '#...####.#N.##.####.#',
  '#.#.G..#.#...#.#..Z.#',
  '#.#.S..T.#.S.#.T..B.#',
  '#.#...G#.#...#.#....#',
  '#.####.#.##v##.#.####',
  '#..Z...N..#v#..N....#',
  '#####.#####v#####.###',
  '####llllzlllllllg####',
  '####lOlllXlXlllOl####',
  '###Tllslllhlllsll####',
  '####lOlllbllllbOl####',
  '####lgllllllzllll####',
  '####N####T##v##N#####',
  '###########Tv########',
  '############v########',
  '####T#ddddddddN######',
  '#dddddwwwwwwwdddddT##',
  '#d1dwwWWWWWWwwdd2d###',
  '#ddwwWW5WWW6Wwwdddd##',
  '#3ddwwWWWWWWwwdod4dD#',
  '#ddddwwwwwwwwddddd###',
  '##N####dd2dd####N####',
  '########Tdd##########',
  '######eeeeeeee#######',
  '#####eeee8eeeee######',
  '####~~~~~~~~~~~~~####',
  '~~~~~~~~~~~~~~~~~~~~~',
];

export let CELL = 3;          // metres per cell (1 in a level without squares: free.js)
export const setCell = v => { CELL = v; };
export const CEIL = 3.0;      // ceiling height (same everywhere, so the crypt is taller)
export const LOW = -1.6;      // crypt floor height
export const DEEP = -4.0;     // deep cavern floor (and the mountain ledge)
export const DEEP_CEIL = 0.0; // the cavern's roof
export const WATER = -4.05;   // the flood's surface, just below the dry cavern floor
export const SKY = 12;        // how high the cliff faces round the open ledge rise
const FLOOR = { w: -4.5, W: -5.0, '5': -4.5, '6': -4.5, '~': -60 };   // water floors, and the drop beyond the edge
export const STEP = 0.55;     // highest edge a walker can step up
// sarcophagus: half-size of the stone box, its height, and the top of its lid (you can climb onto it)
export const TOMB = { hx: 0.6, hz: 1.2, h: 1.0, top: 1.14 };

const WALLS = new Set(['#', 'N', 'T', 'D', 'U']);
const LOWER = new Set(['l', 's', 'b', 'O', 'X', 'z', 'g', 'h']);
const DEEPER = new Set(['d', 'o', '1', '2', '3', '4', 'e', '8']);
export const isWater = ch => ch === 'w' || ch === 'W' || ch === '5' || ch === '6';
export const isLedge = ch => ch === 'e' || ch === '8';
export const isVoid = ch => ch === '~';
// out under the sky at ground level (the graveyard): no roof, and the walls round it are only so high
const OPEN = new Set(['y', 'j', 'Y', 'q']);
export const isOpen = ch => OPEN.has(ch);
export const TREE_R = 0.28;                    // a dead tree's trunk
export const YARD_WALL = 2.4, HOUSE_WALL = 3.7;   // the graveyard wall, and a building's walls seen from outside
// floor height of a cell type
const baseH = ch => FLOOR[ch] ?? (LOWER.has(ch) ? LOW : DEEPER.has(ch) ? DEEP : 0);
const SPAWNS = { S: 'skeleton', s: 'skeleton', '1': 'skeleton', '6': 'skeleton', Z: 'zombie', z: 'zombie', '2': 'zombie', '5': 'zombie',
  G: 'goblin', g: 'goblin', '3': 'goblin', '8': 'goblin', H: 'brute', h: 'brute', '4': 'brute' };

// extra: what the joined-up world (world.js) knows about each cell besides its character (arrays of W x H cells):
//   lift  metres added to the cell's height     roof  its ceiling's height (NaN: the usual one)
//   look  what it is made of (level.js)         zone  which piece of the world it belongs to, from 1
//   ramps { 'c,r': { d, top, bottom } } slopes, d the way down     solids { 'c,r': [things to bump into] }
export function parseMap(rows = MAP, extra = {}) {
  const H = rows.length, W = rows[0].length;
  const lift = extra.lift || null, at = (c, r) => lift && r >= 0 && c >= 0 && r < H && c < W ? lift[r * W + c] : 0;
  const grid = rows.map(r => r.split(''));
  const level = { W, H, grid, start: null, skeletons: [], torches: [], niches: [], bones: [], pillars: [], tombs: [], ramps: {}, stairs: [], trees: [], surface: false,
    lift, roof: extra.roof || null, look: extra.look || null, zone: extra.zone || null, solids: extra.solids || null, shut: extra.shut || null, free: extra.free || null };
  for (let r = 0; r < H; r++) {
    if (rows[r].length !== W) throw new Error(`map row ${r} has ${rows[r].length} cells, expected ${W}`);
    for (let c = 0; c < W; c++) {
      const ch = grid[r][c];
      if (ch === 'P') level.start = { c, r };
      if (SPAWNS[ch]) level.skeletons.push({ c, r, kind: SPAWNS[ch] });
      if (ch === 'T') level.torches.push({ c, r });
      if (ch === 'N') level.niches.push({ c, r });
      if (ch === 'B' || ch === 'b') level.bones.push({ c, r });
      if (ch === 'O' || ch === 'o') level.pillars.push({ c, r });
      if (ch === 'X' || ch === 'Y') level.tombs.push({ c, r });
      if (ch === 'q') level.trees.push({ c, r });
      if (OPEN.has(ch)) level.surface = true;
      if (ch === 'D' || ch === 'U') level.stairs.push({ c, r, down: ch === 'D' });
    }
  }
  // ramps: each vertical run of 'v' slopes from the floor north of it to the floor south of it
  for (let c = 0; c < W; c++) {
    let r = 0;
    while (r < H) {
      if (grid[r][c] !== 'v' || extra.ramps?.[`${c},${r}`]) { r++; continue; }
      let r1 = r; while (r1 + 1 < H && grid[r1 + 1][c] === 'v' && !extra.ramps?.[`${c},${r1 + 1}`]) r1++;
      const n = r1 - r + 1, top = baseH(charAt(level, c, r - 1)) + at(c, r - 1), bottom = baseH(charAt(level, c, r1 + 1)) + at(c, r1 + 1);
      for (let k = 0; k < n; k++) level.ramps[`${c},${r + k}`] = { d: 's', top: top + (bottom - top) * k / n, bottom: top + (bottom - top) * (k + 1) / n };
      r = r1 + 1;
    }
  }
  Object.assign(level.ramps, extra.ramps);
  if (extra.stairs) level.stairs = extra.stairs;
  return level;
}

export function charAt(level, c, r) {
  if (r < 0 || c < 0 || r >= level.H || c >= level.W) return '#';
  return level.grid[r][c];
}
// how far a cell of the joined-up world lies above or below the height its character stands for
export const liftAt = (level, c, r) => level.lift && r >= 0 && c >= 0 && r < level.H && c < level.W ? level.lift[r * level.W + c] : 0;
const cellH = (level, c, r) => baseH(charAt(level, c, r)) + liftAt(level, c, r);
// which piece of the world a cell belongs to (0: solid rock)
export const zoneAt = (level, c, r) => level.zone && r >= 0 && c >= 0 && r < level.H && c < level.W ? level.zone[r * level.W + c] : 0;
// height on a slope at (fx, fz), fractions of the cell from its west and north edges
export const slopeH = (rp, fx, fz) => { const t = rp.d === 'n' ? 1 - fz : rp.d === 'e' ? fx : rp.d === 'w' ? 1 - fx : fz; return rp.top + (rp.bottom - rp.top) * Math.min(1, Math.max(0, t)); };
// the flood's surface over a cell
export const waterAt = (level, c, r) => level.free ? level.free.water((c + 0.5) * CELL, (r + 0.5) * CELL) : WATER + liftAt(level, c, r);
export const isWall = (level, c, r) => WALLS.has(charAt(level, c, r));
// walkable for navigation (pillars and tombs block a whole cell for the AI)
export const isWalkable = (level, c, r) => { const ch = charAt(level, c, r); return !WALLS.has(ch) && ch !== 'O' && ch !== 'o' && ch !== 'X' && ch !== 'Y' && ch !== 'q' && ch !== '~' && ch !== ','; };
// is this very point inside a wall?
export const wallAt = (level, x, z) => level.free ? level.free.wall(x, z) <= 0 : isWall(level, Math.floor(x / CELL), Math.floor(z / CELL));

// floor height at world position (x, z)
export function heightAt(level, x, z) {
  if (level.free) return level.free.floor(x, z);
  const c = Math.floor(x / CELL), r = Math.floor(z / CELL);
  const ch = charAt(level, c, r);
  if (ch === 'v') {
    return slopeH(level.ramps[`${c},${r}`], x / CELL - c, z / CELL - r);
  }
  if (ch === 'X' || ch === 'Y') {          // standing on a sarcophagus lid
    const px = (c + 0.5) * CELL, pz = (r + 0.5) * CELL;
    if (Math.abs(x - px) <= TOMB.hx + 0.06 && Math.abs(z - pz) <= TOMB.hz + 0.06) return cellH(level, c, r) + TOMB.top;
  }
  return cellH(level, c, r);
}
// how deep the water is where you stand (0 when dry)
export function waterDepth(level, x, z) {
  if (level.free) return Math.max(0, level.free.water(x, z) - level.free.ground(x, z));
  const ch = charAt(level, Math.floor(x / CELL), Math.floor(z / CELL));
  return isWater(ch) ? WATER - baseH(ch) : 0;     // (both rise and fall together with the cell)
}
// height of a cell's ceiling at one of its corners, given the floor there: the upper halls and the crypt share one
// roof, the cavern has its own lower one, a ramp down to it slopes its roof with the floor, the ledge has only sky
export function ceilAt(level, c, r, floorH) {
  if (level.free) { const x = (c + 0.5) * CELL, z = (r + 0.5) * CELL; return level.free.sky(x, z) > 0 ? level.free.ground(x, z) + SKY : level.free.roof(x, z); }
  const ch = charAt(level, c, r), up = liftAt(level, c, r);
  if (isLedge(ch) || OPEN.has(ch)) return SKY + up;
  const own = level.roof ? level.roof[r * level.W + c] : NaN;
  if (own === own && own !== undefined) return own;
  if (ch === 'v') return level.lift && level.ramps[`${c},${r}`].tall ? floorH + level.ramps[`${c},${r}`].tall : floorH - up >= LOW - 0.01 ? CEIL + up : Math.min(CEIL + up, floorH + 4);
  return (baseH(ch) < LOW - 0.01 ? DEEP_CEIL : CEIL) + up;
}
// height of a cell's floor along one of its edges (dir: 'n','s','e','w'); used for risers and navigation
export function edgeHeight(level, c, r, dir) {
  if (level.free) return level.free.ground((c + 0.5) * CELL, (r + 0.5) * CELL);
  const ch = charAt(level, c, r);
  if (ch === 'v') {
    return slopeH(level.ramps[`${c},${r}`], dir === 'w' ? 0 : dir === 'e' ? 1 : 0.5, dir === 'n' ? 0 : dir === 's' ? 1 : 0.5);
  }
  return cellH(level, c, r);
}

export const cellCenter = (c, r) => ({ x: (c + 0.5) * CELL, z: (r + 0.5) * CELL });
export const cellOf = (x, z) => ({ c: Math.floor(x / CELL), r: Math.floor(z / CELL) });

const DIRS = [
  { dc: 0, dr: -1, out: 'n', back: 's' },
  { dc: 0, dr: 1, out: 's', back: 'n' },
  { dc: 1, dr: 0, out: 'e', back: 'w' },
  { dc: -1, dr: 0, out: 'w', back: 'e' },
];
export { DIRS };

// can a walker go from cell a to neighbouring cell b? (dropping down is fine, unless it's a long fall; climbing only a step)
const FALL = 2.6;
// furniture in the way: which cells cannot be walked straight into from which (a bit for each side). Worked out once,
// so that whoever follows the flow goes round a bookcase and not into it
const BIT = { n: 1, s: 2, e: 4, w: 8 };
export function shutEdges(level, R = 0.36) {
  const shut = new Uint8Array(level.W * level.H), near = new Set();
  for (const k in level.solids) { const [c, r] = k.split(',').map(Number); near.add(k); for (const d of DIRS) near.add(`${c + d.dc},${r + d.dr}`); }
  for (const k of near) {
    const [c, r] = k.split(',').map(Number); if (isWall(level, c, r)) continue;
    const list = []; for (let y = r - 1; y <= r + 1; y++) for (let x = c - 1; x <= c + 1; x++) list.push(...(level.solids[`${x},${y}`] || []));
    for (const d of DIRS) for (let i = 0; i <= 12; i++) {
      const x = (c + 0.5 + d.dc * i / 12) * CELL, z = (r + 0.5 + d.dr * i / 12) * CELL; if (isWall(level, Math.floor(x / CELL), Math.floor(z / CELL))) break;
      const h = heightAt(level, x, z);
      if (list.some(q => { if (h > q.y1 - 0.05 || h + 1.5 < q.y0) return false; const nx = q.r ? q.x : Math.max(q.x0, Math.min(x, q.x1)), nz = q.r ? q.z : Math.max(q.z0, Math.min(z, q.z1)); return Math.hypot(x - nx, z - nz) < R + (q.r || 0); })) { shut[r * level.W + c] |= BIT[d.out]; break; }
    }
  }
  return shut;
}
export function canStep(level, ac, ar, d) {
  const bc = ac + d.dc, br = ar + d.dr;
  if (!isWalkable(level, bc, br)) return false;
  if (level.shut && level.shut[ar * level.W + ac] & BIT[d.out]) return false;
  if (level.free) return true;       // (its slopes are in `shut` already)
  const up = edgeHeight(level, bc, br, d.back) - edgeHeight(level, ac, ar, d.out);
  return up <= STEP && up >= -FALL;
}

// distance field towards (tc, tr): dist[r][c] = steps a walker needs to reach the target
// (far: how many steps out it is worked out)
// the cell somebody stands in; in a level without squares the nearest one that can be walked to (they may hug a wall)
export function navCell(level, x, z) {
  const q = cellOf(x, z); if (!level.free || isWalkable(level, q.c, q.r)) return q;
  let best = q, bd = 1e9; for (let r = q.r - 3; r <= q.r + 3; r++) for (let c = q.c - 3; c <= q.c + 3; c++) if (isWalkable(level, c, r)) { const p = cellCenter(c, r), up = heightAt(level, p.x, p.z) - level.free.ground(x, z), d = Math.hypot(p.x - x, p.z - z) + (up > 0 ? up * 4 : -up * 0.5); if (d < bd) { bd = d; best = { c, r }; } }
  return best;
}
export function flowField(level, tc, tr, far = level.free ? 300 : 90) {
  const dist = Array.from({ length: level.H }, () => new Array(level.W).fill(Infinity));
  if (!isWalkable(level, tc, tr)) return dist;
  dist[tr][tc] = 0;
  const q = [[tc, tr]];
  for (let i = 0; i < q.length; i++) {
    const [c, r] = q[i];
    if (dist[r][c] >= far) break;
    for (const d of DIRS) {
      const nc = c + d.dc, nr = r + d.dr;
      if (!isWalkable(level, nc, nr) || dist[nr][nc] !== Infinity) continue;
      // reverse edge: can a walker in (nc,nr) step into (c,r)?
      const rev = DIRS.find(x => x.dc === -d.dc && x.dr === -d.dr);
      if (!canStep(level, nc, nr, rev)) continue;
      dist[nr][nc] = dist[r][c] + 1;
      q.push([nc, nr]);
    }
  }
  return dist;
}

// grid line of sight between two world points (walls only)
export function lineOfSight(level, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  if (level.free) {
    // (a rise in the ground between two people hides them from each other too)
    const F = level.free, n = Math.ceil(len / 0.4), a = F.ground(x0, z0) + 1.5, b = F.ground(x1, z1) + 1.5;
    for (let i = 1; i < n; i++) { const t = i / n, x = x0 + dx * t, z = z0 + dz * t; if (F.wall(x, z) <= 0 || F.ground(x, z) > a + (b - a) * t) return false; }
    return true;
  }
  const n = Math.ceil(len / 0.25);
  for (let i = 1; i < n; i++) {
    const t = i / n, { c, r } = cellOf(x0 + dx * t, z0 + dz * t);
    const ch = charAt(level, c, r);
    if (isWall(level, c, r) || ch === 'O' || ch === 'o') return false;
  }
  return true;
}

// where to walk next, going down the flow field from (x, z): the middle of the next cell. Without squares: the furthest point
// of the way that can be walked to in a straight line. null: nowhere to go
export const hotBetween = (level, x0, z0, x1, z1) => { const F = level.free; if (!F?.hot) return false; const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.4); for (let i = 1; i < n; i++) if (F.lava(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)) return true; return false; };       // lava on the straight way there?
const clearWalk = (level, x0, z0, x1, z1) => {
  const F = level.free, n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.35), l = Math.hypot(x1 - x0, z1 - z0) || 1, sx = (z1 - z0) / l * 0.4, sz = (x0 - x1) / l * 0.4; let h = F.ground(x0, z0);
  for (let i = 1; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n, g = F.ground(x, z); if (F.rim(x, z) < 0.4 || Math.abs(g - h) > 0.42 || F.hot && F.lava(x, z)) return false; h = g;
    if (i < n && (Math.abs(F.ground(x + sx, z + sz) - g) > 0.46 || Math.abs(F.ground(x - sx, z - sz) - g) > 0.46)) return false;      // (not along the very edge of a drop)
    for (const s of level.solids[Math.floor(x) + ',' + Math.floor(z)] || []) if (Math.hypot(x - s.x, z - s.z) < s.r + 0.36) return false;
  }
  return true;
};
export function wayOn(level, flow, x, z) {
  let { c, r } = level.free ? navCell(level, x, z) : cellOf(x, z), at = flow[r]?.[c] ?? Infinity, out = null;
  if (level.free && at < Infinity && !clearWalk(level, x, z, (c + 0.5) * CELL, (r + 0.5) * CELL)) out = cellCenter(c, r);
  for (let i = 0; i < (level.free ? 9 : 1); i++) {
    let best = null;
    for (const d of DIRS) { const v = flow[r + d.dr]?.[c + d.dc]; if (v !== undefined && v < at && (!level.free || canStep(level, c, r, d))) { at = v; best = d; } }
    if (!best) break;
    c += best.dc; r += best.dr; const q = cellCenter(c, r);
    if (!level.free || !out || clearWalk(level, x, z, q.x, q.z)) out = q; else if (i > 1) break;
  }
  return out;
}
