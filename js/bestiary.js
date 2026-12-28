// The deeper dead, sculpted like the rest (see models.js): cave spiders with their own eight-legged rig, gaunt ghouls,
// skeleton archers' bows and quivers, swollen bloaters, robed necromancers, iron armour for any of the older kinds,
// and the first great foe, the Golden Knight, with a blade as long as a man is tall.
// Everything hangs off the joints skeleton.js makes, and is baked into a few meshes per joint afterwards; pieces that
// must stay apart (eyes, the bowstring, armour that can be knocked off, the knight's blade) are marked keep.
import { MeshBuilder, StandardMaterial, Color3, TransformNode, Mesh, VertexData } from '../vendor/babylon.js';
import { V, deform, limb, tube, curve, bump, smooth, lathe, loft, bladeSection } from './shapes.js';
import { makeSurface } from './textures.js';
import { zombieMats } from './models.js';
import { gearMats } from './gear.js';

function part(parent, mesh, pos, mat, rot) {
  mesh.parent = parent;
  if (pos) mesh.position.copyFrom(pos);
  if (rot) mesh.rotation.copyFrom(rot);
  mesh.material = mat;
  mesh.isPickable = false;
  return mesh;
}
const keep = m => { m.metadata = { ...(m.metadata || {}), keep: true }; return m; };
const node = (scene, name, parent, pos, rot) => { const t = new TransformNode(name, scene); t.parent = parent; if (pos) t.position.copyFrom(pos); if (rot) t.rotation.copyFrom(rot); return t; };
const hash = a => { const s = Math.sin(a * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const ragged = (a, k = 1) => (Math.sin(a * 7.3) * 0.5 + Math.sin(a * 13.1 + 1.7) * 0.3 + Math.sin(a * 23.9 + 0.3) * 0.2) * k;
const ball = (scene, d, seg = 10) => MeshBuilder.CreateSphere('b', { diameter: d, segments: seg }, scene);
const half = (scene, d, seg = 10) => MeshBuilder.CreateSphere('h', { diameter: d, segments: seg, slice: 0.5 }, scene);
const box = (scene, w, h, d) => MeshBuilder.CreateBox('x', { width: w, height: h, depth: d }, scene);
const cone = (scene, h, d, tess = 6) => MeshBuilder.CreateCylinder('c', { height: h, diameterTop: 0, diameterBottom: d, tessellation: tess }, scene);
const cyl = (scene, h, top, bot, tess = 10) => MeshBuilder.CreateCylinder('y', { height: h, diameterTop: top, diameterBottom: bot, tessellation: tess }, scene);
const torus = (scene, d, t, tess = 16) => MeshBuilder.CreateTorus('t', { diameter: d, thickness: t, tessellation: tess }, scene);

function fingers(scene, parent, mat, { n = 4, y = -0.3, width = 0.06, len = 0.08, r = 0.008, curl = 0.6, z = 0.012, claw = null, clawLen = 0.03 }) {
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? 0 : -width / 2 + (width * i) / (n - 1);
    const l = len * (i === 0 || i === n - 1 ? 0.85 : 1);
    const a = V(x, y, z), c = V(x * 1.05, y - l * 0.7, z + l * 0.15), b = V(x * 1.05, y - l * (1 - curl * 0.35), z + l * curl * 0.7);
    part(parent, tube(scene, 'finger', curve(a, c, b, 4), t => r * (1 - t * 0.35), 5), null, mat);
    if (claw) part(parent, cone(scene, clawLen, r * 1.6, 5), V(b.x, b.y - clawLen * 0.2, b.z + clawLen * 0.3), claw).rotation.x = 2.2;
  }
  const a = V(width / 2 + r, y + 0.02, z), b = V(width / 2 + r * 2, y - len * 0.5, z + len * 0.5);
  part(parent, tube(scene, 'thumb', curve(a, V(width / 2 + r * 2.5, y - len * 0.2, z + r), b, 4), t => r * 1.1 * (1 - t * 0.3), 5), null, mat);
}

let BM = null;
export function bestMats(scene) {
  if (BM) return BM;
  const mk = (n, d, sp = 0.05, power = 16) => { const m = new StandardMaterial(n, scene); m.diffuseColor = d; m.specularColor = new Color3(sp, sp, sp); m.specularPower = power; m.maxSimultaneousLights = 10; return m; };
  const glowMat = (n, c) => { const m = new StandardMaterial(n, scene); m.emissiveColor = c; m.diffuseColor = Color3.Black(); m.disableLighting = true; return m; };
  const surf = (m, kind, opts) => { const s = makeSurface(scene, kind, opts); m.diffuseTexture = s.diffuse; m.bumpTexture = s.normal; return m; };
  BM = {
    // spider: glossy black-brown chitin, a pale mark on the abdomen, bristles
    chitin: mk('spChitin', new Color3(0.13, 0.1, 0.08), 0.45, 40),
    chitinL: mk('spChitinL', new Color3(0.24, 0.17, 0.11), 0.3, 30),
    mark: mk('spMark', new Color3(0.62, 0.55, 0.42), 0.2),
    fang: mk('spFang', new Color3(0.08, 0.06, 0.05), 0.8, 60),
    spEye: glowMat('spEye', new Color3(1, 0.12, 0.08)),
    // ghoul: grey-blue, stretched skin; black claws; pale eyes
    gskin: mk('ghSkin', new Color3(0.44, 0.47, 0.5), 0.18, 20),
    gdark: mk('ghDark', new Color3(0.25, 0.26, 0.29), 0.1),
    claw: mk('ghClaw', new Color3(0.09, 0.08, 0.07), 0.6, 40),
    gEye: glowMat('ghEye', new Color3(0.75, 0.95, 1)),
    // bloater: yellowed, bruised and veined, glowing boils
    bskin: mk('blSkin', new Color3(0.52, 0.5, 0.3), 0.3, 22),
    bruise: mk('blBruise', new Color3(0.34, 0.22, 0.3), 0.2),
    vein: mk('blVein', new Color3(0.22, 0.12, 0.2), 0.1),
    boil: glowMat('blBoil', new Color3(0.55, 0.75, 0.12)),
    bEye: glowMat('blEye', new Color3(1, 0.9, 0.2)),
    // necromancer: a black robe, bone hands, a staff with a green fire
    robe: surf(mk('nRobe', new Color3(0.13, 0.11, 0.12), 0.04), 'cloth', { tile: 3 }),
    robeTrim: mk('nTrim', new Color3(0.32, 0.08, 0.08), 0.1),
    staff: mk('nStaff', new Color3(0.2, 0.14, 0.09), 0.08),
    nEye: glowMat('nEye', new Color3(0.3, 1, 0.45)),
    orb: glowMat('nOrb', new Color3(0.35, 1, 0.5)),
    // archer: dark rag hood
    hood: surf(mk('aHood', new Color3(0.17, 0.15, 0.12), 0.03), 'cloth', { tile: 2 }),
    // the golden knight
    gilt: surf(mk('kGilt', new Color3(0.86, 0.64, 0.24), 0.9, 54), 'brushed', { tile: 2, strength: 1.6 }),
    giltD: surf(mk('kGiltD', new Color3(0.55, 0.38, 0.12), 0.6, 40), 'hammered', { tile: 2, strength: 2 }),
    mail: surf(mk('kMail', new Color3(0.4, 0.38, 0.35), 0.5, 30), 'hammered', { tile: 6, strength: 3 }),
    crimson: surf(mk('kCloth', new Color3(0.42, 0.06, 0.06), 0.05), 'cloth', { tile: 3 }),
    plume: mk('kPlume', new Color3(0.62, 0.08, 0.06), 0.05),
    kEye: glowMat('kEye', new Color3(1, 0.85, 0.4)),
    blade: mk('kBlade', new Color3(0.78, 0.76, 0.72), 1, 80),
    // bat: dark brown fur, thin leathery wings the torchlight shows through, red eyes
    fur: surf(mk('batFur', new Color3(0.2, 0.15, 0.12), 0.02), 'hair', { tile: 2 }),
    membrane: mk('batWing', new Color3(0.2, 0.13, 0.11), 0.15, 20),
    batEye: glowMat('batEye', new Color3(1, 0.2, 0.12)),
    // the drowned eel: pale, slick, grey-green, a darker back with spots; needle teeth; sickly yellow eyes
    eel: mk('eelSkin', new Color3(0.5, 0.56, 0.5), 0.55, 46),
    eelBack: mk('eelBack', new Color3(0.2, 0.26, 0.24), 0.5, 40),
    eelFin: mk('eelFin', new Color3(0.34, 0.4, 0.38), 0.3, 30),
    tooth: mk('eelTooth', new Color3(0.85, 0.82, 0.7), 0.5, 50),
    mouth: mk('eelMouth', new Color3(0.25, 0.06, 0.07), 0.2),
    eelEye: glowMat('eelEye', new Color3(0.85, 1, 0.3)),
  };
  BM.membrane.backFaceCulling = false; BM.membrane.emissiveColor = new Color3(0.03, 0.01, 0.01);
  BM.eelFin.backFaceCulling = false; BM.eelFin.alpha = 0.85;
  BM.blade.specularColor = new Color3(1, 0.95, 0.85);
  return BM;
}

// ------------------------------------------------------------------ the cave spider (its own rig)
// sk.nodes: body (everything hangs off it), head, jaw (the fangs), abdomen; sk.legs: 8 × { group, root, femur, knee, sx, i }
// Legs go in four groups of two, which stand for the zones: front left/right = armL/armR, back left/right = legL/legR.
export function buildSpider(scene, M, sk, glow, hitbox) {
  const S = bestMats(scene), root = sk.root, N = sk.nodes;
  const body = node(scene, 'spBody', root, V(0, 0.36, 0));
  const head = node(scene, 'spHead', body, V(0, 0.02, 0.27));
  const abdomen = node(scene, 'spAbd', body, V(0, 0.08, -0.32));
  Object.assign(N, { body, head, abdomen, hips: body, spine: body, neck: head });
  // thorax: a flattened, ridged oval
  const th = part(body, ball(scene, 0.36, 14), V(0, 0, 0), S.chitin);
  deform(th, (x, y, z) => [x * 0.95, y * 0.55 + 0.03 * bump(x, y, z, 0, 0.1, 0, 0.12), z * 1.15]);
  for (let i = 0; i < 3; i++) part(body, box(scene, 0.012, 0.012, 0.16), V(0, 0.095, -0.04 + i * 0.05), S.chitinL).rotation.x = 0.2;
  // abdomen: big and round, a pale skull-like mark on its back, a spinneret at the tip, bristles all over
  const ab = part(abdomen, ball(scene, 0.62, 18), V(0, 0, 0), S.chitin);
  deform(ab, (x, y, z) => [x * 0.86, y * 0.78 + 0.04 * smooth(-0.3, 0.2, z), z * 1.08 - 0.03 * bump(x, y, z, 0, -0.1, 0.25, 0.2)]);
  const mk = part(abdomen, ball(scene, 0.3, 10), V(0, 0.2, -0.02), S.mark); mk.scaling.set(0.9, 0.18, 1.2);
  deform(mk, (x, y, z) => [x * (1 + 0.4 * smooth(0.05, -0.12, z)), y, z]);
  for (const sx of [-1, 1]) part(abdomen, ball(scene, 0.07, 6), V(sx * 0.05, 0.225, 0.02), S.chitin).scaling.y = 0.4;   // the "eyes" of the mark
  part(abdomen, cone(scene, 0.07, 0.05, 6), V(0, -0.02, -0.33), S.chitinL).rotation.x = -Math.PI / 2;
  for (let i = 0; i < 26; i++) {
    const a = hash(i * 3.1) * Math.PI * 2, b = (hash(i * 7.7) - 0.3) * 1.6;
    const p = V(Math.cos(a) * Math.cos(b) * 0.27, Math.sin(b) * 0.24, Math.sin(a) * Math.cos(b) * 0.33);
    const d = p.normalizeToNew();
    part(abdomen, cone(scene, 0.06, 0.012, 3), p, S.chitinL).rotation.set(Math.acos(d.y), Math.atan2(d.x, d.z), 0);
  }
  // head: eight eyes (two big ones that glow), chelicerae with fangs on the "jaw"
  const hd = part(head, ball(scene, 0.2, 12), V(0, 0, 0), S.chitin); hd.scaling.set(0.9, 0.7, 1);
  const eyes = [[0.035, 0.05, 0.085, 0.045], [-0.035, 0.05, 0.085, 0.045], [0.07, 0.04, 0.06, 0.025], [-0.07, 0.04, 0.06, 0.025], [0.02, 0.075, 0.07, 0.022], [-0.02, 0.075, 0.07, 0.022], [0.08, 0.06, 0.03, 0.02], [-0.08, 0.06, 0.03, 0.02]];
  eyes.forEach(([x, y, z, d], i) => {
    const e = part(head, ball(scene, d, 6), V(x, y, z), i < 2 ? S.spEye : S.fang);
    if (i < 2) { keep(e); sk.eyes.push(e); if (glow) glow.addIncludedOnlyMesh(e); }
  });
  const jaw = node(scene, 'spJaw', head, V(0, -0.02, 0.08));
  N.jaw = jaw;
  for (const sx of [-1, 1]) {
    const ch = part(jaw, ball(scene, 0.08, 8), V(sx * 0.03, -0.01, 0.02), S.chitinL); ch.scaling.set(0.8, 1.2, 1);
    part(jaw, tube(scene, 'fang', curve(V(sx * 0.03, -0.04, 0.03), V(sx * 0.03, -0.09, 0.05), V(-sx * 0.0, -0.1, 0.0), 5), t => 0.012 * (1 - t * 0.85), 5), null, S.fang);
    // pedipalps
    part(jaw, tube(scene, 'palp', curve(V(sx * 0.06, 0, 0.02), V(sx * 0.1, 0.02, 0.09), V(sx * 0.08, -0.06, 0.12), 5), t => 0.012 * (1 - t * 0.4), 5), null, S.chitinL);
  }
  // legs: hip ring on the thorax; femur rising, then the long shin down to the ground; groups per zone
  const yaws = [0.55, 1.15, 1.85, 2.5];   // from straight ahead, out to the side, to behind
  const groups = { armL: node(scene, 'spFL', body), armR: node(scene, 'spFR', body), legL: node(scene, 'spBL', body), legR: node(scene, 'spBR', body) };
  sk.legs = [];
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
    const g = groups[(i < 2 ? 'arm' : 'leg') + (sx < 0 ? 'L' : 'R')];
    const yaw = sx * yaws[i];
    const r = node(scene, 'spLeg', g, V(Math.sin(yaw) * 0.12, -0.01, Math.cos(yaw) * 0.12 + 0.02), V(0, yaw, 0));
    const fl = 0.36 + (i === 0 || i === 3 ? 0.06 : 0), tl = 0.5 + (i === 0 || i === 3 ? 0.08 : 0);
    const femur = node(scene, 'spFemur', r, null, V(-0.75, 0, 0));
    part(femur, ball(scene, 0.06, 6), V(0, 0, 0), S.chitinL);
    part(femur, limb(scene, 'spF', fl, 0.028, 0.02, { bulge: 0.15, tess: 7 }), V(0, 0, fl / 2), S.chitin, V(Math.PI / 2, 0, 0));
    const knee = node(scene, 'spKnee', femur, V(0, 0, fl), V(1.95, 0, 0));
    part(knee, ball(scene, 0.042, 6), V(0, 0, 0), S.chitinL);
    part(knee, limb(scene, 'spT', tl, 0.02, 0.008, { bulge: 0.1, tess: 6 }), V(0, 0, tl / 2), S.chitin, V(Math.PI / 2, 0, 0));
    for (let k = 0; k < 4; k++) part(knee, cone(scene, 0.04, 0.008, 3), V(0, 0.012, 0.08 + k * 0.1), S.chitinL).rotation.x = -0.6;
    sk.legs.push({ group: g, root: r, femur, knee, sx, i, fl, tl, yaw });
    // hitboxes along the leg
    const zone = (i < 2 ? 'arm' : 'leg') + (sx < 0 ? 'L' : 'R');
    (sk.hitboxes[zone] ||= []).push(hitbox(scene, 'hbSpF', femur, [0.08, 0.08, fl], V(0, 0, fl / 2), zone, sk), hitbox(scene, 'hbSpT', knee, [0.07, 0.07, tl], V(0, 0, tl / 2), zone, sk));
  }
  sk.hitboxes.torso = [hitbox(scene, 'hbSpBody', body, [0.46, 0.34, 0.95], V(0, 0.04, -0.18), 'torso', sk)];
  sk.hitboxes.head = [hitbox(scene, 'hbSpHead', head, [0.22, 0.18, 0.22], V(0, 0, 0.03), 'head', sk)];
  sk.limbNode = { head, ...groups };
}

