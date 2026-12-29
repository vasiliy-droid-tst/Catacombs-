// The great foes, one at the bottom of every fifth floor (and in the boss rush): the Golden Knight on floor 5, the Drowned King in
// the halls with water (10, 20 …), the Ember Lord in the halls ringed with fire (15, 25 …). KIT says what each of them does.
//
// The Golden Knight:
// Its greatsword reaches about 4 m and sweeps a wide arc, so most blows cannot simply be outrun: block them, or better,
// parry (raise the shield just as the blow lands). Every parry, and every hit, fills its poise bar; when the bar is full
// its guard breaks and it drops to one knee for a few seconds, taking much more damage. Below 55% health it roars, its
// blade catches fire, and it fights faster, with two more attacks: a leap that sends a shockwave along the ground (jump
// it, or be far away), and a whirlwind of blows.
//
// Attacks (wind-up, then the blow; the recovery afterwards is the time to hit back):
//   sweep     a wide horizontal cut, about 200° in front of it          block or parry
//   overhead  a slow chop straight down, very heavy: it batters through a raised shield (parry it, or step aside);
//             the blade sticks in the floor for a moment afterwards
//   thrust    a quick lunge of five metres, narrow                      sidestep, block or parry
//   combo     sweep, backhand sweep, overhead                           each blow can be parried; a parry ends the combo
//   quake     (second phase) leaps onto you; the landing hurts, and a shockwave rolls out: jump over it
//   spin      (second phase) a whirlwind moving towards you, a blow every half second
//
// The Drowned King (a trident of 3 m): sweeps, a long thrust, and besides
//   overhead  brings the butt down: a wave runs from it across the hall (three of them once enraged): jump it or step aside
//   spout     the floor foams under everyone; a second later water bursts up there: don't stand still
//   call      drowned men climb out of the floor (they fall when he falls)
// The Ember Lord (a hammer): sweeps, a combo, and besides
//   overhead  the floor cracks in a line before him and burns for a while
//   breath    a cone of fire that follows you slowly: run round him, or hold the shield up
//   charge    lowers his horns and runs; led into a wall or a pillar he knocks himself silly (his guard breaks)
//   rain      (enraged) burning rocks fall where the floor glows
//
// It runs on the host like the rest of the dead; guests pose it from the snapshot (state, attack, poise, phase).
import { Color3, Quaternion } from '../vendor/babylon.js';
import { wayOn, lineOfSight, isWalkable, cellOf, heightAt } from './map.js';
import { Sampler, gait, CLIPS, B, BONES, rotX } from './rig.js';
import { NODE } from './moves.js';
import { moveBody, settle } from './physics.js';

const angleDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const ease = t => t * t * (3 - 2 * t);

