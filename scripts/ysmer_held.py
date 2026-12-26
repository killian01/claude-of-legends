"""Ysmer's staff in her fist and the lantern on its crook, inside the body's own file.

The body ships with what it holds: the node `Staff` rides `R_Hand`, the node `Lantern`
rides the bone `Lamp` at the crook's hook, and the game takes those same nodes as the
manifest's props (`node`), so a viewer that opens the file and a match show one and the
same thing. The staff is built by `build_armory.py`. The lantern hangs: `swing` gives it
its own motion in every clip, a damped pendulum under the hook the staff carries about."""

import os
from math import cos, pi, radians, sin

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector

import own_body as ob
from dain_motion import roll, yaw

FOLDER = os.path.join(ob.ROOT, "public", "models", "champions")
SIZE, HEIGHT = 3.971, 3.9
# The top of the chain's first link, in the staff's own space.
HOOK = Vector((0, -0.5, 1.255))
GRIP = Vector((0, -0.234 / HEIGHT, 0))
TURN = yaw(-2.0 * 57.29578)
# The palm as the clips key it, with the staff upright.
PALM = roll(-90) @ yaw(90)
# The hook from the wrist when the staff stands upright.
REACH = GRIP + TURN @ HOOK / HEIGHT


def hangs(p):
    """Whether a point of the staff's file belongs to the chain or the lantern."""
    return (p[0] ** 2 + (p[1] - HOOK.y) ** 2) ** 0.5 < 0.3 and p[2] < HOOK.z + 0.05


def bone(rig):
    """In edit mode: the bone the lantern hangs by."""
    b = rig.data.edit_bones.new("Lamp")
    hand = rig.data.edit_bones["R_Hand"]
    b.head = hand.head + PALM.inverted() @ REACH
    b.tail = b.head + Vector((0, 0, -0.1))
    b.parent = hand


def pieces(mesh):
    """Vertex sets joined by an edge or a shared place."""
    link = list(range(len(mesh.vertices)))

    def find(i):
        while link[i] != i:
            link[i] = link[link[i]]
            i = link[i]
        return i

    where = {}
    for v in mesh.vertices:
        link[find(v.index)] = find(where.setdefault(tuple(round(c, 5) for c in v.co), v.index))
    for e in mesh.edges:
        link[find(e.vertices[0])] = find(e.vertices[1])
    sets = {}
    for v in mesh.vertices:
        sets.setdefault(find(v.index), set()).add(v.index)
    return sets.values()


def keep(ob_, ids):
    bm = bmesh.new()
    bm.from_mesh(ob_.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in ids], context="VERTS")
    bm.to_mesh(ob_.data)
    bm.free()


def hang(rig):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(FOLDER, "ysmer_lantern.glb"))
    new = set(bpy.data.objects) - before
    staff = next(o for o in new if o.type == "MESH")
    staff.data.transform(staff.matrix_world)
    staff.parent = None
    for o in new - {staff}:
        bpy.data.objects.remove(o, do_unlink=True)
    co = [v.co for v in staff.data.vertices]
    span = max(max(c[i] for c in co) - min(c[i] for c in co) for i in range(3))
    scale = Matrix.Scale(SIZE / span / HEIGHT, 4)
    lamp = {i for ids in pieces(staff.data) if all(hangs(co[i]) for i in ids) for i in ids}
    lantern = staff.copy()
    lantern.data = staff.data.copy()
    bpy.context.collection.objects.link(lantern)
    keep(staff, set(range(len(co))) - lamp)
    keep(lantern, lamp)
    lantern.data.transform(Matrix.Translation(-HOOK))
    # The mount of the manifest, in the space of the palm as the clips key it.
    turn = TURN.to_matrix().to_4x4()
    rig.animation_data.action = None
    for b in rig.pose.bones:
        b.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    for held, name, on, place in (
        (staff, "Staff", "R_Hand", PALM.inverted().to_matrix().to_4x4() @ Matrix.Translation(GRIP)),
        (lantern, "Lantern", "Lamp", Matrix.Identity(4)),
    ):
        held.name = held.data.name = name
        held.parent, held.parent_type, held.parent_bone = rig, "BONE", on
        bpy.context.view_layer.update()
        head = rig.data.bones[on].head_local
        held.matrix_world = Matrix.Translation(head) @ place @ turn @ scale
        bpy.context.view_layer.update()
    return [staff, lantern]


# A heavy lamp on a short chain: how fast it swings (a second), how soon it stills, and
# the most it leans.
PACE, DAMP, MOST = 8.5, 0.32, 17
LENGTH = 0.21


def tilt(a, b):
    """Leaning `a` radians to her left and `b` ahead."""
    axis = Vector((0, 0, -1)).cross(Vector((a, -b, 0)))
    return Quaternion(axis, axis.length) if axis.length > 1e-9 else Quaternion()


def swing(hooks, name, rate=24):
    """The lantern's lean on each frame, from where the hook goes."""
    n = len(hooks) - 1
    if name == "Idle":
        return [
            (radians(2.2) * sin(2 * pi * f / n), radians(3.4) * (sin(4 * pi * f / n - 0.6) + sin(0.6)))
            for f in range(n + 1)
        ]
    loop = name == "Walk"

    def at(f):
        i = int(f // 1)
        a, b = (hooks[(i + k) % n if loop else min(n, max(0, i + k))] for k in (0, 1))
        return a.lerp(b, f - i)

    x, v, out = Vector((0, 0)), Vector((0, 0)), []
    sub = 12
    dt = 1 / rate / sub
    for lap in range(6 if loop else 1):
        out = []
        for f in range(n + 1):
            out.append(x.copy())
            for s in range(sub):
                t = f + s / sub
                pull = (at(t + 0.75) - 2 * at(t) + at(t - 0.75)) * (rate / 0.75) ** 2
                push = Vector((-pull.x, pull.y)) / LENGTH * (0.8 if loop else 0.5)
                v += (push - PACE**2 * x - 2 * DAMP * PACE * v) * dt
                x += v * dt
    most = radians(MOST)
    result = []
    for f, p in enumerate(out):
        k = most / (most + p.length) * (1 + 0.35 * min(1, p.length / most))
        if not loop:
            left = min(1, (n - f) / 5)
            k *= left * left * (3 - 2 * left)
        result.append((p.x * k, p.y * k))
    if loop:
        result[-1] = result[0]
    return result
