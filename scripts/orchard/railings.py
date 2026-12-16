"""Original Orchard balustrades, in Blender metres. Run anchors.mjs first."""

import json
import math
from collections import defaultdict
from pathlib import Path

import bpy
import numpy as np

WORK = Path("art_src/star-orchard").resolve()
records = json.loads((WORK / "anchors.json").read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0

# Polished bevels and recessed courses have different paints. The glTF
# keeps the paint per face corner, so gold never bleeds into a stone face.
INK, SHADOW, BLUE, SLATE, EDGE = "0e1c35", "182c49", "20406a", "32577c", "507692"
BRONZE, GOLD, LIT, GLINT = "825128", "bd8036", "edb95c", "ffe394"
GLASS, SKY = "1685c3", "6ee1fb"
colors = {
    key: tuple((c / 255.0) ** 2.2 for c in bytes.fromhex(key)) + (1.0,)
    for key in [INK, SHADOW, BLUE, SLATE, EDGE, BRONZE, GOLD, LIT, GLINT, GLASS, SKY]
}
AMBER = "ffec98"
colors[AMBER] = (1, 0.83, 0.31, 1)
TAU = math.tau
vec = np.array
distance = np.linalg.norm


class Stone:
    def __init__(self):
        self.vertices = []
        self.faces = []
        self.paint = []

    def section(self, points):
        start = len(self.vertices)
        self.vertices.extend(points)
        return list(range(start, len(self.vertices)))

    def face(self, ids, color):
        self.faces.append(ids)
        self.paint.append(color)

    def skin(self, rows, stripes, bottom, top):
        # All profiles are counterclockwise about the sweep axis. One skin
        # along each course, with no stacked sheets on its top or sides.
        self.face(rows[0][::-1], bottom)
        for j, (a, b) in enumerate(zip(rows, rows[1:])):
            for i in range(len(a)):
                self.face([a[i - 1], a[i], b[i], b[i - 1]], stripes(j, i))
        self.face(rows[-1], top)

    def link(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        if mesh.validate():
            raise ValueError(f"Invalid surface in {name}")
        attr = mesh.color_attributes.new(
            name="Enamel", type="BYTE_COLOR", domain="CORNER"
        )
        for face, color in zip(mesh.polygons, self.paint):
            for i in face.loop_indices:
                attr.data[i].color = colors[color]
        mesh.color_attributes.active_color = attr
        mesh.update()
        bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, mesh))


tiles = defaultdict(Stone)
sockets = []
bearings = []


def check_bearings():
    """Test the ends of each course against the inscribed section of the post."""
    for point, heights in bearings:
        p, _, rings, apothem = min(sockets, key=lambda row: math.dist(point, row[0]))
        depth = math.dist(p, point)
        for height in heights:
            radius = np.interp(height, *rings, left=0, right=0)
            assert depth + 0.001 < radius * apothem, (point, p, height, depth, radius)
    print("Checked", len(bearings), "bearings on", len(sockets), "posts")


def tile(center):
    return tiles[tuple(np.floor(vec(center) / 20).astype(int))]


def turned(center, courses, sides=8, fluted=False, socket=True):
    """Turn a single shaft, from plinth to finial. Courses are height/radius/paint."""
    # Check all runs together, including the landings shared with stairs.
    if socket:
        radius = max(r for _, r, _ in courses)
        for p, r, *_ in sockets:
            assert math.dist(center, p) > radius + r, (center, p)
        rings = tuple(zip(*[(z, r) for z, r, _ in courses]))
        apothem = math.cos(math.pi / 4 - 0.39 if fluted else math.pi / sides)
        sockets.append((center, radius, rings, apothem))
    piece = tile(center)
    rows = []
    previous = -math.inf
    for h, r, _ in courses:
        if h <= previous:
            raise ValueError("Non-monotone pillar")
        previous = h
        if fluted:
            # Slim vertical inlays are part of the shaft cross section.
            angles = [
                q * math.pi / 2 + d
                for q in range(4)
                for d in (-0.39, -0.050, 0.050, 0.39)
            ]
        else:
            angles = [(i + 0.5) * TAU / sides for i in range(sides)]
        rows.append(
            piece.section(
                [
                    (center[0] + r * math.cos(a), center[1] + r * math.sin(a), h)
                    for a in angles
                ]
            )
        )

    def stripe(j, i):
        if fluted and i % 4 == 2 and j in (4, 5, 6):
            return GOLD if j == 5 else LIT
        return courses[j][2]

    piece.skin(rows, stripe, INK, courses[-1][2])


