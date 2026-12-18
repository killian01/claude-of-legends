"""Ashvyn's spectral bombardment. Built with duel.py, +X along the shot."""

from math import cos, sin, tau, pi

import paint as p

void, black, steel = "030109", "100920", "443d57"
shade, violet, fire, spark = "270d65", "5010cc", "8245ff", "b49aff"


def sculpt(sweep):
    # The leading edge sits at the tip. Crossed sheets keep the meteor
    # luminous from overhead as well as at a low camera angle.
    for j in range(2):
        rows = []
        for x, w in [
            (0, 0.008),
            (-0.06, 0.37),
            (-0.16, 0.44),
            (-0.34, 0.28),
            (-0.7, 0.11),
            (-1, 0.001),
        ]:
            rows.append(
                [
                    (x, k * w * j, k * w * (1 - j))
                    for k in [-1, -0.41, -0.10, 0, 0.10, 0.41, 1]
                ]
            )
        sweep(rows, [void, "391097", fire, "efdcff", fire, "391097", void])
    # Forks torn off the hot column by the slipstream.
    for j in range(5):
        rows = []
        for i in range(11):
            t = i / 10
            a = tau * j / 5 + t * 1.94
            r = 0.02 + 0.32 * sin(pi * t) + 0.08 * t
            w = 0.002 + 0.088 * sin(pi * t) ** 0.68 * (1 - t)
            rows.append(
                [
                    (
                        -0.04 - t * (0.53 + 0.24 * sin(j * 2.8)),
                        (r + k * w) * cos(a),
                        (r + k * w) * sin(a),
                    )
                    for k in [-1, 0, 1]
                ]
            )
        sweep(rows, [shade, spark if j % 2 else fire, void])
    for j in range(13):
        a = j * 2.4
        r = 0.32 + 0.16 * sin(j * 3.13 + 0.2) + 0.14 * cos(j * 1.63)
        x = -0.39 + 0.28 * cos(j * 2.71)
        sweep(
            [
                [
                    (x - d, (r + k * w) * cos(a), (r + k * w) * sin(a))
                    for k in [-1, 0, 1]
                ]
                for d, w in [(0, 0.001), (0.016, 0.026), (0.061 + 0.04 * sin(j), 0.001)]
            ],
            [violet, "ffdeff", fire],
        )
    p.save("meteor", (27, 4, 0))

    # A ragged crown flares out along the ground at each point of contact.
    rows = []
    for i in range(49):
        a = i * tau / 48
        h = (0.11 + 0.89 * sin(a * 7) ** 2) * (1 if i % 2 else 0.17)
        rows.append(
            [
                (r * cos(a), y, r * sin(a))
                for r, y in [
                    (0, 0),
                    (0.22, 0.05),
                    (0.51, 0.02),
                    (0.57, 0.08),
                    (0.65 + 0.35 * h, h),
                ]
            ]
        )
    sweep(rows, ["fff5ff", fire, shade, spark, void])
    p.save("impactCrown", (29, 4, 0))

    # Impact crater, radial, with branching faults rather than a clean ring.
    for j in range(15):
        a = j * tau / 15
        reach = 0.68 + 0.28 * sin(a * 2.7) ** 2
        for sign in [1, -1]:
            row = []
            for r, turn, width in [
                (0.05, 0, 0.129),
                (0.28, 0.134, 0.061),
                (0.405, -0.013, 0.044),
                (0.615, 0.081, 0.017),
                (0.67, 0.055, 0.024),
                (1, 0.14, 0.001),
            ]:
                distance = r * reach * (1 if sign == 1 else 0.71)
                k = a + turn * sign
                row.append(
                    [
                        (
                            distance * cos(k + width * s),
                            0.023,
                            distance * sin(k + width * s),
                        )
                        for s in [-1, 0, 1]
                    ]
                )
            sweep(row, [shade, spark if sign == 1 else violet, violet])
    p.save("eclipseFaults", (32, 7, 0))
    # A piece of ground with the exposed underside still burning.
    sweep(
        [
            [
                (x * w + dx, y, z * w)
                for x, z in [
                    (-0.76, -0.85),
                    (0.44, -0.68),
                    (0.84, -0.25),
                    (0.52, 0.84),
                    (-0.73, 0.93),
                    (-0.76, -0.85),
                ]
            ]
            for w, y, dx in [
                (0.22, 0, 0),
                (0.96, 0.27, 0),
                (0.7, 0.74, 0.16),
                (0.012, 1, 0.41),
            ]
        ],
        [void, shade, fire, black, steel, void],
    )
    p.save("eclipseShard", (34, 6, 0))
