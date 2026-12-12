// Catacombs: first-person crypt crawler test room. Babylon.js renderer, game rules in plain modules.
import {
  Engine, Scene, Color3, Color4, Vector3, Matrix, FreeCamera, HemisphericLight, PointLight, MeshBuilder, StandardMaterial,
  TransformNode, GlowLayer, Ray, ParticleSystem, MirrorTexture, Plane, Quaternion,
} from '../vendor/babylon.js';
import { parseMap, cellCenter, cellOf, flowField, CELL, heightAt, lineOfSight, STEP, waterDepth, isLedge, charAt } from './map.js';
import { buildOutside } from './outside.js';
import { moveBody, settle, blocked } from './physics.js';
import { buildLevel, makeFlame, setFlameQuality } from './level.js';
import { createSkeleton, updateSkeleton, hitSkeleton, killSkeleton, wake, showHitboxes, Debris, sever, snapSkeleton, puppetSkeleton, staggerSkeleton, flinch } from './skeleton.js';
import { ZONES } from './zones.js';
import { makeSprite } from './textures.js';
import { Input, isTouchDevice } from './input.js';
import { Sound } from './audio.js';
import { Automap } from './automap.js';
import { Net } from './net.js';
import { createAvatar, COLORS } from './avatar.js';
import { makeBot, botTick, parseOrder, ACK, BOT_NAMES, ORDERS } from './bots.js';
import { Brain } from './brain.js';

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
const GR = { open: 0.25, eject: 0.3, reach: [0.45, 0.75], seat: [0.75, 1.02], away: [1.02, 1.2], close: [1.2, 1.32] };
const DMG = { bow: BOLT.dmg, sword: SWORD.dmg, stab: STAB.dmg, gun: GUN.dmg };
const WEAPONS = ['bow', 'sword', 'gun'];
const RELOAD = { bow: BOLT.reload };
const LEAN = { dist: 1.0, roll: 0.2 };
// aiming down the sights (hold right click with the crossbow or shotgun): zoom in, steadier look, slower feet,
// a tighter shotgun spread, and the weapon brought up to the eye
// third person: the camera rides behind and over the right shoulder; aiming pulls it in close over the shoulder
const TP = { dist: 3.4, side: 0.5, height: 1.85, aimDist: 1.6, aimSide: 0.72, aimHeight: 1.72, turn: 11, near: 0.55 };
const AIM = { zoom: { bow: 0.62, gun: 0.75 }, sens: 0.55, speed: 0.6, spread: 0.6, free: { x: 0.1, y: 0.06 }, back: 5 };   // free-aim box (radians each way), how fast the gun recentres
const FOV = 1.15;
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
const applyResolution = () => engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, QUALITY[quality].px));   // low: under one pixel per point
applyResolution();
const scene = new Scene(engine);
scene.clearColor = new Color4(0.018, 0.015, 0.012, 1);
scene.fogMode = Scene.FOGMODE_EXP2;
scene.fogDensity = 0.08;
scene.fogColor = new Color3(0.018, 0.015, 0.012);
scene.skipPointerMovePicking = true;
scene.autoClear = true;

const camera = new FreeCamera('cam', new Vector3(0, 2, 0), scene);
camera.inputs.clear();
camera.minZ = 0.03; camera.maxZ = 70; camera.fov = FOV;

const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
hemi.intensity = 0.1; hemi.diffuse = new Color3(0.42, 0.45, 0.6); hemi.groundColor = new Color3(0.12, 0.1, 0.09); hemi.specular = Color3.Black();

const level = parseMap();
const built = buildLevel(scene, level);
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
const ledgeCells = [];
for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) if (isLedge(charAt(level, c, r))) ledgeCells.push(cellCenter(c, r));
const ledgeAt = ledgeCells.reduce((a, p) => ({ x: a.x + p.x / ledgeCells.length, z: a.z + p.z / ledgeCells.length }), { x: 0, z: 0 });
const moonLight = new PointLight('moonlight', new Vector3(ledgeAt.x + 4, heightAt(level, ledgeAt.x, ledgeAt.z) + 8, ledgeAt.z + 5), scene);
moonLight.diffuse = new Color3(0.55, 0.66, 0.95); moonLight.specular = new Color3(0.3, 0.35, 0.5); moonLight.intensity = 2.4; moonLight.range = 17;
built.torches.push({ light: moonLight, pos: moonLight.position, base: 2.4, seed: 0, moon: true });   // lit chunks picked like a wall torch's
// how close to the open ledge you are (0 inside, 1 out on it): the wind, the echo and whether the sky is drawn
const nearLedge = (x, z) => Math.max(0, Math.min(1, 1 - (Math.hypot(x - ledgeAt.x, z - ledgeAt.z) - 6) / 14));

// each wall torch lights only the level chunks near it, so no surface needs more than a handful of lights
for (const t of built.torches) {
  t.light.excludedMeshes = built.meshes.filter(m => {
    const bb = m.getBoundingInfo().boundingBox;
    const cx = Math.max(bb.minimumWorld.x, Math.min(t.pos.x, bb.maximumWorld.x));
    const cz = Math.max(bb.minimumWorld.z, Math.min(t.pos.z, bb.maximumWorld.z));
    return Math.hypot(cx - t.pos.x, cz - t.pos.z) > t.light.range;
  });
}
// moonlight stops at the cave mouth: nothing deeper inside than the passage to the ledge
const ledgeZ0 = Math.min(...ledgeCells.map(p => p.z)) - CELL / 2;
moonLight.excludedMeshes.push(...built.meshes.filter(m => !moonLight.excludedMeshes.includes(m) && m.getBoundingInfo().boundingBox.maximumWorld.z < ledgeZ0 - 4));

// held items render after the world (own depth), so they never poke into walls
const held = new TransformNode('held', scene); held.parent = camera;
const M = built.M;
// held items get their own materials and a small light of their own, so the torch doesn't blow them out
const heldMats = {};
function heldMat(src) {
  if (!heldMats[src.name]) {
    // copy colours and share the texture (cloning a DynamicTexture gives a blank one that never becomes ready)
    const m = new StandardMaterial(src.name + '-held', scene);
    m.diffuseColor = src.diffuseColor.clone(); m.specularColor = src.specularColor.clone();
    m.diffuseTexture = src.diffuseTexture || null;
    m.emissiveColor = src.diffuseColor.scale(0.22);     // faces turned from the hand light still read
    m.fogEnabled = false; m.maxSimultaneousLights = 2; heldMats[src.name] = m;
  }
  return heldMats[src.name];
}
const heldMeshes = [];
function heldMesh(m, mat, parent = held) { m.parent = parent; m.material = heldMat(mat); m.renderingGroupId = 1; m.isPickable = false; heldMeshes.push(m); return m; }
// torch in the left hand
const torchHand = new TransformNode('torchHand', scene); torchHand.parent = held; torchHand.position.set(-0.36, -0.27, 0.62); torchHand.rotation.set(-0.2, 0, 0.22);
heldMesh(MeshBuilder.CreateCylinder('hstick', { height: 0.5, diameterTop: 0.045, diameterBottom: 0.035, tessellation: 8 }, scene), M.wood, torchHand);
const wrap = heldMesh(MeshBuilder.CreateCylinder('hwrap', { height: 0.09, diameter: 0.06, tessellation: 8 }, scene), M.iron, torchHand); wrap.position.y = 0.25;
const flameEmitter = MeshBuilder.CreateBox('flameEm', { size: 0.01 }, scene); flameEmitter.parent = torchHand; flameEmitter.position.y = 0.33; flameEmitter.isVisible = false; flameEmitter.isPickable = false;
const handFlame = makeFlame(scene, flameEmitter, 0.45);
handFlame.ps.renderingGroupId = 1; handFlame.sp.renderingGroupId = 1;
let handFlameOn = true;     // our own flag: a stopped particle system still reports isStarted()
// crossbow in the right hand
// the ranged weapons hang from a pivot at the eye, which turns with free aim so the sights stay lined up
const aimPivot = new TransformNode('aimPivot', scene); aimPivot.parent = held;
const bow = new TransformNode('crossbow', scene); bow.parent = aimPivot; bow.position.set(0.2, -0.24, 0.56); bow.scaling.setAll(0.8);
const wood = M.wood, iron = M.iron;
heldMesh(MeshBuilder.CreateBox('stock', { width: 0.05, height: 0.06, depth: 0.5 }, scene), wood, bow).position.z = -0.02;
heldMesh(MeshBuilder.CreateBox('grip', { width: 0.045, height: 0.13, depth: 0.05 }, scene), wood, bow).position.set(0, -0.08, -0.14);
const limbL = heldMesh(MeshBuilder.CreateBox('limbL', { width: 0.26, height: 0.02, depth: 0.025 }, scene), iron, bow); limbL.position.set(-0.13, 0.01, 0.22); limbL.rotation.y = 0.28;
const limbR = heldMesh(MeshBuilder.CreateBox('limbR', { width: 0.26, height: 0.02, depth: 0.025 }, scene), iron, bow); limbR.position.set(0.13, 0.01, 0.22); limbR.rotation.y = -0.28;
// the string runs from each limb tip back to the catch: a V when drawn, straight across once loosed
const BOW_TIP = { x: 0.13 + 0.13 * Math.cos(0.28), y: 0.01, z: 0.22 + 0.13 * Math.sin(0.28) };
const BOW_NUT = { y: 0.036, drawn: -0.02 };      // the catch the string is pulled back to (on top of the stock)
const strings = [-1, 1].map(sx => { const m = heldMesh(MeshBuilder.CreateBox('string', { width: 0.006, height: 0.006, depth: 1 }, scene), M.bone, bow); m.sx = sx; return m; });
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
const loadedBolt = heldMesh(MeshBuilder.CreateCylinder('lbolt', { height: 0.36, diameter: 0.012, tessellation: 6 }, scene), wood, bow);
loadedBolt.rotation.x = Math.PI / 2; loadedBolt.position.set(0, 0.042, BOW_NUT.drawn + 0.18);
// a fire bolt's head burns while it sits loaded
const fireTipEm = MeshBuilder.CreateBox('fireTipEm', { size: 0.005 }, scene); fireTipEm.parent = loadedBolt; fireTipEm.position.y = 0.15; fireTipEm.isVisible = false; fireTipEm.isPickable = false;
const fireTip = makeFlame(scene, fireTipEm, 0.28); fireTip.ps.stop(); fireTip.sp.stop();
let fireTipOn = false;
const tip = heldMesh(MeshBuilder.CreateCylinder('ltip', { height: 0.05, diameterTop: 0, diameterBottom: 0.025, tessellation: 6 }, scene), iron, loadedBolt); tip.position.y = 0.2;

