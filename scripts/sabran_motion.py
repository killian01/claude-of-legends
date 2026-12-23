"""Frame-zero stance, measured contacts, and delayed cloth for the Graveknock."""

from math import sin, cos, pi, tau, asin, degrees
from mathutils import Matrix, Vector, Quaternion
from sabran_pose import Pose, turn, rx, ry, rz
from sabran_rig import SIDES, GRIP, pair, ramp

V = Vector
R_CONTACT = 0.55 * 24
R_GATHER = 3
R_APEX = 8
R_DRIVE = R_CONTACT - 3
LENGTHS = dict(
    Idle=72,
    Walk=24,
    Attack=22,
    Knock=16,
    Knock_2=16,
    Knock_3=16,
    Cast_Q=20,
    Cast_W=18,
    Cast_E=24,
    Cast_R=R_CONTACT + 28,
    Hit=10,
    Death=32,
)
RELEASE = dict(
    Attack=8,
    Knock=2,
    Knock_2=2,
    Knock_3=2,
    Cast_Q=6,
    Cast_W=2,
    Cast_E=2,
    Cast_R=R_CONTACT,
    Hit=2,
    Death=32,
)
HEEL = 655
STEP = 32.72
GLASS = 345
# Hip shift, torso bend/tilt/turn, head yaw, rod grip, pitch/cant/yaw, left reach, brace.
READY = (-10, 0, -28, 10, -5, -5, 2, -173, -144, 644.1, -10, 4, 0, 0, 0)
RAISED = (0, 0, -6, -6, 0, -3, 5, -39, -186, 1060, 0, -87, 0, 1, 0)
BEATS = {
    "Attack": {
        4: (16, 19, -54, 2, -8, -36, 10, -258, -98, 734, 28, 1, -10, 0, 1),
        8: (-38, -53, -75, 28, -9, 30, -12, -166, -336, 648, 63, -6, 26, 0, 1),
        11: (-29, -63, -86, 31, -3, 42, -17, -180, -339, 605, 78, -6, 43, 0, 0.8),
        15: (-25, -28, -58, 18, -7, 14, -4, -188, -282, 677, 31, -2, 15, 0, 0.45),
    },
    "Cast_Q": {
        4: (8, 9, -20, 2, -3, -18, 6, -52, -211, 771, 0, 0, 0, 1, 0),
        6: (-37, -51, -98, 29, -7, 2, -6, -32, -339, HEEL + 0.3, 0, 0, 0, 1, 0),
        8: (-34, -66, -114, 30, -9, 4, -9, -32, -339, HEEL + 0.3, 0, 0, 0, 1, 0),
        11: (-30, -50, -86, 27, -4, -1, 0, -32, -339, HEEL + 0.3, 0, 0, 0, 1, 0),
        14: (-20, -17, -42, 16, -4, 4, 0, -99, -243, 706, 0, 0, 0, 0.28, 0),
    },
    "Cast_W": {
        1: (18, 10, -43, 4, -9, -18, 5, -252, -161, 754, 39, 0, -9, 0, 0.6),
        2: (-44, -55, -64, 24, -4, 27, -10, -259, -299, 643, 90, 0, 0, 0, 1),
        6: (-38, -49, -72, 26, -7, 24, -8, -258, -298, 622, 91, 0, 0, 0, 0.93),
        10: (-31, -24, -53, 18, -8, 13, -5, -242, -262, 671, 58, 0, 2, 0, 0.55),
    },
    "Cast_E": {
        1: (-29, 9, -47, 15, -9, -12, 9, -181, -219, 709, 0, 0, 0, 0, 0.1),
        2: (-64, -36, -135, 38, -14, -24, 14, -263, -269, HEEL + 0.3, 0, 0, 0, 0, 0.55),
        8: (-68, -44, -137, 42, -11, -30, 10, -263, -269, HEEL + 0.3, 0, 0, 0, 0, 0.6),
        13: (-47, -59, -119, 28, -6, 22, -9, -204, -277, HEEL + 0.3, 0, 0, 0, 0, 1),
        18: (-21, -11, -12, -4, -3, 13, -6, -182, -221, HEEL + 0.3, 0, 0, 0, 0, 0.7),
    },
    "Cast_R": {
        R_GATHER: (-25, -29, -85, 24, -4, -10, 4, -78, -294, 688, 0, 0, 0, 1, 0),
        R_APEX: RAISED,
        R_DRIVE: RAISED,
        R_CONTACT: (-39, -64, -152, 37, -8, 3, -9, -18, -368, HEEL + 0.3, 0, 0, 0, 1, 0),
        R_CONTACT + 4: (-31, -70, -165, 36, -5, 3, -9, -18, -368, HEEL + 0.3, 0, 0, 0, 1, 0),
        R_CONTACT + 10: (-28, -55, -118, 32, -4, 0, -7, -18, -368, HEEL + 0.3, 0, 0, 0, 1, 0),
        R_CONTACT + 17: (-19, -64, -96, 31, 4, -3, -6, -18, -368, HEEL + 0.3, 0, 0, 0, 1, 0),
        R_CONTACT + 21: (-15, -16, -36, 15, -2, 1, -1, -104, -270, 704, 0, 0, 0, 0.23, 0),
    },
    "Hit": {
        2: (24, 33, -57, -10, 13, -21, 14, -203, -129, 703, -4, -7, 0, 0, 0.95),
        5: (-22, -18, -71, 24, -7, 7, -4, -178, -236, HEEL + 0.4, 0, 0, 0, 0, 0.4),
    },
    "Death": {
        5: (21, 36, -47, -11, 7, -24, 9, -167, -124, 679, 7, 4, 0, 0, 0.8),
        12: (-25, 15, -107, 21, -12, -13, -5, -263, -161, 661, 5, 0, 0, 0, 0.72),
        18: (-21, 23, -81, 12, -7, 7, -9, -283, -133, 601, 1, 0, 0, 0, 0.48),
        24: (-8, 6, -41, 5, -2, 4, -21, -277, -45, 585, 0, 0, 0, 0, 0.31),
        28: (-3, 3, -22, 3, 1, 1, -29, -260, 5, 583, 0, 0, 0, 0, 0.24),
        32: (-3, 3, -17, 0, 0, 1, -33, -250, 42, 572, 0, 0, 0, 0, 0.18),
    },
}


