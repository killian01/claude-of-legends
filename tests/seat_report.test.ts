// The seat report (server/seat_report.ts, PRIVACY.md): what one line says
// about a seat a person held online, how a live match counts it (orders,
// the first one, the walk, the load, the points, the first moments, the
// frame rate), and that nothing in it names anybody.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { freshStats, Match, noteMoments, WALK_STEP_MAX } from '../server/match';
import {
  browserOf,
  buildSeatReport,
  clearSeatSamples,
  countryOf,
  doorOnWire,
  echoSample,
  fpsOnWire,
  GAP_UNKNOWN,
  gapOnWire,
  isMobileAgent,
  median,
  qualityOnWire,
  SEAT_REPORT_VERSION,
  STILL_MS,
  seeQuality,
  systemOf,
} from '../server/seat_report';
import { QUALITY_KEY } from '../src/game/quality_memory';
import { stepOnWire } from '../src/net/protocol';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function duel(): { match: Match; aliceId: number } {
  const match = new Match(5, [
    { clientId: 1, name: 'alice', team: 0, championId: 'korrath', sigils: ['riftstep', 'mend'] },
    { clientId: 2, name: 'bob', team: 1, championId: 'fenn', sigils: ['zephyr', 'sear'] },
  ]);
  return { match, aliceId: match.players.get(1)!.unitId };
}

