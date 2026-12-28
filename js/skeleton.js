// The restless dead: a skeleton built from simple shapes, with one invisible hitbox per body zone.
// Each zone's hitbox hangs off the same joint as its bones, so it follows the animation.
import { MeshBuilder, TransformNode, StandardMaterial, Color3, Vector3 } from '../vendor/babylon.js';
import { newBody, applyHit, abilities, KINDS } from './zones.js';
import { heightAt, cellOf, isWall, isWalkable, lineOfSight, DIRS, cellCenter, CELL, waterDepth, ceilAt, WATER } from './map.js';
import { moveBody, settle } from './physics.js';
import { follow, TRIBE } from './tactics.js';
import { buildBones, buildZombie, buildGoblin } from './models.js';
import { buildSpider, buildGhoul, buildArcherGear, buildBloater, buildNecro, buildKnight, addArmor, buildBat, buildLurker } from './bestiary.js';
import { buildRaider, buildSorcerer, dress } from './humans.js';
import { updateBoss, animateBoss, bossHit, bossDying } from './boss.js';
import { bake } from './shapes.js';
import { Ragdoll, samplePoints } from './ragdoll.js';

const SK = { walk: 1.85, turn: 5, wakeDist: 11, windup: 0.62, strike: 0.14, recover: 0.75, stagger: 0.32, radius: 0.33 };
// per kind: zombies lurch slower, wind up longer and shrug off hits faster
const STATS = {
  skeleton: { walk: 1.85, turn: 5, windup: 0.62, recover: 0.75, stagger: 0.32, radius: 0.33 },
  zombie:   { walk: 1.3, turn: 3.5, windup: 0.85, recover: 0.9, stagger: 0.22, radius: 0.36 },
  // goblins dart in and stab; brutes are slow, can't be interrupted mid-swing, and their club pushes through a shield
  goblin:   { walk: 2.75, turn: 7, windup: 0.42, recover: 0.5, stagger: 0.38, radius: 0.26, scale: 0.72, wakeDist: 13 },
  brute:    { walk: 1.5, turn: 2.8, windup: 1.05, recover: 1.1, stagger: 0.14, radius: 0.5, scale: 1.38, armor: true, chip: 0.45, knock: 0.2 },
  // orc warriors: strong and steady, a shield on the arm; a cleaver blow jars the arm behind yours
  orc:      { walk: 2.05, turn: 4.2, windup: 0.66, recover: 0.75, stagger: 0.22, radius: 0.4, scale: 1.1, wakeDist: 13, chip: 0.25, knock: 0.35 },
  // evil men: raiders are quick on their feet, their archers keep back, and the sorcerer throws fire (it flies straight and
  // splashes), wards his friends against blows, and steps through the air when you get close
  bandit:   { walk: 2.4, turn: 6, windup: 0.5, recover: 0.6, stagger: 0.34, radius: 0.32, wakeDist: 13, combo: 0.25, human: true },
  bowman:   { walk: 2.1, turn: 5.5, windup: 0.5, recover: 0.7, stagger: 0.34, radius: 0.32, wakeDist: 14, human: true, ranged: { min: 4.5, max: 18, keep: 10, draw: 0.95, cd: 1.8, speed: 26 } },
  sorcerer: { walk: 1.95, turn: 5, windup: 0.5, recover: 0.6, stagger: 0.35, radius: 0.32, wakeDist: 14, human: true, mage: { keep: 9.5, cast: 0.95, cd: 2.6, speed: 10.5, near: 3.8, blinkCd: 6.5, wardCd: 10, wardFor: 6, ward: 0.45 } },
  // spiders: very quick, pounce from a few metres, run up the walls and hang from the ceiling until someone comes close
  spider:   { walk: 3.6, turn: 9, windup: 0.32, recover: 0.45, stagger: 0.3, radius: 0.42, wakeDist: 14, leap: { min: 2.2, max: 5.2, speed: 9.5, cd: 2.6 }, climbs: true },
  // ghouls: fast, low and savage; they leap at you from out of reach and claw twice
  ghoul:    { walk: 3.05, turn: 7, windup: 0.38, recover: 0.55, stagger: 0.3, radius: 0.32, wakeDist: 13, leap: { min: 3, max: 6.5, speed: 8.5, cd: 3.5 }, combo: 0.45 },
  // archers keep their distance and shoot (an arrow can be blocked or sidestepped); up close they club you with the bow
  archer:   { walk: 1.75, turn: 5, windup: 0.5, recover: 0.7, stagger: 0.32, radius: 0.33, ranged: { min: 4.5, max: 17, keep: 9, draw: 1.05, cd: 1.7, speed: 24 } },
  // bloaters waddle up and burst: kill them from afar, or get out of the way when they swell
  bloater:  { walk: 1.05, turn: 2.5, windup: 1.3, recover: 0.9, stagger: 0.12, radius: 0.48, scale: 1.12, bursts: true },
  // necromancers hang back, throw slow green fire that follows you, and raise skeletons from the floor
  necro:    { walk: 1.9, turn: 5, windup: 0.5, recover: 0.8, stagger: 0.35, radius: 0.32, caster: { keep: 10, flee: 5, cast: 0.9, orbCd: 2.8, raise: 1.5, raiseCd: 14, raised: 3, speed: 7 } },
  // bats: fast, erratic fliers that hang from the roof until disturbed, circle you and dart in to bite
  bat:      { walk: 4.6, turn: 9, windup: 0.32, recover: 0.9, stagger: 0.35, radius: 0.2, wakeDist: 12, flies: true, swoop: { range: 4.5, speed: 7.5, cd: 1.6 } },
  // the drowned eel: lies under the surface of deep water, swims fast, rears up and lunges at whoever wades in or
  // stands at the edge; it never leaves the water
  lurker:   { walk: 3.4, turn: 4.5, windup: 0.55, recover: 1.1, stagger: 0.25, radius: 0.38, wakeDist: 7, swims: true, lunge: { range: 2.8, cd: 2.2 } },
  knight:   { walk: 2.3, turn: 3.2, windup: 0.7, recover: 0.8, stagger: 0, radius: 0.62, scale: 1.55, wakeDist: 16, boss: true, chip: 0.35 },
};
const SHAPE = {   // shoulder width, hip width, hitbox bulk (before scaling)
  skeleton: [0.22, 0.1, 1], zombie: [0.25, 0.12, 1.2], goblin: [0.22, 0.11, 1.15], orc: [0.265, 0.125, 1.2], bandit: [0.215, 0.1, 1.15], bowman: [0.21, 0.1, 1.12], sorcerer: [0.21, 0.1, 1.2], brute: [0.28, 0.13, 1.25],
  ghoul: [0.21, 0.1, 1.05], archer: [0.22, 0.1, 1], bloater: [0.3, 0.14, 1.7], necro: [0.2, 0.1, 1.2], knight: [0.27, 0.12, 1.45],
};
export const BONES = new Set(['skeleton', 'archer']);       // these fall apart into a heap; the rest bleed and topple
export const BLEEDS = { zombie: 'blood', goblin: 'blood', brute: 'blood', orc: 'blood', bandit: 'blood', bowman: 'blood', sorcerer: 'blood', ghoul: 'blood', bloater: 'bile', necro: 'blood', spider: 'ichor', knight: 'blood', bat: 'blood', lurker: 'blood' };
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

