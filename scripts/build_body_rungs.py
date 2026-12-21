"""The light rung of the made bodies: the same body at a fraction of its triangles.

A page that draws a match a few frames a second spends them on triangles, and a
made body is the heaviest thing on a champion. When the quality ladder has
stepped down to its shadowless rungs (src/render/quality_dial.ts), the renderer
swaps each made body's geometry for this lighter one (src/render/champions/
body_rung.ts): the skeleton, the clips, the texture and the material stay the
shipped body's, so only the mesh is written here.

For each body named below the script imports its shipped GLB
(public/models/champions/<id>.glb), collapses the one skinned mesh to the
target count (the bone weights and the UVs carry over), and exports the mesh
with its skin and no clip or image to public/models/champions/<id>_lite.glb.
tests/body_rungs.test.ts holds the file to its body: the same joints in the
same order, the same bounds, the triangle budget.

Vesk is built as a pair by build_vesk_body.py. This script can render that pair.

Usage (one command, writes the other light bodies, and with --render a still of
each beside its full body under art_src/body_rungs/):

  /opt/blender/blender-4.2.23-linux-x64/blender -b --factory-startup \\
      --python scripts/build_body_rungs.py -- [--render] [--only <id>]
"""

import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pack_body

from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
MODELS = os.path.join(ROOT, 'public', 'models', 'champions')
ART_DIR = os.path.join(ROOT, 'art_src', 'body_rungs')

# The light body's triangles: at most half of the shipped body's (26,000 for
# the two finished here, 15,553 and 10,418 for the two made elsewhere), enough
# for the silhouette, the hands and the face at the distance a match is drawn.
# The bodies made of several meshes (Sylra, Elowen) are not on this rung.
LITE_TRIS = {
    'dain': 7000,
    'ysmer': 7000,
    'korrath': 5000,
    'vesk': 5000,
}


def fail(msg):
    print('BUILD FAILED:', msg)
    sys.exit(1)


def import_body(champion):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, f'{champion}.glb'))
    rigs = [o for o in bpy.data.objects if o.type == 'ARMATURE']
    if len(rigs) != 1:
        fail(f'{champion}: expected one armature, found {len(rigs)}')
    # The importer adds a sphere for the bones' display: only the skinned mesh counts.
    bodies = [o for o in bpy.data.objects if o.type == 'MESH' and o.parent == rigs[0]]
    if len(bodies) != 1:
        fail(f'{champion}: expected one skinned mesh, found {len(bodies)}')
    for o in list(bpy.data.objects):
        if o not in (rigs[0], bodies[0]):
            bpy.data.objects.remove(o, do_unlink=True)
    return rigs[0], bodies[0]


def fall_contacts(rig, body):
    """Protect the vertices used to ground the full rig during its fall."""
    tracks = rig.animation_data.nla_tracks
    for track in tracks:
        track.mute = True
    action = tracks['Death'].strips[0].action
    rig.animation_data.action = action
    support = set()
    for frame in range(round(action.frame_range[1]) + 1):
        bpy.context.scene.frame_set(frame)
        ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        support.update(v.index for v in ev.data.vertices if v.co.z < .001)
    rig.animation_data.action = None
    group = body.vertex_groups.new(name='FallContact')
    group.add(sorted(support), 1, 'REPLACE')
    return group.name


def collapse(body, target, protect=None):
    tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    mod = body.modifiers.new('Decimate', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = min(1.0, target / tris)
    mod.use_collapse_triangulate = True
    if protect:
        mod.vertex_group = protect
        mod.invert_vertex_group = True
        mod.vertex_group_factor = 1
    bpy.context.view_layer.objects.active = body
    # Ahead of the armature, so the bone weights carry over.
    bpy.ops.object.modifier_move_to_index(modifier='Decimate', index=0)
    bpy.ops.object.modifier_apply(modifier='Decimate')
    if protect:
        body.vertex_groups.remove(body.vertex_groups[protect])
    # The collapse drops the imported normals: smooth the surface again, the
    # creases of the costume kept.
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(60))
    after = sum(len(p.vertices) - 2 for p in body.data.polygons)
    print(f'body_rungs: {body.name} {tris} -> {after} triangles')
    return after


