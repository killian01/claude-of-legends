"""Tours de défense de Star Orchard. Les socles restent dans le décor après la chute.
Depuis la racine du projet, blender -b -P scripts/orchard/towers.py
"""

from math import cos, sin, tau, pi
from pathlib import Path
import sys
import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
import paint as p

bpy.context.preferences.filepaths.save_version = 0

# Couleurs d'arête, de creux et de surface. Les bleus et les rouges d'équipe
# se déclinent uniquement sur les pierres de lumière et sur leur serti.
abyss, shadow, deep = "080f21", "0e1a34", "13264d"
indigo, cobalt, azure, sky = "1c3565", "264b86", "42659b", "6486b2"
slate, mist, dew, silver = "334566", "697c9a", "adbfd5", "e4edea"
oak, bronze, amber, leaf, pale, shine = (
    "59372a",
    "93542c",
    "ce8939",
    "f0b857",
    "ffe39a",
    "fff4c9",
)
gold = (oak, amber, pale, leaf, bronze)
black = (abyss, deep, slate, indigo, shadow)
brass = (oak, bronze, leaf, amber, oak)
gilt = (bronze, leaf, shine, pale, amber)
blue = (shadow, indigo, sky, cobalt, deep)
edge = (shadow, azure, dew, sky, indigo)
light = (p.DARK, p.TEAM, p.LIGHT, "ffffff", p.TEAM)
front = Vector((0, 0, 1))
up = Vector((0, 1, 0))
signs = (-1, 1)


def point(pos, c):
    p.point(pos, c, 0)


def turn(v, a):
    x, y, z = v
    return Vector((x * cos(a) + z * sin(a), y, z * cos(a) - x * sin(a)))


def ring(n):
    return [tau * i / n for i in range(n)]


def connect(a, b, n):
    for j in range(n):
        k = (j + 1) % n
        p.faces.append((a + j, b + j, b + k, a + k))


def stack(rings):
    """Un seul volume continu entre les assises d'un piédestal ou d'un pilier."""
    start = len(p.verts)
    n = len(rings[0])
    for i, lev in enumerate(rings):
        assert len(lev) == n
        for xyz, c in lev:
            point(xyz, c)
        if i:
            connect(start + (i - 1) * n, start + i * n, n)
    last = start + (len(rings) - 1) * n
    p.faces.extend(
        [tuple(range(start, start + n)), tuple(reversed(range(last, last + n)))]
    )


def drum(rows, n=32, x=0, z=0):
    p.loft([(x, y, z, r, r) for y, r, t in rows], [t for y, r, t in rows], n)


def pier(rows, a=0):
    """Linteaux et colonnes taillées à huit pans. Coupe à chanfrein variable."""
    sections = []
    for y, x, z, w, d, b, c in rows:
        assert b < min(w, d)
        xy = [
            (w, d - b),
            (w - b, d),
            (-w + b, d),
            (-w, d - b),
            (-w, -d + b),
            (-w + b, -d),
            (w - b, -d),
            (w, -d + b),
        ]
        sections.append([(turn((x + i, y, z + j), a), c) for i, j in xy])
    stack(sections)


def wire(path, w, paint=gold, axis=front, closed=False, height=0.9):
    """Ruban biseauté suivant le profil exact de la maçonnerie."""
    v = list(map(Vector, path))
    start = len(p.verts)
    n = len(v)
    widths = w if isinstance(w, list) else [w] * n
    assert len(widths) == n
    profile = [(-0.86, -0.68), (-1, 0.27), (-0.28, 0.96), (0.79, 0.62), (1, -0.68)]
    if max(widths) <= 0.032:
        profile = [(-1, -0.12), (-0.2, 0.96), (1, -0.12)]
        paint = (paint[1], paint[2], paint[4])
    stride = len(profile)
    for i, pt in enumerate(v):
        a, b = (pt - v[i - 1]).normalized(), (v[(i + 1) % n] - pt).normalized()
        if not closed:
            if i == 0:
                a = b
            if i == n - 1:
                b = a
        along = (a + b).normalized()
        u = along.cross(axis).normalized()
        normal = u.cross(along).normalized()
        t = widths[i]
        miter = t / max(0.36, along.dot(a))
        for shade, (dx, dz) in zip(paint, profile):
            point(pt + u * (dx * miter) + normal * (dz * t * height), shade)
        if i or closed:
            connect(start + ((i - 1) % n) * stride, start + i * stride, stride)
    if not closed:
        p.faces.extend(
            [
                tuple(range(start, start + stride)),
                tuple(reversed(range(start + (n - 1) * stride, start + n * stride))),
            ]
        )


def face_line(points, w, c=gold, a=0, loop=False, relief=0.86):
    wire([turn(v, a) for v in points], w, c, turn(front, a), loop, relief)


def medallion(x, y, z, w, h, depth, c=gold, a=0, tips=0):
    n = tips * 2 if tips else 4
    start = len(p.verts)
    for i in range(n):
        angle = i * tau / n
        f = 0.25 if tips and i % 2 else 1
        tint = c[(2, 0, 3, 1, 4, 0, 3, 1)[i % 8]] if tips else c[(2, 3, 0, 1)[i]]
        point(turn((x + f * w * sin(angle), y + f * h * cos(angle), z), a), tint)
    point(turn((x, y, z + depth), a), c[2])
    for j in range(n):
        p.faces.append((start + j, start + n, start + (j + 1) % n))
    p.faces.append(tuple(range(start, start + n)))


def circ(radius, y, w, hue=gold, n=44):
    wire([(radius * cos(t), y, radius * sin(t)) for t in ring(n)], w, hue, up, True)


