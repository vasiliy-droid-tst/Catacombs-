// What people carry, shaped like the real thing instead of boxes and sticks: a crossbow with a shaped tiller, a
// curved steel prod bound on with cord and a horn nut; a sword with a tapered, fullered blade, a curved guard and a
// wheel pommel; a domed round shield of painted planks with an iron boss; a torch of pitch-soaked rags bound to a
// haft; axe, mace, spear, greatsword, dagger and longbow; and gloved hands whose fingers close round a grip.
// Wood grain, leather, brushed and hammered metal come from the procedural surfaces in textures.js, with normal
// maps so torchlight picks them out.
//
// Every builder works in its own frame (written next to it), merges its pieces per material, and hands each merged
// mesh to add(mesh, key, parent): the caller turns the key into a material and parents the mesh. First person and
// the avatars dress the same shapes in their own materials that way.
import { MeshBuilder, StandardMaterial, Color3, Vector3, Quaternion, Matrix, TransformNode, Mesh } from '../vendor/babylon.js';
import { makeSurface, makeEmbers, makeShieldFace } from './textures.js';
import { V, loft, oval, bladeSection, lathe, tube, deform } from './shapes.js';

// ---- materials
let G = null;
export function gearMats(scene) {
  if (G) return G;
  const mk = (name, kind, col, { spec = 0.08, power = 24, specCol = null, tile = 1, tileV, strength = 4, level = 1 } = {}) => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = col; m.specularColor = specCol || new Color3(spec, spec, spec); m.specularPower = power;
    if (kind) {
      const s = makeSurface(scene, kind, { tile, tileV, strength });
      m.diffuseTexture = s.diffuse; m.bumpTexture = s.normal; m.bumpTexture.level = level;
    }
    m.maxSimultaneousLights = 10;
    return m;
  };
  G = {
    wood: mk('gWood', 'wood', new Color3(0.5, 0.33, 0.19), { spec: 0.06, power: 12, strength: 2.5 }),
    walnut: mk('gWalnut', 'wood', new Color3(0.45, 0.25, 0.13), { spec: 0.28, power: 30, tile: 1.5, strength: 2 }),
    steel: mk('gSteel', 'brushed', new Color3(0.62, 0.64, 0.68), { specCol: new Color3(0.95, 0.92, 0.86), power: 64, strength: 2 }),
    iron: mk('gIron', 'hammered', new Color3(0.36, 0.34, 0.32), { specCol: new Color3(0.42, 0.39, 0.35), power: 26, tile: 2 }),
    brass: mk('gBrass', 'hammered', new Color3(0.78, 0.58, 0.27), { specCol: new Color3(0.95, 0.78, 0.45), power: 46, strength: 1.5, tile: 2 }),
    leather: mk('gLeather', 'leather', new Color3(0.44, 0.27, 0.15), { spec: 0.14, power: 18, tile: 2 }),
    dleather: mk('gLeatherD', 'leather', new Color3(0.25, 0.16, 0.1), { spec: 0.12, power: 18, tile: 2 }),
    cord: mk('gCord', 'cloth', new Color3(0.62, 0.52, 0.38), { spec: 0.03, tile: 2 }),
    pitch: mk('gPitch', 'pitch', new Color3(1, 0.95, 0.9), { spec: 0.2, power: 10, strength: 3 }),
    horn: mk('gHorn', null, new Color3(0.8, 0.74, 0.6), { spec: 0.35, power: 30 }),
    planks: mk('gPlanks', null, new Color3(0.62, 0.6, 0.58), { spec: 0.05 }),
  };
  // embers glow in the rags whether or not a light falls on them
  G.pitch.emissiveTexture = makeEmbers(scene); G.pitch.useEmissiveAsIllumination = true;
  const back = makeShieldFace(scene, null);       // the shield's inside: bare planks
  G.planks.diffuseTexture = back.diffuse; G.planks.bumpTexture = back.normal;
  return G;
}
// a shield face painted in a player's colour (one material per colour, shared)
const faces = new Map();
export function shieldFaceMat(scene, hex) {
  if (faces.has(hex)) return faces.get(hex);
  const f = makeShieldFace(scene, hex), m = new StandardMaterial('gShield' + hex, scene);
  m.diffuseTexture = f.diffuse; m.bumpTexture = f.normal;
  m.diffuseColor = new Color3(0.95, 0.95, 0.95); m.specularColor = new Color3(0.12, 0.11, 0.1); m.specularPower = 20;
  m.maxSimultaneousLights = 10;
  faces.set(hex, m);
  return m;
}

