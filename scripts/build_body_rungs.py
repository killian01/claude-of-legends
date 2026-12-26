"""The light rung of the made bodies: the same body at a fraction of its triangles.

A page that draws a match a few frames a second spends them on triangles, and a
made body is the heaviest thing on a champion. When the quality ladder has
stepped down to its shadowless rungs (src/render/quality_dial.ts), the renderer
swaps each made body's geometry for this lighter one (src/render/champions/
body_rung.ts): the skeleton, the clips, the texture and the material stay the
shipped body's, so only the mesh is written here.

For each body named below the script imports its shipped GLB
(public/models/champions/<id>.glb), collapses the skinned mesh to the
target count (the bone weights and the UVs carry over), and exports the mesh
with its skin and no clip or image to public/models/champions/<id>_lite.glb.
A body cut into parts (Sylra, Elowen) is collapsed part by part, the edges
two parts share held in place, then joined into one mesh: its parts wear one
material, so the light body is also one draw where the full one is seven or
eight. A held thing that is no part of the skin (Sylra's staff) stays as it is.
tests/body_rungs.test.ts holds the file to its body: the same joints in the
same order, the same bounds, the triangle budget.

Vesk is built as a pair by build_vesk_body.py. This script can render that pair.

Usage (one command, writes the other light bodies, and with --render a still of
each beside its full body under art_src/body_rungs/):

  /opt/blender/blender-4.2.23-linux-x64/blender -b --factory-startup \\
      --python scripts/build_body_rungs.py -- [--render] [--only <id>]
"""

import json
import math
import os
import struct
import sys

import bmesh
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pack_body

from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
MODELS = os.path.join(ROOT, 'public', 'models', 'champions')
ART_DIR = os.path.join(ROOT, 'art_src', 'body_rungs')

# The light body's triangles: at most half of the shipped body's (26,000 for
# the two finished here, 15,553 and 10,418 for the two made elsewhere, 20,213
# and 19,493 for the two of several parts), enough for the silhouette, the
# hands and the face at the distance a match is drawn.
LITE_TRIS = {
    'dain': 7000,
    'ysmer': 7400,
    'korrath': 5000,
    'vesk': 5000,
    'sylra': 7600,
    # The halo's second side is drawn on top of these.
    'elowen': 7700,
}

# The bodies of several parts, and the share of its triangles a part keeps
# beside the others' (1 when it is not named): what a player reads first
# (a head under its hat, a thin cloth's edge) gives up less.
PARTS = {
    'sylra': {
        'Sylra_Head': 1.3,
        'Sylra_Hat': 1.5,
        # Any less and an elbow caves in during the fall.
        'Sylra_ArmLeft': 1.25,
        'Sylra_ArmRight': 1.25,
    },
    'elowen': {
        'Elowen_Halo': 3.0,
        'Elowen_SleeveLeft': 1.6,
        'Elowen_SleeveRight': 1.6,
        # Already sparse: any less of it folds over on the front panel.
        'Elowen_Skirt': 6.0,
    },
}


# Drawn from both sides (`twoSidedMeshes` in the manifest).
TWO_SIDED = ('Elowen_Halo',)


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
    bodies = [o for o in bpy.data.objects
              if o.type == 'MESH' and o.parent == rigs[0] and o.parent_type != 'BONE']
    if len(bodies) != 1:
        fail(f'{champion}: expected one skinned mesh, found {len(bodies)}')
    for o in list(bpy.data.objects):
        if o not in (rigs[0], bodies[0]):
            bpy.data.objects.remove(o, do_unlink=True)
    return rigs[0], bodies[0]


def import_parts(champion):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, f'{champion}.glb'))
    rigs = [o for o in bpy.data.objects if o.type == 'ARMATURE']
    if len(rigs) != 1:
        fail(f'{champion}: expected one armature, found {len(rigs)}')
    parts = sorted(
        (o for o in bpy.data.objects
         if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)),
        key=lambda o: o.name,
    )
    if len(parts) < 2:
        fail(f'{champion}: expected several skinned parts, found {len(parts)}')
    if len({p.data.materials[0].name for p in parts}) != 1:
        fail(f'{champion}: its parts wear several materials, one mesh cannot draw them')
    unknown = set(PARTS[champion]) - {p.name for p in parts}
    if unknown:
        fail(f'{champion}: no part named {sorted(unknown)}')
    for o in list(bpy.data.objects):
        if o != rigs[0] and o not in parts:
            bpy.data.objects.remove(o, do_unlink=True)
    return rigs[0], parts


def weld(body):
    """Join the copies a file keeps of one vertex along its texture seams.

    The copies carry the same weights and the texture lives on the corners,
    so only the surface is closed: a collapse then has no seam to open.
    """
    mesh = bmesh.new()
    mesh.from_mesh(body.data)
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=1e-6)
    mesh.to_mesh(body.data)
    mesh.free()


