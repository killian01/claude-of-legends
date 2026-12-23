"""Sabran's spells, built from nothing: cracked earth, silt thrown up, cold blue light.

    blender -b --factory-startup --python scripts/build_sabran_effects.py -- \
        public/models/effects/sabran.glb [--blend art_src/sabran/effects.blend]

Everything the staff does is the ground opening (docs/design/sabran.md): where
it strikes, a star of cracks; where it sends the dead, a crack that runs and
opens; where it goes itself, a hole; and with both hands, a ring of split
earth. The light of the grave-glass comes up out of every one of them.

Authored in the game's own axes (x right, y up, z forward, world meters) and
turned into Blender's on the way out. Surfaces are painted with a colour
attribute. src/render/vfx/sabran_fx.ts draws a part by the end of its node's
name:

- `_Glow`: light, added, its ribbons black at their edges so they go soft;
- `_Char`: torn ground laid over the ground, its paint carrying alpha;
- `_Earth`: clods, slabs and iron, lit like the bodies.

Nodes:

- `Sabran_Star_*`: what a knock leaves, 1.4 across its arms.
- `Sabran_Crack_*_00` to `_07`: the crack of Q, 7 long along z, in eight
  pieces the game opens one after the other.
- `Sabran_Ring_*`: the barrow of R, its fissure at 3.5 from the middle;
  `Ring_Earth` has shape keys `Pose_00` (lying in the ground), `Pose_01`
  (thrown up) and `Pose_02` (settled); `Ring_Light` is the curtain of light
  out of the fissure, scaled up as it rises.
- `Sabran_Maw_*`: the hole E goes down and comes up through, 1.2 across.
- `Sabran_Clod_*`: the attack's clod of grave earth, about 0.5 across.
- `Sabran_Bolt_*`: W's splinter of grave-glass and the light it trails,
  flying toward z.
- `Sabran_Mark_*`: what W leaves on its victim: `Mark_Glow` on the ground,
  `Mark_Tags_Earth` three grave-tags going round, `Mark_Shard_Glow` the
  splinter hanging point down over the head.
"""

import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise

rng = random.Random(20261224)

CRACK_LENGTH = 7.0
CRACK_PIECES = 8
RING_RADIUS = 3.5

CORE = (0.72, 0.92, 1.0)
BLUE = (0.09, 0.5, 1.0)
DEEP = (0.01, 0.1, 0.42)
NONE = (0.0, 0.0, 0.0)
CHAR_DARK = (0.006, 0.004, 0.003)
CHAR_MUD = (0.045, 0.03, 0.017)
MUD = (0.075, 0.048, 0.026)
MUD_LIT = (0.19, 0.125, 0.066)
STONE = (0.12, 0.12, 0.13)
IRON = (0.045, 0.05, 0.06)
IRON_LIT = (0.2, 0.22, 0.25)


def V(x, y, z):
    return Vector((x, y, z))


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


class Part:
    """One node's triangles, a colour at every corner."""

    def __init__(self, name):
        self.name = name
        self.points = []
        self.colors = []
        self.faces = []
        self.poses = []

    def vert(self, p, color, alpha=1.0):
        self.points.append(p.copy())
        self.colors.append((*color, alpha))
        return len(self.points) - 1

    def tri(self, a, b, c):
        self.faces.append((a, b, c))

    def quad(self, a, b, c, d):
        self.faces.append((a, b, c))
        self.faces.append((a, c, d))


PARTS = []


def part(name):
    p = Part(name)
    PARTS.append(p)
    return p


# ------------------------------------------------------------- the strokes


def jagged(start, end, steps, sway):
    """A line that breaks its way from `start` to `end`."""
    d = end - start
    side = V(-d.z, 0, d.x)
    side = side.normalized() if side.length > 1e-6 else V(1, 0, 0)
    pts = [start]
    for i in range(1, steps):
        t = i / steps
        kink = rng.uniform(0.4, 1.0) * (1 if i % 2 else -1)
        pts.append(start + d * t + side * kink * sway)
    pts.append(end)
    return pts