def export_mesh(rig, body, out):
    # Only the mesh and its skin are read by the renderer: no clip, no image.
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)
    if rig.animation_data:
        rig.animation_data_clear()
    for bone in rig.pose.bones:
        bone.location = (0, 0, 0)
        bone.rotation_quaternion = (1, 0, 0, 0)
        bone.rotation_euler = (0, 0, 0)
        bone.scale = (1, 1, 1)
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    body.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format='GLB',
        use_selection=True,
        export_materials='NONE',
        export_animations=False,
        export_def_bones=False,
        export_morph=False,
        export_tangents=False,
        export_extras=False,
    )
    pack_body.finish(out)
    print(f'body_rungs: wrote {out} ({os.path.getsize(out)} bytes)')


def render_pair(champion):
    """The full body and the light one side by side, front and three quarters."""
    os.makedirs(ART_DIR, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    placed = []
    for i, name in enumerate((champion, f'{champion}_lite')):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, f'{name}.glb'))
        new = [o for o in bpy.data.objects if o not in before]
        for o in new:
            if o.type == 'ARMATURE':
                # Both in the rest pose, so the two meshes are read alike.
                if o.animation_data:
                    o.animation_data_clear()
                for bone in o.pose.bones:
                    bone.location = (0, 0, 0)
                    bone.rotation_quaternion = (1, 0, 0, 0)
                    bone.scale = (1, 1, 1)
            if o.parent is None:
                o.location.x += (i - 0.5) * 1.1
        placed.append(new)
    # The light file has no image: lend it the full body's material.
    full_mesh = next(o for o in placed[0] if o.type == 'MESH' and o.parent)
    lite_mesh = next(o for o in placed[1] if o.type == 'MESH' and o.parent)
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o.parent is None:
            bpy.data.objects.remove(o, do_unlink=True)
    lite_mesh.data.materials.clear()
    lite_mesh.data.materials.append(full_mesh.data.materials[0])
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 32
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 768
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.05, 0.05, 0.07, 1)
    scene.world = world
    for k, (rot, energy) in enumerate((((0.9, 0, 0.5), 4.0), ((1.1, 0, 2.6), 2.0),
                                       ((0.4, 0, -2.2), 1.5))):
        sun = bpy.data.objects.new(f'sun{k}', bpy.data.lights.new(f'sun{k}', 'SUN'))
        sun.data.energy = energy
        sun.rotation_euler = rot
        bpy.context.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    bpy.context.view_layer.update()
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in (full_mesh, lite_mesh):
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    mid = (lo + hi) / 2
    size = max(hi.x - lo.x, hi.z - lo.z)
    for view, yaw in (('front', 0.0), ('three_quarters', 0.6)):
        d = size * 1.9
        eye = mid + Vector((math.sin(yaw) * d, -math.cos(yaw) * d, size * 0.15))
        cam.location = eye
        cam.rotation_euler = (mid - eye).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = 50
        scene.render.filepath = os.path.join(ART_DIR, f'{champion}_{view}.png')
        bpy.ops.render.render(write_still=True)
        print(f'body_rungs: rendered {scene.render.filepath}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    only = argv[argv.index('--only') + 1] if '--only' in argv else None
    names = [only] if only else list(LITE_TRIS)
    for champion in names:
        if champion == 'vesk':
            # Its own builder fits both original meshes at their folds.
            print('Keep vesk_lite.glb from scripts/build_vesk_body.py')
            continue
        rig, body = import_body(champion)
        protect = fall_contacts(rig, body) if champion == 'dain' else None
        if champion == 'ysmer':
            folds = body.vertex_groups.new(name='SleeveAndKnee')
            folds.add([v.index for v in body.data.vertices
                       if .26 < v.co.z < .32 or (.6 < v.co.z and .13 < abs(v.co.x) < .24)],
                      .75, 'REPLACE')
            protect = folds.name
        collapse(body, LITE_TRIS[champion], protect)
        if champion == 'ysmer':
            # Collapsing across a fold mixes the far sleeve back in.
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            from build_ysmer_body import fit
            fit(body)
        export_mesh(rig, body, os.path.join(MODELS, f'{champion}_lite.glb'))
    if '--render' in argv:
        for champion in names:
            render_pair(champion)


main()
