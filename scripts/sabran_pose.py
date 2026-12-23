"""Absolute joint targets to local channels. Hinge swing is solved before wrist roll."""

from math import radians, sqrt
from mathutils import Quaternion, Vector
from sabran_rig import joints, SIDES, pair, BELT, WRIST_AXES

V = Vector
REST = joints()


def rot(axis, deg):
    return Quaternion(axis, radians(deg))


def rx(deg):
    return rot((1, 0, 0), deg)


def ry(deg):
    return rot((0, 1, 0), deg)


def rz(deg):
    return rot((0, 0, 1), deg)


def turn(x=0, y=0, z=0):
    return rz(z) @ ry(y) @ rx(x)


class Pose:
    def __init__(self, shift=(0, 0, 0), bend=0, tilt=0, twist=0, head=0):
        self.world = {}
        self.folds = {}
        self.put("Root", Quaternion())
        self.put("Pelvis", turn(bend * 0.2, tilt * 0.24, twist * 0.35), V(BELT) + V(shift))
        self.put(
            "Spine",
            turn(bend * 0.68, tilt * 0.7, twist * 0.65),
            self.world["Pelvis"][0] + self.world["Pelvis"][1] @ (REST["Spine"][0] - V(BELT)),
        )
        self.put("Chest", turn(bend, tilt, twist))
        self.put("Head", turn(bend * 0.64, tilt * 0.6, twist * 0.42 + head))
        for side, s in SIDES:
            self.put(side + "Clavicle", self.world["Chest"][1])

    def natural(self, name):
        a, b, parent = REST[name]
        if not parent:
            return a.copy()
        p, q = self.world[parent]
        return p + q @ (a - REST[parent][0])

    def put(self, name, q, p=None):
        self.world[name] = (self.natural(name) if p is None else V(p), q)

    def ik(self, side, target, pole, end_q, arm):
        first, hinge, last = ("Upper", "Fore", "Hand") if arm else ("Thigh", "Shin", "Foot")
        a, b, c = (side + n for n in (first, hinge, last))
        start = self.natural(a)
        u, v = (REST[n][1] - REST[n][0] for n in (a, b))
        direction = (target - start).normalized()
        distance = (target - start).length
        reach = u.length + v.length - 0.4
        if distance > reach:
            # Limited shoulder protraction and the soft tissue under the belt.
            start += direction * (distance - reach)
            distance = reach
        x = (u.length_squared - v.length_squared + distance**2) / (2 * distance)
        h = sqrt(max(0, u.length_squared - x * x))
        off = (pole - direction * pole.dot(direction)).normalized()
        joint = start + direction * x + off * h
        upper = u.rotation_difference(joint - start)
        # Transport the flexion axis along the upper segment. No roll on the hinge.
        lower = upper @ v.rotation_difference(upper.inverted() @ (target - joint))
        self.put(a, upper, start)
        self.put(b, lower, joint)
        self.put(c, end_q, target)
        _, roll = (lower.inverted() @ end_q).to_swing_twist("X" if arm else "Z")
        self.put(a + "Twist", upper @ Quaternion(u.normalized(), roll * 0.10))
        self.put(
            b + "Twist",
            lower
            @ Quaternion(
                v.normalized(), max(-0.40, min(0.40, roll * (1 if v.x > 0 else -1) * 0.26))
            ),
        )
        if not arm:
            self.put(side + "Coat", upper)
            self.put(side + "Rags", lower)
            self.put(side + "Pleat", upper.slerp(lower, 0.5))
        return joint

    def leg(self, side, s, y=31, lift=0, x=88):
        return self.ik(side, V((s * x, y, 59 + lift)), V((s * 0.19, -1, 0)), Quaternion(), False)

    def arm(self, side, s, target, hand, pole=None, curl=0.35):
        self.ik(side, V(target), V(pole or (s * 0.76, 0.5, -1)), hand, True)
        for i in range(5):
            thumb = i == 4
            amount = curl + ((i - 1) * 0.075 * (1 - min(1, curl / 0.94)) if not thumb else 0)
            q = hand @ ry(s * amount * (32 if not thumb else 66))
            self.put(side + f"Finger{i}", q)
            self.put(side + f"Tip{i}", q @ ry(s * amount * (84 if not thumb else -32)))

    def apply(self, rig, frame=None):
        # Each local turn at the wrist is the inverse of one upstream turn.
        # Their interpolations cancel in pairs without detaching the hand.
        # Keep palm roll separate from the long axis of the shaft.
        for axis in WRIST_AXES:
            self.put("Counter_" + axis + "_Axis", self.world[axis][1])
        direction = self.world["R_Hand"][1] @ V((0, -1, 0))
        self.put("Counter_Swing_Axis", V((0, 0, 1)).rotation_difference(direction))
        for name, (a, b, parent) in REST.items():
            if name not in self.world:
                self.put(name, self.world[parent][1])
            p, q = self.world[name]
            parent_q = self.world[parent][1] if parent else Quaternion()
            bone = rig.pose.bones[name]
            basis = bone.bone.matrix_local.to_quaternion()
            inv = basis.inverted() @ parent_q.inverted()
            local = inv @ q @ basis
            local.normalize()
            if frame is not None and frame > 0:
                local.make_compatible(bone.rotation_quaternion)
            bone.rotation_quaternion = local
            if name.endswith("Rags"):
                bone.scale = self.folds.get(name, (1, 1, 1))
                if frame is not None:
                    bone.keyframe_insert("scale", frame=frame, group=name)
            bone.location = inv @ (p - self.natural(name)) / 1000
            if frame is not None:
                for channel in ("rotation_quaternion", "location"):
                    bone.keyframe_insert(channel, frame=frame, group=name)


def extremes():
    for i, (drop, bend, twist) in enumerate(
        [(30, -8, 0), (45, 12, 25), (175, 30, 0), (86, 13, -24), (40, 9, 47)]
    ):
        p = Pose((0, 0, -drop), bend, 0, twist, -42 if i == 4 else 0)
        for side, s in SIDES:
            p.leg(side, s, 31 + (208 * s if i == 3 else 0), 0, 100 if i == 2 else 88)
            shoulder = p.natural(side + "Upper")
            d = [
                (55, -31, 215),
                (-154, -147, -46),
                (130, -146, -73),
                (54, -114, -170),
                (110, -165, 20),
            ][i]
            p.arm(
                side,
                s,
                shoulder + pair(d, s),
                V((s, 0, 0)).rotation_difference(pair(d, s)),
                curl=0.8,
            )
        yield p


def bake(rig, actions):
    import bpy

    anim = rig.animation_data_create()
    for name, poses in actions.items():
        act = bpy.data.actions.new(name)
        anim.action = act
        for frame, pose in enumerate(poses):
            pose.apply(rig, frame)
        for curve in act.fcurves:
            for k in curve.keyframe_points:
                k.interpolation = "LINEAR"
        anim.action = None
        track = anim.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, act)
        track.mute = True
    for b in rig.pose.bones:
        b.matrix_basis.identity()
    bpy.context.scene.frame_set(0)
