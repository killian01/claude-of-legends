"""Blender 4.2, see docs/sabran-model.md. Each step reads the preceding gate's output."""

import gzip
import json
import os
import struct
from pathlib import Path
import sys
import bpy
import numpy as np


sys.path.insert(0, os.path.dirname(__file__))
from sabran_parts import source
import pack_body


def blank():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 24


def material(name, rgb, path=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = 0.94 if name in ("Tar", "Mantle") else 0.84
    if path:
        tex = m.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(str(path))
        m.node_tree.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    return m


def object_mesh(name, p, f, mat, uv=None, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata((np.array(p) / 1000).tolist(), [], np.array(f).tolist())
    mesh.update()
    if uv is not None:
        mesh.uv_layers.new().data.foreach_set("uv", np.array(uv, dtype="f").ravel())
    mesh.materials.append(mat)
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def reduce(obj, target):
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("Outline", "DECIMATE")
    if obj.name == "Flap" and target < 2000:
        # Keep the flexion crease. A single triangle from thigh to shin
        # makes a chord across the bent knee even with correct weights.
        keeper = obj.vertex_groups.new(name="Knee")
        for v in obj.data.vertices:
            # Preserve the overlap behind the thigh on the light mesh too.
            x, y, z = v.co
            rear_seam = x < 0.045 and z > 0.30 and y > 0.025
            keeper.add(
                [v.index], 0 if rear_seam else min(1, abs(z - 0.285) * 14), "REPLACE"
            )
        mod.vertex_group = keeper.name
        mod.vertex_group_factor = 10
    mod.ratio = min(1, target / len(obj.data.polygons))
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


# Radius of the arm's cloth from the shoulder to the cuff: it only ever narrows,
# so three layers read as one sleeve and never as a string of balls.
# Its root is a short round cap over the open cut of the bind, as wide as the arm at
# once: a thin root drew the shoulder as a ball on a stalk.
SLEEVE = ((98, 6), (106, 16), (118, 27), (133, 35), (156, 38), (185, 34), (230, 30), (262, 28), (300, 24), (350, 21))


def sleeve_taper(q, key):
    x = q[:, 0]
    centre = np.stack(
        [np.interp(x, [111, 222, 354], [11, 21, 5]), np.interp(x, [111, 222, 354], [784, 777, 769])],
        axis=1,
    )
    offset = q[:, 1:] - centre
    radius = np.linalg.norm(offset, axis=1)
    target = np.interp(x, *zip(*SLEEVE))
    # The two shoulder pieces bridge the arm to the ribs: they keep their width inward.
    if key != "Sleeve":
        target = np.where(x < 125, 40, target)
    # The layers beneath stay just inside the outer cloth.
    target = target - {"Sleeve": 0, "Scale": 0.6, "Gusset": 4}[key]
    near = np.array([np.median(radius[np.abs(x - v) < 9]) for v in x])
    fold = np.clip(radius / np.maximum(1, near), 0.94, 1.05)
    q[:, 1:] = centre + offset * (target * fold / np.maximum(1, radius))[:, None]


def body(folder, lite=False):
    budget = dict(Trunk=6220, Scale=300, Cape=1540, Sleeve=1030, Boot=880, Flap=2970)
    if lite:
        budget.update(
            Trunk=1580,
            Scale=140,
            Welt=116,
            Gusset=54,
            Yoke=56,
            Cape=676,
            Sleeve=350,
            Boot=220,
            Flap=1450,
            Palm=60,
            Shin=144,
            Thigh=140,
        )
    mat = material("Tar", (1, 1, 1), folder / "coat.jpg")
    parts, xyz, faces, uv = {}, [], [], []
    for key, (p, f, u) in source(folder):
        obj = object_mesh(key, p, f, mat, u)
        reduce(obj, budget.get(key, 32 if lite else len(f)))
        mesh = obj.data
        q = np.array([v.co[:] for v in mesh.vertices]) * 1000
        g = np.array([t.vertices[:] for t in mesh.polygons])
        v = np.array([d.uv[:] for d in mesh.uv_layers.active.data]).reshape(-1, 3, 2)
        bpy.data.objects.remove(obj, do_unlink=True)
        if key in ("Gusset", "Scale", "Sleeve"):
            sleeve_taper(q, key)
        if key == "Flap":
            # Tailor both reductions to the same knee and shin clearance.
            # Leave the belt and the torn points at the boot intact.
            x, y, h = q.T
            if lite:
                # Restore six millimetres of the seam allowance lost on reduction.
                seam = np.minimum.reduce(
                    [(50 - abs(x)) / 25, (529 - h) / 30, (h - 390) / 50, (y - 36) / 22]
                )
                x -= np.copysign(6 * seam.clip(0, 1), x)
            edge = np.interp(
                h, [90, 170, 231, 275, 330, 450, 535], [64, 46, 43, 46, 48, 52, 109]
            )
            y += 0.86 * np.maximum(-y - edge, 0)
            if lite:
                # Round the leading knee back into the panel after decimation.
                y += (
                    0.5
                    * np.clip((-y - 20) / 16, 0, 1)
                    * np.clip(1 - abs(h - 300) / 65, 0, 1)
                )
            y += (
                9 * np.clip((-y - 40) / 22, 0, 1) * np.clip(1 - abs(h - 475) / 65, 0, 1)
            )
        if key == "Boot":
            if lite:
                # A collapsed heel can protrude past its support plane when the
                # foot rolls back. Keep the heel and sole on the full surface.
                ref = object_mesh("Support", p, f, mat, u)
                reduce(ref, 880)
                support = np.array([a.co[:] for a in ref.data.vertices]) * 1000
                bpy.data.objects.remove(ref, do_unlink=True)
                for i, point in enumerate(q):
                    if point[1] > 45 or point[2] < 4:
                        q[i] = support[np.linalg.norm(support - point, axis=1).argmin()]
            # Tuck loose toe scraps inside the solid welt.
            toes = (q[:, 1] < -48) & (q[:, 2] < 28)
            q[toes, 1] = np.maximum(q[toes, 1], -67)
            q[toes, 0] = np.clip(q[toes, 0], 73, 103)
            q[:, 2] -= q[:, 2].min()
            q[q[:, 2] < 3, 2] = 3
        if key == "Flap":
            # Close small interior cuts left by removing the welded legs.
            # The long outside boundary is the split and torn hem.
            import bmesh

            patch = bmesh.new()
            for pt in q:
                patch.verts.new(pt)
            patch.verts.ensure_lookup_table()
            for face in g:
                patch.faces.new([patch.verts[j] for j in face])
            patch.verts.index_update()
            holes = bmesh.ops.holes_fill(
                patch, edges=[e for e in patch.edges if e.is_boundary], sides=12
            )
            bmesh.ops.triangulate(patch, faces=holes["faces"])
            # A concave cut may already have a triangle across a corner.
            seen = set(map(tuple, np.sort(g, axis=1)))
            added = []
            for face in patch.faces:
                ids = [pt.index for pt in face.verts]
                key_ids = tuple(sorted(ids))
                if key_ids not in seen:
                    seen.add(key_ids)
                    added.append(ids)
            if added:
                g = np.vstack([g, added])
                v = np.concatenate(
                    [v, np.tile([[[0.09, 0.027]] * 3], (len(added), 1, 1))]
                )
            patch.free()
        for sign in [1] if key in ("Trunk", "Cape", "Yoke") else [1, -1]:
            side = (
                ""
                if key in ("Trunk", "Cape", "Yoke")
                else ("L_" if sign == 1 else "R_")
            )
            start = len(xyz)
            xyz.extend(q * [sign, 1, 1])
            faces.extend(start + g[:, ::sign])
            uv.extend(v[:, ::sign])
            parts[side + key] = list(range(start, len(xyz)))
    obj = object_mesh("Sexton", xyz, faces, mat, uv)
    # The dye is in the atlas. A wash by vertex would cut it into wedges, so the
    # colour layer stays white and only the file's shape keeps it.
    layer = obj.data.color_attributes.new(
        name="Silt", type="BYTE_COLOR", domain="POINT"
    )
    layer.data.foreach_set("color", np.ones(len(xyz) * 4, "f"))
    node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    node.layer_name = "Silt"
    mix = mat.node_tree.nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1
    links = mat.node_tree.links
    links.new(node.outputs["Color"], mix.inputs[2])
    links.new(mat.node_tree.nodes.get("Image Texture").outputs["Color"], mix.inputs[1])
    links.new(
        mix.outputs[0], mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"]
    )
    for name, ids in parts.items():
        obj.vertex_groups.new(name="cut_" + name).add(ids, 1, "REPLACE")
    print(
        "MESH",
        len(xyz),
        len(faces),
        mat.node_tree.nodes.get("Image Texture").image.size[:],
    )
    return obj


def drive_clock(path):
    # NLA bakes one whole frame per IK sample. Restore authored times on
    # export, guarding against an accessor shared by different clocks.
    from sabran_motion import sample_times

    data = bytearray(path.read_bytes())
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20 : 20 + size])
    clocks = {}
    for clip in doc["animations"]:
        if clip["name"] == "Stress":
            continue
        times = np.float32(sample_times(clip["name"])) / 24
        for sampler in clip["samplers"]:
            clock = clocks.setdefault(sampler["input"], times)
            assert np.array_equal(clock, times)
    for i, times in clocks.items():
        acc = doc["accessors"][i]
        assert (
            acc["count"] == len(times)
            and acc["componentType"] == 5126
            and acc["type"] == "SCALAR"
        )
        view = doc["bufferViews"][acc["bufferView"]]
        start = 28 + size + view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        data[start : start + times.nbytes] = times.tobytes()
        acc["max"] = [float(times[-1])]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    data[20 : 20 + size] = text
    struct.pack_into("<II", data, 8, len(data), len(text))
    path.write_bytes(data)


