"""Sample the project's stock FBX performances in isolated Blender scenes."""

import bpy

FILES = {
    "Walk": "magic/Standing Walk Forward",
    "Run": "magic/Standing Run Forward",
    "RunUpper": "sword and shield run",
    "Death": "magic/Standing React Death Forward",
}


def performances(directory):
    clips = {}
    for clip, stem in FILES.items():
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        scene.render.fps = 30
        bpy.ops.import_scene.fbx(filepath=str(directory / (stem + ".fbx")))
        actor = next(o for o in scene.objects if o.type == "ARMATURE")
        first, last = map(int, actor.animation_data.action.frame_range)
        bones = {b.name.split(":")[-1]: b for b in actor.pose.bones}
        inverse = {
            key: (actor.matrix_world @ b.bone.matrix_local).to_quaternion().inverted()
            for key, b in bones.items()
        }
        frames = []
        for frame in range(first, last + 1):
            scene.frame_set(frame)
            points = {key: actor.matrix_world @ b.head for key, b in bones.items()}
            rotation = {
                key: (actor.matrix_world @ b.matrix).to_quaternion() @ inverse[key]
                for key, b in bones.items()
            }
            frames.append((points, rotation))
        clips[clip] = frames
    return clips


def sample(frames, t):
    t = max(0, min(t, len(frames) - 1))
    i = min(int(t), len(frames) - 2)
    p, q = frames[i]
    end, rot = frames[i + 1]
    return (
        {key: value.lerp(end[key], t - i) for key, value in p.items()},
        {key: value.slerp(rot[key], t - i) for key, value in q.items()},
    )
