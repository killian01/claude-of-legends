import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { instantiateChampion } from '../src/render/champions/assets';
import { retintTeam } from '../src/render/team_tint';
import { toonifyMaterials } from '../src/render/toon';
import { earnedSkinIndex, skinOf } from '../src/sim/content/skins';
import { section } from './limb_section';
import { sabranPose } from './sabran_pose';

it('keeps the cloth opaque and the clasp free of the oak wash', async () => {
  const { rig, visual } = await sabranPose();
  const material = (name: string) =>
    (rig.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>)
      .material;
  const cloth = material('Sexton');
  expect(cloth.transparent).toBe(false);
  expect(cloth.opacity).toBe(1);
  expect(cloth.vertexColors).toBe(true);
  expect(material('SoundingRod').vertexColors).toBe(true);
  expect(material('GraveGlass').vertexColors).toBe(true);
  const clasp = material('Mantle');
  expect(clasp.vertexColors).toBe(false);
  for (const team of [0xff4a43, 0x437fea]) {
    retintTeam(rig, team);
    expect(clasp.color.getHex()).toBe(team);
    expect(cloth.color.getHex()).toBe(0xffffff);
  }
  visual.dispose();
});

it.each([false, true])('keeps the wet sleeves and legs full, lite %s', async (lite) => {
  const { rig, root, template } = await sabranPose(lite);
  const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
  const mixer = new THREE.AnimationMixer(rig);
  for (const [clip, frame] of [
    ['Idle', 0],
    ['Walk', 6],
    ['Cast_Q', 6],
    ['Knock_3', 8],
    ['Cast_W', 5],
    ['Cast_R', 6],
    ['Cast_R', 9],
    ['Cast_R', 17.2],
    ['Death', 25],
  ] as const) {
    mixer.stopAllAction();
    mixer.clipAction(template.clips.get(clip)!).play();
    mixer.setTime(frame / 24);
    root.updateMatrixWorld(true);
    for (const side of ['R_', 'L_'])
      for (const [a, b] of [
        ['Upper', 'Fore'],
        ['Fore', 'Hand'],
        ['Thigh', 'Shin'],
        ['Shin', 'Foot'],
      ] as const) {
        const area = (rest: boolean) => section(mesh, side + a, side + b, 0.5, rest);
        const ratio = area(false) / area(true);
        expect(Math.abs(ratio - 1), clip + side + a).toBeLessThan(0.1);
      }
  }
});

it('distributes roll along the links and keeps it off the hinges', async () => {
  const { rig, template } = await sabranPose();
  const mixer = new THREE.AnimationMixer(rig);
  const clip = template.clips.get('Cast_R')!;
  mixer.clipAction(clip).play();
  for (const side of ['R_', 'L_'])
    for (const [link, end] of [
      ['Upper', 'Fore'],
      ['Fore', 'Hand'],
      ['Thigh', 'Shin'],
      ['Shin', 'Foot'],
    ] as const) {
      const joint = rig.getObjectByName(side + link)!;
      // Read the bind direction in the hinge frame even if the wrist
      // has intermediate rotation joints at the end of the forearm.
      const bind = template.scene.getObjectByName(joint.name)!;
      const tip = template.scene.getObjectByName(side + end)!;
      const axis = bind.worldToLocal(tip.getWorldPosition(new THREE.Vector3())).normalize();
      const rest = bind.quaternion.clone().invert();
      const twist = rig.getObjectByName(`${side + link}Twist`)!;
      mixer.setTime(0);
      const start = twist.quaternion.clone();
      let travel = 0;
      for (let f = 1; f < clip.duration * 24; f++) {
        mixer.setTime(f / 24);
        travel = Math.max(travel, start.angleTo(twist.quaternion));
        if (link === 'Shin' || link === 'Fore') {
          const q = rest.clone().multiply(joint.quaternion);
          expect(Math.abs(axis.dot(new THREE.Vector3(q.x, q.y, q.z))), joint.name).toBeLessThan(
            0.001,
          );
        }
      }
      expect(travel, twist.name).toBeGreaterThan(0.001);
    }
});

