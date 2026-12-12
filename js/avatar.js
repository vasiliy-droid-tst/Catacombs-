// A player as others see them (and as you see yourself in a mirror): a hooded adventurer, man or woman, with jointed
// arms and legs, a cloak in the player's colour, a torch and crossbow or a sword and shield, and a name tag.
// The weapon not in hand is carried: the sword sheathed at the hip, the crossbow slung on the back.
import { MeshBuilder, TransformNode, StandardMaterial, Color3, Vector3, PointLight } from '../vendor/babylon.js';
import { makeFlame } from './level.js';

export const COLORS = ['#3fb6a8', '#e6a03c', '#9a7ff0', '#e0607a'];

const V = (x, y, z) => new Vector3(x, y, z);
let shared = null;
function sharedMats(scene) {
  if (shared) return shared;
  const mk = (n, c, sp = 0.04) => { const m = new StandardMaterial(n, scene); m.diffuseColor = c; m.specularColor = new Color3(sp, sp, sp); m.maxSimultaneousLights = 10; return m; };
  shared = {
    skin: mk('avSkin', new Color3(0.78, 0.6, 0.47), 0.08),
    leather: mk('avLeather', new Color3(0.32, 0.2, 0.11), 0.12),
    dleather: mk('avLeatherD', new Color3(0.17, 0.11, 0.07), 0.1),
    linen: mk('avLinen', new Color3(0.55, 0.5, 0.42)),
    hair: mk('avHair', new Color3(0.2, 0.13, 0.08)),
    brass: mk('avBrass', new Color3(0.6, 0.45, 0.2), 0.5),
    steel: mk('avSteel', new Color3(0.5, 0.52, 0.55), 0.8),
    eye: mk('avEye', new Color3(0.05, 0.04, 0.03), 0.3),
    auburn: mk('avAuburn', new Color3(0.42, 0.17, 0.08), 0.15),
    lips: mk('avLips', new Color3(0.62, 0.3, 0.27), 0.1),
  };
  return shared;
}

