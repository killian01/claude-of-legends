"""Ysmer's In My Stead, built from nothing: the lantern that takes each of the two.

    blender -b --factory-startup --python scripts/build_ysmer_stead.py -- \\
        public/models/effects/ysmer_stead.glb [--blend art_src/ysmer/stead.blend]

In My Stead trades Ysmer with the champion nearest her aim
(src/sim/content/champions/ysmer.ts). So a lantern taller than either of
them closes round both spots at once: six bars of forged iron tear up out of
the ground and lean together under a crown, a lamp flame stands up through
them blue at its foot and gold above, two ribbons of light cross between the
spots, one each way, and the lanterns open like flowers and throw their
glass. A foe's stays shut on it for as long as it is held. The light the
lantern cast through its windows stays on the ground a while.

World units round the spot where a champion stands, up +Z. A made body is
about 3.9 to the hood, so the cage clears it at 1.7 out and 6.6 up.

Nodes (src/render/vfx/ysmer_stead.ts plays them):

- `Ysmer_SteadCage`: the iron. `Pose_00` in the ground, `Pose_03` shut,
  `Pose_08` lying open.
- `Ysmer_SteadPanes`: the lit glass between the bars, on the same poses.
- `Ysmer_SteadFlame`: the lamp flame, `Pose_00` to `Pose_08`.
- `Ysmer_SteadGlass`: the glass thrown out, `Pose_00` to `Pose_06`.
- `Ysmer_SteadRibbons`: the two ribbons, one unit long along -Y (glTF +Z),
  stretched to the trade's length; `Pose_00` to `Pose_08`.
- `Ysmer_SteadLight`: the windows' light on the ground, a picture with alpha.
"""

import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_dain_flurry as shapes
import build_dain_guard as made
from build_dain_guard import add_poses, new_object, smooth

rng = random.Random(1225)
BARS = 6
SHUT = 3
CAGE_POSES = 8
FLAME_POSES = 8
GLASS_POSES = 6
RIBBON_POSES = 8
LIGHT_RADIUS = 3.4

# A lamp's flame, from its foot up: blue where it leaves the wick, then the
# gold of lamplight, amber where it thins, a violet breath at the end.
LAMP = [
    (0.0, (0.1, 0.13, 0.95)),
    (0.14, (0.34, 0.2, 0.75)),
    (0.27, (1.0, 0.56, 0.16)),
    (0.5, (1.0, 0.42, 0.06)),
    (0.78, (0.85, 0.2, 0.03)),
    (1.0, (0.34, 0.1, 0.3)),
]


def ramp(t, stops=LAMP):
    t = min(1.0, max(0.0, t))
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if t <= b:
            k = (t - a) / (b - a)
            return tuple(x + (y - x) * k for x, y in zip(ca, cb))
    return stops[-1][1]


# -------------------------------------------------------------- the paint


def picture(name, rgba):
    size = rgba.shape[0]
    img = bpy.data.images.new(name, size, size, alpha=True)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    img.file_format = 'PNG'
    img.pack()
    return img


def tiling(size, cells, gen):
    """Soft noise that tiles: a small random grid read through smooth steps."""
    cx, cy = cells
    grid = gen.random((cy, cx))
    x = np.arange(size) / size * cx
    y = np.arange(size) / size * cy
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = x - x0, y - y0
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a = grid[np.ix_(y0 % cy, x0 % cx)]
    b = grid[np.ix_(y0 % cy, (x0 + 1) % cx)]
    c = grid[np.ix_((y0 + 1) % cy, x0 % cx)]
    d = grid[np.ix_((y0 + 1) % cy, (x0 + 1) % cx)]
    top = a + (b - a) * fx[None, :]
    low = c + (d - c) * fx[None, :]
    return top + (low - top) * fy[:, None]


def flame_picture(size=256):
    """Strands of fire drawn out along v, tiling both ways, so the game can
    slide it up through the shapes."""
    gen = np.random.default_rng(1225)
    n = 0.5 * tiling(size, (6, 2), gen) + 0.3 * tiling(size, (14, 4), gen)
    n += 0.2 * tiling(size, (32, 9), gen)
    n = (n - n.min()) / (n.max() - n.min())
    k = np.clip(0.1 + 1.2 * n**1.9, 0, 1)
    rgba = np.ones((size, size, 4))
    rgba[..., 0] = k**0.7
    rgba[..., 1] = k**0.9
    rgba[..., 2] = k
    return picture('Ysmer_LampFlame', rgba)


