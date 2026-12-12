// The restless dead: a skeleton built from simple shapes, with one invisible hitbox per body zone.
// Each zone's hitbox hangs off the same joint as its bones, so it follows the animation.
import { MeshBuilder, TransformNode, StandardMaterial, Color3, Vector3 } from '../vendor/babylon.js';
import { newBody, applyHit, abilities, KINDS } from './zones.js';
import { heightAt, cellOf, isWall, isWalkable, lineOfSight, DIRS, cellCenter, CELL, waterDepth } from './map.js';
import { moveBody, settle } from './physics.js';

const SK = { walk: 1.85, turn: 5, wakeDist: 11, windup: 0.62, strike: 0.14, recover: 0.75, stagger: 0.32, radius: 0.33 };
// per kind: zombies lurch slower, wind up longer and shrug off hits faster
const STATS = {
  skeleton: { walk: 1.85, turn: 5, windup: 0.62, recover: 0.75, stagger: 0.32, radius: 0.33 },
  zombie:   { walk: 1.3, turn: 3.5, windup: 0.85, recover: 0.9, stagger: 0.22, radius: 0.36 },
  // goblins dart in and stab; brutes are slow, can't be interrupted mid-swing, and their club pushes through a shield
  goblin:   { walk: 2.75, turn: 7, windup: 0.42, recover: 0.5, stagger: 0.38, radius: 0.26, scale: 0.72, wakeDist: 13 },
  brute:    { walk: 1.5, turn: 2.8, windup: 1.05, recover: 1.1, stagger: 0.14, radius: 0.5, scale: 1.38, armor: true, chip: 0.45, knock: 0.2 },
};
const SHAPE = {   // shoulder width, hip width, hitbox bulk (before scaling)
  skeleton: [0.22, 0.1, 1], zombie: [0.25, 0.12, 1.2], goblin: [0.22, 0.11, 1.15], brute: [0.28, 0.13, 1.25],
};
export { SK, STATS };

let eyeMat = null, hitMat = null, bladeMat = null, zMats = null;

function part(name, parent, mesh, pos, mat, rot) {
  mesh.parent = parent;
  if (pos) mesh.position.copyFrom(pos);
  if (rot) mesh.rotation.copyFrom(rot);
  mesh.material = mat;
  mesh.isPickable = false;
  return mesh;
}
const V = (x, y, z) => new Vector3(x, y, z);

function hitbox(scene, name, parent, size, pos, zone, sk) {
  const m = MeshBuilder.CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
  m.parent = parent; m.position.copyFrom(pos);
  m.isVisible = false;
  m.material = hitMat;
  m.metadata = { pick: 'zone', zone, sk };
  return m;
}

function zombieMats(scene) {
  if (zMats) return zMats;
  const mk = (n, d, sp = 0.05) => { const m = new StandardMaterial(n, scene); m.diffuseColor = d; m.specularColor = new Color3(sp, sp, sp); m.maxSimultaneousLights = 10; return m; };
  const eye = new StandardMaterial('zEye', scene);
  eye.emissiveColor = new Color3(1, 0.78, 0.25); eye.diffuseColor = Color3.Black(); eye.disableLighting = true;
  zMats = {
    skin: mk('zSkin', new Color3(0.42, 0.48, 0.36), 0.12),      // grey-green, a little clammy
    rot: mk('zRot', new Color3(0.3, 0.13, 0.1), 0.15),           // open wounds
    cloth: mk('zCloth', new Color3(0.26, 0.21, 0.16)),           // rotten tunic
    rag: mk('zRag', new Color3(0.19, 0.16, 0.13)),
    hair: mk('zHair', new Color3(0.08, 0.07, 0.06)),
    eye,
  };
  return zMats;
}

export function createSkeleton(scene, M, x, z, h, id, glow, kind = 'skeleton') {
  if (!eyeMat) {
    eyeMat = new StandardMaterial('eyeMat', scene);
    eyeMat.emissiveColor = new Color3(0.35, 1, 0.75); eyeMat.diffuseColor = Color3.Black(); eyeMat.disableLighting = true;
    hitMat = new StandardMaterial('hitMat', scene); hitMat.wireframe = true; hitMat.emissiveColor = new Color3(1, 0.2, 0.2); hitMat.disableLighting = true;
    bladeMat = new StandardMaterial('bladeMat', scene);
    bladeMat.diffuseColor = new Color3(0.32, 0.22, 0.15); bladeMat.specularColor = new Color3(0.35, 0.3, 0.25);
  }
  const st = STATS[kind] || STATS.skeleton;
  const sk = {
    id, kind, st, label: KINDS[kind]?.label || 'Skeleton', body: newBody(kind), x, z, h, r: st.radius, solid: true, yaw: Math.random() * Math.PI * 2,
    state: 'dormant', t: 0, phase: Math.random() * 6, wake: 0, hitFlash: 0, eyes: [], hitboxes: {}, nodes: {},
    vy: 0, home: { x, z }, deadT: 0,
  };
  const root = new TransformNode('sk' + id, scene);
  sk.root = root;
  if (st.scale) root.scaling.setAll(st.scale);
  const [shW, hipW, bulk] = SHAPE[kind] || SHAPE.skeleton;
  const hips = new TransformNode('hips', scene); hips.parent = root; hips.position.y = 0.95;
  const spine = new TransformNode('spine', scene); spine.parent = hips;
  const neck = new TransformNode('neck', scene); neck.parent = spine; neck.position.y = 0.62;
  const head = new TransformNode('head', scene); head.parent = neck; head.position.y = 0.1;
  const N = sk.nodes;
  Object.assign(N, { hips, spine, neck, head });
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const sh = new TransformNode('shoulder' + side, scene); sh.parent = spine; sh.position.set(sx * shW, 0.56, 0);
    const el = new TransformNode('elbow' + side, scene); el.parent = sh; el.position.y = -0.3;
    const hp = new TransformNode('hip' + side, scene); hp.parent = hips; hp.position.set(sx * hipW, -0.02, 0);
    const kn = new TransformNode('knee' + side, scene); kn.parent = hp; kn.position.y = -0.45;
    N['shoulder' + side] = sh; N['elbow' + side] = el; N['hip' + side] = hp; N['knee' + side] = kn;
  }

  if (kind === 'zombie') buildZombie(scene, M, sk, glow);
  else if (kind === 'goblin' || kind === 'brute') buildGoblin(scene, M, sk, glow, kind === 'brute');
  else buildBones(scene, M, sk, glow);

  // hit zones (fleshy kinds are a bit bulkier)
  const b = bulk;
  for (const side of ['L', 'R']) {
    sk.hitboxes['arm' + side] = [
      hitbox(scene, 'hbUpper' + side, N['shoulder' + side], [0.13 * b, 0.32, 0.13 * b], V(0, -0.15, 0), 'arm' + side, sk),
      hitbox(scene, 'hbFore' + side, N['elbow' + side], [0.12 * b, 0.36, 0.12 * b], V(0, -0.17, 0), 'arm' + side, sk),
    ];
    sk.hitboxes['leg' + side] = [
      hitbox(scene, 'hbThigh' + side, N['hip' + side], [0.15 * b, 0.46, 0.15 * b], V(0, -0.22, 0), 'leg' + side, sk),
      hitbox(scene, 'hbShin' + side, N['knee' + side], [0.13 * b, 0.5, 0.15 * b], V(0, -0.23, 0.02), 'leg' + side, sk),
    ];
  }
  sk.hitboxes.torso = [hitbox(scene, 'hbTorso', spine, [0.4 * b, 0.62, 0.28 * b], V(0, 0.3, 0), 'torso', sk)];
  sk.hitboxes.head = [hitbox(scene, 'hbHead', head, [0.24 * b, 0.27 * b, 0.27 * b], V(0, 0.08, 0.01), 'head', sk)];

  sk.limbNode = { head, armL: N.shoulderL, armR: N.shoulderR, legL: N.hipL, legR: N.hipR };
  place(sk);
  return sk;
}

