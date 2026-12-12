// Catacombs: first-person crypt crawler test room. Babylon.js renderer, game rules in plain modules.
import {
  Engine, Scene, Color3, Color4, Vector3, FreeCamera, HemisphericLight, PointLight, MeshBuilder, StandardMaterial,
  TransformNode, GlowLayer, Ray, ParticleSystem,
} from '../vendor/babylon.js';
import { parseMap, cellCenter, cellOf, flowField, CELL } from './map.js';
import { moveBody, settle } from './physics.js';
import { buildLevel, makeFlame } from './level.js';
import { createSkeleton, updateSkeleton, hitSkeleton, killSkeleton, wake, showHitboxes, Debris } from './skeleton.js';
import { ZONES } from './zones.js';
import { makeSprite } from './textures.js';
import { Input, isTouchDevice } from './input.js';
import { Sound } from './audio.js';
import { Automap } from './automap.js';

const TOUCH = isTouchDevice();
document.body.classList.toggle('touch', TOUCH);
const $ = id => document.getElementById(id);

const P = { walk: 3.3, run: 5.6, accel: 14, eye: 1.62, radius: 0.32, hp: 100 };
const BOLT = { dmg: 25, reload: 0.85, range: 45 };

// ------------------------------------------------------------------ engine and scene
const canvas = $('c');
const engine = new Engine(canvas, true, { stencil: false, antialias: true, powerPreference: 'high-performance' }, false);
engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, TOUCH ? 1.5 : 1.25));
const scene = new Scene(engine);
scene.clearColor = new Color4(0.018, 0.015, 0.012, 1);
scene.fogMode = Scene.FOGMODE_EXP2;
scene.fogDensity = 0.08;
scene.fogColor = new Color3(0.018, 0.015, 0.012);
scene.skipPointerMovePicking = true;
scene.autoClear = true;

const camera = new FreeCamera('cam', new Vector3(0, 2, 0), scene);
camera.inputs.clear();
camera.minZ = 0.03; camera.maxZ = 70; camera.fov = 1.15;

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

// each wall torch lights only the level chunks near it, so no surface needs more than a handful of lights
for (const t of built.torches) {
  t.light.excludedMeshes = built.meshes.filter(m => {
    const bb = m.getBoundingInfo().boundingBox;
    const cx = Math.max(bb.minimumWorld.x, Math.min(t.pos.x, bb.maximumWorld.x));
    const cz = Math.max(bb.minimumWorld.z, Math.min(t.pos.z, bb.maximumWorld.z));
    return Math.hypot(cx - t.pos.x, cz - t.pos.z) > t.light.range;
  });
}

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
    m.fogEnabled = false; m.maxSimultaneousLights = 2; heldMats[src.name] = m;
  }
  return heldMats[src.name];
}
const heldMeshes = [];
function heldMesh(m, mat, parent = held) { m.parent = parent; m.material = heldMat(mat); m.renderingGroupId = 1; m.isPickable = false; heldMeshes.push(m); return m; }
// torch in the left hand
const torchHand = new TransformNode('torchHand', scene); torchHand.parent = held; torchHand.position.set(-0.36, -0.36, 0.62); torchHand.rotation.set(-0.2, 0, 0.22);
heldMesh(MeshBuilder.CreateCylinder('hstick', { height: 0.5, diameterTop: 0.045, diameterBottom: 0.035, tessellation: 8 }, scene), M.wood, torchHand);
const wrap = heldMesh(MeshBuilder.CreateCylinder('hwrap', { height: 0.09, diameter: 0.06, tessellation: 8 }, scene), M.iron, torchHand); wrap.position.y = 0.25;
const flameEmitter = MeshBuilder.CreateBox('flameEm', { size: 0.01 }, scene); flameEmitter.parent = torchHand; flameEmitter.position.y = 0.33; flameEmitter.isVisible = false; flameEmitter.isPickable = false;
const handFlame = makeFlame(scene, flameEmitter, 0.45);
handFlame.ps.renderingGroupId = 1; handFlame.sp.renderingGroupId = 1;
// crossbow in the right hand
const bow = new TransformNode('crossbow', scene); bow.parent = held; bow.position.set(0.2, -0.24, 0.56); bow.scaling.setAll(0.8);
const wood = M.wood, iron = M.iron;
heldMesh(MeshBuilder.CreateBox('stock', { width: 0.05, height: 0.06, depth: 0.5 }, scene), wood, bow).position.z = -0.02;
heldMesh(MeshBuilder.CreateBox('grip', { width: 0.045, height: 0.13, depth: 0.05 }, scene), wood, bow).position.set(0, -0.08, -0.14);
const limbL = heldMesh(MeshBuilder.CreateBox('limbL', { width: 0.26, height: 0.02, depth: 0.025 }, scene), iron, bow); limbL.position.set(-0.13, 0.01, 0.22); limbL.rotation.y = 0.28;
const limbR = heldMesh(MeshBuilder.CreateBox('limbR', { width: 0.26, height: 0.02, depth: 0.025 }, scene), iron, bow); limbR.position.set(0.13, 0.01, 0.22); limbR.rotation.y = -0.28;
const string = heldMesh(MeshBuilder.CreateBox('string', { width: 0.5, height: 0.006, depth: 0.006 }, scene), M.bone, bow); string.position.set(0, 0.012, 0.15);
const loadedBolt = heldMesh(MeshBuilder.CreateCylinder('lbolt', { height: 0.36, diameter: 0.012, tessellation: 6 }, scene), wood, bow);
loadedBolt.rotation.x = Math.PI / 2; loadedBolt.position.set(0, 0.04, 0.2);
const tip = heldMesh(MeshBuilder.CreateCylinder('ltip', { height: 0.05, diameterTop: 0, diameterBottom: 0.025, tessellation: 6 }, scene), iron, loadedBolt); tip.position.y = 0.2;

