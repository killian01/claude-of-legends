"""Key Ashvyn's actions in coordinated NLA tracks, including his equipment."""

import math
from math import cos, pi, sin, tau

import bpy
import numpy as np
from ashvyn_capture import sample
from mathutils import Euler, Matrix, Quaternion
from mathutils import Vector as V

X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
I = Quaternion()
# Number of intervals, inclusive of one extra key at the loop seam.
CLIPS = {
    "Nightbow": 32,
    "Idle": 48,
    "Walk": 32,
    "Run": 20,
    "Hit": 12,
    "Cast_Q": 22,
    "Cast_W": 16,
    "Cast_E": 26,
    "Cast_R": 40,
    "Death": 58,
}
RELEASE = {"Nightbow": 19, "Cast_Q": 10, "Cast_E": 14, "Cast_R": 25}


# The instant the draw fingers wrap around the unflexed string.
HOOK = {"Nightbow": 6, "Cast_Q": 3, "Cast_E": 4, "Cast_R": 7}


def ease(t):
    t = max(0, min(t, 1))
    return t * t * (3 - 2 * t)


def basis(forward, up):
    x = forward.normalized()
    y = up.cross(x).normalized()
    return Matrix((x, y, x.cross(y))).transposed().to_quaternion()


def bend(start, goal, pole, a, b):
    axis = goal - start
    d = max(abs(a - b) + 0.002, min(axis.length, a + b - 0.0004))
    axis.normalize()
    along = (d * d + a * a - b * b) / (2 * d)
    to_pole = pole - axis * pole.dot(axis)
    return start + axis * along + to_pole.normalized() * math.sqrt(
        max(0, a * a - along * along)
    ), start + axis * d


class Pose:
    """World-space solve. Convert each target to its parent's local rest basis."""

    def __init__(self, rig):
        self.rig = rig
        self.bones = rig.data.bones
        self.q = {}
        self.p = {}
        self.previous = {}

    def put(self, name, rotation=None):
        b = self.bones[name]
        parent = b.parent
        if parent:
            delta = self.q[parent.name]
            head = self.p[parent.name] + delta @ (b.head_local - parent.head_local)
        else:
            delta = I
            head = b.head_local.copy()
        if rotation is None:
            rotation = delta
        self.q[name] = rotation
        self.p[name] = head
        rest = b.matrix_local.to_quaternion()
        q = rest.inverted() @ delta.inverted() @ rotation @ rest
        q.normalize()
        if name in self.previous and self.previous[name].dot(q) < 0:
            q.negate()
        self.previous[name] = q
        self.rig.pose.bones[name].rotation_quaternion = q
        return head

    def chain(self, a, b, c, goal, pole, distal, twist=0):
        start = self.put(a)
        upper, lower = self.bones[a], self.bones[b]
        joint, end = bend(start, goal, pole, upper.length, lower.length)
        self.put(
            a, (upper.tail_local - upper.head_local).rotation_difference(joint - start)
        )
        swing = (lower.tail_local - lower.head_local).rotation_difference(end - joint)
        if twist:
            # Share pronation between radius/ulna and wrist, keeping the
            # forearm axis fixed and the thumb on the high side of the grip.
            axis = (end - joint).normalized()

            def radial(q):
                v = q @ (-Y)
                return (v - axis * v.dot(axis)).normalized()

            u, v = radial(swing), radial(distal)
            roll = math.atan2(axis.dot(u.cross(v)), u.dot(v))
            swing = Quaternion(axis, roll * twist) @ swing
        self.put(b, swing)
        return self.put(c, distal)

    def arm(self, side, goal, pole, frame, close):
        sign = 1 if side == ".L" else -1
        hand = self.bones["Hand" + side]
        source = basis(hand.tail_local - hand.head_local, -Y)
        # Preserve the pose-space grip, but limit wrist extension relative
        # to the solved forearm. Transport the bow by exactly the same swing.
        start = self.put("UpperArm" + side)
        joint, end = bend(
            start,
            goal,
            pole,
            self.bones["UpperArm" + side].length,
            self.bones["Forearm" + side].length,
        )
        delta = (frame @ X).rotation_difference(end - joint)
        limit = 0.38 if side == ".L" else 0.33
        correction = I.slerp(delta, max(0, 1 - limit / max(0.001, delta.angle)))
        frame = correction @ frame
        palm = frame @ source.inverted()
        wrist = self.chain(
            "UpperArm" + side, "Forearm" + side, "Hand" + side, goal, pole, palm, 0.52
        )
        proximal = palm @ Quaternion(Y, sign * (0.18 + 0.57 * close))
        self.put("Fingers" + side, proximal)
        self.put("Tips" + side, proximal @ Quaternion(Y, sign * (0.12 + 0.85 * close)))
        self.put(
            "Thumb" + side,
            palm @ Quaternion(X, 0.29 * close) @ Quaternion(Y, -sign * 0.18 * close),
        )
        # Contact in the moving palm frame, between the thumb and fingers.
        return correction, wrist + frame @ V(
            (
                0.076 if sign > 0 else 0.111,
                -sign * (0.041 if sign > 0 else 0.028),
                0.005,
            )
        )

    def contact(self, side, target, pole, frame, close):
        # Invert the offset *after* limiting wrist bend. Otherwise the
        # fingertips can slide several centimetres as the elbow changes side.
        offset = V((0.076, -0.041, 0.005) if side == ".L" else (0.111, 0.028, 0.005))
        wrist = target - frame @ offset
        for _ in range(14):
            correction, point = self.arm(side, wrist, pole, frame, close)
            if (point - target).length < 0.00001:
                break
            wrist = target - (correction @ frame) @ offset
        return point

    def key(self, f):
        for p in self.rig.pose.bones:
            # Unposed joints (e.g. the extra hem segments) follow their parent.
            # Never carry the last local rotation over from another clip.
            if p.name not in self.q:
                p.rotation_quaternion.identity()
            p.keyframe_insert("rotation_quaternion", frame=f, group=p.name)
        self.rig.pose.bones["Root"].keyframe_insert("location", frame=f, group="Root")


