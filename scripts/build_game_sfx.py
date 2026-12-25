"""Rebuild the mono game bank from the manifest, with NumPy and FFmpeg."""

import argparse
import hashlib
from pathlib import Path
import re
import numpy as np
from build_duel_sfx import Sound, VOICES, RATE, save
from build_spell_sfx import SPELL_LENGTHS, design_spell, detail, rifle

ROOT = Path(__file__).resolve().parents[1]
# A shared D/A interval links the UI, shell resonance and epic objectives.
# Each line gives the length, loudest 60 ms in dBFS, gesture, and pitches.
SIGNALS = {
    "gold": (0.245, -24, "coin", 1175, 1760),
    "buy": (0.32, -22, "coin", 659, 988, 1318),
    "tick": (0.109, -26, "coin", 784),
    "chest": (0.64, -19, "latch", 294, 440, 880),
    "crack": (0.27, -21, "latch", 330, 196),
    "completed": (0.76, -20, "coin", 587, 740, 880, 1175),
    "ping": (0.49, -21, "glass", 880, 1175),
    "deny": (0.25, -22, "wood", 311, 233),
    "chime": (0.79, -22, "glass", 659, 988, 1318),
    "kill": (0.61, -19, "steel", 293, 440),
    "multikill": (0.87, -18, "steel", 294, 440, 587),
    "death": (1.09, -20, "drum", 196, 147, 98),
    "levelup": (0.83, -20, "glass", 440, 587, 740, 880),
    "victory": (2.12, -18, "brass", 147, 220, 294, 370, 440, 587),
    "defeat": (2.05, -19, "brass", 220, 196, 165, 147, 110),
    "lastlight": (1.33, -18, "brass", 196, 294),
    "gong": (1.32, -19, "bronze", 147),
    "toll": (1.55, -20, "bronze", 123, 82),
    "shell_chord": (0.94, -21, "jade", 392, 587, 784),
    "objective_won": (1.21, -19, "brass", 220, 294, 440),
    "objective_lost": (1.21, -19, "brass", 220, 165, 110),
    "warden_rise": (1.51, -19, "jade", 147, 220, 440, 659),
}

# The tails stop short of the next swing. The two ultimates instead follow
# the fuse and eruption lengths in the simulation and effect catalog.
LENGTHS = {
    "swing": 0.18,
    "blade": 0.36,
    "heavy": 0.45,
    "bow": 0.34,
    "bolt": 0.29,
    "gunshot": 0.38,
    "dagger": 0.225,
    "claw": 0.29,
    "chain": 0.49,
    "blunt": 0.33,
    "staff": 0.34,
    "punch": 0.235,
    "bite": 0.285,
    "whip": 0.26,
    "crossbow": 0.36,
    "throw": 0.37,
    "spell": 0.39,
    "laser": 0.26,
    "pistol": 0.26,
    "cannon": 0.76,
    "cast": 0.41,
    "hit": 0.26,
    "impact": 0.31,
    "towershot": 0.57,
    "firefist_hit": 0.64,
    "emberfall_impact": 1.95,
    "wildroot_burst": 2.35,
    "cinder_land": 0.42,
    "grove_impact": 0.26,
    "jade_step": 0.47,
    "voidmaul_lift": 1.42,
    "voidmaul_slam": 1.04,
    "voidmaul_rise": 1.74,
    "pyrefang_rise": 1.53,
    "pyrefang_snap": 0.39,
    "warden_swing": 0.46,
    "land": 0.48,
    "clash": 0.42,
    "boom": 1.08,
    "tower": 1.26,
    "whoosh": 0.68,
}
LENGTHS.update(
    {
        "cast_" + k: v
        for k, v in {
            "fire": 0.7,
            "fireball": 0.69,
            "explosion": 0.89,
            "ember": 0.42,
            "firefist": 0.47,
            "emberfall": 1.28,
            "wildroot": 1.2,
            "frost": 0.81,
            "coldsnap": 0.64,
            "shatter": 0.72,
            "thunder": 1.02,
            "spark": 0.28,
            "storm": 1.26,
            "wind": 0.49,
            "gust": 0.88,
            "sand": 0.56,
            "earth": 0.97,
            "rockfall": 1.11,
            "water": 0.72,
            "tide": 1.15,
            "venom": 0.69,
            "arcane": 0.71,
            "missile": 0.42,
            "beam": 0.88,
            "pulse": 0.61,
            "blink": 0.39,
            "ward": 0.65,
            "rune": 0.78,
            "gravity": 0.83,
            "soar": 0.89,
            "powerup": 0.87,
            "drain": 0.96,
            "life": 0.75,
            "bloom": 0.89,
            "holy": 1.17,
            "chime": 0.92,
            "blessing": 1.1,
            "growth": 0.87,
            "incantation": 1.1,
            "shadow": 0.72,
            "curse": 0.93,
            "void": 1.02,
            "wraith": 1.11,
            "lich": 1.24,
            "steel": 0.59,
            "clash": 0.62,
            "chains": 0.75,
            "crush": 0.82,
            "stomp": 0.63,
            "roar": 0.91,
            "growl": 0.71,
            "bite": 0.41,
            "dash": 0.33,
            "gunfire": 0.61,
            "cannon": 0.98,
            "laser": 0.46,
            "shock": 0.64,
            "control": 0.78,
        }.items()
    }
)


