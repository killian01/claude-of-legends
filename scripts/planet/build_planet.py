# The planet's model (docs/planet.md): Blender reads the layout the
# generator wrote (art_src/planet/scene.json, public/map/planet/navigation.bin)
# and dresses it. Nothing here decides gameplay: every solid thing, every
# bush, pad and cache stands where scene.json puts it, and the ground is
# displaced by the generator's own heights, so the model matches the grid.
#
#   blender -b --factory-startup --python scripts/planet/build_planet.py -- \
#     [--previews DIR] [--no-export] [--save-scene] [--samples N] [--bake-size PX]
#
# Builds the cube-sphere terrain (one mesh, six faces, a baked ground
# texture per face), the water caps, the props (one mesh per kind, linked
# duplicates per placement, so the exporter writes each mesh once), exports
# a raw GLB to $PLANET_WORK/build, and runs gltf-transform (instance, webp,
# meshopt; resize for the light model) into public/map/planet/. With
# --previews it renders the globe from four sides and five in-game views
# with Cycles.
#
# Axes: the sim and three.js share y up; Blender is z up. A sim point
# (x, y, z) is Blender (x, -z, y), and the glTF exporter's +Y up turns it
# back.

import base64
import hashlib
import json
import math
import os
import struct
import sys
import time
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import stonework
import botany
import relief

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SCENE_JSON = os.path.join(ROOT, 'art_src', 'planet', 'scene.json')
NAV_BIN = os.path.join(ROOT, 'public', 'map', 'planet', 'navigation.bin')
ORCHARD_GLB = os.path.join(ROOT, 'public', 'map', 'star-orchard', 'map.glb')
WORK = os.environ.get('PLANET_WORK', '/tmp/planet-work')
BUILD_DIR = os.path.join(WORK, 'build')
OUT_DIR = os.path.join(ROOT, 'public', 'map', 'planet')
CACHE = os.path.join(WORK, 'cache')

FACES = [
    ((1, 0, 0), (0, 0, -1), (0, 1, 0)),
    ((-1, 0, 0), (0, 0, 1), (0, 1, 0)),
    ((0, 1, 0), (1, 0, 0), (0, 0, -1)),
    ((0, -1, 0), (1, 0, 0), (0, 0, 1)),
    ((0, 0, 1), (1, 0, 0), (0, 1, 0)),
    ((0, 0, -1), (-1, 0, 0), (0, 1, 0)),
]
BAKE_VERSION = 6


def args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = {'previews': None, 'export': True, 'samples': 12, 'bake': 2048, 'views': 'all'}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == '--previews':
            out['previews'] = argv[i + 1]
            i += 1
        elif a == '--no-export':
            out['export'] = False
        elif a == '--samples':
            out['samples'] = int(argv[i + 1])
            i += 1
        elif a == '--bake-size':
            out['bake'] = int(argv[i + 1])
            i += 1
        elif a == '--views':
            out['views'] = argv[i + 1]
            i += 1
        i += 1
    return out


def log(*parts):
    print('[planet]', *parts, flush=True)


# ---- coordinates -------------------------------------------------------------


def bl(p):
    """A sim point {x, y, z} (or a 3-sequence) in Blender axes."""
    if isinstance(p, dict):
        return Vector((p['x'], -p['z'], p['y']))
    return Vector((p[0], -p[2], p[1]))


def placement(at, up_h, forward=None, yaw=0.0):
    """Matrix for a prop standing at sim point `at`, lifted `up_h` meters,
    its local +Y along the sim tangent `forward` (or a yaw about the
    normal from an arbitrary tangent), local +Z along the normal."""
    p = bl(at)
    n = p.normalized()
    if forward is not None:
        f = bl(forward)
        f = (f - n * f.dot(n)).normalized()
    else:
        ref = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
        f = (ref - n * ref.dot(n)).normalized()
        f = (Matrix.Rotation(yaw, 3, n) @ f).normalized()
    x = f.cross(n).normalized()
    m = Matrix((
        (x.x, f.x, n.x, 0),
        (x.y, f.y, n.y, 0),
        (x.z, f.z, n.z, 0),
        (0, 0, 0, 1),
    ))
    m.translation = n * (p.length + up_h)
    return m


# ---- textures from the Star Orchard -----------------------------------------


def orchard_images():
    """The WebP images embedded in the shipped Star Orchard, by name."""
    os.makedirs(CACHE, exist_ok=True)
    out = {}
    with open(ORCHARD_GLB, 'rb') as fh:
        data = fh.read()
    jlen = struct.unpack_from('<I', data, 12)[0]
    gj = json.loads(data[20:20 + jlen])
    bin_start = 20 + jlen + 8
    for img in gj.get('images', []):
        name = img.get('name', '')
        if name not in TEXTURE_SOURCES:
            continue
        bv = gj['bufferViews'][img['bufferView']]
        off = bin_start + bv.get('byteOffset', 0)
        path = os.path.join(CACHE, f'orchard_{name}.webp')
        if not os.path.exists(path):
            with open(path, 'wb') as fh:
                fh.write(data[off:off + bv['byteLength']])
        out[name] = path
    return out


# Tileable crops (source image, x, y, size in source pixels, top-left
# origin), mirrored 2 x 2 so they tile without a seam.
TEXTURE_SOURCES = {'web_floor_05', 'web_floor_01', 'web_floor_61', 'tower_facade_painted', 'web_floor_71', 'web_floor_11', 'web_floor_00'}
CROPS = {
    'limestone': ('web_floor_05', 900, 420, 480),
    'slate': ('web_floor_05', 120, 330, 560),
    'moss': ('web_floor_01', 156, 216, 96),
    'schist': ('web_floor_01', 360, 300, 110),
    'gold': ('web_floor_71', 40, 20, 160),
}


def load_image(path, name):
    img = bpy.data.images.load(path, check_existing=True)
    img.name = name
    return img


def image_pixels(img):
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)


def make_image(name, arr, colorspace='sRGB', alpha=False):
    h, w = arr.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=alpha, float_buffer=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.ascontiguousarray(arr, dtype=np.float32).ravel())
    img.pack()
    return img


def tile_textures():
    src = orchard_images()
    out = {}
    for key, (name, x, y, size) in CROPS.items():
        cached = os.path.join(CACHE, f'tile_{key}.png')
        if os.path.exists(cached):
            out[key] = load_image(cached, f'tile_{key}')
            continue
        img = load_image(src[name], f'src_{name}')
        px = image_pixels(img)
        h = px.shape[0]
        # Blender rows run bottom to top.
        crop = px[h - y - size:h - y, x:x + size, :]
        top = np.concatenate([crop, crop[:, ::-1]], axis=1)
        tiled = np.concatenate([top, top[::-1]], axis=0)
        tex = make_image(f'tile_{key}', tiled)
        tex.filepath_raw = cached
        tex.file_format = 'PNG'
        tex.save()
        out[key] = tex
    out['facade'] = load_image(src['tower_facade_painted'], 'facade')
    return out


# ---- the scene file ----------------------------------------------------------


def load_scene():
    with open(SCENE_JSON, 'r') as fh:
        scene = json.load(fh)
    t = scene['terrain']
    M = t['meshCellsPerFace']
    raw = zlib.decompress(base64.b64decode(t['heights']))
    heights = np.frombuffer(raw, dtype='<i2').astype(np.float32).reshape(6, M + 1, M + 1) * t['heightScale']
    p = scene['paint']
    praw = zlib.decompress(base64.b64decode(p['data']))
    n = p['cellsPerFace']
    C = len(p['channels'])
    paint = np.frombuffer(praw, dtype=np.uint8).reshape(6, n, n, C).astype(np.float32) / 255.0
    with open(NAV_BIN, 'rb') as fh:
        nav = np.frombuffer(fh.read(), dtype='<i2').reshape(6, n, n)
    digest = hashlib.sha1(open(SCENE_JSON, 'rb').read()).hexdigest()[:12]
    return scene, heights, paint, nav, digest


# ---- terrain -------------------------------------------------------------------


def face_dirs(f, M):
    N, U, V = (np.array(a, dtype=np.float64) for a in FACES[f])
    a = np.arange(M + 1)
    u = 2 * a / M - 1
    uu, vv = np.meshgrid(u, u)  # [b][a]
    d = N[None, None, :] + uu[..., None] * U[None, None, :] + vv[..., None] * V[None, None, :]
    d /= np.linalg.norm(d, axis=2, keepdims=True)
    return d  # sim axes, [b][a][3]


def region_weights(d, sharp):
    dots = np.stack([d @ np.array(FACES[f][0], dtype=np.float64) for f in range(6)], axis=-1)
    w = np.exp(sharp * (dots - 1))
    return w / w.sum(axis=-1, keepdims=True)