def translate(pose, shift):
    pose.put("Root", I)
    pose.p["Root"] += shift
    pose.rig.pose.bones["Root"].location = (
        pose.bones["Root"].matrix_local.to_quaternion().inverted() @ shift
    )


def soles(body, rig):
    result = {}
    for sign, side in [(1, ".L"), (-1, ".R")]:
        ankle = rig.data.bones["Foot" + side].head_local
        result[side] = np.array(
            [
                v.co - ankle
                for v in body.data.vertices
                if v.co.z < 0.12 and sign * v.co.x > 0
            ]
        )
    return result


def step(frames, phase, running, sign, sole):
    # Mirror the same lead step to remove the casting stance of the source.
    # Only the swing is free. During support the foot moves backwards by
    # the exact distance the root will travel in the game.
    period = len(frames) - 1
    t = phase * period
    pos, _ = sample(frames, t)
    foot = pos["LeftFoot"]
    toe = pos["LeftToeBase"] - foot
    raw = math.atan2(-toe.z, -toe.y) - 0.68
    speed = 3.7 if running else 1.42
    stride = speed * CLIPS["Run" if running else "Walk"] / 24
    land, off, mid = (7.65, 13.8, 10.1) if running else (9.8, 27.5, 17.3)
    weight = ease((t - land + 2) / 2) * ease((off + 2 - t) / 2)
    travel = (
        (foot.y - pos["Hips"].y)
        * stride
        / (frames[0][0]["Hips"].y - frames[-1][0]["Hips"].y)
    )
    # Roll onto the toe for takeoff. The ankle follows an arc about the toe.
    roll = 0.81 * raw
    flat = ease((t - land + 1.25) / 1.8) * ease(
        (off - t - 0.1) / (2.9 if running else 5.8)
    )
    roll *= 1 - flat
    q = Quaternion(Z, -sign * 0.145) @ Quaternion(X, roll)
    minimum = -float(np.min(sole @ np.asarray(q.to_matrix()[2])))
    pivot = V((0.045 * sign, -0.218, -0.127))
    offset = (Quaternion(Z, -sign * 0.145) @ pivot - q @ pivot) if roll > 0 else V()
    y = (1 - weight) * travel + weight * ((t - mid) * stride / period + offset.y)
    clearance = max(0, (foot.z - 0.105) * 1.12 - max(0, minimum - 0.133))
    z = minimum + (1 - weight) * clearance
    x = sign * (
        (0.085 if running else 0.108) + (0.032 if running else 0.022) * (1 - weight)
    )
    return V((x + offset.x * weight, y - 0.036, z)), q


def run_torso(pose, frames, u):
    """Align the shield runner's shoulder sweep with the existing footfalls."""
    # The clips start on different parts of the stride. The left leg reaches
    # full extension at frame 5 here, just after frame 3 in the FBX.
    t = (u - 0.071) % 1
    points, rotations = sample(frames, t * (len(frames) - 1))
    spine = rotations["Spine1"].to_euler("XYZ")
    chest = rotations["Spine2"].to_euler("XYZ")
    head = rotations["Head"].to_euler("XYZ")
    # Forward is -Y. Positive X flexes the torso over the supporting leg.
    # Bias the deep charge toward an archer's more upright posture.
    back = Euler((spine.x - 0.32, 0.68 * spine.y, 0.57 * spine.z)).to_quaternion()
    ribs = Euler((chest.x - 0.235, 0.65 * chest.y, 0.78 * chest.z)).to_quaternion()
    pose.put("Spine", back)
    pose.put("Chest", ribs)
    pose.put(
        "Head",
        Euler(
            (
                head.x - 0.116,
                head.y * 0.66 + 0.09 * chest.y,
                head.z * 0.66 + 0.13 * chest.z,
            )
        ).to_quaternion(),
    )

    shoulders = points["LeftArm"] - points["RightArm"]
    sweep = math.atan2(shoulders.y, shoulders.x)
    rise = math.atan2(shoulders.z, shoulders.xy.length)
    for side, sign in ((".L", 1), (".R", -1)):
        # Elevation and protraction happen at the collarbone, not the neck.
        roll = -0.86 * rise + 0.038 * sign
        yaw = 0.95 * sweep - 0.072 * sign
        pose.put("Clavicle" + side, Euler((chest.x - 0.235, roll, yaw)).to_quaternion())
        # The lower folds trail the shoulder, reducing the turn at each joint.
        wave = 2 * tau * u - 0.47 * sign
        cape = Euler(
            (0.68 + 0.079 * sin(wave - 0.3), 0.44 * chest.y, 0.46 * chest.z)
        ).to_quaternion()
        hem = Euler(
            (0.84 + 0.11 * sin(wave - 1.46), 0.065 * sin(tau * u - 0.7), 0.18 * chest.z)
        ).to_quaternion()
        pose.put("Cape" + side, cape)
        pose.put("Hem" + side, hem)
        pose.put("Train" + side, hem @ Quaternion(X, 0.10 + 0.105 * sin(wave - 2.55)))
    return points