def smooth(t):
    return t * t * (3 - 2 * t)


def sample(keys, t):
    a = 0
    p = READY
    for b, q in sorted(keys.items()):
        if t <= b:
            k = smooth((t - a) / (b - a))
            return tuple(x + k * (y - x) for x, y in zip(p, q))
        p, a = q, b
    return p


def step(t):
    t %= 24
    if t <= 12:
        return (t - 6) * STEP, 0
    k = (t - 12) / 12
    return (t - 6) * STEP - 24 * STEP * smooth(k), 65 * sin(pi * k) ** 2


def targets(name, f):
    if name == "Idle":
        a = f * pi / 36
        b = (1 - cos(a)) / 2
        return (
            -10 - 6 * b,
            -3 * b,
            -28 + 7 * b,
            10 - 2 * b,
            -5 + sin(a),
            -5 + 2 * sin(a),
            2 - 5 * sin(a),
            -173,
            -144,
            644.1,
            -10,
            4,
            0,
            0,
            0.06 * b,
        )
    if name == "Walk":
        a = f * pi / 12
        u = f % 24
        # The shoe is stationary in world space for seven frames. Pivot the cane about it.
        ground = -378 + STEP * u - 24 * STEP * smooth(ramp(7, 24, u))
        lift = 74 * sin(pi * ramp(7, 24, u)) ** 2
        # Tilt the cage inwards as the shoe travels out for the next plant.
        pitch = degrees(asin((ground + 105 + 44 * sin(pi * ramp(14, 24, u)) ** 2) / 1096))
        cant = 22 + 7 * lift / 74
        shaft = ry(cant) @ rx(pitch) @ V((0, 0, 1))
        hand = V((-514 - 110 * lift / 74, ground, lift + 0.88)) + HEEL * shaft
        return (
            19 * sin(a) - 11,
            0,
            -61 - 13 * cos(2 * a),
            14 + 2 * cos(2 * a),
            -6 + 3 * sin(a),
            -7 * cos(a),
            3 * sin(a),
            *hand,
            pitch,
            cant,
            0,
            0,
            0.32 - 0.23 * cos(a),
        )
    if name.startswith("Knock"):
        i = ["Knock", "Knock_2", "Knock_3"].index(name)
        keys = {
            1: (*READY[:3], 4, -6, -12 - 6 * i, 6, -144, -220, 866 + 27 * i, 0, -3, 5 * i, 0, 0.1),
            2: (
                *READY[:3],
                25 + 4 * i,
                -8,
                14 + 5 * i,
                -8,
                -44,
                -316,
                HEEL + 0.4,
                0,
                0,
                -13 * i,
                0,
                0.56,
            ),
            4: (
                *READY[:3],
                28 + 4 * i,
                -9,
                15 + 4 * i,
                -9,
                -44,
                -316,
                HEEL + 0.4,
                0,
                0,
                -13 * i,
                0,
                0.52,
            ),
            9: (*READY[:3], 18, -7, 5, -5, -117, -259, 696 + 6 * i, 0, 0, 0, 0, 0.2),
            16: READY,
        }
        return sample(keys, f)
    return sample({LENGTHS[name]: READY, **BEATS[name]}, f)


