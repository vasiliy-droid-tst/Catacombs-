// How the armour of armour.js looks: on a character (shells shaped from that character's own body, so they fit the man, the
// woman and the dwarf) and lying on the floor.
import { MeshBuilder, StandardMaterial, RawTexture, Texture, Color3, Vector3, Matrix } from '../vendor/babylon.js';
import { V, lathe, tube, smooth } from './shapes.js';
import { gearMats } from './gear.js';
import { makeSurface } from './textures.js';

let AM = null;
export function armourMats(scene) {
  if (AM) return AM;
  const G = gearMats(scene);
  // mail: rings drawn on a small picture
  const n = 32, px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0.2; for (const [cx, cy] of [[8, 8], [24, 24], [8, 40], [40, 8], [24, -8], [-8, 24]]) { const d = Math.abs(Math.hypot(x - cx, y - cy) - 8.5); v = Math.max(v, 1 - d / 3.2); } const k = (y * n + x) * 4; px[k] = px[k + 1] = 120 * v; px[k + 2] = 128 * v; px[k + 3] = 255; }
  const t = RawTexture.CreateRGBATexture(px, n, n, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.uScale = t.vScale = 52;
  const skin = makeSurface(scene, 'leather', { tile: 7, strength: 2.5 }), grain = { diffuseTexture: skin.diffuse, bumpTexture: skin.normal }; skin.normal.level = 0.5;
  const mk = (name, c, sp, pw = 40, from = null) => {
    const m = new StandardMaterial(name, scene); m.diffuseColor = c; m.specularColor = new Color3(sp, sp, sp * 0.96); m.specularPower = pw;
    if (from) { m.diffuseTexture = from.diffuseTexture; m.bumpTexture = from.bumpTexture; }
    m.backFaceCulling = false; m.twoSidedLighting = true; m.maxSimultaneousLights = 10; return m;
  };
  const mail = mk('avMail', new Color3(1, 1, 1), 0.4, 64), ember = mk('avEmber', new Color3(1.5, 0.42, 0.16), 0.5, 30); mail.diffuseTexture = ember.diffuseTexture = t; ember.emissiveColor = new Color3(0.07, 0.014, 0.002);
  AM = { mail, ember, steel: mk('avPlate', new Color3(0.4, 0.42, 0.46), 0.75, 52), gold: mk('avGold', new Color3(0.72, 0.5, 0.16), 0.9, 48), brass: mk('avTrim', new Color3(0.72, 0.53, 0.25), 0.7, 44),
    hide: mk('avHide', new Color3(0.36, 0.2, 0.1), 0.14, 18, grain), dark: mk('avDark', new Color3(0.16, 0.14, 0.2), 0.05, 12, G.cord), silver: mk('avSilver', new Color3(0.5, 0.5, 0.62), 0.6),
    tide: mk('avTide', new Color3(0.12, 0.34, 0.31), 0.75, 46), boot: mk('avClimb', new Color3(0.62, 0.42, 0.22), 0.12, 16, grain), plume: mk('avPlume', new Color3(0.55, 0.06, 0.05), 0.1, 12, G.cord) };
  return AM;
}
const PI = Math.PI, ball = (scene, d, seg = 8) => MeshBuilder.CreateSphere('arstud', { diameter: d, segments: seg }, scene);