// per attack: wind-up, how long the blow lasts, when in it the blow lands (share), recovery, damage (× base), arc
// (half-angle), reach (m), shield chip (share that gets through a plain block), poise gained by a parry
export const ATK = {
  sweep:    { wind: 0.78, strike: 0.32, at: 0.5, rec: 0.75, dmg: 1.0, arc: 1.75, reach: 4.1, chip: 0.3, parry: 34 },
  back:     { wind: 0.36, strike: 0.3, at: 0.5, rec: 0.5, dmg: 0.9, arc: 1.75, reach: 4.1, chip: 0.3, parry: 30 },
  overhead: { wind: 1.05, strike: 0.26, at: 0.6, rec: 1.25, dmg: 1.6, arc: 0.5, reach: 4.6, chip: 0.7, parry: 50 },
  thrust:   { wind: 0.62, strike: 0.34, at: 0.5, rec: 0.95, dmg: 1.15, arc: 0.55, reach: 2.4, chip: 0.35, parry: 40, lunge: 5.5 },
  quake:    { wind: 0.8, strike: 0.85, at: 1, rec: 1.3, dmg: 1.25, arc: 3.2, reach: 2.4, chip: 1, parry: 0, wave: 24 },
  spin:     { wind: 0.65, strike: 2.4, at: 0, rec: 1.6, dmg: 0.6, arc: 3.2, reach: 3.7, chip: 0.4, parry: 14, every: 0.45 },
  spout:    { wind: 0.95, strike: 0.4, at: 0.5, rec: 0.7, dmg: 1.05, parry: 0, fx: true },
  call:     { wind: 1.5, strike: 0.4, at: 0.3, rec: 1.1, dmg: 0, parry: 0, fx: true },
  breath:   { wind: 0.95, strike: 2.3, at: 0, rec: 1.3, dmg: 0.3, arc: 0.42, reach: 7, chip: 0.25, parry: 0, every: 0.25 },
  charge:   { wind: 1.0, strike: 1.5, at: 0, rec: 0.9, dmg: 1.5, arc: 3.2, reach: 1.35, chip: 0.6, parry: 45, speed: 9.5 },
  rain:     { wind: 1.1, strike: 0.5, at: 0.4, rec: 1.0, dmg: 1.15, parry: 0, fx: true },
};
// marks on the floor: a warning (delay seconds), then the harm. style 0 water, 1 fire. spots: x, z, delay, radius, one after another (style 2: burning rock out of the roof)
const mark = (sk, world, style, spots, dmg) => { if (spots.length) world.events.push({ type: 'marks', sk, style, spots: spots.map(v => +v.toFixed(2)), dmg: Math.round(28 * dmg * tierK(sk).dmg) }); };
const alive = world => world.players.filter(p => !p.dead);
const servants = (sk, world) => world.others.filter(o => o.raisedBy === sk.id && !o.body?.dead).length;
const KIT = {
  knight: { pick },
  drowned: {
    pick(sk, dist, sees, world) {
      const r = Math.random(), p2 = sk.phase2;
      if (sk.cd2 <= 0 && servants(sk, world) < 1 + alive(world).length) { sk.cd2 = p2 ? 20 : 26; return 'call'; }
      if ((sk.cd3 = sk.cd3 ?? 3) <= sk.t && dist > 2.5 && r < 0.75) { sk.cd3 = sk.t + (p2 ? 5 : 7.5); return 'spout'; }
      if (dist < 4.4) { if (p2 && r < 0.3) { sk.combo = 1; return 'sweep'; } return r < 0.6 ? 'sweep' : 'overhead'; }
      if (dist < 8 && sees && r < 0.55) return 'thrust';
      if (dist < 14 && sees && (sk.cd4 ?? 0) <= sk.t) { sk.cd4 = sk.t + (p2 ? 3 : 4.5); return 'overhead'; }
      return null;
    },
    hit: { overhead(sk, world) { const x = sk.x + Math.sin(sk.yaw) * 1.5, z = sk.z + Math.cos(sk.yaw) * 1.5; world.events.push({ type: 'tide', sk, x, z, spots: (sk.phase2 ? [-0.5, 0, 0.5] : [0]).map(a => +(sk.yaw + a).toFixed(2)), dmg: Math.round(24 * tierK(sk).dmg) }); } },
    spout(sk, world) {
      const S = [];
      for (const p of alive(world)) if (Math.hypot(p.x - sk.x, p.z - sk.z) < 26) for (let i = 0; i < (sk.phase2 ? 4 : 2); i++) { const a = Math.random() * 6.28, r = i ? 1.6 + Math.random() * 2 : 0; S.push(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, 1.05 + i * 0.35, 1.7); }
      mark(sk, world, 0, S, ATK.spout.dmg);
    },
    call(sk, world) {
      const spots = [], { level } = world, want = Math.min(4, 1 + alive(world).length) - servants(sk, world);
      for (let i = 0; i < 20 && spots.length < want; i++) { const a = Math.random() * 6.28, r = 2.5 + Math.random() * 3, x = sk.x + Math.sin(a) * r, z = sk.z + Math.cos(a) * r, c = cellOf(x, z); if (isWalkable(level, c.c, c.r) && Math.abs(heightAt(level, x, z) - sk.h) < 0.6 && lineOfSight(level, sk.x, sk.z, x, z)) spots.push([x, z]); }
      if (spots.length) world.events.push({ type: 'raise', sk, spots, kind: 'zombie' });
    },
  },
  ember: {
    pick(sk, dist, sees) {
      const r = Math.random(), p2 = sk.phase2;
      if (p2 && sk.cd2 <= 0) { sk.cd2 = 11; return 'rain'; }
      if (sees && dist > 5 && dist < 15 && (sk.cd3 ?? 0) <= sk.t && r < 0.7) { sk.cd3 = sk.t + (p2 ? 6 : 8); return 'charge'; }
      if (sees && dist < 7 && (sk.cd4 ?? 4) <= sk.t && r < 0.6) { sk.cd4 = sk.t + (p2 ? 7 : 9); return 'breath'; }
      if (dist < 4.2) { if (r < (p2 ? 0.5 : 0.35)) { sk.combo = 1; return 'sweep'; } return r < 0.65 ? 'sweep' : 'overhead'; }
      return null;
    },
    hit: { overhead(sk, world) { const S = [], ways = sk.phase2 ? [-0.4, 0, 0.4] : [0]; for (const a of ways) for (let i = 0; i < 4; i++) { const d = 3.6 + i * 1.9; S.push(sk.x + Math.sin(sk.yaw + a) * d, sk.z + Math.cos(sk.yaw + a) * d, 0.3 + i * 0.22, 1.15); } mark(sk, world, 1, S, 0.8); } },
    rain(sk, world) {
      const S = []; for (const p of alive(world)) if (Math.hypot(p.x - sk.x, p.z - sk.z) < 28) for (let i = 0; i < 4; i++) { const a = Math.random() * 6.28, r = i ? 1.8 + Math.random() * 3 : 0; S.push(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, 1.3 + i * 0.4, 1.75); }
      mark(sk, world, 2, S, ATK.rain.dmg);
    },
  },
};
export const BOSS = { poise: 100, decay: 7, decayAfter: 3, broken: 3.6, vuln: 1.75, phase2: 0.55, roar: 2.2, wake: 2.4,
  hitPoise: { sword: 5, stab: 7, bow: 2, fire: 3, arrow: 1.5, axe: 7, mace: 9, spear: 6, great: 11, dagger: 2.5, fist: 1, blast: 4 } };

const tierK = sk => ({ spd: 1 + 0.08 * sk.tier + (sk.phase2 ? 0.2 : 0), wind: Math.max(0.68, 1 - 0.06 * sk.tier) * (sk.phase2 ? 0.86 : 1), rec: Math.max(0.6, 1 - 0.07 * sk.tier) * (sk.phase2 ? 0.85 : 1), dmg: 1 + 0.1 * sk.tier });

function begin(sk, act, world) {
  const a = ATK[act], T = tierK(sk);
  sk.state = 'windup'; sk.act = act; sk.t2 = sk.t2max = a.wind * T.wind; sk.struck = false;
  world.events.push({ type: 'bossWind', sk, act });
}
function strike(sk) {
  const a = ATK[sk.act];
  sk.state = sk.act === 'quake' ? 'jump' : sk.act === 'spin' || sk.act === 'breath' ? 'spin' : sk.act === 'charge' ? 'leap' : 'strike';
  sk.t2 = sk.t2max = a.strike; sk.struck = false; sk.spinHit = 0;
}
function recover(sk, k = 1) { sk.state = 'recover'; sk.t2 = sk.t2max = ATK[sk.act].rec * tierK(sk).rec * k; sk.combo = 0; }

// everyone standing inside the blade's arc and reach takes the blow (it cleaves)
function cleave(sk, world, a, reach = a.reach, arc = a.arc, mult = 1) {
  let any = false;
  for (const p of world.players) {
    if (p.dead) continue;
    const dx = p.x - sk.x, dz = p.z - sk.z, d = Math.hypot(dx, dz);
    if (d > reach + 0.35 || Math.abs(p.h - sk.h) > 1.8) continue;
    if (Math.abs(angleDiff(Math.atan2(dx, dz), sk.yaw)) > arc) continue;
    world.events.push({ type: 'hurtPlayer', dmg: Math.round(28 * a.dmg * tierK(sk).dmg * mult), from: sk, target: p, chip: a.chip, parry: a.parry, unblockable: a.chip >= 1, atk: sk.act });
    any = true;
  }
  if (!any) world.events.push({ type: 'whiff', sk });
}

