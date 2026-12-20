"""Rebake the finished Dain rig from 2539f124 in Blender 4.2 (docs/dain-model.md).

blender -b --factory-startup --python-exit-code 1 -P scripts/build_dain_body.py -- \
    <guard-and-fists.glb> public/models/champions/dain.glb [--blend <master.blend>]
"""

import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import own_body as ob
from dain_motion import ACTIONS, STRIDE, Fighter


def smooth(x, start, end):
    t = min(1, max(0, (x - start) / (end - start)))
    return t * t * (3 - 2 * t)


def align_limbs(rig, body):
    # The two outlines already agree at equal distances from the chest.
    # Bring their centerlines onto the same plane, fading into the deltoid.
    for v in body.data.vertices:
        x, y, z = v.co
        d = abs(x)
        if z > .69 and d > .10:
            sweep = .041 - .014 * smooth(d, .28, .41)
            v.co.y += (.008 * x - sweep) * smooth(d, .10, .19)
            # Set the two thumb tips against the side of the curled fingers.
            thumb = smooth(-v.co.y, .046, .085) * smooth(d, .38, .43) * smooth(d, .452, .444)
            v.co.y += .021 * thumb
            v.co.z -= .023 * thumb
    body.data.update()

    # Translate pivots with their tails to retain the source rotation bases
    # for the guard and stagger. The importer guesses the tails.
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    bones = rig.data.edit_bones
    for b in bones:
        b.use_connect = False
    for side, sign in [('L_', 1), ('R_', -1)]:
        def point(x, y, z):
            return Vector((sign * x, y, z)) * .001

        joints = {
            'Upperarm': point(132, -12, 791),
            'Forearm': point(270, -8, 775),
            'Hand': point(400, -12, 768),
            'Hand_Finger1': point(445, -12, 766),
            'Hand_Finger2': point(472, -12, 764),
            'Thigh': point(71, -20, 534),
            'Calf': point(93, -12, 289),
            'Foot': point(116, 31, 33),
            'ToeBase': point(121, -7, 27),
        }
        for start, end in [('Upperarm', 'Forearm'), ('Forearm', 'Hand'),
                           ('Thigh', 'Calf'), ('Calf', 'Foot')]:
            joints[start + 'Twist01'] = joints[start]
            joints[start + 'Twist02'] = joints[start].lerp(joints[end], .5)
        for name, pos in joints.items():
            b = bones[side + name]
            b.translate(pos - b.head)
    bpy.ops.object.mode_set(mode='OBJECT')


def arm_weights(side, d, y, weights):
    # The old falloff gave the other link 15 to 26 percent a quarter
    # of a link past the elbow. Confine the blend to the fold.
    shoulder = smooth(d, .13, .18)
    elbow = smooth(d, .238, .302)
    wrist = smooth(d, .368, .429)
    result = {n: w * (1 - shoulder) for n, w in weights.items()
              if not n.startswith(side + 'Upperarm') and d < .19}
    total = 1 - sum(result.values())
    for name, share, t in [('Upperarm', 1 - elbow, smooth(d, .161, .248)),
                           ('Forearm', elbow * (1 - wrist), smooth(d, .293, .38))]:
        result[side + name + 'Twist01'] = total * share * (1 - t)
        result[side + name + 'Twist02'] = total * share * t
    # At 445 mm the first curl used to carry 37 percent on the left,
    # 85 on the right. Match the knuckle ramps to the new pivots.
    # Keep the thumb with the palm below the first knuckle.
    reach = d - .015 * smooth(y, -.045, -.082)
    first = smooth(reach, .425, .465)
    second = smooth(reach, .452, .492)
    result[side + 'Hand'] = wrist * (1 - first)
    result[side + 'Hand_Finger1'] = wrist * first * (1 - second)
    result[side + 'Hand_Finger2'] = wrist * first * second
    return result


def leg_weights(side, x, y, z, weights):
    # The front panel blends both legs. Leave it and the belt alone.
    # On the trouser legs the same blend pulled one thigh off the other
    # during the stagger. Fade it out below the crotch.
    if (y < -.070 and abs(x) < .068) or (z < .36 and y < -.050 and abs(x) < .032):
        return weights
    if z > .36:
        own = {n: w for n, w in weights.items() if n.startswith(side + 'Thigh')}
        total = sum(own.values())
        if not total:
            return weights
        t = smooth(z, .49, .44) * smooth(abs(x), .003, .014)
        return {n: w * (1 - t) + t * own.get(n, 0) / total for n, w in weights.items()}
    # Limit the knee and ankle blends to the joint. On the deep slam
    # the outer calf lost 14 percent of its section a quarter link down.
    if z > .19:
        thigh = smooth(z, .235, .343)
        lower = smooth(z, .19, .26)
        target = {side + 'ThighTwist02': thigh, side + 'CalfTwist01': 1 - thigh}
        return {n: weights.get(n, 0) * (1 - lower) + lower * target.get(n, 0)
                for n in weights.keys() | target.keys()}
    if z > .055:
        calf = smooth(z, .055, .100) * smooth(z, .17, .11)
        return {**{n: w * (1 - calf) for n, w in weights.items()},
                side + 'CalfTwist02': calf + (1 - calf) * weights.get(side + 'CalfTwist02', 0)}
    return weights


