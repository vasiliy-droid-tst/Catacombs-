#!/usr/bin/env python3
"""Makes js/heads.js and img/*.webp: the heads of the three adventurers, from MakeHuman's free (CC0) human model.
   make-heads.py <folder with base.obj, targets/ and pack/ (MakeHuman's system asset pack)>
Needs numpy and Pillow. The faces are mixed from sliders below; they belong to nobody."""
import base64, json, os, sys
import numpy as np
from PIL import Image, ImageFilter

MH = sys.argv[1].rstrip('/') + '/'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
sm = lambda a, b, t: (lambda q: q * q * (3 - 2 * q))(np.clip((np.asarray(t, float) - a) / (b - a), 0, 1))

FACE = {
    'm': dict(macro=[('macrodetails/caucasian-male-young', 1), ('macrodetails/universal-male-young-averagemuscle-averageweight', .5), ('macrodetails/universal-male-young-maxmuscle-averageweight', .5)],
              mix={'head/head-square': .3, 'head/head-age-incr': .3, 'chin/chin-prominent-incr': .25, 'chin/chin-width-incr': .3, 'eyebrows/eyebrows-trans-down': .35, 'eyebrows/eyebrows-trans-forward': .35,
                   'cheek/*-cheek-bones-incr': .4, 'nose/nose-hump-incr': .25, 'nose/nose-point-down': .15, 'nose/nose-scale-horiz-incr': .1, 'neck/neck-scale-horiz-incr': .3, 'eyes/*-eye-height2-decr': .15},
              eye=(0, .782, .106), k=.107, skin='young_caucasian_male/young_lightskinned_male_diffuse.png', tint=(.93, .85, .8), hair='short02', ramp=((.05, .03, .02), (.21, .13, .08), (.46, .31, .2)),
              brow='eyebrow012', lash='eyelashes01', eyes='brownlight_eye.png', low=.585),
    'f': dict(macro=[('macrodetails/caucasian-female-young', 1), ('macrodetails/universal-female-young-averagemuscle-averageweight', 1)],
              mix={'head/head-oval': .35, 'eyes/*-eye-scale-incr': .35, 'eyes/*-eye-corner2-up': .3, 'mouth/mouth-upperlip-volume-incr': .35, 'mouth/mouth-lowerlip-volume-incr': .4, 'mouth/mouth-angles-up': .35,
                   'nose/nose-scale-horiz-decr': .35, 'nose/nose-point-up': .3, 'nose/nose-volume-decr': .3, 'cheek/*-cheek-bones-incr': .35, 'chin/chin-width-decr': .3, 'eyebrows/eyebrows-trans-up': .15},
              eye=(0, .772, .1), k=.1095, skin='young_caucasian_female/young_lightskinned_female_diffuse.png', tint=(1, .93, .9), hair='braid01', ramp=((.10, .03, .015), (.36, .13, .055), (.78, .38, .2)),
              brow='eyebrow010', lash='eyelashes02', eyes='green_eye.png', low=.395),
    'd': dict(macro=[('macrodetails/caucasian-male-young', .55), ('macrodetails/caucasian-male-old', .45), ('macrodetails/universal-male-young-maxmuscle-maxweight', .55), ('macrodetails/universal-male-old-averagemuscle-averageweight', .45)],
              mix={'head/head-square': .5, 'head/head-scale-horiz-incr': .5, 'head/head-fat-incr': .25, 'chin/chin-width-incr': .8, 'eyebrows/eyebrows-trans-down': .5, 'eyebrows/eyebrows-trans-forward': .9, 'eyebrows/eyebrows-angle-down': .3,
                   'cheek/*-cheek-bones-incr': .8, 'cheek/*-cheek-volume-incr': .5, 'nose/nose-scale-horiz-incr': 1.1, 'nose/nose-scale-depth-incr': .8, 'nose/nose-hump-incr': .8, 'nose/nose-point-down': .3, 'nose/nose-volume-incr': .9, 'neck/neck-scale-horiz-incr': 1.0, 'eyes/*-eye-height2-decr': .3},
              eye=(0, .800, .132), k=.122, skin='middleage_caucasian_male/middleage_lightskinned_male_diffuse.png', tint=(.98, .84, .78), hair='short02', ramp=((.16, .045, .015), (.44, .16, .05), (.80, .40, .16)),
              brow='eyebrow012', lash='eyelashes01', eyes='blue_eye.png', low=.585),
}

