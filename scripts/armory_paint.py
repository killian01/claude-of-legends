"""The paint of a held weapon: its matters (wood, iron, cord, lit glass) baked
from three-dimensional patterns onto one picture.

scripts/build_armory.py builds the shape with one material a matter, named
here; `bake` lays the shape flat, bakes every matter with its own occlusion
onto one square picture, and leaves three materials wearing it: 'painted',
'light_pane' (drawn unlit by the game) and 'accent' (painted in greys, which the
game multiplies by the skin's accent). Colours are linear.
"""

import math

import bmesh
import bpy

SIZE = 512


class Tree:
    """A node tree written as expressions."""

    def __init__(self, mat):
        mat.use_nodes = True
        self.nodes = mat.node_tree.nodes
        self.links = mat.node_tree.links
        self.nodes.clear()
        self.place = self.node('ShaderNodeNewGeometry').outputs['Position']

    def node(self, kind, **settings):
        n = self.nodes.new(kind)
        for key, value in settings.items():
            setattr(n, key, value)
        return n

    def put(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.links.new(value, socket)
        else:
            socket.default_value = value

    def math(self, op, a, b=0.0, clamp=False):
        n = self.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        self.put(n.inputs[0], a)
        self.put(n.inputs[1], b)
        return n.outputs[0]

    def axes(self):
        return self.split(self.place)

    def split(self, vector):
        n = self.node('ShaderNodeSeparateXYZ')
        self.put(n.inputs[0], vector)
        return n.outputs

    def noise(self, stretch, scale, detail=4.0, rough=0.6, twist=0.0):
        place = self.node('ShaderNodeMapping')
        self.put(place.inputs['Vector'], self.place)
        place.inputs['Scale'].default_value = stretch
        n = self.node('ShaderNodeTexNoise')
        self.put(n.inputs['Vector'], place.outputs[0])
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        n.inputs['Distortion'].default_value = twist
        return n.outputs[0]

    def ramp(self, value, *stops):
        n = self.node('ShaderNodeValToRGB')
        while len(n.color_ramp.elements) < len(stops):
            n.color_ramp.elements.new(0.5)
        for element, (at, color) in zip(n.color_ramp.elements, stops):
            element.position = at
            element.color = (*color, 1)
        self.put(n.inputs[0], value)
        return n.outputs[0]

    def mix(self, share, a, b, how='MIX'):
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type=how)
        self.put(n.inputs[0], share)
        for socket, value in ((n.inputs[6], a), (n.inputs[7], b)):
            self.put(socket, (*value, 1) if isinstance(value, tuple) else value)
        return n.outputs[2]

    def shaded(self, color, reach=0.12, depth=0.35):
        """Darkened where another part stands close."""
        n = self.node('ShaderNodeAmbientOcclusion', samples=16)
        n.inputs['Distance'].default_value = reach
        dark = self.ramp(n.outputs['AO'], (0.15, (depth,) * 3), (0.95, (1, 1, 1)))
        return self.mix(1.0, color, dark, 'MULTIPLY')

    def end(self, color):
        light = self.node('ShaderNodeEmission')
        self.put(light.inputs[0], color)
        out = self.node('ShaderNodeOutputMaterial')
        self.links.new(light.outputs[0], out.inputs[0])


def wood(tree):
    """Old bark: long dark furrows, worn pale on the ridges, moss in patches."""
    furrow = tree.noise((9, 9, 0.9), 2.2, 6, 0.62, 0.8)
    bark = tree.ramp(furrow, (0.34, (0.008, 0.005, 0.003)), (0.47, (0.034, 0.021, 0.013)),
                     (0.60, (0.076, 0.048, 0.030)), (0.74, (0.165, 0.112, 0.074)))
    fleck = tree.noise((1, 1, 0.35), 30, 3)
    bark = tree.mix(0.7, bark, tree.ramp(fleck, (0.3, (0.5,) * 3), (0.7, (1.25,) * 3)),
                    'MULTIPLY')
    patch = tree.ramp(tree.noise((1, 1, 0.6), 3.1, 5), (0.56, (0, 0, 0)), (0.68, (0.55,) * 3))
    tree.end(tree.shaded(tree.mix(patch, bark, (0.052, 0.062, 0.018))))


def iron(tree):
    """Forged and sooty: near black, worn grey in places, rust in the pits."""
    plate = tree.ramp(tree.noise((1, 1, 1), 14, 5), (0.3, (0.007, 0.007, 0.009)),
                      (0.56, (0.022, 0.023, 0.027)), (0.76, (0.070, 0.070, 0.076)))
    rust = tree.ramp(tree.noise((1, 1, 1), 7, 6, 0.7), (0.52, (0, 0, 0)), (0.70, (0.7,) * 3))
    plate = tree.mix(rust, plate, (0.070, 0.023, 0.008))
    tree.end(tree.shaded(plate, 0.08))


def cord(tree):
    """A waxed cord wound close over leather, grimed in patches."""
    x, y, z = tree.axes()
    lean = tree.math('MULTIPLY', tree.math('ARCTAN2', y, x), 0.040 / (2 * math.pi))
    turn = tree.math('SINE', tree.math('MULTIPLY', tree.math('ADD', z, lean),
                                       2 * math.pi / 0.040))
    strand = tree.ramp(tree.math('ADD', tree.math('MULTIPLY', turn, 0.5), 0.5),
                       (0.12, (0.018, 0.010, 0.006)), (0.45, (0.095, 0.056, 0.028)),
                       (0.95, (0.190, 0.125, 0.068)))
    grime = tree.ramp(tree.noise((1, 1, 1), 8, 5), (0.35, (0.35,) * 3), (0.7, (1.1,) * 3))
    tree.end(tree.shaded(tree.mix(0.85, strand, grime, 'MULTIPLY')))


