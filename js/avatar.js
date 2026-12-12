// A player as others see them (and as you see yourself in a mirror): a hooded adventurer, man or woman, sculpted
// rather than boxy: a real face under the hood, a shaped body in tunic and jerkin, a three-part cloak that swings,
// gloved hands, boots. A torch and crossbow, a shotgun, or a sword and shield; the weapon not in hand is carried.
// It moves like a person: breathes, shifts its weight, carries its weapon low until it aims or shoots, runs with
// its arms, keeps its feet on stairs and slopes, and tucks its legs in a jump.
import { MeshBuilder, TransformNode, StandardMaterial, Color3, Vector3, PointLight, Mesh, VertexData } from '../vendor/babylon.js';
import { makeFlame } from './level.js';
import { V, deform, limb, lathe, tube, curve, bump, smooth, bake } from './shapes.js';

export const COLORS = ['#3fb6a8', '#e6a03c', '#9a7ff0', '#e0607a', '#6cbf45', '#4f8fe6', '#d9cc4a', '#d9d4c8'];   // up to 8 players

let shared = null;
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
    lips: mk('avLips', new Color3(0.62, 0.3, 0.27), 0.1),
  };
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

export function createAvatar(scene, M, id, name, hud, { self = false, look = 'm', ground = null } = {}) {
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
  const mk = (m, mat, parent, pos, rot) => {
    m.parent = parent; m.material = mat; m.isPickable = false;
    if (pos) m.position.copyFrom(pos); if (rot) m.rotation.copyFrom(rot);
    return m;
  };
  const node = (n, parent, pos) => { const t = new TransformNode(n, scene); t.parent = parent; if (pos) t.position.copyFrom(pos); return t; };
  const cyl = (n, h, top, bot, tess = 10) => MeshBuilder.CreateCylinder(n, { height: h, diameterTop: top, diameterBottom: bot, tessellation: tess }, scene);
  const box = (n, w, h, d) => MeshBuilder.CreateBox(n, { width: w, height: h, depth: d }, scene);
  const ball = (n, d, seg = 10) => MeshBuilder.CreateSphere(n, { diameter: d, segments: seg }, scene);
  const torus = (n, d, th, tess = 16) => MeshBuilder.CreateTorus(n, { diameter: d, thickness: th, tessellation: tess }, scene);

  // ---- hips and legs: trousers, knee, tall boots with a turned-down cuff, shaped feet with soles
  const hips = node('ahips', body, V(0, 0.93, 0));
  mk(lathe(scene, 'apelvis', 0.22, profile([[0, 0.165], [0.5, F ? 0.19 : 0.18], [1, F ? 0.175 : 0.165]]), { tess: 14 }), tunic, hips, V(0, -0.02, 0)).scaling.z = 0.7;
  if (F) {
    const skirt = mk(lathe(scene, 'askirt', 0.4, t => 0.19 + 0.08 * t, { tess: 18, round: 0.05 }), tunic, hips, V(0, -0.22, 0));
    skirt.scaling.z = 0.78;
    deform(skirt, (x, y, z) => [x, y < -0.15 ? y + 0.012 * Math.sin(Math.atan2(x, z) * 9) : y, z]);   // soft folds at the hem
  }
  mk(torus('abelt', 0.35, 0.045), S.leather, hips, V(0, 0.08, 0)).scaling.z = 0.72;
  mk(box('abuckle', 0.06, 0.05, 0.02), S.brass, hips, V(0, 0.08, 0.13));
  mk(box('apouch', 0.1, 0.11, 0.06), S.dleather, hips, V(0.15, -0.02, 0.07)).rotation.y = -0.5;
  mk(ball('apouchflap', 0.1, 6), S.leather, hips, V(0.155, 0.025, 0.08)).scaling.set(1, 0.3, 0.65);
  const legs = {};
  for (const [side, sx] of [['L', -1], ['R', 1]]) {
    const hip = node('ahip' + side, hips, V(sx * 0.095, -0.06, 0));
    mk(limb(scene, 'athigh', 0.42, 0.068, 0.05, { bulge: 0.08, at: 0.25, tess: 12 }), S.dleather, hip, V(0, -0.21, 0));
    const knee = node('aknee' + side, hip, V(0, -0.43, 0));
    mk(ball('akneem', 0.1, 8), S.dleather, knee, V(0, 0, 0.008)).scaling.set(1, 1, 0.95);
    mk(limb(scene, 'ashin', 0.2, 0.05, 0.046, { tess: 12 }), S.dleather, knee, V(0, -0.1, 0));
    mk(lathe(scene, 'aboot', 0.25, t => 0.058 - 0.007 * t + 0.004 * Math.exp(-(((t - 0.35) / 0.2) ** 2)), { tess: 12, round: 0.1 }), S.leather, knee, V(0, -0.31, 0));
    mk(torus('acuff', 0.12, 0.028, 14), S.leather, knee, V(0, -0.19, 0));
    const foot = mk(ball('afoot', 0.12, 12), S.leather, knee, V(0, -0.425, 0.045));
    deform(foot, (x, y, z) => [x * 0.85 * (1 - 0.15 * smooth(0, 0.06, z)), Math.max(y * 0.62, -0.03) - 0.01 * smooth(0.0, 0.06, z), z * 1.9]);
    mk(box('asole', 0.1, 0.02, 0.25), S.sole, knee, V(0, -0.455, 0.05));
    legs[side] = { hip, knee };
  }

  // ---- torso: a shaped body in a tunic, a laced leather jerkin, a mantle round the shoulders
  const torso = node('atorso', hips, V(0, 0.08, 0));
  const bodyProf = F ? profile([[0, 0.085], [0.1, 0.165], [0.3, 0.18], [0.72, 0.14], [1, 0.165]])
    : profile([[0, 0.09], [0.1, 0.195], [0.3, 0.205], [0.75, 0.165], [1, 0.172]]);
  const tun = mk(lathe(scene, 'atunic', 0.56, bodyProf, { tess: 16, steps: 16 }), tunic, torso, V(0, 0.28, 0));
  tun.scaling.z = 0.66;
  deform(tun, (x, y, z) => {
    const ax = Math.abs(x);
    let nz = z + (F ? 0.03 : 0.012) * bump(ax, y, z, 0.075, 0.11, 0.17, 0.09) * (z > 0 ? 1 : 0);   // chest
    nz -= 0.012 * bump(ax, y, z, 0.08, 0.12, -0.19, 0.08);                                          // shoulder blades
    return [x, y, nz];
  });
  const jerk = mk(lathe(scene, 'ajerkin', 0.42, t => bodyProf(0.12 + t * 0.73) + 0.012, { tess: 16, steps: 14, round: 0.05 }), S.leather, torso, V(0, 0.29, 0));
  jerk.scaling.z = 0.68;
  deform(jerk, (x, y, z) => {
    const open = z > 0 ? Math.max(0, 1 - Math.abs(x) / (0.03 + 0.04 * smooth(-0.05, 0.2, y))) : 0;   // a V opening at the front
    return [x, y, z - open * 0.03 + (F ? 0.03 : 0.012) * bump(Math.abs(x), y, z, 0.075, 0.08, 0.17, 0.09) * (z > 0 ? 1 : 0)];
  });
  for (let i = 0; i < 4; i++) {
    const y = 0.42 - i * 0.065;
    for (const sx of [-1, 1]) mk(tube(scene, 'alace', [V(-sx * 0.03, y, 0.142), V(sx * 0.03, y - 0.05, 0.138)], 0.004, 4), S.dleather, torso);
  }
  if (F) mk(torus('asash', 0.32, 0.035), S.dleather, torso, V(0, 0.12, 0)).scaling.z = 0.72;
  mk(box('astrap', 0.05, 0.62, 0.03), S.dleather, torso, V(0, 0.3, 0.15), V(0, 0, 0.62));
  const mantle = mk(lathe(scene, 'amantle', 0.17, t => 0.11 + 0.15 * smooth(0, 1, t), { tess: 18, round: 0.05 }), cloth, torso, V(0, 0.55, -0.005));
  mantle.scaling.z = 0.74;
  mk(torus('acollar', 0.21, 0.04, 16), cloth, torso, V(0, 0.625, 0.0)).scaling.z = 0.8;
  mk(ball('aclasp', 0.04, 8), S.brass, torso, V(0, 0.6, 0.085)).scaling.z = 0.5;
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
  mk(limb(scene, 'aneckm', 0.12, 0.045, 0.05, { tess: 10 }), S.skin, neck, V(0, 0.03, 0));
  const head = node('ahead', neck, V(0, 0.14, 0));
  const face = mk(ball('aface', 0.215, 18), S.skin, head, V(0, 0, 0.005));
  deform(face, (x, y, z) => {
    const ax = Math.abs(x), front = z > 0 ? 1 : 0;
    let nx = x * (F ? 0.85 : 0.9), ny = y * 1.08, nz = z;
    nx *= 1 - (F ? 0.3 : 0.22) * smooth(0.0, -0.1, y) * front;                    // jaw line narrows to the chin
    nz += (F ? 0.006 : 0.012) * bump(ax, y, z, 0.0, -0.085, 0.08, 0.045);          // chin
    nx += Math.sign(x) * 0.01 * bump(ax, y, z, 0.07, 0.0, 0.06, 0.045);           // cheekbones
    nz += (F ? 0.004 : 0.01) * bump(ax, y, z, 0.04, 0.045, 0.095, 0.04);          // brow
    nz -= 0.012 * bump(ax, y, z, 0.04, 0.02, 0.1, 0.028);                         // eye sockets
    nx *= 1 - 0.05 * bump(ax, y, z, 0.1, 0.03, 0.02, 0.05);                       // temples
    return [nx, ny, nz];
  });
  mk(tube(scene, 'anose', curve(V(0, 0.035, 0.093), V(0, 0.005, 0.112), V(0, -0.016, F ? 0.113 : 0.118), 5), t => (F ? 0.009 : 0.011) + (F ? 0.005 : 0.007) * t * t, 8), S.skin, head);
  mk(ball('anostril', F ? 0.03 : 0.036, 8), S.skin, head, V(0, -0.018, 0.103)).scaling.set(1, 0.55, 0.6);
  for (const sx of [-1, 1]) {
    mk(ball('aeyew', 0.026, 8), S.white, head, V(sx * 0.038, 0.022, 0.085));
    mk(ball('aeye', F ? 0.016 : 0.014, 6), S.eye, head, V(sx * 0.038, 0.022, 0.097));
    mk(tube(scene, 'abrow', curve(V(sx * 0.018, 0.045, 0.1), V(sx * 0.04, F ? 0.054 : 0.05, 0.103), V(sx * 0.062, 0.042, 0.093), 4), F ? 0.004 : 0.006, 5), F ? S.auburn : S.hair, head);
    mk(ball('aear', 0.052, 8), S.skin, head, V(sx * 0.098, 0.008, -0.004)).scaling.set(0.32, 1, 0.65);
    if (F) mk(ball('aearring', 0.02, 6), S.brass, head, V(sx * 0.1, -0.028, 0.0));
  }
  if (F) {
    mk(ball('alipu', 0.05, 8), S.lips, head, V(0, -0.045, 0.093)).scaling.set(1, 0.24, 0.4);
    mk(ball('alipl', 0.045, 8), S.lips, head, V(0, -0.056, 0.09)).scaling.set(1, 0.28, 0.4);
    // hair: a cap with a fringe under the hood, hair down the back, and a braid over the right shoulder
    const cap = mk(ball('ahaircap', 0.228, 14), S.auburn, head, V(0, 0.012, -0.008));
    deform(cap, (x, y, z) => (z > 0.04 && y < 0.06 ? [x * 0.9, y, z * 0.55] : [x, y, z]));
    const back = mk(ball('ahairback', 1, 10), S.auburn, head, V(0, -0.17, -0.08));
    deform(back, (x, y, z) => [x * 0.2 * (1 - 0.3 * (0.5 - y)), y * 0.42, z * 0.08 + 0.02 * Math.cos(x * 6)]);
    back.rotation.x = 0.14;
    mk(tube(scene, 'abraid', curve(V(0.07, -0.06, 0.02), V(0.14, -0.2, 0.08), V(0.15, -0.42, 0.12), 14), t => 0.028 * (1 - 0.45 * t) * (0.78 + 0.22 * Math.abs(Math.sin(t * 34))), 8), S.auburn, head);
    mk(lathe(scene, 'abraidtie', 0.025, () => 0.02, { tess: 8, round: 0.1 }), S.leather, head, V(0.15, -0.43, 0.12));
  } else {
    // short hair, a full beard round the jaw and a moustache
    const cap = mk(ball('ahaircap', 0.226, 14), S.hair, head, V(0, 0.014, -0.008));
    deform(cap, (x, y, z) => (z > 0.035 && y < 0.07 ? [x * 0.9, y, z * 0.5] : y < -0.02 && z > -0.06 ? [x * 0.9, y * 0.5, z * 0.8] : [x, y, z]));
    const beard = mk(ball('abeard', 0.2, 12), S.hair, head, V(0, -0.058, 0.03));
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
    const sh = node('ashoulder' + side, torso, V(sx * (F ? 0.2 : 0.23), 0.52, 0));
    const pd = mk(ball('apauldron', F ? 0.14 : 0.16, 10), S.leather, sh, V(sx * 0.01, 0.01, 0));
    deform(pd, (x, y, z) => [x, y < 0 ? y * 0.35 : y * 0.8, z]);
    mk(limb(scene, 'aupper', 0.27, F ? 0.05 : 0.058, F ? 0.042 : 0.048, { bulge: F ? 0.06 : 0.12, at: 0.25, tess: 12 }), tunic, sh, V(0, -0.14, 0));
    const el = node('aelbow' + side, sh, V(0, -0.28, 0));
    mk(ball('aelb', F ? 0.088 : 0.098, 8), tunic, el, V(0, 0.0, -0.004));
    mk(limb(scene, 'afore', 0.22, F ? 0.044 : 0.049, F ? 0.035 : 0.039, { bulge: 0.1, at: 0.2, tess: 12 }), S.linen, el, V(0, -0.1, 0));
    mk(lathe(scene, 'abracer', 0.13, t => (F ? 0.048 : 0.053) - 0.006 * t, { tess: 12, round: 0.05 }), S.leather, el, V(0, -0.17, 0));
    for (const y of [-0.13, -0.21]) mk(torus('abstrap', F ? 0.097 : 0.107, 0.01, 12), S.dleather, el, V(0, y, 0));
    const palm = mk(ball('apalm', 0.085, 10), S.leather, el, V(0, -0.27, 0.01)); palm.scaling.set(0.85, 1, 0.45);
    for (let i = 0; i < 4; i++) {
      const x = -0.024 + i * 0.016, y = -0.3;
      mk(tube(scene, 'afinger', curve(V(x, y, 0.015), V(x, y - 0.04, 0.04), V(x, y - 0.015, 0.05), 4), 0.0085, 5), S.leather, el);
    }
    const tx = -sx * 0.032;   // thumb on the inner side
    mk(tube(scene, 'athumb', curve(V(tx, -0.255, 0.02), V(tx * 1.1, -0.285, 0.042), V(tx * 0.6, -0.3, 0.052), 4), 0.009, 5), S.leather, el);
    arms[side] = { sh, el };
  }
  const { sh: shL, el: elL } = arms.L, { sh: shR, el: elR } = arms.R;

  // left hand: torch (crossbow out) or shield (sword out)
  const torch = node('atorch', elL, V(0, -0.28, 0.03)); torch.rotation.x = Math.PI / 2 - 0.25;
  mk(lathe(scene, 'atorchs', 0.5, t => 0.022 - 0.005 * t, { tess: 8, round: 0.1 }), M.wood, torch, V(0, 0.16, 0));
  mk(lathe(scene, 'atorchw', 0.1, t => 0.032 + 0.006 * Math.sin(t * Math.PI), { tess: 8, round: 0.2 }), M.iron, torch, V(0, 0.4, 0));
  const flameAt = MeshBuilder.CreateBox('aflame', { size: 0.01 }, scene); flameAt.parent = torch; flameAt.position.y = 0.48; flameAt.isVisible = false; flameAt.isPickable = false;
  const flame = makeFlame(scene, flameAt, 0.8);
  // shield: strapped on the forearm and held by a grip, the arm lying along its back (enarmes), so the face points
  // away from the arm and nothing of the arm passes through it. In the forearm's frame the arm runs down -y; the
  // shield's face points to -x (outward, then forward once the arm is carried across the body).
  const shield = node('ashield', elL, V(-0.097, -0.15, 0)); shield.rotation.z = Math.PI / 2;
  mk(cyl('ashd', 0.04, 0.55, 0.55, 20), M.wood, shield);
  mk(torus('ashrim', 0.55, 0.03, 24), M.iron, shield);
  mk(ball('ashb', 0.12, 10), M.iron, shield, V(0, 0.03, 0));
  for (const a of [0, Math.PI / 2]) mk(box('ashband', 0.52, 0.045, 0.03), M.iron, shield, V(0, 0.015, 0), V(0, a, 0));
  // on the back: the grip the fist closes on, and the strap round the forearm below the elbow
  mk(box('ashgrip', 0.11, 0.024, 0.024), M.wood, elL, V(-0.03, -0.305, 0.03));
  const strap = mk(torus('ashstrap2', 0.125, 0.014, 12), S.dleather, elL, V(-0.01, -0.06, 0)); strap.scaling.x = 1.25;

  // right hand: crossbow (along the arm, so it aims where the arm points) or sword
  const bow = node('abow', elR, V(0, -0.3, 0.04));
  mk(box('astock', 0.05, 0.5, 0.06), M.wood, bow, V(0, -0.15, 0));
  const prod = mk(tube(scene, 'aprod', curve(V(-0.23, -0.34, 0.04), V(0, -0.38, -0.02), V(0.23, -0.34, 0.04), 8), 0.012, 6), M.iron, bow);
  prod.position.z = -0.02;
  // the string drawn back in a V from the prod's tips to the catch, and a bolt lying in the groove ahead of it
  // (kept apart from the merged model: they come and go as the crossbow is reloaded)
  const keepM = m => { m.metadata = { ...(m.metadata || {}), keep: true }; return m; };
  const xbV = [-1, 1].map(sx => keepM(mk(tube(scene, 'astring', [V(sx * 0.23, -0.34, 0.02), V(0, -0.2, 0.035)], 0.004, 4), S.linen, bow)));
  const xbLoose = keepM(mk(tube(scene, 'astring2', [V(-0.23, -0.34, 0.02), V(0.23, -0.34, 0.02)], 0.004, 4), S.linen, bow)); xbLoose.setEnabled(false);
  const abolt = keepM(mk(cyl('abolt', 0.3, 0.012, 0.012, 6), M.wood, bow, V(0, -0.35, 0.04)));
  keepM(mk(cyl('abtip', 0.045, 0, 0.022, 6), M.iron, abolt, V(0, -0.17, 0), V(Math.PI, 0, 0)));
  const sword = node('asword', elR, V(0, -0.28, 0.02)); sword.rotation.x = Math.PI / 2;
  const blade = (parent) => {
    mk(lathe(scene, 'agrip', 0.14, () => 0.018, { tess: 8, round: 0.1 }), S.leather, parent);
    mk(box('aguard', 0.2, 0.03, 0.045), S.brass, parent, V(0, 0.08, 0));
    const bl = mk(lathe(scene, 'ablade', 0.68, t => 0.026 - 0.008 * t - 0.018 * smooth(0.88, 1, t), { tess: 4, round: 0.3 }), S.steel, parent, V(0, 0.43, 0));
    bl.scaling.z = 0.22;
    mk(ball('apommel', 0.045, 8), S.brass, parent, V(0, -0.08, 0));
  };
  blade(sword);
  // carried weapons
  const sheath = node('asheath', hips, V(-0.2, 0.02, 0.02)); sheath.rotation.set(0.35, 0, 0.2);
  mk(lathe(scene, 'ascab', 0.7, t => 0.03 - 0.008 * t, { tess: 6, round: 0.2 }), S.dleather, sheath, V(0, -0.38, 0)).scaling.z = 0.5;
  mk(box('aguard2', 0.2, 0.03, 0.045), S.brass, sheath, V(0, 0, 0));
  mk(lathe(scene, 'agrip2', 0.14, () => 0.018, { tess: 8, round: 0.1 }), S.leather, sheath, V(0, 0.08, 0));
  const slung = node('aslung', cape, V(-0.05, -0.23, -0.05)); slung.rotation.set(0, 0, 2.3);   // slung over the cloak, so it never cuts through it
  // double-barrelled shotgun, along the arm like the crossbow
  const gun = node('agun', elR, V(0, -0.3, 0.04));
  for (const gx of [-1, 1]) mk(lathe(scene, 'agbarrel', 0.6, () => 0.016, { tess: 8, round: 0.05 }), M.iron, gun, V(gx * 0.018, -0.3, 0.03));
  mk(box('agrecv', 0.075, 0.12, 0.07), M.iron, gun, V(0, 0.02, 0.02));
  mk(box('agfore', 0.06, 0.2, 0.035), M.wood, gun, V(0, -0.15, -0.0));
  const gunFore = node('agunfore', gun, V(0, -0.09, -0.05));   // where the left palm cups the fore-end (just under it)
  mk(box('agstock', 0.055, 0.28, 0.085), M.wood, gun, V(0, 0.2, -0.02), V(0.2, 0, 0));
  mk(box('astock2', 0.05, 0.5, 0.06), M.wood, slung);
  mk(tube(scene, 'aprod2', curve(V(-0.23, -0.2, 0.0), V(0, -0.25, -0.02), V(0.23, -0.2, 0.0), 8), 0.012, 6), M.iron, slung);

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
    for (const n of [root, body, hips, torso, shR, elR, gun, tn]) n.computeWorldMatrix(true);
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
    if (swordOut) torch.rotation.set(Math.PI / 2 - 0.55, 0, 0.12);   // up and out past the shield, the flame beside the head else torch.rotation.set(Math.PI / 2 - 0.25, 0, 0);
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
      setTorch(target.torch !== false);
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
        for (const L of Object.values(legs)) { L.hip.rotation.x = 0; L.knee.rotation.x = 0; }
        shL.rotation.set(-0.3, 0, -0.5); shR.rotation.set(-0.3, 0, 0.5); elL.rotation.x = elR.rotation.x = -0.2;
        head.rotation.set(0.2, 0, 0.4); cape.rotation.x = 0.1; torso.scaling.y = 1;
        for (const sg of capeSegs.slice(1)) sg.rotation.set(0, 0, 0);
        drawCloak();
      } else {
        body.rotation.set(0, 0, 0);
        // crouching: hips drop, thighs forward, shins back, a forward lean (feet stay on the ground)
        body.position.y = Math.abs(s) * (0.035 + 0.03 * rk) * w * (1 - ck) - 0.38 * ck;
        const stride = (0.6 + 0.22 * rk) * (1 - ck * 0.6), lift = 0.9 + 0.6 * rk;
        let hipL = s * stride * w - 1.1 * ck, hipR = -s * stride * w - 1.1 * ck;
        let knL = Math.max(0, -c) * lift * w * (1 - ck) + 0.05 + 1.9 * ck, knR = Math.max(0, c) * lift * w * (1 - ck) + 0.05 + 1.9 * ck;
        // standing still: weight shifts from foot to foot now and then
        const idle = (1 - w) * (1 - ck);
        hips.rotation.z = Math.sin(time * 0.45 + id) * 0.025 * idle;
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
        // peeking round a corner: a half step to the side and a bend at the hips, so the head ends up where
        // the player's eye is (lean is the eye's sideways offset in metres, + is right)
        a.lean = lerp(a.lean || 0, (target.lean || 0) / root.scaling.x, Math.min(1, dt * 12));   // metres in the world, whatever the model's size
        const step = a.lean * 0.5, bend = Math.asin(Math.max(-0.9, Math.min(0.9, (a.lean - step) / (0.78 + 0.05 * ck))));
        body.position.x = step;
        torso.rotation.set(0.05 + w * 0.08 + rk * 0.16 + 0.3 * ck + air * 0.1, -s * (0.06 + 0.06 * rk) * w, -bend);
        torso.scaling.y = 1 + breath * 0.012;
        hips.rotation.y = s * 0.08 * w;
        // the cloak: lifts and streams behind with speed and jumps, sways on turns, settles in stages
        const capeT = 0.06 + w * 0.16 + rk * 0.2 + air * 0.32 + ck * 0.15;
        a.cape = lerp(a.cape || 0, capeT, Math.min(1, dt * 5));
        a.capeZ = lerp(a.capeZ || 0, Math.max(-0.35, Math.min(0.35, -a.turn * 0.06)), Math.min(1, dt * 4));
        cape.rotation.set(a.cape + Math.sin(time * 2.3 + id) * 0.03, 0, a.capeZ * 0.5);
        capeSegs[1].rotation.set(a.cape * 0.25 + Math.sin(time * 2.9 + id + 1) * 0.04 * (0.4 + w), 0, a.capeZ * 0.3);
        capeSegs[2].rotation.set(a.cape * 0.2 + Math.sin(time * 3.4 + id + 2) * 0.05 * (0.4 + w), 0, a.capeZ * 0.3);
        drawCloak();
        const pitch = Math.max(-0.6, Math.min(0.6, a.cur.pitch));
        head.rotation.set(pitch * 0.8 - rk * 0.1, Math.sin(time * 0.37 + id) * 0.1 * idle * (1 - ak), -bend * 0.4);
        if (!sw) {
          // crossbow / shotgun: carried low, swinging a little as they walk; raised along the look when aiming
          const carryX = -0.42 + s * 0.06 * w, carryE = -0.8 - rk * 0.25;
          shR.rotation.set(lerp(carryX, -1.5 + pitch, ak), 0, lerp(0.18, 0.12, ak)); elR.rotation.x = lerp(carryE, -0.1, ak);   // aimed along the look: pitch + is looking down, and a larger x lowers the arm
          if (target.w === 2 && !torchShown) {
            // shotgun in both hands: the right elbow tucked in and the gun brought in front of the chest (the shoulder
            // rolls the arm inwards, which leaves the forearm, and so the gun, pointing ahead), so the left hand reaches
            // the fore-end; raised to the eye when aiming. Pitch + is looking down.
            shR.rotation.set(lerp(-0.25 + s * 0.05 * w, -0.5, ak), 0, lerp(-0.62, -0.66, ak)); elR.rotation.x = lerp(-0.9 - rk * 0.2, -1.07 + pitch, ak);
          }
          if (torchShown) { shL.rotation.set(-0.85 + s * 0.1 * w, 0, -0.1 - air * 0.2); elL.rotation.x = -0.55; }
          else if (target.w === 2) reachL(gunFore);   // both hands on the shotgun: the left one on the fore-end, wherever it points
          else { shL.rotation.set(-0.1 + s * (0.3 + 0.35 * rk) * w, 0, -0.08 - air * 0.3); elL.rotation.x = -0.2 - rk * 0.9 * w; }   // torch put away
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
