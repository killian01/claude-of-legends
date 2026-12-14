"""Dain's Emberfall, built from nothing: the comet and the eruption where it lands.

    blender -b --factory-startup --python scripts/build_dain_effects.py -- \
        public/models/effects/dain_emberfall.glb [--blend art_src/dain/emberfall.blend]

Everything is authored in world units around the impact point, at the sim's
own numbers (src/sim/content/champions/dain.ts): the zone is 6 round and
its stunning heart 2.2, so what a player sees burst is what hits.

Nodes (each carries `effectKind` as an extra; src/render/vfx/dain_fx.ts
plays them):

- `Dain_Comet` (comet): a basalt boulder 2.6 across, split by molten seams,
  its tail along +Z (glTF +Y) so the falling rock trails it.
- `Dain_CometFlame` (flame): the additive fire teardrop around the rock and
  the tail, 9 long.
- `Dain_Crater` (crater): a broken lip of rock round the stunning heart,
  its inner faces molten.
- `Dain_Spikes` (spikes): two crowns of basalt spikes leaning out, the
  inner one at the heart's edge, the outer one at the zone's rim, rising
  through shape keys `Pose_00` to `Pose_08` (inner first).
- `Dain_Column` / `Dain_ColumnCore` (column): the fire column over the
  heart, 16 high, rising, swelling and thinning through `Pose_00` to
  `Pose_10`.
- `Dain_Shards` (shards): forty chunks of burning rock thrown out of the
  crater, one pose a frame at 24 fps over 20 frames, ballistic.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HEART = 2.2
RADIUS = 6.0
rng = random.Random(1211)


def args():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    if not argv:
        raise SystemExit('usage: -- <out.glb> [--blend <file>]')
    out = argv[0]
    blend = argv[argv.index('--blend') + 1] if '--blend' in argv else None
    return out, blend


def material(name, color, emission=None, strength=1.0, rough=0.9):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = strength
    return mat


BASALT = material('Dain_Basalt', (0.05, 0.035, 0.03))
MAGMA = material('Dain_Magma', (1.0, 0.35, 0.05), (1.0, 0.42, 0.08), 1.0, 0.4)
# The flame materials are replaced by additive ones in the game; their
# names say which (dain_fx.ts).
FLAME = material('Dain_FlameAdd', (1.0, 0.45, 0.1), (1.0, 0.45, 0.1), 1.0)
CORE = material('Dain_CoreAdd', (1.0, 0.85, 0.55), (1.0, 0.85, 0.55), 1.0)


def new_object(name, bm, mats, kind):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj['effectKind'] = kind
    for poly in mesh.polygons:
        poly.use_smooth = False
    return obj


def jag(v, amount):
    return v * (1 + rng.uniform(-amount, amount))


# ------------------------------------------------------------------ comet


def comet():
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.3)
    for v in bm.verts:
        v.co = jag(v.co, 0.22)
        v.co.z *= 1.15
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        # The seams run round the rock in bands, as if it split on the fall.
        c = f.calc_center_median()
        seam = abs(math.sin(c.z * 3.1 + math.atan2(c.y, c.x) * 2)) < 0.28
        f.material_index = 1 if seam or rng.random() < 0.12 else 0
    rock = new_object('Dain_Comet', bm, [BASALT, MAGMA], 'comet')

    def teardrop(name, mat, r0, length, rings, segs, wobble):
        bm = bmesh.new()
        rows = []
        for i in range(rings + 1):
            t = i / rings
            # Round at the front of the rock, tapering along the tail.
            z = -r0 + t * (length + r0)
            r = r0 * math.sqrt(max(0.0, 1 - ((z / r0) ** 2))) if z < 0 else r0 * (1 - t) ** 0.8
            row = []
            for j in range(segs):
                a = j / segs * math.tau
                rr = r * (1 + rng.uniform(-wobble, wobble))
                row.append(bm.verts.new((math.cos(a) * rr, math.sin(a) * rr, z)))
            rows.append(row)
        for i in range(rings):
            for j in range(segs):
                k = (j + 1) % segs
                bm.faces.new((rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]))
        return new_object(name, bm, [mat], 'flame')

    flame = teardrop('Dain_CometFlame', FLAME, 2.1, 9.0, 14, 16, 0.18)
    core = teardrop('Dain_CometCore', CORE, 1.55, 5.0, 10, 12, 0.1)
    core['effectKind'] = 'flame'
    for part in (flame, core):
        part.parent = rock
    return rock


# ----------------------------------------------------------------- crater


def crater():
    bm = bmesh.new()
    count = 22
    for i in range(count):
        a = (i + rng.uniform(-0.3, 0.3)) / count * math.tau
        r = HEART + rng.uniform(-0.15, 0.25)
        w = rng.uniform(0.45, 0.8)
        h = rng.uniform(0.5, 1.2)
        # A broken slab of the lip, tilted out from the heart.
        slab = bmesh.ops.create_cube(bm, size=1.0)['verts']
        m = Matrix.Translation((math.cos(a) * r, math.sin(a) * r, h * 0.3))
        m = m @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(rng.uniform(0.3, 0.7), 4, 'Y')
        m = m @ Matrix.Diagonal((w * 0.6, w * 1.3, h, 1))
        bmesh.ops.transform(bm, matrix=m, verts=slab)
        for v in slab:
            v.co = Vector((jag(v.co.x, 0.08), jag(v.co.y, 0.08), max(-0.2, v.co.z)))
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        c = f.calc_center_median()
        inward = f.normal.dot(Vector((-c.x, -c.y, 0)).normalized()) > 0.3
        f.material_index = 1 if inward or f.normal.z > 0.8 else 0
    # The molten floor of the crater.
    floor = bmesh.ops.create_circle(bm, cap_ends=True, segments=24, radius=HEART * 0.95)
    for v in floor['verts']:
        v.co.z = 0.06
    for f in bm.faces:
        if all(v in floor['verts'] for v in f.verts):
            f.material_index = 1
    return new_object('Dain_Crater', bm, [BASALT, MAGMA], 'crater')


# -------------------------------------------------------------- shape keys


def add_poses(obj, poses):
    """poses: list of lists of Vector, one per pose, Pose_00 first."""
    obj.shape_key_add(name='Basis', from_mix=False)
    for i, coords in enumerate(poses):
        key = obj.shape_key_add(name=f'Pose_{i:02d}', from_mix=False)
        for v, co in zip(key.data, coords):
            v.co = co
    obj.data.shape_keys.use_relative = True


def ease(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


# ----------------------------------------------------------------- spikes


def spikes():
    bm = bmesh.new()
    groups = []  # (vert indices, buried coords, full coords, delay)
    crowns = [(14, HEART + 0.6, 2.4, 0.0), (18, RADIUS - 1.3, 1.5, 2.0)]
    for count, ring_r, tall, delay in crowns:
        for i in range(count):
            a = (i + rng.uniform(-0.35, 0.35)) / count * math.tau
            r = ring_r + rng.uniform(-0.35, 0.35)
            h = tall * rng.uniform(0.7, 1.15)
            base_r = h * rng.uniform(0.16, 0.22)
            sides = 5
            base = []
            for j in range(sides):
                b = j / sides * math.tau + rng.uniform(-0.2, 0.2)
                base.append(bm.verts.new((math.cos(b) * base_r, math.sin(b) * base_r, -0.3)))
            tip = bm.verts.new((rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), h))
            for j in range(sides):
                bm.faces.new((base[j], base[(j + 1) % sides], tip))
            bm.faces.new(list(reversed(base)))
            # Leaning out from the heart, then set on its ring.
            m = Matrix.Translation((math.cos(a) * r, math.sin(a) * r, 0))
            m = m @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(rng.uniform(0.25, 0.55), 4, 'Y')
            verts = base + [tip]
            for v in verts:
                v.co = m @ v.co
            full = [v.co.copy() for v in verts]
            buried = [Vector((c.x, c.y, -0.35)) for c in full]
            groups.append((verts, buried, full, delay + rng.uniform(0, 1.2)))
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        # Basalt blades, molten where they tore out of the ground.
        f.material_index = 1 if f.calc_center_median().z < 0.35 or rng.random() < 0.12 else 0
    bm.verts.index_update()
    index = {v: v.index for g in groups for v in g[0]}
    total = len(bm.verts)
    poses = []
    for k in range(9):
        coords = [Vector() for _ in range(total)]
        for verts, buried, full, delay in groups:
            t = ease((k - delay) / 4.5)
            for v, b, f in zip(verts, buried, full):
                coords[index[v]] = b.lerp(f, t)
        poses.append(coords)
    obj = new_object('Dain_Spikes', bm, [BASALT, MAGMA], 'spikes')
    # The basis is the buried pose, so a spike never shows before its key.
    for v, co in zip(obj.data.vertices, poses[0]):
        v.co = co
    add_poses(obj, poses)
    return obj


# ----------------------------------------------------------------- column


def column(name, mat, scale):
    bm = bmesh.new()
    rings, segs, height = 12, 20, 16.0
    rows = []
    noise = [[rng.uniform(-0.15, 0.15) for _ in range(segs)] for _ in range(rings + 1)]
    for i in range(rings + 1):
        row = []
        for j in range(segs):
            row.append(bm.verts.new((0, 0, 0)))
        rows.append(row)
    for i in range(rings):
        for j in range(segs):
            k = (j + 1) % segs
            bm.faces.new((rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]))
    bm.verts.index_update()

    def pose(rise, swell, thin, lift):
        coords = []
        for i in range(rings + 1):
            t = i / rings
            z = lift + t * height * rise
            # A trunk that flares at the crown, thinning as it burns out.
            r = HEART * scale * (0.85 + 0.6 * t * t) * swell * (1 - 0.7 * thin)
            for j in range(segs):
                a = j / segs * math.tau + t * 0.9
                rr = max(0.02, r * (1 + noise[i][j]))
                coords.append(Vector((math.cos(a) * rr, math.sin(a) * rr, z)))
        return coords

    poses = []
    for k in range(11):
        rise = ease(k / 3)
        swell = 0.55 + 0.45 * ease(k / 4)
        thin = ease((k - 4) / 6)
        lift = 4.0 * ease((k - 5) / 5)
        poses.append(pose(rise, swell, thin, lift))
    obj = new_object(name, bm, [mat], 'column')
    for v, co in zip(obj.data.vertices, poses[0]):
        v.co = co
    add_poses(obj, poses)
    return obj


# ----------------------------------------------------------------- shards


def shards():
    bm = bmesh.new()
    chunks = []
    for _ in range(40):
        size = rng.uniform(0.15, 0.42)
        verts = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=size)['verts']
        for v in verts:
            v.co = jag(v.co, 0.3)
        a = rng.uniform(0, math.tau)
        r0 = rng.uniform(0.2, HEART * 0.8)
        out = rng.uniform(5.0, 13.0)
        up = rng.uniform(7.0, 16.0)
        spin = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized()
        rate = rng.uniform(6, 14)
        chunks.append((verts, a, r0, out, up, spin, rate, [v.co.copy() for v in verts]))
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        f.material_index = 1 if rng.random() < 0.45 else 0
    bm.verts.index_update()
    total = len(bm.verts)
    poses = []
    gravity = 30.0
    for k in range(21):
        t = k / 24
        coords = [Vector() for _ in range(total)]
        for verts, a, r0, out, up, spin, rate, local in chunks:
            d = Vector((math.cos(a), math.sin(a), 0))
            h = max(0.15, 0.4 + up * t - 0.5 * gravity * t * t)
            centre = d * (r0 + out * t) + Vector((0, 0, h))
            rot = Matrix.Rotation(rate * t, 3, spin)
            # Collapsed into the crater before the first frame.
            shrink = 0.05 if k == 0 else 1.0
            for v, co in zip(verts, local):
                coords[v.index] = centre + rot @ (co * shrink)
        poses.append(coords)
    obj = new_object('Dain_Shards', bm, [BASALT, MAGMA], 'shards')
    for v, co in zip(obj.data.vertices, poses[0]):
        v.co = co
    add_poses(obj, poses)
    return obj


def main():
    out, blend = args()
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    comet()
    crater()
    spikes()
    column('Dain_Column', FLAME, 1.0)
    core = column('Dain_ColumnCore', CORE, 0.5)
    core['effectKind'] = 'column'
    shards()
    if blend:
        os.makedirs(os.path.dirname(blend), exist_ok=True)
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
    )
    print(f'wrote {out}: {os.path.getsize(out)} bytes')
    print(f'objects: {[o.name for o in bpy.data.objects]}')


main()
