"""The long coat as cloth. It hangs from the belt in its own shape, the legs push it
out, and everything below a pushed point hangs from there: it falls from the thigh and
the knee, never along the shin. Lying down, it drapes over the legs and onto the ground.

The shape is solved on a coarse lattice of hanging columns, then fitted to twelve bones
a side (four columns, three rows). Lengths are source millimetres."""

from math import cos, sin, tau, pi

import numpy as np

from sabran_parts import HIP, KNEE, ANKLE

# Columns run front, outer side, back, inner side. Rows run belt to hem.
BONES = (
    ("Coat", "Rags", "RagsFront"),
    ("Pleat", "RagsEdge", "RagsInside"),
    ("CoatBack", "Seam", "PleatBack"),
    ("CoatFold", "RagsFold", "PleatFold"),
)
ROWS = (455.0, 320.0, 185.0)
BELT = 540.0
NAMES = tuple(side + name for side in ("L_", "R_") for column in BONES for name in column)
TURNS = 16  # hanging columns round each leg
STEPS = np.linspace(BELT, 90, 19)
# Leg radius from hip to ankle, by arc length, and the cloth's clearance over it.
RADIUS = ((0, 46), (120, 45), (225, 40), (300, 36), (380, 36), (400, 45), (470, 47))
GAP = 9.0
BEHIND = 1.5
# How close cloth may come to the middle of the shaft, and to the ground.
STAFF = 24
LAP = 40.0
EASE = 22.0
HOLD = 0.35
# The lowest row hangs: it swings from the hips far less than the cloth on a thigh.
FOLD = 1.7
FOLD_HEM = 0.9
FLOOR = 4
SLIDE = 0.9
# How far the lower front bones are given back to the plain drape.
EASE_BACK = 0.5
# Frames by which the hem trails the belt.
TRAIL = 2.2


def ramp(a, b, x):
    return np.clip((x - a) / (b - a), 0, 1)


def smooth(t):
    return t * t * (3 - 2 * t)


def axis(h):
    """The rest leg's centre under the coat at a height, on the left."""
    z = (ANKLE[2], KNEE[2], HIP[2])
    return np.stack(
        [
            np.interp(h, z, (ANKLE[0], KNEE[0], HIP[0])),
            np.interp(h, z, (ANKLE[1], KNEE[1], HIP[1])),
        ],
        axis=-1,
    )


def angle(points):
    """Turn round the leg: 0 front, a quarter outside, a half behind."""
    d = points[:, :2] - axis(points[:, 2])
    return np.arctan2(d[:, 0], -d[:, 1]) % tau


def weights(side, point):
    """Two columns and two rows at most, fading into the pelvis under the belt."""
    p = np.array(point, float)
    p[0] = abs(p[0])
    turn = float(angle(p[None])[0]) / (pi / 2)
    i = int(turn) % 4
    k = smooth(float(ramp(0.15, 0.85, turn - int(turn))))
    h = p[2]
    if h >= ROWS[0]:
        rows = {0: 1.0}
    elif h >= ROWS[1]:
        t = smooth((ROWS[0] - h) / (ROWS[0] - ROWS[1]))
        rows = {0: 1 - t, 1: t}
    else:
        t = smooth(float(ramp(ROWS[1], ROWS[2], h)))
        rows = {1: 1 - t, 2: t}
    belt = smooth(float(ramp(462, 545, h)))
    out = {"Pelvis": belt} if belt else {}
    for column, a in ((i, 1 - k), ((i + 1) % 4, k)):
        for row, b in rows.items():
            w = a * b * (1 - belt)
            if w > 1e-4:
                name = side + BONES[column][row]
                out[name] = out.get(name, 0) + w
    # Four influences at most: drop the least and share it out.
    keep = sorted(out.items(), key=lambda kv: -kv[1])[:4]
    total = sum(w for _, w in keep)
    return {key: w / total for key, w in keep}


