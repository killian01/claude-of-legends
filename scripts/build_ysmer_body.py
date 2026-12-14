"""Ysmer's body: finishes the raw rigged generation into the shipped GLB.

    blender -b --factory-startup --python scripts/build_ysmer_body.py -- \
        <raw ysmer.glb> public/models/champions/ysmer.glb [--blend art_src/ysmer/ysmer.blend]

The raw file is the generator's rigged biped (docs/ysmer-model.md): one mesh of
about 1.5 million faces, three 2048 textures, a 41-bone rig facing +X and five
clips named `<preset>_Armature`. This script, from nothing but that file:

- keeps the rig and the body, renamed `YsmerRig` and `Ysmer_Body`, and drops the
  importer's helper shapes;
- collapses the body to about TARGET_TRIS triangles, its bone weights kept;
- turns her to face -Y like every body made for the game (+Z once in glTF);
- keeps the base colour only, at 1024, as JPEG (the peers' one-texture look);
- renames the clips to the manifest's names, trims each to the beat it plays,
  starts each at frame 0, takes the run's travel out (in place) and makes it
  a stride that plants near her move speed (scripts/own_body.py), and adds a
  fall to the death (the raw defeat staggers and stays standing);
- writes the GLB and a summary (`ysmer.export.json`, not committed)
  under art_src/ysmer/ with the clips' lengths and the right hand on the attack's
  release.
"""

import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import own_body as ob  # noqa: E402

TARGET_TRIS = 26000
TEXTURE = 1024

# Clip name in the raw file -> (shipped name, first frame, last frame) at 24 fps.
# The raw clips carry long rests before and after the gesture; the window is the
# gesture itself (read from the contact sheets of the raw clips).
CLIPS = {
    'idle_Armature': ('Idle', None, None),
    'run_Armature': ('Walk', None, None),
    # The lantern raised overhead and swung down at the target; cut while she
    # is still bowed over the swing, the crossfade brings her back.
    'slash_Armature': ('Attack', 26, 76),
    # The free hand gathers, then thrusts out and holds.
    'cast_a_spell_Armature': ('Cast', 30, 72),
    # The stagger of being struck, before it would recover.
    'defeat_02_Armature': ('Death', 22, 56),
}
# Frame (after the trim) where the attack's swing reaches its bottom.
ATTACK_RELEASE_FRAME = 30
# The fall added to the death (frames after the trim, degrees, metres).
TOPPLE_START = 14
TOPPLE_END = 34
TOPPLE_DEGREES = 84
TOPPLE_LIFT = 0.07
DEATH_END = 60
IN_PLACE = ('Walk',)
# The raw run is a sprint, far faster than she crosses the ground: it is made
# a stride as Dain's is (scripts/own_body.py), 60% of its way from her
# standing pose and half as long again, so her feet plant near her speed.
STRIDE_SWING = 0.6
STRIDE_TEMPO = 1.5
# Her stance. The raw idle holds both arms out from the coat, near the T pose
# the body was made in, and the lamp pole stood beside a hanging wrist. The
# arms are set at the idle's first frame (world directions, she faces -Y and
# her right hand is on +X), parents first, and the same turn is carried over
# every frame of the idle, so her breathing and weight shifts stay. The right
# fist comes forward at the elbow's height, closed on the pole, which stands
# planted beside her foot; the left arm hangs close against the coat.
STANCE = (
    ('R_Upperarm', (0.55, -0.05, -1.0)),
    ('R_Forearm', (0.5, -1.0, -0.2)),
    ('R_Hand', (0.3, -1.0, -0.12)),
    ('L_Upperarm', (0.1, -0.06, -1.0)),
    ('L_Forearm', (0.06, -0.42, -1.0)),
    ('L_Hand', (0.04, -0.5, -1.0)),
)
# On the stride the pole hand keeps this share of the run's swing around the
# stance, so the pole is carried, not pumped like a free arm.
POLE_ARM = ('R_Clavicle', 'R_Upperarm', 'R_Forearm', 'R_Hand')
POLE_ARM_SWING = 0.2
# Where the fist closes, as a share of the hand bone from the wrist.
GRIP_ALONG = 0.6


def args():
    argv = sys.argv[sys.argv.index('--') + 1 :]
    raw, out = argv[0], argv[1]
    blend = None
    if '--blend' in argv:
        blend = argv[argv.index('--blend') + 1]
    return raw, out, blend