def write(folder, name, anim=False, lite=False):
    path = folder / (name + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_animations=anim,
        export_animation_mode="NLA_TRACKS",
        export_def_bones=False,
        export_materials="NONE" if lite else "EXPORT",
        export_vertex_color="ACTIVE",
        export_force_sampling=True,
        export_optimize_animation_size=False,
        export_morph=False,
        export_tangents=False,
        export_extras=False,
    )
    if anim:
        drive_clock(path)
    dense = folder / "dense"
    dense.mkdir(exist_ok=True)
    before = dense / path.name
    path.replace(before)
    pack_body.finish(path, before)

    def weight(file):
        blob = file.read_bytes()
        n = struct.unpack_from("<I", blob, 12)[0]
        doc = json.loads(blob[20 : 20 + n])
        return dict(
            bytes=len(blob),
            gzip=len(gzip.compress(blob, mtime=0)),
            json=n,
            tracks=sum(len(a["channels"]) for a in doc.get("animations", [])),
            triangles=sum(
                doc["accessors"][p["indices"]]["count"] // 3
                for m in doc["meshes"]
                for p in m["primitives"]
            ),
            pictures=[
                doc["bufferViews"][im["bufferView"]]["byteLength"]
                for im in doc.get("images", [])
            ],
        )

    stats = dict(dense=weight(before), packed=weight(path))
    (folder / (name + ".json")).write_text(json.dumps(stats, indent=2) + "\n")
    print("EXPORT", name, stats)


