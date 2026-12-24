"""Lamplighter poses in Blender space. Distances are millimetres, forward is -Y."""

from math import cos, pi, radians, sin, sqrt
from mathutils import Quaternion, Vector
from dain_motion import curve, pitch, roll, yaw
from own_body import share_roll

# Hip x, forward, height; chest pitch, yaw, bank; staff wrist x, forward, z; staff
# pitch and bank; free wrist x, forward, z; its bend back and how open the hand is;
# head yaw and pitch on top of the chest's. Positive yaw leads the right arm.
# Where each elbow points: out, back.
POLE = {"L_": (-0.12, 0.6), "R_": (-0.06, 0.6)}
# How far a sole is turned up once she lies.
KNEEL = 150
# Her weight stands on the right leg, the left foot ahead and turned out.
REST = (-20, 0, 508, 3, 0, -1, -174, 122, 629, -2, 3, 150, 8, 530, 6, 0, 0, 0)
KEYS = {
    "Idle": [
        (0, REST),
        (14, (-29, 3, 513, -2, 4, -2, -176, 128, 632, -1, 2, 150, 18, 537, 9, 0.1, 7, -2)),
        (30, (-9, 2, 506, 5, -3, 1, -173, 136, 630, -3, 4, 149, 2, 527, 4, 0, -6, 2)),
        (48, REST),
    ],
    "Attack": [
        (0, REST),
        (4, (-8, -28, 492, -8, -40, 4, -238, -112, 716, -10, -4, 150, 90, 620, 10, 0.2, 14, 2)),
        (8, (22, 72, 482, 18, 34, -5, -96, 440, 712, 24, 8, 176, 0, 576, 10, 0.1, -10, -8)),
        (10, (22, 78, 478, 20, 36, -5, -96, 440, 700, 27, 9, 176, -6, 576, 10, 0.1, -10, -8)),
        (14, (6, 34, 496, 10, 12, -2, -160, 230, 652, 8, 5, 170, 0, 556, 6, 0.1, 0, 0)),
        (18, REST),
    ],
    # Both hands on the shaft: a push, where the attack is one arm's.
    "Cast_Q": [
        (0, REST),
        (1, (-4, -8, 490, 2, -14, 2, -200, 90, 690, -2, 0, 60, 215, 700, 0, 0, 4, 0)),
        (2, (6, 80, 468, 30, 10, 0, -110, 410, 640, 36, 10, 12, 385, 715, 0, 0, -4, -14)),
        (4, (6, 90, 458, 33, 11, 0, -110, 420, 610, 40, 11, 12, 395, 690, 0, 0, -4, -16)),
        (8, (0, 40, 490, 14, 4, 0, -165, 215, 605, 12, 5, 90, 220, 640, 0, 0, 0, 0)),
        (14, REST),
    ],
    # She sinks with her hands low, then both go up past her face.
    "Cast_W": [
        (0, REST),
        (1, (0, 20, 462, 20, 0, 0, -186, 175, 640, 4, 3, 120, 165, 560, 10, 0.2, 0, 12)),
        (2, (12, 34, 514, -11, -9, 1, -178, 104, 975, -3, 6, 134, 138, 970, 24, 0.9, 0, -8)),
        (6, (16, 40, 520, -17, -5, 1, -182, 88, 998, -6, 7, 142, 122, 1000, 36, 1, 0, -14)),
        (12, (4, 16, 505, 2, -2, 0, -200, 178, 770, 0, 4, 170, 110, 720, 14, 0.4, 0, 0)),
        (20, REST),
    ],
    "Cast_E": [
        (0, REST),
        (1, (-4, 4, 496, 4, -14, 2, -225, 70, 690, 0, 0, 160, 50, 590, 6, 0.2, 4, 0)),
        (2, (24, 52, 474, 14, 34, -8, -290, 255, 730, 14, 16, 90, 110, 640, 0, 0.1, 10, -4)),
        (4, (26, 58, 470, 17, 40, -9, -285, 265, 722, 20, 20, 86, 110, 640, 0, 0.1, 10, -4)),
        (9, (4, 20, 496, 4, -6, 2, -180, 180, 660, -4, 2, 150, 60, 590, 4, 0.1, 0, 0)),
        (17, REST),
    ],
    "Cast_R": [
        (0, REST),
        (1, (-6, 6, 482, 10, -10, 2, -205, 110, 680, 2, 0, 150, 100, 640, 0, 0.1, 0, 10)),
        (2, (0, 22, 436, 27, -22, 4, -215, 230, 590, 24, -2, 90, 150, 640, 0, 0, 0, 16)),
        (4, (0, 24, 428, 30, -24, 4, -215, 232, 580, 26, -2, 88, 150, 625, 0, 0, 0, 18)),
        (7, (20, 80, 508, 16, 0, 0, -280, 235, 930, 6, 6, 280, 235, 930, 32, 1, 0, -26)),
        (11, (20, 84, 506, 18, 0, 0, -280, 240, 925, 8, 7, 280, 240, 925, 34, 1, 0, -28)),
        (16, (6, 34, 502, 8, 0, 0, -215, 165, 740, 0, 7, 215, 100, 690, 14, 0.4, 0, -4)),
        (22, REST),
    ],
    "Hit": [
        (0, REST),
        (2, (-6, -48, 492, -22, -28, 9, -176, 62, 652, -8, 0, 84, 90, 590, 0, 0, -10, -20)),
        (5, (-6, -30, 482, 8, -14, 5, -180, 84, 640, 2, 4, 78, 112, 575, 0, 0, 8, 18)),
        (9, REST),
    ],
    "Death": [
        (0, REST),
        (2, (-6, 10, 462, 8, -14, 7, -178, 110, 640, 2, 0, 120, 90, 560, 0, 0, -8, 10)),
        (5, (0, 50, 330, 26, -8, 6, -190, 190, 440, 30, 4, 150, 130, 400, 0, 0.1, 0, 20)),
        (8, (0, 110, 215, 62, 8, 8, -210, 330, 200, 68, 6, 185, 330, 150, 20, 0.4, 18, 10)),
        (11, (0, 180, 104, 88, 14, 12, -215, 420, 62, 88, 6, 215, 250, 50, 20, 0.5, 48, 2)),
        (13, (0, 184, 100, 89, 14, 12, -215, 422, 60, 88, 6, 215, 246, 48, 20, 0.5, 52, 2)),
    ],
}
# How far the hips themselves have pitched as she goes from her knees to her chest.
FALL = [(0, (0,)), (5, (6,)), (8, (48,)), (11, (84,)), (13, (86,))]
# Each foot: out, forward, lift, heel raised, toes out. The left one leads.
STAND = (60, 62, 0, 0, 20, 54, -26, 0, 0, 12)
STEP = (60, 128, 0, 0, 10, 60, -26, 0, 30, 12)
CATCH = (60, 62, 0, 4, 20, 66, -96, 0, 24, 14)
FEET = {
    "Attack": [(0, STAND), (4, (60, 80, 18, 0, 14, 54, -26, 0, 0, 12)), (8, STEP), (11, STEP)]
    + [(15, (60, 86, 14, 0, 14, 58, -26, 0, 8, 12)), (18, STAND)],
    "Cast_Q": [(0, STAND), (1, (60, 94, 14, 0, 14, 58, -26, 0, 10, 12)), (2, STEP), (5, STEP)]
    + [(10, (60, 86, 14, 0, 14, 58, -26, 0, 8, 12)), (14, STAND)],
    "Cast_W": [(0, STAND), (1, STAND), (2, STEP), (8, STEP)]
    + [(14, (60, 86, 14, 0, 14, 58, -26, 0, 8, 12)), (20, STAND)],
    "Cast_E": [(0, STAND), (1, (60, 94, 14, 0, 14, 58, -26, 0, 10, 12)), (2, STEP), (6, STEP)]
    + [(12, (60, 86, 14, 0, 14, 58, -26, 0, 8, 12)), (17, STAND)],
    "Cast_R": [(0, STAND), (4, STAND), (6, (60, 98, 20, 0, 14, 58, -26, 0, 14, 12)), (7, STEP)]
    + [(13, STEP), (18, (60, 86, 14, 0, 14, 58, -26, 0, 8, 12)), (22, STAND)],
    "Hit": [(0, STAND), (2, CATCH), (5, CATCH), (7, (60, 62, 0, 0, 20, 60, -60, 14, 6, 12))]
    + [(9, STAND)],
}
OPEN = -18


