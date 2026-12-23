"""Rest sculpture, in game axes. Both rungs share every joint and UV island."""

import math
from mathutils import Vector
from siltwight_paint import uv


def V(x, y, z):
    return Vector((x, y, z))


HIPS = V(0, 0.54, -0.06)
NECK = V(0, 0.956, 0.135)
SKULL = V(0, 1.072, 0.219)
JAW = SKULL + V(0, -0.063, -0.018)
SHOULDER = V(0.265, 0.915, 0.026)
ELBOW = V(0.41, 0.68, 0.156)
WRIST = V(0.423, 0.54, 0.432)
HIP = V(0.114, 0.53, -0.06)
KNEE = V(0.177, 0.304, 0.127)
ANKLE = V(0.174, 0.061, -0.04)
SIDES = ((-1, 'l'), (1, 'r'))


def mirror(v, s):
    return V(s * v.x, v.y, v.z)


class Sculpture:
    def __init__(self, low):
        self.low = low
        self.faces = []
        self.part = 'head'
        self.sign = 1
        self.extra = False

    def face(self, tile, points, coords=None, light=0, flat=False):
        if coords is None:
            coords = (
                [(0.14, 0.14), (0.86, 0.14), (0.5, 0.91)]
                if len(points) == 3
                else [(0.08, 0.08), (0.92, 0.08), (0.92, 0.92), (0.08, 0.92)]
            )
        corners = [(mirror(p, self.sign), uv(tile, *st)) for p, st in zip(points, coords)]
        for i in range(1, len(corners) - 1):
            tri = [corners[0], corners[i], corners[i + 1]][:: self.sign]
            self.faces.append((self.part, light, int(self.extra), flat, tri))

    def strip(self, tile, rows, closed=False, flat=False):
        n = len(rows[0])
        last = n if closed else n - 1
        for i, (r, t) in enumerate(zip(rows, rows[1:])):
            v, w = i / (len(rows) - 1), (i + 1) / (len(rows) - 1)
            for k in range(last):
                j = (k + 1) % n
                a, b = k / last, (k + 1) / last
                self.face(
                    tile, [r[k], r[j], t[j], t[k]], [(a, v), (b, v), (b, w), (a, w)], flat=flat
                )

    def shaft(self, tile, path, radii, sides, ref=V(1, 0, 0), squash=1, caps=False):
        # Parallel transport the section so the ulna and tibia never twist shut.
        rows = []
        for i, (p, r) in enumerate(zip(path, radii)):
            d = (path[min(len(path) - 1, i + 1)] - path[max(0, i - 1)]).normalized()
            b = d.cross(ref).normalized()
            ref = b.cross(d)
            rows.append(
                [
                    p
                    + r
                    * (
                        ref * math.cos(j * math.tau / sides)
                        + b * squash * math.sin(j * math.tau / sides)
                    )
                    for j in range(sides)
                ]
            )
        self.strip(tile, rows, True)
        if caps:
            self.face(tile, rows[0][::-1], [(0.5, 0.35)] * sides, flat=True)
            self.face(tile, rows[-1], [(0.5, 0.6)] * sides, flat=True)

    def ribbon(self, tile, base, mid, end, width, axis=V(1, 0, 0)):
        a, b = axis * width * 0.5, axis * width * 0.37
        self.face(
            tile, [base - a, base + a, mid + b, mid - a], [(0, 1), (1, 1), (1, 0.49), (0, 0.43)]
        )
        self.face(tile, [mid - a, mid + b, end], [(0, 0.43), (1, 0.49), (0.35, 0)])

    def skull(self):
        # Millimetres around the ear line. The brow overhangs the inset orbits,
        # the zygomatic arch returns under them to a very narrow dental arcade.
        def p(x, y, z):
            return SKULL + V(x, y, z) * 0.001

        for self.sign, _ in SIDES:
            self.part = 'head'

            def bone(*pts, tile='face', flat=False):
                if tile == 'joint':
                    self.face(tile, pts)
                    return
                self.face(
                    tile,
                    pts,
                    [(0.5 + (q.x * self.sign) / 0.34, (q.y - SKULL.y + 0.115) / 0.30) for q in pts],
                    flat=flat,
                )

            rings = [
                [
                    (0, 28, 155),
                    (78, 53, 143),
                    (135, 39, 94),
                    (151, 16, -4),
                    (108, 5, -114),
                    (0, 0, -148),
                ],
                [
                    (0, 100, 137),
                    (75, 105, 117),
                    (125, 88, 77),
                    (148, 76, -16),
                    (101, 75, -109),
                    (0, 74, -139),
                ],
                [
                    (0, 151, 82),
                    (57, 150, 71),
                    (92, 144, 36),
                    (101, 141, -18),
                    (72, 136, -77),
                    (0, 136, -100),
                ],
            ]
            rows = [[p(*v) for v in r] for r in rings]
            if self.low:
                rows.pop(1)
            for r, t in zip(rows, rows[1:]):
                for i in range(5):
                    bone(r[i], r[i + 1], t[i + 1], t[i], tile='face' if i < 3 else 'crown')
            top = p(0, 174, -9)
            for i in range(5):
                bone(rows[-1][i], rows[-1][i + 1], top, tile='face' if i < 3 else 'crown')
            bridge, brow, temple, ear, back, nape = rows[0]
            base = [p(103, -62, 32), p(111, -66, -16), p(75, -80, -87), p(0, -85, -108)]
            for i in range(3):
                bone(base[i], base[i + 1], rows[0][i + 3], rows[0][i + 2], tile='crown')
            bone(*base, p(0, -78, 58), tile='dark')
            lip, canine, molar = p(0, -93, 155), p(48, -94, 142), p(77, -87, 96)
            nose, nare = p(0, -18, 167), p(26, -71, 154)
            cheek = p(134, -40, 103)
            # Inner, upper inner, outer brow, temple, cheek, floor, tear duct.
            rim = [
                p(15, -9, 158),
                p(24, 4, 169),
                p(96, 36, 151),
                p(122, 9, 119),
                p(115, -25, 124),
                p(75, -46, 146),
                p(34, -39, 154),
            ]
            a, b, c, d, e, f, g = rim
            bone(a, b, bridge, nose)
            bone(b, c, brow, bridge)
            bone(c, d, temple, brow)
            bone(d, e, cheek, temple)
            bone(cheek, base[0], temple)
            bone(e, f, molar, cheek)
            bone(cheek, molar, base[0])
            self.face('dark', [base[0], molar, canine, p(0, -78, 58)])
            bone(f, g, canine, molar)
            bone(g, nare, canine)
            bone(g, a, nose, nare)
            bone(nare, p(0, -75, 157), lip, canine)
            self.face('dark', [nose, p(0, -75, 157), nare])
            # Shade from a soot-black lip to a pin of light at the deep end.
            center = p(67, -6, 125)

            def eye(q):
                return (0.5 + (q.x - 0.067) / 0.104, 0.5 + (q.y - SKULL.y + 0.005) / 0.082)

            for i, r in enumerate(rim):
                s = rim[(i + 1) % len(rim)]
                self.face('socket', [r, s, center], [eye(r), eye(s), (0.5, 0.5)], 2, True)

            # Incisors and canines with chipped lower edges. Dark throat
            # belongs to the skull, the mandible swings free underneath.
            self.face(
                'dark', [lip, canine, molar, p(64, -157, 76), p(0, -171, 77)], [(0.5, 0.5)] * 5
            )
            chin, angle, hinge = p(0, -192, 112), p(70, -171, 78), p(93, -47, -12)
            self.part = 'jaw'
            gum, corner = p(0, -163, 126), p(61, -157, 96)
            bone(chin, angle, corner, gum, tile='joint')
            bone(angle, p(86, -152, 8), hinge, corner, tile='joint')
            bone(hinge, p(86, -152, 8), p(59, -154, 25), p(75, -64, -6), tile='joint')
            bone(chin, p(0, -181, 84), p(59, -154, 25), angle, tile='joint')
            if not self.low:
                bone(angle, p(59, -154, 25), p(86, -152, 8), tile='joint')
                bone(corner, hinge, p(75, -64, -6), p(46, -152, 76), tile='joint')
                bone(gum, corner, p(46, -152, 76), p(0, -161, 103), tile='joint')
            for upper in (True, False):
                self.part = 'head' if upper else 'jaw'
                path = (lip, canine, molar) if upper else (gum, corner)
                for j, (u, v) in enumerate(zip(path, path[1:])):
                    count = 1 if self.low else (3 if j == 0 else 2)
                    for i in range(count):
                        h = (-1 if upper else 1) * (0.021 + (i % 2) * 0.006)
                        if not self.low and (self.sign, upper, j, i) in (
                            (1, True, 0, 1),
                            (-1, False, 0, 2),
                        ):
                            h *= 0.36
                        start, end = u.lerp(v, i / count), u.lerp(v, (i + 1) / count)
                        left, right = start.lerp(end, 0.075), end.lerp(start, 0.07)
                        self.face(
                            'teeth',
                            [start, end, right + V(0, h, 0.001), left + V(0, h - 0.003, 0.001)],
                            [(0, 0), (1 / 8, 0), (1 / 8, 1), (0, 1)],
                        )
        self.sign = 1

    def trunk(self):
        self.part = 'chest'
        spine = [
            V(0, 0.54, -0.061),
            V(0, 0.693, -0.112),
            V(0, 0.876, -0.112),
            V(0, 0.953, -0.028),
            NECK + V(0, 0.04, 0.025),
        ]
        self.shaft('spine', spine, [0.049, 0.041, 0.045, 0.053, 0.041], 3 if self.low else 5)
        for self.sign, _ in SIDES:
            # Back of the shroud inside the cage. A dark interval between
            # adjacent ribs is as important as the ribs themselves.
            self.strip(
                'cloth',
                [
                    [V(0, y, -0.066), V(w, y, -0.018), V(0.57 * w, y, z)]
                    for y, w, z in (
                        (0.605, 0.09, 0.04),
                        (0.78, 0.198, 0.132),
                        (0.922, 0.185, 0.084),
                    )
                ],
            )
            for i, (y, w, z) in enumerate(
                (
                    (0.875, 0.193, 0.165),
                    (0.81, 0.221, 0.172),
                    (0.744, 0.206, 0.143),
                    (0.68, 0.175, 0.1),
                )
            ):
                if i == 3 and self.low:
                    continue
                path = [
                    V(0.014, y + 0.038, -0.113),
                    V(w * 0.73, y + 0.027, -0.084),
                    V(w, y - 0.018, 0.039),
                    V(w * 0.75, y - 0.042, z * 0.87),
                    V(0.044 + i * 0.007, y - 0.011 - i * 0.01, z),
                ]
                radii = [0.021, 0.025, 0.023, 0.02, 0.014]
                if self.low:
                    self.strip(
                        'rib',
                        [[q + V(0, 0.023, 0), q - V(0, 0.023, 0)] for q in path[0:3] + path[4:]],
                    )
                else:
                    self.shaft('rib', path, radii, 3, V(0, 1, 0), 0.66)
            self.shaft(
                'joint',
                [V(0.017, 0.873, 0.15), V(0.153, 0.923, 0.109), SHOULDER],
                [0.02, 0.026, 0.046],
                3 if self.low else 4,
            )
            self.face(
                'joint',
                [
                    V(0.06, 0.955, -0.069),
                    V(0.22, 0.96, -0.065),
                    V(0.256, 0.913, 0.017),
                    V(0.144, 0.796, -0.099),
                ],
            )
            self.face(
                'joint', [V(0.06, 0.955, -0.069), V(0.111, 0.933, 0.059), V(0.256, 0.913, 0.017)]
            )
            self.part = 'pelvis'
            crest, wing, tail = (
                V(0.064, 0.573, -0.1),
                V(0.174, 0.609, -0.055),
                V(0.155, 0.565, 0.025),
            )
            pubis, root = V(0, 0.48, 0.019), V(0, 0.56, -0.119)
            self.face('joint', [root, crest, wing, HIP])
            self.face('joint', [HIP, wing, tail, V(0.085, 0.517, 0.028)])
            self.face('joint', [root, HIP, pubis])
            self.face('rib', [HIP, V(0.085, 0.517, 0.028), pubis])
            if not self.low:
                self.shaft(
                    'joint',
                    [wing, tail, V(0.092, 0.526, 0.023), pubis],
                    [0.021, 0.025, 0.019, 0.016],
                    3,
                )
            self.part = 'chest'
        self.sign = 1
        self.shaft(
            'joint',
            [V(0, 0.902, 0.135), V(0, 0.844, 0.174), V(0, 0.683, 0.125)],
            [0.049, 0.032, 0.017],
            3,
        )

    def limb(self, start, end, width, bow=0, pair=False):
        d = end - start
        shift = V(1, 0, 0) * bow
        if self.low:
            self.shaft(
                'bone',
                [start - d * 0.055, start + d * 0.49 + shift, end + d * 0.05],
                [width * 1.14, width * 0.56, width],
                3,
                caps=True,
            )
            return
        self.shaft(
            'bone',
            [
                start - d * 0.082,
                start + d * 0.06,
                start + d * 0.28 + shift * 0.8,
                start + d * 0.72 + shift,
                end - d * 0.065,
                end + d * 0.051,
            ],
            [width * 0.54, width, width * 0.48, width * 0.4, width * 0.84, width * 0.52],
            4,
            squash=0.92,
            caps=True,
        )
        if pair:
            self.shaft(
                'rib',
                [start, start + d * 0.35 + V(0.033, 0, -0.013), end + V(0.013, 0, 0)],
                [0.021, 0.015, 0.022],
                3,
            )

    def limbs(self):
        for self.sign, side in SIDES:
            self.part = 'thigh_' + side
            self.limb(HIP, KNEE, 0.053, 0.009)
            self.part = 'shin_' + side
            self.limb(KNEE, ANKLE, 0.045, -0.012, True)
            if not self.low:
                self.shaft(
                    'joint',
                    [
                        KNEE + V(0, 0.043, 0.033),
                        KNEE + V(0, 0.01, 0.05),
                        KNEE + V(0, -0.046, 0.043),
                    ],
                    [0.018, 0.038, 0.009],
                    4,
                    squash=0.59,
                )
            self.part = 'foot_' + side
            foot = []
            for x, y, z, w in (
                (0.174, 0.065, -0.053, 0.035),
                (0.179, 0.067, 0.028, 0.041),
                (0.196, 0.032, 0.117, 0.059),
            ):
                foot.append([V(x - w, 0, z), V(x, y, z), V(x + w, 0, z)])
            self.strip('bone', foot)
            self.face('silt', foot[0])
            self.face('silt', foot[-1])
            for i in range(3 if self.low else 5):
                k = i - (1 if self.low else 2)
                root = V(0.196 + k * (0.037 if self.low else 0.022), 0.013, 0.105)
                toe = root + V(0.012 + k * 0.007, -0.012, 0.059 - k * 0.006)
                self.face('joint', [root - V(0.02, 0, 0), root + V(0.02, 0, 0), toe])
                if not self.low:
                    self.face('joint', [root + V(0.02, 0, 0), root + V(0, 0.018, 0), toe])
            self.part = 'upper_' + side
            self.limb(SHOULDER, ELBOW, 0.058, 0.012)
            self.part = 'fore_' + side
            self.limb(ELBOW, WRIST, 0.046, -0.016, True)
            self.part = 'hand_' + side
            wrist = WRIST
            palm = wrist + V(0.006, -0.031, 0.066)
            self.shaft(
                'joint',
                [wrist - V(0, -0.01, 0.018), palm, palm + V(0.003, -0.017, 0.035)],
                [0.043, 0.076, 0.067],
                3 if self.low else 5,
                squash=0.52,
                caps=True,
            )
            for i in range(4):
                gap = i - 1.5
                root = palm + V(0.037 * gap, -0.008, 0.016)
                middle = root + V(0.027 * gap, -0.049, 0.091 - abs(gap) * 0.014)
                tip = middle + V(gap * 0.007, -0.084 + 0.016 * abs(gap), -0.006)
                if self.low:
                    self.ribbon('bone', root, middle, tip, 0.05)
                else:
                    self.shaft('bone', [root, middle, tip], [0.022, 0.021, 0.005], 3)
            root = palm + V(-0.047, 0.005, -0.037)
            mid, tip = root + V(-0.069, -0.041, 0.039), root + V(-0.077, -0.087, 0.077)
            if self.low:
                self.ribbon('joint', root, mid, tip, 0.05, V(0, 0, 1))
            else:
                self.shaft('joint', [root, mid, tip], [0.026, 0.02, 0.006], 3)
        self.sign = 1

    def crystal(self, base, point, width):
        d = point - base
        a = d.cross(V(0, 0, 1)).normalized() * width
        b = d.normalized().cross(a) * 0.78
        n = 4 if self.low else 5
        rim = [
            base
            + d * (0.4 + 0.064 * (i % 2))
            + a * math.cos(i * math.tau / n)
            + b * math.sin(i * math.tau / n)
            for i in range(n)
        ]
        for i, p in enumerate(rim):
            q = rim[(i + 1) % n]
            u = (0.1, 0.56, 0.27, 0.87, 0.41)[i]
            self.face(
                'glass',
                [p, q, point],
                [(u, 0.33), (u + 0.09, 0.38), (u * 0.66 + 0.21, 0.99)],
                1,
                True,
            )
            self.face('glass', [q, p, base], [(u, 0.55), (u * 0.53, 0.43), (0.02, 0.02)], 1, True)

    def glass(self):
        for s, _ in SIDES:
            self.extra = s == 1
            self.part = 'shard_2' if self.extra else 'shard'
            self.crystal(V(0.029 * s, 0.638, 0.194), V(0.074 * s, 0.888, 0.207), 0.059)
            self.part = 'splinter_2' if self.extra else 'splinter'
            self.crystal(V(0.065 * s, 0.805, -0.046), V(0.244 * s, 1.215, -0.183), 0.076)
        self.extra = False

    def mourner(self):
        # The slab grows out of the wrist. Its carved inset is surrounded
        # by a second, bevelled outline and a broken step on either side.
        self.extra = True
        self.part = 'slab'
        outline = [
            (-0.09, 0.043),
            (-0.173, 0.148),
            (-0.173, 0.421),
            (-0.134, 0.45),
            (-0.124, 0.535),
            (0, 0.617),
            (0.124, 0.535),
            (0.134, 0.45),
            (0.173, 0.421),
            (0.173, 0.148),
            (0.09, 0.043),
        ]
        if self.low:
            outline = [outline[i] for i in (0, 1, 2, 4, 5, 6, 8, 9, 10)]

        def rim(scale, depth):
            return [WRIST + V(x * scale, 0.32 + (y - 0.32) * scale, depth) for x, y in outline]

        back, front = rim(1, -0.068), rim(1, 0.068 if self.low else 0.036)
        self.strip('silt', [back, front], True, True)
        if not self.low:
            edge = rim(0.903, 0.072)
            self.strip('joint', [front, edge], True, True)
            front = edge
        coords = [(0.5 + x / 0.346, (y - 0.043) / 0.574) for x, y in outline]
        for face in (front, back):
            self.face('stone', face, coords, flat=True)
        self.shaft(
            'silt',
            [WRIST + V(0, -0.076, 0), WRIST + V(0, 0.134, 0)],
            [0.056, 0.065],
            3 if self.low else 5,
        )
        if not self.low:
            for x in (-0.11, 0.103):
                self.ribbon(
                    'weed',
                    WRIST + V(x, 0.14, 0.077),
                    WRIST + V(x + 0.062, 0.024, 0.064),
                    WRIST + V(x + 0.063, -0.076, 0.042),
                    0.044,
                )
        # A second pair of shoulder blades stretches through the shroud.
        self.part = 'chest'
        for self.sign, _ in SIDES:
            root, tip = V(0.085, 0.961, -0.087), V(0.368, 0.987, -0.056)
            a, b, c = V(0.153, 1.036, -0.018), V(0.286, 0.978, 0.086), V(0.317, 0.858, 0.003)
            self.face('joint', [root, a, b, tip])
            self.face('cloth', [root, tip, c])
            self.face('joint', [tip, b, c])
            if not self.low:
                self.shaft('bone', [root, a, tip], [0.032, 0.039, 0.013], 4)
                self.face('cloth', [a, V(0.141, 0.904, 0.115), b])
                self.ribbon('cloth', tip, V(0.342, 0.84, -0.09), V(0.33, 0.66, -0.123), 0.088)
        self.sign = 1
        self.extra = False

    def shroud(self):
        # The wet shroud is in separate strips. Anything below the hip
        # crease rides the thigh it clings to, never the opposite leg.
        self.part = 'rags'
        self.ribbon(
            'cloth', V(0.003, 0.533, 0.047), V(-0.023, 0.419, 0.072), V(0.034, 0.256, 0.018), 0.115
        )
        for self.sign, side in SIDES:
            self.part = 'chest'
            self.ribbon(
                'cloth',
                V(0.14, 0.949, -0.076),
                V(0.14, 0.762, -0.14),
                V(0.103, 0.441 if side == 'r' else 0.526, -0.201),
                0.162,
            )
            self.ribbon(
                'weed', V(0.183, 0.847, 0.105), V(0.207, 0.708, 0.116), V(0.17, 0.554, 0.136), 0.053
            )
            self.part = 'thigh_' + side
            mid = HIP.lerp(KNEE, 0.49)
            self.ribbon(
                'cloth',
                HIP + V(0.039, 0.042, -0.015),
                mid + V(0.061, 0, -0.041),
                KNEE + V(0.033, -0.026 if side == 'r' else 0.063, -0.147),
                0.117,
                V(0.29, 0, 1),
            )
            self.part = 'fore_' + side
            along = WRIST - ELBOW
            self.ribbon(
                'weed',
                ELBOW + along * 0.18,
                ELBOW + V(0.041, -0.139, 0.008),
                ELBOW + V(0.007, -0.279, -0.067),
                0.058,
            )
            if self.low:
                continue
            self.part = 'head'
            self.ribbon(
                'weed',
                SKULL + V(0.127, 0.058, -0.064),
                SKULL + V(0.155, -0.037, -0.055),
                SKULL + V(0.119, -0.177, -0.007),
                0.048,
                V(0.46, 0, 0.92),
            )
            self.part = 'chest'
            self.ribbon(
                'cloth',
                V(0.059, 0.964, -0.054),
                V(0.053, 0.791, -0.135),
                V(0.094, 0.56, -0.174),
                0.093,
            )
            self.ribbon(
                'cloth',
                V(0.19, 0.872, -0.061),
                V(0.202, 0.739, -0.069),
                V(0.192, 0.528, -0.141),
                0.096,
                V(0.87, 0, 0.42),
            )
            self.ribbon(
                'weed', V(0.155, 0.781, 0.126), V(0.168, 0.661, 0.119), V(0.19, 0.598, 0.102), 0.027
            )
            # Torn collar with one ragged edge peeking over the clavicle.
            self.strip(
                'cloth',
                [
                    [V(0.049, 0.98, -0.033), V(0.126, 0.989, -0.064), V(0.236, 0.947, -0.033)],
                    [V(0.051, 0.95, 0.132), V(0.147, 0.932, 0.075), V(0.266, 0.935, 0.037)],
                    [V(0.067, 0.891, 0.128), V(0.148, 0.879, 0.151), V(0.24, 0.817, 0.086)],
                ],
            )
            self.part = 'thigh_' + side
            self.ribbon(
                'cloth',
                HIP + V(-0.032, 0.021, 0.063),
                mid + V(-0.014, 0.016, 0.064),
                KNEE + V(-0.047, 0.054 if side == 'r' else -0.012, 0.058),
                0.084,
            )
            self.ribbon(
                'weed',
                mid + V(0.012, 0.06, 0.021),
                mid + V(0.031, -0.059, 0.063),
                KNEE + V(0.048, -0.034, 0.024),
                0.029,
            )
            self.part = 'rags'
            self.ribbon(
                'cloth',
                V(0.045, 0.569, -0.12),
                V(0.091, 0.394, -0.173),
                V(0.052, 0.227, -0.163),
                0.135,
            )
            self.part = 'upper_' + side
            path = ELBOW - SHOULDER
            knot = SHOULDER + path * (0.44 if side == 'l' else 0.64)
            self.shaft(
                'cloth', [knot - path * 0.127, knot, knot + path * 0.096], [0.049, 0.043, 0.045], 4
            )
            self.ribbon(
                'cloth',
                knot,
                knot + V(0.005, -0.106, -0.034),
                knot + V(0.024, -0.201, -0.067),
                0.072,
            )
            self.part = 'fore_' + side
            self.shaft(
                'cloth',
                [WRIST - along * 0.22, WRIST - along * 0.117, WRIST],
                [0.049, 0.059, 0.046],
                4,
            )
            self.ribbon(
                'weed',
                WRIST - along * 0.18,
                WRIST + V(0.042, -0.103, -0.057),
                WRIST + V(0.026, -0.196, -0.089),
                0.045,
            )
            self.ribbon(
                'weed',
                ELBOW,
                ELBOW + V(0.063, -0.104, -0.03),
                ELBOW + V(0.07, -0.19, -0.011),
                0.033,
            )
            self.part = 'shin_' + side
            along = ANKLE - KNEE
            self.shaft('cloth', [ANKLE - along * 0.32, ANKLE - along * 0.11], [0.051, 0.045], 5)
        self.sign = 1
        self.part = 'rags'
        count = 4 if self.low else 9
        band = []
        for y, w in ((0.49, 0.146), (0.543, 0.164)):
            band.append(
                [
                    V(
                        w * math.cos(i * math.tau / count),
                        y + 0.017 * math.cos(i * math.tau / count),
                        -0.06 + 0.114 * math.sin(i * math.tau / count),
                    )
                    for i in range(count)
                ]
            )
        self.strip('cloth', band, True)
        if self.low:
            # The back hem bears the weight of the rags in the crumble.
            self.face('cloth', [V(-0.074, 0.54, -0.127), band[0][3], V(-0.052, 0.227, -0.163)])
        else:
            self.ribbon(
                'cloth',
                V(0.081, 0.53, 0.051),
                V(0.056, 0.364, 0.088),
                V(0.089, 0.291, 0.045),
                0.069,
            )
            self.ribbon(
                'weed',
                V(-0.117, 0.531, 0.045),
                V(-0.081, 0.443, 0.098),
                V(-0.07, 0.369, 0.073),
                0.033,
            )

    def earth(self):
        self.part = 'mound'
        count = 5 if self.low else 9
        for i in range(count):
            angle = math.tau * i / count
            size = 0.054 + 0.023 * math.sin(5.1 * i)
            pos = V(math.cos(angle), 0, math.sin(angle)) * (0.33 + 0.073 * math.cos(3 * angle))
            a, b, c, d = [
                pos + size * V(*v)
                for v in ((-1, 0, 0), (0.5, -0.4, -1), (0.4, -0.23, 1), (0.2, 1.26, 0.15))
            ]
            for points in ([a, b, c], [a, c, d], [a, d, b], [c, b, d]):
                self.face('silt', points, flat=True)

    def build(self):
        self.skull()
        self.trunk()
        self.limbs()
        self.glass()
        self.mourner()
        self.shroud()
        self.earth()
        return self.faces
