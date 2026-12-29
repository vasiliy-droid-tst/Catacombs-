// Catacombs: first-person crypt crawler test room. Babylon.js renderer, game rules in plain modules.
import {
  Engine, Scene, Color3, Color4, Vector3, Matrix, FreeCamera, HemisphericLight, PointLight, MeshBuilder, StandardMaterial,
  TransformNode, GlowLayer, Ray, ParticleSystem, MirrorTexture, Plane, Quaternion, ShaderStore, FresnelParameters,
} from '../vendor/babylon.js';
import { lathe } from './shapes.js';
import { treadAt } from './steps.js';
import { parseMap, cellCenter, cellOf, flowField, CELL, heightAt, lineOfSight, STEP, waterDepth, isLedge, charAt, isWall, isOpen, zoneAt, waterAt, wallAt, navCell, setCell } from './map.js';
import { buildOutside } from './outside.js';
import { moveBody, settle, blocked } from './physics.js';
import { levelMats, prepareLooks, makeFlame, setFlameQuality } from './level.js';
import { Smooth } from './smooth.js';
import { Land } from './land.js';
import { makeWorld, partAt, stretchOf } from './world.js';
import { makeFreeWorld } from './freeplan.js';
import { grow, boss as bossOf } from './danger.js';
import { bossFx } from './bossfx.js';
import { makeFloor, themeOf, isBossFloor } from './floors.js';
import { DUEL, pickFoe, blowFalls, ROUND } from './duel.js';
import { SECRET, HEAVY, addSecrets, openDoor } from './secrets.js';
import { TRAP, addTraps } from './traps.js';
import { LEVER, addLevers, judge, pull, whereTo } from './levers.js';
import { UP, DOWN } from './leverfx.js';
import { Traps } from './trapfx.js';
import { Fires, FIRE_SET, REST } from './fires.js';
import { CLIMB, canClimb, climbStep, surface, floorUnder, addShelves } from './climb.js';
import { armourMats } from './armour-model.js';
import { SLOTS, ARMOUR, wornCode, wornOf, armourCut, armourSlow, hasPower, armoured, rollArmour } from './armour.js';
import { ITEMS, Pack, PACK, TORCH_BURN, HUNGER, OUTFIT, loadSpeed, rollLoot, rollArm, leftIn, heap, wearing, weightOf, valueOf } from './items.js';
import { WEAPONS, WEAPON_ITEM, SHOTS, MELEE, TWO_HANDS, DMG, SNEAK, isMelee, shieldArm, strokeOf, attackOf, nextArm } from './arms.js';
import { buildContainer } from './loot.js';
import { createSkeleton, skeletonSteps, readyKind, updateSkeleton, hitSkeleton, killSkeleton, wake, showHitboxes, Debris, sever, snapSkeleton, puppetSkeleton, staggerSkeleton, flinch, BONES, BLEEDS, breakPlate, kickCorpses, setHealthScale } from './skeleton.js';
import { bossParried, BOSS } from './boss.js';
import { Blood } from './blood.js';
import { ZONES } from './zones.js';
import { makeSprite, makeSurface } from './textures.js';
import { gearMats, shieldFaceMat, buildCrossbow, buildBolt, buildSword, buildAxe, buildMace, buildSpear, buildGreatsword, buildDagger, buildLongbow, SPEAR_LEFT, GREAT_LEFT, LBOW, buildShield, buildTorch, buildFist, XBOW, SHIELD_GRIP } from './gear.js';
import { Input, isTouchDevice } from './input.js';
import { Sound } from './audio.js';
import { Automap } from './automap.js';
import { Net } from './net.js';
import { createAvatar, COLORS, lookOf } from './avatar.js';
import { makeBot, botTick, parseOrder, ACK, BOT_NAMES, ORDERS } from './bots.js';
import { Brain } from './brain.js';
import { Tactics, WITS } from './tactics.js';
import { Perf } from './perf.js';

const TOUCH = isTouchDevice();
document.body.classList.toggle('touch', TOUCH);
const $ = id => document.getElementById(id);

const P = { walk: 3.3, run: 5.6, accel: 14, eye: 1.62, radius: 0.32, hp: 100 };
// jumping (about a metre up) and pulling yourself onto a ledge your hands reach mid-jump
const JUMP = { v: 6.2, reach: 0.95, climb: 0.5, probe: 0.4 };
// (what each weapon does: arms.js; the bots fight with the crossbow and the sword)
const BOLT = SHOTS.bow, SWORD = MELEE.sword.slash, STAB = MELEE.sword.stab;
// shield: blocks blows from the front; raise it just before a blow lands to knock the attacker off balance
const SHIELD = { arc: 1.25, chip: 0.2, perfect: 0.3, slow: 0.55 };
const LEAN = { dist: 1.0, roll: 0.2 };
// aiming (hold right click with the crossbow or the longbow): zoom in, steadier look, slower feet, and the weapon
// brought up to the eye
// third person: the camera rides behind and over the right shoulder; aiming pulls it in close over the shoulder
// how long you can run on a full stamina ring (seconds), and how much of it you need back once you are out of breath
const RUN = { last: 11, again: 0.35 };
const TP = { dist: 4.8, side: 0, height: 1.95, follow: 9, rise: 6, lag: 0.55, swing: 1.25, wait: 0.7, accel: 6.5, stop: 11, aimDist: 1.6, aimSide: 0.72, aimHeight: 1.72, turn: 11, near: 0.8 };
const AIM = { zoom: { bow: 0.62, longbow: 0.7 }, sens: 0.55, speed: 0.6, free: { x: 0.1, y: 0.06 }, back: 5 };   // free-aim box (radians each way), how fast the gun recentres
// the view angle, up and down. A phone held upright shows only a narrow strip at the usual angle, so there it opens up
// (about 55 degrees across, never more than 100 up and down)
let FOV = 1.15;
function fitView() { const a = innerWidth / Math.max(1, innerHeight); FOV = a >= 1 ? 1.15 : Math.max(1.15, Math.min(1.75, 2 * Math.atan(Math.tan(0.48) / a))); }
fitView(); addEventListener('resize', fitView);
// crouching: lower eye, slower, and blows land less squarely
const CROUCH = { eye: 1.02, speed: 0.5, dmg: 0.6 };
// putting the torch away: enemies only make you out up close (see DARK in skeleton.js), unless a wall torch
// lights you up or a shotgun blast gives you away; a faint glow is all you have to see by
const TORCH = { wallNear: 3.2, glow: 0.1 };

// ------------------------------------------------------------------ engine and scene
const canvas = $('c');
// graphics quality (pause menu): how many device pixels to draw per screen point, smoothed edges, how thick the flames
// and dust are. Medium is how the game has always looked; edge smoothing is fixed when the page loads.
const QUALITY = {
  low: { px: 0.75, aa: false, fx: 0.5 },
  medium: { px: TOUCH ? 1.5 : 1.25, aa: true, fx: 1 },
  high: { px: 2, aa: true, fx: 1 },
};
let quality = QUALITY[localStorage.getItem('cata.quality')] ? localStorage.getItem('cata.quality') : 'medium';
const AA_AT_LOAD = QUALITY[quality].aa;
const engine = new Engine(canvas, QUALITY[quality].aa, { stencil: false, antialias: QUALITY[quality].aa, powerPreference: 'high-performance' }, false);
// low: under one pixel per point. sharp: takes some sharpness away while the game runs slowly (pause menu)
const sharp = new Smooth(); let autoSharp = localStorage.getItem('cata.autosharp') !== 'off';
const applyResolution = () => { const px = Math.min(window.devicePixelRatio || 1, QUALITY[quality].px); engine.setHardwareScalingLevel(1 / Math.max(Math.min(px, 0.6), px * (autoSharp ? sharp.k : 1))); };
applyResolution();
// where two torches overlap the engine cuts the red off first and the stone turns greenish: scale the whole colour down
// instead, so firelight stays the colour of fire
{ const S = ShaderStore.ShadersStore, k = 'defaultPixelShader', cut = 'vec3 finalDiffuse=clamp(diffuseBase*diffuseColor+emissiveColor+vAmbientColor,0.0,1.0)*baseColor.rgb;';
  if (S[k]?.includes(cut)) S[k] = S[k].replace(cut, 'vec3 finalDiffuse=max(diffuseBase*diffuseColor+emissiveColor+vAmbientColor,0.0);finalDiffuse=finalDiffuse/max(1.0,max(finalDiffuse.r,max(finalDiffuse.g,finalDiffuse.b)))*baseColor.rgb;'); }
const scene = new Scene(engine);
scene.clearColor = new Color4(0.018, 0.015, 0.012, 1);
scene.fogMode = Scene.FOGMODE_EXP2;
scene.fogDensity = 0.08;
scene.fogColor = new Color3(0.018, 0.015, 0.012);
const perf = new Perf(engine, scene);   // F3: frame rate and where the time goes
scene.skipPointerMovePicking = true;
scene.autoClear = true;

const camera = new FreeCamera('cam', new Vector3(0, 2, 0), scene);
camera.inputs.clear();
camera.minZ = 0.03; camera.maxZ = 70; camera.fov = FOV;

const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
hemi.intensity = 0.1; hemi.diffuse = new Color3(0.42, 0.45, 0.6); hemi.groundColor = new Color3(0.12, 0.1, 0.09); hemi.specular = Color3.Black();

// the map you are on: a whole stretch of floors in one grid (one object, refilled for each new stretch, so everything
// holding it sees the new one), and what stands of it around you (land.js)
const level = parseMap();
const built = { M: levelMats(scene), meshes: [], torches: [], stairs: [] };
prepareLooks(scene);
const glow = new GlowLayer('glow', scene, { mainTextureRatio: 0.4, blurKernelSize: 24 });
glow.intensity = 1.1;

// the torch you carry: a light on the camera plus a stick with a flame
const torchLight = new PointLight('playerTorch', new Vector3(-0.32, 0.05, 0.3), scene);
torchLight.parent = camera;
torchLight.diffuse = new Color3(1, 0.62, 0.32); torchLight.specular = new Color3(0.35, 0.22, 0.1);
torchLight.intensity = 1.1; torchLight.range = 12.5;
// carried torches come first in every mesh's light list: small props only take 4 lights, and the wall torches
// and ambient light were made earlier, so without this your own torch skipped webs, brackets, bolts and blades
torchLight.renderPriority = 3;
const resyncLights = () => { for (const m of scene.meshes) m._resyncLightSources?.(); };

// the ledge on the mountain face: the night outside, and cold moonlight falling on the ledge and the cave mouth
const outside = buildOutside(scene);
const moonLight = new PointLight('moonlight', new Vector3(0, 0, 0), scene);
moonLight.diffuse = new Color3(0.55, 0.66, 0.95); moonLight.specular = new Color3(0.3, 0.35, 0.5); moonLight.intensity = 2.4; moonLight.range = 17;
let ledgeAt = null;
// how close to the open ledge you are (0 inside, 1 out on it): the wind, the echo and whether the sky is drawn
// (only the first floor opens onto the mountain)
const nearLedge = (x, z) => !ledgeAt || floor.depth !== 2 ? 0 : Math.max(0, Math.min(1, 1 - (Math.hypot(x - ledgeAt.x, z - ledgeAt.z) - 6) / 14));
// the graveyard by night: moonlight over everything out in the open (dimmer inside the mausoleum), a thinner
// blue-grey mist instead of the catacombs' brown murk
const NIGHT = { fog: new Color3(0.045, 0.05, 0.068), murk: new Color3(0.018, 0.015, 0.012), moon: new Color3(0.5, 0.58, 0.82), lamp: new Color3(0.42, 0.45, 0.6) };
let nightK = 0;
function nightTick(outK, dt) {
  const want = outK >= 0 && floor.surface ? 0.35 + 0.65 * outK : 0;
  nightK += (want - nightK) * Math.min(1, dt * 3);
  if (!want && nightK < 0.002) nightK = 0;
  hemi.intensity = (level.free ? 0.15 : 0.1) + 0.42 * nightK;
  Color3.LerpToRef(NIGHT.lamp, NIGHT.moon, nightK, hemi.diffuse);
  scene.fogDensity = level.free ? 0.038 - 0.014 * nightK : 0.08 - 0.042 * nightK;
  Color3.LerpToRef(NIGHT.murk, NIGHT.fog, nightK, scene.fogColor);
  scene.clearColor.set(scene.fogColor.r, scene.fogColor.g, scene.fogColor.b, 1);
}
// the ledge on the mountain, if this stretch has one: its moonlight counts as one more wall torch of that floor
let ledgeZ0 = 0;
function findLedge() {
  const cells = [];
  for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) if (isLedge(charAt(level, c, r))) cells.push(cellCenter(c, r));
  ledgeAt = cells.length ? cells.reduce((a, p) => ({ x: a.x + p.x / cells.length, z: a.z + p.z / cells.length }), { x: 0, z: 0 }) : null;
  moonLight.setEnabled(false);
  if (!ledgeAt) return;
  ledgeZ0 = Math.min(...cells.map(p => p.z)) - CELL / 2;
  ledgeAt.zone = zoneAt(level, Math.floor(ledgeAt.x / CELL), Math.floor(ledgeAt.z / CELL));
  moonLight.position.set(ledgeAt.x + 4, heightAt(level, ledgeAt.x, ledgeAt.z) + 8, ledgeAt.z + 5);
}
// moonlight stops at the cave mouth: nothing deeper inside than the passage to the ledge
const moonTorch = { light: moonLight, pos: moonLight.position, base: 2.4, seed: 0, moon: true, skip: m => m.getBoundingInfo().boundingBox.maximumWorld.z < ledgeZ0 - 4 };

// held items render after the world (own depth), so they never poke into walls
const held = new TransformNode('held', scene); held.parent = camera;
const M = built.M;
// held items get their own materials and a small light of their own, so the torch doesn't blow them out
const heldMats = {};
function heldMat(src) {
  if (!heldMats[src.name]) {
    // copy colours and share the texture (cloning a DynamicTexture gives a blank one that never becomes ready)
    const m = new StandardMaterial(src.name + '-held', scene);
    m.diffuseColor = src.diffuseColor.clone(); m.specularColor = src.specularColor.clone(); m.specularPower = src.specularPower;
    m.diffuseTexture = src.diffuseTexture || null; m.bumpTexture = src.bumpTexture || null;
    m.emissiveTexture = src.emissiveTexture || null; m.useEmissiveAsIllumination = src.useEmissiveAsIllumination;
    // faces turned from the hand light still read (a glow of its own, like embers, stays as it is)
    m.emissiveColor = src.useEmissiveAsIllumination ? src.emissiveColor.clone() : src.diffuseColor.scale(0.22);
    m.fogEnabled = false; m.maxSimultaneousLights = 2; heldMats[src.name] = m;
  }
  return heldMats[src.name];
}
const heldMeshes = [];
function heldMesh(m, mat, parent = held) { m.parent = parent; m.material = heldMat(mat); m.renderingGroupId = 1; m.isPickable = false; heldMeshes.push(m); return m; }
// what you hold is built by gear.js; add() gives each merged piece its held material
const GM = gearMats(scene);
// your own hands: gloved fists closed round what they hold, and sleeved forearms reaching back out of view
const clothS = makeSurface(scene, 'cloth', { tile: 3 });
const gloveMat = new StandardMaterial('fpGlove', scene);
gloveMat.diffuseColor = new Color3(0.4, 0.26, 0.14); gloveMat.specularColor = new Color3(0.14, 0.12, 0.1); gloveMat.specularPower = 18;
gloveMat.diffuseTexture = GM.leather.diffuseTexture; gloveMat.bumpTexture = GM.leather.bumpTexture;
gloveMat.fogEnabled = false; gloveMat.maxSimultaneousLights = 2; gloveMat.emissiveColor = new Color3(0.08, 0.05, 0.03);   // so the back of a fist isn't black
const sleeveMat = new StandardMaterial('fpSleeve', scene);
sleeveMat.diffuseColor = Color3.FromHexString(COLORS[0]).scale(0.3).add(new Color3(0.12, 0.1, 0.08)).scale(1.3); sleeveMat.specularColor = Color3.Black();
sleeveMat.diffuseTexture = clothS.diffuse; sleeveMat.bumpTexture = clothS.normal;
sleeveMat.fogEnabled = false; sleeveMat.maxSimultaneousLights = 2;
const fpLocal = { glove: gloveMat, face: heldMat(shieldFaceMat(scene, COLORS[0])) };    // first-person-only materials by key
function fpMesh(m, mat, parent) { m.parent = parent; m.material = mat; m.renderingGroupId = 1; m.isPickable = false; heldMeshes.push(m); return m; }
function gadd(m, k, p) { return fpLocal[k] ? fpMesh(m, fpLocal[k], p) : heldMesh(m, GM[k], p); }
// a flared glove cuff and a sleeve, along +y (turned to run from the wrist towards the elbow)
const gauntlet = () => lathe(scene, 'fpCuff', 0.1, t => 0.05 - 0.017 * t + 0.003 * Math.exp(-((t / 0.08) ** 2)), { tess: 14, steps: 6, round: 0.05 });
const sleeve = len => lathe(scene, 'fpForearm', len, t => 0.052 - 0.01 * t + 0.004 * Math.sin(t * Math.PI), { tess: 14, steps: 6, round: 0.05 });
// a fist on a grip (at, axis: the way the thumb end of the fist points, r: the grip's radius), the forearm running
// off towards dir (towards the camera)
function fpArm(parent, at, dir, { len = 0.5, axis = Vector3.Up(), r = 0.02, right = true, fwd = null } = {}) {
  const d = dir.normalizeToNew();
  const { wrist } = buildFist(scene, gadd, parent, { at, axis, toElbow: d, fwd, right, r });
  const q = new Quaternion(); Quaternion.FromUnitVectorsToRef(Vector3.Up(), d, q);
  const cuff = fpMesh(gauntlet(), gloveMat, parent); cuff.rotationQuaternion = q.clone(); cuff.position.copyFrom(wrist.add(d.scale(0.045)));
  const arm = fpMesh(sleeve(len), sleeveMat, parent); arm.rotationQuaternion = q.clone(); arm.position.copyFrom(wrist.add(d.scale(0.08 + len / 2)));
}
// climbing: two hands that take turns reaching up the rock
const rockHands = [-1, 1].map(s => { const n = new TransformNode('rockHand', scene); n.parent = held; fpArm(n, new Vector3(0, 0, 0), new Vector3(s * 0.12, -1, -0.35), { axis: new Vector3(-s, 0, 0), right: s > 0, r: 0.012, len: 0.55 }); n.setEnabled(false); return n; });
function poseClimb(on) {
  for (const n of rockHands) n.setEnabled(on); if (!on) return;
  // (where the wall is, seen from where you look: turn away from it and the hands leave the view)
  const c = player.climb; let d = Math.atan2(-c.nx, -c.nz) - input.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  rockHands.forEach((n, i) => {
    const s = i ? 1 : -1, u = c.way / 1.1 + i * 0.5, f = u - Math.floor(u), reach = f < 0.35 ? f / 0.35 : 1 - (f - 0.35) / 0.65, lift = f < 0.35 ? Math.sin(f / 0.35 * Math.PI) : 0;
    const a = d + s * 0.36, z = 0.6 - lift * 0.1; n.position.set(Math.sin(a) * z, -0.26 + reach * 0.3 + input.pitch * 0.45, Math.cos(a) * z); n.rotation.set(-0.15, d, 0);
  });
}
// torch in the left hand
const torchHand = new TransformNode('torchHand', scene); torchHand.parent = held; torchHand.position.set(-0.36, -0.27, 0.62); torchHand.rotation.set(-0.2, 0, 0.22);
const HAND_FLAME = buildTorch(scene, gadd, torchHand, { bottom: -0.25, head: 0.25 });
const flameEmitter = MeshBuilder.CreateBox('flameEm', { size: 0.01 }, scene); flameEmitter.parent = torchHand; flameEmitter.position.y = HAND_FLAME; flameEmitter.isVisible = false; flameEmitter.isPickable = false;
const handFlame = makeFlame(scene, flameEmitter, 0.45);
handFlame.ps.renderingGroupId = 1; handFlame.sp.renderingGroupId = 1;
let handFlameOn = true;     // our own flag: a stopped particle system still reports isStarted()
// crossbow in the right hand
// the ranged weapons hang from a pivot at the eye, which turns with free aim so the sights stay lined up
const aimPivot = new TransformNode('aimPivot', scene); aimPivot.parent = held;
const bow = new TransformNode('crossbow', scene); bow.parent = aimPivot; bow.position.set(0.2, -0.24, 0.56); bow.scaling.setAll(0.8);
buildCrossbow(scene, gadd, bow);
// the string runs from each prod tip back to the nut: a V when drawn, straight across once loosed
const BOW_TIP = XBOW.tip, BOW_NUT = XBOW.nut;
const strings = [-1, 1].map(sx => {
  const m = MeshBuilder.CreateCylinder('string', { height: 1, diameter: 0.0055, tessellation: 6 }, scene);
  m.rotation.x = Math.PI / 2; m.bakeCurrentTransformIntoVertices();      // along z, a metre long (scaled to fit)
  heldMesh(m, GM.cord, bow); m.sx = sx; return m;
});
function drawString(nz) {
  for (const m of strings) {
    const dx = -m.sx * BOW_TIP.x, dy = BOW_NUT.y - BOW_TIP.y, dz = nz - BOW_TIP.z, len = Math.hypot(dx, dy, dz);
    m.position.set(m.sx * BOW_TIP.x + dx / 2, BOW_TIP.y + dy / 2, BOW_TIP.z + dz / 2);
    m.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
    m.scaling.z = len;
  }
}
drawString(BOW_NUT.drawn);
// the loaded bolt lies in the groove with its back end on the string
const loadedBolt = buildBolt(scene, gadd, bow);
loadedBolt.rotation.x = Math.PI / 2; loadedBolt.position.set(0, XBOW.seat.y, BOW_NUT.drawn + 0.18);
const boltParts = [loadedBolt, ...loadedBolt.getChildMeshes()];
const showBolt = on => { for (const m of boltParts) m.isVisible = on; };
// a fire bolt's head burns while it sits loaded
const fireTipEm = MeshBuilder.CreateBox('fireTipEm', { size: 0.005 }, scene); fireTipEm.parent = loadedBolt; fireTipEm.position.y = 0.17; fireTipEm.isVisible = false; fireTipEm.isPickable = false;
const fireTip = makeFlame(scene, fireTipEm, 0.28); fireTip.ps.stop(); fireTip.sp.stop();
let fireTipOn = false;

// sword in the right hand
const steel = GM.steel;
const sword = new TransformNode('sword', scene); sword.parent = held; sword.scaling.setAll(0.85);
// (`sword` is whatever the right hand strikes with: one model for each hand weapon, all gripped at its origin)
const armModel = {};
for (const [k, build] of Object.entries({ sword: buildSword, axe: buildAxe, mace: buildMace, spear: buildSpear, great: buildGreatsword, dagger: buildDagger })) {
  const n = armModel[k] = new TransformNode('arm-' + k, scene); n.parent = sword; build(scene, gadd, n); n.setEnabled(false);
}
armModel.axe.rotation.y = 1.0;        // turned a little, so you see its blade
// round wooden shield on the left arm, painted in your colour on the side the others see
const shield = new TransformNode('shield', scene); shield.parent = held;
const shieldParts = buildShield(scene, gadd, shield, { R: 0.26 });
// keyframes for the swing: [progress, x, y, z, rotX, rotZ]
const SWING_KEYS = [
  [0, 0.3, -0.32, 0.55, 0.35, 0.3],
  [0.22, 0.42, -0.12, 0.5, -0.35, -0.7],    // wind back, up and to the right
  [0.5, 0.02, -0.36, 0.5, 1.0, 1.3],        // slash down and across, ending in front of the shield
  [0.7, 0.05, -0.38, 0.5, 0.95, 1.2],
  [1, 0.3, -0.32, 0.55, 0.35, 0.3],
];
// the stab: drawn back with the point forward, then driven straight out and recovered
const STAB_KEYS = [
  [0, 0.3, -0.32, 0.55, 0.35, 0.3],
  [0.32, 0.26, -0.34, 0.3, 1.3, 0.08],      // pulled back, point to the front
  [0.52, 0.16, -0.3, 0.95, 1.3, -0.12],     // thrust (tipped up a little, so the blade shows past the hilt)
  [0.68, 0.16, -0.3, 0.9, 1.3, -0.12],
  [1, 0.3, -0.32, 0.55, 0.35, 0.3],
];
// axe and mace: up over the shoulder, then down hard; the greatsword: a great flat sweep; the spear: levelled, and driven
// straight out; the dagger: small and quick; bare hands: a punch
const CHOP_KEYS = [[0, 0.3, -0.32, 0.55, 0.3, 0.25], [0.32, 0.36, -0.03, 0.42, -0.6, -0.3], [0.52, 0.1, -0.34, 0.62, 1.2, 0.7], [0.68, 0.1, -0.38, 0.6, 1.28, 0.75], [1, 0.3, -0.32, 0.55, 0.3, 0.25]];
const GREAT_KEYS = [[0, 0.2, -0.36, 0.52, 0.45, 0.4], [0.34, 0.42, -0.14, 0.44, -0.2, -1.0], [0.54, -0.06, -0.32, 0.58, 1.1, 1.5], [0.7, -0.14, -0.36, 0.54, 1.05, 1.65], [1, 0.2, -0.36, 0.52, 0.45, 0.4]];
const SPEAR_KEYS = [[0, 0.24, -0.3, 0.4, 1.36, -0.08], [0.3, 0.27, -0.3, 0.16, 1.4, -0.05], [0.48, 0.13, -0.22, 0.86, 1.44, -0.1], [0.62, 0.13, -0.22, 0.82, 1.44, -0.1], [1, 0.24, -0.3, 0.4, 1.36, -0.08]];
const PUNCH_KEYS = [[0, 0.22, -0.2, 0.52, 0, 1.3], [0.25, 0.27, -0.23, 0.36, 0, 1.2], [0.47, 0.05, -0.13, 0.82, 0, 1.5], [0.6, 0.06, -0.14, 0.78, 0, 1.5], [1, 0.22, -0.2, 0.52, 0, 1.3]];
const KEYS = { sword: { slash: SWING_KEYS, stab: STAB_KEYS }, dagger: { slash: SWING_KEYS, stab: STAB_KEYS }, axe: { slash: CHOP_KEYS }, mace: { slash: CHOP_KEYS }, great: { slash: GREAT_KEYS }, spear: { stab: SPEAR_KEYS }, fist: { stab: PUNCH_KEYS } };
function swingPose(s, keys = SWING_KEYS) {
  let i = 0; while (i < keys.length - 2 && s > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1];
  let k = Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0])));
  k = k * k * (3 - 2 * k);
  return a.map((v, j) => v + (b[j] - v) * k);
}

// the hands on it: each fist rides on the grip; the forearm runs from its wrist back to a fixed elbow, so it follows every
// swing. Each fist is shaped for the way the forearm leaves the grip at rest.
const ELBOW = { R: new Vector3(0.36, -0.78, 0.12), L: new Vector3(-0.42, -0.8, 0.14) };
const SW_REST = SWING_KEYS[0];
function restFist(rest, at, right, r = 0.0172) {
  const M = Matrix.RotationYawPitchRoll(0, rest[4], rest[5]), hand = Vector3.TransformNormal(new Vector3(0, at * 0.85, 0), M).addInPlaceFromFloats(rest[1], rest[2], rest[3]);
  return buildFist(scene, gadd, sword, { at: new Vector3(0, at, 0), axis: Vector3.Up(), right, r, toElbow: Vector3.TransformNormal(ELBOW[right ? 'R' : 'L'].subtract(hand), M.transpose()) });
}
const fists = { up: restFist(SW_REST, 0, true), spear: restFist(SPEAR_KEYS[0], 0, true), fist: restFist(PUNCH_KEYS[0], 0, true, 0.008), great: restFist(GREAT_KEYS[0], 0, true),
  spearL: restFist(SPEAR_KEYS[0], SPEAR_LEFT, false), greatL: restFist(GREAT_KEYS[0], GREAT_LEFT, false) };
for (const f of Object.values(fists)) f.hand.setEnabled(false);
const armOf = () => { const cuff = fpMesh(gauntlet(), gloveMat, held), arm = fpMesh(sleeve(1), sleeveMat, held); cuff.rotationQuaternion = new Quaternion(); arm.rotationQuaternion = new Quaternion(); return { cuff, arm }; };
// your sleeves and cuffs show the armour you wear on the body
const armSkins = {}; let armSkin = '';
function dressArms() {
  const look = ARMOUR[player?.worn?.body]?.look || ''; if (look === armSkin) return; armSkin = look;
  const skin = k => armSkins[k] ||= k === 'mail' || k === 'ember' ? heldMat(armourMats(scene)[k]) : GM[k] && heldMat(GM[k]);
  const arm = look === 'mail' ? skin('mail') : look === 'ember' ? skin('ember') : look === 'leather' ? skin('dleather') : look === 'plate' ? skin('steel') : sleeveMat, cuff = arm === sleeveMat ? gloveMat : arm;
  for (const m of heldMeshes) if (m.name === 'fpForearm') m.material = arm; else if (m.name === 'fpCuff') m.material = cuff;
}
const swordArms = { R: armOf(), L: armOf() };
const tmpV = new Vector3(), tmpM = new Matrix(), tmpQ = new Quaternion(), wristV = new Vector3();
let armShown = null;
// puts the right model and hands in view (null: none)
function showArm(w) {
  if (w === armShown) return; armShown = w;
  for (const k in armModel) armModel[k].setEnabled(k === w);
  const right = !w ? '' : fists[w] ? w : 'up', left = w + 'L';
  for (const k in fists) fists[k].hand.setEnabled(k === right || k === left);
  for (const k of 'RL') for (const m of Object.values(swordArms[k])) m.setEnabled(!!w && (k === 'R' || !!fists[left]));
}
function poseSwordArm() {
  // the wrists where the weapon's pose puts them
  Quaternion.RotationYawPitchRollToRef(sword.rotation.y, sword.rotation.x, sword.rotation.z, tmpQ);
  Matrix.ComposeToRef(sword.scaling, tmpQ, sword.position, tmpM);
  for (const [k, f] of [['R', fists[armShown] || fists.up], ['L', fists[armShown + 'L']]]) {
    if (!f) continue;
    const { cuff, arm } = swordArms[k];
    Vector3.TransformCoordinatesToRef(f.wrist, tmpM, wristV);
    ELBOW[k].subtractToRef(wristV, tmpV);
    const len = tmpV.length(); tmpV.scaleInPlace(1 / len);
    Quaternion.FromUnitVectorsToRef(Vector3.Up(), tmpV, arm.rotationQuaternion);
    cuff.rotationQuaternion.copyFrom(arm.rotationQuaternion);
    const c = 0.045 * 0.85;
    cuff.position.set(wristV.x + tmpV.x * c, wristV.y + tmpV.y * c, wristV.z + tmpV.z * c);
    cuff.scaling.setAll(0.85);
    const a = 0.07, b = len + 0.15;                      // forearm from inside the cuff to beyond the elbow
    arm.scaling.set(0.85, b - a, 0.85);
    arm.position.set(wristV.x + tmpV.x * (a + b) / 2, wristV.y + tmpV.y * (a + b) / 2, wristV.z + tmpV.z * (a + b) / 2);
  }
}
fpArm(shield, SHIELD_GRIP.add(new Vector3(0.012, 0, 0)), new Vector3(-0.25, -0.35, -0.9), { axis: new Vector3(1, 0, 0), right: false, r: 0.0135 }); // on the grip behind the boss
// the torch gripped with the shield's handle in the same fist, rising past the shield's upper left rim (the flame
// moves over to it while the sword is out)
const shTorch = new TransformNode('shTorch', scene); shTorch.parent = shield; shTorch.position.set(0.04, -0.01, -0.062); shTorch.rotation.set(-0.25, 0, -0.22);
const SHIELD_FLAME = buildTorch(scene, gadd, shTorch, { bottom: -0.06, head: 0.45 });
fpArm(bow, XBOW.grip, new Vector3(0.2, -0.45, -0.85), { axis: XBOW.gripAxis, r: 0.021 });              // crossbow grip
// crossbow reload (seconds after the shot): the bow turns to show its top, the left hand hooks the string back to
// the catch, fetches a new bolt and lays it in the groove, then goes back to the torch
const XR = { present: [0, 0.3], reach: [0.15, 0.55], draw: [0.55, 1.25], fetch: [1.25, 1.6], lay: [1.6, 2.05], away: [2.05, 2.4], back: [2.15, 2.5] };
const xbHand = new TransformNode('xbHand', scene); xbHand.parent = bow;
fpArm(xbHand, Vector3.Zero(), new Vector3(-0.5, -0.65, -0.35), { axis: new Vector3(0.3, 0.2, 1), right: false, r: 0.006 });
xbHand.setEnabled(false);
const XB_OUT = new Vector3(-0.42, -0.3, -0.2), XB_PICK = new Vector3(-0.26, 0.02, -0.12), XB_CARRY = new Vector3(0, -0.035, 0.07);   // hand → bolt
function poseBowReload(unzoom) {
  const on = player.weapon === 'bow' && player.reload > 0 && !player.dead;
  const e = on ? BOLT.reload - player.reload : 99;
  const k = r => smooth(r[0], r[1], e);
  // the bow turns towards you a little
  const p = on ? k(XR.present) * (1 - k(XR.back)) : 0;
  // in towards the middle and a little forward, tipped just enough to see along the groove (more turns the stock's end at you)
  bow.rotation.x += 0.1 * p; bow.rotation.z = 0.1 * p; bow.rotation.y = -0.16 * p;     // (x already holds the recoil)
  bow.position.x -= 0.08 * p * unzoom; bow.position.y -= 0.01 * p * unzoom; bow.position.z += 0.05 * p * unzoom;
  // the string: snapped straight at the shot, drawn back by the hand
  const nz = on ? BOW_TIP.z + (BOW_NUT.drawn - BOW_TIP.z) * k(XR.draw) : BOW_NUT.drawn;
  drawString(nz);
  // the hand
  const hookAt = new Vector3(0, 0.055, nz - 0.02), seat = new Vector3(0, 0.042, BOW_NUT.drawn + 0.18);
  const handSeat = seat.subtract(XB_CARRY);
  let hand = null;
  if (on && e >= XR.reach[0] && e < XR.away[1]) {
    if (e < XR.reach[1]) hand = Vector3.Lerp(XB_OUT, new Vector3(0, 0.055, BOW_TIP.z - 0.02), k(XR.reach));
    else if (e < XR.draw[1]) hand = hookAt;
    else if (e < XR.fetch[1]) hand = Vector3.Lerp(hookAt, XB_PICK, k(XR.fetch));
    else if (e < XR.lay[1]) { const t = k(XR.lay); hand = Vector3.Lerp(XB_PICK, handSeat, t); hand.y += Math.sin(t * Math.PI) * 0.05; }
    else hand = Vector3.Lerp(handSeat, XB_OUT, k(XR.away));
  }
  xbHand.setEnabled(!!hand && !view3);
  if (hand) { xbHand.position.copyFrom(hand); xbHand.rotation.set(0, 0, 0); }
  // the new bolt: in the hand from the fetch, laid in the groove
  showBolt(!on || e >= XR.fetch[1]);
  if (on && e >= XR.fetch[1] && e < XR.lay[1] && hand) { loadedBolt.position.copyFrom(hand.add(XB_CARRY)); loadedBolt.rotation.set(Math.PI / 2 - 0.25 * (1 - k(XR.lay)), 0.4 * (1 - k(XR.lay)), 0); }
  else { loadedBolt.position.copyFrom(seat); loadedBolt.rotation.set(Math.PI / 2, 0, 0); }
  // the torch hand drops out of the way meanwhile
  if (on) reloadDip = Math.max(reloadDip, smooth(0, 0.25, e) * (1 - smooth(XR.away[0], XR.back[1], e)));
}
fpArm(torchHand, new Vector3(0, -0.02, 0), new Vector3(-0.2, -0.55, -0.8), { right: false, r: 0.019 }); // torch hand

// how far the torch hand drops out of the way (0..1), and how far something has come between two moments
let reloadDip = 0;
const smooth = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
// longbow in the left hand, the right on the string: after a shot it goes back for an arrow, lays it on and draws
const longbow = new TransformNode('longbow', scene); longbow.parent = aimPivot; longbow.scaling.setAll(0.8);
buildLongbow(scene, gadd, longbow);
const lbStrings = [-1, 1].map(s => { const m = MeshBuilder.CreateCylinder('lbString', { height: 1, diameter: 0.004, tessellation: 5 }, scene); m.position.y = 0.5; m.bakeCurrentTransformIntoVertices(); heldMesh(m, GM.cord, longbow); m.sy = s; m.rotationQuaternion = new Quaternion(); return m; });
const lbArrow = buildBolt(scene, gadd, longbow, { len: LBOW.arrow }); lbArrow.rotation.x = Math.PI / 2;
fpArm(longbow, new Vector3(0, 0, 0), new Vector3(-0.3, -0.42, -0.85), { axis: Vector3.Up(), right: false, r: 0.02 });
const lbHand = new TransformNode('lbHand', scene); lbHand.parent = longbow;
fpArm(lbHand, Vector3.Zero(), new Vector3(0.5, -0.45, -0.74), { axis: Vector3.Up(), r: 0.006 });
function poseLongbow(ak, unzoom) {
  const on = player.weapon === 'longbow'; longbow.setEnabled(on); if (!on) return;
  const T = SHOTS.longbow.reload, e = player.reload > 0 ? T - player.reload : 99;
  longbow.position.set((-0.1 + 0.1 * ak) * unzoom, (-0.17 + 0.09 * ak) * unzoom, 0.78 * unzoom);
  longbow.rotation.set(-player.recoil * 0.05, 0, -0.42 + 0.27 * ak);
  const pull = 0.35 + 0.65 * ak, back = smooth(0.62, 1.05, e) * pull, z = LBOW.rest + (LBOW.drawn - LBOW.rest) * (e > T ? pull : back);
  for (const m of lbStrings) { const dy = m.sy * LBOW.tip.y, dz = LBOW.tip.z - z, len = Math.hypot(dy, dz); m.position.set(0, 0, z); Quaternion.FromUnitVectorsToRef(Vector3.Up(), new Vector3(0, dy / len, dz / len), m.rotationQuaternion); m.scaling.y = len; }
  // the hand: off to the quiver at the right, and back with an arrow
  const away = e > T ? 0 : smooth(0.05, 0.28, e) * (1 - smooth(0.34, 0.6, e)), nocked = e > 0.3;
  lbHand.position.set(0.012 + 0.3 * away, -0.3 * away, z - 0.012 - 0.1 * away);
  lbArrow.setEnabled(nocked && (!exped() || player.pack.has('bolt') || player.pack.has('fire')));
  lbArrow.position.set(LBOW.seat.x + 0.3 * away, LBOW.seat.y * (1 - away) - 0.3 * away, z + LBOW.arrow / 2 - 0.1 * away);
}

