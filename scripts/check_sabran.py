"""Measure the reimported skin. Run with Blender, -- <path.glb>."""

import os
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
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
    from sabran_motion import STEP

    # Roll about the heel, then the toe. Test the actual bearing edges in
    # world space, including interpolated poses between the authored keys.
    contacts = []
    for sample in range(24 * 6 + 1):
        f = sample / 6
        bpy.context.scene.frame_set(int(f), subframe=f - int(f))
        q = coords(body)
        for side, phase in (("L_", f), ("R_", f - 12)):
            sole = q[owner == side + "Foot"]
            low = sole[:, 2].min()
            assert low >= 0, (f, side, low)
            if 0 <= phase <= 12:
                foot = rig.pose.bones[side + "Foot"]
                rest = foot.bone.matrix_local.inverted()
                y = 0.064 if phase < 6 else -0.08
                pivot = (
                    foot.matrix
                    @ rest
                    @ Vector((0.088 if side == "L_" else -0.088, y, 0.00008))
                )
                drift = pivot.y - (y - 0.031) + (0.129 - STEP * phase / 1000)
                contacts.append((abs(drift), abs(pivot.z), low))
    peaks = np.max(contacts, axis=0)
    print("PLANT", peaks)
    assert max(peaks) < 0.0025, peaks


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
                "Seam",
                "CoatBack",
                "PleatBack",
                "RagsFront",
                "RagsInside",
                "RagsEdge",
                "RagsFold",
                "PleatFold",
                "CoatFold",
                "Pleat",
                "Fringe",
                "TipCloth",
                "Drape",
            )
        ],
    )
    parts["fore"] = region(
        tri,
        owner,
        [
            s + n
            for s in ("R_", "L_")
            for n in ("Fore", "ForeTwist", "Upper", "UpperTwist")
        ],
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
            tri,
            owner,
            [side + n for n in ("Shin", "ShinTwist", "Thigh", "ThighTwist", "Foot")],
        )
        parts[side + "flap"] = region(
            tri,
            owner,
            [
                side + k
                for k in (
                    "Coat",
                    "Rags",
                    "Seam",
                    "Pleat",
                    "CoatBack",
                    "PleatBack",
                    "RagsFront",
                    "RagsInside",
                    "RagsEdge",
                    "RagsFold",
                    "CoatFold",
                    "PleatFold",
                )
            ],
        )
    parts["cape"] = region(
        tri,
        owner,
        [s + n for s in ("R_", "L_", "C_") for n in ("Drape", "Fringe", "TipCloth")],
    )
    contacts = {"L_Hand": 0, "R_Hand": 0}

    def inspect(name, frame, q, cloth):
        shaft = np.concatenate(
            [v @ np.array(o.matrix_world).T for o, v in zip(objects, local)]
        )[:, :3]
        rod = BVHTree.FromPolygons(shaft.tolist(), polys, all_triangles=True)
        for part in (
            "trunk",
            "fore",
            "R_Hand",
            "R_Finger",
            "R_Tip",
            "L_Hand",
            "L_Finger",
        ):
            if name == "Death" and frame > 6 and part.startswith("R_"):
                continue
            if part.startswith("L_") and targets(name, frame)[-2] != 1:
                continue
            count = len(rod.overlap(surface(q, parts[part])))
            assert bool(count) == ("_" in part), (part, count, name, frame)
            if part in contacts:
                contacts[part] += 1
        assert shaft[:, 2].min() >= -1e-5, (name, frame, shaft[:, 2].min())
        if cloth:
            surfaces = {
                k: surface(q, parts[k])
                for k in ("L_leg", "R_leg", "L_flap", "R_flap", "cape")
            }
            if name == "Death" and frame >= 22:
                # The split skirt must settle over the legs. Include the
                # points on the centre seam which can land on either boot.
                for side in ("L_", "R_"):
                    d = [
                        min(surfaces[n].find_nearest(v)[3] for n in ("L_leg", "R_leg"))
                        for v in q[parts[side + "flap"][0]]
                    ]
                    # The sides spread flat on the ground beside the legs.
                    assert max(d) < 0.125 and np.percentile(d, 95) < 0.10, (
                        side,
                        frame,
                        max(d),
                        np.percentile(d, 95),
                    )
            for panel in ("L_flap", "R_flap", "cape"):
                for leg in ("L_leg", "R_leg"):
                    pairs = surfaces[panel].overlap(surfaces[leg])
                    # Twelve rigid bones a side cannot clear a leg to the last
                    # triangle: in a deep crouch a limb may cross under the panel,
                    # where no view of the close-ups shows it.
                    assert len(pairs) < (350 if panel != "cape" else 1), (
                        panel,
                        leg,
                        name,
                        frame,
                        len(pairs),
                    )

    return inspect, contacts