torchLight.excludedMeshes = heldMeshes;
for (const t of built.torches) t.light.excludedMeshes.push(...heldMeshes);
const heldLight = new PointLight('heldLight', new Vector3(-0.15, 0.08, 0.45), scene);
heldLight.parent = camera; heldLight.diffuse = new Color3(1, 0.6, 0.3); heldLight.specular = new Color3(0.5, 0.35, 0.2);
heldLight.intensity = 1.1; heldLight.range = 1.8; heldLight.includedOnlyMeshes = heldMeshes;

// template for bolts that stick in walls
const boltTpl = MeshBuilder.CreateCylinder('bolt', { height: 0.36, diameter: 0.014, tessellation: 5 }, scene);
boltTpl.material = wood; boltTpl.isPickable = false; boltTpl.setEnabled(false);
boltTpl.rotation.x = Math.PI / 2; boltTpl.bakeCurrentTransformIntoVertices();
const stuck = [];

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
const stoneChips = chips(new Color4(0.5, 0.45, 0.4, 1), 10);

// floating dust in the torchlight
const dust = new ParticleSystem('dust', 160, scene);
dust.particleTexture = makeSprite(scene, 'dustSprite', [255, 230, 200], 2);
dust.emitter = camera.position; dust.isLocal = false;
dust.minEmitBox = new Vector3(-4, -1.5, -4); dust.maxEmitBox = new Vector3(4, 1.5, 4);
dust.color1 = new Color4(1, 0.85, 0.6, 0.18); dust.color2 = new Color4(1, 0.75, 0.5, 0.1); dust.colorDead = new Color4(0, 0, 0, 0);
dust.minSize = 0.008; dust.maxSize = 0.02; dust.minLifeTime = 4; dust.maxLifeTime = 8; dust.emitRate = 22;
dust.gravity = new Vector3(0, -0.01, 0); dust.direction1 = new Vector3(-0.05, -0.02, -0.05); dust.direction2 = new Vector3(0.05, 0.03, 0.05);
dust.minEmitPower = 0.1; dust.maxEmitPower = 0.3;
dust.start();

// ------------------------------------------------------------------ game state
const sound = new Sound();
const automap = new Automap($('automap'), level);
const input = new Input(canvas);
let state = 'menu';
let player, skeletons, debris, flow, flowCell, stats, lastTarget = null, showZones = false;

function newGame() {
  for (const s of skeletons || []) s.root.dispose();
  for (const it of debris?.items || []) it.node.dispose();
  for (const b of stuck.splice(0)) b.dispose();
  const s = cellCenter(level.start.c, level.start.r);
  player = { x: s.x, z: s.z, h: 0, r: P.radius, vx: 0, vz: 0, vy: 0, hp: P.hp, dead: false, bob: 0, stepT: 0, shake: 0, reload: 0, recoil: 0 };
  input.yaw = Math.PI / 2; input.pitch = 0.05;
  debris = new Debris(level);
  skeletons = level.skeletons.map((p, i) => {
    const c = cellCenter(p.c, p.r);
    return createSkeleton(scene, M, c.x, c.z, level.grid[p.r][p.c] === 's' ? -1.6 : 0, i + 1, glow);
  });
  showHitboxes(skeletons, showZones);
  flowCell = null;
  automap.reset();
  stats = { t: 0, shots: 0, hits: 0, heads: 0, severed: 0, kills: 0 };
  lastTarget = null;
  $('target').hidden = true; $('log').innerHTML = '';
  updateHUD();
}

