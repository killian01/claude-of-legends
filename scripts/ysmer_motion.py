"""Lamplighter poses in Blender space. Distances are millimetres, forward is -Y."""

from math import asin, cos, degrees, pi, radians, sin, sqrt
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
REST = (-20, 0, 508, 3, 0, -1, -174, 122, 629, -2, 3, 145, 6, 530, 4, 0.1, 0, 0)
KEYS = {
    "Idle": [
        (0, REST),
        (14, (-31, 3, 514, -3, 5, -2, -176, 128, 634, -1, 2, 146, 24, 540, 10, 0.35, 7, -2)),
        (31, (-7, 2, 505, 6, -4, 1, -173, 136, 630, -3, 4, 146, -6, 524, 2, 0, -6, 2)),
        (48, REST),
    ],
    "Attack": [
        (0, REST),
        (4, (-8, -28, 492, -8, -40, 4, -238, -112, 716, -12, -4, 118, 235, 690, 22, 0.7, 14, 2)),
        (8, (22, 102, 466, 20, 34, -5, -128, 455, 690, 44, 14, 172, 6, 570, 6, 0, -10, -12)),
        (10, (22, 108, 462, 22, 36, -5, -128, 455, 676, 48, 15, 172, 0, 570, 6, 0, -10, -14)),
        (14, (6, 44, 490, 10, 12, -2, -166, 240, 648, 14, 7, 160, 4, 550, 4, 0.1, 0, -2)),
        (18, REST),
    ],
    # Both hands on the shaft: a push, where the attack is one arm's.
    "Cast_Q": [
        (0, REST),
        (1, (-4, -8, 490, 2, -14, 2, -200, 90, 690, -2, 2, 70, 205, 690, 4, 0.2, 4, 0)),
        (2, (6, 84, 466, 26, 10, 0, -132, 405, 640, 34, 13, 92, 385, 690, 26, 0.7, -4, -14)),
        (4, (6, 92, 458, 28, 11, 0, -132, 412, 616, 37, 14, 92, 392, 676, 32, 1, -4, -16)),
        (8, (0, 40, 490, 12, 4, 0, -168, 220, 610, 12, 6, 112, 205, 610, 14, 0.4, 0, 0)),
        (14, REST),
    ],
    # She sinks, then hangs the lantern high at arm's length, her free hand held low
    # over the ground it lights.
    "Cast_W": [
        (0, REST),
        (1, (0, 20, 462, 20, 0, 0, -210, 215, 662, 4, 3, 140, 120, 555, 10, 0.2, 0, 12)),
        (2, (12, 34, 514, -9, -9, 2, -190, 150, 940, -3, 5, 168, 70, 560, 6, 0.4, 6, -12)),
        (6, (16, 40, 520, -13, -20, 7, -182, 112, 1000, -5, 6, 172, 64, 552, 6, 0.5, 10, -20)),
        (12, (4, 16, 505, 2, -6, 2, -200, 178, 770, 0, 4, 152, 40, 540, 6, 0.2, 2, -4)),
        (20, REST),
    ],
    "Cast_E": [
        (0, REST),
        (1, (-4, 4, 496, 4, -24, 2, -240, 70, 690, 0, 2, 130, 120, 600, 6, 0.2, 14, 0)),
        (2, (16, 62, 474, 14, 26, -5, -205, 330, 730, 14, -12, 160, -10, 560, 4, 0, -14, -6)),
        (4, (18, 68, 470, 16, 32, -6, -170, 345, 722, 18, -15, 164, -16, 560, 4, 0, -18, -6)),
        (9, (4, 24, 496, 6, 8, 0, -176, 215, 662, 2, -4, 150, 6, 545, 4, 0.1, -4, 0)),
        (17, REST),
    ],
    "Cast_R": [
        (0, REST),
        (1, (-6, 6, 482, 10, -10, 2, -205, 110, 680, 2, 0, 150, 100, 640, 0, 0.1, 0, 10)),
        (2, (0, 22, 449, 27, -22, 4, -222, 230, 590, 24, 4, 100, 150, 630, 0, 0.3, 0, 16)),
        (4, (0, 24, 448, 29, -24, 4, -222, 232, 580, 26, 4, 100, 150, 620, 6, 0.65, 0, 18)),
        (7, (20, 80, 500, 4, 0, 0, -285, 200, 930, 4, 8, 285, 200, 930, 32, 1, 0, -20)),
        (11, (20, 84, 497, 1, 0, 0, -288, 195, 928, 5, 9, 288, 195, 928, 34, 1, 0, -22)),
        (16, (6, 34, 502, 6, 0, 0, -215, 165, 740, 0, 7, 182, 80, 610, 8, 0.4, 0, -4)),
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
        (2, (-6, 10, 462, 8, -14, 7, -178, 116, 625, 10, 0, 120, 90, 550, 0, 0, -8, 10)),
        (5, (0, 40, 325, 34, -8, 6, -195, 215, 400, 44, 6, 150, 150, 400, 0, 0.1, 0, 16)),
        (8, (0, 90, 225, 74, 10, 10, -230, 370, 190, 70, 8, 190, 360, 110, 20, 0.4, 18, 8)),
        (11, (0, 180, 98, 95, 12, 10, -285, 500, 40, 88, 6, 225, 250, 30, 10, 0.4, 48, -2)),
        (13, (0, 184, 94, 97, 12, 10, -288, 502, 36, 89, 6, 228, 238, 26, 10, 0.4, 52, -4)),
    ],
}
# How far the hips themselves have pitched as she goes from her knees to her chest.
FALL = [(0, (0,)), (5, (6,)), (8, (40,)), (11, (85,)), (13, (86,))]
# Each foot: out, forward, lift, heel raised, toes out. The left one leads.
STAND = (60, 50, 0, 0, 20, 54, -26, 0, 0, 12)
STEP = (60, 128, 0, 0, 10, 60, -26, 0, 30, 12)
LUNGE = (62, 158, 0, 0, 8, 60, -34, 0, 38, 12)
WIDE = (96, 122, 0, 0, 24, 82, -26, 0, 20, 26)
CATCH = (60, 62, 0, 4, 20, 66, -96, 0, 24, 14)
FEET = {
    "Attack": [(0, STAND), (4, (60, 80, 18, 0, 14, 54, -26, 0, 0, 12)), (8, LUNGE), (11, LUNGE)]
    + [(15, (60, 86, 14, 0, 14, 58, -26, 0, 8, 12)), (18, STAND)],
    "Cast_Q": [(0, STAND), (1, (60, 94, 14, 0, 14, 58, -26, 0, 10, 12)), (2, STEP), (5, STEP)]
    + [(10, (60, 86, 14, 0, 14, 58, -26, 0, 8, 12)), (14, STAND)],
    "Cast_W": [(0, STAND), (1, STAND), (2, STEP), (8, STEP)]
    + [(14, (60, 86, 14, 0, 14, 58, -26, 0, 8, 12)), (20, STAND)],
    "Cast_E": [(0, STAND), (1, (60, 94, 14, 0, 14, 58, -26, 0, 10, 12)), (2, STEP), (6, STEP)]
    + [(12, (60, 86, 14, 0, 14, 58, -26, 0, 8, 12)), (17, STAND)],
    "Cast_R": [(0, STAND), (4, STAND), (6, (60, 98, 20, 0, 14, 58, -26, 0, 14, 12)), (7, WIDE)]
    + [(13, WIDE), (18, (70, 86, 14, 0, 14, 58, -26, 0, 8, 12)), (22, STAND)],
    "Hit": [(0, STAND), (2, CATCH), (5, CATCH), (7, (60, 62, 0, 0, 20, 60, -60, 14, 6, 12))]
    + [(9, STAND)],
}
OPEN = -18
# How far the ground passes under a standing sole, and how high the staff is carried ahead.
PACE = 1000 * 3.65 / 3.9 * 10 / 24
LIFT = 0.04