function pick(sk, dist, sees) {
  const r = Math.random(), p2 = sk.phase2;
  if (p2 && sk.cd2 <= 0 && dist > 1.2 && dist < 11 && sees && (dist > 3 || r < 0.35)) { sk.cd2 = 7; return 'quake'; }
  if (dist < 4.2) {
    if (p2 && r < 0.2) return 'spin';
    if (r < (p2 ? 0.5 : 0.38)) { sk.combo = 1; return 'sweep'; }
    if (r < 0.72) return 'sweep';
    return 'overhead';
  }
  if (dist < 7.6 && sees && r < 0.6) return 'thrust';
  return null;
}

// by the sight of you, or by a noise or a blow (skeleton.js wake)
export function rouse(sk, world) { sk.state = 'rising'; sk.t2 = sk.t2max = BOSS.wake; world.events.push({ type: 'bossWake', sk }); }
export function updateBoss(sk, dt, world, target) {
  const { level } = world;
  sk.t += dt;
  sk.hitFlash = Math.max(0, sk.hitFlash - dt);
  sk.cd = Math.max(0, (sk.cd || 0) - dt); sk.cd2 = Math.max(0, (sk.cd2 || 0) - dt);
  // poise drains when it hasn't been hit for a while
  if (sk.t - (sk.lastHit ?? -9) > BOSS.decayAfter && sk.state !== 'broken') sk.poise = Math.max(0, sk.poise - BOSS.decay * dt);
  const p = target;
  const dx = p.x - sk.x, dz = p.z - sk.z, dist = Math.hypot(dx, dz);
  const sees = !p.dead && lineOfSight(level, sk.x, sk.z, p.x, p.z);
  const face = Math.atan2(dx, dz), T = tierK(sk);
  const turn = (want, k = 1) => { sk.yaw += Math.max(-sk.st.turn * dt * k, Math.min(sk.st.turn * dt * k, angleDiff(want, sk.yaw))); };
  let moving = 0;

  if (sk.state === 'dormant') {
    if (sees && dist < sk.st.wakeDist) rouse(sk, world);
  } else if (sk.state === 'rising') {
    sk.t2 -= dt; turn(face, 0.4);
    if (sk.t2 <= 0) { sk.state = 'chase'; sk.cd = 0.6; }
  } else if (sk.state === 'roar') {
    sk.t2 -= dt;
    if (sk.t2 <= 0) { sk.state = 'chase'; sk.body.vuln = 1; sk.cd = 0.3; }
  } else if (sk.state === 'broken') {
    sk.t2 -= dt;
    if (sk.t2 <= 0) { sk.state = 'recover'; sk.t2 = sk.t2max = 0.7; sk.act = 'back'; sk.poise = 0; sk.body.vuln = 1; }
  } else if (sk.state === 'stagger') {
    sk.t2 -= dt;
    if (sk.t2 <= 0) { sk.state = 'chase'; sk.cd = 0.4; }
  } else if (sk.state === 'windup') {
    sk.t2 -= dt;
    turn(face, sk.act === 'overhead' ? 0.7 : sk.act === 'thrust' ? (sk.t2 < 0.28 ? 0 : 1.4) : 0.9);      // (the point's aim is set a moment before it comes: step aside)
    if (sk.act === 'quake') { sk.leapTo = { x: p.x, z: p.z }; }
    if (sk.t2 <= 0) {
      strike(sk);
      if (sk.act === 'breath') world.events.push({ type: 'breathe', sk });
      if (sk.act === 'charge') { sk.yaw = Math.abs(angleDiff(face, sk.yaw)) < 0.6 ? face : sk.yaw; sk.hitList = new Set(); sk.stuckT = 0; world.events.push({ type: 'bossJump', sk }); }
      if (sk.act === 'quake') { const d = Math.max(0, Math.min(9, Math.hypot(sk.leapTo.x - sk.x, sk.leapTo.z - sk.z) - 1.3)); sk.leap = { x0: sk.x, z0: sk.z, dir: Math.atan2(sk.leapTo.x - sk.x, sk.leapTo.z - sk.z), d, t: 0 }; world.events.push({ type: 'bossJump', sk }); }
    }
  } else if (sk.state === 'strike') {
    const a = ATK[sk.act];
    const was = sk.t2max - sk.t2;
    sk.t2 -= dt;
    const now = sk.t2max - sk.t2;
    if (a.lunge) {
      // the thrust carries it forward
      const sp = a.lunge / sk.t2max;
      const blocked = world.players.some(q => !q.dead && Math.hypot(q.x - sk.x, q.z - sk.z) < 1.25);
      if (!blocked) moveBody(level, sk, Math.sin(sk.yaw) * sp * dt, Math.cos(sk.yaw) * sp * dt, world.others.filter(o => !o.boss && o.body));
      // it hits whoever is in front of the point as it passes
      if (!sk.struck && now > sk.t2max * 0.25) {
        for (const q of world.players) {
          if (q.dead || (sk.hitList ||= new Set()).has(q)) continue;
          const qx = q.x - sk.x, qz = q.z - sk.z, d = Math.hypot(qx, qz);
          if (d < a.reach + 0.6 && Math.abs(angleDiff(Math.atan2(qx, qz), sk.yaw)) < a.arc && Math.abs(q.h - sk.h) < 1.8) {
            sk.hitList.add(q);
            world.events.push({ type: 'hurtPlayer', dmg: Math.round(28 * a.dmg * T.dmg), from: sk, target: q, chip: a.chip, parry: a.parry, atk: 'thrust' });
          }
        }
      }
      if (sk.t2 <= 0) { if (!sk.hitList?.size) world.events.push({ type: 'whiff', sk }); sk.hitList = null; }
    } else if (!sk.struck && was < sk.t2max * a.at && now >= sk.t2max * a.at) {
      sk.struck = true;
      if (a.fx) KIT[sk.kind][sk.act]?.(sk, world); else cleave(sk, world, a, a.reach, sk.act === 'thrust' && sk.kind !== 'knight' ? 0.42 : a.arc, sk.kind === 'drowned' && sk.act === 'overhead' ? 0.6 : 1);     // (his wave does the rest)
      KIT[sk.kind].hit?.[sk.act]?.(sk, world);
      if (sk.act === 'overhead') world.events.push({ type: 'bossSlam', sk, x: sk.x + Math.sin(sk.yaw) * 3.6, z: sk.z + Math.cos(sk.yaw) * 3.6 });
    }
    if (sk.t2 <= 0) {
      // the combo: sweep, backhand, overhead
      if (sk.combo === 1) { sk.combo = 2; begin(sk, 'back', world); sk.combo = 2; }
      else if (sk.combo === 2) { begin(sk, 'overhead', world); sk.t2 = sk.t2max = ATK.overhead.wind * 0.55 * T.wind; sk.combo = 3; }
      else recover(sk);
    }
  } else if (sk.state === 'jump') {
    // the leap: up and over, landing where you stood
    const L = sk.leap, a = ATK.quake;
    sk.t2 -= dt; L.t += dt;
    const k = Math.min(1, L.t / a.strike);
    const want = L.d * k, have = Math.hypot(sk.x - L.x0, sk.z - L.z0);
    if (want > have) moveBody(level, sk, Math.sin(L.dir) * (want - have), Math.cos(L.dir) * (want - have), []);
    sk.hop = Math.sin(k * Math.PI) * 1.5;
    if (k >= 1) {
      sk.hop = 0;
      cleave(sk, world, a, a.reach, Math.PI);
      world.events.push({ type: 'quake', sk, x: sk.x, z: sk.z, dmg: Math.round(a.wave * T.dmg) });
      recover(sk);
    }
  } else if (sk.state === 'leap') {
    // the charge: straight on, bending a little after you; over whoever is in the way, and into the wall if you led it there
    const a = ATK.charge; sk.t2 -= dt; turn(face, dist > 4 ? 0.09 : 0);
    const x0 = sk.x, z0 = sk.z, s = a.speed * dt; moveBody(level, sk, Math.sin(sk.yaw) * s, Math.cos(sk.yaw) * s, []); moving = 1;
    for (const q of world.players) {
      if (q.dead || sk.hitList.has(q) || Math.hypot(q.x - sk.x, q.z - sk.z) > a.reach || Math.abs(q.h - sk.h) > 1.6) continue;
      sk.hitList.add(q); world.events.push({ type: 'hurtPlayer', dmg: Math.round(28 * a.dmg * T.dmg), from: sk, target: q, chip: a.chip, parry: a.parry, atk: 'charge' });
    }
    if (sk.state === 'leap') {
      const went = Math.hypot(sk.x - x0, sk.z - z0); sk.stuckT = went < s * 0.45 ? sk.stuckT + dt : 0;
      if (sk.stuckT > 0.07) { world.events.push({ type: 'bossSlam', sk, x: sk.x + Math.sin(sk.yaw), z: sk.z + Math.cos(sk.yaw) }); sk.hitList = null; addPoise(sk, BOSS.poise, world); }
      else if (sk.t2 <= 0) { sk.hitList = null; recover(sk); }
    }
  } else if (sk.state === 'spin' && sk.act === 'breath') {
    const a = ATK.breath; sk.t2 -= dt; turn(face, 0.15);
    if ((sk.spinHit -= dt) <= 0) {
      sk.spinHit = a.every;
      for (const q of world.players) { const d = Math.hypot(q.x - sk.x, q.z - sk.z); if (!q.dead && d < a.reach && Math.abs(angleDiff(Math.atan2(q.x - sk.x, q.z - sk.z), sk.yaw)) < a.arc + 0.35 / Math.max(0.6, d) && Math.abs(q.h - sk.h) < 1.8 && lineOfSight(level, sk.x, sk.z, q.x, q.z)) world.events.push({ type: 'hurtPlayer', dmg: Math.round(28 * a.dmg * T.dmg), from: sk, target: q, chip: a.chip, parry: 0, missile: true, atk: 'breath' }); }
    }
    if (sk.t2 <= 0) recover(sk);
  } else if (sk.state === 'spin') {
    const a = ATK.spin;
    sk.t2 -= dt;
    sk.yaw += dt * 13;
    const dir = face;
    if (dist > 1.4) moveBody(level, sk, Math.sin(dir) * 2.4 * T.spd * dt, Math.cos(dir) * 2.4 * T.spd * dt, world.others.filter(o => !o.boss && o.body));
    if ((sk.spinHit -= dt) <= 0) {
      sk.spinHit = a.every;
      for (const q of world.players) {
        if (q.dead) continue;
        if (Math.hypot(q.x - sk.x, q.z - sk.z) < a.reach && Math.abs(q.h - sk.h) < 1.8) world.events.push({ type: 'hurtPlayer', dmg: Math.round(28 * a.dmg * T.dmg), from: sk, target: q, chip: a.chip, parry: a.parry, atk: 'spin' });
      }
      world.events.push({ type: 'whiff', sk });
    }
    if (sk.t2 <= 0) { sk.yaw = face; recover(sk); }
  } else if (sk.state === 'recover') {
    sk.t2 -= dt;
    if (sk.act !== 'overhead' || sk.t2 < sk.t2max * 0.4) turn(face, 0.5);
    if (sk.t2 <= 0) { sk.state = 'chase'; sk.cd = 0.25 + Math.random() * 0.5; }
  } else {
    // chase: close in (circling a little at middle range), then choose a blow
    sk.state = 'chase';
    let want = face;
    if (!(sees && dist < 9)) {
      const flow = world.flowFor(p);
      const next = wayOn(level, flow, sk.x, sk.z); if (next) want = Math.atan2(next.x - sk.x, next.z - sk.z);
    } else if (dist > 4.5 && dist < 7.5 && sk.cd > 0) want = face + 0.6 * Math.sin(sk.t * 0.7);
    turn(want);
    if (dist > 3.2 || !sees) {
      const sp = sk.st.walk * T.spd * (dist > 9 ? 1.25 : 1);
      moving = moveBody(level, sk, Math.sin(sk.yaw) * sp * dt, Math.cos(sk.yaw) * sp * dt, world.others.filter(o => !o.boss && o.body)) ? 1 : 0.5;
    }
    if (sk.cd <= 0 && !p.dead && Math.abs(angleDiff(face, sk.yaw)) < 0.5) {
      const act = KIT[sk.kind].pick(sk, dist, sees, world);
      if (act) begin(sk, act, world);
    }
  }
  // the second phase: at 55% it roars and its blade catches fire
  if (!sk.phase2 && sk.body.hp < sk.body.max.body * BOSS.phase2 && sk.state !== 'broken' && sk.state !== 'jump' && sk.state !== 'leap') {
    sk.phase2 = true; sk.state = 'roar'; sk.t2 = sk.t2max = BOSS.roar; sk.body.vuln = 0.25; sk.combo = 0; sk.hop = 0;
    world.events.push({ type: 'bossRoar', sk });
  }
  settle(level, sk, dt);
  sk.root.position.set(sk.x, sk.h + (sk.hop || 0), sk.z);
  sk.root.rotation.y = sk.yaw;
  animateBoss(sk, dt, moving, level);
}