def iron_picture(size=256):
    """Hammered metal: broad marks under a fine grain. The iron and the brass
    are the paint's, over it."""
    gen = np.random.default_rng(77)
    broad = tiling(size, (5, 9), gen)
    marks = tiling(size, (17, 31), gen)
    grain = tiling(size, (64, 90), gen)
    lit = np.clip(0.62 + 0.3 * (marks - 0.5) + 0.2 * (broad - 0.5) + 0.1 * (grain - 0.5), 0, 1)
    rgb = np.stack([0.96 * lit + 0.05, 0.97 * lit + 0.05, 1.0 * lit + 0.05], -1)
    return picture('Ysmer_LampIron', np.dstack([rgb, np.ones((size, size))]))


def light_picture(size=384):
    """Lamplight through six windows, laid on the ground: each a pointed arch
    with its leading, the light thinning as it runs out, soot round the foot
    of the cage."""
    ys, xs = (np.mgrid[0:size, 0:size] + 0.5) / size * 2 - 1
    r = np.sqrt(xs * xs + ys * ys) * LIGHT_RADIUS
    a = np.arctan2(ys, xs)
    gen = np.random.default_rng(5)
    rough = tiling(size, (9, 9), gen) - 0.5
    # Across one window: 0 at its middle, 1 at the bar.
    part = np.abs(((a / math.tau * BARS) % 1.0) - 0.5) * 2
    out = np.clip((r - 1.5) / (LIGHT_RADIUS - 1.55), 0, 1)
    arch = 0.8 * np.sqrt(np.clip(1 - np.clip((out - 0.35) / 0.62, 0, 1) ** 1.7, 0, 1))
    soft = 0.03 + 0.1 * out
    window = np.clip((arch - part) / soft + 0.5, 0, 1) * np.clip((r - 1.62) / 0.12, 0, 1)
    lead = np.minimum(np.abs(part), np.abs(part - 0.42 - 0.1 * out))
    lead = np.clip(1 - lead * r / 0.055, 0, 1)
    rungs = np.clip(1 - np.abs(((r - 0.35 * np.cos(part * 1.5)) * 2.1) % 1.0 - 0.5) / 0.055, 0, 1)
    window = window * (1 - 0.75 * np.maximum(lead, rungs * (out < 0.8)))
    window = window * (1 - 0.72 * out) * (1 + 0.5 * rough)
    pool = 0.55 * np.clip(1 - r / 1.5, 0, 1) ** 0.6
    soot = np.exp(-(((r - 1.62) / 0.15) ** 2)) * (0.75 + 0.8 * rough)
    glow = np.clip(np.maximum(window, pool), 0, 1)
    alpha = np.clip(np.maximum(glow * 0.95, soot * 0.85), 0, 1)
    # Drawn pale: the game gives it the lantern's own colour, gold or cold.
    gold = np.repeat((1 - 0.12 * out)[..., None], 3, axis=2)
    dark = np.array([0.1, 0.07, 0.1])
    mix = np.clip(glow - soot * 0.8, 0, 1)
    mix = np.clip(mix / np.maximum(alpha, 0.05), 0, 1)[..., None]
    return picture('Ysmer_LampLight', np.dstack([dark * (1 - mix) + gold * mix, alpha]))


# ------------------------------------------------------------- the builder


