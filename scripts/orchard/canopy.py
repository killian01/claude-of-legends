"""Model the Orchard forest in Blender. Only planting sites come from the old forest."""

import json
import math
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

WORK = Path("art_src/star-orchard").resolve()
OUTPUT = Path("src/render/orchard/cedars.glb").resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
up = Vector((0, 0, 1))
tau = math.tau
rng = Random(83913)


def radial(a):
    return Vector((math.cos(a), math.sin(a), 0))


def rgb(color):
    return Vector(tuple((c / 255) ** 2.2 for c in bytes.fromhex(color)))


class Model:
    def __init__(self):
        self.points, self.faces, self.paint = [], [], []

    def vertex(self, point, color):
        self.points.append(tuple(point))
        self.paint.append((*color, 1))
        return len(self.points) - 1

    def courses(self, rows):
        self.faces.append(rows[0][::-1])
        for a, b in zip(rows, rows[1:]):
            for i in range(len(a)):
                self.faces.append((a[i - 1], a[i], b[i], b[i - 1]))
        self.faces.append(rows[-1])

    def mesh(self, name, smooth=True):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        assert not mesh.validate()
        attr = mesh.color_attributes.new(
            name="Boughs", type="BYTE_COLOR", domain="POINT"
        )
        for corner, col in zip(attr.data, self.paint):
            corner.color = col
        mesh.color_attributes.active_color = attr
        for polygon in mesh.polygons:
            polygon.use_smooth = smooth
        mesh.update()
        return mesh


def cedar(kind):
    tree = Model()
    vertex, faces, courses = tree.vertex, tree.faces, tree.courses
    low, mid, high = map(
        rgb,
        [
            ("103545", "167071", "59b99b"),
            ("14334b", "23627a", "63a89c"),
            ("133b3b", "317354", "7eb677"),
        ][kind],
    )

    # Trunk and buttressed roots follow a gentle bend up through the crown.
    bend = radial(rng.random() * tau) * rng.uniform(0.09, 0.26)
    bark = rgb("775140")

    def axis(h):
        return bend * (max(h, 0) / 4) ** 1.7 + up * h

    courses(
        [
            [
                vertex(
                    axis(h) + radial(i * tau / 8) * r * (1.15 if i % 2 else 0.86),
                    bark * (0.61 + (0.36 if i % 2 else 0)),
                )
                for i in range(8)
            ]
            for h, r in [
                (-0.06, 0.40),
                (0.21, 0.26),
                (0.68, 0.178),
                (1.72, 0.13),
                (3.46, 0.048),
            ]
        ]
    )
    for i in range(5):
        d = radial(tau * i / 5)
        courses(
            [
                [
                    vertex(axis(h) + d * x + radial(a * tau / 5) * r, bark * 0.69)
                    for a in range(5)
                ]
                for h, x, r in [(0, 0.46, 0.115), (0.17, 0.21, 0.156), (0.56, 0, 0.115)]
            ]
        )

    # Each whorl has its own leaning sprays. The undersides are cool,
    # with a broken, light-catching edge on the newest growth.
    def spray(origin, d, rise, width, lean, light, n):
        normal = Vector((-d.y, d.x, 0))
        start = rng.random() * tau
        angles = [start + (i + rng.uniform(-0.17, 0.17)) * tau / n for i in range(n)]
        sizes = [rng.uniform(0.80, 1.14) for _ in angles]
        rows = []
        for f, span, col in [
            (0, 0.35, low * 0.69),
            (0.19, 1, mid * 0.68),
            (0.52, 0.94, mid),
            (0.81, 0.62, mid.lerp(high, 0.56)),
            (1, 0.19, high),
        ]:
            row = []
            for j, a in enumerate(angles):
                tooth = (j % 2 - 0.5) * (0.23 if f == 0.19 else 0.114)
                v = (d * math.cos(a) + normal * math.sin(a) * 0.88) * sizes[j]
                q = (
                    origin
                    + up * (rise * (f + tooth + rng.uniform(-0.052, 0.052)))
                    + d * (lean * f)
                    + v * width * span
                )
                row.append(vertex(q, col * light * rng.uniform(0.78, 1.22)))
            rows.append(row)
        courses(rows)

    broad = kind == 2
    for tier, (h, w, n) in enumerate(
        [(0.71, 0.66, 6), (1.58, 0.59, 5), (2.32, 0.49, 4)]
    ):
        for j in range(n):
            angle = (j + rng.uniform(-0.18, 0.18)) * tau / n + tier * 2.37
            d = radial(angle)
            width = w * rng.uniform(0.84, 1.13)
            origin = axis(h + rng.uniform(-0.31, 0.27)) + d * w * 0.89
            spray(
                origin,
                d,
                rng.uniform(0.83, 1.22) if broad else rng.uniform(0.98, 1.48),
                width,
                w * rng.uniform(0.04, 0.63),
                0.70 + tier * 0.18,
                7,
            )
        spray(axis(h - 0.04), radial(tier), 1.68, w * 1.12, 0.06, 0.7 + tier * 0.17, 8)
    spray(axis(2.67), radial(0.4 + kind), 1.21 if broad else 1.57, 0.69, 0.21, 1.12, 10)
    for i in range(3):
        d = radial(kind + i * tau / 3)
        spray(
            axis(2.98) + d * 0.25,
            d,
            0.89 if broad else 1.14,
            0.42,
            rng.uniform(0.11, 0.33),
            1.11,
            7,
        )
    # A fringe of smaller upward fans breaks the contour between the main whorls.
    for i in range(40):
        h = rng.uniform(1.06, 3.55)
        a = i * 2.39
        d = radial(a)
        cross = radial(a + math.pi * 0.5)
        reach = 1.27 - 0.18 * (h - 1)
        origin = axis(h) + d * (reach * 0.72)
        light = (0.72 + 0.1 * h) * rng.uniform(0.85, 1.11)
        tip = origin + d * rng.uniform(0.36, 0.6) + up * rng.uniform(0.27, 0.58)
        v = vertex(origin, mid * 0.57)
        w = vertex(tip, high * light)
        centre = origin.lerp(tip, 0.43)
        leaves = [
            vertex(centre + cross * x + (up - d) * y, mid * light)
            for x, y in [(0.22, 0), (0, 0.105), (-0.22, 0), (0, -0.074)]
        ]
        for j in range(4):
            faces.extend([(v, leaves[j], leaves[j - 1]), (w, leaves[j - 1], leaves[j])])
    return tree.mesh(f"cedar_{kind}")


