// node tests/zones-test.js
import assert from 'node:assert/strict';
import { newBody, applyHit, abilities, ZONES } from '../js/zones.js';
import { parseMap, flowField, isWalkable, heightAt, LOW, CELL, cellCenter, waterDepth } from '../js/map.js';
import { moveBody, settle, blocked } from '../js/physics.js';

let n = 0;
const SWORD = 34;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const BOLT = 25;

test('one crossbow headshot kills', () => {
  const b = newBody();
  const r = applyHit(b, 'head', BOLT);
  assert.equal(r.dmg, 62.5);
  assert.equal(r.killed, true);
  assert.equal(r.cause, 'head');
});

test('torso takes four bolts', () => {
  const b = newBody();
  for (let i = 0; i < 3; i++) assert.equal(applyHit(b, 'torso', BOLT).killed, false);
  assert.equal(applyHit(b, 'torso', BOLT).killed, true);
});

test('two leg hits sever the leg and make it crawl', () => {
  const b = newBody();
  assert.equal(applyHit(b, 'legL', BOLT).severed, false);
  const r = applyHit(b, 'legL', BOLT);
  assert.equal(r.severed, true);
  assert.equal(r.killed, false);
  const a = abilities(b);
  assert.equal(a.crawling, true);
  assert.ok(a.speed < 0.5);
});

test('a severed part cannot be hit again', () => {
  const b = newBody();
  applyHit(b, 'armR', BOLT); applyHit(b, 'armR', BOLT);
  assert.equal(applyHit(b, 'armR', BOLT), null);
});

test('no arms means a weak bite', () => {
  const b = newBody();
  for (const z of ['armL', 'armL', 'armR', 'armR']) applyHit(b, z, BOLT);
  const a = abilities(b);
  assert.equal(a.bites, true);
  assert.ok(a.damage < 10);
  assert.equal(b.dead, false);
});

test('limb damage also drains the body', () => {
  const b = newBody();
  // 4 limbs x 2 hits x 15 = 120 > 100: it dies before losing the last leg
  let killed = false;
  for (const z of ['armL', 'armL', 'armR', 'armR', 'legL', 'legL', 'legR', 'legR']) {
    const r = applyHit(b, z, BOLT);
    if (r && r.killed) { killed = true; assert.equal(r.cause, 'body'); break; }
  }
  assert.equal(killed, true);
});

test('every zone has a label and multiplier', () => {
  for (const z of Object.values(ZONES)) { assert.ok(z.label); assert.ok(z.mult > 0); }
});

const level = parseMap();

test('map parses with start, torches and skeletons', () => {
  assert.ok(level.start);
  assert.ok(level.torches.length >= 6);
  assert.ok(level.skeletons.length >= 4);
});

test('every floor cell is reachable from the start and back (flow field)', () => {
  const toStart = flowField(level, level.start.c, level.start.r);
  for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) {
    if (isWalkable(level, c, r)) assert.ok(toStart[r][c] < Infinity, `cell ${c},${r} cannot walk back to the start`);
  }
});

test('ramp goes from 0 down to the crypt floor', () => {
  const top = cellCenter(11, 12), bot = cellCenter(11, 14);
  assert.ok(Math.abs(heightAt(level, top.x, 12 * CELL + 0.01)) < 0.05);
  assert.ok(Math.abs(heightAt(level, bot.x, 15 * CELL - 0.01) - LOW) < 0.05);
});

test('walking into a wall slides instead of passing through', () => {
  const s = cellCenter(level.start.c, level.start.r);
  const b = { x: s.x, z: s.z, h: 0, r: 0.35 };
  moveBody(level, b, -10, 0);
  assert.ok(b.x > CELL + 0.3 - 0.01, 'stopped by the west wall');
});

