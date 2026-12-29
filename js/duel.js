// Duels, third person only: locking on to a foe, hopping out of the way of a blow, the flurry that follows a hop in the nick of time,
// and the whirl of a held blow. Pure rules (no Babylon); main.js does the moving.
export const DUEL = {
  far: 15, lose: 20, blind: 2.5,                      // lock-on: how near a foe must be; lost at this distance, or this long out of sight
  hop: { time: 0.42, side: 6.6, back: 5.4, up: 3.1, wait: 0.12, cost: 0.06 },      // speeds in m/s; cost: share of the stamina ring
  near: 3.6, bossNear: 5.6,                           // how close a blow must fall for a hop to count as in the nick of time
  flurry: { time: 2.3, boss: 1.6, slow: 0.12, fast: 2.1, dash: 10, stop: 1.5 },    // slow: how fast the foe still moves; fast: how much faster you strike
  whirl: { hold: 0.45, drain: 0.2, cost: 0.22, most: 8, walk: 0.5 },
};
const ang = d => Math.atan2(Math.sin(d), Math.cos(d));
// the foe to lock on to, looking along yaw: near the middle of the view, and near you. side -1 / 1: the next one that way from `now`
export function pickFoe(p, foes, yaw, sees, now = null, side = 0) {
  const base = now ? Math.atan2(now.x - p.x, now.z - p.z) : yaw; let best = null, least = 1e9;
  for (const f of foes) {
    const dx = f.x - p.x, dz = f.z - p.z, d = Math.hypot(dx, dz); if (f === now || d > DUEL.far || Math.abs(f.h - p.h) > 5) continue;
    const off = ang(Math.atan2(dx, dz) - base); if (side ? off * side <= 0.02 : Math.abs(off) > 1.1 && d > 3) continue;
    const s = d / 6 + Math.abs(off) * 1.6; if (s < least && sees(f)) { least = s; best = f; }
  }
  return best;
}
// is this foe's blow coming down on someone standing at p right now?
export function blowFalls(sk, p) {
  if (sk.body?.dead || sk.state !== 'strike' || ['shoot', 'fire', 'orb', 'raise', 'ward', 'call'].includes(sk.act)) return false;
  const dx = p.x - sk.x, dz = p.z - sk.z; return Math.hypot(dx, dz) < (sk.boss ? DUEL.bossNear : DUEL.near) && Math.abs(p.h - sk.h) < 2.2 && Math.abs(ang(Math.atan2(dx, dz) - sk.yaw)) < 1.4;
}
// a blow all the way round: rays every 22 degrees, level and low
export const ROUND = Array.from({ length: 32 }, (_, i) => [(i >> 1) / 16 * Math.PI * 2, i & 1 ? 0.35 : 0]);
