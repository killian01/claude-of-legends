"""Blender profiles for the Wanderseed. All lengths are in local metres."""

import math

from mathutils import Vector

INK = "SlateDark"
BLUE = "Slate"
GOLD = "Gold"
BRASS = "Bronze"
IVORY = "Limestone"
SAND = "LimestoneDark"
AQUA = "Crystal"
JADE = "Enamel"
RIDGE = "RoofEdge"
TRIM = "GoldLight"
TAU = math.tau


def row(mesh, points):
    return [mesh.bm.verts.new(p) for p in points]


def skin(mesh, rows, materials, ends):
    """Stitch adjacent sections with the same winding and closed end caps."""
    assert len(rows) >= 2
    count = len(rows[0])
    assert count >= 3 and all(len(r) == count for r in rows)
    for k, (a, b) in enumerate(zip(rows, rows[1:])):
        for j in range(count):
            i = (j + 1) % count
            face = mesh.bm.faces.new((a[j], a[i], b[i], b[j]))
            mesh._faces([face], materials(k, j))
    for ids, paint in zip([rows[0][::-1], rows[-1]], ends):
        mesh._faces([mesh.bm.faces.new(ids)], paint)


def spindle(mesh, courses, sides=10, center=(0, 0, 0), axis=None, turn=0, accent=None):
    """One turned piece. Each (height, radius, finish) draws up to the next ring."""
    frame = axis.to_track_quat("Z", "Y") if axis is not None else None
    origin = Vector(center)
    rings = []
    last = -math.inf
    for z, r, _ in courses:
        assert r > 0 and z > last, (mesh.name, z, last)
        last = z
        coords = []
        for i in range(sides):
            a = turn + (i + 0.5) * TAU / sides
            offset = Vector((r * math.cos(a), r * math.sin(a), z))
            coords.append(origin + (frame @ offset if frame else offset))
        rings.append(row(mesh, coords))

    def stripe(k, j):
        if accent and (k, j) in accent:
            return accent[k, j]
        return courses[k][2]

    skin(mesh, rings, stripe, (courses[0][2], courses[-1][2]))


def lintel(mesh, path, width, base, height, bevel, inner, outer, front=None):
    """Shaped arch with a gilded underside and an inset ridge on top."""
    rows = []
    for t in path:
        h, top = base(t), height(t)
        assert top - h > 3.2 * bevel
        section = [
            (h, width * 0.77, BRASS),
            (h + bevel, width, TRIM),
            (h + 2 * bevel, width, BLUE),
            (h + 2.6 * bevel, width * 0.9, inner),
            (top - 2 * bevel, width * 0.9, outer),
            (top - 1.6 * bevel, width * 1.12, GOLD),
            (top - 0.7 * bevel, width * 1.12, TRIM),
            (top, width * 0.84, outer),
        ]
        assert section[4][0] > section[3][0]
        rows.append(
            row(
                mesh,
                [
                    (s * w, t, z) if front is None else (t, front - s * w, z)
                    for s, outline in [(1, section), (-1, section[::-1])]
                    for z, w, _ in outline
                ],
            )
        )
    colors = [c for _, _, c in section] + [c for _, _, c in section[-2::-1]] + [INK]
    skin(mesh, rows, lambda k, j: colors[j], (inner, inner))


def crest(mesh, p, tangent, normal, width, height, depth, border=GOLD, core=AQUA):
    """Raised four-point facet with a solid bezel embedded in the wall."""
    z = normal.cross(tangent).normalized()
    rings = []
    for h, s in [
        (-depth * 0.35, 1.0),
        (depth * 0.32, 1.0),
        (depth * 0.41, 0.68),
        (depth, 0.22),
    ]:
        coords = []
        for x, y in [
            (0, 1),
            (0.26, 0.26),
            (1, 0),
            (0.26, -0.26),
            (0, -1),
            (-0.26, -0.26),
            (-1, 0),
            (-0.26, 0.26),
        ]:
            coords.append(
                Vector(p)
                + normal * h
                + tangent * (x * width * s)
                + z * (y * height * s)
            )
        rings.append(row(mesh, coords))
    skin(mesh, rings, lambda k, j: [BRASS, border, core][k], (BRASS, core))


