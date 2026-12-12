// The restless dead: a skeleton built from simple shapes, with one invisible hitbox per body zone.
// Each zone's hitbox hangs off the same joint as its bones, so it follows the animation.
import { MeshBuilder, TransformNode, StandardMaterial, Color3, Vector3 } from '../vendor/babylon.js';
import { newBody, applyHit, abilities, KINDS } from './zones.js';
import { heightAt, cellOf, isWall, isWalkable, lineOfSight, DIRS, cellCenter, CELL, waterDepth } from './map.js';
import { moveBody, settle } from './physics.js';
import { buildBones, buildZombie, buildGoblin } from './models.js';
import { bake } from './shapes.js';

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
  else buildBones(scene, M, sk, glow, eyeMat, bladeMat, hipW);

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
  bake(root, scene);       // a few meshes per joint instead of dozens of pieces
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
  if (sk.body.dead) { if (sk.dying) dieTick(sk, dt); return; }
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
  animate(sk, dt, moving, ab, level);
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
  flinch(sk, zone, dir);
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
    // their knees go, then they topple (forwards if struck from behind, else backwards) and land in a heap
    for (const e of sk.eyes) e.material = sk.root.getScene().getMaterialByName('darkMat');
    if (res.cause === 'head' && !N.head.metadata?.loose) world.debris.add(N.head, dir, 3.2);
    const fx = Math.sin(sk.yaw), fz = Math.cos(sk.yaw);
    sk.dying = { t: 0, fwd: dir.x * fx + dir.z * fz > 0.05 ? 1 : -1, side: Math.random() < 0.5 ? -1 : 1, slow: sk.kind === 'brute' ? 1.35 : 1, y0: sk.yaw };
    return;
  }
  // bones: the skeleton sags, then drops apart into a heap where it stood (a killing head blow still sends the skull flying)
  for (const e of sk.eyes) e.material = sk.root.getScene().getMaterialByName('darkMat');
  if (res.cause === 'head') world.debris.add(N.head, dir, 4.2);
  sk.dying = { t: 0, bones: true, dir, world };
}

// ------------------------------------------------------------------ guests: follow the host's snapshots

export const STATES = ['dormant', 'rising', 'chase', 'windup', 'strike', 'recover', 'stagger', 'idle'];

export function snapSkeleton(sk) {
  return [sk.id, +sk.x.toFixed(2), +sk.z.toFixed(2), +sk.h.toFixed(2), +sk.yaw.toFixed(2), STATES.indexOf(sk.state), +(sk.t2 || 0).toFixed(2), sk.body.dead ? 1 : 0];
}

export function puppetSkeleton(sk, dt, snap, level = null) {
  if (sk.body.dead) { if (sk.dying) dieTick(sk, dt); return; }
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
  animate(sk, dt, moving, abilities(sk.body), level);
}

// ------------------------------------------------------------------ hits and deaths

// a hit jerks the part that was struck: head snaps back, an arm is flung, a leg buckles, the body doubles over
export function flinch(sk, zone, dir) {
  if (sk.body.dead) return;
  const rx = dir ? dir.x * Math.cos(sk.yaw) - dir.z * Math.sin(sk.yaw) : 0;   // which way across the body the blow went
  sk.flinch = { zone, t: 0.42, side: rx > 0 ? 1 : -1 };
}

