// Whether the browser draws its 3D without a graphics card
// (src/game/page_start.ts): read off two answers, a context that must not
// come with a major performance caveat and a plain one, each handed back.

import { describe, expect, it } from 'vitest';
import { drawsInSoftware } from '../src/game/page_start';
import type { PictureCanvas } from '../src/game/picture_check';

// A browser's canvases: whether it gives a context with no caveat, and
// whether it gives one at all; counts what it gave and what came back.
function browser(fast: boolean, any: boolean) {
  const seen = { asked: 0, given: 0, back: 0 };
  const make = (): PictureCanvas => ({
    getContext: (_kind, attributes) => {
      seen.asked++;
      const strict = attributes?.failIfMajorPerformanceCaveat === true;
      if (strict ? !fast : !any) return null;
      seen.given++;
      return {
        getExtension: (name: string) =>
          name === 'WEBGL_lose_context' ? { loseContext: () => seen.back++ } : null,
      };
    },
  });
  return { make, seen };
}

describe('a browser asked how it draws', () => {
  it('draws with its graphics card when it gives a context with no caveat', () => {
    const b = browser(true, true);
    expect(drawsInSoftware(b.make)).toBe(false);
    // One question, and the context handed back.
    expect(b.seen).toEqual({ asked: 1, given: 1, back: 1 });
  });

  it('draws in software when it refuses that one and gives a plain one', () => {
    const b = browser(false, true);
    expect(drawsInSoftware(b.make)).toBe(true);
    expect(b.seen).toEqual({ asked: 2, given: 1, back: 1 });
  });

  it('is not called software when it gives no context at all', () => {
    const b = browser(false, false);
    expect(drawsInSoftware(b.make)).toBe(false);
    expect(b.seen.given).toBe(0);
  });

  it('is not called software when asking throws', () => {
    expect(
      drawsInSoftware(() => {
        throw new Error('no canvas');
      }),
    ).toBe(false);
  });
});
