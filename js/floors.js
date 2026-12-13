// The floors of the catacombs. Floor 1 is the hand-built level in map.js; every floor below it is carved from a
// seed (so co-op partners build the same one): rooms joined by tunnels, in one of three kinds that take turns
// going down: burial catacombs, pillared crypts with tombs, and flooded caverns. Deeper floors are bigger, darker
// and fuller of the dead, with richer treasure and fewer supplies. No Babylon here (tested in node).
import { MAP } from './map.js';
import { rollLoot } from './items.js';

export const THEMES = ['catacomb', 'crypt', 'cavern'];
export const BOSS_EVERY = 5;                 // a great foe waits at the bottom of every fifth floor
export const isBossFloor = depth => depth > 1 && depth % BOSS_EVERY === 0;
export const themeOf = depth => depth === 0 || isBossFloor(depth) ? 'hall' : depth <= 1 ? 'first' : THEMES[(depth - 2) % 3];
export const FLOOR_NAMES = { first: 'The old catacombs', catacomb: 'Burial tunnels', crypt: 'The crypts', cavern: 'Flooded caverns', hall: 'The Gilded Hall', rush: 'The Proving Ground' };
// monsters that the map characters can't spell (the newer kinds, and armoured versions of the old) are listed apart:
// spawns: [{ c, r, kind, armored, yaw }]
const ARMOURABLE = new Set(['skeleton', 'zombie', 'goblin', 'brute', 'archer', 'ghoul']);
const CH = {
  catacomb: { floor: '.', mon: { skeleton: 'S', zombie: 'Z', goblin: 'G', brute: 'H' }, bones: 'B' },
  crypt: { floor: 'l', mon: { skeleton: 's', zombie: 'z', goblin: 'g', brute: 'h' }, bones: 'b' },
  cavern: { floor: 'd', mon: { skeleton: '1', zombie: '2', goblin: '3', brute: '4' }, bones: null },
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
  const open = (x, y) => y >= 0 && x >= 0 && y < H && x < W && !'#NTDUOoX~'.includes(g[y][x]);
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
function firstFloor(seed) {
  const rand = rng(seed ^ 0x51ed);
  const rows = MAP, g = rows.map(r => r.split(''));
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
      loot.push({ c, r, dx: (rand() - 0.5) * 1.4, dz: (rand() - 0.5) * 1.4, yaw: rand() * 6.28, kind, items: rollLoot(rand, 1, kind) });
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
  return { depth: 1, theme: 'first', name: FLOOR_NAMES.first, rows, start, exit, loot, spawns };
}

// the Gilded Hall: a round arena under a high roof, pillars round its edge, the knight waiting in the middle; an
// antechamber with supplies before it, the way down behind it (it opens when the knight falls).
// rush: the arena alone, for the boss rush (main.js brings in each foe).
function hallFloor(seed, depth, rush) {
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
    g[cy + 14][cx] = 'U';
    start = { c: cx, r: cy + 12 };
    put(cx - 2, cy + 10, 'chest', 'cache'); put(cx + 2, cy + 10, 'remains');
    put(cx - 2, cy + 13, 'urn'); put(cx + 2, cy + 13, 'urn');
    for (let y = cy + 9; y <= cy + 14; y++) for (const x of [cx - 3, cx + 3]) if (g[y][x] === '#' && rand() < 0.5) g[y][x] = 'N';
    g[cy + 10][cx + 3] = 'T'; g[cy + 10][cx - 3] = 'T';
    spawns.push({ c: cx, r: cy - 1, kind: 'knight', yaw: 0, boss: true });
  }
  for (let k = 0; k < 6; k++) { const a = rand() * 6.28, d = 2 + rand() * 3, x = Math.round(cx + Math.sin(a) * d), y = Math.round(cy + Math.cos(a) * d); if (g[y][x] === F && !(x === cx && Math.abs(y - cy) < 2)) g[y][x] = 'b'; }
  return { depth, theme: 'hall', name: FLOOR_NAMES[rush ? 'rush' : 'hall'], rows: g.map(r => r.join('')), start, exit: rush ? null : { c: cx, r: cy - 6 }, loot, spawns, boss: !rush, arena: { c: cx, r: cy } };
}