test('a body walks down the ramp and cannot climb the crypt ledge', () => {
  const b = { x: cellCenter(11, 11).x, z: cellCenter(11, 11).z, h: 0, r: 0.35 };
  for (let i = 0; i < 300; i++) { moveBody(level, b, 0, 0.05); settle(level, b, 1 / 60); }
  assert.ok(b.h < LOW + 0.05, 'reached the crypt floor, h=' + b.h);
  // from the crypt, try to walk north onto the ledge at column 5 (upper floor at row 14)
  const c = { x: cellCenter(5, 15).x, z: cellCenter(5, 15).z, h: LOW, r: 0.35 };
  for (let i = 0; i < 200; i++) moveBody(level, c, 0, -0.05);
  assert.ok(c.z > 15 * CELL - 0.01, 'blocked by the ledge');
});

test('a zombie survives a crossbow headshot but not a sword blow to the head', () => {
  const b = newBody('zombie');
  const r = applyHit(b, 'head', BOLT);
  assert.equal(r.killed, false);
  const z = newBody('zombie');
  const s = applyHit(z, 'head', SWORD);
  assert.equal(s.killed, true);
  assert.equal(s.cause, 'head');
});

test('a zombie hits harder than a skeleton and keeps its own max health', () => {
  const z = newBody('zombie'), k = newBody();
  assert.ok(abilities(z).damage > abilities(k).damage);
  assert.equal(z.max.body, 180); assert.equal(k.max.body, 100);
  assert.equal(z.max.head, 70);
});

test('every zombie and skeleton spawn on the map is reachable from the start', () => {
  const level = parseMap();
  const kinds = level.skeletons.map(s => s.kind);
  assert.ok(kinds.filter(k => k === 'zombie').length >= 4);
  const flow = flowField(level, level.start.c, level.start.r);
  for (const s of level.skeletons) assert.ok(flow[s.r][s.c] < Infinity, `spawn ${s.c},${s.r} unreachable`);
});

test('a goblin dies to any blow to the head; a brute takes two sword blows to the head', () => {
  assert.equal(applyHit(newBody('goblin'), 'head', BOLT).killed, true);
  const b = newBody('brute');
  assert.equal(applyHit(b, 'head', SWORD).killed, false);
  assert.equal(applyHit(b, 'head', SWORD).killed, true);
});

test('brutes hit hardest and reach furthest; goblins hit lightly', () => {
  const g = abilities(newBody('goblin')), k = abilities(newBody()), b = abilities(newBody('brute'));
  assert.ok(g.damage < k.damage && b.damage > 25);
  assert.ok(b.reach > k.reach && g.reach < k.reach);
});

test('the map has goblins and brutes in both halves, and in the depths', () => {
  const level = parseMap(), n = k => level.skeletons.filter(s => s.kind === k).length;
  assert.ok(n('goblin') >= 4); assert.equal(n('brute'), 3);
  assert.ok(level.skeletons.filter(s => s.r >= 23).length >= 6, 'the flooded cavern and the ledge are guarded');
});

test('the depths: a ramp down, wading water, and a ledge you cannot walk off', () => {
  const level = parseMap(), C = (c, r) => cellCenter(c, r);
  let p = C(12, 23); assert.equal(heightAt(level, p.x, p.z), -4);
  p = C(8, 25); assert.ok(waterDepth(level, p.x, p.z) > 0.7, 'deep water in the middle of the lake');
  p = C(6, 24); assert.ok(waterDepth(level, p.x, p.z) > 0.3 && waterDepth(level, p.x, p.z) < 0.7, 'shallows at its edge');
  p = C(9, 32); assert.equal(waterDepth(level, p.x, p.z), 0);
  assert.ok(!isWalkable(level, 9, 33), 'the drop past the ledge is not walkable');
  const b = { x: C(9, 32).x, z: C(9, 32).z + 1.2, h: -4, r: 0.32 };
  assert.ok(blocked(level, b.x, b.z + 0.5, b.r, b.h), 'the cliff edge stops you');
});

console.log(`\n${n} tests passed`);
