"""The Siltwight, built from nothing: the drowned dead Sabran raises.

    blender -b --factory-startup --python scripts/build_siltwights.py -- \
        public/models/creatures/siltwight.glb [--blend art_src/sabran/siltwight.blend]

A skeleton under silt and rags: hunched, a big skull pushed forward, long arms
with clawed hands that hang to the knees, river weed off the arms and ribs, and
a shard of grave-glass in the chest, the brightest thing on it
(docs/design/sabran.md). One model for every wight: a Mourner is the same body
drawn larger, with the parts marked `mourner` shown (a second shard and a
gravestone slab grown into the right arm).

Nothing is skinned. Every vertex belongs to one rigid part, and the file
carries each part's matrix for every frame of the five clips, which
src/render/siltwights.ts puts in a small texture and reads in the vertex
shader, so a hundred wights cost no skeleton each.

The file holds two meshes of the same body, the whole one (`Siltwight`) and a
light one (`SiltwightLow`, about a third the triangles) for phones and the low
quality rungs, each with:

- position, normal, uv into one 512 painted texture;
- `_wight`, a vector per vertex: its part, whether it glows (1 the shard,
  2 the eyes), and whether only a Mourner shows it (1);
- in the node's extras, `siltwight`: the parts, the clips (first frame and
  count, frames a second) and the matrices, 3 rows of 4 as 16 bit integers in
  steps of 1 / 4096, part by part, frame by frame, in base64.

Authored here in the game's own axes (x right, y up, z forward, meters) and
turned into Blender's on the way out.
"""

import base64
import json
import math
import os
import random
import struct
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(__file__))
from siltwight_paint import paint_texture
from siltwight_sculpt import (
    ANKLE,
    ELBOW,
    HIP,
    HIPS,
    JAW,
    KNEE,
    NECK,
    SHOULDER,
    SIDES,
    WRIST,
    Sculpture,
    V,
    mirror,
)

SEED = 20261223
FPS = 24
SCALE_STEP = 4096


PARTS = [
    'pelvis',
    'chest',
    'shard',
    'head',
    'jaw',
    'upper_l',
    'fore_l',
    'upper_r',
    'fore_r',
    'thigh_l',
    'shin_l',
    'thigh_r',
    'shin_r',
    'hand_l',
    'hand_r',
    'foot_l',
    'foot_r',
    'rags',
    'slab',
    'shard_2',
    'splinter',
    'splinter_2',
    'mound',
]
PIVOT = {
    'chest': HIPS + V(0, 0.08, 0),
    'head': NECK,
    'jaw': JAW,
    'rags': HIPS,
    'slab': WRIST,
}
for sign, side in SIDES:
    for name, joint in [
        ('upper', SHOULDER),
        ('fore', ELBOW),
        ('hand', WRIST),
        ('thigh', HIP),
        ('shin', KNEE),
        ('foot', ANKLE),
    ]:
        PIVOT[name + '_' + side] = mirror(joint, sign)


def turn(x=0.0, y=0.0, z=0.0):
    """Radians about the game's axes. Positive x pitches a hanging limb back
    and a standing spine forward."""
    return Matrix.Rotation(y, 4, 'Y') @ Matrix.Rotation(x, 4, 'X') @ Matrix.Rotation(z, 4, 'Z')


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def keys(t, table):
    """A value along a list of (time, value) keys, eased between each two."""
    if t <= table[0][0]:
        return table[0][1]
    for (t0, v0), (t1, v1) in zip(table, table[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0))
    return table[-1][1]


def align(start, target, rotation):
    return Matrix.Translation(target) @ rotation @ Matrix.Translation(-start)


def pin(a, b, start, end):
    return align(a, start, (b - a).rotation_difference(end - start).to_matrix().to_4x4())