def run_arms(pose, points, u):
    # Keep the elbow flexed through the backswing. Transfer the left arm's
    # timing from the capture, limiting its reach to clear the bowstring.
    arm = (points["LeftForeArm"] - points["LeftArm"]).normalized()
    forearm = (points["LeftHand"] - points["LeftForeArm"]).normalized()
    swing = (arm.y - 0.22) / 0.76
    carry = (forearm.y + 0.32) / 0.57
    upper = V(
        (0.60 + 0.07 * swing, 0.11 + 0.58 * swing, -0.82 + 0.22 * swing)
    ).normalized()
    lower = V(
        (0.44 + 0.13 * carry, -0.87 + 0.18 * carry, -0.32 - 0.40 * carry)
    ).normalized()
    shoulder = pose.put("UpperArm.L")
    wrist = (
        shoulder
        + upper * pose.bones["UpperArm.L"].length
        + lower * pose.bones["Forearm.L"].length
    )
    bow = Euler(
        (-0.024 + 0.05 * sin(tau * u), 0.29 + 0.31 * carry, -1.59 + 0.045 * swing)
    ).to_quaternion()
    follow, grip = pose.arm(".L", wrist, upper, bow @ Quaternion(Z, 0.39), 1)
    # Drive the free elbow across the opposite hip. The wrist catches up
    # after the upper arm and rises toward the sternum on the forward beat.
    shoulder = pose.put("UpperArm.R")
    phase = tau * u
    pump = cos(phase - 1.90)
    drive = cos(phase - 2.22)
    upper_angle = 0.96 * pump - 0.15
    lower_angle = 1.65 + 0.71 * drive
    upper = V(
        (-0.545 + 0.215 * pump, -sin(upper_angle), -cos(upper_angle))
    ).normalized()
    lower = V(
        (0.056 + 0.255 * drive, -sin(lower_angle), -cos(lower_angle))
    ).normalized()
    wrist = (
        shoulder
        + upper * pose.bones["UpperArm.R"].length
        + lower * pose.bones["Forearm.R"].length
    )
    palm = Quaternion(Z, -1.38 + 0.17 * drive) @ Quaternion(Y, 1.58 - lower_angle)
    _, nock = pose.arm(".R", wrist, upper, palm, 0.62)
    return grip, nock, follow @ bow, 0


def locomotion(pose, captures, k, name, sole):
    running = name == "Run"
    frames = captures[name]
    period = len(frames) - 1
    u = (k / CLIPS[name]) % 1
    p, _ = sample(frames, period * u)
    opposite, _ = sample(frames, period * ((u + 0.5) % 1))
    phase = tau * u
    # Shoulders counter the pelvis. Lead with the unarmed arm while keeping
    # the heavy bow low and outside the foot path.
    lead = cos(phase - (1.66 if running else 1.41))
    sway = cos(phase - 3.18)
    pelvis = Quaternion(Z, -0.136 * lead) @ Quaternion(Y, 0.036 * sway)
    ankles = {}
    shift = V(
        (
            0.036 * sway if running else 0.055 * sway,
            -0.012,
            ((p["Hips"].z + opposite["Hips"].z) / 2 - 0.96) * 1.1
            - (0.034 if running else 0.02)
            - (
                0.0 if running else 0.038 * math.exp(-(((u % 0.5 - 0.26) / 0.092) ** 2))
            ),
        )
    )
    for i, side in enumerate((".L", ".R")):
        ankles[side] = step(frames, (u + 0.5 * i) % 1, running, 1 - 2 * i, sole[side])
        hip = pose.bones["Pelvis"].head_local
        thigh = pose.bones["Thigh" + side]
        upper = hip + pelvis @ (thigh.head_local - hip)
        delta = ankles[side][0] - upper - shift
        reach = thigh.length + pose.bones["Shin" + side].length - 0.003
        shift.z = min(
            shift.z,
            ankles[side][0].z
            + math.sqrt(max(0.01, reach**2 - delta.x**2 - delta.y**2))
            - upper.z,
        )
    translate(pose, shift)
    pose.put("Pelvis", pelvis)
    if running:
        points = run_torso(pose, captures["RunUpper"], u)
    else:
        chest = Quaternion(Z, 0.172 * lead - 0.08) @ Quaternion(X, -0.11)
        pose.put("Spine", pelvis.slerp(chest, 0.52))
        pose.put("Chest", chest)
        pose.put(
            "Head", Quaternion(Z, 0.038 * lead) @ Quaternion(X, -0.11 * 0.18 - 0.035)
        )
    pose.put(
        "Sash",
        Quaternion(X, -0.48 if running else -0.28) @ Quaternion(Y, 0.12 * sin(phase)),
    )
    for i, side in enumerate((".L", ".R")):
        sign = 1 - 2 * i
        goal, foot_q = ankles[side]
        pose.chain(
            "Thigh" + side,
            "Shin" + side,
            "Foot" + side,
            goal,
            V((sign * 0.1, -1, 0)),
            foot_q,
        )
        if not running:
            pose.put("Clavicle" + side, chest)
            ripple = 0.064 * sin(2 * phase - 0.65 * sign)
            cape = Quaternion(X, 0.285 + ripple) @ Quaternion(Y, 0.065 * sin(phase))
            pose.put("Cape" + side, cape)
            pose.put(
                "Hem" + side, cape @ Quaternion(X, 0.15 + 0.1 * sin(2 * phase - 1.6))
            )
    if running:
        return run_arms(pose, points, u)
    pump = cos(phase - 1.7)
    bow_q = (
        Quaternion(Z, -1.48 + 0.032 * pump)
        @ Quaternion(Y, 0.39)
        @ Quaternion(X, 0.022 * sin(phase))
    )
    left = V((0.596, -0.33 + 0.096 * pump, 1.29 - 0.056 * pump)) + shift
    # Keep a bent elbow through the backswing. The forearm
    # continues its arc a little later than the upper arm.
    shoulder = pose.put("UpperArm.R")
    upper_angle = 0.47 * pump - 0.04
    lower_angle = 0.54 + 0.54 * cos(phase - 1.97)
    upper = V((-0.29, -sin(upper_angle), -cos(upper_angle))).normalized()
    lower = V((0.145 * pump - 0.084, -sin(lower_angle), -cos(lower_angle))).normalized()
    right = (
        shoulder
        + upper * pose.bones["UpperArm.R"].length
        + lower * pose.bones["Forearm.R"].length
    )
    _, grip = pose.arm(
        ".L", left, V((0.26, 0.94, -0.45)), bow_q @ Quaternion(Y, 0.38), 1
    )
    _, nock = pose.arm(
        ".R",
        right,
        upper,
        Quaternion(Z, -1.46) @ Quaternion(Y, 1.59 - lower_angle),
        0.27,
    )
    return grip, nock, bow_q, 0


