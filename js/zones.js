// Hit-zone damage rules. Pure (no Babylon), tested in tests/zones-test.js.
//
// Every hit lands on one zone. Damage = weapon base × zone multiplier.
// It comes off that zone's own health AND the body's total health.
//   - head zone destroyed   -> dead (skull pops off)
//   - torso or body at 0    -> collapses
//   - arm destroyed         -> arm falls off: slower attacks; no arms = weak bite
//   - leg destroyed         -> leg falls off: it crawls
export const ZONES = {
  head:  { label: 'Head',      mult: 2.5, hp: 50, fatal: true },
  torso: { label: 'Torso',     mult: 1.0, hp: 100, fatal: true },
  armL:  { label: 'Left arm',  mult: 0.6, hp: 25 },
  armR:  { label: 'Right arm', mult: 0.6, hp: 25 },
  legL:  { label: 'Left leg',  mult: 0.6, hp: 25 },
  legR:  { label: 'Right leg', mult: 0.6, hp: 25 },
};
export const BODY_HP = 100;

// each kind of undead: zone health, body health and how hard it hits.
// Zombies are tougher: one bolt to the head is not enough, a sword blow is.
export const KINDS = {
  skeleton: { label: 'Skeleton', body: 100, hp: { head: 50, torso: 100, armL: 25, armR: 25, legL: 25, legR: 25 }, damage: 15, bite: 6 },
  zombie:   { label: 'Zombie',   body: 180, hp: { head: 70, torso: 150, armL: 40, armR: 40, legL: 45, legR: 45 }, damage: 20, bite: 9 },
  // goblins: small, quick and frail (any blow to the head kills); the orcs that march with them, and the biggest of those
  goblin:   { label: 'Goblin',       body: 60,  hp: { head: 30, torso: 60, armL: 15, armR: 15, legL: 18, legR: 18 }, damage: 9, bite: 5, reach: 0.85 },
  orc:      { label: 'Orc warrior',  body: 150, hp: { head: 65, torso: 135, armL: 40, armR: 40, legL: 42, legR: 42 }, damage: 19, bite: 9, reach: 1.15 },
  // the living who went bad: raiders with swords and bows, and the sorcerers they follow (fire that splashes, a ward over
  // their friends, and a step through the air when someone gets too close)
  bandit:   { label: 'Raider',       body: 95,  hp: { head: 40, torso: 90, armL: 26, armR: 26, legL: 28, legR: 28 }, damage: 14, bite: 4, reach: 1.1 },
  bowman:   { label: 'Raider archer', body: 75, hp: { head: 36, torso: 75, armL: 22, armR: 22, legL: 25, legR: 25 }, damage: 8, bite: 4, shot: 16 },
  sorcerer: { label: 'Sorcerer',     body: 100, hp: { head: 42, torso: 100, armL: 26, armR: 26, legL: 28, legR: 28 }, damage: 10, bite: 4, orb: 17 },
  brute:    { label: 'Orc brute', body: 280, hp: { head: 110, torso: 230, armL: 65, armR: 65, legL: 75, legR: 75 }, damage: 32, bite: 12, reach: 1.4 },
  // deeper down: spiders that run on the walls and ceiling (front legs count as arms, back legs as legs: they never crawl),
  // gaunt ghouls that pounce, skeleton archers, swollen bloaters that burst, and necromancers that raise the dead
  spider:   { label: 'Cave spider',     body: 70,  hp: { head: 30, torso: 70, armL: 16, armR: 16, legL: 16, legR: 16 }, damage: 11, bite: 11, reach: 0.95, legs8: true },
  ghoul:    { label: 'Ghoul',           body: 120, hp: { head: 45, torso: 110, armL: 30, armR: 30, legL: 32, legR: 32 }, damage: 16, bite: 10, reach: 1.05 },
  archer:   { label: 'Skeleton archer', body: 85,  hp: { head: 40, torso: 85, armL: 20, armR: 20, legL: 22, legR: 22 }, damage: 8, bite: 5, shot: 16 },
  bloater:  { label: 'Bloater',         body: 150, hp: { head: 60, torso: 200, armL: 35, armR: 35, legL: 45, legR: 45 }, damage: 12, bite: 8, burst: 34 },
  // bats: frail, quick fliers (the wings count as arms: lose one and it can't fly); the drowned eel that lurks in
  // deep water (its claws are the arms, its tail both legs: cut the tail off and it can only flounder)
  bat:      { label: 'Cave bat',        body: 32,  hp: { head: 14, torso: 32, armL: 10, armR: 10, legL: 6, legR: 6 }, damage: 7, bite: 7, reach: 0.75, wings: true },
  lurker:   { label: 'Drowned eel',     body: 170, hp: { head: 60, torso: 160, armL: 30, armR: 30, legL: 70, legR: 1e6 }, damage: 22, bite: 22, reach: 1.6, swims: true },
  necro:    { label: 'Necromancer',     body: 90,  hp: { head: 40, torso: 90, armL: 22, armR: 22, legL: 25, legR: 25 }, damage: 10, bite: 6, orb: 14 },
  // the first great foe: gilded plate that no blow can sever, a blade as long as a man is tall
  knight:   { label: 'The Golden Knight', body: 2400, hp: { head: 1e6, torso: 1e6, armL: 1e6, armR: 1e6, legL: 1e6, legR: 1e6 }, damage: 28, bite: 28, reach: 2.6, boss: true,
              plate: { bow: 0.55, fire: 0.5, sword: 0.8, stab: 1, arrow: 0.5, axe: 0.75, mace: 0.95, spear: 0.95, great: 0.85, dagger: 0.7, fist: 0.4 } },
  // floors 10, 20 …: swollen flesh under old bronze; wet through, so fire does little
  drowned:  { label: 'The Drowned King', body: 2250, hp: { head: 1e6, torso: 1e6, armL: 1e6, armR: 1e6, legL: 1e6, legR: 1e6 }, damage: 28, bite: 28, reach: 2.6, boss: true,
              plate: { bow: 0.6, fire: 0.3, sword: 0.85, stab: 1, arrow: 0.5, axe: 0.75, mace: 0.95, spear: 0.95, great: 0.85, dagger: 0.7, fist: 0.4 } },
  // floors 15, 25 …: a crust of cooled lava; fire does nothing much, a blade in the cracks does
  ember:    { label: 'The Ember Lord', body: 2500, hp: { head: 1e6, torso: 1e6, armL: 1e6, armR: 1e6, legL: 1e6, legR: 1e6 }, damage: 28, bite: 28, reach: 2.6, boss: true,
              plate: { bow: 0.55, fire: 0.12, sword: 0.8, stab: 1.05, arrow: 0.5, axe: 0.75, mace: 0.95, spear: 0.95, great: 0.85, dagger: 0.7, fist: 0.4 } },
};
// armoured versions: a helmet and a breastplate that take most of a blow until they are battered off (arms and legs are bare)
export const ARMOR = { skeleton: [45, 90], zombie: [60, 120], goblin: [30, 60], brute: [90, 180], orc: [55, 110], bandit: [45, 85], bowman: [35, 70], archer: [40, 80], ghoul: [45, 90] };
// how much of a blow gets through plate, by weapon: a stab finds the gaps, a mace does not care, a bolt glances off
export const PIERCE = { bow: 0.3, fire: 0.25, sword: 0.4, stab: 0.75, arrow: 0.3, axe: 0.5, mace: 0.85, spear: 0.65, great: 0.55, dagger: 0.5, fist: 0.2, blast: 0.6 };

