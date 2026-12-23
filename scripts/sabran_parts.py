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


def weather(folder):
    """Two half-width strips. Axial oak grain and salt-pitted forged iron."""
    from PIL import Image

    rng = np.random.default_rng(349)

    def field(w, h):
        return np.float32(
            Image.fromarray(rng.standard_normal((h, w)).astype("f")).resize(
                (256, 512), Image.Resampling.BICUBIC
            )
        )

    y, x = np.indices((512, 256))
    grain = x + 3 * field(9, 4) + 2 * np.sin(y * 0.025 + x * 0.05)
    grooves = np.maximum(0, np.cos(grain * 0.83) + field(112, 12) * 0.48)
    stain = field(24, 16)
    oak = 168 + 52 * field(73, 5) + 17 * stain + 21 * field(256, 512) - 94 * grooves
    oak = oak[:, :, None] * [1, 0.89, 0.76]
    scale = field(46, 102) + 0.45 * field(256, 512)
    iron = 156 + 41 * field(256, 512) + 32 * stain + 43 * field(96, 148)
    pits = np.clip((scale - 1.0) * 1.5, 0, 1)
    rust = np.clip((scale + stain * 0.65 - 0.23) * 1.2, 0, 1)
    iron = (
        iron[:, :, None] * [0.90, 0.96, 1]
        + rust[:, :, None] * [63, -54, -124]
        - pits[:, :, None] * 91
    )
    # Irregular fractured facets on the last quarter of the same sheet.
    glint = field(24, 38) + 0.43 * field(63, 142) + 0.22 * field(212, 400)
    fissure = np.clip(1 - abs(glint) * 4, 0, 1)
    quartz = (138 + 45 * glint + 124 * fissure)[:, :, None] * [0.91, 1, 1.3]
    quartz += np.clip(field(72, 134) - 1.4, 0, 1)[:, :, None] * 120
    tex = np.concatenate([oak, iron[:, :128], quartz[:, :128]], axis=1)
    Image.fromarray(tex.clip(10, 255).astype("uint8")).save(
        folder / "rod.jpg", quality=78, optimize=True
    )


if __name__ == "__main__":
    import sys
    from pathlib import Path
    from PIL import Image, ImageFilter, ImageDraw

    folder = Path(sys.argv[-1])
    parts = dict(source(folder))
    for key, (p, f, uv) in parts.items():
        assert len(f) and np.isfinite(p).all()
        print(key, len(f), np.round(p.min(0)), np.round(p.max(0)))
    # Subdued leather grain and binding stripes for the replacement gloves and leggings.
    base = Image.open(folder / "tar.jpg").convert("RGB")
    atlas = Image.new("RGB", (1024, 1024))
    # The source records bright ridges around its overlapping scales. Catch
    # sediment on the lit side of those ridges, leaving the recesses tarred.
    tex = base.resize((1024, 960), Image.Resampling.LANCZOS)
    lum = tex.convert("L")
    light = np.float32(lum)
    ridge = light - np.float32(lum.filter(ImageFilter.GaussianBlur(2.6)))
    flecks = np.random.default_rng(23).uniform(0.4, 1.35, light.shape)
    silt = np.clip((ridge - 2) / 23, 0, 1) * flecks
    # Use the UVs of the hood and the rolled upper sleeves to localize
    # the blue reflection. Vertex paint selects the arm nearest the glass.
    mask = Image.new("L", tex.size)
    pen = ImageDraw.Draw(mask)
    for name in ("Trunk", "Cape", "Sleeve"):
        pts, tris, uvs = parts[name]
        for (x, y, z), uv in zip(pts[tris].mean(1), uvs):
            if name == "Sleeve" or (z > 724 and (x < -10 or z > 965)):
                pen.polygon((uv * [1024, -1024] + [0, 1024]).flatten().tolist(), 255)
    rim = (
        np.float32(mask.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2))) / 255
    )
    wet = (np.clip((light - 26) / 70, 0, 1) + 0.26 * np.clip(ridge / 14, 0, 1)) * rim
    coat = np.float32(tex) * [1.09, 1.11, 1.17]
    coat += silt[:, :, None] * [127, 81, 22]
    coat += wet[:, :, None] * [0, 64, 123]
    atlas.paste(Image.fromarray(coat.clip(0, 255).astype("uint8")))
    grain = np.random.default_rng(16).normal(0, 7, (64, 1024))
    grain += 9 * np.sin(np.arange(64)[:, None] * 0.61)
    grain[[9, 10, 26, 27, 45, 46]] += 20
    atlas.paste(
        Image.fromarray((grain[:, :, None] + [57, 49, 46]).clip(0, 255).astype("uint8")), (0, 960)
    )
    atlas.save(folder / "coat.jpg", quality=93, subsampling=0)
    weather(folder)
