"""Last pass for self-contained, uncompressed body GLBs. See docs/body-packing.md."""

import argparse
import io
import json
from pathlib import Path
import struct

# Component error in local glTF units. Never use this for curve reduction.
REST_ERROR = 1e-6
DEFAULT = {"translation": (0, 0, 0), "scale": (1, 1, 1), "rotation": (0, 0, 0, 1)}
PAINT = {"korrath": (1024, 87), "voidmaul": (2048, 85), "pyrefang": (1024, 79)}


def picture(name, image, data):
    if name not in PAINT:
        return data
    from PIL import Image

    size, quality = PAINT[name]
    pic = Image.open(io.BytesIO(data))
    if "A" in pic.getbands() and pic.getextrema()[-1] != (255, 255):
        return data  # Pyrefang's translucent flame mask
    if image["mimeType"] == "image/jpeg" and max(pic.size) <= size:
        # Never put an already packed picture through another lossy encode.
        sample = io.BytesIO()
        Image.new("RGB", (8, 8)).save(sample, "JPEG", quality=quality, subsampling=0)
        if pic.quantization == Image.open(sample).quantization:
            return data
    pic = pic.convert("RGB")
    pic.thumbnail((size, size), Image.Resampling.BOX)
    buf = io.BytesIO()
    pic.save(buf, "JPEG", quality=quality, subsampling=0, optimize=True)
    image["mimeType"] = "image/jpeg"
    return buf.getvalue()


def compact(doc, key, refs):
    """Renumber only live records, in source order. References can be shared."""
    refs = [(obj, field) for obj, field in refs if field in obj]
    live = sorted({obj[field] for obj, field in refs})
    index = {old: new for new, old in enumerate(live)}
    for obj, field in refs:
        obj[field] = index[obj[field]]
    if live:
        doc[key] = [doc[key][i] for i in live]
    else:
        doc.pop(key, None)
    return live


def materials(doc, views, name):
    textures = []
    for mat in doc.get("materials", []):
        for slot in ("normalTexture", "emissiveTexture", "occlusionTexture"):
            mat.pop(slot, None)
        pbr = mat.get("pbrMetallicRoughness", {})
        pbr.pop("metallicRoughnessTexture", None)
        if "baseColorTexture" in pbr:
            textures.append((pbr["baseColorTexture"], "index"))
    compact(doc, "textures", textures)
    textures = doc.get("textures", [])
    compact(doc, "samplers", [(t, "sampler") for t in textures])
    compact(doc, "images", [(t, "source") for t in textures])
    seen = {}
    for i, image in enumerate(doc.get("images", [])):
        v = image["bufferView"]
        views[v] = picture(name, image, views[v])
        seen.setdefault(views[v], i)
    for tex in textures:
        tex["source"] = seen[views[doc["images"][tex["source"]]["bufferView"]]]
    compact(doc, "images", [(t, "source") for t in textures])