// ------------------------------------------------------------------ the ghoul
export function buildGhoul(scene, M, sk, glow) {
  const S = bestMats(scene), Z = zombieMats(scene), N = sk.nodes, { hips, spine, neck, head } = N;
  const seed = sk.id * 1.91;
  // a rag about the hips
  const rag = part(hips, lathe(scene, 'ghRag', 0.22, t => 0.15 + 0.02 * t, { tess: 12 }), V(0, -0.06, 0), Z.rag);
  rag.scaling.z = 0.7;
  deform(rag, (x, y, z) => [x, y < -0.05 ? -0.05 - (0.07 + ragged(Math.atan2(x, z) * 2 + seed, 0.05)) : y, z]);
  // torso: starved, every rib showing, the belly sucked in, the spine a ridge down the back
  const body = part(spine, lathe(scene, 'ghBody', 0.62, t => 0.12 + 0.05 * smooth(0.15, 0.6, t) - 0.03 * smooth(0.85, 1, t), { tess: 14 }), V(0, 0.3, 0), S.gskin);
  body.scaling.z = 0.62;
  deform(body, (x, y, z) => [x, y, z - 0.035 * bump(x, y, z, 0, -0.17, 0.08, 0.12)]);
  for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) {
    const y = 0.48 - i * 0.045, w = 0.11 + 0.025 * Math.sin((i + 1) / 7 * Math.PI);
    part(spine, tube(scene, 'ghRib', curve(V(sx * 0.02, y, 0.1), V(sx * w, y + 0.01, 0.07), V(sx * (w + 0.015), y - 0.03, -0.02), 4), 0.009, 4), null, S.gskin);
  }
  for (let i = 0; i < 9; i++) part(spine, ball(scene, 0.035, 5), V(0, 0.08 + i * 0.06, -0.085), S.gdark).scaling.z = 0.6;
  for (const sx of [-1, 1]) part(spine, ball(scene, 0.1, 8), V(sx * 0.19, 0.55, -0.01), S.gskin).scaling.set(1, 0.7, 0.85);
  part(neck, limb(scene, 'ghNeck', 0.16, 0.035, 0.045, { tess: 9 }), V(0, 0.03, 0.02), S.gskin);
  // head: long and narrow, no nose but two slits, pointed ears, a wide lipless mouth full of needle teeth
  const skull = part(head, ball(scene, 0.23, 16), V(0, 0.11, 0.0), S.gskin);
  deform(skull, (x, y, z) => {
    const ax = Math.abs(x), face = z > 0 ? 1 : 0;
    let nx = x * 0.82, ny = y * 1.12, nz = z * 1.08;
    nz -= 0.025 * smooth(0.02, 0.1, y) * (1 - face);
    nx *= 1 - 0.25 * bump(ax, y, z, 0.07, -0.03, 0.06, 0.06);           // hollow cheeks
    nz += 0.018 * bump(ax, y, z, 0.04, 0.035, 0.1, 0.05);               // brow
    nz += 0.02 * smooth(-0.02, -0.1, y) * face;                          // muzzle
    return [nx, ny, nz];
  });
  for (const sx of [-1, 1]) {
    const ear = part(head, cone(scene, 0.11, 0.05, 5), V(sx * 0.1, 0.17, -0.03), S.gskin); ear.rotation.set(-0.6, 0, -sx * 1.0); ear.scaling.z = 0.35;
    part(head, box(scene, 0.008, 0.025, 0.01), V(sx * 0.012, 0.085, 0.125), M.dark).rotation.z = sx * 0.3;
    const so = part(head, ball(scene, 0.05, 8), V(sx * 0.04, 0.12, 0.09), M.dark); so.scaling.z = 0.5;
    const eye = keep(part(head, ball(scene, 0.02, 6), V(sx * 0.04, 0.12, 0.104), S.gEye));
    sk.eyes.push(eye); if (glow) glow.addIncludedOnlyMesh(eye);
  }
  part(head, box(scene, 0.11, 0.022, 0.03), V(0, 0.035, 0.105), M.dark);
  for (let i = 0; i < 9; i++) { const a = -0.8 + i / 8 * 1.6; part(head, cone(scene, 0.03, 0.009, 3), V(Math.sin(a) * 0.055, 0.045, 0.085 + Math.cos(a) * 0.04), Z.nail).rotation.x = Math.PI; }
  const jaw = keep(part(head, ball(scene, 0.15, 10), V(0, 0.0, 0.0), S.gskin));
  deform(jaw, (x, y, z) => [x * (1 - 0.3 * smooth(0, 0.08, z)), y * 0.35, z * 0.95 + 0.055]);
  for (let i = 0; i < 8; i++) { const a = -0.75 + i / 7 * 1.5; part(jaw, cone(scene, 0.028, 0.009, 3), V(Math.sin(a) * 0.05, 0.03, 0.055 + Math.cos(a) * 0.04), Z.nail); }
  N.jaw = jaw;
  // arms: long, thin, knotted; hands that end in hooked black claws
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side];
    part(sh, limb(scene, 'ghUpper', 0.32, 0.034, 0.026, { bulge: 0.1, at: 0.3, tess: 8 }), V(0, -0.16, 0), S.gskin);
    part(el, ball(scene, 0.046, 6), V(0, 0, -0.008), S.gdark);
    part(el, limb(scene, 'ghFore', 0.3, 0.03, 0.02, { bulge: 0.12, at: 0.2, tess: 8 }), V(0, -0.15, 0), S.gskin);
    const palm = part(el, ball(scene, 0.08, 8), V(0, -0.32, 0.008), S.gskin); palm.scaling.set(0.9, 1.1, 0.4);
    fingers(scene, el, S.gskin, { y: -0.35, width: 0.06, len: 0.14, r: 0.0075, curl: 0.55, z: 0.012, claw: S.claw, clawLen: 0.055 });
  }
  // legs: thin, knees knobbly, long clawed feet
  for (const side of ['L', 'R']) {
    const hp = N['hip' + side], kn = N['knee' + side];
    part(hp, limb(scene, 'ghThigh', 0.45, 0.045, 0.03, { bulge: 0.1, tess: 8 }), V(0, -0.225, 0), S.gskin);
    part(kn, ball(scene, 0.055, 6), V(0, 0, 0.012), S.gdark);
    part(kn, limb(scene, 'ghShin', 0.43, 0.032, 0.022, { bulge: 0.15, at: 0.25, tess: 8 }), V(0, -0.22, 0), S.gskin);
    const foot = part(kn, ball(scene, 0.12, 8), V(0, -0.455, 0.05), S.gskin); foot.scaling.set(0.6, 0.35, 1.7);
    for (let i = 0; i < 3; i++) part(kn, cone(scene, 0.04, 0.014, 4), V(-0.022 + i * 0.022, -0.465, 0.15), S.claw).rotation.x = Math.PI / 2;
  }
}

