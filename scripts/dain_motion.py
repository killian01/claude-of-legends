"""Dain's match choreography. Blender axes, forward -Y, right hand on -X."""

from math import cos, pi, radians, sin, sqrt

from mathutils import Quaternion, Vector

from own_body import share_roll

FPS = 24
# The renderer measures the bind mesh before playing Idle.
SPEED = 3.75 * 0.9782 / 4.1
STRIDE = 20


def turn(axis, degrees):
    return Quaternion(axis, radians(degrees))


def pitch(degrees):
    return turn((1, 0, 0), degrees)


def yaw(degrees):
    return turn((0, 0, 1), degrees)


def roll(degrees):
    return turn((0, 1, 0), degrees)


def curve(keys, frame):
    """Cubic Hermite through unevenly spaced beats, flat at reversals."""
    def slope(a, b, c, dt):
        return (c - a) / dt if (b - a) * (c - b) > 0 else 0

    for i, (end, right) in enumerate(keys[1:]):
        if frame <= end:
            start, left = keys[i]
            prev, before = keys[max(0, i - 1)]
            following, after = keys[min(len(keys) - 1, i + 2)]
            dt = end - start
            t = (frame - start) / dt
            return tuple(
                b + (c - b) * t * t * (3 - 2 * t)
                + dt * t * (1 - t) * (
                    (1 - t) * slope(a, b, c, end - prev)
                    - t * slope(b, c, d, following - start)
                )
                for a, b, c, d in zip(before, left, right, after)
            )
    return keys[-1][1]


# Each arm has two elevations from horizontal and two sideways angles.
# Positive sideways opens the elbow or fist away from the ribs.
RIGHT = (-58, 18, 46, -20)
LEFT = (-63, 18, 62, -23)
TUCK = (-44, 27, 62, -16)
STRAIGHT = (-5, -9, 3, -23)


def pose(x=0, forward=0, height=505, lean=10, twist=8, tilt=0,
         right=RIGHT, left=LEFT, chin=5):
    """Hip in mm, rib cage and chin in degrees, then the two arms."""
    return (x, forward, height, lean, twist, tilt, chin, *right, *left)


GUARD = pose()

# The lead left jabs once. The shoulder starts back and overtakes the hip.
ATTACK = [
    (0, GUARD),
    (3, pose(-23, -25, 478, 13, 23, -6, TUCK, (-78, 20, 54, -13))),
    (5, pose(-12, 54, 475, 20, -3, -3, TUCK, (-35, 18, 32, -25))),
    (7, pose(7, 142, 465, 28, -46, 4, TUCK, STRAIGHT)),
    (8, pose(12, 131, 469, 26, -44, 6, TUCK, (-12, -9, -4, -25), 8)),
    (11, pose(4, 71, 474, 19, -13, 3, TUCK, (-54, 24, 48, -22))),
    (15, pose(-8, -9, 499, 8, 12, -2)),
    (19, GUARD),
]

# The passing blow travels with the dash. The rear leg trails and catches
# up while the elbow stays extended through the burst at the stop.
JAB = [
    (0, GUARD),
    (1, pose(0, 7, 470, 14, -5, 0, (-69, 28, 35, -8), TUCK)),
    (2, pose(0, 41, 472, 19, 32, -3, STRAIGHT, TUCK)),
    (5, pose(0, 52, 488, 22, 35, -4, STRAIGHT, TUCK)),
    (8, pose(0, 52, 498, 22, 35, -4, STRAIGHT, TUCK)),
    (11, pose(0, 52, 452, 22, 35, -4, STRAIGHT, TUCK)),
    (13, pose(0, 52, 458, 22, 35, -4, STRAIGHT, TUCK)),
    (16, pose(4, 16, 474, 16, 21, -1, (-35, 17, 26, -17), TUCK)),
    (19, pose(0, -6, 499, 8, 5)),
    (22, GUARD),
]

# Gather both forearms close in flight. Drop the hips and spread the
# elbows on contact, absorbing the landing before pushing back up.
BRACE = (-33, 40, 60, -26)
SHIELD = [
    (0, GUARD),
    (2, pose(0, 7, 462, 19, 4, 2, TUCK, TUCK, 11)),
    (5, pose(0, 10, 564, 14, -10, 5, (-32, 7, 52, -36), TUCK)),
    (7, pose(0, 24, 551, 19, -6, 3, (-29, 5, 54, -32), (-35, 6, 61, -33))),
    (10, pose(0, 42, 405, 29, 0, 0, BRACE, BRACE, 14)),
    (11, pose(0, 40, 396, 30, 0, 0, (-38, 48, 47, -19), (-38, 48, 47, -19), 17)),
    (14, pose(0, 21, 457, 17, 3, 0, TUCK, TUCK)),
    (19, GUARD),
]

