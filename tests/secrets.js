// Secret rooms and passages: gjs -m tests/secrets.js [first seed] [how many]. Hidden until opened, the same for everyone, and walkable after.
const R = import.meta.url.replace('tests/secrets.js', 'js/'), M = await import(R + 'map.js'), { makeFreeWorld } = await import(R + 'freeplan.js'), S = await import(R + 'secrets.js'), C = await import(R + 'climb.js'), P = await import(R + 'physics.js');
const [from = 7, n = 3] = ARGV.map(Number), T = { floors: {}, how: {}, ms: 0 }; let bad = 0; const wrong = (...a) => { bad++; print('WRONG', ...a); };
for (let s = from; s < from + n; s++) for (const first of [1, 6, 11, 16]) {
  M.setCell(1); const make = () => { const w = makeFreeWorld(s, first), level = { ...M.parseMap(w.rows, w.extra), world: w }; C.addShelves(w, s, level); const before = level.grid.map(r => r.join('')).join(); const t0 = Date.now(); S.addSecrets(w, s, level); T.ms = Math.max(T.ms, Date.now() - t0); return { w, level, before }; };
  const { w, level, before } = make(), F = w.free;
  if (level.grid.map(r => r.join('')).join() !== before) wrong('the net changed before anything was opened', s, first);
  if (s === from) { const b = make().w; if (JSON.stringify(b.doors) !== JSON.stringify(w.doors) || JSON.stringify(b.secrets.map(q => q.loot)) !== JSON.stringify(w.secrets.map(q => q.loot))) wrong('two screens differ', s, first); }
  for (const z of [1, 3, 5, 7]) if (z > 1 || first > 1) { const l = w.secrets.filter(q => q.zone === z).map(q => q.kind).sort().join('+') || 'none'; T.floors[l] = (T.floors[l] || 0) + 1; }
  const walk = (a, b) => { const e = { x: a[0], z: a[1], r: 0.32, h: M.heightAt(level, ...a), grounded: true }; for (let i = 0; i < 400 && Math.hypot(b[0] - e.x, b[1] - e.z) > 0.5; i++) { const l = Math.hypot(b[0] - e.x, b[1] - e.z); P.moveBody(level, e, (b[0] - e.x) / l * 0.07, (b[1] - e.z) / l * 0.07); e.h = M.heightAt(level, e.x, e.z); } return Math.hypot(b[0] - e.x, b[1] - e.z) <= 0.5; };
  const start = w.parts[0].start;
  for (const q of w.secrets) {
    const D = w.doors.filter(d => d.secret === q.i), out = d => [d.x + d.nx * 1.1, d.z + d.nz * 1.1], inn = d => [d.x - d.nx * 1.7, d.z - d.nz * 1.7];
    for (const d of D) {
      T.how[d.how] = (T.how[d.how] || 0) + 1; const say = [s, first, 'zone', q.zone, q.kind, d.how, d.look, d.x.toFixed(1), d.z.toFixed(1)].join(' ');
      if (walk(out(d), inn(d)) || walk(inn(d), out(d))) wrong('walked through a closed door', say);
      if (M.lineOfSight(level, ...out(d), ...inn(d))) wrong('seen through a closed door', say);
      if (F.wall(d.x + d.nx, d.z + d.nz) < 0.3) wrong('nowhere to stand before it', say);
      S.openDoor(w, level, d.id);
      if (!walk(out(d), inn(d)) || !walk(inn(d), out(d))) wrong('cannot walk through', say);
      if (!M.lineOfSight(level, ...out(d), ...inn(d))) wrong('cannot see through', say);
    }
    for (const l of q.loot) if (F.wall(l.x, l.z) < 0.3) wrong('loot in the wall', q.kind, F.wall(l.x, l.z).toFixed(2));
    if (F.zone(q.x, q.z) !== q.zone || level.zone[Math.floor(q.z) * level.W + Math.floor(q.x)] !== q.zone) wrong('its floor is not known', s, first, q.zone);
    const c = M.navCell(level, q.x, q.z), f = M.flowField(level, c.c, c.r, 900), o = M.navCell(level, ...out(D[0])); if (!(f[o.r]?.[o.c] < 60)) wrong('monsters find no way in', s, first, q.zone, q.kind, f[o.r]?.[o.c]);
    if (q.kind === 'way') { const c1 = M.navCell(level, ...out(D[1])), ff = M.flowField(level, o.c, o.r, 900); if (!(ff[c1.r]?.[c1.c] < 40)) wrong('no way through the passage', s, first); }
  }
}
print(JSON.stringify(T)); print(bad ? bad + ' went wrong' : 'the secrets are sound');