// a helmet over a skull of half-widths RX, RZ (centre hz), from the brow (yb) to the crown (H above it); open: half the
// face's opening at the brow; jaw: how far it comes down below the brow
function helmet({ scene, look, mk, drape, AM, head, RX, RZ, hz, yb, H, jaw, big = 1 }) {
  const dome = t => Math.max(0.004, Math.sqrt(Math.max(0, 1 - (1 - t) ** 2.3)));      // t 0 at the crown, 1 at the brow
  const on = (a, t, o = 0) => { const r = dome(t); return V(Math.sin(a) * (RX * r + o), yb + H * (1 - t) + o * (1 - t), hz + Math.cos(a) * (RZ * r + o)); };
  const main = { leather: AM.hide, mail: AM.mail, plate: AM.steel, gold: AM.gold }[look], trim = look === 'gold' ? AM.steel : look === 'leather' ? AM.hide : AM.brass, metal = look === 'plate' || look === 'gold';
  drape('arhelm', main, head, 13, 33, (v, u) => { const p = on(PI + u * PI * 2, v, metal ? 0.006 * Math.exp(-(((u % 0.5 < 0.25 ? u % 0.5 : 0.5 - u % 0.5) / 0.04) ** 2)) * 0 : 0); return [p.x, p.y, p.z]; });
  const arc = (a0, a1, t, o, n = 28) => Array.from({ length: n + 1 }, (_, i) => on(a0 + (a1 - a0) * i / n, t, o));
  const over = (a, o) => Array.from({ length: 21 }, (_, i) => { const u = i / 10 - 1; return on(a + (u > 0 ? 0 : PI), Math.max(0.001, Math.abs(u)), o); });
  if (look === 'leather') {
    // four pieces sewn together, a rolled edge, flaps over the ears
    mk(tube(scene, 'arseam', over(0, 0.003), 0.006, 5), AM.hide, head); mk(tube(scene, 'arseam', over(PI / 2, 0.003), 0.006, 5), AM.hide, head);
    mk(tube(scene, 'arband', arc(0, PI * 2, 0.97, 0.004), 0.011, 7), AM.hide, head); for (let i = 0; i < 10; i++) mk(ball(scene, 0.012, 5), AM.brass, head, on((i + 0.5) / 10 * PI * 2, 0.86, 0.004));
    drape('arflap', main, head, 7, 25, (v, u) => { const a = PI + (u * 2 - 1) * 2.0, e = Math.abs(u * 2 - 1), d = v * jaw * (0.5 + 0.35 * Math.sin(PI * Math.min(1, e * 1.25)) ** 2); return [Math.sin(a) * (RX + 0.002 - 0.006 * v), yb - d, hz + Math.cos(a) * (RZ + 0.002) * (1 - 0.06 * v)]; });
  } else if (look === 'mail') {
    // a hood of rings down onto the shoulders, a band of leather round the face
    const openA = 0.86, side = (v, u) => { const a = PI + (u * 2 - 1) * (PI - openA * (1 - 0.35 * smooth(0.55, 1, v))), w = smooth(0.45, 1, v), f = Math.max(0, Math.cos(a)); return [Math.sin(a) * (RX + 0.002 + 0.05 * w * big + 0.005 * v * Math.sin(a * 9)), yb - v * (jaw + 0.055), hz + Math.cos(a) * (RZ + 0.002) * (1 - 0.1 * v * f) - 0.012 * v]; };
    drape('arcoif', main, head, 13, 37, side).metadata = { soft: 'hood' };
    const L = [], Q = []; for (let i = 0; i <= 10; i++) { L.push(V(...side(i / 10, 0))); Q.push(V(...side(i / 10, 1))); }
    for (const q of [L, Q]) mk(tube(scene, 'arrim', q, 0.006, 5), AM.hide, head).metadata = { soft: 'hood' }; mk(tube(scene, 'arrim', arc(-openA, openA, 1, 0.002, 12), 0.006, 5), AM.hide, head);
  } else {
    // steel down to the jaw, open in front for eyes and mouth; a bar down the nose, a ridge over the crown
    const face = v => 0.95 - 0.4 * smooth(0.15, 0.75, v), side = (v, u) => { const a = PI + (u * 2 - 1) * (PI - face(v)), b = Math.max(0, -Math.cos(a)); return [Math.sin(a) * (RX + 0.002 - 0.004 * v), yb - v * jaw * (0.93 + 0.12 * b), hz + Math.cos(a) * (RZ + 0.002) * (1 + 0.05 * v * (1 - b)) - 0.028 * v * v * b]; };
    drape('archeek', main, head, 10, 41, side);
    const rim = []; for (let i = 0; i <= 10; i++) rim.push(V(...side(i / 10, 1))); for (let i = 40; i >= 0; i--) rim.push(V(...side(1, i / 40))); for (let i = 10; i >= 0; i--) rim.push(V(...side(i / 10, 0)));
    mk(tube(scene, 'arrim', rim, 0.0055, 6), trim, head); mk(tube(scene, 'arrim', arc(0, PI * 2, 1, 0.003), 0.007, 6), trim, head);
    mk(tube(scene, 'arridge', over(0, 0.004), 0.009, 6), trim, head);
    mk(tube(scene, 'arnose', [V(0, yb + 0.004, hz + RZ + 0.004), V(0, yb - 0.03, hz + RZ + 0.012), V(0, yb - 0.066, hz + RZ + 0.021)], t => 0.009 + 0.004 * t, 7), main, head);
    for (let i = 0; i < 12; i++) mk(ball(scene, 0.011, 5), trim, head, on((i + 0.5) / 12 * PI * 2, 0.88, 0.003));
    if (look === 'gold') {      // the Golden Knight's crest
      drape('arplume', AM.plume, head, 7, 17, (v, u) => { const w = 1.25 * (u * 2 - 1) - 0.15, p = on(w > 0 ? 0 : PI, Math.max(0.001, Math.abs(w) / 1.4), 0.006), h = v * 0.075 * Math.sin(PI * (0.12 + 0.8 * u)) ** 0.6, l = Math.hypot(p.y - yb, p.z - hz) || 1; return [0.006 * Math.sin(u * 40) * v, p.y + (p.y - yb) / l * h, p.z + (p.z - hz) / l * h]; });
    }
  }
}
// on a character: the helmet sized by their own skull, their hair pressed in under it
export function helmetOn({ scene, look, who, head, torso, skin, hair, mk, drape, AM }) {
  head.computeWorldMatrix(true); torso.computeWorldMatrix(true);
  const to = torso.getWorldMatrix().multiply(Matrix.Invert(head.getWorldMatrix())), back = Matrix.Invert(to), q = new Vector3();
  const eye = head.getChildren().find(c => c.name === 'aeyeL').position.y, yb = eye + 0.042, p = skin.getVerticesData('position');
  let RX = 0, z0 = 9, z1 = -9, top = 0;
  for (let i = 0; i < p.length; i += 3) { Vector3.TransformCoordinatesFromFloatsToRef(p[i], p[i + 1], p[i + 2], to, q); if (q.y < yb) continue; RX = Math.max(RX, Math.abs(q.x)); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); top = Math.max(top, q.y); }
  const gap = look === 'mail' ? 0.012 : 0.017, hz = (z0 + z1) / 2, RZ = (z1 - z0) / 2 + gap, H = top - yb + gap + 0.004, jaw = eye + (who === 'd' ? 0.12 : 0.105); RX += gap;
  helmet({ scene, look, mk, drape, AM, head, RX, RZ, hz, yb, H, jaw: Math.max(0.12, jaw), big: who === 'd' ? 1.2 : who === 'f' ? 0.85 : 1 });
  const press = (mesh, only) => { const h = mesh.getVerticesData('position'), low = look === 'leather' ? 0.05 : jaw, open = look === 'mail' ? 0.86 : 0.95;
  for (let i = 0; i < h.length; i += 3) {
    Vector3.TransformCoordinatesFromFloatsToRef(h[i], h[i + 1], h[i + 2], to, q);
    const x = q.x / RX, z = (q.z - hz) / RZ, up = Math.max(0, (q.y - yb) / H), a = Math.abs(Math.atan2(x, z)); if (q.y < yb - low || up === 0 && a < open + 0.08 || only && up > 0.5) continue;
    const r = Math.hypot(x, z, up ** 1.15), most = 0.93; if (r <= most) continue;
    q.x = x * most / r * RX; q.z = hz + z * most / r * RZ; if (up > 0) q.y = yb + up * most / r * H;
    const o = Vector3.TransformCoordinates(q, back); h[i] = o.x; h[i + 1] = o.y; h[i + 2] = o.z;
  }
  mesh.setVerticesData('position', h); };
  press(hair, false); if (look !== 'leather') press(skin, true);      // (the ears lie flat under steel and mail)
}

