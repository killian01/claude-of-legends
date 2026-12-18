"""Original Orchard balustrades, in Blender metres. Run anchors.mjs first."""

import json
import math
import sys
from collections import defaultdict
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ironwork as iron  # noqa: E402

WORK = Path("art_src/star-orchard").resolve()
records = json.loads((WORK / "anchors.json").read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0

# Corner colours travel with the mesh through quantization. Reserve bright
# cyan for the eight jets. All surrounding fittings share the rail palette.
INK, SHADOW, STONE, SLATE, EDGE = (
    iron.BLACK,
    iron.BASALT,
    iron.ROCK,
    "394857",
    iron.STEEL,
)
GLASS, SKY = "1685c3", "6ee1fb"
colors = {
    key: tuple((c / 255.0) ** 2.2 for c in bytes.fromhex(key)) + (1.0,)
    for key in [SLATE, GLASS, SKY, *iron.PALETTE]
}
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
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


tiles = defaultdict(Stone)
fittings = defaultdict(list)
sockets = []
bearings = []
# Ground footprints in simulation metres. A zero-length segment is a pier.
footprints = []


def footing(a, b, half_width):
    footprints.append([round(float(f), 3) for f in (*a, *b, half_width)])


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


def register(center, courses, apothem):
    # Check all runs together, including the landings shared with stairs.
    radius = max(r for _, r, _ in courses)
    for p, r, *_ in sockets:
        assert math.dist(center, p) > radius + r, (center, p)
    rings = tuple(zip(*[(z, r) for z, r, _ in courses]))
    sockets.append((center, radius, rings, apothem))


def turned(center, courses, sides=8, socket=True):
    """Turn a single shaft, from plinth to finial. Courses are height/radius/paint."""
    if socket:
        register(center, courses, math.cos(math.pi / sides))
    piece = tile(center)
    assert all(a[0] < b[0] for a, b in zip(courses, courses[1:]))
    angles = [(i + 0.5) * TAU / sides for i in range(sides)]
    rows = [
        piece.section(
            [
                (center[0] + r * math.cos(a), center[1] + r * math.sin(a), h)
                for a in angles
            ]
        )
        for h, r, _ in courses
    ]
    piece.skin(rows, lambda j, i: courses[j][2], INK, courses[-1][2])


def fitting(kind, p, z, axis, scale):
    fittings[kind].append((p, z, math.atan2(axis[1], axis[0]), scale))


def pier(center, floor, axis, scale=1, support=False):
    shaft = [(floor + h * scale, r * scale, c) for h, r, c in iron.POST]
    if support:
        base = foundation(0.535) + [(1.465, 0.372, SHADOW), (1.56, 0.305, SLATE)]
        turned(center, base, socket=False)
        shaft = base + shaft[1:]
    register(center, shaft, math.cos(math.pi / 8))
    fitting("Post", center, floor, axis, scale)


def pillar(center, courses, axis):
    """Fold four continuous armour plates around a recessed core."""
    register(center, courses, 0.79)
    piece = tile(center)
    unit = axis / distance(axis)
    normal = vec([-unit[1], unit[0]])
    section = []
    for _ in range(4):
        for x, y in [
            (-0.52, -0.858),
            (-0.393, -0.858),
            (-0.302, -0.79),
            (0.302, -0.79),
            (0.393, -0.858),
            (0.52, -0.858),
        ]:
            section.append(unit * x + normal * y)
        unit, normal = normal, -unit
    rings = [
        piece.section([(*(center + d * r), z) for d in section]) for z, r, _ in courses
    ]

    def stripe(j, i):
        color = courses[j][2]
        if color == STONE:
            return (SLATE, iron.STEEL, iron.IRON, iron.BASALT, iron.IRON, iron.STEEL)[
                i % 6
            ]
        return color

    piece.skin(rings, stripe, iron.BLACK, iron.IRON)


def buttress(center, foot, neck, radius, axis):
    # The wide foot and the shoulders take the wall loads. Keep a full
    # bearing through the waist where a handrail can arrive from either side.
    s = radius
    pillar(
        center,
        [
            (foot - 0.1, 1.30 * s, iron.BLACK),
            (foot + 0.28, 1.30 * s, SLATE),
            (foot + 0.44, 1.225 * s, iron.STEEL),
            (foot + 0.49, 1.205 * s, iron.COPPER),
            (foot + 0.7, 1.14 * s, iron.IRON),
            (foot + 1.06, 1.015 * s, STONE),
            (neck - 0.865, 0.959 * s, iron.BLACK),
            (neck - 0.723, 1.065 * s, iron.STEEL),
            (neck - 0.647, 1.15 * s, SLATE),
            (neck - 0.308, 1.21 * s, iron.COPPER),
            (neck - 0.267, 1.216 * s, iron.BLACK),
            (neck - 0.185, 1.266 * s, iron.IRON),
            (neck - 0.091, 1.266 * s, iron.STEEL),
            (neck, 1.05 * s, iron.IRON),
        ],
        axis,
    )
    fitting("Finial", center, neck, axis, s)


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


def balustrade(a, b, base, end=None, trim=(0.098, 0.098), pivot=None, scale=1):
    """Two continuous rails with vertical pickets, including on stair flights."""
    rise = 0 if end is None else end - base
    path = course(a, b, 8 if pivot is not None else 1, *trim, pivot)
    for section in (iron.SILL, iron.RAIL):
        profiles = [
            [(base + rise * t + h * scale, w * scale, c) for h, w, c in section]
            for _, _, t in path
        ]
        sweep(path, profiles, cap=iron.BLACK)
    # Keep one tall spear centred even on the short returns. Allow for
    # the extra breadth of a stone pier at a junction.
    gap = distance(b - a) - sum(trim)
    if gap < 2:
        count = 1 if gap < 1.4 else 3
    else:
        count = 2 * max(1, round((gap - 0.33) / 1.07)) + 1
    stations = course(a, b, count + 1, trim[0] + 0.08, trim[1] + 0.08, pivot)
    for i, (p, n, t) in enumerate(stations[1:-1]):
        kind = "Pike" if (i - count // 2) % 2 == 0 else "Tooth"
        fitting(kind, p, base + rise * t, vec([n[1], -n[0]]), scale)


def crowned_wall(path, profiles, clearance):
    """Sweep the wall and its iron coping together, then seat the sockets in it."""
    for profile in profiles:
        z = profile[-1][0]
        profile.extend(
            [
                (z + 0.009, 0.173, iron.BLACK),
                (z + 0.073, 0.166, iron.STEEL),
                (z + 0.098, 0.128, iron.IRON),
            ]
        )
    sweep(path, profiles)
    # Interpolate along the piecewise-linear crest, including its dips
    # and the cut shoulders of the open forest lintels.
    points = [p for p, _, _ in path]
    heights = [section[-1][0] for section in profiles]
    lengths = np.cumsum([0, *(distance(b - a) for a, b in zip(points, points[1:]))])
    length = lengths[-1]
    count = 1 + max(0, int((length - 2 * clearance) / 0.8))
    for i in range(count):
        x = (
            length / 2
            if count == 1
            else clearance + (length - 2 * clearance) * i / (count - 1)
        )
        j = np.searchsorted(lengths, x)
        direction = points[j] - points[j - 1]
        p = points[j - 1] + direction * (
            (x - lengths[j - 1]) / (lengths[j] - lengths[j - 1])
        )
        h = np.interp(x, lengths, heights)
        scale = 0.8 if min(i, count - 1 - i) % 2 else 1.05
        fitting("Crest", p, h - 0.017, direction, scale)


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
        (-3.85, 0.88 * s, iron.COPPER),
        (-3.76, 0.88 * s, STONE),
        (-3.45, 0.81 * s, SHADOW),
        (-2.81, 0.69 * s, STONE),
        (0.55, 0.82 * s, SLATE),
        (0.75, 1.0 * s, iron.DARK),
        (0.86, 1.03 * s, iron.COPPER),
        (0.94, 1.02 * s, SLATE),
        (1.24, 0.91 * s, STONE),
        (1.32, 0.81 * s, SLATE),
    ]


def lantern(p):
    # Squat fluted support keyed into the drum. The cage is shared with
    # the garden sentries and is seated just below the cap.
    axis = tangent(PLAZA, p)
    rings = foundation(0.695) + [
        (1.51, 0.606, iron.IRON),
        (1.786, 0.604, iron.STEEL),
        (1.87, 0.509, iron.COPPER),
        (1.932, 0.496, iron.BLACK),
        (2.115, 0.446, STONE),
        (2.592, 0.412, iron.IRON),
        (2.81, 0.59, iron.STEEL),
        (2.866, 0.618, iron.BLACK),
        (2.952, 0.674, iron.IRON),
        (3.029, 0.674, iron.STEEL),
        (3.085, 0.572, iron.BLACK),
    ]
    pillar(p, rings, axis)
    fitting("Lantern", p, 3.073, axis, 1)


def drum():
    # The limestone cap starts at z=1.50. Its supporting drum is continuous
    # right up to the bearing, including the two rolled edge bands.
    turned(
        PLAZA,
        [
            (-3.80, 13.4, INK),
            (-3.31, 14.06, STONE),
            (-3.18, 14.29, SLATE),
            (-3.04, 14.34, iron.DARK),
            (-2.97, 14.34, iron.COPPER),
            (-2.91, 14.28, SHADOW),
            (-2.67, 14.13, STONE),
            (0.65, 14.26, SLATE),
            (0.83, 14.43, iron.DARK),
            (0.96, 14.49, iron.COPPER),
            (1.035, 14.49, STONE),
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
    # and the soffit are faces of this skin, including the copper fillet.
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
                (h + 0.115, half, iron.DARK),
                (h + 0.185, half + 0.028, iron.COPPER),
                (h + 0.253, half + 0.028, iron.STEEL),
                (h + 0.304, half - 0.024, STONE),
                (0.925, half - 0.038, SLATE),
                (1.04, half + 0.006, iron.COPPER),
                (1.09, half + 0.006, STONE),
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
    # its socket instead of running the rail through the ornament.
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
        other = next(j if i == k else k for j, k in run.links if i in (j, k))
        if i in tall:
            buttress(p, 0.10, 3.47, 0.40, run.nodes[other] - p)
        else:
            end = sum(i in pair for pair in run.links) == 1
            pier(
                p,
                1.51,
                run.nodes[other] - p,
                1.07 if end else 1,
                support=end and not lane,
            )
    for i, j in run.links:
        balustrade(
            run.nodes[i],
            run.nodes[j],
            1.51,
            trim=tuple(0.28 if k in tall else 0.098 for k in (i, j)),
        )
    print(
        "Run", key, len(run.nodes), "posts", len(run.links), "bays", len(tall), "cippi"
    )


def circle(center, radius, degree):
    a = math.radians(degree)
    return center + radius * vec([math.cos(a), math.sin(a)])


def tangent(center, p):
    return vec([center[1] - p[1], p[0] - center[0]])


def curved_runs():
    # Keep the fan steps open on the two objective terraces.
    for center, start in [
        (vec([0.1317, 146.7403]), 5.8),
        (vec([149.477, 6.912]), 185.8),
    ]:
        arc = [circle(center, 15.82, start + 13 * i) for i in range(21)]
        for i, p in enumerate(arc):
            pier(p, 3.3, tangent(center, p), 1.02 if i % 5 == 0 else 0.9)
        for a, b in zip(arc, arc[1:]):
            balustrade(a, b, 3.3, pivot=center, scale=0.9)
    drum()
    center = PLAZA
    for angles in [[75, 90, 105, 120], [165, 180], [-105, -90, -75, -60], [-15, 0]]:
        arc = [circle(center, 14.54, angle) for angle in angles]
        for p, angle in zip(arc, angles):
            if angle % 90:
                pier(p, 1.625, tangent(center, p), 0.96, support=True)
            else:
                lantern(p)
        for i, (a, b) in enumerate(zip(arc, arc[1:])):
            trim = tuple(
                0.245 if angle % 90 == 0 else 0.098 for angle in angles[i : i + 2]
            )
            balustrade(a, b, 1.625, pivot=center, trim=trim, scale=0.92)


def court_offset(team):
    shift = records["courts"][team]
    return vec([shift["x"], shift["z"]])


def stair_cheek(a, b, pivot, inner):
    """Carry the rail to ground where the stone treads stop short of it."""
    axis = (b - a) / distance(b - a)
    normal = vec([axis[1], -axis[0]])
    radial = normal if (b - pivot) @ normal > 0 else -normal
    centre = b - radial * 0.095 if inner else b
    courses = [
        (1.51, 0.568, SHADOW),
        (1.77, 0.568, SLATE),
        (1.89, 0.519, iron.DARK),
        (1.942, 0.51, iron.COPPER),
        (1.98, 0.461, STONE),
        (3.415, 0.435, SHADOW),
        (3.52, 0.484, iron.DARK),
        (3.58, 0.51, iron.STEEL),
        (3.616, 0.521, SLATE),
        (3.73, 0.521, EDGE),
        (3.792, 0.46, STONE),
    ]
    turned(centre, courses, sides=12, socket=False)
    path = course(a, b, 2, 0.125, 0.125)
    profiles = []
    for _, _, t in path:
        h = 1.63 + 2.19 * t
        profiles.append(
            [
                (1.455, 0.22, STONE),
                (h - 0.142, 0.22, SLATE),
                (h - 0.089, 0.24, EDGE),
                (h - 0.043, 0.24, SLATE),
                (h - 0.024, 0.176, SHADOW),
            ]
        )
    sweep(path, profiles, check_ends=False)
    return centre, tuple(zip(*[(z, r) for z, r, _ in courses]))


def terrace_rim(pivot, axis, supports):
    """Return both mouldings into the stair piers around the fountain."""
    normal = vec([axis[1], -axis[0]])
    path = []
    for angle in np.linspace(0, math.pi, 65):
        u = normal * math.cos(angle) + axis * math.sin(angle)
        path.append((pivot + u * 7.06, -u, angle))
    for section in [
        [
            (1.51, 0.197, SHADOW),
            (1.71, 0.197, SLATE),
            (1.78, 0.18, iron.DARK),
            (1.836, 0.176, iron.COPPER),
            (1.887, 0.131, STONE),
            (1.934, 0.04, SHADOW),
        ],
        [
            (3.49, 0.041, SHADOW),
            (3.554, 0.129, iron.DARK),
            (3.58, 0.169, iron.STEEL),
            (3.616, 0.18, SLATE),
            (3.716, 0.18, EDGE),
            (3.753, 0.081, STONE),
        ],
    ]:
        for p, n, _ in (path[0], path[-1]):
            centre, rings = min(supports, key=lambda pier: distance(p - pier[0]))
            for h, width, _ in section:
                radius = np.interp(h, *rings, left=0, right=0)
                for edge in (-width, width):
                    assert distance(p + n * edge - centre) < radius * math.cos(
                        math.pi / 12
                    )
        sweep(path, [section] * len(path), check_ends=False)
    # Continue the dark shoe between the stair heads, just inside the
    # limestone lip. The upper course of the skirt below faces the fountain.
    shoe = [(p - 0.23 * n, n, t) for p, n, t in path]
    profile = [
        (3.68, 0.145, iron.BLACK),
        (3.836, 0.145, iron.IRON),
        (3.865, 0.128, iron.COPPER),
        (3.882, 0.121, iron.STEEL),
        (3.921, 0.083, iron.IRON),
    ]
    sweep(shoe, [profile] * len(shoe), cap=iron.BLACK)
    for p, n, _ in shoe[2:-1:2]:
        fitting("Crest", p, 3.902, vec([n[1], -n[0]]), 0.7)


def stairs():
    for key, pivot in [
        (209, vec([13.69565, 21.13043])),
        (214, vec([135.913, 132.522])),
    ]:
        shift = court_offset(0 if key == 209 else 1)
        pivot += shift
        arc = [
            vec(r["center"]) + shift
            for r in records[str(key)]
            if r["length"] < 0.8 and r["high"] > 4.7
        ]
        assert len(arc) == 9
        for p in arc:
            pier(p, 3.82, tangent(pivot, p), 0.83)
        for a, b in zip(arc, arc[1:]):
            balustrade(a, b, 3.82, pivot=pivot, scale=0.8)
        # Match lower and upper sockets by the stair direction. The two
        # outer landings share their end posts with the half-circle.
        feet = [
            vec(r["center"]) + shift
            for r in records[str(key + 2)]
            if abs(r["high"] - 2.47) < 0.01
        ]
        heads = [
            vec(r["center"]) + shift
            for r in records[str(key + 2)]
            if abs(r["high"] - 4.66) < 0.01
        ]
        assert len(feet) == len(heads) == 4
        direction = vec([0.0, 0.0])
        supports = []
        for a in feet:
            b = min(heads, key=lambda p: distance(p - a))
            assert abs(distance(a - b) - 5.56) < 0.05
            pier(a, 1.63, b - a, 0.81)
            landing = min(arc, key=lambda p: distance(p - b))
            outer = distance(landing - b) < 0.35
            if outer:
                b = landing
            else:
                pier(b, 3.82, b - a, 0.83)
            support = stair_cheek(a, b, pivot, inner=not outer)
            if not outer:
                direction += b - a
                supports.append(support)
            balustrade(a, b, 1.63, end=3.82, scale=0.8)
        assert len(supports) == 2
        axis = direction / distance(direction)
        terrace_rim(pivot, axis, supports)


def shield(a, b, h, width, scale=1):
    """A folded kite plate on either face, set into the centre of the web."""
    mid = (a + b) / 2
    tangent = (b - a) / distance(b - a)
    stone = tile(mid)
    for sign in (-1, 1):
        across = sign * tangent
        normal = vec([-across[1], across[0]])
        rings = []
        for depth, s in [(-0.042, 1), (0.063, 1), (0.116, 0.814), (0.128, 0.723)]:
            rings.append(
                stone.section(
                    [
                        (
                            *(
                                mid
                                + normal * (width + depth * scale)
                                + across * x * scale * s
                            ),
                            h + z * scale * s,
                        )
                        for x, z in [
                            (0, 0.774),
                            (0.469, 0.509),
                            (0.371, -0.282),
                            (0, -0.851),
                            (-0.371, -0.282),
                            (-0.469, 0.509),
                        ]
                    ]
                )
            )
        stone.skin(
            rings,
            lambda j, i: (iron.BLACK, iron.STEEL, iron.COPPER)[j],
            iron.BLACK,
            iron.ROCK,
        )
        # Embossed ridge with a deliberately narrow glint along one bevel.
        rim = stone.section(
            [
                (
                    *(mid + normal * (width + 0.126 * scale) + across * x * scale),
                    h + z * scale,
                )
                for x, z in [(0, 0.52), (0.175, 0.158), (0, -0.57), (-0.175, 0.158)]
            ]
        )
        peak = stone.section(
            [(*(mid + normal * (width + 0.281 * scale)), h + 0.057 * scale)]
        )[0]
        for i, col in enumerate((iron.EDGE, iron.IRON, iron.BLACK, iron.STEEL)):
            stone.face([rim[i - 1], rim[i], peak], col)


def lintel(path, base, height, width, solid):
    """An armoured beam with a flat soffit and two cut-back haunches."""
    profiles = []
    for _, _, t in path:
        # Flat through the centre, chamfered only at the two shoulders.
        u = min(t, 1 - t)
        drop = max(0, 1 - 4 * u)
        top = height - 0.094 + 0.094 * drop
        bottom = top - 0.856 - min(1.38, (height - base - 1.42) * 0.65) * drop
        w = width
        profile = (
            [
                (base - 1.09, w * 1.24, iron.BASALT),
                (base - 0.14, w * 1.24, SLATE),
                (base + 0.048, w * 1.19, iron.STEEL),
                (base + 0.144, w * 1.025, iron.BLACK),
                (base + 0.317, w * 0.948, STONE),
            ]
            if solid
            else []
        )
        profile.extend(
            [
                (bottom, w * 0.951, iron.BLACK),
                (bottom + 0.092, w + 0.064, iron.STEEL),
                (bottom + 0.156, w + 0.064, iron.IRON),
                (bottom + 0.214, w - 0.021, iron.ROCK),
                (top - 0.258, w - 0.021, iron.BLACK),
                (top - 0.19, w + 0.082, iron.IRON),
                (top - 0.091, w + 0.082, iron.STEEL),
                (top - 0.047, w + 0.047, iron.COPPER),
                (top, w + 0.041, SLATE),
            ]
        )
        profiles.append(profile)
    return profiles


def wall_bay(a, b, radius, base, height, solid):
    path = course(a, b, 8, radius * 0.48, radius * 0.48)
    width = radius * 0.625
    profiles = lintel(path, base, height, width, solid)
    crowned_wall(path, profiles, 0.565)
    if solid:
        shield(a, b, base + 0.43 * (height - base), width * 0.948, 0.943)
    else:
        # Shorter centre boss on the span, clear of the opening below it.
        shield(a, b, height - 0.546, width - 0.021, 0.507)
        sweep(
            [path[0], path[-1]],
            [
                [
                    (base - 1.09, width * 1.24, iron.BASALT),
                    (base - 0.17, width * 1.24, SLATE),
                    (base - 0.071, width * 1.14, iron.IRON),
                    (base + 0.01, width * 1.14, iron.STEEL),
                    (base + 0.08, width, iron.BLACK),
                ]
            ]
            * 2,
        )


def river_piers():
    # Keep the original bed below the waterline. The 65 cm square
    # stone cores fit inside the armoured sleeves even at the waist.
    for r in records["riverPiers"]:
        p = vec(r["center"])
        neck = r["high"] + 0.439
        turned(
            p,
            [
                (-2.792, 0.583, iron.BLACK),
                (-2.482, 0.583, SLATE),
                (-2.326, 0.571, iron.COPPER),
                (-2.238, 0.527, iron.ROCK),
                (neck - 0.524, 0.512, iron.IRON),
                (neck - 0.327, 0.585, iron.STEEL),
                (neck - 0.261, 0.596, iron.BLACK),
                (neck - 0.192, 0.596, iron.COPPER),
                (neck - 0.129, 0.58, iron.IRON),
                (neck, 0.513, iron.STEEL),
            ],
        )
        fitting("Finial", p, neck, tangent(PLAZA, p), 0.554)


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
    directions = {}
    seats = defaultdict(float)
    for span in spans:
        a, b = (socket(vec(span[k])) for k in ("start", "end"))
        center = vec(span["center"])
        cap = min(caps, key=lambda r: distance(r["center"] - center))
        solid = distance(cap["center"] - center) < 0.5
        count += int(solid)
        height = cap["high"] if solid else (5.00 if forest else 5.38)
        for point in (a, b):
            seats[tuple(point)] = max(seats[tuple(point)], height + 0.33)
        wall_bay(a, b, radius, base, height, solid)
        directions[tuple(a)] = b - a
        directions[tuple(b)] = b - a
    assert count == len(caps), (key, count, len(caps))
    for p, h in nodes:
        buttress(
            p,
            foot,
            max(h, seats[tuple(p)]),
            radius,
            directions.get(tuple(p), vec([1, 0])),
        )
    if not forest:
        # Mount each standard on a real post, above the lane railings.
        used = set()
        for location in records["standards"]:
            p, h = min(nodes, key=lambda row: math.dist(row[0], location))
            assert tuple(p) not in used
            used.add(tuple(p))
            inward = (vec(location) - p) / math.dist(location, p)
            level = h - 1.916
            q = p + inward * 0.859
            sweep(
                course(p, q, 1, 0, 0),
                [
                    [
                        (level - 0.214, 0.052, iron.BLACK),
                        (level - 0.081, 0.127, iron.IRON),
                        (level + 0.044, 0.1, iron.STEEL),
                    ]
                ]
                * 2,
                check_ends=False,
            )
            standard(q, inward, level, 2.638, 0.592, None)
    print("Run", key, len(nodes), "posts", len(spans), "spans", count, "solid")


def rear_arcades():
    # Replace the rear panels and their separate finials. Keep the four
    # stone steps at their exported heights. One bay frames the orrery.
    for center, start in [
        (vec([13.69565, 21.13043]), 126.5),
        (vec([135.913, 132.522]), 306.5),
    ]:
        team = 0 if start < 180 else 1
        center += court_offset(team)
        points = [circle(center, 15.32, start + i * 14.835) for i in range(10)]
        for i, p in enumerate(points):
            # The flanking watchtowers rise above the curtain wall.
            if i in (0, 3, 9):
                turret(p, 1.28, 10.36 if i == 3 else 9.36, 1.24)
                continue
            h = 9.91 if i % 3 == 0 else 8.11
            s = 0.73 if i % 3 == 0 else 0.565
            buttress(p, 1.48, h, s, tangent(center, p))
        for i, (a, b) in enumerate(zip(points, points[1:])):
            if i != 6:
                middle = circle(center, 15.32, start + (i + 0.5) * 14.835)
                footing(a, middle, 0.384)
                footing(middle, b, 0.384)
            path = course(a, b, 8, 0.23, 0.23, center)
            profiles = lintel(path, 2.52, 7.48, 0.303, i != 6)
            crowned_wall(path, profiles, 1.05)


# Coloured cloth and the two heartstones keep the team's identity.
LIVERY = [("3462a2", "1a315d", "59cfff"), ("9e3540", "542331", "ff8065")]
for shades in LIVERY:
    for key in shades:
        colors[key] = tuple((c / 255.0) ** 2.2 for c in bytes.fromhex(key)) + (1.0,)


def standard(p, inward, y, length, width, team):
    """Folded hanging standard with a copper-stitched hem."""
    cloth, dark = LIVERY[team][:2] if team is not None else (SLATE, iron.BLACK)
    side = vec([-inward[1], inward[0]])
    a, b = p - side * width * 1.17, p + side * width * 1.17
    rod = course(a, b, 1, 0.0, 0.0)
    sweep(
        rod,
        [
            [
                (y - 0.092, 0.036, iron.DARK),
                (y - 0.048, 0.067, iron.COPPER),
                (y + 0.035, 0.067, iron.STEEL),
                (y + 0.081, 0.029, iron.EDGE),
            ]
        ]
        * 2,
        check_ends=False,
    )
    mesh = tile(p)
    xs = [-1, -0.899, -0.6, -0.315, 0, 0.315, 0.6, 0.899, 1]
    # The hem and the bright lozenge are sewn into the same surface.
    cloth_rows = []
    for j in range(8):
        pts = []
        for u in xs:
            edge = y - length * (1 - 0.19 * abs(u))
            val = [
                edge,
                edge + 0.072,
                y - length * 0.676,
                y - length * (0.39 + 0.22 * (1 - abs(u))) - 0.021,
                y - length * 0.39,
                y - length * (0.39 - 0.22 * (1 - abs(u))) + 0.021,
                y - 0.167,
                y - 0.03,
            ][j]
            wave = math.cos(2.2 * math.pi * u) * 0.059 + 0.036 * math.sin(
                1.11 * u + val
            )
            pts.append((*(p + side * width * u + inward * wave), val))
        cloth_rows.append(mesh.section(pts))
    for j, (row, nxt) in enumerate(zip(cloth_rows, cloth_rows[1:])):
        for i in range(len(xs) - 1):
            paint = (
                iron.COPPER
                if i in (0, 7) or j in (0, 6)
                else (
                    iron.STEEL
                    if i in (3, 4) and j in (3, 4)
                    else dark
                    if i in (1, 5, 6)
                    else cloth
                )
            )
            mesh.face([row[i], row[i + 1], nxt[i + 1], nxt[i]], paint)


def turret(p, foot, cap, w):
    # A recessed fire basket enclosed by eight blade-tipped merlons.
    # Preserve the authored footprint below each flanking parapet.
    # The two gatehouses flank a narrow 1.71 m return.
    crown = w * (0.924 if w < 0.8 else 1)
    profile = [
        (foot, w * 1.16, INK),
        (1.54, w * 1.16, SLATE),
        (1.72, w * 1.14, iron.STEEL),
        (1.823, w * 1.08, iron.COPPER),
        (1.96, w * 1.015, iron.IRON),
        (2.302, w * 0.987, STONE),
        (cap - 1.16, w * 0.89, iron.BLACK),
        (cap - 0.998, w * 0.966, iron.STEEL),
        (cap - 0.913, w * 1.079, iron.IRON),
        (cap - 0.586, crown * 1.197, SLATE),
        (cap - 0.513, crown * 1.201, iron.COPPER),
        (cap - 0.437, crown * 1.209, iron.ROCK),
        (cap - 0.24, crown * 1.209, iron.BLACK),
        (cap - 0.186, crown * 1.275, iron.STEEL),
        (cap - 0.085, crown * 1.275, iron.IRON),
        (cap, crown * 1.21, iron.IRON),
    ]
    footing(p, p, profile[0][1])
    turned(p, profile, sides=8)
    fitting("Merlons", p, cap, vec([1, 0]), crown)
    fitting("Lantern", p, cap - 0.033, vec([1, 0]), 0.93 * crown)


def gallery(a, b, base, height, half_width, open_bay=False):
    """Stone curtain walls end at the stairs. Leave the two gates open."""
    if not open_bay:
        footing(a, b, half_width + 0.113)
    path = course(a, b, 8 if distance(a - b) > 3 else 4, 0.32, 0.32)
    rows = lintel(path, base, height, half_width, not open_bay)
    crowned_wall(path, rows, 1.18)


def fortifications():
    for team in (0, 1):
        turn = team * 180
        front = vec(records["bases"][team])
        rear = front + court_offset(team)
        # The stair entries are in different places in the two groves.
        # Neither the columns nor the flags stand in the path of a lane.
        spans = [
            ((63.46, 84.86) if not team else (62.94, 84.02), True),
            ((10.8, 16.18) if not team else (3.85, 9.37), False),
        ]
        for angles, open_bay in spans:
            a, b = [circle(front, 18.23, angle + turn) for angle in angles]
            for i, pt in enumerate([a, b]):
                w = (0.68 if i == 0 else 0.64) if open_bay else 0.711
                turret(pt, -1.47, 7.352 if open_bay else 7.61, w)
            gallery(
                a,
                b,
                4.06 if open_bay else 2.45,
                6.226 if open_bay else 6.57,
                0.277,
                open_bay,
            )
            inward = (front - (a + b) / 2) / distance(front - (a + b) / 2)
            if open_bay:
                standard((a + b) * 0.5 + inward * 0.4, inward, 6.046, 1.736, 0.65, team)
                standard(
                    (a + b) * 0.5 - inward * 0.4, -inward, 6.046, 1.736, 0.65, team
                )
            else:
                standard(
                    (a + b) * 0.5 + inward * 0.71, inward, 6.241, 3.126, 0.565, team
                )
        wings(team, front, rear)
        # Hang standards on both sides of the solid stone piers.
        for index in (1, 3, 6, 8):
            pt = circle(rear, 15.32, 126.5 + 14.835 * index + turn)
            inward = (rear - pt) / 15.32
            r = 1.13 if index == 3 else 0.65 if index == 6 else 0.493
            for sign in (-1, 1):
                standard(
                    pt + inward * sign * r, inward * sign, 7.492, 3.04, 0.734, team
                )


def foundation_deck(team, front, axis, side, length):
    """Continuous foundation and one flat limestone cap between both ends."""
    r, flare, run = records["radius"], records["flare"], records["run"]
    rear = front + axis * length
    angle = math.degrees(math.atan2(-axis[1], -axis[0]))

    def contour(width):
        # Both arcs and both chamfered wings share their corner vertices.
        def flank(t, s):
            return front + axis * t + side * s * (width + flare)

        return (
            [circle(front, width, angle + i * 3.75) for i in range(-24, 25)]
            + [flank(run, 1), flank(length - run, 1)]
            + [circle(rear, width, angle + 180 + i * 3.75) for i in range(-24, 25)]
            + [flank(length - run, -1), flank(run, -1)]
        )

    body = Stone()
    courses = [
        (-7.15, -3.15, INK),
        (-6.48, -1.7, STONE),
        (-6.15, -1.64, iron.DARK),
        (-6.03, -1.62, iron.COPPER),
        (-5.77, -1.82, SHADOW),
        (-3.31, -0.85, SLATE),
        (-3.09, -0.58, iron.COPPER),
        (-2.94, -0.58, STONE),
        (-2.6, -0.91, SHADOW),
        (0.31, -0.33, STONE),
        (0.75, 0.11, SLATE),
        (1.05, 0.26, iron.DARK),
        (1.16, 0.28, iron.COPPER),
        (1.23, 0.25, STONE),
        (1.47, 0.19, EDGE),
        (1.63, 0, SLATE),
    ]
    rows = [
        body.section([(*p, h) for p in contour(r + offset)]) for h, offset, _ in courses
    ]
    body.skin(rows, lambda j, i: courses[j][2], INK, EDGE)
    # The upper polygon alone receives the paving shader.
    body.faces.pop()
    body.paint.pop()
    body.link(f"Rampart_{team}")
    deck = Stone()
    points = contour(r)
    ring = deck.section([(*p, 1.63) for p in points])
    centre = deck.section([(*((front + rear) * 0.5), 1.63)])[0]
    for i in range(len(ring)):
        deck.face([centre, ring[i - 1], ring[i]], EDGE)
    deck.link(f"Esplanade_{team}")


def grove(p, axis, side, team, variant):
    """Low garden courts edged with limestone, below the line of fire."""
    w = 3.56 if variant == 0 else 3.98
    footing(p, p, w)
    turned(
        p,
        [
            (1.476, w, INK),
            (1.728, w, SLATE),
            (1.79, w - 0.08, iron.DARK),
            (1.842, w - 0.087, iron.STEEL),
            (1.93, w - 0.209, STONE),
            (2.14, w - 0.234, SLATE),
            (2.21, w - 0.115, iron.COPPER),
            (2.31, w - 0.115, EDGE),
            (2.395, w - 0.18, iron.STEEL),
            (2.42, w - 0.348, iron.DARK),
            (2.431, w - 0.398, SHADOW),
            (2.443, w - 0.5, INK),
        ],
        24,
        socket=False,
    )
    # Keep the two lantern sockets clear on the garden parapet.
    for i in range(24):
        if i in (6, 18):
            continue
        a = i * TAU / 24
        point = p + (axis * math.cos(a) + side * math.sin(a)) * (w - 0.32)
        fitting("Crest", point, 2.393, tangent(p, point), 0.58)
    # The trees share two authored Blender meshes across the four gardens.
    for j in range(7):
        a = j * TAU / 6 + variant * 0.91
        size = 1.36 if j == 6 else [0.685, 0.538, 0.776, 0.669, 0.79, 0.512][j]
        loc = (
            p if j == 6 else p + (axis * math.cos(a) + side * math.sin(a)) * (w - 0.938)
        )
        kind = (j + variant) % 2
        obj = bpy.data.objects.new("Verger", trees[kind])
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = groups[kind]
        obj.location = (*loc, 2.38)
        obj.scale = (size * 1.12, size * 1.12, size * (1.12 if j == 6 else 1))
        obj.rotation_euler.z = a + team * math.pi
    for s in (-1, 1):
        q = p + side * s * (w - 0.14)
        turned(
            q,
            [
                (1.61, 0.381, iron.BASALT),
                (2.36, 0.41, iron.IRON),
                (2.434, 0.42, iron.STEEL),
                (2.498, 0.307, iron.BLACK),
                (2.611, 0.269, SLATE),
                (2.699, 0.377, iron.IRON),
                (2.764, 0.402, iron.STEEL),
                (2.815, 0.328, iron.BLACK),
            ],
            socket=False,
        )
        fitting("Lantern", q, 2.807, axis, 0.586)


def spring(p, team):
    """Two dishes and eight parabolic streams in the sunken court."""
    footing(p, p, 3.38)
    pool = tile(p)
    water = Stone()

    def dish(rows, n):
        sections = []
        for h, r, c in rows:
            sections.append(
                pool.section([(*circle(p, r, k * 360 / n), h) for k in range(n)])
            )
        pool.skin(sections, lambda j, i: rows[j][2], INK, rows[-1][-1])

    dish(
        [
            (1.45, 3.38, INK),
            (1.72, 3.38, SLATE),
            (1.79, 3.284, iron.DARK),
            (1.84, 3.26, iron.STEEL),
            (1.87, 3.04, SHADOW),
            (2.09, 2.964, STONE),
            (2.18, 3.06, SLATE),
            (2.26, 3.13, iron.COPPER),
            (2.32, 3.13, iron.EDGE),
            (2.37, 3.03, EDGE),
            (2.37, 2.825, iron.STEEL),
            (2.33, 2.765, STONE),
            (2.14, 2.726, STONE),
        ],
        48,
    )
    dish(
        [
            (2.17, 0.96, SHADOW),
            (2.44, 0.896, SLATE),
            (2.55, 0.873, iron.STEEL),
            (2.65, 0.53, STONE),
            (2.83, 0.438, SLATE),
            (3.17, 0.465, iron.COPPER),
            (3.23, 0.722, STONE),
            (3.52, 1.279, SLATE),
            (3.62, 1.39, iron.DARK),
            (3.72, 1.422, iron.COPPER),
            (3.79, 1.412, iron.EDGE),
            (3.81, 1.286, STONE),
            (3.65, 1.15, STONE),
        ],
        32,
    )
    turned(
        p,
        [
            (3.697, 0.546, STONE),
            (3.81, 0.47, iron.STEEL),
            (3.91, 0.427, STONE),
            (4.132, 0.286, iron.DARK),
            (4.195, 0.394, iron.EDGE),
            (4.248, 0.321, LIVERY[team][0]),
            (4.784, 0.434, LIVERY[team][2]),
            (5.382, 0.022, iron.EDGE),
        ],
        8,
        socket=False,
    )
    # Separate water from the ironwork so only the water picks up ripples.
    # Sink the edges just inside each sloping lip.
    for r, h, sides in [(2.755, 2.22, 48), (1.21, 3.72, 32)]:
        water.face(
            water.section([(*circle(p, r, k * 360 / sides), h) for k in range(sides)]),
            INK,  # the water shader distinguishes flat surfaces from jets
        )
    for k in range(8):
        u = circle(vec([0.0, 0.0]), 1, 45 * k + 22.5)
        v = vec([-u[1], u[0]])
        # Clear the upper rim at 3.81 m, then narrow as the jet accelerates.
        rows = []
        for t in np.linspace(0, 1, 21):
            r = 0.82 + 1.55 * t
            h = 3.68 + 3.1 * t - 4.63 * t * t
            w = 0.109 - 0.045 * t
            if 1.15 - w < r < 1.422 + w:
                assert h - w > 3.81
            along = vec([*u * 1.55, 3.1 - 9.26 * t])
            normal = vec([*v, 0])
            perp = np.cross(along, normal) / distance(along)
            centre = vec([*(p + u * r), h])
            rows.append(
                water.section(
                    [
                        tuple(
                            centre
                            + w
                            * (
                                normal * math.cos(i * TAU / 8)
                                + perp * math.sin(i * TAU / 8)
                            )
                        )
                        for i in range(8)
                    ]
                )
            )
        water.skin(rows, lambda j, i: SKY if i in (0, 1, 2) else GLASS, GLASS, SKY)
        q = p + u * 3.00
        turned(
            q,
            [
                (1.668, 0.22, STONE),
                (2.28, 0.197, SLATE),
                (2.349, 0.221, iron.COPPER),
                (2.41, 0.211, iron.STEEL),
                (2.451, 0.16, LIVERY[team][0]),
                (2.712, 0.016, iron.EDGE),
            ],
            socket=False,
        )
    water.link(f"Spring_{team}")


def wings(team, front, rear):
    delta = rear - front
    length = distance(delta)
    axis = delta / length
    side = vec([axis[1], -axis[0]])
    foundation_deck(team, front, axis, side, length)
    spring(rear, team)
    turn = team * 180
    for s in (-1, 1):
        # The flank walls follow the stone outline just inside the coping.
        start = circle(front, 17.705, (128.44 if s == 1 else -44.45) + turn)
        turret(start, -1.408, 7.435, 1.098)
        route = [start]
        run = records["run"]
        for i, t in enumerate(
            [run / 2, run, length / 2, length - run, length - run / 2]
        ):
            width = (
                records["radius"]
                - 0.71
                + records["flare"] * min(1, t / run, (length - t) / run)
            )
            pt = front + axis * t + side * s * width
            large = i in (1, 3)
            cap = 9.16 if large else 6.46 if i == 2 else 5.79
            if s == -1:
                cap -= 0.54
            size = 1.45 if large else 0.89
            turret(pt, -2.14, cap, size)
            route.append(pt)
            if large:
                for facing in (-1, 1):
                    inward = side * (s * facing)
                    standard(
                        pt + inward * size * 0.914,
                        inward,
                        cap - 0.844,
                        4.55,
                        1.02,
                        team,
                    )
        if s == 1:
            route.append(circle(rear, 15.32, 126.5 + turn))
        else:
            for angle in [-56, -71, -85]:
                pt = circle(rear, 16.22, angle + turn)
                turret(pt, -0.564, 5.224, 0.718)
                route.append(pt)
            route.append(circle(rear, 15.32, 126.5 + 9 * 14.835 + turn))
        for i, (a, b) in enumerate(zip(route, route[1:])):
            height = 4.344 if s == -1 else 5.427
            gallery(a, b, 2.468, height, 0.373)
            if i < 6:
                shield(a, b, 3.12, 0.353, 0.625 if s == -1 else 0.813)
            if s == -1 and i in (6, 7):
                pt = (a + b) / 2
                outward = (pt - rear) / distance(pt - rear)
                standard(pt + outward * 0.503, outward, 4.039, 2.66, 0.758, team)
        for k, t in enumerate((12.37, length - 12.65)):
            grove(front + axis * t + side * s * (16.9 + 0.35 * k), axis, side, team, k)
        for f in (-1, 1):
            standard(start + side * f * 0.99, side * f, 6.863, 3.847, 0.789, team)


def ridge_spikes():
    # Use the clefts between stones, leaving the rock tips and trees bare.
    blocked = [(p, radius + 0.37) for p, radius, *_ in sockets]
    blocked.extend(((x, y), 0.61) for x, y, *_ in records["trees"])
    for ridge in records["ridges"]:
        apex = vec(ridge[0][:2])
        high = ridge[0][2]
        placed = False
        # If both clefts contain a trunk, try the shoulders of the same
        # stones. Never push an anchor along the path to get clearance.
        for offset in (0, 0.26, -0.26, 0.42, -0.42):
            for i, (x, y, h) in enumerate(ridge[1:]):
                axis = vec([x, y]) - apex
                normal = vec([-axis[1], axis[0]]) / distance(axis)
                point = apex + 0.52 * axis + offset * normal
                if any(math.dist(point, p) < radius for p, radius in blocked):
                    continue
                scale = high * (0.32 if i == 0 else 0.265)
                fitting("Stake", point, (h + high) / 2 - 0.18, axis, scale)
                blocked.append((point, 0.65))
                placed = True
            if placed:
                break
        assert placed, f"No clear stake location on ridge {apex}"


def export(name, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.context.scene.objects:
        obj.select_set(obj in objects)
    bpy.ops.export_scene.gltf(
        filepath=str(WORK / f"{name}.glb"),
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_normals=False,
        export_vertex_color="ACTIVE",
        export_materials="NONE",
        export_gpu_instances=True,
        export_animations=False,
    )


for key in [65, 66, 67, 68, 250, 251, 75]:
    low_runs(key)
curved_runs()
river_piers()
stairs()
walls(73)
walls(74)
for (x, y), mesh in sorted(tiles.items()):
    mesh.link(f"Balustrade_Fer_{x}_{y}")
tiles.clear()
rails = set(bpy.context.scene.objects)

with bpy.data.libraries.load(str(WORK / "Cedars.blend")) as (source, models):
    models.meshes = ["cedar_0", "cedar_2"]
trees = models.meshes
groups = []
for index in range(len(trees)):
    parent = bpy.data.objects.new(f"Bosquet_{index}", None)
    bpy.context.scene.collection.objects.link(parent)
    groups.append(parent)

rear_arcades()
fortifications()
ridge_spikes()
check_bearings()
Path("src/sim/content/orchard_walls.json").write_text(
    "[\n" + ",\n".join("  " + json.dumps(row) for row in footprints) + "\n]\n"
)
for (x, y), mesh in sorted(tiles.items()):
    mesh.link(f"Bastion_{x}_{y}")
print(sum(len(s.vertices) for s in tiles.values()), "vertices")
bastions = set(bpy.context.scene.objects) - rails
export("bastions", bastions)
iron.place(Stone, fittings)
export("railings", set(bpy.context.scene.objects) - bastions)
bpy.ops.object.select_all(action="DESELECT")
bpy.ops.wm.save_as_mainfile(filepath=str(WORK / "Railings.blend"), compress=True)