def floor_rays(n, r, y, length, w):
    for i, t in enumerate(ring(n)):
        f = [1, 0.43, 0.69, 0.43][i % 4]
        wire(
            [
                turn((0, y, r + f * along), t)
                for along in (-length, 0.014, length * 0.83)
            ],
            [0.002, w * f, 0.002],
            gold,
            up,
            height=0.32,
        )


def diamond(y, width, half, thick, d, z=0, tilt=0):
    """Double bordure à biseaux, fermée à l'intérieur et à l'extérieur."""
    outline = [(0, half), (width, 0), (0, -half), (-width, 0)]
    start = len(p.verts)
    shell = [
        (0, -d * 0.68, shadow),
        (0, d * 0.63, slate),
        (0.16, d, leaf),
        (0.29, d, pale),
        (0.38, d * 0.87, sky),
        (0.70, d * 0.88, dew),
        (0.82, d, silver),
        (1, d * 0.61, p.LIGHT),
        (1, -d * 0.63, p.TEAM),
        (0.76, -d, sky),
        (0.18, -d, amber),
    ]
    for i, (shrink, dep, color) in enumerate(shell):
        scale = 1 - shrink * thick / width
        for u, v in outline:
            point(turn((u * scale, y + v * scale, z + dep), tilt), color)
        connect(start + i * 4, start + ((i + 1) % len(shell)) * 4, 4)


def gem(y, w, h, z=0):
    # Taille en navette. Les grandes facettes traversent les deux flancs.
    shape = [(-1, 0.004), (-0.31, 0.84), (0.13, 1), (0.4, 0.8), (1, 0.004)]
    n = 8
    for j in range(n):
        for k in range(len(shape) - 1):
            start = len(p.verts)
            for layer, index in ((k, j), (k + 1, j), (k + 1, j + 1), (k, j + 1)):
                a = tau * index / n + 0.095
                dy, r = shape[layer]
                shade = [
                    p.DARK,
                    p.LIGHT,
                    p.TEAM,
                    p.DARK,
                    p.DARK,
                    p.TEAM,
                    p.LIGHT,
                    p.TEAM,
                ][j]
                if layer == 4:
                    shade = "ffffff"
                elif layer == 0:
                    shade = p.LIGHT
                elif layer == 3:
                    shade = [
                        p.TEAM,
                        "ffffff",
                        p.LIGHT,
                        p.TEAM,
                        p.LIGHT,
                        p.LIGHT,
                        "ffffff",
                        p.TEAM,
                    ][j]
                elif layer == 2:
                    shade = [
                        p.TEAM,
                        p.LIGHT,
                        p.TEAM,
                        p.LIGHT,
                        p.TEAM,
                        p.TEAM,
                        p.LIGHT,
                        p.TEAM,
                    ][j]
                    if index == 2 and j == 1:
                        shade = "f7ffff"
                point((w * r * cos(a), y + h * dy, z + w * r * sin(a)), shade)
            p.faces.append(tuple(range(start, start + 4)))


def base(variant):
    # Même disque d'assise et même rayon de capture que la sentinelle.
    rows = [
        (-0.2, 2.339, abyss),
        (0.061, 2.339, deep),
        (0.122, 2.303, slate),
        (0.156, 2.275, mist),
        (0.169, 2.188, slate),
        (0.186, 2.152, shadow),
        (0.249, 2.152, deep),
        (0.285, 2.122, mist),
        (0.296, 2.086, dew),
        (0.298, 2.025, mist),
    ]
    if variant == "a":
        rows.extend(
            [
                (0.31, 1.976, bronze),
                (0.353, 1.968, amber),
                (0.379, 1.936, leaf),
                (0.385, 1.878, bronze),
                (0.389, 1.83, slate),
                (0.397, 1.78, shadow),
                (0.562, 1.746, indigo),
                (0.618, 1.697, azure),
                (0.62, 1.34, deep),
            ]
        )
        drum(rows, 48)
        circ(1.643, 0.627, 0.019)
        floor_rays(16, 1.519, 0.627, 0.092, 0.043)
    elif variant == "b":
        rows.extend(
            [
                (0.339, 2.008, bronze),
                (0.38, 1.97, leaf),
                (0.39, 1.922, bronze),
                (0.421, 1.867, deep),
                (0.528, 1.826, indigo),
                (0.58, 1.79, azure),
                (0.596, 1.756, cobalt),
                (0.60, 1.326, deep),
            ]
        )
        drum(rows, 56)
        circ(1.716, 0.609, 0.017)
        circ(1.411, 0.61, 0.022, brass)
        floor_rays(40, 1.56, 0.604, 0.129, 0.054)
    else:
        rows.extend(
            [
                (0.32, 1.982, bronze),
                (0.361, 1.98, leaf),
                (0.393, 1.941, amber),
                (0.399, 1.875, bronze),
                (0.417, 1.846, shadow),
                (0.57, 1.842, cobalt),
                (0.621, 1.788, azure),
                (0.626, 0.136, shadow),
            ]
        )
        drum(rows, 48)
        circ(1.745, 0.633, 0.021)
        circ(0.428, 0.638, 0.019)
        floor_rays(16, 0.275, 0.635, 0.124, 0.068)
        for t in (0, pi):
            for i in range(-2, 3):
                angle = t + i * 0.226
                wire(
                    [
                        turn((0, 0.635, d), angle)
                        for d in (1.05 if i == 0 else 1.316, 1.495, 1.681)
                    ],
                    [0.002, 0.087 if i == 0 else 0.046, 0.002],
                    brass,
                    up,
                    height=0.23,
                )


