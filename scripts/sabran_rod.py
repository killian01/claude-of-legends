"""The Sounding Rod. Local +Z points from the grip towards the glass."""

from math import cos, sin, pi, tau
import bpy
import numpy as np
from mathutils import Matrix, Vector
from build_sabran_body import material, object_mesh
from sabran_rig import joints

# Pale driftwood and weathered grey iron: both must be followed against a navy floor.
OAK = (0.62, 0.56, 0.47)
WORN = (0.82, 0.74, 0.62)
IRON = (0.20, 0.23, 0.29)
EDGE = (0.56, 0.62, 0.72)
RUST = (0.19, 0.084, 0.043)
DARK = (0.012, 0.016, 0.024)
BLUE = (0.03, 0.39, 0.95)
GLINT = (0.025, 0.53, 1.0)
Z = Vector((0, 0, 1))


def radial(a):
    return Vector((cos(a), sin(a), 0))


class Metal:
    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def section(self, points, color, prev=None):
        k = len(self.v)
        for i, p in enumerate(points):
            self.v.append(p)
            shade = 0.8 + 0.29 * cos(i * 2.7) + 0.21 * sin(i * 10 + k * 0.3)
            self.c.append([shade * x for x in color] + [1])
            if prev is not None:
                j = (i + 1) % len(points)
                self.f.extend([(prev + i, prev + j, k + j), (prev + i, k + j, k + i)])
        return k

    def turn(self, rows, n=10, rough=False):
        prev = None
        for z, r, col in rows:

            def point(i):
                a = tau * i / n
                v = radial(a)
                if not rough or z < -620 or -132 <= z <= 46:
                    return v * r + z * Z
                bark = col == OAK
                c = radial(z * 0.033) * (2.1 if bark else 0.65)
                wear = (
                    0.07 * cos(i * 9 + z * 0.07) + 0.04 * sin(i * 7)
                    if bark
                    else 0.033 * sin(i * 8 + z * 0.1)
                )
                return c + v * r * (1 + wear) + Z * (z + 1.6 * sin(i * 2 + z * 0.03))

            prev = self.section([point(i) for i in range(n)], col, prev)

    def wire(self, path, r, c, n=4, lit=False):
        prev = None
        for i, p in enumerate(path):
            d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            a = d.cross(Vector((1, 0, 0))).normalized()
            b = d.cross(a)
            points = [
                p + r * (1 + 0.14 * sin(i * 4)) * (a * cos(tau * j / n) + b * sin(tau * j / n))
                for j in range(n)
            ]
            prev = self.section(points, c, prev)
            if lit and 0 < i < len(path) - 1:
                for j, q in enumerate(points):
                    facing = max(0, (p - q).dot(Vector((p.x, p.y, 0)).normalized()) / r)
                    self.c[prev + j][:3] = np.array(c) + np.array(BLUE) * facing**2

    def link(self, p, u, v, thick=2):
        # Six stations around the oval, triangular stock. Alternate link planes.
        prev = None
        for i in range(7):
            a = i * tau / 6
            center = p + u * cos(a) + v * sin(a)
            out = (u.normalized() * cos(a) + v.normalized() * sin(a)).normalized()
            side = u.cross(v).normalized()
            pts = [
                center + thick * (out * cos(tau * j / 3) - side * sin(tau * j / 3))
                for j in range(3)
            ]
            prev = self.section(pts, RUST if i == 4 else EDGE if i == 2 else IRON, prev)

    def make(self, name, glow=False, paint=True, smooth=True, texture=None):
        mat = material(name, (1, 1, 1) if paint else GLINT, texture)
        uv = None
        if texture:
            xyz = np.float32(self.v)[self.f]
            x, y, z = xyz.transpose(2, 0, 1)
            u = np.arctan2(y, x) / tau + 0.5
            oak = (
                ((z.mean(1) < 245) & (z.mean(1) > -590))[:, None]
                if name == "SoundingRod"
                else False
            )
            if name == "GraveGlass":
                turned = (np.arctan2(y, x) - 0.19) / (tau / 6)
                heart = np.arctan2(y.mean(1), x.mean(1)) - 0.19
                face = np.floor((heart % tau) / (tau / 6))[:, None]
                across = (turned - face + 3) % 6 - 3
                across = np.where(np.hypot(x, y) < 4, 0.5, across.clip(0, 1))
                uv = np.stack([0.765 + 0.22 * across, 0.5 + z / 134], axis=-1)
            else:
                uv = np.stack([np.where(oak, 0.01 + 0.48 * u, 0.51 + 0.23 * u), z / 210], axis=-1)
        obj = object_mesh(name, self.v, self.f, mat, uv, smooth=smooth)
        tree = mat.node_tree
        shader = tree.nodes["Principled BSDF"]
        if paint:
            layer = obj.data.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
            layer.data.foreach_set("color", np.float32(self.c).ravel())
            node = tree.nodes.new("ShaderNodeVertexColor")
            node.layer_name = "Color"
            color = node.outputs["Color"]
            if texture:
                mix = tree.nodes.new("ShaderNodeMixRGB")
                mix.blend_type = "MULTIPLY"
                mix.inputs[0].default_value = 1
                tree.links.new(tree.nodes["Image Texture"].outputs["Color"], mix.inputs[1])
                tree.links.new(color, mix.inputs[2])
                color = mix.outputs[0]
            tree.links.new(color, shader.inputs["Base Color"])
        if glow and texture:
            # The light has its own shading: white at the heart of each facet.
            tint = tree.nodes.new("ShaderNodeMix")
            tint.data_type, tint.blend_type = "RGBA", "MULTIPLY"
            tint.inputs[0].default_value = 1
            tint.inputs[7].default_value = (0.27, 0.66, 1, 1)
            tree.links.new(tree.nodes["Image Texture"].outputs["Color"], tint.inputs[6])
            tree.links.new(tint.outputs[2], shader.inputs["Emission Color"])
            shader.inputs["Emission Strength"].default_value = 1
        elif glow:
            shader.inputs["Emission Color"].default_value = (0.001, 0.075, 1, 1)
            shader.inputs["Emission Strength"].default_value = 1.5
        print("PART", name, len(self.f))
        return obj


