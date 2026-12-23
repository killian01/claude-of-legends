"""Dain's Emberfall, built from nothing: the comet and the eruption where it lands.

    blender -b --factory-startup --python scripts/build_dain_effects.py -- \\
        public/models/effects/dain_emberfall.glb [--blend art_src/dain/emberfall.blend]

World units round the impact point, up +Z, at the sim's own numbers
(src/sim/content/champions/dain.ts): the zone is 6 round and its stunning
heart 2.2, so what a player sees burst is what hits. The rock, its painted
seams and the burnt ground are scripts/build_dain_guard.py's, the flame
tongues and the broken lumps scripts/build_dain_flurry.py's: one matter for
the whole kit.

Nodes (src/render/vfx/dain_emberfall.ts plays them):

- `Dain_Comet`: a torn boulder of cinder 2.8 across, its seams molten.
- `Dain_CometFlame`: the fire it falls in, wrapped under the rock and
  streaming 9 up behind it, `Pose_00` to `Pose_04` one lick that loops.
- `Dain_Spikes`: three crowns of cinder splinters torn up out of the
  ground, the heart's first and the rim's last, `Pose_00` to `Pose_04`.
- `Dain_Column`: the eruption's fire, a gout over the heart and a wall of
  tongues thrown out to the rim, `Pose_00` to `Pose_08`.
- `Dain_Shards`: the comet's broken rock, thrown out, `Pose_00` to `Pose_06`.
- `Dain_Crater`: the ground, burnt out to the rim, molten cracks running
  from the heart; drawn by its paint's alpha.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_dain_flurry as flurry
import build_dain_guard as cinder
from build_dain_guard import ramp, smooth

rng = random.Random(1211)
HEART = 2.2
RADIUS = 6.0
LICK_POSES = 4
SPIKE_POSES = 4
COLUMN_POSES = 8
SHARD_POSES = 6

flurry.FIRE = cinder.painted_material('Dain_EmberfallFire')
flurry.ROCK = cinder.textured_material('Dain_EmberfallCinder', cinder.cinder_image(384, 1211))
CHAR = cinder.painted_material('Dain_EmberfallChar', alpha=True)


def boulder():
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    for v in bm.verts:
        d = v.co.normalized()
        # Broken planes first, then the grain, so it is a rock and not a ball.
        cell = noise.cell_vector(d * 1.6 + Vector((3.1, 0.4, 1.7))) - Vector((0.5, 0.5, 0.5))
        rough = noise.noise(d * 2.1) * 0.34 + noise.noise(d * 5.3) * 0.13
        v.co = d * (1.25 + rough + 0.16 * cell.dot(d))
        v.co.z *= 1.12
    bm.normal_update()
    paint = []
    for v in bm.verts:
        # Lit by the fire it falls in: from below, dark on top.
        k = 0.6 + 0.4 * max(0.0, -v.normal.z) + 0.25 * max(0.0, v.normal.z)
        paint.append((min(1.0, k * 1.15), k * 0.95, k * 0.85))
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        turns = [math.atan2(c.vert.co.y, c.vert.co.x) / math.tau for c in f.loops]
        seam = max(turns) - min(turns) > 0.5
        for c, a in zip(f.loops, turns):
            c[uv].uv = ((a + 1 if seam and a < 0 else a) * 2, 0.35 + 0.6 * (c.vert.co.z / 2.6 + 0.5))
    return cinder.new_object('Dain_Comet', bm, paint, 'comet', flurry.ROCK)


def comet_flame():
    b = flurry.Build()

    def layer(radius, long, licks, seed, dim, heat, floor):
        def at(u, s, t):
            a = s * math.tau
            n = noise.noise(Vector((math.cos(a) * 1.4 + seed, math.sin(a) * 1.4, u * 3)))
            crest = max(0.0, math.sin(a * licks + u * 6.0 - t * math.tau + n * 2.6)) ** 2
            head = math.sqrt(max(0.0, 1 - (1 - min(1.0, u / 0.26)) ** 2))
            r = radius * head * (1 - 0.85 * smooth((u - 0.22) / 0.78)) * (0.78 + (0.25 + 0.8 * u) * crest)
            return Vector((math.cos(a) * r, math.sin(a) * r, -1.75 + u * long * (0.7 + 0.4 * crest)))

        def colour(u, s):
            a = s * math.tau
            n = noise.noise(Vector((math.cos(a) * 2 + seed, math.sin(a) * 2, u * 7)))
            ridge = floor + (1 - floor) * max(0.0, math.sin(a * licks + u * 6.0 + n * 2.6)) ** 1.5
            fade = smooth(u / 0.1 + 0.2) * (1 - smooth((u - 0.45) / 0.55))
            return tuple(x * dim * ridge * fade for x in ramp(heat + 0.7 * u + 0.12 * n))

        b.sheet(18, 28, at, colour)

    layer(1.75, 9.0, 5, 2.2, 0.6, 0.16, 0.4)
    layer(2.1, 10.5, 6, 7.7, 0.5, 0.36, 0.0)
    return b.done('Dain_CometFlame', 'flame', LICK_POSES)


def spikes():
    pieces = []

    def crown(count, radius, tall, wide, lean, wait, cuts, seed):
        for s in range(count):
            high = tall * rng.uniform(0.7, 1.2)
            width = wide * rng.uniform(0.8, 1.25)
            part, colours = cinder.slab(seed + s * 2.7, width, high, width * 0.7, 0.0, cuts=cuts)
            for v in part.verts:
                # A splinter, not a slab: drawn to a torn point.
                k = 1 - 0.78 * min(1.0, max(0.0, v.co.z / high)) ** 1.2
                v.co.x *= k
                v.co.y *= k
            # The picture square on the splinter, not drawn out along it: its
            # seams then run across the rock as cracks, never as a wood's grain.
            uv = part.loops.layers.uv.active
            for f in part.faces:
                for c in f.loops:
                    c[uv].uv.x *= width / high * 1.3
            colours = [tuple(x * 0.8 for x in rgb) for rgb in colours]
            a = (s + rng.uniform(-0.3, 0.3)) / count * math.tau
            r = radius * rng.uniform(0.93, 1.05)
            tilt = lean * rng.uniform(0.7, 1.3)
            twist = rng.uniform(-0.5, 0.5)
            out = Vector((math.cos(a), math.sin(a), 0))
            across = Vector((-math.sin(a), math.cos(a), 0))
            late = wait + rng.uniform(0, 0.12)

            def place(p, t, high=high, r=r, tilt=tilt, twist=twist, out=out, across=across, late=late):
                rise = smooth((t - late) / 0.45)
                q = Matrix.Rotation(twist, 3, 'Z') @ p
                up = q.z * math.cos(tilt) - q.y * math.sin(tilt)
                off = r + q.y * math.cos(tilt) + q.z * math.sin(tilt)
                return across * q.x + out * off + Vector((0, 0, up - 0.15 - (1 - rise) * high * 1.45))

            pieces.append((part, colours, place))

    crown(9, HEART * 0.95, 3.0, 1.35, 0.3, 0.0, 3, 1.1)
    crown(9, 3.7, 2.0, 1.1, 0.4, 0.2, 2, 41.0)
    crown(15, 5.05, 1.3, 0.85, 0.42, 0.38, 2, 83.0)
    return flurry.rocks('Dain_Spikes', 'spikes', pieces, SPIKE_POSES, rest=SPIKE_POSES)


def column():
    b = flurry.Build()
    # The gout over the heart: tongues climbing and wheeling out.
    for s in range(18):
        inner = s % 3 == 0
        a = s * 2.39996
        tall = rng.uniform(7.5, 10.0) if inner else rng.uniform(4.0, 7.0)
        foot = 0.3 if inner else rng.uniform(0.9, HEART * 0.8)
        spread = rng.uniform(0.2, 0.7) if inner else rng.uniform(1.2, 2.6)

        def path(u, t, a=a, tall=tall, foot=foot, spread=spread):
            top = tall * (0.25 + 0.75 * smooth(t / 0.5))
            root = tall * 0.75 * smooth((t - 0.45) / 0.55)
            r = foot + spread * u * u * (0.4 + 0.8 * t)
            w = a + 0.7 * u + 0.5 * t
            sway = 0.25 * math.sin(u * 6 + a * 3 + t * 4) * u
            return Vector((math.cos(w) * r + sway, math.sin(w) * r, root + (top - root) * u))

        wide = 0.72 if inner else 0.5
        flurry.tongue(b, path, lambda t, wide=wide: wide * (1 - 0.45 * t), s * 1.9,
                      heat=0.24 if inner else 0.34, dim=0.92, rows=11, segs=6, ragged=1.8)

    # The wall of tongues thrown out to the rim, and a lower one behind it.
    def wall(licks, seed, out, tall, dim):
        def crest(a, t):
            n = noise.noise(Vector((math.cos(a) * 2.2 + seed, math.sin(a) * 2.2, t)))
            return max(0.0, math.sin(a * licks + n * 3.2)) ** 2, n

        def at(u, s, t):
            a = s * math.tau
            c, n = crest(a, t)
            r = 0.8 + (RADIUS * out - 0.8) * smooth(t / 0.75) + 0.45 * u * u * c
            h = tall * math.sin(math.pi * min(1.0, 0.2 + 0.75 * t)) * (0.3 + 0.7 * c + 0.25 * n)
            return Vector((math.cos(a) * r, math.sin(a) * r, 0.05 + u * max(0.08, h)))

        def colour(u, s):
            c, n = crest(s * math.tau, 0.5)
            k = dim * (0.2 + 0.8 * c) * (1 - smooth((u - 0.4) / 0.6)) * smooth(u / 0.2)
            return tuple(x * k for x in ramp(0.26 + 0.62 * u + 0.12 * n))

        b.sheet(7, 84, at, colour)

    wall(19, 1.4, 0.95, 4.4, 1.0)
    wall(11, 5.8, 0.62, 5.2, 0.8)
    return b.done('Dain_Column', 'column', COLUMN_POSES, rest=3)


def shards():
    pieces = []
    for s in range(20):
        size = rng.uniform(0.35, 0.85)
        part, colours = flurry.lump(90 + s * 1.9, size, s)
        a = s * 2.39996 + rng.uniform(-0.3, 0.3)
        far = rng.uniform(2.6, RADIUS * 0.95)
        up = rng.uniform(3.0, 7.5)
        axis = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized()
        turns = rng.uniform(4, 9)

        def place(p, t, a=a, far=far, up=up, axis=axis, turns=turns, size=size):
            r = 0.6 + (far - 0.6) * t
            z = 0.6 + 4 * up * t * (1 - t)
            local = Matrix.Rotation(turns * t, 3, axis) @ (p - Vector((0, 0, size * 0.6)))
            return Vector((math.cos(a) * r, math.sin(a) * r, z)) + local

        pieces.append((part, colours, place))
    return flurry.rocks('Dain_Shards', 'shards', pieces, SHARD_POSES, rest=3)


def main():
    out, blend = cinder.args()
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    boulder()
    comet_flame()
    spikes()
    column()
    shards()
    cinder.scorch('Dain_Crater', RADIUS, 13, CHAR, rng, 'crater', 0.22)
    flurry.export(out, blend)


if __name__ == '__main__':
    main()
