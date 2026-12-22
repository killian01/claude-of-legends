"""The pictures of a Thornfray's games on the menu (src/ui/fray_tiles.ts).

Composed from the champions' portraits (public/portraits) and the
Wanderseed's painting (src/ui/landing_preview/wanderseed.webp), nothing
generated: two sides for Team Takedowns, one giant against seven for The
Hunt, three rings for Hold the Points, one champion lit among the fallen
for Last One Standing.

    python3 scripts/build_fray_art.py

Writes src/ui/fray_art/<game>.webp, 960 by 504. Needs Pillow.
"""

import os

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'src', 'ui', 'fray_art')
W, H = 960, 504
BLUE = (74, 163, 255)
RED = (255, 94, 80)
GOLD = (255, 222, 150)
WHITE = (244, 241, 230)


def portrait(name):
    return Image.open(os.path.join(ROOT, 'public', 'portraits', f'{name}.webp')).convert('RGB')


def crop(name, w, h, cx=0.5, cy=0.35, zoom=1.0):
    """A window of a portrait, its middle at (cx, cy), filling w by h."""
    im = portrait(name)
    k = max(w / im.width, h / im.height) * zoom
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    x = min(max(round(im.width * cx - w / 2), 0), im.width - w)
    y = min(max(round(im.height * cy - h / 2), 0), im.height - h)
    return im.crop((x, y, x + w, y + h))


def graded(im, color, share):
    """The picture pulled toward one color, its light and dark kept."""
    dark = tuple(round(c * 0.12) for c in color)
    light = tuple(round(255 - (255 - c) * 0.45) for c in color)
    duo = ImageOps.colorize(ImageOps.grayscale(im), dark, light, color)
    return Image.blend(im, duo, share)


def slanted(canvas, pictures, lean=46, gap=0):
    """Pictures side by side, their edges leaning."""
    n = len(pictures)
    w = W / n
    for i, im in enumerate(pictures):
        x0, x1 = i * w, (i + 1) * w
        mask = Image.new('L', (W, H), 0)
        left = -lean if i == 0 else 0
        right = lean if i == n - 1 else 0
        ImageDraw.Draw(mask).polygon(
            [
                (x0 + lean / 2 + gap + left, 0),
                (x1 + lean / 2 - gap + right, 0),
                (x1 - lean / 2 - gap + right, H),
                (x0 - lean / 2 + gap + left, H),
            ],
            fill=255,
        )
        layer = Image.new('RGB', (W, H))
        layer.paste(im, (round(x0 + w / 2 - im.width / 2), 0))
        canvas.paste(layer, (0, 0), mask)


def edge(canvas, x, color, lean=46, width=5, glow=26):
    line = Image.new('RGB', (W, H))
    ImageDraw.Draw(line).line([(x + lean / 2, -4), (x - lean / 2, H + 4)], fill=color, width=width)
    lit = ImageChops.add(line, ImageEnhance.Brightness(line.filter(ImageFilter.GaussianBlur(glow))).enhance(3))
    return ImageChops.screen(canvas, lit)


def shaded(canvas, bottom=0.55):
    """Darker at the foot, where the title begins."""
    mask = Image.linear_gradient('L').resize((W, H)).point(lambda v: int(max(0, v - 130) * 2 * bottom))
    return Image.composite(Image.new('RGB', (W, H), (6, 11, 22)), canvas, mask)


def team_takedowns():
    c = Image.new('RGB', (W, H))
    w = W // 4 + 60
    slanted(
        c,
        [
            graded(crop('elowen', w, H, 0.5, 0.3), BLUE, 0.62),
            graded(crop('korrath', w, H, 0.5, 0.3), BLUE, 0.62),
            graded(crop('ostrand', w, H, 0.45, 0.28), RED, 0.62),
            graded(crop('dain', w, H, 0.52, 0.3), RED, 0.62),
        ],
        gap=2,
    )
    return shaded(edge(c, W / 2, WHITE, width=8, glow=30))


def disc(name, size, color, cx, cy, zoom):
    k = 3
    face = crop(name, size * k, size * k, cx, cy, zoom)
    mask = Image.new('L', face.size, 0)
    ImageDraw.Draw(mask).ellipse([0, 0, size * k - 1, size * k - 1], fill=255)
    out = Image.new('RGBA', face.size)
    out.paste(face, (0, 0), mask)
    ImageDraw.Draw(out).ellipse([4, 4, size * k - 5, size * k - 5], outline=color, width=6 * k)
    return out.resize((size, size), Image.LANCZOS)


