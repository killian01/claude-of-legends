"""Stereo cue sheet. Local frame numbers follow the shot clocks in sabran_cuts."""

from functools import lru_cache
import subprocess
import wave

import numpy as np

from sabran_cuts import OUT, ROOT, CUTS, FPS

RATE = 48000
TICK = RATE // FPS
TAU = np.pi * 2
BEGIN = np.cumsum([0] + [count for _, count, _ in CUTS])


@lru_cache(None)
def source(name):
    file = ROOT / "public/sfx" / (name + ".ogg")
    data = subprocess.check_output(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-i",
            str(file),
            "-f",
            "f32le",
            "-ac",
            "1",
            "-ar",
            str(RATE),
            "-",
        ]
    )
    return np.frombuffer(data, "<f")


def clock(duration):
    return np.arange(round(RATE * duration)) / RATE


def pitch(key):
    return 440 * 2 ** ((key - 69) / 12)


def bed_noise(rng, t, lo, hi):
    phase = rng.standard_normal(len(t))
    freq = np.fft.rfftfreq(len(phase), 1 / RATE)
    band = np.minimum(1, freq / lo) ** 2 / (1 + (freq / hi) ** 4)
    signal = np.fft.irfft(np.fft.rfft(phase) * band, n=len(t))
    return signal / np.std(signal)


