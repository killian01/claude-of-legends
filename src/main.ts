// Client entry: home menu, then either the offline practice sim or the
// online flow (queue or lobby, champion select, then the mirror world fed by
// server snapshots). Both paths run the exact same presentation over IWorld,
// and both come BACK: every exit routes through src/game/flow on the same
// page. No reload between matches; the menu and a rematch are one click.
//
// Every screen that opens over another is a layer of the navigation
// (src/game/nav.ts, ADR 0020): the browser's Back closes it rather than
// leaving the site, and a match is guarded, so Back opens the pause menu
// and closing the tab asks first.

import { versioned } from './game/asset_version';
import { aimsFrom, attacksFrom, crescentShotsFrom } from './game/attack_notes';
import {
  type CastNote,
  type KillNote,
  type Presentation,
  startPresentation,
  type WorldNotes,
} from './game/boot';
import { creatureNowFrom, riseCreatureNow } from './game/creature_now';
import { measureMovement } from './game/cursor_lock';
import { DoorClock } from './game/door_clock';
import { pageYield } from './game/draw_yield';
import { drawnQuality } from './game/drawn_quality';
import { FIRST_FRAME_WAIT_MS, untilDrawn } from './game/first_frame';
import { nextStep, type OnlineEnd, type PostMatchAction } from './game/flow';
import { registerForgedAssets } from './game/forged_visuals';
import { frameRate, longestGap, watchFrames } from './game/frame_rate';
import { requestGameFullscreen } from './game/fullscreen';
import { guestLoop } from './game/guest_route';
import { normalizeJoinCode, parseJoinCode } from './game/invite';
import {
  forgetLobby,
  readLobby,
  rememberLobby,
  tabStore,
  takePendingJoin,
} from './game/lobby_memory';
import { makeWarmup, readLineHints } from './game/map_warmup';
import { onlineLineup, practiceLineup } from './game/match_lineup';
import { MatchSpan } from './game/match_span';
import { CHAMPION_GRACE_MS, ROYALE_GRACE_MS, withinGrace } from './game/model_grace';
import { warmModelFiles } from './game/model_warmup';
import { appNav, installNav, sectionFromHash } from './game/nav';
import { makePictureCheck, NO_PICTURE_BODY, NO_PICTURE_TITLE } from './game/picture_check';
import { loadPlanetRecords, planetWalk } from './game/planet_records';
import type { PracticeBots } from './game/practice_bots';
import { advancePracticeClock, type PracticeClock, practiceHeld } from './game/practice_clock';
import { practiceSeed } from './game/practice_seed';
import { reenterAsAccount } from './game/reentry';
import { ReplayCursor } from './game/replay_cursor';
import type { ReplayMark } from './game/replay_marks';
import { followedSeat } from './game/replay_seat';
import type { ReplayWorkerIn, ReplayWorkerOut } from './game/replay_worker';
import { ReplayWorld } from './game/replay_world';
import { RoyaleRun, royaleNext } from './game/royale_flow';
import { getSettings, updateSettings } from './game/settings';
import { parseSoloInvite } from './game/solo_invite';
import {
  acceptedSoloRetry,
  clearSoloReturn,
  rememberSoloReturn,
  retryForPick,
} from './game/solo_return';
import { SoloScore } from './game/solo_score';
import { type SpectatorView, startSpectator } from './game/spectate';
import {
  type LoadedOrchard,
  loadStarOrchardModel,
  loadStarOrchardTerrain,
  prefetchStarOrchard,
} from './game/star_orchard';
import { loadStarOrchard } from './game/star_orchard_records';
import { swapsFrom } from './game/swap_notes';
import { roundArrival, type ThornfrayNext, thornfrayNext } from './game/thornfray_flow';
import { voidmaulSlamsFrom } from './game/voidmaul_slam_notes';
import { wornNext } from './game/wear_next';
import { buildIdFromMeta, startBuildWatch } from './net/build_watch';
import { ClientWorld, type PlanetWalk } from './net/client_world';
import { type HitNote, personalCombat } from './net/combat_notes';
import type { FrayResult, FrayStart } from './net/fray_wire';
import { openGuest } from './net/guest';
import { pacedSnaps, pageClock } from './net/paced_snaps';
import { buildPracticeReport, sendPracticeReport } from './net/practice_report';
import {
  SOLO_HOST_PROTOCOL,
  SOLO_INVITE_BUSY,
  SOLO_INVITE_PROTOCOL,
  SOLO_RESUME_GONE,
  SOLO_RESUME_PROTOCOL,
  type SoloResume,
} from './net/progress';
import type { ClientMsg, ForgedMatchAssets, ServerMsg } from './net/protocol';
import {
  applyReplayEvent,
  buildRecordSim,
  expectedCheck,
  orchardSim,
  type ReplayEvent,
  type ReplayRecord,
  replayPlayable,
  restorePolicies,
} from './net/replay';
import {
  hostSoloMsg,
  isRoyaleResult,
  royaleKill,
  royaleNotes,
  startRoyale,
} from './net/royale_client';
import { REDIAL_ANSWER_MS, REDIAL_DELAYS_MS, redialDelay, sayLeave } from './net/royale_redial';
import type { RoyaleResult } from './net/royale_wire';
import { snowsOn } from './net/snow_days';
import { type SeatRules, type SoloSession, soloSession } from './net/solo_session';
import { SoloTransfer } from './net/solo_transfer';
import {
  installStats,
  type MatchEndReporter,
  matchEndOnce,
  matchEndReporter,
  STAYED_MS,
  trackAgain,
  trackStart,
  trackStep,
} from './net/stats';
import {
  boutStartOf,
  isThornfrayGather,
  thornfrayOpenMsgs,
  thornfrayResultOf,
  thornfrayStartMsg,
} from './net/thornfray_client';
import {
  championAssetsStarted,
  whenChampionModelsReady,
  whenChampionReady,
} from './render/champions';
import { championWarmFiles } from './render/champions/warm_files';
import { loadPlanetTerrain, prefetchPlanet } from './render/planet_terrain';
import type { RenderTerrain } from './render/terrain';
import { installVersionedLoading } from './render/versioned_loading';
import { attachBot } from './sim/content/bots';
import type { HouseSeat } from './sim/content/bots/house';
import { houseSigils } from './sim/content/bots/house_sigils';
import { type FrayGame, type FrayGameId, frayGameOf } from './sim/content/bouts/games';
import { CHAMPION_LIST } from './sim/content/champions';
import { contentFingerprint } from './sim/content/fingerprint';
import type { GameMap } from './sim/content/map';
import { assemblePlanet } from './sim/content/planet';
import { SIGIL_LIST } from './sim/content/sigils';
import { SKINS } from './sim/content/skins';
import type { StarOrchard } from './sim/content/star_orchard';
import type { ForgedChampionDef } from './sim/forge/forged_def';
import type { LanePreference } from './sim/playbook/types';
import { planetGameMap } from './sim/royale/planet_map';
import type { RoyaleVariant } from './sim/royale/types';
import type { Sim } from './sim/sim';
import { ULT_RANK_LEVELS } from './sim/stats';
import { TerrainNavGrid } from './sim/terrain_nav';
import { DT, type TeamId } from './sim/types';
import { type AuthedAccount, currentAccount } from './ui/auth';
import { warmChampionArt } from './ui/champion_art';
import { seatNotice } from './ui/champion_goal';
import { buildCoachBar, type CoachBar } from './ui/coach_bar';
import { type CollectionState, loadCollection } from './ui/collection';
import { takeDiscordResult } from './ui/discord_entry';
import { takeConfirmResult } from './ui/email_status';
import { showFrayChoice } from './ui/fray_choice';
import { HOME_SECTION_KEYS, type HomeChoice, showHome } from './ui/home_screen';
import { showLanding } from './ui/landing';
import type { LandingPlay } from './ui/landing_modes';
import {
  GUEST_NO_ANSWER,
  LOBBY_BACK_TO,
  LOBBY_DISCONNECTED,
  LOBBY_GONE_ERROR,
  lobbyClosedWords,
  lobbyVerdict,
  sessionBackAction,
} from './ui/lobby_view';
import { showLineup } from './ui/match_lineup';
import {
  type BotPick,
  type CommunityPick,
  el,
  type ForgedPick,
  type LobbyController,
  type QueueController,
  type SelectController,
  screen,
  showLobby,
  showNotice,
  showQueue,
  showSelect,
} from './ui/menu';
import { pendingResetToken, showPasswordReset } from './ui/password_reset';
import { showReloadNotice } from './ui/reload_notice';
import { buildReplayBar, type ReplayBar } from './ui/replay_bar';
import { replayRefusal } from './ui/replay_notice';
import { showRoyaleJoining, showRoyalePick } from './ui/royale_pick';
import {
  DEFAULT_SIGILS,
  FIRST_ROYALE_CHAMPION,
  initialPick,
  type RoyalePick,
  withCrew,
} from './ui/royale_pick_rules';
import { respawnTally, scoreToBeat } from './ui/royale_result';
import { seatLine } from './ui/seat_lines';
import { type SoloAgainControl, soloAgain } from './ui/solo_again';
import { showThornfrayGathering } from './ui/thornfray_gather';
import { attachTurnAsk } from './ui/turn_ask';
import type { IWorld } from './world_api';

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('missing #app root element');
const container = app;

// The page reloads itself on a new build (src/net/build_watch.ts). Its
// own bundle is this module's URL, which is the entry chunk in a build and
// the source file under Vite, where the id is null and nothing reloads.
const buildWatch = startBuildWatch({
  own: buildIdFromMeta(document),
  fetchBuild: () =>
    fetch('/api/public/build')
      .then((r) => (r.ok ? (r.json() as Promise<{ build?: unknown }>) : null))
      .then((info) => (typeof info?.build === 'string' ? info.build : null))
      .catch(() => null),
  onNew: () => showReloadNotice(container),
  everyMs: 60_000,
});
window.addEventListener('focus', () => buildWatch.poke());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') buildWatch.poke();
});

function registerForgedFromMatch(assets: Record<string, ForgedMatchAssets> | undefined): void {
  for (const [id, a] of Object.entries(assets ?? {})) registerForgedAssets(id, a);
}

type SelectUpdate = Extract<ServerMsg, { t: 'select_update' }>;

