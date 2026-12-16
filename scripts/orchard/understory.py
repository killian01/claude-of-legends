"""Model five original forest plants in Blender and instance them on the baked sites."""
import json
import math
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

WORK = Path("art_src/star-orchard").resolve()
OUTPUT = Path("src/render/orchard/understory.glb").resolve()
rng = Random(932)
TAU = math.tau
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def rgb(code):
    return Vector(tuple((c / 255.0) ** 2.2 for c in bytes.fromhex(code)))


def radial(angle):
    return Vector((math.cos(angle), math.sin(angle), 0))


UP = Vector((0, 0, 1))


class Plant:
    def __init__(self):
        self.vertices = []
        self.faces = []
        self.colors = []

    def node(self, point, paint):
        self.vertices.append(point)
        self.colors.append((*paint, 1.0))
        return len(self.vertices) - 1

    def leaf(self, base, angle, reach, height, width, mid, light):
        # A folded blade with a raised ridge, a shaded heel and an arched tip.
        axis = radial(angle)
        side = radial(angle + TAU / 4) * width
        tip = base + axis * reach + UP * height
        shoulder = base + axis * (0.46 * reach) + UP * (0.78 * height + 0.21 * reach)
        heel = self.node(base, mid * 0.27)
        left = self.node(shoulder - side, mid * 0.68)
        vein = self.node(shoulder + UP * (width * 0.5), light)
        right = self.node(shoulder + side, mid)
        point = self.node(tip, light * 0.87)
        self.faces.extend([(heel, left, vein), (heel, vein, right),
                           (left, point, vein), (vein, point, right)])

    def crown(self, base, width, height, dark, light):
        # Irregular skirts and a lighter group of facets catching the sky.
        start = rng.random() * TAU
        root = self.node(base, dark * 0.45)
        lower, upper = [], []
        for i in range(7):
            a = start + TAU * i / 7
            scale = rng.uniform(0.82, 1.12)
            low = base + radial(a) * width * scale + UP * height * rng.uniform(0.22, 0.43)
            high = base + radial(a + 0.18) * width * scale * 0.74 + UP * height * rng.uniform(0.6, 0.84)
            lower.append(self.node(low, dark * rng.uniform(0.58, 1.1)))
            upper.append(self.node(high, light * rng.uniform(0.52, 0.93)))
        peak = self.node(base + UP * height + radial(start) * width * 0.22, light * 1.3)
        for i in range(7):
            a, b, c, d = lower[i-1], lower[i], upper[i-1], upper[i]
            self.faces.extend([(root, b, a), (a, b, c), (c, b, d), (c, d, peak)])

    def twig(self, origin, tip, width, colour):
        a,b = len(self.vertices), len(self.vertices)+4
        for h, center in enumerate((origin, tip)):
            for k in range(4):
                self.node(center + radial(k*TAU/4) * width*(1-.48*h), colour*(.65+.35*h))
        for i in range(4):
            j = (i+1)%4
            self.faces.append((a+i,a+j,b+j,b+i))

    def mesh(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        paint = mesh.color_attributes.new(name="Paint", type='BYTE_COLOR', domain='POINT')
        for vertex, color in zip(paint.data, self.colors):
            vertex.color = color
        mesh.color_attributes.active_color = paint
        mesh.update()
        return mesh


def model(kind):
    plant = Plant()
    origin = Vector((0, 0, 0))
    if kind in ('laurel', 'myrtle'):
        sea = kind == 'myrtle'
        low = rgb('134958' if sea else '184537')
        high = rgb('388878' if sea else '669344')
        plant.crown(origin, 0.73, 1.22 if sea else 0.94, low, high)
        for i in range(3):
            a = i * TAU / 3 + 0.4
            plant.crown(radial(a) * 0.47, 0.48, rng.uniform(0.52, 0.9), low, high * 0.78)
        # Broad horizontal laurels and an upright spiral of new growth
        # on the myrtle, with stems inside the lower crowns.
        for i in range(16):
            a = i * 2.4
            base = radial(a) * .22 + UP * rng.uniform(.26,.65)
            reach, height = rng.uniform(.39,.77), rng.uniform(.26,.63)
            plant.leaf(base, a, reach, height, .143, high*.75, high*1.6)
            if i%2 == 0:
                axis = radial(a) * (.28 if sea else .56)
                end = axis+UP*(1.15+.19*math.sin(i) if sea else .74+.16*math.sin(i))
                plant.twig(axis*.38+UP*.34, end, .034, low)
                for k in range(3):
                    plant.leaf(end-UP*.097*k, a+(k-1)*1.13, .29 if sea else .42,
                               .326-.093*k, .106, high, rgb('93e2b4' if sea else 'd2da6d'))
                if sea:
                    for side in (-1,1):
                        plant.leaf(end, a+side*.8, .092,.256,.048,rgb('b27ab2'),rgb('f4bae5'))
    elif kind == 'fern':
        for i in range(14):
            a = 2.4 * i
            r = 0.4 + (i / 14) * 0.6
            plant.leaf(origin, a, r, 0.93 - 0.72 * r, 0.14, rgb('41855e'), rgb('a1ce71'))
    else:
        for i in range(10):
            a = 2.4 * i
            plant.leaf(radial(a) * 0.13, a, rng.uniform(0.18, 0.62), rng.uniform(0.25, 0.75),
                       0.067, rgb('437746'), rgb('a7bb52'))
        if kind == 'bloom':
            for j in range(4):
                pos = radial(j * 2.4) * 0.34 + UP * rng.uniform(0.57, 0.76)
                plant.twig(radial(j * 2.4) * .16, pos, .021, rgb('79974a'))
                centre = plant.node(pos, rgb('ffaa38'))
                for i in range(5):
                    a = TAU * i / 5 + j
                    def petal(point):
                        return plant.node(point, rgb('fff2ab' if j == 0 else '94e5f7'))
                    left = petal(pos + radial(a - 0.46) * 0.125 + UP * 0.04)
                    r = petal(pos + radial(a + 0.46) * 0.125 + UP * 0.04)
                    p = petal(pos + radial(a) * 0.21 + UP * 0.08)
                    plant.faces.extend([(centre, left, r), (left, p, r)])
    return plant.mesh(kind)


# Reuse existing small planting sites near each portal. No new obstacles.
layout = json.loads(Path("public/map/star-orchard/gameplay.json").read_text())
gates = [p["to"] for p in layout["connectionPortals"]]
groups, models = {}, {}
for kind, x, z, radius, angle in json.loads((WORK / 'planting.json').read_text()):
    if kind in ('grass','fern') and any(math.hypot(x-p['x'],z-p['z'])<4.5 for p in gates):
        kind = 'bloom'
        radius = max(radius, .8)
    if kind not in models:
        models[kind] = model(kind)
    # One instanced draw per species. The renderer compacts the visible rows.
    key = kind + "_group"
    if key not in groups:
        groups[key] = bpy.data.objects.new(key, None)
        scene.collection.objects.link(groups[key])
    plant = bpy.data.objects.new(kind, models[kind])
    scene.collection.objects.link(plant)
    plant.parent = groups[key]
    plant.location = (x, z, 0.072)
    plant.rotation_euler.z = angle
    plant.scale = (radius, radius, radius * rng.uniform(0.84, 1.14))

bpy.ops.wm.save_as_mainfile(filepath=str(WORK / 'Understory.blend'), compress=True)
bpy.ops.export_scene.gltf(filepath=str(OUTPUT), export_format='GLB', export_yup=True,
                          export_animations=False, export_gpu_instances=True,
                          export_vertex_color='ACTIVE', export_materials='NONE')
