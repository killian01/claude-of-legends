"""Source frames for the film, inclusive at 24 fps. Keep accents in source time."""

CUTS = [
    (113, 169, "La traque"),
    (176, 218, "Nightbow"),
    (302, 327, "Pas du chasseur"),
    (351, 392, "Double tir"),
    (233, 275, "Salve"),
    (409, 465, "Entrave"),
    (483, 590, "Pluie d'eclipse"),
    (4, 46, "Ashvyn"),
]


def assemble():
    import sys
    import wave
    from math import sin, tau
    from pathlib import Path

    import aud
    import bpy
    import numpy as np

    root = Path(__file__).resolve().parents[1]
    base = root / "art_src/ashvyn"
    folder = base / "cinema"
    frames = [f for first, last, _ in CUTS for f in range(first, last + 1)]
    where = {f: i for i, f in enumerate(frames)}
    end = len(frames)
    print("Edit", end, "frames", end / 24, "seconds", flush=True)
    sr = 48000
    per_frame = sr // 24
    count = end * per_frame
    mix = np.zeros((count, 2))
    rng = np.random.default_rng(61)

    def play(f, samples, gain, pan=0):
        start = where[f] * per_frame
        y = samples[: count - start] * gain
        mix[start : start + len(y)] += (
            y[:, None] * np.array([(1 - pan) ** 0.5, (1 + pan) ** 0.5]) * 0.707
        )

    def sound(f, file, gain, pan):
        effect = aud.Sound.file(str(root / "public/sfx" / (file + ".ogg")))
        play(f, effect.rechannel(1).resample(sr, 2).data().ravel(), gain, pan)

    # Dry snaps and rushes cross the cut with the projectile.
    for args in [
        (113, "cast_wind_1", 0.35, -0.3),
        (147, "cast_shroud_2", 0.24, 0.1),
        (178, "cast_draw_1", 0.62, -0.21),
        (201, "bow_1", 0.87, -0.23),
        (204, "weapon_air_1", 0.35, 0.05),
        (211, "arrow_hit_1", 0.72, 0.42),
        (302, "cast_fire_1", 0.37, 0.57),
        (306, "shadow_rush_2", 0.81, -0.18),
        (314, "emberfall_impact_1", 0.48, -0.41),
        (321, "cast_twin_1", 0.48, 0.42),
        (351, "cast_draw_1", 0.48, -0.18),
        (370, "bow_2", 0.74, -0.38),
        (372, "crossbow_1", 0.51, -0.27),
        (385, "arrow_hit_2", 0.67, 0.31),
        (387, "arrow_hit_3", 0.53, 0.56),
        (233, "cast_draw_2", 0.55, -0.28),
        (246, "moon_volley_1", 0.83, -0.13),
        (251, "weapon_air_2", 0.43, 0.13),
        (265, "arrow_hit_2", 0.56, 0.47),
        (266, "spell_hit_1", 0.52, 0.14),
        (409, "cast_barb_1", 0.73, -0.19),
        (425, "bow_1", 0.78, -0.34),
        (429, "weapon_air_1", 0.4, -0.05),
        (448, "arrow_hit_1", 0.76, 0.24),
        (449, "chain_2", 0.87, 0.09),
        (458, "chain_1", 0.24, -0.32),
        (484, "cast_eclipse_2", 0.72, -0.18),
        (495, "grove_impact_2", 0.19, 0.12),
        (507, "cast_draw_2", 0.5, -0.2),
        (519, "bow_2", 0.81, -0.03),
        (520, "moon_volley_2", 0.71, 0.05),
        (528, "cast_eclipse_1", 0.49, 0.14),
        (538, "eclipse_break_1", 0.94, 0.13),
        (566, "cast_thunder_3", 0.32, 0.16),
        (4, "cast_shroud_2", 0.24, -0.25),
    ]:
        sound(*args)
    for i in range(10):
        sound(541 + 5 * i, "moon_rain_" + str(i % 3 + 1), 0.46, sin(i * 2.754) * 0.52)

    def strike(f, hz, gain, pan, slow):
        x = np.arange(int(sr * slow)) / sr
        impact = np.sin(tau * (hz * x + 1.73 * (1 - np.exp(-28 * x))))
        grit = np.convolve(rng.normal(size=len(x)), np.ones(9) / 9, mode="same")
        env = np.exp(-6 * x / slow)
        play(
            f, (impact * env + 0.74 * grit * env**4) * np.minimum(1, x * 430), gain, pan
        )

    for i, f in enumerate([120, 130, 140, 150, 160, 495]):
        strike(f, 86 + i * 2, 0.23, (-1) ** i * 0.16, 0.27)
    for f in (
        113,
        151,
        201,
        211,
        314,
        370,
        386,
        246,
        265,
        425,
        449,
        494,
        519,
        538,
        551,
        564,
        576,
        4,
    ):
        strike(
            f, 48 if f != 538 else 37, 0.29 if f not in (538, 4) else 0.5, 0.03, 1.17
        )
    # Bowed harmonics overlap in stereo, cutting away before the last release.
    for f, until, chord in [
        (113, 201, [38, 45, 50]),
        (201, 314, [34, 41, 50]),
        (314, 246, [36, 43, 51]),
        (246, 425, [33, 40, 48]),
        (425, 495, [34, 41, 53]),
        (495, 519, [33, 45, 52, 64]),
        (538, 4, [26, 38, 45, 50, 53]),
        (4, 46, [38, 45, 57, 62]),
    ]:
        span = (where[until] - where[f]) / 24
        x = np.arange(int((span + 0.31) * sr)) / sr
        contour = np.clip(x / 0.23, 0, 1) * np.clip((span + 0.31 - x) / 0.48, 0, 1)
        for i, note in enumerate(chord):
            hz = 440 * 2 ** ((note - 69) / 12)
            for sign in (-1, 1):
                phase = tau * hz * (1 + sign * 0.0027) * x + 0.1 * np.sin(
                    28.1 * x + sign * i
                )
                carrier = sum(
                    np.sin(h * phase + 0.3 * i * h) / (h**1.31) for h in range(1, 7)
                )
                play(f, carrier * contour, 0.025 if i else 0.041, sign * 0.7)
    # A short draw creak and the resonant tail of the released string.
    for f in (201, 370, 246, 425, 519):
        x = np.arange(sr // 2) / sr
        play(
            f,
            np.sin(tau * (178 * x + 1.7 * (1 - np.exp(-62 * x)))) * np.exp(-12 * x),
            0.17,
            -0.2,
        )
    for delay, gain in [(0.075, 0.14), (0.134, 0.095), (0.229, 0.051), (0.381, 0.027)]:
        shift = round(sr * delay)
        mix[shift:] += mix[:-shift, ::-1] * gain
    t = np.arange(count) / sr
    mix *= np.minimum(1, np.minimum(t / 0.19, (end / 24 - t) / 0.53))[:, None]
    mix = np.tanh(mix * 1.38)
    mix *= 0.86 / np.max(abs(mix))
    wav = folder / "eclipse.wav"
    with wave.open(str(wav), "wb") as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(sr)
        out.writeframes((mix * 32767).astype("<i2").tobytes())

    if "--audio-only" in sys.argv:
        return
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    rr = sc.render
    rr.resolution_x, rr.resolution_y = 1440, 620
    rr.resolution_percentage = 100
    rr.fps = 24
    sc.view_settings.view_transform = "Standard"
    sc.frame_start, sc.frame_end = 1, end
    tracks = sc.sequence_editor_create().strips
    tracks.new_sound("Sous l'eclipse", str(wav), 1, 1)

    def still(f):
        return folder / f"take_{f:04d}.png"

    missing = [f for f in frames if not still(f).is_file()]
    if missing:
        raise FileNotFoundError(
            f"Missing {len(missing)} frames starting at {missing[0]}"
        )

    def alpha(ob, f, v):
        ob.blend_alpha = v
        ob.keyframe_insert("blend_alpha", frame=f)

    for first, last, title in CUTS:
        start = where[first] + 1
        shot = tracks.new_image(title, str(still(first)), 2, start)
        for f in range(first + 1, last + 1):
            shot.elements.append(still(f).name)
        shot.right_handle = where[last] + 2
        shot.blend_type = "ALPHA_OVER"
        sc.timeline_markers.new(title, frame=start)
        if first == 113:
            alpha(shot, 1, 0.06)
            alpha(shot, 7, 1)
        if first == 4:
            alpha(shot, end - 13, 1)
            alpha(shot, end, 0.01)
    # A compact end signature keeps the draw and impact shots clear.
    title = tracks.new_effect("Ashvyn", "TEXT", 4, where[4] + 1, length=43)
    face = Path("C:/Windows/Fonts/georgia.ttf")
    if face.exists():
        title.font = bpy.data.fonts.load(str(face))
    title.font_size = 69
    title.anchor_x = title.anchor_y = "CENTER"
    title.location = (0.738, 0.49)
    title.text = "A S H V Y N"
    title.color = (1, 0.864, 0.67, 1)
    title.blend_type = "ALPHA_OVER"
    for f, a in [(end - 42, 0), (end - 30, 1), (end - 10, 1), (end, 0)]:
        alpha(title, f, a)
    rr.image_settings.media_type = "VIDEO"
    rr.image_settings.file_format = "FFMPEG"
    rr.ffmpeg.format = "MPEG4"
    rr.ffmpeg.codec = "H264"
    rr.ffmpeg.audio_codec = "AAC"
    rr.ffmpeg.audio_bitrate = 224
    rr.ffmpeg.constant_rate_factor = "HIGH"
    rr.filepath = str(base / "Ashvyn-eclipse.mp4")
    bpy.ops.wm.save_as_mainfile(
        filepath=str(base / "Ashvyn-montage.blend"), compress=True
    )
    bpy.ops.render.render(animation=True)


if __name__ == "__main__":
    assemble()
