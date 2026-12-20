"""Reimport the baked GLB and check the skin on every frame in Blender 4.2.

blender -b --factory-startup --python-exit-code 1 -P scripts/check_dain.py
"""

import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import own_body as ob
from dain_motion import SPEED, STRIDE


# Measure only a link's own triangles, even when the arm folds back on
# itself. Keep that selection fixed as the skin moves through the clip.
LINKS = {
    'Upperarm': ('Forearm', (.35, .55, .75)),
    'Forearm': ('Hand', (.25, .50, .75)),
    'Thigh': ('Calf', (.42, .60, .75)),
    'Calf': ('Foot', (.25, .50, .75)),
}


def outline(points):
    """Convex perimeter and area of an unordered plane cut."""
    def half(seq):
        chain = []
        for x, y in seq:
            while len(chain) > 1:
                a, b = chain[-2]
                c, d = chain[-1]
                if (c - a) * (y - b) > (d - b) * (x - a):
                    break
                chain.pop()
            chain.append((x, y))
        return chain[:-1]

    ordered = sorted(points.tolist())
    hull = half(ordered) + half(reversed(ordered))
    if len(hull) < 3:
        ob.fail('empty limb section')
    perimeter = area = 0
    for i, (x, y) in enumerate(hull):
        a, b = hull[i - 1]
        perimeter += math.hypot(x - a, y - b)
        area += a * y - b * x
    return perimeter, abs(area) / 2