def leg(out, s, side, goal):
    """Two rigid links. The sole stays flat while the hip rolls above it."""
    hip, knee, ankle = [mirror(v, s) for v in (HIP, KNEE, ANKLE)]
    root = out['pelvis'] @ hip
    d = goal - root
    u, v = (hip - knee).length, (ankle - knee).length
    assert d.length <= u + v + 0.0001, (side, d.length, u + v)
    along = (u * u - v * v + d.length_squared) / (2 * d.length)
    forward = V(0.18 * s, 0, 1)
    axis = d.normalized()
    pole = (forward - forward.dot(axis) * axis).normalized()
    bend = root + axis * along + pole * math.sqrt(max(0, u * u - along * along))
    out['thigh_' + side] = pin(hip, knee, root, bend)
    out['shin_' + side] = pin(knee, ankle, bend, goal)
    out['foot_' + side] = Matrix.Translation(goal - ankle)


def body(shift, hips, chest, head, gape, arms, feet, rag=0, mound=0, club=None):
    """Solve the limbs in world axes at the moving shoulders and hip joints."""
    out = {'pelvis': align(HIPS, HIPS + shift, hips)}

    def joint(part, parent, rotation):
        point = PIVOT[part]
        out[part] = align(point, out[parent] @ point, rotation)

    joint('chest', 'pelvis', chest)
    joint('head', 'chest', head)
    joint('jaw', 'head', head @ turn(gape))
    joint('rags', 'pelvis', hips @ turn(rag))
    for part in ('shard', 'shard_2', 'splinter', 'splinter_2'):
        out[part] = out['chest']
    for s, side in SIDES:
        upper, fore, hand = arms[s]
        joint('upper_' + side, 'chest', upper)
        joint('fore_' + side, 'upper_' + side, fore)
        joint('hand_' + side, 'fore_' + side, hand)
        leg(out, s, side, mirror(ANKLE, s) + feet[s])
    joint('slab', 'hand_r', club if club is not None else turn(-0.76, z=-0.56))
    out['mound'] = Matrix.Translation(V(0, -0.15 * max(0, 1 - mound), 0)) @ Matrix.Scale(mound, 4)
    return out


def ready(s, a=0):
    wave = math.sin(a + 0.5 * s)
    return (
        turn(0.10 * s + 0.068 * wave),
        turn(0.21 * s - 0.08 * wave),
        turn(0.29 * s - 0.12 * wave, -0.11 * s, -0.22 * s),
    )


def planted():
    return {s: V(0, 0, -0.052 * s) for s, _ in SIDES}


def idle_pose(t):
    a = t * math.tau
    wave = math.sin(a)
    return body(
        V(0.021 * wave, -0.013 * (1 - math.cos(a)), 0.01 * wave),
        turn(y=-0.07 * wave),
        turn(0.06 + 0.059 * wave, 0.075 * wave, 0.05 * wave),
        turn(-0.33 - 0.065 * wave, 0.224 * math.sin(a), 0.105 * math.sin(2 * a)),
        0.11 + 0.176 * max(0, math.sin(3 * a)),
        {s: ready(s, a) for s, _ in SIDES},
        planted(),
        0.072 * wave,
    )


def walk_pose(t):
    # Nine frames in contact, nine to drag forward, at the same clock as
    # WALK_CYCLE_M. The stance includes both endpoints for linear playback.
    feet, arms = {}, {}
    a = t * math.tau
    wave = math.sin(a)
    for s, _ in SIDES:
        f = (2 * t + (s > 0)) % 2
        step = 0.85 / 1.08
        u = max(0, f - 1)
        reach = 0.5 - f if f <= 1 else smooth(u) - 0.5
        feet[s] = V(
            0.043 * s * math.sin(math.pi * u), 0.123 * math.sin(math.pi * u) ** 1.5, step * reach
        )
        swing = s * math.cos(a - 0.28)
        arms[s] = (
            turn(-0.16 - 0.37 * swing, 0.11 * s * swing, 0.095 * s),
            turn(0.06 - 0.37 * swing, -0.14 * s, 0.12 * s),
            turn(0.14 - 0.31 * swing, -0.18 * s, -0.28 * s),
        )
    return body(
        V(-0.037 * wave, -0.098 + 0.077 * wave * wave, -0.022),
        turn(y=0.15 * math.cos(a)),
        turn(0.13 + 0.09 * math.sin(2 * a), -0.21 * math.cos(a), 0.13 * wave),
        turn(-0.306 - 0.077 * math.sin(2 * a + 0.55), -0.13 * wave, 0.104 * wave),
        0.21 + 0.109 * math.sin(2 * a),
        arms,
        feet,
        0.15 + 0.17 * math.sin(2 * a - 0.9),
        club=turn(-0.73 - 0.11 * wave, z=-0.59 - 0.12 * math.cos(a)),
    )


