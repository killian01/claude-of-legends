// How long a match took to show, by the page's clock (src/game/door_clock.ts).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DoorClock } from '../src/game/door_clock';

describe('the wait for a match', () => {
  it('runs from the moment the player is sent to wait to the first picture, told once', () => {
    const door = new DoorClock();
    expect(door.drawn(50)).toBeNull();
    door.open(1000);
    expect(door.drawn(9460.4)).toBe(8460);
    // The next picture is not a first one.
    expect(door.drawn(9500)).toBeNull();
  });

  it('leaves out the time the tab spent in the background', () => {
    const door = new DoorClock();
    door.open(0);
    door.seen(2000, true);
    // Told twice by the browser: still one stretch away.
    door.seen(2500, true);
    door.seen(12_000, false);
    expect(door.drawn(13_000)).toBe(3000);
  });

  it('counts a wait that starts, or ends, in the background', () => {
    const away = new DoorClock();
    away.open(0, true);
    away.seen(5000, false);
    expect(away.drawn(6000)).toBe(1000);
    const never = new DoorClock();
    never.open(0);
    never.seen(1000, true);
    // The picture came while the tab was away: what was waited in view.
    expect(never.drawn(4000)).toBe(1000);
  });

  it('forgets a wait that was called off, and starts each one afresh', () => {
    const door = new DoorClock();
    door.open(0);
    door.seen(100, true);
    door.close();
    expect(door.drawn(900)).toBeNull();
    door.seen(1000, false);
    door.open(2000);
    expect(door.drawn(2600)).toBe(600);
  });
});

describe('wiring', () => {
  const main = readFileSync(fileURLToPath(new URL('../src/main.ts', import.meta.url)), 'utf8');

  it('opens the door where each online match sends its player to wait', () => {
    expect(
      main.match(
        /matchDoor\.open\(performance\.now\(\), document\.hidden\);\s*const loaded = await loadRoyaleGround\(/g,
      ),
    ).toHaveLength(2);
    expect(main).toMatch(
      /matchDoor\.open\(performance\.now\(\), document\.hidden\);\s*const loaded = await loadOrchard\(world\.selfTeam, forgedIds/,
    );
  });

  it('says loaded at the first picture, never before the renderer exists', () => {
    expect(main.match(/tellLoaded\((opened|opening)\.drawn, /g)).toHaveLength(3);
    // Nothing else sends the word.
    expect(main.match(/t: 'loaded'/g)).toHaveLength(3);
    const tell = main.slice(main.indexOf('function tellLoaded('));
    expect(tell.slice(0, tell.indexOf('\n}\n'))).toMatch(
      /matchDoor\.drawn\(performance\.now\(\)\)/,
    );
  });

  it('answers every probe with what the page drew and how long it stood still', () => {
    expect(main.match(/probeEcho\(msg\.n, msg\.x === true\)/g)).toHaveLength(3);
    const echo = main.slice(main.indexOf('function probeEcho('));
    const body = echo.slice(0, echo.indexOf('\n}\n'));
    // A probe sent between the regular ones is echoed bare, before the
    // page's counts are read: reading them would start them over.
    expect(body).toMatch(
      /if \(extra\) return \{ t: 'probe', n \};\s*const q = drawnQuality\(\);\s*const fps = frameRate\(\);\s*const gap = longestGap\(\);/,
    );
    // The frames and the standstill are told for a match's stretch alone
    // (src/game/match_span.ts).
    expect(body).toMatch(/const whole = matchSpan\.whole\(q !== null\);/);
    expect(body).toMatch(/fps: whole \? fps : null, q, gap: whole \? gap : null/);
  });
});
