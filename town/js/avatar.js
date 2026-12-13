// A player as others see them (and as you see yourself in a mirror): a hooded adventurer, man or woman, sculpted
// rather than boxy: a real face under the hood, a shaped body in tunic and jerkin, a three-part cloak that swings,
// gloved hands, boots. A torch and crossbow, a shotgun, or a sword and shield; the weapon not in hand is carried.
// It moves like a person: breathes, shifts its weight, carries its weapon low until it aims or shoots, runs with
// its arms, keeps its feet on stairs and slopes, and tucks its legs in a jump.
import { MeshBuilder, TransformNode, StandardMaterial, Color3, Vector3, PointLight, Mesh, VertexData } from '../../vendor/babylon.js';
import { makeFlame } from './level.js';
import { makeSurface } from './textures.js';
import { V, deform, limb, lathe, tube, curve, bump, smooth, bake, loft } from './shapes.js';
import { gearMats, shieldFaceMat, buildCrossbow, buildBolt, buildSword, buildScabbard, buildShield, buildTorch, buildShotgun, buildPump, buildPumpSlide, PUMPG, buildRifle, buildMag, RIFLEG, buildPistol, buildPistolSlide, buildPistolMag, PISTOLG, buildFist, XBOW } from './gear.js';

export const COLORS = ['#3fb6a8', '#e6a03c', '#9a7ff0', '#e0607a', '#6cbf45', '#4f8fe6', '#d9cc4a', '#d9d4c8'];   // up to 8 players

let shared = null, clothTex = null;
function sharedMats(scene) {
  if (shared) return shared;
  const mk = (n, c, sp = 0.04) => { const m = new StandardMaterial(n, scene); m.diffuseColor = c; m.specularColor = new Color3(sp, sp, sp); m.maxSimultaneousLights = 10; return m; };
  shared = {
    skin: mk('avSkin', new Color3(0.78, 0.6, 0.47), 0.08),
    leather: mk('avLeather', new Color3(0.32, 0.2, 0.11), 0.12),
    dleather: mk('avLeatherD', new Color3(0.17, 0.11, 0.07), 0.1),
    sole: mk('avSole', new Color3(0.09, 0.06, 0.04), 0.05),
    linen: mk('avLinen', new Color3(0.55, 0.5, 0.42)),
    hair: mk('avHair', new Color3(0.2, 0.13, 0.08), 0.12),
    brass: mk('avBrass', new Color3(0.6, 0.45, 0.2), 0.5),
    steel: mk('avSteel', new Color3(0.5, 0.52, 0.55), 0.8),
    eye: mk('avEye', new Color3(0.05, 0.04, 0.03), 0.4),
    white: mk('avWhite', new Color3(0.8, 0.77, 0.72), 0.2),
    auburn: mk('avAuburn', new Color3(0.42, 0.17, 0.08), 0.15),
    lips: mk('avLips', new Color3(0.74, 0.27, 0.33), 0.3),
    iris: mk('avIris', new Color3(0.26, 0.38, 0.22), 0.6),       // hers: green
    irisM: mk('avIrisM', new Color3(0.32, 0.21, 0.12), 0.6),     // his: brown
    lash: mk('avLash', new Color3(0.05, 0.035, 0.03), 0.15),
  };
  shared.skin.emissiveColor = new Color3(0.05, 0.025, 0.018);       // a little warmth where the light doesn't reach
  // woven and grained surfaces, with normal maps (the colours brighten to make up for the texture's grey)
  const tex = (m, kind, tile, level = 0.8) => {
    const t = makeSurface(scene, kind, { tile, strength: 3 });
    m.diffuseTexture = t.diffuse; m.bumpTexture = t.normal; m.bumpTexture.level = level; m.diffuseColor = m.diffuseColor.scale(1.25);
  };
  tex(shared.leather, 'leather', 3); tex(shared.dleather, 'leather', 3); tex(shared.sole, 'leather', 2);
  tex(shared.linen, 'cloth', 5, 0.6); tex(shared.hair, 'hair', 2, 0.7); tex(shared.auburn, 'hair', 2, 0.7);
  clothTex = makeSurface(scene, 'cloth', { tile: 6, strength: 3 });
  return shared;
}

// smooth piecewise profile through [t, r] keys
const profile = keys => t => {
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) {
    const [t0, r0] = keys[i - 1], [t1, r1] = keys[i];
    return r0 + (r1 - r0) * smooth(t0, t1, t);
  }
  return keys[keys.length - 1][1];
};

// two-bone leg: how to bend hip and knee so the foot rises by s metres (thigh a, shin b, current knee bend k)
function legIK(k, s, a = 0.43, b = 0.465) {
  if (Math.abs(s) < 0.002) return [0, 0];
  const L = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(k));
  const L2 = Math.max(0.4, Math.min(a + b - 0.001, L - s));
  const k2 = Math.acos(Math.max(-1, Math.min(1, (L2 * L2 - a * a - b * b) / (2 * a * b))));
  const al = Math.atan2(b * Math.sin(k), a + b * Math.cos(k)), al2 = Math.atan2(b * Math.sin(k2), a + b * Math.cos(k2));
  return [-(al2 - al), k2 - k];
}

// the front surface of a mesh (in its parent's frame): a function giving the largest z at (x, y), found
// by dropping a line along z through its triangles
function surfaceZ(mesh) {
  const p = mesh.getVerticesData('position'), ix = mesh.getIndices(), o = mesh.position, sc = mesh.scaling;
  const P = i => [p[i * 3] * sc.x + o.x, p[i * 3 + 1] * sc.y + o.y, p[i * 3 + 2] * sc.z + o.z];
  return (x, y) => {
    let best = -1;
    for (let t = 0; t < ix.length; t += 3) {
      const a = P(ix[t]), b = P(ix[t + 1]), c = P(ix[t + 2]);
      if (a[2] < 0 && b[2] < 0 && c[2] < 0) continue;
      const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      best = Math.max(best, l1 * a[2] + l2 * b[2] + l3 * c[2]);
    }
    return best;
  };
}

