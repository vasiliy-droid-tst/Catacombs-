// Automap: a see-through line map in the top-right corner, centred on you.
// World +x is east (screen right) and +z is north (screen up), matching what you see in first person.
// Only cells you have seen are drawn. Pure 2D canvas, no Babylon.
import { CELL, charAt, isWall, isWalkable, edgeHeight, lineOfSight, cellCenter, DIRS } from './map.js';

const SEE = 3;   // cells around you checked each update for line of sight

export class Automap {
  constructor(canvas, level) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.level = level;
    this.on = false;
    // default: you stay still pointing up and the map turns around you (the pause menu can fix the map instead)
    this.rotate = localStorage.getItem('cata.mapFixed') !== '1';
    this.loot = [];
    this.reset();
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  // wall and ledge segments for every floor cell (again for each new floor)
  build() {
    const level = this.level;
    this.segs = [];
    if (level.free) {        // no squares: the true outline of the walls, and the edge of the drop
      this.lines(null); return;
    }
    this.squares();
  }
  // a doorway opened (secrets.js): only the lines round it are drawn anew
  redo(b) { b = [Math.floor(b[0]) - 4, Math.floor(b[1]) - 4, Math.ceil(b[2]) + 4, Math.ceil(b[3]) + 4]; this.segs = this.segs.filter(({ e }) => { const x = (e[0] + e[2]) / 2, z = (e[1] + e[3]) / 2; return x < b[0] || x > b[2] || z < b[1] || z > b[3]; }); this.lines(b); }
  lines(box) {
    { const level = this.level;
      const F = level.free; for (const [A, kind] of [[(x, z) => F.wall(x, z), '#'], [(x, z) => F.rim(x, z), 'ledge']]) for (const ch of F.outline(A, 1, null, box)) for (let i = 0; i + 1 < ch.length; i++) {
        const [x0, z0] = ch[i], [x1, z1] = ch[i + 1], n = F.away((x0 + x1) / 2, (z0 + z1) / 2, kind === '#' ? F.wallA : F.rimA); if (kind === 'ledge' && F.wall((x0 + x1) / 2, (z0 + z1) / 2) < 0.2) continue;
        this.segs.push({ c: Math.floor((x0 + x1) / 2 + n[0] * 0.8), r: Math.floor((z0 + z1) / 2 + n[1] * 0.8), e: [x0, z0, x1, z1], kind });
      }
    }
  }
  squares() {
    const level = this.level;
    for (let r = 0; r < level.H; r++) for (let c = 0; c < level.W; c++) {
      if (isWall(level, c, r)) continue;
      for (const d of DIRS) {
        const nc = c + d.dc, nr = r + d.dr;
        const x0 = c, y0 = r, x1 = c + 1, y1 = r + 1;
        const e = d.out === 'n' ? [x0, y0, x1, y0] : d.out === 's' ? [x0, y1, x1, y1] : d.out === 'e' ? [x1, y0, x1, y1] : [x0, y0, x0, y1];
        if (isWall(level, nc, nr)) this.segs.push({ c, r, e, kind: charAt(level, nc, nr) });
        else if (edgeHeight(level, c, r, d.out) - edgeHeight(level, nc, nr, d.back) > 0.6) this.segs.push({ c, r, e, kind: 'ledge' });
      }
    }
  }
  reset() { this.seen = Array.from({ length: this.level.H }, () => new Array(this.level.W).fill(false)); this.build(); }
  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round((this.cv.clientWidth || 0) * dpr), h = Math.round((this.cv.clientHeight || 0) * dpr);
    if (w && h && (w !== this.cv.width || h !== this.cv.height)) { this.cv.width = w; this.cv.height = h; }
    this.dpr = dpr;
  }
  toggle(v = !this.on) { this.on = v; this.cv.hidden = !v; document.body.classList.toggle('mapOn', v); if (v) this.resize(); }
  setRotate(v) { this.rotate = v; localStorage.setItem('cata.mapFixed', v ? '0' : '1'); }

  // mark the cells you can see from where you stand
  reveal(px, pz) {
    const L = this.level, pc = Math.floor(px / CELL), pr = Math.floor(pz / CELL), S = SEE * Math.round(3 / CELL);
    if (L.free && (this.turn = (this.turn || 0) + 1) % 8) return;
    for (let r = pr - S; r <= pr + S; r++) for (let c = pc - S; c <= pc + S; c++) {
      if (r < 0 || c < 0 || r >= L.H || c >= L.W || this.seen[r][c] || isWall(L, c, r)) continue;
      const cc = cellCenter(c, r);
      if (Math.abs(c - pc) + Math.abs(r - pr) <= 1 || lineOfSight(L, px, pz, cc.x, cc.z)) this.seen[r][c] = true;
    }
  }

  draw(player, yaw, skeletons, torches, partners = [], reveal = true) {
    if (!this.on) return;
    const g = this.g, W = this.cv.width, H = this.cv.height, dpr = this.dpr;
    if (!this.cv.width || this.cv.width !== Math.round(this.cv.clientWidth * dpr)) this.resize();
    const s = Math.max(10, Math.min(24, Math.min(W, H) / dpr / 9)) * dpr * CELL / 3;  // pixels per cell
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.translate(W / 2, H / 2);
    if (this.rotate) g.rotate(-yaw);       // your facing points up
    g.scale(1, -1);                        // +z (north) up, so left and right match the 3D view
    g.translate(-player.x / CELL * s, -player.z / CELL * s);
    const L = this.level;
    g.lineCap = 'round';
    // only what lies near enough to show
    const far = Math.ceil(Math.hypot(W, H) / 2 / s) + 1, pc = Math.floor(player.x / CELL), pr = Math.floor(player.z / CELL), near = (c, r) => Math.abs(c - pc) <= far && Math.abs(r - pr) <= far;

    // (lava: worked out once for each world)
    const F = L.free, hot = F?.hot ? L.hotCells ||= Uint8Array.from({ length: L.W * L.H }, (_, i) => F.lava(i % L.W + 0.5, Math.floor(i / L.W) + 0.5) && F.wall(i % L.W + 0.5, Math.floor(i / L.W) + 0.5) > 0 ? 1 : 0) : null;
    // faint floor so explored space reads as a shape
    for (let r = Math.max(0, pr - far); r <= Math.min(L.H - 1, pr + far); r++) for (let c = Math.max(0, pc - far); c <= Math.min(L.W - 1, pc + far); c++) {
      if (!this.seen[r][c]) continue;
      const ch = charAt(L, c, r);
      if (ch === '~') continue;      // the drop off the ledge: nothing to stand on
      g.fillStyle = hot?.[r * L.W + c] ? 'rgba(255,110,30,0.42)' : ch === 'v' ? 'rgba(232,137,58,0.10)' : 'wW56'.includes(ch) ? (ch === 'w' ? 'rgba(80,140,200,0.16)' : 'rgba(60,120,200,0.28)')
        : 'e8'.includes(ch) ? 'rgba(200,215,240,0.13)' : 'lcsb'.includes(ch) || 'OXo'.includes(ch) ? 'rgba(120,150,200,0.07)' : 'rgba(230,220,198,0.05)';
      g.fillRect(c * s, r * s, s, s);
      if (ch === 'v') {        // stairs down: little steps
        g.strokeStyle = 'rgba(232,137,58,0.5)'; g.lineWidth = 1 * dpr;
        for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(c * s + s * 0.2, r * s + k * s / 4); g.lineTo(c * s + s * 0.8, r * s + k * s / 4); g.stroke(); }
      }
      if (ch === 'O' || ch === 'o') { g.strokeStyle = 'rgba(230,220,198,0.7)'; g.lineWidth = 1.5 * dpr; g.beginPath(); g.arc((c + 0.5) * s, (r + 0.5) * s, s * 0.17, 0, 7); g.stroke(); }
      if (ch === 'X') { g.strokeStyle = 'rgba(230,220,198,0.7)'; g.lineWidth = 1.5 * dpr; g.strokeRect((c + 0.3) * s, (r + 0.1) * s, s * 0.4, s * 0.8); }
    }
    // walls
    const known = (c, r) => this.seen[r]?.[c] || L.free && (this.seen[r]?.[c - 1] || this.seen[r]?.[c + 1] || this.seen[r - 1]?.[c] || this.seen[r + 1]?.[c]);
    for (const sg of this.segs) {
      if (!near(sg.c, sg.r) || !known(sg.c, sg.r)) continue;
      const [x0, y0, x1, y1] = sg.e;
      if (sg.kind === 'ledge') { g.strokeStyle = 'rgba(160,190,230,0.55)'; g.lineWidth = 1.5 * dpr; g.setLineDash([3 * dpr, 3 * dpr]); }
      else if (sg.kind === 'D' || sg.kind === 'U') { g.strokeStyle = sg.kind === 'D' ? 'rgba(90,210,255,0.95)' : 'rgba(225,205,160,0.5)'; g.lineWidth = 3.2 * dpr; g.setLineDash([]); }
      else { g.strokeStyle = sg.kind === 'N' ? 'rgba(200,190,170,0.62)' : 'rgba(225,205,160,0.72)'; g.lineWidth = 2.2 * dpr; g.setLineDash([]); }
      g.beginPath(); g.moveTo(x0 * s, y0 * s); g.lineTo(x1 * s, y1 * s); g.stroke();
      if (sg.kind === 'N') {     // niche: small notch into the wall
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, nx = (sg.c + 0.5 - mx), ny = (sg.r + 0.5 - my);
        g.beginPath(); g.moveTo((mx - ny * 0.4) * s, (my + nx * 0.4) * s); g.lineTo((mx - ny * 0.4 - nx * 0.25) * s, (my + nx * 0.4 - ny * 0.25) * s);
        g.lineTo((mx + ny * 0.4 - nx * 0.25) * s, (my - nx * 0.4 - ny * 0.25) * s); g.lineTo((mx + ny * 0.4) * s, (my - nx * 0.4) * s); g.stroke();
      }
    }
    g.setLineDash([]);
    // the way down, once seen: a glowing V of steps
    for (const sg of this.segs) {
      if (sg.kind !== 'D' || !this.seen[sg.r] || !this.seen[sg.r][sg.c]) continue;
      const nc = sg.c + (sg.e[0] === sg.e[2] ? (sg.e[0] > sg.c ? 1 : -1) : 0), nr = sg.r + (sg.e[1] === sg.e[3] ? (sg.e[1] > sg.r ? 1 : -1) : 0);
      g.fillStyle = 'rgba(90,210,255,0.35)'; g.fillRect(nc * s, nr * s, s, s);
    }
    // chests, urns and packs you have seen and not emptied
    for (const l of this.loot) {
      if (l.empty || !this.seen[Math.floor(l.z / CELL)]?.[Math.floor(l.x / CELL)]) continue;
      g.fillStyle = l.kind === 'chest' ? 'rgba(255,215,90,0.95)' : 'rgba(220,190,120,0.75)';
      const r = (l.kind === 'chest' ? 2.8 : 2) * dpr;
      g.fillRect(l.x / CELL * s - r, l.z / CELL * s - r, r * 2, r * 2);
    }
    // levers you have seen or read of
    for (const l of this.marks || []) {
      if (!l.known) continue; const x = l.x / CELL * s, y = l.z / CELL * s, q = 4 * dpr; g.fillStyle = l.on ? 'rgba(120,230,140,0.95)' : 'rgba(120,220,255,0.95)';
      g.beginPath(); g.moveTo(x, y - q); g.lineTo(x + q, y); g.lineTo(x, y + q); g.lineTo(x - q, y); g.fill();
    }
    // torches you have seen
    for (const t of torches) {
      if (t.moon) continue;
      const c = Math.floor(t.pos.x / CELL), r = Math.floor(t.pos.z / CELL);
      const near = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => this.seen[r + dr]?.[c + dc]);
      if (!near) continue;
      g.fillStyle = 'rgba(255,160,70,0.9)'; g.beginPath(); g.arc(t.pos.x / CELL * s, t.pos.z / CELL * s, 2.6 * dpr, 0, 7); g.fill();
    }
    // the dead you can see right now
    for (const sk of skeletons) {
      if (sk.body.dead) continue;
      if (Math.hypot(sk.x - player.x, sk.z - player.z) > 16 || !lineOfSight(L, player.x, player.z, sk.x, sk.z)) continue;
      const awake = sk.state !== 'dormant';
      g.fillStyle = awake ? 'rgba(255,70,50,0.95)' : 'rgba(200,90,70,0.6)';
      g.beginPath(); g.arc(sk.x / CELL * s, sk.z / CELL * s, (awake ? 3.4 : 2.6) * dpr, 0, 7); g.fill();
    }
    // partners: arrows in their colour; when the host hides them, only those you can see right now
    for (const p of partners) {
      if (!reveal && (Math.hypot(p.x - player.x, p.z - player.z) > 24 || !lineOfSight(L, player.x, player.z, p.x, p.z))) continue;
      g.save(); g.translate(p.x / CELL * s, p.z / CELL * s); g.rotate(-p.yaw);
      g.fillStyle = p.dead ? 'rgba(255,90,70,0.95)' : (p.color || 'rgba(120,190,255,0.95)'); g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1 * dpr;
      g.beginPath(); g.moveTo(0, 6 * dpr); g.lineTo(4.5 * dpr, -4.5 * dpr); g.lineTo(0, -2 * dpr); g.lineTo(-4.5 * dpr, -4.5 * dpr); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    // you: an arrow pointing where you look
    const px = player.x / CELL * s, py = player.z / CELL * s;
    // arrows are drawn tip towards +z, then turned to your facing (yaw 0 = +z)
    g.save(); g.translate(px, py); g.rotate(-yaw);
    g.fillStyle = 'rgba(120,255,190,0.95)'; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1 * dpr;
    g.beginPath(); g.moveTo(0, 7 * dpr); g.lineTo(5 * dpr, -5 * dpr); g.lineTo(0, -2.5 * dpr); g.lineTo(-5 * dpr, -5 * dpr); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
