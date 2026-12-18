"""Orchard ironwork. Build each reusable fitting once, upright in Blender Z."""

import math

import bpy

BLACK, IRON, STEEL, EDGE, POLISH = "1a202b", "36404f", "536073", "8c8987", "b5b2ab"
ROCK, BASALT = "2b3643", "1b2634"
DARK, COPPER, BRASS, BRIGHT = "39251e", "734932", "996e46", "c59458"
EMBER = "ff7625"
PALETTE = (
    EMBER,
    BLACK,
    IRON,
    STEEL,
    EDGE,
    POLISH,
    ROCK,
    BASALT,
    DARK,
    COPPER,
    BRASS,
    BRIGHT,
)

# Profiles of the post, shoe and handrail. The builder also uses these
# dimensions to verify the sockets at the end of every straight or bent bay.
POST = [
    (-0.215, 0.32, BLACK),
    (0.087, 0.32, IRON),
    (0.169, 0.268, BRASS),
    (0.198, 0.25, BLACK),
    (0.293, 0.172, IRON),
    (0.795, 0.169, STEEL),
    (0.972, 0.224, BLACK),
    (1.022, 0.244, COPPER),
    (1.072, 0.246, STEEL),
    (1.121, 0.212, IRON),
    (1.165, 0.162, STEEL),
]
SILL = [
    (-0.21, 0.226, BLACK),
    (0.055, 0.218, BASALT),
    (0.121, 0.174, IRON),
    (0.144, 0.177, STEEL),
    (0.184, 0.144, BLACK),
    (0.223, 0.121, IRON),
]
RAIL = [
    (0.668, 0.065, BLACK),
    (0.704, 0.108, IRON),
    (0.84, 0.108, STEEL),
    (0.862, 0.11, COPPER),
    (0.884, 0.107, EDGE),
    (0.908, 0.067, IRON),
]


def shaft(piece, rows, corner):
    sections = []
    for z, r, _ in rows:
        t = r * (1 - corner)
        sections.append(
            piece.section(
                [
                    (x, y, z)
                    for x, y in [
                        (-t, -r),
                        (t, -r),
                        (r, -t),
                        (r, t),
                        (t, r),
                        (-t, r),
                        (-r, t),
                        (-r, -t),
                    ]
                ]
            )
        )
    piece.skin(sections, lambda j, i: rows[j][2], BLACK, rows[-1][2])


def blade(piece, h, height, width, depth):
    # The shoulders hook back beneath the centre ridge. Adjacent faces
    # share the cutting edge and carry different corner colours.
    rows = []
    for mid, edge, lobe, thick in [
        (-0.042, -0.042, 0.32, 0.46),
        (0.16, 0.113, 0.34, 0.64),
        (0.264, 0.035, 1.0, 0.96),
        (0.369, 0.262, 0.765, 1.0),
        (0.582, 0.543, 0.43, 0.814),
        (0.998, 0.998, 0.016, 0.028),
    ]:
        rows.append(
            piece.section(
                [
                    (
                        u * width * lobe,
                        v * depth * thick,
                        h + height * (mid + (edge - mid) * abs(u)),
                    )
                    for u, v in [
                        (-1, 0),
                        (-0.694, -0.39),
                        (0, -1),
                        (0.694, -0.39),
                        (1, 0),
                        (0.694, 0.39),
                        (0, 1),
                        (-0.694, 0.39),
                    ]
                ]
            )
        )

    def face(j, i):
        side = (i - 1) % 4
        if j < 2:
            return (STEEL, BLACK, IRON, STEEL)[side]
        return (POLISH, STEEL, IRON, EDGE)[side]

    piece.skin(rows, face, BLACK, POLISH)


