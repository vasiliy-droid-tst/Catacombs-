// Traps: gjs -m tests/traps.js [first seed] [how many]. The same for everyone, always with room to get past or a way to see them, never where you arrive.
const R = import.meta.url.replace('tests/traps.js', 'js/'), M = await import(R + 'map.js'), { makeFreeWorld } = await import(R + 'freeplan.js'), S = await import(R + 'secrets.js'), C = await import(R + 'climb.js'), T = await import(R + 'traps.js');
const [from = 7, n = 3] = ARGV.map(Number), out = { floors: {}, kinds: {}, few: 0, ms: 0 }; let bad = 0; const wrong = (...a) => { if (bad++ < 12) print('WRONG', ...a); };
for (let s = from; s < from + n; s++) for (const first of [1, 6, 11, 16]) {
  M.setCell(1); const make = () => { const w = makeFreeWorld(s, first), l = { ...M.parseMap(w.rows, w.extra), world: w }; C.addShelves(w, s, l); S.addSecrets(w, s, l); const t0 = Date.now(); T.addTraps(w, s, l); out.ms = Math.max(out.ms, Date.now() - t0); return w; };
  const w = make(), F = w.free; if (s === from && JSON.stringify(make().traps) !== JSON.stringify(w.traps)) wrong('two screens differ', s, first);
  for (const p of w.parts) {
    const l = w.traps.filter(t => t.zone === p.zone); if (p.surface || p.arena) { if (l.length) wrong('a trap where none should be', s, p.depth); continue; }
    const k = p.depth; (out.floors[k] ||= []).push(l.length); if (l.length < 2) out.few++;
    for (const t of l) { out.kinds[t.kind] = (out.kinds[t.kind] || 0) + 1; if (Math.hypot(p.start.c - t.x, p.start.r - t.z) < 6) wrong('at the foot of the stairs', s, k); if (F.wall(t.x, t.z) < 1.1) wrong('in a wall', s, k);
      if (!T.sets(t, t.x, t.z, t.h, false, 0) || !T.strikes(t, t.x, t.z, t.h)) wrong('does nothing', t.kind); if (t.kind !== 'rock' && T.sets(t, t.x, t.z, t.h, true, 0)) wrong('cannot be crept over', t.kind); if (T.sets(t, t.x, t.z, t.h + 0.4, false, 0.4)) wrong('cannot be jumped', t.kind);
      if (t.kind === 'darts' && F.wall(t.wx, t.wz) > 0.1) wrong('darts from the air', s, k); }
  }
}
for (const k in out.floors) out.floors[k] = out.floors[k].join(' '); print(JSON.stringify(out)); print(bad ? bad + ' went wrong' : 'the traps are sound');