torchLight.excludedMeshes = heldMeshes;
const land = new Land(scene, level, built, heldMeshes, {
  extra: z => ledgeAt?.zone === z ? [moonTorch] : [],
  ready: z => { for (const l of loot) if (l.zone === z) lootModel(l, true); },
  gone: z => { if (ledgeAt?.zone === z) moonLight.setEnabled(false); for (const l of loot) if (l.zone === z) lootModel(l, false); },
});
const fires = new Fires(scene, land, built); let doorsMoving = [];
const heldLight = new PointLight('heldLight', new Vector3(-0.15, 0.08, 0.45), scene);
heldLight.parent = camera; heldLight.diffuse = new Color3(1, 0.6, 0.3); heldLight.specular = new Color3(0.5, 0.35, 0.2);
heldLight.intensity = 1.1; heldLight.range = 1.8; heldLight.includedOnlyMeshes = heldMeshes;

// ------------------------------------------------------------------ mirrors
// Old mirrors on the walls of open rooms. Each reflects the room, the dead, your partners and you:
// your own body is drawn only into mirror reflections (its layer is hidden from the main camera).
const MAIN_LAYER = 0x0FFFFFFF, SELF_LAYER = 0x10000000;
camera.layerMask = MAIN_LAYER;
const MIRRORS = [
  { c: 2, r: 1, wall: 'n', w: 1.0, h: 1.6 },     // the room where you start
  { c: 12, r: 10, wall: 'e', w: 1.0, h: 1.6 },   // the room with the skeleton in the middle
  { c: 16, r: 17, wall: 'e', w: 1.5, h: 1.9 },   // a great mirror in the crypt
];
const frameMat = new StandardMaterial('mirrorFrame', scene);
frameMat.diffuseColor = new Color3(0.36, 0.26, 0.11); frameMat.specularColor = new Color3(0.45, 0.35, 0.18); frameMat.maxSimultaneousLights = 10;
const dullMat = new StandardMaterial('mirrorDull', scene);
dullMat.diffuseColor = new Color3(0.05, 0.06, 0.07); dullMat.specularColor = new Color3(0.6, 0.6, 0.6); dullMat.specularPower = 90;
const mirrors = MIRRORS.map((m, i) => {
  const cc = cellCenter(m.c, m.r), fh = heightAt(level, cc.x, cc.z);
  const n = { n: [0, 1], s: [0, -1], e: [-1, 0], w: [1, 0] }[m.wall];         // points from the wall into the room
  const normal = new Vector3(n[0], 0, n[1]);
  const face = new Vector3(cc.x - n[0] * CELL / 2, 0, cc.z - n[1] * CELL / 2);   // the wall's surface
  const pos = face.add(normal.scale(0.04)); pos.y = fh + 0.45 + m.h / 2;
  const holder = new TransformNode('mirror' + i, scene);
  holder.position.copyFrom(pos); holder.rotation.y = Math.atan2(-n[0], -n[1]);
  const glass = MeshBuilder.CreatePlane('mirrorGlass' + i, { width: m.w, height: m.h }, scene);
  glass.parent = holder; glass.isPickable = false;
  const dull = MeshBuilder.CreatePlane('mirrorDull' + i, { width: m.w, height: m.h }, scene);
  dull.parent = holder; dull.material = dullMat; dull.isPickable = false;
  const tex = new MirrorTexture('mirrorTex' + i, TOUCH ? 256 : 512, scene, true);
  tex.mirrorPlane = Plane.FromPositionAndNormal(pos, normal.scale(-1));
  tex.level = 1.0;
  // (invisible ones too: flames hang on them)
  // what it reflects: kept as a list (see mirrorScan). Asking every mesh on the map again each frame cost more than drawing them.
  const near = 14;
  const inReach = mesh => {
    if (mesh.renderingGroupId !== 0 || mesh.name.startsWith('mirror')) return false;
    const bs = mesh.getBoundingInfo().boundingSphere;
    return Vector3.Distance(bs.centerWorld, pos) - bs.radiusWorld < near;
  };
  tex.renderList = [];
  // while the reflection renders, show your own body too
  // (and let your torch light the reflection a little more, or your own figure is lost in the dark)
  let keep = 1;
  tex.onBeforeRenderObservable.add(() => { camera.layerMask = MAIN_LAYER | SELF_LAYER; keep = torchLight.intensity; torchLight.intensity = keep * 1.5; });
  tex.onAfterRenderObservable.add(() => { camera.layerMask = MAIN_LAYER; torchLight.intensity = keep; });
  const gm = new StandardMaterial('mirrorMat' + i, scene);
  gm.diffuseColor = new Color3(0.03, 0.03, 0.03); gm.specularColor = new Color3(0.3, 0.3, 0.3); gm.reflectionTexture = tex;
  glass.material = gm;
  // a heavy gilt frame with a skull on top
  const bar = (w, h, x, y) => { const b = MeshBuilder.CreateBox('mirrorFrameBar', { width: w, height: h, depth: 0.07 }, scene); b.parent = holder; b.position.set(x, y, 0.02); b.material = frameMat; b.isPickable = false; return b; };
  const t = 0.09;
  bar(m.w + 2 * t, t, 0, m.h / 2 + t / 2); bar(m.w + 2 * t, t, 0, -m.h / 2 - t / 2);
  bar(t, m.h, -m.w / 2 - t / 2, 0); bar(t, m.h, m.w / 2 + t / 2, 0);
  bar(m.w * 0.5, t * 0.9, 0, m.h / 2 + t * 1.35);
  const skull = MeshBuilder.CreateSphere('mirrorSkull', { diameter: 0.16, segments: 8 }, scene);
  skull.parent = holder; skull.position.set(0, m.h / 2 + t * 2.4, 0); skull.material = M.bone; skull.isPickable = false;
  for (const sx of [-1, 1]) {
    const eye = MeshBuilder.CreateSphere('mirrorSkullEye', { diameter: 0.04, segments: 4 }, scene);
    eye.parent = skull; eye.position.set(sx * 0.032, 0.0, -0.068); eye.material = M.dark; eye.isPickable = false;
  }
  return { pos, home: pos.clone(), normal, face: n, tall: m.h, half: m.w / 2, glass, dull, tex, holder, inReach, on: null, at: 0, next: [] };
});
// the mirrors hang in the old catacombs, wherever in the stretch that floor lies
function hangMirrors() {
  const p = land.world.parts.find(q => q.depth === 2), own = land.world.mirrors; mirrorZone = p ? p.zone : 0;
  if (p) mirrors.forEach((m, i) => {
    const q = own?.[i], n = q ? [q.nx, q.nz] : m.face; m.normal.set(n[0], 0, n[1]); m.holder.rotation.y = Math.atan2(-n[0], -n[1]);
    if (q) m.pos.set(q.x, q.h + 0.45 + m.tall / 2, q.z); else m.pos.set(m.home.x + p.oc * CELL, m.home.y + p.lift, m.home.z + p.or * CELL);
    m.holder.position.copyFrom(m.pos); m.tex.mirrorPlane = Plane.FromPositionAndNormal(m.pos, m.normal.scale(-1));
  });
}
// only a mirror you are near and in front of renders its reflection; the rest show dull glass
let mirrorZone = 0;
function updateMirrors() {
  const mirrorsOn = mirrorZone && land.has(mirrorZone);
  for (const m of mirrors) {
    if (!mirrorsOn) { if (m.on !== false || m.holder.isEnabled()) { m.on = false; m.holder.setEnabled(false); } continue; }
    if (!m.holder.isEnabled()) { m.holder.setEnabled(true); m.on = null; }
    const dx = player.x - m.pos.x, dz = player.z - m.pos.z;
    const on = Math.hypot(dx, dz) < 16 && dx * m.normal.x + dz * m.normal.z > 0.15 && mirrorSeen(m);
    if (on !== m.on) { m.on = on; m.glass.setEnabled(on); m.dull.setEnabled(!on); m.at = 0; m.next = []; }
    if (on) mirrorScan(m);
  }
}
// is a working mirror on the screen? (only then does your own body need to be there)
const mirrorInView = () => mirrors.some(m => m.on && m.glass.isInFrustum(scene.frustumPlanes));
// is any part of the glass in sight, or is there a wall in between?
function mirrorSeen(m) {
  const x = m.pos.x + m.normal.x * 0.3, z = m.pos.z + m.normal.z * 0.3, sx = m.normal.z * m.half, sz = -m.normal.x * m.half;
  for (const k of [0, -1, 1]) if (openLine(camera.position.x, camera.position.z, x + sx * k, z + sz * k)) return true;
  return false;
}
// go through the map's meshes a few at a time and note what the mirror can show: a fresh list about three times a second
const SCAN = 150;
function mirrorScan(m) {
  const all = scene.meshes, end = Math.min(all.length, m.at + (m.tex.renderList.length ? SCAN : SCAN * 5));   // the first list: at once, almost
  for (; m.at < end; m.at++) if (m.inReach(all[m.at])) m.next.push(all[m.at]);
  if (m.at >= all.length) { m.tex.renderList = [...new Set([...m.next, ...(selfAv?.root.getChildMeshes() || [])])].filter(q => !q.isDisposed()); m.next = []; m.at = 0; }
}

// ------------------------------------------------------------------ what stands behind a wall isn't drawn
// The engine draws everything in front of the camera, walls or not. The dead and the partners are 30-80 meshes each, so those
// with solid wall between them and the camera go to the layer only mirrors draw. They live on as before: they move, make
// noise and can be hit. (In the open graveyard you see over the walls, so there everybody is drawn.)
const HIDDEN_LAYER = SELF_LAYER;
function openLine(x0, z0, x1, z1) {              // like lineOfSight, but you can see past a pillar
  const dx = x1 - x0, dz = z1 - z0, n = Math.ceil(Math.hypot(dx, dz) / 0.25);
  for (let i = 1; i < n; i++) if (wallAt(level, x0 + dx * i / n, z0 + dz * i / n)) return false;
  return true;
}
function inSight(x, z, wide) {
  const ex = camera.position.x, ez = camera.position.z, dx = x - ex, dz = z - ez, d = Math.hypot(dx, dz);
  if (d < 4 || openLine(ex, ez, x, z)) return true;
  const sx = -dz / d * wide, sz = dx / d * wide;                  // and both its sides: an arm or a wing round the corner
  return openLine(ex, ez, x + sx, z + sz) || openLine(ex, ez, x - sx, z - sz) || openLine(ex, ez, x + sx / 2, z + sz / 2) || openLine(ex, ez, x - sx / 2, z - sz / 2);
}
function hideBehindWalls() {
  const open = !!floor.surface;
  for (const sk of skeletons) {
    if (!sk.root.isEnabled()) continue;
    const see = open || inSight(sk.x, sk.z, (sk.body.dead ? 2.2 : 1.1) * Math.max(1, sk.st.scale || 1));   // a fallen body lies wide
    if (see !== (sk.inView ?? true)) { sk.inView = see; for (const m of sk.root.getChildMeshes()) m.layerMask = see ? MAIN_LAYER : HIDDEN_LAYER; }
  }
  for (const rp of remotes.values()) if (rp.avatar?.cur) {
    const see = open || inSight(rp.avatar.cur.x, rp.avatar.cur.z, 1.1);
    if (see !== (rp.avatar.inView ?? true)) { rp.avatar.inView = see; rp.avatar.setLayer(see ? MAIN_LAYER : HIDDEN_LAYER); }
  }
}
let selfAv = null;
// every body (the dead, partners, you) is drawn at 85% of its modelled size, so the halls feel roomier;
// your eye height and the third-person camera follow it
const modelK = 0.85;
// the players' model is drawn a touch smaller again so that its eyes are exactly where your first-person eye is;
// these are its eye's height and how far it sits ahead of the body's middle (model units), measured from the model
const AV_FIT = 0.905, BODY = modelK * AV_FIT;
// (lean: how far the head dips at a full peek, in metres, standing and crouched; it grows with the square of the peek)
const EYES = { m: { stand: 1.787, crouch: 1.344, fwd: 0.146, cfwd: 0.37, lean: [0.28, 0.22] }, f: { stand: 1.71, crouch: 1.27, fwd: 0.138, cfwd: 0.347, lean: [0.28, 0.22] }, d: { stand: 1.438, crouch: 1.1, fwd: 0.13, cfwd: 0.365, lean: [0.24, 0.18] } };
const myEyes = () => EYES[myLook] || EYES.m;
function applyModelScale() {
  for (const sk of skeletons || []) sk.root.scaling.setAll((sk.st.scale || 1) * modelK);
}
// first or third person (V, or the VIEW button on the phone); remembered on each device
let view3 = localStorage.getItem('cata.view2') !== '1';      // (from behind, unless you chose otherwise)
function setView(v) {
  view3 = !!v; localStorage.setItem('cata.view2', view3 ? '3' : '1'); input.anyRun = view3; if (player && !view3) player.lock = null;
  selfAv?.setLayer(view3 ? MAIN_LAYER : SELF_LAYER);
  // the torch light leaves the camera and follows your body
  torchLight.parent = view3 ? null : camera;
  if (!view3) torchLight.position.set(-0.32, 0.05, 0.3);
  input.free.x = input.free.y = 0;
  camDist = TP.dist;
  if (player) player.face = input.yaw;
  selfFill.intensity = view3 ? 0.7 : 0;
  $('tView').textContent = view3 ? '1ST' : '3RD'; $('view3Box').checked = view3;
  document.body.classList.toggle('view3', view3);
}
let camDist = TP.dist; const camAt = new Vector3(0, -999, 0); let lockK = 0;
// in third person your back is turned to your own torch: a soft light from the camera lights only your body
const selfFill = new PointLight('selfFill', new Vector3(0.4, 0.5, 0), scene);
selfFill.parent = camera; selfFill.diffuse = new Color3(0.85, 0.7, 0.55); selfFill.specular = new Color3(0.15, 0.12, 0.1);
selfFill.intensity = 0.7; selfFill.range = 7; selfFill.renderPriority = 2; selfFill.includedOnlyMeshes = [];   // dimmed to 0 in first person, never disabled, so it keeps its place in the light lists
const worldPick = m => !!m.metadata && m.metadata.pick === 'world' && m.isEnabled();
// what a shot or a blade can meet: walls, the undead's zones, and (in a deathmatch) other players' zones
const shotPred = m => !!m.metadata && (m.metadata.pick === 'world' || m.metadata.pick === 'zone' || m.metadata.pick === 'player') && m.isEnabled();
// how far the camera can back away from p along d before a wall, floor or ceiling
function camRoom(p, d, len) {
  const hit = scene.pickWithRay(new Ray(p, d, len + 0.25), worldPick);
  return hit?.hit ? Math.max(0, hit.distance - 0.25) : len;
}
const groundAt = (x, z) => treadAt(level, x, z, heightAt(level, x, z));    // avatars plant their feet on steps and slopes
function makeSelf() {
  const code = wornCode(player?.worn);
  if (selfAv && selfAv.id === myId && selfAv.look === myLook && selfAv.wornCode === code) return;
  selfAv?.dispose();
  selfAv = createAvatar(scene, M, myId, '', $('hud'), { self: true, look: myLook, ground: groundAt, worn: player?.worn });
  selfAv.wornCode = code; dressArms();
  selfAv.setLayer(view3 ? MAIN_LAYER : SELF_LAYER);
  selfAv.setHittable(false);
  selfFill.includedOnlyMeshes = selfAv.meshes.slice();
  for (const m of selfAv.meshes) m._resyncLightSources?.();     // put it ahead of the wall torches in each list
  sleeveMat.diffuseColor = Color3.FromHexString(COLORS[myId % COLORS.length]).scale(0.3).add(new Color3(0.12, 0.1, 0.08)).scale(1.3);
  shieldParts.face.material = heldMat(shieldFaceMat(scene, COLORS[myId % COLORS.length]));
}

// template for bolts that stick in walls
const boltTpl = MeshBuilder.CreateCylinder('bolt', { height: 0.36, diameter: 0.014, tessellation: 5 }, scene);
boltTpl.material = GM.wood; boltTpl.isPickable = false; boltTpl.setEnabled(false);
boltTpl.rotation.x = Math.PI / 2; boltTpl.bakeCurrentTransformIntoVertices();
const stuck = [];

// ------------------------------------------------------------------ flaming bolts
// a fire bolt flies where you can see it, lighting the walls as it passes, and burns where it lands for a while.
// A few are kept ready, each with its own light. An unused one lights nothing at all (it must not take one of the
// few light slots small props have); when one is lit, the meshes near its path put it near the front of their list.
const fireNone = MeshBuilder.CreateBox('fireNone', { size: 0.01 }, scene); fireNone.isVisible = false; fireNone.isPickable = false; fireNone.setEnabled(false);
const FIRE = { speed: 28, burn: 12, burnFlesh: 5.5, fade: 2.5, light: 2.6, range: 11 };
const fireBolts = [0, 1, 2].map(i => {
  const node = new TransformNode('fbolt' + i, scene);
  const mesh = boltTpl.clone('fboltMesh' + i); mesh.parent = node; mesh.position.z = -0.12; mesh.setEnabled(false);
  const emit = MeshBuilder.CreateBox('fboltEm' + i, { size: 0.01 }, scene); emit.parent = node; emit.isVisible = false; emit.isPickable = false;
  const flame = makeFlame(scene, emit, 0.55); flame.ps.stop(); flame.sp.stop();
  const light = new PointLight('fboltL' + i, Vector3.Zero(), scene);
  light.parent = node; light.diffuse = new Color3(1, 0.58, 0.25); light.specular = new Color3(0.4, 0.25, 0.1);
  light.intensity = 0; light.range = FIRE.range; light.renderPriority = 2; light.includedOnlyMeshes = [fireNone];
  return { node, mesh, flame, light, state: 'idle', t: 0, used: 0, seed: i * 2.3 };
});
let fireUse = 0;
function launchFire(from, to, end, onArrive = null, hitMesh = null) {
  const it = fireBolts.find(f => f.state === 'idle') || fireBolts.reduce((a, b) => (a.used < b.used ? a : b));
  const dir = to.subtract(from); const len = dir.length(); dir.scaleInPlace(1 / Math.max(len, 1e-3));
  Object.assign(it, { state: 'fly', t: 0, dur: len / FIRE.speed, from: from.clone(), to: to.clone(), dir, end, onArrive, hitMesh, follow: null, used: ++fireUse });
  it.node.position.copyFrom(from); it.node.lookAt(to);
  it.mesh.setEnabled(true); it.flame.ps.start(); it.flame.sp.start();
  // light up: everything within reach of the path re-sorts its lights so this one counts
  it.light.includedOnlyMeshes = [];
  const r = FIRE.range;
  for (const m of scene.meshes) {
    const bs = m.getBoundingInfo?.().boundingSphere; if (!bs) continue;
    const c = bs.centerWorld, t = Math.max(0, Math.min(len, Vector3.Dot(c.subtract(from), dir)));
    if (Vector3.Distance(c, from.add(dir.scale(t))) - bs.radiusWorld < r) m._resyncLightSources?.();
  }
}
function putOut(it) {
  if (it.state !== 'idle') it.light.includedOnlyMeshes = [fireNone];
  it.state = 'idle'; it.mesh.setEnabled(false); it.flame.ps.stop(); it.flame.sp.stop(); it.light.intensity = 0; it.follow = null;
}
function fireTick(dt) {
  for (const it of fireBolts) {
    if (it.state === 'idle') continue;
    it.t += dt;
    const fl = 0.85 + 0.1 * Math.sin(time * 13 + it.seed) + 0.05 * Math.sin(time * 29 + it.seed * 2);
    if (it.state === 'fly') {
      const k = Math.min(1, it.t / Math.max(it.dur, 1e-3));
      Vector3.LerpToRef(it.from, it.to, k, it.node.position);
      it.light.intensity = FIRE.light * fl;
      if (k < 1) continue;
      // landed
      it.onArrive?.();
      if (it.end === 'none') { putOut(it); continue; }
      it.state = 'rest'; it.t = 0; it.mesh.setEnabled(false);      // a wall gets an ordinary stuck bolt; the flame sits on it
      it.node.position.copyFrom(it.to.subtract(it.dir.scale(0.08)));
      it.restFor = it.end === 'flesh' ? FIRE.burnFlesh : FIRE.burn;
      // in the dead: keep burning on the body part it hit as they move
      if (it.end === 'flesh' && it.hitMesh && !it.hitMesh.isDisposed()) {
        const inv = it.hitMesh.computeWorldMatrix(true).clone().invert();
        it.follow = { mesh: it.hitMesh, at: Vector3.TransformCoordinates(it.node.position, inv) };
      }
    } else {
      if (it.follow) {
        const m = it.follow.mesh;
        if (m.isDisposed() || !m.isEnabled()) it.follow = null;
        else Vector3.TransformCoordinatesToRef(it.follow.at, m.getWorldMatrix(), it.node.position);
      }
      const left = it.restFor - it.t;
      it.light.intensity = FIRE.light * fl * Math.min(1, left / FIRE.fade);
      if (left < 0.6 && it.flame.ps.isStarted()) { it.flame.ps.stop(); it.flame.sp.stop(); }
      if (left <= 0) putOut(it);
    }
  }
}
// where a bolt leaves the crossbow (a little ahead of and below where you look from)
const boltStart = (origin, dir) => origin.add(dir.scale(0.55)).addInPlace(new Vector3(0, -0.12, 0));

// chips of bone and stone
const chipTex = makeSprite(scene, 'chip', [255, 255, 255], 1.2);
const emberTex = makeSprite(scene, 'ember', [255, 190, 110], 2.2);
function chips(color, count, fire = false) {
  const ps = new ParticleSystem('chips', 80, scene);
  ps.particleTexture = chipTex; ps.emitter = new Vector3();
  ps.color1 = color; ps.color2 = color.scale(0.8); ps.colorDead = new Color4(0, 0, 0, 0);
  ps.minSize = 0.015; ps.maxSize = 0.045; ps.minLifeTime = 0.3; ps.maxLifeTime = 0.8;
  ps.manualEmitCount = 0; ps.emitRate = 0; ps.gravity = new Vector3(0, -9, 0);
  ps.direction1 = new Vector3(-1, 0.5, -1); ps.direction2 = new Vector3(1, 2, 1); ps.minEmitPower = 1; ps.maxEmitPower = 3;
  if (fire) { ps.particleTexture = emberTex; ps.blendMode = ParticleSystem.BLENDMODE_ADD; ps.minSize = 0.05; ps.maxSize = 0.16; ps.minLifeTime = 0.2; ps.maxLifeTime = 0.55; ps.gravity = new Vector3(0, 1.2, 0); ps.maxEmitPower = 1.6; ps.colorDead = new Color4(0.5, 0.06, 0, 0); }
  ps.start();
  return (pos, n = count) => { ps.emitter = pos.clone(); ps.manualEmitCount = n; };
}
const boneChips = chips(new Color4(0.9, 0.85, 0.72, 1), 18);
const stoneChips = chips(new Color4(0.5, 0.45, 0.4, 1), 10);
const sparks = chips(new Color4(1, 0.82, 0.4, 1), 14);                  // a blow glancing off plate
// blood: sprays, splats on the floor, wounds on the body, pools under the dead (not for skeletons: they chip)
const blood = new Blood(scene, () => level);
const bigOnes = { brute: 1.5, orc: 1.2, bloater: 1.6, knight: 1.4, drowned: 1.5, ember: 1.6 };
function fleshFx(sk, pt, n, dir = null, w = null) {
  if (BONES.has(sk.kind)) { boneChips(pt, n); return; }
  const kind = BLEEDS[sk.kind] || 'blood', k = bigOnes[sk.kind] || 1;
  // a cut throws blood sideways along the stroke; a stab or a bolt sprays it out behind the wound
  const side = w === 'sword' && dir ? new Vector3(dir.z, 0, -dir.x).scaleInPlace(Math.random() < 0.5 ? 1 : -1) : null;
  blood.spray(pt, dir, kind, n * k * (w === 'sword' ? 1.7 : 1), side);
}
const hitSound = (sk, pt, crit) => BONES.has(sk.kind) ? sound.boneHit(pt, crit) : sound.fleshHit(pt, crit);

// floating dust in the torchlight
const dust = new ParticleSystem('dust', 160, scene);
dust.particleTexture = makeSprite(scene, 'dustSprite', [255, 230, 200], 2);
dust.emitter = camera.position; dust.isLocal = false;
dust.minEmitBox = new Vector3(-4, -1.5, -4); dust.maxEmitBox = new Vector3(4, 1.5, 4);
dust.color1 = new Color4(1, 0.85, 0.6, 0.18); dust.color2 = new Color4(1, 0.75, 0.5, 0.1); dust.colorDead = new Color4(0, 0, 0, 0);
dust.minSize = 0.008; dust.maxSize = 0.02; dust.minLifeTime = 4; dust.maxLifeTime = 8; dust.emitRate = 22;
function setQuality(q) {
  if (!QUALITY[q]) return;
  quality = q; localStorage.setItem('cata.quality', q);
  sharp.reset(); applyResolution(); engine.resize();
  setFlameQuality(QUALITY[q].fx); dust.emitRate = 22 * QUALITY[q].fx;
  $('qualityNote').hidden = QUALITY[q].aa === AA_AT_LOAD;
}
setFlameQuality(QUALITY[quality].fx); dust.emitRate = 22 * QUALITY[quality].fx;
dust.gravity = new Vector3(0, -0.01, 0); dust.direction1 = new Vector3(-0.05, -0.02, -0.05); dust.direction2 = new Vector3(0.05, 0.03, 0.05);
dust.minEmitPower = 0.1; dust.maxEmitPower = 0.3;
dust.start();

// ------------------------------------------------------------------ game state
const sound = new Sound();
const automap = new Automap($('automap'), level);
const input = new Input(canvas);
let state = 'menu';
let player, skeletons, debris, stats, lastTarget = null, showZones = false;
const MY_ZONES = { head: 40, torso: 100, armL: 40, armR: 40, legL: 40, legR: 40 };   // your parts' shares (see woundMe)
let woundHp = 100;
// deathmatch round (null in co-op and solo): { rule: 'respawn' | 'last', score: Map(id → { k, d }) }. See setMode.
let dm = null;
let rushMode = false;      // the boss rush: the great foes one after another in the Proving Ground
const modeName = () => dm ? dm.rule : rushMode ? 'rush' : 'coop';
let rush = null;           // its rounds: { round, wait, cleared }
// friendly fire in co-op (the host's choice): 'bots' (bots' shots and blows hurt players and players' hurt bots),
// 'all' (anyone hurts anyone on their side), 'off'. A friendly blow does part of its damage and counts no kill.
let ffMode = ['bots', 'all', 'off'].includes(localStorage.getItem('cata.ff')) ? localStorage.getItem('cata.ff') : 'bots';
const FF = { k: 0.6 };
// difficulty (the host's choice): the dead's health and the damage they do
const DIFFS = {
  easy:      { name: 'Easy', hp: 0.7, dmg: 0.6 },
  normal:    { name: 'Normal', hp: 1, dmg: 1 },
  hard:      { name: 'Hard', hp: 1.5, dmg: 1.3 },
  nightmare: { name: 'Nightmare', hp: 2, dmg: 1.6 },
  ultra:     { name: 'Ultra Nightmare', hp: 3, dmg: 2 },
};
let diff = DIFFS[localStorage.getItem('cata.diff')] ? localStorage.getItem('cata.diff') : 'normal';
const D = () => DIFFS[diff] || DIFFS.normal;
function setDiff(k) { if (!DIFFS[k]) return; diff = k; setHealthScale(D().hp); document.body.dataset.diff = k; }
setDiff(diff);
const isBotId = id => !!(id === myId ? null : remotes.get(id))?.isBot;
function canHurt(by, pid) {
  if (by === pid) return false;
  if (dm) return true;
  if (ffMode === 'off') return false;
  return ffMode === 'all' || isBotId(by) || isBotId(pid);
}
let reveal = true;      // others shown on the map and named through walls (the host's choice, per game)
// co-op: net is null when playing alone. The host simulates; guests follow the host's snapshots.
let net = null, myId = 0;
let myName = localStorage.getItem('cata.name') || '';
let myLook = lookOf(localStorage.getItem('cata.look'));   // character: 'm' man, 'f' woman, 'd' dwarf
const remotes = new Map();     // id -> remote player { id, name, x, z, h, yaw, pitch, hp, dead, r, solid, avatar }
// bots (see the bots section): the AI commander, how many, how well they play
const brain = new Brain();
// how the monsters work together (the host's choice): simple (each for itself), clever or cunning
const tactics = new Tactics();
tactics.wits = localStorage.getItem('cata.wits') in WITS ? localStorage.getItem('cata.wits') : 'clever';
let botWant = Math.max(0, Math.min(7, +localStorage.getItem('cata.bots') || 0));
let botSkill = localStorage.getItem('cata.botSkill') || 'normal';
const bots = () => [...remotes.values()].filter(r => r.bot);
const whoName = id => id === myId ? (myName || 'Host') : (remotes.get(id)?.name || 'Partner');
const skSnaps = new Map();     // guest: skeleton id -> latest snapshot from the host
const isHost = () => !net || net.role === 'host';
const isGuest = () => !!net && net.role === 'guest';
const flowCache = new Map();
function flowFor(p) {
  const { c, r } = level.free ? navCell(level, p.x, p.z) : cellOf(p.x, p.z), k = c + ',' + r;      // (free level: the nearest spot that can be walked to)
  if (!flowCache.has(k)) { if (flowCache.size > 40) flowCache.clear(); flowCache.set(k, flowField(level, c, r)); }
  return flowCache.get(k);
}
// co-op: three abreast across the first cells of the tunnel, up to three rows deep (eight players)
// elsewhere: the dry cells nearest the stairs you came down, two to a cell
let spawnCells = null;
const spawnFor = id => {
  const own = floor.part?.spots; if (own) return own[id % own.length];
  if (dm) return dmSpawns()[(id * 3) % dmSpawns().length];
  if (!spawnCells) {
    const d = flowField(level, level.start.c, level.start.r, 8), cs = [], z = zoneAt(level, level.start.c, level.start.r);
    for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) if (d[r][c] < 6 && zoneAt(level, c, r) === z && !waterDepth(level, cellCenter(c, r).x, cellCenter(c, r).z)) cs.push({ c, r, d: d[r][c] });
    spawnCells = cs.sort((a, b) => a.d - b.d);
  }
  const q = spawnCells[Math.floor(id / 2) % spawnCells.length], cc = cellCenter(q.c, q.r);
  return { x: cc.x + (id % 2 ? 0.7 : -0.7), z: cc.z };
};
// playing with others: partners online, or bots
const party = () => !!net || remotes.size > 0;

function newGame(seed = null) {
  run = { seed: seed ?? (Math.random() * 2 ** 31) >>> 0, deepest: 1 };
  const s = { x: 0, z: 0 };
  player = { id: myId, x: s.x, z: s.z, h: 0, r: P.radius, solid: true, vx: 0, vz: 0, vy: 0, hp: P.hp, dead: false, bob: 0, stepT: 0, shake: 0, reload: 0, recoil: 0, revive: 0,
    weapon: player?.weapon || 'bow', boltKind: player?.boltKind || 'bolt', swordMode: player?.swordMode || 'slash', swingKind: 'slash', swing: 0, swung: true, swap: 0, blocking: false, blockT: 0, shieldKick: 0, lean: 0, leanOff: 0, yaw: 0, torch: true, torchK: 1, litT: 0, wounds: Object.fromEntries(Object.keys(ZONES).map(k => [k, 0])),
    ...packed(dm ? {} : rushMode ? { ...RUSH_KIT } : savedOutfit()), food: 100, torchFuel: TORCH_BURN, regen: 0, hungerSaid: 0 };
  woundHp = P.hp; drawMe();
  for (const rp of remotes.values()) {
    Object.assign(rp, { hp: P.hp, dead: false, revive: 0, blk: 0, torch: true, litT: 0 });
    if (rp.bot) makeBot(rp, botSkill);
  }
  bots().forEach((b, i) => { b.bot.slot = i; });
  makeSelf();
  rush = rushMode ? { round: 0, wait: 3.5, cleared: 0 } : null;
  enterFloor(rushMode ? 0 : 1, run.seed);
  readyWeapon();
  stats = { t: 0, shots: 0, swings: 0, hits: 0, heads: 0, severed: 0, kills: 0, blocks: 0 };
  lastTarget = null;
  $('won').querySelector('h2').textContent = 'The catacombs are quiet'; $('dead').querySelector('h2').textContent = 'You joined the dead';
  if (dm) { dm.score.clear(); dm.winner = null; drawScore(); }
  $('target').hidden = true; $('log').innerHTML = '';
  $('tTorch').classList.remove('down');
  updateHUD(); showWeapon();
}

// ------------------------------------------------------------------ the expedition: floors, loot, the pack
// (none of it in a deathmatch: there everyone has all they need)
let run = { seed: 0, deepest: 1 };
let floor = { key: 'first', depth: 2, seed: 0, theme: 'first', name: 'The old catacombs' };
const exped = () => !dm;
let loot = [];            // { id, x, z, h, kind, items: [[item, n]], opened, empty, c: the model }
// lay out the stretch of floors this one belongs to (if it isn't the one standing) and fill it: the dead, the loot,
// everyone at the start of that floor. A deathmatch and the boss rush have a single floor.
// lootList, gone: what is left of a game already under way (the dead laid to rest and out of sight)
function enterFloor(depth, seed, lootList = null, gone = []) {
  while (making) raiseNext(player);
  for (const sk of skeletons || []) sk.root.dispose();
  for (const it of debris?.items || []) it.node.dispose();
  for (const b of stuck.splice(0)) b.dispose();
  for (const it of fireBolts) putOut(it);
  const alone = !exped() || depth === 0, first = alone ? depth : stretchOf(depth), key = `${seed}:${first}:${alone}`, free = !alone;      // no squares (freeplan.js, freedeep.js); only the boss rush and the deathmatch have them
  setLoot([]);
  fires.clear(); doorsMoving = []; traps.clear();
  if (landKey !== key || land.world.secrets?.some(s => s.open) || land.world.traps?.some(t => t.spent) || land.world.levers?.some(l => l.on)) {      // (a new game on the same floors: what was found is hidden again)
    landKey = key;
    setCell(free ? 1 : 3);
    const w = free ? makeFreeWorld(seed, first) : makeWorld(seed, first, alone), fresh = parseMap(w.rows, w.extra); if (free) { addShelves(w, seed, fresh); addSecrets(w, seed, fresh); addTraps(w, seed, fresh); addLevers(w, seed); }
    land.close();
    for (const k of Object.keys(level)) delete level[k];
    Object.assign(level, fresh, { world: w, style: 'brick' });
    land.open(w); findLedge(); hangMirrors();
  }
  const part = land.world.parts.find(p => p.depth === depth) || land.world.parts[0];
  level.start = part.start;
  setFloor(part);
  spawnCells = null; dmSpawnList = null;
  const s0 = cellCenter(part.start.c, part.start.r);
  land.here = part.zone; land.now(part.zone);
  setLoot(lootList || land.world.parts.flatMap(p => p.loot).map((l, i) => { const cc = cellCenter(l.c, l.r), x = cc.x + l.dx, z = cc.z + l.dz; return [i, l.kind, x, z, heightAt(level, x, z), l.yaw, l.items, 0]; }).concat((land.world.secrets || []).flatMap(s => s.loot).map((l, i) => [950 + i, l.kind, l.x, l.z, heightAt(level, l.x, l.z), l.yaw, l.items, 0])).concat((land.world.shelves || []).map((s, i) => [900 + i, 'chest', s.chest.x, s.chest.z, s.chest.h, s.chest.yaw, s.chest.items, 0])));
  debris = new Debris(level);
  blood.clear(); clearShots();
  tactics.reset(); skeletons = []; awake.clear(); goneIds = new Set(gone); nextSkId = 90001; lastTarget = null;
  for (const p of land.world.parts) for (const k of p.monsters) readyKind(scene, M, k.kind, !!k.armored);
  wakePart(part.zone); while (raiseNext(s0)) { /* all of them */ }
  bossSeen = null;
  flowCache.clear(); skSnaps.clear();
  automap.reset(); automap.loot = loot;
  // everyone at the foot of the stairs, facing into the floor
  const sp = spawnFor(myId);
  Object.assign(player, { x: sp.x, z: sp.z, h: heightAt(level, sp.x, sp.z), vx: 0, vz: 0, vy: 0, mantle: null, climb: null, stam: 1, letGo: 0, slickT: 0, push: 0, lock: null, dodge: null, dash: null, flurry: null, charge: 0, whirl: false });
  const st = built.stairs.find(q => !q.down);
  input.yaw = st ? Math.atan2(st.nx, st.nz) : part.f.yaw ?? Math.PI / 2; input.pitch = 0.05; player.face = input.yaw;
  land.tick(0, player.x, player.z, 0);
  for (const rp of remotes.values()) {
    const q = spawnFor(rp.id);
    Object.assign(rp, { x: q.x, z: q.z, h: heightAt(level, q.x, q.z) });
    if (rp.bot) { rp.yaw = input.yaw; rp.bot.path = null; rp.bot.target = null; }
    if (rp.avatar) { rp.avatar.cur = null; rp.avatar.relight?.(); }
  }
  $('downMsg').hidden = true;
  if (state === 'bag') { bagFrom = null; drawBag(); }
}
let landKey = '';
const setFloor = p => { floor = { key: landKey, depth: p.depth, seed: run.seed, theme: p.theme, name: p.name, arena: p.arena, surface: p.surface, part: p }; };
// which floor somebody is on
const partOf = p => land.world && partAt(land.world, level, p.x, p.z);
const depthOf = p => partOf(p)?.depth ?? floor.depth;