def build_terrain(scene, heights, materials):
    R = scene['radius']
    M = scene['terrain']['meshCellsPerFace']
    sharp = scene['regionBlend']['sharpness']
    verts, faces, uvs, mats, wa, wb = [], [], [], [], [], []
    base = 0
    for f in range(6):
        d = face_dirs(f, M)
        h = heights[f]
        p = d * (R + h[..., None])
        bp = np.stack([p[..., 0], -p[..., 2], p[..., 1]], axis=-1).reshape(-1, 3)
        verts.append(bp)
        w = region_weights(d, sharp).reshape(-1, 6)
        hn = h.reshape(-1, 1)
        wa.append(np.concatenate([w[:, 0:4]], axis=1))
        wb.append(np.concatenate([w[:, 4:6], hn, np.ones_like(hn)], axis=1))
        a = np.arange(M)
        aa, bb = np.meshgrid(a, a)
        i0 = (bb * (M + 1) + aa).ravel() + base
        quads = np.stack([i0, i0 + 1, i0 + M + 2, i0 + M + 1], axis=1)
        faces.append(quads)
        ua = np.stack([aa / M, bb / M], axis=-1).reshape(-1, 2)
        loop_uv = np.stack([
            ua,
            ua + [1 / M, 0],
            ua + [1 / M, 1 / M],
            ua + [0, 1 / M],
        ], axis=1).reshape(-1, 2)
        uvs.append(loop_uv)
        mats.append(np.full(len(quads), f, dtype=np.int32))
        base += (M + 1) * (M + 1)
    verts = np.concatenate(verts).astype(np.float32)
    faces = np.concatenate(faces)
    uvs = np.concatenate(uvs).astype(np.float32)
    mats = np.concatenate(mats)
    wa = np.concatenate(wa).astype(np.float32)
    wb = np.concatenate(wb).astype(np.float32)

    me = bpy.data.meshes.new('Terrain')
    me.vertices.add(len(verts))
    me.vertices.foreach_set('co', verts.ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set('vertex_index', faces.ravel().astype(np.int32))
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', np.arange(0, faces.size, 4, dtype=np.int32))
    me.polygons.foreach_set('loop_total', np.full(len(faces), 4, dtype=np.int32))
    me.polygons.foreach_set('material_index', mats)
    uv = me.uv_layers.new(name='UVMap')
    uv.data.foreach_set('uv', uvs.ravel())
    ca = me.color_attributes.new('regionA', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', wa.ravel())
    cb = me.color_attributes.new('regionB', 'FLOAT_COLOR', 'POINT')
    cb.data.foreach_set('color', wb.ravel())
    me.update(calc_edges=True)
    me.validate()
    for m in materials:
        me.materials.append(m)
    obj = bpy.data.objects.new('Terrain', me)
    bpy.context.scene.collection.objects.link(obj)
    # One surface: weld the face seams so the shading runs across them.
    bm = bmesh.new()
    bm.from_mesh(me)
    relief.weld(bm, M)
    bm.to_mesh(me)
    bm.free()
    # Gentle ground shades smooth; rock walls and steep faces stay faceted.
    count = len(me.polygons)
    nrm = np.empty(count * 3, dtype=np.float32)
    ctr = np.empty(count * 3, dtype=np.float32)
    me.polygons.foreach_get('normal', nrm)
    me.polygons.foreach_get('center', ctr)
    nrm = nrm.reshape(-1, 3)
    ctr = ctr.reshape(-1, 3)
    radial = ctr / np.linalg.norm(ctr, axis=1, keepdims=True)
    steep = (nrm * radial).sum(axis=1) < math.cos(math.radians(32))
    me.polygons.foreach_set('use_smooth', (~steep).astype(bool))
    me.set_sharp_from_angle(angle=math.radians(50))
    return obj


# ---- shader helpers ------------------------------------------------------------


class Nodes:
    def __init__(self, mat):
        mat.use_nodes = True
        self.mat = mat
        self.nt = mat.node_tree
        self.nt.nodes.clear()
        self.x = 0

    def new(self, kind, **props):
        node = self.nt.nodes.new(kind)
        node.location = (self.x, 0)
        self.x += 40
        for k, v in props.items():
            setattr(node, k, v)
        return node

    def link(self, a, b):
        self.nt.links.new(a, b)

    def value(self, v):
        n = self.new('ShaderNodeValue')
        n.outputs[0].default_value = v
        return n.outputs[0]

    def rgb(self, c):
        n = self.new('ShaderNodeRGB')
        n.outputs[0].default_value = (*srgb(c), 1)
        return n.outputs[0]

    def math(self, op, a, b=None, clamp=False):
        n = self.new('ShaderNodeMath', operation=op, use_clamp=clamp)
        self._in(n.inputs[0], a)
        if b is not None:
            self._in(n.inputs[1], b)
        return n.outputs[0]

    def _in(self, socket, v):
        if isinstance(v, (int, float)):
            socket.default_value = v
        elif isinstance(v, tuple):
            socket.default_value = v
        else:
            self.link(v, socket)

    def mix(self, a, b, fac, blend='MIX'):
        n = self.new('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        self._in(n.inputs[0], fac)
        self._in(n.inputs[6], a if not isinstance(a, tuple) else (*a, 1))
        self._in(n.inputs[7], b if not isinstance(b, tuple) else (*b, 1))
        return n.outputs[2]

    def noise(self, vec, scale, detail=3, rough=0.55):
        n = self.new('ShaderNodeTexNoise', noise_dimensions='3D')
        self.link(vec, n.inputs['Vector'])
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        return n.outputs['Fac']

    def voronoi(self, vec, scale, feature='F1', out='Distance'):
        n = self.new('ShaderNodeTexVoronoi', voronoi_dimensions='3D', feature=feature)
        self.link(vec, n.inputs['Vector'])
        n.inputs['Scale'].default_value = scale
        return n.outputs[out]

    def ramp(self, fac, stops):
        n = self.new('ShaderNodeValToRGB')
        self._in(n.inputs[0], fac)
        cr = n.color_ramp
        while len(cr.elements) > 1:
            cr.elements.remove(cr.elements[-1])
        cr.elements[0].position = stops[0][0]
        cr.elements[0].color = (*srgb(stops[0][1]), 1)
        for pos, col in stops[1:]:
            e = cr.elements.new(pos)
            e.color = (*srgb(col), 1)
        return n.outputs[0]

    def image(self, img, vec=None, interp='Linear', ext='REPEAT'):
        n = self.new('ShaderNodeTexImage', interpolation=interp, extension=ext)
        n.image = img
        if vec is not None:
            self.link(vec, n.inputs['Vector'])
        return n

    def smooth(self, x, e0, e1):
        n = self.new('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        self._in(n.inputs['Value'], x)
        n.inputs['From Min'].default_value = e0
        n.inputs['From Max'].default_value = e1
        return n.outputs['Result']

    def separate(self, color):
        n = self.new('ShaderNodeSeparateColor')
        self.link(color, n.inputs[0])
        return n.outputs

    def attr(self, name):
        n = self.new('ShaderNodeAttribute', attribute_type='GEOMETRY', attribute_name=name)
        return n

    def scale_vec(self, vec, s):
        n = self.new('ShaderNodeVectorMath', operation='SCALE')
        self.link(vec, n.inputs[0])
        n.inputs['Scale'].default_value = s
        return n.outputs[0]


def srgb(c):
    """Hex or 0..255 triple to linear floats."""
    if isinstance(c, str):
        c = tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))
    out = []
    for x in c:
        x = x / 255.0 if x > 1.0 or isinstance(x, int) else x
        out.append(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4)
    return tuple(out)


# ---- the ground --------------------------------------------------------------------

# Region order is the face order: ruins, groves, sanctuary, open, lakes, cliffs.
REGION_GROUND = [
    ('#a99c7c', '#8d8166', '#b9ad8c'),  # ruins: dusty limestone dirt
    ('#3f5e2c', '#2f4a22', '#55753a'),  # groves: deep moss
    ('#6f9a4a', '#5f8a3e', '#86ad5a'),  # sanctuary: kept lawns
    ('#a9984f', '#8f8240', '#c2b065'),  # open: golden steppe
    ('#5f9447', '#4e7f3b', '#77a957'),  # lakes: lush meadow
    ('#8a9692', '#76837f', '#9aa49a'),  # cliffs: blue-grey schist scree
]


def ground_material(f, paint_img_a, paint_img_b, tex):
    mat = bpy.data.materials.new(f'GroundBake_{f}')
    G = Nodes(mat)
    out = G.new('ShaderNodeOutputMaterial')
    bsdf = G.new('ShaderNodeBsdfPrincipled')
    G.link(bsdf.outputs[0], out.inputs[0])
    uvn = G.new('ShaderNodeUVMap', uv_map='UVMap')
    uv = uvn.outputs[0]
    geo = G.new('ShaderNodeNewGeometry')
    pos = geo.outputs['Position']
    pa = G.separate(G.image(paint_img_a, uv, ext='EXTEND').outputs['Color'])
    pb = G.separate(G.image(paint_img_b, uv, ext='EXTEND').outputs['Color'])
    path, paving, shore = pa[0], pa[1], pa[2]
    # The fourth paint channel rides in paintA's alpha.
    ia = G.image(paint_img_a, uv, ext='EXTEND')
    rock = ia.outputs['Alpha']
    lush, camp = pb[0], pb[1]
    attr_a = G.attr('regionA')
    ra = G.separate(attr_a.outputs['Color'])
    rb = G.separate(G.attr('regionB').outputs['Color'])
    weights = [ra[0], ra[1], ra[2], attr_a.outputs['Alpha'], rb[0], rb[1]]
    height = rb[2]
    # Tiling coordinates in meters (planar per face).
    meters = G.scale_vec(uv, 128.0)

    n_big = G.noise(pos, 0.05, 4, 0.6)
    n_mid = G.noise(pos, 0.22, 4, 0.55)
    n_fine = G.noise(pos, 1.6, 3, 0.5)
    # Region grounds blended by weight.
    ground = None
    acc = None
    for r in range(6):
        c0, c1, c2 = REGION_GROUND[r]
        col = G.mix(G.rgb(c1), G.rgb(c0), G.smooth(n_big, 0.35, 0.65))
        col = G.mix(col, G.rgb(c2), G.math('MULTIPLY', G.smooth(n_mid, 0.55, 0.75), 0.8))
        if r == 1 or r == 5 or r == 4:
            moss = G.image(tex['moss'], G.scale_vec(meters, 0.5)).outputs['Color']
            col = G.mix(col, moss, 0.25, 'OVERLAY')
        if r == 5:
            sch = G.image(tex['schist'], G.scale_vec(meters, 0.33)).outputs['Color']
            col = G.mix(col, sch, 0.22, 'OVERLAY')
        col = G.mix(col, G.rgb('#000000'), G.math('MULTIPLY', n_fine, 0.12))
        term = G.mix((0, 0, 0), col, weights[r], 'MIX')
        acc = term if acc is None else G.mix(acc, term, 1.0, 'ADD')
    ground = acc
    # Lush: forest floor under the woods, darker and greener.
    lush_col = G.mix(G.rgb('#24361a'), G.rgb('#355226'), G.smooth(n_mid, 0.3, 0.7))
    ground = G.mix(ground, lush_col, G.math('MULTIPLY', lush, 0.85))
    # Shore sand and the lake bed.
    sand = G.mix(G.rgb('#b9a77a'), G.rgb('#9c8a60'), G.smooth(n_fine, 0.3, 0.7))
    ground = G.mix(ground, sand, G.smooth(shore, 0.15, 0.65))
    bed = G.mix(G.rgb('#3a4a3a'), G.rgb('#2b3a35'), n_mid)
    ground = G.mix(ground, bed, G.smooth(height, -0.25, -0.75))
    # Bare rock.
    schist = G.image(tex['schist'], G.scale_vec(meters, 0.25)).outputs['Color']
    rock_col = G.mix(G.rgb('#66737b'), schist, 0.35, 'OVERLAY')
    rock_col = G.mix(rock_col, G.rgb('#8494a0'), G.smooth(n_mid, 0.5, 0.8))
    ground = G.mix(ground, rock_col, G.smooth(rock, 0.25, 0.75))
    # Camp floors: trampled earth.
    camp_col = G.mix(G.rgb('#7d6a4c'), G.rgb('#68583e'), n_fine)
    camp_ring = G.math('MULTIPLY', G.smooth(camp, 0.05, 0.4), G.math('SUBTRACT', 1.0, G.smooth(camp, 0.75, 1.0)))
    ground = G.mix(ground, camp_col, G.math('ADD', G.math('MULTIPLY', G.smooth(camp, 0.2, 0.8), 0.22), G.math('MULTIPLY', camp_ring, 0.4)))
    # Worn paths: limestone chips with a ragged edge.
    edge = G.math('ADD', path, G.math('MULTIPLY', G.math('SUBTRACT', n_fine, 0.5), 0.5))
    chips = G.mix(G.rgb('#cdbb94'), G.rgb('#b4a27b'), G.smooth(n_fine, 0.35, 0.65))
    chips = G.mix(chips, G.rgb('#e2d5b4'), G.math('MULTIPLY', G.smooth(G.voronoi(pos, 2.2), 0.0, 0.25), 0.25))
    ground = G.mix(ground, chips, G.smooth(edge, 0.42, 0.62))
    # Paving: limestone slabs, slate in the Ruins and the Cliffs.
    lime = G.image(tex['limestone'], G.scale_vec(meters, 0.42)).outputs['Color']
    slate = G.image(tex['slate'], G.scale_vec(meters, 0.36)).outputs['Color']
    dark_w = G.math('ADD', G.math('MULTIPLY', weights[0], 0.45), weights[5])
    slate_soft = G.mix(slate, lime, 0.3)
    pave = G.mix(lime, slate_soft, G.math('MULTIPLY', G.smooth(dark_w, 0.3, 0.7), 0.8))
    pave = G.mix(pave, G.rgb('#7a7a6a'), G.math('MULTIPLY', G.smooth(n_mid, 0.6, 0.9), 0.35))
    ground = G.mix(ground, pave, G.smooth(paving, 0.35, 0.6))
    G.link(ground, bsdf.inputs['Base Color'])
    target = G.new('ShaderNodeTexImage')
    target.name = 'BakeTarget'
    mat['bake_target'] = target.name
    G.nt.nodes.active = target
    return mat, target


def paint_images(paint):
    out = []
    for f in range(6):
        a = paint[f][:, :, 0:4]
        b = np.concatenate([paint[f][:, :, 4:6], np.zeros_like(paint[f][:, :, 0:1]), np.ones_like(paint[f][:, :, 0:1])], axis=2)
        ia = make_image(f'paintA_{f}', a, 'Non-Color', alpha=True)
        ia.alpha_mode = 'CHANNEL_PACKED'
        ib = make_image(f'paintB_{f}', b, 'Non-Color', alpha=True)
        out.append((ia, ib))
    return out


def bake_ground(scene, heights, paint, digest, tex, size):
    os.makedirs(CACHE, exist_ok=True)
    key = f'{digest}_{BAKE_VERSION}_{size}'
    paths = [os.path.join(CACHE, f'ground_{key}_{f}.png') for f in range(6)]
    final = []
    for f in range(6):
        m = bpy.data.materials.new(f'PlanetGround_{f}')
        final.append(m)
    terrain = build_terrain(scene, heights, final)
    if all(os.path.exists(p) for p in paths):
        log('ground bake cached', key)
        imgs = [load_image(p, f'planet_ground_{f}') for f, p in enumerate(paths)]
    else:
        t0 = time.time()
        pimgs = paint_images(paint)
        bake_mats = []
        imgs = []
        for f in range(6):
            mat, target = ground_material(f, pimgs[f][0], pimgs[f][1], tex)
            img = bpy.data.images.new(f'planet_ground_{f}', size, size, alpha=False)
            target.image = img
            bake_mats.append(mat)
            imgs.append(img)
        me = terrain.data
        for f in range(6):
            me.materials[f] = bake_mats[f]
        sc = bpy.context.scene
        limit_threads()
        sc.render.engine = 'CYCLES'
        sc.cycles.device = 'CPU'
        sc.cycles.samples = 1
        sc.render.bake.use_pass_direct = False
        sc.render.bake.use_pass_indirect = False
        sc.render.bake.use_pass_color = True
        sc.render.bake.margin = 4
        for o in bpy.context.selected_objects:
            o.select_set(False)
        terrain.select_set(True)
        bpy.context.view_layer.objects.active = terrain
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_clear=True, margin=4)
        for f, img in enumerate(imgs):
            img.filepath_raw = paths[f]
            img.file_format = 'PNG'
            img.save()
        for f in range(6):
            me.materials[f] = final[f]
        log(f'ground baked in {time.time() - t0:.1f} s')
    for f in range(6):
        G = Nodes(final[f])
        out = G.new('ShaderNodeOutputMaterial')
        bsdf = G.new('ShaderNodeBsdfPrincipled')
        bsdf.inputs['Roughness'].default_value = 0.95
        bsdf.inputs['Specular IOR Level'].default_value = 0.25
        im = G.image(imgs[f], G.new('ShaderNodeUVMap', uv_map='UVMap').outputs[0], ext='EXTEND')
        G.link(im.outputs['Color'], bsdf.inputs['Base Color'])
        G.link(bsdf.outputs[0], out.inputs[0])
    return terrain


# ---- water -----------------------------------------------------------------------


def paint_attribute(me, name, rgb):
    data = np.column_stack((rgb, np.ones(len(rgb)))).astype(np.float32)
    attr = me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
    attr.data.foreach_set('color', data.ravel())
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.find(name)


def clear_foundations(scene):
    """Clear decorative scatter inside the architecture before baking shade.
    The layout owns the blocking trees and every gameplay bush."""
    bounds = []

    def reserve(at, forward, x, y):
        bounds.append((placement(at, 0, forward).inverted(), x, y))

    for p in scene['shrines']:
        reserve(p['at'], p['forward'], 4.5, 4.5)
    for p in scene['masses']:
        if p['kind'] == 'hall':
            box = p['box']
            reserve(p['center'], box['forward'], box['b'] + .59, box['a'] + .59)
    for p in scene['walls']:
        reserve(p['at'], p['forward'], p['thickness'] * .57, p['length'] * .5)
    for p in scene['gates']:
        reserve(p['at'], p['forward'], .85, p['span'] * .5 + .81)
    widths = {'undergrowth': .99, 'round_tree': 1.66, 'cypress': 1.09,
              'grass': .15, 'flowers': .2, 'fern': .35, 'pebbles': .49}

    def keep(p):
        if p.get('blocks') or p['kind'] not in widths:
            return True
        pos = bl(p['at'])
        spread = widths[p['kind']] * p.get('scale', 1)
        for inverse, width, length in bounds:
            x, y, z = inverse @ pos
            if abs(z) > 5:
                continue
            if max(0, abs(x)-width)**2 + max(0, abs(y)-length)**2 < spread**2:
                return False
        return True

    props = [p for p in scene['props'] if keep(p)]
    log('Decorative plants and pebbles cleared from foundations', len(scene['props'])-len(props))
    return {**scene, 'props': props}


def contact_shade(me, scene):
    """Project foot shadows using spherical distance, even across cube seams."""
    radius = scene['radius']
    tree = KDTree(len(me.vertices))
    for v in me.vertices:
        tree.insert(v.co.normalized() * radius, v.index)
    tree.balance()
    shade = np.zeros(len(me.vertices), dtype=np.float32)

    def anchor(pos, size, weight=1.0):
        reach = size + 1.15
        for _, i, d in tree.find_range(pos.normalized() * radius, reach):
            t = max(0, d - 0.55 * size) / (reach - 0.55 * size)
            shade[i] = max(shade[i], weight * (1.0 - t * t) ** 2)

    sizes = {'cypress': 1.0, 'cypress_fruit': 1.0, 'round_tree': 1.35,
             'elder_cypress': 3.3, 'undergrowth': .72, 'spire': 4.35,
             'monolith': 4.1, 'beacon': 1.9, 'statue': 1.25, 'rock': .85}
    for p in scene['props']:
        kind = p['kind']
        size = sizes.get(kind, 0) * p.get('scale', 1)
        if size or p.get('blocks'):
            anchor(bl(p['at']), max(p.get('r', 0), size), .55 if kind == 'undergrowth' else 1)
    for p in scene['bushes']:
        anchor(bl(p['at']), p['r'], .8)
    for p in scene['caches']:
        anchor(bl(p['at']), .65, .76)
    for mass in scene['masses']:
        if mass['kind'] == 'hall':
            box = mass['box']
            frame = placement(mass['center'], 0, box['forward'])
            for sign in (-1, 1):
                for t in np.linspace(-1, 1, 12):
                    anchor(frame @ Vector((box['b'] * sign, box['a'] * t, 0)), .72)
                    anchor(frame @ Vector((box['b'] * t, box['a'] * sign, 0)), .72)
        elif mass['kind'] == 'hedge':
            for pt in mass['outline'][::2]:
                anchor(bl(pt), .72, .7)
    for p in scene['walls']:
        steps = math.ceil(p['length'])
        for j in range(steps + 1):
            anchor(bl(p['at']) + bl(p['forward']) * (p['length'] * (j / steps - .5)), p['thickness'] * .59)
    for gate in scene['gates']:
        for sign in (-1, 1):
            anchor(bl(gate['at']) + bl(gate['forward']) * (gate['span'] * .5 * sign), .74)
    return shade


def surface_masks(terrain, scene, paint):
    # Store navigation-grade path and shore masks on the welded vertices.
    # Their precision is independent of the light export's image size.
    me = terrain.data
    xyz = np.empty(len(me.vertices)*3, dtype=np.float32)
    me.vertices.foreach_get('co', xyz)
    xyz = xyz.reshape(-1,3)[:, [0,2,1]]
    xyz[:,2] *= -1
    rgb = np.zeros_like(xyz)
    n = paint.shape[1]
    dominant = abs(xyz).argmax(axis=1)
    for f, frame in enumerate(FACES):
        normal, u, v = map(np.array, frame)
        take = (dominant == f//2) & (xyz[:,f//2] * normal[f//2] > 0)
        points = xyz[take]
        xy = (points @ np.stack([u,v], axis=1)) / (points @ normal)[:,None]
        # Coarse corners sit between four cells. Refined vertices land
        # on cell centres and take the exact mask from that cell.
        uv = (xy+1)*n*.5-.5
        i,j = np.floor(uv).astype(np.int32).T
        a,b = (uv - np.floor(uv)).T
        field = sum(paint[f,np.clip(j+dj,0,n-1),np.clip(i+di,0,n-1)] *
                    ((a if di else 1-a)*(b if dj else 1-b))[:,None]
                    for di,dj in [(0,0),(1,0),(0,1),(1,1)])
        rgb[take,0] = np.maximum(field[:,1],field[:,0] if f==4 else 0.)
        # Signed distance in green. Trails and sand occupy opposite halves.
        trail = field[:,0] if f != 4 else 0.
        rgb[take,1] = .5 + .5 * (field[:,2] - trail)
        rgb[take,2] = np.clip(field[:,4]*.83+field[:,3]*.33,0,1)
    # Paint the ramps into the actual terrain. A second mesh here would
    # either float between elevation samples or fight the ground for depth.
    points = xyz * (scene['radius'] / np.linalg.norm(xyz, axis=1))[:,None]
    for ramp in scene['ramps']:
        a, b = [unit(ramp[k]) * scene['radius'] for k in ('a', 'b')]
        length = np.linalg.norm(b - a)
        along = (b - a) / length
        mid = (a + b) * .5
        side = np.cross(mid / np.linalg.norm(mid), along)
        sub = np.sum((points - mid)**2, axis=1) < (length*.5 + ramp['width'])**2
        offset = points[sub] - mid
        edge = np.maximum(np.abs(offset @ side) - ramp['width']*.5,
                          np.abs(offset @ along) - length*.5)
        rgb[sub,0] = np.maximum(rgb[sub,0], np.clip(.52 - edge, 0, 1))
    rgb[:,2] = np.maximum(rgb[:,2] * .64, contact_shade(me, scene))
    for layer in ('regionA', 'regionB'):
        me.color_attributes.remove(me.color_attributes[layer])
    paint_attribute(me, 'PavingShoreCover', rgb)


def build_water(scene, heights):
    R = scene['radius']
    level = scene['waterLevel']
    M = scene['terrain']['meshCellsPerFace']
    verts = []
    faces = []
    index = {}
    depth = []
    for f in range(6):
        h = heights[f]
        wet = (h[:-1, :-1] < level) | (h[1:, :-1] < level) | (h[:-1, 1:] < level) | (h[1:, 1:] < level)
        if not wet.any():
            continue
        d = face_dirs(f, M) * (R + level)
        bs, as_ = np.nonzero(wet)
        for b, a in zip(bs.tolist(), as_.tolist()):
            quad = []
            for (aa, bb) in ((a, b), (a + 1, b), (a + 1, b + 1), (a, b + 1)):
                k = (f, aa, bb)
                if k not in index:
                    p = d[bb, aa]
                    index[k] = len(verts)
                    # Keep dry samples signed until interpolation at the shoreline.
                    depth.append((np.clip(.25+(level-h[bb,aa])*.375,0,1),0.,0.))
                    verts.append((p[0], -p[2], p[1]))
                quad.append(index[k])
            faces.append(quad)
    me = bpy.data.meshes.new('Water')
    me.from_pydata(verts, [], faces)
    for poly in me.polygons:
        poly.use_smooth = True
    paint_attribute(me, 'WaterDepth', depth)
    mat = bpy.data.materials.new('Water')
    G = Nodes(mat)
    out = G.new('ShaderNodeOutputMaterial')
    bsdf = G.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = (*srgb('#2f7f9a'), 1)
    bsdf.inputs['Roughness'].default_value = 0.08
    bsdf.inputs['Alpha'].default_value = 0.72
    bsdf.inputs['Emission Color'].default_value = (*srgb('#1d5a70'), 1)
    bsdf.inputs['Emission Strength'].default_value = 0.15
    G.link(bsdf.outputs[0], out.inputs[0])
    mat.blend_method = 'BLEND'
    me.materials.append(mat)
    obj = bpy.data.objects.new('Water', me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


# ---- materials -------------------------------------------------------------------

PALETTE = {
    'Slate': ('#3d5573', 0.0, 0.75),
    'SlateDark': ('#26364d', 0.0, 0.8),
    'Limestone': ('#d9ccad', 0.0, 0.85),
    'LimestoneDark': ('#b3a584', 0.0, 0.9),
    'Gold': ('#e1a953', 0.28, 0.38),
    'GoldLight': ('#ffde88', 0.19, 0.33),
    'RoofEdge': ('#5682a3', 0.14, 0.54),
    'Enamel': ('#139a9d', 0.08, 0.26),
    'Flagstone': ('#dbd3bc', 0.0, 0.72),
    'Bronze': ('#8c5a2e', 0.6, 0.45),
    'Obsidian': ('#171a26', 0.2, 0.3),
    'Bark': ('#5b4331', 0.0, 0.9),
    'Cypress': ('#28462a', 0.0, 0.85),
    'CypressLight': ('#36603a', 0.0, 0.85),
    'Olive': ('#5d7a38', 0.0, 0.85),
    'BushLeaf': ('#6dbb3c', 0.0, 0.7),
    'BushTop': ('#9fdc58', 0.0, 0.7),
    'Undergrowth': ('#1f3a1e', 0.0, 0.9),
    'Fern': ('#3f6e2c', 0.0, 0.85),
    'Grass': ('#86a043', 0.0, 0.9),
    'TallGrass': ('#c9ad5e', 0.0, 0.9),
    'Reed': ('#8f9447', 0.0, 0.9),
    'Lily': ('#3e7d3a', 0.0, 0.6),
    'FlowerBlue': ('#6aa6ff', 0.0, 0.6),
    'FlowerWhite': ('#f1ead6', 0.0, 0.6),
    'FlowerGold': ('#f0c84a', 0.0, 0.6),
    'Rock': ('#5b6873', 0.0, 0.85),
    'RockLight': ('#7f8c94', 0.0, 0.85),
    'Moss': ('#56723a', 0.0, 0.9),
    'Banner': ('#2a4fa8', 0.0, 0.7),
    'Hedge': ('#2e5a2b', 0.0, 0.9),
}
GLOW = {
    'Amber': ('#ffb347', 1.68),
    'Crystal': ('#51e4ff', 1.38),
    'PadGlow': ('#39a7d2', 0.86),
    'Rune': ('#58b8ff', 4.0),
    'Fruit': ('#47d6d3', 0.79),
}
_mats = {}


def material(name, tex=None):
    if name in _mats:
        return _mats[name]
    mat = bpy.data.materials.new(name)
    G = Nodes(mat)
    out = G.new('ShaderNodeOutputMaterial')
    bsdf = G.new('ShaderNodeBsdfPrincipled')
    G.link(bsdf.outputs[0], out.inputs[0])
    if name in PALETTE:
        c, metal, rough = PALETTE[name]
        bsdf.inputs['Base Color'].default_value = (*srgb(c), 1)
        bsdf.inputs['Metallic'].default_value = metal
        bsdf.inputs['Roughness'].default_value = rough
    elif name in GLOW:
        c, k = GLOW[name]
        bsdf.inputs['Base Color'].default_value = (*srgb(c), 1)
        bsdf.inputs['Emission Color'].default_value = (*srgb(c), 1)
        bsdf.inputs['Emission Strength'].default_value = k
    elif name == 'Facade' and tex is not None:
        im = G.image(tex['facade'], G.new('ShaderNodeUVMap', uv_map='UVMap').outputs[0])
        G.link(im.outputs['Color'], bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value = 0.7
    _mats[name] = mat
    return mat


# ---- mesh building ----------------------------------------------------------------


class Mesh:
    """A small bmesh builder: primitives with a material each."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.slots = []

    def slot(self, mat):
        if mat not in self.slots:
            self.slots.append(mat)
        return self.slots.index(mat)

    def _faces(self, faces, mat):
        k = self.slot(mat)
        for f in faces:
            f.material_index = k
            f.smooth = False

    def lathe(self, profile, sides, mat, center=(0, 0, 0), twist=0.0, jitter=0.0, seed=0, cap=True, scale_xy=(1, 1)):
        """Revolves (radius, z) pairs; radius 0 closes a pole."""
        rng = np.random.default_rng(seed)
        rings = []
        cx, cy, cz = center
        for k, (r, z) in enumerate(profile):
            if r <= 1e-6:
                rings.append([self.bm.verts.new((cx, cy, cz + z))])
                continue
            ring = []
            for s in range(sides):
                a = 2 * math.pi * s / sides + twist * k
                rr = r * (1 + (rng.uniform(-jitter, jitter) if jitter else 0))
                ring.append(self.bm.verts.new((cx + rr * math.cos(a) * scale_xy[0], cy + rr * math.sin(a) * scale_xy[1], cz + z)))
            rings.append(ring)
        faces = []
        for a, b in zip(rings, rings[1:]):
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                for s in range(sides):
                    faces.append(self.bm.faces.new((a[0], b[s], b[(s + 1) % sides])))
            elif len(b) == 1:
                for s in range(sides):
                    faces.append(self.bm.faces.new((a[s], b[0], a[(s + 1) % sides])))
            else:
                for s in range(sides):
                    faces.append(self.bm.faces.new((a[s], b[s], b[(s + 1) % sides], a[(s + 1) % sides])))
        if cap:
            if len(rings[0]) > 1:
                faces.append(self.bm.faces.new(list(reversed(rings[0]))))
            if len(rings[-1]) > 1:
                faces.append(self.bm.faces.new(rings[-1]))
        self._faces(faces, mat)
        return faces

    def box(self, x0, x1, y0, y1, z0, z1, mat, uv_scale=None):
        r = bmesh.ops.create_cube(self.bm, size=1.0)
        vs = r['verts']
        for v in vs:
            v.co = Vector((
                x0 if v.co.x < 0 else x1,
                y0 if v.co.y < 0 else y1,
                z0 if v.co.z < 0 else z1,
            ))
        faces = list({f for v in vs for f in v.link_faces})
        self._faces(faces, mat)
        if uv_scale:
            for f in faces:
                nrm = f.normal
                for loop in f.loops:
                    co = loop.vert.co
                    if abs(nrm.z) > 0.7:
                        u, v = co.x, co.y
                    elif abs(nrm.x) > abs(nrm.y):
                        u, v = co.y, co.z
                    else:
                        u, v = co.x, co.z
                    loop[self.uv].uv = (u / uv_scale[0], v / uv_scale[1])
        return faces

    def blob(self, center, radius, mat, subdiv=1, squash=1.0, jitter=0.0, seed=0):
        r = bmesh.ops.create_icosphere(self.bm, subdivisions=subdiv, radius=1.0)
        rng = np.random.default_rng(seed)
        for v in r['verts']:
            k = 1 + (rng.uniform(-jitter, jitter) if jitter else 0)
            v.co = Vector((center[0] + v.co.x * radius[0] * k, center[1] + v.co.y * radius[1] * k, center[2] + v.co.z * radius[2] * k * squash))
        faces = list({f for v in r['verts'] for f in v.link_faces})
        self._faces(faces, mat)
        return faces

    def blade(self, base, top_offset, width, mat):
        b, d = Vector(base), Vector(top_offset)
        across = Vector((-d.y, d.x, 0)).normalized() * width
        bend = Vector((d.x * .31, d.y * .31, d.z * .63))
        spine = [b - across, b + across, b + bend + across * .76, b + d, b + bend - across * .76]
        v = [self.bm.verts.new(p) for p in spine]
        self._faces([self.bm.faces.new((v[0], v[1], v[2], v[4])),
                     self.bm.faces.new((v[2], v[3], v[4]))], mat)
        return b + d

    def finish(self, smooth=False, closed=False):
        if closed:
            assert all(e.is_manifold for e in self.bm.edges), ('open edge', self.name)
            assert all(f.calc_area() > 1e-9 for f in self.bm.faces), ('empty face', self.name)
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.slots:
            me.materials.append(material(m))
        if smooth:
            for p in me.polygons:
                p.use_smooth = True
        return me


def tuft_mesh(name, seed, mat, blades=6, height=0.5, spread=0.25, width=0.05, heads=None):
    m = Mesh(name)
    rng = np.random.default_rng(seed)
    for k in range(blades):
        a = rng.uniform(0, 2 * math.pi)
        d = rng.uniform(0, spread * 0.4)
        base = (d * math.cos(a), d * math.sin(a), -0.02)
        top = (spread * math.cos(a), spread * math.sin(a), height * rng.uniform(0.7, 1.1))
        tip = m.blade(base, top, width, mat)
        if heads == 'Bark':
            m.lathe([(.033, -.09), (.045, .045), (.022, .152)], 4, heads, center=tip, cap=True)
        elif heads:
            core = m.bm.verts.new(tip)
            petals = [m.bm.verts.new(tip + botany.radial(a + i * math.pi / 5) * (.095 if i % 2 else .044)
                                     + Vector((0, 0, .057 if i % 2 else .025))) for i in range(10)]
            m._faces([m.bm.faces.new((core, petals[i-1], petals[i])) for i in range(10)], heads)
    return m.finish()


def pad_mesh():
    m = Mesh('pad')
    m.lathe([(1.6, -0.15), (1.6, 0.1), (1.45, 0.14)], 20, 'Gold')
    m.lathe([(1.45, 0.11), (0.0, 0.12)], 20, 'PadGlow')
    for k in range(3):
        y = -0.6 + 0.55 * k
        vs = [(-0.55, y), (0.0, y + 0.45), (0.55, y), (0.4, y - 0.12), (0.0, y + 0.25), (-0.4, y - 0.12)]
        bv = [m.bm.verts.new((x, yy, 0.14)) for (x, yy) in vs]
        f = m.bm.faces.new(bv)
        m._faces([f], 'Amber')
    return m.finish()


def tower_mesh():
    m = Mesh('tower_ruin')
    m.lathe([(2.6, -0.4), (2.4, 4.0)], 10, 'Slate', jitter=0.03)
    m.lathe([(2.45, 4.0), (2.45, 4.35)], 10, 'Gold')
    m.lathe([(2.3, 4.35), (2.2, 8.0)], 10, 'Slate', jitter=0.08, seed=3)
    m.lathe([(2.2, 8.0), (1.6, 9.0)], 10, 'SlateDark', jitter=0.25, seed=5, cap=True)
    return m.finish()


def statue_mesh():
    m = Mesh('statue')
    m.box(-1.1, 1.1, -1.1, 1.1, -0.3, 1.0, 'Limestone')
    m.box(-0.95, 0.95, -0.95, 0.95, 1.0, 1.15, 'Gold')
    m.lathe([(0.45, 1.15), (0.55, 2.4), (0.3, 3.0), (0.0, 3.2)], 6, 'Bronze')
    m.blob((0, 0, 3.35), (0.28, 0.28, 0.3), 'Bronze', subdiv=1)
    return m.finish()


def brazier_mesh():
    m = Mesh('brazier')
    m.lathe([(0.45, 0.0), (0.18, 0.2), (0.12, 1.1), (0.55, 1.35), (0.6, 1.55)], 8, 'Bronze')
    m.lathe([(0.0, 1.4), (0.35, 1.6), (0.0, 2.2)], 6, 'Amber')
    return m.finish()


def camp_ring_mesh():
    m = Mesh('camp_ring')
    m.lathe([(0.0, -0.1), (0.5, 0.2), (0.4, 0.45), (0.0, 0.5)], 6, 'Rock')
    m.lathe([(0.0, 0.4), (0.3, 0.7), (0.0, 1.2)], 4, 'Amber')
    return m.finish()


def pebbles_mesh(seed, mat='Rock'):
    m = Mesh(f'pebbles_{seed}')
    rng = np.random.default_rng(seed)
    for k in range(5):
        a = rng.uniform(0, 2 * math.pi)
        d = rng.uniform(0, 0.6)
        r = rng.uniform(0.12, 0.28)
        m.blob((d * math.cos(a), d * math.sin(a), 0.0), (r, r * 0.8, r * 0.55), mat, subdiv=1, jitter=0.2, seed=seed + k)
    return m.finish()


def undergrowth_mesh(seed):
    m = Mesh(f'undergrowth_{seed}')
    rng = np.random.default_rng(seed)
    for k in range(4):
        a = rng.uniform(0, 2 * math.pi)
        d = rng.uniform(0, 0.8)
        m.blob((d * math.cos(a), d * math.sin(a), 0.3), (0.9, 0.9, 0.6), 'Undergrowth', subdiv=1, jitter=0.15, seed=seed + k)
    return m.finish()


class Library:
    """One mesh per prop kind and variant, built on first use."""

    def __init__(self):
        self.meshes = {}

    def get(self, kind, variant=0):
        v = variant % 3
        key = f'{kind}:{v}'
        if key in self.meshes:
            return self.meshes[key]
        me = self.build(kind, v)
        self.meshes[key] = me
        return me

    def build(self, kind, v):
        if kind in ('cypress',):
            return botany.cypress(Mesh(f'cypress_{v}'), 11 + v, False, 'Cypress' if v != 2 else 'CypressLight')
        if kind == 'cypress_fruit':
            return botany.cypress(Mesh(f'cypress_fruit_{v}'), 21 + v, True, 'Cypress')
        if kind == 'elder_cypress':
            return botany.cypress(Mesh('elder_cypress'), 31, True, 'CypressLight')
        if kind == 'round_tree':
            return botany.orchard_tree(Mesh(f'round_tree_{v}'), 41 + v)
        if kind in ('rock', 'boulder', 'border_rock', 'rubble_stone'):
            tall = {'rock': 1.0, 'boulder': 0.9, 'border_rock': 1.3, 'rubble_stone': 0.7}[kind]
            mat = 'LimestoneDark' if kind == 'rubble_stone' else 'Rock'
            return stonework.outcrop(Mesh(f'{kind}_{v}'), 51 + v * 7 + len(kind), tall, mat)
        if kind == 'bush':
            return botany.bush(Mesh(f'bush_{v}'), 61 + v)
        if kind == 'grass':
            return tuft_mesh(f'grass_{v}', 71 + v, 'Grass', blades=7, height=0.45, spread=0.22)
        if kind == 'tallgrass':
            return tuft_mesh(f'tallgrass_{v}', 81 + v, 'TallGrass', blades=9, height=0.85, spread=0.3, width=0.04)
        if kind == 'flowers':
            heads = ['FlowerBlue', 'FlowerWhite', 'FlowerGold'][v]
            return tuft_mesh(f'flowers_{v}', 91 + v, 'Grass', blades=6, height=0.4, spread=0.2, heads=heads)
        if kind == 'fern':
            return tuft_mesh(f'fern_{v}', 101 + v, 'Fern', blades=8, height=0.35, spread=0.6, width=0.12)
        if kind == 'reeds':
            return tuft_mesh(f'reeds_{v}', 111 + v, 'Reed', blades=9, height=1.3, spread=0.15, width=0.03, heads='Bark')
        if kind == 'lily':
            return botany.lily(Mesh('lily'))
        if kind == 'pebbles':
            return pebbles_mesh(121 + v)
        if kind == 'undergrowth':
            return undergrowth_mesh(131 + v)
        if kind == 'pillar':
            return stonework.pillar(Mesh(f'pillar_{v}'),False,v,'Limestone' if v != 1 else 'LimestoneDark')
        if kind == 'pillar_broken':
            return stonework.pillar(Mesh(f'pillar_broken_{v}'),True,v,'Limestone')
        if kind == 'menhir':
            return stonework.marker(Mesh('menhir'), False)
        if kind == 'wall':
            return stonework.wall(Mesh('wall'),False)
        if kind == 'wall_low':
            return stonework.wall(Mesh('wall_low'),True)
        if kind == 'spire':
            return stonework.spire(Mesh('spire'))
        if kind == 'monolith':
            return stonework.marker(Mesh('monolith'),True)
        if kind == 'beacon':
            return stonework.beacon(Mesh('beacon'))
        if kind == 'pad':
            return pad_mesh()
        if kind == 'gate_arch':
            return stonework.gate(Mesh('gate_arch'))
        if kind == 'shrine':
            return stonework.shrine(Mesh('shrine'))
        if kind == 'tower_ruin':
            return tower_mesh()
        if kind == 'statue':
            return statue_mesh()
        if kind == 'brazier':
            return brazier_mesh()
        if kind == 'banner':
            return stonework.banner(Mesh('banner'))
        if kind == 'cache_plinth':
            return stonework.cache(Mesh('cache_plinth'), False)
        if kind == 'cache_plinth_gold':
            return stonework.cache(Mesh('cache_plinth_gold'), True)
        if kind == 'camp_ring':
            return camp_ring_mesh()
        if kind == 'cliff_rock':
            return stonework.outcrop(Mesh(f'cliff_rock_{v}'), 151 + v, 1, 'Rock', cliff=True)
        raise KeyError(kind)


# ---- placing the props ----------------------------------------------------------


class Placer:
    def __init__(self, lib):
        self.lib = lib
        self.collections = {}
        self.count = 0

    def put(self, kind, variant, matrix, group=None):
        me = self.lib.get(kind, variant)
        name = group or kind
        coll = self.collections.get(name)
        if coll is None:
            coll = bpy.data.collections.new(f'props_{name}')
            bpy.context.scene.collection.children.link(coll)
            self.collections[name] = coll
        obj = bpy.data.objects.new(f'{kind}', me)
        obj.matrix_world = matrix
        coll.objects.link(obj)
        self.count += 1
        return obj


def S(x, y, z):
    return Matrix.Diagonal((x, y, z, 1.0))


TREE_HEIGHT = 7.5


def place_props(scene, lib, heights):
    P = Placer(lib)
    level = scene['waterLevel']
    for p in scene['props']:
        k = p['kind']
        v = p.get('variant', 0)
        fwd = p.get('forward')
        base = placement(p['at'], p['h'], fwd)
        s = p.get('scale', 1)
        if k in ('cypress', 'cypress_fruit', 'round_tree'):
            hgt = p.get('height')
            zs = (hgt / TREE_HEIGHT) if hgt and k != 'round_tree' else s
            P.put(k, v, base @ S(s, s, zs if p.get('blocks') else s))
        elif k == 'elder_cypress':
            P.put(k, 0, base @ S(2.1, 2.1, 2.3))
        elif k in ('rock', 'boulder', 'border_rock', 'menhir'):
            if p.get('blocks'):
                r = p['r']
                hgt = p['height']
                if k == 'menhir':
                    P.put(k, v, base @ S(r / 0.75, r / 0.75, hgt / 4.6))
                else:
                    P.put(k, v, base @ S(r * 1.05, r * 1.05, hgt))
            else:
                P.put(k, v, base @ S(s, s, s * 0.8))
        elif k in ('pillar', 'pillar_broken'):
            r = p['r']
            P.put(k, v, base @ S(r / 0.82, r / 0.82, p['height']))
        elif k in ('spire', 'monolith', 'beacon', 'tower_ruin', 'statue', 'brazier'):
            P.put(k, 0, base)
        elif k == 'lily':
            P.put(k, v, placement(p['at'], level + 0.02, fwd) @ S(s, s, 1))
        elif k == 'banner':
            P.put(k, v, base)
        elif k in ('rubble_stone',):
            P.put(k, v, base @ S(s, s, s * 0.7))
        else:
            P.put(k, v, base @ S(s, s, s))
    for w in scene['walls']:
        m = placement(w['at'], w['h'], w['forward'])
        P.put(w['kind'], 0, m @ S(w['thickness'], w['length'], w['height']))
    for g in scene['gates']:
        P.put('gate_arch', 0, placement(g['at'], g['h'], g['forward']))
    for sh in scene['shrines']:
        P.put('shrine', 0, placement(sh['at'], sh['h'], sh['forward']))
    for pad in scene['pads']:
        P.put('pad', 0, placement(pad['at'], pad['h'], pad['forward']))
    for c in scene['caches']:
        P.put('cache_plinth_gold' if c['golden'] else 'cache_plinth', 0, placement(c['at'], c['h']))
    for c in scene['camps']:
        center = placement(c['at'], c['h'])
        P.put('camp_ring', 0, center)
        for k in range(12):
            q = (center @ (botany.radial(math.tau * k / 12) * 7.2)).normalized()
            direction = (q.x, q.z, -q.y)
            point = tuple(a * scene['radius'] for a in direction)
            base = placement(point, sample_height(heights, scene, direction) - .035, yaw=k * 2.4)
            P.put('rock', k, base @ S(.46, .344, .315))
    # The arena circles are in the paving shader, on the sphere itself.
    for b in scene['bushes']:
        r = b['r']
        P.put('bush', b.get('variant', 0), placement(b['at'], b['h'] - 0.1, None, yaw=r * 7.0) @ S(r, r, 1.0 + 0.12 * r))
    log(f'placed {P.count} props in {len(P.collections)} kinds')
    return P


# ---- unique pieces: halls, hedges, bridges, ramps, cliff dressing ---------------


def sample_height(heights, scene, d):
    """Bilinear ground height of the render terrain at sim direction d."""
    M = scene['terrain']['meshCellsPerFace']
    x, y, z = d
    ax, ay, az = abs(x), abs(y), abs(z)
    if ax >= ay and ax >= az:
        f = 0 if x >= 0 else 1
    elif ay >= az:
        f = 2 if y >= 0 else 3
    else:
        f = 4 if z >= 0 else 5
    N, U, V = (np.array(a) for a in FACES[f])
    dv = np.array(d)
    pn = dv @ N
    u = (dv @ U) / pn
    v = (dv @ V) / pn
    fa = (u + 1) / 2 * M
    fb = (v + 1) / 2 * M
    a0 = min(M - 1, max(0, int(math.floor(fa))))
    b0 = min(M - 1, max(0, int(math.floor(fb))))
    ta = min(1, max(0, fa - a0))
    tb = min(1, max(0, fb - b0))
    h = heights[f]
    return float((h[b0, a0] * (1 - ta) + h[b0, a0 + 1] * ta) * (1 - tb) + (h[b0 + 1, a0] * (1 - ta) + h[b0 + 1, a0 + 1] * ta) * tb)


def unit(p):
    v = np.array([p['x'], p['y'], p['z']], dtype=np.float64)
    return v / np.linalg.norm(v)


def slerp_np(a, b, t):
    om = math.acos(max(-1.0, min(1.0, float(a @ b))))
    if om < 1e-9:
        return a
    return (math.sin((1 - t) * om) * a + math.sin(t * om) * b) / math.sin(om)


def to_bl_point(d, radius):
    return Vector((d[0] * radius, -d[2] * radius, d[1] * radius))


def build_unique(scene, heights):
    R = scene['radius']
    objs = []
    # Keep the original solid footprints, with recessed bays on every side.
    for m in scene['masses']:
        if m['kind'] != 'hall':
            continue
        b = m['box']
        mesh = Mesh('hall')
        a, w, hh = b['a'], b['b'], m['height']
        me = stonework.hall(mesh, w, a, hh)
        o = bpy.data.objects.new('hall', me)
        o.matrix_world = placement(m['center'], m['h'], b['forward'])
        bpy.context.scene.collection.objects.link(o)
        objs.append(o)
    # Hedges: their outline, raised.
    for m in scene['masses']:
        if m['kind'] != 'hedge':
            continue
        bm = bmesh.new()
        ring_lo, ring_hi = [], []
        for q in m['outline']:
            d = unit(q)
            ring_lo.append(bm.verts.new(to_bl_point(d, R + q['h'] - 0.3)))
            ring_hi.append(bm.verts.new(to_bl_point(d, R + q['h'] + m['height'])))
        n = len(ring_lo)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((ring_lo[i], ring_lo[j], ring_hi[j], ring_hi[i]))
        bm.faces.new(ring_hi)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new('hedge')
        bm.to_mesh(me)
        bm.free()
        me.materials.append(material('Hedge'))
        o = bpy.data.objects.new('hedge', me)
        bpy.context.scene.collection.objects.link(o)
        objs.append(o)
    # All cross sections, bearings and finials share a great-circle frame.
    checks = bearings = 0

    def ground(n):
        return sample_height(heights, scene, (n.x, n.z, -n.y))

    for name in ('bridges', 'ramps'):
        for index, span in enumerate(scene[name]):
            a, b = [bl(span[k]).normalized() for k in ('a', 'b')]
            key = f'{name[:-1]}_{index}'
            me, posts, ends = stonework.crossing(Mesh(key), R, a, b, span, ground)
            bearings += posts
            checks += ends
            obj = bpy.data.objects.new(key, me)
            bpy.context.scene.collection.objects.link(obj)
            objs.append(obj)
    log('Crossings', len(scene['bridges']), 'bridges', len(scene['ramps']), 'ramps',
        bearings, 'bearings', checks, 'contacts')
    return objs


def place_cliff_rocks(scene, heights, P):
    """Rock slabs along every plateau rim, off the ramps."""
    R = scene['radius']
    ramps = [(unit(r['a']), unit(r['b']), r['width']) for r in scene['ramps']]
    for c in scene['cliffs']:
        center = unit(c['center'])
        pts = c['outline']
        for k in range(0, len(pts), 2):
            q = pts[k]
            d = unit(q)
            near_ramp = False
            for (A, B, w) in ramps:
                m = slerp_np(A, B, 0.5)
                if R * math.acos(max(-1, min(1, float(m @ d)))) < w / 2 + 6.5:
                    near_ramp = True
            if near_ramp:
                continue
            out = d - center
            out = out - d * float(out @ d)
            out /= np.linalg.norm(out)
            outside = d + out * (1.4 / R)
            outside /= np.linalg.norm(outside)
            low = sample_height(heights, scene, outside)
            top = c['top']
            hgt = max(1.0, top - low + 0.35)
            fwd = {'x': float(out[0]), 'y': float(out[1]), 'z': float(out[2])}
            at = {'x': d[0] * R, 'y': d[1] * R, 'z': d[2] * R}
            m = placement(at, low - 0.2, fwd)
            P.put('cliff_rock', k, m @ S(1.5, 1.2, hgt))


# ---- previews --------------------------------------------------------------------


def preview_world():
    world = bpy.data.worlds.new('Space')
    bpy.context.scene.world = world
    G = Nodes(world)
    out = G.new('ShaderNodeOutputWorld')
    bg = G.new('ShaderNodeBackground')
    coord = G.new('ShaderNodeTexCoord').outputs['Generated']
    stars = G.voronoi(coord, 900.0)
    star = G.math('LESS_THAN', stars, 0.035)
    neb = G.noise(coord, 3.0, 6, 0.6)
    sky = G.mix(G.rgb('#03050c'), G.rgb('#0d1630'), G.smooth(neb, 0.45, 0.8))
    col = G.mix(sky, G.rgb('#ffffff'), G.math('MULTIPLY', star, 0.9))
    G.link(col, bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0
    G.link(bg.outputs[0], out.inputs[0])
    # A soft fill so the night side still reads.
    return world


def add_sun(direction, strength=4.0, color='#fff1d6', name='Sun'):
    d = Vector(direction).normalized()
    light = bpy.data.lights.new(name, 'SUN')
    light.energy = strength
    light.color = srgb(color)
    light.angle = math.radians(2.5)
    obj = bpy.data.objects.new(name, light)
    obj.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(obj)
    return obj


def camera_at(name, eye, target, up=None, lens=35):
    cam = bpy.data.cameras.new(name)
    cam.lens = lens
    cam.clip_start = 0.5
    cam.clip_end = 2000
    obj = bpy.data.objects.new(name, cam)
    bpy.context.scene.collection.objects.link(obj)
    eye = Vector(eye)
    fwd = (Vector(target) - eye).normalized()
    up = Vector(up) if up is not None else Vector((0, 0, 1))
    right = fwd.cross(up).normalized()
    true_up = right.cross(fwd).normalized()
    m = Matrix((
        (right.x, true_up.x, -fwd.x, eye.x),
        (right.y, true_up.y, -fwd.y, eye.y),
        (right.z, true_up.z, -fwd.z, eye.z),
        (0, 0, 0, 1),
    ))
    obj.matrix_world = m
    return obj


def game_view(scene, heights_fn, at, heading, name):
    """The in-game camera: 18 m above the ground, looking down at 55
    degrees along `heading` (a sim tangent at `at`)."""
    p = bl(at).normalized()
    t = bl(heading)
    t = (t - p * t.dot(p)).normalized()
    R = scene['radius']
    ground = R + heights_fn(at)
    target = p * ground
    back = 18 / math.tan(math.radians(55))
    eye = target + p * 18 - t * back
    cam = camera_at(name, eye, target, up=p, lens=24 * math.tan(math.radians(25)) / math.tan(math.radians(25)) * 1.0)
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.sensor_height = 24
    cam.data.lens = 12 / math.tan(math.radians(25))
    return cam


# The build box also serves the game: Cycles stays on a few threads.
RENDER_THREADS = 3


def limit_threads():
    sc = bpy.context.scene
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = RENDER_THREADS


def render(path, cam, samples, res=(960, 540)):
    sc = bpy.context.scene
    limit_threads()
    sc.camera = cam
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.cycles.transparent_max_bounces = 6
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    log(f'rendered {os.path.basename(path)} in {time.time() - t0:.1f} s')


def export_glb(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.scene.objects:
        o.select_set(o.type == 'MESH')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_yup=True,
        use_selection=True,
        export_cameras=False,
        export_lights=False,
        export_vertex_color='ACTIVE',
        export_image_format='WEBP',
        export_materials='EXPORT',
        export_apply=False,
    )


def gltf_transform(*argv):
    import subprocess
    env = dict(os.environ)
    env['PATH'] = '/opt/node22/bin:' + env.get('PATH', '')
    exe = env.get('GLTF_TRANSFORM')
    cmd = [exe, *argv] if exe else ['pnpm', 'dlx', '@gltf-transform/cli@4.5.1', *argv]
    r = subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f'gltf-transform {argv[0]} failed: {r.stderr[-2000:]}')


def compress(raw, out_full, out_light):
    """GPU instances for the repeated props, WebP textures, meshopt
    geometry; the light model caps every texture at 384 pixels."""
    a = os.path.join(BUILD_DIR, 'instanced.glb')
    b = os.path.join(BUILD_DIR, 'webp.glb')
    gltf_transform('instance', raw, a, '--min', '2')
    gltf_transform('webp', a, b, '--quality', '78')
    gltf_transform('meshopt', b, out_full, '--level', 'medium')
    c = os.path.join(BUILD_DIR, 'light-resized.glb')
    d = os.path.join(BUILD_DIR, 'light-webp.glb')
    gltf_transform('resize', a, c, '--width', '384', '--height', '384')
    gltf_transform('webp', c, d, '--quality', '75')
    gltf_transform('meshopt', d, out_light, '--level', 'medium')
    for f in (a, b, c, d):
        os.remove(f)


def main():
    opts = args()
    t_start = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene, heights, paint, nav, digest = load_scene()
    log('scene', digest, 'props', len(scene['props']))
    scene = clear_foundations(scene)
    tex = tile_textures()
    terrain = bake_ground(scene, heights, paint, digest, tex, opts['bake'])
    relief.fit(terrain, scene, nav, FACES, log)
    surface_masks(terrain, scene, paint)
    build_water(scene, heights)
    lib = Library()
    P = place_props(scene, lib, heights)
    place_cliff_rocks(scene, heights, P)
    build_unique(scene, heights)
    log(f'model built at {time.time() - t_start:.1f} s, {len(lib.meshes)} prop meshes, {P.count} placements')
    if '--save-scene' in sys.argv:
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(SCENE_JSON), 'Wanderseed.blend'), compress=True)
    if opts['export']:
        raw = os.path.join(BUILD_DIR, 'planet-raw.glb')
        export_glb(raw)
        log(f'exported raw {os.path.getsize(raw) / 1e6:.1f} MB at {time.time() - t_start:.1f} s')
        out_dir = os.environ.get('PLANET_OUT', OUT_DIR)
        os.makedirs(out_dir, exist_ok=True)
        full = os.path.join(out_dir, 'planet.glb')
        light = os.path.join(out_dir, 'planet-light.glb')
        compress(raw, full, light)
        log(f'planet.glb {os.path.getsize(full) / 1e6:.2f} MB, planet-light.glb {os.path.getsize(light) / 1e6:.2f} MB at {time.time() - t_start:.1f} s')
    if opts['previews']:
        render_previews(scene, heights, opts)
    log(f'done in {time.time() - t_start:.1f} s')


def render_previews(scene, heights, opts):
    os.makedirs(opts['previews'], exist_ok=True)
    preview_world()
    sides = {
        'globe_lakes': (0.25, 0.4, 1.0),
        'globe_ruins': (1.0, 0.4, -0.25),
        'globe_cliffs': (-0.25, -0.35, -1.0),
        'globe_groves': (-1.0, -0.35, 0.25),
    }
    want = opts['views']
    for name, d in sides.items():
        if want not in ('all', 'globe', name):
            continue
        dv = np.array(d, dtype=np.float64)
        dv /= np.linalg.norm(dv)
        eye = bl(tuple(dv * 430))
        cam = camera_at(name, eye, (0, 0, 0), up=(0, 0, 1), lens=50)
        key = dv + np.array([0.3, 0.45, 0.2])
        sun = add_sun(bl(tuple(key / np.linalg.norm(key))), 4.2)
        fill = add_sun(bl(tuple(-key / np.linalg.norm(key))), 1.4, '#8fa8ff', 'Fill')
        render(os.path.join(opts['previews'], f'{name}.png'), cam, opts['samples'])
        bpy.data.objects.remove(sun)
        bpy.data.objects.remove(fill)
    R = scene['radius']
    arenas = {a['id']: a for a in scene['arenas']}

    def pnt(d):
        return {'x': float(d[0]) * R, 'y': float(d[1]) * R, 'z': float(d[2]) * R}

    def offset(at, toward, meters):
        a = unit(at)
        b = unit(toward)
        return slerp_np(a, b, meters / (R * math.acos(max(-1, min(1, float(a @ b))))))

    views = []
    north = {'x': 0, 'y': R, 'z': 0}
    w = arenas['warden']['at']
    views.append(('view_sanctuary', pnt(offset(w, north, 4)), north))
    pf = arenas['pyrefang']['at']
    ruins_look = pnt(unit(pf) + np.array([0, 0.25, -0.25]))
    views.append(('view_ruins', pnt(offset(pf, ruins_look, 14)), pf))
    groves_camp = [c for c in scene['camps'] if unit(c['at'])[0] < -0.6][0]
    views.append(('view_groves', groves_camp['at'], {'x': -R, 'y': 0, 'z': 0}))
    br = scene['bridges'][0]
    mid = slerp_np(unit(br['a']), unit(br['b']), 0.5)
    views.append(('view_lakes', pnt(mid), br['b']))
    ramp = scene['ramps'][4]
    views.append(('view_cliffs', pnt(slerp_np(unit(ramp['a']), unit(ramp['b']), 0.3)), ramp['b']))
    for name, at, toward in views:
        if want not in ('all', 'views', name):
            continue
        d = unit(at)
        t = unit(toward) - d * float(unit(toward) @ d)
        t /= np.linalg.norm(t)
        h = sample_height(heights, scene, d)
        heading = {'x': float(t[0]), 'y': float(t[1]), 'z': float(t[2])}
        cam = game_view(scene, lambda _a, hh=h: hh, at, heading, name)
        sun_dir = d * 1.0 + t * 0.35 + np.cross(d, t) * 0.5
        sun = add_sun(bl(tuple(sun_dir / np.linalg.norm(sun_dir))), 4.0)
        render(os.path.join(opts['previews'], f'{name}.png'), cam, opts['samples'])
        bpy.data.objects.remove(sun)


if __name__ == '__main__':
    main()