// ------------------------------------------------------------------ the archer's bow, quiver and hood (on a skeleton)
// sk.bow: { string: [top, bottom], nock, arrow } updated by the animation as the string is drawn
export function buildArcherGear(scene, M, sk, hooded = true) {
  const S = bestMats(scene), G = gearMats(scene), N = sk.nodes;
  if (hooded) {
  // a ragged hood over the skull
  const hood = part(N.head, half(scene, 0.29, 14), V(0, 0.105, -0.015), S.hood);
  hood.scaling.set(1, 1.15, 1.1);
  deform(hood, (x, y, z) => [x, y, z < 0 ? z : z * (1 - 0.6 * smooth(0.0, 0.12, z))]);
  const cowl = part(N.neck, lathe(scene, 'aCowl', 0.18, t => 0.1 + 0.07 * t, { tess: 12 }), V(0, 0.02, -0.01), S.hood);
  deform(cowl, (x, y, z) => [x, y < -0.05 ? -0.05 - (0.04 + ragged(Math.atan2(x, z) * 3 + sk.id, 0.03)) : y, z]);
  }
  // quiver on the back, arrows in it
  const q = part(N.spine, cyl(scene, 0.42, 0.075, 0.06, 10), V(0.06, 0.38, -0.14), G.dleather); q.rotation.z = -0.35;
  for (let i = 0; i < 5; i++) {
    const a = part(N.spine, cyl(scene, 0.12, 0.006, 0.006, 4), V(0.12 + (i % 3) * 0.015, 0.62 + (i % 2) * 0.02, -0.15 + (i - 2) * 0.012), G.wood); a.rotation.z = -0.35;
    const f = part(N.spine, box(scene, 0.002, 0.07, 0.03), V(0.135 + (i % 3) * 0.015, 0.67 + (i % 2) * 0.02, -0.15 + (i - 2) * 0.012), G.cord); f.rotation.z = -0.35;
  }
  // the bow: a recurved stave in the left hand, its long axis along the hand's z (upright when the arm is raised to aim)
  const grip = node(scene, 'aBow', N.elbowL, V(0, -0.31, 0.02));
  const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14 - 0.5; pts.push(V(0, -0.11 * Math.cos(t * Math.PI) + 0.05 * Math.pow(Math.abs(t * 2), 6), t * 1.0)); }
  part(grip, tube(scene, 'aStave', pts, t => 0.016 * (1 - Math.abs(t - 0.5) * 1.1), 6), V(0, 0.11, 0), G.wood);
  part(grip, cyl(scene, 0.1, 0.022, 0.022, 8), V(0, 0, 0), G.dleather, V(Math.PI / 2, 0, 0));
  const mk = () => keep(part(grip, box(scene, 0.004, 0.004, 1), V(0, 0, 0), G.cord));
  const top = mk(), bot = mk();
  const nock = node(scene, 'aNock', grip, V(0, 0.16, 0));
  const arrow = keep(part(grip, cyl(scene, 0.62, 0.008, 0.008, 4), V(0, -0.15, 0), G.wood, V(Math.PI, 0, 0)));   // pointing out of the hand, its tail on the string
  part(arrow, cone(scene, 0.05, 0.022, 4), V(0, 0.33, 0), G.iron);
  arrow.setEnabled(false);
  sk.bow = { grip, top, bot, nock, arrow, tipTop: V(0, 0.16, 0.5), tipBot: V(0, 0.16, -0.5) };
}