function buildBones(scene, M, sk, glow) {
  const bone = M.bone, dark = M.dark, N = sk.nodes, { hips, spine, neck, head } = N;
  // pelvis
  part('pelvis', hips, MeshBuilder.CreateTorus('pelvis', { diameter: 0.24, thickness: 0.06, tessellation: 12 }, scene), V(0, 0, 0), bone).scaling.set(1.1, 1.6, 0.8);
  // spine and ribs
  for (let i = 0; i < 6; i++) part('vert', spine, MeshBuilder.CreateBox('vert', { width: 0.06, height: 0.07, depth: 0.06 }, scene), V(0, 0.06 + i * 0.09, -0.06), bone);
  for (let i = 0; i < 4; i++) {
    const rib = part('rib', spine, MeshBuilder.CreateTorus('rib', { diameter: 0.3 - i * 0.03 + (i === 0 ? -0.04 : 0), thickness: 0.025, tessellation: 14 }, scene), V(0, 0.27 + i * 0.075, 0), bone);
    rib.scaling.set(1, 1, 0.75);
  }
  part('sternum', spine, MeshBuilder.CreateBox('sternum', { width: 0.04, height: 0.2, depth: 0.03 }, scene), V(0, 0.38, 0.1), bone);
  part('clav', spine, MeshBuilder.CreateCylinder('clav', { height: 0.44, diameter: 0.04, tessellation: 6 }, scene), V(0, 0.56, 0.01), bone, V(0, 0, Math.PI / 2));
  part('neckb', neck, MeshBuilder.CreateCylinder('neckb', { height: 0.12, diameter: 0.05, tessellation: 6 }, scene), V(0, 0.03, -0.02), bone);
  // skull
  const skull = part('skull', head, MeshBuilder.CreateSphere('skull', { diameter: 0.24, segments: 12 }, scene), V(0, 0.1, 0), bone);
  skull.scaling.set(0.88, 1, 1.08);
  part('face', head, MeshBuilder.CreateBox('face', { width: 0.15, height: 0.08, depth: 0.08 }, scene), V(0, 0.02, 0.07), bone);
  N.jaw = part('jaw', head, MeshBuilder.CreateBox('jaw', { width: 0.13, height: 0.04, depth: 0.11 }, scene), V(0, -0.04, 0.06), bone);
  for (const sx of [-1, 1]) {
    part('socket', head, MeshBuilder.CreateSphere('socket', { diameter: 0.065, segments: 6 }, scene), V(sx * 0.045, 0.1, 0.105), dark);
    const eye = part('eye', head, MeshBuilder.CreateSphere('eye', { diameter: 0.024, segments: 6 }, scene), V(sx * 0.045, 0.1, 0.122), eyeMat);
    sk.eyes.push(eye);
    if (glow) glow.addIncludedOnlyMesh(eye);
  }
  part('nose', head, MeshBuilder.CreateBox('nose', { width: 0.025, height: 0.035, depth: 0.02 }, scene), V(0, 0.05, 0.13), dark);
  // arms: shoulder -> elbow; the right hand holds a jagged bone blade
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side];
    part('upper', sh, MeshBuilder.CreateCylinder('upper', { height: 0.3, diameterTop: 0.045, diameterBottom: 0.035, tessellation: 6 }, scene), V(0, -0.15, 0), bone);
    part('fore', el, MeshBuilder.CreateCylinder('fore', { height: 0.27, diameter: 0.03, tessellation: 6 }, scene), V(0, -0.135, 0), bone);
    part('hand', el, MeshBuilder.CreateBox('hand', { width: 0.07, height: 0.09, depth: 0.03 }, scene), V(0, -0.31, 0), bone);
    if (side === 'R') part('blade', el, MeshBuilder.CreateBox('blade', { width: 0.025, height: 0.07, depth: 0.55 }, scene), V(0, -0.33, 0.24), bladeMat);
  }
  // legs: hip -> knee
  for (const side of ['L', 'R']) {
    const hp = N['hip' + side], kn = N['knee' + side];
    part('thigh', hp, MeshBuilder.CreateCylinder('thigh', { height: 0.45, diameterTop: 0.055, diameterBottom: 0.04, tessellation: 6 }, scene), V(0, -0.225, 0), bone);
    part('kneecap', kn, MeshBuilder.CreateSphere('kneecap', { diameter: 0.06, segments: 5 }, scene), V(0, 0, 0.02), bone);
    part('shin', kn, MeshBuilder.CreateCylinder('shin', { height: 0.44, diameter: 0.038, tessellation: 6 }, scene), V(0, -0.22, 0), bone);
    part('foot', kn, MeshBuilder.CreateBox('foot', { width: 0.07, height: 0.04, depth: 0.17 }, scene), V(0, -0.46, 0.05), bone);
  }
}