def save(k):
    # L'avant de la fenêtre Blender correspond au sud de la vue du joueur.
    p.verts[:] = [(x, y, -z) for x, y, z in p.verts]
    p.faces[:] = [tuple(reversed(f)) for f in p.faces]
    offset = {"a": -5.7, "b": 0, "c": 5.7, "s": 12.5, "m": 25}[k[0]]
    name = {
        "a": "spire",
        "b": "astrolabe",
        "c": "portico",
        "s": "sanctum",
        "m": "crescent",
    }[k[0]] + {
        "": "",
        "g": "Gem",
        "b": "Base",
    }[k[1:]]
    p.save(name, (offset, 0, 0))
    obj = bpy.data.objects[name]
    obj.name = (
        {
            "a": "Flèche",
            "b": "Astrolabe",
            "c": "Portique",
            "s": "Sanctuaire",
            "m": "Croissant",
        }[k[0]]
        + " · "
        + {"": "Structure", "g": "Cristal", "b": "Socle"}[k[1:]]
    )
    if k.endswith("g"):
        shader = obj.data.materials[0].node_tree
        shader.links.new(
            next(n for n in shader.nodes if n.type == "VERTEX_COLOR").outputs["Color"],
            shader.nodes["Principled BSDF"].inputs["Emission Color"],
        )
        shader.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.2


def spire():
    base("a")
    save("ab")
    # Les quatre angles du fût se prolongent en nervures dans le soubassement.
    drum(
        [
            (0.594, 1.361, abyss),
            (0.668, 1.368, slate),
            (0.79, 1.307, indigo),
            (0.847, 1.303, shadow),
            (0.875, 1.306, oak),
            (0.89, 1.306, amber),
            (0.916, 1.306, leaf),
            (0.933, 1.293, bronze),
            (0.954, 1.226, indigo),
            (0.957, 1.142, shadow),
        ],
        16,
    )
    levels = [
        (0.936, 1.012, shadow),
        (1.095, 0.985, indigo),
        (1.395, 0.928, deep),
        (2.067, 0.852, indigo),
        (3.31, 0.753, deep),
        (4.76, 0.704, deep),
        (6.14, 0.656, indigo),
        (7.13, 0.636, cobalt),
        (7.417, 0.638, sky),
        (7.51, 0.596, indigo),
        (7.569, 0.538, slate),
        (7.585, 0.12, shadow),
    ]
    pier([(y, 0, 0, r, r, r * 0.307, c) for y, r, c in levels])

    def at(y):
        for (u, lower, _), (v, upper, _) in zip(levels, levels[1:]):
            if u <= y <= v:
                return lower + (y - u) * (upper - lower) / (v - u)
        raise ValueError(y)

    for a in ring(4):
        for s in signs:
            face_line(
                [(r * 0.672 * s, y, r + 0.011) for y, r, _ in levels[:-2]],
                0.022,
                gold,
                a,
            )
            # Une ligne centrale gravée dans le panneau, avec un filet en retrait.
            cuts = [
                (0.19, 1.783),
                (0.438, 2.1),
                (0.376, 3.31),
                (0.338, 4.76),
                (0.303, 6.14),
                (0.24, 6.55),
                (0.0, 7.193),
            ]
            face_line(
                [(x * s, y, at(y) + 0.011) for x, y in cuts],
                [0.003, 0.018, 0.012, 0.013, 0.015, 0.022, 0.028],
                brass,
                a,
            )
            face_line(
                [
                    (x * s, y, at(y) + 0.021)
                    for x, y in [(0, 1.23), (0.25, 1.93), (0.18, 2.6)]
                ],
                [0.034, 0.021, 0.003],
                gold,
                a,
            )
        face_line(
            [(0, y, at(y) + 0.022) for y in (1.67, 2.1, 3.31, 4.76, 5.691)],
            [0.018, 0.033, 0.019, 0.018, 0.028],
            gold,
            a,
        )
        medallion(0, 2.36, at(2.36) + 0.039, 0.104, 0.33, 0.083, gold, a)
        medallion(0, 5.98, at(5.98) + 0.043, 0.327, 0.813, 0.12, gold, a, 4)
        medallion(0, 5.98, at(5.98) + 0.159, 0.088, 0.21, 0.057, light, a)
        # Contreforts biseautés amincis, une arête franche vers le sommet.
        cols = [
            (0.866, 1.275, 0.237, 0.147, deep),
            (0.977, 1.269, 0.251, 0.152, slate),
            (1.115, 1.213, 0.236, 0.149, indigo),
            (1.615, 1.107, 0.203, 0.13, cobalt),
            (2.074, 1.025, 0.165, 0.128, deep),
            (3.31, 0.922, 0.135, 0.117, indigo),
            (4.76, 0.845, 0.114, 0.079, cobalt),
            (6.14, 0.77, 0.097, 0.07, azure),
            (7.134, 0.744, 0.074, 0.065, sky),
            (7.455, 0.699, 0.038, 0.071, dew),
        ]
        ang = a + pi / 4
        pier([(y, 0, z, w, d, 0.38 * min(w, d), c) for y, z, w, d, c in cols], ang)
        face_line(
            [(0, y, z + d + 0.015) for y, z, w, d, c in cols],
            [0.056, 0.057, 0.049, 0.043, 0.036, 0.027, 0.02, 0.018, 0.015, 0.003],
            gold,
            ang,
        )
    # La fourche rejoint les extrémités du losange et disparaît dans sa tranche.
    for s in signs:
        side = [
            (6.375, 0.561, 0.134, 0.348, deep),
            (7.29, 0.625, 0.135, 0.318, indigo),
            (7.636, 0.664, 0.142, 0.25, cobalt),
            (8.291, 0.729, 0.114, 0.194, azure),
            (8.833, 0.792, 0.084, 0.144, sky),
            (9.034, 0.703, 0.069, 0.12, dew),
        ]
        pier([(y, x * s, 0, w, d, 0.54 * w, c) for y, x, w, d, c in side])
        for a in (0, pi):
            face_line(
                [(s * x, y, d + 0.013) for y, x, w, d, c in side],
                [0.005, 0.028, 0.034, 0.025, 0.02, 0.005],
                gold,
                a,
            )
    diamond(8.813, 0.822, 1.514, 0.169, 0.103)
    for a in (0, pi):
        medallion(0, 7.407, 0.637, 0.125, 0.158, 0.051, gold, a)
        face_line(
            [(-0.399, 7.46, 0.63), (0, 7.266, 0.655), (0.399, 7.46, 0.63)],
            [0.014, 0.034, 0.014],
            brass,
            a,
        )
    save("a")
    gem(8.794, 0.298, 0.78)
    save("ag")