it.each([false, true])(
  'closes the shoulder lining, trims the cuffs and joins the soles, lite %s',
  async (lite) => {
    const { rig } = await sabranPose(lite);
    const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
    const { geometry: g, skeleton } = mesh;
    const p = g.getAttribute('position'),
      index = g.getAttribute('skinIndex'),
      uv = g.getAttribute('uv');
    const faces = g.getIndex()!;
    const owner = (i: number) => skeleton.bones[index.getX(i)]!.name;
    for (const side of ['L_', 'R_', '']) {
      // Only the welt uses plain leather. The lining uses an embroidered
      // strip from the vest under the matching scales. Weld UV splits by
      // position before counting boundary edges on each closed surface.
      for (const link of side ? ['Clavicle', 'Foot'] : ['Chest']) {
        const edges = new Map<string, number>();
        const xs: number[] = [],
          ys: number[] = [],
          zs: number[] = [];
        for (let i = 0; i < faces.count; i += 3) {
          const ids = [0, 1, 2].map((j) => faces.getX(i + j));
          if (
            ids.some(
              (j) =>
                owner(j) !== side + link ||
                (link === 'Foot' ? uv.getY(j) < 0.94 : uv.getX(j) < 0.439 || uv.getY(j) < 0.94),
            )
          )
            continue;
          if (link === 'Clavicle')
            for (const j of ids) {
              const x = Math.abs(p.getX(j));
              if (x < 0.06) expect(skeleton.bones[index.getY(j)]!.name).toBe('Chest');
              if (x > 0.145) expect(skeleton.bones[index.getY(j)]!.name).toBe(`${side}Upper`);
            }
          const keys = ids.map((j) => {
            xs.push(p.getX(j));
            ys.push(p.getY(j));
            zs.push(p.getZ(j));
            return [p.getX(j), p.getY(j), p.getZ(j)].map((x) => Math.round(x * 1e6)).join(',');
          });
          for (let j = 0; j < 3; j++) {
            const key = [keys[j], keys[(j + 1) % 3]].sort().join('/');
            edges.set(key, (edges.get(key) ?? 0) + 1);
          }
        }
        if (link === 'Foot') {
          // Keep the rolling edge narrow above the two bearing points.
          expect(Math.max(...ys)).toBeLessThan(0.035);
          const toe = Math.max(...zs);
          const upper = Math.max(...zs.filter((_, i) => ys[i]! > 0.017));
          expect(toe - upper).toBeGreaterThan(0.005);
          expect(Math.max(...ys.filter((_, i) => zs[i]! > toe - 0.002))).toBeLessThan(0.011);
        }
        expect(edges.size).toBeGreaterThan(60);
        expect([...edges.values()].every((n) => n === 2)).toBe(true);
        expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(link === 'Foot' ? 0.06 : 0.1);
        expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(
          link === 'Foot' ? 0.03 : link === 'Chest' ? 0.11 : 0.064,
        );
        expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(link === 'Foot' ? 0.14 : 0.07);
      }
    }
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i));
      if (x < 0.205 || p.getY(i) < 0.6) continue;
      expect(owner(i)).toMatch(/_(Upper|Fore|Hand|Finger|Tip)/);
      if (x > 0.29 && x < 0.35) expect(p.getY(i)).toBeGreaterThan(0.741);
    }
  },
);

it.each([false, true])('spreads the actual coat wider on R than Q, lite %s', async (lite) => {
  const { rig, template, root, visual } = await sabranPose(lite);
  const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
  const mixer = new THREE.AnimationMixer(rig);
  const index = mesh.geometry.getAttribute('skinIndex');
  const coat = Array.from({ length: index.count }, (_, i) => i).filter((i) =>
    /_(Coat|Pleat|Rags|Seam)/.test(mesh.skeleton.bones[index.getX(i)]!.name),
  );
  const span = (clip: string, frame: number) => {
    mixer.stopAllAction();
    mixer.clipAction(template.clips.get(clip)!).play();
    mixer.setTime(frame / 24);
    root.updateMatrixWorld(true);
    const xs = coat.map((i) => mesh.getVertexPosition(i, new THREE.Vector3()).x);
    return Math.max(...xs) - Math.min(...xs);
  };
  // The robe hangs now instead of following each shin out.
  expect(span('Cast_R', 13.2)).toBeGreaterThan(span('Cast_Q', 8) * 1.25);
  visual.dispose();
});

