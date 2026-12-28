// The dead, sculpted: skeletons with real ribcages, pelvises and jaws; shambling zombies with sunken faces and
// torn clothes; wiry goblins with leaf ears and hooked noses, and hulking brutes. Every piece hangs off the same
// joints as before (and as the hitboxes), and skeleton.js bakes them into a few meshes per joint afterwards.
import { MeshBuilder, StandardMaterial, Color3 } from '../vendor/babylon.js';
import { V, deform, limb, tube, curve, bump, smooth, lathe } from './shapes.js';

function part(parent, mesh, pos, mat, rot) {
  mesh.parent = parent;
  if (pos) mesh.position.copyFrom(pos);
  if (rot) mesh.rotation.copyFrom(rot);
  mesh.material = mat;
  mesh.isPickable = false;
  return mesh;
}
const keep = m => { m.metadata = { ...(m.metadata || {}), keep: true }; return m; };
// a cheap repeatable "random" so every corpse is torn the same way on every screen
const hash = (a) => { const s = Math.sin(a * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const ragged = (a, k = 1) => (Math.sin(a * 7.3) * 0.5 + Math.sin(a * 13.1 + 1.7) * 0.3 + Math.sin(a * 23.9 + 0.3) * 0.2) * k;

const ball = (scene, d, seg = 10) => MeshBuilder.CreateSphere('b', { diameter: d, segments: seg }, scene);
const box = (scene, w, h, d) => MeshBuilder.CreateBox('x', { width: w, height: h, depth: d }, scene);
const cone = (scene, h, d, tess = 6) => MeshBuilder.CreateCylinder('c', { height: h, diameterTop: 0, diameterBottom: d, tessellation: tess }, scene);
const cyl = (scene, h, top, bot, tess = 10) => MeshBuilder.CreateCylinder('y', { height: h, diameterTop: top, diameterBottom: bot, tessellation: tess }, scene);

// fingers curling from the palm: n of them, spread across width, each a tapering tube
function fingers(scene, parent, mat, { n = 4, y = -0.3, width = 0.06, len = 0.08, r = 0.008, curl = 0.6, z = 0.012, claw = null, clawLen = 0.03 }) {
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? 0 : -width / 2 + (width * i) / (n - 1);
    const l = len * (i === 0 || i === n - 1 ? 0.85 : 1);
    const a = V(x, y, z), c = V(x * 1.05, y - l * 0.7, z + l * 0.15), b = V(x * 1.05, y - l * (1 - curl * 0.35), z + l * curl * 0.7);
    part(parent, tube(scene, 'finger', curve(a, c, b, 4), t => r * (1 - t * 0.35), 5), null, mat);
    if (claw) {
      const k = part(parent, cone(scene, clawLen, r * 1.6, 5), V(b.x, b.y - clawLen * 0.2, b.z + clawLen * 0.3), claw);
      k.rotation.x = 2.2;
    }
  }
  // thumb
  const a = V(width / 2 + r, y + 0.02, z), b = V(width / 2 + r * 2, y - len * 0.5, z + len * 0.5);
  part(parent, tube(scene, 'thumb', curve(a, V(width / 2 + r * 2.5, y - len * 0.2, z + r), b, 4), t => r * 1.1 * (1 - t * 0.3), 5), null, mat);
}

// ------------------------------------------------------------------ skeleton
export function buildBones(scene, M, sk, glow, eyeMat, bladeMat, hipW, sword = true) {
  const bone = M.bone, dark = M.dark, N = sk.nodes, { hips, spine, neck, head } = N;
  // pelvis: flared wings, the sacrum behind, the pubic arch in front, sockets for the thighs
  for (const sx of [-1, 1]) {
    const wing = part(hips, ball(scene, 0.15, 10), V(sx * 0.08, 0.045, -0.02), bone);
    deform(wing, (x, y, z) => [x, y * (1 - 0.35 * smooth(0, -0.07, y)), z * 0.16 + 0.02 * (x * x) * 40]);
    wing.rotation.set(0.25, sx * 0.75, sx * 0.3);
    part(hips, ball(scene, 0.052, 8), V(sx * hipW, -0.02, 0), bone);
    part(hips, tube(scene, 'isch', curve(V(sx * 0.04, -0.05, 0.05), V(sx * 0.075, -0.07, 0.0), V(sx * 0.06, 0.0, -0.03), 5), 0.014, 5), null, bone);
  }
  part(hips, tube(scene, 'pubis', curve(V(-0.05, -0.04, 0.055), V(0, -0.085, 0.085), V(0.05, -0.04, 0.055), 6), 0.013, 5), null, bone);
  part(hips, limb(scene, 'sacrum', 0.13, 0.04, 0.016, { flat: 0.45, tess: 6 }), V(0, 0.0, -0.06), bone, V(0.35, 0, 0));
  // spine: a gentle S of vertebrae, each with a spike behind
  for (let i = 0; i < 11; i++) {
    const y = 0.03 + i * 0.052, z = -0.07 - Math.sin((i / 10) * Math.PI) * 0.018 + (i > 7 ? (i - 7) * 0.008 : 0);
    part(spine, cyl(scene, 0.03, 0.05 - i * 0.0015, 0.052 - i * 0.0015, 8), V(0, y, z), bone);
    const sp = part(spine, cone(scene, 0.04, 0.022, 4), V(0, y - 0.005, z - 0.035), bone); sp.rotation.x = -1.9;
  }
  // ribcage: seven pairs curving from the spine round to the breastbone (the lowest two float free)
  for (let i = 0; i < 7; i++) {
    const y = 0.52 - i * 0.042, w = 0.085 + 0.065 * Math.sin(Math.PI * (i + 1.4) / 8.5);
    const float = i >= 5;
    for (const sx of [-1, 1]) {
      const back = curve(V(sx * 0.02, y, -0.075), V(sx * w * 0.9, y + 0.02, -0.095), V(sx * w * 1.04, y - 0.035, 0.0), 5);
      const end = float ? V(sx * w * 0.8, y - 0.07, 0.07) : V(sx * 0.026, y - 0.075 - i * 0.004, 0.112);
      const front = curve(back[back.length - 1], V(sx * w * 1.0, y - 0.07, 0.085), end, 5).slice(1);
      part(spine, tube(scene, 'rib', [...back, ...front], t => 0.011 * (1 - t * 0.35), 5), null, bone);
    }
  }
  part(spine, limb(scene, 'sternum', 0.21, 0.024, 0.014, { flat: 0.35, tess: 6 }), V(0, 0.4, 0.115), bone, V(-0.15, 0, 0));
  for (const sx of [-1, 1]) {
    // collarbones and shoulder blades
    part(spine, tube(scene, 'clav', curve(V(sx * 0.02, 0.52, 0.115), V(sx * 0.11, 0.575, 0.085), V(sx * 0.21, 0.565, 0.0), 6), 0.012, 5), null, bone);
    const sc = part(spine, ball(scene, 0.2, 8), V(sx * 0.115, 0.46, -0.105), bone);
    sc.scaling.set(0.5, 0.75, 0.1); sc.rotation.set(0.15, sx * 0.35, sx * 0.25);
  }
  for (let i = 0; i < 3; i++) part(neck, cyl(scene, 0.03, 0.04, 0.042, 8), V(0, -0.02 + i * 0.04, -0.02), bone);
  // skull: a sphere pushed into shape (long at the back, narrow jaw line, cheekbones, brow ridge, upper jaw)
  const skull = part(head, ball(scene, 0.22, 18), V(0, 0.1, 0), bone);
  deform(skull, (x, y, z) => {
    const face = z > 0 ? 1 : 0;
    let nx = x * 0.9, ny = y * 0.94, nz = z * 1.06;
    nx *= 1 - 0.3 * smooth(0.0, -0.09, y) * face;                          // narrow towards the teeth
    nz += 0.018 * smooth(-0.01, -0.08, y) * face;                          // upper jaw juts forward
    nx += Math.sign(x) * 0.014 * bump(Math.abs(x), y, z, 0.07, -0.01, 0.06, 0.045);   // cheekbones
    nz += 0.012 * bump(Math.abs(x), y, z, 0.04, 0.035, 0.1, 0.045);         // brow ridge
    nx *= 1 - 0.07 * bump(Math.abs(x), y, z, 0.1, 0.0, -0.01, 0.06);        // temples
    ny -= 0.012 * smooth(0.0, -0.1, y) * (1 - face);                        // the back of the skull hangs low
    return [nx, ny, nz];
  });
  for (const sx of [-1, 1]) {
    const so = part(head, ball(scene, 0.058, 8), V(sx * 0.04, 0.108, 0.098), dark); so.scaling.z = 0.6;
    const eye = keep(part(head, ball(scene, 0.024, 6), V(sx * 0.04, 0.106, 0.112), eyeMat));
    sk.eyes.push(eye);
    if (glow) glow.addIncludedOnlyMesh(eye);
  }
  const nose = part(head, cyl(scene, 0.012, 0.0, 0.032, 3), V(0, 0.062, 0.122), dark); nose.rotation.set(Math.PI / 2, 0, Math.PI);
  for (let i = 0; i < 8; i++) {
    const a = -0.85 + (i / 7) * 1.7;
    part(head, box(scene, 0.011, 0.018, 0.009), V(Math.sin(a) * 0.045, 0.024, 0.065 + Math.cos(a) * 0.045), bone).rotation.y = a;
  }
  // the jaw: a U of bone hinged just below the ears, with its own teeth
  const jaw = keep(part(head, ball(scene, 0.12, 12), V(0, -0.04, 0), bone));
  deform(jaw, (x, y, z) => {
    const fz = (z + 0.06) / 0.12;                                         // 0 at the back, 1 at the chin
    return [x * (1 - 0.35 * fz) * 0.95, y * 0.32 - 0.004 + (y > 0 ? -0.004 : 0), z * 0.75 + 0.042];
  });
  for (const sx of [-1, 1]) part(jaw, limb(scene, 'ramus', 0.05, 0.012, 0.014, { flat: 0.6, tess: 6 }), V(sx * 0.052, 0.022, 0.0), bone, V(0.15, 0, 0));
  for (let i = 0; i < 8; i++) {
    const a = -0.85 + (i / 7) * 1.7;
    part(jaw, box(scene, 0.01, 0.016, 0.009), V(Math.sin(a) * 0.038, 0.016, 0.035 + Math.cos(a) * 0.04), bone).rotation.y = a;
  }
  N.jaw = jaw;
  // arms: knobbly humerus, the two forearm bones, a bony hand; the right one grips a notched old sword
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side], sx = side === 'L' ? -1 : 1;
    part(sh, ball(scene, 0.048, 8), V(0, 0, 0), bone);
    part(sh, limb(scene, 'humerus', 0.27, 0.022, 0.019, { knob: 0.7, tess: 7 }), V(0, -0.15, 0), bone);
    part(el, limb(scene, 'ulna', 0.25, 0.015, 0.011, { knob: 0.6, tess: 6 }), V(-sx * 0.011, -0.135, -0.004), bone);
    part(el, limb(scene, 'radius', 0.24, 0.011, 0.015, { knob: 0.6, tess: 6 }), V(sx * 0.012, -0.135, 0.006), bone);
    part(el, box(scene, 0.05, 0.035, 0.025), V(0, -0.285, 0.004), bone);
    fingers(scene, el, bone, { y: -0.3, width: 0.045, len: 0.075, r: 0.0065, curl: side === 'R' ? 1.2 : 0.5 });
    if (side === 'R' && sword) {
      const sword = part(el, limb(scene, 'blade', 0.56, 0.028, 0.004, { flat: 0.18, tess: 8 }), V(0, -0.34, 0.33), bladeMat, V(-Math.PI / 2, 0, 0));
      deform(sword, (x, y, z) => [x * (1 - 0.25 * (Math.sin(y * 60) > 0.85 ? 1 : 0)), y, z]);   // notches
      part(el, box(scene, 0.12, 0.018, 0.022), V(0, -0.34, 0.04), bladeMat);
      part(el, cyl(scene, 0.09, 0.024, 0.024, 6), V(0, -0.34, -0.01), M.dark, V(Math.PI / 2, 0, 0));
    }
  }
  // legs: femur with its ball, kneecap, shin and calf bones, a foot of little bones
  for (const side of ['L', 'R']) {
    const hp = N['hip' + side], kn = N['knee' + side], sx = side === 'L' ? -1 : 1;
    part(hp, limb(scene, 'femur', 0.42, 0.027, 0.024, { knob: 0.7, tess: 7 }), V(0, -0.225, 0), bone);
    part(kn, ball(scene, 0.055, 7), V(0, 0.005, 0.03), bone).scaling.set(1, 1.1, 0.6);
    part(kn, limb(scene, 'tibia', 0.42, 0.024, 0.017, { knob: 0.6, tess: 7 }), V(0, -0.22, 0.005), bone);
    part(kn, limb(scene, 'fibula', 0.4, 0.01, 0.01, { knob: 0.6, tess: 5 }), V(sx * 0.024, -0.22, -0.01), bone);
    part(kn, ball(scene, 0.05, 7), V(0, -0.455, -0.015), bone).scaling.set(0.8, 0.9, 1.1);
    part(kn, box(scene, 0.055, 0.03, 0.06), V(0, -0.46, 0.03), bone).rotation.x = -0.25;
    for (let i = 0; i < 5; i++) {
      const x = -0.026 + i * 0.013;
      part(kn, tube(scene, 'toe', curve(V(x, -0.462, 0.055), V(x * 1.1, -0.468, 0.095), V(x * 1.15, -0.475, 0.125 - Math.abs(i - 1.5) * 0.008), 4), 0.0065, 5), null, bone);
    }
  }
}

