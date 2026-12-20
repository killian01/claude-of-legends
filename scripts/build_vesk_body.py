"""Rebuild both Longshot meshes from the e3700247 pair. Distances are match units."""

import math
import sys
from pathlib import Path
import numpy as np
from numpy.linalg import norm

from korrath_rig import Rig
from korrath_rig import I, X, Y, Z, align, rot, unit, v
from build_korrath_body import sample


class Longshot(Rig):
    scale = 2.2 / 170


# Pelvis, forward lean, shoulder yaw and bank, then the kick into the stock.
GUARD = (0, 1.025, -0.035, 8, -27, 0, 0)
BEATS = {
    "Idle": [(0, GUARD), (24, (0.025, 1.048, -0.045, 4, -21, -3, 0)), (48, GUARD)],
    "Aim": [(0, GUARD), (16, (0.012, 1.012, -0.02, 11, -30, 1, 0)), (32, GUARD)],
    "Attack": [
        (0, GUARD),
        (4, (-0.044, 0.98, -0.10, 1, -37, -4, -0.02)),
        (8, (0.077, 0.868, 0.174, 25, -40, 4, 0)),
        (10, (-0.06, 0.977, -0.108, 4, -23, -4, 0.09)),
        (16, GUARD),
    ],
    "Cast_Q": [
        (0, GUARD),
        (3, (0.05, 0.895, -0.08, 14, -24, 8, 0)),
        (7, (0.141, 0.818, 0.208, 33, -47, 6, -0.035)),
        (9, (-0.038, 0.96, -0.102, 12, -32, -5, 0.108)),
        (13, (-0.043, 0.963, -0.04, 14, -39, -4, 0.03)),
        (18, GUARD),
    ],
    "Cast_W": [
        (0, GUARD),
        (2, (0.247, 0.782, 0.078, 19, -12, -17, 0.03)),
        (5, (0.252, 0.777, 0.086, 22, -9, -18, 0.045)),
        (10, (-0.045, 1.01, -0.03, 2, -33, 6, 0)),
        (15, GUARD),
    ],
    "Cast_E": [
        (0, GUARD),
        (1, (0, 0.964, 0.04, 28, -38, -5, 0)),
        (4, (0.04, 1.28, 0.07, 37, -44, 0, 0.02)),
        (6, (0.07, 1.23, 0.08, 36, -42, 0, 0)),
        (9, (0.095, 0.8, 0.117, 33, -17, 8, 0)),
        (11, (0.04, 0.808, 0.05, 30, -18, 6, 0)),
        (18, GUARD),
    ],
    "Cast_R": [
        (0, GUARD),
        (5, (-0.05, 0.904, -0.075, 14, -34, 6, 0.02)),
        (11, (-0.124, 0.773, -0.09, 21, -45, 10, 0.045)),
        (14, (-0.192, 0.71, 0.058, 29, -51, 12, 0)),
        (16, (-0.148, 0.802, -0.157, 2, -35, 7, 0.115)),
        (21, (-0.08, 0.83, -0.064, 16, -40, 5, 0.05)),
        (30, GUARD),
    ],
    "Hit": [
        (0, GUARD),
        (2, (-0.075, 0.96, -0.13, -10, -16, 4, -0.052)),
        (5, (-0.04, 0.93, -0.052, 17, -32, 7, 0.035)),
        (9, GUARD),
    ],
    "Death": [
        (0, GUARD),
        (3, (0.06, 0.927, -0.123, -10, -15, 6, 0.08)),
        (8, (0.025, 0.652, -0.188, 21, -31, 10, 0.04)),
        (11, (-0.01, 0.51, -0.296, 50, -32, 8, 0)),
        (13, (-0.01, 0.498, -0.307, 49, -32, 8, 0)),
    ],
}
RELEASE = {
    "Attack": (8, 0.35),
    "Cast_Q": (7, 0.3),
    "Cast_W": (2, 2 / 24),
    "Cast_E": (9, 3 / 16),
    "Cast_R": (14, 0.6),
}


def stride(f):
    a = f * math.pi / 7
    s, c = math.sin(a), math.cos(a)
    return (0.034 * s, 0.954 - 0.074 * c * c, -0.018, 16 - 3 * c * c, -28 + 8 * c, -4 * s, 0)


