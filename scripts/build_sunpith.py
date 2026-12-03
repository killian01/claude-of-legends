"""The Sunpith: Seedwrest's carried goal (docs/design/seedwrest.md).

Builds, from nothing, public/models/effects/sunpith.glb: a glowing pith the
size of a head, a sun-gold core held in five curled husk fronds of bark,
three short shoots of light at its crown and a root knot under it. Authored
in meters, its foot at the origin, up +Z here (+Y once exported); the game
lifts it over its carrier's head or lays it bobbing on the ground
(src/render/planet_goals.ts).

Material names are a contract with the loader (src/render/sunpith.ts):
  light*      is drawn unlit in its authored color (the core, the shoots);
  any other   keeps its authored color, lit.

Usage (one command, writes the GLB and, with --render, stills under
art_src/sunpith/ with a 1.8 m post and Korrath's maul beside it):

  /opt/blender/blender-4.2.23-linux-x64/blender -b --factory-startup \\
      --python scripts/build_sunpith.py -- [--render]
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'effects', 'sunpith.glb')
ART_DIR = os.path.join(ROOT, 'art_src', 'sunpith')

COLORS = {
    'light': (1.0, 0.55, 0.08),
    'light_shoot': (0.55, 0.95, 0.18),
    'husk': (0.30, 0.20, 0.11),
    'husk_vein': (0.62, 0.48, 0.20),
    'root': (0.20, 0.13, 0.08),
}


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


def core():
    """The pith itself: an egg of light, fuller at the bottom."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    for v in bm.verts:
        z = v.co.z
        swell = 1.0 + 0.12 * (-z)
        v.co.x *= 0.2 * swell
        v.co.y *= 0.2 * swell
        v.co.z = 0.45 + z * 0.26
    me = bpy.data.meshes.new('core')
    bm.to_mesh(me)
    bm.free()
    return link('core', me, 'light')


def leaf(i, count):
    """A curled husk frond: from the root knot up the core's side, its tip
    bent outward, thick enough to read from the game's camera."""
    a = 2 * math.pi * i / count
    out = Vector((math.cos(a), math.sin(a), 0))
    side = Vector((-math.sin(a), math.cos(a), 0))
    rows = 7
    verts = []
    for k in range(rows + 1):
        s = k / rows
        z = 0.14 + s * 0.52
        # Hugs the core low, curls away near the tip.
        r = 0.13 + 0.12 * math.sin(s * math.pi * 0.85) + 0.16 * s * s * s
        w = 0.13 * math.sin(math.pi * (0.12 + 0.88 * s)) + 0.02
        c = out * r + Vector((0, 0, z))
        t = 0.035 * (1 - 0.6 * s)
        verts += [c - side * w, c + out * t, c + side * w, c - out * t * 0.4]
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
    ob = link(f'leaf{i}', me, 'husk')
    # A pale vein down the frond's outer face.
    vein = []
    for k in range(rows):
        s = k / rows
        z = 0.14 + s * 0.52
        r = 0.13 + 0.12 * math.sin(s * math.pi * 0.85) + 0.16 * s * s * s + 0.03
        vein.append(out * r + Vector((0, 0, z)))
    return [ob, tube(f'vein{i}', vein, 0.018, 'husk_vein', sides=5)]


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


def shoots():
    """Three short shoots of light at the crown, leaning apart."""
    parts = []
    for i in range(3):
        a = 2 * math.pi * i / 3 + 0.5
        d = Vector((math.cos(a), math.sin(a), 0))
        pts = [Vector((0, 0, 0.66)) + d * 0.02 * k + Vector((0, 0, 0.07 * k)) for k in range(4)]
        pts[-1] += d * 0.05
        parts.append(tube(f'shoot{i}', pts, 0.04, 'light_shoot', radii=[0.05, 0.045, 0.035, 0.015]))
    return parts


def root_knot():
    """The knot the fronds grow from, and three stub roots."""
    parts = []
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.13)
    for v in bm.verts:
        v.co.z = v.co.z * 0.7 + 0.14
    me = bpy.data.meshes.new('knot')
    bm.to_mesh(me)
    bm.free()
    parts.append(link('knot', me, 'root'))
    for i in range(3):
        a = 2 * math.pi * i / 3 + 1.0
        d = Vector((math.cos(a), math.sin(a), 0))
        pts = [d * 0.06 + Vector((0, 0, 0.12)), d * 0.15 + Vector((0, 0, 0.05)), d * 0.24]
        parts.append(tube(f'root{i}', pts, 0.035, 'root', radii=[0.045, 0.035, 0.015]))
    return parts


def build():
    parts = [core(), *shoots(), *root_knot()]
    for i in range(5):
        parts += leaf(i, 5)
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = 'sunpith'
    ob.data.name = 'sunpith'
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
    print(f'sunpith: wrote {OUT} ({os.path.getsize(OUT)} bytes)')


def render_sheet():
    os.makedirs(ART_DIR, exist_ok=True)
    reset()
    ob = build()
    ob.location = (0, 0, 0)
    held = build()
    held.location = (0, -1.0, 1.9)
    peer = os.path.join(ROOT, 'public', 'models', 'champions', 'korrath_maul.glb')
    try:
        bpy.ops.import_scene.gltf(filepath=peer)
        for o in bpy.context.selected_objects:
            if o.parent is None:
                o.location = (0, 1.0, 0)
    except Exception as err:  # noqa: BLE001
        print(f'sunpith: no peer in the sheet ({err})')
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
    scene.cycles.samples = 48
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
        scene.render.filepath = os.path.join(ART_DIR, f'sunpith_{view}.png')
        bpy.ops.render.render(write_still=True)
        print(f'sunpith: rendered {scene.render.filepath}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    reset()
    export(build())
    if '--render' in argv:
        render_sheet()


main()
