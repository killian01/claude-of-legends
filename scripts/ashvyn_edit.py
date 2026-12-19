"""Cut the Ashvyn showcase frames with chapter labels and a 48 kHz sound mix."""

import sys
import wave
from math import cos, pi, sin, tau
from pathlib import Path

import aud
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "art_src/ashvyn"
STILLS = BASE / "showcase"
SFX = ROOT / "public/sfx"
FPS = 24
END = 696
CHAPTERS = [
    (1, "01", "Au repos", "Ashvyn   /   Archer spectral"),
    (49, "02", "Marche", "D\u00e9placement   /   Arc en main"),
    (113, "03", "Course", "D\u00e9placement   /   Profil et trois quarts"),
    (173, "04", "Tir de base", "Attaque   /   Fl\u00e8che spectrale"),
    (
        221,
        "Q",
        "Salve d\u2019ombre",
        "Shadow Volley   /   Frappe toutes les cibles dans un c\u00f4ne de 60\u00b0.",
    ),
    (
        293,
        "W",
        "Pas du chasseur",
        "Hunter\u2019s Step   /   Bondit en avant et pr\u00e9pare un double tir.",
    ),
    (
        341,
        "P",
        "Double tir",
        "Twinshot   /   Un second trait part toutes les trois attaques et apr\u00e8s le W.",
    ),
    (
        397,
        "E",
        "Fl\u00e8che entravante",
        "Pinning Arrow   /   Ralentit de pr\u00e8s et immobilise \u00e0 partir de 6 unit\u00e9s.",
    ),
    (
        481,
        "R",
        "Pluie d\u2019\u00e9clipse",
        "Eclipse Rain   /   R\u00e9v\u00e8le, ralentit et blesse les ennemis pendant 3 secondes.",
    ),
    (601, "10", "Coup re\u00e7u", "R\u00e9action   /   Recul sur l\u2019impact"),
    (633, "11", "Mort", "Chute   /   L\u00e2cher de l\u2019arc et effondrement"),
]


def mix():
    sr = 48000
    count = sr * END // FPS
    t = np.arange(count) / sr
    rng = np.random.default_rng(127)
    audio = np.zeros((count, 2))
    # Low, slowly beating fifth under the recordings.
    for i, hz in enumerate([73.42, 110, 146.83, 220, 293.66]):
        env = 0.011 * (1 + 0.47 * np.sin((0.5 + i * 0.14) * t + 1.5 * i))
        for channel in (0, 1):
            audio[:, channel] += env * np.sin(
                tau * (hz + 0.067 * channel) * t + 0.23 * np.cos(0.85 * t + i)
            )

    def layer(f, signal, gain, pan):
        start = (f - 1) * sr // FPS
        s = signal[: count - start] * gain
        audio[start : start + len(s)] += s[:, None] * np.array(
            [cos(pi * (pan + 1) / 4), sin(pi * (pan + 1) / 4)]
        )

    def sound(f, name, gain, pan=0):
        sample = (
            aud.Sound.file(str(SFX / (name + ".ogg")))
            .rechannel(1)
            .resample(sr, 2)
            .data()
            .ravel()
        )
        layer(f, sample, gain, pan)

    for start, spacing, n, gain in [(58, 16, 4, 0.17), (120, 10, 6, 0.23)]:
        for i in range(n):
            x = np.arange(9200) / sr
            pitch = rng.uniform(1, 1.17)
            tap = np.sin(tau * pitch * (94 * x - 87 * x * x)) * np.exp(-34 * x)
            tap += (
                np.convolve(rng.normal(size=len(x)), np.ones(6) / 6, mode="same")
                * 0.66
                * np.exp(-56 * x)
            )
            layer(start + spacing * i, tap, gain, (-1) ** i * 0.13)
    for f, s, g, p in [
        (2, "cast_shroud_2", 0.26, 0),
        (178, "cast_draw_1", 0.46, -0.25),
        (201, "bow_1", 0.70, -0.35),
        (211, "arrow_hit_1", 0.76, 0.49),
        (227, "cast_draw_2", 0.54, -0.2),
        (246, "moon_volley_1", 0.92, -0.22),
        (265, "arrow_hit_2", 0.59, 0.55),
        (266, "spell_hit_1", 0.36, 0.27),
        (298, "cast_shroud_1", 0.58, -0.53),
        (306, "shadow_rush_2", 0.73, -0.25),
        (321, "cast_twin_1", 0.64, 0.55),
        (347, "cast_draw_1", 0.42, -0.12),
        (370, "bow_2", 0.67, -0.5),
        (372, "crossbow_1", 0.39, -0.3),
        (385, "arrow_hit_2", 0.65, 0.52),
        (387, "arrow_hit_3", 0.56, 0.42),
        (404, "cast_barb_1", 0.75, -0.25),
        (425, "bow_1", 0.68, -0.33),
        (428, "weapon_air_1", 0.47, 0.12),
        (448, "arrow_hit_1", 0.68, 0.12),
        (449, "chain_2", 0.86, 0),
        (472, "chain_1", 0.24, 0),
        (485, "cast_eclipse_2", 0.74, -0.22),
        (519, "moon_volley_2", 0.77, -0.31),
        (528, "cast_eclipse_1", 0.46, 0.14),
        (538, "eclipse_break_1", 0.92, 0.13),
        (607, "hurt_1", 0.65, 0),
        (608, "cut_hit_1", 0.39, 0),
        (635, "hurt_2", 0.55, 0),
        (636, "crush_hit_3", 0.61, 0),
        (651, "blunt_2", 0.45, 0.1),
        (652, "chain_1", 0.28, 0.38),
        (668, "crush_hit_2", 0.73, 0),
    ]:
        sound(f, s, g, p)
    for i in range(10):
        sound(
            542 + 5 * i,
            "moon_rain_" + str(i % 3 + 1),
            0.52,
            sin(i * 2.754) * 0.44 + 0.11,
        )
    # Short stereo reflections. A final envelope protects both edit points.
    for delay, gain in [(0.074, 0.16), (0.158, 0.094), (0.282, 0.047)]:
        n = round(sr * delay)
        audio[n:] += gain * audio[:-n, ::-1]
    audio *= np.minimum(1, np.minimum(t / 0.24, (END / FPS - t) / 0.68))[:, None]
    audio = np.tanh(audio * 1.46)
    audio *= 0.87 / np.max(np.abs(audio))
    with wave.open(str(STILLS / "arc.wav"), "wb") as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(sr)
        out.writeframes((audio * 32767).astype("<i2").tobytes())


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
r = sc.render
r.resolution_x, r.resolution_y = 1280, 720
r.resolution_percentage = 100
r.fps = FPS
sc.view_settings.view_transform = "Standard"
sc.frame_start = 1
sc.frame_end = END
s = sc.sequence_editor_create().strips


