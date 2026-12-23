"""Build editable local-time shots with Blender 4.2, or render their linear plates.

From the repo root, set SABRAN_FILM to the working folder, then run
blender -b --factory-startup -t 4 --python-exit-code 1 -P scripts/sabran_cinema.py -- build
Use proof, rough or final in place of build to render saved scenes.
Append shot numbers to limit any command. Use sabran_edit.py for finishing.
Pass --resume only with unchanged scenes. Use --first and --last for local frames.
"""

import sys
import time
import random
import base64
import json
from pathlib import Path
from math import sin, cos, pi, tau, radians
import bpy
import numpy as np
from mathutils import Vector as V, Euler, Matrix

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sabran_cuts import ROOT, OUT, CUTS, FPS

BLUE = (0.025, 0.36, 1)
ICE = (0.23, 0.68, 1)
U = random.uniform


def sat(v):
    return min(1.0, max(0.0, v))


def key(o, prop, f, val):
    setattr(o, prop, val)
    o.keyframe_insert(data_path=prop, frame=f)


def track(o, prop, points):
    for f, val in points:
        key(o, prop, f, val)


def scale(o, points):
    for f, v in points:
        key(o, "scale", f, (v,) * 3)


def obj(name, data=None, pos=(0, 0, 0), parent=None):
    item = bpy.data.objects.new(name, data)
    sc.collection.objects.link(item)
    item.parent = parent
    item.location = pos
    return item


def mesh(name, verts, faces, mat=None, **kw):
    d = bpy.data.meshes.new(name)
    d.from_pydata(verts, [], faces)
    if mat:
        d.materials.append(mat)
    return obj(name, d, **kw)


def node(m, kind, **args):
    n = m.node_tree.nodes.new("ShaderNode" + kind)
    for k, v in args.items():
        n.inputs[k].default_value = v
    return n


def shader(m):
    return m.node_tree.nodes["Principled BSDF"]


def material(name, color, rough=0.48, metal=0, glow=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = shader(m).inputs
    b["Base Color"].default_value = (*color, 1)
    b["Roughness"].default_value = rough
    b["Metallic"].default_value = metal
    b["Emission Color"].default_value = (*color, 1)
    b["Emission Strength"].default_value = glow
    m.cycles.emission_sampling = "NONE"
    return m


def noise(m, freq, detail=3):
    nn = node(m, "TexNoise", Scale=freq, Detail=detail, Roughness=0.68)
    geo = node(m, "TexCoord")
    m.node_tree.links.new(geo.outputs["Object"], nn.inputs[0])
    return nn.outputs[0]


def weather(m, freq, height, strength=0.55, rough=None):
    link = m.node_tree.links.new
    n = noise(m, freq)
    b = node(m, "Bump", Strength=strength, Distance=height)
    link(n, b.inputs["Height"])
    link(b.outputs[0], shader(m).inputs["Normal"])
    if rough:
        r = node(
            m,
            "MapRange",
            **{"From Min": 0.29, "From Max": 0.71, "To Min": rough[0], "To Max": rough[1]},
        )
        link(n, r.inputs[0])
        link(r.outputs[0], shader(m).inputs["Roughness"])
    return m


def point(name, pos, color, power, size, parent=None):
    d = bpy.data.lights.new(name, "POINT")
    d.color, d.shadow_soft_size = color, size
    if isinstance(power, list):
        track(d, "energy", power)
    else:
        d.energy = power
    return obj(name, d, pos, parent)


def area(pos, target, color, power, size):
    lamp = point("Softbox", pos, color, power, size)
    lamp.data.type = "AREA"
    lamp.data.shape = "DISK"
    lamp.data.size = size
    lamp.rotation_euler = (V(target) - V(pos)).to_track_quat("-Z", "Y").to_euler()
    return lamp


def camera(f, eye, aim, lens, stop=1.3, roll=0, focus=0):
    delta = V(aim) - V(eye)
    rot = delta.to_track_quat("-Z", "Y")
    rot = (rot @ Euler((0, 0, radians(roll))).to_quaternion()).to_euler()
    key(cam, "location", f, eye)
    key(cam, "rotation_euler", f, rot)
    key(cam.data, "lens", f, lens)
    key(cam.data.dof, "aperture_fstop", f, stop)
    key(cam.data.dof, "focus_distance", f, delta.length + focus)


def setup():
    global sc, cam, stone, mud, wood, silver, flame
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    bpy.context.preferences.filepaths.save_version = 0
    sc.frame_start, sc.frame_end = 0, end
    r = sc.render
    r.engine = "CYCLES"
    r.fps = FPS
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1280, 552, 100
    r.threads_mode, r.threads = "FIXED", 4
    r.use_persistent_data = True
    c = sc.cycles
    c.device = "CPU"
    c.samples = 5
    c.use_denoising = True
    c.use_adaptive_sampling = False
    c.max_bounces = c.glossy_bounces = 1
    c.diffuse_bounces = c.transmission_bounces = 0
    c.sample_clamp_indirect = 4
    c.use_light_tree = True
    sc.world = bpy.data.worlds.new("Winter")
    w = sc.world
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.085, 0.137, 0.2, 1)
    w.cycles.sampling_method = "NONE"
    w.mist_settings.start = 0
    w.mist_settings.depth = 62
    w.mist_settings.falloff = "LINEAR"
    sc.view_layers[0].use_pass_mist = True
    sc.use_nodes = True
    nt = sc.node_tree
    passes = nt.nodes.get("Render Layers")
    alpha = nt.nodes.new("CompositorNodeSetAlpha")
    alpha.mode = "REPLACE_ALPHA"
    nt.links.new(passes.outputs["Image"], alpha.inputs[0])
    nt.links.new(passes.outputs["Mist"], alpha.inputs[1])
    nt.links.new(alpha.outputs[0], nt.nodes["Composite"].inputs[0])
    r.image_settings.file_format = "OPEN_EXR"
    r.image_settings.color_mode = "RGBA"
    r.image_settings.color_depth = "16"
    r.image_settings.exr_codec = "ZIP"
    cam = sc.camera = obj("Crane", bpy.data.cameras.new("Scope"))
    cam.data.dof.use_dof = True
    cam.data.dof.aperture_blades = 7
    cam.data.dof.aperture_ratio = 1.55
    cam.data.clip_start = 0.025
    stone = weather(material("Lichen", (0.073, 0.075, 0.07)), 5, 0.17, 0.85, (0.19, 0.67))
    wood = material("Scorched wood", (0.023, 0.017, 0.013), 0.55)
    mud = weather(material("Silt", (0.032, 0.023, 0.016)), 12, 0.07, 0.87, (0.16, 0.54))
    silver = material("Pewter", (0.17, 0.133, 0.085), 0.31, 0.76)
    flame = material("Votive", (1, 0.33, 0.079), glow=8)


