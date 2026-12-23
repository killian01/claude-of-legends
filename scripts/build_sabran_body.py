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
    b.inputs["Roughness"].default_value = 0.83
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
    mod.ratio = min(1, target / len(obj.data.polygons))
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


def body(folder, lite=False):
    budget = dict(Trunk=7800, Cape=1600, Sleeve=1570, Boot=880, Flap=2970)
    if lite:
        budget.update(
            Trunk=1860, Cape=700, Sleeve=490, Boot=268, Flap=1400, Palm=60, Shin=144, Thigh=140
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
            q[:, 2] -= q[:, 2].min()
            q[q[:, 2] < 2, 2] = 0.08
        for sign in [1] if key in ("Trunk", "Cape") else [1, -1]:
            side = "" if key in ("Trunk", "Cape") else ("L_" if sign == 1 else "R_")
            start = len(xyz)
            xyz.extend(q * [sign, 1, 1])
            faces.extend(start + g[:, ::sign])
            uv.extend(v[:, ::sign])
            parts[side + key] = list(range(start, len(xyz)))
    obj = object_mesh("Sexton", xyz, faces, mat, uv)
    for name, ids in parts.items():
        obj.vertex_groups.new(name="cut_" + name).add(ids, 1, "REPLACE")
    print("MESH", len(xyz), len(faces), mat.node_tree.nodes.get("Image Texture").image.size[:])
    return obj


def write(folder, name, anim=False, lite=False):
    path = folder / (name + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_animations=anim,
        export_animation_mode="NLA_TRACKS",
        export_def_bones=False,
        export_materials="NONE" if lite else "EXPORT",
        export_force_sampling=True,
        export_optimize_animation_size=False,
        export_morph=False,
        export_tangents=False,
        export_extras=False,
    )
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
                doc["bufferViews"][im["bufferView"]]["byteLength"] for im in doc.get("images", [])
            ],
        )

    stats = dict(dense=weight(before), packed=weight(path))
    (folder / (name + ".json")).write_text(json.dumps(stats, indent=2) + "\n")
    print("EXPORT", name, stats)


def save(folder, name):
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(folder / (name + ".blend")), relative_remap=False)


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

            attach(rig)
        bake(rig, clips(stage == "cloth"))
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