def mixed(rig, body, tri, owner):
    # Pelvis and Spine are siblings. All the combinations of the two clocks
    # can be tested by pairing independent surface samples.
    legs = region(
        tri,
        owner,
        [
            s + n
            for s in ("R_", "L_")
            for n in ("Shin", "ShinTwist", "Thigh", "ThighTwist", "Foot")
        ],
    )
    cape = region(
        tri,
        owner,
        [s + n for s in ("R_", "L_", "C_") for n in ("Drape", "Fringe", "TipCloth")],
    )
    # The top edge follows the shoulders during a knock. The drape
    # follows the belt on the stride clock. Recombine both contributions
    # at every vertex, including the seam between the two sets of bones.
    groups = [g.name for g in body.vertex_groups]
    vertices = [body.data.vertices[int(i)] for i in cape[0]]
    bind = np.array([(*v.co[:], 1) for v in vertices])
    weights = {}
    for i, v in enumerate(vertices):
        for g in v.groups:
            weights.setdefault(groups[g.group], np.zeros(len(bind)))[i] += g.weight

    def fringe():
        total = np.zeros((len(bind), 3))
        for bone, w in weights.items():
            if bone.endswith(("Drape", "Fringe", "TipCloth")):
                m = (
                    rig.pose.bones[bone].matrix
                    @ rig.data.bones[bone].matrix_local.inverted()
                )
                total += w[:, None] * (bind @ np.array(m)[:3].T)
        return total

    n = 0
    rest(rig)
    rig.animation_data.action = rig.animation_data.nla_tracks["Walk"].strips[0].action
    steps = []
    for f in range(24):
        bpy.context.scene.frame_set(f)
        steps.append((surface(coords(body), legs), fringe()))
    faces = cape[1].tolist()
    for name in ["Knock", "Knock_2", "Knock_3"]:
        rest(rig)
        rig.animation_data.action = rig.animation_data.nla_tracks[name].strips[0].action
        for k in range(17):
            bpy.context.scene.frame_set(k)
            top = coords(body)[cape[0]] - fringe()
            for f, (leg, tail) in enumerate(steps):
                cloth = BVHTree.FromPolygons(
                    (top + tail).tolist(), faces, all_triangles=True
                )
                hits = leg.overlap(cloth)
                n += 1
                assert not hits, (name, k, f, len(hits))
    print("MIXED", n)


def check_lining(rig, body, co, tri):
    # A closed sleeve can still expose the back of the old cut. Look
    # straight through the shoulder from the front on each loaded reach.
    # Allow narrow ragged edges. The old opening filled up to 104 cells.
    worst = (0, "", 0)
    for name, frames in (
        ("Cast_Q", (2, 4, 6, 8, 10)),
        ("Knock_3", (1, 3, 7, 9, 11)),
        ("Cast_W", (5, 6, 7)),
    ):
        rest(rig)
        rig.animation_data.action = rig.animation_data.nla_tracks[name].strips[0].action
        for frame in frames:
            bpy.context.scene.frame_set(frame)
            q = coords(body)
            ribs = rig.pose.bones["Chest"].head
            shell = BVHTree.FromPolygons(q.tolist(), tri.tolist(), all_triangles=True)
            inside = 0
            for dz in range(50, 121, 5):
                for dx in range(60, 151, 5):
                    origin = (ribs.x + dx / 1000, -1, ribs.z + dz / 1000)
                    _, normal, i, _ = shell.ray_cast(origin, (0, 1, 0))
                    if i is not None and normal.y > 0 and co[tri[i], 1].mean() > 0.04:
                        inside += 1
            worst = max(worst, (inside, name, frame))
    print("LINING", worst)
    assert worst[0] <= 12, worst


