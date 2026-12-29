// What lies about the catacombs to be searched: iron-bound chests, clay urns, the remains of adventurers who came
// before with their satchels, and packs that the dead (or a partner) dropped. Each is a small model on the floor;
// a chest's lid stands open once it has been opened, and anything emptied goes dull.
import { MeshBuilder, StandardMaterial, Color3, TransformNode, Mesh } from '../vendor/babylon.js';
import { gearMats, BUILD } from './gear.js';
import { ARMOUR } from './armour.js';
import { layArmour } from './armour-model.js';
import { lathe, V } from './shapes.js';

let LM = null;
function lootMats(scene) {
  if (LM) return LM;
  const G = gearMats(scene);
  const clay = new StandardMaterial('lootClay', scene);
  clay.diffuseColor = new Color3(0.55, 0.32, 0.2); clay.specularColor = new Color3(0.08, 0.06, 0.05); clay.maxSimultaneousLights = 10;
  const bone = new StandardMaterial('lootBone', scene);
  bone.diffuseColor = new Color3(0.82, 0.77, 0.64); bone.specularColor = new Color3(0.15, 0.14, 0.12); bone.maxSimultaneousLights = 10;
  // a little gold catches the light, so a full container can be told from an empty one
  const gold = new StandardMaterial('lootGold', scene);
  gold.diffuseColor = new Color3(0.9, 0.7, 0.25); gold.specularColor = new Color3(1, 0.9, 0.55); gold.specularPower = 60;
  gold.emissiveColor = new Color3(0.28, 0.2, 0.05); gold.maxSimultaneousLights = 10;
  LM = { ...G, clay, bone, gold };
  return LM;
}

// pieces collected per material, then merged into one mesh each under the container's root
function kit(scene, root) {
  const bins = new Map();
  const add = (m, key, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); if (!bins.has(key)) bins.set(key, []); bins.get(key).push(m); return m; };
  const done = (mats, keep = {}) => {
    const out = {};
    for (const [key, list] of bins) {
      if (keep[key]) { for (const m of list) { m.parent = root; m.material = mats[key]; m.isPickable = false; } out[key] = list; continue; }
      const m = list.length > 1 ? Mesh.MergeMeshes(list, true, true) : list[0];
      m.parent = root; m.material = mats[key]; m.isPickable = false; out[key] = m;
    }
    return out;
  };
  return { add, done };
}

