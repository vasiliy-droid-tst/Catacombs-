// Barred rooms and levers: gjs -m tests/levers.js [first seed] [how many]
const R = import.meta.url.replace('tests/levers.js', 'js/'), M = await import(R + 'map.js'), { makeFreeWorld } = await import(R + 'freeplan.js'), S = await import(R + 'secrets.js'), C = await import(R + 'climb.js'), T = await import(R + 'traps.js'), L = await import(R + 'levers.js');
const [from = 7, n = 3] = ARGV.map(Number), out = { floors: 0, gates: 0, hands: 0, drawings: 0, levers: {}, near: 99, ms: 0 }; let bad = 0; const wrong = (...a) => { bad++; print('WRONG', ...a); };
for (let s = from; s < from + n; s++) for (const first of [1, 6, 11, 16]) {
  M.setCell(1); const make = () => { const w = makeFreeWorld(s, first), level = { ...M.parseMap(w.rows, w.extra), world: w }; C.addShelves(w, s, level); S.addSecrets(w, s, level); T.addTraps(w, s, level); const t = Date.now(); L.addLevers(w, s); out.ms = Math.max(out.ms, Date.now() - t); return { w, level }; };
  const { w, level } = make(), F = w.free; if (s === from) { const b = make().w; if (JSON.stringify([b.levers, b.gates]) !== JSON.stringify([w.levers, w.gates])) wrong('two screens differ', s, first); }
  for (const p of w.parts) if (!(w.yard && p.zone === 1) && p.zone <= 7) out.floors++;
  const sg = w.parts[0].start;
  for (const d of w.doors) if (d.how === 'gate') { out.gates++; if (d.free) out.hands++; const c = w.down; if (c && M.lineOfSight(level, d.x + d.nx, d.z + d.nz, d.x - d.nx * 1.7, d.z - d.nz * 1.7)) wrong('gate stands open', s, first); }
  for (const l of w.levers) { const x = l.x + l.nx, z = l.z + l.nz; if (F.wall(x, z) < 0.35 || !(w.far(x, z) < 1e6) || F.part(x, z).secret) wrong('cannot stand at a lever', s, first, l.id); for (const T of w.traps) if (Math.hypot(T.x - l.x, T.z - l.z) < 1.7) wrong('a lever over a trap', s, first); }
  for (const g of w.gates) {
    out.levers[g.order.length] = (out.levers[g.order.length] || 0) + 1; if (g.sign) out.drawings++; const ls = g.order.map(i => w.levers[i]); if (new Set(ls.map(l => l.sign)).size !== ls.length) wrong('two levers with one sign'); for (const a of ls) { out.near = Math.min(out.near, Math.hypot(a.x - w.doors[g.door].x, a.z - w.doors[g.door].z)); }
    if (ls.length > 1) { const [a, b] = g.order; if (L.judge(w, b) !== 'wrong') wrong('the second lever first is right'); L.pull(w, a, L.judge(w, a)); if (g.pulled.length !== 1 || L.judge(w, a)) wrong('a pulled lever can be pulled again'); if (ls.length > 2) { const c = g.order[2]; L.pull(w, c, L.judge(w, c)); } else L.pull(w, b, 'wrong'); if (g.pulled.length || w.levers[a].on) wrong('they did not spring back'); }
    let r; for (const i of g.order) { r = L.judge(w, i); L.pull(w, i, r); } if (r !== 'done') wrong('the right order does not open it', s, first, r);
    S.openDoor(w, level, g.door); const q = w.secrets[w.doors[g.door].secret]; const c = M.navCell(level, q.x, q.z), f = M.flowField(level, c.c, c.r, 900), d = w.doors[g.door], o = M.navCell(level, d.x + d.nx * 1.1, d.z + d.nz * 1.1); if (!(f[o.r]?.[o.c] < 60)) wrong('no way into the room', s, first);
  }
}
print(JSON.stringify(out)); print(bad ? bad + ' went wrong' : 'the levers are sound');
