// A browser that will not start the match's 3D picture is told so at the
// match's door (src/game/picture_check.ts), not left on a card.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  drawsMatch,
  makePictureCheck,
  NO_PICTURE_BODY,
  NO_PICTURE_TITLE,
} from '../src/game/picture_check';

describe('whether the browser draws the match', () => {
  it('says yes to a canvas that gives a WebGL 2 context, and hands the context back', () => {
    let lost = 0;
    const asked: string[] = [];
    const canvas = {
      getContext: (kind: string) => {
        asked.push(kind);
        return {
          getExtension: (name: string) =>
            name === 'WEBGL_lose_context' ? { loseContext: () => lost++ } : null,
        };
      },
    };
    expect(drawsMatch(canvas)).toBe(true);
    expect(asked).toEqual(['webgl2']);
    expect(lost).toBe(1);
  });

  it('says no when the browser gives none, or throws', () => {
    expect(drawsMatch({ getContext: () => null })).toBe(false);
    expect(
      drawsMatch({
        getContext: () => {
          throw new Error('blocked');
        },
      }),
    ).toBe(false);
  });

  it('still says yes when the context cannot be handed back', () => {
    expect(drawsMatch({ getContext: () => ({}) })).toBe(true);
    expect(
      drawsMatch({
        getContext: () => ({
          getExtension: () => {
            throw new Error('no');
          },
        }),
      }),
    ).toBe(true);
  });
});

describe('the check a page keeps', () => {
  it('asks once after a yes, and again after a no', () => {
    let made = 0;
    let gives = false;
    const check = makePictureCheck(() => {
      made++;
      return { getContext: () => (gives ? {} : null) };
    });
    expect(check()).toBe(false);
    expect(check()).toBe(false);
    expect(made).toBe(2);
    // Hardware acceleration turned on: the next door opens, and stays open.
    gives = true;
    expect(check()).toBe(true);
    expect(check()).toBe(true);
    expect(made).toBe(3);
  });

  it('says no when the page cannot even make a canvas', () => {
    const check = makePictureCheck(() => {
      throw new Error('no document');
    });
    expect(check()).toBe(false);
  });
});

describe('wiring', () => {
  const main = readFileSync(fileURLToPath(new URL('../src/main.ts', import.meta.url)), 'utf8');

  it('says what to do, in words a player can act on', () => {
    expect(NO_PICTURE_TITLE.length).toBeGreaterThan(0);
    expect(NO_PICTURE_BODY).toMatch(/hardware acceleration/);
    expect(NO_PICTURE_BODY).toMatch(/another browser/);
  });

  it('every way into a match from the landing and the home passes the check first', () => {
    const boot = main.slice(main.indexOf('async function boot('));
    // The landing's ways in (a Guest's, the practice match) and the home's.
    expect(boot.match(/if \(!\(await pictureOrNotice\(\)\)\) continue;/g)).toHaveLength(2);
    const landing = boot.indexOf('await showLanding(');
    const guest = boot.indexOf('await openGuest()', landing);
    const home = boot.indexOf('await showHome(');
    const offline = boot.indexOf('action = await runOffline(pick);', home);
    const first = boot.indexOf('if (!(await pictureOrNotice())) continue;');
    const second = boot.indexOf('if (!(await pictureOrNotice())) continue;', first + 1);
    expect(first).toBeGreaterThan(landing);
    expect(first).toBeLessThan(guest);
    expect(second).toBeGreaterThan(home);
    expect(second).toBeLessThan(offline);
  });
});
