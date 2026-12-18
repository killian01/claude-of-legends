"""Combat ornaments. Run with Blender 4.2 from the project root.
The weapons fly along +X. Y is height in the game and Z in the .blend.
"""

from math import cos, sin, pi, tau
from pathlib import Path
import sys
import bpy

sys.path.insert(0, str(Path(__file__).parent))
import paint as p
from eclipse import sculpt

bpy.context.preferences.filepaths.save_version = 0
ink, plum, purple, lilac, silver = "110d28", "30205f", "7041f2", "d598ff", "fffaff"
blue, ice, mist = "2456a7", "57dcff", "bdffff"


def sweep(rows, shades):
    """Tapered strips with a painted spine. Both faces are visible in flight."""
    n = len(shades)
    start = len(p.verts)
    for k, row in enumerate(rows):
        assert len(row) == n
        for pt, shade in zip(row, shades):
            p.point(pt, shade, 0)
        if k:
            b = start + (k - 1) * n
            for i in range(b, b + n - 1):
                p.faces.append((i, i + 1, i + n + 1, i + n))


def arc(angle, span, radius, width, lift, twist, shades, steps=20):
    rows = []
    for i in range(steps + 1):
        t = i / steps
        a = angle + (t - 0.5) * span
        w = width * (0.008 + sin(t * pi) ** 0.72) * (0.61 + 0.59 * t)
        h = lift + twist * (t - 0.5)
        row = []
        for j in range(len(shades)):
            s = j / (len(shades) - 1)
            r = radius - w * (1 - s)
            row.append((r * cos(a), h + w * sin(pi * s) * 0.28, r * sin(a)))
        rows.append(row)
    sweep(rows, shades)


# The bright outside cutting edge, a dark trough and two trailing hairs.
# Neutral swatches take the weapon tint at runtime.
arc(0, 2.76, 1, 0.255, 0, 0.21, ["202034", "626999", "eeeeff", "ffffff", "fffcf4"])
arc(-0.4, 1.98, 1.045, 0.037, 0.04, 0.13, ["656589", "ffffff"])
arc(0.25, 1.66, 0.68, 0.063, -0.07, 0.26, ["5c5280", "ffffff"])
p.save("cut", (0, 0, 1))


def leaf(path, shades):
    # x, z, half width, Y, half thickness.
    rows = []
    for x, z, w, h, d in path:
        rows.append(
            [(x, h, z - w), (x, h + d, z), (x, h, z + w), (x, h - d, z), (x, h, z - w)]
        )
    sweep(rows, shades)


def streamers():
    # The long axis is the line of fire. Each thread attaches to the
    # weapon itself, even at frame rates that would leave gaps in a trail.
    for side in [-1, 1]:
        for j in [0, 1]:
            rows = []
            for i in range(24):
                t = i / 23
                phase = (t + j * 0.09) * 6.7
                x = -0.42 - t * (2.43 + j * 0.45)
                w = (
                    (0.128 if j == 0 else 0.031)
                    * (0.009 + sin(pi * t) ** 0.66)
                    * (1.1 - 0.72 * t)
                )
                radius = 0.382 + 0.38 * t * t + 0.13 * j * t
                z = radius + 0.135 * sin(phase) - 0.18 * t
                h = 0.073 + 0.189 * t * cos(phase)
                rows.append(
                    [
                        (x, side * (h + s * w * 0.56), side * (z + w * s))
                        for s in [-1, 0, 1]
                    ]
                )
            sweep(
                rows,
                [blue, ice, purple],
            )


# Fenn's paired serrated blades. The separate counter-edges turn in the light.
for side in [-1, 1]:

    def mirrored(path):
        return [(x, z * side, w, y * side, d) for x, z, w, y, d in path]

    leaf(
        mirrored(
            [
                (-1.19, 0.47, 0.008, -0.14, 0.005),
                (-0.49, 0.37, 0.09, -0.04, 0.04),
                (-0.08, 0.245, 0.173, 0, 0.094),
                (0.28, 0.225, 0.124, 0.05, 0.058),
                (0.74, 0.08, 0.006, 0.08, 0.004),
            ]
        ),
        [ink, ice, silver, blue, ink],
    )
    leaf(
        mirrored(
            [
                (-0.65, 0.58, 0.004, -0.05, 0.006),
                (-0.29, 0.37, 0.085, 0.015, 0.05),
                (0.32, 0.21, 0.01, 0.093, 0.003),
            ]
        ),
        [purple, silver, ice, plum, purple],
    )