// the difficulty's health multiplier for everything created from now on (main.js sets it at the start of a game)
let hpMul = 1;
export const setHealthScale = k => { hpMul = k > 0 ? k : 1; };
// building one of the dead out of its pieces takes a while; copying one that is already built is ten times quicker. So the
// first of each kind is kept, unseen, as the pattern for the rest (not the great foes: there is one of each)
const patterns = new Map();
let patternMul = 1;
export function createSkeleton(...a) { const it = skeletonSteps(...a); let r; do r = it.next(); while (!r.done); return r.value; }
// have the pattern for a kind ready before it is needed
export function readyKind(scene, M, kind, armored) { if (!STATS[kind]?.boss) pattern(scene, M, kind, armored); }
function pattern(scene, M, kind, armored) {
  if (patternMul !== hpMul) { for (const p of patterns.values()) p.sk.root.dispose(); patterns.clear(); patternMul = hpMul; }
  const key = kind + (armored ? '+' : '');
  if (!patterns.has(key)) {
    const lit = [], sk = buildSkeleton(scene, M, 0, 0, -500, 0, { addIncludedOnlyMesh: m => lit.push(m) }, kind, { armored });
    sk.root.setEnabled(false); patterns.set(key, { sk, lit });
  }
  return patterns.get(key);
}
// the same a few pieces at a time (a generator), for the ones made while you walk
export function* skeletonSteps(scene, M, x, z, h, id, glow, kind = 'skeleton', opts = {}) {
  if (STATS[kind]?.boss) return buildSkeleton(scene, M, x, z, h, id, glow, kind, opts);
  const { sk: from, lit } = pattern(scene, M, kind, !!opts.armored), twin = new Map();
  let n = 0;
  for (const todo = [[from.root, null]]; todo.length;) {
    const [a, parent] = todo.shift(), c = a.clone(a.name, parent, true); twin.set(a, c);
    for (const k of a.getChildren(undefined, true)) todo.push([k, c]);
    if (++n % 8 === 0) yield;
  }
  const copy = v => {
    if (v === null || typeof v !== 'object') return v;
    if (twin.has(v)) return twin.get(v);
    if (Array.isArray(v)) { const a = []; twin.set(v, a); for (const e of v) a.push(copy(e)); return a; }
    if (v instanceof Vector3 || v instanceof Color3) return v.clone();
    if (Object.getPrototypeOf(v) !== Object.prototype) return v;      // materials: shared
    const o = {}; twin.set(v, o); for (const k in v) o[k] = copy(v[k]); return o;
  };
  const sk = {}; twin.set(from, sk); twin.set(from.st, from.st);
  for (const k in from) sk[k] = copy(from[k]);
  for (const [a, b] of [...twin]) if (a.getScene && a.metadata) b.metadata = copy(a.metadata);
  for (const m of lit) if (twin.has(m)) glow.addIncludedOnlyMesh(twin.get(m));
  Object.assign(sk, { id, x, z, h, yaw: opts.yaw ?? Math.random() * 6.28, phase: Math.random() * 6, home: { x, z }, cd2: 4 + Math.random() * 4 });
  sk.root.name = 'sk' + id; sk.root.setEnabled(true);
  if (sk.st.human) dress(sk, id);
  place(sk);
  return sk;
}
function buildSkeleton(scene, M, x, z, h, id, glow, kind = 'skeleton', opts = {}) {
  if (!eyeMat) {
    eyeMat = new StandardMaterial('eyeMat', scene);
    eyeMat.emissiveColor = new Color3(0.35, 1, 0.75); eyeMat.diffuseColor = Color3.Black(); eyeMat.disableLighting = true;
    hitMat = new StandardMaterial('hitMat', scene); hitMat.wireframe = true; hitMat.emissiveColor = new Color3(1, 0.2, 0.2); hitMat.disableLighting = true;
    bladeMat = new StandardMaterial('bladeMat', scene);
    bladeMat.diffuseColor = new Color3(0.32, 0.22, 0.15); bladeMat.specularColor = new Color3(0.35, 0.3, 0.25);
  }
  const st = STATS[kind] || STATS.skeleton;
  const sk = {
    id, kind, st, label: (opts.armored ? 'Armoured ' + (KINDS[kind]?.label || 'skeleton').toLowerCase() : KINDS[kind]?.label || 'Skeleton'), body: newBody(kind, opts.armored), x, z, h, r: st.radius, solid: true, yaw: opts.yaw ?? Math.random() * Math.PI * 2,
    state: 'dormant', t: 0, phase: Math.random() * 6, wake: 0, hitFlash: 0, eyes: [], hitboxes: {}, nodes: {},
    vy: 0, home: { x, z }, deadT: 0, armored: !!opts.armored, boss: !!st.boss, act: 'melee', cd: 0, cd2: 4 + Math.random() * 4, surf: 0, pose: { roll: 0, lift: 0, off: 0 }, hop: 0,
  };
  if (hpMul !== 1) {
    // tougher everywhere: the body, and each part (so limbs take longer to come off too); not a great foe's
    // unbreakable parts, nor armour
    const B = sk.body;
    B.hp = B.max.body = Math.round(B.hp * hpMul);
    if (!st.boss) for (const z of Object.keys(B.parts)) { B.max[z] = Math.round(B.max[z] * hpMul); B.parts[z].hp = B.max[z]; }
  }
  if (st.boss) { sk.poise = 0; sk.phase2 = false; sk.tier = opts.tier || 0; sk.body.hp = sk.body.max.body = Math.round(sk.body.hp * (opts.hpScale || 1)); }
  const root = new TransformNode('sk' + id, scene);
  sk.root = root;
  if (st.scale) root.scaling.setAll(st.scale);
  if (kind === 'spider') {
    buildSpider(scene, M, sk, glow, (sc, name, parent, size, pos, zone, s) => hitbox(sc, name, parent, size, pos, zone, s));
    if (opts.armored) sk.label = 'Cave spider';
    bake(root, scene);
    if (st.climbs) { sk.surf = 3; sk.pose.roll = Math.PI; }     // waits on the ceiling
    place(sk);
    return sk;
  }
  if (kind === 'bat' || kind === 'lurker') {
    (kind === 'bat' ? buildBat : buildLurker)(scene, M, sk, glow, (sc, name, parent, size, pos, zone, s) => hitbox(sc, name, parent, size, pos, zone, s));
    bake(root, scene);
    if (kind === 'bat') { sk.hop = 2.6; sk.pose.roll = Math.PI; }     // asleep, hanging from the roof
    place(sk);
    return sk;
  }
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
  else if (kind === 'orc') buildGoblin(scene, M, sk, glow, true, true);
  else if (kind === 'bandit') buildRaider(scene, M, sk, glow, false);
  else if (kind === 'bowman') { buildRaider(scene, M, sk, glow, true); buildArcherGear(scene, M, sk, false); }
  else if (kind === 'sorcerer') buildSorcerer(scene, M, sk, glow);
  else if (kind === 'ghoul') buildGhoul(scene, M, sk, glow);
  else if (kind === 'bloater') buildBloater(scene, M, sk, glow);
  else if (kind === 'necro') buildNecro(scene, M, sk, glow);
  else if (kind === 'knight') buildKnight(scene, M, sk, glow);
  else if (kind === 'archer') { buildBones(scene, M, sk, glow, eyeMat, bladeMat, hipW, false); buildArcherGear(scene, M, sk); }
  else buildBones(scene, M, sk, glow, eyeMat, bladeMat, hipW);
  if (sk.armored) addArmor(scene, M, sk);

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
  const P = sk.pose, rx = Math.cos(sk.yaw), rz = -Math.sin(sk.yaw);
  sk.root.position.set(sk.x + rx * P.off, sk.h + P.lift + (sk.hop || 0), sk.z + rz * P.off);
  sk.root.rotation.y = sk.yaw;
  if (sk.st.climbs) sk.root.rotation.z = P.roll;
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

// a step towards (tx, tz) along the flow field, or straight there when the way is clear
function stepToward(sk, world, flow, player, sees, dist) {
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
  return Math.atan2(tx - sk.x, tz - sk.z);
}
const turnTo = (sk, want, dt, k = 1) => { sk.yaw += Math.max(-sk.st.turn * dt * k, Math.min(sk.st.turn * dt * k, angleDiff(want, sk.yaw))); };
function walk(sk, world, dir, sp, dt, others = world.others) {
  const s = sp * dt * (1 - Math.min(0.45, waterDepth(world.level, sk.x, sk.z) * 0.5));   // slowed by the flood
  const x = Math.sin(dir) * s, z = Math.cos(dir) * s, x0 = sk.x, z0 = sk.z, ok = moveBody(world.level, sk, x, z, others);
  // nearly stuck behind one that sleeps in a narrow passage: squeeze past it
  if (others === world.others && Math.hypot(sk.x - x0, sk.z - z0) < s * 0.3) { const up = others.filter(o => o.state !== 'dormant'); if (up.length < others.length) return moveBody(world.level, sk, x, z, up) || ok; }
  return ok;
}
// where a shot leaves from and where it is aimed (a player's chest), with a little scatter
function aimAt(sk, target, speed, spread = 0.035) {
  const sc = sk.root.scaling.y;
  const o = { x: sk.x + Math.sin(sk.yaw) * 0.45 * sc, y: sk.h + 1.38 * sc, z: sk.z + Math.cos(sk.yaw) * 0.45 * sc };
  const tx = target.x + (target.vx || 0) * 0.25, tz = target.z + (target.vz || 0) * 0.25, ty = target.h + 1.15;
  const d = Math.hypot(tx - o.x, ty - o.y, tz - o.z) || 1;
  const r = () => (Math.random() - 0.5) * 2 * spread;
  return { o: [o.x, o.y, o.z], v: [((tx - o.x) / d + r()) * speed, ((ty - o.y) / d + r() * 0.5) * speed, ((tz - o.z) / d + r()) * speed] };
}
// the loners (the dead and the beasts) each go at their own pace: no two arrive together
const pace = sk => 0.86 + ((sk.id * 7919) % 97) / 97 * 0.3;
// a sorcerer's friends in the fight who have no ward yet
const wardable = (sk, world) => world.others.filter(o => o !== sk && o.body && !o.body.dead && TRIBE[o.kind] && TRIBE[o.kind] === TRIBE[sk.kind] && !(o.ward > 0) && !['dormant', 'rising'].includes(o.state) && Math.hypot(o.x - sk.x, o.z - sk.z) < 10);
// where he steps to: a clear spot he can see, well away from the player, that can be walked to
function awayFrom(sk, player, flow, level) {
  let best = null, bs = 0;
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2, r = 4.5 + (i % 3) * 1.6, x = sk.x + Math.sin(a) * r, z = sk.z + Math.cos(a) * r, { c, r: rr } = cellOf(x, z);
    if (!isWalkable(level, c, rr) || !(flow[rr]?.[c] < Infinity) || level.solids?.[c + ',' + rr] || waterDepth(level, x, z) > 0.4) continue;
    if (Math.abs(heightAt(level, x, z) - sk.h) > 1.3 || !lineOfSight(level, sk.x, sk.z, x, z)) continue;
    const q = cellCenter(c, rr), d = Math.hypot(player.x - q.x, player.z - q.z); if (d > bs) { bs = d; best = q; }
  }
  return best && bs > Math.hypot(player.x - sk.x, player.z - sk.z) + 1.5 ? best : null;
}
function startAct(sk, act, time, world) {
  sk.state = 'windup'; sk.act = act; sk.t2 = time; sk.t2max = time;
  world.events.push({ type: 'windup', sk });
}

