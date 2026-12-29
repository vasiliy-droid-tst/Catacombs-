# The kinds of body, read by make-bodies.py: how each is mixed (age, muscle, weight; MakeHuman's own shapes), what stands
# off the skin (cloth) and how the skin and the clothes are painted. A garment: inside(p) = how far inside its edge a
# point lies (metres, below 0: outside), so cloth and paint agree on where it ends.
C = lambda *c: np.array(c, float)
def grey(A): return (A @ C(.3, .59, .11))[..., None]
def tint(A, col, keep=.35, gain=1.0):            # recolour skin, keeping its light and dark
    g = grey(A); m = .62; return np.clip((g / m) ** gain * col * (1 - keep) + A / m * col * keep, 0, 1)
mix = lambda A, col, k: A * (1 - np.asarray(k)[..., None]) + np.asarray(col) * np.asarray(k)[..., None]
rag = lambda p, amp, f=26, s=5: (fbm(p.P, f, s) - .5) * 2.4 * amp       # a torn edge
def weave(p, f=260): return .5 + .5 * np.sin(p.x * f + p.z * f * .6) * np.sin(p.y * f * 1.02 + p.z * f * .5)
def folds(p): q = p.P * C(1, .45, 1) + (fbm(p.P, 7, 40)[..., None] - .5) * .12; return vnoise(q, 19, 31) * .6 + vnoise(q, 41, 33) * .4
def wear(A, p, ins, col, thick=.01, dirt=.35, seam=True, kind='cloth'):
    """paint a garment: weave, folds, dirt, a dark worn edge and its shadow on the skin under it"""
    k = sm(-.0015, .0015, ins); sh = sm(-.016, 0, ins) * (1 - k); A = A * (1 - .55 * sh)[..., None]
    f = folds(p); n = fbm(p.P, 60, 50); d = fbm(p.P, 9, 60)
    if kind == 'leather': tex = .72 + .34 * n + .22 * (fbm(p.P, 150, 70) - .5) + .2 * (f - .5); tex = tex + .25 * sm(.62, .75, d)
    else: tex = (.8 + .14 * weave(p)) * (.62 + .62 * f) * (.9 + .2 * n)
    e = 1 - .5 * np.exp(-np.maximum(0, ins) / .004) + (.18 * np.exp(-((ins - .012) / .003) ** 2) if seam else 0)
    c = C(*col) * (tex * e)[..., None]; c = mix(c, C(*col) * .38, dirt * sm(.5, .72, d)); return A * (1 - k[..., None]) + c * k[..., None]
