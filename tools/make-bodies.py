#!/usr/bin/env python3
# Makes the monsters' bodies: js/bodies.js (one shared mesh of a man: triangles, picture places and how each point follows
# the bones; then the shape of every kind) and img/body-<kind>.webp (its skin with the clothes painted on). The bodies come
# from MakeHuman (http://www.makehumancommunity.org, CC0: free for any use), mixed, bent onto the game's joints and thinned.
#   tools/make-bodies.py <makehuman folder> [kind,kind…]     needs numpy and Pillow
import sys, json, base64, heapq, os
import numpy as np
from PIL import Image
MH = sys.argv[1].rstrip('/') + '/'; sys.path.insert(0, MH)
from mhlib import load, target as _target
target = lambda n, name: _target(np.zeros((n, 3)), name)
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..') + '/'
ONLY = sys.argv[2].split(',') if len(sys.argv) > 2 else None
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
S = 1024
# ---- the game's joints at rest, arms hanging (skeleton.js, jointsFor); in the body's file the arms are held out by ARM
BONES = ['hips', 'torso', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'clavR', 'armR', 'foreR', 'hipL', 'kneeL', 'ankleL', 'toeL', 'hipR', 'kneeR', 'ankleR', 'toeR', 'jaw', 'wristL', 'wristR']
ARM = .72
FROM = {'hips': ['root', 'pelvis.', 'spine05'], 'torso': ['spine04', 'spine03'], 'chest': ['spine02', 'spine01', 'breast'], 'neck': ['neck0'], 'jaw': ['jaw', 'special04', 'oris02', 'oris01', 'oris06.', 'oris07', 'tongue'],
        'clav': ['clavicle', 'shoulder01'], 'arm': ['upperarm'], 'fore': ['lowerarm'], 'wrist': ['wrist', 'metacarpal', 'finger'], 'hip': ['upperleg'], 'knee': ['lowerleg'], 'ankle': ['foot'], 'toe': ['toe']}
base, BT, BF = load(MH + 'base.obj'); NV = 13380
rig = json.load(open(MH + 'rigs/default.mhskel')); wt = json.load(open(MH + 'rigs/default_weights.mhw'))['weights']
F = [q for g, q in BF if g == 'body']
W = np.zeros((len(base), len(BONES)))
for b, l in wt.items():
    k = next((k for k, v in FROM.items() if any(b.startswith(s) for s in v)), 'head')
    if k in ('clav', 'arm', 'fore', 'wrist', 'hip', 'knee', 'ankle', 'toe'): k += 'L' if b.endswith('.L') else 'R'
    for i, w in l: W[i, BONES.index(k)] += w
W /= np.maximum(1e-9, W.sum(1, keepdims=True)); BI = {b: i for i, b in enumerate(BONES)}

def vnoise(P, f, seed=0):          # soft 3D noise, 0..1
    q = P * f + seed * 17.3; i = np.floor(q).astype(np.int64); t = q - i; t = t * t * (3 - 2 * t); o = 0
    for c in range(8):
        d = np.array([c & 1, c >> 1 & 1, c >> 2 & 1]); k = i + d; h = (k[..., 0] * 73856093) ^ (k[..., 1] * 19349663) ^ (k[..., 2] * 83492791) ^ (seed * 2654435)
        h = ((h * 1103515245 + 12345) >> 8 & 0xffff) / 65535.; o = o + h * np.prod(np.where(d, t, 1 - t), -1)
    return o
fbm = lambda P, f, s=0: (vnoise(P, f, s) * .5 + vnoise(P, f * 2.1, s + 1) * .3 + vnoise(P, f * 4.3, s + 2) * .2)

def macro(age, muscle, weight, race='caucasian', sex='male'):
    v = base.copy()
    def lv(x): return [('min', 1 - 2 * x), ('average', 2 * x)] if x <= .5 else [('average', 2 - 2 * x), ('max', 2 * x - 1)]
    for a, ka in (('young', 1 - age), ('old', age)):
        if ka <= 0: continue
        v += ka * target(len(v), f'macrodetails/{race}-{sex}-{a}')
        for m, km in lv(muscle):
            for w, kw in lv(weight):
                if km * kw > 0: v += ka * km * kw * target(len(v), f'macrodetails/universal-{sex}-{a}-{m}muscle-{w}weight')
    return v