def stroke(t, values, end=6.5):
    """Pose values at rest, apex, impact, follow-through and recovery."""
    if t <= 4:
        return values[0] + (values[1] - values[0]) * t / 4
    if t < end:
        return values[1] + (values[2] - values[1]) * (t - 4) / (end - 4)
    return keys(t, list(zip((end, 8, 13), values[2:])))


def strike_pose(t):
    """Lift over the skull on frame four. The hands swing through contact at 6.5."""
    f = t * 13
    lift = stroke(f, (0, 1, 0, 0, 0))
    drive = stroke(f, (0, 0, 1, 0.84, 0))
    drag = stroke(f, (0, 0, 0, 1, 0))
    arms = {}
    for s, _ in SIDES:
        wave = math.sin(0.5 * s)
        upper = stroke(
            f, (0.10 * s + 0.068 * wave, -2.35, -0.615, -0.51, 0.10 * s + 0.068 * wave), end=7
        )
        fore = stroke(
            f, (0.21 * s - 0.08 * wave, -1.985, -0.176, 0.12, 0.21 * s - 0.08 * wave), end=7
        )
        hand = stroke(
            f, (0.29 * s - 0.12 * wave, -2.04, -0.165, 0.44, 0.29 * s - 0.12 * wave), end=7
        )
        arms[s] = (
            turn(upper, s * (0.14 * lift - 0.43 * drive), s * 0.07 * lift),
            turn(fore, -s * 0.46 * drive, s * 0.058 * lift),
            turn(hand, -s * (0.11 + 0.28 * drive), -s * 0.22),
        )
    club = turn(-0.76 + 0.35 * drive, z=-0.56 + 0.02 * lift - 1.51 * drive - 0.16 * drag)
    return body(
        V(0.04 * lift - 0.022 * drive, -0.123 * drive - 0.026 * drag, -0.06 * lift + 0.087 * drive),
        turn(y=0.14 * lift - 0.085 * drive),
        turn(
            0.06 - 0.57 * lift + 0.31 * drive + 0.05 * drag,
            0.23 * lift - 0.16 * drive,
            -0.07 * drive,
        ),
        turn(-0.33 - 0.13 * lift + 0.21 * drive, 0.14 * lift, 0.08 * drive),
        0.11 + 0.23 * lift + 0.06 * drive,
        arms,
        planted(),
        0.16 * lift - 0.11 * drive,
        club=club,
    )