def observatory():
    base("b")
    save("bb")
    # La galerie est portée par huit consoles. Le haut du fût est plus sombre
    # à l'intrados et reçoit l'or du cadran sous sa corniche.
    drum(
        [
            (0.584, 1.311, shadow),
            (0.66, 1.362, indigo),
            (0.708, 1.351, azure),
            (0.81, 1.164, cobalt),
            (0.948, 1.11, indigo),
            (1.095, 1.095, shadow),
            (1.139, 1.117, bronze),
            (1.195, 1.117, amber),
            (1.217, 1.096, leaf),
            (1.233, 1.08, bronze),
            (1.255, 1.015, shadow),
            (1.361, 0.935, cobalt),
            (1.841, 0.849, deep),
            (2.788, 0.719, indigo),
            (3.923, 0.677, deep),
            (5.329, 0.694, indigo),
            (5.947, 0.75, deep),
            (6.218, 0.782, shadow),
            (6.632, 1.056, abyss),
            (6.846, 1.203, deep),
            (6.949, 1.314, shadow),
        ],
        24,
    )
    for i, a in enumerate(ring(8)):
        ang = a + tau / 16
        profile = [
            (1.233, 0.978, 0.195, 0.103, slate),
            (1.453, 0.92, 0.187, 0.122, indigo),
            (2.24, 0.806, 0.161, 0.118, cobalt),
            (3.216, 0.709, 0.137, 0.116, indigo),
            (4.729, 0.699, 0.125, 0.11, indigo),
            (5.521, 0.729, 0.136, 0.132, cobalt),
            (5.956, 0.758, 0.14, 0.164, indigo),
            (6.306, 0.89, 0.152, 0.172, cobalt),
            (6.66, 1.098, 0.177, 0.167, azure),
            (6.903, 1.2, 0.193, 0.165, deep),
        ]
        pier([(y, 0, z, w, d, 0.38 * min(w, d), c) for y, z, w, d, c in profile], ang)
        face_line(
            [(0, y, z + d + 0.011) for y, z, w, d, c in profile],
            [0.047, 0.027, 0.02, 0.017, 0.017, 0.022, 0.031, 0.027, 0.019, 0.036],
            gold,
            ang,
        )
        for s in signs:
            face_line(
                [
                    (s * 0.067, 6.724, 1.29),
                    (s * 0.047, 6.614, 1.244),
                    (0, 6.432, 1.139),
                ],
                [0.002, 0.023, 0.011],
                brass,
                ang,
            )
        pts = [
            (0, y, r)
            for y, r in [
                (1.297, 1.002),
                (1.845, 0.866),
                (2.807, 0.728),
                (3.93, 0.682),
                (4.97, 0.708),
            ]
        ]
        face_line(pts, [0.024, 0.016, 0.009, 0.012, 0.02], brass, a)
        medallion(0, 2.1, 0.836, 0.096, 0.325, 0.048, gold, a)
        if i % 2 == 0:
            # Rose des vents sur le parement, son cercle est inscrit dans la pierre.
            profile = [
                (0.32, 0.68, shadow),
                (0.373, 0.797, deep),
                (0.369, 0.831, bronze),
                (0.344, 0.853, leaf),
                (0.322, 0.863, pale),
                (0.304, 0.864, bronze),
                (0.287, 0.852, shadow),
                (0.269, 0.858, indigo),
                (0.089, 0.861, deep),
            ]
            stack(
                [
                    [
                        (turn((r * sin(theta), 5.239 + r * cos(theta), d), a), c)
                        for theta in ring(32)
                    ]
                    for r, d, c in profile
                ]
            )
            medallion(0, 5.239, 0.874, 0.257, 0.445, 0.093, gold, a, 4)
            medallion(0, 5.239, 0.958, 0.072, 0.126, 0.041, light, a)
        else:
            medallion(0, 5.223, 0.762, 0.145, 0.384, 0.079, brass, a)
    drum(
        [
            (6.856, 1.273, abyss),
            (6.931, 1.376, indigo),
            (6.964, 1.383, bronze),
            (7.009, 1.419, leaf),
            (7.034, 1.436, pale),
            (7.067, 1.46, deep),
            (7.209, 1.46, cobalt),
            (7.271, 1.442, indigo),
            (7.302, 1.472, bronze),
            (7.352, 1.472, leaf),
            (7.404, 1.42, pale),
            (7.418, 1.337, slate),
            (7.435, 0.857, deep),
            (7.454, 0.791, bronze),
            (7.48, 0.753, amber),
            (7.507, 0.678, cobalt),
            (7.558, 0.592, indigo),
            (7.587, 0.266, shadow),
        ],
        48,
    )
    circ(1.296, 7.437, 0.018)
    floor_rays(32, 1.094, 7.451, 0.174, 0.059)
    for i, ang in enumerate(ring(32)):
        medallion(
            0,
            7.17,
            1.456,
            0.121 if i % 4 == 0 else 0.046,
            0.092 if i % 4 == 0 else 0.043,
            0.024,
            gilt if i % 4 == 0 else gold,
            ang,
        )
    # Deux gonds latéraux, sur le même diamètre incliné que le méridien.
    mid = 8.865

    def orbit(t, r):
        return r * cos(t), mid + r * (0.255 * cos(t) - 0.405 * sin(t)), r * sin(t)

    axis = Vector((-0.255, 1, 0.405)).normalized()
    for s in signs:
        y0 = mid + 0.255 * 1.155 * s
        pier(
            [
                (y, x * s, 0, w, d, 0.44 * w, c)
                for y, x, w, d, c in [
                    (7.421, 1.031, 0.18, 0.217, shadow),
                    (7.521, 1.049, 0.16, 0.182, slate),
                    (7.761, 1.092, 0.116, 0.156, indigo),
                    (y0 - 0.226, 1.158, 0.071, 0.122, cobalt),
                    (y0 - 0.059, 1.158, 0.098, 0.125, amber),
                    (y0 + 0.02, 1.158, 0.097, 0.117, pale),
                ]
            ]
        )
        for a in (0, pi):
            face_line(
                [
                    (s * 1.068, 7.502, 0.192),
                    (s * 1.093, 7.765, 0.163),
                    (s * 1.157, y0 - 0.112, 0.124),
                ],
                [0.031, 0.016, 0.013],
                gold,
                a,
            )
        for a in (0, pi):
            medallion(
                s * 1.155 if a == 0 else -s * 1.155,
                y0,
                0.122,
                0.105,
                0.148,
                0.037,
                gold,
                a,
            )
    for r, w, c in [(1.157, 0.054, gilt), (1.268, 0.021, gold)]:
        wire([orbit(t, r) for t in ring(52)], w, c, axis, True)
    for i, t in enumerate(ring(24)):
        major = i % 6 == 0
        wire(
            [orbit(t, r) for r in (1.098, 1.238, 1.418 if major else 1.303)],
            [0.009, 0.082 if major else 0.031, 0.003],
            gilt if major else gold,
            axis,
        )
    diamond(mid, 0.796, 1.462, 0.148, 0.085)
    save("b")
    gem(mid, 0.323, 0.724)
    save("bg")