export function makeFloor(seed, depth) {
  if (depth === 0) return hallFloor(seed, 0, true);
  if (depth <= 1) return firstFloor(seed);
  if (isBossFloor(depth)) return hallFloor(seed, depth, false);
  const rand = rng((seed * 7919 + depth * 104729) >>> 0);
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const theme = themeOf(depth), T = CH[theme], F = T.floor;
  const W = Math.min(25 + depth * 4, 49), H = W;
  const g = Array.from({ length: H }, () => new Array(W).fill('#'));
  // rooms, kept apart by solid rock
  const rooms = [], want = Math.round(W * H / 85);
  for (let k = 0; k < 600 && rooms.length < want; k++) {
    const big = theme === 'cavern' ? 2 : 0;
    const w = ri(3 + big, 6 + big), h = ri(3 + big, 6 + big), x = ri(2, W - w - 2), y = ri(2, H - h - 2);
    if (rooms.some(o => x < o.x + o.w + 2 && o.x < x + w + 2 && y < o.y + o.h + 2 && o.y < y + h + 2)) continue;
    rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) });
  }
  for (const o of rooms) {
    for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) {
      if (theme === 'cavern') {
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
  const startRoom = rooms.reduce((a, o) => Math.hypot(o.cx - corner[0], o.cy - corner[1]) < Math.hypot(a.cx - corner[0], a.cy - corner[1]) ? o : a);
  const start = { c: startRoom.cx, r: startRoom.cy };
  let dist = bfs(g, start.c, start.r);
  const roomCells = o => { const cs = []; for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) if (g[y][x] === F) cs.push([x, y]); return cs; };
  const byFar = [...rooms].sort((a, b) => dist[b.cy][b.cx] - dist[a.cy][a.cx]);
  let exit = null;
  for (const o of byFar) { if (o === startRoom) continue; exit = stairSpot(g, roomCells(o), rand); if (exit) { exit.room = o; break; } }
  const up = stairSpot(g, roomCells(startRoom), rand);
  if (exit) g[exit.r][exit.c] = 'D';
  if (up) g[up.r][up.c] = 'U';

  // furnishing the rooms
  const busy = new Set([`${start.c},${start.r}`]);
  if (exit) busy.add(`${exit.fc},${exit.fr}`);
  if (up) busy.add(`${up.fc},${up.fr}`);
  // keep the cells just inside every doorway clear, so nothing blocks a way in
  const doorway = (x, y) => N4.some(([dx, dy]) => g[y + dy]?.[x + dx] === F && !rooms.some(o => x + dx >= o.x && x + dx < o.x + o.w && y + dy >= o.y && y + dy < o.y + o.h));
  for (const o of rooms) {
    if (o === startRoom) continue;
    if (theme === 'crypt' && o.w >= 5 && o.h >= 5) {
      for (const [x, y] of [[o.x + 1, o.y + 1], [o.x + o.w - 2, o.y + 1], [o.x + 1, o.y + o.h - 2], [o.x + o.w - 2, o.y + o.h - 2]])
        if (g[y][x] === F && !doorway(x, y) && !busy.has(`${x},${y}`)) g[y][x] = 'O';
      if (g[o.cy][o.cx] === F && !busy.has(`${o.cx},${o.cy}`)) g[o.cy][o.cx] = 'X';
    }
    if (theme === 'cavern' && o.w >= 5 && o.h >= 5 && rand() < 0.75) {
      // a pool: knee-deep round the edge, waist-deep in the middle
      const rx = o.w / 2 - 0.6, ry = o.h / 2 - 0.6;
      for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) {
        if (g[y][x] !== F || busy.has(`${x},${y}`)) continue;
        const u = ((x + 0.5 - (o.x + o.w / 2)) / rx) ** 2 + ((y + 0.5 - (o.y + o.h / 2)) / ry) ** 2;
        if (u < 0.3) g[y][x] = 'W'; else if (u < 0.85) g[y][x] = 'w';
      }
    }
    if (theme === 'cavern' && o.w >= 6 && rand() < 0.4) { const x = o.x + 1 + ri(0, o.w - 3), y = o.y + 1 + ri(0, o.h - 3); if (g[y][x] === F && !doorway(x, y)) g[y][x] = 'o'; }
  }
  // the walls: burial niches, and torches (fewer the deeper you go)
  const wallCells = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (g[y][x] !== '#') continue;
    if (N4.some(([dx, dy]) => FLOORISH.has(g[y + dy][x + dx]))) wallCells.push([x, y]);
  }
  const niche = theme === 'catacomb' ? 0.22 : theme === 'crypt' ? 0.12 : 0;
  for (const [x, y] of wallCells) if (rand() < niche) g[y][x] = 'N';
  const torches = Math.max(theme === 'cavern' ? 2 : 3, Math.round(rooms.length * (1.1 - depth * 0.08)));
  for (let k = 0, placed = 0; k < 400 && placed < torches; k++) {
    const [x, y] = wallCells[ri(0, wallCells.length - 1)];
    if (g[y][x] !== '#' && g[y][x] !== 'N') continue;
    let nearT = false;
    for (let yy = y - 3; yy <= y + 3; yy++) for (let xx = x - 3; xx <= x + 3; xx++) if (g[yy]?.[xx] === 'T') nearT = true;
    if (nearT) continue;
    g[y][x] = 'T'; placed++;
  }
  // the dead: more, and tougher, the deeper you go; none in the room you arrive in
  dist = bfs(g, start.c, start.r);
  const floorCells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((g[y][x] === F || (theme === 'cavern' && 'wW'.includes(g[y][x]))) && dist[y][x] < Infinity) floorCells.push([x, y]);
  const nMon = Math.round(5 + depth * 2.2 + floorCells.length / 70);
  const weights = { skeleton: 4, zombie: 3, goblin: 2 + depth * 0.3, brute: 0.35 * (depth - 1),
    spider: 1.6 + depth * 0.1, ghoul: 1 + depth * 0.15, archer: 1.3, bloater: depth >= 3 ? 0.9 : 0, necro: depth >= 4 ? 0.45 : 0 };
  const armourOdds = Math.min(0.45, Math.max(0, (depth - 2) * 0.07));
  const spawns = [];
  let necros = 0;
  const kinds = Object.keys(weights), wsum = kinds.reduce((s, k) => s + weights[k], 0);
  const pickKind = () => { let u = rand() * wsum; for (const k of kinds) { u -= weights[k]; if (u <= 0) return k; } return 'skeleton'; };
  for (let k = 0, placed = 0; k < 2000 && placed < nMon; k++) {
    const [x, y] = floorCells[ri(0, floorCells.length - 1)];
    if (dist[y][x] < 7 || busy.has(`${x},${y}`)) continue;
    const kind = pickKind(), ch = g[y][x];
    const armored = ARMOURABLE.has(kind) && rand() < armourOdds;
    if (kind === 'necro' && ++necros > 2) continue;
    if (ch === 'w' || ch === 'W') { if (armored) continue; if (kind === 'zombie') g[y][x] = '5'; else if (kind === 'skeleton') g[y][x] = '6'; else continue; }
    else if (ch !== F) continue;
    else if (T.mon[kind] && !armored) g[y][x] = T.mon[kind];
    else spawns.push({ c: x, r: y, kind, armored });
    busy.add(`${x},${y}`); placed++;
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

  return { depth, theme, name: FLOOR_NAMES[theme], rows: g.map(r => r.join('')), start, exit: exit && { c: exit.c, r: exit.r }, loot, spawns };
}
