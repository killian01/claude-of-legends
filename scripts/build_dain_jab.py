"""Dain's Blazing Jab, built from nothing: the fire that rides his fist down the line.

    blender -b --factory-startup --python scripts/build_dain_jab.py -- \
        public/models/effects/dain_blazing_jab.glb [--blend art_src/dain/blazing_jab.blend]

Blazing Jab is a dash (src/sim/content/champions/dain.ts): Dain himself is
thrown 7 along the aim at 18 a second, his fist first, through every enemy
on the line. So the shape rides him: a ram of fire wrapped round the thrown
fist, a ribbon of flame left along the path, a bell of fire flaring out
where he stops, and a molten furrow burnt into the ground behind him.

Everything is authored in world units, forward along -Y (glTF +Z), up +Z.
The surfaces are made, never primitives: every part is subdivided and
displaced by noise into flame tongues, and painted with a colour attribute
(white-hot at the core, through yellow and orange to a deep red that fades
to black at the rims, so the additive drawing in the game gives soft edges).

It is drawn in four meshes, one draw call each, about 8,000 triangles in
all: the layers that move together are one mesh, their strengths baked into
the paint (the game draws them additive, so a dimmer paint is a fainter
layer).

Nodes (src/render/vfx/dain_fx.ts plays them):

- `Dain_JabRam`: the fire round the fist, its origin at the fist, in two
  layers: a narrow head of yellow flame round the knuckles (no white-hot
  ball, so the fist reads inside it) with tongues trailing 2.6 back, and a
  wider, dimmer sheath licked harder.
- `Dain_JabTrail`: a tube of flame one unit long from its origin forward,
  bright at the far (newest) end; stretched in the game to the path run.
- `Dain_JabFurrow`: a ground strip one unit long, 2.2 wide: charred rock
  (dark, half see-through) with a jagged molten crack down its middle and its
  branches; stretched like the trail. The only part drawn over, not added:
  its paint carries alpha, so the char darkens any ground and the crack
  shows on pale stone as on grass.
- `Dain_JabBurst`: the bell of fire thrown from the fist where the punch
  ends, and the ring of heat at its mouth, opening together through shape
  keys `Pose_00` to `Pose_08`.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, noise

rng = random.Random(1215)
POSES = 8


def args():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    if not argv:
        raise SystemExit('usage: -- <out.glb> [--blend <file>]')
    out = argv[0]
    blend = argv[argv.index('--blend') + 1] if '--blend' in argv else None
    return out, blend


def painted_material(name, alpha=False):
    """A material that reads the colour attribute, so the exporter keeps it
    (and its alpha, for a part drawn over the ground rather than added)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes['Principled BSDF']
    attr = nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    mat.node_tree.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    mat.node_tree.links.new(attr.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1.0
    if alpha:
        mat.node_tree.links.new(attr.outputs['Alpha'], bsdf.inputs['Alpha'])
        mat.blend_method = 'BLEND'
    return mat


# The game draws every part additive (dain_fx.ts); the name says so.
FIRE = painted_material('Dain_JabFireAdd')
CHAR = painted_material('Dain_JabChar', alpha=True)

# The fire's ramp, white-hot to the dark red at its tips.
RAMP = [
    (0.0, (1.0, 0.96, 0.82)),
    (0.18, (1.0, 0.78, 0.32)),
    (0.42, (1.0, 0.45, 0.08)),
    (0.7, (0.78, 0.16, 0.02)),
    (1.0, (0.22, 0.03, 0.0)),
]


def ramp(t):
    t = min(1.0, max(0.0, t))
    for (a, ca), (b, cb) in zip(RAMP, RAMP[1:]):
        if t <= b:
            k = (t - a) / (b - a)
            return tuple(x + (y - x) * k for x, y in zip(ca, cb))
    return RAMP[-1][1]


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def tube(rows, segs, at, colour, closed_front=True):
    """A tube of `rows` + 1 rings of `segs` points, at(i, j) -> Vector and
    colour(i, j) -> (r, g, b). Returns the mesh and a colour per point."""
    bm = bmesh.new()
    grid = []
    for i in range(rows + 1):
        grid.append([bm.verts.new(at(i, j)) for j in range(segs)])
    for i in range(rows):
        for j in range(segs):
            k = (j + 1) % segs
            bm.faces.new((grid[i][j], grid[i][k], grid[i + 1][k], grid[i + 1][j]))
    if closed_front:
        tip = bm.verts.new(at(-1, 0))
        for j in range(segs):
            bm.faces.new((grid[0][(j + 1) % segs], grid[0][j], tip))
        grid.append([tip])
    paint = {}
    for i, row in enumerate(grid):
        for j, v in enumerate(row):
            paint[v] = colour(i if i <= rows else -1, j)
    bm.verts.index_update()
    return bm, [paint[v] for v in bm.verts]


def new_object(name, built, kind, material=None):
    bm, paint = built
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    attr = mesh.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for point, c in zip(attr.data, paint):
        point.color = (*c, 1.0) if len(c) == 3 else tuple(c)
    mesh.materials.append(material or FIRE)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj['effectKind'] = kind
    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


def merge(builts, strengths):
    """One mesh of several layers, each layer's paint dimmed by its strength
    (the game adds them, so the strength is how much the layer shows)."""
    bm = bmesh.new()
    paint = []
    for (part, colours), k in zip(builts, strengths):
        part.verts.index_update()
        made = [bm.verts.new(v.co) for v in part.verts]
        for f in part.faces:
            bm.faces.new([made[v.index] for v in f.verts])
        paint += [tuple(c * k for c in rgb) for rgb in colours]
        part.free()
    bm.verts.index_update()
    return bm, paint


def tongue(u, a, seed, licks):
    """How much of a flame tongue stands at (u, a): sharp ridges winding
    back along the fire, 0 between two tongues, 1 on a crest."""
    n = noise.noise(Vector((math.cos(a) * 1.3 + seed, math.sin(a) * 1.3, u * 5.0)))
    return max(0.0, math.sin(a * licks + u * 9.0 + n * 2.5)) ** 3, n


def flame_radius(base, u, a, seed, licks, ragged, front=0.0):
    """A radius licked into tongues: sharp ridges round the rim, longer and
    more ragged toward the tail (and from the front already when `front`)."""
    ridge, n = tongue(u, a, seed, licks)
    return base * (1 + ragged * (front + (1 - front) * u) * (0.55 * ridge + 0.35 * n))


# ------------------------------------------------------------------- ram


def ram(scale, seed, licks, ragged, dim, length, rows, segs, front=0.0):
    head = 0.62 * scale

    def radius(u):
        # A round head in front of the fist, then the tongues trailing back.
        if u < 0.18:
            return head * math.sqrt(max(0.0, 1 - ((0.18 - u) / 0.18) ** 2))
        return head * max(0.0, 1 - (u - 0.18) / 0.82) ** 1.25

    def axis(u):
        return -0.9 * scale + u * (length + 0.9 * scale)

    def at(i, j):
        if i < 0:
            return Vector((0, -0.9 * scale - 0.04, 0))
        u = i / rows
        a = j / segs * math.tau
        r = max(0.015, flame_radius(radius(u), u, a, seed, licks, ragged, front))
        # The tail rises a little, as fire does when it is dragged.
        lift = 0.35 * u * u * scale
        return Vector((math.cos(a) * r, axis(u), math.sin(a) * r + lift))

    def colour(i, j):
        if i < 0:
            return tuple(c * dim for c in ramp(0))
        u = i / rows
        a = j / segs * math.tau
        n = noise.noise(Vector((math.cos(a) * 2 + seed, math.sin(a) * 2, u * 7)))
        c = ramp(0.26 + u * 0.7 + 0.12 * n)
        fade = 1 - smooth((u - 0.55) / 0.45)
        # Bright on a tongue's crest, deep red and dim between two, so the
        # flames read as shapes and not as one glow.
        ridge, _ = tongue(u, a, seed, licks)
        crest = 0.3 + 0.9 * ridge if front else 1.0
        return tuple(x * dim * crest * (0.35 + 0.65 * fade) for x in c)

    return tube(rows, segs, at, colour)


def fist_fire():
    """The two layers on the fist, one mesh: sheath and flame."""
    built = merge(
        [
            ram(0.92, 5.3, 5, 1.3, 0.38, 3.4, rows=20, segs=32),
            ram(0.66, 0.0, 6, 1.4, 0.75, 2.6, rows=28, segs=40, front=0.45),
        ],
        [0.28, 0.5],
    )
    return new_object('Dain_JabRam', built, 'ram')


# ----------------------------------------------------------------- trail


def trail():
    rows, segs = 24, 16

    def at(i, j):
        u = i / rows  # 0 at the start of the dash, 1 at the fist.
        a = j / segs * math.tau
        base = 0.18 + 0.5 * smooth(u)
        r = max(0.02, flame_radius(base, 1 - u, a, 3.1, 6, 0.9))
        sway = 0.12 * noise.noise(Vector((u * 6.0, 0.5, 2.0)))
        return Vector((math.cos(a) * r + sway, -u, math.sin(a) * r * 1.25))

    def colour(i, j):
        u = i / rows
        a = j / segs * math.tau
        n = noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, u * 9)))
        c = ramp(0.25 + 0.75 * (1 - u) + 0.1 * n)
        fade = smooth(u / 0.35)
        return tuple(x * (0.15 + 0.85 * fade) for x in c)

    return new_object('Dain_JabTrail', tube(rows, segs, at, colour, closed_front=False), 'trail')


