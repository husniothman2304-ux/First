# Makes the pictures on the 3D Print page (assets/img/print/*.jpg): what is inside a print
# at each strength, and how smooth each print quality looks. True scale, built line by line
# the way a printer lays it down (0.45 mm wide lines).
#   blender -b --factory-startup --python tools/print-guide-pictures.py -- KIT_FOLDER OUT_FOLDER [only]
# KIT_FOLDER holds real.py from the blender-realism skill. Then, with ffmpeg: scale=880:-1 (quality-*: crop=760:570:140:150 first), -q:v 4.
import sys, math, os, random
import bpy
args = sys.argv[sys.argv.index('--') + 1:]
sys.path.insert(0, args[0]); import real as R
OUT, ONLY = args[1], args[2] if len(args) > 2 else ''
MM, W = .001, .45
COLOUR = '#e08a04'

def mesh(name, v, f, mat):
    me = bpy.data.meshes.new(name); me.from_pydata([(x * MM, y * MM, z * MM) for x, y, z in v], [], f); me.validate(); me.materials.append(mat)
    me.shade_smooth(); o = R.link(bpy.data.objects.new(name, me)); return o

def bead(v, f, pts, z, h, closed=False, w=W):
    """one line of melted plastic along pts, squashed to height h"""
    n, k, base = len(pts), 10, len(v)
    for i, (x, y) in enumerate(pts):
        a = pts[i - 1] if (i or closed) else pts[i]; b = pts[(i + 1) % n] if (i < n - 1 or closed) else pts[i]
        dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1; nx, ny = -dy / L, dx / L
        for j in range(k):
            t = 2 * math.pi * j / k; c, s = math.cos(t), math.sin(t)
            p = math.copysign(abs(c) ** .6, c) * w / 2 * 1.06; q = math.copysign(abs(s) ** .6, s) * h / 2 * 1.04
            v.append((x + nx * p, y + ny * p, z + q))
    for i in range(n if closed else n - 1):
        for j in range(k):
            a, b = base + i * k, base + ((i + 1) % n) * k
            f.append((a + j, a + (j + 1) % k, b + (j + 1) % k, b + j))
    if not closed:
        f.append(tuple(base + j for j in range(k))); f.append(tuple(base + (n - 1) * k + j for j in reversed(range(k))))

def sdf(x, y, a, b, r):
    qx, qy = abs(x) - a + r, abs(y) - b + r
    return math.hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - r

def outline(a, b, r, seg=10):
    out = []
    for cx, cy, s in ((a - r, b - r, 0), (r - a, b - r, 1), (r - a, r - b, 2), (a - r, r - b, 3)):
        for i in range(seg + 1): t = math.pi / 2 * (s + i / seg); out.append((cx + r * math.cos(t), cy + r * math.sin(t)))
    return out

def block(density, walls, mat):
    """a 46 x 34 x 11 mm part with its top skin only on the far side, so the inside shows"""
    A, B, RAD, H, LH = 23, 17, 5, 11, .25
    rnd = random.Random(4); v, f = [], []; n = round(H / LH); skin = 4; edge = 7.5
    ia, ib, ir = A - walls * W, B - walls * W, max(.5, RAD - walls * W)
    gap = 2 * W / density
    def clip(px, py, dx, dy):
        inside = [t / 4 for t in range(-160, 161) if sdf(px + dx * t / 4, py + dy * t / 4, ia, ib, ir) < 0]
        if len(inside) < 2: return None
        ends = []
        for t, s in ((inside[0], -1), (inside[-1], 1)):
            lo, hi = 0, .25
            for _ in range(8):
                m = (lo + hi) / 2
                if sdf(px + dx * (t + s * m), py + dy * (t + s * m), ia, ib, ir) < 0: lo = m
                else: hi = m
            ends.append(t + s * lo)
        return [(px + dx * t, py + dy * t) for t in ends]
    for i in range(n):
        z = (i + .5) * LH
        for w in range(walls):
            o = W / 2 + w * W; j = rnd.uniform(-.018, .018)
            bead(v, f, outline(A - o + j, B - o + j, max(.4, RAD - o)), z, LH, True)
        if i < n - skin - 0:
            for s in (-1, 1):
                for m in range(-40, 41):
                    c = clip(-s * .7071 * m * gap, .7071 * m * gap, .7071, s * .7071)
                    if c and math.dist(*c) > .5: bead(v, f, c, z + (.006 if s > 0 else 0), LH)
    # far side: closed top
    for i in range(skin):
        y = edge
        while y < ib:
            c = clip(0, y, 1, 0)
            if c: bead(v, f, c, (n - skin + i + .5) * LH, LH)
            y += W
    return mesh('block', v, f, mat)

