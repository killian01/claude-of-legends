"""The Armory: the held weapons of the champions who carried block-built props.

Builds, from nothing, one GLB per weapon under public/models/champions/:

  ostrand_blade.glb   Ostrand's longsword
  fenn_dagger.glb     Fenn's dagger (one file, worn in both hands)
  nisk_blowgun.glb    Nisk's reed blowgun
  ysmer_lantern.glb   Ysmer's lamplighter staff and hung lantern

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

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pack_body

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
    # Ysmer's staff: these are linear, so the dark, old wood reads dark in
    # the game once it is shown in sRGB (0.22 linear shows as a pale tan).
    'staff_wood': (0.040, 0.024, 0.014),
    'staff_grain': (0.012, 0.007, 0.004),
    'staff_knot': (0.022, 0.013, 0.008),
    # Her lantern's glass: shaded amber that glows from within, so the cage
    # reads as glass and iron rather than one flat lit block.
    'glass': (0.30, 0.12, 0.02),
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
    if name == 'glass':
        bsdf.inputs['Emission Color'].default_value = (0.55, 0.24, 0.05, 1)
        bsdf.inputs['Emission Strength'].default_value = 1.0
        bsdf.inputs['Roughness'].default_value = 0.25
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


def pledge_steel(point):
    """Two ground edges and a recessed brass fuller on each face."""
    verts, faces, inlay = [], [], []
    # Height, half width, depth at the ridge, half width of the channel.
    sections = [
        (0.214, 0.198, 0.047, 0.075),
        (0.345, 0.198, 0.047, 0.075),
        (0.448, 0.184, 0.045, 0.056),
        (1.456, 0.153, 0.034, 0.034),
        (1.630, 0.142, 0.031, 0.003),
        (1.725, 0.125, 0.027, 0.002),
    ]
    for k, (z, w, depth, cut) in enumerate(sections):
        # The inlay runs to a point as the hollow flattens out.
        hollow = min(0.013, cut * 0.38)
        side = [
            (0, -w), (depth * 0.64, -w * 0.72), (depth, -cut - 0.014),
            (depth - hollow, -cut), (depth - hollow, cut),
            (depth, cut + 0.014), (depth * 0.64, w * 0.72),
        ]
        half = len(side)
        ring = 2 * half
        for sign in (1, -1):
            verts.extend((x * sign, y * sign, z) for x, y in side)
        for i in range(ring):
            a, b = k * ring + i, k * ring + (i + 1) % ring
            if k == len(sections) - 1:
                faces.append([a, b, len(verts)])
            else:
                if i % half == 3 and cut > 0.003:
                    inlay.append(len(faces))
                faces.append([a, b, b + ring, a + ring])
    verts.append((0, 0, point))
    faces.append(list(reversed(range(ring))))
    ob = mesh_from('blade', verts, faces, 'steel')
    ob.data.materials.append(material('accent'))
    for i in inlay:
        ob.data.polygons[i].material_index = 1
    return ob


def pledge_guard():
    """A faceted arch ending in a pair of flared, bevelled quillons."""
    # Distance out from the grip, rise, half depth and half height.
    arm = [
        (0, 0.200, 0.070, 0.062),
        (0.158, 0.211, 0.058, 0.054),
        (0.287, 0.234, 0.044, 0.045),
        (0.348, 0.275, 0.045, 0.049),
        (0.402, 0.334, 0.059, 0.065),
        (0.435, 0.355, 0.039, 0.044),
    ]
    verts, faces = [], []
    for sign, stations in ((-1, arm[:0:-1]), (1, arm)):
        for y, z, depth, height in stations:
            for i in range(8):
                angle = math.tau * i / 8
                verts.append((depth * math.cos(angle), sign * y, z - height * math.sin(angle)))
    last = len(verts) - 8
    for a in range(last):
        b = a - 7 if a % 8 == 7 else a + 1
        faces.append([a, b, b + 8, a + 8])
    faces.extend([list(reversed(range(8))), list(range(last, last + 8))])
    return mesh_from('guard', verts, faces, 'accent')


def build_ostrand_blade():
    """Keep the grip at zero and the point at the Lance Drive exit."""
    # Keep the original fit inside the gauntlet at the knight's new height.
    fit = 4 / 2.6
    parts = [
        pledge_steel(1.28 * fit),
        pledge_guard(),
        cyl('socket', 0.080, 0.119, 0.135, 0.211, 'steel_dark', smooth=False),
        cyl('crown', 0.119, 0.054, 0.211, 0.326, 'steel_dark', smooth=False),
        cyl('rim', 0.121, 0.117, 0.205, 0.226, 'accent', smooth=False),
        cyl('grip', 0.045 * fit, 0.04 * fit, -0.13 * fit, 0.1 * fit, 'leather'),
    ]
    for k in range(4):
        z = (-0.1 + k * 0.055) * fit
        parts.append(cyl(f'wrap{k}', 0.05 * fit, 0.05 * fit, z, z + 0.016 * fit, 'leather'))
    parts.append(ball('pommel', 0.07 * fit, (0, 0, -0.18 * fit), 'accent', subdiv=2))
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


# Ysmer's staff, in world units at the scale of her own body
# (docs/ysmer-model.md): the grip sits in her fist at the elbow's height on
# her stance, so the shaft runs STAFF_FOOT down to the ground and rises over
# her hood to the crook and the hung lantern.
STAFF_FOOT = -2.42
STAFF_TOP = 1.86


def _wobble(k, seed):
    """A fixed, smooth unevenness for hand-cut wood (no randomness)."""
    return math.sin(k * 1.7 + seed) * 0.6 + math.sin(k * 0.63 + seed * 2.3) * 0.4


# The materials the lantern keeps as primitives of their own: the accent takes
# the skin's colour, the glass glows, the flame is drawn unlit. Every other
# part is one primitive in one 'painted' material, its colours carried by the
# vertices: a prop of a few pixels at a match's distance costs four draws.
OWN_PRIMITIVE = ('accent', 'glass', 'light')


def painted_material():
    mat = bpy.data.materials.get('painted')
    if mat is not None:
        return mat
    mat = bpy.data.materials.new('painted')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes['Principled BSDF']
    attr = nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    mat.node_tree.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.7
    return mat


def paint(ob, shade=None):
    """Carries the part's colour on its vertices (shade(co) -> rgb, or its own
    material's flat colour) and moves it onto the painted material."""
    name = ob.data.materials[0].name
    attr = ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    if name in OWN_PRIMITIVE:
        # White: the loader multiplies the material's colour by the vertices'.
        for item in attr.data:
            item.color = (1.0, 1.0, 1.0, 1.0)
        return ob
    col = COLORS[name]
    for i, vert in enumerate(ob.data.vertices):
        rgb = shade(vert.co) if shade else col
        attr.data[i].color = (*rgb, 1.0)
    ob.data.materials.clear()
    ob.data.materials.append(painted_material())
    return ob