def collar(tree):
    """Cast metal gone dull, in greys: the game lays the skin's accent over it."""
    worn = tree.ramp(tree.noise((1, 1, 1), 16, 5), (0.32, (0.10,) * 3), (0.55, (0.30,) * 3),
                     (0.75, (0.62,) * 3))
    tree.end(tree.shaded(worn, 0.06, 0.2))


def panes(centre, low, high, sides):
    """Old glass before a flame: white hot at its heart, amber round it,
    smoked red at the rims and the corners."""
    def paint(tree):
        x, y, z = tree.axes()
        around = tree.math('ARCTAN2', tree.math('SUBTRACT', y, centre[1]),
                           tree.math('SUBTRACT', x, centre[0]))
        # Where in its own pane a point stands, -1 to 1.
        share = tree.math('FRACT', tree.math('ADD', tree.math('MULTIPLY', around,
                                                              sides / (2 * math.pi)), 8.0))
        across = tree.math('ABSOLUTE', tree.math('SUBTRACT', tree.math('MULTIPLY', share, 2), 1))
        up = tree.math('DIVIDE', tree.math('SUBTRACT', z, low), high - low)
        # A teardrop: wide near the wick, drawn out above it.
        body = tree.math('SUBTRACT', up, 0.36)
        tall = tree.math('MULTIPLY', body, 1.55)
        wide = tree.math('MULTIPLY', across, tree.math('ADD', 0.62, tree.math('MULTIPLY', up, 0.55)))
        far = tree.math('SQRT', tree.math('ADD', tree.math('MULTIPLY', tall, tall),
                                          tree.math('MULTIPLY', wide, wide)))
        ripple = tree.math('MULTIPLY', tree.math('SUBTRACT', tree.noise((1, 1, 0.5), 11, 3), 0.5),
                           0.22)
        glow = tree.ramp(tree.math('ADD', far, ripple),
                         (0.06, (1.00, 0.86, 0.50)), (0.26, (1.00, 0.56, 0.14)),
                         (0.52, (0.80, 0.25, 0.030)), (0.95, (0.22, 0.045, 0.006)))
        tree.end(glow)
    return paint


def flatten(ob, cuts=()):
    """The shape laid flat. A long part is cut across at the heights `cuts`,
    so that its strips pack in lengths and keep their share of the picture."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for z in cuts:
        ring = [e for e in bm.edges
                if min(v.co.z for v in e.verts) < z < max(v.co.z for v in e.verts)
                and abs(e.verts[0].co.z - e.verts[1].co.z) > 0.1]
        # The upper ends of the rows crossed: that ring of the shaft.
        tops = {max(e.verts, key=lambda v: v.co.z) for e in ring}
        bmesh.ops.split_edges(bm, edges=[
            e for e in bm.edges if e.verts[0] in tops and e.verts[1] in tops])
    bm.to_mesh(ob.data)
    bm.free()
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    ob.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004,
                             scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    area = sum(abs(sum(
        p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1]
        for i in range(len(p)))) / 2
        for p in ([ob.data.uv_layers[0].data[k].uv for k in f.loop_indices]
                  for f in ob.data.polygons))
    world = sum(f.area for f in ob.data.polygons)
    print(f'armory_paint: {area:.2f} of the picture used, '
          f'{SIZE * math.sqrt(area / world):.0f} pixels a unit')


def bake(ob, matters, cuts=()):
    """`matters`: material name -> its painter. 'light*' names stay unlit."""
    flatten(ob, cuts)
    picture = bpy.data.images.new(f'{ob.name}_paint', SIZE, SIZE)
    for slot in ob.material_slots:
        mat = slot.material
        if mat.name in matters:
            matters[mat.name](Tree(mat))
        mat.use_nodes = True
        target = mat.node_tree.nodes.new('ShaderNodeTexImage')
        target.image = picture
        mat.node_tree.nodes.active = target
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 32
    scene.view_settings.view_transform = 'Standard'
    bpy.ops.object.bake(type='EMIT', margin=6, use_clear=True)
    picture.pack()
    worn = {}
    for slot in ob.material_slots:
        old = slot.material.name
        if old not in matters:
            continue
        name = 'light_pane' if old.startswith('light') else 'accent' if old == 'accent' else 'painted'
        if name not in worn:
            mat = bpy.data.materials.new('worn_' + name)
            mat.use_nodes = True
            bsdf = mat.node_tree.nodes['Principled BSDF']
            image = mat.node_tree.nodes.new('ShaderNodeTexImage')
            image.image = picture
            mat.node_tree.links.new(image.outputs[0], bsdf.inputs['Base Color'])
            bsdf.inputs['Roughness'].default_value = 0.8
            worn[name] = mat
        slot.material = worn[name]
    # The matters share a picture now: one slot, and so one draw, a material.
    old_slots = [slot.material for slot in ob.material_slots]
    kept = list(dict.fromkeys(old_slots))
    faces = [kept.index(old_slots[f.material_index]) for f in ob.data.polygons]
    ob.data.materials.clear()
    for mat in kept:
        ob.data.materials.append(mat)
    for face, index in zip(ob.data.polygons, faces):
        face.material_index = index
    for mat in list(bpy.data.materials):
        if mat.name in matters:
            bpy.data.materials.remove(mat)
    for name, mat in worn.items():
        mat.name = name
    return ob
