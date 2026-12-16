"""Blender 4.2. Two articulated training posts, each in a fixed socket."""

import math
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).parent))
from paint import BRASS, GOLD, INK, IVORY, NAVY, OUT, RIM, SLATE, finish, loft, pebble, save, verts

STEEL, LIGHT, EDGE = "647992", "a7c7dc", "dfedec"
OAK, HEART, DARK, SAP = "a16032", "cc8542", "67361e", "efb95f"
RED, WINE = "d8463a", "842826"
PIVOT = 0.39


def turn(start, angle):
    c, s = math.cos(angle), math.sin(angle)
    for i in range(start, len(verts)):
        x, y, z = verts[i]
        verts[i] = (x * c - z * s, y, x * s + z * c)


def lathe(profile, n=12):
    loft([(0, y, 0, r, r) for y, r, c in profile], [c for y, r, c in profile], n)


def collar(y, r, h, dark, mid, rim, n=12):
    lathe(
        [
            (y, r - 0.05, dark),
            (y + 0.026, r, mid),
            (y + h - 0.026, r, mid),
            (y + h, r - 0.042, rim),
        ],
        n,
    )


def roundel(steel):
    # Angle the target toward the camera. Each painted circle is one
    # level of the same turned face, avoiding coplanar overlays.
    start = len(verts)
    mount = 0.87 if steel else 0.77
    # A tapered hub seats inside the shaft and meets the disc from behind.
    # Clear the upper collar all the way around the painted rim.
    lathe([(-0.61, 0.21, INK), (-0.26, 0.235, BRASS), (-0.155, 0.325, GOLD)])
    edge = LIGHT if steel else SAP
    dark = NAVY if steel else DARK
    lathe(
        [
            (-0.18, 0.54, dark),
            (-0.115, 0.71, dark),
            (-0.036, 0.735, edge),
            (0.022, 0.703, edge),
            (0.05, 0.636, dark),
            (0.058, 0.609, IVORY),
            (0.06, 0.506, IVORY),
            (0.061, 0.492, RED),
            (0.063, 0.339, RED),
            (0.066, 0.324, IVORY),
            (0.069, 0.2, IVORY),
            (0.071, 0.19, WINE),
            (0.087, 0.172, RED),
            (0.102, 0.12, RED),
        ],
        24,
    )
    for i in range(8):
        a = math.tau * i / 8
        pebble(
            0.66 * math.cos(a),
            0.045,
            0.66 * math.sin(a),
            0.033,
            0.036,
            0.033,
            RIM if steel else BRASS,
            n=5,
        )
    # Local spindle points forward and up. The top leans back.
    slope = 0.415
    c, s = math.cos(slope), math.sin(slope)
    for i in range(start, len(verts)):
        x, y, z = verts[i]
        verts[i] = (x, 1.79 + y * s - z * c, mount + y * c + z * s)


def post(steel):
    name = "plated" if steel else "bare"
    # Anchored stone foot. The central recess surrounds the moving shaft.
    r = 0.85 if steel else 0.77
    lathe(
        [
            (0, r - 0.046, INK),
            (0.048, r, SLATE),
            (0.165, r, NAVY),
            (0.213, r - 0.033, STEEL),
            (0.235, r - 0.084, LIGHT),
            (0.257, r - 0.101, NAVY),
            (0.319, r - 0.102, NAVY),
            (0.35, r - 0.116, BRASS),
            (0.376, r - 0.136, GOLD),
            (0.395, r - 0.18, SLATE),
        ],
        12,
    )
    collar(0.11, r + 0.009, 0.067, BRASS, GOLD, RIM)
    for i in range(6):
        a = math.tau * i / 6 + math.pi / 12
        pebble(
            (r - 0.071) * math.cos(a),
            0.227,
            (r - 0.071) * math.sin(a),
            0.042,
            0.059,
            0.042,
            BRASS,
            n=5,
        )
    save(name + "Foot", ((1 if steel else -1) * 1.5, 0, 0))
    if steel:
        lathe([(0.34, 0.48, INK), (0.5, 0.46, NAVY), (2.6, 0.47, SLATE), (2.69, 0.38, STEEL)])
        for k in range(8):
            start = len(verts)
            loft(
                [
                    (0, 0.57, 0.432, 0.17, 0.061),
                    (0, 0.7, 0.432, 0.186, 0.094),
                    (0, 2.4, 0.432, 0.166, 0.087),
                    (0, 2.58, 0.432, 0.154, 0.059),
                ],
                [SLATE, STEEL, NAVY, SLATE],
                6,
                power=0.46,
            )
            turn(start, math.tau * k / 8)
        for y in [0.49, 0.97, 2.31]:
            collar(y, 0.584, 0.165, NAVY, LIGHT, EDGE)
            for k in range(6):
                a = k * math.tau / 6
                pebble(
                    0.562 * math.cos(a),
                    y + 0.084,
                    0.562 * math.sin(a),
                    0.055,
                    0.052,
                    0.055,
                    BRASS,
                    n=5,
                )
        lathe(
            [
                (2.48, 0.46, INK),
                (2.59, 0.608, NAVY),
                (2.67, 0.63, STEEL),
                (2.745, 0.603, LIGHT),
                (2.83, 0.519, STEEL),
                (3.001, 0.31, LIGHT),
                (3.056, 0.119, EDGE),
            ],
            12,
        )
        collar(2.62, 0.65, 0.085, BRASS, GOLD, RIM)
        collar(3.018, 0.203, 0.098, SLATE, BRASS, GOLD, 8)
    else:
        lathe(
            [
                (0.34, 0.382, DARK),
                (0.62, 0.425, HEART),
                (2.45, 0.38, OAK),
                (2.73, 0.377, HEART),
                (2.83, 0.354, SAP),
                (2.88, 0.304, HEART),
            ],
            10,
        )
        for k in range(10):
            start = len(verts)
            col = HEART if k % 3 else OAK
            loft(
                [
                    (0, 0.46, 0.39, 0.117, 0.03),
                    (0, 0.67, 0.398, 0.12, 0.064),
                    (0, 1.72, 0.38, 0.115, 0.061),
                    (0, 2.62, 0.365, 0.112, 0.055),
                    (0, 2.81 + 0.043 * math.sin(k * 2), 0.358, 0.105, 0.04),
                ],
                [DARK, col, col, OAK, SAP],
                6,
                power=0.52,
            )
            turn(start, math.tau * k / 10)
        collar(0.41, 0.498, 0.185, DARK, BRASS, SAP, 10)
        for y in (0.78, 2.394):
            for i in range(3):
                collar(y + i * 0.086, 0.506 - 0.007 * i, 0.096, DARK, "dfac63", RIM)
        for k in range(5):
            a = math.tau * k / 5
            pebble(0.403 * math.cos(a), 2.741, 0.403 * math.sin(a), 0.038, 0.036, 0.038, BRASS, n=5)
    roundel(steel)
    for k, (x, y, z) in enumerate(verts):
        verts[k] = (x, y - PIVOT, z)
    save(name, ((1 if steel else -1) * 1.5, 0, PIVOT))


post(False)
post(True)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "Range.blend"))
finish("range.json")