def save(folder, name):
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(
        filepath=str(folder / (name + ".blend")), relative_remap=False
    )


def main(folder, stage):
    blank()
    if stage == "mesh":
        body(folder / "art_src/sabran")
        save(folder, "bare")
        write(folder, "bare")
        return
    from sabran_rig import skeleton, check_rig

    if stage == "rig":
        bpy.ops.wm.open_mainfile(filepath=str(folder / "bare.blend"))
        rig = skeleton()
        check_rig(rig)
        save(folder, "rest")
        blank()
        bpy.ops.wm.open_mainfile(filepath=str(folder / "rest.blend"))
        check_rig(bpy.data.objects["SabranRig"])
        return
    from sabran_rig import skin
    from sabran_pose import bake, extremes

    if stage == "skin":
        bpy.ops.wm.open_mainfile(filepath=str(folder / "rest.blend"))
        rig = bpy.data.objects["SabranRig"]
        skin(rig, bpy.data.objects["Sexton"])
        save(folder, "skin")
        bake(rig, {"Stress": extremes()})
        write(folder, "stress", True)
        from check_sabran import check

        check(folder / "stress.glb")
        return
    if stage in ("motion", "rod", "cloth"):
        from sabran_motion import clips

        bpy.ops.wm.open_mainfile(filepath=str(folder / "skin.blend"))
        rig = bpy.data.objects["SabranRig"]
        if stage != "motion":
            from sabran_rod import attach

            attach(rig, folder / "art_src/sabran")
        from sabran_skirt import dress

        bake(rig, dress(clips(stage == "cloth"), bpy.data.objects["Sexton"]))
        save(folder, stage)
        write(folder, stage, True)
        from check_sabran import check

        check(folder / (stage + ".glb"), stage == "cloth")
        return
    if stage == "export":
        bpy.ops.wm.open_mainfile(filepath=str(folder / "cloth.blend"))
        write(folder, "sabran", True)
        blank()
        rig = skeleton()
        skin(rig, body(folder / "art_src/sabran", True))
        write(folder, "sabran_lite", lite=True)
        from check_sabran import check

        check(folder / "sabran.glb", True, folder / "sabran_lite.glb")
        check(folder / "sabran.glb", True)
        return
    raise ValueError(stage)


if __name__ == "__main__":
    main(Path(sys.argv[-2]).resolve(), sys.argv[-1])