export function updateSkeleton(sk, dt, world) {
  if (sk.body.dead) { if (sk.dying) dieTick(sk, dt); return; }
  if (sk.boss) { updateBoss(sk, dt, world, chooseTarget(sk, world) || world.players[0]); return; }
  if (sk.st.flies) { updateBat(sk, dt, world); return; }
  if (sk.st.swims) { updateLurker(sk, dt, world); return; }
  const { level } = world;
  const player = chooseTarget(sk, world) || world.players[0];
  const flow = world.flowFor(player);
  const st = sk.st;
  sk.t += dt;
  sk.hitFlash = Math.max(0, sk.hitFlash - dt);
  sk.cd = Math.max(0, sk.cd - dt); sk.cd2 = Math.max(0, sk.cd2 - dt); sk.cd3 = Math.max(0, (sk.cd3 || 0) - dt);
  if (sk.ward > 0 && (sk.ward -= dt) <= 0) sk.body.vuln = 1;
  const ab = abilities(sk.body);
  const dx = player.x - sk.x, dz = player.z - sk.z, dist = Math.hypot(dx, dz);
  const sees = !player.dead && dist < seeRange(player) && lineOfSight(level, sk.x, sk.z, player.x, player.z) && Math.abs(player.h - sk.h) < 2.2;

  if (sk.state === 'dormant') {
    if (sees && dist < (st.wakeDist ?? SK.wakeDist)) wake(sk, world);
    if (st.climbs) surfaces(sk, dt, level, 3);
    animate(sk, dt, 0, ab);
    return;
  }
  if (sk.state === 'rising') {
    sk.wake -= dt;
    if (sk.wake <= 0) sk.state = 'chase';
    if (st.climbs) surfaces(sk, dt, level, sk.surf);
    animate(sk, dt, 0, ab);
    return;
  }

  let moving = 0;
  const faceTo = Math.atan2(dx, dz);
  if (sk.state === 'stagger') {
    sk.t2 -= dt;
    if (sk.t2 <= 0) sk.state = 'chase';
    if (st.climbs) sk.surf = 0;          // knocked off the wall
  } else if (sk.state === 'windup') {
    sk.t2 -= dt;
    turnTo(sk, faceTo, dt, sk.act === 'shoot' || sk.act === 'cast' ? 1.2 : 0.5);
    if (sk.t2 <= 0) {
      if (sk.act === 'leap') {
        // spring at where the target stands (a little short, so a step back makes it miss)
        const sc = st.leap, d = Math.min(dist, sc.max) - 0.4;
        sk.state = 'leap'; sk.leap = { x0: sk.x, z0: sk.z, dir: faceTo, d, T: Math.max(0.25, d / sc.speed) * (sk.pose.lift > 1.5 ? 1.3 : 1), t: 0, h0: sk.pose.lift };
        sk.surf = 0; sk.pose.lift = 0; sk.pose.off = 0;     // (the hop carries it down from the ceiling)
        world.events.push({ type: 'leap', sk });
      } else { sk.state = 'strike'; sk.t2 = SK.strike; sk.struck = false; }
    }
  } else if (sk.state === 'leap') {
    const L = sk.leap;
    L.t += dt;
    const k = Math.min(1, L.t / L.T);
    const want = L.d * k, have = Math.hypot(sk.x - L.x0, sk.z - L.z0);
    if (want > have) moveBody(level, sk, Math.sin(L.dir) * (want - have), Math.cos(L.dir) * (want - have), world.others);
    sk.hop = Math.sin(k * Math.PI) * Math.min(1.1, L.d * 0.22) + L.h0 * (1 - k);
    sk.yaw += angleDiff(L.dir, sk.yaw) * Math.min(1, dt * 10);
    if (k >= 1) {
      sk.hop = 0; sk.pose.lift = 0;
      const d2 = Math.hypot(player.x - sk.x, player.z - sk.z);
      if (!player.dead && d2 < ab.reach + 0.5 && Math.abs(player.h - sk.h) < 1.2) world.events.push({ type: 'hurtPlayer', dmg: Math.round(ab.damage * 1.25), from: sk, bite: ab.bites, target: player });
      else world.events.push({ type: 'whiff', sk });
      sk.state = 'recover'; sk.t2 = st.recover * 1.3; sk.cd = st.leap.cd;
    }
  } else if (sk.state === 'strike') {
    sk.t2 -= dt;
    if (!sk.struck && sk.t2 < SK.strike * 0.5) {
      sk.struck = true;
      const act = sk.act;
      if (act === 'shoot' && !player.dead) {
        world.events.push({ type: 'shoot', sk, ...aimAt(sk, player, st.ranged.speed) });
        sk.cd = st.ranged.cd * (0.8 + Math.random() * 0.5);
      } else if (act === 'fire' && !player.dead) {
        world.events.push({ type: 'fire', sk, ...aimAt(sk, player, st.mage.speed, 0.02) });
        sk.cd = st.mage.cd * (0.85 + Math.random() * 0.4);
      } else if (act === 'ward') {
        const ids = wardable(sk, world).slice(0, 3).map(o => { o.ward = st.mage.wardFor; o.body.vuln = st.mage.ward; return o.id; });
        if (ids.length) world.events.push({ type: 'ward', sk, spots: ids });
        sk.cd2 = st.mage.wardCd;
      } else if (act === 'blink') {
        const to = awayFrom(sk, player, flow, level);
        if (to) { const x = sk.x, z = sk.z; sk.x = to.x; sk.z = to.z; sk.h = heightAt(level, to.x, to.z); sk.yaw = Math.atan2(player.x - to.x, player.z - to.z); world.events.push({ type: 'blink', sk, x, z, spots: [to.x, to.z] }); }
        sk.cd3 = st.mage.blinkCd; sk.cd = Math.max(sk.cd, 0.9);
      } else if (act === 'cast' && !player.dead) {
        world.events.push({ type: 'orb', sk, ...aimAt(sk, player, st.caster.speed, 0.01), target: player.id ?? 0 });
        sk.cd = st.caster.orbCd;
      } else if (act === 'raise') {
        const spots = [];
        for (let i = 0; i < 12 && spots.length < 2; i++) {
          const a = Math.random() * Math.PI * 2, r = 1.6 + Math.random() * 1.8, x = sk.x + Math.sin(a) * r, z = sk.z + Math.cos(a) * r;
          const { c, r: rr } = cellOf(x, z);
          if (isWalkable(level, c, rr) && Math.abs(heightAt(level, x, z) - sk.h) < 0.6 && lineOfSight(level, sk.x, sk.z, x, z)) spots.push([x, z]);
        }
        if (spots.length) world.events.push({ type: 'raise', sk, spots });
        sk.cd2 = st.caster.raiseCd; sk.cd = 1.2;
      } else if (act === 'burst') {
        world.events.push({ type: 'burst', sk });
      } else {
        const facing = Math.abs(angleDiff(faceTo, sk.yaw)) < 0.9;
        if (!player.dead && dist < ab.reach + 0.45 && facing && Math.abs(player.h - sk.h) < 1.2) {
          world.events.push({ type: 'hurtPlayer', dmg: ab.damage, from: sk, bite: ab.bites, target: player });
        } else world.events.push({ type: 'whiff', sk });
      }
    }
    if (sk.t2 <= 0) {
      // ghouls follow one claw with the other
      if (sk.act === 'melee' && st.combo && !sk.comboed && Math.random() < st.combo) { sk.comboed = true; startAct(sk, 'melee', st.windup * 0.55, world); }
      else { sk.comboed = false; sk.state = 'recover'; sk.t2 = st.recover; }
    }
  } else if (sk.state === 'recover') {
    sk.t2 -= dt;
    if (sk.t2 <= 0) sk.state = 'chase';
  } else if (sk.state === 'chase') {
    if (player.dead) { sk.state = 'idle'; }
    // lost you in the dark: keep after you a moment, then stop and look around
    if (sees || player.lit !== false) sk.lost = 0;
    else if ((sk.lost = (sk.lost || 0) + dt) > DARK.giveUp) { sk.state = 'idle'; sk.lost = 0; }
    const want = stepToward(sk, world, flow, player, sees, dist);
    const close = sees && dist < ab.reach && Math.abs(angleDiff(faceTo, sk.yaw)) < 0.6 && Math.abs(player.h - sk.h) < 1.2;
    const sp = st.walk * ab.speed * (TRIBE[sk.kind] ? 1 : pace(sk));
    const plan = (sk.plan || sk.ring) && !ab.crawling && !player.dead && !(close && !sk.plan) ? follow(sk, player, sees, dist, dt, level) : null;     // the pack's idea (tactics.js)
    if (plan) {
      if (plan.dir === undefined) turnTo(sk, plan.face, dt);
      else if (plan.face === undefined) { turnTo(sk, plan.dir, dt, 1.3); moving = walk(sk, world, sk.yaw, sp * plan.k, dt, plan.squeeze ? world.players : world.others) ? 1 : 0.5; }
      else { turnTo(sk, plan.face, dt); moving = walk(sk, world, plan.dir, sp * plan.k, dt) ? 1 : 0.5; }     // side-stepping, eyes on you
    } else if (st.ranged && !ab.crawling && sees && !close) {
      // archers: hold a distance, back off when crowded, shoot when the line is clear
      const R = st.ranged;
      turnTo(sk, faceTo, dt, 1.3);
      if (dist < R.min) { moving = walk(sk, world, faceTo + Math.PI, sp * 0.8, dt) ? -1 : 0.5; }
      else if (dist > R.max) { turnTo(sk, want, dt); moving = walk(sk, world, sk.yaw, sp, dt) ? 1 : 0.5; }
      else if (sk.cd <= 0 && Math.abs(angleDiff(faceTo, sk.yaw)) < 0.25) startAct(sk, 'shoot', R.draw * ab.attackTime, world);
      else if (dist > R.keep + 3) { moving = walk(sk, world, want, sp * 0.6, dt) ? 1 : 0.5; }
    } else if (st.mage && !ab.crawling && sees && (!close || sk.cd3 <= 0)) {
      // sorcerers: gone before you can swing; a ward over friends in the fight; otherwise fire, from well back
      const C = st.mage;
      turnTo(sk, faceTo, dt, 1.3);
      if (dist < C.near && sk.cd3 <= 0) startAct(sk, 'blink', 0.32, world);
      else if (sk.cd2 <= 0 && dist < 16 && wardable(sk, world).length) startAct(sk, 'ward', 0.9, world);
      else if (sk.cd <= 0 && dist < 19 && Math.abs(angleDiff(faceTo, sk.yaw)) < 0.25) startAct(sk, 'fire', C.cast * ab.attackTime, world);
      else if (dist < C.keep - 3) { moving = walk(sk, world, faceTo + Math.PI + Math.sin(sk.t) * 0.5, sp, dt) ? -1 : 0.5; }
      else if (dist > C.keep + 4) { moving = walk(sk, world, want, sp * 0.8, dt) ? 1 : 0.5; }
      else { moving = walk(sk, world, faceTo + Math.PI / 2 * (Math.sin(sk.t * 0.5 + sk.id) > 0 ? 1 : -1), sp * 0.45, dt) ? 1 : 0.5; }
    } else if (st.caster && !ab.crawling && sees && !close) {
      // necromancers: raise the dead when few are about, throw fire, keep away
      const C = st.caster;
      turnTo(sk, faceTo, dt, 1.3);
      if (sk.cd2 <= 0 && (world.raised?.(sk) ?? 0) < C.raised && dist < 16) startAct(sk, 'raise', C.raise, world);
      else if (dist < C.flee) { moving = walk(sk, world, faceTo + Math.PI + Math.sin(sk.t) * 0.6, sp, dt) ? -1 : 0.5; }
      else if (sk.cd <= 0 && dist < 18 && Math.abs(angleDiff(faceTo, sk.yaw)) < 0.3) startAct(sk, 'cast', C.cast * ab.attackTime, world);
      else if (dist > C.keep + 4) { moving = walk(sk, world, want, sp * 0.7, dt) ? 1 : 0.5; }
      else { moving = walk(sk, world, faceTo + Math.PI / 2 * (Math.sin(sk.t * 0.5 + sk.id) > 0 ? 1 : -1), sp * 0.4, dt) ? 1 : 0.5; }
    } else {
      turnTo(sk, want, dt);
      // pouncers spring from out of reach
      const L = st.leap;
      if (L && !ab.crawling && sees && sk.cd <= 0 && dist > L.min && dist < L.max && Math.abs(angleDiff(faceTo, sk.yaw)) < 0.35 && Math.abs(player.h - sk.h) < 0.8 && sk.surf !== 1 && sk.surf !== 2) {
        startAct(sk, 'leap', st.windup * (sk.surf === 3 ? 0.6 : 1), world);
      } else {
        if (dist > ab.reach * 0.85 || !sees) {
          const ok = walk(sk, world, sk.yaw, sp, dt);
          moving = ok ? 1 : 0.5;
        }
        if (close && sk.surf === 0) startAct(sk, st.bursts ? 'burst' : 'melee', st.bursts ? st.windup : st.windup * ab.attackTime, world);
      }
    }
    if (st.climbs) sk.surf = chooseSurface(sk, level, sees ? dist : 99);
  } else if (sk.state === 'idle') {
    // searching: turn slowly until someone shows themselves (or makes a noise, see wake)
    if (sees || (!player.dead && player.lit !== false)) sk.state = 'chase';
    else sk.yaw += Math.sin(sk.t * 0.7 + sk.phase) * dt * 1.1;
  }
  if (sk.knock) { moveBody(level, sk, sk.knock.x * dt * 4, sk.knock.z * dt * 4, world.others); sk.knock.x *= 0.8; sk.knock.z *= 0.8; if (Math.abs(sk.knock.x) + Math.abs(sk.knock.z) < 0.01) sk.knock = null; }
  settle(level, sk, dt);
  if (st.climbs) surfaces(sk, dt, level, sk.surf);
  place(sk);
  animate(sk, dt, moving, ab, level);
}

