"""Orchard camp seals, hanging cliffs and broken towers. Blender 4.2.
Run anchors.mjs first. Local Y is up, local +Z faces the void on each bank.
"""

import json
from math import cos, sin, tau, pi
from pathlib import Path
from random import Random
import sys
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
import paint as p

bpy.context.preferences.filepaths.save_version = 0
rng = Random(231)
ink, deep, stone, edge = "121c28", "253447", "435365", "79878b"
bronze, copper, light = "583322", "ab7043", "edc17c"
fern, reed, moss = "294b39", "80ac61", "5c8047"
p.groups[:] = [
    "Fixed",
    "Shard 1",
    "Shard 2",
    "Shard 3",
    "Shard 4",
    "Shard 5",
    "Shard 6",
]


def strip(rows, hues, closed=True, joint=0):
    """Sweep a coloured cross section, capping both cut ends."""
    n = len(rows[0])
    start = len(p.verts)
    for k, row in enumerate(rows):
        for i, point in enumerate(row):
            p.point(point, hues[i], joint)
        if k:
            b = start + (k - 1) * n
            for i in range(n if closed else n - 1):
                a, c = b + i, b + (i + 1) % n
                p.faces.append((a, c, c + n, a + n))
    if closed:
        p.faces.extend(
            [
                tuple(reversed(range(start, start + n))),
                tuple(range(len(p.verts) - n, len(p.verts))),
            ]
        )


def arc(angle, span, section, steps, joint=0):
    rows = []
    for i in range(steps + 1):
        a = angle + span * (i / steps - 0.5)
        rows.append([(sin(a) * r, h, cos(a) * r) for r, h, _ in section])
    strip(rows, [c for _, _, c in section], joint=joint)


def blade(path, hues, joint=0):
    # Tapered shapes with a raised spine and buried lower face.
    rows = []
    for i, (x, z, w, y) in enumerate(path):
        a, b = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
        side = Vector((a[1] - b[1], 0, b[0] - a[0])).normalized() * w
        center = Vector((x, y, z))
        rows.append(
            [
                center + side,
                center + Vector((0, w * 0.23, 0)),
                center - side,
                center - Vector((0, 0.042, 0)),
            ]
        )
    strip(rows, hues, joint=joint)