let gMats = null;
function goblinMats(scene) {
  if (gMats) return gMats;
  const mk = (n, d, sp = 0.05) => { const m = new StandardMaterial(n, scene); m.diffuseColor = d; m.specularColor = new Color3(sp, sp, sp); m.maxSimultaneousLights = 10; return m; };
  const eye = new StandardMaterial('gEye', scene);
  eye.emissiveColor = new Color3(1, 0.32, 0.08); eye.diffuseColor = Color3.Black(); eye.disableLighting = true;
  gMats = {
    skin: mk('gSkin', new Color3(0.33, 0.45, 0.18), 0.18),        // warty green
    dskin: mk('gSkinD', new Color3(0.24, 0.32, 0.14), 0.1),
    leather: mk('gLeather', new Color3(0.3, 0.19, 0.1), 0.1),
    fur: mk('gFur', new Color3(0.22, 0.17, 0.12)),
    tooth: mk('gTooth', new Color3(0.78, 0.72, 0.55), 0.2),
    metal: mk('gMetal', new Color3(0.32, 0.3, 0.28), 0.6),
    club: mk('gClub', new Color3(0.28, 0.18, 0.1)),
    eye,
  };
  return gMats;
}

// a goblin: big ears, hooked nose, glowing orange eyes, leather scraps. The brute is the same breed,
// grown huge: thick limbs, tusks, a shoulder plate and a spiked club.
function buildGoblin(scene, M, sk, glow, brute) {
  const G = goblinMats(scene), N = sk.nodes, { hips, spine, neck, head } = N;
  const T = brute ? 1.35 : 1;   // limb thickness
  // hips: loincloth and belt
  part('ghips', hips, MeshBuilder.CreateBox('ghips', { width: 0.32, height: 0.16, depth: 0.22 }, scene), V(0, -0.02, 0), G.leather);
  part('gloin', hips, MeshBuilder.CreateBox('gloin', { width: 0.16, height: 0.26, depth: 0.02 }, scene), V(0, -0.16, 0.115), G.fur);
  part('gbelt', hips, MeshBuilder.CreateBox('gbelt', { width: 0.34, height: 0.04, depth: 0.24 }, scene), V(0, 0.06, 0), G.club);
  // torso: pot belly for the small ones, a barrel chest for the brute
  const chest = part('gchest', spine, MeshBuilder.CreateSphere('gchest', { diameter: brute ? 0.56 : 0.44, segments: 10 }, scene), V(0, 0.3, 0), G.skin);
  chest.scaling.set(brute ? 1.05 : 0.95, brute ? 1.25 : 1.35, brute ? 0.78 : 0.72);
  part('gvest', spine, MeshBuilder.CreateCylinder('gvest', { height: 0.3, diameterTop: brute ? 0.5 : 0.4, diameterBottom: brute ? 0.52 : 0.42, tessellation: 10 }, scene), V(0, 0.38, -0.02), G.leather).scaling.z = 0.75;
  if (brute) {
    // shoulder plate, chain and a belly scar
    const plate = part('gplate', spine, MeshBuilder.CreateSphere('gplate', { diameter: 0.3, segments: 8, slice: 0.5 }, scene), V(-0.3, 0.58, 0), G.metal);
    plate.scaling.set(1, 0.7, 1); plate.rotation.z = 0.35;
    for (let i = 0; i < 4; i++) part('gspike', spine, MeshBuilder.CreateCylinder('gspike', { height: 0.09, diameterTop: 0, diameterBottom: 0.04, tessellation: 5 }, scene), V(-0.38 + i * 0.05, 0.66 - i * 0.012, -0.02 + (i % 2) * 0.05), G.tooth);
    part('gstrap', spine, MeshBuilder.CreateBox('gstrap', { width: 0.06, height: 0.66, depth: 0.04 }, scene), V(0, 0.33, 0.19), G.club).rotation.z = 0.6;
  }
  part('gneck', neck, MeshBuilder.CreateCylinder('gneck', { height: 0.12, diameter: 0.1 * T, tessellation: 8 }, scene), V(0, 0.02, 0.01), G.dskin);
  // head: wide and flat, long ears, hooked nose, a mouth full of crooked teeth
  const skull = part('gskull', head, MeshBuilder.CreateSphere('gskull', { diameter: 0.25, segments: 12 }, scene), V(0, 0.1, 0), G.skin);
  skull.scaling.set(brute ? 1.15 : 1.05, brute ? 0.9 : 0.95, 1);
  part('gbrow', head, MeshBuilder.CreateBox('gbrow', { width: 0.2, height: 0.035, depth: 0.06 }, scene), V(0, 0.15, 0.1), G.dskin).rotation.x = 0.2;
  const nose = part('gnose', head, MeshBuilder.CreateCylinder('gnose', { height: 0.11, diameterTop: 0.01, diameterBottom: 0.05, tessellation: 6 }, scene), V(0, 0.07, 0.15), G.skin);
  nose.rotation.x = 1.25;
  for (const sx of [-1, 1]) {
    const ear = part('gear', head, MeshBuilder.CreateCylinder('gear', { height: brute ? 0.16 : 0.24, diameterTop: 0, diameterBottom: 0.09, tessellation: 4 }, scene), V(sx * 0.15, 0.13, -0.01), G.skin);
    ear.rotation.set(0, 0, -sx * 1.15); ear.scaling.z = 0.35;
    part('gsocket', head, MeshBuilder.CreateSphere('gsocket', { diameter: 0.055, segments: 6 }, scene), V(sx * 0.055, 0.11, 0.105), M.dark);
    const eye = part('geye', head, MeshBuilder.CreateSphere('geye', { diameter: 0.026, segments: 6 }, scene), V(sx * 0.055, 0.11, 0.125), G.eye);
    sk.eyes.push(eye);
    if (glow) glow.addIncludedOnlyMesh(eye);
  }
  N.jaw = part('gjaw', head, MeshBuilder.CreateBox('gjaw', { width: brute ? 0.2 : 0.16, height: 0.05, depth: 0.12 }, scene), V(0, -0.02, 0.06), G.skin);
  part('gmouth', head, MeshBuilder.CreateBox('gmouth', { width: 0.12, height: 0.02, depth: 0.02 }, scene), V(0, 0.015, 0.125), M.dark);
  for (const sx of [-1, 1]) {
    if (brute) part('gtusk', N.jaw, MeshBuilder.CreateCylinder('gtusk', { height: 0.08, diameterTop: 0, diameterBottom: 0.03, tessellation: 5 }, scene), V(sx * 0.06, 0.05, 0.05), G.tooth);
    else part('gfang', head, MeshBuilder.CreateCylinder('gfang', { height: 0.035, diameterTop: 0, diameterBottom: 0.015, tessellation: 4 }, scene), V(sx * 0.035, 0.0, 0.128), G.tooth).rotation.x = Math.PI;
  }
  // arms: long and wiry (small) or massive (brute)
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side];
    part('gupper', sh, MeshBuilder.CreateCylinder('gupper', { height: 0.31, diameterTop: 0.08 * T, diameterBottom: 0.06 * T, tessellation: 8 }, scene), V(0, -0.15, 0), G.skin);
    part('gfore', el, MeshBuilder.CreateCylinder('gfore', { height: 0.28, diameterTop: 0.065 * T, diameterBottom: 0.055 * T, tessellation: 8 }, scene), V(0, -0.14, 0), G.skin);
    part('gwrap', el, MeshBuilder.CreateCylinder('gwrap', { height: 0.07, diameter: 0.075 * T, tessellation: 8 }, scene), V(0, -0.22, 0), G.leather);
    part('ghand', el, MeshBuilder.CreateBox('ghand', { width: 0.08 * T, height: 0.1, depth: 0.05 * T }, scene), V(0, -0.32, 0.01), G.dskin);
    if (side === 'R') {
      if (brute) {
        // spiked club, held out in front
        const club = part('gclub', el, MeshBuilder.CreateCylinder('gclub', { height: 0.8, diameterTop: 0.15, diameterBottom: 0.05, tessellation: 8 }, scene), V(0, -0.35, 0.36), G.club);
        club.rotation.x = Math.PI / 2;
        for (let i = 0; i < 6; i++) {
          const a = i * Math.PI / 3, spike = part('gcspike', club, MeshBuilder.CreateCylinder('gcspike', { height: 0.07, diameterTop: 0, diameterBottom: 0.03, tessellation: 4 }, scene), V(Math.cos(a) * 0.07, 0.3 - (i % 2) * 0.1, Math.sin(a) * 0.07), G.metal);
          spike.rotation.set(Math.sin(a) * 1.57, 0, -Math.cos(a) * 1.57);
        }
      } else {
        part('gdagger', el, MeshBuilder.CreateBox('gdagger', { width: 0.03, height: 0.012, depth: 0.3 }, scene), V(0, -0.34, 0.17), G.metal);
        part('ghilt', el, MeshBuilder.CreateBox('ghilt', { width: 0.07, height: 0.02, depth: 0.02 }, scene), V(0, -0.34, 0.03), G.club);
      }
    }
  }
  // legs: short and bandy, bare feet
  for (const side of ['L', 'R']) {
    const hp = N['hip' + side], kn = N['knee' + side];
    part('gthigh', hp, MeshBuilder.CreateCylinder('gthigh', { height: 0.45, diameterTop: 0.11 * T, diameterBottom: 0.075 * T, tessellation: 8 }, scene), V(0, -0.225, 0), brute ? G.leather : G.skin);
    part('gshin', kn, MeshBuilder.CreateCylinder('gshin', { height: 0.44, diameterTop: 0.075 * T, diameterBottom: 0.06 * T, tessellation: 8 }, scene), V(0, -0.22, 0), G.skin);
    part('gfoot', kn, MeshBuilder.CreateBox('gfoot', { width: 0.1 * T, height: 0.05, depth: 0.22 }, scene), V(0, -0.46, 0.06), G.dskin);
  }
}

