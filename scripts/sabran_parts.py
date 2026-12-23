"""Generate independent gloves and legs where the source has welded cloth.
Coordinates are in thousandths of the source height, facing -Y.
"""

from math import cos, sin, tau
import numpy as np


def tube(rows, n=10, axis=2, closed=False):
    # Row = centre and two cross radii. Use the leather strip below the atlas.
    points, faces, uv = [], [], []
    for i, (x, y, z, a, b) in enumerate(rows):
        for j in range(n):
            angle = tau * j / n
            u, v = a * cos(angle), b * sin(angle)
            points.append((x + u, y + v, z) if axis == 2 else (x, y + u, z + v))
            if i:
                k, next_index = i * n + j, i * n + (j + 1) % n
                faces.extend(
                    ((k - n, next_index - n, next_index), (k - n, next_index, k))
                )
                left, right = 0.01 + j * 0.18 / n, 0.01 + (j + 1) * 0.18 / n
                lo, hi = (
                    0.004 + 0.05 * (i - 1) / (len(rows) - 1),
                    0.004 + 0.05 * i / (len(rows) - 1),
                )
                uv.extend(
                    (
                        ((left, lo), (right, lo), (right, hi)),
                        ((left, lo), (right, hi), (left, hi)),
                    )
                )
    if closed:
        for i in range(1, n - 1):
            k = len(points) - n
            faces.extend(((0, i + 1, i), (k, k + i, k + i + 1)))
            uv.extend([((0.03, 0.01), (0.04, 0.01), (0.03, 0.02))] * 2)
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
    # The two scales can both leave the back of the vest in an overhead
    # reach. Sew a closed yoke to the ribs underneath their moving gussets.
    yield (
        "Yoke",
        tube(
            [
                (0, 8, 644, 74, 51),
                (0, 12, 705, 95, 65),
                (0, 13, 761, 109, 68),
                (0, 11, 803, 98, 62),
                (0, 10, 833, 72, 60),
                (0, 9, 857, 63, 54),
                (0, 0, 881, 48, 41),
            ],
            12,
            closed=True,
        ),
    )
    # The cut under the overlapping shoulder scales opens on a cross-body reach.
    # A short gusset turns with the clavicle. It ends inside the sleeve.
    yield (
        "Gusset",
        tube(
            [
                (x, 11, 781, a, b)
                for x, a, b in [
                    (30, 46, 48),
                    (64, 53, 60),
                    (89, 49, 56),
                    (94, 48, 52),
                    (101, 46, 49),
                    (115, 44, 46),
                    (134, 41, 42),
                    (148, 35, 35),
                    (155, 23, 23),
                ]
            ],
            12,
            0,
            closed=True,
        ),
    )
    # A continuous welt with two straight bearing edges under the ragged leather.
    yield (
        "Welt",
        tube(
            [
                (88, -8, z, r, length)
                for z, r, length in [
                    (0.08, 31, 72),
                    (4, 33, 73),
                    (10, 32, 72),
                    (18, 30, 67),
                    (34, 26, 62),
                ]
            ],
            12,
            closed=True,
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
                    (
                        *(WRIST + base + [t * length, -t * 20 if thumb else 0, -t * 6]),
                        r,
                        r * 1.14,
                    )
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
        yield (
            name,
            tube(
                [(*(start + (end - start) * t), r * 0.89, r * 0.90) for t, r in rows],
                12,
            ),
        )


def source(folder):
    raw = np.load(folder / "surface.npz")
    vertices, faces, uv = (raw[key] for key in ("xyz", "faces", "uv"))
    x, y, z = vertices[faces].mean(1).T
    w = abs(x)
    sleeve = (w > 112) & ((z > 713) | (w > 145)) & (y < 62) & (z > 620)
    back = (
        (z < 735)
        & (z > 365)
        & (y > np.interp(z, [365, 450, 535, 735], [91, 73, 61, 55]))
    )
    boot = (
        (z < 176) & (w > 49) & (w < 121) & ((z < 100) | (np.hypot(w - 86, y - 30) < 41))
    )
    coat = (z < 556) & ~back & ~boot
    # Strip the inner leg from the shell. Preserve the hanging points at the hem.
    mid = np.interp(z, [175, 289, 514], [82, 74, 53])
    depth = np.interp(z, [175, 289, 514], [17, 0, 6])
    radial = np.hypot(w - mid, y - depth)
    outer = (radial > np.interp(z, [175, 280, 390, 490, 556], [44, 49, 54, 55, 0])) | (
        z > 474
    )
    # Discard the back of the boot rim from the hanging panels.
    outer &= ~((z < 224) & (np.hypot(w - 86, y - 28) < 43))
    # Trim the hanging ends and tuck the cut edge back under the cuff.
    sleeve &= ~((w > 286) & (z < 748))
    uv[:, :, 1] = 0.0625 + 0.9375 * uv[:, :, 1]

    def part(mask):
        idx, inverse = np.unique(faces[mask], return_inverse=True)
        return vertices[idx], inverse.reshape(-1, 3), uv[mask]

    points, indices, tex = part(~sleeve & ~back & (z >= 556) & (w < 158))
    # Pull the clay face through the cowl, rolling the side seams back.
    source_x = x
    x, y, z0 = points.T
    brow = np.clip((z0 - 847) / 26, 0, 1) * np.clip((962 - z0) / 33, 0, 1)
    mask = np.clip((34 - abs(x)) / 12, 0, 1) * np.clip((-y - 24) / 32, 0, 1)
    peak = np.clip((z0 - 927) / 31, 0, 1) * np.clip((-y - 27) / 47, 0, 1)
    y += (
        brow
        * (
            (1 - mask) * np.clip(-y / 55, 0, 1) * 24
            - mask * (18 + 7 * np.exp(-(((z0 - 897) / 10) ** 2)))
        )
        - 4 * peak
    )
    z0 -= np.clip((z0 - 949) / 32, 0, 1) * np.minimum(
        17, 0.003 * (x * x + (y + 20) ** 2)
    )
    z0 += np.clip((z0 - 954) / 40, 0, 1) * (1000.61133 - z0.max())
    # Tuck remnants of the old back seam under the moving mantle.
    x[:] = np.clip(x, -106, 106)
    # The backs of the old shoulder cuts face the viewer through a reach.
    # Roll them inside the closed lining on both sides of the mantle.
    back_edge = (
        np.clip((y - 28) / 21, 0, 1)
        * np.clip((z0 - 657) / 58, 0, 1)
        * np.clip((846 - z0) / 25, 0, 1)
    )
    x *= 1 - 0.42 * back_edge
    y -= back_edge * np.maximum(0, y - 47)
    yield "Trunk", (points, indices, tex)
    x = source_x

    def cloth(mask):
        # The cut across the belt leaves detached scraps on both sides.
        # Keep only cloth sewn into the main panel, before either reduction.
        p, t, u = part(mask)
        root = np.arange(len(p))
        while True:
            last = root.copy()
            np.minimum.at(root, t, root[t].min(1)[:, None])
            root = root[root]
            if np.array_equal(last, root):
                break
        keep = root[t[:, 0]] == np.bincount(root).argmax()
        idx, inverse = np.unique(t[keep], return_inverse=True)
        return p[idx], inverse.reshape(-1, 3), u[keep]

    p, t, u = cloth(back)
    # Turn the corners under the yoke along the curved line of the back.
    x, y, h = p.T
    tuck = np.clip((h - 562) / 136, 0, 1)
    x *= 1 - 0.39 * tuck
    y += (np.minimum(80 - 0.0045 * x * x, y) - y) * tuck
    yield "Cape", (p, t, u)
    x = source_x
    for name, mask in [
        ("Sleeve", sleeve & (x < 354) & (x > 114)),
        ("Scale", sleeve & (x < 159) & (z > 724)),
        ("Boot", boot),
        ("Flap", coat & outer & (z > 80)),
    ]:
        points, faces_part, tex = (cloth if name == "Flap" else part)(mask & (x > 0))
        if name == "Flap":
            x, y, h = points.T
            free = np.clip((530 - h) / 180, 0, 1)
            y += np.sign(y) * free * 9
            # Turn the rear edges across the split and ease the front down.
            seam = np.clip((49 - x) / 30, 0, 1) * np.clip((y - 30) / 30, 0, 1)
            x -= 3 * seam * free
            y += (np.maximum(-y - 65, 0) * 0.76) * free * np.clip((315 - h) / 85, 0, 1)
        if name == "Scale":
            points[:, 0] -= 22
            points[:, 2] -= 3
        if name in ("Scale", "Sleeve"):
            # Turn the ragged cut ends into the lining instead of letting
            # the cut through the old mantle stand proud on a raised arm.
            outer = points[:, 0]
            seam = np.clip((211 - outer) / 42, 0, 1)
            width = np.interp(outer, [85, 110, 138, 165, 204], [56, 49, 44, 37, 35])
            offset = points[:, 1:] - (15, 781)
            radius = np.linalg.norm(offset, axis=1)
            tuck = np.maximum(0, radius - width) * seam
            points[:, 1:] -= offset * (tuck / np.maximum(1, radius))[:, None]
            points[:, 2] -= seam * np.clip(outer - 92, 0, 50) * 0.13
        if name == "Sleeve":
            cuff = points[:, 0] > 282
            points[cuff, 2] = np.maximum(points[cuff, 2], 749)
        yield name, (points, faces_part, tex)
    for label, (p, f, u) in replacements():
        if label == "Palm" or label.startswith("Digit"):
            u[:, :, 0] += 0.21
        if label in ("Gusset", "Yoke"):
            # Continuous wrap with its own creases even under the arm.
            u[:, :, 0] = 0.41 + 3 * u[:, :, 0]
            if label == "Yoke":
                p[:24, 2] += 6 * np.sin(np.arange(24) * 2.4)
            if label == "Gusset":
                # Ridged seam rings, with a tucked inner edge.
                for i, v in enumerate(p):
                    v[1:] += (v[1:] - (11, 781)) * (0.08 * (-1) ** i)
                    if i // 12 in (1, 3, 5, 7):
                        v[1:] += (v[1:] - (11, 781)) * 0.045
        yield label, (p, f, u)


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
        np.float32(
            mask.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2))
        )
        / 255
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
        Image.fromarray(
            (grain[:, :, None] + [57, 49, 46]).clip(0, 255).astype("uint8")
        ),
        (0, 960),
    )
    # Weathered stitching, worn knuckles and the bias folds in the yoke.
    y, x = np.indices((64, 1024))
    folds = x + 0.6 * y + 7 * np.sin(x * 0.068 + y * 0.12)
    leather = 85 + grain * 1.35 + 18 * np.cos(x * 0.17)
    stitch = (np.abs((x + 0.14 * y) % 44 - 22) < 2) & (y % 7 < 5)
    binding = (np.abs(y - 15) < 2) | (np.abs(y - 45) < 2)
    leather = leather[:, :, None] * [0.78, 0.91, 1.0] + (stitch | binding)[
        :, :, None
    ] * [122, 83, 28]
    linen = 84 + 19 * np.cos(folds * 0.27) + 10 * np.cos(folds * 0.72) + grain
    braid = (abs(y + 4 * np.sin(x * 0.08) - 35) < 1.9) | (
        (folds % 77 < 3) & (y % 9 < 7)
    )
    lining = linen[:, :, None] * [0.89, 0.91, 1.0] + braid[:, :, None] * [92, 61, 15]
    for a, b, patch in ((208, 422, leather), (430, 1024, lining)):
        atlas.paste(
            Image.fromarray(patch[:, a:b].clip(0, 255).astype("uint8")), (a, 960)
        )
    atlas.save(folder / "coat.jpg", quality=93, subsampling=0)
    weather(folder)