// ---- the dead of each floor are there only while somebody is on it (or on the near half of its stairs). The host
// says when they come and go; they keep their numbers (world.js), so every screen agrees
const awake = new Map();       // zone -> { off: seconds since anyone was there, queue: still to be made }
let goneIds = new Set(), making = null;
function wakePart(z) {
  const p = land.world.zones[z]; if (!p || p.link || awake.has(z)) return;
  const here = new Set(skeletons.map(s => s.id));      // (one that followed somebody up the stairs)
  awake.set(z, { off: 0, queue: p.monsters.filter(k => !goneIds.has(k.id) && !here.has(k.id)) });
}
// make the next one, nearest first, a few pieces at a time; false when there is nothing left to make
function raiseNext(near) {
  if (!making) {
    const a = [...awake.values()].find(q => q.queue.length); if (!a) return false;
    let b = 0, bd = 1e9; a.queue.forEach((k, i) => { const c = cellCenter(k.c, k.r), d = Math.hypot(c.x - near.x, c.z - near.z); if (d < bd) { bd = d; b = i; } });
    const [k] = a.queue.splice(b, 1), c = cellCenter(k.c, k.r), deep = land.world.zones[Math.floor(k.id / 1000)]?.depth || 1, opts = { armored: k.armored, yaw: k.yaw, ...(GREAT.has(k.kind) ? bossOf(deep) : grow(deep)) };
    if (GREAT.has(k.kind)) opts.hpScale = bossScale();
    making = { k, it: skeletonSteps(scene, M, c.x, c.z, heightAt(level, c.x, c.z), k.id, glow, k.kind, opts) };
  }
  const r = making.it.next(); if (!r.done) return true;
  const sk = r.value, { k } = making; making = null;
  sk.root.scaling.setAll((sk.st.scale || 1) * modelK);
  sk.waterY = waterAt(level, k.c, k.r);
  skeletons.push(sk); showHitboxes([sk], showZones);
  return true;
}
function putAway(sk) {
  if (sk.body.dead || sk.spawn) goneIds.add(sk.id);
  sk.away = true; skSnaps.delete(sk.id); if (lastTarget === sk) lastTarget = null;
  for (const b of bots()) if (b.bot.target === sk) b.bot.target = null;
  for (const c of sk.root.getDescendants()) { const i = stuck.indexOf(c); if (i >= 0) stuck.splice(i, 1); }
  sk.root.dispose(); skeletons.splice(skeletons.indexOf(sk), 1);
}
function floorsTick(dt) {
  const p = partOf(player);
  if (p && p !== floor.part) { setFloor(p); if (p.depth > run.deepest) run.deepest = p.depth; arrived(); }
  raiseNext(player);
  if (!isHost()) return;
  const wanted = new Set(allPlayers().map(q => partOf(q)?.zone).filter(Boolean));
  for (const z of wanted) if (!awake.has(z)) { wakePart(z); if (net) net.send({ t: 'wake', z, gone: [...goneIds] }); } else awake.get(z).off = 0;
  for (const [z, a] of awake) if (!wanted.has(z) && (a.off += dt) > 5) {
    awake.delete(z);
    const list = skeletons.filter(s => !wanted.has(partOf(s)?.zone) && !awake.has(partOf(s)?.zone)); for (const s of list) putAway(s);
    if (net) net.send({ t: 'asleep', z, ids: list.map(s => s.id), gone: [...goneIds] });
  }
}
// the loot on the wire and in the world: [id, kind, x, z, h, yaw, items, opened]
const lootWire = () => loot.map(l => [l.id, l.kind, +l.x.toFixed(2), +l.z.toFixed(2), +l.h.toFixed(2), +l.yaw.toFixed(2), l.items, l.opened ? 1 : 0]);
function setLoot(list) {
  for (const l of loot) lootModel(l, false);
  loot = [];
  for (const e of list) addLoot(...e);
  automap.loot = loot;
}
function addLoot(id, kind, x, z, h, yaw, items, opened = 0) {
  const l = { id, kind, x, z, h, yaw, items: items.map(([k, n, u]) => wearing(k) ? [k, n, leftIn(k, n, u)] : [k, n]), opened: !!opened, empty: false, c: null, zone: zoneAt(level, Math.floor(x / CELL), Math.floor(z / CELL)) };
  loot.push(l); if (land.has(l.zone)) lootModel(l, true); lootChanged(l);
  return l;
}
// chests and urns stand only where the floor itself does
function lootModel(l, on) {
  if (on && !l.c && !(l.kind === 'arm' && !l.items.length)) { l.c = buildContainer(scene, l.kind, l.x, l.h, l.z, l.yaw, l.items[0]?.[0]); l.c.setState(l.opened, l.empty); } else if (!on && l.c) { l.c.dispose(); l.c = null; }
}
function lootChanged(l) {
  l.empty = !l.items.length;
  if (l.kind === 'arm' && l.empty) { lootModel(l, false); const i = loot.indexOf(l); if (i >= 0) loot.splice(i, 1); return; }      // taken: nothing stays behind
  l.c?.setState(l.opened, l.empty);
  if (bagFrom === l && state === 'bag') drawBag();
}
// ------------------------------------------------------------------ what is hidden (secrets.js). The host opens doorways, everyone hears of it
const secretsHere = () => (land.world?.secrets || []).filter(s => s.zone === floor.part?.zone && s.kind !== 'vault');
const doorMeshes = (id, name) => built.meshes.filter(m => m.door === id && m.name.startsWith(name) && !m.isDisposed());
// a blow on a cracked wall (n: how much it takes off), or a push on a slab (n: Infinity)
function doorBlow(id, n, by = myId, lever = false) {
  const d = land.world?.doors?.[id]; if (!d || d.open || d.going || d.how === 'gate' && !lever && !d.free) return;
  if (isGuest()) { net.send({ t: 'door', id, n: Math.min(n, 9) }); return; }
  d.hp -= d.how === 'crack' ? n : 9; const e = { t: 'door', id, hp: Math.max(0, d.hp), by }; if (net) net.send(e); doorSet(e);
}
function doorSet(e, quiet = false) {
  const d = land.world?.doors?.[e.id]; if (!d || d.open || d.going) return; d.hp = e.hp; const at = new Vector3(d.x - d.nx * 0.3, d.h + 1.2, d.z - d.nz * 0.3);
  if (e.hp > 0) { stoneChips(at, 24); sound.crack(at); return; }
  if (quiet) { doorOpen(d, true); return; }
  if (d.how === 'crack') { stoneChips(at, 70); sound.quake(at); sound.thud(at); if (Math.hypot(d.x - player.x, d.z - player.z) < 6) player.shake = Math.max(player.shake, 0.3); doorOpen(d); return; }
  // a slab sinks into the floor, a gate goes up into the roof; you can go in when it is most of the way
  d.going = true; if (d.how === 'gate') { sound.creak(at); sound.rattle(at); } else sound.quake(at); const ms = doorMeshes(d.id, 'door-'); for (const m of ms) m.unfreezeWorldMatrix(); doorsMoving.push({ d, t: 0, ms });
}
function doorOpen(d, quiet = false) {
  for (const m of doorMeshes(d.id, 'rubble-')) m.setEnabled(true); if (d.how === 'crack' || quiet) for (const m of doorMeshes(d.id, 'door-')) m.setEnabled(false);
  d.going = false; const r = openDoor(land.world, level, d.id); if (!r) return; flowCache.clear(); automap.redo(r.secret.box);
  if (d.how === 'gate') { if (!quiet && floor.part?.zone === d.zone) { logLine('A gate has opened: the treasure room is free'); $('popup').innerHTML = '<span class="floor">The gate is open</span>'; $('popup').classList.add('on'); popupT = 2; } return; }
  if (!quiet && r.first) { const l = land.world.secrets.filter(s => s.zone === d.zone && s.kind !== 'vault'); if (floor.part?.zone === d.zone) { logLine(`You found a ${r.secret.kind === 'way' ? 'secret passage' : 'hidden room'}! ${l.filter(s => s.open).length} of ${l.length} secrets on this floor`); $('popup').innerHTML = `<span class="floor">${r.secret.kind === 'way' ? 'Secret passage' : 'Hidden room'}</span>`; $('popup').classList.add('on'); popupT = 2; sound.draw?.(); } }
}
let draughtT = 0;
function secretsTick(dt) {
  for (const q of doorsMoving) { q.t += dt; const y = (q.d.how === 'gate' ? 2.6 : -2.95) * Math.min(1, q.t / 1.9) ** 1.4; for (const m of q.ms) if (!m.isDisposed()) m.position.y = y; if (q.t > 1.35 && !q.d.open) doorOpen(q.d); if (q.t >= 1.9) { for (const m of doorMeshes(q.d.id, 'door-')) m.setEnabled(false); q.done = true; } }
  if (doorsMoving.length) doorsMoving = doorsMoving.filter(q => !q.done);
  if ((draughtT -= dt) > 0) return; draughtT = 0.25; let bend = null;
  if (!player.dead && level.free) for (const d of land.world.doors || []) {
    if (d.open || d.going || d.how === 'gate' || Math.abs(d.h - player.h) > 1.6) continue; const dx = player.x - d.x, dz = player.z - d.z, l = Math.hypot(dx, dz), s = land.world.secrets[d.secret]; if (l > SECRET.near || !lineOfSight(level, player.x, player.z, d.x + d.nx * 0.5, d.z + d.nz * 0.5)) continue;
    bend = d; if (!s.felt) { s.felt = true; logLine('A cold draught bends your flame. Something is hidden near here'); }
  }
  // your torch's flame leans away from the gap the air comes through
  for (const f of [handFlame, selfAv?.flame]) if (f) { f.ps.gravity.x = bend ? bend.nx * 2.4 : 0; f.ps.gravity.z = bend ? bend.nz * 2.4 : 0; }
}
// ------------------------------------------------------------------ levers (levers.js): the host judges, everyone sees the arm go down
const a_ = s => (/^[aeiou]/.test(s) ? 'an ' : 'a ') + s;
function leverPull(id) {
  if (isGuest()) { net.send({ t: 'lever', id }); return; }
  const w = land.world, r = judge(w, id); if (!r) return; const l = w.levers[id], e = { t: 'lever', id, r }; if (net) net.send(e); leverSet(e);
  if (r === 'done') doorBlow(w.gates[l.gate].door, 9, myId, true); else if (r === 'wrong') wakeNear(l.x, l.z, LEVER.wake);
}
function leverSet({ id, r }, quiet = false) {
  const w = land.world, l = w?.levers?.[id]; if (!l || !['ok', 'done', 'wrong'].includes(r)) return; const g = w.gates[l.gate]; pull(w, id, r); if (quiet) return;
  if (r === 'wrong') for (const i of g.order) { const o = w.levers[i]; o.kick = i === id ? 0.45 : 0.3; }
  sound.creak(l); if (floor.part?.zone !== l.zone) return; setTimeout(() => sound.clang(l), 220);
  if (r === 'ok') logLine(`The ${l.sign} lever holds: ${g.pulled.length} of ${g.order.length}. Now the next one`); else if (r === 'wrong') { setTimeout(() => sound.quake(l), 450); logLine('Wrong order: the levers spring back, and the noise wakes what sleeps nearby'); }
}
function leversTick(dt) {
  const ls = land.world?.levers; if (!ls?.length) return;
  for (const m of built.meshes) if (m.lever !== undefined && !m.isDisposed()) { const l = ls[m.lever]; if (!l) continue; if (l.kick > 0) l.kick -= dt; const to = l.on || l.kick > 0 ? DOWN : UP; if (Math.abs(to - m.rotation.x) > 0.002) m.rotation.x += (to - m.rotation.x) * Math.min(1, dt * 9); }
  if (draughtT === 0.25) for (const l of ls) if (!l.known && l.zone === floor.part?.zone && Math.hypot(l.x - player.x, l.z - player.z) < 7 && lineOfSight(level, player.x, player.z, l.x + l.nx * 0.5, l.z + l.nz * 0.5)) l.known = true;
  automap.marks = ls.filter(l => l.zone === floor.part?.zone);
}
function readDrawing(g) {
  const ls = g.order.map(i => land.world.levers[i]), d = land.world.doors[g.door], say = l => `${a_(l.sign)}: ${whereTo(l.x - d.x, l.z - d.z)}, about ${Math.round(Math.hypot(l.x - d.x, l.z - d.z) / 5) * 5} metres`; for (const l of ls) l.known = true;
  // (the newest line stands on top: said backwards, it reads the right way down)
  for (let i = ls.length - 1; i >= 0; i--) logLine(`${ls.length > 1 ? i + 1 + '. ' : ''}${say(ls[i])}`); logLine(`${g.sign ? 'The drawing shows' : 'Scratched into the gate:'} ${ls.length > 1 ? 'levers, in this order' : 'the lever that opens it'}`);
}
// ------------------------------------------------------------------ fires you set up yourself (fires.js): a torch on the wall or in the ground, a campfire
let nextFireId = 1;
function setFire(kind) {
  const item = kind === 'camp' ? 'wood' : 'torch', F = level.free; if (player.dead || !player.pack.has(item)) return false;
  if (!F) { logLine('There is no place for it here'); return false; }
  const fx = Math.sin(player.face), fz = Math.cos(player.face), dry = (x, z) => { const h = heightAt(level, x, z); return Math.abs(h - player.h) < 0.6 && !blocked(level, x, z, kind === 'camp' ? 0.5 : 0.15, h) && waterDepth(level, x, z) < 0.04 && !F.lava(x, z); };
  let e = null; const zoneOf = (x, z) => zoneAt(level, Math.floor(x), Math.floor(z)) || land.here;
  if (kind === 'torch' && F.wall(player.x + fx * 0.5, player.z + fz * 0.5) < 1.3) {
    const p = F.against(player.x + fx * 0.8, player.z + fz * 0.8, 0.02); if (Math.abs(F.wall(p.x, p.z) - 0.02) < 0.1 && Math.hypot(p.x - player.x, p.z - player.z) < 2.2 && -p.nx * fx - p.nz * fz > 0.25 && !(land.world.doors || []).some(d => !d.open && Math.hypot(d.x - p.x, d.z - p.z) < 1.8) && !built.torches.some(t => Math.hypot(t.pos.x - p.x, t.pos.z - p.z) < 1.2)) e = { x: p.x, z: p.z, h: F.ground(p.x + p.nx * 0.3, p.z + p.nz * 0.3), nx: p.nx, nz: p.nz };
  }
  if (!e) for (const d of kind === 'camp' ? [1.3, 1.05, 0.8] : [0.9, 0.6]) { const x = player.x + fx * d, z = player.z + fz * d; if (dry(x, z)) { e = { x, z, h: heightAt(level, x, z), nx: 0, nz: 0 }; break; } }
  if (!e || Math.abs(e.h - player.h) > 1.2) { logLine(kind === 'camp' ? 'No dry, level place for a fire here' : 'No place for a torch here'); return false; }
  player.pack.take(item); e.kind = kind; e.zone = zoneOf(e.x + e.nx * 0.5, e.z + e.nz * 0.5); if (isGuest()) net.send({ t: 'fire+', e }); else placeFire(e);
  logLine(kind === 'camp' ? 'You light a campfire. Rest by it and your wounds heal' : `You set up a torch. ${player.pack.count('torch')} left`); updateHUD(); return true;
}
// host: it is there from now on; the oldest makes way when there are too many
function placeFire(e) {
  while (fires.list.length >= FIRE_SET.most) { const id = fires.list[0].id; fires.remove(id); if (net) net.send({ t: 'fire-', id }); }
  e = { ...e, id: nextFireId++, left: FIRE_SET[e.kind].burn }; if (net) net.send({ t: 'fire+', e }); lightFire(e);
}
function lightFire(e) { if (level.free && fires.add(e)) sound.fireball({ x: e.x, z: e.z }); }
const goodFire = e => e && Object.hasOwn(FIRE_SET, e.kind) && FIRE_SET[e.kind].burn && ['x', 'z', 'h', 'nx', 'nz', 'zone'].every(k => Number.isFinite(e[k]));
// resting: out of danger, close to a campfire
const byFire = () => !player.dead && !!fires.camp(player.x, player.z, player.h);
const foeNear = () => skeletons.some(s => !s.body.dead && s.state !== 'dormant' && s.state !== 'idle' && Math.hypot(s.x - player.x, s.z - player.z) < REST.foe);

const nextLootId = () => loot.reduce((m, l) => Math.max(m, l.id), -1) + 1;
// host: take k of an item out of a container; everyone hears what is left
function lootTake(l, item, k) {
  const e = l.items.find(a => a[0] === item); if (!e) return [0, null];
  const n = Math.max(0, Math.min(e[1], Math.floor(k)));
  const left = wearing(item) ? leftIn(item, e[1], e[2]).slice(0, n) : null; if (left) e[2] = leftIn(item, e[1], e[2]).slice(n);
  e[1] -= n; if (!e[1]) l.items.splice(l.items.indexOf(e), 1);
  l.opened = true; lootChanged(l);
  if (net) net.send({ t: 'lootset', id: l.id, items: l.items, opened: 1 });
  return [n, left];
}
// host: a weapon (or shield) on the floor, to be picked up as it lies: beside the spot, never in a wall
function layArm(x, z, item) {
  let bx = x, bz = z;
  for (let i = 0, a = Math.random() * 6.28; i < 6; i++, a += 1.05) { const ax = x + Math.cos(a) * 0.75, az = z + Math.sin(a) * 0.75; if (!blocked(level, ax, az, 0.3, heightAt(level, x, z)) && Math.abs(heightAt(level, ax, az) - heightAt(level, x, z)) < 0.5) { bx = ax; bz = az; break; } }
  return lootDrop(bx, bz, heightAt(level, bx, bz), [item], 'arm');
}
// host: put things on the floor (in a pack already lying there, or a new one)
function lootDrop(x, z, h, items, kind = 'pack') {
  let l = kind === 'pack' && loot.find(q => q.kind === 'pack' && Math.hypot(q.x - x, q.z - z) < 1.1);
  if (l) {
    for (const [k, n, u] of items) heap(l.items, k, n, u);
    lootChanged(l);
    if (net) net.send({ t: 'lootset', id: l.id, items: l.items, opened: l.opened ? 1 : 0 });
    return l;
  }
  l = addLoot(nextLootId(), kind, x, z, h, Math.random() * 6.28, items, 0);
  if (net) net.send({ t: 'pile', e: lootWire().find(e => e[0] === l.id) });
  return l;
}
// ------------------------------------------------------------------ kicking the fallen
// everyone's feet: you, your partners and the bots (their speed from how far they moved since the last frame)
function kickTick(dt) {
  if (!dt) return;
  const feet = [];
  for (const p of allPlayers()) {
    let vx, vz;
    if (p === player) { vx = player.vx; vz = player.vz; }
    else {
      const k = Math.min(1, dt * 10);
      p.kvx = (p.kvx || 0) + (((p.x - (p.kx ?? p.x)) / dt) - (p.kvx || 0)) * k;
      p.kvz = (p.kvz || 0) + (((p.z - (p.kz ?? p.z)) / dt) - (p.kvz || 0)) * k;
      p.kx = p.x; p.kz = p.z; vx = p.kvx; vz = p.kvz;
    }
    if (!p.dead) feet.push({ x: p.x, z: p.z, h: p.h, vx, vz });
  }
  const hit = kickCorpses(skeletons, feet, dt, debris);
  if (hit) sound.thud(hit.at);
}

// ------------------------------------------------------------------ the dead that join later
// (raised by a necromancer, or the next foe of the boss rush). The host makes them and tells everyone; ids keep
// counting up so every screen agrees.
let nextSkId = 90001;
const GREAT = new Set(['knight', 'drowned', 'ember']);
// a great foe is tougher with more of you: each extra person adds 70% (a bot 35%)
function bossScale() {
  const ps = allPlayers(), humans = ps.filter(p => !p.bot).length, bts = ps.length - humans;
  return 1 + 0.7 * Math.max(0, humans - 1) + 0.35 * bts;
}
function spawnMonster(kind, x, z, opts = {}, id = null) {
  const sk = createSkeleton(scene, M, x, z, heightAt(level, x, z), id ?? nextSkId, glow, kind, opts);
  nextSkId = Math.max(nextSkId, sk.id + 1);
  sk.spawn = { kind, x, z, ...opts };
  sk.waterY = waterAt(level, Math.floor(x / CELL), Math.floor(z / CELL));
  if (opts.raisedBy) sk.raisedBy = opts.raisedBy;
  applyModelScale?.();
  showHitboxes([sk], showZones);
  skeletons.push(sk);
  if (opts.rise) { sk.state = 'rising'; sk.wake = 1.1; }
  if (isHost() && net) net.send({ t: 'spawn', id: sk.id, kind, x, z, opts });
  return sk;
}
const spawnedWire = () => skeletons.filter(s => s.spawn).map(s => ({ id: s.id, kind: s.spawn.kind, x: s.spawn.x, z: s.spawn.z, opts: s.spawn, dead: s.body.dead ? 1 : 0 }));
function spawnedFromWire(list) {
  for (const w of list || []) {
    if (skeletons.some(s => s.id === w.id)) continue;
    const { kind, x, z, ...o } = w.opts; delete o.rise;
    const sk = spawnMonster(w.kind, w.x, w.z, o, w.id);
    if (w.dead) { sk.body.dead = true; killSkeleton(sk, { cause: 'body' }, new Vector3(0, 0, 0), world()); sk.looted = true; }
  }
}

// ------------------------------------------------------------------ the great foes: banner and boss bar
let bossSeen = null, bannerT = 0, bossLag = 1, bossGone = 0;
function showBanner(text, cls = '', t = 2.6) {
  const b = $('banner');
  b.innerHTML = text; b.className = 'on ' + cls; bannerT = t;
}
function bossAnnounce(sk) {
  if (bossSeen === sk) return;
  bossSeen = sk; bossLag = 1; bossGone = 0;
  showBanner(`${escapeHtml(sk.label)}<small>${rush ? `round ${rush.round}` : 'awakens'}</small>`, rush && rush.round > 1 ? 'round' : '', 3);
  logLine(`${sk.label} awakens!`);
}
function bossDown(sk) {
  showBanner(`Vanquished<small>${escapeHtml(sk.label)}</small>`, 'dead', 3.5);
  logLine(`${sk.label} has fallen!`);
  setTimeout(() => sound.win(), 900);
  bossGone = 4;
  if (!isGuest()) for (const s of skeletons) if (s.raisedBy === sk.id && !s.body.dead) { s.body.dead = true; killSkeleton(s, { cause: 'body' }, new Vector3(0, 0, 0), world()); }     // those he called fall with him
  if (rush) { rush.cleared = Math.max(rush.cleared, rush.round); if (isHost()) rush.wait = 7; }
  else if (!sk.raisedBy) logLine('The way down is open');
}
function bossBarTick(dt) {
  if (bannerT > 0 && (bannerT -= dt) <= 0) $('banner').className = '';
  const bar = $('bossBar');
  // the foe to show: the one that woke (or is fighting), else the one that just fell, for a moment
  let sk = skeletons.find(s => s.boss && !s.body.dead && s.state !== 'dormant');
  if (sk && bossSeen !== sk && isGuest() && sk.state !== 'rising') bossAnnounce(sk);
  if (!sk && bossSeen && bossSeen.body.dead && bossGone > 0) { bossGone -= dt; sk = bossSeen; }
  if (!sk || state === 'menu' || state === 'dead' || state === 'won') { bar.hidden = true; return; }
  bar.hidden = false;
  bar.classList.toggle('gone', sk.body.dead && bossGone < 2.5);
  bar.classList.toggle('broken', sk.state === 'broken');
  const max = sk.body.max?.body || sk.body.hp || 1, k = Math.max(0, Math.min(1, sk.body.dead ? 0 : sk.body.hp / max));
  bossLag = bossLag > k ? Math.max(k, bossLag - dt * 0.35) : k;
  const name = escapeHtml(sk.label) + (rush ? `<small>Round ${rush.round}</small>` : sk.phase2 ? '<small>Enraged</small>' : '');
  const nb = bar.querySelector('.bname'); if (nb.innerHTML !== name) nb.innerHTML = name;
  bar.querySelector('.bhp .hp').style.width = (k * 100).toFixed(1) + '%';
  bar.querySelector('.bhp .lag').style.width = (bossLag * 100).toFixed(1) + '%';
  bar.querySelector('.bpoise span').style.width = Math.min(100, sk.state === 'broken' ? 100 : (sk.poise || 0) / BOSS.poise * 100).toFixed(1) + '%';
}

// ------------------------------------------------------------------ the boss rush
// The Proving Ground: one great foe after another, each round quicker, harder hitting and tougher. Between
// rounds the fallen get up and a sack of supplies lands. The host runs the count; guests are told.
const RUSH_KIT = { crossbow: 1, longbow: 1, sword: 2, axe: 1, mace: 1, spear: 1, greatsword: 1, dagger: 1, shield: 2, coif: 1, mail: 1, chausses: 1, bolt: 60, fire: 12, ration: 2, torch: 3, bandage: 6, tonic: 3 };
const RUSH_FOES = [...GREAT];             // in turn
const rushWire = () => rush ? { round: rush.round, wait: rush.wait, cleared: rush.cleared } : null;
function rushTick(dt) {
  if (!rush || !isHost() || stats.over) return;
  if (skeletons.some(s => s.boss && !s.body.dead)) return;
  const was = rush.wait;
  rush.wait -= dt;
  if (Math.ceil(was) !== Math.ceil(rush.wait) && rush.wait > 0 && rush.wait <= 3) showBanner(`Round ${rush.round + 1}<small>in ${Math.ceil(rush.wait)}</small>`, 'round', 1.1);
  if (rush.wait > 0) return;
  rush.round++; rush.wait = 7;
  // everyone up again, and supplies from the second round on
  for (const p of allPlayers()) if (p.dead) {
    p.dead = false; p.hp = 60; p.revive = 0;
    if (net) net.send({ t: 'ev', list: [{ k: 'revived', id: p.id }] });
    if (p === player) revivedMe();
  }
  const a = floor.arena || { c: 13, r: 10 }, c = cellCenter(a.c, a.r);
  if (rush.round > 1) {
    const items = rollLoot(Math.random, 3 + rush.round, 'cache');
    if (items.length) lootDrop(c.x + 3.2, c.z + 4, heightAt(level, c.x + 3.2, c.z + 4), items);
  }
  const kind = RUSH_FOES[(rush.round - 1) % RUSH_FOES.length], tier = rush.round - 1;
  spawnMonster(kind, c.x, c.z - 1.5, { tier, hpScale: bossScale() * (1 + 0.3 * tier), yaw: 0, boss: true });
  if (net) net.send({ t: 'rush', ...rushWire() });
  updateHUD();
}
// best records are kept for each difficulty (Normal keeps the keys from before there were difficulties)
const recordKey = base => diff === 'normal' ? base : `${base}.${diff}`;
const onDiff = () => diff === 'normal' ? '' : ` on ${D().name}`;
// the records for the chosen difficulty, under its menu
function drawBest() {
  let b = null; try { b = JSON.parse(localStorage.getItem(recordKey('cata.best'))); } catch (e) { /* none */ }
  const r = +localStorage.getItem(recordKey('cata.rushBest')) || 0, parts = [];
  if (b?.depth) parts.push(`deepest floor ${b.depth} (${b.gold} gold)`);
  if (r) parts.push(`boss rush ${r} round${r === 1 ? '' : 's'}`);
  $('diffBest').textContent = parts.length ? `Best on ${D().name}: ${parts.join(' · ')}` : `No record on ${D().name} yet`;
}
function rushSummary() {
  const key = recordKey('cata.rushBest'), n = rush?.cleared || 0, best = +localStorage.getItem(key) || 0;
  if (n > best) localStorage.setItem(key, n);
  return `Boss rush: ${n} round${n === 1 ? '' : 's'} won${n > best ? ` · <b>a new best${onDiff()}!</b>` : best ? ` · best${onDiff()} ${best}` : ''}<br>`;
}

// the dead leave something now and then (host): a moment after they fall
function dropsTick() {
  for (const sk of skeletons) {
    if (!sk.body.dead || sk.looted || sk.raisedBy || (rush && !sk.boss)) continue;
    sk.deadAt ??= stats.t;
    if (stats.t - sk.deadAt < 1.2) continue;
    sk.looted = true;
    const items = rollLoot(Math.random, depthOf(sk), sk.kind);
    if (items.length) lootDrop(sk.x, sk.z, heightAt(level, sk.x, sk.z), items);
    const arm = rollArm(Math.random, sk.kind);
    if (arm) layArm(sk.x, sk.z, arm);
    const wore = rollArmour(Math.random, sk.kind);
    if (wore) layArm(sk.x, sk.z, wore);
  }
}

// your pack
const outfitKey = 'cata.outfit3';
function savedOutfit() {
  try { const o = JSON.parse(localStorage.getItem(outfitKey)); if (o && typeof o === 'object') return clampOutfit({ wood: 1, ...o }); }      // (saved before there was firewood: one bundle)
  catch (e) { /* a fresh one */ }
  // (from before there was armour: a leather coat with it)
  try { const o = JSON.parse(localStorage.getItem('cata.outfit2')); if (o && typeof o === 'object') return clampOutfit({ ...o, coat: 1 }); } catch (e) { /* a fresh one */ }
  // (from before the shield was a thing of its own: whoever packed the sword had it)
  try { const o = JSON.parse(localStorage.getItem('cata.outfit')); if (o && typeof o === 'object') { const c = clampOutfit({ ...o, shield: o.sword, coat: 1 }); if (c.sword || c.crossbow) return c; } } catch (e) { /* a fresh one */ }
  return { ...OUTFIT.start };
}
function clampOutfit(o) { const out = {}; for (const [k, lim] of Object.entries(OUTFIT.limits)) { const n = Math.max(0, Math.min(lim, Math.floor(+o[k] || 0))); if (n) out[k] = n; } return out; }
// a kit as you set out with it: the armour in it is worn, not carried
function packed(kit) {
  const pack = new Pack(kit), worn = {};
  for (const id of Object.keys(kit)) { const slot = ARMOUR[id]?.slot; if (slot && !worn[slot] && pack.take(id)) worn[slot] = id; }
  return { pack, worn };
}
// put a piece of armour on (what was there goes in the pack), or take off what is worn in a place
function putOn(id) {
  const slot = ARMOUR[id]?.slot; if (!slot || player.dead || !player.pack.take(id)) return false;
  const old = player.worn[slot]; player.worn = { ...player.worn, [slot]: id }; if (old) player.pack.add(old, 1, true);
  logLine(`You put on the ${ARMOUR[id].name.toLowerCase()}${ARMOUR[id].says ? `. ${ARMOUR[id].says}` : ''}`); dressed(); return true;
}
function takeOff(slot) {
  const id = player.worn[slot]; if (!id || player.dead) return;
  const { [slot]: _, ...rest } = player.worn; player.worn = rest; player.pack.add(id, 1, true); dressed();
}
function dressed() { sound.draw?.(); if (selfAv) makeSelf(); updateHUD(); if (state === 'bag') drawBag(); }
// (your fists count only when there is nothing else)
const hasWeapon = w => w === 'fist' ? !!(exped() && player.pack && !Object.values(WEAPON_ITEM).some(k => player.pack.has(k))) : !exped() || !player.pack || player.pack.has(WEAPON_ITEM[w]);
const hasShield = () => !exped() || !player.pack || player.pack.has('shield');
function readyWeapon() {
  if (!hasWeapon(player.weapon)) player.weapon = WEAPONS.find(hasWeapon) || 'fist';
  if (exped() && player.boltKind === 'fire' && !player.pack.has('fire')) player.boltKind = 'bolt';
  showWeapon();
}
// the weapon in hand was dropped, given away or broke: take up another
function nextWeapon() { if (!hasWeapon(player.weapon)) { player.weapon = nextArm(player.weapon, hasWeapon); player.swing = 0; player.reload = 0; player.swap = 0.3; player.blocking = false; showWeapon(); } }
// one more blow, shot or block on what you hold; in the end it breaks
function wearOut(id) {
  if (!exped() || !player.pack) return;
  const r = player.pack.wear(id), what = ITEMS[id]?.name.toLowerCase();
  if (r === 'soon') logLine(`Your ${what} is about to break`);
  if (r === 'broke') {
    sound.snap(); sparks(eyePos().add(aimDir().scale(0.7)), 14);
    const more = player.pack.has(id), was = player.weapon; nextWeapon();
    const now = player.weapon !== was ? player.weapon === 'fist' ? ' Bare hands now!' : ` You take up the ${ITEMS[WEAPON_ITEM[player.weapon]].name.toLowerCase()}.` : more ? ' You have another.' : '';
    logLine(`Your ${what} breaks!${now}`);
    $('popup').innerHTML = `<span class="crit">Your ${what} breaks!</span>`; $('popup').classList.add('on'); popupT = 1.2;
  }
  if (r) updateHUD(); else drawArms();
}
function addToPack(item, n, why = '', left = null) {
  const got = player.pack.add(item, n, true, left);
  if (got > 0 && why) logLine(`${why} ${wearing(item) && got === 1 ? 'a' + (/^[aeiou]/i.test(ITEMS[item].name) ? 'n' : '') : got} ${ITEMS[item].name.toLowerCase()}`);
  if (got > 0 && ITEMS[item].kind === 'weapon') {
    if (player.weapon === 'fist') { const w = ITEMS[item].weapon; if (w) setWeapon(w); }      // empty-handed: straight into the hand
    showWeapon();
  }
  updateHUD(); if (state === 'bag') drawBag();
  return got;
}
// healing (or starving) goes through the host, which keeps everyone's health
function healMe(n) {
  if (!n || player.dead) return;
  player.hp = Math.max(0, Math.min(P.hp, player.hp + n));
  if (isGuest()) net.send({ t: 'heal', n });
  else if (player.hp <= 0) { player.dead = true; player.killedBy = 'hunger'; goDown(); checkOutcome(); }
  updateHUD();
}
function useItem(item) {
  if (player.dead || !player.pack.has(item)) return false;
  const it = ITEMS[item];
  if (it.kind === 'food') {
    if (player.food > 92) { logLine('You are not hungry'); return false; }
    const warm = byFire(); player.pack.take(item); player.food = Math.min(100, player.food + it.food * (warm ? REST.meal : 1)); player.hungerSaid = 0;
    sound.draw?.(); logLine(`${warm ? 'A hot meal by the fire' : 'You eat'}. ${player.pack.count(item)} ${it.name.toLowerCase()} left`);
  } else if (it.kind === 'heal') {
    if (player.hp >= P.hp) { logLine('You are not hurt'); return false; }
    player.pack.take(item); healMe(it.hp); sound.draw?.();
    logLine(item === 'tonic' ? 'You drink the tonic. Warmth spreads through you' : `You bind your wounds. ${player.pack.count(item)} bandages left`);
  } else if (item === 'torch') {
    player.pack.take(item); player.torchFuel = TORCH_BURN;
    if (!player.torch) toggleTorch(true);
    logLine(`A fresh torch. ${player.pack.count('torch')} left`);
  } else if (item === 'wood') { if (!setFire('camp')) return false;
  } else return false;
  updateHUD(); if (state === 'bag') drawBag();
  return true;
}
const eat = () => { if (exped() && !useItem('ration')) { if (!player.pack.has('ration')) logLine('No food left'); } };
const bandage = () => { if (!exped()) return; if (!useItem('bandage') && !player.pack.has('bandage') && !useItem('tonic') && !player.pack.has('tonic')) logLine('Nothing to bind your wounds with'); };
// hunger and the burning torch, every tick
function supplyTick(dt, running) {
  if (!exped() || player.dead || state === 'camp') return;
  if (rushMode) { player.food = 100; player.torchFuel = TORCH_BURN; if ((player.hudT = (player.hudT || 0) - dt) <= 0) { player.hudT = 0.5; updateHUD(); } return; }
  const rest = byFire() && !foeNear(); if (rest && player.hp < P.hp) player.regen += REST.heal * dt;
  if (!rest) player.food = Math.max(0, player.food - HUNGER.per * dt * (running ? HUNGER.run : 1));
  player.regen += player.food > HUNGER.regenAbove && player.hp < P.hp ? HUNGER.regen * dt : player.food <= 0 ? -HUNGER.starve * dt : 0;
  if (Math.abs(player.regen) >= 1) { const n = Math.trunc(player.regen); player.regen -= n; healMe(n); }
  if (player.food < HUNGER.hungry && player.hungerSaid < 1) { player.hungerSaid = 1; logLine('You are getting hungry (G to eat)'); }
  if (player.food <= 0 && player.hungerSaid < 2) { player.hungerSaid = 2; logLine('You are starving!'); }
  if ((player.hudT = (player.hudT || 0) - dt) <= 0) { player.hudT = 0.5; updateHUD(); }
  if (player.torch) {
    player.torchFuel -= dt;
    if (player.torchFuel <= 0) {
      if (player.pack.take('torch')) { player.torchFuel = TORCH_BURN; logLine(`Your torch burns out; you light a fresh one (${player.pack.count('torch')} left)`); }
      else { player.torchFuel = 0; toggleTorch(false); logLine('Your torch burns out, and you have no more'); }
    }
  }
}

