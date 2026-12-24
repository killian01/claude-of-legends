import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { closeRenderer } from '../src/render/program_keeper';
import { heldBy, watchRenderer } from '../src/render/renderer_hold';

const D = 'dispose';
type Heard = THREE.EventDispatcher<{ dispose: object }>;
const listeners = (o: object): number =>
  (o as { _listeners?: Record<string, unknown[]> })._listeners?.[D]?.length ?? 0;

// Three's own way with a resource (WebGLTextures.initTexture,
// WebGLGeometries.get): one 'dispose' listener a renderer, put on by its
// first draw with the resource and taken off by the resource's disposal.
class FakeRenderer {
  lost = false;
  freed = 0;
  private readonly onDispose = (e: { target: unknown }): void => {
    (e.target as Heard).removeEventListener(D, this.onDispose);
    this.freed++;
  };
  render(...on: object[]): void {
    for (const o of on) {
      const r = o as Heard;
      if (!r.hasEventListener(D, this.onDispose)) r.addEventListener(D, this.onDispose);
    }
  }
  initTexture(t: object): void {
    this.render(t);
  }
  dispose(): void {}
  forceContextLoss(): void {
    this.lost = true;
  }
}

// Enough of a WebGL 2 context for three's own renderer to draw through:
// every constant is a number of its own, every call answers something.
function stubContext(canvas: object): WebGL2RenderingContext {
  const numbers = new Map<string, number>();
  const answers: Record<string, (...a: never[]) => unknown> = {
    getContextAttributes: () => ({ alpha: true }),
    getExtension: () => ({ loseContext: () => {} }),
    getSupportedExtensions: () => [],
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getProgramParameter: () => 0,
    getProgramInfoLog: () => '',
    getShaderInfoLog: () => '',
    isContextLost: () => false,
  };
  const gl = new Proxy({} as Record<string, unknown>, {
    get(_, name: string) {
      if (name === 'canvas') return canvas;
      if (/^[A-Z0-9_]+$/.test(name)) {
        if (!numbers.has(name)) numbers.set(name, numbers.size + 1);
        return numbers.get(name);
      }
      return (...a: never[]) => {
        if (answers[name]) return answers[name](...a);
        if (name === 'getParameter') {
          const asked = a[0] as unknown as number;
          if (asked === numbers.get('VERSION')) return 'WebGL 2.0';
          if (asked === numbers.get('SCISSOR_BOX') || asked === numbers.get('VIEWPORT'))
            return [0, 0, 8, 8];
          return 16;
        }
        return name.startsWith('create') ? {} : undefined;
      };
    },
  });
  return gl as unknown as WebGL2RenderingContext;
}

describe("three's own renderer, closed", () => {
  const drawOnce = (watch: boolean, shared: THREE.Mesh[], pictures: THREE.Texture[]) => {
    const canvas = {
      width: 8,
      height: 8,
      style: {},
      addEventListener() {},
      removeEventListener() {},
    };
    const gl = new THREE.WebGLRenderer({
      canvas: canvas as unknown as HTMLCanvasElement,
      context: stubContext(canvas),
    });
    gl.debug.checkShaderErrors = false;
    if (watch) watchRenderer(gl);
    const scene = new THREE.Scene();
    scene.add(...shared);
    for (const t of pictures) gl.initTexture(t);
    gl.render(scene, new THREE.PerspectiveCamera());
    closeRenderer(gl);
  };

  it('stays on what is shared unless it is watched', () => {
    const at = (watch: boolean): number[] => {
      const map = new THREE.DataTexture(new Uint8Array(4), 1, 1);
      map.needsUpdate = true;
      const body = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map }));
      const many = new THREE.InstancedMesh(body.geometry, body.material, 2);
      for (const m of [body, many]) m.frustumCulled = false;
      for (let match = 0; match < 3; match++) drawOnce(watch, [body, many], [map]);
      return [map, body.geometry, body.material, many].map(listeners);
    };
    expect(at(false)).toEqual([3, 3, 3, 3]);
    expect(at(true)).toEqual([0, 0, 0, 0]);
  });
});