# ---------------------------------------------------------------- furrow


def furrow():
    rows, cols, half = 64, 22, 1.1
    bm = bmesh.new()
    grid = []
    for i in range(rows + 1):
        u = i / rows
        grid.append([bm.verts.new((-half + 2 * half * j / cols, -u, 0.0)) for j in range(cols + 1)])
    for i in range(rows):
        for j in range(cols):
            bm.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
    # The crack: a jagged line down the middle, and short branches off it.
    branches = []
    for _ in range(9):
        u0 = rng.uniform(0.05, 0.95)
        side = rng.choice((-1, 1))
        branches.append((u0, side, rng.uniform(0.3, 0.8), rng.uniform(0.08, 0.18)))

    def crack_x(u):
        return 0.16 * noise.noise(Vector((u * 9.0, 1.7, 0.3))) + 0.06 * math.sin(u * 61.0)

    paint = []
    for v in bm.verts:
        x, u = v.co.x, -v.co.y
        d = abs(x - crack_x(u))
        heat = math.exp(-((d / 0.16) ** 2)) + 0.35 * math.exp(-((d / 0.4) ** 2))
        for u0, side, reach, length in branches:
            t = (u - u0) / length
            if 0 <= t <= 1:
                bx = crack_x(u0) + side * reach * t
                heat = max(heat, (1 - t) * math.exp(-(((x - bx) / 0.08) ** 2)))
        heat = min(1.0, heat + 0.15 * max(0.0, noise.noise(Vector((x * 4, u * 14, 0.9)))))
        # Charred rock round the crack, fading out to the strip's edge and
        # its two ends; the crack itself burns opaque, white-yellow at its
        # heart through orange.
        edge = 1 - smooth((abs(x) - 0.35) / (half - 0.35))
        ends = smooth(u / 0.06) * smooth((1 - u) / 0.04)
        char = (0.07, 0.035, 0.02)
        c = ramp(0.08 + 0.62 * (1 - heat))
        k = smooth(heat / 0.75)
        rgb = tuple(a + (b - a) * k for a, b in zip(char, c))
        alpha = max(0.62 * edge * (0.75 + 0.25 * noise.noise(Vector((x * 3, u * 8, 2.1)))), k) * ends
        paint.append((*rgb, min(1.0, alpha)))
    return new_object('Dain_JabFurrow', (bm, paint), 'furrow', CHAR)