// ------------------------------------------------------------------ zombie
let zMats = null;
export function zombieMats(scene) {
  if (zMats) return zMats;
  const mk = (n, d, sp = 0.05) => { const m = new StandardMaterial(n, scene); m.diffuseColor = d; m.specularColor = new Color3(sp, sp, sp); m.maxSimultaneousLights = 10; return m; };
  const eye = new StandardMaterial('zEye', scene);
  eye.emissiveColor = new Color3(1, 0.78, 0.25); eye.diffuseColor = Color3.Black(); eye.disableLighting = true;
  zMats = {
    skin: mk('zSkin', new Color3(0.42, 0.48, 0.36), 0.14),      // grey-green, a little clammy
    pale: mk('zPale', new Color3(0.5, 0.53, 0.43), 0.1),
    rot: mk('zRot', new Color3(0.3, 0.12, 0.1), 0.2),           // open wounds
    cloth: mk('zCloth', new Color3(0.26, 0.21, 0.16)),           // rotten tunic
    rag: mk('zRag', new Color3(0.19, 0.16, 0.13)),
    hair: mk('zHair', new Color3(0.08, 0.07, 0.06)),
    nail: mk('zNail', new Color3(0.2, 0.18, 0.12), 0.2),
    eye,
  };
  return zMats;
}

