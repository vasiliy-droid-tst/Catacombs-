// The floors of the catacombs. Floor 1 is the graveyard above them, open to the night sky; floor 2 is the
// hand-built level in map.js; every floor below that is carved from a seed (so co-op partners build the same one):
// rooms joined by tunnels. Going down, the brick gives way: first burial catacombs and pillared crypts, then raw
// rock and soil burrows, then deep caves flooded with underground water. Deeper floors are bigger, darker and
// fuller of the dead, with richer treasure and fewer supplies. No Babylon here (tested in node).
import { MAP } from './map.js';
import { rollLoot } from './items.js';
import { newBits, dealKinds, furnish, TUNNELS } from './rooms.js';

export const THEMES = ['catacomb', 'crypt', 'burrow', 'grotto'];
export const BOSS_EVERY = 5;                 // a great foe waits at the bottom of every fifth floor
export const isBossFloor = depth => depth > 1 && depth % BOSS_EVERY === 0;
// floor 3 brick tunnels, 4 crypts, 6 to 8 rock and soil burrows, 9 on caves full of water (5, 10, 15... the hall)
export const themeOf = depth => depth === 0 || isBossFloor(depth) ? 'hall' : depth <= 1 ? 'surface' : depth === 2 ? 'first'
  : depth === 3 ? 'catacomb' : depth === 4 ? 'crypt' : depth <= 8 ? 'burrow' : 'grotto';
// what the walls are made of: dressed brick, raw rock and earth, or wet cave rock
export const STYLE = { surface: 'brick', first: 'brick', catacomb: 'brick', crypt: 'brick', hall: 'brick', burrow: 'earth', grotto: 'cave' };
export const FLOOR_NAMES = { surface: 'The old graveyard', first: 'The old catacombs', catacomb: 'Burial tunnels', crypt: 'The crypts', cavern: 'Flooded caverns',
  burrow: 'Rock and soil', grotto: 'The drowned caves', hall: 'The Gilded Hall', rush: 'The Proving Ground' };
// monsters that the map characters can't spell (the newer kinds, and armoured versions of the old) are listed apart:
// spawns: [{ c, r, kind, armored, yaw }]
export const ARMOURABLE = new Set(['skeleton', 'zombie', 'goblin', 'orc', 'brute', 'bandit', 'bowman', 'archer', 'ghoul']);
// war bands and gangs: who marches together (the dead and the beasts are scattered about, each on its own)
export function band(rand, depth, men, mage) {
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1)), out = [];
  if (men) { for (let i = ri(1, depth > 5 ? 3 : 2); i > 0; i--) out.push('bandit'); out.push('bowman'); if (mage) out.push('sorcerer'); else out.push('bandit'); }
  else { for (let i = ri(2, 3); i > 0; i--) out.push('goblin'); out.push('orc'); if (depth >= 5 && rand() < 0.5) out.push('orc'); if (depth >= 3 && rand() < 0.12 + depth * 0.05) out.push('brute'); }
  return out;
}
// n cells to stand on round (x, y), nearest first; free(x, y) says which will do
function standing(x, y, n, free, open) {
  const seen = new Set([x + ',' + y]), q = [[x, y, 0]], out = [];
  for (let i = 0; i < q.length && out.length < n; i++) {
    const [a, b, d] = q[i]; if (free(a, b)) out.push([a, b]);
    if (d < 3) for (const [dx, dy] of N4) { const k = (a + dx) + ',' + (b + dy); if (!seen.has(k) && open(a + dx, b + dy)) { seen.add(k); q.push([a + dx, b + dy, d + 1]); } }
  }
  return out.length >= n ? out : null;
}
const CH = {
  catacomb: { floor: '.', mon: { skeleton: 'S', zombie: 'Z', goblin: 'G', brute: 'H' }, bones: 'B' },
  crypt: { floor: 'l', mon: { skeleton: 's', zombie: 'z', goblin: 'g', brute: 'h' }, bones: 'b' },
  cavern: { floor: 'd', mon: { skeleton: '1', zombie: '2', goblin: '3', brute: '4' }, bones: null },
  burrow: { floor: 'd', mon: { skeleton: '1', zombie: '2', goblin: '3', brute: '4' }, bones: null },
  grotto: { floor: 'd', mon: { skeleton: '1', zombie: '2', goblin: '3', brute: '4' }, bones: null },
  first: { floor: '.', mon: {}, bones: null },
};
const FLOORISH = new Set(['.', 'l', 'd', 'w', 'W', 'e']);

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const N4 = [[0, -1], [0, 1], [1, 0], [-1, 0]];

// steps from (c, r) to every cell a walker can reach (walls, pillars and tombs block)
function bfs(g, c, r) {
  const H = g.length, W = g[0].length, d = g.map(row => row.map(() => Infinity));
  const open = (x, y) => y >= 0 && x >= 0 && y < H && x < W && !'#NTDUOoX~Yq'.includes(g[y][x]);
  d[r][c] = 0; const q = [[c, r]];
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    for (const [dx, dy] of N4) if (open(x + dx, y + dy) && d[y + dy][x + dx] === Infinity) { d[y + dy][x + dx] = d[y][x] + 1; q.push([x + dx, y + dy]); }
  }
  return d;
}