def off(p, ins, thick=.012, fold=.008): return sm(-.002, .012, ins) * (thick + fold * (folds(p) - .4))
def blood(A, p, k, c=(.2, .025, .02)): return mix(A, C(*c) * (.7 + .6 * fbm(p.P, 45, 9))[..., None], k)
def wound(A, p, cs, f=30):
    for x, y, z, r in cs:
        d = np.sqrt((p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2) / r + (fbm(p.P, f, 12) - .5) * .9
        A = mix(A, C(.13, .1, .09), .5 * sm(1.6, .9, d)); A = blood(A, p, .95 * sm(1, .8, d), (.33, .05, .04)); A = mix(A, C(.08, .01, .01), sm(.55, .3, d))
    return A
veins = lambda p, f=16, w=.035: np.exp(-(np.abs(fbm(p.P, f, 80) - .5) / w) ** 2)
eyeholes = lambda A, p, y, k=.7, x=.034: mix(A, C(.05, .03, .03), k * np.exp(-(((np.abs(p.x) - x) / .02) ** 2 + ((p.y - y) / .014) ** 2)) * (p.z > .04) * (p.head > .5))
wrist = lambda p, a, b: np.where(p.arm > .5, np.minimum(p.at - a, b - p.at), -1.)
sleeve = lambda p, a: np.where(p.arm > .02, a - p.at, 1.)
trunk = lambda p, lo, hi: np.minimum(np.where(p.leg + p.trunk > .3, p.y - lo, 1.), hi - p.y)

# ---- the dead man: a torn shirt and trousers, a foot bare
def z_shirt(p):
    hem = np.minimum(p.y - .90 - rag(p, .05, 22), 1.505 + .02 * (p.z < 0) - p.y - .25 * np.maximum(0, p.z) * (np.abs(p.x) < .1) + np.abs(p.x) * .18)
    s = np.minimum(hem, sleeve(p, np.where(p.left, .15, .33) + rag(p, .06, 24, 9))); hole = (fbm(p.P + C(.3, 0, 0), 8.5, 21) - .655) * .16
    rip = (np.sqrt(((p.x + .09) / .075) ** 2 + ((p.y - 1.27) / .13) ** 2) - 1 + (fbm(p.P, 24, 3) - .5) * .9) * .07; rip = np.where(p.z > 0, rip, 1.)
    return np.where((p.hand > .5) | (p.head > .4), -1, np.minimum(np.minimum(s, -hole), rip))
def z_trous(p): return np.where((p.hand > .3) | (p.arm > .3), -1, np.minimum(1.0 - p.y, np.minimum(p.y - np.where(p.left, .43, .15) - rag(p, .07, 20, 15), (.7 - fbm(p.P, 8, 25)) * .16)))
def z_shoe(p): return np.where(p.left | (p.y > .4), -1, .115 + rag(p, .012) - p.y)
def z_cloth(p): return np.maximum(np.maximum(off(p, z_shirt(p), .017, .016), off(p, z_trous(p), .012, .012)), off(p, z_shoe(p), .008, .0))
def z_paint(p, A, N):
    A = tint(A, C(.5, .55, .43), .3, 1.25); d = fbm(p.P, 10, 1); A = mix(A, C(.36, .33, .3), .5 * sm(.5, .7, d)); A = mix(A, C(.3, .34, .22), .55 * sm(.52, .7, fbm(p.P, 14, 6)))
    A = mix(A, C(.2, .17, .24), .4 * veins(p) * sm(.4, .6, fbm(p.P, 5, 8))); A = mix(A, C(.12, .1, .07), .55 * np.maximum(sm(.52, .55, p.at) * p.hand, sm(.09, .0, p.y)) * (.5 + fbm(p.P, 40, 2)))
    A = wound(A, p, [(-.09, 1.27, .13, .06), (.05, 1.575, .09, .026), (-.5, 1.15, .02, .045), (.32, 1.4, .0, .04), (-.1, .34, .03, .045)]); A = eyeholes(A, p, EYE['zombie'], .85)
    A = blood(A, p, .85 * sm(.05, .0, np.abs(p.x) + .4 * (fbm(p.P, 40, 3) - .5) * .1) * sm(1.60, 1.575, p.y) * sm(1.48, 1.55, p.y) * (p.z > .03) * (p.head > .2))
    A = wear(A, p, z_trous(p), (.27, .24, .2), dirt=.6); A = wear(A, p, z_shirt(p), (.44, .35, .25), dirt=.7); A = blood(A, p, .7 * sm(.53, .66, fbm(p.P, 7, 90)) * sm(.0, .01, z_shirt(p)) * (p.z > 0) * sm(1.05, 1.2, p.y))
    return wear(A, p, z_shoe(p), (.2, .15, .11), kind='leather')

# ---- goblins
def g_vest(p): return np.where((p.arm > .35) | (p.head > .3), -1, np.minimum(np.minimum(p.y - 1.17 - rag(p, .03, 30), 1.50 - p.y + np.abs(p.x) * .1), np.where(p.z > 0, np.abs(p.x) - .075 - .05 * sm(1.3, 1.17, p.y), 1.)))
def g_cloth_(p, top=.99, low=.79): return np.where(p.arm > .3, -1, np.minimum(top - p.y, p.y - low - rag(p, .05, 24, 4)))
g_wrap = lambda p: wrist(p, .40, .51)
g_foot = lambda p: np.where(p.leg > .5, np.minimum(p.y - .09, .20 + rag(p, .02) - p.y), -1)
def g_cloth(p): return np.max([off(p, g_vest(p), .013, .004), off(p, g_cloth_(p), .02, .014), off(p, g_wrap(p), .007, .003), off(p, g_foot(p), .007, .003)], 0)
def greenskin(A, p, a, b, eye):
    A = tint(A, a, .12, 1.3); A = mix(A, b, .6 * sm(.45, .68, fbm(p.P, 11, 1))); A = mix(A, a * 1.35, .35 * sm(.0, .12, p.z) * p.trunk * sm(1.5, 1.2, p.y)); w = vnoise(p.P, 85, 7); A = mix(A, b * .7, .55 * sm(.80, .9, w)); A = mix(A, a * 1.5, .3 * sm(.75, .8, vnoise(p.P + .002, 85, 7)) * (w < .8))
    A = mix(A, b * .55, .5 * np.maximum(sm(.56, .66, p.at) * p.hand, sm(.07, .0, p.y))); A = mix(A, C(.45, .22, .18), .45 * np.exp(-((np.abs(p.x) - 0) / .035) ** 2 - ((p.y - eye + .062) / .012) ** 2) * (p.z > .05)); return eyeholes(A, p, eye, .8)
def g_paint(p, A, N):
    A = greenskin(A, p, C(.31, .37, .17), C(.19, .23, .10), EYE['goblin']); A = wear(A, p, g_wrap(p), (.36, .25, .15), kind='leather'); A = wear(A, p, g_foot(p), (.36, .3, .22)); A = wear(A, p, g_cloth_(p), (.33, .26, .18), dirt=.6); return wear(A, p, g_vest(p), (.38, .24, .13), kind='leather')

# ---- orcs: the big ones
def o_trous(p): return np.where(p.arm > .3, -1, np.minimum(1.0 - p.y, p.y - .33 - rag(p, .04, 22, 4)))
def o_strap(p): d = np.abs((p.x * .78 + (p.y - 1.27) * .62)); return np.where((p.arm > .5) | (p.head + p.neck > .5) | (p.y < .98), -1, .035 - d)
o_wrap = lambda p: wrist(p, .34, .50)
o_foot = lambda p: np.where(p.leg > .5, np.minimum(.30 - p.y, 1.), -1)
def o_cloth(p): return np.max([off(p, o_trous(p), .016, .012), off(p, o_strap(p), .012, 0), off(p, o_wrap(p), .012, .002), off(p, o_foot(p), .014, .004)], 0)
def scars(A, p, l, c=(.5, .3, .27)):
    for x, y, a, n in l: u = (p.x - x) * np.cos(a) + (p.y - y) * np.sin(a); v = -(p.x - x) * np.sin(a) + (p.y - y) * np.cos(a); A = mix(A, C(*c), .7 * np.exp(-(v / .0045) ** 2) * sm(n, n * .7, np.abs(u)) * (p.z > 0) * p.trunk)
    return A
def o_paint(p, A, N, name='orc', a=C(.37, .43, .32), b=C(.2, .25, .18)):
    A = greenskin(A, p, a, b, EYE[name]); A = scars(A, p, [(.1, 1.32, .5, .09), (.12, 1.28, .5, .07), (-.08, 1.15, -.7, .08)])
    if name == 'orc': A = mix(A, C(.42, .08, .05), .7 * (p.head > .5) * sm(.012, .007, np.abs(np.abs(p.x) - .045 - (p.y - EYE[name]) * .1)) * sm(EYE[name] - .08, EYE[name] - .07, p.y) * sm(EYE[name] + .06, EYE[name] + .05, p.y) * (p.z > .03))
    A = wear(A, p, o_trous(p), (.34, .24, .15), kind='leather', dirt=.5); A = wear(A, p, o_foot(p), (.25, .17, .11), kind='leather'); A = wear(A, p, o_wrap(p), (.3, .2, .12), kind='leather'); return wear(A, p, o_strap(p), (.27, .17, .1), kind='leather')

# ---- the ghoul: starved, grey
def gh_rag(p): return np.where(p.arm > .3, -1, np.minimum(.985 - p.y + rag(p, .01), p.y - .76 - rag(p, .08, 24, 4)))
def gh_cloth(p):
    r = np.sin((p.y + np.abs(p.x) * .35) * 190) * .0035 * sm(1.13, 1.2, p.y) * sm(1.44, 1.38, p.y) * p.trunk * sm(.03, .07, np.abs(p.x)); sp = np.exp(-(p.x / .012) ** 2) * (p.z < 0) * p.trunk * (.004 + .005 * np.sin(p.y * 160)) * sm(.95, 1.0, p.y)
    return np.maximum(off(p, gh_rag(p), .013, .014), 0) + r + sp
def gh_paint(p, A, N):
    A = tint(A, C(.50, .50, .46), .15, 1.35); A = mix(A, C(.27, .26, .29), .5 * sm(.48, .68, fbm(p.P, 9, 1))); A = mix(A, C(.22, .2, .28), .4 * veins(p, 13, .03) * sm(.4, .6, fbm(p.P, 5, 8))); rib = .5 + .5 * np.sin((p.y + np.abs(p.x) * .35) * 190 + np.pi); A = A * (1 - .4 * rib * sm(1.13, 1.2, p.y) * sm(1.44, 1.38, p.y) * p.trunk)[..., None]
    A = mix(A, C(.1, .06, .07), .8 * np.maximum(sm(.6, .72, p.at) * p.hand, .7 * sm(.05, .0, p.y))); A = eyeholes(A, p, EYE['ghoul'], .95); A = blood(A, p, .9 * np.exp(-(p.x / .05) ** 2) * sm(EYE['ghoul'] - .045, EYE['ghoul'] - .075, p.y + .02 * (fbm(p.P, 40, 4) - .5)) * sm(1.35, 1.5, p.y) * (p.z > .02))
    A = blood(A, p, .75 * p.hand * sm(.45, .55, fbm(p.P, 14, 4))); return wear(A, p, gh_rag(p), (.3, .25, .2), dirt=.7)

# ---- the bloater: about to burst
def b_trous(p): return np.where(p.arm > .3, -1, np.minimum(.97 - .1 * (p.z > .05) * sm(.2, 0, np.abs(p.x)) - p.y, np.minimum(p.y - np.where(p.left, .3, .45) - rag(p, .07, 18, 4), (.68 - fbm(p.P, 7, 25)) * .16)))
BOILS = [(np.cos(a) * .17 * s, 1.0 + .05 * i, 0, r) for i, (a, s, r) in enumerate([(.4, 1, .03), (2.1, .8, .04), (1.2, .9, .028), (2.8, 1, .035), (.9, .6, .045), (1.9, .5, .03), (.2, 1.1, .03), (2.5, .9, .03)])]
def boil(p, k=1): return sum(np.exp(-(((p.x - x) / (r * k)) ** 2 + ((p.y - y) / (r * k)) ** 2)) * (p.z > 0) * p.trunk for x, y, _, r in BOILS)
def b_cloth(p): return off(p, b_trous(p), .013, .013) + .016 * np.minimum(1, boil(p))
def b_paint(p, A, N):
    A = tint(A, C(.42, .44, .31), .15, 1.25); A = mix(A, C(.42, .28, .34), .55 * sm(.47, .7, fbm(p.P, 6, 1))); A = mix(A, C(.25, .3, .2), .6 * veins(p, 9, .03)); b = np.minimum(1, boil(p)); A = mix(A, C(.6, .24, .16), .7 * sm(.1, .5, b)); A = mix(A, C(.62, .58, .3), .85 * sm(.72, .95, b))
    st = np.exp(-((np.abs(p.x) - .16 - .03 * np.sin(p.y * 30)) / .02) ** 2) * (np.sin(p.y * 130) > .3) * (p.z > 0) * sm(.95, 1, p.y) * sm(1.25, 1.2, p.y); A = mix(A, C(.4, .18, .2), .5 * st); A = eyeholes(A, p, EYE['bloater'], .8)
    A = mix(A, C(.35, .42, .12), .8 * np.exp(-(p.x / .04) ** 2) * sm(EYE['bloater'] - .05, EYE['bloater'] - .08, p.y) * sm(1.3, 1.5, p.y) * (p.z > .03)); return wear(A, p, b_trous(p), (.28, .26, .24), dirt=.7)

# ---- men: a linen shirt, a leather jerkin, trousers, boots, bracers and gloves
def m_jerkin(p): return np.where((p.arm > .42) | (p.head > .3), -1, np.minimum(p.y - .80 - rag(p, .012), 1.50 + .05 * (p.z < 0) - p.y + np.abs(p.x) * .15))
m_shirt = lambda p: np.where((p.head > .5) | (p.hand > .5), -1, np.minimum(1.56 - p.y, np.where(p.leg > .5, -1, 1.)))
m_trous = lambda p: np.where(p.arm > .3, -1, np.minimum(1.0 - p.y, 1.))
m_boot = lambda p: np.where(p.leg > .5, .40 - p.y + .03 * (p.z > 0), -1)
m_brace = lambda p: wrist(p, .33, .515)
m_glove = lambda p: np.where(p.arm > .5, p.at - .50, -1)
def m_cloth(p): return np.max([off(p, m_shirt(p), .014, .014), off(p, m_trous(p), .010, .010), off(p, m_jerkin(p), .026, .004), off(p, m_boot(p), .020, .006) * np.where(p.y < .07, .45, 1), off(p, m_brace(p), .015, 0), off(p, m_glove(p), .003, 0)], 0)
def m_paint(p, A, N, coat=(.42, .29, .19), shirt=(.62, .56, .45), trous=(.27, .25, .23), skin=C(.52, .40, .32)):
    A = tint(A, skin, .35, 1.2); A = A * (1 - .3 * sm(1.60, 1.575, p.y) * sm(1.5, 1.55, p.y) * (p.z > .02))[..., None]; A = wear(A, p, m_shirt(p), shirt, dirt=.4); A = wear(A, p, m_trous(p), trous, dirt=.4); A = wear(A, p, m_boot(p), (.25, .17, .12), kind='leather'); A = wear(A, p, m_glove(p), (.24, .17, .12), kind='leather')
    A = wear(A, p, m_brace(p), (.34, .22, .14), kind='leather'); A = mix(A, C(.12, .08, .05), .8 * (m_brace(p) > .004) * (np.abs((p.at - .33) % .055 - .027) < .005)); j = m_jerkin(p); A = wear(A, p, j, coat, kind='leather')
    lace = (np.abs(p.x) < .03) * (p.z > 0) * (j > .01) * (p.y > 1.04) * (p.trunk > .5); A = mix(A, C(.1, .07, .05), .75 * lace * (np.abs(p.x) < .005)); A = mix(A, C(.75, .66, .5), .85 * lace * (np.abs((p.y + p.x * .8) % .05 - .025) < .004)); return mix(A, C(.1, .06, .04), .8 * (np.abs(p.y - 1.0) < .024) * (p.trunk + p.leg > .4) * (p.arm < .3))

# ---- robed men: only what shows round the robe
r_robe = lambda p: np.where((p.head > .5) | (p.hand > .35), -1, np.minimum(1.55 - p.y, 1.))
def r_cloth(p): return off(p, r_robe(p), .024, .016) + .018 * sm(.2, .5, p.at) * np.where(p.arm > .5, 1, 0) * sm(.53, .5, p.at)
def slipper(A, p): return mix(A, C(.11, .08, .07), .92 * sm(.16, .12, p.y) * (p.leg > .5))
def r_paint(p, A, N, robe=(.5, .09, .12), skin=C(.54, .46, .41), ink=(.3, .06, .06), eye='sorcerer'):
    A = tint(A, skin, .3, 1.25); A = eyeholes(A, p, EYE[eye], .45); A = mix(A, C(*ink), .7 * (p.head > .6) * (p.y > EYE[eye] + .035) * (np.abs(np.abs(p.x) - .03) < .004)); return wear(A, p, r_robe(p), robe, dirt=.3)

# ---- the players, in their own colour (their tunic or dress is painted grey and coloured in the game) with leather over it
def hero_joints(shx):
    def f(G):
        y = 1.53
        G.update(hips=(0, .93, 0), torso=(0, 1.01, 0), chest=(0, 1.25, 0), neck=(0, 1.63, .01), head=(0, 1.77, .01))
        for s, x in (('L', -1), ('R', 1)):
            d = np.array([x * np.sin(ARM), -np.cos(ARM), 0]); a = np.array([x * shx, y, 0]); hx = .115 if shx > .25 else .095 if shx > .2 else .088
            G.update({'clav' + s: (x * .05, 1.51, 0), 'arm' + s: a, 'fore' + s: a + d * .28, 'wrist' + s: a + d * .5, 'hip' + s: (x * hx, .87, 0), 'knee' + s: (x * hx, .44, 0), 'ankle' + s: (x * hx, .035, 0), 'toe' + s: (x * hx, -.01, .1)})
        return G
    return f
def hm_tunic(p): return np.where(p.hand + p.head > .6, -1, np.where(p.leg > .55, p.y - .85, 1.))
def hm_jerkin(p):
    o = np.where(p.z > .02, np.abs(p.x) - .012 - .05 * sm(1.26, 1.5, p.y), 1.); return np.where((p.arm > .3) | (p.head + p.neck > .55), -1, np.minimum(np.minimum(p.y - 1.0, 1.52 - p.y + np.abs(p.x) * .1), o))
def h_cap(p, a=.115, up=.0): return np.where((p.arm > .12) & (p.at < .3), a - p.at + .05 * sm(.02, -.06, p.z) * 0, -1.) - .02 * (p.arm < .25)
h_trous = lambda p: np.where(p.arm > .3, -1, .92 - p.y)
def h_boot(top): return lambda p: np.where(p.leg > .5, top - p.y + .02 * np.cos(np.arctan2(p.x - np.sign(p.x) * .09, p.z)), -1)
def h_cuff(top): return lambda p: np.where(p.leg > .5, np.minimum(top + .012 - p.y, p.y - top + .055), -1)
def hm_cloth(p): return np.max([off(p, hm_tunic(p), .012, .016), off(p, hm_jerkin(p), .021, .003), off(p, h_cap(p), .017, .002), off(p, wrist(p, .30, .47), .017, .001), off(p, h_trous(p), .010, .012), off(p, h_boot(.38)(p), .019, .009) * np.where(p.y < .04, .5, 1), off(p, h_cuff(.38)(p), .030, .004)], 0)
GREY = (.78, .78, .78)
def stitches(A, p, ins, d=.011, col=(.62, .5, .34)): return mix(A, C(*col), .6 * (np.abs(ins - d) < .0016) * (np.sin((p.x + p.y * 1.3 + p.z) * 420) > -.2))
def lacing(A, p, lo, hi, w, step=.042): f = (np.abs(p.x) < w) * (p.z > 0) * (p.y > lo) * (p.y < hi) * (p.arm < .3); return mix(A, C(.62, .54, .40), .9 * f * (np.minimum(np.abs((p.y + p.x * .7) % step - step / 2), np.abs((p.y - p.x * .7) % step - step / 2)) < .0035))
def straps(A, p, ins, a, gap): return mix(A, C(.12, .08, .05), .8 * (ins > .004) * (np.abs((p.at - a) % gap - gap / 2) < .006))
def hm_paint(p, A, N, lt=(.40, .26, .16)):
    A = wear(A, p, hm_tunic(p), GREY, dirt=.12); A = wear(A, p, h_trous(p), (.24, .19, .15), dirt=.3); A = wear(A, p, h_boot(.38)(p), (.33, .21, .13), kind='leather'); A = wear(A, p, h_cuff(.38)(p), (.42, .28, .17), kind='leather')
    A = mix(A, C(.1, .07, .05), .75 * (p.leg > .5) * (p.y < -.005)); b = wrist(p, .30, .47); A = wear(A, p, b, lt, kind='leather'); A = straps(A, p, b, .30, .057); A = stitches(A, p, b, .008); c = h_cap(p); A = wear(A, p, c, (.36, .23, .14), kind='leather'); A = stitches(A, p, c)
    j = hm_jerkin(p); A = wear(A, p, j, lt, kind='leather'); A = stitches(A, p, j); return lacing(A, p, 1.03, 1.44, .05)
DRESS = [(0, .104), (.1, .158), (.28, .166), (.45, .142), (.7, .122), (1, .17)]
def dress_r(t):
    o = np.zeros_like(t) + DRESS[-1][1]
    for (t0, r0), (t1, r1) in reversed(list(zip(DRESS, DRESS[1:]))): o = np.where(t <= t1, r0 + (r1 - r0) * sm(t0, t1, t), o)
    return o
def bmp(x, y, z, c, r): d = np.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) / r; return np.where(d >= 1, 0, (1 - d * d) ** 2)
def neck_edge(p): return .43 + .125 * np.minimum(1, (np.abs(np.arctan2(p.x, p.z)) / 1.2) ** 2)
def hf_fix(P2, p):        # her neckline must meet the skin of heads.js: there the dress takes the shape it was cut to
    x, y, z = P2.T; Y = y - 1.01; ph = np.arctan2(x, z / .66); R = dress_r((.56 - Y) / .56) + .002; X, Z = R * np.sin(ph), R * np.cos(ph); ax = np.abs(X); Z = Z + (.046 * bmp(ax, Y, Z, (.064, .38, .16), .08) + .012 * bmp(ax, Y, Z, (.03, .4, .16), .05)) * sm(-.02, .06, Z)
    w = sm(.27, .37, Y) * (1 - sm(.115, .165, np.abs(x))) * sm(.30, .1, p.arm); return P2 * (1 - w[:, None]) + np.column_stack([X, y, Z * .66]) * w[:, None]
