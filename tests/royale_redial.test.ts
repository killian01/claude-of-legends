// Back into the battle royale after a dropped connection
// (src/net/royale_redial.ts): the page dials again inside the server's hold
// on the champion, never after the end or on a close the server meant, and the
// battle royale screen in src/main.ts is wired to it.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ROYALE_REJOIN_GRACE_MS } from '../server/royale_service';
import {
  type FarewellSocket,
  REDIAL_ANSWER_MS,
  REDIAL_DELAYS_MS,
  REDIAL_WITHIN_MS,
  type RedialState,
  redialDelay,
  sayLeave,
} from '../src/net/royale_redial';

const lost = (over: Partial<RedialState> = {}): RedialState => ({
  playing: true,
  code: 1006,
  lostAt: 1000,
  dials: 0,
  ...over,
});

describe('dialing back into the battle royale', () => {
  it('dials at once on a lost link, then waits longer each time', () => {
    expect(redialDelay(lost(), 1000)).toBe(0);
    const waits = REDIAL_DELAYS_MS.map((_, dials) => redialDelay(lost({ dials }), 1000));
    expect(waits).toEqual([...REDIAL_DELAYS_MS]);
    for (let i = 1; i < waits.length; i++) expect(waits[i]!).toBeGreaterThan(waits[i - 1]!);
  });

  it('gives up after its last dial', () => {
    expect(redialDelay(lost({ dials: REDIAL_DELAYS_MS.length }), 1000)).toBeNull();
  });

  it('dials only inside the hold the server keeps on the champion', () => {
    expect(REDIAL_WITHIN_MS).toBeLessThan(ROYALE_REJOIN_GRACE_MS);
    let total = 0;
    for (const w of REDIAL_DELAYS_MS) total += w;
    expect(total).toBeLessThanOrEqual(REDIAL_WITHIN_MS);
    // A dial that would go out past the hold is not made.
    expect(redialDelay(lost({ dials: 3 }), 1000 + REDIAL_WITHIN_MS - 1000)).toBeNull();
    expect(redialDelay(lost({ dials: 1 }), 1000 + REDIAL_WITHIN_MS - 1000)).toBe(1000);
  });

  it('never dials once the match is over, the result told, or never on screen', () => {
    expect(redialDelay(lost({ playing: false }), 1000)).toBeNull();
  });

  it('never dials when the server closed the socket on purpose', () => {
    // Another tab of the same owner took the place; a sign-in needed; a full server.
    for (const code of [4409, 4401, 1013]) expect(redialDelay(lost({ code }), 1000)).toBeNull();
    // A lost link, a server going down for a deploy, a proxy timing out.
    for (const code of [1006, 1001, 1011, 1012]) expect(redialDelay(lost({ code }), 1000)).toBe(0);
  });
});

describe('leaving while the link is down', () => {
  // A socket that records what it was told, opened when the test says.
  const fake = () => {
    const said: string[] = [];
    const on = new Map<string, () => void>();
    let closed = 0;
    const sock: FarewellSocket = {
      send: (d) => said.push(d),
      close: () => {
        closed += 1;
      },
      addEventListener: (t, fn) => on.set(t, fn),
    };
    return { sock, said, fire: (t: string) => on.get(t)?.(), closes: () => closed };
  };

  it('says leave alone on one more socket, never hello, and closes it', () => {
    const f = fake();
    const timers: [() => void, number][] = [];
    sayLeave(
      () => f.sock,
      (fn, ms) => timers.push([fn, ms]),
    );
    expect(f.said).toEqual([]);
    f.fire('open');
    expect(f.said.map((d) => JSON.parse(d))).toEqual([{ t: 'leave', away: true }]);
    expect(f.closes()).toBe(1);
    expect(timers.map(([, ms]) => ms)).toEqual([REDIAL_ANSWER_MS]);
  });

  it('gives up on a link still down after the answer time', () => {
    const f = fake();
    const timers: (() => void)[] = [];
    sayLeave(
      () => f.sock,
      (fn) => timers.push(fn),
    );
    for (const t of timers) t();
    expect(f.closes()).toBe(1);
    expect(f.said).toEqual([]);
  });

  it('is quiet when no socket can be made', () => {
    expect(() =>
      sayLeave(
        () => {
          throw new Error('offline');
        },
        () => {},
      ),
    ).not.toThrow();
  });
});

describe('the battle royale screen', () => {
  const main = readFileSync(fileURLToPath(new URL('../src/main.ts', import.meta.url)), 'utf8');
  const royale = main.slice(
    main.indexOf('async function runRoyale('),
    main.indexOf('async function runThornfray('),
  );

  it('dials again on a lost link, saying hello alone', () => {
    expect(royale).toMatch(/redialDelay\(/);
    expect(royale).toMatch(/const dial = \(\): void =>/);
    // Each socket's own handlers: a late event of a socket replaced is ignored.
    expect(royale).toMatch(/if \(sock === ws\) onMessage\(event\);/);
    expect(royale).toMatch(/if \(sock === ws\) onClose\(event\);/);
    // A dial says hello only: a place held is claimed, never a new one taken.
    const opening = royale.slice(royale.indexOf('const onOpen ='));
    const back = opening.indexOf('if (lostAt !== null)');
    expect(back).toBeGreaterThan(-1);
    expect(back).toBeLessThan(opening.indexOf('startRoyale('));
    expect(opening.slice(back, opening.indexOf('startRoyale('))).toMatch(/REDIAL_ANSWER_MS/);
  });

  it('lets the held champion go when it leaves while dialing, not after giving up', () => {
    const finish = royale.slice(royale.indexOf('const finish ='), royale.indexOf('const layer ='));
    expect(finish).toMatch(/if \(lostAt !== null && !gaveUp\)\s+sayLeave\(/);
    const close = royale.slice(royale.indexOf('const onClose ='), royale.indexOf('const wire ='));
    expect(close.indexOf('gaveUp = true')).toBeLessThan(close.indexOf('showNotice('));
    expect(close.indexOf('gaveUp = true')).toBeGreaterThan(close.indexOf('redialDelay('));
  });
});