def shape(K):
    v = macro(*K['macro'], sex=K.get('sex', 'male'))
    for n, k in K.get('mix', {}).items():
        for nn in ([n.replace('*', 'l'), n.replace('*', 'r')] if '*' in n else [n]): v += k * target(len(v), nn)
    J = lambda n, e='head': v[rig['joints'][rig['bones'][n][e]]].mean(0)
    # curl the fingers (about the hand's own width), before anything is moved
    for s in 'LR':
        c = K.get('curl', {}).get(s, .35)
        for f in range(1, 6):
            for j in range(1, 4):
                n = f'finger{f}-{j}.{s}'; h, t = J(n), J(n, 'tail'); ax = np.cross(t - h, J('finger3-1.' + s) - J('wrist.' + s)) if f == 1 else J(f'finger5-1.{s}') - J(f'finger2-1.{s}')
                ax = ax / np.linalg.norm(ax); a = c * (.5 if f == 1 else 1) * (1 if s == 'R' else 1) * (-1 if f != 1 else 1) * (1 if s == 'L' else -1)
                m = np.zeros(len(v))
                for jj in range(j, 4):
                    for i, w in wt[f'finger{f}-{jj}.{s}']: m[i] += w
                m = np.minimum(1, m)[:, None]; d = v - h; r = d * np.cos(a) + np.cross(ax, d) * np.sin(a) + ax * (d @ ax)[:, None] * (1 - np.cos(a)); v = v + (r - d) * m * (np.abs(m) > 0)
    g = K.get('g', .108); jx = lambda q: np.array(q) * [-1, 1, 1]
    sh, neckY = K.get('sh', .225), .60
    # where our joints are, in metres, standing at 0
    G = {'hips': (0, .93, 0), 'torso': (0, .93, 0), 'chest': (0, 1.24, 0), 'neck': (0, .93 + neckY, .0), 'head': (0, .93 + neckY + .1, 0)}
    G['jaw'] = None
    for s, x in (('L', -1), ('R', 1)):
        d = np.array([x * np.sin(ARM), -np.cos(ARM), 0]); a = np.array([x * sh, 1.48, 0])
        G['clav' + s] = (x * .05, 1.47, 0); G['arm' + s] = a; G['fore' + s] = a + d * .29; G['wrist' + s] = a + d * .54
        G['hip' + s] = (x * .1, .90, 0); G['knee' + s] = (x * .1, .47, 0); G['ankle' + s] = (x * .1, .065, 0); G['toe' + s] = (x * .1, .02, .1)
    if 'joints' in K: G = K['joints'](G)
    G = {k: np.array(q, float) for k, q in G.items() if q is not None}
    flip = np.array([-1, 1, 1]); V = v * flip                     # the wearer's left at -x, as in the game
    j = lambda n, e='head': J(n, e) * flip
    M = {}; hipc = (j('upperleg01.L') + j('upperleg01.R')) / 2
    ys = [hipc[1] - 12, hipc[1], j('spine02')[1], j('neck01')[1], j('head')[1]]; hy = G['hipL'][1]; yt = [hy - 12 * g, hy, G['chest'][1], G['neck'][1], G['head'][1]]
    zs = [.16, .12, .12, .3, .25]
    def body(P): return np.column_stack([P[:, 0] * g * K.get('wide', 1), np.interp(P[:, 1], ys, yt), (P[:, 2] - np.interp(P[:, 1], ys, zs)) * g * K.get('deep', 1)])
    out = {b: body(V) for b in ('hips', 'torso', 'chest')}
    hs = K.get('head', 1.0); hj = j('head')
    out['neck'] = body(V); out['head'] = (V - hj) * g * hs + G['head'] + np.array([0, 0, K.get('headz', .01)]); out['jaw'] = out['head']
    G['jaw'] = (j('jaw') - hj) * g * hs + G['head'] + np.array([0, 0, K.get('headz', .01)])
    def bone(P, a, b, ga, gb, gr, seg=True):       # turn, stretch along its length, thicken
        d = b - a; L = np.linalg.norm(d); d = d / L; e = gb - ga; E = np.linalg.norm(e); e = e / E
        ax = np.cross(d, e); s, c = np.linalg.norm(ax), d @ e; ax = ax / (s or 1); q = P - a; t = q @ d
        r = q * c + np.cross(ax, q) * s + ax * (q @ ax)[:, None] * (1 - c); return ga + e * (t * E / L)[:, None] + (r - e * t[:, None]) * gr
    for s in 'LR':
        A, E2, Wr = j('upperarm01.' + s), j('lowerarm01.' + s), j('wrist.' + s); ar = g * K.get('arm', 1)
        out['clav' + s] = body(V); out['arm' + s] = bone(V, A, E2, G['arm' + s], G['fore' + s], ar); out['fore' + s] = bone(V, E2, Wr, G['fore' + s], G['wrist' + s], ar)
        e = G['wrist' + s] - G['fore' + s]; d0 = Wr - E2; tip = Wr + d0 / np.linalg.norm(d0); out['wrist' + s] = bone(V, Wr, tip, G['wrist' + s], G['wrist' + s] + e / np.linalg.norm(e) * g * K.get('hand', 1), g * K.get('hand', 1))
        H, Kn, An = j('upperleg01.' + s), j('lowerleg01.' + s), j('foot.' + s); lr = g * K.get('leg', 1)
        out['hip' + s] = bone(V, H, Kn, G['hip' + s], G['knee' + s], lr); out['knee' + s] = bone(V, Kn, An, G['knee' + s], G['ankle' + s], lr)
        x = 1 if s == 'R' else -1; fy = K.get('turn', .22) * x; ft = (V - An) * g * K.get('foot', 1); lo = ft[(W[:, BI['ankle' + s]] + W[:, BI['toe' + s]]) > .5][:, 1].min()
        ft = np.column_stack([ft[:, 0] * np.cos(fy) - ft[:, 2] * np.sin(fy), ft[:, 1] * (-K.get('sole', .065) / lo), ft[:, 0] * np.sin(fy) + ft[:, 2] * np.cos(fy)]); out['ankle' + s] = out['toe' + s] = ft + G['ankle' + s]
    P = np.zeros_like(V)
    for b, i in BI.items(): P += out[b] * W[:, i:i + 1]
    eye = [((v[sorted({a for g2, q in BF if g2 == f'joint-{s}-eye' for a, _ in q})].mean(0) * flip - hj) * g * hs + G['head'] + [0, 0, K.get('headz', .01)]).round(4).tolist() for s in 'lr']
    return P, G, eye