class Voice(Sound):
    def sweep(self, at, start, end, life, gain, attack=0.005, grit=0):
        """Exponentially slowing pitch bend, with optional breath or growl."""
        t = np.maximum(0, self.t - at)
        f = end + (start - end) * np.exp(-t / (life * 0.5))
        if grit:
            f *= 1 + grit * self.noise(10, 52)
        phase = np.cumsum(f) * (self.pitch * 2 * np.pi / RATE)
        env = (1 - np.exp(-t / attack)) * np.exp(-t / life)
        self.mix += gain * env * (np.sin(phase) + 0.21 * np.sin(phase * 2.013))

    def ring(self, at, hz, life, gain, metal=0):
        for partial, volume in [
            (1, 1),
            (2 + 0.38 * metal, 0.42),
            (3 + 1.12 * metal, 0.18),
            (5 + 1.72 * metal, 0.11),
        ]:
            f = hz * partial
            self.sweep(at, f * 1.013, f, life / partial**0.48, gain * volume, 0.002)

    def drum(self, at, weight=1):
        self.burst(at, 0.001, 0.064, 65, 215, 0.85 * weight)
        self.sweep(at, 162, 58, 0.103, weight, 0.001, 0.03)

    def coals(self, at, span, level=1):
        self.burst(at, 0.012, span * 0.3, 67, 360, 0.93 * level)
        self.burst(at, 0.018, span * 0.21, 390, 1500, 0.45 * level)
        self.splinters(at, span, round(34 * span), level * 0.37)

    def meteor(self):
        # A short ignition leaves room for the incoming rock. The comet
        # enters the close view about 0.8 s into the 1.30 s fuse.
        self.burst(0, 0.003, 0.068, 250, 1450, 1.28)
        self.burst(0, 0.005, 0.093, 90, 280, 1.16)
        p = self.t / self.t[-1]
        # The whistle dives faster as it approaches. Modulating two noise
        # bands keeps the pitch trace audible without a pure siren tone.
        dive = 0.24 * p + 0.76 * p**3
        hz = (1620 - 1290 * dive) * (1 + 0.018 * self.noise(6, 32))
        phase = np.cumsum(hz) * (2 * np.pi * self.pitch / RATE)
        whistle = self.noise(9, 58) * np.sin(phase)
        whistle += 0.42 * self.noise(16, 105) * np.sin(1.59 * phase)
        self.mix += (0.19 + 0.42 * p) * (1 - np.exp(-self.t / 0.08)) * whistle
        # The hot wake opens out into a broad rush of air, then low
        # pressure takes over in the last frames before the separate hit.
        flutter = np.clip(1 + 0.16 * self.noise(12, 49), 0.55, 1.45)
        self.mix += flutter * (
            0.38 * p**2 * self.noise(1550, 6700)
            + (0.12 * np.minimum(1, p * 5) + 0.57 * p**3) * self.noise(290, 1550)
            + 1.06 * p**4 * self.noise(72, 310)
        )
        self.gust(1.18, 0.155, 1.05, 0.88)

    def throat(self, at, hz, life, heat):
        # Nonlinear glottal pulses through moving, noisy vocal formants.
        age = np.maximum(0, self.t - at)
        freq = (
            hz
            * self.pitch
            * (
                0.79
                + 0.56 * np.exp(-(((age - 0.16) / 0.14) ** 2))
                + 0.064 * self.noise(6, 23)
            )
        )
        phase = 2 * np.pi * np.cumsum(freq) / RATE
        pulse = np.tanh(2.4 * np.sin(phase)) + 0.26 * np.sin(phase * 0.5)
        env = (1 - np.exp(-age / 0.047)) * np.exp(-age / life)
        self.mix += env * (
            0.76 * pulse
            + 0.39 * np.sin(3 * phase + 0.3 * pulse)
            + (0.58 + 0.38 * pulse)
            * (self.noise(215, 475) + 0.55 * self.noise(740 * heat, 1370 * heat))
        )

    def signal(self, name):
        length, _, material, *notes = SIGNALS[name]
        # Hold the intervals across takes and avoid beating with the announcer.
        self.pitch = 1
        if material in ("drum", "brass", "bronze", "jade"):
            self.drum(0, 0.63)
        if material in ("steel", "latch", "coin"):
            self.steel(0, 0.31)
            self.wood(0.003, 0.28, 0.84)
        if material == "steel":
            self.gust(0.07, 0.063, 0.71, 1.3)
        if material == "wood":
            self.wood(0, 0.52, 1.15)
        if material == "latch":
            self.wood(0.064, 0.55, 1.37)
            self.splinters(0.015, 0.083, 6, 0.29)
        if material == "jade":
            self.splinters(0.03, 0.46, 15, 0.36)
            self.gust(0.37, 0.2, 0.39, 0.61)
        for i, note in enumerate(notes):
            at = 0.004 + length * 0.49 * i / len(notes)
            life = length * 0.19
            if material == "brass":
                self.sweep(at, note * 0.93, note, life, 0.49, 0.038, 0.004)
                for k, amp in [(2, 0.31), (3, 0.22), (4, 0.08)]:
                    self.sweep(at, note * k * 0.96, note * k, life * 0.78, amp, 0.046)
                self.burst(at, 0.02, 0.1, note * 0.6, note * 2, 0.24)
            else:
                self.ring(at, note, life, 0.48, 0.96 if material == "bronze" else 0.32)
                if material == "bronze":
                    self.ring(at, note * 1.013, life * 1.14, 0.36, 0.95)
                if material == "coin":
                    self.burst(at, 0.0005, 0.016, 1800, 6800, 0.36)

    def design(self, name):
        if name in SPELL_LENGTHS:
            design_spell(self, name)
        elif name in SIGNALS:
            self.signal(name)
        elif name in VOICES:
            super().design(name)
            # Retain arrow release/arrival timing. Add the hollow bone
            # resonance to Ashvyn and a short low transient at contact.
            if name in ("cast_barb", "moon_volley", "cast_eclipse", "moon_rain"):
                self.ring(
                    0.32 if name == "cast_eclipse" else 0.003, 365, 0.044, 0.23, 0.49
                )
            elif name.endswith("_hit") or name == "eclipse_break":
                self.drum(0, 0.43)
            elif name in ("cast_shroud", "shadow_rush"):
                self.sweep(0.012, 210, 74, 0.11, 0.43, 0.01, 0.05)
        elif name in ("pyrefang_rise", "voidmaul_rise", "cast_roar", "cast_growl"):
            hz, life, heat = {
                "pyrefang_rise": (98, 0.45, 1.47),
                "voidmaul_rise": (56, 0.59, 0.65),
                "cast_roar": (104, 0.29, 1.08),
                "cast_growl": (68, 0.22, 0.77),
            }[name]
            self.throat(0.052, hz, life, heat)
            self.gust(0.093, 0.08, 0.54, heat)
            if name == "pyrefang_rise":
                self.coals(0.21, 1.09)
            if name == "voidmaul_rise":
                for i in range(3):
                    self.drum(i * 0.21, 0.92 - i * 0.2)
                    self.splinters(0.16 + i * 0.18, 0.4, 9, 0.47)
        elif name == "voidmaul_lift":
            self.gust(0.18, 0.13, 0.53, 0.42)
            self.burst(0.013, 0.032, 0.21, 116, 232, 0.57)
            self.sweep(0.11, 68, 227, 0.52, 0.62, 0.23, 0.038)
            self.splinters(0.08, 0.57, 19, 0.4)
        elif name == "warden_swing":
            self.gust(0.145, 0.097, 1, 0.46)
            self.ring(0.023, 440, 0.102, 0.41, 0.8)
        elif name in ("pyrefang_snap", "bite", "cast_bite", "claw"):
            self.throat(0, 115 if name == "pyrefang_snap" else 154, 0.078, 1.38)
            if name == "pyrefang_snap":
                self.coals(0.035, 0.22, 0.54)
            else:
                self.wood(0.087, 0.92, 0.82)
                self.splinters(0.084, 0.08, 9, 0.41)
            if name == "claw":
                for i in range(3):
                    self.steel(0.029 * i, 0.53)
        elif name in (
            "swing",
            "blade",
            "dagger",
            "throw",
            "whip",
            "chain",
            "cast_chains",
            "cast_steel",
            "whoosh",
            "cast_dash",
            "cast_wind",
            "cast_gust",
            "cast_sand",
            "cast_soar",
            "cast",
            "heavy",
        ):
            width, brightness = {
                "swing": (0.04, 1.21),
                "blade": (0.063, 1.32),
                "dagger": (0.032, 1.62),
                "throw": (0.075, 1.14),
                "whip": (0.05, 1.73),
                "chain": (0.071, 0.92),
                "heavy": (0.104, 0.49),
                "cast_steel": (0.087, 1.24),
                "cast_chains": (0.139, 0.87),
                "cast_dash": (0.06, 1.04),
                "cast_gust": (0.19, 0.42),
                "cast_wind": (0.119, 1.2),
                "cast_sand": (0.113, 1.51),
                "cast_soar": (0.177, 0.92),
                "whoosh": (0.14, 0.57),
                "cast": (0.091, 0.98),
            }[name]
            self.gust(width * 1.46, width, 1, brightness)
            if name in (
                "chain",
                "cast_chains",
                "blade",
                "dagger",
                "cast_steel",
                "throw",
            ):
                n = {"chain": 6, "cast_chains": 10, "throw": 3}.get(name, 1)
                for i in range(n):
                    self.steel(0.015 + i * 0.046, 0.55 if n == 1 else 0.27)
            if name == "whip":
                self.burst(0.114, 0.0004, 0.018, 1560, 6600, 1.1)
            if name == "cast_soar":
                self.sweep(0.02, 126, 684, 0.34, 0.48, 0.13)
            if name == "cast_sand":
                self.splinters(0.017, 0.41, 37, 0.26)
            if name == "heavy":
                self.drum(0.171, 0.53)
        elif name in ("bow", "crossbow"):
            if name == "crossbow":
                self.steel(0, 0.75)
            self.wood(0.004, 0.39, 0.92)
            self.string(0.009, 1.28)
            self.gust(0.084, 0.053, 0.68, 1.55)
        elif name in (
            "bolt",
            "spell",
            "laser",
            "cast_laser",
            "cast_beam",
            "cast_missile",
            "towershot",
        ):
            hz, end = {
                "bolt": (860, 229),
                "spell": (324, 865),
                "laser": (1770, 163),
                "cast_laser": (2024, 332),
                "cast_beam": (401, 335),
                "cast_missile": (1024, 180),
                "towershot": (286, 75),
            }[name]
            life = self.t[-1] * 0.226
            self.sweep(0, hz, end, life, 0.63, 0.003, 0.018)
            self.sweep(0.013, hz * 1.52, end * 1.49, life, 0.35)
            self.gust(life, 0.76 * life, 0.92, 0.88)
            if name == "towershot":
                self.drum(0)
                self.steel(0.006, 0.81)
        elif name == "gunshot":
            rifle(self, "gunshot")
        elif name in ("pistol", "cannon", "cast_cannon", "cast_gunfire"):
            for i in range(3 if name == "cast_gunfire" else 1):
                at = i * 0.096
                weight = 1.84 if "cannon" in name else 0.67 if name == "pistol" else 1
                self.burst(at, 0.00028, 0.018, 1330, 8200, 1)
                self.burst(at, 0.001, 0.043 * weight, 260, 1160, 0.97)
                self.drum(at, weight)
                self.burst(at + 0.032, 0.006, 0.083 * weight, 81, 530, 0.41)
                self.steel(at + 0.055, 0.17)
        elif name in (
            "hit",
            "impact",
            "staff",
            "punch",
            "blunt",
            "grove_impact",
            "jade_step",
            "clash",
            "land",
            "cast_clash",
            "cast_stomp",
            "cast_crush",
            "cast_control",
        ):
            weight = {
                "staff": 0.76,
                "punch": 1.26,
                "blunt": 1.46,
                "grove_impact": 0.93,
                "jade_step": 1.55,
                "land": 1.82,
                "cast_crush": 1.75,
                "cast_stomp": 1.96,
                "hit": 0.85,
                "cast_control": 1.31,
            }.get(name, 1)
            self.wood(0, 0.91, weight)
            self.drum(0.003, 0.49 * weight)
            if name in ("clash", "impact", "cast_clash", "cast_control"):
                self.steel(0.005, 1.08)
            if name in ("jade_step", "cast_control", "staff"):
                self.ring(0.009, 392 / weight, 0.12, 0.42, 0.8)
            if name.startswith("cast_") or name == "land":
                self.gust(0.115, 0.079, 0.53, 0.63)
                self.splinters(0.019, 0.22, 14, 0.39)
            if name == "grove_impact":
                self.splinters(0.003, 0.119, 7, 0.31)
        elif name in (
            "tower",
            "cast_earth",
            "cast_rockfall",
            "voidmaul_slam",
            "boom",
            "wildroot_burst",
        ):
            root = name == "wildroot_burst"
            self.drum(0, 1.37)
            self.burst(0.013, 0.012, 0.2, 65, 161, 0.88)
            if name == "tower":
                self.steel(0.012, 0.89)
            if name == "voidmaul_slam":
                self.wood(0, 1.1, 2.1)
                self.sweep(0.018, 254, 63, 0.29, 0.88, 0.002, 0.078)
                self.ring(0.066, 176, 0.25, 0.35, 0.79)
            for i in range(13 if root else 8):
                at = 0.014 + self.t[-1] * 0.77 * (i / 12 if root else i / 8) ** 1.62
                level = 0.78 * np.exp(-at * 3 / self.t[-1])
                self.wood(at, level, self.rng.uniform(0.8, 2.3))
                self.splinters(at, 0.13, 6, level * 0.74)
                if root:
                    self.gust(at + 0.044, 0.071, 0.25, 1.32)
            if root:
                self.gust(1.97, 0.156, 0.38, 0.53)
            if name == "cast_earth":
                self.sweep(0, 131, 62, 0.32, 0.61, 0.006, 0.12)
            if name == "boom":
                self.gust(0.22, 0.19, 0.91, 0.65)
        elif name == "cast_emberfall":
            self.meteor()
        elif name in (
            "cast_fire",
            "cast_fireball",
            "cast_explosion",
            "cast_ember",
            "cast_firefist",
            "firefist_hit",
            "emberfall_impact",
            "cinder_land",
        ):
            if name in (
                "cast_explosion",
                "firefist_hit",
                "emberfall_impact",
                "cinder_land",
            ):
                self.drum(0, 1.53)
                self.wood(0.002, 1, 1.81)
                if name == "firefist_hit":
                    self.wood(0.036, 0.83, 0.88)
                if name == "emberfall_impact":
                    for at in (0.118, 0.361, 0.76, 1.16):
                        self.coals(at, 0.58, 0.81 - at * 0.44)
            elif name == "cast_ember":
                self.splinters(0, 0.24, 16, 0.68)
            else:
                self.gust(0.09, 0.069, 1.1, 1.41 if name == "cast_fireball" else 0.71)
            self.coals(0.002, self.t[-1] * 0.83)
            if name == "cast_firefist":
                self.steel(0.036, 0.35)
        elif name in ("cast_thunder", "cast_shock", "cast_spark", "cast_storm"):
            at = 0.357 if name == "cast_storm" else 0
            if at:
                self.gust(0.18, 0.153, 1.06, 0.53)
            for j in range(11 if name == "cast_shock" else 5):
                offset = at + j * self.rng.uniform(0.011, 0.036)
                self.burst(offset, 0.00023, 0.012, 1250, 7300, 0.96)
                self.sweep(offset, 1200, 239, 0.019, 0.45, 0.001, 0.21)
            if name in ("cast_thunder", "cast_storm"):
                self.drum(at, 1.66)
                self.burst(at + 0.06, 0.009, 0.206, 59, 321, 1.07)
                self.splinters(at, 0.42, 12, 0.54)
        elif name in ("cast_frost", "cast_shatter", "cast_coldsnap"):
            self.gust(0.109, 0.081, 0.58, 1.56)
            if name == "cast_coldsnap":
                self.drum(0, 0.92)
            if name == "cast_shatter":
                self.splinters(0, 0.36, 31, 0.7)
            for i in range(11):
                self.ring(
                    self.rng.uniform(0, 0.28),
                    self.rng.uniform(980, 2910),
                    0.128,
                    0.168,
                    0.52,
                )
        elif name in ("cast_water", "cast_tide", "cast_venom"):
            span = self.t[-1] * 0.72
            self.gust(
                span * 0.37, span * 0.33, 0.79, 0.9 if name == "cast_water" else 0.57
            )
            for i in range(27):
                freq = self.rng.uniform(197, 1230)
                self.sweep(
                    self.rng.uniform(0, span), freq, 2.18 * freq, 0.027, 0.29, 0.002
                )
            if name == "cast_tide":
                self.burst(0.13, 0.07, 0.29, 75, 405, 0.94)
            if name == "cast_venom":
                self.burst(0.059, 0.021, 0.185, 1720, 6660, 0.61)
        elif name in ("cast_growth", "cast_wildroot"):
            self.splinters(0.003, 0.64, 26, 0.42)
            self.wood(0, 0.55, 1.4)
            self.gust(0.29, 0.215, 0.48, 1.12)
            if name == "cast_wildroot":
                self.sweep(0.11, 70, 153, 0.48, 0.76, 0.19)
                self.wood(0.59, 0.43, 1.7)
                self.ring(0.69, 294, 0.15, 0.29)
        elif name in (
            "cast_shadow",
            "cast_curse",
            "cast_void",
            "cast_wraith",
            "cast_lich",
            "cast_drain",
            "cast_gravity",
            "cast_incantation",
        ):
            hz = {
                "cast_shadow": 313,
                "cast_void": 132,
                "cast_curse": 445,
                "cast_wraith": 621,
                "cast_lich": 172,
                "cast_drain": 481,
                "cast_gravity": 231,
                "cast_incantation": 330,
            }[name]
            span = self.t[-1]
            self.gust(span * 0.38, span * 0.265, 1, 0.47)
            self.sweep(0, hz, hz * 0.34, span * 0.27, 0.54, 0.092, 0.04)
            self.burst(0.04, 0.081, 0.142, 1140, 4700, 0.48)
            if name in ("cast_lich", "cast_incantation", "cast_wraith"):
                for i in range(3):
                    self.throat(0.045 + i * 0.235, hz * 0.42, 0.087, 1 + i * 0.36)
            if name in ("cast_gravity", "cast_void"):
                self.drum(span * 0.53)
            if name == "cast_curse":
                self.splinters(0.142, 0.37, 11, 0.38)
        else:
            notes = {
                "cast_arcane": (440, 659, 880),
                "cast_life": (587, 880),
                "cast_bloom": (330, 494, 659),
                "cast_holy": (220, 440, 554, 659),
                "cast_blessing": (294, 370, 440, 587),
                "cast_chime": (880, 1109, 1318),
                "cast_rune": (659, 988),
                "cast_blink": (987, 494),
                "cast_ward": (330, 440, 659),
                "cast_powerup": (196, 294, 392, 587),
                "cast_pulse": (147, 98),
            }[name]
            span = self.t[-1]
            self.gust(span * 0.24, span * 0.19, 0.48, 0.86)
            for i, hz in enumerate(notes):
                self.ring(
                    0.003 + span * 0.43 * i / len(notes), hz, span * 0.195, 0.46, 0.32
                )
            if name in ("cast_blink", "cast_pulse"):
                self.drum(0.001, 0.69)
            if name == "cast_ward":
                self.steel(0.014, 0.56)
            if name == "cast_powerup":
                self.sweep(0, 128, 820, 0.343, 0.42, 0.153)
            if name == "cast_holy":
                self.ring(0, 147, 0.36, 0.38, 1)