// a wall cell next to exactly one floor cell (preferring one buried in rock on its other three sides),
// for a stairway: returns {c, r, dir} with dir the side the floor is on
function stairSpot(g, cells, rand, avoid = null) {
  const H = g.length, W = g[0].length, wall = (x, y) => y < 0 || x < 0 || y >= H || x >= W || g[y][x] === '#';
  const opts = [];
  for (const [x, y] of cells) for (const [dx, dy] of N4) {
    const wx = x + dx, wy = y + dy;
    if (wx < 1 || wy < 1 || wx >= W - 1 || wy >= H - 1 || g[wy][wx] !== '#') continue;
    const floors = N4.filter(([ex, ey]) => !wall(wx + ex, wy + ey)).length;
    if (floors !== 1 || (avoid && Math.abs(avoid.c - wx) + Math.abs(avoid.r - wy) < 3)) continue;
    const buried = N4.every(([ex, ey]) => (ex === -dx && ey === -dy) || wall(wx + ex, wy + ey) && wall(wx + ex * 2, wy + ey * 2));
    opts.push({ c: wx, r: wy, buried, fc: x, fr: y });
  }
  const best = opts.filter(o => o.buried);
  const pick = (best.length ? best : opts);
  return pick.length ? pick[Math.floor(rand() * pick.length)] : null;
}

// floor 1: the hand-built level, with its supplies and treasure scattered from the seed
function firstFloor(seed, ways) {
  const rand = rng(seed ^ 0x51ed);
  const g = MAP.map(r => r.split(''));
  let start = null, exit = null;
  for (let r = 0; r < g.length; r++) for (let c = 0; c < g[0].length; c++) { if (g[r][c] === 'P') start = { c, r }; if (g[r][c] === 'D') exit = { c, r }; }
  const cells = [];
  for (let r = 0; r < g.length; r++) for (let c = 0; c < g[0].length; c++) if ('.lde'.includes(g[r][c])) cells.push([c, r]);
  const dist = bfs(g, start.c, start.r);
  const loot = [];
  const place = (kind, minD) => {
    for (let k = 0; k < 40; k++) {
      const [c, r] = cells[Math.floor(rand() * cells.length)];
      if (dist[r][c] < minD || dist[r][c] === Infinity || loot.some(l => l.c === c && l.r === r)) continue;
      loot.push({ c, r, dx: (rand() - 0.5) * 1.4, dz: (rand() - 0.5) * 1.4, yaw: rand() * 6.28, kind, items: rollLoot(rand, 2, kind) });
      return;
    }
  };
  for (let i = 0; i < 4; i++) place('chest', 8);
  for (let i = 0; i < 7; i++) place('urn', 4);
  for (let i = 0; i < 2; i++) place('remains', 10);
  // a taste of what lies below: a couple of spiders waiting on the ceiling, far from the way in
  const spawns = [];
  for (let k = 0; k < 200 && spawns.length < 2; k++) {
    const [c, r] = cells[Math.floor(rand() * cells.length)];
    if (dist[r][c] < 16 || dist[r][c] === Infinity || g[r][c] !== '.' || spawns.some(q => Math.abs(q.c - c) + Math.abs(q.r - r) < 8)) continue;
    spawns.push({ c, r, kind: 'spider' });
  }
  // an orc beside two of the goblins, and a gang of raiders (no sorcerer yet) well away from the way in
  const spot = (a, b) => dist[b]?.[a] < Infinity && '.ld'.includes(g[b][a]) && !spawns.some(q => q.c === a && q.r === b) && !loot.some(l => l.c === a && l.r === b), way2 = (a, b) => dist[b]?.[a] < Infinity;
  const gob = []; for (let r = 0; r < g.length; r++) for (let c = 0; c < g[0].length; c++) if ('Gg3'.includes(g[r][c]) && dist[r][c] > 8) gob.push([c, r]);
  for (let k = 0, n = 0; k < 40 && n < 2 && gob.length; k++) { const [c, r] = gob.splice(Math.floor(rand() * gob.length), 1)[0], at = standing(c, r, 1, spot, way2); if (at) { spawns.push({ c: at[0][0], r: at[0][1], kind: 'orc' }); n++; } }
  for (let k = 0; k < 300; k++) {
    const [c, r] = cells[Math.floor(rand() * cells.length)]; if (dist[r][c] < 18 || dist[r][c] === Infinity) continue;
    const at = standing(c, r, 3, spot, way2); if (!at) continue;
    ['bandit', 'bandit', 'bowman'].forEach((kind, i) => spawns.push({ c: at[i][0], r: at[i][1], kind }));
    break;
  }
  // bats under the crypt roof, and something in the black lake
  for (let k = 0; k < 200 && spawns.filter(q => q.kind === 'bat').length < 3; k++) {
    const [c, r] = cells[Math.floor(rand() * cells.length)];
    if (dist[r][c] < 12 || dist[r][c] === Infinity || spawns.some(q => q.c === c && q.r === r)) continue;
    spawns.push({ c, r, kind: 'bat' });
  }
  const deepW = []; for (let r = 0; r < g.length; r++) for (let c = 0; c < g[0].length; c++) if (g[r][c] === 'W') deepW.push([c, r]);
  if (deepW.length) { const [c, r] = deepW[Math.floor(rand() * deepW.length)]; spawns.push({ c, r, kind: 'lurker' }); }
  // joined to the floors above and below: in from the west beside where you used to start, out to the east where the
  // stairs down were
  let inAt = null, outAt = null;
  if (ways.west) { g[start.r][0] = '.'; inAt = { c: 0, r: start.r, ch: '.' }; }
  if (ways.east) { for (let c = exit.c; c < g[0].length; c++) g[exit.r][c] = 'd'; outAt = { c: g[0].length - 1, r: exit.r, ch: 'd' }; }
  // what each part of it is built of
  const bits = newBits(), W = g[0].length;
  for (let r = 0; r < g.length; r++) for (let c = 0; c < W; c++) {
    const ch = g[r][c]; if ('#NTDU~e8'.includes(ch)) continue;
    let l = 'brick';
    if ('dwWo123456'.includes(ch)) l = 'cave';
    else if ('lsbOXzgh'.includes(ch)) l = 'ashlar';
    else if (ch === 'v') l = r < 14 ? 'ashlar' : 'cobble';
    else if (r <= 2) l = 'fresco';                                          // the long hall you come into
    else if (c >= 9 && c <= 13 && r >= 3 && r <= 11) l = 'ossuary';           // the two chambers in the middle
    else if (c <= 7 && r >= 9) l = 'cobble';                                 // the cellars in the west
    else if (c >= 14 && r >= 7) l = 'mossy';                                // and the wet ones in the east
    bits.look[`${c},${r}`] = l;
  }
  return { depth: 2, theme: 'first', style: 'brick', name: FLOOR_NAMES.first, rows: g.map(r => r.join('')), start, exit, loot, spawns, bits, inAt, outAt, F: '.' };
}