def hf_dress(p): return np.where(p.hand + p.head > .6, -1, np.where(p.leg > .55, p.y - .85, 1.))
def hf_bodice(p): return np.where((p.arm > .3), -1, np.minimum(p.y - .985 + .05 * np.maximum(0, 1 - np.abs(p.x) / .1) * (p.z > 0), 1.315 - .05 * (p.z < 0) - .02 * sm(.05, 0, np.abs(p.x)) * (p.z > 0) - p.y))
def hf_cloth(p): return np.max([off(p, hf_dress(p), .008, .010), off(p, hf_bodice(p), .015, .001), off(p, h_cap(p, .085), .012, .001), off(p, wrist(p, .31, .465), .013, .001), off(p, h_trous(p), .006, .006), off(p, h_boot(.45)(p), .013, .006) * np.where(p.y < .04, .5, 1), off(p, h_cuff(.45)(p), .022, .003)], 0)
def hf_paint(p, A, N, lt=(.36, .22, .14)):
    A = wear(A, p, hf_dress(p), GREY, dirt=.08); A = wear(A, p, h_trous(p), (.22, .17, .15), dirt=.2); A = wear(A, p, h_boot(.45)(p), (.31, .19, .12), kind='leather'); A = wear(A, p, h_cuff(.45)(p), (.40, .26, .16), kind='leather'); A = mix(A, C(.1, .07, .05), .75 * (p.leg > .5) * (p.y < -.005))
    b = wrist(p, .31, .465); A = wear(A, p, b, lt, kind='leather'); A = straps(A, p, b, .31, .052); A = stitches(A, p, b, .007); c = h_cap(p, .085); A = wear(A, p, c, lt, kind='leather'); A = stitches(A, p, c, .009)
    j = hf_bodice(p); A = wear(A, p, j, lt, kind='leather'); A = stitches(A, p, j, .009); A = mix(A, C(.09, .06, .04), .8 * (j > .008) * (p.z > 0) * (np.abs(p.x) < .010)); return lacing(A, p, 1.02, 1.28, .034, .036)
