"""Rest joints and weighted cuts of Sabran's coat. All lengths in source millimetres."""

import bpy
from mathutils import Vector
from sabran_parts import SHOULDER, ELBOW, WRIST, HIP, KNEE, ANKLE, DIGITS

SIDES = (("L_", 1), ("R_", -1))
BELT = (0, 6, 514)
WAIST = (0, 0, 622)
RIBS = (0, 0, 713)
NECK = (0, -3, 836)
GRIP = (40, 0, -20)
# Transport the forearm endpoint back through the axes that turned it.
# The hand can then pitch independently, even during a crossfade.
WRIST_AXES = ("R_Upper", "R_Clavicle", "Chest", "Spine", "Root")


def pair(point, s):
    return Vector((point[0] * s, point[1], point[2]))


def joints():
    result = {}

    def add(name, start, end, parent="Root"):
        result[name] = (Vector(start), Vector(end), parent)

    add("Root", (0, 0, 0), (0, 0, 80), None)
    add("Pelvis", BELT, WAIST)
    add("Spine", WAIST, RIBS)
    add("Chest", RIBS, NECK, "Spine")
    add("Head", NECK, (0, -15, 980), "Chest")
    for side, s in SIDES:
        shoulder, elbow, wrist, hip, knee, ankle = (
            pair(p, s) for p in (SHOULDER, ELBOW, WRIST, HIP, KNEE, ANKLE)
        )
        add(side + "Clavicle", (0, 10, 772), shoulder, "Chest")
        for label, a, b, parent in [
            ("Upper", shoulder, elbow, side + "Clavicle"),
            ("Fore", elbow, wrist, side + "Upper"),
            ("Thigh", hip, knee, "Pelvis"),
            ("Shin", knee, ankle, side + "Thigh"),
        ]:
            add(side + label, a, b, parent)
            add(side + label + "Twist", a.lerp(b, 0.48), b, side + label)
        add(side + "Foot", ankle, (94 * s, -72, 20), side + "Shin")
        parent = side + "Fore"
        if s < 0:
            for axis in (*WRIST_AXES, "Swing"):
                name = "Counter_" + axis + "_Axis"
                add(name, wrist, wrist + Vector((0, 0, 20)), parent)
                parent = name
        add(side + "Hand", wrist, wrist + Vector((s * 43, 0, -3)), parent)
        for i, p in enumerate(DIGITS):
            a = wrist + pair(p, s)
            b = a + Vector((s * 18, -9 if i == 4 else 0, -2))
            add(side + f"Finger{i}", a, b, side + "Hand")
            add(side + f"Tip{i}", b, b + (b - a), side + f"Finger{i}")
        add(side + "Coat", hip, knee, "Pelvis")
        add(side + "Rags", knee, ankle, side + "Coat")
        for edge in ("Inside", "Edge", "Front"):
            add(side + "Rags" + edge, knee, ankle, side + "Rags")
        add(side + "Seam", knee, ankle, side + "Rags")
        add(side + "Pleat", knee, knee.lerp(ankle, 0.32), side + "Coat")
        for part in ("Coat", "Pleat"):
            add(side + part + "Back", knee, ankle, side + part)
        # Each inner edge can fold down between the knees as the wearer
        # falls. Keep the parent weights intact throughout the stride.
        for part in ("Coat", "Rags", "Pleat"):
            add(side + part + "Fold", knee, ankle, side + part)
    for name, x in [("L_", 85), ("R_", -85), ("C_", 0)]:
        add(name + "Drape", (x, 67, 735), (x, 80, 560), "Pelvis")
        add(name + "Fringe", (x, 80, 560), (x, 89, 463), "Pelvis")
        add(name + "TipCloth", (x, 89, 463), (x, 95, 390), name + "Fringe")
    # The long axis is -Y in the open hand. The posed right palm turns it upright.
    grip = pair(WRIST + GRIP, -1)
    add("Rod", grip, grip + Vector((0, -300, 0)), "R_Hand")
    add("Tags", grip + Vector((0, -240, 0)), grip + Vector((0, -168, 0)), "Rod")
    return result


