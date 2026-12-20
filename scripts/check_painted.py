"""Measure rigid shells on their own bones. Run in Blender after build_roster."""

from pathlib import Path
import sys
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_korrath import measure
from check_ranged_grips import prop
from korrath_rig import rot, X, Y


def check(id, height, links, weapon, size, grip, offset, rotation):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath="public/models/champions/" + id + ".glb")
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [bpy.data.objects[n] for n in ("BodyPaint", "Mantle")]
    tracks = rig.animation_data.nla_tracks
    for t in tracks:
        t.mute = True

    def pose(t, f):
        rig.animation_data.action = t.strips[0].action
        bpy.context.scene.frame_set(int(f), subframe=f - int(f))

    def coords(m):
        return np.array([v.co[:] for v in m.data.vertices])

    rest = coords(meshes[0])
    floor = rest[:, 2].min()
    scale = height / np.ptp(rest[:, 2])
    faces = {}
    for m in meshes:
        owners = []
        for v in m.data.vertices:
            assert len(v.groups) == 1 and v.groups[0].weight == 1
            owners.append(m.vertex_groups[v.groups[0].group].name)
        for poly in m.data.polygons:
            a, b, c = poly.vertices
            assert owners[a] == owners[b] == owners[c]
            n = owners[a] if m == meshes[0] else "Mantle"
            faces.setdefault(n, []).append([a, b, c])
    cuts = []
    for i, (name, _) in enumerate(links):
        a, b = np.array(faces[name])[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2).T
        cuts.append((i * 2 + 1, a, b))

    def sections(co, head):
        return measure(
            cuts,
            co,
            {
                2 * i + 1 - j: (np.array(head(n)),)
                for i, pair in enumerate(links)
                for j, n in enumerate(pair)
            },
        )

    base = sections(rest, lambda n: rig.data.bones[n].head_local)
    print("owners", [(n, len(t)) for n, t in faces.items()])
    blade, tri = prop(weapon, size)
    # The library goblin carries a quarter turn on its armature object.
    # Return evaluated coordinates to the same basis as the bind vertices.
    goblin = id == "nisk"
    space = np.array(rig.matrix_world.to_quaternion().to_matrix())
    basis = space.T @ rot(X, 90)
    allowed = {grip, "ArmL_end", "Head"} if goblin else {grip, "wristr"}
    pose(tracks["Idle"], 0)
    palm = rig.pose.bones[grip]
    inverse = np.array(palm.matrix.to_quaternion().to_matrix()).T
    local = (blade @ rotation.T + offset) @ basis.T / scale
    for t in tracks:
        end = round(t.strips[0].action.frame_range[1])
        ratios = []
        low = []
        hits = {}
        cross = {}
        for step in range(2 * end + 1):
            i = step * 0.5
            f = (
                (8.4 * i / 8 if i <= 8 else 8.4 + (i - 8) * (1 if goblin else 0.96))
                if t.name == "Attack"
                else i
            )
            pose(t, f)
            co, cloth = [
                coords(m.evaluated_get(bpy.context.evaluated_depsgraph_get())) for m in meshes
            ]
            co, cloth = co @ space.T, cloth @ space.T
            now = sections(co, lambda n: space @ rig.pose.bones[n].head[:])
            ratios.extend(now[k] / base[k] for k in base)
            world = (
                local @ (np.array(palm.matrix.to_quaternion().to_matrix()) @ inverse).T
                + palm.head[:]
            )

            world = world @ space.T

            def tree(pts, ids):
                return BVHTree.FromPolygons(
                    pts if type(pts) == list else pts.tolist(), ids, all_triangles=True
                )

            w = tree(world, tri.tolist())
            body = co.tolist()
            trees = {n: tree(cloth if n == "Mantle" else body, ts) for n, ts in faces.items()}
            for n, b in trees.items():
                if b.overlap(w):
                    hits.setdefault(n, []).append(i)
            for n in (
                "lowerarml",
                "lowerarmr",
                "handslotr",
                "handslotl",
                "Mantle",
                "ArmL_end",
                "ArmR_end",
            ):
                if n not in trees:
                    continue
                for b in (
                    "spine",
                    "chest",
                    "head",
                    "upperlegr",
                    "upperlegl",
                    "lowerlegl",
                    "lowerlegr",
                    "footl",
                    "footr",
                    "Body",
                    "Head",
                    "LegL",
                    "LegR",
                ):
                    if n == "Mantle" and b == "chest":
                        continue
                    if b in trees and trees[n].overlap(trees[b]):
                        cross.setdefault(n + " / " + b, []).append(i)
            if co[:, 2].min() < floor - 0.0001:
                print(
                    t.name,
                    i,
                    "low",
                    meshes[0]
                    .vertex_groups[meshes[0].data.vertices[int(co[:, 2].argmin())].groups[0].group]
                    .name,
                )
            low.append([(p[:, 2].min() - floor) * scale for p in (co, cloth, world)])
        if goblin:
            if t.name in ("Attack", "Cast_Q"):
                release = 8 if t.name == "Attack" else 2
                assert all(release in hits[part] for part in ("Head", "ArmL_end"))
            else:
                assert set(hits) == {grip}, (t.name, hits)
        assert min(ratios) > 0.9 and np.min(low) > -0.0001
        assert len(hits[grip]) == 2 * end + 1 and not (set(hits) - allowed) and not cross, (
            t.name,
            hits,
            cross,
        )
        print(
            t.name,
            "area",
            round(min(ratios), 5),
            "floor",
            np.round(np.min(low, 0), 3),
            "contacts",
            {n: h for n, h in hits.items() if n not in allowed},
            cross,
        )


if __name__ == "__main__":
    check(
        "ostrand",
        4,
        [
            (a + s, b + s)
            for s in "rl"
            for a, b in [
                ("upperarm", "lowerarm"),
                ("lowerarm", "wrist"),
                ("upperleg", "lowerleg"),
                ("lowerleg", "foot"),
            ]
        ],
        "ostrand_blade",
        1.53 * 4 / 2.6,
        "handslotr",
        [0, 0, 0],
        rot(Y, -12) @ rot(X, 110),
    )

    check(
        "nisk",
        1.55,
        [
            (a + s, b + s + end)
            for s in "RL"
            for a, b, end in [("Arm", "Cuff", ""), ("Cuff", "Arm", "_end"), ("Leg", "Leg", "_end")]
        ],
        "nisk_blowgun",
        1.35,
        "ArmR_end",
        [-0.025, -0.147, 0],
        rot(X, 90),
    )
