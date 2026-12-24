"""Write Ysmer's body with her staff in the hand, as the game mounts it, to look at.

The shipped body holds nothing: `ysmer_lantern.glb` is hung on the palm by the
manifest, so a viewer that opens the body alone shows an empty fist.

blender -b --factory-startup -P scripts/ysmer_held.py -- <out.glb>"""

import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import own_body as ob
from dain_motion import roll, yaw

FOLDER = os.path.join(ob.ROOT, "public", "models", "champions")


def main():
    out = sys.argv[-1]
    rig, body = ob.import_raw(os.path.join(FOLDER, "ysmer.glb"), "Ysmer")
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(FOLDER, "ysmer_lantern.glb"))
    staff = next(o for o in set(bpy.data.objects) - before if o.type == "MESH")
    staff.data.transform(staff.matrix_world)
    staff.parent, staff.matrix_world = None, Matrix.Identity(4)
    size = max(
        max(v.co[i] for v in staff.data.vertices) - min(v.co[i] for v in staff.data.vertices)
        for i in (0, 1, 2)
    )
    # The mount of the manifest, in the space of the palm as the clips key it.
    palm = (roll(-90) @ yaw(90)).inverted()
    turn = yaw(-2.0 * 57.29578)
    head = rig.data.bones["R_Hand"].head_local
    for v in staff.data.vertices:
        p = turn @ (v.co * 3.971 / size) + Vector((0, -0.234, 0))
        v.co = palm @ (p / 3.9) + head
    group = staff.vertex_groups.new(name="R_Hand")
    group.add(range(len(staff.data.vertices)), 1, "REPLACE")
    staff.parent = rig
    staff.modifiers.new("Armature", "ARMATURE").object = rig
    bpy.ops.object.select_all(action="DESELECT")
    for o in (rig, body, staff):
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format="GLB", use_selection=True, export_animation_mode="ACTIONS"
    )


if __name__ == "__main__":
    main()