def walk(frame):
    c, s = cos(frame * pi / 10), sin(frame * pi / 10)
    # The trunk goes over the standing foot, the shoulders turn against the hips,
    # and the staff is set down ahead with the left boot and passed by the body.
    # The staff's hand is low and gives with each step, and the staff sways after it.
    late = sin(frame * pi / 10 - 0.7)
    trunk = (-26 * s, 0, 490 - 16 * c * c, 8 - 2 * c * c, -11 * c, -5 * s)
    staff = (-174, 112 - 62 * c, 630 + 33 * s * s, -2 - 6 * late, 3 + 2 * s)
    free = (140 + 14 * s * s, 112 * c - 10, 510 + 12 * c + 22 * c * c, 4, 0)
    return (*trunk, *staff, *free, 8 * c, 0)


def sample(rig, fingers, name, frame, props):
    data = walk(frame) if name == "Walk" else curve(KEYS[name], frame)
    x, forward, height, lean, twist, bank = data[:6]
    prone = curve(FALL, frame)[0] if name == "Death" else 0
    hip = Vector((x, -forward, height)) * 0.001
    bones = rig.data.bones
    rest = {b.name: b.head_local.copy() for b in bones}
    basis = {b.name: b.matrix_local.to_quaternion() for b in bones}
    turns = {"Root": Quaternion(), "Hip": yaw(twist * 0.25) @ pitch(prone)}
    # The hip over the bent knee hangs a little lower.
    turns["Hip"] = turns["Hip"] @ roll(5 * min(1, max(0, (height - 440) / 60)))
    if name == "Walk":
        turns["Hip"] = yaw(-twist * 0.4) @ roll(3.5 * sin(frame * pi / 10))
    for n, k in [("Waist", 0.35), ("Spine01", 0.68), ("Spine02", 1)]:
        turns[n] = yaw(twist * k) @ pitch(prone + (lean - prone) * k) @ roll(bank * k)
    turns["NeckTwist01"] = turns["Spine02"].slerp(pitch(prone + (lean - prone) * 0.36), 0.5)
    turns["Head"] = yaw(twist * 0.21 + data[16]) @ pitch(prone + (lean - prone) * 0.42 + data[17]) @ roll(bank * 0.4)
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
            # The balls of the feet hold the floor while the knees fold ahead of
            # them. The soles turn up only once the knees are down.
            fold = min(1, max(0, (frame - (0 if sign < 0 else 0.5)) / 4.5))
            turns[foot] = yaw(sign * toes * (1 - fold)) @ pitch(62 * fold)
            sole = min((turns[foot] @ p).z for p in props[foot])
            dest.z = props["floor"] + 0.001 - sole
            dest.y += 0.10 * fold
            lie = min(1, max(0, (frame - 5) / 5))
            lie *= lie * (3 - 2 * lie)
            back = Vector((sign * (0.075 if sign > 0 else 0.11), 0.31 if sign > 0 else 0.27, 0.06))
            dest += lie * (back - dest)
            turns[foot] = turns[foot].slerp(pitch(KNEEL), lie)
        limb(side + "Thigh", side + "Calf", foot, dest, pitch(prone) @ Vector((sign * 0.12, -1, 0)))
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
            Vector((sign * POLE[side][0], POLE[side][1], -1)).lerp(
                Vector((sign, 0.3, 0.25)), min(1, prone / 60)
            ),
        )
        if sign > 0:
            turns[hand] = turns[side + "Forearm"] @ roll(-data[14])
            if name == "Walk":
                # The wrist gives after the forearm.
                turns[hand] = pitch(-13 * sin(frame * pi / 10 + 0.5)) @ turns[hand]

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
        local[n] = q.slerp(spread, min(1, max(0, data[15]))) if n.startswith("L_") else q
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
    return basis["Hip"].inverted() @ (hip - rest["Hip"]), local, legs, hip, prone / 86