it.each([false, true])(
  'rounds the hood, seats both scales and drops the coat below the ribs in Death, lite %s',
  async (lite) => {
    const { rig, template, root, point } = await sabranPose(lite);
    const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
    const g = mesh.geometry;
    const p = g.getAttribute('position'),
      index = g.getAttribute('skinIndex');
    const owner = (i: number) => mesh.skeleton.bones[index.getX(i)]!.name;
    const ids = Array.from({ length: p.count }, (_, i) => i);
    const profile = (low: number, high: number, center: boolean) =>
      Math.max(
        ...ids
          .filter(
            (i) =>
              p.getY(i) >= low &&
              p.getY(i) < high &&
              (center ? Math.abs(p.getX(i)) < 0.023 : Math.abs(p.getX(i)) > 0.034),
          )
          .map((i) => p.getZ(i)),
      );
    expect(profile(0.88, 0.916, true) - profile(0.88, 0.916, false)).toBeGreaterThan(0.03);
    expect(profile(0.862, 0.88, true) - profile(0.862, 0.88, false)).toBeGreaterThan(0.02);
    expect(profile(0.934, 0.97, true) - profile(0.97, 1, true)).toBeGreaterThan(0.024);
    const mixer = new THREE.AnimationMixer(rig);
    const pose = (name: string, f: number) => {
      mixer.stopAllAction();
      const action = mixer.clipAction(template.clips.get(name)!).setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      mixer.setTime(f / 24);
      root.updateMatrixWorld(true);
    };
    const vertex = (i: number) =>
      mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
    const caps = ids.filter((i) => owner(i).endsWith('Clavicle'));
    // Measure from the cloth on top of the shoulder. The arm pivot
    // sits well below the top of the mantle.
    const shoulder = caps.filter((i) => p.getX(i) > 0.075);
    for (let frame = 6; frame <= 7.5; frame += 0.125) {
      pose('Cast_W', frame);
      const top = Math.max(...shoulder.map((i) => vertex(i).y));
      expect((top - point('L_Fore').y) / template.scale).toBeGreaterThanOrEqual(0.143);
    }
    const belt = ids.filter(
      (i) => Math.abs(p.getX(i)) < 0.035 && p.getZ(i) > 0.045 && Math.abs(p.getY(i) - 0.635) < 0.04,
    );
    for (const name of ['Idle', 'Walk', 'Knock_2', 'Cast_Q']) {
      for (let f = 0; f < template.clips.get(name)!.duration * 24; f += 1) {
        pose(name, f);
        const clasp = point('Mantle');
        expect(
          Math.min(...belt.map((i) => vertex(i).distanceTo(clasp))) / template.scale,
          name + f,
        ).toBeLessThan(0.015);
      }
    }
    for (const name of ['Idle', 'Walk']) {
      for (let f = 0; f < template.clips.get(name)!.duration * 24; f += 0.25) {
        pose(name, f);
        const widths = ['L_', 'R_'].map((side) =>
          Math.max(
            ...caps
              .filter((i) => owner(i).startsWith(side))
              .map((i) => Math.abs(vertex(i).x - point('Head').x)),
          ),
        );
        expect(Math.max(...widths) / Math.min(...widths), name + f).toBeLessThan(1.05);
      }
    }
    const coat = ids.filter((i) =>
      /_(Rags|Coat|Seam|Pleat)(Fold|Back|Inside|Edge|Front)?$/.test(owner(i)),
    );
    for (const side of ['L_', 'R_']) {
      const sleeve = ids.filter(
        (i) =>
          [`${side}Upper`, `${side}UpperTwist`].includes(owner(i)) &&
          Math.abs(p.getX(i)) > 0.155 &&
          Math.abs(p.getX(i)) < 0.2,
      );
      const lip = caps.filter((i) => owner(i) === `${side}Clavicle` && Math.abs(p.getX(i)) > 0.134);
      expect(lip.length).toBeGreaterThan(5);
      expect(sleeve.length).toBeGreaterThan(8);
      for (const [clip, frames] of [
        ['Idle', [0, 18, 36, 54]],
        ['Walk', [0, 3, 6, 9, 12, 15, 18, 21]],
        ['Attack', [8, 11]],
        ['Knock', [1, 2, 7]],
        ['Knock_2', [1, 3, 7, 10.5]],
        ['Knock_3', [1, 3, 7, 10.5, 13]],
        ['Cast_Q', [2, 4, 6, 8, 11]],
        ['Cast_W', [5, 6]],
        ['Cast_E', [1, 3, 7, 11, 15]],
        ['Hit', [2]],
      ] as const) {
        mixer.stopAllAction();
        mixer.clipAction(template.clips.get(clip)!).play();
        for (const f of frames) {
          mixer.setTime(f / 24);
          root.updateMatrixWorld(true);
          const joint = point(`${side}Upper`),
            elbow = point(`${side}Fore`);
          const line = new THREE.Line3(joint, elbow);
          const distance = (v: THREE.Vector3) =>
            v.distanceTo(line.closestPointToPoint(v, true, new THREE.Vector3()));
          const radius = Math.max(...sleeve.map((i) => distance(vertex(i))));
          const label = clip + f + side;
          if (['Cast_Q', 'Walk', 'Knock_3', 'Cast_E'].includes(clip)) {
            // Compare actual front surfaces. The rest bones themselves
            // run back from knee to ankle even under a vertical panel.
            const medianDepth = (h: number) => {
              const depths = coat
                .filter(
                  (i) =>
                    owner(i).startsWith(side) &&
                    p.getZ(i) > 0.031 &&
                    Math.abs(p.getY(i) - h) < 0.026,
                )
                .map((i) => vertex(i).z)
                .sort((a, b) => a - b);
              expect(depths.length).toBeGreaterThan(3);
              return depths[Math.floor(depths.length / 2)]!;
            };
            const knee = medianDepth(0.3),
              middle = medianDepth(0.235),
              hem = medianDepth(0.18);
            expect(Math.abs(knee - hem), label).toBeLessThan(template.scale * 0.06);
            expect(Math.abs(middle - (knee + hem) / 2), label).toBeLessThan(template.scale * 0.03);
          }
          expect(radius, label).toBeLessThan(template.scale * 0.047);
          expect(radius, label).toBeGreaterThan(template.scale * 0.03);
          const outside = lip.map(vertex);
          expect(Math.min(...outside.map(distance)), label).toBeLessThan(template.scale * 0.037);
          const top = Math.max(...outside.map((v) => v.y));
          expect(top - joint.y, label).toBeLessThan(0.36);
          if (clip === 'Idle' || clip === 'Walk') {
            expect(point('Head').y - top, label).toBeGreaterThan(side === 'L_' ? 0.11 : 0.09);
            if (side === 'L_') expect(point('L_Hand').x - point('Pelvis').x).toBeLessThan(0.83);
          }
        }
      }
    }
    const ribs = ids.filter((i) => owner(i) === 'Chest');
    for (let f = 18; f <= 32; f++) {
      pose('Death', f);
      const top = Math.max(...ribs.map((i) => vertex(i).y));
      const skirt = coat.map((i) => vertex(i).y);
      expect(Math.max(...skirt)).toBeLessThan(1.3 * top);
      expect(Math.max(point('L_Shin').y, point('R_Shin').y)).toBeLessThan(top);
      if (f >= 22) {
        expect(Math.min(...skirt)).toBeLessThan(0.085);
        // Both front lips come to rest on the legs.
        for (const s of ['L_', 'R_']) {
          const lip = coat.filter(
            (i) => owner(i).startsWith(s) && owner(i).endsWith('Fold') && p.getZ(i) > 0.025,
          );
          expect(Math.min(...lip.map((i) => vertex(i).y))).toBeLessThan(0.75);
        }
      }
    }
    for (const s of ['L_', 'R_']) {
      for (const edge of ['Inside', 'Edge']) {
        const hem = coat.filter((i) => owner(i) === `${s}Rags${edge}`);
        expect(hem.length).toBeGreaterThanOrEqual(3);
        expect(Math.min(...hem.map((i) => vertex(i).y))).toBeLessThan(
          edge === 'Inside' ? 0.29 : 0.21,
        );
      }
    }
    for (const f of [2, 4, 7, 10, 14, 18]) {
      pose('Cast_E', f);
      mesh.computeBoundingBox();
      const bounds = mesh.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
      expect(bounds.min.y).toBeGreaterThan(-0.001);
      expect(bounds.max.y).toBeGreaterThan(3.4);
    }
  },
);