def dome(lh, mat, name):
    """a round knob, 15 mm wide: each layer is a flat step, so thick layers show as stairs"""
    R0, base, prof, rnd, ob = 7.5, 2.2, [], random.Random(2), None
    H = base + 6.4; n = round(H / lh); v, f = [], []; seg = 220
    rad = lambda z: R0 if z < base else R0 * math.sqrt(max(0, 1 - ((z - base) / 6.6) ** 2)) ** .9
    rings = []
    for i in range(n):
        z0, r = i * lh, rad((i + .5) * lh)
        r += rnd.uniform(-.03, .03) * lh
        for t in range(7):
            a = -math.pi / 2 + math.pi * t / 6
            rings.append((max(.05, r - lh * .62 + lh * .62 * math.cos(a) ** .8 if abs(math.cos(a)) > 1e-6 else r - lh * .62), z0 + lh * (.5 + .5 * math.sin(a))))
    for r, z in rings:
        for s in range(seg): t = 2 * math.pi * s / seg; v.append((r * math.cos(t), r * math.sin(t), z))
    for i in range(len(rings) - 1):
        for s in range(seg): f.append((i * seg + s, i * seg + (s + 1) % seg, (i + 1) * seg + (s + 1) % seg, (i + 1) * seg + s))
    f.append(tuple((len(rings) - 1) * seg + s for s in range(seg)))
    return mesh(name, v, f, mat)

def stage(size):
    desk = R.plastic('desk', '#17181c', size=size, rough=.5, sss=0, relief=.25)
    bpy.ops.mesh.primitive_plane_add(size=3); bpy.context.object.data.materials.append(desk)
    R.world(color='#8d95a3', strength=.16)

def scene(name):
    R.setup((1040, 780), samples=200, threshold=.01, still=True, look='AgX - Medium High Contrast', exposure=-.1)
    if name.startswith('inside'):
        mat = R.plastic('filament', COLOUR, size=.046, rough=.36, sss=.06, relief=.12)
        stage(.3); d, w = {'light': (.15, 2), 'medium': (.30, 3), 'strong': (.60, 5)}[name.split('-')[1]]
        o = block(d, w, mat); o.rotation_euler[2] = math.radians(-24)
        R.lamp('AREA', (-.16, .11, .17), (0, 0, .006), 2.1, .07, k=5200)
        R.lamp('AREA', (.2, -.12, .12), (0, 0, .005), .45, .2, k=7000)
        R.card((.02, .22, .12), (0, 0, .006), (.3, .12), 2.2)
        R.camera((.0, -.125, .125), (0, .0005, .003), 85, 18)
    else:
        mat = R.plastic('filament', COLOUR, size=.015, rough=.34, sss=.05, relief=.1)
        stage(.1); dome({'fast': .28, 'standard': .20, 'fine': .12}[name.split('-')[1]], mat, name)
        R.lamp('AREA', (-.045, -.005, .075), (0, 0, .004), .3, .012, k=5200)
        R.lamp('AREA', (.08, -.05, .03), (0, 0, .004), .05, .07, k=7000)
        R.card((.02, .08, .04), (0, 0, .004), (.1, .05), 1.2)
        R.camera((.002, -.066, .026), (0, -.0005, .0044), 100, 32)
    bpy.context.scene.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True)

for n in ('inside-light', 'inside-medium', 'inside-strong', 'quality-fast', 'quality-standard', 'quality-fine'):
    if not ONLY or n in ONLY.split(','): scene(n)