// ------------------------------------------------------------------ bats
// sk.hop is how high it flies above the floor (guests get it in the snapshot). Asleep it hangs upside down from the
// roof (out in the open, with no roof, it flutters round where it roosts); awake it circles its prey just out of
// reach, then darts in at head height, bites and flies off again. Lose a wing and it's down on the floor, crawling.
const roofAt = (level, sk) => { const { c, r } = cellOf(sk.x, sk.z); return ceilAt(level, c, r, sk.h) - sk.h; };
function fly(sk, world, dir, sp, dt) {
  const s = sp * dt;
  return moveBody(world.level, sk, Math.sin(dir) * s, Math.cos(dir) * s, world.others);
}
function updateBat(sk, dt, world) {
  const { level } = world, st = sk.st, S = st.swoop;
  const player = chooseTarget(sk, world) || world.players[0];
  sk.t += dt;
  sk.hitFlash = Math.max(0, sk.hitFlash - dt);
  sk.cd = Math.max(0, sk.cd - dt);
  const ab = abilities(sk.body);
  const dx = player.x - sk.x, dz = player.z - sk.z, dist = Math.hypot(dx, dz), faceTo = Math.atan2(dx, dz);
  const sees = !player.dead && dist < seeRange(player) && lineOfSight(level, sk.x, sk.z, player.x, player.z) && Math.abs(player.h - sk.h) < 3;
  const roof = roofAt(level, sk), open = roof > 5;
  const cruise = Math.min(roof - 0.5, 2.25 + Math.sin(sk.t * 2.3 + sk.phase) * 0.3);
  let alt = cruise, rate = 3, moving = 0;
  if (sk.state === 'dormant') {
    if (open) { moving = fly(sk, world, sk.yaw, 1.6, dt) ? 1 : 0; sk.yaw += dt * 1.1; alt = 3 + Math.sin(sk.t) * 0.4; }   // circling the roost
    else alt = roof - 0.12;
    if (sees && dist < (st.wakeDist ?? SK.wakeDist)) wake(sk, world);
  } else if (sk.state === 'rising') {
    sk.wake -= dt; alt = open ? cruise : Math.max(cruise, roof - 0.8); rate = 2;
    if (sk.wake <= 0) sk.state = 'chase';
  } else if (ab.crawling) {
    // down on the floor with a wing gone: it drags itself at your ankles and bites
    alt = 0.05; rate = 6;
    if (sk.state === 'windup') { sk.t2 -= dt; if (sk.t2 <= 0) { sk.state = 'strike'; sk.t2 = SK.strike; sk.struck = false; } }
    else if (sk.state === 'strike') {
      sk.t2 -= dt;
      if (!sk.struck) { sk.struck = true; if (!player.dead && dist < ab.reach + 0.4) world.events.push({ type: 'hurtPlayer', dmg: Math.round(ab.damage * 0.7), from: sk, bite: true, target: player }); else world.events.push({ type: 'whiff', sk }); }
      if (sk.t2 <= 0) { sk.state = 'recover'; sk.t2 = st.recover; }
    } else if (sk.state === 'recover' || sk.state === 'stagger') { sk.t2 -= dt; if (sk.t2 <= 0) sk.state = 'chase'; }
    else if (!player.dead) {
      sk.state = 'chase';
      const want = stepToward(sk, world, world.flowFor(player), player, sees, dist);
      turnTo(sk, want, dt);
      if (dist > ab.reach * 0.8) moving = walk(sk, world, sk.yaw, st.walk * ab.speed, dt) ? 1 : 0;
      else startAct(sk, 'melee', st.windup * 1.5, world);
    }
  } else if (sk.state === 'windup') {
    // hanging in the air a moment, wings beating hard, then the dive
    sk.t2 -= dt; alt = cruise + 0.25;
    turnTo(sk, faceTo, dt, 1.5);
    if (sk.t2 <= 0) { sk.state = 'leap'; sk.leap = { t: 0, T: 0.85 }; world.events.push({ type: 'leap', sk }); }
  } else if (sk.state === 'leap') {
    // the swoop: straight at your face
    const L = sk.leap; L.t += dt;
    turnTo(sk, faceTo, dt, 2.5);
    alt = player.h - sk.h + 1.4; rate = 8;
    moving = fly(sk, world, sk.yaw, S.speed, dt) ? 1 : 0;
    const dy = sk.h + sk.hop - (player.h + 1.4);
    if (!player.dead && dist < ab.reach + 0.3 && Math.abs(dy) < 0.75) {
      world.events.push({ type: 'hurtPlayer', dmg: ab.damage, from: sk, bite: true, target: player });
      sk.state = 'recover'; sk.t2 = st.recover; sk.cd = S.cd + Math.random() * 1.2; sk.away = faceTo + Math.PI + (Math.random() - 0.5) * 1.6;
    } else if (L.t > L.T || dist > S.range + 2) {
      world.events.push({ type: 'whiff', sk });
      sk.state = 'recover'; sk.t2 = st.recover * 0.7; sk.cd = S.cd * 0.6; sk.away = sk.yaw + (Math.random() < 0.5 ? 1.3 : -1.3);
    }
  } else if (sk.state === 'recover' || sk.state === 'stagger') {
    // pulling up and away (knocked tumbling, if it was hit)
    sk.t2 -= dt;
    const hit = sk.state === 'stagger';
    if (hit) alt = Math.max(0.6, sk.hop - 0.6);
    sk.yaw += angleDiff(sk.away ?? faceTo + Math.PI, sk.yaw) * Math.min(1, dt * 4);
    moving = fly(sk, world, sk.yaw, st.walk * (hit ? 0.4 : 1), dt) ? 1 : 0;
    if (sk.t2 <= 0) sk.state = 'chase';
  } else if (sk.state === 'chase') {
    if (player.dead) sk.state = 'idle';
    if (sees || player.lit !== false) sk.lost = 0;
    else if ((sk.lost = (sk.lost || 0) + dt) > DARK.giveUp * 2) { sk.state = 'idle'; sk.lost = 0; }
    if (sees && dist < S.range && sk.cd <= 0) startAct(sk, 'leap', st.windup, world);
    else {
      let want;
      if (sees && dist < 7) {
        // circle just out of reach, weaving
        const side = sk.id % 2 ? 1 : -1, around = Math.atan2(sk.x - player.x, sk.z - player.z) + side * 0.9;
        const R = 3 + Math.sin(sk.t * 0.9 + sk.phase) * 0.8;
        want = Math.atan2(player.x + Math.sin(around) * R - sk.x, player.z + Math.cos(around) * R - sk.z);
      } else want = stepToward(sk, world, world.flowFor(player), player, sees, dist);
      want += Math.sin(sk.t * 3.1 + sk.phase) * 0.45;
      turnTo(sk, want, dt);
      moving = fly(sk, world, sk.yaw, st.walk * (sees && dist < 7 ? 0.8 : 1), dt) ? 1 : 0;
    }
  } else if (sk.state === 'idle') {
    if (sees || (!player.dead && player.lit !== false)) sk.state = 'chase';
    sk.yaw += dt * 1.4;
    moving = fly(sk, world, sk.yaw, 1.8, dt) ? 1 : 0;
  }
  sk.hop += (Math.max(0.05, alt) - sk.hop) * Math.min(1, dt * rate);
  settle(level, sk, dt);
  place(sk);
  animate(sk, dt, moving, ab, level);
}

