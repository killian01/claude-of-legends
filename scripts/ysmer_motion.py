"""Lamplighter poses in Blender space. Distances are millimetres, forward is -Y."""

from math import cos, pi, sin, sqrt
from mathutils import Quaternion, Vector
from dain_motion import curve, pitch, roll, yaw
from own_body import share_roll

# Hip x, forward, height, chest pitch, yaw, bank, right wrist xyz,
# staff pitch and bank, left wrist xyz. Positive yaw leads the right arm.
REST = (0, 0, 507, 3, 0, 0, -208, 109, 638, -5, 11, 182, 38, 565)
KEYS = {
    "Idle": [
        (0, REST),
        (24, (7, 4, 516, 1, 3, 1, -205, 113, 646, -4, 12, 184, 45, 580)),
        (48, REST),
    ],
    "Attack": [
        (0, REST),
        (4, (-23, -29, 473, -9, -26, 5, -273, 1, 735, -14, -5, 151, 221, 685)),
        (8, (19, 42, 470, 21, 27, -7, -114, 385, 669, 22, 12, 249, 47, 568)),
        (10, (21, 48, 463, 24, 30, -8, -111, 382, 642, 27, 16, 245, 24, 554)),
        (14, (6, 12, 489, 8, 8, -4, -225, 203, 680, 6, 0, 193, 16, 571)),
        (18, REST),
    ],
    "Cast_Q": [
        (0, REST),
        (1, (-6, -7, 497, 0, -5, 2, -248, 112, 679, -4, 0, 189, 78, 580)),
        (2, (-22, 38, 466, 26, 19, -6, -185, 348, 610, 34, 16, 187, 19, 629)),
        (4, (-27, 45, 454, 30, 21, -6, -180, 364, 575, 39, 19, 188, 0, 631)),
        (8, (-9, 10, 479, 9, -7, 3, -246, 165, 710, -2, 1, 178, 80, 582)),
        (14, REST),
    ],
    "Cast_W": [
        (0, REST),
        (1, (4, 4, 490, 7, 4, 0, -222, 130, 639, 4, 0, 163, 91, 602)),
        (2, (33, -24, 516, -13, -23, 8, -220, 104, 857, 7, 11, 224, 242, 720)),
        (5, (36, -28, 512, -16, -25, 9, -236, 97, 909, 4, 12, 221, 260, 769)),
        (12, (18, 8, 485, 12, -9, 5, -262, 178, 699, 14, 6, 195, 234, 614)),
        (20, REST),
    ],
    "Cast_E": [
        (0, REST),
        (1, (7, -8, 497, 2, -8, 3, -237, 86, 652, 0, 0, 181, 87, 617)),
        (2, (-42, 16, 476, 18, 36, -10, -335, 219, 721, 13, 14, 113, 232, 716)),
        (4, (-46, 22, 467, 21, 39, -12, -319, 263, 695, 24, 21, 109, 241, 724)),
        (9, (17, -19, 492, -7, -18, 5, -174, 193, 759, -8, 1, 242, 81, 613)),
        (17, REST),
    ],
    "Cast_R": [
        (0, REST),
        (1, (0, 5, 494, 8, -3, 0, -224, 152, 641, 5, 0, 146, 98, 647)),
        (2, (21, 7, 424, 20, -27, 12, -261, 142, 842, -8, -15, 141, 232, 678)),
        (5, (25, 19, 405, 26, -32, 13, -295, 148, 859, -10, -18, 153, 249, 669)),
        (10, (8, -19, 508, -9, 14, -5, -216, 205, 809, 4, -1, 284, 121, 794)),
        (22, REST),
    ],
    "Hit": [
        (0, REST),
        (2, (27, -32, 481, -13, -19, 9, -219, 131, 726, -10, -5, 228, 163, 728)),
        (5, (11, 12, 461, 18, 9, -6, -238, 195, 632, 14, 7, 196, 205, 606)),
        (9, REST),
    ],
    "Death": [
        (0, REST),
        (3, (20, -34, 468, -15, -20, 7, -250, 97, 729, -11, 1, 206, 212, 678)),
        (7, (7, -21, 364, 15, 10, 9, -268, 169, 486, 48, 9, 239, 177, 395)),
        (11, (0, -122, 268, 67, 13, 9, -269, 205, 202, 80, 24, 225, 252, 154)),
        (13, (0, -122, 266, 64, 13, 8, -270, 199, 195, 81, 25, 225, 246, 153)),
    ],
}


def walk(frame):
    c, s = cos(frame * pi / 10), sin(frame * pi / 10)
    return (
        16 * s,
        0,
        489 - 18 * c * c,
        10,
        -10 * c,
        -3 * s,
        -212,
        121 - 29 * c,
        648 + 11 * s,
        -7 + 2 * c,
        11,
        182,
        65 + 130 * c,
        580 + 30 * c,
    )