it.each([false, true])(
  'keeps the inside lit, overlaps the back slit and fits the front to the thigh, lite %s',
  async (lite) => {
    const { rig, template, root, point } = await sabranPose(lite);
    const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
    expect((mesh.material as THREE.Material).side).toBe(THREE.DoubleSide);
    const g = mesh.geometry;
    const p = g.getAttribute('position'),
      index = g.getAttribute('skinIndex');
    const owner = (i: number) => mesh.skeleton.bones[index.getX(i)]!.name;
    const ids = Array.from({ length: p.count }, (_, i) => i);
    const mixer = new THREE.AnimationMixer(rig);
    const vertex = (i: number) =>
      mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
    const sides = ['L_', 'R_'].map((side) => ({
      sign: side === 'L_' ? 1 : -1,
      seam: ids.filter((i) => owner(i) === `${side}Seam`),
      front: ids.filter(
        (i) => owner(i).startsWith(`${side}Coat`) && p.getY(i) > 0.32 && p.getY(i) < 0.45,
      ),
      thigh: ids.filter(
        (i) => owner(i).startsWith(`${side}Thigh`) && p.getY(i) > 0.32 && p.getY(i) < 0.45,
      ),
      link: `${side}Thigh`,
    }));
    for (const [clip, frames] of [
      ['Idle', [0, 18, 36, 54]],
      ['Walk', [0, 3, 6, 9, 12, 15, 18, 21]],
      ['Knock_3', [1, 2, 4, 6, 8, 10.5, 11, 12, 13]],
      ['Cast_Q', [3, 6, 8]],
      ['Cast_E', [3, 8, 13]],
      ['Attack', [8, 12]],
      ['Hit', [3, 5]],
    ] as const) {
      mixer.stopAllAction();
      mixer.clipAction(template.clips.get(clip)!).play();
      for (const f of frames) {
        mixer.setTime(f / 24);
        root.updateMatrixWorld(true);
        for (const { sign, seam, front, thigh, link } of sides) {
          if (clip === 'Idle')
            expect(
              Math.min(...seam.map((i) => sign * (vertex(i).x - point('Pelvis').x))),
            ).toBeLessThan(0);
          // Compare the front of the two surfaces along the thigh normal.
          const axis = point(link, 0, 0.1).sub(point(link)).normalize();
          const forward = new THREE.Vector3(0, 0, 1).projectOnPlane(axis).normalize();
          const depth = (set: number[]) => Math.max(...set.map((i) => vertex(i).dot(forward)));
          expect(depth(front) - depth(thigh), clip + f + link).toBeLessThan(4.65 * 0.075);
        }
      }
    }
  },
);