// ------------------------------------------------------------------ the drowned eel
// It keeps to water deeper than a puddle. It wakes when someone wades in or comes to the edge near it, swims at them
// and strikes by rearing up out of the water and lunging; between strikes it sinks back and backs off.
const wet = (level, x, z) => waterDepth(level, x, z) > 0.3;
function swim(sk, world, dir, sp, dt) {
  const s = sp * dt;
  for (const off of [0, 0.5, -0.5, 1.1, -1.1]) {
    const a = dir + off, nx = sk.x + Math.sin(a) * (s + 0.45), nz = sk.z + Math.cos(a) * (s + 0.45);
    if (!wet(world.level, nx, nz)) continue;
    if (moveBody(world.level, sk, Math.sin(a) * s, Math.cos(a) * s, world.others)) return a;
  }
  return null;
}
function updateLurker(sk, dt, world) {
  const { level } = world, st = sk.st, Lg = st.lunge;
  const player = chooseTarget(sk, world) || world.players[0];
  sk.t += dt;
  sk.hitFlash = Math.max(0, sk.hitFlash - dt);
  sk.cd = Math.max(0, sk.cd - dt);
  const ab = abilities(sk.body);
  const dx = player.x - sk.x, dz = player.z - sk.z, dist = Math.hypot(dx, dz), faceTo = Math.atan2(dx, dz);
  const sees = !player.dead && dist < seeRange(player) + 2 && lineOfSight(level, sk.x, sk.z, player.x, player.z);
  const inReach = !player.dead && (wet(level, player.x, player.z) || waterDepth(level, player.x, player.z) > 0 || dist < Lg.range + 0.8);
  let moving = 0;
  const drift = () => { sk.yaw += Math.sin(sk.t * 0.35 + sk.phase) * dt * 0.6; const a = swim(sk, world, sk.yaw, 0.5, dt); if (a === null) sk.yaw += dt * 2; else moving = 0.3; };
  if (sk.state === 'dormant') {
    drift();
    if (sees && inReach && dist < (st.wakeDist ?? SK.wakeDist)) wake(sk, world);
  } else if (sk.state === 'rising') {
    sk.wake -= dt; turnTo(sk, faceTo, dt);
    if (sk.wake <= 0) sk.state = 'chase';
  } else if (sk.state === 'windup') {
    sk.t2 -= dt; turnTo(sk, faceTo, dt, 1.4);
    if (sk.t2 <= 0) { sk.state = 'leap'; sk.leap = { t: 0, T: 0.32, d: Math.min(1.1, Math.max(0, dist - 1.2)) , x0: sk.x, z0: sk.z }; world.events.push({ type: 'leap', sk }); }
  } else if (sk.state === 'leap') {
    // the lunge: forward out of the water, jaws wide
    const L = sk.leap; L.t += dt;
    const k = Math.min(1, L.t / L.T), want = L.d * k, have = Math.hypot(sk.x - L.x0, sk.z - L.z0);
    if (want > have) swim(sk, world, sk.yaw, (want - have) / Math.max(dt, 1e-3), dt);
    if (k >= 1) {
      const d2 = Math.hypot(player.x - sk.x, player.z - sk.z), facing = Math.abs(angleDiff(Math.atan2(player.x - sk.x, player.z - sk.z), sk.yaw)) < 0.9;
      if (!player.dead && d2 < ab.reach + 0.55 && facing && player.h < (sk.waterY ?? WATER) + 1.6) world.events.push({ type: 'hurtPlayer', dmg: ab.damage, from: sk, bite: ab.bites, target: player });
      else world.events.push({ type: 'whiff', sk });
      sk.state = 'recover'; sk.t2 = st.recover; sk.cd = Lg.cd + Math.random();
    }
  } else if (sk.state === 'recover' || sk.state === 'stagger') {
    // sinking back, giving ground
    sk.t2 -= dt;
    if (swim(sk, world, faceTo + Math.PI, 1.1, dt) !== null) moving = -0.4;
    if (sk.t2 <= 0) sk.state = 'chase';
  } else if (sk.state === 'chase') {
    if (player.dead || !inReach || dist > 16) { sk.state = 'idle'; sk.lost = 0; }
    else {
      turnTo(sk, faceTo, dt);
      const facing = Math.abs(angleDiff(faceTo, sk.yaw)) < 0.45;
      if (dist < Lg.range && facing && sk.cd <= 0) startAct(sk, 'leap', st.windup * ab.attackTime, world);
      else if (dist > 1.4) { const a = swim(sk, world, sk.yaw, st.walk * ab.speed, dt); if (a !== null) moving = 1; else { const b = swim(sk, world, faceTo + Math.PI / 2 * (sk.id % 2 ? 1 : -1), st.walk * ab.speed * 0.6, dt); if (b !== null) moving = 0.6; } }
    }
  } else if (sk.state === 'idle') {
    drift();
    if (sees && inReach && dist < 10) sk.state = 'chase';
  }
  sk.h = heightAt(level, sk.x, sk.z);
  place(sk);
  animate(sk, dt, moving, ab, level);
}

// ------------------------------------------------------------------ spiders on the walls and ceiling
// surf: 0 the floor, 1 the wall on its left, 2 the wall on its right, 3 the ceiling. Only the model moves there: the
// spider still walks the floor grid underneath, so pathfinding and collision stay as they are. Guests get surf in the
// snapshot and pose it themselves.
const wallAt = (level, x, z) => { const { c, r } = cellOf(x, z); return isWall(level, c, r); };
function wallDist(level, sk, side) {
  const px = Math.cos(sk.yaw) * side, pz = -Math.sin(sk.yaw) * side;   // to its right (side 1) or left (-1)
  for (let d = 0.2; d <= 1.6; d += 0.1) if (wallAt(level, sk.x + px * d, sk.z + pz * d)) return d;
  return 0;
}
function roofOver(level, sk) {
  const { c, r } = cellOf(sk.x, sk.z);
  const h = ceilAt(level, c, r, sk.h);
  return h - sk.h < 4.5 ? h : 0;
}
function chooseSurface(sk, level, dist) {
  if (dist < 3.6 || sk.state !== 'chase') return 0;
  const roof = roofOver(level, sk) > 0;
  if (dist > 6.5 && roof) return 3;
  const l = wallDist(level, sk, -1), r = wallDist(level, sk, 1);
  if (l && (!r || l <= r)) return 1;
  if (r) return 2;
  return roof && dist > 5 ? 3 : 0;
}
export function surfaces(sk, dt, level, surf) {
  let roll = 0, lift = 0, off = 0;
  if (surf === 3) { const roof = roofOver(level, sk); if (roof) { roll = Math.PI; lift = roof - sk.h; } }
  else if (surf === 1 || surf === 2) {
    const side = surf === 1 ? -1 : 1, d = wallDist(level, sk, side);
    if (d) { roll = side * Math.PI / 2; lift = 1.15; off = side * d; }
  }
  const k = Math.min(1, dt * 5);
  const P = sk.pose;
  P.roll += (roll - P.roll) * k; P.lift += (lift - P.lift) * k; P.off += (off - P.off) * k;
}

export function wake(sk, world) {
  if (sk.state === 'idle' && !sk.body.dead) { sk.state = 'chase'; sk.lost = 0; return; }   // heard something
  if (sk.state !== 'dormant' || sk.body.dead) return;
  sk.state = 'rising';
  sk.wake = 0.6;
  world.events.push({ type: 'wake', sk });
}

// a blow landed on this one's zone (w: the weapon, for armour)
export function hitSkeleton(sk, zone, base, dir, world, w = 'sword') {
  const res = applyHit(sk.body, zone, base, w);
  if (!res) return null;
  sk.hitFlash = 0.15;
  if (sk.plan && sk.plan.do !== 'fallback') sk.plan = null;      // found out: it fights
  if (res.armorBroke) breakPlate(sk, zone, dir, world);
  if (sk.state === 'dormant') { sk.state = 'chase'; world.events.push({ type: 'wake', sk }); }
  if (sk.boss) { if (!res.killed) bossHit(sk, res, w, dir, world); return res; }
  flinch(sk, zone, dir);
  if (res.killed) return res;
  if (res.severed) sever(sk, zone, dir, world);
  const armored = sk.st.armor && (sk.state === 'windup' || sk.state === 'strike');
  if (sk.state !== 'strike' && sk.state !== 'leap' && !armored) { sk.state = 'stagger'; sk.t2 = sk.st.stagger * (zone === 'torso' ? 1 : 0.7); }
  const kb = sk.st.knock ?? 0.6;
  sk.knock = { x: dir.x * kb, z: dir.z * kb };
  return res;
}
// a helmet or breastplate battered off: it flies away (host and guests alike)
export function breakPlate(sk, zone, dir, world) {
  const p = sk.plates?.[zone];
  if (!p || p.metadata?.loose) return;
  world.debris.add(p, dir || { x: 0, y: 0, z: 0 }, zone === 'head' ? 2.2 : 1.2);
}