class Sheets:
    """One mesh of many sheets, each point able to say where it stands at any
    pose, with the paint's picture laid along each sheet."""

    def __init__(self):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.paint = []
        self.points = []

    def sheet(self, rows, segs, at, colour, wrap=True, tile=(1.0, 1.0), slide=0.0):
        cols = segs if wrap else segs + 1
        grid = []
        for i in range(rows + 1):
            row = []
            for j in range(cols):
                self.points.append((at, i / rows, j / segs))
                self.paint.append(colour(i / rows, j / segs))
                row.append(self.bm.verts.new((0, 0, 0)))
            grid.append(row)
        for i in range(rows):
            for j in range(segs):
                k = (j + 1) % cols
                face = self.bm.faces.new((grid[i][j], grid[i][k], grid[i + 1][k], grid[i + 1][j]))
                corners = ((j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1))
                for end, (s, u) in zip(face.loops, corners):
                    end[self.uv].uv = (s / segs * tile[0] + slide, u / rows * tile[1] + slide)

    def done(self, name, kind, material, poses, rest, forged=False):
        moments = [[at(u, s, k) for at, u, s in self.points] for k in range(poses + 1)]
        for v, co in zip(self.bm.verts, moments[rest]):
            v.co = co
        if forged:
            self.light()
        obj = new_object(name, self.bm, self.paint, kind, material)
        add_poses(obj, moments)
        return obj


    def light(self):
        """The sky's light baked into iron where it stands: dark in itself, a
        soft lit side, and a hard cold glint along the edges turned to it."""
        self.bm.normal_update()
        sun = Vector((-0.45, -0.5, 0.74)).normalized()
        glint = (sun + Vector((0, -0.75, 0.66))).normalized()
        for i, v in enumerate(self.bm.verts):
            lit = max(0.0, v.normal.dot(sun))
            edge = max(0.0, v.normal.dot(glint)) ** 9
            # Metal shows what is round it: a hard band of sky above, the dark
            # of the trees at its waist, a little of the paving from below.
            sky = smooth((v.normal.z - 0.25) / 0.3)
            floor = 0.35 * smooth((-v.normal.z - 0.35) / 0.4)
            paint = self.paint[i]
            top = max(max(paint), 0.05)
            k = 0.35 + 0.55 * lit + 0.6 * sky + floor
            # The glint keeps the metal's own hue: brass shines gold.
            self.paint[i] = tuple(min(1.0, c * k + edge * 0.6 * (0.35 + 0.65 * c / top)) for c in paint)


# ---------------------------------------------------------------- the cage

# The bar's line from the ground to the crown: (out, up), a birdcage's belly.
LINE = [
    (1.5, -0.25), (1.62, 0.5), (1.82, 1.6), (1.88, 2.7), (1.74, 3.9),
    (1.46, 4.75), (1.2, 5.3), (0.78, 5.85), (0.36, 6.2), (0.16, 6.6),
]


def line(u):
    k = min(1.0, max(0.0, u)) * (len(LINE) - 1)
    i = min(len(LINE) - 2, int(k))
    p = [LINE[max(0, min(len(LINE) - 1, i + d))] for d in (-1, 0, 1, 2)]
    t = k - i
    return tuple(
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3)
        for a, b, c, d in zip(*p)
    )


def cage_point(a, u, off_out, off_side, pose):
    """A point on the cage: at bar angle a, height u along the line, set off
    outward and sideways. It grows out of the ground to SHUT, wringing
    closed, and from there each side falls open round its own foot."""
    grow = 1 - (1 - min(1.0, pose / SHUT)) ** 1.6
    out, up = line(u * grow)
    fatter = 0.35 + 0.65 * grow
    turn = a - 1.1 * (1 - grow) * (0.3 + u)
    x, z = out + off_out * fatter + 0.5 * (1 - grow), up - 0.4 * (1 - grow)
    side = off_side * fatter
    fall = max(0.0, (pose - SHUT) / (CAGE_POSES - SHUT))
    if fall > 0:
        # Falls like a petal: the crown end leads, the foot stays planted.
        lag = 0.12 * (math.sin(a * 5.0) * 0.5 + 0.5)
        k = min(1.0, max(0.0, (fall - lag) / (1 - lag)))
        bend = (0.35 + 0.65 * u) * 1.62 * (k**1.35)
        dx, dz = x - 1.5, z
        x = 1.5 + dx * math.cos(bend) + dz * math.sin(bend)
        z = dz * math.cos(bend) - dx * math.sin(bend)
        shrink = 1 - 0.28 * k
        x, z = 1.5 + (x - 1.5) * shrink, max(-0.1, z * shrink)
    ca, sa = math.cos(turn), math.sin(turn)
    return Vector((ca * x - sa * side, sa * x + ca * side, z))


