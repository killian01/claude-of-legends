import { Euler, PerspectiveCamera, Plane, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { starOrchard } from '../server/star_orchard';
import { courtFocus } from '../src/render/follow_camera';
import { facingRingGeometry } from '../src/render/move_marker';
import { Renderer } from '../src/render/renderer';
import { TerrainNavGrid } from '../src/sim/terrain_nav';

const { map, navigation } = starOrchard();
const terrain = new TerrainNavGrid(navigation);

describe('the view out of the Star Orchard', () => {
  it('points the tip of the foot ring toward the Sanctum from every seat', () => {
    const ring = facingRingGeometry();
    const vertices = ring.getAttribute('position');
    let tip = new Vector3();
    for (let i = 0; i < vertices.count; i++) {
      const p = new Vector3().fromBufferAttribute(vertices, i);
      if (p.lengthSq() > tip.lengthSq()) tip = p;
    }
    expect(tip.length()).toBeCloseTo(1.68);
    const renderer = Object.assign(Object.create(Renderer.prototype), { world: { map } });
    for (const pos of map.spawns!) {
      const home = map.sanctums.find((s) => s.team === pos.team)!;
      const yaw = renderer.restYawOf(1, { kind: 'champion', team: pos.team, pos });
      const forward = tip
        .clone()
        .applyEuler(new Euler(-Math.PI / 2, yaw, 0, 'YXZ'))
        .normalize();
      expect(forward.dot(new Vector3(home.x - pos.x, 0, home.z - pos.z).normalize())).toBeCloseTo(
        1,
      );
    }
    ring.dispose();
  });
  it.each([
    [1280, 720],
    [844, 390],
    [812, 321],
    [1024, 768],
  ])('keeps all ten starting positions in reach at %i by %i', (width, height) => {
    const aspect = width / height;
    const camera = new PerspectiveCamera(50, aspect, 0.1, 500);
    // Exercise the real projection, screen offsets, mirrored Z and terrain
    // intersection without creating a canvas, a WebGL context or a match.
    const renderer = Object.assign(Object.create(Renderer.prototype), {
      world: { map },
      camera,
      terrain,
      raycaster: new Raycaster(),
      groundPlane: new Plane(new Vector3(0, 1, 0), 0),
      canvasRect: () => ({ width, height, left: 17, top: 21 }),
    }) as Renderer;
    expect(map.spawns).toHaveLength(10);
    for (const { x, z, team } of map.spawns!) {
      const feet = new Vector3(x, terrain.heightAt(x, z), z);
      for (const zoom of [0.65, 0.85, 1.45]) {
        const aim = courtFocus(map, team, feet, zoom, aspect, height);
        expect(aim.y).toBe(feet.y);
        expect((aim.x - x) * (team === 0 ? 1 : -1)).toBeGreaterThan(0);
        const target = new Vector3(aim.x, aim.y, map.size - aim.z);
        camera.position.copy(target).addScaledVector(new Vector3(0, 40, 24), zoom);
        camera.lookAt(target);
        camera.updateMatrixWorld();
        const screen = renderer.projectToScreen(x, 0, z)!;
        expect(Math.abs((screen.x - 17) / width - 0.5)).toBeLessThan(0.13);
        expect(Math.abs((screen.y - 21) / height - 0.5)).toBeLessThan(0.08);
        if (height <= 400) expect(screen.y - 21).toBeCloseTo(height / 2);
        for (const p of [{ x, z }, map.fountains[team]!.pads![2]!]) {
          const point = renderer.projectToScreen(p.x, 0, p.z)!;
          const click = renderer.groundPointAt(point.x, point.y)!;
          expect(click.x).toBeCloseTo(p.x, 3);
          expect(click.z).toBeCloseTo(p.z, 3);
        }
      }
    }
  });

  it('lets go smoothly on the way out and leaves other maps alone', () => {
    for (const f of map.fountains) {
      const dir = f.team === 0 ? 1 : -1;
      const at = (distance: number) =>
        new Vector3(f.x + dir * distance * 0.8, 1, f.z + dir * distance * 0.6);
      let prev = courtFocus(map, f.team, at(0), 1.45, 16 / 9, 720);
      for (let i = 1; i <= 400; i++) {
        const feet = at(i / 10);
        const point = courtFocus(map, f.team, feet, 1.45, 16 / 9, 720);
        expect(point.distanceTo(prev)).toBeLessThan(0.101);
        expect((point.x - prev.x) * dir).toBeGreaterThan(0);
        if (i > 360) expect(point).toBe(feet);
        prev = point;
      }
    }
    const p = new Vector3(1, 2, 3);
    expect(courtFocus({ fountains: [], sanctums: [] }, 0, p, 0.85, 1, 390)).toBe(p);
  });
});

it('projects all four minimap corners like clicks under free camera and zoom', () => {
  const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 500);
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    camera,
    terrain,
    world: { map },
    raycaster: new Raycaster(),
    groundPlane: new Plane(new Vector3(0, 1, 0), 0),
    tracked: new Map([[23, { yaw: Math.PI / 2 }]]),
    canvasRect: () => ({ width: 800, height: 450, left: 15, top: 30 }),
  }) as Renderer;
  for (const zoom of [0.65, 1.45]) {
    camera.position.set(65, 40 * zoom, 70 + 24 * zoom);
    camera.lookAt(65, 0, 70);
    camera.updateMatrixWorld();
    const view = renderer.minimapView(23)!;
    expect(view.yaw).toBe(Math.PI / 2);
    expect(renderer.minimapView()!.yaw).toBeUndefined();
    expect(view.corners).toEqual(
      [
        [15, 30],
        [815, 30],
        [815, 480],
        [15, 480],
      ].map(([x, y]) => renderer.groundPointAt(x!, y!)),
    );
  }
});
