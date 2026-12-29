// The real steps of every stair: one list for the builder that draws them (freemesh.js) and for the feet that walk on them.
// (People and monsters themselves glide along a smooth ramp under the steps; only their feet look for the treads.) Pure.
export function stepsOf(t) {
  const P = t.P, out = [], wide = t.edge ? 0.02 : 0.35, pts = [];
  // points a short way apart, then one step for every 17 cm down
  for (let i = 0; i + 1 < P.length; i++) for (let j = 0; j < 8; j++) pts.push(P[i].map((v, m) => v + (P[i + 1][m] - v) * j / 8)); pts.push(P[P.length - 1]);
  let i = 0; while (i < pts.length - 1) {
    let j = i + 1; while (j < pts.length - 1 && Math.abs(pts[j][3] - pts[i][3]) < 0.17 && Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]) < 1.6) j++;
    const a = pts[i], b = pts[j], dh = b[3] - a[3], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; i = j; if (Math.abs(dh) < 0.1) continue;
    const [hi, lo] = dh < 0 ? [a, b] : [b, a];
    // (dx, dz): the way down; w: half the width; y: the top of the tread
    out.push({ hi, lo, dx: (b[0] - a[0]) / L * Math.sign(-dh), dz: (b[1] - a[1]) / L * Math.sign(-dh), L, w: (a[2] + b[2]) / 2 + wide, y: (a[3] + b[3]) / 2 });
  }
  return out;
}
const maps = new WeakMap(), key = (x, z) => Math.floor(x) * 4096 + Math.floor(z);
function mapOf(W) {
  let m = maps.get(W); if (m) return m;
  m = new Map(); maps.set(W, m);
  for (const t of [...(W.stairs || []), ...(W.stairDecks || [])]) for (const s of stepsOf(t)) {
    const r = s.w + s.L, x = (s.hi[0] + s.lo[0]) / 2, z = (s.hi[1] + s.lo[1]) / 2;
    for (let a = Math.floor(x - r); a <= x + r; a++) for (let b = Math.floor(z - r); b <= z + r; b++) { const k = key(a, b); if (!m.has(k)) m.set(k, []); m.get(k).push(s); }
  }
  return m;
}
// the height a foot finds at (x, z); floor: the ramp's height there
export function treadAt(level, x, z, floor) {
  const list = level.free && level.world && mapOf(level.world).get(key(x, z)); if (!list) return floor;
  let y = -1e9;
  for (const s of list) {
    if (Math.abs(s.y - floor) > 0.3) continue;            // (a turn of the stair above or below)
    const ax = x - s.hi[0], az = z - s.hi[1], u = ax * s.dx + az * s.dz, v = ax * s.dz - az * s.dx;
    if (u > -0.03 && u < s.L + 0.03 && Math.abs(v) < s.w) y = Math.max(y, s.y);
  }
  return y > -1e8 ? y : floor;
}
