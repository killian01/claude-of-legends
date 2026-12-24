import { afterEach, describe, expect, it, vi } from 'vitest';
import { royaleFactory } from '../server/royale_build';
import { RoyaleMatch, type RoyalePlayer } from '../server/royale_match';
import { RoyaleRally } from '../server/royale_rally';
import { ClientWorld } from '../src/net/client_world';
import type { SnapRoyale } from '../src/net/royale_wire';
import { Sim } from '../src/sim/sim';
import { TICK_RATE } from '../src/sim/types';
import { type RallyControls, RallyView } from '../src/ui/rally';
import { RoyaleWinView } from '../src/ui/royale_win_view';
import { loadPlanet } from './royale_planet';

class Element extends EventTarget {
  children: Element[] = [];
  textContent = '';
  title = '';
  hidden = false;
  disabled = false;
  dataset = {};
  classList = { contains: () => false, toggle: () => {}, remove: () => {} };
  setAttribute() {}
  appendChild(child: Element) {
    this.children.push(child);
    return child;
  }
  append(...children: Element[]) {
    this.children.push(...children);
  }
  click() {
    this.dispatchEvent(new Event('click'));
  }
}

const at = { x: 0, y: 80, z: 0 };
const meeting = { at, until: 60 };
const snap = (rally: SnapRoyale['rally']) =>
  ({ v: 'respawn', st: 'play', end: 610, rally }) as SnapRoyale;

function mount(overrides: Partial<RallyControls> = {}) {
  vi.stubGlobal('document', { createElement: () => new Element() });
  const send = vi.fn();
  const client = new ClientWorld(send, new Sim(3).map);
  const position = vi.fn(() => ({ x: 80, y: 0, z: 0 }));
  const view = new RallyView({
    seek: (yes, link, choice) => client.seekRally(yes, link, choice),
    position,
    walk: (p) => client.orderMove(1, p.x, p.z, p.y),
    attack: (id) => client.orderAttack(1, id),
    ...overrides,
  });
  const [main, leave] = (view.row as unknown as Element).children;
  return { view, send, position, main: main!, leave: leave! };
}

afterEach(() => vi.unstubAllGlobals());