// sword in the right hand
const steel = new StandardMaterial('steelMat', scene);
steel.diffuseColor = new Color3(0.5, 0.52, 0.55); steel.specularColor = new Color3(0.9, 0.85, 0.75);
const sword = new TransformNode('sword', scene); sword.parent = held; sword.scaling.setAll(0.85);
heldMesh(MeshBuilder.CreateCylinder('sgrip', { height: 0.15, diameter: 0.032, tessellation: 8 }, scene), wood, sword);
heldMesh(MeshBuilder.CreateSphere('spommel', { diameter: 0.05, segments: 6 }, scene), iron, sword).position.y = -0.09;
heldMesh(MeshBuilder.CreateBox('sguard', { width: 0.2, height: 0.03, depth: 0.04 }, scene), iron, sword).position.y = 0.09;
const blade = heldMesh(MeshBuilder.CreateBox('sblade', { width: 0.05, height: 0.62, depth: 0.012 }, scene), steel, sword); blade.position.y = 0.41;
heldMesh(MeshBuilder.CreateCylinder('stip', { height: 0.08, diameterTop: 0, diameterBottom: 0.05, tessellation: 4 }, scene), steel, sword).position.y = 0.76;
heldMesh(MeshBuilder.CreateBox('sfuller', { width: 0.012, height: 0.5, depth: 0.014 }, scene), iron, sword).position.y = 0.38;
// round wooden shield on the left arm
const shield = new TransformNode('shield', scene); shield.parent = held;
const disc = heldMesh(MeshBuilder.CreateCylinder('shdisc', { height: 0.035, diameter: 0.52, tessellation: 20 }, scene), wood, shield); disc.rotation.x = Math.PI / 2;
const rim = heldMesh(MeshBuilder.CreateTorus('shrim', { diameter: 0.52, thickness: 0.03, tessellation: 24 }, scene), iron, shield); rim.rotation.x = Math.PI / 2;
heldMesh(MeshBuilder.CreateSphere('shboss', { diameter: 0.12, segments: 8 }, scene), iron, shield).position.z = 0.03;
for (const a of [0, Math.PI / 2]) { const band = heldMesh(MeshBuilder.CreateBox('shband', { width: 0.5, height: 0.03, depth: 0.04 }, scene), iron, shield); band.rotation.z = a; }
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

// your own hands: a gloved fist on each thing you hold, and a sleeved forearm reaching back out of view
const gloveMat = new StandardMaterial('fpGlove', scene);
gloveMat.diffuseColor = new Color3(0.3, 0.19, 0.1); gloveMat.specularColor = new Color3(0.12, 0.1, 0.08); gloveMat.fogEnabled = false; gloveMat.maxSimultaneousLights = 2; gloveMat.emissiveColor = new Color3(0.07, 0.045, 0.025);   // so the back of a fist isn't a black block
const sleeveMat = new StandardMaterial('fpSleeve', scene);
sleeveMat.diffuseColor = Color3.FromHexString(COLORS[0]).scale(0.3).add(new Color3(0.12, 0.1, 0.08)); sleeveMat.specularColor = Color3.Black(); sleeveMat.fogEnabled = false; sleeveMat.maxSimultaneousLights = 2;
function fpMesh(m, mat, parent) { m.parent = parent; m.material = mat; m.renderingGroupId = 1; m.isPickable = false; heldMeshes.push(m); return m; }
// grip: where the fist closes (parent's local space); dir: the way the forearm runs from the fist, towards the camera
function fpArm(parent, grip, dir, { len = 0.5, fist = [0.08, 0.1, 0.085] } = {}) {
  const d = dir.normalizeToNew();
  const q = new Quaternion(); Quaternion.FromUnitVectorsToRef(Vector3.Up(), d, q);
  fpMesh(MeshBuilder.CreateBox('fpFist', { width: fist[0], height: fist[1], depth: fist[2] }, scene), gloveMat, parent).position.copyFrom(grip);
  const cuff = fpMesh(MeshBuilder.CreateCylinder('fpCuff', { height: 0.11, diameterTop: 0.085, diameterBottom: 0.1, tessellation: 10 }, scene), gloveMat, parent);
  cuff.rotationQuaternion = q.clone(); cuff.position.copyFrom(grip.add(d.scale(0.09)));
  const arm = fpMesh(MeshBuilder.CreateCylinder('fpForearm', { height: len, diameterTop: 0.08, diameterBottom: 0.1, tessellation: 10 }, scene), sleeveMat, parent);
  arm.rotationQuaternion = q.clone(); arm.position.copyFrom(grip.add(d.scale(0.12 + len / 2)));
}
// sword hand: the fist rides on the grip; the forearm runs from it back to a fixed elbow, so it follows every swing
fpMesh(MeshBuilder.CreateBox('fpFist', { width: 0.075, height: 0.11, depth: 0.08 }, scene), gloveMat, sword);
const swordCuff = fpMesh(MeshBuilder.CreateCylinder('fpCuff', { height: 0.11, diameterTop: 0.085, diameterBottom: 0.1, tessellation: 10 }, scene), gloveMat, held);
const swordArm = fpMesh(MeshBuilder.CreateCylinder('fpForearm', { height: 1, diameterTop: 0.08, diameterBottom: 0.1, tessellation: 10 }, scene), sleeveMat, held);
swordCuff.rotationQuaternion = new Quaternion(); swordArm.rotationQuaternion = new Quaternion();
const SWORD_ELBOW = new Vector3(0.36, -0.78, 0.12);
const tmpV = new Vector3();
function poseSwordArm() {
  const grip = sword.position;                         // the grip is the sword's origin
  SWORD_ELBOW.subtractToRef(grip, tmpV);
  const len = tmpV.length(); tmpV.scaleInPlace(1 / len);
  Quaternion.FromUnitVectorsToRef(Vector3.Up(), tmpV, swordArm.rotationQuaternion);
  swordCuff.rotationQuaternion.copyFrom(swordArm.rotationQuaternion);
  swordCuff.position.set(grip.x + tmpV.x * 0.08, grip.y + tmpV.y * 0.08, grip.z + tmpV.z * 0.08);
  const a = 0.12, b = len + 0.15;                      // forearm from just past the cuff to beyond the elbow
  swordArm.scaling.y = b - a;
  swordArm.position.set(grip.x + tmpV.x * (a + b) / 2, grip.y + tmpV.y * (a + b) / 2, grip.z + tmpV.z * (a + b) / 2);
}
fpArm(shield, new Vector3(0.02, -0.02, -0.07), new Vector3(-0.25, -0.35, -0.9), { fist: [0.1, 0.08, 0.06] }); // behind the shield
// the torch gripped with the shield's handle in the same fist, rising past the shield's upper left rim (the flame
// moves over to it while the sword is out)
const shTorch = new TransformNode('shTorch', scene); shTorch.parent = shield; shTorch.position.set(0.05, -0.02, -0.1); shTorch.rotation.set(-0.25, 0, -0.22);
heldMesh(MeshBuilder.CreateCylinder('shstick', { height: 0.52, diameterTop: 0.045, diameterBottom: 0.035, tessellation: 8 }, scene), M.wood, shTorch).position.y = 0.2;
heldMesh(MeshBuilder.CreateCylinder('shwrap', { height: 0.09, diameter: 0.06, tessellation: 8 }, scene), M.iron, shTorch).position.y = 0.45;
fpArm(bow, new Vector3(0, -0.1, -0.14), new Vector3(0.2, -0.45, -0.85));                                // crossbow grip
// crossbow reload (seconds after the shot): the bow turns to show its top, the left hand hooks the string back to
// the catch, fetches a new bolt and lays it in the groove, then goes back to the torch
const XR = { present: [0, 0.3], reach: [0.15, 0.55], draw: [0.55, 1.25], fetch: [1.25, 1.6], lay: [1.6, 2.05], away: [2.05, 2.4], back: [2.15, 2.5] };
const xbHand = new TransformNode('xbHand', scene); xbHand.parent = bow;
fpArm(xbHand, Vector3.Zero(), new Vector3(-0.5, -0.65, -0.35), { fist: [0.075, 0.06, 0.08] });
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
  loadedBolt.isVisible = !on || e >= XR.fetch[1];
  if (on && e >= XR.fetch[1] && e < XR.lay[1] && hand) { loadedBolt.position.copyFrom(hand.add(XB_CARRY)); loadedBolt.rotation.set(Math.PI / 2 - 0.25 * (1 - k(XR.lay)), 0.4 * (1 - k(XR.lay)), 0); }
  else { loadedBolt.position.copyFrom(seat); loadedBolt.rotation.set(Math.PI / 2, 0, 0); }
  // the torch hand drops out of the way meanwhile
  if (on) reloadDip = Math.max(reloadDip, smooth(0, 0.25, e) * (1 - smooth(XR.away[0], XR.back[1], e)));
}
fpArm(torchHand, new Vector3(0, -0.02, 0), new Vector3(-0.2, -0.55, -0.8), { fist: [0.09, 0.11, 0.09] }); // torch hand