def sample(rig, fingers, name, frame):
    data = walk(frame) if name == "Walk" else curve(KEYS[name], frame)
    x, forward, height, lean, twist, bank = data[:6]
    hip = Vector((x, -forward, height)) * 0.001
    bones = rig.data.bones
    rest = {b.name: b.head_local.copy() for b in bones}
    basis = {b.name: b.matrix_local.to_quaternion() for b in bones}
    turns = {"Root": Quaternion(), "Hip": yaw(twist * 0.25)}
    for n, k in [("Waist", 0.35), ("Spine01", 0.68), ("Spine02", 1)]:
        turns[n] = yaw(twist * k) @ pitch(lean * k) @ roll(bank * k)
    turns["NeckTwist01"] = turns["Spine02"].slerp(pitch(lean * 0.36), 0.5)
    turns["Head"] = yaw(twist * 0.21) @ pitch(lean * 0.42) @ roll(bank * 0.4)

    def head(n):
        if n == "Hip":
            return hip
        parent = bones[n].parent.name
        return head(parent) + turns.get(parent, turns["Spine02"]) @ (rest[n] - rest[parent])

    def limb(top, mid, end, target, pole):
        a, b = rest[mid] - rest[top], rest[end] - rest[mid]
        delta = target - head(top)
        axis = delta.normalized()
        d = min(delta.length, a.length + b.length - 0.00001)
        along = (d * d + a.length_squared - b.length_squared) / (2 * d)
        bend = (pole - axis * axis.dot(pole)).normalized()
        first = axis * along + bend * sqrt(max(0, a.length_squared - along * along))
        turns[top] = a.rotation_difference(first)
        turns[mid] = (turns[top] @ b).rotation_difference(axis * d - first) @ turns[top]

    turns["Pelvis"] = turns["Hip"]
    for side, sign in [("L_", 1), ("R_", -1)]:
        foot = side + "Foot"
        dest = rest[foot].copy()
        dest.z += 0.001
        dest.x = sign * 0.085
        dest.y = 0.015 + sign * 0.033
        if name == "Walk":
            phase = ((frame + (10 if sign > 0 else 0)) % 20) / 10
            swing = max(0, phase - 1)
            dest.y = (
                0.014 + (phase - 0.5 - 2 * swing * swing * (3 - 2 * swing)) * 3.65 / 3.9 * 10 / 24
            )
            dest.z += 0.098 * sin(pi * swing) ** 2
        limb(side + "Thigh", side + "Calf", foot, dest, Vector((sign * 0.28, -1, 0)))
        turns[foot] = Quaternion()
        hand = side + "Hand"
        a, b, c = data[11:] if sign > 0 else data[6:9]
        if sign > 0:
            a += 72
            c += 90 if name != "Death" else max(0, 90 - frame * 12)
        if name == "Death":
            fall = min(1, max(0, (frame - 5) / 5))
            a += sign * 51 * fall
            b += 315 * fall
            c += 180 * fall
        limb(
            side + "Upperarm",
            side + "Forearm",
            hand,
            Vector((a, -b, c)) * 0.001,
            Vector((sign * 1.35, 0.63, -0.9)),
        )
        if sign < 0:
            turns[hand] = pitch(data[9]) @ roll(data[10]) @ roll(-90) @ yaw(90)
        else:
            turns[hand] = turns[side + "Forearm"] @ pitch(12)

        # The two-link solve gives pure hinges. Let the cuff and shin
        # follow the turn of the palm and sole about the lower link.
        # Project the sine to keep that follow continuous at a half turn.
        for mid, end in [(side + "Forearm", hand), (side + "Calf", foot)]:
            axis = (rest[end] - rest[mid]).normalized()
            delta = turns[mid].inverted() @ turns[end]
            follow = 2 * delta.w * axis.dot(Vector((delta.x, delta.y, delta.z)))
            turns[mid] = turns[mid] @ Quaternion(axis, 0.45 * follow)

    local = {}
    for bone in bones:
        if bone.parent:
            parent = turns[bone.parent.name]
            delta = parent.inverted() @ turns.setdefault(bone.name, parent)
            q = basis[bone.name]
            local[bone.name] = q.inverted() @ delta @ q
    local.update(fingers)
    for side in ("L_", "R_"):
        for link, end, split, hinge in [
            ("Upperarm", "Forearm", (0.55, 0.74), False),
            ("Forearm", "Hand", (0.37, 0.63), True),
            ("Thigh", "Calf", (0.38, 0.62), False),
            ("Calf", "Foot", (0.37, 0.63), True),
        ]:
            joint, child = side + link, side + end
            share_roll(local, basis, joint, child, rest[child] - rest[joint], split, hinge)
    return basis["Hip"].inverted() @ (hip - rest["Hip"]), local
