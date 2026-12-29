// gjs -m tests/steps.js [seeds] : every stair has steps, and a foot on one is never far from the ramp the body follows
import { makeFreeWorld } from '../js/freeplan.js';
import { makeDeepWorld } from '../js/freedeep.js';
import { stepsOf, treadAt } from '../js/steps.js';
let bad = 0, n = 0, on = 0, worst = 0;
for (let s = 1; s <= +(ARGV[0] || 3); s++) for (const W of [makeFreeWorld(s), makeDeepWorld(s, 6), makeDeepWorld(s, 11)]) {
  const L = { free: W.free, world: W };
  for (const t of [...W.stairs, ...(W.stairDecks || [])]) for (const q of stepsOf(t)) {
    const x = (q.hi[0] + q.lo[0]) / 2, z = (q.hi[1] + q.lo[1]) / 2, f = W.free.floor(x, z); n++;
    if (f < -50 || Math.abs(f - q.y) > 0.3) continue; on++;
    const y = treadAt(L, x, z, f); worst = Math.max(worst, Math.abs(y - f)); if (Math.abs(y - f) > 0.3) bad++;
  }
}
print(`${n} steps, ${on} found underfoot, at most ${(worst * 100).toFixed(0)} cm from the ramp`);
print(!bad && on > n * 0.8 ? 'the steps are sound' : 'STEPS WRONG');