def render(name, take):
    if name in VOICES:
        _, duration, target = VOICES[name]
    elif name in SIGNALS:
        duration, target = SIGNALS[name][:2]
    else:
        duration = SPELL_LENGTHS[name] if name in SPELL_LENGTHS else LENGTHS[name]
        target = -20.5 if duration < 0.5 else -19
        if name in ("voidmaul_slam", "emberfall_impact", "wildroot_burst", "boom"):
            target = -16.8
        if name in ("voidmaul_lift", "warden_swing", "pyrefang_snap", "swing", "hit"):
            target = -22
        if name.endswith("_tail"):
            target = -23
        if name == "guard_sink":
            target = -25
        # Two of these sound at once, one at each end of the trade.
        if name in ("stead_rise", "stead_open"):
            target = -21.5
        if name in ("earthbreak_land", "horizon_blast", "wave_break", "stomp_wave"):
            target = -17.5
        if name in ("cast_piercing_round", "cast_horizon_shot"):
            target = -24
        if name in ("gunshot", "rifle_crack", "horizon_blast"):
            target = {"gunshot": -18.5, "rifle_crack": -17.5, "horizon_blast": -16.3}[
                name
            ]
    seed = hashlib.sha256(f"orchard/{name}/{take}".encode()).digest()
    voice = Voice(duration, int.from_bytes(seed[:8], "little"), 1, 1.13, 0.91)
    voice.design(name)
    detail(voice, name)
    return voice.finish(target, 0.052 if duration < 0.5 else 0.11)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--only", nargs="+")
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    manifest = (ROOT / "src/game/sfx_bank.ts").read_text()
    bank = dict(re.findall(r"files\('([a-z_]+)', (\d+)\)", manifest))
    recipes = set(SIGNALS) | set(LENGTHS) | set(VOICES) | set(SPELL_LENGTHS)
    if bank.keys() != recipes:
        raise ValueError(bank.keys() ^ recipes)
    for name in args.only or bank:
        for i in range(1, int(bank[name]) + 1):
            audio = render(name, i)
            if not np.all(np.isfinite(audio)) or np.max(abs(audio)) < 0.03:
                raise ValueError(name)
            save(args.out / f"{name}_{i}.ogg", audio)


if __name__ == "__main__":
    main()