// double-barrelled shotgun in the right hand; the left hand joins it on the fore-end once the torch is put away.
// The barrels hang on a hinge at the front of the action, so the gun can break open to reload.
const gun = new TransformNode('shotgun', scene); gun.parent = aimPivot; gun.position.set(0.075, -0.2, 0.47); gun.rotation.y = -0.03; gun.scaling.setAll(0.8);
const gunBarrels = new TransformNode('shotgunBarrels', scene); gunBarrels.parent = gun; gunBarrels.position.set(0, 0.004, 0);
const boreMat = new StandardMaterial('gunBore', scene); boreMat.diffuseColor = new Color3(0.02, 0.02, 0.02); boreMat.specularColor = Color3.Black();
const brass = new StandardMaterial('gunBrass', scene); brass.diffuseColor = new Color3(0.62, 0.48, 0.22); brass.specularColor = new Color3(0.8, 0.65, 0.35); brass.emissiveColor = new Color3(0.12, 0.09, 0.04);
const blued = new StandardMaterial('gunBlued', scene); blued.diffuseColor = new Color3(0.2, 0.22, 0.26); blued.specularColor = new Color3(0.7, 0.72, 0.8); blued.specularPower = 48;
const walnut = new StandardMaterial('gunWalnut', scene); walnut.diffuseColor = new Color3(0.42, 0.22, 0.1); walnut.specularColor = new Color3(0.3, 0.2, 0.12); walnut.specularPower = 24;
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
gbox('grib', 0.012, 0.009, 0.6, steel, 0, 0.05, 0.31, 0, gunBarrels);
gbox('gribLow', 0.01, 0.012, 0.5, blued, 0, 0.012, 0.33, 0, gunBarrels);
gball('gbead', 0.011, brass, 0, 0.058, 0.6, gunBarrels);
gball('gbeadMid', 0.007, brass, 0, 0.056, 0.36, gunBarrels);
const swivel = heldMesh(MeshBuilder.CreateTorus('gswivel', { diameter: 0.022, thickness: 0.004, tessellation: 10 }, scene), steel, gunBarrels);
swivel.position.set(0, 0.0, 0.5); swivel.rotation.z = Math.PI / 2;
gbox('glump', 0.026, 0.022, 0.06, steel, 0, 0.008, 0.035, 0, gunBarrels);           // hinge lump under the chambers
// fore-end: rounded walnut with a steel latch at its tip
const fore = gcyl('gfore', 0.22, 0.07, walnut, 0, 0.002, 0.17, { top: 0.062, par: gunBarrels, t: 16 }); fore.scaling.set(0.95, 1, 0.6);
gbox('gforeTip', 0.03, 0.016, 0.02, steel, 0, -0.008, 0.285, 0, gunBarrels);
// the action: a steel body with a rounded belly, a standing breech with ball fences, engraved brass side plates
gbox('greceiver', 0.064, 0.05, 0.125, steel, 0, 0.03, -0.063);
const belly = gcyl('gbelly', 0.125, 0.064, steel, 0, 0.006, -0.063, { t: 16 }); belly.scaling.set(1, 1, 0.55);
gbox('gbreech', 0.064, 0.05, 0.014, steel, 0, 0.028, -0.12);
for (const sx of [-1, 1]) {
  gball('gfence', 0.024, steel, sx * 0.022, 0.044, -0.118);
  gbox('gplate', 0.004, 0.05, 0.1, brass, sx * 0.0335, 0.022, -0.065);
  gball('gscrew', 0.008, steel, sx * 0.036, 0.03, -0.035);
  const hammer = gbox('ghammer', 0.01, 0.036, 0.016, blued, sx * 0.022, 0.058, -0.13, -0.55);
  gbox('gspur', 0.012, 0.008, 0.022, blued, 0, 0.022, -0.008, 0.5, hammer);             // thumb spur
}
const lever = gbox('glever', 0.013, 0.008, 0.065, blued, 0.01, 0.058, -0.09); lever.rotation.y = 0.3;   // top lever: swings over to open
gbox('gtang', 0.016, 0.006, 0.05, blued, 0, 0.026, -0.15, 0.1);                                    // safety tang
const guard = heldMesh(MeshBuilder.CreateTorus('gguard', { diameter: 0.055, thickness: 0.006, tessellation: 16 }, scene), blued, gun);
guard.position.set(0, -0.032, -0.085); guard.rotation.z = Math.PI / 2; guard.scaling.set(1, 1.25, 1);
gbox('gtrigger', 0.006, 0.026, 0.007, steel, 0, -0.026, -0.075, 0.35);
gbox('gtrigger2', 0.006, 0.024, 0.007, steel, 0, -0.026, -0.093, 0.35);
// stock: a slim wrist with a pistol-grip cap, a raised comb and a butt dropping away into the shoulder
gbox('gwrist', 0.046, 0.058, 0.16, walnut, 0, -0.006, -0.2, 0.16);
gbox('ggrip', 0.044, 0.06, 0.05, walnut, 0, -0.035, -0.2, -0.5);
gbox('ggripCap', 0.044, 0.008, 0.045, blued, 0, -0.064, -0.215, -0.5);
gbox('gcomb', 0.042, 0.026, 0.12, walnut, 0, 0.012, -0.24, 0.06);     // below the rib line, so the eye looks over it
gbox('gbutt', 0.05, 0.1, 0.2, walnut, 0, -0.085, -0.32, 0.55);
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
fpArm(loader, new Vector3(0, -0.04, -0.01), new Vector3(-0.72, -0.62, 0.05), { fist: [0.075, 0.05, 0.06] });   // the forearm runs off to the lower left while the gun is turned
fpArm(gun, new Vector3(0, -0.05, -0.17), new Vector3(0.2, -0.45, -0.85));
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
fpArm(gunHand, new Vector3(-0.01, -0.03, 0.17), new Vector3(-0.45, -0.5, -0.74), { fist: [0.09, 0.075, 0.11] });
gunHand.setEnabled(false);
const flashMat = new StandardMaterial('muzzleFlash', scene);
flashMat.emissiveColor = new Color3(1, 0.75, 0.35); flashMat.disableLighting = true; flashMat.alpha = 0.9; flashMat.fogEnabled = false;
const flash = fpMesh(MeshBuilder.CreateSphere('gflash', { diameter: 0.16, segments: 6 }, scene), flashMat, gunBarrels);
flash.position.set(0, 0.032, 0.7); flash.scaling.set(1, 1, 2.2); flash.isVisible = false;
const flashLight = new PointLight('muzzleLight', new Vector3(0.15, -0.1, 1.0), scene);
flashLight.parent = camera; flashLight.diffuse = new Color3(1, 0.7, 0.35); flashLight.specular = new Color3(0.4, 0.3, 0.15);
flashLight.intensity = 3; flashLight.range = 14; flashLight.setEnabled(false);
let flashT = 0;

