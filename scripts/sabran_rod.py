"""Sounding Rod, turned about +Z with the grasp at the origin. Linear colours."""

from math import cos, sin, pi, tau
import bpy
import numpy as np
from mathutils import Matrix, Vector
from build_sabran_body import material, object_mesh
from sabran_rig import joints

OAK = (0.044, 0.028, 0.021)
IRON = (0.092, 0.106, 0.124)
EDGE = (0.32, 0.35, 0.37)
RUST = (0.205, 0.134, 0.072)
DARK = (0.029, 0.034, 0.044)
GLINT = (0.025, 0.53, 1.0)


class Metal:
    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def section(self, points, color, prev=None):
        k = len(self.v)
        for i, p in enumerate(points):
            self.v.append(p)
            shade = 0.72 + 0.18 * cos(i * 2.7) + 0.15 * sin(i * 10 + k * 0.3)
            self.c.append([shade * x for x in color] + [1])
            if prev is not None:
                j = (i + 1) % len(points)
                self.f.extend([(prev + i, prev + j, k + j), (prev + i, k + j, k + i)])
        return k

    def turn(self, rows, n=10):
        prev = None
        for z, r, col in rows:
            prev = self.section(
                [(r * cos(i * tau / n), r * sin(i * tau / n), z) for i in range(n)], col, prev
            )

    def wire(self, path, r, c, n=5):
        prev = None
        path = list(map(Vector, path))
        for i, p in enumerate(path):
            d = (path[min(len(path) - 1, i + 1)] - path[max(i - 1, 0)]).normalized()
            a = d.cross(Vector((0, 0, 1)))
            if a.length < 0.05:
                a = Vector((1, 0, 0))
            a.normalize()
            b = d.cross(a)
            prev = self.section(
                [p + r * (a * cos(j * tau / n) + b * sin(j * tau / n)) for j in range(n)], c, prev
            )

    def make(self, name, glow=False, paint=True, smooth=True):
        mat = material(name, (1, 1, 1) if paint else GLINT)
        obj = object_mesh(name, self.v, self.f, mat, smooth=smooth)
        if paint:
            layer = obj.data.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
            layer.data.foreach_set("color", np.array(self.c, dtype="f").ravel())
            node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
            node.layer_name = "Color"
            mat.node_tree.links.new(
                node.outputs["Color"], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"]
            )
        if glow:
            shader = mat.node_tree.nodes["Principled BSDF"]
            shader.inputs["Emission Color"].default_value = (0.01, 0.31, 1, 1)
            shader.inputs["Emission Strength"].default_value = 1.5
        print("PART", name, len(self.f))
        return obj


def circle(angle, r, z):
    return r * cos(angle), r * sin(angle), z


def make_rod():
    oak = Metal()
    oak.turn(
        [
            (-655, 0.1, EDGE),
            (-653, 8, EDGE),
            (-648, 13, EDGE),
            (-621, 10, IRON),
            (-597, 12, IRON),
            (-593, 14, EDGE),
            (-589, 14, DARK),
            (-587, 10, OAK),
            (-537, 9, OAK),
            (-383, 8, OAK),
            (-169, 10, OAK),
            (-164, 12, IRON),
            (-159, 11, RUST),
            (-155, 10, DARK),
            (66, 10, DARK),
            (70, 13, RUST),
            (74, 13, IRON),
            (79, 10, OAK),
            (184, 11, OAK),
            (186, 15, IRON),
            (195, 12, IRON),
            (213, 17, DARK),
            (228, 14, RUST),
            (231, 21, IRON),
            (239, 22, EDGE),
            (246, 15, IRON),
            (255, 21, DARK),
            (272, 49, IRON),
            (276, 53, RUST),
            (282, 51, IRON),
            (283, 1, DARK),
        ],
        12,
    )
    oak.turn(
        [
            (398, 0.1, DARK),
            (398, 45, IRON),
            (403, 49, EDGE),
            (407, 48, DARK),
            (418, 22, IRON),
            (422, 20, RUST),
            (428, 12, IRON),
            (441, 0.5, EDGE),
        ],
        10,
    )
    # Opposed spirals meet in diamonds around the glass.
    for i in range(6):
        a = i * tau / 6
        for sign in (-1, 1):
            oak.wire(
                [
                    circle(a + sign * t * pi / 6, 48 + 9 * sin(pi * t), 279 + t * 123)
                    for t in (0, 0.25, 0.5, 0.75, 1)
                ],
                3.3,
                IRON if sign > 0 else DARK,
            )
    oak.turn([(329, 55, IRON), (332, 59, EDGE), (336, 59, DARK), (338, 54, IRON)], 12)
    oak.turn([(232, 18, DARK), (234, 43, RUST), (239, 44, EDGE), (241, 22, DARK)], 12)
    tags = Metal()
    for i in range(7):
        a = i * tau / 7
        r = 40
        tags.wire(
            [circle(a, r + 6 * sin(t * tau / 8), -10 + 12 * cos(t * tau / 8)) for t in range(9)],
            2.3,
            EDGE,
            4,
        )
        bottom = -56 - 7 * (i % 3)
        prev = None
        for z, w, col in [
            (bottom, 2, DARK),
            (bottom + 4, 10, EDGE),
            (-30, 9, IRON),
            (-23, 6, RUST),
            (-22, 1, IRON),
        ]:
            p = [
                circle(a + u * w / r, r + v * 2, z) for u, v in ((-1, 1), (1, 1), (1, -1), (-1, -1))
            ]
            prev = tags.section(p, col, prev)
    glass = Metal()
    prev = None
    for z, r, dx, c in [
        (-66, 1, 0, IRON),
        (-45, 29, -5, (0.01, 0.15, 0.68)),
        (-13, 42, 0, GLINT),
        (22, 30, 3, (0.05, 0.72, 1)),
        (62, 0.3, -5, (0.54, 0.93, 1)),
    ]:
        prev = glass.section(
            [
                (dx + r * cos(tau * i / 7), r * sin(tau * i / 7), z + r * 0.27 * sin(i * 5))
                for i in range(7)
            ],
            c,
            prev,
        )
    return (
        oak.make("SoundingRod"),
        glass.make("GraveGlass", True, smooth=False),
        tags.make("GraveTags", smooth=False),
    )


def attach(rig):
    def parent(obj, bone, point, angle=0):
        obj.parent = rig
        obj.parent_type = "BONE"
        obj.parent_bone = bone
        bpy.context.view_layer.update()
        obj.matrix_world = Matrix.Translation(Vector(point) / 1000) @ Matrix.Rotation(angle, 4, "X")
        bpy.context.view_layer.update()

    shaft, glass, tags = make_rod()
    assert sum(len(o.data.polygons) for o in (shaft, glass, tags)) <= 2500
    grip = joints()["Rod"][0]
    parent(shaft, "Rod", grip, pi / 2)
    parent(glass, "Rod", grip + Vector((0, -345, 0)), pi / 2)
    parent(tags, "Tags", grip + Vector((0, -240, 0)), pi / 2)
    eye = Metal()
    eye.turn([(-5, 0.1, GLINT), (-1, 5, GLINT), (2, 5, GLINT), (5, 0.1, GLINT)])
    parent(eye.make("ColdEye", True, False), "Head", (18, -60, 915), pi / 2)
    clasp = Metal()
    clasp.turn([(-6, 1, IRON), (0, 14, DARK), (3, 13, EDGE), (5, 9, IRON), (9, 0.1, EDGE)], 6)
    parent(clasp.make("Mantle", smooth=False), "Spine", (4, -97, 635), pi / 2)