// what is in reach: the way down, something to search, a bolt you can pull out of the wall
function inReach() {
  if (player.dead) return null;
  for (const st of built.stairs) if (st.down && Math.hypot(st.x - player.x, st.z - player.z) < 2.0) return { kind: 'stairs', st };
  if (!exped()) return null;
  const fx = Math.sin(player.face), fz = Math.cos(player.face);
  let best = null, bs = 1.8;
  for (const l of loot) {
    if (l.kind === 'arm' && !l.items.length) continue;
    const dx = l.x - player.x, dz = l.z - player.z, d = Math.hypot(dx, dz);
    if (d > 1.8 || Math.abs(l.h - player.h) > 1.2) continue;
    const sc = d - (dx * fx + dz * fz) / Math.max(d, 0.01) * 0.5;
    if (sc < bs) { bs = sc; best = { kind: 'loot', l }; }
  }
  if (best) return best;
  for (const d of level.free && land.world.doors || []) if (!d.open && !d.going && Math.abs(d.h - player.h) < 1.4) { const dx = d.x - player.x, dz = d.z - player.z, l = Math.hypot(dx, dz), s = -dx * d.nx - dz * d.nz; if (l < SECRET.reach && fx * d.nx * (s > -0.3 ? -1 : 1) + fz * d.nz * (s > -0.3 ? -1 : 1) > 0.55) return { kind: 'door', d }; }
  if (level.free) {
    const faced = (o, far) => { if (!o || Math.abs(o.h - player.h) > 1.4) return false; const dx = o.x - player.x, dz = o.z - player.z, l = Math.hypot(dx, dz); return l < far && (dx * fx + dz * fz) / Math.max(l, 0.01) > 0.5; };
    for (const l of land.world.levers || []) if (faced(l, LEVER.reach)) return { kind: 'lever', l };
    for (const g of land.world.gates || []) if (faced(g.sign, 2) && !land.world.doors[g.door].open) return { kind: 'drawing', g };
  }
  if (player.gotArm?.w && time - player.gotArm.t < 5 && player.weapon !== player.gotArm.w && hasWeapon(player.gotArm.w)) return { kind: 'equip', w: player.gotArm.w };
  if (player.gotArm?.id && time - player.gotArm.t < 5 && player.pack.has(player.gotArm.id)) return { kind: 'wear', id: player.gotArm.id };
  for (const b of stuck) {
    if (!b.mine) continue;
    const p = b.position;
    if (Math.hypot(p.x - player.x, p.z - player.z) < 1.5 && Math.abs(p.y - (player.h + 1)) < 1.3) return { kind: 'bolt', b };
  }
  return null;
}
const worn = (id, u) => { const k = u / wearing(id); return !(k < 0.98) ? '' : k > 0.6 ? ' (used)' : k > 0.3 ? ' (worn)' : ' (nearly broken)'; };
const pct = k => Math.round(k * 100) + '%';
function promptFor(r) {
  if (!r) return '';
  const key = TOUCH ? 'USE' : 'F';
  if (r.kind === 'stairs') return `${key} · Go down to floor ${floor.depth + 1} (everyone together)`;
  if (r.kind === 'bolt') return `${key} · Pull the bolt out`;
  if (r.kind === 'lever') return r.l.on ? `The ${r.l.sign} lever is down` : `${key} · Pull the lever with the ${r.l.sign}`;
  if (r.kind === 'drawing') return `${key} · Look at the drawing`;
  if (r.kind === 'door' && r.d.how === 'gate') return r.d.free ? `${key} · Lift the gate` : `Barred: levers open it. ${key} · Look at the signs`;
  if (r.kind === 'door') return r.d.how === 'crack' ? 'This wall is cracked: strike it' : r.d.how === 'case' ? `${key} · Pull at the bookcase` : `${key} · Push the loose stone`;
  if (r.kind === 'equip') return `${key} · Take the ${ITEMS[WEAPON_ITEM[r.w]].name.toLowerCase()} in hand`;
  if (r.kind === 'wear') return `${key} · Put on the ${ITEMS[r.id].name.toLowerCase()}`;
  if (r.l.kind === 'arm') { const [id, , u] = r.l.items[0]; return `${key} · Pick up: ${ITEMS[id].name}${ARMOUR[id] ? ` (${pct(ARMOUR[id].cut)} less harm)` : worn(id, u?.[0])}`; }
  const l = r.l, what = { chest: l.opened ? 'the chest' : 'Open the chest', urn: 'Search the urn', remains: 'Search the remains', pack: 'Look in the pack' }[l.kind];
  return `${key} · ${l.kind === 'chest' && !l.opened ? what : (l.empty ? 'Empty: ' : '') + (l.kind === 'chest' ? 'Look in the chest' : what)}`;
}
function interact() {
  if (state !== 'playing') return;
  const r = inReach(); if (!r) return;
  if (r.kind === 'stairs') { if (isGuest()) net.send({ t: 'descend' }); else tryDescend(myId); return; }
  if (r.kind === 'bolt') {
    const i = stuck.indexOf(r.b); if (i >= 0) stuck.splice(i, 1); r.b.dispose();
    if (Math.random() < 0.65) addToPack('bolt', 1, 'Recovered'); else logLine('The bolt snapped');
    return;
  }
  if (r.kind === 'lever') { if (!r.l.on) leverPull(r.l.id); return; }
  if (r.kind === 'drawing') { readDrawing(r.g); return; }
  if (r.kind === 'door' && r.d.how === 'gate' && !r.d.free) { const g = land.world.gates.find(q => q.door === r.d.id); if (g) readDrawing(g); return; }
  if (r.kind === 'door') { if (r.d.how === 'crack') logLine('Pushing does nothing. A mace, an axe or a greatsword breaks it soonest'); else doorBlow(r.d.id, 9); return; }
  if (r.kind === 'equip') { setWeapon(r.w); player.gotArm = null; return; }
  if (r.kind === 'wear') { putOn(r.id); player.gotArm = null; return; }
  if (r.l.kind === 'arm') { pickArm(r.l); return; }
  openBag(r.l);
}
// straight off the floor into the pack
function pickArm(l) {
  const [id] = l.items[0];
  if (player.pack.room(id) < 1) { logLine(`Too heavy: you can carry at most ${PACK.max} kg. Drop something first`); return; }
  if (isGuest()) { net.send({ t: 'take', id: l.id, item: id, n: 1 }); return; }
  const [n, left] = lootTake(l, id, 1); if (n) gotArm(id, n, left);
}
function gotArm(id, n, left) {
  addToPack(id, n, 'Picked up', left); sound.draw?.();
  if (ARMOUR[id] && n) { if (!player.worn[ARMOUR[id].slot]) putOn(id); else if (player.worn[ARMOUR[id].slot] !== id) player.gotArm = { id, t: time }; }      // (nothing there yet: straight on)
  else if (ITEMS[id].weapon && player.weapon !== ITEMS[id].weapon) player.gotArm = { w: ITEMS[id].weapon, t: time };
}
// host: everyone still standing must be at the stairs, and nobody left lying on the floor
function tryDescend(by) {
  const sc = level.stairs.find(q => q.down); if (!sc) return;
  const st = cellCenter(sc.c, sc.r);
  const humans = allPlayers().filter(p => !p.bot);
  const down = allPlayers().filter(p => p.dead);
  const far = humans.filter(p => !p.dead && Math.hypot(p.x - st.x, p.z - st.z) > 7);
  const tell = text => { if (by === myId) logLine(text); else net?.sendTo(by, { t: 'note', text }); };
  const foe = skeletons.find(s => s.boss && !s.body.dead);
  if (foe) { tell(`The way down is sealed while ${foe.label} stands`); return; }
  if (down.length) { tell(`Revive ${down.map(p => p === player ? 'yourself' : p.name).join(', ')} first`); return; }
  if (far.length) { tell(`Wait for ${far.map(p => p === player ? 'you' : p.name).join(', ')} to reach the stairs`); return; }
  goDeeper();
}
function goDeeper() {
  const depth = floor.depth + 1;
  run.deepest = Math.max(run.deepest, depth);
  enterFloor(depth, run.seed);
  if (net) net.send({ t: 'floor', depth, loot: lootWire() });
  arrived();
}
function arrived() {
  sound.rattle?.(null);
  logLine(`Floor ${floor.depth} · ${floor.name}`);
  $('popup').innerHTML = `<span class="floor">Floor ${floor.depth} — ${escapeHtml(floor.name)}</span>`; $('popup').classList.add('on'); popupT = 2.5;
  updateHUD();
}

// ---- the bag: your pack, and whatever you are searching
let bagFrom = null;
function openBag(from = null) {
  if (!exped() || player.dead || (state !== 'playing' && state !== 'bag')) return;
  bagFrom = from;
  if (from && !from.opened) {
    if (isGuest()) net.send({ t: 'opened', id: from.id }); else if (net) net.send({ t: 'lootset', id: from.id, items: from.items, opened: 1 });
    from.opened = true; lootChanged(from);
    if (from.kind === 'chest') sound.breakOpen?.();
  }
  setState('bag');
  document.exitPointerLock?.();
  document.querySelector('.bagPanel').style.minHeight = '';
  drawBag();
}
function closeBag() {
  if (state !== 'bag') return;
  bagFrom = null; resume();
  if (!TOUCH) setTimeout(() => { if (state === 'playing' && !input.locked) needClick = true; }, 400);
}
const nearPartner = () => [...remotes.values()].filter(r => !r.bot && !r.dead && Math.hypot(r.x - player.x, r.z - player.z) < 3)
  .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0];
const kg = w => (Math.round(w * 10) / 10).toFixed(1);
let bagTakeT = 0;
function holdBagSize() {
  const pn = document.querySelector('.bagPanel');
  pn.style.minHeight = Math.max(pn.offsetHeight, parseFloat(pn.style.minHeight) || 0) + 'px';
}
const wearBar = k => `<em class="wear${k < 0.3 ? ' low' : ''}"><u style="width:${Math.round(Math.max(0.04, k) * 100)}%"></u></em>`;
function drawBag() {
  if (!player) return;
  const pk = player.pack, w = pk.weight();
  const about = id => { const a = ARMOUR[id]; return a ? `<small>${pct(a.cut)} less harm${a.slow ? ` · ${pct(a.slow)} slower` : ''}${a.says ? ` · <b>${a.says}</b>` : ''}</small>` : ''; };
  const row = (id, n, acts, u) => `<li class="${id === WEAPON_ITEM[player.weapon] ? 'inHand' : ''}"><span class="ic">${ITEMS[id].icon}</span><span class="nm">${ITEMS[id].name}${about(id)}${u && wearing(id) ? wearBar(u[0] / wearing(id)) : ''}</span><b>${n}</b><i>${kg(ITEMS[id].w * n)} kg</i>${acts}</li>`;
  $('bagFrom').hidden = !bagFrom;
  if (bagFrom) {
    $('bagFromName').textContent = { chest: 'Chest', urn: 'Urn', remains: 'Remains of an adventurer', pack: 'Pack on the floor' }[bagFrom.kind];
    $('fromList').innerHTML = bagFrom.items.length ? bagFrom.items.map(([id, n, u]) => row(id, n,
      `<button data-take="${id}" data-n="${n}">Take</button>${n > 1 ? `<button data-take="${id}" data-n="1">1</button>` : ''}`, u)).join('') : '<li class="none">Empty</li>';
    $('takeAll').disabled = !bagFrom.items.length;
  }
  const pal = nearPartner();
  $('wornSum').textContent = armourCut(player.worn) ? `${pct(armourCut(player.worn))} less harm${armourSlow(player.worn) ? ` · ${pct(armourSlow(player.worn))} slower` : ''}` : '';
  $('wornList').innerHTML = SLOTS.map(slot => { const id = player.worn[slot], where = { head: 'Head', body: 'Body', legs: 'Legs' }[slot];
    return id ? `<li class="inHand"><span class="ic">${ITEMS[id].icon}</span><span class="nm">${ITEMS[id].name}${about(id)}</span><button data-off="${slot}">Take off</button></li>` : `<li class="none">${where}: nothing</li>`; }).join('');
  $('packList').innerHTML = pk.list().map(([id, n]) => {
    const it = ITEMS[id], use = it.kind === 'food' || it.kind === 'heal' || id === 'torch' || id === 'wood';
    const step = n > 10 ? Math.min(n, it.kind === 'ammo' || id === 'coin' ? 10 : 1) : 1;
    const arm = it.weapon, inHand = arm === player.weapon;
    return row(id, n, (it.slot ? `<button data-wear="${id}">Put on</button>` : '') + (arm ? `<button data-equip="${arm}" ${inHand ? 'disabled' : ''}>${inHand ? 'In hand' : 'Equip'}</button>` : '') + (use ? `<button data-use="${id}">${id === 'wood' ? 'Light a campfire' : 'Use'}</button>` : '') + (id === 'torch' ? '<button data-set="torch">Set up</button>' : '') + `<button data-drop="${id}" data-n="${step}">Drop${step > 1 ? ' ' + step : ''}</button>`
      + (pal ? `<button data-give="${id}" data-n="${step}">Give${step > 1 ? ' ' + step : ''}</button>` : ''), pk.left[id]);
  }).join('') || '<li class="none">Nothing</li>';
  $('bagWeight').textContent = `${kg(w)} / ${PACK.cap} kg`;
  $('bagWeight').classList.toggle('heavy', w > PACK.cap);
  const hid = secretsHere(); $('bagGold').textContent = `Treasure: ${pk.value()} gold${hid.length ? ` · Secrets on this floor: ${hid.filter(s => s.open).length} of ${hid.length}` : ''}`;
  $('bagNote').textContent = (w > PACK.cap ? `Heavy: you walk slower. You cannot carry more than ${PACK.max} kg. ` : '') + (pal ? `Give hands things to ${pal.name}.` : '');
  holdBagSize();
}
function takeItem(id, n) {
  const l = bagFrom; if (!l) return;
  bagTakeT = performance.now();
  const k = Math.min(n, player.pack.room(id));
  if (k <= 0) { $('bagNote').textContent = `Too heavy: you can carry at most ${PACK.max} kg. Drop something first.`; return; }
  if (isGuest()) { net.send({ t: 'take', id: l.id, item: id, n: k }); return; }
  const [got, left] = lootTake(l, id, k);
  if (got) addToPack(id, got, '', left);
}
function dropItem(id, n) {
  const [k, left] = player.pack.pull(id, n); if (!k) return;
  if (WEAPON_ITEM[player.weapon] === id) nextWeapon();
  const fx = Math.sin(player.face) * 0.6, fz = Math.cos(player.face) * 0.6, x = player.x + fx, z = player.z + fz, h = heightAt(level, x, z);
  if (isGuest()) net.send({ t: 'drop', x, z, h, items: [[id, k, left]] });
  else dropped(x, z, h, [[id, k, left]]);
  updateHUD(); drawBag();
}
// host: what somebody put down: weapons lie there as they are, the rest goes in a pack
function dropped(x, z, h, items) {
  const rest = items.filter(([k]) => !wearing(k) && !ARMOUR[k]); if (rest.length) lootDrop(x, z, h, rest);
  for (const [k, n, u] of items) if (wearing(k)) { const all = leftIn(k, n, u); for (const one of all) layArm(x, z, [k, 1, [one]]); } else if (ARMOUR[k]) for (let i = 0; i < Math.min(n, 9); i++) layArm(x, z, [k, 1]);
}
function giveItem(id, n) {
  const pal = nearPartner(); if (!pal) return;
  const [k, left] = player.pack.pull(id, n); if (!k) return;
  if (WEAPON_ITEM[player.weapon] === id) nextWeapon();
  if (isGuest()) net.send({ t: 'give', to: pal.id, item: id, n: k, u: left });
  else net.sendTo(pal.id, { t: 'gift', from: myId, item: id, n: k, u: left });
  logLine(`You give ${pal.name} ${k} ${ITEMS[id].name.toLowerCase()}`);
  updateHUD(); drawBag();
}
function takeAll() {
  if (!bagFrom) return;
  // the supplies first, then the treasure worth most for its weight
  const order = [...bagFrom.items].sort(([a], [b2]) => (ITEMS[a].kind === 'treasure') - (ITEMS[b2].kind === 'treasure') || (ITEMS[b2].value || 0) / ITEMS[b2].w - (ITEMS[a].value || 0) / ITEMS[a].w);
  for (const [id, k] of order) takeItem(id, k);
}
$('bag').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const n = +b.dataset.n || 1;
  if (b.dataset.take) takeItem(b.dataset.take, n);
  else if (b.dataset.equip) { setWeapon(b.dataset.equip); drawBag(); }
  else if (b.dataset.wear) putOn(b.dataset.wear);
  else if (b.dataset.off) takeOff(b.dataset.off);
  else if (b.dataset.use === 'wood' || b.dataset.set) { const k = b.dataset.set ? 'torch' : 'camp'; if (!bagFrom) closeBag(); setFire(k); if (state === 'bag') drawBag(); }
  else if (b.dataset.use) useItem(b.dataset.use);
  else if (b.dataset.drop) dropItem(b.dataset.drop, n);
  else if (b.dataset.give) giveItem(b.dataset.give, n);
  else if (b.id === 'takeAll' && bagFrom) takeAll(); else if (b.id === 'bagClose' && performance.now() - bagTakeT > 450) closeBag();     // (not a double-click on Take)
});

// ---- the camp at the cave mouth: pack for the descent
function openCamp() {
  campPack = savedOutfit();
  setState('camp');
  document.exitPointerLock?.();
  drawCamp();
}
let campPack = {};
function drawCamp() {
  const { pack: pk } = packed(campPack), w = pk.weight();
  $('campList').innerHTML = Object.entries(OUTFIT.limits).filter(([, lim]) => lim > 0).map(([id, lim]) => {
    const it = ITEMS[id], n = campPack[id] || 0, weapon = it.kind === 'weapon' || it.kind === 'armour';
    const step = id === 'bolt' ? 5 : 1;
    const ctl = weapon ? `<label class="tog"><input type="checkbox" data-wpn="${id}" ${n ? 'checked' : ''}> ${it.slot ? 'wear it' : 'take it'}</label>`
      : `<button data-less="${id}" data-n="${step}" ${n ? '' : 'disabled'}>−</button><b>${n}</b><button data-more="${id}" data-n="${step}" ${n < lim ? '' : 'disabled'}>+</button>`;
    return `<li class="${weapon ? 'wpn' : ''}"><span class="ic">${it.icon}</span><span class="nm">${it.name}</span><span class="ctl">${ctl}</span><i>${kg(it.w * n)} kg</i></li>`;
  }).join('');
  $('campWeight').textContent = `${kg(w)} kg packed · walk freely up to ${PACK.cap} kg (treasure needs room too) · at most ${PACK.max} kg`;
  const bar = $('campBar'); bar.style.width = Math.min(100, w / PACK.max * 100) + '%'; bar.classList.toggle('heavy', w > PACK.cap);
  $('campCap').style.left = (PACK.cap / PACK.max * 100) + '%';
  const armed = ['crossbow', 'sword', 'dagger'].some(k => campPack[k]);
  $('campGo').disabled = !armed || w > PACK.max;
  $('campGo').textContent = armed ? (floor.depth > 1 ? 'Go on' : 'Enter the graveyard') : 'Take a weapon';
}
$('campList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.dataset.less || b.dataset.more, n = +b.dataset.n || 1, lim = OUTFIT.limits[id];
  campPack[id] = Math.max(0, Math.min(lim, (campPack[id] || 0) + (b.dataset.more ? n : -n)));
  drawCamp();
});
$('campList').addEventListener('change', e => { const id = e.target.dataset.wpn; if (id) { campPack[id] = e.target.checked ? 1 : 0; drawCamp(); } });
$('campGo').onclick = () => {
  campPack = clampOutfit(campPack);
  localStorage.setItem(outfitKey, JSON.stringify(campPack));
  Object.assign(player, packed(campPack)); makeSelf();
  player.torchFuel = TORCH_BURN; player.food = 100;
  readyWeapon(); updateHUD();
  begin();
  arrived();
};
// solo, host and guests alike: an expedition starts at the camp, a deathmatch straight in
const enterGame = () => { if (exped() && !rushMode) openCamp(); else begin(); };

const allPlayers = () => [player, ...remotes.values()];
const world = () => { const players = allPlayers(); return { level, player, players, flowFor, others: [...players, ...skeletons], events, debris, t: stats.t, raised: nec => skeletons.filter(s => s.raisedBy === nec.id && !s.body.dead).length }; };
let events = [];

// ------------------------------------------------------------------ shooting
// a direction in the camera's frame, turned by the free-aim offset: where the weapon actually points
let freeAim = true;
const _aimM = new Matrix(), _aimV = new Vector3();
function aimDir(x = 0, y = 0, z = 1) {
  Matrix.RotationYawPitchRollToRef(input.free.x, input.free.y, 0, _aimM);
  Vector3.TransformNormalToRef(new Vector3(x, y, z), _aimM, _aimV);
  return camera.getDirection(_aimV).normalize();
}
// in third person the camera sits behind you: find what the crosshair is on (ignoring anything between the camera
// and you), then shoot from your own eye towards it. First person: straight from the camera.
// eye height follows the model size (a smaller body sees from lower down)
const eyeAt = ck => { const e = myEyes(); return (e.stand + (e.crouch - e.stand) * ck) * BODY; };
const eyeFwd = ck => { const e = myEyes(); return (e.fwd + (e.cfwd - e.fwd) * ck) * BODY; };      // crouching leans the head forward
function eyePos() { const f = eyeFwd(player.crouchK || 0); return new Vector3(player.x + Math.sin(player.face) * f, player.h + eyeAt(player.crouchK || 0), player.z + Math.cos(player.face) * f); }
function shotFrom(dir, range) {
  const cam = camera.globalPosition;
  if (!view3) return { origin: cam.clone(), dir };
  const eye = eyePos(), L = player.lock;
  if (L && !player.aiming) { const d = new Vector3(L.x, L.h + chestOf(L), L.z).subtract(eye); return { origin: eye, dir: d.normalize() }; }
  const skip = Math.max(0, Vector3.Dot(eye.subtract(cam), dir));
  const o = cam.add(dir.scale(skip));
  const hit = scene.pickWithRay(new Ray(o, dir, range), shotPred);
  const tgt = hit?.hit ? hit.pickedPoint : o.add(dir.scale(range));
  const d = tgt.subtract(eye);
  return { origin: eye, dir: d.lengthSquared() > 1e-4 ? d.normalize() : dir };
}
function fire() {
  const S = SHOTS[player.weapon], item = WEAPON_ITEM[player.weapon]; if (!S) return;
  if (player.reload > 0 || player.dead) return;
  if (exped()) {
    // each shot takes a bolt from the pack; out of fire bolts, the plain ones
    if (player.boltKind === 'fire' && !player.pack.has('fire')) { player.boltKind = 'bolt'; showWeapon(); logLine('Nothing left that burns'); }
    if (!player.pack.take(player.boltKind === 'fire' ? 'fire' : 'bolt')) { if (time - (player.dryT || -9) > 1) { player.dryT = time; logLine('Out of bolts and arrows!'); sound.click?.(); } return; }
    updateHUD();
  }
  player.reload = S.reload; player.recoil = 1; stats.shots++; player.firedT = time;
  if (player.weapon === 'longbow') sound.loose(); else sound.twang();
  const { origin, dir } = shotFrom(aimDir(), S.range);
  const ray = new Ray(origin, dir, S.range);
  const pick = scene.pickWithRay(ray, shotPred);
  // the noise wakes anything nearby
  if (isHost()) wakeNear(player.x, player.z, S.noise);
  if (net) net.send({ t: 'fire', w: player.weapon, id: myId, x: player.x, z: player.z });
  // a fire bolt is seen to fly: what it hits is decided now, but it lands when it gets there
  if (player.boltKind === 'fire') {
    const to = pick?.hit ? pick.pickedPoint : origin.add(dir.scale(S.range));
    const end = !pick?.hit ? 'none' : pick.pickedMesh.metadata.pick !== 'world' ? 'flesh' : 'wall';
    const from = boltStart(origin, dir);
    launchFire(from, to, end, () => boltLands(pick, dir, S), end === 'flesh' ? pick.pickedMesh : null);
    if (net) net.send({ t: 'fbolt', o: [from.x, from.y, from.z], p: [to.x, to.y, to.z], end });
    wearOut(item);
    return;
  }
  boltLands(pick, dir, S);
  wearOut(item);
}
function boltLands(pick, dir, S) {
  const w = player.boltKind === 'fire' ? 'fire' : S.w;
  if (!pick?.hit) return;
  const pt = pick.pickedPoint;
  if (pick.pickedMesh.metadata.pick === 'player') { const { pid, zone } = pick.pickedMesh.metadata; pvpHit(pid, S.w, [[zone, S.dmg]], dir, pt); return; }
  if (pick.pickedMesh.metadata.pick === 'zone' && pick.pickedMesh.metadata.sk.body.dead) return;   // it died while the bolt flew
  if (pick.pickedMesh.metadata.pick === 'zone') {
    const { zone, sk } = pick.pickedMesh.metadata;
    if (isGuest()) {
      // the host decides the damage; show the impact straight away so it feels instant
      fleshFx(sk, pt, 18, dir, 'bow'); hitSound(sk, pt, zone === 'head'); flinch(sk, zone, dir);
      net.send({ t: 'hit', w, sk: sk.id, zone, dir: [dir.x, dir.y, dir.z], pt: [pt.x, pt.y, pt.z] });
    } else authHit(myId, sk, zone, dir, pt, DMG[w], { w });
  } else {
    const b = stickBolt(pt, dir, true);
    if (b && player.boltKind !== 'fire') b.mine = true;     // yours to pull out again
    if (net) net.send({ t: 'bolt', p: [pt.x, pt.y, pt.z], d: [dir.x, dir.y, dir.z] });
  }
}
// ------------------------------------------------------------------ sword and shield
function attack() {
  if (isMelee(player.weapon)) swingSword(); else fire();
}
function swingSword() {
  if (player.dead || player.swing > 0 || player.swap > 0) return;
  // a blow from behind the shield: it swings aside for the stroke (no blocking meanwhile) and comes back up after,
  // too late for a perfect block
  if (player.blocking) { player.blocking = false; player.noPerfect = true; }
  player.swingKind = strokeOf(player.weapon, player.swordMode);
  player.whirl = false; player.swing = attackOf(player.weapon, player.swingKind).time; player.swung = false; stats.swings++; player.swingT = time;
  sound.swing();
  if (net) net.send({ t: 'swing', id: myId, k: player.swingKind === 'stab' ? 1 : 0 });
}
// how high above its feet the middle of a foe is
const chestOf = f => f.kind === 'spider' ? 0.45 : f.kind === 'bat' ? 0.2 : 1.1 * (f.st?.scale || 1);
const angleOf = d => Math.atan2(Math.sin(d), Math.cos(d));
// third person: which way a blow goes that you strike towards `yaw`: at the nearest foe within reach, not too far off that way
function strikeAt(yaw) {
  const reach = attackOf(player.weapon, strokeOf(player.weapon, player.swordMode)).reach + 0.9; let best = null, least = 9;
  const foes = [...skeletons.filter(k => !k.body.dead), ...[...remotes.values()].filter(r => !r.dead && canHurt(myId, r.id))];
  for (const f of foes) {
    const dx = f.x - player.x, dz = f.z - player.z, d = Math.hypot(dx, dz); if (d > reach || Math.abs(f.h - player.h) > 1.6) continue;
    const a = Math.atan2(dx, dz), off = Math.abs(angleOf(a - yaw)); if (off > 1.25) continue;
    if (d / reach + off * 0.7 < least) { least = d / reach + off * 0.7; best = a; }
  }
  return best ?? yaw;
}
// ------------------------------------------------------------------ duels (the rules: duel.js)
const foesOf = () => [...skeletons.filter(k => !k.body.dead && k.state !== 'dormant'), ...[...remotes.values()].filter(r => !r.dead && canHurt(myId, r.id))];
const seesFoe = f => lineOfSight(level, player.x, player.z, f.x, f.z);
function toggleLock() {
  if (player.dead) return; if (!view3) { logLine('Lock on: only seen from behind (V)'); return; }
  player.lock = player.lock ? null : pickFoe(player, foesOf(), input.yaw, seesFoe); player.blindT = 0; player.flick = 0;
  if (player.lock) sound.draw?.(); else input.yaw = player.camYaw ?? input.yaw;
}
// a hop to the side or a flip backwards; false: not now
function hop(cmd, lx, lz) {
  const H = DUEL.hop; if (!player.lock || !player.grounded || player.climb || stats.t < (player.hopT || 0) || player.stam < H.cost || player.winded) return false;
  const back = cmd.forward < -0.4 && Math.abs(cmd.strafe) < 0.75, side = Math.abs(cmd.strafe) > 0.4; if (!back && !side) return false;
  // (measured from the foe, so that hopping sideways goes round it)
  const s = Math.sign(cmd.strafe), dx = back ? -lx : lz * s, dz = back ? -lz : -lx * s, v = back ? H.back : H.side;
  player.dodge = { t: 0, dx: dx * v, dz: dz * v, back, past: new Set(skeletons.filter(k => k.state === 'strike' && k.struck).map(k => k.id)) };
  player.vy = H.up; player.grounded = false; player.stam -= H.cost; player.restT = stats.t + 0.4; player.swing = 0; player.charge = 0; player.whirl = false; sound.jump(); return true;
}
function duelTick(dt, cmd) {
  const L = player.lock, f = player.flurry;
  if (L) {
    const d = Math.hypot(L.x - player.x, L.z - player.z); player.blindT = seesFoe(L) ? 0 : (player.blindT || 0) + dt;
    if (L.body ? L.body.dead : L.dead || !remotes.has(L.id)) { player.lock = pickFoe(player, foesOf().filter(k => Math.hypot(k.x - player.x, k.z - player.z) < 8), input.yaw, seesFoe); }
    else if (d > DUEL.lose || player.blindT > DUEL.blind || !view3 || L.body && !skeletons.includes(L)) player.lock = null;
  }
  const h = player.dodge;
  if (h) {
    h.t += dt;
    if (!h.won) { const sk = skeletons.find(k => !h.past.has(k.id) && blowFalls(k, h.from ||= { x: player.x, z: player.z, h: player.h })); if (sk) { h.won = true; startFlurry(sk); } }
    if (h.t >= DUEL.hop.time && player.grounded || h.t > 1.2) { player.dodge = null; player.hopT = stats.t + DUEL.hop.wait; }
  }
  if (f) {
    f.t -= dt; if (f.t <= 0 || f.sk.body.dead) { player.flurry = null; player.dash = null; document.body.classList.remove('flurry'); }
    else if (cmd.firePressed && !player.dodge && isMelee(player.weapon) && Math.hypot(f.sk.x - player.x, f.sk.z - player.z) > DUEL.flurry.stop + 0.2) player.dash = { t: 0 };
  }
}
function startFlurry(sk) {
  const F = DUEL.flurry; player.flurry = { sk, t: sk.boss ? F.boss : F.time }; player.lock = sk; slowFoe(sk); if (isGuest()) net.send({ t: 'slow', sk: sk.id });
  sound.block(true); document.body.classList.add('flurry'); logLine(player.flurried ? 'Flurry!' : 'Just in time: strike!'); player.flurried = true;
}
function slowFoe(sk) { sk.slowT = sk.boss ? DUEL.flurry.boss : DUEL.flurry.time; }
// a blow held back: let go, and you whirl round
function chargeTick(dt, cmd) {
  const W = DUEL.whirl, can = view3 && isMelee(player.weapon) && player.weapon !== 'fist' && !player.climb && !player.blocking && !player.dodge && !player.flurry && player.swap <= 0 && !player.winded && player.stam > 0.02;
  if (can && cmd.fire && player.swing <= 0) { player.charge = (player.charge || 0) + dt; if (player.charge > W.hold) { player.stam = Math.max(0, player.stam - W.drain * dt); player.restT = stats.t + 0.4; } return; }
  const full = player.charge > W.hold; player.charge = 0;
  if (full && can && !cmd.fire && player.stam >= W.cost * 0.5) { player.stam = Math.max(0, player.stam - W.cost); player.restT = stats.t + 0.6; swingSword(); player.whirl = player.swing > 0; }
}
// third person: leave the camera alone for a moment and it swings round behind you as you run (not when you run towards it)
function followCam(dt, mx, mz, ml) {
  if (Math.abs(input.yaw - (player.camYaw ?? 9)) > 1e-4 || Math.abs(input.pitch - (player.camPitch ?? 9)) > 1e-4) player.lookT = stats.t;
  const L = player.lock;
  if (L && !player.aiming) {
    // it keeps the foe in view, over your shoulder; a flick to the side goes on to the next one
    player.flick = (player.flick || 0) * Math.max(0, 1 - dt * 5) + (player.camYaw === undefined ? 0 : angleOf(input.yaw - player.camYaw));
    if (Math.abs(player.flick) > 0.45) { const next = pickFoe(player, foesOf(), input.yaw, seesFoe, L, Math.sign(player.flick)); player.flick = 0; if (next) { player.lock = next; sound.draw?.(); } }
    const d = Math.hypot(L.x - player.x, L.z - player.z), k = Math.min(1, dt * 7), tilt = Math.max(-0.35, Math.min(0.6, Math.atan2(player.h + TP.height - L.h - chestOf(L), Math.max(d, 1.5)) * 0.6 + 0.12));
    input.yaw = (player.camYaw ?? input.yaw) + angleOf(Math.atan2(L.x - player.x, L.z - player.z) - (player.camYaw ?? input.yaw)) * k; input.pitch = (player.camPitch ?? input.pitch) + (tilt - (player.camPitch ?? input.pitch)) * k;
  } else if (stats.t - (player.lookT ?? 0) > TP.wait && !player.aiming && !player.blocking && player.swing <= 0) {
    if (ml > 0.3 && !player.climb) input.yaw += Math.sin(Math.atan2(mx, mz) - input.yaw) * TP.swing * Math.min(1, Math.hypot(player.vx, player.vz) / P.run) * dt;
  }
  player.camYaw = input.yaw; player.camPitch = input.pitch;
}
// the moment the blade comes across: a fan of short rays finds what it cuts
function swordBlow() {
  // third person: the blade sweeps the way your body faces, from your eye
  const origin = view3 ? eyePos() : camera.globalPosition.clone();
  // (and down, or up, at the foe before you: a goblin is only waist high)
  let tip = 0;
  if (view3 && !player.whirl) {
    const away = k => Math.hypot(k.x - player.x, k.z - player.z);
    const near = foesOf().filter(k => away(k) < 3.6 && Math.abs(angleOf(Math.atan2(k.x - player.x, k.z - player.z) - player.face)) < 0.5).sort((a, b) => away(a) - away(b))[0];
    if (near) tip = Math.max(-0.5, Math.min(1.1, Math.atan2(origin.y - near.h - chestOf(near), Math.max(0.5, away(near)))));
  }
  const look = (x, y0, z0) => {
    if (!view3) return camera.getDirection(new Vector3(x, y0, z0)).normalize();
    const y = y0 * Math.cos(tip) - z0 * Math.sin(tip), z = z0 * Math.cos(tip) + y0 * Math.sin(tip);
    return new Vector3(x * Math.cos(player.face) + z * Math.sin(player.face), y, z * Math.cos(player.face) - x * Math.sin(player.face)).normalize();
  };
  const fwd = look(0, 0, 1);
  const pred = shotPred;
  let wallHit = null, wallDoor;
  const SW = attackOf(player.weapon, player.swingKind), item = WEAPON_ITEM[player.weapon], struck = new Set();
  // straight ahead first, then a little either side, then low (for crawlers); a stab: only along the point. A greatsword goes
  // on through to the next
  const fan = player.whirl ? ROUND : SW.fan, most = player.whirl ? DUEL.whirl.most : SW.most || 1;
  for (const [dy, dp] of fan) {
    const d = look(Math.sin(dy), -Math.sin(dp), Math.cos(dy) * Math.cos(dp));
    const pick = scene.pickWithRay(new Ray(origin, d, SW.reach), pred);
    if (!pick?.hit) continue;
    const pt = pick.pickedPoint;
    if (pick.pickedMesh.metadata.pick === 'player') {
      const { pid, zone } = pick.pickedMesh.metadata;
      if (struck.has('p' + pid)) continue; struck.add('p' + pid);
      pvpHit(pid, SW.w, [[zone, SW.dmg]], fwd, pt);
      player.shake = Math.max(player.shake, 0.08);
      if (struck.size < most) continue;
      break;
    }
    if (pick.pickedMesh.metadata.pick === 'zone') {
      const { zone, sk } = pick.pickedMesh.metadata;
      if (struck.has(sk.id)) continue; struck.add(sk.id);
      if (isGuest()) {
        fleshFx(sk, pt, 18, fwd, SW.w); hitSound(sk, pt, zone === 'head'); flinch(sk, zone, fwd);
        net.send({ t: 'hit', w: SW.w, sk: sk.id, zone, dir: [fwd.x, fwd.y, fwd.z], pt: [pt.x, pt.y, pt.z] });
      } else authHit(myId, sk, zone, fwd, pt, SW.dmg, { w: SW.w });
      player.shake = Math.max(player.shake, 0.08);
      if (struck.size < most) continue;
      break;
    }
    if (dy === 0 && dp === 0) { wallHit = pt; wallDoor = pick.pickedMesh.metadata.door; }
  }
  if (struck.size) { if (item) wearOut(item); return; }
  if (wallHit) { stoneChips(wallHit, 8); sound.clang(wallHit); player.shake = 0.12; if (item) wearOut(item); if (wallDoor !== undefined && land.world.doors[wallDoor]?.how === 'crack') doorBlow(wallDoor, HEAVY[SW.w] || 1); }
}
function setWeapon(w) {
  if (player.dead || player.weapon === w) return;
  if (!hasWeapon(w)) { if (WEAPON_ITEM[w]) logLine(`You have no ${ITEMS[WEAPON_ITEM[w]].name.toLowerCase()}`); return; }
  player.weapon = w; player.swing = 0; player.swap = 0.3; player.reload = 0; player.blocking = false;
  sound.draw();
  showWeapon();
}
function showWeapon() {
  const w = player.weapon, melee = isMelee(w), guard = shieldArm(w) && hasShield();
  $('tBlock').textContent = melee ? 'BLOCK' : 'AIM';     // hold: shield up, or aim
  $('tBlock').hidden = melee && !guard;
  $('tFire').textContent = melee ? w === 'fist' ? 'PUNCH' : strokeOf(w, 'slash') === 'stab' ? 'THRUST' : 'SWING' : 'FIRE';
  const two = melee && Object.keys(MELEE[w]).length > 1, stab = player.swordMode === 'stab', fireB = player.boltKind === 'fire';
  $('tBolt').hidden = melee && !two;
  $('tBolt').textContent = melee ? stab ? 'STAB' : 'SLASH' : fireB ? '🔥 FIRE' : 'PLAIN'; $('tBolt').classList.toggle('down', melee ? stab : fireB);
  drawArms();
}
// the weapons you carry along the bottom (and on the phone's ⇄ button the one in hand), each with how much is left in it
let armsHtml = '';
function drawArms() {
  const ex = exped() && player.pack, pk = player.pack, w = player.weapon, state = id => ex && id ? wearBar(pk.state(id)) : '';
  const bits = WEAPONS.filter(hasWeapon).map(k => {
    const id = WEAPON_ITEM[k], n = ex && id ? pk.count(id) : 1, on = k === w;
    const more = !on ? '' : isMelee(k) ? Object.keys(MELEE[k]).length > 1 ? ` · ${player.swordMode}` : '' : player.boltKind === 'fire' ? ' · fire' : '';
    const ammo = ex && SHOTS[k] ? `<i>${pk.count('bolt')}${pk.count('fire') ? ' · 🔥' + pk.count('fire') : ''}</i>` : '';
    return `<span class="${on ? 'on' : ''}">${id ? WEAPONS.indexOf(k) + 1 + ' · ' : ''}${id ? ITEMS[id].name : 'Bare hands'}${n > 1 ? ' ×' + n : ''}<b>${more}</b>${ammo}${state(id)}</span>`;
  });
  if (ex && pk.has('shield')) bits.push(`<span class="${shieldArm(w) ? 'on' : ''}">Shield${pk.count('shield') > 1 ? ' ×' + pk.count('shield') : ''}${state('shield')}</span>`);
  const html = bits.join(''); if (html === armsHtml) return; armsHtml = html;
  $('weapon').innerHTML = html;
  const id = WEAPON_ITEM[w]; $('tSwap').innerHTML = `<span>⇄ ${id ? ITEMS[id].icon : '✊'}</span>${state(id)}`;
}
// is this player holding the shield up towards the attacker?
function shieldBlocks(p, sk) {
  const up = p === player ? player.blocking : p.blk === 1;   // (2 means aiming)
  if (!up || p.dead) return null;
  let d = Math.atan2(sk.x - p.x, sk.z - p.z) - (p === player ? player.face : p.yaw);
  while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  if (Math.abs(d) > SHIELD.arc) return null;
  const held = p === player ? player.blockT : stats.t - (p.blkSince ?? -9);
  return { perfect: held < SHIELD.perfect * (hasPower(p.worn, 'parry') ? 1.6 : 1) };
}
function blockedMe(perfect, dmg) {
  player.shieldKick = 1; player.shake = perfect ? 0.1 : 0.18; stats.blocks++;
  sound.block(perfect);
  if (!perfect) { wearOut('shield'); if (!hasShield()) { player.blocking = false; showWeapon(); } }      // (a perfect block costs it nothing)
  logLine(perfect ? 'Perfect block — it reels back!' : `Blocked${dmg ? ` (−${dmg})` : ''}`);
  if (dmg) { const v = $('vignette'); v.classList.remove('hurt'); void v.offsetWidth; v.classList.add('hurt'); }
  updateHUD();
}