def climb_pose(t):
    # The left hand finds the lip of the grave. It bears the weight while
    # the other arm comes through, then both open into the standing pose.
    f = t * 12

    def rise(*values):
        return keys(f, list(zip((0, 2, 4, 6, 8, 10, 12), values)))

    depth = rise(-1.54, -1.29, -0.924, -0.648, -0.29, -0.029, 0)
    pull = rise(0, 0, 0.1, 0.76, 1, 0.41, 0)
    # Lift for four frames. The wrists follow through past the contact,
    # halfway between frames six and seven.
    arms = {}
    for s, _ in SIDES:
        wave = math.sin(0.5 * s)
        u = 0.10 * s + 0.068 * wave
        v = 0.21 * s - 0.08 * wave
        w = 0.29 * s - 0.12 * wave
        if s < 0:
            up = rise(-2.44, -2.52, -2.08, -1.12, -0.194, 0.08, u)
            fore = rise(-1.86, -1.83, -1.33, -0.33, -0.148, 0.14, v)
            hand = rise(-1.87, -1.89, -1.21, 0.04, 0.45, 0.34, w)
        else:
            up = rise(0.14, -0.27, -1.36, -1.48, -0.77, -0.27, u)
            fore = rise(0.01, -0.44, -1.01, -0.82, -0.15, 0.06, v)
            hand = rise(0.1, -0.41, -0.94, -0.66, -0.13, 0.24, w)
        arms[s] = (turn(up, 0, 0.12 * s * pull), turn(fore), turn(hand, -0.11 * s, -0.22 * s))
    feet = planted()
    for s in feet:
        feet[s].y += depth
    return body(
        V(0.047 * pull, depth, 0),
        turn(y=-0.16 * pull),
        turn(0.06 + rise(-0.24, -0.19, -0.17, 0.06, 0.36, 0.12, 0), 0.24 * pull, 0.17 * pull),
        turn(rise(-0.58, -0.59, -0.57, -0.46, -0.08, -0.24, -0.33), -0.21 * pull, 0.08 * pull),
        0.11 + 0.27 * pull,
        arms,
        feet,
        0.1 * pull,
        rise(0.34, 1.12, 1.09, 1, 0.82, 0.46, 0),
    )


def crumble_frames(count, sculptures):
    """Carry the standing pose into a ballistic fall, then sink through the floor.
    Settle each piece on the lowest point of its rotated hull, on both rungs.
    """
    import numpy as np

    rng = random.Random(SEED)
    start = idle_pose(0)
    throws = {}
    for part in PARTS:
        if part == 'mound':
            continue
        points = np.array(
            [
                p[:]
                for mesh in sculptures
                for owner, _, _, _, corners in mesh
                if owner == part
                for p, _ in corners
            ]
        )
        assert len(points), part
        pos = np.array(start[part])
        world = points @ pos[:3, :3].T + pos[:3, 3]
        center = Vector(world.mean(axis=0))
        side = 1 if center.x > 0 else -1
        glass = part.startswith(('splinter', 'shard'))
        v = V(
            side * rng.uniform(0.18, 0.62),
            1.32 if glass else rng.uniform(0.26, 0.86),
            rng.uniform(-0.72, 0.59),
        )
        if part == 'head':
            v = V(-0.48, 0.51, 0.51)
        if part == 'slab':
            v = V(0.31, 0.52, -0.65)
        axis = V(rng.uniform(-1, 1), 0.18, rng.uniform(-1, 1)).normalized()
        spin = rng.uniform(1.05, 2.52)
        if part in ('head', 'chest', 'pelvis'):
            axis = V(1, 0.2, -0.25).normalized()
            spin = 1.36 if part == 'chest' else -0.59
        throws[part] = center, v, axis, spin, world - np.array(center)
    frames = []
    for f in range(count):
        t = f / FPS
        sink = smooth((f - (count - 10)) / 9)
        frame = start.copy()
        for part, (center, v, axis, spin, points) in throws.items():
            land = (v.y + math.sqrt(v.y * v.y + 16 * center.y)) / 8
            k = min(t, land)
            rot = Matrix.Rotation(spin * smooth(k / land), 4, axis)
            heights = points @ np.array(rot)[1, :3]
            at = center + k * v
            floor = -float(heights.min())
            hop = max(0, t - land)
            at.y = max(floor, at.y - 4 * k * k) + max(0, 0.52 * hop - 4 * hop * hop)
            at.y -= sink * (floor + float(heights.max()) + 0.05)
            frame[part] = align(center, at, rot) @ start[part]
        frames.append(frame)
    return frames


