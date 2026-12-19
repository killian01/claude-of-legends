"""Stage Ashvyn's performance in the moonlit grove. Use the rigging master."""

import sys
from math import cos, pi, sin, tau
from pathlib import Path
from random import Random

import bpy
from mathutils import Quaternion
from mathutils import Vector as V

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ashvyn_cuts import CUTS
from ashvyn_showcase import (
    X,
    Y,
    Z,
    base,
    cam,
    ease,
    frame,
    gem,
    geometry,
    goldchip,
    ground,
    key,
    link,
    mat,
    objects,
    path,
    point,
    polar,
    pulse,
    r,
    ring,
    scene,
    shower,
    slate,
    sun,
    window,
)

folder = base / "cinema"
folder.mkdir(exist_ok=True)
r.resolution_x, r.resolution_y = 1440, 620
r.filepath = str(folder / "take_")
scene.cycles.samples = 6
scene.cycles.max_bounces = 3
r.use_motion_blur = True
r.motion_blur_shutter = 0.18
rng = Random(141)
# Replace the training ground and markers while preserving the impacts.
for o in list(ground.children):
    o.hide_render = True
    o.hide_viewport = True
ground.animation_data_clear()
ground.location = -Z * 0.009
for n in ("Limit", "Front"):
    for o in list(objects):
        if o.name.startswith(n):
            o.animation_data_clear()
            o.hide_render = True
            o.hide_viewport = True
# A cool sky behind the broken tree line. Layered receding values give
# depth even on the long lens, without integrating a volume for each ray.
world = scene.world.node_tree
bg = world.nodes.get("Background")
bg.inputs[0].default_value = (0.038, 0.069, 0.13, 1)
bg.inputs[1].default_value = 0.33
mix = world.nodes.new("ShaderNodeMixShader")
back = world.nodes.new("ShaderNodeBackground")
rays = world.nodes.new("ShaderNodeLightPath")
coords = world.nodes.new("ShaderNodeTexCoord")
split = world.nodes.new("ShaderNodeSeparateXYZ")
gradient = world.nodes.new("ShaderNodeValToRGB")
gradient.color_ramp.elements[0].color = (0.043, 0.107, 0.22, 1)
gradient.color_ramp.elements[1].color = (0.003, 0.005, 0.037, 1)
gradient.color_ramp.elements.new(0.34).color = (0.019, 0.047, 0.149, 1)
join = world.links.new
join(coords.outputs["Generated"], split.inputs[0])
join(split.outputs["Z"], gradient.inputs[0])
join(gradient.outputs[0], back.inputs[0])
join(rays.outputs["Is Camera Ray"], mix.inputs[0])
join(bg.outputs[0], mix.inputs[1])
join(back.outputs[0], mix.inputs[2])
join(mix.outputs[0], next(n for n in world.nodes if n.type == "OUTPUT_WORLD").inputs[0])

# Broken, tapered trunks, buttress roots and antler-like winter branches.
forest = [
    mat("Charcoal", (0.018, 0.022, 0.033), 0.07),
    mat("Pine", (0.011, 0.024, 0.047), 0.7),
    mat("Mist", (0.015, 0.043, 0.089), 1),
    mat("Haze", (0.031, 0.078, 0.156), 1),
]


def tree(depth):
    vs, fs = [], []

    def stem(start, vec, rad, count, order):
        p = start
        sides = 8 if order == 0 else 5
        x = vec.cross(Y).normalized()
        y = vec.normalized().cross(x)
        for i in range(count + 1):
            center = p
            width = rad * ((1 - i / count) ** 0.69 + 0.02)
            if order == 0 and i == 0:
                width *= 2.12
            for j in range(sides):
                a = tau * j / sides
                idx = len(vs)
                vs.append(
                    p + (x * cos(a) + y * sin(a)) * width * rng.uniform(0.84, 1.18)
                )
                if i:
                    b = idx + 1 if j < sides - 1 else idx - j
                    fs.append((idx - sides, b - sides, b, idx))
            if i > 0 and i < count and order < 2 and (order > 0 or i >= 2):
                d = polar(
                    rng.random() * tau, rng.uniform(0.65, 1.5), rng.uniform(0.42, 1.75)
                )
                stem(
                    center,
                    d * (1.2 if order == 0 else 0.53),
                    width * 0.39,
                    4,
                    order + 1,
                )
            # Use the last ring of this stem as the base of the next one.
            if order < 2 and i > 0 and i < count and (order > 0 or i >= 2):
                vs.extend(vs[idx - sides + 1 : idx + 1])
            p = (
                p
                + vec / count
                + polar(rng.random() * tau, 0.116 if not order else 0.079)
            )

    stem(
        V((0, 0, -0.06)),
        V((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(7, 13))),
        rng.uniform(0.16, 0.46),
        10,
        0,
    )
    for i in range(6):
        stem(Z * 0.28, polar(i * tau / 6, rng.uniform(0.5, 1.16), -0.38), 0.144, 4, 2)
    return geometry("Ash", vs, fs, forest[depth])