def sections(body):
    tri = np.array([p.vertices[:] for p in body.data.polygons])
    names = [g.name for g in body.vertex_groups]
    weights = np.zeros((len(body.data.vertices), len(names)))
    for v in body.data.vertices:
        for g in v.groups:
            weights[v.index, g.group] = g.weight
    if (weights > 0).sum(axis=1).max() > 4:
        ob.fail('more than four influences')
    co = np.array([v.co[:] for v in body.data.vertices])
    cuts = {}
    for side in ('L_', 'R_'):
        for link, (child, stations) in LINKS.items():
            owner = side + link
            group = [i for i, n in enumerate(names) if n.startswith(owner)]
            own = weights[:, group].sum(axis=1)[tri].mean(axis=1) >= .5
            if link == 'Thigh':
                # The hanging front panel and the right hip plate also have
                # thigh weights. Exclude those layers in bind coordinates.
                x, y, z = co.T
                panel = (y < -.070) & (abs(x) < .068)
                plate = (x < -.065) & (z > .353) & (np.hypot(x + .074, y + .010) > .068)
                own &= ~(panel | plate)[tri].any(axis=1)
                # Triangles spanning both thighs belong to the crotch.
                own &= ((x[tri] > 0) == (side == 'L_')).all(axis=1)
            edges = tri[own][:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
            cuts[owner] = side + child, stations, np.unique(np.sort(edges), axis=0).T
    return cuts


def measure(cuts, co, heads):
    values = {}
    for bone, (child, stations, (a, b)) in cuts.items():
        start = heads[bone]
        axis = heads[child] - start
        length = axis.length
        axis.normalize()
        u = axis.orthogonal().normalized()
        plane = np.array([u, axis.cross(u)]).T
        depth = co @ np.array(axis) - start.dot(axis)
        values[bone, 'length'] = (length, 1)
        for t in stations:
            hit = (depth[a] < t * length) != (depth[b] < t * length)
            i, j = a[hit], b[hit]
            k = (t * length - depth[i]) / (depth[j] - depth[i])
            points = co[i] + k[:, None] * (co[j] - co[i])
            values[bone, t] = outline(points @ plane)
    return values


def check_pairs(cuts, body, rig):
    co = np.array([v.co[:] for v in body.data.vertices])
    heads = {b.name: b.head_local for b in rig.data.bones}
    rest = measure(cuts, co, heads)
    # The shoulders, hands and boots have more than one owner at a
    # station. Take the whole outline in the open bind pose only.
    tri = np.array([p.vertices[:] for p in body.data.polygons])
    extras = {}
    for side in ('L_', 'R_'):
        x, _, z = co.T
        same = (x > 0) == (side == 'L_')
        for part, end, stations, region in [
            ('Upperarm', 'Forearm', (.1, .2, .45, .65), z > .69),
            ('Forearm', 'Hand', (.1, .35, .6, .9), z > .69),
            ('Hand', 'Hand_Finger1', (.35, .65, .9), z > .69),
            ('Foot', 'ToeBase', (.25, .5, .75), z < .080),
        ]:
            faces = tri[(same & region)[tri].all(axis=1)]
            edges = faces[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
            extras[side + part] = side + end, stations, np.unique(np.sort(edges), axis=0).T
    paired = {**rest, **measure(extras, co, heads)}
    for (name, t), (left, _) in paired.items():
        if name.startswith('L_'):
            right = paired['R_' + name[2:], t][0]
            ratio = max(left, right) / min(left, right)
            print(f'{name[2:]} {t} L {left:.5f} R {right:.5f} ratio {ratio:.4f}')
            if ratio > (1.01 if t == 'length' else 1.04):
                ob.fail(f'{name} {t} mismatched at rest')
    return rest


def check_twists(rig, clip, frame, active):
    for side in ('L_', 'R_'):
        for link, (end, _) in LINKS.items():
            joint = side + link
            if link in ('Forearm', 'Calf'):
                bone = rig.data.bones[joint]
                axis = (bone.matrix_local.inverted() @ rig.data.bones[side + end].head_local).normalized()
                q = rig.pose.bones[joint].rotation_quaternion
                if abs(axis.dot(Vector((q.x, q.y, q.z)))) > .001:
                    ob.fail(f'{clip} {frame} roll on hinge {joint}')
            for i in ('01', '02'):
                name = joint + 'Twist' + i
                if abs(rig.pose.bones[name].rotation_quaternion.w) < .999999:
                    active.add(name)


def region(bone):
    if 'Hand' in bone or 'Forearm' in bone:
        return bone[0] + 'Arm'
    if 'Thigh' in bone or 'Calf' in bone:
        return bone[0] + 'Leg'
    if bone.startswith(('Spine', 'Waist', 'Neck', 'Head', 'Hip', 'Pelvis')):
        return 'Torso'
    return None


def regions(body):
    # Ignore the seams between regions. Only test triangles with all three
    # vertices dominated by bones in the same part of the skin.
    labels = [region(body.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name)
              for v in body.data.vertices]
    faces = {}
    for polygon in body.data.polygons:
        part = labels[polygon.vertices[0]]
        if part and all(labels[i] == part for i in polygon.vertices):
            faces.setdefault(part, []).append(tuple(polygon.vertices))
    return faces


def check_skin(ev, faces, clip, frame):
    vertices = [v.co.copy() for v in ev.data.vertices]
    floor = min(v.z for v in vertices)
    if floor < -.002 or (clip not in ('Walk', 'Cast_Q', 'Cast_W') and floor > .002):
        ob.fail(f'{clip} {frame} floor {floor}')
    trees = {k: BVHTree.FromPolygons(vertices, indices, all_triangles=True)
             for k, indices in faces.items()}
    for arm in ('RArm', 'LArm'):
        for other in ('Torso', 'LLeg', 'RLeg', 'LArm'):
            if arm != other and trees[arm].overlap(trees[other]):
                ob.fail(f'{clip} {frame} intersection of {arm} with {other}')


def check(rig, body):
    cuts = sections(body)
    rest = check_pairs(cuts, body, rig)
    co = np.empty((len(body.data.vertices), 3), dtype=np.float32)
    # A misplaced panel vertex can spike without affecting a limb cut.
    body.data.vertices.foreach_get('co', co.ravel())
    a, b = np.array([edge.vertices[:] for edge in body.data.edges]).T
    short = np.linalg.norm(co[a] - co[b], axis=1) < .010
    a, b = a[short], b[short]
    extrema = {name: [] for name in cuts}
    active = set()
    faces = regions(body)
    clips = {t.name: t.strips[0].action for t in rig.animation_data.nla_tracks}
    plants = {}
    for clip, action in clips.items():
        rig.animation_data.action = action
        end = round(action.frame_range[1])
        for frame in range(end + 1):
            bpy.context.scene.frame_set(frame)
            ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
            check_skin(ev, faces, clip, frame)
            check_twists(rig, clip, frame, active)
            bones = rig.pose.bones
            ev.data.vertices.foreach_get('co', co.ravel())
            if np.linalg.norm(co[a] - co[b], axis=1).max() > .060:
                ob.fail(f'{clip} {frame} stretched edge')
            posed = measure(cuts, co, {b.name: b.head for b in bones})
            for (name, t), (_, area) in posed.items():
                if t == 'length':
                    continue
                ratio = area / rest[name, t][1]
                extrema[name].append((ratio, clip, frame, t))
                if not .92 <= ratio <= 1.12:
                    ob.fail(f'{clip} {frame} {name} {t} area ratio {ratio:.4f}')
            if clip == 'Walk':
                for side, start in [('R', 0), ('L', STRIDE // 2)]:
                    if start <= frame <= start + 8:
                        toe = bones[side + '_ToeBase'].head + Vector((0, -frame * SPEED / ob.FPS, 0))
                        if (toe - plants.setdefault(side, toe)).length > .001:
                            ob.fail(f'{side} toe drift at frame {frame}')
            if frame == 0:
                first = [b.matrix.copy() for b in bones]
            if frame == end and clip != 'Death':
                if any((bone.head - mat.translation).length > .001 or
                       abs(bone.matrix.to_quaternion().dot(mat.to_quaternion())) < .99999
                       for bone, mat in zip(bones, first)):
                    ob.fail(f'{clip} does not close')
        if clip == 'Walk':
            # The shins rotate between keyed supports. Test the actual skin
            # on both rungs, including the roll off the toe at 8.5 and 18.5.
            lowest = (float('inf'), 0)
            for tick in range(end * 16):
                bpy.context.scene.frame_set(tick // 16, subframe=(tick % 16) / 16)
                ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
                ev.data.vertices.foreach_get('co', co.ravel())
                lowest = min(lowest, (float(co[:, 2].min()), tick / 16))
            print(f'Walk lowest sole {lowest[0]} at frame {lowest[1]}')
            if lowest[0] < 0:
                ob.fail(f'Walk below the floor at frame {lowest[1]}')
        print(f'{clip} checked {end + 1} samples')

    for name, samples in extrema.items():
        print(f'{name} area min {min(samples)} max {max(samples)}')
        for i in ('01', '02'):
            if name + 'Twist' + i not in active:
                ob.fail(f'inactive {name} twist {i}')


def main():
    source = os.path.join(ob.ROOT, 'public', 'models', 'champions', 'dain.glb')
    print('Checking dain.glb')
    rig, body = ob.import_raw(source, 'Dain')
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    check(rig, body)

    # Reuse the full skeleton and actions, just as the renderer does.
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=source.replace('dain.glb', 'dain_lite.glb'))
    lite = next(o for o in set(bpy.data.objects) - before if o.type == 'MESH' and o.find_armature())
    if list(lite.vertex_groups.keys()) != list(body.vertex_groups.keys()):
        ob.fail('light mesh skin order')
    print('Checking dain_lite.glb')
    body.data = lite.data
    check(rig, body)


if __name__ == '__main__':
    main()