class Cloth:
    def __init__(self, body):
        groups = [g.name for g in body.vertex_groups]
        rest, table = [], []
        for v in body.data.vertices:
            w = {groups[g.group]: g.weight for g in v.groups if g.weight > 0}
            if not any(n in NAMES for n in w):
                continue
            rest.append(np.array(v.co) * 1000)
            table.append(w)
        self.rest = np.array(rest)
        self.weights = {
            name: np.array([w.get(name, 0.0) for w in table])
            for name in (*NAMES, "Pelvis")
        }
        self.side = np.where(self.rest[:, 0] >= 0, 1.0, -1.0)
        flat = self.rest * np.stack([self.side, np.ones(len(rest)), np.ones(len(rest))], 1)
        self.turn = angle(flat)
        self.height = flat[:, 2]
        # The garment's own distance from the leg, by turn and height.
        r = np.linalg.norm(flat[:, :2] - axis(flat[:, 2]), axis=1)
        turns = np.arange(TURNS) * tau / TURNS
        self.ring = np.zeros((len(STEPS), TURNS))
        for j, a in enumerate(turns):
            near = np.abs((self.turn - a + pi) % tau - pi) < tau / TURNS
            for i, h in enumerate(STEPS):
                band = near & (np.abs(self.height - h) < 35)
                if band.sum() < 3:
                    band = near & (np.abs(self.height - h) < 90)
                self.ring[i, j] = np.median(r[band]) if band.any() else 60
        centre = axis(STEPS)
        self.nodes = np.zeros((len(STEPS), TURNS, 3))
        self.nodes[:, :, 0] = centre[:, None, 0] + self.ring * np.sin(turns)
        self.nodes[:, :, 1] = centre[:, None, 1] - self.ring * np.cos(turns)
        self.nodes[:, :, 2] = STEPS[:, None]
        self.turns = turns


def legs(p, side):
    """Posed points along a leg with their radius and arc length from the hip."""
    hip, upper = p.world[side + "Thigh"]
    knee, lower = p.world[side + "Shin"]
    s = 1 if side == "L_" else -1
    thigh = np.array(upper @ _v((KNEE - HIP) * [s, 1, 1]))
    shin = np.array(lower @ _v((ANKLE - KNEE) * [s, 1, 1]))
    hip, knee = np.array(hip), np.array(knee)
    a, b = np.linalg.norm(thigh), np.linalg.norm(shin)
    arc = np.arange(0, a + b + 1, 14.0)
    points = np.where(
        (arc <= a)[:, None],
        hip + thigh * (arc / a)[:, None],
        knee + shin * ((arc - a) / b)[:, None],
    )
    radius = np.interp(arc, *zip(*RADIUS))
    way = np.where((arc <= a)[:, None], thigh / a, shin / b)
    return points, radius, arc, way


def solid(p, side):
    """A leg and its boot as balls: centres, radii and which way the limb runs."""
    points, radius, _, way = legs(p, side)
    ankle, foot = p.world[side + "Foot"]
    ankle = np.array(ankle)
    sole = np.array(
        [foot @ _v((0, y, z)) for y, z in ((35, -28), (8, -20), (-24, -30), (-52, -36), (-76, -40), (4, 30), (4, 75))]
    )
    return (
        np.concatenate([points, ankle + sole]),
        np.concatenate([radius, (40, 42, 40, 36, 28, 46, 44)]),
        np.concatenate([way, np.tile((0.0, 0.0, -1.0), (len(sole), 1))]),
    )


def around(out, run):
    """A push goes out across the limb: over a lifted thigh for what faces along it,
    under it for what faces against it."""
    dot = (out * run).sum(-1)[..., None]
    level = (out[..., :2] * run[..., :2]).sum(-1)[..., None]
    way = out - run * dot + np.array((0.0, 0.0, 1.0)) * level
    return way / np.maximum(1e-6, np.linalg.norm(way, axis=-1))[..., None]


def _v(x):
    from mathutils import Vector

    return Vector(x)


def facing(s, turns):
    """The way a push carries the cloth at each turn: out, front or back, and never
    across to the other leg. The inner side goes with the front or the back."""
    across = np.maximum(0, np.sin(turns)) * s
    ahead = np.cos(turns)
    ahead = np.where(np.abs(ahead) < 0.35, np.where(ahead < 0, -0.35, 0.35) * (np.sin(turns) < 0), ahead)
    way = np.stack([across, -ahead, np.zeros(len(turns))], 1)
    return way / np.maximum(1e-6, np.linalg.norm(way, axis=1))[:, None]