def skeleton():
    arm = bpy.data.armatures.new("Sabran")
    rig = bpy.data.objects.new("SabranRig", arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (a, b, parent) in joints().items():
        bone = arm.edit_bones.new(name)
        bone.head, bone.tail = a / 1000, b / 1000
        if parent:
            bone.parent = arm.edit_bones[parent]
        else:
            bone.use_deform = False
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def check_rig(rig):
    actual = rig.data.bones
    assert set(actual.keys()) == set(joints())
    paired = [b for b in actual if b.name.startswith("L_")]
    error = max(abs(b.length - actual["R_" + b.name[2:]].length) for b in paired)
    centres = max(
        (actual[k].head_local - a / 1000).length for k, (a, b, p) in joints().items()
    )
    assert error < 1e-6 and centres < 1e-6
    print(
        "REST",
        len(actual),
        "bones",
        len(paired),
        "pairs",
        error,
        "pivot error",
        centres,
    )


def ramp(a, b, x):
    return min(1, max(0, (x - a) / (b - a)))


def weights(part, p):
    x, y, z = p
    if part == "Yoke":
        neck = 0.45 * ramp(809, 872, z)
        return {"Chest": 1 - neck, "Head": neck}
    if part == "Trunk":
        return mix(
            ["Pelvis", "Spine", "Chest", "Head"],
            [573, 655, 764, 849],
            z if abs(x) < 72 else min(z, 762),
        )
    if part == "Cape":
        k = min(1, abs(x) / 87)
        out = {}
        for prefix, w in [("C_", 1 - k), ("L_" if x > 0 else "R_", k)]:
            for label, t in mix(
                ["TipCloth", "Fringe", "Drape", "Chest"], [430, 523, 590, 649], z
            ).items():
                name = label if label == "Chest" else prefix + label
                out[name] = out.get(name, 0) + w * t
        return out
    side, name = part[:2], part[2:]
    x = abs(x)
    if name == "Flap":
        weights = mix(
            [side + "Rags", side + "Pleat", side + "Coat", side + "Coat", "Pelvis"],
            [256, 289, 329, 479, 540],
            z,
        )
        # Sew the two rear edges past the centre line from seat to hem.
        # Each strip inherits the rotation of its own section of the panel.
        if y > 36 and x < 52 and z < 475:
            edge = ramp(52, 12, x) * ramp(36, 58, y) * ramp(475, 441, z)
            for key, w in list(weights.items()):
                weights[key] = w * (1 - edge)
                weights[side + "Seam" if key.endswith("Rags") else key + "Back"] = (
                    w * edge
                )
        # Let both sides of each front panel fall around the thigh.
        # The lower edge takes a deeper tuck between the boots.
        if y < 0 and z < 530:
            inner = ramp(72, 31, x) * ramp(438, 285, z)
            outer = ramp(102, 155, x) * ramp(490, 400, z)
            fall = (
                (0.105 + 0.30 * outer + 0.19 * ramp(320, 145, z)) * ramp(-36, -49, y)
                + outer * 0.32 * ramp(-14, -32, y) * ramp(-49, -38, y)
                + 0.39 * ramp(-53, -80, y) * ramp(422, 502, z)
            )
            fold = max(inner, fall) * ramp(0, -32, y) * ramp(530, 495, z)
            for key, w in list(weights.items()):
                if key != "Pelvis":
                    weights[key] = w * (1 - fold)
                    weights[key + "Fold"] = w * fold
        if z < 250 and (y < 0 or x > 122):
            k = ramp(250, 175, z) * (ramp(82, 51, x) if x < 90 else ramp(119, 146, x))
            if k > 0:
                for key in list(weights):
                    weights[key] *= 1 - k
                weights[side + "Rags" + ("Inside" if x < 90 else "Edge")] = k
                weights = {key: w for key, w in weights.items() if w > 0}
        # Split the front fall from the calf. Leave the sides on the leg
        # and graduate the load through the creases at either edge.
        if z < 289 and y < -5:
            w = weights.get(side + "Rags", 0) * ramp(-5, -31, y)
            if w > 0 and len(weights) < 4:
                weights[side + "Rags"] -= w
                weights[side + "RagsFront"] = w
        return weights
    if name == "Welt":
        return {side + "Foot": 1}
    if name == "Boot":
        return mix([side + "Foot", side + "ShinTwist"], [47, 85], z)
    if name in ("Thigh", "Shin"):
        k = ramp(491, 331, z) if name == "Thigh" else ramp(268, 130, z)
        return {side + name: 1 - k, side + name + "Twist": k}
    if name in ("Gusset", "Scale"):
        # Anchor the lining under the vest and let the outer lip ride the arm.
        upper = ramp(85, 151, x) * (0.30 if name == "Scale" else 0.39)
        vest = 0.48 * ramp(110, 39, x)
        return {
            "Chest": vest,
            side + "Clavicle": 1 - upper - vest,
            side + "Upper": upper,
        }
    if name == "Sleeve":
        return mix(
            [
                side + i
                for i in ("Clavicle", "UpperTwist", "Upper", "Fore", "ForeTwist")
            ],
            [95, 105, 198, 246, 316],
            x,
        )
    if name == "Palm":
        return {side + "Hand": 1}
    i = name[-1]
    return mix(
        [side + "Finger" + i, side + "Tip" + i],
        [13, 22],
        x - WRIST[0] - DIGITS[int(i)][0],
    )


def mix(names, stations, x):
    for i, b in enumerate(stations[1:]):
        if x < b and names[i] == names[i + 1]:
            return {names[i]: 1}
        if x < b:
            k = ramp(stations[i], b, x)
            return {names[i]: 1 - k, names[i + 1]: k}
    return {names[-1]: 1}


def skin(rig, body):
    cuts = [g.name[4:] for g in body.vertex_groups]
    parts = [cuts[v.groups[0].group] for v in body.data.vertices]
    body.vertex_groups.clear()
    groups = {name: body.vertex_groups.new(name=name) for name in joints()}
    for v, part in zip(body.data.vertices, parts):
        w = weights(part, v.co * 1000)
        assert abs(sum(w.values()) - 1) < 1e-6 and len(w) <= 4
        for key, value in w.items():
            if value > 0:
                groups[key].add([v.index], value, "REPLACE")
    body.parent = rig
    mod = body.modifiers.new("Skin", "ARMATURE")
    mod.object = rig