torchLight.excludedMeshes = heldMeshes;
for (const t of built.torches) t.light.excludedMeshes.push(...heldMeshes);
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
  const near = 18;
  tex.renderListPredicate = mesh => {
    if (mesh === glass || mesh === dull || mesh.renderingGroupId !== 0 || mesh.name.startsWith('mirror')) return false;
    const bs = mesh.getBoundingInfo().boundingSphere;
    return Vector3.Distance(bs.centerWorld, pos) - bs.radiusWorld < near;
  };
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
  return { pos, normal, glass, dull, tex, on: null };
});
// only a mirror you are near and in front of renders its reflection; the rest show dull glass
function updateMirrors() {
  for (const m of mirrors) {
    const dx = player.x - m.pos.x, dz = player.z - m.pos.z;
    const on = Math.hypot(dx, dz) < 16 && dx * m.normal.x + dz * m.normal.z > 0.15;
    if (on !== m.on) { m.on = on; m.glass.setEnabled(on); m.dull.setEnabled(!on); }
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
const EYES = { m: { stand: 1.791, crouch: 1.335, fwd: 0.139, cfwd: 0.364, lean: [0.28, 0.22] }, f: { stand: 1.719, crouch: 1.266, fwd: 0.13, cfwd: 0.342, lean: [0.28, 0.22] } };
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
  sleeveMat.diffuseColor = Color3.FromHexString(COLORS[myId % COLORS.length]).scale(0.3).add(new Color3(0.12, 0.1, 0.08));
}

// template for bolts that stick in walls
const boltTpl = MeshBuilder.CreateCylinder('bolt', { height: 0.36, diameter: 0.014, tessellation: 5 }, scene);
boltTpl.material = wood; boltTpl.isPickable = false; boltTpl.setEnabled(false);
boltTpl.rotation.x = Math.PI / 2; boltTpl.bakeCurrentTransformIntoVertices();
const stuck = [];

// ------------------------------------------------------------------ flaming bolts
// a fire bolt flies where you can see it, lighting the walls as it passes, and burns where it lands for a while.
// A few are kept ready, each with its own light. An unused one lights nothing at all (it must not take one of the
// few light slots small props have); when one is lit, the meshes near its path put it near the front of their list.
const fireNone = MeshBuilder.CreateBox('fireNone', { size: 0.01 }, scene); fireNone.isVisible = false; fireNone.isPickable = false; fireNone.setEnabled(false);
const FIRE = { speed: 40, burn: 8, burnFlesh: 3.5, fade: 1.5, light: 1.9, range: 9 };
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
      it.light.intensity = FIRE.light * 0.8 * fl * Math.min(1, left / FIRE.fade);
      if (left < 0.6 && it.flame.ps.isStarted()) { it.flame.ps.stop(); it.flame.sp.stop(); }
      if (left <= 0) putOut(it);
    }
  }
}
// where a bolt leaves the crossbow (a little ahead of and below where you look from)
const boltStart = (origin, dir) => origin.add(dir.scale(0.55)).addInPlace(new Vector3(0, -0.12, 0));

// chips of bone and stone
const chipTex = makeSprite(scene, 'chip', [255, 255, 255], 1.2);
function chips(color, count) {
  const ps = new ParticleSystem('chips', 80, scene);
  ps.particleTexture = chipTex; ps.emitter = new Vector3();
  ps.color1 = color; ps.color2 = color.scale(0.8); ps.colorDead = new Color4(0, 0, 0, 0);
  ps.minSize = 0.015; ps.maxSize = 0.045; ps.minLifeTime = 0.3; ps.maxLifeTime = 0.8;
  ps.manualEmitCount = 0; ps.emitRate = 0; ps.gravity = new Vector3(0, -9, 0);
  ps.direction1 = new Vector3(-1, 0.5, -1); ps.direction2 = new Vector3(1, 2, 1); ps.minEmitPower = 1; ps.maxEmitPower = 3;
  ps.start();
  return (pos, n = count) => { ps.emitter = pos.clone(); ps.manualEmitCount = n; };
}
const boneChips = chips(new Color4(0.9, 0.85, 0.72, 1), 18);
const bloodChips = chips(new Color4(0.32, 0.03, 0.02, 1), 22);
const fleshFx = (sk, pt, n) => (sk.kind === 'skeleton' ? boneChips : bloodChips)(pt, sk.kind === 'brute' ? n * 1.5 : n);
const hitSound = (sk, pt, crit) => sk.kind === 'skeleton' ? sound.boneHit(pt, crit) : sound.fleshHit(pt, crit);
const stoneChips = chips(new Color4(0.5, 0.45, 0.4, 1), 10);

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
  applyResolution(); engine.resize();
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
let reveal = true;      // others shown on the map and named through walls (the host's choice, per game)
// co-op: net is null when playing alone. The host simulates; guests follow the host's snapshots.
let net = null, myId = 0;
let myName = localStorage.getItem('cata.name') || '';
let myLook = localStorage.getItem('cata.look') === 'f' ? 'f' : 'm';   // character: 'm' man, 'f' woman
const remotes = new Map();     // id -> remote player { id, name, x, z, h, yaw, pitch, hp, dead, r, solid, avatar }
// bots (see the bots section): the AI commander, how many, how well they play
const brain = new Brain();
let botWant = Math.max(0, Math.min(7, +localStorage.getItem('cata.bots') || 0));
let botSkill = localStorage.getItem('cata.botSkill') || 'normal';
const bots = () => [...remotes.values()].filter(r => r.bot);
const whoName = id => id === myId ? (myName || 'Host') : (remotes.get(id)?.name || 'Partner');
const skSnaps = new Map();     // guest: skeleton id -> latest snapshot from the host
const isHost = () => !net || net.role === 'host';
const isGuest = () => !!net && net.role === 'guest';
const flowCache = new Map();
function flowFor(p) {
  const { c, r } = cellOf(p.x, p.z), k = c + ',' + r;
  if (!flowCache.has(k)) { if (flowCache.size > 40) flowCache.clear(); flowCache.set(k, flowField(level, c, r)); }
  return flowCache.get(k);
}
// co-op: three abreast across the first cells of the tunnel, up to three rows deep (eight players)
const spawnFor = id => { if (dm) return dmSpawns()[(id * 3) % dmSpawns().length]; const c = cellCenter(level.start.c + (id % 3), level.start.r); return { x: c.x, z: c.z + [0, 0.9, -0.9][Math.floor(id / 3) % 3] }; };
// playing with others: partners online, or bots
const party = () => !!net || remotes.size > 0;

function newGame() {
  for (const s of skeletons || []) s.root.dispose();
  for (const it of debris?.items || []) it.node.dispose();
  for (const b of stuck.splice(0)) b.dispose();
  for (const it of fireBolts) putOut(it);
  const s = spawnFor(myId);
  player = { id: myId, x: s.x, z: s.z, h: 0, r: P.radius, solid: true, vx: 0, vz: 0, vy: 0, hp: P.hp, dead: false, bob: 0, stepT: 0, shake: 0, reload: 0, recoil: 0, revive: 0,
    weapon: player?.weapon || 'bow', boltKind: player?.boltKind || 'bolt', swordMode: player?.swordMode || 'slash', swingKind: 'slash', swing: 0, swung: true, swap: 0, blocking: false, blockT: 0, shieldKick: 0, lean: 0, leanOff: 0, yaw: 0, torch: true, torchK: 1, litT: 0, shells: GUN.shells, gunReload: 0, wounds: Object.fromEntries(Object.keys(ZONES).map(k => [k, 0])) };
  woundHp = P.hp; drawMe();
  for (const rp of remotes.values()) {
    const sp = spawnFor(rp.id);
    Object.assign(rp, { x: sp.x, z: sp.z, h: rp.bot ? heightAt(level, sp.x, sp.z) : 0, hp: P.hp, dead: false, revive: 0, blk: 0, torch: true, litT: 0 });
    if (rp.bot) { makeBot(rp, botSkill); rp.yaw = Math.PI / 2; }
    if (rp.avatar) rp.avatar.cur = null;
  }
  bots().forEach((b, i) => { b.bot.slot = i; });
  skSnaps.clear();
  makeSelf();
  input.yaw = Math.PI / 2; input.pitch = 0.05; player.face = input.yaw;
  debris = new Debris(level);
  skeletons = level.skeletons.map((p, i) => {
    const c = cellCenter(p.c, p.r);
    return createSkeleton(scene, M, c.x, c.z, heightAt(level, c.x, c.z), i + 1, glow, p.kind);
  });
  applyModelScale();
  showHitboxes(skeletons, showZones);
  flowCache.clear();
  $('downMsg').hidden = true;
  automap.reset();
  stats = { t: 0, shots: 0, swings: 0, hits: 0, heads: 0, severed: 0, kills: 0, blocks: 0 };
  lastTarget = null;
  $('won').querySelector('h2').textContent = 'The catacombs are quiet'; $('dead').querySelector('h2').textContent = 'You joined the dead';
  if (dm) { dm.score.clear(); dm.winner = null; drawScore(); }
  $('target').hidden = true; $('log').innerHTML = '';
  $('tTorch').classList.remove('down');
  updateHUD(); showWeapon();
}