def portico():
    base("c")
    save("cb")
    # Les deux piédroits et l'arc sont taillés dans un seul maillage.
    # Chaque station relie le bord intérieur, le parement et le bord extérieur.
    half = [
        (0.55, 1.29, 1.515, 1.29, 0.552, shadow),
        (0.589, 1.44, 1.461, 1.44, 0.548, indigo),
        (0.679, 2.52, 1.335, 2.52, 0.451, cobalt),
        (0.703, 3.98, 1.304, 3.98, 0.424, deep),
        (0.65, 4.832, 1.285, 4.984, 0.409, indigo),
        (0.534, 5.299, 1.247, 5.674, 0.424, cobalt),
        (0.364, 5.686, 1.146, 6.32, 0.436, indigo),
        (0.167, 6.006, 0.927, 6.927, 0.439, deep),
        (0, 6.207, 0.653, 7.303, 0.425, indigo),
    ]
    full = (
        half
        + [(0, 6.207, 0, 7.651, 0.424, cobalt)]
        + [(-x, y, -u, v, d, c) for x, y, u, v, d, c in reversed(half)]
    )
    # À la clef, le même point le long de l'intrados est remplacé par un arc bref.
    full[8] = (0.056, 6.149, 0.653, 7.303, 0.425, indigo)
    full[10] = (-0.056, 6.149, -0.653, 7.303, 0.425, indigo)

    def sample(row, f, sign=1, raise_by=0):
        x, y, u, v, d, _ = row
        return (x + f * (u - x), y + f * (v - y), sign * (d + raise_by))

    contours = []
    for row in full:
        x, y, u, v, d, c = row
        contours.append(
            [
                ((x + f * (u - x), y + f * (v - y), z), hue)
                for f, z, hue in [
                    (0, -d + 0.093, deep),
                    (0, d - 0.093, shadow),
                    (0.133, d, azure),
                    (0.205, d, c),
                    (0.789, d, c),
                    (0.882, d, cobalt),
                    (1, d - 0.107, slate),
                    (1, -d + 0.107, deep),
                    (0.882, -d, cobalt),
                    (0.789, -d, c),
                    (0.205, -d, c),
                    (0.133, -d, azure),
                ]
            ]
        )
    stack(contours)
    for a in (0, pi):
        for f, w, hue in (
            (0.153, 0.026, gold),
            (0.237, 0.012, brass),
            (0.863, 0.026, gold),
        ):
            face_line([sample(row, f, 1, 0.013) for row in full[1:-1]], w, hue, a)
        # Clef de voûte étoilée et nervures de l'ogive.
        medallion(0, 6.969, 0.457, 0.395, 0.568, 0.131, gilt, a, 4)
        medallion(0, 6.969, 0.566, 0.083, 0.167, 0.04, light, a)
        for s in signs:

            def at(i, f):
                u, v, z = sample(full[i], f, 1, 0.027)
                return (s * u, v, z + (0.006 if i == 1 else 0))

            face_line(
                [
                    at(1, 0.52),
                    at(1, 0.396),
                    at(2, 0.347),
                    at(3, 0.387),
                    at(4, 0.439),
                    at(5, 0.571),
                    at(6, 0.61),
                    at(7, 0.554),
                    at(8, 0.409),
                    (0, 6.903, 0.481),
                ],
                [0.022, 0.017, 0.013, 0.011, 0.014, 0.017, 0.021, 0.022, 0.012, 0.009],
                gold,
                a,
            )
            face_line(
                [
                    at(1, 0.52),
                    at(1, 0.676),
                    at(2, 0.704),
                    at(3, 0.667),
                    at(4, 0.6),
                    at(5, 0.571),
                ],
                [0.022, 0.017, 0.013, 0.011, 0.014, 0.021],
                brass,
                a,
            )
            medallion(1.021 * s, 3.79, 0.448, 0.086, 0.467, 0.06, gold, a)
            medallion(s * 1.065, 2.111, 0.531, 0.079, 0.173, 0.047, brass, a)
    for s in signs:
        pier(
            [
                (y, x * s, 0, w, d, b, c)
                for y, x, w, d, b, c in [
                    (0.588, 1.014, 0.562, 0.719, 0.161, shadow),
                    (0.706, 1.014, 0.562, 0.719, 0.161, slate),
                    (0.769, 1.014, 0.537, 0.683, 0.147, indigo),
                    (0.893, 1.014, 0.477, 0.631, 0.131, deep),
                    (1.089, 1.014, 0.463, 0.596, 0.137, cobalt),
                    (1.142, 1.014, 0.51, 0.618, 0.132, bronze),
                    (1.211, 1.014, 0.521, 0.627, 0.133, leaf),
                    (1.246, 1.014, 0.508, 0.613, 0.132, pale),
                    (1.267, 1.014, 0.49, 0.59, 0.131, deep),
                    (1.401, 1.014, 0.49, 0.59, 0.131, indigo),
                    (1.49, 1.014, 0.435, 0.544, 0.11, cobalt),
                ]
            ]
        )
        # Fine flèche de chaque côté, sur les retombées de l'arc.
        side = [
            (4.713, 1.132, 0.133, 0.206, deep),
            (5.118, 1.182, 0.183, 0.263, cobalt),
            (6.256, 1.18, 0.199, 0.32, indigo),
            (6.864, 1.156, 0.183, 0.309, deep),
            (7.164, 1.129, 0.178, 0.296, cobalt),
            (7.231, 1.127, 0.205, 0.317, amber),
            (7.279, 1.126, 0.21, 0.313, pale),
            (7.31, 1.124, 0.197, 0.297, indigo),
            (7.453, 1.12, 0.166, 0.273, azure),
            (7.591, 1.12, 0.157, 0.257, indigo),
            (8.657, 1.092, 0.032, 0.048, azure),
            (8.761, 1.092, 0.031, 0.047, leaf),
            (8.917, 1.091, 0.004, 0.006, pale),
        ]
        pier([(y, x * s, 0, w, d, 0.417 * w, c) for y, x, w, d, c in side])
        for a in (0, pi):
            face_line(
                [(s * x, y, d + 0.011) for y, x, w, d, c in side[:5]],
                [0.004, 0.012, 0.017, 0.021, 0.013],
                gold,
                a,
            )
            face_line(
                [(s * x, y, d + 0.008) for y, x, w, d, c in side[8:-2]],
                [0.037, 0.028, 0.004],
                gold,
                a,
            )
            medallion(s * 1.183, 6.325, 0.332, 0.123, 0.285, 0.056, gold, a)
    # Pendentif dans la baie, relié au sommet de la voûte.
    drum(
        [
            (5.039, 0.02, amber),
            (5.449, 0.055, leaf),
            (5.561, 0.128, pale),
            (5.65, 0.093, bronze),
            (5.695, 0.031, leaf),
            (6.111, 0.035, amber),
            (6.258, 0.106, bronze),
        ],
        8,
    )
    diamond(4.633, 0.247, 0.577, 0.051, 0.056)
    # Les deux archivoltes épousent la monture de la pierre.
    diamond(8.831, 0.918, 1.496, 0.153, 0.17)
    for s in signs:
        course = [
            (6.411, 0.87, 0.179, 0.221, shadow),
            (6.936, 0.777, 0.202, 0.274, indigo),
            (7.365, 0.638, 0.166, 0.239, cobalt),
            (7.868, 0.669, 0.126, 0.184, indigo),
            (8.384, 0.789, 0.089, 0.147, azure),
            (8.824, 0.914, 0.063, 0.133, dew),
        ]
        pier([(y, x * s, 0, w, d, w * 0.46, c) for y, x, w, d, c in course])
        for a in (0, pi):
            face_line(
                [(s * x, y, d + 0.012) for y, x, w, d, c in course],
                [0.041, 0.033, 0.026, 0.023, 0.02, 0.012],
                gold,
                a,
            )
    save("c")
    gem(8.83, 0.332, 0.776)
    gem(4.633, 0.086, 0.252)
    save("cg")


