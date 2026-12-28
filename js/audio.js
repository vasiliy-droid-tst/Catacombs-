// Synthesised catacomb sound: no audio files. Everything runs through a generated stone-hall reverb.
export class Sound {
  constructor() { this.ctx = null; this.listener = { x: 0, z: 0, yaw: 0 }; this.nextDrip = 2; }

  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = 0.7; this.master.connect(c.destination);
    // reverb: long, dark, stony tail
    this.verb = c.createConvolver();
    const len = Math.floor(c.sampleRate * 3.2), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        lp = lp * 0.82 + (Math.random() * 2 - 1) * 0.18;     // low-passed noise = dull stone
        d[i] = lp * Math.pow(1 - t, 3.2) * (i < 400 ? i / 400 : 1);
      }
    }
    this.verb.buffer = ir;
    this.wet = c.createGain(); this.wet.gain.value = 0.9;
    this.dry = c.createGain(); this.dry.gain.value = 1;
    this.verb.connect(this.wet); this.wet.connect(this.master); this.dry.connect(this.master);
    this.bus = c.createGain(); this.bus.connect(this.dry); this.bus.connect(this.verb);

    // ambience: a deep two-oscillator drone and a slow, breathing wind
    const o1 = c.createOscillator(), o2 = c.createOscillator(), dg = c.createGain(), df = c.createBiquadFilter();
    o1.type = o2.type = 'sawtooth'; o1.frequency.value = 36.7; o2.frequency.value = 37.15;
    df.type = 'lowpass'; df.frequency.value = 110; dg.gain.value = 0.06;
    o1.connect(df); o2.connect(df); df.connect(dg); dg.connect(this.master); o1.start(); o2.start();
    const wind = c.createBufferSource(), wb = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), wd = wb.getChannelData(0);
    let b = 0; for (let i = 0; i < wd.length; i++) { b = b * 0.985 + (Math.random() * 2 - 1) * 0.015; wd[i] = b * 6; }
    wind.buffer = wb; wind.loop = true;
    const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 320; wf.Q.value = 0.7;
    const wg = c.createGain(); wg.gain.value = 0.05;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.04;
    lfo.connect(lg); lg.connect(wg.gain); lfo.start();
    wind.connect(wf); wf.connect(wg); wg.connect(this.bus); wind.start();
    this.windGain = wg; this.windFilter = wf; this.outsideK = 0; this.waterK = 0;
  }

  setListener(x, z, yaw) { this.listener = { x, z, yaw }; }
  // near the open ledge: the wind rises and the stone echo thins out; near water: more drips
  setPlace(outside, water) {
    this.outsideK = outside; this.waterK = water;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.05 + 0.4 * outside, t, 0.4);
    this.windFilter.frequency.setTargetAtTime(320 + 380 * outside, t, 0.4);
    this.wet.gain.setTargetAtTime(0.9 * (1 - 0.65 * outside), t, 0.4);
  }
  splash(deep) { this.noise(deep ? 0.3 : 0.18, deep ? 700 : 1100, deep ? 0.5 : 0.32, { q: 0.8, decay: 2 }); this.noise(0.08, 2600, 0.12, { q: 2, decay: 4 }); }

  // gain + pan for a sound at (x, z); null pos = in your head
  out(pos, gain = 1) {
    const c = this.ctx, g = c.createGain();
    let vol = gain, pan = 0;
    if (pos) {
      const dx = pos.x - this.listener.x, dz = pos.z - this.listener.z, d = Math.hypot(dx, dz);
      vol *= 1 / (1 + d * 0.18) * Math.max(0, 1 - d / 40);
      const ang = Math.atan2(dx, dz) - this.listener.yaw;
      pan = Math.sin(ang) * Math.min(1, d / 2) * 0.85;
    }
    g.gain.value = vol;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.bus); }
    else g.connect(this.bus);
    return g;
  }

  noise(dur, freq, gain, { type = 'bandpass', q = 1, pos = null, decay = 2, sweep = 0 } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, n = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** decay;
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), c.currentTime + dur);
    src.connect(f); f.connect(this.out(pos, gain)); src.start();
  }

  tone(f0, f1, dur, gain, { type = 'sine', pos = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out(pos, 1)); o.start(t); o.stop(t + dur + 0.05);
  }

  // ---- effects
  drip(pos) { const f = 1400 + Math.random() * 1600; this.tone(f, f * 2.2, 0.07, 0.25, { pos }); this.tone(f * 0.8, f * 1.4, 0.05, 0.08, { pos, delay: 0.09 }); }
  step(run, wet) { this.noise(run ? 0.07 : 0.09, wet ? 500 : 260, run ? 0.32 : 0.22, { type: 'lowpass', decay: 3 }); this.noise(0.03, 2400, 0.05, { decay: 4 }); }
  jump() { this.noise(0.08, 300, 0.25, { type: 'lowpass', decay: 3 }); }
  climb() { this.noise(0.25, 420, 0.3, { type: 'lowpass', decay: 1.5 }); this.noise(0.05, 2000, 0.08, { decay: 4 }); }
  land() { this.noise(0.18, 180, 0.8, { type: 'lowpass' }); }
  twang(pos = null) {
    this.tone(220, 150, 0.22, 0.25, { type: 'sawtooth', pos });
    this.tone(440, 300, 0.12, 0.12, { type: 'triangle', pos });
    this.noise(0.12, 1800, 0.35, { sweep: 0.3, pos });
  }
  boom(pos = null) {
    this.noise(0.5, 900, pos ? 0.9 : 1.4, { type: 'lowpass', decay: 3, pos });
    this.noise(0.08, 3000, pos ? 0.4 : 0.7, { decay: 4, pos });
    this.tone(90, 35, 0.4, pos ? 0.3 : 0.5, { type: 'sawtooth', pos });
  }
  // shotgun reload: the top lever and hinge, empties ringing on the stone, the action snapping shut
  breakOpen() { this.noise(0.06, 1500, 0.3, { q: 3, decay: 4 }); this.tone(520, 380, 0.08, 0.08, { type: 'square', delay: 0.05 }); setTimeout(() => this.noise(0.1, 700, 0.15, { decay: 3 }), 120); }
  shellsOut(n = 2) { for (let i = 0; i < n; i++) { const d = 0.35 + i * 0.09; this.tone(2300 + i * 300, 2100, 0.06, 0.05, { type: 'triangle', delay: d }); this.tone(1800, 1700, 0.05, 0.03, { type: 'triangle', delay: d + 0.08 }); } }
  snapShut() { this.noise(0.05, 1100, 0.6, { q: 2, decay: 5 }); this.tone(300, 180, 0.07, 0.2, { type: 'square' }); setTimeout(() => this.noise(0.04, 2600, 0.2, { decay: 5 }), 50); }
  // pump action: the fore-end back (the empty thrown out), then forward and locked; a shell thumbed into the tube
  rackBack() { this.noise(0.05, 1400, 0.45, { q: 3, decay: 5 }); this.tone(420, 260, 0.06, 0.12, { type: 'square' }); }
  rackFwd() { this.noise(0.04, 1900, 0.5, { q: 3, decay: 6 }); this.tone(520, 300, 0.05, 0.14, { type: 'square' }); setTimeout(() => this.tone(2200, 2000, 0.05, 0.03, { type: 'triangle' }), 140); }
  shellIn() { this.noise(0.04, 900, 0.22, { q: 2, decay: 5 }); this.tone(700, 500, 0.04, 0.07, { type: 'square', delay: 0.03 }); }
  // rifle: a sharp crack with a short tail; the magazine out and in, the bolt racked, an empty click
  rifle(pos) { this.noise(0.09, 2600, 0.85, { pos, q: 0.8, decay: 9 }); this.noise(0.2, 450, 0.45, { pos, type: 'lowpass', decay: 5 }); this.tone(160, 60, 0.08, 0.3, { type: 'square', pos }); }
  pistol(pos) { this.noise(0.07, 2200, 0.7, { pos, q: 0.9, decay: 11 }); this.noise(0.14, 520, 0.3, { pos, type: 'lowpass', decay: 6 }); this.tone(220, 90, 0.06, 0.22, { type: 'square', pos }); }
  magOut() { this.noise(0.04, 1300, 0.3, { q: 3, decay: 6 }); setTimeout(() => this.noise(0.08, 600, 0.2, { decay: 4 }), 260); }
  magIn() { this.noise(0.04, 1700, 0.45, { q: 3, decay: 6 }); this.tone(600, 380, 0.05, 0.1, { type: 'square' }); }
  charge() { this.noise(0.04, 1500, 0.4, { q: 3, decay: 6 }); setTimeout(() => { this.noise(0.04, 2100, 0.5, { q: 3, decay: 6 }); this.tone(500, 260, 0.05, 0.12, { type: 'square' }); }, 180); }
  dryFire() { this.tone(1800, 1600, 0.03, 0.08, { type: 'square' }); }
  reload() { this.noise(0.05, 1200, 0.15, { decay: 4 }); this.tone(900, 700, 0.04, 0.06, { type: 'square', delay: 0.06 }); }
  stoneHit(pos) { this.noise(0.08, 2600, 0.55, { pos, decay: 4 }); this.noise(0.15, 500, 0.3, { pos, type: 'lowpass' }); }
  boneHit(pos, crit) {
    this.noise(0.05, crit ? 3200 : 2200, crit ? 0.9 : 0.6, { pos, q: 3, decay: 5 });
    this.tone(crit ? 700 : 500, 200, 0.07, 0.2, { type: 'square', pos });
  }
  crack(pos) { for (let i = 0; i < 4; i++) setTimeout(() => this.noise(0.03, 1800 + Math.random() * 2500, 0.5, { pos, q: 4, decay: 6 }), i * 28); }
  clatter(pos) { for (let i = 0; i < 9; i++) setTimeout(() => this.noise(0.03, 1500 + Math.random() * 2800, 0.35 * (1 - i / 10), { pos, q: 5, decay: 6 }), i * 45 + Math.random() * 40); }
  rattle(pos = null) { for (let i = 0; i < 12; i++) setTimeout(() => this.noise(0.02, 2400 + Math.random() * 1500, 0.22, { pos, q: 6, decay: 6 }), i * 30); this.tone(110, 70, 0.6, 0.12, { type: 'sawtooth', pos }); }
  shuffle(pos) { this.noise(0.12, 380, 0.12, { pos, type: 'lowpass', decay: 1.5 }); this.noise(0.02, 2600, 0.08, { pos, q: 6, decay: 6 }); }
  windup(pos) { this.tone(160, 90, 0.5, 0.12, { type: 'sawtooth', pos }); this.noise(0.4, 900, 0.1, { pos, sweep: 2 }); }
  whoosh(pos) { this.noise(0.18, 600, 0.35, { pos, sweep: 3 }); }
  // zombies: a low wet groan, a growl before they grab, soft meaty hits
  groan(pos) {
    const f = 70 + Math.random() * 30;
    this.tone(f, f * 0.7, 1.1, 0.18, { type: 'sawtooth', pos }); this.tone(f * 1.5, f * 1.1, 0.9, 0.08, { type: 'sawtooth', pos, delay: 0.05 });
    this.noise(1.0, 420, 0.12, { pos, q: 2, decay: 1.2, sweep: 0.6 });
  }
  growl(pos) { this.tone(95, 60, 0.6, 0.2, { type: 'sawtooth', pos }); this.noise(0.5, 300, 0.25, { pos, q: 1.5, decay: 1.5 }); }
  fleshHit(pos, crit) {
    this.noise(0.12, crit ? 700 : 450, crit ? 0.9 : 0.65, { pos, type: 'lowpass', decay: 3 });
    this.noise(0.08, 1300, 0.25, { pos, q: 2, decay: 4, sweep: 0.5 });
  }
  squelch(pos) { this.noise(0.25, 380, 0.6, { pos, type: 'lowpass', decay: 2, sweep: 0.4 }); this.noise(0.1, 900, 0.2, { pos, q: 3, decay: 3 }); }
  // men: a hoarse shout, an effort; the sorcerer's tricks: a rush of flame, a rising hum, a clap of air
  shout(pos, f = 1) { const k = f * (0.9 + Math.random() * 0.2); [[150, 205, 0.16, 0], [190, 120, 0.3, 0.17]].forEach(([a, b, d, w]) => { this.tone(a * k, b * k, d, 0.2, { type: 'sawtooth', pos, delay: w }); this.tone(a * 3.1 * k, b * 2.8 * k, d, 0.07, { type: 'square', pos, delay: w }); }); this.noise(0.4, 1100, 0.12, { pos, q: 2, decay: 1.6 }); }
  effort(pos) { this.tone(175, 115, 0.2, 0.17, { type: 'sawtooth', pos }); this.noise(0.18, 900, 0.12, { pos, q: 2, decay: 2 }); }
  fireball(pos) { this.noise(0.55, 700, 0.3, { pos, q: 0.8, decay: 1.6, sweep: 0.5 }); this.tone(130, 60, 0.4, 0.15, { type: 'triangle', pos }); }
  wardUp(pos) { [330, 440, 554].forEach((f, i) => this.tone(f, f * 1.02, 0.7, 0.07, { type: 'sine', pos, delay: i * 0.07 })); }
  blink(pos) { this.noise(0.22, 1800, 0.25, { pos, q: 1, decay: 2, sweep: 0.3 }); this.tone(700, 130, 0.22, 0.1, { type: 'sine', pos }); }
  // goblins: a shrill cackle and a hiss; brutes: a deep roar, a grunt, heavy footfalls
  cackle(pos) { for (let i = 0; i < 5; i++) { const f = 700 + Math.random() * 250; this.tone(f, f * 1.3, 0.08, 0.1, { type: 'square', pos, delay: i * 0.11 }); } }
  hiss(pos) { this.noise(0.35, 3500, 0.2, { pos, q: 1.5, decay: 1.5 }); this.tone(500, 380, 0.25, 0.06, { type: 'sawtooth', pos }); }
  roar(pos) { this.tone(70, 45, 1.4, 0.35, { type: 'sawtooth', pos }); this.tone(105, 70, 1.2, 0.15, { type: 'sawtooth', pos, delay: 0.05 }); this.noise(1.2, 250, 0.4, { pos, q: 1, decay: 1.3 }); }
  grunt(pos) { this.tone(85, 55, 0.4, 0.3, { type: 'sawtooth', pos }); this.noise(0.3, 220, 0.3, { pos, type: 'lowpass', decay: 2 }); }
  stomp(pos) { this.noise(0.18, 110, 0.7, { pos, type: 'lowpass', decay: 2.5 }); }
  thud(pos) { this.noise(0.35, 140, 0.9, { pos, type: 'lowpass', decay: 2 }); }
  // sword and shield
  swing() { this.noise(0.22, 700, 0.4, { sweep: 2.8, q: 1.2, decay: 1.5 }); }
  clang(pos) { this.tone(1900, 1700, 0.35, 0.12, { type: 'triangle', pos }); this.tone(2650, 2500, 0.25, 0.06, { type: 'sine', pos }); this.noise(0.05, 3500, 0.5, { pos, q: 2, decay: 5 }); }
  block(perfect) {
    this.noise(0.12, 300, 0.9, { type: 'lowpass', decay: 3 });   // wood thump
    this.tone(perfect ? 1300 : 900, perfect ? 1200 : 820, perfect ? 0.45 : 0.2, perfect ? 0.14 : 0.07, { type: 'triangle' });
  }
  draw() { this.noise(0.18, 2600, 0.12, { q: 4, decay: 1, sweep: 1.5 }); }
  hurt() { this.noise(0.25, 260, 0.9, { type: 'lowpass' }); this.tone(130, 60, 0.25, 0.35, { type: 'sawtooth' }); }
  death() { this.tone(110, 30, 2.5, 0.35, { type: 'sawtooth' }); this.noise(2.0, 200, 0.4, { type: 'lowpass', decay: 1 }); }
  screech(pos) { this.tone(1300, 700, 0.45, 0.12, { type: 'sawtooth', pos }); this.noise(0.4, 2800, 0.25, { pos, q: 2, decay: 1.4, sweep: 0.6 }); }
  chant(pos) { [196, 233, 220].forEach((f, i) => this.tone(f, f * 0.98, 0.5, 0.09, { type: 'sawtooth', pos, delay: i * 0.32 })); this.noise(1.1, 600, 0.08, { pos, q: 3, decay: 1 }); }
  creak(pos) { this.tone(320, 520, 0.6, 0.07, { type: 'square', pos }); this.noise(0.5, 1700, 0.08, { pos, q: 8, decay: 1.2 }); }
  // bats: thin high chirps and the leathery beat of wings; the drowned eel: a rush of water as it breaks the surface
  squeak(pos) { for (let i = 0; i < 3; i++) { const f = 3200 + Math.random() * 1400; this.tone(f, f * 1.25, 0.05, 0.07, { type: 'sine', pos, delay: i * 0.07 }); } }
  flap(pos) { for (let i = 0; i < 3; i++) setTimeout(() => this.noise(0.06, 500, 0.18, { pos, type: 'lowpass', decay: 5 }), i * 90); }
  surge(pos) { this.noise(0.6, 700, 0.5, { pos, type: 'lowpass', decay: 1.6, sweep: 0.5 }); this.noise(0.3, 2600, 0.2, { pos, q: 1, decay: 2.5 }); }
  gurgle(pos) { for (let i = 0; i < 6; i++) { const f = 120 + Math.random() * 90; this.tone(f, f * 1.6, 0.09, 0.15, { type: 'sine', pos, delay: i * 0.08 }); } this.noise(0.5, 260, 0.2, { pos, type: 'lowpass', decay: 1.6 }); }
  loose(pos) { this.tone(240, 120, 0.12, 0.2, { type: 'triangle', pos }); this.noise(0.12, 1800, 0.25, { pos, q: 2, decay: 4, sweep: 2 }); }
  magic(pos) { this.tone(440, 880, 0.5, 0.08, { type: 'sine', pos }); this.tone(660, 1320, 0.45, 0.05, { type: 'triangle', pos, delay: 0.05 }); this.noise(0.4, 4200, 0.06, { pos, q: 4, decay: 1.5 }); }
  fizz(pos) { this.noise(0.35, 3800, 0.18, { pos, q: 1.2, decay: 2 }); this.tone(900, 300, 0.25, 0.06, { type: 'sine', pos }); }
  splat(pos) { this.noise(0.4, 300, 0.8, { pos, type: 'lowpass', decay: 1.6, sweep: 0.3 }); this.noise(0.25, 1100, 0.35, { pos, q: 2, decay: 2.5 }); }
  quake(pos) { this.noise(1.1, 70, 1.0, { pos, type: 'lowpass', decay: 1.2 }); this.tone(55, 30, 1.0, 0.4, { type: 'sawtooth', pos }); this.noise(0.1, 2400, 0.3, { pos, q: 2, decay: 5 }); }
  bossRoar(pos) { this.roar(pos); this.tone(150, 95, 1.6, 0.12, { type: 'square', pos, delay: 0.1 }); this.noise(1.6, 900, 0.18, { pos, q: 1.5, decay: 1.1, sweep: 0.5 }); }
  win() { [262, 330, 392, 523].forEach((f, i) => this.tone(f, f, 1.6, 0.12, { type: 'triangle', delay: i * 0.25 })); }

  // random drips somewhere around the listener
  update(dt) {
    if (!this.ctx) return;
    this.nextDrip -= dt;
    if (this.nextDrip <= 0) {
      this.nextDrip = (1.2 + Math.random() * 3.5) * (1 - 0.7 * this.waterK) * (1 + 3 * this.outsideK);
      const a = Math.random() * Math.PI * 2, d = 2 + Math.random() * 10;
      this.drip({ x: this.listener.x + Math.sin(a) * d, z: this.listener.z + Math.cos(a) * d });
    }
  }
}