streamers()
p.save("fangs", (3, 0, 1))

# A pair of twisting streams dragged behind the body. The head is at 0.
for side in [-1, 1]:
    for j in [0, 1]:
        rows = []
        for i in range(23):
            t = i / 22
            a = 4.59 * t - 1.17 + j * 0.56
            w = (0.012 + sin(t * pi) ** 0.65) * (0.28 if j == 0 else 0.058)
            r = 0.4 + 0.28 * t + 0.15 * j
            rows.append(
                [
                    (
                        -t,
                        side * (r + s * w) * sin(a) * 0.69,
                        side * (r + s * w) * cos(a),
                    )
                    for s in [-1, 0, 0.64, 1]
                ]
            )
        sweep(
            rows, [ink, purple, mist, ice] if j == 0 else [plum, purple, lilac, silver]
        )
p.save("wake", (6, 0, 1))

for i in range(5):
    arc(
        i * tau / 5,
        2.03,
        0.94 + i * 0.038,
        0.34,
        0.6,
        1.14,
        [ink, plum, purple, ice],
        14,
    )
p.save("veil", (9, 0, 0))

# Split compass on the ground, with four inward-facing knife points.
for i in range(4):
    a = i * pi / 2
    arc(a + pi / 4, 1.42, 1, 0.132, 0.02, 0, [plum, ice, silver, blue], 10)
    sweep(
        [
            [
                (r * cos(a + b), 0.03 + 0.035 * (b == 0), r * sin(a + b))
                for b in [-s, 0, s]
            ]
            for r, s in [(0.41, 0.002), (0.86, 0.153), (1.2, 0.001)]
        ],
        [purple, silver, ice],
    )
p.save("anchor", (12, 0, 0))


# Ashvyn. Violet energy in the cracks of black iron, with cold bone edges.
soot, iron, flint, ash = "040309", "130e20", "38304a", "736b84"
marrow, bone, edge, ghost = "484052", "b3adbb", "f0ecff", "9a7aff"
shade, violet, fire = "2c145f", "6324de", "8146ff"


def broadhead(full=False):
    # A spined socket, chipped cutting edges and backward-facing barbs.
    leaf(
        [
            (-3.45, 0, 0.03, 0, 0.023),
            (-2.87, 0, 0.039, 0, 0.03),
            (-0.34, 0, 0.038, 0, 0.04),
            (-0.12, 0, 0.088, 0, 0.09),
            (0.51, 0, 0.002, 0, 0.002),
        ],
        [shade, ghost, violet, fire, shade],
    )
    head = len(p.verts)
    for side in [-1, 1]:
        sweep(
            [
                [
                    (x, h, z * side)
                    for z, h in [
                        (0, 0.077 * w),
                        (0.12 * w, 0.108 * w),
                        (0.21 * w, 0.026 * w),
                        (0.252 * w, 0),
                    ]
                ]
                for x, w in [
                    (-0.29, 0.21),
                    (-0.13, 1),
                    (-0.052, 0.72),
                    (-0.015, 0.82),
                    (0.17, 0.4),
                    (0.205, 0.51),
                    (0.55, 0.006),
                ]
            ],
            [shade, ghost, violet, edge],
        )
        leaf(
            [
                (-0.46, side * 0.37, 0.003, 0.008, 0.003),
                (-0.14, side * 0.223, 0.05, 0.01, 0.042),
                (0.14, side * 0.106, 0.054, 0.04, 0.027),
                (0.41, side * 0.031, 0.001, 0.02, 0.002),
            ],
            [flint, bone, edge, marrow, flint],
        )
        # Torn goose fletching, cut back against the wind.
        for j in range(3 if full else 2):
            x = -3.49 + j * 0.158
            leaf(
                [
                    (x, side * (0.245 - j * 0.05), 0.004, 0, 0.002),
                    (x + 0.28, side * 0.123, 0.085, 0.014, 0.036),
                    (x + 0.68, 0, 0.016, 0.02, 0.009),
                ],
                [iron, violet, ghost, shade, soot],
            )
    if full:
        for i in range(4):
            x = -0.24 - 0.101 * i
            leaf(
                [
                    (x - 0.09, 0, 0.052, 0, 0.053),
                    (x - 0.05, 0, 0.106, 0, 0.084),
                    (x, 0, 0.069, 0, 0.07),
                ],
                [marrow, edge, bone, iron, marrow],
            )
        for side in [-1, 1]:
            leaf(
                [
                    (-0.77, side * 0.215, 0.001, 0.01, 0.002),
                    (-0.53, side * 0.091, 0.058, 0.02, 0.031),
                    (-0.24, 0, 0.026, 0.004, 0.014),
                ],
                [soot, edge, bone, marrow, soot],
            )

    # A narrow bodkin with a long, legible spine. Leave a fine glint along
    # the shaft for the distant camera, compress only the barbs and vanes.
    for index in range(head, len(p.verts)):
        x, y, z = p.verts[index]
        p.verts[index] = (x, y * 0.46, z * 0.46)