interface OfflinePick {
  championId: string;
  sigils: [string, string];
  skin: number;
  // The lane chosen at select (ADR 0026); absent for a Forge test drive,
  // which goes through no select: the home lane, as the sim deals it.
  lane?: LanePreference;
  // A Forge test drive: the draft to register in the offline sim before
  // picking it (the stylized figure carries the render).
  forged?: ForgedChampionDef;
  // Who the opponents' lane seats play (src/game/practice_bots.ts): the
  // choice locked in at select; Normal for a Forge test drive.
  bots: PracticeBots;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// The map, records and terrain (ADR 0021), then the champion models, behind
// a card that says how far along they are; null when the map could not be
// had, after the notice that says why. The records are cached for the
// page, the model is downloaded once and the champions are usually in by
// the end of select, so the card is brief on every match but the first.
// A match is shown once the map is in and the models have landed, or had
// a short grace to: only a line too slow for them shows the procedural
// figure, and only until each model lands. forgedIds: the forged
// champions this match brought, waited on beside the roster's.
// The card stays over the match until its first picture: `lift` takes it
// away then, or at once when nothing is going to be drawn.
interface CoveredOrchard extends LoadedOrchard {
  lift(drawn?: Promise<unknown>): void;
}

async function loadOrchard(
  viewerTeam: TeamId,
  forgedIds: readonly string[] = [],
  decorate?: (card: HTMLElement) => void,
): Promise<CoveredOrchard | null> {
  const { root, card } = screen(container);
  const line = el('p', 'menu-sub', 'Loading the terrain');
  // The terrain is most of the wait, the champions the rest.
  const bar = el('div', 'menu-progress');
  const fill = el('i', '');
  bar.appendChild(fill);
  const showDone = (fraction: number): void => {
    fill.style.width = `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
  };
  card.append(el('h1', 'menu-title', 'Star Orchard'), line, bar);
  decorate?.(card);
  // A phone held upright is asked to turn while it waits, not once the
  // match has opened behind the wall (ui/turn_ask.ts).
  const stopTurnAsk = attachTurnAsk(card);
  try {
    const orchard = await loadStarOrchard();
    const terrain = await loadStarOrchardTerrain(
      orchard,
      (fraction) => {
        line.textContent =
          fraction >= 1
            ? 'Preparing the scenery'
            : `Loading the terrain: ${Math.round(fraction * 100)}%`;
        showDone(fraction * 0.75);
      },
      viewerTeam,
    );
    // The champions get a short grace once the map is in (game/
    // model_grace.ts): any still coming then stand in as the figure and
    // take their model when it lands, so a slow line opens its match.
    await withinGrace(
      whenChampionModelsReady(forgedIds, (loaded, total) => {
        line.textContent = `Loading the champions: ${loaded} / ${total}`;
        showDone(0.75 + 0.25 * (total > 0 ? loaded / total : 1));
      }),
      CHAMPION_GRACE_MS,
      {
        set: (fn, ms) => window.setTimeout(fn, ms),
        clear: (h) => window.clearTimeout(h as number),
      },
    );
    showDone(1);
    root.classList.add('menu-over');
    const lift = (drawn: Promise<unknown> = Promise.resolve()): void => {
      void untilDrawn(drawn, FIRST_FRAME_WAIT_MS, (run, ms) => {
        const id = window.setTimeout(run, ms);
        return () => window.clearTimeout(id);
      }).then(() => root.remove());
    };
    return { orchard, terrain, lift };
  } catch (err) {
    stopTurnAsk();
    root.remove();
    await showNotice(
      container,
      'Star Orchard unavailable',
      `The map could not be loaded: ${errorText(err)}`,
    );
    return null;
  } finally {
    stopTurnAsk();
  }
}

// The map's records alone, for a host that needs them before it can show a
// card (the online session, whose queue screen is up); null after the
// notice.
async function loadOrchardRecords(): Promise<StarOrchard | null> {
  try {
    return await loadStarOrchard();
  } catch (err) {
    await showNotice(
      container,
      'Star Orchard unavailable',
      `The map could not be loaded: ${errorText(err)}`,
    );
    return null;
  }
}

// The grounds start downloading a few seconds after the landing or the
// home shows (game/map_warmup.ts): the planet first, a tenth of the Star
// Orchard's weight and the ground of the battle royale, then the Orchard,
// so a first 5v5 waits less for it after its select; the play paths below
// still ask for theirs themselves. Once both are in, the champion models
// and spell effects follow one file at a time (game/model_warmup.ts),
// never many at once: those would hold up the queue's and the select's
// own requests.
const warmMap = makeWarmup({
  setTimer: (fn, ms) => window.setTimeout(fn, ms),
  start: () => {
    void prefetchPlanet()
      .then(() => prefetchStarOrchard())
      .then(() =>
        warmModelFiles(championWarmFiles(), {
          fetchOne: (url) =>
            fetch(versioned(url), { priority: 'low' }).then((res) => res.arrayBuffer()),
          taken: championAssetsStarted,
        }),
      );
  },
});

// The practice match draws the same wall as the rest of the game (ADR
// 0018). It runs offline and may run with no account at all, so it asks
// the server what is open: signed in, the account's collection; signed
// out, what a fresh account would hold. Practice was the one place the
// whole roster stood open, which read as the wall being a punishment for
// signing up rather than a thing to climb.
// Resolves null when the select is left without a pick: its Back, or the
// browser's.
async function pickForPractice(): Promise<OfflinePick | null> {
  // The map downloads while the player picks, as the online queue has it
  // do: a pick takes long enough (8 s at the median) to hide most of it,
  // where it used to start only at lock-in.
  void prefetchStarOrchard();
  const collection = await loadCollection();
  return new Promise((resolve) => {
    const leave = (): void => {
      picker.remove();
      frame.closed();
      resolve(null);
    };
    const picker = showSelect(container, {
      roster: null,
      self: null,
      team: 0,
      deadline: null,
      onLock: ({ championId, sigils, skin, lane, practiceBots }) => {
        // Inside the lock-in click gesture, so the browser grants it.
        requestGameFullscreen();
        picker.remove();
        frame.closed();
        // The enemy bots chosen are the next select's too, in this browser.
        const bots = practiceBots ?? getSettings().practiceBots;
        updateSettings({ practiceBots: bots });
        resolve({ championId, sigils, skin, lane, bots });
      },
      collection,
      practiceBots: getSettings().practiceBots,
      onBack: leave,
    });
    // A layer over the page it opened from; Back leaves it with no pick.
    const frame = appNav().push('select', leave);
  });
}

// The account's bots for the classic select (ADR 0013); none when the
// server is unreachable or the account has none.
async function fetchBots(): Promise<BotPick[]> {
  try {
    const res = await fetch('/api/bots', { credentials: 'same-origin' });
    if (!res.ok) return [];
    const body = (await res.json()) as { ok?: boolean; bots?: BotPick[] };
    return body.ok && Array.isArray(body.bots) ? body.bots : [];
  } catch {
    return [];
  }
}

// One offline practice match on the Star Orchard; resolves with the exit
// the player chose.
// `guest` when no account is behind it.
async function runOffline(pick: OfflinePick, guest = false): Promise<PostMatchAction> {
  const seed = practiceSeed();
  const seats = practiceLineup(
    seed,
    { championId: pick.championId, role: pick.forged?.role, lane: pick.lane },
    pick.bots,
  );
  const loaded = await loadOrchard(0, pick.forged ? [pick.forged.id] : [], (card) =>
    showLineup(card, seats.lineup),
  );
  if (!loaded) return 'menu';
  return new Promise((resolve) => {
    // None at select is the Range (CONTEXT.md): the champion alone in its
    // base with the Strikeposts, no bots, no winner and no report.
    const range = pick.bots === 'range';
    const sim = orchardSim(
      loaded.orchard,
      seed,
      range ? { team: 0 } : undefined,
      !range && snowsOn(new Date()),
    );
    if (pick.forged) sim.addForgedChampion(pick.forged);
    const world: IWorld = sim;
    const self = sim.addChampion(0, undefined, pick.championId, pick.skin);
    self.sigils = [...pick.sigils];
    // The lane chosen at select, the seat's own ask (ADR 0026), as the
    // server seats a person's.
    if (pick.lane && !range) sim.pickLanes(self.id, [pick.lane]);
    // A full 5v5: your four allies and all five opponents are house bots
    // on the fill (src/sim/fill.ts), the roster's lanes completed around
    // your pick and your lane, each on a house style drawn from the seed
    // and seated with its fill seat's lane, with deterministic skin
    // variety (the sim clamps out-of-range picks). The opponents' lane
    // seats play the Gentle player (src/sim/content/playbooks/gentle.ts),
    // a newcomer's fair first fight, unless Normal was chosen at select
    // (src/game/practice_bots.ts); a Forge test drive meets Normal, since
    // its creator came to see the champion fight.
    const champions = [self];
    const seat = (team: TeamId, i: number, house: HouseSeat): void => {
      const unit = sim.addChampion(team, undefined, house.championId, i % 3);
      unit.sigils = houseSigils(house.championId);
      sim.pickLanes(unit.id, [house.lane]);
      attachBot(sim, unit.id, house.bot);
      champions.push(unit);
    };
    if (!range) {
      for (const [i, house] of seats.allies.entries()) seat(0, i, house);
      for (const [i, house] of seats.rivals.entries()) {
        seat(1, i, house);
      }
    }
    // A Forge test drive opens at the level the ultimate unlocks, everyone
    // alike: the creator came to try R too, and the bots meet it on equal
    // footing (playtest).
    if (pick.forged) {
      for (const u of champions) sim.setLevel(u.id, ULT_RANK_LEVELS[0]!);
    }

    let stopped = false;
    // How it ended, for the counter (src/net/stats.ts): once, at the first
    // of the winner showing, the walk-out or the tab going away.
    // A Range is no match: it reports neither.
    const ends = range
      ? null
      : matchEndReporter('practice', () => ({
          winner: world.winner,
          seconds: world.time,
        }));
    // And the practice report (src/net/practice_report.ts): the scoreboard
    // at that same moment, the one thing the server learns of a match it
    // never saw run, so the bots' strength can be read off what people
    // meet. No name rides with it.
    const practice = range
      ? null
      : matchEndOnce(
          () => ({ winner: world.winner, seconds: world.time }),
          (state) =>
            sendPracticeReport(
              buildPracticeReport({
                rows: world.scoreboard(),
                selfId: self.id,
                selfTeam: self.team,
                winner: state.winner,
                seconds: state.seconds,
                forged: pick.forged !== undefined,
                touch:
                  typeof window.matchMedia === 'function' &&
                  window.matchMedia('(pointer: coarse)').matches,
                signedIn: !guest,
              }),
            ),
        );
    const exit = (action: PostMatchAction): void => {
      if (stopped) return;
      stopped = true;
      ends?.report();
      ends?.dispose();
      practice?.report();
      practice?.dispose();
      pres.dispose();
      layer.closed();
      resolve(action);
    };
    // The match is a guarded layer (src/game/nav.ts): Back opens the pause
    // menu instead of leaving, and closing the tab asks first. Once the
    // match has a winner nothing is at stake, and Back returns to the menu
    // like the end screen's button.
    const layer = appNav().push('match', () => exit('menu'));
    layer.guard(() => pres.toggleEscapeMenu());
    let guarded = true;
    // A match is on screen, the 'played' step of the counter's steps
    // (src/net/stats.ts). Practice and the Forge test drive both land
    // here; the replay viewer below deliberately does not, since watching
    // is not playing.
    trackStep('played');
    trackStart({ mode: 'practice' });
    // A probe for the browser checks (an e2e script ends the match to look
    // at the end screen), on the dev server only, like the replay's.
    if (import.meta.env.DEV) {
      (window as unknown as { __practice?: unknown }).__practice = { sim };
      // ?creature=voidmaul: that ring's creature rises at once, the champion
      // at its edge (src/game/creature_now.ts).
      const creature = creatureNowFrom(window.location.search);
      const stand = creature
        ? riseCreatureNow(sim.ringStates, creature, sim.time, sim.map.size)
        : null;
      if (stand) self.pos = stand;
    }
    const pres = startPresentation(container, world, self.id, self.team, exit, {
      terrain: loaded.terrain,
      guest,
      // The lane chosen at select, told and walked to (ADR 0026).
      guide: 'play',
      range,
    });
    loaded.lift(pres.drawn);
    const TICK_MS = DT * 1000;
    // The match's clock (src/game/practice_clock.ts): it holds while the
    // turn wall, the pause menu or the opening shop stands over the match,
    // and picks up again without a burst. The first frame's timestamp
    // predates the presentation's own setup (shader compiles, texture
    // uploads: seconds on a slow GPU); the clock never counts that debt.
    let clock: PracticeClock = { last: performance.now(), acc: 0 };
    function frame(now: number): void {
      if (stopped) return;
      if (guarded && world.winner !== null) {
        guarded = false;
        layer.unguard();
        // Played through, whatever happens to the tab from here.
        ends?.report();
        practice?.report();
      }
      const step = advancePracticeClock(clock, now, practiceHeld(pres.covers()), TICK_MS);
      clock = step.clock;
      for (let i = 0; i < step.ticks; i++) {
        // A tick can raise a cover (the opening shop opens on the first):
        // the rest of this frame's ticks wait for it too.
        if (i > 0 && practiceHeld(pres.covers())) break;
        const kills: { unitId: number; killerId: number }[] = [];
        const golds: number[] = [];
        const casts: CastNote[] = [];
        const hits: HitNote[] = [];
        const misses: { unitId: number; targetId: number }[] = [];
        const events = sim.tick();
        for (const ev of events) {
          if (ev.type === 'death') kills.push({ unitId: ev.unitId, killerId: ev.killerId });
          else if (ev.type === 'gold' && ev.unitId === self.id) golds.push(ev.amount);
          else if (ev.type === 'cast')
            casts.push({ unitId: ev.unitId, key: ev.key, recast: ev.recast });
          else if (ev.type === 'sigil') casts.push({ unitId: ev.unitId });
          else if (ev.type === 'miss') misses.push({ unitId: ev.unitId, targetId: ev.targetId });
          else if (ev.type === 'damage' && ev.sourceId === self.id && ev.targetId !== self.id)
            hits.push(ev);
        }
        pres.onWorldTick({
          kills,
          golds,
          casts,
          hits,
          combat: personalCombat(events, self.id, (id) => sim.isVisible(self.team, id)),
          attacks: attacksFrom(events),
          aims: aimsFrom(events),
          crescentShots: crescentShotsFrom(events, self.team),
          voidmaulSlams: voidmaulSlamsFrom(events),
          swaps: swapsFrom(events),
          misses,
        });
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

// Watch a saved match: rebuild the sim from the record (deterministic, so
// the whole match is seed plus commands) and run it through the normal
// presentation behind a read-only world, with a control bar on top.
// Seeking rides the same determinism plus the world checkpoints a worker
// ships while the match is played once ahead (src/game/replay_worker.ts):
// any tick is the nearest checkpoint restored and at most ten seconds
// stepped, forward or back, and reverse playback walks a denser ring
// (src/game/replay_cursor.ts). Until the worker has covered a tick, a
// backward seek falls back to rebuilding from the start, chunked over
// frames. Opened at a tick when a Match sheet asked for one (a death, a
// few seconds before): the first seek runs before the first frame.
// Ticks a replay steps per animation frame while seeking or at top speed.
const REPLAY_TICKS_PER_FRAME = 400;

// The first event at or after `tick`, for the command cursor after a restore.
function eventIndexAt(events: readonly ReplayEvent[], tick: number): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid]!.k < tick) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

async function runReplay(source: number, at?: number, follow?: number): Promise<PostMatchAction> {
  let record: ReplayRecord | null = null;
  try {
    const res = await fetch(`/api/replay/${source}`);
    if (res.ok) record = (await res.json()) as ReplayRecord;
  } catch {
    // handled below
  }
  const orchard = await loadOrchardRecords();
  if (!orchard) return 'menu';
  if (!record || !replayPlayable(record, orchard) || !Array.isArray(record.picks)) {
    // Before blaming the record, ask the server what it runs: a page
    // opened before a deploy is the one out of date (src/ui/replay_notice.ts).
    let server: { version: number; content: string } | null = null;
    try {
      const res = await fetch('/api/public/build');
      if (res.ok) server = (await res.json()) as { version: number; content: string };
    } catch {
      // no server, no verdict on the page
    }
    const refusal = replayRefusal(record, server, contentFingerprint(orchard));
    await showNotice(container, refusal.title, refusal.text);
    return 'menu';
  }
  const rec = record;
  // The terrain bakes the two sides' crystal colors while it loads.
  // Decide which seat we follow before building its copy of the map.
  const { sim: first, unitIds } = buildRecordSim(orchard, rec);
  const viewerIdx = followedSeat(rec.picks, unitIds, follow);
  const viewerTeam = rec.picks[viewerIdx]!.team;
  const loaded = await loadOrchard(viewerTeam);
  if (!loaded) return 'menu';
  return new Promise((resolve) => {
    const build = (): Sim => buildRecordSim(orchard, rec).sim;
    // Unit ids are deterministic too: the first build names the seats and
    // every rebuild lands the same ids.
    let sim = first;
    const unitTeams = new Map<number, TeamId>();
    const seatNames = new Map<number, string>();
    rec.picks.forEach((p, i) => {
      unitTeams.set(unitIds[i]!, p.team);
      seatNames.set(unitIds[i]!, p.name);
    });
    // The seat the replay follows (src/game/replay_seat.ts): the unit the
    // Match sheet asked for, else the first seat that is not a house bot.
    // Their team, their fog, their story; their deaths are the red marks
    // on the bar.
    const ownUnitId = unitIds[viewerIdx] ?? null;
    const world = new ReplayWorld(sim, seatNames);
    // A probe for the tour's camera (scripts/tour_match.mjs reads a unit's
    // position off it to track a champion), on the dev server only.
    if (import.meta.env.DEV) {
      (window as unknown as { __replay?: unknown }).__replay = { world, unitIds };
    }
    let stopped = false;
    let bar: ReplayBar | null = null;
    // The second pass: the match played once ahead in a worker, a
    // checkpoint every ten seconds and the marks as they happen.
    const worker = new Worker(new URL('./game/replay_worker.ts', import.meta.url), {
      type: 'module',
    });
    const marks: ReplayMark[] = [];
    const finish = (action: PostMatchAction): void => {
      if (stopped) return;
      stopped = true;
      worker.terminate();
      bar?.dispose();
      pres.dispose();
      layer.closed();
      resolve(action);
    };
    // Watching is a layer like any other: Back leaves the replay for the
    // page it was opened from. Nothing is at stake, so it is not guarded.
    const layer = appNav().push('replay', () => finish('menu'));
    const pres = startPresentation(
      container,
      world,
      unitIds[viewerIdx]!,
      viewerTeam,
      finish,
      // A replay tells nobody where to walk: the seat is not the viewer's,
      // and the tour's frames stay clean (ADR 0026).
      { terrain: loaded.terrain, guide: 'watch' },
    );
    loaded.lift(pres.drawn);
    let speed = 1;
    let next = 0;
    // A seek in progress: the tick to reach, stepped silently.
    let target: number | null = null;

    // The replay checking itself against the match it claims to be: every
    // CHECK_TICKS the record says where the match stood, and a
    // re-simulation that has drifted (a sim change nobody bumped the
    // version for) is caught at the first number that differs. It stops
    // there and says so: showing a match nobody played is the one thing
    // a replay must never do.
    let drifted = false;
    const checkDrift = (): void => {
      if (drifted) return;
      const want = expectedCheck(rec, sim.tickCount);
      if (want === null || want === sim.checksum()) return;
      drifted = true;
      void showNotice(
        container,
        'This replay stopped matching',
        'The game has changed since this match was played, so replaying it no longer plays ' +
          'out what happened. It stops here rather than showing you a different match; the ' +
          'result on the Record is what took place.',
      ).then(() => finish('menu'));
    };

    // One recorded tick: the commands due, then the sim; the presentation
    // hears the events only while playing, never while seeking.
    const stepOnce = (silent: boolean): void => {
      while (next < rec.events.length && rec.events[next]!.k <= sim.tickCount) {
        applyReplayEvent(sim, unitTeams, rec.events[next]!);
        next++;
      }
      const kills: { unitId: number; killerId: number }[] = [];
      const casts: CastNote[] = [];
      const misses: { unitId: number; targetId: number }[] = [];
      const events = sim.tick();
      for (const ev of events) {
        if (silent) continue;
        if (ev.type === 'death') kills.push({ unitId: ev.unitId, killerId: ev.killerId });
        else if (ev.type === 'cast')
          casts.push({ unitId: ev.unitId, key: ev.key, recast: ev.recast });
        else if (ev.type === 'sigil') casts.push({ unitId: ev.unitId });
        else if (ev.type === 'miss') misses.push({ unitId: ev.unitId, targetId: ev.targetId });
      }
      if (!silent)
        pres.onWorldTick({
          kills,
          golds: [],
          casts,
          hits: [],
          attacks: attacksFrom(events),
          aims: aimsFrom(events),
          crescentShots: crescentShotsFrom(events, rec.picks[viewerIdx]!.team),
          voidmaulSlams: voidmaulSlamsFrom(events),
          swaps: swapsFrom(events),
          misses,
        });
      checkDrift();
    };

    const cursor = new ReplayCursor({
      get sim() {
        return sim;
      },
      step: () => stepOnce(true),
      restored: (tick) => {
        next = eventIndexAt(rec.events, tick);
        // The seats that changed hands before this tick, driven again.
        restorePolicies(sim, rec.picks, unitIds, rec.events, tick);
      },
    });
    worker.onmessage = (e: MessageEvent<ReplayWorkerOut>): void => {
      const msg = e.data;
      if (msg.kind === 'checkpoint') {
        cursor.addCheckpoint(msg.snapshot);
        bar?.setCovered(cursor.covered);
        if (msg.marks.length > 0) {
          marks.push(...msg.marks);
          bar?.setMarks(marks, ownUnitId);
        }
      } else if (msg.kind === 'done') {
        marks.push(...msg.marks);
        bar?.setMarks(marks, ownUnitId);
        bar?.setCovered(rec.ticks);
      } else console.error('replay pass failed:', msg.message);
    };
    worker.postMessage({ record: rec } satisfies ReplayWorkerIn);

    const seekTo = (tick: number): void => {
      const t = Math.max(0, Math.min(rec.ticks, Math.round(tick)));
      if (!cursor.prepare(t)) {
        // Behind, and no checkpoint covers it yet: from the start.
        sim = build();
        next = 0;
        world.rebind(sim);
      }
      target = t;
    };
    // One tick either way while paused.
    const stepBy = (ticks: number): void => {
      if (target !== null) return;
      if (ticks > 0) {
        if (sim.tickCount < rec.ticks) stepOnce(false);
      } else if (sim.tickCount > 0 && cursor.backTo(sim.tickCount - 1)) {
        pres.onWorldTick();
      }
      bar?.setTime(sim.tickCount, false);
    };
    bar = buildReplayBar({
      viewerTeam,
      ticks: rec.ticks,
      onSpeed: (m) => {
        if (m >= 0) cursor.dropRing();
        speed = m;
      },
      onSeek: seekTo,
      onStep: stepBy,
      onExit: () => finish('menu'),
      nameOf: (id) => seatNames.get(id) ?? sim.units.get(id)?.kind ?? `unit ${id}`,
    });
    // On the match's stage, so it turns with the match on a phone held
    // upright (src/game/match_stage.ts).
    pres.stage.appendChild(bar.el);
    bar.setMarks(marks, ownUnitId);
    if (at !== undefined && at > 0) seekTo(at);

    const TICK_MS = DT * 1000;
    let last = performance.now();
    let acc = 0;
    function frame(now: number): void {
      if (stopped) return;
      if (target !== null) {
        // Seeking: a slice of ticks per frame, the clock frozen meanwhile;
        // the presentation catches up once the tick is reached.
        if (cursor.advance(target, REPLAY_TICKS_PER_FRAME)) {
          target = null;
          pres.onWorldTick();
        }
        last = now;
        acc = 0;
        bar?.setTime(sim.tickCount, target !== null);
        requestAnimationFrame(frame);
        return;
      }
      if (speed < 0) {
        // Reverse: the tick to show this frame, restored from the ring.
        acc += Math.min(now - last, 250) * -speed;
        last = now;
        const back = Math.floor(acc / TICK_MS);
        if (back > 0) {
          acc -= back * TICK_MS;
          const t = sim.tickCount - back;
          if (t <= 0 && sim.tickCount === 0) {
            speed = 0;
            bar?.setSpeed(0);
          } else if (cursor.backTo(Math.max(0, t))) pres.onWorldTick();
        }
        bar?.setTime(sim.tickCount, false);
        requestAnimationFrame(frame);
        return;
      }
      acc += Math.min(now - last, 250) * speed;
      last = now;
      // Ten times speed is two hundred ticks a second: bounded per frame
      // so a slow frame cannot snowball into a stall.
      let budget = REPLAY_TICKS_PER_FRAME;
      while (acc >= TICK_MS && sim.tickCount < rec.ticks && budget > 0) {
        stepOnce(false);
        acc -= TICK_MS;
        budget--;
      }
      if (budget === 0) acc = 0;
      // The record's end: freeze (the end overlay is already up if a
      // winner landed; a truncated record simply stops).
      if (sim.tickCount >= rec.ticks) acc = 0;
      bar?.setTime(sim.tickCount, false);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

// Watch a live match: a seatless mirror world on one team's fog, driven
// by the server's spectator snapshot stream.
async function runSpectate(matchId: number, team: TeamId): Promise<PostMatchAction> {
  const loaded = await loadOrchard(team);
  if (!loaded) return 'menu';
  return new Promise((resolve) => {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${window.location.host}/ws`);
    // Spectators send no orders; the world's sender goes nowhere.
    const world = new ClientWorld(() => undefined, loaded.orchard.map);
    let view: SpectatorView | null = null;
    let finished = false;
    // The snapshots, played out at the server's tick (net/paced_snaps.ts).
    const paced = pacedSnaps<Extract<ServerMsg, { t: 'snap' }>>(
      (msg) => {
        const changed = world.applyServer(msg);
        if (!view && world.units.size > 0) {
          view = startSpectator(container, world, team, () => finish('menu'), loaded.terrain);
          loaded.lift(view.drawn);
        }
        if (changed && view) {
          const kills: { unitId: number; killerId: number }[] = [];
          const casts: CastNote[] = [];
          const misses: { unitId: number; targetId: number }[] = [];
          for (const e of msg.events) {
            if (e.e === 'death') kills.push({ unitId: e.unitId, killerId: e.killerId });
            else if (e.e === 'cast') casts.push({ unitId: e.unitId, key: e.k, recast: e.recast });
            else if (e.e === 'miss') misses.push({ unitId: e.unitId, targetId: e.targetId });
          }
          view.onWorldTick({
            kills,
            golds: [],
            casts,
            hits: [],
            attacks: attacksFrom(msg.events),
            aims: aimsFrom(msg.events),
            crescentShots: crescentShotsFrom(msg.events),
            voidmaulSlams: voidmaulSlamsFrom(msg.events),
            swaps: swapsFrom(msg.events),
            misses,
          });
        }
      },
      pageClock,
      pageYield,
    );
    const finish = (action: PostMatchAction): void => {
      if (finished) return;
      finished = true;
      paced.stop();
      loaded.lift();
      view?.dispose();
      view = null;
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ t: 'leave' }));
        ws.close();
      }
      layer.closed();
      resolve(action);
    };
    // Watching a live match is a layer, unguarded: Back leaves it.
    const layer = appNav().push('spectate', () => finish('menu'));
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ t: 'hello', screen: 'spectate' }));
      ws.send(JSON.stringify({ t: 'spectate', matchId, team }));
    });
    ws.addEventListener('message', (event) => {
      if (finished) return;
      let msg: ServerMsg;
      try {
        msg = JSON.parse(String(event.data)) as ServerMsg;
      } catch {
        return;
      }
      // A message that must follow the held snapshots lets them through first.
      paced.before(msg.t);
      switch (msg.t) {
        case 'match_start':
          registerForgedFromMatch(msg.forgedAssets);
          world.applyServer(msg);
          break;
        case 'score':
          world.applyServer(msg);
          break;
        case 'snap':
          paced.snap(msg, msg.time);
          break;
        case 'player_joined':
        case 'player_back':
        case 'player_left': {
          const line = seatLine(msg);
          if (line) view?.pushSeatLine(line);
          break;
        }
        case 'match_end':
          finish('menu');
          break;
        case 'error':
          void showNotice(container, 'Notice', msg.message).then(() => finish('menu'));
          break;
        default:
          break;
      }
    });
    ws.addEventListener('close', () => {
      // A server that restarted may be a new build: asked first, and the
      // reload notice takes the screen if so.
      buildWatch.poke();
      if (finished) return;
      void showNotice(container, 'Disconnected', 'Lost the connection to the match.').then(() =>
        finish('menu'),
      );
    });
  });
}

