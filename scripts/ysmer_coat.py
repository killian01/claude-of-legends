"""The coat of Ysmer hangs on its own bones, never on her shins.

Six chains of two links stand round the belt, and a seventh carries the tab
between the legs. Each frame a chain is swung out just
enough for the legs behind it, lies on the floor when she is down, and trails a
little behind the hips."""

from math import acos, atan2, cos, degrees, hypot, pi, radians, sin

from mathutils import Quaternion, Vector

NAMES = ("FL", "SL", "BL", "BR", "SR", "FR")
ANGLES = [radians(-60 + 60 * i) for i in range(6)]
# The tab in front swings on its own, straight ahead and never far.
CHAINS = NAMES + ("F",)
HEADINGS = ANGLES + [radians(-90)]
MOST = {"F": 40, "S": 60, "B": 60}
MOST_TAB = 17
MID = Vector((0, -0.005, 0))
# Heights of the two hinges and of the hem, and the cloth's distance from the middle.
Z = (0.53, 0.34, 0.12)
R = {"F": (0.080, 0.115, 0.135), "S": (0.095, 0.140, 0.185), "B": (0.040, 0.080, 0.105)}
FLESH = 0.036


def ramp(x, a, b):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def bones(rig):
    edit = rig.data.edit_bones
    for name, angle in zip(CHAINS, HEADINGS):
        o = Vector((cos(angle), sin(angle), 0))
        parent = edit["Hip"]
        at = [MID + o * r + Vector((0, 0, z)) for r, z in zip(R[name[0]], Z)]
        for i in (0, 1):
            b = edit.new(f"Coat{name}{i + 1}")
            b.head, b.tail, b.parent = at[i], at[i + 1], parent
            parent = b


def pieces_of(body):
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
    return list(pieces.values())


def shells(body):
    """The vertices of the cloth: whole pieces of the mesh, told from the legs inside."""
    cloth = set()
    for piece in pieces_of(body):
        low = [v for v in piece if v.co.z < 0.46]
        shin = [v for v in low if v.co.z < 0.34]
        if len(shin) > 2:
            low = shin
        leg = sum(hypot(abs(v.co.x) - 0.074, v.co.y + 0.012) < 0.06 for v in low)
        if low and leg < 0.45 * len(low) and max(v.co.z for v in low) > 0.105:
            cloth.update(v.index for v in piece)
    return cloth


def tuck(body):
    """The skirt was cut straight at the hips and stood off them like a board. Its top
    is drawn up and in, under the belt."""
    for i in shells(body):
        p = body.data.vertices[i].co
        k = ramp(p.z, 0.41, 0.50) * ramp(p.y, -0.05, 0.03)
        if k and p.z < 0.515:
            q = MID + (p - MID) * (1 - 0.30 * k)
            body.data.vertices[i].co = (q.x, q.y, p.z + 0.075 * k)


def belongings(body, cloth):
    """What hangs at the belt is the hips' (the satchel, the hem of the jacket), and the
    tab between the legs has a chain of its own."""
    belt, tab = set(), set()
    for piece in pieces_of(body):
        n = len(piece)
        x = sum(v.co.x for v in piece) / n
        y = sum(v.co.y for v in piece) / n
        low, high = min(v.co.z for v in piece), max(v.co.z for v in piece)
        ids = {v.index for v in piece}
        wide = max(abs(v.co.x) for v in piece)
        if high < 0.52 and low > 0.2 and wide < 0.068 and abs(x) < 0.045 and y < -0.075:
            tab |= ids
        elif wide < 0.2 and high < 0.66 and low > (0.35 if abs(x) > 0.09 else 0.42) and not (
            abs(x) < 0.09 and y > -0.03 and not ids & cloth
        ):
            belt |= ids
    return belt, tab


