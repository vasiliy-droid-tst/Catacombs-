// One bending skin per creature: the bodies of bodies.js (made offline from MakeHuman) on the joints of skeleton.js.
// The mesh and the picture of a kind are shared by all of that kind; each creature has its own bones.
import { Mesh, VertexData, Vector3, StandardMaterial, Texture, DynamicTexture, Color3 } from '../vendor/babylon.js';
import { BODIES } from './bodies.js';

const raw = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
let shared = null;
function common() {
  if (shared) return shared;
  const B = BODIES, uv = Float32Array.from(raw(B.uv, Uint16Array), v => v / 65535);
  shared = { uv, bi: Float32Array.from(raw(B.bi, Uint8Array)), bw: Float32Array.from(raw(B.bw, Uint8Array), v => v / 255), near: raw(B.near, Uint16Array), far: raw(B.far, Uint16Array) };
  return shared;
}
export const BODY_BONES = BODIES.bones;
export const hasBody = kind => !!BODIES.kinds[kind];
export const bodyOf = kind => BODIES.kinds[kind];
// the body's points and normals as numbers
function points(kind) {
  const K = BODIES.kinds[kind];
  if (!K.P) { const p = raw(K.p, Uint16Array), m = raw(K.m, Int8Array); K.P = Float32Array.from(p, (v, i) => K.lo[i % 3] + v / 65535 * K.sz[i % 3]); K.N = Float32Array.from(m, v => v / 127); }
  return K;
}
// what polished metal mirrors: a dark hall with a band of torchlight in it (a small picture drawn once, seen by the way a surface faces)
let shineTex = null;
export function sheen(scene) {
  if (shineTex) return shineTex;
  const S = 128, t = shineTex = new DynamicTexture('sheen', { width: S, height: S }, scene, true), c = t.getContext(), g = c.createLinearGradient(0, 0, 0, S);
  for (const [k, v] of [[0, '#3a3024'], [0.2, '#8a7350'], [0.3, '#fff0c8'], [0.36, '#a07c48'], [0.5, '#2a2018'], [0.72, '#0c0a0a'], [0.86, '#3a2614'], [1, '#120c08']]) g.addColorStop(k, v);
  c.fillStyle = g; c.fillRect(0, 0, S, S);
  for (const [x, y, r, a] of [[0.24, 0.3, 0.2, 0.8], [0.8, 0.42, 0.13, 0.45]]) { const q = c.createRadialGradient(x * S, y * S, 0, x * S, y * S, r * S); q.addColorStop(0, `rgba(255,236,190,${a})`); q.addColorStop(1, 'rgba(255,220,150,0)'); c.fillStyle = q; c.fillRect(0, 0, S, S); }
  t.update(); t.coordinatesMode = Texture.SPHERICAL_MODE; return t;
}
const mats = new Map();
// (n: which of a few shades, so that no two standing together look quite alike)
const SHADE = [[1, 1, 1], [0.86, 0.88, 0.8], [0.96, 0.86, 0.8], [0.8, 0.84, 0.88]];
export function bodyMat(scene, kind, n = 0) {
  const key = kind + n; if (mats.has(key)) return mats.get(key);
  if (n) { const c = bodyMat(scene, kind).clone('body-' + key); c.diffuseColor = new Color3(...SHADE[n]); mats.set(key, c); return c; }
  const m = new StandardMaterial('body-' + kind, scene); m.diffuseTexture = new Texture('img/body-' + kind + '.webp', scene); m.diffuseTexture.anisotropicFilteringLevel = 4;
  m.specularColor = new Color3(0.09, 0.09, 0.08); m.specularPower = 22; m.maxSimultaneousLights = 10; mats.set(key, m);
  if (kind === 'knight') { m.specularColor = new Color3(0.4, 0.29, 0.12); m.specularPower = 32; m.reflectionTexture = sheen(scene); m.reflectionColor = new Color3(0.1, 0.078, 0.035); }      // (plate all over)
  if (kind === 'ember') { m.emissiveTexture = new Texture('img/glow-ember.webp', scene); m.emissiveColor = new Color3(0, 0, 0); }      // (fire under its skin)
  return m;
}
// where a joint sits in its parent's frame when the arms hang (the joints of a creature are made from this)
const PAR = { hips: null, torso: 'hips', chest: 'torso', neck: 'chest', head: 'neck', jaw: 'head', clavL: 'chest', armL: 'clavL', foreL: 'armL', wristL: 'foreL', clavR: 'chest', armR: 'clavR', foreR: 'armR', wristR: 'foreR', hipL: 'hips', kneeL: 'hipL', ankleL: 'kneeL', toeL: 'ankleL', hipR: 'hips', kneeR: 'hipR', ankleR: 'kneeR', toeR: 'ankleR' };
export const boneParent = PAR;
// the order joints are listed in for a skin (parents first), and the body itself on it
export const ORDER = []; { const visit = b => { if (ORDER.includes(b)) return; if (PAR[b]) visit(PAR[b]); ORDER.push(b); }; BODIES.bones.forEach(visit); }
export const ARM_OUT = BODIES.arm;
let bi = null;
export function bodyMesh(scene, name, kind, far = false) {
  const C = common(), K = points(kind), vd = new VertexData(); bi = bi || C.bi.map(v => ORDER.indexOf(BODIES.bones[v]));
  vd.positions = K.P; vd.normals = K.N; vd.uvs = C.uv; vd.indices = far ? C.far : C.near;
  const m = new Mesh(name, scene); vd.applyToMesh(m);
  m.setVerticesData('matricesIndices', bi, false); m.setVerticesData('matricesWeights', C.bw, false);
  m.numBoneInfluencers = 4; m.material = bodyMat(scene, kind); m.isPickable = false; m.metadata = { keep: true, skin: true };
  const I = m.getBoundingInfo().constructor; m.setBoundingInfo(new I(new Vector3(-1.1, -0.3, -1.3), new Vector3(1.1, 2.3, 1.3)));
  return m;
}
// how big this body is where things are worn: waist [half its width, front, back] and skull [half its width, top, front, back], in metres from the hips' and the head's joint
export function measure(kind) {
  const K = points(kind), C = common(), hb = BODIES.bones.indexOf('head'), P = K.P, H = K.j.head, W = [0, -9, 9], S = [0, 0, -9, 9];
  for (let i = 0, v = 0; i < P.length; i += 3, v++) {
    const x = Math.abs(P[i]), y = P[i + 1], z = P[i + 2];
    if (y > 0.95 && y < 1.01 && x < 0.32) { W[0] = Math.max(W[0], x); W[1] = Math.max(W[1], z); W[2] = Math.min(W[2], z); }
    if (C.bi[v * 4] === hb && y > K.eye[0][1] + 0.03) { S[0] = Math.max(S[0], x); S[1] = Math.max(S[1], y - H[1]); S[2] = Math.max(S[2], z - H[2]); S[3] = Math.min(S[3], z - H[2]); }
  }
  return { waist: W, skull: S };
}
