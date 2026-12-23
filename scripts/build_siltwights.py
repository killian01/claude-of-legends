"""The Siltwight, built from nothing: the drowned dead Sabran raises.

    blender -b --factory-startup --python scripts/build_siltwights.py -- \
        public/models/creatures/siltwight.glb [--blend art_src/sabran/siltwight.blend]

A skeleton under silt and rags: hunched, a big skull pushed forward, long arms
with clawed hands that hang to the knees, river weed off the arms and ribs, and
a shard of grave-glass in the chest, the brightest thing on it
(docs/design/sabran.md). One model for every wight: a Mourner is the same body
drawn larger, with the parts marked `mourner` shown (a second shard and a
gravestone slab grown into the right arm).

Nothing is skinned. Every vertex belongs to one rigid part, and the file
carries each part's matrix for every frame of the five clips, which
src/render/siltwights.ts puts in a small texture and reads in the vertex
shader, so a hundred wights cost no skeleton each.

The file holds two meshes of the same body, the whole one (`Siltwight`) and a
light one (`SiltwightLow`, about a third the triangles) for phones and the low
quality rungs, each with:

- position, normal (flat), uv into one 256 painted texture;
- `_wight`, a vector per vertex: its part, whether it glows (1 the shard,
  2 the eyes), and whether only a Mourner shows it (1);
- in the node's extras, `siltwight`: the parts, the clips (first frame and
  count, frames a second) and the matrices, 3 rows of 4 as 16 bit integers in
  steps of 1 / 4096, part by part, frame by frame, in base64.

Authored here in the game's own axes (x right, y up, z forward, meters) and
turned into Blender's on the way out.
"""

import base64
import json
import math
import os
import random
import struct
import sys

import bpy
from mathutils import Matrix, Vector, noise

SEED = 20261223
rng = random.Random(SEED)
FPS = 24
SCALE_STEP = 4096
TEX = 256

PARTS = [
    'pelvis',
    'chest',
    'shard',
    'head',
    'jaw',
    'upper_l',
    'fore_l',
    'upper_r',
    'fore_r',
    'thigh_l',
    'shin_l',
    'thigh_r',
    'shin_r',
    'rags',
    'slab',
    'shard_2',
    'mound',
]
PARENT = {
    'pelvis': None,
    'chest': 'pelvis',
    'shard': 'chest',
    'head': 'chest',
    'jaw': 'head',
    'upper_l': 'chest',
    'fore_l': 'upper_l',
    'upper_r': 'chest',
    'fore_r': 'upper_r',
    'thigh_l': 'pelvis',
    'shin_l': 'thigh_l',
    'thigh_r': 'pelvis',
    'shin_r': 'thigh_r',
    'rags': 'pelvis',
    'slab': 'fore_r',
    'shard_2': 'chest',
    'mound': None,
}


def V(x, y, z):
    return Vector((x, y, z))


# The joints of the stance it stands in, which every clip turns about.
HIPS = V(0, 0.54, -0.06)
NECK = V(0, 0.93, 0.12)
JAW = V(0, 1.0, 0.2)
SHOULDER_L = V(-0.23, 0.89, 0.05)
SHOULDER_R = V(0.23, 0.89, 0.05)
ELBOW_L = V(-0.36, 0.62, 0.08)
ELBOW_R = V(0.36, 0.62, 0.08)
WRIST_L = V(-0.36, 0.38, 0.25)
WRIST_R = V(0.36, 0.38, 0.25)
HIP_L = V(-0.11, 0.53, -0.06)
HIP_R = V(0.11, 0.53, -0.06)
KNEE_L = V(-0.16, 0.3, 0.09)
KNEE_R = V(0.16, 0.3, 0.09)
ANKLE_L = V(-0.17, 0.06, -0.04)
ANKLE_R = V(0.17, 0.06, -0.04)
SHARD_AT = V(0, 0.77, 0.19)

PIVOT = {
    'pelvis': HIPS,
    'chest': HIPS + V(0, 0.08, 0),
    'shard': SHARD_AT,
    'head': NECK,
    'jaw': JAW,
    'upper_l': SHOULDER_L,
    'fore_l': ELBOW_L,
    'upper_r': SHOULDER_R,
    'fore_r': ELBOW_R,
    'thigh_l': HIP_L,
    'shin_l': KNEE_L,
    'thigh_r': HIP_R,
    'shin_r': KNEE_R,
    'rags': HIPS,
    'slab': WRIST_R,
    'shard_2': V(0.17, 0.99, -0.05),
    'mound': V(0, 0, 0),
}

# ------------------------------------------------------------- the texture

# Where each matter lies in the one picture: (u0, v0, u1, v1), v from below.
REGION = {
    'bone': (0.0, 0.5, 0.5, 1.0),
    'silt': (0.5, 0.5, 1.0, 1.0),
    'rag': (0.0, 0.0, 0.5, 0.5),
    'weed': (0.5, 0.0, 0.75, 0.5),
    'slab': (0.75, 0.25, 1.0, 0.5),
    'dark': (0.75, 0.0, 0.875, 0.25),
    'glow': (0.875, 0.0, 1.0, 0.25),
}

# Bone stained by the river, dark silt, rotten cloth, weed, grave stone.
PAINT = {
    'bone': ((0.30, 0.22, 0.14), (0.66, 0.56, 0.38), (0.86, 0.79, 0.60)),
    'silt': ((0.07, 0.05, 0.035), (0.22, 0.15, 0.09), (0.46, 0.35, 0.21)),
    'rag': ((0.025, 0.024, 0.028), (0.11, 0.09, 0.075), (0.23, 0.18, 0.13)),
    'weed': ((0.035, 0.07, 0.035), (0.12, 0.21, 0.09), (0.30, 0.40, 0.17)),
    'slab': ((0.13, 0.15, 0.17), (0.28, 0.31, 0.34), (0.47, 0.50, 0.52)),
    'dark': ((0.01, 0.008, 0.008), (0.03, 0.022, 0.018), (0.06, 0.045, 0.03)),
    'glow': ((0.75, 0.75, 0.75), (0.9, 0.9, 0.9), (1.0, 1.0, 1.0)),
}