def weigh(body):
    """Weights by place alone, so two shells that touch never part."""
    groups = body.vertex_groups
    if "CoatFL1" in groups:
        ours = {g.index for g in groups if g.name.startswith("Coat")}
        own = {groups["CoatF1"].index, groups["CoatF2"].index}
        tab = {
            v.index
            for v in body.data.vertices
            if sum(g.weight for g in v.groups if g.group in own) > 0.3
        }
        cloth = {
            v.index
            for v in body.data.vertices
            if sum(g.weight for g in v.groups if g.group in ours) > 0.01
        }
    else:
        cloth = shells(body)
        belt, tab = belongings(body, cloth)
        for name in CHAINS:
            for i in (1, 2):
                groups.new(name=f"Coat{name}{i}")
        for i in belt:
            # Off the thighs; what the waist holds of it stays the waist's.
            old = [(groups[g.group].name, g.weight) for g in body.data.vertices[i].groups]
            legs = [(n, w) for n, w in old if "Thigh" in n or "Calf" in n or n == "Hip"]
            for n, _ in legs:
                groups[n].remove([i])
            if legs:
                groups["Hip"].add([i], sum(w for _, w in legs), "REPLACE")
        cloth = (cloth | tab) - belt
    for i in cloth:
        v = body.data.vertices[i]
        if v.co.z >= 0.66:
            continue
        for g in [g.group for g in v.groups]:
            groups[g].remove([i])
        p = v.co - MID
        turn = ((atan2(p.y, p.x) - ANGLES[0]) % (2 * pi)) / (pi / 3)
        k = int(turn) % 6
        t = ramp(turn - int(turn), 0, 1)
        hang, fold = ramp(v.co.z, 0.53, 0.44), ramp(v.co.z, 0.43, 0.23)
        sides = ((NAMES[k], 1 - t), (NAMES[(k + 1) % 6], t))
        for n, w in (("F", 1),) if i in tab else sides:
            groups[f"Coat{n}1"].add([i], w * hang * (1 - fold), "REPLACE")
            groups[f"Coat{n}2"].add([i], w * hang * fold, "REPLACE")
        if hang < 1:
            groups["Hip"].add([i], 1 - hang, "REPLACE")
    return cloth


def needs(legs, floor, prone=0):
    """How far each chain's two links must swing out for these legs, in degrees."""
    result = []
    for name, angle in zip(CHAINS, HEADINGS):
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
            if hips_up := prone < 0.05 and floor < 0.12:
                # A slope from the belt to the hem: never a shelf over the thigh.
                cap = MOST_TAB if name == "F" else MOST[name[0]]
                most = min(most, hang + radians(cap))
            if i and hips_up:
                most = max(most, hang + radians(0.2 * swing[0]))
            most = min(most, radians(112))
            if name[0] == "F":
                # Face down, the front of the coat lies flat under the legs.
                flat = min(1, 1.7 * prone)
                most = most * (1 - flat) + (hang - radians(16 - 6 * i)) * flat
            elif name[0] == "S":
                flat = min(1, 1.7 * prone)
                most = most * (1 - flat) + (hang - radians(14)) * flat
            elif name[0] == "B":
                # And its back sinks on them.
                most = most * (1 - prone) + (hang - radians(20)) * prone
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
        for k, angle in enumerate(HEADINGS):
            drag = -gone.dot(Vector((cos(angle), sin(angle), 0))) * 260
            pair = []
            for i in (0, 1):
                late = [(0, 1), (1, 2), (2, 2), (3, 1)] if i else [(-1, 1), (0, 2), (1, 2), (2, 1)]
                eased = sum(w * wanted[at(f - d)][k][i] for d, w in late) / sum(w for _, w in late)
                pull = max(-6, min(14, drag * (1 + 0.6 * i)))
                fall = not loop and hips[-1].z < 0.4
                pair.append(wanted[f][k][i] if fall else max(wanted[f][k][i], eased + pull))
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
    for name, angle, (first, second) in zip(CHAINS, HEADINGS, chains):
        axis = Vector((0, 0, -1)).cross(Vector((cos(angle), sin(angle), 0)))
        for i, turn in ((1, first), (2, second - first)):
            q = rig.data.bones[f"Coat{name}{i}"].matrix_local.to_quaternion()
            local[f"Coat{name}{i}"] = q.inverted() @ Quaternion(axis, radians(turn)) @ q
    return local
