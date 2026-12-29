// THE table of armour: three places (head, body, legs), mixed as you like. No Babylon here (armour-model.js has the shapes).
// cut: the share of a blow it takes away; slow: how much slower you walk in it; w: kilograms, only while it is in the pack
// (what you wear does not fill the pack). look: how it is drawn. Armour does not wear out.
export const SLOTS = ['head', 'body', 'legs'];
export const ARMOUR = {
  cap: { name: 'Leather cap', slot: 'head', look: 'leather', cut: 0.04, slow: 0, w: 0.8, icon: '🧢' },
  coif: { name: 'Mail coif', slot: 'head', look: 'mail', cut: 0.07, slow: 0.01, w: 2, icon: '⛓' },
  helm: { name: 'Steel helmet', slot: 'head', look: 'plate', cut: 0.11, slow: 0.02, w: 3, icon: '🪖' },
  goldhelm: { name: 'Golden helmet', slot: 'head', look: 'gold', cut: 0.13, slow: 0.02, w: 3.5, icon: '👑', power: 'parry', says: 'Perfect blocks are easier' },
  hood: { name: 'Shadow hood', slot: 'head', look: 'shadow', cut: 0.03, slow: 0, w: 0.5, icon: '🥷', power: 'hush', says: 'The dead see you from half as far' },
  coat: { name: 'Leather coat', slot: 'body', look: 'leather', cut: 0.08, slow: 0, w: 3.5, icon: '🧥' },
  mail: { name: 'Mail shirt', slot: 'body', look: 'mail', cut: 0.13, slow: 0.04, w: 8, icon: '⛓' },
  plate: { name: 'Steel breastplate', slot: 'body', look: 'plate', cut: 0.2, slow: 0.08, w: 11, icon: '🦺' },
  salamander: { name: 'Salamander coat', slot: 'body', look: 'ember', cut: 0.12, slow: 0.02, w: 5, icon: '🦎', power: 'cool', says: 'Fire and lava burn you half as much' },
  guards: { name: 'Leather leg guards', slot: 'legs', look: 'leather', cut: 0.04, slow: 0, w: 1.2, icon: '👢' },
  chausses: { name: 'Mail leggings', slot: 'legs', look: 'mail', cut: 0.07, slow: 0.02, w: 4, icon: '⛓' },
  greaves: { name: 'Steel leg armour', slot: 'legs', look: 'plate', cut: 0.11, slow: 0.04, w: 5.5, icon: '🦿' },
  climbers: { name: "Climber's boots", slot: 'legs', look: 'climb', cut: 0.04, slow: 0, w: 1, icon: '🥾', power: 'climb', says: 'You climb much faster' },
  tidelegs: { name: "Drowned King's greaves", slot: 'legs', look: 'tide', cut: 0.1, slow: 0.02, w: 4.5, icon: '🌊', power: 'wade', says: 'Water does not slow you' },
};
// on the wire: one number for all three; the order counts, so only add at the end (at most 7 in each place)
const ORDER = Object.fromEntries(SLOTS.map(s => [s, Object.keys(ARMOUR).filter(k => ARMOUR[k].slot === s)]));
export const wornCode = worn => SLOTS.reduce((n, s, i) => n + (ORDER[s].indexOf(worn?.[s]) + 1) * 8 ** i, 0);
export function wornOf(code) {
  const out = {}; let n = Math.max(0, Math.floor(+code || 0));
  for (const s of SLOTS) { const id = ORDER[s][n % 8 - 1]; if (id) out[s] = id; n = Math.floor(n / 8); }
  return out;
}
const sum = (worn, f) => SLOTS.reduce((n, s) => n + (ARMOUR[worn?.[s]]?.[f] || 0), 0);
export const armourCut = worn => sum(worn, 'cut');
export const armourSlow = worn => sum(worn, 'slow');
export const hasPower = (worn, power) => SLOTS.some(s => ARMOUR[worn?.[s]]?.power === power);
// what is left of a blow. Lava burns through steel: only the salamander coat helps against it
export function armoured(worn, dmg, { fire = false, lava = false } = {}) {
  const k = (lava ? 1 : 1 - armourCut(worn)) * ((fire || lava) && hasPower(worn, 'cool') ? 0.5 : 1);
  return k === 1 || dmg <= 0 ? dmg : Math.max(1, Math.round(dmg * k));
}
// what lies in chests and beside the fallen, by floor: k is any number (from the floor's own dice)
const LEATHER = ['cap', 'coat', 'guards'], MAIL = ['coif', 'mail', 'chausses'], PLATE = ['helm', 'plate', 'greaves'];
export function foundArmour(k, depth) {
  if (depth >= 2 && k % 7 === 3) return k % 2 ? 'climbers' : 'hood';
  const list = depth <= 1 ? LEATHER : depth <= 3 ? [...LEATHER, ...MAIL, ...MAIL] : depth <= 6 ? [...MAIL, ...MAIL, ...PLATE] : [...MAIL, ...PLATE, ...PLATE];
  return list[k % list.length];
}
// what the fallen wore: [how often, which]
const WORE = {
  goblin: [0.08, LEATHER], bandit: [0.2, ['cap', 'coat', 'guards', 'coif', 'mail']], bowman: [0.15, ['cap', 'coat', 'climbers']], orc: [0.18, ['coif', 'mail', 'chausses', 'guards']], brute: [0.3, ['helm', 'mail', 'greaves']],
  skeleton: [0.06, ['coif', 'helm', 'chausses']], sorcerer: [0.25, ['hood']], necro: [0.25, ['hood']], knight: [1, ['goldhelm']], drowned: [1, ['tidelegs']], ember: [1, ['salamander']],
};
export function rollArmour(rand, kind) { const [often, list] = WORE[kind] || [0]; return rand() < often ? [list[Math.floor(rand() * list.length)], 1] : null; }
