"""Build a local Blender performance from the ten original NLA clips.
Run on ashvyn.blend with -- --optix (or CPU). Pass --test 246 260 etc for stills.
No edits are written to the rigging master.
"""

import math
import random
import sys
from math import cos, pi, sin, tau
from pathlib import Path

import bpy
from mathutils import Quaternion
from mathutils import Vector as V

scene = bpy.context.scene
base = Path(bpy.data.filepath).parent
folder = base / "showcase"
folder.mkdir(exist_ok=True)
rng = random.Random(412)
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
O = V()
cam = scene.camera
objects = scene.objects
rig = objects["AshvynRig"]
source = objects["Eclipse"]
props = [
    "Nightbow | grip",
    "String upper",
    "String lower",
    "Eclipse",
    "Volley 1",
    "Volley -1",
]
glow = source.children[0]
r = scene.render
r.fps = 24
r.resolution_x, r.resolution_y = 1280, 620
r.resolution_percentage = 100
r.use_persistent_data = True
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGB"
r.image_settings.compression = 16
r.filepath = str(folder / "view_")
r.use_overwrite = True
scene.cycles.samples = 6
scene.cycles.max_bounces = 3
scene.cycles.diffuse_bounces = 1
scene.cycles.glossy_bounces = 2
if "--optix" in sys.argv:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.refresh_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    scene.cycles.device = "GPU"
    scene.cycles.denoiser = "OPTIX"
scene.frame_start, scene.frame_end = 1, 696
scene.frame_set(178)
graph = bpy.context.evaluated_depsgraph_get()
ghostmesh = bpy.data.meshes.new_from_object(objects["Ashvyn"].evaluated_get(graph))
ghostmesh.materials.clear()
# A second Nightbow strip shows the attack primed by W.
schedule = [
    (1, "Idle", 1, 1),
    (49, "Walk", 1, 2),
    (113, "Run", 1, 3),
    (173, "Nightbow", 1.45, 1),
    (221, "Cast_Q", 2.5, 1),
    (293, "Cast_W", 2.5, 1),
    (341, "Nightbow", 1.55, 1),
    (397, "Cast_E", 2, 1),
    (481, "Cast_R", 1.5, 1),
    (541, "Idle", 1, 1.25),
    (601, "Hit", 2, 1),
    (633, "Death", 1, 1),
]
scene.timeline_markers.clear()
for start, name, _, _ in schedule:
    scene.timeline_markers.new("Twinshot" if start == 341 else name, frame=start)
for obj in [
    rig,
    *(objects[n] for n in props),
    objects["Nightbow | limbs"].data.shape_keys,
]:
    data = obj.animation_data
    clips = {t.name: t.strips[0].action for t in data.nla_tracks}
    for track in list(data.nla_tracks):
        data.nla_tracks.remove(track)
    for start, name, stretch, cycles in schedule:
        track = data.nla_tracks.new()
        track.name = name if start != 341 else "Twinshot"
        strip = track.strips.new(name, start, clips[name])
        strip.extrapolation = "HOLD_FORWARD"
        strip.scale = stretch
        strip.repeat = cycles


def key(obj, attr, f, v):
    setattr(obj, attr, v)
    obj.keyframe_insert(attr, frame=f)


def bake_string():
    # The two cylinder transforms interpolate independently when the NLA
    # playback rate changes. Resolve a common contact and both real tips
    # on each output frame, including frames between the master keys.
    limbs = objects["Nightbow | limbs"]
    halves = [objects["String upper"], objects["String lower"]]
    keys = limbs.data.shape_keys
    base_shape, flex = keys.key_blocks[:2]
    tips = [
        min(limbs.data.vertices, key=lambda v: (v.co - V((-0.463, 0, z))).length).index
        for z in (0.623, -0.761)
    ]
    samples = []
    for f in range(1, scene.frame_end + 1):
        scene.frame_set(f)
        tip_points = [
            limbs.matrix_world @ base_shape.data[i].co.lerp(flex.data[i].co, flex.value)
            for i in tips
        ]
        centers = [half.matrix_world @ (-0.5 * Z) for half in halves]
        middle = (centers[0] + centers[1]) * 0.5
        if any(
            a <= f <= b
            for a, b in ((182, 203), (229, 251), (351, 373), (405, 429), (492, 521))
        ):
            middle = source.matrix_world.translation.copy()
        samples.append((f, middle, tip_points))
    for half in halves:
        half.animation_data_clear()
    for f, middle, tips_world in samples:
        for half, tip in zip(halves, tips_world):
            span = tip - middle
            rotate = Z.rotation_difference(span.normalized())
            if rotate.dot(half.rotation_quaternion) < 0:
                rotate.negate()
            key(half, "location", f, (tip + middle) / 2)
            key(half, "rotation_quaternion", f, rotate)
            key(half, "scale", f, (1, 1, span.length))
    scene.frame_set(1)


