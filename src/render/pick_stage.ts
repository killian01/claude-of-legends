import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { versioned } from '../game/asset_version';
import type { ChampionDef } from '../sim/content/champions';
import { skinOf } from '../sim/content/skins';
import {
  type ChampionVisual,
  championVisualDef,
  createChampionVisual,
  forgedBarY,
} from './champions';
import { preloadChampion } from './champions/assets';
import { disposeDeep } from './dispose';
import { type PickMove, previewSpell } from './pick_spell';
import { preloadDainEffects } from './vfx/dain_fx';
import { preloadElowenEffects } from './vfx/elowen_fx';
import { flatDisc } from './vfx/shapes';
import { preloadSylraEffects } from './vfx/sylra_fx';

// Show the weapon's profile without obscuring the face. Long silhouettes
// need more room in side view, including Vesk's rifle after a shot.
const poses: Readonly<Record<string, { yaw: number; depth?: number; width?: number }>> = {
  ashvyn: { yaw: -0.66 },
  fenn: { yaw: -0.73 },
  ostrand: { yaw: -0.61 },
  ysmer: { yaw: 0.53 },
  vesk: { yaw: -0.4, width: 2, depth: 2.95 },
  nisk: { yaw: -0.49, depth: 1.65 },
  korrath: { yaw: -0.4, depth: 3.2 },
  rhoka: { yaw: -0.38, depth: 2.15 },
};

// One context per selection, independent of terrain and the match renderer.
export class PickStage {
  private readonly gl = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.05, 110);
  private readonly rim = new THREE.DirectionalLight(0xb2eaff, 3.2);
  private readonly dais = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly shadow = flatDisc(0.24, 0x040a18, 0.52, 0.014);
  private readonly observer: ResizeObserver;
  private actor?: ChampionVisual;
  private champion?: ChampionDef;
  private effect?: ReturnType<typeof previewSpell>;
  private height = 2;
  private angle = 0;
  private running = false;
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
    if (c.id === 'dain') void preloadDainEffects();
    if (c.id === 'sylra') void preloadSylraEffects();
    if (c.id === 'elowen') void preloadElowenEffects();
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
    this.actor = actor;
    this.body.add(actor.root);
    this.rim.color.set(skinOf(c.id, skin).accent).lerp(new THREE.Color(0xb7eaff), 0.5);
    const def = championVisualDef(c.id);
    this.height = def ? def.height + (def.yOffset ?? 0) : (forgedBarY(c.id) ?? 3) - 0.7;
    this.shadow.scale.setScalar(this.height);
    this.angle = 0;
    this.play('Idle');
    actor.update(180, { dead: false, moving: false, windingUp: false });
    this.last = performance.now();
    this.dirty = true;
    this.frame = requestAnimationFrame(this.draw);
  }
  rotate(radians: number) {
    this.angle += radians;
  }
  play(move: PickMove) {
    if (!this.actor || !this.champion) return;
    this.effect?.dispose();
    this.effect = undefined;
    this.running = move === 'Run';
    if (move !== 'Idle' && move !== 'Run') {
      this.effect = previewSpell(this.champion, move, this.body, this.reduced, () => {
        if (move === 'Attack') this.actor?.playAttack();
        else this.actor?.playCast(move);
      });
      this.scene.add(this.effect.scene);
    }
    const facing = poses[this.champion.id]?.yaw ?? -0.28;
    this.body.rotation.y = this.effect?.reach ? Math.PI / 2 : facing;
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
      if (this.effect?.finished(now)) this.play('Idle');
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
      const y = h * (this.champion.id === 'vesk' ? 0.55 : 0.4);
      this.camera.position.set(
        center + Math.sin(turn) * distance,
        y + tilt * distance,
        Math.cos(turn) * distance,
      );
      this.camera.lookAt(center, y, 0);
      const windingUp =
        this.effect?.update(now, dt, this.camera, this.gl.domElement.height) ?? false;
      this.actor.update(dt, {
        moving: this.running,
        stowAfterShot: this.champion.id === 'ashvyn',
        speed: this.champion.base.moveSpeed,
        windingUp,
        dead: false,
      });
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
    this.gl.dispose();
    this.gl.forceContextLoss();
    this.gl.domElement.remove();
  }
}
