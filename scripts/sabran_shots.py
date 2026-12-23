"""The two shots, pointing down -Y, at the sim's radii. Blender -- <output dir>."""

from pathlib import Path
from math import cos, sin, tau
import sys
import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
from build_sabran_body import blank, material
from pack_body import finish


def shell(name, colour, fragments):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    for origin, scale in fragments:
        base = Vector(origin)
        result = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
        for vert in result["verts"]:
            x, y, z = vert.co
            if name.startswith("Glass"):
                y, z = -z, y
            vert.co = base + Vector((scale[0] * x, scale[1] * y, scale[2] * z))
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material(name, colour))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.shape_key_add(name="Release")
    key = obj.shape_key_add(name="Flight")
    for v, p in zip(mesh.vertices, key.data):
        # The opened shape lives in the morph. Keep the seed at the glass.
        if name.startswith("Earth"):
            p.co *= 1.08
            v.co *= 0.78
        else:
            p.co.y *= 1.1
            v.co *= 0.25
    # Assign the two poses explicitly. Blender exports the basis shape.
    basis = mesh.shape_keys.key_blocks[0]
    for v, b in zip(mesh.vertices, basis.data):
        b.co = v.co
    return obj


def shots(folder):
    blank()
    dirt = [((0, 0, 0), (0.256, 0.284, 0.215))]
    for i in range(7):
        a = tau * i / 7
        dirt.append(((0.224 * cos(a), 0.089 * sin(3 * a), 0.215 * sin(a)), (0.058, 0.096, 0.072)))
    shell("EarthClod", (0.19, 0.084, 0.035), dirt)
    shell("EarthSeam", (0.07, 0.55, 1), [((0.025, 0, 0), (0.128, 0.218, 0.245))])
    shell("GlassCore", (0.72, 0.97, 1), [((0, -0.25, 0), (0.18, 0.25, 0.18))])
    shell(
        "GlassRays",
        (0.045, 0.46, 1),
        [
            ((0.29 * cos(a), -0.244, 0.29 * sin(a)), (0.143, 0.244, 0.146))
            for a in [0, tau / 3, 2 * tau / 3]
        ],
    )
    out = folder / "sabran_shots.glb"
    dense = folder / "dense" / out.name
    dense.parent.mkdir(exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(dense),
        export_format="GLB",
        export_animations=False,
        export_morph=True,
        export_morph_normal=False,
    )
    finish(out, dense)
    print("SHOTS", dense.stat().st_size, out.stat().st_size)


if __name__ == "__main__":
    shots(Path(sys.argv[-1]).resolve())