// floor 1: the graveyard above the catacombs, under the night sky. A wall all round, the gate (where you come in)
// in the south, a mausoleum in the north with the stairs down at the back; graves in rows, a few sarcophagi and dead
// trees, broken walls; the dead climbing out of the ground, bats round the mausoleum.
//   y  grass   j  a gravel path   Y  a sarcophagus out in the open   q  a dead tree   (all open to the sky)
function surfaceFloor(seed, ways) {
  const rand = rng((seed * 7919 + 17) >>> 0);
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const W = 21, H = 19, g = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => x === 0 || y === 0 || x === W - 1 || y === H - 1 ? '#' : 'y'));
  const cx = W >> 1;
  // the mausoleum: three cells wide and deep, a door in its south wall, the stairs down in the back
  for (let y = 1; y <= 5; y++) for (let x = cx - 2; x <= cx + 2; x++) g[y][x] = '#';
  for (let y = 2; y <= 4; y++) for (let x = cx - 1; x <= cx + 1; x++) g[y][x] = '.';
  g[5][cx] = '.'; g[1][cx] = 'D'; g[3][cx - 2] = 'T'; g[3][cx + 2] = 'T';
  // the gate, two lamps on the wall beside it, and the path up to the door
  const start = { c: cx, r: H - 2 };
  g[H - 1][cx - 1] = 'T'; g[H - 1][cx + 1] = 'T';
  for (let y = 6; y <= H - 2; y++) g[y][cx] = 'j';
  for (let x = cx - 1; x <= cx + 1; x++) g[6][x] = 'j';
  // a cross path, and lamps along the outer wall here and there
  const my = ri(10, 12);
  for (let x = 2; x < W - 2; x++) if (g[my][x] === 'y') g[my][x] = 'j';
  for (const [x, y] of [[0, my], [W - 1, my], [0, 4], [W - 1, 4]]) g[y][x] = 'T';
  // broken walls: short runs of old stone that block the view
  for (let k = 0, n = 0; k < 60 && n < 5; k++) {
    const horiz = rand() < 0.5, len = ri(2, 3), x0 = ri(2, W - 3 - (horiz ? len : 0)), y0 = ri(7, H - 4 - (horiz ? 0 : len));
    const cells = []; for (let i = 0; i < len; i++) cells.push(horiz ? [x0 + i, y0] : [x0, y0 + i]);
    if (cells.some(([x, y]) => g[y][x] !== 'y' || Math.abs(x - cx) < 2 || Math.abs(y - my) < 1 || (Math.abs(x - start.c) < 3 && y > H - 5))) continue;
    for (const [x, y] of cells) g[y][x] = '#';
    n++;
  }
  // sarcophagi and dead trees out among the graves
  const free = (x, y) => g[y][x] === 'y' && N4.every(([dx, dy]) => g[y + dy][x + dx] !== '#' || (y + dy === 0 || y + dy === H - 1 || x + dx === 0 || x + dx === W - 1)) && Math.abs(x - cx) > 1;
  for (let k = 0, n = 0; k < 200 && n < 5; k++) { const x = ri(2, W - 3), y = ri(7, H - 3); if (free(x, y) && y !== my) { g[y][x] = 'Y'; n++; } }
  for (let k = 0, n = 0; k < 200 && n < 6; k++) { const x = ri(1, W - 2), y = ri(1, H - 3); if (free(x, y) && y !== my && !(x === start.c)) { g[y][x] = 'q'; n++; } }
  // make sure every open cell can be reached from the gate (a broken wall can pen a corner in)
  let dist = bfs(g, start.c, start.r);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if ('yjq'.includes(g[y][x]) && dist[y][x] === Infinity) g[y][x] = '#';
  dist = bfs(g, start.c, start.r);
  // the dead: zombies climbing out of their graves, a few skeletons, bats round the mausoleum
  const spawns = [], busy = new Set([`${start.c},${start.r}`]);
  const grass = []; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g[y][x] === 'y' && dist[y][x] < Infinity) grass.push([x, y]);
  const place = (kind, n, minD, where = grass) => {
    for (let k = 0, p = 0; k < 400 && p < n; k++) {
      const [x, y] = where[ri(0, where.length - 1)];
      if (dist[y][x] < minD || busy.has(`${x},${y}`)) continue;
      spawns.push({ c: x, r: y, kind }); busy.add(`${x},${y}`); p++;
    }
  };
  place('zombie', 4, 5); place('skeleton', 2, 7);
  // and a pair of grave robbers at their work, far from the gate
  for (let k = 0; k < 200; k++) {
    const [x, y] = grass[ri(0, grass.length - 1)]; if (dist[y][x] < 11) continue;
    const at = standing(x, y, 2, (a, b) => g[b][a] === 'y' && !busy.has(`${a},${b}`), (a, b) => 'yj'.includes(g[b]?.[a] || '#')); if (!at) continue;
    for (const [a, b] of at) { spawns.push({ c: a, r: b, kind: 'bandit' }); busy.add(`${a},${b}`); }
    break;
  }
  place('bat', 3, 6, grass.filter(([x, y]) => y <= 8));
  // loot: a chest in the mausoleum, urns by the graves, the remains of a grave robber or two
  const loot = [];
  const put = (x, y, kind) => loot.push({ c: x, r: y, dx: (rand() - 0.5) * 1.2, dz: (rand() - 0.5) * 1.2, yaw: rand() * 6.28, kind, items: rollLoot(rand, 1, kind) });
  put(cx + (rand() < 0.5 ? -1 : 1), 2, 'chest');
  for (let k = 0, n = 0; k < 200 && n < 5; k++) { const [x, y] = grass[ri(0, grass.length - 1)]; if (!busy.has(`${x},${y}`) && !loot.some(l => l.c === x && l.r === y) && dist[y][x] > 3) { put(x, y, 'urn'); n++; } }
  for (let k = 0, n = 0; k < 200 && n < 2; k++) { const [x, y] = grass[ri(0, grass.length - 1)]; if (!busy.has(`${x},${y}`) && !loot.some(l => l.c === x && l.r === y) && dist[y][x] > 6) { put(x, y, 'remains'); n++; } }
  const bits = newBits();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!'#NTDU'.includes(g[y][x])) bits.look[`${x},${y}`] = g[y][x] === '.' ? 'ashlar' : 'cobble';
  return { depth: 1, theme: 'surface', style: 'brick', name: FLOOR_NAMES.surface, rows: g.map(r => r.join('')), start, exit: { c: cx, r: 1 }, loot, spawns, surface: true, bits,
    outAt: ways.east ? { c: cx, r: 1, ch: '.', down: true } : null, F: '.', yaw: Math.PI };
}