def hunt():
    glow = Image.new('L', (W, H), 0)
    ImageDraw.Draw(glow).ellipse([W / 2 - 330, -120, W / 2 + 330, H + 90], fill=210)
    glow = glow.filter(ImageFilter.GaussianBlur(90))
    c = Image.composite(Image.new('RGB', (W, H), (150, 26, 18)), Image.new('RGB', (W, H), (16, 6, 12)), glow)
    giant = graded(crop('torv', 560, H, 0.5, 0.36), RED, 0.4)
    mask = Image.new('L', giant.size, 0)
    ImageDraw.Draw(mask).ellipse([50, -90, 510, H + 120], fill=255)
    c.paste(giant, (W // 2 - 280, 0), mask.filter(ImageFilter.GaussianBlur(44)))
    c = shaded(c, 0.4)
    faces = [
        ('vesk', 0.2, 0.545, 4.4),
        ('sylra', 0.5, 0.24, 2.6),
        ('nisk', 0.42, 0.24, 2.1),
        ('fenn', 0.5, 0.24, 3.0),
        ('ysmer', 0.52, 0.3, 3.2),
        ('maera', 0.5, 0.2, 2.8),
        ('elowen', 0.47, 0.14, 3.2),
    ]
    spots = [(118, 96), (76, 250), (150, 392), (W - 112, 70), (W - 210, 178), (W - 84, 268), (W - 168, 402)]
    for (name, cx, cy, zoom), (x, y) in zip(faces, spots):
        d = disc(name, 112, BLUE, cx, cy, zoom)
        c.paste(d, (x - 56, y - 56), d)
    return c


def font(size):
    f = ImageFont.truetype(os.path.join(ROOT, 'public', 'fonts', 'cinzel-latin.woff2'), size)
    f.set_variation_by_axes([800])
    return f


def points():
    ground = Image.open(os.path.join(ROOT, 'src', 'ui', 'landing_preview', 'wanderseed.webp')).convert('RGB')
    k = 1.5 * W / ground.width
    ground = ground.resize((round(ground.width * k), round(ground.height * k)), Image.LANCZOS)
    x = (ground.width - W) // 2
    y = ground.height - H
    c = graded(ground.crop((x, y, x + W, y + H)), (70, 110, 190), 0.5)
    c = ImageEnhance.Brightness(c.filter(ImageFilter.GaussianBlur(3))).enhance(0.5)
    k = 2
    marks = [('A', 205, 330, BLUE, 1.0), ('B', W / 2, 235, WHITE, 0.86), ('C', W - 205, 330, RED, 1.0)]
    art = Image.new('RGB', (W * k, H * k))
    fill = Image.new('RGB', (W * k, H * k))
    for letter, mx, my, color, s in marks:
        rx, ry = 138 * s * k, 56 * s * k
        px, py = mx * k, my * k
        ImageDraw.Draw(fill).ellipse([px - rx, py - ry, px + rx, py + ry], fill=tuple(v // 3 for v in color))
        ImageDraw.Draw(art).ellipse([px - rx, py - ry, px + rx, py + ry], outline=color, width=round(15 * s * k))
        # The column of light, and its letter over it.
        ImageDraw.Draw(fill).rectangle([px - 13 * k, 0, px + 13 * k, py], fill=tuple(v // 4 for v in color))
    art = art.resize((W, H), Image.LANCZOS)
    fill = fill.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(2))
    glow = ImageEnhance.Brightness(art.filter(ImageFilter.GaussianBlur(22))).enhance(1.8)
    c = ImageChops.screen(ImageChops.screen(ImageChops.screen(c, fill), glow), art)
    shade = Image.new('RGBA', (W, H))
    for letter, mx, my, color, s in marks:
        size = round(150 * s)
        at = (mx, my - 72 * s)
        ImageDraw.Draw(shade).text(at, letter, font=font(size), anchor='ms', fill=(4, 8, 18, 255), stroke_width=12)
    c.paste(shade, (0, 0), shade.filter(ImageFilter.GaussianBlur(7)))
    for letter, mx, my, color, s in marks:
        light = tuple(round(255 - (255 - v) * 0.7) for v in color)
        ImageDraw.Draw(c).text((mx, my - 72 * s), letter, font=font(round(150 * s)), anchor='ms', fill=light)
    return c


def fallen(name, w, cx, cy):
    im = ImageOps.grayscale(crop(name, w, H, cx, cy)).convert('RGB')
    return graded(ImageEnhance.Brightness(im).enhance(0.46), (90, 110, 150), 0.5)


def last_standing():
    c = Image.new('RGB', (W, H))
    w = W // 5 + 60
    slanted(
        c,
        [
            fallen('torv', w, 0.5, 0.3),
            fallen('elowen', w, 0.47, 0.26),
            Image.new('RGB', (w, H)),
            fallen('dain', w, 0.55, 0.3),
            fallen('sylra', w, 0.5, 0.28),
        ],
        gap=2,
    )
    # The one still up, wider than its share and lit.
    lit = ImageEnhance.Brightness(crop('ashvyn', 420, H, 0.52, 0.3)).enhance(1.25)
    mask = Image.new('L', (W, H), 0)
    x0, x1 = W / 2 - 165, W / 2 + 165
    ImageDraw.Draw(mask).polygon([(x0 + 23, 0), (x1 + 23, 0), (x1 - 23, H), (x0 - 23, H)], fill=255)
    layer = Image.new('RGB', (W, H))
    layer.paste(lit, (W // 2 - 210, 0))
    c.paste(layer, (0, 0), mask)
    c = edge(edge(c, x0, GOLD, width=5, glow=22), x1, GOLD, width=5, glow=22)
    return shaded(c)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for make in (team_takedowns, hunt, points, last_standing):
        path = os.path.join(OUT, f'{make.__name__}.webp')
        make().save(path, 'WEBP', quality=80, method=6)
        print(path, os.path.getsize(path))
