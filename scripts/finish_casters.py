"""Repair the two packed, dense 24 fps exports without a material round trip.

python3 scripts/finish_casters.py source.glb destination.glb
See docs/sylra-model.md and docs/elowen-model.md for the pinned inputs.
Node indices and bind frames below belong to these exact two exports.
"""

import hashlib
import sys
import json
import struct
import numpy as np
from pathlib import Path


def acc(i):
    if i in added:
        return added[i]
    a = d["accessors"][i]
    v = d["bufferViews"][a["bufferView"]]
    return np.frombuffer(
        buf,
        {5121: "u1", 5123: "u2", 5125: "u4", 5126: "f4"}[a["componentType"]],
        count=a["count"] * {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]],
        offset=v.get("byteOffset", 0) + a.get("byteOffset", 0),
    ).reshape(a["count"], -1)


def mats(a=None):
    n = max((len(acc(s["input"])) for s in a["samplers"]), default=1) if a else 1
    v = {
        k: np.tile(np.array([o.get(k, z) for o in N], float), (n, 1, 1))
        for k, z in zip(
            ["translation", "rotation", "scale"], [[0] * 3, [0, 0, 0, 1], [1] * 3]
        )
    }
    for c in a["channels"] if a else []:
        t = c["target"]
        s = a["samplers"][c["sampler"]]
        w = acc(s["output"])
        if len(w) != n and len(w) > 1:
            w = np.array(
                [
                    np.interp(
                        np.linspace(0, acc(s["input"])[-1, 0], n),
                        acc(s["input"]).ravel(),
                        component,
                    )
                    for component in w.T
                ]
            ).T
        v[t["path"]][:, t["node"]] = w
    x, y, z, w = np.moveaxis(v["rotation"], -1, 0)
    m = np.tile(np.eye(4), (n, len(N), 1, 1))
    m[:, :, :3, :3] = (
        np.stack(
            [
                1 - 2 * (y * y + z * z),
                2 * (x * y - z * w),
                2 * (x * z + y * w),
                2 * (x * y + z * w),
                1 - 2 * (x * x + z * z),
                2 * (y * z - x * w),
                2 * (x * z - y * w),
                2 * (y * z + x * w),
                1 - 2 * (x * x + y * y),
            ],
            -1,
        ).reshape(n, len(N), 3, 3)
        * v["scale"][:, :, None, :]
    )
    m[:, :, :3, 3] = v["translation"]

    def walk(i):
        for j in N[i].get("children", []):
            m[:, j] = m[:, i] @ m[:, j]
            walk(j)

    for i in d["scenes"][0]["nodes"]:
        walk(i)
    return m