bake_string()


def size(obj, f, s):
    key(obj, "scale", f, (s, s, s) if isinstance(s, (float, int)) else s)


def window(o, start, end):
    for f, off in [(start - 1, True), (start, False), (end, False), (end + 1, True)]:
        key(o, "hide_render", f, off)
        key(o, "hide_viewport", f, off)
    return o


def link(n, data=None, pos=O, parent=None):
    ob = bpy.data.objects.new(n, data)
    scene.collection.objects.link(ob)
    ob.parent = parent
    ob.location = pos
    return ob


def mat(name, rgb, emit=0, metal=0, rough=0.42):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = m.node_tree.nodes["Principled BSDF"]
    for socket, val in [
        ("Base Color", (*rgb, 1)),
        ("Metallic", metal),
        ("Roughness", rough),
        ("Emission Color", (*rgb, 1)),
        ("Emission Strength", emit),
    ]:
        shader.inputs[socket].default_value = val
    if emit:
        m.cycles.emission_sampling = "NONE"
    return m


def geometry(name, vs, faces, m):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vs, [], faces)
    data.materials.append(m)
    data.update()
    return data


def path(name, pts, m, w=0.01, cyclic=False, parent=None):
    d = bpy.data.curves.new(name, "CURVE")
    d.dimensions = "3D"
    d.bevel_depth = w
    d.bevel_resolution = 1
    d.materials.append(m)
    sp = d.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, v in zip(sp.points, pts):
        p.co = (*v[:3], 1)
        if len(v) > 3:
            p.radius = v[3]
    sp.use_cyclic_u = cyclic
    return link(name, d, parent=parent)


def polar(a, r, z=0):
    return V((r * cos(a), r * sin(a), z))


def ring(center, rad, m, width=0.01, parent=None, sides=96):
    ob = path(
        "Orbit",
        [polar(tau * i / sides, rad) for i in range(sides)],
        m,
        width,
        True,
        parent,
    )
    ob.location = center
    return ob


def gem(m, sides=5):
    return geometry(
        "Cut crystal",
        [polar(i * tau / sides, 1) for i in range(sides)] + [Z, -Z],
        [(i, (i + 1) % sides, sides) for i in range(sides)]
        + [((i + 1) % sides, i, sides + 1) for i in range(sides)],
        m,
    )


def aim(o, axis):
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = axis.to_track_quat("Z", "Y")


def point(pos, power, color, soft=1):
    data = bpy.data.lights.new("Radiance", "POINT")
    data.color = color
    data.energy = power
    data.shadow_soft_size = soft
    return link("Radiance", data, pos)


def pulse(pos, f, power, life=10, color=(0.47, 0.08, 1)):
    o = point(pos, 0, color, 0.72)
    for k, n in [(-2, 0), (0, 1), (life * 0.33, 0.55), (life, 0)]:
        key(o.data, "energy", f + k, power * n)


def ease(v):
    v = min(1, max(0, v))
    return v * v * (3 - 2 * v)


ice = mat("Selenite", (0.63, 0.39, 1), 5.2)
lilac = mat("Iris", (0.36, 0.054, 1), 3)
purple = mat("Dusk", (0.155, 0.012, 0.64), 1.5)
violet = mat("Ultraviolet", (0.073, 0.016, 0.28), 0.9)
brass = mat("Electrum", (0.54, 0.29, 0.098), 0.17, 0.79, 0.29)
sun = mat("Amber", (1, 0.49, 0.106), 2.5)
red = mat("Vermilion", (0.65, 0.058, 0.014), 1.25, 0.35)
black = mat("Onyx", (0.012, 0.007, 0.035), 0.12, 0.4, 0.32)
goldchip = gem(sun)
chip = gem(ice)
dust = gem(lilac)
frame = link("Archer / travel")
for obj in [
    rig,
    *(objects[n] for n in props),
    objects["Key"],
    objects["Fill"],
    objects["Rim"],
]:
    obj.parent = frame
for n in ["Key", "Fill", "Rim"]:
    objects[n].data.energy *= 0.81
# All camera cuts use matching held keys on adjacent frames.
for f in range(292, 342):
    key(frame, "location", f, X * (5 * ease((f - 304) / 18) if 293 <= f <= 340 else 0))


def view(f, center, offset, width):
    cam.location = V(center) + V(offset)
    cam.rotation_euler = (-V(offset)).to_track_quat("-Z", "Y").to_euler()
    cam.data.ortho_scale = width
    cam.keyframe_insert("location", frame=f)
    cam.keyframe_insert("rotation_euler", frame=f)
    cam.data.keyframe_insert("ortho_scale", frame=f)


