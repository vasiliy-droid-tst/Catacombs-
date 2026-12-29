// Levers, their signs and the drawing by the gate on screen (rules: levers.js). The signs are painted here in code: one small picture for all.
import { Mesh, MeshBuilder, StandardMaterial, DynamicTexture, Color3 } from '../vendor/babylon.js';
import { SIGNS, LEVER } from './levers.js';

const CELLS = [...SIGNS, 'dot1', 'dot2', 'dot3'], C = 4, R = 3, S = 128; let paint = null;
const DRAW = {
  sun(g) { g.beginPath(); g.arc(0, 0, 20, 0, 7); g.fill(); for (let i = 0; i < 10; i++) { const a = i * 0.628; g.beginPath(); g.moveTo(Math.cos(a) * 29, Math.sin(a) * 29); g.lineTo(Math.cos(a) * 47, Math.sin(a) * 47); g.stroke(); } },
  moon(g) { g.beginPath(); g.arc(0, 0, 42, 0.75, 5.53); g.arc(20, 0, 31, 5.1, 1.18, true); g.fill(); },
  eye(g) { g.beginPath(); g.moveTo(-48, 0); g.quadraticCurveTo(0, -46, 48, 0); g.quadraticCurveTo(0, 46, -48, 0); g.stroke(); g.beginPath(); g.arc(0, 0, 13, 0, 7); g.fill(); },
  hand(g) { g.beginPath(); g.ellipse(0, 18, 21, 24, 0, 0, 7); g.fill(); g.lineWidth = 11; for (const [x, y, a, b] of [[-15, 4, -24, -30], [-5, 0, -8, -44], [6, 0, 8, -44], [15, 4, 24, -32], [18, 24, 43, 4]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(a, b); g.stroke(); } },
  snake(g) { g.lineWidth = 11; g.beginPath(); g.moveTo(-44, 32); g.bezierCurveTo(-20, 60, -14, -18, 4, 10); g.bezierCurveTo(24, 42, 36, 6, 22, -14); g.bezierCurveTo(8, -32, -6, -34, 10, -42); g.stroke(); g.beginPath(); g.ellipse(17, -42, 14, 9, 0.2, 0, 7); g.fill(); },
  tree(g) { g.beginPath(); g.moveTo(0, 48); g.lineTo(0, -10); g.moveTo(0, 22); g.lineTo(-20, 2); g.moveTo(0, 12); g.lineTo(20, -8); g.stroke(); for (const [x, y, r] of [[0, -26, 19], [-26, -8, 14], [26, -16, 14]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } },
  fish(g) { g.beginPath(); g.moveTo(-38, 0); g.quadraticCurveTo(0, -36, 28, 0); g.quadraticCurveTo(0, 36, -38, 0); g.fill(); g.beginPath(); g.moveTo(20, 0); g.lineTo(48, -22); g.lineTo(48, 22); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(-20, -5, 5, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over'; },
  crown(g) { g.beginPath(); g.moveTo(-40, 32); g.lineTo(-46, -24); g.lineTo(-20, 2); g.lineTo(0, -38); g.lineTo(20, 2); g.lineTo(46, -24); g.lineTo(40, 32); g.fill(); },
  dot1(g) { g.beginPath(); g.arc(0, 0, 17, 0, 7); g.fill(); }, dot2(g) { for (const x of [-26, 26]) { g.beginPath(); g.arc(x, 0, 17, 0, 7); g.fill(); } }, dot3(g) { for (const x of [-42, 0, 42]) { g.beginPath(); g.arc(x, 0, 17, 0, 7); g.fill(); } },
};
function paintMat(scene) {
  if (paint) return paint;
  const tex = new DynamicTexture('signs', { width: S * C, height: S * R }, scene, true), g = tex.getContext(); g.clearRect(0, 0, S * C, S * R);
  CELLS.forEach((n, i) => { g.save(); g.translate((i % C + 0.5) * S, (Math.floor(i / C) + 0.5) * S); g.fillStyle = g.strokeStyle = '#f0a63c'; g.lineWidth = 9; g.lineCap = g.lineJoin = 'round'; DRAW[n](g); g.restore(); });
  tex.update(); tex.hasAlpha = true;
  paint = new StandardMaterial('signPaint', scene); paint.diffuseTexture = tex; paint.useAlphaFromDiffuseTexture = false; paint.specularColor = Color3.Black(); paint.emissiveColor = new Color3(0.42, 0.42, 0.42); paint.backFaceCulling = false; return paint;
}
// a sign on the wall at p, `o` metres to the viewer's right, y up from the floor
function sign(scene, p, name, o, y, size) {
  const i = CELLS.indexOf(name), u = (i % C) / C, v = 1 - (Math.floor(i / C) + 1) / R, m = MeshBuilder.CreatePlane('sign', { size }, scene), q = m.getVerticesData('uv');
  for (let j = 0; j < q.length; j += 2) { q[j] = u + q[j] / C; q[j + 1] = v + q[j + 1] / R; } m.setVerticesData('uv', q);
  m.position.set(p.x - p.nz * o + p.nx * 0.115, p.h + y, p.z + p.nx * o + p.nz * 0.115); m.rotation.y = Math.atan2(-p.nx, -p.nz); return m;
}
const slab = (scene, p, y, w, h) => { const m = MeshBuilder.CreateBox('slab', { width: w, height: h, depth: 0.4 }, scene); m.position.set(p.x - p.nx * 0.1, p.h + y, p.z - p.nz * 0.1); m.rotation.y = Math.atan2(p.nx, p.nz); return m; };
export const UP = 0.6, DOWN = 2.35;       // how the arm leans out from the wall
export function leverMeshes(scene, M, W, zone) {
  const out = [], put = (l, mat, name) => { const m = l.length > 1 ? Mesh.MergeMeshes(l, true, true) : l[0]; m.name = name; m.material = mat; m.metadata = null; m.isPickable = false; m.freezeWorldMatrix(); out.push(m); return m; };
  for (const l of W.levers || []) if (l.zone === zone) {
    const yaw = Math.atan2(l.nx, l.nz), at = (m, d, y) => { m.position.set(l.x + l.nx * d, l.h + y, l.z + l.nz * d); m.rotation.y = yaw; return m; };
    put([slab(scene, l, 1.74, 0.52, 0.52)], M.headstone, 'leverSlab'); put([sign(scene, l, l.sign, 0, 1.74, 0.44)], paintMat(scene), 'leverSign');
    put([at(MeshBuilder.CreateBox('plate', { width: 0.2, height: 0.44, depth: 0.3 }, scene), -0.06, LEVER.high), ...[-0.07, 0.07].map(o => { const m = MeshBuilder.CreateBox('ear', { width: 0.035, height: 0.16, depth: 0.12 }, scene); m.position.set(l.x + l.nx * 0.13 + l.nz * o, l.h + LEVER.high, l.z + l.nz * 0.13 - l.nx * o); m.rotation.y = yaw; return m; })], M.iron, 'leverPlate');
    const rod = MeshBuilder.CreateCylinder('rod', { height: 0.46, diameterTop: 0.035, diameterBottom: 0.05, tessellation: 8 }, scene), knob = MeshBuilder.CreateSphere('knob', { diameter: 0.105, segments: 8 }, scene); rod.position.y = 0.23; knob.position.y = 0.47;
    const arm = Mesh.MergeMeshes([rod, knob], true, true); arm.name = 'leverArm'; arm.material = M.iron; arm.lever = l.id; arm.metadata = null; arm.isPickable = false; at(arm, 0.12, LEVER.high); arm.rotation.x = l.on ? DOWN : UP; out.push(arm);
  }
  for (const g of W.gates || []) if (g.zone === zone && g.sign) {
    const n = g.order.length, p = g.sign, o = i => (i - (n - 1) / 2) * 0.5;
    put([slab(scene, p, 1.55, 0.5 * n + 0.1, 0.78)], M.headstone, 'drawingSlab'); put(g.order.flatMap((id, i) => [sign(scene, p, W.levers[id].sign, o(i), 1.65, 0.44), ...(n > 1 ? [sign(scene, p, 'dot' + (i + 1), o(i), 1.3, 0.17)] : [])]), paintMat(scene), 'drawing');
  }
  return out;
}