def make_rod(texture):
    oak = Metal()
    oak.turn(
        [
            (-655, 0.1, EDGE),
            (-650, 9, EDGE),
            (-644, 15, IRON),
            (-637, 15, RUST),
            (-621, 13, DARK),
            (-601, 14, IRON),
            (-597, 17, EDGE),
            (-591, 17, DARK),
            (-587, 14, OAK),
            (-543, 13, OAK),
            (-487, 14, OAK),
            (-438, 13, OAK),
            (-398, 11.8, OAK),
            (-351, 14, OAK),
            (-305, 12.5, OAK),
            (-252, 13.4, OAK),
            (-208, 15, OAK),
            (-168, 14, OAK),
            (-144, 14, WORN),
            (-126, 11.5, OAK),
            (-60, 11.5, WORN),
            (2, 11.5, OAK),
            (44, 11.5, WORN),
            (68, 15, OAK),
            (102, 14, OAK),
            (147, 15, OAK),
            (185, 14, OAK),
            (219, 16, OAK),
            (226, 20, RUST),
            (232, 23, IRON),
            (240, 24, DARK),
            (249, 19, IRON),
            (259, 31, DARK),
            (269, 46, IRON),
            (273, 52, RUST),
            (280, 51, IRON),
            (283, 48, BLUE),
            (283, 1, DARK),
        ],
        rough=True,
    )
    for z, r in [
        (-560, 16),
        (-386, 15),
        (-180, 17),
        (-161, 17),
        (54, 16),
        (79, 17),
        (176, 18),
        (198, 19),
    ]:
        oak.turn(
            [
                (z - 6, r - 5, DARK),
                (z - 4, r, RUST),
                (z + 3, r, IRON),
                (z + 4, r, EDGE),
                (z + 6, r - 5, DARK),
            ],
            8,
            True,
        )
    oak.turn(
        [
            # An open crown, not a lid: from the match's camera, high above, the
            # crystal itself must be what is seen.
            (397, 31, BLUE),
            (400, 41, IRON),
            (407, 42, EDGE),
            (411, 35, IRON),
            (408, 30, DARK),
            (397, 31, BLUE),
        ],
        rough=True,
    )
    for i in range(6):
        a = i * tau / 6
        path = [
            radial(a + 0.041 * sin(6 * t + i)) * (46 + 9 * sin(t * pi) + 2 * cos(8 * t + i))
            + Z * (279 + 124 * t)
            for t in (0, 0.18, 0.39, 0.53, 0.76, 1)
        ]
        oak.wire(path, 4.4, IRON, 5, True)
        for sign in (-1, 1):
            path = [
                radial(a + sign * t * pi / 3) * (45 + 7 * sin(t * pi)) + Z * (280 + t * 122)
                for t in (0, 0.27, 0.54, 0.79, 1)
            ]
            oak.wire(path, 2.4, DARK, 4, True)
    # A sagging chain follows the contour of the crown.
    for i in range(22):
        a = tau * i / 22
        v = Z if i % 2 else radial(a)
        oak.link(radial(a) * 54 + Z * (399 + 7 * sin(3 * a)), radial(a + pi / 2) * 10.8, v * 6, 2.2)
    oak.turn(
        [(235, 16, DARK), (236, 47, IRON), (241, 49, RUST), (245, 44, EDGE), (247, 18, DARK)],
        12,
        True,
    )
    tags = Metal()
    # A swivelling collar supports the links even with the shaft horizontal.
    tags.turn([(-3, 17, DARK), (-2, 48, RUST), (3, 48, IRON)], 12)
    for i, count in enumerate([4, 6, 3, 5, 4, 7, 5]):
        a = tau * i / 7 + 0.18
        outward = radial(a)
        tangent = radial(a + pi / 2)
        for k in range(count):
            center = outward * (46 + k * 0.87) + Z * (-4 - k * 15)
            tags.link(center, Z * 11.2, (tangent if k % 2 else outward) * 6, 2.25)
        top = center - Z * 6
        tangent = radial(a + pi / 2 + 0.24 * sin(4 * i))
        h = 46 + 6 * (i % 3)
        prev = None
        for z, w, col in [
            (-h, 8, RUST),
            (-h + 3, 12, EDGE),
            (-h + 8, 12, DARK),
            (-10, 11, IRON),
            (-4, 7, RUST),
            (0, 3, DARK),
        ]:
            p = [
                top + Z * z + tangent * (u * w + z * 0.09 * cos(i)) + outward * v * 2.4
                for u, v in ((-1, 1), (1, 1), (1, -1), (-1, -1))
            ]
            prev = tags.section(p, col, prev)
        for j in range(3):
            p = top + outward * 2.5 - Z * (14 + 9 * j)
            tags.wire([p - 7 * tangent, p + tangent * (4 + 2 * sin(i + j)) + Z * 2], 1.2, EDGE, 3)
    # One whole crystal filling the cage, the same solid from every side.
    glass = Metal()
    prev = None
    for z, r, col in [
        (-60, 3, (0.04, 0.2, 0.6)),
        (-36, 33, (0.07, 0.36, 0.85)),
        (0, 40, (0.16, 0.55, 1)),
        (36, 35, (0.16, 0.55, 1)),
        # The point rises through the crown, lit: it is what the match sees.
        (66, 18, (0.16, 0.55, 1)),
        (78, 1, (0.16, 0.55, 1)),
    ]:
        points = [radial(tau * j / 6 + 0.19) * r + Z * z for j in range(6)]
        prev = glass.section(points, col, prev)
    return (
        oak.make("SoundingRod", texture=texture),
        glass.make("GraveGlass", True, smooth=False, texture=texture),
        tags.make("GraveTags", smooth=False, texture=texture),
    )