def sanctum():
    # A shallow stair ring supports a wide astrolabe. The bearings meet
    # the rim on its diameter and leave a clear view of the central gem.
    drum(
        [
            (-0.13, 3.31, abyss),
            (0.047, 3.31, slate),
            (0.11, 3.26, mist),
            (0.126, 3.13, cobalt),
            (0.26, 3.11, indigo),
            (0.296, 3.054, sky),
            (0.307, 2.91, slate),
            (0.431, 2.903, deep),
            (0.462, 2.871, amber),
            (0.49, 2.818, pale),
            (0.496, 2.652, slate),
            (0.623, 2.63, indigo),
            (0.683, 2.56, cobalt),
            (0.701, 2.48, slate),
            (0.754, 2.462, shadow),
            (0.831, 2.403, indigo),
            (0.991, 2.389, cobalt),
            (1.04, 2.437, bronze),
            (1.091, 2.469, leaf),
            (1.118, 2.412, pale),
            (1.131, 2.162, slate),
            (1.139, 1.951, deep),
            (1.163, 1.86, p.DARK),
            (1.194, 1.793, p.TEAM),
            (1.214, 1.64, p.LIGHT),
            (1.258, 1.421, p.DARK),
            (1.269, 0.701, deep),
            (1.419, 0.614, amber),
            (1.483, 0.561, leaf),
            (1.551, 0.423, p.TEAM),
            (1.578, 0.369, p.LIGHT),
        ],
        48,
    )
    circ(2.237, 1.147, 0.021, brass)
    circ(1.364, 1.277, 0.026, gold)
    floor_rays(24, 1.1, 1.282, 0.218, 0.048)
    for i, a in enumerate(ring(16)):
        medallion(0, 0.914, 2.384, 0.15, 0.112, 0.057, gold, a)
    for i, a in enumerate(ring(8)):
        upper = i % 2 == 0
        # The four abutments each carry one of the ring's trunnions.
        rows = [
            (0.028, 2.924, 0.364, 0.373, slate),
            (0.168, 2.924, 0.36, 0.359, indigo),
            (0.234, 2.889, 0.346, 0.342, leaf),
            (0.289, 2.849, 0.337, 0.349, bronze),
            (0.666, 2.637, 0.31, 0.313, deep),
            (0.844, 2.574, 0.311, 0.30, indigo),
            (1.093, 2.449, 0.29, 0.26, cobalt),
            (1.186, 2.435, 0.315, 0.295, leaf),
            (1.239, 2.438, 0.294, 0.266, amber),
            (1.292, 2.427, 0.267, 0.254, deep),
        ]
        height = 2.61 if upper else 1.68
        rows.extend(
            [
                (height - 0.17, 2.353, 0.22, 0.21, cobalt),
                (height - 0.095, 2.353, 0.251, 0.235, bronze),
                (height - 0.047, 2.353, 0.251, 0.233, pale),
                (height, 2.353, 0.197, 0.206, indigo),
            ]
        )
        pier([(y, 0, z, w, d, 0.38 * min(w, d), c) for y, z, w, d, c in rows], a)
        face_line(
            [(0, y, z + d + 0.011) for y, z, w, d, c in rows[3:7]],
            [0.071, 0.048, 0.036, 0.027],
            gold,
            a,
        )
        medallion(
            0,
            (height + 1.285) * 0.5,
            2.631,
            0.114,
            0.32 if upper else 0.143,
            0.052,
            gold,
            a,
        )
        x, _, z = turn((0, 0, 2.353), a)
        drum(
            [
                (height - 0.025, 0.193, slate),
                (height + 0.106, 0.174, p.TEAM),
                (height + 0.326, 0.008, p.LIGHT),
            ],
            6,
            x,
            z,
        )
    # A stepped orrery framing the gemstone. The inclined circle
    # crosses the equator and rises behind the gem.
    circ(2.351, 2.596, 0.076, gold)
    circ(2.246, 2.596, 0.027, light)
    for ang in ring(32):
        wire(
            [turn((0, 2.604, r), ang) for r in (2.156, 2.343, 2.534)],
            [0.002, 0.058, 0.002],
            gilt,
            up,
        )
    for r, w, paint in [(2.352, 0.058, gold), (2.249, 0.022, gilt)]:
        wire(
            [(r * cos(a), 3.71 - 0.75 * r * sin(a), r * sin(a)) for a in ring(64)],
            w,
            paint,
            Vector((0, 1, 0.75)).normalized(),
            True,
        )
    save("s")
    gem(3.987, 1.392, 2.306)
    save("sg")


