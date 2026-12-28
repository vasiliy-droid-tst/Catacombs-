// The living who went bad: raiders in patched leather with a scarf over the face, their archers under a hood, and the
// sorcerers they follow, in a wine-red robe with a staff of fire. They hang off the same joints as the dead (skeleton.js)
// and are baked into a few meshes per joint; each one's coat, hair and skin are picked afterwards (dress).
import { MeshBuilder, StandardMaterial, Color3, TransformNode } from '../vendor/babylon.js';
import { V, deform, limb, tube, curve, bump, smooth, lathe, loft, bladeSection } from './shapes.js';
import { makeSurface } from './textures.js';
import { gearMats } from './gear.js';

function part(parent, mesh, pos, mat, rot) {
  mesh.parent = parent; if (pos) mesh.position.copyFrom(pos); if (rot) mesh.rotation.copyFrom(rot);
  mesh.material = mat; mesh.isPickable = false; return mesh;
}
const keep = m => { m.metadata = { ...(m.metadata || {}), keep: true }; return m; };
const ragged = (a, k = 1) => (Math.sin(a * 7.3) * 0.5 + Math.sin(a * 13.1 + 1.7) * 0.3 + Math.sin(a * 23.9 + 0.3) * 0.2) * k;
const ball = (scene, d, seg = 10) => MeshBuilder.CreateSphere('b', { diameter: d, segments: seg }, scene);
const box = (scene, w, h, d) => MeshBuilder.CreateBox('x', { width: w, height: h, depth: d }, scene);
const cyl = (scene, h, top, bot, tess = 10) => MeshBuilder.CreateCylinder('y', { height: h, diameterTop: top, diameterBottom: bot, tessellation: tess }, scene);
const torus = (scene, d, t, tess = 16) => MeshBuilder.CreateTorus('t', { diameter: d, thickness: t, tessellation: tess }, scene);

let HM = null;
const COATS = [[0.34, 0.2, 0.12], [0.2, 0.24, 0.17], [0.27, 0.22, 0.25]], HAIRS = [[0.09, 0.06, 0.04], [0.3, 0.17, 0.08], [0.33, 0.31, 0.29]], SKINS = [[0.72, 0.5, 0.38], [0.55, 0.36, 0.25], [0.8, 0.6, 0.48]], SCARVES = [[0.42, 0.09, 0.07], [0.12, 0.16, 0.24], [0.4, 0.33, 0.2]];
export function humanMats(scene) {
  if (HM) return HM;
  const col = c => new Color3(...c);
  const mk = (n, d, sp = 0.05, power = 16) => { const m = new StandardMaterial(n, scene); m.diffuseColor = col(d); m.specularColor = new Color3(sp, sp, sp); m.specularPower = power; m.maxSimultaneousLights = 10; return m; };
  const surf = (m, kind, opts) => { const s = makeSurface(scene, kind, opts); m.diffuseTexture = s.diffuse; m.bumpTexture = s.normal; return m; };
  const glow = (n, c) => { const m = new StandardMaterial(n, scene); m.emissiveColor = col(c); m.diffuseColor = Color3.Black(); m.disableLighting = true; return m; };
  const set = (n, l, f) => l.map((c, i) => f(n + i, c));
  HM = {
    skin: set('huSkin', SKINS, (n, c) => mk(n, c, 0.12, 24)), hair: set('huHair', HAIRS, (n, c) => mk(n, c, 0.14, 20)),
    coat: set('huCoat', COATS, (n, c) => surf(mk(n, c, 0.1, 18), 'leather', { tile: 4 })), scarf: set('huScarf', SCARVES, (n, c) => surf(mk(n, c, 0.03), 'cloth', { tile: 6 })),
    white: mk('huWhite', [0.85, 0.82, 0.76], 0.5, 60), iris: mk('huIris', [0.07, 0.05, 0.04], 0.7, 70), lip: mk('huLip', [0.45, 0.24, 0.2], 0.1),
    linen: surf(mk('huLinen', [0.45, 0.4, 0.32], 0.03), 'cloth', { tile: 6 }), trous: surf(mk('huTrous', [0.17, 0.15, 0.13], 0.03), 'cloth', { tile: 6 }),
    robe: surf(mk('soRobe', [0.36, 0.05, 0.08], 0.06), 'cloth', { tile: 9 }), lining: surf(mk('soLining', [0.1, 0.07, 0.1], 0.04), 'cloth', { tile: 8 }), pale: mk('soSkin', [0.72, 0.6, 0.52], 0.16, 26),
    beard: mk('soBeard', [0.07, 0.06, 0.07], 0.2, 24), ink: mk('soInk', [0.25, 0.05, 0.05], 0.1), fire: glow('soFire', [1, 0.5, 0.12]), eye: glow('soEye', [1, 0.55, 0.15]),
  };
  return HM;
}
// each one its own man: swap the shared materials of a copy for another of the set (n: which)
export function dress(sk, n) {
  if (!HM) return;
  const pick = k => (n * (k * 2 + 1) + k + (n >> 1)) % 3, map = new Map();
  ['skin', 'hair', 'coat', 'scarf'].forEach((s, k) => { const to = HM[s][pick(k)]; for (const m of HM[s]) map.set(m, to); });
  for (const m of sk.root.getChildMeshes()) if (map.has(m.material)) m.material = map.get(m.material);
}

