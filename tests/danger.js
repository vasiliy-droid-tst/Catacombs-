// How dangerous every floor is, over a few games: gjs -m tests/danger.js [first seed] [how many]. Every line should be a little above the last
// (floors 5, 10, 15... hold only the great foe). Fails when a floor is easier than the one above, or much harder.
const R = import.meta.url.replace('tests/danger.js', 'js/'), M = await import(R + 'map.js'), { threat, budget } = await import(R + 'danger.js'), { makeFreeWorld } = await import(R + 'freeplan.js'), { makeWorld } = await import(R + 'world.js');
const [from = 7, n = 8] = ARGV.map(Number), T = {};
for (let s = from; s < from + n; s++) for (const first of [1, 6, 11, 16]) {
  const free = first < 11, c = free ? 1 : 3; M.setCell(c); const w = free ? makeFreeWorld(s, first) : makeWorld(s, first, false);
  for (const p of w.parts) { const t = T[p.depth] ||= { men: 0, sum: 0, peak: 0, n: 0 }, l = p.monsters.filter(m => m.kind !== 'knight').map(m => ({ x: m.c * c, z: m.r * c, v: threat(m.kind, m.armored, p.depth) })); t.n++; t.men += l.length; t.sum += l.reduce((q, b) => q + b.v, 0); t.peak += Math.max(0, ...l.map(a => l.filter(b => Math.hypot(a.x - b.x, a.z - b.z) < 9).reduce((q, b) => q + b.v, 0))); }
}
let was = 0, bad = 0; for (const d in T) { const t = T[d], sum = t.sum / t.n; if (d % 5 === 0) { print(d.padStart(2), 'the great foe'); continue; } const ok = sum > was && (d < 3 || sum < was * 1.35); if (!ok) bad++; print(d.padStart(2), 'foes', (t.men / t.n).toFixed(1), 'danger', sum.toFixed(1), 'meant', budget(+d).toFixed(1), 'biggest group', (t.peak / t.n).toFixed(1), ok ? '' : '<-- OUT OF LINE'); was = sum; }
print(bad ? bad + ' floors out of line' : 'every floor a little harder than the last');