export function createAvatar(scene, M, id, name, hud, { self = false, look = 'm' } = {}) {
  const S = sharedMats(scene);
  const F = look === 'f';   // woman: slimmer build, long braided hair, a belted tunic-dress
  const col = Color3.FromHexString(COLORS[id % COLORS.length]);
  const cloth = new StandardMaterial('cloak' + id + (self ? 's' : ''), scene);
  cloth.diffuseColor = col.scale(0.55); cloth.specularColor = new Color3(0.04, 0.04, 0.04); cloth.maxSimultaneousLights = 10;
  const tunic = new StandardMaterial('tunic' + id + (self ? 's' : ''), scene);
  tunic.diffuseColor = col.scale(0.3).add(new Color3(0.12, 0.1, 0.08)); tunic.specularColor = Color3.Black(); tunic.maxSimultaneousLights = 10;

  const root = new TransformNode('avatar' + id, scene);
  const body = new TransformNode('abody', scene); body.parent = root;
  if (F) body.scaling.set(0.94, 0.96, 0.94);
  const meshes = [];
  const mk = (m, mat, parent, pos, rot) => {
    m.parent = parent; m.material = mat; m.isPickable = false;
    if (pos) m.position.copyFrom(pos); if (rot) m.rotation.copyFrom(rot);
    meshes.push(m); return m;
  };
  const node = (n, parent, pos) => { const t = new TransformNode(n, scene); t.parent = parent; if (pos) t.position.copyFrom(pos); return t; };
  const cyl = (n, h, top, bot, tess = 10) => MeshBuilder.CreateCylinder(n, { height: h, diameterTop: top, diameterBottom: bot, tessellation: tess }, scene);
  const box = (n, w, h, d) => MeshBuilder.CreateBox(n, { width: w, height: h, depth: d }, scene);
  const ball = (n, d, seg = 10) => MeshBuilder.CreateSphere(n, { diameter: d, segments: seg }, scene);

  // ---- hips and legs
  const hips = node('ahips', body, V(0, 0.93, 0));
  mk(cyl('apelvis', 0.2, 0.34, F ? 0.4 : 0.36), tunic, hips, V(0, 0, 0)).scaling.z = 0.7;
  if (F) mk(cyl('askirt', 0.36, 0.38, 0.52, 14), tunic, hips, V(0, -0.2, 0)).scaling.z = 0.78;   // tunic-dress to the knee
  mk(MeshBuilder.CreateTorus('abelt', { diameter: 0.35, thickness: 0.045, tessellation: 16 }, scene), S.leather, hips, V(0, 0.08, 0)).scaling.z = 0.72;
  mk(box('abuckle', 0.06, 0.05, 0.02), S.brass, hips, V(0, 0.08, 0.13));
  mk(box('apouch', 0.1, 0.11, 0.06), S.dleather, hips, V(0.15, -0.02, 0.07)).rotation.y = -0.5;
  const legs = {};
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const hip = node('ahip' + side, hips, V(sx * 0.095, -0.06, 0));
    mk(cyl('athigh', 0.44, 0.13, 0.1), S.dleather, hip, V(0, -0.21, 0));
    const knee = node('aknee' + side, hip, V(0, -0.43, 0));
    mk(cyl('ashin', 0.4, 0.095, 0.08), S.dleather, knee, V(0, -0.19, 0));
    mk(cyl('aboot', 0.2, 0.11, 0.115), S.leather, knee, V(0, -0.32, 0));
    mk(MeshBuilder.CreateTorus('acuff', { diameter: 0.11, thickness: 0.03, tessellation: 12 }, scene), S.leather, knee, V(0, -0.22, 0));
    mk(box('afoot', 0.1, 0.07, 0.22), S.leather, knee, V(0, -0.43, 0.05));
    legs[side] = { hip, knee };
  }

  // ---- torso: tunic, leather jerkin, mantle and a cloak down the back
  const torso = node('atorso', hips, V(0, 0.08, 0));
  mk(cyl('atunic', 0.52, F ? 0.36 : 0.42, F ? 0.3 : 0.36), tunic, torso, V(0, 0.26, 0)).scaling.z = 0.68;
  mk(cyl('ajerkin', 0.4, F ? 0.37 : 0.43, F ? 0.31 : 0.39), S.leather, torso, V(0, 0.3, -0.005)).scaling.z = 0.7;
  if (F) mk(MeshBuilder.CreateTorus('asash', { diameter: 0.32, thickness: 0.035, tessellation: 16 }, scene), S.dleather, torso, V(0, 0.12, 0)).scaling.z = 0.72;
  mk(box('alacing', 0.04, 0.3, 0.02), S.dleather, torso, V(0, 0.3, 0.145));
  mk(box('astrap', 0.05, 0.62, 0.03), S.dleather, torso, V(0, 0.3, 0.15), V(0, 0, 0.62));
  const mantle = mk(cyl('amantle', 0.14, 0.3, F ? 0.46 : 0.52), cloth, torso, V(0, 0.55, 0)); mantle.scaling.z = 0.75;
  const cape = node('acape', torso, V(0, 0.58, -0.15));
  mk(box('acloak', 0.48, 1.05, 0.03), cloth, cape, V(0, -0.52, -0.02));
  mk(box('ahem', 0.5, 0.06, 0.035), S.dleather, cape, V(0, -1.04, -0.02));
  // quiver of bolts on the back
  const quiver = node('aquiver', torso, V(0.12, 0.32, -0.2)); quiver.rotation.z = -0.35;
  mk(cyl('aquivc', 0.42, 0.09, 0.08), S.leather, quiver);
  for (let i = 0; i < 4; i++) mk(box('afletch', 0.02, 0.07, 0.015), S.linen, quiver, V(-0.02 + (i % 2) * 0.035, 0.24, -0.015 + (i >> 1) * 0.03));

  // ---- head: face, hair, hood
  const neck = node('aneck', torso, V(0, 0.62, 0.01));
  mk(cyl('aneckm', 0.1, 0.09, 0.1), S.skin, neck, V(0, 0.03, 0));
  const head = node('ahead', neck, V(0, 0.14, 0));
  const face = mk(ball('aface', 0.22, 12), S.skin, head, V(0, 0, 0.01)); face.scaling.set(F ? 0.86 : 0.92, 1.05, F ? 0.96 : 1);
  mk(box('anose', F ? 0.024 : 0.03, F ? 0.04 : 0.05, F ? 0.032 : 0.04), S.skin, head, V(0, -0.005, 0.108));
  mk(box('achin', F ? 0.07 : 0.1, 0.04, 0.05), S.skin, head, V(0, -0.08, F ? 0.07 : 0.075));
  for (const sx of [-1, 1]) {
    mk(ball('aeye', F ? 0.03 : 0.026, 6), S.eye, head, V(sx * 0.042, 0.025, 0.093));
    mk(box('abrow', 0.05, F ? 0.008 : 0.012, 0.02), F ? S.auburn : S.hair, head, V(sx * 0.044, F ? 0.06 : 0.055, 0.098), V(0, 0, sx * (F ? 0.12 : -0.15)));
    if (F) mk(ball('aearring', 0.022, 5), S.brass, head, V(sx * 0.1, -0.035, 0.0));
  }
  if (F) {
    mk(box('alips', 0.045, 0.014, 0.02), S.lips, head, V(0, -0.05, 0.1));
    // long hair: a fringe under the hood, hair down the back, and a braid over the right shoulder
    const fringe = mk(MeshBuilder.CreateSphere('afringe', { diameter: 0.235, segments: 10, slice: 0.42 }, scene), S.auburn, head, V(0, 0.025, -0.005));
    fringe.rotation.x = -0.25;
    mk(box('ahairback', 0.2, 0.42, 0.06), S.auburn, head, V(0, -0.2, -0.1), V(0.12, 0, 0));
    for (let i = 0; i < 6; i++) mk(ball('abraid', 0.065 - i * 0.004, 6), S.auburn, head, V(0.085 + i * 0.012, -0.11 - i * 0.055, 0.04 + Math.min(i, 3) * 0.022));
    mk(cyl('abraidtie', 0.025, 0.05, 0.05, 6), S.leather, head, V(0.16, -0.43, 0.1));
  } else mk(box('abeard', 0.12, 0.05, 0.04), S.hair, head, V(0, -0.075, 0.085));
  const hood = mk(MeshBuilder.CreateSphere('ahood', { diameter: 0.31, segments: 12, slice: 0.6 }, scene), cloth, head, V(0, 0.03, -0.025));
  hood.rotation.x = -Math.PI / 2 + 0.45;
  mk(cyl('ahoodback', 0.16, 0.2, 0.28), cloth, head, V(0, -0.1, -0.06), V(0.4, 0, 0));

  // ---- arms
  const arms = {};
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const sh = node('ashoulder' + side, torso, V(sx * (F ? 0.2 : 0.23), 0.52, 0));
    mk(ball('apauldron', F ? 0.13 : 0.15, 8), S.leather, sh, V(sx * 0.01, 0.01, 0)).scaling.set(1, 0.75, 1);
    mk(cyl('aupper', 0.28, F ? 0.088 : 0.1, F ? 0.075 : 0.085), tunic, sh, V(0, -0.14, 0));
    const el = node('aelbow' + side, sh, V(0, -0.28, 0));
    mk(cyl('afore', 0.25, 0.085, 0.075), S.linen, el, V(0, -0.11, 0));
    mk(cyl('aglove', 0.12, 0.095, 0.085), S.leather, el, V(0, -0.17, 0));
    mk(box('ahand', 0.07, 0.09, 0.05), S.leather, el, V(0, -0.27, 0.01));
    arms[side] = { sh, el };
  }
  const { sh: shL, el: elL } = arms.L, { sh: shR, el: elR } = arms.R;

  // left hand: torch (crossbow out) or shield (sword out)
  const torch = node('atorch', elL, V(0, -0.28, 0.03)); torch.rotation.x = Math.PI / 2 - 0.25;
  mk(cyl('atorchs', 0.5, 0.045, 0.035, 8), M.wood, torch, V(0, 0.16, 0));
  mk(cyl('atorchw', 0.09, 0.06, 0.06, 8), M.iron, torch, V(0, 0.4, 0));
  const flameAt = MeshBuilder.CreateBox('aflame', { size: 0.01 }, scene); flameAt.parent = torch; flameAt.position.y = 0.48; flameAt.isVisible = false; flameAt.isPickable = false;
  meshes.push(flameAt);
  const flame = makeFlame(scene, flameAt, 0.8);
  const shield = node('ashield', elL, V(-0.07, -0.14, 0));
  mk(cyl('ashd', 0.04, 0.55, 0.55, 18), M.wood, shield);
  mk(MeshBuilder.CreateTorus('ashrim', { diameter: 0.55, thickness: 0.03, tessellation: 20 }, scene), M.iron, shield);
  mk(ball('ashb', 0.12, 8), M.iron, shield, V(0, -0.03, 0));
  for (const a of [0, Math.PI / 2]) mk(box('ashband', 0.52, 0.045, 0.03), M.iron, shield, V(0, -0.015, 0), V(0, a, 0));

  // right hand: crossbow (along the arm, so it aims where the arm points) or sword
  const bow = node('abow', elR, V(0, -0.3, 0.04));
  mk(box('astock', 0.05, 0.5, 0.06), M.wood, bow, V(0, -0.15, 0));
  mk(box('aprod', 0.46, 0.025, 0.03), M.iron, bow, V(0, -0.36, 0));
  mk(box('astring', 0.44, 0.006, 0.006), S.linen, bow, V(0, -0.3, 0.02));
  const sword = node('asword', elR, V(0, -0.28, 0.02)); sword.rotation.x = Math.PI / 2;
  const blade = (parent) => {
    mk(cyl('agrip', 0.14, 0.035, 0.035, 6), S.leather, parent);
    mk(box('aguard', 0.2, 0.03, 0.045), S.brass, parent, V(0, 0.08, 0));
    mk(box('ablade', 0.05, 0.68, 0.012), S.steel, parent, V(0, 0.43, 0));
    mk(ball('apommel', 0.045, 6), S.brass, parent, V(0, -0.08, 0));
  };
  blade(sword);
  // carried weapons
  const sheath = node('asheath', hips, V(-0.2, 0.02, 0.02)); sheath.rotation.set(0.35, 0, 0.2);
  mk(box('ascab', 0.065, 0.7, 0.03), S.dleather, sheath, V(0, -0.38, 0));
  mk(box('aguard2', 0.2, 0.03, 0.045), S.brass, sheath, V(0, 0, 0));
  mk(cyl('agrip2', 0.14, 0.035, 0.035, 6), S.leather, sheath, V(0, 0.08, 0));
  const slung = node('aslung', torso, V(-0.05, 0.35, -0.2)); slung.rotation.set(0, 0, 2.3);
  // double-barrelled shotgun, along the arm like the crossbow
  const gun = node('agun', elR, V(0, -0.3, 0.04));
  for (const sx of [-1, 1]) mk(cyl('agbarrel', 0.6, 0.032, 0.032, 8), M.iron, gun, V(sx * 0.018, -0.3, 0.03));
  mk(box('agrecv', 0.075, 0.12, 0.07), M.iron, gun, V(0, 0.02, 0.02));
  mk(box('agfore', 0.06, 0.2, 0.035), M.wood, gun, V(0, -0.15, -0.0));
  mk(box('agstock', 0.055, 0.28, 0.085), M.wood, gun, V(0, 0.2, -0.02), V(0.2, 0, 0));
  mk(box('astock2', 0.05, 0.5, 0.06), M.wood, slung);
  mk(box('aprod2', 0.46, 0.025, 0.03), M.iron, slung, V(0, -0.22, 0));

  const light = new PointLight('atorchL' + id + (self ? 's' : ''), Vector3.Zero(), scene);
  light.diffuse = new Color3(1, 0.62, 0.32); light.specular = new Color3(0.3, 0.2, 0.1);
  light.intensity = 1.0; light.range = 11;
  if (self) light.setEnabled(false);       // your own torch light is already on the camera
  else light.renderPriority = 2;           // ahead of the wall torches (see main.js); dimmed, never disabled, so it keeps its place

  const tag = document.createElement('div');
  tag.className = 'nametag'; tag.textContent = name; tag.style.color = COLORS[id % COLORS.length];
  if (!self) hud.appendChild(tag);

  let swordOut = null;
  const setSword = on => {
    if (on === swordOut) return;
    swordOut = on;
    sword.setEnabled(on); shield.setEnabled(on); sheath.setEnabled(!on);
    bow.setEnabled(!on); slung.setEnabled(on);
    setTorch(torchLit);
  };
  // the torch shows (and burns) only while it's lit and the left hand isn't on the shield
  let torchLit = true, torchShown = null;
  const setTorch = lit => {
    torchLit = lit;
    const show = lit && !swordOut;
    if (show === torchShown) return;
    torchShown = show;
    torch.setEnabled(show);
    if (show) { flame.ps.start(); flame.sp.start(); } else { flame.ps.stop(); flame.sp.stop(); }
  };
  setSword(false);
  let curW = null;
  const setWeapon = w => {
    if (w === curW) return;
    curW = w;
    setSword(w === 1);
    bow.setEnabled(w === 0); gun.setEnabled(w === 2);
    slung.setEnabled(w !== 0);       // the crossbow goes on the back whenever it isn't in hand
  };
  setWeapon(0);

  const a = {
    id, name, look, root, tag, light, flame, flameAt, meshes, cur: null, phase: 0,
    setName(n) { a.name = n; tag.textContent = n; },
    makeSword() {},   // kept for older callers: the sword is always built now
    // only cameras whose layer mask includes this layer see the model (used for your own reflection)
    setLayer(mask) { for (const m of meshes) m.layerMask = mask; flame.ps.layerMask = mask; flame.sp.layerMask = mask; },
    // smooth towards the latest position and pose the body
    update(target, dt, time, snap = false) {
      if (!a.cur || snap) a.cur = { ...target };
      const k = Math.min(1, dt * 12);
      const moved = Math.hypot(target.x - a.cur.x, target.z - a.cur.z);
      a.cur.x += (target.x - a.cur.x) * k; a.cur.z += (target.z - a.cur.z) * k; a.cur.h += (target.h - a.cur.h) * k;
      let dy = target.yaw - a.cur.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      a.cur.yaw += dy * k; a.cur.pitch = target.pitch;
      root.position.set(a.cur.x, a.cur.h, a.cur.z);
      root.rotation.y = a.cur.yaw;
      // walk cycle driven by how far they moved
      const speed = snap ? (target.speed || 0) : moved / Math.max(dt, 1e-3);
      a.walk = (a.walk || 0) + (Math.min(1, speed / 2.5) - (a.walk || 0)) * Math.min(1, dt * 8);
      a.phase += dt * (4 + Math.min(speed, 6) * 1.6) * (a.walk > 0.05 ? 1 : 0);
      const w = a.walk, s = Math.sin(a.phase), c = Math.cos(a.phase);
      const down = target.down ?? target.dead;
      const sw = target.w === 1;
      setWeapon(target.w || 0);
      setTorch(target.torch !== false);
      a.crouchK = (a.crouchK || 0) + ((target.crouch && !down ? 1 : 0) - (a.crouchK || 0)) * Math.min(1, dt * 10);
      const ck = a.crouchK;
      if (down) {
        body.rotation.set(-Math.PI / 2 + 0.15, 0, 0); body.position.y = 0.22; body.position.x = 0;
        for (const L of Object.values(legs)) { L.hip.rotation.x = 0; L.knee.rotation.x = 0; }
        shL.rotation.set(-0.3, 0, -0.5); shR.rotation.set(-0.3, 0, 0.5); elL.rotation.x = elR.rotation.x = -0.2;
        head.rotation.set(0.2, 0, 0.4); cape.rotation.x = 0.1;
      } else {
        body.rotation.set(0, 0, 0);
        // crouching: hips drop, thighs forward, shins back, a forward lean (feet stay on the ground)
        body.position.y = Math.abs(s) * 0.035 * w * (1 - ck) - 0.38 * ck;
        const sw2 = 0.6 * (1 - ck * 0.6);
        legs.L.hip.rotation.x = s * sw2 * w - 1.1 * ck; legs.R.hip.rotation.x = -s * sw2 * w - 1.1 * ck;
        legs.L.knee.rotation.x = Math.max(0, -c) * 0.9 * w * (1 - ck) + 0.05 + 1.9 * ck; legs.R.knee.rotation.x = Math.max(0, c) * 0.9 * w * (1 - ck) + 0.05 + 1.9 * ck;
        // peeking round a corner: a half step to the side and a bend at the hips, so the head ends up where
        // the player's eye is (lean is the eye's sideways offset in metres, + is right)
        a.lean = (a.lean || 0) + ((target.lean || 0) - (a.lean || 0)) * Math.min(1, dt * 12);
        const step = a.lean * 0.5, bend = Math.asin(Math.max(-0.9, Math.min(0.9, (a.lean - step) / (0.78 + 0.05 * ck))));
        body.position.x = step;
        torso.rotation.set(0.05 + w * 0.08 + 0.3 * ck, -s * 0.06 * w, -bend);
        hips.rotation.y = s * 0.08 * w;
        cape.rotation.x = 0.08 + w * 0.35 + Math.sin(time * 2.3 + id) * 0.03;
        const pitch = Math.max(-0.6, Math.min(0.6, a.cur.pitch));
        head.rotation.set(pitch * 0.8, 0, -bend * 0.4);
        if (!sw) {
          // crossbow raised to aim along the look direction; torch held up and forward
          shR.rotation.set(-1.45 - pitch * 0.9, 0, 0.12); elR.rotation.x = -0.1;
          if (torchShown) { shL.rotation.set(-0.85 + s * 0.08 * w, 0, -0.1); elL.rotation.x = -0.55; }
          else if (target.w === 2) { shL.rotation.set(-1.25 - pitch * 0.9, 0, 0.45); elL.rotation.x = -0.35; }   // both hands on the shotgun
          else { shL.rotation.set(-0.1 + s * 0.25 * w, 0, -0.08); elL.rotation.x = -0.2; }                       // torch put away
        } else {
          // sword up; a chop when they swing; the shield comes up to the face when blocking
          const st = target.swingT != null ? (time - target.swingT) / 0.5 : 1;
          const wind = st >= 0 && st < 0.3 ? Math.sin(st / 0.3 * Math.PI / 2) : 0;
          const chop = st >= 0.3 && st < 1 ? Math.sin((st - 0.3) / 0.7 * Math.PI) : 0;
          shR.rotation.set(-0.9 - wind * 1.6 + chop * 0.9, 0, 0.15 + wind * 0.2); elR.rotation.x = -0.6 + chop * 0.4;
          const up = target.blk ? 1 : 0;
          a.blk = (a.blk || 0) + (up - (a.blk || 0)) * Math.min(1, dt * 14);
          shL.rotation.set(-0.5 - a.blk * 1.0, 0, -0.15 + a.blk * 0.6); elL.rotation.x = -0.9 - a.blk * 0.5;
        }
      }
      flameAt.computeWorldMatrix(true);
      light.position.copyFrom(flameAt.getAbsolutePosition());
      light.intensity = !torchShown ? 0 : down ? 0.35 : 0.95 + Math.sin(time * 13 + id) * 0.08;
    },
    dispose() { tag.remove(); flame.ps.dispose(); flame.sp.dispose(); light.dispose(); root.dispose(); cloth.dispose(); tunic.dispose(); },
  };
  return a;
}