// how far the body reaches from a joint's axis, by angle (0 in front) and height: read off the body itself, then smoothed
const NA = 36;
function girth(pts, y0, y1) {
  const NY = Math.max(3, Math.ceil((y1 - y0) / 0.022)), g = new Float32Array(NA * NY); let cx = 0, cz = 0, n = 0;
  for (const [x, y, z] of pts) if (y >= y0 && y <= y1) { cx += x; cz += z; n++; } cx /= n || 1; cz /= n || 1;
  for (const [x, y, z] of pts) if (y >= y0 - 0.01 && y <= y1 + 0.01) { const a = Math.round((Math.atan2(x - cx, z - cz) / (2 * PI) + 1) * NA) % NA, r = Math.max(0, Math.min(NY - 1, Math.round((y - y0) / (y1 - y0) * (NY - 1)))); g[r * NA + a] = Math.max(g[r * NA + a], Math.hypot(x - cx, z - cz)); }
  const at = (r, a) => g[Math.max(0, Math.min(NY - 1, r)) * NA + (a + NA) % NA];
  for (let k = 0; k < 12; k++) { const c = g.slice(); let holes = 0; for (let r = 0; r < NY; r++) for (let a = 0; a < NA; a++) if (!g[r * NA + a]) { const near = [at(r, a - 1), at(r, a + 1), at(r - 1, a), at(r + 1, a)].filter(v => v > 0); if (near.length) c[r * NA + a] = near.reduce((s, v) => s + v, 0) / near.length; else holes++; } g.set(c); if (!holes) break; }
  for (let k = 0; k < 2; k++) { const c = g.slice(); for (let r = 0; r < NY; r++) for (let a = 0; a < NA; a++) c[r * NA + a] = Math.max(at(r, a) * 0.6 + at(r, a) * 0.4 * 0, (2 * at(r, a) + at(r, a - 1) + at(r, a + 1) + at(r - 1, a) + at(r + 1, a)) / 6); g.set(c); }
  const R = (a, y) => { const u = ((a / (2 * PI)) % 1 + 1) % 1 * NA, w = Math.max(0, Math.min(NY - 1, (y - y0) / (y1 - y0) * (NY - 1))), i = Math.floor(u), j = Math.min(NY - 2, Math.floor(w)), f = u - i, e = w - j; return (at(j, i) * (1 - f) + at(j, i + 1) * f) * (1 - e) + (at(j + 1, i) * (1 - f) + at(j + 1, i + 1) * f) * e; };
  return { R, cx, cz };
}

