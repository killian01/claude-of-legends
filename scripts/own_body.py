"""Shared steps that finish a raw rigged generation into a champion's body.

Imported by the per-champion build scripts (scripts/build_dain_body.py and the
bodies after it; docs/design/own-bodies.md). The raw file is the generator's
rigged biped: one mesh of over a million faces, three 2048 textures, a 41-bone
rig facing +X, and clips named `<preset>_Armature`. Each step below is the one
scripts/build_ysmer_body.py runs inline (Ysmer's script keeps its own copies
and takes only the stride and its measure from here), with the champion's names passed in,
plus what a body that moves at a walk needs: the stride (a run damped and
slowed into a heavy gait) and the measure of the speed at which its feet plant.
"""

import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

FPS = 24
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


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


def _action_defaults(rig):
    """Restore rest channels when selecting imported actions directly in Blender.

    Unlike a mixer fade, assigning animation_data.action leaves an unkeyed
    transform at its previous value. Only fill the channels another action
    can leave behind. Blender pose channels are relative to the rest bones.
    """
    if not rig.animation_data:
        return
    defaults = {'location': (0, 0, 0), 'rotation_quaternion': (1, 0, 0, 0), 'scale': (1, 1, 1)}
    actions = {}
    for track in rig.animation_data.nla_tracks:
        for strip in track.strips:
            action = strip.action
            actions[action] = {(c.data_path, c.array_index) for c in action.fcurves}
    channels = set().union(*actions.values())
    for action, keyed in actions.items():
        start = action.frame_range[0]
        for path, index in sorted(channels - keyed):
            field = path.rsplit('.', 1)[-1]
            if path.startswith('pose.bones[') and field in defaults:
                curve = action.fcurves.new(path, index=index)
                curve.keyframe_points.insert(start, defaults[field][index])


def import_raw(raw, name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=raw)
    rigs = [o for o in bpy.data.objects if o.type == 'ARMATURE']
    if len(rigs) != 1:
        fail(f'expected one armature, found {len(rigs)}')
    rig = rigs[0]
    _action_defaults(rig)
    bodies = [o for o in bpy.data.objects if o.type == 'MESH' and o.parent == rig and o.parent_type != 'BONE']
    if len(bodies) != 1:
        fail(f'expected one skinned mesh, found {len(bodies)}')
    body = bodies[0]
    for o in list(bpy.data.objects):
        if o not in (rig, body):
            bpy.data.objects.remove(o, do_unlink=True)
    rig.name = f'{name}Rig'
    rig.data.name = f'{name}Rig'
    body.name = f'{name}_Body'
    body.data.name = f'{name}_Body'
    return rig, body


