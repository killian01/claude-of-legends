"""Generate independent gloves and legs where the source has welded cloth.
Coordinates are in thousandths of the source height, facing -Y.
"""

from math import cos, sin, tau
import numpy as np


def tube(rows, n=10, axis=2):
    # Row = centre and two cross radii. Use the leather strip below the atlas.
    points, faces, uv = [], [], []
    for i, (x, y, z, a, b) in enumerate(rows):
        for j in range(n):
            angle = tau * j / n
            u, v = a * cos(angle), b * sin(angle)
            points.append((x + u, y + v, z) if axis == 2 else (x, y + u, z + v))
            if i:
                k, l = i * n + j, i * n + (j + 1) % n
                faces.extend(((k - n, l - n, l), (k - n, l, k)))
                left, right = 0.01 + j * 0.18 / n, 0.01 + (j + 1) * 0.18 / n
                lo, hi = (
                    0.004 + 0.05 * (i - 1) / (len(rows) - 1),
                    0.004 + 0.05 * i / (len(rows) - 1),
                )
                uv.extend(
                    (((left, lo), (right, lo), (right, hi)), ((left, lo), (right, hi), (left, hi)))
                )
    return np.array(points, float), np.array(faces), np.array(uv)


# Palm is open in bind. The inner grip is 40 forward and 20 below the wrist.
WRIST = np.array([354.0, 5.0, 769.0])
ELBOW = np.array([222.0, 21.0, 777.0])
SHOULDER = np.array([111.0, 11.0, 784.0])
HIP = np.array([53.0, 6.0, 514.0])
KNEE = np.array([74.0, 0.0, 289.0])
ANKLE = np.array([88.0, 31.0, 59.0])
DIGITS = [(39.0, y, -2.0) for y in (-17.0, -6.0, 5.0, 16.0)] + [(15.0, -16.0, -3.0)]


def replacements():
    # The cut under the overlapping shoulder scales opens on a cross-body reach.
    # A short gusset turns with the clavicle. It ends inside the sleeve.
    yield (
        "Gusset",
        tube(
            [
                (x, 11, 781, a, b)
                for x, a, b in [
                    (64, 46, 53),
                    (95, 54, 57),
                    (113, 51, 55),
                    (126, 47, 51),
                    (137, 38, 44),
                    (145, 29, 31),
                    (149, 2, 2),
                ]
            ],
            12,
            0,
        ),
    )
    yield (
        "Palm",
        tube(
            [
                (*p, w, h)
                for p, w, h in [
                    (WRIST + [-10, 0, 1], 19, 17),
                    (WRIST, 18, 14),
                    (WRIST + [16, 0, 0], 24, 14),
                    (WRIST + [32, 0, -1], 24, 12),
                    (WRIST + [42, 0, -3], 21, 9),
                    (WRIST + [44, 0, -3], 17, 1),
                ]
            ],
            10,
            0,
        ),
    )
    for i, base in enumerate(DIGITS):
        thumb = i == 4
        length = [43, 46, 43, 38, 38][i]
        yield (
            f"Digit{i}",
            tube(
                [
                    (*(WRIST + base + [t * length, -t * 20 if thumb else 0, -t * 6]), r, r * 1.14)
                    for t, r in [
                        (-0.12, 5.6),
                        (0, 6),
                        (0.32, 5.4),
                        (0.38, 5.9),
                        (0.68, 5),
                        (0.91, 4),
                        (1, 0.6),
                    ]
                ],
                6,
                0,
            ),
        )
    for name, start, end, rows in (
        (
            "Shin",
            ANKLE,
            KNEE,
            [
                (0.35, 24),
                (0.48, 30),
                (0.55, 29),
                (0.68, 32),
                (0.78, 32),
                (0.86, 29),
                (0.95, 30),
                (1, 30),
                (1.05, 26),
                (1.11, 14),
                (1.13, 1),
            ],
        ),
        (
            "Thigh",
            KNEE,
            HIP,
            [
                (-0.13, 1),
                (-0.11, 16),
                (-0.07, 27),
                (0, 32),
                (0.08, 33),
                (0.18, 36),
                (0.44, 39),
                (0.56, 40),
                (0.76, 43),
                (0.91, 44),
                (1.1, 43),
                (1.23, 26),
            ],
        ),
    ):
        yield name, tube([(*(start + (end - start) * t), r * 0.89, r * 0.90) for t, r in rows], 12)


def source(folder):
    raw = np.load(folder / "surface.npz")
    vertices, faces, uv = (raw[key] for key in ("xyz", "faces", "uv"))
    x, y, z = vertices[faces].mean(1).T
    w = abs(x)
    sleeve = (w > 112) & ((z > 713) | (w > 145)) & (y < 62) & (z > 620)
    back = (z < 735) & (z > 365) & (y > np.interp(z, [365, 450, 535, 735], [91, 73, 61, 55]))
    boot = (z < 176) & (w > 49) & (w < 121) & ((z < 100) | (np.hypot(w - 86, y - 30) < 41))
    coat = (z < 556) & ~back & ~boot
    # Strip the inner leg from the shell. Preserve the hanging points at the hem.
    mid = np.interp(z, [175, 289, 514], [82, 74, 53])
    depth = np.interp(z, [175, 289, 514], [17, 0, 6])
    radial = np.hypot(w - mid, y - depth)
    outer = (radial > np.interp(z, [175, 280, 390, 490, 556], [44, 49, 54, 55, 0])) | (z > 474)
    # Discard the back of the boot rim from the hanging panels.
    outer &= ~((z < 224) & (np.hypot(w - 86, y - 28) < 43))
    uv[:, :, 1] = 0.0625 + 0.9375 * uv[:, :, 1]

    def part(mask):
        idx, inverse = np.unique(faces[mask], return_inverse=True)
        return vertices[idx], inverse.reshape(-1, 3), uv[mask]

    yield "Trunk", part(~sleeve & ~back & (z >= 556))
    yield "Cape", part(back)
    for name, mask in [
        ("Sleeve", sleeve & (x < 354)),
        ("Boot", boot),
        ("Flap", coat & outer & (z > 80)),
    ]:
        yield name, part(mask & (x > 0))
    yield from replacements()


if __name__ == "__main__":
    import sys
    from pathlib import Path
    from PIL import Image, ImageEnhance

    folder = Path(sys.argv[-1])
    parts = dict(source(folder))
    for key, (p, f, uv) in parts.items():
        assert len(f) and np.isfinite(p).all()
        print(key, len(f), np.round(p.min(0)), np.round(p.max(0)))
    # Subdued leather grain and binding stripes for the replacement gloves and leggings.
    base = Image.open(folder / "tar.jpg").convert("RGB")
    atlas = Image.new("RGB", (1024, 1024))
    atlas.paste(
        ImageEnhance.Brightness(base.resize((1024, 960), Image.Resampling.LANCZOS)).enhance(1.23)
    )
    grain = np.random.default_rng(16).normal(0, 7, (64, 1024))
    grain += 9 * np.sin(np.arange(64)[:, None] * 0.61)
    grain[[9, 10, 26, 27, 45, 46]] += 20
    atlas.paste(
        Image.fromarray((grain[:, :, None] + [57, 49, 46]).clip(0, 255).astype("uint8")), (0, 960)
    )
    atlas.save(folder / "coat.jpg", quality=93, subsampling=0)