def stroke(out, pts, widths, mid, edge, alpha_mid=1.0, alpha_edge=0.0, lift=0.0):
    """A ribbon on the ground: bright (or dark) down its middle, gone at its
    edges, `widths[i]` across at each point."""
    rows = []
    for i, p in enumerate(pts):
        ahead = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        side = V(-ahead.z, 0, ahead.x).normalized()
        w = widths[i] / 2
        q = p + V(0, lift, 0)
        rows.append(
            (
                out.vert(q - side * w, edge, alpha_edge),
                out.vert(q, mid[i] if isinstance(mid, list) else mid, alpha_mid),
                out.vert(q + side * w, edge, alpha_edge),
            )
        )
    for a, b in zip(rows, rows[1:]):
        out.quad(a[0], a[1], b[1], b[0])
        out.quad(a[1], a[2], b[2], b[1])


def crack(glow, char, start, end, width, sway, steps=5, taper=True, bright=1.0):
    """A crack: the torn ground, and the light down the slit of it."""
    pts = jagged(start, end, steps, sway)
    n = len(pts) - 1
    fall = [(1 - 0.85 * (i / n) ** 1.4) if taper else (0.55 if i in (0, n) else 1.0)
            for i in range(n + 1)]
    if char:
        stroke(char, pts, [width * 3.4 * f for f in fall], CHAR_DARK, CHAR_MUD,
               alpha_mid=0.96, alpha_edge=0.0, lift=0.02)
    mids = [mix(BLUE, CORE, f * bright * 0.85) for f in fall]
    stroke(glow, pts, [width * 1.15 * f for f in fall], mids, DEEP, lift=0.05,
           alpha_edge=1.0)
    stroke(glow, pts, [width * 3.0 * f for f in fall], [mix(NONE, DEEP, f) for f in fall], NONE,
           lift=0.035, alpha_edge=1.0)
    return pts


def chunk(out, at, size, tilt=None, color=MUD, lit=MUD_LIT, squash=0.62, amp=0.28):
    """A torn lump of earth: knobbed all round, no two sides alike, paler on top."""
    rot = tilt or (Matrix.Rotation(rng.uniform(0, 6.3), 3, 'Y')
                   @ Matrix.Rotation(rng.uniform(-0.6, 0.6), 3, 'X'))
    long = V(rng.uniform(0.85, 1.45), squash, rng.uniform(0.75, 1.2))
    # Five knobs round its middle, a peak and a keel: ten faces, none square.
    units = [V(math.sin(t), rng.uniform(-0.35, 0.35), math.cos(t))
             for t in (2 * math.pi * k / 5 + rng.uniform(-0.35, 0.35) for k in range(5))]
    units += [V(rng.uniform(-0.45, 0.45), 1, rng.uniform(-0.45, 0.45)),
              V(rng.uniform(-0.45, 0.45), -1, rng.uniform(-0.45, 0.45))]
    corners = []
    for unit in units:
        r = 1.3 * (1 + rng.uniform(-1.3, 1.1) * amp)
        v = V(unit.x * long.x, unit.y * long.y, unit.z * long.z) * r
        corners.append(rot @ (v * size) + at)
    faces = [f for k in range(5) for f in ((k, (k + 1) % 5, 5), ((k + 1) % 5, k, 6))]
    for face in faces:
        pts = [corners[i] for i in face]
        n = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized()
        shade = mix(color, lit, max(0.0, n.y) * 0.9 + rng.uniform(0, 0.15))
        out.tri(*[out.vert(p, shade) for p in pts])


# ------------------------------------------------------------- the star