// the Gilded Hall: a round arena under a high roof, pillars round its edge, the knight waiting in the middle; an
// antechamber with supplies before it, the way down behind it (it opens when the knight falls).
// rush: the arena alone, for the boss rush (main.js brings in each foe).
function hallFloor(seed, depth, rush, ways = {}) {
  const rand = rng((seed * 7919 + (rush ? 9973 : depth * 104729)) >>> 0);
  const W = 27, H = 27, F = 'l', g = Array.from({ length: H }, () => new Array(W).fill('#'));
  const cx = 13, cy = 10, R = 5.6;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= R * R) g[y][x] = F;
  // pillars round the rim
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6, x = Math.round(cx + Math.sin(a) * 4.2), y = Math.round(cy - Math.cos(a) * 4.2); if (g[y][x] === F && Math.abs(x - cx) > 0) g[y][x] = 'O'; }
  // torches all round the wall
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 + 0.3;
    for (let d = R; d < R + 2; d += 0.25) { const x = Math.round(cx + Math.sin(a) * d), y = Math.round(cy - Math.cos(a) * d); if (g[y][x] === '#') { if (N4.some(([dx, dy]) => g[y + dy]?.[x + dx] === F)) g[y][x] = 'T'; break; } }
  }
  g[cy - 6][cx] = rush ? '#' : 'D';
  const loot = [], spawns = [];
  const put = (x, y, kind, items) => loot.push({ c: x, r: y, dx: (rand() - 0.5) * 0.8, dz: (rand() - 0.5) * 0.8, yaw: rand() * 6.28, kind, items: rollLoot(rand, Math.max(1, depth), items || kind) });
  let start;
  if (rush) {
    g[cy + 6][cx] = 'U';
    start = { c: cx, r: cy + 4 };
  } else {
    // the passage and the antechamber with the supplies laid out
    for (let y = cy + 5; y <= cy + 9; y++) g[y][cx] = F;
    for (let y = cy + 10; y <= cy + 13; y++) for (let x = cx - 2; x <= cx + 2; x++) g[y][x] = F;
    if (ways.west) for (let x = 0; x < cx - 2; x++) g[cy + 12][x] = F; else g[cy + 14][cx] = 'U';
    start = { c: cx, r: cy + 12 };
    put(cx - 2, cy + 10, 'chest', 'cache'); put(cx + 2, cy + 10, 'remains');
    put(cx - 2, cy + 13, 'urn'); put(cx + 2, cy + 13, 'urn');
    for (let y = cy + 9; y <= cy + 14; y++) for (const x of [cx - 3, cx + 3]) if (rand() < 0.5 && g[y][x] === '#') g[y][x] = 'N';
    g[cy + 10][cx + 3] = 'T'; g[cy + 10][cx - 3] = 'T';
    spawns.push({ c: cx, r: cy - 1, kind: 'knight', yaw: 0, boss: true });
  }
  for (let k = 0; k < 6; k++) { const a = rand() * 6.28, d = 2 + rand() * 3, x = Math.round(cx + Math.sin(a) * d), y = Math.round(cy + Math.cos(a) * d); if (g[y][x] === F && !(x === cx && Math.abs(y - cy) < 2)) g[y][x] = 'b'; }
  // black marble and gold; the arena's roof far overhead
  const bits = newBits();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!'#NTDU'.includes(g[y][x])) { bits.look[`${x},${y}`] = 'marble'; if (y <= cy + 6) bits.roof[`${x},${y}`] = 7; }
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; bits.glows.push({ x: (cx + 0.5 + Math.sin(a) * 2.6) * 3, z: (cy + 0.5 + Math.cos(a) * 2.6) * 3, y: 3.6, color: [1, 0.74, 0.34], k: 0.9 }); }
  return { bits, F, inAt: ways.west && !rush ? { c: 0, r: cy + 12, ch: F } : null, depth, theme: 'hall', name: FLOOR_NAMES[rush ? 'rush' : 'hall'], rows: g.map(r => r.join('')), start, exit: rush ? null : { c: cx, r: cy - 6 }, loot, spawns, boss: !rush, arena: { c: cx, r: cy } };
}