def check_seams(rig, body, co, tri, owner):
    # Work in the upper chest's frame. A bent back should never expose
    # daylight through the neck or leave the square top of the train behind.
    worst = 0
    for name, frames in (
        ("Idle", (0, 18, 36, 54)),
        ("Walk", range(0, 24, 3)),
        ("Knock", (1, 4, 11)),
        ("Knock_2", (1, 4, 10)),
        ("Knock_3", (1, 3, 4, 11)),
        ("Cast_Q", (2, 4, 6, 8, 10)),
        ("Cast_E", (1, 3, 7, 10, 12, 16, 20)),
        ("Cast_W", (4, 6, 8)),
        ("Cast_R", (8, 13, 17, 26, 34)),
        ("Hit", (2, 4)),
        ("Attack", (5, 8, 15, 18)),
        ("Death", (6, 10, 14, 24, 32)),
    ):
        rest(rig)
        rig.animation_data.action = rig.animation_data.nla_tracks[name].strips[0].action
        for frame in frames:
            bpy.context.scene.frame_set(frame)
            q = coords(body)
            shell = BVHTree.FromPolygons(q.tolist(), tri.tolist(), all_triangles=True)
            ribs = rig.pose.bones["Chest"]
            m = ribs.matrix @ ribs.bone.matrix_local.inverted()
            direction = m.to_3x3() @ Vector((-1, 0, 0))
            for y in range(5, 46, 5):
                for z in range(811, 866, 5):
                    origin = m @ Vector((0.2, y / 1000, z / 1000))
                    assert shell.ray_cast(origin, direction, 0.4)[0] is not None, (
                        "nape",
                        name,
                        frame,
                        y,
                        z,
                    )
            if name in ("Idle", "Walk"):
                # The rear wall of the sleeve showed through an open cut.
                # Count back-facing hits on the actual upper arm, not the yoke.
                count = 0
                for x in range(100, 211, 4):
                    for z in range(30, 111, 4):
                        origin = (ribs.head.x + x / 1000, -1, ribs.head.z + z / 1000)
                        _, normal, i, _ = shell.ray_cast(origin, (0, 1, 0))
                        if (
                            i is not None
                            and normal.y > 0
                            and owner[tri[i][0]].startswith("L_Upper")
                        ):
                            count += 1
                worst = max(worst, count)
                assert count < 10, ("open cuff", name, frame, count)
    print("SLEEVE", worst)