front = (3.3, -6, 1.39)
side = (-6, -1.8, 1.2)
prev = None
for params in [
    (1, (0, 0, 1.18), (4, -6, 1.8), 5.97),
    (48, (0, 0, 1.21), (1.5, -6, 1), 5.43),
    (49, (0, -0.08, 1.12), side, 5.76),
    (112, (0, -0.08, 1.13), (-5, -4, 1.43), 5.96),
    (113, (0, -0.13, 1.08), side, 5.95),
    (152, (0, -0.13, 1.08), side, 5.95),
    (153, (0, -0.13, 1.1), (3, -6, 1.72), 5.91),
    (172, (0, -0.13, 1.1), (3, -6, 1.72), 5.91),
    (173, (0.17, 0, 1.15), (2.74, -6, 1.08), 5.57),
    (202, (0.25, -0.18, 1.58), (1.21, -6, 0.38), 3.65),
    (203, (2.35, -0.45, 1.2), (1.1, -7, 2), 7.3),
    (220, (2.47, -0.45, 1.15), (1.1, -7, 2), 7.4),
    (221, (0.26, 0, 1.15), (3, -6, 4), 5.8),
    (248, (0.26, 0, 1.21), (3, -6, 4.4), 5.88),
    (249, (3.2, -1.12, 0.97), (0, -4, 3.98), 14.45),
    (292, (3.23, -1.14, 1.01), (0.37, -4, 3.55), 14.56),
    (293, (0.7, 0, 1.13), front, 6.02),
    (304, (1.67, 0, 1.15), (1.5, -7, 2.09), 7.43),
    (313, (2.52, 0, 1.2), (0.36, -7, 2.42), 8.55),
    (324, (4.12, 0, 1.15), front, 7.18),
    (340, (4.88, 0, 1.19), front, 5.79),
    (341, (0.23, -0.12, 1.39), (2.03, -6, 0.87), 4.64),
    (372, (0.29, -0.23, 1.676), (2.94, -6, 0.62), 3.13),
    (373, (2.6, -0.49, 1.2), (0.5, -6, 2.46), 7.98),
    (396, (2.86, -0.5, 1.19), (0.5, -6, 2.46), 8.13),
    (397, (0.21, 0, 1.12), front, 5.86),
    (427, (0.3, 0, 1.09), front, 5.37),
    (428, (3.95, -0.8, 1.24), (-1, -6, 2.17), 10.89),
    (444, (4.49, -0.8, 1.21), (-1, -6, 2.17), 11.62),
    (445, (8.18, -1.18, 0.79), (-2, -6, 4.4), 8.26),
    (480, (8.21, -1.18, 0.75), (0.4, -7, 4.63), 8.36),
    (481, (0.15, 0, 1.15), (3.51, -6, 1.38), 5.65),
    (495, (0.14, -0.05, 1.03), (2.58, -6, 1.41), 5.09),
    (515, (0.19, 0, 1.14), (1.47, -6, 0.88), 5.64),
    (521, (0.21, -0.05, 1.28), (1.2, -6, 0.78), 6.15),
    (525, (0.7, -0.06, 1.97), (1, -6, 0.68), 8.88),
    (526, (5.3, -0.9, 0.89), (0.15, -8, 4.8), 16.69),
    (552, (5.65, -0.9, 0.82), (0.7, -8, 4.8), 16.32),
    (575, (5.91, -0.95, 0.62), (1.34, -8, 5.32), 16.00),
    (600, (5.98, -0.95, 0.62), (1.9, -8, 5.65), 16.49),
    (601, (0, 0, 1.16), front, 5.83),
    (632, (0, 0, 1.1), front, 5.8),
    (633, (0, -0.24, 1.04), (-5, -3, 2.3), 6.16),
    (652, (0.04, -0.88, 0.72), (-5, -3, 2.46), 6.14),
    (670, (0.13, -1.37, 0.42), (-5, -4, 3.4), 5.71),
    (696, (0.13, -1.37, 0.33), (-5, -4, 4.6), 5.36),
]:
    f, t, off, width = params
    if f > 173 and f - prev[0] > 1:
        # Interpolate the aim and the camera together across each shot.
        for i in range(prev[0] + 1, f):
            u = (i - prev[0]) / (f - prev[0])
            view(
                i,
                V(prev[1]).lerp(V(t), u),
                V(prev[2]).lerp(V(off), u),
                prev[3] + u * (width - prev[3]),
            )
    view(*params)
    prev = params

