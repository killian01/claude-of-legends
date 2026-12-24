"""Measure the staff sleeve, boots and coat on both exported meshes."""

import os
import sys
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_dain import LINKS, check_twists, measure, ob, regions


def sections(body):
    tri = np.array([p.vertices[:] for p in body.data.polygons])
    names = [g.name for g in body.vertex_groups]
    weights = np.zeros((len(body.data.vertices), len(names)))
    for v in body.data.vertices:
        for g in v.groups:
            weights[v.index, g.group] = g.weight
    if (weights > 0).sum(axis=1).max() > 4:
        ob.fail("more than four influences")
    co = np.array([v.co[:] for v in body.data.vertices])
    cuts = {}
    for side in ("L_", "R_"):
        for link, (child, stations) in LINKS.items():
            owner = side + link
            group = [i for i, n in enumerate(names) if n.startswith(owner)]
            own = weights[:, group].sum(axis=1)[tri].mean(axis=1) >= 0.5
            if link == "Thigh":
                # Ignore the central strip spanning both legs of the coat.
                x = co[:, 0]
                own &= ((x[tri] if side == "L_" else -x[tri]) > 0.016).all(axis=1)
            edges = tri[own][:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
            cuts[owner] = side + child, stations, np.unique(np.sort(edges), axis=0).T
    return cuts


# Each sleeve hangs beside a flared coat and its satchel, and its ragged cuff
# brushes them. The hand never enters them; the cuff may, by this many of its
# triangles (the coat hides them). Pushed clear, the arm stood out like a wing.
CUFF = 160


def check(rig, body):
    faces = regions(body)
    owners = [
        body.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name
        for v in body.data.vertices
    ]
    brush = 0
    active = set()
    cuts = sections(body)
    base = measure(
        cuts,
        np.array([v.co[:] for v in body.data.vertices]),
        {b.name: b.head_local for b in rig.data.bones},
    )
    for t in rig.animation_data.nla_tracks:
        rig.animation_data.action = t.strips[0].action
        worst = {}
        low = []
        last = {}
        for f in range(int(rig.animation_data.action.frame_range[1]) + 1):
            bpy.context.scene.frame_set(f)
            ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
            vertices = [v.co.copy() for v in ev.data.vertices]
            trees = {
                k: BVHTree.FromPolygons(vertices, indices, all_triangles=True)
                for k, indices in faces.items()
            }
            for arm in ("RArm", "LArm"):
                for part in ("Torso", "LLeg", "RLeg", "LArm"):
                    if arm == part:
                        continue
                    met = {i for i, _ in trees[arm].overlap(trees[part])}
                    if part != "LArm":
                        cuff = {
                            i
                            for i in met
                            if all(owners[v].startswith(arm[0] + "_ForearmTwist") for v in faces[arm][i])
                        }
                        brush = max(brush, len(cuff))
                        met -= cuff
                    if met or brush > CUFF:
                        who = sorted({owners[v] for i in met for v in faces[arm][i]})
                        ob.fail(f"{t.name} {f} intersection of {arm} with {part}, {who} {brush}")
            check_twists(rig, t.name, f, active)
            co = np.array([v.co[:] for v in ev.data.vertices])
            low.append(co[:, 2].min() * 3.9)
            heads = {b.name: b.head for b in rig.pose.bones}
            values = measure(cuts, co, heads)
            for k, (_, area) in values.items():
                worst[k] = min(worst.get(k, (2,)), (area / base[k][1], f))
            q = {b.name: b.matrix.to_quaternion() for b in rig.pose.bones}
            for n in last:
                if abs(q[n].dot(last[n])) < 0.65:
                    ob.fail(f"{t.name} {f} flip on {n}")
            last = q
        ratio, key, frame = min((ratio, k, f) for k, (ratio, f) in worst.items())
        print(
            f"{t.name} floor {min(low):.4f} to {max(low):.4f}, "
            f"least section {key} {ratio:.4f} at {frame}"
        )
        if ratio < 0.90 or min(low) < -0.001 or max(low) > 0.016:
            ob.fail("section or floor")
    print(f"The free cuff brushes the coat by {brush} triangles of {len(faces['LArm'])} at most")
    if len(active) != 16:
        ob.fail(f"expected all sixteen twists, saw {sorted(active)}")


def main():
    source = os.path.join(ob.ROOT, "public", "models", "champions", "ysmer.glb")
    if "--" in sys.argv:
        source = sys.argv[-1]
    print("Checking ysmer.glb")
    rig, body = ob.import_raw(source, "Ysmer")
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    check(rig, body)

    # Reuse the full skeleton and actions, just as the renderer does.
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=source.replace("ysmer.glb", "ysmer_lite.glb"))
    lite = next(o for o in set(bpy.data.objects) - before if o.type == "MESH" and o.find_armature())
    if list(lite.vertex_groups.keys()) != list(body.vertex_groups.keys()):
        ob.fail("light mesh skin order")
    print("Checking ysmer_lite.glb")
    body.data = lite.data
    check(rig, body)


if __name__ == "__main__":
    main()