def frame(p):
    """The belt's place and heading, and how far the wearer lies down."""
    belt, q = p.world["Pelvis"]
    up = np.array(q @ _v((0, 0, 1)))
    ahead = np.array(q @ _v((1, 0, 0)))
    yaw = np.arctan2(ahead[1], ahead[0])
    lying = smooth(float(ramp(0.72, 0.25, up[2])))
    turn = np.array([[cos(yaw), -sin(yaw), 0], [sin(yaw), cos(yaw), 0], [0, 0, 1]])
    return np.array(belt), turn, np.array(q.to_matrix()), lying


REST_BELT = np.array((0.0, 6.0, 514.0))


def shove(q, points, radius, ways, mine):
    """What moves each point out of the deepest ball it is in."""
    rel = q[:, None, :] - points[None, :, :]
    along = (rel * ways).sum(2)
    across = rel - along[:, :, None] * ways
    need = radius[None, :] ** 2 - (across**2).sum(2)
    # Only what is in a ball, or just through it, is carried over: cloth hanging far
    # under a lifted knee stays where it hangs.
    hit = (need > 0) & mine & (along > -BEHIND * radius[None, :])
    push = np.maximum(np.where(hit, np.sqrt(np.maximum(need, 0)) - along, 0), 0)
    k = push.argmax(axis=1)
    rows = np.arange(len(q))
    return push[rows, k][:, None] * np.broadcast_to(ways, rel.shape)[rows, k]


def hang(cloth, p, side):
    """Where every lattice node of one side stands: hung from the belt, pushed out
    by both legs along its own way out, never stretched, never under the ground."""
    s = 1 if side == "L_" else -1
    belt, turn, tipped, lying = frame(p)
    nodes = cloth.nodes * [s, 1, 1]
    local = nodes - REST_BELT
    out = facing(s, cloth.turns) @ turn.T
    own = solid(p, side)
    other = solid(p, "R_" if side == "L_" else "L_")
    points = np.concatenate([own[0], other[0]])
    radius = np.concatenate([own[1], other[1]])
    ways = around(out[:, None, :], np.concatenate([own[2], other[2]])[None, :, :])
    # The other leg only ever meets the front and the back.
    mine = np.zeros((TURNS, len(points)), bool)
    mine[:, : len(own[0])] = True
    mine[np.abs(np.sin(cloth.turns)) < 0.75, :] = True
    hung = np.zeros_like(nodes)
    # The seam at the belt turns with the hips and takes their tilt.
    hung[0] = belt + local[0] @ tipped.T
    # A crouch bunches the cloth: the hem keeps its height instead of pooling.
    bunch = float(np.clip((belt[2] - 105) / (REST_BELT[2] - 105), 0.45, 1.0))
    for i in range(1, len(STEPS)):
        step = (local[i] - local[i - 1]) @ turn.T * (1.0, 1.0, bunch)
        length = np.linalg.norm(step, axis=1)
        q = hung[i - 1] + step
        for again in range(3):
            lift = shove(q, points, radius + GAP, ways, mine)
            # Cloth held up by a limb runs on along it, the way it faces, and drops past it.
            q = q + lift + out * (SLIDE * np.linalg.norm(lift, axis=1))[:, None]
            d = q - hung[i - 1]
            q = hung[i - 1] + d * (length / np.maximum(1e-6, np.linalg.norm(d, axis=1)))[:, None]
        # A push must not be lost to the length: keep the clearance.
        q = q + shove(q, points, radius + GAP - 3, ways, mine)
        q[:, 2] = np.maximum(q[:, 2], 6)
        hung[i] = q
    if lying > 0:
        hung = hung * (1 - lying) + flat(cloth, p, side) * lying
    return hung