def pose(name, f, cloth=True):
    x, y, z, bend, tilt, twist, head, gx, gy, gz, pitch, cant, yaw, brace, reach = targets(name, f)
    # Guide the shoe in an arc outside the hood. Both wrists are solved
    # together on the way down, including the last turn of the shoulders.
    overhead = drive = 0
    if name == "Cast_R":
        # Lead with the grip so the hanging tags swing past the hood.
        gy -= 52 * sin(pi * ramp(0, R_GATHER, f)) ** 2
        overhead = smooth(ramp(R_GATHER, R_APEX, f)) - smooth(ramp(R_DRIVE, R_CONTACT, f))
        drive = sin(pi * ramp((R_DRIVE + R_CONTACT) / 2, R_CONTACT, f))
    p = Pose((x, y, z), bend - 10 * drive, tilt, twist + 20 * drive, head)
    if overhead:
        p.put("Head", p.world["Head"][1].slerp(rx(19), overhead))
    if name == "Death":
        # Lay the head outside the elbow as the long chains settle beside it.
        settle = smooth(ramp(12, 21, f))
        gx -= 32 * settle
        cant -= 10 * settle
    rod = rz(yaw) @ ry(cant) @ rx(pitch)
    # Keep the worn rim off the ground during the change from lean to vertical.
    if name != "Death" or f < 8:
        gz = max(gz, HEEL * (rod @ V((0, 0, 1))).z + 0.3)
    # The long lever sweeps an arc between quaternion samples. Start the
    # short lifts above the idle plant and carry the return to the last key.
    if f == 0 and name.startswith("Knock"):
        gz += 23
    if name == "Attack" and (f < 2 or f >= 19):
        gz += 5
    if name == "Cast_E" and 19 <= f <= 22:
        gz += 1
    if name == "Cast_W" and f >= 15:
        gz += 4
    grip = V((gx + 13 * drive, gy - 16 * drive - 132 * 4 * overhead * (1 - overhead), gz))
    for side, s in SIDES:
        stride, lift = step(f + (12 if s < 0 else 0)) if name == "Walk" else (0, 0)
        if name == "Walk":
            lift += 1.1
        if name == "Cast_R":
            # Keep the soles planted above the fitted ground plane even
            # between the keys where the knees are bending fastest.
            lift += 0.18
        if name == "Death":
            k = smooth(ramp(9, 27, f))
            stride += 16 * k
        p.leg(side, s, 31 + stride, lift)
        # Bind hand extends laterally, palm down. Both thumbs sit above the fingers.
        roll = -132 * smooth(ramp(0, 55, pitch)) if s < 0 else 0
        if overhead and s < 0:
            roll = -90 * overhead
        if name == "Walk" and s < 0:
            roll -= 32 * sin(pi * ramp(4, 17, f)) ** 2
        if name == "Death" and s < 0:
            roll -= 88 * smooth(ramp(6, 23, f))
        if name == "Cast_E" and s < 0:
            roll -= 28 * smooth(ramp(0, 4, f)) * (1 - smooth(ramp(13, 20, f)))
        if overhead and s > 0:
            roll = 57 * overhead
        hold = (
            rod
            @ rz(roll - s * brace * (47 if s > 0 else 34))
            @ Matrix(((0, 0, s), (-s, 0, 0), (0, -1, 0))).to_quaternion()
        )
        wrist = grip - hold @ pair(GRIP, s)
        if s > 0:
            free = p.natural(side + "Upper") + V(
                (62 + 56 * reach, -101 + 102 * reach, -195 + 49 * reach)
            )
            wrist = free.lerp(wrist - rod @ V((0, 0, 84)), brace)
            hold = (ry(66) @ rz(-23 - 13 * reach)).slerp(hold, brace)
        pole = (s * 1.05, -0.36, -0.85 if s > 0 else -0.85 - 1.0 * brace)
        if s < 0:
            k = smooth(ramp(12, 46, pitch))
            if name == "Death":
                k *= 1 - smooth(ramp(14, 22, f))
            pole = (-1.05 + 1.1 * k, -0.36, -0.85 - k)
        if name == "Walk" and s < 0:
            pole = (-1, 0.6, -0.33)
        if name in ("Cast_E", "Death") and s > 0:
            k = smooth(ramp(0, 2, f)) * (1 - smooth(ramp(15, 24, f)) if name == "Cast_E" else 1)
            wrist.x += 72 * k
            wrist.y -= 8 * k
        if overhead:
            p.put(side + "Clavicle", p.world[side + "Clavicle"][1].slerp(ry(-s * 29), overhead))
            pole = V(pole).lerp(V((s, -0.8, 0)), overhead)
        p.arm(side, s, wrist, hold, pole=pole, curl=0.94 if s < 0 else 0.39 + 0.55 * brace)
    if overhead:
        # Keep the twist bones on the short arc across the palm's half turn.
        for link, ratio in (("R_Fore", 1), ("R_Upper", 0.1 / 0.26)):
            p.put(link + "Twist", p.world[link][1] @ rx((-22 + 51 * overhead) * ratio))
    if cloth:
        drape(p, name, f)
    if name == "Cast_E":
        sink = -1110 * (smooth(ramp(2, 8, f)) - smooth(ramp(10, 17, f)))
        p.put("Root", Quaternion(), (0, 0, sink))
        for n, (pos, q) in p.world.items():
            if n != "Root":
                pos.z += sink
    if name == "Death":
        fall(p, f)
    return p


