// What the walking monsters wear and carry, hung on their joints (skeleton.js) and melted into one bending skin with
// rig.js: weapons, shields, robes that swing with the legs, hair, teeth and eyes. The bodies themselves are in flesh.js.
// N: up (the upper body), face (the head, measured so that the eyes are at (0.037, 0.104, 0.1)), gripL / gripR (measured
// down the forearm: the palm is at y -0.33), waist (scaled so that this body's waist is 0.17 x 0.13), cap (so that the
// skull is 0.1 x 0.105 x 0.112 about it), staff (upright in the left hand), eyeAt (where the eyes are, on the head).
import { MeshBuilder, StandardMaterial, Color3, TransformNode } from '../vendor/babylon.js';
import { V, deform, limb, tube, curve, smooth, lathe, loft, bladeSection } from './shapes.js';
import { zombieMats, goblinMats } from './models.js';
import { bestMats, buildArcherGear } from './bestiary.js';
import { humanMats } from './humans.js';
import { gearMats } from './gear.js';
import { sheen } from './flesh.js';

function part(parent, mesh, pos, mat, rot) {
  mesh.parent = parent; if (pos) mesh.position.copyFrom(pos); if (rot) mesh.rotation.copyFrom(rot);
  mesh.material = mat; mesh.isPickable = false; return mesh;
}
const keep = m => { m.metadata = { ...(m.metadata || {}), keep: true }; return m; };
const ragged = (a, k = 1) => (Math.sin(a * 7.3) * 0.5 + Math.sin(a * 13.1 + 1.7) * 0.3 + Math.sin(a * 23.9 + 0.3) * 0.2) * k;
const hash = a => { const s = Math.sin(a * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const ball = (scene, d, seg = 10) => MeshBuilder.CreateSphere('b', { diameter: d, segments: seg }, scene);
const half = (scene, d, seg = 10) => MeshBuilder.CreateSphere('h', { diameter: d, segments: seg, slice: 0.5 }, scene);
const box = (scene, w, h, d) => MeshBuilder.CreateBox('x', { width: w, height: h, depth: d }, scene);
const cone = (scene, h, d, tess = 6) => MeshBuilder.CreateCylinder('c', { height: h, diameterTop: 0, diameterBottom: d, tessellation: tess }, scene);
const cyl = (scene, h, top, bot, tess = 10) => MeshBuilder.CreateCylinder('y', { height: h, diameterTop: top, diameterBottom: bot, tessellation: tess }, scene);
const torus = (scene, d, t, tess = 16) => MeshBuilder.CreateTorus('t', { diameter: d, thickness: t, tessellation: tess }, scene);
const ring = (scene, d, t, n = 20) => tube(scene, 'g', Array.from({ length: n + 1 }, (_, i) => V(Math.sin(i / n * Math.PI * 2) * d / 2, 0, Math.cos(i / n * Math.PI * 2) * d / 2)), t / 2, 6);      // (a slender torus)
// cloth hanging from the hips to this height above the floor: it follows the legs (see swing)
const hang = (m, top, bot, k = 1) => { m.metadata = { ...(m.metadata || {}), hang: [top, bot, k] }; return m; };
const X90 = V(Math.PI / 2, 0, 0);

// the weights of a point of hanging cloth (in the resting body's frame): the hips above, then the leg on its side,
// then the shin, softly, so the cloth swings and folds with the stride instead of standing like a bell
export function swing(N, [top, bot, k], x, y) {
  const v = smooth(top, bot, y), low = Math.max(0, Math.min(1, (0.56 - y) / 0.34)), s = smooth(-0.13, 0.13, x), leg = Math.min(0.92, v * 1.7) * k, shin = leg * low * low * 0.62;
  return [[N.hips, 1 - leg], [N.hipL, (leg - shin) * (1 - s)], [N.hipR, (leg - shin) * s], [N.kneeL, shin * (1 - s)], [N.kneeR, shin * s]];
}
function eyes(scene, sk, glow, mat, d = 0.02) {
  for (const p of sk.nodes.eyeAt) { const e = keep(part(sk.nodes.head, ball(scene, d, 8), p, mat)); sk.eyes.push(e); if (glow) glow.addIncludedOnlyMesh(e); }
}
// eyes that look, for the living
function gaze(scene, sk, H) {
  for (const p of sk.nodes.eyeAt) { part(sk.nodes.head, ball(scene, 0.025, 10), V(p.x, p.y, p.z - 0.0135), H.white); part(sk.nodes.head, ball(scene, 0.0115, 8), V(p.x * 0.985, p.y - 0.0005, p.z - 0.004), H.iris).scaling.z = 0.5; }
}
const teeth = (scene, at, mat, n, w, z, y, h, up) => { for (let i = 0; i < n; i++) { const a = -0.8 + i / (n - 1) * 1.6; part(at, cone(scene, h * (0.8 + hash(i + n) * 0.5), 0.009, 4), V(Math.sin(a) * w, y, z + Math.cos(a) * w * 0.8), mat).rotation.x = up ? 0 : Math.PI; } };
const nails = (scene, N, mat, len) => { for (const s of 'LR') for (let i = 0; i < 4; i++) part(N['wrist' + s], cone(scene, len, 0.011, 4), V((s === 'L' ? -1 : 1) * 0.004, -0.168 - (i === 1 || i === 2 ? 0.012 : 0), 0.055 - i * 0.022), mat).rotation.set(Math.PI - 0.5, 0, 0); };

export const TRIMS = {
  zombie(scene, M, sk, glow, N) {
    const Z = zombieMats(scene); eyes(scene, sk, glow, Z.eye, 0.019);
    // lank strands left on the skull; the shirt's tatters and a rope belt
    for (let i = 0; i < 15; i++) { const a = 1.0 + i * 0.3 + hash(i) * 0.2, y = 0.165 - hash(i * 3) * 0.05, r = 0.1, p = V(Math.sin(a) * r * 0.97, y - 0.14, Math.cos(a) * r * 1.1); part(N.cap, tube(scene, 'strand', curve(p, V(p.x * 1.4, y - 0.05, p.z * 1.35), V(p.x * 1.22, y - 0.13 - hash(i * 7) * 0.09, p.z * 1.25), 5), t => 0.0095 * (1 - t * 0.75), 4), null, Z.hair); }
    const hem = hang(part(N.waist, lathe(scene, 'zHem', 0.26, t => 0.168 + 0.018 * t, { tess: 26, steps: 6, round: 0 }), V(0, -0.09, 0.0), Z.cloth), 0.98, 0.72, 0.9);
    deform(hem, (x, y, z) => { const a = Math.atan2(x, z); return [x, y < -0.02 ? -0.02 + (y + 0.02) * (0.55 + 0.75 * Math.abs(ragged(a * 2.3 + 2, 1))) : y, z * 0.765]; });
    part(N.waist, torus(scene, 0.35, 0.022, 20), V(0, 0.05, 0), Z.rag).scaling.z = 0.765; hang(part(N.hips, tube(scene, 'rope', curve(V(0.07, 0.05, 0.135), V(0.09, -0.1, 0.16), V(0.085, -0.22, 0.15), 6), 0.009, 5), null, Z.rag), 0.98, 0.7);
  },
  goblin(scene, M, sk, glow, N) {
    const G = goblinMats(scene); eyes(scene, sk, glow, G.eye, 0.022); loin(scene, N, G, 0.2); teeth(scene, N.jaw, G.tooth, 5, 0.026, 0.066, -0.022, 0.018, true);
    part(N.hips, box(scene, 0.08, 0.09, 0.05), V(0.15, -0.01, 0.06), G.leather).rotation.y = -0.6; for (const sx of [-1, 1]) part(N.face, torus(scene, 0.03, 0.005, 10), V(sx * 0.122, 0.06, -0.005), G.metal);
    // a tuft of hair, a dagger
    for (let i = 0; i < 6; i++) part(N.cap, tube(scene, 'gTuft', curve(V((i - 2.5) * 0.008, 0.098, -0.02), V((i - 2.5) * 0.018, 0.18, -0.06), V((i - 2.5) * 0.03, 0.15 - hash(i) * 0.05, -0.15), 5), t => 0.011 * (1 - t * 0.8), 5), null, G.braid);
    part(N.gripR, limb(scene, 'gdagger', 0.3, 0.03, 0.003, { flat: 0.2, tess: 8 }), V(0, -0.34, 0.2), G.metal, V(-Math.PI / 2, 0, 0)).rotation.z = Math.PI / 2;
    part(N.gripR, box(scene, 0.08, 0.022, 0.022), V(0, -0.34, 0.05), G.club); part(N.gripR, cyl(scene, 0.11, 0.025, 0.025, 6), V(0, -0.34, 0.0), G.leather, X90);
  },
  brute(scene, M, sk, glow, N) {
    const G = goblinMats(scene); bigOne(scene, sk, glow, N, G);
    part(N.up, half(scene, 0.34, 12), V(-0.3, 0.575, -0.01), G.metal).scaling.set(1, 0.7, 1); for (let i = 0; i < 4; i++) part(N.up, cone(scene, 0.1, 0.045, 5), V(-0.42 + i * 0.055, 0.675 - i * 0.004, -0.02 + (i % 2) * 0.05), G.tooth).rotation.z = 0.3;
    // a heavy club studded with iron
    const club = part(N.gripR, lathe(scene, 'gclub', 0.82, t => 0.022 + 0.058 * t * t + 0.012 * Math.sin(t * 25) * t, { tess: 12 }), V(0, -0.345, 0.32), G.club); club.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 9; i++) { const a = i * 2.4, yy = -0.12 - (i % 3) * 0.1, r = 0.04 + 0.05 * ((0.41 - yy) / 0.82) ** 2; part(club, cone(scene, 0.07, 0.03, 4), V(Math.cos(a) * r, yy, Math.sin(a) * r), G.metal).rotation.set(Math.sin(a) * 1.57, 0, -Math.cos(a) * 1.57); }
    part(club, torus(scene, 0.075, 0.018, 12), V(0, 0.15, 0), G.metal);
  },
  orc(scene, M, sk, glow, N) {
    const G = goblinMats(scene); bigOne(scene, sk, glow, N, G);
    for (const [sx, k] of [[-1, 1], [1, 0.85]]) { const p = part(N.up, half(scene, 0.27 * k, 12), V(sx * 0.275, 0.565, 0), G.metal); p.scaling.set(1, 0.72, 1.05); p.rotation.z = -sx * 0.45; for (let i = 0; i < 3; i++) part(p, cone(scene, 0.07, 0.034, 5), V(sx * 0.02 * i - sx * 0.02, 0.13 * k, -0.05 + i * 0.05), G.tooth); }
    part(N.cap, tube(scene, 'oKnot', curve(V(0, 0.095, -0.03), V(0, 0.22, -0.11), V(0, -0.05, -0.17), 8), t => 0.03 * (1 - t * 0.55) + 0.006 * Math.sin(t * 20), 7), null, G.braid); part(N.cap, torus(scene, 0.055, 0.016, 10), V(0, 0.118, -0.043), G.metal);
    const cl = part(N.gripR, box(scene, 0.02, 0.15, 0.46), V(0, -0.36, 0.38), G.metal); deform(cl, (x, y, z) => [y < 0 ? x * 0.2 : x, y * (z > 0 ? 1.1 : 0.6) - 0.02, z]);
    part(N.gripR, MeshBuilder.CreateCylinder('oHook', { height: 0.02, diameter: 0.17, tessellation: 12, arc: 0.6 }, scene), V(0, -0.33, 0.6), G.metal).rotation.set(0, 0, Math.PI / 2); part(N.gripR, cyl(scene, 0.26, 0.032, 0.032, 8), V(0, -0.35, 0.05), G.club, X90);
    const sh = part(N.gripL, cyl(scene, 0.03, 0.56, 0.56, 24), V(-0.085, -0.17, 0.02), G.club, V(0, 0, Math.PI / 2)); part(sh, torus(scene, 0.56, 0.03, 26), null, G.metal); part(sh, half(scene, 0.15, 10), V(0, 0.012, 0), G.metal); for (let i = 0; i < 2; i++) part(sh, box(scene, 0.03, 0.012, 0.52), V(-0.12 + i * 0.24, 0.018, 0), G.metal);
  },
  ghoul(scene, M, sk, glow, N) {
    const S = bestMats(scene), Z = zombieMats(scene); eyes(scene, sk, glow, S.gEye, 0.018); teeth(scene, N.jaw, Z.nail, 7, 0.026, 0.062, -0.018, 0.024, true); nails(scene, N, S.claw, 0.06);
    const rag = hang(part(N.waist, lathe(scene, 'ghRag', 0.3, t => 0.176 + 0.03 * t, { tess: 24, steps: 6, round: 0 }), V(0, -0.07, 0), Z.rag), 0.98, 0.65, 0.9); deform(rag, (x, y, z) => { const a = Math.atan2(x, z); return [x, y < -0.02 ? -0.02 + (y + 0.02) * (0.4 + 1.1 * Math.abs(ragged(a * 2.1 + 1, 1))) : y, z * 0.765]; });
    for (let i = 0; i < 9; i++) { const a = 1.5 + i * 0.4, p = V(Math.sin(a) * 0.098, 0.01, Math.cos(a) * 0.11); part(N.cap, tube(scene, 'strand', curve(p, V(p.x * 1.2, -0.05, p.z * 1.2), V(p.x * 1.1, -0.17 - hash(i) * 0.1, p.z * 1.1), 5), t => 0.006 * (1 - t * 0.7), 4), null, Z.hair); }
  },
  bloater(scene, M, sk, glow, N) { const S = bestMats(scene); eyes(scene, sk, glow, S.bEye, 0.016); },
  bandit(scene, M, sk, glow, N) {
    const H = humanMats(scene), G = gearMats(scene); raider(scene, sk, N, H, G, false);
    const sec = (w, c) => ({ pts: bladeSection(w, 0.011, { fuller: 0.35 }), c: [c, 0] });
    part(N.gripR, loft(scene, 'rBlade', [{ t: 0.04, ...sec(0.036, 0) }, { t: 0.25, ...sec(0.04, 0.002) }, { t: 0.48, ...sec(0.05, 0.008) }, { t: 0.6, ...sec(0.034, 0.018) }, { t: 0.68, ...sec(0.004, 0.032) }]), V(0, -0.345, 0.03), G.steel || G.iron).rotation.z = Math.PI / 2;
    part(N.gripR, box(scene, 0.022, 0.13, 0.02), V(0, -0.345, 0.06), G.brass); part(N.gripR, cyl(scene, 0.13, 0.026, 0.026, 8), V(0, -0.345, -0.005), G.dleather, X90); part(N.gripR, ball(scene, 0.036, 7), V(0, -0.345, -0.075), G.brass);
    part(N.hips, cyl(scene, 0.2, 0.035, 0.016, 8), V(-0.18, -0.07, 0.04), G.dleather).rotation.set(-0.3, 0, -0.12); part(N.hips, cyl(scene, 0.09, 0.02, 0.02, 6), V(-0.168, 0.07, 0.085), G.wood).rotation.set(-0.3, 0, -0.12);
  },
  bowman(scene, M, sk, glow, N) { raider(scene, sk, N, humanMats(scene), gearMats(scene), true); buildArcherGear(scene, M, sk, false); },
  sorcerer(scene, M, sk, glow, N) {
    const H = humanMats(scene), G = gearMats(scene), rob = H.robe; gaze(scene, sk, H); for (const p of N.eyeAt) { const e = keep(part(N.head, ball(scene, 0.0095, 6), V(p.x * 0.985, p.y, p.z - 0.001), H.eye)); sk.eyes.push(e); if (glow) glow.addIncludedOnlyMesh(e); }
    robe(scene, N, rob, H.lining, G.brass); part(N.waist, torus(scene, 0.362, 0.036, 24), V(0, 0.06, 0), G.brass).scaling.z = 0.78;
    for (const [x, z, m] of [[-0.12, 0.13, H.scarf[0]], [-0.165, 0.06, G.wood]]) { part(N.hips, cyl(scene, 0.075, 0.028, 0.045, 8), V(x, -0.03, z), m); part(N.hips, cyl(scene, 0.02, 0.018, 0.018, 6), V(x, 0.015, z), G.brass); }
    for (const sx of [-1, 1]) { const m = part(N.up, lathe(scene, 'sPauldron', 0.1, t => 0.06 + 0.055 * t, { tess: 16, round: 0.2 }), V(sx * 0.215, 0.565, 0), H.lining); m.rotation.z = -sx * 0.5; part(m, torus(scene, 0.232, 0.014, 20), V(0, -0.05, 0), G.brass); }
    const collar = part(N.up, lathe(scene, 'sCollar', 0.22, t => 0.15 - 0.055 * t, { tess: 24, steps: 8, round: 0 }), V(0, 0.65, -0.01), H.lining); deform(collar, (x, y, z) => { const f = smooth(-0.02, 0.09, z); return [x * (1 - 0.1 * f), y - 0.17 * f * smooth(-0.1, 0.12, y), z]; });
    part(N.up, ball(scene, 0.052, 8), V(0, 0.46, 0.168), H.fire).scaling.z = 0.5; part(N.up, torus(scene, 0.066, 0.012, 14), V(0, 0.46, 0.165), G.brass).rotation.x = Math.PI / 2;
    part(N.jaw, tube(scene, 'sBeard', curve(V(0, -0.045, 0.085), V(0, -0.1, 0.12), V(0, -0.17, 0.1), 7), t => 0.024 * (1 - t) ** 0.8 + 0.003, 8), null, H.beard);
    for (const sx of [-1, 1]) part(N.face, tube(scene, 'sMo', curve(V(sx * 0.004, 0.05, 0.12), V(sx * 0.026, 0.047, 0.113), V(sx * 0.036, 0.01, 0.092), 5), t => 0.007 * (1 - t * 0.5), 5), null, H.beard);
    const st = N.staff; part(st, tube(scene, 'sShaft', [V(0, -0.75, 0), V(0.004, -0.2, 0.004), V(-0.003, 0.4, 0), V(0, 0.98, 0)], t => 0.0165 + 0.004 * Math.sin(t * 22), 8), null, G.wood); for (const y of [-0.74, 0.18, 0.95]) part(st, cyl(scene, 0.05, 0.045, 0.045, 10), V(0, y, 0), G.brass);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; part(st, tube(scene, 'sClaw', curve(V(Math.cos(a) * 0.02, 0.97, Math.sin(a) * 0.02), V(Math.cos(a) * 0.12, 1.07, Math.sin(a) * 0.12), V(Math.cos(a) * 0.03, 1.21, Math.sin(a) * 0.03), 6), t => 0.0125 * (1 - t * 0.6), 5), null, G.brass); }
    const orb = keep(part(st, ball(scene, 0.095, 10), V(0, 1.085, 0), H.fire)); if (glow) glow.addIncludedOnlyMesh(orb); sk.orb = orb;
  },
  // the Drowned King: a crown grown over with coral, a beard of weed, a rotten mantle, shells for pauldrons, and the trident
  drowned(scene, M, sk, glow, N) {
    const D = bossMats(scene), H = humanMats(scene); eyes(scene, sk, glow, D.cyan, 0.024);
    const band = part(N.cap, torus(scene, 0.212, 0.026, 30), V(0, 0.03, 0.002), D.oldGold); band.scaling.set(1, 1.5, 1.12); part(N.cap, torus(scene, 0.218, 0.01, 30), V(0, 0.05, 0.002), D.bronze).scaling.z = 1.12;
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2, s = Math.sin(a), c = Math.cos(a) * 1.12, h = 0.13 + 0.06 * hash(i * 5) + (i % 3 === 0 ? 0.06 : 0), base = V(s * 0.107, 0.035, c * 0.107), tip = V(s * (0.14 + 0.02 * hash(i)), 0.035 + h, c * (0.14 + 0.02 * hash(i + 3)));
      part(N.cap, tube(scene, 'coral', curve(base, V(s * 0.145, 0.05 + h * 0.4, c * 0.145), tip, 6), t => 0.0125 * (1 - t * 0.65), 6), null, D.coral);
      for (const [f, side] of [[0.45, 1], [0.7, -1]]) { const m = Vector3Lerp(base, tip, f), o = V(m.x + (c * side + s) * 0.032, m.y + 0.05, m.z + (-s * side + c) * 0.032); part(N.cap, tube(scene, 'twig', [V(m.x * 1.06, m.y, m.z * 1.06), o], t => 0.0075 * (1 - t * 0.6), 5), null, D.coral); part(N.cap, ball(scene, 0.012, 5), o, D.coral); }
    }
    for (let i = 0; i < 15; i++) { const u = i / 14 * 2 - 1, x = u * 0.062, l = 0.2 + 0.12 * hash(i * 7) - 0.1 * u * u, z = 0.078 - 0.03 * u * u; part(N.jaw, tube(scene, 'weed', curve(V(x, -0.03, z), V(x * 1.5, -0.03 - l * 0.5, z + 0.07), V(x * 1.25 + 0.03 * Math.sin(i * 2.4), -0.03 - l, z + 0.035), 7), t => 0.0095 * (1 - t * 0.75) + 0.0015, 5), null, i % 3 ? D.weed : D.weedL); }
    for (let i = 0; i < 16; i++) { const a = 1.25 + i / 15 * 3.8, p = V(Math.sin(a) * 0.1, 0.02, Math.cos(a) * 0.108); part(N.cap, tube(scene, 'lock', curve(p, V(p.x * 1.55, -0.13, p.z * 1.5 - 0.01), V(p.x * 1.5 + 0.02 * Math.sin(i), -0.28 - 0.1 * hash(i), p.z * 1.4 - 0.03), 6), t => 0.013 * (1 - t * 0.6), 5), null, i % 4 ? D.weed : D.weedL); }
    const mantle = part(N.up, lathe(scene, 'dMantle', 0.26, t => 0.1 + 0.235 * Math.sqrt(t), { tess: 34 }), V(0, 0.505, -0.02), D.robe); deform(mantle, (x, y, z) => { const a = Math.atan2(x, z), f = smooth(0.35, 0.9, Math.cos(a)); return [x * 1.06, (y < -0.06 ? -0.06 - (0.05 + ragged(a * 3, 0.05)) : y) + f * 0.05, z * (0.76 - 0.1 * f)]; });
    for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) { const s = part(N.up, half(scene, 0.25 - i * 0.05, 18), V(sx * (0.265 + i * 0.045), 0.565 - i * 0.075, 0), i ? D.shell2 : D.shell); s.rotation.z = -sx * (0.5 + i * 0.3); s.scaling.set(1, 0.62, 1.1); deform(s, (x, y, z) => { const a = Math.atan2(x, z), r = Math.hypot(x, z); return [x * (1 + 0.06 * Math.cos(a * 14)), y + 0.008 * Math.cos(a * 14) * r / 0.12, z * (1 + 0.06 * Math.cos(a * 14))]; }); }
    part(N.waist, torus(scene, 0.362, 0.05, 28), V(0, 0.055, 0), D.bronze).scaling.set(1, 1.3, 0.78); part(N.waist, ball(scene, 0.095, 12), V(0, 0.055, 0.152), D.shell).scaling.set(1, 1, 0.45);
    const skirt = hang(part(N.waist, lathe(scene, 'dSkirt', 0.62, t => 0.186 + 0.085 * t, { tess: 40, steps: 14, round: 0 }), V(0, -0.25, 0), D.robe), 0.98, 0.42);
    deform(skirt, (x, y, z) => { const a = Math.atan2(x, z), slit = Math.exp(-((Math.sin(a) / 0.35) ** 2)) * smooth(0.25, -0.2, y) * (Math.cos(a) > 0 ? 1 : 0.2), r = 1 + 0.05 * Math.sin(a * 8) * smooth(0.25, -0.2, y); return [x * r, y < -0.12 ? y + ragged(a * 3, 0.07) + slit * 0.3 : y, z * 0.8 * r]; });
    for (const s of 'LR') part(N['grip' + s], torus(scene, 0.12, 0.018, 16), V(0, -0.21, 0), D.oldGold).metadata = { fore: 1 };
    // the trident, along +y in its own joint like the knight's sword
    const bl = weapon(sk, N), hot = twin(D.steel, 'dHead' + sk.id); sk.bladeMesh = { material: hot };
    part(bl, tube(scene, 'dShaft', [V(0, -0.72, 0), V(0.004, -0.2, 0.003), V(-0.004, 0.4, 0), V(0, 1.18, 0)], t => 0.021 + 0.002 * Math.sin(t * 40), 9), null, D.bronze); part(bl, cone(scene, 0.16, 0.05, 8), V(0, -0.79, 0), D.bronze).rotation.x = Math.PI;
    for (const y of [-0.3, 0.32, 1.12]) part(bl, torus(scene, 0.052, 0.018, 14), V(0, y, 0), D.oldGold); for (let i = 0; i < 9; i++) part(bl, torus(scene, 0.046, 0.012, 10), V(0, -0.14 + i * 0.034, 0), D.weed);
    part(bl, tube(scene, 'dFork', curve(V(-0.17, 1.4, 0), V(0, 0.98, 0), V(0.17, 1.4, 0), 14), 0.021, 8), null, hot);
    for (const x of [-0.17, 0, 0.17]) { const y0 = x ? 1.36 : 1.15, y1 = x ? 1.66 : 1.82; part(bl, tube(scene, 'dTine', [V(x, y0, 0), V(x, y1 - 0.12, 0), V(x, y1, 0)], t => t < 0.75 ? 0.019 : 0.019 * (1 - t) / 0.25 + 0.001, 7), null, hot); for (const s of [-1, 1]) part(bl, cone(scene, 0.11, 0.03, 5), V(x + s * 0.026, y1 - 0.13, 0), hot).rotation.z = Math.PI - s * 0.45; }
    part(bl, ball(scene, 0.075, 12), V(0, 1.2, 0), D.pearl);
  },
  // the Ember Lord: horns, tusks, spikes of slag through his shoulders, chains, and a hammer with a heart of fire
  ember(scene, M, sk, glow, N) {
    const D = bossMats(scene); eyes(scene, sk, glow, D.fire, 0.026);
    for (const sx of [-1, 1]) {
      part(N.cap, tube(scene, 'horn', [...curve(V(sx * 0.07, 0.03, 0.03), V(sx * 0.2, 0.07, -0.02), V(sx * 0.255, 0.16, 0.05), 7), ...curve(V(sx * 0.26, 0.175, 0.06), V(sx * 0.28, 0.27, 0.13), V(sx * 0.2, 0.35, 0.21), 7)], t => 0.042 * (1 - t) ** 0.8 + 0.003 + 0.0025 * Math.sin(t * 70) * (1 - t), 10), null, D.horn);
      part(N.cap, tube(scene, 'horn2', curve(V(sx * 0.045, 0.085, 0.05), V(sx * 0.075, 0.16, 0.05), V(sx * 0.06, 0.2, 0.11), 6), t => 0.017 * (1 - t) + 0.002, 7), null, D.horn);
      part(N.jaw, tube(scene, 'tusk', curve(V(sx * 0.034, -0.012, 0.085), V(sx * 0.052, 0.0, 0.125), V(sx * 0.046, 0.055, 0.12), 6), t => 0.0105 * (1 - t) + 0.001, 6), null, D.tusk);
      for (let i = 0; i < 5; i++) { const x = sx * (0.16 + i * 0.045), y = 0.6 - i * i * 0.006, l = 0.13 + 0.09 * hash(i * 3 + (sx > 0 ? 7 : 0)); const c = part(N.up, cone(scene, l, 0.07, 5), V(x, y, -0.06 + 0.05 * hash(i + 4)), D.slag); c.rotation.set(-0.35, i, -sx * (0.25 + i * 0.2)); }
      const p = part(N.up, half(scene, 0.27, 7), V(sx * 0.3, 0.535, 0.005), D.iron); p.rotation.z = -sx * 0.6; p.scaling.set(1, 0.66, 1.1); for (let i = 0; i < 3; i++) part(p, cone(scene, 0.1, 0.045, 5), V(sx * 0.045, 0.125, -0.07 + i * 0.07), D.iron).rotation.z = -sx * 0.35;
    }
    for (let i = 0; i < 6; i++) { const c = part(N.up, cone(scene, 0.12 + 0.05 * hash(i), 0.055, 5), V(0, 0.5 - i * 0.085, -0.155 + 0.012 * i), D.slag); c.rotation.x = -1.35; }
    part(N.waist, torus(scene, 0.366, 0.06, 28), V(0, 0.05, 0), D.iron).scaling.set(1, 1.3, 0.78); const skull = part(N.waist, ball(scene, 0.1, 12), V(0, 0.045, 0.16), D.tusk); skull.scaling.set(0.85, 1, 0.7); for (const sx of [-1, 1]) part(skull, ball(scene, 0.026, 6), V(sx * 0.022, 0.005, 0.043), M.dark);
    for (const s of [1, -1]) { const m = part(N.waist, MeshBuilder.CreateGround('eFlap', { width: 0.24, height: 0.52, subdivisionsX: 8, subdivisionsY: 10 }, scene), V(0, -0.2, s > 0 ? 0.168 : -0.148), D.hide); deform(m, (x, y, z) => [x * s * (1 - 0.3 * smooth(0.1, -0.26, z)), z < -0.16 ? z - ragged(x * 30, 0.05) : z, s * (0.014 * Math.cos(x * 40) - x * x * 1.8 + 0.03 * smooth(0.2, -0.05, z))]); hang(m, 0.98, 0.5, 0.95); }
    for (let i = 0; i < 20; i++) { const u = i / 19, a = u * Math.PI * 2, l = part(N.up, torus(scene, 0.05, 0.013, 8), V(Math.sin(a) * 0.235, 0.33 + Math.sin(a) * 0.2, 0.012 + Math.cos(a) * 0.182), D.iron); l.rotation.set(i % 2 ? 0 : 1.57, a, 0.8); l.scaling.z = 1.3; }
    const bl = weapon(sk, N), hot = twin(D.iron, 'eHead' + sk.id); sk.bladeMesh = { material: hot };
    part(bl, cyl(scene, 1.62, 0.05, 0.044, 10), V(0, 0.25, 0), D.haft); for (let i = 0; i < 9; i++) part(bl, torus(scene, 0.055, 0.014, 10), V(0, -0.17 + i * 0.036, 0), D.hide); part(bl, ball(scene, 0.085, 8), V(0, -0.58, 0), D.iron);
    // the head: a block of black iron, its faces belled and spiked, bands about it, and what burns inside showing between them
    part(bl, box(scene, 0.17, 0.25, 0.17), V(0, 1.13, 0), hot); for (const s of [-1, 1]) { const f = part(bl, cyl(scene, 0.15, s > 0 ? 0.36 : 0.26, s > 0 ? 0.26 : 0.36, 8), V(0, 1.13, s * 0.165), D.iron); f.rotation.x = Math.PI / 2; const e = part(bl, cyl(scene, 0.035, 0.32, 0.32, 8), V(0, 1.13, s * 0.25), hot); e.rotation.x = Math.PI / 2; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.785, k = part(bl, cone(scene, 0.07, 0.055, 4), V(Math.cos(a) * 0.09, 1.13 + Math.sin(a) * 0.09, s * 0.295), D.iron); k.rotation.x = s * Math.PI / 2; } }
    for (const y of [1.02, 1.24]) part(bl, box(scene, 0.2, 0.035, 0.24), V(0, y, 0), D.iron); part(bl, cone(scene, 0.2, 0.09, 6), V(0, 1.35, 0), D.iron);
  },
  // the Golden Knight: a great helm crowned with the rays of a sun, layered shoulders, a torn crimson cape (two joints of its
  // own, moved in boss.js) and a greatsword with a waving, flame-like edge. The plate itself is his body (tools/body-kinds.py)
  knight(scene, M, sk, glow, N) {
    const D = bossMats(scene), F = N.face, fore = m => { m.metadata = { fore: 1 }; return m; };
    const helm = part(F, lathe(scene, 'kHelm', 0.31, t => 0.118 + 0.022 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) - 0.03 * smooth(0.8, 1, t), { tess: 26, steps: 12, round: 0.25 }), V(0, 0.085, 0.012), D.gold);
    deform(helm, (x, y, z) => { const f = Math.max(0, z) / 0.13; return [x * (1 - 0.1 * f * smooth(0, -0.15, y)), y - 0.03 * f * smooth(-0.05, -0.15, y), z * 1.12 + 0.034 * Math.exp(-((x / 0.028) ** 2)) * (z > 0 ? smooth(0.13, 0.0, y) : 0)]; });
    // the sight: a dark slit under a heavy brow, a bar down the nose, breaths, bands of black steel
    for (const sx of [-1, 1]) {
      const slit = part(F, box(scene, 0.092, 0.021, 0.03), V(sx * 0.052, 0.104, 0.146), M.dark); slit.rotation.set(0, sx * 0.42, -sx * 0.1);
      const brow = part(F, box(scene, 0.108, 0.018, 0.034), V(sx * 0.054, 0.126, 0.15), D.gold2); brow.rotation.set(0.2, sx * 0.42, -sx * 0.16);
      const e = keep(part(sk.nodes.head, ball(scene, 0.017, 8), V(sx * 0.046 * F.scaling.x, F.position.y + 0.104 * F.scaling.y, F.position.z + 0.163 * F.scaling.z), D.sun)); sk.eyes.push(e); if (glow) glow.addIncludedOnlyMesh(e);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) part(F, box(scene, 0.007, 0.022, 0.02), V(sx * (0.032 + i * 0.019), 0.034 - j * 0.034, 0.152 - i * 0.0095 - j * 0.004), M.dark).rotation.y = sx * 0.4;
      part(F, cyl(scene, 0.016, 0.05, 0.056, 14), V(sx * 0.137, 0.1, 0.012), D.gold2).rotation.z = Math.PI / 2;
    }
    part(F, box(scene, 0.02, 0.2, 0.018), V(0, 0.055, 0.186), D.gold2).rotation.x = 0.06;
    part(F, ring(scene, 0.262, 0.02), V(0, 0.182, 0.012), D.black).scaling.set(1, 1.5, 1.1); part(F, ring(scene, 0.238, 0.02), V(0, -0.066, 0.01), D.black).scaling.set(1, 1.2, 1.1);
    // the crown: a half sun standing over the brow, its rays longest in the middle
    for (let i = 0; i < 11; i++) {
      const a = (i - 5) / 5 * 1.45, long = i % 2 === 1, l = (long ? 0.2 : 0.29) * (1 - 0.32 * Math.abs(a) / 1.45), r = 0.1;
      const c = part(F, cone(scene, l, long ? 0.042 : 0.064, 4), V(Math.sin(a) * (r + l / 2), 0.17 + Math.cos(a) * (r + l / 2) * 0.95, -0.02 - 0.03 * Math.cos(a)), long ? D.gold2 : D.gold); c.rotation.set(-0.12, 0, -a); c.scaling.z = 0.45;
    }
    for (let i = 0; i < 14; i++) { const x = (i / 13 - 0.5) * 0.1, k = hash(i * 3); part(F, tube(scene, 'kHair', curve(V(x * 0.6, 0.235, -0.05), V(x * 1.4, 0.24 - 0.03 * k, -0.24), V(x * 2.6 + 0.02 * Math.sin(i * 2), -0.1 - 0.1 * k, -0.22 - 0.04 * k), 6), t => 0.013 * (1 - t * 0.75) + 0.002, 4), null, i % 3 ? D.red : D.redD); }
    // a gorget, and shoulders in layers: the great plate stays with the body, the lower ones go with the arm
    for (let i = 0; i < 3; i++) part(N.up, ring(scene, 0.29 - i * 0.03, 0.03), V(0, 0.585 + i * 0.026, 0.005), i === 1 ? D.black : D.gold).scaling.z = 0.88;
    for (const [s, sx] of [['L', -1], ['R', 1]]) {
      const big = part(N.up, half(scene, 0.33, 12), V(sx * 0.272, 0.548, 0), D.gold); big.rotation.z = -sx * 0.52; big.scaling.set(1, 0.68, 1.02); part(big, ring(scene, 0.328, 0.02), V(0, 0.004, 0), D.gold2);
      for (let i = 0; i < 2; i++) { const r = part(big, ring(scene, 0.25 - i * 0.09, 0.013), V(0, 0.098 + i * 0.046, 0), D.gold2); r.scaling.y = 1.2; } part(big, ball(scene, 0.05, 5), V(0, 0.166, 0), D.red);
      for (let i = 0; i < 2; i++) { const p = part(N['shoulder' + s], half(scene, 0.262 - i * 0.03, 9), V(sx * 0.022, -0.02 - i * 0.055, 0), i ? D.gold : D.black); p.rotation.z = -sx * 0.22; p.scaling.set(0.95, 0.6, 1.02); }
      const g = N['grip' + s], cop = fore(part(g, ball(scene, 0.15, 7), V(0, 0.005, -0.012), D.gold)); cop.scaling.set(0.98, 0.9, 1.02); fore(part(g, cone(scene, 0.1, 0.07, 5), V(0, 0.005, -0.105), D.gold2)).rotation.x = -Math.PI / 2;
      const fan = fore(part(g, half(scene, 0.15, 7), V(sx * 0.055, 0.005, 0), D.gold2)); fan.rotation.z = -sx * Math.PI / 2; fan.scaling.y = 0.4;
      fore(part(g, lathe(scene, 'kCuff', 0.09, t => 0.066 + 0.024 * (1 - t) ** 1.5, { tess: 18, round: 0.05 }), V(0, -0.195, 0), D.gold2));
      const k = N['knee' + s], knee = part(k, ball(scene, 0.19, 8), V(0, 0.005, 0.022), D.gold); knee.scaling.set(0.95, 0.8, 0.95); const kf = part(k, half(scene, 0.17, 7), V(sx * 0.07, 0.005, 0.005), D.gold2); kf.rotation.z = -sx * Math.PI / 2; kf.scaling.y = 0.4; const kp = part(k, cone(scene, 0.09, 0.07, 4), V(0, 0.02, 0.128), D.gold2); kp.rotation.x = Math.PI / 2; kp.scaling.x = 0.6;
      // iron shoes: a plate over the instep and a pointed cap on the toes
      const shoe = part(N['ankle' + s], half(scene, 0.2, 9), V(sx * 0.012, -0.066, 0.045), D.gold); shoe.scaling.set(0.74, 0.98, 1.3); shoe.rotation.y = sx * 0.22; const heel = part(N['ankle' + s], half(scene, 0.15, 7), V(-sx * 0.004, -0.066, -0.035), D.gold2); heel.scaling.set(0.8, 1.1, 0.95);
      const cap = part(N['toe' + s], half(scene, 0.2, 9), V(sx * 0.022, -0.022, 0.035), D.gold2); cap.rotation.y = sx * 0.22; deform(cap, (x, y, z) => [x * 0.74 * (1 - 0.55 * smooth(0.03, 0.1, z)), y * 0.62, z * 1.25]);
    }
    // belt, tabard before and behind, and two plates over the thighs
    part(N.waist, ring(scene, 0.38, 0.04), V(0, 0.07, 0), D.leather).scaling.set(1, 1.2, 0.78); part(N.waist, cyl(scene, 0.03, 0.09, 0.1, 16), V(0, 0.07, 0.165), D.gold2).rotation.x = Math.PI / 2; part(N.waist, ball(scene, 0.045, 5), V(0, 0.07, 0.18), D.red);
    for (const s of [1, -1]) { const m = part(N.waist, MeshBuilder.CreateGround('kTab', { width: 0.15, height: 0.6, subdivisionsX: 10, subdivisionsY: 14 }, scene), V(0, -0.24, s > 0 ? 0.192 : -0.182), D.cape); deform(m, (x, y, z) => [x * s * (1 + 0.15 * smooth(0.2, -0.3, z)), z < -0.2 ? z - ragged(x * 40 + s, 0.06) - 0.06 * Math.exp(-((x / 0.03) ** 2)) : z, s * (0.012 * Math.cos(x * 60) * smooth(0.3, 0, z) - x * x * 1.6 + 0.02 * smooth(0.2, -0.1, z))]); hang(m, 0.98, 0.3, 0.8);
      for (const sx of [-1, 1]) hang(part(N.waist, tube(scene, 'kBraid', [0, 1, 2, 3, 4, 5].map(i => V(sx * (0.071 + 0.0022 * i), 0.05 - i * 0.094, s * (0.187 + 0.004 * i))), 0.0065, 5), null, D.gold2), 0.98, 0.3, 0.8); }
    for (const sx of [-1, 1]) { const m = part(N.waist, lathe(scene, 'kTasset', 0.24, t => 0.2 + 0.03 * t, { tess: 20, steps: 5, round: 0 }), V(0, -0.2, 0), D.gold); deform(m, (x, y, z) => { const a = Math.atan2(x, z), want = sx * 0.95 + (Math.abs(a) > 3.1 ? 0 : a / Math.PI) * 0.62, r = Math.hypot(x, z); return [Math.sin(want) * r, y - 0.05 * Math.cos((want - sx * 0.95) * 2.4) * smooth(0, -0.12, y), Math.cos(want) * r * 0.84]; }); hang(m, 0.9, 0.45, 0.75); }
    // the cape: folds that deepen as it falls, a hem burnt and torn
    const A = sk.nodes.capeA = new TransformNode('capeA', scene), C2 = sk.nodes.capeB = new TransformNode('capeB', scene); A.parent = N.chest; A.position.set(0, 0.2, -0.17); C2.parent = A; C2.position.set(0, -0.5, -0.03);
    const cape = part(N.up, MeshBuilder.CreateGround('kCape', { width: 1, height: 1, subdivisionsX: 34, subdivisionsY: 26 }, scene), null, D.cape);
    deform(cape, (x, y, z) => {
      const v = 0.5 - z, u = x * 2, w = 0.25 + 0.2 * v ** 0.8, tear = v > 0.8 ? (v - 0.8) / 0.2 : 0, slit = Math.exp(-(((u - 0.32) / 0.05) ** 2)) + 0.7 * Math.exp(-(((u + 0.5) / 0.045) ** 2)), fold = Math.cos(u * 11 + 0.8 * Math.sin(v * 3)) * 0.03 * smooth(0.02, 0.6, v);
      return [u * w, 0.61 - v * 1.22 + tear * (ragged(u * 5 + 2, 0.12) + slit * 0.24), -0.195 - 0.05 * Math.sin(Math.min(1, v * 2.2) * Math.PI / 2) - 0.035 * v + 0.12 * u * u * (1 - 0.55 * v) + fold];
    });
    cape.metadata = { cape: true };
    for (const sx of [-1, 1]) { const b = part(N.up, cyl(scene, 0.03, 0.085, 0.095, 14), V(sx * 0.185, 0.6, 0.115), D.gold2); b.rotation.set(Math.PI / 2 - 0.4, 0, 0); part(N.up, ball(scene, 0.04, 5), V(sx * 0.185, 0.612, 0.13), D.red); }
    // the greatsword, along +y in its own joint
    const bl = weapon(sk, N), hot = twin(D.edge, 'kBlade' + sk.id);
    part(bl, cyl(scene, 0.42, 0.042, 0.05, 10), V(0, -0.02, 0), D.leather); for (let i = 0; i < 9; i++) part(bl, ring(scene, 0.05, 0.01), V(0, -0.17 + i * 0.038, 0), D.gold2);
    const pom = part(bl, cyl(scene, 0.035, 0.1, 0.1, 16), V(0, -0.27, 0), D.gold); pom.rotation.x = Math.PI / 2; part(bl, ball(scene, 0.05, 5), V(0, -0.27, 0), D.red);
    part(bl, tube(scene, 'kGuard', curve(V(-0.3, 0.33, 0), V(0, 0.08, 0), V(0.3, 0.33, 0), 14), t => 0.017 + 0.014 * Math.sin(t * Math.PI), 8), null, D.gold); for (const sx of [-1, 1]) part(bl, ball(scene, 0.052, 5), V(sx * 0.3, 0.335, 0), D.gold2);
    const sun = part(bl, cyl(scene, 0.06, 0.12, 0.12, 18), V(0, 0.215, 0), D.gold2); sun.rotation.x = Math.PI / 2; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, c = part(bl, cone(scene, 0.06, 0.028, 4), V(Math.sin(a) * 0.08, 0.215 + Math.cos(a) * 0.08, 0), D.gold); c.rotation.z = -a; }
    const S = []; for (let i = 0; i <= 34; i++) { const t = i / 34, y = 0.24 + t * 1.5, end = smooth(1, 0.8, t), w = (0.15 - 0.035 * t + 0.02 * Math.sin(t * 34) * smooth(0.08, 0.2, t) * end) * (0.02 + 0.98 * end ** 0.8); S.push({ t: y, pts: bladeSection(w, 0.034 * (1 - 0.55 * t) * (0.05 + 0.95 * end ** 0.5), { sharp: 0.55, fuller: 0.6 * end, n: 20 }) }); }
    const steel = keep(part(bl, loft(scene, 'kBlade', S, { axis: 'y' }), null, hot)); sk.bladeMesh = steel; if (glow) glow.addIncludedOnlyMesh(steel);
  },
  necro(scene, M, sk, glow, N) {
    const S = bestMats(scene); eyes(scene, sk, glow, S.nEye, 0.019); robe(scene, N, S.robe, S.robe, null, true); part(N.waist, torus(scene, 0.362, 0.034, 24), V(0, 0.06, 0), S.robeTrim).scaling.z = 0.78; hang(part(N.hips, box(scene, 0.06, 0.42, 0.012), V(0.06, -0.16, 0.175), S.robeTrim), 0.98, 0.5);
    const mantle = part(N.up, lathe(scene, 'nMantle', 0.24, t => 0.09 + 0.19 * Math.sqrt(t), { tess: 24 }), V(0, 0.5, -0.005), S.robe); deform(mantle, (x, y, z) => [x * 1.05, y < -0.08 ? -0.08 - (0.03 + ragged(Math.atan2(x, z) * 4, 0.025)) : y, z * 0.78]);
    part(N.up, tube(scene, 'nCord', curve(V(-0.09, 0.6, 0.1), V(0, 0.38, 0.22), V(0.09, 0.6, 0.1), 8), 0.005, 4), null, S.staff); part(N.up, ball(scene, 0.05, 6), V(0, 0.4, 0.2), M.bone).scaling.z = 0.6;
    hoodOn(scene, N, S.robe, 1);
    const st = N.staff, pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(V(Math.sin(t * 9) * 0.012, -0.7 + t * 1.7, Math.cos(t * 7) * 0.01)); } part(st, tube(scene, 'nShaft', pts, t => 0.02 + 0.006 * Math.sin(t * 30), 6), null, S.staff);
    part(st, ball(scene, 0.12, 10), V(0, 1.06, 0), M.bone).scaling.set(0.85, 1, 1); for (const sx of [-1, 1]) part(st, ball(scene, 0.035, 6), V(sx * 0.025, 1.08, 0.045), M.dark);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; part(st, tube(scene, 'nClaw', curve(V(Math.cos(a) * 0.04, 1.1, Math.sin(a) * 0.04), V(Math.cos(a) * 0.09, 1.18, Math.sin(a) * 0.09), V(Math.cos(a) * 0.03, 1.26, Math.sin(a) * 0.03), 5), t => 0.012 * (1 - t * 0.7), 4), null, S.staff); }
    const orb = keep(part(st, ball(scene, 0.09, 10), V(0, 1.19, 0), S.orb)); if (glow) glow.addIncludedOnlyMesh(orb); sk.orb = orb;
  },
};
const Vector3Lerp = (a, b, t) => V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
function weapon(sk, N) { const bl = new TransformNode('bWeapon', N.gripR.getScene()); bl.parent = N.gripR; bl.position.set(0, -0.335, 0.02); bl.rotation.x = -Math.PI / 2; sk.blade = bl; return bl; }
// a copy of a material that shares its pictures (clone() copies those too, and the drawn ones come out empty)
function twin(m, name) { const q = new StandardMaterial(name, m.getScene()); q.diffuseColor = m.diffuseColor.clone(); q.specularColor = m.specularColor.clone(); q.specularPower = m.specularPower; q.diffuseTexture = m.diffuseTexture; q.bumpTexture = m.bumpTexture; q.maxSimultaneousLights = m.maxSimultaneousLights; return q; }
// what the two great foes wear
let BO = null;
function bossMats(scene) {
  if (BO) return BO;
  const G = gearMats(scene), as = (m, n, c, sp, pw) => { const q = twin(m, n); q.diffuseColor = Color3.FromArray(c); q.specularColor = Color3.FromArray(sp); if (pw) q.specularPower = pw; return q; };
  const plain = (n, c, sp = 0.1, pw = 20) => { const m = new StandardMaterial(n, scene); m.diffuseColor = Color3.FromArray(c); m.specularColor = new Color3(sp, sp, sp); m.specularPower = pw; m.maxSimultaneousLights = 10; return m; };
  const shine = (n, c) => { const m = new StandardMaterial(n, scene); m.emissiveColor = Color3.FromArray(c); m.diffuseColor = Color3.Black(); m.disableLighting = true; return m; };
  const metal = (n, c, sp, pw, r) => { const m = plain(n, c, 0, pw); m.specularColor = Color3.FromArray(sp); m.reflectionTexture = sheen(scene); m.reflectionColor = Color3.FromArray(r); return m; };
  BO = {
    bronze: as(G.brass, 'boBronze', [0.16, 0.32, 0.26], [0.35, 0.45, 0.38], 30), oldGold: as(G.brass, 'boGold', [0.66, 0.5, 0.2], [0.8, 0.65, 0.35], 40), steel: as(G.steel, 'boSteel', [0.42, 0.6, 0.58], [0.7, 0.85, 0.85], 50),
    robe: as(bestMats(scene).robe, 'boRobe', [0.07, 0.17, 0.18], [0.1, 0.14, 0.14], 24), coral: plain('boCoral', [0.6, 0.2, 0.16], 0.12), weed: plain('boWeed', [0.05, 0.095, 0.035], 0.35, 40), weedL: plain('boWeedL', [0.11, 0.16, 0.05], 0.3, 40),
    shell: plain('boShell', [0.46, 0.4, 0.36], 0.3, 40), shell2: plain('boShell2', [0.3, 0.28, 0.28], 0.3, 40), pearl: shine('boPearl', [0.3, 0.8, 0.85]), cyan: shine('boCyan', [0.4, 1, 1]),
    iron: as(G.iron, 'boIron', [0.085, 0.08, 0.085], [0.22, 0.2, 0.19], 24), horn: plain('boHorn', [0.16, 0.12, 0.1], 0.35, 30), tusk: plain('boTusk', [0.72, 0.64, 0.48], 0.25, 24), slag: plain('boSlag', [0.12, 0.1, 0.1], 0.2, 14), hide: as(G.dleather, 'boHide', [0.13, 0.05, 0.035], [0.08, 0.06, 0.05], 14), haft: as(G.wood, 'boHaft', [0.12, 0.08, 0.06], [0.08, 0.07, 0.06], 14), fire: shine('boFire', [1, 0.62, 0.15]),
    gold: metal('boKGold', [0.62, 0.44, 0.14], [0.62, 0.44, 0.17], 40, [0.2, 0.145, 0.055]), gold2: metal('boKGold2', [0.3, 0.19, 0.065], [0.42, 0.29, 0.11], 32, [0.14, 0.095, 0.036]), black: metal('boKBlack', [0.075, 0.075, 0.085], [0.45, 0.45, 0.5], 44, [0.11, 0.11, 0.12]), edge: metal('boKEdge', [0.56, 0.55, 0.53], [1, 0.95, 0.85], 70, [0.22, 0.21, 0.2]),
    red: plain('boKRed', [0.36, 0.035, 0.035], 0.05), redD: plain('boKRedD', [0.2, 0.02, 0.025], 0.05), cape: as(bestMats(scene).robe, 'boKCape', [0.4, 0.045, 0.045], [0.05, 0.03, 0.03], 12), leather: as(G.dleather, 'boKLeather', [0.2, 0.12, 0.08], [0.12, 0.1, 0.08], 18), sun: shine('boKSun', [1, 0.78, 0.3]),
  };
  for (const m of [BO.robe, BO.hide, BO.red, BO.cape]) m.backFaceCulling = false;
  BO.cape.twoSidedLighting = BO.red.twoSidedLighting = true;
  return BO;
}
// a belt with a flap of fur before and behind
function loin(scene, N, G, w) {
  part(N.waist, torus(scene, 0.348, 0.032, 24), V(0, 0.05, 0), G.club).scaling.z = 0.765;
  for (const s of [1, -1]) { const m = part(N.waist, MeshBuilder.CreateGround('flap', { width: w, height: 0.38, subdivisionsX: 8, subdivisionsY: 8 }, scene), V(0, -0.13, s > 0 ? 0.158 : -0.142), G.fur);
    deform(m, (x, y, z) => [x * s * (1 - 0.25 * smooth(0.1, -0.18, z)), z < -0.12 ? z - ragged(x * 30, 0.03) : z, s * (0.012 * Math.cos(x * 40) - x * x * 2.2 + 0.03 * smooth(0.12, -0.05, z))]); hang(m, 0.98, 0.62, 0.95); }
}
function bigOne(scene, sk, glow, N, G) {
  eyes(scene, sk, glow, G.eye, 0.02); loin(scene, N, G, 0.2);
  for (const sx of [-1, 1]) part(N.jaw, cone(scene, 0.075, 0.026, 6), V(sx * 0.036, 0.002, 0.092), G.tooth).rotation.set(-0.1, 0, -sx * 0.18);
  part(N.hips, box(scene, 0.09, 0.1, 0.06), V(0.2, -0.03, 0.08), G.leather).rotation.y = -0.6;
  for (const s of 'LR') for (let i = 0; i < 3; i++) { const c = part(N['grip' + s], cone(scene, 0.045, 0.024, 4), V(0, -0.12 - i * 0.035, -0.062), G.metal); c.rotation.x = -Math.PI / 2; c.metadata = { ...(c.metadata || {}), fore: 1 }; }
}
function raider(scene, sk, N, H, G, bow) {
  const coat = H.coat[0], hair = H.hair[0], scarf = H.scarf[0]; gaze(scene, sk, H);
  part(N.waist, torus(scene, 0.348, 0.034, 24), V(0, 0.06, 0), G.dleather).scaling.set(1, 1.25, 0.765); part(N.waist, box(scene, 0.05, 0.045, 0.012), V(0, 0.06, 0.152), G.brass); part(N.hips, ball(scene, 0.1, 8), V(0.15, -0.01, 0.08), G.leather).scaling.set(0.8, 1, 0.65);
  const skirt = hang(part(N.waist, lathe(scene, 'rSkirt', 0.36, t => 0.177 + 0.045 * t, { tess: 32, steps: 9, round: 0 }), V(0, -0.12, 0), G.leather), 0.96, 0.6);
  deform(skirt, (x, y, z) => { const a = Math.atan2(x, z), slit = Math.exp(-((Math.sin(a) / 0.22) ** 2)) * smooth(0.1, -0.17, y); return [x * (1 + 0.05 * Math.sin(a * 6) * smooth(0.1, -0.1, y)), y < -0.12 ? y + ragged(a * 3, 0.018) + slit * 0.13 : y, z * 0.765 * (1 + 0.05 * Math.sin(a * 6) * smooth(0.1, -0.1, y))]; });
  const strap = part(N.up, torus(scene, 0.5, 0.026, 28), V(0, 0.31, 0.012), G.dleather); strap.scaling.set(0.9, 0.7, 0.72); strap.rotation.z = 0.85;
  for (const sx of [-1, 1]) if (!bow || sx < 0) { const p = part(N.up, half(scene, 0.21, 12), V(sx * 0.225, 0.535, 0), G.leather); p.rotation.z = -sx * 0.45; p.scaling.set(1, 0.72, 1.05); for (let i = 0; i < 3; i++) part(p, ball(scene, 0.016, 5), V(sx * 0.07, 0.07, -0.05 + i * 0.05), G.iron); }
  // a scarf over nose and mouth, knotted behind
  const mask = part(N.cap, ball(scene, 2, 26), V(0, -0.125, 0.006), scarf); deform(mask, (x, y, z) => { const f = z > 0 ? 1 : 0, top = 0.62 + 0.22 * Math.exp(-((x / 0.3) ** 2)) * f, over = y > top; return [x * (over ? 0.08 : 0.104) * (1 - 0.3 * smooth(0, -1, y)), Math.min(y, top) * 0.082, (z * 0.124 + f * 0.026 * Math.exp(-((x / 0.22) ** 2)) * smooth(-0.55, 0.05, y)) * (over ? 0.84 : 1)]; });
  const wrap = part(N.neck, lathe(scene, 'rScarf', 0.11, t => 0.078 + 0.04 * t, { tess: 18 }), V(0, 0.03, 0.005), scarf); deform(wrap, (x, y, z) => [x * (1 + 0.05 * Math.sin(y * 90 + Math.atan2(x, z) * 2)), y, z]);
  for (const sx of [-1, 1]) part(N.face, tube(scene, 'rTail', curve(V(sx * 0.01, 0.06, -0.115), V(sx * 0.04, 0.02, -0.155), V(sx * 0.045, -0.09, -0.13), 5), t => 0.014 * (1 - t * 0.4), 5), null, scarf);
  if (!bow) { const cap = part(N.cap, ball(scene, 2, 26), null, hair); deform(cap, (x, y, z) => { const line = -0.95 + 0.95 * smooth(-0.35, 0.75, z) - 0.25 * smooth(0.45, 0.9, Math.abs(x)) * smooth(-0.2, 0.4, z), under = y < line, k = under ? 0.85 : 1.03 + 0.025 * Math.sin(x * 17 + z * 6) * Math.sin(z * 14); return [x * 0.103 * k, (under ? line : y) * 0.108 * (under ? 1 : k), z * 0.115 * k]; }); }
  else {
    hoodOn(scene, N, coat, 0.35);
    const cowl = part(N.neck, lathe(scene, 'rCowl', 0.17, t => 0.1 + 0.085 * t, { tess: 22, round: 0.1 }), V(0, 0.0, -0.01), coat); deform(cowl, (x, y, z) => [x, y < -0.05 ? y + ragged(Math.atan2(x, z) * 3, 0.014) : y, z * 0.92]);
  }
}
// a hood up over the skull, open round the face, hanging to the shoulders (pk: how far its peak falls back)
function hoodOn(scene, N, mat, pk) {
  const h = part(N.cap, ball(scene, 2, 28), V(0, -0.03, -0.004), mat);
  deform(h, (x, y, z) => { const inside = z > 0.25 && y < 0.55 - 1.5 * Math.max(0, Math.abs(x) - 0.5), k = 0.045 * pk * smooth(0.1, -1, z) * smooth(-0.5, 0.7, y); return inside ? [x * 0.085, y * 0.12, z * 0.05] : [x * 0.122 * (1 + 0.12 * smooth(0, -0.8, y)), y * (y > 0 ? 0.152 : 0.17) + k, z * 0.148 - k * 0.8]; });
}
// a long robe in folds; torn at the hem (rag)
function robe(scene, N, mat, under, trim, rag = false) {
  const open = (x, y, z) => { const a = Math.atan2(x, z), s = Math.sign(a) || 1, w = 0, b = s * (w + (Math.PI - w) * Math.abs(a) / Math.PI), r = Math.hypot(x, z) * (1 + (0.045 * Math.sin(a * 9) + 0.03 * Math.sin(a * 5 + 1)) * smooth(0.35, -0.3, y)); return [Math.sin(b) * r, rag && y < -0.35 ? y + ragged(a * 3, 0.05) : y, Math.cos(b) * r * (0.78 + 0.1 * smooth(0.4, -0.3, y))]; };
  const skirt = hang(part(N.waist, lathe(scene, 'sSkirt', 0.95, t => 0.182 + 0.115 * t + 0.03 * t * t, { tess: 40, steps: 16, round: 0 }), V(0, -0.41, 0), mat), 0.98, 0.4); deform(skirt, open);
  if (trim) { const hem = hang(part(N.waist, torus(scene, 0.655, 0.018, 40), V(0, -0.88, 0), trim), 0.98, 0.4); deform(hem, (x, y, z) => { const p = open(x, -0.45, z); return [p[0] * 0.985, y, p[2] * 0.985]; }); }
  for (const s of 'LR') { const sl = part(N['grip' + s], lathe(scene, 'sSleeve', 0.26, t => 0.06 + 0.06 * t * t, { tess: 18, round: 0 }), V(0, -0.125, 0), mat); if (rag) deform(sl, (x, y, z) => [x, y < -0.1 ? y + ragged(Math.atan2(x, z) * 3, 0.03) : y, z]); else { const h = part(N['grip' + s], torus(scene, 0.24, 0.014, 20), V(0, -0.255, 0), trim); h.metadata = { ...(h.metadata || {}), fore: 1 }; } sl.metadata = { ...(sl.metadata || {}), fore: 1 }; }
}
