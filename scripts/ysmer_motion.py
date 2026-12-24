"""Lamplighter poses in Blender space. Distances are millimetres, forward is -Y."""

from math import cos, pi, radians, sin, sqrt
from mathutils import Quaternion, Vector
from dain_motion import curve, pitch, roll, yaw
from own_body import share_roll

# Hip x, forward, height; chest pitch, yaw, bank; staff wrist x, forward, z; staff
# pitch and bank; free wrist x, forward, z; its bend back and how open the hand is;
# head yaw and pitch on top of the chest's. Positive yaw leads the right arm.
# Where each elbow points: out, back.
POLE = {"L_": (0.08, 0.6), "R_": (-0.06, 0.6)}
# Where a foot ends when she falls on her knees: back, height, sole turned up.
KNEEL = (0.215, 0.075, 150)
REST = (12, 0, 508, 3, 0, 0, -174, 122, 629, -2, 3, 158, 10, 530, 6, 0.2, 0, 0)
KEYS = {
    "Idle": [
        (0, REST),
        (14, (4, 3, 514, -1, 3, 1, -174, 130, 629, -1.3, 3, 160, 18, 536, 8, 0.25, 4, -2)),
        (30, (-10, 2, 510, 4, -2, -1, -174, 137, 629, -0.7, 3, 157, 12, 531, 5, 0.15, -3, 2)),
        (48, REST),
    ],
    "Attack": [
        (0, REST),
        (4, (-8, -28, 486, -8, -40, 4, -238, -112, 716, -10, -4, 150, 150, 640, 10, 0.5, 14, 2)),
        (8, (22, 78, 470, 20, 34, -5, -96, 440, 712, 24, 8, 200, -70, 590, 10, 0.6, -10, -8)),
        (10, (22, 84, 466, 22, 36, -5, -96, 440, 700, 27, 9, 200, -78, 592, 10, 0.6, -10, -8)),
        (14, (16, 34, 492, 10, 12, -2, -160, 230, 652, 8, 5, 190, -10, 566, 6, 0.3, 0, 0)),
        (18, REST),
    ],
    "Cast_Q": [
        (0, REST),
        (1, (4, 6, 500, 4, -12, 2, -215, 60, 690, -4, 0, 170, 60, 580, 6, 0.3, 4, 0)),
        (2, (16, 76, 456, 30, 26, -5, -110, 410, 640, 36, 10, 215, -60, 600, 10, 0.8, -8, -14)),
        (4, (16, 86, 444, 33, 28, -5, -110, 420, 610, 40, 11, 215, -70, 604, 10, 0.8, -8, -16)),
        (8, (14, 40, 486, 14, 10, -2, -165, 215, 605, 12, 5, 192, 0, 566, 6, 0.4, 0, 0)),
        (14, REST),
    ],
    "Cast_W": [
        (0, REST),
        (1, (14, 6, 500, 5, 0, 0, -186, 130, 700, 0, 3, 150, 120, 700, 10, 0.6, 0, 4)),
        (2, (18, 34, 518, -13, -9, 1, -176, 96, 985, -4, 6, 130, 130, 985, 30, 1, 0, -10)),
        (6, (20, 38, 520, -16, -7, 1, -180, 92, 995, -5, 7, 134, 126, 995, 34, 1, 0, -12)),
        (12, (16, 16, 505, 2, -2, 0, -200, 178, 770, 0, 4, 170, 110, 720, 14, 0.6, 0, 0)),
        (20, REST),
    ],
    "Cast_E": [
        (0, REST),
        (1, (6, 4, 496, 4, -14, 2, -225, 70, 690, 0, 0, 160, 50, 590, 6, 0.3, 4, 0)),
        (2, (30, 56, 462, 14, 34, -8, -290, 255, 730, 14, 16, 90, 110, 640, 0, 0.1, 10, -4)),
        (4, (32, 62, 456, 17, 40, -9, -285, 265, 722, 20, 20, 86, 110, 640, 0, 0.1, 10, -4)),
        (9, (16, 20, 494, 4, -6, 2, -180, 180, 660, -4, 2, 150, 60, 590, 4, 0.2, 0, 0)),
        (17, REST),
    ],
    "Cast_R": [
        (0, REST),
        (1, (10, 6, 478, 10, -10, 2, -205, 110, 680, 2, 0, 150, 100, 640, 0, 0.1, 0, 10)),
        (2, (6, 22, 424, 27, -22, 4, -215, 230, 590, 24, -2, 90, 150, 640, 0, 0, 0, 16)),
        (4, (6, 24, 414, 30, -24, 4, -215, 232, 580, 26, -2, 88, 150, 625, 0, 0, 0, 18)),
        (7, (20, 88, 508, 16, 0, 0, -280, 235, 930, 6, 6, 280, 235, 930, 32, 1, 0, -26)),
        (11, (20, 92, 506, 18, 0, 0, -280, 240, 925, 8, 7, 280, 240, 925, 34, 1, 0, -28)),
        (16, (16, 34, 502, 8, 0, 0, -215, 165, 740, 0, 7, 215, 100, 690, 14, 0.5, 0, -4)),
        (22, REST),
    ],
    "Hit": [
        (0, REST),
        (2, (-6, -48, 488, -22, -28, 9, -176, 62, 668, -8, 0, 84, 90, 590, 0, 0, -10, -20)),
        (5, (0, -30, 474, 8, -14, 5, -180, 84, 640, 2, 4, 78, 112, 575, 0, 0, 8, 18)),
        (9, REST),
    ],
    "Death": [
        (0, REST),
        (2, (4, -30, 470, -12, -16, 7, -176, 80, 668, -6, 0, 110, 90, 590, 0, 0, -8, -16)),
        (5, (0, -60, 350, 24, -8, 6, -180, 100, 480, 30, 4, 140, 90, 440, 0, 0.1, 0, 20)),
        (9, (0, -110, 250, 88, 4, 4, -185, 190, 160, 76, 8, 165, 160, 100, 40, 0.3, 4, 55)),
        (11, (0, -122, 226, 124, 6, 4, -190, 220, 75, 87, 8, 172, 205, 62, 58, 0.4, 6, 44)),
        (13, (0, -124, 222, 130, 6, 4, -190, 220, 70, 88, 8, 172, 207, 54, 62, 0.4, 6, 44)),
    ],
}
# Each foot: out, forward, lift, heel raised, toes out. The left one leads.
STAND = (56, 26, 0, 0, 14, 58, -22, 0, 0, 10)
STEP = (60, 138, 0, 0, 6, 60, -26, 0, 30, 10)
CATCH = (56, 26, 0, 6, 14, 66, -96, 0, 24, 14)
FEET = {
    "Attack": [(0, STAND), (4, (58, 60, 22, 0, 10, 58, -22, 0, 0, 10)), (8, STEP), (11, STEP)]
    + [(15, (58, 70, 16, 0, 10, 58, -22, 0, 8, 10)), (18, STAND)],
    "Cast_Q": [(0, STAND), (1, (58, 80, 14, 0, 10, 58, -22, 0, 10, 10)), (2, STEP), (5, STEP)]
    + [(10, (58, 70, 16, 0, 10, 58, -22, 0, 8, 10)), (14, STAND)],
    "Cast_W": [(0, STAND), (1, (58, 80, 14, 0, 10, 58, -22, 0, 10, 10)), (2, STEP), (8, STEP)]
    + [(14, (58, 70, 16, 0, 10, 58, -22, 0, 8, 10)), (20, STAND)],
    "Cast_E": [(0, STAND), (1, (58, 80, 14, 0, 10, 58, -22, 0, 10, 10)), (2, STEP), (6, STEP)]
    + [(12, (58, 70, 16, 0, 10, 58, -22, 0, 8, 10)), (17, STAND)],
    "Cast_R": [(0, STAND), (4, STAND), (6, (58, 90, 24, 0, 10, 58, -22, 0, 14, 10)), (7, STEP)]
    + [(13, STEP), (18, (58, 70, 16, 0, 10, 58, -22, 0, 8, 10)), (22, STAND)],
    "Hit": [(0, STAND), (2, CATCH), (5, CATCH), (7, (56, 26, 0, 0, 14, 60, -60, 14, 6, 12))]
    + [(9, STAND)],
}
OPEN = -18