def flat(cloth, p, side):
    """A fallen wearer: the front lies on the legs, thigh and shin each turning its
    own part of it, and the rest drops to the ground, the outer side spread wide."""
    s = 1 if side == "L_" else -1
    points, radius, arc, run = legs(p, side)
    length = BELT - STEPS
    knee = np.linalg.norm((KNEE - HIP) * 1.0)
    end = run[-1]
    at = np.stack(
        [np.interp(length, arc, points[:, k]) for k in range(3)], axis=1
    ) + end * np.maximum(0, length - arc[-1])[:, None]
    r = np.interp(length, arc, radius) * 0.62 + 4
    # Across the knee the wrap turns from the thigh's frame to the shin's.
    lower = smooth(ramp(knee - 60, knee + 60, length))[:, None]
    frames = [np.array(p.world[side + bone][1].to_matrix()) for bone in ("Thigh", "Shin")]
    ahead, outer = (
        (1 - lower) * (m0 @ v) + lower * (m1 @ v)
        for v in (np.array((0, -1.0, 0)), np.array((s * 1.0, 0, 0)))
        for m0, m1 in (frames,)
    )
    a = cloth.turns
    across = outer[:, None, :] * np.sin(a)[None, :, None]
    way = ahead[:, None, :] * np.cos(a)[None, :, None] + across
    way /= np.maximum(1e-6, np.linalg.norm(way, axis=2))[:, :, None]
    result = at[:, None, :] + way * r[:, None, None]
    fallen = 1 - ramp(0.25, 0.85, np.cos(a))[None, :]
    wide = np.where(np.sin(a) > 0, 28.0, 4.0) * np.abs(np.sin(a))
    flat_out = outer * (1.0, 1.0, 0.0)
    flat_out /= np.maximum(1e-6, np.linalg.norm(flat_out, axis=1))[:, None]
    result += flat_out[:, None, :] * wide[None, :, None]
    result[:, :, 2] = np.maximum(7, result[:, :, 2] * (1 - fallen) + 7 * fallen)
    return result


def targets(cloth, hung, p):
    """Every skirt vertex, carried by the lattice it hangs in, then kept off the legs."""
    result = np.zeros_like(cloth.rest)
    for side, s in (("L_", 1), ("R_", -1)):
        mask = cloth.side == s
        moved = hung[side] - cloth.nodes * [s, 1, 1]
        h = np.clip(np.interp(-cloth.height[mask], -STEPS, np.arange(len(STEPS))), 0, len(STEPS) - 1)
        a = cloth.turn[mask] / tau * TURNS
        i, j = h.astype(int), a.astype(int) % TURNS
        i1, j1 = np.minimum(i + 1, len(STEPS) - 1), (j + 1) % TURNS
        u, v = (h - i)[:, None], (a - np.floor(a))[:, None]
        d = (moved[i, j] * (1 - u) + moved[i1, j] * u) * (1 - v) + (
            moved[i, j1] * (1 - u) + moved[i1, j1] * u
        ) * v
        result[mask] = cloth.rest[mask] + d
    # The two halves lap over each other down the back, so no slit opens between them.
    back = smooth(ramp(0.35, 0.85, -np.cos(cloth.turn))) * ramp(0.35, 0.0, np.sin(cloth.turn))
    result[:, 0] -= cloth.side * LAP * back
    clear(cloth, p, result, 2)
    result[:, 2] = np.maximum(result[:, 2], 5)
    return result


