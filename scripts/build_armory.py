"""The Armory: the held weapons of the champions who carried block-built props.

Builds, from nothing, one GLB per weapon under public/models/champions/:

  ostrand_blade.glb   Ostrand's longsword
  fenn_dagger.glb     Fenn's dagger (one file, worn in both hands)
  ashvyn_bow.glb      Ashvyn's recurve bow
  nisk_blowgun.glb    Nisk's reed blowgun
  ysmer_lantern.glb   Ysmer's lamp pole and hung lantern

Each weapon is authored the way the procedural props it replaces were: in world units, the grip at the origin, its
long axis up (+Z here, +Y once exported), so the manifest keeps the same
bone and pose and only names the file (anchor 'origin').

Material names are a contract with the loader (src/render/champions/assets.ts):
  accent      takes the skin's accent color, as the procedural bands did;
  light*      is drawn unlit in its authored color (the lantern's flame);
  any other   keeps its authored color.

Usage (one command, writes the GLBs and, with --render, stills under
art_src/armory/):

  /opt/blender/blender-4.2.23-linux-x64/blender -b --factory-startup \\
      --python scripts/build_armory.py -- [--render] [--only <name>]
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'models', 'champions')
ART_DIR = os.path.join(ROOT, 'art_src', 'armory')

# Authored colors (linear-ish sRGB triples). The accent default is a neutral
# brass: the game replaces it with the skin's accent at load.
COLORS = {
    'accent': (0.85, 0.62, 0.25),
    'steel': (0.80, 0.84, 0.90),
    'steel_dark': (0.30, 0.32, 0.37),
    'iron': (0.16, 0.16, 0.19),
    'leather': (0.28, 0.17, 0.10),
    'wood': (0.36, 0.24, 0.14),
    'wood_dark': (0.22, 0.14, 0.09),
    'bone': (0.80, 0.76, 0.64),
    'reed': (0.52, 0.45, 0.24),
    'cord': (0.72, 0.68, 0.58),
    'light': (1.0, 0.80, 0.45),
    'light_pane': (0.95, 0.55, 0.20),
}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name):
    mat = bpy.data.materials.get(name)
    if mat is not None:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    col = COLORS[name]
    bsdf.inputs['Base Color'].default_value = (*col, 1)
    metal = name.startswith('steel') or name in ('iron', 'accent')
    bsdf.inputs['Metallic'].default_value = 0.6 if metal else 0.0
    bsdf.inputs['Roughness'].default_value = 0.45 if metal else 0.8
    if name.startswith('light'):
        bsdf.inputs['Emission Color'].default_value = (*col, 1)
        bsdf.inputs['Emission Strength'].default_value = 3.0
    return mat


def finish(ob, mat_name, smooth=False):
    ob.data.materials.clear()
    ob.data.materials.append(material(mat_name))
    for p in ob.data.polygons:
        p.use_smooth = smooth
    return ob


def mesh_from(name, verts, faces, mat_name, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata([Vector(v) for v in verts], [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return finish(ob, mat_name, smooth)


def cyl(name, r1, r2, z0, z1, mat_name, sides=8, x=0.0, y=0.0, smooth=True):
    """A capped frustum along Z from z0 (radius r1) to z1 (radius r2)."""
    verts = []
    for z, r in ((z0, r1), (z1, r2)):
        for i in range(sides):
            a = 2 * math.pi * i / sides
            verts.append((x + r * math.cos(a), y + r * math.sin(a), z))
    faces = [[i, (i + 1) % sides, sides + (i + 1) % sides, sides + i] for i in range(sides)]
    faces.append(list(reversed(range(sides))))
    faces.append([sides + i for i in range(sides)])
    return mesh_from(name, verts, faces, mat_name, smooth)


def box(name, sx, sy, sz, loc, mat_name):
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    cx, cy, cz = loc
    verts = [
        (cx + dx * hx, cy + dy * hy, cz + dz * hz)
        for dz in (-1, 1)
        for dy in (-1, 1)
        for dx in (-1, 1)
    ]
    faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]
    return mesh_from(name, verts, faces, mat_name)


def ball(name, r, loc, mat_name, subdiv=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=r)
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(loc))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return finish(ob, mat_name, smooth=subdiv > 1)


def tube(name, points, radius, mat_name, sides=6, radii=None):
    """A tube swept along a polyline of 3D points (radius per point optional)."""
    pts = [Vector(p) for p in points]
    verts = []
    n = len(pts)
    prev_side = None
    for k, p in enumerate(pts):
        t = (pts[min(k + 1, n - 1)] - pts[max(k - 1, 0)]).normalized()
        ref = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
        side = t.cross(ref).normalized() if prev_side is None else prev_side
        side = (side - t * side.dot(t)).normalized()
        prev_side = side
        up = t.cross(side).normalized()
        r = radii[k] if radii else radius
        for i in range(sides):
            a = 2 * math.pi * i / sides
            verts.append(p + (side * math.cos(a) + up * math.sin(a)) * r)
    faces = []
    for k in range(n - 1):
        for i in range(sides):
            a, b = k * sides + i, k * sides + (i + 1) % sides
            faces.append([a, b, b + sides, a + sides])
    faces.append(list(reversed(range(sides))))
    faces.append([(n - 1) * sides + i for i in range(sides)])
    return mesh_from(name, verts, faces, mat_name, smooth=True)


def blade(name, z0, z1, half_width, thickness, mat_name, taper=0.7, tip=0.16, curve=0.0):
    """A double-edged blade, diamond in section, its width along Y, its flat
    facing X, from z0 to a point at z1. curve bends the tip toward +Y."""
    rows = 6
    verts = []
    body_end = z1 - tip * (z1 - z0)
    for k in range(rows + 1):
        s = k / rows
        z = z0 + s * (body_end - z0)
        w = half_width * (1 - (1 - taper) * s)
        off = curve * s * s
        verts += [(0, off - w, z), (thickness / 2, off, z), (0, off + w, z), (-thickness / 2, off, z)]
    verts.append((0, curve * 1.3, z1))
    faces = []
    for k in range(rows):
        for i in range(4):
            a, b = k * 4 + i, k * 4 + (i + 1) % 4
            faces.append([a, b, b + 4, a + 4])
    tip_i = len(verts) - 1
    last = rows * 4
    for i in range(4):
        faces.append([last + i, last + (i + 1) % 4, tip_i])
    faces.append([3, 2, 1, 0])
    return mesh_from(name, verts, faces, mat_name)


def join(name, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def turn(ob):
    """Quarter-turns a finished weapon about its long axis, so a blade built
    with its width along Y shows its flat to the game's camera."""
    ob.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Z'))
    return ob


