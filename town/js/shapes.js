// Small sculpting toolkit for the characters: tapered limbs turned on a lathe, curved tubes (ribs, braids,
// noses), spheres pushed and pulled into skulls and faces, and a "bake" that merges every model's pieces
// per joint and material, so a detailed body still costs only a handful of draw calls.
import { Mesh, MeshBuilder, VertexData, Vector3, Matrix, TransformNode } from '../../vendor/babylon.js';

export const V = (x, y, z) => new Vector3(x, y, z);
const smooth = (a, b, t) => { t = Math.max(0, Math.min(1, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
export { smooth };
// a soft bump centred on c with radius r (1 at the centre, 0 at r)
export const bump = (x, y, z, cx, cy, cz, r) => { const d = Math.hypot(x - cx, y - cy, z - cz) / r; return d >= 1 ? 0 : (1 - d * d) * (1 - d * d); };

// move every vertex through fn(x, y, z) -> [x, y, z], then rebuild the normals
export function deform(mesh, fn) {
  const p = mesh.getVerticesData('position');
  for (let i = 0; i < p.length; i += 3) {
    const r = fn(p[i], p[i + 1], p[i + 2]);
    p[i] = r[0]; p[i + 1] = r[1]; p[i + 2] = r[2];
  }
  mesh.setVerticesData('position', p);
  const n = [];
  VertexData.ComputeNormals(p, mesh.getIndices(), n);
  mesh.setVerticesData('normal', n);
  return mesh;
}

// a solid of revolution round Y from a radius profile r(t), t from 0 (top, y = +len/2) to 1 (bottom),
// with rounded ends; centred like a cylinder so it drops in where one was
export function lathe(scene, name, len, rad, { tess = 10, steps = 12, round = 0.6 } = {}) {
  const pts = [];
  const r0 = rad(0), r1 = rad(1);
  pts.push(V(0, len / 2 + r0 * round * 0.5, 0));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push(V(Math.max(0.001, rad(t)), len / 2 - t * len, 0));
  }
  pts.push(V(0, -len / 2 - r1 * round * 0.5, 0));
  pts.reverse();          // bottom to top, so the faces point outwards
  const m = MeshBuilder.CreateLathe(name, { shape: pts, tessellation: tess, closed: true }, scene);
  return m;
}

// a limb: tapers from rTop to rBot, with a muscle swelling (bulge, at 0..1 down its length) and knobbly
// joints at the ends if knob > 0 (bones)
export function limb(scene, name, len, rTop, rBot, { bulge = 0, at = 0.3, width = 0.22, knob = 0, tess = 10, flat = 1 } = {}) {
  const m = lathe(scene, name, len, t => {
    let r = rTop + (rBot - rTop) * t;
    r *= 1 + bulge * Math.exp(-(((t - at) / width) ** 2));
    if (knob) r *= 1 + knob * (Math.exp(-((t / 0.09) ** 2)) + Math.exp(-(((1 - t) / 0.09) ** 2)));
    return r;
  }, { tess });
  if (flat !== 1) m.scaling.z = flat;
  return m;
}

// a tube along a path of points, its radius changing along the way (radius(i, t))
export function tube(scene, name, path, radius, tess = 6) {
  const n = path.length;
  return MeshBuilder.CreateTube(name, { path, radiusFunction: (i) => (typeof radius === 'number' ? radius : radius(i / (n - 1))), tessellation: tess, cap: Mesh.CAP_ALL }, scene);
}

// points along a quadratic curve a -> b with control c
export function curve(a, c, b, n = 8) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push(V(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y, u * u * a.z + 2 * u * t * c.z + t * t * b.z));
  }
  return out;
}

