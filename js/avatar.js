// Your partner as others see them: a hooded figure with a lit torch and a crossbow (or sword and shield), and a name tag.
import { MeshBuilder, TransformNode, StandardMaterial, Color3, Vector3, PointLight } from '../vendor/babylon.js';
import { makeFlame } from './level.js';

export const COLORS = ['#3fb6a8', '#e6a03c', '#9a7ff0', '#e0607a'];

export function createAvatar(scene, M, id, name, hud) {
  const col = Color3.FromHexString(COLORS[id % COLORS.length]);
  const cloth = new StandardMaterial('cloak' + id, scene);
  cloth.diffuseColor = col.scale(0.55); cloth.specularColor = new Color3(0.05, 0.05, 0.05); cloth.maxSimultaneousLights = 10;
  const skin = new StandardMaterial('skin' + id, scene);
  skin.diffuseColor = new Color3(0.75, 0.58, 0.45); skin.specularColor = Color3.Black(); skin.maxSimultaneousLights = 10;

  const root = new TransformNode('avatar' + id, scene);
  const body = new TransformNode('abody', scene); body.parent = root;
  const mk = (m, mat, parent = body) => { m.parent = parent; m.material = mat; m.isPickable = false; return m; };
  const cloak = mk(MeshBuilder.CreateCylinder('cloak', { height: 1.25, diameterTop: 0.34, diameterBottom: 0.62, tessellation: 12 }, scene), cloth);
  cloak.position.y = 0.66;
  const chest = mk(MeshBuilder.CreateSphere('chest', { diameter: 0.44, segments: 10 }, scene), cloth); chest.position.y = 1.3; chest.scaling.set(1, 0.7, 0.75);
  const head = new TransformNode('ahead', scene); head.parent = body; head.position.y = 1.55;
  mk(MeshBuilder.CreateSphere('face', { diameter: 0.24, segments: 10 }, scene), skin, head).position.set(0, 0, 0.02);
  const hood = mk(MeshBuilder.CreateSphere('hood', { diameter: 0.33, segments: 10, slice: 0.62 }, scene), cloth, head);
  hood.rotation.x = -Math.PI / 2 + 0.35; hood.position.set(0, 0.03, -0.03);
  for (const sx of [-1, 1]) mk(MeshBuilder.CreateSphere('eye', { diameter: 0.03, segments: 4 }, scene), M.dark, head).position.set(sx * 0.045, 0.02, 0.12);
  // torch arm (left) and crossbow arm (right)
  const armL = new TransformNode('armL', scene); armL.parent = body; armL.position.set(-0.24, 1.3, 0.02);
  mk(MeshBuilder.CreateCylinder('sleeveL', { height: 0.5, diameterTop: 0.11, diameterBottom: 0.09, tessellation: 8 }, scene), cloth, armL).position.y = -0.22;
  const torch = mk(MeshBuilder.CreateCylinder('atorch', { height: 0.5, diameter: 0.04, tessellation: 6 }, scene), M.wood, armL);
  torch.position.set(0, -0.42, 0.18); torch.rotation.x = 1.2;
  const flameAt = MeshBuilder.CreateBox('aflame', { size: 0.01 }, scene); flameAt.parent = armL; flameAt.position.set(0, -0.33, 0.42); flameAt.isVisible = false; flameAt.isPickable = false;
  const flame = makeFlame(scene, flameAt, 0.8);
  armL.rotation.x = -0.9;
  const armR = new TransformNode('armR', scene); armR.parent = body; armR.position.set(0.24, 1.3, 0.02);
  mk(MeshBuilder.CreateCylinder('sleeveR', { height: 0.5, diameterTop: 0.11, diameterBottom: 0.09, tessellation: 8 }, scene), cloth, armR).position.y = -0.22;
  const bow = new TransformNode('abow', scene); bow.parent = armR; bow.position.set(0, -0.45, 0.12);
  mk(MeshBuilder.CreateBox('astock', { width: 0.05, height: 0.06, depth: 0.5 }, scene), M.wood, bow);
  mk(MeshBuilder.CreateBox('aprod', { width: 0.46, height: 0.02, depth: 0.03 }, scene), M.iron, bow).position.z = 0.22;
  armR.rotation.x = -1.35;

  const light = new PointLight('atorchL' + id, Vector3.Zero(), scene);
  light.diffuse = new Color3(1, 0.62, 0.32); light.specular = new Color3(0.3, 0.2, 0.1);
  light.intensity = 1.0; light.range = 11;

  const tag = document.createElement('div');
  tag.className = 'nametag'; tag.textContent = name; tag.style.color = COLORS[id % COLORS.length];
  hud.appendChild(tag);

  let sword = null, shield = null, torchOn = true;
  const a = {
    id, name, root, tag, light, flame, cur: null, phase: 0,
    makeSword(steel) {
      sword = new TransformNode('asword', scene); sword.parent = armR; sword.position.set(0, -0.48, 0.05);
      mk(MeshBuilder.CreateBox('ablade', { width: 0.05, height: 0.7, depth: 0.012 }, scene), steel, sword).position.y = 0.42;
      mk(MeshBuilder.CreateBox('aguard', { width: 0.2, height: 0.03, depth: 0.04 }, scene), M.iron, sword).position.y = 0.06;
      mk(MeshBuilder.CreateCylinder('agrip', { height: 0.14, diameter: 0.035, tessellation: 6 }, scene), M.wood, sword);
      shield = new TransformNode('ashield', scene); shield.parent = body; shield.position.set(-0.3, 1.05, 0.28);
      const d = mk(MeshBuilder.CreateCylinder('ashd', { height: 0.04, diameter: 0.55, tessellation: 16 }, scene), M.wood, shield); d.rotation.x = Math.PI / 2;
      mk(MeshBuilder.CreateSphere('ashb', { diameter: 0.12, segments: 6 }, scene), M.iron, shield).position.z = 0.03;
      sword.setEnabled(false); shield.setEnabled(false);
    },
    setName(n) { a.name = n; tag.textContent = n; },
    // smooth towards the latest network position and pose the body
    update(target, dt, time) {
      if (!a.cur) a.cur = { ...target };
      const k = Math.min(1, dt * 12);
      const moved = Math.hypot(target.x - a.cur.x, target.z - a.cur.z);
      a.cur.x += (target.x - a.cur.x) * k; a.cur.z += (target.z - a.cur.z) * k; a.cur.h += (target.h - a.cur.h) * k;
      let dy = target.yaw - a.cur.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      a.cur.yaw += dy * k; a.cur.pitch = target.pitch;
      root.position.set(a.cur.x, a.cur.h, a.cur.z);
      root.rotation.y = a.cur.yaw;
      a.phase += Math.min(moved, 0.3) * 9;
      const down = target.down ?? target.dead;
      const sw = target.w === 1 && !!sword;
      body.rotation.x = down ? -Math.PI / 2 + 0.15 : Math.sin(a.phase) * 0.03;
      body.position.y = down ? 0.25 : Math.abs(Math.sin(a.phase)) * 0.04;
      head.rotation.x = down ? 0 : Math.max(-0.6, Math.min(0.6, a.cur.pitch));
      armR.rotation.x = down ? 0 : -1.35 - a.cur.pitch * 0.8;
      if (sword) {
        sword.setEnabled(sw); shield.setEnabled(sw); bow.setEnabled(!sw); torch.setEnabled(!sw); armL.setEnabled(!sw);
        if (sw === !torchOn) { torchOn = !sw; if (sw) { flame.ps.stop(); flame.sp.stop(); } else { flame.ps.start(); flame.sp.start(); } }
        if (sw && !down) {
          // sword held up; a quick chop when they swing; shield comes up to the face when blocking
          const st = target.swingT != null ? (time - target.swingT) / 0.5 : 1;
          const chop = st >= 0 && st < 1 ? Math.sin(st * Math.PI) : 0;
          armR.rotation.x = -1.0 - chop * 1.6 + (st > 0.4 && st < 1 ? 1.8 * Math.sin((st - 0.4) / 0.6 * Math.PI) : 0);
          sword.rotation.x = 0.3;
          const up = target.blk ? 1 : 0;
          shield.position.set(-0.3 + 0.18 * up, 1.0 + 0.3 * up, 0.28 + 0.12 * up);
          shield.rotation.y = -0.5 + 0.5 * up;
        }
      }
      cloak.scaling.x = 1 + Math.sin(a.phase * 2) * 0.02;
      flameAt.computeWorldMatrix(true);
      light.position.copyFrom(flameAt.getAbsolutePosition());
      light.intensity = down ? 0.35 : 0.95 + Math.sin(time * 13 + id) * 0.08;
    },
    dispose() { tag.remove(); flame.ps.dispose(); flame.sp.dispose(); light.dispose(); root.dispose(); },
  };
  return a;
}