// a shambling corpse: grey-green flesh, a rotten tunic, sunken yellow eyes
function buildZombie(scene, M, sk, glow) {
  const Z = zombieMats(scene), N = sk.nodes, { hips, spine, neck, head } = N;
  const r = (a, b) => a + Math.random() * (b - a);
  // hips and belt of rags
  part('zhips', hips, MeshBuilder.CreateBox('zhips', { width: 0.34, height: 0.18, depth: 0.22 }, scene), V(0, -0.02, 0), Z.cloth);
  for (let i = 0; i < 5; i++) {
    const rag = part('zrag', hips, MeshBuilder.CreateBox('zrag', { width: r(0.06, 0.1), height: r(0.16, 0.28), depth: 0.02 }, scene), V(-0.13 + i * 0.065, -0.17, 0.115), Z.rag);
    rag.rotation.z = r(-0.15, 0.15);
  }
  // torso: a tunic over a sagging, slightly lopsided chest
  const chest = part('zchest', spine, MeshBuilder.CreateCylinder('zchest', { height: 0.56, diameterTop: 0.42, diameterBottom: 0.34, tessellation: 10 }, scene), V(0, 0.3, 0), Z.cloth);
  chest.scaling.set(1, 1, 0.66);
  part('zwound', spine, MeshBuilder.CreateSphere('zwound', { diameter: 0.11, segments: 6 }, scene), V(0.08, 0.36, 0.12), Z.rot).scaling.set(1, 1.4, 0.4);
  // a tear in the tunic shows the ribs beneath
  part('ztear', spine, MeshBuilder.CreateBox('ztear', { width: 0.13, height: 0.13, depth: 0.02 }, scene), V(-0.07, 0.22, 0.112), M.dark);
  for (let i = 0; i < 3; i++) part('zrib', spine, MeshBuilder.CreateBox('zrib', { width: 0.12, height: 0.014, depth: 0.02 }, scene), V(-0.07, 0.18 + i * 0.04, 0.122), M.bone);
  part('zneck', neck, MeshBuilder.CreateCylinder('zneck', { height: 0.14, diameter: 0.1, tessellation: 8 }, scene), V(0, 0.02, 0), Z.skin);
  // head: bald and bloated, with a slack jaw and a few strands of hair
  const skull = part('zskull', head, MeshBuilder.CreateSphere('zskull', { diameter: 0.26, segments: 12 }, scene), V(0, 0.1, 0), Z.skin);
  skull.scaling.set(0.92, 1.05, 1.02);
  part('zbrow', head, MeshBuilder.CreateBox('zbrow', { width: 0.19, height: 0.04, depth: 0.05 }, scene), V(0, 0.14, 0.1), Z.skin);
  part('zhair', head, MeshBuilder.CreateSphere('zhair', { diameter: 0.25, segments: 8, slice: 0.45 }, scene), V(0.01, 0.13, -0.02), Z.hair).rotation.z = 0.3;
  part('zcheek', head, MeshBuilder.CreateSphere('zcheek', { diameter: 0.07, segments: 5 }, scene), V(-0.08, 0.04, 0.08), Z.rot);
  N.jaw = part('zjaw', head, MeshBuilder.CreateBox('zjaw', { width: 0.15, height: 0.05, depth: 0.12 }, scene), V(0, -0.03, 0.05), Z.skin);
  part('zmouth', head, MeshBuilder.CreateBox('zmouth', { width: 0.1, height: 0.03, depth: 0.02 }, scene), V(0, 0.0, 0.12), M.dark);
  for (const sx of [-1, 1]) {
    part('zsocket', head, MeshBuilder.CreateSphere('zsocket', { diameter: 0.06, segments: 6 }, scene), V(sx * 0.05, 0.09, 0.105), M.dark);
    const eye = part('zeye', head, MeshBuilder.CreateSphere('zeye', { diameter: 0.022, segments: 6 }, scene), V(sx * 0.05, 0.09, 0.125), Z.eye);
    sk.eyes.push(eye);
    if (glow) glow.addIncludedOnlyMesh(eye);
  }
  // arms: torn sleeves, bare grasping hands
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side];
    part('zsleeve', sh, MeshBuilder.CreateCylinder('zsleeve', { height: 0.22, diameterTop: 0.13, diameterBottom: 0.11, tessellation: 8 }, scene), V(0, -0.09, 0), Z.cloth);
    part('zupper', sh, MeshBuilder.CreateCylinder('zupper', { height: 0.3, diameterTop: 0.09, diameterBottom: 0.075, tessellation: 8 }, scene), V(0, -0.15, 0), Z.skin);
    part('zfore', el, MeshBuilder.CreateCylinder('zfore', { height: 0.28, diameterTop: 0.075, diameterBottom: 0.06, tessellation: 8 }, scene), V(0, -0.14, 0), Z.skin);
    part('zhand', el, MeshBuilder.CreateBox('zhand', { width: 0.09, height: 0.12, depth: 0.04 }, scene), V(0, -0.33, 0.01), Z.skin);
    for (let i = 0; i < 3; i++) part('zfinger', el, MeshBuilder.CreateBox('zfinger', { width: 0.018, height: 0.08, depth: 0.018 }, scene), V(-0.03 + i * 0.03, -0.42, 0.03), Z.skin).rotation.x = 0.4;
    if (side === 'L') part('zgash', el, MeshBuilder.CreateBox('zgash', { width: 0.03, height: 0.12, depth: 0.065 }, scene), V(0.03, -0.12, 0), Z.rot);
  }
  // legs: ragged trousers, one bare shin
  for (const side of ['L', 'R']) {
    const hp = N['hip' + side], kn = N['knee' + side];
    part('zthigh', hp, MeshBuilder.CreateCylinder('zthigh', { height: 0.46, diameterTop: 0.15, diameterBottom: 0.11, tessellation: 8 }, scene), V(0, -0.225, 0), Z.cloth);
    part('zshin', kn, MeshBuilder.CreateCylinder('zshin', { height: 0.44, diameterTop: 0.09, diameterBottom: 0.07, tessellation: 8 }, scene), V(0, -0.22, 0), side === 'L' ? Z.skin : Z.rag);
    part('zfoot', kn, MeshBuilder.CreateBox('zfoot', { width: 0.1, height: 0.06, depth: 0.2 }, scene), V(0, -0.46, 0.05), Z.skin);
  }
}