// the coat and the leg armour, over the resting body (its arms held out), before it is bound to the bones
export function armourOn({ scene, wears, who, LK, mk, drape, AM, hero, bones, data, body, torso, arms, legs }) {
  if (!wears.body && !wears.legs) return;
  const F = who === 'f', DW = who === 'd', w0 = body.computeWorldMatrix(true), p = hero.getVerticesData('position'), main = new Uint8Array(p.length / 3);
  for (let i = 0; i < main.length; i++) { let b = 0; for (let k = 1; k < 4; k++) if (data.bw[i * 4 + k] > data.bw[i * 4 + b]) b = k; main[i] = data.bi[i * 4 + b]; }
  // the body's points that belong to these bones, in a joint's own frame
  const part = (node, names, y0, y1) => { const m = w0.multiply(Matrix.Invert(node.computeWorldMatrix(true))), ids = new Set(names.map(b => bones.indexOf(b))), out = [], q = new Vector3(); for (let i = 0; i < main.length; i++) if (ids.has(main[i])) { Vector3.TransformCoordinatesFromFloatsToRef(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], m, q); out.push([q.x, q.y, q.z]); } return girth(out, y0, y1); };
  // a shell round a joint's axis: from y1 (top) to y0, off metres outside the body; a rolled edge at both ends if trim is given
  const shell = (name, mat, node, G, { y0, y1, off = 0.01, rows = 9, cols = 29, from = -PI, to = PI, trim = null, r = 0.005 }) => {
    const Y1 = typeof y1 === 'function' ? y1 : () => y1, O = typeof off === 'function' ? off : () => off;
    const f = (v, u) => { const a = from + (to - from) * u, y = Y1(a) + (y0 - Y1(a)) * v, d = G.R(a, y) + O(a, v); return [G.cx + Math.sin(a) * d, y, G.cz + Math.cos(a) * d]; };
    drape(name, mat, node, rows, cols, f);
    if (trim) for (const v of [0, 1]) mk(tube(scene, 'arrim', Array.from({ length: cols }, (_, i) => V(...f(v, i / (cols - 1)))), r, 6), trim, node);
    return f;
  };
  const B = wears.body, L = wears.legs;
  if (B) {
    const T = part(torso, ['hips', 'torso', 'chest', 'clavL', 'clavR'], 0.02, 0.56), front = a => Math.max(0, Math.cos(a));
    // the neck and the armholes: high in front and behind, cut away under the arms
    const neck = a => B === 'plate' ? (F ? 0.455 : 0.475) + 0.02 * Math.abs(Math.sin(a)) : (F ? 0.485 : 0.515) + 0.02 * Math.abs(Math.sin(a));
    const metal = B === 'plate', ring = B === 'mail' || B === 'ember';
    if (metal) {
      const ridge = (a, v) => 0.018 + 0.012 * Math.exp(-((a / 0.13) ** 2)) * smooth(1, 0.75, v) * smooth(0, 0.12, v) + 0.006 * smooth(0.8, 1, v) - (DW ? 0.004 : 0);
      const f = shell('arplate', AM.steel, torso, T, { y0: 0.045, y1: neck, off: ridge, rows: 17, cols: 49, trim: AM.brass, r: 0.0065 });
      mk(tube(scene, 'arrim', Array.from({ length: 21 }, (_, i) => { const u = 0.32 + 0.36 * i / 20, k = i / 10 - 1, q = f(0.62 + 0.16 * (1 - k * k), u); return V(q[0], q[1], q[2] + 0.001); }), 0.004, 5), AM.brass, torso);
      for (const s of [-1, 1]) for (const k of [0.2, 0.55, 0.9]) mk(ball(scene, 0.016, 6), AM.brass, torso, V(...f(k, 0.5 + s * 0.2)));
    } else {
      const f = shell('arcoat', ring ? AM[B] : AM.hide, torso, T, { y0: 0.02, y1: neck, off: 0.009, rows: 13, cols: 49, trim: ring ? AM.hide : AM.brass, r: ring ? 0.006 : 0.0035 });
      if (!ring) for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) mk(ball(scene, 0.013, 5), AM.brass, torso, V(...f(0.18 + r * 0.22, 0.5 + (i - 4) * 0.045 + (r % 2 ? 0.022 : 0))));
    }
    for (const s of 'LR') {
      const { sh, el } = arms[s], sx = s === 'L' ? -1 : 1, U = part(sh, ['arm' + s, 'clav' + s], -0.27, 0.0), E = part(el, ['fore' + s], -0.2, -0.02), size = F ? 0.88 : DW ? 1.22 : 1;
      const cap = (mat, d, y, k) => { const m = mk(ball(scene, d * size, 12), mat, sh, V(sx * -0.004, y, 0)); m.scaling.set(1, k, 1.06); };
      if (metal) {
        // three plates one over the other on the shoulder, a cop on the elbow, a tube on the forearm
        cap(AM.steel, 0.172, 0.0, 0.62);
        shell('arshoulder', AM.steel, sh, U, { y0: -0.17, y1: -0.015, off: (a, v) => 0.02 - 0.007 * v + 0.008 * (v * 3 % 1), rows: 19, cols: 25, trim: AM.brass, r: 0.004 });
        const cop = mk(ball(scene, 0.112 * size, 10), AM.steel, el, V(0, 0, -0.008)); cop.scaling.y = 0.9; mk(ball(scene, 0.03, 6), AM.brass, el, V(0, 0, -0.06 * size));
        shell('arbrace', AM.steel, el, E, { y0: -0.19, y1: -0.05, off: (a, v) => 0.009 + 0.006 * smooth(0.75, 1, v), rows: 9, cols: 25, trim: AM.brass, r: 0.004 });
      } else if (ring) shell('arsleeve', AM[B], sh, U, { y0: -0.26, y1: 0.0, off: (a, v) => 0.009 + 0.004 * v, rows: 11, cols: 25, trim: AM.hide, r: 0.0045 });
      else { cap(AM.hide, 0.158, -0.004, 0.6); shell('arpad', AM.hide, sh, U, { y0: -0.12, y1: -0.01, off: (a, v) => 0.012 + 0.004 * v, rows: 7, cols: 25, trim: AM.brass, r: 0.0035 }); shell('arbrace', AM.hide, el, E, { y0: -0.18, y1: -0.05, off: 0.007, rows: 7, cols: 25, trim: AM.brass, r: 0.003 }); }
    }
  }
  if (L) for (const s of 'LR') {
    const { hip, knee } = legs[s], size = F ? 0.86 : DW ? 1.25 : 1, top = -0.17 * LK, kn = -0.43 * LK, sh = -0.33 * LK;
    const Th = part(hip, ['hip' + s, 'hips'], kn, top), S = part(knee, ['knee' + s], -0.37 * LK, 0.0);
    const mat = { leather: AM.hide, mail: AM.mail, plate: AM.steel, climb: AM.boot, tide: AM.tide }[L], metal = L === 'plate' || L === 'tide', trim = L === 'tide' ? AM.gold : L === 'mail' ? AM.hide : AM.brass;
    if (L !== 'climb') shell('arthigh', mat, hip, Th, { y0: kn + 0.05, y1: top, off: (a, v) => (metal ? 0.012 : 0.008) + (metal ? 0.005 * (v * 2 % 1) : 0), rows: 11, cols: 25, trim: L === 'mail' ? null : trim, r: 0.004 });
    shell('arshin', mat, knee, S, { y0: sh, y1: -0.045, off: (a, v) => (metal ? 0.012 + 0.008 * Math.exp(-((a / 0.25) ** 2)) : 0.008), rows: 11, cols: 29, trim, r: 0.0045 });
    if (metal || L === 'leather') { const cop = mk(ball(scene, 0.125 * size, 10), mat, knee, V(0, 0.0, 0.012)); cop.scaling.set(0.96, 0.95, 1.02); if (metal) { const fan = mk(ball(scene, 0.04, 8), trim, knee, V(0, 0, 0.074 * size)); fan.scaling.z = 0.5; } }
    if (L === 'mail') { const m = mk(ball(scene, 0.122 * size, 10), mat, knee, V(0, 0, 0.004)); m.scaling.y = 1.05; }
    if (L === 'climb') for (let i = 0; i < 4; i++) {      // straps, and iron claws at the toe
      const y = -0.08 - i * 0.075 * LK; mk(tube(scene, 'arstrap', Array.from({ length: 25 }, (_, k) => { const a = k / 24 * PI * 2, d = S.R(a, y) + 0.012; return V(S.cx + Math.sin(a) * d, y + 0.012 * Math.sin(a), S.cz + Math.cos(a) * d); }), 0.007, 5), AM.hide, knee);
      const c = mk(MeshBuilder.CreateCylinder('arclaw', { height: 0.05, diameterTop: 0.012, diameterBottom: 0.002, tessellation: 6 }, scene), AM.steel, legs[s].toe, V((i - 1.5) * 0.02, 0.0, 0.1)); c.rotation.x = -1.0;
    }
  }
}