# Dark slate with a fine brass inlay and visible parallax during locomotion.
slate = mat("Slate", (0.012, 0.017, 0.036), 0, 0.22, 0.59)
nodes = slate.node_tree.nodes
join = slate.node_tree.links.new
noise = nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 1.3
noise.inputs["Detail"].default_value = 4
join(nodes.new("ShaderNodeTexCoord").outputs["Object"], noise.inputs["Vector"])
ramp = nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (0.004, 0.004, 0.014, 1)
ramp.color_ramp.elements[1].color = (0.036, 0.049, 0.089, 1)
join(noise.outputs[0], ramp.inputs[0])
join(ramp.outputs[0], nodes.get("Principled BSDF").inputs["Base Color"])
ground = link(
    "Court",
    geometry(
        "Ground",
        [(-70, -70, 0), (70, -70, 0), (70, 70, 0), (-70, 70, 0)],
        [(0, 1, 2, 3)],
        slate,
    ),
    -Z * 0.003,
)
for k, dist in [
    (48, 0),
    (112, 64 * 1.42 / 24),
    (113, 64 * 1.42 / 24),
    (172, 64 * 1.42 / 24 + 59 * 3.7 / 24),
    (173, 0),
]:
    key(ground, "location", k, Y * dist - Z * 0.003)
for f in range(49, 172):
    key(
        ground,
        "location",
        f,
        Y * (min(f - 49, 64) * 1.42 + max(f - 113, 0) * 3.7) / 24 - Z * 0.003,
    )
joint = mat("Joints", (0.003, 0.004, 0.009))
for i in range(-16, 14):
    path(
        "Seam",
        [(i * 1.4, -30, 0.003), (i * 1.4, 20, 0.003)],
        joint,
        0.005,
        parent=ground,
    )
    path(
        "Seam",
        [(-30, i * 1.4, 0.003), (30, i * 1.4, 0.003)],
        joint,
        0.005,
        parent=ground,
    )
inlay = mat("Inlay", (0.185, 0.104, 0.075), 0.05, 0.72)
for dist in (2.13, 2.21, 4.22, 4.29, 7.12, 7.16, 10.32):
    ring(Z * 0.004, dist, inlay, 0.006, ground, 192)
for i in range(48):
    a = tau * i / 48
    path(
        "Notch",
        [polar(a, 2.21, 0.005), polar(a, 2.46 if i % 4 == 0 else 2.265, 0.005)],
        inlay,
        0.007,
        parent=ground,
    )
    if i % 4 == 0:
        path(
            "Compass",
            [
                polar(a, 2.21, 0.005),
                polar(a + 0.042, 2.52, 0.005),
                polar(a, 3.3, 0.005),
                polar(a - 0.042, 2.52, 0.005),
            ],
            inlay,
            0.007,
            True,
            ground,
        )
for i in range(90):
    pos = V((rng.uniform(-5, 12), rng.uniform(1.7, 6.5), rng.uniform(0.14, 3.8)))
    ob = link("Mote", dust if i % 3 else goldchip, pos)
    s = rng.uniform(0.003, 0.012)
    ob.scale = (s, s, s * 1.36)
    for f in [1, 240, 480, 696]:
        key(
            ob,
            "location",
            f,
            pos + V((rng.uniform(-1, 1), 0, rng.uniform(-0.63, 0.63))),
        )


def shower(pos, f, n=14, m=chip, force=1):
    for i in range(n):
        life = rng.randint(7, 15)
        if 526 <= f < 601:
            life = min(life, 600 - f)
        obj = window(link("Cinder", m if i % 3 else dust), f, f + life)
        v = polar(2.4 * i, rng.uniform(0.44, 1.4), rng.uniform(0.16, 1.18)) * force
        aim(obj, v)
        width = rng.uniform(0.008, 0.027) * force
        for t in [0, 0.36, 0.74, 1]:
            at = f + t * life
            loc = pos + v * t - Z * (0.92 * force * t * t)
            loc.z = max(0.027, loc.z)
            key(obj, "location", at, loc)
            size(obj, at, V((width, width, 4.7 * width)) * (1 - t * t))


def ripple(pos, f, radius, material=ice, life=12):
    o = window(ring(pos, 1, material, 0.012), f, f + life)
    for k, rad in [(0, 0.06), (life * 0.51, 0.78), (life, 1)]:
        size(o, f + k, (radius * rad, radius * rad, 1))
    key(o.data, "bevel_depth", f, 0.034)
    key(o.data, "bevel_depth", f + life, 0.0001)


