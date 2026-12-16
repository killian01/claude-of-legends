"""Model the Orchard cedars in Blender. Only the planting sites come from the old forest."""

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


def cedar(kind):
    points, faces, paint = [], [], []
    low, mid, high = map(
        rgb,
        [
            ("103545", "167071", "59b99b"),
            ("14334b", "23627a", "63a89c"),
            ("133b3b", "317354", "7eb677"),
            ("14314a", "1c576d", "5b99ac"),
            ("0e3441", "197576", "6cc698"),
            ("0c3339", "21615b", "6bbd8c"),
        ][kind],
    )

    def vertex(p, col):
        points.append(tuple(p))
        paint.append((*col, 1))
        return len(points) - 1

    def courses(rows):
        faces.append(rows[0][::-1])
        for a, b in zip(rows, rows[1:]):
            for i in range(len(a)):
                faces.append((a[i - 1], a[i], b[i], b[i - 1]))
        faces.append(rows[-1])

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

    broad = kind in (2, 4, 5)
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
    mesh = bpy.data.meshes.new(f"cedar_{kind}")
    mesh.from_pydata(points, [], faces)
    assert not mesh.validate()
    attr = mesh.color_attributes.new(name="Boughs", type="BYTE_COLOR", domain="POINT")
    for corner, col in zip(attr.data, paint):
        corner.color = col
    mesh.color_attributes.active_color = attr
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    mesh.update()
    return mesh


sites = json.loads((WORK / "anchors.json").read_text())["trees"]
assert len(sites) == 458
models = [cedar(i) for i in range(6)]
parents = []
for mesh in models:
    group = bpy.data.objects.new(mesh.name + "_group", None)
    scene.collection.objects.link(group)
    parents.append(group)
for x, y, floor, top in sites:
    variant = rng.randrange(len(models))
    tree = bpy.data.objects.new("Cedar", models[variant])
    scene.collection.objects.link(tree)
    tree.parent = parents[variant]
    tree.location = (x, y, 0.07)
    tree.rotation_euler.z = rng.random() * tau
    height = (top - floor) * 0.44 + 0.24
    width = rng.uniform(0.79, 1.05) * (0.58 + 0.42 * height)
    tree.scale = (width, width * rng.uniform(0.89, 1.14), height)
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