# the dwarf: a tunic in his colour, over it a long coat of iron scales on leather, a broad belt, iron on his boots and arms.
# (made with a man's long legs, painted, and then his legs are pressed together: LEGS, as in avatar.js)
LEGS = .7
def squash(P): P[:, 1] = np.interp(P[:, 1], [-1, .035, .87, 3], [-1, .035, .035 + .835 * LEGS, 3 - .835 * (1 - LEGS)])
def hd_coat(p): return np.where((p.arm > .34) | (p.head + p.neck > .55), -1, np.minimum(np.where(p.leg > .55, p.y - .74 - .02 * np.cos(p.x * 60), 1.), 1.525 - p.y + np.abs(p.x) * .1))
def hd_cloth(p): return np.max([off(p, hm_tunic(p), .014, .014), off(p, hd_coat(p), .026, .002), off(p, h_cap(p, .13), .030, .001), off(p, wrist(p, .29, .47), .022, .001), off(p, h_trous(p), .014, .014), off(p, h_boot(.42)(p), .026, .008) * np.where(p.y < .04, .5, 1), off(p, h_cuff(.42)(p), .040, .004)], 0)
def scales(A, p, ins, w=.034, h=.030, iron=(.50, .52, .55)):
    ph = np.arctan2(p.x, p.z + .02) * .19; row = np.floor(p.y / h); u = (ph / w + .5 * (row % 2)) % 1 - .5; v = p.y / h - row      # v: 0 at a scale's lower edge
    round_ = np.abs(u) * 2; edge = .5 * round_ ** 2.4; sh = sm(edge - .02, edge + .14, v); hi = np.exp(-((v - edge - .22) / .12) ** 2); n = fbm(p.P, 70, 51); rust = sm(.56, .72, fbm(p.P, 12, 61))
    c = C(*iron) * (.38 + .5 * sh + .32 * hi + .3 * (n - .5))[..., None]; c = mix(c, C(.34, .2, .11), .55 * rust); c = mix(c, C(.72, .55, .25) * (.7 + .5 * n)[..., None], ((np.abs(u) < .07) & (np.abs(v - .8) < .10)) * .9)
    return mix(A, c, sm(.004, .008, ins))
