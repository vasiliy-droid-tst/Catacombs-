// The restless dead: a skeleton built from simple shapes, with one invisible hitbox per body zone.
// Each zone's hitbox hangs off the same joint as its bones, so it follows the animation.
import { MeshBuilder, TransformNode, StandardMaterial, Color3, Vector3 } from '../vendor/babylon.js';
import { newBody, applyHit, abilities } from './zones.js';
import { heightAt, cellOf, isWall, isWalkable, lineOfSight, DIRS, cellCenter, CELL } from './map.js';
import { moveBody, settle } from './physics.js';

const SK = { walk: 1.85, turn: 5, wakeDist: 11, windup: 0.62, strike: 0.14, recover: 0.75, stagger: 0.32, radius: 0.33 };
export { SK };

let eyeMat = null, hitMat = null, bladeMat = null;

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

export function createSkeleton(scene, M, x, z, h, id, glow) {
  if (!eyeMat) {
    eyeMat = new StandardMaterial('eyeMat', scene);
    eyeMat.emissiveColor = new Color3(0.35, 1, 0.75); eyeMat.diffuseColor = Color3.Black(); eyeMat.disableLighting = true;
    hitMat = new StandardMaterial('hitMat', scene); hitMat.wireframe = true; hitMat.emissiveColor = new Color3(1, 0.2, 0.2); hitMat.disableLighting = true;
    bladeMat = new StandardMaterial('bladeMat', scene);
    bladeMat.diffuseColor = new Color3(0.32, 0.22, 0.15); bladeMat.specularColor = new Color3(0.35, 0.3, 0.25);
  }
  const bone = M.bone, dark = M.dark;
  const sk = {
    id, body: newBody(), x, z, h, r: SK.radius, solid: true, yaw: Math.random() * Math.PI * 2,
    state: 'dormant', t: 0, phase: Math.random() * 6, wake: 0, hitFlash: 0, eyes: [], hitboxes: {}, nodes: {},
    vy: 0, home: { x, z }, deadT: 0,
  };
  const root = new TransformNode('sk' + id, scene);
  sk.root = root;
  const hips = new TransformNode('hips', scene); hips.parent = root; hips.position.y = 0.95;
  const spine = new TransformNode('spine', scene); spine.parent = hips;
  const neck = new TransformNode('neck', scene); neck.parent = spine; neck.position.y = 0.62;
  const head = new TransformNode('head', scene); head.parent = neck; head.position.y = 0.1;
  const N = sk.nodes;
  Object.assign(N, { hips, spine, neck, head });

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
  const jaw = part('jaw', head, MeshBuilder.CreateBox('jaw', { width: 0.13, height: 0.04, depth: 0.11 }, scene), V(0, -0.04, 0.06), bone);
  N.jaw = jaw;
  for (const sx of [-1, 1]) {
    part('socket', head, MeshBuilder.CreateSphere('socket', { diameter: 0.065, segments: 6 }, scene), V(sx * 0.045, 0.1, 0.105), dark);
    const eye = part('eye', head, MeshBuilder.CreateSphere('eye', { diameter: 0.024, segments: 6 }, scene), V(sx * 0.045, 0.1, 0.122), eyeMat);
    sk.eyes.push(eye);
    if (glow) glow.addIncludedOnlyMesh(eye);
  }
  part('nose', head, MeshBuilder.CreateBox('nose', { width: 0.025, height: 0.035, depth: 0.02 }, scene), V(0, 0.05, 0.13), dark);

  // arms: shoulder -> elbow; the right hand holds a jagged bone blade
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const sh = new TransformNode('shoulder' + side, scene); sh.parent = spine; sh.position.set(sx * 0.22, 0.56, 0);
    const el = new TransformNode('elbow' + side, scene); el.parent = sh; el.position.y = -0.3;
    part('upper', sh, MeshBuilder.CreateCylinder('upper', { height: 0.3, diameterTop: 0.045, diameterBottom: 0.035, tessellation: 6 }, scene), V(0, -0.15, 0), bone);
    part('fore', el, MeshBuilder.CreateCylinder('fore', { height: 0.27, diameter: 0.03, tessellation: 6 }, scene), V(0, -0.135, 0), bone);
    part('hand', el, MeshBuilder.CreateBox('hand', { width: 0.07, height: 0.09, depth: 0.03 }, scene), V(0, -0.31, 0), bone);
    if (side === 'R') {
      const blade = part('blade', el, MeshBuilder.CreateBox('blade', { width: 0.025, height: 0.07, depth: 0.55 }, scene), V(0, -0.33, 0.24), bladeMat);
      blade.scaling.y = 1;
    }
    N['shoulder' + side] = sh; N['elbow' + side] = el;
    sk.hitboxes['arm' + side] = [
      hitbox(scene, 'hbUpper' + side, sh, [0.13, 0.32, 0.13], V(0, -0.15, 0), 'arm' + side, sk),
      hitbox(scene, 'hbFore' + side, el, [0.12, 0.36, 0.12], V(0, -0.17, 0), 'arm' + side, sk),
    ];
  }
  // legs: hip -> knee
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const hp = new TransformNode('hip' + side, scene); hp.parent = hips; hp.position.set(sx * 0.1, -0.02, 0);
    const kn = new TransformNode('knee' + side, scene); kn.parent = hp; kn.position.y = -0.45;
    part('thigh', hp, MeshBuilder.CreateCylinder('thigh', { height: 0.45, diameterTop: 0.055, diameterBottom: 0.04, tessellation: 6 }, scene), V(0, -0.225, 0), bone);
    part('kneecap', kn, MeshBuilder.CreateSphere('kneecap', { diameter: 0.06, segments: 5 }, scene), V(0, 0, 0.02), bone);
    part('shin', kn, MeshBuilder.CreateCylinder('shin', { height: 0.44, diameter: 0.038, tessellation: 6 }, scene), V(0, -0.22, 0), bone);
    part('foot', kn, MeshBuilder.CreateBox('foot', { width: 0.07, height: 0.04, depth: 0.17 }, scene), V(0, -0.46, 0.05), bone);
    N['hip' + side] = hp; N['knee' + side] = kn;
    sk.hitboxes['leg' + side] = [
      hitbox(scene, 'hbThigh' + side, hp, [0.15, 0.46, 0.15], V(0, -0.22, 0), 'leg' + side, sk),
      hitbox(scene, 'hbShin' + side, kn, [0.13, 0.5, 0.15], V(0, -0.23, 0.02), 'leg' + side, sk),
    ];
  }
  sk.hitboxes.torso = [hitbox(scene, 'hbTorso', spine, [0.4, 0.62, 0.28], V(0, 0.3, 0), 'torso', sk)];
  sk.hitboxes.head = [hitbox(scene, 'hbHead', head, [0.24, 0.27, 0.27], V(0, 0.08, 0.01), 'head', sk)];

  sk.limbNode = { head, armL: N.shoulderL, armR: N.shoulderR, legL: N.hipL, legR: N.hipR };
  place(sk);
  return sk;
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