def spire(m):
    # A lantern tower with an octagonal door on each face. The whole
    # staircase is contained in the four-metre polar guard disc.
    courses = [
        (-0.65, 4.05, SAND),
        (0.13, 4.05, IVORY),
        (0.2, 3.98, GOLD),
        (0.24, 3.74, SAND),
        (0.43, 3.74, IVORY),
        (0.5, 3.66, IVORY),
        (0.53, 3.39, INK),
        (0.81, 3.36, GOLD),
        (0.96, 3.4, TRIM),
        (1.04, 3.08, BLUE),
        (1.48, 2.95, INK),
        (5.85, 2.86, BLUE),
        (6.28, 3.04, GOLD),
        (6.48, 3.15, TRIM),
        (6.62, 3.15, BLUE),
        (6.79, 2.94, INK),
        (7.13, 2.75, BLUE),
        (11.95, 2.21, RIDGE),
        (12.07, 2.36, GOLD),
        (12.28, 2.32, TRIM),
        (12.39, 2.13, BLUE),
        (17.95, 1.76, INK),
        (18.08, 1.88, GOLD),
        (18.29, 1.85, RIDGE),
        (18.41, 1.7, BLUE),
        (23.73, 1.32, INK),
        (23.85, 1.46, GOLD),
        (24.07, 1.43, TRIM),
        (24.13, 1.27, BLUE),
        (27.14, 0.91, INK),
        (27.5, 1.25, GOLD),
        (27.74, 1.29, TRIM),
        (27.88, 1.15, BLUE),
        (28.28, 0.73, GOLD),
        (28.79, 0.49, TRIM),
        (29.15, 0.29, JADE),
        (31.22, 1.26, AQUA),
        (31.48, 1.23, AQUA),
        (34.6, 0.044, AQUA),
    ]
    spindle(m, courses, 8)
    for j in range(8):
        a = j * TAU / 8
        n = Vector((math.cos(a), math.sin(a), 0))
        side = Vector((-n.y, n.x, 0))
        # One continuous pointed window including its dark recess.
        rings = []
        for reach, w, z0, z1 in [
            (2.55, 1.07, 1.03, 5.92),
            (2.81, 1.02, 1.08, 5.83),
            (2.86, 0.89, 1.16, 5.58),
            (2.8, 0.72, 1.27, 5.24),
            (2.81, 0.59, 1.42, 5.01),
        ]:
            rings.append(
                row(
                    m,
                    [
                        n * reach + side * (u * w) + Vector((0, 0, h))
                        for u, h in [
                            (-1, z0),
                            (1, z0),
                            (1, z1 - 1.37),
                            (0.68, z1 - 0.68),
                            (0, z1),
                            (-0.68, z1 - 0.68),
                            (-1, z1 - 1.37),
                        ]
                    ],
                )
            )
        skin(m, rings, lambda k, i: [BLUE, GOLD, BRASS, INK][k], (INK, JADE))
        crest(m, n * 2.83 + Vector((0, 0, 3.11)), side, n, 0.5, 1.14, 0.19, TRIM, AQUA)
        crest(
            m, n * 2.385 + Vector((0, 0, 8.52)), side, n, 0.53, 1.23, 0.21, GOLD, TRIM
        )
        # Gilded ribs follow the taper of the spire.
        ribs = []
        for z, r, w in [
            (6.6, 2.82, 0.143),
            (7.18, 2.56, 0.116),
            (11.92, 2.05, 0.094),
            (12.28, 2.02, 0.079),
            (18.0, 1.644, 0.077),
            (23.85, 1.21, 0.064),
            (27.19, 0.84, 0.025),
        ]:
            ribs.append(
                row(
                    m,
                    [
                        n * (r + d) + side * x + Vector((0, 0, z))
                        for d, x in [(-0.09, -w), (0.12, 0), (-0.09, w)]
                    ],
                )
            )
        skin(m, ribs, lambda k, i: GOLD if i < 2 else BRASS, (BRASS, GOLD))
    # Closed, bevelled orbit in the tower's own frame.
    torus(m, 31.28, 2.05, 0.105)
    return m.finish(closed=True)


