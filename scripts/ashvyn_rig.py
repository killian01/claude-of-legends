"""Local deform rig and archery study for Ashvyn's Tripo mesh."""

import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix
from mathutils import Vector as V


def skeleton():
    data = bpy.data.armatures.new("Nightbow")
    rig = bpy.data.objects.new("AshvynRig", data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")

    def add(name, a, b, parent=None):
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = a, b
        if parent:
            bone.parent = data.edit_bones[parent]
        return bone

    add("Root", (0, 0, 0), (0, 0, 0.16)).use_deform = False
    add("Pelvis", (0, -0.05, 1.106), (0, -0.05, 1.258), "Root")
    add("Spine", (0, -0.05, 1.258), (0, -0.04, 1.43), "Pelvis")
    add("Chest", (0, -0.04, 1.43), (0, -0.02, 1.79), "Spine")
    add("Head", (0, -0.02, 1.79), (0, -0.045, 2.195), "Chest")
    add("Sash", (0, -0.185, 1.234), (0, -0.19, 0.63), "Pelvis")
    for s, side in [(-1, ".R"), (1, ".L")]:
        shoulder = (s * 0.258, 0.00, 1.67)
        elbow = (s * 0.346, -0.009, 1.43)
        wrist = (s * 0.502, -0.04 if s > 0 else -0.019, 1.135)
        hand = (s * 0.546, wrist[1], 1.038)
        hip = (s * 0.151, -0.066, 1.141)
        knee = (s * 0.194, -0.093, 0.736)
        ankle = (s * 0.252, -0.018, 0.133)
        add("Clavicle" + side, (s * 0.035, -0.022, 1.686), shoulder, "Chest")
        add("UpperArm" + side, shoulder, elbow, "Clavicle" + side)
        add("Forearm" + side, elbow, wrist, "UpperArm" + side)
        add("Hand" + side, wrist, hand, "Forearm" + side)
        middle = (s * 0.546, wrist[1], 0.985)
        add("Fingers" + side, hand, middle, "Hand" + side)
        add("Tips" + side, middle, (s * 0.527, wrist[1], 0.938), "Fingers" + side)
        add(
            "Thumb" + side,
            (s * 0.493, wrist[1] - 0.052, 1.103),
            (s * 0.473, wrist[1] - 0.08, 1.022),
            "Hand" + side,
        )
        add("Thigh" + side, hip, knee, "Pelvis")
        add("Shin" + side, knee, ankle, "Thigh" + side)
        add("Foot" + side, ankle, (s * 0.298, -0.224, 0.035), "Shin" + side)
        add("Cape" + side, (s * 0.148, 0.137, 1.65), (s * 0.202, 0.182, 1.079), "Chest")
        add(
            "Hem" + side,
            (s * 0.202, 0.182, 1.079),
            (s * 0.22, 0.238, 0.417),
            "Cape" + side,
        )
        add(
            "Train" + side,
            (s * 0.22, 0.217, 0.785),
            (s * 0.23, 0.26, 0.373),
            "Hem" + side,
        )
    bpy.ops.object.mode_set(mode="OBJECT")
    data.display_type = "STICK"
    return rig


def skin(body, rig):
    # Weld coincident UV splits before smoothing. UVs live on face corners.
    mesh = body.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.000005)

    # Free the welded bridge between the right elbow and the back.
    def on_elbow(f):
        x, y, z = f.calc_center_median()
        return z > 0.88 and y < 0.064 and -x > 0.275 + max(0, 1.38 - z) * 0.43

    seam = [
        e
        for e in bm.edges
        if max(v.co.z for v in e.verts) < 1.57
        and len({on_elbow(f) for f in e.link_faces}) == 2
    ]

    # A small bridge joins the back of the right knee to a ragged hem.
    def knee(f):
        x, y, z = f.calc_center_median()
        return x < -0.118 and y < (-0.022 if z > 0.61 else 0.091) and x > -0.33

    seam += [
        e
        for e in bm.edges
        if all(0.30 < v.co.z < 1.085 for v in e.verts)
        and len({knee(f) for f in e.link_faces}) == 2
    ]
    bmesh.ops.split_edges(bm, edges=seam)

    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    # Flood-fill each hanging arm below the shoulder instead of
    # assigning the inside of the elbow to the neighbouring cape.
    links = [[] for v in mesh.vertices]
    for e in mesh.edges:
        a, b = e.vertices
        links[a].append(b)
        links[b].append(a)
    arm_ids = set()
    for side in (".R", ".L"):
        wrist = rig.data.bones["Hand" + side].head_local
        stack = [min(mesh.vertices, key=lambda v: (v.co - wrist).length).index]
        while stack:
            i = stack.pop()
            if i in arm_ids or mesh.vertices[i].co.z > 1.515:
                continue
            arm_ids.add(i)
            stack.extend(links[i])
    legs = set()
    for side in (".R", ".L"):
        ankle = rig.data.bones["Foot" + side].head_local
        stack = [min(mesh.vertices, key=lambda v: (v.co - ankle).length).index]
        while stack:
            i = stack.pop()
            if i in legs or mesh.vertices[i].co.z > 1.098:
                continue
            legs.add(i)
            stack.extend(links[i])
    print("Arm and leg vertex counts", len(arm_ids), len(legs))
    assert 7000 < len(legs) < 9400, "Recheck knee seam"
    assert 4000 < len(arm_ids) < 7500, "Recheck elbow seam"
    names = [b.name for b in rig.data.bones if b.use_deform]
    weights = np.zeros((len(mesh.vertices), len(names)), dtype=np.float32)
    for v in mesh.vertices:
        x, y, z = v.co
        side = ".L" if x > 0 else ".R"
        x = abs(x)
        # The back of the shroud almost touches the arm. Restrict the
        # elbow seeds to the front of this fold, then diffuse on edges.
        arm = x > 0.242 + 0.28 * (1.58 - z) and 1.515 < z < 1.705 and y < 0.065
        if v.index in legs:
            name = ("Thigh" if z > 0.73 else "Shin" if z > 0.14 else "Foot") + side
        elif v.index in arm_ids or arm:
            name = (
                "Thumb"
                if x < 0.507 and y < -0.057 and z < 1.106
                else "Tips"
                if z < 0.985
                else "Fingers"
                if z < 1.038
                else "Hand"
                if z < 1.135
                else "Forearm"
                if z < 1.43
                else "UpperArm"
            ) + side
        elif z > 1.807:
            name = "Head"
        elif z > 1.598:
            name = "Clavicle" + side if x > 0.195 and z < 1.75 else "Chest"
        elif y > 0.058 or (x > 0.245 and y > 0.013 and z < 1.58 and z > 0.37):
            name = ("Cape" if z > 1.07 else "Hem") + side
        elif z > 1.416:
            name = "Chest"
        elif z > 1.24:
            name = "Spine"
        elif x < 0.109 and z < 1.19 and y < -0.108:
            name = "Sash"
        elif z > 1.132:
            name = "Pelvis"
        else:
            name = ("Sash" if y < -0.08 else "Hem" + side) if z < 1.098 else "Pelvis"
        if name.startswith("Hem") and z < 0.785 and y > 0.09:
            name = "Train" + side
        weights[v.index, names.index(name)] = 1
    # Support the hood with a broad transition into the scarf.
    for v in mesh.vertices:
        x, y, z = v.co
        if 1.741 < z < 1.877:
            h = (z - 1.741) / 0.136
            row = weights[v.index]
            row.fill(0)
            row[names.index("Head")] = h
            row[names.index("Chest")] = 1 - h
    edges = np.empty(2 * len(mesh.edges), dtype=np.int32)
    mesh.edges.foreach_get("vertices", edges)
    a, b = edges.reshape((-1, 2)).T
    src, dst = np.r_[a, b], np.r_[b, a]
    degree = np.maximum(1, np.bincount(dst, minlength=len(weights)))[:, None]
    for step in range(18):
        for name, column in zip(names, weights.T):
            if step >= 4 and name.startswith(("Thumb", "Fingers", "Tips", "Hand")):
                continue
            mean = (
                np.bincount(dst, weights=column[src], minlength=len(weights))
                / degree[:, 0]
            )
            column[:] = 0.32 * column + 0.68 * mean
    keep = np.argpartition(weights, -4, axis=1)[:, -4:]
    groups = [body.vertex_groups.new(name=n) for n in names]
    for i, row in enumerate(weights):
        ids = [j for j in keep[i] if row[j] > 0.015]
        total = sum(row[j] for j in ids)
        for j in ids:
            groups[j].add([i], float(row[j] / total), "REPLACE")
    body.parent = rig
    body.modifiers.new("Skin", "ARMATURE").object = rig


