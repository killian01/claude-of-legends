"""Build the match GLB from the editable master. Run in a fresh Blender session.
blender -b --factory-startup art_src/ashvyn/ashvyn.blend --python-exit-code 1 -P scripts/export_ashvyn.py
"""

import json
import math
import struct
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Quaternion, Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from ashvyn_motion import CLIPS, RELEASE, ease
from ashvyn_step import hunter_step
import pack_body

scene = bpy.context.scene
objects = scene.objects
out = ROOT / "public/models/champions/ashvyn.glb"
if "--" in sys.argv:
    out = Path(sys.argv[sys.argv.index("--") + 1]).resolve()


def reduce_mesh(obj, faces):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    modifier = obj.modifiers.new("Game", "DECIMATE")
    modifier.ratio = faces / len(obj.data.polygons)
    modifier.use_collapse_triangulate = True
    bpy.ops.object.modifier_move_to_index(modifier=modifier.name, index=0)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def atlas(obj, size):
    # Match materials use only base colour. Drop the studio normal and ORM maps.
    mat = obj.data.materials[0]
    nodes = mat.node_tree.nodes
    for node in list(nodes):
        if node.type != "TEX_IMAGE":
            continue
        if node.image.name.endswith("_Color"):
            node.image.scale(size, size)
        else:
            nodes.remove(node)


def split_body(body):
    # Keep head, arms and cloth separable for the dash and team colour.
    # Split after simplification so both sides keep the same seam vertices.
    parts = ["Ashvyn", "Mantle", "Hood", "BowArm", "DrawArm"]
    mesh = body.data
    region = []
    for v in mesh.vertices:
        group = body.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name
        part = 0
        if group.startswith(("Cape", "Hem", "Train", "Sash")):
            part = 1
        elif group == "Head":
            part = 2
        elif group.startswith(
            ("UpperArm", "Forearm", "Hand", "Thumb", "Fingers", "Tips")
        ):
            part = 3 if group.endswith(".L") else 4
        region.append(part)
    for face in mesh.polygons:
        values = [region[i] for i in face.vertices]
        face.material_index = max(values, key=values.count)
    # bmesh material indices are transient tags, all pieces share one atlas.
    for i in reversed(range(len(parts))):
        obj = body
        if i:
            obj = body.copy()
            obj.data = mesh.copy()
            scene.collection.objects.link(obj)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.delete(
            bm, geom=[f for f in bm.faces if f.material_index != i], context="FACES"
        )
        for face in bm.faces:
            face.material_index = 0
        bm.to_mesh(obj.data)
        bm.free()
        obj.name = obj.data.name = parts[i]
        assert obj.data.polygons, parts[i]


def bow_lod(bow):
    # Decimate the rest mesh, then rebuild its flex on the reduced topology.
    # Each NLA strip drives the same shape key as on the original weapon.
    tracks = [
        (t.name, int(t.strips[0].frame_start), t.strips[0].action)
        for t in bow.data.shape_keys.animation_data.nla_tracks
    ]
    bow.shape_key_clear()
    reduce_mesh(bow, 3200)
    bow.shape_key_add(name="Basis")
    flex = bow.shape_key_add(name="Draw")
    for v in flex.data:
        d = min(1, abs(v.co.z) / (0.63 if v.co.z > 0 else 0.76))
        v.co.x -= 0.155 * d**2
        v.co.z *= 1 - 0.137 * d**2
    anim = bow.data.shape_keys.animation_data_create()
    for name, start, action in tracks:
        track = anim.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, start, action)
        strip.extrapolation = "NOTHING"
    bow.name = bow.data.name = "ashvyn_bow"
    bow.parent.name = "BowGrip"


def equipment():
    bow = objects["Nightbow | limbs"]
    atlas(bow, 512)
    bow_lod(bow)
    # The Tripo broadhead and vanes stay on the string. Match projectiles and
    # trails take over at release. Avoid drawing the three cinema light cages.
    shaft = objects["Eclipse"]
    arrows = [shaft, objects["Volley 1"], objects["Volley -1"]]
    for arrow in arrows:
        for child in list(arrow.children):
            bpy.data.objects.remove(child, do_unlink=True)
    shaft.data = shaft.data.copy()
    reduce_mesh(shaft, 440)
    for obj, name in zip(arrows, ("Eclipse", "VolleyLeft", "VolleyRight")):
        obj.data = shaft.data
        obj.name = name
    shaft.data.name = "Eclipse"
    for side in ("upper", "lower"):
        obj = objects["String " + side]
        obj.name = obj.data.name = "String" + side.title()
        for v in obj.data.vertices:
            v.co.x *= 1.45
            v.co.y *= 1.45
    return {obj.name for obj in arrows}


def align_shots():
    # The cinematic shoots across the frame. Pivot the whole stance (including
    # string and props) onto Blender -Y, the game's +Z, as the archer braces.
    turns = {}
    for name, release in RELEASE.items():
        scene.frame_set(scene.timeline_markers[name].frame + release)
        aim = objects["Eclipse"].matrix_world.to_quaternion() @ Vector((0, 0, 1))
        turns[name] = -math.atan2(aim.x, -aim.y)
    pivot = bpy.data.objects.new("Stance", None)
    scene.collection.objects.link(pivot)
    for obj in list(scene.objects):
        if (
            obj != pivot
            and not obj.parent
            and obj.type in {"ARMATURE", "EMPTY", "MESH"}
        ):
            obj.parent = pivot
    pivot.rotation_mode = "QUATERNION"
    for name, frames in CLIPS.items():
        start = scene.timeline_markers[name].frame
        for i in range(frames + 1):
            angle = 0
            if name in RELEASE:
                release = RELEASE[name]
                load = ease(i / (0.72 * release))
                recover = ease((i - release - 3) / (frames - release - 3))
                angle = turns[name] * load * (1 - recover)
            pivot.rotation_quaternion = Quaternion((0, 0, 1), angle)
            pivot.keyframe_insert("rotation_quaternion", frame=start + i)
        anim = pivot.animation_data
        action = anim.action
        anim.action = None
        track = anim.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, start, action)
        strip.extrapolation = "NOTHING"


