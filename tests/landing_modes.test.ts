// What the landing says an account opens (ui/landing_modes.ts): which
// three they are, and that each one is still the play tile it stands
// for, so the door and the room behind it wear the same paintings.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guestLoop } from '../src/game/guest_route';
import * as settings from '../src/game/settings';
import {
  acceptedSoloRetry,
  clearSoloReturn,
  rememberSoloReturn,
  retryForPick,
  soloReturnPick,
} from '../src/game/solo_return';
import type { LandingOwn } from '../src/net/landing';
import type { RoyaleEntry } from '../src/net/royale_client';
import {
  THORNFRAY_CALL,
  THORNFRAY_LABEL,
  THORNFRAY_LINE,
  THORNFRAY_TITLE,
} from '../src/ui/bout_text';
import { PLAY_TILES, tileArtUrl } from '../src/ui/home_tiles';
import { JOIN_CALL, LADDER_HEADING, ladderLead } from '../src/ui/landing_ladder';
import {
  ACCOUNT_LINE,
  accountCardWords,
  CLASSIC_ART,
  HERO_RANKED_LINE,
  LANDING_MODES,
  LANDING_WAYS,
  type LandingDoor,
  PLAY_NOW,
  PLAY_NOW_CALL,
  WAYS_LABEL,
} from '../src/ui/landing_modes';
import { heroButtons, mapChoices } from '../src/ui/landing_preview/modes';
import { emblems } from '../src/ui/planet_emblem';
import { buildPlayTiles } from '../src/ui/play_tiles';
import { CLASSIC_LINE, CLASSIC_TITLE, ONE_LIFE_LINE, RESPAWN_LINE } from '../src/ui/royale_modes';
import { soloMeetupView } from '../src/ui/solo_meetup_view';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('the landing modes', () => {
  it('are the three an account opens, and each is a play tile', () => {
    // Named rather than filtered off a layout flag: every tile stands at
    // full height on the home now, so the shape of the row no longer says
    // which modes the front door should name. These three do, because a
    // private lobby and the practice match are not why anybody signs up.
    expect(LANDING_MODES.map((m) => m.id)).toEqual(['ranked', 'bots', 'forge']);
    for (const mode of LANDING_MODES) {
      expect(PLAY_TILES.some((t) => t.id === mode.id)).toBe(true);
    }
  });

  it('leave the practice match out, and paint the 5v5 as a match against people', () => {
    // The free door is not one of the three: nobody makes an account for
    // a Guest's match. Among its ways in, the 5v5 wears the ranked tile's
    // painting, a match against people, and not the offline practice
    // field's (2026-10-02).
    expect(LANDING_MODES.some((m) => m.id === 'practice')).toBe(false);
    const tile = PLAY_TILES.find((t) => t.id === 'ranked');
    expect(tile).toBeDefined();
    expect(CLASSIC_ART).toBe(tileArtUrl(tile!.art));
  });

  it('wear the painting their tile wears', () => {
    for (const mode of LANDING_MODES) {
      const tile = PLAY_TILES.find((t) => t.id === mode.id);
      expect(tile).toBeDefined();
      expect(mode.art).toBe(tileArtUrl(tile!.art));
    }
  });

  it('call the visitor to a verb, in a few words', () => {
    // What the landing actually draws under each name. A third of a band
    // is a narrow column: anything longer than a handful of words wraps
    // past the two lines the foot scrim has room for.
    for (const mode of LANDING_MODES) {
      expect(mode.call.length).toBeGreaterThan(8);
      expect(mode.call.length).toBeLessThan(24);
      expect(mode.call.split(' ').length).toBeLessThanOrEqual(4);
    }
  });

  // The line is what the mode IS, at a length only the home's tile has
  // room for. The landing draws the call instead, but the line stays in
  // the data: it is what pins each mode to the tile it stands for.
  it('say more than a name, and less than the tile does', () => {
    for (const mode of LANDING_MODES) {
      const tile = PLAY_TILES.find((t) => t.id === mode.id);
      expect(mode.title.length).toBeGreaterThan(0);
      expect(mode.line.length).toBeGreaterThan(40);
      expect(mode.line.length).toBeLessThan(tile?.line.length ?? 0);
    }
  });
});