def solve(body, name, f, row):
    p = {25: (np.zeros(3), I)}
    pitch, yaw, bank, kick = row[3:]

    def trunk(k):
        return rot(Z, bank * k) @ rot(X, pitch * k) @ rot(Y, yaw * k)

    def place(i, delta):
        parent = body.parent[i]
        o, r = p[parent]
        pos = o + r @ body.bind[parent][1].T @ (body.bind[i][0] - body.bind[parent][0])
        p[i] = (pos, delta @ body.bind[i][1])
        return pos

    p[23] = (v(row[:3]), rot(Y, yaw * 0.12) @ body.bind[23][1])
    for i, k in ((22, 0.42), (21, 0.74), (20, 1), (11, 1), (15, 1), (19, 0.5)):
        place(i, trunk(k))
    head = place(18, rot(X, 8 + pitch * 0.16) @ rot(Z, 17 + bank * 0.35))
    for i in [16, 17]:
        place(i, I)

    def limb(i, target, pole, wrist):
        a, b, c = [body.bind[j][0] for j in (i, i - 1, i - 2)]
        l, h = norm(b - a), norm(c - b)
        start = place(i, I)
        axis = unit(target - start)
        d = min(l + h - 0.00001, norm(target - start))
        along = (d * d + l * l - h * h) / (2 * d)
        mid = along * axis + unit(pole - axis * (axis @ pole)) * math.sqrt(l * l - along * along)
        upper = align(b - a, mid)
        lower = align(upper @ (c - b), d * axis - mid) @ upper
        place(i, upper)
        place(i - 1, lower)
        place(i - 2, wrist)

    for sign, i in [(1, 3), (-1, 7)]:
        ankle = v([sign * 0.265, body.bind[i - 2][0][1] + 0.005, -0.09 + 0.102 * sign])
        if name in ("Stride", "Carry"):
            phase = ((f + (7 if sign > 0 else 0)) % 14) / 7
            t = max(0, phase - 1)
            ankle[2] = -0.035 - (phase - 0.5 - 2 * t * t * (3 - 2 * t)) * 3.55 * 7 / 24
            ankle[1] += 0.182 * math.sin(math.pi * t) ** 2
        if name == "Cast_E" and f <= 9:
            arc = math.sin(math.pi * f / 9)
            ankle[1] += (0.41 + 0.08 * sign) * arc
            ankle[2] += (0.24 * sign - 0.16) * arc
        limb(i, ankle, v([0.38 * sign, 0, 1]), I)
        place(i - 3, I)
    # Keep both hands on one rigid line relative to the cheek. The
    # right palm closes behind the magazine, the left cups the fore-end.
    trigger = head + v([-0.214, -0.175, 0.208 - 0.57 * kick])
    # Lift the magazine off the belt when the hips fold under the stock.
    if name in ("Cast_E", "Cast_W", "Death"):
        lift = min(1, max(0, (pitch - 8) / 28))
        trigger += v([-0.004, 0.044, 0.04]) * lift
    for sign, i in [(1, 10), (-1, 14)]:
        target = trigger + v([0.144, -0.076, 0.37]) if sign > 0 else trigger
        if name in ("Cast_E", "Death") and sign > 0:
            target += v([0, 0, 0.03]) * lift
        wrist = rot(X, -65 if sign > 0 else -45) @ rot(Z, -38 if sign > 0 else 18)
        if name in ("Idle", "Carry"):
            swing = (
                math.cos(f * math.pi / 7) if name == "Carry" else 0.08 * math.cos(f * math.pi / 24)
            )
            target = p[23][0] + v([0.585 * sign, -0.005, 0.09 + 0.23 * sign * swing])
            wrist = rot(X, -27 - 18 * sign * swing)
        limb(i, target, v([1.3 * sign, -1, -0.28]), wrist)
    return p


def actions(body):
    result = {}
    for name in [*BEATS, "Carry", "Stride"]:
        frames = BEATS[name][-1][0] if name in BEATS else 14
        # Sample the solved leg through the roll. Slerping the knee over
        # a whole frame takes the toe back through the floor at toe-off.
        steps = 1 if name in BEATS else 4
        samples = np.arange(frames * steps + 1) / steps
        clock = samples / 24
        if name in RELEASE:
            f, t = RELEASE[name]
            clock = np.interp(samples, [0, f, frames], [0, t, t + (frames - f) / 24])
        poses = [
            solve(body, name, i, sample(BEATS[name], i) if name in BEATS else stride(i))
            for i in samples
        ]
        result[name] = (clock, poses)
    return result


def fit(body):
    # Keep the blended rings over the elbows and knees. The rig has
    # no twist chains. The distant blend pulled
    # the sleeve and breeches into the next joint on a bend alone.
    bones = np.array(body.ids)[body.j]
    own = np.isin(bones, [2, 3, 6, 7, 9, 10, 13, 14])
    mask = (body.w * own).sum(1) > 0.05
    # Preserve the shared front and back panels between the legs.
    mask &= abs(body.xyz[:, 0]) > 0.085
    weight = body.w[mask] ** 6
    body.w[mask] = weight / weight.sum(1, keepdims=True)
    for i in [3, 7, 10, 14]:
        a, b = body.bind[i][0], body.bind[i - 1][0]
        depth = (body.xyz - a) @ (b - a) / ((b - a) @ (b - a))
        owns = (body.w * ((bones == i) | (bones == i - 1))).sum(1)
        select = (owns > 0.7) & mask & (depth > 0.7) & (depth < 1.28)
        # The two cuffs end at different depths in bind. Keep the
        # blend inside their edges even on the collapsed triangles.
        start = {3: 0.89, 7: 0.89, 10: 0.92, 14: 1.01}[i]
        t = np.clip((depth[select] - start) / 0.08, 0, 1)
        body.w[select] = np.column_stack((1 - t, t, t * 0, t * 0))
        body.j[select] = [body.ids.index(i), body.ids.index(i - 1), 0, 0]


def build(source, output):
    for file in ("vesk.glb", "vesk_lite.glb"):
        body = Longshot(source / file)
        if file == "vesk.glb" and not any(
            a["name"] == "Run_and_Shoot" for a in body.g["animations"]
        ):
            raise ValueError("Use the e3700247 pair before fitting the weights")
        fit(body)
        body.write(output / file, actions(body) if file == "vesk.glb" else None)


if __name__ == "__main__":
    build(Path(sys.argv[1]), Path(sys.argv[2]))
