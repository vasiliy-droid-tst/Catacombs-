// The materials of the different rooms: big pale ashlar, rounded fieldstone, walls of skulls and bones, painted
// plaster, mossy brick, black marble with gold, dark panelling, and floors to go with them. Pure arithmetic (no
// Babylon), so texwork.js can do it in the background while the menu is up. Each is a tileable picture and the
// height of every point, which becomes a normal map. Row 0 of a wall is its foot.
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// tileable value noise, n x m cells across the picture
function noise(nx, ny, rand) {
  const g = new Float32Array(nx * ny); for (let i = 0; i < g.length; i++) g[i] = rand();
  return (u, v) => {
    const x = u * nx, y = v * ny, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const X0 = ((x0 % nx) + nx) % nx, X1 = (X0 + 1) % nx, Y0 = (((y0 % ny) + ny) % ny) * nx, Y1 = ((((y0 + 1) % ny) + ny) % ny) * nx;
    const a = g[Y0 + X0], b = g[Y0 + X1], c = g[Y1 + X0], d = g[Y1 + X1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
function lumps(rand, k = 1) {
  const a = noise(4 * k, 4 * k, rand), b = noise(11 * k, 11 * k, rand), c = noise(37 * k, 37 * k, rand), d = noise(120, 120, rand);
  return (u, v) => a(u, v) * 0.42 + b(u, v) * 0.28 + c(u, v) * 0.18 + d(u, v) * 0.12;
}
// courses of cut blocks: distance to the nearest joint (in picture units) and a number for the block
function blocks(rows, cols, rand, jitter = 0.3) {
  const R = Array.from({ length: rows }, (_, r) => {
    const cuts = []; for (let i = 0; i < cols; i++) cuts.push((i + (r % 2 ? 0.5 : 0) + (rand() - 0.5) * jitter) / cols);
    return { cuts: cuts.map(x => ((x % 1) + 1) % 1).sort((a, b) => a - b), tone: cuts.map(() => rand()) };
  });
  return (u, v) => {
    const r = Math.min(rows - 1, Math.floor(v * rows)), { cuts, tone } = R[r], fv = v * rows - r;
    let i = cuts.findIndex(x => x > u); if (i < 0) i = 0;
    const x1 = cuts[i] > u ? cuts[i] : cuts[i] + 1, p = cuts[(i + cuts.length - 1) % cuts.length], x0 = p <= u ? p : p - 1;
    return { d: Math.min(u - x0, x1 - u, Math.min(fv, 1 - fv) / rows), t: tone[i], r, i };
  };
}
// rounded stones: distance to the border between the two nearest seeds, and the stone's number
function stones(n, rand, squash = 1) {
  const P = Array.from({ length: n * n }, (_, i) => [(i % n + 0.15 + rand() * 0.7) / n, (Math.floor(i / n) + 0.15 + rand() * 0.7) / n, rand()]);
  return (u, v) => {
    const cx = Math.floor(u * n), cy = Math.floor(v * n); let a = 9, b = 9, t = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const p = P[((cy + j + n) % n) * n + ((cx + i + n) % n)];
      let dx = Math.abs(u - p[0]), dy = Math.abs(v - p[1]); if (dx > 0.5) dx = 1 - dx; if (dy > 0.5) dy = 1 - dy;
      const d = Math.hypot(dx, dy * squash);
      if (d < a) { b = a; a = d; t = p[2]; } else if (d < b) b = d;
    }
    return { d: (b - a) * n, t };
  };
}
const G = {
  // great pale blocks, finely cut, with a drafted edge
  ashlar() {
    const rand = rng(201), B = blocks(4, 3, rand, 0.25), L = lumps(rand), streak = noise(26, 3, rand), dirt = noise(5, 5, rand);
    return (u, v) => {
      const b = B(u, v), n = L(u, v), e = b.d * 3, joint = smooth(0.012, 0.022, e), edge = smooth(0.022, 0.1, e);
      const damp = Math.max(0, streak(u, v) - 0.6) * 0.6 + Math.max(0, dirt(u, v) - 0.6) * 0.5, s = (0.5 + b.t * 0.12 + (n - 0.5) * 0.3) * (0.86 + 0.14 * edge) * (1 - damp);
      return [joint < 0.5 ? [0.15, 0.14, 0.12] : [s * 1.03, s * 0.97, s * 0.84], joint * (0.62 + 0.18 * edge) + (n - 0.5) * 0.16 * edge];
    };
  },
  // fieldstone: rounded stones of all sizes in crumbling mortar
  cobble() {
    const rand = rng(211), S = stones(7, rand, 1.25), L = lumps(rand, 2), W = noise(9, 9, rand), W2 = noise(9, 9, rand);
    return (u, v) => {
      const s = S((u + (W(u, v) - 0.5) * 0.05 + 1) % 1, (v + (W2(u, v) - 0.5) * 0.05 + 1) % 1), n = L(u, v), k = smooth(0.1, 0.2, s.d), dome = Math.sqrt(clamp((s.d - 0.1) / 0.6));
      const g = (0.26 + s.t * 0.2 + (n - 0.5) * 0.26) * (0.68 + 0.32 * dome), warm = (s.t * 7) % 1;
      return [mix([0.2, 0.17, 0.13], [g * (0.98 + warm * 0.14), g * 0.98, g * (1.02 - warm * 0.18)], k), k * (0.3 + dome * 0.7) + n * 0.12];
    };
  },
  // the bone wall: courses of long-bone ends with rows of skulls between them
  ossuary() {
    const rand = rng(223), L = lumps(rand, 2), T = Array.from({ length: 400 }, () => rand()), rows = [0, 0, 0, 1, 0, 0, 0, 1], H = [0.07, 0.07, 0.07, 0.29, 0.07, 0.07, 0.07, 0.29];
    return (u, v) => {
      let r = 0, y = v; while (r < 7 && y > H[r]) { y -= H[r]; r++; }
      const n = L(u, v), h = H[r], dark = [0.06, 0.045, 0.035];
      if (!rows[r]) {
        // the knuckle ends of thigh bones: two round knobs side by side
        const N = 13, x = u * N + (r % 2) * 0.5, i = Math.floor(x), fx = (x - i - 0.5) / N, fy = y - h / 2, t = T[(r * 31 + ((i % N) + N) % N) % 400];
        const a = Math.hypot((fx - 0.019) / 0.024, (fy + (t - 0.5) * 0.012) / 0.036), b = Math.hypot((fx + 0.019) / 0.024, (fy - (t - 0.5) * 0.012) / 0.036), d = Math.min(a, b);
        const k = smooth(1, 0.82, d), dome = Math.sqrt(clamp(1 - d * d)), g = (0.42 + t * 0.2 + (n - 0.5) * 0.24) * (0.45 + 0.55 * dome);
        return [mix(dark, [g * 1.08, g * 0.95, g * 0.7], k), k * (0.35 + dome * 0.5)];
      }
      // skulls: brow, sockets, nose and a row of teeth, each turned and stained its own way
      const N = 6, x = u * N + (r > 4 ? 0.5 : 0), i = Math.floor(x), t = T[(r * 53 + ((i % N) + N) % N) % 400], t2 = T[(r * 71 + ((i % N) + N) % N + 9) % 400], tilt = (t - 0.5) * 0.35;
      let fx = (x - i - 0.5) / N * 2.6 * 2, fy = (y / h - 0.52) * 1.62; const cs = Math.cos(tilt), sn = Math.sin(tilt), px = fx * cs + fy * sn + (t2 - 0.5) * 0.1, py = -fx * sn + fy * cs;
      const cran = Math.hypot(px / 0.36, (py - 0.16) / 0.52) * (py < 0.1 ? 1 + (0.1 - py) * 0.35 : 1), jaw = Math.max(Math.abs(px) / 0.22, Math.abs(py + 0.5) / 0.3), d = Math.min(cran * 0.8, jaw), k = smooth(1, 0.9, d);
      const dome = Math.sqrt(clamp(1 - cran * cran * 0.5)); let hgt = 0.3 + dome * 0.75, g = (0.46 + t2 * 0.2 + (n - 0.5) * 0.26) * (0.4 + 0.6 * dome);
      const eye = Math.min(Math.hypot((px - 0.155) / 0.105, (py + 0.02) / 0.115), Math.hypot((px + 0.155) / 0.105, (py + 0.02) / 0.115)), nose = Math.max(Math.abs(px) / (0.02 + (0.12 - (py + 0.29)) * 0.25), Math.abs(py + 0.23) / 0.085);
      const hole = Math.max(smooth(1.05, 0.8, eye), smooth(1.1, 0.8, nose)); let teeth = 0;
      if (py < -0.4 && py > -0.72 && Math.abs(px) < 0.2) teeth = Math.max(smooth(0.35, 0.48, Math.abs(((px * 16) % 1 + 1) % 1 - 0.5)), smooth(0.02, 0.008, Math.abs(py + 0.56)));
      g *= 1 - hole * 0.88; g *= 1 - teeth * 0.55; hgt -= hole * 0.6 + teeth * 0.2;
      return [mix(dark, [g * 1.08, g * 0.96, g * 0.73], k), k * hgt];
    };
  },
  // painted plaster, Roman fashion: a dark red foot, ochre panels in painted frames, a frieze above; crumbling away
  // here and there to the brick underneath
  fresco() {
    const rand = rng(227), B = blocks(14, 7, rand, 0.2), L = lumps(rand), hole = noise(5, 5, rand), hole2 = noise(17, 17, rand), wear = noise(9, 9, rand), wash = noise(3, 3, rand);
    const red = [0.42, 0.13, 0.08], ochre = [0.62, 0.45, 0.22], cream = [0.68, 0.6, 0.45], green = [0.2, 0.3, 0.22], black = [0.1, 0.08, 0.07];
    return (u, v) => {
      const n = L(u, v); let c;
      if (v < 0.27) c = v < 0.03 ? black : red;
      else if (v < 0.3) c = cream;
      else if (v < 0.8) {
        const x = (u * 2) % 1, y = (v - 0.3) / 0.5, e = Math.min(x, 1 - x) * 1.5, m = Math.min(e, Math.min(y, 1 - y) * 0.5);
        c = m < 0.045 ? green : m < 0.058 ? cream : m < 0.075 ? red : ochre;
        // a wreath in the middle of each panel, with a small bird or a cross in it
        const wx = (x - 0.5) * 1.5, wy = (y - 0.52) * 0.5 * 3 / 1.5, d = Math.hypot(wx, wy), a = Math.atan2(wy, wx);
        if (m > 0.09) {
          if (Math.abs(d - 0.24) < 0.03 + 0.018 * Math.sin(a * 14)) c = green;
          else if (Math.floor(u * 2) % 2 ? (Math.abs(wx) < 0.02 && Math.abs(wy + 0.01) < 0.13) || (Math.abs(wy - 0.04) < 0.02 && Math.abs(wx) < 0.085) : Math.hypot(wx / 0.11, wy / 0.055) < 1 || Math.hypot(wx - 0.1, wy - 0.05) < 0.035 || (wx < -0.08 && wx > -0.17 && Math.abs(wy + 0.01) < 0.02)) c = red;
        }
      } else if (v < 0.825) c = cream;
      else if (v < 0.95) { const x = (u * 10) % 1 - 0.5, y = (v - 0.8875) / 0.125, w = Math.abs(y - 0.55 * Math.sin((u * 5) * Math.PI * 2) * 0.6); c = w < 0.09 ? cream : Math.hypot(x, y * 1.2) < 0.17 ? ochre : red; }
      else c = black;
      const fade = clamp(wear(u, v) * 1.2 - 0.2) * 0.55; c = mix(c, [0.58, 0.53, 0.44], fade); c = mul(c, (0.66 + n * 0.55) * (0.85 + wash(u, v) * 0.3) * (0.75 + 0.25 * smooth(0, 0.18, v)));
      const h = hole(u, v) * 0.72 + hole2(u, v) * 0.28 + (v < 0.2 ? (0.2 - v) * 0.6 : 0), gone = smooth(0.665, 0.68, h);
      if (gone > 0) { const b = B(u, v), j = smooth(0.004, 0.009, b.d), g = (0.3 + b.t * 0.1 + (n - 0.5) * 0.2); c = mix(c, j < 0.5 ? [0.2, 0.18, 0.15] : [g * 1.2, g * 0.82, g * 0.62], gone); return [c, 0.75 * (1 - gone) + gone * j * 0.35]; }
      return [c, 0.75 + (n - 0.5) * 0.12];
    };
  },
  // old brick, green and wet: moss from the foot up and out of the joints
  mossy() {
    const rand = rng(229), B = blocks(8, 4, rand, 0.4), L = lumps(rand), M = noise(6, 6, rand), M2 = noise(40, 40, rand), drip = noise(30, 2, rand);
    return (u, v) => {
      const b = B(u, v), n = L(u, v), j = smooth(0.006, 0.014, b.d), e = smooth(0.014, 0.045, b.d), g = (0.24 + b.t * 0.12 + (n - 0.5) * 0.24) * (0.8 + 0.2 * e);
      const m = smooth(0.42, 0.62, M(u, v) * 0.55 + M2(u, v) * 0.25 + (1 - e) * 0.16 + 0.22 * Math.cos(v * Math.PI * 2) + 0.05), f = 0.5 + M2(u, v) * 0.9, dr = Math.max(0, drip(u, v) - 0.66) * 1.4;
      let c = j < 0.5 ? [0.12, 0.12, 0.1] : [g * 0.92, g * 0.99, g * 0.92]; c = mul(c, 1 - dr * 0.7);
      return [mix(c, [0.13 * f, 0.18 * f, 0.075 * f], m), j * (0.55 + 0.25 * e) + (n - 0.5) * 0.14 + m * (0.2 + M2(u, v) * 0.3)];
    };
  },
  // black marble with pale veins, gilded bands at the foot and the head
  marble() {
    const rand = rng(233), B = blocks(3, 2, rand, 0), L = lumps(rand), W = noise(3, 3, rand), W2 = noise(8, 8, rand), W3 = noise(24, 24, rand);
    return (u, v) => {
      const b = B(u, v), n = L(u, v), w = W(u, v) * 1.4 + W2(u, v) * 0.7 + W3(u, v) * 0.2, vein = Math.pow(1 - Math.abs(Math.sin(w * 9)), 14), fine = Math.pow(1 - Math.abs(Math.sin(w * 21 + 2)), 22);
      const g = 0.1 + n * 0.09, j = smooth(0.003, 0.006, b.d); let c = [g * 0.95 + vein * 0.42 + fine * 0.16, g + vein * 0.41 + fine * 0.16, g * 1.1 + vein * 0.36 + fine * 0.14], h = 0.6;
      const band = (v > 0.035 && v < 0.075) || (v > 0.88 && v < 0.96);
      if (band) {
        const k = v > 0.5 ? (v - 0.88) / 0.08 : (v - 0.035) / 0.04, key = v > 0.5 ? ((Math.floor(u * 48) % 4 === 0) || (Math.floor(u * 48) % 4 !== 3 && (k > 0.75 || (k < 0.35 && Math.floor(u * 48) % 4 === 2)))) : true, s = 0.55 + n * 0.5;
        if (key) { c = [0.78 * s, 0.55 * s, 0.2 * s]; h = 0.95; } else { c = mul(c, 0.6); h = 0.5; }
      } else if (j < 0.5) { c = [0.03, 0.03, 0.03]; h = 0.35; }
      return [c, h];
    };
  },
  // dark oak panelling
  panel() {
    const rand = rng(239), ring = noise(40, 3, rand), fine = noise(150, 6, rand), blot = noise(4, 4, rand), P = Array.from({ length: 12 }, () => rand());
    return (u, v) => {
      const x = u * 3, i = Math.floor(x), fx = x - i, y = v * 2, k = Math.floor(y), fy = y - k, t = P[(k * 3 + i) % 12], m = Math.min(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy) * 1.5);
      const g = 0.17 + t * 0.05 + (ring(u + t, v) - 0.5) * 0.09 + (fine(u, v + t) - 0.5) * 0.05 + (blot(u, v) - 0.5) * 0.05;
      const inner = smooth(0.13, 0.15, m) - smooth(0.2, 0.24, m) * 0.5, gap = smooth(0.004, 0.012, m), s = g * (0.75 + 0.25 * gap) * (1 - (smooth(0.12, 0.14, m) - smooth(0.14, 0.17, m)) * 0.6);
      return [[s * 1.35, s * 0.92, s * 0.6], gap * 0.7 - inner * 0.35 + fine(u, v) * 0.06];
    };
  },
  // ---- the deep places (freedeep.js), raw rock of three kinds and what runs through one of them
  // black rock, cooled in lumps and split by cracks, rust in the seams
  basalt() {
    const rand = rng(271), S = stones(5, rand), L = lumps(rand, 2), W = noise(7, 7, rand), W2 = noise(7, 7, rand), rust = noise(9, 9, rand), F = noise(60, 60, rand);
    return (u, v) => {
      const s = S((u + (W(u, v) - 0.5) * 0.12 + 1) % 1, (v + (W2(u, v) - 0.5) * 0.12 + 1) % 1), n = L(u, v), k = smooth(0.02, 0.14, s.d), g = (0.21 + s.t * 0.09 + (n - 0.5) * 0.24 + (F(u, v) - 0.5) * 0.05) * (0.55 + 0.45 * k), r = (1 - k) * smooth(0.45, 0.7, rust(u, v));
      return [mix([g * 1.06, g * 0.98, g * 0.95], [0.3, 0.1, 0.04], r * 0.8), k * 0.6 + n * 0.5];
    };
  },
  // old ice: blue in the depth, white cracks and frost
  ice() {
    const rand = rng(277), n1 = noise(4, 4, rand), n2 = noise(11, 11, rand), n3 = noise(36, 36, rand), C = noise(5, 5, rand), C2 = noise(13, 13, rand), frost = noise(7, 7, rand);
    return (u, v) => {
      const lump = n1(u, v) * 0.5 + n2(u, v) * 0.34 + n3(u, v) * 0.16, w = C(u, v) * 1.3 + C2(u, v) * 0.5, crack = Math.pow(1 - Math.abs(Math.sin(w * 11)), 18), fine = Math.pow(1 - Math.abs(Math.sin(w * 27 + 1)), 26), fr = smooth(0.52, 0.8, frost(u, v) * 0.6 + n3(u, v) * 0.4);
      const c = mix([0.13, 0.27, 0.38], [0.36, 0.55, 0.66], lump); return [mix(mix(c, [0.68, 0.8, 0.86], crack * 0.7 + fine * 0.3), [0.7, 0.78, 0.82], fr * 0.6), lump * 0.9 - crack * 0.12 + fr * 0.1];
    };
  },
  // pale soft rock, old bones showing in it
  tufa() {
    const rand = rng(281), n1 = noise(5, 5, rand), n2 = noise(14, 14, rand), n3 = noise(42, 42, rand), band = noise(2, 9, rand), S = stones(9, rand, 0.45), T = noise(9, 9, rand);
    return (u, v) => {
      const lump = n1(u, v) * 0.45 + n2(u, v) * 0.35 + n3(u, v) * 0.2, b = band(u, v), s = S(u, v), bone = s.t > 0.8 ? smooth(0.42, 0.6, s.d) : 0, g = 0.25 + lump * 0.24 + (b - 0.5) * 0.12 + (T(u, v) - 0.5) * 0.05, h = 0.5 + n3(u, v) * 0.12;
      return [mix([g * 1.1, g * 0.97, g * 0.76], [h * 1.05, h * 0.95, h * 0.74], bone), lump * 0.9 + bone * 0.35];
    };
  },
  // lava: plates of dark crust adrift, fire between them (it gives its own light)
  lava() {
    const rand = rng(283), S = stones(4, rand), W = noise(6, 6, rand), W2 = noise(6, 6, rand), n = noise(16, 16, rand), n2 = noise(40, 40, rand), H = noise(3, 3, rand);
    return (u, v) => {
      const s = S((u + (W(u, v) - 0.5) * 0.2 + 1) % 1, (v + (W2(u, v) - 0.5) * 0.2 + 1) % 1), t = n(u, v) * 0.6 + n2(u, v) * 0.4, hot = clamp(1 - smooth(0.05, 0.4, s.d - (H(u, v) - 0.5) * 0.35 + (t - 0.5) * 0.22)), core = smooth(0.6, 1, hot);
      return [mix(mix([0.09 + t * 0.07, 0.022, 0.012], [0.95, 0.27, 0.03], hot), [1, 0.72, 0.22], core * (0.55 + t * 0.45)), 0.5 - hot * 0.3 + t * 0.2];
    };
  },
  // ---- floors
  // worn flagstones, odd sizes
  flags() {
    const rand = rng(241), B = blocks(3, 2, rand, 0.5), L = lumps(rand), D = noise(4, 4, rand);
    return (u, v) => {
      const b = B(u, v), n = L(u, v), j = smooth(0.005, 0.012, b.d), e = smooth(0.012, 0.05, b.d), g = (0.36 + b.t * 0.12 + (n - 0.5) * 0.3) * (0.8 + 0.2 * e) * (0.8 + D(u, v) * 0.35);
      return [j < 0.5 ? [0.12, 0.11, 0.09] : [g * 1.02, g * 0.96, g * 0.84], j * (0.6 + 0.2 * e) + (n - 0.5) * 0.12];
    };
  },
  // small tiles, terracotta and cream, many cracked or gone
  tiles() {
    const rand = rng(251), L = lumps(rand), N = 8, T = Array.from({ length: N * N }, () => [rand(), rand()]), D = noise(5, 5, rand);
    return (u, v) => {
      const x = u * N, y = v * N, i = Math.floor(x), k = Math.floor(y), fx = x - i, fy = y - k, m = Math.min(fx, 1 - fx, fy, 1 - fy), [t, q] = T[k * N + i], n = L(u, v), odd = (i + k) % 2;
      if (q > 0.93) return [[0.17 + n * 0.08, 0.14 + n * 0.07, 0.1 + n * 0.05], 0.15 + n * 0.3];
      const crack = q > 0.75 && Math.abs(fx - fy * (0.4 + t) - 0.2 + (n - 0.5) * 0.3) < 0.02 ? 0.4 : 1, j = smooth(0.02, 0.05, m), s = (0.72 + n * 0.5 + (t - 0.5) * 0.24) * (0.72 + D(u, v) * 0.4) * crack, c = odd ? [0.42, 0.2, 0.12] : [0.52, 0.45, 0.33];
      return [j < 0.5 ? [0.13, 0.11, 0.09] : mul(c, s), j * 0.65 * crack + (n - 0.5) * 0.08];
    };
  },
  // polished black and cream marble in big squares
  marblefloor() {
    const rand = rng(257), L = lumps(rand), W = noise(5, 5, rand), W2 = noise(13, 13, rand);
    return (u, v) => {
      const x = u * 4, y = v * 4, i = Math.floor(x), k = Math.floor(y), m = Math.min(x - i, 1 - x + i, y - k, 1 - y + k), n = L(u, v), w = W(u, v) * 1.5 + W2(u, v) * 0.7 + (i * 3 + k * 5) * 0.37, vein = Math.pow(1 - Math.abs(Math.sin(w * 8)), 12);
      const j = smooth(0.006, 0.014, m), c = (i + k) % 2 ? [0.09 + vein * 0.22 + n * 0.05, 0.09 + vein * 0.22 + n * 0.05, 0.1 + vein * 0.2 + n * 0.05] : [0.5 - vein * 0.18 + n * 0.12, 0.46 - vein * 0.17 + n * 0.12, 0.38 - vein * 0.14 + n * 0.1];
      return [j < 0.5 ? [0.35, 0.25, 0.09] : c, 0.5 + j * 0.12];
    };
  },
  // broad boards, nailed down
  planks() {
    const rand = rng(263), ring = noise(50, 3, rand), fine = noise(160, 5, rand), T = Array.from({ length: 24 }, () => rand());
    return (u, v) => {
      const x = u * 6, i = Math.floor(x), fx = x - i, off = T[i], y = (v + off) % 1, end = Math.min(y, 1 - y), t = T[6 + i], m = Math.min(fx, 1 - fx), gap = smooth(0.015, 0.05, m) * smooth(0.002, 0.006, end);
      const g = 0.25 + t * 0.08 + (ring(u, (v + t) % 1) - 0.5) * 0.14 + (fine(u, (v + off) % 1) - 0.5) * 0.07, nail = Math.hypot((Math.abs(fx - 0.5) - 0.3) / 6, end - 0.02) < 0.005 ? 0.35 : 1, s = g * (0.35 + 0.65 * gap) * nail;
      return [[s * 1.2, s * 0.92, s * 0.64], gap * 0.7 + fine(u, v) * 0.1];
    };
  },
};
const STRENGTH = { ossuary: 9, cobble: 9, marble: 3, marblefloor: 2.5, fresco: 4, tiles: 4 };
export const TEXTURES = Object.keys(G);
// -> { d: the picture, n: its normal map }, both S x S RGBA
export function compute(kind, S = 512) {
  const fn = G[kind](), d = new Uint8ClampedArray(S * S * 4), H = new Float32Array(S * S), n = new Uint8ClampedArray(S * S * 4), str = (STRENGTH[kind] || 6) * S / 512;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const [c, h] = fn((x + 0.5) / S, (y + 0.5) / S), k = y * S + x, i = k * 4;
    d[i] = c[0] * 255; d[i + 1] = c[1] * 255; d[i + 2] = c[2] * 255; d[i + 3] = 255; H[k] = h;
  }
  for (let y = 0; y < S; y++) { const yu = ((y + S - 1) % S) * S, yd = ((y + 1) % S) * S, yy = y * S;
    for (let x = 0; x < S; x++) {
      const dx = (H[yy + (x + S - 1) % S] - H[yy + (x + 1) % S]) * str, dy = (H[yu + x] - H[yd + x]) * str, l = 1 / Math.hypot(dx, dy, 1), i = (yy + x) * 4;
      n[i] = (dx * l * 0.5 + 0.5) * 255; n[i + 1] = (dy * l * 0.5 + 0.5) * 255; n[i + 2] = (l * 0.5 + 0.5) * 255; n[i + 3] = 255;
    } }
  return { d, n };
}
