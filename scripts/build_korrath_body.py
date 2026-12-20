"""Rekey the shipped Korrath skeleton in game space, preserving the atlas and topology."""

import argparse
import math
from pathlib import Path

import numpy as np

from korrath_rig import (
    I,
    Rig,
    X,
    Y,
    Z,
    align,
    norm,
    rot,
    unit,
    v,
)

# Frame, pelvis xyz, pitch, turn, bank, maul wrist xyz and pitch,
# shield wrist xyz. Positive pitch drops the maul. Distances in game units.
GUARD = [0, 2.50, 0.12, 5, 0, 0, -1.45, 2.37, 0.04, 5, 1.44, 2.43, 0.39]
CLIPS = {
    "Idle": [
        (0, GUARD),
        (24, [0.02, 2.54, 0.12, 3, 2, 0, -1.42, 2.44, 0.05, 4, 1.43, 2.49, 0.4]),
        (48, GUARD),
    ],
    "Brace": [
        (0, GUARD),
        (9, [0.08, 2.33, 0.19, 11, -14, -4, -1.55, 2.46, -0.38, 1, 1.61, 2.62, 1.05]),
        (18, GUARD),
    ],
    "Attack": [
        (0, GUARD),
        (5, [-0.12, 2.37, -0.08, -7, -24, 8, -1.62, 3.54, -0.58, -36, 1.35, 2.46, 0.8]),
        (8, [0.09, 2.26, 0.28, 20, 19, -6, -1.28, 2.28, 0.48, 9, 1.57, 2.32, -0.03]),
        (10, [0.12, 2.21, 0.29, 23, 23, -7, -1.32, 2.18, 0.4, 18, 1.59, 2.26, -0.1]),
        (15, [0.05, 2.43, 0.17, 10, 8, -3, -1.49, 2.33, 0.07, 10, 1.53, 2.37, 0.15]),
        (21, GUARD),
    ],
    "Cast_Q": [
        (0, GUARD),
        (4, [-0.14, 2.33, -0.03, 1, 16, 5, -1.52, 2.53, 0.1, 9, 1.5, 2.28, -0.35]),
        (7, [0.16, 2.27, 0.33, 20, -28, -8, -1.62, 2.42, -0.49, 3, 1.78, 2.94, 1.83]),
        (9, [0.18, 2.25, 0.32, 23, -31, -9, -1.68, 2.36, -0.57, 2, 1.83, 2.8, 1.92]),
        (13, [0.08, 2.38, 0.21, 10, -14, -2, -1.56, 2.46, -0.33, 1, 1.55, 2.63, 1.05]),
        (18, GUARD),
    ],
    "Cast_W": [
        (0, GUARD),
        (1, [-0.07, 2.48, 0.06, 3, -6, 5, -1.55, 2.59, -0.14, -4, 1.49, 2.5, 0.51]),
        (2, [-0.21, 2.18, 0.08, 16, -11, 11, -1.8, 2.20, -0.27, 23, 1.42, 2.68, 0.78]),
        (4, [-0.2, 2.16, 0.09, 18, -13, 10, -1.8, 2.20, -0.27, 23, 1.4, 2.73, 0.85]),
        (9, [-0.09, 2.54, 0.12, -4, 4, 5, -1.67, 2.82, -0.1, -13, 1.45, 2.64, 0.52]),
        (15, GUARD),
    ],
    "Cast_E": [
        (0, GUARD),
        (1, [0.02, 2.48, 0.09, 3, -3, 1, -1.49, 2.53, 0.05, -2, 1.51, 2.41, 0.4]),
        (2, [0.14, 2.22, 0.39, 27, 22, -9, -1.19, 2.20, 0.95, 23, 1.53, 2.26, -0.13]),
        (4, [0.15, 2.2, 0.39, 29, 25, -10, -1.18, 2.20, 0.98, 23, 1.53, 2.22, -0.12]),
        (9, [-0.16, 2.36, -0.08, -8, -23, 6, -1.62, 2.58, -0.67, 7, 1.57, 2.58, 1.02]),
        (12, [-0.17, 2.41, -0.09, -10, -24, 7, -1.65, 2.72, -0.78, 4, 1.62, 2.69, 1.04]),
        (18, GUARD),
    ],
    "Cast_R": [
        (0, GUARD),
        (7, [-0.08, 2.07, -0.03, 21, -12, 4, -1.67, 2.05, -0.38, 11, 1.32, 2.23, 0.7]),
        (10, [0, 2.48, 0.23, 15, -9, 0, -1.52, 2.86, -0.38, -16, 1.8, 3.15, 1.25]),
        (16, [0.04, 3.61, 0.3, 25, 9, -7, -1.51, 4.55, 0.14, -43, 1.88, 4.01, 1.28]),
        (19, [0.06, 3.26, 0.33, 30, 17, -8, -1.46, 4.25, 0.43, -32, 1.83, 3.3, 0.8]),
        (22, [0.12, 1.98, 0.33, 29, 15, -6, -1.48, 2.20, 0.94, 23, 1.57, 2.13, 0.14]),
        (24, [0.12, 1.95, 0.32, 30, 15, -6, -1.48, 2.20, 0.94, 23, 1.57, 2.13, 0.14]),
        (28, [0.05, 2.28, 0.19, 17, 6, -2, -1.46, 2.26, 0.34, 14, 1.44, 2.32, 0.24]),
        (33, GUARD),
    ],
    "Hit": [
        (0, GUARD),
        (2, [-0.11, 2.38, -0.1, -14, 13, 9, -1.66, 2.52, 0.12, 3, 1.43, 2.63, 0.19]),
        (4, [-0.09, 2.33, -0.08, -8, 8, 6, -1.59, 2.38, 0.06, 6, 1.42, 2.54, 0.28]),
        (8, GUARD),
    ],
    "Death": [
        (0, GUARD),
        (3, [0.13, 2.35, 0.04, -10, 8, -6, -1.52, 2.34, 0.1, 11, 1.58, 2.39, 0.26]),
        (7, [0.05, 1.31, -0.27, 18, -7, 4, -1.69, 1.82, 0.15, 3, 1.7, 2.13, 0.42]),
        (11, [0, 0.968, -0.51, 70, -8, 2, -1.71, 1.54, 0.18, 0, 1.83, 2.11, 0.6]),
        (13, [0, 0.939, -0.55, 68, -7, 2, -1.72, 1.54, 0.2, 0, 1.83, 2.11, 0.59]),
    ],
}