def fail(msg):
    print('BUILD FAILED:', msg)
    sys.exit(1)


def import_raw(raw):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 24
    bpy.ops.import_scene.gltf(filepath=raw)
    rigs = [o for o in bpy.data.objects if o.type == 'ARMATURE']
    if len(rigs) != 1:
        fail(f'expected one armature, found {len(rigs)}')
    rig = rigs[0]
    bodies = [o for o in bpy.data.objects if o.type == 'MESH' and o.parent == rig]
    if len(bodies) != 1:
        fail(f'expected one skinned mesh, found {len(bodies)}')
    body = bodies[0]
    for o in list(bpy.data.objects):
        if o not in (rig, body):
            bpy.data.objects.remove(o, do_unlink=True)
    rig.name = 'YsmerRig'
    rig.data.name = 'YsmerRig'
    body.name = 'Ysmer_Body'
    body.data.name = 'Ysmer_Body'
    return rig, body


def decimate(body):
    tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    ratio = min(1.0, TARGET_TRIS / tris)
    mod = body.modifiers.new('Decimate', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = body
    while body.modifiers[0].name != 'Decimate':
        bpy.ops.object.modifier_move_up(modifier='Decimate')
    bpy.ops.object.modifier_apply(modifier='Decimate')
    print('decimated', tris, '->', len(body.data.polygons))


def face_minus_y(rig, body):
    # The raw rig walks toward +X; a quarter turn clockwise seen from above
    # takes +X to -Y. Applied to the rig's rest and the mesh alike, so the
    # bone-local keys of every clip stay valid.
    turn = Matrix.Rotation(-math.pi / 2, 4, 'Z')
    for o in (rig, body):
        o.matrix_world = turn @ o.matrix_world
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def material(body):
    mats = body.data.materials
    if len(mats) != 1:
        fail(f'expected one material, found {len(mats)}')
    mat = mats[0]
    mat.name = 'Ysmer_Body'
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    color_link = bsdf.inputs['Base Color'].links
    if not color_link:
        fail('the body has no base colour texture')
    tex = color_link[0].from_node
    image = tex.image
    image.name = 'Ysmer_basecolor'
    if image.size[0] > TEXTURE:
        image.scale(TEXTURE, TEXTURE)
    # Base colour only: drop the normal and ORM maps, like the peers.
    for node in list(nt.nodes):
        if node.type == 'TEX_IMAGE' and node.name != tex.name:
            nt.nodes.remove(node)
        elif node.type in ('NORMAL_MAP', 'SEPARATE_COLOR', 'SEPARATE_RGB'):
            nt.nodes.remove(node)
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = 0.85
    for img in list(bpy.data.images):
        if img.name != image.name:
            bpy.data.images.remove(img)


def keyed_range(action):
    lo, hi = math.inf, -math.inf
    for fc in action.fcurves:
        for kp in fc.keyframe_points:
            lo = min(lo, kp.co.x)
            hi = max(hi, kp.co.x)
    return lo, hi


def trim(action, first, last):
    lo, hi = keyed_range(action)
    a = lo if first is None else first
    b = hi if last is None else last
    for fc in action.fcurves:
        # Pin the window's edges with sampled keys before cutting outside them.
        va, vb = fc.evaluate(a), fc.evaluate(b)
        for kp in reversed(list(fc.keyframe_points)):
            if kp.co.x < a - 1e-4 or kp.co.x > b + 1e-4:
                fc.keyframe_points.remove(kp, fast=True)
        fc.keyframe_points.insert(a, va, options={'FAST'})
        fc.keyframe_points.insert(b, vb, options={'FAST'})
    # The raw keys sit every 0.8 frame (30 a second); the exporter samples
    # whole frames. The window is stretched to a whole number of frames so
    # its last sample is its last pose, and a cycle closes on itself.
    frames = max(1, round(b - a))
    stretch = frames / (b - a)
    for fc in action.fcurves:
        for kp in fc.keyframe_points:
            kp.co.x = (kp.co.x - a) * stretch
            kp.handle_left.x = (kp.handle_left.x - a) * stretch
            kp.handle_right.x = (kp.handle_right.x - a) * stretch
            kp.interpolation = 'LINEAR'
        fc.update()
    return frames


def cycle_end(action):
    # The raw run does not close: its last key is not its first pose. The
    # end is the frame, past half the clip, whose pose lies nearest the
    # first frame's over every rotation channel.
    lo, hi = keyed_range(action)
    rots = [fc for fc in action.fcurves if 'rotation' in fc.data_path]
    start = [fc.evaluate(lo) for fc in rots]
    best, best_cost = hi, math.inf
    f = lo + (hi - lo) / 2
    while f <= hi + 1e-4:
        cost = sum(abs(fc.evaluate(f) - v) for fc, v in zip(rots, start))
        if cost < best_cost:
            best, best_cost = f, cost
        f += 0.2
    return lo, best


def close_cycle(action):
    # What is left between the last pose and the first is spread over the
    # cycle, a straight line from nothing at the start to all of it at the
    # end, so the last sample is the first and the cycle shows no seam.
    for fc in action.fcurves:
        kps = fc.keyframe_points
        if len(kps) < 2:
            continue
        x0, x1 = kps[0].co.x, kps[-1].co.x
        gap = kps[0].co.y - kps[-1].co.y
        for kp in kps:
            d = gap * (kp.co.x - x0) / (x1 - x0)
            kp.co.y += d
            kp.handle_left.y += d
            kp.handle_right.y += d
        fc.update()


def hip_curves(action):
    curves = [action.fcurves.find('pose.bones["Hip"].location', index=i) for i in range(3)]
    if any(c is None for c in curves):
        fail(f'{action.name} has no hip location keys')
    return curves


def in_place(rig, action, idle_hip):
    # The raw run travels three metres a cycle and stands 60 cm ahead of the
    # idle's hips. In the rig's space (z up), the hips keep their height and
    # their sway about the stride's mean; the travel (straight-line drift from
    # the first key to the last) and the mean offset from the idle go.
    rest = rig.data.bones['Hip'].matrix_local.to_3x3()
    curves = hip_curves(action)
    frames = sorted({kp.co.x for c in curves for kp in c.keyframe_points})
    local = [Vector([c.evaluate(f) for c in curves]) for f in frames]
    world = [rest @ (v - idle_hip) for v in local]
    f0, f1 = frames[0], frames[-1]
    drift = (world[-1] - world[0]) / (f1 - f0)
    flat = [w - drift * (f - f0) for w, f in zip(world, frames)]
    mean_x = sum(w.x for w in flat) / len(flat)
    mean_y = sum(w.y for w in flat) / len(flat)
    fixed = [Vector((w.x - mean_x, w.y - mean_y, w.z)) for w in flat]
    back = rest.inverted()
    for c in curves:
        c.keyframe_points.clear()
    for f, w in zip(frames, fixed):
        v = idle_hip + back @ w
        for i, c in enumerate(curves):
            c.keyframe_points.insert(f, v[i], options={'FAST'}).interpolation = 'LINEAR'
    for c in curves:
        c.update()


def topple(rig, action):
    # The raw defeat is a stagger that stays on its feet. From TOPPLE_START the
    # whole body tips backward about the heels (the root bone, which rests at
    # the feet), gathering speed like a fall, and lies
    # still until the clip's end; the stagger's upper body rides along.
    rest = rig.data.bones['Root'].matrix_local.to_quaternion()
    path = 'pose.bones["Root"].rotation_quaternion'
    loc = 'pose.bones["Root"].location'
    for c in list(action.fcurves):
        if c.data_path in (path, loc):
            action.fcurves.remove(c)
    rot = [action.fcurves.new(path, index=i, action_group='Root') for i in range(4)]
    lift = [action.fcurves.new(loc, index=i, action_group='Root') for i in range(3)]
    steps = 8
    for k in range(steps + 1):
        t = k / steps
        ease = t * t
        f = TOPPLE_START + (TOPPLE_END - TOPPLE_START) * t
        # A tip about the rig's X axis (she faces -Y, so the head goes to +Y),
        # brought into the root bone's own frame.
        tip = Quaternion((1, 0, 0), math.radians(-TOPPLE_DEGREES) * ease)
        q = rest.inverted() @ tip @ rest
        up = rest.inverted() @ Vector((0.0, 0.0, TOPPLE_LIFT * ease))
        for i in range(4):
            rot[i].keyframe_points.insert(f, q[i], options={'FAST'})
        for i in range(3):
            lift[i].keyframe_points.insert(f, up[i], options={'FAST'})
    for c in rot + lift:
        c.keyframe_points.insert(0, c.keyframe_points[0].co.y, options={'FAST'})
        c.keyframe_points.insert(DEATH_END, c.keyframe_points[-1].co.y, options={'FAST'})
        for kp in c.keyframe_points:
            kp.interpolation = 'LINEAR'
        c.update()


def settle(rig, action):
    # The stance's turn of each bone, read at the idle's first frame, then
    # put before every key of that bone: q' = q_stance * q_first^-1 * q.
    rig.animation_data.action = action
    bpy.context.scene.frame_set(0)
    first = {b: rig.pose.bones[b].rotation_quaternion.copy() for b, _ in STANCE}
    for bone, direction in STANCE:
        ob._aim(rig, bone, direction)
    turns = {
        b: rig.pose.bones[b].rotation_quaternion.copy() @ first[b].inverted() for b, _ in STANCE
    }
    curves = ob._quat_curves(action)
    for bone, turn in turns.items():
        cs = curves.get(bone)
        if cs is None:
            fail(f'the idle has no rotation keys on {bone}')
        frames = sorted({kp.co.x for c in cs for kp in c.keyframe_points})
        out = [turn @ Quaternion([c.evaluate(f) for c in cs]) for f in frames]
        for i, c in enumerate(cs):
            c.keyframe_points.clear()
            for f, q in zip(frames, out):
                c.keyframe_points.insert(f, q[i], options={'FAST'}).interpolation = 'LINEAR'
            c.update()
    rig.animation_data.action = None
    for pb in rig.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)


