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
                [(*(start + (end - start) * t), r * 0.78, r * 0.79) for t, r in rows],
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
    oak = 132 + 24 * field(73, 5) + 8 * stain + 6 * field(256, 512) - 38 * grooves
    oak = oak[:, :, None] * [1, 0.72, 0.49]
    scale = field(46, 102) + 0.45 * field(256, 512)
    iron = 176 + 8 * field(256, 512) + 14 * stain + 18 * field(96, 148)
    pits = np.clip((scale - 1.0) * 1.5, 0, 1)
    rust = np.clip((scale + stain * 0.65 - 0.23) * 1.2, 0, 1)
    iron = (
        iron[:, :, None] * [0.75, 0.92, 1.14]
        + rust[:, :, None] * [25, -10, -31]
        - pits[:, :, None] * 66
    )
    # The last quarter is the grave-glass: white at the middle of each facet,
    # falling to a cool grey at its edges. The lamp's hue comes from the light.
    u = (x[:, :128] - 64) / 61
    v = (y[:, :128] - 256) / 250
    far = np.clip(np.maximum(abs(u), 0.55 * np.hypot(u, v) + 0.45 * abs(v)), 0, 1)
    quartz = 255 - 175 * far**1.4 + 9 * field(24, 38)[:, :128]
    quartz = quartz[:, :, None] * [0.9, 0.97, 1.0]
    tex = np.concatenate([oak, iron[:, :128], quartz], axis=1)
    Image.fromarray(tex.clip(10, 255).astype("uint8")).save(
        folder / "rod.jpg", quality=78, optimize=True
    )


# One colour a garment (sRGB). What faces the sky has dried pale with salt, what hangs
# below is dark and tarred, so hood and shoulders say who this is from the match's camera.
HOOD = (118, 122, 130)
SCARF = (80, 86, 98)
SHOULDER_SALT = (98, 122, 172)
CAPE = (58, 86, 146)
CAPE_EDGE = (98, 126, 182)
JACKET = (66, 56, 52)
BELT_LEATHER = (48, 37, 30)
BRASS = (182, 136, 64)
ROBE = (70, 68, 68)
ROBE_HEM = (48, 45, 46)
BRACER = (92, 68, 52)
BRACER_BAND = (124, 98, 74)
BOOT_LEATHER = (66, 50, 40)
SEAM = (30, 27, 30)


def positions(parts, names, size=(1024, 960)):
    """Where on the body every texel of the atlas sits, and which part owns it."""
    w, h = size
    at = np.zeros((h, w, 3))
    owner = np.full((h, w), -1)
    for number, name in enumerate(names):
        pts, tris, uvs = parts[name]
        for tri, uv in zip(tris, uvs):
            q = uv * [1024, -1024] + [0, 1024]
            low = np.maximum(np.floor(q.min(0) - 1).astype(int), 0)
            high = np.minimum(np.ceil(q.max(0) + 1).astype(int), [w - 1, h - 1])
            if (high < low).any():
                continue
            gx, gy = np.meshgrid(
                np.arange(low[0], high[0] + 1) + 0.5, np.arange(low[1], high[1] + 1) + 0.5
            )
            a, b, c = q
            den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(den) < 1e-9:
                continue
            u = ((b[1] - c[1]) * (gx - c[0]) + (c[0] - b[0]) * (gy - c[1])) / den
            v = ((c[1] - a[1]) * (gx - c[0]) + (a[0] - c[0]) * (gy - c[1])) / den
            k = 1 - u - v
            inside = (u >= -0.08) & (v >= -0.08) & (k >= -0.08)
            y, x = gy[inside].astype(int), gx[inside].astype(int)
            at[y, x] = np.stack([u[inside], v[inside], k[inside]], 1) @ pts[tri]
            owner[y, x] = number
    return at, owner