def clear(cloth, p, q, passes=1):
    """Push what is still inside a leg out along its own way from the body."""
    belt, turn, tipped, lying = frame(p)
    out = facing(cloth.side, cloth.turn) @ turn.T
    if lying > 0:
        # On its back, the body's front is the sky.
        out = out * (1 - lying) + (facing(cloth.side, cloth.turn) @ tipped.T) * lying
        out /= np.maximum(1e-6, np.linalg.norm(out, axis=1))[:, None]
    # Fallen cloth lies close on the limb it covers.
    swell = 12 * (1 - lying) - 3 * lying
    balls = {side: solid(p, side) for side in ("L_", "R_")}
    rod = staff(p)
    for _ in range(passes):
        if rod is not None:
            # Cloth meeting a staff held out at its side stays on the body's side of
            # it, all of it, so a panel is never torn across the shaft.
            off = np.linalg.norm(q[:, None, 1:] - rod[None, :, 1:], axis=2)
            k = off.argmin(axis=1)
            aside = np.sign(rod[k, 0] - belt[0])
            keep = rod[k, 0] - aside * np.sqrt(np.maximum(0, STAFF**2 - off[np.arange(len(q)), k] ** 2))
            through = (off.min(axis=1) < STAFF) & ((q[:, 0] - keep) * aside > 0)
            through &= np.abs(q[:, 0] - keep) < 90
            q[:, 0] = np.where(through, keep, q[:, 0])
        for side in ("L_", "R_"):
            points, radius, run = (a.astype("f") for a in balls[side])
            own = cloth.side == (1 if side == "L_" else -1)
            low, high = points.min(0) - 62, points.max(0) + 62
            near = np.flatnonzero(((q > low) & (q < high)).all(1))
            if not len(near):
                continue
            rel = q[near, None, :].astype("f") - points[None, :, :]
            # Its own leg is passed on the way the cloth faces, so a front
            # stays a front. The other is left by the shortest way.
            facing_way = around(out[near, None, :].astype("f"), run[None, :, :])
            shortest = rel - run[None, :, :] * (rel * run[None, :, :]).sum(2)[:, :, None]
            shortest = shortest / np.maximum(1e-6, np.linalg.norm(shortest, axis=2))[:, :, None]
            way = np.where(own[near][:, None, None], facing_way, shortest)
            along = (rel * way).sum(2)
            across = rel - along[:, :, None] * way
            need = (radius + swell)[None, :] ** 2 - (across**2).sum(2)
            hit = (need > 0) & (along > -BEHIND * (radius + swell)[None, :])
            push = np.where(hit, np.sqrt(np.maximum(need, 0)) - along, 0)
            k = push.argmax(axis=1)
            rows = np.arange(len(near))
            q[near] += np.clip(push[rows, k], 0, 90)[:, None] * way[rows, k]


def staff(p):
    """Points down the shaft, from the grip to its shoe."""
    if "Rod" not in p.world:
        return None
    at, q = p.world["Rod"]
    along = np.array(q @ _v((0, -1, 0)))
    return np.array(at) - along[None, :] * np.arange(0, 660, 15.0)[:, None]


def rigid(a, b, w, hips, fold):
    """The turn and shift which best carry a onto b, by weight."""
    total = w.sum()
    ca, cb = (w @ a) / total, (w @ b) / total
    h = (a - ca).T @ ((b - cb) * w[:, None])
    # A weak pull toward the hips' own turn: a panel folded on itself by a kneeling
    # leg has no one best turn, and must not take the inside out one.
    h = h + HOLD * np.linalg.svd(h, compute_uv=False).sum() / 3 * hips.T
    u, _, vt = np.linalg.svd(h)
    d = np.sign(np.linalg.det(vt.T @ u.T))
    r = vt.T @ np.diag((1, 1, d)) @ u.T
    # And never further from the hips than cloth can fold.
    swing = r @ hips.T
    turn = np.arccos(np.clip((np.trace(swing) - 1) / 2, -1, 1))
    if turn > fold:
        k = np.array((swing[2, 1] - swing[1, 2], swing[0, 2] - swing[2, 0], swing[1, 0] - swing[0, 1]))
        k = k / max(1e-9, np.linalg.norm(k))
        cross = np.array(((0, -k[2], k[1]), (k[2], 0, -k[0]), (-k[1], k[0], 0)))
        r = (np.eye(3) + sin(fold) * cross + (1 - cos(fold)) * cross @ cross) @ hips
    return r, cb - r @ ca


def fold(name):
    """How far from the hips this bone may turn."""
    return FOLD_HEM if any(name[2:] == column[2] for column in BONES) else FOLD


