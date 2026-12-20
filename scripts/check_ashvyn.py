"""Check every sample of the Blender action reel against the reimported GLB."""

import sys
from math import atan2, degrees
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ashvyn_motion import CLIPS, DROP, HOOK, RELEASE, Y, basis

source = Path(bpy.data.filepath).parent / "ashvyn-nightbow.glb"


def select_clip(scene, name):
    # The importer uses one action with several slots, stashed in NLA.
    # Choose it on the rig, the moving equipment and the bow shape keys.
    for obj in [*scene.objects, scene.objects["Nightbow | limbs"].data.shape_keys]:
        data = obj.animation_data
        if data is None:
            continue
        strip = data.nla_tracks[name].strips[0]
        data.action = strip.action
        data.action_slot = strip.action_slot


def points(obj, graph):
    evaluated = obj.evaluated_get(graph)
    vertices = evaluated.data.vertices
    local = np.empty(3 * len(vertices), dtype=np.float32)
    vertices.foreach_get("co", local)
    m = np.asarray(evaluated.matrix_world, dtype=np.float32)
    return local.reshape((-1, 3)) @ m[:3, :3].T + m[:3, 3]


def check_match():
    """Check the match file independently of the untracked Blender master."""
    path = Path(__file__).resolve().parents[1] / "public/models/champions/ashvyn.glb"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 100
    bpy.ops.import_scene.gltf(filepath=str(path))
    rig = scene.objects["AshvynRig"]

    def pose(name, seconds):
        for obj in scene.objects:
            data = obj.animation_data
            if data is None or name not in data.nla_tracks:
                continue
            strip = data.nla_tracks[name].strips[0]
            data.use_nla = False
            data.action = strip.action
            if hasattr(strip, "action_slot"):
                data.action_slot = strip.action_slot
        scene.frame_set(round(seconds * scene.render.fps))
        return [rig.matrix_world @ rig.pose.bones[n].head for n in ("Pelvis", "Head")]

    # Match +Z is Blender -Y. Check the signed lean before the effects
    # pass. The mixer, visibility and first draw are checked in Vitest.
    scale = 4 / 2.25
    hips, head = pose("Idle", 0)
    top = max(points(scene.objects["Hood"], bpy.context.evaluated_depsgraph_get())[:, 2])
    if abs(top * scale - 4) > 0.03:
        raise ValueError(f"Standing height {top * scale}")
    low, forward = pose("Cast_W", 0.16)
    dip = scale * (hips.z - low.z)
    lead = scale * ((head - hips).y - (forward - low).y)
    print("Match height, W dip and forward shift", top * scale, dip, lead)
    if dip < 0.30 or lead < 0.42:
        raise ValueError("Hunter's Step lost its forward drive")
    for clip, beat, expected in (
        ("Nightbow", 0.30, (-0.45, 3.28, 1.63)),
        ("Cast_E", 0.08, (-0.48, 2.87, 1.71)),
    ):
        pose(clip, beat)
        # Grip local XYZ in glTF is X, -Z, Y in Blender.
        tip = scene.objects["BowGrip"].matrix_world @ Vector((0, -0.076, 0.1))
        exit_point = Vector((tip.x, tip.z, -tip.y)) * scale
        print(clip, exit_point)
        if (exit_point - Vector(expected)).length > 0.02:
            raise ValueError(f"Recalibrate {clip} in the manifest")


if "--match" in sys.argv:
    check_match()
    sys.exit(0)


# glTF stores joints without bone lengths. Track the original fingertips
# through each skinning matrix, regardless of the imported display length.
fingertips = {
    bone.name: bone.tail_local.copy()
    for bone in bpy.context.scene.objects["AshvynRig"].data.bones
    if bone.name.startswith(("Thumb.", "Tips."))
}


# Reapply travel to the same point on the sole in both skeletons.
toes = {
    side: bpy.context.scene.objects["AshvynRig"].data.bones["Foot" + side].head_local
    + Vector((sign * 0.045, -0.218, -0.127))
    for side, sign in ((".L", 1), (".R", -1))
}