def post(piece):
    shaft(piece, POST, 0.59)
    blade(piece, 1.129, 0.912, 0.277, 0.15)
    for s in (-1, 1):
        outline = [
            (-0.121, 0.916),
            (0, 0.821),
            (0.121, 0.916),
            (0.084, 0.445),
            (0, 0.274),
            (-0.084, 0.445),
        ]
        rings = [
            piece.section(
                [(x * s * k, s * y, 0.691 + (z - 0.691) * k) for x, z in outline]
            )
            for y, k in [(0.118, 1), (0.201, 0.972), (0.219, 0.86)]
        ]
        piece.skin(rings, lambda j, i: (IRON, STEEL)[j], BLACK, ROCK)
        rim = piece.section(
            [
                (x * s, 0.226 * s, z)
                for x, z in [(0, 0.826), (0.046, 0.678), (0, 0.37), (-0.046, 0.678)]
            ]
        )
        tip = piece.section([(0, 0.302 * s, 0.629)])[0]
        for i, col in enumerate((BRASS, DARK, COPPER, BRIGHT)):
            piece.face([rim[i - 1], rim[i], tip], col)
            # Seat the bronze badge in the plate behind it.
            a, b = (piece.vertices[rim[j]] for j in (i - 1, i))
            back = piece.section([(p[0], 0.209 * s, p[2]) for p in (a, b)])
            piece.face([*back, rim[i], rim[i - 1]], IRON)


def picket(piece, tall):
    h = 1.034 if tall else 0.984
    shaft(
        piece,
        [
            (0.155, 0.084, IRON),
            (0.26, 0.084, STEEL),
            (0.322, 0.05, IRON),
            (h - 0.074, 0.056, STEEL),
            (h - 0.062, 0.105, DARK),
            (h - 0.017, 0.103, IRON),
            (h + 0.012, 0.075, BLACK),
        ],
        0.35,
    )
    blade(piece, h, 0.654 if tall else 0.417, 0.164 if tall else 0.127, 0.068)
    # A single rivet through the rail, visible on both sides.
    rings = [
        piece.section(
            [
                (0.052 * r * math.cos(a), y, 0.765 + 0.052 * r * math.sin(a))
                for a in (i * math.tau / 6 for i in range(6))
            ]
        )
        for y, r in [(0.146, 0.63), (0.124, 1), (-0.124, 1), (-0.146, 0.63)]
    ]
    piece.skin(rings, lambda j, i: IRON if j == 1 else COPPER, BRASS, BRASS)


def crest(piece):
    # A short mortised socket for battlements with no through rail.
    shaft(
        piece,
        [
            (-0.25, 0.102, BLACK),
            (0.03, 0.113, IRON),
            (0.07, 0.135, BRASS),
            (0.103, 0.134, IRON),
            (0.162, 0.079, STEEL),
        ],
        0.48,
    )
    blade(piece, 0.132, 0.737, 0.193, 0.094)


def stake(piece):
    """Long buried shank for the clefts between the jungle rocks."""
    shaft(
        piece,
        [
            (-3.48, 0.18, BLACK),
            (-0.35, 0.117, IRON),
            (-0.234, 0.158, COPPER),
            (-0.194, 0.159, BLACK),
            (-0.066, 0.168, STEEL),
            (-0.026, 0.138, BRASS),
            (0.048, 0.098, BLACK),
        ],
        0.52,
    )
    blade(piece, 0, 1.24, 0.273, 0.128)


def radial(piece, angle, radius, sculpt, *args, lean=0):
    """Build in a tangent frame. The section faces outward along local -Y."""
    start = len(piece.vertices)
    sculpt(piece, *args)
    c, s = math.cos(angle), math.sin(angle)
    for i in range(start, len(piece.vertices)):
        x, y, z = piece.vertices[i]
        r = radius - y + lean * z
        piece.vertices[i] = (r * c - x * s, r * s + x * c, z)


def finial(piece):
    # The hollow between the swept-up side blades and the main spear
    # stays readable from above. The tangs pass inside the castellated cap.
    shaft(
        piece,
        [
            (-0.18, 0.79, BLACK),
            (0.046, 0.82, IRON),
            (0.156, 0.735, STEEL),
            (0.224, 0.515, BLACK),
            (0.423, 0.414, IRON),
            (0.478, 0.45, COPPER),
            (0.541, 0.398, STEEL),
        ],
        0.51,
    )
    blade(piece, 0.461, 2.24, 0.563, 0.324)
    for side in (0, math.pi):
        radial(piece, side, 0.635, blade, 0.014, 1.396, 0.264, 0.162, lean=0.223)


def cage_rib(piece):
    # One folded bar, flared over the crown and tightened at the waist.
    rows = []
    for z, r, w in [
        (0.073, 0.499, 0.079),
        (0.269, 0.545, 0.069),
        (0.533, 0.462, 0.041),
        (1.016, 0.483, 0.049),
        (1.148, 0.56, 0.075),
        (1.259, 0.50, 0.064),
    ]:
        rows.append(
            piece.section(
                [
                    (x * w, y - r, z)
                    for x, y in [
                        (-1, 0.087),
                        (-1, 0.005),
                        (0, -0.041),
                        (1, 0.005),
                        (1, 0.087),
                    ]
                ]
            )
        )
    piece.skin(rows, lambda j, i: (BLACK, IRON, STEEL, IRON, ROCK)[i], BLACK, IRON)