def fit(cloth, p, goal, heads):
    """Give each of the twelve bones a side the rigid place that best meets the goal,
    then ask again for whatever the bones left inside a leg."""
    belt, turn, tipped, _ = frame(p)
    pelvis = belt + (cloth.rest - REST_BELT) @ tipped.T
    moves = {}
    aim = goal.copy()
    for again in range(5):
        total = cloth.weights["Pelvis"][:, None] * pelvis
        for name in NAMES:
            w = cloth.weights[name]
            use = w > 0
            if not use.any():
                continue
            if name not in moves:
                moves[name] = rigid(cloth.rest[use], aim[use], (w**2)[use], tipped, fold(name))
            r, t = moves[name]
            total += w[:, None] * (cloth.rest @ r.T + t)
        for _ in range(3):
            for name, (r, t) in moves.items():
                w = cloth.weights[name]
                use = w > 0
                own = cloth.rest[use] @ r.T + t
                rest_of = total[use] - w[use, None] * own
                want = (aim[use] - rest_of) / w[use, None]
                # Where the bone has little say, hold it near where the cloth is.
                want = aim[use] + (want - aim[use]) * np.clip(w[use, None] * 1.0, 0, 1)
                r, t = rigid(cloth.rest[use], want, (w**2)[use], tipped, fold(name))
                moves[name] = (r, t)
                total[use] = rest_of + w[use, None] * (cloth.rest[use] @ r.T + t)
        if again < 4:
            out = total.copy()
            clear(cloth, p, out)
            if np.abs(out - total).max() < 0.5:
                break
            aim = aim + (out - total) * 2.0
    # What still shows through takes its whole bone out with it, a little at a time.
    given = {name: 0 for name in moves}
    for again in range(6):
        out = total.copy()
        clear(cloth, p, out, 2)
        deep = out - total
        if np.linalg.norm(deep, axis=1).max() < (2 if again < 4 else 0.5):
            break
        for name, (r, t) in moves.items():
            w = cloth.weights[name]
            share = np.where(w > 0.2, w, 0)[:, None] * deep
            size = np.linalg.norm(share, axis=1)
            step = share[size.argmax()]
            long = np.linalg.norm(step)
            step = step * min(1, max(0, min(18, 60 - given[name])) / max(1e-6, long))
            given[name] += np.linalg.norm(step)
            moves[name] = (r, t + step)
            total += w[:, None] * step
    # The pushes that cover a knee carry a whole front panel on past it, as a wing.
    # Its two lower bones go part of the way back to where the cloth hangs.
    back = EASE_BACK * (1 - frame(p)[3])
    for name, (r, t) in moves.items():
        if name[2:] not in BONES[0][1:] or not back:
            continue
        from mathutils import Matrix

        w = cloth.weights[name]
        use = w > 0
        plain, at = rigid(cloth.rest[use], goal[use], (w**2)[use], tipped, fold(name))
        here, there = (Matrix(m.tolist()).to_quaternion() for m in (r, plain))
        mixed = np.array(here.slerp(there, back).to_matrix())
        head = (r @ heads[name] + t) * (1 - back) + (plain @ heads[name] + at) * back
        move = head - mixed @ heads[name]
        total[use] += w[use, None] * (cloth.rest[use] @ (mixed - r).T + move - t)
        moves[name] = (mixed, move)
    # A rigid bone may dip its corner under the floor the cloth lies on.
    for name, (r, t) in moves.items():
        w = cloth.weights[name]
        low = total[w > 0.05, 2].min() if (w > 0.05).any() else FLOOR
        if low < FLOOR:
            moves[name] = (r, t + (0, 0, FLOOR - low))
            total[:, 2] += w * (FLOOR - low)
    for name, (r, t) in moves.items():
        from mathutils import Matrix

        q = Matrix(r.tolist()).to_quaternion()
        p.world[name] = (_v(r @ heads[name] + t), q)


def posed(cloth, p, heads):
    """Where the skin puts every skirt vertex in this pose."""
    belt, _, tipped, _ = frame(p)
    total = cloth.weights["Pelvis"][:, None] * (belt + (cloth.rest - REST_BELT) @ tipped.T)
    for name in NAMES:
        if name in p.world:
            at, q = p.world[name]
            r = np.array(q.to_matrix())
            total += cloth.weights[name][:, None] * ((cloth.rest - heads[name]) @ r.T + np.array(at))
    return total


def on_floor(cloth, p, heads):
    """No corner of the cloth goes under the ground, between solved poses either."""
    for _ in range(3):
        low = posed(cloth, p, heads)[:, 2]
        if low.min() >= FLOOR - 1:
            return
        for name in NAMES:
            w = cloth.weights[name]
            under = low[w > 0.05]
            if name in p.world and len(under) and under.min() < FLOOR - 1:
                at, q = p.world[name]
                p.world[name] = (at + _v((0, 0, FLOOR - under.min())), q)


