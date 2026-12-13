// Procedural textures: drawn into canvases at start-up, so the game ships no image files.
// Each stone texture also gets a normal map from the same height field, so torchlight rakes across the blocks.
import { DynamicTexture, Texture } from '../../vendor/babylon.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// tileable value noise
function noiseGrid(n, rand) {
  const g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (i, j) => g[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
function fbm(noises, x, y, S) {
  let v = 0, amp = 0.5, tot = 0;
  for (let o = 0; o < noises.length; o++) {
    const f = (4 << o) / S;
    v += noises[o](x * f, y * f) * amp; tot += amp; amp *= 0.5;
  }
  return v / tot;
}

// blocks laid in rows; each row is a list of spans that wrap round horizontally so the texture tiles
function layout(S, rowH, minW, maxW, rand) {
  const rows = [];
  for (let y = 0; y < S; y += rowH) {
    const spans = [];
    let x = Math.floor(rand() * maxW);
    const start = x;
    while (x < start + S) {
      const w = Math.min(Math.floor(minW + rand() * (maxW - minW)), start + S - x);
      spans.push({ x0: x, x1: x + w, tone: rand(), warm: rand() });
      x += w;
    }
    rows.push({ y0: y, y1: Math.min(S, y + rowH), spans });
  }
  return rows;
}

function stoneField(S, opts, seed) {
  const rand = rng(seed);
  const noises = [0, 1, 2, 3, 4].map(() => noiseGrid(64, rand));
  const rows = layout(S, opts.rowH, opts.minW, opts.maxW, rand);
  const height = new Float32Array(S * S);
  const img = new Uint8ClampedArray(S * S * 4);
  const mortar = opts.mortar;
  for (let y = 0; y < S; y++) {
    const row = rows[Math.floor(y / opts.rowH)];
    for (let x = 0; x < S; x++) {
      let span = null, lx = x;
      for (const s of row.spans) {
        if (x >= s.x0 && x < s.x1) { span = s; break; }
        if (x + S >= s.x0 && x + S < s.x1) { span = s; lx = x + S; break; }
      }
      const n = fbm(noises, x, y, S);
      const fine = noises[4](x * 0.9, y * 0.9);
      let h, r, g, b;
      if (!span) { h = 0; r = g = b = 30; }
      else {
        // distance to the block edge, roughened so the blocks look hand-cut
        const rough = (noises[2](x * 0.12, y * 0.12) - 0.5) * opts.rough;
        const d = Math.min(lx - span.x0, span.x1 - lx, y - row.y0, row.y1 - y) - mortar / 2 + rough;
        if (d <= 0) {
          h = 0.05 + n * 0.1;
          const m = 50 + n * 26;
          r = m * 1.02; g = m * 0.97; b = m * 0.9;
        } else {
          const bevel = Math.min(1, d / opts.bevel);
          h = (0.55 + 0.45 * Math.sqrt(bevel)) * (0.82 + 0.18 * n) + (fine - 0.5) * 0.08;
          const base = opts.base + span.tone * opts.tone;
          const shade = (0.74 + 0.26 * bevel) * (0.72 + 0.5 * n) * (0.9 + 0.2 * fine);
          r = base * shade * (1.05 + span.warm * 0.12);
          g = base * shade * (0.98 + span.warm * 0.04);
          b = base * shade * 0.86;
        }
      }
      // damp stains and soot, stronger lower down the texture
      const stain = Math.max(0, noises[1](x * 0.05, y * 0.05) - 0.55) * 1.3 * (opts.stain ?? 1);
      r *= 1 - stain * 0.5; g *= 1 - stain * 0.47; b *= 1 - stain * 0.42;
      const i = (y * S + x) * 4;
      img[i] = r; img[i + 1] = g; img[i + 2] = b; img[i + 3] = 255;
      height[y * S + x] = h;
    }
  }
  // a few cracks
  for (let k = 0; k < opts.cracks; k++) {
    let x = rand() * S, y = rand() * S, a = rand() * Math.PI * 2;
    for (let s = 0; s < 40 + rand() * 60; s++) {
      a += (rand() - 0.5) * 0.7; x += Math.cos(a); y += Math.sin(a);
      const xi = ((Math.floor(x) % S) + S) % S, yi = ((Math.floor(y) % S) + S) % S, i = yi * S + xi;
      height[i] *= 0.4; img[i * 4] *= 0.45; img[i * 4 + 1] *= 0.45; img[i * 4 + 2] *= 0.45;
    }
  }
  return { img, height };
}

function normalMap(S, height, strength) {
  const out = new Uint8ClampedArray(S * S * 4);
  const h = (x, y) => height[(((y % S) + S) % S) * S + (((x % S) + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h(x - 1, y) - h(x + 1, y)) * strength, dy = (h(x, y - 1) - h(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * S + x) * 4;
    out[i] = (dx / l * 0.5 + 0.5) * 255; out[i + 1] = (dy / l * 0.5 + 0.5) * 255; out[i + 2] = (1 / l * 0.5 + 0.5) * 255; out[i + 3] = 255;
  }
  return out;
}

function toTexture(scene, name, S, pixels, opts = {}) {
  const t = new DynamicTexture(name, { width: S, height: S }, scene, true);
  const ctx = t.getContext();
  ctx.putImageData(new ImageData(pixels, S, S), 0, 0);
  t.update(false);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  if (opts.alpha) t.hasAlpha = true;
  return t;
}

export function makeStone(scene, kind) {
  const S = 512;
  const opts = kind === 'floor'
    ? { rowH: 128, minW: 110, maxW: 250, mortar: 6, bevel: 12, rough: 6, base: 108, tone: 40, cracks: 10, stain: 1.4 }
    : { rowH: 64, minW: 90, maxW: 190, mortar: 5, bevel: 9, rough: 4, base: 118, tone: 46, cracks: 5, stain: 1.3 };
  const { img, height } = stoneField(S, opts, kind === 'floor' ? 7 : 3);
  return {
    diffuse: toTexture(scene, kind + '-d', S, img),
    normal: toTexture(scene, kind + '-n', S, normalMap(S, height, kind === 'floor' ? 5 : 6)),
  };
}

// raw mountain rock: lumpy, layered, cracked (the cliffs and the ledge outside)
export function makeRock(scene) {
  const S = 512, rand = rng(23), n1 = noiseGrid(8, rand), n2 = noiseGrid(16, rand), n3 = noiseGrid(32, rand), n4 = noiseGrid(64, rand);
  const img = new Uint8ClampedArray(S * S * 4), height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const warp = n2(u * 16 + 3, v * 16) * 0.9;
    const strata = Math.sin((v * 7 + warp) * Math.PI * 2) * 0.5 + 0.5;       // bedding layers
    const lump = n1(u * 8, v * 8) * 0.5 + n2(u * 16, v * 16) * 0.3 + n3(u * 32, v * 32) * 0.15 + n4(u * 64, v * 64) * 0.08;
    const crack = 0;
    let h = lump * 0.8 + strata * 0.25 - crack * 0.35;
    height[y * S + x] = h;
    const moss = Math.max(0, n2(u * 16 + 9, v * 16 + 5) - 0.62) * 2.2;
    const s = (70 + lump * 80 + strata * 18) * (1 - crack * 0.5), i = (y * S + x) * 4;
    img[i] = s * (1 - moss * 0.35); img[i + 1] = s * (1.0 + moss * 0.08); img[i + 2] = s * (1.05 - moss * 0.4); img[i + 3] = 255;
  }
  return { diffuse: toTexture(scene, 'rock-d', S, img), normal: toTexture(scene, 'rock-n', S, normalMap(S, height, 10)) };
}

// soft ripples for still water: only a normal map
export function makeRipple(scene) {
  const S = 256, rand = rng(31), n1 = noiseGrid(8, rand), n2 = noiseGrid(16, rand), n3 = noiseGrid(32, rand);
  const height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    height[y * S + x] = n1(u * 8, v * 8) * 0.5 + n2(u * 16, v * 16) * 0.35 + n3(u * 32, v * 32) * 0.15;
  }
  return toTexture(scene, 'ripple-n', S, normalMap(S, height, 14));
}

export function makeBone(scene) {
  const S = 128, rand = rng(11), n1 = noiseGrid(16, rand), n2 = noiseGrid(32, rand);
  const img = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = n1(x / 8, y / 8) * 0.6 + n2(x / 3, y / 3) * 0.4;
    const pit = n2(x / 1.5, y / 1.5) > 0.82 ? 0.6 : 1;
    const v = (170 + n * 70) * pit, i = (y * S + x) * 4;
    img[i] = v * 1.0; img[i + 1] = v * 0.93; img[i + 2] = v * 0.78; img[i + 3] = 255;
  }
  return toTexture(scene, 'bone', S, img);
}

// soft round sprite for flames, sparks, dust
export function makeSprite(scene, name, inner = [255, 230, 180], soft = 2.2) {
  const S = 64, img = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.min(1, Math.hypot(x - S / 2 + 0.5, y - S / 2 + 0.5) / (S / 2));
    const a = Math.pow(1 - d, soft), i = (y * S + x) * 4;
    img[i] = inner[0]; img[i + 1] = inner[1]; img[i + 2] = inner[2]; img[i + 3] = a * 255;
  }
  return toTexture(scene, name, S, img, { alpha: true });
}