// One online session (queue or lobby, select, match); resolves with the
// exit the player chose, or 'menu' when the connection story ends it, and
// the private lobby the session belongs to when it lives on (ADR 0036).
// `guest` when a Guest plays it (ADR 0024). `returning` when a join goes
// back into a lobby the player was in (Back to the lobby, a reload),
// which words a closed lobby as theirs.
async function runOnline(choice: HomeChoice, guest = false, returning = false): Promise<OnlineEnd> {
  const orchard = await loadOrchardRecords();
  if (!orchard) return { action: 'menu', lobby: null };
  // The model downloads while the queue and the select run, so that by the
  // first snapshot it is usually on hand; the card at the match's door
  // says how far it is when it is not, and reports a failure there.
  loadStarOrchardModel(orchard, () => {}).catch(() => undefined);
  return new Promise<OnlineEnd>((resolve) => {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${window.location.host}/ws`);
    // The map's walkability grid, for the own champion's prediction
    // (src/net/self_predict.ts): the grid the server's sim walks on.
    // Set by the server's AFK warning, cleared by the next order sent.
    let afkWarned = false;
    const world = new ClientWorld(
      (msg) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
        if (afkWarned) {
          afkWarned = false;
          pres?.keepIdleSeat();
        }
      },
      orchard.map,
      new TerrainNavGrid(orchard.navigation),
    );

    let queueUi: QueueController | null = null;
    // The queue up is the party queue a lobby opened: Back goes back to the
    // lobby, as its button does (sessionBackAction).
    let partyQueue = false;
    let lobbyUi: LobbyController | null = null;
    let selectUi: SelectController | null = null;
    // The latest select_update, for a select that opens after it arrived.
    let lastSelectUpdate: SelectUpdate | null = null;
    const applySelectUpdate = (msg: SelectUpdate): void => {
      selectUi?.setLocked(msg.locked, msg.total, msg.taken);
      selectUi?.setClaims(msg.claims);
    };
    let pres: Presentation | null = null;
    // How the match ended, for the counter (src/net/stats.ts), while one is
    // on screen; a queue or a lobby left before one is not a match.
    let ends: MatchEndReporter | null = null;
    let coachBar: CoachBar | null = null;
    let opened = false;
    let matchEnded = false;
    let finished = false;
    // The private lobby this session belongs to (ADR 0036): every lobby
    // message names it, and match_start names the lobby the seat came from
    // (or none). Kept in the tab while the session is open, so a reload
    // comes back to it (game/lobby_memory.ts).
    let lobbyCode: string | null = null;
    const lobbySession = choice.mode === 'create' || choice.mode === 'join';
    const keepLobby = (code: string | null): void => {
      lobbyCode = code;
      if (code === null) forgetLobby(tabStore());
      else rememberLobby(tabStore(), code);
    };
    // A match_start has come: from here no lobby message reopens the lobby
    // screen over the match. hello is sent once by itself when the lobby
    // first says the seat in its running match is held.
    let matchStarted = false;
    let seatAsked = false;

    const clearMenus = (): void => {
      queueUi?.remove();
      queueUi = null;
      partyQueue = false;
      lobbyUi?.remove();
      lobbyUi = null;
    };

    // The one way out, whatever the path in: menus down, presentation
    // disposed, and the seat given up FOR GOOD. The explicit 'leave' tells
    // the server this is a walk-out, not a dropped connection, so no rejoin
    // reservation is held; an accidental close keeps the reservation and
    // the player reconnects through "Play online".
    const finish = (action: PostMatchAction): void => {
      if (finished) return;
      finished = true;
      // Leaving for the menu leaves the lobby too: a reload goes home.
      if (action === 'menu') forgetLobby(tabStore());
      ends?.report();
      ends?.dispose();
      ends = null;
      clearMenus();
      selectUi?.remove();
      selectUi = null;
      pres?.dispose();
      pres = null;
      coachBar?.remove();
      coachBar = null;
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ t: 'leave' }));
        ws.close();
      }
      layer.closed();
      resolve({ action, lobby: lobbyCode });
    };
    // The whole session is one layer (src/game/nav.ts). In the queue or
    // the lobby, Back is the Cancel or Leave button, and in a lobby's party
    // queue its Back to the lobby. From champion select on it is guarded:
    // the team's clock is running and a seat is held, so Back does nothing
    // in select, opens the pause menu in the match, and closing the tab
    // asks first. The end screen lifts the guard: Back is then Return to
    // menu.
    const layer = appNav().push('session', () => finish(sessionBackAction(partyQueue, lobbyCode)));

    // The presentation opens once the terrain is parsed and the champion
    // models are in: at once when they are on hand, behind the loading
    // card while they are still coming. The forged champions of the
    // match are named by match_start, before the first snapshot.
    let opening = false;
    let forgedIds: string[] = [];
    let droppedIn = false;
    // The latest points message (ADR 0027), for a presentation that opens
    // after it arrived: a drop-in can score while the map still loads.
    let pendingPoints: Extract<ServerMsg, { t: 'points' }> | null = null;
    // The scoreboard can arrive either side of the first snapshot.
    let loadingCard: HTMLElement | null = null;
    const showLoadingTeams = () => {
      if (!loadingCard || !world.scoreboard().length) return;
      showLineup(
        loadingCard,
        onlineLineup(
          world.scoreboard(),
          world.selfUnitId,
          world.selfTeam,
          world.units.get(world.selfUnitId)?.lane ?? null,
        ),
      );
      loadingCard = null;
    };
    const openPresentation = async (): Promise<void> => {
      matchDoor.open(performance.now(), document.hidden);
      const loaded = await loadOrchard(world.selfTeam, forgedIds, (card) => {
        loadingCard = card;
        showLoadingTeams();
      });
      loadingCard = null;
      if (finished) {
        loaded?.lift();
        return;
      }
      if (!loaded) {
        finish('menu');
        return;
      }
      // The live match, the other half of the pace the practice match
      // reports above.
      trackStep('played');
      trackStart({ mode: 'online' });
      const opened = startPresentation(container, world, world.selfUnitId, world.selfTeam, finish, {
        terrain: loaded.terrain,
        mode: 'online',
        guest,
        // The seat's assigned lane rides every snapshot (SelfSnap.lane), so
        // a drop-in and a rejoin are told it too; a coach seat hears where
        // its bot plays, with no walk (ADR 0026).
        guide: world.coach ? 'coach' : 'play',
        // Both from match_start: Back to the lobby when the match's lobby
        // lives on (ADR 0036), and the ladder when the match scores.
        again: world.lobby !== null ? 'lobby' : 'play',
        scores: world.scores,
      });
      pres = opened;
      loaded.lift(opened.drawn);
      // The match's first picture: the server's seat report reads its load
      // time off this (server/seat_report.ts, PRIVACY.md).
      tellLoaded(opened.drawn, (msg) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
      });
      ends = matchEndReporter('online', () => ({ winner: world.winner, seconds: world.time }));
      layer.guard(() => pres?.toggleEscapeMenu());
      // A coach seat (ADR 0013): the bar for the orders with no place to
      // click; the click that orders already goes and focuses through the
      // mirror.
      if (world.coach) {
        coachBar = buildCoachBar(opened.stage, (kind) =>
          ws.send(JSON.stringify({ t: 'order', kind })),
        );
      }
      opened.setNetHooks({
        sendChat: (text) => ws.send(JSON.stringify({ t: 'chat', text })),
        sendPing: (x, z) => ws.send(JSON.stringify({ t: 'ping', x, z })),
        sendStep: (id) => ws.send(JSON.stringify({ t: 'step', id })),
      });
      if (pendingPoints) {
        opened.showPoints(pendingPoints.delta, pendingPoints.total, pendingPoints.reason);
        pendingPoints = null;
      }
      // A bot's seat in a match under way (ADR 0025): say so, since the
      // champion was not picked and the clock is not at zero.
      if (droppedIn) {
        opened.pushChat(
          'System',
          world.selfTeam,
          'You joined a match in progress, in place of a bot. Good luck.',
        );
      }
    };

    // What this account may pick (ADR 0018), fetched the moment the
    // session opens so the wall is drawn with the first paint of select
    // rather than appearing under the cursor a moment later. A failure
    // answers null, which draws no wall: the server refuses the pick
    // anyway, and a locked card nobody can explain is worse than none.
    const collectionState: Promise<CollectionState | null> = loadCollection();

    // The Forge queue's select offers the account's finalized creations
    // and the community's shared ones: both fetched the moment the session
    // opens so the lists are ready (or nearly) when select_start lands;
    // the handler awaits them either way.
    const forgedRoster: Promise<ForgedPick[]> =
      choice.mode === 'forge-queue'
        ? fetch('/api/forge/drafts', { credentials: 'same-origin' })
            .then((res) => (res.ok ? res.json() : { drafts: [] }))
            .then(
              (body: {
                drafts?: {
                  def: ForgedChampionDef;
                  status: string;
                  splash?: string | null;
                  model?: string | null;
                  family?: string | null;
                  display?: import('./sim/forge/display').ForgedDisplay | null;
                  icons?: Record<string, string> | null;
                }[];
              }) =>
                (body.drafts ?? [])
                  .filter((d) => d.status === 'finalized')
                  .map((d) => {
                    registerForgedAssets(d.def.id, d);
                    return { def: d.def, splash: d.splash ?? null };
                  }),
            )
            .catch(() => [])
        : Promise.resolve([]);
    const communityList: Promise<CommunityPick[]> =
      choice.mode === 'forge-queue'
        ? fetch('/api/gallery?playable=1&sort=popular', { credentials: 'same-origin' })
            .then((res) => (res.ok ? res.json() : { entries: [] }))
            .then((body: { entries?: (CommunityPick & { mine?: boolean })[] }) => {
              for (const e of body.entries ?? []) registerForgedAssets(e.def.id, e);
              // Own champions already sit in their own section.
              return (body.entries ?? []).filter((e) => e.mine !== true);
            })
            .catch(() => [])
        : Promise.resolve([]);

    ws.addEventListener('open', () => {
      opened = true;
      // No identity to send: the session cookie rode the upgrade, and the
      // server refused it outright if there was none (ADR 0006). hello only
      // asks whether a live match is still holding our seat.
      ws.send(JSON.stringify({ t: 'hello', screen: 'classic' }));
      if (choice.mode === 'queue' || choice.mode === 'forge-queue') {
        ws.send(
          JSON.stringify({ t: 'queue', ...(choice.mode === 'forge-queue' ? { forge: true } : {}) }),
        );
        queueUi = showQueue(
          container,
          () => ws.send(JSON.stringify({ t: 'start_now' })),
          () => finish('menu'),
        );
      } else if (lobbySession) {
        // Opened or joined alike (ADR 0036): the host can pass, and a host
        // comes back through a join, so every lobby screen is wired for
        // Start and the party; the server ignores whoever does not host.
        if (choice.mode === 'join') {
          if (!choice.code) {
            finish('menu');
            return;
          }
          ws.send(JSON.stringify({ t: 'join_lobby', code: choice.code }));
        } else {
          ws.send(JSON.stringify({ t: 'create_lobby' }));
        }
        lobbyUi = openLobby();
      }
    });

    // The lobby screen, with every member's way to act on it.
    const openLobby = (): LobbyController =>
      showLobby(container, {
        onStart: () => send({ t: 'start_lobby' }),
        onLeave: () => finish('menu'),
        onPickTeam: (team) => send({ t: 'lobby_team', team }),
        onQueueParty: () => send({ t: 'queue_party' }),
        onRemove: (member) => send({ t: 'lobby_remove', member }),
        onRejoin: () => send({ t: 'hello', screen: 'classic' }),
        guest,
      });
    const send = (msg: ClientMsg): void => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
    };

    // A snapshot's turn has come (net/snap_pacer.ts): the mirror world
    // takes it and the presentation hears its tick.
    const applySnap = (msg: Extract<ServerMsg, { t: 'snap' }>): void => {
      if (finished) {
        paced.stop();
        return;
      }
      const changed = world.applyServer(msg);
      if (!pres && !opening && world.selfUnitId !== 0 && world.units.has(world.selfUnitId)) {
        opening = true;
        void openPresentation();
      }
      // The snapshot carries the winner: played through, whatever
      // happens to the tab from here.
      if (world.winner !== null) ends?.report();
      if (changed) {
        // The coached bot answers through its snapshot: the order it holds
        // and the play it is running.
        const me = world.units.get(world.selfUnitId);
        if (me) coachBar?.update(me.coachOrder, me.play);
        const kills: { unitId: number; killerId: number }[] = [];
        const golds: number[] = [];
        const casts: CastNote[] = [];
        const hits: HitNote[] = [];
        const misses: { unitId: number; targetId: number }[] = [];
        for (const e of msg.events) {
          if (e.e === 'death') kills.push({ unitId: e.unitId, killerId: e.killerId });
          else if (e.e === 'gold') golds.push(e.amount);
          else if (e.e === 'cast') casts.push({ unitId: e.unitId, key: e.k, recast: e.recast });
          else if (e.e === 'miss') misses.push({ unitId: e.unitId, targetId: e.targetId });
          else if (e.e === 'dmg') hits.push(e);
        }
        pres?.onWorldTick({
          kills,
          golds,
          casts,
          hits,
          combat: msg.events.filter((e) => e.e === 'contact' || e.e === 'hurt'),
          attacks: attacksFrom(msg.events),
          aims: aimsFrom(msg.events),
          crescentShots: crescentShotsFrom(msg.events),
          voidmaulSlams: voidmaulSlamsFrom(msg.events),
          swaps: swapsFrom(msg.events),
          misses,
        });
      }
    };
    // The snapshots, played out at the server's tick rather than as the
    // connection delivers them, so moving things glide instead of jumping.
    const paced = pacedSnaps<Extract<ServerMsg, { t: 'snap' }>>(applySnap, pageClock, pageYield);

    ws.addEventListener('message', (event) => {
      if (finished) return;
      let msg: ServerMsg;
      try {
        msg = JSON.parse(String(event.data)) as ServerMsg;
      } catch {
        return;
      }
      // A message that must follow the held snapshots lets them through first.
      paced.before(msg.t);
      switch (msg.t) {
        case 'queue_status':
          // A lobby that queued as a party gets queue updates: swap the
          // lobby screen for the queue screen the first time one lands.
          // Its Cancel goes back to the lobby rather than home.
          if (lobbyUi && !queueUi) {
            lobbyUi.remove();
            lobbyUi = null;
            partyQueue = true;
            queueUi = showQueue(
              container,
              () => ws.send(JSON.stringify({ t: 'start_now' })),
              () => finish(sessionBackAction(partyQueue, lobbyCode)),
              lobbyCode !== null ? LOBBY_BACK_TO : 'Cancel',
            );
          }
          queueUi?.setStatus(msg.count, msg.needed, msg.startsIn, msg.ready);
          break;
        case 'lobby': {
          keepLobby(normalizeJoinCode(msg.code) ?? lobbyCode);
          // Once a match is on its way, the lobby's word is only its code.
          if (matchStarted) break;
          // Back from a select that started no match (or a queue the lobby
          // left): the select closes and the lobby screen comes back.
          if (!lobbyUi) {
            queueUi?.remove();
            queueUi = null;
            partyQueue = false;
            selectUi?.remove();
            selectUi = null;
            lastSelectUpdate = null;
            layer.unguard();
            lobbyUi = openLobby();
          }
          lobbyUi.update(msg);
          // The seat in the lobby's running match is held: taken back once
          // by itself; the screen's Rejoin the match asks again.
          if (msg.seat && msg.phase === 'match' && !seatAsked) {
            seatAsked = true;
            send({ t: 'hello', screen: 'classic' });
          }
          break;
        }
        case 'select_start': {
          clearMenus();
          layer.guard(() => undefined);
          lastSelectUpdate = null;
          const openSelect = (
            forgedList: readonly ForgedPick[],
            community: readonly CommunityPick[],
            botsList: readonly BotPick[] = [],
            collection: CollectionState | null = null,
          ): void => {
            if (finished || selectUi) return;
            selectUi = showSelect(container, {
              roster: msg.players,
              self: msg.self,
              team: msg.team,
              deadline: msg.deadline,
              onLock: ({ championId, sigils, skin, botId, lane }) => {
                // Inside the lock-in click gesture, so the browser grants it.
                requestGameFullscreen();
                const pick: ClientMsg = {
                  t: 'pick',
                  championId,
                  sigils,
                  skin,
                  ...(botId ? { bot: botId } : {}),
                  lane,
                };
                ws.send(JSON.stringify(pick));
              },
              // A lane claim before Lock in: the team sees it at once
              // (first come, first served), and a refused one comes back
              // as a select_update that reverts it.
              onLane: (lane) => {
                const claim: ClientMsg = { t: 'lane', lane };
                ws.send(JSON.stringify(claim));
              },
              forged: forgedList,
              community,
              bots: botsList,
              collection,
            });
            // What the team did while the select was still loading (the
            // bots, the collection, the forged lists): claims and locks
            // made in the meantime are not lost.
            if (lastSelectUpdate) applySelectUpdate(lastSelectUpdate);
          };
          // A Forge select waits for the forged lists (already in flight
          // since the session opened); a classic select opens on the spot.
          if (msg.forge) {
            void Promise.all([forgedRoster, communityList, collectionState]).then(
              ([own, community, collection]) => openSelect(own, community, [], collection),
            );
          } else {
            // The classic select offers the account's bots (ADR 0013); a
            // Guest has none to ask for.
            void Promise.all([
              guest ? Promise.resolve<BotPick[]>([]) : fetchBots(),
              collectionState,
            ]).then(([bots, collection]) => openSelect([], [], bots, collection));
          }
          break;
        }
        case 'select_update':
          // Kept until the select exists: it opens asynchronously.
          lastSelectUpdate = msg;
          applySelectUpdate(msg);
          break;
        case 'chat':
          pres?.pushChat(msg.from, msg.team, msg.text);
          break;
        // A seat changing hands: a line of the kill feed (ui/seat_lines.ts).
        case 'player_left':
        case 'player_back':
        case 'player_joined': {
          const line = seatLine(msg);
          if (line) pres?.pushSeatLine(line);
          break;
        }
        // The server's round-trip probe (server/seat_report.ts): answered at
        // once, so the time to the echo is the round trip this page lives.
        case 'probe':
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify(probeEcho(msg.n, msg.x === true)));
          }
          break;
        case 'ping':
          pres?.showPing(msg.x, msg.z, msg.from, msg.team);
          break;
        case 'afk_warn':
          afkWarned = pres !== null;
          pres?.warnIdle(msg.s);
          break;
        case 'welcome':
          // The server names the account this socket belongs to; nothing to
          // store, the cookie is the identity.
          break;
        case 'match_start':
          registerForgedFromMatch(msg.forgedAssets);
          forgedIds = Object.keys(msg.forgedAssets ?? {});
          droppedIn = msg.dropIn === true;
          world.applyServer(msg);
          matchStarted = true;
          // The lobby the seat came from, which lives on after the match
          // (ADR 0036), or none: the end screen's first button and the way
          // after it read the same code.
          keepLobby(world.lobby);
          // A rejoin can arrive while the queue or lobby screen is still up.
          clearMenus();
          selectUi?.remove();
          selectUi = null;
          break;
        case 'snap':
          paced.snap(msg, msg.time);
          break;
        case 'score':
          world.applyServer(msg);
          showLoadingTeams();
          break;
        case 'match_result':
          pres?.setMatchResult(msg.rated, msg.delta, msg.rating, msg.queue, msg.way);
          break;
        case 'points':
          // Points this seat banked on the ladder (ADR 0027), told to this
          // player alone.
          if (pres) pres.showPoints(msg.delta, msg.total, msg.reason);
          else pendingPoints = msg;
          break;
        case 'match_end':
          // The end overlay (stats, Play again, Return to menu) owns the way
          // out; without a presentation there is nothing to look at, go home.
          matchEnded = true;
          layer.unguard();
          if (!pres) finish('menu');
          break;
        case 'error': {
          // Pre-game refusals (bad lobby code, closed lobby) must reach the
          // player, not the console: clear whichever menu is up and say it.
          // Mid-match, a server verdict (removed for inactivity) ends the
          // session: tear down first, then explain over the home screen.
          console.warn('server:', msg.message);
          const message = msg.message;
          if (!pres && choice.mode === 'join' && message === LOBBY_GONE_ERROR) {
            // The lobby is gone (ADR 0036): said as the reader's own lobby
            // when they were coming back to it, as a friend's otherwise.
            clearMenus();
            selectUi?.remove();
            selectUi = null;
            forgetLobby(tabStore());
            const words = lobbyClosedWords(returning, guest);
            void showNotice(container, words.title, words.line, words.button).then(() =>
              finish('menu'),
            );
          } else if (!pres) {
            clearMenus();
            selectUi?.remove();
            selectUi = null;
            // Removed or expired: the tab forgets the lobby before the
            // notice, so a reload while it is up goes home.
            if (lobbyVerdict(message)) forgetLobby(tabStore());
            // A Guest's way out lands on the landing.
            void showNotice(container, 'Notice', message, guest ? 'Back' : undefined).then(() =>
              finish('menu'),
            );
          } else {
            finish('menu');
            void showNotice(container, 'Notice', message, guest ? 'Back' : undefined);
          }
          break;
        }
        default:
          break;
      }
    });

    ws.addEventListener('close', () => {
      // A server that restarted may be a new build: asked first, and the
      // reload notice takes the screen if so.
      buildWatch.poke();
      // A close after the match ended is the server reaping the room, not a
      // failure; the end screen is already up. A close after finish() is
      // this client hanging up on purpose.
      if (finished || matchEnded) return;
      if (!opened) {
        void showNotice(
          container,
          'Server unreachable',
          'Could not reach the game server. Start it in another terminal with "pnpm server" ' +
            '(keep it running), restart "pnpm dev" if it predates vite.config.ts, then try again.',
          guest ? 'Back' : undefined,
        ).then(() => finish('menu'));
      } else if (lobbySession || lobbyCode !== null) {
        // The invite link goes back in, to the lobby or the held seat.
        void showNotice(
          container,
          'Disconnected',
          LOBBY_DISCONNECTED,
          guest ? 'Back' : undefined,
        ).then(() => finish('menu'));
      } else {
        void showNotice(
          container,
          'Disconnected',
          'Lost the connection to the server. If you were in a match, hit "Play online" from ' +
            'the menu: your champion is waiting.',
        ).then(() => finish('menu'));
      }
    });
  });
}

// --- the battle royale (ADR 0031) ---

// A snapshot's events on the planet as the presentation takes them: the
// deaths with the names a battle royale's carry, the casts, the hits, the
// misses, the attacks and the mode's own notes. A battle royale's and a
// Thornfray's bouts alike.
function planetNotes(events: Extract<ServerMsg, { t: 'snap' }>['events']): WorldNotes {
  const kills: KillNote[] = [];
  const casts: CastNote[] = [];
  const hits: HitNote[] = [];
  const misses: { unitId: number; targetId: number }[] = [];
  for (const e of events) {
    if (e.e === 'death') kills.push(royaleKill(e));
    else if (e.e === 'cast') casts.push({ unitId: e.unitId, key: e.k, recast: e.recast });
    else if (e.e === 'miss') misses.push({ unitId: e.unitId, targetId: e.targetId });
    else if (e.e === 'dmg') hits.push(e);
  }
  return {
    kills,
    golds: [],
    casts,
    hits,
    combat: events.filter((e) => e.e === 'contact' || e.e === 'hurt'),
    attacks: attacksFrom(events),
    voidmaulSlams: voidmaulSlamsFrom(events),
    swaps: swapsFrom(events),
    misses,
    royale: royaleNotes(events),
  };
}

// The quick pick (ui/royale_pick.ts), a layer over the page it opened
// from: the pick last played already chosen, remembered on Play for next
// time. Null when it is left without a pick: its Back, Escape, or the
// browser's Back.
async function pickForRoyale(
  variant: RoyaleVariant,
  solo = false,
  fray: FrayGame | null = null,
  invited = false,
): Promise<{ pick: RoyalePick; host: boolean } | null> {
  // The planet downloads while the person picks: the ground this match is
  // drawn on, never the Star Orchard's, which it does not show.
  void prefetchPlanet();
  return new Promise((resolve) => {
    const leave = (): void => {
      picker.remove();
      frame.closed();
      resolve(null);
    };
    const remembered = initialPick(
      getSettings().royalePick,
      CHAMPION_LIST.map((c) => c.id),
      (id) => SKINS[id]?.length ?? 1,
      SIGIL_LIST.map((s) => s.id),
      FIRST_ROYALE_CHAMPION,
    );
    const retry = retryForPick(variant, solo, fray !== null, invited, remembered);
    const initial = retry ?? (solo || fray ? withCrew(remembered, 1) : remembered);
    const picker = showRoyalePick(container, {
      variant,
      initial,
      fray: fray ?? undefined,
      invited,
      onPlay: (pick, host = false) => {
        // Keep the host free to share the link until the Start click.
        if (!host) requestGameFullscreen();
        picker.remove();
        frame.closed();
        clearSoloReturn();
        if (!acceptedSoloRetry(retry, pick)) {
          // A Thornfray's pick keeps the crew the battle royale's had.
          updateSettings({
            royalePick: fray || invited ? withCrew(pick, remembered.crew ?? 1) : pick,
          });
        }
        resolve({ pick, host });
      },
      onBack: leave,
    });
    const frame = appNav().push('royale-pick', leave);
  });
}

// The ground a battle royale is drawn on, and the map its mirror world
// holds: the Wanderseed's records, its model drawn as a sphere
// (render/planet_terrain.ts) and the champions, behind a loading card like
// the Orchard's. Null after the notice when the planet cannot load.
async function loadRoyaleGround(ownChampionId: string): Promise<{
  map: GameMap;
  terrain: RenderTerrain;
  walk: PlanetWalk;
} | null> {
  const { root, card } = screen(container);
  const line = el('p', 'menu-sub', 'Loading the planet');
  const bar = el('div', 'menu-progress');
  const fill = el('i', '');
  bar.appendChild(fill);
  const showDone = (fraction: number): void => {
    fill.style.width = `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
  };
  card.append(el('h1', 'menu-title', 'Wanderseed'), line, bar);
  const stopTurnAsk = attachTurnAsk(card);
  try {
    // The records and the model come together (the quick pick started
    // both), and the player's own champion is asked for before the rest.
    void prefetchPlanet();
    const own = whenChampionReady(ownChampionId);
    const records = await loadPlanetRecords();
    showDone(0.25);
    const terrain = await loadPlanetTerrain({ records });
    showDone(0.75);
    // The own champion to the end, the rest of the roster for a short
    // grace (game/model_grace.ts): any still coming then stand in as the
    // figure and take their model when it lands.
    await Promise.all([
      own,
      withinGrace(
        whenChampionModelsReady([], (loaded, total) => {
          line.textContent = `Loading the champions: ${loaded} / ${total}`;
          showDone(0.75 + 0.25 * (total > 0 ? loaded / total : 1));
        }),
        ROYALE_GRACE_MS,
        {
          set: (fn, ms) => window.setTimeout(fn, ms),
          clear: (h) => window.clearTimeout(h as number),
        },
      ),
    ]);
    showDone(1);
    const layout = assemblePlanet(records.layout);
    return { map: planetGameMap(layout), terrain, walk: planetWalk(records, layout) };
  } catch (err) {
    await showNotice(
      container,
      'Wanderseed unavailable',
      `The planet could not be loaded: ${errorText(err)}`,
    );
    return null;
  } finally {
    stopTurnAsk();
    root.remove();
  }
}

// One battle royale: straight in with the pick (net/royale_client.ts
// startRoyale), no queue and no select; the server answers with
// match_start like any match, then snapshots carrying the mode, and the
// result when this person is out for good or the match is over. Resolves
// with the exit the end screen or the pause menu gave.
async function runRoyale(
  variant: RoyaleVariant,
  pick: RoyalePick,
  guest: boolean,
  run: RoyaleRun,
  inviteKey?: string,
  resume?: SoloResume,
  host = false,
  transfer?: SoloTransfer,
): Promise<{ action: PostMatchAction; transfer?: SoloTransfer }> {
  matchDoor.open(performance.now(), document.hidden);
  const loaded = await loadRoyaleGround(pick.championId);
  if (!loaded) {
    transfer?.discard();
    return { action: 'menu' };
  }
  const carried = transfer?.take();
  if (transfer && !carried) {
    loaded.terrain.dispose();
    await showNotice(
      container,
      'Rematch unavailable',
      'Both players need to stay connected and ready. Neither entered the next match.',
      'Back',
    );
    return { action: 'menu' };
  }
  return new Promise((resolve) => {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${proto}://${window.location.host}/ws`;
    const protocol = resume
      ? SOLO_RESUME_PROTOCOL
      : host
        ? SOLO_HOST_PROTOCOL
        : inviteKey
          ? SOLO_INVITE_PROTOCOL
          : undefined;
    let ws = carried ?? new WebSocket(url, protocol);
    const handlers = new AbortController();
    let together: SoloAgainControl | undefined;
    const send = (msg: unknown): void => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
    };
    // The planet's ground and pads, for the own champion's prediction
    // (src/net/self_predict.ts): what the server's sim walks.
    const world = new ClientWorld((msg) => send(msg), loaded.map, loaded.walk);
    let pres: Presentation | null = null;
    let ends: MatchEndReporter | null = null;
    // When the match came on screen (performance.now), for the seconds it
    // was held (src/net/stats.ts MatchState).
    let openedAt = 0;
    // The card between Play and the first snapshot, Cancel its way out.
    const joining = showRoyaleJoining(container, variant, () => finish('menu'), pick.crew ?? 1);
    let waiting = false;
    let opened = !!carried;
    let matchEnded = false;
    let finished = false;
    let droppedIn = false;
    // A link lost mid-match (net/royale_redial.ts): when, the dials since,
    // and the next one's timer.
    let lostAt: number | null = null;
    let dials = 0;
    let redialTimer: number | null = null;
    // The dials gave up and said so: the hold runs out on its own.
    let gaveUp = false;
    // What arrived before the presentation opened: the points, the result.
    const pendingPoints: Extract<ServerMsg, { t: 'points' }>[] = [];
    let pendingResult: RoyaleResult | null = null;
    // Play again opens a new connection. Only a mutual replay decision
    // carries the current socket to a fresh world and presentation.
    let shownResult: RoyaleResult | null = null;
    // A held seat can be in a different mode from the current pick.
    let rules: SeatRules;
    let solo: SoloSession | null = null;
    let score: SoloScore | null = null;
    let joinedByLink = false;
    // The snapshots, played out at the server's tick rather than as the
    // connection delivers them (net/paced_snaps.ts).
    const paced = pacedSnaps<Extract<ServerMsg, { t: 'snap' }>>(
      (msg) => {
        if (lostAt !== null) return;
        const changed = world.applyServer(msg);
        if (!pres && world.selfUnitId !== 0 && world.units.has(world.selfUnitId)) open();
        if (changed) score?.observe(msg.royale);
        if (changed && pres) pres.onWorldTick(planetNotes(msg.events));
      },
      pageClock,
      pageYield,
    );
    const finish = (action: PostMatchAction, next?: SoloTransfer): void => {
      if (finished) return;
      finished = true;
      paced.stop();
      handlers.abort();
      together?.dispose();
      if (redialTimer !== null) window.clearTimeout(redialTimer);
      redialTimer = null;
      ends?.report();
      ends?.dispose();
      ends = null;
      // The result button takes precedence over a local practice target.
      run.previousScore = scoreToBeat(action, shownResult);
      run.replayAt = solo?.finish(action === 'again' && shownResult !== null) ?? null;
      if (action === 'again' && shownResult !== null)
        trackAgain({ mode: 'royale', variant: shownResult.v });
      joining.remove();
      if (pres) pres.dispose();
      else loaded.terrain.dispose();
      pres = null;
      if (next) {
        layer.closed();
        resolve({ action, transfer: next });
        return;
      }
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ t: 'leave' }));
        ws.close();
      } else {
        if (ws.readyState === ws.CONNECTING) ws.close();
        // Left while dialing back: the held champion is let go on one more
        // socket, so the next Play never lands in this match again.
        if (lostAt !== null && !gaveUp)
          sayLeave(
            () => new WebSocket(url),
            (fn, ms) => window.setTimeout(fn, ms),
          );
      }
      layer.closed();
      resolve({ action });
    };
    // One layer, guarded once the match is on screen: Back opens the pause
    // menu, closing the tab asks first. The result lifts the guard: the
    // person is out for good, and Back is then Back home.
    const layer = appNav().push('session', () => finish('menu'));
    const open = (): void => {
      // The card stays over the match until its first frame is drawn: the
      // planet holds that frame while its programs link, and the canvas is
      // black until then (game/first_frame.ts). Bounded, so a renderer
      // that never draws never leaves the card up.
      joining.overMatch();
      trackStep('played');
      run.takeSeat(rules, world.units.get(world.selfUnitId));
      const actualVariant = rules?.v ?? variant;
      solo = soloSession(rules, run.replayAt, run.entry);
      const actual = world.units.get(world.selfUnitId)?.championId;
      if (solo && actual) score = new SoloScore(actual, run.previousScore, world.royaleView());
      trackStart({ mode: 'royale', variant: actualVariant });
      const opening = startPresentation(
        container,
        world,
        world.selfUnitId,
        world.selfTeam,
        (action) => {
          if (
            !finished &&
            action === 'menu' &&
            solo &&
            !pendingResult &&
            !shownResult &&
            !matchEnded &&
            lostAt === null &&
            world.royaleView()?.st === 'play'
          ) {
            rememberSoloReturn(run.pick);
          }
          finish(action);
        },
        {
          terrain: loaded.terrain,
          mode: 'online',
          guest,
          guide: 'play',
          royale: actualVariant,
          previousScore: score?.previous ?? null,
        },
      );
      pres = opening;
      // The first picture (server/seat_report.ts reads it).
      tellLoaded(opening.drawn, send);
      solo?.watch(opening.drawn);
      void untilDrawn(opening.drawn, FIRST_FRAME_WAIT_MS, (run, ms) => {
        const id = window.setTimeout(run, ms);
        return () => window.clearTimeout(id);
      }).then(() => {
        joining.remove();
        solo?.reveal();
      });
      openedAt = performance.now();
      ends = matchEndReporter({ mode: 'royale', variant: actualVariant }, () => ({
        winner: world.winner,
        seconds: world.time,
        held: (performance.now() - openedAt) / 1000,
        dropIn: droppedIn,
      }));
      if (!matchEnded && pendingResult === null) {
        layer.guard(() => pres?.toggleEscapeMenu());
      }
      // The drop's landing point goes through the world (IWorld.pickDrop).
      opening.setNetHooks({
        sendChat: (text) => send({ t: 'chat', text }),
        sendPing: (x, z) => send({ t: 'ping', x, z }),
        sendStep: (id) => send({ t: 'step', id }),
      });
      if (solo && rules?.resumedPoints) opening.restorePoints(rules.resumedPoints);
      for (const msg of pendingPoints)
        opening.showPoints(msg.delta, msg.total, msg.reason, msg.soloCrest);
      pendingPoints.length = 0;
      if (pendingResult) {
        score?.save(respawnTally(pendingResult));
        opening.showRoyaleResult(pendingResult, together?.button);
        shownResult = pendingResult;
        solo?.card();
        pendingResult = null;
      }
      if (rules?.resumed || droppedIn || (actual && actual !== pick.championId)) {
        const seated = actual ?? pick.championId;
        opening.pushChat(
          'System',
          world.selfTeam,
          seatNotice(
            pick.championId,
            seated,
            world.championDef(seated)?.name ?? seated,
            rules?.resumed || !droppedIn ? actualVariant : undefined,
          ),
        );
      }
      if (inviteKey) {
        opening.pushChat(
          'System',
          world.selfTeam,
          joinedByLink
            ? 'You joined your friend’s public match. Choose Duel via invite when available.'
            : rules?.resumed
              ? 'You returned to your reserved seat. Leave via the menu before opening the invite again.'
              : 'The invitation was not used.',
        );
      }
    };
    const onOpen = (sock: WebSocket): void => {
      if (finished) return;
      opened = true;
      // The menu asked for this particular seat only. A timeout or refusal
      // must never start a fresh game. Later redials have their own hold.
      if (resume && lostAt === null) {
        send({ t: 'hello', screen: 'royale', resumeSolo: resume.ticket });
        return;
      }
      ws.send(JSON.stringify({ t: 'hello', screen: 'royale' }));
      // Dialed back in: hello alone claims the held place, never a new
      // one in another match under this screen. Nothing back in time, and
      // the link is told lost.
      if (lostAt !== null) {
        dials = REDIAL_DELAYS_MS.length;
        redialTimer = window.setTimeout(() => sock.close(4000), REDIAL_ANSWER_MS);
        return;
      }
      if (host) send(hostSoloMsg(pick));
      else startRoyale((msg) => send(msg), variant, pick, inviteKey);
    };
    const onMessage = (event: MessageEvent): void => {
      if (finished) return;
      let raw: unknown;
      try {
        raw = JSON.parse(String(event.data));
      } catch {
        return;
      }
      // A message that must follow the held snapshots lets them through first.
      if (typeof raw === 'object' && raw !== null) paced.before((raw as { t?: unknown }).t);
      // The result is the mode's own message (net/royale_wire.ts).
      if (isRoyaleResult(raw)) {
        layer.unguard();
        const offer = raw.rematch;
        if (offer && raw.v === 'respawn' && !raw.crew && !together) {
          together = soloAgain(offer, (accept) =>
            send({ t: 'solo_again', ticket: offer.ticket, accept }),
          );
        }
        if (pres) {
          score?.save(respawnTally(raw));
          pres.showRoyaleResult(raw, together?.button);
          shownResult = raw;
          solo?.card();
        } else pendingResult = raw;
        ends?.report();
        return;
      }
      const msg = raw as ServerMsg;
      switch (msg.t) {
        case 'solo_again':
          if (!together || msg.ticket !== (shownResult ?? pendingResult)?.rematch?.ticket) return;
          if (msg.state !== 'launch') {
            together.update(msg.state);
          } else if (
            shownResult &&
            matchEnded &&
            together.accepted() &&
            ws.readyState === ws.OPEN
          ) {
            finish('again', new SoloTransfer(ws, msg.ticket));
          } else {
            together.update('closed');
            send({ t: 'solo_again', ticket: msg.ticket, accept: false });
          }
          break;
        case 'solo_room':
          if (rules || pres || (msg.state === 'guest' ? !inviteKey : !host)) return;
          waiting = true;
          joining.room(msg, (ticket) => {
            if (!host || !waiting || finished || document.hidden) return;
            requestGameFullscreen();
            send({ t: 'solo_start', ticket });
          });
          break;
        case 'match_start':
          if (waiting) {
            waiting = false;
            joining.starting();
          }
          // Back in after a lost link: the same match, told afresh.
          if (lostAt !== null) {
            if (redialTimer !== null) window.clearTimeout(redialTimer);
            redialTimer = null;
            lostAt = null;
            dials = 0;
            pres?.pushChat('System', world.selfTeam, 'Reconnected.');
          }
          // A held champion can be claimed, then left for a new match
          // before the first frame. Keep each pending award with its seat.
          pendingResult = null;
          pendingPoints.length = 0;
          registerForgedFromMatch(msg.forgedAssets);
          if (!pres) {
            rules = msg.royale;
            joinedByLink = msg.joinedByLink === true;
            droppedIn = msg.dropIn === true;
          } else if (solo && msg.royale?.resumedPoints) {
            pres.restorePoints(msg.royale.resumedPoints);
          }
          world.applyServer(msg);
          break;
        case 'snap':
          paced.snap(msg, msg.time);
          break;
        case 'score':
          world.applyServer(msg);
          break;
        case 'chat':
          pres?.pushChat(msg.from, msg.team, msg.text);
          break;
        case 'ping':
          pres?.showPing(msg.x, msg.z, msg.from, msg.team);
          break;
        case 'probe':
          send(probeEcho(msg.n, msg.x === true));
          break;
        // A seat changing hands: a line of the feed, and the scoreboard the
        // server sends with it carries the seat's new name and bot mark.
        case 'player_joined':
        case 'player_back':
        case 'player_left': {
          const line = seatLine(msg);
          if (line) pres?.pushSeatLine(line);
          break;
        }
        case 'points':
          if (pres) pres.showPoints(msg.delta, msg.total, msg.reason, msg.soloCrest);
          else pendingPoints.push(msg);
          break;
        case 'match_end':
          matchEnded = true;
          layer.unguard();
          if (!pres) finish('menu');
          break;
        case 'error': {
          console.warn('server:', msg.message);
          const message = msg.message;
          if (!pres) {
            joining.remove();
            void showNotice(container, 'Notice', message).then(() => finish('menu'));
          } else {
            finish('menu');
            void showNotice(container, 'Notice', message);
          }
          break;
        }
        default:
          break;
      }
    };
    const onClose = (event: CloseEvent): void => {
      buildWatch.poke();
      together?.update('closed');
      if (finished || matchEnded || shownResult !== null || pendingResult !== null) return;
      world.clearSoloActions();
      // Lost while playing: dial again, the server holding the champion a while.
      const now = performance.now();
      lostAt ??= now;
      const wait = redialDelay({ playing: pres !== null, code: event.code, lostAt, dials }, now);
      if (wait !== null) {
        if (dials === 0) {
          pres?.pushChat('System', world.selfTeam, 'Connection lost. Reconnecting...');
        }
        dials += 1;
        redialTimer = window.setTimeout(dial, wait);
        return;
      }
      gaveUp = true;
      joining.remove();
      if ((host || inviteKey) && event.code === SOLO_INVITE_BUSY) {
        void showNotice(
          container,
          'Already connected',
          'Close the other game tab or finish your current match before joining a friend.',
          'Back',
        ).then(() => finish('menu'));
        return;
      }
      if (resume && event.code === SOLO_RESUME_GONE) {
        void showNotice(
          container,
          'Seat unavailable',
          'This Solo seat is no longer waiting. Choose Play to start again.',
          'Back',
        ).then(() => finish('menu'));
        return;
      }
      void showNotice(
        container,
        opened ? 'Disconnected' : 'Server unreachable',
        opened
          ? 'Lost the connection to the battle royale.'
          : 'Could not reach the game server. Try again in a moment.',
      ).then(() => finish('menu'));
    };
    // Each socket's handlers, the first and every one dialed after a lost
    // link: an event of a socket already replaced is ignored.
    const wire = (sock: WebSocket): void => {
      sock.addEventListener(
        'open',
        () => {
          if (sock === ws) onOpen(sock);
        },
        { signal: handlers.signal },
      );
      sock.addEventListener(
        'message',
        (event) => {
          if (sock === ws) onMessage(event);
        },
        { signal: handlers.signal },
      );
      sock.addEventListener(
        'close',
        (event) => {
          if (sock === ws) onClose(event);
        },
        { signal: handlers.signal },
      );
    };
    const dial = (): void => {
      redialTimer = null;
      if (finished) return;
      ws = new WebSocket(url);
      wire(ws);
    };
    wire(ws);
    if (transfer) {
      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.hidden && !rules && !finished) finish('menu');
        },
        { signal: handlers.signal },
      );
      send(transfer.ready(pick));
    }
  });
}