def drape(p, name, f):
    # Follow the back down to the belt, then let the fringe settle after it.
    cycle = name in ("Idle", "Walk")
    prev = (f - 3) % LENGTHS[name] if cycle else max(0, f - 3)
    old = targets(name, prev)
    now = targets(name, f)
    lag = 1 if cycle else 1 - smooth(ramp(LENGTHS[name] - 5, LENGTHS[name], f))
    bend = (old[3] - now[3]) * lag
    sway = (old[5] - now[5]) * lag
    flare = 0
    if name == "Cast_R":
        t = f - R_CONTACT
        flare = smooth(ramp(-1, 3, t)) * (1 - smooth(ramp(3, 13, t)))
    belt, hips = p.world["Pelvis"]
    for side, s in (*SIDES, ("C_", 0)):
        at = p.natural(side + "Drape")
        hem = belt + hips @ V((s * 85, 74, 46))
        # The mantle streams back as the hips drop. Send the split hems
        # out to either side, leaving the central seam free of the boots.
        hem += flare * V((s * 24, 61, 72))
        q = V((0, 13, -175)).rotation_difference(hem - at)
        follow = (
            0.66
            if cycle
            else (1 - smooth(ramp(0, 2, f)) + smooth(ramp(LENGTHS[name] - 3, LENGTHS[name], f)))
            * 0.66
        )
        chest = p.world["Chest"][1]
        p.put(side + "Drape", q.slerp(chest, follow) @ rx(0.024 * bend))
        tail = side + "Fringe"
        p.put(
            tail,
            hips.slerp(chest, follow)
            @ turn(0.08 * bend + 81 * flare, -s * 33 * flare, 0.08 * sway),
            hem.lerp(p.natural(tail), follow),
        )
        if not s:
            continue
        drag = 0
        if name == "Walk":
            phase = f + 12 * (s < 0)
            drag = (step(phase - 2)[0] - step(phase)[0]) * 0.009
        q = p.world[side + "Shin"][1]
        p.put(side + "Rags", q @ turn(drag + 0.04 * bend, 0.025 * sway - s * 22 * flare, 0))
    p.put("Rod", p.world["R_Hand"][1])
    # The tag ring hangs from a pin. Its swing dies away after the strike.
    if cycle:
        swing = (8 if name == "Walk" else 2) * sin(tau * f / LENGTHS[name] * 2)
    else:
        phase = max(0, f - RELEASE[name] + 1)
        swing = (
            10
            * sin(phase * 0.85)
            * (1 - smooth(ramp(0, min(15, LENGTHS[name] - RELEASE[name]), phase)))
            if phase and name != "Death"
            else 0
        )
    p.put("Tags", p.world["Rod"][1] @ turn(0.24 * bend + swing, 0.17 * sway, 0))