def crescent():
    # Tour de la terrasse. Le fût et ses contreforts montent jusqu'au
    # berceau de la lune. La base repose sur le promontoire à 2,19 m.
    drum(
        [
            (-0.08, 3.54, abyss),
            (0.2, 3.54, slate),
            (0.31, 3.46, dew),
            (0.32, 3.33, bronze),
            (0.52, 3.29, leaf),
            (0.57, 3.18, pale),
            (0.62, 3.08, deep),
            (0.91, 3.08, slate),
            (1.07, 2.95, sky),
            (1.15, 2.84, oak),
            (1.32, 2.84, amber),
            (1.38, 2.73, leaf),
            (1.45, 2.61, shadow),
            (2.3, 2.51, indigo),
            (4.1, 2.15, cobalt),
            (9.6, 1.81, deep),
            (11.95, 1.92, indigo),
            (12.47, 2.14, azure),
            (12.52, 2.18, leaf),
            (12.68, 2.2, amber),
            (12.76, 2.21, shadow),
            (13.55, 2.64, indigo),
            (13.77, 2.94, azure),
            (13.89, 3.06, bronze),
            (14.1, 3.06, leaf),
            (14.16, 2.98, pale),
            (14.27, 2.77, slate),
            (14.44, 2.68, deep),
            (14.51, 2.58, amber),
            (14.61, 2.48, leaf),
            (14.62, 0.17, shadow),
        ],
        48,
    )
    for t in ring(8):
        pier(
            [
                (1.31, 0, 2.42, 0.66, 0.48, 0.13, bronze),
                (1.57, 0, 2.42, 0.66, 0.48, 0.13, leaf),
                (1.78, 0, 2.38, 0.61, 0.45, 0.12, azure),
                (4.2, 0, 2.08, 0.46, 0.39, 0.11, indigo),
                (9.7, 0, 1.75, 0.34, 0.31, 0.095, deep),
                (11.28, 0, 1.84, 0.39, 0.36, 0.1, cobalt),
                (12.5, 0, 2.04, 0.45, 0.42, 0.12, azure),
                (12.68, 0, 2.08, 0.49, 0.43, 0.13, leaf),
                (12.78, 0, 2.1, 0.48, 0.43, 0.12, bronze),
                (13.74, 0, 2.5, 0.51, 0.36, 0.13, deep),
            ],
            t,
        )
        face_line(
            [
                (0, 1.66, 2.90),
                (0, 4.2, 2.462),
                (0, 9.7, 2.055),
                (0, 11.28, 2.195),
                (0, 12.51, 2.46),
            ],
            [0.18, 0.098, 0.067, 0.088, 0.158],
            gold,
            t,
        )
        # Baies lumineuses serties entre les contreforts.
        a = t + pi / 8
        window = [
            (0, 3.16, 2.32),
            (0.39, 5.25, 2.07),
            (0.27, 9.24, 1.846),
            (0, 11.33, 1.89),
            (-0.27, 9.24, 1.846),
            (-0.39, 5.25, 2.07),
        ]
        face_line(window, 0.065, brass, a, True)
        face_line(
            [(0, 3.38, 2.306), (0, 5.25, 2.12), (0, 9.24, 1.86), (0, 11.05, 1.91)],
            [0.005, 0.302, 0.21, 0.005],
            light,
            a,
            False,
            0.48,
        )
        medallion(0, 7.83, 2.048, 0.227, 0.66, 0.112, gilt, a, 4)
        medallion(0, 13.28, 2.59, 0.37, 0.45, 0.26, light, t)
    # Garder le croissant incliné et l'étoile de la scène. Resserrer
    # la colonne entre son large pied et la monture du cristal.
    for i, (x, y, z) in enumerate(p.verts):
        f = 1 - 0.30 * min(1, max(0, (y - 1.52) / 2.64))
        p.verts[i] = x * f, y, z * f
    # Une console vient soutenir le bord inférieur de la lame dorée.
    pier(
        [
            (10.91, 0, 1.29, 0.41, 0.21, 0.08, deep),
            (11.62, 0, 1.52, 0.48, 0.33, 0.09, cobalt),
            (12.27, 0, 1.96, 0.53, 0.58, 0.12, indigo),
            (13.12, 0, 2.59, 0.66, 0.99, 0.14, azure),
            (13.39, 0, 2.59, 0.68, 1.10, 0.14, amber),
            (13.54, 0, 2.59, 0.68, 1.10, 0.14, leaf),
            (13.78, 0, 2.54, 0.52, 0.98, 0.12, bronze),
        ]
    )
    drum(
        [
            (14.58, 1.56, shadow),
            (14.87, 1.51, deep),
            (14.97, 1.41, amber),
            (15.09, 1.39, leaf),
            (15.19, 1.32, pale),
            (15.26, 1.18, slate),
            (15.61, 1.08, indigo),
            (15.71, 1.03, leaf),
            (15.79, 0.93, shadow),
            (15.8, 0.12, deep),
        ]
    )
    for side in signs:
        pier(
            [
                (14.6, 1.31 * side, 0, 0.37, 0.31, 0.095, deep),
                (15.17, 1.3 * side, 0, 0.34, 0.29, 0.081, azure),
                (15.37, 1.3 * side, 0, 0.32, 0.28, 0.085, leaf),
                (16.15, 1.38 * side, 0, 0.23, 0.22, 0.076, cobalt),
                (16.93, 1.57 * side, 0, 0.14, 0.12, 0.04, amber),
                (18.28, 1.74 * side, 0, 0.016, 0.016, 0.005, pale),
            ]
        )
    diamond(18.20, 1.46, 2.73, 0.254, 0.143)
    save("m")
    gem(18.20, 0.69, 1.48)
    save("mg")