const gleams = {};
function gleam(scene, M, key, src = null) {
  if (gleams[key]) return gleams[key];
  const from = src || M[key] || M.iron, m = new StandardMaterial('gleam-' + key, scene);
  m.diffuseColor = from.diffuseColor; m.specularColor = from.specularColor; m.specularPower = from.specularPower; m.diffuseTexture = from.diffuseTexture; m.bumpTexture = from.bumpTexture;
  m.emissiveColor = from.diffuseColor.scale(0.16).add(new Color3(0.05, 0.04, 0.02)); m.maxSimultaneousLights = 10;
  return gleams[key] = m;
}
export function buildContainer(scene, kind, x, h, z, yaw = 0, item = null) {
  const M = lootMats(scene), root = new TransformNode('loot-' + kind, scene);
  root.position.set(x, h, z); root.rotation.y = yaw;
  const { add, done } = kit(scene, root);
  const box = (w, hh, d) => MeshBuilder.CreateBox('lb', { width: w, height: hh, depth: d }, scene);
  let lid = null, glint = null;
  if (kind === 'arm' && ARMOUR[item]) layArmour(scene, ARMOUR[item].look, ARMOUR[item].slot, root, (key, src) => gleam(scene, M, 'ar-' + key, src));
  else if (kind === 'arm') {
    // a weapon as it fell: flat on the floor, with a faint gleam of its own so it is seen in the dark
    const lay = new TransformNode('arm', scene); lay.parent = root; lay.position.y = item === 'shield' ? 0.05 : 0.035;
    if (item === 'shield') lay.rotation.x = -Math.PI / 2; else if (item === 'crossbow') lay.position.y = 0.14; else lay.rotation.set(0, 0, Math.PI / 2);
    if (item === 'longbow') lay.rotation.set(Math.PI / 2, 0, 0);
    if (item === 'greatsword' || item === 'sword' || item === 'dagger' || item === 'mace' || item === 'spear') lay.rotation.set(Math.PI / 2, 0, 0.06);
    BUILD[item]?.(scene, (m, key, par) => { m.parent = par; m.material = gleam(scene, M, key); m.isPickable = false; return m; }, lay);
  } else if (kind === 'chest') {
    add(box(0.78, 0.4, 0.48), 'wood', 0, 0.2, 0);
    for (const sx of [-0.27, 0.27]) add(box(0.05, 0.41, 0.49), 'iron', sx, 0.2, 0);
    for (const sx of [-1, 1]) add(box(0.03, 0.12, 0.2), 'iron', sx * 0.4, 0.3, 0);   // handles
    // the lid: a half-barrel hinged at the back
    lid = new TransformNode('chestLid', scene); lid.parent = root; lid.position.set(0, 0.4, -0.24);
    const top = MeshBuilder.CreateCylinder('lid', { diameter: 0.48, height: 0.78, tessellation: 14, arc: 0.5 }, scene);
    top.rotation.set(0, 0, Math.PI / 2); top.rotation.x = -Math.PI / 2; top.position.set(0, 0, 0.24); top.parent = lid; top.material = M.wood; top.isPickable = false;
    for (const sx of [-0.27, 0.27]) {
      const band = MeshBuilder.CreateTorus('band', { diameter: 0.48, thickness: 0.035, tessellation: 18 }, scene);
      band.rotation.z = Math.PI / 2; band.position.set(sx, 0, 0.24); band.scaling.set(1, 1, 1); band.parent = lid; band.material = M.iron; band.isPickable = false;
    }
    const lock = box(0.09, 0.11, 0.04); lock.parent = lid; lock.position.set(0, -0.02, 0.49); lock.material = M.brass; lock.isPickable = false;
    glint = MeshBuilder.CreateSphere('coins', { diameter: 0.5, segments: 6 }, scene);
    glint.scaling.set(1.3, 0.25, 0.75); glint.position.y = 0.38; glint.parent = root; glint.material = M.gold; glint.isPickable = false;
  } else if (kind === 'urn') {
    const u = lathe(scene, 'urn', 0.55, t => { const s = 1 - t; return 0.08 + 0.14 * Math.sin(Math.min(1, s * 1.15) * Math.PI) + (s > 0.9 ? 0.03 : 0); }, { tess: 16, steps: 14, round: 0.1 });
    add(u, 'clay', 0, 0.28, 0);
    glint = MeshBuilder.CreateCylinder('urnLip', { diameter: 0.17, height: 0.02, tessellation: 12 }, scene);
    glint.position.y = 0.55; glint.parent = root; glint.material = M.gold; glint.isPickable = false;
  } else if (kind === 'remains') {
    // a skeleton slumped against nothing in particular, its satchel beside it
    const skull = MeshBuilder.CreateSphere('rskull', { diameter: 0.2, segments: 8 }, scene); skull.scaling.set(0.9, 0.95, 1.1);
    add(skull, 'bone', 0.25, 0.1, 0.25);
    const ribs = MeshBuilder.CreateCylinder('rribs', { diameter: 0.3, height: 0.36, tessellation: 10 }, scene); ribs.scaling.set(1, 1, 0.5); ribs.rotation.x = Math.PI / 2 - 0.2;
    add(ribs, 'bone', 0.05, 0.08, -0.05);
    for (const [bx, bz, a] of [[-0.25, 0.1, 0.4], [-0.2, -0.3, -0.3], [0.3, -0.3, 1.2], [0.1, -0.5, 0.2]]) {
      const b = MeshBuilder.CreateCylinder('rbone', { diameter: 0.045, height: 0.42, tessellation: 6 }, scene); b.rotation.set(Math.PI / 2, a, 0);
      add(b, 'bone', bx, 0.03, bz);
    }
    const sack = MeshBuilder.CreateSphere('satchel', { diameter: 0.34, segments: 8 }, scene); sack.scaling.set(1, 0.7, 0.75);
    add(sack, 'leather', -0.3, 0.12, 0.25);
    add(box(0.04, 0.02, 0.36), 'dleather', -0.3, 0.24, 0.25);
    glint = MeshBuilder.CreateSphere('rglint', { diameter: 0.07, segments: 4 }, scene); glint.position.set(-0.18, 0.2, 0.33); glint.parent = root; glint.material = M.gold; glint.isPickable = false;
  } else {
    // a dropped pack: a leather sack tied at the neck
    const sack = MeshBuilder.CreateSphere('pack', { diameter: 0.4, segments: 8 }, scene); sack.scaling.set(1, 0.85, 0.8);
    add(sack, 'leather', 0, 0.17, 0);
    const neck = MeshBuilder.CreateCylinder('packNeck', { diameterTop: 0.08, diameterBottom: 0.14, height: 0.12, tessellation: 8 }, scene);
    add(neck, 'leather', 0, 0.36, 0);
    add(MeshBuilder.CreateTorus('packTie', { diameter: 0.1, thickness: 0.02, tessellation: 10 }, scene), 'cord', 0, 0.38, 0);
    glint = MeshBuilder.CreateSphere('pglint', { diameter: 0.06, segments: 4 }, scene); glint.position.set(0.05, 0.43, 0.02); glint.parent = root; glint.material = M.gold; glint.isPickable = false;
  }
  done(M);
  const c = {
    root, kind,
    // emptied: the gold goes, a chest stays open
    setState(opened, empty) {
      if (lid) lid.rotation.x = opened ? -1.9 : 0;
      if (glint) glint.setEnabled(!empty);
    },
    dispose() { root.dispose(); },
  };
  c.setState(false, false);
  return c;
}
