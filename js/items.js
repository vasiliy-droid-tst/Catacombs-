// What an adventurer carries: the items, the pack (counted by weight), what chests and the dead leave behind,
// and how hunger works. No Babylon here, so the rules can be tested in node.

import { ARMOUR, foundArmour } from './armour.js';

// w: kilograms each. value: gold each (treasure). kind groups them in the pack. uses: blows, shots or blocks before it breaks.
export const ITEMS = {
  crossbow: { name: 'Crossbow', w: 3.5, kind: 'weapon', weapon: 'bow', uses: 90, icon: '🏹' },
  longbow: { name: 'Longbow', w: 1.2, kind: 'weapon', weapon: 'longbow', uses: 90, icon: '🏹' },
  sword: { name: 'Sword', w: 2, kind: 'weapon', weapon: 'sword', uses: 120, icon: '🗡' },
  axe: { name: 'Axe', w: 2.6, kind: 'weapon', weapon: 'axe', uses: 80, icon: '🪓' },
  mace: { name: 'Mace', w: 3, kind: 'weapon', weapon: 'mace', uses: 110, icon: '🔨' },
  spear: { name: 'Spear', w: 2.4, kind: 'weapon', weapon: 'spear', uses: 80, icon: '🔱' },
  greatsword: { name: 'Greatsword', w: 4.5, kind: 'weapon', weapon: 'great', uses: 90, icon: '⚔' },
  dagger: { name: 'Dagger', w: 0.6, kind: 'weapon', weapon: 'dagger', uses: 80, icon: '🔪' },
  shield: { name: 'Shield', w: 4, kind: 'weapon', uses: 40, icon: '🛡' },
  ...Object.fromEntries(Object.entries(ARMOUR).map(([id, a]) => [id, { name: a.name, w: a.w, kind: 'armour', slot: a.slot, icon: a.icon }])),
  bolt: { name: 'Bolts & arrows', w: 0.08, kind: 'ammo', icon: '➶' },
  fire: { name: 'Fire bolts & arrows', w: 0.15, kind: 'ammo', icon: '🔥' },
  ration: { name: 'Rations', w: 0.5, kind: 'food', food: 40, icon: '🍖' },
  torch: { name: 'Torches', w: 0.9, kind: 'supply', icon: '🔦' },
  wood: { name: 'Firewood', w: 1.6, kind: 'supply', icon: '🪵' },
  bandage: { name: 'Bandages', w: 0.1, kind: 'heal', hp: 20, icon: '🩹' },
  tonic: { name: 'Healing tonics', w: 0.4, kind: 'heal', hp: 60, icon: '🧪' },
  coin: { name: 'Gold coins', w: 0.01, kind: 'treasure', value: 1, icon: '🪙' },
  gem: { name: 'Gems', w: 0.03, kind: 'treasure', value: 20, icon: '💎' },
  ring: { name: 'Gold rings', w: 0.02, kind: 'treasure', value: 35, icon: '💍' },
  goblet: { name: 'Silver goblets', w: 0.6, kind: 'treasure', value: 45, icon: '🏆' },
  crown: { name: 'Crowns', w: 1.4, kind: 'treasure', value: 160, icon: '👑' },
  idol: { name: 'Golden idols', w: 3, kind: 'treasure', value: 300, icon: '🗿' },
};
export const KINDS = ['weapon', 'armour', 'ammo', 'food', 'heal', 'supply', 'treasure'];

// carrying more than cap slows you down, up to max, which you cannot go past
export const PACK = { cap: 28, max: 40, slowest: 0.7 };
// a torch burns this many seconds (only while it is lit)
export const TORCH_BURN = 360;
// hunger: food runs from 100 (full) to 0; it drops faster while you run. Well fed, wounds slowly heal;
// starving, you weaken
export const HUNGER = { per: 100 / 720, run: 1.8, regenAbove: 55, regen: 0.3, hungry: 25, starve: 0.35 };

