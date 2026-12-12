// Bots: computer-played adventurers. They live on the host's device (or in a solo game) as partners with no
// connection: the host moves them, fights for them and sends them to everyone like any other player, so guests
// see them walk, shoot, swing and block. Each bot follows an order (follow someone, hold a spot, attack, explore,
// revive, retreat, or its own judgement); orders come from chat, or from an AI model running on the host's
// computer (see brain.js). The moment-to-moment part (steering, aiming, blocking) is always done here.
import { lineOfSight, cellOf, cellCenter, DIRS } from './map.js';
import { moveBody, settle } from './physics.js';

export const BOT_NAMES = ['Rook', 'Wren', 'Bram', 'Ivy', 'Moss', 'Fenn', 'Sable', 'Tamsin'];
export const ORDERS = ['auto', 'follow', 'hold', 'attack', 'explore', 'revive', 'retreat'];
// aim: how far off a shot can go (radians); react: how long before the first shot at something new (s);
// rate: crossbow reload ×; block: chance of raising the shield in time; head: chance of aiming for the head
export const SKILL = {
  easy:   { aim: 0.1, react: 1.0, rate: 1.6, block: 0.25, head: 0, turn: 4 },
  normal: { aim: 0.055, react: 0.6, rate: 1.2, block: 0.55, head: 0.15, turn: 6 },
  hard:   { aim: 0.028, react: 0.3, rate: 1.0, block: 0.85, head: 0.4, turn: 9 },
};
const SEE = { awake: 20, resting: 9, dark: 5, dm: 26 };
const angle = d => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

// ctx (from main.js): level, P, SWORD, STAB, BOLT, flowFor(p), players(), skeletons(), dm(), others(b),
// shoot(b, dir, target), swing(b, kind), blow(b), now(), revive (REVIVE)
export function makeBot(rp, skill = 'normal') {
  rp.bot = { skill, order: { do: 'auto' }, think: 0, target: null, seenFor: 0, reload: 0, swing: 0, swung: true, swap: 0,
    blockT: 0, strafe: 0, strafeT: 0, stuckT: 0, lastX: rp.x, lastZ: rp.z, dodge: null, slot: 0 };
  Object.assign(rp, { vx: 0, vz: 0, vy: 0, grounded: true, w: 0, blk: 0, crouch: 0, torch: true, lean: 0, pitch: 0 });
  return rp;
}