def score():
    rng = np.random.default_rng(907)
    escape, lift, ring, march, title, end = BEGIN[9:]
    length = end * TICK
    mix = np.zeros((length, 2))

    def put(shot, f, x, vol, pan=0):
        i = int((BEGIN[shot - 1] + f) * TICK)
        snd = x[: length - i] * vol
        mix[i : i + len(snd)] += snd[:, None] * np.sqrt([0.5 - 0.5 * pan, 0.5 + 0.5 * pan])

    def effect(shot, f, name, vol, pan=0, speed=1):
        a = source(name)
        x = np.interp(np.arange(0, len(a), speed), np.arange(len(a)), a)
        put(shot, f, x, vol, pan)

    # Reeds, surface wash and bubbles in the two channels.
    t = np.arange(length) / RATE
    for side in (-1, 1):
        air = bed_noise(rng, t, 280, 1430)
        water = bed_noise(rng, t, 1140, 6760)
        swell = 0.7 + 0.24 * np.sin(2.63 * t + side) + 0.17 * np.sin(1.7 * t - side)
        put(1, 0, (air + water * 0.38) * swell, 0.024, side)
    for i in range(63):
        f = rng.choice(
            [
                8,
                24,
                43,
                105,
                125,
                166,
                224,
                escape + 12,
                escape + 27,
                march - 2,
                march + 23,
                march + 42,
            ]
        ) + rng.uniform(0, 14)
        t = clock(0.114)
        z = np.sin(TAU * rng.uniform(394, 1300) * (t + 3.1 * t * t))
        put(
            1,
            f,
            z * np.exp(-56 * t) * np.minimum(1, 600 * t),
            rng.uniform(0.009, 0.051),
            rng.uniform(-1, 1),
        )

    # A slow, bowed pedal under the bell. The chord drops out during the lift.
    for start, stop, chord, gain in [
        (0, 67, [26, 38, 45, 53], 0.061),
        (63, 96, [25, 37, 44, 52], 0.055),
        (95, 142, [26, 38, 45], 0.073),
        (133, 166, [34, 41, 53, 64], 0.061),
        (162, 211, [29, 41, 48, 57], 0.082),
        (207, escape, [28, 40, 47, 55], 0.071),
        (escape - 6, lift, [26, 38, 41, 52], 0.056),
        (lift - 5, lift + 20, [25, 37, 44, 56, 62], 0.082),
        (lift + 29, march + 1, [26, 38, 45, 53, 65], 0.104),
        (march - 4, title + 1, [22, 34, 41, 50, 53], 0.09),
        (title - 3, end, [26, 38, 45, 57], 0.067),
    ]:
        t = clock((stop - start) / FPS + 0.21)
        env = np.minimum(1, t / 0.42) * np.clip((t[-1] - t) / 0.47, 0, 1)
        for v, n in enumerate(chord):
            for side in [-1, 1]:
                freq = pitch(n) * (1 + side * 0.0021)
                phase = TAU * freq * t + 0.13 * np.sin(24 * t + v + side)
                harmonics = sum(np.sin(h * phase + v * h * 0.53) / h**1.42 for h in range(1, 9))
                put(1, start, harmonics * env, gain / (1 + 0.53 * v), side * 0.67)

    def toll(i, f, n, vol, pan):
        t = clock(4.5)
        for ratio, amp, decay in [
            (0.5, 0.4, 1.2),
            (1, 1, 0.75),
            (1.19, 0.47, 1.4),
            (1.51, 0.19, 1.8),
            (2.01, 0.35, 1.13),
            (2.72, 0.23, 1.6),
            (4.1, 0.15, 3.8),
            (5.4, 0.08, 4.4),
        ]:
            k = pitch(n) * ratio
            w = np.sin(TAU * k * t) * np.cos(3.2 * t * ratio)
            put(i, f, w * np.exp(-decay * t) * np.minimum(t * 370, 1), vol * amp, pan)

    toll(1, 8, 50, 0.088, 0.26)
    toll(3, 8, 74, 0.065, 0.09)
    toll(5, 25, 62, 0.064, -0.09)
    toll(8, 6, 45, 0.24, 0.14)
    toll(8, 11, 69, 0.072, -0.11)
    toll(12, 1, 38, 0.22, -0.16)
    toll(14, 1, 50, 0.17, 0.03)
    for row in [
        (1, 8, "grave_knock_1", 0.88, 0.29, 0.79),
        (1, 9, "cast_water_1", 0.48, 0.35, 0.74),
        (1, 19, "chain_2", 0.26, -0.27, 0.68),
        (2, 7, "cast_tide_1", 0.38, -0.16, 0.71),
        (2, 27, "grave_knock_2", 0.55, -0.16, 0.78),
        (3, 4, "cast_wraith_1", 0.65, 0, 1.29),
        (4, 1, "chain_1", 0.57, -0.2, 0.72),
        (4, 9, "weapon_air_2", 0.73, -0.22, 0.96),
        (4, 12, "grave_knock_2", 1.72, 0.05, 0.69),
        (4, 13, "grave_crack_1", 1.3, -0.12, 0.74),
        (5, 1, "cast_water_3", 0.52, -0.47, 0.56),
        (5, 5, "grave_crack_2", 0.84, -0.35, 0.61),
        (5, 17, "cast_earthgrip_1", 0.74, 0.4, 0.6),
        (5, 24, "cast_wraith_2", 0.87, 0.08, 0.54),
        (5, 33, "crack_1", 0.48, -0.4, 0.55),
        (5, 40, "cast_earth_2", 0.66, 0.08, 0.59),
        (6, 3, "cast_wake_village_1", 1.32, -0.22, 0.67),
        (6, 4, "grave_crack_2", 1.34, 0.32, 0.72),
        (6, 14, "cast_earthbreak_1", 0.72, -0.39, 0.67),
        (7, 0, "chain_2", 0.41, -0.39, 1),
        (7, 11, "cast_marked_earth_2", 1.54, -0.27, 0.88),
        (7, 15, "weapon_air_1", 0.85, 0.54, 0.88),
        (8, 5, "chain_1", 1.14, 0.11, 0.84),
        (8, 6, "crush_hit_1", 0.67, 0.02, 0.72),
        (9, 0, "shadow_rush_2", 0.86, -0.76, 0.81),
        (9, 6, "shadow_rush_3", 1, 0.84, 0.83),
        (10, 3, "cast_hollow_step_1", 1.15, -0.31, 0.84),
        (10, 12, "cast_tide_surge_1", 0.72, 0.1, 0.76),
        (10, 17, "cast_hollow_step_2", 1.05, 0.48, 0.87),
        (10, 20, "cast_water_2", 0.64, 0.58, 0.77),
        (11, 0, "cast_open_barrow_1", 1.02, -0.26, 1.32),
        (11, 6, "chain_1", 0.66, 0.35, 1.1),
        (11, 26, "weapon_air_2", 0.89, -0.06, 0.87),
        (11, 29, "grave_knock_1", 1.79, 0, 0.62),
        (11, 30, "cast_open_barrow_2", 1.36, -0.12, 0.76),
        (12, 2, "earthbreak_land_1", 1.26, 0.14, 0.64),
        (12, 11, "grave_crack_1", 0.85, -0.37, 0.7),
        (12, 19, "grave_crack_2", 0.84, 0.49, 0.66),
        (12, 23, "chain_1", 0.57, -0.46, 0.63),
        (12, 28, "cast_earth_1", 0.55, 0.4, 0.76),
        (13, 3, "cast_wraith_1", 0.64, 0.09, 0.52),
        (13, 19, "chain_1", 0.64, -0.42, 0.51),
        (13, 32, "cast_water_3", 0.55, -0.62, 0.68),
        (13, 38, "chain_2", 0.46, 0.5, 0.76),
        (14, 0, "grave_knock_1", 0.88, -0.04, 0.49),
    ]:
        effect(*row)

    def drum(i, f, hz, gain, pan=0, tail=1):
        t = clock(1.76 * tail)
        phase = TAU * (hz * t + 2.25 * (1 - np.exp(-26 * t)))
        hit = np.sin(phase) + 0.26 * np.sin(phase * 2)
        grit = bed_noise(rng, t, 100, 910)
        a = (hit + 0.55 * grit * np.exp(-28 * t)) * np.exp(-5 * t / tail) * np.minimum(1, t * 640)
        put(i, f, a, gain, pan)

    for i, f, hz, gain in [
        (1, 8, 68, 0.22),
        (2, 9, 54, 0.17),
        (2, 27, 51, 0.23),
        (3, 9, 47, 0.26),
        (4, 12, 43, 0.56),
        (5, 3, 68, 0.22),
        (5, 27, 43, 0.36),
        (6, 3, 44, 0.44),
        (6, 13, 48, 0.26),
        (6, 23, 53, 0.29),
        (7, 13, 62, 0.32),
        (8, 6, 41, 0.49),
        (10, 7, 48, 0.34),
        (10, 22, 47, 0.37),
        (11, 29, 39, 0.63),
        (12, 12, 47, 0.41),
        (13, 0, 42, 0.37),
        (13, 16, 43, 0.29),
        (13, 31, 44, 0.27),
        (13, 45, 41, 0.26),
        (14, 0, 38, 0.51),
    ]:
        drum(i, f, hz, gain)
    for i in (9, 13):
        for j in range(20 if i == 9 else 28):
            drum(
                i,
                j * (1 if i == 9 else 1.86),
                rng.uniform(62, 93),
                rng.uniform(0.08, 0.14),
                (-1) ** j * 0.75,
                0.25,
            )
    # A damped reflection from the other bank and a short breath of silence.
    for delay, gain in [(0.063, 0.19), (0.114, 0.128), (0.207, 0.093), (0.31, 0.057), (0.55, 0.02)]:
        shift = round(RATE * delay)
        mix[shift:] += mix[:-shift, ::-1] * gain
    f = np.arange(length) / TICK
    envelope = np.interp(
        f,
        [0, 4, lift + 18, lift + 23, lift + 26, lift + 29, end - 12, end - 0.15, end],
        [0, 1, 1, 0.09, 0.09, 1, 1, 0, 0],
    )
    mix = np.tanh(mix * envelope[:, None] * 1.43)
    mix *= 0.885 / np.max(np.abs(mix))
    with wave.open(str(OUT / "toll.wav"), "wb") as audio:
        audio.setparams((2, 2, RATE, length, "NONE", ""))
        audio.writeframes((mix * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    score()