it.each([false, true])(
  'keeps one connected train, two panels and a sewn shoulder seam, lite %s',
  async (lite) => {
    const { rig, template, root, point } = await sabranPose(lite);
    const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
    const g = mesh.geometry,
      pos = g.getAttribute('position'),
      index = g.getAttribute('skinIndex'),
      faces = g.getIndex()!;
    const owner = (i: number) => mesh.skeleton.bones[index.getX(i)]!.name;
    // Weld texture splits before measuring islands. A strip can be perfectly
    // weighted and still have no edge joining it to the garment.
    const parent = Array.from({ length: pos.count }, (_, i) => i);
    function find(i: number): number {
      if (parent[i] !== i) parent[i] = find(parent[i]!);
      return parent[i]!;
    }
    const link = (i: number, j: number) => {
      parent[find(i)] = find(j);
    };
    const seen = new Map<string, number>();
    const ids = parent.slice();
    for (const i of ids) {
      const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].join(',');
      link(i, seen.get(key) ?? i);
      seen.set(key, i);
    }
    for (let i = 0; i < faces.count; i += 3) {
      link(faces.getX(i), faces.getX(i + 1));
      link(faces.getX(i), faces.getX(i + 2));
    }
    const panels = ids.filter((i) => /_(Coat|Pleat|Rags|Seam)/.test(owner(i)));
    const cape = ids.filter((i) => /_(Drape|Fringe|TipCloth)/.test(owner(i)));
    expect(new Set(panels.map(find)).size).toBe(2);
    expect(new Set(cape.map(find)).size).toBe(1);
    const cloth = find(cape[0]!);
    const seam = ids.filter((i) => find(i) === cloth && pos.getY(i) > 0.68);
    expect(seam.length).toBeGreaterThan(15);
    // The top row is rigid in chest space. Compare it to the elliptical
    // yoke there, including its two corners, before any shoulder rotation.
    for (const i of seam) {
      expect(owner(i)).toBe('Chest');
      expect(g.getAttribute('skinWeight').getX(i)).toBeCloseTo(1, 4);
      const x = pos.getX(i);
      const back = 0.012 + 0.065 * Math.sqrt(Math.max(0, 1 - (x / 0.095) ** 2));
      expect(-pos.getZ(i) - back).toBeLessThan(0.02);
    }
    const gloves = ids.filter((i) => /_(Hand|Finger|Tip\d)/.test(owner(i)));
    const colour = g.getAttribute('color');
    // The paint is in the atlas: no vertex tint reddens a glove.
    for (const i of gloves) expect(colour.getZ(i)).toBeGreaterThanOrEqual(colour.getX(i));
    const mixer = new THREE.AnimationMixer(rig);
    const vertex = (i: number) =>
      mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
    const cap = ids.filter((i) => owner(i) === 'L_Clavicle' && pos.getX(i) > 0.13);
    const thighs = ids.filter((i) => owner(i).includes('Thigh'));
    const train = cape.filter((i) => pos.getY(i) < 0.424);
    let depth = 0;
    for (const [name, frames] of [
      ['Idle', [0, 18, 36, 54]],
      ['Walk', [0, 3, 6, 9, 12, 15, 18, 21]],
      ['Knock', [1, 3, 5, 7, 10]],
      ['Attack', [15, 17, 18]],
      ['Cast_R', [26, 30, 33]],
      ['Cast_E', [3, 8, 12, 20]],
      ['Death', [23, 24, 26, 28, 30, 32]],
    ] as const) {
      mixer.stopAllAction();
      const action = mixer.clipAction(template.clips.get(name)!).setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      const wave: number[] = [];
      for (const f of frames) {
        mixer.setTime(f / 24);
        root.updateMatrixWorld(true);
        const depths = cap.map((i) => vertex(i).z);
        const size = Math.max(...depths) - Math.min(...depths);
        depth ||= size;
        expect(size, name + f).toBeLessThan(depth * 1.05);
        if (name === 'Walk') {
          // Check the leading panel against the actual shin in horizontal
          // slices. The thigh test alone misses a hollow below the knee.
          if (f === 9 || f === 21) {
            const side = f === 9 ? 'R_' : 'L_';
            const leg = ids.filter((i) => owner(i).startsWith(side) && /Shin|Thigh/.test(owner(i)));
            const panel = panels.filter((i) => owner(i).startsWith(side));
            // Intersect edges with the plane. On the light mesh the nearest
            // vertices can be on opposite sides of the bulge of the calf.
            const section = (indices: number[]) => {
              const points = new Map(indices.map((i) => [i, vertex(i)]));
              return (height: number) => {
                let depth = -Infinity;
                const y = height * template.scale;
                for (let i = 0; i < faces.count; i++) {
                  const a = points.get(faces.getX(i));
                  const b = points.get(faces.getX(i % 3 === 2 ? i - 2 : i + 1));
                  if (!a || !b || a.y < y === b.y < y) continue;
                  depth = Math.max(depth, a.z + ((b.z - a.z) * (y - a.y)) / (b.y - a.y));
                }
                return depth;
              };
            };
            const front = section(panel),
              shin = section(leg);
            for (const height of [0.19, 0.23, 0.27, 0.31]) {
              const clearance = (front(height) - shin(height)) / template.scale;
              // The coat is open in front: the leading leg may step out through the slit.
              expect(clearance, side + height).toBeGreaterThan(-0.06);
              expect(clearance, side + height).toBeLessThan(0.029);
            }
          }
          const hem = train.map((i) => vertex(i).z);
          wave.push((Math.max(...hem) + Math.min(...hem)) / 2 - point('Pelvis').z);
        }
        if (name === 'Death') {
          const top = (group: number[]) => Math.max(...group.map((i) => vertex(i).y));
          expect(top(panels) - top(thighs), name + f).toBeLessThan(0.04 * template.scale);
        }
      }
      for (const step of [wave.slice(0, 4), wave.slice(4)])
        if (step.length)
          expect(Math.max(...step) - Math.min(...step)).toBeGreaterThan(0.04 * template.scale);
    }
  },
);