function hand(scene, el, mat, curl) {
  const palm = part(el, ball(scene, 0.088, 8), V(0, -0.3, 0.008), mat); palm.scaling.set(0.85, 1, 0.48);
  for (let i = 0; i < 4; i++) { const x = -0.026 + i * 0.017, l = i === 0 || i === 3 ? 0.06 : 0.07; part(el, tube(scene, 'hf', curve(V(x, -0.33, 0.01), V(x, -0.33 - l * 0.8, 0.02), V(x, -0.33 - l * (1 - curl * 0.4), 0.012 + l * curl * 0.75), 4), t => 0.0095 * (1 - t * 0.3), 5), null, mat); }
  part(el, tube(scene, 'ht', curve(V(0.034, -0.3, 0.015), V(0.052, -0.325, 0.025), V(0.04, -0.35, 0.05), 4), 0.0105, 5), null, mat);
}
// a man's head: skull, jaw line, nose, ears, brows and eyes (whites, not lamps)
function face(scene, sk, skin, H, { hair = null, brow = null, thin = 0 } = {}) {
  const { head, neck } = sk.nodes;
  part(neck, limb(scene, 'hNeck', 0.17, 0.052, 0.058, { tess: 10 }), V(0, 0.02, -0.005), skin);
  const skull = part(head, ball(scene, 0.24, 20), V(0, 0.1, 0), skin);
  deform(skull, (x, y, z) => {
    const ax = Math.abs(x), f = z > 0 ? 1 : 0;
    let nx = x * 0.84, ny = y * 1.1, nz = z * 1.0;
    nx *= 1 - (0.16 + thin * 0.12) * smooth(0.01, -0.1, y) * (0.4 + 0.6 * f);                  // towards the chin
    nz += 0.014 * smooth(-0.05, -0.1, y) * f;                                                  // the chin
    nx += Math.sign(x) * (0.006 + thin * 0.006) * bump(ax, y, z, 0.075, -0.012, 0.06, 0.045);  // cheekbones
    nx *= 1 - (0.05 + thin * 0.12) * bump(ax, y, z, 0.07, -0.05, 0.07, 0.04);                  // cheeks
    nz += 0.011 * bump(ax, y, z, 0.035, 0.03, 0.11, 0.045); nz -= 0.013 * bump(ax, y, z, 0.038, 0.004, 0.11, 0.028);   // brow, eye sockets
    return [nx, ny, nz];
  });
  const nose = part(head, tube(scene, 'hNose', [V(0, 0.115, 0.112), V(0, 0.088, 0.128), V(0, 0.066, 0.14), V(0, 0.056, 0.122)], t => 0.0095 + 0.006 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.75), 7), null, skin); nose.scaling.x = 1.15;
  for (const sx of [-1, 1]) {
    const ear = part(head, ball(scene, 0.058, 7), V(sx * 0.1, 0.09, -0.008), skin); ear.scaling.set(0.32, 1, 0.65); ear.rotation.y = sx * 0.35;
    const w = part(head, ball(scene, 0.03, 8), V(sx * 0.037, 0.104, 0.094), H.white); w.scaling.set(1, 0.62, 0.7);
    part(head, ball(scene, 0.014, 6), V(sx * 0.0365, 0.103, 0.1035), H.iris).scaling.z = 0.5;
    const lid = part(head, ball(scene, 0.036, 7), V(sx * 0.037, 0.1115, 0.0925), skin); lid.scaling.set(1.1, 0.42, 0.8); lid.rotation.z = -sx * 0.22;     // a hard stare
    const b = part(head, tube(scene, 'hBrow', curve(V(sx * 0.014, 0.12, 0.119), V(sx * 0.036, 0.133, 0.117), V(sx * 0.062, 0.127, 0.099), 4), t => 0.0058 * (1 - t * 0.5), 5), null, brow || hair || skin);
    b.position.y = -0.002;
  }
  part(head, box(scene, 0.046, 0.0065, 0.01), V(0, 0.034, 0.113), H.lip);
  const jaw = keep(part(head, ball(scene, 0.13, 10), V(0, -0.02, 0), skin));
  deform(jaw, (x, y, z) => [x * 0.8 * (1 - 0.3 * smooth(0, 0.06, z)), y * 0.36 + 0.012, z * 0.85 + 0.034]);
  sk.nodes.jaw = jaw;
}

