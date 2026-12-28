// The monsters' wits: how those that can think work together. The dead (and the beasts) don't: each goes for you on its own.
// Goblins and orcs march in war bands, and evil men in gangs with a sorcerer; the two never mix (TRIBE). One that sees you
// calls the rest of its band. Those of a tribe that are awake and near one another make a pack, and the pack
// (not each one for itself) decides what to do: rush, go round behind you, lie in wait round a corner, hold a spot, run to
// wake others, or send one out to be followed. Runs on the host only; guests just see the monsters move.
// Orders come from the simple rules here (think), or from an AI model on the host's computer (see brain.js).
// Fair play: only a few strike at once, those round you leave the way you came open, and below a quarter of your
// health nobody new is sent behind you (except when they are Cunning).
import { CELL, DIRS, canStep, cellCenter, navCell, cellOf, isWalkable, lineOfSight, waterDepth } from './map.js';

export const PACK_ORDERS = ['rush', 'flank', 'ambush', 'guard', 'fallback', 'lure'];
// think: seconds between decisions; strike: how many may be at one player at once; behind: the most (and the share) sent
// round; mercy: health below which no one new goes behind you; bold: how often they do something clever at all
export const WITS = {
  simple:  null,
  clever:  { think: 1.6, strike: 3, behind: 2, share: 0.34, mercy: 25, bold: 0.65 },
  cunning: { think: 1.0, strike: 4, behind: 3, share: 0.5, mercy: 0, bold: 0.95 },
};
// who stands with whom, and who can do what
export const TRIBE = { goblin: 'horde', orc: 'horde', brute: 'horde', bandit: 'men', bowman: 'men', sorcerer: 'men' };
const SHARP = new Set(['goblin', 'orc', 'brute', 'bandit', 'bowman', 'sorcerer']);
const SNEAK = new Set(['goblin', 'orc', 'bandit']);
const FAR = new Set(['bowman', 'sorcerer']);
const MIND = sk => !sk.body.dead && !!TRIBE[sk.kind];
const kin = (a, b) => TRIBE[a.kind] === TRIBE[b.kind];
const UP = sk => sk.state !== 'dormant' && sk.state !== 'rising';
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const per = () => Math.round(3 / CELL);        // how many steps make 3 m (the plans count in those)
const NEAR = 9, REACH = 15, CALL = 10;       // metres between packmates; steps (cells) a plan looks ahead; how far a call carries
const angle = d => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

export class Tactics {
  constructor(rnd = Math.random) { this.rnd = rnd; this.wits = 'clever'; this.reset(); }
  reset() { this.packs = []; this.wait = 0.5; this.trails = new Map(); this.next = 0; this.t = 0; this.toldAt = -99; }
  get W() { return WITS[this.wits] ?? null; }

  // ctx: { level, players, monsters, flowFor(p), wake(sk), tell(kind, sk) }
  tick(dt, ctx) {
    this.t += dt;
    if (!this.W) { if (this.packs.length) { for (const s of ctx.monsters) { s.plan = null; s.ring = null; } this.packs = []; } return; }
    this.trail(ctx.players);
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.4;
    this.call(ctx);
    this.group(ctx);
    let busy = false;                   // (one pack plans at a time, so no frame has much to do)
    for (const p of this.packs) {
      this.check(p, ctx);
      if (this.t >= p.think && !busy) { busy = true; p.think = this.t + this.W.think * (0.8 + this.rnd() * 0.5); this.think(p, ctx); }
    }
    this.ring(ctx);
  }