describe('the seat report', () => {
  it('reads the country Cloudflare names, and nothing it cannot place', () => {
    expect(countryOf('BR')).toBe('BR');
    expect(countryOf(['US'])).toBe('US');
    expect(countryOf('XX')).toBeNull();
    expect(countryOf('T1')).toBeNull();
    expect(countryOf('fr')).toBeNull();
    expect(countryOf(undefined)).toBeNull();
  });

  it('tells a phone from a computer by what the browser says', () => {
    expect(
      isMobileAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'),
    ).toBe(true);
    expect(isMobileAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36')).toBe(
      true,
    );
    expect(isMobileAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0')).toBe(false);
    expect(isMobileAgent(undefined)).toBe(false);
  });

  it('tells the family of browser and of system, never a version', () => {
    const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
    const webkit = 'AppleWebKit/537.36 (KHTML, like Gecko)';
    const seats: [string, string, string][] = [
      [`${windows}; rv:133.0) Gecko/20100101 Firefox/133.0`, 'firefox', 'windows'],
      [
        'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
        'firefox',
        'linux',
      ],
      [`${windows} ${webkit} Chrome/131.0.0.0 Safari/537.36`, 'chrome', 'windows'],
      [`${windows} ${webkit} Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0`, 'edge', 'windows'],
      [`${windows} ${webkit} Chrome/131.0.0.0 Safari/537.36 OPR/116.0.0.0`, 'opera', 'windows'],
      [
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
        'safari',
        'mac',
      ],
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1',
        'safari',
        'ios',
      ],
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
        'webview',
        'ios',
      ],
      [
        `Mozilla/5.0 (Linux; Android 14; Pixel 8) ${webkit} Chrome/131.0.0.0 Mobile Safari/537.36`,
        'chrome',
        'android',
      ],
      [
        `Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) ${webkit} Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36`,
        'webview',
        'android',
      ],
      [
        `Mozilla/5.0 (Linux; Android 14; SM-S918B) ${webkit} SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36`,
        'samsung',
        'android',
      ],
      [
        'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
        'firefox',
        'android',
      ],
      [
        `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${webkit} Chrome/131.0.0.0 Safari/537.36`,
        'chrome',
        'chromeos',
      ],
    ];
    for (const [agent, browser, system] of seats) {
      expect([agent, browserOf(agent), systemOf(agent)]).toEqual([agent, browser, system]);
    }
    expect(browserOf(undefined)).toBe('other');
    expect(systemOf(['x'])).toBe('other');
    expect(browserOf('curl/8.5.0')).toBe('other');
  });

  it('takes the median and the worst of the round trips', () => {
    expect(median([])).toBeNull();
    expect(median([120, 80, 300])).toBe(120);
    expect(median([100, 200])).toBe(150);
  });

  it('counts a live seat: its orders, the first one, its walk, its load and its points', () => {
    const { match } = duel();
    const p = match.players.get(1)!;
    expect(p.stats.orders).toBe(0);
    for (let i = 0; i < 20; i++) match.tick();
    expect(match.markLoaded(1, 4200)).toBe(match.sim.units.get(p.unitId)!.championId);
    const loadedAt = p.stats.loadedTick;
    expect(match.markLoaded(1, 9000)).toBeNull();
    // Only the first word counts, and the wait it came with.
    expect(p.stats.loadedTick).toBe(loadedAt);
    expect(p.stats.doorMs).toBe(4200);
    const self = match.sim.units.get(p.unitId)!;
    match.handleCommand(1, { t: 'move', x: self.pos.x + 30, z: self.pos.z });
    for (let i = 0; i < 60; i++) match.tick();
    match.handleCommand(1, { t: 'move', x: self.pos.x - 5, z: self.pos.z });
    match.handleCommand(1, { t: 'skill', key: 'Q' });
    // A kind the report does not name counts as other, so a client cannot
    // grow the record with names of its own.
    match.handleCommand(1, { t: 'made_up' } as never);
    expect(p.stats.orders).toBe(4);
    expect(p.stats.kinds).toEqual({ move: 2, skill: 1, other: 1 });
    expect(p.stats.firstOrderTick).toBe(20);
    expect(p.stats.walked).toBeGreaterThan(10);
    match.notePoints(1, 3);
    match.notePoints(1, 10);
    expect(p.stats.points).toBe(13);
    // The first steps the client says it did (src/ui/first_steps.ts), in
    // order and each once, and the guide hidden.
    match.noteStep(1, 'learn');
    match.noteStep(1, 'learn');
    match.noteStep(1, 'off');
    expect(p.stats.steps).toEqual(['learn', 'off']);
    // A seat a bot stood in for and its player took back starts afresh.
    const seat = match.handleDisconnect(1)!;
    match.restorePlayer(9, seat);
    expect(match.players.get(9)?.stats.orders).toBe(0);
    expect(match.players.get(9)?.stats.startTick).toBe(match.sim.tickCount);
  });

  it('leaves a jump out of the walk: a respawn or a blink is not walking', () => {
    const { match } = duel();
    const p = match.players.get(1)!;
    const self = match.sim.units.get(p.unitId)!;
    match.tick();
    self.pos = { x: self.pos.x + WALK_STEP_MAX * 10, z: self.pos.z };
    match.tick();
    expect(p.stats.walked).toBeLessThan(WALK_STEP_MAX);
  });

  it('says it in seconds from the seat, and names nobody', () => {
    const rec = buildSeatReport({
      at: 1000,
      how: 'closed',
      queue: 'public',
      guest: true,
      dropIn: false,
      mobile: false,
      browser: 'chrome',
      system: 'windows',
      country: 'IT',
      stats: {
        startTick: 100,
        loadedTick: 160,
        doorMs: 8460,
        orders: 4,
        kinds: { buy: 1, skill: 2, move: 1 },
        firstOrderTick: 200,
        steps: ['learn', 'last_hit'],
        walked: 41.6,
        lastX: 0,
        lastZ: 0,
        points: 2,
        firstHitTick: 300,
        firstHurtTick: 260,
        firstTakedownTick: null,
        firstDeathTick: 1100,
        firstCacheTick: null,
      },
      tickCount: 1300,
      unit: { level: 2, kills: 0, deaths: 1, assists: 0, cs: 2 },
      pings: [62, 58, 140],
      // The page drew along through all three: the worst trip is the line's.
      gaps: [17, 40, 110],
      fps: [58.2, 31.4, 60],
      quality: [
        { step: 0, lean: 0, ratio: 1.25, w: 1920, h: 1080, shadows: true },
        { step: 3, lean: 0, ratio: 0.75, w: 1152, h: 648, shadows: true },
        { step: 1, lean: 0, ratio: 1, w: 1536, h: 864, shadows: true },
      ].reduce(seeQuality, null),
    });
    expect(rec).toEqual({
      v: SEAT_REPORT_VERSION,
      at: 1000,
      how: 'closed',
      queue: 'public',
      guest: true,
      dropIn: false,
      mobile: false,
      browser: 'chrome',
      system: 'windows',
      country: 'IT',
      heldS: 60,
      matchS: 65,
      loadS: 3,
      firstOrderS: 5,
      orders: 4,
      kinds: { buy: 1, skill: 2, move: 1 },
      steps: ['learn', 'last_hit'],
      walkedM: 42,
      points: 2,
      level: 2,
      kills: 0,
      deaths: 1,
      assists: 0,
      cs: 2,
      pingMs: 62,
      pingMaxMs: 140,
      hitchMs: 110,
      lineMaxMs: 140,
      doorS: 8.5,
      firstHitS: 10,
      firstHurtS: 8,
      firstTakedownS: null,
      diedS: 50,
      firstCacheS: null,
      fps: 58,
      fpsLow: 31,
      step: 1,
      stepDeep: 3,
      lean: 0,
      ratio: 1,
      px: '1536x864',
      shadows: true,
      soft: false,
      graphics: 'auto',
    });
    const none = buildSeatReport({
      at: 0,
      how: 'menu',
      queue: 'lobby',
      guest: false,
      dropIn: true,
      mobile: true,
      browser: 'safari',
      system: 'ios',
      country: null,
      stats: {
        startTick: 0,
        loadedTick: null,
        doorMs: null,
        orders: 0,
        kinds: {},
        firstOrderTick: null,
        steps: [],
        walked: 0,
        lastX: 0,
        lastZ: 0,
        points: 0,
        firstHitTick: null,
        firstHurtTick: null,
        firstTakedownTick: null,
        firstDeathTick: null,
        firstCacheTick: null,
      },
      tickCount: 0,
      unit: null,
      pings: [],
      gaps: [],
      fps: [],
      quality: null,
    });
    expect(none.loadS).toBeNull();
    expect(none.firstOrderS).toBeNull();
    expect(none.pingMs).toBeNull();
    expect(none.hitchMs).toBeNull();
    expect(none.lineMaxMs).toBeNull();
    expect(none.doorS).toBeNull();
    expect(none.fps).toBeNull();
    expect(none.step).toBeNull();
    expect(none.px).toBeNull();
    expect(none.firstHitS).toBeNull();
    expect(rec).not.toHaveProperty('replays');
    for (const key of Object.keys(rec)) expect(key).not.toMatch(/name|account|addr|ip|id$/i);
  });

  it('tells a page that stood still from a line that stalled', () => {
    const seat = (pings: number[], gaps: number[]) =>
      buildSeatReport({
        at: 0,
        how: 'menu',
        queue: 'royale',
        guest: true,
        dropIn: false,
        mobile: false,
        browser: 'firefox',
        system: 'windows',
        country: 'US',
        stats: freshStats(0, 0, 0),
        tickCount: 100,
        unit: null,
        pings,
        gaps,
        fps: [],
        quality: null,
      });
    // A page that froze for three seconds: the worst round trip is the
    // page's, and the line's own worst is an ordinary trip.
    const froze = seat([300, 3200, 310], [16, 2900, 33]);
    expect(froze.pingMaxMs).toBe(3200);
    expect(froze.hitchMs).toBe(2900);
    expect(froze.lineMaxMs).toBe(310);
    // A line that stalled under a page drawing along: the worst is the line's.
    const stalled = seat([300, 3200, 310], [16, 17, 33]);
    expect(stalled.hitchMs).toBe(33);
    expect(stalled.lineMaxMs).toBe(3200);
    // A page that said nothing (hidden, an older page): nothing is claimed.
    const silent = seat([300, 3200], [GAP_UNKNOWN, GAP_UNKNOWN]);
    expect(silent.pingMaxMs).toBe(3200);
    expect(silent.hitchMs).toBeNull();
    expect(silent.lineMaxMs).toBeNull();
    // Every echo across a standstill: the line's worst is not known.
    expect(seat([900], [STILL_MS]).lineMaxMs).toBeNull();
  });

  it('reads what the page says of itself off the wire, or nothing', () => {
    expect(gapOnWire(16.6)).toBe(17);
    expect(gapOnWire(0)).toBe(0);
    expect(gapOnWire(-1)).toBeNull();
    expect(gapOnWire(120_001)).toBeNull();
    expect(gapOnWire('40')).toBeNull();
    expect(gapOnWire(Number.NaN)).toBeNull();
    expect(doorOnWire(8460.4)).toBe(8460);
    expect(doorOnWire(600_001)).toBeNull();
    expect(doorOnWire(undefined)).toBeNull();
    expect(doorOnWire(-5)).toBeNull();
  });

  it("keeps a match's frames and standstill, never a menu's", () => {
    const drawn = { step: 2, lean: 0, ratio: 1, w: 1280, h: 720, shadows: true };
    // A match on screen: the echo tells its frames and how long it stood.
    expect(echoSample(41.5, drawn, 33)).toEqual({ gap: 33, fps: 41.5, quality: drawn });
    // A queue or a champion select names no drawn quality: its frames,
    // drawn at the screen's own rate, are not the seat's.
    expect(echoSample(60, null, 16)).toEqual({ gap: GAP_UNKNOWN, fps: null, quality: null });
    expect(echoSample(60, undefined, 16).fps).toBeNull();
    // A match's echo that says nothing of its frames (the stretch began
    // in a menu, src/game/match_span.ts) still says how finely it draws.
    expect(echoSample(null, drawn, null)).toEqual({
      gap: GAP_UNKNOWN,
      fps: null,
      quality: drawn,
    });
  });

  it("starts a connection's next seat from nothing", () => {
    const drawn = { step: 3, lean: 1, ratio: 1, w: 1280, h: 720, shadows: false };
    const kept = {
      pings: [300, 310],
      gaps: [16, 2900],
      fps: [12, 14],
      quality: seeQuality(null, drawn),
    };
    clearSeatSamples(kept);
    expect(kept).toEqual({ pings: [], gaps: [], fps: [], quality: null });
  });

  it("carries a Thornfray seat's bouts by their replay ids", () => {
    const rec = buildSeatReport({
      at: 0,
      how: 'ended',
      queue: 'thornfray',
      replays: [41, 43, 47],
      guest: true,
      dropIn: false,
      mobile: false,
      browser: 'chrome',
      system: 'windows',
      country: null,
      stats: freshStats(0, 0, 0),
      tickCount: 4000,
      unit: null,
      pings: [],
      gaps: [],
      fps: [],
      quality: null,
    });
    expect(rec).toMatchObject({
      v: SEAT_REPORT_VERSION,
      queue: 'thornfray',
      replays: [41, 43, 47],
      matchS: 200,
    });
    expect(rec).not.toHaveProperty('variant');
  });

  it("notes a seat's first moments once each, champions only", () => {
    // What happened to a seat in its first minutes.
    const stats = freshStats(0, 0, 0);
    const champion = (id: number) => id < 100;
    noteMoments(stats, 7, [{ type: 'damage', sourceId: 7, targetId: 150 }], 10, champion);
    expect(stats.firstHitTick).toBeNull();
    noteMoments(stats, 7, [{ type: 'damage', sourceId: 7, targetId: 8 }], 20, champion);
    noteMoments(stats, 7, [{ type: 'damage', sourceId: 8, targetId: 7 }], 25, champion);
    noteMoments(stats, 7, [{ type: 'damage', sourceId: 7, targetId: 8 }], 30, champion);
    noteMoments(stats, 7, [{ type: 'royale_cache', unitId: 7 }], 40, champion);
    noteMoments(stats, 7, [{ type: 'death', unitId: 8, killerId: 7 }], 50, champion);
    noteMoments(stats, 7, [{ type: 'death', unitId: 7, killerId: 9 }], 60, champion);
    expect(stats.firstHitTick).toBe(20);
    expect(stats.firstHurtTick).toBe(25);
    expect(stats.firstCacheTick).toBe(40);
    expect(stats.firstTakedownTick).toBe(50);
    expect(stats.firstDeathTick).toBe(60);
  });

  it("hears the battle royale's first steps and a frame rate off the wire", () => {
    expect(stepOnWire('br_cache')).toBe('br_cache');
    expect(stepOnWire('br_takedown')).toBe('br_takedown');
    expect(stepOnWire('learn')).toBe('learn');
    expect(stepOnWire('off')).toBe('off');
    expect(stepOnWire('br_nothing')).toBeNull();
    expect(fpsOnWire(58.4)).toBe(58.4);
    expect(fpsOnWire(0)).toBeNull();
    expect(fpsOnWire(5000)).toBeNull();
    expect(fpsOnWire('60')).toBeNull();
    expect(fpsOnWire(Number.NaN)).toBeNull();
  });

  it('hears how finely the page drew off the wire, and nothing more', () => {
    const q = { step: 2, lean: 1, ratio: 0.85, w: 1306, h: 734, shadows: true };
    expect(qualityOnWire(q)).toEqual(q);
    // Only the known fields are kept.
    expect(qualityOnWire({ ...q, gpu: 'Some GPU' })).toEqual(q);
    expect(qualityOnWire(null)).toBeNull();
    expect(qualityOnWire('step 2')).toBeNull();
    expect(qualityOnWire({ ...q, step: -1 })).toBeNull();
    expect(qualityOnWire({ ...q, step: 1.5 })).toBeNull();
    expect(qualityOnWire({ ...q, lean: 9 })).toBeNull();
    expect(qualityOnWire({ ...q, ratio: 0 })).toBeNull();
    expect(qualityOnWire({ ...q, ratio: Number.NaN })).toBeNull();
    expect(qualityOnWire({ ...q, w: 0 })).toBeNull();
    expect(qualityOnWire({ ...q, h: 99999 })).toBeNull();
    expect(qualityOnWire({ ...q, shadows: 'yes' })).toBeNull();
    // A browser drawing in software and the player's own choice are kept
    // when said, and nothing else is read into them.
    expect(qualityOnWire({ ...q, soft: true, set: 'low' })).toEqual({
      ...q,
      soft: true,
      set: 'low',
    });
    expect(qualityOnWire({ ...q, soft: 'yes', set: 'ultra' })).toEqual(q);
  });

  it('says whether the page drew in software and what graphics the player chose', () => {
    const drew = (extra: object) =>
      buildSeatReport({
        at: 0,
        how: 'menu',
        queue: 'royale',
        guest: true,
        dropIn: true,
        mobile: false,
        browser: 'chrome',
        system: 'windows',
        country: null,
        stats: freshStats(0, 0, 0),
        tickCount: 400,
        unit: null,
        pings: [],
        gaps: [],
        fps: [],
        quality: seeQuality(null, {
          step: 5,
          lean: 2,
          ratio: 0.75,
          w: 960,
          h: 540,
          shadows: false,
          ...extra,
        }),
      });
    expect(drew({ soft: true })).toMatchObject({ soft: true, graphics: 'auto' });
    expect(drew({ set: 'low' })).toMatchObject({ soft: false, graphics: 'low' });
    expect(drew({})).toMatchObject({ soft: false, graphics: 'auto' });
  });

  it('keeps the deepest step of the whole seat, past the last echoes', () => {
    // Three steps down in the first minute, then half an hour of echoes
    // back at the top: the deepest is still three.
    const at = (step: number) => ({ step, lean: 0, ratio: 1, w: 1, h: 1, shadows: true });
    let seen = seeQuality(null, at(0));
    seen = seeQuality(seen, at(3));
    for (let i = 0; i < 360; i++) seen = seeQuality(seen, at(i < 10 ? 1 : 0));
    expect(seen).toEqual({ last: at(0), deepest: 3 });
  });

  it('is named in the privacy notice, file and module alike', () => {
    const page = readFileSync(path.join(ROOT, 'PRIVACY.md'), 'utf8');
    expect(page).toContain('`seats.jsonl`');
    expect(page).toContain('`server/seat_report.ts`');
    expect(page).toContain('`scripts/seat_report.mjs`');
    // And what the browser keeps of how it draws, which it never sends.
    expect(page).toContain(`\`${QUALITY_KEY}\``);
    expect(page).toContain('`src/game/quality_memory.ts`');
  });
});
