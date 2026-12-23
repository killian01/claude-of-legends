"""Read back the two snapshots of each silhouette. Blender writes vertices.
The host Python compares their projected triangle coverage, including the rod.
"""

from pathlib import Path
import math
import sys
import numpy as np


def snapshot(folder, name):
    import bpy

    sys.path.insert(0, str(Path(__file__).parent))
    from check_sabran import load, rest, coords

    rig, body = load(folder / (name + ".glb"))
    objects = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.visible_get()]
    for clip, frame in [("Idle", 0), ("Walk", 6)]:
        rest(rig)
        rig.animation_data.action = rig.animation_data.nla_tracks[clip].strips[0].action
        bpy.context.scene.frame_set(frame)
        points, faces, labels = [], [], []
        for o in objects:
            faces.extend(np.array([p.vertices[:] for p in o.data.polygons]) + len(points))
            labels.extend([o.name] * len(o.data.vertices))
            m = np.array(o.matrix_world)
            points.extend(coords(o) @ m[:3, :3].T + m[:3, 3])
        np.savez(folder / (name + clip), v=points, f=faces, labels=labels)


def project(v, yaw, bar):
    # The group's Z is mirrored under the match camera at (0,40,24).
    x, y, z = v.T * 4.6475307
    a = yaw * math.pi / 4
    u = x * math.cos(a) - y * math.sin(a)
    w = y * math.cos(a) + x * math.sin(a)
    d = math.hypot(40, 24)
    scale = 450 / math.tan(math.radians(25))
    depth = d - (z * 40 + w * 24) / d
    px = u / depth * scale
    py = (z * 24 - w * 40) / d / depth * scale
    top = bar * 24 / d / (d - bar * 40 / d) * scale
    return np.column_stack((px, py)), top


def compare(folder, name1, name2, bar):
    from PIL import Image, ImageDraw

    canvas = Image.new("RGB", (8 * 195, 4 * 200), "#dadada")
    for row, clip in enumerate(["Idle", "Walk"]):
        stats = []
        for i, name in enumerate((name1, name2)):
            data = np.load(folder / (name + clip + ".npz"))
            v, faces, labels = data["v"], data["f"], data["labels"]
            print(name, clip, "hood", v[labels == "Sexton", 2].max() * 4.64753)
            metrics = []
            for yaw in range(8):
                p, y = project(v, yaw, bar)
                gap = y - p[:, 1].max()
                mask = Image.new("1", (600, 600))
                draw = ImageDraw.Draw(mask)
                for tri in ((p * [6, -6] + [300, 505])[faces]).astype(int).reshape(-1, 6).tolist():
                    draw.polygon(tri, fill=1)
                canvas.paste(
                    "#35404b",
                    (195 * yaw, 200 * (row * 2 + i), 195 * yaw + 195, 200 * (row * 2 + i) + 200),
                    mask.resize((195, 200)),
                )
                metrics.append([np.count_nonzero(mask), np.ptp(p[:, 0])])
                if i:
                    print(yaw, labels[p[:, 1].argmax()], round(gap, 2), end=" / ")
            stats.append(np.array(metrics))
        print("max area and width change", np.max(abs(stats[1] / stats[0] - 1), axis=0))
        assert np.max(abs(stats[1] / stats[0] - 1)) <= 0.05
    canvas.save(folder / "outlines.png")


if __name__ == "__main__":
    if "--" in sys.argv:
        snapshot(Path(sys.argv[-2]), sys.argv[-1])
    else:
        compare(Path(sys.argv[1]), sys.argv[2], sys.argv[3], float(sys.argv[4]))
