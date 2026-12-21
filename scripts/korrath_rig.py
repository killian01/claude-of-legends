import json
import math
import struct
from pathlib import Path

import pack_body

import numpy as np
from numpy.linalg import norm

v = np.array
X, Y, Z = np.eye(3)
I = np.eye(3)


def unit(a):
    return a / norm(a)


def cross(a, b):
    x, y, z = a
    return v([y * b[2] - z * b[1], z * b[0] - x * b[2], x * b[1] - y * b[0]])


def skew(a):
    x, y, z = a
    return v([[0, -z, y], [z, 0, -x], [-y, x, 0]])


def rot(a, d):
    k = skew(unit(a))
    t = math.radians(d)
    return I + math.sin(t) * k + (1 - math.cos(t)) * k @ k


def align(a, b):
    a, b = unit(a), unit(b)
    k = skew(cross(a, b))
    return I + k + k @ k / (1 + a @ b)


def matrix(q):
    k = skew(v(q[:3]))
    return I + 2 * (q[3] * k + k @ k)


def quat(m):
    # Largest eigenvector of the symmetric quaternion product.
    p = v([m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1]])
    return np.linalg.eigh(
        np.block([[m + m.T - I * m.trace(), p[:, None]], [p[None, :], v([[m.trace()]])]])
    )[1][:, -1]


class File:
    def __init__(self, path):
        data = Path(path).read_bytes()
        n = 20 + struct.unpack_from("<I", data, 12)[0]
        self.g = json.loads(data[20:n])
        self.buf = bytearray(data[n + 8 :])

    def read(self, i):
        acc = self.g["accessors"][i]
        buf = self.g["bufferViews"][acc["bufferView"]]
        return np.frombuffer(
            self.buf,
            {5126: "<f", 5121: "B", 5123: "<H", 5125: "<I"}[acc["componentType"]],
            offset=buf.get("byteOffset", 0),
            count=buf["byteLength"] // {5126: 4, 5121: 1, 5123: 2, 5125: 4}[acc["componentType"]],
        ).reshape(acc["count"], -1)


S = 4.7 / 170


class Rig(File):
    scale = S

    def __init__(self, path):
        super().__init__(path)
        self.names = [b["name"] for b in self.g["nodes"]]
        self.ids = self.g["skins"][0]["joints"]
        self.parent = {i: p for p, b in enumerate(self.g["nodes"]) for i in b.get("children", [])}
        self.bind = self.pose()
        self.xyz = self.read(0).astype(float) * self.scale * 100
        self.j = self.read(3)
        self.w = self.read(4)

    def pose(self, clip=None, f=0):
        local = {}
        if clip:
            a = next(a for a in self.g["animations"] if a["name"] == clip)
            for c in a["channels"]:
                t = c["target"]
                values = self.read(a["samplers"][c["sampler"]]["output"])
                local[t["node"], t["path"]] = values[min(f, len(values) - 1)]
        p = {25: (np.zeros(3), I)}
        for i in self.ids:
            b = self.g["nodes"][i]
            o, r = p[self.parent[i]]
            p[i] = (
                o + r @ v(local.get((i, "translation"), b["translation"])) * self.scale,
                r @ matrix(local.get((i, "rotation"), b["rotation"])),
            )
        return p

    def deform(self, pose):
        r = v([pose[i][1] @ self.bind[i][1].T for i in self.ids])
        t = v([pose[i][0] - m @ self.bind[i][0] for i, m in zip(self.ids, r)])
        return sum(
            (np.einsum("ijk,ik->ij", r[j], self.xyz) + t[j]) * w[:, None]
            for j, w in zip(self.j.T, self.w.T)
        )

    def armor(self):
        # The same joint palette on the reduced mesh. The decimator left
        # several boot vertices below the sole plane.
        extras = self.g["asset"].setdefault("extras", {})
        if extras.get("plateWeights"):
            return
        assert self.names[23] == "Hips" and self.names[16] == "RightHand"
        self.read(0)[:, 1] = np.maximum(self.read(0)[:, 1], 0)
        self.g["accessors"][0]["min"][1] = 0
        owner = v(self.ids)[self.j[np.arange(len(self.w)), self.w.argmax(1)]]
        limb = np.isin(owner, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 16, 17, 18])
        w = self.w[limb].astype(float) ** 8
        self.w[limb] = w / w.sum(axis=1, keepdims=True)
        # Heel edges were almost evenly shared with the shin. The entire
        # bottom of a boot must translate with the foot, including the bevel.
        sole = self.xyz[:, 1] < 0.29
        self.j[sole, 0] = np.where(self.xyz[sole, 0] > 0, self.ids.index(1), self.ids.index(5))
        self.w[sole] = [1, 0, 0, 0]
        extras["plateWeights"] = True

    def write(self, path, actions=None):
        g = self.g
        data = bytearray(self.buf)
        if actions:
            # Mesh, embedded atlas and inverse binds precede all animation.
            first = g["accessors"][6]["bufferView"] + 1
            del data[g["bufferViews"][first]["byteOffset"] :]
            del g["accessors"][7:]
            del g["bufferViews"][first:]
            g["animations"] = []

            def store(rows, kind):
                raw = np.asarray(rows, dtype="<f").tobytes()
                acc = dict(
                    bufferView=len(g["bufferViews"]), componentType=5126, count=len(rows), type=kind
                )
                if kind == "SCALAR":
                    acc.update(min=[0], max=[float(rows[-1])])
                g["bufferViews"].append(dict(buffer=0, byteLength=len(raw), byteOffset=len(data)))
                data.extend(raw)
                g["accessors"].append(acc)
                return len(g["accessors"]) - 1

            for name, (times, poses) in actions.items():
                a = dict(name=name, samplers=[], channels=[])
                g["animations"].append(a)
                clock = store(times, "SCALAR")

                def track(i, path, values, kind):
                    a["channels"].append(
                        dict(sampler=len(a["samplers"]), target=dict(node=i, path=path))
                    )
                    a["samplers"].append(dict(input=clock, output=store(values, kind)))

                track(23, "translation", [p[23][0] / self.scale for p in poses], "VEC3")
                for i in self.ids:
                    keys = []
                    for p in poses:
                        q = quat(p[self.parent[i]][1].T @ p[i][1])
                        keys.append(-q if keys and keys[-1] @ q < 0 else q)
                    track(i, "rotation", keys, "VEC4")
        g["buffers"][0]["byteLength"] = len(data)
        meta = json.dumps(g, separators=(",", ":")).encode()
        meta += b" " * (-len(meta) % 4)
        head = struct.pack("<4sIII4s", b"glTF", 2, len(meta) + len(data) + 28, len(meta), b"JSON")
        Path(path).write_bytes(head + meta + struct.pack("<I4s", len(data), b"BIN\0") + data)
        pack_body.finish(path)