def walk(frame):
    c, s = cos(frame * pi / 10), sin(frame * pi / 10)
    # The trunk goes over the standing foot, the shoulders turn against the hips,
    # and the staff is set down ahead with the left boot and passed by the body.
    # The staff's hand is low and gives with each step, and the staff sways after it.
    trunk = (-26 * s, 0, 490 - 16 * c * c, 8 - 2 * c * c, -11 * c, -5 * s)
    # Its foot stays where it was set for as long as the left boot stands, then is
    # lifted and swung ahead.
    u = ((frame + 10) % 20) / 10
    gone = max(0, u - 1)
    ahead = 112 - 62 * c
    goal = 112 + PACE * (0.5 - u + 2 * gone * gone * (3 - 2 * gone))
    lean = -degrees(asin((goal - ahead) / 618))
    staff = (-184 - 16 * sin(pi * min(1, 0.12 + gone * 1.5)) * min(1, 9 * gone), ahead, 1000 * LIFT * sin(pi * gone) ** 2, lean, 5)
    # From the shoulder, as far behind her as ahead, and never above the belt.
    free = (150 + 14 * s * s - 23 * min(0, s), 108 * c - 15, 511 + 9 * c + 12 * c * c, 5, 0.15)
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
            c = max(c + (1000 * (0.0012 - clear) if name == "Walk" else 0), 1000 * (0.0012 - clear))
        else:
            a, b, c = data[11:14]
        limb(
            side + "Upperarm",
            side + "Forearm",
            hand,
            Vector((a, -b, c)) * 0.001,
            Vector((sign * POLE[side][0], POLE[side][1], -1)).lerp(
                Vector((sign, 0.1, -0.15)), min(1, prone / 60)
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