def pier(center, floor, scale=1, crown=False, support=False):
    # A waisted pillar, integral collars, and a faceted lens.
    rings = [
        (-0.19, 0.31, SHADOW),
        (0.09, 0.31, SLATE),
        (0.16, 0.248, BRONZE),
        (0.19, 0.24, GOLD),
        (0.22, 0.212, BLUE),
        (0.60, 0.177, SLATE),
        (0.73, 0.222, BRONZE),
        (0.78, 0.261, GOLD),
        (0.83, 0.263, LIT),
        (0.865, 0.226, SHADOW),
        (0.91, 0.21, BLUE),
        (0.98, 0.169, LIT),
        (1.015, 0.147, GLASS if crown else SLATE),
        (1.13 if crown else 1.064, 0.14 if crown else 0.082, SKY if crown else EDGE),
    ]
    if crown:
        rings.append((1.29, 0.032, SKY))
    shaft = [(floor + h * scale, r * scale, c) for h, r, c in rings]
    if support:
        shaft = foundation(0.535) + shaft[1:]
    turned(center, shaft)


def spire(center, foot, neck, radius):
    s = radius
    turned(
        center,
        [
            (foot - 0.10, s * 1.30, SHADOW),
            (foot + 0.14, s * 1.30, SLATE),
            (foot + 0.33, s * 1.18, BRONZE),
            (foot + 0.43, s * 1.17, LIT),
            (foot + 0.49, s, BLUE),
            (foot + 0.81, s * 0.932, BLUE),
            (neck - 0.56, s * 0.75, BLUE),
            (neck - 0.37, s * 0.78, SLATE),
            (neck - 0.19, s * 0.92, GOLD),
            (neck - 0.09, s * 1.12, LIT),
            (neck, s * 1.12, BRONZE),
            (neck + 0.1, s * 0.87, BLUE),
            (neck + s * 0.6, s * 0.674, SHADOW),
            (neck + s * 1.33, s * 0.378, INK),
            (neck + s * 2.66, s * 0.094, GOLD),
            (neck + s * 3.13, s * 0.026, GLINT),
        ],
        fluted=True,
    )


