"""Dain's Cinder Guard, built from nothing: the leap's landing and the ward of cinders.

    blender -b --factory-startup --python scripts/build_dain_guard.py -- \
        public/models/effects/dain_cinder_guard.glb [--blend art_src/dain/cinder_guard.blend]

Cinder Guard is a dash to an ally (src/sim/content/champions/dain.ts): Dain
leaps to them, burns what stands within 2.5 of where he lands, and holds a
shield for 3 seconds that bursts over the same 2.5 when it is broken early.
His magic is the fire under his skin: ember cracks, basalt that glows from
inside. So the guard is cinder made solid: slabs of cracked basalt torn out
of the ground where he lands, standing round him with their seams molten,
and a sheath of flame licking up between them. Broken, the slabs are thrown
out to the burst's edge.

Everything is authored in world units, forward along -Y (glTF +Z), up +Z,
Dain standing at the origin (his body is 4.1 tall). The surfaces are made,
never primitives: every part is subdivided and displaced by noise, and
painted with a colour attribute. The fire is painted white-hot at its root
through orange to a red that fades to black at its tips, so the additive
drawing in the game gives soft edges; the basalt is painted with its light
baked in (the game draws it unlit), molten where it is cracked.

Nodes (src/render/vfx/dain_guard.ts plays them):

- `Dain_GuardLanding`: the shock of the landing, a wall of flame tongues
  thrown out from his feet to the burn's radius (2.5) over a flat wave of
  heat on the ground, through shape keys `Pose_00` to `Pose_08`.
- `Dain_GuardWard`: ten slabs of cinder round him. `Pose_00` lies sunk in
  the ground under his feet, `Pose_04` stands (the guard held: five slabs on the ground, five shards
  floating over his shoulders), and
  `Pose_05` to `Pose_12` throw the slabs out tumbling to the burst's edge.
- `Dain_GuardSheath`: the flame between the slabs, an open shell licked
  into rising tongues, dim and wide (it spins in the game).
- `Dain_GuardScorch`: the ground he landed on, charred out to 2.5 with
  molten cracks running from his feet; its paint carries alpha, so it is
  drawn over the ground rather than added.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

rng = random.Random(1221)
LAND_RADIUS = 2.5
LANDING_POSES = 8
WARD_STAND = 4
WARD_POSES = 12
WARD_RADIUS = 1.7
SLABS = 10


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


def cinder_image(size=512, seed=1221):
    """The basalt's own paint: dark rock grained by noise, split by a net of
    molten cracks (the edges of a cell pattern, so they run and fork as
    cracks do), white-yellow in their heart through orange to the rock, and
    the foot of the slab (the bottom of the picture, v = 0) glowing up from
    the ground it was torn out of. It tiles across, so slabs share it."""
    import numpy as np

    gen = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32) / size
    # The cracks wander: the picture is read through a warp of soft noise.
    vs = ys.copy()
    tau = 2 * np.pi
    xs = (xs + 0.035 * np.sin(ys * tau * 3 + 1.3) + 0.02 * np.sin(ys * tau * 7 + xs * tau)) % 1.0
    ys = (ys + 0.03 * np.sin(xs * tau * 4 + 0.4) + 0.015 * np.sin(xs * tau * 9 + ys * tau)) % 1.0
    pts = gen.random((26, 2)).astype(np.float32)
    d1 = np.full((size, size), 9.0, np.float32)
    d2 = np.full((size, size), 9.0, np.float32)
    for px, py in pts:
        dx = np.abs(xs - px)
        dx = np.minimum(dx, 1 - dx)
        dy = np.abs(ys - py)
        dy = np.minimum(dy, 1 - dy)
        d = np.sqrt(dx * dx + dy * dy)
        d2 = np.where(d < d1, d1, np.minimum(d2, d))
        d1 = np.minimum(d1, d)
    edge = d2 - d1

    def octave(n):
        small = gen.random((n, n)).astype(np.float32)
        idx = (np.arange(size) * n // size)
        return small[idx][:, idx]

    grain = 0.5 * octave(8) + 0.3 * octave(32) + 0.2 * octave(128)
    # Wider cracks where the grain says, thin hairlines elsewhere.
    width = 0.006 + 0.01 * grain
    crack = np.clip(1 - edge / width, 0, 1) ** 1.5
    glow = np.clip(1 - edge / (width * 3.5), 0, 1) ** 2 * 0.45
    foot = np.clip(1 - vs / 0.28, 0, 1) ** 2
    heat = np.clip(np.maximum(crack, glow) + foot * (0.45 + 0.4 * grain), 0, 1)
    rock = np.stack([0.06, 0.042, 0.036]) [None, None, :] * (0.55 + 0.9 * grain)[..., None]
    lut = np.array([ramp(1 - t) for t in np.linspace(0, 1, 64)], np.float32)
    hot = lut[np.clip((heat * 63).astype(int), 0, 63)]
    k = np.clip((heat - 0.05) / 0.6, 0, 1)[..., None]
    k = k * k * (3 - 2 * k)
    rgb = rock * (1 - k) + hot * k
    img = bpy.data.images.new('Dain_GuardCinder', size, size, alpha=False, float_buffer=False)
    rgba = np.concatenate([rgb, np.ones((size, size, 1), np.float32)], axis=2)
    img.colorspace_settings.name = 'sRGB'
    # The paint is worked in linear light; the picture stores it as sRGB.
    srgb = np.where(rgba <= 0.0031308, rgba * 12.92, 1.055 * np.power(rgba, 1 / 2.4) - 0.055)
    srgb[..., 3] = 1
    img.pixels.foreach_set(srgb.astype(np.float32).ravel())
    img.file_format = 'PNG'
    img.pack()
    return img


def textured_material(name, image):
    """The paint in a picture, times the light baked into the colour
    attribute (the game multiplies the two, unlit)."""
    mat = painted_material(name)
    nodes = mat.node_tree.nodes
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    attr = [n for n in nodes if n.type == 'VERTEX_COLOR'][0]
    links = mat.node_tree.links
    links.new(tex.outputs['Color'], mix.inputs['A'])
    links.new(attr.outputs['Color'], mix.inputs['B'])
    bsdf = nodes['Principled BSDF']
    links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    return mat


# The game reads each part's look from its node name (dain_guard.ts).
FIRE = painted_material('Dain_GuardFireAdd')
CHAR = painted_material('Dain_GuardChar', alpha=True)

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


def new_object(name, bm, paint, kind, material):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    attr = mesh.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for point, c in zip(attr.data, paint):
        point.color = (*c, 1.0) if len(c) == 3 else tuple(c)
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj['effectKind'] = kind
    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


def add_poses(obj, poses):
    obj.shape_key_add(name='Basis', from_mix=False)
    for i, coords in enumerate(poses):
        key = obj.shape_key_add(name=f'Pose_{i:02d}', from_mix=False)
        for v, co in zip(key.data, coords):
            v.co = co
    obj.data.shape_keys.use_relative = True


def grid_faces(bm, grid, wrap):
    rows = len(grid) - 1
    cols = len(grid[0])
    for i in range(rows):
        for j in range(cols if wrap else cols - 1):
            k = (j + 1) % cols
            bm.faces.new((grid[i][j], grid[i][k], grid[i + 1][k], grid[i + 1][j]))


def tongue(a, u, seed, licks):
    """Sharp crests round a rim: 1 on a tongue, 0 between two."""
    n = noise.noise(Vector((math.cos(a) * 1.6 + seed, math.sin(a) * 1.6, u * 3.0)))
    return max(0.0, math.sin(a * licks + n * 2.8)) ** 2.5, n


# --------------------------------------------------------------- landing


def landing():
    """The wall of flame thrown out from his feet, and the heat wave under it."""
    rows, segs = 10, 96
    wall_order = [(i, j) for i in range(rows + 1) for j in range(segs)]

    def wall_at(i, j, k):
        t = k / LANDING_POSES
        u = i / rows  # 0 at the ground, 1 at the tongue tips
        a = j / segs * math.tau
        grow = smooth(t / 0.75)
        radius = 0.45 + (LAND_RADIUS - 0.45) * grow
        # Tall as it rises off his feet, falling flat as it reaches the edge.
        height = 2.3 * (0.25 + 0.75 * math.sin(math.pi * min(1.0, t * 1.15 + 0.1))) * (1 - 0.5 * t)
        crest, n = tongue(a, t, 4.2, 13)
        h = height * (0.3 + 0.7 * crest + 0.15 * n)
        # The tongues lean outward with the throw, and their tips curl out.
        lean = 0.25 * u * u
        r = radius + lean + 0.06 * n
        return Vector((math.cos(a) * r, math.sin(a) * r, u * h))

    def wall_colour(i, j):
        u = i / rows
        a = j / segs * math.tau
        crest, n = tongue(a, 0.5, 4.2, 13)
        c = ramp(0.12 + 0.8 * u + 0.1 * n)
        root = 1 - smooth((u - 0.55) / 0.45)
        return tuple(x * (0.35 + 0.65 * crest) * (0.15 + 0.85 * root) for x in c)

    rings, rsegs = 4, 96
    wave_order = [(i, j) for i in range(rings + 1) for j in range(rsegs)]

    def wave_at(i, j, k):
        t = k / LANDING_POSES
        a = j / rsegs * math.tau
        front = 0.4 + (LAND_RADIUS + 0.15 - 0.4) * smooth(t / 0.7)
        width = 1.1 * (1 - 0.55 * t)
        r = front - width * (1 - i / rings)
        r = max(0.05, r) * (1 + 0.04 * noise.noise(Vector((math.cos(a) * 3, math.sin(a) * 3, t))))
        return Vector((math.cos(a) * r, math.sin(a) * r, 0.08))

    def wave_colour(i, j):
        s = i / rings
        c = ramp(0.55 - 0.4 * s)
        k = math.sin(math.pi * min(1.0, s * 0.9 + 0.08)) * (0.3 + 0.7 * s)
        return tuple(x * 0.8 * k for x in c)

    bm = bmesh.new()
    wall = [[bm.verts.new(wall_at(i, j, 0)) for j in range(segs)] for i in range(rows + 1)]
    grid_faces(bm, wall, True)
    wave = [[bm.verts.new(wave_at(i, j, 0)) for j in range(rsegs)] for i in range(rings + 1)]
    grid_faces(bm, wave, True)
    paint = [wall_colour(i, j) for i, j in wall_order] + [wave_colour(i, j) for i, j in wave_order]
    obj = new_object('Dain_GuardLanding', bm, paint, 'landing', FIRE)
    add_poses(
        obj,
        [
            [wall_at(i, j, k) for i, j in wall_order] + [wave_at(i, j, k) for i, j in wave_order]
            for k in range(LANDING_POSES + 1)
        ],
    )
    return obj


# ------------------------------------------------------------------ ward


def slab(seed, width, height, depth, v0=0.0, cuts=5):
    """One slab of cinder, in its own frame (x across, y outward, z up):
    a cracked block broken at its edges, and per point its paint."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        x, y, z = v.co
        p = Vector((x * width, y * depth, (z + 0.5) * height))
        # A broken outline: the top and the sides chipped by noise, the top
        # torn into a crest so no two slabs stand alike.
        n = noise.noise(Vector((x * 3.1 + seed, z * 2.7, seed * 0.37)))
        n2 = noise.noise(Vector((x * 7.0 + seed, y * 5.0, z * 6.0 - seed)))
        if z > 0.2:
            p.z += height * (0.28 * n + 0.18 * math.sin(x * 5.0 + seed)) * (z + 0.5)
            p.x *= 1 - 0.35 * (z - 0.2)
        p.x += 0.12 * n2 * width
        p.y += 0.05 * n2 + 0.06 * noise.noise(Vector((x * 4 + seed, z * 4, 1.3)))
        # Thicker at the foot, thinner at the crest, curved to the circle.
        p.y *= 1.25 - 0.5 * (z + 0.5)
        v.co = p
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    paint = []
    for v in bm.verts:
        # The light baked in from above and the front; the face toward
        # Dain is lit warm by his fire. The cracks are the picture's.
        light = max(0.0, v.normal.dot(Vector((0.25, 0.55, 0.8)).normalized()))
        k = 0.45 + 0.55 * light
        warm = 0.25 if v.normal.y < -0.4 else 0.0
        paint.append((min(1.0, k + warm), k + warm * 0.45, k))
    # Its place in the picture: across and up the slab, the foot at v = 0,
    # each slab on its own stretch of the tiling picture.
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        side = abs(f.normal.x) > 0.7
        for corner in f.loops:
            p = corner.vert.co
            across = (p.y / 0.6 if side else p.x / max(width, 0.01)) + seed * 0.29
            corner[uv].uv = (across, v0 + max(0.0, p.z) / (1.6 * height) + 0.02)
    return bm, paint