DROP = 8


def collapse(pose, frames, k):
    # Compress the stagger, leave time on the knees, then accelerate into
    # the second impact. The last eight frames hold the settled pose.
    t = float(
        np.interp(
            k, [0, 6, 12, 20, 28, 35, 40, 50, 58], [0, 12, 25, 40, 55, 71, 80, 110, 110]
        )
    )
    p, q = sample(frames, t)
    blend = ease(k / 6)
    hip = p["Hips"] - frames[0][0]["Hips"]
    shift = V((1.06 * hip.x, 1.09 * hip.y, 1.12 * hip.z))
    translate(pose, shift)
    for target, source in [
        ("Pelvis", "Hips"),
        ("Spine", "Spine1"),
        ("Chest", "Spine2"),
        ("Head", "Head"),
    ]:
        rotation = I.slerp(q[source], blend)
        # His skull is larger than the actor's. Ease out of the neck bend
        # to land on the ribs, with the face turned away from the floor.
        settle = ease((k - 31) / 6)
        final_pitch = {"Pelvis": 1.54, "Spine": 1.48, "Chest": 1.613, "Head": 1.635}
        rotation = rotation.slerp(Quaternion(X, final_pitch[target]), settle)
        if target == "Head":
            rotation = rotation @ Quaternion(
                Z, 0.22 * (1 - blend) + 1.07 * ease((k - 29) / 7)
            )
        pose.put(target, rotation)
    down = ease((k - 19) / 15)
    pose.put("Sash", Quaternion(X, -1.08 * ease(k / 17) - 0.643 * down))
    for sign, side, src in [(1, ".L", "Left"), (-1, ".R", "Right")]:
        clavicle = pose.q["Chest"]
        pose.put("Clavicle" + side, clavicle)
        cloth = Quaternion(
            X,
            0.24 * ease(k / 12)
            + 0.57 * ease((k - 10) / 10)
            + 0.77 * ease((k - 23) / 12)
            + 0.18
            * sin((k - 34) * 0.48)
            * ease((k - 30) / 6)
            * (1 - ease((k - 35) / 12)),
        )
        pose.put("Cape" + side, cloth)
        hem = cloth @ Quaternion(
            X, 0.32 * ease(k / 16) * (1 - down) - 0.126 * ease((k - 33) / 10)
        )
        pose.put("Hem" + side, hem)
        pose.put("Train" + side, hem @ Quaternion(X, -0.53 * ease((k - 36) / 11)))
        for part, start, end in (("Thigh", "UpLeg", "Leg"), ("Shin", "Leg", "Foot")):
            b = pose.bones[part + side]
            direction = p[src + end] - p[src + start]
            rot = (b.tail_local - b.head_local).rotation_difference(direction)
            # Dampen the heel kick after impact and let the shins settle.
            sink = ease((k - 31) / 6)
            yaw = -sign * (0.16 if part == "Thigh" else 0.28)
            pitch = (
                1.457
                if part == "Thigh"
                else 1.395 + 0.26 * ease((k - 32) / 6) * (1 - ease((k - 38) / 6))
            )
            relaxed = Quaternion(Z, yaw) @ Quaternion(X, pitch)
            pose.put(
                part + side,
                I.slerp(rot, blend).slerp(
                    relaxed, sink * (0.74 + 0.26 * ease((k - 37) / 10))
                ),
            )
        pose.put(
            "Foot" + side,
            I.slerp(q[src + "Foot"], blend).slerp(
                Quaternion(Z, -sign * 0.44) @ Quaternion(X, 2.74), ease((k - 32) / 10)
            ),
        )
        shoulder = pose.put("UpperArm" + side)
        upper = (p[src + "ForeArm"] - p[src + "Arm"]).normalized()
        lower = (p[src + "Hand"] - p[src + "ForeArm"]).normalized()
        a = pose.bones["UpperArm" + side].length
        b = pose.bones["Forearm" + side].length
        target = shoulder + upper * a + lower * b
        target.x += sign * 0.048
        target.z += 0.078 * ease((k - 27) / 5) * (1 - ease((k - 34) / 7))
        target = target.lerp(
            shoulder + V((0.35 * sign, 0.39 if sign > 0 else 0.28, -0.105)),
            ease((k - 28) / 10),
        )
        start = V((0.465, -0.316, 1.235)) if sign > 0 else V((-0.398, -0.275, 1.235))
        target = start.lerp(target, blend)
        pole = (
            V((0.35 * sign, 0.75, -0.64))
            .lerp(upper, blend * ease((k - 3) / 10) * 0.8)
            .lerp(V((sign, 0.6, -0.29)), ease((k - 25) / 9))
        )
        if sign > 0:
            bow_q = CARRY_Q.slerp(
                Quaternion(Z, 0.31) @ Quaternion(X, 0.12), ease(k / DROP)
            )
            lateral = ease(k / DROP)
            target = CARRY.lerp(V((0.77, -0.46, 1.36)) + shift, lateral)
            grip = pose.contact(
                side,
                target,
                LEFT_POLE,
                bow_q @ Quaternion(Z, -0.56) @ Quaternion(Y, 0.18),
                1 - 0.84 * ease((k - DROP + 1) / 4),
            )
            orientation = bow_q
        else:
            _, nock = pose.arm(
                side,
                target,
                pole,
                Quaternion(Z, -0.94) @ Quaternion(Y, 0.27 + 0.91 * blend),
                0.28 - 0.17 * blend,
            )
    return grip, nock, orientation, 0