function place(sk) {
  sk.root.position.set(sk.x, sk.h, sk.z);
  sk.root.rotation.y = sk.yaw;
}

export function showHitboxes(sks, on) {
  for (const sk of sks) for (const list of Object.values(sk.hitboxes)) for (const m of list) if (!m.isDisposed()) m.isVisible = on;
}

// ------------------------------------------------------------------ AI

const angleDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

// how far an enemy can make a player out: a torch (or a wall torch nearby) shows you across a hall;
// in the dark only up close, and closer still when crouched
export const DARK = { seen: 22, dark: 5, darkCrouch: 3, giveUp: 3 };
const seeRange = p => p.lit === false ? (p.crouch ? DARK.darkCrouch : DARK.dark) : DARK.seen;

// world: { level, player, flow, others, events, t }
// pick who to go after: the nearest standing player it can see, else the nearest standing player
function chooseTarget(sk, world) {
  let best = null, bestScore = Infinity;
  for (const p of world.players) {
    if (p.dead) continue;
    const d = Math.hypot(p.x - sk.x, p.z - sk.z);
    const sees = d < seeRange(p) && lineOfSight(world.level, sk.x, sk.z, p.x, p.z);
    const score = d + (sees ? 0 : 30) + (p === sk.target ? -2 : 0);
    if (score < bestScore) { bestScore = score; best = p; }
  }
  sk.target = best;
  return best;
}