// lying on the floor, to be picked up: on(node) hangs it there, mat(key) gives the material (loot.js makes it gleam)
export function layArmour(scene, look, slot, root, mat) {
  const AM = armourMats(scene), M = { leather: 'hide', mail: 'mail', plate: 'steel', gold: 'gold', shadow: 'dark', ember: 'ember', climb: 'boot', tide: 'tide' }[look], main = mat(M, AM[M]), trim = mat('brass', AM.brass);
  const put = (m, k, at, rot) => { m.parent = root; m.material = k; m.isPickable = false; if (at) m.position.copyFrom(at); if (rot) m.rotation.copyFrom(rot); return m; };
  const uv = m => { const u = m.getVerticesData('uv'); if (u) { for (let i = 0; i < u.length; i++) u[i] *= 0.9; m.setVerticesData('uv', u); } return m; };
  if (slot === 'head') {
    put(uv(lathe(scene, 'lhelm', 0.24, t => 0.012 + 0.125 * Math.sqrt(1 - (1 - t) ** 2.4), { tess: 20, steps: 12, round: 0.02 })), main, V(0, 0.12, 0)).scaling.z = 1.15;
    const rim = MeshBuilder.CreateTorus('lrim', { diameter: 0.262, thickness: 0.018, tessellation: 22 }, scene); put(rim, trim, V(0, 0.09, 0)).scaling.z = 1.15;
    const face = put(MeshBuilder.CreateBox('lface', { width: 0.12, height: 0.09, depth: 0.02 }, scene), mat('dark', AM.dark), V(0, 0.045, 0.142)); face.rotation.x = 0;
    if (look === 'gold') put(MeshBuilder.CreateBox('lcrest', { width: 0.012, height: 0.09, depth: 0.22 }, scene), mat('plume', AM.plume), V(0, 0.265, -0.02));
  } else if (slot === 'body') {
    // a coat laid on its back, its sleeves out
    const trunk = put(uv(lathe(scene, 'lcoat', 0.52, t => 0.17 + 0.035 * Math.sin(t * PI) - 0.05 * smooth(0.18, 0, t), { tess: 22, steps: 10, round: 0.03 })), main, V(0, 0.1, 0), V(PI / 2, 0, 0)); trunk.scaling.z = 0.5;
    for (const s of [-1, 1]) { put(uv(lathe(scene, 'lsleeve', 0.24, t => 0.075 - 0.015 * t, { tess: 14, steps: 5, round: 0.05 })), main, V(s * 0.26, 0.075, 0.13), V(PI / 2, s * -0.75, 0)); const c = put(ball(scene, 0.17, 10), main, V(s * 0.19, 0.09, 0.2)); c.scaling.y = 0.8; }
    for (const [z, d] of [[0.25, 0.27], [-0.25, 0.35]]) { const r = put(MeshBuilder.CreateTorus('lrim', { diameter: d, thickness: 0.016, tessellation: 24 }, scene), trim, V(0, 0.1, z), V(PI / 2, 0, 0)); r.scaling.z = 0.5; }
  } else for (const s of [-1, 1]) {
    // a pair of leg pieces side by side
    put(uv(lathe(scene, 'lleg', 0.44, t => 0.075 - 0.02 * t + 0.012 * Math.sin(t * PI * 2), { tess: 16, steps: 10, round: 0.03 })), main, V(s * 0.1, 0.08, 0), V(PI / 2, s * 0.12, 0));
    for (const [z, d] of [[0.21, 0.155], [-0.21, 0.12]]) put(MeshBuilder.CreateTorus('lrim', { diameter: d, thickness: 0.012, tessellation: 18 }, scene), trim, V(s * (0.1 + z * 0.12), 0.08, z), V(PI / 2, 0, 0));
    if (look === 'climb' || look === 'leather') { const f = put(ball(scene, 0.13, 10), main, V(s * 0.08, 0.05, -0.27)); f.scaling.set(0.8, 0.7, 1.7); } else put(ball(scene, 0.13, 10), main, V(s * 0.115, 0.1, 0.05)).scaling.y = 1.1;
  }
}