CLIPS = [
    ('climb', 13, lambda i, n: climb_pose(i / (n - 1))),
    ('idle', 24, lambda i, n: idle_pose(i / n)),
    ('walk', 18, lambda i, n: walk_pose(i / n)),
    ('strike', 14, lambda i, n: strike_pose(i / (n - 1))),
]
CRUMBLE = 32


def bake(sculptures):
    frames = []
    clips = {}
    for name, count, pose in CLIPS:
        clips[name] = [len(frames), count]
        frames += [pose(i, count) for i in range(count)]
    clips['crumble'] = [len(frames), CRUMBLE]
    frames += crumble_frames(CRUMBLE, sculptures)
    data = bytearray()
    for matrices in frames:
        for part in PARTS:
            m = matrices[part]
            for row in range(3):
                for col in range(4):
                    q = max(-32767, min(32767, round(m[row][col] * SCALE_STEP)))
                    data += struct.pack('<h', q)
    return {
        'fps': FPS,
        'step': SCALE_STEP,
        'parts': PARTS,
        'clips': clips,
        'frames': len(frames),
        'matrices': base64.b64encode(bytes(data)).decode('ascii'),
    }


# ------------------------------------------------------------- the export


def to_blender(p):
    return (p.x, -p.z, p.y)


def paint_material(image):
    mat = bpy.data.materials.new('siltwight')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    bsdf = nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.8
    mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    mat.use_backface_culling = False
    return mat


def make_object(name, mat, sculpture, anim=None):
    verts, faces, uvs, info = [], [], [], []
    indices = {}
    for part, light, variant, flat, corners in sculpture:
        owner = PARTS.index(part)
        face = []
        for point, texcoord in corners:
            key = (owner, light, variant, tuple(point), len(faces) if flat else None)
            if key not in indices:
                indices[key] = len(verts)
                verts.append(to_blender(point))
                info.append((float(owner), float(light), float(variant)))
            face.append(indices[key])
            uvs.append(texcoord)
        faces.append(face)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    assert not mesh.validate(verbose=True)
    for poly in mesh.polygons:
        poly.use_smooth = True
    layer = mesh.uv_layers.new(name='UVMap')
    for i, st in enumerate(uvs):
        layer.data[i].uv = st
    attr = mesh.attributes.new('_wight', 'FLOAT_VECTOR', 'POINT')
    for i, item in enumerate(info):
        attr.data[i].vector = item

    mesh.materials.append(mat)

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if anim:
        obj['siltwight'] = json.dumps(anim)
    return obj, len(faces)


def main():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    if not argv:
        raise SystemExit('usage: -- <out.glb> [--blend <file>]')
    out = argv[0]
    blend = argv[argv.index('--blend') + 1] if '--blend' in argv else None
    bpy.ops.wm.read_factory_settings(use_empty=True)
    meshes = [Sculpture(low).build() for low in (False, True)]
    anim = bake(meshes)
    mat = paint_material(paint_texture())
    for name, low in (('Siltwight', False), ('SiltwightLow', True)):
        sculpture = meshes[int(low)]
        _, count = make_object(name, mat, sculpture, None if low else anim)
        assert count <= (600 if low else 1600), count
        mourner = sum(t[2] for t in sculpture)
        mound = sum(t[0] == 'mound' for t in sculpture)
        print(
            f'{name}: {count} triangles ({mourner} only a Mourner shows, {mound} the mound), '
            f'{anim["frames"]} frames, {len(PARTS)} parts'
        )
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    if blend:
        os.makedirs(os.path.dirname(os.path.abspath(blend)), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend))
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(out),
        export_format='GLB',
        export_extras=True,
        export_attributes=True,
        export_normals=True,
        export_yup=True,
        export_animations=False,
        export_image_format='JPEG',
        export_image_quality=90,
    )
    print(f'wrote {out}: {os.path.getsize(out)} bytes')


if __name__ == '__main__':
    main()
