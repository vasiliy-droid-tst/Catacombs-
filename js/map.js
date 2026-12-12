// Catacombs test level. One character per 3 m cell.
//   #  wall            N  wall with a burial niche     T  wall with a torch
//   .  upper floor     P  player start                S  skeleton (upper)    B  bone pile (upper)
//   v  ramp down (heading south)
//   Z  zombie (upper)    G  goblin (upper)      H  goblin brute (upper)
//   l  crypt floor     s  skeleton (crypt)            b  bone pile (crypt)   z  zombie (crypt)
//   g  goblin (crypt)  h  goblin brute (crypt)
//   O  pillar (crypt)  X  sarcophagus (crypt)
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
  '####N####T#####N#####',
];

export const CELL = 3;        // metres per cell
export const CEIL = 3.0;      // ceiling height (same everywhere, so the crypt is taller)
export const LOW = -1.6;      // crypt floor height
export const STEP = 0.55;     // highest edge a walker can step up
// sarcophagus: half-size of the stone box, its height, and the top of its lid (you can climb onto it)
export const TOMB = { hx: 0.6, hz: 1.2, h: 1.0, top: 1.14 };

const WALLS = new Set(['#', 'N', 'T']);
const LOWER = new Set(['l', 's', 'b', 'O', 'X', 'z', 'g', 'h']);

export function parseMap(rows = MAP) {
  const H = rows.length, W = rows[0].length;
  const grid = rows.map(r => r.split(''));
  const level = { W, H, grid, start: null, skeletons: [], torches: [], niches: [], bones: [], pillars: [], tombs: [], ramps: {} };
  for (let r = 0; r < H; r++) {
    if (rows[r].length !== W) throw new Error(`map row ${r} has ${rows[r].length} cells, expected ${W}`);
    for (let c = 0; c < W; c++) {
      const ch = grid[r][c];
      if (ch === 'P') level.start = { c, r };
      if (ch === 'S' || ch === 's') level.skeletons.push({ c, r, kind: 'skeleton' });
      if (ch === 'Z' || ch === 'z') level.skeletons.push({ c, r, kind: 'zombie' });
      if (ch === 'G' || ch === 'g') level.skeletons.push({ c, r, kind: 'goblin' });
      if (ch === 'H' || ch === 'h') level.skeletons.push({ c, r, kind: 'brute' });
      if (ch === 'T') level.torches.push({ c, r });
      if (ch === 'N') level.niches.push({ c, r });
      if (ch === 'B' || ch === 'b') level.bones.push({ c, r });
      if (ch === 'O') level.pillars.push({ c, r });
      if (ch === 'X') level.tombs.push({ c, r });
    }
  }
  // ramps: each vertical run of 'v' slopes from 0 at its north edge to LOW at its south edge
  for (let c = 0; c < W; c++) {
    let r = 0;
    while (r < H) {
      if (grid[r][c] !== 'v') { r++; continue; }
      let r1 = r; while (r1 + 1 < H && grid[r1 + 1][c] === 'v') r1++;
      const n = r1 - r + 1;
      for (let k = 0; k < n; k++) level.ramps[`${c},${r + k}`] = { top: (LOW * k) / n, bottom: (LOW * (k + 1)) / n };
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
export const isWalkable = (level, c, r) => { const ch = charAt(level, c, r); return !WALLS.has(ch) && ch !== 'O' && ch !== 'X'; };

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
  return LOWER.has(ch) ? LOW : 0;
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
  return LOWER.has(ch) ? LOW : 0;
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
    if (isWall(level, c, r) || charAt(level, c, r) === 'O') return false;
  }
  return true;
}