export function createAvatar(scene, M, id, name, hud, { self = false, look = 'm', ground = null } = {}) {
  const S = sharedMats(scene);
  const F = look === 'f';   // woman: slimmer build, long braided hair, a belted tunic-dress
  const col = Color3.FromHexString(COLORS[id % COLORS.length]);
  const cloth = new StandardMaterial('cloak' + id + (self ? 's' : ''), scene);
  cloth.diffuseColor = col.scale(0.55 * 1.25); cloth.specularColor = new Color3(0.04, 0.04, 0.04); cloth.maxSimultaneousLights = 10;
  cloth.diffuseTexture = clothTex.diffuse; cloth.bumpTexture = clothTex.normal;
  const tunic = new StandardMaterial('tunic' + id + (self ? 's' : ''), scene);
  tunic.diffuseColor = col.scale(0.3).add(new Color3(0.12, 0.1, 0.08)).scale(1.25); tunic.specularColor = Color3.Black(); tunic.maxSimultaneousLights = 10;
  tunic.diffuseTexture = clothTex.diffuse; tunic.bumpTexture = clothTex.normal;

  // what they carry comes from gear.js, in the same materials as your own (the shield painted in their colour)
  const GM = gearMats(scene), faceMat = shieldFaceMat(scene, COLORS[id % COLORS.length]);

  const root = new TransformNode('avatar' + id, scene);
  const body = new TransformNode('abody', scene); body.parent = root;
  if (F) body.scaling.set(0.94, 0.96, 0.94);
  const mk = (m, mat, parent, pos, rot) => {
    m.parent = parent; m.material = mat; m.isPickable = false;
    if (pos) m.position.copyFrom(pos); if (rot) m.rotation.copyFrom(rot);
    return m;
  };
  const node = (n, parent, pos) => { const t = new TransformNode(n, scene); t.parent = parent; if (pos) t.position.copyFrom(pos); return t; };
  // a cloth surface rows x cols, seen from both sides, whose vertices are set each frame (pos: one side, then the other)
  const grid = (name, mat, parent, rows, cols) => {
    const n = rows * cols, idx = [], uv = [];
    for (let side = 0; side < 2; side++) {
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) uv.push(c / (cols - 1), r / (rows - 1));
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const i = side * n + r * cols + c, q = [i, i + 1, i + cols, i + 1, i + cols + 1, i + cols];
        if (side) [q[1], q[2], q[4], q[5]] = [q[2], q[1], q[5], q[4]];
        idx.push(...q);
      }
    }
    const m = new Mesh(name, scene);
    const vd = new VertexData(); vd.positions = new Float32Array(n * 6); vd.indices = idx; vd.uvs = uv; vd.normals = new Float32Array(n * 6);
    vd.applyToMesh(m, true);
    m.metadata = { keep: true }; m.alwaysSelectAsActiveMesh = true;
    mk(m, mat, parent);
    const g = { m, rows, cols, pos: vd.positions, nrm: vd.normals, idx,
      update() { VertexData.ComputeNormals(g.pos, g.idx, g.nrm); m.updateVerticesData('position', g.pos); m.updateVerticesData('normal', g.nrm); } };
    return g;
  };
  const sqr = (w, h, p = 0.5, n = 20) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, c = Math.cos(a), si = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** p * w / 2, Math.sign(si) * Math.abs(si) ** p * h / 2]; });
  const gadd = (m, k, p) => mk(m, k === 'face' ? faceMat : k === 'glove' ? S.leather : GM[k], p);
  const cyl = (n, h, top, bot, tess = 10) => MeshBuilder.CreateCylinder(n, { height: h, diameterTop: top, diameterBottom: bot, tessellation: tess }, scene);
  const box = (n, w, h, d) => MeshBuilder.CreateBox(n, { width: w, height: h, depth: d }, scene);
  const ball = (n, d, seg = 10) => MeshBuilder.CreateSphere(n, { diameter: d, segments: seg }, scene);
  const torus = (n, d, th, tess = 16) => MeshBuilder.CreateTorus(n, { diameter: d, thickness: th, tessellation: tess }, scene);

  // ---- hips and legs: trousers, knees, tall boots with a turned-down cuff, shaped feet on soles that roll at the
  // ankle; a skirt hangs from the hips (his tunic's, her long dress's) and the legs push it about as they walk
  const hips = node('ahips', body, V(0, 0.93, 0));
  mk(lathe(scene, 'apelvis', 0.22, profile([[0, 0.165], [0.5, F ? 0.2 : 0.18], [1, F ? 0.19 : 0.165]]), { tess: 18 }), tunic, hips, V(0, -0.02, 0)).scaling.z = 0.7;
  mk(torus('abelt', F ? 0.3 : 0.35, F ? 0.03 : 0.045, 24), S.leather, hips, V(0, 0.08, 0)).scaling.z = 0.72;
  mk(box('abuckle', F ? 0.04 : 0.06, F ? 0.035 : 0.05, 0.02), S.brass, hips, V(0, 0.08, F ? 0.118 : 0.13));
  mk(box('apouch', 0.09, 0.1, 0.05), S.dleather, hips, V(0.175, 0.0, 0.07)).rotation.y = -0.6;
  mk(ball('apouchflap', 0.09, 8), S.leather, hips, V(0.18, 0.04, 0.085)).scaling.set(1, 0.3, 0.65);
  const legs = {}, bs = F ? 0.88 : 1;    // her boots are smaller
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const hip = node('ahip' + side, hips, V(sx * (F ? 0.088 : 0.095), -0.06, 0));
    mk(limb(scene, 'athigh', 0.42, F ? 0.066 : 0.068, F ? 0.046 : 0.05, { bulge: F ? 0.1 : 0.08, at: 0.25, tess: 16 }), S.dleather, hip, V(0, -0.21, 0));
    const knee = node('aknee' + side, hip, V(0, -0.43, 0));
    mk(ball('akneem', F ? 0.09 : 0.1, 10), S.dleather, knee, V(0, 0, 0.008)).scaling.set(1, 1, 0.95);
    mk(limb(scene, 'ashin', 0.2, F ? 0.046 : 0.05, F ? 0.042 : 0.046, { tess: 14 }), S.dleather, knee, V(0, -0.1, 0));
    // the boot: swelling over the calf, narrowing to the ankle, a cuff turned down at the top
    mk(lathe(scene, 'aboot', 0.25, t => bs * (0.054 + 0.007 * Math.exp(-(((t - 0.3) / 0.22) ** 2)) - 0.01 * smooth(0.55, 1, t)), { tess: 16, steps: 12, round: 0.1 }), S.leather, knee, V(0, -0.31, 0));
    mk(lathe(scene, 'acuff', 0.055, t => bs * (0.066 - 0.008 * t), { tess: 16, steps: 3, round: 0.15 }), S.leather, knee, V(0, -0.2, 0));
    // the foot rolls at the ankle: heel and toe, a sole under it
    const ankle = node('aankle' + side, knee, V(0, -0.405, 0)); ankle.scaling.setAll(bs);
    const FT = [[-0.058, 0.046, 0.044, -0.012], [-0.048, 0.07, 0.066, -0.016], [0.0, 0.078, 0.066, -0.022], [0.06, 0.086, 0.054, -0.03], [0.11, 0.088, 0.044, -0.036], [0.15, 0.077, 0.036, -0.04], [0.175, 0.056, 0.028, -0.043], [0.19, 0.03, 0.018, -0.045]];
    mk(loft(scene, 'afoot', FT.map(([t, w, h, cy]) => ({ t, c: [0, cy], pts: sqr(w, h, 0.6) }))), S.leather, ankle);
    mk(loft(scene, 'asole', FT.map(([t, w]) => ({ t: t * 1.02, c: [0, -0.052], pts: sqr(w + 0.008, 0.016, 0.4) }))), S.sole, ankle);
    legs[side] = { hip, knee, ankle };
  }
  // the skirt: a ring of cloth from the hips, flaring to the hem with folds; rebuilt each frame (drawSkirt) so the
  // legs push it forward and back, it parts and lifts a little as they stride, and its hem lags behind turns
  const SK = F ? { len: 0.64, r0: 0.19, r1: 0.31, top: 0.03 } : { len: 0.36, r0: 0.178, r1: 0.22, top: 0.04 };
  const skirt = grid('askirt', tunic, hips, 13, 33);
  const skBase = [];
  for (let r = 0; r < skirt.rows; r++) {
    const t = r / (skirt.rows - 1), y = SK.top - SK.len * t, rad = SK.r0 + (SK.r1 - SK.r0) * Math.pow(t, 1.3);
    for (let c = 0; c < skirt.cols; c++) {
      const a = Math.PI + (c / (skirt.cols - 1)) * Math.PI * 2, fold = 1 + t * (0.035 * Math.sin(a * 10) + 0.015 * Math.sin(a * 17 + 1));
      skBase.push([Math.sin(a) * rad * fold, y, Math.cos(a) * rad * fold * 0.8]);
    }
  }
  const drawSkirt = (hl, hr, kl, kr, sway = 0) => {
    const legZ = (h, k, d) => -Math.sin(h) * Math.min(d, 0.43) - Math.sin(h + k) * Math.max(0, d - 0.43);
    const lift = (h, d) => (1 - Math.cos(h)) * Math.min(d, 0.43);
    const { pos, cols, rows } = skirt, n = rows * cols;
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1), d = Math.max(0, -0.06 - skBase[r * cols][1]) + 0.02;
      const zl = legZ(hl, kl, d), zr = legZ(hr, kr, d), ll = lift(hl, d), lr = lift(hr, d);
      const sw = sway * t * t, cs = Math.cos(sw), sn = Math.sin(sw), push = smooth(0, 0.14, d);
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c, [bx, by, bz] = skBase[i], wr = smooth(-0.13, 0.13, bx);
        const dz = (zl * (1 - wr) + zr * wr) * push;
        const x = bx * (1 + 0.3 * Math.abs(zl - zr) * t), z = bz + dz, y = by + (ll * (1 - wr) + lr * wr) * 0.6 * push;
        const k = i * 3;
        pos[k] = x * cs + z * sn; pos[k + 1] = y; pos[k + 2] = -x * sn + z * cs;
        pos[n * 3 + k] = pos[k]; pos[n * 3 + k + 1] = pos[k + 1]; pos[n * 3 + k + 2] = pos[k + 2];
      }
    }
    skirt.update();
  };
  drawSkirt(0, 0, 0, 0);

  // ---- torso: a shaped body. His: a tunic, a laced leather jerkin, a mantle round the shoulders. Hers: a dress
  // with a scooped neckline, the bust and a slim waist, a laced bodice, a capelet open at the front
  const torso = node('atorso', hips, V(0, 0.08, 0));
  const bodyProf = F ? profile([[0, 0.078], [0.1, 0.15], [0.28, 0.166], [0.45, 0.142], [0.7, 0.122], [1, 0.17]])
    : profile([[0, 0.09], [0.1, 0.195], [0.3, 0.205], [0.75, 0.165], [1, 0.172]]);
  // shapes in the torso's frame (Y is height in it): the chest, her bust, and the neckline (k 1 inside it)
  const chest = (x, Y, z) => {
    const ax = Math.abs(x), front = smooth(-0.02, 0.06, z);
    if (F) return (0.046 * bump(ax, Y, z, 0.064, 0.38, 0.16, 0.08) + 0.012 * bump(ax, Y, z, 0.03, 0.4, 0.16, 0.05)) * front;
    return 0.012 * bump(ax, Y, z, 0.075, 0.39, 0.17, 0.09) * front;
  };
  // her neckline: a U round the front, dipping to just above the bust, level round the back of the neck
  // (an edge height for each angle round the body, 0 at the front)
  const neckEdge = ph => 0.408 + 0.147 * Math.min(1, (Math.abs(ph) / 1.2) ** 2);
  const neckline = (x, Y, z) => {
    if (!F) return 0;
    const e = neckEdge(Math.atan2(x, z));
    return smooth(e - 0.005, e + 0.005, Y);
  };
  const tun = mk(lathe(scene, 'atunic', 0.56, bodyProf, { tess: F ? 48 : 32, steps: F ? 60 : 36 }), tunic, torso, V(0, 0.28, 0));
  tun.scaling.z = 0.66;
  deform(tun, (x, y, z) => {
    const Y = y + 0.28, k = neckline(x, Y, z);
    let nz = z + chest(x, Y, z);
    nz -= 0.012 * bump(Math.abs(x), y, z, 0.08, 0.12, -0.19, 0.08);                 // shoulder blades
    return [x * (1 - 0.09 * k), y, nz * (1 - 0.12 * k)];                            // inside the neckline the dress sinks under the skin
  });
  if (F) {
    // the skin of her chest and the cleavage, showing inside the neckline (the same shape, just inside the dress)
    const skinR = Y => (Y > 0.56 ? 0.042 + (bodyProf(0) - 0.045) * smooth(0.6, 0.56, Y) : bodyProf((0.56 - Y) / 0.56) - 0.003);   // up into the neck
    const skin = mk(lathe(scene, 'adecol', 0.25, t => skinR(0.6 - 0.25 * t), { tess: 32, steps: 22, round: 0.02 }), S.skin, torso, V(0, 0.475, 0));
    skin.scaling.z = 0.66;
    deform(skin, (x, y, z) => [x, y, z + chest(x, y + 0.475, z) - 0.006 * bump(Math.abs(x), y + 0.475, z, 0, 0.405, 0.15, 0.018)]);
    // a linen edging along the neckline (hides where the dress meets the skin), and a fine chain with a drop
    const onBody = (ph, Y, R, out) => {
      const x = R * Math.sin(ph), zl = R * Math.cos(ph);
      return V(x * (1 + out / R), Y, (zl + chest(x, Y, zl) + out * Math.cos(ph)) * 0.66);
    };
    const loop = (f, n = 72) => { const pts = []; for (let i = 0; i <= n; i++) pts.push(f(-Math.PI + (i / n) * 2 * Math.PI)); return pts; };
    mk(tube(scene, 'aneckhem', loop(ph => { const Y = neckEdge(ph); return onBody(ph, Y, bodyProf((0.56 - Y) / 0.56), 0.003); }), 0.0062, 8), S.linen, torso);
    const chainY = ph => 0.598 - 0.118 * Math.cos(ph / 2) ** 6;
    mk(tube(scene, 'achain', loop(ph => { const Y = chainY(ph); return onBody(ph, Y, skinR(Y), 0.0035); }), 0.0019, 5), S.brass, torso);
    const drop = mk(ball('adrop', 0.014, 10), S.brass, torso, onBody(0, chainY(0) - 0.012, skinR(chainY(0) - 0.012), 0.006));
    drop.scaling.set(0.8, 1.25, 0.55);
    // the laced bodice, from under the bust to the hips, pointed at the front
    const bod = mk(lathe(scene, 'abodice', 0.3, t => bodyProf(0.43 + t * 0.55) + 0.011, { tess: 28, steps: 14, round: 0.03 }), S.leather, torso, V(0, 0.168, 0));
    bod.scaling.z = 0.68;
    deform(bod, (x, y, z) => [x, y < -0.1 ? y - 0.045 * smooth(0.03, 0.12, z) * Math.max(0, 1 - Math.abs(x) / 0.1) * smooth(-0.1, -0.15, y) : y, z + 0.4 * chest(x, y + 0.168, z)]);
    for (let i = 0; i < 5; i++) {
      const y = 0.3 - i * 0.052, zf = (bodyProf((0.56 - y) / 0.56) + 0.011) * 0.68 + 0.003;
      for (const sx of [-1, 1]) mk(tube(scene, 'alace', [V(-sx * 0.022, y, zf), V(sx * 0.022, y - 0.04, zf)], 0.0032, 5), S.dleather, torso);
    }
    // the capelet: round the back and shoulders, open at the front
    const cap = mk(MeshBuilder.CreateLathe('acapelet', { shape: [V(0.22, -0.08, 0), V(0.205, -0.03, 0), V(0.17, 0.03, 0), V(0.12, 0.07, 0), V(0.095, 0.085, 0)], tessellation: 28, arc: 0.6, closed: false, sideOrientation: Mesh.DOUBLESIDE }, scene), cloth, torso, V(0, 0.56, -0.01));
    let cx = 0, cz = 0;
    { const p = cap.getVerticesData('position'); for (let i = 0; i < p.length; i += 3) { cx += p[i]; cz += p[i + 2]; } }
    cap.rotation.y = Math.PI - Math.atan2(cx, cz);    // its middle (where the vertices lean) to the back
    cap.scaling.set(0.95, 1, 0.74);
    for (const sx of [-1, 1]) mk(ball('aclasp', 0.026, 8), S.brass, torso, V(sx * 0.105, 0.6, 0.04)).scaling.z = 0.6;
  } else {
    const jerk = mk(lathe(scene, 'ajerkin', 0.42, t => bodyProf(0.12 + t * 0.73) + 0.012, { tess: 20, steps: 14, round: 0.05 }), S.leather, torso, V(0, 0.29, 0));
    jerk.scaling.z = 0.68;
    deform(jerk, (x, y, z) => {
      const open = z > 0 ? Math.max(0, 1 - Math.abs(x) / (0.03 + 0.04 * smooth(-0.05, 0.2, y))) : 0;   // a V opening at the front
      return [x, y, z - open * 0.03 + chest(x, y + 0.29, z)];
    });
    for (let i = 0; i < 4; i++) {
      const y = 0.42 - i * 0.065;
      for (const sx of [-1, 1]) mk(tube(scene, 'alace', [V(-sx * 0.03, y, 0.142), V(sx * 0.03, y - 0.05, 0.138)], 0.004, 4), S.dleather, torso);
    }
    mk(box('astrap', 0.05, 0.62, 0.03), S.dleather, torso, V(0, 0.3, 0.15), V(0, 0, 0.62));
    const mantle = mk(lathe(scene, 'amantle', 0.17, t => 0.11 + 0.15 * smooth(0, 1, t), { tess: 24, round: 0.05 }), cloth, torso, V(0, 0.55, -0.005));
    mantle.scaling.z = 0.74;
    mk(torus('acollar', 0.21, 0.04, 20), cloth, torso, V(0, 0.625, 0.0)).scaling.z = 0.8;
    mk(ball('aclasp', 0.04, 8), S.brass, torso, V(0, 0.6, 0.085)).scaling.z = 0.5;
  }
  // cloak: one continuous sheet hung from the shoulders, bent along its length by three hinges (cape, capeSegs),
  // so it swings and trails when they run, turn and jump without opening seams between panels.
  // Rebuilt each frame from the hinge angles (drawCloak); the cape node sits on the back, just behind the mantle.
  const cape = node('acape', torso, V(0, 0.58, -0.22));
  const capeSegs = [cape, node('acapeseg', cape), node('acapeseg', cape)];
  const CL = { len: 1.08, rows: 13, cols: 17, wrap: 1.3, hem: 0.045 };
  const capeW = t => 0.25 + 0.1 * t, capeD = t => 0.09 + 0.03 * t;   // half-width and curl depth, flaring to the hem
  const sheet = (name, mat, s0, s1, rows, out) => {
    const n = rows * CL.cols, idx = [], uv = [];
    for (let side = 0; side < 2; side++) {
      for (let r = 0; r < rows; r++) for (let c = 0; c < CL.cols; c++) uv.push(c / (CL.cols - 1), r / (rows - 1));
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < CL.cols - 1; c++) {
        const i = side * n + r * CL.cols + c, q = [i, i + 1, i + CL.cols, i + 1, i + CL.cols + 1, i + CL.cols];
        if (side) [q[1], q[2], q[4], q[5]] = [q[2], q[1], q[5], q[4]];   // the inside: same cloth, facing the body
        idx.push(...q);
      }
    }
    const m = new Mesh(name, scene);
    const vd = new VertexData(); vd.positions = new Float32Array(n * 6); vd.indices = idx; vd.uvs = uv; vd.normals = new Float32Array(n * 6);
    vd.applyToMesh(m, true);
    m.metadata = { keep: true }; m.alwaysSelectAsActiveMesh = true;
    mk(m, mat, cape);
    return { m, s0, s1, rows, out, pos: vd.positions, nrm: vd.normals, idx };
  };
  const cloakParts = [sheet('acloak', cloth, 0, CL.len, CL.rows, 0), sheet('ahem', S.dleather, CL.len - CL.hem, CL.len, 2, 0.004)];
  const drawCloak = () => {
    // bend along the length: hinge k's angle eases in around its segment's middle, so the sheet curves smoothly
    const seg = CL.len / 3, ax = [0, capeSegs[1].rotation.x, capeSegs[2].rotation.x], az = [0, capeSegs[1].rotation.z, capeSegs[2].rotation.z];
    const cum = (arr, sv) => { let t = 0; for (let k = 1; k < 3; k++) t += arr[k] * smooth(k * seg - seg * 0.5, k * seg + seg * 0.5, sv); return t; };
    const steps = 24, path = [];
    let x = 0, y = 0, z = 0;
    for (let i = 0; i <= steps; i++) {
      const sv = (i / steps) * CL.len; path.push([sv, x, y, z]);
      const th = cum(ax, sv + CL.len / steps / 2), ps = cum(az, sv + CL.len / steps / 2), d = CL.len / steps;
      x += Math.sin(ps) * d; y -= Math.cos(th) * Math.cos(ps) * d; z -= Math.sin(th) * Math.cos(ps) * d;
    }
    const at = sv => { const f = Math.min(steps - 1e-6, (sv / CL.len) * steps), i = Math.floor(f), u = f - i, A = path[i], B = path[i + 1];
      return [A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u, A[3] + (B[3] - A[3]) * u]; };
    for (const P of cloakParts) {
      const n = P.rows * CL.cols;
      for (let r = 0; r < P.rows; r++) {
        const sv = P.s0 + (P.s1 - P.s0) * (r / (P.rows - 1)), t = sv / CL.len, [px, py, pz] = at(sv);
        const W = capeW(t) + P.out, D = capeD(t) + P.out;
        for (let c = 0; c < CL.cols; c++) {
          const ph = (c / (CL.cols - 1) - 0.5) * 2 * CL.wrap, k = (r * CL.cols + c) * 3;
          P.pos[k] = px + W * Math.sin(ph); P.pos[k + 1] = py;
          P.pos[k + 2] = pz + D * (1 - Math.cos(ph));   // the middle on the cape line, the edges curling forward round the sides
          P.pos[n * 3 + k] = P.pos[k]; P.pos[n * 3 + k + 1] = P.pos[k + 1]; P.pos[n * 3 + k + 2] = P.pos[k + 2];
        }
      }
      VertexData.ComputeNormals(P.pos, P.idx, P.nrm);
      P.m.updateVerticesData('position', P.pos); P.m.updateVerticesData('normal', P.nrm);
    }
  };
  drawCloak();

  // quiver of bolts on the back
  const quiver = node('aquiver', cape, V(0.12, -0.26, -0.06)); quiver.rotation.z = -0.35;   // hung over the cloak (not inside it), moving with it
  mk(lathe(scene, 'aquivc', 0.42, t => 0.045 - 0.006 * t, { tess: 10, round: 0.1 }), S.leather, quiver);
  mk(torus('aqband', 0.095, 0.012, 10), S.brass, quiver, V(0, 0.18, 0));
  for (let i = 0; i < 5; i++) mk(box('afletch', 0.02, 0.07, 0.004), S.linen, quiver, V(-0.02 + (i % 3) * 0.02, 0.25, -0.015 + (i >> 1) * 0.02), V(0, i * 0.7, 0));

  // ---- head: a sculpted face, eyes, ears, hair (and a beard), all inside a deep hood
  const neck = node('aneck', torso, V(0, 0.62, 0.01));
  mk(limb(scene, 'aneckm', F ? 0.12 : 0.12, F ? 0.038 : 0.045, F ? 0.043 : 0.05, { tess: 14 }), S.skin, neck, V(0, F ? 0.025 : 0.03, 0));
  const head = node('ahead', neck, V(0, F ? 0.13 : 0.14, 0));
  const face = mk(ball('aface', 0.215, 28), S.skin, head, V(0, 0, 0.005));
  deform(face, (x, y, z) => {
    const ax = Math.abs(x), front = smooth(-0.05, 0.05, z);     // eases in, so there's no crease where the front starts
    let nx = x * (F ? 0.86 : 0.9), ny = y * (F ? 1.05 : 1.08), nz = z;
    if (F) {
      // a soft oval: full cheeks, a small rounded chin, a smooth brow, shallow eyes
      nx *= 1 - 0.36 * smooth(0.01, -0.105, y) * front;
      nx += Math.sign(x) * 0.009 * bump(ax, y, z, 0.058, -0.018, 0.065, 0.05);
      nz += 0.007 * bump(ax, y, z, 0.05, -0.02, 0.08, 0.04);                      // the apples of the cheeks
      nz += 0.008 * bump(ax, y, z, 0.0, -0.088, 0.075, 0.03);                     // chin
      nz += 0.004 * bump(ax, y, z, 0.0, 0.07, 0.085, 0.06);                       // rounded forehead
      nz -= 0.006 * bump(ax, y, z, 0.037, 0.02, 0.098, 0.025);                    // eyes
      nx *= 1 - 0.04 * bump(ax, y, z, 0.1, 0.03, 0.02, 0.05);
    } else {
      nx *= 1 - 0.22 * smooth(0.0, -0.1, y) * front;                              // jaw line narrows to the chin
      nz += 0.012 * bump(ax, y, z, 0.0, -0.085, 0.08, 0.045);                     // chin
      nx += Math.sign(x) * 0.01 * bump(ax, y, z, 0.07, 0.0, 0.06, 0.045);        // cheekbones
      nz += 0.01 * bump(ax, y, z, 0.04, 0.045, 0.095, 0.04);                      // brow
      nz -= 0.012 * bump(ax, y, z, 0.04, 0.02, 0.1, 0.028);                       // eye sockets
      nx *= 1 - 0.05 * bump(ax, y, z, 0.1, 0.03, 0.02, 0.05);                     // temples
    }
    return [nx, ny, nz];
  });
  if (F) {
    // a small nose with an upturned tip
    mk(tube(scene, 'anose', curve(V(0, 0.034, 0.094), V(0, 0.004, 0.107), V(0, -0.009, 0.111), 6), t => 0.0068 + 0.0035 * t * t, 10), S.skin, head);
    mk(ball('anosetip', 0.017, 10), S.skin, head, V(0, -0.008, 0.106)).scaling.set(1, 0.85, 0.9);
    mk(ball('anostril', 0.024, 8), S.skin, head, V(0, -0.014, 0.1)).scaling.set(1, 0.55, 0.6);
  } else {
    mk(tube(scene, 'anose', curve(V(0, 0.035, 0.093), V(0, 0.005, 0.112), V(0, -0.016, 0.118), 5), t => 0.011 + 0.007 * t * t, 8), S.skin, head);
    mk(ball('anostril', 0.036, 8), S.skin, head, V(0, -0.018, 0.103)).scaling.set(1, 0.55, 0.6);
  }
  for (const sx of [-1, 1]) {
    // eyes: the white, a coloured iris, the pupil and a glint; an upper lid line (with lashes flicking out at her
    // outer corners)
    const ex = sx * (F ? 0.037 : 0.038), ey = F ? 0.02 : 0.022, er = F ? 0.0155 : 0.013, ez = F ? 0.083 : 0.085;
    mk(ball('aeyew', er * 2, 10), S.white, head, V(ex, ey, ez));
    mk(ball('aeye', er * 1.25, 10), F ? S.iris : S.irisM, head, V(ex, ey, ez + er - 0.0035)).scaling.set(1, 1, 0.45);
    mk(ball('apupil', er * 0.55, 8), S.eye, head, V(ex, ey, ez + er - 0.0003)).scaling.set(1, 1, 0.4);
    mk(ball('aglint', 0.0035, 5), S.white, head, V(ex + 0.003, ey + 0.004, ez + er + 0.0004));
    const lid = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6, a = -1.25 + u * 2.5, lx = ex + sx * Math.sin(a) * er * 1.05, ly = ey + Math.cos(a) * er * (F ? 0.78 : 0.62);
      lid.push(V(lx, ly, ez + Math.sqrt(Math.max(0, er * er * 1.1 - (lx - ex) ** 2 - (ly - ey) ** 2 * 0.4)) + 0.0006));
    }
    if (F) lid.push(V(ex + sx * er * 1.45, ey + er * 0.42, ez + 0.002));      // the flick at the outer corner
    mk(tube(scene, 'alid', lid, t => (F ? 0.0028 : 0.0019) * (F ? 0.7 + 0.6 * Math.sin(Math.PI * Math.min(1, t * 1.15)) : 1), 6), S.lash, head);
    // brows: hers thin and arched, his heavy and straight
    if (F) mk(tube(scene, 'abrow', curve(V(sx * 0.016, 0.044, 0.099), V(sx * 0.04, 0.062, 0.1), V(sx * 0.064, 0.047, 0.087), 8), t => 0.0036 - 0.0018 * t, 6), S.auburn, head);
    else mk(tube(scene, 'abrow', curve(V(sx * 0.018, 0.045, 0.1), V(sx * 0.04, 0.05, 0.103), V(sx * 0.062, 0.042, 0.093), 4), 0.006, 5), S.hair, head);
    mk(ball('aear', F ? 0.046 : 0.052, 8), S.skin, head, V(sx * 0.098, 0.008, -0.004)).scaling.set(0.32, 1, 0.65);
    if (F) mk(ball('aearring', 0.016, 6), S.brass, head, V(sx * 0.1, -0.026, 0.0));
  }
  if (F) {
    // full lips laid on the face: an upper lip with a cupid's bow, a fuller lower lip, the corners turned up a
    // touch and a fine line between them. Each lip is a tube along the mouth, pressed flat against the face.
    const fz = surfaceZ(face);
    const lip = (name, mat, w, yc, r, dip = 0) => {
      const pts = [];
      for (let i = 0; i <= 14; i++) {
        const u = i / 14 * 2 - 1, x = u * w, y = yc(u) - dip * Math.exp(-((x / 0.0045) ** 2));
        pts.push(V(x, y, fz(x, y) - 0.0012));
      }
      const m = tube(scene, name, pts, r, 10);
      deform(m, (x, y, z) => { const s = fz(x, y) - 0.0012; return [x, y, s + (z - s) * (z > s ? 0.62 : 0.3)]; });
      return mk(m, mat, head);
    };
    lip('alipu', S.lips, 0.0215, u => -0.0388 - 0.0014 * u * u + 0.0016 * u ** 4, t => 0.0007 + 0.0043 * Math.sin(Math.PI * t) ** 0.7, 0.0007);
    lip('alipl', S.lips, 0.0195, u => -0.0482 + 0.0034 * u * u, t => 0.0007 + 0.0056 * Math.sin(Math.PI * t) ** 0.6);
    lip('amouth', S.lash, 0.022, u => -0.0432 + 0.0022 * u ** 4, t => 0.0006 + 0.0004 * Math.sin(Math.PI * t));
    // hair: a cap with a centre parting, a fringe swept to the sides, locks framing the face, hair down the back
    // and a braid over the right shoulder
    const cap = mk(ball('ahaircap', 0.23, 18), S.auburn, head, V(0, 0.012, -0.008));
    deform(cap, (x, y, z) => {
      if (z > 0.04 && y < 0.06) return [x * 0.9, y, z * 0.55];
      return [x, y - (y > 0.04 && z > -0.04 ? 0.005 * Math.exp(-((x / 0.008) ** 2)) : 0), z];
    });
    for (const sx of [-1, 1]) {
      mk(tube(scene, 'afringe', curve(V(sx * 0.004, 0.105, 0.07), V(sx * 0.045, 0.098, 0.096), V(sx * 0.082, 0.055, 0.082), 10), t => 0.016 * (1 - 0.55 * t), 10), S.auburn, head);
      mk(tube(scene, 'afringe2', curve(V(sx * 0.03, 0.11, 0.05), V(sx * 0.075, 0.085, 0.08), V(sx * 0.092, 0.03, 0.07), 10), t => 0.017 * (1 - 0.5 * t), 10), S.auburn, head);
      const lock = mk(tube(scene, 'alock', curve(V(sx * 0.082, 0.06, 0.06), V(sx * 0.1, -0.03, 0.075), V(sx * 0.088, -0.15, 0.045), 14), t => 0.019 * (1 - 0.5 * t) * (0.85 + 0.15 * Math.sin(t * 9)), 10), S.auburn, head);
      deform(lock, (x, y, z) => [sx * 0.092 + (x - sx * 0.092) * 0.6, y, z]);      // flat, lying against the cheek
    }
    const back = mk(ball('ahairback', 1, 14), S.auburn, head, V(0, -0.15, -0.075));
    deform(back, (x, y, z) => [x * 0.23 * (1 - 0.3 * (0.5 - y)), y * 0.46, z * 0.1 + 0.02 * Math.cos(x * 6)]);
    back.rotation.x = 0.14;
    mk(tube(scene, 'abraid', curve(V(0.07, -0.06, 0.02), V(0.14, -0.2, 0.08), V(0.15, -0.42, 0.12), 18), t => 0.028 * (1 - 0.45 * t) * (0.78 + 0.22 * Math.abs(Math.sin(t * 34))), 10), S.auburn, head);
    mk(lathe(scene, 'abraidtie', 0.025, () => 0.02, { tess: 10, round: 0.1 }), S.leather, head, V(0.15, -0.43, 0.12));
  } else {
    // short hair, a full beard round the jaw and a moustache
    const cap = mk(ball('ahaircap', 0.226, 16), S.hair, head, V(0, 0.014, -0.008));
    deform(cap, (x, y, z) => (z > 0.035 && y < 0.07 ? [x * 0.9, y, z * 0.5] : y < -0.02 && z > -0.06 ? [x * 0.9, y * 0.5, z * 0.8] : [x, y, z]));
    const beard = mk(ball('abeard', 0.2, 14), S.hair, head, V(0, -0.058, 0.03));
    deform(beard, (x, y, z) => [x * 0.88, y * 0.55 - 0.012 * smooth(0, 0.08, z), z * 0.78 + 0.008 * smooth(0, 0.08, z)]);
    mk(tube(scene, 'amous', curve(V(-0.03, -0.042, 0.1), V(0, -0.03, 0.118), V(0.03, -0.042, 0.1), 6), t => 0.007 * (0.6 + 0.4 * Math.sin(t * Math.PI)), 6), S.hair, head);
  }
  // hood: a sphere with its front opened up round the face, a point at the back, falling onto the shoulders
  const hood = mk(MeshBuilder.CreateSphere('ahood', { diameter: 0.29, segments: 16, arc: 0.7, sideOrientation: Mesh.DOUBLESIDE }, scene), cloth, head, V(0, 0.02, -0.015));
  // find which way the gap in the sphere's arc faces (the vertices' average points away from it) and turn it to the front
  let mx = 0, mz = 0;
  { const p = hood.getVerticesData('position'); for (let i = 0; i < p.length; i += 3) { const l = Math.hypot(p[i], p[i + 2]) || 1; mx += p[i] / l; mz += p[i + 2] / l; } }
  const turn = -Math.PI / 2 - Math.atan2(mz, mx), tc = Math.cos(turn), ts = Math.sin(turn);
  deform(hood, (x0, y, z0) => {
    const x = x0 * tc - z0 * ts, z = x0 * ts + z0 * tc;
    let nx = x, ny = y, nz = z;
    nz -= 0.035 * bump(x, y, z, 0, 0.1, -0.1, 0.09);                                   // point at the back
    ny += 0.02 * bump(x, y, z, 0, 0.1, -0.1, 0.09);
    if (y < -0.02) { const k = smooth(-0.02, -0.14, y); nx *= 1 + 0.35 * k; nz = nz * (1 + 0.25 * k) - 0.02 * k; ny -= 0.04 * k; }   // drapes out onto the shoulders
    return [nx, ny, nz];
  });

  // ---- arms: leather pauldrons, sleeves, bracers and gloved hands that close round a grip
  const arms = {};
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const sh = node('ashoulder' + side, torso, V(sx * (F ? 0.185 : 0.23), 0.52, 0));
    if (F) {
      // a gathered sleeve cap, and a slim arm
      const puff = mk(ball('apuff', 0.112, 16), tunic, sh, V(sx * 0.006, -0.018, 0));
      deform(puff, (x, y, z) => { const a = Math.atan2(z, x), k = 1 + 0.07 * Math.sin(a * 9) * smooth(0.02, -0.05, y); return [x * k, y * (y > 0 ? 0.7 : 1), z * k * 0.92]; });
    } else {
      const pd = mk(ball('apauldron', 0.16, 12), S.leather, sh, V(sx * 0.01, 0.01, 0));
      deform(pd, (x, y, z) => [x, y < 0 ? y * 0.35 : y * 0.8, z]);
    }
    mk(limb(scene, 'aupper', 0.27, F ? 0.045 : 0.058, F ? 0.039 : 0.048, { bulge: F ? 0.05 : 0.12, at: 0.25, tess: 16 }), tunic, sh, V(0, -0.14, 0));
    const el = node('aelbow' + side, sh, V(0, -0.28, 0));
    mk(ball('aelb', F ? 0.08 : 0.098, 10), tunic, el, V(0, 0.0, -0.004));
    mk(limb(scene, 'afore', 0.22, F ? 0.04 : 0.049, F ? 0.032 : 0.039, { bulge: 0.1, at: 0.2, tess: 16 }), S.linen, el, V(0, -0.1, 0));
    mk(lathe(scene, 'abracer', 0.13, t => (F ? 0.043 : 0.053) - 0.006 * t, { tess: 16, round: 0.05 }), S.leather, el, V(0, -0.17, 0));
    for (const y of [-0.13, -0.21]) mk(torus('abstrap', F ? 0.087 : 0.107, 0.009, 16), S.dleather, el, V(0, y, 0));
    // a gloved fist closed round a grip that runs out of the palm side (+z), thumb that way: what the hand holds
    // is put on that grip (grip, below), the wrist at the end of the bracer
    const hs = F ? 0.8 : 0.86, grip = V(-sx * 0.035 * hs, -0.225 - 0.078 * hs, 0);
    buildFist(scene, gadd, el, { at: grip, axis: V(0, 0, 1), toElbow: V(0, 1, 0), right: sx > 0, r: 0.019, s: hs });
    arms[side] = { sh, el, grip };
  }
  const { sh: shL, el: elL, grip: gripL } = arms.L, { sh: shR, el: elR, grip: gripR } = arms.R;

  // left hand: torch (crossbow out) or shield (sword out)
  const torch = node('atorch', elL, gripL); torch.rotation.x = Math.PI / 2 - 0.25;
  const flameY = buildTorch(scene, gadd, torch, { bottom: -0.09, head: 0.4 });
  const flameAt = MeshBuilder.CreateBox('aflame', { size: 0.01 }, scene); flameAt.parent = torch; flameAt.position.y = flameY; flameAt.isVisible = false; flameAt.isPickable = false;
  const flame = makeFlame(scene, flameAt, 0.8);
  // shield: strapped on the forearm and held by a grip, the arm lying along its back (enarmes), so the face points
  // away from the arm and nothing of the arm passes through it. In the forearm's frame the arm runs down -y; the
  // shield's face points to -x (outward, then forward once the arm is carried across the body).
  const shield = node('ashield', elL, V(-0.097, -0.15, 0)); shield.rotation.z = Math.PI / 2;
  const shieldG = node('ashieldg', shield); shieldG.rotation.x = -Math.PI / 2;        // the gear's face (+z) to the shield's +y
  buildShield(scene, gadd, shieldG, { R: 0.275, grip: false });
  // on the back: the grip the fist closes on, and the strap round the forearm below the elbow
  mk(cyl('ashgrip', 0.11, 0.028, 0.028, 10), GM.leather, elL, gripL, V(Math.PI / 2, 0, 0));
  const strap = mk(torus('ashstrap2', 0.125, 0.014, 12), S.dleather, elL, V(-0.01, -0.06, 0)); strap.scaling.x = 1.25;

  // right hand: crossbow (along the arm, so it aims where the arm points) or sword
  // the gear's frame (forward +z, up +y) turned onto the forearm's (forward down the arm, -y; up out of the palm, +z),
  // its pistol grip in the fist
  const bow = node('abow', elR, gripR);
  const bowG = node('abowg', bow, V(0, XBOW.grip.z, -XBOW.grip.y)); bowG.rotation.x = Math.PI / 2;
  buildCrossbow(scene, gadd, bowG);
  // the string drawn back in a V from the prod's tips to the nut, and a bolt lying in the groove ahead of it
  // (kept apart from the merged model: they come and go as the crossbow is reloaded)
  const keepM = m => { m.metadata = { ...(m.metadata || {}), keep: true }; return m; };
  const T = XBOW.tip, N = XBOW.nut;
  const xbV = [-1, 1].map(sx => keepM(mk(tube(scene, 'astring', [V(sx * T.x, T.y, T.z), V(0, N.y, N.drawn)], 0.003, 4), GM.cord, bowG)));
  const xbLoose = keepM(mk(tube(scene, 'astring2', [V(-T.x, T.y, T.z), V(T.x, T.y, T.z)], 0.003, 4), GM.cord, bowG)); xbLoose.setEnabled(false);
  const abolt = buildBolt(scene, (m, k, p) => keepM(gadd(m, k, p)), bowG);
  abolt.rotation.x = Math.PI / 2; abolt.position.copyFrom(XBOW.seat);
  // the sword: its grip in the fist, the blade out of the palm side
  const sword = node('asword', elR, gripR); sword.rotation.x = Math.PI / 2; sword.scaling.setAll(0.95);
  buildSword(scene, gadd, sword);
  // carried weapons: the sword in its scabbard at the left hip, the crossbow across the back
  const sheath = node('asheath', hips, V(-0.2, 0.02, 0.02)); sheath.rotation.set(0.35, 0, 0.2);
  const hilt = node('ahilt', sheath, V(0, 0.09 * 0.95, 0)); hilt.rotation.z = Math.PI; hilt.scaling.setAll(0.95);
  buildSword(scene, gadd, hilt, { blade: false });
  buildScabbard(scene, gadd, node('ascab', sheath, V(0, -0.1, 0)));
  const slung = node('aslung', cape, V(-0.05, -0.23, -0.07)); slung.rotation.set(0, 0, 2.3);   // slung over the cloak, so it never cuts through it
  const slungG = node('aslungg', slung); slungG.rotation.set(Math.PI / 2, Math.PI, 0);   // lying flat on the back, its top outwards
  buildCrossbow(scene, gadd, slungG);
  mk(tube(scene, 'astring3', [V(-T.x, T.y, T.z), V(T.x, T.y, T.z)], 0.003, 4), GM.cord, slungG);
  // double-barrelled shotgun, its pistol grip in the fist like the crossbow's
  const gun = node('agun', elR, gripR);
  const gunG = node('agung', gun); gunG.rotation.x = Math.PI / 2; gunG.scaling.setAll(0.9);
  gunG.position.set(0, -0.205 * 0.9, -0.036 * -0.9);
  buildShotgun(scene, gadd, gunG);
  const gunFore = node('agunfore', gunG, V(0, -0.045, 0.17));   // where the left palm cups the fore-end (just under it)
  // the pump shotgun, held the same way; the left palm on its sliding fore-end
  const pmp = node('apump', elR, gripR);
  const pmpG = node('apumpg', pmp); pmpG.rotation.x = Math.PI / 2; pmpG.scaling.setAll(0.9);
  pmpG.position.set(0, -0.205 * 0.9, -0.036 * -0.9);
  buildPump(scene, (m, k, p) => gadd(m, k === 'blued' ? 'iron' : k, p), pmpG);
  buildPumpSlide(scene, gadd, node('apslide', pmpG, V(0, 0.004, PUMPG.slide)));
  const pmpFore = node('apumpfore', pmpG, V(0, -0.04, PUMPG.slide));
  // the AK-74, its pistol grip in the fist; the left palm under the handguard
  const rfl = node('arifle', elR, gripR);
  const rflG = node('arifleg', rfl); rflG.rotation.x = Math.PI / 2; rflG.scaling.setAll(0.9);
  rflG.position.set(0, RIFLEG.grip.z * 0.9, -RIFLEG.grip.y * 0.9);
  const radd = (m, k, p) => gadd(m, k === 'blued' ? 'iron' : k, p);
  buildRifle(scene, radd, rflG);
  buildMag(scene, radd, node('amag', rflG, RIFLEG.well.clone()));
  const rflFore = node('arflfore', rflG, V(0, -0.035, RIFLEG.fore.z));
  // the pistol, in the right fist only
  const pst = node('apistol', elR, gripR);
  const pstG = node('apistolg', pst); pstG.rotation.x = Math.PI / 2;
  pstG.position.set(0, PISTOLG.grip.z, -PISTOLG.grip.y);
  const padd = (m, k, p) => gadd(m, k === 'blued' ? 'iron' : k, p);
  buildPistol(scene, padd, pstG); buildPistolSlide(scene, padd, node('apslide2', pstG, PISTOLG.slide.clone()));
  const pm = node('apmag', pstG, PISTOLG.well.clone()); pm.rotation.x = 0.26; buildPistolMag(scene, padd, pm);

  // hit zones for deathmatch: invisible boxes on the joints (the same zones as the undead), off unless enabled
  const hitboxes = [];
  const hb = (zone, parent, size, pos) => {
    const m = MeshBuilder.CreateBox('ahb' + zone, { width: size[0], height: size[1], depth: size[2] }, scene);
    m.parent = parent; m.position.copyFrom(pos); m.isVisible = false;
    m.metadata = { pick: 'player', zone, pid: id };
    m.setEnabled(false); hitboxes.push(m); return m;
  };
  hb('head', head, [0.27, 0.3, 0.3], V(0, 0.1, 0.01));
  hb('torso', torso, [0.44, 0.64, 0.3], V(0, 0.3, 0));
  hb('torso', hips, [0.4, 0.26, 0.28], V(0, -0.03, 0));
  for (const [side, A] of [['L', arms.L], ['R', arms.R]]) {
    hb('arm' + side, A.sh, [0.14, 0.3, 0.14], V(0, -0.14, 0));
    hb('arm' + side, A.el, [0.13, 0.32, 0.13], V(0, -0.15, 0));
    hb('leg' + side, legs[side].hip, [0.16, 0.44, 0.16], V(0, -0.21, 0));
    hb('leg' + side, legs[side].knee, [0.14, 0.48, 0.15], V(0, -0.22, 0.01));
  }

  const meshes = bake(root, scene);       // merge per joint and material: a detailed body in a few draw calls
  meshes.push(flameAt);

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
  // the torch shows (and burns) while it's lit: in the free left hand, or with the shield's grip in the same fist
  const ARM = { upper: 0.28, fore: 0.27 };
  function reachL(tn) {
    for (const n of [root, body, hips, torso, shR, elR, gun, gunG, pmp, pmpG, rfl, rflG, tn]) n.computeWorldMatrix(true);
    const inv = torso.getWorldMatrix().clone().invert();
    const t = Vector3.TransformCoordinates(tn.getAbsolutePosition(), inv).subtractInPlace(shL.position);
    const L1 = ARM.upper, L2 = ARM.fore, D = Math.max(0.05, Math.min(L1 + L2 - 1e-3, t.length()));
    const e = -Math.acos(Math.max(-1, Math.min(1, (D * D - L1 * L1 - L2 * L2) / (2 * L1 * L2))));
    const cy = -L1 - L2 * Math.cos(e), cz = -L2 * Math.sin(e);
    const a = Math.atan2(Math.hypot(t.x, t.z), t.y) - Math.atan2(cz, cy);
    shL.rotation.set(a, Math.atan2(t.x, t.z), 0); elL.rotation.x = e;
  }
  let torchLit = true, torchShown = null;
  const setTorch = lit => {
    torchLit = lit;
    const show = lit;
    // with the sword out the torch is gripped in the shield hand too, standing up past the shield's edge
    if (swordOut) torch.rotation.set(Math.PI / 2 - 0.55, 0, 0.12);   // up and out past the shield, the flame beside the head
    else torch.rotation.set(Math.PI / 2 - 0.25, 0, 0);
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
    bow.setEnabled(w === 0); gun.setEnabled(w === 2); pmp.setEnabled(w === 3); rfl.setEnabled(w === 4); pst.setEnabled(w === 5);
    slung.setEnabled(w !== 0);       // the crossbow goes on the back whenever it isn't in hand
  };
  setWeapon(0);

  const lerp = (a, b, k) => a + (b - a) * k;
  const a = {
    id, name, look, root, tag, light, flame, flameAt, meshes, cur: null, phase: 0,
    setName(n) { a.name = n; tag.textContent = n; },
    makeSword() {},   // kept for older callers: the sword is always built now
    // deathmatch: let shots find this body (never your own, never a dead one)
    hittable: false,
    setHittable(on) { if (on === a.hittable) return; a.hittable = on; for (const m of hitboxes) m.setEnabled(on); },
    // only cameras whose layer mask includes this layer see the model (used for your own reflection)
    setLayer(mask) { for (const m of meshes) m.layerMask = mask; flame.ps.layerMask = mask; flame.sp.layerMask = mask; },
    // smooth towards the latest position and pose the body
    // the left hand to a point on what the right hand holds: a two-bone reach in the torso's frame. The elbow bends
    // forward (elbow x) to make the shoulder–palm distance, then the shoulder pitches and turns that line onto the target.
    // (Euler order: yaw after pitch, so the arm's own plane is vertical and the elbow hangs naturally.)
    reachL,
    update(target, dt, time, snap = false) {
      if (!a.cur || snap) { const prev = a.cur; a.cur = { ...target }; if (prev && snap) a.prevH = prev.h; }
      const k = Math.min(1, dt * 12), kd = Math.min(1, dt * 8);
      const moved = Math.hypot(target.x - a.cur.x, target.z - a.cur.z);
      const h0 = a.prevH ?? a.cur.h;
      a.cur.x += (target.x - a.cur.x) * k; a.cur.z += (target.z - a.cur.z) * k; a.cur.h += (target.h - a.cur.h) * k;
      let dy = target.yaw - a.cur.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      const yawStep = snap ? dy : dy * k;
      a.cur.yaw += snap ? 0 : dy * k; a.cur.pitch = target.pitch;
      a.turn = lerp(a.turn || 0, Math.max(-6, Math.min(6, (snap ? (a.lastYaw != null ? angle(target.yaw - a.lastYaw) : 0) : yawStep) / Math.max(dt, 1e-3))), kd);
      a.lastYaw = target.yaw;
      // how fast they rise or fall (for the jump pose)
      a.vh = lerp(a.vh || 0, (a.cur.h - h0) / Math.max(dt, 1e-3), Math.min(1, dt * 10));
      a.prevH = a.cur.h;
      root.position.set(a.cur.x, a.cur.h, a.cur.z);
      root.rotation.y = a.cur.yaw;
      // walk / run cycle driven by how fast they move
      const speed = snap ? (target.speed || 0) : moved / Math.max(dt, 1e-3);
      a.walk = lerp(a.walk || 0, Math.min(1, speed / 2.5), kd);
      a.run = lerp(a.run || 0, Math.max(0, Math.min(1, (speed - 3.2) / 2.2)), kd);
      a.phase += dt * (4 + Math.min(speed, 6.5) * 1.55) * (a.walk > 0.05 ? 1 : 0);
      const w = a.walk, rk = a.run, s = Math.sin(a.phase), c = Math.cos(a.phase);
      const down = target.down ?? target.dead;
      const sw = target.w === 1;
      setWeapon(target.w || 0);
      setTorch(target.torch !== false && target.w !== 3 && target.w !== 4);   // never a torch with the pump or rifle: they take both hands
      a.crouchK = lerp(a.crouchK || 0, target.crouch && !down ? 1 : 0, Math.min(1, dt * 10));
      a.air = lerp(a.air || 0, !down && Math.abs(a.vh) > 1.3 ? 1 : 0, Math.min(1, dt * 9));
      // weapon raised while aiming or just after a shot; otherwise carried low
      // crossbow reload: from the shot until it is loaded again (seconds), and its string and bolt
      const xbReload = target.w === 0 && !down ? time - (target.firedT ?? -99) : 99;
      const reloading = xbReload >= 0 && xbReload < XB_RELOAD;
      xbLoose.setEnabled(reloading && xbReload < XB_DRAWN); for (const m of xbV) m.setEnabled(!(reloading && xbReload < XB_DRAWN));
      abolt.setEnabled(!reloading || xbReload >= XB_LAID);
      const aimed = target.blk === 2 || time - (target.firedT ?? -9) < (target.w === 0 ? 0.3 : 1.4);
      a.aimK = lerp(a.aimK || 0, aimed ? 1 : 0, Math.min(1, dt * 10));
      const ck = a.crouchK, air = a.air, ak = a.aimK;
      const breath = Math.sin(time * 1.7 + id * 1.3);
      if (down) {
        body.rotation.set(-Math.PI / 2 + 0.15, 0, 0); body.position.y = 0.22; body.position.x = 0;
        for (const L of Object.values(legs)) { L.hip.rotation.set(0, 0, 0); L.knee.rotation.x = 0; L.ankle.rotation.x = 0.3; }
        hips.rotation.set(0, 0, 0); drawSkirt(0, 0, 0, 0);
        shL.rotation.set(-0.3, 0, -0.5); shR.rotation.set(-0.3, 0, 0.5); elL.rotation.x = elR.rotation.x = -0.2;
        head.rotation.set(0.2, 0, 0.4); cape.rotation.x = 0.1; torso.scaling.y = 1;
        for (const sg of capeSegs.slice(1)) sg.rotation.set(0, 0, 0);
        drawCloak();
      } else {
        body.rotation.set(0, 0, 0);
        const idle = (1 - w) * (1 - ck);
        // the gait. The hips ride highest as the legs pass and lowest with both feet down (in a run, highest in
        // the flight); crouching: hips drop, thighs forward, shins back, a forward lean (feet stay on the ground)
        body.position.y = lerp(-0.06 * s * s, -0.08 + 0.05 * s * s, rk) * w * (1 - ck) - 0.38 * ck;
        const stride = (0.4 + 0.4 * rk) * (1 - ck * 0.6), lift = 0.7 + 0.8 * rk;
        let hipL = s * stride * w - 1.1 * ck, hipR = -s * stride * w - 1.1 * ck;
        // knees: fold as the foot leaves the ground, straighten before it lands, give a little as it takes the weight
        const ph = a.phase, knee = (q) => lift * Math.max(0, -Math.cos(q + 0.3)) + (0.14 + 0.2 * rk) * Math.max(0, Math.cos(q + 0.97)) ** 4;
        let knL = knee(ph) * w * (1 - ck) + 0.05 + 1.9 * ck;
        let knR = knee(ph + Math.PI) * w * (1 - ck) + 0.05 + 1.9 * ck;
        // standing still: the weight on one foot, then the other, now and then; the free knee eases and its hip
        // drops, the shoulders tilt against it
        const ws = Math.max(-1, Math.min(1, Math.sin(time * 0.23 + id * 1.7) * 2.2)) * idle;   // - on the left foot
        knL += Math.max(0, ws) * 0.16; knR += Math.max(0, -ws) * 0.16;
        hipL -= Math.max(0, ws) * 0.06; hipR -= Math.max(0, -ws) * 0.06;
        // walking, the pelvis drops on the side of the swinging leg and turns with the stride, and the body rides
        // over the foot bearing the weight; more of both in her walk
        const list = (F ? 0.065 : 0.035) * (1 - 0.5 * rk), swayX = (F ? 0.026 : 0.016) * (1 - 0.6 * rk);
        const hipZ = (-c * list * w + ws * (F ? 0.055 : 0.04)) * (1 - ck);
        hips.rotation.set(0, s * (F ? 0.13 : 0.08) * w, hipZ);
        const bodyX = (-c * swayX * w + ws * (F ? 0.03 : 0.022)) * (1 - ck);
        // in the air: knees tucked
        hipL -= 0.75 * air; hipR -= 0.45 * air; knL += 1.1 * air; knR += 0.7 * air;
        // feet on the ground where it isn't flat (stairs, slopes, a tomb lid): drop the hips to the lower foot
        // and bend the other leg up to its step
        if (ground && air < 0.5) {
          const cy = Math.cos(a.cur.yaw), sy = Math.sin(a.cur.yaw);
          const dh = [-1, 1].map((sx, i) => {
            const lx = sx * 0.095 + body.position.x, lz = -Math.sin(i ? hipR : hipL) * 0.85;
            const gx = a.cur.x + lx * cy + lz * sy, gz = a.cur.z - lx * sy + lz * cy;
            return Math.max(-0.45, Math.min(0.45, ground(gx, gz) - a.cur.h)) / root.scaling.y;
          });
          const drop = Math.min(0, dh[0], dh[1]);
          a.drop = lerp(a.drop || 0, drop, Math.min(1, dt * 12));
          body.position.y += a.drop;
          a.ikL = lerp(a.ikL || 0, dh[0] - drop, Math.min(1, dt * 12)); a.ikR = lerp(a.ikR || 0, dh[1] - drop, Math.min(1, dt * 12));
          const [hl, kl] = legIK(knL, a.ikL), [hr, kr] = legIK(knR, a.ikR);
          hipL += hl; knL += kl; hipR += hr; knR += kr;
        }
        legs.L.hip.rotation.x = hipL; legs.R.hip.rotation.x = hipR;
        legs.L.knee.rotation.x = knL; legs.R.knee.rotation.x = knR;
        // the legs stay upright under the tilting pelvis, and hers step close to the line
        const inward = F ? 0.03 : 0.008;
        legs.L.hip.rotation.z = inward - hipZ; legs.R.hip.rotation.z = -inward - hipZ;
        // the feet: flat on the ground, the toes up as the heel strikes, rolling up onto the toes to push off,
        // pointed in the air
        const heel = lerp(0.22, 0.08, rk), toeOff = lerp(0.45, 0.75, rk);
        const footP = (u, swing) => swing ? toeOff * smooth(0.5, 1, u) - heel * (1 - smooth(0, 0.4, u)) : -heel * (1 - smooth(0, 0.25, u)) + toeOff * smooth(0.6, 1, u);
        const fk = w * (1 - ck) * (1 - air);
        legs.L.ankle.rotation.x = footP((s + 1) / 2, c < 0) * fk + 0.35 * air - (hipL + knL);
        legs.R.ankle.rotation.x = footP((1 - s) / 2, c > 0) * fk + 0.35 * air - (hipR + knR);
        // the skirt: pushed by the legs, its hem lagging behind turns
        a.skSway = lerp(a.skSway || 0, Math.max(-0.4, Math.min(0.4, -a.turn * 0.07)), Math.min(1, dt * 4));
        drawSkirt(hipL, hipR, knL, knR, a.skSway);
        // peeking round a corner: a half step to the side and a bend at the hips, so the head ends up where
        // the player's eye is (lean is the eye's sideways offset in metres, + is right)
        a.lean = lerp(a.lean || 0, (target.lean || 0) / root.scaling.x, Math.min(1, dt * 12));   // metres in the world, whatever the model's size
        const step = a.lean * 0.5, bend = Math.asin(Math.max(-0.9, Math.min(0.9, (a.lean - step) / (0.78 + 0.05 * ck))));
        body.position.x = step + bodyX;
        // the shoulders turn against the hips and stay level over them
        torso.rotation.set(0.05 + w * 0.08 + rk * 0.16 + 0.3 * ck + air * 0.1, -hips.rotation.y - s * (0.05 + 0.07 * rk) * w, -bend - hipZ * 1.15);
        torso.scaling.y = 1 + breath * 0.012;
        // the cloak: lifts and streams behind with speed and jumps, sways on turns, settles in stages
        const capeT = 0.06 + w * 0.16 + rk * 0.2 + air * 0.32 + ck * 0.15;
        a.cape = lerp(a.cape || 0, capeT, Math.min(1, dt * 5));
        a.capeZ = lerp(a.capeZ || 0, Math.max(-0.35, Math.min(0.35, -a.turn * 0.06)), Math.min(1, dt * 4));
        cape.rotation.set(a.cape + Math.sin(time * 2.3 + id) * 0.03, 0, a.capeZ * 0.5);
        capeSegs[1].rotation.set(a.cape * 0.25 + Math.sin(time * 2.9 + id + 1) * 0.04 * (0.4 + w), 0, a.capeZ * 0.3);
        capeSegs[2].rotation.set(a.cape * 0.2 + Math.sin(time * 3.4 + id + 2) * 0.05 * (0.4 + w), 0, a.capeZ * 0.3);
        drawCloak();
        const pitch = Math.max(-0.6, Math.min(0.6, a.cur.pitch));
        // the head holds steady while the body moves under it; standing about, it glances round now and then
        const g = time * 0.17 + id * 2.3, glance = (Math.sin(time * 0.37 + id) * 0.1 + 0.32 * (smooth(0.8, 0.97, Math.sin(g)) - smooth(0.8, 0.97, Math.sin(g + 2.6)))) * idle * (1 - ak);
        head.rotation.set(pitch * 0.8 - rk * 0.05 - torso.rotation.x * 0.5, glance - hips.rotation.y - torso.rotation.y, -bend * 0.4 + hipZ * 0.15 + ws * 0.04);
        if (!sw) {
          // crossbow / shotgun: carried low, swinging a little as they walk; raised along the look when aiming
          const carryX = -0.42 + s * 0.06 * w, carryE = -0.8 - rk * 0.25;
          shR.rotation.set(lerp(carryX, -1.5 + pitch, ak), 0, lerp(0.18, 0.12, ak)); elR.rotation.x = lerp(carryE, -0.1, ak);   // aimed along the look: pitch + is looking down, and a larger x lowers the arm
          if (target.w === 3 || target.w === 4 || (target.w === 2 && !torchShown)) {   // the pump and the rifle always take both hands
            // shotgun in both hands: the right elbow tucked in and the gun brought in front of the chest (the shoulder
            // rolls the arm inwards, which leaves the forearm, and so the gun, pointing ahead), so the left hand reaches
            // the fore-end; raised to the eye when aiming. Pitch + is looking down.
            shR.rotation.set(lerp(-0.25 + s * 0.05 * w, -0.5, ak), 0, lerp(-0.62, -0.66, ak)); elR.rotation.x = lerp(-0.9 - rk * 0.2, -1.07 + pitch, ak);
          }
          const sA = Math.sin(a.phase - 0.35);     // the free arm swings against its leg, trailing it a little
          if (torchShown && (target.w < 3 || target.w === 5)) { shL.rotation.set(-0.85 - sA * 0.1 * w, 0, -0.1 - air * 0.2); elL.rotation.x = -0.55 - breath * 0.02; }
          else if (target.w >= 2 && target.w <= 4) reachL(target.w === 4 ? rflFore : target.w === 3 ? pmpFore : gunFore);   // both hands on the shotgun: the left one on the fore-end, wherever it points
          else { shL.rotation.set(-0.1 - sA * (0.3 + 0.35 * rk) * w, 0, -0.08 - air * 0.3 - (F ? 0.02 : 0)); elL.rotation.x = -0.2 - rk * 0.9 * w - 0.3 * Math.max(0, sA) * w; }   // torch put away
          // reloading the crossbow (seconds since the shot): it comes down across the chest, the left hand draws the
          // string back, reaches over the shoulder to the quiver and lays a new bolt in
          const re = xbReload;
          if (re < XB_RELOAD) {
            const down2 = smooth(0.25, 0.55, re) * (1 - smooth(2.1, 2.5, re));
            shR.rotation.x = lerp(shR.rotation.x, -0.45, down2); shR.rotation.z = lerp(shR.rotation.z, -0.3, down2); elR.rotation.x = lerp(elR.rotation.x, -1.05, down2);
            const b = smooth(0.15, 0.45, re) * (1 - smooth(2.05, 2.4, re));
            const [lx, lz, le] = xbKey(re);
            shL.rotation.x = lerp(shL.rotation.x, lx, b); shL.rotation.y = lerp(shL.rotation.y, lz, b); elL.rotation.x = lerp(elL.rotation.x, le, b);
          }
        } else {
          // sword up; a chop when they swing; the shield comes up to the face when blocking
          const stab = target.swingKind === 'stab';
          const st = target.swingT != null ? (time - target.swingT) / (stab ? 0.42 : 0.5) : 1;
          if (stab) {
            // a thrust: the fist drawn back to the hip with the blade turned in line with the forearm, point forward,
            // then the arm driven straight out, and back to the guard
            const on = st >= 0 && st < 1, kk = on ? smooth(0, 0.25, st) * (1 - smooth(0.72, 1, st)) : 0;
            const thr = on ? smooth(0.32, 0.5, st) * (1 - smooth(0.68, 0.95, st)) : 0;
            shR.rotation.set(lerp(-0.9 + s * 0.08 * w, lerp(0.25, -1.4, thr), kk), 0, lerp(0.15, 0.05, kk)); elR.rotation.x = lerp(-0.6, lerp(-1.55, -0.12, thr), kk);
            sword.rotation.x = Math.PI / 2 + kk * Math.PI / 2;
          } else {
            const wind = st >= 0 && st < 0.3 ? Math.sin(st / 0.3 * Math.PI / 2) : 0;
            const chop = st >= 0.3 && st < 1 ? Math.sin((st - 0.3) / 0.7 * Math.PI) : 0;
            shR.rotation.set(-0.9 - wind * 1.6 + chop * 0.9 + s * 0.08 * w, 0, 0.15 + wind * 0.2); elR.rotation.x = -0.6 + chop * 0.4;
            sword.rotation.x = Math.PI / 2;
          }
          const up = target.blk === 1 || target.blk === 3 ? 1 : 0;   // 3: held up, but swung aside for a blow
          a.blk = lerp(a.blk || 0, up, Math.min(1, dt * 14));
          // shield arm carried across the body (forearm level, pointing in), so the shield faces forward; up to the face to block
          shL.rotation.set(-0.35 - a.blk * 0.85 - s * 0.06 * w, 1.35 + a.blk * 0.15, -0.3); elL.rotation.x = -1.45 + a.blk * 0.15;
          // shield swung out to the left for a blow struck from behind it (blk 3), then back up
          a.aside = lerp(a.aside || 0, target.blk === 3 ? 1 : 0, Math.min(1, dt * 16));
          if (a.aside > 0.001) {
            const ad = a.aside;
            shL.rotation.x = lerp(shL.rotation.x, -0.8, ad); shL.rotation.y = lerp(shL.rotation.y, 0.35, ad); shL.rotation.z = lerp(shL.rotation.z, -1.05, ad);
            elL.rotation.x = lerp(elL.rotation.x, -1.0, ad);
          }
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
// the crossbow reload (matches BOLT.reload and the first-person timing in main.js)
const XB_RELOAD = 2.5, XB_DRAWN = 1.0, XB_LAID = 2.0;
// the left arm's pose through it: [time, shoulder forward, shoulder turned in across the body, elbow]
const XB_KEYS = [[0.45, -1.0, 0.65, -0.75], [0.6, -1.0, 0.65, -0.75], [1.25, -0.75, 0.95, -1.75], [1.42, -2.2, 0.6, -1.9], [1.6, -2.8, 0.45, -2.05], [1.85, -1.1, 0.65, -0.95], [2.05, -1.0, 0.65, -0.8]];
function xbKey(t) {
  const K = XB_KEYS, lerp = (a, b, k) => a + (b - a) * k;
  if (t <= K[0][0]) return K[0].slice(1);
  for (let i = 1; i < K.length; i++) if (t < K[i][0]) {
    const a = K[i - 1], b = K[i], u = smooth(a[0], b[0], t);
    return [lerp(a[1], b[1], u), lerp(a[2], b[2], u), lerp(a[3], b[3], u)];
  }
  return K[K.length - 1].slice(1);
}
const angle = d => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