def grille(piece, angle, top):
    """Two bent strips join the side ribs with a lozenge of light between."""
    rows = []
    for step in range(5):
        a = angle + 0.039 + step * (math.tau / 6 - 0.078) / 4
        x, y = math.cos(a), math.sin(a)
        t = 1 - abs(step - 2) / 2
        z = 0.71 + (0.052 + 0.36 * t if top else -0.052 - 0.425 * t)
        r = 0.46 + 0.045 * t
        rows.append(
            piece.section(
                [
                    (x * (r + dr), y * (r + dr), z + dz)
                    for dr, dz in [
                        (-0.039, -0.026),
                        (-0.039, 0.026),
                        (0.017, 0.041),
                        (0.039, 0),
                        (0.017, -0.041),
                    ]
                ]
            )
        )
    piece.skin(rows, lambda j, i: (IRON, BLACK, STEEL, IRON, ROCK)[i], BLACK, BLACK)


def lantern(piece):
    # A recessed coal bed and six narrow fire windows. Only the glass
    # carries the ember paint, leaving the cage in silhouette.
    shaft(
        piece,
        [
            (-0.128, 0.462, BLACK),
            (0.021, 0.527, IRON),
            (0.103, 0.57, STEEL),
            (0.159, 0.57, COPPER),
            (0.192, 0.512, BLACK),
            (0.267, 0.391, IRON),
            (0.331, 0.292, EMBER),
            (0.662, 0.361, EMBER),
            (0.985, 0.316, EMBER),
            (1.056, 0.285, BLACK),
            (1.116, 0.494, IRON),
            (1.157, 0.581, STEEL),
            (1.238, 0.561, IRON),
            (1.301, 0.472, BLACK),
            (1.395, 0.272, STEEL),
            (1.426, 0.176, BLACK),
        ],
        0.59,
    )
    for k in range(6):
        a = k * math.tau / 6
        radial(piece, a, 0, cage_rib)
        grille(piece, a, True)
        grille(piece, a, False)
        if k % 2 == 0:
            radial(piece, a, 0.334, blade, 1.18, 0.466, 0.095, 0.061, lean=0.113)
    blade(piece, 1.385, 0.642, 0.174, 0.124)


def merlons(piece):
    # An open parapet around the brazier. Each block has a battered
    # shoulder and a blade set into the mortise above it.
    for i in range(8):
        a = (i + 0.5) * math.tau / 8
        h = 0.645 if i % 2 else 0.411
        radial(
            piece,
            a,
            0.89,
            shaft,
            [
                (-0.157, 0.259, BLACK),
                (0.038, 0.285, ROCK),
                (0.125, 0.301, IRON),
                (h - 0.074, 0.265, STEEL),
                (h, 0.22, IRON),
            ],
            0.31,
        )
        radial(
            piece,
            a,
            0.89,
            blade,
            h - 0.062,
            0.878 if i % 2 else 0.59,
            0.208,
            0.139,
            lean=0.112,
        )


def place(stone, instances):
    for kind, sculpt in [
        ("Post", post),
        ("Pike", lambda p: picket(p, True)),
        ("Tooth", lambda p: picket(p, False)),
        ("Crest", crest),
        ("Stake", stake),
        ("Finial", finial),
        ("Lantern", lantern),
        ("Merlons", merlons),
    ]:
        shape = stone()
        sculpt(shape)
        group = bpy.data.objects.new("Balustrade_Fer_" + kind, None)
        bpy.context.scene.collection.objects.link(group)
        assert instances[kind], f"No placements for {kind}"
        template = shape.link(kind)
        for i, (p, z, yaw, scale) in enumerate(instances[kind]):
            obj = template if i == 0 else bpy.data.objects.new(kind, template.data)
            if i:
                bpy.context.scene.collection.objects.link(obj)
            obj.parent = group
            obj.location = (*p, z)
            obj.rotation_euler.z = yaw
            obj.scale = (scale,) * 3
        print(kind, len(instances[kind]), "placements")