# Flurry lights instantly. Meet the knuckles in front of the sternum
# during the mixer fade, then snap the hands apart.
CLAP = (-51, 6, 38, -41)
FLARE = (-58, 43, 62, -1)
FLURRY = [
    (0, GUARD),
    (2, pose(0, 9, 471, 18, 0, 0, CLAP, CLAP, 16)),
    (3, pose(0, 10, 469, 19, 0, 0, CLAP, CLAP, 18)),
    (6, pose(0, -13, 512, -4, 3, -2, FLARE, FLARE, -5)),
    (8, pose(0, -4, 505, 3, 5, -2, (-64, 34, 57, -8), FLARE)),
    (12, GUARD),
]

# Two different arcs on the lift. The left pulls back first while the
# right stays high. The ribs lead the downward strike, the chin follows.
HIGH = (61, 15, 85, -4)
FALLING = (-46, 1, -63, -8)
EMBERFALL = [
    (0, GUARD),
    (5, pose(-15, 12, 445, 25, -9, -4, (-74, 34, 8, -8), FLARE, 16)),
    (9, pose(-9, -8, 486, 6, -7, -4, (-27, 45, 37, 9), (3, 36, 64, 7), -12)),
    (13, pose(0, -18, 512, -9, 3, -1, (36, 28, 77, 3), HIGH, -24)),
    (18, pose(5, -23, 516, -13, 7, 0, HIGH, (67, 13, 86, -7), -27)),
    (24, pose(-21, -21, 503, -9, -12, -5, (74, 12, 87, -7), (42, 29, 72, -6), -16)),
    (27, pose(-24, -4, 477, 3, -16, -8, HIGH, (-26, 34, 53, -14), 0)),
    (29, pose(-7, 28, 430, 28, 13, -3, (20, 12, 39, -5), TUCK, 18)),
    (31, pose(19, 60, 349, 53, 32, -10, FALLING, (-75, 35, 13, -5), 37)),
    (33, pose(23, 64, 345, 55, 33, -10, (-49, 3, -60, -9), (-82, 36, 7, -2), 47)),
    (36, pose(13, 41, 393, 42, 23, -6, (-60, 13, -29, -11), (-79, 24, 35, -9), 34)),
    (41, pose(-7, 5, 479, 13, 3, 2, (-73, 24, 33, -16), TUCK, 9)),
    (46, GUARD),
]

HIT = [
    (0, GUARD),
    (2, pose(-14, -27, 488, -5, 21, -8, TUCK, FLARE, -16)),
    (3, pose(-23, -42, 472, -11, 26, -12, (-57, 27, 54, -21), FLARE, -10)),
    (6, pose(-8, 2, 462, 15, 3, -3, TUCK, TUCK, 16)),
    (10, GUARD),
]

ACTIONS = {'Attack': ATTACK, 'Cast_Q': JAB, 'Cast_W': SHIELD, 'Cast_E': FLURRY,
           'Cast_R': EMBERFALL, 'Hit': HIT}


def breathe(frame):
    phase = frame * 2 * pi / 72
    lift = sin(phase)
    drift = sin(phase * 2)
    return pose(11 * lift, 6 * drift, 505 + 6 * lift, 10 - 3 * lift,
                8 + 5 * drift, 2 * lift, (-58 + 6 * drift, 18, 46 + 5 * lift, -20),
                (-63 - 5 * lift, 18, 62 - 4 * drift, -23), 5 + 2 * drift)


def run(frame):
    phase = 2 * pi * frame / STRIDE
    swing = cos(phase - 0.35)
    weight = sin(phase)
    # Right leg forward, left shoulder forward, arms pumping from guard.
    def pump(k):
        return (-59 + 26 * k, 17, 47 + 11 * k, -15)
    return pose(-18 * weight, 15, 497 - 17 * sin(2 * phase),
                21 + 3 * sin(2 * phase), -17 * swing, 5 * weight,
                pump(-swing), pump(swing), 7 + 2 * sin(2 * phase))


