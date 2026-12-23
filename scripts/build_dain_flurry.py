"""Dain's Ember Flurry, built from nothing: fists of cinder, and the blow that spends them.

    blender -b --factory-startup --python scripts/build_dain_flurry.py -- \\
        public/models/effects/dain_ember_flurry.glb [--blend art_src/dain/ember_flurry.blend]

Ember Flurry arms Dain's next strike (src/sim/content/champions/dain.ts): for
3 seconds his fists burn, and the strike that lands burns everyone within 2
of the one it struck. So he knocks his fists together, the clash throws fire,
and cinder closes round both hands: knuckles of cracked basalt with their
seams molten, fins of it up the forearm, flame streaming back off them. The
blow breaks them: the cinder flies to pieces on the struck body, a crown of
flame is thrown out to the splash's edge, and the ground keeps a burnt star.

World units, forward along -Y (glTF +Z), up +Z. The rock, its painted seams
and the scorch come from scripts/build_dain_guard.py: the same matter.

Nodes (src/render/vfx/dain_flurry.ts plays them):

- `Dain_FlurryGauntlet`: the cinder round one hand, its origin at the wrist,
  the knuckles forward and the fins back along the forearm. Worn twice.
- `Dain_FlurryFlame`: the fire streaming back off it, `Pose_00` to `Pose_04`
  one lick of the flame, the last pose the first again so it repeats.
- `Dain_FlurryClash`: the burst where the fists meet, `Pose_00` to `Pose_06`.
- `Dain_FlurryBlow`: on the struck body, forward the way he struck: a crown
  of flame thrown to the splash's radius (2), highest behind the victim, a
  gout at its heart and nine embers flung through it, `Pose_00` to `Pose_08`.
- `Dain_FlurryShards`: the broken cinder thrown out, `Pose_00` to `Pose_08`.
- `Dain_FlurryScorch`: the burnt star left on the ground, drawn by alpha.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_dain_guard as cinder
from build_dain_guard import add_poses, grid_faces, new_object, ramp, smooth

rng = random.Random(1223)
SPLASH_RADIUS = 2.0
LICK_POSES = 4
CLASH_POSES = 6
BLOW_POSES = 8

FIRE = cinder.painted_material('Dain_FlurryFireAdd')
CHAR = cinder.painted_material('Dain_FlurryChar', alpha=True)
ROCK = cinder.textured_material('Dain_FlurryCinder', cinder.cinder_image(size=256, seed=1223))


class Build:
    """One mesh gathered from several tubes, each point able to say where it
    stands at any moment of the shape's life."""

    def __init__(self):
        self.bm = bmesh.new()
        self.paint = []
        self.points = []

    def sheet(self, rows, segs, at, colour, wrap=True):
        grid = []
        for i in range(rows + 1):
            row = []
            for j in range(segs):
                self.points.append((at, i / rows, j / segs))
                self.paint.append(colour(i / rows, j / segs))
                row.append(self.bm.verts.new(at(i / rows, j / segs, 0.0)))
            grid.append(row)
        grid_faces(self.bm, grid, wrap)

    def done(self, name, kind, poses, rest=0):
        moments = [[at(u, s, k / poses) for at, u, s in self.points] for k in range(poses + 1)]
        for v, co in zip(self.bm.verts, moments[rest]):
            v.co = co
        obj = new_object(name, self.bm, self.paint, kind, FIRE)
        add_poses(obj, moments)
        return obj