const allPlayers = () => [player, ...remotes.values()];
const world = () => { const players = allPlayers(); return { level, player, players, flowFor, others: [...players, ...skeletons], events, debris, t: stats.t }; };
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
  if (player.reload > 0 || player.dead) return;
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
      fleshFx(sk, pt, 18); hitSound(sk, pt, zone === 'head'); flinch(sk, zone, dir);
      net.send({ t: 'hit', w: 'bow', sk: sk.id, zone, dir: [dir.x, dir.y, dir.z], pt: [pt.x, pt.y, pt.z] });
    } else authHit(myId, sk, zone, dir, pt, BOLT.dmg);
  } else {
    stickBolt(pt, dir, true);
    if (net) net.send({ t: 'bolt', p: [pt.x, pt.y, pt.z], d: [dir.x, dir.y, dir.z] });
  }
}
// one blast: every pellet takes its own path and hits its own zone
function fireGun() {
  if (player.reload > 0 || player.dead || player.gunReload > 0 || player.swap > 0) return;
  if (player.shells <= 0) { startReload(); return; }
  player.shells--; showShells();
  player.firedT = time;
  player.reload = GUN.between; player.recoil = 1.6; player.shake = Math.max(player.shake, 0.22); stats.shots++;
  player.litT = stats.t + TORCH.blastShow;
  sound.boom();
  flashT = 0.06; flash.isVisible = true; flashLight.setEnabled(true);
  const cdir = aimDir();
  const { origin, dir: fwd } = shotFrom(cdir, GUN.range);
  const pred = shotPred;
  const hits = [], pvp = new Map();
  let chipped = 0;
  for (let i = 0; i < GUN.pellets; i++) {
    const a = Math.random() * Math.PI * 2, r = GUN.spread * (player.aiming ? AIM.spread : 1) * Math.sqrt(Math.random());
    const d = aimDir(Math.cos(a) * r, Math.sin(a) * r, 1).subtract(cdir).addInPlace(fwd).normalize();   // the same spread round the true line
    const pick = scene.pickWithRay(new Ray(origin, d, GUN.range), pred);
    if (!pick?.hit) continue;
    const pt = pick.pickedPoint;
    const fallOf = () => pick.distance <= GUN.full ? 1 : Math.max(0.3, 1 - (pick.distance - GUN.full) / GUN.fade);
    if (pick.pickedMesh.metadata.pick === 'player') {
      const { pid, zone } = pick.pickedMesh.metadata, t = pvp.get(pid) || { list: [], pt, d };
      t.list.push([zone, Math.round(GUN.dmg * fallOf() * 10) / 10]); pvp.set(pid, t);
    } else if (pick.pickedMesh.metadata.pick === 'zone') {
      const { zone, sk } = pick.pickedMesh.metadata;
      const fall = pick.distance <= GUN.full ? 1 : Math.max(0.3, 1 - (pick.distance - GUN.full) / GUN.fade);
      hits.push({ sk, zone, d, pt, dmg: Math.round(GUN.dmg * fall * 10) / 10 });
    } else if (chipped++ < 5) stoneChips(pt, 4);
  }
  if (chipped) sound.stoneHit(origin.add(fwd.scale(4)));
  if (isHost()) wakeNear(player.x, player.z, 6);
  if (net) net.send({ t: 'fire', w: 'gun', id: myId, x: player.x, z: player.z });
  for (const [pid, t] of pvp) pvpHit(pid, 'gun', t.list, t.d, t.pt);
  if (!hits.length) return;
  if (isGuest()) {
    for (const h of hits) { fleshFx(h.sk, h.pt, 8); flinch(h.sk, h.zone, h.d); }
    hitSound(hits[0].sk, hits[0].pt, hits.some(h => h.zone === 'head'));
    net.send({ t: 'blast', list: hits.map(h => ({ sk: h.sk.id, zone: h.zone, dmg: h.dmg, dir: [h.d.x, h.d.y, h.d.z], pt: [h.pt.x, h.pt.y, h.pt.z] })) });
  } else blastHits(myId, hits);
}
// host (or solo): apply a blast's pellets quietly, then report one line per target
function blastHits(by, hits) {
  const per = new Map();
  for (const h of hits) {
    if (!h.sk || h.sk.body.dead) continue;
    const dmg = Math.min(GUN.dmg, Math.max(0, +h.dmg || 0));     // guests can't claim more than a full pellet
    const r = authHit(by, h.sk, h.zone, h.d, h.pt, dmg, { quiet: true });
    if (!r) continue;
    const t = per.get(h.sk) || { n: 0, dmg: 0, killed: false, severed: false, zone: h.zone };
    t.n++; t.dmg += r.dmg; t.killed ||= r.killed; t.severed ||= r.severed; per.set(h.sk, t);
  }
  for (const [sk, t] of per) {
    const sum = { sk: sk.id, n: t.n, dmg: Math.round(t.dmg), killed: t.killed, severed: t.severed, zone: t.zone };
    showBlast(by, sk, sum);
    if (net) net.send({ t: 'blastres', by, ...sum });
  }
}
function showBlast(by, sk, t) {
  const what = `${t.n} pellet${t.n > 1 ? 's' : ''} −${t.dmg}${t.severed ? ' · severed' : ''}${t.killed ? ' · dead' : ''}`;
  if (by === myId) {
    stats.hits++;
    $('popup').innerHTML = `<span class="${t.killed ? 'kill' : t.severed ? 'sev' : ''}">Shotgun · ${what}</span>`;
    $('popup').classList.add('on'); popupT = 0.05;
    const hm = $('hitmark'); hm.classList.add('on'); hm.classList.toggle('kill', t.killed); hitT = 0.08;
    logLine(`${sk.label} ${sk.id} · ${what}`);
    lastTarget = sk; drawTarget(t.zone);
  } else {
    if (lastTarget === sk) drawTarget(t.zone);
    logLine(`${nameOf(by)} · ${sk.label} ${sk.id} · ${what}`, true);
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
        fleshFx(sk, pt, 18); hitSound(sk, pt, zone === 'head'); flinch(sk, zone, fwd);
        net.send({ t: 'hit', w: stab ? 'stab' : 'sword', sk: sk.id, zone, dir: [fwd.x, fwd.y, fwd.z], pt: [pt.x, pt.y, pt.z] });
      } else authHit(myId, sk, zone, fwd, pt, SW.dmg);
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
  if (at(GR.close[1] - 0.02)) { sound.snapShut(); player.shells = GUN.shells; showShells(); }
}
function setWeapon(w) {
  if (player.dead || player.weapon === w) return;
  if (player.gunReload > 0) player.gunReload = 0;      // putting the gun away mid-reload: the shells stay as they were
  player.weapon = w; player.swing = 0; player.swap = 0.3; player.blocking = false;
  sound.draw();
  showWeapon();
}
function showWeapon() {
  for (const el of document.querySelectorAll('#weapon span')) el.classList.toggle('on', el.dataset.w === player.weapon);
  $('tBlock').textContent = player.weapon === 'sword' ? 'BLOCK' : 'AIM';     // hold: shield up, or aim down the sights
  $('tFire').textContent = player.weapon === 'sword' ? 'SWING' : 'FIRE';
  $('tSwap').textContent = { bow: '⇄ 1', sword: '⇄ 2', gun: '⇄ 3' }[player.weapon];
  $('tReload').hidden = player.weapon !== 'gun';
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
function toggleTorch() {
  if (player.dead) return;
  player.torch = !player.torch;
  sound.swing();
  logLine(player.torch ? 'Torch lit' : 'Torch put away — the dead won\'t see you unless you get close', true);
  $('tTorch').classList.toggle('down', !player.torch);
}
function wakeNear(x, z, cells = 4) {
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
  const res = hitSkeleton(sk, zone, dmg, dir, w);
  if (!res) return null;
  showImpact(by, sk, res, dir, pt, w, opts);
  if (net) net.send({ t: 'hitres', by, q: opts.quiet ? 1 : 0, sk: sk.id, res, part: sk.body.parts[zone], hp: sk.body.hp, dir: [dir.x, dir.y, dir.z], pt: [pt.x, pt.y, pt.z] });
  flushEvents();
  return res;
}
function showImpact(by, sk, res, dir, pt, w, opts = {}) {
  const mine = by === myId;
  const zombie = sk.kind !== 'skeleton';
  if (!(isGuest() && mine)) { fleshFx(sk, pt, res.killed ? 40 : 18); hitSound(sk, pt, res.zone === 'head'); if (isGuest() && !res.killed) flinch(sk, res.zone, dir); }
  else if (res.killed) fleshFx(sk, pt, 30);
  if (res.severed) { if (zombie) sound.squelch(pt); else sound.crack(pt); if (isGuest()) sever(sk, res.zone, dir, w); }
  if (res.killed) { killSkeleton(sk, res, dir, w); if (zombie) { sound.squelch(pt); setTimeout(() => sound.thud(sk), 450); } else sound.clatter(pt); }
  if (mine) {
    if (res.zone === 'head') stats.heads++;
    if (res.severed) stats.severed++;
    if (res.killed) stats.kills++;
    if (!opts.quiet) { stats.hits++; showHit(sk, res); }
  } else if (!opts.quiet) {
    if (lastTarget === sk) drawTarget(res.zone);
    logLine(`${nameOf(by)} · ${sk.label} ${sk.id} · ${res.label}${res.severed ? ' · severed' : ''}${res.killed ? ' · dead' : ''}`, true);
    updateHUD();
  }
}
const nameOf = id => id === myId ? (myName || 'You') : (remotes.get(id)?.name || 'Partner');

// ------------------------------------------------------------------ HUD
const hpBar = $('hp').querySelector('span');
function updateHUD() {
  hpBar.style.width = Math.max(0, player.hp) + '%';
  $('left').textContent = skeletons.filter(s => !s.body.dead).length;
}
let popupT = 0, hitT = 0;
function showHit(sk, res) {
  const cls = res.killed ? 'kill' : res.severed ? 'sev' : res.zone === 'head' ? 'crit' : '';
  const what = res.killed ? (res.cause === 'head' ? 'destroyed · kill' : 'kill') : res.severed ? 'severed' : '';
  const mult = ZONES[res.zone].mult;
  $('popup').innerHTML = `<span class="${cls}">${res.label} ×${mult} · −${res.dmg}${what ? ' · ' + what : ''}</span>`;
  $('popup').classList.add('on'); popupT = 0.05;
  const hm = $('hitmark'); hm.classList.add('on'); hm.classList.toggle('kill', res.killed); hitT = 0.08;
  logLine(`${sk.label} ${sk.id} · ${res.label} −${res.dmg}${res.severed ? ' · severed' : ''}${res.killed ? ' · dead' : ''}`);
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
  $('target').hidden = false;
  $('target').querySelector('.tname').textContent = `${sk.label} ${sk.id} — ${sk.body.dead ? 'at rest' : Math.max(0, Math.round(sk.body.hp)) + ' / ' + sk.body.max.body}`;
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
      const blk = shieldBlocks(p, e.from);
      if (blk) {
        // the shield takes it: a little gets through, unless it was timed perfectly (then the attacker reels)
        const dmg = blk.perfect ? 0 : Math.round(e.dmg * (e.from.st.chip ?? SHIELD.chip) * ((p === player ? player.crouch : p.crouch) ? CROUCH.dmg : 1));
        if (blk.perfect) staggerSkeleton(e.from, { x: e.from.x - p.x, z: e.from.z - p.z });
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
      playSkEvent(e.type, e.sk);
      out.push({ k: e.type, sk: e.sk.id });
    }
  }
  events = [];
  if (net && out.length) net.send({ t: 'ev', list: out });
  checkOutcome();
}
function playSkEvent(type, sk) {
  const k = sk.kind;
  if (type === 'wake') k === 'zombie' ? sound.groan(sk) : k === 'goblin' ? sound.cackle(sk) : k === 'brute' ? sound.roar(sk) : sound.rattle(sk);
  else if (type === 'windup') k === 'zombie' ? sound.growl(sk) : k === 'goblin' ? sound.hiss(sk) : k === 'brute' ? sound.grunt(sk) : sound.windup(sk);
  else if (type === 'whiff') sound.whoosh(sk);
}
// ------------------------------------------------------------------ your own wounds
// Where each blow landed, shown on a figure beside Vitality like the enemy's. It is a picture of the damage, not a
// second health pool: Vitality alone decides when you go down. Each part shows how much of its own share is left.
function woundZone(from, blocked) {
  if (blocked) return Math.random() < 0.75 ? 'armL' : 'torso';          // what gets through the shield jars the arm behind it
  const parts = from?.body?.parts;
  const crawler = parts && (parts.legL?.gone || parts.legR?.gone);
  const kind = from?.kind;
  const w = crawler ? { head: 0, torso: 0.15, armL: 0.05, armR: 0.05, legL: 0.375, legR: 0.375 }      // from the floor: the legs
    : kind === 'brute' ? { head: 0.25, torso: 0.45, armL: 0.1, armR: 0.1, legL: 0.05, legR: 0.05 }   // big: high blows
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
  else if (skeletons.length && skeletons.every(s => s.body.dead)) { stats.over = true; if (net) net.send({ t: 'over', win: true }); win(); }
}