function stickBolt(pt, dir, loud) {
  stoneChips(pt);
  sound.stoneHit(pt);
  const b = boltTpl.clone('stuck'); b.setEnabled(true);
  b.position = pt.subtract(dir.scale(0.12));
  b.lookAt(pt.add(dir));
  b.freezeWorldMatrix();
  stuck.push(b);
  if (stuck.length > 40) stuck.shift().dispose();
  return b;
}
// gunfire wakes skeletons within a few cells
// a ledge in front of you, higher than a step but within reach of your hands: start pulling up onto it
function tryClimb(fx, fz) {
  const d = player.r + JUMP.probe, px = player.x + fx * d, pz = player.z + fz * d;
  const top = heightAt(level, px, pz), rise = top - player.h;
  if (rise <= STEP * 0.5 || rise > JUMP.reach) return;
  if (blocked(level, px, pz, player.r, top, [...skeletons, ...remotes.values()], player)) return;   // no room up there
  player.mantle = { t: 0, h0: player.h, h1: top, x0: player.x, z0: player.z, x1: px, z1: pz };
  player.vy = 0; sound.climb();
}
// the climb itself: up first, then over the edge
function climbTick(dt) {
  const m = player.mantle;
  m.t = Math.min(1, m.t + dt / JUMP.climb * (hasPower(player.worn, 'climb') ? 1.8 : 1));
  const up = Math.min(1, m.t / 0.6), over = Math.max(0, (m.t - 0.35) / 0.65);
  player.h = m.h0 + (m.h1 - m.h0) * (1 - (1 - up) ** 2);
  player.x = m.x0 + (m.x1 - m.x0) * over; player.z = m.z0 + (m.z1 - m.z0) * over;
  player.vx = player.vz = player.vy = 0;
  if (m.t >= 1) { player.mantle = null; player.h = m.h1; player.grounded = true; }
}
// what you stand on: the floor, or a rock shelf up on a wall
function stand(dt) {
  const f = floorUnder(level, player.x, player.z, player.h), g = heightAt(level, player.x, player.z);
  if (f > g + 0.01 && player.h <= f + 0.06 && !(player.vy > 0)) { const impact = -(player.vy || 0); player.h = f; player.vy = 0; player.grounded = true; return impact; }
  const v = player.vy, h0 = player.h, impact = settle(level, player, dt);
  if (f > g + 0.01 && h0 >= f && player.h < f) { player.h = f; player.vy = 0; player.grounded = true; return -v; }      // (came down onto the shelf)
  return impact;
}
// ------------------------------------------------------------------ climbing walls (the rules: climb.js)
const climbSpeed = () => (hasPower(player.worn, 'climb') ? 1.5 : 1) * (1 - armourSlow(player.worn) * 2) * (exped() && player.pack && !rushMode ? loadSpeed(player.pack.weight()) : 1);
const climbCost = () => hasPower(player.worn, 'climb') ? 0.55 : 1;
// pushing against a wall you cannot walk through: after a moment (at once in mid-air) you take hold of it
function wallStart(cmd, dt, mx, mz, ml, moved) {
  const go = level.free && ml > 0.5 && (view3 || cmd.forward > 0.5) && !player.blocking && !player.aiming && player.swing <= 0 && !cmd.crouch && stats.t > (player.letGo || 0);
  if (!go || moved > ml * P.walk * dt * 0.45) { player.push = Math.max(0, (player.push || 0) - dt * 2); return; }
  const l = Math.hypot(mx, mz), s = canClimb(level, player, mx / l, mz / l); if (!s) { player.push = 0; return; }
  player.push = (player.push || 0) + dt * (player.grounded ? 1 : 3); if (player.push < CLIMB.push) return;
  if (s === 'slick') { if (stats.t > (player.slickT || 0)) { player.slickT = stats.t + 6; logLine('Too smooth to climb'); } return; }
  if (player.stam < CLIMB.need) return;
  if (!player.climbSaid) { player.climbSaid = true; logLine(`Climbing: forward goes up, ${TOUCH ? 'JUMP' : 'Space'} leaps, back and ${TOUCH ? 'JUMP' : 'Space'} lets go`); }
  player.climb = { nx: s.nx, nz: s.nz, hop: 0, way: 0 }; player.push = 0; player.grounded = false; player.vx = player.vz = player.vy = 0; player.crouch = false; input.touchCrouch = false; player.gotArm = null; sound.climb();
}
function letGo(off = 0) {
  const c = player.climb; if (!c) return; player.climb = null; player.letGo = stats.t + 0.5; player.vy = off ? 2.5 : 0; player.vx = c.nx * off; player.vz = c.nz * off; player.grounded = false;
}
function wallTick(cmd, dt, mx, mz) {
  const c = player.climb, k = climbSpeed(), cost = climbCost(), h0 = player.h, x0 = player.x, z0 = player.z;
  player.crouch = false; player.vx = player.vz = player.vy = 0;
  if (cmd.crouch) { input.touchCrouch = false; letGo(); return; }
  // the stick: up and down the wall, and along it (to your right as you look, whichever way that is)
  const rx = Math.cos(cmd.yaw), rz = -Math.sin(cmd.yaw), along = rx * -c.nz + rz * c.nx, side = Math.abs(cmd.strafe) > 0.15 ? cmd.strafe * (along < -0.3 ? -1 : 1) : 0;
  let up = Math.abs(cmd.forward) > 0.15 ? cmd.forward : 0;
  if (cmd.jump) {
    if (cmd.forward < -0.3 || !up && !side) { letGo(cmd.forward < -0.3 ? 3.2 : 0.6); sound.jump(); return; }
    if (c.hop <= 0 && player.stam > 0.04) { c.hop = CLIMB.hopT; c.hx = side; c.hy = Math.max(0, up); player.stam -= CLIMB.hop * cost; sound.jump(); }
  }
  let r;
  if (c.hop > 0) { c.hop -= dt; const q = CLIMB.hopUp / CLIMB.hopT; r = climbStep(level, player, c.hy * q / CLIMB.up, c.hx * q / CLIMB.side, dt, 1); }
  else { r = climbStep(level, player, up, side, dt, k); player.stam -= dt * cost * (up || side ? CLIMB.move : CLIMB.hang); }
  if (r.shelf) {
    player.climb = null; player.mantle = { t: 0, h0: player.h, h1: r.shelf.h, x0: player.x, z0: player.z, x1: r.x, z1: r.z }; player.landed = 0.6; sound.climb(); return;
  }
  if (r === 'over' || r === 'ground') { player.climb = null; player.grounded = true; player.letGo = stats.t + 0.4; return; }
  if (r === 'lost') { if (up > 0) tryClimb(-c.nx, -c.nz); if (player.mantle) player.climb = null; else letGo(); return; }
  const s = surface(level, player); if (s) { const q = Math.min(1, dt * 10); c.nx += (s.nx - c.nx) * q; c.nz += (s.nz - c.nz) * q; const l = Math.hypot(c.nx, c.nz) || 1; c.nx /= l; c.nz /= l; }
  // hand over hand
  const w0 = c.way; c.way += Math.hypot(player.h - h0, player.x - x0, player.z - z0); if (Math.floor(c.way / 0.55) !== Math.floor(w0 / 0.55)) sound.step(false, false);
  if (player.stam <= 0) { player.stam = 0; letGo(); logLine('Your arms give out!'); }
}
// the ring by the crosshair: how long your arms will hold. It fills again on your feet
let ringShown = null;
function stamTick(dt) {
  if (player.running) {
    player.stam = Math.max(0, player.stam - dt / RUN.last * (1 + armourSlow(player.worn) * 2)); player.restT = stats.t + 0.35;
    if (player.stam <= 0 && !player.winded) { player.winded = true; logLine('Out of breath'); }
  }
  if (player.winded && player.stam >= RUN.again) player.winded = false;
  if (!player.running && !player.climb && !player.mantle && player.grounded && stats.t > Math.max(player.letGo || 0, player.restT || 0)) player.stam = Math.min(1, player.stam + dt / CLIMB.rest);
  const s = player.stam ?? (player.stam = 1), on = s < 0.995 || !!player.climb, key = on ? Math.round(s * 60) : -1; if (key === ringShown) return; ringShown = key;
  const el = $('stam'); el.hidden = !on; el.style.setProperty('--k', (s * 360).toFixed(0) + 'deg'); el.classList.toggle('low', s < 0.28 || !!player.winded);
}
// can the dead see you? a lit torch or a wall torch close by gives you away
function isLit(p) {
  if (p.torch !== false || p.dead || (p.litT || 0) > stats.t) return true;
  for (const t of built.torches) { const tp = t.light.position; if (Math.hypot(tp.x - p.x, tp.z - p.z) < TORCH.wallNear) return true; }
  return false;
}
function toggleTorch(want = !player.torch, quiet = false) {
  if (player.dead || want === player.torch) return;
  if (want && exped() && player.torchFuel <= 0) {
    if (!player.pack.take('torch')) { logLine('No torches left'); return; }
    player.torchFuel = TORCH_BURN; updateHUD();
  }
  player.torch = want;
  sound.swing();
  if (!quiet) logLine(player.torch ? 'Torch lit' : 'Torch put away — the dead won\'t see you unless you get close', true);
  $('tTorch').classList.toggle('down', !player.torch);
}
function wakeNear(x, z, cells = 4) {
  cells *= Math.round(3 / CELL);
  const pc = cellOf(x, z), w = world();
  for (const sk of skeletons) {
    const sc = cellOf(sk.x, sk.z);
    if (Math.abs(sc.c - pc.c) + Math.abs(sc.r - pc.r) <= cells) wake(sk, w);
  }
}
// host (or solo): apply a hit, show it, and tell the guests
function authHit(by, sk, zone, dir, pt, dmg = BOLT.dmg, opts = {}) {
  if (!sk || sk.body.dead) return null;
  const w = world();
  // a dagger in one that has not noticed anyone
  const sneak = opts.w === 'dagger' && !sk.boss && (sk.state === 'dormant' || sk.state === 'idle');
  const res = hitSkeleton(sk, zone, sneak ? dmg * SNEAK : dmg, dir, w, opts.w || 'sword');
  if (!res) return null;
  if (sneak) res.sneak = 1;
  res.w = opts.w || 'sword';
  showImpact(by, sk, res, dir, pt, w, opts);
  if (net) net.send({ t: 'hitres', by, q: opts.quiet ? 1 : 0, sk: sk.id, res, part: sk.body.parts[zone], hp: sk.body.hp, armor: sk.body.armor, dir: [dir.x, dir.y, dir.z], pt: [pt.x, pt.y, pt.z] });
  if (res.killed && sk.kind === 'bloater') burst(sk);
  flushEvents();
  return res;
}
function showImpact(by, sk, res, dir, pt, w, opts = {}) {
  const mine = by === myId;
  const zombie = !BONES.has(sk.kind);
  if (res.armor) {
    // the blow rang off plate: sparks and a clang, little or no blood
    sparks(pt, res.armorBroke ? 26 : 12); sound.clang(pt);
    if (res.armorBroke) { if (isGuest()) breakPlate(sk, res.zone, dir, w); if (mine) logLine(`The ${res.zone === 'head' ? 'helmet' : 'breastplate'} comes off!`); }
    if (isGuest() && !res.killed && !mine) flinch(sk, res.zone, dir);
  } else if (!(isGuest() && mine)) { fleshFx(sk, pt, res.killed ? 40 : 18, dir, res.w); hitSound(sk, pt, res.zone === 'head'); if (isGuest() && !res.killed) flinch(sk, res.zone, dir); }
  else if (res.killed) fleshFx(sk, pt, 30, dir, res.w);
  if (zombie && !res.armor && sk.kind !== 'knight' && Math.random() < 0.7) blood.wound(sk, res.zone, pt, BLEEDS[sk.kind]);
  if (res.severed) { if (zombie) { sound.squelch(pt); fleshFx(sk, pt, 30, dir, 'sword'); } else sound.crack(pt); if (isGuest()) sever(sk, res.zone, dir, w); }
  if (res.killed) {
    killSkeleton(sk, res, dir, w);
    if (zombie) {
      sound.squelch(pt); setTimeout(() => sound.thud(sk), 450);
      // the pool spreads where the body comes to rest: a little way along the fall
      const sc = sk.root.scaling.y, f = sk.dying?.fwd ?? 1, fx = Math.sin(sk.yaw) * f, fz = Math.cos(sk.yaw) * f;
      const small = sk.kind === 'spider' || sk.kind === 'bat', fall = small ? 0 : 0.75 * sc;
      // (the drowned eel bleeds into the water: no pool)
      if (sk.kind !== 'lurker') blood.pool(sk.x + fx * fall, sk.z + fz * fall, (sk.kind === 'bat' ? 0.35 : small ? 0.7 : 1.1) * sc, BLEEDS[sk.kind], small ? 0.3 : 0.9, small ? null : sk);
    } else sound.clatter(pt);
    if (sk.boss) bossDown(sk);
  }
  if (mine) {
    if (res.zone === 'head') stats.heads++;
    if (res.severed) stats.severed++;
    if (res.killed) stats.kills++;
    if (!opts.quiet) { stats.hits++; showHit(sk, res); }
    if (res.sneak) logLine('Sneak attack! ×3');
  } else if (!opts.quiet) {
    if (lastTarget === sk) drawTarget(res.zone);
    logLine(`${nameOf(by)} · ${skName(sk)} · ${res.label}${res.severed ? ' · severed' : ''}${res.killed ? ' · dead' : ''}`, true);
    updateHUD();
  }
}
const nameOf = id => id === myId ? (myName || 'You') : (remotes.get(id)?.name || 'Partner');

// ------------------------------------------------------------------ HUD
const hpBar = $('hp').querySelector('span');
function updateHUD() {
  hpBar.style.width = Math.max(0, player.hp) + '%';
  const ex = exped() && player.pack;
  document.body.classList.toggle('exped', !!ex);
  if (!ex) { $('count').innerHTML = `<span id="left">${skeletons.filter(s => !s.body.dead).length}</span> restless dead`; drawArms(); return; }
  const pk = player.pack, w = pk.weight();
  const dn = diff === 'normal' ? '' : ` · <b class="diff">${D().name}</b>`;
  $('count').innerHTML = (rushMode ? `Boss rush · round ${Math.max(1, rush?.round || 1)} · <b class="gold">${pk.value()} gold</b>` : `Floor ${floor.depth} · ${escapeHtml(floor.name)} · <b class="gold">${pk.value()} gold</b>`) + dn;
  $('foodBar').style.width = Math.max(0, player.food) + '%';
  $('foodBar').parentElement.classList.toggle('low', player.food < HUNGER.hungry);
  $('torchBar').style.width = Math.max(0, player.torchFuel / TORCH_BURN * 100) + '%';
  $('supplies').innerHTML = `<span title="Rations (G eats)">🍖${pk.count('ration')}</span><span title="Bandages and tonics (X)">🩹${pk.count('bandage') + pk.count('tonic')}</span>`
    + `<span title="Spare torches">🔦${pk.count('torch')}</span><span class="${w > PACK.cap ? 'heavy' : ''}" title="Pack weight (I opens it)">${kg(w)}/${PACK.cap} kg</span>`;
  drawArms();
}
let popupT = 0, hitT = 0, lastPrompt = '';
const skName = sk => sk.boss ? sk.label : `${sk.label} ${sk.id}`;
function showHit(sk, res) {
  const cls = res.killed ? 'kill' : res.severed ? 'sev' : res.zone === 'head' ? 'crit' : '';
  const what = res.killed ? (res.cause === 'head' ? 'destroyed · kill' : 'kill') : res.severed ? 'severed' : '';
  const mult = ZONES[res.zone].mult;
  $('popup').innerHTML = `<span class="${cls}">${res.label} ×${mult} · −${res.dmg}${what ? ' · ' + what : ''}</span>`;
  $('popup').classList.add('on'); popupT = 0.05;
  const hm = $('hitmark'); hm.classList.add('on'); hm.classList.toggle('kill', res.killed); hitT = 0.08;
  logLine(`${skName(sk)} · ${res.label} −${res.dmg}${res.severed ? ' · severed' : ''}${res.killed ? ' · dead' : ''}`);
  lastTarget = sk;
  drawTarget(res.zone);
  updateHUD();
}
function logLine(text, other = false) {
  const li = document.createElement('li');
  li.textContent = text; if (other) li.className = 'other';
  const log = $('log'); log.prepend(li);
  [...log.children].forEach((x, i) => { x.classList.toggle('old', i > 0); if (i > 4) x.remove(); });
}
function drawTarget(flashZone) {
  const sk = lastTarget; if (!sk) return;
  if (sk.boss) { $('target').hidden = true; return; }     // the boss bar says it all
  $('target').hidden = false;
  $('target').querySelector('.tname').textContent = `${skName(sk)} — ${sk.body.dead ? 'at rest' : Math.max(0, Math.round(sk.body.hp)) + ' / ' + sk.body.max.body}`;
  const list = [];
  for (const [k, z] of Object.entries(ZONES)) {
    const p = sk.body.parts[k], el = $('z-' + k);
    const max = sk.body.max[k];
    const f = Math.max(0, p.hp / max);
    el.classList.toggle('gone', p.gone);
    el.style.fill = p.gone ? '' : `hsl(${Math.round(f * 110)}, 55%, ${38 + f * 10}%)`;
    if (k === flashZone) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 120); }
    list.push(`<li><b>${z.label}</b> ${p.gone ? '—' : Math.max(0, Math.round(p.hp)) + '/' + max}</li>`);
  }
  $('zlist').innerHTML = list.join('');
}

// skeleton events (host or solo). Guests get the same effects through 'ev' messages.
function flushEvents() {
  const out = [];
  for (const e of events) {
    if (e.type === 'hurtPlayer') {
      const p = e.target || player;
      if (p.dead) continue;
      if (!e.unblockable && (p.dodge || e.from?.slowT > 0 && !e.missile)) continue;      // hopped out of the way; and a blow that missed so narrowly is spent
      e.dmg = Math.max(1, Math.round(e.dmg * D().dmg * (e.from?.power || 1)));        // the difficulty, and how deep it lives
      e.dmg = armoured(p.worn, e.dmg, { fire: e.fire || e.from?.kind === 'ember', lava: e.from?.kind === 'lava' });
      const blk = e.unblockable ? null : shieldBlocks(p, e.at || e.from);
      if (blk) {
        // the shield takes it: a little gets through, unless it was timed perfectly (then the attacker reels;
        // the knight's poise takes the parry instead)
        const dmg = blk.perfect ? 0 : Math.round(e.dmg * (e.chip ?? e.from.st.chip ?? SHIELD.chip) * ((p === player ? player.crouch : p.crouch) ? CROUCH.dmg : 1));
        if (blk.perfect && !e.missile) { if (e.from.boss) bossParried(e.from, e.parry, world()); else staggerSkeleton(e.from, { x: e.from.x - p.x, z: e.from.z - p.z }); }
        p.hp = Math.max(1, p.hp - dmg);
        if (p === player) { woundMe(dmg, e.from, true); blockedMe(blk.perfect, dmg); } else sound.block(blk.perfect);
        out.push({ k: 'block', id: p.id, dmg, sk: e.from.id, perfect: blk.perfect });
        continue;
      }
      const crouched = p === player ? player.crouch : !!p.crouch;
      e.dmg = crouched ? Math.round(e.dmg * CROUCH.dmg) : e.dmg;
      p.hp -= e.dmg;
      if (p.hp <= 0) { p.hp = 0; p.dead = true; p.revive = 0; }
      if (p === player) { woundMe(e.dmg, e.from, false); hurtMe(e.from, p.dead); }
      else hitSound(e.from, e.from, false);
      out.push({ k: 'hurt', id: p.id, dmg: e.dmg, sk: e.from.id, down: p.dead });
    } else {
      // everything else: sounds and sights on every screen; the host also acts on the ones that need it
      const w = { k: e.type, sk: e.sk.id };
      for (const f of ['o', 'v', 'x', 'z', 'spots', 'act', 'dmg', 'target', 'style']) if (e[f] !== undefined) w[f] = e[f];
      if (e.type === 'raise') for (const [x, z] of e.spots) spawnMonster(e.kind || 'skeleton', x, z, { raisedBy: e.sk.id, rise: true, yaw: Math.random() * 6.28, ...(e.sk.boss ? grow(rushMode ? 4 + rush.round : depthOf(e.sk)) : { hp: e.sk.tough || 1, power: e.sk.power || 1 }) });
      if (e.type === 'burst') { burst(e.sk); continue; }
      playSkEvent(e.type, e.sk, w);
      out.push(w);
    }
  }
  events = [];
  if (net && out.length) net.send({ t: 'ev', list: out });
  checkOutcome();
}
function playSkEvent(type, sk, e = {}) {
  const k = sk.kind;
  if (k === 'bat' && (type === 'wake' || type === 'windup' || type === 'leap')) { sound.squeak(sk); if (type !== 'windup') sound.flap(sk); return; }
  if (k === 'lurker' && (type === 'wake' || type === 'windup' || type === 'leap')) { type === 'windup' ? sound.gurgle(sk) : sound.surge(sk); if (type === 'leap') sound.hiss(sk); return; }
  if (type === 'wake') k === 'zombie' || k === 'bloater' ? sound.groan(sk) : k === 'goblin' ? sound.cackle(sk) : k === 'brute' ? sound.roar(sk) : k === 'orc' ? sound.grunt(sk) : sk.st.human ? sound.shout(sk, k === 'bandit' ? 1 : 1.15) : k === 'spider' ? sound.hiss(sk) : k === 'ghoul' ? sound.screech(sk) : k === 'necro' ? sound.chant(sk) : sound.rattle(sk);
  else if (type === 'windup') {
    const a = sk.act;
    if (a === 'shoot') sound.creak(sk);
    else if (a === 'cast' || a === 'raise' || a === 'ward') sound.chant(sk);
    else if (a === 'fire') sound.wardUp(sk);
    else if (a === 'blink') sound.whoosh(sk);
    else if (a === 'burst') sound.gurgle(sk);
    else k === 'zombie' ? sound.growl(sk) : k === 'goblin' || k === 'spider' ? sound.hiss(sk) : k === 'brute' || k === 'orc' ? sound.grunt(sk) : sk.st.human ? sound.effort(sk) : k === 'ghoul' ? sound.screech(sk) : sound.windup(sk);
  }
  else if (type === 'whiff') sound.whoosh(sk);
  else if (type === 'leap') sound.hiss(sk);
  else if (type === 'shoot') { sound.loose(sk); addShot('arrow', e.o, e.v, sk); }
  else if (type === 'fire') { sound.fireball(sk); addShot('fire', e.o, e.v, sk); }
  else if (type === 'ward') { sound.wardUp(sk); for (const id of e.spots || []) { const o = skeletons.find(s => s.id === id); if (o) addWard(o); } }
  else if (type === 'blink') {
    sound.blink({ x: e.x, z: e.z }); const at = (x, z) => new Vector3(x, heightAt(level, x, z) + 1, z);
    firePuff(at(e.x, e.z), 30); if (e.spots) firePuff(at(e.spots[0], e.spots[1]), 30);
  }
  else if (type === 'orb') { sound.magic(sk); addShot('orb', e.o, e.v, sk, e.target); }
  else if (type === 'raise') { sound.chant(sk); for (const [x, z] of e.spots || []) { const h = heightAt(level, x, z); for (let i = 0; i < 3; i++) stoneChips(new Vector3(x, h + 0.1, z), 10); } }
  else if (type === 'quake') { sound.quake(sk); addRing(e.x, e.z, e.dmg || 24, sk); shakeNear(e.x, e.z, 0.5); }
  else if (type === 'bossSlam') { sound.quake(sk); const h = heightAt(level, e.x, e.z); stoneChips(new Vector3(e.x, h + 0.1, e.z), 30); shakeNear(e.x, e.z, 0.3); }
  else if (type === 'bossWind') { if (e.act === 'overhead' || e.act === 'quake' || e.act === 'charge') sound.grunt(sk); else if (e.act === 'spout' || e.act === 'call') { sound.gurgle(sk); if (e.act === 'call') sound.chant(sk); } else if (e.act === 'rain' || e.act === 'breath') sound.roar(sk); else sound.windup(sk); }
  else if (type === 'bossJump') sound.grunt(sk);
  else if (type === 'bossWake') { if (sk.kind !== 'knight') fx.warm(); sound.bossRoar(sk); bossAnnounce(sk); }
  else if (type === 'bossRoar') { sound.bossRoar(sk); logLine(sk.kind === 'drowned' ? `${sk.label} calls the deep up after him!` : sk.kind === 'ember' ? 'The Ember Lord burns white hot!' : `${sk.label}'s blade bursts into flame!`); shakeNear(sk.x, sk.z, 0.35); }
  else if (type === 'bossBroken') { sound.clang(sk); sound.grunt(sk); logLine('Its guard is broken — strike now!'); showBanner('Guard broken!', 'broken', 1.6); }
  else if (type === 'marks') fx.marks(sk, e.style, e.spots, e.dmg);
  else if (type === 'tide') fx.tide(sk, e.x, e.z, e.spots, e.dmg);
  else if (type === 'breathe') fx.breathe(sk);
  else if (type === 'burstFx') burstFx(sk);
}
function shakeNear(x, z, k) { const d = Math.hypot(player.x - x, player.z - z); if (d < 14) player.shake = Math.max(player.shake, k * (1 - d / 14)); }

// ------------------------------------------------------------------ missiles: arrows and the necromancer's green fire
// The host flies them and decides the hits; guests fly copies for show. A shield held towards one stops it (an arrow
// sticks in the shield, nothing gets through; the fire splashes a little past it).
const shots = [];
const ARROW = { dmg: 16, chip: 0, life: 2.5 }, ORB = { dmg: 14, chip: 0.25, life: 4.5, turn: 1.7 };
const BLAZE = { dmg: 17, chip: 0.3, life: 3, splash: 1.7, near: 8 };      // a sorcerer's: straight, quicker, and it bursts where it lands
let arrowMat = null, orbMat = null, fireMat = null;
const SHOT = { arrow: ARROW, orb: ORB, fire: BLAZE };
function addShot(kind, o, v, sk, target) {
  if (!o || !v) return;
  let mesh;
  if (kind === 'arrow') {
    if (!arrowMat) { arrowMat = new StandardMaterial('arrowMat', scene); arrowMat.diffuseColor = new Color3(0.42, 0.3, 0.18); }
    mesh = MeshBuilder.CreateCylinder('arrow', { height: 0.7, diameter: 0.018, tessellation: 4 }, scene);
    mesh.material = arrowMat;
  } else {
    if (!orbMat) { orbMat = new StandardMaterial('orbMat', scene); orbMat.emissiveColor = new Color3(0.35, 1, 0.5); orbMat.disableLighting = true; }
    if (!fireMat) { fireMat = new StandardMaterial('fireMat', scene); fireMat.emissiveColor = new Color3(1, 0.55, 0.15); fireMat.disableLighting = true; }
    mesh = MeshBuilder.CreateSphere('orb', { diameter: kind === 'fire' ? 0.27 : 0.24, segments: 8 }, scene);
    mesh.material = kind === 'fire' ? fireMat : orbMat; glow?.addIncludedOnlyMesh(mesh);
  }
  mesh.isPickable = false;
  const s = { kind, mesh, x: o[0], y: o[1], z: o[2], vx: v[0], vy: v[1], vz: v[2], from: sk, t: 0, target, life: SHOT[kind].life };
  if (kind !== 'arrow') { s.light = new PointLight('orbL', new Vector3(s.x, s.y, s.z), scene); s.light.diffuse = kind === 'fire' ? new Color3(1, 0.5, 0.18) : new Color3(0.3, 1, 0.45); s.light.intensity = 0.9; s.light.range = 5; resyncLights?.(); }
  shots.push(s);
}
function endShot(s, i) {
  s.mesh.dispose(); s.light?.dispose(); shots.splice(i, 1);
  if (s.light) resyncLights?.();
}
function clearShots() { fx.clear(); for (let i = shots.length - 1; i >= 0; i--) endShot(shots[i], i); for (const r of rings.splice(0)) r.mesh.dispose(); for (const w of wards.splice(0)) if (!w.mesh.isDisposed()) w.mesh.dispose(); }
function shotsTick(dt) {
  wardsTick(dt);
  const host = !isGuest();
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    s.t += dt;
    if (s.kind === 'orb') {
      // it bends towards whoever it was thrown at
      const tg = allPlayers().find(p => (p.id ?? 0) === s.target) || player;
      if (tg && !tg.dead) {
        const dx = tg.x - s.x, dy = tg.h + 1.1 - s.y, dz = tg.z - s.z, d = Math.hypot(dx, dy, dz) || 1, sp = Math.hypot(s.vx, s.vy, s.vz);
        const k = Math.min(1, ORB.turn * dt);
        s.vx += (dx / d * sp - s.vx) * k; s.vy += (dy / d * sp - s.vy) * k; s.vz += (dz / d * sp - s.vz) * k;
      }
    } else if (s.kind === 'arrow') s.vy -= 2.5 * dt;          // arrows drop a little
    else if (Math.random() < dt * 40) firePuff(new Vector3(s.x, s.y, s.z), 1);        // fire flies straight, shedding sparks
    const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt, nz = s.z + s.vz * dt;
    // into a wall, the floor or the roof?
    const fl = heightAt(level, nx, nz);
    let ended = s.t > s.life || wallAt(level, nx, nz) || ny < fl + 0.05;
    if (ended) { if (s.kind === 'orb') orbBurst(s); else if (s.kind === 'fire') fireBurst(s, null, host); else stoneChips(new Vector3(s.x, s.y, s.z), 5); endShot(s, i); continue; }
    // into someone?
    let hit = null;
    for (const p of allPlayers()) {
      if (p.dead) continue;
      if (Math.hypot(p.x - nx, p.z - nz) < 0.45 && ny > p.h && ny < p.h + 1.85) { hit = p; break; }
    }
    s.x = nx; s.y = ny; s.z = nz;
    s.mesh.position.set(nx, ny, nz);
    if (s.kind === 'arrow') { const hv = Math.hypot(s.vx, s.vz); s.mesh.rotation.set(Math.atan2(hv, s.vy), Math.atan2(s.vx, s.vz), 0); }
    else s.light.position.set(nx, ny, nz);
    if (hit) {
      if (host && s.from) {
        const K = SHOT[s.kind];
        events.push({ type: 'hurtPlayer', dmg: K.dmg, from: s.from, target: hit, chip: K.chip, missile: true, fire: s.kind === 'fire', at: { x: s.x - s.vx * 0.1, z: s.z - s.vz * 0.1 } });
        flushEvents();
      }
      if (s.kind === 'orb') orbBurst(s); else if (s.kind === 'fire') fireBurst(s, hit, host);
      endShot(s, i);
    }
  }
}
const orbPuff = chips(new Color4(0.35, 1, 0.5, 1), 20);
const firePuff = chips(new Color4(1, 0.5, 0.14, 1), 40, true);
// it bursts: whoever stands close is scorched (not the one it hit, who has had it all)
function fireBurst(s, hit, host) {
  firePuff(new Vector3(s.x, s.y, s.z), 34); sound.fizz?.(s); shakeNear(s.x, s.z, 0.15);
  if (!host || !s.from) return;
  for (const p of allPlayers()) if (p !== hit && !p.dead && Math.hypot(p.x - s.x, p.z - s.z) < BLAZE.splash && Math.abs(p.h + 1 - s.y) < 1.8) events.push({ type: 'hurtPlayer', dmg: BLAZE.near, from: s.from, target: p, fire: true, chip: BLAZE.chip, missile: true, at: { x: s.x, z: s.z } });
  if (!hit) flushEvents();
}
// a sorcerer's ward: a shell of light round one of his friends that takes more than half of every blow while it lasts
const wards = []; let wardMat = null;
function addWard(sk) {
  if (!wardMat) { wardMat = new StandardMaterial('wardMat', scene); wardMat.emissiveColor = new Color3(0.95, 0.42, 0.14); wardMat.diffuseColor = Color3.Black(); wardMat.specularColor = Color3.Black(); wardMat.disableLighting = true; wardMat.alpha = 0.03; const rim = new FresnelParameters(); rim.leftColor = new Color3(0.5, 0.5, 0.5); rim.rightColor = Color3.Black(); rim.bias = 0; rim.power = 3; wardMat.opacityFresnelParameters = rim; }
  const old = wards.find(w => w.sk === sk); if (old) { old.t = sk.st.mage?.wardFor ?? 6; return; }
  const mesh = MeshBuilder.CreateSphere('ward', { diameterX: 1.15, diameterY: 2.15, diameterZ: 1.15, segments: 12 }, scene);
  mesh.material = wardMat; mesh.isPickable = false; mesh.parent = sk.root; mesh.position.y = 0.98; wards.push({ sk, mesh, t: 6 });
}
function wardsTick(dt) {
  for (let i = wards.length - 1; i >= 0; i--) {
    const w = wards[i]; w.t -= dt;
    if (w.t <= 0 || w.sk.body.dead || w.mesh.isDisposed()) { if (!w.mesh.isDisposed()) w.mesh.dispose(); wards.splice(i, 1); continue; }
    w.mesh.scaling.setAll(1 + Math.sin(w.t * 7) * 0.025); w.mesh.visibility = Math.min(1, w.t * 1.5, (6.15 - w.t) * 5) * (0.8 + Math.sin(w.t * 11) * 0.2);
  }
}
function orbBurst(s) { orbPuff(new Vector3(s.x, s.y, s.z), 24); sound.fizz?.(s); }