def foot(name, frame, side):
    """Ankle x, depth, height in mm and toe pitch. Positive depth is forward."""
    if name == 'Walk':
        f = (frame + (10 if side == 1 else 0)) % STRIDE
        step = SPEED * 1000 / FPS
        # Interpolating the thigh and shin rotations bows the sole down
        # between keys. Allow for the measured sag at 24 fps in model mm.
        # Both ankles follow the same path half a stride apart.
        support = 1.15
        # Flat support through frame 8. Travel continues through the seam.
        if f <= 8:
            return side * 86, (4 - f) * step, support, 0
        back = -4 * step
        depth, lift, angle = curve([
            (7, (back + step, 0, 0)), (8, (back, 0, 0)),
            (10, (back - 53, 60, 28)), (12, (back - 27, 129, 49)),
            (14, (-42, 123, 32)), (16, (126, 87, 5)),
            (18, (193, 48, -12)), (20, (-back, 0, 0)),
            (21, (-back - step, 0, 0)),
        ], f)
        return side * 86, depth, lift + (2.5 if f == 9 else 0), angle
    x, depth = side * 129, -side * 71
    if name == 'Attack':
        # Step into the punch, then bring the trailing boot under the hips.
        delay = 0 if side < 0 else 3
        reach = 128 if side < 0 else 76
        travel, lift = curve([
            (0, (0, 0)), (2, (0, 0)), (4, (reach * 0.7, 32)),
            (5, (reach, 0)), (10, (reach, 0)),
            (12, (reach * 0.3, 26)), (13, (0, 0)),
        ], max(0, frame - delay))
        return x, depth + travel, lift, 0
    if name in ('Cast_Q', 'Cast_W'):
        # The lead knee comes up as the trailing boot leaves the ground.
        jab = name == 'Cast_Q'
        lift, reach, angle = curve([
            (0, (0, 0, 0)), (1 if jab else 2, (0, 0, 0)),
            (4 if jab else 5, (119, 90, 22)),
            (7, (141, 96, 32)),
            (10, (0, 0, 0)),
        ], frame)
        if side < 0:
            return x, depth + reach, lift, -angle * 0.22
        return x, depth - reach * 1.3, lift * 0.91, angle
    return x, depth, 0, 0


def solve_leg(start, end, a, b, side):
    """Two-link IK with the knee tracking slightly out over the boot."""
    delta = end - start
    axis = delta.normalized()
    pole = Vector((0.31 * side, -1, 0))
    bend = (pole - axis * pole.dot(axis)).normalized()
    along = (delta.length_squared + a * a - b * b) / (2 * delta.length)
    return start + axis * along + bend * sqrt(max(0, a * a - along * along))


def arm_frame(elevation, lateral):
    # Raising the fist past the head must not flip the roll of the wrist.
    return pitch(-elevation) @ yaw(lateral)