spire()
observatory()
portico()
sanctum()
crescent()
p.finish("towers.json")

# Le format temps réel dédouble les sommets où les aplats de couleur changent.
# Dans le fichier d'atelier, reporter ces couleurs sur les coins de faces
# permet d'éditer une pierre fermée sans effacer ses différentes facettes.
for obj in bpy.context.scene.objects:
    mesh = obj.data
    jewel = obj.name.endswith("Cristal")
    if jewel:
        paint = mesh.color_attributes["Paint"]
        layer = mesh.color_attributes.new(
            name="Facettes", type="BYTE_COLOR", domain="CORNER"
        )
        for loop in mesh.loops:
            layer.data[loop.index].color_srgb = paint.data[loop.vertex_index].color_srgb
        mesh.color_attributes.remove(paint)
        mesh.color_attributes["Facettes"].name = "Paint"
        mesh.color_attributes.active_color_index = 0
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if jewel:
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0001)
        ends = bmesh.ops.holes_fill(
            bm, edges=[e for e in bm.edges if e.is_boundary], sides=8
        )
        colors = bm.loops.layers.color.get("Paint")
        for f in ends["faces"]:
            for loop in f.loops:
                loop[colors] = (0.78, 0.93, 1.0, 1.0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    assert all(e.is_contiguous for e in bm.edges), obj.name
    assert all(f.calc_area() > 1e-10 for f in bm.faces), obj.name
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    assert not mesh.validate(), obj.name
    obj.vertex_groups.clear()
bpy.ops.object.select_all(action="DESELECT")
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            view = area.spaces.active
            view.shading.color_type = "VERTEX"
            view.overlay.show_overlays = False
            view.region_3d.view_distance = 35
            view.region_3d.view_location = (11, 0, 11)
            view.region_3d.view_rotation = Vector((0.21, 1, -0.28)).to_track_quat(
                "-Z", "Y"
            )
bpy.ops.wm.save_as_mainfile(filepath=str(p.OUT / "Sentinelles.blend"), compress=True)