def clearance(body, scene, graph):
    """Check the actual skin against the string, bow and free forearm."""
    # Only the master has the original face order and vertex groups.
    names = [
        body.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name
        for v in body.data.vertices
    ]
    faces = [tuple(f.vertices) for f in body.data.polygons]
    regions = [names[f[0]] for f in faces]
    grip = {"Fingers.L", "Tips.L", "Hand.L", "Thumb.L"}
    free = {"Forearm.R", "Hand.R", "Thumb.R", "Fingers.R", "Tips.R"}
    trunk = {"Spine", "Chest", "Pelvis", "Cape.R", "Sash", "Head"}

    bow = scene.objects["Nightbow | limbs"]
    geometry = {
        n: [tuple(f.vertices) for f in scene.objects[n].data.polygons]
        for n in ("String upper", "String lower", bow.name)
    }

    def check(vertices, name, k):
        label = f"{name} frame {k}"
        drawing = name in RELEASE and HOOK[name] - 1 <= k <= RELEASE[name]

        skin = BVHTree.FromPolygons(vertices.tolist(), faces, all_triangles=True)
        for n, faces_prop in geometry.items():
            prop = scene.objects[n]
            mesh = BVHTree.FromPolygons(
                points(prop, graph).tolist(), faces_prop, all_triangles=n == bow.name
            )
            for a, _ in skin.overlap(mesh):
                if n == bow.name and regions[a] in grip:
                    continue
                if (
                    n != bow.name
                    and drawing
                    and regions[a] in {"Thumb.R", "Fingers.R", "Tips.R"}
                ):
                    continue
                raise ValueError(f"{label} {n} intersects {regions[a]}")
        if name not in RELEASE and name != "Run":
            return
        for a, b in skin.overlap(skin):
            if regions[a] in free and regions[b] in trunk:
                raise ValueError(f"{label} {regions[a]} intersects {regions[b]}")

    return check