export function botTick(ctx, b, dt) {
  const B = b.bot, S = SKILL[B.skill] || SKILL.normal;
  B.reload = Math.max(0, B.reload - dt); B.swap = Math.max(0, B.swap - dt); B.cool = Math.max(0, (B.cool || 0) - dt);
  if (b.dead) { B.target = null; b.blk = 0; b.vx = b.vz = 0; return; }
  // the blow lands part-way through the swing
  if (B.swing > 0) {
    B.swing = Math.max(0, B.swing - dt);
    const sw = b.swingKind === 'stab' ? ctx.STAB : ctx.SWORD;
    if (!B.swung && 1 - B.swing / sw.time >= sw.hitAt) { B.swung = true; ctx.blow(b); }
  }
  if ((B.think -= dt) <= 0) { B.think = 0.2 + Math.random() * 0.15; decide(ctx, b); }
  const t = B.target, goal = B.goal;
  if (t && B.sees) B.seenFor += dt;
  let moveTo = goal ? goal.at : null, stopAt = goal ? goal.stop : 0, run = goal?.run;
  // fighting: weapon by distance, keep a sensible range, aim, fire / swing, shield up against a blow
  if (t && !t.dead) {
    const d = Math.hypot(t.x - b.x, t.z - b.z);
    const wantSword = d < 3.6 || (b.w === 1 && d < 5.5);
    if ((wantSword ? 1 : 0) !== b.w && B.swap <= 0 && B.swing <= 0) { b.w = wantSword ? 1 : 0; B.swap = 0.45; b.blk = 0; }
    const aimAt = aimPoint(t, B);
    const ex = b.x, ez = b.z, eh = b.h + 1.35;
    const want = Math.atan2(aimAt.x - ex, aimAt.z - ez);
    const turn = S.turn * dt;
    b.yaw += Math.max(-turn, Math.min(turn, angle(want - b.yaw)));
    b.pitch = -Math.atan2(aimAt.y - eh, Math.hypot(aimAt.x - ex, aimAt.z - ez));
    const facing = Math.abs(angle(want - b.yaw));
    if (B.order.do !== 'retreat' && B.order.do !== 'hold') {
      if (b.w === 1) { moveTo = t; stopAt = 1.5; run = d > 5; }
      else if (d > 13 || !B.sees) { moveTo = t; stopAt = 11; run = d > 16; }
      else if (d < 5) { moveTo = { x: b.x - (t.x - b.x), z: b.z - (t.z - b.z) }; stopAt = 0; }   // back off to shoot
      else moveTo = null;
    }
    if (b.w === 0) {
      b.blk = B.sees && B.swap <= 0 ? 2 : 0;          // crossbow up
      if (B.sees && B.seenFor > S.react && B.reload <= 0 && B.swap <= 0 && facing < 0.12) {
        const err = () => (Math.random() + Math.random() - 1) * S.aim;
        const yaw = want + err(), pitch = Math.atan2(aimAt.y - eh, Math.hypot(aimAt.x - ex, aimAt.z - ez)) + err() * 0.7;
        ctx.shoot(b, { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) }, t);
        B.reload = ctx.BOLT.reload * S.rate;
      }
    } else {
      // the shield: up while the enemy winds up a blow at us (if quick enough), down to strike
      const threat = t.state ? (t.state === 'windup' || t.state === 'strike') && t.target === b && d < 3.2
        : (t.w === 1 && d < 3 && ctx.now() - (t.swingT ?? -9) < 0.5);
      if (threat && B.blockT === 0) B.blockT = Math.random() < S.block ? 1 : -1;
      if (!threat) B.blockT = 0;
      const up = B.blockT > 0 && B.swing <= 0;
      if (up && b.blk !== 1) b.blkSince = ctx.statsT();
      b.blk = up ? 1 : 0;
      const reach = (d > 2.0 ? ctx.STAB.reach : ctx.SWORD.reach) - 0.35;
      if (!up && B.sees && B.swing <= 0 && B.cool <= 0 && B.swap <= 0 && d < reach && facing < 0.35 && B.seenFor > S.react * 0.5) {
        b.swingKind = d > 2.0 ? 'stab' : 'slash';
        const sw = b.swingKind === 'stab' ? ctx.STAB : ctx.SWORD;
        B.swing = sw.time; B.cool = sw.time + 0.15 + (S.rate - 1) * 0.8; B.swung = false;
        ctx.swing(b, b.swingKind);
      }
    }
    // a little side-stepping so it isn't a statue
    if ((B.strafeT -= dt) <= 0) { B.strafeT = 0.8 + Math.random() * 1.5; B.strafe = b.w === 0 ? (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.6 ? 1 : 0) : 0; }
  } else {
    B.strafe = 0;
    if (b.blk) b.blk = 0;
    if (b.w !== 0 && B.swap <= 0 && B.swing <= 0) { b.w = 0; B.swap = 0.45; }     // crossbow back out between fights
    b.pitch *= 0.9;
  }
  steer(ctx, b, dt, moveTo, stopAt, run, !t || t.dead);
}

// where to aim on a target: its torso (or head), wherever its body is right now (crawlers are low)
function aimPoint(t, B) {
  if (t.hitboxes) {
    if (B.aimHead == null || Math.random() < 0.02) B.aimHead = Math.random() < (SKILL[B.skill] || SKILL.normal).head;
    const hb = (B.aimHead ? t.hitboxes.head : t.hitboxes.torso)?.[0];
    if (hb) { const p = hb.getAbsolutePosition(); return { x: p.x, y: p.y, z: p.z }; }
    return { x: t.x, y: t.h + 1.1, z: t.z };
  }
  return { x: t.x, y: t.h + (t.crouch ? 0.8 : 1.1), z: t.z };
}