IRON = (0.05, 0.055, 0.075)
STEEL = (0.5, 0.5, 0.56)
BRASS = (0.52, 0.2, 0.025)
GOLD = (1.0, 0.7, 0.24)


def corner(c):
    """1 on the four edges of a square bar, 0 at the middle of its faces."""
    return 0.5 - 0.5 * math.cos(c * 4 * math.tau)


def square(t):
    return 1 / max(abs(math.cos(t)), abs(math.sin(t)))


def iron_paint(up, inner, seed, c=0.0, brass=0.0):
    n = noise.noise(Vector((up * 2.3 + seed, inner, seed * 0.7)))
    # The lamp inside it lights the faces turned to it, most by the wick.
    warm = max(0.0, inner) * (1.25 - 0.13 * up)
    base = [i + (b - i) * brass for i, b in zip(IRON, BRASS)]
    # Rubbed bright along its edges, as a handled thing of iron is.
    rub = corner(c) ** 3 * (0.4 + 0.35 * n)
    worn = [i + (b - i) * brass for i, b in zip(STEEL, GOLD)]
    r, g, b = (x + (s - x) * max(0.0, rub) for x, s in zip(base, worn))
    return (r + 0.42 * warm, g + 0.2 * warm, b + 0.02 * warm)


def cage(iron):
    b = Sheets()

    def collar(u):
        near = min(abs(u - 0.12), abs(u - 0.53))
        return 1.0 if near < 0.035 or u > 0.9 else 0.0

    for s in range(BARS):
        a = s / BARS * math.tau

        # The bar: forged square, wrung along its middle, collared in brass.
        def bar(u, c, pose, a=a):
            t = c * math.tau
            wring = 15.0 * smooth((u - 0.08) / 0.42)
            thick = 0.13 - 0.05 * u + 0.075 * math.exp(-(((u - 0.53) / 0.03) ** 2)) + 0.05 * math.exp(-(((u - 0.12) / 0.03) ** 2))
            r = thick * square(t) * (1 - u**14)
            return cage_point(a, u, math.cos(t + wring) * r, math.sin(t + wring) * r, pose)

        b.sheet(32, 8, bar,
                lambda u, c, s=s: iron_paint(line(u)[1], -math.cos(c * math.tau + 15 * smooth((u - 0.08) / 0.42)), s, c, collar(u)),
                tile=(1.0, 5.0), slide=s * 0.17)

        # A scroll off each shoulder, and a claw thrown out along the ground.
        def curl(root, turns, size, way, thick, a=a):
            def at(u, c, pose):
                t = c * math.tau
                k = turns * math.tau * u
                r = size * (1 - 0.82 * u)
                r2 = thick * (1 - 0.6 * u)
                ox = size + -math.cos(k) * r
                oz = math.sin(k) * r * way
                ox += -math.cos(k) * math.cos(t) * r2
                oz += math.sin(k) * way * math.cos(t) * r2
                grow = min(1.0, pose / SHUT)
                return cage_point(a, root + oz * 0.16 * grow, 0.06 + ox * grow, math.sin(t) * r2, pose)
            return at

        for root, turns, size, way in ((0.56, 1.25, 0.42, 1), (0.47, 1.1, 0.3, -1), (0.8, 1.2, 0.3, 1)):
            b.sheet(16, 6, curl(root, turns, size, way, 0.075),
                    lambda u, c, root=root, s=s: iron_paint(line(root)[1], 0.25 * math.cos(c * math.tau), s + 9, 0.0, 0.9 * u),
                    tile=(1.0, 2.0), slide=s * 0.31)

        def claw(u, c, pose, a=a):
            t = c * math.tau
            grow = smooth(pose / SHUT)
            r = 0.17 * (1 - u) ** 0.7 + 0.004
            x = 1.45 + 1.15 * u * grow
            z = 0.12 + 0.75 * math.sin(math.pi * min(1.0, u * 1.05)) * grow * (1 - 0.3 * u) - 0.5 * (1 - grow)
            p = Vector((x + math.cos(t) * r * 0.5, math.sin(t) * r, z + math.cos(t) * r))
            return Matrix.Rotation(a, 3, 'Z') @ p

        b.sheet(12, 6, claw, lambda u, c, s=s: iron_paint(0.4, 0.1 - u, s + 20), slide=s * 0.13)

    # The hoops: each made of the bars' own points, so it opens as they do.
    def hoop(u0, radius, flat, segs=48, spread=0.95, brass=0.0):
        def at(u, c, pose):
            a, t = u * math.tau, c * math.tau
            scallop = 0.1 * math.sin(a * BARS / 2) ** 2
            fall = max(0.0, (pose - SHUT) / (CAGE_POSES - SHUT))
            q = square(t)
            p = cage_point(a, u0 + (math.cos(t) * q * radius * flat - scallop * flat) * 0.16, math.sin(t) * q * radius * 0.7, 0, min(pose, SHUT))
            # Whole while the bars fall: it drops round them, tilting.
            tilt = 0.5 * fall * math.sin(u0 * 40) * min(1.0, spread)
            p.z = max(0.05, p.z * (1 - fall**1.7) + math.cos(a) * tilt)
            p.xy = p.xy * (1 + spread * smooth(fall))
            return p
        # Rows run round the hoop: the ends meet on the same points.
        b.sheet(segs, 8, at, lambda u, c: iron_paint(line(u0)[1], -math.sin(c * math.tau), u0 * 9, c, brass),
                tile=(1.0, 8.0))

    hoop(0.1, 0.1, 1.7, 48, 0.06)
    hoop(0.53, 0.08, 2.1, 72, 0.95, 1.0)
    hoop(0.78, 0.065, 1.2, 42, 0.95, 1.0)

    # The ring it would hang by.
    def ring(u, c, pose):
        a, t = u * math.tau, c * math.tau
        grow = smooth((pose - SHUT + 2) / 2)
        fall = max(0.0, (pose - SHUT) / (CAGE_POSES - SHUT))
        r = 0.42 * grow + 0.09 * grow * math.cos(t)
        p = Vector((math.cos(a) * r, math.sin(t) * 0.09 * grow, 7.0 + math.sin(a) * r))
        p.z = p.z * (0.2 + 0.8 * grow) + 1.6 * fall * (1 - fall) * 4 * 0.4 - 6.4 * fall**2
        # Thrown behind her as it drops, never down across the face.
        return Matrix.Rotation(0.6 + 5 * fall, 3, 'Z') @ p + Vector((0.5, 3.2, 0)) * fall
    b.sheet(24, 6, ring, lambda u, c: iron_paint(5.5, 0.3 * -math.sin(u * math.tau), 3, 0.0, 1.0), tile=(1.0, 3.0))
    return b.done('Ysmer_SteadCage', 'cage', iron, CAGE_POSES, SHUT, forged=True)