// ------------------------------------------------------------------ the knight's shockwave
// a ring of broken stone rolling out from where it landed; it hurts anyone on the ground as it passes (jump it)
const rings = [];
const fx = bossFx({ scene, level: () => level, isGuest: () => isGuest(), players: () => allPlayers(), hurt: e => { events.push(e); flushEvents(); }, sound, shake: (x, z, k) => shakeNear(x, z, k), chips, now: () => stats.t });
let ringMat = null;
function addRing(x, z, dmg, sk) {
  if (!ringMat) { ringMat = new StandardMaterial('ringMat', scene); ringMat.emissiveColor = new Color3(1, 0.62, 0.2); ringMat.diffuseColor = new Color3(0.4, 0.3, 0.2); ringMat.alpha = 0.85; }
  const mesh = MeshBuilder.CreateTorus('quakeRing', { diameter: 2, thickness: 0.18, tessellation: 40 }, scene);
  mesh.material = ringMat; mesh.isPickable = false;
  const h = heightAt(level, x, z);
  mesh.position.set(x, h + 0.08, z); mesh.scaling.set(0.3, 1, 0.3);
  rings.push({ x, z, h, r: 0.3, dmg, sk, mesh, hit: new Set() });
}
// lava: whoever stands in it burns, twice a second (the host counts; a jump over the edge of it is free)
const LAVA = { id: -7, kind: 'lava', label: 'River of fire', st: {}, power: 1 };
function lavaTick() {
  const F = level.free; if (!F?.hot || isGuest()) return;
  for (const p of allPlayers()) {
    if (p.dead || !F.lava(p.x, p.z) || p.h > F.water(p.x, p.z) + 0.1) continue;
    if (stats.t < (p.burnT || 0)) continue; p.burnT = stats.t + 0.5;
    events.push({ type: 'hurtPlayer', dmg: 7, from: { ...LAVA, x: p.x, z: p.z }, target: p, unblockable: true }); flushEvents();
  }
}
// traps (traps.js, trapfx.js): the host springs them and counts the harm
const TRAP_SAYS = { spikes: 'A plate with holes in it: spikes. Creep over it (crouch), jump it, or lead something onto it', darts: 'A loose plate, and holes in the wall beside it. Creep past, or jump over', rock: 'Bits of roof on the floor, and a loose stone above. Do not linger' };
const traps = new Traps({
  scene, built, isGuest, traps: () => land.world?.traps || [], players: () => allPlayers(), foes: () => skeletons, sound, shake: (x, z, k) => shakeNear(x, z, k),
  dust: (at, n) => stoneChips(at, n), send: id => { if (net) net.send({ t: 'trap', id }); }, say: k => logLine(TRAP_SAYS[k]),
  feet: p => p.climb || p.mantle || p.dodge ? null : { soft: p === player ? !!player.crouch : p.crouch === 1, up: p.h - heightAt(level, p.x, p.z) },
  hurt(T, p) { const K = TRAP[T.kind]; events.push({ type: 'hurtPlayer', dmg: K.you * (T.kind === 'darts' ? K.n : 1), from: { id: -8, kind: T.kind, label: K.label, st: {}, power: T.power, x: T.wx ?? T.x, z: T.wz ?? T.z }, target: p, unblockable: T.kind !== 'darts', missile: true, chip: 0 }); flushEvents(); },
  hurtFoe(T, s) { const d = T.kind === 'darts' ? new Vector3(T.dx, 0, T.dz) : new Vector3(s.x - T.x, 0.1, s.z - T.z).normalize(), y = s.h + (T.kind === 'rock' ? 1.6 : T.kind === 'spikes' ? 0.5 : 1); authHit(-1, s, T.kind === 'rock' ? 'head' : 'torso', d, new Vector3(s.x, y, s.z), TRAP[T.kind].foe * T.power * (T.kind === 'darts' ? TRAP.darts.n : 1), { quiet: true, w: 'blast' }); },
});
function ringsTick(dt) {
  for (let i = rings.length - 1; i >= 0; i--) {
    const R = rings[i];
    R.r += 8.5 * dt;
    R.mesh.scaling.set(R.r, 1 + Math.sin(R.r * 3) * 0.5, R.r);
    R.mesh.visibility = Math.max(0, 1 - R.r / 9);
    if (!isGuest()) for (const p of allPlayers()) {
      if (p.dead || R.hit.has(p)) continue;
      const d = Math.hypot(p.x - R.x, p.z - R.z);
      if (Math.abs(d - R.r) > 0.55) continue;
      R.hit.add(p);
      const airborne = p.h - heightAt(level, p.x, p.z) > 0.3;
      if (!airborne) { events.push({ type: 'hurtPlayer', dmg: R.dmg, from: R.sk, target: p, unblockable: true }); flushEvents(); }
    }
    if (R.r > 9) { R.mesh.dispose(); rings.splice(i, 1); }
  }
}

// ------------------------------------------------------------------ bloaters bursting (host)
// killed, or reaching you: it bursts, hurting everything close (the dead included: use them)
const bilePuff = chips(new Color4(0.5, 0.48, 0.12, 1), 40);
function burst(sk) {
  if (sk.bursted) return;
  sk.bursted = true;
  const pt = new Vector3(sk.x, sk.h + 1, sk.z), R = 3.3, dmg = 34;
  if (!sk.body.dead) authHit(-1, sk, 'torso', new Vector3(0, 0, 1), pt, 9999, { quiet: true, w: 'blast' });
  burstFx(sk);
  if (net) net.send({ t: 'ev', list: [{ k: 'burstFx', sk: sk.id }] });
  for (const p of allPlayers()) {
    const d = Math.hypot(p.x - sk.x, p.z - sk.z);
    if (p.dead || d > R) continue;
    events.push({ type: 'hurtPlayer', dmg: Math.round(dmg * (1 - d / R * 0.6)), from: sk, target: p, chip: 0.5, missile: true });
  }
  for (const o of skeletons) {
    if (o === sk || o.body.dead) continue;
    const d = Math.hypot(o.x - sk.x, o.z - sk.z);
    if (d < R) authHit(-1, o, 'torso', new Vector3(o.x - sk.x, 0, o.z - sk.z).normalize(), new Vector3(o.x, o.h + 1, o.z), Math.round(45 * (1 - d / R) + 10), { quiet: true, w: 'blast' });
  }
  flushEvents();
}
function burstFx(sk) {
  const pt = new Vector3(sk.x, sk.h + 0.9, sk.z);
  for (let i = 0; i < 6; i++) blood.spray(pt, new Vector3(Math.sin(i), 0, Math.cos(i)), 'bile', 40);
  bilePuff(pt, 60); sound.splat?.(pt); sound.squelch(pt); shakeNear(sk.x, sk.z, 0.4);
  blood.pool(sk.x, sk.z, 1.4, 'bile', 0.1);
}
// ------------------------------------------------------------------ your own wounds
// Where each blow landed, shown on a figure beside Vitality like the enemy's. It is a picture of the damage, not a
// second health pool: Vitality alone decides when you go down. Each part shows how much of its own share is left.
function woundZone(from, blocked) {
  if (blocked) return Math.random() < 0.75 ? 'armL' : 'torso';          // what gets through the shield jars the arm behind it
  const parts = from?.body?.parts;
  const crawler = parts && (parts.legL?.gone || parts.legR?.gone);
  const kind = from?.kind;
  const w = crawler || kind === 'lava' || kind === 'spikes' ? { head: 0, torso: 0.15, armL: 0.05, armR: 0.05, legL: 0.375, legR: 0.375 }      // from the floor: the legs
    : kind === 'brute' ? { head: 0.25, torso: 0.45, armL: 0.1, armR: 0.1, legL: 0.05, legR: 0.05 }   // big: high blows
    : kind === 'orc' ? { head: 0.2, torso: 0.5, armL: 0.12, armR: 0.1, legL: 0.04, legR: 0.04 }
    : kind === 'goblin' ? { head: 0.05, torso: 0.35, armL: 0.1, armR: 0.1, legL: 0.2, legR: 0.2 }    // small: low ones
    : { head: 0.15, torso: 0.45, armL: 0.12, armR: 0.12, legL: 0.08, legR: 0.08 };
  // the side the blow comes from takes more of it
  if (from && from.x != null) {
    let d = Math.atan2(from.x - player.x, from.z - player.z) - player.face;
    while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    const side = Math.sin(d);    // + right, - left
    for (const k of ['armR', 'legR']) w[k] *= 1 + 0.6 * side;
    for (const k of ['armL', 'legL']) w[k] *= 1 - 0.6 * side;
  }
  let r = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
  for (const [k, v] of Object.entries(w)) { r -= v; if (r <= 0) return k; }
  return 'torso';
}
function woundMe(dmg, from, blocked) { woundAt(woundZone(from, blocked), dmg); }
function woundAt(z, dmg) {
  if (!dmg || !player.wounds || !(z in player.wounds)) return;
  player.wounds[z] += dmg;
  woundHp = player.hp;
  drawMe(z);
}
// healed (revived): the wounds close in proportion
function syncWounds() {
  if (!player?.wounds || player.hp === woundHp) return;
  if (player.hp > woundHp) {
    const k = woundHp >= P.hp ? 0 : Math.max(0, (P.hp - player.hp) / (P.hp - woundHp));
    for (const z in player.wounds) player.wounds[z] *= k;
    woundHp = player.hp; drawMe();
  } else woundHp = player.hp;
}
function drawMe(flashZone) {
  if (!player?.wounds) return;
  const list = [];
  for (const [k, max] of Object.entries(MY_ZONES)) {
    const left = Math.max(0, max - player.wounds[k]), f = left / max, el = $('mz-' + k);
    el.style.fill = `hsl(${Math.round(f * f * 110)}, 60%, ${34 + f * 14}%)`;   // green → yellow → orange → red: a part that is hit shows it
    if (k === flashZone) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 160); }
    list.push(`<li class="${f < 1 ? 'hurt' : ''}"><b>${ZONES[k].label}</b> ${Math.round(left)}/${max}</li>`);
  }
  $('mzlist').innerHTML = list.join('');
}
function hurtMe(from, down) {
  if (down && from?.label) player.killedBy = `a ${from.label.toLowerCase()}`;
  player.shake = 0.35;
  sound.hurt(); if (from) hitSound(from, from, false);
  const v = $('vignette'); v.classList.remove('hurt'); void v.offsetWidth; v.classList.add('hurt');
  if (down) goDown();
  updateHUD();
}
function goDown() {
  if (!party()) { die(); return; }
  if (dm) {
    sound.death();
    const by = player.killedBy ? ` by ${player.killedBy}` : '';
    $('downMsg').textContent = dm.rule === 'respawn' ? `You were killed${by}. Back in a moment…` : `You are out${by}. Watch the others fight it out.`;
    $('downMsg').hidden = false;
    return;
  }
  sound.death();
  $('downMsg').hidden = false;
}
// host / solo: everyone down = lost; every skeleton gone = won
function checkOutcome() {
  if (!isHost() || state === 'menu' || stats.over) return;
  if (dm) { dmOutcome(); return; }
  const ps = allPlayers();
  if (ps.every(p => p.dead)) { stats.over = true; if (net) net.send({ t: 'over', win: false }); if (party()) die(); }
  else if (!exped() && skeletons.length && skeletons.every(s => s.body.dead)) { stats.over = true; if (net) net.send({ t: 'over', win: true }); win(); }
}

// ------------------------------------------------------------------ states
function setState(s) {
  state = s;
  $('pause').hidden = s !== 'paused';
  $('dead').hidden = s !== 'dead';
  $('won').hidden = s !== 'won';
  $('bag').hidden = s !== 'bag';
  $('camp').hidden = s !== 'camp';
  $('start').hidden = s !== 'menu';
  $('hud').hidden = s === 'menu' || s === 'camp';
  document.body.classList.toggle('playing', s === 'playing');
  document.body.classList.toggle('coop', !!net);
  if (s !== 'playing') input.resetTouch();
}
function begin() {
  // each step is optional: if the browser refuses sound, fullscreen or mouse capture, play anyway
  setState('playing');
  try { sound.start(); } catch (e) { console.warn('sound off', e); }
  try {
    if (TOUCH) {
      const fs = document.documentElement.requestFullscreen?.();
      fs?.then?.(() => 0).catch(() => {});
    } else {
      const r = canvas.requestPointerLock?.();
      r?.catch?.(() => {});
      pcFullscreen();
    }
  } catch (e) { console.warn(e); }
  canvas.focus();
}
function pause() { if (state === 'playing') setState('paused'); }
let resumedAt = -1e9, needClick = false;
function resume() { resumedAt = performance.now(); if (!TOUCH) { input.lock(); pcFullscreen(); } setState('playing'); }
// on PC, play fullscreen with the keyboard locked (Chrome, Edge): then Ctrl+W, the crouch key plus forward,
// reaches the game instead of closing the tab. Other browsers ask before leaving instead (see beforeunload).
let pcFull = localStorage.getItem('cata.pcFull') !== '0';
function pcFullscreen() {
  if (!pcFull || TOUCH) return;
  try {
    const go = document.fullscreenElement ? Promise.resolve() : document.documentElement.requestFullscreen?.();
    go?.then?.(() => {
      navigator.keyboard?.lock?.()?.catch?.(() => {});
      if (!input.locked) input.lock();          // entering fullscreen can drop the mouse capture
    })?.catch?.(() => {});
  } catch (e) { console.warn(e); }
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) navigator.keyboard?.unlock?.(); });
input.playing = () => state === 'playing';
// last line of defence: closing or reloading the tab mid-game asks first
addEventListener('beforeunload', e => { if (state === 'playing' || state === 'paused') { e.preventDefault(); e.returnValue = ''; } });
function die() {
  player.dead = true; if (!net) sound.death();
  $('downMsg').hidden = true;
  setTimeout(() => {
    document.exitPointerLock?.();
    $('dead').querySelector('.stats').innerHTML = summary();
    endButtons();
    setState('dead');
  }, 1400);
}
function win() {
  sound.win();
  setTimeout(() => {
    document.exitPointerLock?.();
    $('won').querySelector('.stats').innerHTML = summary();
    endButtons();
    setState('won');
  }, 1200);
}
// the expedition's end: how deep, how rich, and the best this device has seen
function expSummary() {
  const key = recordKey('cata.best'), gold = player.pack?.value() || 0;
  let best; try { best = JSON.parse(localStorage.getItem(key)) || { depth: 0, gold: 0 }; } catch (e) { best = { depth: 0, gold: 0 }; }
  const rec = run.deepest > best.depth || (run.deepest === best.depth && gold > best.gold);
  if (rec) localStorage.setItem(key, JSON.stringify({ depth: run.deepest, gold }));
  return `Reached floor ${run.deepest} · ${escapeHtml(floor.name)}<br>Treasure carried: ${gold} gold${rec ? ` · <b>a new best${onDiff()}!</b>` : `<br>Best${onDiff()}: floor ${best.depth}, ${best.gold} gold`}<br>`;
}
function endButtons() {
  for (const id of ['retry', 'again']) $(id).hidden = isGuest();
  for (const el of document.querySelectorAll('.waitHost')) el.hidden = !isGuest();
}
function summary() {
  const tries = stats.shots + stats.swings;
  const acc = tries ? Math.round(stats.hits / tries * 100) : 0;
  const m = Math.floor(stats.t / 60), s = Math.floor(stats.t % 60).toString().padStart(2, '0');
  const ex = rushMode ? rushSummary() : exped() ? expSummary() : '';
  drawBest();
  return dmSummary() + (dm ? '' : `Difficulty: ${D().name}<br>`) + ex + `Time ${m}:${s}<br>Laid to rest ${ex ? stats.kills : stats.kills + ' of ' + skeletons.length}<br>Bolts ${stats.shots} · sword blows ${stats.swings} · hits ${stats.hits} (${acc}%)<br>Headshots ${stats.heads} · limbs severed ${stats.severed} · blocks ${stats.blocks}`;
}

// losing the mouse pauses, except just after coming back from the bag (or a menu): the browser can refuse or drop
// the capture while it switches (fullscreen, Esc), and that isn't you wanting a break. Then a click picks it up again.
input.onLockChange = locked => {
  if (locked) { needClick = false; return; }
  if (state !== 'playing' || TOUCH) return;
  if (performance.now() - resumedAt < 2000) { needClick = true; return; }
  pause();
};
input.onKey = code => {
  if (code === 'F3') { perf.toggle(); $('perfBox').checked = perf.on; }
  if (code === 'KeyH') { showZones = !showZones; showHitboxes(skeletons, showZones); $('zonesBox').checked = showZones; }
  if (code === 'Escape' && state === 'paused') resume();
  // with the keyboard locked the browser hands Esc to the page, so pause ourselves
  else if (code === 'Escape' && state === 'playing' && !TOUCH) { document.exitPointerLock?.(); pause(); }
  if ((code === 'Tab' || code === 'KeyM') && state === 'playing') toggleMap();
  if (state === 'playing') {
    if (/^Digit[1-8]$/.test(code)) setWeapon(WEAPONS[code[5] - 1]);
    else if (code === 'Swap') cycleWeapon(1);
    else if (code === 'KeyT' || code === 'Torch') toggleTorch();
    else if (code === 'KeyV' || code === 'View') setView(!view3);
    else if (code === 'KeyZ' || code === 'Lock') toggleLock();
    else if (code === 'KeyB' || code === 'Bolt') { if (isMelee(player.weapon)) cycleSword(); else cycleBolt(); }
    else if (code === 'Enter' || code === 'NumpadEnter') openChat();
    else if (code === 'KeyF') interact();
    else if (code === 'KeyI') openBag();
    else if (code === 'KeyG') eat();
    else if (code === 'KeyN' || code === 'KeyJ') { if (exped() && !player.pack.has(code === 'KeyN' ? 'torch' : 'wood')) logLine(code === 'KeyN' ? 'No torches left to set up' : 'You have no firewood'); else if (exped()) setFire(code === 'KeyN' ? 'torch' : 'camp'); }
    else if (code === 'KeyX') bandage();
  } else if (state === 'bag' && code === 'KeyR' && bagFrom) takeAll();
  else if (state === 'bag' && (code === 'KeyI' || code === 'Escape' || code === 'KeyF')) closeBag();
};
const cycleWeapon = step => {
  for (let k = 1; k < WEAPONS.length; k++) { const w = WEAPONS[(WEAPONS.indexOf(player.weapon) + step * k + WEAPONS.length * 3) % WEAPONS.length]; if (hasWeapon(w)) { setWeapon(w); return; } }
};
// the wheel switches weapon; while aiming the crossbow it picks the bolt instead
// (and with the shield up it picks slash or stab)
input.onWheel = dir => { if (state !== 'playing') return; if (player.aiming) cycleBolt(); else if (isMelee(player.weapon) && (player.blocking || player.shieldAside)) cycleSword(); else cycleWeapon(dir); };
function cycleSword() {
  if (!isMelee(player.weapon) || Object.keys(MELEE[player.weapon]).length < 2 || player.dead) return;
  player.swordMode = player.swordMode === 'stab' ? 'slash' : 'stab';
  sound.draw?.();
  showWeapon();
  logLine(player.swordMode === 'stab' ? 'Stab: a straight thrust' : 'Slash: a wide cut');
}
function cycleBolt() {
  if (!SHOTS[player.weapon] || player.dead) return;
  if (exped() && player.boltKind !== 'fire' && !player.pack.has('fire')) { logLine('Nothing to burn: no fire bolts or arrows'); return; }
  player.boltKind = player.boltKind === 'fire' ? 'bolt' : 'fire';
  sound.draw?.();
  showWeapon();
  logLine(player.boltKind === 'fire' ? 'Fire bolts and arrows' : 'Plain bolts and arrows');
}
$('go').onclick = () => { if (net) { net.close(); net = null; clearRemotes(); } myId = 0; readName(); syncBots(); rushWanted = false; startRound(); };
// the test level without squares: alone or with bots
$('rushBtn').onclick = () => { if (net) { net.close(); net = null; clearRemotes(); } myId = 0; readName(); syncBots(); rushWanted = true; startRound(); };
$('modeSel').value = localStorage.getItem('cata.mode') || 'coop';
// showing where everyone is: on by default in co-op, off in a deathmatch (the host can change it)
const revealDefault = () => { $('revealBox').checked = localStorage.getItem('cata.reveal.' + $('modeSel').value) !== null ? localStorage.getItem('cata.reveal.' + $('modeSel').value) === '1' : $('modeSel').value === 'coop'; };
$('modeSel').onchange = e => { localStorage.setItem('cata.mode', e.target.value); revealDefault(); };
revealDefault();
$('revealBox').onchange = e => localStorage.setItem('cata.reveal.' + $('modeSel').value, e.target.checked ? '1' : '0');
$('resume').onclick = resume;
$('restart1').onclick = () => { if (isGuest()) return; startRound(); };
$('retry').onclick = () => startRound();
$('again').onclick = () => startRound();
// solo or host: start a fresh round (and bring guests along)
let rushWanted = false;
function startRound() {
  setDiff($('diffSel').value);
  setMode(rushWanted && !net ? 'rush' : party() ? $('modeSel').value : 'coop');     // the Boss rush button counts with bots along too
  reveal = !party() || $('revealBox').checked;
  newGame();
  if (net) net.send({ t: 'start', mode: modeName(), reveal, seed: run.seed, ff: ffMode, diff });
  enterGame();
}
$('tPause').onclick = () => pause();
$('tUse').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); interact(); });
$('tBag').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); openBag(); });
function toggleMap(v) { automap.toggle(v); $('tMap').classList.toggle('active', automap.on); }
$('tMap').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); toggleMap(); });
$('mapRot').checked = automap.rotate;
$('mapRot').onchange = e => automap.setRotate(e.target.checked);
$('sens').oninput = e => { const v = +e.target.value; input.setSens(0.0022 * v); input.setTouchSens(0.006 * v); };
$('sens').value = (input.sens / 0.0022).toFixed(2);
freeAim = localStorage.getItem('cata.freeAim') !== '0';
$('freeAim').checked = freeAim;
$('freeAim').onchange = e => { freeAim = e.target.checked; localStorage.setItem('cata.freeAim', freeAim ? '1' : '0'); };
$('view3Box').onchange = e => setView(e.target.checked);
$('qualitySel').value = quality;
$('qualitySel').onchange = e => setQuality(e.target.value);
$('autoSharp').checked = autoSharp;
$('autoSharp').onchange = e => { autoSharp = e.target.checked; localStorage.setItem('cata.autosharp', autoSharp ? 'on' : 'off'); sharp.reset(); applyResolution(); };
setView(view3);
$('pcFull').checked = pcFull;
$('pcFull').onchange = e => { pcFull = e.target.checked; localStorage.setItem('cata.pcFull', pcFull ? '1' : '0'); if (!pcFull && document.fullscreenElement) document.exitFullscreen?.(); };
$('perfBox').onchange = e => perf.toggle(e.target.checked);
$('zonesBox').onchange = e => { showZones = e.target.checked; showHitboxes(skeletons, showZones); };
canvas.addEventListener('click', () => { if (state === 'playing' && !TOUCH && !input.locked) input.lock(); });
if (TOUCH) {
  input.attachTouch({ stickZone: $('stickZone'), lookZone: $('lookZone'), stickBase: $('stickBase'), stickKnob: $('stickKnob'), fire: $('tFire'), lock: $('tLock'), block: $('tBlock'), swap: $('tSwap'), leanL: $('tLeanL'), leanR: $('tLeanR'), crouch: $('tCrouch'), torch: $('tTorch'), reload: $('tReload'), bolt: $('tBolt'), jump: $('tJump'), view: $('tView') });
}
addEventListener('resize', () => engine.resize());
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
// in co-op the host keeps the world running while its tab is in the background (browsers slow this to about 1 tick a second)
setInterval(() => { if (document.hidden && net && isHost() && state !== 'menu') { tick(DT * 10 > 0.2 ? 0.2 : DT * 10); } }, 1000);

// ------------------------------------------------------------------ main loop
const DT = 1 / 60;
let acc = 0, time = 0;
function tick(dt) {
  perf.start();
  stats.t += dt;
  const cmd = input.command();
  if (state !== 'playing') { cmd.forward = cmd.strafe = 0; cmd.firePressed = cmd.fire = cmd.block = cmd.jump = false; cmd.lean = 0; }
  // shield up (with a one-handed weapon, not mid-swing)
  const guard = shieldArm(player.weapon) && hasShield();
  const wantBlock = cmd.block && guard && !player.climb && !player.dead && player.swing <= 0 && player.swap <= 0;
  if (wantBlock && !player.blocking) player.blockT = player.noPerfect ? 9 : 0;
  if (wantBlock || !cmd.block) player.noPerfect = false;
  player.blocking = wantBlock;
  // shield held but swung out of the way for a sword stroke (3 on the wire: drawn aside, not blocking)
  player.shieldAside = cmd.block && guard && player.swing > 0 && !player.dead;
  player.aiming = cmd.block && !!SHOTS[player.weapon] && !player.climb && !player.dead && player.swap <= 0;
  { // free aim: the box opens as the sights come up; out of aim the gun drifts back to the middle
    const on = player.aiming && freeAim && !view3, fr = input.free;
    const k = player.freeK = (player.freeK || 0) + ((on ? 1 : 0) - (player.freeK || 0)) * Math.min(1, dt * 14);
    input.freeMax = { x: AIM.free.x * k, y: AIM.free.y * k };
    if (!on) { const b = Math.min(1, dt * AIM.back); fr.x -= fr.x * b; fr.y -= fr.y * b; }
    fr.x = Math.max(-AIM.free.x, Math.min(AIM.free.x, fr.x)); fr.y = Math.max(-AIM.free.y, Math.min(AIM.free.y, fr.y));
  }
  if (player.blocking) player.blockT += dt;
  // movement
  if (!player.dead) {
    const yaw = cmd.yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let mx = fx * cmd.forward + rx * cmd.strafe, mz = fz * cmd.forward + rz * cmd.strafe;
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    // just pulled up onto a shelf: stand still until the stick is let go, or you would walk off it again
    if (player.landed > 0 && !player.mantle) { player.landed = ml > 0.15 ? player.landed - dt : 0; mx = mz = 0; }
    player.crouch = !!cmd.crouch;
    let speed = player.blocking ? P.walk * SHIELD.slow : cmd.sprint && (view3 ? ml > 0.5 : cmd.forward > 0) && !player.crouch && !player.winded ? P.run : P.walk;
    if (player.crouch) speed *= CROUCH.speed;
    if (player.aiming) speed = Math.min(speed, P.walk) * AIM.speed;
    if (exped() && !rushMode) speed *= loadSpeed(player.pack.weight());      // a heavy pack slows you
    speed *= 1 - armourSlow(player.worn);
    // wading: knee-deep water slows you, waist-deep more (and no running)
    const wade = player.h < heightAt(level, player.x, player.z) + 0.3 ? waterDepth(level, player.x, player.z) : 0;
    if (wade > 0 && !hasPower(player.worn, 'wade')) speed = (wade > 0.7 ? Math.min(speed, P.walk) * 0.55 : speed * 0.72);
    player.wade = wade;
    // (from behind you see the weight of the body: it gathers speed, and stops sooner than it starts)
    const k = Math.min(1, (view3 ? ml > 0.15 ? TP.accel : TP.stop : P.accel) * dt);
    player.vx += (mx * speed - player.vx) * k; player.vz += (mz * speed - player.vz) * k;
    if (player.charge > DUEL.whirl.hold) { player.vx *= 1 - 0.5 * k; player.vz *= 1 - 0.5 * k; }
    if (player.dodge) { player.vx = player.dodge.dx; player.vz = player.dodge.dz; if (player.dodge.t > DUEL.hop.time * 0.8 && player.grounded) player.vx = player.vz = 0; }
    else if (player.dash) {
      const f = player.flurry?.sk, dx = f ? f.x - player.x : 0, dz = f ? f.z - player.z : 0, d = Math.hypot(dx, dz); player.dash.t += dt;
      if (!f || d < DUEL.flurry.stop * (f.st?.scale || 1) || player.dash.t > 0.5) player.dash = null; else { player.vx = dx / d * DUEL.flurry.dash; player.vz = dz / d * DUEL.flurry.dash; }
    }
    const wasX = player.x, wasZ = player.z;
    if (player.mantle) climbTick(dt);
    else if (player.climb) wallTick(cmd, dt, mx, mz);
    else {
      if (cmd.jump && player.lock && hop(cmd, ...(l => [l[0] / l[2], l[1] / l[2]])([player.lock.x - player.x, player.lock.z - player.z, Math.hypot(player.lock.x - player.x, player.lock.z - player.z) || 1]))) { /* hopped */ }
      else if (cmd.jump && player.grounded) { player.vy = JUMP.v; player.grounded = false; sound.jump(); }
      moveBody(level, player, player.vx * dt, player.vz * dt, [...skeletons, ...remotes.values()]);
      const impact = stand(dt);
      if (impact > 4) { sound.land(); player.shake = 0.2; }
      // mid-air, pushing into a ledge whose top your hands can reach: climb up onto it
      if (!player.grounded && (view3 ? ml > 0.3 : cmd.forward > 0.3)) tryClimb(view3 ? mx / Math.hypot(mx, mz) : fx, view3 ? mz / Math.hypot(mx, mz) : fz);
      wallStart(cmd, dt, mx, mz, ml, Math.hypot(player.x - wasX, player.z - wasZ));
    }
    const sp = Math.hypot(player.vx, player.vz);
    player.running = speed > P.walk && cmd.sprint && sp > P.walk * 0.9 && ml > 0.15 && !player.climb && !player.mantle;
    stamTick(dt);
    if (player.grounded && sp > 0.5) {
      player.bob += dt * sp * 2.3;
      player.stepT += dt * sp;
      if (player.stepT > 1.55) { player.stepT = 0; if (player.wade > 0) sound.splash(player.wade > 0.7); else sound.step(sp > 4.5, false); }
    }
    // which way the body faces: first person, where you look; third person, the way you walk, and the way the
    // camera looks while aiming, blocking or fighting (it turns quickly to face there)
    if (player.climb) player.face = Math.atan2(-player.climb.nx, -player.climb.nz);
    else if (!view3) player.face = input.yaw;
    else {
      // aiming, blocking and shooting: where the camera looks. A blow: where you push, or already face, and at a foe who is near that way
      const melee = isMelee(player.weapon), way = ml > 0.15 ? Math.atan2(mx, mz) : player.face;
      if (cmd.firePressed && melee && player.swing <= 0) player.strikeYaw = strikeAt(player.blocking ? input.yaw : way);
      const look = player.aiming || player.blocking && player.swing <= 0 || !melee && (cmd.firePressed || cmd.fire || time - (player.firedT ?? -9) < 0.6);
      const L = player.lock, foe = L && !player.aiming ? Math.atan2(L.x - player.x, L.z - player.z) : null;
      if (foe !== null && cmd.firePressed) player.strikeYaw = foe;
      const want = foe !== null && !player.running ? foe : melee && (cmd.firePressed || player.swing > 0) ? player.strikeYaw ?? way : look ? input.yaw : way;
      if (player.whirl && player.swing > 0) player.face += Math.PI * 2 * dt / attackOf(player.weapon, player.swingKind).time * 1.0;
      else if (cmd.firePressed && melee) player.face = want;
      else player.face += Math.max(-TP.turn * dt, Math.min(TP.turn * dt, angleOf(want - player.face)));
      followCam(dt, mx, mz, ml);
    }
    player.yaw = player.face;
    duelTick(dt, cmd); chargeTick(dt, cmd);
    if (cmd.firePressed && !player.climb && !player.dodge) attack();
    // leaning: slide the eye sideways, but never into a wall
    player.lean += (cmd.lean - player.lean) * Math.min(1, dt * 10);
    let off = player.lean * LEAN.dist;
    const lx = Math.cos(player.face), lz = -Math.sin(player.face);
    for (let i = 0; i < 6 && Math.abs(off) > 0.01 && blocked(level, player.x + lx * off, player.z + lz * off, 0.14, player.h); i++) off *= 0.6;
    if (Math.abs(off) <= 0.01 || blocked(level, player.x + lx * off, player.z + lz * off, 0.14, player.h)) off = 0;
    player.leanOff += (off - player.leanOff) * Math.min(1, dt * 14);
  } else { player.lean = 0; player.leanOff = 0; player.crouch = false; player.mantle = null; player.climb = null; player.lock = player.dodge = player.dash = null; player.charge = 0; if (player.flurry) { player.flurry = null; document.body.classList.remove('flurry'); } }
  // sword swing: the blow lands part-way through
  if (player.swing > 0) {
    player.swing = Math.max(0, player.swing - dt * (player.flurry ? DUEL.flurry.fast : 1));
    const A = attackOf(player.weapon, player.swingKind);
    if (!player.swung && 1 - player.swing / A.time >= A.hitAt) { player.swung = true; if (!player.dead) swordBlow(); }
  }
  player.swap = Math.max(0, player.swap - dt);
  player.shieldKick = Math.max(0, player.shieldKick - dt * 4);
  player.reload = Math.max(0, player.reload - dt);
  player.recoil = Math.max(0, player.recoil - dt * 5);
  player.shake = Math.max(0, player.shake - dt);

  perf.lap('player');
  const w = world();
  if (!isGuest()) for (const p of w.players) { p.lit = isLit(p); p.hush = hasPower(p.worn, 'hush'); }
  floorsTick(dt);
  botsTick(dt);
  perf.lap('bots');
  if (isHost()) { tactics.tick(dt, packCtx(w)); thinkTick(dt); }
  for (const sk of skeletons) {
    const before = Math.floor(sk.phase / Math.PI);
    if (isGuest()) puppetSkeleton(sk, dt, skSnaps.get(sk.id), level);
    else updateSkeleton(sk, sk.slowT > 0 ? dt * DUEL.flurry.slow : dt, w);
    if (sk.slowT > 0) sk.slowT -= dt;
    if (Math.floor(sk.phase / Math.PI) !== before && !sk.body.dead) { if (sk.kind === 'brute') sound.stomp(sk); else sound.shuffle(sk); }
  }
  kickTick(dt);
  perf.lap('monsters');
  secretsTick(dt); leversTick(dt); fires.tick(dt);
  supplyTick(dt, !!cmd.sprint && Math.hypot(player.vx, player.vz) > P.walk + 0.3);
  shotsTick(dt); ringsTick(dt); fx.tick(dt); lavaTick(); traps.tick(dt);
  if (isHost()) { reviveTick(dt); dmTick(dt); rushTick(dt); if (exped()) dropsTick(); flushEvents(); }
  perf.lap('rules');
  debris.update(dt);
  fireTick(dt);
  perf.lap('effects');
  automap.reveal(player.x, player.z);
  netTick();
  perf.lap('net');
}

// co-op revive: stand next to a downed partner for a moment
const REVIVE = { dist: 1.7, time: 2.5, hp: 50 };
function reviveTick(dt) {
  if (!party() || dm) return;
  const ps = allPlayers();
  for (const p of ps) {
    if (!p.dead) continue;
    const helper = ps.some(q => q !== p && !q.dead && Math.hypot(q.x - p.x, q.z - p.z) < REVIVE.dist);
    p.revive = helper ? (p.revive || 0) + dt : Math.max(0, (p.revive || 0) - dt);
    if (p.revive >= REVIVE.time) {
      p.dead = false; p.hp = REVIVE.hp; p.revive = 0;
      if (net) net.send({ t: 'ev', list: [{ k: 'revived', id: p.id }] });
      if (p === player) revivedMe(); else logLine(`${p.name} is back on their feet`, true);
    }
  }
}
function revivedMe() { player.dead = false; $('downMsg').hidden = true; sound.rattle(null); logLine('Back on your feet!'); updateHUD(); }