def hd_paint(p, A, N, lt=(.30, .19, .12)):
    A = wear(A, p, hm_tunic(p), GREY, dirt=.15); A = wear(A, p, h_trous(p), (.20, .17, .15), dirt=.3); A = wear(A, p, h_boot(.42)(p), (.24, .16, .11), kind='leather'); A = wear(A, p, h_cuff(.42)(p), (.50, .42, .33)); fur = .7 + .6 * fbm(p.P, 90, 8); A = np.where((h_cuff(.42)(p) > 0)[..., None], A * fur[..., None], A)
    A = mix(A, C(.1, .07, .05), .75 * (p.leg > .5) * (p.y < -.005)); iron = C(.42, .43, .45) * (.75 + .5 * fbm(p.P, 60, 5))[..., None]; A = mix(A, iron, .9 * (p.foot > .5) * (p.z > .085) * (p.y > .0))
    b = wrist(p, .29, .47); A = wear(A, p, b, lt, kind='leather'); A = mix(A, iron, .92 * (b > .004) * (np.abs((p.at - .29) % .045 - .0225) < .014)); c = h_cap(p, .13); A = wear(A, p, c, (.46, .47, .49), kind='leather'); A = mix(A, C(.66, .49, .22) * (.7 + .5 * fbm(p.P, 50, 7))[..., None], .9 * (c > 0) * (c < .014))
    j = hd_coat(p); A = wear(A, p, j, lt, kind='leather'); A = scales(A, p, np.where((p.y > 1.055) | (p.y < .955), np.minimum(j - .008, 1.), -1)); return mix(A, C(.16, .1, .06) * (.75 + .5 * fbm(p.P, 60, 4))[..., None], .95 * (np.abs(p.y - 1.005) < .046) * (p.trunk + p.leg > .4) * (p.arm < .3))
# ---- the great foes of floors 10 and 15
# the Drowned King: swollen and grey-green, crusted with barnacles, in a coat of green bronze scales over a rotten royal skirt
def k_coat(p): return np.where((p.arm > .30) | (p.head + p.neck > .55) | (p.leg > .8), -1, np.minimum(p.y - .97, 1.50 - p.y + np.abs(p.x) * .12) - .9 * np.maximum(0, fbm(p.P, 7, 14) - .60))
def k_skirt(p): return np.where(p.arm > .3, -1, np.minimum(1.0 - p.y, p.y - .50 - rag(p, .10, 20, 6)))
def barn(p, f=30): n = vnoise(p.P, f, 91); on = sm(.55, .68, fbm(p.P, 6, 23)); return sm(.70, .80, n) * on, sm(.86, .94, n) * on       # little cones with a hole in the top
def k_cloth(p): b, h = barn(p); return np.max([off(p, k_coat(p), .022, .002), off(p, k_skirt(p), .018, .018), off(p, wrist(p, .27, .47), .018, 0)], 0) + .012 * b - .008 * h
def k_paint(p, A, N):
    A = tint(A, C(.40, .52, .49), .2, 1.3); A = mix(A, C(.20, .30, .30), .55 * sm(.45, .68, fbm(p.P, 9, 1))); A = mix(A, C(.16, .16, .30), .5 * veins(p, 12, .03) * sm(.4, .6, fbm(p.P, 5, 8))); A = mix(A, C(.55, .62, .52), .3 * sm(.55, .7, fbm(p.P, 16, 3)))
    A = mix(A, C(.13, .2, .12), .55 * np.maximum(sm(.55, .7, p.at) * p.hand, sm(.12, .0, p.y))); A = eyeholes(A, p, EYE['drowned'], .95); A = mix(A, C(.12, .2, .2), .6 * np.exp(-((np.abs(p.x)) / .035) ** 2 - ((p.y - EYE['drowned'] + .062) / .012) ** 2) * (p.z > .05))
    A = wear(A, p, k_skirt(p), (.13, .26, .27), dirt=.7); hem = k_skirt(p); A = mix(A, C(.55, .48, .22) * (.5 + .7 * fbm(p.P, 40, 5))[..., None], .8 * (hem > .012) * (hem < .03) * (p.y < .8))
    bz = C(.24, .46, .38); A = wear(A, p, k_coat(p), (.18, .24, .2), kind='leather'); A = scales(A, p, k_coat(p), .046, .040, bz); b = wrist(p, .27, .47); A = wear(A, p, b, (.30, .50, .42), kind='leather'); A = mix(A, C(.6, .48, .2), .8 * (b > .0) * (b < .012))
    c, h = barn(p); A = mix(A, C(.72, .72, .64) * (.6 + .6 * fbm(p.P, 80, 2))[..., None], .9 * c); return mix(A, C(.08, .08, .07), h)
