"""Section and ground checks on both meshes using the full file's poses."""

from pathlib import Path
import sys
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_korrath import measure
from build_vesk_body import Longshot


def sections(body):
    tri = body.read(5).reshape(-1, 3)
    for i in (2, 3, 6, 7, 9, 10, 13, 14):
        weights = (body.w * (body.j == body.ids.index(i))).sum(1)[tri]
        own = weights.mean(1) >= 0.5
        x, y, z = body.xyz.T
        if i in (3, 7):
            # Split the hip satchel and hanging centre panel off the trouser cut.
            own &= ((abs(x) > 0.085) & (abs(x) < 0.35) & (z > -0.205))[tri].all(1)
        if i in (10, 14):
            own &= (abs(x[tri]) > 0.235).all(1)
        a, b = tri[own][:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2).T
        yield i, a, b


def regions(body):
    tri = body.read(5).reshape(-1, 3)
    owner = np.array(body.ids)[body.j[np.arange(len(body.j)), body.w.argmax(1)]]
    groups = {
        "left": [8, 9],
        "right": [12, 13],
        "trunk": [20, 21, 22, 23],
        "legs": [2, 3, 6, 7],
        "head": [18],
    }
    return {n: tri[np.isin(owner[tri], ids).all(1)].tolist() for n, ids in groups.items()}


def check_intersections(parts, co, name, frame):
    from mathutils.bvhtree import BVHTree

    coords = co.tolist()
    trees = {n: BVHTree.FromPolygons(coords, tri, all_triangles=True) for n, tri in parts.items()}
    for arm in ("left", "right"):
        for other in ("trunk", "legs", "head", "left"):
            if arm != other and trees[arm].overlap(trees[other]):
                raise ValueError((name, frame, arm, other))


def check(folder):
    full = Longshot(folder / "vesk.glb")
    for body in [full, Longshot(folder / "vesk_lite.glb")]:
        assert full.ids == body.ids and np.allclose(body.w.sum(1), 1)
        parts = regions(body)
        cuts = list(sections(body))
        rest = measure(cuts, body.xyz, full.bind)
        for clip in full.g["animations"]:
            name = clip["name"]
            frames = full.read(clip["samplers"][0]["input"])
            worst = {}
            floor = []
            for f in range(len(frames)):
                p = full.pose(name, f)
                co = body.deform(p)
                check_intersections(parts, co, name, f)
                floor.append(co[:, 1].min())
                for k, area in measure(cuts, co, p).items():
                    worst[k] = min(worst.get(k, (10,)), (area / rest[k], f))
            area, key, frame = min((ratio, k, f) for k, (ratio, f) in worst.items())
            print(
                f"{len(body.xyz)} {name} floor {min(floor):.4f} to {max(floor):.4f}, "
                f"least section {body.names[key[0]]} {key[1]} {area:.4f} at {frame}"
            )
            if area < 0.9 or min(floor) < 0 or (name != "Cast_E" and max(floor) > 0.01):
                raise ValueError((name, key, area, min(floor), max(floor)))
            if name in ("Idle", "Aim", "Stride", "Carry") and not np.allclose(
                co, body.deform(full.pose(name, 0)), atol=0.00001
            ):
                raise ValueError((name, "open loop"))


if __name__ == "__main__":
    check(Path(sys.argv[-1] if "--" in sys.argv else "public/models/champions"))
