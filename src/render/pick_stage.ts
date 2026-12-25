import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { versioned } from '../game/asset_version';
import { castSoundOf } from '../game/champion_sounds';
import { playCastSfx, playSfx, preloadSfx } from '../game/sfx';
import type { ChampionDef } from '../sim/content/champions';
import { skinOf } from '../sim/content/skins';
import type { AbilityKey } from '../sim/types';
import {
  type ChampionVisual,
  championVisualDef,
  createChampionVisual,
  forgedBarY,
} from './champions';
import { preloadChampion } from './champions/assets';
import { fitCharge, stompPoint } from './champions/heavy_melee';
import { launchExit, weaponPoint } from './champions/launch';
import { RAMPART_SCALE } from './champions/manifest';
import { disposeDeep } from './dispose';
import { paintOf } from './dye';
import { previewSpell } from './pick_spell';
import { closeRenderer } from './program_keeper';
import { watchRenderer } from './renderer_hold';
import { preloadDainEffects } from './vfx/dain_fx';
import { preloadElowenEffects } from './vfx/elowen_fx';
import { flatDisc } from './vfx/shapes';
import { preloadSylraEffects } from './vfx/sylra_fx';
import { preloadYsmerEffects } from './vfx/ysmer_fx';

// Show the weapon's profile without obscuring the face. Long silhouettes
// need more room in side view, including Vesk's rifle after a shot.
const poses: Readonly<Record<string, { yaw: number; depth?: number; width?: number }>> = {
  ashvyn: { yaw: -0.66 },
  fenn: { yaw: -0.73 },
  ostrand: { yaw: 0.4, width: 2.5, depth: 3.5 },
  ysmer: { yaw: 0.53 },
  vesk: { yaw: -0.4, width: 2, depth: 3.5 },
  nisk: { yaw: -0.49, depth: 1.65 },
  korrath: { yaw: -0.4, depth: 3.2 * RAMPART_SCALE, width: 3.3 * RAMPART_SCALE },
  torv: { yaw: -0.28, width: 5.2, depth: 3.2 },
  rhoka: { yaw: -0.48, depth: 3.05, width: 2.35 },
};