describe('voluntary meeting', () => {
  const linked = (rally: SnapRoyale['rally'], rallyLink = 42) => ({ ...snap(rally), rallyLink });

  it('shows the remaining offer time, drops an expired tap and echoes the current request', () => {
    const { view, main, send } = mount();
    const offer = { ...snap('asked'), rallyUntil: 30, rallyAsk: 1 };
    view.update({ ...linked('open'), rallyUntil: 28 }, 20, false);
    expect(main.textContent).toContain('0:08');
    view.update(offer, 25, false);
    expect(main.textContent).toContain('0:05');
    main.dispatchEvent(new Event('pointerdown'));
    const next = { ...offer, rallyAsk: 2 };
    view.update(next, 26, false);
    main.click();
    expect(send).not.toHaveBeenCalled();
    main.click();
    expect(send).toHaveBeenCalledWith({ t: 'rally', seek: true, reply: 2 });
    expect(view.update(next, 30, false)).toBe(false);
    main.click();
    expect(send).toHaveBeenCalledOnce();
  });

  it('rejects a replaced public request before repaint and leaves a bare invitation central', () => {
    const { view, main, send } = mount({ currentAsk: () => 6 });
    view.update({ ...snap('asked'), rallyAsk: 5 }, 11, false);
    main.click();
    expect(send).not.toHaveBeenCalled();
    const client = new ClientWorld(send, new Sim(3).map);
    client.seekRally(true, 711);
    expect(send).toHaveBeenCalledWith({ t: 'rally', seek: true, link: 711 });
  });

  it('only echoes the invite number for the targeted request on the wire', () => {
    const { view, main, leave, send } = mount();
    view.update(linked('asked'), 1, false);
    main.click();
    view.update(linked(meeting), 2, false);
    leave.click();
    view.update(snap('open'), 3, false);
    main.click();
    expect(send.mock.calls).toStrictEqual([
      [{ t: 'rally', seek: true, link: 42, between: true }],
      [{ t: 'rally', seek: false, link: 42 }],
      [{ t: 'rally', seek: true }],
    ]);
  });

  it('keeps the invite on each explicit action, with separate clicks to walk and attack', () => {
    const seek = vi.fn();
    const { view, main, leave, send, position } = mount({ seek });
    view.update(linked('open'), 1, false);
    expect(main.textContent).toContain('Duel via invite');
    expect(main.textContent).toContain('Use both positions once');
    expect(seek).not.toHaveBeenCalled();
    main.click();
    view.update({ ...linked('waiting'), rallyUntil: 30 }, 20, false);
    expect(main.textContent).toContain('Invite pending · Cancel · 0:10');
    expect(leave.hidden).toBe(true);
    main.click();
    view.update(linked('asked', 77), 21, false);
    expect(main.textContent).toContain('Accept invite duel');
    expect(main.textContent).toContain('Use both positions once');
    main.click();
    view.update(linked(meeting, 77), 22, false);
    expect(main.textContent).toContain('Walk to invite duel · 126m');
    expect(main.textContent).not.toContain('Use both positions once');
    expect(send).not.toHaveBeenCalled();
    main.click();
    position.mockReturnValue(at);
    view.update(linked(meeting, 77), 23, false);
    expect(main.disabled).toBe(true);
    expect(main.textContent).toContain('At invite spot');
    view.update(linked({ ...meeting, rival: 5 }, 77), 24, false);
    expect(main.textContent).toContain('Attack invite rival');
    expect(main.disabled).toBe(false);
    main.click();
    expect(send.mock.calls).toEqual([[{ t: 'move', ...at }], [{ t: 'attack', targetId: 5 }]]);
    expect(leave.textContent).toBe('Leave');
    leave.click();
    expect(seek.mock.calls).toEqual([
      [true, 42, { between: true }],
      [false, 42],
      [true, 77, { between: true }],
      [false, 77],
    ]);
  });

  it.each(['open', 'asked'] as const)(
    'can decline an %s invite and still choose a public duel',
    (status) => {
      const seek = vi.fn();
      const { view, main, leave } = mount({ seek });
      view.update(linked(status), 1, false);
      expect(leave.textContent).toContain('Public');
      expect(leave.title).toMatch(/Decline.*public offers/);
      leave.click();
      expect(view.offersHidden).toBe(false);
      expect(view.update(snap('open'), 2, false)).toBe(true);
      expect(leave.textContent).toBe('×');
      expect(seek.mock.calls).toEqual([[false, 42]]);
      main.click();
      view.update(snap('waiting'), 3, false);
      main.click();
      expect(seek.mock.calls).toEqual([[false, 42], [true], [false]]);
    },
  );

  it('rejects a stale invite before repaint or between press and release of either button', () => {
    const seek = vi.fn();
    const currentLink = vi.fn<() => number | undefined>(() => 42);
    const { view, main, leave, send } = mount({ seek, currentLink });
    const release = (button: Element) =>
      button.dispatchEvent(Object.assign(new Event('click'), { detail: 1 }));
    for (const button of [main, leave]) {
      view.update(linked('asked'), 1, false);
      button.dispatchEvent(new Event('pointerdown'));
      currentLink.mockReturnValue(77);
      release(button);
      currentLink.mockReturnValue(42);
      button.dispatchEvent(new Event('pointerdown'));
      view.update(linked('asked', 77), 2, false);
      view.update(linked('asked'), 3, false);
      release(button);
      button.dispatchEvent(new Event('pointerdown'));
      view.update(snap('asked'), 4, false);
      currentLink.mockReturnValue(undefined);
      release(button);
      currentLink.mockReturnValue(42);
    }
    view.update(linked({ ...meeting, rival: 7 }), 5, false);
    currentLink.mockReturnValue(undefined);
    main.click();
    expect(seek).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(view.offersHidden).toBe(false);
  });

  it('restores hidden public offers without opting in or carrying over a press', () => {
    const seek = vi.fn();
    const { view, main, leave } = mount({ seek });
    view.update(snap('asked'), 1, false);
    leave.click();
    expect(view.offersHidden).toBe(true);
    expect(view.update(snap('open'), 2, false)).toBe(false);
    view.restoreOffers();
    expect(view.offersHidden).toBe(false);
    expect(view.update(snap('open'), 3, false)).toBe(true);
    main.dispatchEvent(new Event('pointerdown'));
    view.restoreOffers();
    main.dispatchEvent(Object.assign(new Event('click'), { detail: 1 }));
    expect(seek).not.toHaveBeenCalled();
    main.click();
    expect(seek.mock.calls).toEqual([[true]]);
  });

  it('distinguishes a stale press without click detail from a fresh keyboard activation', () => {
    const seek = vi.fn();
    const { view, main } = mount({ seek });
    view.update(linked('asked'), 1, false);
    main.dispatchEvent(new Event('pointerdown'));
    view.update(linked('asked', 77), 2, false);
    main.click();
    main.dispatchEvent(Object.assign(new Event('keydown'), { key: ' ' }));
    view.update(linked('asked', 83), 3, false);
    main.click();
    expect(seek).not.toHaveBeenCalled();
    main.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Enter' }));
    main.click();
    expect(seek.mock.calls).toEqual([[true, 83, { between: true }]]);
  });

  it('offers the invite menu briefly to a lone player and rechecks eligibility on click', () => {
    vi.stubGlobal('document', { head: new Element(), createElement: () => new Element() });
    const invite = vi.fn();
    const seek = vi.fn();
    const canInvite = vi.fn(() => true);
    const hud = new RoyaleWinView({
      root: document.createElement('div'),
      layer: document.createElement('div'),
      variant: 'respawn',
      playing: true,
      learnedCombo: true,
      rally: { invite, canInvite, seek, position: () => at, walk: vi.fn() },
    });
    const alone = { ...snap(undefined), people: 1, score: 0 };
    const row = hud.rally!.row as unknown as Element;
    hud.update(alone, 114, 14, false);
    expect(row.hidden).toBe(true);
    hud.update(alone, 115, 15, false, true);
    expect(row.hidden).toBe(true);
    hud.update(alone, 116, 16, false);
    expect(row.hidden).toBe(false);
    expect(row.children[0]!.textContent).toContain('Invite a friend');
    canInvite.mockReturnValue(false);
    row.children[0]!.click();
    expect(invite).not.toHaveBeenCalled();
    canInvite.mockReturnValue(true);
    row.children[0]!.click();
    hud.update(alone, 117, 17, false);
    expect(row.hidden).toBe(true);
    expect(invite).toHaveBeenCalledOnce();
    expect(seek).not.toHaveBeenCalled();
    hud.update({ ...alone, people: 2, rally: 'asked' }, 118, 18, false);
    expect(row.children[0]!.textContent).toContain('Accept');
  });

  it('reads the actual request deadline and discards a cached walk on reconnect', () => {
    vi.stubGlobal('document', { createElement: () => new Element() });
    const walk = vi.fn();
    const current = vi.fn((): SnapRoyale['rally'] => undefined);
    const view = new RallyView({
      current,
      seek: vi.fn(),
      walk,
      position: () => ({ x: 80, z: 0, y: 0 }),
    });
    const main = (view.row as unknown as Element).children[0]!;
    view.update({ ...snap('waiting'), rallyUntil: 30 }, 20, false);
    expect(main.textContent).toContain('0:10');
    view.update(snap(meeting), 21, false);
    main.click();
    expect(walk).not.toHaveBeenCalled();
    current.mockReturnValue({ ...meeting });
    main.click();
    expect(walk).toHaveBeenCalledOnce();
  });

  it('only attacks on a fresh click on the visible rival, including at the meeting point', () => {
    const { view, main, position, send } = mount();
    const seen = { ...meeting, rival: 42 };
    const press = () => main.dispatchEvent(new Event('pointerdown'));
    const release = (detail = 1) =>
      main.dispatchEvent(Object.assign(new Event('click'), { detail }));
    view.update(snap(meeting), 1, false);
    press();
    view.update(snap(seen), 2, false);
    release();
    expect(main.textContent).toContain('Attack duel rival');
    press();
    view.update(snap(meeting), 3, false);
    release();
    expect(main.textContent).toContain('Walk to duel');
    view.update(snap(seen), 4, false);
    press();
    view.update(snap(meeting), 5, false);
    view.update(snap(seen), 6, false);
    release();
    press();
    view.update(snap({ ...meeting, rival: 7 }), 7, false);
    release();
    expect(send).not.toHaveBeenCalled();
    position.mockReturnValue(at);
    view.update(snap(seen), 8, false);
    expect(main.disabled).toBe(false);
    press();
    view.update(snap({ ...seen, at: { ...at } }), 9, false);
    release();
    press();
    release(2);
    expect(send.mock.calls).toEqual([[{ t: 'attack', targetId: 42 }]]);
    view.update(snap(meeting), 10, false);
    expect(main.disabled).toBe(true);
    expect(main.textContent).toContain('At duel spot');
  });

  it('does not turn Cancel or a second tap on Accept into a walk', () => {
    const { view, main, send } = mount();
    view.update(snap('waiting'), 1, false);
    main.dispatchEvent(new Event('pointerdown'));
    view.update(snap(meeting), 2, false);
    main.dispatchEvent(Object.assign(new Event('click'), { detail: 1 }));
    main.dispatchEvent(new Event('pointerdown'));
    main.dispatchEvent(Object.assign(new Event('click'), { detail: 2 }));
    expect(send).not.toHaveBeenCalled();
    main.dispatchEvent(new Event('pointerdown'));
    view.update(snap({ ...meeting }), 3, false);
    main.dispatchEvent(Object.assign(new Event('click'), { detail: 1 }));
    expect(send).toHaveBeenCalledWith({ t: 'move', ...at });
  });

  it('keeps the score when an incoming request is hidden or over', () => {
    vi.stubGlobal('document', { head: new Element(), createElement: () => new Element() });
    const hud = new RoyaleWinView({
      root: document.createElement('div'),
      layer: document.createElement('div'),
      playing: true,
      variant: 'respawn',
      learnedCombo: true,
      rally: { seek: vi.fn(), walk: vi.fn(), position: () => at },
    });
    const row = hud.rally!.row as unknown as Element;
    hud.update(snap('open'), 21, 9, false);
    row.children[1]!.click();
    const incoming = { ...snap('asked'), rallyUntil: 23, score: 1 };
    hud.update(incoming, 22, 10, false);
    expect(row.hidden).toBe(true);
    expect(hud.line.textContent).toBe('Reach 2 · 1/2');
    hud.rally!.restoreOffers();
    hud.update(incoming, 23, 11, false);
    expect(row.hidden).toBe(true);
    expect(hud.line.textContent).toBe('Reach 2 · 1/2');
  });

  it('makes room for the score then brings back a standing offer, with priority for invitations', () => {
    vi.stubGlobal('document', { head: new Element(), createElement: () => new Element() });
    const hud = new RoyaleWinView({
      root: document.createElement('div'),
      layer: document.createElement('div'),
      playing: true,
      variant: 'respawn',
      learnedCombo: true,
      rally: { seek: vi.fn(), walk: vi.fn(), position: () => at },
    });
    const first = { ...snap('open'), score: 1 };
    hud.update(first, 22, 10, false);
    expect(hud.line.textContent).toBe('Reach 2 · 1/2');
    expect(hud.rally?.row.hidden).toBe(true);
    hud.update({ ...first, rallyLink: 42 }, 23, 11, false);
    expect(hud.rally?.row.hidden).toBe(false);
    expect(hud.line.hidden).toBe(true);
    hud.update(first, 26, 10, false);
    expect(hud.rally?.row.hidden).toBe(false);
    hud.update({ ...snap('asked'), score: 2 }, 27, 10, false);
    expect(hud.line.hidden).toBe(true);
    hud.update({ ...first, score: 2 }, 40, 10, false);
    expect(hud.line.textContent).toBe('Score goal reached');
  });

  it('only walks on a separate click and sends a normal spherical move', () => {
    const { view, main, leave, send, position } = mount();
    expect(view.update(snap('open'), 10, false)).toBe(true);
    main.click();
    expect(send.mock.calls).toEqual([[{ t: 'rally', seek: true }]]);
    view.update(snap('waiting'), 11, false);
    main.click();
    expect(send).toHaveBeenLastCalledWith({ t: 'rally', seek: false });
    view.update(snap('asked'), 12, false);
    main.click();
    expect(send).toHaveBeenLastCalledWith({ t: 'rally', seek: true });
    view.update(snap(meeting), 13, false);
    expect(main.textContent).toContain('126m');
    expect(send).toHaveBeenCalledTimes(3);
    main.click();
    expect(send).toHaveBeenLastCalledWith({ t: 'move', ...at });
    position.mockReturnValue(at);
    view.update(snap(meeting), 14, false);
    main.click();
    expect(send).toHaveBeenCalledTimes(4);
    expect(main.textContent).toContain('At duel spot');
    leave.click();
    expect(send).toHaveBeenLastCalledWith({ t: 'rally', seek: false });
  });

  it('rejects stale markers and lets the player silence offers without sending anything', () => {
    const { view, main, leave, send } = mount();
    for (const [status, time, covered] of [
      [meeting, 60, false],
      [meeting, 10, true],
      [undefined, 20, false],
    ] as const) {
      expect(view.update(snap(status), time, covered)).toBe(false);
      main.click();
    }
    const team = { ...snap(meeting), cw: {} } as SnapRoyale;
    expect(view.update(team, 10, false)).toBe(false);
    expect(view.update(snap('asked'), 11, false)).toBe(true);
    leave.click();
    expect(view.update(snap('open'), 12, false)).toBe(false);
    expect(view.update(snap('asked'), 13, false)).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('offers another attempt after an interruption without carrying consent', () => {
    const { view, main, send } = mount();
    view.update(snap(meeting), 10, false);
    view.update(snap(undefined), 11, true);
    expect(view.update(snap('open'), 19, false)).toBe(true);
    expect(main.textContent).toContain('Retry player duel');
    expect(send).not.toHaveBeenCalled();
    main.click();
    expect(send.mock.calls).toEqual([[{ t: 'rally', seek: true }]]);
    view.update(snap('open'), 42, false);
    expect(main.textContent).not.toContain('Retry');
  });
});

// Two scripted seats. Each receives just the shared marker. Test actual
// line of sight through the server and command path, never a browser.
const staggered = process.env.COL_RALLY_STAGGER === '1';
const between = process.env.COL_RALLY_BETWEEN === '1';
const buttons = process.env.COL_RALLY_BUTTONS === '1';

function duo() {
  return [1, 2].map((id) => ({
    clientId: id,
    owner: id,
    name: `test${id}`,
    guest: true,
    pick: { championId: 'dain', sigils: ['riftstep', 'mend'] as [string, string], skin: 0 },
  }));
}

it('keeps a late invitation across the first closing on a running planet', () => {
  const match = new RoyaleMatch(1, 52, 'respawn', [], royaleFactory(loadPlanet), 50);
  const rally = new RoyaleRally(match);
  const advance = (to: number) => {
    while (match.sim.time < to) rally.step(match.tick());
  };
  advance(90);
  const [host, guest] = duo();
  const a = match.takeBotSeat(host!)!;
  match.handleCommand(1, { t: 'stop' });
  advance(96);
  const b = match.takeBotSeat(guest!)!;
  rally.invite(a, b);
  match.handleCommand(2, { t: 'stop' });
  advance(99.5);
  expect(match.sim.royale.arriving.has(b.unitId)).toBe(false);
  expect(rally.view(b)).toBeUndefined();
  expect(b.stats.human?.linkDuel).not.toBe('offered');
  advance(101);
  expect(match.sim.royale.dusk.phase).toBe(1);
  expect(rally.view(b)).toBe('open');
  expect(rally.linkFor(b)).toBeGreaterThan(0);
  rally.seek(2, true, rally.linkFor(b), { between: true });
  advance(102);
  expect(rally.view(a)).toBe('asked');
  rally.seek(1, true, rally.linkFor(a), { between: true });
  expect(rally.view(a)).toMatchObject({ until: expect.any(Number) });
  expect(b.stats.human?.linkDuel).toBe('paired');
});

function tryMeeting(seed: number, walk: boolean, dropIn = false, invited = false) {
  const people = duo();
  const match = new RoyaleMatch(
    1,
    seed,
    'respawn',
    dropIn ? [] : people,
    royaleFactory(loadPlanet),
    50,
  );
  while (match.stage === 'drop') match.tick();
  if (dropIn) {
    while (match.sim.time < 40) match.tick();
    for (const p of people) {
      if (invited && staggered && p.clientId === 2)
        for (let i = 0; i < 13 * TICK_RATE; i++) match.tick();
      match.takeBotSeat(p);
      match.handleCommand(p.clientId, { t: 'stop' });
    }
    if (!invited) for (let i = 0; i < 62; i++) match.tick();
  }
  const [a, b] = [match.players.get(1)!, match.players.get(2)!];
  const rally = new RoyaleRally(match);
  if (invited) {
    rally.invite(a, b);
    for (let i = 0; i < 62; i++) rally.step(match.tick());
    // The host may be respawning when the guest arrives. Count an
    // unoffered duel as a miss, never as an excluded seed.
    if (staggered)
      for (let i = 0; i < 9 * TICK_RATE && rally.view(a) !== 'open'; i++) rally.step(match.tick());
    if (rally.view(a) !== 'open' || rally.linkFor(a) === undefined)
      return {
        offered: false,
        met: false,
        traded: false,
        exchanged: false,
        stopped: false,
        retry: undefined,
      };
    expect(b.stats.human?.linkDuel).toBe('offered');
  }
  rally.step();
  const firstTicket = rally.linkFor(a);
  const first = walkToRival(match, rally, walk, invited);
  // An unrelated death can precede the very first hit even when both
  // buttons appeared. The server decides whether to reserve a fresh try.
  const retry = rally.linkFor(a);
  if (!invited || retry === undefined || retry === firstTicket)
    return { ...first, retry: undefined };
  for (let ticks = 0; ticks < 400; ticks++) {
    rally.step(match.tick());
    if (rally.linkFor(a) !== retry || rally.linkFor(b) !== retry) break;
    if (rally.view(a) !== 'open') continue;
    expect(rally.view(b)).toBe('open');
    return { ...first, retry: walkToRival(match, rally, walk, true) };
  }
  return { ...first, retry: undefined };
}

// A second trial uses the actual buttons in a stub DOM. Each volunteer
// independently presses Walk and Attack at most once. Require eight
// uninterrupted ticks of that action. No camera, overlays or network delay.
function playButtons(match: RoyaleMatch, rally: RoyaleRally, p: RoyalePlayer) {
  const { sim } = match;
  const { view, main } = mount({
    position: () => sim.units.get(p.unitId)?.pos,
    current: () => rally.view(p),
    currentLink: () => rally.linkFor(p),
    walk: (at) => match.handleCommand(p.clientId, { t: 'move', ...at }),
    attack: (targetId) => match.handleCommand(p.clientId, { t: 'attack', targetId }),
  });
  let action = '';
  let since = 0;
  let walked = false;
  let attacked = false;
  return () => {
    if (attacked) return;
    const r = snap(undefined);
    rally.writeView(p, r);
    const spot = r.rally;
    if (typeof spot !== 'object') return;
    const shown = view.update(r, sim.time, false);
    const next =
      !shown || main.disabled ? '' : spot.rival !== undefined ? 'attack' : walked ? '' : 'walk';
    if (next !== action) {
      action = next;
      since = sim.tickCount;
    }
    if (!action || sim.tickCount - since < 8) return;
    main.dispatchEvent(new Event('pointerdown'));
    main.dispatchEvent(Object.assign(new Event('click'), { detail: 1 }));
    if (action === 'attack') attacked = true;
    else walked = true;
  };
}

function walkToRival(match: RoyaleMatch, rally: RoyaleRally, walk: boolean, invited: boolean) {
  const [a, b] = [match.players.get(1)!, match.players.get(2)!];
  const choice = invited && between ? { between: true } : undefined;
  const ticket = rally.linkFor(a);
  if (invited) expect(ticket).toBeGreaterThan(0);
  rally.seek(1, true, ticket, choice);
  if (invited) {
    expect(rally.linkFor(b)).toBe(ticket);
    expect(rally.view(b)).toBe('asked');
  }
  rally.seek(2, true, ticket, choice);
  if (invited) expect(b.stats.human?.linkDuel).toBe('paired');
  const point = rally.view(a);
  if (!point || typeof point !== 'object') return { offered: false, met: false, traded: false };
  const sim = match.sim as unknown as Sim;
  const hands = invited && buttons ? [a, b].map((p) => playButtons(match, rally, p)) : null;
  if (walk && !hands)
    for (const p of [a, b]) match.handleCommand(p.clientId, { t: 'move', ...point.at });
  let met = false;
  const hit = new Set<number>();
  const replied = () =>
    invited ? b.stats.human?.linkDuel === 'exchange' : a.stats.human?.exchangeTick != null;
  while (sim.time < point.until) {
    // Stop at cancellation, even after seeing the rival. A later life
    // should never be credited to this meeting.
    const active = rally.view(a);
    if (typeof active !== 'object' || active.until !== point.until) break;
    if (hands) for (const act of hands) act();
    const events = match.tick();
    rally.step(events);
    if (invited && sim.time >= point.until) break;
    const av = rally.view(a);
    const bv = rally.view(b);
    if (
      !met &&
      typeof av === 'object' &&
      typeof bv === 'object' &&
      av.rival !== undefined &&
      bv.rival !== undefined
    ) {
      expect([av.rival, bv.rival]).toEqual([b.unitId, a.unitId]);
      met = true;
      if (!hands) {
        match.handleCommand(1, { t: 'attack', targetId: av.rival });
        match.handleCommand(2, { t: 'attack', targetId: bv.rival });
      }
    }
    for (const e of events)
      if (
        e.type === 'damage' &&
        e.amount > 0 &&
        ((e.sourceId === a.unitId && e.targetId === b.unitId) ||
          (e.sourceId === b.unitId && e.targetId === a.unitId))
      )
        hit.add(e.sourceId);
    if (replied()) break;
  }
  const stopped = !met && (sim.units.get(a.unitId)?.dead || sim.units.get(b.unitId)?.dead);
  const exchanged = replied();
  if (exchanged) expect(a.stats.human?.exchangeTick).not.toBeNull();
  expect(a.stats.human?.exchangeTick).toBe(b.stats.human?.exchangeTick);
  if (exchanged) expect(hit.size).toBe(2);
  return { offered: true, met, traded: hit.size === 2, stopped, exchanged };
}

if (process.env.COL_RALLY_INVITE) {
  it('checks invite replies against actual damage on two scripted drop-ins', () => {
    const firstSeed = Number(process.env.COL_RALLY_FIRST_SEED ?? 1);
    const trials = Array.from({ length: 20 }, (_, i) =>
      tryMeeting(i + firstSeed, true, true, true),
    );
    console.log({
      firstSeed,
      buttons,
      between,
      staggered,
      firstReplies: trials.flatMap((t, i) => (t.exchanged ? [firstSeed + i] : [])),
      allReplies: trials.flatMap((t, i) =>
        t.exchanged || t.retry?.exchanged ? [firstSeed + i] : [],
      ),
      retries: trials.filter((t) => t.retry?.offered).length,
      retriesAfterSight: trials.filter((t) => t.met && t.retry?.offered).length,
      retryMeetings: trials.filter((t) => t.retry?.met).length,
      retryReplies: trials.filter((t) => t.retry?.exchanged).length,
      retryDeaths: trials.filter((t) => t.retry?.stopped).length,
      offered: trials.filter((t) => t.offered).length,
      met: trials.filter((t) => t.met).length,
      traded: trials.filter((t) => t.traded).length,
      exchanged: trials.filter((t) => t.exchanged).length,
      fellBeforeMeeting: trials.filter((t) => t.stopped).length,
    });
  }, 300000);
}

if (process.env.COL_RALLY_BENCH) {
  it('reports mutual sight and damage at a scripted rendezvous', () => {
    const firstSeed = Number(process.env.COL_RALLY_FIRST_SEED ?? 1);
    expect(Number.isSafeInteger(firstSeed) && firstSeed > 0).toBe(true);
    for (const dropIn of [true, false])
      for (const walk of [true, false]) {
        const trials = Array.from({ length: 20 }, (_, i) =>
          tryMeeting(i + firstSeed, walk, dropIn),
        );
        console.log({
          walk,
          dropIn,
          fellBeforeMeeting: trials.filter((t) => t.stopped).length,
          offered: trials.filter((t) => t.offered).length,
          met: trials.filter((t) => t.met).length,
          traded: trials.filter((t) => t.traded).length,
          exchanged: trials.filter((t) => t.exchanged).length,
        });
      }
  }, 300000);
}