// a raider; bow: the archer among them (the bow itself comes from buildArcherGear)
export function buildRaider(scene, M, sk, glow, bow) {
  const H = humanMats(scene), G = gearMats(scene), N = sk.nodes, { hips, spine, neck, head } = N;
  const coat = H.coat[0], skin = H.skin[0], hair = H.hair[0], scarf = H.scarf[0];
  // trousers' seat, belt with a buckle, pouch; the coat's skirts, split front and back
  part(hips, lathe(scene, 'rSeat', 0.22, t => 0.15 + 0.012 * Math.sin(t * Math.PI), { tess: 14 }), V(0, -0.04, 0), H.trous).scaling.z = 0.72;
  const belt = part(hips, torus(scene, 0.335, 0.034, 20), V(0, 0.05, 0), G.dleather); belt.scaling.set(1, 1.25, 0.76);
  part(hips, box(scene, 0.05, 0.045, 0.012), V(0, 0.05, 0.142), G.brass);
  part(hips, ball(scene, 0.1, 8), V(0.14, -0.01, 0.07), G.leather).scaling.set(0.8, 1, 0.65);
  const skirt = part(hips, lathe(scene, 'rSkirt', 0.34, t => 0.168 + 0.055 * t, { tess: 22, steps: 8, round: 0.05 }), V(0, -0.12, 0), coat);
  deform(skirt, (x, y, z) => { const a = Math.atan2(x, z), slit = Math.exp(-((Math.sin(a) / 0.22) ** 2)) * smooth(0.1, -0.17, y); return [x * (1 + 0.05 * Math.sin(a * 6) * smooth(0.1, -0.1, y)), y < -0.12 ? y + ragged(a * 3, 0.018) + slit * 0.13 : y, z * 0.76]; });
  // body: a linen shirt under a leather jerkin, laced in front, with a strap across
  const chest = part(spine, lathe(scene, 'rChest', 0.6, t => 0.152 + 0.05 * Math.exp(-(((t - 0.24) / 0.27) ** 2)) - 0.012 * smooth(0.5, 1, t), { tess: 18, steps: 14, round: 0.35 }), V(0, 0.3, 0), coat);
  deform(chest, (x, y, z) => [x * 1.02, y, z * 0.66 + 0.016 * bump(Math.abs(x), y, z, 0.075, 0.13, 0.12, 0.13)]);
  part(spine, lathe(scene, 'rCollar', 0.09, t => 0.075 + 0.03 * t, { tess: 14, round: 0.1 }), V(0, 0.6, -0.005), H.linen).scaling.z = 0.85;
  for (let i = 0; i < 5; i++) part(spine, box(scene, 0.052, 0.006, 0.006), V(0, 0.5 - i * 0.055, 0.139 - Math.abs(i - 1) * 0.002), G.cord).rotation.z = i % 2 ? 0.35 : -0.35;
  const strap = part(spine, torus(scene, 0.5, 0.026, 24), V(0, 0.32, 0.0), G.dleather); strap.scaling.set(0.84, 0.7, 0.62); strap.rotation.set(Math.PI / 2 - 0.0, 0, 0); strap.rotation.set(0, 0, 0.85);
  for (const sx of [-1, 1]) {
    const cap = part(spine, ball(scene, 0.17, 10), V(sx * 0.2, 0.555, 0), coat); cap.scaling.set(1, 0.78, 0.92);
    if (!bow || sx < 0) { const p = part(spine, MeshBuilder.CreateSphere('rPad', { diameter: 0.21, segments: 10, slice: 0.5 }, scene), V(sx * 0.215, 0.55, 0), G.leather); p.rotation.z = -sx * 0.4; p.scaling.set(1, 0.72, 1.05); for (let i = 0; i < 3; i++) part(p, ball(scene, 0.016, 5), V(sx * 0.07, 0.07, -0.05 + i * 0.05), G.iron); }
  }
  face(scene, sk, skin, H, { hair });
  // a scarf over nose and mouth, knotted behind
  const mask = part(head, ball(scene, 0.235, 18), V(0, 0.052, 0.006), scarf);
  deform(mask, (x, y, z) => { const f = z > 0 ? 1 : 0; const top = 0.03 + 0.02 * Math.exp(-((x / 0.035) ** 2)) * f, over = y * 0.75 > top; return [x * (over ? 0.8 : 0.9) * (1 - 0.18 * smooth(0, -0.1, y)), Math.min(y * 0.75, top), (z * 1.04 + f * 0.04 * Math.exp(-((x / 0.03) ** 2)) * smooth(-0.05, 0.005, y)) * (over ? 0.88 : 1)]; });
  part(neck, lathe(scene, 'rScarf', 0.12, t => 0.082 + 0.035 * t, { tess: 14 }), V(0, 0.035, 0.0), scarf);
  for (const sx of [-1, 1]) part(head, tube(scene, 'rTail', curve(V(sx * 0.01, 0.06, -0.12), V(sx * 0.04, 0.02, -0.16), V(sx * 0.045, -0.09, -0.135), 5), t => 0.014 * (1 - t * 0.4), 5), null, scarf);
  if (!bow) {
    // cropped hair close to the skull (what lies below the hairline is tucked inside the head), and a scar through the brow
    const cap = part(head, ball(scene, 0.25, 22), V(0, 0.103, -0.004), hair);
    deform(cap, (x, y, z) => { const line = -0.075 + 0.15 * smooth(-0.03, 0.085, z) - 0.03 * smooth(0.05, 0.1, Math.abs(x)) * smooth(-0.02, 0.05, z), under = y < line, k = under ? 0.86 : 1; return [x * 0.855 * k, (under ? line : y) * 1.1, z * 1.0 * k]; });
    part(head, tube(scene, 'rScar', curve(V(0.045, 0.15, 0.107), V(0.05, 0.11, 0.114), V(0.056, 0.07, 0.102), 4), 0.0032, 4), null, H.lip);
  }
  else {
    // a deep hood, open round the face
    const hood = part(head, ball(scene, 0.285, 24), V(0, 0.098, -0.012), coat);
    deform(hood, (x, y, z) => { const inside = z > 0.035 && y < 0.082 - 1.9 * Math.max(0, Math.abs(x) - 0.075); const peak = 0.03 * smooth(0.02, -0.14, z) * smooth(-0.06, 0.1, y); return inside ? [x * 0.72, y * 0.8, z * 0.5] : [x * 0.92, y * 1.1 + peak * 0.4, z * 1.02 - peak]; });
    const cowl = part(neck, lathe(scene, 'rCowl', 0.17, t => 0.1 + 0.075 * t, { tess: 18, round: 0.1 }), V(0, 0.005, -0.012), coat); deform(cowl, (x, y, z) => [x, y < -0.05 ? y + ragged(Math.atan2(x, z) * 3, 0.014) : y, z * 0.92]);
  }
  // arms: linen sleeves, leather bracers, gloves; legs: trousers in tall boots
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side], hp = N['hip' + side], kn = N['knee' + side];
    part(sh, limb(scene, 'rUpper', 0.32, 0.062, 0.048, { bulge: 0.1, at: 0.3, tess: 11 }), V(0, -0.14, 0), H.linen);
    part(el, ball(scene, 0.092, 8), V(0, 0, 0), H.linen);
    part(el, limb(scene, 'rFore', 0.26, 0.046, 0.034, { bulge: 0.12, at: 0.25, tess: 11 }), V(0, -0.13, 0), H.linen);
    part(el, lathe(scene, 'rBracer', 0.15, t => 0.05 - 0.009 * t, { tess: 12, round: 0.1 }), V(0, -0.175, 0), G.leather);
    for (let i = 0; i < 2; i++) part(el, torus(scene, 0.095 - i * 0.008, 0.009, 14), V(0, -0.14 - i * 0.07, 0), G.dleather);
    hand(scene, el, G.dleather, side === 'R' ? 1.2 : bow ? 1.1 : 0.7);
    part(hp, limb(scene, 'rThigh', 0.46, 0.082, 0.056, { bulge: 0.05, at: 0.3, tess: 12 }), V(0, -0.22, 0), H.trous);
    part(kn, ball(scene, 0.11, 8), V(0, 0, 0.004), H.trous);
    part(kn, limb(scene, 'rBoot', 0.4, 0.062, 0.044, { bulge: 0.12, at: 0.28, tess: 12 }), V(0, -0.23, 0), G.dleather);
    part(kn, torus(scene, 0.128, 0.022, 16), V(0, -0.075, 0), G.leather);
    const foot = part(kn, ball(scene, 0.13, 10), V(0, -0.45, 0.045), G.dleather); foot.scaling.set(0.72, 0.52, 1.65);
    part(kn, box(scene, 0.085, 0.018, 0.2), V(0, -0.478, 0.04), M.dark);
  }
  if (!bow) {
    // a broad single-edged sword, a dagger at the belt
    const el = N.elbowR, sec = (w, c) => ({ pts: bladeSection(w, 0.011, { fuller: 0.35 }), c: [c, 0] });
    const blade = part(el, loft(scene, 'rBlade', [{ t: 0.04, ...sec(0.036, 0) }, { t: 0.25, ...sec(0.04, 0.002) }, { t: 0.48, ...sec(0.05, 0.008) }, { t: 0.6, ...sec(0.034, 0.018) }, { t: 0.68, ...sec(0.004, 0.032) }]), V(0, -0.345, 0.03), G.steel || G.iron); blade.rotation.z = Math.PI / 2;
    part(el, box(scene, 0.022, 0.13, 0.02), V(0, -0.345, 0.06), G.brass);
    part(el, cyl(scene, 0.12, 0.026, 0.026, 8), V(0, -0.345, -0.005), G.dleather, V(Math.PI / 2, 0, 0));
    part(el, ball(scene, 0.036, 7), V(0, -0.345, -0.07), G.brass);
    part(hips, cyl(scene, 0.2, 0.035, 0.016, 8), V(-0.17, -0.07, 0.04), G.dleather).rotation.set(-0.3, 0, -0.12);
    part(hips, cyl(scene, 0.09, 0.02, 0.02, 6), V(-0.158, 0.07, 0.085), G.wood).rotation.set(-0.3, 0, -0.12);
  }
}