it.each([false, true])(
  'wraps both gloves and the underarm in the painted strips, lite %s',
  async (lite) => {
    const { rig, visual } = await sabranPose(lite);
    const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
    const g = mesh.geometry,
      p = g.getAttribute('position'),
      uv = g.getAttribute('uv'),
      paint = g.getAttribute('color');
    const ids = Array.from({ length: p.count }, (_, i) => i);
    for (const sign of [-1, 1]) {
      // Compare the same transverse band on both sides to the old cap.
      const band = ids.filter((i) => {
        const x = p.getX(i) * sign;
        return x > 0.12 && x < 0.15 && p.getY(i) > 0.69;
      });
      const depths = band.map((i) => p.getZ(i));
      const width = (Math.max(...depths) - Math.min(...depths)) / (lite ? 0.0896 : 0.0946);
      expect(width).toBeGreaterThanOrEqual(0.8);
      expect(width).toBeLessThanOrEqual(0.88);
      const wraps = ids.filter((i) => {
        const x = p.getX(i) * sign;
        return x > 0.25 && x < 0.335 && p.getY(i) > 0.69;
      });
      expect(wraps.length).toBeGreaterThan(10);
      // The bracers use the same painted islands without a blue vertex tint.
      for (const i of wraps) {
        expect(paint.getX(i)).toBe(1);
        expect(paint.getZ(i)).toBe(1);
      }
      const glove = ids.filter((i) => p.getX(i) * sign > 0.36 && p.getY(i) > 0.6);
      expect(glove.length).toBeGreaterThan(30);
      for (const i of glove) {
        expect(uv.getY(i)).toBeGreaterThan(0.94);
        expect(uv.getX(i)).toBeGreaterThan(0.21);
        expect(uv.getX(i)).toBeLessThan(0.41);
        expect(paint.getX(i)).toBeCloseTo(1, 2);
        expect(paint.getZ(i)).toBeGreaterThan(0.98);
      }
      const seam = ids.filter(
        (i) => uv.getY(i) > 0.94 && uv.getX(i) > 0.43 && p.getX(i) * sign > 0.1,
      );
      expect(seam.length).toBeGreaterThan(18);
      const u = seam.map((i) => uv.getX(i));
      expect(Math.max(...u) - Math.min(...u)).toBeGreaterThan(0.45);
    }
    // The hem of the belt is wider. Take the band below it to catch
    // inflation in the front panels without measuring the clasp.
    const waist = ids.filter(
      (i) => Math.abs(p.getY(i) - 0.475) < 0.011 && Math.abs(p.getX(i)) < 0.14,
    );
    expect(waist.length).toBeGreaterThan(50);
    expect(Math.max(...waist.map((i) => p.getZ(i)))).toBeLessThan(0.074);
    const blades = ids.filter(
      (i) =>
        p.getZ(i) < -0.06 &&
        p.getY(i) > 0.71 &&
        p.getY(i) < 0.82 &&
        Math.abs(p.getX(i)) < 0.1 &&
        uv.getY(i) < 0.94,
    );
    expect(blades.length).toBeGreaterThan(20);
    // Their tone is painted in the atlas now, not washed by vertex.
    expect(blades.reduce((sum, i) => sum + paint.getX(i), 0) / blades.length).toBeCloseTo(1, 2);
    visual.dispose();
  },
);