def ward():
    """Ten slabs round him, in two staggered rows, and their poses: sunk
    under his feet, standing, then thrown out to the burst's edge."""
    bm = bmesh.new()
    paint = []
    pieces = []  # (vertex slice, local coords, placement)
    for s in range(SLABS):
        high = s % 2 == 1
        width = rng.uniform(0.75, 0.95) if not high else rng.uniform(0.4, 0.55)
        height = rng.uniform(0.95, 1.25) if not high else rng.uniform(0.45, 0.65)
        depth = rng.uniform(0.2, 0.28)
        # A floating shard is above the ground's heat: its foot does not glow.
        part, colours = slab(s * 3.7 + 0.5, width, height, depth, 0.35 if high else 0.0)
        place = {
            'angle': s / SLABS * math.tau + rng.uniform(-0.08, 0.08),
            'radius': WARD_RADIUS + rng.uniform(-0.08, 0.12) + (0.3 if high else 0.0),
            'z': (3.5 if high else 0.0) + rng.uniform(-0.15, 0.15),
            'tilt': rng.uniform(0.08, 0.2) * (1 if high else -0.6),
            'spin': rng.uniform(1.4, 2.6) * rng.choice((-1, 1)),
            'throw': rng.uniform(2.2, 2.5),
            'lift': rng.uniform(0.6, 1.3),
            'delay': rng.uniform(0.0, 0.25),
        }
        part.verts.index_update()
        local = [v.co.copy() for v in part.verts]
        made = [bm.verts.new(v.co) for v in part.verts]
        src_uv = part.loops.layers.uv.active
        dst_uv = bm.loops.layers.uv.active or bm.loops.layers.uv.new('UVMap')
        for f in part.faces:
            face = bm.faces.new([made[v.index] for v in f.verts])
            for a_corner, b_corner in zip(f.loops, face.loops):
                b_corner[dst_uv].uv = a_corner[src_uv].uv
        part.free()
        paint += colours
        pieces.append((local, place))

    def placed(local, place, rise, burst):
        """Where a point of a slab stands: risen (0 sunk, 1 standing) and
        thrown (0 standing, 1 at the edge)."""
        a = place['angle']
        b = smooth((burst - place['delay']) / (1 - place['delay'])) if burst > 0 else 0.0
        # Tilted out a little as it stands, tumbling as it flies.
        tilt = place['tilt'] + b * place['spin'] * 1.6
        rot = Matrix.Rotation(tilt, 3, 'X') @ Matrix.Rotation(b * place['spin'] * 0.7, 3, 'Z')
        p = rot @ local
        # Torn up where it stands, never through his body.
        r = place['radius'] * (0.85 + 0.15 * rise) + (place['throw'] - place['radius']) * b
        # A slab climbs out of the ground; a shard kindles where it floats,
        # so nothing sweeps up across his body.
        if place['z'] > 1.0:
            z = place['z'] + place['lift'] * math.sin(math.pi * b) - 2.6 * b * b
            scale = 0.05 + 0.95 * rise
        else:
            z = -(1 - rise) * 1.7 + place['lift'] * math.sin(math.pi * b) - 0.9 * b * b
            scale = 0.35 + 0.65 * rise
        p = p * scale
        out = Vector((math.sin(a), -math.cos(a), 0.0))
        across = Vector((math.cos(a), math.sin(a), 0.0))
        return across * p.x + out * (p.y + r) + Vector((0, 0, p.z + z))

    poses = []
    for k in range(WARD_POSES + 1):
        rise = smooth(k / WARD_STAND) if k <= WARD_STAND else 1.0
        burst = 0.0 if k <= WARD_STAND else (k - WARD_STAND) / (WARD_POSES - WARD_STAND)
        poses.append([placed(p, pl, rise, burst) for local, pl in pieces for p in local])
    # The base mesh stands (the held guard), its normals for the light.
    stand = poses[WARD_STAND]
    for v, co in zip(bm.verts, stand):
        v.co = co
    obj = new_object('Dain_GuardWard', bm, paint, 'ward', textured_material('Dain_GuardCinder', cinder_image()))
    add_poses(obj, poses)
    return obj