def loose_bow(k, initial, vertices):
    # The lower limb contacts first, then the handle and opposite tip.
    origin, start = initial
    elapsed = k - DROP
    end = Quaternion(Z, 0.16) @ Quaternion(X, pi / 2)
    q = start.slerp(end, ease(elapsed / 13))
    if elapsed > 13:
        q = q @ Quaternion(
            X, 0.066 * sin(pi * (elapsed - 13) / 4) * (1 - ease((elapsed - 13) / 8))
        )
    grip = origin + V((0.92, -0.57, 0)) * (1 - (1 - min(elapsed / 20, 1)) ** 2)
    floor = -float(np.min(vertices @ np.asarray(q.to_matrix()[2]))) + 0.001
    grip.z = max(floor, origin.z - 0.024 * elapsed - 4.905 * (elapsed / 24) ** 2)
    return grip, q


# The palm can turn about the handle. Steering the bow by the wrist
# correction alone sends the lower hook through the knees during a lift.
CARRY = V((0.505, -0.474, 1.244))
CARRY_Q = Quaternion(Z, 0.13) @ Quaternion(Y, 0.174) @ Quaternion(X, 0.063)
FREE = V((-0.398, -0.275, 1.235))
PALM = Quaternion(Z, -0.94) @ Quaternion(Y, 0.27)
LEFT_POLE = V((0.18, 0.82, -0.80))
RIGHT_POLE = V((-0.90, 0.28, -0.52))


def draw_distance(name):
    return {"Nightbow": 0.338, "Cast_Q": 0.316, "Cast_E": 0.350, "Cast_R": 0.338}[name]


