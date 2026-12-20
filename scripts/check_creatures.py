"""Read the painted creatures back in Blender, including their half-frame keys."""

from pathlib import Path
import sys
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_korrath import outline


def sections(co, tri, rest):
    # Cut the shell across its longest extent in the bind pose. Bring
    # each deformed shell back to those planes with the joint transform.
    axis = np.ptp(rest[tri.ravel()], axis=0).argmax()
    a, b = tri[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2).T
    depth = co[:, axis]
    for fraction in (0.25, 0.5, 0.75):
        y = rest[a, axis].min() + fraction * np.ptp(rest[a, axis])
        hit = (depth[a] < y) != (depth[b] < y)
        j, k = a[hit], b[hit]
        points = co[j] + ((y - depth[j]) / (depth[k] - depth[j]))[:, None] * (
            co[k] - co[j]
        )
        yield outline(np.delete(points, axis, axis=1))


def check(name, pairs):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath="public/models/champions/" + name + ".glb")
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh = bpy.data.objects["BodyPaint"]
    tracks = rig.animation_data.nla_tracks
    for t in tracks:
        t.mute = True

    def coords(m):
        return np.array([v.co[:] for v in m.data.vertices])

    faces = {}
    for p in mesh.data.polygons:
        owners = {
            mesh.vertex_groups[mesh.data.vertices[i].groups[0].group].name
            for i in p.vertices
        }
        assert len(owners) == 1
        faces.setdefault(owners.pop(), []).append(p.vertices[:])
    faces = {k: np.array(v) for k, v in faces.items()}
    rest = coords(mesh)
    base = {k: np.array(list(sections(rest, f, rest))) for k, f in faces.items()}
    print(name, list(base))
    for t in tracks:
        rig.animation_data.action = t.strips[0].action
        ratios = []
        hits = {}
        for step in range(round(t.strips[0].action.frame_range[1] * 2) + 1):
            bpy.context.scene.frame_set(step // 2, subframe=step % 2 * 0.5)
            co = coords(mesh.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            trees = {}
            for k, tri in faces.items():
                bone = rig.pose.bones[k]
                to_rig = rig.matrix_world.inverted() @ mesh.matrix_world
                inv = np.array(
                    to_rig.inverted()
                    @ bone.bone.matrix_local
                    @ bone.matrix.inverted()
                    @ to_rig
                )
                local = co @ inv[:3, :3].T + inv[:3, 3]
                ratios.extend(np.array(list(sections(local, tri, rest))) / base[k])
                indices, indices_local = np.unique(tri.ravel(), return_inverse=True)
                trees[k] = BVHTree.FromPolygons(
                    co[indices].tolist(),
                    indices_local.reshape(-1, 3).tolist(),
                    all_triangles=True,
                )
            for a, b in pairs:
                if trees[a].overlap(trees[b]):
                    hits.setdefault(a + "/" + b, []).append(step / 2)
        print(
            t.name,
            round(min(ratios), 5),
            round(max(ratios), 5),
            {k: (min(v), max(v)) for k, v in hits.items()},
        )
        assert not hits, hits
        assert min(ratios) > 0.9 and max(ratios) < 1.1


check(
    "maera",
    [
        (link + s, body)
        for link in ["Fin", "Wing2", "Wing3", "Wing4"]
        for s in "LR"
        for body in ["Head", "Body1", "Torso"]
        if (link, body) != ("Fin", "Torso")
    ],
)

check(
    "rhoka",
    [
        (link + s, body)
        for link in ["FrontFoot", "FrontLowLeg", "BackFoot", "BackLowLeg"]
        for s in "LR"
        for body in ["Head", "Tail2", "Tail3", "Tail4", "Tail5", "Hips", "Torso"]
    ]
    + [(link + "R", link + "L") for link in ["FrontFoot", "BackFoot"]],
)