// world: { level, player, flow, others, events, t }
// pick who to go after: the nearest standing player it can see, else the nearest standing player
function chooseTarget(sk, world) {
  let best = null, bestScore = Infinity;
  for (const p of world.players) {
    if (p.dead) continue;
    const d = Math.hypot(p.x - sk.x, p.z - sk.z);
    const sees = d < 22 && lineOfSight(world.level, sk.x, sk.z, p.x, p.z);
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
  const sees = !player.dead && dist < 22 && lineOfSight(level, sk.x, sk.z, player.x, player.z) && Math.abs(player.h - sk.h) < 2.2;

  if (sk.state === 'dormant') {
    if (sees && dist < SK.wakeDist) wake(sk, world);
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
    sk.yaw += Math.max(-SK.turn * dt, Math.min(SK.turn * dt, angleDiff(faceTo, sk.yaw))) * 0.5;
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
    if (sk.t2 <= 0) { sk.state = 'recover'; sk.t2 = SK.recover; }
  } else if (sk.state === 'recover') {
    sk.t2 -= dt;
    if (sk.t2 <= 0) sk.state = 'chase';
  } else if (sk.state === 'chase') {
    if (player.dead) { sk.state = 'idle'; }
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
    sk.yaw += Math.max(-SK.turn * dt, Math.min(SK.turn * dt, angleDiff(want, sk.yaw)));
    if (dist > ab.reach * 0.85 || !sees) {
      const sp = SK.walk * ab.speed * dt;
      const ok = moveBody(level, sk, Math.sin(sk.yaw) * sp, Math.cos(sk.yaw) * sp, world.others);
      moving = ok ? 1 : 0.5;
    }
    if (sees && dist < ab.reach && Math.abs(angleDiff(faceTo, sk.yaw)) < 0.6 && Math.abs(player.h - sk.h) < 1.2) {
      sk.state = 'windup'; sk.t2 = SK.windup * ab.attackTime;
      world.events.push({ type: 'windup', sk });
    }
  } else if (sk.state === 'idle') {
    if (!player.dead) sk.state = 'chase';
  }
  if (sk.knock) { moveBody(level, sk, sk.knock.x * dt * 4, sk.knock.z * dt * 4, world.others); sk.knock.x *= 0.8; sk.knock.z *= 0.8; if (Math.abs(sk.knock.x) + Math.abs(sk.knock.z) < 0.01) sk.knock = null; }
  settle(level, sk, dt);
  place(sk);
  animate(sk, dt, moving, ab);
}

export function wake(sk, world) {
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
  if (sk.state !== 'strike') { sk.state = 'stagger'; sk.t2 = SK.stagger * (zone === 'torso' ? 1 : 0.7); }
  sk.knock = { x: dir.x * 0.6, z: dir.z * 0.6 };
  return res;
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
      const k = 1 - Math.max(0, sk.t2) / (SK.windup * ab.attackTime);
      shR = [-2.6 * k, 0, 0.3 + 0.4 * k]; elR = -1.2 * k; spineX = 0.12 - 0.25 * k; spineZ = 0.12 * k; jaw = 0.3 * k;
      shL = [0.3, 0, -0.3];
    } else if (sk.state === 'strike') {
      shR = [0.9, 0, 0.1]; elR = -0.1; spineX = 0.4; spineZ = -0.1; jaw = 0.35;
    } else if (sk.state === 'recover') {
      const k = Math.max(0, sk.t2) / SK.recover;
      shR = [0.9 * k + 0.15 * (1 - k), 0, 0.12]; spineX = 0.12 + 0.28 * k;
    } else if (sk.state === 'stagger') {
      spineX = -0.35; headX = -0.4; shL = [-0.6, 0, -0.5]; shR = [-0.6, 0, 0.5];
    }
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
