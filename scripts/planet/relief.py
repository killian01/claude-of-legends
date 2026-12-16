"""Fit the rendered ground to the walkable centres along steep rims."""

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def direction(p):
    xyz = np.array([p["x"], p["y"], p["z"]])
    return xyz / np.linalg.norm(xyz)


def weld(bm, cells):
    """Match directions on the cube, irrespective of disagreement in height."""
    rim = {}
    for v in bm.verts:
        if not v.is_boundary:
            continue
        scale = cells / max(abs(a) for a in v.co)
        key = tuple(round(a * scale) for a in v.co)
        rim.setdefault(key, []).append(v)
    welds = {}
    for group in rim.values():
        assert len(group) in (2, 3), ("unmatched edge vertex", group[0].co)
        group[0].co = sum((v.co for v in group), Vector((0.0, 0.0, 0.0))) / len(group)
        for v in group[1:]:
            welds[v] = group[0]
    bmesh.ops.weld_verts(bm, targetmap=welds)
    assert all(e.is_manifold for e in bm.edges)


def samples(scene, nav, frames):
    f, j, i = np.nonzero(nav != -32768)
    axes = np.array(frames, dtype=float)[f]
    u, v = ((k + 0.5) * 2 / nav.shape[1] - 1 for k in (i, j))
    xyz = axes[:, 0] + u[:, None] * axes[:, 1] + v[:, None] * axes[:, 2]
    xyz /= np.linalg.norm(xyz, axis=1)[:, None]

    # Reproduce raster.mjs' exact deck bounds. Only the near hemisphere
    # qualifies. A circle round the span would also hide the bank samples.
    deck = np.zeros(len(f), dtype=bool)
    for bridge in scene["bridges"]:
        a, b = map(direction, (bridge["a"], bridge["b"]))
        along = b - a
        along /= np.linalg.norm(along)
        across = np.cross(a, b)
        across /= np.linalg.norm(across)
        deck |= (
            (xyz @ a > 0)
            & (np.abs(xyz @ along) * scene["radius"] <= bridge["length"] * 0.5)
            & (np.abs(xyz @ across) * scene["radius"] <= bridge["width"] * 0.5)
        )
    valid = ~deck
    data = xyz[valid][:, [0, 2, 1]]
    data[:, 1] *= -1
    return data, nav[f[valid], j[valid], i[valid]] * 0.001


def measure(terrain, radius, points, levels, limit):
    tree = BVHTree.FromObject(terrain, bpy.context.evaluated_depsgraph_get())
    errors = np.empty(len(levels))
    outliers = set()
    for i, coords in enumerate(points.tolist()):
        up = Vector(coords)
        hit, _, face, _ = tree.ray_cast(up * (radius + 16), -up, 32)
        assert hit is not None, ("gap in terrain", up)
        error = abs(hit.length - radius - levels[i])
        if error > limit:
            outliers.add(face)
        errors[i] = error
    return outliers, errors.mean(), errors.max()


def fit(terrain, scene, nav, frames, log):
    """Add four samples inside the affected quads. Retain every outside
    edge and UV, so no T junctions open up against the original surface."""
    radius = scene["radius"]
    n = nav.shape[1]
    assert n == 2 * scene["terrain"]["meshCellsPerFace"]
    limit = 0.06
    points, levels = samples(scene, nav, frames)
    faces, mean, peak = measure(terrain, radius, points, levels, limit)
    log(
        f"Ground before fitting: {len(points)} cells, mean {mean:.4f} m, worst {peak:.4f} m"
    )
    if not faces:
        return
    mesh = terrain.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.faces.ensure_lookup_table()
    targets = [bm.faces[i] for i in sorted(faces)]
    layer = bm.loops.layers.uv["UVMap"]
    for face in targets:
        assert len(face.loops) == 4
        f = face.material_index
        axes = np.asarray(frames[f])
        outer = [loop.vert for loop in face.loops]
        uv = [loop[layer].uv.copy() for loop in face.loops]
        middle = sum(uv, Vector((0.0, 0.0))) * 0.25
        inner = []
        inner_uv = []
        for corner in uv:
            coord = (corner + middle) * 0.5
            i, j = (int(a * n) for a in coord)
            height = nav[f, j, i]
            if height == -32768:
                # The interior of a solid keeps the original bilinear slope.
                height = (
                    sum(
                        v.co.length
                        * (0.75 if p.x == corner.x else 0.25)
                        * (0.75 if p.y == corner.y else 0.25)
                        for v, p in zip(outer, uv)
                    )
                    - radius
                )
            else:
                height *= 0.001
            x, y, z = (
                axes[0] + (2 * coord.x - 1) * axes[1] + (2 * coord.y - 1) * axes[2]
            )
            inner.append(
                bm.verts.new(Vector((x, -z, y)).normalized() * (radius + height))
            )
            inner_uv.append(coord)
        smooth = face.smooth
        bm.faces.remove(face)

        def panel(verts, coords):
            part = bm.faces.new(verts)
            part.material_index = f
            part.smooth = smooth
            for loop, coord in zip(part.loops, coords):
                loop[layer].uv = coord

        panel(inner, inner_uv)
        for k in range(4):
            panel(
                [outer[k - 1], outer[k], inner[k], inner[k - 1]],
                [uv[k - 1], uv[k], inner_uv[k], inner_uv[k - 1]],
            )
    assert all(e.is_manifold for e in bm.edges), "Open edge at a terrain seam"
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    misses, mean, peak = measure(terrain, radius, points, levels, limit + 0.001)
    log(
        f"Ground after fitting: {len(faces)} quads refined, mean {mean:.4f} m, worst {peak:.4f} m"
    )
    assert not misses, (len(misses), peak)
