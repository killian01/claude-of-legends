"""Bake the Turnlamp on the e3700247 body or its original raw biped."""

import os
import sys
from math import degrees, radians

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import own_body as ob
import ysmer_coat as coat
import ysmer_held
from dain_motion import yaw
from ysmer_motion import KEYS, sample


# How much brighter the darkest cloth is painted.
LIFT = 0.6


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
    return coat.weigh(body)


def cuffs(body):
    """The wide cuffs were stiff funnels: drawn in about the forearm, so that the wrist is
    seen to come out of them."""
    for v in body.data.vertices:
        d = abs(v.co.x)
        if v.co.z > 0.6 and 0.2 < d < 0.34:
            y, z = v.co.y + 0.010, v.co.z - 0.767
            r = max(1e-6, (y * y + z * z) ** 0.5)
            wide = max(0, r - 0.036)
            k = (0.036 + 0.45 * wide) / r if wide else 1
            k = 1 + (k - 1) * ramp(d, 0.2, 0.25) * ramp(d, 0.345, 0.325)
            v.co.y, v.co.z = y * k - 0.010, z * k + 0.767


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
    bpy.ops.object.mode_set(mode="EDIT")
    coat.bones(rig)
    ysmer_held.bone(rig)
    bpy.ops.object.mode_set(mode="OBJECT")
    coat.tuck(body)
    coat.press(body)
    cuffs(body)
    cloth = fit(body)
    accent(body, cloth)
    coat.line(body)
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
        [(0.066, 0.022, 34), (0.091, 0.022, 38), (0.116, 0.018, 28)],
    )
    return {**staff_hand, **free_hand}


def accent(body, cloth):
    """Pale leather on the gloves and cuffs and a worn edge on the hood, so that what she
    does with her hands reads against the coat, and no pale smear on the coat."""
    image = next(
        n.image
        for n in body.data.materials[0].node_tree.nodes
        if n.type == "TEX_IMAGE" and any(k.to_socket.name == "Base Color" for k in n.outputs[0].links)
    )
    w, h = image.size
    px = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    masks = {k: np.zeros((h, w), dtype=np.float32) for k in ("hand", "hood", "coat")}
    uv = body.data.uv_layers.active.data
    co = [v.co for v in body.data.vertices]

    def share(v):
        d = abs(v.x)
        return {
            "hand": ramp(d, 0.255, 0.285) if v.z > 0.6 else 0,
            "hood": ramp(v.y, -0.072, -0.092) if v.z > 0.83 and d < 0.09 else 0,
        }

    for p in body.data.polygons:
        t = np.array([uv[i].uv[:] for i in p.loop_indices]) * (w, h)
        shares = [share(co[i]) for i in p.vertices]
        values = {k: [s[k] for s in shares] for k in ("hand", "hood")}
        values["coat"] = [1.0 if i in cloth and co[i].z < 0.5 else 0.0 for i in p.vertices]
        if not any(any(v) for v in values.values()):
            continue
        lo = np.maximum(np.floor(t.min(0)).astype(int) - 1, 0)
        hi = np.minimum(np.ceil(t.max(0)).astype(int) + 2, (w, h))
        x, y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
        a, b, c = t
        area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(area) < 1e-9:
            continue
        v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
        u = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
        inside = (v > -0.15) & (u > -0.15) & (u + v < 1.15)
        for k, (p0, p1, p2) in values.items():
            tile = masks[k][lo[1] : hi[1], lo[0] : hi[0]]
            got = np.clip(p0 * (1 - u - v) + p1 * v + p2 * u, 0, 1) * inside
            np.maximum(tile, got, out=tile)
    # Her dark cloth was lost on the dark paving under the match's light: the darker it is
    # painted, the more it is lifted, toward the violet of her portrait.
    light = px[..., :3] @ np.array([0.3, 0.59, 0.11], dtype=np.float32)
    k = np.clip((light - 0.10) / 0.34, 0, 1)
    lift = (LIFT * (1 - k * k * (3 - 2 * k)))[..., None]
    px[..., :3] *= 1 + lift * np.array([1.0, 0.90, 1.16], dtype=np.float32)
    light = px[..., :3] @ np.array([0.3, 0.59, 0.11], dtype=np.float32)
    for k, tint, gain, base in (
        ("hand", (1.0, 0.80, 0.56), 1.1, 0.30),
        ("hood", (0.98, 0.72, 0.40), 1.1, 0.27),
    ):
        new = np.clip(base + gain * light, 0, 0.78)[..., None] * np.array(tint, dtype=np.float32)
        m = masks[k][..., None]
        px[..., :3] = px[..., :3] * (1 - m) + new * m
    cap = np.where(light > 0.38, 0.38 / np.maximum(light, 1e-4), 1)[..., None]
    m = (masks["coat"] * (1 - masks["hand"]))[..., None]
    px[..., :3] *= 1 - m + m * cap
    after = px[..., :3] @ np.array([0.3, 0.59, 0.11], dtype=np.float32)
    glove, cloth_light = (after[masks[k] > 0.9].mean() for k in ("hand", "coat"))
    print(f"Gloves {glove:.2f} against the coat's {cloth_light:.2f}")
    if glove < 1.3 * cloth_light:
        ob.fail("the hands are lost against the coat")
    image.pixels.foreach_set(px.ravel())
    image.update()
    image.pack()