def star():
    glow = part('Sabran_Star_Glow')
    char = part('Sabran_Star_Char')
    earth = part('Sabran_Star_Earth')
    arms = 7
    for i in range(arms):
        a = 2 * math.pi * i / arms + rng.uniform(-0.25, 0.25)
        reach = rng.uniform(0.95, 1.4)
        end = V(math.sin(a) * reach, 0, math.cos(a) * reach)
        pts = crack(glow, char, V(0, 0, 0), end, 0.2, 0.11)
        fork = pts[2]
        b = a + rng.choice((-1, 1)) * rng.uniform(0.6, 1.0)
        crack(glow, char, fork,
              fork + V(math.sin(b), 0, math.cos(b)) * reach * rng.uniform(0.25, 0.42),
              0.11, 0.05, steps=3, bright=0.7)
    # Where the iron heel landed: a hot middle.
    centre = glow.vert(V(0, 0.07, 0), CORE)
    ring = [glow.vert(V(math.sin(t) * 0.3, 0.055, math.cos(t) * 0.3), DEEP)
            for t in (2 * math.pi * k / 10 for k in range(10))]
    for k in range(10):
        glow.tri(centre, ring[k], ring[(k + 1) % 10])
    for k in range(9):
        a = 2 * math.pi * k / 9 + rng.uniform(-0.3, 0.3)
        r = rng.uniform(0.24, 0.62)
        chunk(earth, V(math.sin(a) * r, 0.05, math.cos(a) * r), rng.uniform(0.045, 0.095))


# ------------------------------------------------------------- the crack of Q


def crack_line():
    length = CRACK_LENGTH / CRACK_PIECES
    # The spine of the crack, one line cut into its pieces so they join.
    spine = jagged(V(0, 0, 0), V(0, 0, CRACK_LENGTH), CRACK_PIECES * 3, 0.17)
    for i in range(CRACK_PIECES):
        glow = part(f'Sabran_Crack_Glow_{i:02d}')
        char = part(f'Sabran_Crack_Char_{i:02d}')
        earth = part(f'Sabran_Crack_Earth_{i:02d}')
        pts = spine[i * 3 : i * 3 + 4]
        # Narrow at the staff's foot, widest where the last of the dead climb.
        widths = [0.26 + 0.2 * ((i * 3 + k) / (CRACK_PIECES * 3)) for k in range(4)]
        stroke(char, pts, [w * 3.6 for w in widths], CHAR_DARK, CHAR_MUD, alpha_mid=0.96,
               lift=0.02)
        stroke(glow, pts, [w * 1.2 for w in widths], [CORE, mix(BLUE, CORE, 0.5), CORE,
                                                      mix(BLUE, CORE, 0.6)], DEEP,
               lift=0.05, alpha_edge=1.0)
        stroke(glow, pts, [w * 3.2 for w in widths], DEEP, NONE, lift=0.035, alpha_edge=1.0)
        z = (i + 0.5) * length
        for side in (-1, 1):
            root = pts[1 if side < 0 else 2]
            tip = root + V(side * rng.uniform(0.5, 0.95), 0, rng.uniform(0.0, 0.6))
            crack(glow, char, root, tip, 0.12, 0.08, steps=3, bright=0.6)
            for _ in range(3):
                chunk(earth, V(side * rng.uniform(0.3, 0.6), 0.07, z + rng.uniform(-0.4, 0.4)),
                      rng.uniform(0.07, 0.17))
        # A tongue of light standing out of the slit.
        for k in range(3):
            a, b = pts[k], pts[k + 1]
            h = rng.uniform(0.35, 0.8)
            base_a = glow.vert(a + V(0, 0.04, 0), BLUE)
            base_b = glow.vert(b + V(0, 0.04, 0), BLUE)
            top = glow.vert(a.lerp(b, rng.uniform(0.2, 0.8)) + V(0, h, 0), NONE)
            glow.tri(base_a, base_b, top)


# ------------------------------------------------------------- the barrow