def load(p):
    v, vt, f, g = [], [], [], None
    for l in open(p, errors='replace'):
        s = l.split()
        if not s: continue
        if s[0] == 'v': v.append([float(x) for x in s[1:4]])
        elif s[0] == 'vt': vt.append([float(x) for x in s[1:3]])
        elif s[0] == 'g': g = s[1]
        elif s[0] == 'f': f.append((g, [(int(a.split('/')[0]) - 1, int(a.split('/')[1]) - 1) for a in s[1:]]))
    return np.array(v), np.array(vt), f

def target(n, name):
    o = np.zeros((n, 3))
    for l in open(MH + 'targets/' + name + '.target'):
        s = l.split()
        if l[0] != '#' and len(s) == 4: o[int(s[0])] = [float(x) for x in s[1:]]
    return o

def fit(clo, v):          # a piece made for the human (hair, lashes, eyes) put onto this one
    s, out, on = {}, [], False
    for l in open(clo, errors='replace'):
        w = l.split()
        if not w or w[0][0] == '#': continue
        if w[0] in ('x_scale', 'y_scale', 'z_scale'): i = 'xyz'.index(w[0][0]); s[i] = abs(v[int(w[1])][i] - v[int(w[2])][i]) / float(w[3])
        elif w[0] == 'verts': on = True
        elif not w[0].lstrip('-').isdigit(): on = on and w[0] not in ('faces', 'weights', 'delete_verts')
        elif on and len(w) == 1: out.append(v[int(w[0])])
        elif on and len(w) >= 9:
            a, b = [int(x) for x in w[:3]], [float(x) for x in w[3:9]]
            out.append(b[0] * v[a[0]] + b[1] * v[a[1]] + b[2] * v[a[2]] + np.array([b[3] * s.get(0, 1), b[4] * s.get(1, 1), b[5] * s.get(2, 1)]))
    return np.array(out)

class Piece:               # triangles with their own pictures: welded corners share a normal, seams in the picture split them
    def __init__(s): s.p, s.uv, s.w, s.key, s.tri, s.nrm = [], [], [], {}, [], None
    def add(s, P, UV, faces, tag, wt=None):
        for q in faces:
            ids = []
            for a, t in q:
                k = (tag, a, t)
                if k not in s.key: s.key[k] = len(s.p); s.p.append(P[a]); s.uv.append(UV[t]); s.w.append(0 if wt is None else wt[a])
                ids.append(s.key[k])
            for i in range(1, len(ids) - 1): s.tri.append((ids[0], ids[i], ids[i + 1]))
    def normals(s, weld=True):
        P, T = np.array(s.p), np.array(s.tri); N = np.zeros_like(P)
        fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        for c in range(3): np.add.at(N, T[:, c], fn)
        q = {}
        for i, p in enumerate(np.round(P, 5)): q.setdefault(tuple(p), []).append(i)
        for l in q.values(): N[l] = N[l].sum(0)
        s.nrm = N / np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True))
    def pack(s):
        P, UV, W = np.array(s.p), np.array(s.uv), np.array(s.w, float)
        lo, hi = P.min(0), P.max(0)
        b = lambda a: base64.b64encode(a.tobytes()).decode()
        return dict(n=len(P), lo=[round(float(x), 5) for x in lo], sz=[round(float(x), 5) for x in hi - lo],
                    p=b(np.round((P - lo) / (hi - lo) * 65535).astype('<u2')), m=b(np.round(s.nrm * 127).astype('i1')),
                    t=b(np.round(np.clip(UV, 0, 1) * 65535).astype('<u2')), w=b(np.round(np.clip(W, 0, 1) * 255).astype('u1')), i=b(np.array(s.tri)[:, ::-1].astype('<u2')))