// ------------------------------------------------------------------ states
function setState(s) {
  state = s;
  $('pause').hidden = s !== 'paused';
  $('dead').hidden = s !== 'dead';
  $('won').hidden = s !== 'won';
  $('start').hidden = s !== 'menu';
  $('hud').hidden = s === 'menu';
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
      fs?.then?.(() => screen.orientation?.lock?.('landscape')?.catch?.(() => {})).catch(() => {});
    } else {
      const r = canvas.requestPointerLock?.();
      r?.catch?.(() => {});
      pcFullscreen();
    }
  } catch (e) { console.warn(e); }
  canvas.focus();
}
function pause() { if (state === 'playing') setState('paused'); }
function resume() { if (!TOUCH) { input.lock(); pcFullscreen(); } setState('playing'); }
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
function endButtons() {
  for (const id of ['retry', 'again']) $(id).hidden = isGuest();
  for (const el of document.querySelectorAll('.waitHost')) el.hidden = !isGuest();
}
function summary() {
  const tries = stats.shots + stats.swings;
  const acc = tries ? Math.round(stats.hits / tries * 100) : 0;
  const m = Math.floor(stats.t / 60), s = Math.floor(stats.t % 60).toString().padStart(2, '0');
  return dmSummary() + `Time ${m}:${s}<br>Laid to rest ${stats.kills} of ${skeletons.length}<br>Bolts ${stats.shots} · sword blows ${stats.swings} · hits ${stats.hits} (${acc}%)<br>Headshots ${stats.heads} · limbs severed ${stats.severed} · blocks ${stats.blocks}`;
}

input.onLockChange = locked => { if (!locked && state === 'playing' && !TOUCH) pause(); };
input.onKey = code => {
  if (code === 'KeyH') { showZones = !showZones; showHitboxes(skeletons, showZones); $('zonesBox').checked = showZones; }
  if (code === 'Escape' && state === 'paused') resume();
  // with the keyboard locked the browser hands Esc to the page, so pause ourselves
  else if (code === 'Escape' && state === 'playing' && !TOUCH) { document.exitPointerLock?.(); pause(); }
  if ((code === 'Tab' || code === 'KeyM') && state === 'playing') toggleMap();
  if (state === 'playing') {
    if (code === 'Digit1') setWeapon('bow');
    else if (code === 'Digit2') setWeapon('sword');
    else if (code === 'Digit3') setWeapon('gun');
    else if (code === 'Swap') cycleWeapon(1);
    else if (code === 'KeyT' || code === 'Torch') toggleTorch();
    else if (code === 'KeyR' || code === 'Reload') startReload();
    else if (code === 'KeyV' || code === 'View') setView(!view3);
    else if (code === 'KeyB' || code === 'Bolt') { if (player.weapon === 'sword') cycleSword(); else cycleBolt(); }
    else if (code === 'Enter' || code === 'NumpadEnter') openChat();
  }
};
const cycleWeapon = step => setWeapon(WEAPONS[(WEAPONS.indexOf(player.weapon) + step + WEAPONS.length) % WEAPONS.length]);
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
  player.boltKind = player.boltKind === 'fire' ? 'bolt' : 'fire';
  sound.draw?.();
  showWeapon();
  logLine(player.boltKind === 'fire' ? 'Fire bolts' : 'Plain bolts');
}
$('go').onclick = () => { if (net) { net.close(); net = null; clearRemotes(); } myId = 0; readName(); syncBots(); startRound(); };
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
function startRound() {
  setMode(party() ? $('modeSel').value : 'coop');
  reveal = !party() || $('revealBox').checked;
  newGame();
  if (net) net.send({ t: 'start', mode: dm ? dm.rule : 'coop', reveal });
  begin();
}
$('tPause').onclick = () => pause();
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
setView(view3);
$('pcFull').checked = pcFull;
$('pcFull').onchange = e => { pcFull = e.target.checked; localStorage.setItem('cata.pcFull', pcFull ? '1' : '0'); if (!pcFull && document.fullscreenElement) document.exitFullscreen?.(); };
$('zonesBox').onchange = e => { showZones = e.target.checked; showHitboxes(skeletons, showZones); };
canvas.addEventListener('click', () => { if (state === 'playing' && !TOUCH && !input.locked) input.lock(); });
if (TOUCH) {
  input.attachTouch({ stickZone: $('stickZone'), lookZone: $('lookZone'), stickBase: $('stickBase'), stickKnob: $('stickKnob'), fire: $('tFire'), block: $('tBlock'), swap: $('tSwap'), leanL: $('tLeanL'), leanR: $('tLeanR'), crouch: $('tCrouch'), torch: $('tTorch'), reload: $('tReload'), bolt: $('tBolt'), jump: $('tJump'), view: $('tView') });
  const checkRot = () => { $('rotate').hidden = !(innerHeight > innerWidth && state !== 'menu'); };
  addEventListener('resize', checkRot); setInterval(checkRot, 800);
}
addEventListener('resize', () => engine.resize());
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
// in co-op the host keeps the world running while its tab is in the background (browsers slow this to about 1 tick a second)
setInterval(() => { if (document.hidden && net && isHost() && state !== 'menu') { tick(DT * 10 > 0.2 ? 0.2 : DT * 10); } }, 1000);

