// A short visual demonstration on a flat stage. The catalog owns the
// artwork and the kit owns timings. There is no match, input or damage.
import * as THREE from 'three';
import type { ChampionDef } from '../sim/content/champions';
import { STRIKEPOSTS } from '../sim/content/strikeposts';
import type { AbilityKey } from '../sim/types';
import { createStrikepost } from '../sim/unit';
import { schoolColorOf } from './ability_vfx';
import { disposeDeep } from './dispose';
import { buildPostMesh } from './post_shapes';
import { genericDetonate, genericImpact, type SpellVisual, spellVisualOf } from './vfx/catalog';
import { meleeCut } from './vfx/duel';
import { lookVisual } from './vfx/looks';
import { flatRing } from './vfx/shapes';
import { VfxSystem } from './vfx/system';

export type PickMove = 'Idle' | 'Run' | 'Attack' | AbilityKey;

// Keep both ends of a shot in frame even on a narrow selection panel.
export function pickAim(c: ChampionDef, key: AbilityKey | 'Attack') {
  if (key === 'Attack') return { reach: Math.min(5, c.base.attackRange + 1), radius: 0 };
  const { spec, castRange } = c.abilities[key];
  switch (spec.kind) {
    case 'zone':
      return { reach: Math.min(4, castRange), radius: spec.radius };
    case 'trap':
      return { reach: 3, radius: spec.burst.radius };
    case 'oathfield':
    case 'burst':
      return { reach: 0, radius: spec.radius };
    case 'self_or_ally':
      return { reach: 0, radius: 0 };
    case 'dash':
      return { reach: Math.min(5, spec.range), radius: spec.landRadius ?? 0 };
    case 'cone':
    case 'skillshot':
      return { reach: Math.min(7, spec.range), radius: 0 };
    default:
      return { reach: Math.min(4, castRange), radius: 0 };
  }
}

export function previewSpell(
  c: ChampionDef,
  key: AbilityKey | 'Attack',
  body: THREE.Object3D,
  reduced: boolean,
  onRelease?: () => void,
) {
  const { reach, radius } = pickAim(c, key);
  const ability = key === 'Attack' ? null : c.abilities[key];
  const spec = ability?.spec;
  const tag = `${c.id}_${key === 'Attack' ? 'A' : key}`;
  const vis = spellVisualOf(tag) ?? (ability?.look ? lookVisual(ability.look) : null);
  const colors =
    vis?.projectilePalette ??
    (ability ? schoolColorOf(ability.spec, ability.look) : { main: 0xffba70, glow: 0xffefcd });
  const wind = (ability?.windup ?? 0) * 1000;
  const scene = new THREE.Scene();
  const fx = new VfxSystem(scene, undefined, 0);
  fx.setReducedEffects(reduced);
  const target = new THREE.Group();
  const dummy = createStrikepost(1, STRIKEPOSTS.bare, { x: reach, z: 0 });
  const { post } = buildPostMesh(dummy, target);
  target.position.x = reach;
  target.rotation.y = Math.PI / 2;
  target.scale.setScalar(0.7);
  target.visible = reach > 0 && spec?.kind !== 'zone' && spec?.kind !== 'trap';
  scene.add(target);
  if (spec?.kind === 'dash' && spec.toAlly) target.add(flatRing(0.85, 1.05, 0x68ffd9, 1, 0.05));
  const hit = () => {
    if (target.visible) post.sync(dummy, 1, performance.now(), fx);
    if (vis?.impact) vis.impact(fx, reach, 0, colors);
    else genericImpact(fx, reach, 0, colors, 1, 0);
  };
  const zone = (v: SpellVisual | null, r: number, seconds: number, detonate?: number) => {
    const shape = v?.zone?.(r, colors, false) ?? flatRing(r * 0.94, r, colors.main, 0.9, 0.03);
    shape.position.x = reach;
    fx.timed.attach(shape, Math.min(seconds, 3.5) * 1000, (age) => {
      v?.zoneTick?.(fx, shape, reach, 0, r, age, colors, dt);
    });
    if (detonate !== undefined)
      fx.schedule(1000 * detonate, () => (v?.detonate ?? genericDetonate)(fx, reach, 0, r, colors));
  };
  let dt = 0;
  function release() {
    onRelease?.();
    vis?.release?.(fx, 0, 0, reach, 0, colors);
    vis?.castFx?.(fx, 0, 0, 1, 0, colors, 0, 0, {
      holder: body,
      at: () => ({ x: body.position.x, z: 0 }),
    });
    if (spec?.kind === 'zone') zone(vis, radius, spec.duration, spec.detonateDelay);
    else if (spec?.kind === 'trap') {
      zone(spellVisualOf(`${tag}_trap`), spec.radius, spec.armDelay);
      fx.schedule(spec.armDelay * 1000, () => zone(vis, radius, spec.burst.duration));
    } else if (spec?.kind === 'skillshot' || (!spec && c.base.attackRange > 3)) {
      const bolt =
        vis?.projectile?.(spec?.radius ?? 0.25, colors) ??
        new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.2),
          new THREE.MeshBasicMaterial({ color: colors.glow }),
        );
      const duration = Math.max(270, (1000 * reach) / (spec?.speed ?? 15));
      fx.timed.attach(bolt, duration, (age) => {
        const x = (reach * age) / duration;
        bolt.position.set(x, 1, 0);
        vis?.projectileTick?.(fx, x, 0, dt, colors, performance.now(), bolt);
      });
      fx.schedule(duration, hit);
    } else if (spec?.kind === 'dash') {
      const duration = spec.speed ? (reach / spec.speed) * 1000 : 0;
      fx.schedule(duration, hit);
    } else if (!spec) {
      meleeCut(fx, body, c.id, 210, reach, () => true);
      fx.schedule(210, hit);
    } else if (spec.kind === 'oathfield') zone(vis, radius, 2);
    else if (vis?.shield) {
      const shell = vis.shield();
      fx.timed.attachTo(body, shell, 1800, (age) => vis.shieldTick?.(shell, age, 1800 - age));
      fx.schedule(1800, () => vis.shieldEnd?.(fx, 0, 0));
    } else if (!vis?.castFx && !vis?.release) {
      if (reach > 0) hit();
      else fx.rings.spawn(0, 0, radius || 1.7, colors.main, 540);
    }
  }
  const start = performance.now();
  let fired = false;
  return {
    scene,
    reach,
    radius,
    finished: (now: number) =>
      now - start > wind + (spec?.kind === 'zone' || spec?.kind === 'trap' ? 4600 : 2600),
    update(now: number, delta: number, camera: THREE.PerspectiveCamera, px: number) {
      dt = delta;
      const age = now - start;
      if (age < wind) vis?.windupTick?.(fx, 0, 0, age / wind, colors, dt);
      else if (!fired) {
        fired = true;
        release();
      }
      if (fired && spec?.kind === 'dash') {
        const t = spec.speed ? Math.min(1, ((age - wind) * spec.speed) / (1000 * reach)) : 1;
        body.position.x = t * (reach - 0.84);
        if (t < 1) fx.glowFlash(body.position.x, 0.75, 0, 1, colors.main, 0.15);
      }
      post.tick(now);
      fx.particles.setViewport(px, THREE.MathUtils.degToRad(camera.fov));
      fx.update(now, dt, camera.getWorldDirection(new THREE.Vector3()));
      return age < wind;
    },
    dispose() {
      fx.timed.dispose();
      scene.removeFromParent();
      disposeDeep(scene);
      body.position.x = 0;
    },
  };
}