# her dress, as in avatar.js: the skin of her chest follows it from just inside
def profile(keys):
    def f(t):
        for (t0, r0), (t1, r1) in zip(keys, keys[1:]):
            if t <= t1: return r0 + (r1 - r0) * float(sm(t0, t1, t))
        return keys[-1][1]
    return f
dress = profile([[0, .104], [.1, .158], [.28, .166], [.45, .142], [.7, .122], [1, .17]])
def bump(x, y, z, cx, cy, cz, r): d = np.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / r; return 0 if d >= 1 else (1 - d * d) ** 2
def bust(x, Y, z): a = abs(x); return (.046 * bump(a, Y, z, .064, .38, .16, .08) + .012 * bump(a, Y, z, .03, .4, .16, .05)) * float(sm(-.02, .06, z))
def on_dress(p, out=-.003):
    x, Y, z = p; ph = np.arctan2(x, z / .66); R = dress((.56 - Y) / .56) + out; X, Z = R * np.sin(ph), R * np.cos(ph)
    return np.array([X, Y, (Z + bust(X, Y, Z)) * .66])

def strands(n, f):             # leaves out the loose single hairs round the edges (parts of 28 to 36 faces)
    par = list(range(n))
    def top(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    for _, q in f:
        for a in q[1:]: par[top(a[0])] = top(q[0][0])
    c = {}
    for _, q in f: c[top(q[0][0])] = c.get(top(q[0][0]), 0) + 1
    return [(g, q) for g, q in f if not 28 <= c[top(q[0][0])] <= 36]

def grey(im): a = np.asarray(im.convert('RGB'), float) / 255; return a @ np.array([.3, .59, .11])
def noise(h, w, n, seed):
    r = np.random.default_rng(seed); a = Image.fromarray((r.random((max(2, h // n[0]), max(2, w // n[1]))) * 255).astype('u1')); return np.asarray(a.resize((w, h), Image.BICUBIC), float) / 255

base, BT, BF = load(MH + 'base.obj')
out = {}
os.makedirs(ROOT + 'img', exist_ok=True)
for sex, C in FACE.items():
    v = base.copy()
    for n, k in C['macro']: v += k * target(len(v), n)
    for n, k in C['mix'].items():
        for nn in ([n.replace('*', 'l'), n.replace('*', 'r')] if '*' in n else [n]): v += k * target(len(v), nn)
    grp = {}
    for g, q in BF: grp.setdefault(g, []).append(q)
    centre = lambda g: v[sorted({a for q in grp[g] for a, _ in q})].mean(0)
    el, er = centre('joint-l-eye'), centre('joint-r-eye'); eye = (el + er) / 2
    # into the game: metres, the wearer's left at -x, measured from the torso's joint; faces turn round with the mirror
    E, k = np.array(C['eye']), C['k']
    G = lambda P: np.column_stack([-(P[:, 0] - eye[0]) * k + E[0], (P[:, 1] - eye[1]) * k + E[1], (P[:, 2] - eye[2]) * k + E[2]])
    REL = v - eye
    shut = target(len(v), 'x/eye-left-closure') + target(len(v), 'x/eye-right-closure')
    lid = np.clip(-shut[:, 1] / .159, 0, 1)
    gp = G(v)
    U = lambda q: BT[q[0][1]]
    ishead = lambda q: .641 < U(q)[0] < .995 and .149 < U(q)[1] < .819
    isbody = lambda q: .215 < U(q)[0] < .547 and .72 < U(q)[1] < .975
    lowY = lambda q: min(gp[a][1] for a, _ in q)
    head = [q for q in grp['body'] if ishead(q) and lowY(q) > .3]
    chest = [q for q in grp['body'] if isbody(q) and lowY(q) > C['low'] and max(abs(gp[a][0]) for a, _ in q) < (.19 if sex == 'f' else .11)]
    hood = sex == 'm'
    if hood: head = [q for q in head if not (np.mean([REL[a][2] for a, _ in q]) < -1.0 and np.mean([REL[a][1] for a, _ in q]) > -.7)]      # under his hood nobody sees the back of the head
    gp2 = gp.copy(); gp2[:, 1] -= .05 * sm(.075, .16, np.abs(gp[:, 0])) * sm(.5, .56, gp[:, 1]) * (gp[:, 1] < .68)      # the shoulders stay under the clothes
    if sex == 'f':
        for a in {a for q in head + chest for a, _ in q}:
            Y = gp[a][1]; ph = abs(np.arctan2(gp[a][0], gp[a][2])); edge = .43 + .125 * min(1, (ph / 1.2) ** 2); t = float(sm(edge + .07, edge + .004, Y)) * float(sm(.6, .575, Y))
            if t > 0: gp2[a] = gp2[a] * (1 - t) + on_dress(np.array([gp[a][0], min(Y, .558), gp[a][2]]), -.01 + .012 * float(sm(edge - .006, edge + .008, Y))) * t
        chest = [q for q in chest if max(gp[a][1] - (.43 + .125 * min(1, (abs(np.arctan2(gp[a][0], gp[a][2])) / 1.2) ** 2)) for a, _ in q) > -.012]
    HS = 448 if sex == 'd' else 704       # how big the hair's picture is (his great beard has its own, beside it)
    # ---- the skin's picture: head on the left, neck and chest top right, an eye bottom right
    S = 1024; atlas = Image.new('RGB', (S, S), (200, 150, 120))
    src = Image.open(MH + 'pack/skins/' + C['skin']).convert('RGB'); w0 = src.width
    boxes = {'head': ((.641, .149, .995, .819), (0, 0, 540, 1024)), 'chest': ((.215, .72, .547, .975), (548, 0, 476, 366))}
    uv = np.zeros_like(BT)
    for n, ((u0, v0, u1, v1), (x, y, w, h)) in boxes.items():
        im = src.crop((round(u0 * w0), round((1 - v1) * w0), round(u1 * w0), round((1 - v0) * w0))).resize((w, h), Image.LANCZOS); atlas.paste(im, (x, y))
        m = (BT[:, 0] >= u0 - .002) & (BT[:, 0] <= u1 + .002) & (BT[:, 1] >= v0 - .002) & (BT[:, 1] <= v1 + .002)
        uv[m] = np.column_stack([(x + (BT[m, 0] - u0) / (u1 - u0) * w) / S, 1 - (y + (v1 - BT[m, 1]) / (v1 - v0) * h) / S])
    A = np.asarray(atlas, float) / 255 * np.array(C['tint'])
    # where on the face each dot of the picture lies, to paint by: x, y, z from between the eyes (in the model's units)
    M = np.full((S, S, 3), 99.)
    for q in head + chest:
        for i in range(1, len(q) - 1):
            T = [q[0], q[i], q[i + 1]]; P2 = np.array([[uv[t][0] * S, (1 - uv[t][1]) * S] for _, t in T]); R = np.array([REL[a] for a, _ in T])
            x0, y0 = np.floor(P2.min(0)).astype(int) - 1; x1, y1 = np.ceil(P2.max(0)).astype(int) + 1
            X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); d = (P2[1, 1] - P2[2, 1]) * (P2[0, 0] - P2[2, 0]) + (P2[2, 0] - P2[1, 0]) * (P2[0, 1] - P2[2, 1])
            if abs(d) < 1e-9: continue
            a = ((P2[1, 1] - P2[2, 1]) * (X + .5 - P2[2, 0]) + (P2[2, 0] - P2[1, 0]) * (Y + .5 - P2[2, 1])) / d; b = ((P2[2, 1] - P2[0, 1]) * (X + .5 - P2[2, 0]) + (P2[0, 0] - P2[2, 0]) * (Y + .5 - P2[2, 1])) / d; c = 1 - a - b
            ok = (a > -.15) & (b > -.15) & (c > -.15) & (X >= 0) & (Y >= 0) & (X < S) & (Y < S)
            M[Y[ok], X[ok]] = a[ok, None] * R[0] + b[ok, None] * R[1] + c[ok, None] * R[2]
    mx, my, mz = np.abs(M[..., 0]), M[..., 1], M[..., 2]
    def paint(mask, col, k): globals()['A'] = A * (1 - (mask * k)[..., None]) + A * np.array(col) * (mask * k)[..., None]
    blob = lambda cx, cy, rx, ry: np.exp(-(((mx - cx) / rx) ** 2 + ((my - cy) / ry) ** 2)) * (mz > -.4)
    if sex == 'f':
        paint(blob(0, -.62, .2, .085) * (mz > .1), (.93, .55, .55), .75)          # lips
        paint(blob(.42, -.36, .2, .16), (1, .8, .78), .6)                           # cheeks
        paint(blob(.33, .1, .17, .06), (.72, .58, .55), .7)                         # upper lids
        flat = sm(-2.5, -2.9, my) * (my > -9); A = A * (1 - flat[..., None]) + np.array([.86, .68, .57]) * flat[..., None]      # plain skin at the neckline
    else:
        paint(blob(.33, .1, .2, .07), (.75, .65, .62), .6)
        paint(sm(-.42, -.6, my) * sm(-1.6, -1.2, my) * (my > -2) * (my < 0), (.62, .5, .45), .8)   # the shadow of the beard
    paint((sm(-.95, -1.3, my) * sm(-.2, .3, mz) * sm(-2.4, -1.6, my)) * (my > -5), (.75, .66, .64), .6)   # under the chin
    im = Image.fromarray((np.clip(A, 0, 1) * 255).astype('u1'))
    ey = Image.open(MH + 'pack/eyes/materials/' + C['eyes']).convert('RGB').resize((400, 400), Image.LANCZOS); im.paste(ey, (584, 600))
    im.save(ROOT + f'img/face-{sex}.webp', quality=88, method=6)
    # ---- the meshes
    skin = Piece(); skin.add(gp2, uv, [q[::-1] for q in head + chest], 'b', lid); skin.normals()
    eyes = Piece(); eo, et, ef = load(MH + 'pack/eyes/low-poly/low-poly.obj') if False else (None, None, None)
    def piece(p, obj, clo, boxuv, dst, shutw=False):
        ov, ot, of = load(obj); of = strands(len(ov), of) if 'braid' in obj else of; P = fit(clo, v); assert len(P) == len(ov), (obj, len(P), len(ov))
        x, y, w, h = boxuv; T = np.column_stack([(x + ot[:, 0] * w) / S, 1 - (y + (1 - ot[:, 1]) * h) / S])
        W = None
        if shutw: W = np.clip(-(fit(clo, v + shut) - P)[:, 1] / .15, 0, 1)
        dst.add(G(P), T, [q[::-1] for _, q in of], obj, W); return P
    piece(eyes, MH + 'pack/eyes/low-poly/low-poly.obj', MH + 'pack/eyes/low-poly/low-poly.mhclo', (584, 600, 400, 400), eyes); eyes.normals()
    hair = Piece(); H = MH + f"pack/hair/{C['hair']}/{C['hair']}"
    fold = lambda n, d: (MH + f'pack/{d}/{n}/{n}.obj', MH + f'pack/{d}/{n}/{n}.mhclo')
    piece(hair, H + '.obj', H + '.mhclo', (0, 0, HS, HS), hair)
    piece(hair, *fold(C['brow'], 'eyebrows'), (704, 0, 320, 320), hair)
    piece(hair, *fold(C['lash'], 'eyelashes'), (704, 330, 320, 320), hair, True)
    if sex == 'f':        # her braid, made to hang down the back, comes forward over the left shoulder instead
        P = np.array(hair.p); path = [np.array(q) for q in ((0, .668, -.088), (-.055, .652, -.078), (-.1, .632, -.03), (-.112, .612, .03))]
        for Y, X in ((.575, -.108), (.53, -.1), (.48, -.094), (.43, -.09), (.38, -.086), (.33, -.082), (.28, -.078), (.23, -.076)):
            z0 = .1; q = on_dress(np.array([X, Y, z0]), .0)
            for _ in range(6): z0 *= 1; ph = np.arcsin(np.clip(X / max(.09, dress((.56 - min(Y, .55)) / .56)), -.98, .98)); q = on_dress(np.array([np.sin(ph), min(Y, .55), np.cos(ph) * .66]), .0)
            path.append(np.array([X, Y, max(.05, q[2]) + .03]))
        path = np.array(path); seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        at = lambda d: np.array([np.interp(d, seg, path[:, c]) for c in range(3)])
        for i in np.where(P[:, 1] < .67)[0]:
            if P[i][2] > .0: continue
            d = .67 - P[i][1]; c0 = np.array([-.004, P[i][1], -.1]); r = P[i] - c0; c = sum(at(max(0, d + e)) for e in (-.03, -.015, 0, .015, .03)) / 5; tg = at(d + .02) - at(max(0, d - .02)); tg /= np.linalg.norm(tg)
            away = np.array([c[0], 0, c[2] + .01]); away -= tg * away.dot(tg); away /= np.linalg.norm(away); side = np.cross(tg, away)
            on = float(sm(0, .035, d)); size = .8 + .2 * (1 - on); new = c + (-r[2]) * size * away + r[0] * size * side; P[i] = P[i] * (1 - on) + new * on
        hair.p = list(P)
    hair.normals()
    # ---- hair, brows, lashes and beard in one see-through picture
    hp = Image.open(H + '_diffuse.png').convert('RGBA').resize((HS, HS), Image.LANCZOS); g = grey(hp)
    al = np.asarray(hp)[..., 3] / 255; g = np.clip(g / max(1e-6, np.percentile(g[al > .5], 97 if sex != 'f' else 99.7)), 0, 1); r0, r1, r2 = [np.array(c) for c in C['ramp']]
    ramp = lambda g: np.where((g < .5)[..., None], r0 + (r1 - r0) * (g * 2)[..., None], r1 + (r2 - r1) * (g * 2 - 1)[..., None])
    HA = np.zeros((S, S, 4)); HA[..., :3] = r1 * .8
    col = ramp(g ** .8 if sex != 'f' else .2 + .5 * (g * .85) ** .7); W1 = (al > .8).astype(float); im8 = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(9))
    near = np.dstack([np.asarray(im8(col[..., c] * W1), float) for c in range(3)]) / np.maximum(1, np.asarray(im8(W1), float))[..., None]
    HA[:HS, :HS, :3] = np.where((al > .8)[..., None], col, np.where((np.asarray(im8(W1)) > 3)[..., None], near, r1 * .7)); HA[:HS, :HS, 3] = al
    for n, d, y, col, gain in ((C['brow'], 'eyebrows', 0, r1 * .55 if sex == 'm' else r1 * .75, 1.0 if sex != 'd' else 1.6), (C['lash'], 'eyelashes', 330, np.array([.05, .03, .025]), .9 if sex != 'f' else 1.0)):
        a = np.asarray(Image.open(MH + f'pack/{d}/{n}/{n}.png').convert('RGBA').resize((320, 320), Image.LANCZOS), float)[..., 3] / 255
        HA[y:y + 320, 704:, :3] = col; HA[y:y + 320, 704:, 3] = np.clip(a * gain, 0, 1)
    if sex != 'f':
        # the beard: four thin layers over the jaw, each with fewer, longer hairs than the one below. In the picture a
        # strip each; across: round the jaw, down: from bare (top) over thinning edge to full
        BW, BH, n = 1024, 80, 4
        for L in range(n):
            st = noise(BH, BW, (26, 3), 5 + L) * .6 + noise(BH, BW, (40, 7), 50 + L) * .4; st = (st - st.min()) / (st.max() - st.min())
            d = np.linspace(0, 1, BH)[:, None]; dens = sm(.0, .42, d) * (1.25 - .23 * L)
            y = 704 + L * BH; HA[y:y + BH, :, 3] = np.clip((dens - st) * 6 + .5, 0, 1) * (d > .03); HA[y:y + BH, :, :3] = ramp(np.clip(.2 + .5 * st + .08 * L, 0, 1))
        def mask(p):
            x, y, z = abs(p[0]), p[1], p[2]
            top = np.interp(x, [0, .2, .36, .5, .66, .76, .9], [-.53, -.54, -.62, -.64, -.5, -.12, .05])
            m = float(sm(top + .06, top - .3, y)) * float(sm(-1.34, -1.1, y + .25 * max(0, .2 - z))) * float(sm(-.35, -.1, z)) * (1 - float(sm(.98, 1.05, x)))
            lips = np.hypot(x / .27, (y + .735) / .085); return m * float(sm(.95, 1.35, lips)), top
        B = [q for q in head if max(mask(REL[a])[0] for a, _ in q) > .02]
        beard = Piece()
        N = {}
        for q in B:
            P = [REL[a] for a, _ in q]; c = np.cross(P[1] - P[0], P[2] - P[0])
            for a, _ in q: N[a] = N.get(a, 0) + c
        for L in range(n):
            P, T = {}, {}
            for a in N:
                m, top = mask(REL[a]); nn = N[a] / np.linalg.norm(N[a]); x, y, z = REL[a]
                full = float(sm(-.7, -1.05, y)) * float(sm(.1, .5, z)); thick = (.035 + .13 * full + .03 * float(sm(.2, .05, abs(x))) * float(sm(-.75, -.6, y))) * m
                P[a] = v[a] + nn * (.006 + thick * (L / (n - 1))) + np.array([0, -.10 * full * m * (L / (n - 1)) ** 1.5, 0])
                deep = np.clip((top - y) / .9, 0, 1); q2 = (.42 * m if m < .999 else .42 + .55 * deep)
                T[a] = [np.arctan2(x, z + .35) / 3.4 + .5, 1 - (704 + BH * (L + np.clip(q2, .02, .97))) / S]
            keys = list(P); ix = {a: i for i, a in enumerate(keys)}
            beard.add(G(np.array([P[a] for a in keys])), np.array([T[a] for a in keys]), [[(ix[a], ix[a]) for a, _ in q][::-1] for q in B], L)
        beard.normals(); o = len(hair.p)
        if sex == 'd':
            # his great beard: one mass of hair from ear to ear, lying on the chest and running out in locks; two long
            # plaits before it and a moustache over it. Its picture: strands from the root (top) to the thin ends
            w, h, x0 = 256, 704, 448; st = noise(h, w, (90, 3), 71) * .5 + noise(h, w, (150, 8), 72) * .5; st = (st - st.min()) / (st.max() - st.min()); d = np.linspace(0, 1, h)[:, None]
            HA[:h, x0:x0 + w, :3] = ramp(np.clip(.10 + .78 * st - .12 * sm(.12, 0, d), 0, 1)); HA[:h, x0:x0 + w, 3] = np.clip((1.25 - 1.1 * sm(.80, 1, d) - st * .5) * 3, 0, 1)
            uvb = lambda a, b: [(x0 + 4 + np.clip(a, 0, 1) * (w - 8)) / S, 1 - (4 + np.clip(b, 0, 1) * (h - 8)) / S]
            def lay(P, UV, tag):       # a sheet of rows x columns
                r, c = P.shape[:2]; F = [[(i * c + j, i * c + j), (i * c + j + 1, i * c + j + 1), ((i + 1) * c + j + 1, (i + 1) * c + j + 1), ((i + 1) * c + j, (i + 1) * c + j)] for i in range(r - 1) for j in range(c - 1)]
                beard.add(P.reshape(-1, 3), UV.reshape(-1, 2), F, tag)
            ky = lambda t, K, j: np.interp(t, [q[0] for q in K], [q[j] for q in K])
            K = [(0, .690, .108, .110, .035), (.12, .655, .118, .150, .03), (.3, .585, .122, .190, .045), (.5, .500, .112, .226, .07), (.7, .415, .092, .246, .10), (.86, .345, .064, .250, .13), (1, .285, .030, .244, .17)]      # how far down: height, half its width, front, sides
            R, Cn = 20, 33; P = np.zeros((R, Cn, 3)); T = np.zeros((R, Cn, 2))
            for i in range(R):
                t = i / (R - 1)
                for j in range(Cn):
                    u = j / (Cn - 1) * 2 - 1; a = u * 1.62; lock = .5 + .5 * np.cos(u * 21 + 1.5 * np.sin(t * 4 + u * 2)); n = sm(.0, .25, t)
                    x = np.sin(a) * ky(t, K, 2) * (1 + .05 * lock * n); z = ky(t, K, 4) + (ky(t, K, 3) - ky(t, K, 4)) * max(0, np.cos(a)) ** .8 + .012 * lock * n * (1 - t * .3)
                    P[i, j] = (x, ky(t, K, 1) - .035 * n * (1 - abs(u)) * t - .03 * t * lock + .10 * (1 - n) * abs(u) ** 2.2 , z); T[i, j] = uvb(j / (Cn - 1), t)
            lay(P, T, 'great')
            def rope(path, rad, plait, tag, n=26, m=9, v0=.05, v1=.8):
                path = np.array(path, float); q = np.linspace(0, len(path) - 1, n); C3 = np.column_stack([np.interp(q, range(len(path)), path[:, c]) for c in range(3)])
                for _ in range(3): C3[1:-1] = (C3[:-2] + 2 * C3[1:-1] + C3[2:]) / 4
                P = np.zeros((n, m, 3)); T = np.zeros((n, m, 2))
                for i in range(n):
                    tg = C3[min(n - 1, i + 1)] - C3[max(0, i - 1)]; tg /= np.linalg.norm(tg); f = np.array([0, 0, 1.]); f -= tg * f.dot(tg); f /= np.linalg.norm(f); s = np.cross(tg, f); t = i / (n - 1)
                    for j in range(m):
                        a = j / (m - 1) * 2 * np.pi; r = np.interp(t, *rad) * (1 + (.20 * np.cos(2 * a + t * plait * 2 * np.pi) + .12 * abs(np.sin(t * plait * np.pi + a)) if plait else .08 * np.cos(4 * a)))
                        P[i, j] = C3[i] + (f * np.cos(a) + s * np.sin(a)) * r; T[i, j] = uvb(.15 + .7 * abs(j / (m - 1) * 2 - 1), v0 + (v1 - v0) * ((t * plait) % 1 if plait else t) * (.6 if plait else 1))
                lay(P, T, tag)
            for s in (-1, 1):
                rope([(s * .060, .662, .165), (s * .072, .62, .204), (s * .072, .54, .236), (s * .066, .45, .262), (s * .060, .37, .272), (s * .056, .30, .268)], ([0, .12, .8, .9, 1], [.012, .021, .017, .012, .017]), 5, 'plait%d' % s)
                rope([(s * .004, .727, .163), (s * .028, .722, .172), (s * .056, .700, .162), (s * .078, .664, .148), (s * .088, .625, .150), (s * .086, .592, .168)], ([0, .25, .6, 1], [.010, .017, .013, .003]), 0, 'tache%d' % s, 18, 9, .05, .95)
            beard.normals()
        hair.p += beard.p; hair.uv += beard.uv; hair.w += beard.w; hair.tri += [tuple(i + o for i in t) for t in beard.tri]; hair.nrm = np.vstack([hair.nrm, beard.nrm])
    Image.fromarray((np.clip(HA, 0, 1) * 255).astype('u1'), 'RGBA').save(ROOT + f'img/hair-{sex}.webp', quality=86, method=6, exact=True)       # (exact: keeps the colour under what is see-through)
    ge = G(np.array([er, el]))        # game's left is the model's left mirrored
    out[sex] = dict(skin=skin.pack(), eyes=eyes.pack(), hair=hair.pack(), eyeL=[round(float(x), 4) for x in G(np.array([el]))[0]], eyeR=[round(float(x), 4) for x in G(np.array([er]))[0]])
    print(sex, 'skin', len(skin.tri), 'eyes', len(eyes.tri), 'hair', len(hair.tri), 'triangles', out[sex]['eyeL'])
open(ROOT + 'js/heads.js', 'w').write('// Made by tools/make-heads.py from MakeHuman\'s free (CC0) human model: the adventurers\' heads.\nexport const HEADS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print(os.path.getsize(ROOT + 'js/heads.js') // 1024, 'kB', {f: os.path.getsize(ROOT + 'img/' + f) // 1024 for f in os.listdir(ROOT + 'img')})