// ---- helpers
// pieces collected per material key, merged into one mesh each at the end (fewer draw calls), then handed to add
function bin(scene) {
  const parts = {};
  return {
    put(m, key) { (parts[key] ||= []).push(m); return m; },
    done(add, par, name) {
      const out = {};
      for (const [key, list] of Object.entries(parts)) {
        const m = list.length > 1 ? Mesh.MergeMeshes(list, true, true) : list[0];
        m.name = name + '-' + key;
        out[key] = add(m, key, par);
      }
      return out;
    },
  };
}
// rewrite a mesh's UVs
const uvs = (m, f) => { const uv = m.getVerticesData('uv'); for (let i = 0; i < uv.length; i += 2) { const r = f(uv[i], uv[i + 1]); uv[i] = r[0]; uv[i + 1] = r[1]; } m.setVerticesData('uv', uv); return m; };
const swapUV = (m, su = 1, sv = 1) => uvs(m, (u, v) => [v * su, u * sv]);   // lathes run u along their axis: grain wants v
// UVs straight from two coordinates (a painted face seen square on), size metres to one texture
function planarUV(m, size, ox = 0, oy = 0) {
  const p = m.getVerticesData('position'), uv = [];
  for (let i = 0; i < p.length; i += 3) uv.push(0.5 + (p[i] - ox) / size, 0.5 + (p[i + 1] - oy) / size);
  m.setVerticesData('uv', uv);
  return m;
}
// turn a mesh's own vertices (rx about x, then ry about y), so its parts can be placed with plain positions
function turn(m, rx = 0, ry = 0, rz = 0) { m.rotation.set(rx, ry, rz); m.bakeCurrentTransformIntoVertices(); return m; }
// a rounded rectangle section by a superellipse (p 1 = an ellipse, smaller = boxier), anticlockwise from the right
export function sq(w, h, { p = 0.4, n = 24 } = {}) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    return [Math.sign(c) * Math.pow(Math.abs(c), p) * w / 2, Math.sign(s) * Math.pow(Math.abs(s), p) * h / 2];
  });
}
// a smooth path through the points (Catmull-Rom), n steps between each pair
function spline(pts, n = 6) {
  const out = [], P = i => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) out.push(Vector3.CatmullRom(P(i - 1), P(i), P(i + 1), P(i + 2), k / n));
  out.push(pts[pts.length - 1].clone());
  return out;
}
const ball = (scene, d, seg = 8) => MeshBuilder.CreateSphere('gball', { diameter: d, segments: seg }, scene);
const cyl = (scene, h, d, top = d, t = 12) => MeshBuilder.CreateCylinder('gcyl', { height: h, diameterTop: top, diameterBottom: d, tessellation: t }, scene);
const ring = (scene, d, th, t = 18) => MeshBuilder.CreateTorus('gring', { diameter: d, thickness: th, tessellation: t }, scene);
// a solid of revolution from [radius, height] points, bottom to top, about y
const revolve = (scene, pts, t = 24) => MeshBuilder.CreateLathe('grev', { shape: pts.map(([r, y]) => new Vector3(r, y, 0)), tessellation: t, closed: true }, scene);