def tongue(build, path, width, seed, heat=0.1, dim=1.0, rows=10, segs=8, ragged=0.7):
    """One tongue of flame along path(u, t) (root to tip): flattened, wrung
    and ragged at its edges, bright at the root and gone at the tip."""

    def at(u, s, t):
        p = path(u, t)
        d = (path(min(1.0, u + 0.05), t) - path(max(0.0, u - 0.05), t)).normalized()
        side = d.cross(Vector((0, 0, 1)))
        side = side.normalized() if side.length > 0.05 else Vector((1, 0, 0))
        over = side.cross(d)
        a = s * math.tau + 1.4 * u + seed
        n = noise.noise(Vector((math.cos(a) + seed, math.sin(a), u * 4.0 - t * 2.0)))
        r = width(t) * (math.sin(math.pi * min(1.0, u * 0.86 + 0.14)) ** 0.8) * (1 + ragged * n * u)
        return p + side * math.cos(a) * r + over * math.sin(a) * r * 0.5

    def colour(u, s):
        n = noise.noise(Vector((s * 5 + seed, u * 4, 0.3)))
        k = dim * (1 - smooth((u - 0.45) / 0.55)) * (0.75 + 0.35 * n)
        return tuple(max(0.0, x * k) for x in ramp(heat + 0.75 * u + 0.12 * n))

    build.sheet(rows, segs, at, colour)


# ------------------------------------------------------------- gauntlet