  // where each player has just been: the way they came is the way they can leave
  trail(players) {
    for (const p of players) {
      const id = p.id ?? 0, { c, r } = cellOf(p.x, p.z), T = this.trails.get(id) || [];
      if (!T.length || (T[0].c !== c || T[0].r !== r) && Math.abs(T[0].c - c) + Math.abs(T[0].r - r) >= per()) { T.unshift({ c, r }); if (T.length > 6) T.pop(); this.trails.set(id, T); }
    }
  }
  wayOut(p) {      // the direction back along the trail (null: just arrived)
    const T = this.trails.get(p.id ?? 0); if (!T || T.length < 3) return null;
    const q = cellCenter(T[Math.min(3, T.length - 1)].c, T[Math.min(3, T.length - 1)].r);
    return Math.hypot(q.x - p.x, q.z - p.z) < 1.5 ? null : Math.atan2(q.x - p.x, q.z - p.z);
  }

  // one that has just woken calls its band, wherever they stand
  call(ctx) {
    for (const s of ctx.monsters) if (MIND(s) && UP(s) && !s.called) {
      s.called = true;
      for (const o of ctx.monsters) if (o.state === 'dormant' && MIND(o) && kin(o, s) && dist(o, s) < CALL && Math.abs(o.h - s.h) < 2.5) ctx.wake(o);
    }
  }

  // packs: awake monsters close together, on the same floor. A pack keeps its name and orders while most of it stays
  group(ctx) {
    const up = ctx.monsters.filter(s => MIND(s) && UP(s)), seen = new Set(), out = [];
    for (const s of up) {
      if (seen.has(s)) continue;
      const m = [s]; seen.add(s);
      for (let i = 0; i < m.length; i++) for (const o of up) {
        if (seen.has(o) || !kin(o, s) || Math.abs(o.h - m[i].h) > 2.5) continue;
        const d = dist(o, m[i]);
        if (d < NEAR || (o.packId != null && o.packId === m[i].packId && d < NEAR * 2.6)) { m.push(o); seen.add(o); }      // (one gone round is still one of them)
      }
      const votes = new Map(); for (const x of m) if (x.packId != null) votes.set(x.packId, (votes.get(x.packId) || 0) + 1);
      const id = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
      let p = id != null && !out.some(q => q.id === id) ? this.packs.find(q => q.id === id) : null;
      if (!p) p = { id: this.next++, order: 'rush', until: 0, think: this.t + 0.3 + this.rnd() * 0.5, most: 0, fled: false };
      p.m = m; p.most = Math.max(p.most, m.length);
      for (const x of m) x.packId = p.id;
      out.push(p);
    }
    this.packs = out;
  }
  prey(p, ctx) {       // whom the pack is after, and how it stands with them
    let best = null, bd = Infinity;
    for (const q of ctx.players) { if (q.dead) continue; for (const s of p.m) { const d = dist(s, q) + Math.abs(s.h - q.h) * 3; if (d < bd) { bd = d; best = q; } } }
    if (!best) return null;
    const flow = ctx.flowFor(best), at = s => { const { c, r } = navCell(ctx.level, s.x, s.z); return (flow[r]?.[c] ?? Infinity) / per(); };
    return { p: best, d: bd, flow, steps: Math.min(...p.m.map(at)), at, seen: p.m.some(s => dist(s, best) < 22 && lineOfSight(ctx.level, s.x, s.z, best.x, best.z)) };
  }

  // plans that have run out, or make no sense any more
  check(p, ctx) {
    for (const s of p.m) {
      const P = s.plan; if (!P) continue;
      if (this.t > P.until || (P.stuck || 0) > 2.5) { s.plan = null; continue; }
      if (P.do === 'flank' && P.prey && !P.prey.dead) {      // they moved: work the way round out again
        const c = navCell(ctx.level, P.prey.x, P.prey.z), e = P.path[P.path.length - 1];
        if (Math.abs(c.c - e.c) + Math.abs(c.r - e.r) > 3 * per()) { const w = this.wayRound(s, P.prey, p, ctx); if (w) { P.path = w; P.i = 0; } else s.plan = null; }
      }
      if (P.do === 'lure' && P.back && !P.home) { const w = this.path(s, P.spot, ctx); if (w) { P.path = w; P.i = 0; P.stuck = 0; P.near = null; P.home = true; } else s.plan = null; }
      if (P.do === 'fallback' && P.path && P.i >= P.path.length) this.arrive(s, ctx);
    }
    // an ambush is sprung together
    if (p.m.some(s => s.plan?.sprung)) for (const s of p.m) if (s.plan?.do === 'ambush' || s.plan?.do === 'lure') s.plan = null;
    if (p.order !== 'rush' && !p.m.some(s => s.plan)) p.order = 'rush';
  }

