"""The drowned dead's single atlas. Coordinates run up from the bottom left.

Paint in local coordinates so the same strokes follow the shapes on both
rungs. The grey in glass and sockets controls the strength of the team dye.
"""

import bpy
import numpy as np

SIZE = 512
# Each island has a gutter for the texture filter.
TILES = {
    'face': (0, 288, 240, 224),
    'crown': (240, 320, 160, 192),
    'socket': (400, 400, 112, 112),
    'dark': (400, 320, 64, 80),
    'silt': (464, 320, 48, 80),
    'stone': (0, 0, 160, 288),
    'bone': (160, 0, 96, 288),
    'rib': (256, 0, 64, 160),
    'joint': (320, 0, 80, 160),
    'cloth': (400, 0, 112, 208),
    'weed': (256, 160, 48, 160),
    'teeth': (304, 160, 96, 64),
    'spine': (304, 224, 96, 96),
    'glass': (400, 208, 112, 112),
}
PAD = 6


def uv(tile, u, v):
    x, y, w, h = TILES[tile]
    return ((x + PAD + u * (w - PAD * 2)) / SIZE, (y + PAD + v * (h - PAD * 2)) / SIZE)


def rgb(code):
    return np.array(list(bytes.fromhex(code)), dtype=float) / 255


def fade(x):
    k = np.clip(x, 0, 1)
    return k * k * (3 - 2 * k)