// ---- crossbow. Frame: forward +z, up +y, the string's catch (nut) on top of the tiller. The numbers the first
// person animation needs (where the prod's tips are, where the string is caught, where the bolt lies, where the
// hand grips) are exported with it.
export const XBOW = {
  tip: new Vector3(0.256, 0.01, 0.15),      // the prod's right tip (the left one mirrors it)
  nut: { y: 0.036, drawn: -0.02 },           // the string's height, and where the nut holds it drawn back
  seat: new Vector3(0, 0.042, 0.16),         // the loaded bolt's middle, lying in the groove against the string
  grip: new Vector3(0, -0.08, -0.14),        // the middle of the pistol grip
  gripAxis: new Vector3(0, 0.98, 0.18).normalize(),
};
export function buildCrossbow(scene, add, par) {
  const b = bin(scene);
  // the tiller: deep at the butt, slim through the middle, a block at the front where the prod is bound on
  const T = [[-0.278, 0.03, 0.05, -0.002], [-0.27, 0.042, 0.072, -0.003], [-0.2, 0.046, 0.07, 0], [-0.12, 0.042, 0.058, 0.005],
    [-0.04, 0.04, 0.05, 0.009], [0.1, 0.038, 0.046, 0.011], [0.165, 0.052, 0.056, 0.006], [0.25, 0.054, 0.06, 0.004], [0.275, 0.04, 0.046, 0.007]];
  b.put(loft(scene, 'xbTiller', T.map(([t, w, h, cy]) => ({ t, c: [0, cy], pts: sq(w, h, { p: 0.45 }) }))), 'wood');
  // pistol grip under it, raked back a little
  const GR = [[0.0, 0.034, 0.05, -0.128], [-0.05, 0.032, 0.045, -0.136], [-0.11, 0.035, 0.048, -0.148], [-0.145, 0.041, 0.054, -0.155], [-0.158, 0.03, 0.038, -0.158]];
  b.put(loft(scene, 'xbGrip', GR.map(([t, w, d, cz]) => ({ t, c: [0, cz], pts: oval(w, d, 16) })), { axis: 'y' }), 'wood');
  // the prod: a flat steel bow, thick at the middle and thinning to the tips, its limbs bent back towards the shooter
  const path = [];
  for (let i = 0; i <= 24; i++) { const x = -XBOW.tip.x + (i / 24) * 2 * XBOW.tip.x, a = Math.abs(x) / XBOW.tip.x; path.push(V(x, XBOW.tip.y, 0.214 - 0.045 * a * a - 0.019 * a ** 6)); }
  const prod = tube(scene, 'xbProd', path, t => 0.0064 - 0.0024 * Math.abs(t * 2 - 1) ** 1.4, 10);
  deform(prod, (x, y, z) => [x, XBOW.tip.y + (y - XBOW.tip.y) * 1.75, z]);      // taller than it is thick
  b.put(prod, 'steel');
  for (const sx of [-1, 1]) { const k = b.put(ball(scene, 0.013), 'steel'); k.position.set(sx * XBOW.tip.x, XBOW.tip.y, XBOW.tip.z); k.scaling.set(1, 1.3, 1); }
  // the bridle: cord bound round the prod and the tiller's front block
  for (const z of [0.196, 0.233]) { const c = b.put(ring(scene, 0.062, 0.0085, 14), 'cord'); c.rotation.x = Math.PI / 2; c.position.set(0, 0.004, z); c.scaling.set(0.93, 1, 1.0); }
  for (const sx of [-1, 1]) { const c = b.put(ring(scene, 0.03, 0.007, 12), 'cord'); c.position.set(sx * 0.036, 0.01, 0.214); c.rotation.z = Math.PI / 2; c.scaling.set(1, 1, 0.75); }
  // the stirrup at the front, for a foot while spanning it
  const st = [];
  for (let i = 0; i <= 14; i++) { const f = -Math.PI / 2 + (i / 14) * Math.PI; st.push(V(0.031 * Math.sin(f), -0.004 - 0.004 * Math.cos(f), 0.268 + 0.078 * Math.cos(f))); }
  b.put(tube(scene, 'xbStirrup', st, 0.0036, 6), 'iron');
  // the nut: a horn roller set in the tiller, its two claws holding the drawn string (the bolt's end sits between them)
  b.put(turn(cyl(scene, 0.034, 0.026, 0.026, 14), 0, 0, Math.PI / 2), 'horn').position.set(0, 0.024, -0.024);
  for (const sx of [-1, 1]) b.put(ball(scene, 0.01, 6), 'horn').position.set(sx * 0.0108, 0.04, -0.011);
  // iron lock plates on the sides, riveted
  for (const sx of [-1, 1]) {
    const pl = b.put(turn(cyl(scene, 0.003, 1, 1, 18), 0, 0, Math.PI / 2), 'iron');
    pl.scaling.set(1, 0.032, 0.11); pl.position.set(sx * 0.0215, 0.007, -0.05);
    for (const z of [-0.092, -0.05, -0.008]) b.put(ball(scene, 0.0065, 6), 'brass').position.set(sx * 0.0232, 0.007, z);
  }
  // trigger and its guard
  b.put(tube(scene, 'xbTrig', spline([V(0, -0.012, -0.092), V(0, -0.032, -0.096), V(0, -0.048, -0.108)], 4), t => 0.0042 - 0.0012 * t, 6), 'iron');
  b.put(tube(scene, 'xbGuard', spline([V(0, -0.014, -0.064), V(0, -0.05, -0.074), V(0, -0.066, -0.1), V(0, -0.062, -0.124)], 5), 0.0028, 6), 'iron');
  // brass cap on the butt
  const cap = b.put(turn(cyl(scene, 0.006, 1, 1, 16), Math.PI / 2), 'brass'); cap.scaling.set(0.032, 0.05, 1); cap.position.set(0, -0.002, -0.279);
  const out = b.done(add, par, 'xbow');
  out.xbow = XBOW;
  return out;
}
// a crossbow bolt, along +y (point up), centred: a wooden shaft, a square iron head, two leather vanes
export function buildBolt(scene, add, par, { len = 0.36 } = {}) {
  const shaft = add(lathe(scene, 'boltShaft', len, t => 0.0058 - 0.001 * t, { tess: 7, steps: 4, round: 0.2 }), 'wood', par);
  const b = bin(scene);
  const head = b.put(cyl(scene, 0.045, 0.018, 0, 4), 'iron'); head.position.y = len / 2 + 0.018;
  b.put(cyl(scene, 0.014, 0.0135, 0.0135, 8), 'iron').position.y = len / 2 - 0.004;
  for (const sx of [-1, 1]) {
    const v = MeshBuilder.CreatePlane('vane', { width: 0.013, height: 0.06, sideOrientation: Mesh.DOUBLESIDE }, scene);
    deform(v, (x, y, z) => [x * (0.55 - y / 0.06 * 0.9) + 0.0065, y, z]);       // swept: narrow at the front
    v.position.set(sx * 0.0058, -len / 2 + 0.05, 0); if (sx < 0) v.rotation.y = Math.PI;
    b.put(v, 'leather');
  }
  b.done(add, shaft, 'bolt');
  return shaft;
}