def ring():
    glow = part('Sabran_Ring_Glow')
    char = part('Sabran_Ring_Char')
    earth = part('Sabran_Ring_Earth')
    light = part('Sabran_Ring_Light')
    r = RING_RADIUS
    # The ground between the staff and the fissure, darkened and torn.
    segs = 48
    rows = [(0.0, 0.55), (r * 0.55, 0.32), (r * 0.85, 0.68), (r, 0.95), (r * 1.18, 0.6),
            (r * 1.42, 0.0)]
    grid = []
    for radius, alpha in rows:
        grid.append([char.vert(V(math.sin(t) * radius, 0.012, math.cos(t) * radius),
                               CHAR_DARK if radius > r * 0.7 else CHAR_MUD, alpha)
                     for t in (2 * math.pi * k / segs for k in range(segs))])
    for i in range(1, len(rows)):
        for k in range(segs):
            j = (k + 1) % segs
            char.quad(grid[i - 1][k], grid[i][k], grid[i][j], grid[i - 1][j])
    # The fissure all the way round, broken and wide.
    count = 36
    pts = []
    for k in range(count + 1):
        t = 2 * math.pi * (k % count) / count
        kink = (0.17 if k % 2 else -0.15) * (0.6 + 0.4 * noise.noise(V(k * 1.7, 0, 3)))
        rad = r + (0 if k % count == 0 else kink)
        pts.append(V(math.sin(t) * rad, 0, math.cos(t) * rad))
    widths = [0.44 + 0.14 * noise.noise(V(k * 0.9, 1, 0)) for k in range(len(pts))]
    stroke(char, pts, [w * 2.8 for w in widths], CHAR_DARK, CHAR_MUD, alpha_mid=0.98, lift=0.03)
    stroke(glow, pts, [w * 1.0 for w in widths], CORE, BLUE, lift=0.07, alpha_edge=1.0)
    stroke(glow, pts, [w * 3.4 for w in widths], DEEP, NONE, lift=0.05, alpha_edge=1.0)
    # Cracks from the staff's foot out to the fissure and past it.
    for i in range(9):
        a = 2 * math.pi * i / 9 + rng.uniform(-0.2, 0.2)
        d = V(math.sin(a), 0, math.cos(a))
        crack(glow, char, d * 0.2, d * r, 0.17, 0.17, steps=8, taper=False, bright=0.75)
        out = a + rng.uniform(-0.35, 0.35)
        crack(glow, char, d * r, d * r + V(math.sin(out), 0, math.cos(out)) * rng.uniform(0.6, 1.3),
              0.16, 0.12, steps=4)
    centre = glow.vert(V(0, 0.09, 0), CORE)
    hub = [glow.vert(V(math.sin(t) * 0.65, 0.07, math.cos(t) * 0.65), NONE)
           for t in (2 * math.pi * k / 16 for k in range(16))]
    for k in range(16):
        glow.tri(centre, hub[k], hub[(k + 1) % 16])
    # Slabs of earth heaved up along both lips of the fissure, leaning out and in.
    slabs = []
    for k in range(22):
        t = 2 * math.pi * k / 22 + rng.uniform(-0.08, 0.08)
        outer = k % 3 != 2
        rad = r + (rng.uniform(0.34, 0.55) if outer else -rng.uniform(0.36, 0.5))
        at = V(math.sin(t) * rad, 0.14, math.cos(t) * rad)
        size = rng.uniform(0.2, 0.36) * (1.0 if outer else 0.7)
        lean = (Matrix.Rotation(t, 3, 'Y')
                @ Matrix.Rotation((0.75 if outer else -0.65) + rng.uniform(-0.2, 0.2), 3, 'X'))
        first = len(earth.points)
        chunk(earth, at, size, tilt=lean, squash=0.5)
        if k % 4 == 1:
            chunk(earth, at + V(rng.uniform(-0.3, 0.3), size * 0.5, rng.uniform(-0.3, 0.3)),
                  size * 0.45, color=STONE, lit=IRON_LIT)
        slabs.append((first, len(earth.points), at))
    for height, settle in ((-0.62, 0.0), (0.42, 1.25), (0.0, 1.0)):
        coords = [p.copy() for p in earth.points]
        for first, last, at in slabs:
            for i in range(first, last):
                if height < 0:
                    coords[i] = earth.points[i] + V(0, height, 0)
                else:
                    coords[i] = at + (earth.points[i] - at) * (1.0 if settle == 1.0 else 1.08) + V(
                        0, height * (0.5 + 0.5 * noise.noise(at * 1.3)), 0)
        earth.poses.append(coords)
    # The curtain of light out of the fissure: tongues of it, uneven, each
    # bright at its root and gone at its tip.
    for k in range(60):
        t0 = 2 * math.pi * k / 60
        t1 = 2 * math.pi * (k + 1.25) / 60
        h = 0.7 + 1.55 * max(0.0, noise.noise(V(k * 0.77, 4, 0)) + 0.35) + rng.uniform(0, 0.35)
        a = V(math.sin(t0) * r, 0.02, math.cos(t0) * r)
        b = V(math.sin(t1) * r, 0.02, math.cos(t1) * r)
        lean = 1 + rng.uniform(-0.03, 0.09)
        mid = (t0 + t1) / 2
        half = V(math.sin(mid) * r * lean, h * 0.45, math.cos(mid) * r * lean)
        tip = V(math.sin(mid) * r * (lean + 0.05), h, math.cos(mid) * r * (lean + 0.05))
        i0 = light.vert(a, BLUE)
        i1 = light.vert(b, BLUE)
        i2 = light.vert(half, DEEP)
        i3 = light.vert(tip, NONE)
        light.tri(i0, i1, i2)
        light.tri(i0, i2, i3)
        light.tri(i1, i3, i2)