// --- a Thornfray (ADR 0035) ---

// One match of a game: the gathering (ui/thornfray_gather.ts), then its
// rounds on one socket and one guarded match layer (game/thornfray_flow.ts):
// each round's match_start resets the mirror and starts the screen's layer
// over (Presentation.setFray), the planet and the renderer kept; then the
// end screen from thornfray_result. Resolves with the exit the end screen or
// the pause menu gave.
async function runThornfray(
  pick: RoyalePick,
  game: FrayGame,
  guest: boolean,
): Promise<PostMatchAction> {
  matchDoor.open(performance.now(), document.hidden);
  const loaded = await loadRoyaleGround(pick.championId);
  if (!loaded) return 'menu';
  return new Promise((resolve) => {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${window.location.host}/ws`);
    const send = (msg: unknown): void => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
    };
    const world = new ClientWorld((msg) => send(msg), loaded.map, loaded.walk);
    let pres: Presentation | null = null;
    // The unit the match on screen follows, and the round it opens on.
    let shownSelf: number | null = null;
    let round: { variant: RoyaleVariant; start: FrayStart } | null = null;
    let ends: MatchEndReporter | null = null;
    let openedAt = 0;
    const gathering = showThornfrayGathering(container, game, {
      onCancel: () => finish('menu'),
      onStart: () => send(thornfrayStartMsg()),
    });
    let opened = false;
    let matchEnded = false;
    let finished = false;
    let pendingPoints: Extract<ServerMsg, { t: 'points' }> | null = null;
    let pendingResult: FrayResult | null = null;
    let shownResult: FrayResult | null = null;
    // The snapshots, played out at the server's tick (net/paced_snaps.ts);
    // a round's start lets the last round's through first.
    const paced = pacedSnaps<Extract<ServerMsg, { t: 'snap' }>>(
      (msg) => {
        const changed = world.applyServer(msg);
        if (!pres && world.selfUnitId !== 0 && world.units.has(world.selfUnitId)) open();
        if (changed && pres) pres.onWorldTick(planetNotes(msg.events));
      },
      pageClock,
      pageYield,
    );
    const finish = (action: PostMatchAction): void => {
      if (finished) return;
      finished = true;
      paced.stop();
      ends?.report();
      ends?.dispose();
      ends = null;
      if (action === 'again' && shownResult !== null) trackAgain({ mode: 'thornfray' });
      gathering.remove();
      pres?.dispose();
      pres = null;
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ t: 'leave' }));
        ws.close();
      }
      layer.closed();
      resolve(action);
    };
    // One layer across every round, guarded once the match is on screen.
    // The result lifts the guard.
    const layer = appNav().push('session', () => finish('menu'));
    const open = (): void => {
      gathering.overMatch();
      trackStep('played');
      trackStart({ mode: 'thornfray' });
      const opening = startPresentation(
        container,
        world,
        world.selfUnitId,
        world.selfTeam,
        finish,
        {
          terrain: loaded.terrain,
          mode: 'online',
          guest,
          guide: 'play',
          royale: round?.variant ?? 'respawn',
          fray: round?.start,
        },
      );
      pres = opening;
      tellLoaded(opening.drawn, send);
      shownSelf = world.selfUnitId;
      void untilDrawn(opening.drawn, FIRST_FRAME_WAIT_MS, (run, ms) => {
        const id = window.setTimeout(run, ms);
        return () => window.clearTimeout(id);
      }).then(() => gathering.remove());
      if (ends === null) {
        openedAt = performance.now();
        ends = matchEndReporter({ mode: 'thornfray' }, () => ({
          winner: world.winner,
          seconds: world.time,
          held: (performance.now() - openedAt) / 1000,
          dropIn: false,
        }));
      }
      if (!matchEnded && pendingResult === null) {
        layer.guard(() => pres?.toggleEscapeMenu());
      }
      opening.setNetHooks({
        sendChat: (text) => send({ t: 'chat', text }),
        sendPing: (x, z) => send({ t: 'ping', x, z }),
        sendStep: (id) => send({ t: 'step', id }),
      });
      if (pendingPoints) {
        opening.showPoints(pendingPoints.delta, pendingPoints.total, pendingPoints.reason);
        pendingPoints = null;
      }
      if (pendingResult) {
        opening.showFrayResult(pendingResult);
        shownResult = pendingResult;
        pendingResult = null;
      }
    };
    ws.addEventListener('open', () => {
      opened = true;
      for (const msg of thornfrayOpenMsgs({ ...pick, game: game.id })) send(msg);
    });
    ws.addEventListener('message', (event) => {
      if (finished) return;
      let raw: unknown;
      try {
        raw = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (typeof raw === 'object' && raw !== null) paced.before((raw as { t?: unknown }).t);
      if (isThornfrayGather(raw)) {
        gathering.update(raw);
        return;
      }
      const result = thornfrayResultOf(raw);
      if (result) {
        layer.unguard();
        if (pres) {
          pres.showFrayResult(result);
          shownResult = result;
        } else pendingResult = result;
        ends?.report();
        return;
      }
      const msg = raw as ServerMsg;
      switch (msg.t) {
        case 'match_start': {
          // Only a round's start is this screen's: another match's is never
          // put on the world.
          const start = boutStartOf(msg.royale);
          if (!msg.royale || !start) break;
          registerForgedFromMatch(msg.forgedAssets);
          world.applyServer(msg);
          round = { variant: msg.royale.v, start };
          const arrival = roundArrival(shownSelf, msg.selfUnitId);
          if (arrival === 'switch') pres?.setFray(start);
          else if (arrival === 'rebuild') {
            // Another unit to follow: the screen is built again on it at
            // the next snapshot, under the same layer.
            pres?.dispose();
            pres = null;
            shownSelf = null;
          }
          break;
        }
        case 'snap':
          paced.snap(msg, msg.time);
          break;
        case 'score':
          world.applyServer(msg);
          break;
        case 'chat':
          pres?.pushChat(msg.from, msg.team, msg.text);
          break;
        case 'ping':
          pres?.showPing(msg.x, msg.z, msg.from, msg.team);
          break;
        case 'probe':
          send(probeEcho(msg.n, msg.x === true));
          break;
        case 'player_joined':
        case 'player_back':
        case 'player_left': {
          const line = seatLine(msg);
          if (line) pres?.pushSeatLine(line);
          break;
        }
        case 'points':
          if (pres) pres.showPoints(msg.delta, msg.total, msg.reason);
          else pendingPoints = msg;
          break;
        case 'match_end':
          matchEnded = true;
          layer.unguard();
          if (!pres) finish('menu');
          break;
        case 'error': {
          console.warn('server:', msg.message);
          const message = msg.message;
          if (!pres) {
            gathering.remove();
            void showNotice(container, 'Notice', message).then(() => finish('menu'));
          } else {
            finish('menu');
            void showNotice(container, 'Notice', message);
          }
          break;
        }
        default:
          break;
      }
    });
    ws.addEventListener('close', () => {
      buildWatch.poke();
      if (finished || matchEnded || shownResult !== null || pendingResult !== null) return;
      gathering.remove();
      void showNotice(
        container,
        opened ? 'Disconnected' : 'Server unreachable',
        opened
          ? 'Lost the connection to the Thornfray.'
          : 'Could not reach the game server. Try again in a moment.',
      ).then(() => finish('menu'));
    });
  });
}

// The choice of games again, a layer over the page (ui/fray_choice.ts): null
// when it is left for the page it came from.
async function chooseFray(): Promise<FrayGameId | null> {
  return new Promise((resolve) => {
    const leave = (game: FrayGameId | null): void => {
      choice.remove();
      frame.closed();
      resolve(game);
    };
    const choice = showFrayChoice(container, { onPick: leave, onBack: () => leave(null) });
    const frame = appNav().push('fray-choice', () => leave(null));
  });
}

// A Thornfray's games back to back (game/thornfray_flow.ts): the champion
// pick once a game, then Play again into a new gathering for the same game
// with the same pick; Another game goes back to the choice. Resolves with
// the exit that left the loop.
async function thornfrayLoop(guest: boolean, first: FrayGameId | null): Promise<PostMatchAction> {
  for (let id = first ?? (await chooseFray()); id !== null; id = await chooseFray()) {
    const game = frayGameOf(id);
    const choice = game ? await pickForRoyale('respawn', true, game) : null;
    if (!game || !choice) return 'menu';
    let next: ThornfrayNext;
    let pick = choice.pick;
    do {
      pick = wornNext(pick);
      next = thornfrayNext(await runThornfray(pick, game, guest));
    } while (next === 'again');
    if (next === 'home') return 'menu';
  }
  return 'menu';
}

// What a Guest plays from the landing (ui/landing_modes.ts LandingPlay,
// routed by game/guest_route.ts): the battle royale, which Play now
// launches, a Thornfray, the 5v5's public queue, Play again queueing
// again, or a private lobby (ADR 0036), opened anew or joined by its code,
// lobby to match and back to the lobby. Every session of the loop is a
// Guest's. `returning` when the code is a lobby the tab was in. Resolves
// with the exit that ended it.
async function playAsGuest(
  guestName: string,
  play: LandingPlay,
  returning = false,
): Promise<PostMatchAction> {
  const route = guestLoop(play);
  if (route.loop === 'royale') return royaleLoop(route.variant, true, route.solo);
  if (route.loop === 'thornfray') return thornfrayLoop(true, route.game);
  clearSoloReturn();
  let choice: HomeChoice =
    route.loop === 'queue'
      ? { name: guestName, mode: 'queue' }
      : route.code === null
        ? { name: guestName, mode: 'create' }
        : { name: guestName, mode: 'join', code: route.code };
  let back = returning;
  for (;;) {
    const end = await runOnline(choice, true, back);
    const step = nextStep(end.action, choice.mode, end.lobby);
    if (step === 'lobby' && end.lobby !== null) {
      choice = { name: guestName, mode: 'join', code: end.lobby };
      back = true;
    } else if (step === 'requeue') {
      choice = { name: guestName, mode: 'queue' };
      back = false;
    } else {
      return end.action;
    }
  }
}

// Battle royales back to back (game/royale_flow.ts): the quick pick once,
// then Play again and the other rule set straight into the next match with
// the same pick. Play now's quick pick opens on Solo (`solo`, ADR 0034).
// Resolves with the exit that left the loop.
async function royaleLoop(
  variant: RoyaleVariant,
  guest: boolean,
  solo = false,
  inviteKey?: string,
  resume?: SoloResume,
): Promise<PostMatchAction> {
  // Only a real pick or the first server snapshot determines a loadout.
  // The joining screen needs a Solo shape while the seat comes back.
  if (resume) requestGameFullscreen();
  const choice: { pick: RoyalePick; host: boolean } | null = resume
    ? { pick: { championId: resume.championId, sigils: [...DEFAULT_SIGILS], skin: 0 }, host: false }
    : await pickForRoyale(variant, solo, null, !!inviteKey);
  if (!choice) return 'menu';
  if (inviteKey && guest && (await openGuest()) === null) {
    await showNotice(container, 'Server unreachable', GUEST_NO_ANSWER, 'Back');
    return 'menu';
  }
  let link = inviteKey;
  let seat = resume;
  let host = choice.host;
  let transfer: SoloTransfer | undefined;
  const run = new RoyaleRun(variant, choice.pick);
  for (;;) {
    const worn = wornNext(run.pick);
    if (worn !== run.pick) {
      run.pick = worn;
      updateSettings({ royalePick: worn });
    }
    const result = await runRoyale(run.variant, run.pick, guest, run, link, seat, host, transfer);
    const { action } = result;
    transfer = result.transfer;
    host = false;
    link = undefined;
    seat = undefined;
    const next = royaleNext(action, run.variant);
    if (next.to === 'home') return 'menu';
    run.variant = next.variant;
    run.entry = action === 'again' ? 'again' : 'other';
  }
}

// The wait for a match, from the moment the player is sent to wait for it
// to its first picture (game/door_clock.ts), and the two things the page
// tells the server for the seat report (server/seat_report.ts,
// PRIVACY.md): the echo of its round-trip probe, and that the match is
// on screen.
const matchDoor = new DoorClock();
document.addEventListener('visibilitychange', () =>
  matchDoor.seen(performance.now(), document.hidden),
);
const matchSpan = new MatchSpan();
function probeEcho(n: number, extra = false): Extract<ClientMsg, { t: 'probe' }> {
  if (extra) return { t: 'probe', n };
  const q = drawnQuality();
  const fps = frameRate();
  const gap = longestGap();
  const whole = matchSpan.whole(q !== null);
  return { t: 'probe', n, fps: whole ? fps : null, q, gap: whole ? gap : null };
}
function tellLoaded(
  drawn: Promise<unknown>,
  tell: (msg: Extract<ClientMsg, { t: 'loaded' }>) => void,
): void {
  void drawn.then(
    () => {
      const ms = matchDoor.drawn(performance.now());
      tell(ms === null ? { t: 'loaded' } : { t: 'loaded', ms });
    },
    // A renderer that never drew: nothing was on screen to tell of.
    () => matchDoor.close(),
  );
}

// A browser that will not start the 3D picture is told so at the match's
// door (game/picture_check.ts), before a queue, a select or a download.
const drawsAMatch = makePictureCheck(() => document.createElement('canvas'));
async function pictureOrNotice(): Promise<boolean> {
  if (drawsAMatch()) return true;
  await showNotice(container, NO_PICTURE_TITLE, NO_PICTURE_BODY, 'Back');
  return false;
}

async function boot(): Promise<void> {
  // Every address the renderer's loaders fetch carries the build's stamp
  // (src/game/asset_version.ts), before the first model is asked for.
  installVersionedLoading();
  // Load and apply the stored player settings before any audio plays.
  getSettings();
  // The audience counter (src/net/stats.ts): the opt-out asked for in the
  // address bar, and the hook that strips an address before the tracker
  // sends it. Before anything else, so it is in place when the tracker's
  // deferred tag runs after this module.
  installStats();
  // The page's frames counted from here (src/game/frame_rate.ts): the
  // menus' light ones tell the quality ladder the screen's refresh.
  watchFrames();
  // Half a minute later, if this page is still in front of somebody: the
  // line between a visitor who looked and a click that left before the
  // art had drawn. A tab in the background does not count: nobody is
  // looking at it.
  window.setTimeout(() => {
    if (!document.hidden) trackStep('stayed');
  }, STAYED_MS);
  // The section the address names (#ladder), read before the navigation
  // takes the address over: a reload in a section lands back in it.
  let startSection = sectionFromHash(window.location.hash, HOME_SECTION_KEYS);
  const soloLink = parseSoloInvite(window.location.hash);
  if (soloLink)
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  // An invite link (?join=CODE) deep-links into the friend's lobby: an
  // account goes straight in; a visitor without one gets the invitation on
  // the first landing of this page load. Taken off the address, so a
  // reload does not ask again.
  let joinCode = parseJoinCode(window.location.search);
  if (joinCode !== null) window.history.replaceState(null, '', window.location.pathname);
  // From here on the browser's history mirrors the screens (ADR 0020):
  // this page is the root, and everything that opens over it is a layer.
  installNav();
  // The mouse's movement is measured from the first moves on, while the
  // cursor is free, so the fullscreen cursor of the first match already
  // moves at the hand's pace (game/cursor_lock.ts).
  measureMovement(window);
  // A reset link stands in front of everything, session or not: the whole
  // premise is that this person cannot sign in. Completing one revokes
  // every session the account had, so the check below then finds none.
  const resetToken = pendingResetToken();
  if (resetToken !== null) await showPasswordReset(container, resetToken);
  // What a confirmation link redirected back with, if this load came from
  // one. Read once, shown once, on the first home screen of the session.
  // A round trip through Discord reports itself the same way (ADR 0009),
  // and is read first only because both of them rewrite the address bar.
  // A successful one arrives with a session already open, so only the
  // failures ever have a screen to land on: the entry page shows them.
  let discordResult = takeDiscordResult();
  // An invitation put down before the Discord round trip (ADR 0036) is
  // picked up on the way back, once: with a session it takes the account
  // into the lobby, without one the landing offers it again.
  if (discordResult !== null && joinCode === null) {
    joinCode = takePendingJoin(tabStore(), Date.now());
  }
  // With no code from a link or a sign-in, the lobby this tab was in (a
  // reload, or the reload a deploy asks for) is gone back into directly.
  let rememberedLobby = joinCode === null ? readLobby(tabStore()) : null;
  // An account made through Discord arrives as a flag on the address;
  // the form's own signup reports itself (src/ui/auth.ts).
  if (discordResult === 'created' || discordResult === 'joined') trackStep('account');
  let confirmed = takeConfirmResult();
  // The app loop: home, one match, back, forever on the same page. 'again'
  // replays the same offline pick, goes back into the match's private
  // lobby, or re-enters the public queue (flow.ts).
  let next: HomeChoice | null = null;
  // The next join goes back into a lobby the player was in (Back to the
  // lobby, a reload), for the words a closed one is told in.
  let returning = false;
  // A replay opened from the Academy returns there, on the same bot.
  let reopenAcademy: { botId: string } | null = null;
  let lastPick: OfflinePick | null = null;
  // Who is signed in, or null while only the offline match is reachable.
  // A live session cookie from a previous visit skips the sign-in screen.
  // Decided once per page load and never again: signing in reloads the
  // page rather than changing this out from under everything.
  const account: AuthedAccount | null = await currentAccount();
  // The roster's illustrations, so the select screen opens with its cards
  // whole rather than filling in one by one.
  warmChampionArt();

  // The link opens a pick. Only Join friend asks for a Guest or a seat.
  // Private rooms and account recovery keep their existing priority.
  if (soloLink && !joinCode && !rememberedLobby && !resetToken && !discordResult && !confirmed)
    await royaleLoop('respawn', account === null, true, soloLink);

  for (;;) {
    // The way in (ADR 0006): what needs an account stands behind the
    // landing. An invite code is the first landing's invitation (ADR
    // 0036), and a sign-in from it carries the code to the other side.
    if (account === null) {
      // A Guest whose tab was in a lobby goes back into it, no landing.
      if (rememberedLobby !== null) {
        const code = rememberedLobby;
        rememberedLobby = null;
        const guestName = await openGuest();
        if (guestName === null) {
          await showNotice(container, 'Server unreachable', GUEST_NO_ANSWER, 'Back');
          continue;
        }
        await playAsGuest(guestName, { to: 'lobby', code }, true);
        continue;
      }
      const invite = joinCode;
      joinCode = null;
      warmMap(readLineHints(navigator));
      const entry = await showLanding(container, discordResult, invite);
      if (entry.kind === 'resumeSolo') {
        discordResult = null;
        await royaleLoop('respawn', true, true, undefined, entry.seat);
        continue;
      }
      if (entry.kind === 'soloInvite') {
        discordResult = null;
        await royaleLoop('respawn', true, true, entry.key);
        continue;
      }
      if (entry.kind === 'account') {
        // Signing in starts the page over rather than swapping the home
        // screen in over the landing (game/reentry.ts): the session
        // cookie is set by now, so the boot on the other side comes back
        // with the account and skips this screen. Nothing below runs.
        reenterAsAccount({ joinCode: entry.join, confirmed });
        return;
      }
      // Shown once: the next landing is the plain one.
      discordResult = null;
      // Every way on from here is a match.
      if (!(await pictureOrNotice())) continue;
      // A Guest's way in (ADR 0024), on the ladder from the first points
      // (ADR 0027): Play again plays again, a private lobby goes back to
      // its lobby (ADR 0036), anything else is back to the way in. No
      // server to hand out a Guest falls through to the offline match
      // below, which needs none, except from a lobby door.
      if (entry.kind === 'guest') {
        const guestName = await openGuest();
        if (guestName !== null) {
          await playAsGuest(guestName, entry.play);
          continue;
        }
        // A private lobby needs the server: never the offline match.
        if (guestLoop(entry.play).loop === 'lobby') {
          await showNotice(container, 'Server unreachable', GUEST_NO_ANSWER, 'Back');
          continue;
        }
      }
      // The fallback, and the landing's only way offline since its link
      // left (ADR 0027): one match against bots, Play again replaying the
      // same pick, then back to the way in, where the next practice goes
      // through select again so the champion and the lane can change. A
      // select left without a pick is back to the way in too.
      const pick: OfflinePick | null = await pickForPractice();
      if (!pick) continue;
      let action: PostMatchAction = 'again';
      while (action === 'again') action = await runOffline(pick, true);
      continue;
    }
    if (joinCode !== null) next = { name: account.name, mode: 'join', code: joinCode };
    else if (rememberedLobby !== null) {
      next = { name: account.name, mode: 'join', code: rememberedLobby };
      returning = true;
    }
    rememberedLobby = null;
    if (next === null) warmMap(readLineHints(navigator));
    const choice: HomeChoice =
      next ??
      (await showHome(
        container,
        account,
        joinCode ?? undefined,
        confirmed,
        discordResult,
        reopenAcademy,
        startSection,
      ));
    reopenAcademy = null;
    startSection = null;
    confirmed = null;
    discordResult = null;
    joinCode = null;
    next = null;
    const back = returning;
    returning = false;
    // Every choice the home hands back is a match to draw.
    if (!(await pictureOrNotice())) continue;
    let action: PostMatchAction;
    let lobby: string | null = null;
    if (choice.mode !== 'royale' && choice.mode !== 'thornfray') clearSoloReturn();
    if (choice.mode === 'practice') {
      // A Forge test drive arrives with its draft; a plain practice run
      // goes through champion select as always.
      let pick: OfflinePick;
      if (choice.forged) {
        pick = {
          championId: choice.forged.id,
          sigils: ['riftstep', 'mend'],
          skin: 0,
          forged: choice.forged,
          // The drawn styles: its creator came to see the champion fight.
          bots: 'normal',
        };
      } else if (lastPick) {
        pick = lastPick;
      } else {
        const chosen = await pickForPractice();
        // Left the select without a pick: back to the home.
        if (!chosen) continue;
        pick = chosen;
      }
      lastPick = pick;
      action = await runOffline(pick);
    } else if (choice.mode === 'replay' && choice.replayId !== undefined) {
      action = await runReplay(choice.replayId, choice.replayAt, choice.replayFollow);
    } else if (choice.mode === 'spectate' && choice.matchId !== undefined) {
      action = await runSpectate(choice.matchId, choice.team === 1 ? 1 : 0);
    } else if (choice.mode === 'royale') {
      action = await royaleLoop(
        choice.royale ?? 'respawn',
        false,
        choice.solo,
        choice.soloInvite,
        choice.resumeSolo,
      );
    } else if (choice.mode === 'thornfray') {
      action = await thornfrayLoop(false, choice.fray ?? null);
    } else {
      ({ action, lobby } = await runOnline(choice, false, back));
    }
    reopenAcademy = choice.academy ?? null;
    const step = nextStep(action, choice.mode, lobby);
    if (step === 'party') {
      next = { name: choice.name, mode: 'create' };
    } else if (step === 'replay') {
      next = choice;
    } else if (step === 'lobby' && lobby !== null) {
      // Back to the lobby: every member comes back through a join, on
      // their side, the opener hosting again (ADR 0036).
      next = { name: choice.name, mode: 'join', code: lobby };
      returning = true;
    } else if (step === 'requeue') {
      // Play again re-enters the queue the match came from.
      next = {
        name: choice.name,
        mode: choice.mode === 'forge-queue' ? 'forge-queue' : 'queue',
      };
    } else {
      lastPick = null;
    }
  }
}

// A dev harness for the battle royale's screens (game/royale_demo.ts):
// ?royale-ui-demo on the dev server feeds mock state to the HUD and the end
// screens. import.meta.env.DEV is false in a build, which drops the import.
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('royale-ui-demo')) {
  installVersionedLoading();
  void import('./game/royale_demo').then((demo) => demo.runRoyaleDemo(container));
} else {
  void boot();
}
