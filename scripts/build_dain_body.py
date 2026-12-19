"""Dain's body: finishes the raw rigged generation into the shipped GLB.

    blender -b --factory-startup --python scripts/build_dain_body.py -- \
        <raw dain.glb> public/models/champions/dain.glb [--blend art_src/dain/dain.blend]

The raw file is the generator's rigged biped (docs/dain-model.md): one mesh of
about 1.5 million faces, three 2048 textures, a 41-bone rig facing +X and five
clips named `<preset>_Armature` (idle, run, box_01, cast_a_spell, fall). The
steps are shared with the bodies after his (scripts/own_body.py). From nothing
but that file, this script:

- keeps the rig and the body, renamed `DainRig` and `Dain_Body`;
- collapses the body to about TARGET_TRIS triangles, its bone weights kept;
- turns him to face -Y like every body made for the game (+Z once in glTF);
- keeps the base colour only, at 1024, as JPEG;
- gives each hand a chain of two finger bones and curls them: the generated
  rig ends at the wrist, so the fists stand closed in every clip;
- sets his stance on the idle, a brawler's high guard (the fists up at the
  chin and the chest, the chest leaning into it, the chin down), the raw
  idle's breathing and looks about kept over it, and carries the guard on
  the stride;
- trims each clip to the beat it plays, starts the attack and the cast where
  the idle stands (the raw cast begins a stride forward) and names each clip
  as the manifest does;
- makes his travel clip a heavy stride: the raw run is a sprint, far faster
  than he crosses the ground, so it is closed into one cycle, put in place,
  drawn toward his standing pose and slowed, and the speed
  at which his feet then plant is measured for the manifest's `runSpeed`;
- authors Emberfall's gesture (`Cast_R`) on the rig: the fists raised to
  the sky over the fuse, the right one driven down as the comet lands;
- authors Blazing Jab's gesture (`Cast_Q`): the right fist cocked and thrown
  straight out as the dash sets off, held at full reach until it arrives;
- writes the GLB and a summary (`dain.export.json`, not committed) under
  art_src/dain/.
"""

import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import own_body as ob  # noqa: E402

NAME = 'Dain'
TARGET_TRIS = 26000
TEXTURE = 1024

# Clip name in the raw file -> (shipped name, first frame, last frame) at 24 fps,
# read from contact sheets of the raw clips.
CLIPS = {
    'idle_Armature': ('Idle', None, None),
    'run_Armature': ('Walk', None, None),
    # A jab then a cross from the guard, back to the guard.
    'box_01_Armature': ('Attack', 4, 38),
    # The fists drawn back to the hips, then both thrust out and held.
    'cast_a_spell_Armature': ('Cast', 40, 80),
    # Struck, he reels, buckles and falls on his side.
    'fall_Armature': ('Death', 2, 62),
}
# Frame (after the trim) where the jab is at full reach.
ATTACK_RELEASE_FRAME = 10
# The stride made from the run: 60% of its way from the standing pose (the
# planted foot still meets the ground, no lift needed) and the cycle half as
# long again, so his feet plant at 0.895 source metre a second, his move
# speed at the manifest's height (docs/dain-model.md).
STRIDE_SWING = 0.6
STRIDE_HIP_LIFT = 0.0
STRIDE_TEMPO = 1.5

# Emberfall's gesture (Cast_R), authored on his rig at 24 fps. He faces -Y,
# his right hand on -X. He throws both fists to the sky as the comet is
# called (frame 8), holds them there over the fuse, and drives his right
# fist down at frame 30, 1.25 s, as the comet lands at 1.3 s
# (src/sim/content/champions/dain.ts), his left arm pulled back in guard.
RAISED = [
    ('Spine02', (0, 0.15, 1)),
    ('R_Upperarm', (-0.35, -0.1, 1)),
    ('R_Forearm', (-0.1, -0.15, 1)),
    ('L_Upperarm', (0.35, -0.1, 1)),
    ('L_Forearm', (0.1, -0.15, 1)),
]
HIGHEST = [
    ('Spine02', (0, 0.22, 1)),
    ('R_Upperarm', (-0.25, -0.05, 1)),
    ('R_Forearm', (-0.05, -0.1, 1)),
    ('L_Upperarm', (0.25, -0.05, 1)),
    ('L_Forearm', (0.05, -0.1, 1)),
]
SLAM = [
    ('Spine02', (0, -1, 0.8)),
    ('R_Upperarm', (-0.1, -0.9, -0.25)),
    ('R_Forearm', (0, -0.45, -1)),
    ('L_Upperarm', (0.4, 0.3, -1)),
    ('L_Forearm', (-0.3, -0.6, 0.7)),
]
CAST_R_KEYS = [(8, RAISED), (22, HIGHEST), (30, SLAM), (38, SLAM)]
CAST_R_END = 48