def sample(reimport=False):
    scene = bpy.context.scene
    rig = scene.objects["AshvynRig"]
    body = scene.objects["Ashvyn"]
    bow = scene.objects["Nightbow | limbs"]
    result = []
    peak = {".L": 0, ".R": 0}
    max_gap = 0
    planted = {}
    run_angles = []
    if not reimport:
        check_clearance = clearance(body, scene, bpy.context.evaluated_depsgraph_get())
    for name, duration in CLIPS.items():
        if reimport:
            select_clip(scene, name)
            start = 0
        else:
            start = int(rig.animation_data.nla_tracks[name].strips[0].frame_start)
        for k in range(duration + 1):
            scene.frame_set(start + k)
            graph = bpy.context.evaluated_depsgraph_get()
            pose = rig.pose.bones
            label = f"{name} frame {k}"
            joints = [
                rig.matrix_world @ pose[bone].head
                for bone in (
                    "Hand.L",
                    "Hand.R",
                    "Fingers.L",
                    "Fingers.R",
                    "Thumb.L",
                    "Thumb.R",
                    "Tips.L",
                    "Tips.R",
                    "Head",
                    "Pelvis",
                    "Spine",
                    "Chest",
                    "UpperArm.L",
                    "UpperArm.R",
                    "Forearm.L",
                    "Forearm.R",
                    "Foot.R",
                    "Foot.L",
                )
            ]
            for side, previous in peak.items():
                angle = degrees(
                    pose["Hand" + side].vector.angle(pose["Forearm" + side].vector)
                )
                peak[side] = max(previous, angle)
                if angle > 23:
                    raise ValueError(f"{label} wrist {side} bent {angle} degrees")
            shaft = scene.objects["Eclipse"]
            positions = joints + [
                scene.objects[n].matrix_world.translation.copy()
                for n in (
                    "Nightbow | grip",
                    "Eclipse",
                    "String upper",
                    "String lower",
                    "Volley 1",
                    "Volley -1",
                )
            ]
            positions.extend(
                rig.matrix_world
                @ pose[key].matrix
                @ pose[key].bone.matrix_local.inverted()
                @ point
                for key, point in fingertips.items()
            )
            positions.extend(
                scene.objects[n].matrix_world @ Vector((0, 0, 1.30))
                for n in ("Eclipse", "Volley 1", "Volley -1")
            )
            vertices = points(body, graph)
            limbs = points(bow, graph)
            if name == "Run":
                # -Y is the direction of travel. The shoulder line must
                # alternate in both height and depth across the stride.
                torso = pose["Head"].head - pose["Pelvis"].head
                line = pose["UpperArm.L"].head - pose["UpperArm.R"].head
                run_angles.append(
                    [
                        degrees(atan2(-torso.y, torso.z)),
                        degrees(atan2(line.y, line.x)),
                        degrees(atan2(line.z, line.xy.length)),
                    ]
                )
            if not reimport:
                check_clearance(vertices, name, k)
                if name in RELEASE and k == RELEASE[name]:
                    # The draw elbow follows the shaft. A bent bow arm or
                    # an arm-only lift on the steep shot breaks this line.
                    axis = shaft.matrix_world.to_quaternion() @ Vector((0, 0, 1))
                    elbow = degrees(axis.angle(pose["Forearm.R"].vector))
                    extension = degrees(
                        pose["UpperArm.L"].vector.angle(pose["Forearm.L"].vector)
                    )
                    print(
                        label,
                        "draw alignment and bow arm bend",
                        round(elbow, 2),
                        round(extension, 2),
                        flush=True,
                    )
                    if elbow > 12 or extension > 17:
                        raise ValueError(f"{label} lost alignment")
                    if name == "Cast_R" and (
                        axis.z < 0.83 or pose["Pelvis"].head.z > 0.84
                    ):
                        raise ValueError(f"{label} lost uphill crouch")
            if name in ("Walk", "Run"):
                speed, first, last = (1.42, 11, 23) if name == "Walk" else (3.7, 8, 12)
                for i, side in enumerate((".L", ".R")):
                    phase = (k + i * duration // 2) % duration
                    if first <= phase <= last:
                        foot = pose["Foot" + side]
                        toe = (
                            rig.matrix_world
                            @ foot.matrix
                            @ foot.bone.matrix_local.inverted()
                            @ toes[side]
                        )
                        toe.y -= phase * speed / 24
                        planted.setdefault((name, side), []).append(tuple(toe.xy))
            if name == "Death":
                if limbs[:, 2].min() < -0.002:
                    raise ValueError(f"{label} bow below floor")
                if k >= 30 and limbs[:, 2].min() > 0.004:
                    raise ValueError(f"{label} bow still in flight")
                if k >= 50 and (
                    pose["Head"].head.z > 0.26 or pose["Pelvis"].head.z > 0.22
                ):
                    raise ValueError(f"{label} body still raised")
            floor = vertices[:, 2].min()
            if floor < -0.005 or (name != "Run" and floor > 0.01):
                raise ValueError(f"{label} floor {floor}")
            positions.extend(
                [
                    Vector(a)
                    for xyz in (vertices, limbs)
                    for a in (xyz.min(0), xyz.max(0))
                ]
            )
            for half in ("String upper", "String lower"):
                m = scene.objects[half].matrix_world
                end = m @ Vector((0, 0, 0.5))
                middle = m @ Vector((0, 0, -0.5))
                gap = float(np.linalg.norm(limbs - np.array(end), axis=1).min())
                max_gap = max(gap, max_gap)
                if gap > 0.002:
                    raise ValueError(f"{label} string endpoint gap {gap}")
                if (
                    name in RELEASE
                    and k <= RELEASE[name] + 2
                    and (shaft.matrix_world.translation - middle).length > 0.001
                ):
                    raise ValueError(f"{label} arrow left string too early")
            if not reimport:
                if name in RELEASE:
                    total = sum(
                        scene.objects[n].scale.z
                        for n in ("String upper", "String lower")
                    )
                    if abs(total - 1.404) > 0.014:
                        raise ValueError(f"{label} string changed length to {total}")
                for side in peak:
                    hand = pose["Hand" + side]
                    frame = (
                        hand.matrix.to_quaternion()
                        @ hand.bone.matrix_local.to_quaternion().inverted()
                        @ basis(hand.bone.tail_local - hand.bone.head_local, -Y)
                    )
                    if side == ".L" and (name != "Death" or k <= DROP):
                        diff = (
                            hand.head
                            + frame @ Vector((0.076, -0.041, 0.005))
                            - bow.matrix_world.translation
                        )
                    elif (
                        side == ".R"
                        and name in RELEASE
                        and HOOK[name] <= k <= RELEASE[name]
                    ):
                        diff = (
                            hand.head + frame @ Vector((0.111, 0.028, 0.005)) - middle
                        )
                    else:
                        continue
                    if diff.length > 0.001:
                        raise ValueError(
                            f"{label} lost {side} contact by {diff.length}"
                        )
            result.append(np.array(positions))
        if (
            name in ("Idle", "Walk", "Run")
            and np.max(abs(result[-1] - result[-1 - duration])) > 0.001
        ):
            raise ValueError(f"{name} loop seam")
    print(
        "Samples", len(result), "peak wrist angles", peak, "largest string gap", max_gap
    )
    lean, sweep, roll = np.asarray(run_angles).T
    print(
        "Run forward lean, shoulder sweep and roll (degrees)",
        np.round([lean.min(), lean.max(), np.ptp(sweep), np.ptp(roll)], 2),
    )
    if (
        lean.min() <= 0
        or min(sweep.max(), roll.max()) <= 0
        or max(sweep.min(), roll.min()) >= 0
    ):
        raise ValueError("Run lost its forward lean or alternating shoulder motion")
    if len(planted) != 4:
        raise ValueError("Missing foot contacts")
    for key, samples in planted.items():
        drift = np.linalg.norm(np.ptp(samples, axis=0))
        print(key, "stance drift (mm)", drift * 1000)
        if drift > 0.003:
            raise ValueError(f"{key} slides during stance")
    if np.max(np.abs(np.array(result[-9:]) - result[-1])) > 0.001:
        raise ValueError("Death hold moves")
    return np.array(result)


def check_cut():
    """Check the retimed string against the evaluated skin in each shot."""
    from ashvyn_cuts import CUTS

    scene = bpy.context.scene
    body = scene.objects["Ashvyn"]
    names = [
        body.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name
        for v in body.data.vertices
    ]
    faces = [tuple(f.vertices) for f in body.data.polygons]
    regions = [names[f[0]] for f in faces]
    cord = [scene.objects[n] for n in ("String upper", "String lower")]
    surface = [tuple(f.vertices) for f in cord[0].data.polygons]
    graph = bpy.context.evaluated_depsgraph_get()
    max_gap = 0
    checked = 0
    for first, last, title in CUTS:
        for frame in range(first, last + 1):
            scene.frame_set(frame)
            skin = BVHTree.FromPolygons(
                points(body, graph).tolist(), faces, all_triangles=True
            )
            for strand in cord:
                prop = BVHTree.FromPolygons(points(strand, graph).tolist(), surface)
                for i, _ in skin.overlap(prop):
                    if regions[i] not in {"Fingers.R", "Thumb.R", "Tips.R"}:
                        raise ValueError(f"{title} {frame} string through {regions[i]}")
            a, b = (o.matrix_world @ Vector((0, 0, -0.5)) for o in cord)
            max_gap = max(max_gap, (a - b).length)
            if (a - b).length > 0.001:
                raise ValueError(f"{title} {frame} split nock")
            checked += 1
    print("Cut frames", checked, "peak nock gap", max_gap)


if "--cinema" in sys.argv:
    check_cut()
    sys.exit(0)

master = sample()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.render.fps = 24
bpy.ops.import_scene.gltf(filepath=str(source))
assert set(bpy.data.actions.keys()) == set(CLIPS)
exported = sample(True)
error = np.linalg.norm(master - exported, axis=2)
print(
    "Maximum round-trip deviation",
    error.max(),
    np.unravel_index(error.argmax(), error.shape),
)
if not np.isfinite(error).all() or error.max() > 0.001:
    raise ValueError("Animation export drift exceeds 1 mm")