# ------------------------------------------------------------- the hole


def maw():
    glow = part('Sabran_Maw_Glow')
    char = part('Sabran_Maw_Char')
    earth = part('Sabran_Maw_Earth')
    segs = 20
    rows = [(0.0, (0, 0, 0), 0.98), (0.5, (0, 0, 0), 0.97), (0.72, CHAR_DARK, 0.92),
            (1.15, CHAR_MUD, 0.0)]
    grid = []
    for radius, color, alpha in rows:
        grid.append([char.vert(V(math.sin(t) * radius, 0.03, math.cos(t) * radius), color, alpha)
                     for t in (2 * math.pi * k / segs for k in range(segs))])
    for i in range(1, len(rows)):
        for k in range(segs):
            j = (k + 1) % segs
            char.quad(grid[i - 1][k], grid[i][k], grid[i][j], grid[i - 1][j])
    pts = []
    for k in range(segs + 1):
        t = 2 * math.pi * (k % segs) / segs
        rad = 0.66 + (0.09 if k % 2 else -0.06) * (0 if k % segs == 0 else 1)
        pts.append(V(math.sin(t) * rad, 0, math.cos(t) * rad))
    stroke(glow, pts, [0.16] * len(pts), CORE, BLUE, lift=0.07, alpha_edge=1.0)
    stroke(glow, pts, [0.6] * len(pts), DEEP, NONE, lift=0.05, alpha_edge=1.0)
    for i in range(6):
        a = 2 * math.pi * i / 6 + rng.uniform(-0.3, 0.3)
        d = V(math.sin(a), 0, math.cos(a))
        crack(glow, char, d * 0.66, d * rng.uniform(1.1, 1.55), 0.13, 0.09, steps=3)
    for k in range(10):
        t = 2 * math.pi * k / 10 + rng.uniform(-0.2, 0.2)
        at = V(math.sin(t) * 0.86, 0.08, math.cos(t) * 0.86)
        lean = Matrix.Rotation(t, 3, 'Y') @ Matrix.Rotation(-0.55, 3, 'X')
        chunk(earth, at, rng.uniform(0.11, 0.19), tilt=lean, squash=0.45)


# ------------------------------------------------------------- what flies


