// What a renderer puts on the resources that outlive it. Three puts a
// 'dispose' listener on every texture, geometry, material and instanced
// mesh it hands to the GPU, and each of those listeners holds the renderer
// that put it there, its canvas and its context with it. Three never takes
// them back when the renderer itself is disposed. A champion's template, a
// pooled shape, a shared glow, three's own lighting table all outlive the
// match, so every match ever played in the tab stayed in memory, some
// hundreds of megabytes each, until the page stopped answering.
//
// Every renderer that is closed while the page lives on is watched from its
// start: the listeners put on during its own draws, compiles and uploads
// are its own, and closing it (closeRenderer) takes them off. The resources
// themselves are not disposed: another renderer may be drawing them, and
// the next match does.

import { EventDispatcher } from 'three';

// biome-ignore lint/suspicious/noExplicitAny: three types a listener per event map
type Listener = (event: any) => void;

interface Hold {
  readonly on: WeakRef<EventDispatcher>;
  readonly listener: Listener;
}

const holds = (h: Hold): boolean =>
  (h.on.deref() as EventDispatcher<{ dispose: object }> | undefined)?.hasEventListener(
    'dispose',
    h.listener,
  ) === true;

const FIRST_SWEEP = 1024;

// The listeners one renderer has put on. Weakly held, and swept of those
// already gone as it grows: a match disposes of thousands of effects.
class Holds {
  private list: Hold[] = [];
  private sweepAt = FIRST_SWEEP;

  add(on: EventDispatcher, listener: Listener): void {
    this.list.push({ on: new WeakRef(on), listener });
    if (this.list.length < this.sweepAt) return;
    this.list = this.list.filter(holds);
    this.sweepAt = Math.max(FIRST_SWEEP, this.list.length * 2);
  }

  get size(): number {
    return this.list.length;
  }

  release(): void {
    for (const { on, listener } of this.list) {
      (on.deref() as EventDispatcher<{ dispose: object }> | undefined)?.removeEventListener(
        'dispose',
        listener,
      );
    }
    this.list = [];
  }
}

const watched = new WeakMap<object, Holds>();
// The renderer at work now, if one is watched: three puts its listeners on
// within these calls, never later.
let working: Holds | null = null;
let listening = false;

function listen(): void {
  if (listening) return;
  listening = true;
  const proto = EventDispatcher.prototype as unknown as {
    addEventListener(type: string, listener: Listener): void;
  };
  const add = proto.addEventListener;
  proto.addEventListener = function (this: EventDispatcher, type: string, listener: Listener) {
    add.call(this, type, listener);
    if (working && type === 'dispose') working.add(this, listener);
  };
}

// The renderer's methods that hand something to the GPU.
const WORK = ['render', 'compile', 'initTexture', 'initRenderTarget', 'setRenderTarget'] as const;

// Watches a renderer from its creation; returns it.
export function watchRenderer<T extends object>(gl: T): T {
  if (watched.has(gl)) return gl;
  listen();
  const own = new Holds();
  watched.set(gl, own);
  const methods = gl as Record<string, unknown>;
  for (const name of WORK) {
    const work = methods[name];
    if (typeof work !== 'function') continue;
    methods[name] = function (this: unknown, ...args: unknown[]) {
      const outer = working;
      working = own;
      try {
        return work.apply(this, args);
      } finally {
        working = outer;
      }
    };
  }
  return gl;
}

// Takes a closed renderer's listeners off everything they are still on.
export function releaseRenderer(gl: object): void {
  watched.get(gl)?.release();
}

// How many listeners a watched renderer is remembered to have put on.
export function heldBy(gl: object): number {
  return watched.get(gl)?.size ?? 0;
}