def torus(m, z, radius, thick):
    count = 32
    rings = []
    for r, h in [
        (radius - thick, z - thick * 0.6),
        (radius, z - thick),
        (radius + thick, z),
        (radius, z + thick),
        (radius - thick, z + thick * 0.6),
    ]:
        rings.append(
            row(
                m,
                [
                    (r * math.cos(TAU * i / count), r * math.sin(TAU * i / count), h)
                    for i in range(count)
                ],
            )
        )
    for k, a in enumerate(rings):
        b = rings[(k + 1) % len(rings)]
        for i in range(count):
            m._faces(
                [m.bm.faces.new((a[i - 1], a[i], b[i], b[i - 1]))],
                [BRASS, GOLD, TRIM, GOLD, BRASS][k],
            )


def beacon(m):
    spindle(
        m,
        [
            (-0.6, 1.36, SAND),
            (0.21, 1.36, IVORY),
            (0.31, 1.27, GOLD),
            (0.4, 1.18, INK),
            (0.9, 1.12, BLUE),
            (1.05, 1.01, GOLD),
            (1.21, 0.85, IVORY),
            (2.05, 0.74, BLUE),
            (7.81, 0.53, GOLD),
            (7.92, 0.62, TRIM),
            (8.05, 0.58, INK),
            (8.26, 0.51, BLUE),
            (11.57, 0.39, GOLD),
            (11.68, 0.64, INK),
            (11.93, 0.62, IVORY),
            (12.26, 0.85, GOLD),
            (12.44, 0.88, TRIM),
            (12.53, 0.76, BLUE),
            (12.94, 0.39, GOLD),
            (13.14, 0.26, JADE),
            (14.3, 0.61, AQUA),
            (16.21, 0.017, AQUA),
        ],
        8,
    )
    torus(m, 14.22, 1.09, 0.075)
    return m.finish(closed=True)


def gate(m):
    # The walking line is local X; bearings are +/-3.9 along local Y.
    for sign in (-1, 1):
        spindle(
            m,
            [
                (-0.68, 0.94, SAND),
                (0.24, 0.94, IVORY),
                (0.36, 0.88, BLUE),
                (0.63, 0.85, GOLD),
                (0.72, 0.86, TRIM),
                (0.77, 0.74, IVORY),
                (1.22, 0.62, BLUE),
                (4.94, 0.54, INK),
                (5.14, 0.65, GOLD),
                (5.28, 0.72, BLUE),
                (5.48, 0.67, BLUE),
                (6.85, 0.64, GOLD),
                (6.97, 0.78, TRIM),
                (7.05, 0.78, INK),
                (7.33, 0.59, BLUE),
                (7.79, 0.23, GOLD),
                (7.91, 0.23, AQUA),
                (8.42, 0.022, AQUA),
            ],
            8,
            center=(0, sign * 3.9, 0),
        )
    lintel(
        m,
        [3.57 * (i / 12 - 1) for i in range(25)],
        0.435,
        lambda t: 5.32 + 1.12 * (1 - (abs(t) / 3.57) ** 1.68) ** 0.76,
        lambda t: 6.86 + 0.58 * (1 - abs(t) / 3.57) ** 1.65,
        0.083,
        BLUE,
        RIDGE,
    )
    for sign in (-1, 1):
        crest(
            m,
            Vector((sign * 0.395, 0, 6.97)),
            Vector((0, sign, 0)),
            Vector((sign, 0, 0)),
            0.94,
            0.79,
            0.27,
            TRIM,
            AQUA,
        )
    return m.finish(closed=True)