describe("the landing's ways to play", () => {
  it('opens the Battle Royale shortcut on Respawn in Solo, as a Guest', () => {
    expect(PLAY_NOW_CALL).toBe('Battle Royale');
    expect(PLAY_NOW).toEqual({
      call: PLAY_NOW_CALL,
      kind: 'guest',
      play: { to: 'royale', variant: 'respawn', solo: true },
    });
  });

  it('offers the two rule sets of the battle royale, the Thornfray, the 5v5 and a private lobby', () => {
    // The Thornfray (ADR 0035) stands beside the battle royale's two, on
    // the same planet, then the 5v5, then a private lobby of one's own
    // (ADR 0036), the last row.
    expect(WAYS_LABEL).toBe('Game modes');
    expect(LANDING_WAYS.map((w) => w.id)).toEqual([
      'respawn',
      'one_life',
      'thornfray',
      'classic',
      'lobby',
    ]);
    expect(LANDING_WAYS.map((w) => w.title)).toEqual([
      'Respawn',
      'One life',
      'Thornfray',
      CLASSIC_TITLE,
      'Private lobby',
    ]);
    expect(CLASSIC_TITLE).toBe('Classic 5v5');
    // The shortcut and the Respawn tile share a destination.
    expect(LANDING_WAYS[0]?.door).toBe(PLAY_NOW);
    expect(LANDING_WAYS.map((w) => w.door.play)).toEqual([
      { to: 'royale', variant: 'respawn', solo: true },
      { to: 'royale', variant: 'one_life' },
      { to: 'thornfray' },
      { to: 'classic' },
      { to: 'lobby' },
    ]);
    for (const way of LANDING_WAYS) expect(way.door.kind).toBe('guest');
    expect(new Set(LANDING_WAYS.map((w) => w.door.call)).size).toBe(LANDING_WAYS.length);
  });

  it("opens a private lobby with the home's painting and its own words", () => {
    // The glossary's noun for the title, a call that names who it is for,
    // and the home's lobby tile painting, so the door and the room look alike.
    const tile = PLAY_TILES.find((t) => t.id === 'lobby');
    expect(tile).toBeDefined();
    expect(LANDING_WAYS.find((w) => w.id === 'lobby')).toEqual({
      id: 'lobby',
      kicker: 'Star Orchard',
      title: 'Private lobby',
      line: 'Your friends and one shared link. A 5v5 that is never rated.',
      art: tileArtUrl(tile!.art),
      door: { call: 'Play with friends', kind: 'guest', play: { to: 'lobby' } },
    });
  });

  it('keeps the Star Orchard artwork separate from the three Wanderseed modes', () => {
    expect(LANDING_WAYS.map((w) => w.art ?? null)).toEqual([
      null,
      null,
      null,
      CLASSIC_ART,
      tileArtUrl('lobby'),
    ]);
  });

  it("names the Thornfray's way in with the words its quick pick and its tile use", () => {
    const way = LANDING_WAYS.find((w) => w.id === 'thornfray');
    expect(way).toEqual({
      id: 'thornfray',
      kicker: THORNFRAY_LABEL,
      title: THORNFRAY_TITLE,
      line: THORNFRAY_LINE,
      door: { call: THORNFRAY_CALL, kind: 'guest', play: { to: 'thornfray' } },
    });
    expect(THORNFRAY_LABEL).toBe('Wanderseed');
    expect(THORNFRAY_CALL).toBe('Play Thornfray');
    // The rules in a line no longer than the longest of the four: a phone
    // held sideways reads every row under the gold button.
    const longest = Math.max(RESPAWN_LINE.length, CLASSIC_LINE.length);
    expect(THORNFRAY_LINE.length).toBeLessThanOrEqual(longest);
    expect(THORNFRAY_LINE).toMatch(/Eight champions, six short bouts/);
    expect(THORNFRAY_LINE).toMatch(/Final pays double/);
  });

  it('says the rules of each in a line, the same words the home uses', () => {
    expect(RESPAWN_LINE).toBe(
      'Fifty champions on a small planet, alone or in crews. Come back five seconds after a ' +
        'death; the most takedowns when the last light goes out wins.',
    );
    expect(ONE_LIFE_LINE).toBe(
      'Fifty champions, one life each, alone or in crews. The last one standing wins.',
    );
    expect(LANDING_WAYS[0]?.line).toBe(RESPAWN_LINE);
    expect(LANDING_WAYS[1]?.line).toBe(ONE_LIFE_LINE);
    expect(LANDING_WAYS[2]?.line).toBe(THORNFRAY_LINE);
    expect(LANDING_WAYS[3]?.line).toBe(CLASSIC_LINE);
    expect(LANDING_WAYS[4]?.line).toMatch(/never rated/);
    expect(CLASSIC_LINE).toMatch(/Star Orchard/);
  });

  it('mounts the hero shortcuts once and asks for no star', () => {
    const landing = readFileSync(path.join(ROOT, 'src/ui/landing.ts'), 'utf8');
    const count = (needle: string): number => landing.split(needle).length - 1;
    expect(count('heroButtons(play)')).toBe(1);
    expect(landing).not.toMatch(/star on github/i);
    expect(count('buildRepoLink(')).toBe(1);
    expect(landing).toContain("outward('GitHub', REPO,");
    expect(landing).not.toMatch(/finish\(\{ kind: 'guest' \}\)/);
  });

  it('has no offline practice link: visitors play online (ADR 0027)', () => {
    // The practice match stays for accounts on the home's tile, and the
    // boot still falls back to it when no Guest can be opened; the landing
    // offers it nowhere.
    const landing = readFileSync(path.join(ROOT, 'src/ui/landing.ts'), 'utf8');
    const modes = readFileSync(path.join(ROOT, 'src/ui/landing_modes.ts'), 'utf8');
    expect(landing).not.toContain('PRACTICE_ALONE');
    expect(modes).not.toContain('PRACTICE_ALONE');
    expect(landing).not.toMatch(/kind: 'offline'/);
    expect(landing).not.toMatch(/practice alone/i);
  });
});

