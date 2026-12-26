"""Check held prop triangles against both bodies at the match scale in Blender."""

import sys, math
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from korrath_rig import File, X, Y, Z, rot, v, np
from build_vesk_body import Longshot
from mathutils.bvhtree import BVHTree
import own_body as ob
from ysmer_held import HOOK, hangs
import bpy

folder = Path("public/models/champions")


def tree(co, tri):
    return BVHTree.FromPolygons(co.tolist(), tri.tolist(), all_triangles=True)


def prop(n, size):
    m = File(folder / (n + ".glb"))
    co = []
    tri = []
    for p in m.g["meshes"][0]["primitives"]:
        ind = m.read(p["indices"])
        tri.append(ind.reshape(-1, 3) + sum(len(x) for x in co))
        co.append(m.read(p["attributes"]["POSITION"]))
    p = np.concatenate(co).astype(float)
    return p * size / np.ptp(p, axis=0).max(), np.concatenate(tri)


def contacts(world, faces, points, tri, owner):
    hits = tree(points, tri).overlap(tree(world, faces))
    return set(owner[tri[[i for i, j in hits]]].flatten())


def rifle_check():
    # See the manifest's slung and aimed transforms, both in champion space.
    required = {"LeftHand", "RightHand", "RightShoulder"}
    allowed = required | {"Head", "RightArm", "RightForeArm"}
    r = Longshot(folder / "vesk.glb")
    rifle, g = prop("vesk_rifle", 3.9)
    rifle -= (rifle.min(0) + rifle.max(0)) / 2
    for b in [r, Longshot(folder / "vesk_lite.glb")]:
        tri = b.read(5).reshape(-1, 3)
        owner = v(b.names)[v(b.ids)[b.j[np.arange(len(b.j)), b.w.argmax(1)]]]
        for clip in r.g["animations"]:
            n = clip["name"]
            for f in range(r.g["accessors"][clip["samplers"][0]["input"]]["count"]):
                p = r.pose(n, f)
                if n in ("Idle", "Carry"):
                    world = rifle @ rot(Z, math.degrees(1.04)).T + p[22][0] + [0.39, 0.095, -0.42]
                else:
                    world = rifle @ (rot(X, 90) @ rot(Y, 90)).T + p[12][0] + [0, 0, 1.03]
                touching = contacts(world, g, b.deform(p), tri, owner)
                valid = not touching if n in ("Idle", "Carry") else required <= touching <= allowed
                if not valid or world[np.unique(g), 1].min() < 0:
                    raise ValueError((n, f, touching, world[:, 1].min()))
        print("Rifle clear", len(b.xyz))


def lantern_check(full=folder / "ysmer.glb", light=folder / "ysmer_lite.glb"):
    # Swing the mounted prop by the change since the first idle palm.
    # The lantern swings on a bone of its own: it is held to the body apart.
    staff, g = prop("ysmer_lantern", 3.971)
    lamp = v([hangs((x, -z, y)) for x, y, z in staff])[g].all(axis=1)
    lantern = (staff - [HOOK.x, HOOK.z, -HOOK.y]) @ rot(Y, math.degrees(-2.0)).T
    lit, g = g[lamp], g[~lamp]
    staff = staff @ rot(Y, math.degrees(-2.0)).T + [0, 0, 0.234]
    staff = staff @ (rot(X, -2) @ rot(Z, -3)).T
    rig, b = ob.import_raw(str(full), "Ysmer")
    for t in rig.animation_data.nla_tracks:
        t.mute = True
    rig.animation_data.action = rig.animation_data.nla_tracks["Idle"].strips[0].action
    bpy.context.scene.frame_set(0)
    h = rig.pose.bones["R_Hand"]
    q = v(h.matrix.to_quaternion().to_matrix())
    hook = rig.pose.bones["Lamp"]
    bind = v(hook.bone.matrix_local.to_quaternion().to_matrix())
    c = rot(X, -90)
    bad = []
    for lite in [False, True]:
        if lite:
            old = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=str(light))
            b.data = next(
                o for o in set(bpy.data.objects) - old if o.type == "MESH" and o.find_armature()
            ).data
        tri = v([p.vertices[:] for p in b.data.polygons])
        owner = v(
            [
                b.vertex_groups[max(p.groups, key=lambda g: g.weight).group].name
                for p in b.data.vertices
            ]
        )
        for t in rig.animation_data.nla_tracks:
            rig.animation_data.action = t.strips[0].action
            for f in range(int(rig.animation_data.action.frame_range[1]) + 1):
                bpy.context.scene.frame_set(f)
                ev = b.evaluated_get(bpy.context.evaluated_depsgraph_get())
                points = v([p.co[:] for p in ev.data.vertices]) @ c.T * 3.9
                world = (
                    staff @ (c @ v(h.matrix.to_quaternion().to_matrix()) @ q.T @ c.T).T
                    + c @ v(h.head) * 3.9
                )
                touching = contacts(world, g, points, tri, owner)
                hung = (
                    lantern @ (c @ v(hook.matrix.to_quaternion().to_matrix()) @ bind.T @ c.T).T
                    + c @ v(hook.head) * 3.9
                )
                near = contacts(hung, lit, points, tri, owner)
                if near:
                    bad.append((lite, t.name, f, "lantern", sorted(near)))
                if t.name == "Death":
                    # Down on the floor the coat's hem lies against the fallen staff.
                    touching = {n for n in touching if not n.startswith("Coat")}
                if (
                    "R_Hand" not in touching
                    or any(not name.startswith("R_Hand") for name in touching)
                    or world[:, 1].min() < 0
                ):
                    bad.append((lite, t.name, f, sorted(touching), round(world[:, 1].min(), 3)))
        if bad:
            raise ValueError("\n".join(map(str, bad)))
        print("Lantern clear", len(points))


if __name__ == "__main__":
    lantern_check()
    rifle_check()