def panes(flame):
    b = Sheets()
    for s in range(BARS):
        a0 = s / BARS * math.tau

        def pane(u, c, pose, a0=a0):
            a = a0 + (0.09 + 0.82 * c) * math.tau / BARS
            return cage_point(a, 0.06 + 0.7 * u, -0.1, 0, pose)

        def colour(u, c, s=s):
            edge = min(1.0, 5 * min(c, 1 - c) + 0.15)
            n = noise.noise(Vector((c * 3 + s * 4.1, u * 3, 0.5)))
            tall = 0.62 + 0.45 * n
            k = edge * smooth(u / 0.08) * (1 - smooth((u - tall * 0.35) / 0.55))
            return tuple(x * (0.04 + 0.5 * k) * edge for x in ramp(0.02 + 0.75 * u))

        b.sheet(12, 6, pane, colour, wrap=False, tile=(0.5, 0.8), slide=s * 0.37)
    return b.done('Ysmer_SteadPanes', 'panes', flame, CAGE_POSES, SHUT)


# --------------------------------------------------------------- the flame


def flame(material):
    b = Sheets()

    def envelope(k):
        """A lamp flame's outline: a round shoulder low down, then a long point."""
        k = min(1.0, max(0.0, k))
        return (math.sin(math.pi * min(1.0, k * 1.9 + 0.12)) if k < 0.2 else 1.0 - ((k - 0.2) / 0.8) ** 1.15) ** 0.9

    def strand(a0, tall, wide, turns, out, heat, dim, late, seed):
        def spine(u, t):
            top = tall * smooth((t - late) / 0.42)
            foot = tall * 0.92 * smooth((t - 0.42 - late * 0.4) / 0.58) ** 1.25
            z = foot + (top - foot) * u
            k = z / tall
            r = out * max(0.02, envelope(k))
            sway = 0.3 * math.sin(k * 7 + seed + t * 5) * k
            w = a0 + turns * k * math.tau + 0.9 * t
            return Vector((math.cos(w) * r + sway, math.sin(w) * r + sway * 0.6, z)), w

        def at(u, c, pose):
            t = pose / FLAME_POSES
            p, w = spine(u, t)
            q, _ = spine(min(1.0, u + 0.04), t)
            along = (q - p).normalized() if (q - p).length > 1e-4 else Vector((0, 0, 1))
            side = along.cross(Vector((math.cos(w), math.sin(w), 0))).normalized()
            over = side.cross(along)
            c2 = c * math.tau
            n = noise.noise(Vector((c2 + seed, u * 5 - t * 3, seed)))
            r = wide * (math.sin(math.pi * min(1.0, 0.1 + u * 0.9)) ** 0.7) * (1 - 0.45 * t) * (1 + 0.5 * n)
            return p + side * math.cos(c2) * r + over * math.sin(c2) * r * 0.3

        def colour(u, c):
            n = noise.noise(Vector((c * 5 + seed, u * 4, 0.3)))
            k = dim * smooth(u / 0.06) * (1 - smooth((u - 0.55) / 0.45)) * (0.8 + 0.3 * n)
            return tuple(max(0.0, x * k) for x in ramp(heat + 0.8 * u + 0.1 * n))

        b.sheet(20, 8, at, colour, tile=(1.0, 1.6), slide=seed)

    for s in range(9):
        strand(s / 9 * math.tau, rng.uniform(7.6, 10.2), rng.uniform(0.3, 0.46), 0.42,
               1.55, 0.0, 0.42, rng.uniform(0, 0.08), s * 1.3)
    # Inside them, paler and quicker, the flame's own heart.
    for s in range(4):
        strand(s / 4 * math.tau + 0.4, rng.uniform(8.6, 11.0), 0.32, -0.55, 0.62, 0.3, 0.36, 0.0, 20 + s * 1.7)
    # Licks thrown off the shoulder.
    for s in range(7):
        strand(s / 7 * math.tau + 0.2, rng.uniform(4.0, 5.8), 0.28, 0.75, 2.15, 0.1, 0.5, rng.uniform(0.08, 0.2), 40 + s)
    return b.done('Ysmer_SteadFlame', 'flame', material, FLAME_POSES, 3)