// a hit landed (host): poise builds; a full bar breaks its guard
export function bossHit(sk, res, w, dir, world) {
  sk.lastHit = sk.t;
  if (sk.state === 'broken' || sk.state === 'roar' || sk.state === 'dormant' || sk.state === 'rising') return;
  addPoise(sk, (BOSS.hitPoise[w] ?? 3) * (res.zone === 'head' ? 1.5 : 1), world);
}
// a parried blow (host): a big chunk of poise, and the knight reels, which ends a combo
export function bossParried(sk, amount, world) {
  sk.lastHit = sk.t;
  if (sk.state === 'broken' || sk.state === 'roar') return;
  if (addPoise(sk, amount || 30, world)) return;
  if (sk.state === 'strike' || sk.state === 'windup' || sk.state === 'leap') { sk.state = 'stagger'; sk.t2 = sk.t2max = 0.75; sk.combo = 0; sk.hitList = null; }
}
function addPoise(sk, n, world) {
  sk.poise = Math.min(BOSS.poise, sk.poise + n);
  if (sk.poise < BOSS.poise) return false;
  sk.state = 'broken'; sk.t2 = sk.t2max = BOSS.broken; sk.body.vuln = BOSS.vuln; sk.combo = 0; sk.hop = 0; sk.hitList = null;
  world?.events.push({ type: 'bossBroken', sk });
  return true;
}
export function bossDying(sk) {
  sk.bladeMesh?.material && (sk.bladeMesh.material.emissiveColor = new Color3(0, 0, 0));
}