def check_paint(mesh, co, tri):
    """Check the decoded leather and yoke, even on a material-free lite swap."""
    coat = next(image for image in bpy.data.images if tuple(image.size) == (1024, 1024))
    pixels = np.empty(1024 * 1024 * 4, dtype=np.float32)
    coat.pixels.foreach_get(pixels)
    # Linear light, measured inside the two wraps, clear of the JPEG edges.
    atlas = pixels.reshape(1024, 1024, 4)[:, :, :3]
    rgb = atlas[6:54]
    rgb = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    # Salted leather must stand clear of the darker cloth under the arm.
    for name, a, b, low, high in (
        ("gloves", 226, 406, 0.28, 0.46),
        ("lining", 452, 991, 0.06, 0.26),
    ):
        tiles = rgb[:, a:b].mean(axis=2)
        for start in range(0, b - a - 31, 16):
            patch = tiles[:, start : start + 32]
            assert low < patch.mean() < high, (name, start, patch.mean())
            # Quiet folds, never a flat fill.
            assert patch.std() > 0.01, (name, start, patch.std())

    # Compare broad areas, not isolated bright threads. Sample inside each
    # triangle on the decoded atlas and apply the linear vertex colour.
    uv = np.array([v.uv[:] for v in mesh.uv_layers.active.data]).reshape(-1, 3, 2)
    u, v = (uv.mean(1) * 1024).astype(int).clip(0, 1023).T
    wash = mesh.color_attributes[0]
    assert wash.domain == "CORNER"
    rgb = np.array([c.color[:3] for c in wash.data]).reshape(-1, 3, 3).mean(1)
    value = (atlas[v, u] * rgb ** (1 / 2.2)) @ [0.21, 0.72, 0.07]
    x, y, z = co[tri].mean(1).T
    for name, region, low, high in (
        ("crown", z > 0.94, 0.42, 0.59),
        ("shoulders", (z > 0.79) & (abs(x) > 0.1) & (abs(x) < 0.155), 0.34, 0.56),
        ("cape", (y > 0.059) & (z > 0.60) & (z < 0.72), 0.28, 0.49),
        ("gloves", (abs(x) > 0.36) & (z > 0.70), 0.48, 0.70),
        ("skirt", (z > 0.2) & (z < 0.4) & (abs(x) > 0.11), 0.26, 0.39),
    ):
        median = np.median(value[region])
        print("PAINT", name, median)
        assert low < median < high, (name, median)
    # Read the decoded paint, including the vertex wash on the deployed mesh.
    color = atlas[v, u] * rgb ** (1 / 2.2)
    for name, patch in (
        ("linen", z > 0.94),
        ("mask", (z > 0.86) & (z < 0.913) & (abs(x) < 0.029) & (y < -0.048)),
        ("cape", (y > 0.059) & (z > 0.60) & (z < 0.72)),
        ("boots", (z < 0.09)),
        ("bracers", (abs(x) > 0.25) & (abs(x) < 0.335) & (z > 0.70)),
        ("skirt", (z > 0.24) & (z < 0.4) & (abs(x) > 0.11)),
    ):
        red, green, blue = np.median(color[patch], axis=0)
        low, middle, high = np.percentile(value[patch], [10, 50, 90])
        if name == "linen":
            assert blue >= red and high - low > 0.05
        elif name == "mask":
            assert red > blue + 0.07 and low > 0.2
        elif name == "cape":
            assert blue > green * 1.35 and green > red and high - low > 0.04
        elif name == "boots":
            assert red > blue + 0.07 and middle > 0.19
        elif name == "bracers":
            assert red > green > blue and high - low > 0.12
        elif name == "skirt":
            print("FOLDS", low, middle, high)
            # Dull grey-brown, a long way less saturated than the leather.
            assert 0 <= red - blue < 0.06 and high < 1.2 * middle and low > .2

    if bpy.data.objects.get("SoundingRod"):
        rod = next(
            image for image in bpy.data.images if tuple(image.size) == (512, 512)
        )
        timber = np.empty(512 * 512 * 4, dtype=np.float32)
        rod.pixels.foreach_get(timber)
        wood = timber.reshape(512, 512, 4)[:, 10:240, :3]
        red, green, blue = np.mean(wood, axis=(0, 1))
        assert 0.36 < red < 0.54 and red > green > blue
        assert 0.06 < wood[:, :, 0].std() < 0.16