def clod():
    earth = part('Sabran_Clod_Earth')
    glow = part('Sabran_Clod_Glow')
    chunk(earth, V(0, 0, 0.04), 0.2, squash=0.95, amp=0.3)
    chunk(earth, V(0.12, 0.07, -0.02), 0.13, squash=0.9)
    chunk(earth, V(-0.11, -0.05, -0.05), 0.12, squash=0.9)
    for k in range(4):
        chunk(earth, V(rng.uniform(-0.18, 0.18), rng.uniform(-0.12, 0.12), -0.28 - k * 0.14),
              0.07 - k * 0.012)
    # A sliver of the grave's glass caught in it.
    for a, b in (((-0.02, 0.2, -0.05), (0.04, 0.34, 0.05)),
                 ((0.15, -0.02, 0.1), (0.3, 0.03, 0.16))):
        lo, hi = V(*a), V(*b)
        side = (hi - lo).orthogonal().normalized() * 0.045
        other = (hi - lo).normalized().cross(side)
        ring_ids = [glow.vert(lo + s, BLUE) for s in (side, other, -side, -other)]
        tip = glow.vert(hi, CORE)
        for k in range(4):
            glow.tri(ring_ids[k], ring_ids[(k + 1) % 4], tip)


def splinter(out, low, high, wide, at=0.4, core=CORE, edge=BLUE):
    mid = low.lerp(high, at)
    axis = (high - low).normalized()
    side = axis.orthogonal().normalized()
    other = axis.cross(side)
    ids = [out.vert(mid + (side * math.cos(a) + other * math.sin(a)) * wide,
                    core if i % 2 else edge)
           for i, a in enumerate((0, math.pi / 2, math.pi, 3 * math.pi / 2))]
    top = out.vert(high, core)
    foot = out.vert(low, edge)
    for k in range(4):
        out.tri(ids[k], ids[(k + 1) % 4], top)
        out.tri(ids[(k + 1) % 4], ids[k], foot)


def bolt():
    glow = part('Sabran_Bolt_Glow')
    splinter(glow, V(0, 0, -0.45), V(0, 0, 0.7), 0.17, at=0.62)
    for a, b, w in (((0.16, 0.06, -0.3), (0.1, 0.03, 0.2), 0.055),
                    ((-0.17, -0.05, -0.45), (-0.11, -0.02, 0.05), 0.05)):
        splinter(glow, V(*a), V(*b), w, at=0.6)
    # The light it drags: blades of it, wide at the head, gone behind.
    for k in range(6):
        a = 2 * math.pi * k / 6 + 0.3
        side = V(math.cos(a), math.sin(a), 0)
        head = glow.vert(V(0, 0, 0.3), BLUE)
        wing = glow.vert(side * 0.3 + V(0, 0, -0.15), DEEP)
        tail = glow.vert(side * 0.07 + V(0, 0, -1.8 - (k % 3) * 0.35), NONE)
        root = glow.vert(V(0, 0, -0.25), DEEP)
        glow.tri(head, wing, root)
        glow.tri(root, wing, tail)


# ------------------------------------------------------------- the mark