def movement(pose, name, k, duration, rest_nock=None):
    """Feet brace before the draw. Load, loose and settle run on separate clocks."""
    u = k / duration
    hit = sin(pi * u**0.64) ** 3 if name == "Hit" else 0
    jump = sin(pi * u) ** 2 if name == "Cast_W" else 0
    breath = sin(tau * u) if name == "Idle" else 0
    sky, pin, fan = name == "Cast_R", name == "Cast_E", name == "Cast_Q"
    release = RELEASE.get(name)
    catch = load = pull = lift = brace = recoil = loose = lift_head = follow = 0
    level = anchor = 0
    slope = I
    if release:
        hook = HOOK[name]
        after = k - release
        settle = 1 - ease((after - 3) / (duration - release - 3))
        catch = ease(k / hook) * settle
        load = ease(k / (hook + 1)) * (1 - ease((k - hook) / (release - hook)))
        # Reference phases from Archery Australia, Advanced Shooting
        # Technique, pp. 22-24. Raise first, then expand through the back.
        t = (k - hook) / (release - hook)
        level = ease(t / 0.44) * settle
        anchor = ease((t - 0.33) / 0.54) * settle
        pull = (
            0.17 * ease(t / 0.41)
            + 0.77 * ease((t - 0.29) / 0.55)
            + 0.06 * ease((t - 0.73) / 0.27)
        ) * settle
        lift = ease(t / 0.68) * settle
        brace = ease(k / (release * 0.56)) * settle
        lift_head = ease(k / (release * 0.32)) * (
            1 - ease((after - 5) / (duration - release - 5))
        )
        loose = ease(after / 1.75) * settle
        recoil = ease(after / 2.6) * (1 - ease((after - 3) / 5))
        follow = ease((after - 1) / 3) * (
            1 - ease((after - 5) / (duration - release - 5))
        )
        # Tilt the whole shooting plane about the lower trunk for an uphill
        # shot. The front shoulder stays down and the elbow tracks the shaft.
        slope = Quaternion(Y, (-1.052 if sky else 0.095 if pin else 0) * lift)
    # The ultimate sinks through the hips and loads the heels before the
    # short upward drive. Both legs stay bent at the instant of release.
    dip = 0.21 * jump + 0.09 * hit
    dip += 0.037 * load + (0.17 if pin else 0.083 if fan else 0.018) * brace
    if sky:
        sink = ease(k / 16) * (1 - ease((k - 28) / 11))
        drive = ease((k - 20) / 5) * (1 - ease((k - 27) / 6))
        dip = 0.389 * sink - 0.079 * drive + 0.022 * load
    transfer = -0.037 * load + (0.012 + 0.22 * sky) * brace
    shift = V((transfer - 0.074 * jump, (0.012 + 0.076 * sky) * brace, -dip))
    translate(pose, shift)
    pelvis = Quaternion(Z, -0.086 * load + 0.069 * brace)
    pose.put("Pelvis", pelvis)
    lean = (
        -0.34 * jump + 0.36 * hit + 0.045 * breath + 0.075 * load + 0.044 * pin * brace
    )
    bank = -0.11 * hit + 0.041 * load
    twist = -0.114 * load + 0.22 * anchor + 0.18 * hit + 0.063 * recoil
    spine = pelvis.slerp(
        slope @ Quaternion(Z, twist) @ Quaternion(X, lean) @ Quaternion(Y, bank), 0.53
    )
    pose.put("Spine", spine)
    chest = slope @ Quaternion(Z, twist) @ Quaternion(X, lean) @ Quaternion(Y, bank)
    pose.put("Chest", chest)
    gaze = 0.22 + 1.239 * lift_head + 0.25 * jump - 0.17 * hit + 0.045 * breath
    pose.put("Head", slope @ Quaternion(Z, gaze) @ Quaternion(X, -0.04 - 0.22 * hit))
    pose.put("Sash", pelvis @ Quaternion(X, -0.17 * jump - 0.83 * dip))
    for i, side in enumerate((".L", ".R")):
        sign = 1 - 2 * i
        # Move the drawing shoulder around the rib cage. The distinct
        # clavicle arcs let the elbow align without forcing the wrist.
        if i:
            clavicle = (
                chest
                @ Quaternion(Z, 0.44 * level - 0.041 * loose)
                @ Quaternion(Y, 0.148 * level)
            )
        else:
            clavicle = (
                chest @ Quaternion(Z, -0.38 * level) @ Quaternion(Y, -0.033 * level)
            )
        pose.put("Clavicle" + side, clavicle)
        lag = 0.035 * breath + 0.105 * recoil + 0.167 * follow
        cape = pelvis @ Quaternion(
            X, 0.37 * jump + lag + 1.38 * dip + 0.164 * lift * sky * i
        )
        pose.put("Cape" + side, cape)
        hem = cape @ Quaternion(X, 0.095 * follow + 0.12 * jump + 1.02 * dip)
        pose.put("Hem" + side, hem)
        pose.put("Train" + side, hem @ Quaternion(X, 0.086 * follow))
        foot = pose.bones["Foot" + side].head_local.copy()
        foot_q = I
        if jump:
            foot.x += jump * sign * 0.15
            foot.y += jump * sign * 0.24
            if i == 1:
                foot.z += 0.20 * jump
                foot_q = Quaternion(X, 0.44 * jump)
        if sky and i == 0:
            # Take a wide step, plant the lead foot and keep it there
            # until the body has absorbed the kick of the shot.
            step = ease((k - 1) / 8) * (1 - ease((k - 30) / 9))
            foot += V((0.354, -0.138, 0)) * step
            foot.z += 0.089 * sin(pi * step)
            foot_q = Quaternion(Z, 0.70 * step)
        pole = V(
            (
                sign * (0.14 + ((0.82 if not i else 0.16) if sky else 0.41) * brace),
                -1,
                0,
            )
        )
        pose.chain("Thigh" + side, "Shin" + side, "Foot" + side, foot, pole, foot_q)

    # Contact at brace height, then push the handle and pull the nock
    # apart. The hook is solved from the two actual vertices of the bow.
    carry = CARRY + V(
        (0.076 * jump, -0.035 * hit, -0.50 * dip + 0.09 * jump + 0.012 * breath)
    )
    grip_target = carry
    bow_q = CARRY_Q @ Quaternion(Y, 0.20 * hit - 0.22 * jump)
    free = FREE + V((-0.074 * jump, 0, -0.70 * dip + 0.23 * jump))
    if release:
        cant = 0.171 if fan else 0.022 if sky else -0.048 if pin else 0.01
        pre = Quaternion(Z, 0.064) @ Quaternion(Y, 0.24) @ Quaternion(X, 0.06)
        shot = (
            Quaternion(Z, -0.045 if fan else -0.008)
            @ Quaternion(Y, 0.125)
            @ Quaternion(X, cant)
        )
        # Keep pressure through the grip while the fingers open. The
        # upper limb then rolls forward a little as the bow settles.
        bow_q = bow_q.slerp(pre, catch).slerp(shot, level)
        bow_q = slope @ bow_q @ Quaternion(Y, 0.016 * recoil + 0.126 * follow)
        pickup = V((0.494, -0.485, 1.356 - dip))
        # The nock first rises in front of the eyes. It comes in low
        # under the jaw in the last third while the elbow comes around.
        high = V((0.792, -0.403, 0.396)).lerp(
            V(
                (
                    0.864 - 0.022 * fan,
                    -0.237 - 0.080 * fan - 0.026 * sky - 0.018 * pin,
                    0.335,
                )
            ),
            anchor,
        )
        high += V((0.006 * recoil, 0.003 * loose, -0.012 * follow))
        high = pose.p["Chest"] + slope @ high
        grip_target = carry.lerp(pickup, catch).lerp(high, level)
        grip_target.y -= 0.125 * sky * follow
    left_frame = (
        bow_q @ Quaternion(Z, -0.56 + 0.23 * level) @ Quaternion(Y, 0.18 * (1 - level))
    )
    grip = pose.contact(
        ".L",
        grip_target,
        slope @ LEFT_POLE.lerp(V((-0.25, 0.83, -0.39)), level),
        left_frame,
        1,
    )
    if not release:
        _, nock = pose.arm(".R", free, RIGHT_POLE, PALM, 0.28)
        return grip, nock, bow_q, 0

    # Push and pull share one line up to the instant of release.
    # The relaxed hand then follows the neck while the bow stays up.
    resting = grip + bow_q @ rest_nock
    reach = draw_distance(name)
    target = resting - (bow_q @ X) * (reach * pull)
    if loose:
        trail = pose.p["Chest"] + slope @ V((-0.086, -0.306 - 0.019 * fan, 0.454))
        target = target.lerp(trail, loose)
    right_frame = PALM.slerp(slope @ Quaternion(Z, -0.38 + 0.29 * anchor), catch)
    pole = RIGHT_POLE.lerp(V((-0.7, -0.89, 0.47)), catch)
    pole = pole.lerp(V((-0.81, -1, 0.81)), level).lerp(V((-1, -0.40, 0.40)), anchor)
    pole = pole.lerp(V((-1, -0.28, 0.98)), loose)
    pole = slope @ pole
    # Reverse the free hand's neutral contact offset during the reach.
    _, neutral = pose.arm(".R", free, RIGHT_POLE, PALM, 0.28)
    point = neutral.lerp(target, catch)
    close = 0.28 + 0.66 * catch + 0.06 * pull - 0.90 * loose
    nock = pose.contact(".R", point, pole, right_frame, close)
    return grip, nock, bow_q, pull