// ways: { west, east }: whether it is joined there to the floor before and the one after (world.js), by a passage at
// its edge, instead of by a stairway cut into a wall
export function makeFloor(seed, depth, ways = {}) {
  if (depth === 0) return hallFloor(seed, 0, true);
  if (depth <= 1) return surfaceFloor(seed, ways);
  if (depth === 2) return firstFloor(seed, ways);
  if (isBossFloor(depth)) return { ...hallFloor(seed, depth - 1, false, ways), depth, style: 'brick' };
  return carvedFloor(seed, depth, ways);
}
// floors 3 and below (the generator still counts from the floor under the old catacombs, so its sizes and odds
// run one behind the floor's number)
function carvedFloor(seed, floorNo, ways) {
  const depth = floorNo - 1;
  const rand = rng((seed * 7919 + depth * 104729) >>> 0);
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const theme = themeOf(floorNo), T = CH[theme], F = T.floor;
  const caveish = theme === 'burrow' || theme === 'grotto' || theme === 'cavern';
  const W = Math.min(25 + depth * 4, 49), H = W;
  const g = Array.from({ length: H }, () => new Array(W).fill('#'));
  // rooms, kept apart by solid rock
  const rooms = [], want = Math.round(W * H / 85);
  for (let k = 0; k < 600 && rooms.length < want; k++) {
    const big = caveish ? 2 : 0;
    const w = ri(3 + big, 6 + big), h = ri(3 + big, 6 + big), x = ri(2, W - w - 2), y = ri(2, H - h - 2);
    if (rooms.some(o => x < o.x + o.w + 2 && o.x < x + w + 2 && y < o.y + o.h + 2 && o.y < y + h + 2)) continue;
    rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) });
  }
  for (const o of rooms) {
    for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) {
      if (caveish) {
        // a cave: rounded, ragged at the edges
        const ux = (x - o.x + 0.5) / o.w * 2 - 1, uy = (y - o.y + 0.5) / o.h * 2 - 1;
        if (ux * ux + uy * uy > 1.05 + (rand() - 0.5) * 0.5 && !(x === o.cx || y === o.cy)) continue;
      }
      g[y][x] = F;
    }
  }
  // tunnels: join every room to the tree (nearest first), then a few loops so there is more than one way round
  const carve = (a, b) => {
    let x = a.cx, y = a.cy;
    const hFirst = rand() < 0.5;
    const stepTo = (tx, ty) => { while (x !== tx || y !== ty) { if (x !== tx) x += Math.sign(tx - x); else y += Math.sign(ty - y); if (g[y][x] === '#') g[y][x] = F; } };
    if (hFirst) { stepTo(b.cx, y); stepTo(b.cx, b.cy); } else { stepTo(x, b.cy); stepTo(b.cx, b.cy); }
  };
  const inTree = [rooms[0]], rest = rooms.slice(1);
  while (rest.length) {
    let bi = 0, bj = 0, bd = Infinity;
    rest.forEach((o, i) => inTree.forEach((t, j) => { const d = Math.abs(o.cx - t.cx) + Math.abs(o.cy - t.cy); if (d < bd) { bd = d; bi = i; bj = j; } }));
    carve(inTree[bj], rest[bi]); inTree.push(rest.splice(bi, 1)[0]);
  }
  for (let k = 0; k < Math.max(2, rooms.length / 4); k++) { const a = rooms[ri(0, rooms.length - 1)], b = rooms[ri(0, rooms.length - 1)]; if (a !== b) carve(a, b); }

  // start in the room nearest a corner, the way down in the room furthest from it
  const corner = [[0, 0], [W, 0], [0, H], [W, H]][ri(0, 3)];
  // (joined to the floor above: you come in from the west, so start in the westernmost room; the way on is in the east)
  const startRoom = ways.west || ways.east ? rooms.reduce((a, o) => o.x < a.x ? o : a)
    : rooms.reduce((a, o) => Math.hypot(o.cx - corner[0], o.cy - corner[1]) < Math.hypot(a.cx - corner[0], a.cy - corner[1]) ? o : a);
  const start = { c: startRoom.cx, r: startRoom.cy };
  let dist = bfs(g, start.c, start.r);
  const busy0 = [];
  const roomCells = o => { const cs = []; for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) if (g[y][x] === F) cs.push([x, y]); return cs; };
  const byFar = [...rooms].sort((a, b) => dist[b.cy][b.cx] - dist[a.cy][a.cx]);
  let exit = null, inAt = null, outAt = null;
  if (ways.east) {
    const o = rooms.reduce((a, q) => q.x + q.w > a.x + a.w ? q : a), y = o.cy;
    for (let x = W - 1; x > 0 && g[y][x] === '#'; x--) g[y][x] = F;
    outAt = { c: W - 1, r: y, ch: F }; exit = { c: W - 1, r: y, fc: o.x + o.w - 1, fr: y, room: o };
  } else for (const o of byFar) { if (o === startRoom) continue; exit = stairSpot(g, roomCells(o), rand); if (exit) { exit.room = o; break; } }
  let up = null;
  if (ways.west) { const y = startRoom.cy; for (let x = 0; x < W && g[y][x] === '#'; x++) g[y][x] = F; inAt = { c: 0, r: y, ch: F }; busy0.push(`${startRoom.x},${y}`); }
  else up = stairSpot(g, roomCells(startRoom), rand);
  if (exit && !outAt) g[exit.r][exit.c] = 'D';
  if (up) g[up.r][up.c] = 'U';

  // furnishing the rooms
  const busy = new Set([`${start.c},${start.r}`, ...busy0]);
  if (exit) busy.add(`${exit.fc},${exit.fr}`);
  if (up) busy.add(`${up.fc},${up.fr}`);
  // keep the cells just inside every doorway clear, so nothing blocks a way in
  const doorway = (x, y) => N4.some(([dx, dy]) => g[y + dy]?.[x + dx] === F && !rooms.some(o => x + dx >= o.x && x + dx < o.x + o.w && y + dy >= o.y && y + dy < o.y + o.h));
  // every room its own kind; the tunnels between change as you go
  const bits = newBits(), tl = TUNNELS[theme] || ['brick'];
  dealKinds(rooms.filter(o => o !== startRoom), theme, rand);
  const patch = {};
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === F) { const k = Math.floor(x / 11) + ',' + Math.floor(y / 11); bits.look[`${x},${y}`] = patch[k] ??= tl[Math.floor(rand() * tl.length)]; }
  for (const o of rooms) {
    if (o === startRoom) continue;
    furnish(o, g, F, bits, rand, { doorway, busy, wet: F === '.' ? 4 : F === 'l' ? 2.4 : 0 });
    if (o.kind !== 'natural' && o.kind !== 'niches') continue;
    if (theme === 'crypt' && o.w >= 5 && o.h >= 5) {
      for (const [x, y] of [[o.x + 1, o.y + 1], [o.x + o.w - 2, o.y + 1], [o.x + 1, o.y + o.h - 2], [o.x + o.w - 2, o.y + o.h - 2]])
        if (g[y][x] === F && !doorway(x, y) && !busy.has(`${x},${y}`)) g[y][x] = 'O';
      if (g[o.cy][o.cx] === F && !busy.has(`${o.cx},${o.cy}`)) g[o.cy][o.cx] = 'X';
    }
    const poolOdds = theme === 'grotto' ? 0.95 : theme === 'cavern' ? 0.75 : 0.3;
    if (caveish && o.w >= 5 && o.h >= 5 && rand() < poolOdds) {
      // a pool: knee-deep round the edge, waist-deep in the middle
      const rx = o.w / 2 - 0.6, ry = o.h / 2 - 0.6;
      for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) {
        if (g[y][x] !== F || busy.has(`${x},${y}`)) continue;
        const u = ((x + 0.5 - (o.x + o.w / 2)) / rx) ** 2 + ((y + 0.5 - (o.y + o.h / 2)) / ry) ** 2;
        // (a burrow's puddles are only ankle to knee deep; the drowned caves are lakes, deep nearly to the shore)
        if (theme === 'burrow') { if (u < 0.6) g[y][x] = 'w'; }
        else if (u < (theme === 'grotto' ? 0.55 : 0.3)) g[y][x] = 'W'; else if (u < (theme === 'grotto' ? 0.95 : 0.85)) g[y][x] = 'w';
      }
    }
    if (caveish && o.w >= 6 && rand() < 0.4) { const x = o.x + 1 + ri(0, o.w - 3), y = o.y + 1 + ri(0, o.h - 3); if (g[y][x] === F && !doorway(x, y)) g[y][x] = 'o'; }
  }
  // in the drowned caves the water runs on along the tunnels too
  if (theme === 'grotto') {
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      if (g[y][x] !== F || busy.has(`${x},${y}`) || rooms.some(o => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h)) continue;
      if (N4.some(([dx, dy]) => 'wW'.includes(g[y + dy][x + dx])) && rand() < 0.55) g[y][x] = 'w';
    }
  }
  // deep water always shelves: no sheer edge you could not climb out over
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g[y][x] === 'W' && N4.some(([dx, dy]) => !'#NTDUwW~'.includes(g[y + dy][x + dx]))) g[y][x] = 'w';
  // and no pillar or tomb may shut a part of the floor off: any that does goes
  for (let k = 0; k < 40; k++) {
    const d = bfs(g, start.c, start.r); let hit = null;
    for (let y = 1; y < H - 1 && !hit; y++) for (let x = 1; x < W - 1 && !hit; x++) {
      if (!'oOX'.includes(g[y][x])) continue;
      const near = N4.map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => !'#NTDUoOX'.includes(g[b][a]));
      if (near.some(([a, b]) => d[b][a] < Infinity) && near.some(([a, b]) => d[b][a] === Infinity)) hit = [x, y];
    }
    if (!hit) break;
    g[hit[1]][hit[0]] = F; delete bits.lift[hit[0] + ',' + hit[1]];
  }
  // the walls: burial niches, and torches (fewer the deeper you go)
  const wallCells = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (g[y][x] !== '#') continue;
    if (N4.some(([dx, dy]) => FLOORISH.has(g[y + dy][x + dx]))) wallCells.push([x, y]);
  }
  const niche = theme === 'catacomb' ? 0.22 : theme === 'crypt' ? 0.12 : 0;
  // (burial niches in the plain brick and stone only: the other rooms' walls have their own look)
  const plain = new Set(['brick', 'cobble', 'ashlar', 'mossy']), propAt = new Set(bits.props.map(p => `${Math.floor(p.x / 3)},${Math.floor(p.z / 3)}`));
  for (const [x, y] of wallCells) if (rand() < niche && N4.every(([dx, dy]) => g[y + dy][x + dx] === '#' || (plain.has(bits.look[`${x + dx},${y + dy}`]) && !propAt.has(`${x + dx},${y + dy}`)))) g[y][x] = 'N';
  const torches = Math.max(caveish ? 2 : 3, Math.round(rooms.length * (1.1 - depth * 0.08)));
  for (let k = 0, placed = 0; k < 400 && placed < torches; k++) {
    const [x, y] = wallCells[ri(0, wallCells.length - 1)];
    if (g[y][x] !== '#' && g[y][x] !== 'N') continue;
    let nearT = false;
    for (let yy = y - 3; yy <= y + 3; yy++) for (let xx = x - 3; xx <= x + 3; xx++) if (g[yy]?.[xx] === 'T') nearT = true;
    if (nearT) continue;
    if (N4.some(([dx, dy]) => propAt.has(`${x + dx},${y + dy}`)) && k < 200) continue;      // (not behind a bookcase)
    g[y][x] = 'T'; placed++;
  }
  // the dead: more, and tougher, the deeper you go; none in the room you arrive in
  dist = bfs(g, start.c, start.r);
  const floorCells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((g[y][x] === F || (caveish && 'wW'.includes(g[y][x]))) && dist[y][x] < Infinity) floorCells.push([x, y]);
  const nMon = Math.round(5 + depth * 2.2 + floorCells.length / 70);
  const weights = { skeleton: 4, zombie: 3,
    spider: 1.6 + depth * 0.1, ghoul: 1 + depth * 0.15, archer: 1.3, bloater: depth >= 3 ? 0.9 : 0, necro: depth >= 4 ? 0.45 : 0,
    // bats: a few in the brick halls, flocks in the rock below
    bat: theme === 'catacomb' || theme === 'crypt' ? 1.2 : 2.6 };
  const armourOdds = Math.min(0.45, Math.max(0, (depth - 2) * 0.07));
  const spawns = [];
  let necros = 0;
  const kinds = Object.keys(weights), wsum = kinds.reduce((s, k) => s + weights[k], 0);
  const pickKind = () => { let u = rand() * wsum; for (const k of kinds) { u -= weights[k]; if (u <= 0) return k; } return 'skeleton'; };
  // first the bands: about two in five of all that live here, each band together in one place, well apart from the others
  let placed = 0, mages = 0; const camps = [];
  const stands = (x, y) => g[y][x] === F && !busy.has(`${x},${y}`) && !spawns.some(q => q.c === x && q.r === y), open = (x, y) => dist[y]?.[x] < Infinity && !'DU'.includes(g[y][x]);
  for (let k = 0, men = rand() < 0.5; k < 600 && placed < nMon * 0.4 && floorCells.length; k++) {
    const [x, y] = floorCells[ri(0, floorCells.length - 1)];
    if (dist[y][x] < 10 || camps.some(q => Math.abs(q[0] - x) + Math.abs(q[1] - y) < 8 - (k > 300 ? 3 : 0))) continue;
    const mage = men && depth >= 3 && mages < 2 && rand() < 0.4 + depth * 0.06, who = band(rand, depth, men, mage), at = standing(x, y, who.length, stands, open);
    if (!at) continue;
    who.forEach((kind, i) => { const [a, b] = at[i]; spawns.push({ c: a, r: b, kind, armored: ARMOURABLE.has(kind) && rand() < armourOdds }); busy.add(`${a},${b}`); placed++; });
    if (mage) mages++;
    camps.push([x, y]); men = !men;
  }
  for (let k = 0; k < 2000 && placed < nMon; k++) {
    const [x, y] = floorCells[ri(0, floorCells.length - 1)];
    if (dist[y][x] < 7 || busy.has(`${x},${y}`)) continue;
    const kind = pickKind(), ch = g[y][x];
    const armored = ARMOURABLE.has(kind) && rand() < armourOdds;
    if (kind === 'necro' && ++necros > 2) continue;
    if (ch === 'w' || ch === 'W') { if (kind === 'bat') spawns.push({ c: x, r: y, kind }); else if (armored) continue; else if (kind === 'zombie') g[y][x] = '5'; else if (kind === 'skeleton') g[y][x] = '6'; else continue; }
    else if (ch !== F) continue;
    else if (T.mon[kind] && !armored) g[y][x] = T.mon[kind];
    else spawns.push({ c: x, r: y, kind, armored });
    busy.add(`${x},${y}`); placed++;
  }
  // something lives in the deep water: one in every deep pool (two in a big one), more of them further down
  const deep = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === 'W' && dist[y][x] < Infinity) deep.push([x, y]);
  const nLurk = Math.min(Math.round(deep.length / (theme === 'grotto' ? 6 : 9)), 2 + Math.floor(depth / 3));
  for (let k = 0, p = 0; k < 300 && p < nLurk && deep.length; k++) {
    const [x, y] = deep[ri(0, deep.length - 1)];
    if (dist[y][x] < 5 || busy.has(`${x},${y}`) || spawns.some(q => q.kind === 'lurker' && Math.abs(q.c - x) + Math.abs(q.r - y) < 3)) continue;
    spawns.push({ c: x, r: y, kind: 'lurker' }); busy.add(`${x},${y}`); p++;
  }
  if (T.bones) for (let k = 0; k < rooms.length / 2; k++) { const [x, y] = floorCells[ri(0, floorCells.length - 1)]; if (g[y][x] === F && !busy.has(`${x},${y}`)) g[y][x] = T.bones; }

  // what lies about: chests in the rooms, urns along the tunnels, the remains of those who came before
  const loot = [];
  const free = (x, y) => (g[y][x] === F || g[y][x] === T.bones) && !busy.has(`${x},${y}`) && !loot.some(l => l.c === x && l.r === y);
  const put = (x, y, kind) => { loot.push({ c: x, r: y, dx: (rand() - 0.5) * 1.2, dz: (rand() - 0.5) * 1.2, yaw: rand() * 6.28, kind, items: rollLoot(rand, depth, kind) }); };
  for (const o of rooms) {
    if (o === startRoom) continue;
    if (rand() < 0.55) { const cs = roomCells(o).filter(([x, y]) => free(x, y)); if (cs.length) { const [x, y] = cs[ri(0, cs.length - 1)]; put(x, y, 'chest'); } }
  }
  const nUrn = Math.round(floorCells.length / 45), nRem = Math.max(1, Math.round(3 - depth * 0.25));
  for (let k = 0, p = 0; k < 400 && p < nUrn; k++) { const [x, y] = floorCells[ri(0, floorCells.length - 1)]; if (free(x, y) && dist[y][x] > 3) { put(x, y, 'urn'); p++; } }
  for (let k = 0, p = 0; k < 400 && p < nRem; k++) { const [x, y] = floorCells[ri(0, floorCells.length - 1)]; if (free(x, y) && dist[y][x] > 8) { put(x, y, 'remains'); p++; } }
  // the treasure room by the way down always has a chest worth the walk
  if (exit) { const cs = roomCells(exit.room).filter(([x, y]) => free(x, y)); if (cs.length) { const [x, y] = cs[ri(0, cs.length - 1)]; put(x, y, 'chest'); } }

  return { depth: floorNo, theme, style: STYLE[theme], name: FLOOR_NAMES[theme], rows: g.map(r => r.join('')), start, exit: exit && { c: exit.c, r: exit.r }, loot, spawns, bits, inAt, outAt, F, rooms: rooms.map(o => ({ x: o.x, y: o.y, w: o.w, h: o.h, kind: o.kind })) };
}
