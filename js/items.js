// What an adventurer carries: the items, the pack (counted by weight), what chests and the dead leave behind,
// and how hunger works. No Babylon here, so the rules can be tested in node.

// w: kilograms each. value: gold each (treasure). kind groups them in the pack.
export const ITEMS = {
  crossbow: { name: 'Crossbow', w: 3.5, kind: 'weapon', weapon: 'bow', icon: '🏹' },
  sword: { name: 'Sword & shield', w: 6, kind: 'weapon', weapon: 'sword', icon: '🗡' },
  shotgun: { name: 'Shotgun', w: 4, kind: 'weapon', weapon: 'gun', icon: '🔫' },
  pumpgun: { name: 'Pump shotgun', w: 4.5, kind: 'weapon', weapon: 'pump', icon: '🔫' },
  ak74: { name: 'AK-74', w: 3.6, kind: 'weapon', weapon: 'rifle', icon: '🔫' },
  pistol: { name: 'Pistol', w: 0.9, kind: 'weapon', weapon: 'pistol', icon: '🔫' },
  bolt: { name: 'Bolts', w: 0.08, kind: 'ammo', icon: '➶' },
  fire: { name: 'Fire bolts', w: 0.15, kind: 'ammo', icon: '🔥' },
  shell: { name: 'Shells', w: 0.06, kind: 'ammo', icon: '●' },
  round: { name: 'Rifle rounds', w: 0.011, kind: 'ammo', icon: '⁍' },
  pammo: { name: 'Pistol rounds', w: 0.008, kind: 'ammo', icon: '⁌' },
  ration: { name: 'Rations', w: 0.5, kind: 'food', food: 40, icon: '🍖' },
  torch: { name: 'Torches', w: 0.9, kind: 'supply', icon: '🔦' },
  bandage: { name: 'Bandages', w: 0.1, kind: 'heal', hp: 20, icon: '🩹' },
  tonic: { name: 'Healing tonics', w: 0.4, kind: 'heal', hp: 60, icon: '🧪' },
  coin: { name: 'Gold coins', w: 0.01, kind: 'treasure', value: 1, icon: '🪙' },
  gem: { name: 'Gems', w: 0.03, kind: 'treasure', value: 20, icon: '💎' },
  ring: { name: 'Gold rings', w: 0.02, kind: 'treasure', value: 35, icon: '💍' },
  goblet: { name: 'Silver goblets', w: 0.6, kind: 'treasure', value: 45, icon: '🏆' },
  crown: { name: 'Crowns', w: 1.4, kind: 'treasure', value: 160, icon: '👑' },
  idol: { name: 'Golden idols', w: 3, kind: 'treasure', value: 300, icon: '🗿' },
};
export const KINDS = ['weapon', 'ammo', 'food', 'heal', 'supply', 'treasure'];
export const WEAPON_ITEM = { bow: 'crossbow', sword: 'sword', gun: 'shotgun', pump: 'pumpgun', rifle: 'ak74', pistol: 'pistol' };

// carrying more than cap slows you down, up to max, which you cannot go past
export const PACK = { cap: 28, max: 40, slowest: 0.7 };
// a torch burns this many seconds (only while it is lit)
export const TORCH_BURN = 360;
// hunger: food runs from 100 (full) to 0; it drops faster while you run. Well fed, wounds slowly heal;
// starving, you weaken
export const HUNGER = { per: 100 / 720, run: 1.8, regenAbove: 55, regen: 0.3, hungry: 25, starve: 0.35 };

// at camp: what you can take, how much at most, and a sensible first pack
export const OUTFIT = {
  limits: { crossbow: 1, sword: 1, shotgun: 1, pumpgun: 1, ak74: 1, pistol: 1, bolt: 80, fire: 16, shell: 48, round: 300, pammo: 120, ration: 12, torch: 8, bandage: 12, tonic: 0 },
  start: { crossbow: 1, sword: 1, bolt: 30, fire: 4, ration: 4, torch: 3, bandage: 4 },
};

export class Pack {
  constructor(items = {}) { this.n = {}; for (const [k, v] of Object.entries(items)) this.add(k, v, true); }
  count(id) { return this.n[id] || 0; }
  has(id, k = 1) { return this.count(id) >= k; }
  weight() { let w = 0; for (const [k, v] of Object.entries(this.n)) w += (ITEMS[k]?.w || 0) * v; return Math.round(w * 100) / 100; }
  value() { let s = 0; for (const [k, v] of Object.entries(this.n)) s += (ITEMS[k]?.value || 0) * v; return s; }
  // how many of an item still fit under the hard limit
  room(id) { const w = ITEMS[id]?.w || 0; return w ? Math.max(0, Math.floor((PACK.max - this.weight()) / w + 1e-6)) : Infinity; }
  // adds as many as fit (all of them with force); returns how many went in
  add(id, k = 1, force = false) {
    if (!ITEMS[id] || !(k > 0)) return 0;
    const n = force ? Math.floor(k) : Math.min(Math.floor(k), this.room(id));
    if (n > 0) this.n[id] = this.count(id) + n;
    return n;
  }
  take(id, k = 1) { const n = Math.min(this.count(id), Math.floor(k)); if (n > 0) { this.n[id] -= n; if (!this.n[id]) delete this.n[id]; } return n; }
  list() { return Object.entries(this.n).filter(([, v]) => v > 0).sort((a, b) => KINDS.indexOf(ITEMS[a[0]].kind) - KINDS.indexOf(ITEMS[b[0]].kind) || ITEMS[a[0]].name.localeCompare(ITEMS[b[0]].name)); }
  toJSON() { return { ...this.n }; }
}
// how fast you walk under this load (1 up to the cap, down to PACK.slowest at the max)
export const loadSpeed = w => w <= PACK.cap ? 1 : 1 - (1 - PACK.slowest) * Math.min(1, (w - PACK.cap) / (PACK.max - PACK.cap));
export const weightOf = items => items.reduce((s, [id, n]) => s + (ITEMS[id]?.w || 0) * n, 0);
export const valueOf = items => items.reduce((s, [id, n]) => s + (ITEMS[id]?.value || 0) * n, 0);

// what a container holds, rolled from the floor's random numbers; deeper floors hold richer things
// and the supplies get scarcer
export function rollLoot(rand, depth, kind) {
  const out = new Map(), add = (id, n) => { if (n > 0) out.set(id, (out.get(id) || 0) + n); };
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const rich = 1 + 0.35 * (depth - 1), lean = Math.max(0.4, 1 - 0.1 * (depth - 1));
  if (kind === 'chest') {
    add('coin', Math.round(ri(15, 45) * rich));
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
    if (rand() < 0.4) add('shell', ri(4, 10));
    if (rand() < 0.3) add('round', ri(10, 30));
    if (rand() < 0.35) add('pammo', ri(6, 18));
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
    add('ration', ri(1, 2)); add('bolt', ri(12, 20)); add('fire', ri(2, 4)); add('shell', ri(4, 8)); add('round', ri(30, 60)); add('pammo', ri(12, 24)); add('bandage', ri(2, 4)); add('tonic', 1); add('torch', 1);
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