// Only the element operations the two menus need. Node dispatches the real
// click listeners without starting the game or loading a browser.
class MenuElement extends EventTarget {
  constructor(readonly tagName: string) {
    super();
  }
  dataset: Record<string, string> = {};
  children: MenuElement[] = [];
  parentElement?: MenuElement;
  private text = '';
  onclick?: () => void;
  private attrs = new Map<string, string>();

  get textContent(): string {
    return this.text + this.children.map((c) => c.textContent).join('');
  }
  set textContent(value: string) {
    this.text = value;
    this.children = [];
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value);
  }
  getAttribute(name: string) {
    return this.attrs.get(name) ?? null;
  }
  append(...items: (MenuElement | string)[]) {
    for (const item of items) {
      if (typeof item === 'string') this.text += item;
      else {
        item.parentElement = this;
        this.children.push(item);
      }
    }
  }
  prepend(item: MenuElement) {
    item.parentElement = this;
    this.children.unshift(item);
  }
  getElementsByTagName(tag: string): MenuElement[] {
    return this.children.flatMap((c) => (c.tagName === tag ? [c] : c.getElementsByTagName(tag)));
  }
  click() {
    this.onclick?.();
    this.dispatchEvent(new Event('click'));
  }
}

describe('the game mode buttons', () => {
  beforeEach(() => {
    vi.stubGlobal('document', {
      createElement: (tag: string) => new MenuElement(tag),
      createElementNS: (_ns: string, tag: string) => new MenuElement(tag),
    });
  });
  afterEach(() => {
    clearSoloReturn();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function visitor(meetup?: HTMLElement) {
    const play = vi.fn((door: LandingDoor) => guestLoop(door.play));
    const live = document.createElement('span');
    const code = document.createElement('form');
    const grid = mapChoices(play, document.createElement('span'), live, code, meetup);
    return { play, live, code, grid };
  }

  const dain: RoyaleEntry = { championId: 'dain', skin: 1, sigils: ['mend', 'riftstep'] };
  function respawn(grid: HTMLElement) {
    return Array.from(grid.getElementsByTagName('button')).find(
      (b) => b.dataset.royale === 'respawn',
    )!;
  }

  it('retries a substitute only on Solo, preserving the saved choice until edited', () => {
    rememberSoloReturn(dain);
    const saved = { ...dain, championId: 'vesk', skin: 0 };
    const team = { ...saved, crew: 3 as const };
    expect(retryForPick('one_life', true, false, false, saved)).toBeNull();
    expect(retryForPick('respawn', true, true, false, saved)).toBeNull();
    expect(retryForPick('respawn', true, false, true, saved)).toBeNull();
    expect(retryForPick('respawn', false, false, false, team)).toBeNull();
    expect(retryForPick('respawn', true, false, false, team)).toEqual(dain);
    const retry = retryForPick('respawn', false, false, false, saved);
    expect(retry).toEqual(dain);
    expect(acceptedSoloRetry(retry, dain)).toBe(true);
    expect(acceptedSoloRetry(null, dain)).toBe(false);
    expect(acceptedSoloRetry(retry, { ...dain, crew: 5 })).toBe(false);
    expect(acceptedSoloRetry(retry, { ...dain, skin: 0 })).toBe(false);
    expect(acceptedSoloRetry(retry, { ...dain, sigils: ['riftstep', 'mend'] })).toBe(false);
    expect(acceptedSoloRetry(retry, saved)).toBe(false);
  });

  it('keeps only a copy of the actual Solo loadout and discards invalid replacements', () => {
    const seat = { ...structuredClone(dain), inviteKey: 'ignored' };
    rememberSoloReturn(seat);
    seat.sigils[0] = 'sear';
    const opened = soloReturnPick()!;
    expect(opened).toEqual(dain);
    opened.skin = 2;
    opened.sigils[1] = 'zephyr';
    expect(soloReturnPick()).toEqual(dain);
    const invalid: Partial<RoyaleEntry>[] = [
      { crew: 3 },
      { championId: 'constructor' },
      { skin: -1 },
      { skin: 0.1 },
      { skin: 99 },
      { sigils: ['mend', 'mend'] },
      { sigils: ['mend', 'toString'] },
    ];
    for (const change of invalid) {
      rememberSoloReturn(dain);
      rememberSoloReturn({ ...dain, ...change });
      expect(soloReturnPick()).toBeNull();
    }
  });

  it('offers the seated champion’s next point on both menus without changing any door', () => {
    vi.spyOn(settings, 'getSettings').mockReturnValue({
      ...settings.DEFAULT_SETTINGS,
      royalePick: { ...dain, championId: 'ashvyn' },
    });
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (key === 'col.solo.dain' ? '1' : null),
      setItem,
    });
    rememberSoloReturn(dain);
    const { grid, play } = visitor();
    const { royale, playBtn } = heroButtons(play);
    const pick = vi.fn();
    const home = buildPlayTiles(vi.fn(), pick, document.createElement('div'));
    expect(royale.textContent).toBe('Battle Royale Dain · Aim for 2');
    expect(royale.getAttribute('aria-description')).toMatch(/Respawn.*Solo/);
    expect(playBtn.textContent).toBe('Play 5v5');
    for (const button of [royale, respawn(grid), respawn(home)]) {
      expect(button.getElementsByTagName('small')[0]?.textContent).toBe('Dain · Aim for 2');
      button.click();
    }
    playBtn.click();
    expect(play.mock.results.map((r) => r.value)).toEqual([
      { loop: 'royale', variant: 'respawn', solo: true },
      { loop: 'royale', variant: 'respawn', solo: true },
      { loop: 'queue' },
    ]);
    expect(pick.mock.calls).toEqual([['respawn']]);
    expect(soloReturnPick()).toEqual(dain);
    clearSoloReturn();
    expect(respawn(visitor().grid).textContent).toBe('RespawnBack in 5 seconds');
    expect(heroButtons(play).royale.textContent).toBe('Battle Royale');
    expect(setItem).not.toHaveBeenCalled();
  });

  it('surfaces an existing practice target on a fresh page without claiming a held seat', () => {
    const saved = vi.spyOn(settings, 'getSettings').mockReturnValue({
      ...settings.DEFAULT_SETTINGS,
      royalePick: dain,
    });
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (key === 'col.solo.dain' ? '3' : null),
      setItem,
    });
    clearSoloReturn();
    const { grid, play } = visitor();
    const home = () => buildPlayTiles(vi.fn(), vi.fn(), document.createElement('div'));
    for (const button of [heroButtons(play).royale, respawn(grid), respawn(home())]) {
      expect(button.textContent).toContain('Dain · Aim for 4');
      expect(button.textContent).not.toContain('Resume');
    }
    saved.mockReturnValue({ ...settings.DEFAULT_SETTINGS, royalePick: { ...dain, crew: 3 } });
    expect(respawn(home()).textContent).toBe('RespawnBack in 5 seconds');
    expect(heroButtons(play).royale.textContent).toContain('Dain · Aim for 4');
    saved.mockReturnValue({
      ...settings.DEFAULT_SETTINGS,
      royalePick: { ...dain, championId: 'ashvyn' },
    });
    expect(heroButtons(play).royale.textContent).toBe('Battle Royale');
    expect(soloReturnPick()).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
  });

  it.each([3, 5] as const)(
    'leaves a remembered crew of %i alone when storage is denied',
    (crew) => {
      vi.spyOn(settings, 'getSettings').mockReturnValue({
        ...settings.DEFAULT_SETTINGS,
        royalePick: { ...dain, crew },
      });
      vi.stubGlobal('localStorage', {
        getItem: () => {
          throw new Error('Storage unavailable');
        },
      });
      rememberSoloReturn(dain);
      const pick = vi.fn();
      const home = buildPlayTiles(vi.fn(), pick, document.createElement('div'));
      expect(respawn(home).textContent).toBe('RespawnBack in 5 seconds');
      respawn(home).click();
      expect(pick.mock.calls).toEqual([['respawn']]);
      const { grid, play } = visitor();
      expect(respawn(grid).textContent).toContain('Dain · Try again');
      expect(heroButtons(play).royale.textContent).toContain('Dain · Try again');
    },
  );

  it.each(['landing', 'home'])('offers the same optional Rush under the %s modes', (page) => {
    const at = Date.UTC(2026, 11, 21, 17);
    const rush = {
      mode: 'respawn',
      title: 'Battle Royale Rush',
      at,
      earned: false,
      badge: 'Skyrider',
    } as const;
    const now = vi.spyOn(Date, 'now').mockReturnValue(at - 1);
    const save = vi.fn();
    const enter = vi.fn();
    const meetup = soloMeetupView(save, enter);
    const grid =
      page === 'landing'
        ? visitor(meetup.root).grid
        : buildPlayTiles(vi.fn(), vi.fn(), document.createElement('div'), meetup.root);
    const buttons = Array.from(grid.getElementsByTagName('button'));
    const calendar = buttons.find((b) => b.textContent === 'Calendar')!;
    const solo = buttons.find((b) => b.textContent === 'Play Solo')!;
    expect(buttons.indexOf(calendar)).toBeGreaterThan(
      buttons.findIndex((b) => b.dataset.royale === 'thornfray'),
    );
    expect(meetup.root.hidden).toBe(true);
    meetup.tick([rush]);
    expect(meetup.root.hidden).toBe(false);
    expect(solo.hidden).toBe(true);
    expect(meetup.root.textContent).toContain('Bots fill open spots');
    calendar.click();
    expect(save).toHaveBeenCalledWith(rush);
    expect(enter).not.toHaveBeenCalled();
    // The slot changes between paint and pointer release.
    now.mockReturnValue(at);
    calendar.click();
    expect(enter).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
    expect(calendar.hidden).toBe(true);
    expect(solo.hidden).toBe(false);
    solo.click();
    expect(enter).toHaveBeenCalledTimes(1);
    now.mockReturnValue(at + 600000);
    meetup.tick();
    expect(meetup.root.textContent).toContain('50 min left');
    now.mockReturnValue(at + 3600000);
    solo.click();
    expect(enter).toHaveBeenCalledTimes(1);
    expect(meetup.root.hidden).toBe(true);
    meetup.tick([{ ...rush, at: at + 86400000 }]);
    expect(meetup.root.hidden).toBe(false);
    expect(calendar.hidden).toBe(false);
    meetup.tick([]);
    expect(meetup.root.hidden).toBe(true);
  });

  it('takes the Battle Royale shortcut and the Respawn tile to the same Solo pick', () => {
    const { grid, play } = visitor();
    const { royale, playBtn } = heroButtons(play);
    expect(royale.textContent).toBe('Battle Royale');
    expect(royale.getAttribute('aria-description')).toMatch(/Respawn.*Wanderseed.*Solo/);
    expect(playBtn.textContent).toBe('Play 5v5');
    expect(playBtn.getAttribute('aria-description')).toBe(HERO_RANKED_LINE);
    expect(HERO_RANKED_LINE).toMatch(/ranked.*ladder.*no account/i);
    royale.click();
    const buttons = Array.from(grid.getElementsByTagName('button'));
    for (const id of ['respawn', 'one_life', 'thornfray']) {
      const button = buttons.find((b) => b.dataset.way === id)!;
      expect(button.type).toBe('button');
      button.click();
    }
    playBtn.click();
    expect(play.mock.results.map((r) => r.value)).toEqual([
      { loop: 'royale', variant: 'respawn', solo: true },
      { loop: 'royale', variant: 'respawn', solo: true },
      { loop: 'royale', variant: 'one_life', solo: false },
      { loop: 'thornfray' },
      { loop: 'queue' },
    ]);
  });

  it('offers the same three named modes and icons on the signed-in home', () => {
    const pick = vi.fn();
    const home = buildPlayTiles(vi.fn(), pick, document.createElement('div'));
    for (const grid of [visitor().grid, home]) {
      const buttons = Array.from(grid.getElementsByTagName('button')).filter(
        (b) => b.dataset.royale,
      );
      expect(buttons.map((b) => b.textContent)).toEqual([
        'RespawnBack in 5 seconds',
        'One lifeLast alive wins',
        'Thornfray8 players · 6 rounds',
      ]);
      const paths = buttons.map((b) => b.getElementsByTagName('path')[0]?.getAttribute('d'));
      expect(paths).toEqual([emblems.respawn, emblems.one_life, emblems.thornfray]);
      if (grid === home) {
        for (const button of buttons) button.click();
      }
    }
    expect(pick.mock.calls).toEqual([['respawn'], ['one_life'], ['thornfray']]);
  });

  it('keeps the live count on Thornfray and the lobby form beside its own button', () => {
    const { grid, live, code } = visitor();
    const buttons = Array.from(grid.getElementsByTagName('button'));
    expect(live.parentElement?.dataset.royale).toBe('thornfray');
    expect(code.parentElement).toBe(buttons.find((b) => b.dataset.way === 'lobby')?.parentElement);
    const landing = readFileSync(path.join(ROOT, 'src/ui/landing.ts'), 'utf8');
    expect(landing).toMatch(/\.pg-code-field[^}]*font-size: 16px/);
    expect(landing).toContain('mountPresence(presence, thornfrayLive, compactPresence)');
    const style = readFileSync(path.join(ROOT, 'src/ui/map_cards.css'), 'utf8');
    expect(style).toContain('.pg-way-live:not([hidden])');
  });
});

