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

export const CELL = 3;        // metres per cell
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
// the town: open-sky cells (road r, pavement k, grass y, and what stands on them: wrecks C/c, trees q), rooms (i)
// under a 3 m ceiling, building fronts rising to TOWN_SKY. A wreck lies along its road ('C' north-south, 'c'
// east-west); like a sarcophagus it is too tall to step onto but you can climb up on its roof
export const TOWN_SKY = 9;
export const CAR = { hx: 0.95, hz: 2.05, top: 1.45 };
export const TREE_R = 0.28;
const OPEN = new Set(['r', 'k', 'y', 'C', 'c', 'q']);
export const isOpen = ch => OPEN.has(ch);
export const isCar = ch => ch === 'C' || ch === 'c';

const WALLS = new Set(['#', 'N', 'T', 'D', 'U']);
const LOWER = new Set(['l', 's', 'b', 'O', 'X', 'z', 'g', 'h']);
const DEEPER = new Set(['d', 'o', '1', '2', '3', '4', 'e', '8']);
export const isWater = ch => ch === 'w' || ch === 'W' || ch === '5' || ch === '6';
export const isLedge = ch => ch === 'e' || ch === '8';
export const isVoid = ch => ch === '~';
// floor height of a cell type
const baseH = ch => FLOOR[ch] ?? (LOWER.has(ch) ? LOW : DEEPER.has(ch) ? DEEP : 0);
const SPAWNS = { S: 'skeleton', s: 'skeleton', '1': 'skeleton', '6': 'skeleton', Z: 'zombie', z: 'zombie', '2': 'zombie', '5': 'zombie',
  G: 'goblin', g: 'goblin', '3': 'goblin', '8': 'goblin', H: 'brute', h: 'brute', '4': 'brute' };

export function parseMap(rows = MAP) {
  const H = rows.length, W = rows[0].length;
  const grid = rows.map(r => r.split(''));
  const level = { W, H, grid, start: null, skeletons: [], torches: [], niches: [], bones: [], pillars: [], tombs: [], ramps: {}, stairs: [], cars: [], trees: [], town: false };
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
      if (ch === 'X') level.tombs.push({ c, r });
      if (ch === 'D' || ch === 'U') level.stairs.push({ c, r, down: ch === 'D' });
      if (isCar(ch)) level.cars.push({ c, r, ns: ch === 'C' });
      if (ch === 'q') level.trees.push({ c, r });
      if (OPEN.has(ch) || ch === 'i') level.town = true;
    }
  }
  // ramps: each vertical run of 'v' slopes from the floor north of it to the floor south of it
  for (let c = 0; c < W; c++) {
    let r = 0;
    while (r < H) {
      if (grid[r][c] !== 'v') { r++; continue; }
      let r1 = r; while (r1 + 1 < H && grid[r1 + 1][c] === 'v') r1++;
      const n = r1 - r + 1, top = baseH(charAt(level, c, r - 1)), bottom = baseH(charAt(level, c, r1 + 1));
      for (let k = 0; k < n; k++) level.ramps[`${c},${r + k}`] = { top: top + (bottom - top) * k / n, bottom: top + (bottom - top) * (k + 1) / n };
      r = r1 + 1;
    }
  }
  return level;
}

export function charAt(level, c, r) {
  if (r < 0 || c < 0 || r >= level.H || c >= level.W) return '#';
  return level.grid[r][c];
}
export const isWall = (level, c, r) => WALLS.has(charAt(level, c, r));
// walkable for navigation (pillars and tombs block a whole cell for the AI)
export const isWalkable = (level, c, r) => { const ch = charAt(level, c, r); return !WALLS.has(ch) && ch !== 'O' && ch !== 'o' && ch !== 'X' && ch !== '~' && !isCar(ch) && ch !== 'q'; };

