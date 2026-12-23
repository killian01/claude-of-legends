"""Linear mist, diffusion, grade and assembly for the drowned village.

Run python3 scripts/sabran_edit.py proof after rendering the proof EXRs.
Use rough or final to finish a complete film. Append shot numbers to grade
just those shots, then call board final and mux final to reassemble.
"""

import os
import shutil
import tempfile
from pathlib import Path

os.environ["OPENCV_IO_ENABLE_OPENEXR"] = "1"
import sys
import time
import subprocess
from functools import lru_cache
import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from sabran_cuts import OUT, CUTS, FPS

cv.setNumThreads(3)


@lru_cache(2)
def veil(w, h):
    rng = np.random.default_rng(625)
    fields = []
    for aspect in (1, 3):
        data = np.zeros((h, 2 * w), np.float32)
        for k in range(7):
            size = 2**k
            n = rng.standard_normal((aspect * size * 3, 11 * size), dtype=np.float32)
            data += cv.resize(n, (2 * w, h), interpolation=cv.INTER_CUBIC) * (0.69**k)
        fields.append(data)
    y, x = np.mgrid[0:h, 0:w].astype("f")
    return *fields, x / w, y / h


def blur(src, s):
    step = max(1, int(s / 3))
    if step == 1:
        return cv.GaussianBlur(src, (0, 0), s)
    h, w = src.shape[:2]
    small = cv.resize(src, (w // step, h // step), interpolation=cv.INTER_AREA)
    return cv.resize(
        cv.GaussianBlur(small, (0, 0), s / step), (w, h), interpolation=cv.INTER_LINEAR
    )


def drift(img, z, i, f):
    # Wind catches the silvery specks shed by the cage. A depth test keeps
    # them off the silhouette when they pass behind the walking figure.
    h, w = img.shape[:2]
    k = w / 1280
    rng = np.random.default_rng(907 + i)
    specks = np.zeros_like(img)
    total = 110 if i in (2, 11, 13) else 44
    for _ in range(total):
        x, y, d, size, phase, rate = rng.random(6)
        dep = 1 + d * 14
        x = round(w * ((x + 0.0012 * f + 0.012 * np.sin(phase * 6 + 0.068 * f)) % 1))
        y = round(h * ((y - (0.001 + 0.003 * rate) * f) % 1))
        alpha = (0.48 + 0.52 * np.cos(phase * 6 + 0.092 * f)) ** 3
        if x >= w or y >= h or z[y, x] < dep or alpha < 0.045:
            continue
        r = (1.72 - 0.93 * d) * (0.6 + size**3)
        v = float(alpha * (0.72 + 0.29 * size))
        cv.circle(specks, (x, y), max(1, round(k * r)), (v, 0.61 * v, 0.29 * v), -1, cv.LINE_AA)
    img += blur(specks, 1.53 * k)


def grade(src, i, f, fast=False):
    h, w = src.shape[:2]
    img = np.ascontiguousarray(src[:, :, :3])
    z = src[:, :, 3] * 62
    k = w / 1280
    if fast:
        img = cv.medianBlur(img, 3) * 0.65 + np.minimum(img, 3) * 0.35
    clouds, smoke, x, y = veil(w, h)
    parallax = {
        2: 0.29,
        4: -0.13,
        5: 0.11,
        6: -0.24,
        7: -0.11,
        8: 0.15,
        10: 0.23,
        11: 0.34,
        12: 0.34,
    }.get(i, 0)
    shift = parallax * (f / (CUTS[i - 1][1] - 1) - 0.5)
    dx = int(w * (0.15 + 0.04 * i + f * 0.00054 + shift * 0.36))
    c = clouds[:, dx : dx + w]
    dx = int(w * (0.18 + 0.032 * i + f * 0.0015 + shift * 0.66))
    a = smoke[:, dx : dx + w]
    # The mist pass is antialiased. Separate low rolling fog from the cloud ceiling.
    horizon = 0.54 if i not in (4, 6, 10, 12) else 0.32
    bank = np.exp(-(((y - horizon + c * 0.021) * 5.1) ** 2))
    pool = np.exp(-(((x - 0.46) * 2.65) ** 2) - ((y - 0.35) * 1.6) ** 2)
    clear = {6: 5, 9: 4, 10: 9, 11: 5, 12: 6, 13: 2.3, 14: 4}.get(i, 2.8)
    dist = np.maximum(0, z - clear)
    if i == 12:
        bank *= 0.18
        dist *= 0.22 + 0.69 * min(1, f / 25)
    if i == 13:
        dist *= 1.52 - 0.013 * f
        sky_factor = 0.71
        bank *= 0.67
    else:
        sky_factor = 1
    fog = 1 - np.exp(
        -dist * (0.039 + 0.017 * bank) * np.clip(1 + 0.12 * c + 0.21 * a * bank, 0.28, 2.1)
    )
    sky = np.maximum(0.11, (0.29 + 0.97 * pool + 0.53 * bank) * (1 + 0.18 * c + 0.097 * a * bank))
    haze = sky_factor * np.array([0.245, 0.149, 0.081], np.float32) * sky[:, :, None]
    img = img * (1 - fog[:, :, None] * 0.96) + fog[:, :, None] * haze
    if i == 13:
        # Keep distant pin lights, even through the denser back layer.
        img += np.maximum(src[:, :, :3] - 0.56, 0) * np.clip((z - 8) / 9, 0, 0.48)[:, :, None]
        # A second bank flows between the front rank and the lantern.
        low = np.exp(-(((y - 0.79 - 0.041 * a - 0.018 * c) * 8) ** 2))
        layer = np.clip(0.11 + 0.09 * a + 0.07 * c, 0, 0.4) * low * np.clip(z / 13, 0, 1)
        img += (np.array([0.23, 0.14, 0.074], np.float32) - img * 0.63) * layer[:, :, None]
    if i in (2, 3, 7, 9, 10, 11, 13, 14):
        drift(img, z, i, f)
    if i == 8 and 5 <= f <= 9:
        # A flare at the struck lip as the bolt disappears into the bell.
        u, v = x - (0.50 - (f - 5) * 0.012), (y - 0.46) * h / w
        energy = (0.32, 1.0, 0.38, 0.1, 0.02)[f - 5]
        r2 = u * u + v * v
        glint = 12 * np.exp(-r2 * 880) + 0.76 * np.exp(-r2 * 61)
        glint += 1.45 * np.exp(-u * u * 19 - v * v * 66000)
        img += (glint * energy)[:, :, None] * np.array([1, 0.55, 0.19], np.float32)
    # A short breath before the blow, with the lamp as the last source.
    if i in (4, 11):
        factor = (
            np.interp(f, [0, 8, 11, 12, 16, 21], [1.16, 1.02, 0.87, 1.64, 0.95, 0.8])
            if i == 4
            else np.interp(f, [0, 13, 26, 29, 33], [0.92, 0.59, 0.48, 1.78, 0.81])
        )
        img *= np.float32(factor)
    # Roll off whitecaps and use three radii of scattered light in the lens.
    hot = np.minimum(np.maximum(img - 0.47, 0), 7)
    img += 0.19 * blur(hot, k * 4) + 0.32 * blur(hot, k * 17) + 0.46 * blur(hot, k * 65)
    if i in (3, 5, 7, 8, 11, 14):
        hot_line = np.clip(hot[:, :, 0] - hot[:, :, 2] * 1.09 - 0.84, 0, 4)
        line = cv.resize(hot_line, (w // 12, h), interpolation=cv.INTER_AREA)
        line = cv.GaussianBlur(line, (0, 0), 5.4 * k, sigmaY=1.47 * k)
        img += cv.resize(line, (w, h))[:, :, None] * np.array([0.125, 0.038, 0.007], np.float32)
    v = np.maximum(0.15, 1 - 1.75 * (x - 0.5) ** 2 - 1.12 * (y - 0.46) ** 2)
    img *= v[:, :, None] * 1.01
    img = np.maximum(img - 0.003, 0)
    img = img * (1.72 * img + 0.24) / (img * (1.71 * img + 0.96) + 0.25)
    img = np.sqrt(img)
    img *= 0.8 + 0.24 * np.minimum(1, img / 0.64)
    img += np.array([0.034, 0.017, 0.007], np.float32)
    img = img + 0.19 * (img - blur(img, 1.3 * k))
    img += np.random.default_rng(i * 100 + f).normal(0, 0.009, (h, w, 1)).astype("f")
    if i == 14:
        title_card(img, f)
        img *= min(1, (35 - f) / 7)
    if i == 1:
        img *= min(1, (f + 1) / 5)
    return np.clip(img * 255, 0, 255).astype("uint8")


@lru_cache(2)
def signature(w):
    """Draw the six carved capitals at four times print size."""
    d = 4
    ink = Image.new("L", (d * 620, d * 128))
    draw = ImageDraw.Draw(ink)

    def fill(points):
        draw.polygon([(round((x + origin) * d), round((y + 13) * d)) for x, y in points], 255)

    def cubic(points):
        q = np.array(points, float)
        xy = []
        for j in range(0, len(q) - 3, 3):
            a, b, c, e = q[j : j + 4]
            for t in np.linspace(0, 1, 39):
                xy.append(
                    a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + e * t**3
                )
        return xy

    def stem(x=10):
        fill(
            [
                (x - 11, 6),
                (x + 18, 6),
                (x + 10, 9),
                (x + 10, 91),
                (x + 19, 94),
                (x - 11, 94),
                (x - 2, 91),
                (x - 2, 9),
            ]
        )

    def foot(x):
        fill([(x - 11, 94), (x - 2, 90), (x + 1, 84), (x + 4, 90), (x + 13, 94)])

    for origin, ch in zip([15, 104, 210, 310, 408, 509], "SABRAN"):
        if ch == "A":
            fill([(3, 92), (43, 1), (82, 92), (69, 92), (39, 22), (8, 92)])
            fill([(19, 63), (62, 63), (62, 67), (19, 67)])
            foot(5)
            fill([(57, 94), (69, 90), (81, 90), (92, 94)])
        if ch in "BR":
            stem()
            fill(
                cubic(
                    [
                        (12, 6),
                        (33, 6),
                        (65, 2),
                        (65, 26),
                        (65, 42),
                        (50, 49),
                        (19, 49),
                        (42, 45),
                        (52, 40),
                        (52, 27),
                        (52, 11),
                        (42, 9),
                        (12, 9),
                    ]
                )
            )
            if ch == "B":
                fill(
                    cubic(
                        [
                            (17, 46),
                            (42, 45),
                            (71, 46),
                            (71, 70),
                            (71, 95),
                            (42, 94),
                            (17, 94),
                            (42, 90),
                            (58, 91),
                            (58, 70),
                            (58, 52),
                            (37, 48),
                            (17, 49),
                        ]
                    )
                )
            else:
                fill(
                    cubic([(29, 47), (47, 42), (57, 90), (90, 103), (55, 101), (54, 82), (29, 47)])
                )
        if ch == "S":
            fill(
                cubic(
                    [
                        (59, 5),
                        (54, 15),
                        (9, -9),
                        (6, 28),
                        (3, 56),
                        (58, 57),
                        (55, 79),
                        (53, 96),
                        (14, 104),
                        (4, 69),
                    ]
                )
                + [(6, 95)]
                + cubic(
                    [
                        (6, 95),
                        (13, 87),
                        (58, 114),
                        (66, 73),
                        (70, 44),
                        (15, 42),
                        (16, 22),
                        (17, 3),
                        (52, 1),
                        (58, 27),
                    ]
                )
            )
        if ch == "N":
            fill(
                [
                    (0, 6),
                    (23, 6),
                    (76, 75),
                    (76, 10),
                    (65, 6),
                    (90, 6),
                    (80, 10),
                    (80, 99),
                    (14, 16),
                    (14, 90),
                    (25, 94),
                    (0, 94),
                    (10, 90),
                    (10, 11),
                ]
            )
    mask = (
        np.array(ink.resize((w, round(w * 128 / 620)), Image.Resampling.LANCZOS)).astype("f") / 255
    )
    h = len(mask)
    rng = np.random.default_rng(42)
    noise = rng.normal(0, 0.067, mask.shape).astype("f")
    y, x = np.mgrid[0:h, 0:w].astype("f")
    lum = 0.83 + 0.11 * np.sin(y / h * 5.7 - 1) + noise + 0.08 * np.cos(x / w * 20 - y / h * 2)
    bevel = cv.Sobel(mask, cv.CV_32F, 0, 1) * 0.056
    foil = (lum + bevel)[:, :, None] * np.array([0.88, 0.97, 1], "f")
    return mask, foil


def title_card(img, f):
    h, w = img.shape[:2]
    k = w / 1280
    mask, foil = signature(int(618 * k))
    H, W = mask.shape
    x, y = int(0.71 * w - W / 2), int(0.485 * h - H / 2)
    u = min(1, (f + 1) / 7)
    a = u * u * (3 - 2 * u)
    dark = np.clip((np.arange(w, dtype="f") / w - 0.29) * 2.5, 0, 1)
    img *= (1 - 0.72 * dark)[None, :, None]
    halo = np.zeros((h, w), np.float32)
    halo[y : y + H, x : x + W] = mask
    img += (blur(halo, 16 * k) * a)[:, :, None] * np.array([0.66, 0.35, 0.13], "f")
    region = img[y : y + H, x : x + W]
    region += mask[:, :, None] * a * (foil - region)


def board(mode="proof"):
    if mode not in ("proof", "final"):
        raise ValueError(mode)
    folder = OUT / ("stills" if mode == "proof" else "final")
    W, H = 640, 276
    margin, space, row = 42, 20, 344
    total = sum(count for _, count, _ in CUTS)
    stills = sum(len(proofs) for _, _, proofs in CUTS)
    rows = stills // 3 + 1
    sheet = Image.new("RGB", (3 * W + 2 * margin + 2 * space, 140 + row * rows + 12), "#070d14")
    draw = ImageDraw.Draw(sheet)
    fonts = Path("/usr/share/fonts/truetype/dejavu")

    def label(x, y, txt, size=19, color="#b5cbda", face="SansMono", anchor="la"):
        font = ImageFont.truetype(str(fonts / ("DejaVu" + face + ".ttf")), size)
        draw.text((x, y), txt, font=font, fill=color, anchor=anchor)

    label(margin, 39, "S A B R A N", 48, "#ede5d0", "Serif")
    label(460, 62, "THE DROWNED VILLAGE", 23, "#94c1df")
    label(
        sheet.width - margin,
        61,
        f"{total / FPS:.2f} s     {total} FRAMES     {FPS} FPS     1280 x 552",
        21,
        anchor="ra",
    )
    draw.line((margin, 111, sheet.width - margin, 111), "#425b71", 2)
    n = 0
    for i, (name, count, proofs) in enumerate(CUTS, 1):
        for j, f in enumerate(proofs):
            x = margin + (W + space) * (n % 3)
            y = 140 + row * (n // 3)
            im = Image.open(folder / f"{i:02d}_{f:03d}.png")
            assert im.size == (1280, 552)
            sheet.paste(im.resize((W, H), Image.Resampling.LANCZOS), (x, y))
            suffix = "AB"[j] if len(proofs) == 2 else " "
            label(x, y + H + 12, f"{i:02d}{suffix}", 20, "#72caff")
            label(x + 59, y + H + 10, name, 22, "#f3efe3", "Serif")
            label(x + W, y + H + 14, f"{count:2d} f   {count / FPS:.2f} s", 18, anchor="ra")
            n += 1
    x, y = margin + (W + space) * (n % 3), 140 + row * (n // 3)
    label(x + 46, y + 76, f"{len(CUTS)} SHOTS    /    {stills} STILLS", 24, "#72caff")
    label(x + 46, y + 139, "A and B show the same shot.", 25, "#ede5d0", "Serif")
    label(x + 46, y + 182, "Times are for the whole shot.", 25, "#ede5d0", "Serif")
    filename = "board-final.jpg" if mode == "final" else "board.jpg"
    sheet.save(OUT / filename, quality=96, subsampling=0)
    if mode == "final":
        shutil.copyfile(folder / "13_014.png", OUT / "poster.png")


def finish(mode, nums):
    folder = OUT / ("stills" if mode == "proof" else mode)
    folder.mkdir(exist_ok=True)
    for i in nums:
        _, count, proofs = CUTS[i - 1]
        for f in proofs if mode in ("proof", "test") else range(count):
            start = time.perf_counter()
            stem = f"{i:02d}_{f:03d}"
            data = cv.imread(str(OUT / mode / (stem + ".exr")), -1)
            w, h = (640, 276) if mode in ("rough", "test") else (1280, 552)
            if data is None or data.shape != (h, w, 4):
                raise ValueError(f"Bad or missing plate {stem}")
            im = grade(data, i, f, mode == "test")
            temp = folder / (stem + ".partial.png")
            if not cv.imwrite(str(temp), im, [cv.IMWRITE_PNG_COMPRESSION, 2]):
                raise OSError(f"Could not write {stem}")
            temp.replace(folder / (stem + ".png"))
            print("GRADE", i, f, round(time.perf_counter() - start, 3), flush=True)


def mux(mode):
    """Feed frames in cut order, with exactly 2000 stereo samples per picture."""
    if mode not in ("rough", "final"):
        raise ValueError(mode)
    from sabran_score import score

    score()
    width, height = (640, 276) if mode == "rough" else (1280, 552)
    output = OUT / ("sabran.mp4" if mode == "final" else "rough.mp4")
    temp = output.with_suffix(".partial.mp4")
    command = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-filter_threads",
        "4",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "bgr24",
        "-s",
        f"{width}x{height}",
        "-framerate",
        str(FPS),
        "-i",
        "pipe:0",
        "-i",
        str(OUT / "toll.wav"),
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "libx264",
        "-preset",
        "medium" if mode == "rough" else "slow",
        "-threads",
        "4",
        "-g",
        str(2 * FPS),
        "-vf",
        "scale=out_color_matrix=bt709,format=yuv420p",
        "-color_primaries",
        "bt709",
        "-colorspace",
        "bt709",
        "-color_trc",
        "bt709",
    ]

    def encode(options):
        with subprocess.Popen(command + options, stdin=subprocess.PIPE) as encoder:
            for i, (_, count, _) in enumerate(CUTS, 1):
                for f in range(count):
                    path = OUT / mode / f"{i:02d}_{f:03d}.png"
                    frame = cv.imread(str(path))
                    if frame is None or frame.shape != (height, width, 3):
                        raise ValueError(f"Bad or missing frame {path}")
                    encoder.stdin.write(frame.tobytes())
            encoder.stdin.close()
            if encoder.wait():
                raise RuntimeError("Film encoding failed")

    audio = ["-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(temp)]
    if mode == "final":
        # Budget about 10 MB including stereo and the index at the front.
        with tempfile.TemporaryDirectory(dir=OUT) as stats:
            command += [
                "-b:v",
                "3950k",
                "-maxrate",
                "6200k",
                "-bufsize",
                "9200k",
                "-passlogfile",
                str(Path(stats) / "rate"),
            ]
            encode(["-pass", "1", "-an", "-f", "null", os.devnull])
            encode(["-pass", "2", *audio])
    else:
        encode(["-crf", "17", *audio])
    temp.replace(output)


if __name__ == "__main__":
    mode, *nums = sys.argv[1:]
    if mode == "mux":
        mux(nums[0])
        sys.exit()
    if mode == "board":
        board(*nums)
        sys.exit()
    if mode not in ("proof", "rough", "test", "final"):
        sys.exit("Use proof, test, rough, final, board or mux")
    finish(mode, list(map(int, nums)) or range(1, len(CUTS) + 1))
    if not nums and mode in ("proof", "final"):
        board(mode)
    if not nums and mode in ("rough", "final"):
        mux(mode)