def beacon(pos, start, end, strike):
    # A warm training target that reads clearly against the violet shafts.
    parent = link("Ward", None, pos)
    parts = [
        link("Obsidian", gem(black, 7), parent=parent),
        link("Ember", gem(red, 7), parent=parent),
    ]
    parts[0].scale = (0.292, 0.292, 0.706)
    parts[1].scale = (0.305, 0.305, 0.587)
    for z in (-0.435, 0.435):
        ring(Z * z, 0.143, brass, 0.029, parent, 8)
    for i in range(6):
        p = polar(i * tau / 6, 0.32)
        path("Fluting", [Z * 0.716, p, -Z * 0.716], brass, 0.022, parent=parent)
    band = ring(O, 0.435, sun, 0.014, parent, 48)
    band.rotation_euler = (0.4, 0.17, 0)
    for sign in (-1, 1):
        window(
            ring(V((pos.x, pos.y, 0.022)), 0.47 + sign * 0.04, brass, 0.014), start, end
        )
    for o in parent.children:
        window(o, start, end)
    for f in range(start, end + 1):
        damage = max(f - strike, 0)
        shift = 0.18 * sin(damage * 0.49) * math.exp(-damage * 0.084)
        key(parent, "location", f, pos + X * shift + Z * (0.042 * sin(f * 0.16)))
        key(band, "rotation_euler", f, (0.36, 0.53, f * 0.061))
    pulse(pos - Z * 0.06, strike, 154, 10, (1, 0.18, 0.057))
    shower(pos, strike, 17, goldchip, 0.86)
    ripple(V((pos.x, pos.y, 0.031)), strike, 0.97, sun, 12)


# Hand off the arrow at the end of string travel. The same Tripo shell
# and luminous interior travel all the way to the target.
def missile(start, end, f, hit, width=1, length=1, tail=1.35):
    direction = (end - start).normalized()
    o = window(link("Eclipse flight", source.data), f, hit)
    window(link("Eclipse core", glow.data, parent=o), f, hit)
    aim(o, direction)
    o.rotation_quaternion = o.rotation_quaternion @ Quaternion(
        Z, 0.58 if f == 251 else 1.51
    )
    o.scale = (width, width, length)
    key(o, "location", f, start)
    key(o, "location", hit, end - direction * length * 1.3)
    for j in range(3):
        pts = []
        for i in range(24):
            t = i / 23
            a = j * tau / 3 + 6 * t
            p = polar(a, 0.053 * sin(pi * t), 0.68 - t * tail)
            pts.append((*p, 1 - t))
        trail = window(
            path(
                "Slipstream",
                pts,
                ice if j == 0 else lilac,
                0.009 if j == 0 else 0.015,
                parent=o,
            ),
            f,
            hit,
        )
        size(trail, f, 0.05)
        size(trail, f + 3, 1)
    for i in range(f + 1, hit):
        t = (i - f) / (hit - f)
        key(o, "location", i, start.lerp(end - direction * length * 1.3, t))
    return o


def charge(f):
    # Pull the light into the spectral shaft as it comes up to full draw.
    # Sample before loose, using fractional NLA time for the retimed attacks.
    release = {201: 200.55, 246: 246, 370: 370.45, 425: 425, 519: 518.5}[f]
    scene.frame_set(int(release), subframe=release % 1)
    socket = source.matrix_world.copy()
    pos = socket @ V((0, 0, 0.94))
    direction = (socket.to_quaternion() @ Z).normalized()
    pulse(pos, f, 95, 8)
    for i in range(18):
        a = tau * i / 18
        start = f - rng.randint(8, 15)
        d = (
            X.rotation_difference(direction)
            @ V((0.18 * sin(a * 3), cos(a), sin(a)))
            * rng.uniform(0.27, 0.57)
        )
        o = window(link("Gather", dust if i % 2 else chip), start, f)
        aim(o, d)
        key(o, "location", start, pos + d)
        key(o, "location", f, pos)
        size(o, start, 0.002)
        size(o, f - 4, (0.009, 0.009, 0.071))
        size(o, f, 0.002)


# Replace the short preview flights only after the nock clears the string.
origins = {}
for f, end in [(204, 220), (251, 292), (373, 396), (429, 480), (522, 600)]:
    scene.frame_set(f)
    origins[f] = source.matrix_world.translation.copy()
    for n in ["Eclipse", "Volley 1", "Volley -1"]:
        for ob in [objects[n], *objects[n].children]:
            for k, off in [(f - 1, False), (f, True), (end + 1, False)]:
                key(ob, "hide_render", k, off)
                key(ob, "hide_viewport", k, off)

# Basic shot and the primed double shot. Both shafts converge on the same ward.
for f, at, pos, last in [
    (204, 211, V((4.84, -0.78, 1.69)), 220),
    (373, 385, V((5.35, -0.84, 1.62)), 396),
]:
    beacon(pos, f - 1, last, at)
    charge(f - 3)
    missile(origins[f], pos, f, at, 1.12, 1, 1.82)
    if f == 373:
        twin = missile(origins[f], pos, f, at, 1.02, 0.91, 2.33)
        for k in range(1, at - f):
            t = k / (at - f)
            side = sin(t * pi)
            cur = origins[f].lerp(pos, t)
            direction = pos - origins[f]
            direction.normalize()
            key(
                twin,
                "location",
                f + k,
                cur - direction * t * 0.91 * 1.30 + V((-0.11, -0.5, 0.47)) * side,
            )
        shower(pos, at + 2, 11, chip, 0.63)
        pulse(pos, at + 2, 127)
        # Two orbits show the readied passive.
        for j in range(2):
            orb = window(link("Twin ember", chip), 341, 372)
            for k in range(341, 373):
                t = ease((k - 357) / 15)
                pt = polar(
                    j * pi + k * 0.24, 0.85, 1.15 + 0.22 * sin(k * 0.24 + j * pi)
                )
                key(orb, "location", k, pt.lerp(origins[f], t))
            orb.scale = (0.03, 0.03, 0.079)