const world = () => ({ level, player, flow, others: [player, ...skeletons], events, debris, t: stats.t });
let events = [];

// ------------------------------------------------------------------ shooting
function fire() {
  if (player.reload > 0 || player.dead) return;
  player.reload = BOLT.reload; player.recoil = 1; stats.shots++;
  sound.twang();
  const origin = camera.globalPosition.clone();
  const dir = camera.getDirection(new Vector3(0, 0, 1)).normalize();
  const ray = new Ray(origin, dir, BOLT.range);
  const pick = scene.pickWithRay(ray, m => !!m.metadata && (m.metadata.pick === 'world' || m.metadata.pick === 'zone') && m.isEnabled());
  // the noise wakes anything nearby
  const pc = cellOf(player.x, player.z);
  for (const sk of skeletons) {
    const sc = cellOf(sk.x, sk.z);
    if (Math.abs(sc.c - pc.c) + Math.abs(sc.r - pc.r) <= 4) wake(sk, wctx());
  }
  if (!pick?.hit) return;
  const pt = pick.pickedPoint;
  if (pick.pickedMesh.metadata.pick === 'zone') {
    const { zone, sk } = pick.pickedMesh.metadata;
    const w = wctx();
    const res = hitSkeleton(sk, zone, BOLT.dmg, dir, w);
    if (!res) return;
    stats.hits++;
    if (zone === 'head') stats.heads++;
    if (res.severed) stats.severed++;
    boneChips(pt, res.killed ? 40 : 18);
    sound.boneHit(pt, zone === 'head');
    if (res.severed) sound.crack(pt);
    if (res.killed) { killSkeleton(sk, res, dir, w); stats.kills++; sound.clatter(pt); }
    showHit(sk, res);
    flushEvents(w);
  } else {
    stoneChips(pt);
    sound.stoneHit(pt);
    const b = boltTpl.clone('stuck'); b.setEnabled(true);
    b.position = pt.subtract(dir.scale(0.12));
    b.lookAt(pt.add(dir));
    b.freezeWorldMatrix();
    stuck.push(b);
    if (stuck.length > 40) stuck.shift().dispose();
  }
}
const wctx = () => { const w = world(); return w; };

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
  // log
  const li = document.createElement('li');
  li.textContent = `Skeleton ${sk.id} · ${res.label} −${res.dmg}${res.severed ? ' · severed' : ''}${res.killed ? ' · dead' : ''}`;
  const log = $('log'); log.prepend(li);
  [...log.children].forEach((x, i) => { x.classList.toggle('old', i > 0); if (i > 4) x.remove(); });
  lastTarget = sk;
  drawTarget(res.zone);
  updateHUD();
}
function drawTarget(flashZone) {
  const sk = lastTarget; if (!sk) return;
  $('target').hidden = false;
  $('target').querySelector('.tname').textContent = `Skeleton ${sk.id} — ${sk.body.dead ? 'at rest' : Math.max(0, Math.round(sk.body.hp)) + ' / 100'}`;
  const list = [];
  for (const [k, z] of Object.entries(ZONES)) {
    const p = sk.body.parts[k], el = $('z-' + k);
    const f = Math.max(0, p.hp / z.hp);
    el.classList.toggle('gone', p.gone);
    el.style.fill = p.gone ? '' : `hsl(${Math.round(f * 110)}, 55%, ${38 + f * 10}%)`;
    if (k === flashZone) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 120); }
    list.push(`<li><b>${z.label}</b> ${p.gone ? '—' : Math.max(0, Math.round(p.hp)) + '/' + z.hp}</li>`);
  }
  $('zlist').innerHTML = list.join('');
}