# Blazing Jab's gesture (Cast_Q). The dash sets off on the cast's own tick and
# lasts at most 0.39 s (7 at 18 a second), so the right fist is cocked by
# frame 2, thrown straight out at shoulder height by frame 5 (0.21 s), and
# held at full reach until just after he stops, as the bell bursts (the page
# sees him stop a tick after the sim does, about frame 12), then back to the
# guard. The chest leans into the blow and the
# head is held up with the chin forward, so the face reads behind the fist.
# The left fist stays up at the chin.
COCKED = [
    ('Spine02', (0.12, 0.15, 1)),
    ('Head', (0, -0.1, 1)),
    ('R_Upperarm', (-0.45, 0.7, -0.55)),
    ('R_Forearm', (0.1, -0.35, 0.95)),
    ('L_Upperarm', (0.45, -0.35, -0.8)),
    ('L_Forearm', (-0.35, -0.6, 0.75)),
]
THROWN = [
    ('Spine02', (-0.08, -0.42, 1)),
    ('Head', (0, -0.12, 1)),
    ('R_Upperarm', (-0.05, -1, 0.1)),
    ('R_Forearm', (0, -1, 0.08)),
    ('L_Upperarm', (0.4, -0.3, -0.85)),
    ('L_Forearm', (-0.35, -0.45, 0.85)),
]
CAST_Q_KEYS = [(2, COCKED), (5, THROWN), (13, THROWN)]
CAST_Q_END = 21

# His stance: a brawler's high guard. The right fist, the one he leads his
# jab with, held forward at the chest, the left up by the chin, elbows in
# front of the ribs, the chest leaning into it and the chin tucked. World
# directions of each bone, parents first, set on the idle's first frame
# (own_body.settle). He faces -Y, his right hand on -X.
GUARD = [
    ('Spine02', (0, -0.12, 1)),
    ('Head', (0, -0.06, 1)),
    ('R_Upperarm', (-0.32, -0.3, -1)),
    ('R_Forearm', (0.25, -0.85, 0.6)),
    ('R_Hand', (0.2, -0.75, 0.6)),
    ('L_Upperarm', (0.32, -0.2, -1)),
    ('L_Forearm', (-0.3, -0.6, 0.8)),
    ('L_Hand', (-0.25, -0.5, 0.8)),
]
# On the stride the arms keep this share of their swing around the guard:
# he walks with his fists up, pumping a little.
ARMS = (
    'R_Clavicle',
    'R_Upperarm',
    'R_Forearm',
    'R_Hand',
    'L_Clavicle',
    'L_Upperarm',
    'L_Forearm',
    'L_Hand',
)
GUARD_SWING = 0.25
# The fists: each hand's fingers bend at the knuckles (4.5 cm from the wrist)
# and again halfway down (7.2 cm), into the palm, which faces down in the
# generator's T pose. Read from the mesh: the hands are 11 cm long.
FINGER_JOINTS = [(0.045, 0.016, 115), (0.072, 0.014, 120)]
PALMS = {'R_Hand': (0, 0, -1), 'L_Hand': (0, 0, -1)}


def clips(rig, fingers):
    out = {}
    idle_hip = None
    order = ['idle_Armature'] + [k for k in CLIPS if k != 'idle_Armature']
    for raw_name in order:
        name, first, last = CLIPS[raw_name]
        action = bpy.data.actions.get(raw_name)
        if action is None:
            ob.fail(f'clip {raw_name} missing from the raw file')
        if name == 'Walk':
            first, last = ob.cycle_end(action)
        frames = ob.trim(action, first, last)
        if name == 'Idle':
            idle_hip = Vector([c.evaluate(0) for c in ob.hip_curves(action)])
            ob.settle(rig, action, GUARD)
        if name == 'Walk':
            ob.in_place(rig, action, idle_hip)
            ob.close_cycle(action)
            frames = ob.stride(
                rig,
                action,
                bpy.data.actions['Idle'],
                STRIDE_SWING,
                STRIDE_HIP_LIFT,
                STRIDE_TEMPO,
            )
            ob.carry(action, bpy.data.actions['Idle'], ARMS, GUARD_SWING)
        if name in ('Attack', 'Cast'):
            ob.start_over_idle(rig, action, idle_hip)
        ob.name_clip(rig, action, name)
        out[name] = {'frames': frames, 'seconds': round(frames / ob.FPS, 3)}
    out['Cast_R'] = ob.gesture(rig, 'Cast_R', 'Idle', CAST_R_KEYS, CAST_R_END)
    out['Cast_Q'] = ob.gesture(rig, 'Cast_Q', 'Idle', CAST_Q_KEYS, CAST_Q_END)
    ob.drop_actions_but(out)
    for action in bpy.data.actions:
        ob.key_turns(action, fingers)
    rig.animation_data.action = None
    return out


def main():
    raw, out, blend = ob.args()
    rig, body = ob.import_raw(raw, NAME)
    ob.decimate(body, TARGET_TRIS)
    ob.face_minus_y(rig, body)
    ob.material(body, NAME, TEXTURE)
    fingers = ob.fists(rig, body, PALMS, FINGER_JOINTS)
    summary = {'clips': clips(rig, fingers)}
    summary.update(ob.standing(rig, body))
    summary['release'] = ob.hand_at(rig, 'Attack', ATTACK_RELEASE_FRAME, 'R_Hand')
    summary['release_left'] = ob.hand_at(rig, 'Attack', ATTACK_RELEASE_FRAME, 'L_Hand')
    plant = ob.plant_speed(rig, bpy.data.actions['Walk'], summary['clips']['Walk']['frames'])
    plant['per_height'] = round(plant['speed'] / summary['height'], 4)
    summary['walk_plant'] = plant
    summary['triangles'] = len(body.data.polygons)
    if blend:
        os.makedirs(os.path.dirname(blend), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=blend)
    ob.export(rig, body, out)
    ob.save_summary('dain', summary, out)


main()
