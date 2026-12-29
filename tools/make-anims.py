#!/usr/bin/env python3
# Turns the CC0 "Universal Animation Library" 1 and 2 by Quaternius (https://quaternius.com) into js/anims.js:
# only the movements the game uses, only the bones it has, turned onto our skeleton (arms hanging, facing +z,
# left-handed like Babylon). Needs numpy.   tools/make-anims.py <library1.glb> <library2.glb>
import json, struct, sys, base64, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); FPS = 24
# our name: (clip in the library, which library, start, end; kind)
CLIPS = {'idle': ('Idle_Loop', 0, 'loop'), 'torch': ('Idle_Torch_Loop', 0, 'loop'), 'walk': ('Walk_Loop', 0, 'loop'), 'jog': ('Jog_Fwd_Loop', 0, 'loop'),
  'sprint': ('Sprint_Loop', 0, 'loop'), 'crouch': ('Crouch_Idle_Loop', 0, 'loop'), 'sneak': ('Crouch_Fwd_Loop', 0, 'loop'),
  'jump': ('Jump_Start', 0, 'once'), 'air': ('Jump_Loop', 0, 'loop'), 'land': ('Jump_Land', 0, 'once'), 'death': ('Death01', 0, 'once'),
  'hit': ('Hit_Chest', 0, 'once'), 'slash': ('Sword_Regular_A', 1, 'once'), 'slashRec': ('Sword_Regular_A_Rec', 1, 'once'), 'guard': ('Idle_Shield_Loop', 1, 'loop'),
  # the monsters' own
  'zidle': ('Zombie_Idle_Loop', 1, 'loop'), 'zwalk': ('Zombie_Walk_Fwd_Loop', 1, 'loop'), 'zclaw': ('Zombie_Scratch', 1, 'once'), 'ready': ('Sword_Idle', 0, 'loop'), 'chop': ('Sword_Attack', 0, 'once'),
  'cutB': ('Sword_Regular_B', 1, 'once'), 'cutBRec': ('Sword_Regular_B_Rec', 1, 'once'), 'cutC': ('Sword_Regular_C', 1, 'once'), 'hook': ('Melee_Hook', 1, 'once'), 'headhit': ('Hit_Head', 0, 'once'), 'knock': ('Hit_Knockback', 1, 'once'),
  'mount': ('ClimbUp_1m_RM', 1, 'once'),
  'spellIdle': ('Spell_Simple_Idle_Loop', 0, 'loop'), 'spell': ('Spell_Simple_Shoot', 0, 'once')}
BONES = ['hips', 'torso', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'clavR', 'armR', 'foreR', 'hipL', 'kneeL', 'ankleL', 'toeL', 'hipR', 'kneeR', 'ankleR', 'toeR']
PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 13, 0, 15, 16, 17]
S1 = ['DEF-hips', 'DEF-spine.001', 'DEF-spine.003', 'DEF-neck', 'DEF-head', 'DEF-shoulder.L', 'DEF-upper_arm.L', 'DEF-forearm.L', 'DEF-shoulder.R', 'DEF-upper_arm.R', 'DEF-forearm.R',
  'DEF-thigh.L', 'DEF-shin.L', 'DEF-foot.L', 'DEF-toe.L', 'DEF-thigh.R', 'DEF-shin.R', 'DEF-foot.R', 'DEF-toe.R']
S2 = ['pelvis', 'spine_01', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r',
  'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']
THIGH, SHIN = 0.43, 0.405            # our leg, hip to knee to ankle (avatar.js)

def qm(a, b):
    x1, y1, z1, w1 = np.moveaxis(a, -1, 0); x2, y2, z2, w2 = np.moveaxis(b, -1, 0)
    return np.stack([w1*x2+x1*w2+y1*z2-z1*y2, w1*y2-x1*z2+y1*w2+z1*x2, w1*z2+x1*y2-y1*x2+z1*w2, w1*w2-x1*x2-y1*y2-z1*z2], -1)
