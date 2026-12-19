"""Prepare the Tripo multiview source for Blender and inspect it at game scale."""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "art_src/ashvyn"
sys.path.insert(0, str(ROOT / "scripts"))
from ashvyn_capture import performances

captures = performances(ROOT / "art_src/mixamo/extracted")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=str(ART / "ashvyn-tripo.glb"))
body = next(o for o in scene.objects if o.type == "MESH")
body.name = body.data.name = "Ashvyn"
body.data.transform(
    Matrix.Translation((0, 0, 1.125))
    @ Matrix.Scale(2.25, 4)
    @ Matrix.Rotation(-math.pi / 2, 4, "Z")
    @ body.matrix_world
)
body.matrix_world = Matrix.Identity(4)
body.data.update()
body.data.materials[0].name = "Ashvyn | shroud"
for image in bpy.data.images:
    image.name = "Ashvyn_" + image.name.split("_")[0]
    if not image.packed_file:
        image.pack()


def studio():
    scene.world = bpy.data.worlds.new("Dusk")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs[0].default_value = (
        0.045,
        0.054,
        0.102,
        1,
    )
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 8
    scene.cycles.use_denoising = True
    scene.render.resolution_percentage = 100
    scene.render.resolution_x, scene.render.resolution_y = 840, 740
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    group = bpy.data.collections.new("Studio")
    scene.collection.children.link(group)

    def place(data, pos, target):
        obj = bpy.data.objects.new(data.name, data)
        group.objects.link(obj)
        obj.location = pos
        obj.rotation_euler = (
            (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        )
        obj.hide_set(True)
        return obj

    for name, pos, power, col in [
        ("Key", (-3, -4, 5), 520, (1, 0.88, 0.77)),
        ("Fill", (3, -3, 2), 250, (0.64, 0.67, 1)),
        ("Rim", (1, 2, 3), 580, (0.55, 0.35, 1)),
    ]:
        data = bpy.data.lights.new(name, "AREA")
        data.energy, data.color, data.size = power, col, 3
        place(data, pos, (0, 0, 1.25))
    cam = bpy.data.cameras.new("Portrait")
    cam.type, cam.ortho_scale = "ORTHO", 3.12
    scene.camera = place(cam, (3.55, -6, 2.18), (0.21, 0, 1.27))
    bpy.ops.object.select_all(action="DESELECT")
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.shading.color_type = "TEXTURE"
            space.overlay.show_overlays = False
            space.shading.show_cavity = True
            space.region_3d.view_rotation = scene.camera.rotation_euler.to_quaternion()
            space.region_3d.view_location = (0, 0, 1.12)
            space.region_3d.view_distance = 3.5
            space.region_3d.view_perspective = "ORTHO"


from ashvyn_motion import animate, arrow, glow_pass
from ashvyn_rig import archery, skeleton, skin

rig = skeleton()
skin(body, rig)
weapon = archery(ART / "bow-tripo.glb")
shaft = arrow(ART / "arrow-tripo.glb")
# Keep the nock pivot and local +Z flight axis (+Y after glTF conversion).
bpy.ops.object.select_all(action="DESELECT")
for obj in (shaft, *shaft.children):
    obj.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=str(ART / "eclipse-spectral.glb"),
    export_format="GLB",
    use_selection=True,
    export_animations=False,
    export_yup=True,
)
animate(rig, weapon, shaft, captures)
glow_pass(scene)
studio()
bpy.ops.wm.save_as_mainfile(filepath=str(ART / "ashvyn.blend"), compress=True)


# Ship this study as a self-contained animated preview only. The production
# loader supplies its own bow and expects different names and clip timing.
bpy.ops.object.select_all(action="DESELECT")
for obj in scene.objects:
    if obj.type in {"ARMATURE", "MESH"} or obj.name == "Nightbow | grip":
        obj.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=str(ART / "ashvyn-nightbow.glb"),
    export_format="GLB",
    use_selection=True,
    export_animation_mode="NLA_TRACKS",
    export_merge_animation="NLA_TRACK",
    export_anim_slide_to_zero=True,
    export_frame_range=True,
    # Constant scale keys keep the volley hidden outside Cast_Q.
    export_optimize_animation_size=True,
    export_optimize_animation_keep_anim_object=True,
    export_force_sampling=True,
    export_anim_single_armature=True,
    export_materials="EXPORT",
    export_yup=True,
)
