// The weapons: what each does and how long it lasts. No Babylon here, so the rules can be tested alone.
// The order of WEAPONS is what goes over the wire (and the number keys): only ever add at the end.
export const WEAPONS = ['bow', 'sword', 'axe', 'mace', 'spear', 'great', 'dagger', 'longbow', 'fist'];
// which item in the pack is which weapon (bare hands are no item)
export const WEAPON_ITEM = { bow: 'crossbow', sword: 'sword', axe: 'axe', mace: 'mace', spear: 'spear', great: 'greatsword', dagger: 'dagger', longbow: 'longbow' };
// shots. noise: how many 3 m squares away the dead hear it
export const SHOTS = {
  bow: { w: 'bow', dmg: 25, reload: 2.5, range: 45, noise: 4 },
  longbow: { w: 'arrow', dmg: 19, reload: 1.15, range: 45, noise: 2 },
};
// blows. w: how the damage counts (zones.js), time: one swing, hitAt: when in it the blow lands, reach: metres;
// fan: where it cuts, as [sideways, down] angles, the middle first; most: how many foes one blow can hit
const WIDE = [[0, 0], [-0.28, 0], [0.28, 0], [0, 0.35], [-0.5, 0.1], [0.5, 0.1]], POINT = [[0, 0], [0, 0.3]];
export const MELEE = {
  sword: { slash: { w: 'sword', dmg: 34, time: 0.5, hitAt: 0.4, reach: 2.4, fan: WIDE }, stab: { w: 'stab', dmg: 46, time: 0.42, hitAt: 0.5, reach: 2.9, fan: POINT } },
  axe: { slash: { w: 'axe', dmg: 48, time: 0.7, hitAt: 0.48, reach: 2.3, fan: WIDE } },
  mace: { slash: { w: 'mace', dmg: 40, time: 0.62, hitAt: 0.48, reach: 2.2, fan: WIDE } },
  spear: { stab: { w: 'spear', dmg: 42, time: 0.55, hitAt: 0.46, reach: 3.7, fan: POINT } },
  great: { slash: { w: 'great', dmg: 66, time: 0.95, hitAt: 0.48, reach: 3.0, most: 3, fan: [...WIDE, [-0.75, 0.05], [0.75, 0.05]] } },
  dagger: { slash: { w: 'dagger', dmg: 20, time: 0.3, hitAt: 0.4, reach: 1.9, fan: WIDE }, stab: { w: 'dagger', dmg: 27, time: 0.34, hitAt: 0.5, reach: 2.1, fan: POINT } },
  fist: { stab: { w: 'fist', dmg: 9, time: 0.4, hitAt: 0.45, reach: 1.8, fan: POINT } },
};
// two-handed weapons: no shield; the torch hangs on the belt and still burns
export const TWO_HANDS = new Set(['spear', 'great', 'longbow']);
export const isMelee = w => !!MELEE[w];
export const shieldArm = w => isMelee(w) && !TWO_HANDS.has(w);
// the stroke it makes: the one you picked if this weapon has it
export const strokeOf = (w, mode) => MELEE[w] ? (MELEE[w][mode] ? mode : Object.keys(MELEE[w])[0]) : null;
export const attackOf = (w, mode) => MELEE[w]?.[strokeOf(w, mode)] || MELEE.sword.slash;
// a dagger in something that has not noticed anyone
export const SNEAK = 3;
// the most a guest's hit may count for, by kind of damage
export const DMG = { fire: SHOTS.bow.dmg };
for (const s of Object.values(SHOTS)) DMG[s.w] = s.dmg;
for (const m of Object.values(MELEE)) for (const a of Object.values(m)) DMG[a.w] = Math.max(DMG[a.w] || 0, a.dmg);
// what is taken up when the one in hand breaks: another of its own sort first
export function nextArm(was, has) {
  const near = ['sword', 'axe', 'mace', 'great', 'spear', 'dagger'], far = ['bow', 'longbow'];
  return (isMelee(was) ? [...near, ...far] : [...far, ...near]).find(has) || 'fist';
}
