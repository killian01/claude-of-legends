"""Blender 4.2. Orchard figures. +Z points forward in game, -Y in Blender.
The named vertex groups are the rigid parts of each small figure.
Run from the root with blender -b --factory-startup --python-exit-code 1 -P scripts/orchard/figures.py
"""

import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).parent))
from paint import (
    TEAM,
    DARK,
    LIGHT,
    NAVY,
    INK,
    SLATE,
    GOLD,
    BRASS,
    RIM,
    IVORY,
    AQUA,
    JADE,
    DEEP,
    MINT,
    PURPLE,
    LILAC,
    PEARL,
    OUT,
    sin,
    cos,
    loft,
    pebble,
    bud,
    gem,
    save,
    finish,
    verts,
)


def feet(x, y, z, w, d, j, fur, tip):
    loft(
        [
            (x, 0, z + 0.05, w * 0.82, d * 0.92),
            (x, 0.055, z + 0.05, w, d),
            (x, y * 0.62, z, w * 0.92, d * 0.7),
            (x, y, z - 0.05, w * 0.74, d * 0.52),
        ],
        [INK, tip, fur, fur],
        7,
        j,
    )


def mask(y, r, plume):
    # A recessed face under a sweeping gold brow. The crest bends behind the head.
    pebble(0, y - 0.057, 0.019, 0.96 * r, 0.82 * r, r, INK, 5, 9)
    for s in (-1, 1):
        pebble(
            s * 0.37 * r,
            y - 0.25 * r,
            0.026 + 0.93 * r,
            0.149 * r,
            0.216 * r,
            0.092 * r,
            IVORY,
            5,
            5,
        )
    loft(
        [
            (0, y + 0.045 * r, 0, r * 1.12, r * 1.24),
            (0, y + 0.19 * r, 0, 1.14 * r, 1.26 * r),
            (0, y + 0.24 * r, 0, 1.08 * r, 1.18 * r),
            (0, y + 0.69 * r, -0.06, 1.0 * r, r),
            (0, y + 1.03 * r, -0.12, 0.6 * r, 0.65 * r),
            (0, y + 1.09 * r, -0.14, 0.28 * r, 0.35 * r),
        ],
        [BRASS, RIM, TEAM, TEAM, LIGHT, TEAM],
        10,
        5,
    )
    gem(0, y + 0.54 * r, 1.18 * r, 0.24 * r, 0.38 * r, [GOLD, RIM, IVORY], 5)
    if plume:
        for i in range(2):
            bud(
                (0, y + 0.87 * r, -0.12),
                (0.025, y + plume - 0.07 * i, -0.37 - 0.22 * i),
                0.12,
                0.17,
                [DARK, TEAM, LIGHT],
                5,
                6,
                0.03,
            )