def props(rig, body):
    """What touches the floor: the staff about the palm, and the soles about the ankles."""
    from check_ranged_grips import prop

    points, _ = prop("ysmer_lantern", 3.971)
    turn = yaw(degrees(-2.0))
    staff = {
        tuple(round(c, 3) for c in (turn @ Vector((x, -z, y)) + Vector((0, -0.234, 0))) / 3.9)
        for x, y, z in points
        if not ysmer_held.hangs((x, -z, y))
    }
    # The lantern about its hook.
    lamp = {
        tuple(round(c, 3) for c in (turn @ (Vector((x, -z, y)) - ysmer_held.HOOK)) / 3.9)
        for x, y, z in points
        if ysmer_held.hangs((x, -z, y))
    }
    result = {"staff": [Vector(p) for p in staff], "lamp": [Vector(p) for p in lamp]}
    bones = rig.data.bones
    result["floor"] = min(v.co.z for v in body.data.vertices)
    for side, sign in (("L_", 1), ("R_", -1)):
        result[side + "Foot"] = [
            v.co - bones[side + "Foot"].head_local
            for v in body.data.vertices
            if v.co.z < 0.05 and v.co.x * sign > 0
        ]
    return result


def lowest(body):
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return min((body.matrix_world @ v.co).z for v in ev.data.vertices)


def bake(rig, body, fingers, name, end, held):
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    bones = rig.pose.bones
    previous = {}
    hooks = []
    beats = [sample(rig, fingers, name, i, held) for i in range(end + 1)]
    hips = [b[3] for b in beats]
    rest = rig.data.bones["Hip"].head_local.z
    wanted = [coat.needs(b[2], held["floor"] + rest - b[3].z - b[4], min(1, b[4])) for b in beats]
    cloth = coat.follow(wanted, hips, name in ("Idle", "Walk"))
    for i, (offset, turns, _, _, _) in enumerate(beats):
        turns.update(coat.pose(rig, cloth[i]))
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
            if i % 4 == 1:
                print(f"Death {i} floor correction {1000 * (stood - low):.0f} mm")
        bones["Hip"].keyframe_insert("location", frame=i)
        bpy.context.view_layer.update()
        hooks.append((bones["Lamp"].head.copy(), bones["R_Hand"].matrix.to_quaternion()))
    lamp = bones["Lamp"]
    own = lamp.bone.matrix_local.to_quaternion()
    held_by = rig.data.bones["R_Hand"].matrix_local.to_quaternion()
    ground = held["floor"] + 0.001
    last = None
    for i, (a, b) in enumerate(ysmer_held.swing([h for h, _ in hooks], name)):
        hook, palm = hooks[i]
        q = ysmer_held.tilt(a, b)
        # On the ground it lies over, away from her.
        for _ in range(60):
            if hook.z + min((q @ p).z for p in held["lamp"]) >= ground:
                break
            q = ysmer_held.tilt(-radians(2.0), radians(0.8)) @ q
        q = own.inverted() @ (palm @ held_by.inverted()).inverted() @ q @ own
        if last and last.dot(q) < 0:
            q = -q
        last = lamp.rotation_quaternion = q
        lamp.keyframe_insert("rotation_quaternion", frame=i)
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
    held = props(rig, body)
    for name, keys in KEYS.items():
        bake(rig, body, fingers, name, keys[-1][0], held)
    bake(rig, body, fingers, "Walk", 20, held)
    if blend:
        rig.animation_data.action = bpy.data.actions["Idle"]
        bpy.context.scene.frame_set(0)
        bpy.ops.wm.save_as_mainfile(filepath=blend)
        rig.animation_data.action = None
    ob.export(rig, body, out, ysmer_held.hang(rig))


if __name__ == "__main__":
    main()