# ----------------------------------------------------------------- burst
# The bell opens from the fist itself, so it blooms on what he struck, never
# out past it: 2.3 long at its fullest, its mouth 1.8 across.

BELL_LENGTH = 2.0
BELL_MOUTH = 1.8


def add_poses(obj, poses):
    obj.shape_key_add(name='Basis', from_mix=False)
    for i, coords in enumerate(poses):
        key = obj.shape_key_add(name=f'Pose_{i:02d}', from_mix=False)
        for v, co in zip(key.data, coords):
            v.co = co
    obj.data.shape_keys.use_relative = True


def bell_parts():
    rows, segs = 12, 40

    def shape(i, j, k):
        if i < 0:
            return Vector((0, 0.1, 0))
        t = k / POSES
        u = i / rows
        a = j / segs * math.tau
        grow = smooth(t / 0.7)
        length = 0.3 + BELL_LENGTH * grow
        mouth = 0.2 + BELL_MOUTH * grow
        # A bell: narrow at the fist, flaring hard at the mouth, its rim
        # torn into tongues that curl back as it spends itself.
        r = mouth * (0.18 + 0.82 * u ** 1.6)
        r = flame_radius(r, u, a, 7.7, 9, 0.8)
        curl = 0.8 * smooth((t - 0.4) / 0.6) * u ** 3
        return Vector((math.cos(a) * r, -u * length + curl, math.sin(a) * r * 0.85))

    def colour(i, j):
        if i < 0:
            return ramp(0.15)
        u = i / rows
        a = j / segs * math.tau
        n = noise.noise(Vector((math.cos(a) * 3, math.sin(a) * 3, u * 4)))
        # Yellow at the throat, never the white of the fist: what it blooms
        # on still shows through it.
        c = ramp(0.2 + 0.78 * u + 0.12 * n)
        rim = 1 - smooth((u - 0.7) / 0.3)
        return tuple(x * 0.7 * (0.2 + 0.8 * rim) for x in c)

    bell = tube(rows, segs, lambda i, j: shape(i, j, 0), colour)
    bell_order = [(i, j) for i in range(rows + 1) for j in range(segs)] + [(-1, 0)]

    rings, rsegs = 3, 48

    def ring_at(i, j, k):
        t = k / POSES
        a = j / rsegs * math.tau
        inner = 0.3 + 2.0 * smooth(t / 0.8)
        width = 0.5 * (1 - 0.6 * t)
        r = inner + width * i / rings
        r *= 1 + 0.05 * noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, t)))
        return Vector((math.cos(a) * r, -BELL_LENGTH * smooth(t / 0.8), math.sin(a) * r))

    bm = bmesh.new()
    grid = [[bm.verts.new(ring_at(i, j, 0)) for j in range(rsegs)] for i in range(rings + 1)]
    for i in range(rings):
        for j in range(rsegs):
            k = (j + 1) % rsegs
            bm.faces.new((grid[i][j], grid[i][k], grid[i + 1][k], grid[i + 1][j]))
    paint = []
    for i, row in enumerate(grid):
        for _ in row:
            s = i / rings
            # Bright at its inner edge, gone at the outer.
            c = ramp(0.25 + 0.6 * s)
            k = math.sin(math.pi * min(1.0, s * 1.4 + 0.05)) * (1 - s * 0.6)
            paint.append((c[0] * k, c[1] * k, c[2] * k))
    bm.verts.index_update()
    built = merge([bell, (bm, paint)], [1.0, 0.95])
    obj = new_object('Dain_JabBurst', built, 'burst')
    ring_order = [(i, j) for i in range(rings + 1) for j in range(rsegs)]
    poses = [
        [shape(i, j, k) for i, j in bell_order] + [ring_at(i, j, k) for i, j in ring_order]
        for k in range(POSES + 1)
    ]
    add_poses(obj, poses)
    return obj


def main():
    out, blend = args()
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    fist_fire()
    trail()
    furrow()
    bell_parts()
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects)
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
        export_apply=False,
        export_animations=False,
        export_yup=True,
        export_vertex_color='ACTIVE',
        export_texcoords=False,
    )
    print(f'wrote {out}: {os.path.getsize(out)} bytes, {tris} triangles')
    print(f'objects: {[o.name for o in bpy.data.objects]}')


main()