  // the simple rules: what a pack does when no AI leads it
  think(p, ctx) {
    if (p.ai && this.t < p.ai) return;          // an AI's order stands for a while
    const W = this.W, q = this.prey(p, ctx); if (!q) return;
    if (p.m.some(s => s.plan)) return;          // still at it
    if (this.rnd() > W.bold) return;
    const n = p.m.length, lost = p.most - n;
    if (!p.fled && (lost >= 2 && n <= p.most / 2 || n === 1 && p.most > 1) && q.steps > 1) { if (this.give(p, 'fallback', ctx, q)) return; }
    // what suits the moment, in some order; the first that can be done here is done
    const ideas = [];
    if (n >= 2 && q.steps > 2) ideas.push(['flank', 1]);
    if (!q.seen && q.steps > 3 && q.steps < 12) { if (n >= 3) ideas.push(['lure', 0.8]); ideas.push(['ambush', 0.6]); }
    else if (q.seen && q.d > 8 && q.steps > 4) ideas.push(['ambush', 0.35]);            // seen from afar: they slip away and wait
    ideas.sort((a, b) => b[1] * this.rnd() - a[1] * this.rnd());
    for (const [o, w] of ideas) if ((o === 'flank' || this.rnd() < w) && this.give(p, o, ctx, q)) return;
  }

  // give a pack an order; false when it can't be done here. secs: how long it stands (an AI's order)
  give(p, order, ctx, q = this.prey(p, ctx), secs = 0) {
    if (!q || !this.W) return false;
    const sharp = p.m.filter(s => SHARP.has(s.kind) && s.state === 'chase'), set = (s, plan) => { s.plan = { i: 0, stuck: 0, until: this.t + 18, prey: q.p, ...plan }; };
    let ok = false;
    if (order === 'rush') { for (const s of p.m) s.plan = null; ok = true; }
    else if (order === 'flank') {
      if ((q.p.hp ?? 100) < this.W.mercy) return false;
      const most = Math.min(this.W.behind, Math.max(1, Math.floor(p.m.length * this.W.share)));
      const free = p.m.length > 1 ? sharp.filter(s => SNEAK.has(s.kind) && dist(s, q.p) > 4).sort((a, b) => b.st.walk - a.st.walk) : [];
      let tried = 0, sent = p.m.filter(s => s.plan?.do === 'flank').length;
      for (const s of free) {
        if (sent >= most || tried++ > 1) break;
        if (s.plan) continue;
        const path = this.wayRound(s, q.p, p, ctx);
        if (path) { set(s, { do: 'flank', path, until: this.t + 8 + path.length * 2.2 }); sent++; ok = true; }
      }
    } else if (order === 'ambush' || order === 'lure') {
      if (q.seen && order === 'ambush' && q.d < 6) return false;
      const spots = this.hides(p, q, ctx); if (!spots.length) return false;
      const lurer = order === 'lure' && sharp.length > 1 ? sharp.filter(s => SNEAK.has(s.kind)).sort((a, b) => q.at(a) - q.at(b))[0] : null;
      if (order === 'lure' && !lurer) return false;
      let k = 0;
      for (const s of sharp) {
        const o = spots[k % spots.length], turn = Math.floor(k / spots.length), spot = { ...o, x: o.x + (k % 2 ? 0.75 : -0.75) * Math.min(1, turn), z: o.z + (turn > 1 ? 0.75 : 0) }; k++;
        const path = this.path(s, spot, ctx); if (!path) continue;
        if (s === lurer) set(s, { do: 'lure', path, spot, until: this.t + 26, shown: 0 });
        else set(s, { do: 'ambush', path, spot, until: this.t + (order === 'lure' ? 26 : 16) });
        ok = true;
      }
    } else if (order === 'guard') {
      for (const s of p.m) if (s.state === 'chase') { set(s, { do: 'guard', at: { x: s.x, z: s.z }, until: this.t + Math.max(12, secs) }); ok = true; }
    } else if (order === 'fallback') {
      const to = this.friends(p, q, ctx); if (!to) return false;
      for (const s of sharp) { const path = this.path(s, navCell(ctx.level, to.x, to.z), ctx); if (path && path.length > 1) { set(s, { do: 'fallback', path, to, until: this.t + 6 + path.length * 2 / per() }); ok = true; } }
      if (ok) p.fled = true;
    }
    if (ok) {
      p.order = order; if (secs) p.ai = this.t + secs;
      if (order !== 'rush' && order !== 'guard' && q.steps < 14 && this.t - this.toldAt > 14) { this.toldAt = this.t; ctx.tell?.(order, p.m.find(s => s.plan) || p.m[0]); }
    }
    return ok;
  }