for i in range(4):
    shapes = [tree(i) for _ in range(3)]
    for j in range([41, 70, 96, 135][i]):
        a = j * 2.39996
        center = V((2, 0, 0))
        loc = center + polar(a, rng.uniform(9, 14) + i * 6)
        if abs(loc.y) < 5.85 and -13 < loc.x < 13:
            continue
        ob = link("Grove", rng.choice(shapes), loc)
        if 1 < loc.x < 13 and -13 < loc.y < -5.85:
            ob.hide_render = ob.hide_viewport = True
        ob.rotation_euler.z = rng.random() * tau
        ob.scale = V((1, 1, 1)) * rng.uniform(0.75, 1.68)

# Ragged bands of distant forest floor conceal the flat ground boundary.
for i in range(3):
    vs, fs = [], []
    for j in range(168):
        a = j * tau / 168
        radius = 20 + i * 8
        h = 1.16 + i * 0.9 + sin(5 * a + i) * 0.58 + rng.uniform(0, 0.83)
        vs.extend([polar(a, radius, -1), polar(a, radius, h)])
        k = 2 * j
        fs.append((k, k + 1, (k + 3) % 336, (k + 2) % 336))
    link("Ridge", geometry("Treeline", vs, fs, forest[i + 1]))
# Uneven slate, sparse grass and copper leaves between the roots.
shader = slate.node_tree.nodes["Principled BSDF"]
shader.inputs["Roughness"].default_value = 0.43
shader.inputs["Metallic"].default_value = 0.12
bump = slate.node_tree.nodes.new("ShaderNodeBump")
bump.inputs["Strength"].default_value = 0.43
bump.inputs["Distance"].default_value = 0.069
tex = slate.node_tree.nodes.new("ShaderNodeTexNoise")
tex.inputs["Scale"].default_value = 22
tex.inputs["Detail"].default_value = 4
slate.node_tree.links.new(
    slate.node_tree.nodes.get("Texture Coordinate").outputs["Object"], tex.inputs[0]
)
slate.node_tree.links.new(tex.outputs[0], bump.inputs["Height"])
slate.node_tree.links.new(bump.outputs[0], shader.inputs["Normal"])
leaves = mat("Copper", (0.32, 0.093, 0.022), 0.104, 0.12)
grass = mat("Black grass", (0.014, 0.061, 0.067), 0.16)
for kind in range(2):
    vs, fs = [], []
    for i in range(2100 if kind else 5700):
        p = V((rng.uniform(-13, 16), rng.uniform(-8, 10), -0.008))
        if abs(p.y) < 1.26 and not kind:
            continue
        w = rng.uniform(0.01, 0.033)
        tall = rng.uniform(0.063, 0.42) * min(1, abs(p.y) * 0.19)
        for j in range(1 if kind else 6):
            side = polar(rng.random() * tau, w)
            ext = polar(rng.random() * tau, w * 3)
            idx = len(vs)
            if kind:
                vs.extend(
                    [
                        p - ext,
                        p + side + Z * 0.003,
                        p + Z * w * 0.61,
                        p + ext + Z * w,
                        p - side,
                    ]
                )
                fs.extend(
                    [
                        (idx, idx + 1, idx + 2, idx + 4),
                        (idx + 2, idx + 1, idx + 3, idx + 4),
                    ]
                )
            else:
                vs.extend(
                    [p - side, p + side, p + ext * 1.52 + Z * tall * rng.random()]
                )
                fs.append((idx, idx + 1, idx + 2))
    link("Undergrowth", geometry("Leaves", vs, fs, leaves if kind else grass))
# A real disc and glowing rim above the trees.
halo = mat("Penumbral light", (0.79, 0.60, 1), 5)
moonpos = V((15.4, 32, 13.6))
disc = geometry(
    "Dark sun",
    [polar(i * tau / 96, 4.33) for i in range(96)],
    [tuple(range(96))],
    mat("Occultation", (0.009, 0.008, 0.044), 1),
)
moon = link("Eclipse in sky", disc, moonpos)
moon.rotation_euler = (-moonpos).to_track_quat("Z", "Y").to_euler()
for radius, width in [(4.34, 0.085), (4.47, 0.016), (4.74, 0.006)]:
    ring(Z * 0.01, radius, halo, width, moon)
