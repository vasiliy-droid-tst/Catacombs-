// The living who went bad: raiders in patched leather with a scarf over the face, their archers under a hood, and the
// sorcerers they follow, in a wine-red robe with a staff of fire. They hang off the same joints as the dead (skeleton.js)
// and are baked into a few meshes per joint; each one's coat, hair and skin are picked afterwards (dress).
import { MeshBuilder, StandardMaterial, Color3 } from '../vendor/babylon.js';
import { makeSurface } from './textures.js';

function part(parent, mesh, pos, mat, rot) {
  mesh.parent = parent; if (pos) mesh.position.copyFrom(pos); if (rot) mesh.rotation.copyFrom(rot);
  mesh.material = mat; mesh.isPickable = false; return mesh;
}
const keep = m => { m.metadata = { ...(m.metadata || {}), keep: true }; return m; };
const ragged = (a, k = 1) => (Math.sin(a * 7.3) * 0.5 + Math.sin(a * 13.1 + 1.7) * 0.3 + Math.sin(a * 23.9 + 0.3) * 0.2) * k;
const ball = (scene, d, seg = 10) => MeshBuilder.CreateSphere('b', { diameter: d, segments: seg }, scene);
const box = (scene, w, h, d) => MeshBuilder.CreateBox('x', { width: w, height: h, depth: d }, scene);
const cyl = (scene, h, top, bot, tess = 10) => MeshBuilder.CreateCylinder('y', { height: h, diameterTop: top, diameterBottom: bot, tessellation: tess }, scene);
const torus = (scene, d, t, tess = 16) => MeshBuilder.CreateTorus('t', { diameter: d, thickness: t, tessellation: tess }, scene);

let HM = null;
const COATS = [[0.34, 0.2, 0.12], [0.2, 0.24, 0.17], [0.27, 0.22, 0.25]], HAIRS = [[0.09, 0.06, 0.04], [0.3, 0.17, 0.08], [0.33, 0.31, 0.29]], SKINS = [[0.72, 0.5, 0.38], [0.55, 0.36, 0.25], [0.8, 0.6, 0.48]], SCARVES = [[0.42, 0.09, 0.07], [0.12, 0.16, 0.24], [0.4, 0.33, 0.2]];
export function humanMats(scene) {
  if (HM) return HM;
  const col = c => new Color3(...c);
  const mk = (n, d, sp = 0.05, power = 16) => { const m = new StandardMaterial(n, scene); m.diffuseColor = col(d); m.specularColor = new Color3(sp, sp, sp); m.specularPower = power; m.maxSimultaneousLights = 10; return m; };
  const surf = (m, kind, opts) => { const s = makeSurface(scene, kind, opts); m.diffuseTexture = s.diffuse; m.bumpTexture = s.normal; return m; };
  const glow = (n, c) => { const m = new StandardMaterial(n, scene); m.emissiveColor = col(c); m.diffuseColor = Color3.Black(); m.disableLighting = true; return m; };
  const set = (n, l, f) => l.map((c, i) => f(n + i, c));
  HM = {
    skin: set('huSkin', SKINS, (n, c) => mk(n, c, 0.12, 24)), hair: set('huHair', HAIRS, (n, c) => mk(n, c, 0.14, 20)),
    coat: set('huCoat', COATS, (n, c) => surf(mk(n, c, 0.1, 18), 'leather', { tile: 4 })), scarf: set('huScarf', SCARVES, (n, c) => surf(mk(n, c, 0.03), 'cloth', { tile: 6 })),
    white: mk('huWhite', [0.85, 0.82, 0.76], 0.5, 60), iris: mk('huIris', [0.07, 0.05, 0.04], 0.7, 70), lip: mk('huLip', [0.45, 0.24, 0.2], 0.1),
    linen: surf(mk('huLinen', [0.45, 0.4, 0.32], 0.03), 'cloth', { tile: 6 }), trous: surf(mk('huTrous', [0.17, 0.15, 0.13], 0.03), 'cloth', { tile: 6 }),
    robe: surf(mk('soRobe', [0.36, 0.05, 0.08], 0.06), 'cloth', { tile: 9 }), lining: surf(mk('soLining', [0.1, 0.07, 0.1], 0.04), 'cloth', { tile: 8 }), pale: mk('soSkin', [0.72, 0.6, 0.52], 0.16, 26),
    beard: mk('soBeard', [0.07, 0.06, 0.07], 0.2, 24), ink: mk('soInk', [0.25, 0.05, 0.05], 0.1), fire: glow('soFire', [1, 0.5, 0.12]), eye: glow('soEye', [1, 0.55, 0.15]),
  };
  return HM;
}
// each one its own man: swap the shared materials of a copy for another of the set (n: which)
export function dress(sk, n) {
  if (!HM) return;
  const pick = k => (n * (k * 2 + 1) + k + (n >> 1)) % 3, map = new Map();
  ['skin', 'hair', 'coat', 'scarf'].forEach((s, k) => { const to = HM[s][pick(k)]; for (const m of HM[s]) map.set(m, to); });
  for (const m of sk.root.getChildMeshes()) if (map.has(m.material)) m.material = map.get(m.material);
}

