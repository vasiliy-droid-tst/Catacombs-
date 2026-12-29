// Catacombs: first-person crypt crawler test room. Babylon.js renderer, game rules in plain modules.
import {
  Engine, Scene, Color3, Color4, Vector3, Matrix, FreeCamera, HemisphericLight, PointLight, MeshBuilder, StandardMaterial,
  TransformNode, GlowLayer, Ray, ParticleSystem, MirrorTexture, Plane, Quaternion, ShaderStore, FresnelParameters,
} from '../vendor/babylon.js';
import { lathe, loft, tube, deform } from './shapes.js';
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
import { ITEMS, Pack, PACK, TORCH_BURN, HUNGER, OUTFIT, WEAPON_ITEM, loadSpeed, rollLoot, weightOf, valueOf } from './items.js';
import { buildContainer } from './loot.js';
import { createSkeleton, skeletonSteps, readyKind, updateSkeleton, hitSkeleton, killSkeleton, wake, showHitboxes, Debris, sever, snapSkeleton, puppetSkeleton, staggerSkeleton, flinch, BONES, BLEEDS, breakPlate, kickCorpses, setHealthScale } from './skeleton.js';
import { bossParried, BOSS } from './boss.js';
import { Blood } from './blood.js';
import { ZONES } from './zones.js';
import { makeSprite, makeSurface } from './textures.js';
import { gearMats, sq, shieldFaceMat, buildCrossbow, buildBolt, buildSword, buildShield, buildTorch, buildFist, buildGunStock, buildPump, buildPumpSlide, PUMPG, buildRifle, buildMag, buildChargeHandle, RIFLEG, buildPistol, buildPistolSlide, buildPistolMag, PISTOLG, XBOW, SHIELD_GRIP } from './gear.js';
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
const BOLT = { dmg: 25, reload: 2.5, range: 45 };
// sword: one swing every half second; the blow lands 40% of the way through the swing
const SWORD = { dmg: 34, time: 0.5, hitAt: 0.4, reach: 2.4 };
// a stab: a straight thrust, quicker, further and harder, but only what's right in front of the point
const STAB = { dmg: 46, time: 0.42, hitAt: 0.5, reach: 2.9 };
const swingOf = kind => kind === 'stab' ? STAB : SWORD;
// shield: blocks blows from the front; raise it just before a blow lands to knock the attacker off balance
const SHIELD = { arc: 1.25, chip: 0.2, perfect: 0.3, slow: 0.55 };
// shotgun: a spread of pellets, each hitting its own zone; full damage up close, fading with distance
// two barrels, one shell each: fire both, then break it open and reload (R, or on its own when both are spent)
const GUN = { pellets: 8, dmg: 11, spread: 0.065, range: 24, full: 6, fade: 14, shells: 2, between: 0.3, reload: 1.5 };
// the reload, in seconds from its start: break open, throw out the empties, bring two shells in, push them home, snap shut
// pump shotgun: a tighter, slightly lighter blast, but six shells in the tube. Rack after every shot (on its own),
// and load one shell at a time through the bottom (R, or on its own when empty); fire to stop loading and shoot
const PUMP = { pellets: 7, dmg: 10, spread: 0.048, range: 27, full: 7, fade: 16, tube: 6, between: 0.12, rack: 0.48, load: 0.5 };
// AK-74: hold fire for full auto (10 rounds a second), one bullet a shot, 30 to a magazine. Each shot kicks the
// muzzle up a little (less when aiming) and the spread blooms with a long burst; short bursts stay accurate.
// Reload (R, or by itself when empty): the old magazine drops, a new one rocks in, and the bolt is racked if it ran dry
const RIFLE = { w: 'rifle', pellets: 1, dmg: 24, spread: 0.006, bloom: 0.004, bloomMax: 0.05, range: 45, full: 18, fade: 40, mag: 30, between: 0.1, reload: 2.2, rack: 0.45, climb: 0.011, kick: 0.5 };
const RR = { drop: [0.05, 0.4], reach: [0.35, 0.9], seat: [0.9, 1.25], away: [1.3, 1.65], tilt: [0, 0.25, 1.85, 2.2] };
// pistol: one hand, so the torch stays lit. One round per click, 12 to a magazine; the slide locks back on the last
// round, and a reload (R, or by itself when empty) drops the magazine, slaps in a new one and lets the slide go
const PISTOL = { w: 'pistol', pellets: 1, dmg: 18, spread: 0.008, range: 32, full: 10, fade: 26, mag: 12, between: 0.14, reload: 1.5, climb: 0.018, kick: 0.8 };
const PR = { drop: [0.05, 0.35], reach: [0.3, 0.75], seat: [0.75, 1.0], away: [1.0, 1.3], release: 1.15, tilt: [0, 0.2, 1.25, 1.5] };
// two-handed weapons: no torch while one is held
const BOTH_HANDS = new Set(['pump', 'rifle']);
const GR = { open: 0.25, eject: 0.3, reach: [0.45, 0.75], seat: [0.75, 1.02], away: [1.02, 1.2], close: [1.2, 1.32] };
const DMG = { bow: BOLT.dmg, sword: SWORD.dmg, stab: STAB.dmg, gun: GUN.dmg, pump: PUMP.dmg, rifle: RIFLE.dmg, pistol: PISTOL.dmg };
const WEAPONS = ['bow', 'sword', 'gun', 'pump', 'rifle', 'pistol'];
const RELOAD = { bow: BOLT.reload };
const LEAN = { dist: 1.0, roll: 0.2 };
// aiming down the sights (hold right click with the crossbow or shotgun): zoom in, steadier look, slower feet,
// a tighter shotgun spread, and the weapon brought up to the eye
// third person: the camera rides behind and over the right shoulder; aiming pulls it in close over the shoulder
const TP = { dist: 3.4, side: 0.5, height: 1.85, aimDist: 1.6, aimSide: 0.72, aimHeight: 1.72, turn: 11, near: 0.55 };
const AIM = { zoom: { bow: 0.62, gun: 0.75, pump: 0.72, rifle: 0.6, pistol: 0.8 }, sens: 0.55, speed: 0.6, spread: 0.6, free: { x: 0.1, y: 0.06 }, back: 5 };   // free-aim box (radians each way), how fast the gun recentres
// the view angle, up and down. A phone held upright shows only a narrow strip at the usual angle, so there it opens up
// (about 55 degrees across, never more than 100 up and down)
let FOV = 1.15;
function fitView() { const a = innerWidth / Math.max(1, innerHeight); FOV = a >= 1 ? 1.15 : Math.max(1.15, Math.min(1.75, 2 * Math.atan(Math.tan(0.48) / a))); }
fitView(); addEventListener('resize', fitView);
// crouching: lower eye, slower, and blows land less squarely
const CROUCH = { eye: 1.02, speed: 0.5, dmg: 0.6 };
// putting the torch away: enemies only make you out up close (see DARK in skeleton.js), unless a wall torch
// lights you up or a shotgun blast gives you away; a faint glow is all you have to see by
const TORCH = { wallNear: 3.2, blastShow: 1.2, glow: 0.1 };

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
buildSword(scene, gadd, sword);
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
function swingPose(s, keys = SWING_KEYS) {
  let i = 0; while (i < keys.length - 2 && s > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1];
  let k = Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0])));
  k = k * k * (3 - 2 * k);
  return a.map((v, j) => v + (b[j] - v) * k);
}