export function buildZombie(scene, M, sk, glow) {
  const Z = zombieMats(scene), N = sk.nodes, { hips, spine, neck, head } = N;
  const seed = sk.id * 1.37;
  // hips: the rotten trousers' waist and a rope belt
  part(hips, lathe(scene, 'zpelvis', 0.22, t => 0.165 + 0.02 * Math.sin(t * Math.PI), { tess: 12 }), V(0, -0.04, 0), Z.cloth).scaling.z = 0.68;
  part(hips, MeshBuilder.CreateTorus('rope', { diameter: 0.34, thickness: 0.025, tessellation: 14 }, scene), V(0, 0.05, 0), Z.rag).scaling.z = 0.7;
  // torso: a sagging body under a torn tunic; one side ripped open to the ribs
  const body = part(spine, lathe(scene, 'zbody', 0.6, t => 0.185 - 0.03 * smooth(0.3, 0.8, t) + 0.035 * Math.exp(-(((t - 0.75) / 0.15) ** 2)), { tess: 14 }), V(0, 0.3, 0), Z.skin);
  body.scaling.z = 0.62;
  const tunic = part(spine, lathe(scene, 'ztunic', 0.66, t => 0.198 - 0.025 * smooth(0.3, 0.8, t) + 0.04 * Math.exp(-(((t - 0.78) / 0.15) ** 2)), { tess: 16, steps: 14 }), V(0, 0.27, 0), Z.cloth);
  tunic.scaling.z = 0.64;
  deform(tunic, (x, y, z) => {
    const a = Math.atan2(x, z);
    let ny = y;
    if (y < -0.2) ny = Math.max(y, -0.2 - (0.13 + ragged(a + seed, 0.06)));     // ragged hem
    // the rip: on the left of the chest the cloth peels back
    const rip = bump(x, y, z, -0.08, 0.02, 0.2, 0.1);
    return [x * (1 + rip * 0.25), ny, z * (1 - rip * 0.6)];
  });
  for (let i = 0; i < 4; i++) {
    const y = 0.38 - i * 0.045;
    part(spine, tube(scene, 'zrib', curve(V(-0.03, y, 0.118), V(-0.08, y + 0.01, 0.112), V(-0.13, y - 0.02, 0.08), 4), 0.008, 5), null, M.bone);
  }
  part(spine, ball(scene, 0.11, 6), V(-0.08, 0.3, 0.1), Z.rot).scaling.set(0.9, 1.4, 0.35);
  part(spine, ball(scene, 0.1, 6), V(0.09, 0.42, 0.115), Z.rot).scaling.set(1, 1.3, 0.35);
  // shoulders sloping into the neck
  for (const sx of [-1, 1]) part(spine, ball(scene, 0.12, 8), V(sx * 0.2, 0.555, 0), Z.cloth).scaling.set(1, 0.8, 0.95);
  part(neck, limb(scene, 'zneck', 0.16, 0.042, 0.05, { tess: 10 }), V(0, 0.03, 0), Z.skin).scaling.z = 0.9;
  for (const sx of [-1, 1]) part(neck, tube(scene, 'tendon', [V(sx * 0.03, 0.09, 0.02), V(sx * 0.05, -0.03, 0.05)], 0.01, 5), null, Z.skin);
  // head: bald, bloated at the top, hollow cheeks, heavy brow, lips gone so the teeth show
  const skull = part(head, ball(scene, 0.25, 18), V(0, 0.1, 0), Z.skin);
  deform(skull, (x, y, z) => {
    const face = z > 0 ? 1 : 0, ax = Math.abs(x);
    let nx = x * 0.9, ny = y * 1.04, nz = z * 1.04;
    nx *= 1 - 0.18 * bump(ax, y, z, 0.075, -0.025, 0.07, 0.06);              // hollow cheeks
    nz += 0.016 * bump(ax, y, z, 0.045, 0.04, 0.11, 0.05);                  // heavy brow
    nx *= 1 - 0.18 * smooth(0.0, -0.1, y) * face;                           // narrow jaw line
    nz += 0.01 * smooth(-0.02, -0.07, y) * face;
    nx += Math.sign(x) * 0.01 * bump(ax, y, z, 0.11, 0.02, -0.02, 0.05);    // swollen above the ears
    return [nx, ny, nz];
  });
  for (const sx of [-1, 1]) {
    const ear = part(head, ball(scene, 0.06, 6), V(sx * 0.112, 0.1, -0.005), Z.pale); ear.scaling.set(0.35, 1, 0.75);
  }
  const nose = part(head, cone(scene, 0.06, 0.04, 6), V(0, 0.075, 0.122), Z.pale); nose.rotation.x = 1.35; nose.scaling.z = 0.7;
  part(head, ball(scene, 0.035, 6), V(0.06, 0.04, 0.095), Z.rot).scaling.z = 0.5;         // rotten patch on the cheek
  for (let i = 0; i < 6; i++) {
    const a = -0.7 + (i / 5) * 1.4;
    if (hash(seed + i) < 0.2) continue;                                                    // a few teeth missing
    part(head, box(scene, 0.012, 0.02, 0.01), V(Math.sin(a) * 0.05, 0.02, 0.075 + Math.cos(a) * 0.048), Z.nail).rotation.y = a;
  }
  part(head, box(scene, 0.085, 0.018, 0.02), V(0, 0.012, 0.11), M.dark);
  // a few lank strands of hair
  for (let i = 0; i < 7; i++) {
    const a = 1.6 + i * 0.5 + hash(seed + i * 3) * 0.3;
    const st = V(Math.sin(a) * 0.1, 0.17, Math.cos(a) * 0.1);
    part(head, tube(scene, 'strand', curve(st, V(st.x * 1.35, 0.13, st.z * 1.35), V(st.x * 1.3, 0.02 - hash(seed + i) * 0.06, st.z * 1.3), 4), t => 0.008 * (1 - t * 0.6), 4), null, Z.hair);
  }
  for (const sx of [-1, 1]) {
    const so = part(head, ball(scene, 0.055, 8), V(sx * 0.045, 0.09, 0.098), M.dark); so.scaling.z = 0.6;
    const eye = keep(part(head, ball(scene, 0.022, 6), V(sx * 0.045, 0.088, 0.115), Z.eye));
    sk.eyes.push(eye);
    if (glow) glow.addIncludedOnlyMesh(eye);
  }
  // slack jaw, hinged at the back
  const jaw = keep(part(head, ball(scene, 0.14, 10), V(0, -0.03, 0.0), Z.skin));
  deform(jaw, (x, y, z) => [x * (1 - 0.3 * smooth(-0.02, 0.06, z)), y * 0.42, z * 0.9 + 0.045]);
  for (let i = 0; i < 6; i++) {
    const a = -0.65 + (i / 5) * 1.3;
    if (hash(seed + i + 9) < 0.25) continue;
    part(jaw, box(scene, 0.011, 0.018, 0.009), V(Math.sin(a) * 0.045, 0.022, 0.05 + Math.cos(a) * 0.04), Z.nail).rotation.y = a;
  }
  N.jaw = jaw;
  // arms: thin and stringy in torn sleeves; long grasping fingers with black nails
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side], sx = side === 'L' ? -1 : 1;
    const sleeve = part(sh, lathe(scene, 'zsleeve', 0.2, t => 0.06 - 0.008 * t, { tess: 10 }), V(0, -0.08, 0), Z.cloth);
    deform(sleeve, (x, y, z) => [x, y < -0.06 ? -0.06 - (0.05 + ragged(Math.atan2(x, z) * 2 + sx + seed, 0.035)) : y, z]);
    part(sh, limb(scene, 'zupper', 0.3, 0.042, 0.032, { bulge: 0.08, at: 0.35, tess: 9 }), V(0, -0.15, 0), Z.skin);
    part(el, ball(scene, 0.05, 7), V(0, 0, -0.005), Z.skin);
    part(el, limb(scene, 'zfore', 0.27, 0.035, 0.024, { bulge: 0.12, at: 0.2, tess: 9 }), V(0, -0.14, 0), Z.skin);
    const palm = part(el, ball(scene, 0.09, 8), V(0, -0.31, 0.008), Z.skin); palm.scaling.set(0.9, 1, 0.42);
    fingers(scene, el, Z.skin, { y: -0.335, width: 0.06, len: 0.1, r: 0.009, curl: 0.45, z: 0.015, claw: Z.nail, clawLen: 0.022 });
    if (side === 'L') part(el, ball(scene, 0.07, 6), V(0.03, -0.12, 0.0), Z.rot).scaling.set(0.4, 1.5, 0.9);
  }
  // legs: ragged trousers; the left one torn off at the knee, bare foot; the right in a rotten shoe
  for (const side of ['L', 'R']) {
    const hp = N['hip' + side], kn = N['knee' + side], sx = side === 'L' ? -1 : 1;
    part(hp, limb(scene, 'zthigh', 0.46, 0.07, 0.05, { bulge: 0.05, tess: 10 }), V(0, -0.225, 0), Z.cloth);
    part(kn, ball(scene, 0.07, 7), V(0, 0, 0.012), side === 'L' ? Z.skin : Z.cloth);
    if (side === 'L') {
      const hem = part(kn, lathe(scene, 'zhem', 0.12, t => 0.056 - 0.004 * t, { tess: 10 }), V(0, -0.04, 0), Z.rag);
      deform(hem, (x, y, z) => [x, y < 0 ? -(0.03 + ragged(Math.atan2(x, z) * 2 + seed, 0.03)) : y, z]);
      part(kn, limb(scene, 'zshin', 0.42, 0.04, 0.028, { bulge: 0.15, at: 0.25, tess: 9 }), V(0, -0.22, 0), Z.skin);
      const foot = part(kn, ball(scene, 0.12, 8), V(0, -0.455, 0.045), Z.skin); foot.scaling.set(0.68, 0.4, 1.5);
      for (let i = 0; i < 4; i++) part(kn, ball(scene, 0.025, 5), V(-0.024 + i * 0.016, -0.465, 0.125 - Math.abs(i - 1.5) * 0.01), Z.skin);
    } else {
      part(kn, limb(scene, 'zshin', 0.42, 0.05, 0.04, { tess: 9 }), V(0, -0.22, 0), Z.rag);
      const shoe = part(kn, ball(scene, 0.13, 8), V(0, -0.45, 0.045), Z.rag); shoe.scaling.set(0.72, 0.48, 1.55);
    }
  }
}

