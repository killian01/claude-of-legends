"""Lamplighter poses in Blender space. Distances are millimetres, forward is -Y."""

from math import cos, pi, sin, sqrt
from mathutils import Quaternion, Vector
from dain_motion import curve, pitch, roll, yaw
from own_body import share_roll

# Hip x, forward, height, chest pitch, yaw, bank, right wrist xyz,
# staff pitch and bank, left wrist xyz. Positive yaw leads the right arm.
# Where each elbow points: out, back.
POLE = {"L_": (0.5, 0.6), "R_": (0.3, 0.5)}
# Where a foot ends when she falls on her knees: back, height, sole turned up.
KNEEL = (0.262, 0.126, 66)
REST = (0, 0, 507, 3, 0, 0, -196, 122, 630, -2, 3, 120, 40, 475)
KEYS = {
    "Idle": [
        (0, REST),
        (24, (7, 4, 516, 1, 3, 1, -196, 122, 630, -2, 3, 121, 47, 485)),
        (48, REST),
    ],
    "Attack": [
        (0, REST),
        (4, (-23, -29, 473, -9, -26, 5, -273, 1, 735, -14, -5, 80, 150, 590)),
        (8, (19, 42, 470, 21, 27, -7, -114, 385, 669, 22, 12, 126, 12, 486)),
        (10, (21, 48, 463, 24, 30, -8, -111, 382, 642, 27, 16, 128, 8, 480)),
        (14, (6, 12, 489, 8, 8, -4, -225, 203, 680, 6, 0, 122, 26, 474)),
        (18, REST),
    ],
    "Cast_Q": [
        (0, REST),
        (1, (-6, -7, 497, 0, -5, 2, -248, 112, 679, -4, 0, 122, 46, 482)),
        (2, (-22, 38, 466, 26, 19, -6, -185, 348, 610, 34, 16, 128, 24, 490)),
        (4, (-27, 45, 454, 30, 21, -6, -180, 364, 575, 39, 19, 130, 16, 486)),
        (8, (-9, 10, 479, 9, -7, 3, -246, 165, 710, -2, 1, 122, 32, 478)),
        (14, REST),
    ],
    "Cast_W": [
        (0, REST),
        (1, (4, 4, 490, 7, 4, 0, -222, 130, 639, 4, 0, 100, 80, 540)),
        (2, (33, -24, 516, -13, -23, 8, -220, 104, 857, 7, 11, 118, 175, 640)),
        (5, (36, -28, 512, -16, -25, 9, -236, 97, 909, 4, 12, 112, 200, 705)),
        (12, (18, 8, 485, 12, -9, 5, -262, 178, 699, 14, 6, 100, 150, 560)),
        (20, REST),
    ],
    "Cast_E": [
        (0, REST),
        (1, (7, -8, 497, 2, -8, 3, -237, 86, 652, 0, 0, 100, 70, 530)),
        (2, (-42, 16, 476, 18, 36, -10, -335, 219, 721, 13, 14, 60, 180, 640)),
        (4, (-46, 22, 467, 21, 39, -12, -319, 263, 695, 24, 21, 55, 185, 650)),
        (9, (17, -19, 492, -7, -18, 5, -174, 193, 759, -8, 1, 126, 24, 492)),
        (17, REST),
    ],
    "Cast_R": [
        (0, REST),
        (1, (0, 5, 494, 8, -3, 0, -224, 152, 641, 5, 0, 112, 108, 556)),
        (2, (21, 7, 424, 20, -27, 12, -261, 142, 842, -8, -15, 100, 165, 610)),
        (5, (25, 19, 405, 26, -32, 13, -295, 148, 859, -10, -18, 96, 180, 628)),
        (10, (8, -19, 508, -9, 14, -5, -216, 205, 809, 4, -1, 150, 110, 650)),
        (22, REST),
    ],
    "Hit": [
        (0, REST),
        (2, (27, -32, 481, -13, -19, 9, -219, 131, 726, -10, -5, 130, 110, 620)),
        (5, (11, 12, 461, 18, 9, -6, -238, 195, 632, 14, 7, 120, 130, 540)),
        (9, REST),
    ],
    "Death": [
        (0, REST),
        (3, (20, -34, 468, -15, -20, 7, -250, 97, 729, -11, 1, 110, 150, 600)),
        (7, (9, 0, 397, 18, 10, 9, -262, 172, 520, 46, 9, 150, 150, 480)),
        (10, (2, -34, 338, 54, 13, 9, -258, 225, 294, 74, 22, 122, 190, 190)),
        (13, (0, -56, 329, 74, 12, 8, -250, 226, 208, 82, 25, 122, 206, 50)),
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
        -202 - 6 * c,
        120 - 52 * c,
        658 + 6 * s - 9 * c,
        -4 - 3 * c,
        5,
        127,
        34 + 90 * c,
        478 + 18 * c + 14 * c * c,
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
        kneel = 0
        if name == "Death":
            # The knees give and come down to the floor, the shins folding
            # back under the coat, the right one first.
            kneel = min(1, max(0, (frame - (2 if sign < 0 else 3)) / 7))
            kneel *= kneel * (3 - 2 * kneel)
            dest += kneel * (Vector((sign * 0.10, KNEEL[0], KNEEL[1])) - dest)
        limb(side + "Thigh", side + "Calf", foot, dest, Vector((sign * 0.28, -1, 0)))
        turns[foot] = pitch(KNEEL[2] * kneel)
        hand = side + "Hand"
        a, b, c = data[11:] if sign > 0 else data[6:9]
        if sign > 0:
            a += 72
            c += 90 if name != "Death" else max(0, 90 - frame * 12)
        if name == "Death":
            fall = min(1, max(0, (frame - 5) / 5))
            a += sign * 51 * fall
        limb(
            side + "Upperarm",
            side + "Forearm",
            hand,
            Vector((a, -b, c)) * 0.001,
            Vector((sign * POLE[side][0], POLE[side][1], -1)),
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
