// A short visual demonstration on a flat stage. The catalog owns the
// artwork and the kit owns timings. There is no match, input or damage.
import * as THREE from 'three';
import { trailEnd } from '../game/spell_audio';
import type { ChampionDef } from '../sim/content/champions';
import { STRIKEPOSTS } from '../sim/content/strikeposts';
import type { AbilityKey } from '../sim/types';
import { createStrikepost } from '../sim/unit';
import { schoolColorOf } from './ability_vfx';
import { MUZZLE_BLEND_MS } from './champions/launch';
import { championVisualDef } from './champions/manifest';
import { disposeDeep } from './dispose';
import type { Paint } from './dye';
import { buildPostMesh } from './post_shapes';
import { genericDetonate, genericImpact, type SpellVisual, spellVisualOf } from './vfx/catalog';
import { lookVisual } from './vfx/looks';
import { flatRing } from './vfx/shapes';
import { VfxSystem } from './vfx/system';

// Keep both ends of a shot in frame even on a narrow selection panel.
export function pickAim(c: ChampionDef, key: AbilityKey) {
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
  key: AbilityKey,
  body: THREE.Object3D,
  reduced: boolean,
  onRelease?: () => void,
  onSound?: VfxSystem['onSound'],
  weaponExit?: () => THREE.Vector3 | null,
  chargePoint?: () => THREE.Vector3 | null,
  // The earned skin's recolour (src/render/dye.ts), for the skin on show.
  paint: Paint | null = null,
) {
  const { reach, radius } = pickAim(c, key);
  const ability = c.abilities[key];
  const spec = ability.spec;
  const tag = `${c.id}_${key}`;
  const vis = spellVisualOf(tag) ?? (ability.look ? lookVisual(ability.look) : null);
  const colors = vis?.projectilePalette ?? schoolColorOf(ability.spec, ability.look);
  const wind = (ability.windup ?? 0) * 1000;
  const scene = new THREE.Scene();
  const fx = new VfxSystem(scene, undefined, 0);
  fx.setReducedEffects(reduced);
  if (paint) fx.paintAs(paint);
  if (onSound) fx.onSound = onSound;
  const target = new THREE.Group();
  // The charge lands at the centre of its burst. Put the dummy just
  // beyond that centre so the body and its landing effect travel together.
  const charge = spec.kind === 'dash' && championVisualDef(c.id)?.flight?.key === key;
  const postX = charge ? reach + 0.84 : reach;
  const dummy = createStrikepost(1, STRIKEPOSTS.bare, { x: postX, z: 0 });
  const { post } = buildPostMesh(dummy, target);
  target.position.x = postX;
  target.rotation.y = Math.PI / 2;
  target.scale.setScalar(0.7);
  target.visible = reach > 0 && spec.kind !== 'zone' && spec.kind !== 'trap';
  scene.add(target);
  if (spec.kind === 'dash' && spec.toAlly) target.add(flatRing(0.85, 1.05, 0x68ffd9, 1, 0.05));
  const hit = () => {
    if (target.visible && (spec.kind !== 'dash' || spec.onLand?.some((e) => e.kind === 'damage')))
      post.sync(dummy, 1, performance.now(), fx);
    const tail = trailEnd(tag);
    if (tail) fx.onSound(tail, reach, 0);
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
    if (wind && vis?.releaseSfx) fx.onSound(vis.releaseSfx, 0, 0);
    const exit = weaponExit?.();
    vis?.release?.(fx, 0, 0, reach, 0, colors, exit);
    vis?.castFx?.(fx, 0, 0, 1, 0, colors, 0, 0, {
      holder: body,
      muzzle: chargePoint,
      at: () => ({ x: body.position.x, z: 0 }),
    });
    vis?.trade?.(fx, 0, 0, reach, 0);
    if (spec.kind === 'zone') zone(vis, radius, spec.duration, spec.detonateDelay);
    else if (spec.kind === 'trap') {
      zone(spellVisualOf(`${tag}_trap`), spec.radius, spec.armDelay);
      fx.schedule(spec.armDelay * 1000, () => {
        if (tag === 'nisk_R') fx.onSound('sourpod_burst', reach, 0);
        zone(vis, radius, spec.burst.duration);
      });
    } else if (spec.kind === 'skillshot') {
      const bolt =
        vis?.projectile?.(spec.radius, colors) ??
        new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.2),
          new THREE.MeshBasicMaterial({ color: colors.glow }),
        );
      const duration = Math.max(270, (1000 * reach) / spec.speed);
      fx.timed.attach(bolt, duration, (age) => {
        const x = (reach * age) / duration;
        bolt.position.set(x, vis?.groundProjectile ? 0 : 1, 0);
        if (exit) bolt.position.lerp(exit, 1 - Math.min(1, Math.max(0, age) / MUZZLE_BLEND_MS));
        vis?.projectileTick?.(
          fx,
          bolt.position.x,
          bolt.position.z,
          dt,
          colors,
          performance.now(),
          bolt,
        );
      });
      fx.schedule(duration, hit);
    } else if (spec.kind === 'dash') {
      const duration = spec.speed ? (reach / spec.speed) * 1000 : 0;
      fx.schedule(duration, hit);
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
      now - start > wind + (spec.kind === 'zone' || spec.kind === 'trap' ? 4600 : 2600),
    update(
      now: number,
      delta: number,
      camera: THREE.PerspectiveCamera,
      px: number,
      pose?: (winding: boolean) => void,
    ) {
      dt = delta;
      const age = now - start;
      // Start the gesture before advancing the mixer. Read its exit after.
      if (age >= wind && !fired) onRelease?.();
      pose?.(age < wind);
      if (age < wind)
        vis?.windupTick?.(
          fx,
          0,
          0,
          age / wind,
          colors,
          dt,
          vis.chargeAtMuzzle ? chargePoint?.() : undefined,
        );
      else if (!fired) {
        fired = true;
        release();
      }
      if (fired && spec.kind === 'dash') {
        const t = spec.speed ? Math.min(1, ((age - wind) * spec.speed) / (1000 * reach)) : 1;
        body.position.x = t * (postX - 0.84);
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
