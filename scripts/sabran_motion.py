"""Frame-zero stance, measured contacts, and delayed cloth for the Graveknock."""

from math import sin, cos, pi, tau, asin, degrees
from mathutils import Matrix, Vector
from sabran_pose import Pose, turn, rx, ry, rz
from sabran_rig import SIDES, GRIP, pair, ramp

V = Vector
R_CONTACT = 0.55 * 24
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
READY = (-45, 43, -2, 2, -5, -4, -4, -211, -145, 654.95, 2.3, 0.6, 0, 0, 0)
RAISED = (-6, -5, -9, -5, 0, -25, 5, -144, -194, 999, 0, 0, 0, 1, 0)
BEATS = {
    "Attack": {
        4: (26, 4, -26, -5, -4, -33, 12, -246, -18, 747, -36, 0, 0, 0, 0.28),
        6: (-12, -58, -56, 13, -3, -19, 8, -267, -197, 759, 8, 0, 0, 0, 0.62),
        8: (-32, -128, -66, 23, -5, 25, -9, -254, -464, 690, 91, 0, 0, 0, 1),
        10: (-32, -149, -69, 29, -5, 29, -10, -252, -492, 619, 106, 0, 0, 0, 1),
        12: (-27, -145, -72, 32, -3, 32, -13, -247, -476, 544, 123, 0, 0, 0, 0.84),
        16: (-18, -57, -44, 16, -4, 12, -4, -251, -275, 692, 30, 0, 0, 0, 0.41),
    },
    "Cast_Q": {
        2: (-12, 14, -21, 8, -4, -26, 6, -145, -214, 655.4, 0, 0, 0, 1, 0),
        3: (0, 12, -9, 0, -3, -28, 10, -125, -171, 835, 0, 0, 0, 1, 0),
        4: (8, 9, -5, -2, -3, -28, 10, -121, -165, 862, 0, 0, 0, 1, 0),
        5: (-16, -35, -42, 10, -6, -27, 8, -165, -253, 772, 7, 5.85, 0, 1, 0),
        6: (-37, -123, -93, 30, -7, -33, 8, -217, -435, 456, 46, 2, 0, 1, 0),
        8: (-34, -125, -111, 32, -9, -33, 9, -215, -439, 469, 45, 2, 0, 1, 0),
        11: (-20, -67, -50, 13, -4, -25, 6, -211, -351, 585, 27, 2, 0, 1, 0),
        14: (-20, -17, -34, 10, -4, -10, 0, -186, -243, 706, 0, 0, 0, 0, 0),
    },
    "Cast_W": {
        1: (14, 35, -16, -4, -6, -19, 10, -217, -79, 738, -16, 0, 0, 0, 0.1),
        2: (24, 42, -28, -6, -5, -32, 13, -234, -34, 771, -24, 0, 0, 0, 0.15),
        3: (8, 32, -40, 2, -4, -34, 13, -252, -44, 763, -17, 0, 0, 0, 0.25),
        4: (-24, -52, -62, 12, -4, -42, 14, -233, -228, 628, 80, 0, 53, 1, 0),
        5: (-60, -145, -106, 20, -7, -39, 15, -246, -277, 561, 91, 0, 61, 1, 0),
        7: (-58, -146, -113, 22, -6, -38, 17, -247, -309, 561, 92, 0, 52, 1, 0),
        9: (-40, -85, -72, 18, -8, -25, 8, -237, -257, 603, 86, 0, 46, 1, 0),
        12: (-28, -35, -43, 13, -6, -12, 5, -224, -201, 714, 25, 0, 0, 0, 0.1),
    },
    "Cast_E": {
        1: (-29, 9, -19, -4, -9, -12, 9, -201, -219, 767, 0, 0, 0, 0, 0.1),
        2: (-33, 2, -89, 18, -8, -17, 7, -229, -219, 655.3, 0, 0, 0, 0, 0.3),
        4: (-25, 12, -136, 25, -5, -20, 7, -229, -219, 655.3, 0, 0, 0, 0, 0.52),
        7: (16, 17, -145, 28, -6, -22, 10, -229, -219, 655.3, 0, 0, 0, 0, 0.76),
        10: (-6, -11, -142, 21, -5, -6, 8, -229, -219, 655.3, 0, 0, 0, 0, 0.68),
        14: (-33, 2, -136, 17, -6, 6, 2, -229, -219, 655.3, 0, 0, 0, 0, 0.49),
        18: (-18, 8, -32, -3, -4, 9, -4, -229, -219, 655.3, 0, 0, 0, 0, 0.3),
    },
    "Cast_R": {
        3: (-25, -29, -85, 24, -4, -23, 4, -183, -270, 660, 0, 0, 0, 1, 0),
        6: (-8, 0, -30, -5, -3, -26, 5, -145, -245, 916, 0, 0, 0, 1, 0),
        R_APEX: RAISED,
        R_DRIVE: RAISED,
        12: (-35, -38, -90, 12, -6, -28, 8, -168, -230, 789, 0, 0, 0, 1, 0),
        R_CONTACT: (-39, -64, -152, 37, -8, -26, 8, -218, -349, 655.4, 0, 0, 0, 1, 0),
        R_CONTACT + 4: (
            -31,
            -70,
            -165,
            36,
            -5,
            -26,
            8,
            -218,
            -349,
            655.4,
            0,
            0,
            0,
            1,
            0,
        ),
        R_CONTACT + 12: (
            -28,
            -55,
            -113,
            20,
            -4,
            -25,
            10,
            -218,
            -349,
            655.4,
            0,
            0,
            0,
            1,
            0,
        ),
        R_CONTACT + 17: (
            -19,
            -64,
            -79,
            10,
            4,
            -15,
            6,
            -218,
            -349,
            655.4,
            0,
            0,
            0,
            0,
            0.4,
        ),
        R_CONTACT + 21: (
            -15,
            -16,
            -36,
            8,
            -2,
            1,
            -1,
            -174,
            -270,
            662,
            0,
            0,
            0,
            0,
            0.35,
        ),
    },
    "Hit": {
        1: (21, 52, -26, -10, 7, -16, 23, -183, -70, 692, -17, 0, 0, 0, 0.8),
        2: (-15, 56, -52, -21, 0, -24, 24, -212, -93, 678, -15, 0, 0, 0, 1),
        3: (-14, 65, -68, -17, 1, -22, 19, -212, -113, 675, -13, 0, 0, 0, 1),
        5: (-22, -18, -71, 24, -7, 7, -4, -199, -236, 655.4, 0, 0, 0, 0, 0.4),
    },
    "Death": {
        5: (30, 25, -51, 22, 6, -24, 18, -165, -108, 592, -8, 2, 0, 0, 0.8),
        10: (29, 91, -323, -42, -7, -30, 12, -169, -73, 349, -29, 0, 0, 0, 0.82),
        13: (11, 146, -404, -39, 11, -21, 12, -312, 61, 328, -63, 0, 0, 0, 0.94),
        15: (-12, 205, -407, -55, 6, -11, 8, -346, 135, 250, -73, 0, 0, 0, 0.86),
        16: (-10, 213, -389, -56, 1, 7, -16, -390, 176, 176, -80, 0, 0, 0, 0.76),
        18: (-8, 226, -411, -88, -3, 7, -23, -411, 237, 67, -90, 0, 0, 0, 0.46),
        20: (-8, 228, -413, -83, -3, 7, -26, -421, 254, 105, -89, 0, 0, 0, 0.28),
        22: (-8, 231, -413, -90, -3, 7, -30, -427, 260, 68, -90, 0, 0, 0, 0.24),
        32: (-8, 231, -413, -90, -3, 7, -34, -441, 260, 68, -90, 0, 0, 0, 0.24),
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


def stride(p, side, s, t):
    # Roll about the supporting end of the sole. Forward is negative Y.
    t %= 24
    landing = -129
    if t <= 12:
        y = landing + STEP * t
        pitch = -19 * (1 - smooth(ramp(0, 3, t))) + 35 * smooth(ramp(9, 12, t))
        pivot = V((0, 33 if t < 6 else -111, -59))
        q = rx(pitch)
        ankle = V((s * 49, y, 59.45)) + pivot - q @ pivot
    else:

        def end(f, pitch, y):
            pivot = V((0, y, -59))
            return V((s * 49, landing + STEP * f, 59.45)) + pivot - rx(pitch) @ pivot

        u = (t - 12) / 12
        ankle = end(12, 35, -111).lerp(end(0, -19, 33), smooth(u))
        ankle.z += 26 * sin(pi * u) ** 2
        q = rx(35 - 54 * smooth(ramp(14, 23, t)))
    p.ik(side, ankle, V((s * 0.19, -1, 0)), q, False)


def targets(name, f):
    if name == "Idle":
        a = f * pi / 36
        b = (1 - cos(a)) / 2
        # Sway around the iron shoe, late behind the breath.
        pitch = 2.3 - 1.24 * (1 - cos(a)) + 0.41 * sin(a)
        axis = ry(0.6) @ rx(pitch) @ V((0, 0, 1))
        hand = V(READY[7:10]) + HEEL * (axis - ry(0.6) @ rx(2.3) @ V((0, 0, 1)))
        return (
            -45 + 32 * b,
            43,
            -2 + 11 * b,
            2 - 8 * b,
            -5 + 4 * sin(a),
            -4 + 6 * sin(a),
            -4 + 9.0 * b,
            *hand,
            pitch,
            *READY[11:],
        )
    if name == "Walk":
        a = f * pi / 12
        u = f % 24
        travel = ramp(10, 24, u)
        ground = -335 + STEP * u - 24 * STEP * smooth(travel)
        recovery = sin(pi * travel) ** 2
        lift = 57 * recovery
        pitch = (
            degrees(asin((ground + 78 - 59 * recovery) / 1130))
            + 6.0 * sin(pi * ramp(7.7, 16.75, f)) ** 2
        )
        cant = 1.45 - 1.55 * recovery
        shaft = ry(cant) @ rx(pitch) @ V((0, 0, 1))
        hand = V((-217, ground, lift + 0.9)) + (HEEL - 23) * shaft
        return (
            24 * sin(a) - 9,
            59,
            -15 - 16 * cos(2 * a),
            5 + 2 * cos(2 * a),
            -6 * sin(a) - 1,
            -19 * cos(a),
            6.6 * cos(a),
            *hand,
            pitch,
            cant,
            0,
            0,
            0,
        )
    if name.startswith("Knock"):
        i = ["Knock", "Knock_2", "Knock_3"].index(name)
        # One impulse per cue. A compact tap, a broad outside stroke,
        # then a short two-handed hammer blow. The shoe stays down on recovery.
        high = (
            -10,
            6,
            -4,
            -6,
            -3,
            (-18, -34, -20)[i],
            8,
            (-202, -304, -146)[i],
            -155,
            (859, 912, 770)[i],
            0,
            0,
            0,
            int(i == 2),
            0,
        )
        low = (
            -12,
            (-26, -43, -87)[i],
            (-33, -64, -109)[i],
            (14, 22, 25)[i],
            -4,
            (6, -11, -30)[i],
            4,
            (-186, -294, -169)[i],
            (-216, -247, -262)[i],
            655.45,
            0,
            0,
            0,
            int(i == 2),
            0.12,
        )
        v = list(sample({1: high, 2: low, 3: low, (16 if i == 2 else 10): READY}, f))
        if i == 2:
            v[-2] = smooth(ramp(0, 0.8, f)) - smooth(ramp(9, 13, f))
            v[4] += 14 * v[-2]
            v[8] -= (
                77 * sin(pi * ramp(0, 1.9, f)) ** 2 + 38 * sin(pi * ramp(6, 14, f)) ** 2
            )
        return tuple(v)
    v = sample({LENGTHS[name]: READY, **BEATS[name]}, f)
    if name == "Attack":
        # Close below the pushing hand before the swing, pull through
        # the cut, then open as the lantern comes back up.
        return (*v[:-2], smooth(ramp(0, 3, f)) - smooth(ramp(15, 19, f)), v[-1])
    return v


def support(shoulder, wrist, angle):
    # Intersect the elbow circle with the plane of the desired front angle.
    arm = wrist - shoulder
    d = min(245, arm.length)
    u = arm.normalized()
    x = (111.67**2 - 133.2**2 + d * d) / (2 * d)
    radius = max(0.01, 111.67**2 - x * x) ** 0.5
    normal = ry(angle) @ V((1, 0, 0))
    n = normal - u * normal.dot(u)
    t = max(-1, min(1, -x * normal.dot(u) / (radius * max(0.001, n.length))))
    n.normalize()
    return t * n + max(0, 1 - t * t) ** 0.5 * n.cross(u)


def pose(name, f, cloth=True):
    if name not in ("Idle", "Walk") and (
        f == 0 or (name != "Death" and f == LENGTHS[name])
    ):
        return pose("Idle", 0, cloth)
    x, y, z, bend, tilt, twist, head, gx, gy, gz, pitch, cant, yaw, brace, reach = (
        targets(name, f)
    )
    lower_release = 25.2 if name == "Cast_R" else 9
    overhead = 0
    if name == "Cast_R":
        overhead = smooth(ramp(4, R_APEX, f)) - smooth(ramp(R_DRIVE, R_CONTACT, f))
        gy -= 25 * sin(pi * ramp(R_DRIVE, 12, f)) ** 2
    if name == "Attack":
        twist -= 53 * (smooth(ramp(5, 8, f)) - smooth(ramp(13, 19, f)))
        gy -= 87 * (smooth(ramp(0, 4, f)) - smooth(ramp(6, 8, f))) + 96 * (
            smooth(ramp(12, 16, f)) - smooth(ramp(16, 21, f))
        )
        gx += 39 * brace
        tilt += 12 * brace
    if name == "Cast_E":
        y -= 92 * (smooth(ramp(0, 3, f)) - smooth(ramp(14, 22, f)))
    if name in ("Cast_Q", "Cast_R"):
        lean = brace * (1 - overhead)
        tilt += 15 * lean
        head += 7 * lean
    p = Pose((x, y, z), bend, tilt, twist, head)
    if name in ("Cast_Q", "Cast_E", "Knock_3"):
        p.put(
            "Pelvis",
            turn(2, 10 * (1 - relax_cloth(name, f)), twist * 0.35),
            p.world["Pelvis"][0],
        )
    if name == "Idle":
        p.put(
            "Pelvis",
            turn(1, 4.5 + 4.02 * (1 - cos(f * pi / 36)), -1.4),
            p.world["Pelvis"][0],
        )
        for joint in ("Spine", "Chest", "Head"):
            p.world[joint][0].z += 8 * (1 - cos(f * pi / 36))
    if name == "Walk":
        a = f * pi / 12
        p.put("Pelvis", turn(2, 4 * sin(a), 5.5 * cos(a)), p.world["Pelvis"][0])
    if name == "Attack":
        p.put(
            "Pelvis",
            turn(
                2,
                0,
                (-16 * smooth(ramp(0, 3, f)) + 43 * smooth(ramp(3, 6, f)))
                * (1 - smooth(ramp(12, 22, f))),
            ),
            p.world["Pelvis"][0],
        )
    if name == "Hit":
        p.put(
            "Head",
            turn(
                -24 * smooth(ramp(0, 1, f)) * (1 - smooth(ramp(3, 6, f)))
                + 9 * smooth(ramp(3, 5, f)) * (1 - smooth(ramp(5, 10, f))),
                tilt,
                head,
            ),
        )
    if overhead:
        p.put("Head", p.world["Head"][1].slerp(rx(19), overhead))
    if name == "Death":
        buckle = smooth(ramp(6, 15, f))
        land = smooth(ramp(12, 18, f))
        p.put(
            "Pelvis",
            turn(
                -87 * buckle,
                16 * (smooth(ramp(1, 4, f)) - smooth(ramp(4, 7, f))),
                twist * 0.35,
            ),
            p.world["Pelvis"][0],
        )
        p.put(
            "Spine",
            turn(bend * (0.68 + 0.32 * land), tilt * 0.7, twist * 0.65),
            p.world["Pelvis"][0] + turn(bend, tilt, twist) @ V((0, -6, 108)),
        )
        p.put("Chest", turn(bend, tilt, twist))
        nod = smooth(ramp(16, 22, f))
        rebound = sin(pi * ramp(22, 26, f))
        p.put(
            "Head",
            rz(twist)
            @ rx(
                (
                    bend * 0.72
                    + (32 + 22 * sin(pi * ramp(4, 12, f))) * smooth(ramp(1, 9, f))
                )
                * (1 - nod)
                - 99 * nod
                + 9 * rebound
            )
            @ rz(head),
        )
        p.world["Head"][0].z -= 15 * nod
        # The glass falls away to the right as the fingers open.
        if f > 6:
            yaw = 39 * smooth(ramp(6, 12, f))
            pitch = -10 - 80 * ramp(6, 18, f) ** 1.55 + 1.5 * sin(pi * ramp(18, 22, f))
    if name == "Cast_W":
        if 2 <= f <= 4:
            pitch = -24 + 104 * smooth(ramp(2.77, 4, f))
            yaw = 53 * smooth(ramp(3.32, 4, f))
        gz += 1.2 * sin(pi * ramp(12, 18, f)) ** 2
    rod = rz(yaw) @ ry(cant) @ rx(pitch)
    # Keep the worn rim off the ground during the change from lean to vertical.
    if name != "Walk" and not (name == "Death" and f >= 8):
        gz = max(gz, HEEL * (rod @ V((0, 0, 1))).z + 0.3)
    # The long lever sweeps an arc between quaternion samples. Start the
    # short lifts above the idle plant and carry the return to the last key.
    if name in ("Hit", "Attack", "Cast_E"):
        gz += (2 if name == "Hit" else 0.9) * sin(pi * ramp(0, LENGTHS[name], f))
        if name == "Cast_E":
            if 2 <= f <= 18:
                gz = 655.36
            elif f > 18:
                gz += 1.2 * sin(pi * ramp(18, 24, f)) ** 2
    if name.startswith("Knock"):
        gz += 0.22 * sin(pi * ramp(9, 16, f))
    # Slide the grip down a planted staff as the rib cage descends.
    slide = 0
    if name == "Death":
        slide = 92 * smooth(ramp(1, 5, f)) + 169 * smooth(ramp(5, 10, f))
        gz = (HEEL - slide) * (rod @ V((0, 0, 1))).z + 0.65
        if f > 10:
            gz = sample(
                {
                    0: (610,),
                    10: (345,),
                    13: (328,),
                    15: (250,),
                    16: (176,),
                    18: (74,),
                    20: (105,),
                    22: (68,),
                },
                f,
            )[0]
            slide = 0
        else:
            gz += slide * (rod @ V((0, 0, 1))).z
    if name == "Cast_E":
        slide = 119 * (smooth(ramp(1, 2, f)) - smooth(ramp(15, 21, f)))
    if name in ("Knock_3", "Cast_R"):
        slide = (91 if name == "Knock_3" else 122) * brace
        if name == "Cast_R":
            gz += 122 * overhead
    if name == "Cast_Q" and 5 <= f <= 11:
        slide = -72 * (smooth(ramp(5, 6, f)) - smooth(ramp(8, 11, f)))
        gy += slide * (rod @ V((0, 0, 1))).y
        p.put("Head", p.world["Head"][1] @ rx(-19 * sin(pi * ramp(5, 11, f))))
    if name == "Cast_Q" and f >= 5:
        c = (rod @ V((0, 0, 1))).z
        rim = HEEL * c + 0.65 + max(0, 9 * sin(pitch * pi / 180) - 5 * c)
        gz = max(gz, rim) if f < 6 else rim
    grip = V((gx, gy, gz)) - rod @ V((0, 0, slide))
    relaxed = (
        1
        if name in ("Idle", "Walk")
        else max(
            1 - smooth(ramp(0, 2, f)), smooth(ramp(LENGTHS[name] - 4, LENGTHS[name], f))
        )
    )
    if name in ("Knock", "Knock_2"):
        relaxed = max(relaxed, smooth(ramp(3, 10, f)))
    if name == "Death":
        relaxed = 1 - smooth(ramp(0, 2, f))
    if name == "Cast_W":
        # Brace the rear palm from below, with the forearm carrying the thrust.
        load = smooth(ramp(3, 5, f)) - smooth(ramp(7, 10, f))
        rear = (
            rod @ rz(-88) @ Matrix(((0, 0, -1), (1, 0, 0), (0, -1, 0))).to_quaternion()
        )
        down = V((0.28, 0.35, -1))
        brace_line = smooth(ramp(3, 4, f)) - smooth(ramp(9, 12, f))
        # Solve the distance to the forward wrist on the arc of the
        # sweep. Keep flexion in the elbow as the shoulders turn.
        left = p.world["Chest"][1] @ rz(-17)
        socket = p.natural("L_Clavicle") + V((0, -4, 0)) + left @ V((111, 1, 12))
        glove = (
            rod @ rz(-70) @ Matrix(((0, 0, 1), (-1, 0, 0), (0, -1, 0))).to_quaternion()
        )
        station = rod @ V((0, 0, 197)) - glove @ pair(GRIP, 1)
        sweep = V((-274, 0, 564 - 38 * load))
        delta = socket - station - sweep
        sweep.y = delta.y - max(0, 229**2 - delta.x**2 - delta.z**2) ** 0.5
        grip = grip.lerp(sweep, brace_line)
    for side, s in SIDES:
        p.put(
            side + "Clavicle",
            p.world[side + "Clavicle"][1],
            p.natural(side + "Clavicle")
            + V(
                (
                    s
                    * (
                        (34 if name == "Walk" else 31) * (1 - brace)
                        if s > 0
                        else (45 if name == "Walk" else 10) * relaxed
                        + (5 * sin(pi * ramp(10, 18, f)) ** 2 if name == "Walk" else 0)
                    ),
                    0,
                    0,
                )
            ),
        )
        if name == "Cast_W" and s < 0:
            p.world["R_Clavicle"][0].xyz += V((-10, -84, -20)) * load
        if s > 0:
            p.world[side + "Clavicle"][0].z -= 22 * (1 - brace)
        if name.startswith("Knock") and s < 0:
            p.world["R_Clavicle"][0].z += 29 * ramp(657, 785, gz)
        if s < 0 and name != "Walk" and relaxed:
            # Drop the supporting shoulder so the forearm rises into the palm.
            p.world[side + "Clavicle"][0].z -= 24 * relaxed
        if s > 0 and name in ("Cast_Q", "Cast_W", "Knock_3", "Attack", "Cast_R"):
            p.put(
                "L_Clavicle",
                p.world["Chest"][1] @ rz(-17 * brace),
                p.world["L_Clavicle"][0],
            )
            if name == "Cast_W":
                p.world["L_Clavicle"][0].xyz += V((0, -4, 0)) * brace
            if name in ("Cast_Q", "Knock_3"):
                high = ramp(666, 820, gz)
                p.world["L_Clavicle"][0].xyz += V((-32, -24 * high, -2)) * brace
        if name == "Hit":
            p.world[side + "Clavicle"][0].y -= (
                (55 if s > 0 else 48) * smooth(ramp(1, 2, f)) * smooth(ramp(4.5, 3, f))
            )
        if name == "Idle" and s < 0:
            p.world["R_Clavicle"][0].x -= 12 * (1 - cos(f * pi / 36))
        if name == "Attack":
            drive = smooth(ramp(6, 8, f)) - smooth(ramp(12, 16, f))
            p.world[side + "Clavicle"][0].y += (-25 if s > 0 else -36) * drive
        if name == "Cast_Q" and s < 0:
            p.world["R_Clavicle"][0].y -= 13 * (
                smooth(ramp(4, 6, f)) - smooth(ramp(9, 11, f))
            )
        if name == "Walk" and s > 0:
            p.world[side + "Clavicle"][0].y += 29 * cos(f * pi / 12)
        if name == "Walk" and s < 0:
            p.world[side + "Clavicle"][0].z -= 20 - 15 * sin(pi * ramp(8, 16, f)) ** 2
            shoulder = p.world[side + "Clavicle"][0]
            shoulder.y += min(0, gy + 190 - p.natural("R_Upper").y) + 28 * max(
                0, -cos(f * pi / 12)
            )
        if name == "Walk":
            stride(p, side, s, f + (12 if s < 0 else 0))
        else:
            toe = 31 if s > 0 else -32
            spread = 88
            lift = 0.4
            turnout = 18 * relaxed
            if name in ("Attack", "Cast_W") and s > 0:
                start, hit, back = (2, 7, 13) if name == "Attack" else (2, 5, 8)
                move = ramp(start, hit, f)
                retreat = ramp(back, LENGTHS[name] - 1, f)
                turnout = 18 * (1 - smooth(move) + smooth(retreat))
                toe -= (253 if name == "Attack" else 206) * (
                    smooth(move) - smooth(retreat)
                )
                lift += 26 * (sin(pi * move) ** 2 + sin(pi * retreat) ** 2)
            if name in ("Cast_Q", "Cast_E", "Knock_3"):
                a, b, c, d = {
                    "Cast_Q": (1, 5, 11, 18),
                    "Cast_E": (0, 2, 15, 22),
                    "Knock_3": (0, 2, 9, 15),
                }[name]
                # The rear foot makes room before the lead foot comes
                # through. Reverse that order on the way home.
                middle = (a + b) / 2
                split = (c + d + 1) // 2
                if s < 0:
                    b, c = middle, split
                else:
                    a, d = middle, split
                move, back = ramp(a, b, f), ramp(c, d, f)
                turnout = (
                    18 if name == "Cast_E" else 18 * (1 - smooth(move) + smooth(back))
                )
                toe += (-160 if s > 0 else 80) * (smooth(move) - smooth(back))
                lift += 27 * (sin(pi * move) ** 2 + sin(pi * back) ** 2)
            if name in ("Attack", "Cast_W") and s < 0:
                a, b = ramp(0, 2, f), ramp(LENGTHS[name] - 1, LENGTHS[name], f)
                toe += 90 * (smooth(a) - smooth(b))
                lift += 17 * (sin(pi * a) ** 2 + sin(pi * b) ** 2)
            if name == "Hit" and s > 0:
                move, back = ramp(0, 3, f), ramp(4, 10, f)
                toe += 108 * (smooth(move) - smooth(back))
                lift += 44 * (sin(pi * move) ** 2 + sin(pi * back) ** 2)
            if name == "Cast_R":
                # Transfer weight between steps. No lateral travel until toe-off.
                lift += 0.15 * (1 - relaxed)
                start, stop, back, end = (
                    (7, 13, 25.25, 31.75) if s > 0 else (3, 7, 32.25, 38.75)
                )
                turnout = 18 * (
                    1 - smooth(ramp(start, stop, f)) + smooth(ramp(back, end, f))
                )
                for a, b, d in ((start, stop, 1), (back, end, -1)):
                    spread += d * 110 * smooth(ramp(a + 0.8, b - 0.8, f))
                    lift += (
                        57 * sin(pi * ramp(a, b, f)) ** 2
                        if a == 3
                        else 65 * sin(pi * ramp(a, b, f))
                    )
            if name == "Hit" and s > 0:
                tilt_foot = -18 * sin(pi * move) ** 2 + 19 * sin(pi * back) ** 2
                p.ik(
                    side,
                    V((s * spread, toe, 59 + lift)),
                    V((s * 0.19, -1, 0)),
                    rz(18 * relaxed) @ rx(tilt_foot),
                    False,
                )
            elif name == "Death":
                skid = smooth(ramp(4, 10, f))
                loose = smooth(ramp(13, 25, f))
                give = smooth(ramp(2, 7, f)) - smooth(ramp(7, 12, f))
                extend = smooth(ramp(14, 19, f))
                ankle = V(
                    (
                        s
                        * (
                            88 + 47 * skid - 22 * extend + (44 if s > 0 else 0) * extend
                        ),
                        toe
                        - (165 if s < 0 else 132) * skid
                        - (12 if s < 0 else 74) * smooth(ramp(5, 11, f))
                        - 21 * s * give
                        - (46 if s < 0 else 41) * sin(pi * ramp(5, 17, f)) ** 2,
                        59.4 - 14 * extend,
                    )
                )
                p.ik(
                    side,
                    ankle,
                    V(
                        (
                            s * (0.18 + (1.65 if s > 0 else 0.16) * extend),
                            -1 + buckle,
                            buckle,
                        )
                    ),
                    rz(18 * relaxed if s > 0 else 0)
                    @ ry(s * 48 * loose)
                    @ rx(-65 * extend),
                    False,
                )
            else:
                p.leg(side, s, toe, lift, spread)
                if s > 0:
                    p.put(
                        "L_Foot",
                        rz(turnout),
                        p.world["L_Foot"][0],
                    )
        # Bind hand extends laterally, palm down. Both thumbs sit above the fingers.
        roll = (
            (0 if name == "Cast_W" else -38 if name == "Cast_Q" else -132)
            * smooth(ramp(0, 55, pitch))
            if s < 0
            else 0
        )
        if name == "Cast_R" and s < 0:
            roll = -15 * overhead + 11 * brace
        if name == "Cast_R" and s > 0:
            roll += 9 * brace
        if s < 0:
            rest = relaxed
            roll += (-9 if name == "Walk" else -4) * rest
        if name == "Death" and s < 0:
            roll -= 88 * smooth(ramp(10, 23, f))

        if name == "Cast_W":
            roll = (-73 if s < 0 else -23) * brace + (
                -4 * relaxed - 88 * smooth(ramp(7, 8, f)) * smooth(ramp(13, 10, f))
                if s < 0
                else 0
            )
        hold = (
            rod
            @ rz(roll - s * brace * (47 if s > 0 else 34))
            @ Matrix(((0, 0, s), (-s, 0, 0), (0, -1, 0))).to_quaternion()
        )
        if name == "Cast_W" and s < 0:
            guide = (
                rod
                @ rz(-88)
                @ Matrix(((0, 0, -1), (1, 0, 0), (0, -1, 0))).to_quaternion()
            )
            hold = hold.slerp(guide, brace).slerp(rear, load)
        wrist = grip - hold @ pair(GRIP, s)
        if s > 0:
            a = f * pi / 12
            swing = cos(a) if name == "Walk" else 0
            breath = sin(f * pi / 36) if name == "Idle" else 0
            lift = reach
            flex = (
                15
                + 3 * breath
                + (5 + 4 * sin(a) - 7 * swing if name == "Walk" else 0)
                + 32 * lift
            )
            sweep = 36 * swing + 17 * max(0, swing) ** 2 + 6.6 * breath + 7 + 26 * lift
            if name == "Walk":
                sweep = 0.4 + 19.3 * swing
                flex = 14 - 5 * swing + 2 * sin(a)
            if name == "Cast_W":
                sweep += 14 * (1 - brace)
            if name == "Attack":
                draw = smooth(ramp(0, 4, f)) - smooth(ramp(4, 8, f))
                flex = 17 + 45 * lift + 21 * draw
                sweep = 7 - 36 * draw + 73 * lift
            if name in ("Cast_Q", "Cast_W"):
                sweep = (
                    6
                    - 14
                    * sin(pi * ramp(8 if name == "Cast_W" else 12, LENGTHS[name], f))
                    ** 2
                )
                flex = 19 + 6 * lift
            if name == "Hit":
                lift *= smooth(ramp(0, 2, f))
                sweep = 7 - 12 * lift
                flex = 15 + 103 * lift
            if name.startswith("Knock"):
                # One backswing, a short follow through and a continuous
                # return to the seam as the torso uncurls.
                recoil = smooth(ramp(1, 3, f))
                ease = smooth(ramp(3, 9, f))
                sweep = 7 + 29 * smooth(ramp(0, 1, f)) - 45 * recoil + 16 * ease
                flex = 15 + 21 * (1 - relaxed) * (1 - ease)
            spread = 7 + (1.54 * sin(a) if name == "Walk" else 0)
            if name == "Cast_R":
                push = smooth(ramp(11.5, 13.2, f)) - smooth(ramp(13.2, 18, f))
                sweep = 8 - 30 * push
                flex = 16 + 25 * (smooth(ramp(11, 13.2, f)) - smooth(ramp(15, 20, f)))
                spread += 55 * push
            elif name not in ("Hit", "Idle", "Walk"):
                spread += (16 if name == "Attack" else 29) * lift
            if name == "Knock_2":
                spread += 11 * (1 - relaxed) * (1 - ease)
            if name == "Cast_R":
                spread += 32 * sin(pi * ramp(2, 6, f)) ** 2
            upper = ry(-spread) @ rx(sweep)
            lower = upper @ rx(-flex)
            elbow = p.natural("L_Upper") + upper @ V((0, 0, -111.67))
            free = elbow + lower @ V((0, 0, -133.2))
            free.x -= 9 * relaxed
            if name == "Hit":
                free.x -= 84 * lift
                free.y += 52 * smooth(ramp(1, 2, f)) * smooth(ramp(4.5, 3, f))
            seat = {"Cast_W": 197, "Attack": -134, "Cast_R": -98}.get(name, -84)
            if name == "Cast_R":
                seat -= 199 * smooth(ramp(650, 980, gz - slide))
            if name == "Cast_Q":
                seat -= 165 * ramp(656, 875, gz)
            wrist = free.lerp(wrist + rod @ V((0, 0, seat)), brace)
            if name not in ("Cast_R", "Knock_3"):
                wrist.y -= (158 if name == "Attack" else 112) * 4 * brace * (1 - brace)
            else:
                travel = 4 * brace * (1 - brace)
                wrist.x += (55 if f < 1 and name == "Knock_3" else 38) * travel
                wrist.y -= (100 if name == "Knock_3" else 52) * travel
                wrist.y = max(wrist.y, grip.y + 16)
                if f > lower_release:
                    # Roll off the wood before folding the forearm in.
                    arc = smooth(ramp(lower_release + 0.25, lower_release + 1.6, f)) * (
                        1 - smooth(ramp(lower_release + 2, lower_release + 4, f))
                    )
                    wrist.y = max(
                        wrist.y,
                        grip.y
                        + 16
                        + 61 * arc
                        - (
                            16 * sin(pi * ramp(9.55, 10.65, f)) ** 2
                            if name == "Knock_3"
                            else 0
                        ),
                    )
                    wrist.x += (
                        33 * arc
                        + 28
                        * sin(pi * ramp(lower_release + 0.25, lower_release + 1.75, f))
                        ** 2
                    )
                    wrist.z += (27 if name == "Knock_3" else 38) * arc
            if name == "Knock_3":
                wrist.x += 40 * sin(pi * ramp(12, 16, f))
            free_hold = lower @ ry(90)
            if name == "Walk":
                free_hold = rx(12 * sin(a)) @ free_hold
            hold = free_hold.slerp(hold, brace)
        pole = (s * 1.05, -0.36, -0.85 if s > 0 else -0.85 - 1.0 * brace)
        if s < 0:
            k = smooth(ramp(12, 46, pitch))
            if name == "Death":
                k *= 1 - smooth(ramp(14, 22, f))
            pole = (-1.05 + 1.1 * k, -0.36, -0.85 - k)
            if name == "Cast_W":
                pole = (
                    V(pole)
                    .lerp(V((-0.2, 0.6, -1.1)), brace)
                    .lerp(down.normalized(), load)
                )
        if s > 0:
            pole = (
                (elbow - p.natural("L_Upper"))
                .normalized()
                .lerp(V((1, -1.9, -1.15)), brace)
            )
        else:
            if name == "Hit":
                pole = V(pole).lerp(
                    support(p.natural("R_Upper"), wrist, 27), min(1, reach)
                )
            if rest:
                pole = V(pole).lerp(
                    support(
                        p.natural("R_Upper"),
                        wrist,
                        8 + 1.5 * sin(f * pi / 12) if name == "Walk" else 8,
                    ),
                    rest,
                )
        if name in ("Cast_Q", "Cast_W") and s > 0:
            release = 11 if name == "Cast_Q" else 9
            if f > release and brace < 1:
                arc = sin(pi * ramp(release, LENGTHS[name], f))
                wrist.y -= 50 * arc
                wrist.x += 17 * arc
        if name in ("Cast_E", "Death") and s > 0:
            k = smooth(ramp(0, 2, f)) * (
                1 - smooth(ramp(15, 24, f)) if name == "Cast_E" else 1
            )
            wrist.x += 10 * k
            wrist.y -= 8 * k
        if name in ("Cast_E", "Knock_3", "Cast_R") and s < 0:
            pole = V(pole).lerp(V((-0.32, 0.4, -1)), 1 - relaxed)
        if name in ("Cast_R", "Attack", "Cast_W") and s > 0:
            pole = V(pole).lerp(V((0.55, -0.5, -1.3)), brace)
        if name == "Cast_W" and s > 0:
            pole = V(pole).lerp(V((0.2, 0.35, -1)), brace)
        curl = 0.94 if s < 0 else 0.42 + 0.52 * brace - 0.21 * reach * (1 - brace)
        if name == "Idle":
            curl += (0.34 if s > 0 else 0.044) * sin(pi * f / 36)
        elif s > 0 and not brace:
            curl += (
                -0.29 * cos(pi * f / 12)
                if name == "Walk"
                else (0.97 if name.startswith("Knock") else 0.43) * reach
            )
        if name == "Cast_R" and s > 0 and not brace:
            curl -= 0.22 * (1 - relaxed)
        if name.startswith("Knock") and s > 0:
            curl += 0.26 * (1 - brace) * sin(pi * f / 4)
        if name in ("Cast_R", "Knock_3") and s > 0:
            start = 3 if name == "Cast_R" else 0.8
            if f < start:
                curl = 0.42 - 0.24 * brace + 0.76 * smooth(ramp(0.97, 1, brace))
            elif f > lower_release:
                curl = (
                    0.94
                    - 0.84 * smooth(ramp(lower_release, lower_release + 0.38, f))
                    + 0.32 * smooth(ramp(lower_release + 2, LENGTHS[name], f))
                )
            if name == "Cast_R":
                pole = V(pole).lerp(V((0.25, -0.25, -1.7)), overhead)
                curl += 0.012 * overhead
        if name in ("Cast_Q", "Knock_3") and s > 0:
            pole = V(pole).lerp(
                V(
                    (
                        0.2,
                        -0.37 - 1.6 * sin(pi * ramp(1, 1.8, f)) ** 2
                        if name == "Knock_3"
                        else -0.37,
                        -1.8,
                    )
                ),
                brace,
            )
        if name == "Cast_E" and s > 0:
            # Turn the open palm toward the water and keep it there
            # while the legs and the staff take the weight.
            plant = smooth(ramp(0, 1, f)) - smooth(ramp(16, 21, f))
            rise = smooth(ramp(0, 1, f)) - smooth(ramp(1, 3, f))
            press = smooth(ramp(3, 13, f)) - smooth(ramp(13, 20, f))
            upper = rz(-12 - 44 * press) @ ry(-68 - 26 * rise + 19 * press)
            arm = upper @ V((0, 0, -111.67))
            reach_dir = rz(-38 - 46 * press) @ ry(-66 - 21 * rise + 14 * press)
            target = p.natural("L_Upper") + arm + reach_dir @ V((0, 0, -133.2))
            wrist = wrist.lerp(target, plant)
            hold = hold.slerp(reach_dir @ ry(90) @ rx(-28), plant)
            pole = V(pole).lerp(arm.normalized(), plant)
            curl = curl * (1 - plant) + (0.21 - 0.1 * press) * plant
        if name == "Death":
            # The fingers part first. Both wrists fall independently of the rod.
            drop = smooth(ramp(10 if s < 0 else 13, 18 if s < 0 else 22, f))
            bounce = sin(pi * ramp(20 if s < 0 else 22, 25, f))
            wrist = wrist.lerp(
                V(
                    (
                        247 if s > 0 else -290,
                        251 if s > 0 else 357 + 24 * smooth(ramp(22, 32, f)),
                        18
                        + 14 * bounce
                        + (18 if s < 0 else 105) * sin(pi * ramp(14, 21, f)) ** 2,
                    )
                ),
                drop,
            )
            if s > 0:
                wrist.z += 52 * sin(pi * ramp(13, 20, f)) ** 2
            hold = hold.slerp(rz(-s * 37) @ rx(176), drop)
            pole = V(pole).lerp(V((s * 0.8, 0.5, -0.75)), drop)
            curl += (0.07 - curl) * smooth(ramp(6, 9, f))
        if name == "Death" and s < 0:
            if f > 6:
                socket = p.natural("R_Upper")
                wrist = wrist.lerp(socket + V((-94, -75, -184)), smooth(ramp(6, 8, f)))
            if f > 10:
                wrist = (socket + V((-94, -75, -184))).lerp(
                    V((-290, 357 + 24 * smooth(ramp(22, 32, f)), 18 + 14 * bounce)),
                    drop,
                )
        p.arm(side, s, wrist, hold, pole=pole, curl=curl)
        if name in ("Cast_R", "Knock_3") and s > 0 and f > lower_release:
            ease = smooth(ramp(lower_release + 0.35, lower_release + 1.5, f)) * (
                1 - smooth(ramp(lower_release + 3, lower_release + 5, f))
            )
            direction = (wrist - p.world["L_Fore"][0]).normalized()
            align = (hold @ V((1, 0, 0))).rotation_difference(direction) @ hold
            p.arm(side, s, wrist, hold.slerp(align, 0.83 * ease), pole=pole, curl=curl)
        if name == "Cast_E" and s > 0:
            for i in range(4):
                digit = f"L_Finger{i}"
                p.put(
                    digit, p.world[digit][1] @ rz((i - 1.5) * (6 * plant + 9 * press))
                )
                p.put(f"L_Tip{i}", p.world[digit][1] @ ry(84 * curl))
        extension = p.world[side + "Upper"][0] - p.natural(side + "Upper")
        if extension.length > 0:
            p.world[side + "Clavicle"][0].xyz += extension * (0.56 + 0.25 * brace)
    # Seat the collar end of each scale on the yoke as the humerus
    # swings underneath it. Its outer loops still follow the upper arm.
    seated = relaxed
    if name not in ("Idle", "Walk"):
        seated = 1 - smooth(ramp(0, 0.5, f))
        if name != "Death":
            seated += (
                smooth(ramp(7, 10, f))
                if name in ("Knock", "Knock_2")
                else smooth(ramp(LENGTHS[name] - 1, LENGTHS[name], f))
            )
    if seated:
        # Project the two outside rings with their actual skin weights.
        # Move the yoke together, keeping the collar centred on the neck.
        edges = []
        for side, s in SIDES:
            upper, u = p.world[side + "Upper"]
            cap, q = p.world[side + "Clavicle"]
            rim = []
            for x, r in ((148, 35), (155, 23)):
                for j in range(12):
                    t = tau * j / 12
                    delta = V((s * x, r * cos(t), r * sin(t) - 3))
                    a = p.natural(side + "Clavicle") + q @ delta
                    b = upper + u @ (delta - V((111 * s, 0, 0)))
                    rim.append(s * a.lerp(b, 0.39).x)
            edges.append(s * max(rim))
        center = (p.world["Head"][0].x - sum(edges) / 2) / 0.61
        for side, s in SIDES:
            cap = p.world[side + "Clavicle"][0]
            cap.x += seated * (p.natural(side + "Clavicle").x + s * 8 + center - cap.x)
    # The upper seam belongs to Chest. The cloth below it travels with
    # the belt on the stride clock, including through a moving knock.
    for side, s in (*SIDES, ("C_", 0)):
        chest, rotation = p.world["Chest"]
        p.put(side + "Drape", rotation, chest + rotation @ V((s * 85, 67, 22)))
    if cloth or name == "Walk":
        drape(p, name, f, cloth)
    for side, s in SIDES:
        # The pleats close across the bent knees. Open them on a long step
        # so the crossing boot never catches the other side of the skirt.
        overlap = 1
        if name == "Cast_Q":
            overlap = 0.74 + 0.26 * relaxed
        if name == "Walk":
            overlap = 0
        elif name == "Cast_R":
            overlap += (
                (1 - relaxed)
                * (0.25 + 2.0 * smooth(ramp(9, 14, f)))
                * smooth(ramp(33, 25, f))
            )
        elif name in ("Attack", "Cast_W"):
            overlap = 0.72 + 0.28 * relaxed
        elif name == "Cast_E":
            overlap = 1
        elif name == "Death":
            overlap = 1 - smooth(ramp(5, 7, f)) + 0.22 * sin(pi * ramp(7, 10, f)) ** 2
        if name in ("Cast_W", "Attack", "Knock_3", "Cast_E", "Cast_Q"):
            overlap *= 1 - 0.65 * (
                sin(pi * ramp(0, 2, f)) ** 2
                + sin(pi * ramp(LENGTHS[name] - 2, LENGTHS[name], f)) ** 2
            )
        tuck = -0.17 if name == "Walk" else overlap
        for part in ("Coat", "Pleat"):
            key = side + part
            p.put(
                key + "Back",
                p.world[key][1],
                p.natural(key + "Back") + V((-s * 41 * overlap, 0, 0)),
            )
        knee, panel = p.world[side + "Rags"]
        if name == "Death":
            # Carry the train behind the knee through the deep fold.
            if s < 0:
                p.world["R_Coat"][0].y += 12 * sin(pi * ramp(6, 12, f)) ** 2
            fold = smooth(ramp(6, 10, f)) - smooth(ramp(11, 16, f))
            for part in ("CoatBack", "PleatBack"):
                p.world[side + part][0].xyz += V((-s * 45, 32, -46)) * fold
        p.put(side + "Seam", panel, knee + V((-s * 44 * tuck, 0, 0)))
        if name in ("Walk", "Cast_E", "Cast_Q", "Knock_3"):
            # Hang the front from the knee, keeping the back of the coat
            # on the trailing calf. The two edges can slide apart.
            if name == "Walk":
                angle = 6 - 7 * cos((f - 2) * pi / 12) * s
                load = 1
            else:
                angle = (2 if name == "Cast_Q" else 4) + 4 * sin(pi * (f - 2) / 6)
                load = 1 - relaxed
            q = panel.slerp(rx(angle), load)
            p.put(side + "RagsEdge", panel.slerp(q, 0.72), knee)
            for part in ("Front", "Inside", "Fold"):
                p.put(
                    side + "Rags" + part,
                    q,
                    knee
                    + V(
                        (
                            s * 4,
                            -5 + 9 * sin(pi * ramp(0, 10, (f + 12 * (s < 0)) % 24)) ** 2
                            if name == "Walk"
                            else -5,
                            0,
                        )
                    )
                    * load,
                )
            if name == "Walk":
                # Wrap the loose edge over the advancing knee. Take the slack
                # out above the boot as the front foot swings through.
                take = sin(pi * ramp(4, 12, (f + 12 * (s > 0)) % 24)) ** 2
                for part, dy in (
                    ("RagsFront", 12),
                    ("Rags", 9),
                    ("Pleat", 8),
                    ("RagsFold", 12),
                    ("PleatFold", 10),
                    ("RagsEdge", 4),
                ):
                    key = side + part
                    if part == "PleatFold":
                        p.put(key, p.world[side + "Pleat"][1])
                    p.world[key][0].y += dy * take
            if name == "Cast_E":
                close = smooth(ramp(0, 3, f)) - smooth(ramp(15, 20, f))
                if s > 0:
                    p.world[side + "Pleat"][0].y -= 5 * close
                for part in ("Coat", "Rags", "Pleat"):
                    fold = side + part + "Fold"
                    p.put(
                        fold,
                        q if part == "Rags" else p.world[side + part][1],
                        p.natural(fold) + V((s * 10, -10 if s > 0 else -5, -4)) * close,
                    )
    if name == "Walk":
        slide = 23
    elif name == "Cast_W":
        slide = brace * (170 + 119 * smooth(ramp(2, 5, f)))

    if slide:
        if "Rod" not in p.world:
            p.put("Rod", p.world["R_Hand"][1])
            p.put("Tags", p.world["R_Hand"][1])
        for label in ("Rod", "Tags"):
            if label not in p.world:
                p.put(label, p.world["R_Hand"][1])
            p.world[label][0].xyz += rod @ V((0, 0, slide))
        grip += rod @ V((0, 0, slide))
    if cloth and name in ("Attack", "Cast_W", "Cast_R", "Cast_Q"):
        # Swing about the lantern pin in world space. Keep the yaw of
        # the shackle while the shaft turns underneath it.
        q = p.world["Rod"][1]
        gravity = V((0, 0, -1))
        down = (q @ V((0, 1, 0))).rotation_difference(gravity) @ q
        lag = 12 * sin(0.9 * f) * sin(pi * f / LENGTHS[name])
        tag = p.world.get("Tags", (None, q))[1]
        p.put(
            "Tags",
            tag.slerp(
                rx(lag) @ down,
                smooth(
                    ramp(
                        0,
                        18,
                        (abs(pitch) + abs(cant))
                        if name != "Cast_R"
                        else 22 * ramp(0.62, 0.85, overhead),
                    )
                ),
            ),
        )
    if name == "Death":
        fall(p, f, grip, rod)
    return p


def relax_cloth(name, f):
    return max(
        1 - smooth(ramp(0, 2, f)), smooth(ramp(LENGTHS[name] - 4, LENGTHS[name], f))
    )


def drape(p, name, f, cloth):
    # Follow the back down to the belt, then let the fringe settle after it.
    cycle = name in ("Idle", "Walk")
    prev = (f - 3) % LENGTHS[name] if cycle else max(0, f - 3)
    old = targets(name, prev)
    now = targets(name, f)
    lag = 1 if cycle else 1 - smooth(ramp(LENGTHS[name] - 5, LENGTHS[name], f))
    bend = (old[3] - now[3]) * lag
    sway = (old[5] - now[5]) * lag
    if not cloth:
        bend = sway = 0
    flare = 0
    if name == "Cast_R":
        t = f - R_CONTACT
        flare = smooth(ramp(-1, 3, t)) * (1 - smooth(ramp(3, 13, t)))

    belt, hips = p.world["Pelvis"]
    # The cut and resting pitch of the travelling panels belong to the
    # stride. Compare that same garment before and after the delayed sway.
    for side, s in (*SIDES, ("C_", 0)):
        at = p.world[side + "Drape"][0]
        hem = belt + hips @ V((s * 85, 74, 46))
        # The mantle streams back as the hips drop. Send the split hems
        # out to either side, leaving the central seam free of the boots.
        if name.startswith("Knock") or name == "Cast_E" or name == "Death":
            hem.y += (
                5 if name == "Knock_3" else 47 if name.startswith("Knock") else 62
            ) * (1 - relax_cloth(name, f))
        if name == "Cast_E":
            hem.z += 65 * sin(pi * ramp(2, 7, f)) ** 2
        if name == "Walk":
            hem.y += 21 + (11 * sin(pi * (f - 1) / 6) if cloth else 0)
            if cloth:
                hem.x += 15 * sin((f - 2) * pi / 12)
        hem += flare * V((s * 24, 61, 72))
        if name == "Cast_R":
            # Keep the heavy central tails down over the open stance.
            hem.y += 16 * smooth(ramp(10, 13, f)) * smooth(ramp(16, 13, f))
            hem.y += 12 * smooth(ramp(22, 25, f)) * smooth(ramp(30, 26, f))
            hem.z -= (145 - 36 * abs(s)) * (
                0.8 * flare + 0.2 * smooth(ramp(9, 13, f)) * smooth(ramp(34, 24, f))
            )
        q = V((0, 13, -175)).rotation_difference(hem - at)
        follow = (
            0.41
            if name == "Walk"
            else 0.66
            if cycle
            else (
                1
                - smooth(ramp(0, 2, f))
                + smooth(ramp(LENGTHS[name] - 3, LENGTHS[name], f))
            )
            * 0.66
        )
        chest = p.world["Chest"][1]
        p.put(side + "Drape", q.slerp(chest, follow) @ rx(0.024 * bend), at)

        tail = side + "Fringe"
        p.put(
            tail,
            hips.slerp(chest, follow)
            @ turn(
                (13 + 10 * sin(pi * (f - 2) / 6) if name == "Walk" else 0)
                + 0.08 * bend
                + 35 * flare,
                (
                    -6 * sin((f - 3) * pi / 12)
                    if name == "Walk" and cloth
                    else -s * 18 * flare
                ),
                0.08 * sway,
            ),
            hem.lerp(at + p.world[side + "Drape"][1] @ V((0, 13, -175)), follow),
        )
        if name == "Idle":
            p.put(
                tail,
                p.world[tail][1]
                @ turn(3 * sin((f - 3) * pi / 36), 3 * cos((f - 3) * pi / 36), 0),
                p.world[tail][0],
            )
        if name == "Walk":
            swing = sin((f - 2.6) * pi / 12)
            tip = turn(9 + 15 * sin((f - 4.5) * pi / 6), -4.6 * swing, 0)
        elif name == "Idle":
            tip = turn(4 * sin((f - 3) * pi / 36), 6 * cos((f - 3) * pi / 36), 0)
        else:
            tip = turn(4 + 0.07 * bend - 10 * flare, -s * flare * 6, 0)
        p.put(side + "TipCloth", p.world[tail][1] @ tip)
        if not s:
            continue
        drag = 0
        if name == "Walk":
            phase = f + 12 * (s < 0)
            thigh = p.world[side + "Thigh"][1]
            shin = p.world[side + "Shin"][1]
            knee = p.world[side + "Shin"][0]
            lagged = cos((phase - (2 if cloth else 0)) * pi / 12)
            coat = thigh.slerp(rx(-9 - 18 * lagged), 0.19)
            p.put(side + "Coat", coat)
            # Gravity draws the panel back onto the supporting thigh.
            p.world[side + "Coat"][0].y += 16 * sin(pi * ramp(0, 14, phase % 24)) ** 2
            p.put(side + "Pleat", coat.slerp(shin, 0.5), knee)
            p.put(side + "Rags", shin.slerp(rx(16 - 12 * lagged), 0.15), knee)
            continue
        q = p.world[side + "Shin"][1]
        # As the belt rises or the knee takes the load, take up slack
        # at the waist without moving the ragged hem with it.
        if name in ("Hit", "Cast_Q", "Knock_3"):
            p.world[side + "Coat"][0].y += (
                8.5 if name in ("Cast_Q", "Knock_3") else 5.5
            ) * (1 - relax_cloth(name, f))
        if name in ("Cast_Q", "Knock_3") and s > 0:
            p.world[side + "Coat"][0].z -= 1.1 * (1 - relax_cloth(name, f))
        if name in ("Attack", "Cast_E") and s > 0:
            # Take the slack down the loaded thigh, leaving the hem free.
            settle = V((0, 7, -7)) if name == "Cast_E" else V((0, 4, -3))
            p.world[side + "Coat"][0].xyz += settle * (1 - relax_cloth(name, f))
        if name == "Cast_E" and s < 0:
            p.world[side + "Coat"][0].y += 3 * (1 - relax_cloth(name, f))
        if name == "Idle":
            p.world[side + "Coat"][0].y += 2.5 * sin(pi * f / LENGTHS[name]) ** 2
        p.put(
            side + "Rags",
            q @ turn(drag + 0.04 * bend, 0.025 * sway - s * 22 * flare, 0),
        )
    p.put("Rod", p.world["R_Hand"][1])
    # The tag ring hangs from a pin. Its swing dies away after the strike.
    if cycle:
        swing = (8 if name == "Walk" else 12) * sin(
            tau
            * (f if name == "Walk" else f - 3)
            / LENGTHS[name]
            * (2 if name == "Walk" else 1)
        )
    else:
        phase = max(0, f - RELEASE[name] + 1)
        swing = (
            10
            * sin(phase * 0.85)
            * (1 - smooth(ramp(0, min(15, LENGTHS[name] - RELEASE[name]), phase)))
            if phase and name != "Death"
            else 0
        )
    if name == "Walk":
        sway += 126 * sin(pi * ramp(7, 15, f)) ** 2
    p.put(
        "Tags",
        p.world["Rod"][1]
        @ turn(
            0.24 * bend + swing, 0.17 * sway + (0.7 * swing if name == "Idle" else 0), 0
        ),
    )


def fall(p, f, grip, rod):
    if f < 4:
        return
    import bpy
    from check_sabran import coords

    # Roll onto one shoulder. The train comes down under the back.
    for side, s in (*SIDES, ("C_", 0)):
        k = smooth(ramp(12, 18, f))
        chest = p.world["Chest"][1]
        for part in ("Drape", "Fringe"):
            key = side + part
            q = p.world.get(key, (None, chest))[1]
            p.put(
                key,
                q.slerp(chest, k)
                @ rx((-5 if part == "Drape" else 38) * sin(pi * ramp(6, 12, f)) ** 2),
                p.world[side + "Drape"][0]
                + p.world[side + "Drape"][1] @ V((0, 13, -175))
                if part == "Fringe"
                else p.world[key][0],
            )
            if part == "Fringe":
                p.world[key][0].y += (
                    155 * smooth(ramp(8, 12, f))
                    - 20 * smooth(ramp(15, 18, f))
                    - 20 * smooth(ramp(13, 21, f))
                )
                p.world[key][0].z += (
                    25 * smooth(ramp(12, 18, f)) + 20 * sin(pi * ramp(8, 12, f)) ** 2
                )
                follow = smooth(ramp(5, 8, f)) * smooth(ramp(13, 10, f))
                tip = side + "TipCloth"
                pos, rot = p.world.get(tip, (p.natural(tip), q))
                p.put(
                    tip,
                    rot,
                    pos.lerp(p.natural(tip), follow)
                    + V((0, 0, 46)) * sin(pi * ramp(10, 17, f)) ** 2,
                )
    settle = smooth(ramp(14, 18, f))
    # The loose cuffs flatten across the shin after the knees fall out.
    for side, _ in SIDES:
        p.folds[side + "Rags"] = (1 - 0.06 * settle, 1, 1 - 0.19 * settle)
        p.world[side + "Seam"][0].z += (31 if side == "L_" else 17) * settle
        if side == "R_":
            p.world[side + "Seam"][0].z += 19 * sin(pi * ramp(11, 17, f)) ** 2
    for side, s in SIDES:
        tuck = 0.90 * smooth(ramp(15, 21, f)) + 0.10 * smooth(ramp(21, 32, f))
        for part in ("Coat", "Rags", "Pleat"):
            key = side + part + "Fold"
            p.put(
                key,
                p.world[side + part][1],
                p.natural(key) + V((-20 * s, -23, -111 if s > 0 else -121)) * tuck,
            )
        # Break the hem around the shins, with the loose edges on the ground.
        for key, dx, dz in (("Inside", -29, -83), ("Edge", 22, -79)):
            link = side + "Rags" + key
            p.put(
                link,
                p.world[side + "Rags"][1],
                p.natural(link) + V((dx * s, 0, dz)) * tuck,
            )
    pos, q = p.world["R_Rags"]
    p.put("R_Rags", rx(-3 * settle) @ q, pos + V((0, 0, 2 * settle)))
    p.apply(bpy.data.objects["SabranRig"])
    bpy.context.view_layer.update()
    ground = coords(bpy.data.objects["Sexton"])[:, 2].min() * 1000
    dz = max(0, 1.2 + sin(pi * ramp(22, 26, f)) - ground)
    for pos, q in p.world.values():
        pos.z += dz
    if f > 6:
        grip = V(
            (
                sample(
                    {
                        0: (-225,),
                        6: (-166,),
                        10: (-364,),
                        15: (-595,),
                        18: (-664,),
                        22: (-682,),
                    },
                    f,
                )[0],
                sample(
                    {
                        0: (0,),
                        6: (-100,),
                        10: (-45,),
                        15: (135,),
                        18: (237,),
                        22: (260,),
                    },
                    f,
                )[0],
                sample(
                    {
                        0: (610,),
                        10: (345,),
                        13: (328,),
                        15: (250,),
                        16: (176,),
                        18: (74,),
                        20: (105,),
                        22: (68,),
                    },
                    f,
                )[0],
            )
        )
        grip.z = (
            max(grip.z, HEEL * (rod @ V((0, 0, 1))).z + 10)
            + 15 * sin(pi * ramp(15, 18, f)) ** 2
        )
        q = (
            rod
            @ rz(-88 * smooth(ramp(6, 23, f)))
            @ Matrix(((0, 0, -1), (1, 0, 0), (0, -1, 0))).to_quaternion()
        )

        p.put("Rod", q, grip)
        p.put("Tags", q)


def sample_times(name):
    # The staff is planted through the approach on Q and the withdrawal
    # on the third knock. Sample the rapid wrist turns inside those holds.
    if name == "Cast_Q":
        return (
            [i / 24 for i in range(48)]
            + [i / 4 for i in range(8, 16)]
            + [i / 16 for i in range(64, 128)]
            + [i / 12 for i in range(96, 132)]
            + [i / 8 for i in range(88, 161)]
        )
    if name == "Knock_3":
        return (
            [i / 24 for i in range(48)]
            + [i / 3 for i in range(6, 18)]
            + [6 + i / 9 for i in range(54)]
            + [i / 9 for i in range(108, 145)]
        )
    if name == "Death":
        return [i / 6 for i in range(90)] + list(range(15, 33))
    if name == "Hit":
        return [i / 12 for i in range(12)] + [i / 4 for i in range(4, 41)]
    if name.startswith("Knock"):
        return [i / 12 for i in range(24)] + [i / 3 for i in range(6, 49)]
    if name == "Walk":
        return [i / 4 for i in range(97)]
    # Solve both wrists through the lift and plunge. The deep knee bend
    # and the push back to standing need extra samples to pin the soles.
    if name == "Cast_R":
        return (
            [i / 24 for i in range(48)]
            + [i / 4 for i in range(8, 4 * R_APEX + 1)]
            + [R_DRIVE + i / 18 for i in range(54)]
            + [R_CONTACT + i / 3 for i in range(51)]
            + [R_CONTACT + 17 + i / 2 for i in range(8)]
            + [R_CONTACT + i for i in range(21, 25)]
            + [R_CONTACT + 25 + i / 4 for i in range(13)]
        )
    # Resolve the pull against the stationary shoe throughout the crouch.
    if name == "Cast_E":
        return [i / 12 for i in range(24)] + [i / 5 for i in range(10, 121)]
    # Sample the rapid wrist turn on the draw.
    if name == "Cast_W":
        return (
            [i / 16 for i in range(16)]
            + [i / 6 for i in range(6, 18)]
            + [i / 24 for i in range(72, 96)]
            + [i / 6 for i in range(24, 109)]
        )
    if name == "Attack":
        return [i / 6 for i in range(6 * LENGTHS[name] + 1)]
    return range(LENGTHS[name] + 1)


def clips(cloth=False):
    return {
        name: [pose(name, f, cloth) for f in sample_times(name)] for name in LENGTHS
    }