  // others to run to: sleeping or awake, further from the players than we are, not too far to reach
  friends(p, q, ctx) {
    let best = null, bs = Infinity;
    for (const s of ctx.monsters) {
      if (!MIND(s) || !kin(s, p.m[0]) || s.packId === p.id && UP(s) || p.m.includes(s)) continue;
      const f = q.at(s); if (f === Infinity || f <= q.steps + 1 || f > q.steps + REACH) continue;
      const pals = ctx.monsters.filter(o => o !== s && MIND(o) && kin(o, s) && dist(o, s) < 7).length, v = f - pals * 1.5;
      if (v < bs) { bs = v; best = s; }
    }
    return best;
  }
  arrive(s, ctx) {     // it reached the others: everyone up, and back together
    for (const o of ctx.monsters) if (MIND(o) && kin(o, s) && dist(o, s) < 7.5 && Math.abs(o.h - s.h) < 2.5) { ctx.wake(o); if (o.plan?.do === 'fallback') o.plan = null; }
    s.plan = null;
  }

  // the cells from a monster to a cell, by steps it can take; cost(c, r) makes some of them dearer
  path(s, to, ctx, cost = null, most = 30 * per()) {
    const L = ctx.level, a = navCell(L, s.x, s.z), key = (c, r) => r * L.W + c, best = new Map([[key(a.c, a.r), 0]]), from = new Map(), extra = new Map();
    const goal = key(to.c, to.r), rows = [[[a.c, a.r, 0, 0]]];         // waiting cells, by whole steps of cost
    for (let b = 0, looked = 0; b < rows.length && looked < 900 * per(); b++) for (let i = 0; rows[b] && i < rows[b].length; i++) {
      const [c, r, n, d] = rows[b][i], k = key(c, r);
      if (k === goal) { const out = []; for (let x = k; x !== undefined; x = from.get(x)) out.unshift({ c: x % L.W, r: Math.floor(x / L.W) }); return out; }
      if (d > best.get(k) || n >= most) continue;
      looked++;
      for (const q of DIRS) {
        if (!canStep(L, c, r, q)) continue;
        const nc = c + q.dc, nr = r + q.dr, nk = key(nc, nr);
        let e = extra.get(nk);
        if (e === undefined) { const cc = cellCenter(nc, nr); e = Math.round((cost ? cost(nc, nr) : 0) + (waterDepth(L, cc.x, cc.z) > 0.5 ? 2 : 0)); extra.set(nk, e); }
        const nd = d + 1 + e;
        if (nd < (best.get(nk) ?? Infinity)) { best.set(nk, nd); from.set(nk, k); (rows[nd] ||= []).push([nc, nr, n + 1, nd]); }
      }
      if (rows.length > 200 * per()) break;
    }
    return null;
  }
  // a way to the player that isn't the straight one: other cells, out of their sight if it can be, coming in from another side
  wayRound(s, prey, p, ctx) {
    const L = ctx.level, K = per(), to = navCell(L, prey.x, prey.z), main = this.path(s, to, ctx); if (!main || main.length < 3 * K) return null;
    const on = new Set(); for (const q of main.slice(K, -K)) for (let y = 1 - K; y < K; y++) for (let x = 1 - K; x < K; x++) on.add((q.c + x) + ',' + (q.r + y));
    const side = w => { const q = w[Math.max(0, w.length - 1 - 3 * K)]; return Math.atan2(q.c - to.c, q.r - to.r); }, front = side(main);
    const w = this.path(s, to, ctx, (c, r) => {
      if (c === to.c && r === to.r) return 0;
      const q = cellCenter(c, r), near = Math.abs(c - to.c) + Math.abs(r - to.r) <= 4 * K;
      return (on.has(c + ',' + r) ? 4 : 0) + (near && Math.abs(angle(Math.atan2(c - to.c, r - to.r) - front)) < 1.2 ? 6 : 0) + (lineOfSight(L, prey.x, prey.z, q.x, q.z) ? 1 : 0);
    });
    if (!w || w.length > main.length * 2 + 8 * K || Math.abs(angle(side(w) - front)) < 1.2) return null;      // it has to come in from another side
    return w;
  }
  // places to wait: beside the way the player will come, but not to be seen from it until they are close
  hides(p, q, ctx) {
    if (p.hid && this.t - p.hid.t < 1 && p.hid.for === q.p) return p.hid.out;
    const L = ctx.level, lead = p.m.reduce((a, b) => q.at(b) < q.at(a) ? b : a), K = per(), way = this.path(lead, navCell(L, q.p.x, q.p.z), ctx); if (!way) return [];
    const on = new Set(way.map(x => x.c + ',' + x.r)), out = [], done = new Set();
    for (let i = 0; i < way.length - 3 * K; i += K) for (const d of DIRS) {
      let far = 1; while (far < K && canStep(L, way[i].c + d.dc * (far - 1), way[i].r + d.dr * (far - 1), d)) far++;
      const c = way[i].c + d.dc * far, r = way[i].r + d.dr * far, k = c + ',' + r;
      if (on.has(k) || done.has(k) || !isWalkable(L, c, r) || L.solids?.[k] || !canStep(L, c - d.dc, r - d.dr, d)) continue;
      done.add(k);
      const m = cellCenter(c, r); if (lineOfSight(L, q.p.x, q.p.z, m.x, m.z) || waterDepth(L, m.x, m.z) > 0.3) continue;
      const ahead = way[Math.min(way.length - 1, i + 2 * K)], h = cellCenter(ahead.c, ahead.r);
      out.push({ c, r, x: m.x, z: m.z, v: i / K * 0.4 + (lineOfSight(L, h.x, h.z, m.x, m.z) ? 1.5 : 0), look: Math.atan2(h.x - m.x, h.z - m.z) });
    }
    p.hid = { t: this.t, for: q.p, out: out.sort((a, b) => a.v - b.v).slice(0, 6) };
    return p.hid.out;
  }