// ------------------------------------------------------------------ the knight's poses
// (of all three great foes: a pose for each moment of each blow, laid over the body by fleshPose)
export function animateBoss(sk, dt, moving, level) {
  const N = sk.nodes, t = sk.t;
  if (sk.body.dead) return;
  sk.phase += dt * moving * 5.2;
  const p = sk.phase, sw = Math.sin(p) * moving;
  const k = sk.t2max ? Math.min(1, Math.max(0, 1 - sk.t2 / sk.t2max)) : 0;       // progress through the current state
  let hipsY = 0.95 - Math.abs(Math.sin(p)) * 0.035 * moving, spineX = 0.08, spineY = 0, spineZ = 0, headX = 0.05, headZ = 0;
  let shL = [0.15 - sw * 0.4, 0, -0.18], shR = [0.55, 0, 0.32], elL = -0.3, elR = -0.85;
  let hipL = sw * 0.5, hipR = -sw * 0.5, knL = Math.max(0, -Math.cos(p)) * 0.7 * moving, knR = Math.max(0, Math.cos(p)) * 0.7 * moving;
  let blade = 0;          // extra twist of the blade in the fist
  const st = sk.state, act = sk.act;
  const kneel = (a) => { hipsY = 0.95 - 0.42 * a; hipL = -1.35 * a; knL = 1.45 * a; hipR = 0.25 * a; knR = 1.9 * a; spineX = 0.08 + 0.3 * a; headX = 0.05 + 0.45 * a; shR = [0.9 * a + 0.55 * (1 - a), 0, 0.1]; elR = -0.85 * (1 - a) - 0.1 * a; shL = [0.95 * a, 0, -0.05]; elL = -0.6 * a; blade = 0.0; };
  if (st === 'dormant') { kneel(1); headX = 0.6; blade = -1.4; }
  else if (st === 'rising') { kneel(1 - ease(k)); if (k > 0.55) { const r = ease((k - 0.55) / 0.45); shR = [0.55 + 2.4 * r, 0, 0.3]; elR = -0.85 + 0.6 * r; headX = 0.05 - 0.35 * r; } }
  else if (st === 'roar') { const r = Math.sin(Math.min(1, k * 1.4) * Math.PI / 2); shR = [0.55 + 2.5 * r, 0, 0.45]; elR = -0.3; shL = [0.4 + 1.2 * r, 0, -0.9 * r]; elL = -0.2; spineX = 0.08 - 0.35 * r; headX = -0.55 * r; hipsY = 0.95 - 0.08 * r; }
  else if (st === 'broken') { kneel(Math.min(1, k * 5)); headX = 0.75 + Math.sin(t * 3) * 0.05; spineX += Math.sin(t * 2.6) * 0.04; shR = [0.35, 0, 0.35]; elR = -0.2; blade = -1.2; }
  else if (st === 'stagger') { spineX = -0.35; headX = -0.35; shR = [1.4, 0, 0.9]; elR = -0.4; shL = [-0.4, 0, -0.7]; hipsY = 0.9; knL = knR = 0.3; }
  else if (act === 'sweep' || act === 'back') {
    // drawn back to one side, then across in a flat arc; the backhand goes the other way
    const dirn = act === 'back' ? -1 : 1;
    shR = [1.45, 0, 0.25]; elR = -0.25; blade = -0.3;
    if (st === 'windup') { spineY = 1.0 * dirn * ease(k); spineZ = -0.12 * dirn * k; hipsY = 0.95 - 0.08 * k; knL = knR = 0.25 * k; shR = [1.3, 0, 0.55 + 0.3 * k * dirn]; }
    else if (st === 'strike') { const s = ease(Math.min(1, k * 1.25)); spineY = (1.0 - 2.0 * s) * dirn; spineZ = 0.12 * dirn * (s - 0.5); hipsY = 0.88; knL = knR = 0.3; spineX = 0.18; }
    else if (st === 'recover') { spineY = -1.0 * dirn * (1 - ease(k)); hipsY = 0.88 + 0.07 * k; spineX = 0.18 - 0.1 * k; }
  } else if (act === 'overhead') {
    // both hands lift the blade high behind the head, then bring it down to the floor; it stays there a moment
    if (st === 'windup') { const r = ease(k); shR = [0.55 + 2.55 * r, 0, 0.18]; elR = -0.85 - 0.6 * r; shL = [0.15 + 2.7 * r, 0, 0.35 * r]; elL = -0.3 - 0.9 * r; spineX = 0.08 - 0.3 * r; headX = -0.25 * r; hipsY = 0.95 - 0.05 * r; }
    else if (st === 'strike') { const s = ease(Math.min(1, k * 1.4)); shR = [3.1 - 2.2 * s, 0, 0.18 - 0.1 * s]; elR = -1.45 + 1.35 * s; shL = [2.85 - 2.0 * s, 0, 0.35]; elL = -1.2 + 1.0 * s; spineX = -0.22 + 0.75 * s; hipsY = 0.95 - 0.2 * s; knL = knR = 0.5 * s; hipL = hipR = -0.35 * s; }
    else if (st === 'recover') { const r = k < 0.6 ? 0 : ease((k - 0.6) / 0.4); shR = [0.9 - 0.35 * r, 0, 0.08 + 0.24 * r]; elR = -0.1 - 0.75 * r; shL = [0.85 - 0.7 * r, 0, 0.35 - 0.5 * r]; elL = -0.2; spineX = 0.53 - 0.45 * r; hipsY = 0.75 + 0.2 * r; knL = knR = 0.5 * (1 - r); hipL = hipR = -0.35 * (1 - r); blade = 0.1; }
  } else if (act === 'thrust') {
    if (st === 'windup') { const r = ease(k); shR = [0.55 + 0.5 * r, 0, 0.32]; elR = -0.85 - 1.0 * r; spineY = 0.55 * r; hipsY = 0.95 - 0.15 * r; knL = 0.5 * r; knR = 0.3 * r; hipL = -0.5 * r; hipR = 0.3 * r; shL = [0.6 * r, 0, -0.5]; blade = -0.2 * r; }
    else if (st === 'strike') { const s = ease(Math.min(1, k * 2)); shR = [1.05 + 0.5 * s, 0, 0.32 - 0.25 * s]; elR = -1.85 + 1.8 * s; spineY = 0.55 - 0.8 * s; spineX = 0.08 + 0.3 * s; hipsY = 0.8; hipL = -0.9; knL = 0.8; hipR = 0.5; knR = 0.2; shL = [-0.3, 0, -0.6]; }
    else if (st === 'recover') { const r = ease(k); shR = [1.55 - r, 0, 0.07 + 0.25 * r]; elR = -0.05 - 0.8 * r; spineY = -0.25 * (1 - r); spineX = 0.38 - 0.3 * r; hipsY = 0.8 + 0.15 * r; }
  } else if (act === 'quake') {
    if (st === 'windup') { const r = ease(k); hipsY = 0.95 - 0.3 * r; knL = knR = 1.0 * r; hipL = hipR = -0.7 * r; spineX = 0.08 + 0.35 * r; shR = [0.55 + 2.4 * r, 0, 0.2]; elR = -0.85 - 0.5 * r; shL = [2.5 * r, 0, 0.3]; elL = -1.0 * r; }
    else if (st === 'jump') { shR = [3.0, 0, 0.2]; elR = -1.4; shL = [2.8, 0, 0.3]; elL = -1.1; hipL = -1.0; knL = 1.5; hipR = -0.4; knR = 1.0; spineX = -0.15; }
    else if (st === 'recover') { const r = k < 0.4 ? 0 : ease((k - 0.4) / 0.6); shR = [0.8 - 0.25 * r, 0, 0.1 + 0.2 * r]; elR = -0.1 - 0.7 * r; shL = [0.8 - 0.6 * r, 0, 0.3]; spineX = 0.6 - 0.5 * r; hipsY = 0.62 + 0.33 * r; knL = knR = 1.1 * (1 - r); hipL = hipR = -0.8 * (1 - r); }
  } else if (act === 'spin') {
    if (st === 'windup') { const r = ease(k); shR = [1.4, 0, 0.6 + 0.6 * r]; elR = -0.2; spineY = 0.9 * r; shL = [1.3 * r, 0, -1.0 * r]; hipsY = 0.9; }
    else if (st === 'spin') { shR = [1.5, 0, 1.0]; elR = -0.1; shL = [1.4, 0, -1.1]; elL = -0.1; spineY = -0.3; hipsY = 0.88; knL = knR = 0.3; blade = -0.5; }
    else if (st === 'recover') { const r = ease(k); spineX = 0.4 * (1 - r) + 0.08; headX = 0.4 * (1 - r) + Math.sin(t * 5) * 0.1 * (1 - r); shR = [0.6, 0, 0.4]; elR = -0.3; hipsY = 0.85 + 0.1 * r; }
  }
  // what only some of them do; and where they walk they move by recordings
  {
    let legs = st === 'chase' ? 0 : 1, arms = legs, jaw = 0.06 + 0.04 * Math.sin(t * 1.7);
    if (act === 'spout' || act === 'call' || act === 'rain') {
      const up = st === 'windup' ? ease(Math.min(1, k * 1.5)) : st === 'strike' ? 1 - ease(k) : 0, thump = st === 'strike' ? ease(Math.min(1, k * 1.6)) : st === 'recover' ? 1 - ease(k) : 0;
      if (st === 'windup' || st === 'strike' || st === 'recover') {
        if (act === 'spout') { shR = [0.55 + 0.75 * up - 0.2 * thump, 0, 0.3]; elR = -0.85 - 0.35 * up - 0.2 * thump; shL = [0.3 + 0.9 * up, 0, -0.3 - 0.3 * up]; elL = -0.6; spineX = 0.08 - 0.22 * up + 0.3 * thump; headX = -0.25 * up + 0.2 * thump; hipsY = 0.95 - 0.14 * thump; knL = knR = 0.5 * thump; hipL = hipR = -0.3 * thump; }
        else { const both = act === 'rain' ? 1 : 0; shL = [0.3 + 2.3 * up, 0, -0.5 * up - 0.1]; elL = -0.4; shR = both ? [0.55 + 2.0 * up, 0, 0.45] : [0.55, 0, 0.35]; elR = both ? -0.5 : -0.9; spineX = 0.08 - 0.32 * up + 0.25 * thump; headX = -0.5 * up + 0.2 * thump; jaw = 0.5 * up; }
      }
    } else if (act === 'breath') {
      if (st === 'windup') { const r = ease(k); spineX = 0.08 - 0.42 * r; headX = -0.55 * r; shL = [-0.5 * r, 0, -0.7 * r]; shR = [0.2, 0, 0.5 + 0.4 * r]; elL = -0.8 * r; hipsY = 0.95 - 0.06 * r; knL = knR = 0.25 * r; hipL = hipR = -0.15 * r; jaw = 0.25 * r; }
      else if (st === 'spin') { spineX = 0.42; headX = -0.12 + Math.sin(t * 17) * 0.03; spineY = Math.sin(t * 2.6) * 0.16; shL = [-0.6, 0, -0.8]; elL = -0.7; shR = [-0.1, 0, 0.9]; elR = -0.6; hipsY = 0.84; hipL = -0.75; knL = 0.85; hipR = 0.35; knR = 0.35; jaw = 0.75; }
    } else if (act === 'charge') {
      if (st === 'windup') { const r = ease(Math.min(1, k * 1.6)); spineX = 0.08 + 0.75 * r; headX = 0.45 * r; hipsY = 0.95 - 0.2 * r; hipL = -1.05 * r; knL = 1.1 * r; hipR = 0.25 * r + Math.max(0, Math.sin(t * 9)) * 0.35 * r; knR = 0.6 * r; shL = [-0.5 * r, 0, -0.5]; shR = [-0.3 * r, 0, 0.6]; elR = -0.5; jaw = 0.3; }
      else if (st === 'leap') { spineX = 0.85; headX = 0.4; shL = [-0.7, 0, -0.5]; elL = -0.8; shR = [-0.5, 0, 0.6]; elR = -0.6; legs = 0; jaw = 0.4; }
    }
    if (st === 'roar') jaw = 0.8; else if (st === 'windup' || st === 'strike') jaw = Math.max(jaw, 0.35); else if (st === 'broken') jaw = 0.45;
    fleshPose(sk, dt, moving, { hipsY, spineX, spineY, spineZ, headX, shL, elL, shR, elR, hipL, knL, hipR, knR, blade, legs, arms, jaw }, level);
  }
}