// merge all the plain (not kept, visible) meshes under each joint into one mesh per material, parented to that
// joint, so the body still bends at its joints. Meshes flagged metadata.keep (eyes, jaws, flames) stay as they are,
// and so does anything with pick metadata (hitboxes). Returns the meshes that remain under root.
export function bake(root, scene) {
  const isKeep = m => !m.isVisible || m.metadata?.keep || m.metadata?.pick;
  const joints = [root, ...root.getDescendants(false).filter(n => !(n instanceof Mesh) || isKeep(n))];
  const out = [];
  for (const j of joints) {
    const groups = new Map();
    const gather = node => {
      for (const c of node.getChildren()) {
        if (!(c instanceof Mesh) || isKeep(c)) continue;
        if (!c.getTotalVertices()) continue;
        const key = c.material;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(c);
        gather(c);
      }
    };
    gather(j);
    if (!groups.size) continue;
    j.computeWorldMatrix(true);
    const inv = Matrix.Invert(j.getWorldMatrix());
    for (const [mat, list] of groups) {
      let vd = null;
      for (const m of list) {
        const rel = m.computeWorldMatrix(true).multiply(inv);
        const d = VertexData.ExtractFromMesh(m, true, true);
        if (!d.uvs) d.uvs = new Array((d.positions.length / 3) * 2).fill(0);
        d.colors = null; d.uvs2 = null;
        d.transform(rel);
        if (!vd) vd = d; else vd.merge(d);
      }
      const merged = new Mesh(list[0].name + '+', scene);
      vd.applyToMesh(merged);
      merged.parent = j;
      merged.material = mat;
      merged.isPickable = false;
      out.push(merged);
    }
    for (const list of groups.values()) for (const m of list) if (!m.isDisposed()) m.dispose(true);
  }
  // the rest (kept meshes) stay
  return root.getDescendants(false).filter(n => n instanceof Mesh && !n.isDisposed());
}

export function joint(scene, name, parent, pos) {
  const t = new TransformNode(name, scene); t.parent = parent; if (pos) t.position.copyFrom(pos); return t;
}

// a solid swept through cross-sections, for shaped things that aren't round: crossbow stocks, blades, gun stocks.
// sections: [{ t, c: [cu, cv], pts: [[u, v], …] }], every section with the same number of points, anticlockwise;
// t runs along the axis ('z': points are (u, v, t); 'y': (u, t, v); 'x': (t, u, v)). Ends are closed (end: false leaves them open,
// for a section shrunk to a point). UVs: u round the section, v along the axis.
export function loft(scene, name, sections, { axis = 'z', caps = true } = {}) {
  const P = (u, v, t) => (axis === 'z' ? new Vector3(u, v, t) : axis === 'x' ? new Vector3(t, u, v) : new Vector3(u, t, v));
  const flip = axis === 'y';                  // swapping two axes mirrors the winding ('x' is a rotation, 'y' a swap)
  const ring = s => { const p = s.pts.map(([u, v]) => P(u + (s.c?.[0] || 0), v + (s.c?.[1] || 0), s.t)); return flip ? p.reverse() : p; };
  const centre = s => s.pts.map(() => P(s.c?.[0] || 0, s.c?.[1] || 0, s.t));
  sections = [...sections].sort((a, b) => a.t - b.t);     // t must rise along the list, or the faces turn inside out
  const paths = sections.map(ring);
  const first = sections[0], last = sections[sections.length - 1];
  const pathArray = caps ? [centre(first), ...paths, centre(last)] : paths;
  return MeshBuilder.CreateRibbon(name, { pathArray, closePath: true }, scene);
}
// cross-sections for loft
// a rounded rectangle w × h (corner radius r as a share of the smaller half-side), anticlockwise from the right
export function rrect(w, h, r = 0.5, n = 3) {
  const out = [], hw = w / 2, hh = h / 2, rad = Math.min(hw, hh) * r;
  const corners = [[hw - rad, hh - rad, 0], [-hw + rad, hh - rad, Math.PI / 2], [-hw + rad, -hh + rad, Math.PI], [hw - rad, -hh + rad, Math.PI * 1.5]];
  for (const [cx, cy, a0] of corners) for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * Math.PI / 2; out.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]); }
  return out;
}
// an ellipse w × h
export function oval(w, h, n = 14) { return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * w / 2, Math.sin(a) * h / 2]; }); }
// a blade's section: a flattened diamond w wide and t thick with keen edges (sharp 0 = rounded, 1 = a pure diamond),
// and a fuller (a groove down each flat) if fuller > 0
export function bladeSection(w, t, { sharp = 0.6, fuller = 0, n = 16 } = {}) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
    let v = Math.sign(s) * Math.pow(Math.abs(s), 1 + sharp) * t / 2;
    v *= 1 - fuller * Math.exp(-((c / 0.28) ** 2));     // the groove in the middle of each flat
    return [c * w / 2, v];
  });
}