def tris(f): return np.array([(q[0], q[i], q[i + 1]) for q in f for i in range(1, len(q) - 1)])      # (corner: point, uv)
T2 = tris(F)[:, ::-1]                                                              # the mirror turned them round: turn them back
TP, TU = T2[..., 0], T2[..., 1]
QUADN = np.zeros(1)
def normals(P):
    fn = np.cross(P[TP[:, 1]] - P[TP[:, 0]], P[TP[:, 2]] - P[TP[:, 0]]); N = np.zeros_like(P)
    for c in range(3): np.add.at(N, TP[:, c], fn)
    return N / np.maximum(1e-12, np.linalg.norm(N, axis=1, keepdims=True))

# ---- fewer triangles: points are folded into a neighbour, the flattest places first; a point keeps its place on the picture
def thin(P, want, imp, src=None):
    src = T2 if src is None else src; used = np.unique(src[..., 0]); T = [list(map(tuple, t)) for t in src.tolist()]; alive = [True] * len(T); at = {int(i): set() for i in used}
    for i, t in enumerate(T):
        for a, _ in t: at[a].add(i)
    Q = {}
    for i, t in enumerate(T):
        a, b, c = (P[x] for x, _ in t); n = np.cross(b - a, c - a); l = np.linalg.norm(n) or 1e-12; n = n / l; q = np.append(n, -n @ a); q = np.outer(q, q) * l
        for x, _ in t: Q[x] = Q.get(x, 0) + q
    uvs = {}
    for t in T:
        for a, u in t: uvs.setdefault(a, set()).add(u)
    seam = {a for a, u in uvs.items() if len(u) > 1}
    def cost(a, b):                                     # fold a into b
        p = np.append(P[b], 1); return float(p @ (Q[a] + Q[b]) @ p) * imp[a] + 1e-9 * np.linalg.norm(P[a] - P[b]) * imp[a] ** 2
    heap = []; ver = {a: 0 for a in at}
    def push(a, b):
        if a not in seam or b in seam: heapq.heappush(heap, (cost(a, b), a, b, ver[a], ver[b]))
    for a in at:
        for b in {x for i in at[a] for x, _ in T[i]} - {a}: push(a, b)
    n = len(T)
    while n > want and heap:
        c, a, b, va, vb = heapq.heappop(heap)
        if a not in at or b not in at or ver[a] != va or ver[b] != vb: continue
        na = {x for i in at[a] for x, _ in T[i]} - {a}; nb = {x for i in at[b] for x, _ in T[i]} - {b}
        sh = at[a] & at[b]
        if not sh or len(sh) != 2 or len(na & nb) != 2: continue
        # where the picture is cut open, only along the cut: each side of a must have its own side of b
        ub = {}; ok = True
        for i in sh:
            d = dict(T[i]); ok = ok and ub.setdefault(d[a], d[b]) == d[b]
        if not ok or any(u not in ub for i in at[a] for x, u in T[i] if x == a): continue
        for i in at[a] - sh:
            p = [P[x] for x, _ in T[i]]; q = [P[b] if x == a else P[x] for x, _ in T[i]]
            m, k = np.cross(p[1] - p[0], p[2] - p[0]), np.cross(q[1] - q[0], q[2] - q[0])
            if m @ k < .3 * np.linalg.norm(m) * np.linalg.norm(k) or np.linalg.norm(k) < 1e-9: ok = False; break
        if not ok: continue
        for i in sh:
            alive[i] = False; n -= 1
            for x, _ in T[i]: at[x].discard(i)
        for i in at[a]: T[i] = [(b, ub[u]) if x == a else (x, u) for x, u in T[i]]; at[b].add(i)
        Q[b] = Q[a] + Q[b]; del at[a]; ver[b] += 1
        for x in {x for i in at[b] for x, _ in T[i]} - {b}: push(x, b); push(b, x)
    return [t for t, k in zip(T, alive) if k]

