"""Generate original mono combat sounds. Uses NumPy, plus FFmpeg for Vorbis."""

import argparse
import hashlib
from pathlib import Path
import subprocess
import wave

import numpy as np

RATE = 32000
# family: variants, length in seconds, target RMS in the loudest 60 ms
VOICES = {
    "hurt_light": (2, 0.135, -24),
    "hurt": (2, 0.248, -19.5),
    "hurt_heavy": (2, 0.426, -17.5),
    "weapon_air": (2, 0.213, -21.2),
    "cut_hit": (3, 0.286, -17.5),
    "crush_hit": (3, 0.326, -17.6),
    "arrow_hit": (3, 0.227, -19.3),
    "spell_hit": (3, 0.366, -19),
    "cast_twin": (3, 0.316, -20.1),
    "cast_shroud": (2, 0.374, -23.8),
    "shadow_rush": (3, 0.548, -18.4),
    "cast_draw": (2, 0.25, -24),
    "cast_barb": (2, 0.319, -19.1),
    "moon_volley": (3, 0.437, -18.5),
    "cast_eclipse": (2, 0.5, -18.2),
    "eclipse_break": (2, 0.436, -16.3),
    "moon_rain": (3, 0.197, -23.2),
}


class Sound:
    def __init__(self, length, seed, pitch, body, air):
        self.rng = np.random.default_rng(seed)
        self.t = np.arange(round(length * RATE)) / RATE
        self.mix = np.zeros_like(self.t)
        self.pitch = pitch * self.rng.uniform(0.945, 1.055)
        self.body, self.air = body, air

    def noise(self, low, high):
        # Random phase, fourth-order rolloffs. Keep the texture aperiodic.
        n = len(self.t)
        f = np.fft.rfftfreq(n, 1 / RATE) / self.pitch
        spectrum = np.fft.rfft(self.rng.normal(size=n))
        spectrum *= (1 - np.exp(-((f / low) ** 4))) / np.sqrt(1 + (f / high) ** 8)
        v = np.fft.irfft(spectrum, n=n)
        return v / v.std()

    def burst(self, delay, attack, decay, low, high, gain):
        age = np.maximum(0, self.t - delay)
        env = (1 - np.exp(-age / attack)) * np.exp(-age / decay)
        sample = env * self.noise(low, high)
        self.mix += gain * sample / max(0.3, np.max(abs(sample)))

    def gust(self, center, width, gain, brightness=1):
        # Air rushing past an edge. Narrow, slightly torn high end passes
        # first. The broader pressure wave trails behind it.
        for hz, offset, span, level in [
            (2600, -0.52, 0.62, 0.22),
            (760, -0.17, 0.82, 0.59),
            (240, 0.28, 1, 0.74),
            (105, 0.51, 1.14, 0.47),
        ]:
            speed = hz * brightness
            d = (self.t - center - offset * width) / width / span
            flutter = np.clip(1 + 0.17 * self.noise(13, 57), 0.48, 1.5)
            self.mix += (
                self.air
                * gain
                * level
                * flutter
                * self.noise(speed, speed * 2.35)
                * np.exp(-d * d)
                * 0.52
            )

    def wood(self, at, level, weight=1):
        self.burst(at, 0.00032, 0.010, 1550, 6200, 0.59 * level)
        self.burst(at + 0.001, 0.0008, 0.024, 425 / weight, 1150 / weight, 0.78 * level)
        self.burst(
            at + 0.002, 0.0012, 0.046, 111 / weight, 309 / weight, level * self.body
        )
        self.burst(
            at + 0.003,
            0.003,
            0.054,
            69 / weight,
            149 / weight,
            0.58 * level * self.body,
        )

    def splinters(self, at, span, n, gain):
        # Fracture a surface with irregular chips. A softer second contact
        # follows some chips, with a different gap for every take.
        for start in sorted(at + span * self.rng.random(n) ** 1.55):
            center = self.rng.uniform(610, 2800)
            level = gain * self.rng.uniform(0.35, 1) * np.exp(-(start - at) / span)
            self.burst(
                start,
                0.00024,
                self.rng.uniform(0.003, 0.012),
                center,
                center * 2.21,
                level,
            )
            self.burst(start + 0.004, 0.00025, 0.008, 240, 680, level * 0.46)

    def steel(self, at, gain):
        # Inharmonic bending modes of a short piece of metal struck off-centre.
        # Fade the higher modes first, with a faint split reflection.
        self.burst(at, 0.00045, 0.022, 2100, 7600, gain * 0.87)
        age = np.maximum(0, self.t - at)
        for hz, life in [(704, 0.065), (1526, 0.098), (2861, 0.059), (4540, 0.029)]:
            f = hz * self.pitch * self.rng.uniform(0.94, 1.06)
            phase = 2 * np.pi * f * age
            ring = np.sin(phase) + 0.47 * np.sin(phase * 1.012)
            self.mix += (
                0.19 * gain * ring * np.exp(-age / life) * np.minimum(1, age / 0.002)
            )

    def string(self, at, gain):
        # A plucked string. The excitation reaches the bridge once per
        # round trip. Loss in the winding damps short waves fastest.
        period = round(RATE / (self.pitch * self.rng.uniform(132, 156)))
        pulse = self.rng.normal(size=period)
        pulse -= np.roll(pulse, period // 7)
        pulse /= np.max(abs(pulse))
        offset = round(at * RATE)
        while offset < len(self.t):
            pulse = 0.24 * (np.roll(pulse, 1) + np.roll(pulse, -1)) + 0.45 * pulse
            n = min(period, len(self.t) - offset)
            self.mix[offset : offset + n] += gain * pulse[:n]
            offset += period
        self.burst(at + 0.002, 0.0006, 0.042, 245, 652, gain * 0.42)
        self.burst(at, 0.0003, 0.012, 2280, 7200, gain * 0.46)

    def design(self, name):
        if name == "weapon_air":
            self.gust(0.078, 0.047, 1, 0.89)
            self.gust(0.11, 0.031, 0.18, 2.1)
        elif name in ("hurt_light", "hurt", "hurt_heavy"):
            # Cloth tearing over a short, close knock. The low pressure
            # and expelled breath belong only to substantial health loss.
            self.burst(0, 0.0004, 0.011, 1180, 4890, 0.94)
            self.burst(0.002, 0.001, 0.024, 285, 865, 1.03)
            self.burst(0.008, 0.006, 0.029, 815, 2530, 0.42)
            if name != "hurt_light":
                heavy = name == "hurt_heavy"
                self.burst(0.003, 0.001, 0.046, 85, 276, 1.42)
                self.burst(0.024, 0.008, 0.065, 432, 1660, 0.59)
                # Falling chest resonance with a rough, non-tonal attack.
                decay = 0.105 if heavy else 0.054
                phase = 2 * np.pi * (61 * self.t + 3.2 * (1 - np.exp(-self.t / 0.023)))
                self.mix += 0.56 * np.sin(phase * self.pitch) * np.exp(-self.t / decay)
                if heavy:
                    self.burst(0.032, 0.003, 0.052, 152, 568, 1.14)
                    self.burst(0.073, 0.017, 0.082, 254, 697, 0.66)
                    self.burst(0.081, 0.022, 0.078, 1040, 2110, 0.39)
        elif name == "cut_hit":
            self.wood(0, 0.69)
            self.steel(0.002, 0.57)
            self.burst(0.006, 0.006, 0.041, 780, 3280, 0.42)
            self.splinters(0.013, 0.058, 4, 0.32)
        elif name == "crush_hit":
            self.wood(0, 0.87, 1.39)
            self.wood(0.011, 0.58, 0.89)
            self.burst(0.004, 0.003, 0.074, 55, 120, 0.95 * self.body)
            self.splinters(0.008, 0.127, 8, 0.35)
        elif name == "arrow_hit":
            self.wood(0, 0.94, 0.87)
            self.splinters(0.003, 0.049, 6, 0.49)
            self.string(0.006, 0.27)
        elif name == "spell_hit":
            self.burst(0, 0.0013, 0.058, 84, 235, 0.73 * self.body)
            self.burst(0, 0.0005, 0.023, 1100, 4800, 0.53)
            self.splinters(0.004, 0.11, 11, 0.34)
            self.gust(0.068, 0.095, 0.42, 1.43)
        elif name == "cast_twin":
            for at, speed in [(0.008, 1.35), (0.074, 0.92)]:
                self.steel(at, 0.47)
                self.gust(at + 0.044, 0.043, 0.82, speed)
        elif name == "cast_shroud":
            self.gust(0.17, 0.117, 0.92, 0.49)
            self.gust(0.232, 0.058, 0.54, 0.88)
            self.splinters(0.061, 0.191, 7, 0.168)
        elif name == "shadow_rush":
            self.gust(0.085, 0.075, 0.94, 0.54)
            self.burst(0.054, 0.005, 0.112, 52, 139, 0.84 * self.body)
            for i, at in enumerate([0.033, 0.135, 0.245, 0.355]):
                self.steel(at, 0.35 - i * 0.036)
                self.gust(at + 0.04, 0.048, 0.73 - i * 0.061, 1.47 - 0.22 * i)
        elif name == "cast_draw":
            # Bow limbs flex and leather catches under tension.
            self.gust(0.114, 0.077, 0.32, 0.71)
            for j in range(14):
                at = 0.011 + j * 0.019 - j * j * 0.00043 + self.rng.uniform(0, 0.005)
                f = 278 + j * 18
                self.burst(at, 0.0007, 0.009, f, f * 1.53, 0.125 + j * 0.009)
                self.burst(at, 0.0003, 0.005, 1410, 3760, 0.091)
        elif name in ("cast_barb", "moon_volley"):
            self.string(0, 1.23)
            self.gust(0.066, 0.056, 0.55, 1.81)
            self.gust(0.137, 0.069, 0.29, 0.88)
            if name == "moon_volley":
                self.string(0.029, 0.6)
                self.string(0.051, 0.41)
                self.gust(0.11, 0.088, 0.61, 0.53)
                self.splinters(0.013, 0.058, 7, 0.24)
        elif name == "cast_eclipse":
            # The string snaps forward with the fingers. Let the intake
            # die down just before release so it cuts through the mix.
            self.gust(0.164, 0.117, 0.74, 0.46)
            self.burst(0.006, 0.009, 0.138, 66, 156, 0.67 * self.body)
            self.splinters(0.04, 0.208, 13, 0.26)
            self.wood(0.182, 0.23, 1.37)
            self.string(0.320, 1.21)
            self.steel(0.329, 0.26)
            self.gust(0.399, 0.061, 0.9, 0.70)
        elif name == "eclipse_break":
            # Cracking bone, the ground giving way, debris falling behind.
            self.wood(0, 0.82, 1.49)
            self.burst(0.003, 0.003, 0.114, 54, 123, 0.999 * self.body)
            self.burst(0.009, 0.005, 0.073, 170, 521, 0.48)
            self.splinters(0.004, 0.228, 19, 0.51)
            self.gust(0.091, 0.080, 0.68, 0.513)
            self.steel(0.023, 0.22)
        elif name == "moon_rain":
            self.wood(0, 0.74, self.rng.uniform(0.82, 1.24))
            self.splinters(0.002, 0.064, 5, 0.416)
            self.burst(0.003, 0.001, 0.036, 1721, 5391, 0.19)

    def finish(self, target, room):
        # Diffuse reflections. No regular slapback or sustained master effect.
        t = self.t
        ir = (
            self.rng.normal(size=len(t))
            * np.exp(-t / 0.033)
            * np.clip((t - 0.009) / 0.01, 0, 1)
        )
        ir /= np.linalg.norm(ir)
        size = 2 * len(t)
        wet = np.fft.irfft(np.fft.rfft(self.mix, size) * np.fft.rfft(ir, size), n=size)[
            : len(t)
        ]
        sig = self.mix + room * wet
        f = np.fft.rfftfreq(len(t), 1 / RATE)
        eq = (1 - np.exp(-((f / 52) ** 4))) / np.sqrt(1 + (f / 8650) ** 8)
        eq *= 1 - 0.14 * np.exp(-(((f - 3300) / 1530) ** 2))
        sig = np.fft.irfft(np.fft.rfft(sig) * eq, n=len(t))
        sig *= np.clip(t / 0.00045, 0, 1) * np.clip((t[-1] - t) / 0.029, 0, 1) ** 2
        n = round(0.06 * RATE)
        power = np.cumsum(sig**2)
        rms = np.sqrt(max(power[n:] - power[:-n]) / n)
        sig *= 10 ** (target / 20) / max(1e-8, rms)
        # Gently bend just the highest peaks.
        return 0.72 * np.tanh(sig / 0.72)


def render(name, variant, seed=0, pitch=1, body=1, air=1, room=0.107):
    _, seconds, target = VOICES[name]
    key = hashlib.sha256(f"{name}.{variant}.{seed}".encode()).digest()
    voice = Sound(seconds, int.from_bytes(key[:8], "little"), pitch, body, air)
    voice.design(name)
    return voice.finish(target, room)


def save(path, sig):
    if path.suffix == ".wav":
        with wave.open(str(path), "wb") as f:
            f.setparams((1, 2, RATE, 0, "NONE", ""))
            f.writeframes(np.round(sig * 32767).astype("<i2").tobytes())
    else:
        cmd = [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-threads",
            "1",
            "-f",
            "f32le",
            "-ar",
            str(RATE),
            "-ac",
            "1",
            "-i",
            "-",
            "-fflags",
            "+bitexact",
            "-flags:a",
            "+bitexact",
            "-c:a",
            "libvorbis",
            "-q:a",
            "2",
            str(path),
        ]
        subprocess.run(cmd, input=sig.astype("<f4").tobytes(), check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--only", choices=list(VOICES), nargs="+")
    parser.add_argument("--format", choices=("wav", "ogg"), default="ogg")
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--takes", type=int)
    for param, default in [("pitch", 1), ("air", 1), ("body", 1), ("room", 0.107)]:
        parser.add_argument("--" + param, type=float, default=default)
    a = parser.parse_args()
    if not (
        0.45 <= a.pitch <= 2 and 0 <= a.room <= 1 and 0 < a.air <= 3 and 0 < a.body <= 3
    ):
        parser.error("pitch 0.45–2, room 0–1, air and body above zero to 3")
    if a.takes is not None and not 1 <= a.takes <= 32:
        parser.error("takes 1–32")
    a.out.mkdir(parents=True, exist_ok=True)
    for name in a.only or VOICES:
        for i in range(1, (a.takes or VOICES[name][0]) + 1):
            sig = render(name, i, a.seed, a.pitch, a.body, a.air, a.room)
            path = a.out / f"{name}_{i}.{a.format}"
            save(path, sig)
            print(
                f"{path.name:23s} {path.stat().st_size:5d} B   {20 * np.log10(abs(sig).max()):5.1f} dBFS"
            )


if __name__ == "__main__":
    main()