def decimate(body, target_tris):
    tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    mod = body.modifiers.new('Decimate', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = min(1.0, target_tris / tris)
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = body
    # Ahead of the armature, so the bone weights carry over.
    bpy.ops.object.modifier_move_to_index(modifier='Decimate', index=0)
    bpy.ops.object.modifier_apply(modifier='Decimate')
    print('decimated', tris, '->', len(body.data.polygons))


def face_minus_y(rig, body):
    # The raw rig faces +X; a quarter turn clockwise seen from above takes +X
    # to -Y. Applied to the rig's rest and the mesh alike, so the bone-local
    # keys of every clip stay valid.
    turn = Matrix.Rotation(-math.pi / 2, 4, 'Z')
    for o in (rig, body):
        o.matrix_world = turn @ o.matrix_world
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def material(body, name, texture):
    mats = body.data.materials
    if len(mats) != 1:
        fail(f'expected one material, found {len(mats)}')
    mat = mats[0]
    mat.name = f'{name}_Body'
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    color_link = bsdf.inputs['Base Color'].links
    if not color_link:
        fail('the body has no base colour texture')
    tex = color_link[0].from_node
    image = tex.image
    image.name = f'{name}_basecolor'
    if image.size[0] > texture:
        image.scale(texture, texture)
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
    return image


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
    # The raw keys sit every 0.8 frame; the exporter samples whole frames, so
    # the window is stretched to a whole number of them.
    frames = max(1, round(b - a))
    stretch = frames / (b - a)
    retime(action, lambda x: (x - a) * stretch)
    return frames


def retime(action, fn):
    for fc in action.fcurves:
        for kp in fc.keyframe_points:
            kp.co.x = fn(kp.co.x)
            kp.handle_left.x = fn(kp.handle_left.x)
            kp.handle_right.x = fn(kp.handle_right.x)
            kp.interpolation = 'LINEAR'
        fc.update()


def cycle_end(action):
    # A raw run does not close: its last key is not its first pose. The end is
    # the frame, past half the clip, whose pose lies nearest the first frame's
    # over every rotation channel.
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
    # cycle, so the last sample is the first and the cycle shows no seam.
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
    # In the rig's space (z up), the hips keep their height and their sway
    # about the stride's mean; the travel (straight-line drift from the first
    # key to the last) and the mean offset from the idle go.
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


def start_over_idle(rig, action, idle_hip):
    """Shifts a clip's hips so its first frame stands where the idle stands.

    A raw gesture can begin a step away from the idle (the generator's cast
    starts a stride forward and aside), and the crossfade into it would slide
    the whole body. The shift is horizontal in the rig's space; the travel
    inside the clip and the hips' height are kept.
    """
    rest = rig.data.bones['Hip'].matrix_local.to_3x3()
    curves = hip_curves(action)
    first = Vector([c.evaluate(0) for c in curves])
    delta = rest @ (idle_hip - first)
    delta.z = 0.0
    local = rest.inverted() @ delta
    for i, c in enumerate(curves):
        for kp in c.keyframe_points:
            kp.co.y += local[i]
            kp.handle_left.y += local[i]
            kp.handle_right.y += local[i]
        c.update()


def _quat_curves(action):
    by_bone = {}
    for fc in action.fcurves:
        if fc.data_path.endswith('.rotation_quaternion'):
            bone = fc.data_path.split('"')[1]
            by_bone.setdefault(bone, [None] * 4)[fc.array_index] = fc
    return {b: cs for b, cs in by_bone.items() if all(c is not None for c in cs)}


def stride(rig, action, idle, swing, hip_lift, tempo):
    """Turns an in-place run into a heavy stride.

    Every bone's rotation is drawn back toward the idle's first pose, keeping
    `swing` of the run's way from it at each frame: the thighs swing less, the
    knees fold less, the arms pump less and the lean straightens, together.
    The hips' height and sway come back toward the idle's by the same share,
    then rise by `hip_lift` (metres up in the rig's space) so the planted leg
    reaches the ground. The cycle is slowed by `tempo`.
    """
    idle_curves = _quat_curves(idle)
    for bone, curves in _quat_curves(action).items():
        ic = idle_curves.get(bone)
        if ic is None:
            continue
        rest = Quaternion([c.evaluate(0) for c in ic])
        frames = sorted({kp.co.x for c in curves for kp in c.keyframe_points})
        out = []
        for f in frames:
            q = Quaternion([c.evaluate(f) for c in curves])
            if Vector(q).dot(Vector(rest)) < 0:
                q = Quaternion(-Vector(q))
            out.append(rest.slerp(q, swing))
        for i, c in enumerate(curves):
            c.keyframe_points.clear()
            for f, q in zip(frames, out):
                c.keyframe_points.insert(f, q[i], options={'FAST'}).interpolation = 'LINEAR'
            c.update()
    curves = hip_curves(action)
    idle_hip = [c.evaluate(0) for c in hip_curves(idle)]
    frames = sorted({kp.co.x for c in curves for kp in c.keyframe_points})
    vals = [[c.evaluate(f) for f in frames] for c in curves]
    for i, c in enumerate(curves):
        c.keyframe_points.clear()
        for f, v in zip(frames, vals[i]):
            c.keyframe_points.insert(f, idle_hip[i] + (v - idle_hip[i]) * swing, options={'FAST'})
        c.update()
    rest = rig.data.bones['Hip'].matrix_local.to_3x3()
    _lift_hips(action, rest.inverted() @ Vector((0.0, 0.0, hip_lift)))
    lo, hi = keyed_range(action)
    frames = max(2, round((hi - lo) * tempo))
    retime(action, lambda x: (x - lo) * frames / (hi - lo))
    return frames


def _lift_hips(action, dz):
    # `dz` is the lift in the hip bone's own frame.
    if dz.length == 0:
        return
    for i, c in enumerate(hip_curves(action)):
        for kp in c.keyframe_points:
            kp.co.y += dz[i]
            kp.handle_left.y += dz[i]
            kp.handle_right.y += dz[i]
        c.update()


def plant_speed(rig, action, frames, feet=('L_Foot', 'R_Foot'), contact=0.012):
    """The ground speed at which the clip's feet plant, in source metres a second.

    Over one cycle of the in-place clip, a foot is planted while its lowest
    point (the bone's head and tail) lies within `contact` of the lowest it
    ever gets; its backward speed under the hips over those samples is the
    speed the body must cross the ground at for that foot to stay on its mark.
    """
    scene = bpy.context.scene
    rig.animation_data.action = action
    step = 0.25
    samples = {f: [] for f in feet}
    t = 0.0
    while t <= frames + 1e-6:
        scene.frame_set(int(t), subframe=t - int(t))
        for f in feet:
            pb = rig.pose.bones[f]
            head = rig.matrix_world @ pb.head
            tail = rig.matrix_world @ pb.tail
            samples[f].append((t, min(head.z, tail.z), (head.y + tail.y) / 2))
        t += step
    speeds, stance = [], 0
    for f in feet:
        low = min(z for _, z, _ in samples[f])
        s = samples[f]
        for (t0, z0, y0), (t1, z1, y1) in zip(s, s[1:]):
            if z0 < low + contact and z1 < low + contact:
                speeds.append(abs(y1 - y0) / ((t1 - t0) / FPS))
                stance += 1
    rig.animation_data.action = None
    if not speeds:
        return {'speed': 0.0, 'stance': 0.0}
    speeds.sort()
    return {
        'speed': round(speeds[len(speeds) // 2], 4),
        'stance': round(stance / (len(feet) * (len(samples[feet[0]]) - 1)), 3),
    }


def name_clip(rig, action, name):
    action.name = name
    action.use_fake_user = True
    # The exporter names a clip after the NLA track holding it.
    for track in rig.animation_data.nla_tracks:
        if any(s.action == action for s in track.strips):
            track.name = name


def drop_actions_but(names):
    for action in list(bpy.data.actions):
        if action.name not in names:
            bpy.data.actions.remove(action)


def standing(rig, body):
    scene = bpy.context.scene
    rig.animation_data.action = bpy.data.actions['Idle']
    scene.frame_set(0)
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    zs = [(ev.matrix_world @ v.co).z for v in ev.data.vertices]
    rig.animation_data.action = None
    scene.frame_set(0)
    return {'height': round(max(zs), 4), 'floor': round(min(zs), 4)}


def hand_at(rig, action_name, frame, bone):
    scene = bpy.context.scene
    rig.animation_data.action = bpy.data.actions[action_name]
    scene.frame_set(frame)
    hand = rig.matrix_world @ rig.pose.bones[bone].tail
    rig.animation_data.action = None
    scene.frame_set(0)
    return {
        'frame': frame,
        'seconds': round(frame / FPS, 3),
        'forward': round(-hand.y, 4),
        'height': round(hand.z, 4),
    }


def export(rig, body, out, held=()):
    bpy.ops.object.select_all(action='DESELECT')
    for o in held:
        o.select_set(True)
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
    import pack_body
    pack_body.finish(out)


def save_summary(champion, summary, out):
    summary['bytes'] = os.path.getsize(out)
    # The summary stays under art_src/ (gitignored), never beside the shipped file.
    out_dir = os.path.join(ROOT, 'art_src', champion)
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, f'{champion}.export.json'), 'w') as f:
        json.dump(summary, f, indent=2)
    print('SUMMARY', json.dumps(summary))


def _aim(rig, bone, direction):
    """Turns a posed bone so it points along a world direction."""
    bpy.context.view_layer.update()
    pb = rig.pose.bones[bone]
    to_world = rig.matrix_world.to_3x3()
    now = (to_world @ (pb.tail - pb.head)).normalized()
    turn = now.rotation_difference(Vector(direction).normalized()).to_matrix()
    turn = (to_world.inverted() @ turn @ to_world).to_4x4()
    head = pb.matrix.to_translation()
    pb.matrix = Matrix.Translation(head) @ turn @ Matrix.Translation(-head) @ pb.matrix
    bpy.context.view_layer.update()


def gesture(rig, name, base, keys, end):
    """Authors a spell's gesture on the rig, from the base clip's first pose.

    `keys` is a list of (frame, [(bone, world direction), ...]): at each
    frame the named bones start from the base pose and are aimed, parents
    first, the rest of the body holding the base pose. The clip opens and
    closes (`end`) on the base pose, so it blends in and out of the idle.
    """
    action = bpy.data.actions[base].copy()
    action.name = name
    for fc in action.fcurves:
        while len(fc.keyframe_points) > 1:
            fc.keyframe_points.remove(fc.keyframe_points[-1])
    rig.animation_data.action = action
    bpy.context.scene.frame_set(0)
    bones = sorted({b for _, aims in keys for b, _ in aims})
    rest = {b: rig.pose.bones[b].rotation_quaternion.copy() for b in bones}

    def key(frame, aims):
        for b in bones:
            rig.pose.bones[b].rotation_quaternion = rest[b]
        for b, d in aims:
            _aim(rig, b, d)
        for b in bones:
            rig.pose.bones[b].keyframe_insert('rotation_quaternion', frame=frame)

    key(0, [])
    for frame, aims in keys:
        key(frame, aims)
    key(end, [])
    rig.animation_data.action = None
    track = rig.animation_data.nla_tracks.new()
    track.strips.new(name, 0, action)
    name_clip(rig, action, name)
    return {'frames': end, 'seconds': round(end / FPS, 3)}


def _rekey(cs, frames, quats):
    for i, c in enumerate(cs):
        c.keyframe_points.clear()
        for f, q in zip(frames, quats):
            c.keyframe_points.insert(f, q[i], options={'FAST'}).interpolation = 'LINEAR'
        c.update()


def settle(rig, action, stance):
    """Sets a stance on a clip and keeps the clip's own motion around it.

    `stance` is a list of (bone, world direction), parents first. The bones
    are aimed on the clip's first frame, and the turn each one took there is
    put before every key of that bone (q' = turn * q), so the breathing, the
    weight shifts and the looks about of the raw idle play on over the new
    stance. A bone the clip does not key gets a constant key.
    """
    scene = bpy.context.scene
    rig.animation_data.action = action
    scene.frame_set(0)
    first = {b: rig.pose.bones[b].rotation_quaternion.copy() for b, _ in stance}
    for bone, direction in stance:
        _aim(rig, bone, direction)
    turns = {
        b: rig.pose.bones[b].rotation_quaternion.copy() @ first[b].inverted() for b, _ in stance
    }
    curves = _quat_curves(action)
    lo, _ = keyed_range(action)
    for bone, turn in turns.items():
        cs = curves.get(bone)
        if cs is None:
            path = f'pose.bones["{bone}"].rotation_quaternion'
            cs = [
                action.fcurves.find(path, index=i)
                or action.fcurves.new(path, index=i, action_group=bone)
                for i in range(4)
            ]
            for c in cs:
                c.keyframe_points.clear()
            q = turn @ first[bone]
            for i, c in enumerate(cs):
                c.keyframe_points.insert(lo, q[i], options={'FAST'})
            continue
        frames = sorted({kp.co.x for c in cs for kp in c.keyframe_points})
        out = [turn @ Quaternion([c.evaluate(f) for c in cs]) for f in frames]
        _rekey(cs, frames, out)
    rig.animation_data.action = None
    for pb in rig.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)


