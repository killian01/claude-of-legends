"""Common Blender tools for small articulated models and spell ornaments."""

import base64
import json
import math
import struct
from pathlib import Path

import bpy


bpy.ops.wm.read_factory_settings(use_empty=True)
ROOT = Path.cwd()
OUT = ROOT / "art_src/orchard-cast"
OUT.mkdir(exist_ok=True, parents=True)
DATA = ROOT / "src/render/figures"
DATA.mkdir(exist_ok=True, parents=True)
pi = math.pi
sin, cos = math.sin, math.cos
TEAM, DARK, LIGHT = "cloth", "lining", "silk"
NAVY, INK, SLATE = "21324a", "10182c", "455979"
GOLD, BRASS, RIM, IVORY = "eeb349", "8a492b", "ffe597", "fff6d8"
AQUA, JADE, DEEP, MINT = "95ffe7", "278879", "0e3949", "57c8aa"
PURPLE, LILAC, PEARL = "6536ae", "c067ff", "ffe7ff"
swatch = {TEAM: "467acb", DARK: "243e81", LIGHT: "79c6ff"}
colors = []

models = {}
groups = ["Torso", "Step A", "Step B", "Hand A", "Hand B", "Head", "Tail"]
verts, faces, joints, paint = [], [], [], []


def point(pos, tint, joint):
    if tint not in colors:
        colors.append(tint)
    paint.append(colors.index(tint))
    joints.append(joint)
    verts.append(tuple(pos))


def loft(sections, hues, n=8, joint=0, angle=0, power=1):
    """Closed cross sections along the spine of a shell, petal or horn."""
    start = len(verts)
    if isinstance(hues, str):
        hues = [hues] * len(sections)
    assert len(hues) == len(sections)
    for k, ((x, y, z, w, d), hue) in enumerate(zip(sections, hues)):
        for j in range(n):
            a = (j + 0.5) * 2 * pi / n + angle
            u, v = cos(a), sin(a)
            point(
                (
                    x + w * math.copysign(abs(u) ** power, u),
                    y,
                    z + d * math.copysign(abs(v) ** power, v),
                ),
                hue,
                joint,
            )
        if k:
            b = start + (k - 1) * n
            for j in range(n):
                i, h = b + j, b + (j + 1) % n
                faces.append((i, i + n, h + n, h))
    end = start + (len(sections) - 1) * n
    faces.append(tuple(range(start, start + n)))
    faces.append(tuple(reversed(range(end, end + n))))


def pebble(x, y, z, w, h, d, c, j=0, n=7):
    loft(
        [
            (x, y - h, z, 0.46 * w, 0.45 * d),
            (x, y - 0.18 * h, z, w, d),
            (x, y + 0.56 * h, z, 0.88 * w, 0.87 * d),
            (x, y + h, z, 0.39 * w, 0.37 * d),
        ],
        c,
        n,
        j,
    )


def bud(a, b, w, d, color, j=0, n=5, bend=0):
    x, y, z = a
    xx, yy, zz = b
    loft(
        [
            (x, y, z, w * 0.55, d * 0.5),
            (0.7 * x + 0.3 * xx, 0.7 * y + 0.3 * yy, z * 0.7 + zz * 0.3 + bend, w, d),
            (xx, yy, zz, 0.008, 0.008),
        ],
        color,
        n,
        j,
    )


def gem(x, y, z, w, h, c, j=0):
    bud((x, y - h, z), (x, y + h, z), w, w * 0.66, c, j, 5, w * 0.18)


def save(name, offset):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x, -z, y) for x, y, z in verts], [], faces)
    assert not mesh.validate(), name
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = offset
    for i, group in enumerate(groups):
        indices = [k for k, g in enumerate(joints) if g == i]
        if indices:
            obj.vertex_groups.new(name=group).add(indices, 1, "REPLACE")
    attr = mesh.color_attributes.new(name="Paint", type="BYTE_COLOR", domain="POINT")
    for i, shade in enumerate(paint):
        h = swatch.get(colors[shade], colors[shade])
        attr.data[i].color_srgb = tuple(int(h[k : k + 2], 16) / 255 for k in (0, 2, 4)) + (1,)
    mat = bpy.data.materials.new(name + " • Paint")
    mat.use_nodes = True
    node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    node.layer_name = "Paint"
    mat.node_tree.links.new(
        node.outputs["Color"], mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"]
    )
    mesh.materials.append(mat)
    mesh.calc_loop_triangles()
    # Read Blender's triangulation back. Positions in mm, palette, group, then uint16 indices.
    points = b"".join(
        struct.pack(
            "<hhhBB",
            round(v.co.x * 1000),
            round(v.co.z * 1000),
            round(-v.co.y * 1000),
            paint[i],
            joints[i],
        )
        for i, v in enumerate(mesh.vertices)
    )
    tris = b"".join(struct.pack("<HHH", *f.vertices) for f in mesh.loop_triangles)
    models[name] = [base64.b64encode(b).decode() for b in (points, tris)]
    print(name, len(verts), len(tris) // 6, "triangles")
    for a in (verts, faces, joints, paint):
        a.clear()


def finish(path):
    (DATA / path).write_text(json.dumps({"palette": colors, "models": models}, indent=2) + "\n")
    colors.clear()
    models.clear()