describe('what stays of a closed renderer', () => {
  it('keeps nothing of itself on what outlives the match', () => {
    const template = new THREE.BufferGeometry();
    const glow = new THREE.Texture();
    const paint = new THREE.MeshBasicMaterial();
    for (let match = 0; match < 5; match++) {
      const gl = watchRenderer(new FakeRenderer());
      gl.initTexture(glow);
      gl.render(template, paint, glow);
      expect([template, glow, paint].map(listeners)).toEqual([1, 1, 1]);
      closeRenderer(gl);
      expect(gl.lost).toBe(true);
      expect([template, glow, paint].map(listeners)).toEqual([0, 0, 0]);
    }
  });

  it("keeps another renderer's hold and a listener of the game's own", () => {
    const shared = new THREE.Texture();
    let told = 0;
    shared.addEventListener(D, () => told++);
    const stays = watchRenderer(new FakeRenderer());
    const goes = watchRenderer(new FakeRenderer());
    stays.render(shared);
    goes.render(shared);
    // Put on outside any draw: not the renderer's to take.
    closeRenderer(goes);
    expect(listeners(shared)).toBe(2);
    shared.dispose();
    expect([told, stays.freed, goes.freed]).toEqual([1, 1, 0]);
  });

  it('tells a draw inside another apart, and one that throws', () => {
    const outerOnly = new THREE.Texture();
    const innerOnly = new THREE.Texture();
    const inner = watchRenderer(new FakeRenderer());
    class Outer extends FakeRenderer {
      override render(...on: object[]): void {
        inner.render(innerOnly);
        super.render(...on);
        if (on.length === 0) throw new Error('lost');
      }
    }
    const outer = watchRenderer(new Outer());
    outer.render(outerOnly);
    expect(() => outer.render()).toThrow('lost');
    // After the throw nobody is at work.
    new THREE.Texture().addEventListener(D, () => {});
    expect([heldBy(outer), heldBy(inner)]).toEqual([1, 1]);
    closeRenderer(outer);
    expect([listeners(outerOnly), listeners(innerOnly)]).toEqual([0, 1]);
  });

  it('forgets the effects a long match has disposed of', () => {
    const gl = watchRenderer(new FakeRenderer());
    const kept = new THREE.Texture();
    gl.render(kept);
    for (let i = 0; i < 20_000; i++) {
      const effect = new THREE.Texture();
      gl.render(effect);
      effect.dispose();
    }
    expect(heldBy(gl)).toBeLessThanOrEqual(1024);
    closeRenderer(gl);
    expect(listeners(kept)).toBe(0);
  });

  it("rests on three's renderer putting its listeners on this way", () => {
    // Its methods are the instance's own, called through it, and every
    // listener on a shared resource is a 'dispose' one.
    const src = readFileSync('node_modules/three/src/renderers/WebGLRenderer.js', 'utf8');
    for (const m of ['render', 'compile', 'initTexture', 'initRenderTarget', 'setRenderTarget']) {
      expect(src).toContain(`this.${m} = function`);
    }
    for (const f of readdirSync('node_modules/three/src/renderers/webgl')) {
      const part = readFileSync(`node_modules/three/src/renderers/webgl/${f}`, 'utf8');
      for (const [, type] of part.matchAll(/\.addEventListener\( '(\w+)'/g)) expect(type).toBe(D);
    }
  });

  it('is asked of every renderer the page closes', () => {
    // Made again and again in one page: the match, the pick's stage, the
    // workshop and its preview.
    for (const file of [
      'src/render/renderer.ts',
      'src/render/pick_stage.ts',
      'src/ui/workshop.ts',
      'src/ui/anim_preview.ts',
    ]) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).toMatch(/watchRenderer\(\s*new THREE\.WebGLRenderer\(/);
      expect(source, file).toMatch(/closeRenderer\((this\.gl|renderer)\)/);
    }
    // The Forge lets its preview go when it closes, and makes none after.
    const forge = readFileSync('src/ui/forge_editor.ts', 'utf8');
    const close = forge.slice(forge.indexOf('const close = (): void => {'));
    expect(close.slice(0, close.indexOf('};'))).toContain('animPreview?.dispose();');
    expect(forge.match(/createAnimPreview\(\)/g)).toHaveLength(1);
    // The dev handle goes with the match it points at.
    expect(readFileSync('src/game/boot.ts', 'utf8')).toContain('probe.__match = undefined');
  });
});
