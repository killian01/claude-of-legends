// What a phone's match keeps clear: the guide's band ends before the allies'
// portraits, the Chat pill stands off the minimap, and a button names no key
// where there is no keyboard.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { keyed } from '../src/ui/keyed';
import { foeNear, QUIET_CLEAR_M } from '../src/ui/quiet_moment';
import {
  COMPACT_ALLIES_FACE_PX,
  COMPACT_ALLIES_IN_PX,
  COMPACT_STEPS_BY_ALLIES_PX,
  COMPACT_STEPS_LEFT_PX,
} from '../src/ui/royale_layout';

const read = (file: string) => readFileSync(new URL(`../src/ui/${file}`, import.meta.url), 'utf8');

describe("a phone's match", () => {
  it('ends the guide before the portraits, with room for its longest line in two rows', () => {
    expect(COMPACT_STEPS_BY_ALLIES_PX).toBeGreaterThan(
      COMPACT_ALLIES_IN_PX + COMPACT_ALLIES_FACE_PX,
    );
    expect(812 - COMPACT_STEPS_LEFT_PX - COMPACT_STEPS_BY_ALLIES_PX).toBeGreaterThan(480);
    expect(read('hud.ts')).toContain('.hud.compact.thumbs:has(> .hud-allies > div) { --band-right');
  });

  it('keeps the Chat pill under the minimap, which ends at 175 px', () => {
    const rule = /\.hud\.compact\.thumbs\.lanes \.co-quick \{\s*top: (\d+)px/.exec(
      read('community.css'),
    );
    expect(Number(rule?.[1])).toBeGreaterThan(175);
    // The battle royale's stands off the map's side of the screen.
    expect(read('community.css')).toMatch(
      /\.hud\.compact\.thumbs\.royale \.co-quick \{[^}]*right: auto;\s*left: 12px;/,
    );
  });

  it('holds a line that can wait while an enemy champion is near, not a far or a fallen one', () => {
    const body = (team: number, x: number, more = {}) => ({
      kind: 'champion',
      team,
      dead: false,
      pos: { x, z: 0 },
      ...more,
    });
    const self = body(0, 0);
    expect(foeNear(self, [self, body(0, 3)])).toBe(false);
    expect(foeNear(self, [self, body(1, 8)])).toBe(true);
    expect(foeNear(self, [self, body(1, QUIET_CLEAR_M + 1)])).toBe(false);
    expect(foeNear(self, [self, body(1, 8, { dead: true })])).toBe(false);
    expect(foeNear(self, [self, body(1, 8, { kind: 'minion' })])).toBe(false);
    expect(read('hud.ts')).toContain('!this.quiet() ||');
  });

  it('names a key on a keyboard alone', () => {
    expect(keyed('Close', 'P', false)).toBe('Close (P)');
    expect(keyed('Close', 'P', true)).toBe('Close');
    // Every such button of the HUD goes through it.
    expect(read('hud.ts')).not.toMatch(/'Close \(/);
    expect(read('pause_menu.ts')).not.toMatch(/'Resume \(/);
  });
});
