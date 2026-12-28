// The dead, sculpted: skeletons with real ribcages, pelvises and jaws; shambling zombies with sunken faces and
// torn clothes; wiry goblins with leaf ears and hooked noses, and hulking brutes. Every piece hangs off the same
// joints as before (and as the hitboxes), and skeleton.js bakes them into a few meshes per joint afterwards.
import { MeshBuilder, StandardMaterial, Color3 } from '../vendor/babylon.js';
import { V, deform, limb, tube, curve, bump, smooth } from './shapes.js';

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

