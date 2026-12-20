"""Measure both shipped meshes with the full file's animation and skeleton."""

from pathlib import Path

from korrath_rig import Rig, X, cross, np, unit, v


def outline(points):
    """Convex area of an unordered plane cut."""

    def half(seq):
        chain = []
        for x, y in seq:
            while len(chain) > 1:
                a, b = chain[-2]
                c, d = chain[-1]
                if (c - a) * (y - b) > (d - b) * (x - a):
                    break
                chain.pop()
            chain.append((x, y))
        return chain[:-1]

    ordered = sorted(points.tolist())
    hull = half(ordered) + half(reversed(ordered))
    if len(hull) < 3:
        raise ValueError("empty limb section")
    area = 0
    for i, (x, y) in enumerate(hull):
        a, b = hull[i - 1]
        area += a * y - b * x
    return abs(area) / 2


def sections(body, seams=False):
    tri = body.read(5).reshape(-1, 3)
    for i in (2, 3, 6, 7, 9, 10, 17, 18):
        # A long face across the kneecap can fold back into a shin
        # section. Test the plate alone and again with the joint seam.
        weights = (body.w * (body.j == body.ids.index(i))).sum(1)[tri]
        own = weights.mean(1) >= 0.5 if seams else (weights >= 0.5).all(1)
        if i in (10, 18):
            # Omit the overlapping ribs inside the pauldrons.
            own &= (abs(body.xyz[tri, 0]) > 0.68).all(axis=1)
        a, b = tri[own][:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2).T
        yield i, a, b


def measure(cuts, co, p):
    values = {}
    for i, a, b in cuts:
        start = p[i][0]
        axis = p[i - 1][0] - start
        u = unit(cross(axis, X))
        plane = v([u, cross(unit(axis), u)]).T
        depth = (co - start) @ axis / (axis @ axis)
        for t in (0.25, 0.5, 0.75):
            hit = (depth[a] < t) != (depth[b] < t)
            j, k = a[hit], b[hit]
            points = co[j] + ((t - depth[j]) / (depth[k] - depth[j]))[:, None] * (co[k] - co[j])
            values[i, t] = outline(points @ plane)
    return values


def check(folder):
    full = Rig(folder / "korrath.glb")
    for body in [full, Rig(folder / "korrath_lite.glb")]:
        assert body.ids == full.ids and np.allclose(body.w.sum(1), 1)
        cuts = list(sections(body))
        seams = list(sections(body, True))
        rest = measure(cuts, body.xyz, full.bind)
        broad = measure(seams, body.xyz, full.bind)
        for clip in full.g["animations"]:
            name = clip["name"]
            frames = full.read(clip["samplers"][0]["input"])
            low, high, minimum = 1.0, 1.0, 10.0
            for f in range(len(frames)):
                pose = full.pose(name, f)
                co = body.deform(pose)
                floor = co[:, 1].min()
                minimum = min(minimum, floor)
                if floor < -0.001 or (name != "Cast_R" and floor > 0.02):
                    raise ValueError((name, f, "floor", floor))
                for k, area in measure(seams, co, pose).items():
                    if area < 0.90 * broad[k]:
                        raise ValueError((name, f, k, "seam collapse"))
                m = measure(cuts, co, pose)
                for k, area in m.items():
                    ratio = area / rest[k]
                    if not 0.90 <= ratio <= 1.10:
                        raise ValueError((name, f, body.names[k[0]], k[1], ratio))
                    low, high = min(low, ratio), max(high, ratio)
            print(
                len(body.xyz), name, len(frames), f"floor {minimum:.4f} sections {low:.3f} to {high:.3f}"
            )


if __name__ == "__main__":
    check(Path("public/models/champions"))