// ------------------------------------------------------------------ the bloater
export function buildBloater(scene, M, sk, glow) {
  const S = bestMats(scene), Z = zombieMats(scene), N = sk.nodes, { hips, spine, neck, head } = N;
  part(hips, lathe(scene, 'blHips', 0.24, t => 0.2 + 0.02 * Math.sin(t * Math.PI), { tess: 12 }), V(0, -0.04, 0), Z.rag).scaling.z = 0.75;
  // the belly: huge, sagging, stretched shiny, bruised, veined, with glowing boils and a stitched split
  const gut = part(spine, ball(scene, 0.86, 22), V(0, 0.28, 0.06), S.bskin);
  deform(gut, (x, y, z) => {
    let nx = x, ny = y, nz = z;
    ny -= 0.06 * smooth(0.0, -0.4, y);                                          // sags
    nz += 0.08 * bump(x, y, z, 0, -0.08, 0.4, 0.3);                             // forward bulge
    nx *= 1 + 0.08 * smooth(0, -0.3, y);
    nz -= 0.05 * bump(x, y, z, 0, 0.2, -0.4, 0.3);
    return [nx, ny, nz * 0.92];
  });
  for (let i = 0; i < 7; i++) {
    const a = hash(i * 5.3 + sk.id) * Math.PI * 2, b = (hash(i * 2.9) - 0.5) * 1.2;
    const p = V(Math.sin(a) * Math.cos(b) * 0.4, 0.28 + Math.sin(b) * 0.38, 0.06 + Math.cos(a) * Math.cos(b) * 0.4);
    part(spine, ball(scene, 0.14, 6), p, S.bruise).scaling.set(1, 1, 0.3);
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3, b = (hash(i * 4.1 + 2) - 0.4) * 1.1;
    const dir = V(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b));
    const boil = keep(part(spine, ball(scene, 0.05 + hash(i) * 0.04, 6), V(dir.x * 0.42, 0.28 + dir.y * 0.4, 0.06 + dir.z * 0.42), S.boil));
    if (glow) glow.addIncludedOnlyMesh(boil);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.4, p0 = V(Math.sin(a) * 0.3, 0.6, Math.cos(a) * 0.28 + 0.06);
    part(spine, tube(scene, 'blVein', curve(p0, V(Math.sin(a) * 0.46, 0.32, Math.cos(a) * 0.46 + 0.06), V(Math.sin(a + 0.3) * 0.36, 0.0, Math.cos(a + 0.3) * 0.36 + 0.06), 6), 0.009, 4), null, S.vein);
  }
  const seam = [];
  for (let i = 0; i <= 8; i++) seam.push(V(-0.05 + i * 0.012, 0.42 - i * 0.05, 0.5 - Math.abs(i - 4) * 0.012));
  part(spine, tube(scene, 'blSeam', seam, 0.01, 4), null, M.dark);
  for (let i = 0; i < 7; i++) part(spine, box(scene, 0.06, 0.006, 0.006), seam[i + 1], Z.cord ?? Z.rag).rotation.z = 0.3;
  for (const sx of [-1, 1]) part(spine, ball(scene, 0.16, 8), V(sx * 0.27, 0.58, 0), S.bskin).scaling.set(1, 0.8, 0.9);
  part(neck, limb(scene, 'blNeck', 0.1, 0.07, 0.09, { tess: 10 }), V(0, 0.0, 0.02), S.bskin);
  // a small head sunk between the shoulders, puffy, slack-mouthed
  const skull = part(head, ball(scene, 0.23, 14), V(0, 0.07, 0.02), S.bskin);
  deform(skull, (x, y, z) => [x * 1.05, y * 0.95 + (y < 0 ? y * 0.15 : 0), z]);
  for (const sx of [-1, 1]) {
    const so = part(head, ball(scene, 0.04, 6), V(sx * 0.045, 0.09, 0.11), M.dark); so.scaling.z = 0.5;
    const eye = keep(part(head, ball(scene, 0.018, 6), V(sx * 0.045, 0.09, 0.122), S.bEye));
    sk.eyes.push(eye); if (glow) glow.addIncludedOnlyMesh(eye);
  }
  const jaw = keep(part(head, ball(scene, 0.15, 10), V(0, -0.02, 0.02), S.bskin));
  deform(jaw, (x, y, z) => [x * 1.0, y * 0.45, z * 0.9 + 0.04]);
  part(jaw, box(scene, 0.07, 0.02, 0.02), V(0, 0.02, 0.1), M.dark);
  N.jaw = jaw;
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side];
    part(sh, limb(scene, 'blUpper', 0.3, 0.07, 0.055, { bulge: 0.12, tess: 9 }), V(0, -0.15, 0), S.bskin);
    part(el, ball(scene, 0.08, 7), V(0, 0, 0), S.bskin);
    part(el, limb(scene, 'blFore', 0.27, 0.06, 0.045, { bulge: 0.15, tess: 9 }), V(0, -0.14, 0), S.bskin);
    const palm = part(el, ball(scene, 0.11, 8), V(0, -0.3, 0.01), S.bskin); palm.scaling.set(1, 0.9, 0.55);
    fingers(scene, el, S.bskin, { y: -0.33, width: 0.07, len: 0.06, r: 0.014, curl: 0.5, z: 0.015 });
  }
  for (const side of ['L', 'R']) {
    const hp = N['hip' + side], kn = N['knee' + side];
    part(hp, limb(scene, 'blThigh', 0.46, 0.1, 0.075, { bulge: 0.1, tess: 10 }), V(0, -0.225, 0), S.bskin);
    part(kn, ball(scene, 0.1, 7), V(0, 0, 0.01), S.bskin);
    part(kn, limb(scene, 'blShin', 0.42, 0.075, 0.06, { tess: 9 }), V(0, -0.22, 0), Z.rag);
    const foot = part(kn, ball(scene, 0.15, 8), V(0, -0.45, 0.04), S.bskin); foot.scaling.set(0.8, 0.45, 1.4);
  }
}