// how the weapon is held (0 upright, π/2 level before him): the sword at the ready, the trident upright like a staff, the hammer
// over the shoulder, until there is a use for it
function tilt(sk) {
  const st = sk.state, act = sk.act, rest = sk.kind === 'drowned' ? 0.1 : sk.kind === 'ember' ? -0.55 : 0.6, k = sk.t2max ? Math.min(1, Math.max(0, 1 - sk.t2 / sk.t2max)) : 0;
  if (sk.kind === 'knight' && (st === 'dormant' || (st === 'rising' && k < 0.4))) return 2.15;      // (he sleeps kneeling over his sword)
  if (st === 'broken') return 1.75; if (st === 'stagger') return 0.9; if (st === 'leap') return -1.5;
  if (st === 'spin') return act === 'breath' ? 2.1 : 1.57;
  if (st === 'roar') return 0.1; if (st === 'jump') return -0.35;
  if (st !== 'windup' && st !== 'strike' && st !== 'recover') return rest;
  if (act === 'charge') return st === 'windup' ? -1.5 : rest;
  if (act === 'breath') return st === 'windup' ? 2.1 : rest;
  if (st === 'recover' && k > 0.55) return rest;
  if (act === 'sweep' || act === 'back' || act === 'combo') return 1.62;
  if (act === 'thrust' || act === 'spin') return 1.57;
  if (act === 'overhead' || act === 'quake') return st === 'windup' ? -0.35 : 2.0;
  return rest;
}
// a pose worked out above, laid over recorded walking (legs, arms: how much of the pose they take) and followed softly
const mix = new Sampler(), Qe = (x, y, z) => Quaternion.FromEulerAngles(x, y, z);
function fleshPose(sk, dt, moving, P, level) {
  const N = sk.nodes, sc = sk.root.scaling.y || 1, F = sk.fp ||= { x: sk.x, z: sk.z, v: 0, ph: 0, legs: 1, arms: 1, first: true };
  const d = Math.hypot(sk.x - F.x, sk.z - F.z), v = d > 2 || dt <= 0 ? 0 : d / dt / sc; F.x = sk.x; F.z = sk.z; F.v += (Math.min(v, 7) - F.v) * Math.min(1, dt * 9);
  F.legs += (P.legs - F.legs) * Math.min(1, dt * 9); F.arms += (P.arms - F.arms) * Math.min(1, dt * 9);
  const g = gait(F.v), t = sk.t; F.ph += dt * g.rate; mix.begin(); mix.add('idle', t / CLIPS.idle.t * 0.7, g.w.idle); for (const k of ['walk', 'jog', 'sprint']) mix.add(k, F.ph + CLIPS[k].off, g.w[k]); mix.end();
  const Q = mix.q, st = sk.state, k = F.first ? 1 : 1 - Math.exp(-dt * (st === 'strike' || st === 'spin' ? 34 : 13)); F.first = false;
  const breath = Math.sin(t * 1.4) * 0.02, over = {
    torso: [Qe(P.spineX * 0.5, P.spineY * 0.45, P.spineZ * 0.5), F.arms], chest: [Qe(P.spineX * 0.5 + breath, P.spineY * 0.55, P.spineZ * 0.5), F.arms], neck: [Qe(P.headX * 0.4, -P.spineY * 0.25, 0), F.arms], head: [Qe(P.headX * 0.6, -P.spineY * 0.25, 0), F.arms],
    clavL: [Qe(0, 0, 0), F.arms], clavR: [Qe(0, 0, 0), 1], armL: [Qe(-P.shL[0], P.shL[1], P.shL[2]), F.arms], foreL: [rotX(P.elL), F.arms], armR: [Qe(-P.shR[0], P.shR[1], P.shR[2]), Math.max(F.arms, 0.85)], foreR: [rotX(P.elR), Math.max(F.arms, 0.85)],
    hips: [Qe(0, 0, 0), F.legs], hipL: [Qe(P.hipL, 0, -0.1), F.legs], kneeL: [rotX(P.knL), F.legs], ankleL: [Qe(-P.hipL - P.knL, 0, 0.1), F.legs], toeL: [Qe(0, 0, 0), F.legs], hipR: [Qe(P.hipR, 0, 0.1), F.legs], kneeR: [rotX(P.knR), F.legs], ankleR: [Qe(-P.hipR - P.knR, 0, -0.1), F.legs], toeR: [Qe(0, 0, 0), F.legs] };
  for (const b in over) Quaternion.SlerpToRef(Q[B[b]], over[b][0], over[b][1], Q[B[b]]);
  for (const b of BONES) { const n = N[NODE[b]]; if (!n || n.metadata?.loose) continue; const q = n.rotationQuaternion; if (k === 1) q.copyFrom(Q[B[b]]); else Quaternion.SlerpToRef(q, Q[B[b]], k, q); }
  // (the hips are as high as the straighter leg holds them, so that no pose sinks the feet into the floor; in a leap the pose decides)
  const legUp = (h, n) => 0.095 + 0.43 * Math.cos(h) + 0.405 * Math.cos(h + n), stand = st === 'jump' ? P.hipsY - 0.03 : Math.max(legUp(P.hipL, P.knL), legUp(P.hipR, P.knR));
  const y = (0.905 + mix.p.y) * (1 - F.legs) + stand * F.legs, hp = N.hips.position; hp.y += (y - hp.y) * k; hp.x += (mix.p.x * (1 - F.legs) - hp.x) * k; hp.z += (mix.p.z * (1 - F.legs) - hp.z) * k;
  if (N.jaw?.rotationQuaternion && !N.jaw.metadata?.loose) Quaternion.SlerpToRef(N.jaw.rotationQuaternion, rotX(P.jaw), k, N.jaw.rotationQuaternion);
  // the weapon keeps its own tilt whatever the arm does (0 upright, π/2 level before him), and swings from one to the next
  if (sk.blade) { const a = tilt(sk); F.tilt = F.tilt == null ? a : F.tilt + (a - F.tilt) * (st === 'strike' ? 1 - Math.exp(-dt * 26) : 1 - Math.exp(-dt * 9)); sk.blade.rotation.set(F.tilt + P.shR[0] * Math.max(F.arms, 0.85) - P.elR * Math.max(F.arms, 0.85) - P.spineX * F.arms, 0, 0); }
  if (N.capeA) cape(sk, dt, F, P);
  for (const e of sk.eyes) e.scaling.setAll((st === 'windup' ? 1.5 : 1) * (1 + Math.sin(t * 5) * 0.08));
  // the fire in him: low while he rests, blazing when enraged or drawing breath (the weapon's head glows with it)
  const heat = st === 'dormant' ? 0.25 : (sk.phase2 ? 1.5 : 0.8) + 0.2 * Math.sin(t * 3) + (st === 'windup' ? 0.6 : st === 'roar' ? 0.9 : st === 'broken' ? -0.5 : 0);
  if (sk.kind === 'ember' && sk.body3?.material.emissiveTexture) sk.body3.material.emissiveTexture.level = Math.max(0.1, heat);
  if (sk.kind === 'knight') {
    // the blade takes fire in the second phase; in either it brightens as a blow is drawn back, whitest just before it falls: the moment to hop
    const w = sk.t2max ? Math.min(1, Math.max(0, 1 - sk.t2 / sk.t2max)) : 0, h = (sk.phase2 ? 0.4 + 0.15 * Math.sin(t * 9) : 0) + (st === 'windup' ? 0.15 + 0.75 * w ** 3 : st === 'strike' || st === 'spin' || st === 'jump' ? 0.35 : 0);
    sk.bladeMesh.material.emissiveColor.set(h, 0.6 * h, 0.18 * h);
  } else if (sk.bladeMesh) { const h = sk.kind === 'ember' ? heat : (sk.phase2 ? 0.55 + 0.25 * Math.sin(t * 6) : 0) + (st === 'windup' ? 0.35 : 0), c = sk.kind === 'ember' ? [0.75, 0.26, 0.05] : [0.1, 0.65, 0.75]; sk.bladeMesh.material.emissiveColor.set(c[0] * h, c[1] * h, c[2] * h); }
}
// the knight's cape: two joints that hang straight down when he bends, trail behind when he moves, and swing out when he turns
function cape(sk, dt, F, P) {
  const N = sk.nodes, st = sk.state, t = sk.t, C = F.cape ||= { a: 0.05, b: 0, z: 0, yaw: sk.yaw }, e = Math.min(1, dt * 5);
  let turn = sk.yaw - C.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); C.yaw = sk.yaw; const spin = dt > 0 ? Math.max(-1, Math.min(1, turn / dt * 0.12)) : 0;
  const v = Math.min(3, F.v), air = st === 'jump' ? 0.55 : 0, bend = P.spineX * F.arms, blow = Math.sin(t * 1.3) * 0.02 + Math.sin(t * 6.1) * 0.02 * v;
  C.a += (0.03 + v * 0.055 + air + Math.abs(spin) * 0.3 + blow - C.a) * e; C.b += (v * 0.07 + air - bend * 0.85 + Math.abs(spin) * 0.35 + blow * 1.6 - C.b) * e; C.z += (-spin * 0.35 - C.z) * e;
  N.capeA.rotation.set(C.a, 0, C.z * 0.5); N.capeB.rotation.set(C.b, 0, C.z);
}