export function newBody(kind = 'skeleton', armored = false) {
  const K = KINDS[kind] || KINDS.skeleton;
  const parts = {};
  for (const k of Object.keys(ZONES)) parts[k] = { hp: K.hp[k], gone: false };
  const body = { kind, hp: K.body, max: { ...K.hp, body: K.body }, parts, dead: false, log: [], vuln: 1 };
  if (armored && ARMOR[kind]) {
    body.armor = { head: ARMOR[kind][0], torso: ARMOR[kind][1] };
    body.max.armor = { ...body.armor };
    body.hp = body.max.body = Math.round(K.body * 1.15);
  }
  return body;
}

// returns { zone, dmg, severed, killed, cause, armor, armorBroke }. w: the weapon (see DMG in arms.js, and 'blast')
export function applyHit(body, zone, base, w = 'sword') {
  const z = ZONES[zone];
  if (!z || body.dead || body.parts[zone].gone) return null;
  const K = KINDS[body.kind] || KINDS.skeleton;
  let dmg = base * z.mult * (body.vuln || 1);
  let armor = false, armorBroke = false;
  const a = body.armor?.[zone];
  if (a > 0) {
    const pass = PIERCE[w] ?? 0.4;
    body.armor[zone] = Math.max(0, a - dmg * (1 - pass));
    dmg *= pass; armor = true;
    if (body.armor[zone] <= 0) armorBroke = true;
  }
  if (K.plate) dmg *= K.plate[w] ?? 0.7;
  dmg = Math.round(dmg * 10) / 10;
  const part = body.parts[zone];
  body.hp -= dmg;
  let severed = false, killed = false, cause = null;
  if (!K.boss) {
    part.hp -= dmg;
    if (part.hp <= 0) {
      part.gone = true;
      if (z.fatal) { killed = true; cause = zone; } else severed = true;
    }
  }
  if (!killed && body.hp <= 0) { killed = true; cause = 'body'; }
  if (killed) body.dead = true;
  const result = { zone, label: z.label, dmg, severed, killed, cause, armor, armorBroke };
  body.log.push(result);
  if (body.log.length > 40) body.log.shift();
  return result;
}