// at camp: what you can take, how much at most, and a sensible first pack
export const OUTFIT = {
  // (the other weapons are found below: on the fallen, in chests, in the hands of those you kill)
  limits: { crossbow: 1, sword: 1, dagger: 1, shield: 1, cap: 1, coat: 1, guards: 1, bolt: 80, fire: 16, ration: 12, torch: 8, wood: 3, bandage: 12, tonic: 0 },
  start: { crossbow: 1, sword: 1, shield: 1, coat: 1, bolt: 30, fire: 4, ration: 4, torch: 3, wood: 1, bandage: 4 },
};

// things that wear out go about as [id, n, [uses left in each]]; without the third part they are new
export const wearing = id => ITEMS[id]?.uses || 0;
export function leftIn(id, n, left) {
  const most = wearing(id); if (!most) return null;
  return Array.from({ length: Math.min(n, 99) }, (_, i) => { const u = Math.floor(+left?.[i]); return u >= 1 ? Math.min(most, u) : most; }).sort((a, b) => a - b);
}
// puts k of an item into a list of such entries
export function heap(items, id, k, left) {
  const e = items.find(a => a[0] === id);
  if (!wearing(id)) { if (e) e[1] += k; else items.push([id, k]); return; }
  if (e) { e[2] = [...leftIn(id, e[1], e[2]), ...leftIn(id, k, left)].sort((a, b) => a - b); e[1] = e[2].length; } else items.push([id, k, leftIn(id, k, left)]);
}

export class Pack {
  constructor(items = {}) { this.n = {}; this.left = {}; for (const [k, v] of Object.entries(items)) this.add(k, v, true); }
  count(id) { return this.n[id] || 0; }
  has(id, k = 1) { return this.count(id) >= k; }
  weight() { let w = 0; for (const [k, v] of Object.entries(this.n)) w += (ITEMS[k]?.w || 0) * v; return Math.round(w * 100) / 100; }
  value() { let s = 0; for (const [k, v] of Object.entries(this.n)) s += (ITEMS[k]?.value || 0) * v; return s; }
  // how many of an item still fit under the hard limit
  room(id) { const w = ITEMS[id]?.w || 0; return w ? Math.max(0, Math.floor((PACK.max - this.weight()) / w + 1e-6)) : Infinity; }
  // adds as many as fit (all of them with force); returns how many went in. left: the uses left in each
  add(id, k = 1, force = false, left = null) {
    if (!ITEMS[id] || !(k > 0)) return 0;
    const n = force ? Math.floor(k) : Math.min(Math.floor(k), this.room(id));
    if (n > 0) { this.n[id] = this.count(id) + n; if (wearing(id)) this.left[id] = [...(this.left[id] || []), ...leftIn(id, n, left)].sort((a, b) => a - b); }
    return n;
  }
  take(id, k = 1) { return this.pull(id, k)[0]; }
  // as take, but also says what is left in each: [how many, uses left]. The most worn go first
  pull(id, k = 1) {
    const n = Math.min(this.count(id), Math.floor(k)); if (n <= 0) return [0, null];
    const left = wearing(id) ? this.left[id].splice(0, n) : null;
    this.n[id] -= n; if (!this.n[id]) { delete this.n[id]; delete this.left[id]; }
    return [n, left];
  }
  // how much is left in the one in use (the most worn), 1 = new
  state(id) { return this.has(id) && wearing(id) ? this.left[id][0] / wearing(id) : 1; }
  // one blow, shot or block: 'broke' when that was its last, 'soon' when it is nearly done
  wear(id, by = 1) {
    const most = wearing(id); if (!most || !this.has(id)) return '';
    const was = this.left[id][0], now = this.left[id][0] = was - by;
    if (now <= 0) { this.pull(id, 1); return 'broke'; }
    const low = Math.ceil(most * 0.15); return was > low && now <= low ? 'soon' : '';
  }
  list() { return Object.entries(this.n).filter(([, v]) => v > 0).sort((a, b) => KINDS.indexOf(ITEMS[a[0]].kind) - KINDS.indexOf(ITEMS[b[0]].kind) || ITEMS[a[0]].name.localeCompare(ITEMS[b[0]].name)); }
  toJSON() { return { ...this.n }; }
}
// how fast you walk under this load (1 up to the cap, down to PACK.slowest at the max)
export const loadSpeed = w => w <= PACK.cap ? 1 : 1 - (1 - PACK.slowest) * Math.min(1, (w - PACK.cap) / (PACK.max - PACK.cap));
export const weightOf = items => items.reduce((s, [id, n]) => s + (ITEMS[id]?.w || 0) * n, 0);
export const valueOf = items => items.reduce((s, [id, n]) => s + (ITEMS[id]?.value || 0) * n, 0);