def sample(keys, f):
    for (a, start), (b, end) in zip(keys, keys[1:]):
        if f <= b:
            t = (f - a) / (b - a)
            return v(start) + (v(end) - start) * t * t * (3 - 2 * t)


def gait(f):
    phase = f * math.pi / 12
    c, s = math.cos(phase), math.sin(phase)
    return [
        0.105 * s,
        2.32 - 0.09 * c * c,
        0.08,
        9 + 2 * s,
        8 * c,
        -3 * s,
        -1.52,
        2.26 - 0.08 * s,
        0.04 + 0.24 * c,
        19 + 4 * c - 6 * s,
        1.48,
        2.42 + 0.07 * s,
        0.41 - 0.29 * c,
    ]


def foot(side, name, f):
    x = 0.74 * side
    if name == "Stride":
        phase = (f + (0 if side == 1 else 12)) % 24
        z = (6 - phase) * 3.65 / 24
        y = 0
        if phase > 12:
            t = (phase - 12) / 12
            z += 3.65 * t * t * (3 - 2 * t)
            y = 0.43 * math.sin(math.pi * t) ** 2
        return v([x, 0.459 + y, z - 0.06])
    lift = 0
    z = 0.11 if side > 0 else -0.28
    if name == "Cast_R" and 10 < f < 22:
        a = math.sin((f - 10) * math.pi / 12)
        lift = a * (1.34 + 0.23 * side)
        z -= a * (0.48 + 0.23 * side)
    if name == "Death":
        z -= 1.11 * min(1, max(0, (f - 3) / 8))
    return v([x, 0.459 + lift, z])