def clips(doc, views, tolerance):
    access = doc["accessors"]
    buffers = doc["bufferViews"]

    def rows(i):
        a = access[i]
        v = a["bufferView"]
        if a["componentType"] != 5126 or "byteStride" in buffers[v]:
            raise ValueError("Expected tightly packed float animation data")
        width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
        start = a.get("byteOffset", 0)
        data = views[v][start:start + width * 4 * a["count"]]
        return list(struct.iter_unpack(f"<{width}f", data))

    endpoints = {}

    def store(i, samples, *, same_range=False):
        a = access[i]
        vals = [value for row in samples for value in row]
        blob = struct.pack(f"<{len(vals)}f", *vals)
        entry = dict(a, byteOffset=0, count=len(samples), bufferView=len(views))
        if a["type"] == "SCALAR" and not same_range:
            entry.update(min=[vals[0]], max=[vals[-1]])
        access.append(entry)
        buffers.append({"buffer": 0, "byteLength": len(blob)})
        views.append(blob)
        return len(access) - 1

    def shorten(i):
        if i not in endpoints:
            pairs = rows(i)
            endpoints[i] = store(i, [pairs[0], pairs[-1]], same_range=True)
        return endpoints[i]

    for clip in doc.get("animations", []):
        keep = []
        clocks = [rows(s["input"]) for s in clip["samplers"]]
        start, end = min(t[0] for t in clocks), max(t[-1] for t in clocks)
        for ch in clip["channels"]:
            target = ch["target"]
            path = target["path"]
            sampler = clip["samplers"][ch["sampler"]]
            if path in DEFAULT and sampler.get("interpolation", "LINEAR") in ("LINEAR", "STEP"):
                node = doc["nodes"][target["node"]]
                rest = node.get(path, DEFAULT[path])
                values = rows(sampler["output"])
                signs = (1, -1) if path == "rotation" else (1,)
                if all(any(all(abs(x - sign * y) <= tolerance for x, y in zip(q, rest))
                           for sign in signs) for q in values):
                    continue
                if len(values) == 1 and start != end:
                    sampler["input"] = store(sampler["input"], [start, end])
                    sampler["output"] = store(sampler["output"], values * 2)
                elif len(values) > 2 and all(q == values[0] for q in values):
                    for key in ("input", "output"):
                        sampler[key] = shorten(sampler[key])
            keep.append(ch)
        clip["channels"] = keep
        compact(clip, "samplers", [(c, "sampler") for c in keep])
        if not keep:
            raise ValueError(f"{clip['name']} has no motion to carry its duration")
        # glTF stores no clip length. Preserve both ends of a hold if the
        # channel that owned the first or last timestamp was dropped.
        clocks = [rows(s["input"]) for s in clip["samplers"]]
        early = min(t[0] for t in clocks) > start
        late = max(t[-1] for t in clocks) < end
        if early or late:
            for ch in keep:
                s = clip["samplers"][ch["sampler"]]
                if ch["target"]["path"] not in DEFAULT or s.get("interpolation") == "CUBICSPLINE":
                    continue
                times, values = rows(s["input"]), rows(s["output"])
                if values == [values[0]] * len(values):
                    times = [start, end]
                else:
                    if early:
                        times.insert(0, start)
                        values.insert(0, values[0])
                    if late:
                        times.append(end)
                        values.append(values[-1])
                    s["output"] = store(s["output"], values)
                s["input"] = store(s["input"], times)
                break
            else:
                raise ValueError(f"{clip['name']} has no channel for its terminal hold")


def pack(raw, name):
    length = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20 + length])
    if len(doc["buffers"]) != 1 or any("sparse" in a for a in doc["accessors"]):
        raise ValueError("Expected one embedded buffer and dense accessors")
    if any("extensions" in v for v in doc["bufferViews"]):
        raise ValueError("Body packing expects uncompressed buffer views")
    data = raw[28 + length:]
    views = []
    for view in doc["bufferViews"]:
        start = view.get("byteOffset", 0)
        views.append(data[start:start + view["byteLength"]])
    materials(doc, views, name)
    # Large creature mounts amplify local errors, especially the Ascendant.
    clips(doc, views, 1e-7 if name in ("voidmaul", "pyrefang") else REST_ERROR)
    refs = [(skin, "inverseBindMatrices") for skin in doc.get("skins", [])]
    for mesh in doc["meshes"]:
        for p in mesh["primitives"]:
            refs.append((p, "indices"))
            for attrs in [p["attributes"], *p.get("targets", [])]:
                refs.extend((attrs, k) for k in attrs)
    for anim in doc.get("animations", []):
        refs.extend((s, key) for s in anim["samplers"] for key in ("input", "output"))
    compact(doc, "accessors", refs)
    live = doc["accessors"] + doc.get("images", [])
    order = compact(doc, "bufferViews", [(a, "bufferView") for a in live])
    data = bytearray()
    for v, index in zip(doc["bufferViews"], order):
        blob = views[index]
        v.update(byteOffset=len(data), byteLength=len(blob))
        data.extend(blob)
        data.extend(bytes(-len(data) % 4))
    doc["buffers"][0]["byteLength"] = len(data)
    text = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    return (struct.pack("<4s4I", b"glTF", 2, 28 + len(text) + len(data), len(text), 0x4e4f534a)
            + text + struct.pack("<I4s", len(data), b"BIN\0") + data)


def finish_paint(path, name):
    """Blender uses the host Python for Pillow, including on renamed trial exports."""
    import subprocess
    subprocess.run(["python3", __file__, "--paint", name, str(path)], check=True)
    return PAINT[name][0]


def finish(path, source=None, paint=None):
    target = Path(path)
    raw = Path(source or path).read_bytes()
    result = pack(raw, paint or target.stem)
    target.write_bytes(result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--paint", choices=PAINT)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path, nargs="?")
    args = parser.parse_args()
    finish(args.target or args.source, args.source, args.paint)