// ------------------------------------------------------------------ the necromancer
// sk.orb: the glowing orb on the staff (also where spells leave from)
export function buildNecro(scene, M, sk, glow) {
  const S = bestMats(scene), N = sk.nodes, { hips, spine, neck, head } = N;
  // robe: from the waist down to the ground, wide and ragged at the hem; a sash
  const skirt = part(hips, lathe(scene, 'nSkirt', 0.95, t => 0.17 + 0.17 * t * t, { tess: 18, steps: 14 }), V(0, -0.43, 0), S.robe);
  deform(skirt, (x, y, z) => [x * (1 + 0.04 * Math.sin(Math.atan2(x, z) * 7)), y < -0.42 ? -0.42 - (0.04 + ragged(Math.atan2(x, z) * 3 + sk.id, 0.04)) : y, z * 0.9]);
  part(hips, torus(scene, 0.36, 0.035), V(0, 0.05, 0), S.robeTrim).scaling.z = 0.75;
  part(hips, box(scene, 0.06, 0.4, 0.015), V(0.08, -0.18, 0.15), S.robeTrim).rotation.z = 0.1;
  const torso = part(spine, lathe(scene, 'nTorso', 0.64, t => 0.16 + 0.05 * smooth(0.0, 0.7, t), { tess: 14 }), V(0, 0.3, 0), S.robe);
  torso.scaling.z = 0.7;
  // a mantle over the shoulders, with a trim
  const mantle = part(spine, lathe(scene, 'nMantle', 0.24, t => 0.24 - 0.12 * (1 - t), { tess: 16 }), V(0, 0.52, 0), S.robe);
  deform(mantle, (x, y, z) => [x, y < -0.08 ? -0.08 - (0.03 + ragged(Math.atan2(x, z) * 4 + sk.id, 0.025)) : y, z * 0.8]);
  for (const sx of [-1, 1]) part(spine, ball(scene, 0.11, 8), V(sx * 0.18, 0.55, 0), S.robe).scaling.set(1, 0.8, 0.9);
  // a bone amulet
  part(spine, tube(scene, 'nCord', curve(V(-0.09, 0.6, 0.1), V(0, 0.4, 0.16), V(0.09, 0.6, 0.1), 8), 0.005, 4), null, S.staff);
  part(spine, ball(scene, 0.05, 6), V(0, 0.42, 0.165), M.bone).scaling.z = 0.6;
  part(neck, limb(scene, 'nNeck', 0.14, 0.035, 0.04, { tess: 8 }), V(0, 0.03, 0), M.bone);
  // a skull-like face deep in a hood; green eyes
  const face = part(head, ball(scene, 0.2, 14), V(0, 0.1, 0.0), M.bone);
  deform(face, (x, y, z) => [x * 0.86 * (1 - 0.25 * smooth(0, -0.08, y) * (z > 0 ? 1 : 0)), y * 1.05, z]);
  for (const sx of [-1, 1]) {
    const so = part(head, ball(scene, 0.052, 8), V(sx * 0.036, 0.11, 0.085), M.dark); so.scaling.z = 0.5;
    const eye = keep(part(head, ball(scene, 0.022, 6), V(sx * 0.036, 0.11, 0.098), S.nEye));
    sk.eyes.push(eye); if (glow) glow.addIncludedOnlyMesh(eye);
  }
  const jaw = keep(part(head, ball(scene, 0.12, 10), V(0, -0.03, 0), M.bone));
  deform(jaw, (x, y, z) => [x * (1 - 0.35 * smooth(-0.02, 0.06, z)), y * 0.35, z * 0.8 + 0.04]);
  N.jaw = jaw;
  const hood = part(head, ball(scene, 0.32, 16), V(0, 0.12, -0.02), S.robe);
  deform(hood, (x, y, z) => {
    let nz = z, ny = y * 1.1;
    if (z > 0.02) nz = 0.02 + (z - 0.02) * 0.35 + 0.05 * smooth(0.06, 0.16, y);       // the opening
    return [x * (z > 0.05 ? 1.08 : 1), ny + 0.03 * smooth(0, -0.15, z), nz];
  });
  part(head, MeshBuilder.CreateDisc('nHoodIn', { radius: 0.11, tessellation: 14 }, scene), V(0, 0.1, 0.06), M.dark).scaling.y = 1.2;
  // sleeves flaring wide at the wrist; bone hands
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side];
    part(sh, limb(scene, 'nUpper', 0.3, 0.06, 0.07, { tess: 10 }), V(0, -0.15, 0), S.robe);
    const sl = part(el, lathe(scene, 'nSleeve', 0.28, t => 0.065 + 0.07 * t * t, { tess: 12 }), V(0, -0.13, 0), S.robe);
    deform(sl, (x, y, z) => [x, y < -0.12 ? -0.12 - (0.02 + ragged(Math.atan2(x, z) * 3 + (side === 'L' ? 1 : 2), 0.025)) : y, z]);
    part(el, box(scene, 0.045, 0.035, 0.022), V(0, -0.3, 0.004), M.bone);
    fingers(scene, el, M.bone, { y: -0.315, width: 0.042, len: 0.08, r: 0.0065, curl: side === 'L' ? 1.2 : 0.4 });
  }
  // the staff in the left hand: a gnarled shaft, a skull on top, the orb held in its jaws
  const st = node(scene, 'nStaffN', N.elbowL, V(0, -0.33, 0.02), V(Math.PI / 2, 0, 0));
  const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(V(Math.sin(t * 9) * 0.012, -0.7 + t * 1.7, Math.cos(t * 7) * 0.01)); }
  part(st, tube(scene, 'nShaft', pts, t => 0.02 + 0.006 * Math.sin(t * 30), 6), null, S.staff);
  const sk2 = part(st, ball(scene, 0.12, 10), V(0, 1.06, 0), M.bone); sk2.scaling.set(0.85, 1, 1);
  for (const sx of [-1, 1]) part(st, ball(scene, 0.035, 6), V(sx * 0.025, 1.08, 0.045), M.dark);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; part(st, tube(scene, 'nClaw', curve(V(Math.cos(a) * 0.04, 1.1, Math.sin(a) * 0.04), V(Math.cos(a) * 0.09, 1.18, Math.sin(a) * 0.09), V(Math.cos(a) * 0.03, 1.26, Math.sin(a) * 0.03), 5), t => 0.012 * (1 - t * 0.7), 4), null, S.staff); }
  const orb = keep(part(st, ball(scene, 0.09, 10), V(0, 1.19, 0), S.orb));
  if (glow) glow.addIncludedOnlyMesh(orb);
  sk.orb = orb;
  // legs under the robe (seen when it strides)
  for (const side of ['L', 'R']) {
    const hp = N['hip' + side], kn = N['knee' + side];
    part(hp, limb(scene, 'nThigh', 0.45, 0.06, 0.045, { tess: 8 }), V(0, -0.225, 0), S.robe);
    part(kn, limb(scene, 'nShin', 0.42, 0.045, 0.035, { tess: 8 }), V(0, -0.22, 0), S.robe);
    const foot = part(kn, ball(scene, 0.11, 8), V(0, -0.45, 0.04), S.staff); foot.scaling.set(0.7, 0.45, 1.4);
  }
}

// ------------------------------------------------------------------ iron armour for the older kinds
// a helmet on the head and a breastplate with pauldrons on the torso; each its own joint, so a battered-off piece
// can fly away as debris: sk.plates = { head, torso }
const HEAD_R = { skeleton: 0.125, archer: 0.125, zombie: 0.14, ghoul: 0.13, goblin: 0.14, brute: 0.145, orc: 0.145, bandit: 0.13, bowman: 0.13 };
export function addArmor(scene, M, sk) {
  const G = gearMats(scene), N = sk.nodes, k = sk.kind;
  const r = HEAD_R[k] || 0.13;
  const helm = node(scene, 'armHelm', N.head, V(0, 0.1, 0));
  // a rounded helm with a brow band, a nasal guard and cheek pieces
  const dome = part(helm, half(scene, r * 2.18, 16), V(0, 0.005, -0.005), G.iron);
  dome.scaling.set(1, 1.08, 1.06);
  part(helm, torus(scene, r * 2.15, 0.016, 20), V(0, 0.005, -0.005), G.iron).scaling.z = 1.06;
  part(helm, box(scene, 0.022, 0.11, 0.012), V(0, -0.03, r * 1.04), G.iron).rotation.x = -0.12;
  for (const sx of [-1, 1]) part(helm, box(scene, 0.012, 0.1, r * 0.9), V(sx * r * 0.98, -0.05, r * 0.25), G.iron);
  part(helm, cone(scene, 0.06, 0.03, 6), V(0, r * 1.12, -0.005), G.iron);
  const plate = node(scene, 'armPlate', N.spine, V(0, 0, 0));
  const wide = k === 'brute' ? 1.3 : k === 'orc' ? 1.18 : k === 'goblin' ? 0.9 : k === 'zombie' ? 1.12 : 1;
  const cuir = part(plate, lathe(scene, 'armCuir', 0.42, t => (0.15 + 0.06 * smooth(0, 0.8, t)) * wide, { tess: 16, round: 0.3 }), V(0, 0.38, 0.005), G.iron);
  cuir.scaling.z = 0.78;
  deform(cuir, (x, y, z) => [x, y, z + (z > 0 ? 0.015 * Math.cos(x * 9) : 0)]);
  part(plate, tube(scene, 'armRidge', [V(0, 0.2, 0.21 * wide * 0.78 + 0.008), V(0, 0.56, 0.17 * wide * 0.78 + 0.008)], 0.009, 5), null, G.iron);
  for (const sx of [-1, 1]) {
    const p = part(plate, half(scene, 0.2 * wide, 10), V(sx * 0.2 * wide, 0.57, 0), G.iron);
    p.rotation.z = -sx * 0.5; p.scaling.set(1, 0.6, 1);
    part(plate, half(scene, 0.15 * wide, 10), V(sx * 0.22 * wide, 0.52, 0), G.iron).rotation.z = -sx * 0.7;
  }
  for (let i = 0; i < 2; i++) part(plate, torus(scene, 0.32 * wide, 0.012, 16), V(0, 0.18 - i * 0.045, 0), G.brass).scaling.z = 0.8;
  sk.plates = { head: helm, torso: plate };
}