# --- the weapons ------------------------------------------------------------


def build_ostrand_blade():
    """A knight's broad longsword, chunky like the bodies that hold it: a
    bright steel blade with a wide accent fuller, a swept accent crossguard
    and a gem pommel. Grip at the origin, the flat facing the camera."""
    parts = [
        blade('blade', 0.15, 1.28, 0.13, 0.06, 'steel', taper=0.8, tip=0.14),
        # The fuller: a broad accent inlay down both flats of the blade.
        box('fuller', 0.068, 0.15, 0.82, (0, 0, 0.6), 'accent'),
        # Crossguard: a bar, its ends swept up toward the blade.
        tube(
            'guard',
            [(0, -0.26, 0.22), (0, -0.2, 0.15), (0, 0, 0.13), (0, 0.2, 0.15), (0, 0.26, 0.22)],
            0.04,
            'accent',
        ),
        box('guard_block', 0.1, 0.14, 0.08, (0, 0, 0.13), 'steel_dark'),
        cyl('grip', 0.045, 0.04, -0.13, 0.1, 'leather', sides=8),
    ]
    for k in range(4):
        z = -0.1 + k * 0.055
        parts.append(cyl(f'wrap{k}', 0.05, 0.05, z, z + 0.016, 'leather', sides=8))
    parts.append(ball('pommel', 0.07, (0, 0, -0.18), 'accent', subdiv=2))
    return turn(join('ostrand_blade', parts))


def build_fenn_dagger():
    """A rogue's broad dagger: a curved steel blade with an accent spine, a
    swept accent guard, a wrapped grip and a ring pommel. Grip at the
    origin, blade up, the flat facing the camera."""
    parts = [
        blade('blade', 0.1, 0.66, 0.085, 0.05, 'steel', taper=0.6, tip=0.22, curve=0.04),
        box('spine', 0.05, 0.056, 0.34, (0, -0.012, 0.3), 'accent'),
        tube('guard', [(0, -0.14, 0.14), (0, 0, 0.09), (0, 0.14, 0.14)], 0.028, 'accent'),
        cyl('grip', 0.04, 0.035, -0.1, 0.08, 'leather', sides=7),
    ]
    ring = [
        (0, 0.05 * math.sin(a), -0.16 + 0.05 * math.cos(a))
        for a in [2 * math.pi * i / 10 for i in range(11)]
    ]
    parts.append(tube('ring', ring, 0.018, 'accent', sides=5))
    return turn(join('fenn_dagger', parts))