def mesh(i, m):
    o = N[i]
    pr = d["meshes"][o["mesh"]]["primitives"][0]
    a = pr["attributes"]
    pos = acc(a["POSITION"])
    tri = acc(pr["indices"]).reshape(-1, 3)
    if "skin" not in o:
        return pos @ m[:, i, :3, :3].transpose(0, 2, 1) + m[:, i, None, :3, 3], tri
    s = d["skins"][o["skin"]]
    j = acc(a["JOINTS_0"])
    wt = acc(a["WEIGHTS_0"])
    inv = acc(s["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    mat = (m[:, s["joints"]] @ inv)[:, :, :3, :]
    pt = np.c_[pos, np.ones(len(pos))]
    return sum(
        np.einsum("fnij,nj->fni", mat[:, idx], pt) * weight[None, :, None]
        for idx, weight in zip(j.T, wt.T)
    ), tri


def add(data, kind):
    raw = np.array(data, "<f").tobytes()
    v = {"buffer": 0, "byteLength": len(raw), "byteOffset": len(buf) + len(buf_extra)}
    d["bufferViews"].append(v)
    buf_extra.extend(raw)
    item = {
        "bufferView": len(d["bufferViews"]) - 1,
        "componentType": 5126,
        "count": len(data),
        "type": kind,
    }
    if kind == "SCALAR":
        item.update(min=[float(min(data))], max=[float(max(data))])
    d["accessors"].append(item)
    added[len(d["accessors"]) - 1] = np.array(data, "<f").reshape(len(data), -1)
    return len(d["accessors"]) - 1


def channel(a, i, key, x, times):
    a["channels"].append(
        {"sampler": len(a["samplers"]), "target": {"node": i, "path": key}}
    )
    a["samplers"].append(
        {"input": times, "output": add(x, "VEC4" if key == "rotation" else "VEC3")}
    )


def curves(a):
    return {
        (c["target"]["node"], c["target"]["path"]): acc(
            a["samplers"][c["sampler"]]["output"]
        )
        for c in a["channels"]
    }


def write(dest):
    output = buf + buf_extra
    for i, x in added.items():
        acc_view = d["bufferViews"][d["accessors"][i]["bufferView"]]
        start = acc_view["byteOffset"]
        output[start : start + x.nbytes] = x.tobytes()
    d["buffers"][0]["byteLength"] = len(output)
    head = json.dumps(d, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    Path(dest).write_bytes(
        struct.pack(
            "<4sIII4s", b"glTF", 2, 28 + len(output) + len(head), len(head), b"JSON"
        )
        + head
        + struct.pack("<I4s", len(output), b"BIN\0")
        + output
    )


def resample(a, keys):
    n = len(next(iter(curves(a).values())))
    frames = np.interp(np.arange(n), *zip(*keys))
    for (i, key), v in curves(a).items():
        if names[i].startswith(
            ("DEF-robe", "DEF-lock", "Skirt_", "Hair_", "L_Sleeve", "R_Sleeve")
        ):
            continue
        if len(v) == 1:
            continue
        assert len(v) == n
        v[:] = np.array([np.interp(frames, np.arange(n), q) for q in v.T]).T
        if key == "rotation":
            v /= np.linalg.norm(v, axis=1)[:, None]


def recoil(source, peak):
    a = {"name": "Hit", "channels": [], "samplers": []}
    time = add(np.arange(10) / 24, "SCALAR")
    for (i, key), v in curves(anims[source]).items():
        if len(v) == 1:
            continue
        x = v[
            np.rint(
                np.interp(np.arange(10), [0, 2, 4, 9], [0, peak, peak - 1, 0])
            ).astype(int)
        ]
        channel(a, i, key, x, time)
    d["animations"].append(a)
    anims["Hit"] = a


def shift(a, ids, delta):
    cs = curves(a)
    for i in ids:
        cs[i, "translation"][:] += delta


def smooth(x):
    t = np.clip(x, 0, 1)
    return t * t * (3 - 2 * t)


def lift(a, bones, parts, target=0):
    m = mats(a)
    low = np.minimum.reduce([mesh(i, m)[0][:, :, 1].min(1) for i in parts])
    shift(a, bones, np.c_[low * 0, np.maximum(target - low, 0), low * 0])


def hinge_helpers(parts, parent):
    # Keep a cross section around each bend on the bisector. Use the
    # nearest rotation to the blended transforms, stripping shear and scale.
    skin = d["skins"][0]
    joints = skin["joints"]
    bind = acc(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    poses = [(a, mats(a)) for a in anims.values()]
    inverse = list(bind)
    for i, bones in parts:
        attr = d["meshes"][N[i]["mesh"]]["primitives"][0]["attributes"]
        js = acc(attr["JOINTS_0"])
        ws = acc(attr["WEIGHTS_0"])
        v = acc(attr["POSITION"]).astype(float)
        if "Arm" in names[i]:
            # The detached sleeve inherited trunk influence as far as the cuff.
            upper, lower, hand = bones
            for segment, end in [(upper, lower), (lower, hand)]:
                o = rest[0, segment, :3, 3]
                ax = rest[0, end, :3, 3] - o
                t = (v - o) @ ax / (ax @ ax)
                w = smooth(t / 0.24) * smooth((1 - t) / 0.2)
                mix = np.c_[ws * (1 - w[:, None]), w]
                slots = np.c_[js, np.full(len(w), joints.index(segment))]
                top = np.argsort(-mix, axis=1)[:, :4]
                mix = np.take_along_axis(mix, top, axis=1)
                js[:] = np.take_along_axis(slots, top, axis=1)
                ws[:] = mix / mix.sum(1, keepdims=True)
        for prev, bone in zip(bones, bones[1:]):
            left = joints.index(prev)
            right = joints.index(bone)
            pivot = rest[0, bone, :3, 3]
            x = pivot - rest[0, prev, :3, 3]
            x /= np.linalg.norm(x)
            z = (v - pivot) @ x
            extent = 0.021 if "Arm" in names[i] else 0.03 if i != 87 else 0.043
            active = ((v[:, 0] < 0) if i == 87 else True) & (abs(z) < extent)
            node = len(N)
            N.append({"name": "Bend_" + names[bone], "translation": pivot.tolist()})
            N[parent]["children"].append(node)
            inv = np.eye(4)
            inv[:3, 3] = -pivot
            inverse.append(inv)
            for a, m in poses:
                delta = (m[:, prev] @ bind[left] + m[:, bone] @ bind[right])[:, :3, :3]
                u, singular, vh = np.linalg.svd(delta)
                rot = u @ vh
                # Unit quaternion of the proper rotation.
                (aa, b, c), (e, h, f), (g, k, zz) = rot.transpose(1, 2, 0)
                K = np.array(
                    [
                        [aa - h - zz, b + e, c + g, k - f],
                        [b + e, h - aa - zz, f + k, c - g],
                        [c + g, f + k, zz - aa - h, e - b],
                        [k - f, c - g, e - b, aa + h + zz],
                    ]
                )
                q = np.linalg.eigh(K.transpose(2, 0, 1))[1][:, :, -1]
                q[1:] *= np.cumprod(np.where((q[1:] * q[:-1]).sum(1) < 0, -1.0, 1.0))[
                    :, None
                ]
                time = a["samplers"][0]["input"]
                channel(a, node, "rotation", q, time)
                # The long knee triangles bridge the band. Compensate residual
                # linear blend shrink in proportion to the measured bend.
                if i in (79, 80) and prev == bones[0]:
                    channel(
                        a,
                        node,
                        "scale",
                        np.repeat(
                            (1 + 0.55 * np.maximum(0, 1 - singular[:, 2] / 2))[:, None],
                            3,
                            1,
                        ),
                        time,
                    )
                channel(a, node, "translation", m[:, bone, :3, 3], time)
            # Blend on both sides, with the old owner at the edge of the band.
            w = smooth((1 - abs(z[active]) / extent) * 1.8)
            new = np.c_[ws[active] * (1 - w[:, None]), w]
            idx = np.c_[js[active], np.full(len(w), len(joints))]
            top = np.argsort(-new, axis=1)[:, :4]
            new = np.take_along_axis(new, top, axis=1)
            js[active] = np.take_along_axis(idx, top, axis=1)
            ws[active] = new / new.sum(1, keepdims=True)
            joints.append(node)
        # A sleeve can already carry its new owner. Blender assigns one
        # weight per joint and otherwise keeps only the last of two slots.
        for slot in range(1, 4):
            for prior in range(slot):
                same = js[:, slot] == js[:, prior]
                ws[same, prior] += ws[same, slot]
                ws[same, slot] = 0
    skin["inverseBindMatrices"] = add(np.array(inverse).transpose(0, 2, 1), "MAT4")


# Side, rise and advance in match units, then pitch, turn and bank in degrees.
# Load the cane on the right, open away from it on the shield. The short
# calls keep settling after the instant effect. Overgrowth has a second beat.
WEIGHT = {
    "Attack": ((-0.09, -0.07, 0.13, 8, 6, 1),
               [(0, 0), (4, -0.17), (9, 1), (12, 1.07), (21, 0.25), (34, 0)]),
    "Cast_Q": ((-0.06, -0.105, 0.157, 11, 7, 0),
               [(0, 0), (2, 0.88), (7, 1.13), (13, 0.95), (25, 0.25), (41, 0)]),
    "Cast_W": ((-0.21, -0.094, 0.107, 11, -5, -4),
               [(0, 0), (2, 0.83), (8, 1.14), (18, 0.85), (31, 0.18), (44, 0)]),
    "Cast_E": ((0.175, -0.054, -0.13, -7, -8, -4),
               [(0, 0), (2, 0.86), (6, 1.04), (17, 0.88), (31, 0.36), (43, 0)]),
    "Cast_R": ((-0.135, -0.223, 0.15, 12, -9, -1),
               [(0, 0), (2, 0.32), (9, 0.48), (18, 0.15), (30, 1), (32, 1.02),
                (39, 0.16), (53, 0.13), (74, 0)]),
}


def cast_weight(a):
    from korrath_rig import X, Y, Z, align, matrix, norm, quat, rot, unit

    pose, keys = WEIGHT[a["name"]]
    cs = curves(a)
    world = mats(a)
    cane = mesh(82, world)[0]
    upper = [i for i in N[84]["children"] if 26 <= i <= 74 or i == 82]
    trail = np.zeros(3)
    for f, m in enumerate(world):
        weight = sum((y - x) * smooth((f - i) / (j - i))
                     for (i, x), (j, y) in zip(keys, keys[1:]))
        pitch, turn, bank = np.array(pose[3:]) * weight
        lean = rot(Y, turn) @ rot(X, pitch) @ rot(Z, bank)
        hip = m[74, :3, 3]
        delta = np.array(pose[:3]) * (weight / 3.90525)
        # W plants on two. Rise behind the second staff lift before
        # the hand comes back down.
        if a["name"] == "Cast_W":
            delta[1] += weight * 0.08 * smooth((f - 3) / 7) / 3.90525
        # When the ferrule bears weight it limits how far the hips can drop.
        floor = (cane[f] - hip) @ lean[1] + hip[1]
        delta[1] = max(delta[1], 0.0003 - floor.min())

        def swing(i, r):
            track = cs[i, "rotation"]
            q = quat(r)
            track[f] = -q if q @ track[f] < 0 else q

        # The exported shoulders, fingers, locks and cane are siblings of
        # the spine. Carry their existing animation in the same frame.
        for i in upper:
            at = cs[i, "translation"][f]
            at[:] = hip + delta + lean @ (at - hip)
            swing(i, lean @ matrix(cs[i, "rotation"][f]))
        for i in (8, 9):
            cs[i, "translation"][f] += delta
        # The two links of each panel are independent in this export.
        # The waist follows the hips and the lower link trails them.
        for i in range(10, 26, 2):
            cs[i, "translation"][f] += delta
            cs[i + 1, "translation"][f] += 0.72 * delta + 0.28 * trail
        trail = delta

        # Fold the legs in their original bend planes, keeping the support
        # points and both boots' orientations. Preserve the authored scales.
        for i in (3, 7):
            top, knee, foot = m[[i, i - 1, i - 2], :3, 3]
            u, v = knee - top, foot - knee
            axis = foot - top - delta
            length = norm(axis)
            axis = unit(axis)
            along = (length**2 + u @ u - v @ v) / (2 * length)
            pole = unit(u - axis * (u @ axis))
            bend = along * axis + np.sqrt(max(0, u @ u - along**2)) * pole
            thigh = align(u, bend)
            shin = align(v, foot - top - delta - bend)
            old = [matrix(cs[j, "rotation"][f]) for j in (i, i - 1, i - 2)]
            first = thigh @ old[0]
            second = shin @ old[0] @ old[1]
            cs[i, "translation"][f] += delta
            swing(i, first)
            swing(i - 1, first.T @ second)
            swing(i - 2, second.T @ old[0] @ old[1] @ old[2])


def sylra():
    # Keep the original hand paths and lengths. The first call opens the field.
    recoil("Death", 5)
    for key, frames in {
        "Q": [(0, 0), (1, 7), (2, 11), (6, 15), (35, 35), (48, 48)],
        "W": [(0, 0), (2, 4), (5, 5), (48, 48)],
        "E": [(0, 0), (2, 10), (8, 15), (30, 30), (48, 48)],
        "R": [(0, 0), (2, 8), (20, 21), (30, 30), (80, 80)],
    }.items():
        resample(anims["Cast_" + key], frames)
    for name, a in anims.items():
        m = mats(a)
        f = np.arange(len(m))
        zero = f * 0
        if name == "Death":
            # Let both legs trail the rolling pelvis inside the robe. The original
            # left shin spun nearly half a turn under the hip during the fall.
            for i in range(8):
                q = curves(a)[i, "rotation"]
                base = np.array(N[i]["rotation"])
                if i in (3, 7):
                    x, y, z, t = base
                    angle = (
                        np.arccos(
                            np.clip(
                                (m[:, i, 1, 3] - (0.083 if i == 3 else 0.157)) / 0.45,
                                -1,
                                1,
                            )
                        )
                        / 2
                    )
                    c = np.cos(angle)
                    s = np.sin(angle)
                    base = np.c_[
                        x * c + y * s, y * c - x * s, z * c - t * s, t * c + z * s
                    ]
                else:
                    base = np.broadcast_to(base, q.shape)
                q += smooth((f - 6) / 21)[:, None] * (
                    base * np.where(((q * base).sum(1)) < 0, -1.0, 1.0)[:, None] - q
                )
                q /= np.linalg.norm(q, axis=1)[:, None]
            # The cane falls away from the head as the fingers open.
            shift(
                a,
                [82],
                np.c_[-0.18 * smooth((f - 11) / 8), zero, 0.24 * smooth((f - 16) / 10)],
            )
            # The head inherits the neck roll. Correct in rig space.
            brim = mesh(77, m)[0][:, :, 1].min(1)
            shift(
                a,
                [68],
                np.linalg.solve(
                    m[:, 69, :3, :3],
                    np.c_[zero, np.maximum(0.001 - brim, 0), zero][:, :, None],
                )[:, :, 0],
            )
            for i in [3, 7]:
                lift(a, [i], [79 if i == 3 else 80], 0.0004)
            shift(a, [3], np.c_[zero, smooth((f - 19) / 7) * 0.073, zero])
            shift(
                a,
                [3, 7],
                np.c_[zero, 0.023 * smooth((f - 24) / 4) * smooth((35 - f) / 5), zero],
            )
        else:
            # Steer the staff's crown past the hat about the centre of the grip.
            q = curves(a)[82, "rotation"]
            v = q.copy()
            ang = np.full(len(f), 0.018 if name in ("Idle", "Walk") else 0.037)
            # Let the heel of the shaft follow the withdrawing hand on Q.
            if name == "Cast_Q":
                ang -= 0.012 * smooth((f - 16) / 5) * smooth((26 - f) / 5)
            s = np.sin(ang / 2)
            c = np.cos(ang / 2)
            q[:, 0] = c * v[:, 0] - s * v[:, 1]
            q[:, 1] = s * v[:, 0] + c * v[:, 1]
            q[:, 2] = c * v[:, 2] + s * v[:, 3]
            q[:, 3] = c * v[:, 3] - s * v[:, 2]
            shift(a, [82], (m[:, 82, :3, 1] - mats(a)[:, 82, :3, 1]) * 0.51)
        grip = 0.008 if name in ("Idle", "Walk") else 0.021
        if name == "Idle":
            # The brim dips toward the staff on the last breath.
            grip += 0.008 * smooth((f - 54) / 15) * smooth((96 - f) / 9)
        shift(a, [82], np.c_[zero - grip, zero, zero])
        lift(a, [82], [82], 0.0003)
        if name in WEIGHT:
            cast_weight(a)
        if name == "Walk":
            for i in [3, 7]:
                lift(a, [i], [79 if i == 3 else 80], 0.0001)


def elowen():
    recoil("Attack", 8)
    for key, frames in {
        "Q": [(0, 0), (1, 10), (2, 14), (6, 17), (36, 36)],
        "W": [(0, 0), (2, 9), (10, 15), (43, 43)],
        "E": [(0, 0), (2, 5), (12, 12)],
        # Keep the rise and crest, then rejoin the original recovery
        # before the wrists descend through the trailing sleeves.
        "R": [(0, 0), (2, 15), (12, 23), (26, 26), (58, 58)],
    }.items():
        resample(anims["Cast_" + key], frames)

    # Clear the lowest pointed toe with the root. Travel already clears
    # the floor. Keep all local cloth curves on their original keys.
    for name, a in anims.items():
        if name != "Glide":
            curves(a)[83, "translation"][:, 1] += 0.016
            lift(a, [83], [87], 0.0001)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    p = Path(sys.argv[1])
    raw = p.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    sylra_file = (
        digest == "b77dbff1889ad5ac422407eed682af21907cdca56f4f543fd88175183fbafd3c"
    )
    if (
        not sylra_file
        and digest != "3e0af43113a9b01499294fb9ea65e4502ca1482d3fcd1597dba9f6868d98845c"
    ):
        raise SystemExit("Expected the original Sylra or Elowen export from 6e74d71c")
    buf_extra = bytearray()
    off = 20 + struct.unpack_from("<I", raw, 12)[0]
    d = json.loads(raw[20:off])
    buf = bytearray(raw[off + 8 :])
    N = d["nodes"]
    names = [n.get("name", "") for n in N]
    added = {}
    rest = mats()
    anims = {a["name"]: a for a in d["animations"]}
    # Blender shares identical sampler output between clips. Separate them before retiming.
    seen = set()
    for a in anims.values():
        for s in a["samplers"]:
            i = s["output"]
            if i in seen:
                s["output"] = add(acc(i), d["accessors"][i]["type"])
            seen.add(i)

    if sylra_file:
        sylra()
        hinge_helpers(
            [(75, [33, 32, 31]), (76, [52, 51, 50]), (79, [3, 2, 1]), (80, [7, 6, 5])],
            84,
        )
    else:
        elowen()
        hinge_helpers([(87, [15, 12])], 91)
    write(sys.argv[2])
    import pack_body
    pack_body.finish(sys.argv[2])