def carry(rig, action, idle):
    # The pole arm on the stride: the shoulder and upper arm keep
    # POLE_ARM_SWING of the run's way from the stance, and at every frame the
    # forearm and the fist are aimed as on the stance, so the staff stays
    # upright in her hand while the body leans and bobs over it.
    stance = ob._quat_curves(idle)
    curves = ob._quat_curves(action)
    for bone, cs in curves.items():
        if bone not in POLE_ARM:
            continue
        rest = Quaternion([c.evaluate(0) for c in stance[bone]])
        frames = sorted({kp.co.x for c in cs for kp in c.keyframe_points})
        out = []
        for f in frames:
            q = Quaternion([c.evaluate(f) for c in cs])
            if Vector(q).dot(Vector(rest)) < 0:
                q = Quaternion(-Vector(q))
            out.append(rest.slerp(q, POLE_ARM_SWING))
        _rekey(cs, frames, out)
    held = [(b, d) for b, d in STANCE if b in ('R_Forearm', 'R_Hand')]
    frames = sorted({kp.co.x for c in curves['R_Hand'] for kp in c.keyframe_points})
    rig.animation_data.action = action
    poses = {b: [] for b, _ in held}
    for f in frames:
        bpy.context.scene.frame_set(int(f), subframe=f - int(f))
        for bone, direction in held:
            ob._aim(rig, bone, direction)
        for bone, _ in held:
            poses[bone].append(rig.pose.bones[bone].rotation_quaternion.copy())
    rig.animation_data.action = None
    for bone, qs in poses.items():
        _rekey(curves[bone], frames, qs)
    for pb in rig.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)