def crossing(m, radius, a, b, span, terrain):
    """Chord coordinates in the same frame used to rasterise the walkable deck."""
    bridge = "arch" in span
    half = span["width"] * 0.5
    mid = (a + b).normalized()
    along = (b - a).normalized()
    side = mid.cross(along).normalized()
    length = span.get("length", radius * (b - a).length)
    bays = max(2, round(length / 3.15))
    samples = bays * 6
    rail = half + (0.195 if bridge else 0.29)

    def frame(t, x):
        u = (t - 0.5) * length / radius
        v = x / radius
        return mid * math.sqrt(1 - u * u - v * v) + along * u + side * v

    def level(t):
        if not bridge:
            return terrain(frame(t, 0))
        return (
            span["h0"] + (span["h1"] - span["h0"]) * t + 4 * span["arch"] * t * (1 - t)
        )

    def at(t, x, z):
        return frame(t, x) * (radius + level(t) + z)

    if bridge:
        # The slab and the arch share one skin. Crosswise edges follow
        # the small circle rather than cutting a flat chord through it.
        width = half + 0.38
        rows = []
        for i in range(samples + 1):
            t = i / samples
            spring = -0.48 - 1.42 * (2 * t - 1) ** 2
            edge = [
                (0, 0.026, "Flagstone"),
                (half - 0.16, 0.026, BRASS),
                (half - 0.14, 0.027, GOLD),
                (half - 0.097, 0.027, SAND),
                (half + 0.20, 0.026, IVORY),
                (width, 0.008, IVORY),
                (width, -0.092, GOLD),
                (width, -0.142, INK),
                (width - 0.045, -0.20, BLUE),
                (width - 0.065, spring + 0.115, GOLD),
                (width - 0.037, spring + 0.075, TRIM),
                (width - 0.05, spring, INK),
                (width - 0.22, spring - 0.08, INK),
            ]
            section = edge + [(-x, z, c) for x, z, c in edge[:0:-1]]
            rows.append(row(m, [at(t, x, z) for x, z, _ in section]))
        colors = [c for _, _, c in edge] + [c for _, _, c in edge[-2::-1]]
        skin(m, rows, lambda k, j: colors[j], (BLUE, BLUE))
    anchors = 0
    contacts = 0
    for sign in (-1, 1):
        x = sign * rail
        posts = []
        for i in range(bays + 1):
            t = i / bays
            up = frame(t, x)
            base = at(t, x, 0)
            end = i in (0, bays)
            foot = terrain(up) - level(t) - 0.27
            lower = (
                [
                    (-2.39, 0.37, BLUE),
                    (-0.54, 0.318, INK),
                    (-0.28, 0.395, GOLD),
                    (-0.22, 0.39, IVORY),
                ]
                if bridge and end
                else [(-0.095 if bridge else min(-0.32, foot), 0.248, SAND)]
            )
            spindle(
                m,
                lower
                + [
                    (0.119, 0.243, IVORY),
                    (0.188, 0.20, GOLD),
                    (0.227, 0.18, INK),
                    (0.55, 0.146, BLUE),
                    (0.77, 0.163, GOLD),
                    (0.82, 0.217, IVORY),
                    (0.986, 0.154, TRIM),
                    (1.025, 0.146, AQUA if end else BLUE),
                    (
                        1.32 if end else 1.113,
                        0.036 if end else 0.092,
                        AQUA if end else GOLD,
                    ),
                ],
                6,
                base,
                up,
            )
            anchors += 1
            posts.append(base)
        for i in range(bays):
            for high in (False, True):
                strips = []
                divisions = 4 if high else 2
                for k in range(divisions + 1):
                    f = k / divisions
                    t = (i + f) / bays + 0.068 / length * (1 - 2 * f)
                    rise = 4 * f * (1 - f)
                    if high:
                        arch = 0.305 + 0.316 * rise
                        edge = [
                            (arch, 0.074, GOLD),
                            (arch + 0.035, 0.075, BLUE),
                            (0.785, 0.071, IVORY),
                            (0.842, 0.129, IVORY),
                            (0.89, 0.122, TRIM),
                            (0.931, 0.078, GOLD),
                        ]
                    else:
                        edge = [
                            (-0.11 if bridge else -0.48, 0.165, BLUE),
                            (0.106, 0.16, SAND),
                            (0.153, 0.132, IVORY),
                            (0.185, 0.079, IVORY),
                        ]
                    assert all(cur[0] < nxt[0] for cur, nxt in zip(edge, edge[1:]))
                    strips.append(
                        row(
                            m,
                            [
                                at(t, x + w * dir, z)
                                for dir, outline in [(1, edge), (-1, edge[::-1])]
                                for z, w, _ in outline
                            ],
                        )
                    )
                    if k in (0, divisions):
                        # Test every bearing at its actual local height,
                        # including the rise of each ramp and the bank.
                        j = i + int(k == divisions)
                        offset = at(t, x, 0.74 if high else 0.1) - posts[j]
                        up = posts[j].normalized()
                        assert (
                            offset.cross(up).length < 0.125
                            and -0.2 < offset.dot(up) < 0.97
                        )
                        contacts += 1
                colors = (
                    [c for _, _, c in edge] + [c for _, _, c in edge[-2::-1]] + [INK]
                )
                skin(m, strips, lambda k, j: colors[j], (INK, INK))
    assert anchors == 2 * (bays + 1) and contacts == 8 * bays
    return m.finish(closed=True), anchors, contacts