def carry(action, idle, bones, share):
    """Holds some bones near the idle's first pose through a moving clip.

    Each named bone keeps `share` of the clip's way from the idle's first
    pose at every key: a guard carried on the stride, the fists pumping a
    little instead of swinging free.
    """
    rest_curves = _quat_curves(idle)
    for bone, cs in _quat_curves(action).items():
        if bone not in bones or bone not in rest_curves:
            continue
        rest = Quaternion([c.evaluate(0) for c in rest_curves[bone]])
        frames = sorted({kp.co.x for c in cs for kp in c.keyframe_points})
        out = []
        for f in frames:
            q = Quaternion([c.evaluate(f) for c in cs])
            if Vector(q).dot(Vector(rest)) < 0:
                q = Quaternion(-Vector(q))
            out.append(rest.slerp(q, share))
        _rekey(cs, frames, out)


def fists(rig, body, hands, joints):
    """Gives a rig without finger bones a chain of finger bones per hand, curled.

    The generated rigs end at the wrist (`R_Hand`), so their hands stand open
    whatever the arm does. For each hand bone this adds a chain of bones
    along the fingers, one per joint: `joints` is a list of (metres from the
    wrist along the hand, span, degrees), the knuckles first. The fingers'
    share of the hand's weights moves onto the chain, each joint ramping in
    over its span so the finger bends smoothly (the generated hands are
    mittens: the thumb's tip folds in with the rest, as it does on a fist),
    and the turn that curls each joint its degrees
    into the palm is returned, as each clip must key it. `hands` maps each
    hand bone to the side its palm faces in the rest pose, a direction in
    the rig's space (the generator's T pose holds the palms down).
    """
    to_rig = rig.matrix_world.inverted() @ body.matrix_world
    # The importer guesses a leaf bone's direction, so the hand's own axis is
    # read from the mesh: from the wrist to the far end of what the hand
    # carries (the fingertips).
    axes = {}
    for hand in hands:
        head = rig.data.bones[hand].head_local
        g = body.vertex_groups[hand].index
        pts = [
            to_rig @ v.co
            for v in body.data.vertices
            if any(x.group == g and x.weight > 0.5 for x in v.groups)
        ]
        pts.sort(key=lambda p: (p - head).length)
        far = pts[int(len(pts) * 0.9) :]
        tip = sum(far, Vector()) / len(far)
        axes[hand] = (tip - head).normalized()
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    made = {}
    for hand in hands:
        eb = rig.data.edit_bones[hand]
        axis = axes[hand]
        parent = eb
        names = []
        for n, (along, _span, _deg) in enumerate(joints):
            nb = rig.data.edit_bones.new(f'{hand}_Finger{n + 1}')
            nb.head = eb.head + axis * along
            nb.tail = eb.head + axis * (along + 0.03)
            nb.parent = parent
            nb.use_connect = False
            nb.use_deform = True
            parent = nb
            names.append(nb.name)
        made[hand] = (eb.head.copy(), axis.copy(), names)
    bpy.ops.object.mode_set(mode='OBJECT')
    turns = {}
    for hand, (head, axis, names) in made.items():
        src = body.vertex_groups[hand]
        dst = [body.vertex_groups.new(name=n) for n in names]
        for v in body.data.vertices:
            w = next((g.weight for g in v.groups if g.group == src.index), 0.0)
            if w <= 0:
                continue
            p = to_rig @ v.co - head
            t = p.dot(axis)
            shares = [
                min(1.0, max(0.0, (t - along + span / 2) / span)) for along, span, _ in joints
            ]
            if shares[0] <= 0:
                continue
            # Down the chain: the hand keeps what the knuckles do not take,
            # each joint what the next one does not.
            left = w
            weights = []
            for share in shares:
                weights.append(left * (1 - share))
                left *= share
            weights.append(left)
            src.add([v.index], weights[0], 'REPLACE')
            for g, weight in zip(dst, weights[1:]):
                g.add([v.index], weight, 'REPLACE')
        k = axis.cross(Vector(hands[hand])).normalized()
        for name, (_along, _span, deg) in zip(names, joints):
            rest = rig.data.bones[name].matrix_local.to_3x3()
            turn = Matrix.Rotation(math.radians(deg), 3, k)
            turns[name] = (rest.inverted() @ turn @ rest).to_quaternion()
    return turns


