"""Model and triangulate the two moving pieces of a Wanderseed cache."""

import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
from build_planet import Mesh, ROOT
from stonework import BRASS, GOLD, INK, IVORY, TRIM, row, skin, square


def chest():
    m = Mesh("Chest")
    square(
        m,
        [
            (0, 0.51, 0.34, 0.065, TRIM),
            (0.148, 0.554, 0.368, 0.065, BRASS),
            (0.527, 0.561, 0.374, 0.065, GOLD),
            (0.6, 0.536, 0.352, 0.057, INK),
        ],
    )
    for side in (-1, 1):
        m.box(
            side * 0.39 - 0.059, side * 0.39 + 0.059, -0.379, 0.379, 0.089, 0.548, TRIM
        )
    return m.finish(closed=True)


def stud(m, point, normal, width, height, finish):
    along = normal.cross(Vector((1, 0, 0)))
    rows = []
    for lift, scale in [(-0.014, 1.0), (0.034, 0.65)]:
        rows.append(
            row(
                m,
                [
                    point
                    + normal * lift
                    + Vector((x * width * scale, 0, 0))
                    + along * (y * height * scale)
                    for x, y in [(0, 1), (-1, 0), (0, -1), (1, 0)]
                ],
            )
        )
    skin(m, rows, lambda i, j: TRIM, (INK, finish))


def lid():
    m = Mesh("Lid")
    # Bands and wood share one bent surface. Each end has an inset panel.
    rim = [
        (-0.4, 0.6),
        (-0.4, 0.69),
        (-0.324, 0.821),
        (-0.171, 0.909),
        (0.171, 0.909),
        (0.324, 0.821),
        (0.4, 0.69),
        (0.4, 0.6),
    ]
    bands = [
        (-0.593, 0.932, GOLD),
        (-0.465, 1, TRIM),
        (-0.333, 1.036, BRASS),
        (0.333, 1.036, TRIM),
        (0.465, 1, GOLD),
        (0.593, 0.932, GOLD),
    ]
    rows = [
        row(m, [(x, y * k, 0.6 + (z - 0.6) * k) for y, z in rim]) for x, k, _ in bands
    ]

    def finish(i, j):
        if j == 7:
            return INK
        if bands[i][2] == BRASS and j in (0, 6):
            return GOLD
        return bands[i][2]

    skin(m, rows, finish, (INK, INK))
    stud(m, Vector((0, 0, 0.92)), Vector((0, 0, 1)), 0.27, 0.172, IVORY)
    stud(m, Vector((0, -0.415, 0.617)), Vector((0, -1, 0)), 0.154, 0.18, INK)
    return m.finish(closed=True)


def encode(mesh):
    # Millimetre coordinates and flat triangle indices, grouped by material.
    # Three expands these once per model. The tint depends on the drop type.
    mesh.calc_loop_triangles()
    faces = {}
    for t in mesh.loop_triangles:
        assert t.area > 1e-8
        faces.setdefault(mesh.materials[t.material_index].name, []).extend(t.vertices)
    points = [round(v * 1000) for p in mesh.vertices for v in (p.co.x, p.co.z, -p.co.y)]
    return dict(points=points, faces=faces)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = {}
    for mesh in (chest(), lid()):
        obj = bpy.data.objects.new(mesh.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        parts[mesh.name] = encode(mesh)
    target = Path(ROOT) / "src/render/planet_cache.json"
    target.write_text(json.dumps(parts, separators=(",", ":")) + "\n")
    print("Cache parts", target.stat().st_size, "bytes")
    if "--save-scene" in sys.argv:
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(
            filepath=str(Path(ROOT) / "art_src/planet/Cache.blend"), compress=True
        )


if __name__ == "__main__":
    main()