def hold_fist(rig, idle, clips_held):
    # The fist keeps the stance's whole turn (direction and roll) in the rig's
    # space at every key of these clips, so the staff in it stays upright
    # whatever the arm, the spine and the hips do around it.
    scene = bpy.context.scene
    rig.animation_data.action = idle
    scene.frame_set(0)
    fist = rig.pose.bones['R_Hand'].matrix.to_quaternion()
    for action in clips_held:
        cs = ob._quat_curves(action)['R_Hand']
        frames = sorted({kp.co.x for c in cs for kp in c.keyframe_points})
        rig.animation_data.action = action
        qs = []
        for f in frames:
            scene.frame_set(int(f), subframe=f - int(f))
            pb = rig.pose.bones['R_Hand']
            pb.matrix = Matrix.Translation(pb.matrix.to_translation()) @ fist.to_matrix().to_4x4()
            bpy.context.view_layer.update()
            qs.append(pb.rotation_quaternion.copy())
        _rekey(cs, frames, qs)
    rig.animation_data.action = None
    for pb in rig.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)


def _rekey(cs, frames, quats):
    for i, c in enumerate(cs):
        c.keyframe_points.clear()
        for f, q in zip(frames, quats):
            c.keyframe_points.insert(f, q[i], options={'FAST'}).interpolation = 'LINEAR'
        c.update()