def camp(kind):
    # Two gaps between the worn thresholds, no tall posts on playable ground.
    mark = {"spinecrest": "bed1d2", "brackenlings": "99c783", "barkmaw": "dd8748"}[kind]
    shade = {"spinecrest": "44667b", "brackenlings": "426d49", "barkmaw": "783c29"}[
        kind
    ]
    count = {"spinecrest": 14, "brackenlings": 18, "barkmaw": 12}[kind]
    for i in range(count):
        if i % (count // 2) == 0:
            continue
        a = i * tau / count
        r = 3.04 + rng.uniform(-0.054, 0.05)
        height = rng.uniform(0.048, 0.086)
        width = rng.uniform(0.32, 0.54)
        arc(
            a,
            (tau / count) * rng.uniform(0.91, 0.97),
            [
                (r - width * 0.5, -0.05, ink),
                (r - width * 0.5, height * 0.63, stone),
                (r - width * 0.41, height, edge),
                (r + 0.03, height, stone),
                (r + 0.055, height - 0.012, deep),
                (r + 0.12, height, shade),
                (r + 0.16, height, mark),
                (r + width * 0.56, height * 0.63, stone),
                (r + width * 0.56, -0.05, ink),
            ],
            4,
        )
        # Weathered keystones face the centre of the clearing.
        if (i - 1) % (count // 2) in (0, count // 2 - 2):
            blade(
                [
                    (sin(a) * d, cos(a) * d, w, y)
                    for d, w, y in [
                        (2.57, 0.012, 0.017),
                        (2.84, 0.20, height + 0.004),
                        (3.20, 0.161, height + 0.008),
                        (3.41, 0.01, 0.015),
                    ]
                ],
                (stone, mark, shade, deep),
            )
        elif i % 2 == 0:
            for j in range(3):
                t = a + j * 0.063
                d = rng.uniform(3.43, 3.62)
                p.pebble(
                    d * sin(t),
                    0.012,
                    d * cos(t),
                    0.087,
                    0.077,
                    0.14,
                    (deep, stone, edge, moss),
                    n=5,
                )
    # A shallow dark bed leaves the silhouette of a creature legible on top.
    p.loft(
        [
            (0, -0.08, 0, 1.36, 1.36),
            (0, 0.008, 0, 1.37, 1.37),
            (0, 0.025, 0, 1.23, 1.23),
        ],
        (ink, stone, deep),
        24,
    )
    for i in range(8):
        arc(
            i * pi / 4,
            0.744,
            [
                (1.27, 0.005, deep),
                (1.29, 0.032, bronze),
                (1.34, 0.033, copper),
                (1.39, 0.005, deep),
            ],
            4,
        )
    if kind == "spinecrest":
        # Three icy slashes of different lengths.
        for k in (-1, 0, 1):
            x = k * 0.51
            h = 1.18 - 0.32 * abs(k)
            blade(
                [
                    (x - 0.22, h, 0.01, 0.033),
                    (x - 0.03, 0.21, 0.103, 0.057),
                    (x + 0.14, -0.38, 0.162, 0.065),
                    (x + 0.34, -h, 0.01, 0.035),
                ],
                (shade, mark, edge, deep),
            )
    elif kind == "brackenlings":
        # Compound frond, with three pairs of pinnate leaflets.
        blade(
            [(0, 1.14, 0.005, 0.033), (0, 0.2, 0.068, 0.046), (0, -0.83, 0.012, 0.033)],
            (shade, light, mark, ink),
        )
        for i in range(3):
            z = 0.86 - i * 0.43
            for side in (-1, 1):
                reach = (0.98, 1.07, 0.72)[i] * side
                blade(
                    [
                        (side * 0.065, z, 0.019, 0.036),
                        (reach * 0.5, z - 0.27, 0.144, 0.052),
                        (reach * 0.73, z - 0.61, 0.135, 0.047),
                        (reach * 0.93, z - 0.83, 0.008, 0.031),
                    ],
                    (fern, mark, moss, ink),
                )
        blade(
            [
                (0, -0.38, 0.014, 0.033),
                (0, -0.78, 0.157, 0.052),
                (0, -1.23, 0.009, 0.033),
            ],
            (shade, mark, reed, ink),
        )
    else:
        for side in (-1, 1):
            blade(
                [
                    (x * side, z, w, y)
                    for x, z, w, y in [
                        (0.16, 0.42, 0.12, 0.046),
                        (0.60, 0.54, 0.24, 0.055),
                        (0.95, 0.11, 0.14, 0.05),
                        (0.88, -0.39, 0.087, 0.049),
                        (0.55, -0.94, 0.008, 0.035),
                    ]
                ],
                (shade, light, copper, ink),
            )
        blade(
            [
                (0, -0.72, 0.014, 0.032),
                (0, -0.11, 0.307, 0.061),
                (0, 0.35, 0.258, 0.06),
                (0, 1.08, 0.007, 0.033),
            ],
            (shade, mark, copper, ink),
        )


def cliff(kind):
    # Fracture planes run down past the floor slab. Basalt gets bluer
    # towards the foot. Each cap meets its stone along the same contour.
    count = (2, 2, 1)[kind]
    for j in range(count):
        x = ((j + 0.5) / count - 0.5) * 2.44
        width = rng.uniform(1.54, 1.84) / count
        depth = rng.uniform(0.55, 1.18)
        drop = rng.uniform(3.19, 4.34) + (kind == j) * 1.18
        top = (0.25, 0.17, 0.14)[kind]
        lean = rng.uniform(-0.45, 0.42)
        tilt = (0.23, -0.16, 0.11)[kind] * (-1 if j else 1)
        for i, (y, w, shift, col) in enumerate(
            [
                (-drop, 0.87, -1.02, "192c44"),
                (-drop * 0.72, 0.98, -0.54, "2f4360"),
                (-drop * 0.43, 1.02, -0.03, "475e72"),
                (-1.09, 0.89, -0.06, "213448"),
                (-0.9, 0.98, 0.05, "405063"),
                (-0.59, 1.01, 0.08, "5c6e71"),
                (-0.13, 0.97, 0.04, "536257"),
                (top * 0.65, 0.81, 0.02, fern if j != kind else stone),
                (top, 0.61, 0, moss if j != kind else "667477"),
            ]
        ):
            row = []
            for corner in range(7):
                a = tau * corner / 7 + 0.22
                row.append(
                    (
                        x + cos(a) * w * width - lean * y / drop,
                        y + sin(a * 2 + kind) * 0.078 + cos(a) * tilt,
                        0.23 + shift + sin(a) * depth * w,
                    )
                )
            start = len(p.verts)
            for k, pt in enumerate(row):
                p.point(pt, "425e42" if i == 8 and k % 3 == 0 else col, 0)
            if i:
                for k in range(7):
                    q, t = start + k, start + (k + 1) % 7
                    p.faces.append((q - 7, q, t, t - 7))
            else:
                p.faces.append(tuple(range(start, start + 7)))
        p.faces.append(tuple(reversed(range(start, start + 7))))
        # Roots come down over the lip and fork into the thin trailing ivy.
        if j == 0:
            # Fine grass breaks up the boundary between stone and turf.
            for k in range(9):
                a = k * 2.39
                w = 0.068 + 0.021 * cos(k * 3.47)
                end = Vector((0.37 * cos(a), 0.21 + 0.068 * sin(a * 7), 0.46 * sin(a)))
                heel = Vector((x + 0.067 * cos(a), top - 0.052, 0.21 + 0.084 * sin(a)))
                tip = heel + end
                shoulder = heel + end * 0.54 + Vector((0, 0.086, 0))
                left = Vector((-sin(a), 0, cos(a))) * w
                start = len(p.verts)
                for pos, hue in [
                    (heel, fern),
                    (shoulder + left, moss),
                    (tip, reed),
                    (shoulder - left, "587443"),
                    (shoulder + Vector((0, 0.05, 0)), reed),
                ]:
                    p.point(pos, hue, 0)
                for v in range(4):
                    p.faces.append((start + v, start + (v + 1) % 4, start + 4))
        if kind == 2 or (kind == 0 and j == 0):
            continue
        length = 3.12 if kind == 0 else (1.3, 2.38)[j]
        axis = x + rng.uniform(-0.25, 0.22)

        def root(f):
            return Vector(
                (
                    axis + 0.21 * sin(7 * f + j),
                    top * 0.69 - length * f,
                    0.22 + depth * min(1.14, 0.47 + f * 3.1) + 0.11 * sin(5 * f),
                )
            )

        trunk = []
        for step in range(9):
            c = root(step / 8)
            radius = 0.102 * (1 - step / 9)
            trunk.append(
                [
                    c + Vector((radius * cos(a), 0, radius * sin(a)))
                    for a in [0, pi / 2, pi, pi * 1.5]
                ]
            )
        strip(trunk, ("473832", "817052", "4d5237", deep))
        for k in range(10):
            c = root(0.11 + 0.076 * k)
            side = (-1) ** k
            r = (1 - 0.058 * k) * rng.uniform(0.19, 0.34)
            left = c + Vector((side * r * 0.93, -r * 0.51, 0.09))
            tip = c + Vector((side * r * 0.93, -r * 1.54, 0.06))
            m = c.lerp(tip, 0.5) + Vector((0, 0, r * 0.42))
            n = c + Vector((side * r * 0.06, -r * 1.03, 0.04))
            start = len(p.verts)
            for pos, hue in [
                (c, fern),
                (left, moss),
                (tip, reed if k < 5 else moss),
                (n, fern),
                (m, reed),
            ]:
                p.point(pos, hue, 0)
            for i in range(4):
                p.faces.append((start + i, start + (i + 1) % 4, start + 4))


def ruin(kind):
    # All fragments settle on the existing inner plinth. The chipped core
    # stays anchored as the six separate groups fall and come to rest.
    def stump(x, z, r, h, n, j=0):
        crack = Random(82 + j * 46 + n)
        crown = [crack.uniform(-0.14, 0.12) for _ in range(n)]
        slope = (h - 0.74) * 0.27
        first = len(p.verts)
        for i, (y, w, c) in enumerate(
            [
                (0.53, 1.05, ink),
                (0.68, 1, deep),
                (h - 0.135, 0.87, stone),
                (h, 0.78, edge),
            ]
        ):
            for k in range(n):
                a = tau * k / n + 0.21
                d = r * w * (1.0 + sin(a * 3.1 + j) * 0.13)
                p.point(
                    (
                        x + d * cos(a),
                        y + (crown[k] + slope * cos(a + j) if i >= 2 else 0),
                        z + d * sin(a),
                    ),
                    c if i != 3 or k % 3 else "566776",
                    j,
                )
            if i:
                for k in range(n):
                    q, t = first + i * n + k, first + i * n + (k + 1) % n
                    p.faces.append((q - n, q, t, t - n))
        p.faces.append(tuple(range(first, first + n)))
        # Sheared facets converge into a dark, recessed break.
        center = len(p.verts)
        p.point((x + r * 0.23, h - 0.19, z - r * 0.18), ink, j)
        for k in range(n):
            l1, l2 = first + 3 * n + k, first + 3 * n + (k + 1) % n
            p.faces.append((l2, l1, center))

    stump(0, 0, 0.85, 1.04, 9)
    if kind == "spire":
        stump(0.12, -0.29, 0.49, 1.94, 7)
        arc(
            2.98,
            2.1,
            [
                (0.67, 1.11, deep),
                (0.7, 1.25, bronze),
                (0.74, 1.28, light),
                (0.79, 1.17, copper),
                (0.75, 1.09, deep),
            ],
            9,
        )
    elif kind == "astrolabe":
        # Broken arc of the armillary, tipped backwards above the core.
        for a, b in [(-1.72, 0.23), (0.5, 1.29)]:
            first = len(p.verts)
            arc(
                (a + b) / 2,
                b - a,
                [
                    (1.11, -0.12, deep),
                    (1.2, -0.12, copper),
                    (1.25, 0.04, light),
                    (1.16, 0.11, bronze),
                    (1.08, 0, edge),
                ],
                14,
            )
            for k in range(first, len(p.verts)):
                x, y, z = p.verts[k]
                p.verts[k] = (x, 0.86 + 0.86 * z + y * 0.5, 0.53 * z - y * 0.86 - 0.43)
    else:
        for x, h in [(-0.71, 1.99), (0.71, 1.32)]:
            stump(x, -0.34, 0.4, h, 5)
            p.loft(
                [
                    (x, 0.72, -0.34, 0.52, 0.52),
                    (x, 0.82, -0.34, 0.51, 0.51),
                    (x, 0.87, -0.34, 0.44, 0.44),
                ],
                (deep, copper, bronze),
                5,
            )
    # The gem has lost its glow. Its tilted facets sit in the broken socket.
    for i in range(4):
        a = i * 2.4 + 1.16
        x, z = 0.43 * cos(a), 0.42 * sin(a)
        h = (1.61, 1.37, 1.31, 1.46)[i]
        p.bud(
            (x * 0.65, 0.75, z * 0.65),
            (x * 1.52, h, z * 1.47),
            0.23,
            0.25,
            (deep, p.DARK, p.TEAM),
            0,
            5,
        )
    for i in range(6):
        a = tau * i / 6 + (0.25 if kind == "astrolabe" else 0)
        x, z = 1.08 * sin(a), 1.08 * cos(a)
        h = rng.uniform(0.989, 1.31)
        stump(x, z, 0.405, h, 5, i + 1)
        if i % 2 == 0:
            arc(
                a,
                0.56,
                [
                    (1.04, h - 0.16, deep),
                    (1.02, h + 0.014, copper),
                    (1.15, h + 0.039, light),
                    (1.34, h - 0.037, bronze),
                    (1.29, h - 0.2, ink),
                ],
                4,
                i + 1,
            )
        else:
            p.bud(
                (x, h - 0.15, z),
                (x * 0.8, h + 0.34, z * 1.04),
                0.204,
                0.187,
                (ink, p.DARK, p.TEAM),
                i + 1,
            )
        for k in range(4):
            t = a + 0.264 + 0.18 * k
            r = rng.uniform(1.31, 1.56)
            p.pebble(
                sin(t) * r,
                0.665,
                cos(t) * r,
                0.15,
                rng.uniform(0.09, 0.19),
                0.14,
                (ink, deep, stone, edge),
                n=5,
            )


for i, name in enumerate(("spinecrest", "brackenlings", "barkmaw")):
    camp(name)
    p.save(name, (9 * i, 0, 0))
for i, name in enumerate(("spire", "astrolabe", "portico")):
    ruin(name)
    p.save(name, (9 * i, 8, 0))
for i in range(3):
    cliff(i)
    p.save(f"bank{i}", (9 * i, 15, 0))
banks = json.loads(Path("art_src/star-orchard/anchors.json").read_text())["banks"]
assert len(banks) > 0
(p.DATA / "landmarks.json").write_text(
    json.dumps(
        {
            "palette": p.colors,
            "models": p.models,
            "banks": [[round(v, 5) for v in sample] for sample in banks],
        },
        indent=2,
    )
    + "\n"
)
bpy.ops.wm.save_as_mainfile(filepath=str(p.OUT / "Landmarks.blend"), compress=True)
