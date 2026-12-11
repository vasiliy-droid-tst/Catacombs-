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

export function newBody() {
  const parts = {};
  for (const [k, z] of Object.entries(ZONES)) parts[k] = { hp: z.hp, gone: false };
  return { hp: BODY_HP, parts, dead: false, log: [] };
}

// returns { zone, dmg, severed, killed, cause }
export function applyHit(body, zone, base) {
  const z = ZONES[zone];
  if (!z || body.dead || body.parts[zone].gone) return null;
  const dmg = Math.round(base * z.mult * 10) / 10;
  const part = body.parts[zone];
  part.hp -= dmg;
  body.hp -= dmg;
  let severed = false, killed = false, cause = null;
  if (part.hp <= 0) {
    part.gone = true;
    if (z.fatal) { killed = true; cause = zone; } else severed = true;
  }
  if (!killed && body.hp <= 0) { killed = true; cause = 'body'; }
  if (killed) body.dead = true;
  const result = { zone, label: z.label, dmg, severed, killed, cause };
  body.log.push(result);
  return result;
}

export const armsLeft = b => (b.parts.armL.gone ? 0 : 1) + (b.parts.armR.gone ? 0 : 1);
export const legsLeft = b => (b.parts.legL.gone ? 0 : 1) + (b.parts.legR.gone ? 0 : 1);

// how the injuries change the way it moves and fights
export function abilities(b) {
  const arms = armsLeft(b), legs = legsLeft(b);
  const crawling = legs < 2;
  return {
    crawling,
    speed: legs === 2 ? 1 : legs === 1 ? 0.4 : (arms > 0 ? 0.28 : 0.12),
    attackTime: arms === 2 ? 1 : arms === 1 ? 1.5 : 1.2,   // wind-up multiplier
    damage: arms > 0 ? 15 : 6,                              // no arms: it bites
    reach: crawling ? 1.2 : 1.6,
    bites: arms === 0,
  };
}