def paint_texture():
    import numpy as np

    gen = np.random.default_rng(1223)
    img = np.zeros((TEX, TEX, 4), np.float32)
    img[..., 3] = 1

    def octave(h, w, n):
        small = gen.random((n + 1, n + 1)).astype(np.float32)
        ys = np.linspace(0, n - 1e-3, h)
        xs = np.linspace(0, n - 1e-3, w)
        y0 = ys.astype(int)
        x0 = xs.astype(int)
        fy = (ys - y0)[:, None]
        fx = (xs - x0)[None, :]
        a = small[y0][:, x0]
        b = small[y0][:, x0 + 1]
        c = small[y0 + 1][:, x0]
        d = small[y0 + 1][:, x0 + 1]
        return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy

    for name, (u0, v0, u1, v1) in REGION.items():
        x0, x1 = int(u0 * TEX), int(u1 * TEX)
        y0, y1 = int(v0 * TEX), int(v1 * TEX)
        h, w = y1 - y0, x1 - x0
        grain = 0.5 * octave(h, w, 5) + 0.3 * octave(h, w, 16) + 0.2 * gen.random((h, w))
        grain = np.clip((grain - 0.5) * 2.1 + 0.5, 0, 1)
        low, mid, high = (np.array(c, np.float32) for c in PAINT[name])
        if name in ('bone', 'slab'):
            grain = 0.5 + (grain - 0.5) * 0.55
        t = grain[..., None]
        col = np.where(t < 0.5, low + (mid - low) * (t * 2), mid + (high - mid) * (t * 2 - 1))
        if name in ('bone', 'slab'):
            # Silt lies in the hollows: a few dark runs over the pale.
            runs = octave(h, w, 7)
            silt = np.array(PAINT['silt'][1], np.float32)
            k = np.clip((runs - 0.66) * 3.5, 0, 0.75)[..., None]
            col = col * (1 - k) + silt * k
        if name == 'silt':
            # Wet: small bright glints, as the portrait's mud glistens.
            glint = (gen.random((h, w)) > 0.975)[..., None]
            col = np.where(glint, np.array((0.66, 0.56, 0.38), np.float32), col)
        if name == 'rag':
            weave = 0.85 + 0.15 * ((np.indices((h, w)).sum(axis=0) // 2) % 2)
            col = col * weave[..., None]
        if name == 'weed':
            streak = 0.7 + 0.6 * octave(h, w, 3)
            col = col * np.clip(streak, 0.6, 1.25)[..., None]
        img[y0:y1, x0:x1, :3] = np.clip(col, 0, 1)

    image = bpy.data.images.new('siltwight', TEX, TEX, alpha=False)
    image.pixels.foreach_set(img.ravel())
    image.pack()
    return image


# ------------------------------------------------------------- the shapes

TRIS = []  # (positions, region, part, glow, variant)
# Set while the light body is built: fewer faces on every shape, and the
# details a few pixels cannot show left out.
LOW = False


def tri(a, b, c, region, part, glow=0, variant=0):
    TRIS.append(((a.copy(), b.copy(), c.copy()), region, PARTS.index(part), glow, variant))


def quad(a, b, c, d, region, part, glow=0, variant=0):
    tri(a, b, c, region, part, glow, variant)
    tri(a, c, d, region, part, glow, variant)


def rough(p, amp, freq=11.0):
    if amp == 0:
        return p
    n = noise.noise_vector(p * freq)
    return p + n * amp


def frame_of(direction):
    d = direction.normalized()
    side = d.orthogonal().normalized()
    return side, d.cross(side).normalized()


def sweep(points, radii, sides, region, part, amp=0.0, caps=True, glow=0, variant=0):
    """A closed tube along `points`, `radii[i]` thick at each, its faces out."""
    if LOW:
        keep = sorted({0, len(points) // 2, len(points) - 1})
        points = [points[i] for i in keep]
        radii = [radii[i] * 1.12 if radii[i] > 0.005 else radii[i] for i in keep]
        sides = 3
        caps = caps and max(radii) > 0.04
    rings = []
    for i, p in enumerate(points):
        ahead = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
        u, w = frame_of(ahead)
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            q = p + (u * math.cos(a) + w * math.sin(a)) * radii[i]
            ring.append(rough(q, amp * min(1.0, radii[i] * 20)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        lo, hi = rings[i], rings[i + 1]
        for k in range(sides):
            j = (k + 1) % sides
            quad(lo[k], lo[j], hi[j], hi[k], region, part, glow, variant)
    if caps:
        for k in range(1, sides - 1):
            tri(rings[0][0], rings[0][k + 1], rings[0][k], region, part, glow, variant)
            tri(rings[-1][0], rings[-1][k], rings[-1][k + 1], region, part, glow, variant)


def bone(a, b, thick, knob, sides, region, part, amp=0.008, variant=0):
    """A long bone: knobbed at both ends, waisted between."""
    d = b - a
    sweep(
        [a, a + d * 0.16, a + d * 0.55, a + d * 0.86, b],
        [knob * 0.8, knob, thick, knob * 0.9, knob * 0.6],
        sides - 1,
        region,
        part,
        amp=amp,
        variant=variant,
    )


ICO_T = (1 + math.sqrt(5)) / 2
ICO_V = [
    Vector(v).normalized()
    for v in [
        (-1, ICO_T, 0),
        (1, ICO_T, 0),
        (-1, -ICO_T, 0),
        (1, -ICO_T, 0),
        (0, -1, ICO_T),
        (0, 1, ICO_T),
        (0, -1, -ICO_T),
        (0, 1, -ICO_T),
        (ICO_T, 0, -1),
        (ICO_T, 0, 1),
        (-ICO_T, 0, -1),
        (-ICO_T, 0, 1),
    ]
]
ICO_F = [
    (0, 11, 5),
    (0, 5, 1),
    (0, 1, 7),
    (0, 7, 10),
    (0, 10, 11),
    (1, 5, 9),
    (5, 11, 4),
    (11, 10, 2),
    (10, 7, 6),
    (7, 1, 8),
    (3, 9, 4),
    (3, 4, 2),
    (3, 2, 6),
    (3, 6, 8),
    (3, 8, 9),
    (4, 9, 5),
    (2, 4, 11),
    (6, 2, 10),
    (8, 6, 7),
    (9, 8, 1),
]


def ball(center, scale, subdiv, region, part, amp=0.0, shape=None, glow=0, variant=0):
    """An icosphere, squashed to `scale`, then bent by `shape(unit_point)`.
    `region` is a matter, or a function of a face's unit middle that names one."""
    faces = [tuple(ICO_V[i] for i in f) for f in ICO_F]
    if LOW:
        if subdiv == 0 and max(scale) < 0.13:
            matter = region(Vector((0, 1, 0))) if callable(region) else region
            gem(center, scale * 1.1, matter, part, amp=amp, glow=glow, variant=variant)
            return
        subdiv = max(0, subdiv - 1)
    for _ in range(subdiv):
        out = []
        for a, b, c in faces:
            ab = (a + b).normalized()
            bc = (b + c).normalized()
            ca = (c + a).normalized()
            out += [(a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca)]
        faces = out

    def place(n):
        q = Vector((n.x * scale.x, n.y * scale.y, n.z * scale.z))
        if shape:
            q = shape(n, q)
        return rough(center + q, amp)

    for a, b, c in faces:
        matter = region((a + b + c) / 3) if callable(region) else region
        tri(place(a), place(b), place(c), matter, part, glow, variant)


def gem(center, scale, region, part, amp=0.0, glow=0, variant=0):
    """An octahedron: the small round things, at eight faces each."""
    x = V(scale.x, 0, 0)
    y = V(0, scale.y, 0)
    z = V(0, 0, scale.z)
    ring = [rough(center + p, amp) for p in (x, z, -x, -z)]
    top, low = rough(center + y, amp), rough(center - y, amp)
    for k in range(4):
        j = (k + 1) % 4
        tri(ring[j], ring[k], top, region, part, glow, variant)
        tri(ring[k], ring[j], low, region, part, glow, variant)


def ribbon(points, widths, side, region, part, variant=0):
    """A flat strip (drawn from both faces in the game)."""
    for i in range(len(points) - 1):
        a, b = points[i], points[i + 1]
        wa, wb = widths[i] / 2, widths[i + 1] / 2
        if wb <= 0.001:
            tri(a - side * wa, a + side * wa, b, region, part, variant=variant)
        else:
            quad(a - side * wa, a + side * wa, b + side * wb, b - side * wb, region, part,
                 variant=variant)


def hanging(top, length, width, part, region='weed', sway=0.035, variant=0):
    """A strand of weed (or a rag) that hangs from `top`, kinked as wet things are."""
    pts = [top]
    widths = [width]
    steps = 2 if LOW else 3
    p = top.copy()
    for i in range(1, steps + 1):
        p = p + V(rng.uniform(-sway, sway), -length / steps, rng.uniform(-sway, sway))
        p.y = max(p.y, 0.02)
        pts.append(p.copy())
        widths.append(width * (1 - i / steps) ** 0.7 * rng.uniform(0.7, 1.2))
    widths[-1] = 0
    turn = rng.uniform(-0.7, 0.7)
    ribbon(pts, widths, V(math.cos(turn), 0, math.sin(turn)), region, part, variant=variant)


def build_skull():
    centre = V(0, 1.035, 0.215)

    def skull(n, q):
        # A cranium over a flat face: the back full, the cheeks drawn in under.
        if n.z > 0.35:
            q.z = q.z * 0.82 + 0.018
        if n.y < -0.25:
            q.x *= 0.68
            q.z *= 0.9
        if n.y > 0.2:
            q.x *= 1.06
        return q

    def crown(n):
        # Silt still caked on the crown and down the back of it.
        return 'silt' if n.y > 0.62 or (n.y > 0.1 and n.z < -0.55) else 'bone'

    ball(centre, V(0.148, 0.145, 0.158), 1, crown, 'head', amp=0.009, shape=skull)
    for side in (-1, 1):
        # The sockets, deep and dark, and the ember of the river in each.
        socket = centre + V(side * 0.06, -0.012, 0.127)
        if LOW:
            gem(socket + V(0, -0.004, 0.02), V(0.042, 0.036, 0.03), 'glow', 'head', glow=2)
            continue
        gem(socket, V(0.062, 0.056, 0.03), 'dark', 'head')
        gem(socket + V(0, -0.004, 0.028), V(0.036, 0.03, 0.02), 'glow', 'head', glow=2)
        # The brow's shelf over it.
        sweep(
            [centre + V(side * 0.012, 0.034, 0.156), centre + V(side * 0.072, 0.054, 0.148),
             centre + V(side * 0.124, 0.018, 0.1)],
            [0.018, 0.028, 0.016],
            4,
            'bone',
            'head',
        )
    # The nose's hole and the upper teeth.
    nose = centre + V(0, -0.055, 0.15)
    tri(nose + V(0, 0.028, 0.004), nose + V(-0.022, -0.018, 0.008), nose + V(0.022, -0.018, 0.008),
        'dark', 'head')
    for k in () if LOW else range(-2, 3):
        t = centre + V(k * 0.028, -0.1, 0.132 - abs(k) * 0.011)
        tri(t + V(-0.014, 0.012, 0), t + V(0.014, 0.012, 0), t + V(0, -0.026, 0.004),
            'bone', 'head')
    # The jaw, hung open.
    hinge = centre + V(0, -0.083, -0.01)
    front = centre + V(0, -0.168, 0.118)
    sweep(
        [hinge + V(-0.105, 0.02, 0), front + V(-0.075, 0.0, -0.03), front,
         front + V(0.075, 0.0, -0.03), hinge + V(0.105, 0.02, 0)],
        [0.022, 0.028, 0.032, 0.028, 0.022],
        4,
        'bone',
        'jaw',
    )
    for k in () if LOW else (-2, -1, 1, 2):
        t = front + V(k * 0.028, 0.022, -abs(k) * 0.01)
        tri(t + V(-0.012, -0.008, 0), t + V(0.012, -0.008, 0), t + V(0, 0.022, 0.002),
            'bone', 'jaw')
    # River hair: a few wet strands down the back of the skull.
    hair = ((-0.13, 0.11), (-0.08, 0.04), (0.06, 0.03), (0.14, 0.12))
    for x, z in hair[::3] if LOW else hair:
        hanging(V(x, 1.12, z), rng.uniform(0.2, 0.34), 0.05, 'head', sway=0.02)


def build_torso():
    # The spine, bent: hips to the back of the neck.
    spine = [V(0, 0.56, -0.07), V(0, 0.68, -0.1), V(0, 0.81, -0.085), V(0, 0.91, -0.01),
             NECK + V(0, 0.04, 0.02)]
    sweep(spine, [0.05, 0.045, 0.055, 0.05, 0.04], 5, 'silt', 'chest', amp=0.014)
    for p in () if LOW else spine[1:4]:
        # Each vertebra's spur out of the back.
        tip = p + V(0, 0.035, -0.085)
        for a, b in ((V(-0.025, 0, 0), V(0.025, 0, 0)), (V(0, 0.028, 0), V(-0.025, 0, 0)),
                     (V(0.025, 0, 0), V(0, 0.028, 0))):
            tri(p + a, p + b, tip, 'bone', 'chest')
    # The ribs, open round the shard.
    for i, (y, wide, deep) in enumerate(((0.89, 0.17, 0.13), (0.815, 0.2, 0.15),
                                         (0.735, 0.19, 0.145), (0.66, 0.15, 0.115))):
        if LOW and i == 3:
            continue
        for side in (-1, 1):
            back = V(side * 0.035, y + 0.02, -0.07)
            out = V(side * wide, y - 0.005, 0.02)
            front = V(side * wide * 0.66, y - 0.035, deep)
            tip = V(side * (0.075 if i < 3 else 0.06), y - 0.04, deep + 0.028)
            sweep([back, out, front, tip], [0.022, 0.026, 0.022, 0.012], 3, 'bone', 'chest',
                  amp=0.006, caps=False)
    # Silt packed into the back of the cage, dark, so the shard stands out.
    ball(V(0, 0.76, -0.02), V(0.12, 0.15, 0.075), 0, 'silt', 'chest', amp=0.02)
    # Shoulders: the collar and the humps of silt on them.
    sweep([SHOULDER_L, V(0, 0.91, 0.07), SHOULDER_R], [0.04, 0.03, 0.04], 4, 'bone', 'chest')
    for side in (-1, 1):
        ball(V(side * 0.2, 0.915, -0.005), V(0.095, 0.06, 0.085), 0, 'silt', 'chest', amp=0.025)
    # A torn mantle of rag down the back.
    mantle = ((-0.16, 0.34, 0.12), (-0.05, 0.46, 0.13), (0.06, 0.38, 0.13), (0.17, 0.3, 0.1))
    for x, length, width in ((-0.09, 0.4, 0.2), (0.1, 0.34, 0.18)) if LOW else mantle:
        hanging(V(x, 0.93, -0.085), length, width, 'chest', region='rag', sway=0.04)
    if not LOW:
        hanging(V(-0.16, 0.74, 0.13), 0.2, 0.05, 'chest')
        hanging(V(0.17, 0.82, 0.12), 0.24, 0.045, 'chest')


def splinter(low, top, wide, part, at=0.4, variant=0):
    """A splinter of grave-glass from `low` to `top`, thickest `at` of the way."""
    mid = low.lerp(top, at)
    u, w = frame_of(top - low)
    ring = [mid + (u * math.cos(a) + w * math.sin(a)) * wide
            for a in (0, math.pi / 2, math.pi, 3 * math.pi / 2)]
    for k in range(4):
        j = (k + 1) % 4
        tri(ring[k], ring[j], top, 'glow', part, 1, variant)
        tri(ring[j], ring[k], low, 'glow', part, 1, variant)


def build_shard():
    # One end out of the ribs in front, the other broken out of the back, so
    # the light shows whichever way it faces, and from above.
    splinter(SHARD_AT + V(-0.02, -0.13, 0.04), SHARD_AT + V(0.02, 0.13, 0.015), 0.07, 'shard')
    splinter(V(0.0, 0.83, -0.06), V(-0.09, 1.16, -0.2), 0.055, 'shard', at=0.45)


def build_hips_and_legs():
    ball(V(0, 0.545, -0.065), V(0.125, 0.08, 0.095), 0, 'silt', 'pelvis', amp=0.02)
    for side in () if LOW else (-1, 1):
        sweep([V(side * 0.02, 0.56, -0.07), V(side * 0.14, 0.59, -0.04), HIP_L if side < 0 else HIP_R],
              [0.03, 0.038, 0.035], 4, 'bone', 'pelvis')
    # What is left of its clothes, round the hips.
    rags = 5 if LOW else 9
    for k in range(rags):
        a = 2 * math.pi * k / rags + 0.2
        x, z = math.sin(a) * 0.14, math.cos(a) * 0.11 - 0.06
        hanging(V(x, 0.57, z), rng.uniform(0.18, 0.31), 0.14 if LOW else 0.095, 'rags', region='rag', sway=0.025)
    for letter, hip, knee, ankle in (('l', HIP_L, KNEE_L, ANKLE_L), ('r', HIP_R, KNEE_R, ANKLE_R)):
        bone(hip, knee, 0.034, 0.056, 5, 'silt', f'thigh_{letter}', amp=0.014)
        bone(knee, ankle, 0.027, 0.047, 5, 'silt', f'shin_{letter}', amp=0.011)
        if not LOW:
            gem(knee + V(0, 0, 0.035), V(0.045, 0.045, 0.034), 'bone', f'shin_{letter}')
        # A broad muddy foot with the toes showing.
        heel = V(ankle.x, 0.035, ankle.z - 0.02)
        toe = V(ankle.x * 1.08, 0.025, ankle.z + 0.15)
        sweep([heel, V(heel.x, 0.045, heel.z + 0.07), toe], [0.042, 0.052, 0.03], 4, 'silt',
              f'shin_{letter}', amp=0.012)
        for k in () if LOW else (-1, 0, 1):
            t = toe + V(k * 0.028, 0, 0)
            tri(t + V(-0.014, 0, 0), t + V(0.0, 0.018, 0), t + V(k * 0.012, -0.015, 0.075),
                'bone', f'shin_{letter}')
            tri(t + V(0.0, 0.018, 0), t + V(0.014, 0, 0), t + V(k * 0.012, -0.015, 0.075),
                'bone', f'shin_{letter}')


def build_arms():
    for letter, side, shoulder, elbow, wrist in (
        ('l', -1, SHOULDER_L, ELBOW_L, WRIST_L),
        ('r', 1, SHOULDER_R, ELBOW_R, WRIST_R),
    ):
        bone(shoulder, elbow, 0.031, 0.052, 5, 'silt', f'upper_{letter}', amp=0.014)
        fore = f'fore_{letter}'
        # The forearm thickens to the wrist, caked.
        d = wrist - elbow
        sweep([elbow, elbow + d * 0.2, elbow + d * 0.6, wrist],
              [0.04, 0.036, 0.047, 0.04], 5, 'silt', fore, amp=0.02)
        # A great clawed hand: the palm and four hooked fingers, pale.
        palm = wrist + V(side * 0.005, -0.04, 0.035)
        ball(palm, V(0.062, 0.055, 0.042), 0, 'bone', fore, amp=0.01)
        fingers = (-0.07, 0.0, 0.07) if LOW else (-0.075, -0.026, 0.026, 0.075)
        for k, spread in enumerate(fingers):
            base = palm + V(spread * 0.6, -0.025, 0.02)
            mid = base + V(spread * 0.5, -0.075, 0.035 + 0.006 * k)
            tip = mid + V(spread * 0.2, -0.062, -0.012)
            sweep([base, mid, tip], [0.022, 0.017, 0.003], 3, 'bone', fore, caps=False)
        thumb = palm + V(-side * 0.05, 0.0, 0.02)
        if not LOW:
            sweep([thumb, thumb + V(-side * 0.05, -0.05, 0.04),
                   thumb + V(-side * 0.045, -0.11, 0.05)],
                  [0.022, 0.015, 0.003], 3, 'bone', fore, caps=False)
        # Weed hanging from the arm.
        hanging(elbow + d * 0.25, 0.3, 0.075, fore)
        if not LOW:
            hanging(elbow + d * 0.62, 0.24, 0.062, fore)
            hanging(shoulder.lerp(elbow, 0.55), 0.22, 0.055, f'upper_{letter}')


def build_mourner():
    # The second shard, high on the other shoulder's side.
    splinter(V(0.11, 0.84, 0.0), V(0.25, 1.17, -0.11), 0.052, 'shard_2', at=0.5, variant=1)
    # A gravestone grown into the right arm: a round-headed slab, held as a club.
    grip = WRIST_R + V(0.02, -0.04, 0.05)
    axis = V(0.2, -0.5, 0.84).normalized()
    across = V(1, 0, 0) - axis * axis.x
    across.normalize()
    deep = axis.cross(across).normalized()
    half_w, half_d = 0.145, 0.045
    foot = grip - axis * 0.05
    # A square foot and a round head: the outline alone says headstone.
    profile = [(-1.0, 0.0), (-1.0, 0.44), (-0.82, 0.57), (-0.46, 0.65), (0.0, 0.68), (0.46, 0.65),
               (0.82, 0.57), (1.0, 0.44), (1.0, 0.0)]
    front = [rough(foot + across * (u * half_w) + axis * v + deep * half_d, 0.012)
             for u, v in profile]
    back = [rough(foot + across * (u * half_w) + axis * v - deep * half_d, 0.012)
            for u, v in profile]
    if LOW:
        profile = [profile[i] for i in (0, 2, 4, 6, 8)]
    n = len(profile)
    for k in range(n):
        j = (k + 1) % n
        quad(front[k], back[k], back[j], front[j], 'slab', 'slab', variant=1)
    for k in range(1, n - 1):
        tri(front[0], front[k], front[k + 1], 'slab', 'slab', variant=1)
        tri(back[0], back[k + 1], back[k], 'slab', 'slab', variant=1)
    # The name once cut in it, worn to three dark strokes on each face.
    for row, reach in ((0.47, 0.34), (0.35, 0.66), (0.24, 0.54)):
        for side in (1, -1):
            lift = deep * (half_d + 0.014) * side
            left = foot + across * (-reach * half_w) + axis * row + lift
            right = foot + across * (reach * half_w) + axis * row + lift
            thick = axis * 0.034
            quad(left, right, right + thick, left + thick, 'dark', 'slab', variant=1)
    for k in range(1 if LOW else 3):
        hanging(foot + axis * (0.2 + 0.17 * k) + across * rng.uniform(-0.12, 0.12) - deep * 0.06,
                0.2, 0.06, 'slab', variant=1)


def build_mound():
    # The earth it breaks out of: clods thrown up in a ring, shown while it climbs.
    clods = 5 if LOW else 9
    for k in range(clods):
        a = 2 * math.pi * k / clods + rng.uniform(-0.2, 0.2)
        r = rng.uniform(0.26, 0.4)
        size = rng.uniform(0.045, 0.085)
        gem(V(math.sin(a) * r, size * 0.35, math.cos(a) * r), V(size, size * 0.8, size),
            'silt' if k % 3 else 'dark', 'mound', amp=0.045)


def build_all():
    build_skull()
    build_torso()
    build_shard()
    build_hips_and_legs()
    build_arms()
    build_mourner()
    build_mound()


# ------------------------------------------------------------- the clips


def turn(x=0.0, y=0.0, z=0.0):
    """Radians about the game's axes. Positive x pitches a hanging limb back
    and a standing spine forward."""
    return (Matrix.Rotation(y, 4, 'Y') @ Matrix.Rotation(x, 4, 'X') @ Matrix.Rotation(z, 4, 'Z'))


def pose_matrices(pose):
    """Every part's matrix from a pose: {part: (turn, shift, scale)}."""
    out = {}
    for part in PARTS:
        parent = PARENT[part]
        base = out[parent] if parent else Matrix.Identity(4)
        rot, shift, scale = pose.get(part, (Matrix.Identity(4), V(0, 0, 0), 1.0))
        p = PIVOT[part]
        local = (Matrix.Translation(p + shift) @ rot @ Matrix.Scale(scale, 4)
                 @ Matrix.Translation(-p))
        out[part] = base @ local
    return out


def P(x=0.0, y=0.0, z=0.0, shift=(0, 0, 0), scale=1.0):
    return (turn(x, y, z), V(*shift), scale)


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def keys(t, table):
    """A value along a list of (time, value) keys, eased between each two."""
    if t <= table[0][0]:
        return table[0][1]
    for (t0, v0), (t1, v1) in zip(table, table[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0))
    return table[-1][1]


HIDE_MOUND = P(scale=0.0, shift=(0, -0.3, 0))


def idle_pose(t):
    a = t * 2 * math.pi
    s = math.sin(a)
    return {
        'pelvis': P(shift=(0.012 * s, -0.008 * (1 - math.cos(a)), 0)),
        'chest': P(x=0.05 * s, z=0.03 * math.sin(a + 1.2)),
        'head': P(x=-0.04 * s, y=0.22 * math.sin(a + 0.6), z=0.1 * math.sin(a * 2)),
        'jaw': P(x=0.14 * max(0, math.sin(a * 3))),
        'upper_l': P(x=0.08 * math.sin(a + 0.5), z=-0.03),
        'upper_r': P(x=0.08 * math.sin(a + 2.1), z=0.03),
        'fore_l': P(x=-0.1 * max(0, s)),
        'fore_r': P(x=-0.1 * max(0, -s)),
        'rags': P(x=0.04 * s),
        'mound': HIDE_MOUND,
    }


def walk_pose(t):
    """A shamble: it falls forward from foot to foot, the arms dragging behind."""
    a = t * 2 * math.pi
    s, c = math.sin(a), math.cos(a)
    lift_l = max(0.0, c)
    lift_r = max(0.0, -c)
    return {
        'pelvis': P(y=0.16 * s, z=0.1 * c, shift=(-0.03 * c, 0.05 * abs(c) - 0.025, 0)),
        'chest': P(x=0.2 + 0.09 * math.sin(2 * a), y=-0.26 * s, z=-0.13 * c),
        'head': P(x=-0.2 - 0.08 * math.sin(2 * a + 0.8), y=0.12 * s, z=0.12 * c),
        'jaw': P(x=0.2 + 0.1 * math.sin(2 * a)),
        'thigh_l': P(x=-0.62 * s - 0.2 * lift_l),
        'shin_l': P(x=1.0 * lift_l),
        'thigh_r': P(x=0.62 * s - 0.2 * lift_r),
        'shin_r': P(x=1.0 * lift_r),
        'upper_l': P(x=0.45 * s - 0.35, z=-0.1),
        'upper_r': P(x=-0.45 * s - 0.35, z=0.1),
        'fore_l': P(x=-0.45 - 0.25 * s),
        'fore_r': P(x=-0.45 + 0.25 * s),
        'rags': P(x=0.22 + 0.12 * math.sin(2 * a)),
        'mound': HIDE_MOUND,
    }


def strike_pose(t):
    """Both claws high, then down on what stands before it (contact at 0.5)."""
    arm = keys(t, [(0, -0.3), (0.3, -2.75), (0.5, -0.7), (0.62, -0.55), (1, -0.1)])
    fore = keys(t, [(0, -0.3), (0.3, -0.9), (0.5, -0.1), (0.65, -0.15), (1, -0.15)])
    bend = keys(t, [(0, 0.0), (0.3, -0.34), (0.5, 0.62), (0.65, 0.55), (1, 0.0)])
    lunge = keys(t, [(0, 0.0), (0.3, -0.08), (0.5, 0.2), (0.7, 0.16), (1, 0.0)])
    head = keys(t, [(0, 0.0), (0.3, -0.25), (0.5, -0.45), (1, 0.0)])
    return {
        'pelvis': P(shift=(0, -0.05 * max(0, bend), lunge)),
        'chest': P(x=bend),
        'head': P(x=head),
        'jaw': P(x=keys(t, [(0, 0.1), (0.3, 0.6), (0.55, 0.05), (1, 0.1)])),
        'upper_l': P(x=arm, z=-0.18),
        'upper_r': P(x=arm * 1.05, z=0.18),
        'fore_l': P(x=fore),
        'fore_r': P(x=fore),
        'thigh_l': P(x=-0.35 * keys(t, [(0, 0), (0.5, 1), (1, 0)])),
        'thigh_r': P(x=0.25 * keys(t, [(0, 0), (0.5, 1), (1, 0)])),
        'rags': P(x=-0.3 * bend),
        'mound': HIDE_MOUND,
    }


def climb_pose(t):
    """Out of the ground: a hand first, then the skull, then the rest heaves free."""
    depth = keys(t, [(0, -1.3), (0.22, -0.98), (0.45, -0.66), (0.72, -0.14), (0.86, 0.05), (1, 0)])
    reach = keys(t, [(0, -2.9), (0.4, -2.75), (0.62, -1.5), (0.82, -0.45), (1, 0.0)])
    other = keys(t, [(0, 0.3), (0.3, -0.6), (0.5, -2.2), (0.7, -1.2), (0.88, -0.3), (1, 0.0)])
    head = keys(t, [(0, -0.6), (0.4, -0.7), (0.65, 0.3), (0.82, -0.15), (1, 0.0)])
    bend = keys(t, [(0, -0.2), (0.45, -0.25), (0.68, 0.55), (0.86, -0.1), (1, 0.0)])
    heap = keys(t, [(0, 0.35), (0.18, 1.15), (0.6, 1.0), (0.85, 0.6), (1, 0.0)])
    pose = idle_pose(0.0)
    pose.update({
        'pelvis': P(y=keys(t, [(0, 0.7), (0.5, -0.3), (1, 0)]), shift=(0, depth, 0)),
        'chest': P(x=bend, z=keys(t, [(0, 0.3), (0.45, -0.25), (1, 0)])),
        'head': P(x=head, y=keys(t, [(0, 0.4), (0.5, -0.2), (1, 0)])),
        'jaw': P(x=keys(t, [(0, 0.5), (0.6, 0.6), (1, 0.0)])),
        'upper_r': P(x=reach, z=0.15),
        'fore_r': P(x=keys(t, [(0, -0.2), (0.45, -0.9), (0.7, -1.1), (1, 0)])),
        'upper_l': P(x=other, z=-0.3),
        'fore_l': P(x=keys(t, [(0, -1.4), (0.5, -0.5), (1, 0)])),
        'thigh_l': P(x=keys(t, [(0, 0), (0.6, -1.2), (0.86, -0.2), (1, 0)])),
        'shin_l': P(x=keys(t, [(0, 0), (0.6, 1.2), (0.86, 0.2), (1, 0)])),
        'mound': P(scale=heap, shift=(0, -0.09 * max(0, 1 - heap), 0)),
    })
    return pose


def centre_of(part):
    pts = [p for tri_, _, index, _, _ in TRIS if PARTS[index] == part for p in tri_]
    c = Vector((0, 0, 0))
    for p in pts:
        c += p
    return c / max(1, len(pts))


def crumble_frames(count):
    """Struck apart: every part drops where the blow threw it, lies a moment,
    then the ground takes it. The shard falls last and lies lit on top."""
    throw = {}
    spread = {
        'pelvis': (0.02, 0.0, -0.05), 'chest': (0.0, 0.4, -0.55), 'shard': (0.05, 1.3, 0.5),
        'head': (0.45, 0.7, 0.85), 'jaw': (-0.6, 0.6, 1.0), 'upper_l': (-1.0, 0.8, 0.0),
        'fore_l': (-1.25, 0.5, 0.55), 'upper_r': (1.0, 0.9, -0.2), 'fore_r': (1.2, 0.5, 0.6),
        'thigh_l': (-0.55, 0.7, -0.35), 'shin_l': (-0.5, 0.4, 0.3), 'thigh_r': (0.6, 0.6, 0.1),
        'shin_r': (0.45, 0.5, -0.5), 'rags': (0.0, 0.25, -0.2), 'slab': (0.55, 0.9, 0.35),
        'shard_2': (-0.45, 1.2, 0.35),
    }
    for part, v in spread.items():
        axis = V(rng.uniform(-1, 1), rng.uniform(-0.3, 0.3), rng.uniform(-1, 1)).normalized()
        flat = {'chest': 1.35, 'pelvis': 0.5, 'slab': 1.5, 'head': 0.55, 'rags': 1.45}.get(part)
        throw[part] = (V(*v), axis if flat is None else V(1, 0, 0.2).normalized(),
                       flat if flat is not None else rng.uniform(1.3, 3.2))
    rest_height = {'pelvis': 0.07, 'chest': 0.12, 'shard': 0.08, 'head': 0.14, 'jaw': 0.04,
                   'rags': 0.04, 'slab': 0.08, 'shard_2': 0.07}
    centres = {part: centre_of(part) for part in spread}
    gravity = 7.5
    frames = []
    for f in range(count):
        t = f / FPS
        sink = smooth((f - (count - 10)) / 9)
        matrices = {}
        for part in PARTS:
            if part == 'mound':
                matrices[part] = pose_matrices({'mound': HIDE_MOUND})[part]
                continue
            v, axis, spin = throw[part]
            c = centres[part]
            floor = rest_height.get(part, 0.055)
            y0 = c.y
            # The moment it lands: y0 + v t - g t^2 / 2 = floor.
            land = (v.y + math.sqrt(v.y * v.y + 2 * gravity * max(0.0, y0 - floor))) / gravity
            k = min(t, land)
            y = y0 + v.y * k - 0.5 * gravity * k * k
            if t > land:
                hop = t - land
                y = floor + max(0.0, 0.7 * hop - 0.5 * gravity * hop * hop)
            at = V(c.x + v.x * k * 0.75, y - sink * (0.3 if part != 'shard' else 0.16),
                   c.z + v.z * k * 0.75)
            done = smooth(k / max(land, 1e-3))
            rot = Matrix.Rotation(spin * done, 4, axis)
            scale = 1.0 - 0.55 * sink
            matrices[part] = (Matrix.Translation(at) @ rot @ Matrix.Scale(scale, 4)
                              @ Matrix.Translation(-c))
        frames.append(matrices)
    return frames


CLIPS = [
    ('climb', 13, lambda i, n: climb_pose(i / (n - 1))),
    ('idle', 24, lambda i, n: idle_pose(i / n)),
    ('walk', 18, lambda i, n: walk_pose(i / n)),
    ('strike', 14, lambda i, n: strike_pose(i / (n - 1))),
]
CRUMBLE = 32


def bake():
    frames = []
    clips = {}
    for name, count, pose in CLIPS:
        clips[name] = [len(frames), count]
        frames += [pose_matrices(pose(i, count)) for i in range(count)]
    clips['crumble'] = [len(frames), CRUMBLE]
    frames += crumble_frames(CRUMBLE)
    data = bytearray()
    for matrices in frames:
        for part in PARTS:
            m = matrices[part]
            for row in range(3):
                for col in range(4):
                    q = max(-32767, min(32767, round(m[row][col] * SCALE_STEP)))
                    data += struct.pack('<h', q)
    return {
        'fps': FPS,
        'step': SCALE_STEP,
        'parts': PARTS,
        'clips': clips,
        'frames': len(frames),
        'matrices': base64.b64encode(bytes(data)).decode('ascii'),
    }


# ------------------------------------------------------------- the export


def to_blender(p):
    return (p.x, -p.z, p.y)


def paint_material(image):
    mat = bpy.data.materials.new('siltwight')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    bsdf = nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.8
    mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    mat.use_backface_culling = False
    return mat


def make_object(name, mat, anim=None):
    verts, faces, uvs, info = [], [], [], []
    for points, region, part, glow, variant in TRIS:
        a, b, c = points
        normal = (b - a).cross(c - a)
        if normal.length < 1e-9:
            continue
        axis = max(range(3), key=lambda i: abs(normal[i]))
        u_axis, v_axis = [(2, 1), (0, 2), (0, 1)][axis]
        u0, v0, u1, v1 = REGION[region]
        flat = [(p[u_axis], p[v_axis]) for p in points]
        span = max(max(f[0] for f in flat) - min(f[0] for f in flat),
                   max(f[1] for f in flat) - min(f[1] for f in flat), 1e-4)
        # 1.6 region widths a meter, shrunk where the face is larger than that.
        per = min(1.6, 0.85 / span)
        width = max(f[0] for f in flat) - min(f[0] for f in flat)
        height = max(f[1] for f in flat) - min(f[1] for f in flat)
        off_u = rng.uniform(0.04, max(0.05, 0.96 - width * per))
        off_v = rng.uniform(0.04, max(0.05, 0.96 - height * per))
        base = len(verts)
        low_u = min(f[0] for f in flat)
        low_v = min(f[1] for f in flat)
        for p, f in zip(points, flat):
            verts.append(to_blender(p))
            su = min(0.99, off_u + (f[0] - low_u) * per)
            sv = min(0.99, off_v + (f[1] - low_v) * per)
            uvs.append((u0 + (u1 - u0) * su, v0 + (v1 - v0) * sv))
            info.append((float(part), float(glow), float(variant)))
        faces.append((base, base + 1, base + 2))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    layer = mesh.uv_layers.new(name='UVMap')
    for i, loop in enumerate(mesh.loops):
        layer.data[i].uv = uvs[loop.vertex_index]
    attr = mesh.attributes.new('_wight', 'FLOAT_VECTOR', 'POINT')
    for i, item in enumerate(info):
        attr.data[i].vector = item

    mesh.materials.append(mat)

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if anim:
        obj['siltwight'] = json.dumps(anim)
    return obj, len(faces)


def main():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    if not argv:
        raise SystemExit('usage: -- <out.glb> [--blend <file>]')
    out = argv[0]
    blend = argv[argv.index('--blend') + 1] if '--blend' in argv else None
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global LOW
    anim = bake()
    mat = paint_material(paint_texture())
    for name, low in (('Siltwight', False), ('SiltwightLow', True)):
        LOW = low
        TRIS.clear()
        rng.seed(SEED)
        noise.seed_set(SEED)
        build_all()
        _, count = make_object(name, mat, None if low else anim)
        mourner = sum(1 for t in TRIS if t[4] == 1)
        mound = sum(1 for t in TRIS if PARTS[t[2]] == 'mound')
        print(f'{name}: {count} triangles ({mourner} only a Mourner shows, {mound} the mound), '
              f'{anim["frames"]} frames, {len(PARTS)} parts')
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    if blend:
        os.makedirs(os.path.dirname(os.path.abspath(blend)), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend))
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(out),
        export_format='GLB',
        export_extras=True,
        export_attributes=True,
        export_normals=True,
        export_yup=True,
        export_animations=False,
        export_image_format='JPEG',
        export_image_quality=90,
    )
    print(f'wrote {out}: {os.path.getsize(out)} bytes')


if __name__ == '__main__':
    main()
