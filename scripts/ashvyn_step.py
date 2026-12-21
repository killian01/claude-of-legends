"""Finish Hunter's Step on the match export, including an earlier shipped GLB.

blender -b --factory-startup --python-exit-code 1 -P scripts/ashvyn_step.py -- input.glb output.glb
"""

import json
import struct
import os
import sys
from collections import Counter
from math import pi, sin
from pathlib import Path

from mathutils import Quaternion, Vector


def hunter_step(source, target):
    data = bytearray(source.read_bytes())
    size = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20 : 20 + size])
    clip = next(a for a in doc["animations"] if a["name"] == "Cast_W")
    tracks = {}
    for channel in clip["channels"]:
        key = channel["target"]
        name = doc["nodes"][key["node"]]["name"]
        tracks[name, key["path"]] = clip["samplers"][channel["sampler"]]["output"]
    uses = Counter(s["output"] for a in doc["animations"] for s in a["samplers"])

    def sample(name, path, frame, value=None):
        index = tracks[name, path]
        acc = doc["accessors"][index]
        view = doc["bufferViews"][acc["bufferView"]]
        fmt = "<4f" if path == "rotation" else "<3f"
        assert acc["componentType"] == 5126 and acc["count"] == 17
        assert uses[index] == 1 and "byteStride" not in view
        start = 28 + size + view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        at = start + frame * struct.calcsize(fmt)
        if value is not None:
            struct.pack_into(fmt, data, at, *value)
        return struct.unpack_from(fmt, data, at)

    def rotation(name, frame, q=None):
        value = (q.x, q.y, q.z, q.w) if q else None
        x, y, z, w = sample(name, "rotation", frame, value)
        return Quaternion((w, x, y, z))

    # The source dips away from +Z. Keep the leg keys and the planted foot.
    # Split the drive between lumbar spine and ribs, level the gaze, and
    # carry the independently animated bow and string with the shoulders.
    # Test the direction of the bone, independent of quaternion sign.
    if (rotation("Spine", 8) @ Vector((0, 1, 0))).z > 0:
        target.write_bytes(data)
        return
    nodes = {n["name"]: n for n in doc["nodes"]}
    hip = Vector(nodes["Pelvis"]["translation"]) + Vector(nodes["Spine"]["translation"])
    chest_offset = Vector(nodes["Chest"]["translation"])
    for i in range(1, 16):
        load = sin(pi * i / 16) ** 2
        base = Vector(sample("Root", "translation", i)) + hip
        spine = rotation("Spine", i)
        chest = rotation("Chest", i)
        lower = Quaternion((1, 0, 0), 0.58 * load) @ spine
        drive = Quaternion((0, 1, 0), -0.19 * load) @ Quaternion((1, 0, 0), 1.06 * load)
        rotation("Spine", i, lower)
        rotation("Chest", i, lower.inverted() @ drive @ spine @ chest)
        level = Quaternion((1, 0, 0), -0.81 * load)
        ribs = spine @ chest
        rotation("Head", i, ribs.inverted() @ level @ spine @ chest @ rotation("Head", i))
        for name in ("BowGrip", "StringUpper", "StringLower"):
            at = Vector(sample(name, "translation", i))
            moved = base + lower @ chest_offset + drive @ (at - base - spine @ chest_offset)
            sample(name, "translation", i, moved)
            rotation(name, i, drive @ rotation(name, i))
    target.write_bytes(data)


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import pack_body
    source, target = map(Path, sys.argv[sys.argv.index("--") + 1 :])
    hunter_step(source, target)
    pack_body.finish(target)