def rect(ch, first, n, x, y, w, h, color, rot=0):
    ob = s.new_effect("Line", "COLOR", ch, first, length=n)
    ob.color = color
    ob.blend_type = "ALPHA_OVER"
    tr = ob.transform
    tr.offset_x = x - 640
    tr.offset_y = y - 360
    tr.scale_x = w / 1280
    tr.scale_y = h / 720
    tr.rotation = rot
    return ob


def font(file):
    f = Path("C:/Windows/Fonts") / file
    return bpy.data.fonts.load(str(f)) if f.is_file() else None


serif = font("georgia.ttf")
sans = font("segoeui.ttf")
bold = font("seguisb.ttf")


def label(ch, first, n, words, x, y, sz, face, rgb, align="LEFT"):
    ob = s.new_effect("Legend", "TEXT", ch, first, length=n)
    ob.text = words
    ob.font_size = sz
    if face:
        ob.font = face
    ob.anchor_x = align
    ob.anchor_y = "CENTER"
    ob.location = (x / 1280, y / 720)
    ob.color = (*rgb, 1)
    ob.blend_type = "ALPHA_OVER"


preview = "--test" in sys.argv
requested = (
    [int(n) for n in sys.argv[sys.argv.index("--test") + 1 :]]
    if preview
    else range(1, END + 1)
)
missing = [f for f in [1, *requested] if not (STILLS / f"view_{f:04d}.png").exists()]
if missing:
    raise FileNotFoundError(f"Missing showcase frames {missing[:8]}")
images = s.new_image("Blender", str(STILLS / "view_0001.png"), 2, 1)
for f in range(2, END + 1):
    images.elements.append(f"view_{f:04d}.png")
images.right_handle = END + 1
images.transform.offset_y = 50
images.blend_type = "ALPHA_OVER"
bg = (0.038, 0.041, 0.081)
amber = (0.903, 0.738, 0.48)
ivory = (0.956, 0.94, 1)
iris = (0.773, 0.68, 0.991)
rect(1, 1, END, 640, 360, 1280, 720, bg)
rect(3, 1, END, 640, 99, 1280, 2, (0.32, 0.254, 0.462))
rect(4, 1, END, 62, 49, 48, 48, amber, pi / 4)
rect(5, 1, END, 62, 49, 45, 45, (0.101, 0.079, 0.185), pi / 4)
label(6, 1, END, "A S H V Y N", 1113, 63, 23, serif, amber, "CENTER")
for i in range(len(CHAPTERS)):
    rect(10 + i, 1, END, 1013 + 20 * i, 32, 14, 3, (0.25, 0.207, 0.355))
for i, (first, tag, name, detail) in enumerate(CHAPTERS):
    length = (CHAPTERS[i + 1][0] if i + 1 < len(CHAPTERS) else END + 1) - first
    label(
        7,
        first,
        length,
        tag,
        62,
        50,
        29 if len(tag) == 1 else 21,
        bold,
        ivory,
        "CENTER",
    )
    label(8, first, length, name, 123, 65, 35, serif, ivory)
    label(9, first, length, detail, 124, 27, 21, sans, (0.76, 0.745, 0.87))
    rect(21, first, length, 1013 + 20 * i, 32, 14, 5, iris)
    sc.timeline_markers.new(name, frame=first)
mix()
s.new_sound("Ashvyn", str(STILLS / "arc.wav"), 22, 1)
if preview:
    for n in sys.argv[sys.argv.index("--test") + 1 :]:
        sc.frame_set(int(n))
        r.image_settings.file_format = "PNG"
        r.filepath = str(STILLS / ("legend_" + n + ".png"))
        bpy.ops.render.render(write_still=True)
else:
    r.image_settings.media_type = "VIDEO"
    r.image_settings.file_format = "FFMPEG"
    r.ffmpeg.format = "MPEG4"
    r.ffmpeg.codec = "H264"
    r.ffmpeg.audio_codec = "AAC"
    r.ffmpeg.audio_bitrate = 192
    r.ffmpeg.constant_rate_factor = "HIGH"
    r.filepath = str(BASE / "Ashvyn-sortileges.mp4")
    bpy.ops.render.render(animation=True)