def square(m, courses, rose=False):
    rings = []
    for h, x, y, chamfer, mat in courses:
        d = chamfer
        assert min(x, y) > d > 0
        rings.append(
            row(
                m,
                [
                    (a, b, h)
                    for a, b in [
                        (x, y - d),
                        (x - d, y),
                        (-x + d, y),
                        (-x, y - d),
                        (-x, -y + d),
                        (-x + d, -y),
                        (x - d, -y),
                        (x, -y + d),
                    ]
                ],
            )
        )
    if rose:
        # Continue from the octagonal surround in the same plane. No decal
        # or overlapping disc between the star and the paving.
        rings.append(
            row(
                m,
                [
                    (math.cos(i * TAU / 8) * r, math.sin(i * TAU / 8) * r, h)
                    for i in range(8)
                    for r in [1.73 if i % 2 == 0 else 0.44]
                ],
            )
        )
    skin(
        m,
        rings,
        lambda k, j: courses[k][4],
        (courses[0][-1], GOLD if rose else courses[-1][-1]),
    )


def roof(m, w, d, z, height):
    # A hipped, stepped slate roof with a gold seam at each corner.
    square(
        m,
        [
            (z - 0.31, w - 0.45, d - 0.45, 0.22, INK),
            (z - 0.18, w - 0.26, d - 0.26, 0.22, RIDGE),
            (z - 0.095, w, d, 0.18, GOLD),
            (z, w, d, 0.18, TRIM),
            (z + 0.072, w - 0.08, d - 0.08, 0.175, BLUE),
        ],
    )
    rings = []

    def profile(t):
        return (
            z + 0.064 + height * t,
            w * (1 - 0.82 * t**0.74),
            d * (1 - 0.82 * t**0.74),
        )

    for i in range(6):
        h, x, y = profile(i / 6)
        rings.append((h, x, y, 0.095, INK))
        h, x, y = profile((i + 0.10) / 6)
        rings.append((h, x, y, 0.095, RIDGE))
        h, x, y = profile((i + 0.21) / 6)
        rings.append((h, x, y, 0.095, BLUE))
    h, x, y = profile(1)
    square(
        m,
        rings + [(h, x, y, 0.085, GOLD), (h + 0.115, x * 0.83, y * 0.83, 0.067, GOLD)],
    )
    for sx in [-1, 1]:
        for sy in [-1, 1]:
            strips = []
            for i in range(7):
                h, x, y = profile(i / 6)
                strips.append(
                    row(
                        m,
                        [
                            (sx * (x + a), sy * (y + b), h + c)
                            for a, b, c in [
                                (-0.18, -0.13, -0.057),
                                (-0.24, 0.006, 0.02),
                                (-0.035, -0.035, 0.112),
                                (0.006, -0.24, 0.02),
                            ]
                        ],
                    )
                )
            skin(m, strips, lambda k, j: GOLD if j in (1, 2) else BRASS, (GOLD, GOLD))