def broadleaf(kind):
    tree = Model()
    dark, green, sun = map(
        rgb,
        [
            ("123a3a", "296549", "9fb969"),
            ("113a43", "206057", "7ab68a"),
            ("203738", "576738", "c6a05a"),
        ][kind],
    )
    bark = rgb("795844")
    # One low spreading crown, a taller bent trunk, and a forked copper beech.
    sway, spread, levels = [
        (0.18, 0.91, (1.40, 1.49, 1.69, 1.85, 2.08, 2.17, 2.41, 2.58)),
        (0.41, 0.75, (1.28, 1.52, 1.79, 2.15, 2.41, 2.54, 2.79, 3.18)),
        (-0.16, 0.88, (1.52, 1.64, 1.72, 1.99, 2.34, 2.57, 2.84, 2.96)),
    ][kind]

    def axis(z):
        return Vector(
            (sway * math.sin(z * 1.46) + 0.08 * z, 0.1 * math.sin(z * 2.7), z)
        )

    def limb(line, sides=5):
        tree.courses(
            [
                [
                    tree.vertex(
                        p + radial(i * tau / sides) * r * (1.15 if i % 2 else 0.91),
                        bark * (0.4 + 0.1 * p.z + 0.39 * (i % 2)),
                    )
                    for i in range(sides)
                ]
                for p, r in line
            ]
        )

    limb(
        [
            (axis(z), r)
            for z, r in [
                (-0.12, 0.42),
                (0.24, 0.32),
                (0.62, 0.23),
                (1.05, 0.207),
                (1.46, 0.163),
                (1.96, 0.14),
                (2.38, 0.096),
                (levels[-1], 0.062),
            ]
        ],
        8,
    )
    for i in range(5):
        a = i * tau / 5
        limb(
            [
                (radial(a) * rng.uniform(0.65, 0.94) - up * 0.08, 0.105),
                (radial(a + 0.2) * 0.39 + up * 0.13, 0.169),
                (axis(0.48) + radial(a) * 0.12, 0.158),
                (axis(0.83), 0.105),
            ]
        )

    def tuft(center, angle, width, depth, light, sides):
        # A scalloped rim with a cool undercut and a warm, tilted upper plane.
        directions = [
            radial(angle + i * tau / sides) * rng.uniform(0.78, 1.22)
            for i in range(sides)
        ]
        tree.courses(
            [
                [
                    tree.vertex(
                        center
                        + d * width * w
                        + up * depth * (z + 0.34 * d.x + rng.uniform(-0.21, 0.21)),
                        col * light * rng.uniform(0.65, 1.24),
                    )
                    for d in directions
                ]
                for w, z, col in [
                    (0.49, -0.82, dark * 0.62),
                    (1, -0.16, green * 0.62),
                    (0.77, 0.47, green.lerp(sun, 0.22)),
                    (0.35, 0.81, sun * 0.81),
                ]
            ]
        )
        # Folded leaves project from the rim in the direction of growth.
        for i, d in enumerate(directions):
            if sides == 5 and i == 0:
                continue
            side = Vector((-d.y, d.x, 0)) * 0.23 * width
            start = (
                center
                + d * width * 0.44
                + up * depth * (0.34 * d.x + (0.02 if i % 2 else 0.48))
            )
            end = (
                start
                + d * width * rng.uniform(0.73, 1.02)
                + up * depth * rng.uniform(-0.41, 0.19)
            )
            mid = start.lerp(end, 0.49)
            v = tree.vertex(start, green * 0.71 * light)
            w = tree.vertex(end, green.lerp(sun, 0.47) * light)
            ridge = tree.vertex(mid + up * width * 0.154, sun * light)
            left = tree.vertex(mid - side, green * light)
            right = tree.vertex(mid + side, green.lerp(sun, 0.28) * light)
            tree.faces.extend(
                [
                    (v, left, ridge),
                    (ridge, left, w),
                    (v, ridge, right),
                    (ridge, w, right),
                ]
            )

    for i, z in enumerate(levels):
        a = i * 2.4 + kind
        d = radial(a)
        arm = spread * (1 - 0.055 * i) if i < 7 else 0.11
        if kind == 2 and i >= 6:
            d, arm = radial((i - 6) * math.pi), 0.53
        joint = axis(z * 0.50)
        end = axis(z) + d * arm
        elbow = joint.lerp(end, 0.6) - up * 0.14 + radial(a + 0.8) * 0.16
        limb([(joint, 0.132), (elbow, 0.089), (end, 0.055)])
        width = rng.uniform(0.56, 0.71)
        height = width * (0.47, 0.63, 0.54)[kind]
        light = 0.52 + 0.082 * i
        tuft(end, a, width, height, light, 6)
        for side in (-1, 1):
            tip = (
                end
                + radial(a + side * 1.22) * width * 0.79
                + up * height * rng.uniform(-0.41, 0.21)
            )
            tuft(
                tip,
                a + side,
                width * 0.68,
                height * 0.71,
                light * rng.uniform(0.73, 1.03),
                5,
            )
    return tree.mesh(f"broadleaf_{kind}")