# the Ember Lord: skin like cooled lava, cracked, fire under it (GLOW: a second picture, of what shines)
def cracks(p):
    q = p.P + (np.stack([fbm(p.P, 9, 3), fbm(p.P, 9, 4), fbm(p.P, 9, 5)], -1) - .5) * .09; a = np.exp(-(np.abs(fbm(q, 8, 40) - .5) / .010) ** 2); b = np.exp(-(np.abs(fbm(q, 15, 44) - .5) / .014) ** 2) * sm(.42, .6, fbm(p.P, 5, 9)); return np.clip(a + .7 * b, 0, 1)
def e_belt(p): return np.where(p.arm > .3, -1, np.minimum(1.03 - p.y, p.y - .90))
def e_loin(p): return np.where(p.arm > .3, -1, np.minimum(.95 - p.y, p.y - .66 - rag(p, .08, 20, 6)))
def bare(p): return 1 - np.maximum(sm(-.002, .004, e_belt(p)), np.maximum(sm(-.002, .004, e_loin(p)), sm(-.002, .004, wrist(p, .30, .48))))
def e_cloth(p): return np.max([off(p, e_belt(p), .030, .001), off(p, e_loin(p), .018, .014), off(p, wrist(p, .30, .48), .026, 0)], 0) - .006 * cracks(p) * bare(p) + .006 * (fbm(p.P, 26, 6) - .5) * bare(p)
def e_paint(p, A, N):
    A = tint(A, C(.17, .14, .14), .15, 1.1); n = fbm(p.P, 34, 2); A = A * (.65 + .8 * n)[..., None]; A = mix(A, C(.30, .25, .23), .5 * sm(.58, .74, fbm(p.P, 13, 7))); c = cracks(p) * bare(p); halo = np.exp(-(np.abs(fbm(p.P, 8, 40) - .5) / .05) ** 2) * bare(p)
    A = mix(A, C(.42, .12, .04), .35 * halo); A = mix(A, C(1., .45, .08), c); A = eyeholes(A, p, EYE['ember'], .9); iron = C(.20, .20, .22) * (.7 + .6 * fbm(p.P, 50, 5))[..., None]
    A = wear(A, p, e_loin(p), (.24, .10, .07), dirt=.6); A = wear(A, p, e_belt(p), (.2, .2, .22), kind='leather'); A = mix(A, iron, .8 * (e_belt(p) > .006)); b = wrist(p, .30, .48); A = wear(A, p, b, (.2, .2, .22), kind='leather'); return mix(A, C(.45, .30, .12), .8 * (b > 0) * (b < .012))
def e_glow(p): c = cracks(p) * bare(p); hot = sm(.35, .62, fbm(p.P, 4, 12)); k = c * (.35 + .65 * hot); return np.clip(np.stack([k, k * (.22 + .38 * hot * c), k * .05], -1), 0, 1)
# the Golden Knight: plate from neck to toe over black mail; tarnished gold, engraved, its bands of blackened steel. (Helm, shoulders, knees, cape: trims.js)
def n_cuir(p): return np.where((p.arm > .30) | (p.head + p.neck > .5) | (p.leg > .75), -1, np.minimum(p.y - 1.01 + .05 * np.maximum(0, 1 - np.abs(p.x) / .16) * (p.z > 0), 1.52 - p.y + np.abs(p.x) * .06))
def n_fauld(p): return np.where(p.arm > .3, -1, np.minimum(1.03 - p.y, p.y - .80))
n_upper = lambda p: wrist(p, .06, .235); n_fore = lambda p: wrist(p, .33, .515); n_hand = lambda p: np.where(p.arm > .5, p.at - .53, -1.)
def n_thigh(p): return np.where(p.leg > .5, np.minimum(p.y - .535, .82 - p.y), -1)
def n_greave(p): return np.where(p.leg > .5, np.minimum(p.y - .10, .425 - p.y), -1)
def n_foot(p): return np.where(p.leg > .5, .105 - p.y, -1)
def n_plate(p): return np.max([n_cuir(p), n_fauld(p), n_upper(p), n_fore(p), n_thigh(p), n_greave(p)], 0)
def n_step(p): return ((1.03 - p.y) % .058) / .058                # 0 at the top of a band, 1 at its lower edge, where it stands out over the next
def n_cloth(p):
    ridge = .016 * np.exp(-(p.x / .022) ** 2) * (p.z > 0) * p.trunk * sm(1.02, 1.12, p.y) * sm(1.5, 1.40, p.y)
    shin = .012 * np.exp(-((np.abs(p.x) - .1) / .016) ** 2) * (p.z > 0) * sm(.10, .16, p.y) * sm(.42, .36, p.y)
    return np.max([.008 + 0 * p.x, off(p, n_cuir(p), .040, 0) + ridge * (n_cuir(p) > 0), off(p, n_fauld(p), .030, 0) + .016 * n_step(p) * (n_fauld(p) > 0), off(p, n_upper(p), .022, 0), off(p, n_fore(p), .024, 0), off(p, n_hand(p), .007, 0), off(p, n_thigh(p), .024, 0), off(p, n_greave(p), .022, 0) + shin * (n_greave(p) > 0), off(p, n_foot(p), .014, 0)], 0) * np.where(p.head > .5, 0, 1) - .008 * (p.head > .5)
def gilt(p, col=(.66, .49, .17), dark=.6):     # beaten gold gone dull in its hollows, scratched bright here and there
    n = fbm(p.P, 42, 3); d = fbm(p.P, 7, 21); fine = fbm(p.P * C(1, .25, 1), 190, 8); c = C(*col) * (.70 + .42 * n + .22 * (fine - .5))[..., None]
    c = mix(c, C(.15, .10, .045), dark * sm(.50, .74, d)); c = mix(c, C(.95, .80, .46), .6 * np.exp(-(np.abs(fbm(p.P * C(1, .35, .8), 26, 31) - .5) / .006) ** 2) * sm(.5, .62, fbm(p.P, 9, 33))); return c