def clips(rig):
    clips_out = {}
    for raw_name, (name, first, last) in CLIPS.items():
        action = bpy.data.actions.get(raw_name)
        if action is None:
            fail(f'clip {raw_name} missing from the raw file')
        if name in IN_PLACE:
            first, last = cycle_end(action)
        frames = trim(action, first, last)
        if name == 'Idle':
            idle_hip = Vector([c.evaluate(0) for c in hip_curves(action)])
            settle(rig, action)
        if name in IN_PLACE:
            in_place(rig, action, idle_hip)
            close_cycle(action)
            frames = ob.stride(
                rig, action, bpy.data.actions['Idle'], STRIDE_SWING, 0.0, STRIDE_TEMPO
            )
            carry(rig, action, bpy.data.actions['Idle'])
            hold_fist(rig, bpy.data.actions['Idle'], (bpy.data.actions['Idle'], action))
        if name == 'Death':
            topple(rig, action)
            frames = DEATH_END
        action.name = name
        action.use_fake_user = True
        # The exporter names a clip after the NLA track holding it.
        for track in rig.animation_data.nla_tracks:
            if any(s.action == action for s in track.strips):
                track.name = name
        clips_out[name] = {'frames': round(frames, 2), 'seconds': round(frames / 24, 3)}
    for action in list(bpy.data.actions):
        if action.name not in clips_out:
            bpy.data.actions.remove(action)
    rig.animation_data.action = None
    return clips_out


def measure(rig, body):
    scene = bpy.context.scene
    rig.animation_data.action = bpy.data.actions['Idle']
    scene.frame_set(0)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(depsgraph)
    zs = [(ev.matrix_world @ v.co).z for v in ev.data.vertices]
    out = {'height': round(max(zs), 4), 'floor': round(min(zs), 4)}
    # The pole's grip on the stance: the middle of the right hand, from the
    # wrist (where the game anchors the prop) toward the knuckles, and the
    # wrist's height, in source metres in the rig's space (-Y ahead, Z up).
    pb = rig.pose.bones['R_Hand']
    wrist = rig.matrix_world @ pb.head
    knuckles = rig.matrix_world @ pb.tail
    grip = (knuckles - wrist) * GRIP_ALONG
    out['grip'] = {
        'wrist': [round(v, 4) for v in wrist],
        'offset': [round(v, 4) for v in grip],
    }
    if ATTACK_RELEASE_FRAME is not None:
        rig.animation_data.action = bpy.data.actions['Attack']
        scene.frame_set(ATTACK_RELEASE_FRAME)
        hand = rig.matrix_world @ rig.pose.bones['R_Hand'].tail
        out['release'] = {
            'frame': ATTACK_RELEASE_FRAME,
            'seconds': round(ATTACK_RELEASE_FRAME / 24, 3),
            'forward': round(-hand.y, 4),
            'height': round(hand.z, 4),
        }
    rig.animation_data.action = None
    scene.frame_set(0)
    return out


def export(rig, body, out):
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    body.select_set(True)
    for bone in rig.pose.bones:
        bone.location = (0, 0, 0)
        bone.rotation_quaternion = (1, 0, 0, 0)
        bone.rotation_euler = (0, 0, 0)
        bone.scale = (1, 1, 1)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format='GLB',
        use_selection=True,
        export_image_format='JPEG',
        export_jpeg_quality=82,
        export_animations=True,
        export_animation_mode='ACTIONS',
        export_force_sampling=True,
        export_frame_step=1,
        export_optimize_animation_size=True,
        export_anim_single_armature=True,
        export_reset_pose_bones=True,
        export_def_bones=False,
        export_morph=False,
        export_tangents=False,
        export_extras=False,
    )


def main():
    raw, out, blend = args()
    rig, body = import_raw(raw)
    decimate(body)
    face_minus_y(rig, body)
    material(body)
    summary = {'clips': clips(rig)}
    summary.update(measure(rig, body))
    plant = ob.plant_speed(rig, bpy.data.actions['Walk'], summary['clips']['Walk']['frames'])
    plant['per_height'] = round(plant['speed'] / summary['height'], 4)
    summary['walk_plant'] = plant
    summary['triangles'] = len(body.data.polygons)
    if blend:
        os.makedirs(os.path.dirname(blend), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=blend)
    export(rig, body, out)
    summary['bytes'] = os.path.getsize(out)
    # The summary stays under art_src/ (gitignored), never beside the shipped file.
    out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'art_src', 'ysmer')
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, 'ysmer.export.json'), 'w') as f:
        json.dump(summary, f, indent=2)
    print('SUMMARY', json.dumps(summary))


main()