def ramp(v, low, high):
    t = np.clip((v - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def garments(at, owner, names):
    """The dye of each texel: flat up to its own border, any fade inside one garment."""
    x, y, z = at.transpose(2, 0, 1)
    w = abs(x)
    colour = np.zeros(at.shape)

    def fill(mask, rgb):
        colour[mask] = rgb

    def wash(mask, amount, rgb):
        colour[mask] += amount[mask][:, None] * (np.array(rgb) - colour[mask])

    part = {name: owner == number for number, name in enumerate(names)}
    boot, flap, trunk, cape, sleeve = (
        part[k] for k in ("Boot", "Flap", "Trunk", "Cape", "Sleeve")
    )
    fill(boot, BOOT_LEATHER)
    wash(boot, ramp(z, 140, 150), (90, 70, 54))
    fill(flap, ROBE)
    wash(flap, 1 - ramp(z, 150, 290), ROBE_HEM)

    fill(trunk, JACKET)
    belt = trunk & (abs(z - 624) < 20)
    fill(trunk & (z < 604), ROBE)
    fill(trunk & (abs(z - 604) < 3), SEAM)
    fill(belt, BELT_LEATHER)
    fill(trunk & (abs(abs(z - 624) - 22) < 3), SEAM)
    buckle = trunk & (y < -36) & (w < 27) & (abs(z - 624) < 19)
    fill(buckle, BRASS)
    fill(buckle & (w < 14) & (abs(z - 624) < 9), BELT_LEATHER)
    # Shoulders and the upper back are the cape, whatever lies under it: a fold
    # that opens shows the same blue.
    back = trunk & (y > 14) & (z > 646)
    mantle = trunk & (z > 778 - 0.25 * np.minimum(w, 80)) & (w > 46)
    for mask in (back, mantle):
        fill(mask, CAPE)
    # The scarf, then the hood over it, each with its own shadow line.
    scarf = trunk & ~back & (z > 742 + 0.5 * w)
    fill(scarf, SCARF)
    fill(trunk & ~back & (abs(z - (742 + 0.5 * w)) < 3.5) & (w < 74), SEAM)
    hood = trunk & (z + 0.55 * w > 874)
    fill(hood, HOOD)
    fill(trunk & (abs(z + 0.55 * w - 871) < 3.5), SEAM)

    fill(cape, CAPE)
    wash(cape, ramp(z, 632, 700), SHOULDER_SALT)
    wash(cape, 1 - ramp(z, 436, 482), CAPE_EDGE)
    wash(back | mantle, ramp(z, 700, 790), SHOULDER_SALT)

    fill(sleeve, CAPE)
    # Salt lies along the top of the arm, fading down its sides.
    wash(sleeve, ramp(z, 776, 800) * (1 - ramp(w, 196, 228)), SHOULDER_SALT)
    cuff = sleeve & (w > 236)
    fill(cuff, BRACER)
    fill(sleeve & (abs(w - 234) < 4), SEAM)
    for band in (262, 330):
        fill(cuff & (abs(w - band) < 5), BRACER_BAND)
        fill(cuff & (abs(abs(w - band) - 8) < 2.5), SEAM)
    # Gold is kept to the buckle and the cuff's end.
    fill(sleeve & (abs(w - 344) < 4), BRASS)

    face = trunk * (1 - ramp(w, 30, 43)) * ramp(-y, 24, 49)
    face *= ramp(z, 847, 865) * (1 - ramp(z, 926, 948))
    linen = hood | (scarf & ~back)
    soft = np.where(sleeve | cape | back | mantle, 0.55, np.where(flap | (trunk & (z < 604)), 0.8, 1))
    return colour, linen.astype(float), face, soft


def coat_paint(folder, parts):
    """Dye the garments in bind space, across the UV cuts, then lay the source's
    broad folds over them. Cloth stays matte: the thread-sized glints are dropped."""
    from PIL import Image, ImageFilter

    tex = (
        Image.open(folder / "tar.jpg")
        .convert("L")
        .resize((1024, 960), Image.Resampling.LANCZOS)
    )
    names = ("Boot", "Flap", "Trunk", "Cape", "Sleeve")
    at, owner = positions(parts, names)
    colour, linen, clay, soft = garments(at, owner, names)

    # Pad the islands so a mip never reveals a black fringe.
    painted = owner >= 0
    padded = Image.fromarray(np.where(painted[:, :, None], colour, 0).astype("uint8"))
    for _ in range(4):
        grown = np.float32(padded.filter(ImageFilter.MaxFilter(5)))
        padded = Image.fromarray(
            np.where(painted[:, :, None], colour, grown).astype("uint8")
        )
    cloth = np.float32(padded.filter(ImageFilter.GaussianBlur(0.6)))
    broad = np.float32(tex.filter(ImageFilter.GaussianBlur(3.2)))
    fine = np.float32(tex.filter(ImageFilter.GaussianBlur(1.4))) - broad
    folds = 0.72 * np.clip(broad - 32, -26, 32) + 0.14 * np.clip(fine, -18, 18)
    coat = cloth + (folds * soft)[:, :, None]
    y, x = np.indices(broad.shape)
    weave = 4 * np.sin(2.5 * x + 0.4 * y) + 3 * np.cos(2.4 * y - 0.6 * x)
    linen = (
        np.float32(Image.fromarray((linen * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(1.2)))
        / 255
    )
    coat += (linen * weave)[:, :, None]
    face = np.float32(
        Image.fromarray((clay * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(1.3))
    )[:, :, None] / 255
    mask = (59 + 1.35 * np.float32(tex))[:, :, None] * [1.1, 1, 0.79]
    coat += face * (mask - coat)
    return Image.fromarray(coat.clip(0, 255).astype("uint8"))


if __name__ == "__main__":
    import sys
    from pathlib import Path
    from PIL import Image

    folder = Path(sys.argv[-1])
    parts = dict(source(folder))
    for key, (p, f, uv) in parts.items():
        assert len(f) and np.isfinite(p).all()
        print(key, len(f), np.round(p.min(0)), np.round(p.max(0)))
    atlas = Image.new("RGB", (1024, 1024))
    atlas.paste(coat_paint(folder, parts))
    grain = np.random.default_rng(16).normal(0, 7, (64, 1024))
    grain += 9 * np.sin(np.arange(64)[:, None] * 0.61)
    grain[[9, 10, 26, 27, 45, 46]] += 20
    atlas.paste(
        Image.fromarray(
            (grain[:, :, None] + [76, 57, 47]).clip(0, 255).astype("uint8")
        ),
        (0, 960),
    )
    # Weathered stitching, worn knuckles and the bias folds in the yoke.
    y, x = np.indices((64, 1024))
    folds = x + 0.6 * y + 7 * np.sin(x * 0.068 + y * 0.12)
    leather = 162 + grain * 0.64 + 12 * np.cos(x * 0.17)
    stitch = (np.abs((x + 0.14 * y) % 44 - 22) < 2) & (y % 7 < 5)
    binding = (np.abs(y - 15) < 2) | (np.abs(y - 45) < 2)
    leather = leather[:, :, None] * [1.21, 0.95, 0.75] + (stitch | binding)[
        :, :, None
    ] * [31, 33, 28]
    # Under the cape and the arm: the cape's own cloth, in quiet folds.
    lining = np.array(CAPE, float) + (19 * np.cos(folds * 0.05) + 0.4 * grain)[:, :, None]
    for a, b, patch in ((208, 422, leather), (430, 1024, lining)):
        atlas.paste(
            Image.fromarray(patch[:, a:b].clip(0, 255).astype("uint8")), (a, 960)
        )
    atlas.save(folder / "coat.jpg", quality=93, subsampling=0)
    weather(folder)