# ---- where on the body each dot of the picture lies
def raster_map(uv, tp, tu):        # for every dot: its three points and their shares
    I = np.zeros((S, S, 3), np.int32); B = np.zeros((S, S, 3), np.float32); hit = np.zeros((S, S), bool)
    U = np.column_stack([uv[:, 0] * S, (1 - uv[:, 1]) * S])
    for a3, u3 in zip(tp, tu):
        p = U[u3]; x0, y0 = np.maximum(0, np.floor(p.min(0)).astype(int) - 1); x1, y1 = np.minimum(S - 1, np.ceil(p.max(0)).astype(int) + 1)
        if x1 < x0 or y1 < y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); d = (p[1, 1] - p[2, 1]) * (p[0, 0] - p[2, 0]) + (p[2, 0] - p[1, 0]) * (p[0, 1] - p[2, 1])
        if abs(d) < 1e-9: continue
        a = ((p[1, 1] - p[2, 1]) * (X + .5 - p[2, 0]) + (p[2, 0] - p[1, 0]) * (Y + .5 - p[2, 1])) / d; b = ((p[2, 1] - p[0, 1]) * (X + .5 - p[2, 0]) + (p[0, 0] - p[2, 0]) * (Y + .5 - p[2, 1])) / d; c = 1 - a - b
        pad = 1.2 / max(1, np.sqrt(abs(d))); inn = (a >= -1e-6) & (b >= -1e-6) & (c >= -1e-6); near = (a > -pad) & (b > -pad) & (c > -pad) & ~hit[Y, X]; ok = inn | near
        I[Y[ok], X[ok]] = a3; B[Y[ok], X[ok]] = np.stack([a[ok], b[ok], c[ok]], -1); hit[Y[inn], X[inn]] = True
    return I, B
def spread(vals, R): I, B = R; return sum(vals[I[..., k]] * B[..., k:k + 1] for k in range(3))