def actor(clip, times, path=lambda f: (0, 0, 0), yaw=0, strength=1):
    bpy.ops.import_scene.gltf(filepath=str(ROOT / "public/models/champions/sabran.glb"))
    rig = next(o for o in sc.objects if o.type == "ARMATURE")
    a = rig.animation_data
    src = a.nla_tracks[clip].strips[0].action
    a.action = None
    for t in a.nla_tracks:
        t.mute = True
    for b in rig.pose.bones:
        b.matrix_basis = Matrix.Identity(4)
    action = bpy.data.actions.new(clip + " in camera")
    # Read the sparse channels at the actual subframes, including the wrist solves.
    for curve in src.fcurves:
        dst = action.fcurves.new(curve.data_path, index=curve.array_index)
        pts = dst.keyframe_points
        pts.add(len(times))
        pts.foreach_set("co", [v for i, t in enumerate(times) for v in (i, curve.evaluate(t))])
        dst.update()
    a.action = action
    rig.scale = (4.65,) * 3
    rig.rotation_euler.z = radians(yaw)
    for i in range(len(times)):
        key(rig, "location", i, path(i))
    for o in list(sc.objects):
        if o.name.startswith("Icosphere"):
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        if o.parent != rig:
            continue
        m = o.data.materials[0]
        b = shader(m).inputs
        if o.name in ("ColdEye", "GraveGlass"):
            eye = o.name == "ColdEye"
            b["Emission Color"].default_value = (*ICE, 1) if eye else (*BLUE, 1)
            s = b["Emission Strength"]
            s.default_value = (14 if eye else 5) * strength
            if eye and shot in (1, 2, 3):
                b["Base Color"].default_value = (0.001, 0.003, 0.008, 1)
                b["Specular IOR Level"].default_value = 0.035
                s.default_value = 0
            if eye and shot == 3:
                track(s, "default_value", [(0, 0), (7, 0), (12, 26), (18, 11), (end, 14)])
            if not eye:
                n = noise(m, 45)
                k = node(m, "Math")
                k.operation = "POWER"
                k.inputs[1].default_value = 4
                m.node_tree.links.new(n, k.inputs[0])
                gain = node(m, "Math")
                gain.operation = "MULTIPLY"
                gain.inputs[1].default_value = 67 * strength
                m.node_tree.links.new(k.outputs[0], gain.inputs[0])
                m.node_tree.links.new(gain.outputs[0], s)
            m.cycles.emission_sampling = "NONE"
        else:
            weather(m, 135, 0.0016, 0.5, (0.25, 0.62))
    cage = bpy.data.objects["GraveGlass"]
    light = point("The lamp", (0, 0, 0), BLUE, 112 * strength, 0.55)
    light.data.use_shadow = False
    light.constraints.new("COPY_LOCATION").target = cage
    if shot in (3, 14):
        eye = bpy.data.objects["ColdEye"]
        p = point("Under the hood", (0, -0.038, 0), BLUE, 1.65, 0.085)
        con = p.constraints.new("COPY_LOCATION")
        con.target, con.use_offset = eye, True
        if shot == 3:
            track(p.data, "energy", [(0, 0), (8, 0), (13, 2.4), (end, 1.2)])
    return rig


class Village:
    """Read the same quantized animation as the game, including variant flags."""

    def __init__(self):
        raw = (OUT.parent / "siltwight-out/siltwight.glb").read_bytes()
        length = int.from_bytes(raw[12:16], "little")
        model = json.loads(raw[20 : 20 + length])
        anim = json.loads(model["nodes"][0]["extras"]["siltwight"])
        self.clips = anim["clips"]
        self.poses = (
            np.frombuffer(base64.b64decode(anim["matrices"]), "<i2").reshape(
                anim["frames"], -1, 3, 4
            )
            / anim["step"]
        )

        def view(i):
            v = model["bufferViews"][i]
            off = 28 + length + v.get("byteOffset", 0)
            return raw[off : off + v["byteLength"]]

        def read(i):
            a = model["accessors"][i]
            return np.frombuffer(
                view(a["bufferView"]), {5126: "<f", 5123: "<H", 5125: "<I"}[a["componentType"]]
            ).reshape(a["count"], -1)

        p = model["meshes"][0]["primitives"][0]
        self.ind = read(p["indices"]).reshape(-1, 3)
        attr = p["attributes"]
        self.xyz = read(attr["POSITION"])
        self.uv = read(attr["TEXCOORD_0"])
        self.part, self.glow, self.big = read(attr["_WIGHT"]).astype(int).T
        tex = OUT / "bones.jpg"
        tex.write_bytes(view(model["images"][0]["bufferView"]))
        image = bpy.data.images.load(str(tex))
        m = weather(material("Drowned", (0.1,) * 3), 39, 0.013, 0.78, (0.2, 0.65))
        img = node(m, "TexImage")
        img.image = image
        m.node_tree.links.new(img.outputs[0], shader(m).inputs[0])
        self.mats = [m, material("Shard", BLUE, glow=3.7), material("Sockets", ICE, glow=14)]
        for j, m in enumerate(self.mats[1:]):
            tex = node(m, "TexImage")
            tex.image = image
            lamp = shader(m).inputs
            lamp["Base Color"].default_value = (0, 0, 0, 1)
            lamp["Specular IOR Level"].default_value = 0
            dye = node(m, "VectorMath")
            dye.operation = "MULTIPLY"
            dye.inputs[1].default_value = (0.064, 0.51, 1) if j else BLUE
            m.node_tree.links.new(tex.outputs[0], dye.inputs[0])
            m.node_tree.links.new(dye.outputs[0], lamp["Emission Color"])
        bone = self.mats[0]
        mix = node(bone, "MixRGB")
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1
        ramp = node(bone, "ValToRGB")
        ramp.color_ramp.elements[0].position = 0.355
        ramp.color_ramp.elements[0].color = (0.035, 0.024, 0.016, 1)
        ramp.color_ramp.elements[1].position = 0.62
        ramp.color_ramp.elements[1].color = (0.53, 0.46, 0.39, 1)
        link = bone.node_tree.links.new
        link(noise(bone, 17, 5), ramp.inputs[0])
        link(img.outputs[0], mix.inputs[1])
        link(ramp.outputs[0], mix.inputs[2])
        link(mix.outputs[0], shader(bone).inputs[0])
        if shot in (12, 13):
            shader(self.mats[2]).inputs["Emission Strength"].default_value = 116
            shader(self.mats[1]).inputs["Emission Strength"].default_value = 2.8
        if shot == 5:
            for j, m in enumerate(self.mats[1:]):
                track(
                    shader(m).inputs["Emission Strength"],
                    "default_value",
                    [(0, 0), (25, 0), (32, 7 + 14 * j), (44, 3 + 9 * j)],
                )
        self.cache = {}

    def coords(self, clip, f):
        start, n = self.clips[clip]
        f = f % n if clip in ("walk", "idle") else min(max(f, 0), n - 1)
        i = int(f)
        a, b = self.poses[start + i], self.poses[start + (i + 1) % n]
        mat = (a + (b - a) * (f - i))[self.part]
        p = (mat[:, :, :3] @ self.xyz[:, :, None])[:, :, 0] + mat[:, :, 3]
        return (p[:, [0, 2, 1]] * [1, -1, 1]).astype("f")

    def body(self, clip, frames, at, yaw=0, size=1, big=False, speed=0):
        name = "Mourner" if big else "Siltwight"
        k = clip, tuple(frames), big
        if k not in self.cache:
            faces = self.ind[(self.big[self.ind[:, 0]] == 0) | big]
            o = mesh(name, self.coords(clip, frames[0]).tolist(), faces.tolist())
            d = o.data
            for m in self.mats:
                d.materials.append(m)
            uv = self.uv[faces.ravel()] * [1, -1] + [0, 1]
            d.uv_layers.new().data.foreach_set("uv", np.float32(uv).ravel())
            indices = np.int32(self.glow[faces[:, 0]])
            if shot in (12, 13):
                slab = self.mats[0].copy()
                slab.name = "Carved basalt"
                shader(slab).inputs["Specular IOR Level"].default_value = 0.07
                indices[self.part[faces[:, 0]] == 18] = len(d.materials)
                d.materials.append(slab)
            if shot == 5:
                # The hand stays on the same baked trajectory, in wet, light-absorbing silt.
                wet = weather(
                    material("Dredged silt", (0.031, 0.021, 0.014)), 87, 0.007, 0.96, (0.13, 0.59)
                )
                shader(wet).inputs["Specular IOR Level"].default_value = 0.42
                indices[self.part[faces[:, 0]] == 13] = len(d.materials)
                d.materials.append(wet)
            d.polygons.foreach_set("material_index", indices)
            d.polygons.foreach_set("use_smooth", np.ones(len(faces), dtype=bool))
            o.shape_key_add(name="First")
            keys = d.shape_keys
            keys.use_relative = False
            for i, f in enumerate(frames[1:]):
                block = o.shape_key_add(name="%s %.2f" % (clip, f), from_mix=False)
                block.data.foreach_set("co", self.coords(clip, f).ravel())
            for block in keys.key_blocks:
                block.interpolation = "KEY_LINEAR"
            track(keys, "eval_time", [(0, 0), (end, end * 10)])
            self.cache[k] = d
        else:
            o = obj(name, self.cache[k])
        o.rotation_euler.z = radians(yaw)
        o.scale = tuple(size * x for x in ((1.74, 1.74, 1.62) if big else (1.08,) * 3))
        o.location = at
        if clip == "climb":
            # The baked first pose has fingers above the plane. Start under it.
            first = next((f for f, v in enumerate(frames) if v >= 0), 0)
            delay = 5 if shot == 5 else 2
            track(
                o,
                "location",
                [
                    (first, V(at) - V((0, 0, 0.39 * size * (1.5 if big else 1)))),
                    (first + delay, at),
                ],
            )
        if speed:
            shift = V((sin(radians(yaw)), -cos(radians(yaw)), 0)) * speed
            track(o, "location", [(0, at), (end, V(at) + shift * end)])
        return o


