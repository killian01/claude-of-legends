"""Ysmer's staff in her fist, inside the body's own file.

The body ships with what it holds: the node `Staff` rides `R_Hand`, and the game takes
that same node as the manifest's prop (`node`), so a viewer that opens the file and a
match show one and the same thing. The staff is built by `build_armory.py`."""

import os

import bpy
from mathutils import Matrix, Vector

import own_body as ob
from dain_motion import roll, yaw

FOLDER = os.path.join(ob.ROOT, "public", "models", "champions")
SIZE, HEIGHT = 3.971, 3.9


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
    # The mount of the manifest, in the space of the palm as the clips key it.
    palm = (roll(-90) @ yaw(90)).inverted().to_matrix().to_4x4()
    turn = yaw(-2.0 * 57.29578).to_matrix().to_4x4()
    grip = Matrix.Translation(Vector((0, -0.234 / HEIGHT, 0)))
    place = palm @ grip @ turn @ Matrix.Scale(SIZE / span / HEIGHT, 4)
    staff.name = staff.data.name = "Staff"
    staff.parent, staff.parent_type, staff.parent_bone = rig, "BONE", "R_Hand"
    rig.animation_data.action = None
    for b in rig.pose.bones:
        b.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    head = rig.data.bones["R_Hand"].head_local
    staff.matrix_world = Matrix.Translation(head) @ place
    bpy.context.view_layer.update()
    return staff
