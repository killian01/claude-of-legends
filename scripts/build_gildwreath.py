"""The Gildwreath: Wreathfall's carried goal (docs/design/wreathfall.md).

Builds, from nothing, public/models/effects/gildwreath.glb: a wreath of
gilded fronds around a band of light, worn by the leader of a Wreathfall
bout, with five beads of light standing on the band like the points of a
crown. Authored in meters, lying flat with its foot at the origin, up +Z
here (+Y once exported); the game floats it over its wearer's head and
turns it slowly (src/render/planet_goals.ts, src/render/sunpith.ts). Seen
from the game's camera it reads as a gold ring over the leader.

Material names are a contract with the loader (src/render/sunpith.ts):
  light*      is drawn unlit in its authored color (the band, the beads);
  any other   keeps its authored color, lit.

Usage (one command, writes the GLB and, with --render, stills under
art_src/gildwreath/ with a 1.8 m post, the Sunpith and Korrath's maul
beside it):

  /opt/blender/blender-4.2.23-linux-x64/blender -b --factory-startup \\
      --python scripts/build_gildwreath.py -- [--render]
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'effects', 'gildwreath.glb')
ART_DIR = os.path.join(ROOT, 'art_src', 'gildwreath')

COLORS = {
    'light': (1.0, 0.74, 0.2),
    'light_bead': (1.0, 0.82, 0.32),
    'gild': (0.72, 0.5, 0.1),
    'gild_vein': (0.42, 0.55, 0.12),
}

# The wreath's band: its radius, and how high it lies.
BAND_R = 0.3
BAND_Z = 0.06
FRONDS = 20


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name):
    mat = bpy.data.materials.get(name)
    if mat is not None:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    col = COLORS[name]
    bsdf.inputs['Base Color'].default_value = (*col, 1)
    bsdf.inputs['Roughness'].default_value = 0.75
    if name.startswith('light'):
        bsdf.inputs['Emission Color'].default_value = (*col, 1)
        bsdf.inputs['Emission Strength'].default_value = 4.0
    return mat


def link(name, me, mat_name, smooth=True):
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(material(mat_name))
    for p in ob.data.polygons:
        p.use_smooth = smooth
    return ob


def tube(name, points, radius, mat_name, sides=6, radii=None):
    pts = [Vector(p) for p in points]
    n = len(pts)
    verts = []
    prev = None
    for k, p in enumerate(pts):
        t = (pts[min(k + 1, n - 1)] - pts[max(k - 1, 0)]).normalized()
        ref = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
        sd = t.cross(ref).normalized() if prev is None else prev
        sd = (sd - t * sd.dot(t)).normalized()
        prev = sd
        up = t.cross(sd).normalized()
        r = radii[k] if radii else radius
        for j in range(sides):
            ang = 2 * math.pi * j / sides
            verts.append(p + (sd * math.cos(ang) + up * math.sin(ang)) * r)
    faces = []
    for k in range(n - 1):
        for j in range(sides):
            p, q = k * sides + j, k * sides + (j + 1) % sides
            faces.append([p, q, q + sides, p + sides])
    faces.append(list(reversed(range(sides))))
    faces.append([(n - 1) * sides + j for j in range(sides)])
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    return link(name, me, mat_name)


def band():
    """The band of light the fronds grow from: a closed ring."""
    n = 40
    pts = [
        Vector((BAND_R * math.cos(2 * math.pi * k / n), BAND_R * math.sin(2 * math.pi * k / n), BAND_Z))
        for k in range(n + 1)
    ]
    return tube('band', pts, 0.04, 'light', sides=8)


def leaf(i):
    """A gilded leaf, thick enough to read from the game's camera: growing
    from the band, tipped up and out, the inner and outer row alternating,
    each leaning along the ring as a woven wreath does."""
    a = 2 * math.pi * i / FRONDS
    out = Vector((math.cos(a), math.sin(a), 0))
    along = Vector((-math.sin(a), math.cos(a), 0))
    up = Vector((0, 0, 1))
    inner = i % 2 == 1
    tilt = math.radians(62 if inner else 34)
    lean = 0.45
    d = (out * math.cos(tilt) * (0.55 if inner else 1.0) + up * math.sin(tilt) + along * lean).normalized()
    side = d.cross(up).normalized()
    if side.length < 1e-6:
        side = along
    face = side.cross(d).normalized()
    base = out * (BAND_R - (0.03 if inner else -0.02)) + Vector((0, 0, BAND_Z))
    length = 0.2 if inner else 0.24
    half = 0.085 if inner else 0.1
    rows = 6
    verts = []
    for k in range(rows + 1):
        s = k / rows
        w = half * math.sin(math.pi * (0.1 + 0.9 * s)) * (1 - 0.35 * s) + 0.008
        c = base + d * (length * s) + face * (0.03 * math.sin(math.pi * s))
        t = 0.028 * (1 - 0.6 * s)
        verts += [c - side * w, c + face * t, c + side * w, c - face * t]
    faces = []
    for k in range(rows):
        for j in range(4):
            p, q = k * 4 + j, k * 4 + (j + 1) % 4
            faces.append([p, q, q + 4, p + 4])
    faces.append([3, 2, 1, 0])
    faces.append([rows * 4 + j for j in range(4)])
    me = bpy.data.meshes.new(f'leaf{i}')
    me.from_pydata(verts, [], faces)
    me.update()
    ob = link(f'leaf{i}', me, 'gild')
    vein = [base + d * (length * k / 4) + face * 0.03 for k in range(4)]
    return [ob, tube(f'vein{i}', vein, 0.012, 'gild_vein', sides=4)]


def beads():
    """Five beads of light standing on the band, the points of a crown."""
    parts = []
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.3
        p = Vector((BAND_R * math.cos(a), BAND_R * math.sin(a), BAND_Z))
        stem = tube(f'stem{i}', [p, p + Vector((0, 0, 0.16))], 0.022, 'light', sides=6)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.055)
        bmesh.ops.translate(bm, verts=bm.verts, vec=p + Vector((0, 0, 0.2)))
        me = bpy.data.meshes.new(f'bead{i}')
        bm.to_mesh(me)
        bm.free()
        parts += [stem, link(f'bead{i}', me, 'light_bead')]
    return parts


def build():
    parts = [band(), *beads()]
    for i in range(FRONDS):
        parts += leaf(i)
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = 'gildwreath'
    ob.data.name = 'gildwreath'
    return ob


def export(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=OUT,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_materials='EXPORT',
    )
    print(f'gildwreath: wrote {OUT} ({os.path.getsize(OUT)} bytes)')




def render_sheet():
    os.makedirs(ART_DIR, exist_ok=True)
    reset()
    ob = build()
    ob.location = (0, 0, 0)
    held = build()
    held.location = (0, -1.0, 1.9)
    pith = os.path.join(ROOT, 'public', 'models', 'effects', 'sunpith.glb')
    bpy.ops.import_scene.gltf(filepath=pith)
    for o in bpy.context.selected_objects:
        if o.parent is None:
            o.location = (0, 2.0, 0)
    peer = os.path.join(ROOT, 'public', 'models', 'champions', 'korrath_maul.glb')
    try:
        bpy.ops.import_scene.gltf(filepath=peer)
        for o in bpy.context.selected_objects:
            if o.parent is None:
                o.location = (0, 1.0, 0)
    except Exception as err:  # noqa: BLE001
        print(f'gildwreath: no peer in the sheet ({err})')
    post = bpy.data.meshes.new('post')
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.04, radius2=0.04, depth=1.8)
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector((0, -1.0, 0.9)))
    bm.to_mesh(post)
    bm.free()
    COLORS['post'] = (0.12, 0.12, 0.14)
    link('post', post, 'post', smooth=False)
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
    ground = bpy.context.active_object
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.2, 0.3, 0.18, 1)
    ground.data.materials.append(gm)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 64
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 640
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.3, 0.33, 0.42, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.7
    scene.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (0.7, 0.2, 0.6)
    bpy.context.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    views = {
        'front': ((3.6, 0, 1.2), (0, 0, 0.8)),
        'close': ((1.3, 0.5, 0.9), (0, 0, 0.4)),
        'game': ((2.5, 0, 6.0), (0, 0, 0.6)),
    }
    for view, (eye, look) in views.items():
        cam.location = eye
        direction = Vector(look) - Vector(eye)
        cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = 30
        scene.render.filepath = os.path.join(ART_DIR, f'gildwreath_{view}.png')
        bpy.ops.render.render(write_still=True)
        print(f'gildwreath: rendered {scene.render.filepath}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    reset()
    export(build())
    if '--render' in argv:
        render_sheet()


main()