def fit_skin(body):
    groups = body.vertex_groups
    for v in body.data.vertices:
        x, y, z = v.co
        d = abs(x)
        side = 'L_' if x > 0 else 'R_'
        weights = {groups[g.group].name: g.weight for g in v.groups}
        if z > .69 and d > .125 and any(n.startswith(
                (side + 'Upperarm', side + 'Forearm', side + 'Hand')) for n in weights):
            result = arm_weights(side, d, y, weights)
        elif .055 < z < .49 and any(n.startswith((side + 'Thigh', side + 'Calf')) for n in weights):
            result = leg_weights(side, x, y, z, weights)
        else:
            continue
        if result == weights:
            continue
        for n in weights:
            groups[n].remove([v.index])
        largest = sorted(result.items(), key=lambda pair: (-pair[1], pair[0]))[:4]
        total = sum(w for _, w in largest)
        for n, w in largest:
            if w > 0:
                groups[n].add([v.index], w / total, 'REPLACE')


def fall(rig, fighter, source):
    """Keep the original stagger and side impact, entering from the new guard."""
    scene = bpy.context.scene
    rig.animation_data.action = source
    _, stance = fighter.sample('Idle', 0)
    frames = []
    # The first ten source frames hang with the arms at the hips. Enter
    # directly into the recoil, then let the knees buckle and shoulder land.
    for i in range(49):
        scene.frame_set(i + 12)
        blend = min(1, i / 10)
        blend *= blend * (3 - 2 * blend)
        pose = {b.name: stance.get(b.name, Quaternion()).slerp(b.rotation_quaternion, blend)
                for b in rig.pose.bones}
        # Fold the source root turn into the hip so the ankle solver and
        # the ground correction both work in the space of the ring.
        pose['Root'] = Quaternion()
        hip_turn = fighter.basis['Hip'].inverted() @ rig.pose.bones['Hip'].matrix.to_quaternion()
        pose['Hip'] = stance['Hip'].slerp(hip_turn, blend)
        pose.update(fighter.fingers)
        hip = rig.pose.bones['Hip'].head.copy()
        # Keep the contact side close to the ring as the feet leave the floor.
        hip.x -= 0.145 + max(0, hip.x - 0.30) * 0.53
        hip = Vector((0, 0, .505)).lerp(hip, blend)
        release = min(1, max(0, (i - 10) / 14))
        release *= release * (3 - 2 * release)
        hip.y *= .4 + .6 * release
        hip.x *= .55 + .45 * release
        fighter.plant_fall(hip, pose, 1 - release)
        offset = fighter.basis['Hip'].inverted() @ (hip - fighter.rest['Hip'])
        frames.append((offset, pose))
    return frames + [frames[-1]] * 9


def bake(rig, body, fighter, name, frames):
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    bones = rig.pose.bones
    previous = {}
    heights = np.empty(3 * len(body.data.vertices), dtype=np.float32)
    for i, (offset, turns) in enumerate(frames):
        turns = fighter.twists(turns)
        for bone, q in turns.items():
            if bone in previous and previous[bone].dot(q) < 0:
                q = -q
            previous[bone] = q
            bones[bone].rotation_quaternion = q
            bones[bone].keyframe_insert('rotation_quaternion', frame=i)
        hip = bones['Hip']
        hip.location = offset
        if name == 'Death':
            # Let the support move from boots to hip, forearm and shoulder.
            ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
            ev.data.vertices.foreach_get('co', heights)
            lift = Vector((0, 0, -float(heights[2::3].min())))
            hip.location += hip.bone.matrix_local.to_quaternion().inverted() @ lift
        hip.keyframe_insert('location', frame=i)
    for fc in action.fcurves:
        for key in fc.keyframe_points:
            key.interpolation = 'LINEAR'
    rig.animation_data.action = None
    track = rig.animation_data.nla_tracks.new()
    track.strips.new(name, 0, action)
    track.mute = True
    ob.name_clip(rig, action, name)


def main():
    source, out, blend = ob.args()
    rig, body = ob.import_raw(source, 'Dain')
    align_limbs(rig, body)
    fit_skin(body)
    tracks = {t.name: t.strips[0].action for t in rig.animation_data.nla_tracks}
    if 'Cast_W' in tracks or 'Cast_Q' not in tracks:
        ob.fail('Use the guard and fists export from 2539f124 as the source')
    rig.animation_data_clear()
    rig.animation_data_create().action = tracks['Idle']
    bpy.context.scene.frame_set(0)
    fighter = Fighter(rig)
    death = fall(rig, fighter, tracks['Death'])
    rig.animation_data_clear()
    rig.animation_data_create()
    ob.drop_actions_but([])
    for b in rig.pose.bones:
        b.matrix_basis = Matrix.Identity(4)
    lengths = {'Idle': 72, 'Walk': STRIDE, **{k: v[-1][0] for k, v in ACTIONS.items()}}
    for name, end in lengths.items():
        bake(rig, body, fighter, name, [fighter.sample(name, i) for i in range(end + 1)])
    bake(rig, body, fighter, 'Death', death)
    if blend:
        rig.animation_data.action = bpy.data.actions['Idle']
        bpy.context.scene.frame_set(0)
        bpy.ops.wm.save_as_mainfile(filepath=blend)
        rig.animation_data.action = None
    ob.export(rig, body, out)


main()