# Shadow Volley. The three nocked shafts fan into seven trails across 60 degrees.
charge(246)
cone = link("Shadow volley")
origin = V((0, -0.30, 0.031))
arc = []
for i in range(65):
    a = -0.125 + pi / 6 * (i / 32 - 1)
    arc.append(origin + polar(a, 7))
for j in (0, -1):
    window(path("Limit", [origin, arc[j]], purple, 0.015, parent=cone), 246, 278)
window(path("Front", arc, lilac, 0.018, parent=cone), 246, 278)
for f, s in [(246, 0.01), (251, 0.31), (265, 1), (278, 1)]:
    size(cone, f, s)
for i in range(-3, 4):
    a = -0.125 + pi / 6 * i / 3
    end = V((0, -0.30, 1.55)) + polar(a, 6.59)
    begin = origins[251] + V((0, i * 0.039, 0))
    missile(begin, end, 251, 265, 1.47, 1.12, 3.57)
    if i % 2:
        beacon(end, 249, 292, 265)
    else:
        shower(end, 265, 6, dust, 0.72)
for f in (255, 261):
    pulse(V(((f - 250) * 0.4, -0.73, 1.24)), f, 220, 8)

# Hunter's Step. Leave three snapshots of the actual deformed skeleton.
specter = mat("Afterimage", (0.235, 0.034, 0.74), 1.5)
shader = specter.node_tree.nodes.get("Principled BSDF")
shader.inputs["Alpha"].default_value = 0.155
specter.surface_render_method = "BLENDED"
ghostmesh.materials.append(specter)
for i in range(3):
    birth = 307 + i * 4
    o = window(
        link("Echo", ghostmesh, X * (5 * ease((birth - 304) / 18))), birth, birth + 12
    )
    size(o, birth, 1)
    size(o, birth + 7, (0.97, 0.98, 1.01))
    size(o, birth + 12, (0.03, 0.025, 0.08))
    key(o, "location", birth + 6, o.location.copy())
    key(o, "location", birth + 12, o.location + V((0.52, 0, 0.41)))
for j in range(11):
    pts = []
    for i in range(64):
        t = i / 63
        a = 5.29 * t + j * 2.4
        pts.append(
            (
                -4.7 * t,
                0.35 * sin(a) * sin(pi * t),
                (0.20 + 0.052 * j) * cos(a) * sin(pi * t) + 0.21 * t,
                0.04 + sin(pi * t) ** 0.65,
            )
        )
    wind = window(
        path("Shroud", pts, (ice, purple, lilac)[j % 3], 0.008 + j * 0.0013), 305, 331
    )
    for f in range(305, 332):
        x = 5 * ease((f - 304) / 18)
        key(wind, "location", f, V((x, 0, 0.79 + 0.07 * (j % 5))))
        size(wind, f, (min(1, x / 4.7) * (1 - ease((f - 320) / 12)), 1, 1))
    key(wind.data, "bevel_depth", 321, 0.008 + j * 0.0013)
    key(wind.data, "bevel_depth", 331, 0.0001)
for i in range(5):
    shower(V((i + 0.1, 0, 0.21)), 305 + 3 * i, 7, dust, 0.77)
    pulse(V((i + 0.1, 0, 0.72)), 305 + 3 * i, 74, 10)
ripple(V((5, 0, 0.025)), 320, 1.4, lilac, 17)
shower(V((5, 0, 0.4)), 321, 16, chip)
pulse(V((5, 0, 0.77)), 321, 139, 17)

# Pinning Arrow at long range. The cuff lifts as four chains go taut.
pin = V((8.2, -1.16, 1.47))
pbase = V((pin.x, pin.y, 0))
beacon(pin, 428, 480, 448)
charge(425)
shaft = missile(origins[429], pin, 429, 448, 1.05, 1.11, 3.55)
for k in range(429, 449):
    t = (k - 429) / 19
    size(shaft, k, (1.05 + 1.38 * t, 1.05 + 1.38 * t, 1.11))
    if k % 3 == 0:
        pulse(origins[429].lerp(pin, t), k, 69, 6)