// ------------------------------------------------------------------ main loop
const DT = 1 / 60;
let acc = 0, time = 0;
function tick(dt) {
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
  if (player.weapon === 'gun' && player.shells <= 0 && player.reload <= 0) startReload();   // both barrels spent: reload by itself
  player.recoil = Math.max(0, player.recoil - dt * 5);
  player.shake = Math.max(0, player.shake - dt);

  const w = world();
  if (!isGuest()) for (const p of w.players) p.lit = isLit(p);
  botsTick(dt);
  for (const sk of skeletons) {
    const before = Math.floor(sk.phase / Math.PI);
    if (isGuest()) puppetSkeleton(sk, dt, skSnaps.get(sk.id), level);
    else updateSkeleton(sk, dt, w);
    if (Math.floor(sk.phase / Math.PI) !== before && !sk.body.dead) { if (sk.kind === 'brute') sound.stomp(sk); else sound.shuffle(sk); }
  }
  if (isHost()) { reviveTick(dt); dmTick(dt); flushEvents(); }
  debris.update(dt);
  fireTick(dt);
  automap.reveal(player.x, player.z);
  netTick();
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
  if (flashT > 0 && (flashT -= dt) <= 0) { flash.isVisible = false; flashLight.setEnabled(false); }
  if (flash.isVisible) flash.rotation.z = Math.random() * 6;
  held.setEnabled(!player.dead && !view3);
  const swordOut = player.weapon === 'sword';
  const gunOut = player.weapon === 'gun';
  const tk = player.torchK = player.torchK + ((player.torch ? 1 : 0) - player.torchK) * Math.min(1, dt * 7);
  const torchUp = !swordOut && tk > 0.03 && !view3;
  const shieldTorch = swordOut && tk > 0.5 && !view3;
  shTorch.setEnabled(shieldTorch);
  const flameHolder = shieldTorch ? shTorch : torchHand;
  if (flameEmitter.parent !== flameHolder) { flameEmitter.parent = flameHolder; flameEmitter.position.y = shieldTorch ? 0.53 : 0.33; }
  bow.setEnabled(player.weapon === 'bow'); gun.setEnabled(gunOut); sword.setEnabled(swordOut); shield.setEnabled(swordOut); torchHand.setEnabled(torchUp);
  torchHand.position.set(-0.36 * unzoom, (-0.27 - (1 - tk) * 0.55 - reloadDip * 0.45 - ak * 0.12) * unzoom, 0.62 * unzoom); torchHand.rotation.z = 0.22 + (1 - tk) * 0.5;
  gunHand.setEnabled(gunOut && tk < 0.5 && player.gunReload <= 0);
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
    rp.avatar.setHittable(!!dm && !rp.dead);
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
  updateMirrors();
  if (view3 || mirrors.some(m => m.on)) {
    selfAv.root.setEnabled(true);
    selfAv.root.scaling.setAll(BODY);
    selfAv.update({ x: player.x, z: player.z, h: player.h, yaw: bodyYaw(), pitch: bodyPitch(), w: WEAPONS.indexOf(player.weapon),
      blk: player.blocking ? 1 : player.aiming ? 2 : player.shieldAside ? 3 : 0, firedT: player.firedT, crouch: player.crouch ? 1 : 0, torch: player.torch, lean: player.leanOff || 0, swingT: player.swingT, swingKind: player.swingKind, dead: player.dead, speed: Math.hypot(player.vx, player.vz) }, dt, time, true);
    // too close (backed against a wall): step out of the camera's way rather than fill the screen
    if (view3 && camDist < TP.near && !mirrors.some(m => m.on)) selfAv.root.setEnabled(false);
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
  sound.setListener(player.x, player.z, input.yaw);
  // the open night beyond the ledge (only drawn when you are near it) and the water's slow ripples
  const outK = nearLedge(player.x, player.z);
  outside.root.setEnabled(outK > 0);
  if (outK > 0) outside.follow(camera.position);
  sound.setPlace(outK, waterDepth(level, player.x, player.z) > 0 || player.h < -3.5 ? 1 : 0);
  if (built.M.water.bumpTexture) { built.M.water.bumpTexture.uOffset += dt * 0.012; built.M.water.bumpTexture.vOffset += dt * 0.007; }
  sound.update(dt);
  // HUD timers
  const rl = RELOAD[player.weapon], gr = player.weapon === 'gun' && player.gunReload > 0;
  $('reload').classList.toggle('on', gr || (player.reload > 0 && !!rl));
  if (gr) $('reload').firstElementChild.style.width = (1 - player.gunReload / GUN.reload) * 100 + '%';
  else if (rl) $('reload').firstElementChild.style.width = Math.max(0, 1 - player.reload / rl) * 100 + '%';
  if (popupT > 0 && (popupT -= dt) <= 0) $('popup').classList.remove('on');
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

let last = performance.now();
engine.runRenderLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const running = net ? (state !== 'menu' && !stats.over) || (state === 'playing') : state === 'playing';
  if (running || (state !== 'menu' && player.dead)) {
    acc += dt;
    while (acc >= DT) { if (running) tick(DT); acc -= DT; }
  }
  render(dt);
  scene.render();
});

