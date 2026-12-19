"""Blender 4.2, run from the project root with --background --python.
One mesh, one vertex-colour material, with the walking surface at zero.
"""
from math import cos, sin, tau
from pathlib import Path
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
verts, faces, colours = [], [], []
gold, light, blue, teal, stone = 'c89745', 'ffe39c', '192637', '88e8ed', '344d61'


def face(points, colour):
    faces.append(tuple(range(len(verts), len(verts)+len(points))))
    verts.extend(points)
    colours.extend([colour]*len(points))


def at(a, r, h):
    return cos(a)*r, sin(a)*r, h


def band(r, z, outer, height, colour):
    for i in range(64):
        a, b = tau*i/64, tau*(i+1)/64
        face([at(a, r, z), at(a, outer, height), at(b, outer, height), at(b, r, z)], colour)


band(.001, 0, .73, 0, stone)
band(.73, 0, .743, 0, gold)
band(.743, 0, .91, 0, blue)
band(.91, 0, .94, 0, light)
band(.94, 0, 1, -.026, gold)
band(1, -.026, 1, -.06, blue)
band(1, -.06, .975, -.072, gold)
band(.975, -.072, .975, -.133, blue)
band(.975, -.133, .984, -.141, teal)
band(.984, -.141, 1, -.16, blue)
band(1, -.16, 1, -.18, gold)
for i in range(16):
    a = tau*i/16
    length = .7 if i % 4 == 0 else .56 if i % 2 == 0 else .38
    for side, colour in [(-1, gold), (1, light)]:
        pts = [at(a, .12, .002), at(a, length, .002), at(a+side*.17, .245, .002)]
        face(pts if side > 0 else pts[::-1], colour)
    for step in range(4):
        b = a + step*tau/64
        size = .066 if step == 0 else .023
        face([at(b, .825-size, .003), at(b-.023, .825, .003),
              at(b, .825+size, .003), at(b+.023, .825, .003)], teal if step == 0 else gold)

mesh = bpy.data.meshes.new('Orchard inlay')
mesh.from_pydata(verts, [], faces)
paint = mesh.color_attributes.new(name='Inlay', type='BYTE_COLOR', domain='POINT')
for datum, colour in zip(paint.data, colours):
    datum.color_srgb = [n/255 for n in bytes.fromhex(colour)] + [1]
bpy.context.scene.collection.objects.link(bpy.data.objects.new('Astral dais', mesh))
bpy.ops.export_scene.gltf(filepath=str(Path.cwd() / 'public/models/select-dais.glb'),
                          export_materials='NONE', export_vertex_color='ACTIVE')
