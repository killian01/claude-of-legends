"""Recover the painted surface from the supplied rig, in millimetres per source metre.
Run in Blender 4.2 with -- <art_src/sabran>. The retained source is never edited.
"""

import json
from pathlib import Path
import struct
import sys

import bmesh
import bpy
import numpy as np


def recover(folder):
    with open(folder / "sabran.glb", "rb") as f:
        f.seek(12)
        (length,) = struct.unpack("<I", f.read(4))
        f.read(4)
        doc = json.loads(f.read(length))
        f.read(8)
        blob = f.read()

    def view(i):
        v = doc["bufferViews"][i]
        return memoryview(blob)[v["byteOffset"] :][: v["byteLength"]]

    def read(i, dtype, n):
        a = doc["accessors"][i]
        return np.frombuffer(
            view(a["bufferView"]), dtype, count=a["count"] * (1 if dtype == "I" else n)
        ).reshape(-1, n)

    primitive = doc["meshes"][0]["primitives"][0]
    attr = primitive["attributes"]
    # +X forward, +Z anatomical right in the original.
    xyz = read(attr["POSITION"], "f", 3)[:, [2, 0, 1]] * [-1000, -1000, 1000]
    faces = read(primitive["indices"], "I", 3)
    uv = read(attr["TEXCOORD_0"], "f", 2)
    uv = np.column_stack((uv[:, 0], 1 - uv[:, 1]))
    image = doc["textures"][
        doc["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    ]
    (folder / "tar.jpg").write_bytes(view(doc["images"][image["source"]]["bufferView"]))

    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh = bpy.data.meshes.new("Source")
    mesh.vertices.add(len(xyz))
    mesh.vertices.foreach_set("co", xyz.astype("f").ravel())
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set("vertex_index", faces.astype("i").ravel())
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, 3, dtype="i"))
    mesh.update()
    mesh.uv_layers.new().data.foreach_set("uv", uv[faces].ravel())
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.002)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Source", mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("Recover outline", "DECIMATE")
    mod.ratio = 39000 / len(mesh.polygons)
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    mesh = obj.data
    xyz = np.array([v.co[:] for v in mesh.vertices])
    faces = np.array([p.vertices[:] for p in mesh.polygons])
    uv = np.array([d.uv[:] for d in mesh.uv_layers.active.data]).reshape(-1, 3, 2)
    np.savez(folder / "surface", xyz=xyz, faces=faces, uv=uv)
    print("Recovered", len(faces), "triangles")


if __name__ == "__main__":
    recover(Path(sys.argv[-1]))
