"""The coat of Ysmer hangs on its own bones, never on her shins.

Six chains of two links stand round the belt. Each frame a chain is swung out just
enough for the legs behind it, lies on the floor when she is down, and trails a
little behind the hips."""

from math import acos, atan2, cos, degrees, hypot, pi, radians, sin

from mathutils import Quaternion, Vector

NAMES = ("FL", "SL", "BL", "BR", "SR", "FR")
ANGLES = [radians(-60 + 60 * i) for i in range(6)]
MID = Vector((0, -0.005, 0))
# Heights of the two hinges and of the hem, and the cloth's distance from the middle.
Z = (0.475, 0.32, 0.12)
R = {"F": (0.105, 0.125, 0.135), "S": (0.115, 0.150, 0.185), "B": (0.060, 0.085, 0.105)}
FLESH = 0.047


def ramp(x, a, b):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def bones(rig):
    edit = rig.data.edit_bones
    for name, angle in zip(NAMES, ANGLES):
        o = Vector((cos(angle), sin(angle), 0))
        parent = edit["Hip"]
        at = [MID + o * r + Vector((0, 0, z)) for r, z in zip(R[name[0]], Z)]
        for i in (0, 1):
            b = edit.new(f"Coat{name}{i + 1}")
            b.head, b.tail, b.parent = at[i], at[i + 1], parent
            parent = b


def shells(body):
    """The vertices of the cloth: whole pieces of the mesh, told from the legs inside."""
    where, link = {}, list(range(len(body.data.vertices)))

    def find(i):
        while link[i] != i:
            link[i] = link[link[i]]
            i = link[i]
        return i

    for v in body.data.vertices:
        key = tuple(round(c, 5) for c in v.co)
        link[find(v.index)] = find(where.setdefault(key, v.index))
    for e in body.data.edges:
        link[find(e.vertices[0])] = find(e.vertices[1])
    pieces = {}
    for v in body.data.vertices:
        pieces.setdefault(find(v.index), []).append(v)
    cloth = set()
    for piece in pieces.values():
        low = [v for v in piece if v.co.z < 0.46]
        shin = [v for v in low if v.co.z < 0.34]
        if len(shin) > 2:
            low = shin
        leg = sum(hypot(abs(v.co.x) - 0.074, v.co.y + 0.012) < 0.06 for v in low)
        if low and leg < 0.45 * len(low) and max(v.co.z for v in low) > 0.105:
            cloth.update(v.index for v in piece)
    return cloth


def weigh(body):
    """Weights by place alone, so two shells that touch never part."""
    groups = body.vertex_groups
    if "CoatFL1" in groups:
        ours = {g.index for g in groups if g.name.startswith("Coat")}
        cloth = {
            v.index
            for v in body.data.vertices
            if sum(g.weight for g in v.groups if g.group in ours) > 0.01
        }
    else:
        cloth = shells(body)
        for name in NAMES:
            for i in (1, 2):
                groups.new(name=f"Coat{name}{i}")
    for i in cloth:
        v = body.data.vertices[i]
        if v.co.z >= 0.51:
            continue
        for g in [g.group for g in v.groups]:
            groups[g].remove([i])
        p = v.co - MID
        turn = ((atan2(p.y, p.x) - ANGLES[0]) % (2 * pi)) / (pi / 3)
        k = int(turn) % 6
        t = ramp(turn - int(turn), 0, 1)
        hang, fold = ramp(v.co.z, 0.51, 0.43), ramp(v.co.z, 0.39, 0.25)
        for n, w in ((NAMES[k], 1 - t), (NAMES[(k + 1) % 6], t)):
            groups[f"Coat{n}1"].add([i], w * hang * (1 - fold), "REPLACE")
            groups[f"Coat{n}2"].add([i], w * hang * fold, "REPLACE")
        if hang < 1:
            groups["Hip"].add([i], 1 - hang, "REPLACE")
    return cloth


def needs(legs, floor):
    """How far each chain's two links must swing out for these legs, in degrees."""
    result = []
    for name, angle in zip(NAMES, ANGLES):
        o, side = Vector((cos(angle), sin(angle), 0)), Vector((-sin(angle), cos(angle), 0))
        near = []
        for p in legs:
            q = p - MID
            if abs(q.dot(side)) < 0.13:
                near.append((q.dot(o) + FLESH - 0.25 * abs(q.dot(side)), p.z))
        r = R[name[0]]
        s, z, swing = r[0], Z[0], []
        for i in (0, 1):
            length = hypot(r[i + 1] - r[i], Z[i] - Z[i + 1])
            hang = atan2(r[i + 1] - r[i], Z[i] - Z[i + 1])
            most = hang
            for ps, pz in near:
                d = hypot(ps - s, pz - z)
                if ps > s and 0.03 < d < length * 1.12:
                    most = max(most, atan2(ps - s, z - pz))
            # The cloth lies down where the floor stops it.
            if z - length * cos(most) < floor + 0.006:
                most = max(most, acos(max(-0.2, min(1, (z - floor - 0.006) / length))))
            most = min(most, radians(112))
            swing.append(degrees(most - hang))
            s, z = s + length * sin(most), z - length * cos(most)
        result.append(swing)
    return result


def follow(wanted, hips, loop):
    """The cloth moves after the body: eased over the frames before, never inside a leg."""
    n = len(wanted)
    period = n - 1

    def at(f):
        return f % period if loop else max(0, min(n - 1, f))

    frames = []
    for f in range(n):
        gone = (hips[at(f)] - hips[at(f - 2)]) * 0.5
        if loop and period < 30:
            gone = gone + Vector((0, -0.030, 0))
        chains = []
        for k, angle in enumerate(ANGLES):
            drag = -gone.dot(Vector((cos(angle), sin(angle), 0))) * 260
            pair = []
            for i in (0, 1):
                late = [(0, 1), (1, 2), (2, 2), (3, 1)] if i else [(-1, 1), (0, 2), (1, 2), (2, 1)]
                eased = sum(w * wanted[at(f - d)][k][i] for d, w in late) / sum(w for _, w in late)
                pull = max(-6, min(14, drag * (1 + 0.6 * i)))
                pair.append(max(wanted[f][k][i], eased + pull))
            chains.append(pair)
        frames.append(chains)
    if not loop:
        # Every gesture opens and closes on the standing coat.
        frames[0] = wanted[0]
        if hips[-1].z > 0.4:
            frames[-1] = wanted[0]
    return frames


def pose(rig, chains):
    local = {}
    for name, angle, (first, second) in zip(NAMES, ANGLES, chains):
        axis = Vector((0, 0, -1)).cross(Vector((cos(angle), sin(angle), 0)))
        for i, turn in ((1, first), (2, second - first)):
            q = rig.data.bones[f"Coat{name}{i}"].matrix_local.to_quaternion()
            local[f"Coat{name}{i}"] = q.inverted() @ Quaternion(axis, radians(turn)) @ q
    return local