// ------------------------------------------------------------------ goblin and brute
let gMats = null;
export function goblinMats(scene) {
  if (gMats) return gMats;
  const mk = (n, d, sp = 0.05) => { const m = new StandardMaterial(n, scene); m.diffuseColor = d; m.specularColor = new Color3(sp, sp, sp); m.maxSimultaneousLights = 10; return m; };
  const eye = new StandardMaterial('gEye', scene);
  eye.emissiveColor = new Color3(1, 0.32, 0.08); eye.diffuseColor = Color3.Black(); eye.disableLighting = true;
  gMats = {
    skin: mk('gSkin', new Color3(0.33, 0.45, 0.18), 0.2),        // warty green
    dskin: mk('gSkinD', new Color3(0.24, 0.32, 0.14), 0.1),
    oskin: mk('oSkin', new Color3(0.3, 0.36, 0.27), 0.22),        // orcs: a duller, greyer green
    odark: mk('oSkinD', new Color3(0.21, 0.25, 0.19), 0.12),
    braid: mk('oBraid', new Color3(0.06, 0.05, 0.05), 0.15),
    inner: mk('gInner', new Color3(0.42, 0.25, 0.2), 0.1),       // inside the ears
    leather: mk('gLeather', new Color3(0.3, 0.19, 0.1), 0.12),
    fur: mk('gFur', new Color3(0.22, 0.17, 0.12)),
    tooth: mk('gTooth', new Color3(0.78, 0.72, 0.55), 0.25),
    metal: mk('gMetal', new Color3(0.32, 0.3, 0.28), 0.6),
    club: mk('gClub', new Color3(0.28, 0.18, 0.1)),
    eye,
  };
  return gMats;
}

