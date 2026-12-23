"""Measure the reimported skin. Run with Blender, -- <path.glb>."""

import os
import sys
import bpy
import numpy as np
from mathutils import Matrix
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(__file__))
from check_dain import measure

LINKS = {
    "Upper": ("Fore", (0.32, 0.49, 0.65)),
    "Fore": ("Hand", (0.3, 0.48, 0.64)),
    "Thigh": ("Shin", (0.25, 0.5, 0.75)),
    "Shin": ("Foot", (0.25, 0.5, 0.75)),
}


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    body = next(o for o in bpy.data.objects if o.type == "MESH" and o.find_armature())
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    rest(rig)
    return rig, body


def rest(rig):
    rig.animation_data.action = None
    for b in rig.pose.bones:
        b.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()


def skin_data(body):
    tri = np.array([p.vertices[:] for p in body.data.polygons])
    names = [g.name for g in body.vertex_groups]
    weights = np.zeros((len(body.data.vertices), len(names)))
    for v in body.data.vertices:
        for g in v.groups:
            weights[v.index, g.group] += g.weight
    assert (weights > 0).sum(axis=1).max() <= 4
    assert np.abs(weights.sum(axis=1) - 1).max() < 0.0001
    co = np.array([v.co[:] for v in body.data.vertices])
    cuts = {}
    for side in ("L_", "R_"):
        for link, (child, stations) in LINKS.items():
            owner = side + link
            cols = [i for i, n in enumerate(names) if n in (owner, owner + "Twist")]
            own = weights[:, cols].sum(axis=1)[tri].mean(axis=1) >= 0.5
            if link == "Fore":
                # Hanging name plates are separate from the sleeve's circumference.
                own &= (co[tri, 2] > 0.742).all(axis=1)
            edges = tri[own][:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
            cuts[owner] = side + child, stations, np.unique(np.sort(edges), axis=0).T
    return co, cuts, tri, np.array(names)[weights.argmax(axis=1)]


def coords(obj):
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    v = np.empty(3 * len(mesh.vertices), dtype="f")
    mesh.vertices.foreach_get("co", v)
    return v.reshape(-1, 3).astype(float)


def surface(q, subset):
    v, f = subset
    return BVHTree.FromPolygons(q[v].tolist(), f.tolist(), all_triangles=True)


def region(tri, owner, names):
    t = tri[np.isin(owner[tri], names).all(axis=1)]
    v, f = np.unique(t, return_inverse=True)
    return v, f.reshape(-1, 3)


def stride(rig, body, owner):
    values = []
    for sample in range(24 * 6 + 1):
        f = sample / 6
        bpy.context.scene.frame_set(int(f), subframe=f - int(f))
        q = coords(body)
        rod = rig.pose.bones["Rod"]
        shoe = rod.head - 0.655 * rod.vector.normalized()
        for side in ["L_", "R_"]:
            sole = q[owner == side + "Foot"]
            values.append((f, side, sole[:, 2].min(), sole[:, 1].mean(), shoe.y, shoe.z))
    for side in ["L_", "R_"]:
        start = 0 if side == "L_" else 12
        planted = np.array(
            [[f, y] for f, s, z, y, _, _ in values if s == side and start <= f <= start + 12]
        )
        speed = (planted[-1, 1] - planted[0, 1]) * 2
        drift = np.ptp(planted[:, 1] - speed * planted[:, 0] / 24)
        floor = min((z, f) for f, s, z, *_ in values if s == side)
        print("PLANT", side, "speed", speed, "drift", drift, "lowest", floor)
        assert drift < 0.001 and floor[0] >= 0
    heels = np.array([[f, y, z] for f, s, _, _, y, z in values if f <= 7])
    print("SHOE", np.ptp(heels[:, 1] - 0.03272 * heels[:, 0]), heels[:, 2].min(), heels[:, 2].max())


def contact_test(tri, owner):
    from sabran_motion import targets

    parts = {}
    for side in ("R_", "L_"):
        for limb in ("Hand", "Finger", "Tip"):
            parts[side + limb] = region(
                tri, owner, [n for n in set(owner) if n.startswith(side + limb)]
            )
    parts["trunk"] = region(
        tri,
        owner,
        ["Head", "Chest", "Spine", "Pelvis"]
        + [
            s + n
            for s in ("R_", "L_")
            for n in (
                "Shin",
                "ShinTwist",
                "Thigh",
                "ThighTwist",
                "Foot",
                "Coat",
                "Rags",
                "Pleat",
                "Fringe",
                "Drape",
            )
        ],
    )
    parts["fore"] = region(
        tri,
        owner,
        [s + n for s in ("R_", "L_") for n in ("Fore", "ForeTwist", "Upper", "UpperTwist")],
    )
    objects = [bpy.data.objects[n] for n in ("SoundingRod", "GraveGlass", "GraveTags")]
    v = []
    polys = []
    for obj in objects:
        polys.extend([[len(v) + j for j in p.vertices] for p in obj.data.polygons])
        v.extend([a.co[:] for a in obj.data.vertices])
    local = [np.array([(*v.co[:], 1) for v in o.data.vertices]) for o in objects]
    for side in ("L_", "R_"):
        parts[side + "leg"] = region(
            tri, owner, [side + n for n in ("Shin", "ShinTwist", "Thigh", "ThighTwist", "Foot")]
        )
        parts[side + "flap"] = region(tri, owner, [side + "Coat", side + "Rags", side + "Pleat"])
    parts["cape"] = region(
        tri, owner, [s + n for s in ("R_", "L_", "C_") for n in ("Drape", "Fringe")]
    )
    contacts = {"L_Hand": 0, "R_Hand": 0}

    def inspect(name, frame, q, cloth):
        shaft = np.concatenate([v @ np.array(o.matrix_world).T for o, v in zip(objects, local)])[
            :, :3
        ]
        rod = BVHTree.FromPolygons(shaft.tolist(), polys, all_triangles=True)
        for part in ("trunk", "fore", "R_Hand", "R_Finger", "R_Tip", "L_Hand", "L_Finger", "L_Tip"):
            if part.startswith("L_") and targets(name, frame)[-2] != 1:
                continue
            count = len(rod.overlap(surface(q, parts[part])))
            assert bool(count) == ("_" in part), (part, count, name, frame)
            if part in contacts:
                contacts[part] += 1
        if name != "Cast_E":
            assert shaft[:, 2].min() >= -1e-5, (name, frame, shaft[:, 2].min())
        if cloth:
            surfaces = {
                k: surface(q, parts[k]) for k in ("L_leg", "R_leg", "L_flap", "R_flap", "cape")
            }
            for panel in ("L_flap", "R_flap", "cape"):
                for leg in ("L_leg", "R_leg"):
                    pairs = surfaces[panel].overlap(surfaces[leg])
                    assert not pairs, (panel, leg, name, frame, len(pairs))

    return inspect, contacts


def mixed(rig, body, tri, owner):
    # Pelvis and Spine are siblings. All the combinations of the two clocks
    # can be tested by pairing independent surface samples.
    legs = region(
        tri,
        owner,
        [s + n for s in ("R_", "L_") for n in ("Shin", "ShinTwist", "Thigh", "ThighTwist", "Foot")],
    )
    cape = region(tri, owner, [s + n for s in ("R_", "L_", "C_") for n in ("Drape", "Fringe")])
    n = 0
    for name in ["Knock", "Knock_2", "Knock_3"]:
        walk = rig.animation_data.nla_tracks["Walk"].strips[0].action
        knock = rig.animation_data.nla_tracks[name].strips[0].action
        rest(rig)
        rig.animation_data.action = knock
        poses = []
        for f in range(17):
            bpy.context.scene.frame_set(f)
            poses.append(surface(coords(body), cape))
        rest(rig)
        rig.animation_data.action = walk
        for f in range(24):
            bpy.context.scene.frame_set(f)
            leg = surface(coords(body), legs)
            for k, cloth in enumerate(poses):
                hits = leg.overlap(cloth)
                n += 1
                assert not hits, (name, k, f, len(hits))
    print("MIXED", n)


def check(path, cloth=False, lite=None):
    rig, body = load(path)
    if lite:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(lite))
        light = next(
            o for o in set(bpy.data.objects) - before if o.type == "MESH" and o.find_armature()
        )
        assert list(light.vertex_groups.keys()) == list(body.vertex_groups.keys())
        body.data = light.data
    co, cuts, tri, owner = skin_data(body)
    base = measure(cuts, co, {b.name: b.head_local for b in rig.data.bones})
    ratios = []
    trunk = region(tri, owner, ["Head", "Chest", "Spine", "Pelvis"])
    legs = region(
        tri,
        owner,
        [s + n for s in ("L_", "R_") for n in ("Thigh", "Shin", "Foot", "ThighTwist", "ShinTwist")],
    )
    arms = region(tri, owner, [s + n for s in ("L_", "R_") for n in ("Fore", "ForeTwist", "Hand")])
    from sabran_motion import LENGTHS, RELEASE, drive_times

    stress = "Stress" in rig.animation_data.nla_tracks
    if not stress:
        assert set(rig.animation_data.nla_tracks.keys()) == set(LENGTHS)
    hits = []
    rod_mesh = bpy.data.objects.get("SoundingRod")
    if rod_mesh:
        inspect, contacts = contact_test(tri, owner)
    edges = tri[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    for track in rig.animation_data.nla_tracks:
        rest(rig)
        action = track.strips[0].action
        rig.animation_data.action = action
        print("CLIP", action.name, action.frame_range[:])
        times = drive_times() if track.name == "Cast_R" else range(round(action.frame_range[1]) + 1)
        for frame in times:
            bpy.context.scene.frame_set(int(frame), subframe=frame - int(frame))
            q = coords(body)
            vals = measure(cuts, q, {b.name: b.head for b in rig.pose.bones})
            for k, (_, area) in vals.items():
                if k[1] != "length":
                    ratios.append((area / base[k][1], action.name, frame, k))
            dist = np.linalg.norm(q[edges[:, 0]] - q[edges[:, 1]], axis=1)
            if not stress:
                name = track.name
                if rod_mesh:
                    inspect(name, frame, q, cloth)
                assert abs(action.frame_range[1] - LENGTHS[name]) < 0.001
                if frame == 0:
                    first = q
                if name in ("Idle", "Walk") and frame == LENGTHS[name]:
                    print("SEAM", name, abs(q - first).max())
                    assert abs(q - first).max() < 1e-5
                arm = surface(q, arms)
                for label, part in [("torso", trunk), ("legs", legs)]:
                    pairs = arm.overlap(surface(q, part))
                    if pairs:
                        hits.append((len(pairs), name, frame, label))
                if name != "Cast_E":
                    assert q[:, 2].min() >= -1e-6, (name, frame, q[:, 2].min())
                rod = rig.pose.bones["Rod"]
                shoe = rod.head - 0.655 * rod.vector.normalized()
                if frame == RELEASE.get(name, 0):
                    hip = rig.pose.bones["Pelvis"].head
                    chest = rig.pose.bones["Chest"]
                    print(
                        "BEAT",
                        name,
                        "pelvis",
                        np.round(hip, 4),
                        "chest",
                        np.round(chest.vector.normalized(), 3),
                        "shoe",
                        np.round(shoe, 4),
                        "glass",
                        np.round(rod.head + 0.345 * rod.vector.normalized(), 4),
                    )
                if name == "Attack":
                    assert shoe.z > 0
                if name == "Walk" and frame == 24:
                    stride(rig, body, owner)
            if action.name.startswith("Stress"):
                print("EDGE", frame, dist.max(), owner[edges[dist.argmax()]])
    if cloth:
        mixed(rig, body, tri, owner)
    if rod_mesh:
        print("GRIP", contacts)
    print("CONTACT", sorted(hits, reverse=True)[:3])
    assert not hits
    print("SECTIONS", len(ratios), min(ratios), max(ratios))
    assert min(ratios)[0] >= 0.90 and max(ratios)[0] <= 1.10


if __name__ == "__main__":
    check(sys.argv[-1])