def n_paint(p, A, N):
    u = np.arctan2(p.x, p.z + .001) * .16; ring = np.sin(p.y * 520) * np.sin((u + p.at * .7) * 520 + 1.57 * (np.floor(p.y * 165) % 2)); A = C(.17, .165, .17) * (.55 + .55 * sm(-.3, .8, ring) + .4 * (fbm(p.P, 30, 2) - .5))[..., None]
    steel = C(.20, .20, .225) * (.7 + .6 * fbm(p.P, 38, 6))[..., None]; engr = C(.13, .08, .035)
    def plate(A, ins, c, edge=True):
        sh = sm(-.022, 0, ins) * (ins <= 0); A = A * (1 - .6 * sh)[..., None]; k = sm(-.001, .001, ins); A = mix(A, c, k)
        if edge:                        # a raised rim, a cut line inside it, and a row of rivets
            A = mix(A, C(.88, .70, .34) * (.8 + .4 * fbm(p.P, 50, 9))[..., None], .75 * (ins > 0) * (ins < .008)); A = mix(A, engr, .85 * (np.abs(ins - .0105) < .0022))
        return A
    g = gilt(p); A = plate(A, n_fauld(p), g, False); st = n_step(p); f = n_fauld(p) > 0; band = np.floor((1.03 - p.y) / .058) % 2
    A = mix(A, steel, .95 * f * (band > .5)); A = mix(A, C(.86, .68, .32), .8 * f * (st > .84)); A = mix(A, C(.03, .025, .02), .75 * f * (st < .10))
    A = plate(A, n_cuir(p), g); front = (p.z > 0) * (n_cuir(p) > .014); r = np.hypot(p.x, p.y - 1.315); a = np.arctan2(p.x, p.y - 1.315)
    # a sun cut into the breastplate, its rays running out to the rim; vines beside it
    ray = (np.abs(((a / (2 * np.pi) * 16) % 1) - .5) < .30 * sm(.17, .045, r)) * (r > .052) * (r < .165); A = mix(A, engr, .78 * front * ray); A = mix(A, engr, .9 * front * (np.abs(r - .048) < .0035)); A = mix(A, C(.93, .74, .36), .7 * front * (r < .044)); A = mix(A, engr, .7 * front * (np.abs(r - .026) < .0022))
    vine = np.abs(np.sin(p.y * 62 + 2.2 * np.sin(np.abs(p.x) * 48)) * .5 + np.sin(np.abs(p.x) * 74 + 1.5 * np.sin(p.y * 40)) * .5) < .075; A = mix(A, engr, .6 * (n_cuir(p) > .016) * vine * ((r > .185) | (p.z < 0)))
    A = mix(A, steel, .95 * (n_cuir(p) > 0) * (np.abs(p.y - 1.115) < .016)); A = mix(A, engr, .9 * (n_cuir(p) > 0) * (np.abs(np.abs(p.y - 1.115) - .018) < .002))
    for q in (n_upper, n_fore, n_thigh, n_greave): A = plate(A, q(p), g)
    A = mix(A, engr, .55 * vine * (np.maximum(n_thigh(p), np.maximum(n_fore(p), n_greave(p))) > .018) * (fbm(p.P, 8, 77) > .42))
    lam = (p.at % .024) / .024; h = n_hand(p); A = plate(A, h, steel * 1.15, False); A = mix(A, C(.03, .03, .03), .7 * (h > 0) * (lam < .16)); A = mix(A, g, .9 * (h > 0) * (lam > .16) * (np.floor(p.at / .024) % 3 < 1))
    fo = n_foot(p); lf = (p.z % .034) / .034; A = plate(A, fo, g, False); A = mix(A, C(.05, .035, .02), .75 * (fo > 0) * (lf < .13)); A = mix(A, C(.07, .05, .04), .85 * (p.foot > .5) * (p.y < .004))
    A = A * (1 - .45 * sm(.35, .0, p.y) * fbm(p.P, 12, 15))[..., None]; return mix(A, C(.012, .010, .010), (p.head > .45) * 1.)        # (nothing but dark inside the helm)
covered = lambda *f: lambda p: -np.max([g(p) for g in f], 0)