def shrine(m):
    square(
        m,
        [
            (-0.74, 4.36, 4.36, 0.62, SAND),
            (0.15, 4.36, 4.36, 0.62, IVORY),
            (0.21, 4.3, 4.3, 0.61, GOLD),
            (0.26, 4.17, 4.17, 0.54, IVORY),
            (0.26, 4.03, 4.03, 0.54, GOLD),
            (0.26, 3.94, 3.94, 0.55, "Flagstone"),
            (0.26, 2.03, 2.03, 1.19, GOLD),
            (0.26, 1.94, 1.94, 1.14, BLUE),
            (0.26, 1.86, 1.86, 1.09, INK),
        ],
        rose=True,
    )
    for x in (-3.38, 3.38):
        for y in (-3.38, 3.38):
            spindle(
                m,
                [
                    (0.19, 0.79, INK),
                    (0.58, 0.79, GOLD),
                    (0.66, 0.7, IVORY),
                    (0.9, 0.56, SAND),
                    (1.02, 0.52, IVORY),
                    (4.36, 0.435, SAND),
                    (4.66, 0.56, GOLD),
                    (4.78, 0.65, IVORY),
                    (4.91, 0.73, BLUE),
                    (5.4, 0.74, BLUE),
                ],
                10,
                (x, y, 0),
            )
    lintel(
        m,
        [3.17 * (k / 9 - 1) for k in range(19)],
        0.32,
        lambda t: 3.72 + 1.04 * (1 - (t / 3.17) ** 2) ** 0.73,
        lambda t: 5.35,
        0.052,
        BLUE,
        GOLD,
        front=3.38,
    )
    m.box(-3.42, 3.42, -3.69, -3.05, 0.21, 5.23, BLUE)
    for sign in [-1, 1]:
        crest(
            m,
            (0, -3.37 + sign * 0.325, 2.77),
            Vector((sign, 0, 0)),
            Vector((0, sign, 0)),
            1.54,
            2.02,
            0.31,
            TRIM,
            JADE,
        )
    roof(m, 4.5, 4.5, 5.53, 2.82)
    spindle(
        m,
        [(8.33, 0.54, INK), (8.58, 0.44, GOLD), (8.8, 0.29, AQUA), (9.46, 0.028, AQUA)],
        8,
    )
    return m.finish(closed=True)


def hall(m, w, d, z):
    square(
        m,
        [
            (-1.6, w, d, 0.53, INK),
            (0.21, w, d, 0.53, SAND),
            (0.54, w - 0.08, d - 0.08, 0.49, IVORY),
            (0.67, w - 0.11, d - 0.11, 0.47, GOLD),
            (0.77, w - 0.24, d - 0.24, 0.41, BLUE),
            (z - 0.82, w - 0.24, d - 0.24, 0.41, BLUE),
            (z - 0.71, w - 0.16, d - 0.16, 0.48, IVORY),
            (z - 0.56, w, d, 0.52, GOLD),
            (z - 0.37, w, d, 0.52, INK),
            (z - 0.24, w - 0.36, d - 0.36, 0.49, INK),
        ],
    )
    for k in range(4):
        n = Vector((math.cos(k * TAU / 4), math.sin(k * TAU / 4), 0))
        side = Vector((-n.y, n.x, 0))
        out, width = (w, d) if k % 2 == 0 else (d, w)
        for i in range(-2, 3):
            origin = n * (out - 0.25) + side * (width * 0.342 * i)
            cap = z - 1.11 if i == 0 else z - 1.56
            sill = 0.27 if i == 0 else 1.64
            spans = []
            for h, b, margin in [
                (-0.08, 1.103, 0.0),
                (0.146, 1.014, 0.117),
                (0.18, 0.83, 0.234),
                (0.068, 0.72, 0.375),
            ]:
                bottom = sill + margin
                top = cap - margin
                spans.append(
                    row(
                        m,
                        [
                            origin + n * h + side * (u * b) + Vector((0, 0, v))
                            for u, v in [
                                (-1, bottom),
                                (1, bottom),
                                (1, top - 1.22),
                                (0.72, top - 0.63),
                                (0, top),
                                (-0.72, top - 0.63),
                                (-1, top - 1.22),
                            ]
                        ],
                    )
                )
            skin(
                m,
                spans,
                lambda course, j: [SAND, GOLD if not i else IVORY, RIDGE][course],
                (BLUE, INK),
            )
            crest(
                m,
                origin + n * 0.076 + Vector((0, 0, (sill + cap) / 2)),
                side,
                n,
                0.54,
                min(1.11, (cap - sill) * 0.28),
                0.11,
                GOLD,
                JADE if i == 0 else RIDGE,
            )
        origin = n * (out - 0.65) + side * (width - 0.65)
        spindle(
            m,
            [
                (-0.95, 0.789, INK),
                (0.62, 0.789, IVORY),
                (0.76, 0.67, GOLD),
                (0.91, 0.53, SAND),
                (1.11, 0.516, IVORY),
                (z - 1.38, 0.438, SAND),
                (z - 1.12, 0.533, GOLD),
                (z - 0.94, 0.663, IVORY),
                (z - 0.51, 0.73, IVORY),
            ],
            8,
            origin,
        )
    roof(m, w + 0.615, d + 0.615, z, 3.98)
    square(
        m,
        [
            (z + 4.03, 1.19, 1.19, 0.25, INK),
            (z + 4.31, 1.03, 1.03, 0.22, BLUE),
            (z + 4.54, 0.56, 0.56, 0.15, GOLD),
            (z + 4.63, 0.449, 0.449, 0.14, TRIM),
        ],
    )
    spindle(
        m,
        [
            (z + 4.55, 0.283, BLUE),
            (z + 5.33, 0.22, GOLD),
            (z + 5.46, 0.356, JADE),
            (z + 6.46, 0.038, AQUA),
        ],
        8,
    )
    return m.finish(closed=True)


