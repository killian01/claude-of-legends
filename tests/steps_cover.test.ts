// Every call drawn in the first steps' card's band hides the card while it
// shows, so the two are never written across each other: the announcement
// on a phone (both modes) and on a short desktop window, the battle royale's spotlight, and the 5v5's multikill
// spotlight (148 px down a desktop over the card's 150, 96 on a phone over
// its 60 to 102). A new call in that band adds its cover here.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SPOT_FADE_MS, spotCoverMs } from '../src/ui/royale_layout';
import { shortWindowCss } from '../src/ui/short_window';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = (f: string): string => readFileSync(path.join(ROOT, f), 'utf8');
const ASIDE = '.hud-steps { visibility: hidden; opacity: 0; transition: none; }';

describe("the first steps' card under a call", () => {
  it('steps aside for each call in its band', () => {
    const hud = source('src/ui/hud.ts');
    const moments = source('src/ui/royale_hud_moments.ts');
    expect(hud).toContain(`.hud.compact.announce-cover ${ASIDE}`);
    expect(hud).toContain(`.hud.spotting:not(.royale) ${ASIDE}`);
    expect(moments).toContain(`.hud.compact.br-spotting ${ASIDE}`);
    // A short desktop window draws the announcement in the card's place.
    expect(shortWindowCss(ASIDE.slice('.hud-steps '.length))).toContain(`.announce-cover ${ASIDE}`);
  });

  it("stays aside through the 5v5 call's fade", () => {
    const hud = source('src/ui/hud.ts');
    expect(hud).toContain("this.rootEl.classList.add('spotting');");
    expect(hud).toContain("this.rootEl.classList.remove('spotting');");
    expect(hud).toContain('spotCoverMs(look.holdMs)');
    // The call's fade in the stylesheet is the one the cover counts.
    expect(hud).toMatch(/\.hud-spot \{[^}]*transition: opacity 0\.22s/);
    expect(SPOT_FADE_MS).toBe(220);
    expect(spotCoverMs(1800)).toBe(1800 + SPOT_FADE_MS);
  });
});
