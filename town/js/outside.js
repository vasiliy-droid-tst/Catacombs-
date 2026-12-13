// What you see from the ledge on the mountain face: a night sky with stars and a moon, ridge after ridge of
// mountains, and a misty valley far below with a few lights in it. Everything here is unlit (emissive), ignores
// fog, and follows the camera so it reads as infinitely far away. Walls and roofs hide it everywhere but the ledge.
import { Mesh, MeshBuilder, VertexData, StandardMaterial, Color3, DynamicTexture, TransformNode, Vector3 } from '../../vendor/babylon.js';

const R = 52;            // dome radius: inside the camera's far plane

function flatMat(scene, name, color, alpha = 1) {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true; m.emissiveColor = color; m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
  m.fogEnabled = false; m.alpha = alpha; m.backFaceCulling = false;
  return m;
}

// a seeded random, so the mountains look the same every time
function rng(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

export function buildOutside(scene) {
  const root = new TransformNode('outside', scene);
  const meshes = [];
  const add = m => { m.parent = root; m.isPickable = false; m.infiniteDistance = false; meshes.push(m); return m; };

  // sky: a gradient from deep navy overhead to a dusky violet glow at the horizon, with stars
  const tex = new DynamicTexture('skyTex', { width: 512, height: 512 }, scene, false);
  const g = tex.getContext();
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#05070f'); grad.addColorStop(0.38, '#0b1024'); grad.addColorStop(0.5, '#262a4a');
  grad.addColorStop(0.56, '#1a1c30'); grad.addColorStop(1, '#07080d');
  g.fillStyle = grad; g.fillRect(0, 0, 512, 512);
  const rand = rng(7);
  for (let i = 0; i < 700; i++) {
    const y = Math.pow(rand(), 1.6) * 250, b = 120 + rand() * 135, s = rand() < 0.06 ? 1.6 : 0.8;
    g.fillStyle = `rgba(${b},${b},${Math.min(255, b + 25)},${0.35 + rand() * 0.65})`;
    g.fillRect(rand() * 512, y, s, s);
  }
  tex.update();
  const sky = add(MeshBuilder.CreateSphere('sky', { diameter: R * 2, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene));
  const skyMat = flatMat(scene, 'skyMat', Color3.Black());     // the texture alone gives the colour
  skyMat.emissiveTexture = tex; skyMat.disableDepthWrite = true;
  sky.material = skyMat;
  sky.renderingGroupId = 0;

  // the moon, high over the valley, with a soft halo
  const moonDir = new Vector3(0.35, 0.42, 1).normalize();
  const moon = add(MeshBuilder.CreateDisc('moon', { radius: 1.5, tessellation: 32 }, scene));
  moon.material = flatMat(scene, 'moonMat', new Color3(0.92, 0.94, 1));
  moon.position = moonDir.scale(R - 3); moon.lookAt(Vector3.Zero()); moon.rotate(Vector3.Up(), Math.PI);
  const halo = add(MeshBuilder.CreateDisc('moonHalo', { radius: 4, tessellation: 32 }, scene));
  halo.material = flatMat(scene, 'haloMat', new Color3(0.3, 0.35, 0.55), 0.12);
  halo.position = moonDir.scale(R - 3.2); halo.lookAt(Vector3.Zero()); halo.rotate(Vector3.Up(), Math.PI);

  // mountains: three rings of jagged ridges, nearer ones darker (seen from the ledge they rise above the valley)
  const ridges = [
    { r: 47, base: -2, amp: 9, color: new Color3(0.09, 0.1, 0.17), seed: 3 },
    { r: 40, base: -6, amp: 8, color: new Color3(0.055, 0.06, 0.1), seed: 11 },
    { r: 33, base: -11, amp: 7, color: new Color3(0.04, 0.045, 0.072), seed: 23 },
  ];
  for (const rd of ridges) {
    const rr = rng(rd.seed), N = 160;
    // a few octaves of bumps round the circle, sharp peaks
    const waves = [1, 2, 3, 5, 9, 17].map(k => ({ k: k + Math.floor(rr() * 3), ph: rr() * 6.28, a: 1 / Math.sqrt(k) }));
    const p = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const a = i / N * Math.PI * 2;
      let h = 0; for (const w of waves) h += Math.abs(Math.sin(a * w.k + w.ph)) * w.a;
      const top = rd.base + rd.amp * (h / 2.2);
      const x = Math.sin(a) * rd.r, z = Math.cos(a) * rd.r;
      p.push(x, -40, z, x, top, z);
      if (i < N) { const b = i * 2; idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
    }
    const m = new Mesh('ridge', scene);
    const vd = new VertexData(); vd.positions = p; vd.indices = idx; vd.applyToMesh(m);
    m.material = flatMat(scene, 'ridgeMat', rd.color);
    add(m);
  }
  // the valley floor: mist far below, with a few warm lights of some village
  const mist = add(MeshBuilder.CreateDisc('mist', { radius: 34, tessellation: 48 }, scene));
  mist.material = flatMat(scene, 'mistMat', new Color3(0.07, 0.08, 0.13), 0.92);
  mist.rotation.x = Math.PI / 2; mist.position.y = -24;
  const lightMat = flatMat(scene, 'villageMat', new Color3(1, 0.62, 0.3));
  const lr = rng(5);
  for (let i = 0; i < 9; i++) {
    const d = MeshBuilder.CreateDisc('villageLight', { radius: 0.09 + lr() * 0.06, tessellation: 8 }, scene);
    d.material = lightMat; d.rotation.x = Math.PI / 2;
    d.position.set((lr() - 0.4) * 14, -23.9, 18 + lr() * 9);
    add(d);
  }

  return {
    root, meshes,
    // keep it centred on the camera (it's "at infinity")
    follow(cam) { root.position.copyFrom(cam); },
  };
}
