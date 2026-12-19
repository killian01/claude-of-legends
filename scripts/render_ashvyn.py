"""Render the Blender action reel or just the bow shot with -- --shot."""

import sys

import bpy
from mathutils import Vector

sc = bpy.context.scene
shot = "--shot" in sys.argv
sc.render.image_settings.media_type = "VIDEO"
sc.render.image_settings.file_format = "FFMPEG"
sc.render.ffmpeg.format = "MPEG4"
sc.render.ffmpeg.codec = "H264"
sc.render.ffmpeg.constant_rate_factor = "HIGH"
sc.render.resolution_percentage = 100
sc.render.fps = 24
sc.render.use_persistent_data = True
sc.render.filepath = "//Nightbow.mp4" if shot else "//Ashvyn-actions.mp4"
sc.cycles.samples = 6
if "--optix" in sys.argv:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use = device.type == "OPTIX"
    sc.cycles.device = "GPU"
    sc.cycles.denoiser = "OPTIX"

focus = "--movement" in sys.argv
if focus:
    sc.render.filepath = "//Ashvyn-movement.mp4"
    schedule = {"Walk": (1, 3), "Run": (97, 4), "Death": (177, 1)}
    for obj in [*sc.objects, sc.objects["Nightbow | limbs"].data.shape_keys]:
        data = obj.animation_data
        if not data:
            continue
        for track in data.nla_tracks:
            track.mute = track.name not in schedule
            if track.mute:
                continue
            start, repeats = schedule[track.name]
            strip = track.strips[0]
            strip.frame_start_ui = start
            strip.repeat = repeats if repeats == 1 else repeats - 0.01
    sc.frame_end = 235
if shot:
    sc.frame_end = 33
else:
    # A shadow and moving seams give the in-place cycles a ground reference.
    bpy.ops.mesh.primitive_plane_add(size=180, location=(0, 0, -0.002))
    ground = bpy.context.object
    ground.name = "Stage"
    mat = bpy.data.materials.new("Slate")
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = (0.019, 0.026, 0.052, 1)
    bs.inputs["Roughness"].default_value = 0.94
    ground.data.materials.append(mat)
    if focus:
        seam = mat.copy()
        seam.node_tree.nodes.get("Principled BSDF").inputs[
            "Base Color"
        ].default_value = (0.009, 0.014, 0.031, 1)
        for i in range(-19, 10):
            bpy.ops.mesh.primitive_plane_add(size=1, location=(0, i, 0.0005))
            strip = bpy.context.object
            strip.scale = (100, 0.009, 1)
            strip.parent = ground
            strip.data.materials.append(seam)
        for f in range(1, 178):
            ground.location.y = (min(f - 1, 96) * 1.42 + max(f - 97, 0) * 3.7) / 24
            ground.keyframe_insert("location", frame=f)

    # Lift the camera for the sky shot and keep the grounded cape in view.
    cam = sc.camera
    views = [
        (1, (3.55, -6, 2.18), (0.21, 0, 1.27), 3.12),
        (33, (3.55, -6, 2.18), (0.21, 0, 1.27), 3.12),
        (34, (3.9, -6, 2.1), (0, 0, 1.18), 3.05),
        (82, (3.9, -6, 2.1), (0, 0, 1.18), 3.05),
        (83, (-5, -4, 1.82), (0, 0, 1.13), 3.08),
        (136, (-5, -4, 1.82), (0, 0, 1.13), 3.08),
        (137, (2, -6, 2.2), (0, 0, 1.14), 3.05),
        (149, (2, -6, 2.2), (0, 0, 1.14), 3.05),
        (150, (3, -6, 5), (0.26, 0, 1.24), 3.24),
        (172, (3, -6, 5), (0.26, 0, 1.24), 3.24),
        (173, (3.55, -6, 2.18), (0.21, 0, 1.27), 3.12),
        (216, (3.55, -6, 2.18), (0.21, 0, 1.27), 3.12),
        (217, (2, -6, 2.18), (0.14, 0, 1.39), 3.55),
        (257, (2, -6, 2.18), (0.14, 0, 1.39), 3.55),
        (258, (-5, -3, 3.4), (0, -0.28, 1.10), 3.49),
        (274, (-5, -3.4, 3.13), (0, -0.74, 0.92), 3.6),
        (295, (-4.9, -4.1, 3), (0.18, -1.37, 0.46), 3.8),
        (316, (-4.9, -4.1, 3), (0.18, -1.37, 0.46), 3.8),
    ]
    if focus:
        views = [
            (1, (-6, -1.7, 2.1), (0, -0.08, 1.11), 3.12),
            (64, (-6, -1.7, 2.1), (0, -0.08, 1.11), 3.12),
            (65, (-3, -6, 2.72), (0, 0, 1.1), 3.1),
            (96, (-3, -6, 2.72), (0, 0, 1.1), 3.1),
            (97, (-6, -1.7, 2.1), (0, -0.08, 1.07), 3.17),
            (136, (-6, -1.7, 2.1), (0, -0.08, 1.07), 3.17),
            (137, (3, -6, 2.76), (0, 0, 1.09), 3.13),
            (176, (3, -6, 2.76), (0, 0, 1.09), 3.13),
            *((f - 81, pos, target, scale) for f, pos, target, scale in views[-4:]),
        ]
    for frame, pos, target, scale in views:
        cam.location = pos
        cam.rotation_euler = (
            (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        )
        cam.keyframe_insert("location", frame=frame)
        cam.keyframe_insert("rotation_euler", frame=frame)
        cam.data.ortho_scale = scale
        cam.data.keyframe_insert("ortho_scale", frame=frame)
bpy.ops.render.render(animation=True)