export function buildSorcerer(scene, M, sk, glow) {
  const H = humanMats(scene), G = gearMats(scene), N = sk.nodes, { hips, spine, neck, head } = N;
  // the robe: open in front over a dark one, a gilt hem and sash
  const under = part(hips, lathe(scene, 'sUnder', 0.94, t => 0.155 + 0.13 * t * t, { tess: 18, steps: 10, round: 0.04 }), V(0, -0.43, 0), H.lining); under.scaling.z = 0.88;
  const skirt = part(hips, lathe(scene, 'sSkirt', 0.94, t => 0.172 + 0.17 * t * t, { tess: 28, steps: 14, round: 0.05 }), V(0, -0.42, 0), H.robe);
  const open = (x, y, z) => { const a = Math.atan2(x, z), s = Math.sign(a) || 1, w = 0.5 * smooth(0.45, -0.45, y), b = s * (w + (Math.PI - w) * Math.abs(a) / Math.PI), r = Math.hypot(x, z) * (1 + 0.035 * Math.sin(a * 8) * smooth(0.3, -0.4, y)); return [Math.sin(b) * r, y, Math.cos(b) * r * 0.9]; };
  deform(skirt, (x, y, z) => open(x, y, z));
  const hem = part(hips, torus(scene, 0.7, 0.02, 30), V(0, -0.875, 0), G.brass); deform(hem, (x, y, z) => { const p = open(x, -0.45, z); return [p[0] * 0.985, y, p[2] * 0.985]; });
  part(hips, torus(scene, 0.35, 0.04, 20), V(0, 0.05, 0), G.brass).scaling.set(1, 1, 0.76);
  part(hips, tube(scene, 'sSash', curve(V(0.05, 0.03, 0.145), V(0.075, -0.15, 0.2), V(0.06, -0.38, 0.2), 6), t => 0.018 + 0.012 * t, 6), null, H.lining).scaling.z = 1;
  for (const [x, z, m] of [[-0.12, 0.12, H.scarf[0]], [-0.16, 0.05, G.wood]]) { part(hips, cyl(scene, 0.075, 0.028, 0.045, 8), V(x, -0.03, z), m); part(hips, cyl(scene, 0.02, 0.018, 0.018, 6), V(x, 0.015, z), G.brass); }
  const torso = part(spine, lathe(scene, 'sTorso', 0.62, t => 0.148 + 0.045 * Math.exp(-(((t - 0.25) / 0.28) ** 2)), { tess: 18, steps: 12 }), V(0, 0.3, 0), H.robe); torso.scaling.z = 0.68;
  for (const sx of [-1, 1]) {
    part(spine, tube(scene, 'sTrim', curve(V(sx * 0.055, 0.6, 0.085), V(sx * 0.035, 0.4, 0.16), V(sx * 0.03, 0.06, 0.128), 8), 0.011, 6), null, G.brass);
    const p = part(spine, ball(scene, 0.19, 12), V(sx * 0.195, 0.555, -0.005), H.robe); p.scaling.set(0.9, 0.66, 0.85);
    const m = part(spine, lathe(scene, 'sPauldron', 0.1, t => 0.06 + 0.055 * t, { tess: 14, round: 0.2 }), V(sx * 0.215, 0.575, 0), H.lining); m.rotation.z = -sx * 0.5;
    part(m, torus(scene, 0.232, 0.014, 20), V(0, -0.05, 0), G.brass);
  }
  // a tall collar standing up behind the head
  const collar = part(spine, lathe(scene, 'sCollar', 0.24, t => 0.155 - 0.06 * t, { tess: 24, steps: 8, round: 0 }), V(0, 0.68, -0.015), H.lining);
  deform(collar, (x, y, z) => { const f = smooth(-0.02, 0.09, z); return [x * (1 - 0.1 * f), y - 0.17 * f * smooth(-0.1, 0.12, y), z]; });
  part(spine, ball(scene, 0.052, 8), V(0, 0.5, 0.142), H.fire).scaling.z = 0.5;           // a glowing amulet
  part(spine, torus(scene, 0.066, 0.012, 14), V(0, 0.5, 0.14), G.brass).rotation.x = Math.PI / 2;
  face(scene, sk, H.pale, H, { brow: H.beard, thin: 1 });
  // shaven, with inked lines over the crown; a pointed beard; embers in the eyes
  for (const a of [-0.55, 0, 0.55]) part(head, tube(scene, 'sInk', Array.from({ length: 9 }, (_, i) => { const b = 0.35 + i * 0.22, w = Math.sin(a) * 0.62, r = 0.1005; return V(w * r * Math.sin(b + 0.25), 0.1 + Math.sin(b) * r * 1.33 * Math.sqrt(1 - w * w * 0.7), Math.cos(b) * r * 1.2 * Math.sqrt(1 - w * w * 0.5)); }), t => 0.0058 * (1 - t * 0.35), 5), null, H.ink);
  const beard = part(head, tube(scene, 'sBeard', curve(V(0, 0.008, 0.1), V(0, -0.05, 0.135), V(0, -0.125, 0.115), 7), t => 0.03 * (1 - t) ** 0.8 + 0.003, 8), null, H.beard); beard.scaling.x = 1.1;
  for (const sx of [-1, 1]) part(head, tube(scene, 'sMo', curve(V(sx * 0.004, 0.045, 0.127), V(sx * 0.032, 0.045, 0.122), V(sx * 0.044, 0.002, 0.098), 5), t => 0.008 * (1 - t * 0.5), 5), null, H.beard);
  for (const sx of [-1, 1]) { const e = keep(part(head, ball(scene, 0.0125, 6), V(sx * 0.0365, 0.1025, 0.106), H.eye)); sk.eyes.push(e); if (glow) glow.addIncludedOnlyMesh(e); }
  // wide sleeves, thin hands
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side], hp = N['hip' + side], kn = N['knee' + side];
    part(sh, limb(scene, 'sUpper', 0.32, 0.066, 0.066, { tess: 12 }), V(0, -0.14, 0), H.robe);
    part(el, lathe(scene, 'sSleeve', 0.27, t => 0.064 + 0.055 * t * t, { tess: 16, round: 0.1 }), V(0, -0.12, 0), H.robe);
    part(el, torus(scene, 0.235, 0.016, 20), V(0, -0.255, 0), G.brass);
    part(el, limb(scene, 'sWrist', 0.12, 0.028, 0.024, { tess: 8 }), V(0, -0.24, 0), H.pale);
    hand(scene, el, H.pale, side === 'L' ? 1.2 : 0.35);
    part(hp, limb(scene, 'sThigh', 0.45, 0.07, 0.055, { tess: 8 }), V(0, -0.225, 0), H.lining);
    part(kn, limb(scene, 'sShin', 0.42, 0.055, 0.04, { tess: 8 }), V(0, -0.22, 0), H.lining);
    const foot = part(kn, ball(scene, 0.115, 8), V(0, -0.45, 0.05), G.dleather); foot.scaling.set(0.7, 0.48, 1.7);
  }
  // the staff: black wood shod with brass, a claw of gilt round a coal that never goes out
  const st = new TransformNode('sStaffN', scene); st.parent = N.elbowL; st.position.set(0, -0.335, 0.02); st.rotation.x = Math.PI / 2;
  part(st, tube(scene, 'sShaft', [V(0, -0.75, 0), V(0.004, -0.2, 0.004), V(-0.003, 0.4, 0), V(0, 0.98, 0)], t => 0.0165 + 0.004 * Math.sin(t * 22), 8), null, G.wood);
  for (const y of [-0.74, 0.18, 0.95]) part(st, cyl(scene, 0.05, 0.045, 0.045, 10), V(0, y, 0), G.brass);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; part(st, tube(scene, 'sClaw', curve(V(Math.cos(a) * 0.02, 0.97, Math.sin(a) * 0.02), V(Math.cos(a) * 0.12, 1.07, Math.sin(a) * 0.12), V(Math.cos(a) * 0.03, 1.21, Math.sin(a) * 0.03), 6), t => 0.0125 * (1 - t * 0.6), 5), null, G.brass); }
  const orb = keep(part(st, ball(scene, 0.095, 10), V(0, 1.085, 0), H.fire)); if (glow) glow.addIncludedOnlyMesh(orb); sk.orb = orb;
}