L3 = 'old_caucasian_male/old_lightskinned_male_diffuse.png'; L2 = 'middleage_caucasian_male/middleage_lightskinned_male_diffuse.png'; L1 = 'young_caucasian_male/young_lightskinned_male_diffuse.png'
EYE = dict.fromkeys(['zombie', 'goblin', 'orc', 'brute', 'ghoul', 'bloater', 'bandit', 'sorcerer', 'necro', 'drowned', 'ember', 'knight'], 1.665)
face = lambda **k: {n.replace('__', '/').replace('_', '-'): v for n, v in k.items()}
KINDS = {
    'man': dict(macro=(0, .5, .5), skin=L1),
    'zombie': dict(macro=(.7, .3, .28), skin=L3, curl={'L': .28, 'R': .4}, loose=(z_shirt, 10), cloth=z_cloth, paint=z_paint, mix={'cheek/*-cheek-volume-decr': 1.1, 'mouth/mouth-scale-horiz-incr': .5, 'head/head-fat-decr': .8, 'chin/chin-jaw-drop-incr': .5}),
    'goblin': dict(macro=(.75, .42, .3), skin=L3, sh=.2, wide=.93, head=1.34, hand=1.3, foot=1.3, arm=.98, curl={'L': .5, 'R': .95}, cloth=g_cloth, paint=g_paint,
                   mix={'ears/*-ear-shape-pointed': 1.6, 'ears/*-ear-scale-incr': 1.9, 'ears/*-ear-wing-incr': 1.6, 'nose/nose-scale-depth-incr': 1.6, 'nose/nose-hump-incr': 1.5, 'nose/nose-scale-vert-incr': .8, 'nose/nose-point-down': 1.0, 'chin/chin-prominent-incr': 1.3, 'chin/chin-width-decr': .8, 'mouth/mouth-scale-horiz-incr': 1.4, 'forehead/forehead-trans-backward': .9, 'cheek/*-cheek-bones-incr': 1.2, 'stomach/stomach-tone-decr': .8}),
    'orc': dict(macro=(.25, 1, .62), skin=L2, sh=.262, wide=1.1, deep=1.05, head=1.12, hand=1.2, foot=1.2, arm=1.13, leg=1.08, curl={'L': .8, 'R': .95}, cloth=o_cloth, paint=o_paint,
                mix={'ears/*-ear-shape-pointed': 1.5, 'ears/*-ear-scale-incr': .9, 'ears/*-ear-wing-incr': .8, 'nose/nose-scale-horiz-incr': 1.3, 'nose/nose-base-up': 1.0, 'nose/nose-flaring-incr': 1.4, 'nose/nose-scale-vert-decr': .8, 'chin/chin-width-incr': 1.4, 'chin/chin-prognathism-incr': 1.5, 'chin/chin-height-incr': .5, 'mouth/mouth-scale-horiz-incr': 1.3, 'mouth/mouth-angles-down': .8, 'forehead/forehead-trans-backward': 1.0, 'forehead/forehead-nubian-incr': .7, 'head/head-square': .8}),
    'brute': dict(macro=(.45, .92, 1), skin=L2, sh=.275, wide=1.13, deep=1.02, head=1.0, headz=.03, hand=1.35, foot=1.3, arm=1.2, leg=1.12, curl={'L': .6, 'R': .95}, cloth=o_cloth, paint=lambda p, A, N: o_paint(p, A, N, 'brute', C(.46, .45, .33), C(.27, .25, .18)),
                  mix={'ears/*-ear-shape-pointed': 1.2, 'nose/nose-scale-horiz-incr': 1.6, 'nose/nose-base-up': 1.2, 'nose/nose-flaring-incr': 1.5, 'chin/chin-width-incr': 1.6, 'chin/chin-prognathism-incr': 1.6, 'mouth/mouth-scale-horiz-incr': 1.5, 'mouth/mouth-angles-down': 1, 'forehead/forehead-trans-backward': 1.3, 'head/head-square': 1, 'neck/neck-scale-horiz-incr': 1.2}),
    'ghoul': dict(macro=(.6, .1, 0), skin=L3, sh=.215, wide=.92, deep=.86, head=1.05, headz=.035, hand=1.35, foot=1.25, arm=.93, leg=.92, curl={'L': .42, 'R': .42}, cloth=gh_cloth, paint=gh_paint,
                  mix={'ears/*-ear-shape-pointed': 1.7, 'ears/*-ear-scale-incr': .9, 'nose/nose-scale-depth-decr': 1.9, 'nose/nose-base-up': 1.2, 'cheek/*-cheek-volume-decr': 1.7, 'cheek/*-cheek-bones-incr': 1.2, 'mouth/mouth-scale-horiz-incr': 1.8, 'head/head-fat-decr': 1.2, 'chin/chin-prognathism-incr': .9, 'head/head-scale-vert-incr': .8, 'torso/torso-muscle-pectoral-decr': .6}),
    'bloater': dict(macro=(.5, .1, 1), skin=L3, sh=.27, wide=1.16, deep=1.3, head=1.03, hand=1.12, foot=1.1, arm=1.1, leg=1.05, curl={'L': .3, 'R': .3}, cloth=b_cloth, paint=b_paint, mix={'stomach/stomach-pregnant-incr': 1.0, 'head/head-fat-incr': 1.3, 'chin/chin-width-incr': .7, 'neck/neck-scale-horiz-incr': 1}),
    'bandit': dict(boots=1, macro=(.2, .68, .48), skin=L1, curl={'L': .5, 'R': .98}, loose=(lambda p: np.maximum(m_jerkin(p), np.minimum(m_shirt(p), .02 * (p.arm > .3))), 22), cloth=m_cloth, paint=m_paint, mix={'chin/chin-width-incr': .4, 'nose/nose-hump-incr': .5, 'eyebrows/eyebrows-angle-down': .8}),
    'sorcerer': dict(boots=1, macro=(.55, .35, .35), skin=L2, curl={'L': .98, 'R': .3}, loose=(r_robe, 60), cloth=r_cloth, paint=lambda p, A, N: slipper(r_paint(p, A, N), p), mix={'cheek/*-cheek-volume-decr': 1, 'cheek/*-cheek-bones-incr': .8, 'nose/nose-hump-incr': .8, 'chin/chin-triangle': .5, 'eyebrows/eyebrows-angle-down': 1}),
    'necro': dict(boots=1, macro=(1, .1, .1), skin=L3, curl={'L': .98, 'R': .3}, loose=(r_robe, 60), cloth=r_cloth, paint=lambda p, A, N: slipper(r_paint(p, A, N, (.2, .2, .24), C(.44, .45, .40), (.1, .1, .1), 'necro'), p), mix={'cheek/*-cheek-volume-decr': 1.5, 'nose/nose-hump-incr': 1, 'head/head-fat-decr': 1}),
    'drowned': dict(macro=(.8, .85, .95), skin=L3, sh=.282, wide=1.17, deep=1.16, head=.98, headz=.03, hand=1.3, foot=1.25, arm=1.18, leg=1.14, curl={'L': .5, 'R': .98}, cloth=k_cloth, paint=k_paint,
                    mix={'cheek/*-cheek-volume-decr': .8, 'cheek/*-cheek-bones-incr': 1, 'head/head-fat-incr': .4, 'nose/nose-scale-depth-decr': .6, 'nose/nose-hump-incr': .8, 'mouth/mouth-scale-horiz-incr': 1, 'mouth/mouth-angles-down': 1, 'chin/chin-width-incr': .8, 'neck/neck-scale-horiz-incr': 1.2, 'forehead/forehead-scale-vert-incr': .4}),
    'ember': dict(macro=(.25, 1, .72), skin=L2, sh=.302, wide=1.17, deep=1.1, head=.98, headz=.03, hand=1.38, foot=1.35, arm=1.28, leg=1.2, curl={'L': .7, 'R': .98}, cloth=e_cloth, paint=e_paint, glow=e_glow,
                  mix={'ears/*-ear-shape-pointed': 1.6, 'nose/nose-scale-horiz-incr': 1.2, 'nose/nose-base-up': 1.3, 'nose/nose-flaring-incr': 1.4, 'chin/chin-width-incr': 1.2, 'chin/chin-prominent-incr': 1, 'chin/chin-prognathism-incr': .8, 'cheek/*-cheek-bones-incr': 1.3, 'cheek/*-cheek-volume-decr': 1, 'mouth/mouth-scale-horiz-incr': 1.4, 'mouth/mouth-angles-down': .6, 'eyebrows/eyebrows-angle-down': 1.2, 'eyebrows/eyebrows-trans-forward': 1.2, 'forehead/forehead-trans-backward': .8, 'neck/neck-scale-horiz-incr': 1.4}),
    'knight': dict(boots=1, macro=(.2, .8, .5), skin=L1, sh=.262, wide=1.12, deep=1.06, head=.94, headz=.02, hand=1.24, foot=1.28, arm=1.16, leg=1.16, curl={'L': .6, 'R': .98}, loose=(n_plate, 34), cloth=n_cloth, paint=n_paint),
    'hero-m': dict(hero=1, macro=(.1, .72, .5), g=.108, deep=.98, sole=.06, foot=1.0, turn=.0, joints=hero_joints(.225), tris=8000, loose=(lambda p: np.maximum(hm_jerkin(p), .02 * (p.trunk > .5)), 14), cloth=hm_cloth, paint=hm_paint, tint=lambda p: np.minimum(hm_tunic(p), covered(hm_jerkin, h_cap, h_trous, lambda q: wrist(q, .30, .47))(p) + .004),
                   keep=lambda p: (p.hand < .45) & (p.y < 1.625) & (p.head < .5)),
    'hero-d': dict(hero=1, macro=(.35, .95, .82), g=.108, wide=1.13, deep=1.12, arm=1.2, leg=1.16, sole=.06, foot=1.12, turn=.0, joints=hero_joints(.262), tris=8000, loose=(lambda p: np.maximum(hd_coat(p), .02 * (p.trunk > .5)), 18), cloth=hd_cloth, paint=hd_paint, squash=squash,
                   tint=lambda p: np.minimum(hm_tunic(p), covered(hd_coat, lambda q: h_cap(q, .13), h_trous, lambda q: wrist(q, .29, .47))(p) + .004), keep=lambda p: (p.hand < .45) & (p.y < 1.625) & (p.head < .5)),
    'hero-f': dict(hero=1, sex='female', macro=(0, .55, .42), g=.108, sole=.06, foot=.95, turn=.0, arm=.98, joints=hero_joints(.185), tris=8000, loose=(lambda p: np.maximum(hf_bodice(p), .012 * (p.trunk > .5)), 8), cloth=hf_cloth, paint=hf_paint, fix=hf_fix, tint=lambda p: np.minimum(hf_dress(p), covered(hf_bodice, lambda q: h_cap(q, .085), h_trous, lambda q: wrist(q, .31, .465))(p) + .004),
                   keep=lambda p: (p.hand < .45) & (p.head < .5) & ((p.y - 1.01 < neck_edge(p) + .012) | (np.abs(p.x) > .15)) & (p.y < 1.60)),
}