// ---- sword. Frame: the grip's middle at the origin, the blade up +y, its edges along x and flats facing ±z.
export function buildSword(scene, add, par, { blade = true } = {}) {
  const b = bin(scene);
  // grip: leather over wood, swelling a little in the middle, with a steel ferrule at each end
  b.put(lathe(scene, 'swGrip', 0.15, t => 0.0158 + 0.0018 * Math.sin(t * Math.PI), { tess: 12, steps: 10, round: 0.1 }), 'leather');
  for (const y of [-0.072, 0.072]) b.put(ring(scene, 0.033, 0.006, 14), 'brass').position.y = y;
  // the guard: quillons curving towards the blade, ending in knobs; a lozenge where the blade goes through
  const q = []; for (let i = 0; i <= 12; i++) { const x = -0.1 + i / 12 * 0.2; q.push(V(x, 0.09 + 0.018 * (x / 0.1) ** 2, 0)); }
  const quil = tube(scene, 'swGuard', q, t => 0.0062 + 0.0045 * Math.cos((t - 0.5) * Math.PI), 10);
  deform(quil, (x, y, z) => [x, y, z * 0.75]);
  b.put(quil, 'brass');
  for (const sx of [-1, 1]) b.put(ball(scene, 0.019, 8), 'brass').position.set(sx * 0.101, 0.108, 0);
  const lz = b.put(ball(scene, 1, 8), 'brass'); lz.scaling.set(0.03, 0.04, 0.024); lz.position.y = 0.09;
  // wheel pommel, its face across the blade's flat, a peen on the end
  const pom = b.put(turn(revolve(scene, [[0, -0.012], [0.02, -0.012], [0.025, -0.006], [0.025, 0.006], [0.02, 0.012], [0.009, 0.014], [0, 0.0145]], 20), Math.PI / 2), 'brass');
  pom.position.y = -0.1;
  b.put(cyl(scene, 0.01, 0.012, 0.009, 8), 'brass').position.y = -0.127;
  if (blade) {
    // the blade: a flattened diamond with keen edges and a fuller down the flats, tapering to the point
    const B = [[0.095, 0.05, 0.012, 0], [0.12, 0.05, 0.011, 0.3], [0.2, 0.048, 0.0098, 0.55], [0.35, 0.045, 0.0086, 0.55], [0.5, 0.041, 0.0076, 0.45],
      [0.6, 0.037, 0.0067, 0.2], [0.68, 0.031, 0.006, 0], [0.74, 0.022, 0.005, 0], [0.78, 0.011, 0.0035, 0], [0.8, 0.002, 0.001, 0]];
    const bl = loft(scene, 'swBlade', B.map(([t, w, th, f]) => ({ t, pts: bladeSection(w, th, { sharp: 0.55, fuller: f, n: 20 }) })), { axis: 'y' });
    b.put(swapUV(bl, 3, 0.3), 'steel');    // brushed lines along the blade
  }
  return b.done(add, par, 'sword');
}
// a scabbard for the same sword (frame as the sword's: the throat at y 0.09, down to the chape at -0.69)
export function buildScabbard(scene, add, par) {
  const b = bin(scene);
  const S = [[0.095, 0.058, 0.022], [0.08, 0.06, 0.024], [-0.3, 0.054, 0.02], [-0.6, 0.042, 0.017], [-0.68, 0.03, 0.014], [-0.705, 0.012, 0.01]];
  b.put(loft(scene, 'scab', S.map(([t, w, d]) => ({ t, pts: sq(w, d, { p: 0.7, n: 16 }) })), { axis: 'y' }), 'dleather');
  for (const y of [0.075, -0.2]) { const c = b.put(turn(ring(scene, 1, 0.08, 14)), 'brass'); c.scaling.set(0.064, 0.12, 0.028); c.position.y = y; }
  const ch = b.put(cyl(scene, 0.07, 0.016, 0.05, 10), 'brass'); ch.scaling.z = 0.5; ch.position.y = -0.67;
  return b.done(add, par, 'scab');
}