  // round a player in the open: a few strike, the rest circle just out of reach; never across the way they came
  ring(ctx) {
    const W = this.W;
    for (const s of ctx.monsters) s.ring = null;
    for (const p of ctx.players) {
      if (p.dead) continue;
      const near = ctx.monsters.filter(s => MIND(s) && UP(s) && !FAR.has(s.kind) && s.target === p && dist(s, p) < 7 && !s.plan && lineOfSight(ctx.level, s.x, s.z, p.x, p.z))
        .sort((a, b) => (dist(a, p) - (a.at ? 1 : 0)) - (dist(b, p) - (b.at ? 1 : 0)));
      near.forEach((s, i) => { s.at = i < W.strike; });
      if (near.length < 2) continue;
      // places round them, side by side from the middle of the group outwards, the way out left free
      const at = s => Math.atan2(s.x - p.x, s.z - p.z), out = this.wayOut(p), n = near.length;
      const mid = Math.atan2(near.reduce((a, s) => a + Math.sin(at(s)), 0), near.reduce((a, s) => a + Math.cos(at(s)), 0));
      const room = out === null ? Math.PI * 2 * (n - 1) / n : Math.PI * 2 - 1.7, step = Math.min(1.35, room / Math.max(1, n - 1));
      const line = [...near].sort((a, b) => angle(at(a) - mid) - angle(at(b) - mid));
      line.forEach((s, i) => {
        let a = mid + (i - (n - 1) / 2) * step;
        if (out !== null) { const e = angle(a - out); if (Math.abs(e) < 0.85) a = out + (e >= 0 ? 0.85 : -0.85); }
        s.ring = { a, r: s.at ? 0 : 3.4, p };
      });
    }
  }