def walk(frame):
    c, s = cos(frame * pi / 10), sin(frame * pi / 10)
    # The trunk goes over the standing foot, the shoulders turn against the hips,
    # and the staff is set down ahead with the left boot and passed by the body.
    return (-26 * s, 0, 490 - 16 * c * c, 9 - 2 * c * c, -9 * c, -2 * s, -177, 118 - 62 * c, 640 + 14 * s * s) + (
        *(-2 - 5 * c, 3, 156, 114 * c, 518 + 12 * c + 22 * c * c, 4, 0.2, 5 * c, 0),
    )


def sample(rig, fingers, name, frame, props):
    data = walk(frame) if name == "Walk" else curve(KEYS[name], frame)
    x, forward, height, lean, twist, bank = data[:6]
    hip = Vector((x, -forward, height)) * 0.001
    bones = rig.data.bones
    rest = {b.name: b.head_local.copy() for b in bones}
    basis = {b.name: b.matrix_local.to_quaternion() for b in bones}
    turns = {"Root": Quaternion(), "Hip": yaw(twist * 0.25)}
    if name == "Walk":
        turns["Hip"] = yaw(-twist * 0.4) @ roll(3.5 * sin(frame * pi / 10))
    for n, k in [("Waist", 0.35), ("Spine01", 0.68), ("Spine02", 1)]:
        turns[n] = yaw(twist * k) @ pitch(lean * k) @ roll(bank * k)
    turns["NeckTwist01"] = turns["Spine02"].slerp(pitch(lean * 0.36), 0.5)
    turns["Head"] = yaw(twist * 0.21 + data[16]) @ pitch(lean * 0.42 + data[17]) @ roll(bank * 0.4)
    feet = curve(FEET[name], frame) if name in FEET else STAND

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
        out, ahead, lift, heel, toes = feet[:5] if sign > 0 else feet[5:]
        dest = Vector((sign * out * 0.001, 0.012 - ahead * 0.001, 0))
        lift *= 0.001
        if name == "Walk":
            # Two tracks close under the body.
            phase = ((frame + (10 if sign > 0 else 0)) % 20) / 10
            swing = max(0, phase - 1)
            dest.x = sign * 0.041
            dest.y = (
                0.014 + (phase - 0.5 - 2 * swing * swing * (3 - 2 * swing)) * 3.65 / 3.9 * 10 / 24
            )
            lift = 0.07 * sin(pi * swing) ** 2
            heel, toes = 45 * sin(pi * swing) ** 2 * (1 - swing), 0
        turns[foot] = yaw(sign * toes) @ pitch(heel)
        # The lowest point of the sole, however the foot is turned, takes the floor.
        dest.z = lift + props["floor"] + 0.001 - min((turns[foot] @ p).z for p in props[foot])
        if name == "Death":
            # The knees give and come down to the floor, the shins folding
            # back under the coat, the right one first.
            kneel = min(1, max(0, (frame - (1 if sign < 0 else 2)) / 5))
            kneel *= kneel * (3 - 2 * kneel)
            dest += kneel * (Vector((sign * 0.075, KNEEL[0], KNEEL[1])) - dest)
            turns[foot] = turns[foot].slerp(pitch(KNEEL[2]), kneel)
        limb(side + "Thigh", side + "Calf", foot, dest, Vector((sign * 0.12, -1, 0)))
        hand = side + "Hand"
        if sign < 0:
            a, b, c = data[6:9]
            staff = pitch(data[9]) @ roll(data[10])
            turns[hand] = staff @ roll(-90) @ yaw(90)
            # The hand stays high enough for the staff's foot to clear the floor.
            clear = min((staff @ p).z for p in props["staff"])
            c = max(c, 1000 * (0.0012 - clear))
        else:
            a, b, c = data[11:14]
        limb(
            side + "Upperarm",
            side + "Forearm",
            hand,
            Vector((a, -b, c)) * 0.001,
            Vector((sign * POLE[side][0], POLE[side][1], -1)),
        )
        if sign > 0:
            turns[hand] = turns[side + "Forearm"] @ roll(-data[14])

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
        if bone.parent and not bone.name.startswith("Coat"):
            parent = turns[bone.parent.name]
            delta = parent.inverted() @ turns.setdefault(bone.name, parent)
            q = basis[bone.name]
            local[bone.name] = q.inverted() @ delta @ q
    for n, q in fingers.items():
        # An open hand stretches its fingers a little past straight.
        spread = Quaternion(q.axis, radians(OPEN)) if q.angle else q
        local[n] = q.slerp(spread, data[15]) if n.startswith("L_") else q
    for side in ("L_", "R_"):
        for link, end, split, hinge in [
            ("Upperarm", "Forearm", (0.55, 0.74), False),
            ("Forearm", "Hand", (0.37, 0.63), True),
            ("Thigh", "Calf", (0.38, 0.62), False),
            ("Calf", "Foot", (0.37, 0.63), True),
        ]:
            joint, child = side + link, side + end
            share_roll(local, basis, joint, child, rest[child] - rest[joint], split, hinge)
    legs = []
    for side in ("L_", "R_"):
        a, b, c = head(side + "Thigh"), head(side + "Calf"), head(side + "Foot")
        legs += [a.lerp(b, t) for t in (0.4, 0.7, 1)] + [b.lerp(c, t) for t in (0.33, 0.67, 1)]
        legs += [c + turns[side + "Foot"] @ Vector((0, -0.06, -0.02))]
    local.pop("Coat", None)
    place = turns["Hip"].inverted()
    legs = [place @ (p - hip) + rest["Hip"] for p in legs]
    return basis["Hip"].inverted() @ (hip - rest["Hip"]), local, legs, hip