class Batch:
    """Combine static scenery by surface to keep the Cycles sync small."""

    def __init__(self):
        self.v, self.f = [], []

    def done(self, name, mat, smooth=False):
        o = mesh(name, self.v, self.f, mat)
        if smooth:
            o.data.polygons.foreach_set("use_smooth", np.ones(len(self.f), bool))
        return o

    def tube(self, path, count=6, jitter=0):
        offset = len(self.v)
        for i, (p, r) in enumerate(path):
            z = (V(path[min(i + 1, len(path) - 1)][0]) - V(path[max(i - 1, 0)][0])).normalized()
            if not i:
                x = z.orthogonal().normalized()
            y = z.cross(x).normalized()
            x = y.cross(z)
            for k in range(count):
                a = tau * k / count
                m = len(self.v)
                self.v.append(V(p) + (x * cos(a) + y * sin(a)) * r * (1 + U(-jitter, jitter)))
                if i:
                    n = offset + i * count + (k + 1) % count
                    self.f.append((m - count, n - count, n, m))
        self.f.append(tuple(range(len(self.v) - count, len(self.v))))

    def block(self, p, dims, rot=(0, 0, 0), chip=0):
        a, b, c = dims
        r = Euler(rot).to_matrix()
        off = len(self.v)
        for z in (-c, c):
            for x, y in [(-a, -b), (a, -b), (a, b), (-a, b)]:
                self.v.append(
                    V(p) + r @ V((x + U(-chip, chip), y + U(-chip, chip), z + U(-chip, chip)))
                )
        for f in [
            (3, 2, 1, 0),
            (4, 5, 6, 7),
            (0, 1, 5, 4),
            (1, 2, 6, 5),
            (2, 3, 7, 6),
            (3, 0, 4, 7),
        ]:
            self.f.append(tuple(off + i for i in f))