class Fighter:
    def __init__(self, rig):
        self.rest = {b.name: b.head_local.copy() for b in rig.data.bones}
        self.basis = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones}
        self.parents = {b.name: b.parent.name for b in rig.data.bones if b.parent}
        self.guard = {b.name: b.matrix.to_quaternion() @ self.basis[b.name].inverted()
                      for b in rig.pose.bones}
        self.fingers = {}
        for bone in rig.pose.bones:
            if '_Finger' in bone.name:
                # Keep the palm-down curl and the slight bias toward the thumb.
                sign = 1 if bone.name.startswith('L') else -1
                curl = Quaternion((-.18, sign, 0), bone.rotation_quaternion.angle)
                basis = self.basis[bone.name]
                self.fingers[bone.name] = basis.inverted() @ curl @ basis

    def limb(self, name, child):
        return self.rest[child] - self.rest[name]

    def arms(self, angles, side):
        # Keep the twist of the closed guard as the reference for each link.
        prefix = 'R_' if side < 0 else 'L_'
        upper, fore, hand = [prefix + b for b in ('Upperarm', 'Forearm', 'Hand')]
        for joint, child, (up, out) in [(upper, fore, angles[:2]), (fore, hand, angles[2:])]:
            initial = (self.guard[joint] @ self.limb(joint, child)).normalized()
            flat = Vector((0, -1, 0))
            align = initial.rotation_difference(flat) @ self.guard[joint]
            self.rot[joint] = arm_frame(up, side * out) @ align
        # The knuckles stay in line with the forearm even at full extension.
        fist = self.guard[hand] @ self.limb(hand, hand + '_Finger1')
        self.rot[hand] = (arm_frame(angles[2], side * angles[3])
                          @ fist.rotation_difference(Vector((0, -1, 0))) @ self.guard[hand])

    def legs(self, name, frame, side, hip):
        prefix = 'R_' if side < 0 else 'L_'
        thigh, calf, boot = [prefix + b for b in ('Thigh', 'Calf', 'Foot')]
        x, depth, lift, angle = foot(name, frame, side)
        start = hip + self.rot['Hip'] @ self.limb('Hip', thigh)
        end = Vector((x * .001, -depth * .001, self.rest[boot].z + lift * .001))
        a, b = self.limb(thigh, calf), self.limb(calf, boot)
        knee = solve_leg(start, end, a.length, b.length, side)
        self.rot[thigh] = a.rotation_difference(knee - start)
        self.rot[calf] = b.rotation_difference(end - knee)
        self.rot[boot] = yaw(side * (0 if name == 'Walk' else 9)) @ pitch(angle)

    def sample(self, name, frame):
        if name == 'Walk':
            data = run(frame)
        elif name == 'Idle':
            data = breathe(frame)
        else:
            data = curve(ACTIONS[name], frame)
        x, forward, z, lean, twist, tilt, chin = data[:7]
        hip = Vector((x, -forward, z)) * .001
        self.rot = {'Root': Quaternion(), 'Hip': yaw(twist * (-.45 if name == 'Walk' else .28))}
        for bone, fraction in [('Waist', .4), ('Spine01', .74), ('Spine02', 1)]:
            self.rot[bone] = (roll(tilt * fraction) @ pitch(lean * fraction)
                              @ yaw(twist * fraction))
        self.rot['NeckTwist01'] = self.rot['Spine02'].slerp(pitch(chin), .5)
        self.rot['Head'] = pitch(chin) @ yaw(twist * .15) @ roll(tilt * .5)
        for side, arm in [(-1, data[7:11]), (1, data[11:])]:
            self.arms(arm, side)
            if name == 'Cast_E':
                # Turn the knuckles together as the wrists meet.
                angle, = curve([(0, (0,)), (2, (55,)), (3, (55,)), (6, (0,))], frame)
                hand = 'L_Hand' if side > 0 else 'R_Hand'
                fore = 'L_Forearm' if side > 0 else 'R_Forearm'
                self.rot[fore] @= turn(self.limb(fore, hand), -side * angle)
                self.rot[hand] @= turn(self.limb(hand, hand + '_Finger1'), -side * angle)
            self.legs(name, frame, side, hip)
        local = self.local_turns()
        local.update(self.fingers)
        return self.basis['Hip'].inverted() @ (hip - self.rest['Hip']), local

    def plant_fall(self, hip, pose, weight):
        # Keep the guard's foot contacts as the torso starts to reel.
        basis = self.basis['Hip']
        self.rot = {'Root': Quaternion(), 'Hip': basis @ pose['Hip'] @ basis.inverted()}
        for side in (-1, 1):
            self.legs('Death', 0, side, hip)
        for bone, q in self.local_turns().items():
            if bone.endswith(('_Thigh', '_Calf', '_Foot', '_ToeBase')):
                pose[bone] = pose[bone].slerp(q, weight)

    def local_turns(self):
        # World-space deformations to Blender parent-local joint rotations.
        local = {}
        for bone, parent in self.parents.items():
            parent_rot = self.rot[parent]
            delta = parent_rot.inverted() @ self.rot.setdefault(bone, parent_rot)
            basis = self.basis[bone]
            local[bone] = basis.inverted() @ delta @ basis
        return local

    def twists(self, source):
        # Apply after pose blending, including the stagger and held landing.
        pose = source.copy()
        for side in ('L_', 'R_'):
            for start, end, shares, hinge in [
                ('Upperarm', 'Forearm', (.48, .66), False),
                ('Forearm', 'Hand', (.32, .68), True),
                ('Thigh', 'Calf', (.32, .82), False),
                ('Calf', 'Foot', (.20, .80), True),
            ]:
                joint, child = side + start, side + end
                share_roll(pose, self.basis, joint, child, self.limb(joint, child), shares, hinge)
        return pose