def pillar(m, broken, variant, stone):
    sections = [
        (-0.112, 1.024, SAND),
        (0.047, 1.024, IVORY),
        (0.068, 0.953, GOLD),
        (0.08, 0.868, SAND),
        (0.106, 0.875, stone),
        (0.14, 0.671, stone),
        (0.178, 0.65, SAND),
        (0.187, 0.663, IVORY),
        (0.204, 0.645, stone),
    ]
    if not broken:
        sections.extend(
            [
                (0.818, 0.518, IVORY),
                (0.846, 0.551, SAND),
                (0.861, 0.626, GOLD),
                (0.879, 0.638, IVORY),
                (0.918, 0.722, SAND),
                (0.936, 0.861, GOLD),
                (0.951, 0.886, TRIM),
                (0.968, 0.857, IVORY),
                (0.994, 0.823, SAND),
                (1.0, 0.75, IVORY),
            ]
        )
    else:
        sections.extend([(0.71, 0.608, SAND), (0.79, 0.61, stone), (0.93, 0.574, SAND)])
    spindle(m, sections, 12, accent={(8, j): SAND for j in range(0, 12, 2)})
    if broken:
        for i, v in enumerate(list(m.bm.verts)[-12:]):
            v.co.z += 0.048 * math.sin(3.43 * i + variant) + 0.078 * math.sin(
                i * TAU / 12 + variant
            )
    return m.finish(closed=True)


def wall(m, low):
    square(
        m,
        [
            (-0.32, 0.56, 0.5, 0.047, INK),
            (0.097, 0.56, 0.5, 0.047, SAND),
            (0.14, 0.48, 0.495, 0.046, IVORY),
            (0.21, 0.45, 0.495, 0.04, SAND if low else BLUE),
            (0.81, 0.45, 0.495, 0.04, IVORY if low else RIDGE),
            (0.86, 0.51, 0.5, 0.04, INK),
            (0.90, 0.582, 0.5, 0.038, SAND if low else GOLD),
            (0.93, 0.582, 0.5, 0.04, IVORY),
            (1, 0.429, 0.496, 0.04, SAND if low else BLUE),
        ],
    )
    if not low:
        for sign in (-1, 1):
            crest(
                m,
                (0.457 * sign, 0, 0.51),
                Vector((0, sign, 0)),
                Vector((sign, 0, 0)),
                0.195,
                0.272,
                0.072,
                GOLD,
                RIDGE,
            )
    return m.finish(closed=True)


def marker(m, central):
    def rock(x, y, h, r, angle):
        points = [
            (-0.13, r * 0.98, INK),
            (0.44, r, BLUE),
            (0.64, r * 0.97, GOLD),
            (0.758, r * 0.949, INK),
            (0.22 * h, r * 0.909, INK),
            (0.24 * h, r * 0.91, JADE),
            (0.27 * h, r * 0.921, BLUE),
            (0.30 * h, r * 0.91, INK),
            (0.62 * h, r * 0.75, BLUE),
            (0.65 * h, r * 0.762, JADE),
            (0.668 * h, r * 0.755, INK),
            (0.87 * h, r * 0.518, BLUE),
            (0.91 * h, r * 0.442, GOLD if central else JADE),
            (0.926 * h, r * 0.389, JADE),
            (h, 0.024, AQUA),
        ]
        assert h >= 4.5
        spindle(
            m,
            points,
            7,
            (x, y, 0),
            turn=angle,
            accent={(7, j): BLUE for j in [1, 3, 5]},
        )

    if central:
        spindle(
            m,
            [
                (-0.68, 4.12, INK),
                (0.2, 4.12, BLUE),
                (0.29, 4.06, GOLD),
                (0.35, 3.85, RIDGE),
                (0.44, 3.72, INK),
                (0.53, 3.51, BLUE),
            ],
            16,
        )
        rock(0, 0.65, 15, 1.63, 0.12)
        for i in range(3):
            a = TAU * (i + 0.33) / 3
            rock(
                math.cos(a) * 2.59, math.sin(a) * 2.54, [6.1, 8.35, 10.38][i], 0.889, a
            )
        torus(m, 9.98, 1.88, 0.059)
    else:
        rock(0, 0, 4.6, 0.716, 0.03)
    return m.finish(closed=True)