def landscape():
    # A drowned nave, a broken belfry and roofs only just above the tide.
    trees, graves, bank, reeds, town, windows = (Batch() for _ in range(6))

    def branch(a, v, r, depth):
        p = V(a)
        seq = [(p, r)]
        for i in range(4):
            q = p + v * 0.25 + V((U(-1, 1), U(-1, 1), U(-0.6, 0.6))) * v.length * 0.073
            if depth and i > 0:
                t = U(0, tau)
                d = V((sin(t), cos(t), U(-0.18, 1.22))) + v.normalized() * 0.58
                branch(q, d.normalized() * v.length * U(0.33, 0.63), r * U(0.21, 0.39), depth - 1)
            p = q
            seq.append((p, r * (0.79 - 0.19 * i)))
        trees.tube(seq, 7 if depth > 1 else 4, 0.24)

    for i in range(104):
        a = i * 2.4
        radius = U(13, 40) if i > 13 else U(8, 15)
        x, y = sin(a) * radius, cos(a) * radius
        if abs(x) < 5 and (y < 0 or y < 11) or y < 0 and abs(x) < 12 or x < -7 and abs(y) < 5:
            continue
        h = U(6, 18)
        branch(
            (x, y, -0.55), V((U(-3.2, 3.2), U(-2, 2), h)), h * U(0.019, 0.046), 3 if i < 32 else 2
        )
        for s in range(5):
            t = s * 1.25
            trees.tube(
                [
                    ((x, y, 1.6), 0.21),
                    ((x + cos(t) * 0.43, y + sin(t) * 0.43, 0.34), 0.28),
                    ((x + cos(t) * 1.6, y + sin(t) * 1.6, -0.15), 0.053),
                ],
                6,
                0.2,
            )
    trees.done("Alder", wood)
    for i in range(24):
        x, y = U(-30, 30), U(18, 34)
        h = U(0.4, 4)
        w = U(1.7, 3)
        town.block((x, y, h * 0.42), (w, 2.4, h * 0.58))
        for s in (-1, 1):
            town.block((x + s * w * 0.56, y, h + 0.5 * w), (w * 0.8, 2.55, 0.14), (0, s * 0.78, 0))
        town.block((x + 0.86 * w, y + 0.3, h + 1), (0.26, 0.26, 1.1))
    for x, y in [(8, 19), (-17, 15)]:
        town.block((x, y, 3.2), (1.6, 1.6, 3.3), chip=0.22)
        for i in [-1, 1]:
            for j in [-1, 1]:
                town.block((x + 1.23 * i, y + 1.23 * j, 7.92), (0.34, 0.34, 1.66), chip=0.12)
        town.block((x, y, 9.43), (1.78, 1.78, 0.26))
        town.tube([((x, y, 9.6), 2.6), ((x + 0.32, y, 13.2), 0.61), ((x + 0.81, y, 16.3), 0.03)], 4)
        if x > 0 or shot in (1, 5):
            windows.tube([((x, y, 6.6), 0.55), ((x, y, 8.35), 0.23)], 6)
    town.done("Above the flood", stone)
    windows.done("Belfry lamps", flame)
    for i in range(110):
        x, y = U(-21, 21), U(-8, 21)
        if i < 5:
            x, y = [(4.8, 2.7), (-4.6, 3), (5.9, -1.7), (-6.3, -1), (2.6, 8)][i]
        elif abs(x) < 5 and y < 6 or y < 0 and abs(x) < 8 or x < -7 and abs(y) < 4:
            continue
        if shot in (8, 12, 13) and abs(x) < 10 and y < 7:
            continue
        if shot == 1 and i == 2:
            y -= 4.8
        if shot == 1 and x < -3 and -4 < y < 3:
            continue
        h = U(0.75, 2.85) if i else 3.35
        rot = (U(-0.25, 0.25), U(-0.48, 0.48), U(-1, 1))
        base = V((x, y, 0))

        def slab(p, d):
            graves.block(base + Euler(rot).to_matrix() @ V(p) * h, V(d) * h, rot, 0.012 * h)

        if i % 3 == 0:
            slab((0, 0, 0.46), (0.069, 0.075, 0.53))
            slab((0, 0, 0.72), (0.292, 0.077, 0.068))
            slab((0, 0, 0.15), (0.161, 0.12, 0.19))
            slab((0, 0, 0.32), (0.18, 0.13, 0.025))
        else:
            slab((0, 0, 0.395), (0.21, 0.075, 0.51))
            slab((0, 0, 0.91), (0.23, 0.097, 0.045))
            slab((0, 0, 0.96), (0.153, 0.074, 0.047))
            slab((0, -0.08, 0.61), (0.019, 0.018, 0.157))
            slab((0, -0.08, 0.67), (0.084, 0.018, 0.018))
        for j in range(3):
            r = U(0.45, 1.25)
            bank.tube(
                [
                    ((x, y, -0.27), 1.25 * r),
                    ((x + U(-0.5, 0.5), y, 0.055), r),
                    ((x + 0.12, y, 0.23), r * 0.49),
                ],
                8,
                0.45,
            )
        for j in range(39):
            t = U(0, tau)
            xx, yy = x + U(0.45, 1.5) * sin(t), y + U(0.45, 1.5) * cos(t)
            z = U(0.18, 0.8)
            idx = len(reeds.v)
            reeds.v.extend(
                [
                    (xx - 0.024, yy, 0.02),
                    (xx + 0.024, yy + 0.018, 0.025),
                    (xx + U(-0.3, 0.3), yy + U(-0.24, 0.24), z),
                ]
            )
            reeds.f.append((idx, idx + 1, idx + 2))
    o = graves.done("Graves", stone)
    bev = o.modifiers.new("Weathered arrises", "BEVEL")
    bev.width, bev.segments = 0.034, 2
    for i in range(710):
        x, y = U(-8, 8), U(-8, 7)
        r = U(0.025, 0.19)
        for j in range(5):
            a, b = x + U(-0.42, 0.42), y + U(-0.36, 0.36)
            s = U(0.2, 1) * r
            bank.tube(
                [
                    ((a, b, -0.042), s),
                    ((a, b, 0.14 * s), s * 0.89),
                    ((a, b, s * U(0.23, 0.58)), s * 0.43),
                ],
                5,
                0.56,
            )
    bank.done("Shingle", mud)
    reeds.done("Reeds", wood)
    m = weather(
        material("Black water", (0.008, 0.015, 0.021), 0.16, 0.33),
        2.48,
        0.028,
        0.48,
        (0.085, 0.325),
    )
    mesh(
        "Flood",
        [(-75, -75, 0.014), (75, -75, 0.014), (75, 75, 0.014), (-75, 75, 0.014)],
        [(0, 1, 2, 3)],
        m,
    )
    area((-4, 5.6, 8), (0, 0, 2), (0.42, 0.71, 1), 1450 if shot == 5 else 2950, 5)
    area((5, -3, 6), (0, 0, 2), (0.93, 0.88, 0.79), 350 if shot in (3, 5) else 850, 4)
    area((2, 6, 3), (0, 0, 1), (0.27, 0.53, 1), 300 if shot == 5 else 970, 3)
    if shot in (4, 6, 8, 10, 11, 12, 13):
        for light in bpy.data.lights:
            if light.type == "AREA":
                light.specular_factor = 0.08
        shader(m).inputs["Metallic"].default_value = 0.005
        shader(m).inputs["Specular IOR Level"].default_value = 0.026
        for item in sc.objects:
            if item.type == "LIGHT" and item.data.type == "AREA" and item.data.energy > 900:
                item.visible_glossy = False


def splinters(at, first, n=52, span=1.5, rise=1, duration=20, sparks=0, radius=0):
    """Gravity, with different launch times, angular velocities and silhouettes."""
    materials = (
        mud,
        material("Spindrift", (0.14, 0.47, 1), glow=3.1),
        material("Moon drops", (0.43, 0.64, 0.78), glow=0.85),
    )
    proto = []
    for m in materials:
        stonelet = Batch()
        stonelet.tube([((0, 0, -0.8), 0.4), ((0, 0, 0), 1), ((0.1, 0, 0.8), 0.48)], 5, 0.47)
        proto.append(stonelet.done("Clot", m))
    for j in range(n):
        k = 1 if U(0, 1) < sparks else (2 if j % 3 == 0 else 0)
        o = obj("Spray", proto[k].data, at)
        a = U(0, tau)
        axis = V((sin(a), cos(a), 0))
        start = V(at) + axis * (U(0.95, 1.05) * radius + span * U(0.015, 0.23))
        distance = U(0.12, 1.04) * span
        h = U(0.24, 1.36) * rise * (1.15 if k else 0.86)
        t = round(first + U(-0.04, 0.22) * duration)
        length = max(6, round(duration * U(0.67, 1.38)))
        s = U(0.009, 0.051) * span * (0.32 if k else 1)
        for f in range(length + 1):
            v = f / length
            key(
                o, "location", t + f, start + axis * (v * distance) + V((0, 0, 4 * h * v * (1 - v)))
            )
        track(o, "rotation_euler", [(t, (a, a, 0)), (t + length, (a + U(-6, 6), U(-6, 6), 4))])
        for f, r in [(t - 1, 0), (t, s), (t + length - 2, s), (t + length, 0)]:
            key(o, "scale", f, (r, r * 0.83, r * (2 if k else 1.4)))
    for p in proto:
        bpy.data.objects.remove(p, do_unlink=True)


def ripples(at, first, span=1, duration=18):
    m = material("Meniscus", (0.044, 0.094, 0.145), 0.12, 0.52, 0.33)
    for i in range(4):
        b = Batch()
        for j in range(160):
            a = tau * j / 160
            for r, z in [(0.972, -0.004), (0.997, 0.018), (1.021, -0.004)]:
                b.v.append((r * cos(a), r * sin(a), z * (1 + 0.14 * sin(16 * a))))
            for k in (0, 1):
                p = j * 3 + k
                b.f.append((p, p + 1, (p + 4) % 480, (p + 3) % 480))
        o = b.done("Ripple", m, True)
        o.location = (*at[:2], 0.013)
        for f in range(-1, duration + 1):
            t = sat(f / duration)
            d = t**0.74 * span
            key(o, "scale", first + i * 3 + f, (d, d, span * (1 - t) ** 0.7))