describe('what the landing says at once (ADR 0027)', () => {
  // Said once, in the hero: the Play now card and the ladder each said it
  // again in their own words, until the page read as one promise three
  // times (the maintainer, 2026-10-02).
  it('says no account and the ladder from the first match once, in the hero', () => {
    const said = [
      HERO_RANKED_LINE,
      PLAY_NOW_CALL,
      ...LANDING_WAYS.map((w) => w.line),
      ACCOUNT_LINE,
      LADDER_HEADING,
      JOIN_CALL,
      ladderLead({ total: 21 }),
    ];
    const times = (re: RegExp): number => said.filter((s) => re.test(s)).length;
    expect(times(/no account/i)).toBe(1);
    expect(times(/every match/i)).toBe(1);
    expect(times(/install/i)).toBe(0);
  });

  it('says an account keeps the points on every device and opens the rest', () => {
    expect(ACCOUNT_LINE).toMatch(/points on every device/i);
    for (const mode of ['ranked', 'bots', 'forge']) {
      expect(ACCOUNT_LINE.toLowerCase()).toContain(mode);
    }
  });
});

describe('the account card, by who reads it (ADR 0033)', () => {
  const fresh: LandingOwn = {
    name: 'Wanderer 0421',
    named: false,
    account: false,
    rank: null,
    points: 0,
    level: { level: 1, from: 0, to: 50 },
    best: 0,
    above: null,
    since: Date.UTC(2026, 9, 6),
  };

  it('makes the plain offer with no answer, and to a Guest holding nothing yet', () => {
    const plain = { title: 'Create a free account', line: ACCOUNT_LINE };
    expect(accountCardWords(null)).toEqual(plain);
    expect(accountCardWords(fresh)).toEqual(plain);
    expect(ACCOUNT_LINE).toBe(
      'It keeps your points on every device, and opens ranked, bots and the Forge.',
    );
  });

  it('offers to keep what a Guest holds once it holds something', () => {
    const keep = {
      title: 'Keep it on every device',
      line:
        'A free account carries your points, your level and your best to every device behind ' +
        'a password, and opens ranked, bots and the Forge.',
    };
    expect(accountCardWords({ ...fresh, rank: 31, points: 85 })).toEqual(keep);
    expect(accountCardWords({ ...fresh, name: 'Thornwick', named: true })).toEqual(keep);
  });

  it('offers nothing to an account', () => {
    expect(accountCardWords({ ...fresh, name: 'Marrow', named: true, account: true })).toBeNull();
  });
});