def smoke(x, length, width):
    # Ragged folds of soot and thin slivers of ash, receding into the tail.
    for j in range(3):
        rows = []
        for i in range(13):
            t = i / 12
            w = (
                width
                * (0.004 + sin(pi * t) ** 0.68)
                * (1.13 - 0.71 * t)
                * (1 if j == 0 else 0.44)
            )
            a = (j - 1) * 1.84 + 4.7 * t
            z = width * (j - 1) * (0.35 + 1.23 * t) + 0.033 * t * sin(a)
            rows.append(
                [
                    (
                        x - length * t * (1 - 0.092 * j),
                        w * s * 0.43 + 0.04 * t * cos(a),
                        z + s * w,
                    )
                    for s in [-1, 0, 1]
                ]
            )
        sweep(rows, [soot, violet if j != 1 else fire, shade])


broadhead()
p.save("quick", (0, 7, 1))
broadhead(True)
smoke(-3.03, 1.48, 0.052)
p.save("arrow", (0, 4, 1))
broadhead(True)
# Split vanes of violet crystal keep the buried arrows legible.
for side in [-1, 1]:
    for j in range(3):
        x = -3.86 + j * 0.226
        w = side * (0.194 - 0.028 * j)
        sweep(
            [
                [
                    (x + d + 0.38 * (1 - z), y, z * w)
                    for z, y in [(0.13, -0.02), (0.62, 0.02), (1, 0)]
                ]
                for d in [0, 0.175]
            ],
            [shade, fire, "e6ceff"],
        )
# Two fine reflective edges make falling shafts legible against dark stone.
for side in [-1, 1]:
    sweep(
        [
            [(x, y, z * side) for y, z in [(w, 0), (0, w), (-w, 0)]]
            for x, w in [(-3.9, 0.001), (-2.84, 0.053), (-0.31, 0.046), (0.28, 0.001)]
        ],
        [violet, ghost if side == 1 else fire, shade],
    )
p.save("starfall", (15, 7, 0))

# Seven barbed arrows span the real cone. The outer trails break up first.
for j in range(-3, 4):
    at = len(p.verts)
    broadhead()
    for k in range(at, len(p.verts)):
        x, y, z = p.verts[k]
        p.verts[k] = (6.6 + x * 0.72, y * 0.72, z * 0.72)
    leaf(
        [
            (0.53 + abs(j) * 0.38, 0, 0.003, 0, 0.002),
            (3.43, 0, 0.032, 0, 0.014),
            (4.2, 0, 0.017, 0, 0.009),
        ],
        [soot, shade, fire, violet, soot],
    )
    a = j * 0.157
    for k in range(at, len(p.verts)):
        x, y, z = p.verts[k]
        p.verts[k] = (x * cos(a) - z * sin(a), y, x * sin(a) + z * cos(a))
p.save("volley", (3, 5, 1))

# The exposed ribs curve in towards the eclipse. Uneven gaps keep the
# perimeter broken, particularly along the front where the camera looks in.
for j in range(18):
    a = j * tau / 18 + 0.068 * sin(j * 1.72)
    height = (0.95 + 0.51 * cos(j * 2.83)) * (0.77 + 0.22 * sin(a))
    rows = []
    for r, h, w, b in [
        (0.937, 0.015, 0.053, 0),
        (0.912, 0.34, 0.043, 0.038),
        (0.86, 0.64, 0.041, 0.047),
        (0.821, 0.76, 0.032, 0.039),
        (0.753, 0.91, 0.023, 0.022),
        (0.713, 1, 0.002, -0.025),
    ]:
        rows.append(
            [
                (
                    (r + 0.027 * s) * cos(a + b + w * s),
                    height * (h + 0.034 * (s == 0)),
                    (r + 0.027 * s) * sin(a + b + w * s),
                )
                for s in [-1, -0.63, 0, 0.77, 1]
            ]
        )
    sweep(rows, [soot, shade, violet, bone, iron])
    arc(a - 0.13, 0.31, 0.89, 0.064, 0.043, 0.033, [iron, violet, soot], 8)
