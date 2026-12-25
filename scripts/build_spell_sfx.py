"""Roster sound design. Times are seconds, relative to each animation cue."""

import numpy as np

# Each safe-to-interrupt charge ends before the kit's release. Trails end
# independently, when the visual dissolves or the landing is drawn.
SPELL_LENGTHS = {
    "cast_hunters_step": 0.41,
    "cast_lunge": 0.38,
    "cast_shadow_flurry": 0.34,
    "cast_cinder_guard": 0.43,
    "cast_ember_flurry": 0.7,
    "cast_thorn_bolt": 0.42,
    "cast_brambles": 0.94,
    "cast_verdant_shell": 0.77,
    "cast_tide_surge": 0.46,
    "cast_spring": 1.10,
    "cast_undertow": 0.48,
    "cast_great_wave": 0.49,
    "cast_mist_lance": 0.43,
    "cast_mist_veil": 0.91,
    "cast_drifting_step": 0.54,
    "cast_whiteout": 1.62,
    "cast_shield_slam": 0.29,
    "cast_iron_wall": 0.82,
    "cast_earthgrip": 0.41,
    "cast_earthbreak": 0.39,
    "cast_horn_charge": 0.24,
    "cast_challenge": 0.24,
    "cast_tremor": 0.29,
    "cast_faultline": 0.52,
    "cast_pounce": 0.37,
    "cast_savage_sweep": 0.29,
    "cast_primal_howl": 0.96,
    "cast_frenzy": 1.33,
    "cast_piercing_round": 0.29,
    "cast_caltrops": 0.65,
    "cast_backstep": 0.38,
    "cast_horizon_shot": 0.59,
    "cast_lance_drive": 0.24,
    "cast_standard": 0.93,
    "cast_gauntlet": 0.34,
    "cast_oathfield": 1.54,
    "cast_wick_shot": 0.37,
    "cast_hung_lantern": 0.95,
    "cast_changeling": 0.46,
    "cast_exchange": 0.89,
    "guard_land": 1.25,
    "cinder_break": 0.9,
    "guard_sink": 0.42,
    "flurry_blow": 0.95,
    "stead_rise": 0.56,
    "stead_open": 0.95,
    "still_raise": 0.6,
    "still_break": 0.44,
    "shield_wave": 0.49,
    "stone_leap": 0.42,
    "horn_run": 0.39,
    "challenge_call": 0.88,
    "stomp_wave": 0.73,
    "claw_arc": 0.38,
    "rifle_crack": 0.48,
    "horizon_blast": 1.08,
    "wave_crest": 0.68,
    "earthbreak_land": 1.07,
    "horn_land": 0.53,
    "sourpod_burst": 0.71,
    "barb_tail": 0.24,
    "fang_tail": 0.26,
    "thorn_tail": 0.28,
    "surge_tail": 0.37,
    "undertow_tail": 0.36,
    "wave_break": 0.87,
    "ice_tail": 0.40,
    "grip_tail": 0.29,
    "fault_crack": 0.64,
    "round_tail": 0.28,
    "horizon_tail": 0.68,
    "pepper_tail": 0.21,
    "lance_tail": 0.23,
    "gauntlet_tail": 0.36,
    "wick_tail": 0.26,
    "spark_tail": 0.35,
    "cast_wake_village": 0.24,
    "grave_crack": 0.72,
    "grave_knock": 0.38,
    "cast_marked_earth": 0.44,
    "cast_hollow_step": 0.68,
    "cast_open_barrow": 0.5,
    "barrow_open": 1.5,
    "mark_tail": 0.3,
}


def drops(v, at, span, count, base, gain):
    """Short upward bends from individual water droplets."""
    for _ in range(count):
        hz = base * v.rng.uniform(0.7, 2.8)
        v.sweep(
            at + v.rng.uniform(0, span),
            hz,
            2.15 * hz,
            v.rng.uniform(0.012, 0.036),
            gain,
            0.001,
        )


def charge(v, low, high, weight):
    # A shorter release has its own sample. Nothing here anticipates a hit.
    t = v.t / v.t[-1]
    pressure = t**1.8 * (1 + 0.1 * v.noise(10, 52))
    v.mix += weight * pressure * (v.noise(low, high) + 0.33 * v.noise(high, 3 * high))


def shards(v, at, span, count, base, gain):
    for _ in range(count):
        v.ring(
            at + span * v.rng.random() ** 1.6,
            base * v.rng.uniform(0.7, 1.65),
            v.rng.uniform(0.018, 0.064),
            gain,
            0.57,
        )