def ledge(kind):
    """Split slate shoulders, rising from the soil beside the tallest stone."""
    rock = Model()
    weather = Random(215 + kind)
    slate, shadow, moss = map(rgb, ("435268", "172638", "677c39"))

    # The long axis points away from the iron stake in the cleft.
    def slab(x, y, width, length, height, tilt, lichen):
        rim = [
            (-0.91, -0.36),
            (-0.29, -1),
            (0.74, -0.83),
            (1, 0.37),
            (0.32, 1),
            (-0.86, 0.72),
        ]
        rows = []
        for z, size, color in [
            (-0.08, 1.08, shadow),
            (0.54, 1, slate * 0.85),
            (0.61, 0.88, shadow),
            (0.65, 0.99, slate),
            (0.93, 0.82, slate * 1.14),
            (1, 0.68, slate * 1.43),
        ]:
            row = []
            for i, (u, v) in enumerate(rim):
                h = z * (height + 0.23 * u + tilt * v)
                p = (
                    x + u * width * size - z * 0.046,
                    y + v * length * size + z * 0.075,
                    h,
                )
                tint = color * weather.uniform(0.68, 1.22)
                if z >= 0.93 and i in lichen:
                    tint = moss * weather.uniform(0.58, 1.18)
                row.append(rock.vertex(p, tint))
            rows.append(row)
        rock.courses(rows)

    if kind == 0:
        slab(0.63, -0.12, 0.62, 0.65, 3.01, 0.29, (0, 1, 2, 3))
        slab(0.62, 0.67, 0.53, 0.44, 2.23, 0.21, (2, 3))
        slab(1.09, 0.12, 0.43, 0.52, 1.18, 0.14, (3, 4, 5))
    else:
        slab(0.44, 0.45, 0.58, 0.50, 3.27, -0.23, (0, 4, 5))
        slab(0.76, -0.38, 0.58, 0.56, 2.53, -0.25, (0, 1, 2))
        slab(0.21, -0.91, 0.54, 0.43, 1.42, -0.15, (1, 2, 3, 4))
    assert max(math.hypot(x, y) for x, y, _ in rock.points) <= 1.65
    return rock.mesh(f"ledge_{kind}", smooth=False)