class Effects:
    def __init__(self):
        self.items = {}
        for file in ("sabran", "sabran_shots"):
            bpy.ops.import_scene.gltf(
                filepath=str(ROOT / "public/models/effects" / (file + ".glb"))
            )
            for o in bpy.context.selected_objects:
                self.items[o.name.removeprefix("Sabran_")] = o.data
                bpy.data.objects.remove(o, do_unlink=True)
        for name, d in self.items.items():
            d.materials.clear()
            if "Glow" in name or "Light" in name or name.startswith("Glass"):
                m = material(name, (0, 0, 0))
                link = m.node_tree.links.new
                b = shader(m).inputs
                if "Glass" in name:
                    b["Emission Color"].default_value = (
                        *((0.44, 0.9, 1) if "Core" in name else BLUE),
                        1,
                    )
                    b["Emission Strength"].default_value = 15
                else:
                    col = node(m, "VertexColor")
                    col.layer_name = "Color"
                    tint = node(m, "VectorMath")
                    tint.operation = "MULTIPLY"
                    tint.inputs[1].default_value = (0.31, 0.63, 1)
                    link(col.outputs[0], tint.inputs[0])
                    link(tint.outputs[0], b["Emission Color"])
                    b["Emission Strength"].default_value = 5 if "Light" not in name else 2
                    if any(
                        s in name
                        for s in [
                            "Crack",
                            "Light",
                            "Ring_Glow",
                            "Maw_Glow",
                            "Mark_Glow",
                            "Bolt",
                            "Star_Glow",
                        ]
                    ):
                        # Preserve the vertex-painted falloff of the luminous curtains.
                        tr = node(m, "BsdfTransparent")
                        mix = node(m, "MixShader")
                        power = node(m, "Math")
                        power.operation = "MULTIPLY"
                        power.inputs[1].default_value = 12 if "Bolt" in name else 4
                        link(col.outputs[0], power.inputs[0])
                        link(power.outputs[0], mix.inputs[0])
                        link(tr.outputs[0], mix.inputs[1])
                        link(shader(m).outputs[0], mix.inputs[2])
                        link(mix.outputs[0], m.node_tree.nodes["Material Output"].inputs[0])
            elif "Char" in name:
                m = material(name, (0.0006, 0.0006, 0.0008), 0.98)
                shader(m).inputs["Specular IOR Level"].default_value = 0
            else:
                m = silver if "Tags" in name else mud
            d.materials.append(m)

    def put(self, name, pos=(0, 0, 0), parent=None):
        return obj(name, self.items[name], pos, parent)

    def field(self, name, at, start, size, duration=5, close=None):
        root = obj(name, pos=at)
        for label in ("Earth", "Char", "Glow"):
            self.put(name + "_" + label, parent=root)
        pts = [(start - 1, 0), (start, size * 0.13), (start + duration, size)]
        if close:
            pts += [(close - 4, size), (close, 0)]
        scale(root, pts)
        return root


def bell(at, size=1, impact=None):
    """The tolling bell, suspended from a halo of rusted iron."""
    body, ribs, crown = Batch(), Batch(), Batch()
    profile = [
        (-0.79, 0.815),
        (-0.74, 0.85),
        (-0.65, 0.85),
        (-0.6, 0.772),
        (-0.46, 0.65),
        (-0.3, 0.57),
        (0.14, 0.49),
        (0.41, 0.44),
        (0.49, 0.46),
        (0.57, 0.4),
        (0.66, 0.27),
        (0.675, 0.01),
    ]
    body.tube([((0, 0, z), r) for z, r in profile], 48)
    body.tube(
        [
            ((0, 0, -1.15), 0.052),
            ((0, 0, -1.08), 0.17),
            ((0, 0, -0.94), 0.17),
            ((0, 0, -0.86), 0.066),
            ((0, 0, -0.22), 0.05),
        ],
        12,
    )

    def hoop(center, r, w, tilt=0, vertical=False):
        pts = []
        for j in range(49):
            a = tau * j / 48
            pts.append(
                (
                    V(center)
                    + Euler((pi / 2 if vertical else 0, tilt, 0)).to_matrix()
                    @ V((r * cos(a), r * sin(a), 0)),
                    w,
                )
            )
        ribs.tube(pts, 6)

    for z, r in [
        (-0.71, 0.848),
        (-0.66, 0.853),
        (-0.31, 0.586),
        (-0.27, 0.573),
        (0.43, 0.465),
        (0.35, 0.46),
    ]:
        hoop((0, 0, z), r, 0.022)
    for k in range(12):
        a = k * tau / 12
        ribs.tube(
            [
                ((r * cos(a), r * sin(a), z), 0.015)
                for r, z in [(0.586, -0.31), (0.514, 0.11), (0.462, 0.35)]
            ],
            5,
        )
    for k in range(3):
        hoop((0, 0, 0.762 + 0.229 * k), 0.16, 0.045, 0, True)
    hoop((0, 0, 0.19), 1.42, 0.046, 0.2, True)
    hoop((0, 0, 0.19), 1.31, 0.018, 0.2, True)
    for j in range(16):
        a = j * tau / 16
        pt = V((1.41 * sin(a), 0, 1.41 * cos(a) + 0.19))
        crown.block(pt, (0.037, 0.045, 0.24 if j % 4 == 0 else 0.084), (0, a, 0))
    for j in (-1, 1):
        for k in range(9):
            pt = (j * 1.29, 0.0, -0.34 - k * 0.124)
            if k % 2:
                ribs.tube(
                    [
                        (V(pt) + V((0, 0.067 * cos(a * 0.262), 0.093 * sin(a * 0.262))), 0.016)
                        for a in range(25)
                    ],
                    5,
                )
            else:
                hoop(pt, 0.082, 0.021, 0, True)
        crown.block((j * 1.29, 0, -1.62), (0.111, 0.036, 0.208), (0, 0.1 * j, 0))
    root = obj("Toll", pos=at)
    root.scale = (size,) * 3
    brass = weather(
        material("Verdigris", (0.22, 0.136, 0.049), 0.31, 0.71), 6, 0.038, 0.72, (0.15, 0.62)
    )
    shell = body.done("Bell", brass, True)
    shell.parent = root
    ribs.done("Filigree", silver).parent = root
    crown.done("Vanescents", brass).parent = root
    if impact:
        track(
            shell,
            "rotation_euler",
            [(0, (0, 0, 0)), (impact, (0, 0, 0)), (12, (0, 0.38, 0.2)), (end, (0, 0.09, 0.04))],
        )
    else:
        track(root, "location", [(0, at), (end, V(at) + V((0, 0, 0.31 * sin(at[0]))))])
    return root


def bolt(fx, first, last, start, target):
    root = obj("Grave-glass in flight")
    for name in ("GlassCore", "GlassRays"):
        o = fx.put(name, parent=root)
        o.scale = (0.57, 1.18, 0.57)
        track(o.data.shape_keys.key_blocks[1], "value", [(first, 0), (first + 3, 1)])
    trail = fx.put("Bolt_Glow", parent=root)
    track(trail, "scale", [(first, (0.01,) * 3), (first + 4, (0.92, 1.11, 0.92))])
    track(root, "location", [(first, start), (last, target)])
    track(root, "rotation_euler", [(first, (0, 0, 0)), (last, (0, 5, 0))])
    scale(root, [(first - 1, 0), (first, 0.24), (first + 2, 1), (last, 1), (last + 1, 0)])
    point(
        "Bolt light",
        (0, 0, 0),
        BLUE,
        [(first - 1, 0), (first, 140), (last, 170), (last + 1, 0)],
        0.51,
        root,
    )