it('separates the gestures in a thumbnail from the match camera', async () => {
  const { rig, template, root, visual } = await sabranPose();
  const mixer = new THREE.AnimationMixer(rig);
  const meshes = ['Sexton', 'SoundingRod', 'GraveGlass'].map(
    (n) => rig.getObjectByName(n) as THREE.Mesh,
  );
  // A 40 pixel body. Splat the projected vertices into a common ground frame.
  // Keep the iron and the body at the same scale and omit colour and lights.
  const masks = new Map<string, Set<number>>();
  const v = new THREE.Vector3();
  for (const [name, f] of [
    ['Attack', 8],
    ['Cast_W', 6],
    ['Cast_Q', 6],
    ['Cast_E', 8],
    ['Cast_R', 13.2],
    ['Knock', 2],
    ['Knock_2', 2],
    ['Knock_3', 2],
  ] as const) {
    mixer.stopAllAction();
    mixer.clipAction(template.clips.get(name)!).play();
    mixer.setTime(f / 24);
    root.updateMatrixWorld(true);
    const mask = new Set<number>();
    for (const mesh of meshes) {
      for (let i = 0; i < mesh.geometry.getAttribute('position').count; i++) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
        const column = Math.round((v.x * 40) / 4.65);
        const row = Math.round(((24 * v.y - 40 * v.z) * 40) / (Math.hypot(24, 40) * 4.65));
        for (const offset of [0, 1, 128, 129]) mask.add(128 * row + column + offset);
      }
    }
    for (const [other, previous] of masks) {
      let overlap = 0;
      for (const i of previous) if (mask.has(i)) overlap++;
      expect(overlap / (mask.size + previous.size - overlap), `${name} vs ${other}`).toBeLessThan(
        0.88,
      );
    }
    masks.set(name, mask);
  }
  visual.dispose();
});

it('keeps the wool and oak matte and preserves the blue lamp through both lighting passes', async () => {
  const bytes = readFileSync('public/models/champions/sabran.glb');
  const { materials } = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  for (const name of ['Tar', 'Mantle', 'SoundingRod']) {
    const m = materials.find((item: { name: string }) => item.name === name);
    expect(m.alphaMode ?? 'OPAQUE').toBe('OPAQUE');
    expect(m.extensions ?? {}).toEqual({});
    expect(m.pbrMetallicRoughness.metallicFactor).toBe(0);
    expect(m.pbrMetallicRoughness.roughnessFactor).toBeGreaterThanOrEqual(
      name === 'SoundingRod' ? 0.8 : 0.9,
    );
  }
  const { rig, visual } = await sabranPose();
  toonifyMaterials(rig, true);
  for (const name of ['Sexton', 'Mantle', 'SoundingRod', 'GraveGlass']) {
    const mat = (
      rig.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>
    ).material;
    expect(mat.transparent).toBe(false);
    expect(mat.depthWrite).toBe(true);
    const shader = {
      fragmentShader: '#include <lights_fragment_begin>\n#include <opaque_fragment>',
    };
    mat.onBeforeCompile(
      shader as THREE.WebGLProgramParametersWithUniforms,
      null as unknown as THREE.WebGLRenderer,
    );
    expect(shader.fragmentShader).toContain('pointLight.decay >');
    expect(shader.fragmentShader).toContain('diffuseColor.rgb * 0.24');
    expect(shader.fragmentShader).not.toMatch(/spellEdge|edge \* edge/);
    if (name === 'GraveGlass') {
      const light = mat.emissive.clone().multiplyScalar(mat.emissiveIntensity);
      // A pale blue with a near white heart, the atlas of the glass shading it.
      expect(light.b).toBeGreaterThan(0.89);
      expect(light.g).toBeGreaterThan(0.45);
      expect(light.g).toBeLessThan(light.b);
      expect(light.r).toBeLessThan(light.g);
    }
  }
  visual.dispose();
});