// ------------------------------------------------------------------ the Golden Knight
// sk.blade: the greatsword's joint (in the right hand); sk.bladeMesh: its steel, which catches fire in the second phase
export function buildKnight(scene, M, sk, glow) {
  const S = bestMats(scene), N = sk.nodes, { hips, spine, neck, head } = N;
  // faulds: three overlapping bands round the hips, a mail skirt below, a crimson tabard front and back
  for (let i = 0; i < 3; i++) part(hips, lathe(scene, 'kFauld', 0.08, t => 0.2 + 0.025 * i + 0.015 * t, { tess: 18, round: 0.2 }), V(0, 0.02 - i * 0.065, 0), i % 2 ? S.giltD : S.gilt).scaling.z = 0.78;
  part(hips, lathe(scene, 'kMailSkirt', 0.22, t => 0.24 + 0.03 * t, { tess: 18 }), V(0, -0.24, 0), S.mail).scaling.z = 0.8;
  for (const [z, s] of [[0.2, 1], [-0.2, -1]]) {
    const tab = part(hips, box(scene, 0.22, 0.6, 0.012), V(0, -0.26, z), S.crimson);
    deform(tab, (x, y, zz) => [x * (1 - 0.2 * smooth(0.2, -0.3, y)), y, zz + s * 0.012 * Math.cos(x * 20) + s * 0.03 * smooth(0, -0.3, y)]);
    part(hips, box(scene, 0.23, 0.02, 0.016), V(0, -0.56, z + s * 0.012), S.gilt);
  }
  // cuirass: a broad chest with a central ridge and a plackart; a gorget at the neck
  const cuir = part(spine, lathe(scene, 'kCuir', 0.62, t => 0.19 + 0.08 * smooth(0.0, 0.75, t) - 0.03 * smooth(0.9, 1, t), { tess: 22, round: 0.3 }), V(0, 0.31, 0), S.gilt);
  cuir.scaling.z = 0.74;
  deform(cuir, (x, y, z) => [x, y, z + (z > 0 ? 0.03 * Math.exp(-((x / 0.04) ** 2)) + 0.02 * bump(Math.abs(x), y, z, 0.1, 0.12, 0.2, 0.12) : 0)]);
  part(spine, lathe(scene, 'kPlack', 0.2, t => 0.205 + 0.01 * t, { tess: 20, round: 0.2 }), V(0, 0.08, 0.008), S.giltD).scaling.z = 0.76;
  for (let i = 0; i < 3; i++) part(spine, torus(scene, 0.27 - i * 0.025, 0.018, 18), V(0, 0.61 + i * 0.03, 0), S.gilt).scaling.z = 0.85;
  // a lion's face embossed on the chest
  const lion = part(spine, ball(scene, 0.11, 10), V(0, 0.4, 0.21), S.giltD); lion.scaling.set(1, 1.05, 0.35);
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; part(spine, cone(scene, 0.04, 0.025, 4), V(Math.cos(a) * 0.065, 0.4 + Math.sin(a) * 0.065, 0.205), S.gilt).rotation.set(Math.PI / 2, 0, a - Math.PI / 2); }
  // a crimson cape from the shoulders to the calves, hanging in folds
  const cape = part(spine, box(scene, 0.62, 1.35, 0.02), V(0, -0.1, -0.23), S.crimson);
  deform(cape, (x, y, z) => [x * (1 + 0.25 * smooth(0.6, -0.6, y)), y, z - 0.03 * Math.cos(x * 14) * smooth(0.5, -0.4, y) - 0.06 * smooth(0.3, -0.6, y)]);
  for (const sx of [-1, 1]) part(spine, ball(scene, 0.07, 8), V(sx * 0.22, 0.57, -0.17), S.gilt);
  part(neck, limb(scene, 'kNeck', 0.14, 0.07, 0.08, { tess: 12 }), V(0, 0.02, 0), S.mail);
  // the great helm: flat-topped, a visor slit with eyes burning inside, breaths, a crown of points and a crimson plume
  const helm = part(head, lathe(scene, 'kHelm', 0.3, t => 0.125 + 0.012 * Math.sin(t * Math.PI) - 0.015 * smooth(0.85, 1, 1 - t), { tess: 22, round: 0.15 }), V(0, 0.1, 0), S.gilt);
  helm.scaling.z = 1.08;
  deform(helm, (x, y, z) => [x, y, z + (z > 0 ? 0.03 * Math.exp(-((x / 0.03) ** 2)) * smooth(-0.15, 0.05, y) : 0)]);
  part(head, box(scene, 0.21, 0.022, 0.03), V(0, 0.13, 0.135), M.dark);
  part(head, box(scene, 0.02, 0.1, 0.02), V(0, 0.07, 0.15), S.giltD);
  for (const sx of [-1, 1]) {
    const eye = keep(part(head, ball(scene, 0.022, 6), V(sx * 0.045, 0.13, 0.126), S.kEye));
    eye.scaling.set(1.6, 0.6, 0.6); sk.eyes.push(eye); if (glow) glow.addIncludedOnlyMesh(eye);
    for (let i = 0; i < 3; i++) part(head, box(scene, 0.01, 0.006, 0.02), V(sx * (0.04 + i * 0.022), 0.03, 0.128 - i * 0.008), M.dark);
  }
  part(head, torus(scene, 0.25, 0.022, 22), V(0, 0.255, 0), S.giltD).scaling.z = 1.08;
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; part(head, cone(scene, 0.07, 0.04, 4), V(Math.sin(a) * 0.12, 0.29, Math.cos(a) * 0.13), S.gilt); }
  const plume = []; for (let i = 0; i <= 10; i++) { const t = i / 10; plume.push(V(0, 0.27 + Math.sin(t * 2.4) * 0.14, 0.02 - t * 0.38)); }
  part(head, tube(scene, 'kPlume', plume, t => 0.03 * (1 - t * 0.7) + 0.02 * Math.sin(t * Math.PI), 8), null, S.plume).scaling.x = 0.55;
  N.jaw = node(scene, 'kJaw', head);
  // arms: layered pauldrons, rerebrace, couter, vambrace and gauntlets
  for (const side of ['L', 'R']) {
    const sh = N['shoulder' + side], el = N['elbow' + side], sx = side === 'L' ? -1 : 1;
    for (let i = 0; i < 3; i++) {
      const p = part(sh, half(scene, 0.3 - i * 0.05, 14), V(sx * 0.03, 0.04 - i * 0.065, 0), i % 2 ? S.giltD : S.gilt);
      p.scaling.set(1, 0.62, 1.05); p.rotation.z = -sx * (0.25 + i * 0.12);
    }
    part(sh, cone(scene, 0.09, 0.05, 5), V(sx * 0.07, 0.12, 0), S.gilt).rotation.z = -sx * 0.4;
    part(sh, limb(scene, 'kRere', 0.28, 0.07, 0.06, { tess: 12 }), V(0, -0.16, 0), S.mail);
    part(sh, lathe(scene, 'kRereP', 0.2, t => 0.068 - 0.006 * t, { tess: 12, round: 0.2 }), V(0, -0.17, 0), S.gilt);
    const couter = part(el, ball(scene, 0.11, 10), V(0, 0, -0.01), S.gilt); couter.scaling.z = 0.8;
    part(el, cone(scene, 0.05, 0.06, 5), V(0, 0, -0.07), S.giltD).rotation.x = -Math.PI / 2;
    part(el, lathe(scene, 'kVam', 0.24, t => 0.058 - 0.014 * t, { tess: 12, round: 0.2 }), V(0, -0.14, 0), S.gilt);
    part(el, lathe(scene, 'kCuff', 0.07, t => 0.064 + 0.01 * t, { tess: 12, round: 0.1 }), V(0, -0.255, 0), S.giltD);
    const palm = part(el, box(scene, 0.085, 0.08, 0.05), V(0, -0.31, 0.006), S.gilt); palm.rotation.x = 0.1;
    fingers(scene, el, S.giltD, { y: -0.34, width: 0.065, len: 0.085, r: 0.013, curl: side === 'R' ? 1.25 : 0.6, z: 0.016 });
  }
  // legs: cuisses, knee cops with a fan, greaves, pointed sabatons
  for (const side of ['L', 'R']) {
    const hp = N['hip' + side], kn = N['knee' + side], sx = side === 'L' ? -1 : 1;
    part(hp, limb(scene, 'kCuisse', 0.44, 0.085, 0.068, { bulge: 0.06, tess: 12 }), V(0, -0.22, 0), S.gilt);
    const poleyn = part(kn, ball(scene, 0.12, 10), V(0, 0, 0.02), S.gilt); poleyn.scaling.set(0.95, 0.9, 0.85);
    part(kn, half(scene, 0.11, 8), V(sx * 0.055, 0, 0.0), S.giltD).rotation.z = -sx * Math.PI / 2;
    part(kn, lathe(scene, 'kGreave', 0.4, t => 0.06 + 0.012 * Math.exp(-(((t - 0.25) / 0.2) ** 2)) - 0.01 * t, { tess: 12, round: 0.2 }), V(0, -0.22, 0), S.gilt);
    const sab = part(kn, ball(scene, 0.16, 10), V(0, -0.455, 0.055), S.gilt); sab.scaling.set(0.62, 0.42, 1.6);
    deform(sab, (x, y, z) => [x * (1 - 0.5 * smooth(0.0, 0.08, z)), y, z]);
    for (let i = 0; i < 3; i++) part(kn, torus(scene, 0.09, 0.008, 10), V(0, -0.445, 0.02 + i * 0.03), S.giltD).scaling.set(0.7, 1, 0.5);
  }
  // the greatsword: 1.45 m of steel (2.2 m at the knight's size), a wide guard curling towards the blade, a long grip,
  // a gilt pommel. Built along +y in its own joint, which points it forward out of the right fist.
  const bl = node(scene, 'kBladeN', N.elbowR, V(0, -0.34, 0.02), V(-Math.PI / 2, 0, 0));
  const G = gearMats(scene);
  part(bl, lathe(scene, 'kGrip', 0.34, t => 0.022 + 0.003 * Math.sin(t * Math.PI * 4), { tess: 10, round: 0.1 }), V(0, 0.0, 0), G.dleather);
  const pom = part(bl, ball(scene, 0.07, 10), V(0, -0.2, 0), S.gilt); pom.scaling.set(1, 1.2, 0.7);
  const gq = []; for (let i = 0; i <= 14; i++) { const x = -0.26 + i / 14 * 0.52; gq.push(V(x, 0.18 + 0.05 * (x / 0.26) ** 4, 0)); }
  part(bl, tube(scene, 'kGuard', gq, t => 0.016 + 0.01 * Math.cos((t - 0.5) * Math.PI), 8), null, S.gilt);
  for (const sx of [-1, 1]) part(bl, ball(scene, 0.045, 8), V(sx * 0.265, 0.235, 0), S.gilt);
  part(bl, ball(scene, 0.07, 10), V(0, 0.18, 0), S.giltD).scaling.set(1, 0.7, 0.55);
  const B = [[0.2, 0.12, 0.03, 0], [0.32, 0.12, 0.028, 0], [0.36, 0.13, 0.026, 0.5], [0.8, 0.125, 0.023, 0.6], [1.2, 0.11, 0.02, 0.5],
    [1.45, 0.09, 0.017, 0.2], [1.58, 0.06, 0.013, 0], [1.66, 0.02, 0.006, 0], [1.69, 0.002, 0.001, 0]];
  const steel = keep(part(bl, loft(scene, 'kBlade', B.map(([t, w, th, f]) => ({ t, pts: bladeSection(w, th, { sharp: 0.55, fuller: f, n: 20 }) })), { axis: 'y' }), null, S.blade));
  // gold filigree down the ricasso
  for (const sx of [-1, 1]) part(bl, tube(scene, 'kFil', curve(V(sx * 0.04, 0.21, 0.016), V(sx * 0.055, 0.27, 0.016), V(0, 0.33, 0.016), 5), 0.004, 4), null, S.gilt);
  sk.blade = bl; sk.bladeMesh = steel;
  // the knight's blade glows in the second phase; it is lit by its own material so it can be switched per knight
  steel.material = S.blade.clone('kBlade' + sk.id);
  if (glow) glow.addIncludedOnlyMesh(steel);
  steel.material.emissiveColor = new Color3(0, 0, 0);
}