export function updateSkeleton(sk, dt, world) {
  if (sk.body.dead) return;
  const { level } = world;
  const player = chooseTarget(sk, world) || world.players[0];
  const flow = world.flowFor(player);
  sk.t += dt;
  sk.hitFlash = Math.max(0, sk.hitFlash - dt);
  const ab = abilities(sk.body);
  const dx = player.x - sk.x, dz = player.z - sk.z, dist = Math.hypot(dx, dz);
  const sees = !player.dead && dist < seeRange(player) && lineOfSight(level, sk.x, sk.z, player.x, player.z) && Math.abs(player.h - sk.h) < 2.2;

  if (sk.state === 'dormant') {
    if (sees && dist < (sk.st.wakeDist ?? SK.wakeDist)) wake(sk, world);
    animate(sk, dt, 0, ab);
    return;
  }
  if (sk.state === 'rising') {
    sk.wake -= dt;
    if (sk.wake <= 0) sk.state = 'chase';
    animate(sk, dt, 0, ab);
    return;
  }

  let moving = 0;
  const faceTo = Math.atan2(dx, dz);
  if (sk.state === 'stagger') {
    sk.t2 -= dt;
    if (sk.t2 <= 0) sk.state = 'chase';
  } else if (sk.state === 'windup') {
    sk.t2 -= dt;
    sk.yaw += Math.max(-sk.st.turn * dt, Math.min(sk.st.turn * dt, angleDiff(faceTo, sk.yaw))) * 0.5;
    if (sk.t2 <= 0) { sk.state = 'strike'; sk.t2 = SK.strike; sk.struck = false; }
  } else if (sk.state === 'strike') {
    sk.t2 -= dt;
    if (!sk.struck && sk.t2 < SK.strike * 0.5) {
      sk.struck = true;
      const facing = Math.abs(angleDiff(faceTo, sk.yaw)) < 0.9;
      if (!player.dead && dist < ab.reach + 0.45 && facing && Math.abs(player.h - sk.h) < 1.2) {
        world.events.push({ type: 'hurtPlayer', dmg: ab.damage, from: sk, bite: ab.bites, target: player });
      } else world.events.push({ type: 'whiff', sk });
    }
    if (sk.t2 <= 0) { sk.state = 'recover'; sk.t2 = sk.st.recover; }
  } else if (sk.state === 'recover') {
    sk.t2 -= dt;
    if (sk.t2 <= 0) sk.state = 'chase';
  } else if (sk.state === 'chase') {
    if (player.dead) { sk.state = 'idle'; }
    // lost you in the dark: keep after you a moment, then stop and look around
    if (sees || player.lit !== false) sk.lost = 0;
    else if ((sk.lost = (sk.lost || 0) + dt) > DARK.giveUp) { sk.state = 'idle'; sk.lost = 0; }
    // choose a direction: straight at the player if visible and close, otherwise follow the flow field
    let tx = player.x, tz = player.z;
    if (!(sees && dist < 7)) {
      const { c, r } = cellOf(sk.x, sk.z);
      const here = flow[r]?.[c] ?? Infinity;
      let best = null, bestD = here;
      for (const d of DIRS) {
        const v = flow[r + d.dr]?.[c + d.dc];
        if (v !== undefined && v < bestD) { bestD = v; best = d; }
      }
      if (best) { const cc = cellCenter(c + best.dc, r + best.dr); tx = cc.x; tz = cc.z; }
    }
    const want = Math.atan2(tx - sk.x, tz - sk.z);
    sk.yaw += Math.max(-sk.st.turn * dt, Math.min(sk.st.turn * dt, angleDiff(want, sk.yaw)));
    if (dist > ab.reach * 0.85 || !sees) {
      const sp = sk.st.walk * ab.speed * dt * (1 - Math.min(0.45, waterDepth(level, sk.x, sk.z) * 0.5));   // slowed by the flood
      const ok = moveBody(level, sk, Math.sin(sk.yaw) * sp, Math.cos(sk.yaw) * sp, world.others);
      moving = ok ? 1 : 0.5;
    }
    if (sees && dist < ab.reach && Math.abs(angleDiff(faceTo, sk.yaw)) < 0.6 && Math.abs(player.h - sk.h) < 1.2) {
      sk.state = 'windup'; sk.t2 = sk.st.windup * ab.attackTime;
      world.events.push({ type: 'windup', sk });
    }
  } else if (sk.state === 'idle') {
    // searching: turn slowly until someone shows themselves (or makes a noise, see wake)
    if (sees || (!player.dead && player.lit !== false)) sk.state = 'chase';
    else sk.yaw += Math.sin(sk.t * 0.7 + sk.phase) * dt * 1.1;
  }
  if (sk.knock) { moveBody(level, sk, sk.knock.x * dt * 4, sk.knock.z * dt * 4, world.others); sk.knock.x *= 0.8; sk.knock.z *= 0.8; if (Math.abs(sk.knock.x) + Math.abs(sk.knock.z) < 0.01) sk.knock = null; }
  settle(level, sk, dt);
  place(sk);
  animate(sk, dt, moving, ab);
}

export function wake(sk, world) {
  if (sk.state === 'idle' && !sk.body.dead) { sk.state = 'chase'; sk.lost = 0; return; }   // heard something
  if (sk.state !== 'dormant' || sk.body.dead) return;
  sk.state = 'rising';
  sk.wake = 0.6;
  world.events.push({ type: 'wake', sk });
}

// a bolt hit this skeleton's zone
export function hitSkeleton(sk, zone, base, dir, world) {
  const res = applyHit(sk.body, zone, base);
  if (!res) return null;
  sk.hitFlash = 0.15;
  if (sk.state === 'dormant') { sk.state = 'chase'; world.events.push({ type: 'wake', sk }); }
  if (res.killed) return res;
  if (res.severed) sever(sk, zone, dir, world);
  const armored = sk.st.armor && (sk.state === 'windup' || sk.state === 'strike');
  if (sk.state !== 'strike' && !armored) { sk.state = 'stagger'; sk.t2 = sk.st.stagger * (zone === 'torso' ? 1 : 0.7); }
  const kb = sk.st.knock ?? 0.6;
  sk.knock = { x: dir.x * kb, z: dir.z * kb };
  return res;
}

// knocked off balance (a well-timed shield block)
export function staggerSkeleton(sk, dir, time = 0.9) {
  if (sk.body.dead || sk.state === 'dormant') return;
  sk.state = 'stagger'; sk.t2 = time;
  if (dir) sk.knock = { x: dir.x * 0.9, z: dir.z * 0.9 };
}

// detach a limb (or the head) as loose debris
export function sever(sk, zone, dir, world) {
  const node = sk.limbNode[zone];
  if (!node || node.metadata?.loose) return;
  for (const hb of sk.hitboxes[zone]) hb.dispose();
  sk.hitboxes[zone] = [];
  world.debris.add(node, dir, zone === 'head' ? 2.5 : 1.6);
  if (zone === 'head') for (const e of sk.eyes) e.material = sk.root.getScene().getMaterialByName('darkMat');
}