def instance_group(mesh):
    group = bpy.data.objects.new(mesh.name + "_group", None)
    scene.collection.objects.link(group)
    return group


records = json.loads((WORK / "anchors.json").read_text())
sites = records["trees"]
assert len(sites) == 458
models = [cedar(i) for i in range(3)] + [broadleaf(i) for i in range(3)]
parents = [instance_group(mesh) for mesh in models]
# Geometry tweaks must not reshuffle the groves.
planting = Random(83943)
for x, y, floor, top in sites:
    # Short trees line the clearings. Tighter stands keep narrow conifers.
    spacing = min(math.hypot(u - x, v - y) for u, v, _, _ in sites if (x, y) != (u, v))
    height = (top - floor) * 0.44 + 0.24
    grove = math.sin(x * 0.29 + y * 0.19) * math.cos(y * 0.32 - x * 0.14)
    leafy = spacing > 1.31 and planting.random() < 0.61 + 0.33 * grove - 0.63 * (
        height - 0.92
    )
    if leafy:
        variant = 5 if grove > 0.54 else 3 if grove > -0.16 else 4
    else:
        variant = planting.choice((0, 1, 1, 2) if grove < 0 else (0, 0, 1, 2, 2))
    tree = bpy.data.objects.new("Broadleaf" if leafy else "Cedar", models[variant])
    scene.collection.objects.link(tree)
    tree.parent = parents[variant]
    tree.location = (x, y, 0.07)
    tree.rotation_euler.z = planting.random() * tau
    width = planting.uniform(0.79, 1.05) * (0.58 + 0.42 * height)
    if leafy:
        width *= 0.86
        height = 0.54 + height * 0.46
    elif spacing < 1.6:
        width *= 0.84
    tree.scale = (width, width * planting.uniform(0.89, 1.14), height)

rocks = [ledge(0), ledge(1)]
shoulders = [instance_group(mesh) for mesh in rocks]
for (x, y, high), (u, v, _), *_ in records["ledges"]:
    variant = planting.randrange(len(rocks))
    rock = bpy.data.objects.new("Ledge", rocks[variant])
    scene.collection.objects.link(rock)
    rock.parent = shoulders[variant]
    rock.location = (x, y, 0.07)
    rock.rotation_euler.z = math.atan2(y - v, x - u) + planting.uniform(-0.45, 0.45)
    rock.scale = (planting.uniform(0.81, 1), planting.uniform(0.78, 1), high / 3.15)

bpy.ops.wm.save_as_mainfile(filepath=str(WORK / "Cedars.blend"), compress=True)
bpy.ops.export_scene.gltf(
    filepath=str(OUTPUT),
    export_format="GLB",
    export_yup=True,
    export_animations=False,
    export_gpu_instances=True,
    export_vertex_color="ACTIVE",
    export_materials="NONE",
)