def paint(tile, w, h):
    y, x = [(a + 0.5 - PAD) / (size - 2 * PAD) for a, size in zip(np.indices((h, w)), (h, w))]
    a = abs(2 * x - 1)
    pic = np.zeros((h, w, 3))

    def wash(color, k=1):
        pic[:] += (rgb(color) - pic) * np.clip(k, 0, 1)[..., None]

    def pool(color, u, v, rx, ry, strength=1):
        wash(color, strength * fade(1 - ((x - u) / rx) ** 2 - ((y - v) / ry) ** 2))

    def stroke(color, width, *pts, k=1):
        for (u, v), (s, t) in zip(pts, pts[1:]):
            dx, dy = s - u, t - v
            f = np.clip(((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy), 0, 1)
            dist = np.hypot((x - u - f * dx) * w / h, y - v - f * dy)
            wash(color, k * fade((width - dist) * h + 0.5))

    if tile in ('face', 'crown'):
        wash('80664d')
        wash('d4bd90', fade(y * 3.7) * fade(4.4 - 4 * a))
        pool('fff6d8', 0.49, 0.69, 0.65, 0.56)
        pool('fffbdf', 0.42, 0.53, 0.42, 0.38, 0.6)
        # River stain climbs the temples in tongues and runs down from the suture.
        tide = 0.78 + 0.075 * np.sin(y * 17) + 0.038 * np.sin(y * 36 + x * 12)
        wash('66422b', 0.83 * fade((a - tide + 0.11) * 5))
        # Raking ochre deposits above the temples, broken at the sutures.
        for u, v, rx, ry in (
            (0.202, 0.63, 0.091, 0.087),
            (0.832, 0.51, 0.086, 0.16),
            (0.688, 0.91, 0.085, 0.097),
            (0.33, 0.86, 0.113, 0.046),
            (0.216, 0.585, 0.055, 0.123),
        ):
            pool('936132', u, v, rx, ry, 0.48)
            pool('745435', u + 0.007, v + 0.016, rx * 0.57, ry * 0.41, 0.35)
            stroke(
                'fff1be',
                0.004,
                (u - rx * 0.82, v - 0.011),
                (u - 0.012, v - 0.044),
                (u + 0.024, v - 0.039),
                k=0.75,
            )
        wash(
            '6b492b',
            0.46
            * fade(1 - abs(y - 0.745 + 0.22 * abs(x - 0.46) + 0.01 * np.sin(x * 32)) * 22)
            * fade(a * 1.6),
        )
        wash('342e26', fade((a - tide) * 6 - 1))
        for u, v, d in (
            (0.17, 0.67, 0.11),
            (0.82, 0.71, 0.09),
            (0.29, 0.9, 0.06),
            (0.68, 0.87, 0.04),
        ):
            pool('af8953', u, v, d, d * 1.6, 0.54)
            stroke('956f44', 0.009, (u, v + 0.07), (u + 0.021, v), (u + 0.012, v - 0.06), k=0.55)
        if tile == 'face':
            for u in (0.30, 0.70):
                pool('664329', u, 0.36, 0.25, 0.24)
                pool('241915', u, 0.36, 0.207, 0.185)
                pool('ffe6ac', u, 0.19, 0.175, 0.057)
                pool('fffee4', u, 0.54, 0.178, 0.06)
            pool('f9edc9', 0.5, 0.28, 0.088, 0.32)
            pool('795331', 0.5, 0.14, 0.12, 0.12)
            pool('f6e2b9', 0.5, 0.075, 0.195, 0.065)
            stroke(
                '725235',
                0.006,
                (0.66, 0.98),
                (0.6, 0.81),
                (0.62, 0.77),
                (0.54, 0.67),
                (0.56, 0.63),
                (0.54, 0.58),
            )
            stroke('947750', 0.003, (0.61, 0.76), (0.69, 0.73), (0.73, 0.68))
            stroke('fffef2', 0.005, (0.59, 0.81), (0.608, 0.77), (0.53, 0.67))
            stroke('674327', 0.006, (0.15, 0.52), (0.23, 0.61), (0.27, 0.606), (0.34, 0.66))
            stroke('6e4c33', 0.004, (0.28, 0.615), (0.23, 0.732), (0.25, 0.761), (0.18, 0.84))
            stroke('a68059', 0.003, (0.24, 0.704), (0.31, 0.761), (0.296, 0.793))
            stroke('957241', 0.007, (0.688, 0.236), (0.73, 0.204), (0.732, 0.127))
            stroke('62422b', 0.009, (0.36, 0.231), (0.283, 0.172), (0.304, 0.127))
            stroke('78522c', 0.005, (0.65, 0.484), (0.76, 0.533), (0.831, 0.507))
            stroke('fff7cf', 0.012, (0.559, 0.446), (0.75, 0.537), (0.81, 0.531))
            stroke('fff7cf', 0.012, (0.441, 0.446), (0.25, 0.537), (0.19, 0.531))
        else:
            wash('4e4332', fade(1.05 - y * 1.9))
            stroke(
                '8e6e49',
                0.009,
                (0.47, 1),
                (0.48, 0.83),
                (0.44, 0.77),
                (0.5, 0.71),
                (0.45, 0.66),
                (0.45, 0.5),
            )
            stroke(
                '815f40',
                0.008,
                (0.16, 0.33),
                (0.27, 0.44),
                (0.33, 0.42),
                (0.45, 0.5),
                (0.57, 0.4),
                (0.65, 0.42),
                (0.8, 0.3),
            )
    elif tile == 'socket':
        wash('050505')
        pool('494949', 0.5, 0.51, 0.45, 0.37)
        pool('b0b0b0', 0.5, 0.52, 0.189, 0.17)
        pool('ffffff', 0.5, 0.52, 0.125, 0.102)
    elif tile == 'glass':
        wash('181818')
        wash('dddddd', 0.18 + 0.42 * x + 0.32 * y)
        wash('ffffff', 0.64 * fade(1 - abs(x - 0.64 + 0.22 * y) * 9))
        stroke('ffffff', 0.012, (0.14, 0.32), (0.6, 0.53), (0.49, 0.6), (0.88, 0.9))
    elif tile == 'dark':
        wash('100f14')
    elif tile == 'silt':
        wash('322623')
        wash('675038', fade(y + 0.18 * np.sin(12 * x + y * 6)))
    elif tile in ('bone', 'joint', 'rib'):
        wash('765337')
        wash('dcc591', fade(1.4 - a * 1.22))
        pool('fff9dd', 0.46, 0.56, 0.39, 0.86)
        wash('fff4cd', 0.28 * fade(1 - abs(a - 0.72) * 9))
        tide = 0.075 * np.sin(x * 11 + y * 5) + 0.035 * np.sin(x * 27)
        ends = abs(y * 2 - 1) + tide
        wash('a47641', 0.8 * fade((ends - 0.41) * 3))
        wash('412c21', 0.98 * fade((ends - 0.64) * 4))
        for u, v, d in (
            (0.69, 0.06, 0.24),
            (0.22, 0.96, -0.3),
            (0.89, 0.94, -0.48),
            (0.34, 0.02, 0.16),
        ):
            stroke('85562f', 0.009, (u, v), (u - 0.045, v + d * 0.52), (u - 0.016, v + d), k=0.65)
            stroke('fffadf', 0.005, (u - 0.046, v + d * 0.52), (u - 0.028, v + d), k=0.7)
        if tile == 'joint':
            pool('fff7d9', 0.5, 0.58, 0.58, 0.48)
            pool('b69768', 0.56, 0.23, 0.09, 0.19)
    elif tile == 'teeth':
        arch = (x * 8) % 1
        wash('402c21')
        wash('ffe6ae', fade((0.51 - abs(arch - 0.5)) * 6) * fade(y * 1.8))
        wash('fff9da', fade((0.42 - abs(arch - 0.48)) * 4) * fade(y))
    elif tile == 'spine':
        v = (y * 5) % 1
        wash('34251c')
        wash('b79a6f', fade((0.49 - abs(v - 0.49)) * 5))
        wash('f9ebce', fade(1 - a) * fade(1 - abs(v - 0.69) * 3))
    elif tile in ('cloth', 'weed'):
        leaf = tile == 'weed'
        wash('172823' if leaf else '10141f')
        fold = x + 0.087 * np.sin(y * 6 + x * 5) + 0.033 * np.sin(y * 12)
        wash('637234' if leaf else '264045', 0.91 * fade(1 - a))
        wash('9d9a42' if leaf else '447078', 0.63 * fade(np.sin(fold * 18)))
        wash('e2c36b' if leaf else '689699', 0.57 * fade(np.sin(fold * 18) - 0.35) * fade(0.7 + y))
        wash('211e1a', fade((a - 0.68) * 4) + 0.74 * fade(0.95 - y * 2))
        if not leaf:
            for u in (0.09, 0.91):
                stroke('99703e', 0.013, (u, 0), (u, 0.4), (u - 0.025, 0.81), (u, 0.99))
                stroke('ebc480', 0.005, (u, 0.32), (u, 0.4), (u - 0.025, 0.81))
            stroke('0f151c', 0.015, (0.63, 0), (0.61, 0.26), (0.64, 0.31), (0.63, 0.48))
            stroke('14161a', 0.012, (0.4, 0.99), (0.41, 0.78), (0.48, 0.69))
    elif tile == 'stone':
        wash('354351')
        wash('839191', fade(y + 0.28))
        # Two recessed arches, chipped gilt fillet and the sexton's death mask.
        arch = np.maximum(a, np.hypot(a, np.maximum(0, (y - 0.695) * 4.3)))
        wash('c6c1a7', fade((arch - 0.82) * 13))
        wash('273037', fade((0.836 - arch) * 32))
        wash('c69c58', fade((0.783 - arch) * 33))
        wash('101924', fade((0.71 - arch) * 39))
        wash('50606a', fade((0.59 - arch) * 5))
        for s in (-1, 1):

            def line(col, width, *ps):
                stroke(col, width, *[(0.5 + s * u, v) for u, v in ps])

            line(
                'aab2a6', 0.018, (0, 0.828), (0.17, 0.738), (0.25, 0.55), (0.19, 0.35), (0.11, 0.29)
            )
            line('181f28', 0.016, (0, 0.79), (0.137, 0.72), (0.206, 0.55), (0.133, 0.38))
            line('c6af82', 0.007, (0.286, 0.48), (0.279, 0.68), (0.203, 0.775))
            line('14212b', 0.009, (0.31, 0.21), (0.13, 0.21), (0.08, 0.18))
            line('d4c695', 0.006, (0.245, 0.19), (0.17, 0.19))
        pool('171c22', 0.5, 0.58, 0.213, 0.215)
        wash('d3cfb4', fade((1 - ((x - 0.5) / 0.147) ** 2 - ((y - 0.614) / 0.092) ** 2) * 7))
        wash('b9af91', fade((0.19 - a) * 28) * fade((y - 0.464) * 35) * fade((0.596 - y) * 30))
        for u in (0.432, 0.568):
            pool('121824', u, 0.591, 0.069, 0.049)
        pool('161d26', 0.5, 0.547, 0.04, 0.034)
        for u in (0.457, 0.495, 0.536):
            stroke('303337', 0.005, (u, 0.463), (u, 0.506))
        stroke('151d23', 0.01, (0.035, 0.74), (0.22, 0.65), (0.155, 0.59), (0.29, 0.49))
        stroke('161e24', 0.007, (1, 0.29), (0.81, 0.37), (0.84, 0.43), (0.79, 0.48))
        wash('242626', fade(1.1 - y * 7 + 0.17 * np.sin(x * 15)))
    else:
        raise KeyError(tile)
    return pic


def paint_texture():
    pixels = np.ones((SIZE, SIZE, 4), dtype=np.float32)
    for name, (x, y, w, h) in TILES.items():
        pixels[y : y + h, x : x + w, :3] = paint(name, w, h)
    image = bpy.data.images.new('siltwight', SIZE, SIZE, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    return image
