"""Meshes for Dain, Ysmer, Sylra and the Warden's boon, in spell-local metres."""

from math import sin, cos, tau
from pathlib import Path
import sys
import bpy

sys.path.insert(0, str(Path(__file__).parent))
from paint import (
    NAVY,
    INK,
    SLATE,
    GOLD,
    BRASS,
    RIM,
    IVORY,
    AQUA,
    OUT,
    loft,
    bud,
    gem,
    save,
    finish,
    verts,
)

COAL, FIRE, HOT = "8e1c24", "ff6216", "fff58a"


def radial(n, add):
    for i in range(n):
        start = len(verts)
        add(i)
        a = i * tau / n
        for k in range(start, len(verts)):
            x, y, z = verts[k]
            verts[k] = (x * cos(a) - z * sin(a), y, x * sin(a) + z * cos(a))


# Cinder Guard. Eight overlapping scales open around Dain's shoulders.
def scale(i):
    h = 2.45 if i % 2 else 2.96
    loft(
        [
            (0, 0.17, 0.89, 0.075, 0.069),
            (0, 0.86, 1.34, 0.539, 0.115),
            (0.036, h * 0.69, 1.425, 0.438, 0.098),
            (0.242, h, 1.189, 0.026, 0.027),
        ],
        [COAL, FIRE, "ffb033", HOT],
        6,
    )
    bud((0, 0.375, 1.166), (0.115, h * 0.71, 1.543), 0.099, 0.056, [FIRE, HOT, IVORY], 0, 4)


radial(8, scale)
save("guard", (0, 0, 0))
# Ember Flurry. A white core and five swept tongues on each hand.
gem(0, 0.015, 0, 0.389, 0.395, [FIRE, HOT, IVORY])


def flame(i):
    bud(
        (0, -0.218, 0.166),
        (0.106, 0.58 + 0.21 * (i % 2), 0.341),
        0.18,
        0.164,
        [COAL, FIRE, HOT],
        0,
        5,
        0.119,
    )


radial(5, flame)
save("fist", (3, 0, 0.4))

# Ysmer. A miniature suspended lantern, with air between the ribs.
loft(
    [
        (0, 0.016, 0, 0.337, 0.337),
        (0, 0.153, 0, 0.337, 0.337),
        (0, 0.306, 0, 0.139, 0.139),
        (0, 1.322, 0, 0.069, 0.069),
        (0, 1.391, 0, 0.296, 0.296),
        (0, 1.49, 0, 0.289, 0.289),
    ],
    [BRASS, GOLD, NAVY, SLATE, BRASS, RIM],
    8,
)


def rib(i):
    loft(
        [
            (0, 1.455, 0.249, 0.043, 0.039),
            (0, 1.713, 0.302, 0.027, 0.039),
            (0, 2.025, 0.26, 0.046, 0.048),
        ],
        [GOLD, INK, GOLD],
        5,
    )


radial(6, rib)
loft(
    [
        (0, 1.988, 0, 0.396, 0.396),
        (0, 2.066, 0, 0.426, 0.426),
        (0, 2.182, 0, 0.186, 0.186),
        (0, 2.369, 0, 0.049, 0.049),
    ],
    [RIM, GOLD, NAVY, RIM],
    8,
)
gem(0, 2.38, 0, 0.083, 0.167, [GOLD, RIM, IVORY])
save("lantern", (4, 0, 0))

gem(0, 0, 0, 0.209, 0.351, ["ff8c18", RIM, IVORY])


def feather(i):
    bud((0, -0.498, 0.307), (0.049, 0.115, 0.154), 0.094, 0.055, ["f47013", GOLD, IVORY])


radial(4, feather)
save("wick", (5, 0, 0.55))
for warm in (True, False):
    bud(
        (0, -0.283, 0.022),
        (0.065, 0.288, 0.101),
        0.174,
        0.19,
        ["fb6b26", GOLD, RIM] if warm else ["3774b0", AQUA, IVORY],
        0,
        7,
        0.081,
    )
    save("sun" if warm else "moon", (6 if warm else 7, 0, 0.3))


# In My Stead. The ally's petals fan out. The foe's iron tines close in.
def halo(i):
    bud((0, 0.04, 0.733), (0.039, 1.473, 1.33), 0.258, 0.125, ["bc6b24", GOLD, IVORY], 0, 6, 0.201)
    gem(0, 1.659, 1.363, 0.144, 0.171, [GOLD, RIM, IVORY])


radial(8, halo)
save("halo", (0, 4, 0))


def snare(i):
    loft(
        [
            (0, 0.024, 1.298, 0.208, 0.17),
            (0, 0.301, 1.351, 0.177, 0.154),
            (0, 0.736, 1.259, 0.109, 0.106),
            (0, 1.074, 0.878, 0.023, 0.023),
        ],
        ["47216e", "7951e2", "dCA6ff", IVORY],
        6,
    )


radial(8, snare)
save("snare", (3, 4, 0))


def crown(i):
    bud(
        (0, 0.065, 0.5),
        (0, 0.558 if i % 2 else 0.807, 0.798),
        0.215,
        0.092,
        [BRASS, GOLD, RIM],
        0,
        5,
    )
    gem(0, 0.918, 0.844, 0.129, 0.19, [GOLD, RIM, IVORY])


radial(6, crown)
save("crown", (6, 4, 0))

# Sylra's pollen. Two pale curls flank the dark green of the thorn.
# Leave the centre open and taper before the end of the authored effect.
for side in [-1, 1]:
    loft(
        [
            (0, -0.91, side * 0.167, 0.009, 0.011),
            (-side * 0.06, -0.38, side * 0.282, 0.053, 0.059),
            (0, 0.23, side * 0.304, 0.085, 0.092),
            (side * 0.044, 0.65, side * 0.236, 0.075, 0.082),
            (0, 1.09, side * 0.067, 0.012, 0.009),
        ],
        ["20864a", "97da32", "fff981", "eeffc2", "eaff8b"],
        6,
    )
for i, (x, y, z) in enumerate(verts):
    verts[i] = (y, -x, z)
save("pollen", (6, 0, 1))
finish("spells.json")
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "Spellwork.blend"))