for i in range(10):
    a = rng.uniform(0, tau)
    a0 = polar(a, 4.33)
    path(
        "Corona",
        [(*a0, 1), (*polar(a + 0.014, 4.56 + rng.random() * 0.3), 0.01)],
        halo,
        0.043,
        parent=moon,
    )
# Pale rim on the hood, warm edge on the moving hand and pockets of amber.
for n, power, color, pos in [
    ("Key", 340, (0.96, 0.76, 0.71), (3.7, -4, 4.6)),
    ("Rim", 1140, (0.30, 0.58, 1), (-1.6, 2.9, 3.8)),
    ("Fill", 205, (0.69, 0.29, 1), (-3.5, -2.2, 2.4)),
]:
    o = objects[n]
    o.location = pos
    o.rotation_euler = (
        (V((0, 0, 1.38)) - o.location).to_track_quat("-Z", "Y").to_euler()
    )
    o.data.energy = power
    o.data.color = color
    o.data.size = 2.14
for x in [-8, -4, 1.8, 5.8, 11]:
    point(V((x, 3, 2.3)), 184, (0.14, 0.42, 1), 1.8)
for i in range(16):
    loc = V((rng.uniform(-10, 15), rng.uniform(3.8, 7.9), rng.uniform(0.23, 1.73)))
    point(loc, 35, (1, 0.22, 0.018), 0.44)
    for j in range(6):
        ob = link(
            "Firefly",
            gem(sun, 4),
            loc + polar(j, 0.36 * rng.random(), rng.uniform(-0.27, 0.37)),
        )
        ob.scale = V((1, 1, 1.31)) * rng.uniform(0.008, 0.025)


# Follow a sprint in world space. Cut on the foot plant into the first draw.
key(frame, "rotation_euler", 111, (0, 0, 0))
key(frame, "location", 111, (0, 0, 0))
for f in range(112, 175):
    run = f <= 172
    key(frame, "rotation_euler", f, (0, 0, pi / 2 if run else 0))
    key(frame, "location", f, X * ((f - 172) * 3.7 / 24 if run else 0))
for i in range(6):
    f = 120 + i * 10
    shower(V(((f - 172) * 3.7 / 24 - 0.24, -0.05, 0.085)), f, 6, goldchip, 0.38)
# An incoming ember grazes the vacated position during Hunter's Step.
for i in (0, 1):
    start = 300 + i * 4
    bolt = window(link("Hunting ember", gem(sun)), start, start + 14)
    bolt.scale = (0.055, 0.046, 0.65)
    ray = V((-2.94, 6.65, -1.82))
    bolt.rotation_euler = ray.to_track_quat("Z", "Y").to_euler()
    for k in range(15):
        pt = V((2.86, -5.12, 1.92)) + ray * (k / 14) + V((i * 0.31, 0, i * 0.1))
        key(bolt, "location", start + k, pt)
    shower(pt, start + 14, 13, goldchip, 0.62)
    pulse(pt, start + 14, 136, 7, (1, 0.16, 0.025))
shower(V((0.65, -0.1, 0.046)), 495, 10, goldchip, 0.28)
pulse(V((0.65, -0.22, 1.89)), 518, 93, 9)
# Drift of ember-coloured ash catching the wind between camera and canopy.
fleck = geometry(
    "Falling leaf",
    [(-0.026, 0, 0), (0, 0.009, 0.016), (0.054, 0, 0.011), (0, -0.01, 0.008)],
    [(0, 1, 2, 3)],
    leaves,
)
for i in range(137):
    ob = link("Ash", fleck)
    pos = V((rng.uniform(-8, 12), rng.uniform(-2.7, 4), rng.uniform(0.2, 5)))
    for f in (1, 128, 222, 319, 418, 540, 600):
        t = f / 37
        key(
            ob,
            "location",
            f,
            pos + V((sin(t + i), cos(0.83 * t + i), 0.57 * sin(0.33 * t + i))),
        )
        key(ob, "rotation_euler", f, (t * 3 + i, i + t * 1.55, t * 1.24))
# Light on the string, peaking as the archer expands through the click.
for f in [201, 246, 370, 425]:
    pulse(V((0.27, -0.57, 1.84)), f - 1, 19, 6)