// knocked off balance (a well-timed shield block)
export function staggerSkeleton(sk, dir, time = 0.9) {
  if (sk.body.dead || sk.state === 'dormant') return;
  if (sk.boss) return;                        // (the knight reels by its own rules: see boss.js)
  sk.state = 'stagger'; sk.t2 = time; sk.hop = 0;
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

// collapse into a heap of bones, topple over, or (a spider) flip onto its back and curl up
export function killSkeleton(sk, res, dir, world) {
  for (const list of Object.values(sk.hitboxes)) for (const hb of list) hb.dispose();
  sk.hitboxes = {};
  sk.solid = false;
  const N = sk.nodes;
  for (const e of sk.eyes) e.material = sk.root.getScene().getMaterialByName('darkMat');
  if (sk.bow) sk.bow.arrow.setEnabled(false);
  if (sk.kind === 'spider') {
    if (res.cause === 'head' && !N.head.metadata?.loose) world.debris.add(N.head, dir, 2.4);
    sk.dying = { t: 0, spider: true, lift0: sk.pose.lift + (sk.hop || 0), roll0: sk.pose.roll, level: world.level };
    sk.hop = 0; sk.pose.lift = 0;
    return;
  }
  if (sk.kind === 'bat') {
    // drops out of the air, tumbling, and lies with its wings spread
    sk.dying = { t: 0, bat: true, alt: sk.hop + sk.pose.lift, vy: 0, spin: (Math.random() - 0.5) * 8, level: world.level };
    return;
  }
  if (sk.kind === 'lurker') {
    // rolls over and floats belly up
    sk.dying = { t: 0, eel: true, level: world.level };
    return;
  }
  if (!BONES.has(sk.kind)) {
    // flesh doesn't fall apart: it topples over in one piece (losing its head to a killing head blow)
    // their knees go, then they topple (forwards if struck from behind, else backwards) and land in a heap
    if (res.cause === 'head' && !N.head.metadata?.loose && !sk.boss) world.debris.add(N.head, dir, 3.2);
    const fx = Math.sin(sk.yaw), fz = Math.cos(sk.yaw);
    sk.dying = { t: 0, fwd: sk.boss ? 1 : dir.x * fx + dir.z * fz > 0.05 ? 1 : -1, side: Math.random() < 0.5 ? -1 : 1, slow: sk.boss ? 2.2 : sk.kind === 'brute' || sk.kind === 'bloater' ? 1.35 : 1, y0: sk.yaw, level: world.level, dir: { x: dir.x || 0, z: dir.z || 0 } };
    if (sk.boss) bossDying(sk);
    return;
  }
  // bones: the skeleton sags, then drops apart into a heap where it stood (a killing head blow still sends the skull flying)
  if (res.cause === 'head') world.debris.add(N.head, dir, 4.2);
  sk.dying = { t: 0, bones: true, dir, world };
}

// ------------------------------------------------------------------ guests: follow the host's snapshots

export const STATES = ['dormant', 'rising', 'chase', 'windup', 'strike', 'recover', 'stagger', 'idle', 'leap', 'broken', 'roar', 'spin', 'jump'];
export const ACTS = ['melee', 'leap', 'shoot', 'cast', 'raise', 'burst', 'sweep', 'overhead', 'thrust', 'combo', 'quake', 'spin', 'back', 'fire', 'ward', 'blink'];

// [id, x, z, h, yaw, state, t2, dead, act, aux (spider: surface, knight: poise), hop, flags (knight: 1 = second phase)]
export function snapSkeleton(sk) {
  return [sk.id, +sk.x.toFixed(2), +sk.z.toFixed(2), +sk.h.toFixed(2), +sk.yaw.toFixed(2), STATES.indexOf(sk.state), +(sk.t2 || 0).toFixed(2), sk.body.dead ? 1 : 0,
    Math.max(0, ACTS.indexOf(sk.act)), sk.boss ? Math.round(sk.poise) : sk.surf || 0, +(sk.hop || 0).toFixed(2), sk.boss ? (sk.phase2 ? 1 : 0) | (sk.combo ? sk.combo << 1 : 0) : 0, ...(sk.boss ? [Math.round(sk.body.hp), sk.body.max.body] : [])];
}

export function puppetSkeleton(sk, dt, snap, level = null) {
  if (sk.body.dead) { if (sk.dying) dieTick(sk, dt); return; }
  sk.t += dt;
  sk.hitFlash = Math.max(0, sk.hitFlash - dt);
  let moving = 0;
  if (snap) {
    const [, x, z, h, yaw, st, t2, , act = 0, aux = 0, hop = 0, flags = 0, bhp, bmax] = snap;
    if (sk.boss && bhp != null) { sk.body.hp = bhp; sk.body.max.body = bmax; }
    const k = Math.hypot(x - sk.x, z - sk.z) > 3 ? 1 : Math.min(1, dt * 12);      // (stepped through the air: straight there)
    const ox = sk.x, oz = sk.z;
    sk.x += (x - sk.x) * k; sk.z += (z - sk.z) * k; sk.h += (h - sk.h) * k;
    let dy = yaw - sk.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    sk.yaw += dy * k;
    const ns = STATES[st] || 'chase';
    if (ns !== sk.state) { if (ns === 'windup') sk.t2max = t2; sk.state = ns; }
    sk.act = ACTS[act] || 'melee';
    sk.t2 = t2;
    sk.hop += (hop - sk.hop) * Math.min(1, dt * 20);
    if (sk.boss) { sk.poise = aux; sk.phase2 = !!(flags & 1); sk.combo = flags >> 1; }
    else sk.surf = aux;
    const sp = Math.hypot(sk.x - ox, sk.z - oz) / Math.max(dt, 1e-3);
    moving = sp > 0.2 ? Math.min(1, sp / 1.2) : 0;
  }
  if (sk.st.climbs && level) surfaces(sk, dt, level, sk.state === 'leap' ? 0 : sk.surf);
  place(sk);
  if (sk.boss) animateBoss(sk, dt, moving, level);
  else animate(sk, dt, moving, abilities(sk.body), level);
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
  if (D.rag) { D.rag.step(dt); return; }
  if (D.done) return;
  D.t += dt;
  if (D.bat) {
    D.vy -= 14 * dt; D.alt = Math.max(0.04, D.alt + D.vy * dt);
    sk.root.position.y = sk.h + D.alt;
    const k = Math.min(1, D.t / 0.6);
    sk.root.rotation.y += D.spin * dt * (D.alt > 0.05 ? 1 : 0);
    sk.root.rotation.z = (D.alt > 0.05 ? Math.PI * 0.6 * k : Math.PI) * (D.alt > 0.05 ? 1 : 1);
    for (const w of sk.wings) if (!w.sh.metadata?.loose) { w.sh.rotation.z = w.sx * (D.alt > 0.05 ? Math.sin(D.t * 20) * 0.5 : -0.05); w.wr.rotation.z = w.sx * 0.1; }
    if (D.alt <= 0.05 && D.t > 2.5) D.done = true;
    return;
  }
  if (D.eel) {
    const k = ease(Math.min(1, D.t / 1.4)), N2 = sk.nodes;
    N2.body.rotation.z = Math.PI * k; N2.body.position.y = eelY(sk) + 0.22 * k;
    N2.jaw.rotation.x = 0.5 * (1 - k) + 0.25; N2.neck.rotation.x = 0.1 * k;
    for (const [i, sg] of sk.segs.entries()) if (!sg.metadata?.loose) sg.rotation.y = Math.sin(D.t * 3 - i) * 0.25 * (1 - k) + 0.06 * Math.sin(i);
    if (D.t > 3) D.done = true;
    return;
  }
  if (D.spider) {
    // drops (off the wall or ceiling), lands on its back, legs curling in, a last twitch
    const k = Math.min(1, D.t / 0.45), fall = Math.min(1, D.t / 0.35);
    sk.root.position.y = sk.h + D.lift0 * (1 - fall * fall);
    sk.pose.roll = D.roll0 + (Math.PI - D.roll0) * ease(k);
    sk.root.rotation.z = sk.pose.roll; sk.pose.off *= 0.85;
    N.body.position.y = 0.36 - 0.24 * ease(k);
    for (const L of sk.legs) {
      if (L.group.metadata?.loose) continue;
      const tw = D.t < 1.6 ? Math.sin(D.t * 22 + L.i) * 0.15 * (1 - D.t / 1.6) : 0;
      L.femur.rotation.x = -0.75 - 0.9 * ease(k) + tw; L.knee.rotation.x = 1.95 + 0.6 * ease(k);
    }
    if (D.t > 2) D.done = true;
    return;
  }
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
  // the death animation hands over to the ragdoll once the knees have gone and the body starts to tip,
  // keeping the speed it had (the last frame's points) plus a shove the way it falls and from the killing blow
  if (D.level && t >= RAG_AT - 0.06) {
    const pts = samplePoints(sk);
    if (t >= RAG_AT && D.last) {
      const L = D.level, fx = Math.sin(D.y0) * f, fz = Math.cos(D.y0) * f, kb = sk.boss ? 0.3 : 1;
      D.rag = new Ragdoll(sk, L, (x, z) => heightAt(L, x, z), (x, z) => { const { c, r } = cellOf(x, z); return isWall(L, c, r); }, D.last,
        [fx * 1.3 + D.dir.x * 1.6 * kb, 0.2, fz * 1.3 + D.dir.z * 1.6 * kb]);
      D.rag.step(dt);
      return;
    }
    D.last = pts;
  }
  if (t > 1.3) D.done = true;
}
const RAG_AT = 0.5;

// ------------------------------------------------------------------ kicking the fallen
// feet: [{ x, z, h, vx, vz }] for everyone walking about. Ragdolls are kicked; a dead spider (curled on its back) slides
// and spins; heaped bones scatter. Returns how many bodies were hit, and how hard (for a sound).
export function kickCorpses(skeletons, feet, dt, debris) {
  let hard = 0, at = null;
  for (const sk of skeletons) {
    if (!sk.body.dead || !sk.dying) continue;
    const D = sk.dying;
    if (D.rag) {
      for (const f of feet) {
        if (Math.abs(f.x - sk.x) > 2.5 || Math.abs(f.z - sk.z) > 2.5) continue;
        const k = D.rag.kick(f.x, f.z, f.h, f.vx, f.vz);
        if (k && (sk.kickT ?? -9) < performance.now() - 350) { sk.kickT = performance.now(); if (k > hard) { hard = k; at = { x: sk.x, z: sk.z }; } }
      }
    } else if (D.spider && D.level) {
      for (const f of feet) {
        const sp = Math.hypot(f.vx, f.vz), dx = sk.root.position.x - f.x, dz = sk.root.position.z - f.z;
        if (sp < 0.6 || Math.hypot(dx, dz) > 0.55 * sk.root.scaling.y + 0.3 || dx * f.vx + dz * f.vz < 0) continue;
        const k = Math.min(4, sp * 1.3 + 0.8);
        D.slide = { vx: f.vx / sp * k, vz: f.vz / sp * k, w: (Math.random() - 0.5) * 9 };
        if ((sk.kickT ?? -9) < performance.now() - 350) { sk.kickT = performance.now(); if (k > hard) { hard = k; at = { x: sk.x, z: sk.z }; } }
      }
      const S = D.slide;
      if (S) {
        const pos = sk.root.position, nx = pos.x + S.vx * dt, nz = pos.z + S.vz * dt, { c, r } = cellOf(nx, nz);
        if (isWall(D.level, c, r)) { S.vx *= -0.4; S.vz *= -0.4; }
        else { pos.x = nx; pos.z = nz; sk.x = nx; sk.z = nz; pos.y = heightAt(D.level, nx, nz); }
        sk.root.rotation.y += S.w * dt;
        const fr = Math.max(0, 1 - dt * 3.2); S.vx *= fr; S.vz *= fr; S.w *= fr;
        if (Math.hypot(S.vx, S.vz) < 0.05) D.slide = null;
      }
    }
  }
  if (debris) for (const f of feet) { const k = debris.kick(f.x, f.z, f.h, f.vx, f.vz); if (k > hard) { hard = k; at = { x: f.x, z: f.z }; } }
  return hard ? { hard, at } : null;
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
  if (sk.kind === 'spider') { animateSpider(sk, dt, moving); return; }
  if (sk.kind === 'bat') { animateBat(sk, dt, moving, ab, level); return; }
  if (sk.kind === 'lurker') { animateLurker(sk, dt, moving, ab); return; }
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
      const k = 1 - Math.max(0, sk.t2) / (sk.t2max || sk.st.windup * ab.attackTime);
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
  if (sk.kind === 'orc' && !crawling && sk.state !== 'dormant') {
    // a heavy, rolling stride, the shield up in front, the cleaver low; a chop from high over the shoulder
    spineX += 0.1; hipsY -= 0.02; knL += 0.12; knR += 0.12; hipL -= 0.07; hipR -= 0.07; spineZ += Math.sin(p) * 0.05 * moving;
    if (sk.state !== 'stagger') { shL = [0.75, 0, -0.22]; elL = -1.15; }
    if (sk.state === 'chase') { shR = [0.35 + sw * 0.25, 0, 0.25]; elR = -0.65; }
  }
  if (sk.st.human && !crawling) {
    if (sk.state === 'dormant') { spineX = 0.04; headX = 0.12 + Math.sin(t * 0.6 + sk.id) * 0.06; headZ = 0; hipsY = 0.95; shL = [0.12, 0, -0.08]; shR = [0.12, 0, 0.08]; elL = elR = -0.25; jaw = 0; }     // standing guard, not asleep on its feet
    else { spineX -= 0.02; jaw = sk.state === 'windup' ? 0.12 : 0; }
    if (sk.kind === 'bandit' && sk.state === 'chase') { shR = [0.75 + sw * 0.18, 0, 0.18]; elR = -1.05; shL = [0.45 - sw * 0.25, 0, -0.22]; elL = -0.8; spineX += 0.06; knL += 0.14; knR += 0.14; hipL -= 0.08; hipR -= 0.08; hipsY -= 0.015; }      // blade up, knees bent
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
      const k = 1 - Math.max(0, sk.t2) / (sk.t2max || sk.st.windup * ab.attackTime);
      shL = [1.3 + 0.9 * k, 0, -0.25 * k]; shR = [1.3 + 0.9 * k, 0, 0.25 * k]; elL = elR = -0.2; spineX = 0.1 - 0.2 * k; jaw = 0.35 * k;
    } else if (sk.state === 'strike') {
      shL = [1.2, 0, 0.15]; shR = [1.2, 0, -0.15]; elL = elR = -0.05; spineX = 0.55; jaw = 0.45;
    }
    hipL *= 0.8; knR *= 0.5;  // a stiff leg
  }
  const wk = sk.state === 'windup' ? 1 - Math.max(0, sk.t2) / (sk.t2max || 1) : 0;    // how far into its wind-up
  if (sk.kind === 'ghoul' && !crawling && sk.state !== 'dormant') {
    // low and forward, claws out; a deep crouch before it springs, stretched out in the air
    spineX += 0.35; headX -= 0.3; hipsY -= 0.1; knL += 0.45; knR += 0.45; hipL -= 0.25; hipR -= 0.25;
    if (sk.state === 'chase') { shL = [0.9 + sw * 0.3, 0, -0.35]; shR = [0.9 - sw * 0.3, 0, 0.35]; elL = elR = -0.7; jaw = 0.25 + Math.max(0, Math.sin(t * 9)) * 0.15; }
    if (sk.state === 'windup' && sk.act === 'leap') { hipsY -= 0.25 * wk; knL += 1.1 * wk; knR += 1.1 * wk; hipL -= 0.8 * wk; hipR -= 0.8 * wk; spineX += 0.3 * wk; shL = [-0.6 * wk, 0, -0.5]; shR = [-0.6 * wk, 0, 0.5]; jaw = 0.5 * wk; }
    if (sk.state === 'leap') { spineX = 0.9; headX = -0.7; shL = [2.4, 0, -0.3]; shR = [2.4, 0, 0.3]; elL = elR = -0.2; hipL = hipR = -0.9; knL = knR = 1.4; jaw = 0.6; }
    if (sk.state === 'strike') { const r = sk.comboed ? shL : shR; r[0] = 1.6; r[2] = sk.comboed ? 0.4 : -0.4; jaw = 0.55; }
  }
  if ((sk.kind === 'archer' || sk.kind === 'bowman') && !crawling && sk.state !== 'dormant') {
    // the bow: carried low; raised and drawn to the cheek in the wind-up; the string snaps forward on release
    let draw = 0;
    shL = [0.25 + sw * 0.2, 0, -0.15]; elL = -0.4;
    if (sk.act === 'shoot' && (sk.state === 'windup' || sk.state === 'strike')) {
      const up = Math.min(1, wk * 2.2);
      draw = sk.state === 'strike' ? 0 : Math.max(0, (wk - 0.3) / 0.7);
      shL = [0.25 + 1.3 * up, 0.0, -0.15 + 0.1 * up]; elL = -0.4 * (1 - up);
      shR = [0.15 + 1.35 * up, 0, 0.12 + 0.55 * up]; elR = -0.35 - 1.95 * up * (0.6 + draw * 0.4);
      spineZ -= 0.1 * up; headZ = -0.15 * up; headX = 0.05;
    }
    const B = sk.bow;
    if (B) {
      const ny = 0.16 + 0.34 * draw;
      B.nock.position.y = ny;
      for (const [m, tip] of [[B.top, B.tipTop], [B.bot, B.tipBot]]) {
        const dy = ny - tip.y, dz = -tip.z, L = Math.hypot(dy, dz);
        m.position.set(0, (ny + tip.y) / 2, tip.z / 2); m.scaling.z = L; m.rotation.x = Math.atan2(-dy, dz);
      }
      B.arrow.setEnabled(sk.state === 'windup' && sk.act === 'shoot' && wk > 0.25);
      B.arrow.position.y = ny - 0.31;
    }
  }
  if (sk.kind === 'bloater' && !crawling && sk.state !== 'dormant') {
    // a rolling waddle; swelling and shaking as it is about to burst
    spineZ += Math.sin(p) * 0.12 * moving; hipsY -= 0.02; shL[2] -= 0.35; shR[2] += 0.35; headX += 0.1;
    if (sk.state === 'windup' && sk.act === 'burst') { shL = [0.6, 0, -0.9 * wk]; shR = [0.6, 0, 0.9 * wk]; spineX = 0.0 + Math.sin(t * 40) * 0.04 * wk; jaw = 0.5 * wk; headX = -0.5 * wk; }
  }
  if (sk.kind === 'necro' && !crawling && sk.state !== 'dormant') {
    // the staff planted in step; raised high to cast; both arms up to call the dead out of the ground
    shL = [0.55, 0, -0.1]; elL = -0.75; headX -= 0.05;
    if (sk.state === 'windup' && sk.act === 'cast') { shL = [0.55 + 1.6 * wk, 0, -0.15]; elL = -0.75 * (1 - wk); shR = [1.2 * wk, 0, 0.3]; elR = -0.6; spineX -= 0.15 * wk; }
    if (sk.state === 'windup' && sk.act === 'raise') { shL = [2.6 * Math.min(1, wk * 1.5), 0, -0.4]; elL = -0.2; shR = [2.6 * Math.min(1, wk * 1.5), 0, 0.4]; elR = -0.2; spineX = -0.25 * wk; headX = -0.45 * wk; jaw = 0.4 * wk; }
    if (sk.state === 'strike' && (sk.act === 'cast' || sk.act === 'raise')) { shL = [1.6, 0, -0.2]; elL = 0; }
  }
  if (sk.kind === 'sorcerer' && !crawling && sk.state !== 'dormant') {
    // the staff in step; thrust forward with the fire, lifted over his friends for the ward, wrapped in his robe to vanish
    shL = [0.6, 0, -0.12]; elL = -0.8; shR = [0.25 + sw * 0.15, 0, 0.15]; elR = -0.5;
    if (sk.state === 'windup' && sk.act === 'fire') { shL = [0.6 + 1.3 * wk, 0, -0.12]; elL = -0.8 - 0.5 * wk; shR = [1.3 * wk, 0, 0.45]; elR = -0.7; spineX -= 0.16 * wk; jaw = 0.18; }
    if (sk.state === 'windup' && sk.act === 'ward') { const u = Math.min(1, wk * 1.6); shL = [2.5 * u, 0, -0.35]; elL = -0.25; shR = [2.3 * u, 0, 0.5]; elR = -0.3; headX = -0.35 * u; jaw = 0.2; }
    if (sk.state === 'windup' && sk.act === 'blink') { shL = [0.9, 0, 0.45 * wk]; shR = [0.9, 0, -0.45 * wk]; elL = elR = -1.7; spineX = 0.35 * wk; hipsY -= 0.12 * wk; knL += 0.4 * wk; knR += 0.4 * wk; hipL -= 0.25 * wk; hipR -= 0.25 * wk; }
    if (sk.state === 'strike' && sk.act !== 'melee') { shL = [1.55, 0, -0.1]; elL = 0; shR = [1.3, 0, 0.3]; elR = -0.1; spineX = 0.2; }
  }
  if (sk.armored && sk.kind === 'skeleton' && sk.state === 'chase') { shL = [0.55, 0, -0.25]; elL = -1.1; }   // (guard up)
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
  const breath = BONES.has(sk.kind) ? 0 : Math.sin(t * (sk.kind === 'goblin' || sk.kind === 'ghoul' ? 3.2 : 1.6) + sk.id);
  const swell = sk.kind === 'bloater' && sk.state === 'windup' && sk.act === 'burst' ? wk * 0.3 + Math.sin(t * 30) * 0.03 * wk : 0;
  N.spine.scaling.set(1 + breath * 0.012 + swell, 1 + breath * 0.01 + swell * 0.6, 1 + breath * 0.03 + swell);
  if (!BONES.has(sk.kind)) { shL[2] -= breath * 0.03; shR[2] += breath * 0.03; }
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
  if (sk.orb) sk.orb.scaling.setAll(sk.state === 'windup' ? 1 + wk * 1.2 : 1 + Math.sin(t * 4) * 0.12);
}