pulse(pbase + Z, 449, 254, 19)
ripple(pbase + Z * 0.045, 448, 2.34, lilac, 15)
shower(pin, 448, 26, chip, 1.3)
for i in range(2):
    hoop = window(ring(pbase, 0.557, ice if i else lilac, 0.033, sides=8), 448, 475)
    for k, z in [
        (448, 0.08),
        (453, 0.87 + i * 0.13),
        (471, 0.87 + i * 0.13),
        (475, 0.08),
    ]:
        key(hoop, "location", k, pbase + Z * z)
for i in range(4):
    a = pi * (0.25 + 0.5 * i)
    d = polar(a, 1)
    stake = window(link("Stake", gem(purple), pbase + d * 2.12 + Z * 0.1), 448, 475)
    aim(stake, Z + 0.31 * d)
    flare = window(link("Gleam", chip, pbase + d * 2.12 + Z * 0.1), 448, 475)
    aim(flare, Z + 0.31 * d)
    for ob, w, h in [(stake, 0.16, 0.68), (flare, 0.067, 0.92)]:
        for k, t in [(448, 0), (451, 1), (471, 1), (475, 0)]:
            size(ob, k, V((w, w, h)) * t)
    for j in range(5):
        t = (j + 0.5) / 5
        linkmesh = window(
            ring(O, 1, ice if j % 2 == 0 else lilac, 0.19, sides=16), 449, 474
        )
        linkmesh.rotation_mode = "QUATERNION"
        linkmesh.rotation_quaternion = (
            Quaternion(Z, a) @ Quaternion(Y, 0.407) @ Quaternion(X, 0.47 + pi / 2 * j)
        )
        for f, h in [(449, 0), (451, 0.5), (454, 1), (471, 1), (474, 0)]:
            key(
                linkmesh,
                "location",
                f,
                pbase
                + d * (0.55 + 1.57 * t)
                + Z
                * (
                    0.10
                    + h * (0.84 - 0.72 * t)
                    + (0.25 * sin(t * pi) if f == 451 else 0)
                ),
            )
            size(linkmesh, f, V((0.222, 0.116, 0.15)) * h)


# Eclipse Rain. Mirror the gameplay footprint, cadence and 59 trajectories
# from src/render/vfx/eclipse.ts, using the actual spectral projectile.
charge(519)
missile(origins[522], V((3.27, -0.9, 7.22)), 522, 529, 1.4, 1.16, 3.0)
focus = V((6.83, -0.96, 0.022))
radius = 5.2
sigil = link("Eclipse field", None, focus)
for f, v in [(525, 0.01), (530, 0.91), (534, 1), (594, 1), (599, 0.01)]:
    size(sigil, f, v)
vertices = [polar(tau * i / 144, radius) for i in range(144)]
window(
    link(
        "Umbra", geometry("Umbra", vertices, [tuple(range(144))], black), parent=sigil
    ),
    526,
    598,
)
for dist, m, w in [
    (5.2, lilac, 0.041),
    (5.05, ice, 0.012),
    (4.65, purple, 0.022),
    (2.45, violet, 0.03),
    (1.32, lilac, 0.022),
    (1.16, ice, 0.012),
]:
    window(ring(Z * 0.024, dist, m, w, sigil, 144), 526, 598)
for i in range(16):
    a = tau * i / 16
    window(
        path(
            "Star",
            [
                polar(a - 0.19, 2.45, 0.052),
                polar(a, 4.57 if i % 2 == 0 else 3.3, 0.052),
                polar(a + 0.19, 2.45, 0.052),
            ],
            violet,
            0.028,
            parent=sigil,
        ),
        526,
        598,
    )
    window(
        path(
            "Inscription",
            [
                polar(a - 0.04, 4.86, 0.051),
                polar(a, 5, 0.051),
                polar(a + 0.04, 4.86, 0.051),
                polar(a, 4.71, 0.051),
            ],
            lilac,
            0.014,
            True,
            sigil,
        ),
        526,
        598,
    )
    for sign in (-1, 1):
        pts = []
        for j in range(18):
            t = j / 17
            p = polar(
                a + 0.086 * t * sign,
                4.94 - 0.64 * t * t,
                0.068 + (0.85 if i % 2 else 1.29) * t,
            )
            pts.append((*p, 1.09 - t))
        rib = window(path("Rising thorn", pts, purple, 0.09, parent=sigil), 537, 598)
        for f, h in [(537, 0.01), (544, 1), (593, 1), (598, 0.01)]:
            size(rib, f, (1, 1, h))
for sign in (-1, 1):
    pts = []
    for i in range(49):
        t = i / 48
        pts.append(
            ((t - 0.5) * 7.6, sign * 1.51 * sin(pi * t), 0.064, sin(pi * t) ** 0.4)
        )
    window(path("Sight", pts, lilac, 0.054, parent=sigil), 526, 598)
