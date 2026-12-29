// What the great foes of floors 10 and 15 throw at you: marks on the floor that burst after a moment (water, fire, falling
// rock), waves that roll across the hall, and breath of fire. Every screen shows them (they come as events); only the host's
// copy hurts anybody. No lights are added: they glow by themselves, so nothing has to be compiled in the middle of a fight.
import { MeshBuilder, Mesh, VertexData, VertexBuffer, RawTexture, StandardMaterial, Color3, Color4, Vector3, ParticleSystem } from '../vendor/babylon.js';
import { heightAt, wallAt, waterAt, CELL } from './map.js';
import { makeSprite } from './textures.js';

const WATER = 0, FIRE = 1, ROCK = 2;
// streaks that run up a column (tiles both ways): flame from red to yellow-white, or water
function streaks(scene, fire) {
  const N = 128, d = new Uint8Array(N * N * 4), T = Math.PI * 2, R = [], S = (a, b) => { const k = Math.max(0, Math.min(1, (a - b) * 2.2)); return k * k * (3 - 2 * k); };
  for (let i = 0; i < 14; i++) R.push([1 + (i * 5) % 9, (i * 3) % 5 - 2, i * 1.7, 1 / (1 + i * 0.16)]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * T, v = y / N * T, w = 0.5 * Math.sin(v * 2 + 2 * Math.sin(u)) ; let n = 0, m = 0; for (const [a, b, p, k] of R) { n += Math.sin((u + w * 0.35) * a + v * b + p) * k; m += k; }
    const q = 0.5 + 1.25 * n / m, i = (y * N + x) * 4, a = S(q, 0.12), h = S(q, 0.45);
    const c = fire ? [60 + 195 * a, 8 + 62 * a + 75 * h, 2 + 6 * a + 30 * h] : [16 + 45 * a + 150 * h, 84 + 60 * a + 95 * h, 104 + 65 * a + 80 * h];
    for (let j = 0; j < 3; j++) d[i + j] = c[j]; d[i + 3] = fire ? 40 + 215 * a : 90 + 165 * h;
  }
  const t = RawTexture.CreateRGBATexture(d, N, N, scene, true, false); t.hasAlpha = true; return t;
}
// a column of it: wide and thick at the foot, ragged and gone at the top
function column(scene, name, r, mat, seed) {
  const m = MeshBuilder.CreateCylinder(name, { height: 1, diameter: 2 * r, tessellation: 22, subdivisions: 6, cap: Mesh.NO_CAP, updatable: true }, scene), P = m.getVerticesData(VertexBuffer.PositionKind), C = [];
  for (let i = 0; i < P.length; i += 3) {
    const v = P[i + 1] + 0.5, a = Math.atan2(P[i], P[i + 2]), tongue = 0.72 + 0.28 * Math.sin(a * 5 + seed) * Math.sin(a * 3 + seed * 2), k = 1 - 0.55 * v * v + 0.09 * Math.sin(a * 4 + v * 6 + seed);
    P[i] *= k; P[i + 2] *= k; P[i + 1] = v * tongue - 0.5; const f = Math.min(1, (1 - v) * 1.5) * Math.min(1, v * 8 + 0.35); C.push(1, 1, 1, f);
  }
  m.updateVerticesData(VertexBuffer.PositionKind, P); m.setVerticesData(VertexBuffer.ColorKind, C); m.hasVertexAlpha = true; m.material = mat; m.isPickable = false; return m;
}
export function bossFx({ scene, level, isGuest, players, hurt, sound, shake, chips, now }) {
  const marks = [], waves = [], breaths = [], burning = [];
  let M = null;
  const mats = () => {
    if (M) return M;
    const mk = (n, c, a, add) => { const m = new StandardMaterial(n, scene); m.emissiveColor = Color3.FromArray(c); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black(); m.disableLighting = true; m.alpha = a; m.backFaceCulling = false; if (add) m.alphaMode = 1; return m; };
    const drops = new ParticleSystem('bossDrops', 260, scene);
    drops.particleTexture = makeSprite(scene, 'bossDrop', [235, 250, 255], 1.6); drops.color1 = new Color4(0.55, 0.85, 0.9, 0.75); drops.color2 = new Color4(0.75, 0.95, 1, 0.6); drops.colorDead = new Color4(0.3, 0.5, 0.55, 0);
    drops.minSize = 0.06; drops.maxSize = 0.24; drops.minLifeTime = 0.45; drops.maxLifeTime = 1.0; drops.emitRate = 0; drops.manualEmitCount = 0; drops.gravity = new Vector3(0, -11, 0);
    drops.direction1 = new Vector3(-1.6, 4, -1.6); drops.direction2 = new Vector3(1.6, 8, 1.6); drops.minEmitPower = 0.7; drops.maxEmitPower = 1.1; drops.emitter = new Vector3(); drops.start();
    const sheets = [streaks(scene, false), streaks(scene, true)], flow = (n, fire, a) => { const m = mk(n, [1, 1, 1], a, fire), t = sheets[+fire]; t.uScale = 2; m.emissiveTexture = t; m.emissiveColor = Color3.Black(); m.opacityTexture = t; return m; };
    M = { foam: mk('mkFoam', [0.36, 0.85, 0.95], 0.6), ember: mk('mkEmber', [1, 0.36, 0.06], 0.7), spout: flow('mkSpout', false, 0.8), flame: flow('mkFlame', true, 0.7), rock: mk('mkRock', [0.75, 0.24, 0.05], 1), wave: (() => { const m = flow('mkWave', false, 0.9); m.opacityTexture = null; return m; })(), crest: mk('mkCrest', [0.7, 0.95, 1], 0.75),
      splash: (p, n) => { drops.emitter = p.clone(); drops.manualEmitCount = n; }, fire: chips(new Color4(1, 0.5, 0.14, 1), 40, true), stone: chips(new Color4(0.42, 0.36, 0.32, 1), 16) };
    return M;
  };
  const floorAt = (x, z) => { const L = level(), h = heightAt(L, x, z), w = L.free ? L.free.water(x, z) : waterAt(L, Math.floor(x / CELL), Math.floor(z / CELL)); return w != null && w > h && w - h < 1.5 ? w : h; };
  const lavaAt = (x, z) => { const F = level().free; return !!(F?.hot && F.lava(x, z)); };
  // a round patch lying on the floor, whatever the floor does: a disc (from r0 0) or a ring
  const patch = (x, z, r0, r1, mat, up) => {
    const n = 28, pos = [], idx = [], h0 = floorAt(x, z);
    for (const r of [r0, r1]) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, px = Math.sin(a) * r, pz = Math.cos(a) * r, h = floorAt(x + px, z + pz); pos.push(px, (Math.abs(h - h0) < 1 ? h - h0 : 0) + up, pz); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, n + i, j, j, n + i, n + j); }
    const m = new Mesh('mark', scene), vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.normals = pos.map((_, i) => i % 3 === 1 ? 1 : 0); vd.applyToMesh(m);
    m.position.set(x, h0, z); m.material = mat; m.isPickable = false; return m;
  };
  const inAir = p => p.h - heightAt(level(), p.x, p.z) > 0.3;
  const free = o => { for (const m of [o.ring, o.fill, o.col, o.rock, o.mesh, o.top]) m?.dispose(); };

  // spots: x, z, delay, radius, one after another
  function addMarks(sk, style, spots, dmg) {
    const T = mats(), hit = new Set();          // (one casting bursts under anyone once, however many marks they stand on)
    for (let i = 0; i + 3 < spots.length; i += 4) {
      const [x, z, delay, r] = spots.slice(i, i + 4); if (wallAt(level(), x, z) || (style !== WATER && lavaAt(x, z))) continue;
      const mat = style === WATER ? T.foam : T.ember;
      marks.push({ hit, sk, style, x, z, r, dmg, t: 0, delay, h: floorAt(x, z), ring: patch(x, z, r - 0.09, r, mat, 0.05), fill: patch(x, z, 0, r, mat, 0.035) });
    }
    if (style === WATER) sound.gurgle({ x: spots[0], z: spots[1] });
  }
  function burstMark(m) {
    const T = mats(), at = new Vector3(m.x, m.h + 0.15, m.z), where = { x: m.x, z: m.z };
    m.done = 0; m.ring.dispose(); m.ring = null;
    if (m.style === WATER) { m.col = column(scene, 'spout', m.r * 0.85, T.spout, m.x * 3); T.splash(at, 45); sound.surge(where); m.fill.visibility = 0.7; }
    else {
      m.col = column(scene, 'flare', m.r * 0.88, T.flame, m.x * 3); T.fire(at, 40); sound.fireball(where);
      if (m.style === ROCK) { m.rock?.dispose(); m.rock = null; T.stone(at, 24); shake(m.x, m.z, 0.3); }
    }
    m.col.isPickable = false; m.col.position.set(m.x, m.h, m.z); m.col.scaling.y = 0.05;
    if (!isGuest()) for (const p of players()) if (!p.dead && !m.hit.has(p) && Math.hypot(p.x - m.x, p.z - m.z) < m.r + 0.1 && Math.abs(p.h - m.h) < 1.7) { m.hit.add(p); hurt({ type: 'hurtPlayer', dmg: m.dmg, from: m.sk, fire: m.style !== WATER, at: where, target: p, unblockable: true }); }
  }
  function tickMarks(dt) {
    const T = mats(); T.spout.emissiveTexture.vOffset -= dt * 1.6; T.flame.emissiveTexture.vOffset -= dt * 1.3;
    for (let i = marks.length - 1; i >= 0; i--) {
      const m = marks[i];
      if (m.done == null) {
        m.t += dt; const k = Math.min(1, m.t / m.delay);
        m.ring.visibility = Math.min(1, m.t * 6); m.fill.visibility = 0.12 + 0.5 * k * (0.75 + 0.25 * Math.sin(m.t * 22)); m.fill.scaling.set(Math.max(0.05, k), 1, Math.max(0.05, k));
        if (m.style === ROCK && !m.rock && m.delay - m.t < 0.75) { m.rock = MeshBuilder.CreateIcoSphere('fallRock', { radius: 0.5, subdivisions: 1 }, scene); m.rock.material = mats().rock; m.rock.isPickable = false; }
        if (m.rock) { const q = Math.max(0, (m.delay - m.t) / 0.75); m.rock.position.set(m.x + q * 1.6, m.h + 0.3 + q * 7.5, m.z); m.rock.rotation.set(m.t * 7, m.t * 3, 0); const c = scene.activeCamera?.globalPosition; m.rock.visibility = c && Vector3.Distance(c, m.rock.position) < 1.3 ? 0 : 1; }
        if (m.t >= m.delay) burstMark(m);
        continue;
      }
      // burst: the column shoots up and falls back; fire goes on burning on the floor
      m.done += dt; const up = Math.min(1, m.done / 0.13), tall = m.style === WATER ? 3.3 : 2.4, stay = m.style === WATER ? 0.75 : 2.6;
      if (m.col) { const f = Math.max(0, 1 - Math.max(0, m.done - 0.2) / 0.5); m.col.scaling.y = Math.max(0.01, tall * up * (0.35 + 0.65 * f)); m.col.position.y = m.h + m.col.scaling.y / 2; m.col.rotation.y += dt * 5; m.col.visibility = f; if (f <= 0) { m.col.dispose(); m.col = null; } }
      m.fill.visibility = Math.max(0, 1 - m.done / stay) * (m.style === WATER ? 0.5 : 0.6 + 0.2 * Math.sin(m.done * 19 + m.x));
      if (m.style !== WATER) {
        if ((m.puff = (m.puff || 0) - dt) <= 0) { m.puff = 0.3; const a = Math.random() * 6.28, r = Math.random() * m.r * 0.8; mats().fire(new Vector3(m.x + Math.sin(a) * r, m.h + 0.15, m.z + Math.cos(a) * r), 6); }
        if (!isGuest() && m.done > 0.35 && m.done < stay - 0.4) for (const p of players()) if (!p.dead && !inAir(p) && Math.hypot(p.x - m.x, p.z - m.z) < m.r * 0.9 && Math.abs(p.h - m.h) < 1 && now() >= (p.burnT || 0)) { p.burnT = now() + 0.5; hurt({ type: 'hurtPlayer', dmg: 6, from: m.sk, fire: true, at: { x: m.x, z: m.z }, target: p, unblockable: true }); }
      }
      if (m.done >= stay) { free(m); marks.splice(i, 1); }
    }
  }

  // a wave: 3.6 m wide, knee high at the ends and chest high in the middle, 8 m a second for 17 m or until a wall stops it
  const WAVE = { half: 1.8, speed: 8, far: 17 };
  function addTide(sk, x, z, yaws, dmg) {
    const T = mats(), hit = new Set();
    for (const yaw of yaws) {
      const back = [], top = [], front = [], foam = [], foam2 = [];
      for (let i = 0; i <= 14; i++) { const u = i / 14 * 2 - 1, k = Math.sqrt(Math.max(0, 1 - u * u * 0.92)), px = u * WAVE.half, bend = -0.55 * u * u; back.push(new Vector3(px, 0.02, bend - 1.0 * k)); top.push(new Vector3(px, 0.95 * k, bend + 0.12)); front.push(new Vector3(px, 0.02, bend + 0.05)); foam.push(new Vector3(px, 0.98 * k, bend - 0.06)); foam2.push(new Vector3(px, 0.82 * k, bend + 0.24)); }
      const mesh = MeshBuilder.CreateRibbon('tide', { pathArray: [back, top, front], sideOrientation: Mesh.DOUBLESIDE }, scene), crest = MeshBuilder.CreateRibbon('crest', { pathArray: [foam, foam2], sideOrientation: Mesh.DOUBLESIDE }, scene);
      mesh.material = T.wave; crest.material = T.crest; crest.parent = mesh; mesh.isPickable = crest.isPickable = false; mesh.rotation.y = yaw; mesh.position.set(x, floorAt(x, z), z);
      waves.push({ sk, x, z, yaw, dmg, mesh, top: crest, d: 0, hit, spray: 0 });
    }
    sound.surge({ x, z }); T.splash(new Vector3(x, floorAt(x, z) + 0.2, z), 30);
  }
  function tickWaves(dt) {
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i], s = WAVE.speed * dt, sx = Math.sin(w.yaw), cz = Math.cos(w.yaw); w.d += s; w.x += sx * s; w.z += cz * s;
      const h = floorAt(w.x, w.z), stop = w.d > WAVE.far || wallAt(level(), w.x + sx * 0.4, w.z + cz * 0.4);
      w.mesh.position.set(w.x, w.mesh.position.y + (h - w.mesh.position.y) * Math.min(1, dt * 12), w.z); w.mesh.scaling.y = Math.min(1, w.d / 1.2, (WAVE.far - w.d) / 3 + 0.15) * (1 + 0.08 * Math.sin(w.d * 4));
      if ((w.spray -= dt) <= 0) { w.spray = 0.12; const u = (Math.random() * 2 - 1) * 1.3; mats().splash(new Vector3(w.x + cz * u, h + 0.7, w.z - sx * u), 5); }
      if (!isGuest()) for (const p of players()) {
        if (p.dead || w.hit.has(p)) continue; const dx = p.x - w.x, dz = p.z - w.z, along = dx * sx + dz * cz, across = dx * cz - dz * sx;
        if (Math.abs(across) > WAVE.half + 0.1 || along > 0.45 || along < -0.6 || Math.abs(p.h - h) > 1.6) continue;
        w.hit.add(p); if (!inAir(p)) hurt({ type: 'hurtPlayer', dmg: w.dmg, from: w.sk, at: { x: w.x, z: w.z }, target: p, unblockable: true });
      }
      if (stop) { if (w.d < WAVE.far) mats().splash(new Vector3(w.x, h + 0.4, w.z), 40); free(w); waves.splice(i, 1); }
    }
  }

  // breath of fire: as long as he is at it (his state comes from the host)
  let flames = null;
  function kindle() {
    if (!flames) {
      flames = new ParticleSystem('breath', 420, scene); flames.particleTexture = makeSprite(scene, 'breathTex', [255, 190, 110], 1.8); flames.blendMode = ParticleSystem.BLENDMODE_ADD;
      flames.color1 = new Color4(1, 0.62, 0.2, 0.75); flames.color2 = new Color4(1, 0.34, 0.06, 0.7); flames.colorDead = new Color4(0.35, 0.04, 0, 0); flames.minLifeTime = 0.45; flames.maxLifeTime = 0.8; flames.minEmitPower = 7.5; flames.maxEmitPower = 10; flames.gravity = new Vector3(0, 0.8, 0);
      flames.addSizeGradient(0, 0.18, 0.3); flames.addSizeGradient(1, 0.9, 1.5); flames.emitter = new Vector3(); flames.emitRate = 0; flames.start();
    }
  }
  // as a great foe wakes: everything it will need is drawn and compiled while it is still roaring
  let warmed = false;
  function warm() {
    if (warmed) return; warmed = true; const T = mats(); kindle();
    for (const [mat, col] of [[T.spout, 1], [T.flame, 1], [T.wave, 0], [T.crest, 0], [T.foam, 0], [T.ember, 0], [T.rock, 0]]) { const m = col ? column(scene, 'warm', 1, mat, 1) : MeshBuilder.CreateGround('warm', { width: 1, height: 1 }, scene); m.material = mat; m.setEnabled(false); mat.forceCompilation(m, () => m.dispose(), undefined, () => m.dispose()); }
  }
  function breathe(sk) {
    kindle();
    if (!breaths.includes(sk)) breaths.push(sk); sound.fireball(sk); sk.breathT = 0;
  }
  function tickBreath(dt) {
    for (let i = breaths.length - 1; i >= 0; i--) {
      const sk = breaths[i]; sk.breathT += dt;
      if (sk.body.dead || sk.breathT > 2.6 || (sk.breathT > 0.3 && sk.state !== 'spin') || sk.root.isDisposed()) { breaths.splice(i, 1); flames.emitRate = 0; continue; }
      const head = sk.nodes.head.getAbsolutePosition(), y = sk.yaw + Math.sin(sk.t * 2.6) * 0.08, fx = Math.sin(y), fz = Math.cos(y), drop = -(head.y - sk.h - 0.9) / 6.5;
      flames.emitter.set(head.x + fx * 0.3, head.y - 0.05, head.z + fz * 0.3);
      const w = 0.4; flames.direction1.set(fx - fz * w, drop - 0.1, fz + fx * w); flames.direction2.set(fx + fz * w, drop + 0.12, fz - fx * w); flames.emitRate = 330;
      if ((sk.roarT = (sk.roarT || 0) - dt) <= 0) { sk.roarT = 0.45; sound.fireball(sk); }
    }
  }
  return {
    marks: addMarks, tide: addTide, breathe, warm,
    tick(dt) { if (marks.length) tickMarks(dt); if (waves.length) tickWaves(dt); if (breaths.length) tickBreath(dt); },
    clear() { for (const o of marks.splice(0)) free(o); for (const o of waves.splice(0)) free(o); breaths.length = 0; if (flames) flames.emitRate = 0; },
    count: () => ({ marks: marks.length, waves: waves.length, breaths: breaths.length }),
    // for the bots: which way to run from here, or null when it is safe
    flee(x, z) {
      const bad = (px, pz) => {
        let q = 0; for (const m of marks) if (m.done == null || m.style !== WATER) q += Math.max(0, m.r + 0.45 - Math.hypot(px - m.x, pz - m.z));
        for (const w of waves) { const sx = Math.sin(w.yaw), cz = Math.cos(w.yaw), dx = px - w.x, dz = pz - w.z, along = dx * sx + dz * cz; if (along > -0.6 && along < 9) q += Math.max(0, WAVE.half + 0.5 - Math.abs(dx * cz - dz * sx)); }
        return q; };
      const here = bad(x, z); if (here <= 0) return null;
      let best = null, bs = 1e9; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, sx = Math.sin(a), cz = Math.cos(a); if (wallAt(level(), x + sx * 1.6, z + cz * 1.6) || lavaAt(x + sx * 1.6, z + cz * 1.6)) continue; const s = bad(x + sx * 0.7, z + cz * 0.7) + bad(x + sx * 1.6, z + cz * 1.6) + 0.6 * bad(x + sx * 2.8, z + cz * 2.8); if (s < bs) { bs = s; best = { x: sx, z: cz }; } }
      return best;
    },
  };
}