function flushEvents(w = null) {
  for (const e of events) {
    if (e.type === 'hurtPlayer') {
      if (player.dead) continue;
      player.hp -= e.dmg; player.shake = 0.35;
      sound.hurt(); sound.boneHit(e.from, false);
      const v = $('vignette'); v.classList.remove('hurt'); void v.offsetWidth; v.classList.add('hurt');
      if (player.hp <= 0) die();
      updateHUD();
    } else if (e.type === 'wake') sound.rattle(e.sk);
    else if (e.type === 'windup') sound.windup(e.sk);
    else if (e.type === 'whiff') sound.whoosh(e.sk);
  }
  events = [];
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
    }
  } catch (e) { console.warn(e); }
  canvas.focus();
}
function pause() { if (state === 'playing') setState('paused'); }
function resume() { if (!TOUCH) input.lock(); setState('playing'); }
function die() {
  player.dead = true; sound.death();
  setTimeout(() => {
    document.exitPointerLock?.();
    $('dead').querySelector('.stats').innerHTML = summary();
    setState('dead');
  }, 1400);
}
function win() {
  sound.win();
  setTimeout(() => {
    document.exitPointerLock?.();
    $('won').querySelector('.stats').innerHTML = summary();
    setState('won');
  }, 1200);
}
function summary() {
  const acc = stats.shots ? Math.round(stats.hits / stats.shots * 100) : 0;
  const m = Math.floor(stats.t / 60), s = Math.floor(stats.t % 60).toString().padStart(2, '0');
  return `Time ${m}:${s}<br>Laid to rest ${stats.kills} of ${skeletons.length}<br>Bolts ${stats.shots} · hits ${stats.hits} (${acc}%)<br>Headshots ${stats.heads} · limbs severed ${stats.severed}`;
}

input.onLockChange = locked => { if (!locked && state === 'playing' && !TOUCH) pause(); };
input.onKey = code => {
  if (code === 'KeyH') { showZones = !showZones; showHitboxes(skeletons, showZones); $('zonesBox').checked = showZones; }
  if (code === 'Escape' && state === 'paused') resume();
  if ((code === 'Tab' || code === 'KeyM') && state === 'playing') toggleMap();
};
$('go').onclick = begin;
$('resume').onclick = resume;
$('restart1').onclick = () => { newGame(); resume(); };
$('retry').onclick = () => { newGame(); begin(); };
$('again').onclick = () => { newGame(); begin(); };
$('tPause').onclick = () => pause();
function toggleMap(v) { automap.toggle(v); $('tMap').classList.toggle('active', automap.on); }
$('tMap').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); toggleMap(); });
$('mapRot').checked = automap.rotate;
$('mapRot').onchange = e => automap.setRotate(e.target.checked);
$('sens').oninput = e => { const v = +e.target.value; input.setSens(0.0022 * v); input.setTouchSens(0.006 * v); };
$('sens').value = (input.sens / 0.0022).toFixed(2);
$('zonesBox').onchange = e => { showZones = e.target.checked; showHitboxes(skeletons, showZones); };
canvas.addEventListener('click', () => { if (state === 'playing' && !TOUCH && !input.locked) input.lock(); });
if (TOUCH) {
  input.attachTouch({ stickZone: $('stickZone'), lookZone: $('lookZone'), stickBase: $('stickBase'), stickKnob: $('stickKnob'), fire: $('tFire') });
  const checkRot = () => { $('rotate').hidden = !(innerHeight > innerWidth && state !== 'menu'); };
  addEventListener('resize', checkRot); setInterval(checkRot, 800);
}
addEventListener('resize', () => engine.resize());
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// ------------------------------------------------------------------ main loop
const DT = 1 / 60;
let acc = 0, time = 0;
function tick(dt) {
  stats.t += dt;
  const cmd = input.command();
  // movement
  if (!player.dead) {
    const yaw = cmd.yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let mx = fx * cmd.forward + rx * cmd.strafe, mz = fz * cmd.forward + rz * cmd.strafe;
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const speed = cmd.sprint && cmd.forward > 0 ? P.run : P.walk;
    const k = Math.min(1, P.accel * dt);
    player.vx += (mx * speed - player.vx) * k; player.vz += (mz * speed - player.vz) * k;
    moveBody(level, player, player.vx * dt, player.vz * dt, skeletons);
    const impact = settle(level, player, dt);
    if (impact > 4) { sound.land(); player.shake = 0.2; }
    const sp = Math.hypot(player.vx, player.vz);
    if (player.grounded && sp > 0.5) {
      player.bob += dt * sp * 2.3;
      player.stepT += dt * sp;
      if (player.stepT > 1.55) { player.stepT = 0; sound.step(sp > 4.5, false); }
    }
    if (cmd.firePressed || (cmd.fire && player.reload <= 0 && TOUCH && false)) fire();
  }
  player.reload = Math.max(0, player.reload - dt);
  player.recoil = Math.max(0, player.recoil - dt * 5);
  player.shake = Math.max(0, player.shake - dt);

  // skeletons follow a distance field towards the player, rebuilt whenever the player changes cell
  const pc = cellOf(player.x, player.z);
  if (!flowCell || flowCell.c !== pc.c || flowCell.r !== pc.r) { flow = flowField(level, pc.c, pc.r); flowCell = pc; }
  const w = world();
  for (const sk of skeletons) {
    const before = Math.floor(sk.phase / Math.PI);
    updateSkeleton(sk, dt, w);
    if (Math.floor(sk.phase / Math.PI) !== before && !sk.body.dead) sound.shuffle(sk);
  }
  flushEvents();
  debris.update(dt);
  automap.reveal(player.x, player.z);
  if (!player.dead && skeletons.length && skeletons.every(s => s.body.dead) && state === 'playing' && !stats.won) { stats.won = true; win(); }
}