// choose what to do now: who to fight, where to go
function decide(ctx, b) {
  const B = b.bot, dm = ctx.dm(), level = ctx.level, o = B.order;
  const players = ctx.players();
  const humans = players.filter(p => !p.bot);   // (the host's own player has no .bot either)
  const byId = id => players.find(p => p.id === id);
  // enemies it can see
  let best = null, bs = Infinity, sees = false;
  const consider = (e, range) => {
    const d = Math.hypot(e.x - b.x, e.z - b.z);
    if (d > range || Math.abs(e.h - b.h) > 2.5 || !lineOfSight(level, b.x, b.z, e.x, e.z)) return;
    const s = d + (e === B.target ? -2.5 : 0) + (o.do === 'attack' && o.who != null && e.id === o.who && !e.state ? -20 : 0);
    if (s < bs) { bs = s; best = e; sees = true; }
  };
  const lit = e => e.lit !== false;
  for (const sk of ctx.skeletons()) {
    if (sk.body.dead) continue;
    const resting = sk.state === 'dormant';
    if (resting && !(o.do === 'attack' || o.do === 'explore' || (o.do === 'auto' && !dm))) continue;
    consider(sk, dm ? 7 : resting ? SEE.resting : SEE.awake);
  }
  if (dm) for (const p of players) if (p !== b && !p.dead) consider(p, lit(p) ? SEE.dm : SEE.dark);
  if (o.do === 'retreat' && best && Math.hypot(best.x - b.x, best.z - b.z) > 4) best = null;   // only fight what is on top of it
  if (best !== B.target) { B.target = best; B.seenFor = 0; B.aimHead = null; }
  B.sees = sees;
  // where to go when not fighting
  const leader = (o.who != null && byId(o.who) && !byId(o.who).dead && o.do !== 'attack' ? byId(o.who) : null)
    || nearest(b, humans.filter(p => !p.dead)) || nearest(b, players.filter(p => p !== b && !p.dead));
  const downed = !dm && players.filter(p => p !== b && p.dead);
  const want = o.do === 'revive' && o.who != null ? byId(o.who) : null;
  const toRevive = downed && (want?.dead ? want : (o.do === 'auto' || o.do === 'follow' || o.do === 'revive') ? nearest(b, downed) : null);
  const fightNear = best && Math.hypot(best.x - b.x, best.z - b.z) < 5;
  if (toRevive && !fightNear) { B.goal = { at: toRevive, stop: 0.8, run: true }; return; }
  if (o.do === 'hold') { B.goal = o.at ? { at: o.at, stop: 0.5 } : null; return; }
  if (dm || o.do === 'explore' || (o.do === 'attack' && !best)) {
    // hunt: the named player, else the nearest player (deathmatch) or the nearest undead still about
    const named = o.who != null && byId(o.who);
    const prey = named && !named.dead && named !== b ? named
      : dm ? nearest(b, players.filter(p => p !== b && !p.dead))
      : nearest(b, ctx.skeletons().filter(s => !s.body.dead));
    B.goal = prey ? { at: prey, stop: dm ? 9 : 6, run: true } : null;
    return;
  }
  // follow (also the default): stay a little behind the leader, each bot at its own distance
  if (leader) {
    const d = Math.hypot(leader.x - b.x, leader.z - b.z);
    B.goal = { at: leader, stop: 2.2 + (B.slot % 4) * 0.7, run: d > 7 };
  } else B.goal = null;
}

const nearest = (b, list) => { let best = null, bd = Infinity; for (const p of list) { const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < bd) { bd = d; best = p; } } return best; };