def compact(path):
    """Weights on a byte and texture coordinates on two, both plain glTF 2.0.

    Thin foliage and ribbons split into many vertices, and the floats weigh
    more than the shape. The four weights of a vertex still sum to one.
    """
    raw = open(path, 'rb').read()
    size = struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:20 + size])
    data = raw[28 + size:]
    blobs = []
    for view in doc['bufferViews']:
        start = view.get('byteOffset', 0)
        blobs.append(data[start:start + view['byteLength']])
    attributes = doc['meshes'][0]['primitives'][0]['attributes']

    def floats(name, width):
        entry = doc['accessors'][attributes[name]]
        if entry['componentType'] != 5126 or entry.get('byteOffset', 0):
            fail(f'{path}: {name} is not a plain float accessor')
        return entry, list(struct.iter_unpack(f'<{width}f', blobs[entry['bufferView']]))

    entry, rows = floats('WEIGHTS_0', 4)
    out = bytearray()
    for row in rows:
        total = sum(row)
        units = [round(255 * w / total) for w in row]
        units[row.index(max(row))] += 255 - sum(units)
        out += bytes(units)
    blobs[entry['bufferView']] = bytes(out)
    entry.update(componentType=5121, normalized=True)

    entry, rows = floats('TEXCOORD_0', 2)
    if any(not 0 <= c <= 1 for row in rows for c in row):
        fail(f'{path}: a texture coordinate falls outside the picture')
    blobs[entry['bufferView']] = b''.join(
        struct.pack('<2H', *(round(c * 65535) for c in row)) for row in rows)
    entry.update(componentType=5123, normalized=True)
    entry.pop('min', None)
    entry.pop('max', None)

    data = bytearray()
    for view, blob in zip(doc['bufferViews'], blobs):
        view.update(byteOffset=len(data), byteLength=len(blob))
        data += blob + bytes(-len(blob) % 4)
    doc['buffers'][0]['byteLength'] = len(data)
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(data)))
        f.write(struct.pack('<I4s', len(text), b'JSON') + text)
        f.write(struct.pack('<I4s', len(data), b'BIN\0') + data)
    print(f'body_rungs: {path} at {os.path.getsize(path)} bytes')


def shared_edges(parts):
    """Hold the vertices two parts have in common: no crack between them."""
    owners = {}
    for part in parts:
        for v in part.data.vertices:
            owners.setdefault(tuple(round(c, 5) for c in v.co), set()).add(part.name)
    held = {}
    for part in parts:
        shared = [v.index for v in part.data.vertices
                  if len(owners[tuple(round(c, 5) for c in v.co)]) > 1]
        held[part.name] = len(shared)
        if shared:
            part.vertex_groups.new(name='Shared').add(shared, 1, 'REPLACE')
    print('body_rungs: vertices held between parts', held)
    return held


def both_sides(part):
    """Every face a second time, turned over: the joined mesh wears one
    front-sided material, and the full body's part is drawn from both sides."""
    bm = bmesh.new()
    bm.from_mesh(part.data)
    twice = bmesh.ops.duplicate(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:])['geom']
    bmesh.ops.reverse_faces(bm, faces=[f for f in twice if isinstance(f, bmesh.types.BMFace)])
    bm.to_mesh(part.data)
    bm.free()


def collapse_parts(champion, parts):
    """Every part to its share of the target, then one mesh."""
    for part in parts:
        weld(part)
    held = shared_edges(parts)
    size = {p.name: sum(len(f.vertices) - 2 for f in p.data.polygons) for p in parts}
    share = {n: size[n] * PARTS[champion].get(n, 1) for n in size}
    whole, left = {}, LITE_TRIS[champion]
    # A part whose share would pass its own count keeps it whole.
    for n in sorted(share, key=lambda n: size[n] / share[n]):
        rest = sum(share[m] for m in share if m not in whole)
        whole[n] = min(size[n], round(left * share[n] / rest))
        left -= whole[n]
    for part in parts:
        collapse(part, whole[part.name], 'Shared' if held[part.name] else None)
        if part.name in TWO_SIDED:
            both_sides(part)
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    body = max(parts, key=lambda p: size[p.name])
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    after = sum(len(f.vertices) - 2 for f in body.data.polygons)
    print(f'body_rungs: {champion} {sum(size.values())} -> {after} triangles, one mesh')
    return body


def fall_contacts(rig, body, near=.001):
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
        support.update(v.index for v in ev.data.vertices if v.co.z < near)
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
    full_meshes = [o for o in placed[0] if o.type == 'MESH' and o.parent]
    full_mesh = max(full_meshes, key=lambda o: len(o.data.vertices))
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
    for o in (*full_meshes, lite_mesh):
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
        if champion in PARTS:
            rig, parts = import_parts(champion)
            body = collapse_parts(champion, parts)
            out = os.path.join(MODELS, f'{champion}_lite.glb')
            export_mesh(rig, body, out)
            compact(out)
            continue
        rig, body = import_body(champion)
        protect = fall_contacts(rig, body) if champion == 'dain' else None
        if champion == 'ysmer':
            protect = fall_contacts(rig, body, .006)
            folds = body.vertex_groups[protect]
            held = {v.index for v in body.data.vertices if any(g.group == folds.index for g in v.groups)}
            folds.add([v.index for v in body.data.vertices
                       if v.index not in held and (.26 < v.co.z < .32 or (.6 < v.co.z and .11 < abs(v.co.x) < .24)
                       or v.co.z < .02)],
                      .75, 'REPLACE')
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