def sweep(path, profiles, cap=SHADOW, check_ends=True):
    """Extrude a bevelled, left-right symmetric section along a straight or curved bay."""
    assert len(path) == len(profiles) >= 2
    if check_ends:
        for i in [0, -1]:
            bearings.append((path[i][0], [z for z, _, _ in profiles[i][1:-1]]))
    piece = tile(path[len(path) // 2][0])
    rows = []
    for (p, n, _), profile in zip(path, profiles):
        assert len(profile) == len(profiles[0]) >= 3
        assert all(a[0] < b[0] for a, b in zip(profile, profile[1:])), (p, profile)
        rows.append(
            piece.section(
                [
                    (*(p + n * width * sign), height)
                    for sign, outline in [(1, profile), (-1, profile[::-1])]
                    for height, width, _ in outline
                ]
            )
        )
    count = len(profiles[0])

    def stripe(_, i):
        if i == 0:
            return INK
        return profiles[0][min(i, 2 * count - i) - 1][2]

    piece.skin(rows, stripe, cap, cap)


def course(a, b, steps, trim_a, trim_b, pivot=None):
    """The end bearings sit just inside the column core, never on a visible skin."""
    if pivot is None:
        length = distance(b - a)
        if length < trim_a + trim_b + 0.05:
            raise ValueError(f"Bay too short at {a}, {b}")
        direction = (b - a) / length
        normal = vec([-direction[1], direction[0]])
        return [
            (a + direction * (trim_a + t * (length - trim_a - trim_b)), normal, t)
            for t in np.linspace(0, 1, steps + 1)
        ]
    radius = distance(a - pivot)
    start = math.atan2(*(a - pivot)[::-1])
    angle = math.remainder(math.atan2(*(b - pivot)[::-1]) - start, TAU)
    sign = math.copysign(1, angle)
    assert abs(angle) * radius > trim_a + trim_b
    points = []
    for t in np.linspace(0, 1, steps + 1):
        alpha = start + angle * t + sign * (trim_a * (1 - t) - trim_b * t) / radius
        unit = vec([math.cos(alpha), math.sin(alpha)])
        points.append((pivot + radius * unit, -sign * unit, t))
    return points


def balustrade(a, b, base, end=None, trim=(0.125, 0.125), pivot=None, scale=1):
    """One lower sill and a single arched upper rail with an inset brass fillet."""
    end = base if end is None else end
    n = 10 if pivot is not None else (6 if distance(a - b) < 2.5 else 8)
    path = course(a, b, n, *trim, pivot)
    sill, rail = [], []
    for _, _, t in path:
        h = (1 - t) * base + t * end
        u = 4 * t * (1 - t)
        rise = h + scale * 0.026 * u
        sill.append(
            [
                (h - (0.24 if end != base else 0.18), 0.185, SHADOW),
                (rise + 0.073, 0.18, BLUE),
                (rise + 0.13, 0.133, GOLD),
                (rise + 0.152, 0.128, SLATE),
                (rise + 0.19, 0.088, EDGE),
            ]
        )
        # Spandrels merge into the handrail rather than piercing it.
        arch = h + scale * (0.212 + 0.345 * u)
        top = h + scale * (0.827 - 0.059 * u)
        rail.append(
            [
                (arch, 0.066, BRONZE),
                (arch + 0.032, 0.096, LIT),
                (arch + 0.058, 0.096, BLUE),
                (top - 0.104, 0.086, SLATE),
                (top - 0.078, 0.131, GOLD),
                (top - 0.027, 0.12, LIT),
                (top, 0.075, LIT),
            ]
        )
    sweep(
        path if pivot is not None else path[:: n // 2],
        sill if pivot is not None else sill[:: n // 2],
    )
    sweep(path, rail)


class Run:
    """One socket per junction, including the last post of a returning curve."""

    def __init__(self, snap):
        self.snap = snap
        self.nodes = []
        self.links = []

    def add(self, p):
        for i, q in enumerate(self.nodes):
            if distance(p - q) < self.snap:
                self.nodes[i] = (q + p) * 0.5
                return i
        self.nodes.append(p)
        return len(self.nodes) - 1

    def link(self, a, b):
        i, j = self.add(vec(a)), self.add(vec(b))
        assert i != j and (i, j) not in self.links and (j, i) not in self.links, (
            i,
            j,
            a,
            b,
        )
        self.links.append((i, j))


edge_a, edge_b = vec(records["edges"]).transpose(1, 0, 2)
edge_delta = edge_b - edge_a
edge_len2 = np.sum(edge_delta**2, axis=1)


def on_kerb(point):
    # Old rails stood 30 to 41 cm outside the finished paving. Bed the
    # lower bevel in the horizontal edge, also on the inside of a bend.
    u = np.clip(np.sum((point - edge_a) * edge_delta, axis=1) / edge_len2, 0, 1)
    candidates = edge_a + edge_delta * u[:, None]
    nearest = candidates[np.argmin(distance(candidates - point, axis=1))]
    gap = distance(nearest - point)
    assert 0.04 < gap < 0.75, (point, gap)
    return nearest + (point - nearest) * (0.11 / gap)


PLAZA = vec([75.391305, 77.34783])


def foundation(footprint):
    """The pier comes up through the string course to meet its own parapet."""
    s = footprint
    return [
        (-4.42, 0.24 * s, INK),
        (-4.04, 0.74 * s, SHADOW),
        (-3.85, 0.88 * s, GOLD),
        (-3.76, 0.88 * s, BLUE),
        (-3.45, 0.81 * s, SHADOW),
        (-2.81, 0.69 * s, BLUE),
        (0.55, 0.82 * s, SLATE),
        (0.75, 1.0 * s, BRONZE),
        (0.86, 1.03 * s, GOLD),
        (0.94, 1.02 * s, SLATE),
        (1.24, 0.91 * s, BLUE),
        (1.32, 0.81 * s, SLATE),
    ]


def lantern(p):
    # The stone, the seat for the glass and the crown are one turned profile.
    rings = foundation(0.695) + [
        (1.45, 0.55, BLUE),
        (1.76, 0.55, SLATE),
        (1.85, 0.46, BRONZE),
        (1.92, 0.46, GOLD),
        (1.97, 0.38, BLUE),
        (2.77, 0.31, SLATE),
        (2.91, 0.37, GOLD),
        (2.97, 0.47, LIT),
        (3.04, 0.47, SHADOW),
        (3.15, 0.39, BLUE),
        (3.38, 0.615, GOLD),
        (3.47, 0.615, LIT),
        (3.52, 0.535, BRONZE),
        (3.56, 0.312, GLINT),
        (3.78, 0.384, AMBER),
        (4.11, 0.315, AMBER),
        (4.20, 0.32, GLINT),
        (4.24, 0.54, GOLD),
        (4.31, 0.545, LIT),
        (4.36, 0.448, BLUE),
        (4.62, 0.185, GOLD),
        (4.71, 0.19, LIT),
        (4.77, 0.112, GOLD),
        (4.96, 0.034, GLINT),
    ]
    turned(p, rings, 12)
    # The ribs are seated in the two lips, with clearance around the glass.
    for i in range(6):
        a = i * TAU / 6
        axis = vec([math.cos(a), math.sin(a)])
        q = p + axis * 0.46
        bearings.append((q, [3.48, 4.27]))
        path = course(q - axis * 0.042, q + axis * 0.042, 1, 0, 0)
        sweep(
            path,
            [
                [
                    (3.48, 0.052, BRONZE),
                    (3.61, 0.034, GOLD),
                    (4.13, 0.034, LIT),
                    (4.27, 0.05, GOLD),
                ]
            ]
            * 2,
            GOLD,
            check_ends=False,
        )


def drum():
    # The limestone cap starts at z=1.50. Its supporting drum is continuous
    # right up to the bearing, including the two rolled edge bands.
    turned(
        PLAZA,
        [
            (-3.80, 13.4, INK),
            (-3.31, 14.06, BLUE),
            (-3.18, 14.29, SLATE),
            (-3.04, 14.34, BRONZE),
            (-2.97, 14.34, GOLD),
            (-2.91, 14.28, SHADOW),
            (-2.67, 14.13, BLUE),
            (0.65, 14.26, SLATE),
            (0.83, 14.43, BRONZE),
            (0.96, 14.49, GOLD),
            (1.035, 14.49, BLUE),
            (1.33, 14.55, SLATE),
            (1.41, 14.58, EDGE),
            (1.52, 14.46, SLATE),
        ],
        128,
        socket=False,
    )


def vault(key, run):
    # Each side can start at a different distance from the bank. Sweep
    # the complete vault through corresponding stations on both sides.
    ends = [
        p for i, p in enumerate(run.nodes) if sum(i in link for link in run.links) == 1
    ]
    assert len(ends) == 4
    a, b, c, d = ends
    direction = (b - a) / distance(b - a)
    if np.dot(d - c, direction) < 0:
        c, d = d, c
    normal = vec([-direction[1], direction[0]])
    if np.dot(a - c, normal) < 0:
        a, b, c, d = c, d, a, b
    assert min(distance(b - a), distance(d - c)) > 8
    # Hide the crown under the walking surface. Both outer arch margins
    # and the soffit are faces of this skin, including the gold fillet.
    path = []
    courses = []
    for t in np.linspace(0, 1, 25):
        left = a + (b - a) * t
        right = c + (d - c) * t
        half = np.dot(left - right, normal) * 0.5
        assert half > 1.5
        path.append(((left + right) * 0.5, (left - right) / (half * 2), t))
        u = 4 * t * (1 - t)
        h = -3.19 + 3.46 * u**0.80
        courses.append(
            [
                (h, half - 0.16, SHADOW),
                (h + 0.115, half, BRONZE),
                (h + 0.185, half + 0.028, GOLD),
                (h + 0.253, half + 0.028, LIT),
                (h + 0.304, half - 0.024, BLUE),
                (0.925, half - 0.038, SLATE),
                (1.04, half + 0.006, GOLD),
                (1.09, half + 0.006, BLUE),
                (1.298, half + 0.06, SLATE),
                (1.415, half, SHADOW),
            ]
        )
    for i in [0, -1]:
        p, n, _ = path[i]
        for sign in [-1, 1]:
            for h, width, _ in courses[i]:
                bearings.append((p + sign * n * width, [h]))
    sweep(path, courses, check_ends=False)
    print("Vault", key, "clear span", round(min(distance(b - a), distance(d - c)), 2))


def deck_sockets(key, run):
    # Complete the missing last bay over the north bank. Its landing is
    # reached from the end of the bridge, across the full width of the deck.
    if key == 67:
        a, b = run.nodes[-2:]
        run.links.append((len(run.nodes) - 1, len(run.nodes)))
        run.nodes.append(b + (b - a))
    run.nodes = [on_kerb(p) for p in run.nodes]
    for i, p in enumerate(run.nodes):
        adjacent = [j if i == k else k for j, k in run.links if i in (j, k)]
        if len(adjacent) != 1:
            continue
        away = p - run.nodes[adjacent[0]]
        away /= distance(away)
        # Extend the short final bay to the actual edge of the disc.
        if key in (65, 66) and distance(p - PLAZA) < 17:
            p += away * 1.12
        if key in (67, 68):
            p += away * 0.50
        if key in (65, 66) and distance(p - PLAZA) > 25:
            p += away * 0.45
    vault(key, run)


def low_runs(key):
    lane = key == 75
    run = Run(0.94 if lane else 0.38)
    spikes = []
    for r in records[str(key)]:
        # Discard one redundant 64 cm return at a bend, shorter than the socket spacing.
        if abs(r["high"] - (1.71 if lane else 1.84)) < 0.015 and r["length"] > run.snap:
            run.link(r["start"], r["end"])
        if lane and abs(r["high"] - 2.90) < 0.015:
            spikes.append(vec(r["center"]))
    # A tall cippus replaces the middle of a bay. Split the handrail at
    # its socket instead of running the gold bar through the ornament.
    tall = set()
    for pos in spikes:

        def separation(pair):
            a, b = (run.nodes[i] for i in pair)
            u = np.clip(np.dot(b - a, pos - a) / np.dot(b - a, b - a), 0, 1)
            return distance(a + u * (b - a) - pos)

        i, j = min(run.links, key=separation)
        assert separation((i, j)) < 0.4
        if min(distance(pos - run.nodes[t]) for t in (i, j)) < 0.9:
            tall.add(min((i, j), key=lambda t: distance(pos - run.nodes[t])))
        else:
            run.links.remove((i, j))
            k = len(run.nodes)
            run.nodes.append(pos)
            run.links.extend([(i, k), (k, j)])
            tall.add(k)
    if lane:
        run.nodes = [on_kerb(p) for p in run.nodes]
    else:
        deck_sockets(key, run)
    for i, p in enumerate(run.nodes):
        if i in tall:
            spire(p, 0.10, 3.47, 0.40)
        else:
            end = sum(i in pair for pair in run.links) == 1
            pier(p, 1.51, 1.07 if end else 1, end, support=end and not lane)
    for i, j in run.links:
        balustrade(
            run.nodes[i],
            run.nodes[j],
            1.51,
            trim=tuple(0.28 if k in tall else 0.132 for k in (i, j)),
        )
    print(
        "Run", key, len(run.nodes), "posts", len(run.links), "bays", len(tall), "cippi"
    )


def circle(center, radius, degree):
    a = math.radians(degree)
    return center + radius * vec([math.cos(a), math.sin(a)])


def curved_runs():
    # Keep the fan steps open on the two objective terraces.
    for center, start in [
        (vec([0.1317, 146.7403]), 5.8),
        (vec([149.477, 6.912]), 185.8),
    ]:
        arc = [circle(center, 15.82, start + 13 * i) for i in range(21)]
        for i, p in enumerate(arc):
            pier(p, 3.3, 1.24 if i % 5 == 0 else 1.07, i % 5 == 0)
        for a, b in zip(arc, arc[1:]):
            balustrade(a, b, 3.3, pivot=center, scale=1.13)
    drum()
    center = PLAZA
    for angles in [[75, 90, 105, 120], [165, 180], [-105, -90, -75, -60], [-15, 0]]:
        arc = [circle(center, 14.54, angle) for angle in angles]
        for p, angle in zip(arc, angles):
            if angle % 90:
                pier(p, 1.625, scale=1.09, crown=True, support=True)
            else:
                lantern(p)
        for i, (a, b) in enumerate(zip(arc, arc[1:])):
            trim = tuple(
                0.245 if angle % 90 == 0 else 0.13 for angle in angles[i : i + 2]
            )
            balustrade(a, b, 1.625, pivot=center, trim=trim, scale=1.09)


def stairs():
    for key, pivot in [
        (209, vec([13.69565, 21.13043])),
        (214, vec([135.913, 132.522])),
    ]:
        arc = [
            vec(r["center"])
            for r in records[str(key)]
            if r["length"] < 0.8 and r["high"] > 4.7
        ]
        assert len(arc) == 9
        for i, p in enumerate(arc):
            pier(p, 3.82, 1.19, i % 2 == 0)
        for a, b in zip(arc, arc[1:]):
            balustrade(a, b, 3.82, pivot=pivot, scale=1.2)
        # Match lower and upper sockets by the stair direction. The two
        # outer landings share their end posts with the half-circle.
        feet = [
            vec(r["center"])
            for r in records[str(key + 2)]
            if abs(r["high"] - 2.47) < 0.01
        ]
        heads = [
            vec(r["center"])
            for r in records[str(key + 2)]
            if abs(r["high"] - 4.66) < 0.01
        ]
        assert len(feet) == len(heads) == 4
        for a in feet:
            b = min(heads, key=lambda p: distance(p - a))
            assert abs(distance(a - b) - 5.56) < 0.05
            pier(a, 1.63, 1.07, True)
            landing = min(arc, key=lambda p: distance(p - b))
            if distance(landing - b) < 0.35:
                b = landing
            else:
                pier(b, 3.82, 1.13, True)
            balustrade(a, b, 1.63, end=3.82, scale=1.07)


def seal(a, b, h, width):
    # A chamfered four-point inlay on each face of the solid arches.
    mid = (a + b) / 2
    tangent = (b - a) / distance(b - a)
    stone = tile(mid)
    for sign in (-1, 1):
        across = sign * tangent
        normal = vec([-across[1], across[0]])
        rings = []
        for depth, scale in [(-0.018, 1), (0.047, 0.9), (0.07, 0.61), (0.105, 0.35)]:
            rings.append(
                stone.section(
                    [
                        (
                            *(mid + normal * (width + depth) + across * x * scale),
                            h + z * scale,
                        )
                        for x, z in [
                            (0, 0.75),
                            (0.105, 0.13),
                            (0.44, 0),
                            (0.105, -0.13),
                            (0, -0.75),
                            (-0.105, -0.13),
                            (-0.44, 0),
                            (-0.105, 0.13),
                        ]
                    ]
                )
            )
        stone.skin(rings, lambda j, i: (BRONZE, LIT, GOLD)[j], INK, GLASS)


def wall_bay(a, b, radius, base, height, solid):
    bearing = radius * 0.48
    path = course(a, b, 10, bearing, bearing)
    foot = base - 1.09
    profiles = []
    width = radius * 0.55
    for _, _, t in path:
        # A raised centre and a return at the springing of the arch.
        u = 1 - abs(2 * t - 1)
        arch = base + 0.43 + (height - base - 1.10) * (u * (1.55 - 0.55 * u)) ** 0.61
        top = height - 0.18 * 4 * t * (1 - t) if solid else arch + 0.31
        profile = (
            [
                (foot, width * 1.16, SHADOW),
                (base, width * 1.16, SLATE),
                (base + 0.085, width, INK),
            ]
            if solid
            else []
        )
        profile.extend(
            [
                (arch - 0.14, width, BRONZE),
                (arch - 0.095, width + 0.04, GOLD),
                (arch - 0.044, width + 0.04, LIT),
                (arch, width, BLUE),
                (top - 0.205, width, SLATE),
                (top - 0.14, width + 0.077, GOLD),
                (top - 0.09, width + 0.077, LIT),
                (top - 0.046, width + 0.045, EDGE),
                (top, width - 0.015, SLATE),
            ]
        )
        profiles.append(profile)
    sweep(path, profiles)
    if not solid:
        # Leave daylight through the openwork but keep a single foot course.
        sweep(
            [path[0], path[-1]],
            [
                [
                    (foot, width * 1.24, SHADOW),
                    (base, width * 1.24, SLATE),
                    (base + 0.08, width, EDGE),
                ]
            ]
            * 2,
        )
    else:
        seal(a, b, base + 0.5 * (height - base - 0.65), width)


def walls(key):
    forest = key == 74
    pieces = records[str(key)]
    radius = 0.43 if forest else 0.66
    base = 1.08 if forest else 0.80
    foot = 0.07 if forest else -0.2
    nodes = [
        (vec(r["center"]), r["high"] + 0.22)
        for r in pieces
        if abs(r["low"] - (0.78 if forest else 0.50)) < 0.025
    ]
    caps = [r for r in pieces if r["low"] > 4.5]
    spans = [
        r for r in pieces if r["high"] < 1.12 and r["length"] > (1.9 if forest else 4)
    ]

    def socket(p):
        near = min(nodes, key=lambda node: distance(p - node[0]))
        if distance(p - near[0]) < 0.5:
            return near[0]
        # At a broken end there is no surviving pier.
        nodes.append((p, 5.55))
        return p

    count = 0
    for span in spans:
        a, b = (socket(vec(span[k])) for k in ("start", "end"))
        center = vec(span["center"])
        cap = min(caps, key=lambda r: distance(r["center"] - center))
        solid = distance(cap["center"] - center) < 0.5
        count += int(solid)
        height = cap["high"] if solid else (5.00 if forest else 5.38)
        wall_bay(a, b, radius, base, height, solid)
    assert count == len(caps), (key, count, len(caps))
    for p, h in nodes:
        spire(p, foot, h, radius)
    print("Run", key, len(nodes), "posts", len(spans), "arches", count, "solid")


def rear_arcades():
    # Replace the rear panels and their separate finials. Keep the four
    # stone steps at their exported heights. One bay frames the orrery.
    for center, start in [
        (vec([13.69565, 21.13043]), 126.5),
        (vec([135.913, 132.522]), 306.5),
    ]:
        points = [circle(center, 15.32, start + i * 14.835) for i in range(10)]
        for i, p in enumerate(points):
            h = 9.91 if i % 3 == 0 else 8.11
            s = 0.73 if i % 3 == 0 else 0.565
            turned(
                p,
                [
                    (1.38, s * 1.22, SHADOW),
                    (2.43, s * 1.22, SLATE),
                    (2.61, s, BRONZE),
                    (2.68, s, LIT),
                    (2.77, s * 0.94, BLUE),
                    (h - 0.35, s * 0.74, SLATE),
                    (h - 0.24, s * 0.89, GOLD),
                    (h - 0.13, s, GLINT),
                    (h, s, BLUE),
                    (h + 0.49, s * 0.68, SHADOW),
                    (h + 1.84, s * 0.127, GOLD),
                    (h + 2.18, s * 0.06, GLINT),
                ],
                10,
            )
        for i, (a, b) in enumerate(zip(points, points[1:])):
            path = course(a, b, 10, 0.23, 0.23, center)
            profiles = []
            for _, _, t in path:
                y = 3.12 + 3.26 * (1 - abs(t * 2 - 1) ** 1.46) ** 0.68
                top = 7.48 - 0.37 * 4 * t * (1 - t)
                profile = (
                    [(1.48, 0.384, BLUE), (2.53, 0.384, SLATE), (2.7, 0.3, INK)]
                    if i != 6
                    else []
                )
                profile.extend(
                    [
                        (y - 0.11, 0.3, GOLD),
                        (y - 0.04, 0.346, LIT),
                        (y, 0.28, BLUE),
                        (top - 0.26, 0.28, SLATE),
                        (top - 0.16, 0.374, GOLD),
                        (top - 0.088, 0.374, LIT),
                        (top, 0.297, EDGE),
                    ]
                )
                profiles.append(profile)
            sweep(path, profiles)
        # Close the joint between the sanctum's three stairs and the disc.
        turned(
            center,
            [
                (1.68, 3.35, BLUE),
                (1.81, 3.35, SLATE),
                (1.865, 3.29, GOLD),
                (1.928, 3.237, LIT),
            ],
            64,
            socket=False,
        )


for key in [65, 66, 67, 68, 250, 251, 75]:
    low_runs(key)
curved_runs()
stairs()
walls(73)
walls(74)
rear_arcades()
assert len(sockets) == 499, len(sockets)
check_bearings()
for (x, y), mesh in sorted(tiles.items()):
    mesh.link(f"Balustrade_{x}_{y}")
print(sum(len(s.vertices) for s in tiles.values()), "vertices")
bpy.ops.wm.save_as_mainfile(filepath=str(WORK / "Railings.blend"), compress=True)
bpy.ops.export_scene.gltf(
    filepath=str(WORK / "railings.glb"),
    export_format="GLB",
    export_yup=True,
    export_normals=False,
    export_vertex_color="ACTIVE",
    export_materials="NONE",
    export_animations=False,
)