# A shallow depth of field is most useful on the anchor, where
# the focus moves from the bow grip back to the drawing fingers.
cam.animation_data_clear()
cam.data.animation_data_clear()
cam.data.type = "PERSP"
cam.rotation_mode = "QUATERNION"
cam.data.dof.use_dof = True
cam.data.dof.aperture_blades = 8
cam.data.sensor_width = 36
scene.timeline_markers.clear()


boundaries = set()


def take(label, first, last, a, b):
    boundaries.update((first, last))
    scene.timeline_markers.new(label, frame=first)
    for f in range(first, last + 1):
        u = (f - first) / (last - first)
        t = 0.68 * u + 0.32 * ease(u)
        center, off = V(a[0]).lerp(V(b[0]), t), V(a[1]).lerp(V(b[1]), t)
        width, iris, bank, depth = [x + (y - x) * t for x, y in zip(a[2:], b[2:])]
        if 113 <= f <= 172:
            center.x += (f - 172) * 3.7 / 24
            center.z += 0.024 * sin(f * pi / 5)
        if 300 <= f <= 329:
            center.x += 5 * ease((f - 304) / 18)
        for hit in [211, 265, 321, 385, 449, 538, 574]:
            age = f - hit
            if 0 <= age <= 7:
                center.z += 0.048 * sin(2.6 * age) * (0.67**age)
        rot = (-off).to_track_quat("-Z", "Y") @ Quaternion(Z, bank)
        if cam.rotation_quaternion.dot(rot) < 0:
            rot.negate()
        # Do not expose either neighbouring camera position across a cut.
        key(r, "motion_blur_shutter", f, 0.001 if f in (first, last) else 0.18)
        key(cam, "location", f, center + off)
        key(cam, "rotation_quaternion", f, rot)
        key(cam.data, "lens", f, 36 * off.length / width)
        key(cam.data.dof, "focus_distance", f, off.length + depth)
        key(cam.data.dof, "aperture_fstop", f, max(1.0, iris * 0.46))