// sword hand: the fist rides on the grip; the forearm runs from its wrist back to a fixed elbow, so it follows every
// swing. The fist is shaped for the way the forearm leaves the grip at rest.
const SWORD_ELBOW = new Vector3(0.36, -0.78, 0.12);
const SW_REST = SWING_KEYS[0];
const swordFist = buildFist(scene, gadd, sword, {
  axis: Vector3.Up(), right: true, r: 0.0172,
  toElbow: Vector3.TransformNormal(SWORD_ELBOW.subtract(new Vector3(SW_REST[1], SW_REST[2], SW_REST[3])), Matrix.RotationYawPitchRoll(0, SW_REST[4], SW_REST[5]).transpose()),
});
const swordCuff = fpMesh(gauntlet(), gloveMat, held);
const swordArm = fpMesh(sleeve(1), sleeveMat, held);
swordCuff.rotationQuaternion = new Quaternion(); swordArm.rotationQuaternion = new Quaternion();
const tmpV = new Vector3(), tmpM = new Matrix(), tmpQ = new Quaternion(), wristV = new Vector3();
function poseSwordArm() {
  // the wrist where the sword's pose puts it
  Quaternion.RotationYawPitchRollToRef(sword.rotation.y, sword.rotation.x, sword.rotation.z, tmpQ);
  Matrix.ComposeToRef(sword.scaling, tmpQ, sword.position, tmpM);
  Vector3.TransformCoordinatesToRef(swordFist.wrist, tmpM, wristV);
  SWORD_ELBOW.subtractToRef(wristV, tmpV);
  const len = tmpV.length(); tmpV.scaleInPlace(1 / len);
  Quaternion.FromUnitVectorsToRef(Vector3.Up(), tmpV, swordArm.rotationQuaternion);
  swordCuff.rotationQuaternion.copyFrom(swordArm.rotationQuaternion);
  const c = 0.045 * 0.85;
  swordCuff.position.set(wristV.x + tmpV.x * c, wristV.y + tmpV.y * c, wristV.z + tmpV.z * c);
  swordCuff.scaling.setAll(0.85);
  const a = 0.07, b = len + 0.15;                      // forearm from inside the cuff to beyond the elbow
  swordArm.scaling.set(0.85, b - a, 0.85);
  swordArm.position.set(wristV.x + tmpV.x * (a + b) / 2, wristV.y + tmpV.y * (a + b) / 2, wristV.z + tmpV.z * (a + b) / 2);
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

// double-barrelled shotgun in the right hand; the left hand joins it on the fore-end once the torch is put away.
// The barrels hang on a hinge at the front of the action, so the gun can break open to reload.
const gun = new TransformNode('shotgun', scene); gun.parent = aimPivot; gun.position.set(0.075, -0.2, 0.47); gun.rotation.y = -0.03; gun.scaling.setAll(0.8);
const gunBarrels = new TransformNode('shotgunBarrels', scene); gunBarrels.parent = gun; gunBarrels.position.set(0, 0.004, 0);
const boreMat = new StandardMaterial('gunBore', scene); boreMat.diffuseColor = new Color3(0.02, 0.02, 0.02); boreMat.specularColor = Color3.Black();
const brass = new StandardMaterial('gunBrass', scene); brass.diffuseColor = new Color3(0.62, 0.48, 0.22); brass.specularColor = new Color3(0.8, 0.65, 0.35); brass.emissiveColor = new Color3(0.12, 0.09, 0.04);
const blued = new StandardMaterial('gunBlued', scene); blued.diffuseColor = new Color3(0.2, 0.22, 0.26); blued.specularColor = new Color3(0.7, 0.72, 0.8); blued.specularPower = 48;
blued.bumpTexture = GM.steel.bumpTexture;
const walnut = GM.walnut;
const hullMat = new StandardMaterial('shellHull', scene); hullMat.diffuseColor = new Color3(0.6, 0.09, 0.07); hullMat.specularColor = new Color3(0.25, 0.1, 0.1);
// parts along z (cylinders are turned so their top points down the barrel)
const gcyl = (n, h, d, mat, x, y, z, { t = 12, top = d, par = gun } = {}) => {
  const m = heldMesh(MeshBuilder.CreateCylinder(n, { height: h, diameterTop: top, diameterBottom: d, tessellation: t }, scene), mat, par);
  m.rotation.x = Math.PI / 2; m.position.set(x, y, z); return m;
};
const gbox = (n, w, h, d, mat, x, y, z, rx = 0, par = gun) => { const m = heldMesh(MeshBuilder.CreateBox(n, { width: w, height: h, depth: d }, scene), mat, par); m.position.set(x, y, z); m.rotation.x = rx; return m; };
const gball = (n, d, mat, x, y, z, par = gun) => { const m = heldMesh(MeshBuilder.CreateSphere(n, { diameter: d, segments: 8 }, scene), mat, par); m.position.set(x, y, z); return m; };
// barrels: tapered tubes with a solid rib between them, brass beads, a choke ring and a sling swivel
for (const sx of [-1, 1]) {
  gcyl('gbarrel', 0.62, 0.034, blued, sx * 0.0165, 0.032, 0.31, { top: 0.029, par: gunBarrels, t: 14 });
  gcyl('gmuzzle', 0.018, 0.032, steel, sx * 0.0165, 0.032, 0.612, { par: gunBarrels, t: 14 });
  gcyl('gbore', 0.006, 0.02, boreMat, sx * 0.0165, 0.032, 0.622, { t: 10, par: gunBarrels });
  gcyl('gchamber', 0.004, 0.024, boreMat, sx * 0.0165, 0.032, -0.001, { t: 10, par: gunBarrels });   // seen when broken open
}
// the ribs: a sighting rib along the top, rounded, and a filler rib underneath
const rib = (n, w, h, y, z0, z1, mat) => heldMesh(loft(scene, n, [{ t: z0, c: [0, y], pts: sq(w, h, { p: 0.55, n: 12 }) }, { t: z1, c: [0, y], pts: sq(w * 0.85, h, { p: 0.55, n: 12 }) }]), mat, gunBarrels);
rib('grib', 0.012, 0.009, 0.05, 0.01, 0.61, steel);
rib('gribLow', 0.01, 0.012, 0.012, 0.08, 0.58, blued);
gball('gbead', 0.011, brass, 0, 0.058, 0.6, gunBarrels);
gball('gbeadMid', 0.007, brass, 0, 0.056, 0.36, gunBarrels);
const swivel = heldMesh(MeshBuilder.CreateTorus('gswivel', { diameter: 0.022, thickness: 0.004, tessellation: 10 }, scene), steel, gunBarrels);
swivel.position.set(0, 0.0, 0.5); swivel.rotation.z = Math.PI / 2;
gbox('glump', 0.026, 0.022, 0.06, steel, 0, 0.008, 0.035, 0, gunBarrels);           // hinge lump under the chambers
// fore-end: rounded walnut with a steel latch at its tip
const fore = gcyl('gfore', 0.22, 0.07, walnut, 0, 0.002, 0.17, { top: 0.062, par: gunBarrels, t: 16 }); fore.scaling.set(0.95, 1, 0.6);
gbox('gforeTip', 0.03, 0.016, 0.02, steel, 0, -0.008, 0.285, 0, gunBarrels);
// the action: a steel body with a rounded belly, a standing breech with ball fences, engraved brass side plates;
// the stock: a slim wrist into a pistol grip, a raised comb, a butt dropping into the shoulder (gear.js)
buildGunStock(scene, (m, k, p) => k === 'blued' ? heldMesh(m, blued, p) : gadd(m, k, p), gun);
const belly = gcyl('gbelly', 0.125, 0.064, steel, 0, 0.006, -0.063, { t: 16 }); belly.scaling.set(1, 1, 0.55);
gbox('gbreech', 0.064, 0.05, 0.014, steel, 0, 0.028, -0.12);
for (const sx of [-1, 1]) {
  gball('gfence', 0.024, steel, sx * 0.022, 0.044, -0.118);
  const plate = heldMesh(MeshBuilder.CreateCylinder('gplate', { height: 0.004, diameter: 1, tessellation: 18 }, scene), brass, gun);
  plate.rotation.z = Math.PI / 2; plate.scaling.set(0.046, 1, 0.1); plate.position.set(sx * 0.0335, 0.024, -0.065);
  gball('gscrew', 0.008, steel, sx * 0.036, 0.03, -0.035);
  // hammers: a flat neck rising from the lock and curling back into a chequered thumb spur
  const cx = sx * 0.022, hammer = tube(scene, 'ghammer', [new Vector3(cx, 0.044, -0.122), new Vector3(cx, 0.06, -0.126), new Vector3(cx, 0.071, -0.136), new Vector3(cx, 0.075, -0.15), new Vector3(cx, 0.072, -0.162)], t => 0.0058 - 0.0016 * t, 8);
  deform(hammer, (x, y, z) => [cx + (x - cx) * 0.65, y, z]);
  heldMesh(hammer, blued, gun);
}
// top lever: swings over to open; a flat tongue widening to a thumb piece at the back
const lever = heldMesh(loft(scene, 'glever', [[-0.034, 0.019, 0.006], [-0.022, 0.014, 0.008], [0.02, 0.011, 0.008], [0.032, 0.007, 0.006]].map(([t, w, h]) => ({ t, pts: sq(w, h, { p: 0.5, n: 14 }) }))), blued, gun);
lever.position.set(0.01, 0.058, -0.09); lever.rotation.y = 0.3;
gbox('gtang', 0.016, 0.006, 0.05, blued, 0, 0.026, -0.15, 0.1);                                    // safety tang
const guard = heldMesh(MeshBuilder.CreateTorus('gguard', { diameter: 0.055, thickness: 0.006, tessellation: 16 }, scene), blued, gun);
guard.position.set(0, -0.032, -0.085); guard.rotation.z = Math.PI / 2; guard.scaling.set(1, 1.25, 1);
for (const z of [-0.072, -0.091]) heldMesh(tube(scene, 'gtrigger', [new Vector3(0, -0.012, z), new Vector3(0, -0.026, z - 0.004), new Vector3(0, -0.037, z - 0.012)], t => 0.0034 - 0.001 * t, 6), steel, gun);
// shells: the two in the chambers (thrown out on a reload) and the two the left hand brings in
function makeShell(parent) {
  const sh = new TransformNode('shell', scene); sh.parent = parent;
  gcyl('shellHull', 0.064, 0.022, hullMat, 0, 0, 0.036, { par: sh, t: 10 });
  gcyl('shellBase', 0.016, 0.0235, brass, 0, 0, 0.008, { par: sh, t: 10 });
  gcyl('shellRim', 0.003, 0.027, brass, 0, 0, 0.0, { par: sh, t: 10 });
  return sh;
}
const spent = [-1, 1].map(sx => { const sh = makeShell(gunBarrels); sh.position.set(sx * 0.0165, 0.032, -0.002); sh.setEnabled(false); sh.sx = sx; return sh; });
const loader = new TransformNode('shellHand', scene); loader.parent = gunBarrels; loader.setEnabled(false);
const fresh = [-1, 1].map(sx => { const sh = makeShell(loader); sh.position.set(sx * 0.0165, 0, 0); return sh; });
fpArm(loader, new Vector3(0, -0.035, -0.01), new Vector3(-0.72, -0.62, 0.05), { axis: new Vector3(0, 0, 1), right: false, r: 0.012 });   // the forearm runs off to the lower left while the gun is turned
fpArm(gun, new Vector3(0, -0.036, -0.205), new Vector3(0.2, -0.45, -0.85), { axis: new Vector3(0, 0.91, 0.42), r: 0.021 });
// the reload as it looks: called every frame
const smooth = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
let reloadDip = 0;            // how far the torch hand drops out of the way (0..1)
function poseReload() {
  const on = player.weapon === 'gun' && player.gunReload > 0;
  const e = on ? GUN.reload - player.gunReload : -1;
  const o = on ? smooth(0, GR.open, e) * (1 - smooth(GR.close[0], GR.close[1], e)) : 0;
  gunBarrels.rotation.x = 0.62 * o;                          // muzzles drop, chambers come up
  lever.rotation.y = 0.3 - 0.9 * o;
  // tip the gun up and over a little so you look into the open chambers
  // turn the gun side-on and push it out a little, so the dropped barrels and open chambers are in view
  const ak = player.aimK || 0;                              // aiming: the rib, hammers and bead sit just under the eye line
  gun.rotation.x += 0.06 * o; gun.rotation.y = -0.03 * (1 - ak) - 0.6 * o; gun.rotation.z = 0.2 * o;
  gun.position.set(0.075 * (1 - ak) - 0.1 * o, -0.2 + 0.13 * ak - 0.015 * o, 0.47 - 0.06 * ak + 0.12 * o);   // everything sits just under the dot
  const n = player.spentN || 0;
  const t = Math.max(0, (e - GR.eject) / 0.28);              // the empties' flight
  for (let i = 0; i < 2; i++) {
    const sh = spent[i], used = i >= 2 - n;                // with one spent shell, it's the right barrel's
    const flying = on && used && e >= GR.eject && t < 1;
    const seated = !on || e < GR.eject || e >= GR.seat[1] || !used;
    sh.setEnabled(on && (flying || seated));
    if (flying) { sh.position.set(sh.sx * 0.0165 + sh.sx * 0.05 * t, 0.032 + 0.16 * t - 0.3 * t * t, -0.002 - 0.32 * t); sh.rotation.set(-5 * t, 0, sh.sx * 3 * t); }
    else { sh.position.set(sh.sx * 0.0165, 0.032, -0.002); sh.rotation.set(0, 0, 0); }
    fresh[i].setEnabled(used && e < GR.seat[1]);
  }
  // the left hand brings the shells in, pushes them home, and goes back to the torch
  const inHand = on && e >= GR.reach[0] && e < GR.away[1];
  loader.setEnabled(inHand);
  if (inHand) {
    const r = smooth(GR.reach[0], GR.reach[1], e), p = smooth(GR.seat[0], GR.seat[1], e), a = smooth(GR.away[0], GR.away[1], e);
    const out = (1 - r) + a;                                  // away from the chambers: down and to the left
    loader.position.set(-0.16 * out, 0.032 - 0.14 * out, -0.09 + 0.088 * p - 0.02 * out);
  }
  reloadDip = on ? smooth(GR.reach[0] - 0.2, GR.reach[0], e) * (1 - smooth(GR.away[0], GR.away[1] + 0.1, e)) : 0;
}
const gunHand = new TransformNode('gunHand', scene); gunHand.parent = gunBarrels;
fpArm(gunHand, new Vector3(0, 0.002, 0.17), new Vector3(-0.45, -0.5, -0.74), { axis: new Vector3(0, 0, 1), fwd: new Vector3(1, 0.35, 0), right: false, r: 0.031 });
gunHand.setEnabled(false);
const flashMat = new StandardMaterial('muzzleFlash', scene);
flashMat.emissiveColor = new Color3(1, 0.75, 0.35); flashMat.disableLighting = true; flashMat.alpha = 0.9; flashMat.fogEnabled = false;
const flash = fpMesh(MeshBuilder.CreateSphere('gflash', { diameter: 0.16, segments: 6 }, scene), flashMat, gunBarrels);
flash.position.set(0, 0.032, 0.7); flash.scaling.set(1, 1, 2.2); flash.isVisible = false;
const flashLight = new PointLight('muzzleLight', new Vector3(0.15, -0.1, 1.0), scene);
flashLight.parent = camera; flashLight.diffuse = new Color3(1, 0.7, 0.35); flashLight.specular = new Color3(0.4, 0.3, 0.15);
flashLight.intensity = 3; flashLight.range = 14; flashLight.setEnabled(false);
let flashT = 0;
// the pump shotgun in the right hand; the left hand works the fore-end once the torch is put away
const pump = new TransformNode('pumpgun', scene); pump.parent = aimPivot; pump.position.set(0.075, -0.2, 0.47); pump.scaling.setAll(0.8);
const padd = (m, k, p) => k === 'blued' ? heldMesh(m, blued, p) : k === 'brass' ? heldMesh(m, brass, p) : gadd(m, k, p);
buildPump(scene, padd, pump);
const slide = new TransformNode('pumpSlide', scene); slide.parent = pump; slide.position.set(0, 0.004, PUMPG.slide);
buildPumpSlide(scene, padd, slide);
fpArm(pump, new Vector3(0, -0.036, -0.205), new Vector3(0.2, -0.45, -0.85), { axis: new Vector3(0, 0.91, 0.42), r: 0.021 });
const pumpHand = new TransformNode('pumpHand', scene); pumpHand.parent = slide;
fpArm(pumpHand, new Vector3(0, -0.002, 0), new Vector3(-0.45, -0.5, -0.74), { axis: new Vector3(0, 0, 1), fwd: new Vector3(1, 0.35, 0), right: false, r: 0.031 });
pumpHand.setEnabled(false);
const pumpHull = makeShell(pump); pumpHull.setEnabled(false);              // the empty kicked out of the port
const pumpLoader = new TransformNode('pumpLoader', scene); pumpLoader.parent = pump; pumpLoader.setEnabled(false);
const pumpFresh = makeShell(pumpLoader);
fpArm(pumpLoader, new Vector3(0, -0.024, 0.0), new Vector3(-0.25, -0.85, -0.45), { axis: new Vector3(0, 0, 1), right: false, r: 0.012 });
const pflash = fpMesh(MeshBuilder.CreateSphere('pflash', { diameter: 0.15, segments: 6 }, scene), flashMat, pump);
pflash.position.set(0, 0.036, PUMPG.muzzle + 0.08); pflash.scaling.set(1, 1, 2.2); pflash.isVisible = false;
// the rifle: the right hand on the pistol grip, the left under the handguard; the magazine and the charging handle move
const rifle = new TransformNode('rifle', scene); rifle.parent = aimPivot; rifle.scaling.setAll(0.8);
const rflash = fpMesh(MeshBuilder.CreateSphere('rflash', { diameter: 0.1, segments: 6 }, scene), flashMat, rifle);
rflash.position.set(0, 0.022, RIFLEG.muzzle + 0.05); rflash.scaling.set(1.3, 1.3, 1.6); rflash.isVisible = false;
{
  const radd = (m, k, p) => k === 'blued' ? heldMesh(m, blued, p) : gadd(m, k, p);
  buildRifle(scene, radd, rifle);
  var rMag = new TransformNode('rifleMag', scene); rMag.parent = rifle; rMag.position.copyFrom(RIFLEG.well);
  buildMag(scene, radd, rMag);
  var rHandle = new TransformNode('rifleHandle', scene); rHandle.parent = rifle; rHandle.position.copyFrom(RIFLEG.handle);
  buildChargeHandle(scene, radd, rHandle);
  var rLoader = new TransformNode('rifleLoader', scene); rLoader.parent = rifle; rLoader.setEnabled(false);
  var rNewMag = new TransformNode('rifleNewMag', scene); rNewMag.parent = rLoader; buildMag(scene, radd, rNewMag);
  fpArm(rLoader, new Vector3(-0.012, -0.08, 0.05), new Vector3(-0.35, -0.75, -0.4), { axis: new Vector3(0, 0, 1), right: false, r: 0.014 });
  fpArm(rifle, RIFLEG.grip.add(new Vector3(0, 0.01, 0)), new Vector3(0.2, -0.45, -0.85), { axis: new Vector3(0, 0.95, 0.3), r: 0.021 });
  var rifleHand = new TransformNode('rifleHand', scene); rifleHand.parent = rifle; rifleHand.position.copyFrom(RIFLEG.fore);
  fpArm(rifleHand, new Vector3(0, -0.012, 0), new Vector3(-0.45, -0.5, -0.74), { axis: new Vector3(0, 0, 1), fwd: new Vector3(1, 0.35, 0), right: false, r: 0.028 });
}
// the pistol in the right hand; the torch stays in the left, which only drops away to bring in a magazine
const pistol = new TransformNode('pistol', scene); pistol.parent = aimPivot; pistol.scaling.setAll(0.9);
const pflash2 = fpMesh(MeshBuilder.CreateSphere('pflash2', { diameter: 0.07, segments: 6 }, scene), flashMat, pistol);
pflash2.position.set(0, 0.022, PISTOLG.muzzle + 0.035); pflash2.scaling.set(1.2, 1.2, 1.5); pflash2.isVisible = false;
{
  const padd2 = (m, k, p) => k === 'blued' ? heldMesh(m, blued, p) : gadd(m, k, p);
  buildPistol(scene, padd2, pistol);
  var pSlide = new TransformNode('pistolSlide', scene); pSlide.parent = pistol; pSlide.position.copyFrom(PISTOLG.slide);
  buildPistolSlide(scene, padd2, pSlide);
  var pMag = new TransformNode('pistolMag', scene); pMag.parent = pistol; pMag.position.copyFrom(PISTOLG.well); pMag.rotation.x = 0.26;
  buildPistolMag(scene, padd2, pMag);
  var pLoader = new TransformNode('pistolLoader', scene); pLoader.parent = pistol; pLoader.setEnabled(false);
  var pNewMag = new TransformNode('pistolNewMag', scene); pNewMag.parent = pLoader; pNewMag.rotation.x = 0.26; buildPistolMag(scene, padd2, pNewMag);
  fpArm(pLoader, new Vector3(0, -0.11, -0.03), new Vector3(-0.4, -0.75, -0.3), { axis: new Vector3(0, 0.96, 0.26), right: false, r: 0.012 });
  fpArm(pistol, PISTOLG.grip, new Vector3(0.15, -0.4, -0.9), { axis: PISTOLG.gripAxis, r: 0.019 });
}
let pistolDip = 0;
function posePistol(dt) {
  const on = player.weapon === 'pistol', ak = player.aimK || 0;
  const e = player.pReload > 0 ? PISTOL.reload - player.pReload : -1;
  const tilt = e < 0 ? 0 : smooth(PR.tilt[0], PR.tilt[1], e) * (1 - smooth(PR.tilt[2], PR.tilt[3], e));
  pistol.rotation.set(-player.recoil * 0.35 - 0.25 * tilt, -0.05 * (1 - ak) + 0.15 * tilt, -0.35 * tilt);
  pistol.position.set(0.1 * (1 - ak) - 0.04 * tilt, -0.17 + 0.118 * ak + 0.05 * tilt, 0.42 - 0.03 * ak - player.recoil * 0.012);
  // the slide: back and home after each shot, held back once the magazine runs dry, let go at the end of a reload
  const c = player.slideT > 0 ? player.slideT / 0.07 : 0;
  const locked = player.slideLock && !(e >= PR.release);
  pSlide.position.z = PISTOLG.slide.z - 0.032 * (locked ? 1 : Math.sin(c * Math.PI / 2));
  const drop = e < 0 ? 0 : smooth(PR.drop[0], PR.drop[1], e), seated = e >= PR.seat[1];
  if (e >= PR.drop[0] && !seated) { pMag.position.set(PISTOLG.well.x, PISTOLG.well.y - 0.25 * drop * drop, PISTOLG.well.z - 0.06 * drop); pMag.setEnabled(drop < 0.98); }
  else { pMag.position.copyFrom(PISTOLG.well); pMag.setEnabled(true); }
  const inHand = e >= PR.reach[0] && e < PR.away[1];
  pLoader.setEnabled(on && inHand);
  pNewMag.setEnabled(e < PR.seat[1]);
  if (inHand) {
    const r = smooth(PR.reach[0], PR.reach[1], e), sIn = smooth(PR.seat[0], PR.seat[1], e), a = smooth(PR.away[0], PR.away[1], e);
    const out = (1 - r) + a;
    pLoader.position.set(PISTOLG.well.x - 0.1 * out, PISTOLG.well.y - 0.07 * (1 - sIn) - 0.15 * out, PISTOLG.well.z - 0.02 * (1 - sIn));
  }
  pistolDip = on && e >= 0 ? smooth(PR.reach[0] - 0.2, PR.reach[0], e) * (1 - smooth(PR.away[0], PR.away[1] + 0.1, e)) : 0;
}
let rifleDip = 0;
const casings = [];
const casingMat = new StandardMaterial('casing', scene); casingMat.diffuseColor = new Color3(0.55, 0.42, 0.2); casingMat.specularColor = new Color3(0.6, 0.5, 0.3);
for (let i = 0; i < 6; i++) { const m = heldMesh(MeshBuilder.CreateCylinder('casing', { height: 0.04, diameter: 0.009, tessellation: 6 }, scene), casingMat, rifle); m.setEnabled(false); casings.push({ m, t: 9, vx: 0, vy: 0 }); }
let casingI = 0;
function rifleCasing(par = rifle) { const c = casings[casingI++ % casings.length]; c.m.parent = par; c.t = 0; c.vx = 0.9 + Math.random() * 0.4; c.vy = 0.5 + Math.random() * 0.3; c.m.setEnabled(true); }
function poseCasings(dt) {
  for (const c of casings) {
    if (c.t > 0.4) { c.m.setEnabled(false); continue; }
    c.t += dt;
    c.m.position.set(0.03 + c.vx * c.t, 0.035 + c.vy * c.t - 2.5 * c.t * c.t, 0.02 - 0.15 * c.t);
    c.m.rotation.set(1.2 + 9 * c.t, 0, 7 * c.t);
  }
}
function poseRifle(dt) {
  const on = player.weapon === 'rifle', ak = player.aimK || 0;
  const e = player.magReload > 0 ? RIFLE.reload - player.magReload : -1;
  const tilt = e < 0 ? 0 : smooth(RR.tilt[0], RR.tilt[1], e) * (1 - smooth(RR.tilt[2], RR.tilt[3], e));
  const kick = player.recoil * 0.12;
  rifle.rotation.set(-kick - 0.12 * tilt, -0.03 * (1 - ak) + 0.05 * tilt, -0.45 * tilt);
  rifle.position.set(0.08 * (1 - ak) - 0.02 * tilt, -0.19 + 0.123 * ak + 0.04 * tilt, 0.46 - 0.05 * ak - player.recoil * 0.01);
  // the old magazine falls away, the new one comes up from below and rocks in
  const drop = e < 0 ? 0 : smooth(RR.drop[0], RR.drop[1], e), seated = e >= RR.seat[1];
  const oldGone = e >= 0 && e >= RR.drop[0] && !seated;
  if (oldGone) { const k = drop; rMag.position.set(RIFLEG.well.x, RIFLEG.well.y - 0.3 * k * k, RIFLEG.well.z + 0.04 * k); rMag.rotation.x = 0.6 * k; rMag.setEnabled(k < 0.98); }
  else { rMag.position.copyFrom(RIFLEG.well); rMag.rotation.x = 0; rMag.setEnabled(true); }
  const inHand = e >= RR.reach[0] && e < RR.away[1];
  rLoader.setEnabled(on && inHand);
  rNewMag.setEnabled(e < RR.seat[1]);
  if (inHand) {
    const r = smooth(RR.reach[0], RR.reach[1], e), sIn = smooth(RR.seat[0], RR.seat[1], e), a = smooth(RR.away[0], RR.away[1], e);
    const out = (1 - r) + a;
    rLoader.position.set(RIFLEG.well.x - 0.12 * out, RIFLEG.well.y - 0.05 * (1 - sIn) - 0.18 * out, RIFLEG.well.z + 0.03 * (1 - sIn) - 0.02 * out);
    rLoader.rotation.x = 0.35 * (1 - sIn) * (1 - a);         // tipped forward, then rocked back into the well
  }
  // the charging handle: back and let go, after a shot (a blur) or to chamber a fresh magazine
  const c = player.rackR > 0 ? 1 - player.rackR / RIFLE.rack : 1;
  rHandle.position.z = RIFLEG.handle.z - 0.07 * smooth(0, 0.4, c) * (1 - smooth(0.55, 0.7, c));
  rifleDip = on ? Math.max(tilt, player.rackR > 0 ? 1 : 0) : 0;
}
let pumpEject = 9, pumpDip = 0;
function posePump(dt) {
  const on = player.weapon === 'pump', ak = player.aimK || 0;
  const r = player.rackT > 0 ? 1 - player.rackT / PUMP.rack : 1;
  const back = smooth(0, 0.42, r) * (1 - smooth(0.55, 0.95, r));
  slide.position.z = PUMPG.slide - PUMPG.travel * back;
  // loading: the gun rolls over to show its belly, and the left hand feeds a shell up into the port
  const ld = player.loading ? 1 : 0;
  player.loadK = (player.loadK || 0) + (ld - (player.loadK || 0)) * Math.min(1, dt * 10);
  const lk = player.loadK;
  pump.rotation.set(-player.recoil * 0.28 - 0.18 * lk - 0.05 * back, -0.03 * (1 - ak) - 0.1 * lk, -0.55 * lk + 0.06 * back);
  pump.position.set(0.075 * (1 - ak) - 0.03 * lk, -0.2 + 0.13 * ak + 0.07 * lk, 0.47 - 0.06 * ak + 0.06 * lk);
  const q = player.loading ? 1 - player.loadT / PUMP.load : 0;
  pumpLoader.setEnabled(on && player.loading && q < 0.85);
  if (player.loading) {
    const a = smooth(0, 0.45, q), push = smooth(0.45, 0.75, q);
    pumpLoader.position.set(-0.06 * (1 - a), -0.024 - 0.07 * (1 - a), -0.08 + 0.01 * a + 0.08 * push);
    pumpFresh.setEnabled(q < 0.72);
  }
  pumpDip = on ? lk : 0;
  // the empty: out of the port to the right, tumbling
  pumpEject += dt;
  const t = pumpEject / 0.35;
  pumpHull.setEnabled(on && t < 1);
  if (t < 1) { const [px, py, pz] = PUMPG.port; pumpHull.position.set(px + 0.25 * t, py + 0.12 * t - 0.35 * t * t, pz - 0.05 * t); pumpHull.rotation.set(-3 * t, 1.4 + 6 * t, 0); }
}

torchLight.excludedMeshes = heldMeshes;
const land = new Land(scene, level, built, heldMeshes, {
  extra: z => ledgeAt?.zone === z ? [moonTorch] : [],
  ready: z => { for (const l of loot) if (l.zone === z) lootModel(l, true); },
  gone: z => { if (ledgeAt?.zone === z) moonLight.setEnabled(false); for (const l of loot) if (l.zone === z) lootModel(l, false); },
});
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
let view3 = localStorage.getItem('cata.view') === '3';
function setView(v) {
  view3 = !!v; localStorage.setItem('cata.view', view3 ? '3' : '1');
  selfAv?.setLayer(view3 ? MAIN_LAYER : SELF_LAYER);
  // the torch light and the muzzle flash leave the camera and follow your body
  torchLight.parent = view3 ? null : camera; flashLight.parent = view3 ? null : camera;
  if (!view3) { torchLight.position.set(-0.32, 0.05, 0.3); flashLight.position.set(0.15, -0.1, 1.0); }
  input.free.x = input.free.y = 0;
  camDist = TP.dist;
  if (player) player.face = input.yaw;
  selfFill.intensity = view3 ? 0.7 : 0;
  $('tView').textContent = view3 ? '1ST' : '3RD'; $('view3Box').checked = view3;
  document.body.classList.toggle('view3', view3);
}
let camDist = TP.dist;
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
const groundAt = (x, z) => heightAt(level, x, z);    // avatars plant their feet on steps and slopes
function makeSelf() {
  if (selfAv && selfAv.id === myId && selfAv.look === myLook) return;
  selfAv?.dispose();
  selfAv = createAvatar(scene, M, myId, '', $('hud'), { self: true, look: myLook, ground: groundAt });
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
    weapon: player?.weapon || 'bow', boltKind: player?.boltKind || 'bolt', swordMode: player?.swordMode || 'slash', swingKind: 'slash', swing: 0, swung: true, swap: 0, blocking: false, blockT: 0, shieldKick: 0, lean: 0, leanOff: 0, yaw: 0, torch: !BOTH_HANDS.has(player?.weapon), torchBack: BOTH_HANDS.has(player?.weapon), torchK: 1, litT: 0, shells: GUN.shells, gunReload: 0, pumpN: PUMP.tube, chambered: true, rackT: 0, rackDue: 0, loading: false, loadT: 0, mag: RIFLE.mag, magReload: 0, rackR: 0, bloom: 0, pmag: PISTOL.mag, pReload: 0, slideT: 0, slideLock: false, wounds: Object.fromEntries(Object.keys(ZONES).map(k => [k, 0])),
    pack: new Pack(dm ? {} : rushMode ? { ...RUSH_KIT } : savedOutfit()), food: 100, torchFuel: TORCH_BURN, regen: 0, hungerSaid: 0 };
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
  if (landKey !== key) {
    landKey = key;
    setCell(free ? 1 : 3);
    const w = free ? makeFreeWorld(seed, first) : makeWorld(seed, first, alone), fresh = parseMap(w.rows, w.extra);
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
  setLoot(lootList || land.world.parts.flatMap(p => p.loot).map((l, i) => { const cc = cellCenter(l.c, l.r), x = cc.x + l.dx, z = cc.z + l.dz; return [i, l.kind, x, z, heightAt(level, x, z), l.yaw, l.items, 0]; }));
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
  Object.assign(player, { x: sp.x, z: sp.z, h: heightAt(level, sp.x, sp.z), vx: 0, vz: 0, vy: 0, mantle: null });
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
  const l = { id, kind, x, z, h, yaw, items: items.map(([k, n]) => [k, n]), opened: !!opened, empty: false, c: null, zone: zoneAt(level, Math.floor(x / CELL), Math.floor(z / CELL)) };
  loot.push(l); if (land.has(l.zone)) lootModel(l, true); lootChanged(l);
  return l;
}
// chests and urns stand only where the floor itself does
function lootModel(l, on) {
  if (on && !l.c) { l.c = buildContainer(scene, l.kind, l.x, l.h, l.z, l.yaw); l.c.setState(l.opened, l.empty); } else if (!on && l.c) { l.c.dispose(); l.c = null; }
}
function lootChanged(l) {
  l.empty = !l.items.length;
  l.c?.setState(l.opened, l.empty);
  if (bagFrom === l && state === 'bag') drawBag();
}
const nextLootId = () => loot.reduce((m, l) => Math.max(m, l.id), -1) + 1;
// host: take k of an item out of a container; everyone hears what is left
function lootTake(l, item, k) {
  const e = l.items.find(a => a[0] === item); if (!e) return 0;
  const n = Math.max(0, Math.min(e[1], Math.floor(k)));
  e[1] -= n; if (!e[1]) l.items.splice(l.items.indexOf(e), 1);
  l.opened = true; lootChanged(l);
  if (net) net.send({ t: 'lootset', id: l.id, items: l.items, opened: 1 });
  return n;
}
// host: put things on the floor (in a pack already lying there, or a new one)
function lootDrop(x, z, h, items, kind = 'pack') {
  let l = kind === 'pack' && loot.find(q => q.kind === 'pack' && Math.hypot(q.x - x, q.z - z) < 1.1);
  if (l) {
    for (const [k, n] of items) { const e = l.items.find(a => a[0] === k); if (e) e[1] += n; else l.items.push([k, n]); }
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
const RUSH_KIT = { crossbow: 1, sword: 1, shotgun: 1, pumpgun: 1, ak74: 1, pistol: 1, bolt: 60, fire: 12, shell: 24, round: 120, pammo: 48, ration: 2, torch: 3, bandage: 6, tonic: 3 };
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
  }
}

// your pack
const outfitKey = 'cata.outfit';
function savedOutfit() {
  try { const o = JSON.parse(localStorage.getItem(outfitKey)); if (o && typeof o === 'object') return clampOutfit(o); } catch (e) { /* a fresh one */ }
  return { ...OUTFIT.start };
}
function clampOutfit(o) { const out = {}; for (const [k, lim] of Object.entries(OUTFIT.limits)) { const n = Math.max(0, Math.min(lim, Math.floor(+o[k] || 0))); if (n) out[k] = n; } return out; }
const hasWeapon = w => !exped() || !player.pack || player.pack.has(WEAPON_ITEM[w]);
function readyWeapon() {
  if (!hasWeapon(player.weapon)) player.weapon = WEAPONS.find(hasWeapon) || player.weapon;
  // the shotgun goes down the tunnel loaded, from the shells you packed
  if (exped() && player.pack.has('shotgun')) player.shells = player.pack.take('shell', GUN.shells);
  if (exped() && player.pack.has('ak74')) player.mag = player.pack.take('round', RIFLE.mag);
  if (exped() && player.pack.has('pistol')) { player.pmag = player.pack.take('pammo', PISTOL.mag); player.slideLock = false; }
  if (exped() && player.pack.has('pumpgun')) { player.pumpN = player.pack.take('shell', PUMP.tube); player.chambered = player.pumpN > 0; }
  if (exped() && player.boltKind === 'fire' && !player.pack.has('fire')) player.boltKind = 'bolt';
  showWeapon();
}
// the weapon in hand was dropped or given away: take up another (what's loaded in the others stays loaded)
function nextWeapon() { if (!hasWeapon(player.weapon)) { player.weapon = WEAPONS.find(hasWeapon) || player.weapon; showWeapon(); } }
const lastWeapon = id => ITEMS[id].kind === 'weapon' && WEAPONS.filter(hasWeapon).length <= 1 && player.pack.has(id);
function addToPack(item, n, why = '') {
  const got = player.pack.add(item, n, true);
  if (got > 0 && why) logLine(`${why} ${got} ${ITEMS[item].name.toLowerCase()}`);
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
    player.pack.take(item); player.food = Math.min(100, player.food + it.food); player.hungerSaid = 0;
    sound.draw?.(); logLine(`You eat. ${player.pack.count(item)} ${it.name.toLowerCase()} left`);
  } else if (it.kind === 'heal') {
    if (player.hp >= P.hp) { logLine('You are not hurt'); return false; }
    player.pack.take(item); healMe(it.hp); sound.draw?.();
    logLine(item === 'tonic' ? 'You drink the tonic. Warmth spreads through you' : `You bind your wounds. ${player.pack.count(item)} bandages left`);
  } else if (item === 'torch') {
    player.pack.take(item); player.torchFuel = TORCH_BURN;
    if (!player.torch) toggleTorch(true);
    logLine(`A fresh torch. ${player.pack.count('torch')} left`);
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
  player.food = Math.max(0, player.food - HUNGER.per * dt * (running ? HUNGER.run : 1));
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
    const dx = l.x - player.x, dz = l.z - player.z, d = Math.hypot(dx, dz);
    if (d > 1.8 || Math.abs(l.h - player.h) > 1.2) continue;
    const sc = d - (dx * fx + dz * fz) / Math.max(d, 0.01) * 0.5;
    if (sc < bs) { bs = sc; best = { kind: 'loot', l }; }
  }
  if (best) return best;
  for (const b of stuck) {
    if (!b.mine) continue;
    const p = b.position;
    if (Math.hypot(p.x - player.x, p.z - player.z) < 1.5 && Math.abs(p.y - (player.h + 1)) < 1.3) return { kind: 'bolt', b };
  }
  return null;
}
const LOOT_NAMES = { chest: 'chest', urn: 'urn', remains: 'remains', pack: 'pack' };
function promptFor(r) {
  if (!r) return '';
  const key = TOUCH ? 'USE' : 'F';
  if (r.kind === 'stairs') return `${key} · Go down to floor ${floor.depth + 1} (everyone together)`;
  if (r.kind === 'bolt') return `${key} · Pull the bolt out`;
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
  openBag(r.l);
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
function drawBag() {
  if (!player) return;
  const pk = player.pack, w = pk.weight();
  const row = (id, n, acts) => `<li><span class="ic">${ITEMS[id].icon}</span><span class="nm">${ITEMS[id].name}</span><b>${n}</b><i>${kg(ITEMS[id].w * n)} kg</i>${acts}</li>`;
  $('bagFrom').hidden = !bagFrom;
  if (bagFrom) {
    $('bagFromName').textContent = { chest: 'Chest', urn: 'Urn', remains: 'Remains of an adventurer', pack: 'Pack on the floor' }[bagFrom.kind];
    $('fromList').innerHTML = bagFrom.items.length ? bagFrom.items.map(([id, n]) => row(id, n,
      `<button data-take="${id}" data-n="${n}">Take</button>${n > 1 ? `<button data-take="${id}" data-n="1">1</button>` : ''}`)).join('') : '<li class="none">Empty</li>';
    $('takeAll').disabled = !bagFrom.items.length;
  }
  const pal = nearPartner();
  $('packList').innerHTML = pk.list().map(([id, n]) => {
    const it = ITEMS[id], use = it.kind === 'food' || it.kind === 'heal' || id === 'torch';
    const step = n > 10 ? Math.min(n, it.kind === 'ammo' || id === 'coin' ? 10 : 1) : 1;
    return row(id, n, (use ? `<button data-use="${id}">Use</button>` : '') + `<button data-drop="${id}" data-n="${step}">Drop${step > 1 ? ' ' + step : ''}</button>`
      + (pal ? `<button data-give="${id}" data-n="${step}">Give${step > 1 ? ' ' + step : ''}</button>` : ''));
  }).join('') || '<li class="none">Nothing</li>';
  $('bagWeight').textContent = `${kg(w)} / ${PACK.cap} kg`;
  $('bagWeight').classList.toggle('heavy', w > PACK.cap);
  $('bagGold').textContent = `Treasure: ${pk.value()} gold`;
  $('bagNote').textContent = (w > PACK.cap ? `Heavy: you walk slower. You cannot carry more than ${PACK.max} kg. ` : '') + (pal ? `Give hands things to ${pal.name}.` : '');
  holdBagSize();
}
function takeItem(id, n) {
  const l = bagFrom; if (!l) return;
  bagTakeT = performance.now();
  const k = Math.min(n, player.pack.room(id));
  if (k <= 0) { $('bagNote').textContent = `Too heavy: you can carry at most ${PACK.max} kg. Drop something first.`; return; }
  if (isGuest()) { net.send({ t: 'take', id: l.id, item: id, n: k }); return; }
  const got = lootTake(l, id, k);
  if (got) addToPack(id, got);
}
function dropItem(id, n) {
  if (lastWeapon(id)) { logLine('That is your only weapon'); return; }
  const k = player.pack.take(id, n); if (!k) return;
  if (WEAPON_ITEM[player.weapon] === id) nextWeapon();
  const fx = Math.sin(player.face) * 0.6, fz = Math.cos(player.face) * 0.6, x = player.x + fx, z = player.z + fz, h = heightAt(level, x, z);
  if (isGuest()) net.send({ t: 'drop', x, z, h, items: [[id, k]] });
  else lootDrop(x, z, h, [[id, k]]);
  updateHUD(); drawBag();
}
function giveItem(id, n) {
  const pal = nearPartner(); if (!pal) return;
  if (lastWeapon(id)) { logLine('That is your only weapon'); return; }
  const k = player.pack.take(id, n); if (!k) return;
  if (WEAPON_ITEM[player.weapon] === id) nextWeapon();
  if (isGuest()) net.send({ t: 'give', to: pal.id, item: id, n: k });
  else net.sendTo(pal.id, { t: 'gift', from: myId, item: id, n: k });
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
  const pk = new Pack(campPack), w = pk.weight();
  $('campList').innerHTML = Object.entries(OUTFIT.limits).filter(([, lim]) => lim > 0).map(([id, lim]) => {
    const it = ITEMS[id], n = campPack[id] || 0, weapon = it.kind === 'weapon';
    const step = id === 'bolt' ? 5 : id === 'shell' ? 4 : id === 'round' ? 30 : id === 'pammo' ? 12 : 1;
    const ctl = weapon ? `<label class="tog"><input type="checkbox" data-wpn="${id}" ${n ? 'checked' : ''}> take it</label>`
      : `<button data-less="${id}" data-n="${step}" ${n ? '' : 'disabled'}>−</button><b>${n}</b><button data-more="${id}" data-n="${step}" ${n < lim ? '' : 'disabled'}>+</button>`;
    return `<li class="${weapon ? 'wpn' : ''}"><span class="ic">${it.icon}</span><span class="nm">${it.name}</span><span class="ctl">${ctl}</span><i>${kg(it.w * n)} kg</i></li>`;
  }).join('');
  $('campWeight').textContent = `${kg(w)} kg packed · walk freely up to ${PACK.cap} kg (treasure needs room too) · at most ${PACK.max} kg`;
  const bar = $('campBar'); bar.style.width = Math.min(100, w / PACK.max * 100) + '%'; bar.classList.toggle('heavy', w > PACK.cap);
  $('campCap').style.left = (PACK.cap / PACK.max * 100) + '%';
  const armed = ['crossbow', 'sword', 'shotgun', 'pumpgun', 'ak74', 'pistol'].some(k => campPack[k]);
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
  player.pack = new Pack(campPack);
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
  const eye = eyePos();
  const skip = Math.max(0, Vector3.Dot(eye.subtract(cam), dir));
  const o = cam.add(dir.scale(skip));
  const hit = scene.pickWithRay(new Ray(o, dir, range), shotPred);
  const tgt = hit?.hit ? hit.pickedPoint : o.add(dir.scale(range));
  const d = tgt.subtract(eye);
  return { origin: eye, dir: d.lengthSquared() > 1e-4 ? d.normalize() : dir };
}
function fire() {
  if (player.weapon === 'gun') { fireGun(); return; }
  if (player.weapon === 'pump') { firePump(); return; }
  if (player.weapon === 'rifle') { fireRifle(); return; }
  if (player.weapon === 'pistol') { firePistol(); return; }
  if (player.reload > 0 || player.dead) return;
  if (exped()) {
    // each shot takes a bolt from the pack; out of fire bolts, the plain ones
    if (player.boltKind === 'fire' && !player.pack.has('fire')) { player.boltKind = 'bolt'; showWeapon(); logLine('No fire bolts left'); }
    if (!player.pack.take(player.boltKind === 'fire' ? 'fire' : 'bolt')) { if (time - (player.dryT || -9) > 1) { player.dryT = time; logLine('Out of bolts!'); sound.click?.(); } return; }
    updateHUD();
  }
  player.reload = BOLT.reload; player.recoil = 1; stats.shots++; player.firedT = time;
  sound.twang();
  const { origin, dir } = shotFrom(aimDir(), BOLT.range);
  const ray = new Ray(origin, dir, BOLT.range);
  const pick = scene.pickWithRay(ray, shotPred);
  // the noise wakes anything nearby
  if (isHost()) wakeNear(player.x, player.z);
  if (net) net.send({ t: 'fire', id: myId, x: player.x, z: player.z });
  // a fire bolt is seen to fly: what it hits is decided now, but it lands when it gets there
  if (player.boltKind === 'fire') {
    const to = pick?.hit ? pick.pickedPoint : origin.add(dir.scale(BOLT.range));
    const end = !pick?.hit ? 'none' : pick.pickedMesh.metadata.pick !== 'world' ? 'flesh' : 'wall';
    const from = boltStart(origin, dir);
    launchFire(from, to, end, () => boltLands(pick, dir), end === 'flesh' ? pick.pickedMesh : null);
    if (net) net.send({ t: 'fbolt', o: [from.x, from.y, from.z], p: [to.x, to.y, to.z], end });
    return;
  }
  boltLands(pick, dir);
}
function boltLands(pick, dir) {
  if (!pick?.hit) return;
  const pt = pick.pickedPoint;
  if (pick.pickedMesh.metadata.pick === 'player') { const { pid, zone } = pick.pickedMesh.metadata; pvpHit(pid, 'bow', [[zone, BOLT.dmg]], dir, pt); return; }
  if (pick.pickedMesh.metadata.pick === 'zone' && pick.pickedMesh.metadata.sk.body.dead) return;   // it died while the bolt flew
  if (pick.pickedMesh.metadata.pick === 'zone') {
    const { zone, sk } = pick.pickedMesh.metadata;
    if (isGuest()) {
      // the host decides the damage; show the impact straight away so it feels instant
      fleshFx(sk, pt, 18, dir, 'bow'); hitSound(sk, pt, zone === 'head'); flinch(sk, zone, dir);
      net.send({ t: 'hit', w: player.boltKind === 'fire' ? 'fire' : 'bow', sk: sk.id, zone, dir: [dir.x, dir.y, dir.z], pt: [pt.x, pt.y, pt.z] });
    } else authHit(myId, sk, zone, dir, pt, BOLT.dmg, { w: player.boltKind === 'fire' ? 'fire' : 'bow' });
  } else {
    const b = stickBolt(pt, dir, true);
    if (b && player.boltKind !== 'fire') b.mine = true;     // yours to pull out again
    if (net) net.send({ t: 'bolt', p: [pt.x, pt.y, pt.z], d: [dir.x, dir.y, dir.z] });
  }
}
// one blast: every pellet takes its own path and hits its own zone
function fireGun() {
  if (player.reload > 0 || player.dead || player.gunReload > 0 || player.swap > 0) return;
  if (player.shells <= 0) { startReload(); return; }
  player.shells--; showShells();
  player.reload = GUN.between;
  blast(GUN, flash);
}
// the pump: shoot what's chambered, then rack the next one in; fire while loading stops the loading
function firePump() {
  if (player.dead || player.swap > 0) return;
  if (player.loading) { player.loading = false; player.loadT = 0; if (!player.chambered && player.pumpN > 0) startRack(); return; }
  if (player.reload > 0 || player.rackT > 0 || player.rackDue > 0) return;
  if (!player.chambered) { if (player.pumpN > 0) startRack(); else startPumpLoad(); return; }
  player.pumpN--; player.chambered = false; showShells();
  player.reload = PUMP.between; player.rackDue = 0.16;
  blast(PUMP, pflash);
}
// the rifle: one round per shot while the trigger is held; the muzzle climbs and the spread opens up
function fireRifle() {
  if (player.dead || player.swap > 0 || player.magReload > 0 || player.rackR > 0 || player.reload > 0) return;
  if (player.mag <= 0) { if (time - (player.dryT || -9) > 0.4) { player.dryT = time; sound.dryFire?.(); } startMagReload(); return; }
  player.mag--; showShells();
  player.reload = RIFLE.between;
  blast(RIFLE, rflash);
  player.bloom = Math.min(RIFLE.bloomMax, player.bloom + RIFLE.bloom);
  const k = player.aiming ? 0.55 : 1, crouch = player.crouch ? 0.75 : 1;
  input.pitch = Math.max(-1.45, input.pitch - RIFLE.climb * k * crouch);
  input.yaw += (Math.random() - 0.5) * RIFLE.climb * 0.8 * k;
  rifleCasing();
}
// the pistol: a round per click; the slide locks back on the last one
function firePistol() {
  if (player.dead || player.swap > 0 || player.pReload > 0 || player.reload > 0) return;
  if (player.pmag <= 0) { sound.dryFire?.(); startPistolReload(); return; }
  player.pmag--; showShells();
  player.reload = PISTOL.between; player.slideT = 0.07; if (player.pmag === 0) player.slideLock = true;
  blast(PISTOL, pflash2);
  const k = player.aiming ? 0.6 : 1;
  input.pitch = Math.max(-1.45, input.pitch - PISTOL.climb * k);
  input.yaw += (Math.random() - 0.5) * PISTOL.climb * 0.5 * k;
  rifleCasing(pistol);
}
function startPistolReload() {
  if (player.weapon !== 'pistol' || player.dead || player.pReload > 0 || player.pmag >= PISTOL.mag || player.swap > 0) return;
  if (exped() && !player.pack.has('pammo')) { if (time - (player.dryT || -9) > 1) { player.dryT = time; logLine('No pistol rounds left!'); } return; }
  player.pReload = PISTOL.reload; sound.magOut?.();
}
function pistolTick(dt) {
  if (player.slideT > 0) player.slideT = Math.max(0, player.slideT - dt);
  if (player.pReload <= 0) return;
  const e0 = PISTOL.reload - player.pReload;
  player.pReload = Math.max(0, player.pReload - dt);
  const e = PISTOL.reload - player.pReload, at = t => e0 < t && e >= t;
  if (at(PR.seat[1] - 0.03)) {
    sound.magIn?.();
    if (exped()) { player.pack.add('pammo', player.pmag, true); player.pmag = player.pack.take('pammo', PISTOL.mag); } else player.pmag = PISTOL.mag;
    showShells(); updateHUD();
  }
  if (at(PR.release) && player.slideLock) { player.slideLock = player.pmag <= 0; sound.rackFwd?.(); }
}
function startMagReload() {
  if (player.weapon !== 'rifle' || player.dead || player.magReload > 0 || player.mag >= RIFLE.mag || player.swap > 0) return;
  if (exped() && !player.pack.has('round')) { if (time - (player.dryT || -9) > 1) { player.dryT = time; logLine('No rounds left!'); } return; }
  player.magReload = RIFLE.reload; player.dry = player.mag <= 0;
  sound.magOut?.();
}
function rifleTick(dt) {
  player.bloom = Math.max(0, player.bloom - dt * (player.reload > 0 ? 0.004 : 0.09));
  if (player.rackR > 0) player.rackR = Math.max(0, player.rackR - dt);
  if (player.magReload <= 0) return;
  const e0 = RIFLE.reload - player.magReload;
  player.magReload = Math.max(0, player.magReload - dt);
  const e = RIFLE.reload - player.magReload, at = t => e0 < t && e >= t;
  if (at(RR.seat[1] - 0.05)) {
    sound.magIn?.();
    // the rounds left in the old magazine go back in the pack, the new one comes out full (or with what's left)
    if (exped()) { player.pack.add('round', player.mag, true); player.mag = player.pack.take('round', RIFLE.mag); } else player.mag = RIFLE.mag;
    showShells(); updateHUD();
  }
  if (player.magReload === 0 && player.dry) { player.rackR = RIFLE.rack; sound.charge?.(); }
}
function startRack() { player.rackT = PUMP.rack; player.rackDue = 0; player.ejected = false; sound.rackBack?.(); }
function startPumpLoad() {
  if (player.weapon !== 'pump' || player.dead || player.loading || player.pumpN >= PUMP.tube || player.rackT > 0 || player.rackDue > 0 || player.swap > 0) return;
  if (exped() && !player.pack.has('shell')) { if (time - (player.dryT || -9) > 1) { player.dryT = time; logLine('No shells left!'); } return; }
  player.loading = true; player.loadT = PUMP.load;
}
// racking and loading as time goes by
function pumpTick(dt) {
  if (player.rackDue > 0 && (player.rackDue -= dt) <= 0) { player.rackDue = 0; if (player.weapon === 'pump' && !player.dead) startRack(); }
  if (player.rackT > 0) {
    player.rackT = Math.max(0, player.rackT - dt);
    const r = 1 - player.rackT / PUMP.rack;
    if (!player.ejected && r >= 0.42) { player.ejected = true; if (player.spentIn !== false) pumpEject = 0; player.spentIn = false; }
    if (player.rackT === 0) { player.chambered = player.pumpN > 0; sound.rackFwd?.(); }
  }
  if (player.loading && (player.loadT -= dt) <= 0) {
    const got = exped() ? player.pack.take('shell', 1) : 1;
    if (got) { player.pumpN++; sound.shellIn?.(); showShells(); updateHUD(); }
    if (got && player.pumpN < PUMP.tube && (!exped() || player.pack.has('shell'))) player.loadT = PUMP.load;
    else { player.loading = false; player.loadT = 0; if (!player.chambered && player.pumpN > 0) startRack(); }
  }
}
// one blast: the flash, the noise, and every pellet on its own path to its own zone
function blast(G, fl) {
  const W = G.w || 'gun';
  player.firedT = time; player.spentIn = true;
  player.recoil = G.kick ?? 1.6; player.shake = Math.max(player.shake, W === 'rifle' ? 0.06 : W === 'pistol' ? 0.04 : 0.22); stats.shots++;
  player.litT = stats.t + TORCH.blastShow;
  if (W === 'rifle') sound.rifle(); else if (W === 'pistol') sound.pistol(); else sound.boom();
  flashT = 0.06; fl.isVisible = true; flashLight.setEnabled(true);
  const cdir = aimDir();
  const { origin, dir: fwd } = shotFrom(cdir, G.range);
  const pred = shotPred;
  const hits = [], pvp = new Map();
  let chipped = 0;
  for (let i = 0; i < G.pellets; i++) {
    const a = Math.random() * Math.PI * 2, r = (G.spread + (W === 'rifle' ? player.bloom : 0)) * (player.aiming ? AIM.spread : 1) * Math.sqrt(Math.random());
    const d = aimDir(Math.cos(a) * r, Math.sin(a) * r, 1).subtract(cdir).addInPlace(fwd).normalize();   // the same spread round the true line
    const pick = scene.pickWithRay(new Ray(origin, d, G.range), pred);
    if (!pick?.hit) continue;
    const pt = pick.pickedPoint;
    const fallOf = () => pick.distance <= G.full ? 1 : Math.max(0.3, 1 - (pick.distance - G.full) / G.fade);
    if (pick.pickedMesh.metadata.pick === 'player') {
      const { pid, zone } = pick.pickedMesh.metadata, t = pvp.get(pid) || { list: [], pt, d };
      t.list.push([zone, Math.round(G.dmg * fallOf() * 10) / 10]); pvp.set(pid, t);
    } else if (pick.pickedMesh.metadata.pick === 'zone') {
      const { zone, sk } = pick.pickedMesh.metadata;
      const fall = pick.distance <= G.full ? 1 : Math.max(0.3, 1 - (pick.distance - G.full) / G.fade);
      hits.push({ sk, zone, d, pt, dmg: Math.round(G.dmg * fall * 10) / 10 });
    } else if (chipped++ < 5) stoneChips(pt, 4);
  }
  if (chipped) sound.stoneHit(origin.add(fwd.scale(4)));
  if (isHost()) wakeNear(player.x, player.z, 6);
  if (net) net.send({ t: 'fire', w: W, id: myId, x: player.x, z: player.z });
  for (const [pid, t] of pvp) pvpHit(pid, W, t.list, t.d, t.pt);
  if (!hits.length) return;
  if (isGuest()) {
    for (const h of hits) { fleshFx(h.sk, h.pt, W === 'gun' ? 8 : 5, h.d, 'gun'); flinch(h.sk, h.zone, h.d); }
    hitSound(hits[0].sk, hits[0].pt, hits.some(h => h.zone === 'head'));
    net.send({ t: 'blast', w: W, list: hits.map(h => ({ sk: h.sk.id, zone: h.zone, dmg: h.dmg, dir: [h.d.x, h.d.y, h.d.z], pt: [h.pt.x, h.pt.y, h.pt.z] })) });
  } else blastHits(myId, hits, W);
}
// host (or solo): apply a blast's pellets quietly, then report one line per target
function blastHits(by, hits, w = 'gun') {
  if (w !== 'rifle' && w !== 'pistol') w = 'gun';
  const per = new Map();
  for (const h of hits) {
    if (!h.sk || h.sk.body.dead) continue;
    const dmg = Math.min({ rifle: RIFLE.dmg, pistol: PISTOL.dmg }[w] ?? GUN.dmg, Math.max(0, +h.dmg || 0));     // guests can't claim more than a full pellet
    const r = authHit(by, h.sk, h.zone, h.d, h.pt, dmg, { quiet: true, w });
    if (!r) continue;
    const t = per.get(h.sk) || { n: 0, dmg: 0, killed: false, severed: false, zone: h.zone };
    t.n++; t.dmg += r.dmg; t.killed ||= r.killed; t.severed ||= r.severed; per.set(h.sk, t);
  }
  for (const [sk, t] of per) {
    const sum = { sk: sk.id, n: t.n, dmg: Math.round(t.dmg), killed: t.killed, severed: t.severed, zone: t.zone, w };
    showBlast(by, sk, sum);
    if (net) net.send({ t: 'blastres', by, ...sum });
  }
}
function showBlast(by, sk, t) {
  const rf = t.w === 'rifle' || t.w === 'pistol';
  const what = `${rf ? ZONES[t.zone]?.label || t.zone : `${t.n} pellet${t.n > 1 ? 's' : ''}`} −${t.dmg}${t.severed ? ' · severed' : ''}${t.killed ? ' · dead' : ''}`;
  if (by === myId) {
    stats.hits++;
    $('popup').innerHTML = `<span class="${t.killed ? 'kill' : t.severed ? 'sev' : ''}">${t.w === 'rifle' ? 'AK-74' : t.w === 'pistol' ? 'Pistol' : 'Shotgun'} · ${what}</span>`;
    $('popup').classList.add('on'); popupT = 0.05;
    const hm = $('hitmark'); hm.classList.add('on'); hm.classList.toggle('kill', t.killed); hitT = 0.08;
    logLine(`${skName(sk)} · ${what}`);
    lastTarget = sk; drawTarget(t.zone);
  } else {
    if (lastTarget === sk) drawTarget(t.zone);
    logLine(`${nameOf(by)} · ${skName(sk)} · ${what}`, true);
  }
  updateHUD();
}

// ------------------------------------------------------------------ sword and shield
function attack() {
  if (player.weapon === 'sword') swingSword(); else fire();   // fire() handles the crossbow and the shotgun
}
function swingSword() {
  if (player.dead || player.swing > 0 || player.swap > 0) return;
  // a blow from behind the shield: it swings aside for the stroke (no blocking meanwhile) and comes back up after,
  // too late for a perfect block
  if (player.blocking) { player.blocking = false; player.noPerfect = true; }
  player.swingKind = player.swordMode;
  player.swing = swingOf(player.swingKind).time; player.swung = false; stats.swings++; player.swingT = time;
  sound.swing();
  if (net) net.send({ t: 'swing', id: myId, k: player.swingKind === 'stab' ? 1 : 0 });
}
// the moment the blade comes across: a fan of short rays finds what it cuts
function swordBlow() {
  // third person: the blade sweeps the way your body faces, from your eye
  const origin = view3 ? eyePos() : camera.globalPosition.clone();
  const look = (x, y, z) => view3 ? new Vector3(x * Math.cos(player.face) + z * Math.sin(player.face), y, z * Math.cos(player.face) - x * Math.sin(player.face)).normalize() : camera.getDirection(new Vector3(x, y, z)).normalize();
  const fwd = look(0, 0, 1);
  const pred = shotPred;
  let wallHit = null;
  const stab = player.swingKind === 'stab', SW = swingOf(player.swingKind);
  // a slash: straight ahead first, then a little either side, then low (for crawlers); a stab: only along the point
  const fan = stab ? [[0, 0], [0, 0.3]] : [[0, 0], [-0.28, 0], [0.28, 0], [0, 0.35], [-0.5, 0.1], [0.5, 0.1]];
  for (const [dy, dp] of fan) {
    const d = look(Math.sin(dy), -Math.sin(dp), Math.cos(dy) * Math.cos(dp));
    const pick = scene.pickWithRay(new Ray(origin, d, SW.reach), pred);
    if (!pick?.hit) continue;
    const pt = pick.pickedPoint;
    if (pick.pickedMesh.metadata.pick === 'player') {
      const { pid, zone } = pick.pickedMesh.metadata;
      pvpHit(pid, stab ? 'stab' : 'sword', [[zone, SW.dmg]], fwd, pt);
      player.shake = Math.max(player.shake, 0.08);
      return;
    }
    if (pick.pickedMesh.metadata.pick === 'zone') {
      const { zone, sk } = pick.pickedMesh.metadata;
      if (isGuest()) {
        fleshFx(sk, pt, 18, fwd, stab ? 'stab' : 'sword'); hitSound(sk, pt, zone === 'head'); flinch(sk, zone, fwd);
        net.send({ t: 'hit', w: stab ? 'stab' : 'sword', sk: sk.id, zone, dir: [fwd.x, fwd.y, fwd.z], pt: [pt.x, pt.y, pt.z] });
      } else authHit(myId, sk, zone, fwd, pt, SW.dmg, { w: stab ? 'stab' : 'sword' });
      player.shake = Math.max(player.shake, 0.08);
      return;
    }
    if (dy === 0 && dp === 0) wallHit = pt;
  }
  if (wallHit) { stoneChips(wallHit, 8); sound.clang(wallHit); player.shake = 0.12; }
}
// break the shotgun open and load both barrels (only if one is spent)
function startReload() {
  if (player.weapon !== 'gun' || player.dead || player.gunReload > 0 || player.shells >= GUN.shells || player.swap > 0) return;
  if (exped() && !player.pack.has('shell')) { if (time - (player.dryT || -9) > 1) { player.dryT = time; logLine('No shells left!'); } return; }
  player.gunReload = GUN.reload; player.reloadStep = 0;
  player.spentN = GUN.shells - player.shells;          // how many empties fly out
}
// the reload's sounds and the moment the shells are in
function reloadTick(dt) {
  if (player.gunReload <= 0) return;
  const e0 = GUN.reload - player.gunReload;
  player.gunReload = Math.max(0, player.gunReload - dt);
  const e = GUN.reload - player.gunReload;
  const at = t => e0 < t && e >= t;
  if (e0 === 0) sound.breakOpen();
  if (at(GR.eject)) sound.shellsOut(player.spentN);
  if (at(GR.seat[0] + 0.12)) sound.reload();
  if (at(GR.close[1] - 0.02)) { sound.snapShut(); player.shells += exped() ? player.pack.take('shell', GUN.shells - player.shells) : GUN.shells - player.shells; showShells(); updateHUD(); }
}
function setWeapon(w) {
  if (player.dead || player.weapon === w) return;
  if (!hasWeapon(w)) { logLine(`You left the ${ITEMS[WEAPON_ITEM[w]].name.toLowerCase()} behind`); return; }
  if (player.gunReload > 0) player.gunReload = 0;      // putting the gun away mid-reload: the shells stay as they were
  if (player.magReload > 0) { player.magReload = 0; player.rackR = 0; }
  if (player.pReload > 0) player.pReload = 0;   // the rifle put away mid-reload: the old magazine stays in
  if (player.loading || player.rackT > 0 || player.rackDue > 0) { player.loading = false; player.loadT = 0; player.rackT = 0; player.rackDue = 0; player.chambered = false; }   // a half-worked pump: fire racks it
  // the pump takes both hands: the torch is put out while it's held, and lit again when it goes away
  if (BOTH_HANDS.has(w) && player.torch) { toggleTorch(false, true); player.torchBack = true; logLine(`Torch put away: the ${ITEMS[WEAPON_ITEM[w]].name} takes both hands`, true); }
  const back = !BOTH_HANDS.has(w) && player.torchBack;
  player.weapon = w; player.swing = 0; player.swap = 0.3; player.blocking = false;
  if (back) { player.torchBack = false; toggleTorch(true, true); }
  sound.draw();
  showWeapon();
}
function showWeapon() {
  for (const el of document.querySelectorAll('#weapon span')) el.classList.toggle('on', el.dataset.w === player.weapon);
  $('tBlock').textContent = player.weapon === 'sword' ? 'BLOCK' : 'AIM';     // hold: shield up, or aim down the sights
  $('tFire').textContent = player.weapon === 'sword' ? 'SWING' : 'FIRE';
  $('tSwap').textContent = { bow: '⇄ 1', sword: '⇄ 2', gun: '⇄ 3', pump: '⇄ 4', rifle: '⇄ 5', pistol: '⇄ 6' }[player.weapon];
  $('tReload').hidden = !['gun', 'pump', 'rifle', 'pistol'].includes(player.weapon);
  $('tBolt').hidden = player.weapon !== 'bow' && player.weapon !== 'sword';
  const fireB = player.boltKind === 'fire', stabS = player.swordMode === 'stab';
  if (player.weapon === 'sword') { $('tBolt').textContent = stabS ? 'STAB' : 'SLASH'; $('tBolt').classList.toggle('down', stabS); }
  else { $('tBolt').textContent = fireB ? '🔥 FIRE' : 'BOLT'; $('tBolt').classList.toggle('down', fireB); }
  $('swordKind').textContent = stabS ? ' · stab' : ' · slash';
  $('boltKind').textContent = fireB ? ' · fire' : '';
  showShells();
}
function showShells() {
  const n = player.shells ?? GUN.shells;
  $('shells').textContent = '●'.repeat(n) + '○'.repeat(GUN.shells - n);
  const m = player.pumpN ?? PUMP.tube;
  $('pshells').textContent = '●'.repeat(m) + '○'.repeat(PUMP.tube - m);
  $('rounds').textContent = `${player.mag ?? RIFLE.mag}/${RIFLE.mag}`;
  $('prounds').textContent = `${player.pmag ?? PISTOL.mag}/${PISTOL.mag}`;
}
// is this player holding the shield up towards the attacker?
function shieldBlocks(p, sk) {
  const up = p === player ? player.blocking : p.blk === 1;   // (2 means aiming)
  if (!up || p.dead) return null;
  let d = Math.atan2(sk.x - p.x, sk.z - p.z) - (p === player ? player.face : p.yaw);
  while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  if (Math.abs(d) > SHIELD.arc) return null;
  const held = p === player ? player.blockT : stats.t - (p.blkSince ?? -9);
  return { perfect: held < SHIELD.perfect };
}
function blockedMe(perfect, dmg) {
  player.shieldKick = 1; player.shake = perfect ? 0.1 : 0.18; stats.blocks++;
  sound.block(perfect);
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
  m.t = Math.min(1, m.t + dt / JUMP.climb);
  const up = Math.min(1, m.t / 0.6), over = Math.max(0, (m.t - 0.35) / 0.65);
  player.h = m.h0 + (m.h1 - m.h0) * (1 - (1 - up) ** 2);
  player.x = m.x0 + (m.x1 - m.x0) * over; player.z = m.z0 + (m.z1 - m.z0) * over;
  player.vx = player.vz = player.vy = 0;
  if (m.t >= 1) { player.mantle = null; player.h = m.h1; player.grounded = true; }
}
// can the dead see you? a lit torch, a wall torch close by, or the flash of a shotgun gives you away
function isLit(p) {
  if (p.torch !== false || p.dead || (p.litT || 0) > stats.t) return true;
  for (const t of built.torches) { const tp = t.light.position; if (Math.hypot(tp.x - p.x, tp.z - p.z) < TORCH.wallNear) return true; }
  return false;
}
function toggleTorch(want = !player.torch, quiet = false) {
  if (player.dead || want === player.torch) return;
  if (want && BOTH_HANDS.has(player.weapon)) { logLine(`Both hands are on the ${ITEMS[WEAPON_ITEM[player.weapon]].name}: no torch with it`); return; }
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
  const res = hitSkeleton(sk, zone, dmg, dir, w, opts.w || 'sword');
  if (!res) return null;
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
  if (!ex) { $('count').innerHTML = `<span id="left">${skeletons.filter(s => !s.body.dead).length}</span> restless dead`; return; }
  const pk = player.pack, w = pk.weight();
  const dn = diff === 'normal' ? '' : ` · <b class="diff">${D().name}</b>`;
  $('count').innerHTML = (rushMode ? `Boss rush · round ${Math.max(1, rush?.round || 1)} · <b class="gold">${pk.value()} gold</b>` : `Floor ${floor.depth} · ${escapeHtml(floor.name)} · <b class="gold">${pk.value()} gold</b>`) + dn;
  $('foodBar').style.width = Math.max(0, player.food) + '%';
  $('foodBar').parentElement.classList.toggle('low', player.food < HUNGER.hungry);
  $('torchBar').style.width = Math.max(0, player.torchFuel / TORCH_BURN * 100) + '%';
  $('supplies').innerHTML = `<span title="Rations (G eats)">🍖${pk.count('ration')}</span><span title="Bandages and tonics (X)">🩹${pk.count('bandage') + pk.count('tonic')}</span>`
    + `<span title="Spare torches">🔦${pk.count('torch')}</span><span class="${w > PACK.cap ? 'heavy' : ''}" title="Pack weight (I opens it)">${kg(w)}/${PACK.cap} kg</span>`;
  $('ammoBow').textContent = ` ${pk.count('bolt')}${pk.count('fire') ? ' · 🔥' + pk.count('fire') : ''}`;
  $('ammoGun').textContent = ` +${pk.count('shell')}`;
  $('ammoPump').textContent = ` +${pk.count('shell')}`;
  $('ammoRifle').textContent = ` +${pk.count('round')}`;
  $('ammoPistol').textContent = ` +${pk.count('pammo')}`;
  for (const el of document.querySelectorAll('#weapon span')) el.classList.toggle('gone', !hasWeapon(el.dataset.w));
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
      e.dmg = Math.max(1, Math.round(e.dmg * D().dmg * (e.from?.power || 1)));        // the difficulty, and how deep it lives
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
        events.push({ type: 'hurtPlayer', dmg: K.dmg, from: s.from, target: hit, chip: K.chip, missile: true, at: { x: s.x - s.vx * 0.1, z: s.z - s.vz * 0.1 } });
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
  for (const p of allPlayers()) if (p !== hit && !p.dead && Math.hypot(p.x - s.x, p.z - s.z) < BLAZE.splash && Math.abs(p.h + 1 - s.y) < 1.8) events.push({ type: 'hurtPlayer', dmg: BLAZE.near, from: s.from, target: p, chip: BLAZE.chip, missile: true, at: { x: s.x, z: s.z } });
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
  const w = crawler || kind === 'lava' ? { head: 0, torso: 0.15, armL: 0.05, armR: 0.05, legL: 0.375, legR: 0.375 }      // from the floor: the legs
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
    if (code === 'Digit1') setWeapon('bow');
    else if (code === 'Digit2') setWeapon('sword');
    else if (code === 'Digit3') setWeapon('gun');
    else if (code === 'Digit4') setWeapon('pump');
    else if (code === 'Digit5') setWeapon('rifle');
    else if (code === 'Digit6') setWeapon('pistol');
    else if (code === 'Swap') cycleWeapon(1);
    else if (code === 'KeyT' || code === 'Torch') toggleTorch();
    else if (code === 'KeyR' || code === 'Reload') { if (player.weapon === 'pump') startPumpLoad(); else if (player.weapon === 'rifle') startMagReload(); else if (player.weapon === 'pistol') startPistolReload(); else startReload(); }
    else if (code === 'KeyV' || code === 'View') setView(!view3);
    else if (code === 'KeyB' || code === 'Bolt') { if (player.weapon === 'sword') cycleSword(); else cycleBolt(); }
    else if (code === 'Enter' || code === 'NumpadEnter') openChat();
    else if (code === 'KeyF') interact();
    else if (code === 'KeyI') openBag();
    else if (code === 'KeyG') eat();
    else if (code === 'KeyX') bandage();
  } else if (state === 'bag' && code === 'KeyR' && bagFrom) takeAll();
  else if (state === 'bag' && (code === 'KeyI' || code === 'Escape' || code === 'KeyF')) closeBag();
};
const cycleWeapon = step => {
  for (let k = 1; k < WEAPONS.length; k++) { const w = WEAPONS[(WEAPONS.indexOf(player.weapon) + step * k + WEAPONS.length * 3) % WEAPONS.length]; if (hasWeapon(w)) { setWeapon(w); return; } }
};
// the wheel switches weapon; while aiming the crossbow it picks the bolt instead
// (and with the shield up it picks slash or stab)
input.onWheel = dir => { if (state !== 'playing') return; if (player.aiming && player.weapon === 'bow') cycleBolt(); else if (player.weapon === 'sword' && (player.blocking || player.shieldAside)) cycleSword(); else cycleWeapon(dir); };
function cycleSword() {
  if (player.weapon !== 'sword' || player.dead) return;
  player.swordMode = player.swordMode === 'stab' ? 'slash' : 'stab';
  sound.draw?.();
  showWeapon();
  logLine(player.swordMode === 'stab' ? 'Stab: a straight thrust' : 'Slash: a wide cut');
}
function cycleBolt() {
  if (player.weapon !== 'bow' || player.dead) return;
  if (exped() && player.boltKind !== 'fire' && !player.pack.has('fire')) { logLine('No fire bolts'); return; }
  player.boltKind = player.boltKind === 'fire' ? 'bolt' : 'fire';
  sound.draw?.();
  showWeapon();
  logLine(player.boltKind === 'fire' ? 'Fire bolts' : 'Plain bolts');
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
  input.attachTouch({ stickZone: $('stickZone'), lookZone: $('lookZone'), stickBase: $('stickBase'), stickKnob: $('stickKnob'), fire: $('tFire'), block: $('tBlock'), swap: $('tSwap'), leanL: $('tLeanL'), leanR: $('tLeanR'), crouch: $('tCrouch'), torch: $('tTorch'), reload: $('tReload'), bolt: $('tBolt'), jump: $('tJump'), view: $('tView') });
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
  // shield up (sword only, not mid-swing)
  const wantBlock = cmd.block && player.weapon === 'sword' && !player.dead && player.swing <= 0 && player.swap <= 0;
  if (wantBlock && !player.blocking) player.blockT = player.noPerfect ? SHIELD.perfect : 0;
  if (wantBlock || !cmd.block) player.noPerfect = false;
  player.blocking = wantBlock;
  // shield held but swung out of the way for a sword stroke (3 on the wire: drawn aside, not blocking)
  player.shieldAside = cmd.block && player.weapon === 'sword' && player.swing > 0 && !player.dead;
  player.aiming = cmd.block && player.weapon !== 'sword' && !player.dead && player.swap <= 0 && !(player.gunReload > 0);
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
    player.crouch = !!cmd.crouch;
    let speed = player.blocking ? P.walk * SHIELD.slow : cmd.sprint && cmd.forward > 0 && !player.crouch ? P.run : P.walk;
    if (player.crouch) speed *= CROUCH.speed;
    if (player.aiming) speed = Math.min(speed, P.walk) * AIM.speed;
    if (exped() && !rushMode) speed *= loadSpeed(player.pack.weight());      // a heavy pack slows you
    // wading: knee-deep water slows you, waist-deep more (and no running)
    const wade = player.h < heightAt(level, player.x, player.z) + 0.3 ? waterDepth(level, player.x, player.z) : 0;
    if (wade > 0) speed = (wade > 0.7 ? Math.min(speed, P.walk) * 0.55 : speed * 0.72);
    player.wade = wade;
    const k = Math.min(1, P.accel * dt);
    player.vx += (mx * speed - player.vx) * k; player.vz += (mz * speed - player.vz) * k;
    if (player.mantle) climbTick(dt);
    else {
      if (cmd.jump && player.grounded) { player.vy = JUMP.v; player.grounded = false; sound.jump(); }
      moveBody(level, player, player.vx * dt, player.vz * dt, [...skeletons, ...remotes.values()]);
      const impact = settle(level, player, dt);
      if (impact > 4) { sound.land(); player.shake = 0.2; }
      // mid-air, pushing into a ledge whose top your hands can reach: climb up onto it
      if (!player.grounded && (view3 ? ml > 0.3 : cmd.forward > 0.3)) tryClimb(view3 ? mx / Math.hypot(mx, mz) : fx, view3 ? mz / Math.hypot(mx, mz) : fz);
    }
    const sp = Math.hypot(player.vx, player.vz);
    if (player.grounded && sp > 0.5) {
      player.bob += dt * sp * 2.3;
      player.stepT += dt * sp;
      if (player.stepT > 1.55) { player.stepT = 0; if (player.wade > 0) sound.splash(player.wade > 0.7); else sound.step(sp > 4.5, false); }
    }
    // which way the body faces: first person, where you look; third person, the way you walk, and the way the
    // camera looks while aiming, blocking or fighting (it turns quickly to face there)
    if (!view3) player.face = input.yaw;
    else {
      const fight = player.aiming || player.blocking || player.swing > 0 || cmd.firePressed || cmd.fire || time - (player.firedT ?? -9) < 0.6;
      const want = fight ? input.yaw : ml > 0.15 ? Math.atan2(mx, mz) : player.face;
      let d = want - player.face; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      if (cmd.firePressed && player.weapon === 'sword') player.face = want;    // a blow goes where you look
      else player.face += Math.max(-TP.turn * dt, Math.min(TP.turn * dt, d));
    }
    player.yaw = player.face;
    if (cmd.firePressed) attack();
    else if (cmd.fire && player.weapon === 'rifle') fireRifle();   // full auto while the trigger is held
    // leaning: slide the eye sideways, but never into a wall
    player.lean += (cmd.lean - player.lean) * Math.min(1, dt * 10);
    let off = player.lean * LEAN.dist;
    const lx = Math.cos(player.face), lz = -Math.sin(player.face);
    for (let i = 0; i < 6 && Math.abs(off) > 0.01 && blocked(level, player.x + lx * off, player.z + lz * off, 0.14, player.h); i++) off *= 0.6;
    if (Math.abs(off) <= 0.01 || blocked(level, player.x + lx * off, player.z + lz * off, 0.14, player.h)) off = 0;
    player.leanOff += (off - player.leanOff) * Math.min(1, dt * 14);
  } else { player.lean = 0; player.leanOff = 0; player.crouch = false; player.mantle = null; }
  // sword swing: the blow lands part-way through
  if (player.swing > 0) {
    player.swing = Math.max(0, player.swing - dt);
    if (!player.swung && 1 - player.swing / swingOf(player.swingKind).time >= swingOf(player.swingKind).hitAt) { player.swung = true; if (!player.dead) swordBlow(); }
  }
  player.swap = Math.max(0, player.swap - dt);
  player.shieldKick = Math.max(0, player.shieldKick - dt * 4);
  player.reload = Math.max(0, player.reload - dt);
  reloadTick(dt);
  pumpTick(dt);
  rifleTick(dt);
  pistolTick(dt);
  if (player.weapon === 'pistol' && player.pmag <= 0 && player.reload <= 0 && player.pReload <= 0 && (!exped() || player.pack.has('pammo'))) startPistolReload();   // empty: reload by itself
  if (player.weapon === 'rifle' && player.mag <= 0 && player.reload <= 0 && player.magReload <= 0 && (!exped() || player.pack.has('round'))) startMagReload();   // empty: reload by itself
  if (player.weapon === 'pump' && player.pumpN <= 0 && player.reload <= 0 && player.rackT <= 0 && player.rackDue <= 0 && !player.loading && (!exped() || player.pack.has('shell'))) startPumpLoad();   // empty: load by itself
  if (player.weapon === 'gun' && player.shells <= 0 && player.reload <= 0 && (!exped() || player.pack.has('shell'))) startReload();   // both barrels spent: reload by itself
  player.recoil = Math.max(0, player.recoil - dt * 5);
  player.shake = Math.max(0, player.shake - dt);

  perf.lap('player');
  const w = world();
  if (!isGuest()) for (const p of w.players) p.lit = isLit(p);
  floorsTick(dt);
  botsTick(dt);
  perf.lap('bots');
  if (isHost()) { tactics.tick(dt, packCtx(w)); thinkTick(dt); }
  for (const sk of skeletons) {
    const before = Math.floor(sk.phase / Math.PI);
    if (isGuest()) puppetSkeleton(sk, dt, skSnaps.get(sk.id), level);
    else updateSkeleton(sk, dt, w);
    if (Math.floor(sk.phase / Math.PI) !== before && !sk.body.dead) { if (sk.kind === 'brute') sound.stomp(sk); else sound.shuffle(sk); }
  }
  kickTick(dt);
  perf.lap('monsters');
  supplyTick(dt, !!cmd.sprint && Math.hypot(player.vx, player.vz) > P.walk + 0.3);
  shotsTick(dt); ringsTick(dt); fx.tick(dt); lavaTick();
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
  const w = WEAPONS.indexOf(player.weapon), blk = player.blocking ? 1 : player.aiming ? 2 : player.shieldAside ? 3 : 0, cr = player.crouch ? 1 : 0, tc = player.torch ? 1 : 0, ln = +(player.leanOff || 0).toFixed(2);
  const me = [myId, +player.x.toFixed(2), +player.z.toFixed(2), +player.h.toFixed(2), +bodyYaw().toFixed(3), +bodyPitch().toFixed(3), w, blk, cr, tc, ln];   // partners see where the weapon points
  if (isHost()) {
    const pl = allPlayers().map(p => p === player ? [...me.slice(0, 6), Math.round(p.hp), p.dead ? 1 : 0, +(p.revive || 0).toFixed(2), w, blk, cr, tc, ln]
      : [p.id, p.x, p.z, p.h, p.yaw, p.pitch, Math.round(p.hp), p.dead ? 1 : 0, +(p.revive || 0).toFixed(2), p.w || 0, p.blk || 0, p.crouch || 0, p.torch === false ? 0 : 1, p.lean || 0]);
    net.send({ t: 's', sk: skeletons.map(snapSkeleton), pl });
  } else net.send({ t: 'p', p: me });
}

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
  // held items: sway with steps, kick back when firing, hide the bolt while reloading
  const swapDip = player.swap > 0 ? Math.sin(player.swap / 0.3 * Math.PI) * 0.25 : 0;
  held.position.set(sway * 0.6, bob * 0.5 - player.recoil * 0.02 - swapDip, -player.recoil * 0.08);
  // aim: zoom, slow the look, bring the sights to the eye, drop the torch hand a little
  camera.fov = FOV * (1 - (1 - (AIM.zoom[player.weapon] || 1)) * ak);
  input.aimScale = 1 - (1 - AIM.sens) * ak;
  $('crosshair').classList.toggle('aim', ak > 0.5);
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
  gun.rotation.x = -player.recoil * 0.28;
  poseReload();
  poseBowReload(unzoom);
  gun.position.scaleInPlace(unzoom);
  if (flashT > 0 && (flashT -= dt) <= 0) { flash.isVisible = false; pflash.isVisible = false; rflash.isVisible = false; pflash2.isVisible = false; flashLight.setEnabled(false); }
  if (flash.isVisible) flash.rotation.z = Math.random() * 6;
  if (pflash.isVisible) pflash.rotation.z = Math.random() * 6;
  if (rflash.isVisible) rflash.rotation.z = Math.random() * 6;
  if (pflash2.isVisible) pflash2.rotation.z = Math.random() * 6;
  posePump(dt);
  pump.position.scaleInPlace(unzoom);
  poseRifle(dt); poseCasings(dt);
  rifle.position.scaleInPlace(unzoom);
  posePistol(dt);
  pistol.position.scaleInPlace(unzoom);
  held.setEnabled(!player.dead && !view3);
  const swordOut = player.weapon === 'sword';
  const gunOut = player.weapon === 'gun', pumpOut = player.weapon === 'pump', rifleOut = player.weapon === 'rifle', pistolOut = player.weapon === 'pistol';
  const tk = player.torchK = player.torchK + ((player.torch ? 1 : 0) - player.torchK) * Math.min(1, dt * 7);
  const torchUp = !swordOut && tk > 0.03 && !view3;
  const shieldTorch = swordOut && tk > 0.5 && !view3;
  shTorch.setEnabled(shieldTorch);
  const flameHolder = shieldTorch ? shTorch : torchHand;
  if (flameEmitter.parent !== flameHolder) { flameEmitter.parent = flameHolder; flameEmitter.position.y = shieldTorch ? SHIELD_FLAME : HAND_FLAME; }
  bow.setEnabled(player.weapon === 'bow'); gun.setEnabled(gunOut); pump.setEnabled(pumpOut); rifle.setEnabled(rifleOut); pistol.setEnabled(pistolOut); sword.setEnabled(swordOut); shield.setEnabled(swordOut); torchHand.setEnabled(torchUp);
  torchHand.position.set(-0.36 * unzoom, (-0.27 - (1 - tk) * 0.55 - Math.max(reloadDip, pumpDip, rifleDip, pistolDip) * 0.45 - ak * 0.12) * unzoom, 0.62 * unzoom); torchHand.rotation.z = 0.22 + (1 - tk) * 0.5;
  gunHand.setEnabled(gunOut && tk < 0.5 && player.gunReload <= 0);
  pumpHand.setEnabled(pumpOut && !player.loading);
  rifleHand.setEnabled(rifleOut && !(player.magReload > 0 && RIFLE.reload - player.magReload > RR.reach[0] - 0.1 && RIFLE.reload - player.magReload < RR.away[1]));
  swordCuff.setEnabled(swordOut); swordArm.setEnabled(swordOut);
  const flameUp = torchUp || shieldTorch;
  if (flameUp !== handFlameOn) { handFlameOn = flameUp; if (!flameUp) { handFlame.ps.stop(); handFlame.sp.stop(); } else { handFlame.ps.start(); handFlame.sp.start(); } }
  if (swordOut) {
    const s = player.swing > 0 ? 1 - player.swing / swingOf(player.swingKind).time : 0;
    const [, x, y, z, rx, rz] = swingPose(s, player.swingKind === 'stab' ? STAB_KEYS : SWING_KEYS);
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
  const tipLit = player.boltKind === 'fire' && player.weapon === 'bow' && loadedBolt.isVisible && !view3 && !player.dead && player.swap <= 0;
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
  updateMirrors(); hideBehindWalls();
  const mirrored = mirrorInView();
  if (view3 || mirrored) {
    selfAv.root.setEnabled(true);
    selfAv.root.scaling.setAll(BODY);
    selfAv.update({ x: player.x, z: player.z, h: player.h, yaw: bodyYaw(), pitch: bodyPitch(), w: WEAPONS.indexOf(player.weapon),
      blk: player.blocking ? 1 : player.aiming ? 2 : player.shieldAside ? 3 : 0, firedT: player.firedT, crouch: player.crouch ? 1 : 0, torch: player.torch, lean: player.leanOff || 0, swingT: player.swingT, swingKind: player.swingKind, dead: player.dead, speed: Math.hypot(player.vx, player.vz), vx: player.vx, vz: player.vz }, dt, time, true);
    // too close (backed against a wall): step out of the camera's way rather than fill the screen
    if (view3 && camDist < TP.near && !mirrored) selfAv.root.setEnabled(false);
  } else selfAv.root.setEnabled(false);
  if (view3) {
    // your torch lights the world from the flame in your hand; a shot flashes from in front of you
    selfAv.flameAt.computeWorldMatrix(true);
    torchLight.position.copyFrom(selfAv.flameAt.getAbsolutePosition());
    flashLight.position.set(player.x + Math.sin(player.face) * 0.9, player.h + 1.35, player.z + Math.cos(player.face) * 0.9);
  }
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
  const rl = RELOAD[player.weapon], gr = player.weapon === 'gun' && player.gunReload > 0;
  $('reload').classList.toggle('on', gr || (player.reload > 0 && !!rl));
  if (gr) $('reload').firstElementChild.style.width = (1 - player.gunReload / GUN.reload) * 100 + '%';
  if (player.weapon === 'pistol' && player.pReload > 0) { $('reload').classList.add('on'); $('reload').firstElementChild.style.width = (1 - player.pReload / PISTOL.reload) * 100 + '%'; }
  else if (player.weapon === 'rifle' && player.magReload > 0) { $('reload').classList.add('on'); $('reload').firstElementChild.style.width = (1 - player.magReload / RIFLE.reload) * 100 + '%'; }
  else if (player.weapon === 'pump' && player.loading) { $('reload').classList.add('on'); $('reload').firstElementChild.style.width = player.pumpN / PUMP.tube * 100 + '%'; }
  else if (rl) $('reload').firstElementChild.style.width = Math.max(0, 1 - player.reload / rl) * 100 + '%';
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
  const piv = new Vector3(player.x, player.h + (player.dead ? 0.7 : TP.height + (TP.aimHeight - TP.height) * ak - 0.42 * ck) * modelK, player.z);
  const yaw = input.yaw, pitch = input.pitch;
  const f = new Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const r = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const side = (TP.side + (TP.aimSide - TP.side) * ak) * (player.dead ? 0 : 1);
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
  const cap = { bow: BOLT.dmg, sword: SWORD.dmg, stab: STAB.dmg, gun: GUN.dmg, rifle: RIFLE.dmg, pistol: PISTOL.dmg }[w] ?? BOLT.dmg;
  let dmg = 0, zone = 'torso', top = -1;
  const per = {};
  for (const [z, d] of list.slice(0, GUN.pellets)) {
    if (!ZONES[z]) continue;
    const x = Math.min(cap, Math.max(0, +d || 0)) * ZONES[z].mult;
    dmg += x; per[z] = (per[z] || 0) + x;
    if (per[z] > top) { top = per[z]; zone = z; }
  }
  const blk = shieldBlocks(p, att);
  if (blk) dmg = blk.perfect ? 0 : dmg * SHIELD.chip;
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
  flee: (x, z) => fx.flee(x, z),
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
  rp.look = look; rp.avatar?.dispose();
  rp.avatar = createAvatar(scene, M, rp.id, rp.name, $('hud'), { look, ground: groundAt });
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
    if (state !== 'menu') net.sendTo(id, { t: 'start', late: true, mode: modeName(), reveal, score: dm ? scoreList() : null, seed: run.seed, depth: floor.depth, loot: lootWire(), spawned: spawnedWire(), awake: [...awake.keys()], gone: [...goneIds], rush: rushWire(), ff: ffMode, diff });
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
    let tc; [, rp.x, rp.z, rp.h, rp.yaw, rp.pitch, rp.w = 0, rp.blk = 0, rp.crouch = 0, tc = 1, rp.lean = 0] = m.p; rp.torch = tc !== 0;
    if (rp.blk === 1 && wasUp !== 1) rp.blkSince = stats.t;
  }
  else if (m.t === 'look' && rp) { relook(rp, lookOf(m.look)); net.send({ t: 'roster', roster: roster() }); }
  else if (m.t === 'swing') { if (rp) { rp.swingT = time; rp.swingKind = m.k ? 'stab' : 'slash'; sound.swing(); } net.send(m, from); }
  else if (m.t === 'fire') { const loud = m.w === 'gun' || m.w === 'rifle' || m.w === 'pistol'; if (rp) rp.firedT = time; if (loud && rp) rp.litT = stats.t + TORCH.blastShow; wakeNear(m.x, m.z, loud ? 6 : 4); if (m.w === 'gun') sound.boom({ x: m.x, z: m.z }); else if (m.w === 'rifle') sound.rifle({ x: m.x, z: m.z }); else if (m.w === 'pistol') sound.pistol({ x: m.x, z: m.z }); else sound.twang({ x: m.x, z: m.z }); net.send(m, from); }
  else if (m.t === 'blast' && Array.isArray(m.list)) {
    blastHits(from, m.list.slice(0, m.w === 'rifle' || m.w === 'pistol' ? 1 : GUN.pellets).map(h => ({ sk: skeletons.find(k => k.id === h.sk), zone: h.zone, dmg: h.dmg, d: new Vector3(...h.dir), pt: new Vector3(...h.pt) })), m.w);
  }
  else if (m.t === 'phit' && Array.isArray(m.list) && Array.isArray(m.dir)) authPvp(from, m.pid, m.w, m.list, new Vector3(...m.dir));
  else if (m.t === 'hit') {
    const sk = skeletons.find(k => k.id === m.sk);
    authHit(from, sk, m.zone, new Vector3(...m.dir), new Vector3(...m.pt), DMG[m.w] || BOLT.dmg, { w: ['bow', 'fire', 'sword', 'stab'].includes(m.w) ? m.w : 'bow' });
  } else if (m.t === 'bolt') { stickBolt(new Vector3(...m.p), new Vector3(...m.d)); net.send(m, from); }
  else if (m.t === 'fbolt') { launchFire(new Vector3(...m.o), new Vector3(...m.p), m.end); net.send(m, from); }
  else if (m.t === 'take' && rp && exped()) {
    const l = loot.find(q => q.id === m.id);
    if (l && ITEMS[m.item] && Math.hypot(l.x - rp.x, l.z - rp.z) < 4) { const k = lootTake(l, m.item, Math.min(+m.n || 0, 999)); if (k) net.sendTo(from, { t: 'got', item: m.item, n: k }); }
  }
  else if (m.t === 'opened' && exped()) { const l = loot.find(q => q.id === m.id); if (l && !l.opened) { l.opened = true; lootChanged(l); net.send({ t: 'lootset', id: l.id, items: l.items, opened: 1 }); } }
  else if (m.t === 'drop' && rp && exped() && Array.isArray(m.items)) {
    const items = m.items.filter(([k, n]) => ITEMS[k] && n > 0 && n < 10000).map(([k, n]) => [k, Math.floor(n)]);
    if (items.length) lootDrop(+m.x || rp.x, +m.z || rp.z, +m.h || rp.h, items);
  }
  else if (m.t === 'give' && rp && ITEMS[m.item] && m.n > 0) {
    if (m.to === myId) addToPack(m.item, Math.floor(m.n), `${rp.name} gives you`);
    else if (remotes.get(m.to)) net.sendTo(m.to, { t: 'gift', from, item: m.item, n: Math.floor(m.n) });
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
    if (m.depth > 1 || m.loot) { enterFloor(m.depth ?? 1, run.seed, m.loot, Array.isArray(m.gone) ? m.gone : []); run.deepest = Math.max(1, m.depth ?? 1); for (const z of m.awake || []) wakePart(z); }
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
    for (const [id, x, z, h, yaw, pitch, hp, dead, rev, w = 0, blk = 0, crouch = 0, tc = 1, lean = 0] of m.pl) {
      if (id === myId) {
        player.hp = hp; player.revive = rev;
        if (dead && !player.dead) { player.dead = true; goDown(); }
        else if (!dead && player.dead && !stats.over) revivedMe();
        updateHUD();
        continue;
      }
      const rp = remotes.get(id); if (!rp) continue;
      Object.assign(rp, { x, z, h, yaw, pitch, hp, dead: !!dead, revive: rev, w, blk, crouch, torch: tc !== 0, lean });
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
  else if (m.t === 'blastres') { const sk = skeletons.find(x => x.id === m.sk); if (sk) showBlast(m.by, sk, m); }
  else if (m.t === 'fire' && m.id !== myId) { const fp = remotes.get(m.id); if (fp) fp.firedT = time; if (m.w === 'gun') sound.boom({ x: m.x, z: m.z }); else if (m.w === 'rifle') sound.rifle({ x: m.x, z: m.z }); else if (m.w === 'pistol') sound.pistol({ x: m.x, z: m.z }); else sound.twang({ x: m.x, z: m.z }); }
  else if (m.t === 'swing' && m.id !== myId) { const rp = remotes.get(m.id); if (rp) { rp.swingT = time; rp.swingKind = m.k ? 'stab' : 'slash'; sound.swing(); } }
  else if (m.t === 'bolt') stickBolt(new Vector3(...m.p), new Vector3(...m.d));
  else if (m.t === 'fbolt') launchFire(new Vector3(...m.o), new Vector3(...m.p), m.end);
  else if (m.t === 'over') { stats.over = true; if (m.dm) dmOver(m.winner, m.score); else if (m.win) win(); else die(); }
  else if (m.t === 'chat' && typeof m.text === 'string') chatLine(m.id, m.text.slice(0, 140));
  // the expedition
  else if (m.t === 'floor') { run.deepest = Math.max(run.deepest, m.depth); enterFloor(m.depth, run.seed, m.loot); arrived(); }
  else if (m.t === 'lootset') { const l = loot.find(q => q.id === m.id); if (l) { l.items = m.items; l.opened = !!m.opened; lootChanged(l); } }
  else if (m.t === 'pile' && Array.isArray(m.e)) { const old = loot.find(q => q.id === m.e[0]); if (old) { lootModel(old, false); loot.splice(loot.indexOf(old), 1); } addLoot(...m.e); }
  else if (m.t === 'got' && ITEMS[m.item]) addToPack(m.item, m.n);
  else if (m.t === 'gift' && ITEMS[m.item]) addToPack(m.item, m.n, `${nameOf(m.from)} gives you`);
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
  makeAvatar: (id, look) => createAvatar(scene, M, id, 'test', $('hud'), { look, ground: groundAt }),
  aimDir: (x, y, z) => aimDir(x, y, z), get aimPivot() { return aimPivot; },
  setView, get view3() { return view3; },
  get fireBolts() { return fireBolts.map(f => ({ state: f.state, light: +f.light.intensity.toFixed(2), t: +f.t.toFixed(2) })); },
  look(yaw, pitch) { input.yaw = yaw; input.pitch = pitch; render(0); camera.computeWorldMatrix(true); },
  // point the camera at a world position (for tests)
  aimAt(p) { render(0); const e = camera.position; const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z; this.look(Math.atan2(dx, dz), Math.atan2(-dy, Math.hypot(dx, dz))); },
  put(x, z, h = null) { player.x = x; player.z = z; if (h !== null) player.h = h; },
  clear: (x0, z0, x1, z1) => lineOfSight(level, x0, z0, x1, z1), toggleTorch, isLit: p => isLit(p), startReload, setWeapon, startPumpLoad, startMagReload, startPistolReload, get selfAv() { return selfAv; },
  zones(on) { showZones = on; showHitboxes(skeletons, on); },
  automap, toggleMap: v => toggleMap(v), get net() { return net; }, remotes, get myId() { return myId; },
  setWeapon, attack, camera, get stats() { return stats; },
  setQuality, get quality() { return quality; }, sharp,
  bots, setBotWant, say, get brain() { return brain; }, tactics, packCtx: () => packCtx(world()), get dm() { return dm; }, get chatOpen() { return chatOpen; },
  // a blow on you from this one, as if it struck (tests)
  hurt: (dmg, sk = skeletons[0], target = player) => { events.push({ type: 'hurtPlayer', dmg, from: sk, target }); flushEvents(); },
  // the expedition (tests)
  get floor() { return floor; }, get loot() { return loot; }, get run() { return run; }, get built() { return built; },
  land, awake, flowFor, fakeNet(n, id = 0) { net = n; myId = id; }, onGuestMessage, onHostMessage, makeRemote, lootWire, spawnedWire, get gone() { return goneIds; }, enterFloor, goDeeper, tryDescend: () => tryDescend(myId), interact, openBag, closeBag, openCamp, inReach, useItem, eat, bandage,
  takeItem, dropItem, giveItem, enterGame, get campPack() { return campPack; },
  // monsters, blood and the boss rush (tests)
  botShoot, botBlow, canHurt, get ffMode() { return ffMode; }, setFF: m => { ffMode = m; },
  spawnMonster, blood, get rush() { return rush; }, get shots() { return shots; }, startRush: () => { rushWanted = true; startRound(); }, startRound, bossScale,
};

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