def guard(big):
    y, r = (1.74, 0.395) if big else (1.065, 0.297)
    for s, j in [(-1, 1), (1, 2)]:
        feet(s * r * 0.69, y * 0.54, 0, r * 0.62, r * 0.82, j, SLATE, NAVY)
    loft(
        [
            (0, y * 0.33, 0, r * 1.37, r * 1.12),
            (0, y * 0.39, 0, r * 1.36, r * 1.12),
            (0, y * 0.59, 0, r * 1.04, r * 0.84),
            (0, y * 0.8, 0, r * 1.48, r),
            (0, y * 0.87, 0, r * 1.04, r * 0.79),
        ],
        [GOLD, TEAM, DARK, TEAM, NAVY],
        9,
        0,
        power=0.8,
    )
    gem(0, y * 0.665, r * 1.015, r * 0.302, r * 0.424, [BRASS, GOLD, IVORY])
    for s, j in [(-1, 3), (1, 4)]:
        w = 0.39 if big else 0.219
        x = s * (0.748 if big else 0.416)
        pebble(x, 0.61 * y, 0.12, w * 0.785, 0.314 if big else 0.197, w * 0.89, NAVY, j)
        loft(
            [
                (x, y * 0.73, 0, w, w),
                (x, y * 0.78, 0, 1.13 * w, 1.12 * w),
                (x, y * 0.81, 0, 1.09 * w, w),
                (x * 0.95, y * 0.94, 0, w * 0.84, w * 0.86),
                (x * 0.92, y, 0, w * 0.4, w * 0.53),
            ],
            [BRASS, RIM, DARK, TEAM, LIGHT],
            7,
            j,
        )
        if big:
            bud((x, y * 0.93, 0), (x * 1.3, 2.13, -0.17), 0.16, 0.19, [BRASS, GOLD, IVORY], j)
            pebble(x, 0.87, 0.32, 0.32, 0.33, 0.31, SLATE, j)
            for k in (-1, 0, 1):
                bud(
                    (x + 0.139 * k, 0.75, 0.54),
                    (x + 0.15 * k, 1.08, 0.56),
                    0.077,
                    0.09,
                    [BRASS, GOLD, RIM],
                    j,
                    4,
                )
        elif s < 0:
            # A kite-shaped buckler with an inset enameled face.
            for d, z, material in [
                (1, 0.349, [BRASS, GOLD, RIM]),
                (0.81, 0.4, [DARK, TEAM, LIGHT]),
            ]:
                loft(
                    [
                        (x, 0.68 - 0.35 * d, z, 0.04, 0.021),
                        (x, 0.68 + 0.13 * d, z, d * 0.342, 0.079),
                        (x, 0.68 + 0.32 * d, z, d * 0.206, 0.036),
                    ],
                    material,
                    6,
                    j,
                )
            gem(x, 0.725, 0.491, 0.089, 0.147, [GOLD, RIM, IVORY], j)
        else:
            bud(
                (x, 0.72, 0.21),
                (x + 0.187, 1.425, 0.39),
                0.148,
                0.09,
                [SLATE, "baddf3", IVORY],
                j,
                4,
            )
            pebble(x, 0.78, 0.22, 0.19, 0.05, 0.093, GOLD, j, 6)
    mask(y, r, 0.72 if big else 0.593)
    save("vanguard" if big else "melee", (6 if big else 0, 0, 0))


guard(False)
# Bell mantle, star wand and a hood swept back like a falling leaf.
for s, j in [(-1, 1), (1, 2)]:
    feet(s * 0.138, 0.36, 0, 0.115, 0.196, j, SLATE, NAVY)
loft(
    [
        (0, 0.145, -0.143, 0.453, 0.444),
        (0, 0.22, -0.13, 0.441, 0.437),
        (0, 0.31, -0.117, 0.407, 0.393),
        (0, 0.87, 0, 0.239, 0.23),
        (0, 0.989, 0, 0.323, 0.34),
    ],
    [DARK, GOLD, TEAM, TEAM, NAVY],
    10,
)
loft(
    [(0, 0.681, 0, 0.445, 0.419), (0, 0.776, 0, 0.434, 0.414), (0, 0.983, 0, 0.269, 0.304)],
    [GOLD, DARK, TEAM],
    9,
)
gem(0, 0.733, 0.421, 0.092, 0.146, [GOLD, RIM, IVORY])
mask(1.109, 0.31, 0)
bud((0, 1.332, -0.09), (-0.115, 1.685, -0.597), 0.267, 0.24, [TEAM, TEAM, LIGHT], 5, 7, 0.074)
for s, j in [(-1, 3), (1, 4)]:
    pebble(0.357 * s, 0.683, 0.18, 0.141, 0.15, 0.166, NAVY, j)
loft(
    [
        (0.47, 0.1, 0.23, 0.03, 0.03),
        (0.47, 1.22, 0.23, 0.047, 0.046),
        (0.47, 1.33, 0.23, 0.112, 0.12),
    ],
    [BRASS, GOLD, RIM],
    6,
    4,
)
gem(0.47, 1.475, 0.23, 0.152, 0.206, [TEAM, LIGHT, IVORY], 4)
for s in [-1, 1]:
    bud((0.47, 1.28, 0.23), (0.47 + s * 0.166, 1.53, 0.23), 0.044, 0.066, GOLD, 4)
save("caster", (1.8, 0, 0))