// ---- round shield. Frame: the painted face towards +z, the centre at the origin, the grip on the back (-z).
// faceKey is the key add() turns into the face's material (a painted shieldFaceMat).
export function buildShield(scene, add, par, { R = 0.26, faceKey = 'face', grip = true } = {}) {
  const b = bin(scene), dome = 0.022, th = 0.011;
  const front = r => th / 2 + dome * (1 - (r / R) ** 2), backZ = r => -th / 2 + dome * 0.9 * (1 - (r / R) ** 2);
  const N = 14, fr = [], br = [];
  for (let i = N; i >= 0; i--) fr.push([R * i / N, front(R * i / N)]);           // rim to centre: faces outwards (front)
  for (let i = 0; i <= N; i++) br.push([R * i / N, backZ(R * i / N)]);           // centre to rim: faces the holder
  b.put(planarUV(turn(revolve(scene, fr, 36), Math.PI / 2), 2 * R), faceKey);
  b.put(planarUV(turn(revolve(scene, br, 36), Math.PI / 2), 2 * R), 'planks');
  const rim = b.put(ring(scene, 2 * R, 0.02, 40), 'iron'); rim.rotation.x = Math.PI / 2;
  // clinch nails round the rim
  for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, r = R - 0.02; b.put(ball(scene, 0.008, 5), 'iron').position.set(Math.cos(a) * r, Math.sin(a) * r, front(r) + 0.0005); }
  // the boss: a flange and a dome, riveted on
  const boss = b.put(turn(revolve(scene, [[0, 0], [0.074, 0], [0.074, 0.004], [0.06, 0.006], [0.057, 0.013], [0.05, 0.03], [0.036, 0.045], [0.018, 0.053], [0, 0.055]], 24), Math.PI / 2), 'iron');
  boss.position.z = front(0) - 0.004;
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.5; b.put(ball(scene, 0.01, 6), 'iron').position.set(Math.cos(a) * 0.066, Math.sin(a) * 0.066, front(0.066) + 0.003); }
  // on the back: two iron straps across the planks, following their curve, and the grip across the boss's hollow
  for (const y0 of [-0.125, 0.125]) {
    const xm = Math.sqrt((R - 0.016) ** 2 - y0 * y0), S = [];
    for (let i = 0; i <= 12; i++) { const x = -xm + (i / 12) * 2 * xm; S.push({ t: x, c: [y0, backZ(Math.hypot(x, y0)) - 0.002], pts: sq(0.03, 0.004, { p: 0.5, n: 12 }) }); }
    b.put(loft(scene, 'shStrap', S, { axis: 'x' }), 'iron');
    for (const x of [-xm + 0.02, -xm * 0.35, xm * 0.35, xm - 0.02]) b.put(ball(scene, 0.009, 5), 'iron').position.set(x, y0, backZ(Math.hypot(x, y0)) - 0.0045);
  }
  if (grip) b.put(tube(scene, 'shGrip', spline([V(-0.115, 0, backZ(0.115)), V(-0.075, 0, -0.026), V(0, 0, -0.034), V(0.075, 0, -0.026), V(0.115, 0, backZ(0.115))], 4), 0.0125, 10), 'leather');
  return b.done(add, par, 'shield');
}
export const SHIELD_GRIP = new Vector3(0, 0, -0.033);

// ---- torch. Frame: the haft along +y from `bottom`, the rags' middle at `head`. Returns where the flame goes.
export function buildTorch(scene, add, par, { bottom = -0.25, head = 0.25 } = {}) {
  const b = bin(scene), top = head - 0.04, len = top - bottom;
  const haft = lathe(scene, 'tHaft', len, t => 0.0205 - 0.005 * t + 0.0012 * Math.sin(t * 19), { tess: 10, steps: 10, round: 0.3 });
  haft.position.y = (top + bottom) / 2;
  b.put(swapUV(haft, 1, 0.7), 'wood');
  // rags wound round and round the top, lumpy and charred
  const rag = lathe(scene, 'tRag', 0.11, t => 0.027 + 0.008 * Math.sin(Math.PI * (0.2 + 0.8 * t)), { tess: 16, steps: 18, round: 0.6 });
  deform(rag, (x, y, z) => {
    const a = Math.atan2(z, x), k = 1 + 0.06 * Math.sin(a + y * 190) ** 2 + 0.05 * Math.sin(3 * a - y * 70) + 0.03 * Math.sin(5 * a + y * 150);
    return [x * k, y, z * k];
  });
  rag.position.y = head;
  b.put(swapUV(rag), 'pitch');
  // cord binding the rags on
  for (const dy of [-0.062, -0.072]) b.put(ring(scene, 0.046, 0.006, 14), 'cord').position.y = head + dy;
  b.done(add, par, 'torch');
  return head + 0.08;
}

