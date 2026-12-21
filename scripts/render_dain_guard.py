"""Stills of Cinder Guard beside Dain's body, to look at before the game does.

    blender -b --factory-startup --python scripts/render_dain_guard.py -- \
        <guard.glb> <out_dir> [--body public/models/champions/dain.glb] [--engine cycles]

Writes one still a beat (the landing at its height, the guard held, the
guard thrown out) from the match camera's angle and from close, the body
standing in its idle at the origin. Fire is drawn as emission on black, so
the still reads like the game's additive drawing.
"""

import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1 :]
GUARD, OUT = argv[0], argv[1]
BODY = argv[argv.index('--body') + 1] if '--body' in argv else 'public/models/champions/dain.glb'
ENGINE = argv[argv.index('--engine') + 1] if '--engine' in argv else 'cycles'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def painted(obj, look, strength=1.0):
    """The game's drawing of a part, from its colour attribute: `add` is
    light only (additive fire), `unlit` the paint as it is (the basalt),
    `over` the paint over the ground by its alpha (the scorch)."""
    layer = obj.data.color_attributes[0].name
    images = [
        n.image
        for slot in obj.material_slots
        if slot.material and slot.material.use_nodes
        for n in slot.material.node_tree.nodes
        if n.type == 'TEX_IMAGE' and n.image
    ]
    mat = bpy.data.materials.new(f'{obj.name}_look')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    col = nodes.new('ShaderNodeVertexColor')
    col.layer_name = layer
    emit = nodes.new('ShaderNodeEmission')
    emit.inputs['Strength'].default_value = strength
    links.new(col.outputs['Color'], emit.inputs['Color'])
    if images:
        # The picture times the baked light, as the game multiplies them.
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = images[0]
        mul = nodes.new('ShaderNodeMix')
        mul.data_type = 'RGBA'
        mul.blend_type = 'MULTIPLY'
        mul.inputs['Factor'].default_value = 1.0
        links.new(tex.outputs['Color'], mul.inputs['A'])
        links.new(col.outputs['Color'], mul.inputs['B'])
        links.new(mul.outputs['Result'], emit.inputs['Color'])
    transp = nodes.new('ShaderNodeBsdfTransparent')
    if look == 'add':
        add = nodes.new('ShaderNodeAddShader')
        links.new(emit.outputs[0], add.inputs[0])
        links.new(transp.outputs[0], add.inputs[1])
        links.new(add.outputs[0], out.inputs['Surface'])
    elif look == 'over':
        mix = nodes.new('ShaderNodeMixShader')
        links.new(col.outputs['Alpha'], mix.inputs['Fac'])
        links.new(transp.outputs[0], mix.inputs[1])
        links.new(emit.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], out.inputs['Surface'])
    else:
        links.new(emit.outputs[0], out.inputs['Surface'])
    mat.blend_method = 'BLEND'
    obj.data.materials.clear()
    obj.data.materials.append(mat)


bpy.ops.import_scene.gltf(filepath=os.path.abspath(GUARD))
parts = {o.name: o for o in scene.objects if o.name.startswith('Dain_Guard')}
for name, obj in parts.items():
    if name == 'Dain_GuardWard':
        painted(obj, 'unlit')
    elif name == 'Dain_GuardScorch':
        painted(obj, 'over')
    else:
        painted(obj, 'add', 1.4)

before = set(scene.objects)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(BODY))
body = [o for o in scene.objects if o not in before]
for o in body:
    if o.animation_data and o.type == 'ARMATURE':
        idle = bpy.data.actions.get('Idle')
        if idle:
            o.animation_data.action = idle
scene.frame_set(1)
# The body is drawn at its height in the game (the manifest's 4.1).
tops = [
    (o.matrix_world @ Vector(c)).z
    for o in body
    if o.type == 'MESH'
    for c in o.bound_box
]
height = max(tops) if tops else 1
root = [o for o in body if o.parent is None]
for o in root:
    o.scale = o.scale * (4.1 / height)

ground_mat = bpy.data.materials.new('ground')
ground_mat.use_nodes = True
ground_mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.3, 0.26, 1)
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, -0.01))
bpy.context.active_object.data.materials.append(ground_mat)

world = bpy.data.worlds.new('w')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.03, 0.035, 0.05, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
sun = bpy.data.lights.new('sun', 'SUN')
sun.energy = 2.2
sun_obj = bpy.data.objects.new('sun', sun)
sun_obj.rotation_euler = (math.radians(40), 0, math.radians(30))
scene.collection.objects.link(sun_obj)

cam = bpy.data.cameras.new('cam')
cam.lens = 40
cam_obj = bpy.data.objects.new('cam', cam)
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj

if ENGINE == 'cycles':
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 32
else:
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
scene.render.resolution_x = 900
scene.render.resolution_y = 700
scene.view_settings.view_transform = 'AgX'


def set_pose(obj, pose):
    keys = obj.data.shape_keys
    if not keys:
        return
    for kb in keys.key_blocks[1:]:
        kb.value = 0
    lo = int(math.floor(pose))
    a = keys.key_blocks.get(f'Pose_{lo:02d}')
    b = keys.key_blocks.get(f'Pose_{lo + 1:02d}')
    if a:
        a.value = 1 - (pose - lo) if b else 1
    if b:
        b.value = pose - lo


def look(eye, at):
    cam_obj.location = eye
    d = Vector(at) - Vector(eye)
    cam_obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


BEATS = {
    'landing': {'Dain_GuardLanding': 3.5, 'Dain_GuardWard': 2.5, 'Dain_GuardSheath': None, 'Dain_GuardScorch': 0},
    'held': {'Dain_GuardLanding': None, 'Dain_GuardWard': 4, 'Dain_GuardSheath': 0, 'Dain_GuardScorch': 0},
    'burst': {'Dain_GuardLanding': None, 'Dain_GuardWard': 8, 'Dain_GuardSheath': None, 'Dain_GuardScorch': 0},
}
os.makedirs(OUT, exist_ok=True)
for beat, poses in BEATS.items():
    for name, pose in poses.items():
        obj = parts.get(name)
        if not obj:
            continue
        obj.hide_render = pose is None
        if pose is not None:
            set_pose(obj, pose)
    for view, eye in {'match': (0, -11, 12), 'close': (3.2, -6.5, 3.4)}.items():
        look(eye, (0, 0, 1.6))
        scene.render.filepath = os.path.join(os.path.abspath(OUT), f'{beat}_{view}.png')
        bpy.ops.render.render(write_still=True)
        print('wrote', scene.render.filepath)