def outcrop(m, seed, height, face, cliff=False):
    """Split boulder with a sloping crown. All strata share the same rims."""
    from random import Random

    rng = Random(seed)
    n = 8 if cliff else 7
    profile = []
    for k in range(n):
        a = (k + rng.uniform(-0.17, 0.17)) * TAU / n
        r = rng.uniform(0.87, 1.1)
        profile.append(
            Vector((r * math.cos(a), r * math.sin(a), rng.uniform(-0.12, 0.12)))
        )
    stretch = (1.33, 0.79) if cliff else (1.0, rng.uniform(0.74, 1.0))
    lean = rng.uniform(-0.24, 0.24)
    slope = rng.uniform(-0.17, 0.17)
    bands = [
        (-0.42, 0.88, face),
        (0.21, 1.0, face),
        (0.74, 0.904, face),
        (0.95, 0.729, face),
        (1.0, 0.51, face),
    ]
    cap = "Moss" if cliff else "RockLight" if face == "Rock" else IVORY
    rings = []
    for z, r, _ in bands:
        pts = []
        for d in profile:
            x = d.x * r + lean * z
            y = d.y * r
            tilt = (slope * x + d.z) * min(z, 0.76)
            pts.append((stretch[0] * x, stretch[1] * y, (z + tilt) * height))
        rings.append(row(m, pts))

    def stripe(course, j):
        if course == 3 and (not cliff or (j + seed) % 4):
            return cap
        if course == 2 and (j + seed) % 3:
            return "RockLight" if face == "Rock" else IVORY
        return face

    skin(m, rings, stripe, (face, cap))
    return m.finish(closed=True)


def cache(m, golden):
    # The playable pickup appears above the socket.
    spindle(
        m,
        [
            (-0.39, 0.712, INK),
            (0.018, 0.747, SAND),
            (0.077, 0.676, GOLD if golden else IVORY),
            (0.13, 0.568, BRASS if golden else RIDGE),
            (0.136, 0.477, BLUE),
            (0.144, 0.402, RIDGE),
        ],
        10,
    )
    if golden:
        spindle(
            m, [(0.139, 0.192, GOLD), (0.318, 0.157, AQUA), (0.642, 0.021, AQUA)], 6
        )
    return m.finish(closed=True)


def banner(m):
    # Cut the chevron in the fabric and follow the same folds with the hem.
    spindle(
        m,
        [
            (-0.4, 0.15, INK),
            (0.095, 0.18, GOLD),
            (0.18, 0.086, BRASS),
            (3.97, 0.062, GOLD),
            (4.13, 0.13, TRIM),
            (4.44, 0.015, TRIM),
        ],
        7,
    )
    profiles = []
    for k in range(9):
        t = k / 8
        x = 0.124 * math.sin(7.5 * t)
        bottom = 1.5 + 0.39 * abs(2 * t - 1)
        top = 3.88 - 0.17 * math.sin(3 * t)
        z = [bottom, bottom + 0.093, 2.52, 2.91, top - 0.084, top]
        profiles.append(
            row(m, [(x + 0.024 * t * (h - 2), 0.045 + t * 1.07, h) for h in z])
        )
    for k, (a, b) in enumerate(zip(profiles, profiles[1:])):
        for j in range(len(a) - 1):
            paint = GOLD if j in (0, 4) or (j == 2 and 3 <= k <= 4) else "Banner"
            m._faces([m.bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))], paint)
    return m.finish()