take(
    "Stride",
    113,
    129,
    ((0.13, 0, 0.32), (0.48, -2, -0.20), 1.94, 2.9, -0.045, 0),
    ((0.28, 0, 0.49), (-0.22, -2, -0.29), 2.57, 3.5, 0.026, 0),
)
take(
    "Pursuit",
    130,
    172,
    ((0.56, 0, 1.03), (1.87, -4.9, -0.64), 5.62, 2.6, 0.045, 0),
    ((0.49, 0, 1.46), (2.23, -2.65, -0.27), 3.14, 2.7, -0.047, -0.02),
)
take(
    "Nock",
    173,
    186,
    ((0.24, -0.32, 1.23), (1.24, -2.1, 0.39), 1.72, 4, 0.062, 0),
    ((0.22, -0.34, 1.47), (0.5, -2.2, 0.27), 1.69, 3, 0.031, 0),
)
take(
    "Anchor",
    187,
    203,
    ((0.36, -0.24, 1.78), (2.22, -3, 0.38), 2.21, 3.6, -0.05, -0.16),
    ((0.321, -0.20, 1.826), (1.63, -3, 0.14), 2.17, 4.8, 0, 0.045),
)
take(
    "Through",
    204,
    220,
    ((1.95, -0.3, 1.75), (-1.1, -2, -0.21), 3.45, 3.8, 0.08, 0),
    ((4.58, -0.76, 1.56), (-1.09, -2.65, 0.15), 4.21, 3.8, -0.04, 0),
)
take(
    "Sweep",
    221,
    248,
    ((0.16, 0, 1.23), (2.6, -3.34, 1.43), 4.41, 3, -0.14, 0),
    ((0.31, -0.24, 1.65), (-1.47, -3.53, 1.23), 3.17, 4.8, 0.087, 0),
)
take(
    "Volley",
    249,
    281,
    ((3.07, -0.61, 1.58), (-4.41, -2.27, 0.66), 8.1, 5.6, 0.05, -1.3),
    ((5.62, -0.92, 1.35), (-6.65, -1.66, 2.71), 10.57, 5.6, -0.035, 0),
)
take(
    "Sidestep",
    300,
    329,
    ((0.29, -0.16, 1.16), (1.79, -5.17, 1.23), 5.8, 3.3, 0.02, 0),
    ((-0.64, 0, 1.03), (-1.83, -4.94, 0.27), 6.56, 3.4, 0.096, 0),
)
take(
    "Twins",
    341,
    372,
    ((0.22, -0.17, 1.4), (-0.52, -3.37, 0.37), 3.94, 3, 0, 0),
    ((0.34, -0.28, 1.79), (1.37, -3.63, 0.32), 2.01, 3.9, -0.044, -0.16),
)
take(
    "Split",
    373,
    396,
    ((1.69, -0.43, 1.79), (-2.47, -1.6, 0.53), 3.86, 3.8, 0.061, 0),
    ((4.53, -0.71, 1.49), (-2.74, -2.19, 0.48), 4.93, 5.6, -0.076, 0),
)
take(
    "Barb",
    397,
    427,
    ((0.22, -0.26, 1.18), (2, -4.02, -0.13), 4.81, 3.3, -0.13, 0),
    ((0.22, -0.19, 1.64), (3.29, -1.43, 0.3), 2.09, 4.8, 0.028, -0.26),
)
take(
    "Pursue the arrow",
    428,
    445,
    ((1.75, -0.37, 1.64), (-1.06, -2.62, 0.17), 3.12, 4, 0.075, 0),
    ((8, -1.03, 1.29), (-1.99, -1.44, 0.12), 3.51, 5.6, -0.039, 0),
)
take(
    "Pin",
    446,
    480,
    ((8.25, -1.18, 1.02), (-0.5, -3.42, 2.63), 4.78, 4.9, 0.17, 0),
    ((8.22, -1.18, 0.65), (1.01, -4.7, 3.97), 6.77, 5.6, -0.09, 0),
)
take(
    "Plant",
    481,
    497,
    ((0.27, -0.01, 1.1), (2.21, -4.67, 0.61), 5.44, 3.6, -0.04, 0),
    ((0.15, -0.13, 1.04), (1.14, -4.38, -0.46), 5.17, 3.4, 0.046, 0),
)
take(
    "To the sky",
    498,
    522,
    ((0.21, -0.16, 1.12), (1.1, -4.64, -0.39), 5.34, 3, 0.048, 0),
    ((0.074, -0.13, 1.29), (-1.32, -4.36, -0.74), 6.35, 2.8, -0.044, 0),
)
take(
    "Ascension",
    523,
    529,
    ((0.63, -0.22, 2.28), (-1.1, -3, -1.26), 4.95, 3, 0.043, 0),
    ((3.02, -0.8, 6.73), (-0.32, -3.65, -2.94), 7.4, 2.9, -0.117, 0),
)
take(
    "Eclipse",
    530,
    554,
    ((5.82, -0.82, 1.34), (-6.35, -7.21, 2.26), 14.13, 4, 0.091, 0),
    ((6.28, -0.76, 1.23), (-4.19, -8.51, 4.81), 15.34, 4.5, -0.041, 0),
)
take(
    "Rain",
    555,
    600,
    ((6.43, -0.94, 0.45), (-3.2, -8.32, 6.46), 16.28, 4.8, -0.04, 0),
    ((6.07, -0.85, 0.7), (2, -8.44, 11.21), 19.02, 5.8, 0.016, 0),
)
take(
    "Still",
    1,
    48,
    ((0.53, -0.02, 1.82), (2.74, -2.55, -0.27), 2.79, 3.4, 0.036, 0.21),
    ((0.50, -0.10, 1.962), (2.37, -2.77, -0.09), 2.04, 3.9, 0, 0.19),
)

if "--save" in sys.argv:
    scene.frame_set(199)
    bpy.ops.wm.save_as_mainfile(
        filepath=str(base / "Ashvyn-eclipse.blend"), compress=True
    )
elif "--test" in sys.argv:
    r.resolution_percentage = 48
    scene.cycles.samples = 4
    for n in sys.argv[sys.argv.index("--test") + 1 :]:
        scene.frame_set(int(n))
        r.filepath = str(folder / f"shot_{n}.png")
        bpy.ops.render.render(write_still=True)
else:
    if "--frames" in sys.argv:
        cuts = [(*map(int, sys.argv[sys.argv.index("--frames") + 1 :][:2]), "Detail")]
    else:
        cuts = CUTS
    if "--edges" not in sys.argv:
        for first, last, title in cuts:
            scene.frame_start, scene.frame_end = first, last
            bpy.ops.render.render(animation=True)
    # A camera cut can span many metres between two adjacent frames.
    # Even a narrow shutter can smear the focus pull at these boundaries.
    r.use_motion_blur = False
    for f in sorted(boundaries):
        if any(first <= f <= last for first, last, _ in cuts):
            scene.frame_set(f)
            r.filepath = str(folder / f"take_{f:04d}.png")
            bpy.ops.render.render(write_still=True)