// ------------------------------------------------------------------ the cave bat (its own rig)
// sk.nodes: body (it flies: the body is the root of everything, at the height of sk.hop above the floor), head, jaw,
// wingL/wingR (shoulders, zones armL/armR) each with a wrist (the outer wing folds there), footL/footR (zones legL/legR)
// a flat polygon (points in the node's x-z plane, y up), both sides, as one mesh
function sheet(scene, name, pts, sag = 0) {
  const pos = [], idx = [], nrm = [], uv = [];
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  pos.push(cx, -sag, cz); nrm.push(0, 1, 0); uv.push(0.5, 0.5);
  for (const [x, z] of pts) { pos.push(x, 0, z); nrm.push(0, 1, 0); uv.push(x, z); }
  for (let i = 1; i <= pts.length; i++) idx.push(0, i, i % pts.length + 1);
  const m = new Mesh(name, scene), vd = new VertexData();
  vd.positions = pos; vd.indices = idx; vd.normals = nrm; vd.uvs = uv; vd.applyToMesh(m);
  return m;
}
export function buildBat(scene, M, sk, glow, hitbox) {
  const S = bestMats(scene), root = sk.root, N = sk.nodes;
  const body = node(scene, 'batBody', root, V(0, 0, 0));
  const head = node(scene, 'batHead', body, V(0, 0.02, 0.13));
  Object.assign(N, { body, head, hips: body, spine: body, neck: head });
  // a furry body, round chest and a short tapering rump
  const ch = part(body, ball(scene, 0.17, 12), V(0, 0, 0.02), S.fur); ch.scaling.set(1, 0.9, 1.2);
  const rump = part(body, ball(scene, 0.13, 10), V(0, -0.01, -0.09), S.fur); rump.scaling.set(0.9, 0.85, 1.3);
  for (let i = 0; i < 14; i++) {          // ruffled fur at the collar
    const a = i / 14 * Math.PI * 2;
    part(body, cone(scene, 0.04, 0.03, 4), V(Math.cos(a) * 0.075, Math.sin(a) * 0.065, 0.08), S.fur).rotation.set(Math.PI / 2 - 0.4, 0, a);
  }
  // the head: a pug snout with a leaf nose, big ears, red eyes; a jaw with fangs
  const hd = part(head, ball(scene, 0.11, 10), V(0, 0, 0), S.fur); hd.scaling.set(1, 0.9, 1.05);
  part(head, ball(scene, 0.06, 8), V(0, -0.008, 0.05), S.membrane).scaling.set(1, 0.8, 0.8);
  part(head, cone(scene, 0.03, 0.025, 4), V(0, 0.018, 0.075), S.membrane).rotation.x = -0.4;
  for (const sx of [-1, 1]) {
    const ear = part(head, cone(scene, 0.12, 0.07, 5), V(sx * 0.035, 0.07, -0.005), S.membrane);
    ear.rotation.set(-0.25, 0, -sx * 0.35); ear.scaling.z = 0.45;
    const e = keep(part(head, ball(scene, 0.022, 6), V(sx * 0.026, 0.017, 0.047), S.batEye)); sk.eyes.push(e); if (glow) glow.addIncludedOnlyMesh(e);
  }
  const jaw = node(scene, 'batJaw', head, V(0, -0.02, 0.03)); N.jaw = jaw;
  part(jaw, ball(scene, 0.05, 6), V(0, -0.005, 0.02), S.fur).scaling.set(1, 0.5, 1);
  for (const sx of [-1, 1]) part(jaw, cone(scene, 0.025, 0.008, 4), V(sx * 0.014, 0.01, 0.042), S.tooth).rotation.x = Math.PI;
  for (const sx of [-1, 1]) part(head, cone(scene, 0.03, 0.009, 4), V(sx * 0.016, -0.015, 0.06), S.tooth).rotation.x = Math.PI;
  // wings: an arm bone out to the wrist, fingers fanning back from it, a sagging membrane between them
  sk.wings = [];
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const sh = node(scene, 'batWing' + side, body, V(sx * 0.06, 0.03, 0.04));
    const wr = node(scene, 'batWrist' + side, sh, V(sx * 0.24, 0, 0.04));
    part(sh, tube(scene, 'batArm', [V(0, 0, 0), V(sx * 0.12, 0.015, 0.05), V(sx * 0.24, 0, 0.04)], 0.011, 5), null, S.membrane);
    part(sh, sheet(scene, 'batMemIn', [[0, 0.02], [sx * 0.24, 0.04], [sx * 0.2, -0.16], [sx * 0.08, -0.13], [0, -0.14]].map(([x, z]) => [x, z]), 0.02), null, S.membrane);
    const tips = [[sx * 0.3, 0.06], [sx * 0.33, -0.1], [sx * 0.2, -0.22], [sx * 0.04, -0.21]];
    for (const [x, z] of tips) part(wr, tube(scene, 'batFinger', [V(0, 0, 0), V(x * 0.5, 0.01, z * 0.5), V(x, 0, z)], t => 0.007 * (1 - t * 0.6), 4), null, S.membrane);
    part(wr, sheet(scene, 'batMemOut', [[0, 0.01], ...tips.map(([x, z], i) => [x, z]), [sx * -0.04, -0.2]], 0.03), null, S.membrane);
    part(wr, cone(scene, 0.035, 0.012, 4), V(0, 0.01, 0.02), S.tooth).rotation.x = Math.PI / 2;     // the thumb claw
    N['wing' + side] = sh; N['wrist' + side] = wr;
    sk.wings.push({ sh, wr, sx });
    (sk.hitboxes['arm' + side] ||= []).push(hitbox(scene, 'hbBatWing', sh, [0.26, 0.08, 0.22], V(sx * 0.13, 0, -0.04), 'arm' + side, sk), hitbox(scene, 'hbBatTip', wr, [0.3, 0.07, 0.3], V(sx * 0.15, 0, -0.07), 'arm' + side, sk));
  }
  // little hooked feet under the rump
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const ft = node(scene, 'batFoot' + side, body, V(sx * 0.03, -0.04, -0.14));
    part(ft, tube(scene, 'batLeg', [V(0, 0, 0), V(sx * 0.01, -0.03, -0.03), V(sx * 0.01, -0.02, -0.07)], 0.007, 4), null, S.membrane);
    for (let i = 0; i < 3; i++) part(ft, cone(scene, 0.02, 0.006, 3), V(sx * 0.01 + (i - 1) * 0.006, -0.02, -0.075), S.tooth).rotation.x = -2.2;
    N['foot' + side] = ft;
    sk.hitboxes['leg' + side] = [hitbox(scene, 'hbBatFoot', ft, [0.06, 0.06, 0.1], V(0, -0.02, -0.04), 'leg' + side, sk)];
  }
  sk.hitboxes.torso = [hitbox(scene, 'hbBatBody', body, [0.2, 0.17, 0.32], V(0, 0, -0.03), 'torso', sk)];
  sk.hitboxes.head = [hitbox(scene, 'hbBatHead', head, [0.13, 0.13, 0.13], V(0, 0.01, 0.01), 'head', sk)];
  sk.limbNode = { head, armL: N.wingL, armR: N.wingR, legL: N.footL, legR: N.footR };
}