def spectral_material(name, rgb, power, alpha=1):
    mat = bpy.data.materials.new(name)
    if not mat.use_nodes:
        mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Emission Color"].default_value = (*rgb, 1)
    shader.inputs["Emission Strength"].default_value = power
    shader.inputs["Alpha"].default_value = alpha
    mat.diffuse_color = (*rgb, alpha)
    if alpha < 1:
        mat.surface_render_method = "BLENDED"
    return mat


def arrow(path):
    # Preserve the Tripo silhouette and carved broadhead. Thin the vanes
    # into a spectral tail and let the luminous spine show through.
    bpy.ops.import_scene.gltf(filepath=str(path))
    shell = next(o for o in bpy.context.selected_objects if o.type == "MESH")
    shell.name = shell.data.name = "Eclipse"
    shell.matrix_world = Matrix.Identity(4)
    shell.rotation_mode = "QUATERNION"
    shell.data.transform(Matrix.Rotation(-pi / 2, 4, "Z"))
    for v in shell.data.vertices:
        z = v.co.z + 0.5
        factor = 0.12 + 0.30 * ease((z - 0.11) / 0.09) + 0.54 * ease((z - 0.66) / 0.11)
        v.co = V((v.co.x * factor, v.co.y * factor, z * 1.285))
    shell.data.update()
    shell.data.materials.clear()
    shell.data.materials.append(
        spectral_material("Violet veil", (0.185, 0.001, 1), 1.1, 0.20)
    )
    core = spectral_material("Moonfire", (0.48, 0.18, 1), 5.7)
    fringe = spectral_material("Eclipse wisps", (0.285, 0.002, 1), 3.5)
    curves = bpy.data.curves.new("Filaments", "CURVE")
    curves.dimensions = "3D"
    curves.bevel_depth = 0.0039
    curves.bevel_resolution = 2
    curves.materials.append(core)
    curves.materials.append(fringe)

    def strand(points, index):
        sp = curves.splines.new("POLY")
        sp.material_index = index
        sp.points.add(len(points) - 1)
        for point, (x, y, z, r) in zip(sp.points, points):
            point.co = (x * 0.89, y, z * 1.094, 1)
            point.radius = r

    strand(
        [(0, 0, 0.001, 0.6), (0, 0, 0.84, 1), (0, 0, 1.02, 1.8), (0, 0, 1.196, 0.03)], 0
    )
    for s in (-1, 1):
        strand(
            [
                (
                    s * (0.011 + 0.008 * sin(t * 13)) * sin(t * 15),
                    s * 0.011 * cos(t * 15),
                    0.92 * t,
                    0.89 * sin(pi * t) ** 0.6,
                )
                for t in np.linspace(0, 1, 50)
            ],
            1,
        )
        strand(
            [
                (s * x, 0.008 * sin(z * 23), z, r)
                for x, z, r in [
                    (0, 0.74, 0.03),
                    (0.021, 0.82, 0.62),
                    (0.06, 0.868, 1),
                    (0.086, 0.909, 0.52),
                    (0.071, 0.951, 0.36),
                    (0.048, 0.944, 0.52),
                    (0.046, 0.923, 0.42),
                    (0.062, 0.925, 0.01),
                ]
            ],
            0,
        )
        strand(
            [
                (s * x, -0.008, z, r)
                for x, z, r in [
                    (0, 0.88, 0.1),
                    (0.022, 0.93, 0.9),
                    (0.047, 0.98, 0.5),
                    (0.023, 1.04, 0.8),
                    (0.033, 1.08, 0.3),
                    (0, 1.19, 0.01),
                ]
            ],
            0,
        )
    thread = bpy.data.objects.new("Eclipse | light", curves)
    bpy.context.scene.collection.objects.link(thread)
    bpy.ops.object.select_all(action="DESELECT")
    thread.select_set(True)
    bpy.context.view_layer.objects.active = thread
    bpy.ops.object.convert(target="MESH")
    thread.parent = shell
    return shell


def glow_pass(scene):
    tree = bpy.data.node_groups.new("Spectral light", "CompositorNodeTree")
    scene.compositing_node_group = tree
    tree.interface.new_socket(
        name="Image", in_out="OUTPUT", socket_type="NodeSocketColor"
    )
    layers = tree.nodes.new("CompositorNodeRLayers")
    glare = tree.nodes.new("CompositorNodeGlare")
    glare.inputs["Type"].default_value = "Fog Glow"
    glare.inputs["Threshold"].default_value = 1.3
    glare.inputs["Strength"].default_value = 1.17
    glare.inputs["Size"].default_value = 0.25
    out = tree.nodes.new("NodeGroupOutput")
    layers.location = (-360, 40)
    out.location = (310, 40)
    tree.links.new(layers.outputs["Image"], glare.inputs["Image"])
    tree.links.new(glare.outputs["Image"], out.inputs[0])


def set_transform(obj, p, q, scale, frame):
    obj.location = p
    if q.dot(obj.rotation_quaternion) < 0:
        q.negate()
    obj.rotation_quaternion = q
    obj.scale = scale
    for prop in ("location", "rotation_quaternion", "scale"):
        obj.keyframe_insert(prop, frame=frame)