def glass(material):
    """The panes broken: long slivers thrown out and up, turning as they go."""
    b = Sheets()
    for s in range(34):
        a = s * 2.39996 + rng.uniform(-0.2, 0.2)
        size = rng.uniform(0.28, 0.72)
        slim = rng.uniform(0.28, 0.5)
        high = rng.uniform(0.8, 4.8)
        far = rng.uniform(2.4, 5.0)
        up = rng.uniform(0.6, 2.4)
        axis = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized()
        turns = rng.uniform(3, 8)
        bent = rng.uniform(-0.35, 0.35)
        # Broken, not cut: each side has its own torn outline.
        torn = [[0.12, rng.uniform(0.5, 1.2), rng.uniform(0.35, 1.0), rng.uniform(0.15, 0.7), 0.0] for _ in range(2)]

        def at(u, c, pose, a=a, size=size, slim=slim, high=high, far=far, up=up, axis=axis, turns=turns, bent=bent, torn=torn):
            t = pose / GLASS_POSES
            k = 1 - (1 - t) ** 1.8
            r = 1.75 + (far - 1.75) * k
            z = max(0.12, high + up * 2.2 * t - (high + up * 2.2) * t * t)
            half = slim * size * torn[0 if c < 0.5 else 1][round(u * 4)]
            local = Vector(((c * 2 - 1) * half + bent * size * u, 0.0, (u - 0.45) * 2 * size))
            local = Matrix.Rotation(turns * k, 3, axis) @ Matrix.Rotation(a, 3, 'Z') @ local
            return Vector((math.cos(a) * r, math.sin(a) * r, z)) + local

        def colour(u, c, s=s):
            rim = abs(c * 2 - 1)
            # Bright along its broken edges, thin in the middle.
            return tuple(min(1.0, x * (0.3 + 0.7 * rim)) for x in ramp(0.27 + 0.3 * u + 0.05 * (s % 3)))

        b.sheet(4, 2, at, colour, wrap=False, tile=(0.2, 0.2), slide=s * 0.21)
    return b.done('Ysmer_SteadGlass', 'glass', material, GLASS_POSES, 2)