def mark():
    glow = part('Sabran_Mark_Glow')
    tags = part('Sabran_Mark_Tags_Earth')
    shard = part('Sabran_Mark_Shard_Glow')
    # Three arcs of cracked light round the feet.
    for i in range(3):
        a0 = 2 * math.pi * i / 3
        pts = []
        for k in range(8):
            t = a0 + k / 7 * 1.5
            rad = 1.0 + (0.07 if k % 2 else -0.07)
            pts.append(V(math.sin(t) * rad, 0, math.cos(t) * rad))
        stroke(glow, pts, [0.05, 0.16, 0.22, 0.24, 0.24, 0.22, 0.16, 0.05], CORE, BLUE,
               lift=0.08, alpha_edge=1.0)
        stroke(glow, pts, [0.15, 0.4, 0.55, 0.6, 0.6, 0.55, 0.4, 0.15], DEEP, NONE, lift=0.06,
               alpha_edge=1.0)
        d = V(math.sin(a0 + 0.75), 0, math.cos(a0 + 0.75))
        crack(glow, None, d * 1.0, d * 0.45, 0.12, 0.05, steps=3)
        # A grave-tag, the iron plate with a name on it.
        at = V(math.sin(a0) * 0.95, 0.0, math.cos(a0) * 0.95)
        face = Matrix.Rotation(a0, 3, 'Y')
        outline = [(-0.13, 0.0), (0.13, 0.0), (0.15, 0.3), (0.07, 0.39), (-0.07, 0.39),
                   (-0.15, 0.3)]
        for depth, shade in ((0.028, IRON_LIT), (-0.028, IRON)):
            ids = [tags.vert(at + face @ V(x, y, depth), shade) for x, y in outline]
            for k in range(1, len(ids) - 1):
                tags.tri(ids[0], ids[k], ids[k + 1])
        for k, (x, y) in enumerate(outline):
            x2, y2 = outline[(k + 1) % len(outline)]
            quad = [at + face @ V(x, y, 0.028), at + face @ V(x2, y2, 0.028),
                    at + face @ V(x2, y2, -0.028), at + face @ V(x, y, -0.028)]
            tags.quad(*[tags.vert(p, IRON_LIT) for p in quad])
        for row in (0.11, 0.2):
            line = [at + face @ V(-0.08, row, 0.032), at + face @ V(0.08, row, 0.032),
                    at + face @ V(0.08, row + 0.035, 0.032), at + face @ V(-0.08, row + 0.035, 0.032)]
            tags.quad(*[tags.vert(p, CHAR_DARK) for p in line])
    # The point that hangs over the marked head.
    splinter(shard, V(0, -0.42, 0), V(0, 0.34, 0), 0.19, at=0.72)


# ------------------------------------------------------------- the export


def to_blender(p):
    return (p.x, -p.z, p.y)


def make_object(item):
    mesh = bpy.data.meshes.new(item.name)
    mesh.from_pydata([to_blender(p) for p in item.points], [], item.faces)
    attr = mesh.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for point, color in zip(attr.data, item.colors):
        point.color = color
    mat = bpy.data.materials.get('paint') or painted()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(item.name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if item.poses:
        obj.shape_key_add(name='Basis', from_mix=False)
        for i, coords in enumerate(item.poses):
            key = obj.shape_key_add(name=f'Pose_{i:02d}', from_mix=False)
            for v, co in zip(key.data, coords):
                v.co = to_blender(co)
        mesh.shape_keys.use_relative = True
    return obj


def painted():
    mat = bpy.data.materials.new('paint')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    attr = nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    bsdf = nodes['Principled BSDF']
    mat.node_tree.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    mat.node_tree.links.new(attr.outputs['Alpha'], bsdf.inputs['Alpha'])
    mat.blend_method = 'BLEND'
    return mat


def main():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    if not argv:
        raise SystemExit('usage: -- <out.glb> [--blend <file>]')
    out = argv[0]
    blend = argv[argv.index('--blend') + 1] if '--blend' in argv else None
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for build in (star, crack_line, ring, maw, clod, bolt, mark):
        build()
    for item in PARTS:
        make_object(item)
    print(f'sabran effects: {len(PARTS)} parts, '
          f'{sum(len(p.faces) for p in PARTS)} triangles')
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    if blend:
        os.makedirs(os.path.dirname(os.path.abspath(blend)), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend))
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(out),
        export_format='GLB',
        export_morph=True,
        export_morph_normal=False,
        export_try_sparse_sk=False,
        export_apply=False,
        export_animations=False,
        export_normals=True,
        export_texcoords=False,
        export_vertex_color='ACTIVE',
        export_active_vertex_color_when_no_material=True,
    )
    print(f'wrote {out}: {os.path.getsize(out)} bytes')


if __name__ == '__main__':
    main()