def battle():
    t = range(end + 1)
    if shot == 6:
        actor("Cast_Q", np.interp(t, [0, 3, 14, end], [4.67, 6, 9, 20]))
        fx = Effects()
        v = Village()
        for j in range(8):
            begin = 3 + j
            for name in ("Glow", "Earth", "Char"):
                o = fx.put(f"Crack_{name}_{j:02d}", (-0.15, -1.58, 0.003))
                track(
                    o,
                    "scale",
                    [(begin - 1, (0, 0, 0)), (begin, (0.37, 1, 0.43)), (begin + 2, (1, 1, 1))],
                )
        for j in range(3):
            y = -3.5 - 2.27 * j
            first = 5 + j * 3
            x = [-0.36, 0.37, -0.56][j]
            v.body("climb", [(f - first) * 0.67 for f in t], (x, y, 0), [6, -14, 18][j])
            splinters((x, y, 0), first, 60, 1.25, 1.12, 18, 0.21)
            point(
                "Running seam",
                (x, y, 0.29),
                BLUE,
                [(first - 1, 0), (first + 2, 121), (end, 14)],
                0.86,
            )
        point("Iron", (0.61, -1.92, 0.49), (0.26, 0.64, 1), [(0, 24), (3, 85), (7, 0)], 0.23)
        camera(0, (1.81, -3.22, 0.31), (-0.18, -1.36, 0.41), 39, 1.36, -5)
        camera(3, (1.6, -4.24, 0.39), (-0.15, -1.54, 0.31), 27, 1.25, 4)
        camera(6, (0.25, -7.61, 1.47), (-0.19, -3.08, 0.41), 24, 0.94, 0)
        camera(11, (1.37, -11.52, 3.54), (-0.18, -5.58, 0.51), 23, 0.72, -3)
        camera(end, (-4.37, -11.69, 1.84), (-0.77, -6.39, 1.82), 19, 0.65, 2, -1.2)
    if shot == 7:
        actor("Cast_W", np.interp(t, [0, 8, 13, end], [0.18, 0.97, 2, 4]))
        fx = Effects()
        bolt(fx, 13, 23, (-1.2, -2.99, 2.99), (-1.2, -9.25, 2.99))
        splinters((-1.2, -3.15, 3), 13, 39, 0.63, 0.54, 9, 0.85)
        camera(0, (-6.3, -4.6, 2.15), (-0.62, -0.54, 3.93), 34, 0.8, -7)
        camera(9, (-6.54, -3.25, 2.61), (-0.43, -0.91, 4.25), 32, 0.8, -5)
        camera(14, (-6.33, -4.91, 2.76), (-0.71, -2.18, 3.21), 36, 1.1, 3)
        camera(end, (-6.24, -6.51, 2.51), (-1, -4.01, 3.05), 27, 0.87, 6)
    if shot == 8:
        fx = Effects()
        bell((0, 0, 2.37), 0.97, 6).rotation_euler.z = radians(-84)

        bolt(fx, -4, 6, (0, 6.26, 2.37), (0, 0.1, 2.37))
        point("Seal", (0, 0.3, 2.4), BLUE, [(4, 0), (6, 580), (end, 110)], 0.68)
        point("Answer", (0, 0, 0.5), BLUE, [(5, 0), (8, 76)], 0.62)
        area((-1.33, 2.3, 4.35), (0, 0, 2.4), (1, 0.72, 0.44), 255, 2)
        splinters((0, 0.6, 2.35), 6, 89, 1.64, 1.27, 9, 0.83)
        for label in ("Glow", "Tags_Earth", "Shard_Glow"):
            o = fx.put("Mark_" + label)
            scale(o, [(5, 0), (6, 0.32), (9, 1.45), (end, 1.31)])
            if "Shard" in label:
                track(
                    o,
                    "location",
                    [(6, (0, 0, 5.25)), (11, (0, 0, 4.43)), (16, (0, 0, 4.6)), (end, (0, 0, 4.52))],
                )
        area((-3.6, -0.62, 3.8), (0, 0, 2.45), (0.72, 0.86, 1), 103, 1.4)
        camera(0, (-7.52, 1.32, 2.68), (0, 1.66, 2.38), 41, 1.3, 3)
        camera(6, (-8.1, -0.45, 3.26), (0, 0.21, 2.18), 24, 1.3, 8)
        camera(7, (-8.3, -0.66, 3.31), (0, -0.02, 2.37), 23, 1.3, 6)
        camera(12, (-8.57, -1.92, 4.27), (0, -0.1, 2.37), 23, 1, 2)
        camera(end, (-8.54, -2.87, 3.54), (0, -0.1, 2.37), 24, 1, 0)
    if shot == 9:
        v = Village()
        actor("Cast_W", [3 + f * 0.68 for f in t])
        for row in range(5):
            for side in (-1, 1):
                speed = U(0.218, 0.265)
                x = side * U(0.78, 1.38)
                y = -5.13 + row * 1.09 + U(-0.31, 0.31)
                phase = U(0, 18)
                size = U(0.92, 1.18)
                v.body(
                    "walk",
                    [phase + speed * f * 9 / (0.85 * size) for f in t],
                    (x, y, 0),
                    side * U(-4, 5),
                    size,
                    speed=speed,
                )
                if row < 3:
                    ripples((x, y - 2.12), 8, 0.83, 9)
                    splinters((x, y - 2.12, 0), 8, 19, 0.58, 0.29, 10)
        point("Witness", (0, -7.41, 0.84), ICE, 72, 0.72)
        camera(0, (0, -8.21, 1.12), (0, -4, 1.07), 27, 0.94, 2)
        camera(10, (-0.07, -8.54, 0.56), (0.11, -5.7, 1.19), 21, 0.97, -3)
        camera(end, (0.08, -9.1, 0.37), (0, -5, 1.43), 21, 0.95, 2)
    if shot == 10:
        fx = Effects()
        # The exchange takes place under the water, while the rig is fully submerged.
        a, b = (-2.32, -1, 0), (2.45, 2.92, 0)
        times = np.interp(t, [0, 5, 14, 18, 29, end], [0, 2, 7.8, 11, 17, 23])
        actor("Cast_E", times, lambda f: a if f < 17 else b)
        Village().body("crumble", [(f - 6) * 1.46 for f in t], b)
        for j, ang in enumerate([0.19, 1.34, 2.54, 3.72, 5.2]):
            bell((a[0] + 3.22 * cos(ang), a[1] + 3.01 * sin(ang), 1.92 + sin(j) * 0.41), 0.54)
        for pt, first, close in [((-3.19, -1.83, 0), 5, 20), ((1.81, 2.39, 0), 14, 36)]:
            fx.field("Maw", pt, first, 1.8, 4, close)
            splinters(pt, first, 75, 1.55, 1.79, 18, 0.34, 1)
            ripples(pt, first, 2.8, 20)
            point(
                "Well", (*pt[:2], 0.54), BLUE, [(first - 1, 0), (first + 3, 127), (close, 0)], 0.82
            )
        camera(0, (-4.3, -13.1, 6.73), (-2.44, -1, 2.25), 31, 0.99, -5)
        camera(13, (-2.76, -11.28, 8.52), (-2.28, -1.05, 1.03), 33, 0.94, -2)
        camera(22, (1.2, -9.32, 7.71), (1.72, 1.55, 1.14), 32, 0.92, 3)
        camera(end, (5.6, -7.4, 3.31), (2.05, 2.43, 2.43), 26, 0.72, 0)