// collapse into a heap of bones
export function killSkeleton(sk, res, dir, world) {
  for (const list of Object.values(sk.hitboxes)) for (const hb of list) hb.dispose();
  sk.hitboxes = {};
  sk.solid = false;
  const N = sk.nodes;
  if (sk.kind !== 'skeleton') {
    // flesh doesn't fall apart: it topples over in one piece (losing its head to a killing head blow)
    for (const e of sk.eyes) e.material = sk.root.getScene().getMaterialByName('darkMat');
    if (res.cause === 'head' && !N.head.metadata?.loose) world.debris.add(N.head, dir, 3.2);
    N.hips.position.y = 0.2; N.spine.rotation.set(0.2, 0, 0);
    world.debris.add(sk.root, dir, 0.5);
    return;
  }
  if (res.cause === 'head') world.debris.add(N.head, dir, 4.2);
  for (const e of sk.eyes) e.material = sk.root.getScene().getMaterialByName('darkMat');
  for (const k of ['armL', 'armR', 'legL', 'legR']) if (!sk.limbNode[k].metadata?.loose) world.debris.add(sk.limbNode[k], dir, 0.9);
  if (res.cause !== 'head' && !N.head.metadata?.loose) world.debris.add(N.head, dir, 1.4);
  world.debris.add(N.spine, dir, 0.7);
  world.debris.add(N.hips, dir, 0.3);
  sk.root.setEnabled(false);
}

// ------------------------------------------------------------------ guests: follow the host's snapshots

export const STATES = ['dormant', 'rising', 'chase', 'windup', 'strike', 'recover', 'stagger', 'idle'];

export function snapSkeleton(sk) {
  return [sk.id, +sk.x.toFixed(2), +sk.z.toFixed(2), +sk.h.toFixed(2), +sk.yaw.toFixed(2), STATES.indexOf(sk.state), +(sk.t2 || 0).toFixed(2), sk.body.dead ? 1 : 0];
}

export function puppetSkeleton(sk, dt, snap) {
  if (sk.body.dead) return;
  sk.t += dt;
  sk.hitFlash = Math.max(0, sk.hitFlash - dt);
  let moving = 0;
  if (snap) {
    const [, x, z, h, yaw, st, t2] = snap;
    const k = Math.min(1, dt * 12);
    const ox = sk.x, oz = sk.z;
    sk.x += (x - sk.x) * k; sk.z += (z - sk.z) * k; sk.h += (h - sk.h) * k;
    let dy = yaw - sk.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    sk.yaw += dy * k;
    const ns = STATES[st] || 'chase';
    if (ns !== sk.state) sk.state = ns;
    sk.t2 = t2;
    const sp = Math.hypot(sk.x - ox, sk.z - oz) / Math.max(dt, 1e-3);
    moving = sp > 0.2 ? Math.min(1, sp / 1.2) : 0;
  }
  place(sk);
  animate(sk, dt, moving, abilities(sk.body));
}

// ------------------------------------------------------------------ procedural animation