it.each([false, true])(
  'matches both sleeves and cuffs through the reach and hit, lite %s',
  async (lite) => {
    const { rig, root, template, visual } = await sabranPose(lite);
    const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
    const mixer = new THREE.AnimationMixer(rig);
    for (const clip of ['Idle', 'Knock_2', 'Hit']) {
      mixer.stopAllAction();
      mixer.clipAction(template.clips.get(clip)!).play();
      for (const f of [0.75, 2, 3.5]) {
        mixer.setTime(f / 24);
        root.updateMatrixWorld(true);
        for (const [a, b] of [
          ['Upper', 'Fore'],
          ['Fore', 'Hand'],
        ] as const) {
          const girth = (s: string) => Math.sqrt(section(mesh, s + a, s + b, 0.5, false));
          expect(Math.abs(girth('L_') / girth('R_') - 1)).toBeLessThan(0.05);
        }
      }
    }
    visual.dispose();
  },
);

it.each([false, true])(
  'covers the loaded knees and shoulder blades on the posed surface, lite %s',
  async (lite) => {
    const { rig, template, root, point, visual } = await sabranPose(lite);
    const mesh = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
    const faces = mesh.geometry.getIndex()!;
    const pos = mesh.geometry.getAttribute('position');
    const mixer = new THREE.AnimationMixer(rig);
    // Project actual faces onto a grid. A ray through a gap misses both sides.
    for (const [clip, frames] of [
      ['Cast_E', [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]],
      ['Cast_R', [3.6, 13.2, 17, 25]],
      ['Cast_Q', [6, 8, 10]],
      ['Knock_3', [2, 5, 8]],
    ] as const) {
      mixer.stopAllAction();
      mixer.clipAction(template.clips.get(clip)!).play();
      for (const f of frames) {
        mixer.setTime(f / 24);
        root.updateMatrixWorld(true);
        const atKnee = clip === 'Cast_E';
        const center = atKnee
          ? point('L_Shin').lerp(point('R_Shin'), 0.5)
          : point('Chest').lerp(point('R_Upper'), 0.65);
        const size = template.scale * 0.005;
        const projected = Array.from({ length: pos.count }, (_, i) => {
          const v = mesh
            .getVertexPosition(i, new THREE.Vector3())
            .applyMatrix4(mesh.matrixWorld)
            .sub(center)
            .divideScalar(size);
          return new THREE.Vector2(v.x, v.y);
        });
        const half = atKnee ? 11 : 4,
          rows = atKnee ? 20 : 6;
        const grid = new Set<number>();
        for (let i = 0; i < faces.count; i += 3) {
          const a = projected[faces.getX(i)]!,
            b = projected[faces.getX(i + 1)]!,
            c = projected[faces.getX(i + 2)]!;
          const y0 = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y)));
          const y1 = Math.min(rows, Math.max(a.y, b.y, c.y));
          if (y0 > y1) continue;
          const x0 = Math.max(-half, Math.ceil(Math.min(a.x, b.x, c.x)));
          const x1 = Math.min(half, Math.max(a.x, b.x, c.x));
          const edge = (a: THREE.Vector2, b: THREE.Vector2, x: number, y: number) =>
            (x - a.x) * (b.y - a.y) - (y - a.y) * (b.x - a.x);
          for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) {
              const u = edge(a, b, x, y),
                v = edge(b, c, x, y),
                w = edge(c, a, x, y);
              if (Math.min(u, v, w) >= 0 || Math.max(u, v, w) <= 0) grid.add(100 * y + x);
            }
        }
        expect(grid.size, clip + f).toBe((rows + 1) * (half * 2 + 1));
      }
    }
    visual.dispose();
  },
);

it('keeps the Candlebone dye and candlelight independent of the base blue lamp', async () => {
  const { template, visual } = await sabranPose();
  const skin = earnedSkinIndex('sabran');
  const palette = skinOf('sabran', skin);
  const { rig } = instantiateChampion('sabran', template, 0xff4a43, skin, { ring: false });
  const glass = rig.getObjectByName('GraveGlass') as THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshLambertMaterial
  >;
  expect(palette.name).toBe('Candlebone');
  expect(glass.material.emissive.getHex()).toBe(palette.accent);
  const coat = rig.getObjectByName('Sexton') as THREE.Mesh;
  expect(coat.geometry.userData.dyed).toBe(`body|sabran|${skin}`);
  expect(
    (template.scene.getObjectByName('Sexton') as THREE.Mesh).geometry.userData.dyed,
  ).toBeUndefined();
  visual.dispose();
});