def attach(rig, folder):
    def parent(obj, bone, point, angle=0):
        obj.parent = rig
        obj.parent_type = "BONE"
        obj.parent_bone = bone
        bpy.context.view_layer.update()
        obj.matrix_world = Matrix.Translation(Vector(point) / 1000) @ Matrix.Rotation(angle, 4, "X")
        bpy.context.view_layer.update()

    shaft, glass, tags = make_rod(folder / "rod.jpg")
    assert sum(len(o.data.polygons) for o in (shaft, glass, tags)) <= 5000
    grip = joints()["Rod"][0]
    parent(shaft, "Rod", grip, pi / 2)
    parent(glass, "Rod", grip + Vector((0, -345, 0)), pi / 2)
    parent(tags, "Tags", grip + Vector((0, -240, 0)), pi / 2)
    eye = Metal()
    eye.turn([(-5, 0.1, GLINT), (-1, 5, GLINT), (2, 5, GLINT), (5, 0.1, GLINT)])
    parent(eye.make("ColdEye", True, False), "Head", (18, -90, 915), pi / 2)
    clasp = Metal()
    clasp.turn([(-6, 1, IRON), (0, 14, DARK), (3, 13, EDGE), (5, 9, IRON), (9, 0.1, EDGE)], 6)
    parent(clasp.make("Mantle", smooth=False), "Spine", (4, -73, 635), pi / 2)