def match_tracks(path, arrows):
    # Preserve every sampled position. Only change the clock and the handoff
    # to the simulation. Blender shares input accessors between equal lengths.
    raw = path.read_bytes()
    end = 20 + struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:end])
    data = bytearray(raw[end + 8 :])
    nodes = doc["nodes"]

    def offset(accessor):
        return doc["bufferViews"][accessor["bufferView"]].get(
            "byteOffset", 0
        ) + accessor.get("byteOffset", 0)

    def clock(values):
        while len(data) % 4:
            data.append(0)
        index = len(doc["bufferViews"])
        doc["bufferViews"].append(
            {"buffer": 0, "byteOffset": len(data), "byteLength": len(values) * 4}
        )
        data.extend(struct.pack(f"<{len(values)}f", *values))
        doc["accessors"].append(
            {
                "bufferView": index,
                "componentType": 5126,
                "count": len(values),
                "type": "SCALAR",
                "min": [min(values)],
                "max": [max(values)],
            }
        )
        return len(doc["accessors"]) - 1

    # Time to full draw and end of recovery, in seconds. E has no cast delay.
    beats = {
        "Nightbow": (0.30, 0.53),
        "Cast_Q": (0.25, 0.54),
        "Cast_E": (0.08, 0.34),
        "Cast_R": (0.43, 0.78),
    }
    for clip in doc["animations"]:
        name = clip["name"]
        clocks = {}
        for channel in clip["channels"]:
            sampler = clip["samplers"][channel["sampler"]]
            node = nodes[channel["target"]["node"]]
            prop = channel["target"]["path"]
            times = doc["accessors"][sampler["input"]]
            frames = [
                round(struct.unpack_from("<f", data, offset(times) + 4 * i)[0] * 24)
                for i in range(times["count"])
            ]
            values = doc["accessors"][sampler["output"]]
            if (
                node["name"] in arrows
                and prop in {"scale", "translation"}
                and name in RELEASE
            ):
                # A hidden arrow still contributes to bounds and the W ghost.
                # Park it at the release point instead of baking a second flight.
                last = None
                for i, frame in enumerate(frames):
                    pos = offset(values) + 12 * i
                    if frame <= RELEASE[name]:
                        last = data[pos : pos + 12]
                    elif prop == "scale":
                        struct.pack_into("<3f", data, pos, *([0.00001] * 3))
                    elif last is not None:
                        data[pos : pos + 12] = last
            # Unposed props at the origin would put half the bow below ground
            # when the loader computes the rig's height from the bind pose.
            if name == "Idle" and node["name"] in arrows | {
                "BowGrip",
                "StringUpper",
                "StringLower",
            }:
                count = 4 if prop == "rotation" else 3
                node[prop] = list(
                    struct.unpack_from(f"<{count}f", data, offset(values))
                )
            if name not in beats and name != "Cast_W":
                continue
            if sampler["input"] not in clocks:
                if name == "Cast_W":
                    new = [f / CLIPS[name] * 0.32 for f in frames]
                else:
                    draw, duration = beats[name]
                    release = RELEASE[name]
                    new = [
                        draw * f / release
                        if f <= release
                        else draw
                        + (duration - draw) * (f - release) / (CLIPS[name] - release)
                        for f in frames
                    ]
                clocks[sampler["input"]] = clock(new)
            sampler["input"] = clocks[sampler["input"]]
    doc["buffers"][0]["byteLength"] = len(data)
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    path.write_bytes(
        struct.pack(
            "<4s4I", b"glTF", 2, 28 + len(header) + len(data), len(header), 0x4E4F534A
        )
        + header
        + struct.pack("<I4s", len(data), b"BIN\0")
        + data
    )


body = objects["Ashvyn"]
atlas(body, 1024)
reduce_mesh(body, 16500)
split_body(body)
arrows = equipment()
align_shots()
scene.frame_set(scene.timeline_markers["Idle"].frame)
bpy.ops.object.select_all(action="DESELECT")
for obj in scene.objects:
    if obj.type in {"ARMATURE", "MESH"} or obj.name in {"BowGrip", "Stance"}:
        obj.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=str(out),
    use_selection=True,
    export_format="GLB",
    export_image_format="JPEG",
    export_jpeg_quality=87,
    export_animation_mode="NLA_TRACKS",
    export_merge_animation="NLA_TRACK",
    export_anim_slide_to_zero=True,
    export_frame_range=True,
    export_force_sampling=True,
    export_optimize_animation_size=True,
    export_optimize_animation_keep_anim_object=True,
    export_anim_single_armature=True,
    export_yup=True,
    export_morph_normal=False,
)
match_tracks(out, arrows)
hunter_step(out, out)
pack_body.finish(out)
print(out, out.stat().st_size)