def animate(rig, weapon, shaft, captures):
    scene = bpy.context.scene
    scene.render.fps = 24
    limb, anchors, rest, flex, cord = weapon
    # Blender's NLA exporter can sample the wrong slot if an object and
    # its shape keys have the same track names. Separate their owners.
    limb.name = "Nightbow | limbs"
    bow = bpy.data.objects.new("Nightbow | grip", None)
    bow.empty_display_size = 0.04
    scene.collection.objects.link(bow)
    limb.parent = bow
    bow.rotation_mode = "QUATERNION"
    strings = []
    for name in ("String upper", "String lower"):
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.0041, depth=1)
        obj = bpy.context.object
        obj.name = name
        obj.data.materials.append(cord)
        obj.rotation_mode = "QUATERNION"
        strings.append(obj)
    echoes = []
    for side in (-1, 1):
        clone = shaft.copy()
        clone.name = "Volley " + str(side)
        scene.collection.objects.link(clone)
        thread = shaft.children[0].copy()
        scene.collection.objects.link(thread)
        thread.parent = clone
        echoes.append(clone)
    sole = soles(scene.objects["Ashvyn"], rig)
    bow_vertices = np.array([v.co for v in rest.data])
    rest_nock = rest.data[anchors[0]].co.lerp(rest.data[anchors[1]].co, 0.455)
    start = 1
    for name, duration in CLIPS.items():
        release = RELEASE.get(name)
        pose = Pose(rig)
        scene.timeline_markers.new(name, frame=start)
        if release:
            scene.timeline_markers.new("Hook " + name, frame=start + HOOK[name])
            scene.timeline_markers.new("Release " + name, frame=start + release)
        for k in range(duration + 1):
            f = start + k
            if name in ("Walk", "Run"):
                grip, nock, bow_q, draw = locomotion(pose, captures, k, name, sole)
            elif name == "Death":
                grip, nock, bow_q, draw = (
                    collapse(pose, captures[name], k)
                    if k
                    else movement(pose, "Idle", 0, 48)
                )
            else:
                grip, nock, bow_q, draw = movement(pose, name, k, duration, rest_nock)
            if name == "Death":
                # Evaluate the actual skinned hem as it lands. The body,
                # string and grip must travel by the same correction.
                bpy.context.view_layer.update()
                body = scene.objects["Ashvyn"].evaluated_get(
                    bpy.context.evaluated_depsgraph_get()
                )
                xyz = np.empty(3 * len(body.data.vertices), dtype=np.float32)
                body.data.vertices.foreach_get("co", xyz)
                correction = Z * (-float(xyz[2::3].min()))
                rig.pose.bones["Root"].location += (
                    pose.bones["Root"].matrix_local.to_quaternion().inverted()
                    @ correction
                )
                grip += correction
                nock += correction
                if k == DROP:
                    drop = (grip.copy(), bow_q.copy())
                elif k > DROP:
                    grip, bow_q = loose_bow(k, drop, bow_vertices)
            pose.key(f)
            set_transform(bow, grip, bow_q.copy(), (1, 1, 1), f)
            # Tip deflection is nonlinear in draw length. Let the
            # branches spring back with the nock, keeping the cord taut.
            tension = 0
            if release:
                extension = draw * draw_distance(name) * (1 - ease((k - release) / 2))
                tension = (extension / 0.495) ** 1.72
            flex.value = tension
            flex.keyframe_insert("value", frame=f)
            ends = [
                grip + bow_q @ rest.data[i].co.lerp(flex.data[i].co, tension)
                for i in anchors
            ]
            relaxed = ends[0].lerp(ends[1], 0.455)
            middle = nock if release and HOOK[name] <= k <= release else relaxed
            if release and k == release:
                fired = middle.copy()
            if release and k in (release + 1, release + 2):
                middle = fired.lerp(relaxed, ease((k - release) / 2))
            if release and 3 <= k - release <= 6:
                # A damped flick after the shaft has left the string.
                middle += (bow_q @ X) * (0.022, -0.012, 0.006, -0.002)[k - release - 3]
            for half, end in zip(strings, ends):
                vec = end - middle
                set_transform(
                    half,
                    (middle + end) / 2,
                    Z.rotation_difference(vec.normalized()),
                    (1, 1, vec.length),
                    f,
                )
            if not release or k <= release:
                origin = middle
                direction = (grip + bow_q @ V((0, -0.076, 0.10)) - middle).normalized()
            elif k <= release + 2:
                origin = middle
            else:
                origin = origin + direction * 0.67
            width = 0.00001
            if release:
                width += ease((k - HOOK[name] + 0.2) / 3.5) * (
                    1 - ease((k - release - 3) / 3)
                )
            if not release or k <= release:
                q = basis(direction, bow_q @ Z) @ Quaternion(Y, pi / 2)
            size = 1.11 if name == "Cast_E" else 1
            set_transform(
                shaft, origin, q.copy(), (width, width, size * min(1, width * 20)), f
            )
            for sign, echo in zip((-1, 1), echoes):
                spread = (
                    (0.18 + 0.27 * ease((k - release) / 2)) if name == "Cast_Q" else 0
                )
                fan = Quaternion(Z, sign * spread)
                scale = width * 0.84 if name == "Cast_Q" else 0.00001
                start_point = origin
                if name == "Cast_Q" and k > release:
                    start_point = fired + fan @ (origin - fired)
                set_transform(
                    echo, start_point, fan @ q, (scale, scale, min(1, scale * 15)), f
                )
        # Same track names group equipment, limb flex and rig into a single
        # glTF animation. Non-overlapping strips also play as one review reel.
        for obj in (rig, bow, shaft, *echoes, *strings, limb.data.shape_keys):
            anim = obj.animation_data
            action = anim.action
            action.name = name if obj == rig else name + " | " + obj.name
            anim.action = None
            track = anim.nla_tracks.new()
            track.name = name
            strip = track.strips.new(name, start, action)
            strip.extrapolation = "NOTHING"
        start += duration + 1
    scene.frame_start = 1
    scene.frame_end = start - 1
    scene.frame_set(18)