def finale():
    t = range(end + 1)
    if shot == 11:
        times = np.interp(
            t, [0, 5, 14, 22, 25, 29, end], [0.32, 3.8, 7.88, 9.42, 10.94, 13.2, 15.2]
        )
        actor("Cast_R", times, strength=1.48)
        camera(0, (4.5, -8.92, 1.26), (-0.46, -0.53, 2.7), 25, 0.75, -6)
        camera(13, (2.75, -7.11, 1.18), (0.18, -0.93, 3.88), 34, 1, -9)
        camera(22, (-0.84, -7.47, 1.58), (0.21, -0.91, 3.97), 36, 0.93, -3)
        camera(25, (-2.31, -8.57, 1.43), (0.05, -0.91, 4.03), 28, 1, 1)
        camera(27, (-3.82, -9.08, 1.53), (0.03, -0.88, 3.53), 24, 1, 4)
        camera(29, (-5.4, -9.6, 1.65), (-0.02, -0.8, 2.11), 24, 0.75, 7)
        camera(30, (-5.7, -9.92, 1.34), (0.11, -0.71, 2.21), 24, 0.75, 6)
        camera(end, (-6.3, -10.65, 1.74), (0.19, -0.61, 2.17), 24, 0.75, 3)
        at = (-0.08, -1.71, 0)
        Effects().field("Star", at, 29, 2.96, 4)
        splinters(at, 29, 155, 2.75, 2.42, 23, 0.32)
        point("Plunge", (-0.08, -1.71, 0.56), BLUE, [(28, 0), (29, 1024), (end, 307)], 0.89)
        area((1, 2.71, 6), (0, 0, 4.7), ICE, 1200, 3.2)
    if shot == 12:
        actor("Cast_R", [15.2 + 0.65 * f for f in t])
        fx = Effects()
        root = obj("Open")
        for label in ("Earth", "Glow", "Light"):
            ring = fx.put("Ring_" + label, parent=root)
            if label == "Earth":
                keys = ring.data.shape_keys.key_blocks
                for j, frame in enumerate([1, 8, 18], 1):
                    track(keys[j], "value", [(max(0, frame - 6), 0), (frame, 1), (frame + 9, 0)])
            if label == "Light":
                for f, h in [(0, 0), (6, 0.89), (14, 1.4), (end, 0.22)]:
                    key(ring, "scale", f, (1, 1, h))
        scale(root, [(0, 0.63), (5, 1.13), (end, 1.13)])
        village = Village()
        for j in range(6):
            a = tau * j / 6 + 0.57
            x, y = 3.93 * sin(a), -3.93 * cos(a)
            stagger = [0, 1, 3, 2, 1, 0][j]
            rises = np.interp(t, [3 + stagger, 12, 19, 26, 34, end], [0, 2.4, 5.3, 8.35, 11.3, 12])
            rises[: 3 + stagger] = -1
            village.body("climb", rises, (x, y, 0), [-25, -32, -21, 23, 38, 7][j], 1.46, True)
            splinters((x, y, 0), 8 + stagger, 71, 1.76, 2.22, 25, 0.21)
            point("Ring light", (x, y, 0.6), BLUE, [(2, 0), (7, 161), (end, 45)], 1.26)
        area((1, -6.8, 5.22), (0, -3, 1.8), (0.86, 0.81, 0.74), 510, 3.5)
        # Descend between the two headstones on the near lip.
        for f in t:
            u = sat((f - 2) / 23)
            u = u * u * (3 - 2 * u)
            height = 16.61 * (1 - u) + 0.91 * u - 0.29 * sat((f - 25) / 14)
            dist = 3.92 * (1 - u) + 9.14 * u - 0.87 * sat((f - 24) / 15)
            az = -0.65 * (1 - u) + 0.29 * u - 0.21 * sat((f - 23) / 16)
            focus = 0.63 + 1.24 * sat((f - 13) / 22)
            camera(
                f,
                (dist * sin(az), -dist * cos(az), height),
                (0.1, -0.28 - 2.95 * u, focus),
                23 - 5.3 * u,
                1.5,
                -9 + u * 13,
                -0.27 * u,
            )
    if shot == 13:
        actor(
            "Walk",
            [(f * 0.54 + 8) % 24 for f in t],
            lambda f: (0, 0.69 - f * 0.54 * 3.65 / 24, 0),
            strength=2.2,
        )
        village = Village()

        # Block the close passes first. Position each by its mark at frame 26.
        def walker(x, y, s, angle, speed, phase, big=False):
            walk = speed * 9 / (0.85 * s * (1.61 if big else 1))
            yaw = radians(angle)
            pos = (x - 26 * speed * sin(yaw), y + 26 * speed * cos(yaw), 0)
            village.body("walk", [phase + walk * f for f in t], pos, angle, s, big, speed)

        for args in [
            (-1.43, -9.69, 1.24, -12, 0.122, 2),
            (1.15, -9.32, 1.16, 15, 0.126, 12.5),
            (-0.43, -8.53, 1.17, -10, 0.117, 7),
            (2.78, -7.15, 0.97, 9, 0.096, 14),
            (1.38, -7.11, 1.13, 9, 0.107, 3.3),
            (-3.16, -5.29, 1.32, -5, 0.083, 12, True),
            (3.21, -4.92, 1.57, -4, 0.094, 4, True),
            (-4.22, -7.06, 1.1, 7, 0.079, 1.1),
            (-0.79, -4.81, 0.94, 9, 0.08, 16),
            (-4.2, -2.73, 1.02, 6, 0.107, 13),
            (1.38, -3.49, 0.97, 12, 0.088, 6),
            (4.61, -6.61, 1.18, 7, 0.069, 14),
            (-1.41, -2.49, 0.96, -5, 0.1, 9),
            (5.16, -1.6, 1.19, -8, 0.088, 1, True),
        ]:
            walker(*args)
        # Irregular patches on both banks. Keep a break for the sexton.
        occupied = []
        for j in range(170):
            x, y = U(-12, 12), U(-2, 15)
            if abs(x) < 1.76 or any((x - a) ** 2 + (y - b) ** 2 < 2.1 for a, b in occupied):
                continue
            big = j % 9 == 0
            occupied.append((x, y))
            walker(x, y, U(0.82, 1.36), U(-17, 17), U(0.061, 0.108), U(0, 18), big)
            if len(occupied) >= 61:
                break
        area((0, 3, 5.4), (0, 0, 2.5), ICE, 2345, 3.5)
        area((-1.8, -11.3, 3.08), (0.3, -7, 0.9), (0.5, 0.65, 0.82), 266, 3)
        area((1.2, -5.9, 3.1), (-1, -9, 0.8), BLUE, 319, 2.4)
        camera(0, (-0.34, -10.07, 1.08), (-0.11, -4, 1.81), 20, 1.04, -3, -1.85)
        camera(26, (0.19, -11.32, 0.93), (-0.05, -5.56, 1.76), 20.1, 1.15, 0.7, -2.49)
        camera(end, (0.59, -12.63, 0.88), (0, -6.14, 1.9), 20, 1, -1.3, -1.61)
    if shot == 14:
        actor("Idle", [f * 0.7 for f in t], yaw=14)
        camera(0, (1.83, -5.27, 3.77), (0.95, -0.31, 3.81), 39, 1, 1, -0.12)
        camera(end, (0.84, -4.47, 3.89), (0.83, -0.35, 3.98), 41, 1, 0, -0.16)