// One context per selection, independent of terrain and the match renderer.
export class PickStage {
  private readonly gl = watchRenderer(new THREE.WebGLRenderer({ alpha: true, antialias: true }));
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.05, 110);
  private readonly rim = new THREE.DirectionalLight(0xb2eaff, 3.2);
  private readonly dais = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly shadow = flatDisc(0.24, 0x040a18, 0.52, 0.014);
  private readonly observer: ResizeObserver;
  private actor?: ChampionVisual;
  private champion?: ChampionDef;
  private skin = 0;
  private effect?: ReturnType<typeof previewSpell>;
  private height = 2;
  private angle = 0;
  private frame = 0;
  private last = 0;
  private generation = 0;
  private disposed = false;
  private dirty = true;
  constructor(
    private host: HTMLElement,
    private reduced: boolean,
    private report: (ready: boolean) => void,
  ) {
    this.host.append(this.gl.domElement);
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    const key = new THREE.DirectionalLight(0xffe6c6, 2.4);
    key.position.set(3, 5, 4);
    this.rim.position.set(-3, 4, -4);
    this.scene.add(
      new THREE.HemisphereLight(0xe4f6ff, 0x7d6a80, 1.28),
      key,
      this.rim,
      this.dais,
      this.body,
    );
    this.body.add(this.shadow);
    new GLTFLoader().load(
      versioned('/models/select-dais.glb'),
      ({ scene }) => {
        if (this.disposed) {
          disposeDeep(scene);
          return;
        }
        this.dais.add(scene);
      },
      undefined,
      () => {
        /* A missing plinth never blocks a pick. */
      },
    );
    this.observer = new ResizeObserver(() => {
      this.dirty = true;
    });
    this.observer.observe(host);
    this.gl.domElement.addEventListener('webglcontextlost', this.fail);
  }

  private fail = () => {
    if (!this.disposed) {
      this.hide();
      this.report(false);
    }
  };

  hide() {
    this.generation++;
    cancelAnimationFrame(this.frame);
    this.effect?.dispose();
    this.effect = undefined;
    if (this.actor) {
      this.actor.root.removeFromParent();
      this.actor.dispose();
      disposeDeep(this.actor.root);
      this.actor = undefined;
    }
  }

  async show(c: ChampionDef, skin: number, teamColor: number) {
    this.hide();
    const generation = this.generation;
    preloadChampion(c.id, this.gl);
    preloadSfx();
    if (c.id === 'dain') void preloadDainEffects();
    if (c.id === 'sylra') void preloadSylraEffects();
    if (c.id === 'elowen') void preloadElowenEffects();
    if (c.id === 'ysmer') void preloadYsmerEffects();
    const actor = await createChampionVisual(c.id, teamColor, skin, { ring: false });
    if (generation !== this.generation) {
      if (actor) {
        actor.dispose();
        disposeDeep(actor.root);
      }
      return;
    }
    if (!actor) {
      this.report(false);
      return;
    }
    this.champion = c;
    this.skin = skin;
    this.actor = actor;
    this.body.add(actor.root);
    this.rim.color.set(skinOf(c.id, skin).accent).lerp(new THREE.Color(0xb7eaff), 0.5);
    const def = championVisualDef(c.id);
    this.height = def ? def.height + (def.yOffset ?? 0) : (forgedBarY(c.id) ?? 3) - 0.7;
    this.shadow.scale.setScalar(this.height);
    this.angle = 0;
    this.rest();
    actor.update(180, { dead: false, moving: false, windingUp: false });
    this.last = performance.now();
    this.dirty = true;
    this.frame = requestAnimationFrame(this.draw);
  }
  rotate(radians: number) {
    this.angle += radians;
  }
  private rest() {
    this.effect?.dispose();
    this.effect = undefined;
    this.body.rotation.y = (this.champion && poses[this.champion.id]?.yaw) ?? -0.28;
  }

  play(key: AbilityKey) {
    if (!this.actor || !this.champion) return;
    this.rest();
    const ability = this.champion.abilities[key];
    playCastSfx(castSoundOf(ability, `${this.champion.id}_${key}`));
    const tag = `${this.champion.id}_${key}`;
    const def = championVisualDef(this.champion.id);
    const volley = def?.launches?.[key]?.effect;
    const held = !!ability.windup && (!!def?.flight || def?.castAim?.[key] === 'pending');
    if (volley || held) this.actor.playCast(key);
    this.effect = previewSpell(
      this.champion,
      key,
      this.body,
      this.reduced,
      volley
        ? undefined
        : held
          ? () => {
              if (this.effect) fitCharge(this.actor, tag, this.effect.reach);
            }
          : () => {
              this.actor?.playCast(key);
              if (this.effect && ability.spec.kind === 'dash' && def?.flight?.key === key)
                fitCharge(this.actor, tag, this.effect.reach);
            },
      (name, x) => playSfx(name, name === 'blunt' ? 0.32 : 0.8, { pan: Math.min(0.55, x / 14) }),
      tag === 'torv_E'
        ? () => stompPoint(this.body)
        : volley || ability.spec.kind === 'skillshot'
          ? () => launchExit(this.scene, this.actor, tag)
          : undefined,
      () => weaponPoint(this.scene, this.actor),
      paintOf(this.champion.id, this.skin),
    );
    this.scene.add(this.effect.scene);
    if (this.effect.reach) this.body.rotation.y = Math.PI / 2;
  }

  private draw = (now: number) => {
    if (!this.actor || !this.champion || this.disposed) return;
    if (!this.host.isConnected) {
      this.dispose();
      return;
    }
    this.frame = requestAnimationFrame(this.draw);
    if (document.hidden || now - this.last < 30) return;
    try {
      if (this.dirty) {
        const w = this.host.clientWidth,
          h = this.host.clientHeight;
        if (!w || !h) return;
        this.gl.setSize(w, h, false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.dirty = false;
      }
      const dt = Math.min(100, now - this.last);
      this.last = now;
      if (this.effect?.finished(now)) this.rest();
      const h = this.height;
      const reach = this.effect?.reach ?? 0,
        radius = this.effect?.radius ?? 0;
      const span = Math.max(h * 0.7, reach * 0.5 + Math.max(h * 0.36, radius));
      this.dais.scale.set(span, Math.min(span, 2.2), span);
      const center = reach * 0.5;
      this.dais.position.x = center;
      const tilt = reach || radius ? 0.42 : 0.17;
      const turn = this.angle + (reach ? 0.3 : 0);
      const pose = poses[this.champion.id];
      const angle = turn - this.body.rotation.y;
      const frame = Math.max(
        span,
        Math.hypot(
          (pose?.width ?? h * 0.7) * Math.cos(angle),
          (pose?.depth ?? 0) * Math.sin(angle),
        ),
      );
      const distance =
        Math.max(h * 1.59, span * 1.4, (frame * 2.15) / this.camera.aspect) /
        (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
      // Leave room for the cage over both hands on the first frame of R.
      const y = h * (this.champion.id === 'vesk' || this.champion.id === 'sabran' ? 0.55 : 0.4);
      this.camera.position.set(
        center + Math.sin(turn) * distance,
        y + tilt * distance,
        Math.cos(turn) * distance,
      );
      this.camera.lookAt(center, y, 0);
      const advance = (windingUp: boolean) =>
        this.actor?.update(dt, {
          moving: false,
          stowAfterShot: true,
          windingUp,
          dead: false,
        });
      if (this.effect) this.effect.update(now, dt, this.camera, this.gl.domElement.height, advance);
      else advance(false);
      this.gl.render(this.scene, this.camera);
      this.report(true);
    } catch (error) {
      console.warn('Champion preview unavailable', error);
      this.fail();
    }
  };

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.hide();
    this.observer.disconnect();
    this.gl.domElement.removeEventListener('webglcontextlost', this.fail);
    disposeDeep(this.scene);
    closeRenderer(this.gl);
    this.gl.domElement.remove();
  }
}