p.save("ribs", (20, 5, 0))


# A skull carved in the ground, viewed along the same axis as the player.
# Irregular facets, broken cheekbones, hollow sockets and a cracked forehead.
def mark(points, h, shades):
    start = len(p.verts)
    for i, (x, z) in enumerate(points):
        p.point((x, h, z), shades[i % len(shades)], 0)
    p.faces.append(tuple(range(start, len(p.verts))))


for side in [-1, 1]:

    def paint(points, h, shades):
        mark([(side * x, z) for x, z in points], h, shades)

    paint(
        [
            (0, 0.68),
            (0.218, 0.646),
            (0.44, 0.526),
            (0.54, 0.288),
            (0.518, 0.045),
            (0.418, -0.084),
            (0.464, -0.218),
            (0.266, -0.284),
            (0.2, -0.402),
            (0, -0.394),
        ],
        0.012,
        [shade, iron, ash, marrow, iron],
    )
    paint(
        [
            (0.004, 0.576),
            (0.266, 0.52),
            (0.451, 0.346),
            (0.424, 0.146),
            (0.1, 0.078),
            (0, 0.155),
        ],
        0.017,
        [iron, flint, ash, iron, soot],
    )
    paint(
        [
            (0.052, 0.073),
            (0.268, 0.164),
            (0.458, 0.154),
            (0.38, -0.074),
            (0.202, -0.165),
            (0.082, -0.108),
        ],
        0.026,
        [soot, soot, iron, soot],
    )
    paint(
        [
            (0.071, 0.061),
            (0.156, 0.156),
            (0.386, 0.211),
            (0.433, 0.164),
            (0.208, 0.126),
        ],
        0.032,
        [bone, ash, iron, marrow],
    )
    paint(
        [(0.12, 0.008), (0.322, 0.076), (0.247, -0.012), (0.16, -0.036)],
        0.038,
        [ghost, fire, ghost, violet],
    )
    paint([(0.157, 0.013), (0.28, 0.055), (0.203, -0.009)], 0.044, [edge, ghost, edge])
    paint(
        [
            (0.27, 0.064),
            (0.54, 0.154),
            (0.51, 0.103),
            (0.673, 0.204),
            (0.477, 0.072),
            (0.501, 0.111),
            (0.31, 0.038),
        ],
        0.046,
        [ghost, violet, fire, shade, violet, ghost, violet],
    )
    paint([(0, -0.075), (0.092, -0.243), (0.029, -0.27), (0, -0.238)], 0.03, [soot])
    paint(
        [(0.441, -0.07), (0.36, -0.153), (0.18, -0.236), (0.378, -0.22)],
        0.032,
        [edge, flint, iron],
    )
    for i in range(3):
        x = i * 0.076 + 0.009
        paint(
            [
                (x, -0.309),
                (x + 0.056, -0.292),
                (x + 0.066, -0.447),
                (x + 0.011, -0.5 + 0.04 * (i == 1)),
            ],
            0.035,
            [marrow, bone, ash, flint],
        )
    # Splinter lines run out to the rim.
    for j in range(5):
        a = (j - 2.2) * 0.516
        sweep(
            [
                [
                    (side * r * cos(a + off + w * s), 0.024, r * sin(a + off + w * s))
                    for s in [-1, 0, 1]
                ]
                for r, off, w in [
                    (0.53, 0.07, 0.001),
                    (0.635, 0.05, 0.019),
                    (0.67, 0.111, 0.012),
                    (0.756, 0.063, 0.008),
                    (0.928, 0.181, 0.001),
                ]
            ],
            [soot, fire, shade],
        )
paint(
    [
        (0.07, 0.663),
        (0.021, 0.46),
        (0.122, 0.408),
        (0.041, 0.183),
        (0.078, 0.391),
        (-0.026, 0.413),
    ],
    0.039,
    [soot],
)
p.save("deathmark", (12, 4, 0))