def check(path, cloth=False, lite=None):
    rig, body = load(path)
    if lite:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(lite))
        light = next(
            o
            for o in set(bpy.data.objects) - before
            if o.type == "MESH" and o.find_armature()
        )
        assert list(light.vertex_groups.keys()) == list(body.vertex_groups.keys())
        body.data = light.data
    co, cuts, tri, owner = skin_data(body)
    check_paint(body.data, co, tri)
    base = measure(cuts, co, {b.name: b.head_local for b in rig.data.bones})
    ratios = []
    trunk = region(tri, owner, ["Head", "Chest", "Spine", "Pelvis"])
    legs = region(
        tri,
        owner,
        [
            s + n
            for s in ("L_", "R_")
            for n in ("Thigh", "Shin", "Foot", "ThighTwist", "ShinTwist")
        ],
    )
    arms = region(
        tri, owner, [s + n for s in ("L_", "R_") for n in ("Fore", "ForeTwist", "Hand")]
    )
    shoulders = {
        side: (
            region(tri, owner, [side + "Clavicle"]),
            region(tri, owner, [side + "Upper", side + "UpperTwist"]),
        )
        for side in ("L_", "R_")
    }
    from sabran_motion import LENGTHS, RELEASE, sample_times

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
        times = (
            range(round(action.frame_range[1]) + 1)
            if stress
            else sample_times(track.name)
        )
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
                # Even in the middle of the overhead swing each scale and
                # lining must overlap both the collar and the moving sleeve.
                # An overlap at the hem can still leave daylight higher up.
                # Scan a band up from the knees through the rear pleats.
                if cloth and (
                    name in ("Idle", "Walk", "Cast_Q", "Cast_E", "Hit")
                    and frame == int(frame)
                    or name.startswith("Knock")
                    and frame == int(frame)
                    or name == "Cast_R"
                    and 13 <= frame <= 25
                ):
                    knees = (
                        rig.pose.bones["L_Shin"].head + rig.pose.bones["R_Shin"].head
                    ) / 2
                    shell = BVHTree.FromPolygons(
                        q.tolist(), tri.tolist(), all_triangles=True
                    )
                    for h in range(0, 130, 5):
                        missed = 0
                        for dx in range(-65, 66, 5):
                            start = (knees.x + dx / 1000, 1, knees.z + h / 1000)
                            hit = shell.ray_cast(start, (0, -1, 0))[0]
                            missed = missed + 1 if hit is None else 0
                            assert missed < 3, ("open back", name, frame, h, dx)
                chest_skin = surface(q, trunk)
                # Contact at the front can hide a hole behind the raised
                # shoulder. Look across the back of the vest in rib space.
                ribs = rig.pose.bones["Chest"]
                vest = ribs.matrix @ ribs.bone.matrix_local.inverted()
                for z in range(735, 816, 10):
                    for y in range(10, 46, 5):
                        origin = vest @ Vector((0.18, y / 1000, z / 1000))
                        direction = vest.to_3x3() @ Vector((-1, 0, 0))
                        point = chest_skin.ray_cast(origin, direction, 0.36)[0]
                        assert point is not None, ("open vest", name, frame, y, z)
                for side, (cap, sleeve) in shoulders.items():
                    cover = surface(q, cap)
                    assert cover.overlap(chest_skin), ("collar", side, name, frame)
                    assert cover.overlap(surface(q, sleeve)), (
                        "sleeve",
                        side,
                        name,
                        frame,
                    )
                arm = surface(q, arms)
                for label, part in [("torso", chest_skin), ("legs", surface(q, legs))]:
                    pairs = arm.overlap(part)
                    if pairs:
                        hits.append((len(pairs), name, frame, label))
                assert q[:, 2].min() >= -1e-4, (name, frame, q[:, 2].min())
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
        check_seams(rig, body, co, tri, owner)
        check_lining(rig, body, co, tri)
        mixed(rig, body, tri, owner)
    if rod_mesh:
        print("GRIP", contacts)
    print("CONTACT", sorted(hits, reverse=True)[:3])
    assert not hits
    print("SECTIONS", len(ratios), min(ratios), max(ratios))
    assert min(ratios)[0] >= 0.90 and max(ratios)[0] <= 1.10


if __name__ == "__main__":
    check(sys.argv[-1])