// floor height at world position (x, z)
export function heightAt(level, x, z) {
  const c = Math.floor(x / CELL), r = Math.floor(z / CELL);
  const ch = charAt(level, c, r);
  if (ch === 'v') {
    const rp = level.ramps[`${c},${r}`];
    const t = Math.min(1, Math.max(0, z / CELL - r));
    return rp.top + (rp.bottom - rp.top) * t;
  }
  if (ch === 'X') {                        // standing on a sarcophagus lid
    const px = (c + 0.5) * CELL, pz = (r + 0.5) * CELL;
    if (Math.abs(x - px) <= TOMB.hx + 0.06 && Math.abs(z - pz) <= TOMB.hz + 0.06) return LOW + TOMB.top;
  }
  if (level.town) {                         // on the roof of a wreck (its own cell, or the ends reaching into the next)
    const t = carTop(level, x, z, c, r); if (t !== null) return t;
  }
  return baseH(ch);
}
function carTop(level, x, z, c, r) {
  for (const [dc, dr] of [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const ch = charAt(level, c + dc, r + dr);
    if (!isCar(ch)) continue;
    const px = (c + dc + 0.5) * CELL, pz = (r + dr + 0.5) * CELL, ns = ch === 'C';
    const hx = ns ? CAR.hx : CAR.hz, hz = ns ? CAR.hz : CAR.hx;
    if (Math.abs(x - px) <= hx && Math.abs(z - pz) <= hz) return CAR.top;
  }
  return null;
}
// how deep the water is where you stand (0 when dry)
export function waterDepth(level, x, z) {
  const ch = charAt(level, Math.floor(x / CELL), Math.floor(z / CELL));
  return isWater(ch) ? WATER - baseH(ch) : 0;
}
// height of a cell's ceiling at one of its corners, given the floor there: the upper halls and the crypt share one
// roof, the cavern has its own lower one, a ramp down to it slopes its roof with the floor, the ledge has only sky
export function ceilAt(level, c, r, floorH) {
  const ch = charAt(level, c, r);
  if (isLedge(ch)) return SKY;
  if (OPEN.has(ch)) return TOWN_SKY;
  if (ch === 'v') return floorH >= LOW - 0.01 ? CEIL : Math.min(CEIL, floorH + 4);
  return baseH(ch) < LOW - 0.01 ? DEEP_CEIL : CEIL;
}
// height of a cell's floor along one of its edges (dir: 'n','s','e','w'); used for risers and navigation
export function edgeHeight(level, c, r, dir) {
  const ch = charAt(level, c, r);
  if (ch === 'v') {
    const rp = level.ramps[`${c},${r}`];
    if (dir === 'n') return rp.top;
    if (dir === 's') return rp.bottom;
    return (rp.top + rp.bottom) / 2;
  }
  return baseH(ch);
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

// can a walker go from cell a to neighbouring cell b? (dropping down is fine, climbing only a step)
export function canStep(level, ac, ar, d) {
  const bc = ac + d.dc, br = ar + d.dr;
  if (!isWalkable(level, bc, br)) return false;
  return edgeHeight(level, bc, br, d.back) - edgeHeight(level, ac, ar, d.out) <= STEP;
}

// distance field towards (tc, tr): dist[r][c] = steps a walker needs to reach the target
export function flowField(level, tc, tr) {
  const dist = Array.from({ length: level.H }, () => new Array(level.W).fill(Infinity));
  if (!isWalkable(level, tc, tr)) return dist;
  dist[tr][tc] = 0;
  const q = [[tc, tr]];
  for (let i = 0; i < q.length; i++) {
    const [c, r] = q[i];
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
  const n = Math.ceil(len / 0.25);
  for (let i = 1; i < n; i++) {
    const t = i / n, { c, r } = cellOf(x0 + dx * t, z0 + dz * t);
    const ch = charAt(level, c, r);
    if (isWall(level, c, r) || ch === 'O' || ch === 'o') return false;
  }
  return true;
}
