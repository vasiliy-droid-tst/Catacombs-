// How dangerous a floor is: the one place that decides it, so that every floor is a little harder than the one above.
// Three things grow with the floor: how much danger there is on it in all (budget), who may be there (kinds, bands, armour),
// and how tough each of them is (grow). Pure (no Babylon). Measure it with tests/danger.js after any change.
import { KINDS, ARMOR } from './zones.js';

export const ARMOURABLE = new Set(['skeleton', 'zombie', 'goblin', 'orc', 'brute', 'bandit', 'bowman', 'archer', 'ghoul']);
// health and blows of everything on a floor, against the numbers in zones.js (which hold on floor 4 or so)
export const grow = floor => ({ hp: Math.min(2.2, 0.85 + 0.05 * (floor - 1)), power: Math.min(1.8, 0.8 + 0.045 * (floor - 1)) });
// one foe's danger: the square root of its health times the harm it does in a second. A plain skeleton is 1
const CYCLE = { skeleton: 1.5, zombie: 1.9, goblin: 1.05, orc: 1.55, bandit: 1.1, bowman: 2.9, sorcerer: 3.4, brute: 2.3, spider: 1.1, ghoul: 0.85, archer: 2.9, bloater: 6, bat: 3.4, lurker: 2.7, necro: 3 };
const LANDS = { bowman: 0.5, archer: 0.5, sorcerer: 0.5, necro: 0.6, bat: 0.7, bloater: 0.5 };       // how many of its blows land
export function threat(kind, armored, floor) {
  const K = KINDS[kind], g = grow(floor); if (!K || K.boss) return 0;
  const hp = (K.body * (armored ? 1.15 : 1) + (armored ? (ARMOR[kind]?.[1] || 0) * 0.8 : 0)) * g.hp, dmg = (K.shot || K.orb || K.burst || K.damage) * g.power;
  return Math.sqrt(hp * dmg / CYCLE[kind] * (LANDS[kind] || 0.7)) / Math.sqrt(100 * 15 / 1.5 * 0.7);
}
// all the danger of a floor together. After a great foe it goes on a little below the line, for a breath
// (and below floor 11 the line climbs less steeply: by then every one of them is a good deal tougher)
export const budget = floor => 9 + 3.9 * (Math.min(floor, 11) - 1) + 2.4 * Math.max(0, floor - 11) - 2.6 * Math.min(2, Math.floor((floor - 1) / 5)) - 1.2 * Math.max(0, Math.floor((floor - 11) / 5));
export const armour = floor => floor < 4 ? 0 : floor === 4 ? 0.05 : Math.min(0.55, 0.12 + 0.05 * (floor - 6));
// the dead and the beasts, each on its own: how often each kind turns up. New ones come one or two a floor, seldom at first
export function kinds(floor, cave) {
  const from = (f, a, more = 0, most = 9) => floor < f ? 0 : Math.min(most, a + more * (floor - f));
  return { skeleton: 4, zombie: 3, bat: cave ? 2.4 : 1.2, spider: from(2, 1, 0.15, 3), archer: from(3, 0.7, 0.15, 2), ghoul: from(4, 0.4, 0.25, 3.5), bloater: from(6, 0.6, 0.1, 1.2), necro: from(7, 0.3, 0.1, 0.8) };
}
// war bands and gangs: who marches together
export function band(rand, floor, men, mage) {
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1)), out = [];
  if (men) { for (let i = ri(1, floor < 4 ? 1 : floor < 8 ? 2 : 3); i > 0; i--) out.push('bandit'); out.push('bowman'); if (mage) out.push('sorcerer'); else if (floor > 5) out.push('bandit'); }
  else { for (let i = ri(floor < 4 ? 1 : 2, floor < 4 ? 2 : 3); i > 0; i--) out.push('goblin'); out.push('orc'); if (floor >= 7 && rand() < Math.min(0.6, 0.2 + 0.04 * floor)) out.push('orc'); if (floor >= 6 && rand() < Math.min(0.35, 0.1 + 0.05 * (floor - 6))) out.push('brute'); }
  return out;
}
export const mage = (rand, floor) => floor >= 6 ? rand() < 0.35 + 0.05 * (floor - 6) : floor === 4 && rand() < 0.2;
// the great foe of a floor: a little gentler the first time, then stronger at every fifth floor
export function boss(floor) { const k = Math.max(0, Math.round(floor / 5) - 1); return { tier: k, hp: 0.75 + 0.3 * k, power: 0.9 + 0.05 * k }; }