def fall(p, f):
    # The legs buckle, the heels skid, the body rolls onto its back.
    k = smooth(ramp(9, 26, f))
    if k <= 0:
        return
    q = rx(-90 * k)
    pivot = V((0, 0, 430))
    for n, (pos, r) in list(p.world.items()):
        p.world[n] = (q @ (pos - pivot) + pivot, q @ r)
    # Pin the lowest supporting vertex of the full skin on each authored frame.
    import bpy
    from check_sabran import coords

    p.apply(bpy.data.objects["SabranRig"])
    bpy.context.view_layer.update()
    ground = coords(bpy.data.objects["Sexton"])[:, 2].min() * 1000
    rod = p.world["R_Hand"][1]
    handle = p.world["R_Hand"][0] + rod @ pair(GRIP, -1)
    up = rod @ V((0, -1, 0))
    floor = min(ground, (handle - 655 * up).z - 12 * k, (handle + 345 * up).z - 59)
    for pos, r in p.world.values():
        pos.z += 0.14 - floor


def sample_times(name):
    # Solve both wrists through the lift and plunge. The deep knee bend
    # and the push back to standing need extra samples to pin the soles.
    if name == "Cast_R":
        return (
            [i / 4 for i in range(4 * R_APEX + 1)]
            + [R_DRIVE + i / 8 for i in range(24)]
            + [R_CONTACT + i for i in range(17)]
            + [R_CONTACT + 17 + i / 2 for i in range(8)]
            + [R_CONTACT + i for i in range(21, 29)]
        )
    # Interpolating a full frame of wrist rotation sends the glass sideways
    # on W and dips the shoe through the floor on E.
    if name in ("Cast_W", "Cast_E"):
        return [i / 12 for i in range(12)] + list(range(1, LENGTHS[name] + 1))
    return range(LENGTHS[name] + 1)


def clips(cloth=False):
    return {name: [pose(name, f, cloth) for f in sample_times(name)] for name in LENGTHS}