# A beetle-like siege carriage. The crystal between the runners recoils on release.
loft(
    [
        (0, 0.289, 0, 0.405, 0.56),
        (0, 0.514, 0, 0.607, 0.799),
        (0, 0.587, 0, 0.61, 0.8),
        (0, 0.88, 0, 0.542, 0.628),
        (0, 0.94, 0, 0.447, 0.532),
    ],
    [NAVY, GOLD, DARK, TEAM, GOLD],
    8,
    power=0.5,
)
for s, j in [(-1, 1), (1, 2)]:
    for z in [-0.417, 0.383]:
        feet(s * 0.566, 0.72, z, 0.212, 0.32, j, NAVY, SLATE)
        pebble(s * 0.56, 0.73, z, 0.281, 0.205, 0.312, TEAM, j)
        gem(s * 0.756, 0.619, z, 0.091, 0.18, [BRASS, GOLD, RIM], j)
    bud((s * 0.27, 0.79, -0.193), (s * 0.514, 1.61, -0.56), 0.174, 0.34, [BRASS, GOLD, RIM], 3, 6)
gem(0, 1.291, -0.14, 0.464, 0.579, [DARK, TEAM, LIGHT], 3)
gem(0, 1.273, 0.164, 0.183, 0.329, [GOLD, RIM, IVORY], 3)
# Offset the lookout over the front glacis.
base = len(verts)
mask(1.024, 0.238, 0)
for i in range(base, len(verts)):
    x, y, z = verts[i]
    verts[i] = (x, y, z + 0.521)
save("siege", (3.7, 0, 0))
guard(True)

# The forest. Diagonal sets of feet use the same two walking groups as the guards.
BARK, UMBER, OCHRE = "674033", "382333", "c97b3e"
PINE, MOSS, LIME = "155551", "518c3c", "c0ed67"