function render(dt, cmd) {
  time += dt;
  const bob = Math.sin(player.bob) * 0.035, sway = Math.cos(player.bob * 0.5) * 0.02;
  const shake = player.shake > 0 ? (Math.random() - 0.5) * player.shake * 0.12 : 0;
  const eyeH = player.dead ? player.h + 0.35 : player.h + P.eye + bob;
  camera.position.set(player.x, eyeH, player.z);
  camera.rotation.set(input.pitch + shake, input.yaw + shake * 0.5, player.dead ? 0.6 : sway * 0.3);
  // held items: sway with steps, kick back when firing, hide the bolt while reloading
  held.position.set(sway * 0.6, bob * 0.5 - player.recoil * 0.02, -player.recoil * 0.08);
  bow.rotation.x = -player.recoil * 0.25;
  loadedBolt.isVisible = player.reload <= 0.15;
  string.position.z = player.reload > 0.15 ? 0.15 : -0.05;
  // flicker
  const fl = (s) => 0.82 + 0.1 * Math.sin(time * 11 + s) + 0.06 * Math.sin(time * 23.7 + s * 2.1) + 0.04 * Math.sin(time * 41 + s);
  torchLight.intensity = 1.1 * fl(0.3); heldLight.intensity = 1.1 * fl(0.3);
  for (const t of built.torches) t.light.intensity = t.base * fl(t.seed);
  automap.draw(player, input.yaw, skeletons, built.torches);
  sound.setListener(player.x, player.z, input.yaw);
  sound.update(dt);
  // HUD timers
  $('reload').classList.toggle('on', player.reload > 0);
  $('reload').firstElementChild.style.width = (1 - player.reload / BOLT.reload) * 100 + '%';
  if (popupT > 0 && (popupT -= dt) <= 0) $('popup').classList.remove('on');
  if (hitT > 0 && (hitT -= dt) <= 0) $('hitmark').classList.remove('on');
}

let last = performance.now();
engine.runRenderLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (state === 'playing' || (state !== 'menu' && player.dead)) {
    acc += dt;
    while (acc >= DT) { if (state === 'playing') tick(DT); acc -= DT; }
  }
  render(dt);
  scene.render();
});

newGame();
setState('menu');
// ready: wait until every shader has compiled once, then enable the start button
scene.executeWhenReady(() => {
  $('loading').hidden = true;
  $('go').disabled = false; $('go').textContent = 'Descend';
});

// test / debug hook
window.__cata = {
  scene, engine, get player() { return player; }, get skeletons() { return skeletons; }, get state() { return state; }, level, input,
  begin, fire, tick: (n = 1) => { for (let i = 0; i < n; i++) tick(DT); }, setState, newGame, wake: sk => wake(sk, world()),
  look(yaw, pitch) { input.yaw = yaw; input.pitch = pitch; render(0); camera.computeWorldMatrix(true); },
  // point the camera at a world position (for tests)
  aimAt(p) { render(0); const e = camera.position; const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z; this.look(Math.atan2(dx, dz), Math.atan2(-dy, Math.hypot(dx, dz))); },
  put(x, z, h = null) { player.x = x; player.z = z; if (h !== null) player.h = h; },
  zones(on) { showZones = on; showHitboxes(skeletons, on); },
  automap, toggleMap: v => toggleMap(v),
};

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