def off_staff(cloth, p, heads):
    """A panel the shaft still cuts is eased toward the body, the whole bone at once."""
    if "Rod" not in p.world:
        return
    belt, turn, tipped, lying = frame(p)
    if lying > 0.5:
        return
    rod = staff(p)
    aside = np.sign(np.interp(belt[2], rod[::-1, 2], rod[::-1, 0]) - belt[0])
    for side in ("L_", "R_"):
        if (side == "L_") != (aside > 0):
            continue
        names = [n for n in NAMES if n.startswith(side) and n in p.world]
        for _ in range(2):
            total = posed(cloth, p, heads)
            off = np.linalg.norm(total[:, None, 1:] - rod[None, :, 1:], axis=2)
            k = off.argmin(axis=1)
            keep = rod[k, 0] - aside * np.sqrt(np.maximum(0, STAFF**2 - off[np.arange(len(total)), k] ** 2))
            deep = (total[:, 0] - keep) * aside
            deep = np.where((off.min(axis=1) < STAFF) & (deep > 0) & (deep < 90), deep, 0)
            if deep.max() < 1:
                break
            for name in names:
                w = cloth.weights[name]
                need = min(EASE, deep[w > 0.3].max()) if (w > 0.3).any() else 0
                if need:
                    at, q = p.world[name]
                    p.world[name] = (at + _v((-aside * need, 0, 0)), q)


def dress(clips, body):
    """Solve the coat on every pose of every clip. The hem trails the belt a little."""
    from sabran_motion import LENGTHS, sample_times
    from sabran_pose import REST

    cloth = Cloth(body)
    heads = {name: np.array(REST[name][0]) for name in NAMES}
    depth = smooth(ramp(470, 140, STEPS))[:, None, None]
    for name, poses in clips.items():
        times = np.array(list(sample_times(name)), float)
        order = np.argsort(times)
        hung = {
            side: np.array([hang(cloth, p, side) for p in poses])
            for side in ("L_", "R_")
        }
        length = LENGTHS[name]
        loop = name in ("Idle", "Walk")
        late = {}
        for side, values in hung.items():
            flat_values = values[order].reshape(len(times), -1)
            when = times[order] - TRAIL
            if loop:
                when %= length
            old = np.stack(
                [np.interp(when, times[order], column) for column in flat_values.T], 1
            ).reshape(values.shape)
            here = values
            keep = np.ones(len(times))
            if not loop:
                keep = ramp(0, 3, times) * (1 if name == "Death" else ramp(length, length - 4, times))
            old = old[np.argsort(order)]
            late[side] = here + (old - here) * (depth[None] * keep[:, None, None, None] * 0.22)
        solved = {}
        for i in order:
            step = 4 if name.startswith("Knock") else 2
            stop = round(times[i] * step) / step
            # A clip ends where the idle begins, to the millimetre, whatever its
            # length: its last key is solved on itself.
            if not loop and abs(times[i] - length) < 1e-6:
                stop = times[i]
            # The sample on the stop itself, or else the nearest: a loop's last
            # key must be solved where the first one is.
            if stop not in solved or abs(times[i] - stop) < abs(times[solved[stop]] - stop):
                solved[stop] = i
        stops = sorted(solved)
        for stop in stops:
            i = solved[stop]
            poses[i].goal = targets(cloth, {side: late[side][i] for side in late}, poses[i])
            fit(cloth, poses[i], poses[i].goal, heads)
        keys = {i: stop for stop, i in solved.items()}
        for i, p in enumerate(poses):
            if i in keys:
                continue
            k = int(np.searchsorted(stops, times[i]))
            a, b = stops[max(0, k - 1)], stops[min(k, len(stops) - 1)]
            t = 0 if a == b else float(ramp(a, b, times[i]))
            first, last = poses[solved[a]], poses[solved[b]]
            for bone in NAMES:
                if bone in first.world:
                    at, q = first.world[bone]
                    to, r = last.world[bone]
                    p.world[bone] = (at.lerp(to, t), q.slerp(r, t))
        for p in poses:
            off_staff(cloth, p, heads)
            on_floor(cloth, p, heads)
    return clips