// ---- a gloved hand closed round a grip. The fist's own frame is a left hand: the handle along x (thumb towards
// +x), the palm above it (+y), the fingers reaching forward (+z) and curling down round it; the right hand mirrors
// it. Placed by: at (the handle's middle inside the fist), axis (the way the thumb end of the fist points), and the
// way the forearm leaves it (toElbow; or fwd, from the wrist to the knuckles). r is the handle's radius.
// s scales the whole hand (r is then in the hand's own units).
// Returns the hand's node and the wrist's position in the parent's frame, where a cuff and forearm can start.
export function buildFist(scene, add, par, { at = Vector3.Zero(), axis = Vector3.Up(), toElbow = new Vector3(0, -1, -1), fwd = null, right = true, r = 0.02, key = 'glove', s = 1 } = {}) {
  const X0 = axis.normalizeToNew(), F = fwd ? fwd.clone() : toElbow.scale(-1);
  F.subtractInPlace(X0.scale(Vector3.Dot(F, X0))).normalize();
  const X = right ? X0.scale(-1) : X0, Y = Vector3.Cross(F, X);
  const q = Quaternion.RotationQuaternionFromAxis(X, Y, F);
  const hand = new TransformNode('fist', scene); hand.parent = par; hand.position.copyFrom(at); hand.rotationQuaternion = q; hand.scaling.setAll(s);
  const m = right ? -1 : 1, P = (x, y, z) => V(m * x, y, z);
  const b = bin(scene);
  // palm and the back of the hand, and the ball of the thumb
  const palm = b.put(ball(scene, 1, 12), key); palm.scaling.set(0.086, 0.04, 0.09); palm.position.copyFrom(P(0, r + 0.014, -0.034));
  const heel = b.put(ball(scene, 1, 10), key); heel.scaling.set(0.072, 0.044, 0.05); heel.position.copyFrom(P(0, r + 0.014, -0.07));
  const pad = b.put(ball(scene, 1, 8), key); pad.scaling.set(0.032, 0.032, 0.05); pad.position.copyFrom(P(0.028, r + 0.004, -0.05));
  // fingers: from the knuckles over the top of the handle, down its far side and under it (a big handle gets
  // less of a wrap: fingers are only so long)
  const fx = [0.027, 0.009, -0.009, -0.026], reach = [1, 1.05, 0.97, 0.82], fr = [0.0098, 0.0103, 0.0097, 0.0087];
  for (let i = 0; i < 4; i++) {
    const R = r + fr[i] + 0.0008, sweep = Math.min(Math.PI * 0.98, 0.1 / R) * reach[i];
    const path = [P(fx[i], r + 0.015, -0.026)];
    for (let k = 0; k <= 8; k++) { const t = Math.PI / 2 - sweep * k / 8; path.push(P(fx[i] * (1 - 0.12 * k / 8), R * Math.sin(t), R * Math.cos(t))); }
    b.put(tube(scene, 'finger', path, t => fr[i] * (1 - 0.15 * t), 7), key);
  }
  // the thumb: from the heel of the hand, round the near side, closing over the fingertips
  const R = r + 0.011;
  b.put(tube(scene, 'thumb', spline([P(0.032, r + 0.006, -0.055), P(0.044, r * 0.3, -R - 0.004), P(0.04, -R * 0.45, -R * 0.95), P(0.027, -R * 0.9, -R * 0.42)], 4), t => 0.0124 - 0.003 * t, 7), key);
  b.done(add, hand, 'fist');
  const wrist = Vector3.TransformCoordinates(V(0, r + 0.016, -0.078), Matrix.Compose(new Vector3(s, s, s), q, at));
  return { hand, wrist };
}