def key_turns(action, turns):
    """Keys each bone's constant turn over the whole clip."""
    lo, hi = keyed_range(action)
    for bone, q in turns.items():
        path = f'pose.bones["{bone}"].rotation_quaternion'
        for i in range(4):
            c = action.fcurves.find(path, index=i) or action.fcurves.new(
                path, index=i, action_group=bone
            )
            c.keyframe_points.clear()
            for f in sorted({lo, hi}):
                c.keyframe_points.insert(f, q[i], options={'FAST'}).interpolation = 'LINEAR'
            c.update()


def share_roll(pose, basis, joint, child, direction, fractions, hinge=False):
    """Split the axial part of a local rotation over a pair of nested skin bones.

    The joint and its twist chain have different bind bases. Use the actual
    joint-to-child axis in rig space. When the joint is a hinge, pass its
    roll on to the child so the hand or boot keeps its authored orientation.
    """
    frame = basis[joint]
    q = frame @ pose[joint] @ frame.inverted()
    axis = direction.normalized()
    angle = 2 * math.atan2(Vector((q.x, q.y, q.z)).dot(axis), q.w)
    angle = (angle + math.pi) % (2 * math.pi) - math.pi
    if hinge:
        roll = Quaternion(axis, angle)
        pose[joint] = frame.inverted() @ q @ roll.inverted() @ frame
        pose[child] = basis[child].inverted() @ roll @ basis[child] @ pose[child]
    previous = 0 if hinge else 1
    for i, fraction in enumerate(fractions, 1):
        bone = joint + f'Twist{i:02}'
        delta = Quaternion(axis, (fraction - previous) * angle)
        pose[bone] = basis[bone].inverted() @ delta @ basis[bone]
        previous = fraction