def ribbons(material):
    """Two ribbons round one line, each drawn from its own end to the other:
    warm one way, cool the other, so both are seen to have gone."""
    b = Sheets()
    cool = [(0.0, (0.62, 0.8, 1.0)), (0.4, (0.3, 0.5, 1.0)), (1.0, (0.34, 0.14, 0.8))]

    def ribbon(way, phase, wide, reach, dim, stops, base, turns, seed):
        def at(u, c, pose):
            t = pose / RIBBON_POSES
            head = smooth(t / 0.5)
            tail = smooth((t - 0.55) / 0.45)
            k = tail + (head - tail) * u
            if way < 0:
                k = 1 - k
            w = k * turns * math.tau + phase + 1.6 * t
            ends = math.sin(math.pi * min(1.0, max(0.0, k))) ** 0.5
            r = reach * ends * (1 + 0.7 * t)
            width = wide * math.sin(math.pi * (0.04 + 0.92 * u)) ** 0.6 * (1 - 0.5 * t)
            n = noise.noise(Vector((k * 7 + seed, t * 2, seed)))
            r += 0.22 * n
            # Flat to the line's own turning, so it shows edge and face by turns.
            q = w + (c - 0.5) * 0.4
            lift = 1.3 * ends
            return Vector((math.cos(q) * (r + (c - 0.5) * width), -k, lift + math.sin(q) * (r + (c - 0.5) * width)))

        def colour(u, c):
            rim = 1 - abs(c * 2 - 1) ** 2
            k = dim * (0.25 + 0.75 * rim) * smooth(u / 0.25) * (1 - 0.6 * smooth((u - 0.9) / 0.1))
            return tuple(x * k for x in ramp(base + (1 - u) * 0.5, stops))

        b.sheet(72, 4, at, colour, wrap=False, tile=(0.5, 5.0), slide=seed)

    ribbon(1, 0.0, 0.95, 0.75, 1.0, LAMP, 0.24, 2.25, 0.3)
    ribbon(-1, math.pi, 0.95, 0.75, 1.0, cool, 0.1, 2.25, 4.9)
    ribbon(1, 0.9, 0.36, 1.2, 0.85, LAMP, 0.34, 3.0, 8.1)
    ribbon(-1, math.pi + 0.9, 0.36, 1.2, 0.85, cool, 0.3, 3.0, 12.7)
    return b.done('Ysmer_SteadRibbons', 'ribbons', material, RIBBON_POSES, 4)


def light(image):
    mat = bpy.data.materials.new('Ysmer_LampLight')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    links.new(tex.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    links.new(tex.outputs['Alpha'], nodes['Principled BSDF'].inputs['Alpha'])
    mat.blend_method = 'BLEND'
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    heart = bm.verts.new((0, 0, 0))
    rim = [bm.verts.new((math.cos(i / 32 * math.tau) * LIGHT_RADIUS, math.sin(i / 32 * math.tau) * LIGHT_RADIUS, 0)) for i in range(32)]
    for i in range(32):
        bm.faces.new((heart, rim[i], rim[(i + 1) % 32]))
    for f in bm.faces:
        for end in f.loops:
            p = end.vert.co / LIGHT_RADIUS
            end[uv].uv = (p.x / 2 + 0.5, p.y / 2 + 0.5)
    return new_object('Ysmer_SteadLight', bm, [(1, 1, 1)] * 33, 'light', mat)


def main():
    out, blend = made.args()
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    fire = made.textured_material('Ysmer_LampFlame', flame_picture())
    iron = made.textured_material('Ysmer_LampIron', iron_picture())
    cage(iron)
    panes(fire)
    flame(fire)
    glass(fire)
    ribbons(fire)
    light(light_picture())
    shapes.export(out, blend)


if __name__ == '__main__':
    main()