for i in range(9):
    a = i * tau / 9
    d = 0.69 + 0.31 * sin(i * 1.76)
    sweep(
        [
            [(r * d * cos(a + b), h, r * d * sin(a + b)) for b in [-w, 0, w]]
            for r, w, h in [
                (0.02, 0.036, 0.03),
                (0.36, 0.14, 0.133),
                (1, 0.001, 0.68 if i % 2 else 0.26),
            ]
        ],
        [soot, ghost, violet],
    )
p.save("splinters", (25, 5, 0))
for i in [-1, 0, 1]:
    leaf(
        [
            (-1, i * 0.46, 0.003, 0.11, 0.004),
            (-0.48, i * 0.32, 0.128, 0.3 + 0.24 * i, 0.127),
            (-0.05, i * 0.21, 0.086, 0.055, 0.04),
            (0, i * 0.16, 0.003, 0, 0.001),
        ],
        [soot, shade, violet if i else ghost, iron, soot],
    )
p.save("shroud", (24, 2, 0))

# Contact scar: broken, pointed, reads from above and side-on.
for i in range(7):
    a = i * tau / 7
    r = 1 if i % 2 else 0.65
    sweep(
        [
            [(d * r * cos(a + b), h, d * r * sin(a + b)) for b in [-w, 0, w]]
            for d, w, h in [
                (0.06, 0.018, 0.02),
                (0.34, 0.18, 0.11),
                (1, 0.001, 0.29 if i % 2 else 0.52),
            ]
        ],
        [purple, silver, lilac],
    )
p.save("shatter", (15, 4, 0))

# Two intersecting scythes curl up out of Fenn's shadow. The polished
# edge rolls over to black, with a second thread of light just off it.
for side in [-1, 1]:
    for j in [0, 1, 2]:
        rows = []
        shades = (
            [ink, plum, purple, ice if side == 1 else lilac, silver]
            if j == 0
            else [purple, ice if side == 1 else lilac, silver]
        )
        for i in range(22):
            t = i / 21
            a = (t - 0.5) * 2.98
            h = (0.24 + 1.52 * t) * (1 - 0.086 * j)
            width = (
                (0.46 if j == 0 else 0.058)
                * (0.009 + sin(pi * t) ** 0.65)
                * (1 - 0.49 * t)
            )
            row = []
            for k in range(len(shades)):
                s = k / (len(shades) - 1)
                r = 1.14 + 0.14 * j - width * (1 - s)
                row.append(
                    (
                        (t - 0.47) * 2.29 + (r - 0.7) * cos(a),
                        h + 0.12 * s,
                        side * r * sin(a),
                    )
                )
            rows.append(row)
        sweep(rows, shades)
p.save("shear", (18, 0, 0))

sculpt(sweep)

# Pinning Arrow. A single oval, turned a quarter turn on alternate links.
rows = []
for i in range(17):
    a = tau * i / 16
    row = []
    for j in range(7):
        b = tau * j / 6
        w = 0.036 * cos(b)
        row.append(((0.192 + w) * cos(a), (0.092 + w) * sin(a), 0.036 * sin(b)))
    rows.append(row)
sweep(rows, [iron, "a269ff", edge, fire, shade, "b990ff", iron])
p.save("pinLink", (27, 8, 0))

# Black-iron stakes, sunk at four corners. A pale seam cuts the spike.
for side in [-1, 1]:
    sweep(
        [
            [
                (x + d * w, y, z * w * side)
                for d, z in [
                    (-0.2, 0),
                    (-0.1, 0.12),
                    (0.06, 0.2),
                    (0.21, 0.075),
                    (0.25, 0),
                ]
            ]
            for x, y, w in [
                (0, 0, 0.67),
                (0, 0.09, 1.14),
                (0, 0.21, 0.82),
                (0.04, 0.32, 0.97),
                (0.1, 0.38, 0.62),
                (0.24, 0.75, 0.007),
            ]
        ],
        [edge, fire, shade, ghost, iron],
    )
for j in range(8):
    a = tau * j / 8
    sweep(
        [
            [(r * cos(a + b * w), y, r * sin(a + b * w)) for b in [-1, 0, 1]]
            for r, y, w in [
                (0.01, 0.035, 0.34),
                (0.19, 0.043, 0.24),
                (0.32 + 0.19 * sin(j * 4) ** 2, 0.03, 0.001),
            ]
        ],
        [shade, ghost, violet],
    )
