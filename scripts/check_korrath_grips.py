"""Blender BVH intersections on both meshes, using the shipped palm mounts."""

import sys
from pathlib import Path

from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).parent))
from korrath_rig import File, Rig, Y, matrix, np, rot, v

folder = Path("public/models/champions")


def tree(co, tri):
    return BVHTree.FromPolygons(co.tolist(), tri.tolist(), all_triangles=True)


def prop(kind, size):
    source = File(folder / f"korrath_{kind}.glb")
    n = source.g["nodes"][0]
    r = matrix(n["rotation"])
    points = source.read(0)
    # normalizeProp scales the transformed bounding box of the source.
    p = (points @ r.T + n["translation"]) * size * 4.7 / 3.6 / (abs(r) @ np.ptp(points, axis=0)).max()
    if kind == "maul":
        p += v([-0.364, 0.02, -0.82])
    else:
        p = p @ rot(Y, -18).T + v([0.09, 0, 0])
    return p, source.read(3).reshape(-1, 3)


full = Rig(folder / "korrath.glb")
ref = full.pose("Idle")
props = {16: prop("maul", 2.91), 8: prop("shield", 2.35)}
for b in (full, Rig(folder / "korrath_lite.glb")):
    tri = b.read(5).reshape(-1, 3)
    owner = v(b.ids)[b.j[np.arange(len(b.j)), b.w.argmax(1)]]
    for clip in full.g["animations"]:
        name = clip["name"]
        for f in range(len(full.read(clip["samplers"][0]["input"]))):
            pose = full.pose(name, f)
            body = tree(b.deform(pose), tri)
            for j, (p, faces) in props.items():
                world = pose[j][0] + p @ (pose[j][1] @ ref[j][1].T).T
                hits = body.overlap(tree(world, faces))
                if not hits or world[:, 1].min() < 0:
                    raise ValueError((name, f, j, "grip or floor"))
                contact = owner[tri[[i for i, _ in hits]]]
                if (contact != j).all(1).any():
                    raise ValueError((name, f, j, "outside fist", np.unique(contact)))
        print(len(b.xyz), name, "clear")