for i in range(6):
    when = 538 + 12 * i
    pulse(focus + Z, when, 500 if i == 0 else 254, 9)
    if when < 598:
        ripple(focus + Z * 0.056, when, 4.73, lilac, 11)
for i in range(3):
    pt = focus + polar(0.47 + tau * i / 3, 2.74, 1.24)
    beacon(pt, 526, 600, 538 + 12 * i)
    # Mark revealed wards with an outline above, including the far side.
    window(ring(pt + Z * 0.92, 0.38, lilac, 0.021), 531, 596)
    pulse(pt, 533, 81, 62)
for index in range(59):
    i = index - 1
    heavy = index == 0 or i in {4, 10, 15, 23, 30, 38, 43, 50, 57}
    land = (
        500 if index == 0 else 548 + 40.55 * i + 10 * sin(i * 2.39) + 16 * sin(i * 0.68)
    )
    flight = 410 if index == 0 else 268 + 46 * cos(1.76 * i + 0.77)
    hold = 820 if heavy else 445 + 90 * sin(i * 2.17)
    at = 526 + round(land * 0.024)
    birth = at - round(flight * 0.024)
    end = min(598, at + round(hold * 0.024))
    offset = 0 if index == 0 else 0.82 * radius * math.sqrt((i * 0.381966 + 0.24) % 1)
    pos = focus + polar(2.754 * i + 0.29 * sin(i * 5.13), offset, 0.025)
    slope = 0.42 + 0.16 * sin(i * 1.41)
    axis = polar(0.38 * cos(i * 0.77), slope, -1)
    height = 12 if index == 0 else 8.5 + 1.32 * cos(i * 1.43)
    length = 1.65 if index == 0 else (1.17 if heavy else 0.81) + 0.11 * sin(i * 1.61)
    bolt = window(link("Rain", source.data), birth, end)
    window(link("Fire", glow.data, parent=bolt), birth, end)
    aim(bolt, axis)
    bolt.rotation_quaternion = bolt.rotation_quaternion @ Quaternion(Z, 1.22)
    streak = window(
        path(
            "Comet",
            [(0, 0, 0.58, 1.2), (0, 0, -0.6, 0.94), (0, 0, -3.52, 0.01)],
            ice if heavy else lilac,
            0.025,
            parent=bolt,
        ),
        birth,
        at + 1,
    )
    size(streak, at - 1, 1)
    size(streak, at + 1, 0.01)
    for f in range(birth, end + 1):
        t = min(1, (f - birth) / (at - birth))
        altitude = height * (1 - t) * (1 + 0.58 * t)
        burn = ease((end - f) / min(6, max(1, end - at)))
        key(
            bolt,
            "location",
            f,
            pos - axis * altitude - axis.normalized() * 1.255 * length * burn,
        )
        size(bolt, f, V((1.67 * length, 1.67 * length, length)) * burn)
    if heavy:
        pulse(pos + Z * 0.42, at, 137, 6)
        shower(pos, at, 11, chip, 1.36)
        ripple(pos + Z * 0.13, at, 1.27, ice, min(9, 600 - at))
    elif at < 588:
        shower(pos, at, 4, dust, 0.72)
    else:
        ripple(pos + Z * 0.13, at, 0.72, lilac, min(7, 600 - at))

# Hit, loss of grip, knees and chest settling onto the floor.
shower(V((0.04, -0.21, 1.49)), 607, 17, goldchip, 0.65)
pulse(V((0.22, -0.58, 1.61)), 607, 104, 8, (1, 0.23, 0.1))
shower(V((0.03, -0.22, 1.43)), 635, 12, dust, 0.9)
shower(V((1.11, -1.14, 0.11)), 652, 6, goldchip, 0.42)
for f, p in [(651, (0, -0.96, 0.04)), (668, (-0.15, -2.22, 0.07))]:
    shower(V(p), f, 11, dust, 0.72)


def output():
    if "--save" in sys.argv:
        scene.frame_set(260)
        bpy.ops.wm.save_as_mainfile(
            filepath=str(base / "Ashvyn-sortileges.blend"), compress=True
        )
        return
    if "--test" in sys.argv:
        r.resolution_percentage = 55
        scene.cycles.samples = 4
        for n in sys.argv[sys.argv.index("--test") + 1 :]:
            scene.frame_set(int(n))
            r.filepath = str(folder / f"check_{n}.png")
            bpy.ops.render.render(write_still=True)
    else:
        if "--frames" in sys.argv:
            a, b = map(int, sys.argv[sys.argv.index("--frames") + 1 :][:2])
            scene.frame_start, scene.frame_end = a, b
        bpy.ops.render.render(animation=True)


if __name__ == "__main__":
    output()
