import * as T from 'three';
import { expect, it } from 'vitest';
import { sabranPose } from './sabran_pose';

const degrees = T.MathUtils.radToDeg;
const range = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
const within = (value: number, lo: number, hi: number, label: string) => {
  expect(value, label).toBeGreaterThanOrEqual(lo);
  expect(value, label).toBeLessThanOrEqual(hi);
};

async function review() {
  const { rig, root, point, template } = await sabranPose();
  const mixer = new T.AnimationMixer(rig);
  const pose = (name: string, f: number) => {
    mixer.stopAllAction();
    const action = mixer.clipAction(template.clips.get(name)!).setLoop(T.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    mixer.setTime(f / 24);
    root.updateMatrixWorld(true);
  };
  const bend = (a: string, b: string, c: string) =>
    degrees(
      point(b)
        .sub(point(a))
        .angleTo(point(c).sub(point(b))),
    );
  const angle = (a: string, b: string) => {
    const d = point(b).sub(point(a));
    return degrees(Math.atan2(Math.abs(d.x), -d.y));
  };
  const turn = (link: string) => {
    const d = point(`L_${link}`).sub(point(`R_${link}`));
    return degrees(Math.atan2(d.z, d.x));
  };
  const axis = (node: string) => point(node, 0, 0.1).sub(point(node)).normalize();
  const shoe = () => point('Rod', 0, -0.655);
  const rotation = (node: string) => rig.getObjectByName(node)!.quaternion.clone();
  return { rig, pose, point, angle, bend, turn, shoe, axis, rotation, template };
}

it('drops both elbows, breathes and returns to the same rest', async () => {
  const { pose, point, angle, bend, shoe, axis, rotation, template } = await review();
  const forearm = [],
    knee = [],
    roll = new Map<string, T.Quaternion>(),
    shoulders = [],
    grip = [],
    chest = [],
    weight = [],
    hand = [],
    face = [],
    fringe = [],
    chain = [];
  for (let f = 0; f <= 72; f++) {
    pose('Idle', f);
    within(angle('L_Upper', 'L_Fore'), 5, 8, 'hanging elbow');
    within(angle('R_Upper', 'R_Fore'), 5, 12, 'supporting elbow');
    within(bend('L_Upper', 'L_Fore', 'L_Hand'), 12, 22, 'loose forearm');
    expect(point('R_Hand').z - point('R_Fore').z).toBeGreaterThan(0.46);
    expect(point('L_Hand').y - point('Pelvis').y).toBeLessThan(0.25);
    expect(point('Head').x - point('GraveGlass').x).toBeGreaterThan(0.5);
    expect(point('GraveGlass').z - point('Head').z).toBeGreaterThan(0.6);
    expect(shoe().z - point('R_Foot').z).toBeLessThan(0.56);
    expect(Math.abs(degrees(Math.atan2(axis('Rod').z, axis('Rod').y)))).toBeLessThan(4);
    knee.push(bend('L_Thigh', 'L_Shin', 'L_Foot'));
    expect(bend('R_Thigh', 'R_Shin', 'R_Foot')).toBeLessThan(9);
    const lower = point('L_Hand').sub(point('L_Fore'));
    forearm.push(degrees(Math.atan2(lower.z, -lower.y)));
    for (const n of ['R_Upper', 'R_Fore', 'R_Hand']) {
      const q = rotation(n);
      if (roll.has(n)) expect(degrees(roll.get(n)!.angleTo(q)), n + f).toBeLessThan(7);
      roll.set(n, q);
    }
    shoulders.push((point('L_Upper').y + point('R_Upper').y) / 2);
    grip.push(degrees(rotation('R_Tip1').angleTo(new T.Quaternion())));
    expect(axis('L_Foot').x - axis('R_Foot').x).toBeGreaterThan(0.25);
    chest.push(point('Chest').y);
    weight.push(point('Pelvis').x);
    hand.push(point('L_Hand').z);
    const sight = point('ColdEye').sub(point('Head'));
    face.push(degrees(Math.atan2(sight.x, sight.z)));
    fringe.push(axis('C_Fringe').x);
    chain.push(axis('Tags').z);
  }
  within(range(shoulders), 0.1, 0.17, 'shoulder lift');
  within(range(grip), 4, 10, 'grip adjustment');
  within(range(chest), 0.1, 0.17, 'breath');
  within(range(weight), 4.65 * 0.02, 4.65 * 0.03, 'weight');
  within(range(hand), 0.093, 0.32, 'free wrist drift');
  within(Math.min(...knee), 12, 16, 'resting knee');
  within(range(forearm), 6, 10, 'forearm drift');
  within(range(face), 10, 20, 'head turn');
  expect(range(fringe)).toBeGreaterThan(0.06);
  expect(range(chain)).toBeGreaterThan(0.03);
  const curls = [0, 1, 2, 3].map((i) => rotation(`L_Tip${i}`).angleTo(new T.Quaternion()));
  for (let i = 1; i < curls.length; i++) expect(curls[i]!).toBeGreaterThan(curls[i - 1]!);
  const nodes = [
    'Pelvis',
    'Head',
    'L_Hand',
    'R_Hand',
    'L_Fore',
    'R_Fore',
    'L_Foot',
    'R_Foot',
    'GraveGlass',
    'L_Rags',
    'C_Fringe',
  ];
  const rest = nodes.map((n) => point(n));
  for (const [name, clip] of template.clips) {
    if (name === 'Walk') continue;
    for (const f of name === 'Death' ? [0] : [0, clip.duration * 24]) {
      pose(name, f);
      nodes.forEach((n, i) => {
        expect(point(n).distanceTo(rest[i]!), name + n).toBeLessThan(0.001);
      });
    }
  }
});

it('swings against the legs and carries the rod forward over a narrow rolling stride', async () => {
  const { pose, point, angle, turn, bend, axis, shoe } = await review();
  pose('Walk', 6);
  const flat = degrees(Math.asin(axis('L_Foot').y));
  const free = [],
    spread = [],
    lag = [],
    wave = [],
    rod = [],
    hips = [],
    shoulders = [],
    foot = [],
    tail = [],
    panel = [],
    knee = [],
    pelvis = [],
    lift = [];
  for (let i = 0; i < 144; i++) {
    const f = i / 6;
    pose('Walk', f);
    // The forearm comes up bent in front: its sideways angle grows with it.
    within(angle('L_Upper', 'L_Fore'), 5, 11, 'free elbow');
    within(angle('R_Upper', 'R_Fore'), 5, 12, 'staff elbow');
    within(bend('L_Upper', 'L_Fore', 'L_Hand'), 8, 31, 'forearm lag');
    expect(point('R_Fore').y).toBeLessThan(point('R_Upper').y - 0.21);
    expect(point('R_Hand').z).toBeGreaterThan(point('R_Fore').z + 0.38);
    expect(point('R_Fore').z).toBeGreaterThan(point('Chest').z - 0.55);
    spread.push(angle('L_Upper', 'L_Fore'));
    const wrist = point('L_Finger1').lerp(point('L_Finger2'), 0.5).sub(point('L_Hand'));
    lag.push(degrees(wrist.angleTo(point('L_Hand').sub(point('L_Fore')))));
    wave.push(point('C_TipCloth', 0, 0.1).z - point('Pelvis').z);
    expect(point('L_Hand').x - point('Pelvis').x).toBeLessThan(0.92);
    expect(point('Head').x - point('GraveGlass').x).toBeGreaterThan(0.7);
    free.push(point('L_Hand').z);
    rod.push(point('R_Hand').z);
    hips.push(turn('Thigh'));
    const line = point('Chest', 0.1).sub(point('Chest'));
    shoulders.push(degrees(Math.atan2(line.z, line.x)));
    pelvis.push(point('Pelvis').x);
    foot.push(point('R_Foot').z);
    tail.push(degrees(Math.asin(axis('C_TipCloth').x)));
    if (i === 36 || i === 108)
      within(
        Math.abs(degrees(Math.asin(point('L_Upper').sub(point('R_Upper')).normalize().y))),
        2,
        5,
        'shoulder drop',
      );
    panel.push(axis('L_Coat').z);
    knee.push(axis('L_Thigh').z);
    lift.push(shoe().y);
    if (i === 0 || i === 72) {
      expect(Math.abs(point('L_Foot').x)).toBeLessThan(0.25);
      const pitch = degrees(Math.asin(axis('L_Foot').y)) - flat;
      if (i === 0) within(pitch, 15, 25, 'heel landing');
      else within(pitch, -45, -30, 'toe push');
    }
    if (i === 36 || i === 108) {
      const cross = point('L_Thigh').sub(point('R_Thigh')).normalize();
      within(Math.abs(degrees(Math.asin(cross.y))), 3, 5, 'free hip');
    }
    if (i === 108) within(bend('L_Thigh', 'L_Shin', 'L_Foot'), 50, 70, 'passing knee');
  }
  within(range(spread), 3, 5, 'free arm swing from front');
  within(Math.max(...lag), 10, 15, 'trailing wrist');
  for (const start of [0, 72])
    within(range(wave.slice(start, start + 72)) / 4.65, 0.06, 0.1, 'cape per step');
  // The free hand goes as far behind the hip as ahead of it.
  within(range(free) / 4.65, 0.15, 0.3, 'swing');
  expect(range(rod)).toBeGreaterThan(0.47);
  expect(free[72]! - free[0]!).toBeGreaterThan(0.7);
  expect(foot[72]!).toBeGreaterThan(foot[0]!);
  within(range(hips), 10, 16, 'hip turn');
  within(range(shoulders), 32, 42, 'counter-turn');
  expect(hips[0]! * shoulders[0]!).toBeLessThan(0);
  within(range(pelvis), 0.18, 0.24, 'weight shift');
  within(Math.max(...lift), 0.23, 0.47, 'staff lift');
  within(range(tail), 15, 24, 'cape sweep');
  const peak = (v: number[]) => v.indexOf(Math.max(...v));
  within((peak(tail) - peak(pelvis)) / 6, 2, 4, 'fringe delay');
  expect(range(panel)).toBeLessThan(range(knee) * 0.97);
  expect(range(panel)).toBeGreaterThan(range(knee) * 0.45);
});

it('draws back, steps and carries each launch through its release', async () => {
  const { pose, point, shoe, turn, axis } = await review();
  for (const [clip, draw, beat, end] of [
    ['Attack', 4, 8, 10],
    ['Cast_W', 2, 6, 7],
  ] as const) {
    pose(clip, 0);
    const rest = point('L_Foot');
    const hip = point('Pelvis'),
      chest = point('Chest');
    pose(clip, draw);
    within(
      Math.abs(turn('Upper')),
      25,
      clip === 'Attack' ? 60 : clip === 'Cast_W' ? 70 : 35,
      'draw',
    );
    const start = point('GraveGlass'),
      counter = point('L_Hand');
    if (clip === 'Cast_W') {
      // The lantern is aimed from the draw on, out ahead of the hips.
      expect(start.z).toBeGreaterThan(hip.z);
      pose(clip, 3);
      within(axis('Rod').z, 0.9, 1, 'aimed');
      pose(clip, 4);
      within(axis('Rod').z, 0.9, 1, 'drive');
      pose(clip, draw);
    }
    expect(point('GraveGlass').z - point('Head').z).toBeLessThan(
      clip === 'Attack' ? 0.42 : clip === 'Cast_W' ? 2.6 : 0.75,
    );
    for (let f = 0; f <= end; f += 0.25) {
      pose(clip, f);
      if (clip === 'Cast_W' && f >= 3.5 && f < 5.75)
        expect(point('GraveGlass').distanceTo(point('Head'))).toBeGreaterThan(1.05);
      else if (clip === 'Cast_W' && f >= 5.75)
        expect(point('ColdEye').y - point('GraveGlass').y).toBeGreaterThan(0.32);
      else
        expect(point('Head').x - point('GraveGlass').x, clip + f).toBeGreaterThan(
          f < draw ? 0.5 : 0.5,
        );
      expect(point('Chest').x - shoe().x, clip + f).toBeGreaterThan(0.63);
    }
    pose(clip, beat);
    if (clip === 'Cast_W') {
      for (let f = 6; f <= 7; f += 0.25) {
        pose(clip, f);
        const wrist = point('R_Finger1').lerp(point('R_Finger2'), 0.5).sub(point('R_Hand'));
        expect(degrees(wrist.angleTo(point('R_Hand').sub(point('R_Fore'))))).toBeLessThan(26);
        const elbow = point('R_Fore').sub(point('R_Upper'));
        expect(Math.abs(degrees(Math.atan2(elbow.x, -elbow.y)))).toBeLessThan(30);
        // Measure the forward lean in the turned torso's own plane.
        within(degrees(Math.acos(axis('Chest').y)), 18, 25, 'lunge');
        expect(point('L_Hand').z).toBeGreaterThan(point('R_Hand').z + 0.25);
        // The chest joint is at the base of the ribs. The high shoulder
        // marks the top of the chest on this turned stance. Sample the wood
        // at the two grips, since the wrist bones lie off the shaft.
        const shoulder = Math.max(point('L_Upper').y, point('R_Upper').y);
        for (const grip of [-0.289, -0.092])
          within(point('Rod', 0, grip).y, point('Pelvis').y, shoulder + 0.16, 'thrust');
        expect(Math.abs(axis('Rod').y)).toBeLessThan(0.06);
      }
      // Aimed from the draw on: the thrust carries the lantern a little further out.
      expect(point('GraveGlass').z - start.z).toBeGreaterThan(0.2);
    } else {
      expect(Math.abs(turn('Thigh'))).toBeGreaterThan(25);
      // Both hands are on the wood from the wind-up: the free one travels less.
      expect(point('L_Hand').z - counter.z).toBeGreaterThan(0.2);
      expect(point('R_Hand').z - point('L_Hand').z).toBeGreaterThan(0.45);
      expect(point('R_Hand').z - point('Chest').z).toBeGreaterThan(0.2 * 4.65);
      expect(point('R_Hand').z - point('R_Fore').z).toBeGreaterThan(0.5);
      const height = point('GraveGlass').y;
      expect(height).toBeLessThan(point('R_Hand').y + 0.08);
      for (let f = 8; f <= 12; f += 0.25) {
        pose(clip, f);
        expect(axis('Rod').y).toBeLessThan(0);
        expect(point('GraveGlass').z).toBeGreaterThan(3.4);
      }
      expect(point('GraveGlass').y).toBeLessThan(height - 0.5);
    }
    pose(clip, end);
    within((point('L_Foot').z - rest.z) / 4.65, clip === 'Attack' ? 0.24 : 0.19, 0.26, 'step');
    expect(point('Pelvis').z - hip.z).toBeGreaterThan(0.46);
    expect(point('Chest').z - chest.z).toBeGreaterThan(0.46);
  }
  pose('Attack', 6);
  expect(turn('Thigh') * turn('Upper')).toBeLessThan(0);
});

it('builds the knocks and clears the eye on every plant', async () => {
  const { pose, point, angle, bend, shoe, axis, rotation, turn } = await review();
  pose('Idle', 0);
  const knee = bend('L_Thigh', 'L_Shin', 'L_Foot');
  const hand = point('L_Hand');
  let previousKnee = knee;
  const curl = rotation('L_Tip2');
  for (const [i, name] of ['Knock', 'Knock_2', 'Knock_3'].entries()) {
    pose(name, 1);
    within(shoe().y / 4.65, [0.09, 0.1, 0.1][i]!, [0.12, 0.12, 0.12][i]!, 'single lift');
    if (i < 2) {
      const high = point('Pelvis').y;
      const shoulder = point('R_Upper').y;
      pose(name, 0.5);
      within(shoe().y / 4.65, 0.035, 0.065, 'mid-lift');
      pose(name, 2);
      within((high - point('Pelvis').y) / 4.65, 0.05, 0.11, 'drive');
      expect(shoulder - point('R_Upper').y).toBeGreaterThan(0.25);
      expect(Math.abs(point('R_Upper').x - shoe().x)).toBeLessThan(0.5);
    }
    if (i === 1) {
      const boot = point('R_Foot');
      expect(Math.hypot(boot.x - shoe().x, boot.z + 0.29 - shoe().z)).toBeLessThan(1.6);
      for (let f = 0.75; f <= 3.6; f += 0.125) {
        pose(name, f);
        // The second knock lands further out, on an arm close to straight.
        within(bend('R_Upper', 'R_Fore', 'R_Hand'), 5, 90, 'loaded elbow');
        expect(point('R_Fore').y).toBeLessThan(point('R_Upper').y + 0.05);
        expect(point('R_Hand').z).toBeGreaterThan(point('R_Upper').z);
      }
    }
    if (i === 2) expect(point('L_Hand').y).toBeLessThan(point('ColdEye').y - 0.45);
    pose(name, 2);
    const impact = bend('L_Thigh', 'L_Shin', 'L_Foot');
    within(impact - knee, 10, 78, 'compression');
    if (i === 2) expect(point('L_Foot').z).toBeGreaterThan(0.25);
    else {
      // The free arm of the second knock folds across the front.
      within(bend('L_Upper', 'L_Fore', 'L_Hand'), 22, 80, 'counterweight');
      expect(angle('L_Upper', 'L_Fore')).toBeLessThan(90);
      const palm = point('L_Finger1').lerp(point('L_Finger2'), 0.5).sub(point('L_Hand'));
      expect(degrees(palm.angleTo(point('L_Hand').sub(point('L_Fore'))))).toBeLessThan(35);
    }
    expect(impact - previousKnee).toBeGreaterThan(3);
    previousKnee = impact;
    expect(point('L_Hand').distanceTo(hand)).toBeGreaterThan(0.13);
    expect(Math.abs(shoe().y)).toBeLessThan(0.003);
    for (let f = 2; f <= 16; f += 0.125) {
      pose(name, f);
      expect(Math.abs(shoe().y), name + f).toBeLessThan(0.005);
    }
  }
  for (const [clip, start, end] of [
    ['Knock', 1, 5],
    ['Knock_2', 1, 5],
    ['Knock_3', 1, 5],
    ['Cast_Q', 4, 11],
    ['Cast_R', 13.2, 30],
  ] as const) {
    for (let f = start; f <= end; f += 0.5) {
      pose(clip, f);
      expect(point('ColdEye').x - point('Rod').x, clip + f).toBeGreaterThan(0.29);
    }
  }
  pose('Cast_Q', 4);
  within(shoe().y / 4.65, 0.19, 0.22, 'Q lift');
  pose('Cast_Q', 6);
  expect(point('L_Foot').z - point('R_Foot').z).toBeGreaterThan(0.25);
  within(turn('Upper'), 28, 42, 'Q lunge');
  for (const side of ['L_', 'R_'])
    within(bend(`${side}Upper`, `${side}Fore`, `${side}Hand`), 6, 24, 'Q extension');

  const touch = bend('L_Thigh', 'L_Shin', 'L_Foot');
  pose('Cast_Q', 11);
  expect(bend('L_Thigh', 'L_Shin', 'L_Foot')).toBeLessThan(touch - 10);
  pose('Cast_Q', 8);
  within(bend('L_Thigh', 'L_Shin', 'L_Foot') - touch, 5, 9, 'Q recoil');
  expect(rotation('L_Tip2').angleTo(curl)).toBeGreaterThan(0.5);
  const width = point('L_Foot').x - point('R_Foot').x;
  pose('Cast_R', 17);
  expect(point('L_Foot').x - point('R_Foot').x).toBeGreaterThan(width * 1.33);
  const raised = axis('C_Fringe');
  for (let f = 12; f <= 28; f++) {
    pose('Cast_R', f);
    expect(degrees(Math.acos(-axis('C_Fringe').y))).toBeLessThan(51);
  }
  expect(degrees(axis('C_Fringe').angleTo(raised))).toBeGreaterThan(20);
});

it('crouches over the planted feet throughout E and guards the chest on Hit', async () => {
  const { pose, point, axis, shoe, turn, angle, bend } = await review();
  pose('Cast_E', 0);
  pose('Cast_E', 3);
  const soles = ['L_Foot', 'R_Foot'].map((n) => point(n));
  pose('Cast_E', 1);
  within(shoe().y / 4.65, 0.1, 0.12, 'E lift');
  pose('Cast_E', 2);
  const iron = shoe();
  for (let f = 2; f <= 24; f += 0.25) {
    pose('Cast_E', f);
    if (f <= 18) expect(shoe().distanceTo(iron)).toBeLessThan(0.008);
    expect(point('GraveGlass').y).toBeGreaterThan(4.6);
    expect(degrees(Math.acos(axis('Chest').y))).toBeLessThan(31);
    expect(point('L_Shin').x - point('R_Shin').x).toBeLessThan(
      1.3 * (point('L_Upper').x - point('R_Upper').x),
    );
    expect(Math.abs(point('Pelvis').z - (soles[0]!.z + soles[1]!.z) / 2)).toBeLessThan(0.465);
    for (const [i, s] of ['L_', 'R_'].entries()) {
      if (f >= 3 && f <= 15) expect(point(`${s}Foot`).distanceTo(soles[i]!)).toBeLessThan(0.02);
      if (f >= 4 && f <= 14)
        within(bend(`${s}Thigh`, `${s}Shin`, `${s}Foot`), 71, 100, 'staggered crouch');
    }
  }
  pose('Hit', 0);
  const foot = point('L_Foot'),
    hand = point('L_Hand');
  pose('Hit', 1);
  expect(degrees(Math.asin(axis('Head').z))).toBeLessThan(-20);
  expect(axis('Chest').z).toBeGreaterThan(-0.2);
  pose('Hit', 2);
  within(Math.abs(turn('Upper')), 19, 26, 'twist');
  within(Math.abs(degrees(Math.asin(axis('Rod').z))), 14, 16, 'shock');
  expect(angle('R_Upper', 'R_Fore')).toBeLessThan(45);
  expect(point('L_Hand').distanceTo(point('Chest'))).toBeLessThan(0.8);
  expect(axis('Chest').z).toBeLessThan(-0.2);
  expect(point('L_Foot').z - foot.z).toBeLessThan(-0.26);
  expect(point('L_Hand').distanceTo(hand)).toBeGreaterThan(0.6);
});

it('lands in stages, lets go, rebounds and lets one knee fall out', async () => {
  const { pose, point, axis, bend, rotation, turn } = await review();
  pose('Death', 0);
  const closed = rotation('R_Tip1');
  pose('Death', 8);
  within(Math.abs(turn('Upper')), 20, 30, 'collapse');
  expect(degrees(Math.asin(axis('Head').z))).toBeGreaterThan(30);
  pose('Death', 13);
  expect(bend('L_Thigh', 'L_Shin', 'L_Foot') - bend('R_Thigh', 'R_Shin', 'R_Foot')).toBeGreaterThan(
    14,
  );
  pose('Death', 15);
  expect(point('Pelvis').y).toBeLessThan(0.65);
  expect(point('Head').y).toBeGreaterThan(1.45);
  expect(bend('L_Thigh', 'L_Shin', 'L_Foot')).toBeGreaterThan(40);
  expect(degrees(axis('Chest').angleTo(axis('L_Thigh').negate()))).toBeGreaterThan(40);
  pose('Death', 18);
  const first = point('Rod').y;
  expect(point('R_Hand').y).toBeLessThan(0.35);
  expect(point('Chest').y).toBeLessThan(0.7);
  pose('Death', 20);
  expect(point('Rod').y).toBeGreaterThan(first + 0.1);
  pose('Death', 22);
  const low = point('ColdEye').y;
  pose('Death', 24);
  expect(point('ColdEye').y).toBeGreaterThan(low + 0.025);
  pose('Death', 32);
  const straight =
    point('R_Thigh').distanceTo(point('R_Shin')) + point('R_Shin').distanceTo(point('R_Foot'));
  expect(point('R_Thigh').distanceTo(point('R_Foot')) / straight).toBeGreaterThan(0.98);
  within(bend('L_Thigh', 'L_Shin', 'L_Foot'), 30, 40, 'fallen knee');
  expect(Math.abs(axis('Rod').x)).toBeGreaterThan(0.25);
  expect(axis('L_Foot').x - axis('R_Foot').x).toBeGreaterThan(0.9);
  expect(Math.abs(point('ColdEye').x - point('Head').x)).toBeGreaterThan(0.07);

  expect(rotation('R_Tip1').angleTo(closed)).toBeGreaterThan(0.85);
  for (const side of ['L_', 'R_']) {
    expect(point(`${side}Hand`).y).toBeLessThan(0.14);
    expect(point(`${side}Fore`).y).toBeLessThan(0.26);
  }
});

it('seats the free palm before the lift and keeps both grips through the loaded part of each gesture', async () => {
  const { rig, pose, shoe, rotation, point, template } = await review();
  const hand = rig.getObjectByName('L_Hand')!;
  const rod = rig.getObjectByName('Rod')!;
  const seat = (along: number) => hand.worldToLocal(rod.localToWorld(new T.Vector3(0, along, 0)));
  // Same glove and grip depth across all five gestures. The forward hand
  // on W takes a higher station as the rear hand slides toward the butt.
  pose('Attack', 8);
  const palm = seat(-0.386);
  const grip = rig.getObjectByName('R_Hand')!;
  pose('Idle', 0);
  const back = grip.worldToLocal(rod.localToWorld(new T.Vector3()));
  pose('Cast_R', 8);
  const closed = rotation('L_Tip1');
  pose('Cast_Q', 0);
  expect(rotation('L_Tip1').angleTo(closed)).toBeGreaterThan(0.5);
  pose('Cast_Q', 2);
  expect(shoe().y).toBeLessThan(0.003);
  for (const [name, start, end] of [
    ['Cast_Q', 2, 11],
    ['Cast_R', 3, 25.2],
    // The free hand lets go of the wood as the staff comes back.
    ['Attack', 3, 13.5],
    ['Knock_3', 1, 9],
    ['Cast_W', 5, 8.5],
  ] as const) {
    for (let f = start; f <= end; f += 0.125) {
      pose(name, f);
      const local = rod.worldToLocal(hand.localToWorld(palm.clone()));
      expect(Math.hypot(local.x, local.z), name + f).toBeLessThan(0.013);
      const right = rod.worldToLocal(grip.localToWorld(back.clone()));
      if (name === 'Cast_Q') within(local.y - right.y, -0.252, -0.081, 'lower grip');
      else if (name === 'Cast_R') within(local.y - right.y, -0.309, -0.097, 'below the chin');
      else if (name === 'Attack')
        // The front hand works up the shaft for the blow and comes back.
        within(local.y - right.y, -0.228, -0.1, 'attack grip');
      else
        within(
          local.y - right.y,
          { Knock_3: -0.084, Cast_W: 0.232 }[name] - 0.005,
          { Knock_3: -0.084, Cast_W: 0.232 }[name] + 0.005,
          'grip spacing',
        );
      expect(rotation('L_Tip1').angleTo(closed), name + f).toBeLessThan(0.13);
    }
  }
  for (const [name, clip] of template.clips) {
    const fingers = [];
    for (let f = 0; f <= clip.duration * 24; f += 0.5) {
      pose(name, f);
      fingers.push(degrees(rotation('L_Tip1').angleTo(closed)));
      if (name === 'Idle') expect(point('R_Hand').distanceTo(point('Rod'))).toBeLessThan(0.22);
    }
    expect(range(fingers), name).toBeGreaterThan(['Idle', 'Walk'].includes(name) ? 24 : 2);
  }
});

it('passes the shaft outside the eye even between the keys of the overhead lift', async () => {
  const { pose, shoe, point } = await review();
  for (let i = 0; i <= 14 * 24; i++) {
    pose('Cast_R', i / 24);
    const from = shoe();
    const to = point('GraveGlass');
    // Keep the lantern above the shoe throughout the lift and descent.
    expect(to.y - from.y).toBeGreaterThan(4.63);
    const eye = point('ColdEye');
    const shaft = new T.Line3(from.setZ(0), to.setZ(0));
    eye.z = 0;
    expect(
      shaft.closestPointToPoint(eye, true, new T.Vector3()).distanceTo(eye),
      String(i / 24),
    ).toBeGreaterThan(0.45);
    if (i >= 8 * 24 && i <= 10 * 24)
      for (const side of ['L_', 'R_']) {
        if (side === 'R_') expect(point('R_Hand').y).toBeGreaterThan(point('R_Fore').y);
        if (side === 'R_') expect(point('R_Hand').y).toBeGreaterThan(point('ColdEye').y);
        else {
          expect(point('L_Hand').y).toBeLessThan(point('ColdEye').y - 0.45);
          expect(point('L_Fore').y).toBeLessThan(point('L_Upper').y - 0.15);
        }
      }
  }
});

it('carries both hands down together on R before opening the lower fist', async () => {
  const { pose, point, rotation } = await review();
  pose('Cast_R', 8);
  const closed = rotation('L_Tip1');
  for (const side of ['L_', 'R_']) {
    let height = Infinity;
    for (let f = 10.2; f <= 13.2; f += 0.125) {
      pose('Cast_R', f);
      const hand = point(`${side}Hand`);
      expect(hand.y).toBeLessThan(height + 0.002);
      height = hand.y;
    }
    pose('Cast_R', 13.2);
    within(point(`${side}Hand`).y, point('Pelvis').y, point('Chest').y + 0.12, 'impact');
  }
  pose('Cast_R', 30.5);
  expect(rotation('L_Tip1').angleTo(closed)).toBeGreaterThan(0.5);
});

it('opens the off hand on release and clears the coat on the return', async () => {
  const { pose, point, rotation, angle } = await review();
  for (const [clip, release, start, end] of [
    ['Cast_Q', 11, 14, 17],
    ['Cast_W', 9, 12, 15],
    ['Knock_3', 9, 14, 15],
  ] as const) {
    pose(clip, release);
    const grip = rotation('L_Tip1');
    for (let f = start; f <= end; f += 0.25) {
      pose(clip, f);
      expect(rotation('L_Tip1').angleTo(grip), clip + f).toBeGreaterThan(0.5);
      expect(angle('L_Upper', 'L_Fore'), clip + f).toBeLessThan(25);
      const wrist = point('L_Hand').sub(point('Pelvis'));
      expect(Math.hypot(wrist.x, wrist.z), clip + f).toBeGreaterThan(0.82);
      expect(wrist.y, clip + f).toBeLessThan(0.45);
    }
  }
});

it('passes the step down the cape and carries the tip through the fall', async () => {
  const { pose, point, axis } = await review();
  // Compare travel at the waist with flex relative to the next link.
  // Measuring just the tip in world space counts a rigid swing as a wave.
  const belt = [],
    tip = [];
  for (let f = 0; f < 24; f += 0.25) {
    pose('Walk', f);
    belt.push(point('Pelvis').z - point('C_Fringe').z);
    tip.push(degrees(axis('C_Fringe').angleTo(axis('C_TipCloth'))));
  }
  for (const start of [0, 48]) {
    const peak = (v: number[]) => {
      const step = v.slice(start, start + 48);
      return step.indexOf(Math.max(...step)) / 4;
    };
    within(peak(tip) - peak(belt), 2, 4.5, 'wave delay');
    within(range(tip.slice(start, start + 48)), 14, 26, 'hem bend');
  }
  // An offset tip folded a bright horizontal ridge through the middle.
  for (const f of [8, 9, 10]) {
    pose('Death', f);
    for (const s of ['L_', 'C_', 'R_']) {
      const fringe = `${s}Fringe`;
      const seam = point(`${s}TipCloth`).sub(point(fringe));
      expect(degrees(seam.angleTo(axis(fringe)))).toBeLessThan(1);
      expect(seam.length()).toBeCloseTo(0.0974 * 4.64753, 2);
    }
  }
});

it('carries the near shoulder into the two-handed reach', async () => {
  const { point, pose } = await review();
  for (const [name, frames] of [
    ['Cast_Q', [2, 4, 6, 8]],
    ['Cast_W', [5, 6, 7]],
    ['Knock_3', [2, 6, 8, 9]],
  ] as const) {
    for (const f of frames) {
      pose(name, f);
      const ribs = point('Chest', 0.1).sub(point('Chest')).normalize();
      const clavicle = point('L_Clavicle', 0, 0.1).sub(point('L_Clavicle')).normalize();
      within(degrees(ribs.angleTo(clavicle)), 14, 22, `${name} clavicle`);
    }
  }
});

it('loads one leg at rest and passes both sides of the hip on the walk', async () => {
  const { point, pose, bend, axis, rotation } = await review();
  for (let f = 0; f <= 72; f++) {
    pose('Idle', f);
    within(bend('L_Thigh', 'L_Shin', 'L_Foot'), 10, 18, 'soft knee');
    expect(axis('Chest').x).toBeLessThan(0);
  }
  for (const [f, direction] of [
    [0, -1],
    [12, 1],
  ] as const) {
    pose('Walk', f);
    within(
      (direction * (point('L_Hand').z - point('Pelvis').z)) / 4.65,
      0.1,
      0.16,
      'swing past hip',
    );
  }
  for (const clip of ['Idle', 'Walk', 'Knock', 'Knock_2', 'Hit', 'Attack', 'Cast_E']) {
    pose(clip, 0);
    const open = rotation('L_Tip2');
    const fingers = [];
    for (let f = 1; f <= 10; f++) {
      pose(clip, clip === 'Idle' ? f * 3 : f);
      fingers.push(degrees(open.angleTo(rotation('L_Tip2'))));
    }
    expect(Math.max(...fingers), clip).toBeGreaterThan(8);
  }
});

it('loads the forward knee and drops the supporting elbow on each plant', async () => {
  const { point, pose, bend, angle, axis } = await review();
  for (const [clip, a, b] of [
    ['Cast_E', 3, 13],
    ['Cast_Q', 6, 10],
    ['Knock_3', 2, 5],
  ] as const) {
    for (let f = a; f <= b; f += 0.25) {
      pose(clip, f);
      const front = point('L_Foot').z,
        rear = point('R_Foot').z;
      within((front - rear) / 4.65, 0.15, 0.2, 'lunge');
      within(point('Pelvis').z, rear, front, clip);
      expect(bend('L_Thigh', 'L_Shin', 'L_Foot')).toBeGreaterThan(
        bend('R_Thigh', 'R_Shin', 'R_Foot') + 3,
      );
      expect(angle('R_Upper', 'R_Fore'), clip + f).toBeLessThan(45);
      within(point('R_Hand').y, point('Pelvis').y, point('Chest').y + 0.04, 'sliding fist');
      expect(point('R_Upper').y - point('R_Fore').y, clip + f).toBeGreaterThan(0.24);
    }
  }
  pose('Cast_E', 3);
  const raised = point('L_Hand').y,
    spread = point('L_Tip0').distanceTo(point('L_Tip3'));
  pose('Cast_E', 10);
  within((raised - point('L_Hand').y) / 4.65, 0.05, 0.09, 'press');
  expect(point('L_Tip0').distanceTo(point('L_Tip3'))).toBeGreaterThan(spread + 0.014);
  pose('Cast_Q', 6);
  within(degrees(Math.asin(axis('Rod').z)), 1, 3, 'shoe plant');
  for (const f of [3, 5, 8, 12, 16]) {
    pose('Cast_E', f);
    const palm = point('L_Finger1').lerp(point('L_Finger2'), 0.5).sub(point('L_Hand')).normalize();
    expect(palm.z).toBeGreaterThan(0.48);
    expect(palm.y).toBeLessThan(-0.28);
    within(bend('L_Upper', 'L_Fore', 'L_Hand'), 20, 50, 'press elbow');
  }
});

it('lets the lantern carry the blow through, with the tags falling under their pin', async () => {
  const { point, pose, axis } = await review();
  pose('Attack', 0);
  const hip = point('Pelvis');
  pose('Attack', 8);
  expect(point('Pelvis').z - hip.z).toBeGreaterThan(0.75);
  const hand = point('R_Hand').y;
  let height = point('GraveGlass').y;
  for (let f = 8.25; f <= 12; f += 0.25) {
    pose('Attack', f);
    const next = point('GraveGlass').y;
    expect(next).toBeLessThan(height - 0.02);
    height = next;
  }
  expect(point('R_Hand').y).toBeLessThan(hand - 0.5);
  for (const [name, frames] of [
    ['Attack', [8, 9, 10, 11, 12]],
    ['Cast_R', [8, 9, 10]],
    ['Cast_W', [5, 6, 7]],
  ] as const) {
    for (const f of frames) {
      pose(name, f);
      expect(axis('Tags').y, name + f).toBeLessThan(-Math.cos(T.MathUtils.degToRad(20)));
    }
  }
});

it('moves one raised boot at a time on the way out and back in R', async () => {
  const { point, pose } = await review();
  for (const [start, end, step, anchor] of [
    [3, 7, 'R_Foot', 'L_Foot'],
    [7, 13, 'L_Foot', 'R_Foot'],
    [25, 32, 'L_Foot', 'R_Foot'],
    [32, 39, 'R_Foot', 'L_Foot'],
  ] as const) {
    pose('Cast_R', start);
    const fixed = point(anchor),
      from = point(step);
    pose('Cast_R', end);
    const total = Math.abs(point(step).x - from.x);
    pose('Cast_R', start);
    let high = 0;
    for (let f = start; f <= end; f += 0.125) {
      pose('Cast_R', f);
      expect(point(anchor).distanceTo(fixed)).toBeLessThan(0.006);
      const foot = point(step);
      high = Math.max(high, foot.y - from.y);
      const travel = Math.abs(foot.x - from.x);
      if (travel > 0.01 && travel < total - 0.02)
        expect(foot.y - from.y, `${step} ${f}`).toBeGreaterThan(0.006);
    }
    expect(high).toBeGreaterThan(0.03 * 4.65);
    expect(Math.abs(point(step).x - from.x)).toBeGreaterThan(0.38);
  }
  // A wide plant, not a squat that pulls the coat into a cone.
  pose('Cast_R', 13.2);
  within(Math.abs(point('L_Foot').x - point('R_Foot').x) / 4.65, 0.3, 0.37, 'plant width');
});

it('brings the guard up over two frames and drops the pelvis before the boots roll in Death', async () => {
  const { pose, point, axis, rotation } = await review();
  pose('Hit', 0);
  const start = point('L_Hand');
  pose('Hit', 0.75);
  const fraction = point('L_Hand').distanceTo(start);
  pose('Hit', 2);
  expect(fraction).toBeLessThan(point('L_Hand').distanceTo(start) * 0.57);
  pose('Death', 0);
  const sole = axis('L_Foot'),
    grip = rotation('R_Tip1');
  let hip = Infinity;
  for (let f = 8; f <= 13; f++) {
    pose('Death', f);
    expect(point('Pelvis').y).toBeLessThan(hip - 0.04);
    hip = point('Pelvis').y;
    expect(Math.abs(sole.y - axis('L_Foot').y)).toBeLessThan(0.04);
    expect(point('L_Foot').y).toBeLessThan(0.35);
  }
  expect(hip).toBeLessThan(0.58);
  pose('Death', 15);
  expect(grip.angleTo(rotation('R_Tip1'))).toBeGreaterThan(0.8);
  pose('Death', 23);
  const iron = point('GraveGlass'),
    wrist = point('R_Hand');
  pose('Death', 32);
  expect(point('GraveGlass').distanceTo(iron)).toBeLessThan(0.001);
  expect(point('R_Hand').distanceTo(wrist)).toBeGreaterThan(0.06);
  expect(point('R_Hand').distanceTo(point('Rod'))).toBeGreaterThan(0.75);
});

it('keeps the cape close through a two-handed knock', async () => {
  const { pose, point } = await review();
  for (const f of [2, 3, 5, 7, 10, 11, 12]) {
    pose('Knock_3', f);
    expect(point('Pelvis').z - point('C_Fringe').z).toBeLessThan(0.48);
    expect(point('Chest').z - point('C_Drape').z).toBeLessThan(0.44);
  }
});

it('lifts the catching boot, buckles unevenly and drops the open hand before the staff lands', async () => {
  const { pose, point, rotation, bend } = await review();
  for (const [start, end] of [
    [0, 3],
    [4, 10],
  ] as const) {
    pose('Hit', start);
    const a = point('L_Foot');
    pose('Hit', (start + end) / 2);
    expect(point('L_Foot').y - a.y).toBeGreaterThan(0.15);
    expect(Math.abs(point('L_Foot').z - a.z)).toBeGreaterThan(0.18);
    pose('Hit', end);
    expect(point('L_Foot').y).toBeCloseTo(a.y, 3);
  }
  pose('Idle', 0);
  const closed = rotation('R_Tip1');
  expect(point('Pelvis').x).toBeLessThan(-0.03 * 4.65);
  pose('Death', 4);
  expect(bend('L_Thigh', 'L_Shin', 'L_Foot') - bend('R_Thigh', 'R_Shin', 'R_Foot')).toBeGreaterThan(
    15,
  );
  pose('Death', 8);
  expect(point('R_Upper').y - point('R_Fore').y).toBeGreaterThan(0.2);
  expect(bend('R_Upper', 'R_Fore', 'R_Hand')).toBeGreaterThan(35);
  pose('Death', 10);
  expect(closed.angleTo(rotation('R_Tip1'))).toBeGreaterThan(0.9);
  const line = new T.Line3(point('Rod', 0, -0.655), point('GraveGlass'));
  const palm = point('R_Hand');
  expect(line.closestPointToPoint(palm, true, new T.Vector3()).distanceTo(palm)).toBeGreaterThan(
    0.36,
  );
  for (const f of [13, 14, 15, 16, 17, 18, 19]) {
    pose('Cast_Q', f);
    expect(Math.abs(point('Rod', 0, -0.655).y)).toBeLessThan(0.006);
  }
});

it.each(['Knock', 'Knock_2'])(
  'returns the counterweight in one continuous arc on %s',
  async (name) => {
    const { pose, point } = await review();
    pose(name, 0);
    const rest = point('L_Hand');
    pose(name, 2);
    // The first strike keeps the free arm by the ribs, the second throws it across.
    if (name === 'Knock') expect(point('L_Hand').z).toBeLessThan(point('L_Upper').z + 0.6);
    else expect(point('L_Hand').z).toBeGreaterThan(rest.z + 0.5);
    let last = point('L_Hand');
    for (let i = 49; i <= 384; i++) {
      pose(name, i / 24);
      const hand = point('L_Hand');
      expect(hand.distanceTo(last)).toBeLessThan(0.055);
      if (i >= 216) expect(hand.distanceTo(rest)).toBeLessThan(0.08 * 4.65);
      last = hand;
    }
    expect(point('L_Hand').distanceTo(rest)).toBeLessThan(0.001);
  },
);

it('carries the staff outside the elbow and breathes around a planted point', async () => {
  const { pose, point, axis, shoe, bend } = await review();
  for (const name of ['Idle', 'Walk']) {
    pose(name, 0);
    const iron = shoe(),
      sway = [],
      arc = [];
    for (let i = 0; i <= (name === 'Idle' ? 72 : 24) * 6; i++) {
      pose(name, i / 6);
      if (name === 'Idle') expect(shoe().distanceTo(iron)).toBeLessThan(0.002);
      sway.push(degrees(Math.asin(axis('Rod').z)));
      expect(point('R_Fore').x - point('Rod').x).toBeGreaterThan(0.04);
      expect(point('R_Fore').x - point('R_Hand').x).toBeGreaterThan(0.1);
      const hand = point('R_Finger1').lerp(point('R_Finger2'), 0.5).sub(point('R_Hand'));
      expect(degrees(hand.angleTo(point('R_Hand').sub(point('R_Fore'))))).toBeLessThan(
        name === 'Idle' ? 22 : 30,
      );
      if (name === 'Walk') {
        const arm = point('L_Fore').sub(point('L_Upper'));
        arc.push(degrees(Math.atan2(arm.z, -arm.y)));
        within(bend('L_Upper', 'L_Fore', 'L_Hand'), 8, 30, 'elbow');
        // Ahead, the forearm brushes the robe at the height of the hip.
        expect(point('L_Tip2').y).toBeLessThan(point('Pelvis').y + 0.12);
      }
    }
    if (name === 'Idle') {
      within(range(sway), 1, 3.5, 'delayed lantern');
      within(sway.indexOf(Math.max(...sway)) / 6, 2, 6, 'sway lag');
    } else {
      within(Math.min(...arc), -42, -17, 'backswing');
      within(Math.max(...arc), 15, 30, 'forward swing');
    }
  }
});

it('opens the lower fist before leaving the wood and retracts behind it', async () => {
  const { pose, point, rig, rotation, bend } = await review();
  const hand = rig.getObjectByName('L_Hand')!,
    rod = rig.getObjectByName('Rod')!;
  pose('Attack', 8);
  const palm = hand.worldToLocal(rod.localToWorld(new T.Vector3(0, -0.386, 0)));
  const closed = rotation('L_Tip1');
  for (const [name, start, end] of [
    ['Cast_R', 3, 25.2],
    ['Knock_3', 0.8, 9],
  ] as const) {
    for (let i = 0; i <= (end + 4) * 24; i++) {
      const f = i / 24;
      pose(name, f);
      const p = hand.localToWorld(palm.clone());
      const local = rod.worldToLocal(p.clone());
      const open = degrees(rotation('L_Tip1').angleTo(closed));
      if (open < 12 || (f >= start && f <= end))
        expect(Math.hypot(local.x, local.z), name + f).toBeLessThan(0.011);
      if (f >= end + 1.5 && f <= end + 2.55) {
        within(bend('L_Upper', 'L_Fore', 'L_Hand'), 28, 70, 'folding elbow');
        for (let digit = 0; digit < 4; digit++)
          expect(point(`L_Tip${digit}`).z, name + f).toBeLessThan(point('Rod').z);
      }
      if (f >= end + 0.5) {
        expect(open).toBeGreaterThan(35);
        expect(point('L_Hand').z - point('Rod').z).toBeLessThan(0.002);
      }
    }
  }
});

it('sweeps W across the target with the forward elbow flexed below the shoulder', async () => {
  const { pose, point, bend, axis } = await review();
  for (let f = 6; f <= 7.5; f += 0.125) {
    pose('Cast_W', f);
    within(bend('L_Upper', 'L_Fore', 'L_Hand'), 30, 50, 'forward elbow');
    const upper = point('L_Upper').sub(point('L_Fore'));
    expect(upper.y).toBeGreaterThan(0.45);
    expect(degrees(upper.angleTo(new T.Vector3(0, 1, 0)))).toBeLessThan(60);
    expect(axis('Rod').x).toBeGreaterThan(0.7);
    expect(point('L_Hand').y).toBeGreaterThan(point('Pelvis').y);
  }
  pose('Attack', 8);
  expect(Math.abs(axis('Rod').x)).toBeLessThan(0.08);
  pose('Cast_Q', 6);
  const contact = point('Rod', 0, -0.655);
  expect(contact.z - point('L_Foot').z).toBeGreaterThan(0.45);
  for (let f = 6; f <= 8.5; f += 0.125) {
    pose('Cast_Q', f);
    expect(point('Rod', 0, -0.655).distanceTo(contact)).toBeLessThan(0.015);
  }
});

it('presses through E with a supple wrist, and rolls the raised boot on Hit', async () => {
  const { pose, point, axis } = await review();
  pose('Cast_E', 3);
  const high = point('L_Hand');
  for (let f = 1; f <= 16; f += 0.125) {
    pose('Cast_E', f);
    const fingers = point('L_Finger1').lerp(point('L_Finger2'), 0.5).sub(point('L_Hand'));
    expect(degrees(fingers.angleTo(point('L_Hand').sub(point('L_Fore'))))).toBeLessThan(40);
  }
  pose('Cast_E', 13);
  const delta = point('L_Hand').sub(high);
  expect(delta.length()).toBeGreaterThan(0.08 * 4.65);
  expect(delta.y).toBeLessThan(-0.3);
  expect(delta.z).toBeLessThan(-0.14);
  pose('Hit', 0);
  const flat = axis('L_Foot').y;
  pose('Hit', 2);
  expect(axis('L_Foot').y - flat).toBeGreaterThan(0.16);
  pose('Hit', 7);
  expect(axis('L_Foot').y - flat).toBeLessThan(-0.2);
});

it('drops the released lantern away from the torso with one bounce', async () => {
  const { pose, point, axis } = await review();
  const speeds = [];
  let last = 0;
  for (let f = 7; f <= 18; f++) {
    pose('Death', f);
    const angle = degrees(Math.acos(axis('Rod').y));
    speeds.push(angle - last);
    last = angle;
  }
  expect(speeds[9]!).toBeGreaterThan(speeds[2]! * 1.5);
  within(degrees(Math.asin(Math.abs(axis('Rod').x))), 30, 65, 'fall azimuth');
  const low = point('GraveGlass');
  pose('Death', 20);
  expect(point('GraveGlass').y).toBeGreaterThan(low.y + 0.12);
  // The one bounce lasts to frame 23.
  pose('Death', 23);
  const still = point('GraveGlass');
  expect(still.y).toBeLessThan(low.y + 0.01);
  for (let i = 23; i <= 32; i++) {
    pose('Death', i);
    expect(point('GraveGlass').distanceTo(still)).toBeLessThan(0.002);
  }
});

it('seats both palms on the lower half and clears hood and shoulders on the cut', async () => {
  const { pose, point, shoe, axis, rig } = await review();
  const down = new T.Vector3(0, -1, 0);
  pose('Attack', 5.52);
  expect(degrees(point('R_Fore').sub(point('R_Upper')).angleTo(down))).toBeLessThan(65);
  pose('Idle', 0);
  const right = rig.getObjectByName('R_Hand')!;
  const palm = right.worldToLocal(rig.getObjectByName('Rod')!.getWorldPosition(new T.Vector3()));
  for (let f = 8; f <= 12.8; f += 0.1) {
    pose('Attack', f);
    const station = rig.getObjectByName('Rod')!.worldToLocal(right.localToWorld(palm.clone())).y;
    within((0.655 + station) * 4.65, 1.9, 2.4, 'forward grip');
    const rear = rig.getObjectByName('Rod')!.worldToLocal(point('L_Hand')).y;
    const front = rig.getObjectByName('Rod')!.worldToLocal(point('R_Hand')).y;
    within((0.655 + station - (front - rear)) / 1.095, 0.24, 0.36, 'trailing wood');
    // At least a forearm between the fists, so that the staff has leverage.
    expect(point('R_Hand').distanceTo(point('L_Hand'))).toBeGreaterThan(
      point('R_Fore').distanceTo(point('R_Hand')),
    );
    const shaft = new T.Line3(shoe(), point('GraveGlass'));
    for (const name of ['R_Upper', 'L_Upper', 'Head']) {
      const centre = point(name);
      expect(
        centre.distanceTo(shaft.closestPointToPoint(centre, true, new T.Vector3())),
        name + f,
      ).toBeGreaterThan(0.46);
    }
    expect(axis('Rod').z).toBeGreaterThan(0.87);
  }
});

it('carries the lamp through a continuous sweep, with the wrist behind the wood', async () => {
  const { pose, point, axis, rig } = await review();
  pose('Idle', 0);
  const grip = rig.getObjectByName('R_Hand')!;
  const staff = rig.getObjectByName('Rod')!;
  const palm = grip.worldToLocal(staff.getWorldPosition(new T.Vector3()));
  let last = axis('Rod');
  for (let i = 1; i <= 18 * 8; i++) {
    const f = i / 8;
    pose('Cast_W', f);
    const v = axis('Rod');
    // The lantern is snapped forward to be on its mark at the release.
    expect(degrees(v.angleTo(last)), String(f)).toBeLessThan(65 / 8);
    last = v;
    const contact = staff.worldToLocal(grip.localToWorld(palm.clone()));
    expect(Math.hypot(contact.x, contact.z)).toBeLessThan(0.003);
    const wrist = point('R_Finger1').lerp(point('R_Finger2'), 0.5).sub(point('R_Hand'));
    expect(degrees(wrist.angleTo(point('R_Hand').sub(point('R_Fore')))), String(f)).toBeLessThan(
      85,
    );
    if (f >= 5.6 && f <= 10) {
      expect(point('GraveGlass').z).toBeGreaterThan(point('Head').z + 0.6);
      expect(point('GraveGlass').y).toBeLessThan(point('ColdEye').y);
    }
  }
});

it('winds E below the shoulder, shifts weight at rest and topples with the released staff', async () => {
  const { pose, point, axis, bend, rotation, rig } = await review();
  pose('Cast_E', 1.2);
  within(
    degrees(
      point('L_Fore')
        .sub(point('L_Upper'))
        .angleTo(new T.Vector3(0, -1, 0)),
    ),
    40,
    55,
    'wind-up',
  );
  within(bend('L_Upper', 'L_Fore', 'L_Hand'), 30, 50, 'elbow');
  const fingers = [],
    look = [],
    knee = [];
  for (let i = 0; i < 72; i++) {
    pose('Idle', i);
    fingers.push(degrees(rotation('L_Tip2').angleTo(new T.Quaternion())));
    const head = rig.getObjectByName('Head')!;
    const face = new T.Vector3(0, 0, 1).applyQuaternion(
      head.getWorldQuaternion(new T.Quaternion()),
    );
    look.push(degrees(Math.atan2(face.x, face.z)));
    knee.push(bend('L_Thigh', 'L_Shin', 'L_Foot'));
  }
  expect(range(fingers)).toBeGreaterThan(5);
  expect(range(knee)).toBeGreaterThan(2);
  within(range(look), 10, 20, 'head yaw');
  pose('Death', 0.32 * 24);
  expect(degrees(Math.acos(axis('Rod').y))).toBeGreaterThanOrEqual(18);
  for (let f = 7.7; f <= 10; f += 0.25) {
    pose('Death', f);
    const hips = point('Pelvis');
    const heels = point('L_Foot').lerp(point('R_Foot'), 0.5);
    expect(hips.z - heels.z > -0.6 || axis('Chest').z < -0.4).toBe(true);
  }
  pose('Death', 32);
  expect(point('ColdEye').y).toBeGreaterThan(point('Chest').y + 0.18);
  const local = rig
    .getObjectByName('Chest')!
    .getWorldQuaternion(new T.Quaternion())
    .invert()
    .multiply(rig.getObjectByName('Head')!.getWorldQuaternion(new T.Quaternion()));
  const face = new T.Vector3(0, 0, 1).applyQuaternion(local);
  within(Math.abs(degrees(Math.asin(face.x))), 30, 45, 'final head roll');
});

it('turns the trunk opposite ways on the first two knocks', async () => {
  const { pose, turn } = await review();
  pose('Knock', 2);
  const first = turn('Upper');
  pose('Knock_2', 2);
  expect(Math.abs(turn('Upper') - first)).toBeGreaterThan(30);
  expect(Math.sign(turn('Upper'))).toBe(-Math.sign(first));
});