function animate(sk, dt, moving, ab) {
  const N = sk.nodes, t = sk.t;
  const crawling = ab.crawling;
  const L = !sk.body.parts.legL.gone, R = !sk.body.parts.legR.gone;
  sk.phase += dt * (moving ? (crawling ? 4 : 6.5) * Math.max(0.5, ab.speed + 0.3) : 0);
  const p = sk.phase, sw = Math.sin(p) * moving;

  // defaults
  let hipsY = 0.95, spineX = 0.12, spineZ = Math.sin(t * 0.7) * 0.04, headX = 0.1 + Math.sin(t * 1.3) * 0.08, headZ = Math.sin(t * 0.9) * 0.12;
  let shL = [0.15, 0, -0.12], shR = [0.15, 0, 0.12], elL = -0.35, elR = -0.35;
  let hipL = 0, hipR = 0, knL = 0, knR = 0;
  let jaw = 0.05 + Math.max(0, Math.sin(t * 7)) * 0.05;

  if (sk.state === 'dormant') {
    spineX = 0.5; headX = 0.6; hipsY = 0.9; shL = [0.3, 0, -0.05]; shR = [0.3, 0, 0.05]; jaw = 0.25;
  } else if (sk.state === 'rising') {
    const k = 1 - Math.max(0, sk.wake) / 0.6;
    spineX = 0.5 - 0.4 * k; headX = 0.6 - 0.8 * k + Math.sin(t * 30) * 0.05; jaw = 0.3;
  } else {
    hipL = sw * 0.55; hipR = -sw * 0.55;
    knL = Math.max(0, -Math.cos(p)) * 0.8 * moving; knR = Math.max(0, Math.cos(p)) * 0.8 * moving;
    shL[0] = 0.15 - sw * 0.45; shR[0] = 0.15 + sw * 0.45;
    hipsY = 0.95 - Math.abs(Math.sin(p)) * 0.04 * moving;
    if (sk.state === 'windup') {
      const k = 1 - Math.max(0, sk.t2) / (sk.st.windup * ab.attackTime);
      shR = [-2.6 * k, 0, 0.3 + 0.4 * k]; elR = -1.2 * k; spineX = 0.12 - 0.25 * k; spineZ = 0.12 * k; jaw = 0.3 * k;
      shL = [0.3, 0, -0.3];
    } else if (sk.state === 'strike') {
      shR = [0.9, 0, 0.1]; elR = -0.1; spineX = 0.4; spineZ = -0.1; jaw = 0.35;
    } else if (sk.state === 'recover') {
      const k = Math.max(0, sk.t2) / sk.st.recover;
      shR = [0.9 * k + 0.15 * (1 - k), 0, 0.12]; spineX = 0.12 + 0.28 * k;
    } else if (sk.state === 'stagger') {
      spineX = -0.35; headX = -0.4; shL = [-0.6, 0, -0.5]; shR = [-0.6, 0, 0.5];
    }
  }
  if ((sk.kind === 'goblin' || sk.kind === 'brute') && !crawling && sk.state !== 'dormant') {
    // goblins: crouched and twitchy, head forward; brutes: heavy, stooped, swaying shoulders
    const brute = sk.kind === 'brute';
    spineX += brute ? 0.18 : 0.18; headX -= brute ? 0.05 : 0.25;
    hipsY -= brute ? 0.02 : 0.07;
    knL += brute ? 0.1 : 0.35; knR += brute ? 0.1 : 0.35; hipL -= brute ? 0.05 : 0.2; hipR -= brute ? 0.05 : 0.2;
    if (brute) { spineZ += Math.sin(p) * 0.08 * moving; shL[2] -= 0.15; shR[2] += 0.15; }
    else headZ += Math.sin(t * 6) * 0.05;
    if (sk.state === 'chase' && !brute) { shR = [0.7 + sw * 0.3, 0, 0.2]; elR = -0.9; }   // dagger held ready
  }
  if (sk.kind === 'zombie' && !crawling && sk.state !== 'dormant') {
    // hunched, head lolling, arms reaching out in front; a dragging, uneven gait
    spineX += 0.22; headX += 0.15; headZ += 0.18;
    hipsY -= 0.03 + Math.max(0, Math.sin(p)) * 0.04 * moving;
    spineZ += Math.sin(p) * 0.09 * moving;
    if (sk.state === 'chase' || sk.state === 'idle' || sk.state === 'rising') {
      const reach = sk.state === 'rising' ? 1 - Math.max(0, sk.wake) / 0.6 : 1;
      shL = [1.35 * reach + Math.sin(t * 2.1) * 0.08, 0, -0.08]; shR = [1.3 * reach + Math.sin(t * 2.4 + 1) * 0.08, 0, 0.08];
      elL = -0.25 - Math.sin(t * 3) * 0.1; elR = -0.3 - Math.sin(t * 3.3) * 0.1;
      jaw = 0.12 + Math.max(0, Math.sin(t * 2.5)) * 0.12;
    } else if (sk.state === 'windup') {
      // both arms rise to grab
      const k = 1 - Math.max(0, sk.t2) / (sk.st.windup * ab.attackTime);
      shL = [1.3 + 0.9 * k, 0, -0.25 * k]; shR = [1.3 + 0.9 * k, 0, 0.25 * k]; elL = elR = -0.2; spineX = 0.1 - 0.2 * k; jaw = 0.35 * k;
    } else if (sk.state === 'strike') {
      shL = [1.2, 0, 0.15]; shR = [1.2, 0, -0.15]; elL = elR = -0.05; spineX = 0.55; jaw = 0.45;
    }
    hipL *= 0.8; knR *= 0.5;  // a stiff leg
  }
  if (crawling) {
    // body flat to the ground, dragging itself along with its arms
    hipsY = 0.32; spineX = 1.35; headX = -1.0;
    const a = Math.sin(p) * Math.min(1, moving + 0.2);
    shL = [-2.6 + a * 0.6, 0, -0.3]; shR = [-2.6 - a * 0.6, 0, 0.3]; elL = -0.4 - Math.max(0, a) * 0.6; elR = -0.4 - Math.max(0, -a) * 0.6;
    hipL = -1.25 + a * 0.2; hipR = -1.25 - a * 0.2; knL = 0.3; knR = 0.3;
    if (sk.state === 'windup') { headX = -1.4; jaw = 0.4; }
    if (sk.state === 'strike') { headX = -0.6; spineX = 1.15; }
    if (!sk.body.parts.armL.gone && !sk.body.parts.armR.gone) { /* both arms pull */ }
  }
  if (sk.hitFlash > 0) spineX -= sk.hitFlash * 1.2;

  N.hips.position.y = hipsY;
  N.spine.rotation.set(spineX, 0, spineZ);
  N.head.rotation.set(headX, 0, headZ);
  N.jaw.rotation.x = jaw; N.jaw.position.y = -0.04 - jaw * 0.05;
  if (!N.shoulderL.metadata?.loose) { N.shoulderL.rotation.set(-shL[0], shL[1], shL[2]); N.elbowL.rotation.x = elL; }
  if (!N.shoulderR.metadata?.loose) { N.shoulderR.rotation.set(-shR[0], shR[1], shR[2]); N.elbowR.rotation.x = elR; }
  if (!N.hipL.metadata?.loose) { N.hipL.rotation.x = hipL; N.kneeL.rotation.x = knL; }
  if (!N.hipR.metadata?.loose) { N.hipR.rotation.x = hipR; N.kneeR.rotation.x = knR; }
  for (const e of sk.eyes) e.scaling.setAll(sk.state === 'windup' ? 1.8 : 1 + Math.sin(t * 5) * 0.1);
}

// ------------------------------------------------------------------ loose bones

export class Debris {
  constructor(level) { this.level = level; this.items = []; }
  add(node, dir, force) {
    const scene = node.getScene();
    node.metadata = { ...(node.metadata || {}), loose: true };
    node.computeWorldMatrix(true);
    node.setParent(null);
    if (!node.rotationQuaternion) { /* keep euler */ }
    const r = () => Math.random() - 0.5;
    this.items.push({
      node, bounces: 0, rest: false,
      v: new Vector3(dir.x * force + r() * 0.8, 1.2 + Math.random() * 1.6 * force * 0.5, dir.z * force + r() * 0.8),
      w: new Vector3(r() * 10, r() * 6, r() * 10),
    });
    if (this.items.length > 220) { const old = this.items.shift(); old.node.dispose(); }
    return scene;
  }
  update(dt) {
    for (const it of this.items) {
      if (it.rest) continue;
      const p = it.node.position;
      it.v.y -= 14 * dt;
      const nx = p.x + it.v.x * dt, nz = p.z + it.v.z * dt;
      const { c, r } = cellOf(nx, nz);
      if (isWall(this.level, c, r) || !isWalkable(this.level, c, r) && false) { it.v.x *= -0.4; it.v.z *= -0.4; }
      else { p.x = nx; p.z = nz; }
      p.y += it.v.y * dt;
      it.node.rotation.addInPlace(it.w.scale(dt));
      const floor = heightAt(this.level, p.x, p.z) + 0.06;
      if (p.y <= floor) {
        p.y = floor;
        if (it.bounces++ >= 2 || Math.abs(it.v.y) < 1.2) {
          it.rest = true;
          // lie flat: limbs hang along their local -y, so tip them over
          it.node.rotation.x = Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1);
          it.node.rotation.z = 0;
        } else { it.v.y = -it.v.y * 0.32; it.v.x *= 0.5; it.v.z *= 0.5; it.w.scaleInPlace(0.5); }
      }
    }
  }
}