// eight legs in two alternating sets of four, the body bobbing; fangs working; crouched before a pounce,
// legs flung forward in the air
function animateSpider(sk, dt, moving) {
  const N = sk.nodes, t = sk.t;
  const fast = sk.state === 'chase' ? 1 : 0.6;
  sk.phase += dt * (moving ? 13 * fast : 0);
  const p = sk.phase, m = Math.min(1, Math.abs(moving));
  const wk = sk.state === 'windup' ? 1 - Math.max(0, sk.t2) / (sk.t2max || 1) : 0;
  let bodyY = 0.36 + Math.abs(Math.sin(p)) * 0.025 * m, bodyX = 0, jaw = Math.sin(t * 9) * 0.15;
  if (sk.state === 'dormant') { bodyY = 0.3; jaw = 0; }
  if (sk.state === 'windup') { bodyY -= 0.12 * wk; bodyX = 0.2 * wk; jaw = 0.5 * wk; }
  if (sk.state === 'leap') { bodyX = -0.3; jaw = 0.7; }
  if (sk.state === 'strike') { bodyX = 0.35; jaw = 0.8; }
  if (sk.state === 'stagger') { bodyX = -0.35; }
  N.body.position.y = bodyY; N.body.rotation.x = bodyX;
  N.abdomen.rotation.x = Math.sin(t * 1.7) * 0.06 - bodyX * 0.5;
  N.jaw.rotation.x = jaw;
  for (const L of sk.legs) {
    if (L.group.metadata?.loose) continue;
    const set = (L.i + (L.sx > 0 ? 1 : 0)) % 2;           // alternating tetrapods
    const ph = p + set * Math.PI;
    const lift = Math.max(0, Math.sin(ph)) * 0.45 * m, swing = Math.cos(ph) * 0.3 * m;
    let fem = -0.75 - lift, kn = 1.95 + lift * 0.4, yaw = L.yaw - swing * L.sx * (L.i < 2 ? 1 : -1) * 0.5;
    if (sk.state === 'windup') { fem += 0.35 * wk; kn += 0.25 * wk; }
    if (sk.state === 'leap') { fem = L.i < 2 ? -1.4 : -0.3; kn = L.i < 2 ? 1.0 : 2.4; }
    if (sk.state === 'strike' && L.i === 0) { fem = -1.6; kn = 1.2; }
    if (sk.state === 'dormant') { fem = -0.55; kn = 2.25; }
    L.femur.rotation.x = fem; L.knee.rotation.x = kn; L.root.rotation.y = yaw;
  }
  for (const e of sk.eyes) e.scaling.setAll(sk.state === 'windup' ? 1.6 : 1);
}

