// Performance overlay (F3, or "Show performance" in the pause menu). Shows the frame rate and where each frame's time
// goes, so a choppy moment can be pinned on something:
//   logic   - the game's own update (monsters, bots, players, bolts, fire, network), split into its parts below
//   prepare - placing the camera, weapons, partners, mirrors and the map before drawing
//   draw    - Babylon turning the scene into draw calls (CPU side)
//   wait    - the rest of the frame: the graphics card catching up, or the browser busy elsewhere (garbage collection,
//             other tabs). A big "wait" with small logic/draw means the GPU is the limit (lights, particles, mirrors).
// A frame over 50 ms is a hitch: the last few are listed with the part that took longest and what was on screen.
// Measuring costs almost nothing while the overlay is hidden: every call returns at once.

const PARTS = ['player', 'bots', 'monsters', 'rules', 'effects', 'net'];
const COL = { logic: '#5aa9ff', prepare: '#ffd24a', draw: '#ff8a3d', wait: '#6b6b6b' };
const N = 180;   // frames kept for the graph (about 3 s at 60 fps)

export class Perf {
  constructor(engine, scene) {
    this.engine = engine; this.scene = scene;
    this.on = false;
    this.cur = {}; this.t0 = 0;
    this.hist = [];        // per frame: { ms, logic, prepare, draw }
    this.sec = this.newSec(); this.secStart = performance.now();
    this.shown = null;     // last second's figures, drawn into the panel
    this.hitches = [];
    this.counts = () => ({});
    this.box = document.getElementById('perf');
    this.txt = document.getElementById('perfText');
    this.cv = document.getElementById('perfGraph');
    this.g = this.cv.getContext('2d');
  }
  newSec() { return { frames: 0, ms: 0, worst: 0, slow: 0, parts: {}, logic: 0, prepare: 0, draw: 0 }; }
  toggle(on = !this.on) {
    this.on = on; this.box.hidden = !on;
    this.hist.length = 0; this.hitches.length = 0; this.sec = this.newSec(); this.secStart = performance.now();
    try { localStorage.setItem('cata.perf', on ? '1' : ''); } catch {}
  }
  // laps: start() then lap(name) after each piece; time since the previous lap is added to that name
  start() { if (this.on) this.t0 = performance.now(); }
  lap(name) {
    if (!this.on) return;
    const t = performance.now();
    this.cur[name] = (this.cur[name] || 0) + t - this.t0; this.t0 = t;
  }
  beforeDraw() { if (this.on) this.engine._drawCalls?.fetchNewFrame(); }
  // once per frame, after scene.render(); ms is the time since the previous frame started
  frame(ms) {
    if (!this.on) return;
    const c = this.cur; this.cur = {};
    let logic = 0; for (const p of PARTS) logic += c[p] || 0;
    const f = { ms, logic, prepare: c.prepare || 0, draw: c.draw || 0 };
    this.hist.push(f); if (this.hist.length > N) this.hist.shift();
    const s = this.sec;
    s.frames++; s.ms += ms; s.worst = Math.max(s.worst, ms); if (ms > 33.4) s.slow++;
    s.logic += f.logic; s.prepare += f.prepare; s.draw += f.draw;
    for (const p of PARTS) s.parts[p] = (s.parts[p] || 0) + (c[p] || 0);
    if (ms > 50) {
      const all = { ...c, wait: Math.max(0, ms - logic - f.prepare - f.draw) };
      const top = Object.entries(all).sort((a, b) => b[1] - a[1])[0];
      const k = this.counts();
      this.hitches.unshift(`${ms.toFixed(0)} ms - ${top[0]} ${top[1].toFixed(0)} ms (${k.monsters ?? '?'} awake, ${k.particles ?? '?'} sparks, ${k.lights ?? '?'} lights)`);
      this.hitches.length = Math.min(this.hitches.length, 4);
    }
    const now = performance.now();
    if (now - this.secStart >= 1000) { this.shown = { ...s, span: now - this.secStart }; this.sec = this.newSec(); this.secStart = now; this.drawText(); }
    this.drawGraph();
  }
  drawText() {
    const s = this.shown; if (!s || !s.frames) return;
    const n = s.frames, avg = s.ms / n;
    const fps = n / (s.span / 1000);
    const pc = v => (v / n).toFixed(1).padStart(5);
    const wait = Math.max(0, avg - (s.logic + s.prepare + s.draw) / n);
    const k = this.counts();
    const dc = this.engine._drawCalls?.current ?? '?';
    const sw = (c, t) => `<b style="color:${c}">■</b> ${t}`;
    const lines = [
      `<span class="big ${fps < 40 ? 'bad' : fps < 55 ? 'meh' : ''}">${fps.toFixed(0)} FPS</span>  avg ${avg.toFixed(1)} ms · worst ${s.worst.toFixed(0)} ms · slow ${s.slow}`,
      `${sw(COL.logic, 'logic  ')} ${pc(s.logic)} ms   ` + PARTS.map(p => `${p} ${(s.parts[p] / n).toFixed(1)}`).join(' · '),
      `${sw(COL.prepare, 'prepare')} ${pc(s.prepare)} ms`,
      `${sw(COL.draw, 'draw   ')} ${pc(s.draw)} ms   ${dc} draw calls · ${k.active ?? '?'} of ${this.scene.meshes.length} meshes drawn`,
      `${sw(COL.wait, 'wait   ')} ${wait.toFixed(1).padStart(5)} ms   (graphics card / browser)`,
      `monsters ${k.monsters ?? '?'} awake of ${k.monstersAll ?? '?'} · lights ${k.lights ?? '?'} · sparks ${k.particles ?? '?'} in ${k.emitters ?? '?'} emitters · bolts ${k.bolts ?? '?'} · debris ${k.debris ?? '?'} · players ${k.players ?? '?'}`,
      `screen ${this.engine.getRenderWidth()}×${this.engine.getRenderHeight()} · scale ${(1 / this.engine.getHardwareScalingLevel()).toFixed(2)}`,
    ];
    if (this.hitches.length) lines.push('<i>hitches (over 50 ms):</i>', ...this.hitches.map(h => '  ' + h));
    this.txt.innerHTML = lines.join('\n');
  }
  drawGraph() {
    const g = this.g, W = this.cv.width, H = this.cv.height, sc = H / 50;   // the graph's top is 50 ms
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, W, H);
    const bw = W / N;
    this.hist.forEach((f, i) => {
      const x = i * bw; let y = H;
      for (const [k, v] of [['logic', f.logic], ['prepare', f.prepare], ['draw', f.draw], ['wait', Math.max(0, f.ms - f.logic - f.prepare - f.draw)]]) {
        const h = Math.min(y, v * sc); g.fillStyle = COL[k]; g.fillRect(x, y - h, Math.max(1, bw - 0.3), h); y -= h;
      }
    });
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.setLineDash([3, 3]); g.lineWidth = 1;
    for (const [ms, label] of [[16.7, '60'], [33.3, '30']]) {
      const y = H - ms * sc; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = '10px monospace'; g.fillText(label + ' fps', 2, y - 2);
    }
    g.setLineDash([]);
  }
}