// cobweb with transparent background
export function makeWeb(scene) {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'), rand = rng(5);
  g.strokeStyle = 'rgba(220,220,210,0.55)'; g.lineWidth = 1;
  const spokes = 9;
  for (let i = 0; i < spokes; i++) {
    const a = (i / (spokes - 1)) * Math.PI / 2;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * S, Math.sin(a) * S); g.stroke();
  }
  for (let r = 18; r < S; r += 14 + rand() * 10) {
    g.beginPath();
    for (let i = 0; i < spokes; i++) {
      const a = (i / (spokes - 1)) * Math.PI / 2, rr = r * (0.92 + rand() * 0.12);
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) g.moveTo(x, y); else g.quadraticCurveTo(Math.cos(a - 0.1) * rr * 0.9, Math.sin(a - 0.1) * rr * 0.9, x, y);
    }
    g.stroke();
  }
  const data = g.getImageData(0, 0, S, S).data;
  return toTexture(scene, 'web', S, new Uint8ClampedArray(data), { alpha: true });
}

// ---- surfaces for what people carry and wear: wood grain, leather, metal, woven cloth, hair, a torch's
// pitch-soaked wrap, a painted shield. Each is a light pattern (the material's colour tints it) with a matching
// height field for a normal map, so torchlight picks out the grain, the weave and the hammer marks.
// tileable value noise with different periods across (nx) and along (ny), for long streaks
function noise2(nx, ny, rand) {
  const g = new Float32Array(nx * ny);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (i, j) => g[(((j % ny) + ny) % ny) * nx + (((i % nx) + nx) % nx)];
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
// fill a texture from fn(u, v) -> [grey or [r, g, b] (0..1), height]
function surface(S, fn) {
  const img = new Uint8ClampedArray(S * S * 4), height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const [c, h] = fn(x / S, y / S), i = (y * S + x) * 4;
    const [r, g, b] = typeof c === 'number' ? [c, c, c] : c;
    img[i] = r * 255; img[i + 1] = g * 255; img[i + 2] = b * 255; img[i + 3] = 255;
    height[y * S + x] = h;
  }
  return { img, height };
}
const fields = {
  // ---- the town. Floors tile every 2 m (one texture across two metres), the facade every 6 m (two storeys high,
  // two windows across), with v = 0 at the top of the image
  // asphalt: dark, gritty, patched and cracked
  asphalt(S) {
    const rand = rng(101), grit = noise2(128, 128, rand), patch = noise2(4, 4, rand), crack = noise2(10, 10, rand), fine = noise2(256, 256, rand);
    return surface(S, (u, v) => {
      const gr = grit(u * 128, v * 128), p = patch(u * 4, v * 4), f = fine(u * 256, v * 256);
      const cr = Math.max(0, 1 - Math.abs(crack(u * 10, v * 10) - 0.5) * 60);
      const g = 0.2 + (gr - 0.5) * 0.09 + (p - 0.5) * 0.07 + (f > 0.93 ? 0.12 : 0) - cr * 0.1;
      return [[g, g * 1.0, g * 1.04], gr * 0.4 + f * 0.2 - cr * 0.9];
    });
  },
  // paving slabs, a metre square, with grimy joints and the odd broken corner
  paving(S) {
    const rand = rng(103), n = noise2(64, 64, rand), stain = noise2(6, 6, rand), tone = noise2(2, 2, rand);
    return surface(S, (u, v) => {
      const fu = (u * 2) % 1, fv = (v * 2) % 1, joint = Math.min(fu, 1 - fu, fv, 1 - fv) < 0.025;
      const slab = tone(Math.floor(u * 2) + 0.5, Math.floor(v * 2) + 0.5);
      const g = joint ? 0.2 : 0.42 + (slab - 0.5) * 0.1 + (n(u * 64, v * 64) - 0.5) * 0.08 - Math.max(0, stain(u * 6, v * 6) - 0.6) * 0.3;
      return [[g * 1.02, g, g * 0.95], joint ? -0.8 : n(u * 64, v * 64) * 0.3];
    });
  },
  // dead grass: straw and bare earth
  grass(S) {
    const rand = rng(107), blade = noise2(96, 24, rand), clump = noise2(8, 8, rand), earth = noise2(5, 5, rand);
    return surface(S, (u, v) => {
      const b = blade(u * 96, v * 24), c = clump(u * 8, v * 8), e = Math.max(0, earth(u * 5, v * 5) - 0.55) * 2.2;
      const g = 0.32 + (b - 0.5) * 0.22 + (c - 0.5) * 0.12;
      const col = [g * 0.95, g * 0.9, g * 0.55], dirt = [0.28, 0.22, 0.16];
      return [col.map((x, i) => x * (1 - e) + dirt[i] * e), b * 0.7 + c * 0.3 - e * 0.3];
    });
  },
  // plaster walls and ceilings: off-white, water-stained, flaking
  plaster(S) {
    const rand = rng(109), n = noise2(32, 32, rand), stain = noise2(4, 6, rand), flake = noise2(20, 20, rand);
    return surface(S, (u, v) => {
      const st = Math.max(0, stain(u * 4, v * 6) - 0.5) * 0.5, fl = flake(u * 20, v * 20) > 0.9;
      const g = (fl ? 0.6 : 0.7) + (n(u * 32, v * 32) - 0.5) * 0.06 - st;
      return [[g, g * 0.97, g * 0.9], (fl ? -0.2 : 0) + n(u * 32, v * 32) * 0.15];
    });
  },
  // floor tiles, a quarter metre, dirty grout, some cracked
  tile(S) {
    const rand = rng(113), n = noise2(64, 64, rand), dirt = noise2(6, 6, rand), crack = noise2(16, 16, rand);
    return surface(S, (u, v) => {
      const fu = (u * 8) % 1, fv = (v * 8) % 1, grout = Math.min(fu, 1 - fu, fv, 1 - fv) < 0.04;
      const alt = (Math.floor(u * 8) + Math.floor(v * 8)) % 2;
      const cr = Math.max(0, 1 - Math.abs(crack(u * 16, v * 16) - 0.5) * 50);
      const d = Math.max(0, dirt(u * 6, v * 6) - 0.45) * 0.4;
      const g = grout ? 0.3 : (alt ? 0.62 : 0.5) + (n(u * 64, v * 64) - 0.5) * 0.05 - d - cr * 0.15;
      return [[g * 1.02, g * 0.98, g * 0.88], grout ? -0.6 : -cr * 0.5];
    });
  },
  // a brick front, two storeys and two windows across: dark glass, one boarded up, one broken
  facade(S) {
    const rand = rng(127), n = noise2(64, 64, rand), tone = noise2(48, 24, rand), soot = noise2(3, 3, rand);
    return surface(S, (u, v) => {
      const hy = (1 - v) * 6, hs = hy % 3, x = u * 6, xs = x % 3, q = (hy >= 3 ? 2 : 0) + (x >= 3 ? 1 : 0);
      const so = Math.max(0, soot(u * 3, v * 3) - 0.5) * 0.4;
      if (xs > 0.75 && xs < 2.25 && hs > 0.95 && hs < 2.45) {
        // the window: a frame, then the glass or the boards
        const fx = Math.min(xs - 0.75, 2.25 - xs), fy = Math.min(hs - 0.95, 2.45 - hs);
        if (fx < 0.07 || fy < 0.07) return [[0.36, 0.34, 0.3], 0.2];
        if (q === 1) { const plank = Math.floor(hs * 5) % 2; const g = 0.3 + plank * 0.05 + (n(u * 64, v * 64) - 0.5) * 0.08; return [[g * 1.1, g * 0.85, g * 0.6], plank * 0.3]; }
        const shard = q === 2 && n(u * 64, v * 64) > 0.6;
        const g = shard ? 0.16 : 0.05 + (1 - fy) * 0.02;
        return [[g * 0.9, g, g * 1.25], -0.8];
      }
      if (xs > 0.62 && xs < 2.38 && hs > 0.78 && hs < 0.95) return [[0.44, 0.42, 0.38], 0.4];          // the sill
      const row = Math.floor(hy / 0.125), bx = (x + (row % 2) * 0.125) / 0.25, mortar = (hy % 0.125) < 0.018 || (bx % 1) < 0.07;
      const bt = tone(Math.floor(bx) * 0.37, row * 0.53);
      const g = mortar ? 0.3 : 0.36 + (bt - 0.5) * 0.12 + (n(u * 64, v * 64) - 0.5) * 0.05;
      const c = mortar ? [g, g * 0.97, g * 0.92] : [g * 1.25, g * 0.7, g * 0.55];
      return [c.map(x => x * (1 - so)), mortar ? -0.5 : 0.2 + bt * 0.2];
    });
  },
  // grain runs along v: growth rings wandering across, fine streaks, little dark pores
  wood(S) {
    const rand = rng(41), warp = noise2(8, 2, rand), streak = noise2(64, 4, rand), fine = noise2(128, 8, rand), pore = noise2(256, 16, rand), blot = noise2(4, 4, rand);
    return surface(S, (u, v) => {
      const w = warp(u * 8, v * 2) * 2.2 + blot(u * 4, v * 4) * 0.6;
      const ring = Math.pow(0.5 + 0.5 * Math.sin((u * 14 + w) * Math.PI * 2), 3);
      const st = streak(u * 64, v * 4), f = fine(u * 128, v * 8), pv = pore(u * 256, v * 16), p = Math.max(0, Math.min(1, (pv - 0.8) / 0.12));
      const g = 0.78 - ring * 0.14 - (st - 0.5) * 0.14 - (f - 0.5) * 0.08 - p * 0.06 + (blot(u * 4, v * 4) - 0.5) * 0.1;
      return [[g * 1.02, g * 0.97, g * 0.9], -ring * 0.45 + st * 0.3 + f * 0.2 - p * 0.2];
    });
  },
  // pebbled grain, a few creases and scuffs
  leather(S) {
    const rand = rng(43), a = noise2(48, 48, rand), b = noise2(96, 96, rand), crease = noise2(6, 6, rand), scuff = noise2(12, 12, rand);
    return surface(S, (u, v) => {
      const peb = a(u * 48, v * 48) * 0.6 + b(u * 96, v * 96) * 0.4;
      const cr = Math.max(0, 1 - Math.abs(crease(u * 6, v * 6) - 0.5) * 40);
      const sc = Math.max(0, scuff(u * 12, v * 12) - 0.7) * 2.5;
      const g = 0.8 + (peb - 0.5) * 0.22 - cr * 0.25 + sc * 0.25;
      return [g, peb * 0.6 - cr * 0.8];
    });
  },
  // brushed steel: fine lines along u, a few smudges
  brushed(S) {
    const rand = rng(47), line = noise2(4, 256, rand), line2 = noise2(8, 128, rand), smudge = noise2(4, 4, rand);
    return surface(S, (u, v) => {
      const l = line(u * 4, v * 256) * 0.6 + line2(u * 8, v * 128) * 0.4;
      const g = 0.82 + (l - 0.5) * 0.18 + (smudge(u * 4, v * 4) - 0.5) * 0.14;
      return [g, l * 0.4];
    });
  },
  // hand-forged iron: hammer dimples, pits and dark scale
  hammered(S) {
    const rand = rng(53), pits = noise2(128, 128, rand), scale = noise2(8, 8, rand);
    const dents = Array.from({ length: 90 }, () => [rand(), rand(), 0.03 + rand() * 0.05]);
    return surface(S, (u, v) => {
      let h = 0;
      for (const [x, y, r] of dents) {
        let dx = Math.abs(u - x), dy = Math.abs(v - y); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy);
        const d = (dx * dx + dy * dy) / (r * r); if (d < 1) h -= (1 - d) * (1 - d);
      }
      const p = pits(u * 128, v * 128) > 0.78 ? 1 : 0, sc = scale(u * 8, v * 8);
      const g = 0.78 + h * 0.08 - p * 0.25 - Math.max(0, sc - 0.6) * 0.5;
      return [[g, g * 0.97, g * 0.94], h * 0.7 - p * 0.4];
    });
  },
  // plain-woven wool: threads over and under, slubs in the yarn
  cloth(S) {
    const rand = rng(59), slub = noise2(32, 32, rand), fuzz = noise2(128, 128, rand), N = 48;
    return surface(S, (u, v) => {
      const fu = u * N, fv = v * N, cu = fu - Math.floor(fu), cv = fv - Math.floor(fv);
      const over = (Math.floor(fu) + Math.floor(fv)) % 2;
      const warp = Math.sin(cu * Math.PI), weft = Math.sin(cv * Math.PI);
      const h = over ? warp * (0.6 + 0.4 * weft) : weft * (0.6 + 0.4 * warp);
      const s = slub(u * 32, v * 32), f = fuzz(u * 128, v * 128);
      const g = 0.7 + h * 0.18 + (s - 0.5) * 0.14 + (f - 0.5) * 0.08;
      return [g, h + s * 0.3];
    });
  },
  // hair: strands along v
  hair(S) {
    const rand = rng(61), strand = noise2(96, 3, rand), fine = noise2(192, 6, rand), clump = noise2(12, 2, rand);
    return surface(S, (u, v) => {
      const s = strand(u * 96, v * 3), f = fine(u * 192, v * 6), c = clump(u * 12, v * 2);
      const g = 0.62 + (s - 0.5) * 0.4 + (f - 0.5) * 0.25 + (c - 0.5) * 0.2;
      return [g, s * 0.6 + f * 0.3 + c * 0.3];
    });
  },
  // a torch head: rags wound round and round, soaked in pitch and charred
  pitch(S) {
    const rand = rng(67), n = noise2(32, 32, rand), m = noise2(8, 8, rand);
    return surface(S, (u, v) => {
      const band = 0.5 + 0.5 * Math.sin((v * 9 + u * 1) * Math.PI * 2);   // one turn of rag per ninth, spiralling
      const g = 0.2 + band * 0.12 + (n(u * 32, v * 32) - 0.5) * 0.12 + (m(u * 8, v * 8) - 0.5) * 0.1;
      return [[g * 1.2, g * 0.95, g * 0.75], band * 0.8 + n(u * 32, v * 32) * 0.3];
    });
  },
};
const fieldCache = {};
function fieldOf(kind, S) { return fieldCache[kind + S] || (fieldCache[kind + S] = fields[kind](S)); }
// a colour texture and its normal map for one of the surfaces above, tiled `tile` times across the UVs
export function makeSurface(scene, kind, { tile = 1, tileV = tile, strength = 4, S = 256 } = {}) {
  const f = fieldOf(kind, S);
  const diffuse = toTexture(scene, kind + '-d', S, f.img), normal = toTexture(scene, kind + '-n', S, normalMap(S, f.height, strength));
  for (const t of [diffuse, normal]) { t.uScale = tile; t.vScale = tileV; }
  return { diffuse, normal };
}
// embers glowing in a torch head's rags (an emissive map: black, with orange flecks towards the top)
export function makeEmbers(scene) {
  const S = 128, rand = rng(71), n = noise2(48, 48, rand), m = noise2(8, 8, rand), img = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const e = Math.max(0, n(x / S * 48, y / S * 48) - 0.74) * 2.6 * Math.max(0, m(x / S * 8, y / S * 8) - 0.35) * 2, i = (y * S + x) * 4;
    img[i] = 255 * e; img[i + 1] = 110 * e; img[i + 2] = 30 * e; img[i + 3] = 255;
  }
  return toTexture(scene, 'embers', S, img);
}
// a round shield's face: planks with their grain, painted quarterly in the player's colour and a cream, a dark ring
// inside the rim, the paint worn through at the edges and along the plank seams (no colour: the bare inside)
export function makeShieldFace(scene, hex) {
  const S = 256, rand = rng(73), wear = noise2(16, 16, rand), chips = noise2(64, 64, rand), wood = fieldOf('wood', 256);
  const col = hex ? [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) : null;     // no colour: bare planks (the inside)
  const cream = [0.86, 0.78, 0.6], img = new Uint8ClampedArray(S * S * 4), height = new Float32Array(S * S);
  const P = 5;   // planks
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, du = u - 0.5, dv = v - 0.5, r = Math.hypot(du, dv) * 2;
    const pu = u * P, seam = Math.min(pu - Math.floor(pu), Math.ceil(pu) - pu) * 2;      // 0 at a seam
    const plank = Math.floor(pu);
    const wi = ((Math.floor((y + plank * 37) % S)) * S + Math.floor((x * 0.5 + plank * 61) % S)) * 4;
    const wg = wood.img[wi] / 255;
    const quarter = (du < 0) === (dv < 0);
    let paint = quarter ? col : cream;
    if (r > 0.82 && r < 0.88) paint = [0.12, 0.09, 0.07];                                 // painted ring
    const worn = wear(u * 16, v * 16) * 0.7 + chips(u * 64, v * 64) * 0.3;
    const bare = !col || worn + r * 0.25 + (seam < 0.08 ? 0.35 : 0) > 0.98 ? 1 : 0;
    const tone = 0.85 + (wg - 0.7) * 0.6;
    const c = bare ? [wg * 0.75, wg * 0.55, wg * 0.36] : paint.map(p => p * tone);
    const gap = seam < 0.025 ? 0.45 : 1, i = (y * S + x) * 4;
    img[i] = c[0] * 255 * gap; img[i + 1] = c[1] * 255 * gap; img[i + 2] = c[2] * 255 * gap; img[i + 3] = 255;
    height[y * S + x] = (seam < 0.025 ? -1 : 0) + (bare ? -0.25 : 0) + wood.height[wi / 4] * 0.15;
  }
  return { diffuse: toTexture(scene, 'shield-' + hex, S, img), normal: toTexture(scene, 'shieldn-' + hex, S, normalMap(S, height, 5)) };
}