def shoe(P, N, p):                       # boots have no toes: the front of the foot drawn onto the shape of a boot
    Q = P.copy(); lo = P[p.foot > .5, 1].min()
    for left in (True, False):
        f = (p.foot > .5) & (p.left == left) & (p.z > .035); z = P[f, 2]; z1 = z.max() + .008; t = np.clip((z - .035) / (z1 - .035), 0, 1); mid = P[f & (P[:, 2] > .05) & (P[:, 2] < .12), 0]; cx = (mid.min() + mid.max()) / 2; k = (mid.max() - mid.min()) / 2 / .05
        w = np.interp(t, [0, .3, .55, .75, .9, 1], [.047, .051, .049, .040, .026, .006]) * min(k, 1.12); top = lo + np.interp(t, [0, .25, .5, .75, .92, 1], [.112, .086, .066, .050, .034, .016])
        cy = (lo + top) / 2; h = (top - lo) / 2; an = np.arctan2((P[f, 1] - cy) / h, (P[f, 0] - cx) / w); c, s = np.cos(an), np.sin(an); r = (np.abs(c) ** 2.6 + np.abs(s) ** 2.6) ** (-1 / 2.6)
        T = np.column_stack([cx + c * r * w, cy + s * r * h, z + .008 * t]); m = sm(.04, .085, z)[:, None]; Q[f] = P[f] * (1 - m) + T * m
    return Q
class Pt:                                 # points on the body, for paint and cloth: x y z, along the arm (from the shoulder), what part
    def __init__(s, P, w, sh=(.225, 1.48)):
        s.P = P; s.x, s.y, s.z = P[..., 0], P[..., 1], P[..., 2]; s.w = w
        g = lambda *b: sum(w[..., BI[k]] for k in b)
        s.arm = g('armL', 'foreL', 'wristL', 'armR', 'foreR', 'wristR'); s.hand = g('wristL', 'wristR'); s.head = g('head', 'jaw'); s.neck = g('neck'); s.foot = g('ankleL', 'toeL', 'ankleR', 'toeR'); s.leg = g('hipL', 'hipR', 'kneeL', 'kneeR') + s.foot
        ax = np.abs(s.x); s.at = (ax - sh[0]) * np.sin(ARM) + (sh[1] - s.y) * np.cos(ARM); s.left = s.x < 0
        s.trunk = 1 - np.clip(s.arm + s.head, 0, 1)
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'body-kinds.py')).read())

def pack(a, t): return base64.b64encode(np.ascontiguousarray(a).astype(t).tobytes()).decode()
NEAR, FAR = 6400, 2200
CACHE = MH + 'cache/'
def common():                             # the thinned mesh and the picture's map: the same for all kinds, so kept
    os.makedirs(CACHE, exist_ok=True); fn = CACHE + f'common-{NEAR}-{FAR}-{S}.npz'
    if not os.path.exists(fn):
        std, _, _ = shape(KINDS['man']); imp = np.ones(len(base)); p = Pt(std, W)
        imp += 14 * p.head * (std[:, 2] > -.02) + 3 * p.head + 5 * p.hand + 1.5 * p.foot + .8 * p.neck
        lv = [thin(std, NEAR, imp), thin(std, FAR, 1 + 7 * p.head * (std[:, 2] > -.02) + 3 * p.head - .6 * p.hand + p.neck)]; I, B = raster_map(BT, TP, TU); np.savez(fn, near=np.array(lv[0]), far=np.array(lv[1]), I=I, B=B)
    z = np.load(fn); return z['near'], z['far'], (z['I'], z['B'])