# ---------------------------------------------------------------- sheath


def sheath():
    rows, segs = 18, 56
    height = 3.7

    bm = bmesh.new()
    grid = []
    paint = []
    for i in range(rows + 1):
        u = i / rows
        row = []
        for j in range(segs):
            a = j / segs * math.tau
            crest, n = tongue(a, u * 2.2, 9.1, 7)
            # Wide at the foot, drawn in toward his shoulders, the top
            # licked into tongues of every height.
            r = WARD_RADIUS * (1.0 - 0.32 * u) + 0.18 * n
            twist = 0.35 * u
            z = u * height * (0.55 + 0.45 * crest) if i == rows else u * height * (0.8 + 0.2 * crest)
            row.append(bm.verts.new((math.cos(a + twist) * r, math.sin(a + twist) * r, z)))
            c = ramp(0.15 + 0.8 * u + 0.12 * n)
            fade = (1 - smooth((u - 0.25) / 0.75)) * smooth(u / 0.08 + 0.3)
            paint.append(tuple(x * 0.45 * crest**1.4 * fade for x in c))
        grid.append(row)
    grid_faces(bm, grid, True)
    return new_object('Dain_GuardSheath', bm, paint, 'sheath', FIRE)


# ---------------------------------------------------------------- scorch


def scorch(name='Dain_GuardScorch', radius=LAND_RADIUS, cracks=9, material=CHAR, rng=rng, kind='scorch', crack=0.09):
    rings, segs = 16, 72
    bm = bmesh.new()
    centre = bm.verts.new((0.0, 0.0, 0.0))
    grid = []
    for i in range(1, rings + 1):
        r = radius * (i / rings) ** 0.85
        grid.append([
            bm.verts.new((math.cos(j / segs * math.tau) * r, math.sin(j / segs * math.tau) * r, 0.0))
            for j in range(segs)
        ])
    for j in range(segs):
        bm.faces.new((centre, grid[0][j], grid[0][(j + 1) % segs]))
    grid_faces(bm, grid, True)
    # Cracks running out from his feet, forking as they go.
    runs = [(rng.uniform(0, math.tau), rng.uniform(0.6, 1.0)) for _ in range(cracks)]
    bm.verts.index_update()
    paint = []
    for v in bm.verts:
        x, y = v.co.x, v.co.y
        r = math.hypot(x, y)
        a = math.atan2(y, x)
        s = r / radius
        heat = 0.0
        for a0, reach in runs:
            wander = a0 + 0.25 * noise.noise(Vector((r * 1.5, a0, 0.7)))
            d = abs(math.atan2(math.sin(a - wander), math.cos(a - wander))) * max(r, 0.3)
            along = 1 - smooth((s - reach * 0.7) / (reach * 0.3 + 0.01))
            heat = max(heat, along * math.exp(-((d / crack) ** 2)))
        # The heart he struck stays hottest.
        heat = max(heat, 0.9 * (1 - smooth(s / 0.25)))
        heat = min(1.0, heat + 0.12 * max(0.0, noise.noise(Vector((x * 4, y * 4, 3.3)))))
        char = (0.06, 0.03, 0.02)
        c = ramp(0.1 + 0.6 * (1 - heat))
        k = smooth(heat / 0.75)
        rgb = tuple(p + (q - p) * k for p, q in zip(char, c))
        edge = 1 - smooth((s - 0.6) / 0.4)
        ragged = 0.75 + 0.25 * noise.noise(Vector((x * 2.5, y * 2.5, 5.1)))
        alpha = max(0.7 * edge * ragged, k) * (1 - smooth((s - 0.92) / 0.08))
        paint.append((*rgb, min(1.0, max(0.0, alpha))))
    return new_object(name, bm, paint, kind, material)


def main():
    out, blend = args()
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    landing()
    ward()
    sheath()
    scorch()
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
        export_try_sparse_sk=False,
        export_apply=False,
        export_animations=False,
        export_yup=True,
        export_vertex_color='ACTIVE',
        export_texcoords=True,
        export_image_format='JPEG',
        export_jpeg_quality=88,
    )
    print(f'wrote {out}: {os.path.getsize(out)} bytes, {tris} triangles')
    for o in bpy.data.objects:
        print(o.name, sum(len(p.vertices) - 2 for p in o.data.polygons))


# build_dain_flurry.py borrows the rock, the paint and the scorch above.
if __name__ == '__main__':
    main()
