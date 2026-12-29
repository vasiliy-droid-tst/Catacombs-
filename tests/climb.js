// Climbing on real floors: gjs -m tests/climb.js [first seed] [how many]. Walls, cliffs, random hands, and every rock shelf must be reachable.
const R = import.meta.url.replace('tests/climb.js', 'js/'), M = await import(R + 'map.js'), { makeFreeWorld } = await import(R + 'freeplan.js'), C = await import(R + 'climb.js');
const [from = 7, n = 2] = ARGV.map(Number), DT = 1 / 60; let bad = 0; const T = { spots: 0, higher: [], over: 0, stuck: 0, wild: 0, shelves: {}, reached: 0, missed: 0 };
for (let s = from; s < from + n; s++) for (const first of [1, 6, 11]) {
  M.setCell(1); const w = makeFreeWorld(s, first), level = { ...M.parseMap(w.rows, w.extra), world: w }; { const t0 = Date.now(); C.addShelves(w, s, level); T.ms = Math.max(T.ms || 0, Date.now() - t0); } const F = level.free; let seed = s * 77 + first; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const wrong = (b, why) => { if (bad++ < 8) print('WRONG', why, 'seed', s, 'floors', first, JSON.stringify([b.x, b.z, b.h].map(v => +v.toFixed(2))), 'rim', F.rim(b.x, b.z).toFixed(2), 'ground', F.ground(b.x, b.z).toFixed(2)); };
  const sound = (b, why) => { if (F.rim(b.x, b.z) < b.r - 0.06 || b.h < M.heightAt(level, b.x, b.z) - 0.35 || !Number.isFinite(b.h)) { wrong(b, why); return false; } return true; };
  // straight up from the foot of a wall or a cliff
  for (let i = 0; i < 60000 && T.spots < (s - from + 1) * 900; i++) {
    const x = rnd() * F.W, z = rnd() * F.H; if (F.rim(x, z) < 0.34 || F.wall(x, z) > 6) continue; const b = { x, z, r: 0.32, h: M.heightAt(level, x, z) }, a = rnd() * 6.28; if (b.h < -50) continue;
    const c = C.canClimb(level, b, Math.sin(a), Math.cos(a)); if (!c || c === 'slick') continue; T.spots++; const h0 = b.h; let st = 'on', top = 0;
    for (let k = 0; k < 900; k++) { st = C.climbStep(level, b, 1, 0, DT); if (typeof st === 'object' || st === 'over' || st === 'lost') break; if (st === 'top' && ++top > 30) break; if (!sound(b, 'climbing')) break; }
    if (st === 'over') T.over++; if (b.h - h0 < 0.4) T.stuck++; T.higher.push(b.h - h0);
    // any which way
    const q = { x, z, r: 0.32, h: h0 }; for (let k = 0; k < 40; k++) { const u = Math.round(rnd() * 2 - 0.7), v = Math.round(rnd() * 2 - 1); let r; for (let j = 0; j < 20; j++) { r = C.climbStep(level, q, u, v, DT); if (typeof r === 'object' || r === 'over' || r === 'lost' || r === 'ground') break; if (!sound(q, 'any which way')) { k = 99; break; } } if (r !== 'on' && r !== 'top') break; } T.wild++;
  }
  // every shelf: from the floor beside it, up and over
  for (const sh of w.shelves) {
    T.shelves[first + '/' + sh.zone] = (T.shelves[first + '/' + sh.zone] || 0) + 1; let ok = false;
    for (const e of [-1, 1]) { const p = F.against(sh.x - sh.nz * e * 2.1, sh.z + sh.nx * e * 2.1, 0.45), b = { x: p.x, z: p.z, r: 0.32, h: M.heightAt(level, p.x, p.z) }; let t = 0, r; for (; t < 9; t += DT) { const up = b.h < sh.h - 0.9 ? 1 : 0; r = C.climbStep(level, b, up, up ? 0 : -e, DT); if (typeof r === 'object' || r === 'lost') break; } if (typeof r === 'object') { ok = true; if (C.floorUnder(level, r.x, r.z, sh.h) !== sh.h || F.wall(r.x, r.z) < 0.33) wrong({ x: r.x, z: r.z, h: sh.h }, 'pulled up beside the shelf, not onto it'); T.slow = Math.max(T.slow || 0, t); } }
    ok ? T.reached++ : (T.missed++, print('shelf out of reach', s, first, sh.zone, sh.x.toFixed(1), sh.z.toFixed(1)));
  }
}
const H = T.higher.sort((a, b) => a - b), q = f => H[Math.floor(f * (H.length - 1))].toFixed(1);
print(`${T.spots} places climbed: middle ${q(0.5)} m, high ${q(0.9)} m, highest ${q(1)} m; onto the top ${T.over}; hardly off the floor ${T.stuck}`);
print('shelves', JSON.stringify(T.shelves), 'reached', T.reached, 'missed', T.missed, 'made in at most', T.ms, 'ms, longest way', (T.slow || 0).toFixed(1), 's');
print(bad || T.missed ? bad + ' went wrong' : 'climbing is sound');