def solve(body, name, f, row):
    p = {25: (np.zeros(3), I)}
    pitch, turn, bank = row[3:6]

    def place(i, delta):
        parent = body.parent[i]
        o, r = p[parent]
        pos = o + r @ body.bind[parent][1].T @ (body.bind[i][0] - body.bind[parent][0])
        p[i] = (pos, delta @ body.bind[i][1])
        return pos

    def trunk(amount):
        return rot(Y, turn * amount) @ rot(Z, bank * amount) @ rot(X, pitch * amount)

    p[23] = (v(row[:3]), trunk(0.22) @ body.bind[23][1])
    for i, k in ((22, 0.52), (21, 0.85), (20, 1), (15, 0.7), (14, 0.35), (12, 0.35), (13, 0.35)):
        place(i, trunk(k))

    def limb(i, target, pole, wrist):
        a, b, c = [body.bind[j][0] for j in (i, i - 1, i - 2)]
        l, h = norm(b - a), norm(c - b)
        start = place(i, I)
        axis = unit(target - start)
        d = min(l + h - 0.00001, norm(target - start))
        along = (d * d + l * l - h * h) / (2 * d)
        mid = along * axis + unit(pole - axis * (axis @ pole)) * math.sqrt(l * l - along * along)
        upper = align(b - a, mid)
        lower = align(c - b, d * axis - mid)
        if i in (10, 18):
            # The pauldron rides the upper arm. Its inner hinge stays on the chest.
            shoulder = i + 1
            p[shoulder] = (
                p[shoulder][0],
                align(upper @ (a - body.bind[shoulder][0]), start - p[shoulder][0])
                @ upper
                @ body.bind[shoulder][1],
            )
        place(i, upper)
        place(i - 1, lower)
        place(i - 2, wrist)

    for side, i in ((1, 3), (-1, 7)):
        limb(i, foot(side, name, f), v([0.26 * side, 0, 1]), I)
        place(i - 3, I)
    for i, hand in ((10, row[10:]), (18, row[6:9])):
        place(i + 1, trunk(1))
        wrist = I
        if i == 18:
            # Open the wrist away from the rising knee. Keep the
            # hammer outside the pauldron during Earthbreak.
            turns = {
                "Attack": [(0, 0), (5, 0), (8, 15.3), (10, 15), (16, 0), (21, 0)],
                "Cast_Q": [(0, 0), (4, 0), (7, -21), (10, -21), (18, 0)],
                "Cast_W": [(0, 0), (2, -39), (5, -39), (9, 0), (15, 0)],
                "Cast_E": [(0, 0), (5, 0), (8, -34), (13, -34), (18, 0)],
                "Cast_R": [(0, 0), (6, -34), (10, -35), (16, -47), (19, -47), (22, 0), (33, 0)],
            }
            yaw = sample(turns[name], f) if name in turns else 0
            if name == "Stride":
                yaw = -39 * (0.5 - 0.5 * math.cos(f * math.pi / 12))
            wrist = rot(Y, yaw) @ rot(X, row[9] - GUARD[9]) @ wrist
        limb(i, v(hand), v([-0.06 if i == 10 else -0.44, 0, -1]), wrist)
    return p


def actions(body):
    result = {}
    for name in [*CLIPS, "Stride"]:
        frames = 24 if name == "Stride" else CLIPS[name][-1][0]
        poses = []
        for f in range(frames + 1):
            row = gait(f) if name == "Stride" else sample(CLIPS[name], f)
            poses.append(solve(body, name, f, row))
        times = np.arange(frames + 1) / 24
        for clip, beats in {
            "Attack": [(8, 0.35)],
            "Cast_Q": [(7, 0.3)],
            "Cast_R": [(10, 0.4), (22, 0.9)],
        }.items():
            if name == clip:
                times = np.interp(
                    np.arange(frames + 1),
                    [0, *[a for a, _ in beats], frames],
                    [0, *[b for _, b in beats], frames / 24],
                )
        result[name] = (times, poses)
    return result


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path, nargs="?", default=Path("public/models/champions"))
    cli.add_argument("output", type=Path, nargs="?")
    args = cli.parse_args()
    for file in ("korrath.glb", "korrath_lite.glb"):
        body = Rig(args.source / file)
        body.armor()
        body.write((args.output or args.source) / file, actions(body) if file == "korrath.glb" else None)
