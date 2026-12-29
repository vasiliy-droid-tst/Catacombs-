// The kinds of rooms found below: each has its own walls and floor, its own height, its own light, and things
// standing in it. A floor (floors.js) deals them out from its seed. No Babylon here: only what goes where;
// level.js and props.js build it.
//   room: { x, y, w, h, cx, cy } in cells      F: the floor's own character
//   f: what the floor collects: look, roof, lift ({ 'c,r': value }), props [{ t, x, z, yaw, s }], glows [{ x, z, y, color, k }]
const N4 = [[0, -1], [0, 1], [1, 0], [-1, 0]];
const CELL = 3;
// what you bump into: round (r) or square (hx along its width, hz deep), up to h metres
export const PROP = {
  barrel: { r: 0.36, h: 0.95 }, crate: { hx: 0.38, hz: 0.38, h: 0.76 }, stack: { hx: 0.42, hz: 0.42, h: 1.5 }, shelf: { hx: 1.2, hz: 0.2, h: 2.3 }, table: { hx: 0.95, hz: 0.45, h: 0.8 },
  tomb: { hx: 0.6, hz: 1.2, h: 1.1 }, altar: { hx: 0.9, hz: 0.42, h: 1.0 }, pew: { hx: 1.0, hz: 0.25, h: 0.5 }, statue: { r: 0.42, h: 2.3 }, brazier: { r: 0.3, h: 1.0 }, bonepillar: { r: 0.5, h: 9 }, crystal: { r: 0.42, h: 1.4 }, ice: { r: 0.42, h: 1.4 }, cinder: { r: 0.42, h: 1.4 },
  shroom: { r: 0.18, h: 1.2 }, shrooms: null, bigshroom: { r: 0.3, h: 3.2 }, cart: { hx: 0.45, hz: 0.75, h: 0.95 }, bars: { hx: 0.48, hz: 0.05, h: 2.6 }, barside: { hx: 1.35, hz: 0.05, h: 2.6 }, heap: { r: 0.45, h: 0.5 }, candles: null, chains: null, carpet: null, rubble: null, column: { r: 0.4, h: 1.2 }, rack: { hx: 0.95, hz: 0.25, h: 1.6 },
};
export const KINDS = {
  // which looks (level.js) and how high (metres from floor to roof)
  chapel: { wall: 'fresco', roof: 4.7, min: 4 }, ossuary: { wall: 'ossuary', roof: 3.2, min: 3 }, cellar: { wall: 'cobble', roof: 2.8, min: 3 }, library: { wall: 'panel', roof: 3.6, min: 4 },
  prison: { wall: 'ashlar', roof: 3, min: 4 }, tombs: { wall: 'ashlar', roof: 5.4, min: 5 }, cistern: { wall: 'mossy', roof: 4.4, min: 5 }, treasury: { wall: 'marble', roof: 4.2, min: 4 }, niches: { wall: 'brick', roof: 3, min: 3 },
  mine: { wall: 'earth', roof: 4, min: 4 }, mushrooms: { wall: 'earth', roof: 4.3, min: 4 }, ruin: { wall: 'mossy', roof: 5, min: 5 }, crystals: { wall: 'cave', roof: 5, min: 4 }, temple: { wall: 'marble', roof: 5.2, min: 5 }, grove: { wall: 'cave', roof: 4.6, min: 4 }, natural: { wall: null, roof: 0, min: 3 },
};
export const PALETTE = {
  catacomb: ['chapel', 'ossuary', 'cellar', 'library', 'niches', 'prison', 'cistern'],
  crypt: ['tombs', 'treasury', 'chapel', 'cistern', 'ossuary', 'prison', 'library', 'tombs'],
  burrow: ['mine', 'mushrooms', 'ruin', 'natural', 'crystals', 'mine', 'mushrooms', 'ossuary'],
  grotto: ['crystals', 'grove', 'temple', 'natural', 'ruin', 'crystals', 'natural'],
};
// the tunnels between: they change every so often as you go
export const TUNNELS = { catacomb: ['brick', 'cobble', 'brick', 'mossy'], crypt: ['ashlar', 'mossy', 'ashlar', 'brick'], burrow: ['earth'], grotto: ['cave'] };

export const newBits = () => ({ look: {}, roof: {}, lift: {}, props: [], glows: [] });