// wings beating (fast, faster still in a dive, folded round it while it hangs upside down asleep), the body
// pitching into the swoop and up out of it, jaws open to bite
function animateBat(sk, dt, moving, ab, level) {
  const N = sk.nodes, t = sk.t, P = sk.pose;
  // asleep under a roof it hangs upside down (out in the open it flutters round its roost)
  const hangs = sk.state === 'dormant' && !ab.crawling && (!level || roofAt(level, sk) <= 5);
  P.roll += ((hangs ? Math.PI : 0) - P.roll) * Math.min(1, dt * 6);
  const grounded = ab.crawling;
  const rate = sk.state === 'leap' ? 30 : sk.state === 'windup' ? 34 : grounded ? 9 : 21;
  sk.phase += dt * rate;
  const flap = Math.sin(sk.phase);
  let pitch = 0, jaw = 0.05, bodyY = 0;
  if (sk.state === 'leap') { pitch = 0.45; jaw = 0.7; }
  else if (sk.state === 'windup') { pitch = -0.25; jaw = 0.45; }
  else if (sk.state === 'recover') pitch = -0.35;
  else if (sk.state === 'stagger') pitch = -0.8 + Math.sin(t * 25) * 0.3;
  if (grounded) { pitch = 0.1; bodyY = 0.05; }
  N.body.rotation.x = pitch; N.body.position.y = bodyY + (grounded ? 0 : flap * 0.025);
  N.body.rotation.z = Math.sin(t * 2.6 + sk.phase * 0.05) * 0.12;
  N.jaw.rotation.x = jaw;
  for (const w of sk.wings) {
    if (w.sh.metadata?.loose) continue;
    if (sk.state === 'dormant' && P.roll > 1.5) { w.sh.rotation.set(0.3, -w.sx * 0.4, -w.sx * 1.25); w.wr.rotation.set(0, -w.sx * 1.2, 0); continue; }
    if (grounded) { w.sh.rotation.set(0, 0, w.sx * (-0.15 + Math.max(0, flap) * 0.4)); w.wr.rotation.set(0, 0, 0); continue; }
    w.sh.rotation.set(0, 0, w.sx * flap * 0.95);
    w.wr.rotation.set(0, -w.sx * 0.15 * Math.max(0, -flap), w.sx * Math.sin(sk.phase - 0.9) * 0.55);
  }
  sk.root.rotation.z = P.roll;
  for (const e of sk.eyes) e.scaling.setAll(sk.state === 'windup' ? 1.5 : 1);
}

// where the drowned eel floats: just under the water's surface (and down on the bottom of a shallow pool)
const eelY = sk => Math.max(0.16, (sk.waterY ?? WATER) - sk.h - 0.3);
// the body ripples side to side as it swims; awake, its head breaks the surface; it rears up before it strikes and
// lunges forward with its jaws wide, claws spread
function animateLurker(sk, dt, moving, ab) {
  const N = sk.nodes, t = sk.t;
  sk.phase += dt * (Math.abs(moving) > 0.1 ? 7 : 1.8);
  const amp = Math.abs(moving) > 0.1 ? 0.3 : 0.1;
  const wk = sk.state === 'windup' ? 1 - Math.max(0, sk.t2) / (sk.t2max || 1) : 0;
  let rise = 0, neckX = 0, jaw = 0.05 + Math.sin(t * 1.3) * 0.04, arms = 0;
  if (sk.state === 'chase' || sk.state === 'rising') { rise = 0.12; neckX = -0.18; }
  if (sk.state === 'windup') { rise = 0.12 + 0.5 * wk; neckX = -0.18 - 0.75 * wk; jaw = 0.25 + 0.4 * wk; arms = wk; }
  if (sk.state === 'leap') { rise = 0.45; neckX = 0.15; jaw = 0.85; arms = 1; }
  if (sk.state === 'strike') { rise = 0.4; neckX = 0.2; jaw = 0.3; }
  if (sk.state === 'recover') { rise = 0.05; neckX = 0.1; }
  if (sk.state === 'stagger') { rise = 0.1; neckX = -0.4 + Math.sin(t * 20) * 0.2; }
  sk.rise = (sk.rise ?? 0) + (rise - (sk.rise ?? 0)) * Math.min(1, dt * 8);
  N.body.position.y = eelY(sk) + sk.rise;
  N.body.rotation.x = -sk.rise * 0.5;
  N.neck.rotation.x = neckX; N.neck.rotation.y = Math.sin(sk.phase + 0.9) * amp * 0.5;
  N.jaw.rotation.x = jaw;
  for (const [i, sg] of sk.segs.entries()) {
    if (sg.metadata?.loose) continue;
    sg.rotation.y = Math.sin(sk.phase - i * 0.85) * amp * (0.5 + i * 0.12);
    sg.rotation.x = i === 0 ? sk.rise * 0.35 : 0;
  }
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const a = N['arm' + side]; if (!a || a.metadata?.loose) continue;
    a.rotation.set(0.3 - arms * 0.9, sx * (0.6 + arms * 0.5), sx * Math.sin(t * 2 + sx) * 0.15);
  }
  for (const e of sk.eyes) e.scaling.setAll(sk.state === 'windup' ? 1.4 : 1);
}

// ------------------------------------------------------------------ loose bones

export class Debris {
  constructor(level) { this.level = level; this.items = []; }
  add(node, dir, force, up = null) {
    const scene = node.getScene();
    node.metadata = { ...(node.metadata || {}), loose: true };
    node.computeWorldMatrix(true);
    node.setParent(null);
    // broken off behind a wall, where its owner wasn't being drawn (main.js, hideBehindWalls): a loose piece is always drawn
    for (const m of node.getChildMeshes(false)) m.layerMask = 0x0FFFFFFF;
    if (node.layerMask !== undefined) node.layerMask = 0x0FFFFFFF;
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
  // a foot kicking through the bones on the floor
  kick(x, z, h, vx, vz) {
    const sp = Math.hypot(vx, vz); if (sp < 0.6) return 0;
    let hit = 0;
    for (const it of this.items) {
      const p = it.node.position, dx = p.x - x, dz = p.z - z;
      if (Math.abs(dx) > 0.6 || Math.abs(dz) > 0.6 || Math.hypot(dx, dz) > 0.5 || p.y > h + 0.5 || dx * vx + dz * vz < 0) continue;
      const k = Math.min(4.5, sp * 1.3 + 0.8);
      it.v = new Vector3(vx / sp * k + (Math.random() - 0.5), 0.8 + Math.random() * 1.4, vz / sp * k + (Math.random() - 0.5));
      it.w = new Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 12);
      it.rest = false; it.bounces = 0; hit = Math.max(hit, k * 0.5);
    }
    return hit;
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