// network: host sends a snapshot every 3 ticks, guests send their position
let netT = 0;
// where your body faces and your weapon points, as partners (and your own avatar) should show it
const bodyYaw = () => view3 ? player.face : input.yaw + input.free.x;
const bodyPitch = () => view3 ? (player.aiming || time - (player.firedT ?? -9) < 1.4 ? input.pitch : 0) : input.pitch + input.free.y;
function netTick() {
  if (!net || ++netT % 3) return;
  const w = WEAPONS.indexOf(player.weapon) + (hasShield() ? 0 : 16), blk = player.blocking ? 1 : player.aiming ? 2 : player.shieldAside ? 3 : 0, cr = player.climb ? 2 : player.dodge ? 3 : player.mantle ? 4 : player.crouch ? 1 : 0, tc = player.torch ? 1 : 0, ln = +(player.leanOff || 0).toFixed(2), wc = wornCode(player.worn);
  const me = [myId, +player.x.toFixed(2), +player.z.toFixed(2), +player.h.toFixed(2), +bodyYaw().toFixed(3), +bodyPitch().toFixed(3), w, blk, cr, tc, ln, wc];   // partners see where the weapon points
  if (isHost()) {
    const pl = allPlayers().map(p => p === player ? [...me.slice(0, 6), Math.round(p.hp), p.dead ? 1 : 0, +(p.revive || 0).toFixed(2), w, blk, cr, tc, ln, wc]
      : [p.id, p.x, p.z, p.h, p.yaw, p.pitch, Math.round(p.hp), p.dead ? 1 : 0, +(p.revive || 0).toFixed(2), (p.w || 0) + (p.noShield ? 16 : 0), p.blk || 0, p.climb ? 2 : p.dodge ? 3 : p.mantle ? 4 : p.crouch ? 1 : 0, p.torch === false ? 0 : 1, p.lean || 0, wornCode(p.worn)]);
    net.send({ t: 's', sk: skeletons.map(snapSkeleton), pl });
  } else net.send({ t: 'p', p: me });
}

const _upM = new Matrix();
function render(dt, cmd) {
  time += dt;
  const bob = Math.sin(player.bob) * 0.035, sway = Math.cos(player.bob * 0.5) * 0.02;
  const shake = player.shake > 0 ? (Math.random() - 0.5) * player.shake * 0.12 : 0;
  player.crouchK = (player.crouchK || 0) + ((player.crouch ? 1 : 0) - (player.crouchK || 0)) * Math.min(1, dt * 10);
  const eyeH = player.dead ? player.h + 0.35 * modelK : player.h + eyeAt(player.crouchK) + bob * modelK;
  const lo = player.leanOff || 0;
  const ak = player.aimK = (player.aimK || 0) + ((player.aiming ? 1 : 0) - (player.aimK || 0)) * Math.min(1, dt * 14);
  if (view3) placeCamera3(dt, ak, shake);
  else {
    const ef = player.dead ? 0 : eyeFwd(player.crouchK);
    camera.position.set(player.x + Math.cos(input.yaw) * lo + Math.sin(input.yaw) * ef, eyeH - lo * lo * (myEyes().lean[0] + (myEyes().lean[1] - myEyes().lean[0]) * player.crouchK), player.z - Math.sin(input.yaw) * lo + Math.cos(input.yaw) * ef);
    camera.rotation.set(input.pitch + shake, input.yaw + shake * 0.5, player.dead ? 0.6 : sway * 0.3 - (player.lean || 0) * LEAN.roll);
  }
  // (the engine works out which way is up only when the roll changes: standing still, an old one stayed and the view tilted as you looked round)
  Matrix.RotationYawPitchRollToRef(camera.rotation.y, camera.rotation.x, camera.rotation.z, _upM); Vector3.TransformNormalFromFloatsToRef(0, 1, 0, _upM, camera.upVector);
  // held items: sway with steps, kick back when firing, hide the bolt while reloading
  const swapDip = player.swap > 0 ? Math.sin(player.swap / 0.3 * Math.PI) * 0.25 : 0;
  held.position.set(sway * 0.6, bob * 0.5 - player.recoil * 0.02 - swapDip, -player.recoil * 0.08);
  // aim: zoom, slow the look, bring the sights to the eye, drop the torch hand a little
  camera.fov = FOV * (1 - (1 - (AIM.zoom[player.weapon] || 1)) * ak);
  input.aimScale = 1 - (1 - AIM.sens) * ak;
  $('crosshair').classList.toggle('aim', ak > 0.5); $('crosshair').classList.toggle('none', view3 && isMelee(player.weapon));
  const fr = input.free;
  aimPivot.rotation.set(fr.y, fr.x, 0);
  { // the dot follows the muzzle
    const ch = $('crosshair'), H = canvas.clientHeight, W = canvas.clientWidth, t = Math.tan(camera.fov / 2);
    const px = Math.tan(fr.x) / t * H / 2, py = Math.tan(fr.y) / Math.cos(fr.x) / t * H / 2;
    ch.style.transform = Math.abs(px) + Math.abs(py) > 0.3 ? `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)` : '';
  }
  bow.position.set(0.2 * (1 - ak), -0.24 + 0.175 * ak, 0.56 + 0.02 * ak);
  // the zoom would magnify the held weapon too: push it out by the same factor (it keeps its place on screen,
  // and its size, while the world beyond grows)
  const unzoom = Math.tan(FOV / 2) / Math.tan(camera.fov / 2);
  bow.position.scaleInPlace(unzoom);
  bow.rotation.x = -player.recoil * 0.25;
  reloadDip = 0;
  poseBowReload(unzoom);
  poseLongbow(ak, unzoom);
  held.setEnabled(!player.dead && !view3);
  const onWall = !!player.climb, w = onWall ? 'rock' : player.weapon, swordOut = isMelee(w), shieldOut = !onWall && shieldArm(w) && hasShield(); poseClimb(onWall);
  const tk = player.torchK = player.torchK + ((player.torch ? 1 : 0) - player.torchK) * Math.min(1, dt * 7);
  // (with both hands on a weapon the torch hangs on the belt: it burns, out of view)
  const torchUp = !shieldOut && !onWall && !TWO_HANDS.has(w) && tk > 0.03 && !view3;
  const shieldTorch = shieldOut && tk > 0.5 && !view3;
  shTorch.setEnabled(shieldTorch);
  const flameHolder = shieldTorch ? shTorch : torchHand;
  if (flameEmitter.parent !== flameHolder) { flameEmitter.parent = flameHolder; flameEmitter.position.y = shieldTorch ? SHIELD_FLAME : HAND_FLAME; }
  bow.setEnabled(w === 'bow'); showArm(swordOut ? w : null); shield.setEnabled(shieldOut); torchHand.setEnabled(torchUp);
  torchHand.position.set(-0.36 * unzoom, (-0.27 - (1 - tk) * 0.55 - reloadDip * 0.45 - ak * 0.12) * unzoom, 0.62 * unzoom); torchHand.rotation.z = 0.22 + (1 - tk) * 0.5;
  const flameUp = torchUp || shieldTorch;
  if (flameUp !== handFlameOn) { handFlameOn = flameUp; if (!flameUp) { handFlame.ps.stop(); handFlame.sp.stop(); } else { handFlame.ps.start(); handFlame.sp.start(); } }
  if (swordOut) {
    const st = strokeOf(w, player.swing > 0 ? player.swingKind : player.swordMode), s = player.swing > 0 ? 1 - player.swing / attackOf(w, st).time : 0;
    const [, x, y, z, rx, rz] = swingPose(s, KEYS[w][st]);
    const low = player.blocking ? 0.12 : 0;
    sword.position.set(x + low * 0.5, y - low, z); sword.rotation.set(rx + low, 0, rz + low);
    poseSwordArm();
    const b = player.blockK = (player.blockK || 0) + ((player.blocking ? 1 : 0) - (player.blockK || 0)) * Math.min(1, dt * 16);
    const kick = player.shieldKick * 0.06;
    // swung out to the left while the sword strikes from behind it
    const ad = player.asideK = (player.asideK || 0) + ((player.shieldAside ? 1 : 0) - (player.asideK || 0)) * Math.min(1, dt * 18);
    shield.position.set(-0.42 + 0.27 * b - 0.22 * ad, -0.42 + 0.16 * b - kick * 0.5 + 0.06 * ad, 0.62 - 0.1 * b - kick - 0.08 * ad);
    shield.rotation.set(0.15 - 0.1 * b, -0.75 + 0.7 * b - 0.55 * ad, 0.1 + 0.15 * ad);
    shTorch.rotation.z = -0.22 + 0.75 * b;     // leaning out to the left as the shield comes up, so the stick stays out of the view
  }
  const nocked = w === 'longbow' ? lbArrow : loadedBolt;
  if (fireTipEm.parent !== nocked) { fireTipEm.parent = nocked; fireTipEm.position.y = w === 'longbow' ? LBOW.arrow / 2 : 0.17; }
  const tipLit = player.boltKind === 'fire' && !!SHOTS[w] && (w === 'longbow' ? lbArrow.isEnabled(false) : loadedBolt.isVisible) && !view3 && !player.dead && player.swap <= 0;
  if (tipLit !== fireTipOn) { fireTipOn = tipLit; if (tipLit) { fireTip.ps.start(); fireTip.sp.start(); } else { fireTip.ps.stop(); fireTip.sp.stop(); } }
  // flicker
  const fl = (s) => 0.82 + 0.1 * Math.sin(time * 11 + s) + 0.06 * Math.sin(time * 23.7 + s * 2.1) + 0.04 * Math.sin(time * 41 + s);
  torchLight.intensity = (TORCH.glow + (1.1 - TORCH.glow) * tk) * fl(0.3); heldLight.intensity = (0.45 + 0.65 * tk) * fl(0.3);
  for (const t of built.torches) t.light.intensity = t.moon ? t.base : t.base * fl(t.seed);
  partnerLights(dt);
  for (const rp of remotes.values()) if (rp.avatar) {
    rp.avatar.root.scaling.setAll(BODY);
    rp.avatar.setHittable(canHurt(myId, rp.id) && !rp.dead);
    rp.avatar.update(rp, dt, time);
    // name tag above their head
    const pos = Vector3.Project(new Vector3(rp.avatar.cur.x, rp.avatar.cur.h + 2.0, rp.avatar.cur.z), Matrix.IdentityReadOnly, scene.getTransformMatrix(), camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight()));
    // (when the host hides players, a name shows only while you could see them: no names through walls)
    const vis = pos.z > 0 && pos.z < 1 && (reveal || (Math.hypot(rp.x - player.x, rp.z - player.z) < 30 && Math.abs(rp.h - player.h) < 2.5 && lineOfSight(level, player.x, player.z, rp.x, rp.z)));
    const sc = engine.getHardwareScalingLevel();
    rp.avatar.tag.style.display = vis ? 'block' : 'none';
    if (vis) rp.avatar.tag.style.transform = `translate(${pos.x * sc}px, ${pos.y * sc}px) translate(-50%, -100%)`;
    rp.avatar.tag.textContent = rp.dead ? `${rp.name} — down` : rp.name;
  }
  // your own body: seen from behind in third person, and in mirrors
  dressTick(); updateMirrors(); hideBehindWalls();
  const mirrored = mirrorInView();
  if (view3 || mirrored) {
    selfAv.root.setEnabled(true);
    selfAv.root.scaling.setAll(BODY);
    selfAv.update({ x: player.x, z: player.z, h: player.h, yaw: bodyYaw(), pitch: bodyPitch(), w: WEAPONS.indexOf(player.weapon), noShield: !hasShield(),
      blk: player.blocking ? 1 : player.aiming ? 2 : player.shieldAside ? 3 : 0, firedT: player.firedT, crouch: player.crouch ? 1 : 0, climb: !!player.climb, dodge: !!player.dodge, mantle: !!player.mantle, fast: player.flurry ? DUEL.flurry.fast : 1, charge: player.charge > 0.2, fight: !!player.lock || foeNear(), torch: player.torch, lean: player.leanOff || 0, swingT: player.swingT, swingKind: player.swingKind, dead: player.dead, speed: Math.hypot(player.vx, player.vz), vx: player.vx, vz: player.vz }, dt, time, true);
    // too close (backed against a wall): step out of the camera's way rather than fill the screen
    if (view3 && camDist < TP.near && !mirrored) selfAv.root.setEnabled(false);
  } else selfAv.root.setEnabled(false);
  if (view3) {
    // your torch lights the world from the flame in your hand
    selfAv.flameAt.computeWorldMatrix(true);
    torchLight.position.copyFrom(selfAv.flameAt.getAbsolutePosition());
  }
  { const el = $('lock'), L = view3 && !player.dead ? player.lock : null; let on = false;
    if (L) { const q = Vector3.Project(new Vector3(L.x, L.h + 2.05 * (L.st?.scale || 1), L.z), Matrix.IdentityReadOnly, scene.getTransformMatrix(), camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight())), z = engine.getHardwareScalingLevel(); on = q.z > 0 && q.z < 1; if (on) el.style.transform = `translate(${q.x * z}px, ${q.y * z}px) translate(-50%, -100%)`; }
    el.hidden = !on; $('tLock').classList.toggle('down', !!L); }
  syncWounds();
  // revive prompt: you are next to a downed partner
  let rev = null;
  for (const rp of remotes.values()) if (rp.dead && !player.dead && Math.hypot(rp.x - player.x, rp.z - player.z) < REVIVE.dist) rev = rp;
  $('revive').hidden = !rev;
  if (rev) $('revive').textContent = `Reviving ${rev.name}… ${Math.min(100, Math.round((rev.revive || 0) / REVIVE.time * 100))}%`;
  if (player.dead && party() && !dm) $('downMsg').textContent = player.revive > 0 ? `Being revived… ${Math.min(100, Math.round(player.revive / REVIVE.time * 100))}%` : 'You are down. Your partner can revive you by standing next to you.';
  automap.draw(player, input.yaw, skeletons, built.torches, [...remotes.values()], reveal);
  blood.update(dt); bossBarTick(dt);
  sound.setListener(player.x, player.z, input.yaw);
  // the open night beyond the ledge (only drawn when you are near it) and the water's slow ripples
  // (in the graveyard the sky is always there: full out under it, a little from inside the mausoleum)
  const under = !land.world?.zones[land.here] || !!land.world.zones[land.here].link;
  const outK = under ? 0 : floor.surface ? ((level.free ? level.free.sky(player.x, player.z) > 0 : isOpen(charAt(level, Math.floor(player.x / CELL), Math.floor(player.z / CELL)))) ? 1 : 0.3) : nearLedge(player.x, player.z);
  outside.root.setEnabled(outK > 0);
  if (outK > 0) outside.follow(camera.position);
  nightTick(under ? -1 : outK, dt);
  land.tick(dt, player.x, player.z);
  sound.setPlace(outK, under || waterDepth(level, player.x, player.z) > 0 || player.h - (floor.part?.lift || 0) < -3.5 ? 1 : 0);
  if (built.M.water.bumpTexture) { built.M.water.bumpTexture.uOffset += dt * 0.012; built.M.water.bumpTexture.vOffset += dt * 0.007; }
  if (built.M.lava) { const t = built.M.lava.emissiveTexture, k = 0.82 + 0.1 * Math.sin(time * 0.9); t.uOffset += dt * 0.006; t.vOffset += dt * 0.004; t.level = k; }
  sound.update(dt);
  // HUD timers
  const rl = SHOTS[player.weapon]?.reload;
  $('reload').classList.toggle('on', player.reload > 0 && !!rl);
  if (rl) $('reload').firstElementChild.style.width = Math.max(0, 1 - player.reload / rl) * 100 + '%';
  if (popupT > 0 && (popupT -= dt) <= 0) $('popup').classList.remove('on');
  { // what F (USE) would do here
    if (needClick && (input.locked || state !== 'playing')) needClick = false;
    const t = state !== 'playing' ? '' : needClick ? 'Click to look around' : promptFor(inReach());
    if (t !== lastPrompt) { lastPrompt = t; $('prompt').textContent = t; $('prompt').hidden = !t; }
  }
  if (hitT > 0 && (hitT -= dt) <= 0) $('hitmark').classList.remove('on');
}

// third person: orbit behind the body at the camera's yaw and pitch, over the right shoulder; walls, floors and
// ceilings pull the camera in (fast) and it eases back out (slowly)
// partners' torches are real lights, and a wall can only take so many: only the nearest few light the tunnels
// (the rest still burn, they just don't cast light), so the wall torches keep their place in the light lists
const PARTNER_LIGHTS = 3;
let partnerLightT = 0;
function partnerLights(dt) {
  if ((partnerLightT -= dt) > 0) return;
  partnerLightT = 0.4;
  const near = [...remotes.values()].filter(r => r.avatar).sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
  near.forEach((r, i) => { const on = i < PARTNER_LIGHTS; if (r.avatar.light.isEnabled() !== on) r.avatar.light.setEnabled(on); });
}
function placeCamera3(dt, ak, shake) {
  const ck = player.crouchK || 0;
  // it follows a little behind you, as if on a line; aiming, it stays with you. Never higher than the roof allows
  const at = camAt, far = Math.hypot(player.x - at.x, player.h - at.y, player.z - at.z), hold = far > 4 || player.dead || !dt && far > 1;
  const kf = hold ? 1 : Math.min(1, dt * (TP.follow + 20 * ak)), kr = hold ? 1 : Math.min(1, dt * (TP.rise + 20 * ak));
  at.x += (player.x - at.x) * kf; at.z += (player.z - at.z) * kf; at.y += (player.h - at.y) * kr;
  const lx = player.x - at.x, lz = player.z - at.z, lag = Math.hypot(lx, lz); if (lag > TP.lag) { at.x = player.x - lx / lag * TP.lag; at.z = player.z - lz / lag * TP.lag; }
  const tall = player.dead ? 0.7 : (TP.height + (TP.aimHeight - TP.height) * ak - 0.42 * ck) * modelK, low = Math.min(tall, 1.3), piv = new Vector3(at.x, at.y + low, at.z);
  if (tall > low) piv.y += camRoom(piv, new Vector3(0, 1, 0), tall - low);
  const yaw = input.yaw, pitch = input.pitch;
  const f = new Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const r = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  lockK += ((player.lock && !player.aiming ? 1 : 0) - lockK) * Math.min(1, dt * 5);
  const side = (TP.side + 0.75 * lockK * (1 - ak) + (TP.aimSide - TP.side) * ak) * (player.dead ? 0 : 1);
  const sideRoom = side > 0 ? camRoom(piv, r, side) : 0;
  const shoulder = piv.add(r.scale(sideRoom));
  const want = player.dead ? TP.dist + 0.6 : TP.dist + (TP.aimDist - TP.dist) * ak;
  const back = f.scale(-1);
  const room = camRoom(shoulder, back, want);
  camDist = room < camDist ? room : camDist + (Math.min(want, room) - camDist) * Math.min(1, dt * 4);
  camera.position.copyFrom(shoulder.add(back.scale(camDist)));
  camera.rotation.set(pitch + shake, yaw + shake * 0.5, 0);
}

let last = performance.now(), frameAt = 0;
engine.runRenderLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const running = net ? (state !== 'menu' && !stats.over) || (state === 'playing') : state === 'playing';
  if (running || (state !== 'menu' && player.dead)) {
    acc += dt;
    while (acc >= DT) { if (running) tick(DT); acc -= DT; }
  }
  if (autoSharp && state === 'playing' && sharp.frame(now - (frameAt || now))) applyResolution();
  perf.start();
  render(dt);
  perf.lap('prepare');
  perf.beforeDraw();
  scene.render();
  perf.lap('draw');
  perf.frame(now - (frameAt || now)); frameAt = now;
});

perf.counts = () => {
  let particles = 0, emitters = 0;
  for (const ps of scene.particleSystems) if (ps.isStarted() && ps.isAlive?.() !== false) { emitters++; particles += ps.getActiveCount(); }
  return {
    active: scene.getActiveMeshes().length,
    monsters: skeletons.filter(s => !s.body.dead && s.state !== 'dormant').length, monstersAll: skeletons.length,
    lights: scene.lights.filter(l => l.isEnabled() && l.intensity > 0).length,
    particles, emitters, bolts: stuck.length, debris: debris?.items.length ?? 0, players: allPlayers().length,
  };
};
if (localStorage.getItem('cata.perf')) { perf.toggle(true); $('perfBox').checked = true; }
newGame();
resyncLights();      // the level was built before the carried torch got its priority
setState('menu');
// ready: wait until every shader has compiled once, then enable the start button
scene.executeWhenReady(() => {
  $('loading').hidden = true;
  $('go').disabled = false; $('go').textContent = 'Play alone'; $('rushBtn').disabled = false;
  for (const id of ['hostBtn', 'joinBtn']) $(id).disabled = false;
  drawBots();
});

// ------------------------------------------------------------------ deathmatch
// Players can hurt each other (the undead are still about). The shooter finds the zone it hit on a partner's body
// and asks the host; the host checks the shield, takes the damage off and tells everyone. Two rules, chosen by the
// host in the lobby: 'respawn' (back after a few seconds, first to DM.toWin kills wins) and 'last' (no coming back,
// the last one alive wins). There is no reviving in a deathmatch.
const DM = { respawn: 3, toWin: 10 };
function setMode(mode) {
  dm = party() && (mode === 'respawn' || mode === 'last') ? { rule: mode, score: new Map() } : null;
  rushMode = mode === 'rush';
  document.body.classList.toggle('rush', rushMode);
  document.body.classList.toggle('dm', !!dm);
  $('scoreBoard').hidden = !dm;
  drawScore();
}
// spawn points spread over the upper floors, away from the undead's resting places: each next one as far as can be
// from those already picked
var dmSpawnList = null;   // var: the first floor is entered before this line runs
function dmSpawns() {
  if (dmSpawnList) return dmSpawnList;
  const cells = [];
  for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) {
    const ch = charAt(level, c, r);
    if ('.Pyjld'.includes(ch) && !level.skeletons.some(k => Math.abs(k.c - c) + Math.abs(k.r - r) < 3)) cells.push({ c, r });
  }
  const pick = [cells.find(q => q.c === level.start.c && q.r === level.start.r) || cells[0]];
  while (pick.length < 8 && pick.length < cells.length) {
    let best = null, bd = -1;
    for (const q of cells) { const d = Math.min(...pick.map(p => Math.hypot(p.c - q.c, p.r - q.r))); if (d > bd) { bd = d; best = q; } }
    pick.push(best);
  }
  return (dmSpawnList = pick.map(q => cellCenter(q.c, q.r)));
}
// a respawn: the spawn point farthest from everyone still standing
function dmRespawnPoint(p) {
  const others = allPlayers().filter(q => q !== p && !q.dead);
  let best = dmSpawns()[0], bd = -1;
  for (const sp of dmSpawns()) { const d = others.length ? Math.min(...others.map(q => Math.hypot(q.x - sp.x, q.z - sp.z))) : Math.random(); if (d > bd) { bd = d; best = sp; } }
  return best;
}
const score = id => { if (!dm.score.has(id)) dm.score.set(id, { k: 0, d: 0 }); return dm.score.get(id); };
const scoreList = () => dm ? [...dm.score].map(([id, v]) => [id, v.k, v.d]) : [];
function setScore(list) {
  if (!dm || !Array.isArray(list)) return;
  for (const [id, k, d] of list) dm.score.set(id, { k, d });
  drawScore();
}
function drawScore() {
  if (!dm) { $('scoreBoard').innerHTML = ''; return; }
  const ps = allPlayers().map(p => ({ id: p.id, name: nameOf(p.id), dead: p.dead, ...(dm.score.get(p.id) || { k: 0, d: 0 }) }));
  ps.sort((a, b) => b.k - a.k || a.d - b.d);
  const head = dm.rule === 'respawn' ? `First to ${DM.toWin}` : 'Last one standing';
  $('scoreBoard').innerHTML = `<div class="sbHead">${head}</div>` + ps.map(p => `<div class="${p.dead ? 'out' : ''}" style="color:${COLORS[p.id % COLORS.length]}"><span>${escapeHtml(p.name)}${p.id === myId ? ' (you)' : ''}</span><b>${p.k}</b></div>`).join('');
}
// you hit a partner: show it at once, then let the host decide
function pvpHit(pid, w, list, dir, pt) {
  if (!canHurt(myId, pid) || !list.length) return;
  blood.spray(pt, dir, "blood", 14); sound.fleshHit(pt, list.some(([z]) => z === 'head'));
  if (isHost()) authPvp(myId, pid, w, list, dir);
  else net.send({ t: 'phit', pid, w, list, dir: [dir.x, dir.y, dir.z] });
}
// host: the damage (zones as for the undead), the shield, a kill
function authPvp(by, pid, w, list, dir) {
  if (!canHurt(by, pid) || stats.over || state === 'menu') return;
  const p = pid === myId ? player : remotes.get(pid), att = by === myId ? player : remotes.get(by);
  if (!p || p.dead || !att) return;
  const cap = DMG[w] ?? BOLT.dmg;
  let dmg = 0, zone = 'torso', top = -1;
  const per = {};
  for (const [z, d] of list.slice(0, 1)) {
    if (!ZONES[z]) continue;
    const x = Math.min(cap, Math.max(0, +d || 0)) * ZONES[z].mult;
    dmg += x; per[z] = (per[z] || 0) + x;
    if (per[z] > top) { top = per[z]; zone = z; }
  }
  const blk = shieldBlocks(p, att);
  if (blk) dmg = blk.perfect ? 0 : dmg * SHIELD.chip;
  dmg = armoured(p.worn, dmg);
  if (!dm) dmg *= FF.k;              // friendly fire: a glancing share of it
  dmg = Math.round(dmg);
  p.hp -= dmg;
  const down = p.hp <= 0;
  if (down) { p.hp = 0; p.dead = true; p.revive = 0; if (dm) score(by).k++; }
  const e = { k: 'phurt', id: pid, by, w, zone, dmg, down, blk: blk ? (blk.perfect ? 2 : 1) : 0, score: down && dm ? scoreList() : undefined, ff: dm ? 0 : 1 };
  if (net) net.send({ t: 'ev', list: [e] });
  onPvp(e);
  checkOutcome();
}
// everyone: what a partner's blow did
function onPvp(e) {
  if (e.score) setScore(e.score);
  const victim = e.id === myId, mine = e.by === myId;
  if (victim) {
    if (isGuest()) { player.hp = Math.max(0, player.hp - e.dmg); if (e.down) player.dead = true; }
    if (e.down) player.killedBy = nameOf(e.by);
    if (e.blk) { woundAt('armL', e.dmg); blockedMe(e.blk === 2, e.dmg); }
    else { woundAt(e.zone, e.dmg); hurtMe(null, e.down); }
    if (e.ff && !e.blk) { $('popup').innerHTML = `<span class="crit">${escapeHtml(nameOf(e.by))} hit you! −${e.dmg}</span>`; $('popup').classList.add('on'); popupT = 0.6; }
  } else if (e.blk) sound.block(e.blk === 2);
  if (mine && !victim) {
    stats.hits++;
    const what = e.blk === 2 ? 'perfect block' : e.blk ? `blocked −${e.dmg}` : `${ZONES[e.zone]?.label || ''} −${e.dmg}`;
    $('popup').innerHTML = `<span class="${e.down ? 'kill' : e.zone === 'head' ? 'crit' : ''}">${e.ff ? 'Friendly fire! ' : ''}${escapeHtml(nameOf(e.id))} · ${what}${e.down ? (e.ff ? ' · down' : ' · killed') : ''}</span>`;
    $('popup').classList.add('on'); popupT = 0.05;
    const hm = $('hitmark'); hm.classList.add('on'); hm.classList.toggle('kill', e.down); hitT = 0.08;
  }
  if (e.down) logLine(e.ff ? `${nameOf(e.by)} knocked down ${nameOf(e.id)} — friendly fire!` : `${nameOf(e.by)} killed ${nameOf(e.id)}`, true);
  else if (e.ff && !e.blk && !victim && !mine) logLine(`${nameOf(e.by)} hit ${nameOf(e.id)} — careful!`, true);
  if (dm) drawScore();
}
// everyone: someone is back in the fight somewhere else
function onRespawn(e) {
  const p = e.id === myId ? player : remotes.get(e.id);
  if (!p) return;
  p.x = e.x; p.z = e.z; p.h = heightAt(level, e.x, e.z); p.dead = false; p.hp = P.hp; p.revive = 0;
  if (p === player) {
    player.vx = player.vy = player.vz = 0; player.killedBy = null; player.swing = 0; player.blocking = false;
    for (const z in player.wounds) player.wounds[z] = 0;
    woundHp = P.hp; drawMe();
    $('downMsg').hidden = true; sound.rattle(null); logLine('Back in the fight!'); updateHUD();
  } else if (p.avatar) p.avatar.cur = null;
  drawScore();
}
// host, each tick: count the fallen (to anything), bring them back after a while (respawn rule)
function dmTick(dt) {
  if (!dm || !party()) return;
  let changed = false;
  for (const p of allPlayers()) {
    if (p.dead && !p.dmDown) { p.dmDown = true; p.respawnT = 0; score(p.id).d++; changed = true; }
    if (!p.dead) { p.dmDown = false; continue; }
    if (dm.rule !== 'respawn' || stats.over) continue;
    p.respawnT += dt;
    if (p.respawnT >= DM.respawn) {
      const sp = dmRespawnPoint(p), e = { k: 'respawn', id: p.id, x: sp.x, z: sp.z };
      if (net) net.send({ t: 'ev', list: [e] }); onRespawn(e);
    }
  }
  if (changed) { if (net) net.send({ t: 'ev', list: [{ k: 'score', score: scoreList() }] }); drawScore(); checkOutcome(); }
}
// host: has someone won?
function dmOutcome() {
  const ps = allPlayers();
  let winner = null;
  if (dm.rule === 'respawn') { for (const p of ps) if (score(p.id).k >= DM.toWin) winner = p.id; }
  else if (ps.length > 1) { const alive = ps.filter(p => !p.dead); if (alive.length <= 1) winner = alive.length ? alive[0].id : -1; }
  if (winner === null) return;
  stats.over = true;
  if (net) net.send({ t: 'over', dm: true, winner, score: scoreList() });
  dmOver(winner, scoreList());
}
function dmOver(winner, list) {
  setScore(list);
  dm.winner = winner;
  $('won').querySelector('h2').textContent = 'You win the deathmatch!';
  $('dead').querySelector('h2').textContent = winner === -1 ? 'Nobody is left standing' : `${nameOf(winner)} wins the deathmatch`;
  if (winner === myId) win(); else die();
}
function dmSummary() {
  if (!dm) return '';
  const ps = allPlayers().map(p => ({ id: p.id, name: nameOf(p.id), ...(dm.score.get(p.id) || { k: 0, d: 0 }) })).sort((a, b) => b.k - a.k || a.d - b.d);
  const w = dm.winner == null ? '' : dm.winner === -1 ? 'Nobody is left standing.<br>' : (dm.winner === myId ? 'You win the deathmatch!<br>' : `${escapeHtml(nameOf(dm.winner))} wins the deathmatch!<br>`);
  return w + ps.map(p => `<span style="color:${COLORS[p.id % COLORS.length]}">${escapeHtml(p.name)}</span> · ${p.k} kill${p.k === 1 ? '' : 's'} · ${p.d} death${p.d === 1 ? '' : 's'}`).join('<br>') + '<br><br>';
}

// ------------------------------------------------------------------ bots
// Computer-played partners (bots.js). They exist on the host (or in a solo game) as remote players without a
// connection; the host plays them each tick and they reach the guests in the usual snapshots and messages.
// (brain, botWant, botSkill, bots and whoName are declared with the game state, above)
// the lowest free player number (1–7), counting guests still saying hello
function freeId() {
  const used = new Set([myId, ...remotes.keys(), ...(net?.conns?.keys?.() || [])]);
  for (let i = 1; i < 8; i++) if (!used.has(i)) return i;
  return null;
}
function addBot() {
  const id = freeId(); if (id == null) return null;
  const taken = new Set(bots().map(b => b.name));
  const name = BOT_NAMES.find(n => !taken.has(n)) || 'Bot ' + id;
  const rp = makeRemote(id, name, ['m', 'f', 'd'][Math.max(0, BOT_NAMES.indexOf(name)) % 3]);
  rp.isBot = true;
  makeBot(rp, botSkill);
  rp.bot.slot = bots().length;
  // joining a game under way: appear beside the host (in co-op)
  if (state !== 'menu' && !dm && !player.dead) {
    for (let i = 0; i < 12; i++) {
      const a = player.face + Math.PI + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5, x = player.x + Math.sin(a) * 1.4, z = player.z + Math.cos(a) * 1.4;
      if (!blocked(level, x, z, rp.r, player.h, allPlayers(), rp)) { rp.x = x; rp.z = z; rp.h = player.h; break; }
    }
  } else rp.h = heightAt(level, rp.x, rp.z);
  return rp;
}
function removeBot(rp) { rp.avatar?.dispose(); remotes.delete(rp.id); }
// solo or host: as many bots as asked for (fewer when people fill the room)
function syncBots() {
  if (isGuest()) return;
  const list = bots();
  while (list.length > botWant) removeBot(list.pop());
  while (bots().length < botWant && addBot());
  bots().forEach((b, i) => { b.bot.slot = i; b.bot.skill = botSkill; });
  if (net) net.send({ t: 'roster', roster: roster() });
  renderRoster(); drawBots();
  if (state !== 'menu') { drawScore(); checkOutcome(); }
}
function setBotWant(n) {
  botWant = Math.max(0, Math.min(7, n));
  localStorage.setItem('cata.bots', botWant);
  syncBots();
}
function drawBots() {
  const n = isGuest() ? bots().length : botWant;
  $('botN').textContent = $('pBotN').textContent = n;
  $('botRow').hidden = $('pBotRow').hidden = isGuest();
  if (!$('go').disabled) $('go').textContent = botWant && !net ? `Play with ${botWant} bot${botWant > 1 ? 's' : ''}` : 'Play alone';
  updateModeRow();
}
// the game choice: the host's lobby, or a solo game with bots
function updateModeRow() { $('modeRow').hidden = $('revealRow').hidden = isGuest() || (net ? $('startCoop').hidden : botWant === 0); }
$('botLess').onclick = $('pBotLess').onclick = () => setBotWant(botWant - 1);
$('botMore').onclick = $('pBotMore').onclick = () => setBotWant(botWant + 1);
$('botSkill').value = botSkill;
$('ffSel').value = ffMode;
$('diffSel').value = diff;
$('witsSel').value = tactics.wits;
$('witsSel').onchange = e => { tactics.wits = e.target.value; localStorage.setItem('cata.wits', tactics.wits); };
$('diffSel').onchange = e => { setDiff(e.target.value); localStorage.setItem('cata.diff', diff); drawBest(); };
drawBest();
$('ffSel').onchange = e => { ffMode = e.target.value; localStorage.setItem('cata.ff', ffMode); };
$('botSkill').onchange = e => { botSkill = e.target.value; localStorage.setItem('cata.botSkill', botSkill); for (const b of bots()) b.bot.skill = botSkill; };

// what the bots do with their hands (bots.js decides when)
const botCtx = {
  flee: (x, z) => fx.flee(x, z) || traps.flee(x, z),
  level, P, SWORD, STAB, BOLT, flowFor,
  players: () => allPlayers(), skeletons: () => skeletons, dm: () => dm, now: () => time, statsT: () => stats.t,
  others: b => { const o = skeletons.slice(); for (const p of allPlayers()) if (p !== b) o.push(p); return o; },
  shoot: botShoot, swing: botSwing, blow: botBlow,
};
const botEye = b => new Vector3(b.x + Math.sin(b.yaw) * 0.25, b.h + 1.35, b.z + Math.cos(b.yaw) * 0.25);
const notMine = b => m => shotPred(m) && m.metadata.pid !== b.id;
// the host's own body has no hit boxes on the host's screen: test a line against it by hand
function bodyHit(o, d, p, maxD) {
  const ox = o.x - p.x, oz = o.z - p.z, a = d.x * d.x + d.z * d.z;
  if (a < 1e-6) return null;
  const t = -(ox * d.x + oz * d.z) / a;
  if (t < 0 || t > maxD) return null;
  const cx = ox + d.x * t, cz = oz + d.z * t;
  if (cx * cx + cz * cz > 0.3 * 0.3) return null;
  const top = p.crouch ? 1.15 : 1.6, y = o.y + d.y * t - p.h;
  if (y < 0 || y > top) return null;
  const k = y / top, side = Math.random() < 0.5 ? 'L' : 'R';
  const zone = k > 0.8 ? 'head' : k > 0.48 ? (Math.random() < 0.25 ? 'arm' + side : 'torso') : 'leg' + side;
  return { zone, pt: new Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t) };
}
function pvpFrom(by, pid, w, list, dir, pt) { blood.spray(pt, dir, "blood", 14); sound.fleshHit(pt, list.some(([z]) => z === 'head')); authPvp(by, pid, w, list, dir); }
function botShoot(b, d) {
  const dir = new Vector3(d.x, d.y, d.z).normalize(), origin = botEye(b);
  const pick = scene.pickWithRay(new Ray(origin, dir, BOLT.range), m => notMine(b)(m) && m.metadata.pick !== 'player');
  const far = pick?.hit ? pick.distance : BOLT.range;
  let body = null;
  for (const p of allPlayers()) {
    if (p === b || p.dead || !canHurt(b.id, p.id)) continue;
    const h = bodyHit(origin, dir, p, far);
    if (h) { const t = Math.hypot(h.pt.x - origin.x, h.pt.z - origin.z); if (!body || t < body.t) body = { ...h, p, t }; }
  }
  if (body && !dm && Math.random() < 0.85) return;          // a friend in the line of fire: hold it (mostly)
  b.firedT = time;
  sound.twang({ x: b.x, z: b.z });
  wakeNear(b.x, b.z);
  if (net) net.send({ t: 'fire', id: b.id, x: b.x, z: b.z });
  if (body) { pvpFrom(b.id, body.p.id ?? myId, 'bow', [[body.zone, BOLT.dmg]], dir, body.pt); return; }
  if (!pick?.hit) return;
  const pt = pick.pickedPoint, md = pick.pickedMesh.metadata;
  if (md.pick === 'zone') { authHit(b.id, md.sk, md.zone, dir, pt, BOLT.dmg); return; }
  stickBolt(pt, dir, true);
  if (net) net.send({ t: 'bolt', p: [pt.x, pt.y, pt.z], d: [dir.x, dir.y, dir.z] });
}
function botSwing(b, kind) {
  b.swingT = time; b.swingKind = kind;
  sound.swing();
  if (net) net.send({ t: 'swing', id: b.id, k: kind === 'stab' ? 1 : 0 });
}
// the moment a bot's blade comes across: as swordBlow, from its eye the way it faces
function botBlow(b) {
  const stab = b.swingKind === 'stab', SW = stab ? STAB : SWORD, w = stab ? 'stab' : 'sword';
  const origin = new Vector3(b.x, b.h + 1.3, b.z), cy = Math.cos(b.yaw), sy = Math.sin(b.yaw);
  const look = (x, y, z) => new Vector3(x * cy + z * sy, y, z * cy - x * sy).normalize();
  const fwd = look(0, -Math.sin(b.pitch || 0), 1);
  // anyone it may hurt standing in the swing (the nearest)
  let near = null;
  for (const p of allPlayers()) {
    if (p === b || p.dead || !canHurt(b.id, p.id)) continue;
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    let a = Math.atan2(p.x - b.x, p.z - b.z) - b.yaw; while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
    if (d < SW.reach + 0.2 && Math.abs(a) < (stab ? 0.3 : 0.6) && Math.abs(p.h - b.h) < 1.2 && (!near || d < near.d)) near = { p, d };
  }
  // in co-op a monster closer than the friend takes the blow instead
  const foeCloser = !dm && near && skeletons.some(s => !s.body.dead && Math.hypot(s.x - b.x, s.z - b.z) < near.d);
  if (near && !foeCloser) {
    const p = near.p;
    pvpFrom(b.id, p.id ?? myId, w, [[Math.random() < 0.2 ? 'head' : 'torso', SW.dmg]], fwd, new Vector3(p.x, p.h + 1.1, p.z));
    return;
  }
  const fan = stab ? [[0, 0], [0, 0.3]] : [[0, 0], [-0.28, 0], [0.28, 0], [0, 0.35], [-0.5, 0.1], [0.5, 0.1]];
  let wall = null;
  for (const [dy, dp] of fan) {
    const d = look(Math.sin(dy), -Math.sin(dp + (b.pitch || 0) * 0.8), Math.cos(dy) * Math.cos(dp));
    const pick = scene.pickWithRay(new Ray(origin, d, SW.reach), notMine(b));
    if (!pick?.hit) continue;
    const md = pick.pickedMesh.metadata, pt = pick.pickedPoint;
    if (md.pick === 'player') continue;
    if (md.pick === 'zone') { authHit(b.id, md.sk, md.zone, fwd, pt, SW.dmg); return; }
    if (dy === 0 && dp === 0) wall = pt;
  }
  if (wall) { stoneChips(wall, 8); sound.clang(wall); }
}