def rocks(name, kind, pieces, poses, rest=0):
    """A mesh of cinder pieces: (bmesh, paint, place), place(p, t) -> point."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    paint, points = [], []
    for part, colours, place in pieces:
        part.verts.index_update()
        made = [bm.verts.new(v.co) for v in part.verts]
        src = part.loops.layers.uv.active
        for f in part.faces:
            face = bm.faces.new([made[v.index] for v in f.verts])
            for a, b in zip(f.loops, face.loops):
                b[uv].uv = a[src].uv
        points += [(place, v.co.copy()) for v in part.verts]
        paint += colours
        part.free()
    moments = [[place(p, k / max(1, poses)) for place, p in points] for k in range(poses + 1)]
    for v, co in zip(bm.verts, moments[rest]):
        v.co = co
    obj = new_object(name, bm, paint, kind, ROCK)
    if poses:
        add_poses(obj, moments)
    return obj


def gauntlet():
    pieces = []

    def round_arm(count, turn, radius, start, sign, tilt, size, seed):
        for s in range(count):
            width, length, depth = (x * rng.uniform(0.88, 1.15) for x in size)
            part, colours = cinder.slab(seed + s * 2.9, width, length, depth, 0.0, cuts=3)
            a = turn + s / count * math.tau
            out = Vector((math.cos(a), 0, math.sin(a)))
            across = Vector((-math.sin(a), 0, math.cos(a)))
            lean = tilt * rng.uniform(0.75, 1.25)

            def place(p, _t, out=out, across=across, lean=lean):
                # Its foot glows at the wrist; its crest runs along the arm.
                along = p.z * math.cos(lean)
                off = radius + p.y + p.z * math.sin(lean)
                return across * p.x + out * off + Vector((0, -start - sign * along, 0))

            pieces.append((part, colours, place))

    # The knuckles, leaning in until they close over the fist; the fins, flaring up the forearm.
    round_arm(6, 0.3, 0.25, 0.0, 1, -0.3, (0.25, 0.5, 0.12), 1.3)
    round_arm(5, 0.8, 0.16, 0.0, -1, 0.4, (0.17, 0.4, 0.09), 31.7)
    return rocks('Dain_FlurryGauntlet', 'gauntlet', pieces, 0)


def flame():
    b = Build()

    def lick(radius, back, licks, seed, dim, heat):
        def at(u, s, t):
            a = s * math.tau
            phase = t * math.tau
            n = noise.noise(Vector((math.cos(a) * 1.4 + seed, math.sin(a) * 1.4, u * 3)))
            crest = max(0.0, math.sin(a * licks + u * 5.0 - phase + n * 2.6)) ** 2
            head = math.sqrt(max(0.0, 1 - (1 - min(1.0, u / 0.22)) ** 2))
            r = radius * head * (1 - 0.72 * smooth((u - 0.2) / 0.8)) * (0.72 + (0.35 + 0.75 * u) * crest)
            # The tongues run back past one another along the arm.
            y = -0.5 + u * back * (0.72 + 0.4 * crest)
            return Vector((math.cos(a) * r, y, math.sin(a) * r))

        def colour(u, s):
            a = s * math.tau
            n = noise.noise(Vector((math.cos(a) * 2 + seed, math.sin(a) * 2, u * 6)))
            ridge = 0.45 + 0.55 * max(0.0, math.sin(a * licks + u * 5.0 + n * 2.6))
            fade = smooth(u / 0.25) * (1 - smooth((u - 0.5) / 0.5))
            return tuple(x * dim * ridge * fade for x in ramp(heat + 0.72 * u + 0.12 * n))

        b.sheet(16, 28, at, colour)

    lick(0.34, 1.3, 5, 3.1, 0.5, 0.3)
    lick(0.44, 1.7, 5, 8.4, 0.2, 0.45)
    return b.done('Dain_FlurryFlame', 'flame', LICK_POSES)


# ---------------------------------------------------------------- clash


def clash():
    b = Build()
    count = 30
    for s in range(count):
        # Even round a sphere, so it is a star from any side.
        z = 1 - 2 * (s + 0.5) / count
        a = s * 2.39996
        flat = math.sqrt(1 - z * z)
        way = Vector((flat * math.cos(a), flat * math.sin(a), z * 0.8 + 0.15)).normalized()
        reach = rng.uniform(0.8, 1.9)
        bend = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(0, 1))) * 0.5

        def path(u, t, way=way, reach=reach, bend=bend):
            tip = 0.35 + reach * smooth(t / 0.7)
            root = 0.05 + 0.4 * reach * smooth((t - 0.5) / 0.5)
            r = root + (tip - root) * u
            return way * r + bend * u * u * t + Vector((0, 0, 0.3 * t * t))

        tongue(b, path, lambda t: 0.13 * (1 - 0.5 * t), s * 1.7, heat=0.16, dim=0.9, rows=8, segs=6)
    return b.done('Dain_FlurryClash', 'clash', CLASH_POSES)


# ----------------------------------------------------------------- blow


def blow():
    b = Build()

    def ahead(a):
        """1 behind the victim (the way he struck), 0 on Dain's side."""
        return 0.5 - 0.5 * math.sin(a)

    def crown(licks, seed, out, tall, dim):
        def crest(a, t):
            n = noise.noise(Vector((math.cos(a) * 1.7 + seed, math.sin(a) * 1.7, t)))
            return max(0.0, math.sin(a * licks + n * 3.0)) ** 2, n

        def at(u, s, t):
            a = s * math.tau
            c, n = crest(a, t)
            r = 0.3 + (SPLASH_RADIUS * out - 0.3) * smooth(t / 0.7) + 0.3 * u * u * c
            h = tall * (0.35 + 0.65 * math.sin(math.pi * min(1.0, 0.15 + t))) * (0.6 + 0.6 * ahead(a))
            h *= 0.22 + 0.78 * c + 0.15 * n
            return Vector((math.cos(a) * r, math.sin(a) * r, 0.04 + u * max(0.05, h)))

        def colour(u, s):
            a = s * math.tau
            c, n = crest(a, 0.5)
            # No hard line on the ground: it kindles just over it.
            k = dim * (0.25 + 0.75 * c) * (1 - smooth((u - 0.4) / 0.6)) * smooth(u / 0.22)
            return tuple(x * k for x in ramp(0.26 + 0.62 * u + 0.12 * n))

        b.sheet(8, 72, at, colour)

    crown(11, 2.3, 0.9, 2.1, 1.0)
    crown(7, 6.1, 0.55, 2.9, 0.8)

    # The gout at its heart, leaning the way he struck.
    for s in range(5):
        a = s / 5 * math.tau
        tall = rng.uniform(2.6, 3.7)

        def gout(u, t, a=a, tall=tall):
            top = tall * (0.35 + 0.65 * smooth(t / 0.55))
            foot = tall * 0.7 * smooth((t - 0.45) / 0.55)
            z = foot + (top - foot) * u
            r = 0.16 + 0.3 * u * t
            wave = 0.22 * math.sin(u * 5 + a * 2 + t * 3)
            return Vector((math.cos(a) * r + wave, math.sin(a) * r - 0.75 * u * u * (0.4 + t), z))

        tongue(b, gout, lambda t: 0.36 * (1 - 0.4 * t), s * 2.3, heat=0.16, dim=0.95)

    # The flurry: nine embers through him and down to the splash's edge.
    for s in range(9):
        a = -math.pi / 2 + (s - 4) / 4 * 2.3 + rng.uniform(-0.28, 0.28)
        high = rng.uniform(1.2, 2.8)
        far = rng.uniform(0.62, 0.98)
        late = rng.uniform(0.0, 0.3)
        tail = rng.uniform(0.35, 0.6)

        def ember(u, t, a=a, high=high, far=far, late=late, tail=tail):
            def on(k):
                k = min(1.0, max(0.0, k))
                r = 0.25 + (SPLASH_RADIUS * far - 0.25) * k
                return Vector((math.cos(a) * r, math.sin(a) * r, high + 0.9 * k - (high + 0.75) * k * k))

            # Each in its own time; its tail follows the arc it flew and
            # catches it up as it lands.
            k = (t - late) / (1 - late)
            head = smooth(k / 0.8)
            back = max(0.0, head - tail * (1 - 0.75 * smooth((k - 0.6) / 0.4)))
            return on(head + (back - head) * u)

        tongue(b, ember, lambda t: 0.13 * (1 - 0.5 * t), s * 3.1, heat=0.24, rows=9, segs=6)
    return b.done('Dain_FlurryBlow', 'blow', BLOW_POSES, rest=4)