// deal a kind to every room: no two alike side by side in the order they were dug, big kinds only where they fit
export function dealKinds(rooms, theme, rand) {
  const pal = PALETTE[theme] || ['niches'];
  let bag = [];
  for (const o of rooms) {
    if (bag.length < 2) { const b = pal.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } bag = bag.concat(b); }
    let i = bag.findIndex(k => Math.min(o.w, o.h) >= KINDS[k].min); if (i < 0) i = -1;
    o.kind = i < 0 ? (theme === 'burrow' || theme === 'grotto' ? 'natural' : 'niches') : bag.splice(i, 1)[0];
  }
}

// furnish one room. doorway(x, y): the cell lies just inside a way in; busy: cells already spoken for
export function furnish(o, g, F, f, rand, { doorway, busy, wet, rockFloor = null }) {
  const K = KINDS[o.kind], cells = [];
  for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) if (g[y][x] === F) cells.push([x, y]);
  const at = (x, y) => g[y]?.[x], isF = (x, y) => at(x, y) === F, free = (x, y) => isF(x, y) && !busy.has(`${x},${y}`) && !doorway(x, y);
  const mid = (x, y) => [(x + 0.5) * CELL, (y + 0.5) * CELL];
  const add = (t, x, z, yaw = 0, s = 1) => f.props.push({ t, x, z, yaw, s });
  const hold = (x, y) => busy.add(`${x},${y}`);
  for (const [x, y] of cells) { if (K.wall) f.look[`${x},${y}`] = K.wall; if (K.roof) f.roof[`${x},${y}`] = K.roof; }
  // cells with solid wall on one side: [x, y, dx, dy] (the wall lies towards dx, dy)
  const sides = []; for (const [x, y] of cells) if (free(x, y)) for (const [dx, dy] of N4) if (at(x + dx, y + dy) === '#') sides.push([x, y, dx, dy]);
  const facing = (dx, dy) => Math.atan2(-dx, -dy);      // a thing with its back to that wall
  const against = (t, [x, y, dx, dy], deep, off = 0, s = 1) => { const [mx, mz] = mid(x, y); add(t, mx + dx * (1.5 - deep) + dy * off, mz + dy * (1.5 - deep) + dx * off, facing(dx, dy), s); };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // (a cell in a corner has two walls: only one of them gets something)
  const oneEach = list => { const s = new Set(); return list.filter(([x, y]) => !s.has(`${x},${y}`) && s.add(`${x},${y}`)); };
  const [mx, mz] = mid(o.cx, o.cy);
  const glow = (color, k = 1.2, y = 2.2, x = mx, z = mz) => f.glows.push({ x, z, y, color, k });
  const pool = (deep = 0.62) => {
    const rx = o.w / 2 - 0.6, ry = o.h / 2 - 0.6; let n = 0;
    for (const [x, y] of cells) { if (!free(x, y)) continue;
      const u = ((x + 0.5 - (o.x + o.w / 2)) / rx) ** 2 + ((y + 0.5 - (o.y + o.h / 2)) / ry) ** 2;
      if (u < deep) { g[y][x] = 'w'; f.lift[`${x},${y}`] = wet; n++; } }
    return n;
  };
  switch (o.kind) {
    case 'chapel': {
      // the altar at one end, pews in rows before it, a red carpet up the middle
      const s = shuffle(sides.filter(([x, y, dx, dy]) => dx ? y === o.cy : x === o.cx))[0] || sides[0]; if (!s) break;
      const [ax, ay, dx, dy] = s; against('altar', s, 0.75); hold(ax, ay); against('candles', s, 0.75, 0, 1);
      const [axm, azm] = mid(ax, ay); glow([1, 0.72, 0.36], 1.5, 1.9, axm - dx * 0.3, azm - dy * 0.3);
      const len = dx ? o.w : o.h;
      for (let i = 1; i < len; i++) { const x = ax - dx * i, y = ay - dy * i; if (!isF(x, y)) break; const [px, pz] = mid(x, y); add('carpet', px, pz, dx ? Math.PI / 2 : 0);
        if (i >= 2) for (const e of [-1, 1]) { const qx = x + dy * e, qy = y + dx * e; if (free(qx, qy)) { const [wx, wz] = mid(qx, qy); for (const k of [-0.7, 0.7]) add('pew', wx + dx * k - dy * e * 0.1, wz + dy * k - dx * e * 0.1, Math.atan2(dx, dy)); hold(qx, qy); } } }
      for (const q of shuffle(oneEach(sides)).slice(0, 2)) if (free(q[0], q[1])) against('candles', q, 0.45);
      break;
    }
    case 'ossuary': {
      if (o.w >= 5 && o.h >= 5) { for (const [x, y] of [[o.x + 1, o.y + 1], [o.x + o.w - 2, o.y + 1], [o.x + 1, o.y + o.h - 2], [o.x + o.w - 2, o.y + o.h - 2]]) if (free(x, y)) { const [px, pz] = mid(x, y); add('bonepillar', px, pz); hold(x, y); } }
      else if (free(o.cx, o.cy) && o.w > 3 && o.h > 3) { add('bonepillar', mx, mz); hold(o.cx, o.cy); }
      const q = shuffle(oneEach(sides)); for (const s of q.slice(0, 3)) against('heap', s, 0.55, (rand() - 0.5) * 0.8, 0.9 + rand() * 0.5);
      if (q[3]) { against('candles', q[3], 0.4); const [px, pz] = mid(q[3][0], q[3][1]); glow([1, 0.62, 0.3], 0.9, 1.0, px + q[3][2], pz + q[3][3]); }
      break;
    }
    case 'cellar': {
      for (const s of shuffle(oneEach(sides)).slice(0, Math.ceil(sides.length * 0.55))) {
        const t = rand();
        if (t < 0.45) { against('barrel', s, 0.5, -0.8); against('barrel', s, 0.5, 0); if (rand() < 0.6) against('barrel', s, 0.52, 0.82); }
        else if (t < 0.7) { against('stack', s, 0.55, -0.5); against('crate', s, 0.5, 0.5); } else if (t < 0.88) against('rack', s, 0.35); else against('crate', s, 0.55, 0.3);
      }
      glow([1, 0.7, 0.4], 0.7, 2.2);
      break;
    }
    case 'library': {
      for (const s of oneEach(sides)) if (rand() < 0.75) against('shelf', s, 0.24);
      if (free(o.cx, o.cy)) { add('table', mx, mz, o.w > o.h ? 0 : Math.PI / 2); add('candles', mx, mz, 0, 0.8); hold(o.cx, o.cy); }
      glow([1, 0.74, 0.42], 1.3, 2.0);
      break;
    }
    case 'prison': {
      // cells along the longest wall: bars across the front (the doors stand open) and between them
      const by = {}; for (const s of sides) (by[s[2] + ',' + s[3]] ||= []).push(s);
      const row = Object.values(by).sort((a, b) => b.length - a.length)[0] || [];
      const deepEnough = row.length && (row[0][2] ? o.w : o.h) >= 4;
      if (deepEnough) row.sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([x, y, dx, dy], i) => {
        const [px, pz] = mid(x, y), wx = Math.abs(dy), wz = Math.abs(dx);
        // the front: a doorway in the middle
        for (const e of [-1, 1]) add('bars', px - dx * 1.45 + wx * 1.02 * e, pz - dy * 1.45 + wz * 1.02 * e, wx ? 0 : Math.PI / 2);
        if (i) add('barside', px + dx * 0.05 - wx * 1.5, pz + dy * 0.05 - wz * 1.5, wx ? Math.PI / 2 : 0);
        if (rand() < 0.6) against('chains', [x, y, dx, dy], 0.06, (rand() - 0.5));
        if (rand() < 0.35) against('heap', [x, y, dx, dy], 0.5, 0.6, 0.6);
      });
      break;
    }
    case 'tombs': {
      // a great tomb on a step in the middle, columns round it, cold fires in two corners
      for (const [x, y] of [[o.x + 1, o.y + 1], [o.x + o.w - 2, o.y + 1], [o.x + 1, o.y + o.h - 2], [o.x + o.w - 2, o.y + o.h - 2]]) if (free(x, y)) { g[y][x] = F === '.' ? '.' : F === 'l' ? 'O' : 'o'; if (F !== '.') hold(x, y); }
      if (F === 'l' && free(o.cx, o.cy)) { g[o.cy][o.cx] = 'X'; f.lift[`${o.cx},${o.cy}`] = 0.3; hold(o.cx, o.cy); }
      const q = shuffle(oneEach(sides)).slice(0, 2); for (const s of q) { against('brazier', s, 0.6, 0, -1); const [px, pz] = mid(s[0], s[1]); glow([0.32, 0.6, 1], 1.4, 1.5, px + s[2] * 0.8, pz + s[3] * 0.8); }
      break;
    }
    case 'cistern': case 'ruin': case 'temple': {
      const natural = o.kind !== 'cistern'; if (o.kind !== 'ruin' || rand() < 0.6) pool(natural ? 0.45 : 0.62);
      for (const [x, y] of [[o.x + 1, o.y + 1], [o.x + o.w - 2, o.y + 1], [o.x + 1, o.y + o.h - 2], [o.x + o.w - 2, o.y + o.h - 2]]) if (free(x, y)) {
        const [px, pz] = mid(x, y);
        if (o.kind === 'ruin' && rand() < 0.5) { add('column', px, pz, rand() * 6); add('rubble', px + 0.8, pz + 0.3, rand() * 6); } else if (F === 'd') g[y][x] = 'o'; else if (F === 'l') g[y][x] = 'O'; else add('column', px, pz, 0, 1); hold(x, y);
      }
      if (o.kind === 'temple') { const q = shuffle(oneEach(sides)).filter(s => free(s[0], s[1])).slice(0, 4); for (const s of q) against('statue', s, 0.6); glow([1, 0.72, 0.3], 1.4, 3); }
      else glow(o.kind === 'ruin' ? [0.6, 0.8, 0.5] : [0.32, 0.78, 0.62], 1.0, 1.6);
      break;
    }
    case 'treasury': {
      for (const s of shuffle(oneEach(sides)).slice(0, 5)) against('statue', s, 0.6);
      const q = shuffle(oneEach(sides)).slice(5, 7); for (const s of q) against('brazier', s, 0.6);
      glow([1, 0.76, 0.34], 1.6, 2.8);
      break;
    }
    case 'mine': {
      const q = shuffle(oneEach(sides)); if (q[0]) { against('cart', q[0], 1.0, 0); hold(q[0][0], q[0][1]); }
      for (const s of q.slice(1, 4)) rand() < 0.5 ? against('crate', s, 0.6, 0.4) : (against('barrel', s, 0.6, -0.4), against('rubble', s, 0.7, 0.7));
      glow([1, 0.66, 0.32], 1.1, 2.4);
      break;
    }
    case 'mushrooms': case 'grove': {
      const teal = o.kind === 'mushrooms' ? [0.25, 0.9, 0.75] : [0.45, 0.6, 1], q = shuffle(oneEach(sides)); if (o.kind === 'grove') pool(0.4);
      for (const s of q.slice(0, Math.ceil(q.length * 0.7))) if (isF(s[0], s[1])) { against('shrooms', s, 0.6, (rand() - 0.5) * 1.4, 0.8 + rand() * 0.7); if (rand() < 0.45) against('shroom', s, 0.75, (rand() - 0.5) * 1.2, 0.9 + rand() * 0.9); }
      glow(teal, 1.5, 1.4);
      break;
    }
    case 'crystals': {
      const col = rand() < 0.5 ? [0.62, 0.36, 1] : [0.3, 0.7, 1], q = shuffle(oneEach(sides)); if (rand() < 0.5) pool(0.4);
      for (const s of q.slice(0, Math.ceil(q.length * 0.5))) if (isF(s[0], s[1])) against('crystal', s, 0.6, (rand() - 0.5) * 1.2, (0.8 + rand() * 0.8) * (col[0] > 0.5 ? 1 : -1));
      glow(col, 1.6, 1.5);
      break;
    }
    default: if (K.wall) { for (const s of shuffle(oneEach(sides)).slice(0, 2)) if (rand() < 0.6) against('heap', s, 0.55, 0, 0.8); }
  }
}
// what each thing standing about blocks, in world metres: { 'c,r': [solid] }, y from the floor it stands on
export function solidsOf(props, groundAt, into = {}) {
  const put = (s, x0, z0, x1, z1) => { for (let r = Math.floor(z0 / CELL); r <= Math.floor(z1 / CELL); r++) for (let c = Math.floor(x0 / CELL); c <= Math.floor(x1 / CELL); c++) (into[c + ',' + r] ||= []).push(s); };
  for (const p of props) {
    const k = PROP[p.t]; if (!k) continue;
    const y0 = groundAt(p.x, p.z), y1 = y0 + k.h, s = Math.abs(p.s);
    if (k.r) { const r = k.r * Math.min(1.3, s); put({ x: p.x, z: p.z, r, y0, y1, p }, p.x - r, p.z - r, p.x + r, p.z + r); }
    else { const side = Math.abs(Math.sin(p.yaw)) > 0.7, hx = side ? k.hz : k.hx, hz = side ? k.hx : k.hz, q = { x0: p.x - hx, z0: p.z - hz, x1: p.x + hx, z1: p.z + hz, y0, y1, p }; put(q, q.x0, q.z0, q.x1, q.z1); }
  }
  return into;
}
