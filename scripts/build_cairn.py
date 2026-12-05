"""The Cairn: one of Cairnhold's three goals (docs/design/cairnhold.md).

Builds, from nothing, public/models/effects/cairn.glb: a stack of five
rough flat stones a little taller than a champion, four small stones about
its foot, and a crown stone of light on top. Authored in meters, its foot
at the origin, up +Z here (+Y once exported); the game stands it at the
heart of each cairn's ring (src/render/planet_goals.ts).

Material names are a contract with the loader (src/render/sunpith.ts):
  light*      is drawn unlit; the crown ('light_crown') is authored white
              and takes the cairn's holder color in the game;
  any other   keeps its authored color, lit.

Usage (one command, writes the GLB and, with --render, stills under
art_src/cairn/ with a 1.8 m post and the Sunpith beside it):

  /opt/blender/blender-4.2.23-linux-x64/blender -b --factory-startup \\
      --python scripts/build_cairn.py -- [--render]
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'effects', 'cairn.glb')
ART_DIR = os.path.join(ROOT, 'art_src', 'cairn')

COLORS = {
    'light_crown': (1.0, 1.0, 1.0),
    'stone': (0.46, 0.44, 0.40),
    'stone_dark': (0.30, 0.29, 0.27),
    'moss': (0.24, 0.34, 0.16),
}

# The stack, foot to top: (half width, half depth, half height, turn).
STACK = [
    (0.62, 0.52, 0.17, 0.0),
    (0.52, 0.44, 0.16, 0.7),
    (0.43, 0.36, 0.15, 1.6),
    (0.34, 0.29, 0.14, 2.3),
    (0.26, 0.22, 0.12, 3.1),
]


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
    bsdf.inputs['Roughness'].default_value = 0.9
    if name.startswith('light'):
        bsdf.inputs['Emission Color'].default_value = (*col, 1)
        bsdf.inputs['Emission Strength'].default_value = 3.0
    return mat


def link(name, me, mat_name, smooth=False):
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(material(mat_name))
    for p in ob.data.polygons:
        p.use_smooth = smooth
    return ob


def stone(name, rng, size, at, turn, mat_name, rough=0.12):
    """A rough flat stone: a low icosphere squashed to `size`, its points
    nudged by `rough` of their reach, turned about up and set at `at`."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in bm.verts:
        k = 1.0 + rng.uniform(-rough, rough)
        v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, v.co.z * size[2] * k))
        # A flat seat under and over each stone, as a stack is laid.
        if v.co.z < -size[2] * 0.6:
            v.co.z = -size[2] * 0.6
        if v.co.z > size[2] * 0.7:
            v.co.z = size[2] * 0.7
    c, s = math.cos(turn), math.sin(turn)
    for v in bm.verts:
        x, y = v.co.x, v.co.y
        v.co = Vector((x * c - y * s + at[0], x * s + y * c + at[1], v.co.z + at[2]))
    bm.to_mesh(me)
    bm.free()
    return link(name, me, mat_name)


def build():
    rng = random.Random(7)
    parts = []
    z = 0.0
    for i, (hw, hd, hh, turn) in enumerate(STACK):
        z += hh * 0.6
        off = (rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04))
        mat = 'stone' if i % 2 == 0 else 'stone_dark'
        parts.append(stone(f'stone{i}', rng, (hw, hd, hh), (off[0], off[1], z), turn, mat))
        z += hh * 0.7
    # The crown: a stone of light on the top of the stack.
    parts.append(stone('crown', rng, (0.2, 0.2, 0.2), (0, 0, z + 0.14), 0.4, 'light_crown', 0.08))
    # Four small stones about its foot, one with moss.
    for k in range(4):
        a = k * math.pi / 2 + 0.5
        r = 0.85 + rng.uniform(-0.08, 0.08)
        mat = 'moss' if k == 2 else 'stone_dark'
        parts.append(
            stone(f'foot{k}', rng, (0.2, 0.17, 0.12), (r * math.cos(a), r * math.sin(a), 0.06),
                  a, mat)
        )
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = 'cairn'
    ob.data.name = 'cairn'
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
    print(f'cairn: wrote {OUT} ({os.path.getsize(OUT)} bytes)')


def render_sheet():
    os.makedirs(ART_DIR, exist_ok=True)
    reset()
    build()
    peer = os.path.join(ROOT, 'public', 'models', 'effects', 'sunpith.glb')
    try:
        bpy.ops.import_scene.gltf(filepath=peer)
        for o in bpy.context.selected_objects:
            if o.parent is None:
                o.location = (0, 1.3, 0.3)
                o.scale = (2, 2, 2)
    except Exception as err:  # noqa: BLE001
        print(f'cairn: no peer in the sheet ({err})')
    post = bpy.data.meshes.new('post')
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.04, radius2=0.04, depth=1.8)
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector((0, -1.2, 0.9)))
    bm.to_mesh(post)
    bm.free()
    COLORS['post'] = (0.12, 0.12, 0.14)
    link('post', post, 'post')
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
    ground = bpy.context.active_object
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.45, 0.36, 0.22, 1)
    ground.data.materials.append(gm)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 32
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
        'front': ((4.2, 0, 1.3), (0, 0, 0.8)),
        'side': ((0.4, 4.2, 1.6), (0, 0, 0.8)),
        'game': ((3.0, 0, 7.5), (0, 0, 0.6)),
    }
    for view, (eye, look) in views.items():
        cam.location = eye
        direction = Vector(look) - Vector(eye)
        cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = 30
        scene.render.filepath = os.path.join(ART_DIR, f'cairn_{view}.png')
        bpy.ops.render.render(write_still=True)
        print(f'cairn: rendered {scene.render.filepath}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    reset()
    export(build())
    if '--render' in argv:
        render_sheet()


main()