qc = lambda q: q * np.array([-1, -1, -1, 1.0])
def qr(q, v):
    u = q[..., :3]; w = q[..., 3:]; v = np.broadcast_to(np.asarray(v, float), u.shape); t = 2 * np.cross(u, v); return v + w * t + np.cross(u, t)

class Glb:
    def __init__(s, p):
        b = open(p, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; s.j = json.loads(b[20:20 + n]); s.bin = b[28 + n:]
        s.nodes = s.j['nodes']; s.name = {x.get('name'): i for i, x in enumerate(s.nodes)}; s.par = {c: i for i, x in enumerate(s.nodes) for c in x.get('children', [])}
    def acc(s, i):
        a = s.j['accessors'][i]; v = s.j['bufferViews'][a['bufferView']]; k = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]; assert a['componentType'] == 5126 and 'byteStride' not in v
        return np.frombuffer(s.bin, '<f4', a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k).astype(float)
    def pose(s, clip, ts):
        """world rotations and positions of every node at the times ts (clip None: the rest pose)"""
        loc = {}
        for i, n in enumerate(s.nodes): loc[i] = [np.tile(np.array(n.get('translation', [0, 0, 0]), float), (len(ts), 1)), np.tile(np.array(n.get('rotation', [0, 0, 0, 1]), float), (len(ts), 1))]
        if clip:
            a = next(x for x in s.j['animations'] if x['name'] == clip)
            for c in a['channels']:
                sm = a['samplers'][c['sampler']]; t = s.acc(sm['input'])[:, 0]; v = s.acc(sm['output']).copy(); p = c['target']['path']
                if p == 'scale': continue
                if p == 'rotation':
                    for k in range(1, len(v)):
                        if np.dot(v[k], v[k - 1]) < 0: v[k] = -v[k]
                r = np.stack([np.interp(ts, t, v[:, q]) for q in range(v.shape[1])], -1)
                if p == 'rotation': r /= np.linalg.norm(r, axis=-1, keepdims=True)
                loc[c['target']['node']][0 if p == 'translation' else 1] = r
        W = {}
        def w(i):
            if i not in W:
                if i in s.par: P, Q = w(s.par[i]); W[i] = (P + qr(Q, loc[i][0]), qm(Q, loc[i][1]))
                else: W[i] = tuple(loc[i])
            return W[i]
        return w
    def length(s, clip):
        a = next(x for x in s.j['animations'] if x['name'] == clip); return max(s.j['accessors'][x['input']]['max'][0] for x in a['samplers'])