// ------------------------------------------------------------------ the drowned eel (its own rig)
// A long pale body in a chain of segments (seg[0] behind the head, the last ones the tail), a wide head with a jaw of
// needle teeth, two thin webbed claws behind the head. The root sits on the bottom of the pool; the body floats
// just under the surface (main sets the height), and rears up out of the water to strike.
// Zones: head; torso = the front of the body; armL/armR = the claws; legL = the tail (from seg[3] back).
export function buildLurker(scene, M, sk, glow, hitbox) {
  const S = bestMats(scene), root = sk.root, N = sk.nodes;
  const body = node(scene, 'eelBody', root, V(0, 0.6, 0));
  const neck = node(scene, 'eelNeck', body, V(0, 0, 0.1));
  const head = node(scene, 'eelHead', neck, V(0, 0, 0.3));
  Object.assign(N, { body, head, neck, hips: body, spine: body });
  // the head: broad and flat, a hooked upper lip, eyes set high on the sides
  const sk1 = part(head, ball(scene, 0.34, 14), V(0, 0.02, 0.06), S.eel); sk1.scaling.set(1, 0.6, 1.35);
  deform(sk1, (x, y, z) => [x * (1 - 0.25 * smooth(0, 0.2, z)), y + 0.03 * smooth(-0.1, 0.2, z) * (y > 0 ? 1 : 0), z]);
  const top = part(head, ball(scene, 0.3, 12), V(0, 0.05, 0.02), S.eelBack); top.scaling.set(0.95, 0.35, 1.3);
  for (const sx of [-1, 1]) {
    const e = keep(part(head, ball(scene, 0.06, 8), V(sx * 0.12, 0.07, 0.12), S.eelEye)); sk.eyes.push(e); if (glow) glow.addIncludedOnlyMesh(e);
    part(head, ball(scene, 0.075, 8), V(sx * 0.12, 0.075, 0.115), S.eelBack).scaling.set(1, 0.5, 1.2);       // the brow over it
  }
  // teeth along the upper jaw
  for (let i = 0; i < 10; i++) { const a = (i / 9 - 0.5) * 2.2; part(head, cone(scene, 0.06, 0.016, 4), V(Math.sin(a) * 0.13, -0.035, 0.12 + Math.cos(a) * 0.14), S.tooth).rotation.x = Math.PI; }
  const jaw = node(scene, 'eelJaw', head, V(0, -0.04, -0.05)); N.jaw = jaw;
  const lj = part(jaw, ball(scene, 0.3, 12), V(0, -0.03, 0.12), S.eel); lj.scaling.set(0.9, 0.35, 1.3);
  part(jaw, ball(scene, 0.24, 10), V(0, 0.005, 0.13), S.mouth).scaling.set(0.85, 0.2, 1.25);
  for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.0; part(jaw, cone(scene, 0.05, 0.014, 4), V(Math.sin(a) * 0.11, 0.025, 0.14 + Math.cos(a) * 0.11), S.tooth); }
  for (const sx of [-1, 1]) part(jaw, tube(scene, 'eelBarbel', [V(sx * 0.09, -0.06, 0.2), V(sx * 0.12, -0.16, 0.18), V(sx * 0.1, -0.26, 0.12)], t => 0.01 * (1 - t * 0.8), 4), null, S.eelFin);
  // the body: segments shrinking towards the tail, a dark spotted back, a fin along the spine
  sk.segs = [];
  let parent = body;
  const n = 7;
  for (let i = 0; i < n; i++) {
    const r = 0.17 - i * 0.017, L = 0.42;
    const sg = node(scene, 'eelSeg' + i, parent, V(0, 0, i === 0 ? 0 : -L));
    const m = part(sg, ball(scene, r * 2, 12), V(0, 0, -L / 2), S.eel); m.scaling.set(1, 0.9, (L + r) / (r * 2) * 0.95);
    const bk = part(sg, ball(scene, r * 1.9, 10), V(0, r * 0.25, -L / 2), S.eelBack); bk.scaling.set(0.85, 0.55, (L + r) / (r * 2) * 0.9);
    for (let k = 0; k < 2; k++) part(sg, ball(scene, 0.04, 5), V((hash(i * 3 + k) - 0.5) * r, r * 0.75, -L * (0.25 + k * 0.5)), S.eel).scaling.y = 0.4;
    const fin = part(sg, MeshBuilder.CreatePlane('eelFin', { width: L, height: 0.12 + (i > 3 ? 0.04 : 0) }, scene), V(0, r * 0.9 + 0.05, -L / 2), S.eelFin); fin.rotation.y = Math.PI / 2;
    sk.segs.push(sg);
    if (i === 0) N.seg0 = sg;
    if (i === 3) N.tail = sg;
    parent = sg;
  }
  // a fan of fin at the end of the tail
  part(sk.segs[n - 1], MeshBuilder.CreatePlane('eelTailFin', { width: 0.4, height: 0.35 }, scene), V(0, 0.04, -0.6), S.eelFin).rotation.y = Math.PI / 2;
  // the claws: thin arms with webbed, hooked fingers
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const sh = node(scene, 'eelArm' + side, neck, V(sx * 0.13, -0.06, -0.05), V(0.3, sx * 0.6, 0));
    part(sh, limb(scene, 'eelArmL', 0.36, 0.035, 0.022, { tess: 7 }), V(0, 0, 0.18), S.eel, V(Math.PI / 2, 0, 0));
    const hand = node(scene, 'eelHand' + side, sh, V(0, 0, 0.36));
    for (let f = 0; f < 3; f++) { const a = (f - 1) * 0.4; part(hand, tube(scene, 'eelFinger', [V(0, 0, 0), V(Math.sin(a) * 0.06, -0.02, 0.07), V(Math.sin(a) * 0.08, -0.07, 0.1)], t => 0.009 * (1 - t * 0.7), 4), null, S.eel); }
    part(hand, sheet(scene, 'eelWeb', [[-0.07, 0.08], [0.07, 0.08], [0, 0]], 0), V(0, -0.03, 0), S.eelFin).rotation.x = -0.5;
    N['arm' + side] = sh;
    sk.hitboxes['arm' + side] = [hitbox(scene, 'hbEelArm', sh, [0.1, 0.1, 0.44], V(0, 0, 0.2), 'arm' + side, sk)];
  }
  sk.hitboxes.head = [hitbox(scene, 'hbEelHead', head, [0.34, 0.24, 0.44], V(0, 0, 0.08), 'head', sk)];
  sk.hitboxes.torso = [hitbox(scene, 'hbEelNeck', neck, [0.32, 0.3, 0.3], V(0, 0, 0.08), 'torso', sk), ...sk.segs.slice(0, 3).map(sg => hitbox(scene, 'hbEelBody', sg, [0.34, 0.32, 0.46], V(0, 0, -0.21), 'torso', sk))];
  sk.hitboxes.legL = sk.segs.slice(3).map(sg => hitbox(scene, 'hbEelTail', sg, [0.24, 0.24, 0.46], V(0, 0, -0.21), 'legL', sk));
  sk.hitboxes.legR = [];
  sk.limbNode = { head, armL: N.armL, armR: N.armR, legL: N.tail, legR: null };
}
