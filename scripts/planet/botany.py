"""Small radial tree meshes, sized for the globe as well as the play camera."""

import math
from random import Random

from mathutils import Vector

UP = Vector((0, 0, 1))
TAU = math.tau


def radial(a):
    return Vector((math.cos(a), math.sin(a), 0))


def crown(m, base, lean, outline, sides, material, rng):
    # A ragged whorl. The directions rotate between tiers, never in the trunk.
    rotation = rng.random() * TAU
    rings = []
    for j, (r, h) in enumerate(outline):
        ring = []
        n = sides if r > 0 else 1
        for i in range(n):
            angle = rotation + i * TAU / n + 0.24 * j
            tip = base + UP * h + lean * (h / outline[-1][1])
            tip += (
                radial(angle) * rng.uniform(0.83, 1.15) + UP * rng.uniform(-0.24, 0.24)
            ) * r
            ring.append(m.bm.verts.new(tip))
        rings.append(ring)
    for lower, upper in zip(rings, rings[1:]):
        for i in range(sides):
            if len(lower) == 1:
                poly = [lower[0], upper[i], upper[i - 1]]
            elif len(upper) == 1:
                poly = [lower[i - 1], lower[i], upper[0]]
            else:
                poly = [lower[i - 1], lower[i], upper[i], upper[i - 1]]
            face = m.bm.faces.new(poly)
            face.material_index = m.slot(material)
            face.smooth = True


def cypress(m, seed, fruit, leaf):
    rng = Random(seed)
    elder = seed == 31
    width = rng.uniform(0.91, 1.08)
    bend = radial(rng.random() * TAU) * 0.24
    m.lathe([(0.295, -0.24), (0.183, 0.52), (0.106, 2.4)], 6, "Bark")
    # A central leader anchors three asymmetric groups of lateral boughs.
    crown(
        m,
        UP * 0.66,
        bend,
        [
            (0, 0),
            (0.87 * width, 0.82),
            (0.85 * width, 2.8),
            (0.59 * width, 4.52),
            (0.34, 5.86),
            (0, 6.84),
        ],
        8,
        leaf,
        rng,
    )
    for j in range(3):
        for i in range(3):
            a = TAU * i / 3 + 1.26 * j + rng.uniform(-0.28, 0.28)
            d = radial(a)
            band = 1.05 + 1.46 * j + rng.uniform(-0.35, 0.24)
            r = (0.57 - 0.086 * j) * width
            center = UP * band + bend * (band / 7.5) + d * r * 0.81
            height = rng.uniform(1.86, 2.68) - 0.12 * j
            crown(
                m,
                center,
                d * r * 0.99,
                [(0, 0), (r, 0.52), (r * 0.8, 1.19), (0, height)],
                4,
                leaf,
                rng,
            )
            if fruit and (j != 2 or elder):
                p = center + d * (r * 1.17) + UP * 0.73
                m.lathe(
                    [(0.012, 0), (0.135, 0.22), (0.092, 0.34), (0.012, 0.43)],
                    5,
                    "Fruit",
                    center=p,
                )
    if elder:
        for i in range(11):
            a = i * TAU / 11
            d = radial(a)
            crown(
                m,
                d * 0.41 + UP * 0.67,
                d * 1.29,
                [(0, 0), (0.49, 0.31), (0.51, 0.97), (0, rng.uniform(1.5, 2.76))],
                5,
                leaf,
                rng,
            )
    return m.finish()


def orchard_tree(m, seed):
    rng = Random(seed)
    lean = radial(seed * 1.63) * 0.28
    m.lathe([(0.37, -0.29), (0.216, 0.73), (0.138, 2.18), (0.05, 3.09)], 6, "Bark")
    for i in range(5):
        d = radial(i * TAU / 5 + seed)
        h = rng.uniform(2.08, 2.71)
        r = rng.uniform(0.77, 1.07)
        start = UP * h + d * 0.81
        crown(
            m,
            start,
            d * 0.27,
            [(0, 0), (r * 0.88, 0.45), (r, 1.03), (r * 0.63, 1.43), (0, 1.63)],
            6,
            "Olive",
            rng,
        )
        # Trunk forks enter the inner half of each crown.
        axis = d * 0.92 + UP * (h - 0.93)
        q = axis.normalized().to_track_quat("Z", "Y")
        rows = []
        for z, radius in [(0, 0.143), (axis.length, 0.08)]:
            rows.append(
                [
                    m.bm.verts.new(
                        UP * 1.27 + q @ (radial(a * TAU / 4) * radius + UP * z)
                    )
                    for a in range(4)
                ]
            )
        for k in range(4):
            m._faces(
                [
                    m.bm.faces.new(
                        (rows[0][k - 1], rows[0][k], rows[1][k], rows[1][k - 1])
                    )
                ],
                "Bark",
            )
    crown(
        m,
        UP * 2.83,
        lean,
        [(0, 0), (1.2, 0.53), (1.17, 1.11), (0.73, 1.62), (0, 1.81)],
        7,
        "Olive",
        rng,
    )
    return m.finish()


def bush(m, seed):
    rng = Random(seed)
    for i in range(7):
        a = i * 2.3999
        d = radial(a)
        start = d * rng.uniform(0.36, 0.58) - UP * rng.uniform(0.0, 0.11)
        h = rng.uniform(0.67, 1.04)
        crown(
            m,
            start,
            d * 0.12,
            [(0, 0), (0.485, 0.3), (0.4, 0.69 * h), (0, h)],
            5,
            "BushLeaf",
            rng,
        )
    crown(
        m,
        Vector((0, 0, 0.31)),
        UP * 0.035,
        [(0, 0), (0.66, 0.32), (0.59, 0.62), (0, 0.91)],
        7,
        "BushTop",
        rng,
    )
    for i in range(15):
        d = radial(i * 2.3999)
        mid = d * rng.uniform(0.28, 0.8) + UP * rng.uniform(0.57, 0.74)
        tip = mid + d * 0.18 + UP * rng.uniform(0.26, 0.46)
        tangent = d.cross(UP) * 0.115
        fan = [mid - UP * 0.22, mid + tangent, tip, mid - tangent]
        points = [m.bm.verts.new(p) for p in fan]
        ridge = m.bm.verts.new(mid + d * 0.167)
        for k in range(4):
            m._faces([m.bm.faces.new((ridge, points[k - 1], points[k]))], "BushTop")
    return m.finish()


def lily(m):
    # A notch in the pad and a small flower rising above the waterline.
    center = m.bm.verts.new((0, 0, 0.015))
    prev = None
    for i in range(13):
        v = m.bm.verts.new(
            radial(i * (TAU - 0.46) / 12) * 0.505
            + UP * (0.025 + 0.016 * math.cos(3 * i))
        )
        if prev is not None:
            m._faces([m.bm.faces.new((center, prev, v))], "Lily")
        prev = v
    center = Vector((-0.093, 0.054, 0.03))
    for k in range(6):
        d = radial(k * TAU / 6)
        across = d.cross(UP)
        points = [
            center,
            center + 0.114 * d + 0.058 * across + UP * 0.054,
            center + 0.196 * d + UP * 0.139,
            center + 0.114 * d - 0.058 * across + UP * 0.054,
        ]
        m._faces([m.bm.faces.new([m.bm.verts.new(p) for p in points])], "FlowerWhite")
    m.blob(center + UP * 0.092, (0.07, 0.07, 0.092), "FlowerGold")
    return m.finish()