def animate():
    finale()
    battle()
    t = range(end + 1)
    if shot == 1:
        walk = [(f - 8) * 0.55 for f in t]
        actor("Walk", [v % 24 for v in walk], lambda f: (0, -walk[f] * 3.65 / 24, 0))
        # Walk frame zero. Track the closer shoe without changing the cut.
        heel = (-0.187 * 4.65, -0.259 * 4.65, 0)
        ripples(heel, 7, 1.48, 24)
        ripples((0.41, -1.09), 9, 0.94, 20)
        ripples((-0.41, -2.86), 26, 0.87, 20)
        splinters(heel, 8, 48, 0.58, 0.21, 13)
        point("Skim", (-0.23, -2.15, 0.73), (0.32, 0.68, 1), 18, 0.54)
        camera(0, (-4.91, 0.92, 0.45), (-0.87, -0.65, 0.38), 59, 1.35, 2)
        camera(10, (-4.58, 0.17, 0.29), (-0.87, -0.75, 0.24), 54, 1.6, 1)
        camera(end, (-5.09, -2.1, 0.37), (-0.41, -1.82, 0.48), 48, 1.5, -2)
    if shot == 2:
        actor(
            "Walk", [(f * 0.68 + 5) % 24 for f in t], lambda f: (0, 1.6 - f * 0.68 * 3.65 / 24, 0)
        )
        camera(0, (-6, -11.35, 1.5), (1, 1.5, 2.28), 29, 0.55, -2)
        camera(end, (2, -10.58, 1.1), (-0.6, -1.6, 2.5), 25, 0.6, 0)
    if shot == 3:
        actor("Idle", [f * 0.7 for f in t])
        camera(0, (1.28, -3.18, 3.72), (-0.03, -0.45, 4.05), 53, 1.35, 6)
        camera(end, (0.08, -2.62, 3.92), (-0.17, -0.48, 4.04), 63, 1.35, 0)
    if shot == 4:
        actor("Knock", np.interp(t, [0, 6, 9, 12, end], [0.18, 0.97, 1.17, 2, 4.2]))
        at = (-0.2, -1.47, 0.002)
        Effects().field("Star", at, 12, 1.56)
        splinters(at, 12, 115, 1.64, 0.95, 17, 0.29)
        ripples(at, 12, 2.1, 15)
        point("Knock", (-0.2, -1.47, 0.42), BLUE, [(11, 0), (12, 380), (16, 123), (end, 64)], 0.74)
        area((-1.4, -3.4, 3.9), (0, 0, 2.4), (0.34, 0.65, 1), 288, 1.7)
        camera(0, (1.51, -4.13, 0.53), (-0.46, -0.21, 2.84), 23, 1.2, -8)
        camera(8, (0.81, -4.16, 0.29), (-0.31, -0.68, 2.40), 19.3, 1.2, -7)
        camera(11, (0.49, -3.15, 0.22), (-0.24, -1.34, 0.54), 25, 1.3, -1)
        camera(12, (0.75, -3.69, 0.58), (-0.24, -1.48, 0.24), 24, 1.1, 3)
        camera(14, (1.53, -4.83, 1.91), (-0.26, -1.44, 0.27), 25, 1, 1)
        camera(end, (2.51, -5.36, 2.95), (-0.19, -1.56, 0.36), 29, 1.2, 0)
    if shot == 5:
        v = Village()
        frames = np.interp(t, [0, 12, 23, 42, end], [0.5, 2.6, 4.35, 7.4, 10.2])
        v.body("climb", frames, (0, 0, 0))
        splinters((-0.42, -0.22, 0), 0, 88, 0.62, 0.47, 26, 0.1)
        splinters((0.14, -0.27, 0), 13, 110, 0.78, 0.58, 29, 0.12)
        splinters((-0.41, -0.73, 0), 33, 65, 0.48, 0.28, 23, 0.09)
        # Small beads peel off the fingertips and fall back under gravity.
        rng = random.getstate()
        beads = Batch()
        beads.tube(
            [((0, 0, -1), 0.18), ((0, 0, -0.34), 0.75), ((0, 0, 0.32), 0.69), ((0, 0, 0.95), 0.12)],
            6,
        )
        bead = beads.done(
            "Water", material("Wet glints", (0.17, 0.37, 0.53), 0.09, 0.46, 0.88), True
        )
        hand = np.where(v.part == 13)[0]
        for j in range(60):
            when = round(U(6, 21))
            idx = random.choice(hand)
            o = obj("Runoff", bead.data)
            r = U(0.002, 0.011)
            wind = V((U(-0.019, 0.019), U(-0.011, 0.011), U(0.001, 0.015)))
            pos = V(v.coords("climb", frames[when])[idx]) * 1.08
            for f in range(when - 4, when + 17):
                age = f - when
                place = (
                    V(v.coords("climb", frames[f])[idx]) * 1.08
                    if age < 0
                    else pos + age * wind - V((0, 0, 0.0027 * age**2))
                )
                key(o, "location", f, place)
                size = r if f > when - 4 and place.z > 0.01 and age < 16 else 0
                key(o, "scale", f, (size, size, size * (1.3 + max(0, age) * 0.2)))
        bpy.data.objects.remove(bead, do_unlink=True)
        random.setstate(rng)
        ripples((-0.42, -0.16), 0, 0.62, 22)
        ripples((0.02, -0.26), 15, 0.74, 24)
        ripples((-0.43, -0.77), 33, 0.41, 18)
        camera(0, (-0.95, -2.73, 0.19), (-0.45, -0.18, 0.16), 55, 1.2, -4)
        camera(18, (-0.62, -2.38, 0.22), (-0.28, -0.43, 0.345), 46, 1.2, -3)
        camera(34, (-0.55, -2.47, 0.24), (-0.08, -0.42, 0.42), 48, 1.2, 1)
        camera(43, (-0.36, -2.32, 0.37), (0.036, -0.49, 0.602), 51, 1.3, 1)
        camera(end, (0.39, -2.19, 0.67), (0.06, -0.46, 1.04), 48, 1.35, 4)
        point("Fissure", (-0.34, -0.6, 0.13), BLUE, [(0, 5), (21, 3), (34, 1.1), (end, 3.8)], 0.33)
        area((-0.8, 0.46, 1.56), (0, 0, 0.6), ICE, 28, 0.8)


def build():
    random.seed(843)
    setup()
    animate()
    landscape()
    for a in bpy.data.actions:
        for c in a.fcurves:
            for k in c.keyframe_points:
                k.interpolation = "LINEAR"
    sc.frame_set(0)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(scene_file), compress=True)


def render(mode, start_frame, stop_frame, resume):
    bpy.ops.wm.open_mainfile(filepath=str(scene_file))
    scene = bpy.context.scene
    dest = OUT / mode
    dest.mkdir(exist_ok=True)
    if mode in ("rough", "test"):
        scene.render.resolution_percentage = 50
        scene.cycles.samples = 2 if mode == "rough" else 1
        scene.cycles.use_denoising = mode == "rough"
    frames = proofs if mode in ("test", "proof") else range(end + 1)
    for f in frames:
        if f < start_frame or f > stop_frame:
            continue
        path = dest / f"{shot:02d}_{f:03d}.exr"
        if resume and path.is_file() and path.stat().st_size:
            continue
        # A terminated process must never leave a partial frame in the edit.
        temp = path.with_suffix(".partial.exr")
        start = time.perf_counter()
        scene.frame_set(f)
        scene.render.filepath = str(temp)
        bpy.ops.render.render(write_still=True)
        temp.replace(path)
        print("PLATE", mode, shot, f, round(time.perf_counter() - start, 3), flush=True)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("build", "test", "proof", "rough", "final"))
    parser.add_argument("shots", nargs="*", type=int)
    parser.add_argument("--first", type=int, default=0)
    parser.add_argument("--last", type=int, default=sys.maxsize)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    mode, nums = args.mode, args.shots
    (OUT / "scenes").mkdir(exist_ok=True, parents=True)
    for shot in list(map(int, nums)) or range(1, len(CUTS) + 1):
        title, count, proofs = CUTS[shot - 1]
        end = count - 1
        scene_file = OUT / "scenes" / f"{shot:02d}.blend"
        if mode == "build":
            build()
        else:
            render(mode, args.first, args.last, args.resume)