def build_ashvyn_bow():
    """A recurve bow drawn in the plane the procedural bow stood in (XZ
    here, the long chord along X): two limbs in the accent rising from the
    tips to a leather-wrapped riser at the top of the arc, each tip flicked
    out in a recurve with a bone nock, and the cord taut across the chord
    through the origin, where the hand holds it."""
    def arc(sign):
        pts, rad = [], []
        for k in range(14):
            s = k / 13
            t = math.pi / 2 * (1 - s)
            x = sign * 0.62 * math.cos(t)
            z = 0.5 * math.sin(t)
            if s > 0.82:
                # The recurve: the last stretch bends back outward.
                z -= 0.5 * (s - 0.82) ** 2 / 0.18
                x += sign * 0.6 * (s - 0.82) ** 2 / 0.18
            pts.append((x, 0, z))
            rad.append(0.06 * (1 - 0.5 * s))
        return pts, rad

    parts = []
    tips = []
    for sign in (1, -1):
        pts, rad = arc(sign)
        parts.append(tube('limb', pts, 0.06, 'accent', sides=6, radii=rad))
        parts.append(ball('nock', 0.045, pts[-1], 'bone', subdiv=1))
        tips.append(pts[-1])
    # The riser at the top of the arc, along X.
    parts.append(tube('riser', [(-0.13, 0, 0.5), (0, 0, 0.53), (0.13, 0, 0.5)], 0.075, 'wood_dark',
                      sides=8))
    parts.append(tube('wrap', [(-0.06, 0, 0.52), (0, 0, 0.535), (0.06, 0, 0.52)], 0.082, 'leather',
                      sides=8))
    parts.append(tube('cord', [tips[0], (0, 0, tips[0][2]), tips[1]], 0.014, 'cord', sides=4))
    return join('ashvyn_bow', parts)


def build_nisk_blowgun():
    """A long reed dart tube: jointed nodes along the reed, a flared mouth
    and a banded end in the accent, an accent binding near the grip."""
    parts = [cyl('reed', 0.065, 0.075, -0.14, 1.05, 'reed', sides=8)]
    for k in range(4):
        z = 0.1 + k * 0.25
        parts.append(cyl(f'node{k}', 0.084, 0.084, z, z + 0.035, 'wood', sides=8))
    parts.append(cyl('mouth', 0.1, 0.08, -0.22, -0.12, 'accent', sides=8))
    parts.append(cyl('end', 0.085, 0.115, 1.02, 1.13, 'accent', sides=8))
    for k in range(3):
        z = 0.32 + k * 0.03
        parts.append(cyl(f'bind{k}', 0.08, 0.08, z, z + 0.022, 'accent', sides=8))
    # A dart tucked into the binding, its fletch in the accent.
    parts.append(cyl('dart', 0.012, 0.012, 0.18, 0.5, 'bone', sides=4, x=0.09))
    parts.append(cyl('fletch', 0.032, 0.006, 0.16, 0.23, 'cord', sides=4, x=0.09))
    return join('nisk_blowgun', parts)


LANTERN_SCALE = 1.5


def build_ysmer_lantern():
    """A lamplighter's pole: a wooden staff shod in iron, a curled iron crook
    at the top and an iron cage lantern hung from it on a short chain, its
    panes and flame lit amber. The cap and the base band take the accent.
    The lantern hangs ahead of the pole (-Y here, +Z once exported), where
    the procedural lantern hung."""
    hang = Vector((0, -0.38, 0))
    parts = [
        cyl('pole', 0.04, 0.05, -0.42, 1.46, 'wood', sides=7),
        cyl('ferrule', 0.03, 0.052, -0.5, -0.4, 'iron', sides=7),
        cyl('band_low', 0.058, 0.058, 0.05, 0.1, 'iron', sides=7),
        cyl('grip', 0.055, 0.055, -0.12, 0.05, 'leather', sides=7),
        cyl('band_high', 0.054, 0.054, 1.36, 1.42, 'accent', sides=7),
    ]
    # The crook: up from the pole's head, over and forward, a curl at the end.
    crook = []
    for k in range(15):
        a = math.pi * k / 14
        crook.append((0, -0.19 + 0.19 * math.cos(a), 1.44 + 0.16 * math.sin(a)))
    crook = [(0, 0, 1.4)] + crook + [(0, -0.4, 1.4), (0, -0.4, 1.47)]
    parts.append(tube('crook', [(x, y, z) for x, y, z in crook], 0.024, 'iron', sides=6))
    # The chain: three short links down from the hook.
    for k in range(3):
        z = 1.36 - k * 0.055
        pts = [
            (0.018 * math.cos(a), -0.38 + 0.0, z + 0.03 * math.sin(a))
            for a in [2 * math.pi * i / 8 for i in range(9)]
        ]
        if k % 2:
            pts = [(0.0, -0.38 + 0.018 * math.cos(a), z + 0.03 * math.sin(a)) for a in
                   [2 * math.pi * i / 8 for i in range(9)]]
        parts.append(tube(f'link{k}', pts, 0.007, 'iron', sides=4))
    top, bottom = 1.21, 0.95
    cx, cy = hang.x, hang.y
    # The cage: a hexagonal frame of bars, a pointed accent cap with a ring.
    parts.append(cyl('cap', 0.17, 0.03, top, top + 0.1, 'accent', sides=6, x=cx, y=cy))
    parts.append(cyl('cap_rim', 0.16, 0.16, top - 0.02, top + 0.005, 'iron', sides=6, x=cx, y=cy))
    parts.append(cyl('base', 0.15, 0.11, bottom - 0.05, bottom, 'accent', sides=6, x=cx, y=cy))
    parts.append(cyl('foot', 0.07, 0.03, bottom - 0.09, bottom - 0.05, 'iron', sides=6, x=cx, y=cy))
    for i in range(6):
        a = 2 * math.pi * i / 6
        bx, by = cx + 0.145 * math.cos(a), cy + 0.145 * math.sin(a)
        parts.append(cyl(f'bar{i}', 0.013, 0.013, bottom - 0.005, top - 0.01, 'iron', sides=4,
                         x=bx, y=by, smooth=False))
    parts.append(tube('ring_top', [(cx, cy + 0.02, top + 0.1), (cx, cy + 0.02, top + 0.15),
                                   (cx, cy - 0.02, top + 0.15), (cx, cy - 0.02, top + 0.1)],
                      0.008, 'iron', sides=4))
    # Panes and flame: unlit amber, the trade's own light whatever the skin.
    parts.append(cyl('panes', 0.135, 0.135, bottom, top - 0.015, 'light_pane', sides=6,
                     x=cx, y=cy, smooth=False))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.05, radius2=0.0, depth=0.12)
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector((cx, cy, bottom + 0.13)))
    me = bpy.data.meshes.new('flame')
    bm.to_mesh(me)
    bm.free()
    flame = bpy.data.objects.new('flame', me)
    bpy.context.collection.objects.link(flame)
    parts.append(finish(flame, 'light'))
    ob = join('ysmer_lantern', parts)
    # Drawn for the small pack body she first wore; at the scale of her own
    # body (docs/ysmer-model.md) the pole stands over her shoulder.
    ob.data.transform(Matrix.Scale(LANTERN_SCALE, 4))
    return ob