export const armsLeft = b => (b.parts.armL.gone ? 0 : 1) + (b.parts.armR.gone ? 0 : 1);
export const legsLeft = b => (b.parts.legL.gone ? 0 : 1) + (b.parts.legR.gone ? 0 : 1);

// how the injuries change the way it moves and fights
export function abilities(b) {
  const arms = armsLeft(b), legs = legsLeft(b), K = KINDS[b.kind] || KINDS.skeleton;
  if (K.wings) {
    // a wing gone and it drops to the floor, flapping and biting at ankles
    const grounded = arms < 2;
    return { crawling: grounded, speed: grounded ? 0.3 : 1, attackTime: 1, damage: K.damage, reach: K.reach * (grounded ? 1 : 1.6), bites: true };
  }
  if (K.swims) {
    // without its tail it can barely swim; without its claws it only bites
    const tail = !b.parts.legL.gone;
    return { crawling: false, speed: tail ? 1 : 0.35, attackTime: arms === 2 ? 1 : 1.3, damage: arms > 0 ? K.damage : K.bite, reach: K.reach, bites: arms === 0 };
  }
  if (K.legs8) {
    // eight legs: losing a few slows it, never floors it
    const lost = 4 - arms - legs;
    return { crawling: false, speed: 1 - lost * 0.17, attackTime: 1, damage: K.damage, reach: 1.6 * K.reach, bites: true };
  }
  const crawling = legs < 2;
  return {
    crawling,
    speed: legs === 2 ? 1 : legs === 1 ? 0.4 : (arms > 0 ? 0.28 : 0.12),
    attackTime: arms === 2 ? 1 : arms === 1 ? 1.5 : 1.2,   // wind-up multiplier
    damage: arms > 0 ? K.damage : K.bite,                   // no arms: it bites
    reach: (crawling ? 1.2 : 1.6) * (K.reach || 1),
    bites: arms === 0,
  };
}
