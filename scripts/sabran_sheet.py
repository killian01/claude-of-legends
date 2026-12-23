"""Orthographic review plates from the actual imported GLBs, using Cycles on CPU."""

from math import radians, cos
import os
from pathlib import Path
import sys
import bpy
import bmesh

sys.path.insert(0, os.path.dirname(__file__))
from check_sabran import load, rest


def sheet(path, output, rows, width=320, samples=4, spacing=0.86, height=1.16, centre=0.52):
    rig, body = load(path)
    scene = bpy.context.scene
    actors = [o for o in scene.objects if o.type == "MESH" and o.visible_get()]
    actions = {t.name: t.strips[0].action for t in rig.animation_data.nla_tracks}
    print("ACTIONS", actions.keys())
    columns = max(len(row) for row in rows)
    for i, row in enumerate(rows):
        for j, (clip, frame, yaw, elev) in enumerate(row):
            rest(rig)
            for item in scene.objects:
                if item.animation_data:
                    for track in item.animation_data.nla_tracks:
                        track.mute = True
                        if track.name == clip:
                            item.animation_data.action = track.strips[0].action
            scene.frame_set(int(frame), subframe=frame - int(frame))
            dg = bpy.context.evaluated_depsgraph_get()
            for obj in actors:
                ev = obj.evaluated_get(dg)
                mesh = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
                mesh.transform(ev.matrix_world)
                if clip == "Cast_E":
                    bm = bmesh.new()
                    bm.from_mesh(mesh)
                    bmesh.ops.bisect_plane(
                        bm,
                        geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                        plane_co=(0, 0, -0.0001),
                        plane_no=(0, 0, 1),
                        clear_inner=True,
                    )
                    bm.to_mesh(mesh)
                    bm.free()
                out = bpy.data.objects.new("Sample", mesh)
                scene.collection.objects.link(out)
                out.rotation_mode = "ZXY"
                out.rotation_euler = (radians(elev), 0, radians(yaw))
                out.location = (
                    (j - (columns - 1) * 0.5) * spacing,
                    0,
                    ((len(rows) - 1) * 0.5 - i) * height - centre * cos(radians(elev)),
                )
    for obj in actors:
        obj.hide_render = True
    world = bpy.data.worlds.new("Paper")
    world.color = (0.47, 0.50, 0.56)
    scene.world = world
    for angle, power, color in [
        ((36, -29, -27), 3.7, (1, 0.9, 0.81)),
        ((-52, 14, 131), 3, (0.72, 0.87, 1)),
        ((75, 46, 15), 1.2, (0.71, 0.85, 1)),
    ]:
        lamp = bpy.data.lights.new("Softbox", "SUN")
        lamp.energy = power
        lamp.angle = 0.5
        lamp.color = color
        light = bpy.data.objects.new("Light", lamp)
        scene.collection.objects.link(light)
        light.rotation_euler = [radians(a) for a in angle]
    data = bpy.data.cameras.new("Review")
    data.type = "ORTHO"
    data.ortho_scale = max(columns * spacing, len(rows) * height)
    cam = bpy.data.objects.new("Camera", data)
    scene.collection.objects.link(cam)
    cam.location = (0, -6, 0)
    cam.rotation_euler = (radians(90), 0, 0)
    scene.camera = cam
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 2
    scene.render.resolution_x = columns * width
    scene.render.resolution_y = round(len(rows) * height * width / spacing)
    scene.render.filepath = str(output)
    bpy.ops.render.render(write_still=True)


FRAMES = {
    "Idle": [0, 12, 24, 36, 48, 60, 72],
    "Walk": [0, 4, 8, 12, 16, 20, 24],
    "Attack": [0, 4, 7, 8, 11, 15, 22],
    "Knock": [0, 1, 2, 4, 6, 9, 16],
    "Knock_2": [0, 1, 2, 4, 6, 9, 16],
    "Knock_3": [0, 1, 2, 4, 6, 9, 16],
    "Cast_Q": [0, 2, 4, 6, 8, 12, 20],
    "Cast_W": [0, 1, 2, 5, 8, 13, 18],
    "Cast_E": [0, 1, 2, 8, 13, 16, 24],
    "Cast_R": [0, 3, 6, 9, 13.2, 16.2, 41.2],
    "Hit": [0, 1, 2, 3, 5, 7, 10],
    "Death": [0, 5, 10, 15, 20, 26, 32],
}


def plates(folder, stage):
    peer = stage == "sylra"
    source = (
        Path("public/models/champions/sylra.glb").resolve() if peer else folder / (stage + ".glb")
    )
    for n in range(0, 12, 3):
        rows = []
        for clip, frames in list(FRAMES.items())[n : n + 3]:
            if peer:
                clip = "Cast_Q" if clip.startswith("Knock") else clip
                end = dict(
                    Idle=96,
                    Walk=20,
                    Attack=37,
                    Cast_Q=48,
                    Cast_W=48,
                    Cast_E=48,
                    Cast_R=80,
                    Hit=9,
                    Death=72,
                )
                frames = [round(f * end[clip] / frames[-1]) for f in frames]
            heights = [(-22, 5)] if peer or stage == "motion" else [(-22, 5), (90, 4), (-22, 59)]
            for yaw, elev in heights:
                rows.append([(clip, f, yaw, elev) for f in frames])
        sheet(
            source,
            folder / f"{stage}-{n}.png",
            rows,
            width=154 if stage in ("motion", "rod") else 248,
            spacing=1.52,
            height=1.47,
            centre=0.57,
            samples=3,
        )


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    folder = Path(args[0])
    if len(args) == 1:
        sheet(
            folder / "stress.glb",
            folder / "stress.png",
            [[("Stress", i, yaw, 0) for i in range(5)] for yaw in (0, 90)],
            width=242,
        )
    elif args[1] == "views":
        src = folder / "cloth.glb"
        sheet(
            src,
            folder / "views.png",
            [[("Idle", 0, y, 2) for y in (0, 90, 180)]],
            width=620,
            height=1.23,
            spacing=0.87,
            centre=0.54,
            samples=10,
        )
        sheet(
            src,
            folder / "match.png",
            [
                [(n, f, y, 59) for y in range(0, 360, 45)]
                for n, f in [("Idle", 0), ("Walk", 6), ("Attack", 8), ("Cast_W", 2)]
            ],
            width=188,
            height=1.45,
            spacing=1.25,
            centre=0.5,
            samples=5,
        )
        sheet(
            src,
            folder / "rear.png",
            [
                [(n, t, y, 14) for t in ft]
                for n, ft in [("Walk", [0, 4, 8, 12, 16, 20]), ("Death", [0, 7, 12, 19, 24, 32])]
                for y in (90, 180)
            ],
            width=242,
            height=1.42,
            spacing=1.28,
            centre=0.53,
        )
    else:
        plates(folder, args[1])