const ease = t => t * t * (3 - 2 * t);
function dieTick(sk, dt) {
  const D = sk.dying, N = sk.nodes;
  if (D.done) return;
  D.t += dt;
  if (D.bones) {
    // sag for a moment, then let every piece drop
    const k = Math.min(1, D.t / 0.22);
    N.hips.position.y = 0.95 - 0.3 * k; N.spine.rotation.x = 0.12 + 0.5 * k; N.head.rotation.x = 0.4 * k;
    for (const s of ['L', 'R']) { if (!N['knee' + s].metadata?.loose) N['knee' + s].rotation.x = 1.2 * k; if (!N['hip' + s].metadata?.loose) N['hip' + s].rotation.x = -0.7 * k; }
    if (D.t >= 0.22) {
      const { dir, world } = D, soft = { x: dir.x * 0.3, y: 0, z: dir.z * 0.3 };
      for (const z of ['armL', 'armR', 'legL', 'legR']) if (!sk.limbNode[z].metadata?.loose) world.debris.add(sk.limbNode[z], soft, 0.35, 0.3);
      if (!N.head.metadata?.loose) world.debris.add(N.head, soft, 0.5, 0.4);
      world.debris.add(N.spine, soft, 0.25, 0.2);
      world.debris.add(N.hips, soft, 0.1, 0.1);
      sk.root.setEnabled(false);
      D.done = true;
    }
    return;
  }
  const t = D.t / D.slow, f = D.fwd;
  // 0 - 0.3: knees give way; 0.3 - 0.95: topples, faster as it goes; then a small bounce and stillness
  const buckle = ease(Math.min(1, t / 0.3));
  const fall = t < 0.3 ? 0 : Math.min(1, ((t - 0.3) / 0.65) ** 2);
  const bounce = t > 0.95 ? Math.sin(Math.min(1, (t - 0.95) / 0.25) * Math.PI) * 0.07 : 0;
  sk.root.rotation.x = f * (1.42 * fall - bounce);
  sk.root.rotation.y = D.y0 + D.side * 0.35 * fall;
  sk.root.rotation.z = D.side * 0.12 * fall;
  sk.root.position.y = sk.h + 0.13 * fall;
  N.hips.position.y = 0.95 - 0.28 * buckle + 0.2 * fall;
  N.spine.rotation.set((f > 0 ? 0.45 : -0.25) * buckle * (1 - fall * 0.6), 0, D.side * 0.15 * buckle);
  if (!N.head.metadata?.loose) N.head.rotation.set((f > 0 ? 0.3 : -0.5) * buckle - f * 0.3 * fall, 0, D.side * 0.6 * fall);
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? -1 : 1;
    if (!N['hip' + s].metadata?.loose) { N['hip' + s].rotation.x = -0.75 * buckle * (1 - fall * 0.7) - (s === 'L' ? 0.25 : 0) * fall; N['knee' + s].rotation.x = 1.1 * buckle * (1 - fall * 0.5); }
    if (!N['shoulder' + s].metadata?.loose) {
      // arms go limp, then fling out as the body hits the ground
      N['shoulder' + s].rotation.set(-0.15 + f * 0.6 * fall + (s === 'R' ? 0.4 : -0.2) * fall, 0, sx * (0.25 * buckle + 0.9 * fall));
      N['elbow' + s].rotation.x = -0.3 - 0.4 * fall;
    }
  }
  if (N.jaw) N.jaw.rotation.x = 0.4;
  if (t > 1.3) D.done = true;
}

// how to bend hip and knee so a foot rises by s (thigh a, shin b, knee bend k); all in the body's own units
function legIK(k, s, a = 0.45, b = 0.48) {
  if (Math.abs(s) < 0.002) return [0, 0];
  const L = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(k));
  const L2 = Math.max(0.42, Math.min(a + b - 0.001, L - s));
  const k2 = Math.acos(Math.max(-1, Math.min(1, (L2 * L2 - a * a - b * b) / (2 * a * b))));
  return [-(Math.atan2(b * Math.sin(k2), a + b * Math.cos(k2)) - Math.atan2(b * Math.sin(k), a + b * Math.cos(k))), k2 - k];
}

// ------------------------------------------------------------------ procedural animation