def beast(name, r, h, hides, offset):
    dark, hide, light = hides
    loft(
        [
            (0, h * 0.36, -0.09, r * 0.57, r * 0.82),
            (0, h * 0.68, -0.08, r, r * 1.21),
            (0, h * 0.96, -0.11, r * 0.93, r * 1.06),
            (0, h * 1.11, -0.16, r * 0.53, r * 0.72),
        ],
        [dark, hide, hide, light],
        10,
    )
    for s in (-1, 1):
        for d in (-1, 1):
            j = 1 if s == d else 2
            x = s * r * (0.77 if d > 0 else 0.645)
            z = d * r * 0.61
            w = r * (0.355 if d > 0 else 0.3)
            feet(x, 0.678 * h, z, w, w * 1.15, j, hide, dark)
            pebble(x, 0.521 * h, z, w * 1.115, h * 0.27, w * 1.23, [dark, hide, hide, light], j)
            if name != "brackenlings":
                for k in (-1, 0, 1):
                    bud(
                        (x + k * w * 0.52, 0.034, z + w * 1.28),
                        (x + k * w * 0.5, w * 0.54, z + w * 0.77),
                        w * 0.23,
                        w * 0.32,
                        [RIM, IVORY, BRASS],
                        j,
                        4,
                    )
        # Eye sockets and a brow line swept out beyond the cheek.
        x = s * r * 0.384
        pebble(x, h * 0.71, r * 1.262, r * 0.224, h * 0.113, r * 0.146, INK, 5)
        pebble(x, h * 0.712, r * 1.378, r * 0.117, h * 0.059, r * 0.05, IVORY, 5, 6)
        bud(
            (x * 0.28, h * 0.76, r * 1.311),
            (s * 0.824 * r, h * 0.978, r * 0.89),
            r * 0.29,
            r * 0.22,
            [dark, light, hide],
            5,
            6,
        )
    pebble(
        0, h * 0.641, r * 0.757, r * 0.806, h * 0.391, r * 0.63, [dark, hide, hide, light], 5, 10
    )
    if name == "barkmaw":
        for s in (-1, 1):
            for i in range(2):
                x = s * (0.216 + i * 0.134)
                bud((x, 0.738, 1.712), (x, 0.891, 1.65), 0.058, 0.064, IVORY, 5, 5)
            bud(
                (s * 0.106, 1.374, 1.437),
                (s * 0.829, 1.767, 0.985),
                0.198,
                0.183,
                [BARK, OCHRE, GOLD],
                5,
            )
        pebble(0, 0.841, 1.26, 0.755, 0.354, 0.393, UMBER, 5, 10)
        pebble(0, 0.727, 1.574, 0.55, 0.19, 0.172, INK, 5)
        pebble(0, 0.601, 1.421, 0.62, 0.173, 0.318, [UMBER, BARK, OCHRE, BARK], 5)
        pebble(0, 1.07, 1.53, 0.357, 0.195, 0.197, INK, 5)
        for s in (-1, 1):
            loft(
                [
                    (s * 0.46, 0.533, 1.517, 0.121, 0.137),
                    (s * 0.569, 0.76, 1.68, 0.161, 0.163),
                    (s * 0.636, 1.055, 1.731, 0.109, 0.115),
                    (s * 0.596, 1.37, 1.639, 0.018, 0.02),
                ],
                [BRASS, GOLD, IVORY, IVORY],
                7,
                5,
            )
            for i in range(3):
                x = s * (0.838 - 0.055 * i)
                z = 0.26 - i * 0.559
                bud(
                    (x, 0.836, z),
                    (x * 1.28, 1.978 - 0.094 * i, z - 0.47),
                    0.329,
                    0.431,
                    [UMBER, BARK, OCHRE],
                    0,
                    6,
                )
        for i in range(9):
            x = 0.717 * sin(i * 2.39)
            z = -0.43 + 0.64 * cos(i * 2.39)
            pebble(
                x,
                1.808 + 0.145 * cos(i * 1.4),
                z,
                0.474,
                0.298,
                0.515,
                [PINE, MOSS, MOSS, "a9c453"],
            )
        for i in range(5):
            x = 0.36 * cos(i * 2.39)
            bud(
                (x, 1.92, -0.461),
                (x * 1.8, 2.553 - 0.107 * (i % 3), -0.91 + 0.23 * sin(i * 2.39)),
                0.177,
                0.28,
                [PINE, MOSS, LIME],
                6,
            )
    else:
        pebble(
            0, h * 0.574, r * 1.324, 0.399 * r, h * 0.166, 0.264 * r, [hide, light, light, light], 5
        )
        pebble(0, h * 0.613, r * 1.55, r * 0.198, h * 0.071, r * 0.121, INK, 5)
        for s in (-1, 1):
            bud(
                (s * r * 0.459, h * 0.821, r * 0.582),
                (s * r * 0.951, h * 1.245, r * 0.197),
                r * 0.271,
                r * 0.257,
                [dark, hide, light],
                5,
            )
        if name == "spinecrest":
            for i in range(4):
                z = 0.402 - 0.411 * i
                for s in (-1, 0, 1):
                    x = s * 0.357
                    v = abs(s)
                    bud(
                        (x, 0.834, z),
                        (x * 1.72, 1.825 - 0.32 * v - 0.107 * i, z - 0.49),
                        0.232,
                        0.312,
                        [DEEP, JADE, "eae590" if v else AQUA],
                        6,
                        6,
                        0.037,
                    )
        else:
            for i in range(-2, 3):
                bud(
                    (0.05 * i, 0.629, 0.071),
                    (0.269 * i, 1.211 - 0.106 * abs(i), -0.47 + 0.1 * abs(i)),
                    0.153,
                    0.11,
                    [PINE, "87c340", LIME],
                    5,
                    5,
                    0.155,
                )
            bud(
                (0, 0.364, -0.318),
                (0, 0.783, -0.874),
                0.221,
                0.174,
                [PINE, MOSS, LIME],
                6,
                6,
                -0.085,
            )
    save(name, offset)


beast("brackenlings", 0.383, 0.651, (PINE, MOSS, "cbe68b"), (0, 3, 0))
beast("spinecrest", 0.644, 1.061, ("6f342e", "b46031", "f8bb51"), (2.4, 3, 0))
beast("barkmaw", 1.064, 1.833, (UMBER, BARK, OCHRE), (5.8, 3, 0))

