// What a Guest's way in from the landing leads to (src/game/guest_route.ts,
// ui/landing_modes.ts LandingPlay): every door the landing draws routes to
// its own loop, and only the 5v5's reaches the public queue; a private
// lobby is opened anew or joined by its code (ADR 0036). main.ts's
// playAsGuest runs the loop the route names, and nothing else decides it.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { guestLoop } from '../src/game/guest_route';
import { PLACES } from '../src/net/commons';
import { FRAY_GAME_IDS } from '../src/sim/content/bouts/games';
import {
  frayDoor,
  LANDING_WAYS,
  type LandingPlay,
  PLAY_NOW,
  placeDoor,
} from '../src/ui/landing_modes';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe("a Guest's way in", () => {
  it('routes every way the landing draws to its own loop', () => {
    expect(LANDING_WAYS.map((w) => [w.id, guestLoop(w.door.play)])).toEqual([
      ['respawn', { loop: 'royale', variant: 'respawn', solo: true }],
      ['one_life', { loop: 'royale', variant: 'one_life', solo: false }],
      ['classic', { loop: 'queue' }],
      ['lobby', { loop: 'lobby', code: null }],
    ]);
  });

  it("takes a game of the Thornfray's band to its own loop, or to the choice of games", () => {
    expect(guestLoop(frayDoor('points').play)).toEqual({ loop: 'thornfray', game: 'points' });
    expect(guestLoop({ to: 'thornfray' })).toEqual({ loop: 'thornfray', game: null });
  });

  it('opens from the chat the very place a Join names', () => {
    const doors = Object.fromEntries(PLACES.map((p) => [p, guestLoop(placeDoor(p).play)]));
    expect(doors).toEqual({
      classic: { loop: 'queue' },
      respawn: { loop: 'royale', variant: 'respawn', solo: true },
      one_life: { loop: 'royale', variant: 'one_life', solo: false },
      thornfray: { loop: 'thornfray', game: null },
      ...Object.fromEntries(
        FRAY_GAME_IDS.map((game) => [game, { loop: 'thornfray' as const, game }]),
      ),
    });
  });

  it('opens a private lobby, or joins one by its code', () => {
    expect(guestLoop({ to: 'lobby' })).toEqual({ loop: 'lobby', code: null });
    expect(guestLoop({ to: 'lobby', code: 'KMNPQR' })).toEqual({ loop: 'lobby', code: 'KMNPQR' });
  });

  it('sends the gold button and the ladder to Respawn in Solo', () => {
    expect(guestLoop(PLAY_NOW.play)).toEqual({ loop: 'royale', variant: 'respawn', solo: true });
  });

  it('reaches the 5v5 queue from the 5v5 alone', () => {
    const plays: LandingPlay[] = [
      { to: 'royale', variant: 'respawn' },
      { to: 'royale', variant: 'one_life', solo: true },
      { to: 'thornfray' },
      { to: 'classic' },
      { to: 'lobby' },
      { to: 'lobby', code: 'KMNPQ' },
    ];
    for (const play of plays) {
      expect(guestLoop(play).loop === 'queue').toBe(play.to === 'classic');
    }
  });

  it('refuses a way in it does not know rather than queueing it', () => {
    // What a stale build could hand it: never the 5v5's queue by default.
    expect(() => guestLoop({ to: 'elsewhere' } as unknown as LandingPlay)).toThrow(/no loop/);
  });

  it("is what main.ts's playAsGuest runs, the Thornfray's loop included", () => {
    const main = readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    const at = main.indexOf('async function playAsGuest(');
    expect(at).toBeGreaterThan(0);
    const body = main.slice(at, main.indexOf('\n}\n', at));
    expect(body).toContain('const route = guestLoop(play);');
    expect(body).toContain(
      "if (route.loop === 'thornfray') return thornfrayLoop(true, route.game);",
    );
    expect(body).not.toContain('play.to');
    // Every session of the loop is a Guest's, Back to the lobby included,
    // and the way after a match is flow.ts's.
    expect(body).toContain('runOnline(choice, true, back)');
    expect(body).toContain('nextStep(end.action, choice.mode, end.lobby)');
    // The home's Thornfray tiles run the same loop for an account.
    expect(main).toContain("} else if (choice.mode === 'thornfray') {");
    expect(main).toContain('action = await thornfrayLoop(false, choice.fray ?? null);');
    // The dev server's address door is gone: the landing and the home are
    // the Thornfray's doors now.
    expect(main).not.toContain("has('thornfray')");
  });

  it('wires Start and the party on every lobby screen, a join as much as a create', () => {
    // A host comes back through a join, and the host can pass to a member
    // who joined: the server ignores whoever does not host.
    const main = readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    const at = main.indexOf('const openLobby = (): LobbyController =>');
    expect(at).toBeGreaterThan(0);
    const body = main.slice(at, main.indexOf('});', at));
    expect(body).toContain("onStart: () => send({ t: 'start_lobby' })");
    expect(body).toContain("onQueueParty: () => send({ t: 'queue_party' })");
    expect(body).toContain("onRemove: (member) => send({ t: 'lobby_remove', member })");
    expect(body).toContain("onRejoin: () => send({ t: 'hello', screen: 'classic' })");
    expect(main).toContain(
      "const lobbySession = choice.mode === 'create' || choice.mode === 'join';",
    );
  });

  it('never sends a Guest the server did not answer from a lobby door into the offline match', () => {
    const main = readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    expect(main).toContain("if (guestLoop(entry.play).loop === 'lobby') {");
    expect(main).toContain(
      "await showNotice(container, 'Server unreachable', GUEST_NO_ANSWER, 'Back');",
    );
  });

  it("makes Back in a party's queue do what its Back to the lobby does", () => {
    const main = readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    // The session layer's close and the party queue's button share one rule.
    expect(main).toContain(
      "const layer = appNav().push('session', () => finish(sessionBackAction(partyQueue, lobbyCode)));",
    );
    expect(main).toContain('() => finish(sessionBackAction(partyQueue, lobbyCode)),');
    const at = main.indexOf('const clearMenus = (): void => {');
    expect(at).toBeGreaterThan(0);
    expect(main.slice(at, main.indexOf('};', at))).toContain('partyQueue = false;');
  });

  it("gives every notice of a Guest's lobby session the button Back", () => {
    const main = readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    const at = main.indexOf('async function runOnline(');
    expect(at).toBeGreaterThan(0);
    const body = main.slice(at, main.indexOf('\n}\n', at));
    // No notice falls back to Back to menu for a Guest, who lands on the
    // landing.
    expect(body).not.toContain("showNotice(container, 'Notice', message)");
    expect(
      body.match(/showNotice\(container, 'Notice', message, guest \? 'Back' : undefined\)/g),
    ).toHaveLength(2);
    const unreachable = body.indexOf("'Server unreachable',");
    expect(unreachable).toBeGreaterThan(0);
    expect(body.slice(unreachable, body.indexOf(').then(', unreachable))).toContain(
      "guest ? 'Back' : undefined",
    );
    // A verdict that ends the place in the lobby forgets its code first.
    const verdict = body.indexOf('if (lobbyVerdict(message)) forgetLobby(tabStore());');
    expect(verdict).toBeGreaterThan(0);
    expect(verdict).toBeLessThan(body.indexOf("showNotice(container, 'Notice', message, guest"));
  });
});