// orders: from chat (built in), or from the AI commander
function setOrder(b, order) {
  const was = b.bot.order;
  if (order.do === 'hold') order.at = was.do === 'hold' && was.at ? was.at : { x: b.x, z: b.z };
  b.bot.order = order; b.bot.think = 0;
}
// a chat line on the host: the bots may take it as an order
function botsHear(id, text) {
  const bs = bots();
  const speaker = id === myId ? player : remotes.get(id);
  if (!bs.length || !speaker) return;
  if (speaker.bot) { brain.note(whoName(id), text); return; }
  if (brain.on && brain.failed < 2) { brain.hear(whoName(id), text); return; }
  const o = parseOrder(text, bs, speaker, allPlayers(), p => whoName(p.id));
  if (!o) return;
  o.bots.forEach((b, i) => {
    setOrder(b, { ...o.order });
    if (i === 0) { const lines = ACK[o.order.do]; botSay(b, lines[Math.floor(Math.random() * lines.length)].replace('{who}', o.order.who != null ? whoName(o.order.who) : 'you')); }
  });
}
function botSay(b, text) {
  chatLine(b.id, text);
  if (net) net.send({ t: 'chat', id: b.id, text });
  brain.note(b.name, text);
}
// the report the AI reads, a few lines of plain words
function aiReport(heard, fresh) {
  const bs = bots(); if (!bs.length) return null;
  const ps = allPlayers(), m = Math.round;
  const L = [];
  const left = skeletons.filter(s => !s.body.dead).length;
  L.push(dm ? `Mode: deathmatch (${dm.rule === 'respawn' ? `first to ${DM.toWin} kills` : 'last one standing'}). Kills: ${ps.map(p => `${whoName(p.id)} ${dm.score.get(p.id)?.k || 0}`).join(', ')}.`
    : `Mode: co-op against the undead. Undead left: ${left} of ${skeletons.length}.`);
  L.push('Players: ' + ps.map(p => `${whoName(p.id)} (${p.bot ? 'bot' : 'human'}, ${p.dead ? 'DOWN' : 'health ' + m(p.hp)})`).join('; ') + '.');
  for (const b of bs) {
    const o = b.bot.order, d = q => Math.hypot(q.x - b.x, q.z - b.z);
    const seen = skeletons.filter(s => !s.body.dead && d(s) < 20 && lineOfSight(level, b.x, b.z, s.x, s.z)).sort((p, q) => d(p) - d(q)).slice(0, 4)
      .map(s => `${s.label.toLowerCase()} ${m(d(s))} m${s.state === 'dormant' ? ' (resting)' : ''}`);
    const near = ps.filter(p => p !== b).map(p => `${whoName(p.id)} ${m(d(p))} m`).join(', ');
    L.push(`Bot ${b.name}: ${b.dead ? 'DOWN' : 'health ' + m(b.hp)}, ${b.w === 1 ? 'sword and shield' : 'crossbow'}, order: ${o.do}${o.who != null ? ' ' + whoName(o.who) : ''}. Sees: ${seen.join(', ') || 'no undead'}. Distances: ${near}.`);
  }
  if (heard.length) { L.push('Chat, oldest first:'); heard.forEach((h, i) => L.push(`${i >= heard.length - fresh ? '[NEW] ' : ''}${h.name}: ${h.text}`)); }
  else L.push('Chat: nothing said yet.');
  L.push('Give every bot its order (names: ' + bs.map(b => b.name).join(', ') + ').');
  return { text: L.join('\n'), names: bs.map(b => b.name) };
}
function aiOrders(orders) {
  if (!orders) { if (brain.failed === 1) logLine('Bots: ' + brain.lastStatus, true); return; }
  const ps = allPlayers();
  for (const o of orders) {
    const b = bots().find(x => x.name.toLowerCase() === o.name.toLowerCase()); if (!b) continue;
    const who = o.who ? ps.find(p => whoName(p.id).toLowerCase() === o.who.toLowerCase()) : null;
    const next = { do: ORDERS.includes(o.do) ? o.do : 'auto', who: who ? who.id : null };
    if (next.do !== b.bot.order.do || next.who !== b.bot.order.who) setOrder(b, next);
    if (o.say) botSay(b, o.say);
  }
}
function botsTick(dt) {
  if (!isHost()) return;
  for (const rp of remotes.values()) if (rp.bot) botTick(botCtx, rp, dt);
}
// the monsters' pack mind: what it may see and do (tactics.js)
const HINTS = { flank: 'Quick footsteps: something is going round behind you…', ambush: 'It has gone very quiet ahead…', lure: 'One of them is watching you…', fallback: 'It runs to fetch the others!' };
const MEN_HINTS = { flank: '"Get round behind them!"', ambush: 'The voices ahead have gone quiet…', lure: 'A raider beckons, then runs…', fallback: '"Fetch the others!"' };
const packCtx = w => ({ level, players: w.players, monsters: skeletons, flowFor, wake: sk => wake(sk, w), nameOf: p => whoName(p.id ?? myId),
  tell(kind, sk) {
    const near = p => Math.hypot(p.x - sk.x, p.z - sk.z) < 26;
    const text = (sk.st.human ? MEN_HINTS : HINTS)[kind];
    if (near(player)) logLine(text, true);
    for (const r of remotes.values()) if (!r.bot && net && near(r)) net.sendTo(r.id, { t: 'note', text });
    playSkEvent('wake', sk);
  } });
// the AI's turn: it leads the bots, the monsters, or both
const botJob = { kind: 'bots', report: aiReport, done: aiOrders };
const foeJob = { kind: 'foes', report: () => tactics.report(packCtx(world())), done: o => { if (o) tactics.lead(o, packCtx(world())); else if (brain.failed === 1 && !brain.on) logLine('Monsters: ' + brain.lastStatus, true); } };
function thinkTick(dt) {
  const jobs = [];
  if (brain.on && bots().length) jobs.push(botJob);
  if (brain.foes && !dm && tactics.W) jobs.push(foeJob);
  brain.tick(dt, jobs);
}

// chat: Enter (or the 💬 button) to say something to everyone; bots listen
function chatLine(id, text) {
  const li = document.createElement('li'), b = document.createElement('b');
  b.textContent = whoName(id) + ': '; b.style.color = COLORS[id % COLORS.length];
  li.append(b, document.createTextNode(text)); li.className = 'chat';
  const log = $('log'); log.prepend(li);
  [...log.children].forEach((x, i) => { x.classList.toggle('old', i > 0); if (i > 5) x.remove(); });
}
function say(text) {
  text = String(text || '').trim().slice(0, 140);
  if (!text) return;
  if (isGuest()) { net.send({ t: 'chat', text }); return; }
  chatLine(myId, text);
  if (net) net.send({ t: 'chat', id: myId, text });
  botsHear(myId, text);
}
let chatOpen = false;
function openChat() {
  if (state !== 'playing' || chatOpen) return;
  chatOpen = true; input.keys.clear(); input.fireHeld = false; input.blockHeld = false;
  $('chatForm').hidden = false; $('chatIn').value = ''; $('chatIn').focus();
}
function closeChat() { chatOpen = false; $('chatForm').hidden = true; $('chatIn').blur(); canvas.focus(); }
input.typing = () => chatOpen;
$('chatIn').addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Enter') { e.preventDefault(); say($('chatIn').value); closeChat(); }
  else if (e.key === 'Escape') { e.preventDefault(); closeChat(); }
});
$('chatForm').onsubmit = e => { e.preventDefault(); say($('chatIn').value); closeChat(); };
$('tChat').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (chatOpen) closeChat(); else openChat(); });

// the AI commander's settings (on the start screen)
$('aiOrigin').textContent = location.origin;
$('aiUrl').value = brain.cfg.url;
$('aiOn').checked = brain.cfg.on;
$('aiFoes').checked = brain.cfg.foes;
function aiStatus(t, ok = true) { $('aiStatus').textContent = t; $('aiStatus').classList.toggle('bad', !ok); }
brain.onStatus = aiStatus;
function fillModels(list) {
  const sel = $('aiModel');
  sel.innerHTML = '';
  for (const m of list) { const o = document.createElement('option'); o.value = o.textContent = m; sel.append(o); }
  if (brain.cfg.model && !list.includes(brain.cfg.model)) { const o = document.createElement('option'); o.value = o.textContent = brain.cfg.model; sel.prepend(o); }
  sel.value = brain.cfg.model || list[0] || '';
  brain.cfg.model = sel.value; brain.save();
}
if (brain.cfg.model) fillModels([]);
async function aiConnect() {
  brain.cfg.url = $('aiUrl').value.trim() || 'http://localhost:11434/v1'; brain.save();
  aiStatus('Connecting…');
  try {
    const list = await brain.models();
    fillModels(list);
    aiStatus(list.length ? `Connected: ${list.length} model${list.length > 1 ? 's' : ''}. Pick one and tick the box.` : 'Connected, but no models are installed (try: ollama pull llama3.2).', list.length > 0);
  } catch (e) { aiStatus(e instanceof TypeError ? `Can't reach ${brain.base()}. Is it running, and does it allow this page? (see above)` : 'Problem: ' + e.message, false); }
}
$('aiBtn').onclick = () => { $('aiBox').hidden = !$('aiBox').hidden; };
$('aiConnect').onclick = aiConnect;
$('aiUrl').onchange = () => { brain.cfg.url = $('aiUrl').value.trim(); brain.save(); };
$('aiModel').onchange = e => { brain.cfg.model = e.target.value; brain.save(); };
$('aiOn').onchange = e => {
  brain.cfg.on = e.target.checked; brain.save(); brain.failed = 0; brain.wait = 0.5;
  if (brain.on) aiStatus(`The AI (${brain.cfg.model}) will command the bots.`); else if (e.target.checked) aiStatus('Connect and pick a model first.', false);
};
$('aiFoes').onchange = e => {
  brain.cfg.foes = e.target.checked; brain.save(); brain.failed = 0; brain.wait = 0.5;
  if (brain.foes) aiStatus(`The AI (${brain.cfg.model}) will lead the monsters.`); else if (e.target.checked) aiStatus('Connect and pick a model first.', false);
};
brain.find().then(ok => { if (!ok) return; $('aiUrl').value = brain.cfg.url; $('aiOn').checked = $('aiFoes').checked = true; fillModels([brain.cfg.model]); document.querySelector('#aiBox .aiHelp').hidden = true; aiStatus(`Found ${brain.cfg.model}: it leads the monsters, and the bots if you have any.`); });

// ------------------------------------------------------------------ co-op lobby and messages
function makeRemote(id, name, look = 'm') {
  const sp = spawnFor(id);
  const rp = { id, name, look, color: COLORS[id % COLORS.length], x: sp.x, z: sp.z, h: 0, yaw: 0, pitch: 0, hp: P.hp, dead: false, revive: 0, r: P.radius, solid: true };
  rp.avatar = createAvatar(scene, M, id, name, $('hud'), { look, ground: groundAt });
  rp.avatar.light.excludedMeshes = heldMeshes;
  rp.avatar.makeSword(steel);
  resyncLights();
  remotes.set(id, rp);
  return rp;
}
function clearRemotes() { for (const rp of remotes.values()) rp.avatar?.dispose(); remotes.clear(); renderRoster(); }
function roster() { return [[myId, myName || (isHost() ? 'Host' : 'Guest'), myLook, 0], ...[...remotes.values()].map(r => [r.id, r.name, r.look, r.isBot ? 1 : 0])].sort((a, b) => a[0] - b[0]); }
// a partner chose another character: rebuild their model where they stand
function relook(rp, look) {
  if (rp.look === look) return;
  rp.look = look; newAvatar(rp);
}
// a partner put something on or took it off: the same, once it stays that way for a moment
function dressRemote(rp, code) {
  if (wornCode(rp.worn) !== code) rp.worn = wornOf(code);
}
function dressTick() {
  for (const rp of remotes.values()) {
    const code = wornCode(rp.worn); if (code === (rp.avatar?.wornCode || 0)) { rp.dressAt = 0; continue; }
    if (rp.dressAt !== code) { rp.dressAt = code; continue; }
    newAvatar(rp); break;      // (one a frame at most)
  }
}
function newAvatar(rp) {
  rp.avatar?.dispose();
  rp.avatar = createAvatar(scene, M, rp.id, rp.name, $('hud'), { look: rp.look, ground: groundAt, worn: rp.worn }); rp.avatar.wornCode = wornCode(rp.worn);
  rp.avatar.light.excludedMeshes = heldMeshes;
  resyncLights();
}
function renderRoster() {
  $('roster').innerHTML = roster().map(([id, n, , bot]) => `<li style="color:${COLORS[id % COLORS.length]}">${escapeHtml(n)}${id === myId ? ' (you)' : ''}${id === 0 ? ' · host' : ''}${bot ? ' · bot' : ''}</li>`).join('');
}
function escapeHtml(t) { return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function lobbyStatus(t) { $('netStatus').textContent = t; }
// while in a lobby, hide the controls list so the room code fits on small screens
function showLobby(on) {
  $('lobby').hidden = !on;
  $('start').classList.toggle('lobbyOn', on);
  if (on) $('lobby').scrollIntoView({ block: 'nearest' });
}
function readName() {
  myName = ($('nameIn').value || '').trim().slice(0, 16) || (myName || 'Player');
  localStorage.setItem('cata.name', myName);
  return myName;
}

async function hostGame() {
  readName();
  sound.start();
  if (net) net.close();
  clearRemotes();
  net = new Net(); myId = 0;
  net.onStatus = lobbyStatus;
  // a place for each guest; when the room is full, a bot goes home to make room for a person
  net.pickId = () => { let id = freeId(); if (id == null) { const b = bots().pop(); if (b) { removeBot(b); net.send({ t: 'roster', roster: roster() }); renderRoster(); id = freeId(); } } return id; };
  setMode('coop');
  showLobby(true); $('roomCode').textContent = '····'; $('startCoop').hidden = true; $('enterBtn').hidden = true;
  syncBots();
  try {
    const code = await net.host(myName);
    $('roomCode').textContent = code;
    lobbyStatus('Tell your partners this code (up to 8 players). Start when everyone is in. The host\'s device does the most work, so a PC is best.');
    $('startCoop').hidden = false;
    renderRoster(); updateModeRow();
  } catch (e) { lobbyStatus('Could not open a room: ' + (e.type || e.message) + '. Check the internet connection and try again.'); }
  net.onJoin = (id, name, look) => {
    const rp = makeRemote(id, name, look);
    net.sendTo(id, { t: 'welcome', id, roster: roster() });
    net.send({ t: 'roster', roster: roster() });
    renderRoster();
    logLine(`${name} joined`, true);
    // joining a game already under way: bring them straight in
    if (state !== 'menu') net.sendTo(id, { t: 'start', late: true, mode: modeName(), reveal, score: dm ? scoreList() : null, seed: run.seed, depth: floor.depth, loot: lootWire(), spawned: spawnedWire(), awake: [...awake.keys()], gone: [...goneIds], doors: (land.world?.doors || []).filter(d => d.open || d.going).map(d => d.id), fires: fires.wire(), traps: (land.world?.traps || []).filter(t => t.spent).map(t => t.id), levers: (land.world?.gates || []).flatMap(g => g.pulled), rush: rushWire(), ff: ffMode, diff });
    sound.rattle(null);
    return rp;
  };
  net.onLeave = id => {
    const rp = remotes.get(id); if (!rp) return;
    rp.avatar?.dispose(); remotes.delete(id);
    net.send({ t: 'roster', roster: roster() });
    renderRoster(); logLine(`${rp.name} left`, true);
    syncBots();          // a bot may take the free place again
    checkOutcome();
  };
  net.onMessage = onHostMessage;
}

function onHostMessage(m, from) {
  const rp = remotes.get(from);
  if (m.t === 'p' && rp) {
    const wasUp = rp.blk;
    let tc, wc; [, rp.x, rp.z, rp.h, rp.yaw, rp.pitch, rp.w = 0, rp.blk = 0, rp.crouch = 0, tc = 1, rp.lean = 0, wc = 0] = m.p; dressRemote(rp, wc); rp.climb = rp.crouch === 2; rp.dodge = rp.crouch === 3; rp.mantle = rp.crouch === 4; if (rp.crouch > 1) rp.crouch = 0; rp.torch = tc !== 0; rp.noShield = rp.w >= 16; rp.w %= 16;      // (16 and up: no shield)
    if (rp.blk === 1 && wasUp !== 1) rp.blkSince = stats.t;
  }
  else if (m.t === 'look' && rp) { relook(rp, lookOf(m.look)); net.send({ t: 'roster', roster: roster() }); }
  else if (m.t === 'swing') { if (rp) { rp.swingT = time; rp.swingKind = m.k ? 'stab' : 'slash'; sound.swing(); } net.send(m, from); }
  else if (m.t === 'fire') { if (rp) rp.firedT = time; wakeNear(m.x, m.z, SHOTS[m.w]?.noise ?? 4); if (m.w === 'longbow') sound.loose({ x: m.x, z: m.z }); else sound.twang({ x: m.x, z: m.z }); net.send(m, from); }
  else if (m.t === 'phit' && Array.isArray(m.list) && Array.isArray(m.dir)) authPvp(from, m.pid, m.w, m.list, new Vector3(...m.dir));
  else if (m.t === 'hit') {
    const sk = skeletons.find(k => k.id === m.sk);
    authHit(from, sk, m.zone, new Vector3(...m.dir), new Vector3(...m.pt), DMG[m.w] || BOLT.dmg, { w: DMG[m.w] ? m.w : 'bow' });
  } else if (m.t === 'bolt') { stickBolt(new Vector3(...m.p), new Vector3(...m.d)); net.send(m, from); }
  else if (m.t === 'fbolt') { launchFire(new Vector3(...m.o), new Vector3(...m.p), m.end); net.send(m, from); }
  else if (m.t === 'slow' && rp) { const sk = skeletons.find(k => k.id === m.sk); if (sk && !sk.body.dead && Math.hypot(sk.x - rp.x, sk.z - rp.z) < 9 && !(stats.t < (rp.slowT || 0))) { rp.slowT = stats.t + 1; slowFoe(sk); } }
  else if (m.t === 'lever' && rp && exped()) { const l = land.world?.levers?.[m.id]; if (l && Math.hypot(l.x - rp.x, l.z - rp.z) < 4) leverPull(m.id); }
  else if (m.t === 'door' && rp && exped()) { const d = land.world?.doors?.[m.id]; if (d && Math.hypot(d.x - rp.x, d.z - rp.z) < 5) doorBlow(m.id, Math.max(0, Math.min(9, +m.n || 0)), from); }
  else if (m.t === 'fire+' && rp && exped() && level.free) { if (goodFire(m.e) && Math.hypot(m.e.x - rp.x, m.e.z - rp.z) < 5) placeFire(m.e); }
  else if (m.t === 'take' && rp && exped()) {
    const l = loot.find(q => q.id === m.id);
    if (l && ITEMS[m.item] && Math.hypot(l.x - rp.x, l.z - rp.z) < 4) { const arm = l.kind === 'arm' ? 1 : 0, [k, u] = lootTake(l, m.item, Math.min(+m.n || 0, 999)); if (k) net.sendTo(from, { t: 'got', item: m.item, n: k, u, arm }); }
  }
  else if (m.t === 'opened' && exped()) { const l = loot.find(q => q.id === m.id); if (l && !l.opened) { l.opened = true; lootChanged(l); net.send({ t: 'lootset', id: l.id, items: l.items, opened: 1 }); } }
  else if (m.t === 'drop' && rp && exped() && Array.isArray(m.items)) {
    const items = m.items.filter(([k, n]) => ITEMS[k] && n > 0 && n < 10000).map(([k, n, u]) => [k, Math.floor(n), wearing(k) ? leftIn(k, n, u) : null]);
    if (items.length) dropped(+m.x || rp.x, +m.z || rp.z, +m.h || rp.h, items);
  }
  else if (m.t === 'give' && rp && ITEMS[m.item] && m.n > 0) {
    if (m.to === myId) addToPack(m.item, Math.floor(m.n), `${rp.name} gives you`, m.u);
    else if (remotes.get(m.to)) net.sendTo(m.to, { t: 'gift', from, item: m.item, n: Math.floor(m.n), u: m.u });
  }
  else if (m.t === 'heal' && rp && !rp.dead && Math.abs(m.n) <= 100) {
    rp.hp = Math.max(0, Math.min(P.hp, rp.hp + m.n));
    if (rp.hp <= 0) { rp.dead = true; checkOutcome(); }
  }
  else if (m.t === 'descend' && rp && exped()) tryDescend(from);
  else if (m.t === 'chat' && typeof m.text === 'string' && rp) {
    const text = m.text.trim().slice(0, 140); if (!text) return;
    chatLine(from, text); net.send({ t: 'chat', id: from, text }); botsHear(from, text);
  }
}

async function joinGame() {
  readName();
  const code = ($('codeIn').value || '').trim().toUpperCase();
  if (code.length !== 4) { showLobby(true); lobbyStatus('Type the 4-letter code from the host.'); return; }
  sound.start();
  if (net) net.close();
  clearRemotes();
  net = new Net();
  net.onStatus = lobbyStatus;
  net.onMessage = onGuestMessage;
  net.onLeave = () => {
    lobbyStatus('The host left the game.');
    net.close(); net = null; clearRemotes(); myId = 0; syncBots();
    document.exitPointerLock?.();
    showLobby(true); $('startCoop').hidden = true; $('enterBtn').hidden = true; $('roomCode').textContent = '';
    setState('menu');
    __showErr?.('Lost the connection to the host.');
  };
  setMode('coop');
  showLobby(true); $('roomCode').textContent = code; $('startCoop').hidden = true; $('enterBtn').hidden = true;
  drawBots();
  try {
    await net.join(code, myName, myLook);
    lobbyStatus('Connected. Waiting for the host to start…');
  } catch (e) { lobbyStatus(e.message); net = null; }
}

function setRoster(list) {
  const ids = new Set();
  for (const [id, name, look = 'm', bot = 0] of list) {
    if (id === myId) continue;
    ids.add(id);
    const rp = remotes.get(id) || makeRemote(id, name, look);
    rp.isBot = !!bot;
    if (rp.name !== name) { rp.name = name; rp.avatar.setName(name); }
    relook(rp, look);
  }
  for (const [id, rp] of remotes) if (!ids.has(id)) { rp.avatar?.dispose(); remotes.delete(id); }
  renderRoster(); drawBots();
}

function onGuestMessage(m) {
  if (m.t === 'welcome') { myId = m.id; setRoster(m.roster); }
  else if (m.t === 'roster') setRoster(m.roster);
  else if (m.t === 'start') {
    setMode(m.mode);
    if (['bots', 'all', 'off'].includes(m.ff)) ffMode = m.ff;
    setDiff(DIFFS[m.diff] ? m.diff : 'normal');
    reveal = m.reveal !== false;
    newGame(m.seed ?? 0);
    if (m.depth > 1 || m.loot) { enterFloor(m.depth ?? 1, run.seed, m.loot, Array.isArray(m.gone) ? m.gone : []); run.deepest = Math.max(1, m.depth ?? 1); for (const z of m.awake || []) wakePart(z); for (const id of m.doors || []) doorSet({ id, hp: 0 }, true); for (const id of m.levers || []) leverSet({ id, r: 'ok' }, true); for (const e of m.fires || []) if (goodFire(e)) fires.add(e); for (const id of m.traps || []) traps.spring(id, true); }
    if (m.rush && rush) Object.assign(rush, m.rush);
    spawnedFromWire(m.spawned);
    if (m.score) setScore(m.score);
    if (state === 'menu' || state === 'dead' || state === 'won') {
      setState('menu');
      showLobby(true); $('enterBtn').hidden = false;
      lobbyStatus((m.late ? 'The game is already on. Jump in!' : 'The host started. Jump in!') + (dm ? (dm.rule === 'respawn' ? ` Deathmatch: first to ${DM.toWin} kills.` : ' Deathmatch: last one standing.') : ''));
    } else enterGame();
  }
  else if (m.t === 's') {
    for (const k of m.sk) {
      skSnaps.set(k[0], k);
      const sk = skeletons.find(x => x.id === k[0]);
      if (sk && k[7] && !sk.body.dead) { sk.body.dead = true; killSkeleton(sk, { cause: 'body' }, new Vector3(0, 0, 0), world()); if (sk.boss) bossDown(sk); updateHUD(); }
    }
    for (const [id, x, z, h, yaw, pitch, hp, dead, rev, w = 0, blk = 0, crouch = 0, tc = 1, lean = 0, wc = 0] of m.pl) {
      if (id === myId) {
        player.hp = hp; player.revive = rev;
        if (dead && !player.dead) { player.dead = true; goDown(); }
        else if (!dead && player.dead && !stats.over) revivedMe();
        updateHUD();
        continue;
      }
      const rp = remotes.get(id); if (!rp) continue;
      Object.assign(rp, { x, z, h, yaw, pitch, hp, dead: !!dead, revive: rev, w: w % 16, noShield: w >= 16, blk, crouch: crouch === 1 ? 1 : 0, climb: crouch === 2, dodge: crouch === 3, mantle: crouch === 4, torch: tc !== 0, lean }); dressRemote(rp, wc);
    }
  }
  else if (m.t === 'ev') {
    for (const e of m.list) {
      const sk = skeletons.find(x => x.id === e.sk);
      if (e.k === 'hurt') {
        if (e.id === myId) { player.hp = Math.max(0, player.hp - e.dmg); if (e.down) player.dead = true; woundMe(e.dmg, sk, false); hurtMe(sk, e.down); }
        else if (sk) hitSound(sk, sk, false);
      } else if (e.k === 'block') {
        if (e.id === myId) { player.hp = Math.max(1, player.hp - e.dmg); woundMe(e.dmg, sk, true); blockedMe(e.perfect, e.dmg); }
        else sound.block(e.perfect);
      } else if (e.k === 'phurt') onPvp(e);
      else if (e.k === 'respawn') onRespawn(e);
      else if (e.k === 'score') setScore(e.score);
      else if (e.k === 'revived') { if (e.id === myId) revivedMe(); else logLine(`${nameOf(e.id)} is back on their feet`, true); }
      else if (sk) playSkEvent(e.k, sk, e);
    }
  }
  else if (m.t === 'wake') { for (const id of m.gone || []) goneIds.add(id); wakePart(m.z); }
  else if (m.t === 'asleep') { for (const id of m.gone || []) goneIds.add(id); awake.delete(m.z); for (const id of m.ids || []) { const sk = skeletons.find(s => s.id === id); if (sk) putAway(sk); } }
  else if (m.t === 'spawn') { if (!skeletons.some(s => s.id === m.id)) spawnMonster(m.kind, m.x, m.z, m.opts, m.id); }
  else if (m.t === 'rush') { if (rush) { Object.assign(rush, m); delete rush.t; } updateHUD(); }
  else if (m.t === 'hitres') {
    const sk = skeletons.find(x => x.id === m.sk);
    if (!sk || sk.body.dead) return;
    sk.body.parts[m.res.zone] = m.part; sk.body.hp = m.hp; if (m.armor) sk.body.armor = m.armor;
    if (m.res.killed) sk.body.dead = true;
    showImpact(m.by, sk, m.res, new Vector3(...m.dir), new Vector3(...m.pt), world(), { quiet: !!m.q });
  }
  else if (m.t === 'fire' && m.id !== myId) { const fp = remotes.get(m.id); if (fp) fp.firedT = time; if (m.w === 'longbow') sound.loose({ x: m.x, z: m.z }); else sound.twang({ x: m.x, z: m.z }); }
  else if (m.t === 'swing' && m.id !== myId) { const rp = remotes.get(m.id); if (rp) { rp.swingT = time; rp.swingKind = m.k ? 'stab' : 'slash'; sound.swing(); } }
  else if (m.t === 'bolt') stickBolt(new Vector3(...m.p), new Vector3(...m.d));
  else if (m.t === 'fbolt') launchFire(new Vector3(...m.o), new Vector3(...m.p), m.end);
  else if (m.t === 'over') { stats.over = true; if (m.dm) dmOver(m.winner, m.score); else if (m.win) win(); else die(); }
  else if (m.t === 'chat' && typeof m.text === 'string') chatLine(m.id, m.text.slice(0, 140));
  // the expedition
  else if (m.t === 'floor') { run.deepest = Math.max(run.deepest, m.depth); enterFloor(m.depth, run.seed, m.loot); arrived(); }
  else if (m.t === 'door') doorSet(m);
  else if (m.t === 'lever') leverSet(m);
  else if (m.t === 'trap') traps.spring(m.id);
  else if (m.t === 'fire+') { if (goodFire(m.e)) lightFire(m.e); }
  else if (m.t === 'fire-') fires.remove(m.id);
  else if (m.t === 'lootset') { const l = loot.find(q => q.id === m.id); if (l) { l.items = m.items; l.opened = !!m.opened; lootChanged(l); } }
  else if (m.t === 'pile' && Array.isArray(m.e)) { const old = loot.find(q => q.id === m.e[0]); if (old) { lootModel(old, false); loot.splice(loot.indexOf(old), 1); } addLoot(...m.e); }
  else if (m.t === 'got' && ITEMS[m.item]) { if (m.arm) gotArm(m.item, m.n, m.u); else addToPack(m.item, m.n, '', m.u); }
  else if (m.t === 'gift' && ITEMS[m.item]) addToPack(m.item, m.n, `${nameOf(m.from)} gives you`, m.u);
  else if (m.t === 'note' && typeof m.text === 'string') logLine(m.text.slice(0, 140));
}

$('nameIn').value = myName;
// character choice: remembered on this device, shown to partners in co-op
function setLook(look) {
  myLook = look; localStorage.setItem('cata.look', look);
  for (const [b, l] of [['lookM', 'm'], ['lookF', 'f'], ['lookD', 'd']]) { $(b).classList.toggle('on', look === l); $(b).setAttribute('aria-pressed', look === l); }
  makeSelf();
  if (net) { if (isHost()) net.send({ t: 'roster', roster: roster() }); else net.send({ t: 'look', look }); }
}
$('lookM').onclick = () => setLook('m');
// controls: mouse and keyboard or touch (switching reloads the page, which lays out the screen for it)
$('ctlMouse').classList.toggle('on', !TOUCH); $('ctlTouch').classList.toggle('on', TOUCH);
$('ctlMouse').onclick = () => { if (!TOUCH) return; localStorage.setItem('cata.controls', 'mouse'); location.reload(); };
$('ctlTouch').onclick = () => { if (TOUCH) return; localStorage.setItem('cata.controls', 'touch'); location.reload(); };
// guessed touch, but a real mouse is moving over the start screen: it's a PC (some with touch screens say otherwise)
if (TOUCH && !localStorage.getItem('cata.controls')) addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse' && state === 'menu' && (e.movementX || e.movementY)) { localStorage.setItem('cata.controls', 'mouse'); location.reload(); }
});
$('lookF').onclick = () => setLook('f'); $('lookD').onclick = () => setLook('d');
setLook(myLook);
$('hostBtn').onclick = hostGame;
$('joinBtn').onclick = joinGame;
$('codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') joinGame(); });
$('codeIn').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
$('startCoop').onclick = () => { readName(); net.send({ t: 'roster', roster: roster() }); startRound(); };
$('enterBtn').onclick = () => { $('enterBtn').hidden = true; enterGame(); };
$('leaveBtn').onclick = () => { if (net) net.close(); net = null; myId = 0; clearRemotes(); showLobby(false); syncBots(); newGame(); };

// test / debug hook
window.__cata = { fx,
  scene, engine, get player() { return player; }, get skeletons() { return skeletons; }, get state() { return state; }, level, input,
  begin, fire, tick: (n = 1) => { for (let i = 0; i < n; i++) tick(DT); }, setState, newGame, wake: sk => wake(sk, world()),
  hit: (sk, zone, dmg, dir = new Vector3(0, 0, 1)) => authHit(myId, sk, zone, dir, new Vector3(sk.x, sk.h + 1.2, sk.z), dmg),
  rollArmour, get climb() { return player.climb; }, toggleLock, canClimb: (x, z) => canClimb(level, player, x, z), makeAvatar: (id, look, worn) => createAvatar(scene, M, id, 'test', $('hud'), { look, ground: groundAt, worn }), putOn, takeOff,
  aimDir: (x, y, z) => aimDir(x, y, z), get aimPivot() { return aimPivot; },
  draw: (dt = 1 / 30) => { render(dt); camera.computeWorldMatrix(true); }, setView, get view3() { return view3; },
  get fireBolts() { return fireBolts.map(f => ({ state: f.state, light: +f.light.intensity.toFixed(2), t: +f.t.toFixed(2) })); },
  look(yaw, pitch) { input.yaw = yaw; input.pitch = pitch; render(0); camera.computeWorldMatrix(true); },
  // point the camera at a world position (for tests)
  aimAt(p) { render(0); const e = camera.position; const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z; this.look(Math.atan2(dx, dz), Math.atan2(-dy, Math.hypot(dx, dz))); },
  put(x, z, h = null) { player.x = x; player.z = z; if (h !== null) player.h = h; },
  clear: (x0, z0, x1, z1) => lineOfSight(level, x0, z0, x1, z1), toggleTorch, isLit: p => isLit(p), rollArm, layArm, wearOut, get selfAv() { return selfAv; },
  zones(on) { showZones = on; showHitboxes(skeletons, on); },
  automap, toggleMap: v => toggleMap(v), get net() { return net; }, remotes, get myId() { return myId; },
  setWeapon, attack, camera, get stats() { return stats; },
  setQuality, get quality() { return quality; }, sharp,
  bots, setBotWant, say, get brain() { return brain; }, tactics, packCtx: () => packCtx(world()), get dm() { return dm; }, get chatOpen() { return chatOpen; },
  // a blow on you from this one, as if it struck (tests)
  hurt: (dmg, sk = skeletons[0], target = player) => { events.push({ type: 'hurtPlayer', dmg, from: sk, target }); flushEvents(); },
  // the expedition (tests)
  get floor() { return floor; }, get loot() { return loot; }, get run() { return run; }, get built() { return built; },
  land, traps, fires, setFire, doorBlow, leverPull, readDrawing, secretsHere, isLit, awake, flowFor, fakeNet(n, id = 0) { net = n; myId = id; }, onGuestMessage, onHostMessage, makeRemote, lootWire, spawnedWire, get gone() { return goneIds; }, enterFloor, goDeeper, tryDescend: () => tryDescend(myId), interact, openBag, closeBag, openCamp, inReach, useItem, eat, bandage,
  takeItem, dropItem, giveItem, enterGame, get campPack() { return campPack; },
  // monsters, blood and the boss rush (tests)
  botShoot, botBlow, canHurt, get ffMode() { return ffMode; }, setFF: m => { ffMode = m; },
  spawnMonster, blood, get rush() { return rush; }, get shots() { return shots; }, startRush: () => { rushWanted = true; startRound(); }, startRound, bossScale,
};

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