# Warden pieces keep independent origins for the jaw and weight transfer.
pebble(0, 0.02, -0.11, 1.432, 1.032, 1.922, [INK, DEEP, JADE, DEEP], 0, 12)
for i in range(3):
    z = 0.809 - i * 0.946
    q = 1 - 0.111 * i
    for s in [-1, 1]:
        x = s * 1.008 * q
        loft(
            [
                (x * 0.89, -0.493, z, 0.411, 0.531),
                (x, -0.078, z, 0.828, 0.759),
                (x, 0.018, z, 0.838, 0.766),
                (x * 0.938, 0.17, z, 0.724, 0.677),
                (x * 0.772, 0.786 * q, z - 0.125, 0.639, 0.6),
                (x * 0.703, 1.018 * q, z - 0.266, 0.409, 0.394),
            ],
            [DEEP, BRASS, RIM, DEEP, JADE, MINT],
            8,
        )
        bud(
            (x * 1.22, 0.479 * q, z),
            (x * 1.699, 1.356 * q, z - 0.684),
            0.318,
            0.479,
            [DEEP, JADE, AQUA],
            0,
            6,
        )
    pebble(0, 0.911 * q, z - 0.175, 0.66, 0.263, 0.69, [DEEP, BRASS, GOLD, RIM])
    bud(
        (0, 0.884 * q, z - 0.199),
        (0, 2.496 * q, z - 0.896),
        0.48 * q,
        0.459 * q,
        [PURPLE, LILAC, PEARL],
        0,
        7,
        0.116,
    )
save("shell", (3, 8, 1.46))
pebble(0, 0.009, 0, 1.037, 0.89, 0.953, [INK, DEEP, JADE, MINT], 0, 11)
pebble(0, -0.353, 0.658, 0.762, 0.451, 0.613, [DEEP, JADE, JADE, MINT], 0, 10)
pebble(0, -0.248, 1.067, 0.451, 0.239, 0.293, [INK, DEEP, DEEP, JADE])
for s in [-1, 1]:
    pebble(0.426 * s, 0.088, 0.798, 0.349, 0.19, 0.153, INK)
    pebble(s * 0.41, 0.087, 0.948, 0.217, 0.087, 0.052, [LILAC, PEARL, PEARL, LILAC], 0, 7)
    bud(
        (s * 0.137, 0.244, 0.837), (s * 1.179, 0.654, 0.119), 0.465, 0.326, [DEEP, JADE, MINT], 0, 7
    )
    loft(
        [
            (s * 0.517, -1.014, 0.997, 0.012, 0.013),
            (s * 0.593, -0.624, 0.997, 0.112, 0.127),
            (s * 0.516, -0.343, 0.908, 0.146, 0.16),
        ],
        [IVORY, IVORY, GOLD],
        7,
    )
    loft(
        [
            (s * 0.648, 0.087, 0, 0.323, 0.431),
            (s * 1.184, 0.568, 0.035, 0.373, 0.371),
            (s * 1.291, 0.722, 0.047, 0.373, 0.38),
            (s * 1.354, 0.826, 0.051, 0.306, 0.311),
            (s * 1.592, 1.233, -0.119, 0.221, 0.245),
            (s * 1.697, 1.681, -0.441, 0.143, 0.172),
            (s * 1.568, 2.055, -0.904, 0.013, 0.012),
        ],
        [DEEP, BRASS, RIM, OCHRE, RIM, IVORY, IVORY],
        9,
    )
gem(0, 0.672, 0.681, 0.438, 0.687, [BRASS, GOLD, RIM])
gem(0, 0.676, 0.804, 0.319, 0.536, [PURPLE, LILAC, PEARL])
save("mask", (3, 6.86, 1.65))
loft(
    [
        (0, -1.29, 0.17, 0.423, 0.488),
        (0, -1.077, 0.13, 0.462, 0.538),
        (0, -0.845, 0.02, 0.342, 0.386),
        (0, -0.731, 0, 0.407, 0.447),
        (0, -0.628, 0, 0.428, 0.442),
        (0, -0.417, 0, 0.509, 0.479),
        (0, 0.047, -0.044, 0.549, 0.574),
        (0, 0.35, -0.023, 0.27, 0.273),
    ],
    [INK, DEEP, JADE, GOLD, RIM, DEEP, JADE, MINT],
    9,
)
for i in (-1, 0, 1):
    bud(
        (i * 0.24, -1.338, 0.816 - 0.069 * abs(i)),
        (i * 0.21, -1.016, 0.496),
        0.145,
        0.147,
        [IVORY, RIM, GOLD],
    )
save("paw", (1.95, 7.12, 1.338))
for s, d in [(-1, 1), (1, -1), (1, 1)]:
    obj = bpy.data.objects["paw"].copy()
    obj.location = (3 + s * 1.05, 8 + d * 0.88, 1.338)
    bpy.context.collection.objects.link(obj)
finish("cast.json")
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "Orchard.blend"))