newGame();
resyncLights();      // the level was built before the carried torch got its priority
setState('menu');
// ready: wait until every shader has compiled once, then enable the start button
scene.executeWhenReady(() => {
  $('loading').hidden = true;
  $('go').disabled = false; $('go').textContent = 'Play alone';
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
  document.body.classList.toggle('dm', !!dm);
  $('scoreBoard').hidden = !dm;
  drawScore();
}
// spawn points spread over the upper floors, away from the undead's resting places: each next one as far as can be
// from those already picked
let dmSpawnList = null;
function dmSpawns() {
  if (dmSpawnList) return dmSpawnList;
  const cells = [];
  for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) {
    const ch = charAt(level, c, r);
    if ((ch === '.' || ch === 'P') && !level.skeletons.some(k => Math.abs(k.c - c) + Math.abs(k.r - r) < 3)) cells.push({ c, r });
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
  if (!dm || !list.length) return;
  bloodChips(pt, 14); sound.fleshHit(pt, list.some(([z]) => z === 'head'));
  if (isHost()) authPvp(myId, pid, w, list, dir);
  else net.send({ t: 'phit', pid, w, list, dir: [dir.x, dir.y, dir.z] });
}
// host: the damage (zones as for the undead), the shield, a kill
function authPvp(by, pid, w, list, dir) {
  if (!dm || stats.over || by === pid) return;
  const p = pid === myId ? player : remotes.get(pid), att = by === myId ? player : remotes.get(by);
  if (!p || p.dead || !att) return;
  const cap = { bow: BOLT.dmg, sword: SWORD.dmg, stab: STAB.dmg, gun: GUN.dmg }[w] ?? BOLT.dmg;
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
  dmg = Math.round(dmg);
  p.hp -= dmg;
  const down = p.hp <= 0;
  if (down) { p.hp = 0; p.dead = true; p.revive = 0; score(by).k++; }
  const e = { k: 'phurt', id: pid, by, w, zone, dmg, down, blk: blk ? (blk.perfect ? 2 : 1) : 0, score: down ? scoreList() : undefined };
  if (net) net.send({ t: 'ev', list: [e] });
  onPvp(e);
  checkOutcome();
}
// everyone: what a partner's blow did
function onPvp(e) {
  if (!dm) return;
  if (e.score) setScore(e.score);
  const victim = e.id === myId, mine = e.by === myId;
  if (victim) {
    if (isGuest()) { player.hp = Math.max(0, player.hp - e.dmg); if (e.down) player.dead = true; }
    if (e.down) player.killedBy = nameOf(e.by);
    if (e.blk) { woundAt('armL', e.dmg); blockedMe(e.blk === 2, e.dmg); }
    else { woundAt(e.zone, e.dmg); hurtMe(null, e.down); }
  } else if (e.blk) sound.block(e.blk === 2);
  if (mine && !victim) {
    stats.hits++;
    const what = e.blk === 2 ? 'perfect block' : e.blk ? `blocked −${e.dmg}` : `${ZONES[e.zone]?.label || ''} −${e.dmg}`;
    $('popup').innerHTML = `<span class="${e.down ? 'kill' : e.zone === 'head' ? 'crit' : ''}">${escapeHtml(nameOf(e.id))} · ${what}${e.down ? ' · killed' : ''}</span>`;
    $('popup').classList.add('on'); popupT = 0.05;
    const hm = $('hitmark'); hm.classList.add('on'); hm.classList.toggle('kill', e.down); hitT = 0.08;
  }
  if (e.down) logLine(`${nameOf(e.by)} killed ${nameOf(e.id)}`, true);
  drawScore();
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
  const rp = makeRemote(id, name, BOT_NAMES.indexOf(name) % 2 ? 'f' : 'm');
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
$('botSkill').onchange = e => { botSkill = e.target.value; localStorage.setItem('cata.botSkill', botSkill); for (const b of bots()) b.bot.skill = botSkill; };

// what the bots do with their hands (bots.js decides when)
const botCtx = {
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
function pvpFrom(by, pid, w, list, dir, pt) { bloodChips(pt, 14); sound.fleshHit(pt, list.some(([z]) => z === 'head')); authPvp(by, pid, w, list, dir); }
function botShoot(b, d) {
  const dir = new Vector3(d.x, d.y, d.z).normalize(), origin = botEye(b);
  b.firedT = time;
  sound.twang({ x: b.x, z: b.z });
  wakeNear(b.x, b.z);
  if (net) net.send({ t: 'fire', id: b.id, x: b.x, z: b.z });
  const pick = scene.pickWithRay(new Ray(origin, dir, BOLT.range), notMine(b));
  const me = dm && !player.dead ? bodyHit(origin, dir, player, pick?.hit ? pick.distance : BOLT.range) : null;
  if (me) { pvpFrom(b.id, myId, 'bow', [[me.zone, BOLT.dmg]], dir, me.pt); return; }
  if (!pick?.hit) return;
  const pt = pick.pickedPoint, md = pick.pickedMesh.metadata;
  if (md.pick === 'player') { if (dm) pvpFrom(b.id, md.pid, 'bow', [[md.zone, BOLT.dmg]], dir, pt); return; }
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
  if (dm && !player.dead) {
    const d = Math.hypot(player.x - b.x, player.z - b.z);
    let a = Math.atan2(player.x - b.x, player.z - b.z) - b.yaw; while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
    if (d < SW.reach + 0.2 && Math.abs(a) < (stab ? 0.3 : 0.6) && Math.abs(player.h - b.h) < 1.2) {
      pvpFrom(b.id, myId, w, [[Math.random() < 0.2 ? 'head' : 'torso', SW.dmg]], fwd, new Vector3(player.x, player.h + 1.1, player.z));
      return;
    }
  }
  const fan = stab ? [[0, 0], [0, 0.3]] : [[0, 0], [-0.28, 0], [0.28, 0], [0, 0.35], [-0.5, 0.1], [0.5, 0.1]];
  let wall = null;
  for (const [dy, dp] of fan) {
    const d = look(Math.sin(dy), -Math.sin(dp + (b.pitch || 0) * 0.8), Math.cos(dy) * Math.cos(dp));
    const pick = scene.pickWithRay(new Ray(origin, d, SW.reach), notMine(b));
    if (!pick?.hit) continue;
    const md = pick.pickedMesh.metadata, pt = pick.pickedPoint;
    if (md.pick === 'player') { if (dm) { pvpFrom(b.id, md.pid, w, [[md.zone, SW.dmg]], fwd, pt); return; } continue; }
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
  return L.join('\n');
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
  let any = false;
  for (const rp of remotes.values()) if (rp.bot) { botTick(botCtx, rp, dt); any = true; }
  if (any) brain.tick(dt, aiReport, aiOrders);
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
const escapeHtml = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
    if (state !== 'menu') net.sendTo(id, { t: 'start', late: true, mode: dm ? dm.rule : 'coop', reveal, score: dm ? scoreList() : null });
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
  else if (m.t === 'look' && rp) { relook(rp, m.look === 'f' ? 'f' : 'm'); net.send({ t: 'roster', roster: roster() }); }
  else if (m.t === 'swing') { if (rp) { rp.swingT = time; rp.swingKind = m.k ? 'stab' : 'slash'; sound.swing(); } net.send(m, from); }
  else if (m.t === 'fire') { if (rp) rp.firedT = time; if (m.w === 'gun' && rp) rp.litT = stats.t + TORCH.blastShow; wakeNear(m.x, m.z, m.w === 'gun' ? 6 : 4); if (m.w === 'gun') sound.boom({ x: m.x, z: m.z }); else sound.twang({ x: m.x, z: m.z }); net.send(m, from); }
  else if (m.t === 'blast' && Array.isArray(m.list)) {
    blastHits(from, m.list.slice(0, GUN.pellets).map(h => ({ sk: skeletons.find(k => k.id === h.sk), zone: h.zone, dmg: h.dmg, d: new Vector3(...h.dir), pt: new Vector3(...h.pt) })));
  }
  else if (m.t === 'phit' && Array.isArray(m.list) && Array.isArray(m.dir)) authPvp(from, m.pid, m.w, m.list, new Vector3(...m.dir));
  else if (m.t === 'hit') {
    const sk = skeletons.find(k => k.id === m.sk);
    authHit(from, sk, m.zone, new Vector3(...m.dir), new Vector3(...m.pt), DMG[m.w] || BOLT.dmg);
  } else if (m.t === 'bolt') { stickBolt(new Vector3(...m.p), new Vector3(...m.d)); net.send(m, from); }
  else if (m.t === 'fbolt') { launchFire(new Vector3(...m.o), new Vector3(...m.p), m.end); net.send(m, from); }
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
    reveal = m.reveal !== false;
    newGame();
    if (m.score) setScore(m.score);
    if (state === 'menu' || state === 'dead' || state === 'won') {
      setState('menu');
      showLobby(true); $('enterBtn').hidden = false;
      lobbyStatus((m.late ? 'The game is already on. Jump in!' : 'The host started. Jump in!') + (dm ? (dm.rule === 'respawn' ? ` Deathmatch: first to ${DM.toWin} kills.` : ' Deathmatch: last one standing.') : ''));
    } else begin();
  }
  else if (m.t === 's') {
    for (const k of m.sk) {
      skSnaps.set(k[0], k);
      const sk = skeletons.find(x => x.id === k[0]);
      if (sk && k[7] && !sk.body.dead) { sk.body.dead = true; killSkeleton(sk, { cause: 'body' }, new Vector3(0, 0, 0), world()); updateHUD(); }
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
      else if (sk) playSkEvent(e.k, sk);
    }
  }
  else if (m.t === 'hitres') {
    const sk = skeletons.find(x => x.id === m.sk);
    if (!sk || sk.body.dead) return;
    sk.body.parts[m.res.zone] = m.part; sk.body.hp = m.hp;
    if (m.res.killed) sk.body.dead = true;
    showImpact(m.by, sk, m.res, new Vector3(...m.dir), new Vector3(...m.pt), world(), { quiet: !!m.q });
  }
  else if (m.t === 'blastres') { const sk = skeletons.find(x => x.id === m.sk); if (sk) showBlast(m.by, sk, m); }
  else if (m.t === 'fire' && m.id !== myId) { const fp = remotes.get(m.id); if (fp) fp.firedT = time; if (m.w === 'gun') sound.boom({ x: m.x, z: m.z }); else sound.twang({ x: m.x, z: m.z }); }
  else if (m.t === 'swing' && m.id !== myId) { const rp = remotes.get(m.id); if (rp) { rp.swingT = time; rp.swingKind = m.k ? 'stab' : 'slash'; sound.swing(); } }
  else if (m.t === 'bolt') stickBolt(new Vector3(...m.p), new Vector3(...m.d));
  else if (m.t === 'fbolt') launchFire(new Vector3(...m.o), new Vector3(...m.p), m.end);
  else if (m.t === 'over') { stats.over = true; if (m.dm) dmOver(m.winner, m.score); else if (m.win) win(); else die(); }
  else if (m.t === 'chat' && typeof m.text === 'string') chatLine(m.id, m.text.slice(0, 140));
}

$('nameIn').value = myName;
// character choice: remembered on this device, shown to partners in co-op
function setLook(look) {
  myLook = look; localStorage.setItem('cata.look', look);
  $('lookM').classList.toggle('on', look === 'm'); $('lookF').classList.toggle('on', look === 'f');
  $('lookM').setAttribute('aria-pressed', look === 'm'); $('lookF').setAttribute('aria-pressed', look === 'f');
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
$('lookF').onclick = () => setLook('f');
setLook(myLook);
$('hostBtn').onclick = hostGame;
$('joinBtn').onclick = joinGame;
$('codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') joinGame(); });
$('codeIn').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
$('startCoop').onclick = () => { readName(); net.send({ t: 'roster', roster: roster() }); startRound(); };
$('enterBtn').onclick = () => { $('enterBtn').hidden = true; begin(); };
$('leaveBtn').onclick = () => { if (net) net.close(); net = null; myId = 0; clearRemotes(); showLobby(false); syncBots(); newGame(); };

// test / debug hook
window.__cata = {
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
  clear: (x0, z0, x1, z1) => lineOfSight(level, x0, z0, x1, z1), toggleTorch, isLit: p => isLit(p), startReload, get selfAv() { return selfAv; },
  zones(on) { showZones = on; showHitboxes(skeletons, on); },
  automap, toggleMap: v => toggleMap(v), get net() { return net; }, remotes, get myId() { return myId; },
  setWeapon, attack, camera, get stats() { return stats; },
  setQuality, get quality() { return quality; },
  bots, setBotWant, say, get brain() { return brain; }, get dm() { return dm; }, get chatOpen() { return chatOpen; },
  // a blow on you from this one, as if it struck (tests)
  hurt: (dmg, sk = skeletons[0]) => { events.push({ type: 'hurtPlayer', dmg, from: sk, target: player }); flushEvents(); },
};

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