def lump(seed, size, turn):
    """A lump broken off, not a brick: a slab drawn in toward a ball, then torn."""
    part, colours = cinder.slab(seed, size, size * 1.2, size * 0.7, 0.0, cuts=2)
    heart = Vector((0, 0, size * 0.6))
    for v in part.verts:
        d = v.co - heart
        n = noise.noise(v.co * (3.2 / size) + Vector((turn * 5.1, 0, 0)))
        v.co = heart + d.lerp(d.normalized() * size * 0.55, 0.6) * (1 + 0.55 * n)
    return part, colours


def shards():
    pieces = []
    for s in range(14):
        size = rng.uniform(0.2, 0.44)
        part, colours = lump(50 + s * 1.9, size, s)
        # Fresh out of the fire: brighter than the slabs that stood in it.
        colours = [tuple(min(1.0, c * 1.35) for c in rgb) for rgb in colours]
        a = -math.pi / 2 + rng.uniform(-2.4, 2.4)
        far = rng.uniform(1.2, SPLASH_RADIUS * 0.95)
        up = rng.uniform(1.4, 2.4)
        axis = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized()
        turns = rng.uniform(4, 8)

        def place(p, t, a=a, far=far, up=up, axis=axis, turns=turns, size=size):
            k = 1 - (1 - t) ** 1.6
            r = 0.3 + (far - 0.3) * k
            z = 1.9 + up * t * 1.5 - (1.8 + up * 1.5) * t * t
            local = Matrix.Rotation(turns * k, 3, axis) @ (p - Vector((0, 0, size * 0.6)))
            return Vector((math.cos(a) * r, math.sin(a) * r, max(0.1, z))) + local

        pieces.append((part, colours, place))
    return rocks('Dain_FlurryShards', 'shards', pieces, BLOW_POSES, rest=4)


def export(out, blend):
    if blend:
        os.makedirs(os.path.dirname(os.path.abspath(blend)), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend))
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(out),
        export_format='GLB',
        export_extras=True,
        export_morph=True,
        export_morph_normal=False,
        export_try_sparse_sk=False,
        export_apply=False,
        export_animations=False,
        export_yup=True,
        export_vertex_color='ACTIVE',
        export_texcoords=True,
        export_image_format='JPEG',
        export_jpeg_quality=88,
    )
    total = 0
    for o in bpy.data.objects:
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
        total += tris
        print(o.name, tris)
    print(f'wrote {out}: {os.path.getsize(out)} bytes, {total} triangles')



def main():
    out, blend = cinder.args()
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    gauntlet()
    flame()
    clash()
    blow()
    shards()
    cinder.scorch('Dain_FlurryScorch', SPLASH_RADIUS, 11, CHAR, rng)
    export(out, blend)


if __name__ == '__main__':
    main()