function animate(sk, dt, moving, ab, level = null) {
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
  // breathing (the living-dead kind): the chest rises and falls; skeletons just rattle their jaws
  const breath = sk.kind === 'skeleton' ? 0 : Math.sin(t * (sk.kind === 'goblin' ? 3.2 : 1.6) + sk.id);
  N.spine.scaling.set(1 + breath * 0.012, 1 + breath * 0.01, 1 + breath * 0.03);
  if (sk.kind !== 'skeleton') { shL[2] -= breath * 0.03; shR[2] += breath * 0.03; }
  // flinch from the last hit
  if (sk.flinch) {
    const F = sk.flinch;
    F.t -= dt;
    if (F.t <= 0) sk.flinch = null;
    else {
      const x = F.t / 0.42, a = Math.sin(Math.min(1, (1 - x) * 4) * Math.PI / 2) * ease(x);   // snaps in, eases out
      if (F.zone === 'head') { headX -= 0.75 * a; spineX -= 0.25 * a; headZ += F.side * 0.3 * a; }
      else if (F.zone === 'torso') { spineX += 0.5 * a; hipsY -= 0.05 * a; headX += 0.3 * a; spineZ += F.side * 0.15 * a; }
      else if (F.zone === 'armL') { shL[0] -= 0.9 * a; shL[2] -= 0.6 * a; elL -= 0.4 * a; spineZ -= 0.12 * a; }
      else if (F.zone === 'armR') { shR[0] -= 0.9 * a; shR[2] += 0.6 * a; elR -= 0.4 * a; spineZ += 0.12 * a; }
      else if (F.zone === 'legL') { knL += 0.9 * a; hipL -= 0.3 * a; hipsY -= 0.09 * a; spineZ -= 0.15 * a; }
      else if (F.zone === 'legR') { knR += 0.9 * a; hipR -= 0.3 * a; hipsY -= 0.09 * a; spineZ += 0.15 * a; }
    }
  }
  // feet on uneven ground (stairs, slopes, tomb lids): drop the hips to the lower foot, bend the other leg up
  if (level && !crawling && sk.state !== 'dormant' && sk.state !== 'rising' && L && R) {
    const sc = sk.root.scaling.y, hw = (SHAPE[sk.kind] || SHAPE.skeleton)[1] * sc;
    const cy = Math.cos(sk.yaw), sy = Math.sin(sk.yaw);
    const dh = [[-1, hipL], [1, hipR]].map(([sx, hp]) => {
      const lx = sx * hw, lz = -Math.sin(hp) * 0.9 * sc;
      return Math.max(-0.45, Math.min(0.45, heightAt(level, sk.x + lx * cy + lz * sy, sk.z - lx * sy + lz * cy) - sk.h)) / sc;
    });
    const drop = Math.min(0, dh[0], dh[1]);
    sk.ik = sk.ik || [0, 0, 0];
    const k = Math.min(1, dt * 12);
    sk.ik[0] += (drop - sk.ik[0]) * k; sk.ik[1] += (dh[0] - drop - sk.ik[1]) * k; sk.ik[2] += (dh[1] - drop - sk.ik[2]) * k;
    hipsY += sk.ik[0];
    const [hl, kl] = legIK(knL, sk.ik[1]), [hr, kr] = legIK(knR, sk.ik[2]);
    hipL += hl; knL += kl; hipR += hr; knR += kr;
  }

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
  add(node, dir, force, up = null) {
    const scene = node.getScene();
    node.metadata = { ...(node.metadata || {}), loose: true };
    node.computeWorldMatrix(true);
    node.setParent(null);
    if (!node.rotationQuaternion) { /* keep euler */ }
    const r = () => Math.random() - 0.5;
    this.items.push({
      node, bounces: 0, rest: false,
      v: up == null ? new Vector3(dir.x * force + r() * 0.8, 1.2 + Math.random() * 1.6 * force * 0.5, dir.z * force + r() * 0.8)
        : new Vector3(dir.x * force + r() * 0.35, up * (0.4 + Math.random()), dir.z * force + r() * 0.35),   // a gentle drop, for a heap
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