  // for the AI: the packs that matter now, in plain words; ids are letters
  report(ctx) {
    const L = [], live = [];
    for (const p of this.packs) {
      const q = this.prey(p, ctx); if (!q || q.steps > 16) continue;
      live.push(p); if (live.length > 5) break;
      const kinds = {}; for (const s of p.m) kinds[s.label.toLowerCase()] = (kinds[s.label.toLowerCase()] || 0) + 1;
      const hp = Math.round(p.m.reduce((a, s) => a + Math.max(0, s.body.hp) / s.body.max.body, 0) / p.m.length * 100);
      const can = [p.m.length > 1 && this.wayRoundAny(p, q, ctx) && 'flank', (!q.seen || q.d > 6) && p.m.some(s => SHARP.has(s.kind)) && this.hides(p, q, ctx).length && 'ambush', !q.seen && p.m.length > 2 && 'lure', !p.fled && p.m.some(s => SHARP.has(s.kind)) && this.friends(p, q, ctx) && 'fallback'].filter(Boolean);
      L.push(`Pack ${name(p)}: ${Object.entries(kinds).map(([k, n]) => n + ' ' + k).join(', ')}, health ${hp}%, ${p.most - p.m.length} lost. Nearest player: ${ctx.nameOf?.(q.p) || 'Player'} (health ${Math.round(q.p.hp ?? 100)}), ${q.steps === Infinity ? 'not reachable' : Math.round(q.steps * 3) + ' m to walk'}, ${q.seen ? 'in sight' : 'not in sight'}. Now: ${p.order}. Possible: rush, guard${can.map(x => ', ' + x).join('')}.`);
    }
    if (!live.length) return null;
    const rest = ctx.monsters.filter(s => MIND(s) && s.state === 'dormant').length;
    L.push(`Asleep on this floor: ${rest}.`);
    return { text: L.join('\n'), names: live.map(name) };
  }
  wayRoundAny(p, q, ctx) { const s = p.m.filter(x => SNEAK.has(x.kind) && dist(x, q.p) > 4)[0]; return !!s && (q.p.hp ?? 100) >= this.W.mercy && !!this.wayRound(s, q.p, p, ctx); }
  // the AI's orders: [{ pack: 'A', do: 'flank' }]
  lead(orders, ctx) {
    let n = 0;
    for (const o of orders || []) {
      const p = this.packs.find(x => name(x) === String(o.pack || '').trim().toUpperCase()); if (!p || !PACK_ORDERS.includes(o.do)) continue;
      if (p.order === o.do && p.m.some(s => s.plan)) { p.ai = this.t + 10; n++; continue; }
      for (const s of p.m) if (s.plan && s.plan.do !== o.do) s.plan = null;
      if (this.give(p, o.do, ctx, undefined, 10)) n++;
    }
    return n;
  }
}
const name = p => { let n = p.id % 702, s = ''; do { s = String.fromCharCode(65 + n % 26) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };

// one monster's part of the plan, each tick while it is up and about. Returns null to fight on as usual, or
// { dir, k } to walk that way (k: how fast), or { face } to stand and look that way
export function follow(sk, player, sees, d, dt, level) {
  const P = sk.plan;
  if (!P) {
    // waiting its turn round the player
    const R = sk.ring; if (!R || R.p !== player || !sees || d > 7) { sk.circled = 0; return null; }
    const me = Math.atan2(sk.x - player.x, sk.z - player.z), e = angle(R.a - me), face = Math.atan2(player.x - sk.x, player.z - sk.z);
    if (!R.r) {          // its turn to strike: come round to its own side first, but not for long
      if (Math.abs(e) < 0.45 || d < 1.5 || (sk.circled = (sk.circled || 0) + dt) > 2.2) return null;
    }
    // walk round them, not through them: a little further along the circle each time
    const a = me + Math.max(-0.7, Math.min(0.7, e)), r = R.r || Math.max(1.9, Math.min(d, 2.8)), x = player.x + Math.sin(a) * r, z = player.z + Math.cos(a) * r, q = Math.hypot(x - sk.x, z - sk.z);
    const { c, r: rr } = cellOf(x, z); if (!isWalkable(level, c, rr) || !lineOfSight(level, sk.x, sk.z, x, z)) return R.r && d < 3.6 ? { face } : null;
    return q > 0.4 ? { dir: Math.atan2(x - sk.x, z - sk.z), k: R.r ? 0.75 : 1, face } : { face };
  }
  const drop = () => { sk.plan = null; return null; };
  const go = (k = 1) => {      // along the path, cell by cell
    while (P.i < P.path.length) {
      const last = P.i === P.path.length - 1, q = last && P.spot || cellCenter(P.path[P.i].c, P.path[P.i].r), e = Math.hypot(q.x - sk.x, q.z - sk.z), at = cellOf(sk.x, sk.z);
      if (last ? e < 0.6 || e < 2 && P.stuck > 0.4 : at.c === P.path[P.i].c && at.r === P.path[P.i].r || level.free && e < 0.7) { P.i++; P.near = null; continue; }
      if (P.near == null || e < P.near - 0.1) { P.near = e; P.stuck = 0; } else P.stuck += dt;
      if (P.stuck > 0.25) P.squeeze = 0.8; else P.squeeze = (P.squeeze || 0) - dt;            // a packmate in the way: slip past it
      return { dir: Math.atan2(q.x - sk.x, q.z - sk.z), k, squeeze: P.squeeze > 0 };
    }
    return null;
  };
  if (P.do === 'flank') { if (sees && d < 4.2) return drop(); return go(1.12) || drop(); }
  if (P.do === 'fallback') { if (sees && d < 1.6) return drop(); return go(1.15) || { face: sk.yaw }; }
  if (P.do === 'guard') {
    if (sees && d < 6.5) return null;                  // fights whoever comes to it…
    const e = Math.hypot(P.at.x - sk.x, P.at.z - sk.z);
    if (e < 6 && sees && (sk.st.ranged || sk.st.mage)) return null;
    if (e > 1.2) return { dir: Math.atan2(P.at.x - sk.x, P.at.z - sk.z), k: 0.9 };     // …and goes back to its place
    return { face: Math.atan2(player.x - sk.x, player.z - sk.z) };
  }
  if (P.do === 'lure' && !P.back) {
    if (sees && d < 11) { P.shown += dt; if (P.shown > 0.9 || d < 5) P.back = true; return { face: Math.atan2(player.x - sk.x, player.z - sk.z) }; }
    if (P.shown > 0) P.back = true; else return null;      // walks up to them the usual way
  }
  if (P.do === 'lure' && !P.home) return { face: Math.atan2(player.x - sk.x, player.z - sk.z) };      // (its way back is being worked out: check)
  // lying in wait (and the one who led them here)
  if (sees && d < (P.do === 'lure' ? 2.2 : 4.4)) { P.sprung = true; return null; }
  return go(P.do === 'lure' ? 1.2 : 1.05) || { face: P.spot.look };
}