// brute: the big frame, for both the orc brute and the orc warrior (orc), who is leaner and carries a cleaver and a shield
export function buildGoblin(scene, M, sk, glow, brute, orc = false) {
  const G0 = goblinMats(scene), G = brute ? { ...G0, skin: G0.oskin, dskin: G0.odark } : G0, N = sk.nodes, { hips, spine, neck, head } = N;
  const T = orc ? 1.2 : brute ? 1.35 : 1, A = orc ? 1.38 : brute ? 1.6 : 1;   // limb and arm thickness
  // hips: a belt with a pouch, a fur loincloth front and back
  part(hips, lathe(scene, 'ghips', 0.18, t => 0.16 + 0.015 * Math.sin(t * Math.PI), { tess: 12 }), V(0, -0.02, 0), G.leather).scaling.z = 0.7;
  part(hips, MeshBuilder.CreateTorus('gbelt', { diameter: 0.34, thickness: 0.035, tessellation: 14 }, scene), V(0, 0.06, 0), G.club).scaling.z = 0.72;
  for (const [z, s] of [[0.115, 1], [-0.115, -1]]) {
    const flap = part(hips, box(scene, 0.17, 0.28, 0.015), V(0, -0.16, z), G.fur);
    deform(flap, (x, y, zz) => [x * (1 - 0.35 * smooth(0.1, -0.14, y)), y < -0.12 ? y - ragged(x * 30, 0.025) : y, zz + s * 0.01 * Math.cos(x * 12)]);
  }
  part(hips, box(scene, 0.08, 0.09, 0.05), V(0.15, -0.02, 0.07), G.leather).rotation.y = -0.6;
  // torso: a pot belly and a hunched back (goblin); a barrel chest, slabs of shoulder and a gut (brute)
  const chest = part(spine, ball(scene, orc ? 0.5 : brute ? 0.58 : 0.44, 16), V(0, 0.3, 0), G.skin);
  deform(chest, (x, y, z) => {
    const ax = Math.abs(x);
    let nx = x, ny = y * (brute ? 1.25 : 1.35), nz = z * (brute ? 0.78 : 0.72);
    if (brute) {
      nx *= 1.02 + 0.16 * smooth(0.0, 0.25, y) - 0.14 * smooth(0.0, -0.25, y);          // wide shoulders, narrower waist
      nz += 0.03 * bump(ax, y, z, 0.1, 0.12, 0.2, 0.12);                                 // pecs
      if (!orc) nz += 0.05 * bump(ax, y, z, 0.0, -0.18, 0.2, 0.16);                      // gut
      ny += 0.05 * bump(ax, y, z, 0.12, 0.2, -0.05, 0.12);                               // traps
    } else {
      nz += 0.06 * bump(ax, y, z, 0.0, -0.1, 0.2, 0.16);                                 // pot belly
      nz -= 0.04 * bump(ax, y, z, 0.0, 0.15, -0.2, 0.15) - 0.06 * bump(ax, y, z, 0.0, 0.12, -0.2, 0.12);   // hunch
      nx *= 1 - 0.1 * smooth(0.05, 0.22, y);
    }
    return [nx, ny, nz];
  });
  if (!brute) for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) part(spine, tube(scene, 'grib', curve(V(sx * 0.05, 0.42 - i * 0.04, 0.15), V(sx * 0.12, 0.42 - i * 0.04, 0.12), V(sx * 0.17, 0.4 - i * 0.04, 0.05), 4), 0.008, 4), null, G.dskin);
  const vest = part(spine, lathe(scene, 'gvest', 0.3, t => (orc ? 0.245 : brute ? 0.27 : 0.21) + 0.01 * t, { tess: 14 }), V(0, 0.42, -0.015), G.leather);
  vest.scaling.z = 0.76;
  deform(vest, (x, y, z) => { const open = z > 0 && Math.abs(x) < (brute ? 0.12 : 0.1) ? 1 : 0; return [x, y, open ? z * 0.6 : z]; });   // open at the front
  for (const sx of [-1, 1]) part(spine, ball(scene, brute ? 0.22 : 0.13, 10), V(sx * (brute ? 0.25 : 0.19), 0.56, 0), G.skin).scaling.set(1, 0.8, 0.9);
  if (brute) {
    // shoulder plate with spikes on a strap, and a belly scar
    const plate = part(spine, MeshBuilder.CreateSphere('gplate', { diameter: 0.34, segments: 10, slice: 0.5 }, scene), V(-0.3, 0.6, 0), G.metal);
    plate.scaling.set(1, 0.7, 1); plate.rotation.z = 0.35;
    for (let i = 0; i < 4; i++) part(spine, cone(scene, 0.1, 0.045, 5), V(-0.42 + i * 0.055, 0.69 - i * 0.012, -0.02 + (i % 2) * 0.05), G.tooth).rotation.z = 0.3;
    part(spine, box(scene, 0.06, 0.72, 0.04), V(0, 0.33, 0.2), G.club).rotation.z = 0.6;
    part(spine, tube(scene, 'scar', curve(V(0.04, 0.2, 0.22), V(0.1, 0.17, 0.22), V(0.14, 0.1, 0.2), 4), 0.008, 4), null, G.inner);
  }
  part(neck, limb(scene, 'gneck', 0.14, 0.05 * T, 0.06 * T, { tess: 10 }), V(0, 0.02, 0.01), G.dskin);
  // head: wide cranium, a beetling brow, hooked nose, wide mouth with an underbite, leaf-shaped ears
  const skull = part(head, ball(scene, 0.25, 18), V(0, 0.1, 0), G.skin);
  deform(skull, (x, y, z) => {
    const ax = Math.abs(x), face = z > 0 ? 1 : 0;
    let nx = x * (brute ? 1.15 : 1.06), ny = y * (brute ? 0.88 : 0.95), nz = z;
    nz += 0.025 * bump(ax, y, z, 0.05, 0.045, 0.1, 0.06);                            // brow
    nz += (brute ? 0.035 : 0.02) * smooth(-0.02, -0.09, y) * face;                     // jaw juts
    nx *= 1 + (brute ? 0.12 : 0.05) * smooth(0.0, -0.08, y) * face;                    // wide jaw
    nx += Math.sign(x) * 0.014 * bump(ax, y, z, 0.075, 0.0, 0.07, 0.05);              // cheekbones
    nz -= 0.012 * bump(ax, y, z, 0.04, 0.075, 0.1, 0.03);                             // eyes deep under the brow
    return [nx, ny, nz];
  });
  part(head, tube(scene, 'gnose', curve(V(0, 0.105, 0.115), V(0, 0.09, 0.19), V(0, 0.04, 0.165), 6), t => 0.022 * (1 - t * 0.5) + 0.012 * Math.exp(-(((t - 0.75) / 0.2) ** 2)), 8), null, G.skin);
  for (const sx of [-1, 1]) {
    // ear: a flattened leaf, long and swept back (shorter and torn on the brute)
    const len = brute ? 0.13 : 0.22;
    const ear = part(head, ball(scene, 1, 10), V(sx * (0.125 + len * 0.35), 0.13, -0.025), G.skin);
    deform(ear, (x, y, z) => { const t = x + 0.5; return [x * len, y * 0.09 * (1 - t * 0.85) * (brute && t > 0.8 ? 0.6 : 1), z * 0.025 + t * t * 0.03]; });
    ear.rotation.set(0, sx > 0 ? 0.5 : Math.PI - 0.5, 0.35);
    const inner = part(head, ball(scene, 1, 8), V(sx * (0.125 + len * 0.33), 0.13, -0.017), G.inner);
    deform(inner, (x, y, z) => { const t = x + 0.5; return [x * len * 0.8, y * 0.05 * (1 - t * 0.85), z * 0.01 + t * t * 0.03 + 0.004]; });
    inner.rotation.copyFrom(ear.rotation);
    const so = part(head, ball(scene, 0.05, 6), V(sx * 0.052, 0.112, 0.103), M.dark); so.scaling.z = 0.6;
    const eye = keep(part(head, ball(scene, 0.028, 6), V(sx * 0.052, 0.11, 0.116), G.eye));
    sk.eyes.push(eye);
    if (glow) glow.addIncludedOnlyMesh(eye);
  }
  part(head, box(scene, brute ? 0.12 : 0.1, 0.01, 0.02), V(0, 0.022, 0.118), M.dark);
  for (let i = 0; i < 5; i++) part(head, cone(scene, 0.022, 0.013, 4), V(-0.04 + i * 0.02, 0.032, 0.123), G.tooth).rotation.x = Math.PI;
  const jaw = keep(part(head, ball(scene, brute ? 0.2 : 0.16, 10), V(0, -0.02, 0.0), G.skin));
  deform(jaw, (x, y, z) => [x * (1 - 0.25 * smooth(0, 0.07, z)), y * 0.35, z * 0.85 + 0.05]);
  for (const sx of [-1, 1]) {
    if (brute) part(jaw, cone(scene, 0.09, 0.034, 6), V(sx * 0.06, 0.05, 0.1), G.tooth).rotation.set(-0.15, 0, -sx * 0.15);
    else part(jaw, cone(scene, 0.035, 0.016, 4), V(sx * 0.038, 0.025, 0.11), G.tooth);
  }
  N.jaw = jaw;
  // arms: wiry with bony elbows (goblin) or massive with spiked bracers (brute); big hands with claws
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side];
    part(sh, limb(scene, 'gupper', 0.31, 0.04 * A, 0.03 * A, { bulge: brute ? 0.25 : 0.12, at: 0.35, tess: 10 }), V(0, -0.15, 0), G.skin);
    part(el, ball(scene, 0.06 * A, 7), V(0, 0, -0.01), G.skin);
    part(el, limb(scene, 'gfore', 0.28, 0.036 * A, 0.028 * A, { bulge: brute ? 0.3 : 0.15, at: 0.25, tess: 10 }), V(0, -0.14, 0), G.skin);
    part(el, lathe(scene, 'gwrap', 0.08, () => 0.038 * A, { tess: 10, round: 0.1 }), V(0, -0.22, 0), G.leather);
    if (brute) for (let i = 0; i < 3; i++) part(el, cone(scene, 0.04, 0.02, 4), V(0, -0.2 + i * 0.03, -0.048 * T), G.metal).rotation.x = -Math.PI / 2;
    const palm = part(el, ball(scene, 0.09 * T, 8), V(0, -0.3, 0.01), G.dskin); palm.scaling.set(0.95, 1, 0.5);
    fingers(scene, el, G.dskin, { y: -0.33, width: 0.06 * T, len: 0.075 * T, r: 0.01 * T, curl: side === 'R' ? 1.2 : 0.6, z: 0.015, claw: G.tooth, clawLen: 0.02 * T });
    if (side === 'R') {
      if (orc) {
        // a cleaver: a heavy, hooked slab of iron with a chipped edge
        const cl = part(el, box(scene, 0.02, 0.15, 0.46, 1), V(0, -0.36, 0.38), G.metal);
        const shape = part(el, MeshBuilder.CreateCylinder('oHook', { height: 0.02, diameter: 0.17, tessellation: 12, arc: 0.6 }, scene), V(0, -0.33, 0.6), G.metal); shape.rotation.set(0, 0, Math.PI / 2);
        deform(cl, (x, y, z) => [y < 0 ? x * 0.2 : x, y * (z > 0 ? 1.1 : 0.6) - 0.02, z]);
        part(el, cyl(scene, 0.24, 0.032, 0.032, 8), V(0, -0.35, 0.05), G.club, V(Math.PI / 2, 0, 0));
        for (let i = 0; i < 3; i++) part(el, MeshBuilder.CreateTorus('oWrap', { diameter: 0.038, thickness: 0.012, tessellation: 8 }, scene), V(0, -0.35, -0.02 + i * 0.05), G.leather).rotation.x = Math.PI / 2;
      } else if (brute) {
        // a heavy club studded with iron, held out in front
        const club = part(el, lathe(scene, 'gclub', 0.82, t => 0.025 + 0.055 * t * t + 0.012 * Math.sin(t * 25) * t, { tess: 10 }), V(0, -0.35, 0.37), G.club);
        club.rotation.x = -Math.PI / 2;
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4, yy = -0.12 - (i % 3) * 0.1, r = 0.04 + 0.05 * ((0.41 - yy) / 0.82) ** 2;
          const sp = part(club, cone(scene, 0.07, 0.03, 4), V(Math.cos(a) * r, yy, Math.sin(a) * r), G.metal);
          sp.rotation.set(Math.sin(a) * 1.57, 0, -Math.cos(a) * 1.57);
        }
        part(club, MeshBuilder.CreateTorus('band', { diameter: 0.075, thickness: 0.018, tessellation: 12 }, scene), V(0, 0.15, 0), G.metal);
      } else {
        const blade = part(el, limb(scene, 'gdagger', 0.3, 0.03, 0.003, { flat: 0.2, tess: 8 }), V(0, -0.34, 0.2), G.metal, V(-Math.PI / 2, 0, 0));
        blade.rotation.z = Math.PI / 2;
        part(el, box(scene, 0.08, 0.022, 0.022), V(0, -0.34, 0.045), G.club);
        part(el, cyl(scene, 0.08, 0.025, 0.025, 6), V(0, -0.34, 0.0), G.leather, V(Math.PI / 2, 0, 0));
      }
    }
  }
  // legs: short and bandy with knobbly knees; big bare feet with clawed toes
  for (const side of ['L', 'R']) {
    const hp = N['hip' + side], kn = N['knee' + side], sx = side === 'L' ? -1 : 1;
    part(hp, limb(scene, 'gthigh', 0.45, 0.055 * T, 0.038 * T, { bulge: 0.12, at: 0.3, tess: 10 }), V(0, -0.225, 0), brute ? G.leather : G.skin, V(0, 0, -sx * 0.04));
    part(kn, ball(scene, 0.07 * T, 7), V(0, 0, 0.012), G.skin);
    part(kn, limb(scene, 'gshin', 0.44, 0.038 * T, 0.028 * T, { bulge: 0.2, at: 0.2, tess: 10 }), V(0, -0.22, 0), G.skin);
    const foot = part(kn, ball(scene, 0.13 * T, 8), V(0, -0.45, 0.055), G.dskin); foot.scaling.set(0.75, 0.42, 1.6);
    for (let i = 0; i < 3; i++) {
      const x = (-0.028 + i * 0.028) * T;
      part(kn, tube(scene, 'gtoe', curve(V(x, -0.455, 0.1 * T), V(x * 1.2, -0.462, 0.14 * T), V(x * 1.3, -0.475, 0.165 * T), 4), 0.013 * T, 5), null, G.dskin);
      part(kn, cone(scene, 0.03, 0.018 * T, 4), V(x * 1.3, -0.475, 0.18 * T), G.tooth).rotation.x = Math.PI / 2;
    }
  }
  if (orc) {
    // a topknot and warpaint, and a round shield of planks with an iron rim on the left arm
    part(head, tube(scene, 'oKnot', curve(V(0, 0.2, -0.05), V(0, 0.32, -0.12), V(0, 0.1, -0.2), 7), t => 0.03 * (1 - t * 0.55) + 0.006 * Math.sin(t * 20), 7), null, G.braid);
    part(head, MeshBuilder.CreateTorus('oRing', { diameter: 0.055, thickness: 0.016, tessellation: 10 }, scene), V(0, 0.225, -0.062), G.metal);
    for (const sx of [-1, 1]) part(head, box(scene, 0.012, 0.055, 0.006), V(sx * 0.075, 0.055, 0.108), G.inner).rotation.set(0, sx * 0.6, sx * 0.25);
    const sh = part(N.elbowL, cyl(scene, 0.03, 0.56, 0.56, 22), V(-0.075, -0.19, 0.02), G.club, V(0, 0, Math.PI / 2));
    part(sh, MeshBuilder.CreateTorus('oRim', { diameter: 0.56, thickness: 0.03, tessellation: 26 }, scene), null, G.metal);
    part(sh, MeshBuilder.CreateSphere('oBoss', { diameter: 0.15, segments: 10, slice: 0.5 }, scene), V(0, 0.012, 0), G.metal);
    for (let i = 0; i < 2; i++) part(sh, box(scene, 0.03, 0.012, 0.52), V(-0.12 + i * 0.24, 0.018, 0), G.metal);
  }
}
