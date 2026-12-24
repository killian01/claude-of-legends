"""Bake the Turnlamp on the e3700247 body or its original raw biped."""

import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import own_body as ob
from ysmer_motion import KEYS, sample


def ramp(x, a, b):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def fit(body):
    # The long cuffs carry the forearm. The old elbow and wrist blends
    # overlapped in the middle of the cuff. Keep each fold local.
    groups = body.vertex_groups
    for v in body.data.vertices:
        x, y, z = v.co
        d = abs(x)
        side = "L_" if x > 0 else "R_"
        old = {groups[g.group].name: g.weight for g in v.groups}
        if (
            z > 0.55
            and 0.105 < d < 0.36
            and any(n.startswith((side + "Upperarm", side + "Forearm", side + "Hand")) for n in old)
        ):
            mix = ramp(d, 0.105, 0.134)
            elbow = ramp(d, 0.19, 0.227)
            hand = ramp(d, 0.32, 0.355)
            first, second = "Upperarm", "Forearm"
            upper, lower = ramp(d, 0.14, 0.205), ramp(d, 0.243, 0.31)
            end = "Hand"
        elif z < 0.49 and any(
            n.startswith((side + "Thigh", side + "Calf", side + "Foot", side + "Toe")) for n in old
        ):
            mix = ramp(z, 0.49, 0.45) * ramp(d, 0, 0.012)
            elbow = ramp(z, 0.303, 0.26)
            hand = ramp(
                z, 0.078 + 0.05 * ramp(y, -0.06, -0.10), 0.047 + 0.05 * ramp(y, -0.06, -0.10)
            )
            first, second = "Thigh", "Calf"
            upper, lower = ramp(z, 0.48, 0.34), ramp(z, 0.24, 0.13)
            end = "Foot"
        else:
            continue
        result = {n: w * (1 - mix) for n, w in old.items()}
        for link, share, t in [(first, 1 - elbow, upper), (second, elbow - hand, lower)]:
            for i, weight in [(1, 1 - t), (2, t)]:
                n = side + link + f"Twist{i:02}"
                result[n] = result.get(n, 0) + mix * weight * share
        result[side + end] = result.get(side + end, 0) + mix * hand
        for n in old:
            groups[n].remove([v.index])
        keep = sorted(result.items(), key=lambda p: -p[1])[:4]
        total = sum(w for _, w in keep)
        for n, w in keep:
            if w > 0:
                groups[n].add([v.index], w / total, "REPLACE")


def center(rig):
    # In bind, the elbows were on the front seam (Y -35 and -32 mm).
    # Fit the axes down the paired sleeves and inside the boots.
    bones = rig.data.edit_bones
    for side, sign in [("L_", 1), ("R_", -1)]:
        joints = {
            "Upperarm": (0.100, 0.0, 0.790),
            "Forearm": (0.210, -0.004, 0.766),
            "Hand": (0.34, -0.014, 0.768),
            "Thigh": (0.062, -0.014, 0.546),
            "Calf": (0.074, -0.021, 0.282),
            "Foot": (0.074, 0.01, 0.033),
            "ToeBase": (0.074, -0.058, 0.015),
        }
        for n, (x, y, z) in joints.items():
            b = bones[side + n]
            b.translate(Vector((x * sign, y, z)) - b.head)
        for a, b in [
            ("Upperarm", "Forearm"),
            ("Forearm", "Hand"),
            ("Thigh", "Calf"),
            ("Calf", "Foot"),
        ]:
            for i in [1, 2]:
                pivot = bones[side + a].head.lerp(bones[side + b].head, 0.5 * (i - 1))
                twist = bones[side + a + f"Twist{i:02}"]
                twist.translate(pivot - twist.head)


def prepare(rig, body):
    if "R_Hand_Finger1" in rig.data.bones:
        ob.fail("Start with e3700247, before the staff hand was closed")
    if len(body.data.polygons) > 30000:
        ob.decimate(body, 26000)
        ob.face_minus_y(rig, body)
        ob.material(body, "Ysmer", 1024)
    rig.animation_data_clear()
    rig.animation_data_create()
    ob.drop_actions_but([])
    for b in rig.pose.bones:
        b.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    center(rig)
    hand = rig.data.edit_bones["R_Hand"]
    hand.tail = hand.head + Vector((-0.1, 0, 0))
    bpy.ops.object.mode_set(mode="OBJECT")
    fit(body)
    staff_hand = ob.fists(
        rig,
        body,
        {"R_Hand": (0, 0, -1)},
        [(0.066, 0.022, 68), (0.091, 0.022, 65), (0.116, 0.018, 52)],
    )
    # The free hand hangs half closed, as a hand at rest does.
    free_hand = ob.fists(
        rig,
        body,
        {"L_Hand": (0, 0, -1)},
        [(0.066, 0.022, 20), (0.091, 0.022, 26), (0.116, 0.018, 20)],
    )
    return {**staff_hand, **free_hand}


def lowest(body):
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return min((body.matrix_world @ v.co).z for v in ev.data.vertices)


def bake(rig, body, fingers, name, end):
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    bones = rig.pose.bones
    previous = {}
    for i in range(end + 1):
        offset, turns = sample(rig, fingers, name, i)
        for bone, q in turns.items():
            if bone in previous and previous[bone].dot(q) < 0:
                q = -q
            previous[bone] = q
            bones[bone].rotation_quaternion = q
            bones[bone].keyframe_insert("rotation_quaternion", frame=i)
        bones["Hip"].location = offset
        if name == "Death":
            # Knees, boots and hem take the floor in turn: whichever is the
            # lowest rests where the boots stood, and a hair above it for the
            # light body, whose hem is cut a little lower.
            bpy.context.view_layer.update()
            low = lowest(body)
            if i == 0:
                stood = low
            up = bones["Hip"].bone.matrix_local.to_quaternion().inverted()
            bones["Hip"].location += up @ Vector((0, 0, stood + 0.0020 * min(1, i / 5) - low))
        bones["Hip"].keyframe_insert("location", frame=i)
    for fc in action.fcurves:
        for key in fc.keyframe_points:
            key.interpolation = "LINEAR"
    rig.animation_data.action = None
    track = rig.animation_data.nla_tracks.new()
    track.strips.new(name, 0, action)
    track.mute = True
    ob.name_clip(rig, action, name)


def main():
    source, out, blend = ob.args()
    rig, body = ob.import_raw(source, "Ysmer")
    fingers = prepare(rig, body)
    for name, keys in KEYS.items():
        bake(rig, body, fingers, name, keys[-1][0])
    bake(rig, body, fingers, "Walk", 20)
    if blend:
        rig.animation_data.action = bpy.data.actions["Idle"]
        bpy.context.scene.frame_set(0)
        bpy.ops.wm.save_as_mainfile(filepath=blend)
        rig.animation_data.action = None
    ob.export(rig, body, out)


if __name__ == "__main__":
    main()