def detail(v, name):
    """A second material for the existing authored calls and palette picks."""
    if name == "cast_draw":
        v.sweep(0.012, 160, 320, 0.115, 0.21, 0.039, 0.041)
    elif name == "cast_barb":
        v.steel(0.014, 0.31)
        v.sweep(0.026, 1740, 661, 0.086, 0.13, 0.018, 0.017)
    elif name == "cast_eclipse":
        v.sweep(0.062, 76, 195, 0.26, 0.35, 0.07, 0.016)
        v.string(0.32, 0.57)
    elif name == "cast_twin":
        v.ring(0.014, 955, 0.044, 0.19, 0.8)
        v.ring(0.066, 1431, 0.051, 0.18, 0.8)
    elif name == "cast_shroud":
        v.burst(0.015, 0.002, 0.08, 1150, 5340, 0.47)
        v.gust(0.2, 0.083, 0.39, 0.49)
    elif name == "cast_firefist":
        v.sweep(0.005, 106, 291, 0.125, 0.53, 0.027, 0.14)
        v.gust(0.18, 0.077, 0.94, 1.4)
    elif name == "cast_wildroot":
        for i, t in enumerate([0.19, 0.53, 0.8, 0.97, 1.08]):
            v.wood(t, 0.28 + i * 0.115, 1.76)
        charge(v, 69, 244, 0.34)
    # Nisk's tube, running steps, poison coating and planting a closed pod.
    elif name == "cast_sand":
        v.sweep(0.003, 821, 215, 0.068, 0.58, 0.002)
        v.burst(0.009, 0.006, 0.07, 1420, 4310, 0.96)
    elif name == "cast_dash":
        for t in (0.03, 0.145, 0.23, 0.3):
            v.wood(t, 0.46, 0.63)
            v.burst(t, 0.003, 0.017, 1160, 4080, 0.37)
    elif name == "cast_venom":
        v.sweep(0.04, 818, 173, 0.21, 0.38, 0.004, 0.07)
        v.burst(0.22, 0.01, 0.096, 3150, 6600, 0.72)
    elif name == "cast_growth":
        v.sweep(0.018, 380, 103, 0.083, 0.73)
        drops(v, 0.054, 0.18, 9, 176, 0.28)
        v.wood(0.36, 0.69, 0.66)


def action(v, at, level):
    """Steel sliding against a stop, with a second short locking click."""
    v.burst(at, 0.00028, 0.008, 2070, 7150, 0.83 * level)
    v.burst(at + 0.002, 0.00036, 0.016, 348, 1230, 0.87 * level)
    v.burst(at + 0.018, 0.00031, 0.011, 1120, 5330, 0.59 * level)
    v.ring(at + 0.019, 1184, 0.012, 0.15 * level, 0.88)


def rifle(v, name):
    """Muzzle crack, turbulent exhaust, outdoor reflections and cycling."""
    scale, body, echo, cycle = {
        "gunshot": (0.78, 312, 0.11, 0.136),
        "rifle_crack": (1.0, 228, 0.19, 0.171),
        "horizon_blast": (1.64, 162, 0.33, 0.418),
    }[name]
    # A sharp pressure reversal, with a much noisier second front.
    x = v.t / (0.00087 * scale)
    v.mix += 1.94 * (1 - 2 * x) * np.exp(-x)
    v.burst(0, 0.00012, 0.009, 1290, 8200, 2.45)
    v.burst(0.0017, 0.00014, 0.021 * scale, 420, 4120, 2.02)
    v.burst(0.003, 0.0007, 0.031 * scale, body, body * 3.8, 1.84)
    v.burst(0.006, 0.0014, 0.043 * scale, 69, body, 1.49)
    v.mix[:] = np.tanh(v.mix * 1.54)
    # Irregular, successively darker reflections carry the size of the shot.
    for delay, gain in [(0.029, 0.65), (0.057, 0.47), (0.113, 0.29)]:
        at = scale * delay * v.rng.uniform(0.91, 1.09)
        v.burst(at, 0.0011, scale * 0.042, 179, 6280 * gain, gain)
    v.burst(0.041, 0.017, echo * 0.63, 106, 697, 0.21 + echo)
    if name == "horizon_blast":
        v.burst(0.105, 0.014, 0.196, 60, 202, 0.67)
        v.burst(0.278, 0.004, 0.121, 165, 1330, 0.32)
    action(v, cycle, 0.34)