p.save("pinStake", (28, 8, 0))

# The closing shackle has a double rim and four long diamond clasps.
for j in range(4):
    a = tau * j / 4
    arc(a, 1.59, 0.65, 0.145, 0, 0, [iron, ghost, edge, violet, shade], 12)
    sweep(
        [
            [
                ((0.66 + h) * cos(a + w * b), y, (0.66 + h) * sin(a + w * b))
                for b, h in [(-1, 0), (-0.62, 0.051), (0, 0.133), (0.62, 0.051), (1, 0)]
            ]
            for w, y in [(0.001, -0.27), (0.206, -0.042), (0.18, 0.06), (0.001, 0.25)]
        ],
        [iron, fire, edge, ghost, shade],
    )
rows = []
for i in range(49):
    a = tau * i / 48
    rows.append(
        [
            (r * cos(a), y, r * sin(a))
            for r, y in [
                (0.64, -0.117),
                (0.66, -0.096),
                (0.64, 0),
                (0.66, 0.08),
                (0.64, 0.11),
            ]
        ]
    )
sweep(rows, [edge, fire, shade, ghost, edge])
p.save("pinCuff", (30, 8, 0))

# The seven flights share a single draw. Thin, ragged sheets of light fork
# behind the barbs, leaving space between adjacent trajectories.
for j in range(-3, 4):
    a = j * 0.157
    for strand in range(3):
        rows = []
        for k in range(17):
            t = k / 16
            x = 6.9 - t * (6.22 - abs(j) * 0.43 - strand * 0.31)
            phase = 7 * t + j * 1.6 + strand * 2.08
            v = sin(t * pi) ** 0.86
            r = (0.175 if strand else 0) * v
            w = (0.20 if not strand else 0.036) * v * (1.4 - t)
            rows.append(
                [
                    (
                        x * cos(a) - z * sin(a),
                        r * cos(phase) + 0.055 * t,
                        x * sin(a) + z * cos(a),
                    )
                    for z in [r * sin(phase) + s * w for s in [-1, -0.28, 0, 0.28, 1]]
                ]
            )
        sweep(rows, [soot, shade, "dfbdff" if not strand else ghost, violet, soot])
    for k in range(4):
        x = 6.19 - 0.64 * k - 0.38 * cos(j * 3.12 + k)
        z = (-1) ** k * (0.25 + 0.07 * sin(8 * k + j))
        sweep(
            [
                [
                    (
                        (x - d) * cos(a) - (z + w * s) * sin(a),
                        0.21 * sin(k),
                        (x - d) * sin(a) + (z + w * s) * cos(a),
                    )
                    for s in [-1, 0, 1]
                ]
                for d, w in [(0, 0.001), (0.13, 0.036), (0.47, 0.001)]
            ],
            [violet, edge, fire],
        )
p.save("volleyLight", (3, 9, 1))

# The shadow step pulls ribbons from the cloak. The long axis is scaled
# against the distance actually travelled, so its front stays with the skull.
for j in range(8):
    rows = []
    for i in range(16):
        t = i / 15
        a = t * 3.7 + j * 2.4
        w = (0.063 if j % 3 else 0.25) * sin(t * pi) ** 0.77
        r = (0.42 + 0.24 * sin(j * 4.31)) * (1 - t * 0.37)
        rows.append(
            [
                (
                    -t * (0.65 + 0.35 * cos(j) ** 2),
                    r * sin(a) + s * w * cos(a),
                    r * cos(a) - s * w * sin(a),
                )
                for s in [-1, -0.5, 0, 0.5, 1]
            ]
        )
    sweep(rows, [soot, shade, ghost if j % 3 else violet, shade, soot])
p.save("soulSmoke", (24, 10, 0))

# Twin slivers at the shoulder signal that the echo is ready.
for side in [-1, 1]:
    sweep(
        [
            [(s * w, y, side * z) for s in [-1, 0, 1]]
            for y, z, w in [
                (0, 0.04, 0.001),
                (0.28, 0.11, 0.08),
                (0.44, 0.12, 0.038),
                (0.68, 0.24, 0.001),
            ]
        ],
        [violet, edge, fire],
    )
p.save("twinSign", (29, 10, 1))

p.finish("duel.json")
bpy.ops.wm.save_as_mainfile(filepath=str(p.OUT / "Duel.blend"))