def one(name):
    near, far, R = common(); K = KINDS[name]; wmap = spread(W, R)
    A = points(near, far)[0]
    P, G, eye = shape(K); EYE[name] = eye[0][1]; N = normals(P); pt = Pt(P, W)
    P2 = P + N * np.asarray(K['cloth'](pt))[..., None]
    if 'loose' in K:                    # loose cloth spans the hollows of the body under it
        ins, times = K['loose']; m = sm(0, .03, ins(pt))[:, None] * .5; e = np.vstack([TP[:, [0, 1]], TP[:, [1, 2]], TP[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]]); cnt = np.maximum(1, np.bincount(e[:, 0], minlength=len(P2)))[:, None]; off0 = P2.copy(); Q2 = P.copy()
        for _ in range(times): Q2 = Q2 * (1 - m) + np.column_stack([np.bincount(e[:, 0], Q2[e[:, 1], c], len(P2)) for c in range(3)]) / cnt * m
        out = np.maximum(0, ((P - Q2) * N).sum(1))[:, None]; P2 = Q2 + N * (out * .8 + np.asarray(K['cloth'](pt))[..., None])
    if K.get('boots'): P2 = shoe(P2, N, pt)
    N2 = normals(P2); lo, hi = P2[A].min(0), P2[A].max(0)
    sk = Image.open(MH + 'pack/skins/' + K['skin']).convert('RGB').resize((S, S), Image.LANCZOS)
    im = K['paint'](Pt(spread(P, R), wmap), np.asarray(sk, float) / 255, spread(N, R)); fn = ROOT + f'img/body-{name}.webp'
    Image.fromarray((np.clip(im, 0, 1) * 255).astype('u1')).save(fn, quality=82, method=6)
    if 'glow' in K: Image.fromarray((np.clip(K['glow'](Pt(spread(P, R), wmap)), 0, 1) * 255).astype('u1')).resize((512, 512), Image.LANCZOS).save(ROOT + f'img/glow-{name}.webp', quality=80, method=6)      # what shines on it
    print(name, os.path.getsize(fn) // 1024, 'KB', flush=True)
    json.dump({'lo': lo.round(5).tolist(), 'sz': (hi - lo).round(5).tolist(), 'p': pack(np.round((P2[A] - lo) / (hi - lo) * 65535), '<u2'), 'm': pack(np.round(N2[A] * 127), 'i1'), 'eye': eye, 'j': {b: G[b].round(4).tolist() for b in BONES}}, open(CACHE + name + '.json', 'w'))
def hero(name):                           # the players: the body from the neck to the wrists and down (the head is in heads.js, the hands are gloves)
    K = KINDS[name]; P, G, _ = shape(K); sh = tuple(abs(G['armR'][:2])); pt = Pt(P, W, sh); N = normals(P); _, _, R = common(); wmap = spread(W, R)
    ins = K['loose'][0](pt); m = sm(0, .03, ins)[:, None] * .5; e = np.vstack([TP[:, [0, 1]], TP[:, [1, 2]], TP[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]]); cnt = np.maximum(1, np.bincount(e[:, 0], minlength=len(P)))[:, None]; Q2 = P.copy()
    for _ in range(K['loose'][1]): Q2 = Q2 * (1 - m) + np.column_stack([np.bincount(e[:, 0], Q2[e[:, 1], c], len(P)) for c in range(3)]) / cnt * m
    P2 = Q2 + N * (np.maximum(0, ((P - Q2) * N).sum(1))[:, None] * .8 + np.asarray(K['cloth'](pt))[..., None])
    if 'fix' in K: P2 = K['fix'](P2, pt)
    q = Pt(P2, W, sh); keep = K['keep'](q) & ~((q.foot > .5) & (P2[:, 1] < .022));      # (the feet are boots, made in avatar.js)
    T0 = T2[keep[TP].all(1)]; imp = np.ones(len(P2)) + 1.5 * pt.arm + 1.0 * pt.foot + 1.2 * (pt.y > 1.35)
    tr = np.array(thin(P2, K['tris'], imp, T0))
    if 'squash' in K: K['squash'](P2)
    N2 = normals(P2)
    key, pts, idx = {}, [], [[], []]; tint = K['tint'](pt) > 0
    for t in tr.tolist():
        l = idx[0 if sum(tint[a] for a, _ in t) >= 2 else 1]
        for c in map(tuple, t[::-1]):
            if c not in key: key[c] = len(pts); pts.append(c)
            l.append(key[c])
    A = np.array([a for a, _ in pts]); U = np.array([u for _, u in pts]); o = np.argsort(-W[A], 1)[:, :4]; w4 = np.take_along_axis(W[A], o, 1); w4 = np.where(w4 < .02, 0, w4); w4 /= w4.sum(1, keepdims=True); w4 = np.round(w4 * 255); w4[:, 0] += 255 - w4.sum(1)
    lo, hi = P2[A].min(0), P2[A].max(0); sk = np.full((S, S, 3), .6); im = K['paint'](Pt(spread(P, R), wmap, sh), sk, None); fn = ROOT + f'img/{name}.webp'; Image.fromarray((np.clip(im, 0, 1) * 255).astype('u1')).save(fn, quality=84, method=6)
    json.dump({'n': len(A), 'lo': lo.round(5).tolist(), 'sz': (hi - lo).round(5).tolist(), 'p': pack(np.round((P2[A] - lo) / (hi - lo) * 65535), '<u2'), 'm': pack(np.round(N2[A] * 127), 'i1'), 'uv': pack(np.round(np.clip(BT[U], 0, 1) * 65535), '<u2'), 'bi': pack(o, 'u1'), 'bw': pack(w4, 'u1'), 'tint': pack(idx[0], '<u2'), 'rest': pack(idx[1], '<u2')}, open(CACHE + name + '.json', 'w'))
    print(name, 'points', len(A), 'triangles', len(tr), os.path.getsize(fn) // 1024, 'KB', flush=True)
def points(near, far):
    key, pts, tri = {}, [], []
    for lv in (near, far):
        l = []
        for t in lv.tolist():
            for c in map(tuple, t[::-1]):              # (Babylon wants them the other way round)
                if c not in key: key[c] = len(pts); pts.append(c)
                l.append(key[c])
        tri.append(l)
    return np.array([a for a, _ in pts]), np.array([u for _, u in pts]), tri
def main():
    from multiprocessing import get_context
    heroes = [k for k in KINDS if 'hero' in KINDS[k] and (not ONLY or k in ONLY)]
    if heroes:
        common()
        with get_context('fork').Pool(2) as pool: pool.map(hero, heroes, chunksize=1)
        fn = ROOT + 'js/hero-body.js'; open(fn, 'w').write('// The players\' bodies from the neck down, in their clothes, made by tools/make-bodies.py from MakeHuman (http://www.makehumancommunity.org, CC0: free for any use).\nexport const HERO_BONES = ' + json.dumps(BONES) + ', HERO_ARM = ' + str(ARM) + ';\nexport const HERO = ' + json.dumps({k[-1]: json.load(open(CACHE + k + '.json')) for k in KINDS if 'hero' in KINDS[k]}, separators=(',', ':')) + ';\n'); print('js/hero-body.js', os.path.getsize(fn) // 1024, 'KB')
        if ONLY and all(k in heroes for k in ONLY): return
    near, far, _ = common(); A, U, tri = points(near, far); names = [k for k in KINDS if k != 'man' and 'hero' not in KINDS[k]]
    with get_context('fork').Pool(3) as pool: pool.map(one, [n for n in names if not ONLY or n in ONLY], chunksize=1)
    o = np.argsort(-W[A], 1)[:, :4]; w4 = np.take_along_axis(W[A], o, 1); w4 = np.where(w4 < .02, 0, w4); w4 /= w4.sum(1, keepdims=True); w4 = np.round(w4 * 255); w4[:, 0] += 255 - w4.sum(1)
    out = {'bones': BONES, 'arm': ARM, 'n': len(A), 'uv': pack(np.round(np.clip(BT[U], 0, 1) * 65535), '<u2'), 'bi': pack(o, 'u1'), 'bw': pack(w4, 'u1'), 'near': pack(tri[0], '<u2'), 'far': pack(tri[1], '<u2'),
           'kinds': {n: json.load(open(CACHE + n + '.json')) for n in names if os.path.exists(CACHE + n + '.json')}}; fn = ROOT + 'js/bodies.js'
    open(fn, 'w').write('// The monsters\' bodies, made by tools/make-bodies.py from MakeHuman (http://www.makehumancommunity.org, CC0: free for any use).\n// Shared by all: the triangles, the places on the picture and the bones each point follows. Per kind: its shape and joints.\nexport const BODIES = ' + json.dumps(out, separators=(',', ':')) + ';\n'); print('points', len(A), 'triangles', len(near), len(far), 'js/bodies.js', os.path.getsize(fn) // 1024, 'KB')
main()