// what a container holds, rolled from the floor's random numbers; deeper floors hold richer things
// and the supplies get scarcer
// what may lie in a chest or beside the fallen
const FOUND = ['axe', 'spear', 'mace', 'sword', 'longbow', 'greatsword'];
// what the dead let go of that you can use: [how often, which], often half worn out already
const ARMED = {
  skeleton: [0.3, ['sword', 'sword', 'mace', 'dagger']], goblin: [0.25, ['dagger', 'dagger', 'spear']], orc: [0.45, ['axe', 'axe', 'shield', 'spear']], brute: [0.6, ['mace', 'greatsword']],
  bandit: [0.45, ['sword', 'axe', 'shield', 'dagger']], bowman: [0.45, ['longbow']], archer: [0.4, ['longbow']], knight: [1, ['greatsword']], drowned: [1, ['spear']], ember: [1, ['axe']],
};
export function rollArm(rand, kind) {
  const [often, list] = ARMED[kind] || [0]; if (!(rand() < often)) return null;
  const id = list[Math.floor(rand() * list.length)], fresh = kind === 'knight' || kind === 'drowned' || kind === 'ember';
  return [id, 1, [fresh ? ITEMS[id].uses : Math.ceil(ITEMS[id].uses * (0.4 + 0.6 * rand()))]];
}
export function rollLoot(rand, depth, kind) {
  const out = new Map(), add = (id, n) => { if (n > 0) out.set(id, (out.get(id) || 0) + n); };
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const arm = k => add(FOUND[k % FOUND.length], 1);
  const wear = k => add(foundArmour(k, depth), 1);
  const rich = 1 + 0.35 * (depth - 1), lean = Math.max(0.4, 1 - 0.1 * (depth - 1));
  if (kind === 'chest') {
    const c = ri(15, 45); add('coin', Math.round(c * rich)); if (c % 5 < 2) arm(c); else if (c % 5 < 4) wear(c);      // (no extra random draw: the floors stay as they are)
    if (rand() < 0.6) add('gem', ri(1, 2 + Math.floor(depth / 2)));
    if (rand() < 0.35) add('ring', 1);
    if (rand() < 0.4) add('goblet', 1);
    if (rand() < 0.08 * depth) add('crown', 1);
    if (rand() < 0.04 * depth) add('idol', 1);
    if (rand() < 0.5 * lean) add('bolt', ri(4, 10));
    if (rand() < 0.35 * lean) add('ration', ri(1, 2));
    if (rand() < 0.2) add('tonic', 1);
  } else if (kind === 'urn') {
    if (rand() < 0.7) add('coin', Math.round(ri(3, 15) * rich));
    if (rand() < 0.15) add('gem', 1);
    if (rand() < 0.3 * lean) add('ration', 1);
    if (rand() < 0.25 * lean) add('bandage', ri(1, 2));
  } else if (kind === 'remains') {
    // a fallen adventurer: mostly supplies
    if (rand() < 0.8 * lean + 0.2) add('bolt', ri(5, 14));
    if (rand() < 0.35) add('fire', ri(1, 3));
    if (rand() < 0.4) add('bolt', ri(4, 10));
    if (rand() < 0.3) { const k = ri(10, 30); if (k % 3) arm(k); else wear(k); }
    if (rand() < 0.35) { if (ri(6, 18) % 2) add('shield', 1); else add('dagger', 1); }
    if (rand() < 0.7 * lean + 0.1) add('ration', ri(1, 3));
    if (rand() < 0.55) add('torch', ri(1, 2));
    if (rand() < 0.5) add('bandage', ri(1, 3));
    if (rand() < 0.4) add('coin', ri(5, 25));
  } else if (kind === 'goblin') {
    if (rand() < 0.7) add('coin', Math.round(ri(2, 10) * rich));
    if (rand() < 0.1) add('gem', 1);
    if (rand() < 0.15) add('ration', 1);
  } else if (kind === 'brute') {
    add('coin', Math.round(ri(10, 30) * rich));
    if (rand() < 0.5) add('gem', ri(1, 3));
    if (rand() < 0.3) add('goblet', 1);
    if (rand() < 0.1 * depth) add('crown', 1);
  } else if (kind === 'orc') {
    if (rand() < 0.8) add('coin', Math.round(ri(5, 18) * rich));
    if (rand() < 0.2) add('gem', 1);
    if (rand() < 0.3) add('ration', 1);
  } else if (kind === 'bandit' || kind === 'bowman') {
    // men carry what you carry: supplies, and what they have robbed
    if (rand() < 0.8) add('coin', Math.round(ri(4, 16) * rich));
    if (rand() < 0.3) add('bandage', 1);
    if (rand() < 0.3) add('ration', 1);
    if (rand() < (kind === 'bowman' ? 0.9 : 0.25)) add('bolt', ri(2, 7));
    if (rand() < 0.12) add('torch', 1);
    if (rand() < 0.1) add('ring', 1);
  } else if (kind === 'sorcerer') {
    add('coin', Math.round(ri(12, 30) * rich)); add('fire', ri(1, 4));
    if (rand() < 0.6) add('gem', ri(1, 2));
    if (rand() < 0.45) add('tonic', 1);
    if (rand() < 0.3) add('ring', 1);
  } else if (kind === 'cache') {
    // laid out before a great foe: enough to make a fight of it
    add('ration', ri(1, 2)); add('bolt', ri(12, 20)); add('fire', ri(2, 4)); add('bolt', ri(4, 8)); arm(ri(30, 60)); { const k = ri(12, 24); arm(k); wear(k); } add('shield', 1); add('bandage', ri(2, 4)); add('tonic', 1); add('torch', 1);
  } else if (kind === 'knight' || kind === 'drowned' || kind === 'ember') {
    // a great foe's hoard
    add('coin', Math.round(ri(120, 220) * rich)); add('gem', ri(3, 6)); add('crown', 1); add('idol', ri(1, 2)); add('ring', ri(1, 2)); add('tonic', ri(1, 2));
  } else if (kind === 'archer') {
    if (rand() < 0.6) add('bolt', ri(2, 6));          // arrows that fit a crossbow, near enough
    if (rand() < 0.2) add('coin', ri(2, 8));
  } else if (kind === 'ghoul') {
    if (rand() < 0.4) add('coin', Math.round(ri(3, 12) * rich));
    if (rand() < 0.12) add('ring', 1);
  } else if (kind === 'necro') {
    add('coin', Math.round(ri(10, 25) * rich));
    if (rand() < 0.6) add('gem', ri(1, 2));
    if (rand() < 0.35) add('tonic', 1);
    if (rand() < 0.4) add('fire', ri(1, 3));
  } else if (kind === 'lurker') {
    // things the drowned eel swallowed: what the drowned had on them
    if (rand() < 0.6) add('coin', Math.round(ri(5, 20) * rich));
    if (rand() < 0.3) add('ring', 1);
    if (rand() < 0.25) add('gem', 1);
  } else if (kind === 'bat') {
    // nothing
  } else if (kind === 'spider' || kind === 'bloater') {
    // nothing worth carrying (though the cocooned dead a spider kept might have had something)
    if (rand() < 0.12) add('coin', ri(4, 15));
  } else if (kind === 'skeleton') {
    if (rand() < 0.2) add('coin', ri(1, 6));
    if (rand() < 0.12) add('bolt', ri(1, 3));
  } else if (kind === 'zombie') {
    if (rand() < 0.15) add('ration', 1);
    if (rand() < 0.15) add('coin', ri(2, 8));
  }
  return [...out];
}