def archery(path):
    """Prepare the Tripo bow, shape keys and string anchors."""
    bpy.ops.import_scene.gltf(filepath=str(path))
    bow = next(o for o in bpy.context.selected_objects if o.type == "MESH")
    mesh = bow.data
    # The source node carries a slight yaw. Align the mesh in its local
    # symmetry plane, with the leather wrap as the hand pivot.
    bow.rotation_mode = "XYZ"
    bow.matrix_world = Matrix.Identity(4)
    mesh.transform(
        Matrix.Diagonal((1.31, 1.16, 1.43, 1))
        @ Matrix.Translation((-0.171, 0, -0.046))
        @ Matrix.Rotation(-math.pi / 2, 4, "Z")
    )
    mesh.update()
    bow.name = "Nightbow | grip"
    mesh.name = "Nightbow"
    mesh.materials[0].name = "Nightbow | obsidian"
    for node in mesh.materials[0].node_tree.nodes:
        if node.type == "TEX_IMAGE":
            node.image.name = "Nightbow_" + node.image.name.split("_")[0]
            if not node.image.packed_file:
                node.image.pack()
    # Anchor to actual vertices inside the two hooked tips.
    anchors = [
        min(mesh.vertices, key=lambda v: (v.co - V((-0.463, 0, z))).length).index
        for z in (0.623, -0.761)
    ]
    rest = bow.shape_key_add(name="Basis")
    flex = bow.shape_key_add(name="Draw")
    for v in flex.data:
        distance = min(1, abs(v.co.z) / (0.63 if v.co.z > 0 else 0.76))
        v.co.x -= 0.155 * distance**2
        v.co.z *= 1 - 0.137 * distance**2
    cord = bpy.data.materials.new("Bowstring")
    cord.diffuse_color = (0.39, 0.23, 0.82, 1)
    if not cord.use_nodes:
        cord.use_nodes = True
    thread = cord.node_tree.nodes.get("Principled BSDF")
    thread.inputs["Base Color"].default_value = cord.diffuse_color
    thread.inputs["Emission Color"].default_value = (0.54, 0.325, 0.97, 1)
    thread.inputs["Emission Strength"].default_value = 1.21
    return bow, anchors, rest, flex, cord
