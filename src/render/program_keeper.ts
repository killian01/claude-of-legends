// Shader programs kept for the renderer's life. Three counts a program's
// users and deletes it the moment the last material drawing with it is
// disposed (WebGLPrograms.releaseProgram), so an effect that clones its
// materials for each cast and disposes them after (vfx/timed.ts, a cache's
// burst, a damage number) links the very same program again on its next
// cast. Measured on the planet on a phone profile: nine creations in ten
// were such relinks, each a stall of up to seconds in the middle of a
// fight. The keeper holds one more use of every program the renderer has
// linked, so a program, once linked, stays until the renderer goes: each
// material setup compiles once per match.
//
// A hand-written shader's program is left alone: its key carries the ids
// of its source stages, which three hands out anew once a stage's last
// material goes, so a kept one would never be asked for again. Those are
// held by shader_hold.ts instead, a stand-in material keeping the stages
// and the program both.

import { releaseRenderer } from './renderer_hold';

// What the keeper reads of a three WebGLProgram.
export interface KeepableProgram {
  usedTimes: number;
  readonly type?: string;
}

// More distinct programs than any match draws: a bound, should a material
// ever carry a key of its own per instance.
const MAX_KEPT = 512;

export class ProgramKeeper {
  private readonly kept = new WeakSet<KeepableProgram>();
  private count = 0;

  constructor(private readonly max = MAX_KEPT) {}

  // Holds every program in the list not held yet; the renderer's list
  // (gl.info.programs), after a draw or a compile. Cheap to run every
  // frame. Returns how many it took hold of.
  //
  // The bound counts the held programs the list still has: a restored
  // context comes back with a new list of new programs (three builds its
  // program cache anew), and the old ones, gone with the old context, no
  // longer count against it.
  keep(programs: readonly KeepableProgram[]): number {
    let held = 0;
    for (const program of programs) if (this.kept.has(program)) held++;
    let took = 0;
    for (const program of programs) {
      if (held >= this.max) break;
      if (this.kept.has(program)) continue;
      if (program.type === 'ShaderMaterial' || program.type === 'RawShaderMaterial') continue;
      program.usedTimes++;
      this.kept.add(program);
      held++;
      took++;
    }
    this.count = held;
    return took;
  }

  // How many programs of the last list are held.
  get size(): number {
    return this.count;
  }
}

// What closing a renderer for good needs of three's WebGLRenderer.
export interface ClosingRenderer {
  dispose(): void;
  forceContextLoss(): void;
}

// A renderer let go for good, at a match's end. Three's dispose deletes no
// program (its program cache forgets only the custom shaders' sources),
// and the keeper's hold means no material's disposal deletes one either:
// the context is lost on purpose after it, taking every program, buffer
// and picture with it rather than leaving them to the collector. The
// canvas is the renderer's own and out of the page by then; the next
// match builds a renderer, a canvas and a context of its own. What it left
// on the resources shared between matches goes too (renderer_hold.ts), or
// they would keep the closed renderer, and all of its match, in memory.
export function closeRenderer(gl: ClosingRenderer): void {
  gl.dispose();
  gl.forceContextLoss();
  releaseRenderer(gl);
}
