"""Stills of made bodies side by side, posed on a clip frame, rendered in Cycles.

    blender -b --factory-startup --python scripts/body_stills.py -- \
        out.png <glb>:<clip>:<frame>:<height> [<glb>:<clip>:<frame>:<height> ...] \
        [--yaw 30] [--size 1024] [--samples 64] [--elev 8] [--close]

Each body is imported, scaled to the height the manifest gives it (world
units), posed on the clip's frame (24 fps), turned to face the lens at `yaw`
degrees (0 is straight on, positive shows its right side), and stood in a row
on a dark ground under three lights (key, fill, rim). The working picture of
the made bodies: a body beside the best of its family, in the same light and
at the same scale (docs/design/own-bodies.md). Nothing here ships.
"""

import math
import sys

import bpy
from mathutils import Vector


def parse():
    argv = sys.argv[sys.argv.index('--') + 1 :]
    out = argv[0]
    opts = {'yaw': 30.0, 'size': 1024, 'samples': 64, 'elev': 8.0, 'close': False}
    bodies = []
    i = 1
    while i < len(argv):
        a = argv[i]
        if a == '--close':
            opts['close'] = True
        elif a.startswith('--'):
            opts[a[2:]] = float(argv[i + 1])
            i += 1
        else:
            path, clip, frame, height = a.rsplit(':', 3)
            bodies.append((path, clip, float(frame), float(height)))
        i += 1
    return out, bodies, opts


def import_body(path, clip, frame, height):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in new if o.parent is None]
    holder = bpy.data.objects.new('holder', None)
    bpy.context.scene.collection.objects.link(holder)
    for r in roots:
        r.parent = holder
    # The importer names a clip after its object when several objects carry
    # it (`Idle_SylraRig`, `Idle_Sylra_Staff`); a lone rig keeps the name.
    posed = 0
    for o in new if clip != '-' else []:
        action = bpy.data.actions.get(f'{clip}_{o.name}')
        if action is None and o.type == 'ARMATURE':
            action = bpy.data.actions.get(clip)
        if action is None:
            if o.animation_data is not None:
                o.animation_data.action = None
            continue
        if o.animation_data is None:
            o.animation_data_create()
        for t in list(o.animation_data.nla_tracks):
            o.animation_data.nla_tracks.remove(t)
        # The scene renders at frame 0 for every body: each clip is laid on
        # a strip that starts `frame` frames before it.
        o.animation_data.action = None
        track = o.animation_data.nla_tracks.new()
        strip = track.strips.new(action.name, 0, action)
        strip.frame_start_ui = -frame
        posed += 1
    if clip != '-' and posed == 0:
        names = [a.name for a in bpy.data.actions]
        raise SystemExit(f'no clip {clip} in {path}: {names}')
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()
    lo, hi = bounds([o for o in new if o.type == 'MESH'])
    scale = height / max(1e-6, hi.z - lo.z)
    holder.scale = (scale, scale, scale)
    bpy.context.view_layer.update()
    lo, hi = bounds([o for o in new if o.type == 'MESH'])
    holder.location.z -= lo.z
    return holder, new


def bounds(meshes):
    # The importer's bone shapes are meshes too, hidden: they are not the body.
    meshes = [o for o in meshes if o.visible_get()]
    dg = bpy.context.evaluated_depsgraph_get()
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in meshes:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            p = ev.matrix_world @ v.co
            lo = Vector(map(min, lo, p))
            hi = Vector(map(max, hi, p))
        ev.to_mesh_clear()
    return lo, hi


def main():
    out, bodies, opts = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    placed = []
    for path, clip, frame, height in bodies:
        placed.append((import_body(path, clip, frame, height), height))
    # Bodies made for the game face +Z in glTF, -Y in Blender: turn each to
    # face the lens (which looks along +Y) with `yaw` of its right shown.
    gap = 3.2
    x0 = -gap * (len(placed) - 1) / 2
    tallest = max(h for _, h in placed)
    for i, ((holder, _), _) in enumerate(placed):
        holder.rotation_euler = (0, 0, math.radians(opts['yaw']))
        holder.location.x = x0 + gap * i
    bpy.context.view_layer.update()
    meshes = [o for (_, new), _ in placed for o in new if o.type == 'MESH']
    lo, hi = bounds(meshes)
    print('BOUNDS', tuple(lo), tuple(hi))
    tallest = hi.z - lo.z
    # The ground: a dark disc, slightly glossy.
    bpy.ops.mesh.primitive_circle_add(vertices=96, radius=40, fill_type='NGON')
    ground = bpy.context.active_object
    mat = bpy.data.materials.new('ground')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (0.035, 0.037, 0.045, 1)
    bsdf.inputs['Roughness'].default_value = 0.55
    ground.data.materials.append(mat)
    world = bpy.data.worlds.new('w')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.012, 0.014, 0.02, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0

    def light(name, kind, energy, loc, size, color=(1, 1, 1)):
        data = bpy.data.lights.new(name, kind)
        data.energy = energy
        data.color = color
        if kind == 'AREA':
            data.size = size
        obj = bpy.data.objects.new(name, data)
        obj.location = loc
        scene.collection.objects.link(obj)
        direction = Vector((0, 0, tallest * 0.55)) - Vector(loc)
        obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    width = hi.x - lo.x + 0.8
    light('key', 'AREA', 2600 * max(1, len(placed) / 2), (-6, -9, 9), 6, (1.0, 0.95, 0.88))
    light('fill', 'AREA', 900 * max(1, len(placed) / 2), (8, -7, 4), 8, (0.8, 0.88, 1.0))
    light('rim', 'AREA', 2200, (2, 9, 8), 6, (0.85, 0.9, 1.0))
    cam_data = bpy.data.cameras.new('cam')
    cam_data.lens = 50
    cam = bpy.data.objects.new('cam', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    frame_h = tallest * (1.12 if not opts['close'] else 0.6)
    aspect = max(1.0, width / (frame_h * 1.0)) if not opts['close'] else 1.0
    fov = 2 * math.atan(18 / 50)
    dist = max(frame_h, width / aspect) / (2 * math.tan(fov / 2)) * 1.05
    if opts['close']:
        # The upper body of the first figure: the face, the chest, the hands.
        dist = frame_h / (2 * math.tan(fov / 2)) * 1.05
    elev = math.radians(opts['elev'])
    look = Vector(((lo.x + hi.x) / 2, 0, lo.z + tallest * (0.5 if not opts['close'] else 0.7)))
    cam.location = look + Vector((0, -math.cos(elev) * dist, math.sin(elev) * dist))
    cam.rotation_euler = (look - cam.location).to_track_quat('-Z', 'Y').to_euler()
    size = int(opts['size'])
    scene.render.resolution_x = size
    scene.render.resolution_y = size if aspect <= 1 else max(256, int(size / aspect))
    if aspect > 1:
        cam_data.sensor_fit = 'HORIZONTAL'
        cam_data.sensor_width = 36 * 1.0
        dist_w = width * 1.08 / (2 * math.tan(fov / 2))
        cam.location = look + Vector((0, -math.cos(elev) * dist_w, math.sin(elev) * dist_w))
        cam.rotation_euler = (look - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = int(min(128, opts['samples']))
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'AgX'
    scene.frame_set(0)
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print('WROTE', out)


main()