def design_spell(v, name):
    # Ashvyn and Fenn. Bow limbs and bone against a pair of steel blades.
    if name == "cast_hunters_step":
        v.wood(0, 0.53, 0.72)
        v.gust(0.088, 0.064, 1, 1.77)
        v.ring(0.1, 365, 0.076, 0.28, 0.53)
        v.gust(0.2, 0.082, 0.65, 0.66)
    elif name == "barb_tail":
        v.string(0, 0.4)
        v.ring(0.005, 736, 0.066, 0.35, 0.56)
        v.burst(0.01, 0.005, 0.043, 1670, 6180, 0.7)
    elif name == "cast_lunge":
        v.steel(0.003, 0.52)
        v.gust(0.084, 0.05, 0.95, 1.42)
        v.sweep(0.064, 1040, 282, 0.093, 0.26, 0.012, 0.03)
    elif name == "fang_tail":
        for t, hz in [(0, 1220), (0.049, 810)]:
            v.gust(t + 0.034, 0.024, 0.8, hz / 720)
            v.ring(t, hz, 0.04, 0.23, 0.9)
    elif name == "cast_shadow_flurry":
        v.steel(0.002, 0.52)
        v.steel(0.063, 0.33)
        v.sweep(0.017, 480, 73, 0.13, 0.42, 0.009, 0.034)
        charge(v, 139, 785, 0.52)

    # Dain. Fire curling around a shield, or three quick wraps on his fists.
    elif name == "cast_cinder_guard":
        v.gust(0.126, 0.121, 1, 0.72)
        v.coals(0, 0.33, 0.58)
        v.ring(0.023, 315, 0.124, 0.34, 0.54)
    elif name == "guard_land":
        # He comes down, the wall of flame is flung to the edge in a quarter
        # of a second while four basalt slabs grind up round him (220 ms),
        # and the charred ground breathes embers every 300 ms as it cools.
        v.drum(0, 1.32)
        v.wood(0.002, 0.88, 2.2)
        v.gust(0.15, 0.125, 1.06, 0.58)
        v.burst(0.012, 0.045, 0.17, 170, 980, 0.92)
        for i, t in enumerate((0.045, 0.1, 0.156, 0.212)):
            v.wood(t, 0.62 - i * 0.07, 2.5 - i * 0.2)
            v.burst(t, 0.003, 0.045, 92, 340, 0.66)
        v.splinters(0.03, 0.26, 14, 0.42)
        for i in range(4):
            t, level = 0.2 + i * 0.3, 0.86**i
            v.burst(t, 0.04, 0.12, 330, 1900, 0.62 * level)
            v.splinters(t, 0.22, 7, 0.78 * level)
    elif name == "cinder_break":
        # The slabs crack along their molten seams, fly, and come down at
        # the burst's edge from 400 ms on, the last at 575 ms.
        v.wood(0, 1.24, 1.55)
        v.burst(0, 0.0006, 0.034, 640, 3900, 1.18)
        v.burst(0.004, 0.003, 0.105, 74, 330, 1.42)
        v.sweep(0.003, 410, 88, 0.082, 0.42, 0.001, 0.16)
        v.splinters(0.002, 0.2, 20, 0.62)
        v.gust(0.17, 0.12, 0.74, 0.92)
        for i, t in enumerate((0.402, 0.468, 0.521, 0.575)):
            v.wood(t, 0.4 + 0.05 * (i % 2), 1.7 + 0.25 * i)
            v.splinters(t, 0.09, 4, 0.27)
    elif name == "guard_sink":
        # Held out: stone settling back into the ground, faster as it goes,
        # and the sheath of fire going out with a breath.
        v.burst(0, 0.05, 0.13, 96, 420, 0.86)
        v.sweep(0, 128, 54, 0.21, 0.36, 0.04, 0.09)
        v.splinters(0.02, 0.24, 9, 0.25)
        v.burst(0.12, 0.035, 0.07, 1500, 5200, 0.34)
        v.wood(0.31, 0.46, 2.5)
    elif name == "cast_ember_flurry":
        # The arms swing in, the knuckles meet at 83 ms and throw fire, then
        # the cinder closes round both hands, shut at 283 ms.
        v.gust(0.04, 0.034, 0.62, 1.4)
        v.wood(0.083, 0.88, 0.94)
        v.burst(0.083, 0.0006, 0.021, 950, 4600, 0.98)
        v.burst(0.086, 0.011, 0.13, 360, 1750, 1.22)
        v.splinters(0.085, 0.24, 15, 0.52)
        v.burst(0.16, 0.05, 0.045, 300, 1300, 0.36)
        v.wood(0.274, 0.46, 1.6)
        v.coals(0.13, 0.4, 0.5)
        v.burst(0.15, 0.06, 0.17, 420, 1900, 0.74)
        v.gust(0.36, 0.1, 0.66, 1.5)
    elif name == "flurry_blow":
        # The cinder breaks on the struck body, a crown of flame opens to the
        # splash's edge, the pieces come down before 760 ms and the burnt
        # star breathes embers from 220 ms on, every 300 ms.
        v.wood(0, 1.2, 1.5)
        v.drum(0.001, 0.82)
        v.burst(0, 0.0005, 0.026, 780, 4700, 1.12)
        v.splinters(0.002, 0.17, 20, 0.62)
        v.burst(0.008, 0.03, 0.19, 240, 1500, 1.24)
        v.gust(0.15, 0.115, 1.02, 1.12)
        for i, t in enumerate((0.47, 0.561, 0.634, 0.7)):
            v.wood(t, 0.27 - 0.03 * i, 1.05 + 0.2 * (i % 2))
        for i in range(3):
            t, level = 0.22 + i * 0.3, 0.8**i
            v.burst(t, 0.035, 0.11, 420, 2300, 0.62 * level)
            v.splinters(t, 0.16, 6, 0.5 * level)

    # Sylra. A snapped twig, creeping thorns and a hollow seed shell.
    elif name == "cast_thorn_bolt":
        v.wood(0, 1.1, 0.64)
        v.string(0.012, 0.58)
        v.splinters(0.018, 0.11, 12, 0.39)
        v.gust(0.078, 0.046, 0.71, 1.88)
    elif name == "thorn_tail":
        v.splinters(0, 0.156, 13, 0.65)
        v.sweep(0, 753, 296, 0.048, 0.28)
    elif name == "cast_brambles":
        for i, t in enumerate([0, 0.067, 0.152, 0.275, 0.44]):
            v.wood(t, 0.69, 0.89 + 0.16 * i)
            v.splinters(t, 0.21, 7, 0.46)
        v.gust(0.32, 0.24, 0.54, 1.6)
    elif name == "cast_verdant_shell":
        v.wood(0, 0.77, 1.36)
        v.burst(0.025, 0.076, 0.158, 1250, 4800, 0.59)
        for t, hz in [(0.01, 392), (0.113, 587), (0.162, 784)]:
            v.ring(t, hz, 0.162, 0.36)

    # Maera. The undertow sucks inwards. The wave gathers first, leaves on
    # release and turns to foam wherever the moving crest disappears.
    elif name == "cast_tide_surge":
        v.gust(0.093, 0.079, 0.95, 1.12)
        drops(v, 0, 0.29, 22, 320, 0.23)
        v.sweep(0.003, 110, 512, 0.088, 0.36)
    elif name == "surge_tail":
        v.burst(0, 0.006, 0.093, 486, 4130, 0.82)
        drops(v, 0, 0.23, 16, 237, 0.34)
    elif name == "cast_spring":
        v.burst(0, 0.099, 0.32, 358, 3210, 0.65)
        for i in range(3):
            drops(v, i * 0.165, 0.18, 12, 144 + 137 * i, 0.24)
            v.ring(i * 0.141, (294, 440, 587)[i], 0.197, 0.25)
    elif name == "cast_undertow":
        v.sweep(0, 512, 69, 0.182, 0.55, 0.021, 0.046)
        drops(v, 0, 0.185, 16, 180, 0.17)
        v.gust(0.282, 0.121, 1, 0.48)
    elif name == "undertow_tail":
        v.sweep(0, 220, 57, 0.085, 0.52)
        drops(v, 0.013, 0.097, 8, 118, 0.39)
        v.gust(0.092, 0.054, 0.64, 0.56)
    elif name == "cast_great_wave":
        drops(v, 0.003, 0.42, 33, 178, 0.22)
        v.sweep(0, 64, 192, 0.37, 0.34, 0.087, 0.04)
        charge(v, 78, 410, 0.74)
    elif name == "wave_crest":
        v.gust(0.16, 0.159, 1.64, 0.54)
        v.burst(0, 0.053, 0.217, 1020, 5420, 0.94)
        drops(v, 0.047, 0.454, 32, 254, 0.17)
    elif name == "wave_break":
        v.burst(0, 0.003, 0.16, 61, 305, 1.52)
        v.burst(0.021, 0.01, 0.212, 423, 6300, 1.13)
        drops(v, 0.031, 0.56, 38, 163, 0.24)

    # Elowen. Ice has thin inharmonic modes above an airy foundation.
    elif name == "cast_mist_lance":
        v.ring(0, 1146, 0.098, 0.37, 0.63)
        v.sweep(0, 2600, 738, 0.085, 0.17)
        v.gust(0.093, 0.078, 1, 1.42)
    elif name == "ice_tail":
        shards(v, 0, 0.19, 9, 1260, 0.25)
        v.burst(0, 0.003, 0.058, 1624, 7300, 1)
    elif name == "cast_mist_veil":
        v.gust(0.22, 0.209, 0.83, 1.9)
        v.sweep(0, 458, 690, 0.29, 0.24, 0.046)
        shards(v, 0.15, 0.43, 15, 1440, 0.114)
    elif name == "cast_drifting_step":
        v.gust(0.036, 0.043, 0.86, 2.11)
        v.gust(0.18, 0.07, 0.71, 0.68)
        v.ring(0.122, 1146, 0.11, 0.24, 0.6)
    elif name == "cast_whiteout":
        v.burst(0, 0.019, 0.26, 72, 270, 1.32)
        v.gust(0.19, 0.198, 0.91, 1.16)
        v.gust(0.667, 0.4, 0.62, 1.95)
        v.sweep(0.036, 920, 378, 0.467, 0.24, 0.121, 0.026)
        shards(v, 0.126, 1.13, 30, 1296, 0.14)

    # Korrath. A bronze shield rim, a wall assembled slab by slab, links
    # unwinding and a separate stone fracture at the actual leap distance.
    elif name == "cast_shield_slam":
        v.steel(0, 0.79)
        v.ring(0.02, 218, 0.074, 0.36, 0.9)
        charge(v, 188, 894, 0.33)
    elif name == "shield_wave":
        v.drum(0, 1.1)
        v.ring(0.003, 218, 0.132, 0.63, 0.93)
        v.gust(0.079, 0.065, 0.87, 0.61)
    elif name == "cast_iron_wall":
        for t in (0, 0.074, 0.151, 0.232):
            v.wood(t, 0.76, 2.4)
            v.burst(t, 0.002, 0.056, 88, 326, 0.91)
            v.steel(t + 0.014, 0.51)
        v.ring(0.23, 164, 0.144, 0.39, 0.86)
    elif name == "cast_earthgrip":
        v.gust(0.075, 0.06, 0.94, 0.63)
        for i in range(6):
            v.steel(i * 0.042, 0.64 - i * 0.061)
    elif name == "grip_tail":
        v.steel(0, 0.83)
        v.steel(0.044, 0.53)
        v.sweep(0.02, 406, 121, 0.054, 0.51)
    elif name == "cast_earthbreak":
        v.wood(0, 0.9, 1.9)
        v.splinters(0, 0.34, 19, 0.37)
        v.ring(0.032, 163, 0.115, 0.46, 0.9)
        charge(v, 67, 206, 0.57)
    elif name == "stone_leap":
        v.burst(0, 0.002, 0.089, 140, 450, 0.9)
        v.gust(0.095, 0.073, 1.04, 0.91)
        v.sweep(0.01, 163, 480, 0.094, 0.28)
    elif name == "earthbreak_land":
        v.drum(0, 1.36)
        v.wood(0, 1.32, 2.1)
        v.splinters(0.006, 0.62, 34, 0.72)
        v.burst(0.026, 0.021, 0.21, 64, 307, 1.63)
        v.drum(0.15, 0.68)
        v.ring(0.155, 163, 0.19, 0.31, 0.63)

    # Torv. Split hoofbeats and a very low resonant call.
    elif name == "cast_horn_charge":
        v.throat(0, 62, 0.079, 0.58)
        v.wood(0.055, 0.73, 1.94)
    elif name == "horn_run":
        v.gust(0.161, 0.15, 1, 0.57)
        for t in (0, 0.066, 0.184, 0.233):
            v.wood(t, 0.98, 1.8)
            v.burst(t, 0.004, 0.041, 76, 182, 0.94)
    elif name == "horn_land":
        v.drum(0, 1.21)
        v.wood(0.036, 0.87, 2.19)
        v.splinters(0.02, 0.27, 16, 0.52)
    elif name == "cast_challenge":
        v.gust(0.146, 0.081, 1, 0.52)
        v.sweep(0, 92, 63, 0.092, 0.33, 0.024, 0.079)
    elif name == "challenge_call":
        v.throat(0, 72, 0.248, 0.61)
        v.sweep(0.021, 186, 112, 0.25, 0.41, 0.056, 0.068)
        v.burst(0.122, 0.032, 0.153, 317, 1100, 0.83)
    elif name == "cast_tremor":
        v.wood(0, 0.65, 1.56)
        v.splinters(0.01, 0.137, 8, 0.32)
        charge(v, 120, 640, 0.38)
    elif name == "stomp_wave":
        v.drum(0, 1.38)
        v.splinters(0.01, 0.32, 24, 0.56)
        v.burst(0.092, 0.008, 0.14, 54, 152, 1.69)
    elif name == "cast_faultline":
        for i in range(5):
            t = i * 0.083
            v.wood(t, 0.79, 2 - i * 0.19)
            v.splinters(t, 0.09, 6, 0.53)
            v.burst(t, 0.003, 0.04, 71, 351, 1.1)
    elif name == "fault_crack":
        v.burst(0, 0.002, 0.112, 87, 589, 1.16)
        v.splinters(0, 0.39, 29, 0.75)
        v.sweep(0.02, 136, 54, 0.166, 0.53, 0.009, 0.12)

    # Rhoka. Rasp and claws, with a much higher throat than Torv's.
    elif name == "cast_pounce":
        v.throat(0, 151, 0.086, 1.31)
        v.gust(0.117, 0.086, 1.12, 0.95)
    elif name == "cast_savage_sweep":
        v.burst(0, 0.007, 0.103, 642, 3380, 0.72)
        v.throat(0.037, 126, 0.084, 1.45)
    elif name == "claw_arc":
        for i in range(3):
            t = i * 0.041
            v.gust(t + 0.045, 0.032, 0.88, 1.27 + i * 0.31)
            v.sweep(t, 1492 - i * 180, 328, 0.063, 0.19, 0.003, 0.052)
    elif name == "cast_primal_howl":
        v.throat(0, 158, 0.31, 1.31)
        v.sweep(0.051, 313, 571, 0.27, 0.43, 0.082, 0.042)
    elif name == "cast_frenzy":
        v.throat(0.06, 110, 0.253, 1.26)
        v.throat(0.37, 145, 0.231, 1.49)
        for t in (0, 0.122, 0.41, 0.508, 0.717, 0.801):
            v.drum(t, 0.66)

    # Vesk. Only the mechanism is audible before the charge resolves.
    elif name == "cast_piercing_round":
        action(v, 0, 0.68)
        v.burst(0.036, 0.023, 0.034, 860, 4140, 0.41)
        action(v, 0.108, 1)
    elif name in ("rifle_crack", "horizon_blast"):
        rifle(v, name)
    elif name == "round_tail":
        v.gust(0.033, 0.027, 1.09, 2.07)
        v.burst(0.019, 0.001, 0.041, 1170, 5300, 0.48)
    elif name == "cast_caltrops":
        v.gust(0.071, 0.064, 0.86, 1.45)
        for t in sorted(v.rng.uniform(0.108, 0.369, 9)):
            v.steel(t, v.rng.uniform(0.31, 0.64))
            v.wood(t + 0.011, 0.31, 0.57)
    elif name == "cast_backstep":
        v.gust(0.058, 0.053, 1, 0.81)
        v.wood(0.172, 0.86, 0.93)
        v.steel(0.19, 0.48)
    elif name == "cast_horizon_shot":
        action(v, 0.002, 0.73)
        v.burst(0.031, 0.021, 0.078, 466, 2770, 0.58)
        v.burst(0.172, 0.002, 0.037, 151, 646, 0.94)
        action(v, 0.173, 1)
        v.burst(0.241, 0.052, 0.087, 461, 1020, 0.39)
        action(v, 0.439, 0.42)
    elif name == "horizon_tail":
        v.gust(0.041, 0.034, 1.01, 1.72)
        v.burst(0.017, 0.001, 0.075, 297, 1900, 0.86)
        v.burst(0.072, 0.012, 0.108, 149, 792, 0.58)
    elif name == "pepper_tail":
        v.burst(0, 0.001, 0.026, 1270, 7080, 0.78)
        v.splinters(0, 0.092, 11, 0.31)
    elif name == "sourpod_burst":
        v.sweep(0, 334, 81, 0.064, 0.79, 0.001)
        v.burst(0.013, 0.009, 0.136, 962, 4850, 0.94)
        drops(v, 0.022, 0.24, 18, 176, 0.25)

    # Ostrand. All four spells share the same bronze tuning. Cloth and
    # a planted pole distinguish the standard from the gauntlet's rotation.
    elif name == "cast_lance_drive":
        v.wood(0, 0.62, 1.31)
        v.gust(0.054, 0.042, 0.86, 1.42)
        v.ring(0.006, 880, 0.047, 0.32, 0.82)
    elif name == "lance_tail":
        v.sweep(0, 1390, 445, 0.052, 0.24)
        v.steel(0.012, 0.56)
    elif name == "cast_standard":
        v.wood(0, 1.05, 1.94)
        v.ring(0.012, 220, 0.205, 0.46, 0.76)
        for t in (0.117, 0.285, 0.39):
            v.gust(t, 0.069, 0.48, 0.71)
            v.burst(t, 0.001, 0.026, 486, 2440, 0.44)
    elif name == "cast_gauntlet":
        for i in range(3):
            v.gust(0.031 + i * 0.084, 0.036, 0.73, 1.53 - i * 0.31)
            v.steel(i * 0.084, 0.57 - i * 0.12)
    elif name == "gauntlet_tail":
        v.ring(0, 330, 0.085, 0.49, 0.92)
        v.steel(0.017, 0.7)
    elif name == "cast_oathfield":
        v.drum(0, 0.83)
        for i, hz in enumerate((110, 220, 330, 440, 554)):
            t = i * 0.069
            v.ring(t, hz, 0.31, 0.44, 0.68)
            v.sweep(t, hz * 0.93, hz, 0.32, 0.35, 0.073)
        v.gust(0.54, 0.31, 0.49, 0.62)

    # Ysmer. Wick sparks, lamp glass and two mirrored glides for the swap.
    elif name == "cast_wick_shot":
        v.splinters(0, 0.14, 14, 0.51)
        v.sweep(0, 253, 1143, 0.087, 0.27, 0.003, 0.036)
        v.gust(0.083, 0.066, 0.73, 1.31)
    elif name == "wick_tail":
        v.burst(0, 0.01, 0.045, 770, 4640, 0.73)
        v.splinters(0.007, 0.089, 7, 0.58)
    elif name == "cast_hung_lantern":
        v.steel(0, 0.63)
        v.steel(0.062, 0.42)
        v.ring(0.109, 659, 0.212, 0.43, 0.19)
        v.ring(0.206, 988, 0.145, 0.23, 0.21)
        v.coals(0.084, 0.57, 0.41)
    elif name == "cast_changeling":
        for i, hz in enumerate((659, 988, 1318)):
            v.sweep(i * 0.068, hz, hz * 1.45, 0.063, 0.31)
            v.burst(i * 0.068, 0.0007, 0.029, 928, 5070, 0.45)
    elif name == "spark_tail":
        v.ring(0, 988, 0.071, 0.33, 0.16)
        v.sweep(0.018, 1318, 329, 0.056, 0.31)
        v.splinters(0, 0.103, 8, 0.41)
    elif name == "cast_exchange":
        v.gust(0.09, 0.089, 0.98, 1.65)
        v.sweep(0, 988, 247, 0.172, 0.34)
        v.sweep(0, 247, 988, 0.172, 0.34)
        v.gust(0.26, 0.106, 0.92, 0.55)
        v.ring(0.29, 659, 0.162, 0.35, 0.19)

    elif name == "stead_rise":
        # A lantern of iron tears up out of the ground, bar after bar, and
        # shuts at 170 ms with its flame already standing in it. One plays at
        # each end of the trade.
        v.burst(0, 0.006, 0.085, 70, 330, 1.12)
        v.splinters(0, 0.17, 12, 0.42)
        for i, t in enumerate((0.012, 0.055, 0.094, 0.131)):
            v.burst(t, 0.0009, 0.026, 520 + 210 * i, 2300 + 420 * i, 0.5)
            v.ring(t, 247 * 1.19**i, 0.045, 0.15, 0.93)
        v.steel(0.17, 0.98)
        v.wood(0.17, 0.86, 1.7)
        v.ring(0.171, 247, 0.125, 0.46, 0.93)
        v.burst(0.07, 0.05, 0.14, 330, 1750, 0.58)
    elif name == "stead_open":
        # The latch gives and the glass is thrown at once, the bars swing out,
        # the glass lands by 700 ms, and from 420 ms the iron goes back into
        # the ground, gone at 760.
        v.steel(0, 0.86)
        v.wood(0, 0.66, 1.05)
        v.burst(0, 0.0004, 0.034, 2100, 7600, 1.3)
        shards(v, 0, 0.21, 16, 1480, 0.2)
        v.splinters(0.004, 0.19, 12, 0.42)
        v.ring(0.012, 659, 0.15, 0.24, 0.19)
        v.gust(0.11, 0.09, 0.56, 1.05)
        v.sweep(0.05, 294, 185, 0.11, 0.2, 0.03, 0.16)
        shards(v, 0.44, 0.24, 8, 1720, 0.1)
        v.burst(0.42, 0.07, 0.12, 82, 360, 0.44)
        v.steel(0.6, 0.12)
        v.wood(0.745, 0.32, 2.1)

    # The Stillward. The air drawn up and shut like a lid of thick glass at
    # 200 ms, then a shot breaking on it: its shaft, the pane's own note under
    # it, the pieces thrown back out.
    elif name == "still_raise":
        v.gust(0.115, 0.075, 0.86, 1.5)
        v.sweep(0, 131, 262, 0.13, 0.34, 0.06, 0.02)
        v.burst(0.2, 0.0008, 0.024, 620, 2900, 0.74)
        v.burst(0.2, 0.004, 0.1, 62, 240, 0.95)
        v.ring(0.2, 523, 0.17, 0.42, 0.12)
        v.ring(0.204, 784, 0.12, 0.2, 0.12)
    elif name == "still_break":
        v.burst(0, 0.0003, 0.013, 2300, 7800, 1.05)
        v.wood(0, 0.86, 0.72)
        v.burst(0.002, 0.002, 0.052, 92, 340, 0.8)
        v.ring(0.003, 523, 0.075, 0.4, 0.12)
        shards(v, 0.008, 0.24, 13, 1850, 0.17)
        v.splinters(0.01, 0.16, 9, 0.36)

    # Sabran. An iron-shod staff on stony ground, coffin wood and the cold
    # ring of the grave-glass in its cage.
    elif name == "cast_wake_village":
        v.drum(0, 0.9)
        v.wood(0.004, 0.62, 2.1)
        v.ring(0.012, 311, 0.05, 0.3, 0.85)
        v.ring(0.052, 466, 0.035, 0.17, 0.9)
    elif name == "grave_crack":
        for i, t in enumerate((0, 0.05, 0.103, 0.16, 0.22)):
            v.wood(t, 0.78 - i * 0.09, 1.8 + 0.22 * i)
            v.burst(t, 0.001, 0.03, 200, 1400, 0.6)
        v.burst(0, 0.03, 0.19, 60, 240, 0.95)
        v.splinters(0.02, 0.36, 14, 0.4)
        v.sweep(0.19, 392, 784, 0.15, 0.19, 0.035)
    elif name == "grave_knock":
        v.drum(0, 0.82)
        v.wood(0, 1.0, 0.64)
        v.wood(0.082, 0.42, 0.7)
        v.splinters(0.015, 0.2, 7, 0.26)
        v.ring(0.02, 233, 0.085, 0.13, 0.2)
    elif name == "cast_marked_earth":
        v.sweep(0, 196, 784, 0.07, 0.34, 0.004)
        v.ring(0.028, 784, 0.14, 0.36, 0.3)
        v.ring(0.047, 1175, 0.096, 0.2, 0.5)
        v.gust(0.09, 0.07, 0.7, 1.2)
    elif name == "mark_tail":
        # The grave-glass going out: a small chime that crumbles.
        v.ring(0, 784, 0.09, 0.32, 0.3)
        v.burst(0.004, 0.004, 0.07, 180, 900, 0.45)
        v.splinters(0.03, 0.2, 6, 0.3)
    elif name == "cast_hollow_step":
        v.sweep(0, 330, 62, 0.16, 0.5, 0.003, 0.14)
        v.burst(0, 0.01, 0.1, 90, 520, 0.82)
        v.splinters(0.02, 0.18, 9, 0.35)
        v.burst(0.3, 0.006, 0.12, 100, 900, 0.88)
        v.sweep(0.3, 98, 392, 0.12, 0.34, 0.03)
        v.wood(0.33, 0.6, 1.7)
    elif name == "cast_open_barrow":
        # The staff goes up: over before the ground splits.
        v.wood(0, 0.6, 1.9)
        v.sweep(0.02, 98, 233, 0.16, 0.42, 0.06)
        v.ring(0.05, 185, 0.16, 0.3, 0.6)
        v.splinters(0.1, 0.34, 9, 0.24)
    elif name == "barrow_open":
        v.drum(0, 1.32)
        v.wood(0.004, 1.1, 2.4)
        v.burst(0, 0.04, 0.34, 50, 220, 1.2)
        for i in range(8):
            v.wood(0.03 + i * 0.045, 0.55, 1.6 + 0.16 * (i % 3))
        v.splinters(0.05, 0.62, 30, 0.45)
        v.ring(0.06, 123, 0.7, 0.45, 0.6)
        v.ring(0.092, 185, 0.5, 0.2, 0.8)
        v.sweep(0.25, 196, 311, 0.42, 0.22, 0.2, 0.06)
        v.burst(0.7, 0.2, 0.28, 90, 600, 0.36)
    else:
        raise ValueError(f"No spell recipe for {name}")