def _mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def build_ysmer_lantern():
    """A lamplighter's staff: a long shaft of dark, knotted wood shod in an
    iron spike, a leather grip bound in cord where her fist closes, iron and
    accent bands, a curled iron crook over her hood and an iron cage lantern
    hung from it on a chain, its panes and flame lit amber. The lantern hangs
    ahead of the shaft (-Y here, +Z once exported). Built light: under two
    thousand triangles in four primitives, the bark's grain and the grip's
    cord painted on the vertices rather than modelled."""
    parts = []
    # The shaft: a gently bent, uneven tube, thicker at the head, its bark's
    # grain dark streaks that twist a little down its length.
    rings = 28
    pts, radii = [], []
    for k in range(rings + 1):
        t = k / rings
        z = STAFF_FOOT + 0.12 + (STAFF_TOP - STAFF_FOOT - 0.12) * t
        x = 0.02 * _wobble(k * 0.7, 1.0)
        y = 0.02 * _wobble(k * 0.7, 4.0)
        r = 0.05 + 0.014 * t + 0.006 * _wobble(k * 2.8, 2.0)
        # Knots where branches were cut, and a swell at each.
        for kz, kr in ((-1.75, 0.018), (-1.1, 0.026), (-0.55, 0.016), (0.5, 0.02),
                       (0.92, 0.03), (1.4, 0.022)):
            r += kr * max(0.0, 1 - abs(z - kz) / 0.16)
        pts.append((x, y, z))
        radii.append(r)

    def grain(co):
        a = math.atan2(co.y, co.x)
        streak = 0.5 + 0.5 * math.sin(a * 4 + co.z * 2.2 + 0.6 * math.sin(co.z * 5.1))
        return _mix(COLORS['staff_wood'], COLORS['staff_grain'], streak ** 2)

    parts.append(paint(tube('shaft', pts, 0.05, 'staff_wood', sides=8, radii=radii), grain))
    # The knots themselves: cut branch stubs standing out of the wood.
    for i, (kz, ang, kl) in enumerate(((-1.1, 0.6, 0.07), (0.92, 2.6, 0.09), (-1.75, 4.2, 0.05),
                                       (1.4, 5.3, 0.06), (0.5, 1.9, 0.05))):
        k = min(range(len(pts)), key=lambda j: abs(pts[j][2] - kz))
        px, py, pz = pts[k]
        r = radii[k]
        stub = [(px + math.cos(ang) * r * 0.4, py + math.sin(ang) * r * 0.4, pz - 0.03),
                (px + math.cos(ang) * (r + kl * 0.6), py + math.sin(ang) * (r + kl * 0.6), pz + 0.01),
                (px + math.cos(ang) * (r + kl), py + math.sin(ang) * (r + kl), pz + 0.04)]
        parts.append(paint(tube(f'knot{i}', stub, 0.026, 'staff_knot', sides=5,
                                radii=[0.034, 0.026, 0.02])))
    # The iron shoe and its spike.
    parts.append(paint(cyl('shoe', 0.058, 0.05, STAFF_FOOT + 0.1, STAFF_FOOT + 0.2, 'iron',
                           sides=8)))
    parts.append(paint(cyl('spike', 0.012, 0.056, STAFF_FOOT, STAFF_FOOT + 0.1, 'iron', sides=8)))
    # The grip: leather over the shaft, a cord wound round it, painted as a
    # helix of pale cord over the dark leather.
    grip = [(0, 0, -0.2 + 0.4 * k / 10) for k in range(11)]

    def cord(co):
        # Each ring of the grip a turn of the cord over the leather.
        turn = round((co.z + 0.2) / 0.04) % 2
        return _mix(COLORS['leather'], COLORS['cord'], 0.55 if turn else 0.15)

    parts.append(paint(tube('grip', grip, 0.068, 'cord', sides=8), cord))
    for z in (-0.22, 0.22):
        parts.append(paint(cyl(f'grip_band{z}', 0.074, 0.074, z - 0.025, z + 0.025, 'iron',
                               sides=8)))
    parts.append(cyl('band_mid', 0.068, 0.068, 0.9, 0.96, 'accent', sides=8))
    head = STAFF_TOP
    parts.append(cyl('collar', 0.07, 0.078, head - 0.16, head - 0.02, 'accent', sides=8))
    parts.append(paint(cyl('collar_rim', 0.084, 0.084, head - 0.03, head + 0.01, 'iron',
                           sides=8)))
    # The crook: up out of the collar, over and forward, ending in a curl,
    # tapering as it goes.
    crook, cr = [], []
    for k in range(11):
        a = math.pi * k / 10
        crook.append((0, -0.26 + 0.26 * math.cos(a), head + 0.22 * math.sin(a)))
        cr.append(0.036 - 0.01 * k / 10)
    for k in range(1, 6):
        a = math.pi * k / 5
        rr = 0.07 * (1 - k / 7.5)
        crook.append((0, -0.52 + rr * (1 - math.cos(a)) * -0.5, head - rr * math.sin(a) * 0.9))
        cr.append(0.026 - 0.012 * k / 5)
    crook = [(0, 0, head - 0.05)] + crook
    cr = [0.036] + cr
    parts.append(paint(tube('crook', crook, 0.03, 'iron', sides=6, radii=cr)))
    # The hook and a chain of three links.
    hx, hy = 0.0, -0.5
    for k in range(3):
        z = head - 0.1 - k * 0.11
        ring = [2 * math.pi * i / 8 for i in range(9)]
        if k % 2:
            pts_l = [(hx, hy + 0.036 * math.cos(a), z + 0.07 * math.sin(a)) for a in ring]
        else:
            pts_l = [(hx + 0.036 * math.cos(a), hy, z + 0.07 * math.sin(a)) for a in ring]
        parts.append(paint(tube(f'link{k}', pts_l, 0.014, 'iron', sides=4)))
    # The lantern: an eight-sided cage under a domed cap.
    top = head - 0.62
    bottom = top - 0.42
    cx, cy = hx, hy
    sides = 8
    dome = [(0.0, top + 0.2), (0.08, top + 0.17), (0.17, top + 0.09), (0.22, top + 0.02),
            (0.22, top)]
    for i, ((r0, z0), (r1, z1)) in enumerate(zip(dome, dome[1:])):
        parts.append(paint(cyl(f'cap{i}', r0, r1, z0, z1, 'iron', sides=sides, x=cx, y=cy)))
    parts.append(paint(cyl('cap_rim', 0.235, 0.235, top - 0.03, top, 'iron', sides=sides,
                           x=cx, y=cy)))
    parts.append(cyl('finial_ball', 0.03, 0.0, top + 0.2, top + 0.31, 'accent', sides=6,
                     x=cx, y=cy))
    parts.append(paint(cyl('base_rim', 0.215, 0.215, bottom - 0.02, bottom + 0.01, 'iron',
                           sides=sides, x=cx, y=cy)))
    parts.append(paint(cyl('base', 0.2, 0.1, bottom - 0.1, bottom - 0.02, 'iron', sides=sides,
                           x=cx, y=cy)))
    parts.append(paint(cyl('drip', 0.05, 0.0, bottom - 0.2, bottom - 0.1, 'iron', sides=6,
                           x=cx, y=cy)))
    for i in range(sides):
        a = 2 * math.pi * (i + 0.5) / sides
        bx, by = cx + 0.205 * math.cos(a), cy + 0.205 * math.sin(a)
        # Each bar bows out a little at its middle, like forged iron.
        bow = [(bx + 0.02 * math.cos(a) * math.sin(math.pi * k / 3),
                by + 0.02 * math.sin(a) * math.sin(math.pi * k / 3),
                bottom + (top - bottom) * k / 3) for k in range(4)]
        parts.append(paint(tube(f'bar{i}', bow, 0.014, 'iron', sides=4)))
    # A band of iron round the cage's waist.
    waist = [(cx + 0.224 * math.cos(2 * math.pi * k / 12), cy + 0.224 * math.sin(2 * math.pi * k / 12),
              (top + bottom) / 2) for k in range(13)]
    parts.append(paint(tube('waist', waist, 0.011, 'iron', sides=4)))
    # Panes and flame: amber, the trade's own light whatever the skin.
    parts.append(cyl('panes', 0.19, 0.19, bottom, top - 0.01, 'glass', sides=sides,
                     x=cx, y=cy, smooth=False))
    flame = []
    fr = []
    for k in range(6):
        t = k / 5
        flame.append((cx, cy, bottom + 0.06 + 0.24 * t))
        fr.append(0.07 * math.sin(math.pi * min(1.0, t * 1.4)) * (1 - t * 0.6) + 0.002)
    parts.append(tube('flame', flame, 0.05, 'light', sides=6, radii=fr))
    parts.append(paint(cyl('wick_cup', 0.06, 0.04, bottom, bottom + 0.06, 'iron', sides=8,
                           x=cx, y=cy)))
    # The accent, the glass and the flame carry white vertices.
    parts = [p if len(p.data.color_attributes) else paint(p) for p in parts]
    return join('ysmer_lantern', parts)


WEAPONS = {
    'ostrand_blade': build_ostrand_blade,
    'fenn_dagger': build_fenn_dagger,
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
    if name != 'fenn_dagger':
        pack_body.finish(path)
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