// ---- the other hand weapons. Frame as the sword's: the fist at the origin, the business end up +y, edges along x.
// a haft of ash wood from y0 to y1, leather where the hands go
function haft(scene, b, y0, y1, d, wraps = [[-0.075, 0.075]]) {
  const h = lathe(scene, 'haft', y1 - y0, t => d / 2 * (1 + 0.05 * Math.sin(t * 9)), { tess: 10, steps: 14, round: 0.15 }); h.position.y = (y0 + y1) / 2; b.put(swapUV(h, 2, 0.5), 'wood');
  for (const [a, c] of wraps) { const l = lathe(scene, 'wrap', c - a, t => d / 2 + 0.0022 + 0.0008 * Math.sin(t * 60), { tess: 12, steps: 26, round: 0.05 }); l.position.y = (a + c) / 2; b.put(l, 'leather'); }
}
// a flat plate from an outline in x and y, thick in the middle and thin where edge(x, y) says so
function blade(scene, name, rows, thick) {
  // rows: [y, x from, x to, thickness from, thickness to]; each row is a flat diamond across
  return loft(scene, name, rows.map(([y, x0, x1, t0, t1]) => ({ t: y, pts: [[x1, 0], [(x0 + x1) / 2, thick * Math.max(t0, t1)], [x0, thick * t0], [x0, -thick * t0], [(x0 + x1) / 2, -thick * Math.max(t0, t1)]] })), { axis: 'y' });
}
export function buildAxe(scene, add, par) {
  const b = bin(scene);
  haft(scene, b, -0.16, 0.52, 0.031);
  b.put(ball(scene, 0.042, 8), 'iron').position.y = -0.165;
  // the head: a socket round the haft, and a bearded blade flaring to a curved edge
  const sock = b.put(cyl(scene, 0.085, 0.05, 0.046, 10), 'iron'); sock.position.y = 0.455;
  const R = []; for (let i = 0; i <= 12; i++) { const u = i / 12, y = 0.33 + 0.225 * u, k = Math.abs(u - 0.56) / 0.56, e = 0.185 - 0.05 * k * k; const root = u < 0.36 ? 0.012 + (0.36 - u) * 0.27 : u > 0.82 ? 0.012 + (u - 0.82) * 0.3 : 0.012; R.push([y, root, e, u < 0.36 || u > 0.82 ? 0.35 : 1, 1]); }
  b.put(turn(blade(scene, 'axBlade', R, 0.0095), 0, -Math.PI / 2), 'steel');      // (the edge faces +z: the way it is swung)
  // the back: a short square poll
  const poll = b.put(MeshBuilder.CreateBox('axPoll', { width: 0.03, height: 0.05, depth: 0.05 }, scene), 'iron'); poll.position.set(0, 0.455, -0.036);
  return b.done(add, par, 'axe');
}
export function buildMace(scene, add, par) {
  const b = bin(scene);
  haft(scene, b, -0.14, 0.4, 0.029);
  b.put(ball(scene, 0.044, 8), 'brass').position.y = -0.145;
  for (const y of [0.1, 0.37]) b.put(ring(scene, 0.034, 0.008, 14), 'brass').position.y = y;
  b.put(revolve(scene, [[0, 0.36], [0.03, 0.365], [0.034, 0.4], [0.034, 0.48], [0.026, 0.505], [0.012, 0.53], [0, 0.55]], 16), 'iron');
  // seven flanges round the head
  for (let i = 0; i < 7; i++) {
    const f = blade(scene, 'flange', [[0.375, 0.02, 0.036, 1, 1], [0.41, 0.02, 0.07, 1, 1], [0.445, 0.02, 0.082, 1, 1], [0.475, 0.02, 0.066, 1, 1], [0.505, 0.015, 0.03, 1, 1]], 0.007);
    b.put(turn(f, 0, i / 7 * Math.PI * 2), 'steel');
  }
  return b.done(add, par, 'mace');
}
export const SPEAR_LEFT = 0.4, GREAT_LEFT = -0.135;       // where the left hand holds them
export function buildSpear(scene, add, par) {
  const b = bin(scene);
  haft(scene, b, -0.62, 1.02, 0.03, [[-0.08, 0.08], [SPEAR_LEFT - 0.07, SPEAR_LEFT + 0.07]]);
  b.put(cyl(scene, 0.09, 0.006, 0.032, 10), 'iron').position.y = -0.655;
  b.put(revolve(scene, [[0.018, 0.96], [0.0195, 0.98], [0.018, 1.05], [0.011, 1.11], [0, 1.115]], 14), 'iron');
  for (const y of [0.955, 0.94]) b.put(ring(scene, 0.036, 0.007, 14), 'cord').position.y = y;
  const B = [[1.09, 0.018, 0.012, 0], [1.13, 0.052, 0.012, 0], [1.17, 0.062, 0.011, 0], [1.24, 0.046, 0.009, 0], [1.31, 0.024, 0.006, 0], [1.36, 0.002, 0.001, 0]];
  b.put(swapUV(loft(scene, 'spBlade', B.map(([t, w, th, f]) => ({ t, pts: bladeSection(w, th, { sharp: 0.55, fuller: f, n: 20 }) })), { axis: 'y' }), 3, 0.3), 'steel');
  return b.done(add, par, 'spear');
}
export function buildGreatsword(scene, add, par) {
  const b = bin(scene);
  const g = lathe(scene, 'gsGrip', 0.3, t => 0.0165 + 0.002 * Math.sin(t * Math.PI), { tess: 12, steps: 18, round: 0.1 }); g.position.y = -0.065; b.put(g, 'leather');
  for (const y of [-0.21, -0.065, 0.08]) b.put(ring(scene, 0.036, 0.006, 14), 'iron').position.y = y;
  const q = []; for (let i = 0; i <= 12; i++) { const x = -0.155 + i / 12 * 0.31; q.push(V(x, 0.1 + 0.03 * (x / 0.155) ** 2, 0)); }
  b.put(tube(scene, 'gsGuard', q, t => 0.0085 + 0.004 * Math.cos((t - 0.5) * Math.PI), 10), 'iron');
  for (const sx of [-1, 1]) b.put(ball(scene, 0.026, 8), 'iron').position.set(sx * 0.158, 0.131, 0);
  b.put(ball(scene, 0.052, 10), 'iron').position.y = -0.235;
  const B = [[0.1, 0.04, 0.014, 0], [0.13, 0.045, 0.013, 0.3], [0.24, 0.045, 0.012, 0.5], [0.245, 0.064, 0.012, 0.55], [0.5, 0.06, 0.0105, 0.55], [0.8, 0.052, 0.009, 0.45], [1.0, 0.044, 0.0075, 0.1], [1.1, 0.03, 0.006, 0], [1.17, 0.002, 0.001, 0]];
  b.put(swapUV(loft(scene, 'gsBlade', B.map(([t, w, th, f]) => ({ t, pts: bladeSection(w, th, { sharp: 0.55, fuller: f, n: 20 }) })), { axis: 'y' }), 4, 0.3), 'steel');
  // two small lugs above the bare part of the blade
  for (const sx of [-1, 1]) { const l = b.put(cyl(scene, 0.05, 0.001, 0.02, 4), 'steel'); l.rotation.z = -sx * 1.1; l.position.set(sx * 0.045, 0.25, 0); }
  return b.done(add, par, 'great');
}
export function buildDagger(scene, add, par) {
  const b = bin(scene);
  b.put(lathe(scene, 'dgGrip', 0.115, t => 0.0145 + 0.0025 * Math.sin(t * Math.PI), { tess: 12, steps: 10, round: 0.1 }), 'dleather');
  const gd = b.put(cyl(scene, 0.012, 0.03, 0.03, 12), 'brass'); gd.scaling.x = 3.2; gd.position.y = 0.064;
  const pm = b.put(cyl(scene, 0.012, 0.03, 0.036, 12), 'brass'); pm.scaling.x = 1.4; pm.position.y = -0.064;
  const B = [[0.066, 0.032, 0.009, 0], [0.09, 0.032, 0.0085, 0.4], [0.2, 0.026, 0.007, 0.3], [0.28, 0.016, 0.005, 0], [0.325, 0.002, 0.001, 0]];
  b.put(swapUV(loft(scene, 'dgBlade', B.map(([t, w, th, f]) => ({ t, pts: bladeSection(w, th, { sharp: 0.55, fuller: f, n: 20 }) })), { axis: 'y' }), 2, 0.3), 'steel');
  return b.done(add, par, 'dagger');
}
// ---- longbow. Frame: the grip at the origin, the limbs along y, the arrow flies +z, the string behind (-z).
export const LBOW = { tip: new Vector3(0, 0.6, -0.15), rest: -0.15, drawn: -0.5, arrow: 0.66, seat: new Vector3(0.012, 0.03, 0) };
export function buildLongbow(scene, add, par) {
  const b = bin(scene), T = LBOW.tip, S = [];
  for (let i = -12; i <= 12; i++) { const u = i / 12, k = Math.abs(u); S.push({ t: u * T.y, c: [0, T.z * k ** 1.7 + 0.012 * (k > 0.93 ? (k - 0.93) * 14 : 0)], pts: oval(0.03 - 0.017 * k, 0.034 - 0.02 * k, 12) }); }
  b.put(loft(scene, 'lbStave', S, { axis: 'y' }), 'walnut');
  const wrap = lathe(scene, 'lbGrip', 0.12, () => 0.0185, { tess: 12, steps: 14, round: 0.1 }); b.put(wrap, 'leather');
  for (const s of [-1, 1]) { const n = b.put(cyl(scene, 0.035, 0.017, 0.012, 8), 'horn'); n.position.set(0, s * (T.y - 0.005), T.z + 0.004); }
  return b.done(add, par, 'longbow');
}
// every weapon by its item name, for what lies on the ground
export const BUILD = { crossbow: buildCrossbow, sword: buildSword, axe: buildAxe, mace: buildMace, spear: buildSpear, greatsword: buildGreatsword, dagger: buildDagger, longbow: buildLongbow, shield: (s, a, p) => buildShield(s, a, p, { faceKey: 'planks' }) };