WEAPONS = {
    'ostrand_blade': build_ostrand_blade,
    'fenn_dagger': build_fenn_dagger,
    'ashvyn_bow': build_ashvyn_bow,
    'nisk_blowgun': build_nisk_blowgun,
    'ysmer_lantern': build_ysmer_lantern,
}


def export(ob, name):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    path = os.path.join(OUT_DIR, f'{name}.glb')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_materials='EXPORT',
    )
    print(f'armory: wrote {path} ({os.path.getsize(path)} bytes)')


def render_sheet(names):
    """Every weapon in a row, front and side, with a 1.8 m post for scale."""
    os.makedirs(ART_DIR, exist_ok=True)
    reset()
    built = []
    for i, name in enumerate(names):
        ob = WEAPONS[name]()
        ob.location = (0, i * 0.9 - (len(names) - 1) * 0.45, 0.6)
        built.append(ob)
    # A peer made for the game, to set the new weapons beside: Korrath's maul.
    peer = os.path.join(OUT_DIR, 'korrath_maul.glb')
    try:
        bpy.ops.import_scene.gltf(filepath=peer)
        for ob in bpy.context.selected_objects:
            if ob.parent is None:
                ob.location = (0, len(names) * 0.45 + 0.4, 0)
    except Exception as err:  # noqa: BLE001
        print(f'armory: no peer in the sheet ({err})')
    post = cyl('post', 0.03, 0.03, 0.0, 1.8, 'iron', sides=6, y=-len(names) * 0.45 - 0.3)
    post.location.z = 0
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
    ground = bpy.context.active_object
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.2, 0.3, 0.18, 1)
    ground.data.materials.append(gm)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 48
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 640
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.35, 0.4, 0.5, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.8
    scene.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.rotation_euler = (0.7, 0.2, 0.6)
    bpy.context.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    views = {
        'front': ((4.2, 0, 1.0), (0, 0, 0.6)),
        'side': ((3.2, -3.4, 1.6), (0, 0, 0.6)),
        'top': ((3.0, 0.4, 6.5), (0, 0, 0.6)),
    }
    for view, (eye, look) in views.items():
        cam.location = eye
        direction = Vector(look) - Vector(eye)
        cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = 30 if view != 'top' else 38
        scene.render.filepath = os.path.join(ART_DIR, f'armory_{view}.png')
        bpy.ops.render.render(write_still=True)
        print(f'armory: rendered {scene.render.filepath}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = argv[argv.index('--only') + 1] if '--only' in argv else None
    names = [only] if only else list(WEAPONS)
    for name in names:
        reset()
        ob = WEAPONS[name]()
        ob.matrix_world = Matrix.Identity(4)
        export(ob, name)
    if '--render' in argv:
        render_sheet(names)


main()