// walk towards a point: straight there when it's in sight and close, else down the flow field (round corners,
// up stairs); slide sideways when stuck
function steer(ctx, b, dt, to, stop, run, calm) {
  const B = b.bot, level = ctx.level, P = ctx.P;
  let mx = 0, mz = 0;
  if (to) {
    const d = Math.hypot(to.x - b.x, to.z - b.z);
    if (d > stop) {
      let tx = to.x, tz = to.z;
      if (!(d < 8 && lineOfSight(level, b.x, b.z, to.x, to.z) && Math.abs((to.h ?? b.h) - b.h) < 0.6)) {
        const flow = ctx.flowFor(to), { c, r } = cellOf(b.x, b.z);
        let bestD = flow[r]?.[c] ?? Infinity, step = null;
        for (const dd of DIRS) { const v = flow[r + dd.dr]?.[c + dd.dc]; if (v !== undefined && v < bestD) { bestD = v; step = dd; } }
        if (step) { const cc = cellCenter(c + step.dc, r + step.dr); tx = cc.x; tz = cc.z; }
      }
      const l = Math.hypot(tx - b.x, tz - b.z) || 1;
      mx = (tx - b.x) / l; mz = (tz - b.z) / l;
    }
  }
  if (B.strafe && B.target) { const s = B.strafe * 0.7; mx += Math.cos(b.yaw) * s; mz -= Math.sin(b.yaw) * s; }
  if (B.dodge) { mx = B.dodge.x; mz = B.dodge.z; if ((B.dodge.t -= dt) <= 0) B.dodge = null; }
  const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  let speed = run && b.w === 0 && !B.target ? P.run : P.walk;
  if (b.blk === 1) speed *= 0.55; else if (b.blk === 2) speed *= 0.6;
  const k = Math.min(1, P.accel * dt);
  b.vx += (mx * speed - b.vx) * k; b.vz += (mz * speed - b.vz) * k;
  moveBody(level, b, b.vx * dt, b.vz * dt, ctx.others(b));
  settle(level, b, dt);
  // face the way it walks when there is nothing to aim at
  if (calm && Math.hypot(b.vx, b.vz) > 0.4) {
    const want = Math.atan2(b.vx, b.vz);
    b.yaw += Math.max(-6 * dt, Math.min(6 * dt, angle(want - b.yaw)));
  }
  // stuck against something while trying to move: sidestep for a moment
  if (ml > 0.3) {
    const moved = Math.hypot(b.x - B.lastX, b.z - B.lastZ);
    B.stuckT = moved < speed * dt * 0.25 ? B.stuckT + dt : Math.max(0, B.stuckT - dt);
    if (B.stuckT > 0.6 && !B.dodge) { const s = Math.random() < 0.5 ? 1 : -1; B.dodge = { x: mz * s, z: -mx * s, t: 0.5 }; B.stuckT = 0; }
  } else B.stuckT = 0;
  B.lastX = b.x; B.lastZ = b.z;
}

// orders from chat without an AI: "bots follow me", "Rook wait", "everyone attack", "bots explore" …
const WORDS = [
  ['retreat', /\b(retreat|fall back|run away|back off|get back)\b/],
  ['revive', /\b(revive|heal|help me|help (him|her|them)|pick (me|him|her) up)\b/],
  ['hold', /\b(wait|stay|hold|stop|halt|guard|camp)\b/],
  ['follow', /\b(follow|come|with me|to me|here)\b/],
  ['attack', /\b(attack|charge|fight|kill|get (him|her|them)|hunt)\b/],
  ['explore', /\b(explore|search|go ahead|scout|clear|find)\b/],
  ['auto', /\b(free|auto|your own|as you like|do what you want)\b/],
];
export function parseOrder(text, bots, speaker, players, nameOf) {
  const t = ' ' + text.toLowerCase() + ' ';
  const named = bots.filter(b => t.includes(nameOf(b).toLowerCase()));
  const all = /\b(bots?|everyone|all of you|team|guys|squad)\b/.test(t);
  const to = named.length ? named : all || bots.length === 1 && /\b(you)\b/.test(t) ? bots : [];
  if (!to.length) return null;
  const hit = WORDS.find(([, re]) => re.test(t));
  if (!hit) return null;
  const who = players.find(p => p !== speaker && !to.includes(p) && t.includes(nameOf(p).toLowerCase())) || (hit[0] === 'attack' ? null : speaker);
  return { bots: to, order: { do: hit[0], who: who ? who.id : null } };
}
export const ACK = {
  follow: ['Right behind you, {who}.', 'Coming, {who}.', 'With you, {who}.'],
  hold: ['Holding here.', 'I\'ll stay put.', 'Waiting here.'],
  attack: ['Charging!', 'Let\'s get them.', 'On it.'],
  explore: ['Scouting ahead.', 'I\'ll find them.', 'Going hunting.'],
  revive: ['On my way to {who}!', 'Hang on, {who}!'],
  retreat: ['Falling back!', 'Backing off.'],
  auto: ['I\'ll use my judgement.', 'Leave it to me.'],
};