libs = [Glb(sys.argv[1]), Glb(sys.argv[2])]; names = [S1, S2]; out = {}; blob = b''
flip = np.array([1, -1, -1, 1.0])          # mirror x: right-handed to Babylon's left-handed
for key, (clip, L, kind) in CLIPS.items():
    g = libs[L]; ids = [g.name[n] for n in names[L]]; T = g.length(clip); n = max(2, int(round(T * FPS)) + 1); ts = np.linspace(0, T, n)
    w, r = g.pose(clip, ts), g.pose(None, np.zeros(1)); G = []
    for b, i in zip(BONES, ids):
        D = qm(w(i)[1], qc(r(i)[1]))
        if b[:3] in ('arm', 'for'):         # rest there: arms out to the sides; ours: hanging
            nx = ids[BONES.index('fore' + b[-1])]; up = ids[BONES.index('arm' + b[-1])]; d = r(nx)[0][0] - r(up)[0][0]; d /= np.linalg.norm(d)
            a = np.arctan2(d[0], -d[1]); D = qm(D, np.array([0, 0, np.sin(a / 2), np.cos(a / 2)])[None])
        G.append(D * flip)
    loc = []
    for k, p in enumerate(PARENT):
        q = G[k] if p < 0 else qm(qc(G[p]), G[k]); q /= np.linalg.norm(q, axis=-1, keepdims=True)
        if q[0, 3] < 0: q = -q
        for t in range(1, n):
            if np.dot(q[t], q[t - 1]) < 0: q[t] = -q[t]
        loc.append(q)
    H, Hr = w(ids[0])[0], r(ids[0])[0][0]
    leg = sum(np.linalg.norm(r(ids[BONES.index(a)])[0][0] - r(ids[BONES.index(b)])[0][0]) for a, b in (('hipL', 'kneeL'), ('kneeL', 'ankleL'))); sc = (THIGH + SHIN) / leg
    pos = (H - Hr) * np.array([-1, 1, 1]) * sc
    # our feet: the lowest of heel and toe over the clip on the ground, and how fast the standing foot moves back (the clip's own speed)
    feet = []
    for s, x in (('L', -0.095), ('R', 0.095)):
        q = [G[BONES.index(b + s)] for b in ('hip', 'knee', 'ankle', 'toe')]; P = qr(G[0], [x, -0.06, 0]) + qr(q[0], [0, -THIGH, 0]) + qr(q[1], [0, -SHIN, 0])
        ball = P + qr(q[2], [0, -0.06, 0.1]); feet.append((P + qr(q[2], [0, -0.06, -0.05]), ball, ball + qr(q[3], [0, 0, 0.09])))
    low = np.min([p[:, 1] for f in feet for p in f], 0) + pos[:, 1]
    base = 0.93
    if key in ('jump', 'air', 'land', 'death'): off = None if key != 'death' else 0
    pos[:, 1] -= (np.min(low) + base) if key not in ('air', 'jump', 'death', 'mount') else 0
    speed = 0
    if key in ('walk', 'jog', 'sprint', 'sneak', 'zwalk'):
        dt = ts[1]; v = []
        for f in feet:
            y = f[1][:, 1] + pos[:, 1] + base; z = f[1][:, 2]; vz = -np.gradient(z, dt); on = y < 0.035; v += list(vz[on & (vz > 0)])
        speed = float(np.median(v))
    if kind == 'loop': pos[:, [0, 2]] -= pos[:, [0, 2]].mean(0)
    print(f'{key:9} {clip:22} {T:.2f}s {n} frames  hips y {pos[:,1].min():+.3f}..{pos[:,1].max():+.3f}  speed {speed:.2f} m/s  seam {np.max(np.abs(np.array(loc)[:, 0] - np.array(loc)[:, -1])):.3f}')
    if key in ('slash', 'chop', 'cutB', 'cutC', 'hook', 'zclaw', 'spell'):      # when the hand is fastest: the moment of the blow
        for h in 'LR':
            c = qr(G[BONES.index('chest')], [-.225 if h == 'L' else .225, .24, 0]) + qr(G[BONES.index('arm' + h)], [0, -.28, 0]) + qr(G[BONES.index('fore' + h)], [0, -.3, 0]); v = np.linalg.norm(np.gradient(c, ts[1], axis=0), axis=1); print('   ', h, 'fastest at', round(float(np.argmax(v) / (n - 1)), 2), 'reach forward', c[:, 2].round(2)[::max(1, n // 12)].tolist())
    data = np.concatenate([np.moveaxis(np.array(loc), 0, 1).reshape(n, -1) * 32767, pos * 10000], 1).round().astype('<i2')
    out[key] = {'t': round(T, 4), 'n': n, 'loop': kind == 'loop', 'at': len(blob) // 2, **({'speed': round(speed, 3)} if speed else {})}; blob += data.tobytes()
js = f'''// Recorded human movement for the characters, made by tools/make-anims.py from the "Universal Animation Library" 1 and 2
// by Quaternius (https://quaternius.com, CC0: free for any use). For every frame: a rotation for each bone, then where the hips are.
export const BONES = {json.dumps(BONES)};
export const PARENT = {json.dumps(PARENT)};
export const CLIPS = {json.dumps(out)};
const bin = atob('{base64.b64encode(blob).decode()}'), u8 = new Uint8Array(bin.length);
for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
export const DATA = new Int16Array(u8.buffer);
'''
open(os.path.join(HERE, '..', 'js', 'anims.js'), 'w').write(js); print('js/anims.js', len(js) // 1024, 'KB')
