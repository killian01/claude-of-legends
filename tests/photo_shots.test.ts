// The list scripts/photo_shoot.mjs works from (scripts/photo_shots.mjs):
// every shot can be named, taken and told about, and stands champions the
// game has.

import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain script, without types.
import { SHOTS } from '../scripts/photo_shots.mjs';
import type { View } from '../src/dev/photo_lens';
import type { Scene } from '../src/dev/photo_sets';
import { CHAMPIONS, UNRELEASED_CHAMPIONS } from '../src/sim/content/champions';

interface Shot {
  id: string;
  family: string;
  about: string;
  scene: Scene;
  keep?: number;
  takes: { t: number; view: View }[];
  clip?: { from: number; seconds: number; path: { t: number; view: View }[] };
}
const shots = SHOTS as Shot[];

describe('the shots of the game', () => {
  it('have each a name of their own', () => {
    expect(new Set(shots.map((s) => s.id)).size).toBe(shots.length);
    for (const s of shots) expect(s.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('say what they show and what they are of', () => {
    for (const s of shots) {
      expect(['map', 'body', 'mode', 'creature', 'spell', 'change']).toContain(s.family);
      expect(s.about.length, s.id).toBeGreaterThan(20);
      expect(s.about.length, s.id).toBeLessThanOrEqual(400);
    }
  });

  it('keep a take they have, of champions the game has', () => {
    for (const s of shots) {
      expect(s.takes.length + (s.clip ? 1 : 0), s.id).toBeGreaterThan(0);
      if (s.takes.length > 0) expect(s.takes[s.keep ?? 0], s.id).toBeDefined();
      // One still being built may be pictured: the stage casts it all the same.
      for (const a of s.scene.cast)
        expect(CHAMPIONS[a.who] ?? UNRELEASED_CHAMPIONS[a.who], `${s.id}: ${a.who}`).toBeDefined();
    }
  });
});
